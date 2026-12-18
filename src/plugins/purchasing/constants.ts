import { CrudPermissionDefinition, PermissionDefinition } from '@vendure/core';

export const loggerCtx = 'PurchasingPlugin';

export const supplierPermission = new CrudPermissionDefinition('Supplier');
export const purchasePermission = new CrudPermissionDefinition('Purchase');
export const receivePurchasePermission = new PermissionDefinition({
    name: 'ReceivePurchase',
    description: 'Allows receiving a purchase bill into stock',
});
