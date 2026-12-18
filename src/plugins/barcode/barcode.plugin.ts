import {
    EventBus,
    LanguageCode,
    OrderStateTransitionEvent,
    PluginCommonModule,
    ProductVariant,
    ProductVariantEvent,
    ProductVariantService,
    TransactionalConnection,
    Type,
    VendurePlugin,
} from '@vendure/core';

import { adminApiExtensions } from './api/api-extensions';
import { BARCODE_PLUGIN_OPTIONS } from './constants';
import { BarcodeService } from './services/barcode.service';
import { PluginInitOptions } from './types';
import { NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { filter } from 'rxjs/operators';
import { In } from 'typeorm';
import { BarcodeResolver, ProductVariantStockResolver } from './api/barcode.resolver';

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomProductVariantFields {
        barcodeConfiguration: {
            serialCode: string;
            label: string;
        };
    }

    interface CustomOrderLineFields {
        serialCodes: string[];
    }

    interface CustomOrderFields {
        isOfflineOrder: boolean;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [{ provide: BARCODE_PLUGIN_OPTIONS, useFactory: () => BarcodePlugin.options }, BarcodeService],
    configuration: config => {
        config.customFields.ProductVariant.push({
            name: 'barcodeConfiguration',
            type: 'struct',
            fields: [
                { name: 'serialCode', type: 'string' },
                { name: 'label', type: 'string' },
            ],
            label: [{ languageCode: LanguageCode.en, value: 'Barcode Configuration' }],
        });

        config.customFields.OrderLine.push({
            name: 'serialCodes',
            type: 'string',
            list: true,
            nullable: true,
            public: true,
            label: [{ languageCode: LanguageCode.en, value: 'Serial Codes' }],
        });

        config.customFields.Order.push({
            name: 'isOfflineOrder',
            type: 'boolean',
            defaultValue: false,
            nullable: true,
            label: [{ languageCode: LanguageCode.en, value: 'Is Offline Order' }],
        });
        return config;
    },
    compatibility: '^3.0.0',
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [BarcodeResolver, ProductVariantStockResolver],
    },
    dashboard: '../dashboard/index.tsx',
})
export class BarcodePlugin implements OnApplicationBootstrap {
    static options: PluginInitOptions;

    constructor(
        private eventBus: EventBus,
        private connection: TransactionalConnection,
        private productVariantService: ProductVariantService,
    ) {}

    static init(options: PluginInitOptions): Type<BarcodePlugin> {
        this.options = options;
        return BarcodePlugin;
    }

    async onApplicationBootstrap() {
        this.eventBus
            .ofType(ProductVariantEvent)
            .pipe(filter(event => event.type === 'created'))
            .subscribe(async event => {
                const variantRepo = this.connection.getRepository(event.ctx, ProductVariant);
                const variants = await variantRepo.find({
                    where: { id: In(event.entity.map(v => v.id)) },
                });

                if (!variants.length) throw new NotFoundException('No product variant found');

                for (const variant of variants) {
                    if (variant.customFields.barcodeConfiguration?.serialCode) continue;

                    const random = Math.floor(1000000000 + Math.random() * 9000000000);
                    const finalizedCode = `Subha${random}`;

                    variant.customFields.barcodeConfiguration = {
                        serialCode: finalizedCode,
                        label: `${variant.translations[0].name} barcode`,
                    };
                }

                await variantRepo.save(variants);
            });

        this.eventBus
            .ofType(OrderStateTransitionEvent)
            .pipe(filter(event => event.toState === 'PaymentSettled'))
            .subscribe(async event => {
                for (const line of event.order.lines) {
                    const serialCodes: string[] = (line as any).customFields?.serialCodes ?? [];
                    if (serialCodes.length > 0) {
                        const productVariant = line.productVariant;
                        const currentConfig = productVariant.customFields?.barcodeConfiguration;
                        if (currentConfig && currentConfig.serialCode) {
                            const isSold = serialCodes.includes(currentConfig.serialCode);
                            if (isSold) {
                                await this.productVariantService.update(event.ctx, [
                                    {
                                        id: productVariant.id,
                                        customFields: {
                                            barcodeConfiguration: {
                                                serialCode: currentConfig.serialCode,
                                                label: currentConfig.label,
                                            },
                                        },
                                    },
                                ]);
                            }
                        }
                    }
                }
            });
    }
}
