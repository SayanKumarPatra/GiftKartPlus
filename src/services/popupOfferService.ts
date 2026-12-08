import {
  getSupabaseClient,
  isSupabaseConfigured,
  SUPABASE_MEDIA_BUCKET,
} from '../lib/supabase';
import { services } from './registry';
import { storeQueryCache } from './cache/storeQueryCache';
import { publishSettingsSyncSignal } from './supabase/supabaseRealtime';
import type {
  PopupDeviceConfig,
  PopupDeviceType,
  PopupFrequencyUnit,
  PopupOffersConfig,
  StoreBanner,
  StoreSettings,
} from '../types';

export const POPUP_MAX_FILE_BYTES = 2 * 1024 * 1024; // Strict 2 MB cap
export const POPUP_MAX_DELAY_SECONDS = 60;
export const POPUP_MAX_FREQUENCY_VALUE = 10000;

export const POPUP_ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const POPUP_ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const BLOCKED_EXTENSIONS = new Set([
  'svg',
  'svgz',
  'gif',
  'html',
  'htm',
  'js',
  'mjs',
  'cjs',
  'php',
  'exe',
  'sh',
  'bat',
]);

export const POPUP_RECOMMENDATIONS: Record<
  PopupDeviceType,
  {
    label: string;
    recommendedWidth: number;
    recommendedHeight: number;
    aspectLabel: string;
    targetRatio: number;
    displayWidthNote: string;
    maxHeightNote: string;
  }
> = {
  mobile: {
    label: 'Mobile Popup',
    recommendedWidth: 720,
    recommendedHeight: 900,
    aspectLabel: '4:5',
    targetRatio: 720 / 900,
    displayWidthNote: '320–360 px',
    maxHeightNote: 'Max 75% viewport height',
  },
  desktop: {
    label: 'Desktop Popup',
    recommendedWidth: 1200,
    recommendedHeight: 675,
    aspectLabel: '16:9',
    targetRatio: 1200 / 675,
    displayWidthNote: '560–680 px',
    maxHeightNote: 'Max 50% viewport height',
  },
};

export interface PopupImageValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  width?: number;
  height?: number;
}

export interface PopupImageUploadResult {
  publicUrl: string;
  storagePath?: string;
  width: number;
  height: number;
  warning?: string;
}

interface PopupDismissalRecord {
  campaignVersion: string;
  dismissedAtMs: number;
}

const DISMISSAL_STORAGE_PREFIX = 'giftkart:popup_dismissed:v1:';
const memoryDismissalStore = new Map<PopupDeviceType, PopupDismissalRecord>();

