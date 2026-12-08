import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RefreshCw,
  X,
  ZoomIn,
} from 'lucide-react';
import type { DeliveryCopy } from '../../utils/deliveryI18n';
import { extractOrderReferenceFromScan } from '../../utils/orderBarcode';
import {
  playScanErrorTone,
  playScanSuccessBeep,
  unlockScannerAudio,
} from '../../utils/deliveryScannerSound';

interface DeliveryBarcodeScannerModalProps {
  open: boolean;
  copy: DeliveryCopy;
  soundEnabled: boolean;
  onClose: () => void;
  onScanned: (rawValue: string) => void;
  onFallbackManual: () => void;
}

interface ZoomCapabilityState {
  supported: boolean;
  min: number;
  max: number;
  step: number;
  current: number;
  presets: number[];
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

const INITIAL_ZOOM_STATE: ZoomCapabilityState = {
  supported: false,
  min: 1,
  max: 1,
  step: 0.1,
  current: 1,
  presets: [],
};

type CameraErrorKind =
  | 'denied'
  | 'not_found'
  | 'in_use'
  | 'https'
  | 'unsupported'
  | 'generic';

interface CameraErrorState {
  kind: CameraErrorKind;
  message: string;
}

type CameraPermissionStatus = 'granted' | 'prompt' | 'denied' | 'unknown';

function isPermissionDeniedError(err: unknown): boolean {
  const name = err instanceof Error ? err.name.toLowerCase() : '';
  const msg = String(
    err instanceof Error ? `${err.name}: ${err.message}` : err || ''
  ).toLowerCase();
  return (
    name === 'notallowederror' ||
    name === 'permissiondeniederror' ||
    name === 'securityerror' ||
    msg.includes('notallowederror') ||
    msg.includes('permissiondeniederror') ||
    msg.includes('permission denied') ||
    msg.includes('permission dismissed') ||
    msg.includes('denied')
  );
}

function classifyCameraError(err: unknown, copy: DeliveryCopy): CameraErrorState {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return { kind: 'https', message: copy.cameraHttpsError };
  }

  const name = err instanceof Error ? err.name.toLowerCase() : '';
  const msg = String(
    err instanceof Error ? `${err.name}: ${err.message}` : err || ''
  ).toLowerCase();

  if (isPermissionDeniedError(err)) {
    return { kind: 'denied', message: copy.cameraDeniedError };
  }
  if (
    name === 'notfounderror' ||
    name === 'devicesnotfounderror' ||
    msg.includes('notfounderror') ||
    msg.includes('no camera') ||
    msg.includes('device not found') ||
    msg.includes('requested device not found')
  ) {
    return { kind: 'not_found', message: copy.cameraNotFoundError };
  }
  if (
    name === 'notreadableerror' ||
    name === 'trackstarterror' ||
    msg.includes('notreadableerror') ||
    msg.includes('in use') ||
    msg.includes('trackstart') ||
    msg.includes('could not start video source')
  ) {
    return { kind: 'in_use', message: copy.cameraInUseError };
  }
  if (msg.includes('secure') || msg.includes('https')) {
    return { kind: 'https', message: copy.cameraHttpsError };
  }
  return { kind: 'generic', message: copy.cameraGenericError };
}

async function queryCameraPermissionState(): Promise<CameraPermissionStatus> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (
      status.state === 'granted' ||
      status.state === 'prompt' ||
      status.state === 'denied'
    ) {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function stopStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop errors
      }
    });
  } catch {
    // Ignore stream iteration errors
  }
}

function stopAllMediaTracksInContainer(elementId: string): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById(elementId);
  if (!container) return;
  const videos = container.querySelectorAll('video');
  videos.forEach((video) => {
    try {
      const src = video.srcObject;
      if (src && typeof MediaStream !== 'undefined' && src instanceof MediaStream) {
        stopStreamTracks(src);
      }
      video.pause();
      video.srcObject = null;
    } catch {
      // Ignore DOM video cleanup errors
    }
  });
}

