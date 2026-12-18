import { OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    LanguageCode,
    Logger,
    Order,
    OrderPlacedEvent,
    PluginCommonModule,
    TransactionalConnection,
    VendurePlugin,
} from '@vendure/core';
import { loggerCtx, SALES_CHANNELS, SalesChannel } from './constants';
import { nepalPaymentHandlers } from './handlers/manual-payment.handler';

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomOrderFields {
        /** Where the sale came from; see SALES_CHANNELS */
        salesChannel?: SalesChannel | null;
    }
}

/**
 * Tags every order with the channel it came from (POS, website, Facebook, Instagram,
 * TikTok, WhatsApp) and registers the payment methods used in Nepal.
 *
 * Social / WhatsApp orders are created by staff as draft orders in the dashboard, where
 * `salesChannel` shows up as a normal order field. Orders with no channel set are tagged
 * automatically when placed: POS if flagged offline, otherwise WEBSITE.
 */
@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.0.0',
    configuration: config => {
        config.paymentOptions.paymentMethodHandlers.push(...nepalPaymentHandlers);
        config.customFields.Order.push({
            name: 'salesChannel',
            type: 'string',
            nullable: true,
            public: false,
            options: SALES_CHANNELS.map(value => ({ value })),
            label: [{ languageCode: LanguageCode.en, value: 'Sales channel' }],
        });
        return config;
    },
})
export class SalesPlugin implements OnApplicationBootstrap {
    constructor(
        private eventBus: EventBus,
        private connection: TransactionalConnection,
    ) {}

    onApplicationBootstrap() {
        this.eventBus.ofType(OrderPlacedEvent).subscribe(async event => {
            try {
                const order = event.order;
                if (order.customFields?.salesChannel) return;
                const channel: SalesChannel = order.customFields?.isOfflineOrder ? 'POS' : 'WEBSITE';
                await this.connection
                    .getRepository(event.ctx, Order)
                    .update({ id: order.id }, { customFields: { salesChannel: channel } });
            } catch (err) {
                Logger.error(`Failed to tag sales channel: ${err instanceof Error ? err.message : err}`, loggerCtx);
            }
        });
    }
}
