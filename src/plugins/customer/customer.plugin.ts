import { VendurePlugin, PluginCommonModule } from '@vendure/core';

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.0.0',
    dashboard: '../dashboard/index.tsx',
})
export class CustomerPlugin {}