function enforceMobileVideoAttributes(elementId: string): void {
  if (typeof document === 'undefined') return;
  const container = document.getElementById(elementId);
  if (!container) return;
  const videos = container.querySelectorAll('video');
  videos.forEach((video) => {
    try {
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('muted', 'true');
      video.playsInline = true;
      video.muted = true;
    } catch {
      // Non-fatal
    }
  });
}

function pickPreferredBackCamera<T extends { id: string; label: string }>(
  cameras: T[]
): T | null {
  if (!cameras || cameras.length === 0) return null;
  const rearCameras = cameras.filter((cam) =>
    /back|rear|environment|world/i.test(cam.label || '')
  );
  if (rearCameras.length > 0) {
    // Prefer primary main rear lens over ultrawide/macro/telephoto when labeled
    const primaryRear = rearCameras.find(
      (cam) => !/ultra|macro|tele|depth|0\.5|0\.6/i.test(cam.label || '')
    );
    return primaryRear || rearCameras[0];
  }
  const nonFront = cameras.find(
    (cam) => !/front|user|selfie|facetime/i.test(cam.label || '')
  );
  return nonFront || cameras[cameras.length - 1] || cameras[0];
}

function buildZoomPresets(min: number, max: number): number[] {
  const candidates = [1, 1.5, 2, 2.5, 3];
  const valid: number[] = [];
  for (const val of candidates) {
    if (val >= min - 0.01 && val <= max + 0.01) {
      const clamped = Number(Math.min(max, Math.max(min, val)).toFixed(1));
      if (!valid.includes(clamped)) {
        valid.push(clamped);
      }
    }
  }
  if (valid.length < 2 && max > min) {
    const mid = Number(((min + max) / 2).toFixed(1));
    return Array.from(
      new Set([Number(min.toFixed(1)), mid, Number(Math.min(max, 3).toFixed(1))])
    );
  }
  return valid.slice(0, 4);
}

/**
 * Compact Bottom-Sheet Barcode & QR Scanner:
 * - High-resolution autofocus optimized for comfortable medium-distance scanning
 * - Hardware Camera Zoom presets (when supported) + real Flashlight toggle
 * - Single clean white corner frame (zero double-frame artifacts)
 * - Smooth top-to-bottom Purple scanning line animation that stops on successful scan
 */