export function createPopupCampaignVersion(device: PopupDeviceType): string {
  return `${device}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getDefaultPopupDeviceConfig(device: PopupDeviceType): PopupDeviceConfig {
  return {
    enabled: false,
    imageUrl: '',
    storagePath: undefined,
    imageWidth: undefined,
    imageHeight: undefined,
    delaySeconds: 2,
    frequencyValue: device === 'mobile' ? 30 : 1,
    frequencyUnit: device === 'mobile' ? 'minutes' : 'hours',
    campaignVersion: `${device}-initial`,
    updatedAt: undefined,
  };
}

/**
 * Validates that a rendered popup image URL uses a safe scheme.
 * Blocks javascript:, data:text/html, vbscript:, and other unsafe URIs.
 */
export function isSafePopupImageUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('https://')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  // Allow validated raster data URLs strictly in local non-Supabase preview mode
  if (
    !isSupabaseConfigured() &&
    /^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function normalizePopupFrequencyUnit(unit: unknown, fallback: PopupFrequencyUnit): PopupFrequencyUnit {
  if (unit === 'seconds' || unit === 'minutes' || unit === 'hours') {
    return unit;
  }
  return fallback;
}

export function normalizePopupDeviceConfig(
  raw: unknown,
  device: PopupDeviceType
): PopupDeviceConfig {
  const defaults = getDefaultPopupDeviceConfig(device);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const rawUrl = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const safeImageUrl = isSafePopupImageUrl(rawUrl) ? rawUrl : '';

  const rawDelay = Number(obj.delaySeconds);
  const delaySeconds = Number.isFinite(rawDelay)
    ? Math.max(0, Math.min(POPUP_MAX_DELAY_SECONDS, Math.round(rawDelay)))
    : defaults.delaySeconds;

  const rawFreq = Number(obj.frequencyValue);
  const frequencyValue = Number.isFinite(rawFreq)
    ? Math.max(1, Math.min(POPUP_MAX_FREQUENCY_VALUE, Math.round(rawFreq)))
    : defaults.frequencyValue;

  const frequencyUnit = normalizePopupFrequencyUnit(
    obj.frequencyUnit,
    defaults.frequencyUnit
  );

  const rawWidth = Number(obj.imageWidth);
  const rawHeight = Number(obj.imageHeight);

  const storagePath =
    typeof obj.storagePath === 'string' &&
    extractSafePopupStoragePathFromPath(obj.storagePath, device)
      ? obj.storagePath.trim()
      : extractPopupStoragePathFromUrl(safeImageUrl, device) ?? undefined;

  const campaignVersion =
    typeof obj.campaignVersion === 'string' && obj.campaignVersion.trim()
      ? obj.campaignVersion.trim()
      : defaults.campaignVersion;

  return {
    enabled: Boolean(obj.enabled),
    imageUrl: safeImageUrl,
    storagePath,
    imageWidth: Number.isFinite(rawWidth) && rawWidth > 0 ? Math.round(rawWidth) : undefined,
    imageHeight: Number.isFinite(rawHeight) && rawHeight > 0 ? Math.round(rawHeight) : undefined,
    delaySeconds,
    frequencyValue,
    frequencyUnit,
    campaignVersion,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function resolvePopupOffersConfig(
  banner: StoreBanner | null | undefined
): PopupOffersConfig {
  const raw = banner?.popupOffers;
  return {
    mobile: normalizePopupDeviceConfig(raw?.mobile, 'mobile'),
    desktop: normalizePopupDeviceConfig(raw?.desktop, 'desktop'),
  };
}

export function getFrequencyDurationMs(
  value: number,
  unit: PopupFrequencyUnit
): number {
  const safeValue = Math.max(1, Number.isFinite(value) ? value : 1);
  switch (unit) {
    case 'seconds':
      return safeValue * 1000;
    case 'minutes':
      return safeValue * 60 * 1000;
    case 'hours':
      return safeValue * 60 * 60 * 1000;
  }
}

export function formatFrequencyLabel(value: number, unit: PopupFrequencyUnit): string {
  const safeVal = Math.max(1, Math.round(Number(value) || 1));
  const singular =
    unit === 'seconds' ? 'Second' : unit === 'minutes' ? 'Minute' : 'Hour';
  const plural =
    unit === 'seconds' ? 'Seconds' : unit === 'minutes' ? 'Minutes' : 'Hours';
  return `${safeVal} ${safeVal === 1 ? singular : plural}`;
}

export function evaluatePopupDimensionWarning(
  device: PopupDeviceType,
  width: number,
  height: number
): string | undefined {
  if (width <= 0 || height <= 0) return undefined;
  const spec = POPUP_RECOMMENDATIONS[device];
  const actualRatio = width / height;
  const ratioDiff = Math.abs(actualRatio - spec.targetRatio) / spec.targetRatio;

  const isExact =
    width === spec.recommendedWidth && height === spec.recommendedHeight;
  if (isExact) return undefined;

  if (device === 'mobile' && width > height) {
    return `Uploaded image is landscape (${width} × ${height} px). For Mobile Popup, portrait ${spec.recommendedWidth} × ${spec.recommendedHeight} px (${spec.aspectLabel}) is recommended. Image will be shown cleanly without cropping or stretching.`;
  }
  if (device === 'desktop' && height > width) {
    return `Uploaded image is portrait (${width} × ${height} px). For Desktop Popup, widescreen ${spec.recommendedWidth} × ${spec.recommendedHeight} px (${spec.aspectLabel}) is recommended. Image will be shown cleanly without cropping or stretching.`;
  }
  if (ratioDiff > 0.14) {
    return `Detected ${width} × ${height} px. Recommended ${spec.label} size is ${spec.recommendedWidth} × ${spec.recommendedHeight} px (${spec.aspectLabel}). Your image aspect ratio will be preserved without cropping or stretching.`;
  }
  if (width < Math.round(spec.recommendedWidth * 0.65)) {
    return `Detected ${width} × ${height} px (smaller than recommended ${spec.recommendedWidth} × ${spec.recommendedHeight} px). Image may appear slightly soft on high-DPI screens.`;
  }
  return undefined;
}

/**
 * Validates file format (JPG, PNG, WebP only), strict 2 MB size cap,
 * and decodes real pixel dimensions in the browser before upload.
 */
export async function inspectPopupImageFile(
  file: File,
  device: PopupDeviceType
): Promise<PopupImageValidationResult> {
  const mime = (file.type || '').trim().toLowerCase();
  const ext = (file.name.split('.').pop() || '').trim().toLowerCase();

  if (
    BLOCKED_EXTENSIONS.has(ext) ||
    mime.includes('svg') ||
    mime.includes('html') ||
    mime.includes('javascript') ||
    mime === 'image/gif'
  ) {
    return {
      valid: false,
      error: 'Only JPG, PNG, and WebP images are supported for popup banners.',
    };
  }

  if (!POPUP_ALLOWED_MIME_TYPES.has(mime) || !POPUP_ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, PNG, or WebP file.',
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }

  if (file.size > POPUP_MAX_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Image is ${sizeMb} MB. Maximum allowed size for popup banners is 2 MB.`,
    };
  }

  // Decode actual image dimensions to verify valid raster content and check aspect ratio
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return { valid: true };
  }

  const dimensions = await new Promise<{ width: number; height: number } | null>(
    (resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        URL.revokeObjectURL(objectUrl);
        resolve(w > 0 && h > 0 ? { width: w, height: h } : null);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    }
  );

  if (!dimensions) {
    return {
      valid: false,
      error: 'Unable to decode this image file. Please select a valid JPG, PNG, or WebP banner.',
    };
  }

  const warning = evaluatePopupDimensionWarning(
    device,
    dimensions.width,
    dimensions.height
  );

  return {
    valid: true,
    width: dimensions.width,
    height: dimensions.height,
    warning,
  };
}

