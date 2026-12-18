import { Inject, Injectable } from '@nestjs/common';
import {
    RequestContext,
    TransactionalConnection,
    OrderService,
    Order,
    OrderLine,
    ProductVariant,
    Logger,
    ProductVariantService,
    UserInputError,
    InternalServerError,
    EntityNotFoundError,
    GlobalSettingsService,
    isGraphQlErrorResult,
} from '@vendure/core';
import { GlobalFlag } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import { BARCODE_PLUGIN_OPTIONS } from '../constants';
import { PluginInitOptions } from '../types';
import bwip from 'bwip-js';
import {
    AddItemToDraftOrderInput,
    LowStockVariant,
    PosOrderResponse,
    SearchOrderResponse,
    UpdateStockResponse,
} from '../../../codegen/adminTypes';

const MAX_GRAPHQL_INT = 2147483647;

@Injectable()
export class BarcodeService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private productVariantService: ProductVariantService,
        private globalSettingsService: GlobalSettingsService,
        @Inject(BARCODE_PLUGIN_OPTIONS) private options: PluginInitOptions,
    ) {}

    async posOrder(ctx: RequestContext, serialCode: string): Promise<PosOrderResponse> {
        const variant = await this.findVariantBySerialCodeWithStock(ctx, serialCode);

        if (!variant) {
            throw new UserInputError('Invalid Serial Code - Corresponding product variant not found');
        }

        try {
            const newStock = variant.stockLevels[0].stockOnHand - 1;
            await this.productVariantService.update(ctx, [{ id: variant.id, stockOnHand: newStock }]);

            return {
                success: true,
                message: `Order placed successfully for variant ID: ${variant.id} - New stockOnHand: ${newStock}`,
            };
        } catch (err: any) {
            Logger.error(err.message, 'BarcodeService');
            throw new InternalServerError('An error occurred while processing the order');
        }
    }

    async searchProductVariantBySerialCode(
        ctx: RequestContext,
        serialCode: string,
    ): Promise<ProductVariant | null> {
        const variant = await this.connection
            .getRepository(ctx, ProductVariant)
            .createQueryBuilder('variant')
            .leftJoinAndSelect('variant.product', 'product')
            .leftJoinAndSelect('variant.translations', 'translations')
            .where(`("variant"."customFieldsBarcodeconfiguration"->>'serialCode') = :code`, {
                code: serialCode,
            })
            .getOne();

        if (!variant) return null;

        return variant;
    }

    async updateStock(
        ctx: RequestContext,
        serialCode: string,
        quantity: number,
    ): Promise<UpdateStockResponse> {
        if (quantity === 0) {
            throw new UserInputError(
                'Quantity cannot be zero. Use a positive number to increase or negative to decrease stock.',
            );
        }

        const variant = await this.findVariantBySerialCodeWithStock(ctx, serialCode);

        if (!variant) {
            throw new UserInputError('Invalid Serial Code - Corresponding product variant not found');
        }

        if (!variant.stockLevels?.length) {
            throw new UserInputError('Product variant has no stock levels configured');
        }

        const currentStock = variant.stockLevels[0].stockOnHand;
        const newStockLevel = currentStock + quantity;

        if (newStockLevel < 0) {
            throw new UserInputError(
                `Cannot decrease stock below 0. Current: ${currentStock}, Requested change: ${quantity}`,
            );
        }

        try {
            await this.productVariantService.update(ctx, [{ id: variant.id, stockOnHand: newStockLevel }]);

            const direction = quantity > 0 ? 'increased' : 'decreased';
            return {
                success: true,
                message: `Stock ${direction} for variant ID: ${variant.id}. Previous: ${currentStock}, Change: ${quantity > 0 ? '+' : ''}${quantity}, New: ${newStockLevel}`,
                newStockLevel,
            };
        } catch (err) {
            Logger.error(err instanceof Error ? err.message : 'Unknown error', 'BarcodeService');
            throw new InternalServerError(
                `An error occurred while updating stock: ${err instanceof Error ? err.message : 'Unknown error'}`,
            );
        }
    }

    async createBarcode(ctx: RequestContext, serialCode: string) {
        const variant = await this.searchProductVariantBySerialCode(ctx, serialCode);

        if (!variant) {
            throw new EntityNotFoundError('No variant exists linked to this barcode', serialCode);
        }

        try {
            // SVG rather than a PNG: the label stretches the barcode to a fixed 54mm x 8mm box,
            // and resampling a bitmap into that box lands the narrow bars on fractional printer
            // dots, so they come out uneven and blurry. The thermal printer rasterises the paths
            // at its own resolution, so every bar edge falls on a whole dot.
            const barcode = bwip.toSVG({
                bcid: 'code128',
                text: serialCode,
                // The serial is printed as its own text line on the label, so it is left out
                // of the image to keep it aligned with the rest of the label text.
                includetext: false,
                scale: 3,
                height: 12,
                // No horizontal padding: it would sit inside the image and push the bars right
                // of the label text. The quiet zone is the blank left margin of the label
                // instead, which keeps the bars aligned whatever the code's length.
                paddingwidth: 0,
                paddingheight: 2,
            });

            const fullVariant = await this.connection
                .getRepository(ctx, ProductVariant)
                .findOne({ where: { id: variant.id } });

            return {
                title: 'Subhakamana Store',
                barcode: `data:image/svg+xml;base64,${Buffer.from(barcode).toString('base64')}`,
                customLabel: fullVariant?.customFields?.barcodeConfiguration?.label,
            };
        } catch (error) {
            Logger.error(error as string);
            throw new InternalServerError(error as string);
        }
    }

    async getLowStockVariants(ctx: RequestContext): Promise<LowStockVariant[]> {
        const settings = await this.globalSettingsService.getSettings(ctx);
        const globalThreshold = settings.outOfStockThreshold;
        const globalTrackInventory = settings.trackInventory;

        const variantRepo = this.connection.getRepository(ctx, ProductVariant);

        const qb = variantRepo
            .createQueryBuilder('pv')
            .innerJoin('pv.translations', 'pvt', 'pvt.languageCode = :lang', {
                lang: ctx.languageCode,
            })
            .leftJoin('pv.stockLevels', 'sl')
            .select('pv.id', 'id')
            .addSelect('pv.sku', 'sku')
            .addSelect('pvt.name', 'variantName')
            .addSelect('COALESCE(SUM(sl.stockOnHand - sl.stockAllocated), 0)', 'availableStock')
            .addSelect('pv.outOfStockThreshold', 'outOfStockThreshold')
            .addSelect('pv.useGlobalOutOfStockThreshold', 'useGlobalOutOfStockThreshold')
            .addSelect('pv.trackInventory', 'trackInventory')
            .where('pv.deletedAt IS NULL')
            .andWhere('pv.enabled = :enabled', { enabled: true })
            .groupBy('pv.id')
            .addGroupBy('pv.sku')
            .addGroupBy('pvt.name')
            .addGroupBy('pv.outOfStockThreshold')
            .addGroupBy('pv.useGlobalOutOfStockThreshold')
            .addGroupBy('pv.trackInventory');

        const allRows: Array<{
            id: string;
            sku: string;
            variantName: string;
            availableStock: string;
            outOfStockThreshold: number;
            useGlobalOutOfStockThreshold: boolean;
            trackInventory: GlobalFlag;
        }> = await qb.getRawMany();

        return allRows
            .filter(row => {
                const tracksInventory =
                    row.trackInventory === GlobalFlag.TRUE ||
                    (row.trackInventory === GlobalFlag.INHERIT && globalTrackInventory);

                if (!tracksInventory) return false;

                const threshold = row.useGlobalOutOfStockThreshold
                    ? globalThreshold
                    : row.outOfStockThreshold;
                const available = Number(row.availableStock);

                return available <= threshold;
            })
            .map(row => ({
                id: row.id,
                name: row.variantName,
                sku: row.sku,
                availableStock: Number(row.availableStock),
            }));
    }

    /**
     * The number Vendure will actually let you sell: stockOnHand minus stock already
     * allocated to other orders, minus the out-of-stock threshold. This is the same
     * figure `addItemToOrder` and the ArrangingPayment transition check against, so a
     * scan that passes here will not be rejected later on.
     */
    async getSaleableStock(ctx: RequestContext, variant: ProductVariant): Promise<number> {
        const saleable = await this.productVariantService.getSaleableStockLevel(ctx, variant);

        // Variants that don't track inventory come back as Number.MAX_SAFE_INTEGER,
        // which overflows a 32-bit GraphQL Int.
        return Math.min(saleable, MAX_GRAPHQL_INT);
    }

    async updateOrderLineSerialCodes(
        ctx: RequestContext,
        orderLineId: ID,
        serialCodes: string[],
    ): Promise<OrderLine> {
        await this.connection
            .getRepository(ctx, OrderLine)
            .update({ id: orderLineId }, { customFields: { serialCodes } });

        const updatedLine = await this.connection
            .getRepository(ctx, OrderLine)
            .findOne({ where: { id: orderLineId }, relations: ['productVariant'] });

        if (!updatedLine) {
            throw new InternalServerError(`Order line not found: ${orderLineId}`);
        }

        return updatedLine;
    }

    async searchOrderBySerialCode(ctx: RequestContext, serialCode: string): Promise<SearchOrderResponse> {
        const orderLine = await this.connection
            .getRepository(ctx, OrderLine)
            .createQueryBuilder('lines')
            .leftJoinAndSelect('lines.order', 'order')
            .where(`CAST(lines."customFieldsSerialcodes" AS jsonb) @> :code::jsonb`, {
                code: JSON.stringify([serialCode]),
            })
            .getOne();

        if (orderLine?.order) {
            return {
                success: true,
                message: `${orderLine.order.id}`,
            };
        }

        throw new UserInputError('Order not found');
    }

    async addItemToDraftOrder(ctx: RequestContext, orderId: ID, input: AddItemToDraftOrderInput) {
        const order = await this.orderService.findOne(ctx, orderId);

        if (!order) {
            throw new UserInputError('Order not found');
        }

        const existingLine = order.lines.find(
            (line: OrderLine) => line.productVariantId === input.productVariantId,
        );

        let updatedOrder;

        if (existingLine) {
            updatedOrder = await this.orderService.adjustOrderLine(
                ctx,
                orderId,
                existingLine.id,
                existingLine.quantity + input.quantity,
            );

            const existingCodes: string[] = (existingLine.customFields as any)?.serialCodes ?? [];

            const serialCodes = [...existingCodes, ...(input.serialCode ?? [])];

            await this.connection.getRepository(ctx, OrderLine).update(
                { id: existingLine.id },
                {
                    customFields: {
                        ...(existingLine.customFields || {}),
                        serialCodes,
                    },
                },
            );
        } else {
            updatedOrder = await this.orderService.addItemToOrder(
                ctx,
                orderId,
                input.productVariantId,
                input.quantity,
                {
                    ...input.customFields,
                    serialCodes: input.serialCode ?? [],
                },
            );
        }

        return updatedOrder;
    }

    async completeOfflineOrder(ctx: RequestContext, orderId: ID) {
        const order = await this.orderService.findOne(ctx, orderId);

        if (!order) {
            throw new UserInputError('Order not found');
        }

        await this.connection.getRepository(ctx, Order).update(orderId, {
            customFields: { isOfflineOrder: true },
        });

        const transitionResult = await this.orderService.transitionToState(ctx, orderId, 'ArrangingPayment');

        if (isGraphQlErrorResult(transitionResult)) {
            // `message` is only ever "Cannot transition Order from A to B"; `transitionError`
            // carries the actual reason, such as which variants have insufficient stock.
            throw new InternalServerError(transitionResult.transitionError || transitionResult.message);
        }

        const updated = await this.orderService.findOne(ctx, orderId);

        return {
            id: updated!.id,
            code: updated!.code,
            state: updated!.state,
        };
    }

    private async findVariantBySerialCodeWithStock(ctx: RequestContext, serialCode: string) {
        const result = await this.connection
            .getRepository(ctx, ProductVariant)
            .createQueryBuilder('variant')
            .leftJoinAndSelect('variant.stockLevels', 'stockLevels')
            .where(`"variant"."customFieldsBarcodeconfiguration"->>'serialCode' = :serialCode`, {
                serialCode,
            })
            .getOne();

        return result;
    }
}