export function DeliveryBarcodeScannerModal({
  open,
  copy,
  soundEnabled,
  onClose,
  onScanned,
  onFallbackManual,
}: DeliveryBarcodeScannerModalProps) {
  const [starting, setStarting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [scanSucceeded, setScanSucceeded] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorState | null>(null);
  const [permissionStatus, setPermissionStatus] =
    useState<CameraPermissionStatus>('unknown');
  const [retryTick, setRetryTick] = useState(0);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchBusy, setTorchBusy] = useState(false);
  const [zoomState, setZoomState] = useState<ZoomCapabilityState>(INITIAL_ZOOM_STATE);
  const [zoomBusy, setZoomBusy] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const preflightStreamRef = useRef<MediaStream | null>(null);
  const pendingStopRef = useRef<Promise<void>>(Promise.resolve());
  const decodedOnceRef = useRef(false);
  const mountedRef = useRef(true);
  const onScannedRef = useRef(onScanned);
  const copyRef = useRef(copy);
  const soundEnabledRef = useRef(soundEnabled);
  onScannedRef.current = onScanned;
  copyRef.current = copy;
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function stopSafe(target: Html5Qrcode | null): Promise<void> {
    const task = (async () => {
      stopStreamTracks(preflightStreamRef.current);
      preflightStreamRef.current = null;

      if (target) {
        try {
          if (target.isScanning) {
            try {
              const caps = target.getRunningTrackCameraCapabilities();
              const torchFeat = caps?.torchFeature?.();
              if (torchFeat?.isSupported() && torchFeat.value()) {
                await torchFeat.apply(false);
              }
            } catch {
              // Ignore torch reset errors
            }
            // Guard against html5-qrcode close() hanging if tracks already ended
            await Promise.race([
              target.stop(),
              new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
            ]);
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

      // Guarantee every video MediaStreamTrack inside the scanner container is stopped
      stopAllMediaTracksInContainer(SCANNER_ELEMENT_ID);
    })();

    pendingStopRef.current = task.catch(() => {});
    await pendingStopRef.current;
  }

  useEffect(() => {
    if (!open) return;

    decodedOnceRef.current = false;
    setScanSucceeded(false);
    setCameraError(null);
    setStarting(true);
    setTorchSupported(false);
    setTorchOn(false);
    setZoomState(INITIAL_ZOOM_STATE);

    let active = true;
    let instance: Html5Qrcode | null = null;

    async function configureCameraCapabilities(target: Html5Qrcode) {
      // 1. Enable continuous autofocus for crisp medium-distance barcode readability
      try {
        const rawCaps = target.getRunningTrackCapabilities() as {
          focusMode?: string[];
          torch?: boolean;
          zoom?: { min?: number; max?: number; step?: number };
        } | null;

        if (
          rawCaps &&
          Array.isArray(rawCaps.focusMode) &&
          rawCaps.focusMode.includes('continuous')
        ) {
          await target.applyVideoConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          });
        }

        // 2. Detect Flashlight (Torch) capability
        const caps = target.getRunningTrackCameraCapabilities();
        const torchFeat = caps?.torchFeature?.();
        if (
          (torchFeat && typeof torchFeat.isSupported === 'function' && torchFeat.isSupported()) ||
          Boolean(rawCaps?.torch)
        ) {
          if (active && mountedRef.current) setTorchSupported(true);
        }

        // 3. Detect Hardware Camera Zoom capability
        const zoomFeat = caps?.zoomFeature?.();
        if (zoomFeat && typeof zoomFeat.isSupported === 'function' && zoomFeat.isSupported()) {
          const min = Number(zoomFeat.min()) || 1;
          const max = Number(zoomFeat.max()) || 1;
          const step = Number(zoomFeat.step()) || 0.1;
          const current = Number(zoomFeat.value()) || min;
          if (max > min + 0.15 && active && mountedRef.current) {
            setZoomState({
              supported: true,
              min,
              max,
              step,
              current: Number(current.toFixed(1)),
              presets: buildZoomPresets(min, max),
            });
          }
        } else if (
          rawCaps?.zoom &&
          typeof rawCaps.zoom.min === 'number' &&
          typeof rawCaps.zoom.max === 'number' &&
          rawCaps.zoom.max > rawCaps.zoom.min + 0.15
        ) {
          const min = rawCaps.zoom.min;
          const max = rawCaps.zoom.max;
          const step = rawCaps.zoom.step || 0.1;
          if (active && mountedRef.current) {
            setZoomState({
              supported: true,
              min,
              max,
              step,
              current: Number(Math.max(min, 1).toFixed(1)),
              presets: buildZoomPresets(min, max),
            });
          }
        }
      } catch {
        // Unsupported camera capabilities are non-fatal
      }
    }

    async function startCamera() {
      // Wait for any previous stream teardown so Android camera hardware is fully released
      await pendingStopRef.current;
      if (!active || !mountedRef.current) return;

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setCameraError({
          kind: 'https',
          message: copyRef.current.cameraHttpsError,
        });
        setStarting(false);
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError({
          kind: 'unsupported',
          message: copyRef.current.cameraUnsupportedError,
        });
        setStarting(false);
        return;
      }

      const initialPerm = await queryCameraPermissionState();
      if (!active || !mountedRef.current) return;
      setPermissionStatus(initialPerm);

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

      const qrboxFn = (viewfinderWidth: number, viewfinderHeight: number) => {
        const width = Math.max(220, Math.min(350, Math.floor(viewfinderWidth * 0.88)));
        const height = Math.max(100, Math.min(136, Math.floor(viewfinderHeight * 0.68)));
        return { width, height };
      };

      const baseScanConfig = {
        fps: 15,
        qrbox: qrboxFn,
        aspectRatio: 1.777,
        disableFlip: false,
      };

      // Android/iOS compatible back-camera constraints (ideal HD without hard min lock)
      const primaryScanConfig = {
        ...baseScanConfig,
        videoConstraints: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      const handleSuccess = (decodedText: string) => {
        if (decodedOnceRef.current || !active) return;
        decodedOnceRef.current = true;

        // Validate immediately so POS confirmation beep or error tone fires with zero latency
        const parsed = extractOrderReferenceFromScan(decodedText);
        if (parsed.ok) {
          if (mountedRef.current) setScanSucceeded(true);
          playScanSuccessBeep({
            enabled: soundEnabledRef.current,
            scanKey: parsed.orderNumber,
          });
        } else {
          playScanErrorTone({
            enabled: soundEnabledRef.current,
            scanKey: decodedText,
          });
        }

        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(parsed.ok ? 60 : [45, 55, 45]);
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
        // Expected while scanning frames without a barcode
      };

      const onStartedCleanly = async (activeInstance: Html5Qrcode) => {
        if (active && mountedRef.current) {
          enforceMobileVideoAttributes(SCANNER_ELEMENT_ID);
          setPermissionStatus('granted');
          setStarting(false);
          void configureCameraCapabilities(activeInstance);
        } else {
          await stopSafe(activeInstance);
        }
      };

      try {
        await instance.start(
          { facingMode: 'environment' },
          primaryScanConfig,
          handleSuccess,
          handleFrameError
        );
        await onStartedCleanly(instance);
        return;
      } catch (primaryErr) {
        if (!active || !mountedRef.current) {
          await stopSafe(instance);
          return;
        }

        // If browser/policy explicitly denied permission, do NOT trigger redundant device lookups
        if (isPermissionDeniedError(primaryErr)) {
          await stopSafe(instance);
          const latestPerm = await queryCameraPermissionState();
          if (active && mountedRef.current) {
            setPermissionStatus(latestPerm === 'unknown' ? 'denied' : latestPerm);
            setCameraError(classifyCameraError(primaryErr, copyRef.current));
            setStarting(false);
          }
          return;
        }

        // Fallback 1: retry rear camera with minimal constraints (handles OverconstrainedError)
        try {
          await stopSafe(instance);
          if (!active || !mountedRef.current) return;

          instance = new Html5Qrcode(SCANNER_ELEMENT_ID, {
            formatsToSupport: SUPPORTED_FORMATS,
            useBarCodeDetectorIfSupported: true,
            verbose: false,
          });
          scannerRef.current = instance;

          await instance.start(
            { facingMode: 'environment' },
            baseScanConfig,
            handleSuccess,
            handleFrameError
          );
          await onStartedCleanly(instance);
          return;
        } catch (secondaryErr) {
          if (!active || !mountedRef.current) {
            await stopSafe(instance);
            return;
          }
          if (isPermissionDeniedError(secondaryErr)) {
            await stopSafe(instance);
            const latestPerm = await queryCameraPermissionState();
            if (active && mountedRef.current) {
              setPermissionStatus(latestPerm === 'unknown' ? 'denied' : latestPerm);
              setCameraError(classifyCameraError(secondaryErr, copyRef.current));
              setStarting(false);
            }
            return;
          }
        }

        // Fallback 2: enumerate cameras and explicitly pick primary back/rear camera
        try {
          await stopSafe(instance);
          if (!active || !mountedRef.current) return;

          const cameras = await Html5Qrcode.getCameras();
          if (!active || !mountedRef.current) return;

          const preferred = pickPreferredBackCamera(cameras || []);
          if (preferred) {
            instance = new Html5Qrcode(SCANNER_ELEMENT_ID, {
              formatsToSupport: SUPPORTED_FORMATS,
              useBarCodeDetectorIfSupported: true,
              verbose: false,
            });
            scannerRef.current = instance;

            await instance.start(
              preferred.id,
              baseScanConfig,
              handleSuccess,
              handleFrameError
            );
            await onStartedCleanly(instance);
            return;
          }
        } catch (fallbackErr) {
          if (isPermissionDeniedError(fallbackErr)) {
            await stopSafe(instance);
            const latestPerm = await queryCameraPermissionState();
            if (active && mountedRef.current) {
              setPermissionStatus(latestPerm === 'unknown' ? 'denied' : latestPerm);
              setCameraError(classifyCameraError(fallbackErr, copyRef.current));
              setStarting(false);
            }
            return;
          }
        }

        await stopSafe(instance);
        if (active && mountedRef.current) {
          setCameraError(classifyCameraError(primaryErr, copyRef.current));
          setStarting(false);
        }
      }
    }

    const handlePageHide = () => {
      active = false;
      const toStop = scannerRef.current || instance;
      scannerRef.current = null;
      void stopSafe(toStop);
    };

    window.addEventListener('pagehide', handlePageHide);
    void startCamera();

    return () => {
      active = false;
      window.removeEventListener('pagehide', handlePageHide);
      const toStop = scannerRef.current || instance;
      scannerRef.current = null;
      void stopSafe(toStop);
    };
  }, [open, retryTick]);

  async function handleRetryCamera() {
    if (retrying) return;
    unlockScannerAudio();
    setRetrying(true);

    try {
      const existing = scannerRef.current;
      scannerRef.current = null;
      await stopSafe(existing);

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        if (mountedRef.current) {
          setCameraError({
            kind: 'https',
            message: copyRef.current.cameraHttpsError,
          });
        }
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (mountedRef.current) {
          setCameraError({
            kind: 'unsupported',
            message: copyRef.current.cameraUnsupportedError,
          });
        }
        return;
      }

      // Explicitly request camera permission directly inside the Retry user gesture
      let probeStream: MediaStream | null = null;
      try {
        probeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof Error ? firstErr.name : '';
        if (errName === 'OverconstrainedError') {
          probeStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw firstErr;
        }
      }

      // Immediately release probe stream tracks before handing camera to Html5Qrcode
      preflightStreamRef.current = probeStream;
      stopStreamTracks(probeStream);
      preflightStreamRef.current = null;

      // Brief pause so Android camera HAL cleanly releases the sensor
      await new Promise((resolve) => window.setTimeout(resolve, 80));

      if (mountedRef.current) {
        setPermissionStatus('granted');
        setCameraError(null);
        setRetryTick((t) => t + 1);
      }
    } catch (retryErr) {
      const latestPerm = await queryCameraPermissionState();
      if (mountedRef.current) {
        if (latestPerm !== 'unknown') {
          setPermissionStatus(latestPerm);
        } else if (isPermissionDeniedError(retryErr)) {
          setPermissionStatus('denied');
        }
        setCameraError(classifyCameraError(retryErr, copyRef.current));
      }
    } finally {
      if (mountedRef.current) {
        setRetrying(false);
      }
    }
  }

  async function handleToggleFlashlight() {
    const target = scannerRef.current;
    if (!target || !target.isScanning || !torchSupported || torchBusy) return;
    unlockScannerAudio();
    const nextState = !torchOn;
    setTorchBusy(true);
    try {
      const caps = target.getRunningTrackCameraCapabilities();
      const torchFeat = caps?.torchFeature?.();
      if (torchFeat?.isSupported()) {
        await torchFeat.apply(nextState);
        setTorchOn(nextState);
      } else {
        await target.applyVideoConstraints({
          advanced: [{ torch: nextState } as MediaTrackConstraintSet],
        });
        setTorchOn(nextState);
      }
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    } finally {
      setTorchBusy(false);
    }
  }

  async function handleSelectZoom(targetZoom: number) {
    const target = scannerRef.current;
    if (!target || !target.isScanning || !zoomState.supported || zoomBusy) return;
    const clamped = Math.min(zoomState.max, Math.max(zoomState.min, targetZoom));
    setZoomBusy(true);
    try {
      const caps = target.getRunningTrackCameraCapabilities();
      const zoomFeat = caps?.zoomFeature?.();
      if (zoomFeat?.isSupported()) {
        await zoomFeat.apply(clamped);
      } else {
        await target.applyVideoConstraints({
          advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
        });
      }
      if (mountedRef.current) {
        setZoomState((prev) => ({
          ...prev,
          current: Number(clamped.toFixed(1)),
        }));
      }
    } catch {
      // Ignore unsupported zoom transition cleanly
    } finally {
      if (mountedRef.current) setZoomBusy(false);
    }
  }

  if (!open) return null;

  const frameBorderColor = scanSucceeded ? 'border-[#10B981]' : 'border-white';
  const showDeniedBrowserSteps =
    cameraError?.kind === 'denied' || permissionStatus === 'denied';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.scannerTitle}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      {/* Backdrop tap to close */}
      <button
        type="button"
        aria-label={copy.closeScanner}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      {/* Compact Bottom Sheet */}
      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Bottom-Sheet Grab Handle */}
        <div className="flex shrink-0 justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[#DDD4E8]" />
        </div>

        {/* Compact Header with Flashlight & Close Controls */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EFE7F8] px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-extrabold text-[#24133D]">
              {copy.scannerTitle}
            </h2>
            <p className="truncate text-[11.5px] font-medium text-[#6B5F7D]">
              {copy.scannerSubtitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={!torchSupported || starting || Boolean(cameraError) || torchBusy}
              onClick={() => void handleToggleFlashlight()}
              title={
                torchSupported
                  ? torchOn
                    ? copy.flashlightOn
                    : copy.flashlightOff
                  : copy.flashlightUnavailable
              }
              aria-label={torchOn ? copy.flashlightOn : copy.flashlightOff}
              className={`inline-flex h-9 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition-colors ${
                torchOn
                  ? 'border-[#9C1B86] bg-[#9C1B86] text-white'
                  : 'border-[#E5D9F2] bg-[#FAF6FE] text-[#6A1B9A] hover:bg-[#F3E8FF]'
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {torchOn ? (
                <Flashlight className="h-4 w-4" />
              ) : (
                <FlashlightOff className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={copy.closeScanner}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#E5D9F2] bg-[#FAF6FE] text-[#4A148C] transition-colors hover:bg-[#F3E8FF]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Flat Horizontal Scan Viewport */}
        <div className="overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {cameraError ? (
            <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-center">
              <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#B91C1C]">
                <AlertCircle className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold leading-relaxed text-[#991B1B]">
                {cameraError.message}
              </p>

              {showDeniedBrowserSteps && (
                <div className="mt-3 rounded-xl border border-[#FDE2E2] bg-white/90 px-3 py-2.5 text-left">
                  <p className="text-[11px] font-extrabold text-[#7F1D1D]">
                    {copy.cameraDeniedStepsTitle}
                  </p>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] font-medium leading-snug text-[#5C4A78]">
                    {copy.cameraDeniedSteps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => void handleRetryCamera()}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-[1.75px] border-[#9C1B86] bg-white px-3 text-xs font-bold text-[#9C1B86] transition-colors hover:bg-[#FDF2FA] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
                  <span>{copy.retryCamera}</span>
                </button>
                <button
                  type="button"
                  onClick={onFallbackManual}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#9C1B86] px-3 text-xs font-bold text-white transition-colors hover:bg-[#841471]"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>{copy.enterManually}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="relative h-[204px] w-full overflow-hidden rounded-2xl bg-[#130A21] sm:h-[220px]">
              {/* Live camera stream — hide html5-qrcode's built-in white corner frame so ONLY one clean frame appears */}
              <div
                id={SCANNER_ELEMENT_ID}
                className="h-full w-full [&_#qr-shaded-region]:!border-black/40 [&_#qr-shaded-region>div]:!hidden [&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover"
              />

              {/* Single Clean White Scanner Frame + Smooth Up-and-Down Purple Scanning Line */}
              {!starting && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-5">
                  <div className="relative h-[118px] w-full max-w-[324px] overflow-hidden rounded-xl">
                    {/* Single Crisp 4-Corner Frame */}
                    <span
                      className={`absolute top-0 left-0 h-5 w-5 rounded-tl-lg border-t-[3px] border-l-[3px] transition-colors duration-150 ${frameBorderColor}`}
                    />
                    <span
                      className={`absolute top-0 right-0 h-5 w-5 rounded-tr-lg border-t-[3px] border-r-[3px] transition-colors duration-150 ${frameBorderColor}`}
                    />
                    <span
                      className={`absolute bottom-0 left-0 h-5 w-5 rounded-bl-lg border-b-[3px] border-l-[3px] transition-colors duration-150 ${frameBorderColor}`}
                    />
                    <span
                      className={`absolute right-0 bottom-0 h-5 w-5 rounded-br-lg border-r-[3px] border-b-[3px] transition-colors duration-150 ${frameBorderColor}`}
                    />

                    {/* Smooth Up-and-Down Purple Scanning Line (stops immediately upon valid scan) */}
                    {!scanSucceeded && (
                      <span
                        aria-hidden="true"
                        className="gk-delivery-scan-line absolute inset-x-2.5 top-0 h-[2.5px] rounded-full bg-gradient-to-r from-[#A855F7]/20 via-[#9C1B86] to-[#A855F7]/20 shadow-[0_0_8px_rgba(156,27,134,0.85)]"
                      />
                    )}
                  </div>
                </div>
              )}

              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#130A21]/92 text-white">
                  <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/25 border-t-[#E040FB]" />
                  <p className="mt-2.5 text-xs font-bold text-white/90">
                    {copy.scannerStarting}
                  </p>
                </div>
              )}
            </div>
          )}

          {!cameraError && (
            <div className="mt-3 space-y-2.5">
              {/* Compact Hardware Camera Zoom Presets (shown when camera supports zoom) */}
              {zoomState.supported && zoomState.presets.length >= 2 && !starting && (
                <div className="flex items-center justify-center gap-1.5">
                  <ZoomIn className="h-3.5 w-3.5 text-[#7A5B9B]" aria-hidden="true" />
                  <div
                    role="group"
                    aria-label={copy.zoomLabel}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#EAE0F6] bg-[#FAF7FD] p-1"
                  >
                    {zoomState.presets.map((level) => {
                      const isActive = Math.abs(zoomState.current - level) < 0.15;
                      return (
                        <button
                          key={level}
                          type="button"
                          disabled={zoomBusy}
                          onClick={() => void handleSelectZoom(level)}
                          className={`min-w-[42px] cursor-pointer rounded-lg px-2 py-1 text-[11px] font-extrabold transition-colors ${
                            isActive
                              ? 'bg-[#9C1B86] text-white'
                              : 'text-[#5C4A78] hover:bg-[#EFE5FA]'
                          }`}
                        >
                          {level}x
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-center text-[11.5px] font-semibold text-[#6B5F7D]">
                {copy.scannerGuide}
              </p>

              <button
                type="button"
                onClick={onFallbackManual}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.75px] border-[#9C1B86] bg-white text-xs font-bold text-[#9C1B86] transition-colors hover:bg-[#FDF2FA] active:scale-[0.99]"
              >
                <Keyboard className="h-4 w-4" />
                <span>{copy.enterManually}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