export function extractSafePopupStoragePathFromPath(
  path: string | null | undefined,
  device?: PopupDeviceType
): string | null {
  if (!path || typeof path !== 'string') return null;
  const trimmed = path.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\\')) return null;

  if (device) {
    const expectedPrefix = `popups/${device}/`;
    if (!trimmed.startsWith(expectedPrefix)) return null;
    const filename = trimmed.slice(expectedPrefix.length);
    if (!filename || filename.includes('/')) return null;
    return trimmed;
  }

  if (
    !trimmed.startsWith('popups/mobile/') &&
    !trimmed.startsWith('popups/desktop/')
  ) {
    return null;
  }
  return trimmed;
}

export function extractPopupStoragePathFromUrl(
  publicUrl: string | null | undefined,
  device?: PopupDeviceType
): string | null {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx < 0) return null;
  const rawPath = decodeURIComponent(
    publicUrl.slice(idx + marker.length).split('?')[0] || ''
  );
  return extractSafePopupStoragePathFromPath(rawPath, device);
}

async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

/**
 * Validates and uploads a Mobile or Desktop popup banner image directly to
 * Supabase Storage (`giftkart-media/popups/{mobile|desktop}/...`) without
 * cropping, stretching, or downscaling. Requires an authenticated Admin session.
 */
export async function uploadPopupBannerImage(
  device: PopupDeviceType,
  file: File
): Promise<PopupImageUploadResult> {
  const inspection = await inspectPopupImageFile(file, device);
  if (!inspection.valid) {
    throw new Error(inspection.error || 'Invalid popup banner image.');
  }

  const width = inspection.width ?? 0;
  const height = inspection.height ?? 0;

  if (!isSupabaseConfigured()) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      publicUrl: dataUrl,
      width,
      height,
      warning: inspection.warning,
    };
  }

  const client = getSupabaseClient();
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session?.user?.id) {
    throw new Error('Admin authentication is required to upload popup banners.');
  }

  const { data: isAdmin, error: adminCheckErr } = await client.rpc('is_giftkart_admin');
  if (adminCheckErr || !isAdmin) {
    throw new Error('Unauthorized: Only GiftKart administrators can upload popup banners.');
  }

  const rawExt = (file.name.split('.').pop() || 'webp')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const safeExt = POPUP_ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : 'webp';
  const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
  const storagePath = `popups/${device}/${uniqueName}`;

  const normalizedMime =
    file.type.toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : POPUP_ALLOWED_MIME_TYPES.has(file.type.toLowerCase())
      ? file.type.toLowerCase()
      : 'image/webp';

  const { error: uploadErr } = await client.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '31536000',
      upsert: false,
      contentType: normalizedMime,
    });

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Popup image upload to Supabase Storage failed.');
  }

  const { data: urlData } = client.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .getPublicUrl(storagePath);

  if (!urlData?.publicUrl) {
    throw new Error('Uploaded image URL could not be resolved.');
  }

  return {
    publicUrl: urlData.publicUrl,
    storagePath,
    width,
    height,
    warning: inspection.warning,
  };
}

