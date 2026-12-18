import { useState, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Button, api, useQueryClient } from '@vendure/dashboard';
import { CameraIcon, QrCodeIcon, XIcon, TrashIcon, SearchIcon } from 'lucide-react';

import {
  searchProductVariantDocument,
  addItemToDraftOrderDocument,
  updateOrderLineSerialCodesDocument,
  completeOfflineOrderDocument,
} from '../barcode.graphql';

import { useCameraScanner } from '../hooks/use-camera-scanner';
import { ScanOverlay } from './scan-overlay';

interface PendingItem {
  variantId: string;
  variantName: string;
  serialCode: string;
  quantity: number;
  sku?: string;
  saleableStock: number;
}

function outOfStockMessage(
  variantName: string,
  {
    saleableStock,
    pendingQuantity,
    alreadyOnOrder,
  }: { saleableStock: number; pendingQuantity: number; alreadyOnOrder: number },
) {
  if (saleableStock <= 0) {
    return `${variantName} is out of stock`;
  }

  return alreadyOnOrder > 0
    ? `${variantName}: only ${saleableStock} in stock — ${pendingQuantity} scanned, ${alreadyOnOrder} already on this order`
    : `${variantName}: only ${saleableStock} in stock, ${pendingQuantity} already scanned`;
}

export function ScanProductButton({ context }: { context: { entity: any } }) {
  const order = context.entity;
  const orderId = order?.id;

  const [isOpen, setIsOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const [items, setItems] = useState<PendingItem[]>([]);

  const queryClient = useQueryClient();

  const inputRef = useRef<HTMLInputElement>(null);

  // The input is disabled while a search/save runs, which drops focus, so it is
  // re-focused whenever it becomes usable again to keep the scanner gun typing into it.
  useEffect(() => {
    if (isOpen && !searching && !saving) {
      inputRef.current?.focus();
    }
  }, [isOpen, searching, saving]);

  // Vendure sells against saleable stock (stockOnHand minus stock allocated to other
  // orders minus the out-of-stock threshold) and counts everything already on this order
  // towards it. Both have to be included or the dialog would accept a scan that
  // "Add All to Order" then rejects.
  const stockShortfall = useCallback(
    (variantId: string, saleableStock: number, pendingQuantity: number) => {
      const alreadyOnOrder: number = (order?.lines ?? [])
        .filter((line: any) => line.productVariant?.id === variantId)
        .reduce((total: number, line: any) => total + line.quantity, 0);

      return alreadyOnOrder + pendingQuantity + 1 > saleableStock
        ? { saleableStock, pendingQuantity, alreadyOnOrder }
        : null;
    },
    [order],
  );

  const closeModal = () => {
    setIsOpen(false);
    setManualCode('');
    setItems([]);
    stopCamera();
  };

  const searchProduct = useCallback(
    async (code: string) => {
      setSearching(true);

      try {
        console.log('Searching serial code:', code);

        const data: any = await api.query(searchProductVariantDocument, {
          serialCode: code,
        });

        console.log('GraphQL response:', data);

        const variant = data?.searchProductVariantBySerialCode;

        if (!variant) {
          toast.error('No product found');
          setManualCode('');
          return;
        }

        const shortfall = stockShortfall(variant.id, variant.saleableStock, 0);

        if (shortfall) {
          toast.error(outOfStockMessage(variant.name, shortfall));
          setManualCode('');
          return;
        }

        setItems(prev => [
          ...prev,
          {
            variantId: variant.id,
            variantName: variant.name,
            serialCode: code,
            quantity: 1,
            sku: variant.sku,
            saleableStock: variant.saleableStock,
          },
        ]);

        setManualCode('');
      } catch (e: any) {
        console.error('Search error:', e);

        toast.error(e?.response?.errors?.[0]?.message || e?.message || 'Error searching product');
      } finally {
        setSearching(false);
      }
    },
    [stockShortfall],
  );

  // The serial code identifies the variant, not an individual unit, so scanning the
  // same code again means "one more of this product" rather than a duplicate entry.
  const addOneMore = useCallback((code: string) => {
    setItems(prev =>
      prev.map(item =>
        item.serialCode.toLowerCase() === code.toLowerCase()
          ? { ...item, quantity: item.quantity + 1 }
          : item,
      ),
    );
  }, []);

  const handleManualSearch = () => {
    const code = manualCode.trim();

    if (!code) {
      toast.error('Enter serial code');
      return;
    }

    const existing = items.find(i => i.serialCode.toLowerCase() === code.toLowerCase());

    if (existing) {
      const shortfall = stockShortfall(existing.variantId, existing.saleableStock, existing.quantity);

      if (shortfall) {
        toast.error(outOfStockMessage(existing.variantName, shortfall));
      } else {
        addOneMore(code);
        toast.success(`${existing.variantName} — qty ${existing.quantity + 1}`);
      }

      setManualCode('');
      return;
    }

    searchProduct(code);
  };

  const handleScanned = useCallback(
    (code: string) => {
      const normalized = code.trim();

      if (!normalized) return;

      const existing = items.find(i => i.serialCode.toLowerCase() === normalized.toLowerCase());

      if (existing) {
        const shortfall = stockShortfall(existing.variantId, existing.saleableStock, existing.quantity);

        if (shortfall) {
          toast.error(outOfStockMessage(existing.variantName, shortfall));
          return;
        }

        addOneMore(normalized);
        toast.success(`${existing.variantName} — qty ${existing.quantity + 1}`);
        return;
      }

      searchProduct(normalized);
    },
    [items, searchProduct, addOneMore, stockShortfall],
  );

  const changeQuantity = (index: number, delta: number) => {
    setItems(prev =>
      prev.map((item, i) => (i === index ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item)),
    );
  };

  const removeItem = (index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const addAllToOrder = async () => {
    if (!items.length || !orderId) return;

    setSaving(true);

    try {
      const grouped = new Map<string, PendingItem[]>();

      for (const item of items) {
        const existing = grouped.get(item.variantId);

        if (existing) {
          existing.push(item);
        } else {
          grouped.set(item.variantId, [item]);
        }
      }

      for (const [variantId, variantItems] of grouped.entries()) {
        // One serial code per unit, so the codes stay aligned with the line quantity.
        const serialCodes = variantItems.flatMap(i => Array<string>(i.quantity).fill(i.serialCode));

        const result: any = await api.mutate(addItemToDraftOrderDocument, {
          orderId,
          productVariantId: variantId,
          quantity: serialCodes.length,
        });

        console.log('Add order response:', result);

        const resp = result?.addItemToDraftOrder;

        if (resp?.__typename !== 'Order') {
          throw new Error(resp?.message || 'Could not add item to order');
        }

        const addedLine = resp.lines?.find((l: any) => l.productVariant?.id === variantId);

        if (addedLine?.id) {
          await api.mutate(updateOrderLineSerialCodesDocument, {
            orderLineId: addedLine.id,
            serialCodes,
          });
        }
      }

      await api.mutate(completeOfflineOrderDocument, { orderId });

      toast.success('Products added successfully');

      queryClient.invalidateQueries();

      closeModal();
    } catch (e: any) {
      console.error(e);

      toast.error(e?.response?.errors?.[0]?.message || e?.message || 'Failed to add products');
    } finally {
      setSaving(false);
    }
  };

  const { videoRef, scanError, cameraActive, scanPending, startCamera, stopCamera } = useCameraScanner(
    handleScanned,
    isOpen,
  );

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsOpen(true)}>
        <QrCodeIcon className="mr-2 h-4 w-4" />
        Scan Barcode
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
              <div>
                <h2 className="text-xl font-semibold text-white">Scan Product</h2>

                <p className="mt-1 text-sm text-zinc-400">Scan barcode or enter serial manually</p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <Button
                type="button"
                onClick={startCamera}
                disabled={cameraActive || scanPending || searching || saving}
              >
                <CameraIcon className="mr-2 h-4 w-4" />

                {cameraActive || scanPending ? 'Scanning...' : 'Scan with Camera'}
              </Button>

              <div className="flex gap-3">
                <input
                  ref={inputRef}
                  value={manualCode}
                  onChange={e => setManualCode(e.target.value)}
                  placeholder="Enter serial code"
                  disabled={searching || saving}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      // The action bar sits inside the order detail page's <form>, so an
                      // unhandled Enter (the barcode gun sends one) would submit that form.
                      e.preventDefault();
                      handleManualSearch();
                    }
                  }}
                  className="
                    flex-1 rounded-xl border border-zinc-700
                    bg-zinc-800 px-4 py-3 text-white
                    outline-none transition
                    placeholder:text-zinc-500
                    focus:border-cyan-500
                    focus:ring-2
                    focus:ring-cyan-500/20
                  "
                />

                <button
                  type="button"
                  onClick={handleManualSearch}
                  disabled={searching || !manualCode.trim()}
                  className="
                    flex items-center gap-2 rounded-xl
                    bg-cyan-500 px-5 py-3
                    font-medium text-black
                    transition hover:bg-cyan-400
                    disabled:cursor-not-allowed
                    disabled:opacity-50
                  "
                >
                  <SearchIcon className="h-4 w-4" />

                  {searching ? 'Searching...' : 'Search'}
                </button>
              </div>

              {items.length > 0 ? (
                <div className="overflow-hidden rounded-xl border border-zinc-800">
                  <table className="w-full">
                    <thead className="bg-zinc-800 text-left text-xs uppercase tracking-wide text-zinc-400">
                      <tr>
                        <th className="px-4 py-3">Product</th>

                        <th className="px-4 py-3">SKU</th>

                        <th className="px-4 py-3">Serial</th>

                        <th className="px-4 py-3 text-center">Qty</th>

                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>

                    <tbody>
                      {items.map((item, index) => (
                        <tr key={index} className="border-t border-zinc-800">
                          <td className="px-4 py-3 text-white">{item.variantName}</td>

                          <td className="px-4 py-3 text-zinc-400">{item.sku}</td>

                          <td className="px-4 py-3 font-mono text-cyan-400">{item.serialCode}</td>

                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => changeQuantity(index, -1)}
                                disabled={item.quantity <= 1}
                                className="
                                  h-7 w-7 rounded-lg
                                  bg-zinc-800 text-white
                                  transition hover:bg-zinc-700
                                  disabled:cursor-not-allowed
                                  disabled:opacity-40
                                "
                              >
                                −
                              </button>

                              <span className="w-6 text-center font-medium text-white">{item.quantity}</span>

                              <button
                                type="button"
                                onClick={() => changeQuantity(index, 1)}
                                disabled={!!stockShortfall(item.variantId, item.saleableStock, item.quantity)}
                                title={`${item.saleableStock} in stock`}
                                className="
                                  h-7 w-7 rounded-lg
                                  bg-zinc-800 text-white
                                  transition hover:bg-zinc-700
                                  disabled:cursor-not-allowed
                                  disabled:opacity-40
                                "
                              >
                                +
                              </button>
                            </div>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              className="
                                rounded-lg p-2
                                text-red-400
                                transition hover:bg-red-500/10
                              "
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="flex justify-end border-t border-zinc-800 p-4">
                    <button
                      type="button"
                      onClick={addAllToOrder}
                      disabled={saving}
                      className="
                        rounded-xl bg-cyan-500
                        px-5 py-3 font-medium
                        text-black transition
                        hover:bg-cyan-400
                        disabled:opacity-50
                      "
                    >
                      {saving ? 'Adding...' : 'Add All to Order'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-700 py-10 text-center text-sm text-zinc-500">
                  Scan a barcode or search manually
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(cameraActive || scanPending) && (
        <ScanOverlay videoRef={videoRef} onClose={stopCamera} scanError={scanError} />
      )}
    </>
  );
}
