import { PermissionDefinition } from '@vendure/core';

export const loggerCtx = 'ReportsPlugin';

export const viewReportsPermission = new PermissionDefinition({
    name: 'ViewReports',
    description: 'Allows viewing sales, inventory and purchasing reports and the owner dashboard',
});
