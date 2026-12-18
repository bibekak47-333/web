import {
    EventBus,
    LanguageCode,
    Logger,
    PluginCommonModule,
    ProductVariant,
    ProductVariantEvent,
    RequestContext,
    TransactionalConnection,
    Type,
    VendurePlugin,
} from '@vendure/core';
import { randomInt } from 'crypto';

import { adminApiExtensions } from './api/api-extensions';
import { BARCODE_PLUGIN_OPTIONS, loggerCtx } from './constants';
import { BarcodeService } from './services/barcode.service';
import { PluginInitOptions } from './types';
import { OnApplicationBootstrap } from '@nestjs/common';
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
    ) {}

    static init(options: PluginInitOptions): Type<BarcodePlugin> {
        this.options = options;
        return BarcodePlugin;
    }

    async onApplicationBootstrap() {
        // Auto-assign a unique serial code to every newly created variant.
        this.eventBus
            .ofType(ProductVariantEvent)
            .pipe(filter(event => event.type === 'created'))
            .subscribe(async event => {
                try {
                    const variantRepo = this.connection.getRepository(event.ctx, ProductVariant);
                    const variants = await variantRepo.find({
                        where: { id: In(event.entity.map(v => v.id)) },
                    });

                    if (!variants.length) {
                        Logger.warn('No product variant found for created event', loggerCtx);
                        return;
                    }

                    for (const variant of variants) {
                        if (variant.customFields.barcodeConfiguration?.serialCode) continue;

                        const serialCode = await this.generateUniqueSerialCode(event.ctx);
                        variant.customFields.barcodeConfiguration = {
                            serialCode,
                            label: `${variant.translations?.[0]?.name ?? variant.sku} barcode`,
                        };
                    }

                    await variantRepo.save(variants);
                } catch (err) {
                    // Never throw inside an event subscriber: it would surface as an
                    // unhandled rejection and could take the process down.
                    Logger.error(
                        `Failed to assign serial code: ${err instanceof Error ? err.message : err}`,
                        loggerCtx,
                    );
                }
            });
        // NOTE: a previous PaymentSettled subscriber re-saved the variant's own barcode
        // configuration with identical values (a no-op). Stock is now deducted by Vendure
        // core (allocation on order placement, sale on fulfillment), so it was removed.
    }

    /** Cryptographically random, collision-checked serial code (`Subha` + 10 digits). */
    private async generateUniqueSerialCode(ctx: RequestContext): Promise<string> {
        for (let attempt = 0; attempt < 10; attempt++) {
            const code = `Subha${randomInt(1_000_000_000, 10_000_000_000)}`;
            const exists = await this.connection
                .getRepository(ctx, ProductVariant)
                .createQueryBuilder('variant')
                .where(`(\"variant\".\"customFieldsBarcodeconfiguration\"->>'serialCode') = :code`, { code })
                .getCount();
            if (!exists) return code;
        }
        throw new Error('Could not generate a unique serial code after 10 attempts');
    }
}
