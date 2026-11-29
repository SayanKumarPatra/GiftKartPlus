import type { MobileAnimationFormat } from '../types';

export const DEFAULT_ANIMATION_MAX_SIZE_MB = 10;
export const MIN_ANIMATION_MAX_SIZE_MB = 1;
export const MAX_ANIMATION_MAX_SIZE_MB = 50;
export const MAX_ANIMATION_VIDEO_DURATION_SECONDS = 60;

export interface AnimationFormatSpec {
  format: MobileAnimationFormat;
  label: string;
  category: 'primary' | 'optional' | 'future';
  kind: 'video' | 'animated-image' | 'static-image' | 'vector-runtime';
  extensions: string[];
  mimeTypes: string[];
  enabledInV1: boolean;
}

/**
 * Extensible format registry:
 * - v1 supports MP4, WebM (primary) and GIF, PNG, WebP (optional)
 * - Rive (.riv) & Lottie (.json / .lottie) descriptors are reserved for future phases
 */
export const ANIMATION_FORMAT_REGISTRY: readonly AnimationFormatSpec[] = [
  {
    format: 'mp4',
    label: 'MP4 Video',
    category: 'primary',
    kind: 'video',
    extensions: ['mp4'],
    mimeTypes: ['video/mp4'],
    enabledInV1: true,
  },
  {
    format: 'webm',
    label: 'WebM Video',
    category: 'primary',
    kind: 'video',
    extensions: ['webm'],
    mimeTypes: ['video/webm'],
    enabledInV1: true,
  },
  {
    format: 'gif',
    label: 'Animated GIF',
    category: 'optional',
    kind: 'animated-image',
    extensions: ['gif'],
    mimeTypes: ['image/gif'],
    enabledInV1: true,
  },
  {
    format: 'png',
    label: 'PNG Fallback',
    category: 'optional',
    kind: 'static-image',
    extensions: ['png'],
    mimeTypes: ['image/png'],
    enabledInV1: true,
  },
  {
    format: 'webp',
    label: 'WebP Fallback',
    category: 'optional',
    kind: 'static-image',
    extensions: ['webp'],
    mimeTypes: ['image/webp'],
    enabledInV1: true,
  },
  {
    format: 'rive',
    label: 'Rive Animation (Future)',
    category: 'future',
    kind: 'vector-runtime',
    extensions: ['riv'],
    mimeTypes: ['application/octet-stream'],
    enabledInV1: false,
  },
  {
    format: 'lottie',
    label: 'Lottie Animation (Future)',
    category: 'future',
    kind: 'vector-runtime',
    extensions: ['json', 'lottie'],
    mimeTypes: ['application/json', 'application/zip'],
    enabledInV1: false,
  },
] as const;

export const V1_ACCEPTED_FILE_INPUT = '.mp4,.webm,.gif,.png,.webp,video/mp4,video/webm,image/gif,image/png,image/webp';

export interface ValidatedAnimationFile {
  file: File;
  fileName: string;
  fileFormat: Exclude<MobileAnimationFormat, 'rive' | 'lottie'>;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  durationSeconds: number | null;
  videoCodec: string | null;
  kind: 'video' | 'animated-image' | 'static-image';
  posterBlob: Blob | null;
  warnings: string[];
}

export interface AnimationValidationResult {
  valid: boolean;
  error?: string;
  data?: ValidatedAnimationFile;
}

