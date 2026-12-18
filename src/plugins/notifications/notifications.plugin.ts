import { OnApplicationBootstrap } from '@nestjs/common';
import {
    EventBus,
    FulfillmentStateTransitionEvent,
    Logger,
    Order,
    OrderLine,
    OrderPlacedEvent,
    PluginCommonModule,
    ProductVariantService,
    RequestContext,
    TransactionalConnection,
    VendurePlugin,
} from '@vendure/core';
import { loggerCtx } from './constants';
import { NotificationService } from './services/notification.service';

const rs = (minor: number) => `Rs ${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Event-driven notifications:
 *  - customer: order received, order shipped (with NCM tracking code), order delivered
 *  - owner:    new order (with channel), low-stock warnings after each sale
 * Delivery transport is configured in NotificationService (Sparrow SMS or a webhook).
 */
@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [NotificationService],
    compatibility: '^3.0.0',
})
export class NotificationsPlugin implements OnApplicationBootstrap {
    constructor(
        private eventBus: EventBus,
        private connection: TransactionalConnection,
        private notifications: NotificationService,
        private productVariantService: ProductVariantService,
    ) {}

    onApplicationBootstrap() {
        this.eventBus.ofType(OrderPlacedEvent).subscribe(e => this.safe(() => this.onOrderPlaced(e.ctx, e.order)));
        this.eventBus
            .ofType(FulfillmentStateTransitionEvent)
            .subscribe(e => this.safe(() => this.onFulfillment(e)));
    }

    private async safe(fn: () => Promise<void>) {
        try {
            await fn();
        } catch (err) {
            Logger.error(`Notification failed: ${err instanceof Error ? err.message : err}`, loggerCtx);
        }
    }

    private customerPhone(order: Order): string | undefined {
        return (
            order.shippingAddress?.phoneNumber ||
            order.customer?.phoneNumber ||
            (order.customer?.customFields as any)?.whatsappNumber ||
            undefined
        );
    }

    private async onOrderPlaced(ctx: RequestContext, placed: Order) {
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: placed.id }, relations: ['customer'] });
        if (!order) return;
        const name = order.customer?.firstName ?? 'there';

        await this.notifications.send(
            this.customerPhone(order),
            `Namaste ${name}! Your Subhakamana order ${order.code} (${rs(order.totalWithTax)}) is confirmed. We'll message you when it ships.`,
        );

        const cf = order.customFields as any;
        const channel = cf?.salesChannel ?? (cf?.isOfflineOrder ? 'POS' : 'online');
        await this.notifications.send(
            this.notifications.ownerPhone,
            `New order ${order.code}: ${rs(order.totalWithTax)} via ${channel}.`,
        );

        await this.checkLowStock(ctx, order);
    }

    private async checkLowStock(ctx: RequestContext, order: Order) {
        if (!this.notifications.ownerPhone) return;
        const lines = await this.connection.getRepository(ctx, OrderLine).find({
            where: { order: { id: order.id } },
            relations: ['productVariant', 'productVariant.stockLevels'],
        });
        const low: string[] = [];
        for (const line of lines) {
            const v = line.productVariant;
            if (!v) continue;
            const saleable = await this.productVariantService.getSaleableStockLevel(ctx, v);
            if (saleable <= this.notifications.lowStockThreshold) {
                low.push(`${v.sku} (${Math.max(saleable, 0)} left)`);
            }
        }
        if (low.length) {
            await this.notifications.send(this.notifications.ownerPhone, `Low stock: ${low.join(', ')}. Time to reorder.`);
        }
    }

    private async onFulfillment(e: FulfillmentStateTransitionEvent) {
        if (e.toState !== 'Shipped' && e.toState !== 'Delivered') return;
        const order = await this.connection
            .getRepository(e.ctx, Order)
            .createQueryBuilder('order')
            .innerJoin('order.lines', 'line')
            .innerJoin('line.fulfillmentLines', 'fl')
            .leftJoinAndSelect('order.customer', 'customer')
            .where('fl.fulfillmentId = :id', { id: e.fulfillment.id })
            .getOne();
        if (!order) return;
        const name = order.customer?.firstName ?? 'there';
        const phone = this.customerPhone(order);

        if (e.toState === 'Shipped') {
            const tracking = e.fulfillment.trackingCode ? ` Tracking (${e.fulfillment.method}): ${e.fulfillment.trackingCode}.` : '';
            await this.notifications.send(phone, `Hi ${name}, your order ${order.code} is on its way.${tracking}`);
        } else {
            await this.notifications.send(
                phone,
                `Hi ${name}, your order ${order.code} was delivered. Thank you for shopping with Subhakamana!`,
            );
        }
    }
}
