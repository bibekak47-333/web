import { useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { Button, api, useQueryClient } from '@vendure/dashboard';
import { ListIcon, XIcon, CameraIcon } from 'lucide-react';
import { updateOrderLineSerialCodesDocument } from '../barcode.graphql';
import { orderLinesFromEntity } from '../utils';
import { useCameraScanner } from '../hooks/use-camera-scanner';
import { ScanOverlay } from './scan-overlay';

interface OrderLineForMapping {
  id: string;
  productVariant: { id: string; name: string; sku: string };
  quantity: number;
  serialCodes: string[];
}

export function MapSerialCodesButton({ context }: { context: { entity: any } }) {
  const order = context.entity;
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [orderLines, setOrderLines] = useState<OrderLineForMapping[]>([]);
  const queryClient = useQueryClient();
  const activeScanLineRef = useRef<number | null>(null);

  const handleScanned = useCallback((code: string) => {
    const lineIdx = activeScanLineRef.current;
    if (lineIdx === null) return;
    setOrderLines(prev => {
      const updated = [...prev];
      updated[lineIdx] = {
        ...updated[lineIdx],
        serialCodes: [...updated[lineIdx].serialCodes, code],
      };
      return updated;
    });
    toast.success(`Scanned: ${code}`);
    activeScanLineRef.current = null;
  }, []);

  const { videoRef, scanError, cameraActive, scanPending, startCamera, stopCamera } = useCameraScanner(
    handleScanned,
    isOpen,
  );

  const openDialog = () => {
    const lines = orderLinesFromEntity(order);
    setOrderLines(lines);
    setErrorMessage('');
    setIsOpen(true);
  };

  const updateSerialCode = (lineIndex: number, codeIndex: number, value: string) => {
    setOrderLines(prev => {
      const updated = [...prev];
      const codes = [...updated[lineIndex].serialCodes];
      codes[codeIndex] = value;
      updated[lineIndex] = { ...updated[lineIndex], serialCodes: codes };
      return updated;
    });
  };

  const clearSerialCode = (lineIndex: number, codeIndex: number) =>
    updateSerialCode(lineIndex, codeIndex, '');

  const getFilledCount = (line: OrderLineForMapping) => line.serialCodes.filter(c => c.trim()).length;

  const save = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      for (const line of orderLines) {
        const filledCodes = line.serialCodes.map(c => c.trim()).filter(Boolean);
        await api.mutate(updateOrderLineSerialCodesDocument, {
          orderLineId: line.id,
          serialCodes: filledCodes,
        });
      }
      toast.success('Serial codes updated successfully');
      setIsOpen(false);
      queryClient.invalidateQueries();
    } catch (e: any) {
      setErrorMessage(e?.message || 'Error updating serial codes');
      toast.error('Failed to update serial codes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={openDialog}>
        <ListIcon className="mr-2 h-4 w-4" />
        Map Serial Codes
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h2 className="text-lg font-semibold">Map Serial Codes to Order Lines</h2>
              <Button variant="ghost" size="sm" onClick={() => setIsOpen(false)}>
                <XIcon className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4 p-6">
              <p className="text-sm text-muted-foreground">
                Enter or scan serial codes for each product. One input per item.
              </p>

              {orderLines.map((line, lineIdx) => (
                <div key={line.id} className="overflow-hidden rounded-lg border">
                  <div className="flex items-center justify-between bg-gray-50 px-4 py-3">
                    <div>
                      <span className="font-medium">{line.productVariant.name}</span>
                      <span className="ml-2 rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                        Qty: {line.quantity}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-semibold ${getFilledCount(line) >= line.quantity ? 'text-green-600' : 'text-red-600'}`}
                    >
                      {getFilledCount(line)}/{line.quantity}
                    </span>
                  </div>
                  <div className="space-y-2 p-4">
                    {line.serialCodes.map((code, codeIdx) => (
                      <div key={codeIdx} className="flex items-center gap-2">
                        <label className="w-24 shrink-0 text-xs font-medium uppercase text-muted-foreground">
                          Code {codeIdx + 1}
                        </label>
                        <input
                          className="flex-1 rounded-md border px-3 py-2 font-mono text-sm"
                          value={code}
                          onChange={e => updateSerialCode(lineIdx, codeIdx, e.target.value)}
                          placeholder={`Enter serial code ${codeIdx + 1}`}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Scan barcode"
                          onClick={() => {
                            activeScanLineRef.current = lineIdx;
                            startCamera();
                          }}
                        >
                          <CameraIcon className="h-4 w-4" />
                        </Button>
                        {code && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Clear"
                            onClick={() => clearSerialCode(lineIdx, codeIdx)}
                          >
                            <XIcon className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {errorMessage && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                  {errorMessage}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t bg-gray-50 px-6 py-4">
              <Button variant="outline" onClick={() => setIsOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={save} disabled={saving}>
                {saving ? 'Saving...' : 'Save Serial Codes'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {(scanPending || cameraActive) && (
        <ScanOverlay videoRef={videoRef} onClose={stopCamera} scanError={scanError} />
      )}
    </>
  );
}
