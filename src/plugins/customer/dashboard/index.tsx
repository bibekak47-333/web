import { defineDashboardExtension } from '@vendure/dashboard';
import { CustomerOrderSelector } from './components/customer-order-selector';

export default defineDashboardExtension({
  pageBlocks: [
    {
      id: 'customer-selector',
      location: {
        pageId: 'draft-order-detail',
        column: 'side',
        position: { blockId: 'customer', order: 'replace' },
      },
      component: CustomerOrderSelector,
    },
  ],
  actionBarItems: [
    {
      pageId: 'order-detail',
      component: CustomerOrderSelector,
    },
  ],
});
