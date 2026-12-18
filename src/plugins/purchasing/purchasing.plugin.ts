import {
    EventBus,
    LanguageCode,
    Logger,
    OrderLine,
    OrderPlacedEvent,
    PluginCommonModule,
    TransactionalConnection,
    VendurePlugin,
} from '@vendure/core';
import { OnApplicationBootstrap } from '@nestjs/common';
import { adminApiExtensions } from './api/api-extensions';
import { PurchasingAdminResolver } from './api/admin.resolver';
import { loggerCtx, purchasePermission, receivePurchasePermission, supplierPermission } from './constants';
import { Purchase } from './entities/purchase.entity';
import { PurchaseLine } from './entities/purchase-line.entity';
import { Supplier } from './entities/supplier.entity';
import { PurchaseService } from './services/purchase.service';
import { SupplierService } from './services/supplier.service';

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomProductVariantFields {
        /** Weighted-average landed cost per unit, NPR minor units */
        costPrice?: number | null;
    }
    interface CustomOrderLineFields {
        /** Unit cost snapshot taken when the order was placed, NPR minor units */
        unitCost?: number | null;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [Supplier, Purchase, PurchaseLine],
    providers: [SupplierService, PurchaseService],
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [PurchasingAdminResolver],
    },
    configuration: config => {
        config.authOptions.customPermissions.push(
            supplierPermission,
            purchasePermission,
            receivePurchasePermission,
        );
        config.customFields.ProductVariant.push({
            name: 'costPrice',
            type: 'int',
            nullable: true,
            public: false,
            label: [{ languageCode: LanguageCode.en, value: 'Cost price (NPR, landed, minor units)' }],
        });
        config.customFields.OrderLine.push({
            name: 'unitCost',
            type: 'int',
            nullable: true,
            public: false,
            readonly: true,
            label: [{ languageCode: LanguageCode.en, value: 'Unit cost at sale (NPR, minor units)' }],
        });
        return config;
    },
    compatibility: '^3.0.0',
})
export class PurchasingPlugin implements OnApplicationBootstrap {
    constructor(
        private eventBus: EventBus,
        private connection: TransactionalConnection,
    ) {}

    onApplicationBootstrap() {
        // Freeze the cost of each line when the order is placed so later purchases at a
        // different price never rewrite historical profit.
        this.eventBus.ofType(OrderPlacedEvent).subscribe(async event => {
            try {
                const repo = this.connection.getRepository(event.ctx, OrderLine);
                const lines = await repo.find({
                    where: { order: { id: event.order.id } },
                    relations: ['productVariant'],
                });
                for (const line of lines) {
                    const cost = line.productVariant?.customFields?.costPrice;
                    if (cost != null && line.customFields?.unitCost == null) {
                        await repo.update({ id: line.id }, { customFields: { unitCost: cost } });
                    }
                }
            } catch (err) {
                Logger.error(`Failed to snapshot line costs: ${err instanceof Error ? err.message : err}`, loggerCtx);
            }
        });
    }
}
