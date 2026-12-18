import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ReportsAdminResolver } from './api/admin.resolver';
import { adminApiExtensions } from './api/api-extensions';
import { viewReportsPermission } from './constants';
import { ReportsService } from './services/reports.service';

/** Read-only analytics for the owner. Depends on PurchasingPlugin (costs) and SalesPlugin (channels). */
@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [ReportsService],
    adminApiExtensions: { schema: adminApiExtensions, resolvers: [ReportsAdminResolver] },
    configuration: config => {
        config.authOptions.customPermissions.push(viewReportsPermission);
        return config;
    },
    dashboard: './dashboard/index.tsx',
    compatibility: '^3.0.0',
})
export class ReportsPlugin {}
