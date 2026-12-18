import { Button } from '@vendure/dashboard';
import { XIcon } from 'lucide-react';

export function ScanOverlay({
  videoRef,
  onClose,
  scanError,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onClose: () => void;
  scanError: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="font-semibold">Scan Barcode</span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            <XIcon className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-4">
          <p className="mb-3 text-sm text-muted-foreground">
            Point your camera at the barcode. It will scan automatically.
          </p>
          <div className="relative overflow-hidden rounded-lg bg-gray-900">
            <video ref={videoRef} playsInline muted className="w-full" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-3/5 w-4/5">
                <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-green-500/80 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
                <div className="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 bg-green-500/50" />
                <div className="absolute left-0 top-0 h-6 w-6 rounded-tl border-l-2 border-t-2 border-green-500" />
                <div className="absolute right-0 top-0 h-6 w-6 rounded-tr border-r-2 border-t-2 border-green-500" />
                <div className="absolute bottom-0 left-0 h-6 w-6 rounded-bl border-b-2 border-l-2 border-green-500" />
                <div className="absolute bottom-0 right-0 h-6 w-6 rounded-br border-b-2 border-r-2 border-green-500" />
              </div>
            </div>
          </div>
          {scanError && <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-600">{scanError}</p>}
        </div>
      </div>
    </div>
  );
}