export function clampAnimationMaxSizeMb(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_ANIMATION_MAX_SIZE_MB;
  return Math.max(
    MIN_ANIMATION_MAX_SIZE_MB,
    Math.min(MAX_ANIMATION_MAX_SIZE_MB, Math.round(num))
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDurationSeconds(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  return `${seconds.toFixed(1)}s`;
}

export function isSafeMediaUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeAnimationFileName(rawName: string): string {
  const base = rawName.trim().replace(/^.*[/\\]/, '');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
  return cleaned.slice(0, 120) || 'animation-banner';
}

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < Math.min(end, bytes.length); i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Inspects actual binary magic-byte signatures so spoofed/renamed files are rejected
 * even if their file extension or MIME header was forged.
 */
export async function detectActualAnimationFormat(
  file: File
): Promise<Exclude<MobileAnimationFormat, 'rive' | 'lottie'> | null> {
  const headerSlice = await file.slice(0, 4096).arrayBuffer();
  const bytes = new Uint8Array(headerSlice);
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // GIF: "GIF87a" or "GIF89a"
  const gifSig = bytesToAscii(bytes, 0, 6);
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return 'gif';
  }

  // WebP: "RIFF" + 4 bytes + "WEBP"
  if (bytesToAscii(bytes, 0, 4) === 'RIFF' && bytesToAscii(bytes, 8, 12) === 'WEBP') {
    return 'webp';
  }

  // MP4 (ISO Base Media File Format): bytes 4..7 === "ftyp"
  if (bytesToAscii(bytes, 4, 8) === 'ftyp') {
    const majorBrand = bytesToAscii(bytes, 8, 12).toLowerCase();
    const validMp4Brands = [
      'isom',
      'iso2',
      'iso3',
      'iso4',
      'iso5',
      'iso6',
      'mp41',
      'mp42',
      'avc1',
      'm4v ',
      'dash',
      'msnv',
      'f4v ',
      'qt  ',
    ];
    if (validMp4Brands.some((brand) => majorBrand.startsWith(brand.trim()))) {
      return 'mp4';
    }
    // Check compatible brands list (bytes 16..36)
    const compat = bytesToAscii(bytes, 16, Math.min(64, bytes.length)).toLowerCase();
    if (
      compat.includes('mp41') ||
      compat.includes('mp42') ||
      compat.includes('isom') ||
      compat.includes('avc1')
    ) {
      return 'mp4';
    }
  }

  // WebM: EBML header 0x1A 0x45 0xDF 0xA3 + "webm" DocType inside first 4KB
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    const headerAscii = bytesToAscii(bytes, 0, Math.min(256, bytes.length)).toLowerCase();
    if (headerAscii.includes('webm')) {
      return 'webm';
    }
  }

  return null;
}

function detectSupportedVideoCodec(format: 'mp4' | 'webm'): {
  supported: boolean;
  codecLabel: string;
} {
  if (typeof document === 'undefined') {
    return {
      supported: true,
      codecLabel: format === 'mp4' ? 'H.264 (avc1)' : 'VP9 / VP8',
    };
  }
  const probe = document.createElement('video');
  if (format === 'mp4') {
    const h264 =
      probe.canPlayType('video/mp4; codecs="avc1.42E01E"') ||
      probe.canPlayType('video/mp4; codecs="avc1.4D401E"') ||
      probe.canPlayType('video/mp4');
    return {
      supported: h264 === 'probably' || h264 === 'maybe',
      codecLabel: 'H.264 / MP4 (avc1)',
    };
  }
  const vp9 = probe.canPlayType('video/webm; codecs="vp9"');
  const vp8 = probe.canPlayType('video/webm; codecs="vp8"');
  const av1 = probe.canPlayType('video/webm; codecs="av01.0.04M.08"');
  const generic = probe.canPlayType('video/webm');
  const supported = [vp9, vp8, av1, generic].some(
    (res) => res === 'probably' || res === 'maybe'
  );
  const codecLabel =
    vp9 === 'probably'
      ? 'VP9 (WebM)'
      : vp8 === 'probably'
        ? 'VP8 (WebM)'
        : av1 === 'probably'
          ? 'AV1 (WebM)'
          : 'WebM Video';
  return { supported, codecLabel };
}