/**
 * Checks whether a candidate popup image URL is still referenced anywhere else
 * in store settings, hero banners, categories, or products before storage removal.
 */
async function isPopupUrlReferencedElsewhere(
  candidateUrl: string,
  latestSettings: StoreSettings,
  owningDevice: PopupDeviceType
): Promise<boolean> {
  const normalizedTarget = candidateUrl.trim();
  if (!normalizedTarget) return false;

  const popups = resolvePopupOffersConfig(latestSettings.banner);
  const otherDevice: PopupDeviceType = owningDevice === 'mobile' ? 'desktop' : 'mobile';

  if (popups[owningDevice].imageUrl.trim() === normalizedTarget) return true;
  if (popups[otherDevice].imageUrl.trim() === normalizedTarget) return true;
  if ((latestSettings.logoUrl || '').trim() === normalizedTarget) return true;

  if (
    Array.isArray(latestSettings.heroSlides) &&
    latestSettings.heroSlides.some((slide) => (slide.imageUrl || '').trim() === normalizedTarget)
  ) {
    return true;
  }

  try {
    const [categories, products] = await Promise.all([
      services.catalog.getCategories(true),
      services.catalog.getProducts({ includeInactive: true }),
    ]);

    if (categories.some((c) => (c.imageUrl || '').trim() === normalizedTarget)) {
      return true;
    }
    if (
      products.some(
        (p) =>
          Array.isArray(p.images) &&
          p.images.some((img) => (img || '').trim() === normalizedTarget)
      )
    ) {
      return true;
    }
  } catch {
    // Safety-first: if we cannot verify references, keep the file rather than risking deletion
    return true;
  }

  return false;
}

/**
 * Safely deletes an unused popup image strictly confined to `giftkart-media/popups/{device}/`.
 * Never throws to callers and skips deletion if referenced anywhere else in the store.
 */
export async function safelyDeleteUnusedPopupImage(
  candidateUrl: string | null | undefined,
  candidateStoragePath: string | null | undefined,
  latestSettings: StoreSettings,
  device: PopupDeviceType
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  if (!candidateUrl && !candidateStoragePath) return false;

  const safePath =
    extractSafePopupStoragePathFromPath(candidateStoragePath, device) ??
    extractPopupStoragePathFromUrl(candidateUrl, device);

  if (!safePath) return false;

  if (candidateUrl) {
    const referenced = await isPopupUrlReferencedElsewhere(
      candidateUrl,
      latestSettings,
      device
    );
    if (referenced) return false;
  }

  try {
    const client = getSupabaseClient();
    const { error } = await client.storage
      .from(SUPABASE_MEDIA_BUCKET)
      .remove([safePath]);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Saves ONLY the specified device section (`mobile` OR `desktop`) into `store_settings.banner.popupOffers`,
 * preserving the other device's settings and all other store banner fields untouched.
 * If an old image was replaced or deleted, cleans up the old unused Storage object ONLY AFTER
 * the database save succeeds.
 */
export async function savePopupDeviceConfig(
  device: PopupDeviceType,
  nextConfig: PopupDeviceConfig,
  options?: {
    previousImageUrl?: string;
    previousStoragePath?: string;
    activitySummary?: string;
  }
): Promise<StoreSettings> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session?.user?.id) {
      throw new Error('Admin authentication is required to update popup settings.');
    }
    const { data: isAdmin, error: adminCheckErr } = await client.rpc('is_giftkart_admin');
    if (adminCheckErr || !isAdmin) {
      throw new Error('Unauthorized: Only GiftKart administrators can save popup settings.');
    }
  }

  const latestSettings = await services.settings.getSettings();
  const currentPopups = resolvePopupOffersConfig(latestSettings.banner);
  const previousSaved = currentPopups[device];

  const normalizedNext = normalizePopupDeviceConfig(
    {
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    },
    device
  );

  // Automatically advance campaign version if the banner image URL changed
  if (normalizedNext.imageUrl !== previousSaved.imageUrl) {
    normalizedNext.campaignVersion = createPopupCampaignVersion(device);
  }

  const nextPopups: PopupOffersConfig = {
    ...currentPopups,
    [device]: normalizedNext,
  };

  const savedSettings = await services.settings.updateSettings({
    ...latestSettings,
    banner: {
      ...latestSettings.banner,
      popupOffers: nextPopups,
    },
  });

  // Ensure local cache reflects fresh settings and broadcast live popup sync to all open devices/tabs
  storeQueryCache.set('store_settings', savedSettings, {
    topics: ['settings'],
    persist: true,
  });
  void publishSettingsSyncSignal({
    section: 'popup',
    device,
    updatedAt: normalizedNext.updatedAt,
  });

  // Safe post-save cleanup: remove previous storage object ONLY if replaced/deleted & unreferenced
  const oldUrl = options?.previousImageUrl ?? previousSaved.imageUrl;
  const oldPath = options?.previousStoragePath ?? previousSaved.storagePath;
  if (oldUrl && oldUrl !== normalizedNext.imageUrl) {
    void safelyDeleteUnusedPopupImage(oldUrl, oldPath, savedSettings, device);
  }

  try {
    await services.adminAuth.logActivity(
      options?.activitySummary ||
        `Updated ${device === 'mobile' ? 'Mobile' : 'Desktop'} Popup settings (${
          normalizedNext.enabled ? 'Enabled' : 'Disabled'
        })`,
      'Popup Manager'
    );
  } catch {
    // Non-blocking audit log
  }

  return savedSettings;
}

