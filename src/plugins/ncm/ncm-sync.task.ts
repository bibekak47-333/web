import { RequestContextService, ScheduledTask } from '@vendure/core';
import { NcmService } from './services/ncm.service';

/** Every 30 minutes: advance fulfillments whose NCM parcel has moved. */
export const ncmSyncTask = new ScheduledTask({
    id: 'ncm-sync-shipment-statuses',
    description: 'Sync NCM shipment statuses into Vendure fulfillments',
    schedule: '*/30 * * * *',
    async execute({ injector }) {
        const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
        const updated = await injector.get(NcmService).syncStatuses(ctx);
        return { updated };
    },
});
