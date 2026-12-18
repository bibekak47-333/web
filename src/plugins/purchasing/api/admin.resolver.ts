import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { purchasePermission, receivePurchasePermission, supplierPermission } from '../constants';
import { PurchaseService } from '../services/purchase.service';
import { SupplierService } from '../services/supplier.service';
import {
    CreatePurchaseInput,
    CreateSupplierInput,
    RecordPurchasePaymentInput,
    UpdatePurchaseInput,
    UpdateSupplierInput,
} from '../types';

@Resolver()
export class PurchasingAdminResolver {
    constructor(
        private supplierService: SupplierService,
        private purchaseService: PurchaseService,
    ) {}

    @Query()
    @Allow(supplierPermission.Read)
    suppliers(@Ctx() ctx: RequestContext, @Args() args: { options?: any }) {
        return this.supplierService.findAll(ctx, args.options);
    }

    @Query()
    @Allow(supplierPermission.Read)
    supplier(@Ctx() ctx: RequestContext, @Args() args: { id: ID }) {
        return this.supplierService.findOne(ctx, args.id);
    }

    @Mutation()
    @Allow(supplierPermission.Create)
    createSupplier(@Ctx() ctx: RequestContext, @Args() args: { input: CreateSupplierInput }) {
        return this.supplierService.create(ctx, args.input);
    }

    @Mutation()
    @Allow(supplierPermission.Update)
    updateSupplier(@Ctx() ctx: RequestContext, @Args() args: { input: UpdateSupplierInput }) {
        return this.supplierService.update(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(supplierPermission.Delete)
    deleteSupplier(@Ctx() ctx: RequestContext, @Args() args: { id: ID }) {
        return this.supplierService.delete(ctx, args.id);
    }

    @Query()
    @Allow(purchasePermission.Read)
    purchases(@Ctx() ctx: RequestContext, @Args() args: { options?: any }) {
        return this.purchaseService.findAll(ctx, args.options);
    }

    @Query()
    @Allow(purchasePermission.Read)
    purchase(@Ctx() ctx: RequestContext, @Args() args: { id: ID }) {
        return this.purchaseService.findOne(ctx, args.id);
    }

    @Transaction()
    @Mutation()
    @Allow(purchasePermission.Create)
    createPurchase(@Ctx() ctx: RequestContext, @Args() args: { input: CreatePurchaseInput }) {
        return this.purchaseService.create(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(purchasePermission.Update)
    updatePurchase(@Ctx() ctx: RequestContext, @Args() args: { input: UpdatePurchaseInput }) {
        return this.purchaseService.update(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(purchasePermission.Update)
    cancelPurchase(@Ctx() ctx: RequestContext, @Args() args: { id: ID }) {
        return this.purchaseService.cancel(ctx, args.id);
    }

    @Transaction()
    @Mutation()
    @Allow(purchasePermission.Update)
    recordPurchasePayment(@Ctx() ctx: RequestContext, @Args() args: { input: RecordPurchasePaymentInput }) {
        return this.purchaseService.recordPayment(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(receivePurchasePermission.Permission)
    receivePurchase(@Ctx() ctx: RequestContext, @Args() args: { id: ID }) {
        return this.purchaseService.receive(ctx, args.id);
    }
}