// ============================================================================
// SAFE CLIENT-SIDE DISMISSAL & REPEAT FREQUENCY STORAGE (MOBILE & DESKTOP SEPARATE)
// ============================================================================

export function readPopupDismissal(
  device: PopupDeviceType
): PopupDismissalRecord | null {
  const key = `${DISMISSAL_STORAGE_PREFIX}${device}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PopupDismissalRecord>;
        if (
          typeof parsed.campaignVersion === 'string' &&
          typeof parsed.dismissedAtMs === 'number' &&
          Number.isFinite(parsed.dismissedAtMs)
        ) {
          return {
            campaignVersion: parsed.campaignVersion,
            dismissedAtMs: parsed.dismissedAtMs,
          };
        }
      }
    }
  } catch {
    // Storage unavailable (private mode / blocked cookies / quota) — fall back to memory
  }
  return memoryDismissalStore.get(device) ?? null;
}

export function recordPopupDismissal(
  device: PopupDeviceType,
  campaignVersion: string,
  nowMs = Date.now()
): void {
  const record: PopupDismissalRecord = {
    campaignVersion,
    dismissedAtMs: nowMs,
  };
  memoryDismissalStore.set(device, record);

  const key = `${DISMISSAL_STORAGE_PREFIX}${device}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(record));
    }
  } catch {
    // Ignore storage write errors gracefully
  }
}

export function clearPopupDismissal(device: PopupDeviceType): void {
  memoryDismissalStore.delete(device);
  const key = `${DISMISSAL_STORAGE_PREFIX}${device}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

/**
 * Determines whether the active device popup is eligible to show right now.
 * - Must be enabled AND have a valid uploaded image URL.
 * - Mobile and Desktop close histories are strictly separate.
 * - Changing campaignVersion immediately resets old close history.
 * - After closing, stays hidden strictly until frequency duration elapses.
 */
export function shouldShowPopupNow(
  config: PopupDeviceConfig,
  device: PopupDeviceType,
  nowMs = Date.now()
): boolean {
  if (!config.enabled) return false;
  if (!isSafePopupImageUrl(config.imageUrl)) return false;

  const dismissal = readPopupDismissal(device);
  if (!dismissal) return true;

  // New campaign or replaced banner resets prior dismissal state automatically
  if (dismissal.campaignVersion !== config.campaignVersion) {
    return true;
  }

  const cooldownMs = getFrequencyDurationMs(
    config.frequencyValue,
    config.frequencyUnit
  );
  const elapsedMs = nowMs - dismissal.dismissedAtMs;

  // Guard against clock skew (if system clock moved backward, wait normally)
  if (elapsedMs < 0) return false;

  return elapsedMs >= cooldownMs;
}
