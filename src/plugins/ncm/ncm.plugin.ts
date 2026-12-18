import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { NcmAdminResolver } from './api/admin.resolver';
import { adminApiExtensions } from './api/api-extensions';
import { ncmFulfillmentHandler } from './ncm-fulfillment.handler';
import { ncmShippingCalculator } from './ncm-shipping.calculator';
import { ncmSyncTask } from './ncm-sync.task';
import { NcmClient } from './services/ncm.client';
import { NcmService } from './services/ncm.service';

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomOrderFields {
        /** NCM destination branch chosen by the customer / staff */
        ncmDestinationBranch?: string | null;
    }
    interface CustomProductVariantFields {
        weightKg?: number | null;
    }
    interface CustomFulfillmentFields {
        ncmStatus?: string | null;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [NcmClient, NcmService],
    exports: [NcmClient, NcmService],
    adminApiExtensions: { schema: adminApiExtensions, resolvers: [NcmAdminResolver] },
    configuration: config => {
        config.shippingOptions.fulfillmentHandlers.push(ncmFulfillmentHandler);
        config.shippingOptions.shippingCalculators.push(ncmShippingCalculator);
        config.schedulerOptions.tasks = [...(config.schedulerOptions.tasks ?? []), ncmSyncTask];

        config.customFields.Order.push({
            name: 'ncmDestinationBranch',
            type: 'string',
            nullable: true,
            public: true,
            label: [{ languageCode: LanguageCode.en, value: 'NCM destination branch' }],
        });
        config.customFields.ProductVariant.push({
            name: 'weightKg',
            type: 'float',
            nullable: true,
            label: [{ languageCode: LanguageCode.en, value: 'Weight (kg)' }],
        });
        config.customFields.Fulfillment.push({
            name: 'ncmStatus',
            type: 'string',
            nullable: true,
            readonly: true,
            public: true,
            label: [{ languageCode: LanguageCode.en, value: 'NCM status' }],
        });
        return config;
    },
    compatibility: '^3.0.0',
})
export class NcmPlugin {}
