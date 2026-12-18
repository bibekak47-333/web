import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { Button, api, useRouter } from '@vendure/dashboard';
import { SearchIcon, XIcon, CameraIcon } from 'lucide-react';
import { searchOrderBySerialDocument } from '../barcode.graphql';
import { useCameraScanner } from '../hooks/use-camera-scanner';
import { ScanOverlay } from './scan-overlay';

export function SearchOrderBySerialButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [serialCode, setSerialCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const router = useRouter();

  const doSearch = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) {
        setErrorMessage('Please enter or scan a serial code');
        return;
      }
      setErrorMessage('');
      setSearching(true);
      try {
        const result = await api.query(searchOrderBySerialDocument, { serialCode: trimmed });
        if (result.searchOrderBySerialCode?.success) {
          toast.success('Order found!');
          setIsOpen(false);
          setSerialCode('');
          router.navigate({ to: `/orders/${result.searchOrderBySerialCode.message}` } as any);
        } else {
          setErrorMessage(result.searchOrderBySerialCode?.message || 'Order not found');
          toast.error('Order not found');
        }
      } catch {
        setErrorMessage('An error occurred while searching');
        toast.error('Search failed');
      } finally {
        setSearching(false);
      }
    },
    [router],
  );

  const handleScanned = useCallback(
    (code: string) => {
      const normalized = code.trim();
      setSerialCode(normalized);
      doSearch(normalized);
    },
    [doSearch],
  );

  const { videoRef, scanError, cameraActive, scanPending, startCamera, stopCamera } = useCameraScanner(
    handleScanned,
    isOpen,
  );

  return (
    <>
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        <SearchIcon className="mr-2 h-4 w-4" />
        Search by Serial Code
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h2 className="text-lg font-semibold">Search Order by Serial Code</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsOpen(false);
                  setSerialCode('');
                  setErrorMessage('');
                }}
              >
                <XIcon className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-4 p-6">
              <div className="flex gap-2">
                <Button onClick={startCamera} disabled={cameraActive || scanPending || searching}>
                  <CameraIcon className="mr-2 h-4 w-4" />
                  {cameraActive || scanPending ? 'Scanning...' : 'Scan Serial Code'}
                </Button>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Serial Code</label>
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded-md border px-3 py-2 text-sm"
                    value={serialCode}
                    onChange={e => setSerialCode(e.target.value)}
                    placeholder="Enter serial code or scan"
                    onKeyDown={e => {
                      if (e.key === 'Enter') doSearch(serialCode);
                    }}
                    disabled={searching}
                    autoFocus
                  />
                  <Button onClick={() => doSearch(serialCode)} disabled={searching || !serialCode.trim()}>
                    {searching ? 'Searching...' : 'Search'}
                  </Button>
                </div>
              </div>

              {errorMessage && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                  {errorMessage}
                </div>
              )}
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
