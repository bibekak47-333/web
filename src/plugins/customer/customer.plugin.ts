import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomCustomerFields {
        whatsappNumber?: string | null;
        socialHandle?: string | null;
        acquisitionChannel?: string | null;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.0.0',
    dashboard: '../dashboard/index.tsx',
    configuration: config => {
        // Many Nepali customers order through WhatsApp / social DMs, so keep the contact
        // handle and where they first came from on the customer record.
        config.customFields.Customer.push(
            {
                name: 'whatsappNumber',
                type: 'string',
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'WhatsApp number' }],
            },
            {
                name: 'socialHandle',
                type: 'string',
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Facebook / Instagram / TikTok handle' }],
            },
            {
                name: 'acquisitionChannel',
                type: 'string',
                nullable: true,
                options: ['POS', 'WEBSITE', 'FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'WHATSAPP', 'REFERRAL', 'OTHER'].map(
                    value => ({ value }),
                ),
                label: [{ languageCode: LanguageCode.en, value: 'First came from' }],
            },
        );
        return config;
    },
})
export class CustomerPlugin {}
