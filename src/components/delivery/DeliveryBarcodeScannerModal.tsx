import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { AlertCircle, Camera, Keyboard, RefreshCw, X } from 'lucide-react';

interface DeliveryBarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanned: (rawValue: string) => void;
  onFallbackManual: () => void;
}

const SCANNER_ELEMENT_ID = 'giftkart-delivery-barcode-reader';

const SUPPORTED_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
];

function classifyCameraError(err: unknown): string {
  const msg = String(
    err instanceof Error ? `${err.name}: ${err.message}` : err || ''
  ).toLowerCase();

  if (
    msg.includes('notallowederror') ||
    msg.includes('permission') ||
    msg.includes('denied')
  ) {
    return 'ক্যামেরার অনুমতি (Camera Permission) পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে ক্যামেরা চালু করুন অথবা নিচে ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।';
  }
  if (msg.includes('notfounderror') || msg.includes('no camera') || msg.includes('device not found')) {
    return 'এই ডিভাইসে কোনো ক্যামেরা পাওয়া যায়নি। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখে অর্ডার খুঁজুন।';
  }
  if (msg.includes('notreadableerror') || msg.includes('in use') || msg.includes('trackstart')) {
    return 'ক্যামেরা অন্য কোনো অ্যাপে ব্যবহৃত হচ্ছে। অন্য অ্যাপ বন্ধ করে আবার চেষ্টা করুন অথবা ম্যানুয়াল অর্ডার আইডি লিখুন।';
  }
  if (msg.includes('secure') || msg.includes('https')) {
    return 'ক্যামেরা স্ক্যানার চালু করতে HTTPS সংযোগ প্রয়োজন। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।';
  }
  return 'ক্যামেরা চালু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন অথবা ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।';
}

export function DeliveryBarcodeScannerModal({
  open,
  onClose,
  onScanned,
  onFallbackManual,
}: DeliveryBarcodeScannerModalProps) {
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const decodedOnceRef = useRef(false);
  const mountedRef = useRef(true);
  const onScannedRef = useRef(onScanned);
  onScannedRef.current = onScanned;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    decodedOnceRef.current = false;
    setCameraError(null);
    setStarting(true);

    let active = true;
    let instance: Html5Qrcode | null = null;

    async function stopSafe(target: Html5Qrcode | null) {
      if (!target) return;
      try {
        if (target.isScanning) {
          await target.stop();
        }
      } catch {
        // Ignore stop race conditions
      }
      try {
        target.clear();
      } catch {
        // Ignore DOM clear errors
      }
    }

    async function startCamera() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (active && mountedRef.current) {
          setCameraError(
            'এই ব্রাউজারে ক্যামেরা স্ক্যানার সাপোর্ট করছে না। অনুগ্রহ করে ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন।'
          );
          setStarting(false);
        }
        return;
      }

      // Wait one paint frame so the container div is definitely in the DOM
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      if (!active || !mountedRef.current) return;

      const containerEl = document.getElementById(SCANNER_ELEMENT_ID);
      if (!containerEl) return;

      instance = new Html5Qrcode(SCANNER_ELEMENT_ID, {
        formatsToSupport: SUPPORTED_FORMATS,
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      scannerRef.current = instance;

      const scanConfig = {
        fps: 12,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const width = Math.max(200, Math.min(310, Math.floor(viewfinderWidth * 0.86)));
          const height = Math.max(115, Math.min(165, Math.floor(viewfinderHeight * 0.42)));
          return { width, height };
        },
        aspectRatio: 1.333,
        disableFlip: false,
      };

      const handleSuccess = (decodedText: string) => {
        if (decodedOnceRef.current || !active) return;
        decodedOnceRef.current = true;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(70);
          }
        } catch {
          // Ignore vibrate errors on unsupported devices
        }
        void stopSafe(instance).finally(() => {
          if (mountedRef.current) {
            onScannedRef.current(decodedText);
          }
        });
      };

      const handleFrameError = () => {
        // Normal when a frame does not yet contain a barcode
      };

      try {
        // Primary: rear camera (environment) for mobile delivery devices
        await instance.start(
          { facingMode: 'environment' },
          scanConfig,
          handleSuccess,
          handleFrameError
        );
        if (active && mountedRef.current) {
          setStarting(false);
        } else {
          await stopSafe(instance);
        }
      } catch (primaryErr) {
        if (!active || !mountedRef.current) {
          await stopSafe(instance);
          return;
        }
        // Secondary fallback: enumerate available cameras (e.g. desktop webcam)
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (!active || !mountedRef.current) {
            await stopSafe(instance);
            return;
          }
          if (cameras && cameras.length > 0) {
            const preferred =
              cameras.find((cam) => /back|rear|environment/i.test(cam.label)) ||
              cameras[0];
            await instance.start(
              preferred.id,
              scanConfig,
              handleSuccess,
              handleFrameError
            );
            if (active && mountedRef.current) {
              setStarting(false);
              return;
            }
          }
        } catch {
          // Fall through to report primary permission/device error cleanly
        }

        await stopSafe(instance);
        if (active && mountedRef.current) {
          setCameraError(classifyCameraError(primaryErr));
          setStarting(false);
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      const toStop = scannerRef.current || instance;
      scannerRef.current = null;
      void stopSafe(toStop);
    };
  }, [open, retryTick]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Barcode and QR Scanner"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Scanner Header */}
        <div className="flex items-center justify-between border-b border-[#EFE7F8] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E8FF] text-[#7B1FA2]">
              <Camera className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-[15px] font-extrabold text-[#24133D]">
                বারকোড / কিউআর স্ক্যানার
              </h2>
              <p className="text-[11px] font-medium text-[#6B5F7D]">
                অর্ডার বারকোডটি ফ্রেমের ভেতর ধরুন
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="স্ক্যানার বন্ধ করুন"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#F5F0FA] text-[#4A148C] transition-colors hover:bg-[#EAE0F6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="p-4">
          {cameraError ? (
            <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-center">
              <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#B91C1C] shadow-xs">
                <AlertCircle className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold leading-relaxed text-[#991B1B]">
                {cameraError}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#D8C2F4] bg-white px-3 text-xs font-extrabold text-[#6A1B9A] hover:bg-[#FAF5FF]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>আবার চেষ্টা</span>
                </button>
                <button
                  type="button"
                  onClick={onFallbackManual}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#7B1FA2] px-3 text-xs font-extrabold text-white hover:bg-[#6A1B9A]"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>আইডি লিখুন</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-2xl bg-[#140A24]">
              <div
                id={SCANNER_ELEMENT_ID}
                className="min-h-[260px] w-full [&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover"
              />

              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#140A24]/90 text-white">
                  <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/25 border-t-[#C084FC]" />
                  <p className="mt-2.5 text-xs font-bold text-white/90">
                    ক্যামেরা চালু হচ্ছে...
                  </p>
                </div>
              )}

              {!starting && (
                <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center px-3">
                  <span className="rounded-full bg-black/65 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-xs">
                    Code 128 বারকোড বা QR কোড ক্যামেরার সামনে ধরুন
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Quick Fallback Action */}
          {!cameraError && (
            <button
              type="button"
              onClick={onFallbackManual}
              className="mt-3.5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#DFC9F7] bg-[#FAF5FF] text-xs font-extrabold text-[#5B13B0] transition-colors hover:bg-[#F3E8FF]"
            >
              <Keyboard className="h-4 w-4" />
              <span>ম্যানুয়াল অর্ডার আইডি লিখে খুঁজুন</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