async function probeVideoFile(
  file: File,
  format: 'mp4' | 'webm'
): Promise<{
  width: number;
  height: number;
  durationSeconds: number;
  posterBlob: Blob | null;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          `Timed out decoding ${format.toUpperCase()} video. Please export using standard H.264 MP4 or VP9 WebM.`
        )
      );
    }, 10_000);

    function cleanup() {
      window.clearTimeout(timeoutId);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    }

    function capturePosterAndFinish() {
      if (settled) return;
      const width = video.videoWidth;
      const height = video.videoHeight;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;

      if (!width || !height) {
        settled = true;
        cleanup();
        reject(
          new Error(
            `This ${format.toUpperCase()} file has no playable video track or uses an unsupported video codec (use H.264 for MP4 or VP8/VP9 for WebM).`
          )
        );
        return;
      }

      if (duration <= 0) {
        settled = true;
        cleanup();
        reject(new Error('Video duration could not be verified or is empty.'));
        return;
      }

      if (duration > MAX_ANIMATION_VIDEO_DURATION_SECONDS) {
        settled = true;
        cleanup();
        reject(
          new Error(
            `Video is ${duration.toFixed(1)}s long. Keep hero banner animations under ${MAX_ANIMATION_VIDEO_DURATION_SECONDS} seconds for fast mobile loading.`
          )
        );
        return;
      }

      try {
        const targetW = Math.min(width, 960);
        const targetH = Math.max(1, Math.round((height / width) * targetW));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          canvas.toBlob(
            (blob) => {
              settled = true;
              cleanup();
              resolve({
                width,
                height,
                durationSeconds: Math.round(duration * 100) / 100,
                posterBlob: blob,
              });
            },
            'image/webp',
            0.84
          );
          return;
        }
      } catch {
        // Canvas capture optional; continue cleanly without poster blob
      }

      settled = true;
      cleanup();
      resolve({
        width,
        height,
        durationSeconds: Math.round(duration * 100) / 100,
        posterBlob: null,
      });
    }

    video.onloadeddata = () => {
      if (video.readyState >= 2) {
        capturePosterAndFinish();
      }
    };

    video.onloadedmetadata = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        try {
          video.currentTime = Math.min(0.15, Math.max(0, (video.duration || 0) / 10));
        } catch {
          capturePosterAndFinish();
        }
      }
    };

    video.onseeked = () => {
      capturePosterAndFinish();
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          `Browser could not decode this ${format.toUpperCase()} video. Please re-export as standard MP4 (H.264) or WebM (VP9).`
        )
      );
    };

    video.src = objectUrl;
    video.load();
  });
}

