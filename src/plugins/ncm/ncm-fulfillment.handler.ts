import { FulfillmentHandler, LanguageCode, Order, RequestContext } from '@vendure/core';
import { NCM_FULFILLMENT_METHOD } from './constants';
import { NcmService } from './services/ncm.service';

let ncmService: NcmService;

/**
 * Choose "NCM" as the fulfillment handler on a shipping method; fulfilling the order then
 * books the parcel with Nepal Can Move (collecting any unpaid balance as COD) and stores
 * NCM's order id as the tracking code.
 */
export const ncmFulfillmentHandler = new FulfillmentHandler({
    code: 'ncm-fulfillment',
    description: [{ languageCode: LanguageCode.en, value: 'Nepal Can Move (NCM)' }],
    args: {},
    init: injector => {
        ncmService = injector.get(NcmService);
    },
    createFulfillment: async (ctx: RequestContext, orders: Order[]) => {
        const trackingCode = await ncmService.createShipment(ctx, orders[0].id);
        return { method: NCM_FULFILLMENT_METHOD, trackingCode };
    },
});
