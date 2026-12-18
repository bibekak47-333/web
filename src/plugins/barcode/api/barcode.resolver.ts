import { Args, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { AddItemToDraftOrderInput, Permission } from '@vendure/common/lib/generated-types';
import {
    Allow,
    Ctx,
    RequestContext,
    Transaction,
    OrderLine,
    ProductVariant,
    UnauthorizedError,
} from '@vendure/core';
import { BarcodeService } from '../services/barcode.service';
import {
    BarcodeResponse,
    LowStockVariant,
    MutationPosOrderArgs,
    MutationUpdateOrderLineSerialCodesArgs,
    MutationUpdateStockArgs,
    PosOrderResponse,
    SearchOrderResponse,
    UpdateStockResponse,
} from '../../../codegen/adminTypes';

@Resolver()
export class BarcodeResolver {
    constructor(private barcodeService: BarcodeService) {}

    @Query()
    async printBarcode(
        @Ctx() ctx: RequestContext,
        @Args('serialCode') serialCode: string,
    ): Promise<BarcodeResponse> {
        return this.barcodeService.createBarcode(ctx, serialCode);
    }

    @Transaction()
    @Mutation()
    async posOrder(
        @Ctx() ctx: RequestContext,
        @Args() { input }: MutationPosOrderArgs,
    ): Promise<PosOrderResponse> {
        const requestToken = ctx.req?.headers['x-pos-token'];

        if (!this.checkRequestToken(requestToken as string)) {
            throw new UnauthorizedError();
        }
        return this.barcodeService.posOrder(ctx, input.serialCode);
    }

    @Query()
    async searchProductVariantBySerialCode(
        @Ctx() ctx: RequestContext,
        @Args('serialCode') serialCode: string,
    ): Promise<ProductVariant | null> {
        return this.barcodeService.searchProductVariantBySerialCode(ctx, serialCode);
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async lowStockVariants(@Ctx() ctx: RequestContext): Promise<LowStockVariant[]> {
        return this.barcodeService.getLowStockVariants(ctx);
    }

    @Transaction()
    @Mutation()
    async updateStock(
        @Ctx() ctx: RequestContext,
        @Args() { input }: MutationUpdateStockArgs,
    ): Promise<UpdateStockResponse> {
        const requestToken = ctx.req?.headers['x-pos-token'];

        if (!this.checkRequestToken(requestToken as string)) {
            throw new UnauthorizedError();
        }
        return this.barcodeService.updateStock(ctx, input.serialCode, input.quantity);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async updateOrderLineSerialCodes(
        @Ctx() ctx: RequestContext,
        @Args() { input }: MutationUpdateOrderLineSerialCodesArgs,
    ): Promise<OrderLine> {
        return this.barcodeService.updateOrderLineSerialCodes(ctx, input.orderLineId, input.serialCodes);
    }

    @Query()
    async searchOrderBySerialCode(
        @Ctx() ctx: RequestContext,
        @Args('serialCode') serialCode: string,
    ): Promise<SearchOrderResponse> {
        return this.barcodeService.searchOrderBySerialCode(ctx, serialCode);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.CreateOrder)
    async addItemToDraftOrder(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; input: AddItemToDraftOrderInput },
    ) {
        return this.barcodeService.addItemToDraftOrder(ctx, args.orderId, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async completeOfflineOrder(@Ctx() ctx: RequestContext, @Args() { input }: { input: { orderId: ID } }) {
        return this.barcodeService.completeOfflineOrder(ctx, input.orderId);
    }

    private checkRequestToken(requestToken: string) {
        return requestToken === process.env.POS_REQUEST_TOKEN;
    }
}

@Resolver('ProductVariant')
export class ProductVariantStockResolver {
    constructor(private barcodeService: BarcodeService) {}

    @ResolveField()
    async saleableStock(@Ctx() ctx: RequestContext, @Parent() variant: ProductVariant): Promise<number> {
        return this.barcodeService.getSaleableStock(ctx, variant);
    }
}