async function probeImageFile(
  file: File
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      URL.revokeObjectURL(objectUrl);
      if (!width || !height) {
        reject(new Error('Image dimensions could not be verified.'));
        return;
      }
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image file appears corrupted or unsupported.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Full multi-layer validation for Mobile Animation Banner uploads:
 * 1. File Extension
 * 2. MIME Type
 * 3. Actual Binary Magic-Byte Signature
 * 4. File Size vs Configurable Limit (default 10MB)
 * 5. Video Codec Compatibility (MP4/WebM)
 * 6. Real Decode Probe for Dimensions & Video Duration (+ Poster Extraction)
 */
export async function validateAnimationUploadFile(
  file: File,
  maxSizeMb: number = DEFAULT_ANIMATION_MAX_SIZE_MB
): Promise<AnimationValidationResult> {
  const safeMaxMb = clampAnimationMaxSizeMb(maxSizeMb);
  const maxBytes = safeMaxMb * 1024 * 1024;

  if (!file || file.size <= 0) {
    return { valid: false, error: 'Selected file is empty. Please choose a valid animation file.' };
  }

  // 1. Extension check
  const ext = (file.name.split('.').pop() ?? '').toLowerCase().trim();
  const matchedByExt = ANIMATION_FORMAT_REGISTRY.find((spec) =>
    spec.extensions.includes(ext)
  );

  if (!matchedByExt) {
    return {
      valid: false,
      error: `Unsupported file extension ".${ext || 'unknown'}". Allowed formats: MP4, WebM, GIF, PNG, WebP.`,
    };
  }

  if (!matchedByExt.enabledInV1) {
    return {
      valid: false,
      error: `${matchedByExt.label} is reserved for a future update. Please upload MP4, WebM, GIF, PNG, or WebP.`,
    };
  }

  // 2. File size check
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `File size (${formatBytes(file.size)}) exceeds the maximum allowed limit of ${safeMaxMb} MB. Compress the file or increase the Admin size limit.`,
    };
  }

  // 3. MIME type check
  const normalizedMime = (file.type || '').toLowerCase().trim();
  if (normalizedMime && !matchedByExt.mimeTypes.includes(normalizedMime)) {
    return {
      valid: false,
      error: `File MIME type "${normalizedMime}" does not match ".${ext}". Please upload an authentic ${matchedByExt.label} file.`,
    };
  }

  // 4. Actual binary format signature check (never trust extension alone!)
  const detectedFormat = await detectActualAnimationFormat(file);
  if (!detectedFormat) {
    return {
      valid: false,
      error:
        'Actual file content is not a valid MP4, WebM, GIF, PNG, or WebP file. Renamed or corrupted files are rejected for security.',
    };
  }

  if (detectedFormat !== matchedByExt.format) {
    return {
      valid: false,
      error: `File extension is ".${ext}" but actual file content is "${detectedFormat.toUpperCase()}". Please upload a properly exported file.`,
    };
  }

  const canonicalMime = matchedByExt.mimeTypes[0];
  const warnings: string[] = [];

  // 5 & 6. Codec, Dimensions & Duration inspection
  if (detectedFormat === 'mp4' || detectedFormat === 'webm') {
    const codecCheck = detectSupportedVideoCodec(detectedFormat);
    if (!codecCheck.supported) {
      return {
        valid: false,
        error: `This browser cannot verify ${detectedFormat.toUpperCase()} playback codec support. Please export as standard H.264 MP4.`,
      };
    }

    try {
      const probed = await probeVideoFile(file, detectedFormat);
      if (probed.width < 320 || probed.height < 120) {
        return {
          valid: false,
          error: `Video resolution (${probed.width}×${probed.height}px) is too small for a crisp mobile animation banner. Recommended: 1080×480px (9:4 landscape).`,
        };
      }
      const ratio = probed.width / probed.height;
      if (ratio < 0.75 || ratio > 3.6) {
        warnings.push(
          `Original size ${probed.width}×${probed.height}px will be preserved without cropping. For full-width compact fit on mobile, 1080×480px (9:4 landscape) is optimal.`
        );
      }
      if (probed.durationSeconds > 15) {
        warnings.push(
          `Loop duration is ${probed.durationSeconds.toFixed(1)}s. Short 4–10s loops load fastest on mobile data.`
        );
      }

      return {
        valid: true,
        data: {
          file,
          fileName: sanitizeAnimationFileName(file.name),
          fileFormat: detectedFormat,
          mimeType: canonicalMime,
          fileSizeBytes: file.size,
          width: probed.width,
          height: probed.height,
          durationSeconds: probed.durationSeconds,
          videoCodec: codecCheck.codecLabel,
          kind: 'video',
          posterBlob: probed.posterBlob,
          warnings,
        },
      };
    } catch (err) {
      return {
        valid: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to validate video playback & codec.',
      };
    }
  }

  // GIF / PNG / WebP image decode probe
  try {
    const { width, height } = await probeImageFile(file);
    if (width < 320 || height < 120) {
      return {
        valid: false,
        error: `Image dimensions (${width}×${height}px) are too small for a crisp mobile animation banner. Recommended: 1080×480px (9:4 landscape).`,
      };
    }
    const ratio = width / height;
    if (ratio < 0.75 || ratio > 3.6) {
      warnings.push(
        `Original size ${width}×${height}px will be preserved without cropping. For full-width compact fit on mobile, 1080×480px (9:4 landscape) is optimal.`
      );
    }

    return {
      valid: true,
      data: {
        file,
        fileName: sanitizeAnimationFileName(file.name),
        fileFormat: detectedFormat,
        mimeType: canonicalMime,
        fileSizeBytes: file.size,
        width,
        height,
        durationSeconds: null,
        videoCodec: null,
        kind: detectedFormat === 'gif' ? 'animated-image' : 'static-image',
        posterBlob: null,
        warnings,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error:
        err instanceof Error ? err.message : 'Unable to decode selected image file.',
    };
  }
}
