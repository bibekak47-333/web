import { Injectable } from '@nestjs/common';
import {
    assertFound,
    ID,
    ListQueryBuilder,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { IsNull } from 'typeorm';
import { Supplier } from '../entities/supplier.entity';
import { Purchase } from '../entities/purchase.entity';
import { CreateSupplierInput, UpdateSupplierInput } from '../types';

@Injectable()
export class SupplierService {
    constructor(
        private connection: TransactionalConnection,
        private listQueryBuilder: ListQueryBuilder,
    ) {}

    findAll(ctx: RequestContext, options?: any) {
        return this.listQueryBuilder
            .build(Supplier, options, { ctx, where: { deletedAt: IsNull() } })
            .getManyAndCount()
            .then(([items, totalItems]) => ({ items, totalItems }));
    }

    async findOne(ctx: RequestContext, id: ID): Promise<Supplier | undefined> {
        const s = await this.connection
            .getRepository(ctx, Supplier)
            .findOne({ where: { id, deletedAt: IsNull() } });
        return s ?? undefined;
    }

    async create(ctx: RequestContext, input: CreateSupplierInput): Promise<Supplier> {
        const saved = await this.connection
            .getRepository(ctx, Supplier)
            .save(new Supplier({ enabled: true, ...input } as any));
        return assertFound(this.findOne(ctx, saved.id));
    }

    async update(ctx: RequestContext, input: UpdateSupplierInput): Promise<Supplier> {
        const existing = await this.connection.getEntityOrThrow(ctx, Supplier, input.id);
        const { id, ...rest } = input;
        await this.connection.getRepository(ctx, Supplier).save({ ...existing, ...rest });
        return assertFound(this.findOne(ctx, id));
    }

    /** Soft delete; refused while the supplier has unpaid purchases. */
    async delete(ctx: RequestContext, id: ID): Promise<{ result: 'DELETED' | 'NOT_DELETED'; message?: string }> {
        const supplier = await this.connection.getEntityOrThrow(ctx, Supplier, id);
        const unpaid = await this.connection
            .getRepository(ctx, Purchase)
            .createQueryBuilder('p')
            .where('p.supplierId = :id', { id })
            .andWhere("p.status != 'CANCELLED'")
            .andWhere("p.paymentStatus != 'PAID'")
            .getCount();
        if (unpaid > 0) {
            return {
                result: 'NOT_DELETED',
                message: `Supplier has ${unpaid} unpaid purchase(s). Settle or cancel them first.`,
            };
        }
        if (!supplier) throw new UserInputError('Supplier not found');
        await this.connection.getRepository(ctx, Supplier).softRemove(supplier);
        return { result: 'DELETED' };
    }
}
