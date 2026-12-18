import { Injectable } from '@nestjs/common';
import {
    Fulfillment,
    Order,
    ProductVariant,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { In, IsNull } from 'typeorm';
import { Purchase } from '../../purchasing/entities/purchase.entity';

/** Order states that count as a real sale (paid or authorised, not cancelled / abandoned). */
const SALE_STATES = [
    'PaymentAuthorized',
    'PaymentSettled',
    'PartiallyShipped',
    'Shipped',
    'PartiallyDelivered',
    'Delivered',
];
const MAX_RANGE_DAYS = 366;
/** Nepal Standard Time is UTC+5:45; days are bucketed in local time. */
const NPT_OFFSET_MS = (5 * 60 + 45) * 60_000;

const nptDay = (d: Date) => new Date(d.getTime() + NPT_OFFSET_MS).toISOString().slice(0, 10);

interface Bucket {
    orders: number;
    revenue: number;
    grossProfit: number;
}

@Injectable()
export class ReportsService {
    constructor(private connection: TransactionalConnection) {}

    private validateRange(from: Date, to: Date) {
        if (!(from instanceof Date) || !(to instanceof Date) || from > to) {
            throw new UserInputError('Invalid date range');
        }
        if ((to.getTime() - from.getTime()) / 86_400_000 > MAX_RANGE_DAYS) {
            throw new UserInputError(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
        }
    }

    private placedOrders(ctx: RequestContext, from: Date, to: Date): Promise<Order[]> {
        return this.connection
            .getRepository(ctx, Order)
            .createQueryBuilder('order')
            .leftJoinAndSelect('order.lines', 'line')
            .leftJoinAndSelect('line.productVariant', 'variant')
            .leftJoinAndSelect('variant.translations', 'vt')
            .where('order.orderPlacedAt >= :from AND order.orderPlacedAt <= :to', { from, to })
            .andWhere('order.state IN (:...states)', { states: SALE_STATES })
            .getMany();
    }

    /** Cost of a line: the snapshot taken at sale, else the variant's current cost, else unknown. */
    private lineCost(line: Order['lines'][number]): number | null {
        const unit = line.customFields?.unitCost ?? line.productVariant?.customFields?.costPrice ?? null;
        return unit == null ? null : unit * line.quantity;
    }

    async salesSummary(ctx: RequestContext, from: Date, to: Date) {
        this.validateRange(from, to);
        const orders = await this.placedOrders(ctx, from, to);

        let revenue = 0;
        let tax = 0;
        let cost = 0;
        let unknownCostLines = 0;
        const byChannel = new Map<string, Bucket>();
        const byDay = new Map<string, Bucket>();

        for (const order of orders) {
            const orderRevenue = order.subTotal;
            let orderCost = 0;
            for (const line of order.lines) {
                const c = this.lineCost(line);
                if (c == null) unknownCostLines++;
                else orderCost += c;
            }
            const profit = orderRevenue - orderCost;
            revenue += orderRevenue;
            tax += order.subTotalWithTax - order.subTotal;
            cost += orderCost;

            const channel =
                order.customFields?.salesChannel ?? (order.customFields?.isOfflineOrder ? 'POS' : 'WEBSITE');
            const day = nptDay(order.orderPlacedAt ?? order.createdAt);
            for (const [map, key] of [
                [byChannel, channel],
                [byDay, day],
            ] as const) {
                const b = map.get(key) ?? { orders: 0, revenue: 0, grossProfit: 0 };
                b.orders++;
                b.revenue += orderRevenue;
                b.grossProfit += profit;
                map.set(key, b);
            }
        }

        return {
            from,
            to,
            totalOrders: orders.length,
            revenue,
            taxCollected: tax,
            cost,
            grossProfit: revenue - cost,
            averageOrderValue: orders.length ? Math.round(revenue / orders.length) : 0,
            unknownCostLines,
            byChannel: [...byChannel].map(([channel, b]) => ({ channel, ...b })).sort((a, b) => b.revenue - a.revenue),
            byDay: [...byDay].map(([date, b]) => ({ date, ...b })).sort((a, b) => a.date.localeCompare(b.date)),
        };
    }

    async topProducts(ctx: RequestContext, from: Date, to: Date, limit = 10) {
        this.validateRange(from, to);
        const orders = await this.placedOrders(ctx, from, to);
        const map = new Map<string, { productVariantId: string; sku: string; name: string; quantity: number; revenue: number; cost: number }>();

        for (const order of orders) {
            for (const line of order.lines) {
                const v = line.productVariant;
                if (!v) continue;
                const key = String(v.id);
                const entry = map.get(key) ?? {
                    productVariantId: key,
                    sku: v.sku,
                    name:
                        v.translations?.find(t => t.languageCode === ctx.languageCode)?.name ??
                        v.translations?.[0]?.name ??
                        v.sku,
                    quantity: 0,
                    revenue: 0,
                    cost: 0,
                };
                entry.quantity += line.quantity;
                entry.revenue += line.proratedLinePrice;
                entry.cost += this.lineCost(line) ?? 0;
                map.set(key, entry);
            }
        }
        return [...map.values()]
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, Math.max(1, Math.min(limit, 100)))
            .map(({ cost, ...rest }) => ({ ...rest, grossProfit: rest.revenue - cost }));
    }

    async inventoryValuation(ctx: RequestContext) {
        const variants = await this.connection.getRepository(ctx, ProductVariant).find({
            where: { deletedAt: IsNull() },
            relations: ['stockLevels', 'productVariantPrices'],
        });

        let totalUnits = 0;
        let costValue = 0;
        let retailValue = 0;
        let outOfStockCount = 0;
        let variantsWithoutCost = 0;

        for (const v of variants) {
            const units = Math.max(0, (v.stockLevels ?? []).reduce((s, l) => s + l.stockOnHand, 0));
            const price =
                v.productVariantPrices?.find(
                    p => String(p.channelId) === String(ctx.channelId) && p.currencyCode === ctx.currencyCode,
                )?.price ?? v.productVariantPrices?.[0]?.price ?? 0;
            const cost = v.customFields?.costPrice;

            totalUnits += units;
            retailValue += units * price;
            if (cost == null) {
                if (units > 0) variantsWithoutCost++;
            } else {
                costValue += units * cost;
            }
            if (units === 0 && v.enabled) outOfStockCount++;
        }
        return {
            totalUnits,
            costValue,
            retailValue,
            potentialProfit: retailValue - costValue,
            outOfStockCount,
            variantsWithoutCost,
        };
    }

    async purchaseSummary(ctx: RequestContext, from: Date, to: Date) {
        this.validateRange(from, to);
        const purchases = await this.connection
            .getRepository(ctx, Purchase)
            .createQueryBuilder('p')
            .leftJoinAndSelect('p.supplier', 'supplier')
            .where('p.billDate >= :from AND p.billDate <= :to', { from, to })
            .andWhere("p.status = 'RECEIVED'")
            .getMany();
        // Money still owed is not limited to the period: every received, unsettled bill counts.
        const unpaid = await this.connection
            .getRepository(ctx, Purchase)
            .createQueryBuilder('p')
            .where("p.status = 'RECEIVED'")
            .andWhere("p.paymentStatus != 'PAID'")
            .getMany();

        const byOrigin = new Map<string, { count: number; landedTotal: number }>();
        const bySupplier = new Map<string, { supplierId: string; name: string; landedTotal: number }>();
        let totalSpent = 0;
        for (const p of purchases) {
            totalSpent += p.landedTotal;
            const o = byOrigin.get(p.origin) ?? { count: 0, landedTotal: 0 };
            o.count++;
            o.landedTotal += p.landedTotal;
            byOrigin.set(p.origin, o);
            const key = String(p.supplier.id);
            const s = bySupplier.get(key) ?? { supplierId: key, name: p.supplier.name, landedTotal: 0 };
            s.landedTotal += p.landedTotal;
            bySupplier.set(key, s);
        }
        return {
            totalPurchases: purchases.length,
            totalSpent,
            outstandingPayable: unpaid.reduce((s, p) => s + (p.totalPayable - p.amountPaid), 0),
            byOrigin: [...byOrigin].map(([origin, v]) => ({ origin, ...v })),
            topSuppliers: [...bySupplier.values()].sort((a, b) => b.landedTotal - a.landedTotal).slice(0, 5),
        };
    }

    pendingDeliveries(ctx: RequestContext): Promise<number> {
        return this.connection
            .getRepository(ctx, Fulfillment)
            .count({ where: { state: In(['Pending', 'Shipped']) as any } });
    }

    async ownerDashboard(ctx: RequestContext, from: Date, to: Date) {
        const [sales, topProducts, inventory, purchases, pendingDeliveries] = await Promise.all([
            this.salesSummary(ctx, from, to),
            this.topProducts(ctx, from, to, 5),
            this.inventoryValuation(ctx),
            this.purchaseSummary(ctx, from, to),
            this.pendingDeliveries(ctx),
        ]);
        return { sales, topProducts, inventory, purchases, pendingDeliveries };
    }
}
