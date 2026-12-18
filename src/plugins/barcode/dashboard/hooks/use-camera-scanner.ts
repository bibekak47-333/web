import { useState, useRef, useEffect, useCallback } from 'react';

export function useCameraScanner(onScanned: (code: string) => void, isActive: boolean) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const rafRef = useRef<number | null>(null);
    const detectorRef = useRef<any>(null);

    const onScannedRef = useRef(onScanned);
    useEffect(() => {
        onScannedRef.current = onScanned;
    }, [onScanned]);

    const [scanError, setScanError] = useState('');
    const [cameraActive, setCameraActive] = useState(false);
    const [scanPending, setScanPending] = useState(false);

    const stopCamera = useCallback(() => {
        if (rafRef.current != null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        detectorRef.current = null;
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
        setScanPending(false);
    }, []);

    useEffect(() => {
        if (!scanPending || !videoRef.current) return;

        let cancelled = false;

        const run = async () => {
            setScanError('');
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' } },
                    audio: false,
                });

                if (cancelled || !videoRef.current) {
                    stream.getTracks().forEach(t => t.stop());
                    return;
                }

                streamRef.current = stream;
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
                setCameraActive(true);

                if ('BarcodeDetector' in globalThis) {
                    detectorRef.current = new (globalThis as any).BarcodeDetector({
                        formats: [
                            'code_128',
                            'ean_13',
                            'ean_8',
                            'upc_a',
                            'upc_e',
                            'qr_code',
                            'code_39',
                            'codabar',
                        ],
                    });

                    const detect = async () => {
                        if (!videoRef.current || !detectorRef.current) return;
                        try {
                            const barcodes = await detectorRef.current.detect(videoRef.current);
                            if (barcodes?.length > 0 && barcodes[0].rawValue) {
                                onScannedRef.current(String(barcodes[0].rawValue));
                                stopCamera();
                                return;
                            }
                        } catch (err) {
                            console.error('BarcodeDetector error:', err);
                        }
                        rafRef.current = requestAnimationFrame(detect);
                    };
                    rafRef.current = requestAnimationFrame(detect);
                } else {
                    setScanError(
                        'Camera scanning not supported in this browser. Use Chrome/Edge or type the code manually.',
                    );
                }
            } catch (err: any) {
                if (cancelled) return;
                const msg = String(err?.message || err || '');
                setScanError(
                    msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')
                        ? 'Camera permission denied. Please allow camera access and try again.'
                        : 'Could not access camera. Use manual input instead.',
                );
                setScanPending(false);
            }
        };

        run();
        return () => {
            cancelled = true;
        };
    }, [scanPending, stopCamera]);

    const startCamera = useCallback(() => {
        setScanError('');
        setScanPending(true);
    }, []);

    useEffect(
        () => () => {
            stopCamera();
        },
        [stopCamera],
    );

    useEffect(() => {
        if (!isActive) stopCamera();
    }, [isActive, stopCamera]);

    return { videoRef, scanError, setScanError, cameraActive, scanPending, startCamera, stopCamera };
}
