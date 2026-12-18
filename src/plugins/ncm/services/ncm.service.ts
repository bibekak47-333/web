import { Injectable } from '@nestjs/common';
import {
    Fulfillment,
    Logger,
    Order,
    OrderService,
    Payment,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import type { OrderAddress } from '@vendure/common/lib/generated-types';
import { In } from 'typeorm';
import { loggerCtx, NCM_FULFILLMENT_METHOD } from '../constants';
import { NcmClient } from './ncm.client';

type TargetState = 'Shipped' | 'Delivered' | null;

/** Maps NCM's free-text status onto a Vendure fulfillment state. */
export function mapNcmStatus(status: string): TargetState {
    const s = status.toLowerCase();
    if (s.includes('delivered') && !s.includes('not')) return 'Delivered';
    if (
        s.includes('sent for delivery') ||
        s.includes('dispatched') ||
        s.includes('arrived') ||
        s.includes('pickup complete') ||
        s.includes('picked')
    ) {
        return 'Shipped';
    }
    return null;
}

@Injectable()
export class NcmService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private client: NcmClient,
    ) {}

    /** Creates the NCM parcel for an order and returns the tracking code. */
    async createShipment(ctx: RequestContext, orderId: Order['id']): Promise<string> {
        const order = await this.connection.getRepository(ctx, Order).findOne({
            where: { id: orderId },
            relations: ['customer', 'lines', 'lines.productVariant'],
        });
        if (!order) throw new Error(`Order ${orderId} not found`);

        const addr: Partial<OrderAddress> = order.shippingAddress ?? {};
        const phone = addr.phoneNumber || order.customer?.phoneNumber || '';
        if (!phone) throw new Error('A phone number is required to create an NCM shipment');
        const destination = String(
            (order.customFields as any)?.ncmDestinationBranch || addr.city || '',
        ).toUpperCase();
        if (!destination) throw new Error('A destination branch / city is required for an NCM shipment');

        const settled = await this.connection
            .getRepository(ctx, Payment)
            .find({ where: { order: { id: order.id }, state: 'Settled' } });
        const paid = settled.reduce((sum, p) => sum + p.amount, 0);
        const codRupees = Math.max(0, Math.round((order.totalWithTax - paid) / 100));

        const parcel = order.lines
            .map(l => `${l.quantity} x ${l.productVariant?.name ?? l.productVariant?.sku ?? 'item'}`)
            .join(', ')
            .slice(0, 250);

        const { orderid } = await this.client.createOrder({
            name: addr.fullName || [order.customer?.firstName, order.customer?.lastName].filter(Boolean).join(' '),
            phone,
            phone2: (order.customer?.customFields as any)?.whatsappNumber || undefined,
            cod_charge: String(codRupees),
            address: [addr.streetLine1, addr.streetLine2, addr.city].filter(Boolean).join(', '),
            fbranch: this.client.originBranch,
            branch: destination,
            package: parcel,
            vref_id: order.code,
        });
        Logger.info(`Created NCM order ${orderid} for ${order.code} (COD Rs ${codRupees})`, loggerCtx);
        return String(orderid);
    }

    /** Polls NCM for every open NCM fulfillment and advances its state. Returns the number updated. */
    async syncStatuses(ctx: RequestContext): Promise<number> {
        if (!this.client.enabled) return 0;
        const open = await this.connection.getRepository(ctx, Fulfillment).find({
            where: { method: NCM_FULFILLMENT_METHOD, state: In(['Pending', 'Shipped']) as any },
        });

        let updated = 0;
        for (const f of open) {
            try {
                const history = await this.client.getOrderStatus(f.trackingCode);
                const latest = history[history.length - 1];
                if (!latest) continue;

                await this.connection
                    .getRepository(ctx, Fulfillment)
                    .update({ id: f.id }, { customFields: { ncmStatus: latest.status } } as any);

                const target = mapNcmStatus(latest.status);
                if (!target || target === f.state) continue;

                if (target === 'Delivered' && f.state === 'Pending') {
                    await this.orderService.transitionFulfillmentToState(ctx, f.id, 'Shipped');
                }
                const result = await this.orderService.transitionFulfillmentToState(ctx, f.id, target);
                if ((result as any)?.errorCode) {
                    Logger.warn(`Could not move fulfillment ${f.id} to ${target}: ${(result as any).message}`, loggerCtx);
                } else {
                    updated++;
                }
            } catch (err) {
                Logger.error(
                    `NCM sync failed for ${f.trackingCode}: ${err instanceof Error ? err.message : err}`,
                    loggerCtx,
                );
            }
        }
        return updated;
    }
}
