import { useState } from 'react';
import { toast } from 'sonner';
import { defineDashboardExtension, api, Button, useLocalFormat } from '@vendure/dashboard';
import { PrinterIcon } from 'lucide-react';
import { printBarcodeDocument, lowStockVariantsDocument } from './barcode.graphql';
import { formatVariantOptions, openPrintWindow } from './utils';
import { PrintBarcodeButton } from './components/print-barcode-button';
import { ScanProductButton } from './components/scan-product-dialog';
import { MapSerialCodesButton } from './components/map-serial-codes-dialog';
import { SearchOrderBySerialButton } from './components/search-order-dialog';
import { LowStockAlertAction } from './components/low-stock-alert-action';

export default defineDashboardExtension({
  alerts: [
    {
      id: 'low-stock-alert',
      check: async () => {
        try {
          const data = await api.query(lowStockVariantsDocument);
          return data.lowStockVariants ?? [];
        } catch (e) {
          console.error('Low-stock alert check failed:', e);
          return null;
        }
      },
      recheckInterval: 300_000,
      shouldShow: (data: any) => Array.isArray(data) && data.length > 0,
      title: (data: any) => {
        if (data === null) return 'Low stock alert unavailable';
        if (!Array.isArray(data)) return 'Low stock alert';
        return `${data.length} low stock item${data.length === 1 ? '' : 's'}`;
      },
      description: (data: any) => {
        if (data === null) return 'Failed to check stock levels. Check server logs.';
        return `Click "View details" to see the full list.`;
      },
      severity: (data: any) => {
        if (data === null) return 'info';
        if (!Array.isArray(data)) return 'warning';
        return data.some((v: any) => v.availableStock <= 0) ? 'error' : 'warning';
      },
      actions: [
        {
          component: LowStockAlertAction,
        },
      ],
    },
  ],
  actionBarItems: [
    { pageId: 'product-variant-detail', component: PrintBarcodeButton },
    { pageId: 'draft-order-detail', component: ScanProductButton },
    { pageId: 'order-detail', component: MapSerialCodesButton },
    { pageId: 'order-list', component: SearchOrderBySerialButton },
  ],
  pageBlocks: [
    {
      id: 'product-variant-barcodes',
      title: 'Barcodes',
      location: {
        pageId: 'product-detail',
        column: 'side',
        position: { blockId: 'product-assets', order: 'after' },
      },
      component: ({ context }) => {
        const product = context.entity;
        const variants: Array<{
          id: string;
          name: string;
          priceWithTax: number;
          currencyCode: string;
          options?: Array<{ name: string; groupId?: string }>;
          customFields?: { barcodeConfiguration?: { serialCode?: string; label?: string } };
        }> = product?.variants ?? [];
        const optionGroups: Array<{ id: string; name: string }> = product?.optionGroups ?? [];
        const [printingId, setPrintingId] = useState<string | null>(null);
        const { formatCurrency } = useLocalFormat();

        const handlePrint = async (serialCode: string, variant: (typeof variants)[number]) => {
          setPrintingId(variant.id);
          try {
            const data = await api.query(printBarcodeDocument, { serialCode });
            if (data.printBarcode) {
              openPrintWindow({
                storeName: data.printBarcode.title,
                productName: variant.name,
                options: formatVariantOptions(variant.options, optionGroups),
                barcodeImage: data.printBarcode.barcode,
                serialCode,
                price: formatCurrency(variant.priceWithTax, variant.currencyCode),
              });
              toast.success(`Barcode printed for ${variant.name}`);
            }
          } catch {
            toast.error('Failed to generate barcode');
          } finally {
            setPrintingId(null);
          }
        };

        if (!variants.length) {
          return <div className="text-sm text-muted-foreground">No variants available for this product.</div>;
        }

        return (
          <div className="space-y-2">
            {variants.map(variant => {
              const serialCode = variant.customFields?.barcodeConfiguration?.serialCode;
              return (
                <div
                  key={variant.id}
                  className="flex items-center justify-between gap-2 rounded-md border p-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{variant.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{serialCode ?? 'No barcode'}</div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!serialCode || printingId === variant.id}
                    onClick={() => handlePrint(serialCode!, variant)}
                  >
                    <PrinterIcon className="mr-1 h-3 w-3" />
                    {printingId === variant.id ? 'Printing...' : 'Print'}
                  </Button>
                </div>
              );
            })}
          </div>
        );
      },
    },
  ],
});
