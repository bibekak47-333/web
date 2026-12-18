import { LanguageCode, Logger, ShippingCalculator } from '@vendure/core';
import { loggerCtx } from './constants';
import { NcmClient } from './services/ncm.client';

let client: NcmClient;

/** Live NCM rate by destination branch and weight, with a flat fallback if NCM is unreachable. */
export const ncmShippingCalculator = new ShippingCalculator({
    code: 'ncm-shipping-calculator',
    description: [{ languageCode: LanguageCode.en, value: 'NCM live rate' }],
    args: {
        defaultWeightKg: {
            type: 'float',
            defaultValue: 1,
            label: [{ languageCode: LanguageCode.en, value: 'Weight per item (kg) when a variant has none' }],
        },
        deliveryType: {
            type: 'string',
            defaultValue: 'Pickup',
            label: [{ languageCode: LanguageCode.en, value: 'NCM delivery type (Pickup / Collect)' }],
        },
        fallbackRate: {
            type: 'int',
            defaultValue: 15000,
            ui: { component: 'currency-form-input' },
            label: [{ languageCode: LanguageCode.en, value: 'Fallback rate if NCM is unavailable' }],
        },
    },
    init: injector => {
        client = injector.get(NcmClient);
    },
    calculate: async (ctx, order, args) => {
        const destination = String(
            (order.customFields as any)?.ncmDestinationBranch || order.shippingAddress?.city || '',
        ).toUpperCase();
        const weightKg = order.lines.reduce(
            (sum, l) => sum + l.quantity * ((l.productVariant?.customFields as any)?.weightKg ?? args.defaultWeightKg),
            0,
        );
        let price = args.fallbackRate;
        let source = 'fallback';
        if (client.enabled && destination) {
            try {
                price = await client.getShippingRate({
                    from: client.originBranch,
                    to: destination,
                    weightKg,
                    type: args.deliveryType,
                });
                source = 'ncm';
            } catch (err) {
                Logger.warn(`NCM rate lookup failed, using fallback: ${err instanceof Error ? err.message : err}`, loggerCtx);
            }
        }
        return { price, priceIncludesTax: false, taxRate: 0, metadata: { provider: 'NCM', destination, weightKg, source } };
    },
});
