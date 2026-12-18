import { useState } from 'react';
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@vendure/dashboard';
import { AlertTriangleIcon } from 'lucide-react';

interface LowStockVariant {
  id: string;
  name: string;
  sku: string;
  availableStock: number;
}

interface AlertActionContext {
  data: LowStockVariant[];
  dismiss: () => void;
}

export function LowStockAlertAction({ data }: AlertActionContext) {
  const [open, setOpen] = useState(false);
  const items = Array.isArray(data) ? data : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          View details
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Low Stock Variants</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-4">
          {items.map(variant => (
            <div key={variant.id} className="flex items-center justify-between rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{variant.name}</div>
                <div className="text-xs text-muted-foreground">SKU: {variant.sku}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <AlertTriangleIcon
                  className={`h-4 w-4 ${variant.availableStock <= 0 ? 'text-red-500' : 'text-amber-500'}`}
                />
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    variant.availableStock <= 0 ? 'text-red-500' : 'text-amber-500'
                  }`}
                >
                  {variant.availableStock}
                </span>
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
