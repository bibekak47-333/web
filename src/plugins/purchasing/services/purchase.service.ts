import { Injectable } from '@nestjs/common';
import {
    assertFound,
    ID,
    ListQueryBuilder,
    Logger,
    ProductVariant,
    ProductVariantService,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { In } from 'typeorm';
import { loggerCtx } from '../constants';
import { Purchase } from '../entities/purchase.entity';
import { PurchaseLine } from '../entities/purchase-line.entity';
import { Supplier } from '../entities/supplier.entity';
import {
    CreatePurchaseInput,
    PurchaseLineInput,
    RecordPurchasePaymentInput,
    UpdatePurchaseInput,
} from '../types';

const RELATIONS = ['supplier', 'lines'];

@Injectable()
export class PurchaseService {
    constructor(
        private connection: TransactionalConnection,
        private listQueryBuilder: ListQueryBuilder,
        private productVariantService: ProductVariantService,
    ) {}

    findAll(ctx: RequestContext, options?: any) {
        return this.listQueryBuilder
            .build(Purchase, options, { ctx, relations: RELATIONS })
            .getManyAndCount()
            .then(([items, totalItems]) => ({ items, totalItems }));
    }

    async findOne(ctx: RequestContext, id: ID): Promise<Purchase | undefined> {
        const p = await this.connection
            .getRepository(ctx, Purchase)
            .findOne({ where: { id }, relations: RELATIONS });
        return p ?? undefined;
    }

    async create(ctx: RequestContext, input: CreatePurchaseInput): Promise<Purchase> {
        const supplier = await this.connection.getEntityOrThrow(ctx, Supplier, input.supplierId);
        const origin = input.origin;
        const { currencyCode, exchangeRate } = this.resolveCurrency(origin, input.currencyCode, input.exchangeRate);
        const lines = await this.buildLines(ctx, input.lines);

        const purchase = new Purchase({
            supplier,
            billNumber: input.billNumber,
            billDate: input.billDate,
            origin,
            status: 'DRAFT',
            currencyCode,
            exchangeRate,
            freightCost: input.freightCost ?? 0,
            customsDuty: input.customsDuty ?? 0,
            otherCosts: input.otherCosts ?? 0,
            vatAmount: input.vatAmount ?? 0,
            notes: input.notes ?? null,
            lines,
        });
        this.computeTotals(purchase);
        const saved = await this.connection.getRepository(ctx, Purchase).save(purchase);
        return assertFound(this.findOne(ctx, saved.id));
    }

    async update(ctx: RequestContext, input: UpdatePurchaseInput): Promise<Purchase> {
        const purchase = await this.getDraft(ctx, input.id);
        const { id, lines, supplierId, ...rest } = input;

        if (supplierId) {
            purchase.supplier = await this.connection.getEntityOrThrow(ctx, Supplier, supplierId);
        }
        Object.assign(purchase, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));

        const origin = purchase.origin;
        const cur = this.resolveCurrency(origin, rest.currencyCode ?? purchase.currencyCode, rest.exchangeRate ?? purchase.exchangeRate);
        purchase.currencyCode = cur.currencyCode;
        purchase.exchangeRate = cur.exchangeRate;

        if (lines) {
            await this.connection.getRepository(ctx, PurchaseLine).delete({ purchase: { id } } as any);
            purchase.lines = await this.buildLines(ctx, lines);
        }
        this.computeTotals(purchase);
        await this.connection.getRepository(ctx, Purchase).save(purchase);
        return assertFound(this.findOne(ctx, id));
    }

    async cancel(ctx: RequestContext, id: ID): Promise<Purchase> {
        const purchase = await this.getDraft(ctx, id);
        purchase.status = 'CANCELLED';
        await this.connection.getRepository(ctx, Purchase).save(purchase);
        return assertFound(this.findOne(ctx, id));
    }

    async recordPayment(ctx: RequestContext, input: RecordPurchasePaymentInput): Promise<Purchase> {
        const purchase = await this.findOne(ctx, input.id);
        if (!purchase) throw new UserInputError('Purchase not found');
        if (purchase.status === 'CANCELLED') throw new UserInputError('Cannot pay a cancelled purchase');
        if (input.amount <= 0) throw new UserInputError('Payment amount must be positive');
        const outstanding = purchase.totalPayable - purchase.amountPaid;
        if (input.amount > outstanding) {
            throw new UserInputError(`Payment exceeds the outstanding balance (${outstanding})`);
        }
        purchase.amountPaid += input.amount;
        purchase.paymentStatus = purchase.amountPaid >= purchase.totalPayable ? 'PAID' : 'PARTIAL';
        await this.connection.getRepository(ctx, Purchase).save(purchase);
        return assertFound(this.findOne(ctx, input.id));
    }

    /**
     * Receive the bill into stock: allocate extra costs into a landed unit cost per line,
     * increase stockOnHand and set the variant's weighted-average `costPrice`.
     */
    async receive(ctx: RequestContext, id: ID): Promise<Purchase> {
        const purchase = await this.getDraft(ctx, id);
        const extras = purchase.freightCost + purchase.customsDuty + purchase.otherCosts;

        for (const line of purchase.lines) {
            const lineNpr = line.quantity * line.unitCost * purchase.exchangeRate;
            const share = purchase.subtotalNpr > 0 ? (extras * lineNpr) / purchase.subtotalNpr : 0;
            line.landedUnitCost = Math.round((lineNpr + share) / line.quantity);

            const variant = await this.connection.getRepository(ctx, ProductVariant).findOne({
                where: { id: line.productVariantId },
                relations: ['stockLevels'],
            });
            if (!variant) throw new UserInputError(`Variant ${line.sku || line.productVariantId} no longer exists`);

            const currentStock = variant.stockLevels?.[0]?.stockOnHand ?? 0;
            const oldCost = variant.customFields?.costPrice ?? 0;
            const base = Math.max(currentStock, 0);
            const newCost =
                oldCost > 0 && base > 0
                    ? Math.round((base * oldCost + line.quantity * line.landedUnitCost) / (base + line.quantity))
                    : line.landedUnitCost;

            await this.productVariantService.update(ctx, [
                {
                    id: variant.id,
                    stockOnHand: currentStock + line.quantity,
                    customFields: { costPrice: newCost },
                },
            ]);
            Logger.verbose(
                `Received ${line.quantity} x ${line.sku}: stock ${currentStock} -> ${currentStock + line.quantity}, cost ${oldCost} -> ${newCost}`,
                loggerCtx,
            );
        }

        purchase.status = 'RECEIVED';
        purchase.receivedAt = new Date();
        await this.connection.getRepository(ctx, Purchase).save(purchase);
        return assertFound(this.findOne(ctx, id));
    }

    // ---- helpers ---------------------------------------------------------------------

    private async getDraft(ctx: RequestContext, id: ID): Promise<Purchase> {
        const purchase = await this.findOne(ctx, id);
        if (!purchase) throw new UserInputError('Purchase not found');
        if (purchase.status !== 'DRAFT') {
            throw new UserInputError(`Purchase is ${purchase.status}; only DRAFT purchases can be changed`);
        }
        return purchase;
    }

    private resolveCurrency(origin: string, currencyCode?: string, rate?: number) {
        if (origin === 'LOCAL') return { currencyCode: 'NPR', exchangeRate: 1 };
        const code = currencyCode ?? 'INR';
        if (code === 'NPR') return { currencyCode: 'NPR', exchangeRate: 1 };
        if (!rate || rate <= 0) {
            throw new UserInputError(`An exchange rate (${code} -> NPR) is required for import purchases`);
        }
        return { currencyCode: code, exchangeRate: rate };
    }

    private async buildLines(ctx: RequestContext, inputs: PurchaseLineInput[]): Promise<PurchaseLine[]> {
        if (!inputs?.length) throw new UserInputError('A purchase needs at least one line');
        const ids = [...new Set(inputs.map(l => l.productVariantId))];
        const variants = await this.connection
            .getRepository(ctx, ProductVariant)
            .find({ where: { id: In(ids) }, relations: ['translations'] });
        const byId = new Map(variants.map(v => [String(v.id), v]));

        return inputs.map(l => {
            const v = byId.get(String(l.productVariantId));
            if (!v) throw new UserInputError(`Product variant ${l.productVariantId} not found`);
            if (l.quantity <= 0) throw new UserInputError('Line quantity must be positive');
            if (l.unitCost < 0) throw new UserInputError('Line unit cost cannot be negative');
            return new PurchaseLine({
                productVariantId: v.id,
                sku: v.sku,
                variantName: v.translations?.[0]?.name ?? v.sku,
                quantity: l.quantity,
                unitCost: l.unitCost,
                landedUnitCost: 0,
            });
        });
    }

    private computeTotals(p: Purchase) {
        p.subtotal = p.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);
        p.subtotalNpr = Math.round(p.subtotal * p.exchangeRate);
        p.landedTotal = p.subtotalNpr + p.freightCost + p.customsDuty + p.otherCosts;
        p.totalPayable = p.landedTotal + p.vatAmount;
        p.paymentStatus =
            p.amountPaid <= 0 ? 'UNPAID' : p.amountPaid >= p.totalPayable ? 'PAID' : 'PARTIAL';
    }
}
