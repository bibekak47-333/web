import { useState } from 'react';
import { toast } from 'sonner';
import { Button, api, useLocalFormat } from '@vendure/dashboard';
import { PrinterIcon } from 'lucide-react';
import { printBarcodeDocument } from '../barcode.graphql';
import { formatVariantOptions, openPrintWindow } from '../utils';

export function PrintBarcodeButton({ context }: { context: { entity: any } }) {
  const variant = context.entity;
  const [isPrinting, setIsPrinting] = useState(false);
  const { formatCurrency } = useLocalFormat();
  const serialCode: string | undefined = variant?.customFields?.barcodeConfiguration?.serialCode;

  const handlePrint = async () => {
    if (!serialCode) {
      toast.error('No barcode serial code found for this variant');
      return;
    }
    setIsPrinting(true);
    try {
      const data = await api.query(printBarcodeDocument, { serialCode });
      if (data.printBarcode) {
        openPrintWindow({
          storeName: data.printBarcode.title,
          productName: variant.name,
          options: formatVariantOptions(variant.options),
          barcodeImage: data.printBarcode.barcode,
          serialCode,
          price: formatCurrency(variant.priceWithTax, variant.currencyCode),
        });
        toast.success('Barcode printed');
      }
    } catch {
      toast.error('Failed to generate barcode');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <Button variant="outline" onClick={handlePrint} disabled={!serialCode || isPrinting}>
      <PrinterIcon className="mr-2 h-4 w-4" />
      {isPrinting ? 'Printing...' : 'Print Barcode'}
    </Button>
  );
}
