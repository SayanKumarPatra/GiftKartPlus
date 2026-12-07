import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  ''
).trim();

export const SUPABASE_MEDIA_BUCKET = 'giftkart-media';
export const SUPABASE_ANIMATION_BUCKET = 'giftkart-hero-animations';

let cachedClient: SupabaseClient | null = null;
let schemaMissingLogged = false;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

export function getSupabaseProjectUrl(): string {
  return supabaseUrl;
}

export function getSupabasePublishableKey(): string {
  return supabasePublishableKey;
}

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY) are not configured.'
    );
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'giftkart-supabase-auth',
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return cachedClient;
}

/**
 * Detects PostgREST / Postgres errors indicating the SQL migration has not yet been executed
 * in the target Supabase project's SQL Editor.
 */
export function isSupabaseSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '');
  const message = String((err as { message?: unknown }).message ?? '');
  return (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    code === '42883' ||
    message.includes('Could not find the table') ||
    message.includes('Could not find the function') ||
    message.includes('schema cache')
  );
}

export function reportSchemaNotInitializedOnce(context: string): void {
  if (schemaMissingLogged) return;
  schemaMissingLogged = true;
  console.warn(
    `[GiftKart Supabase] Schema not yet initialized (${context}). Run supabase/migrations/001_giftkart_complete_schema.sql in your Supabase SQL Editor.`
  );
}

export const AVATAR_ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  'svg',
  'svgz',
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
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB (matches giftkart-media bucket limit)
export const ADMIN_ASSET_MAX_BYTES = 10 * 1024 * 1024; // 10 MB max for catalog/banner assets

function validateRasterImageFile(
  file: File,
  maxBytes: number,
  noun: string
): string | null {
  const mime = (file.type || '').trim().toLowerCase();
  const ext = (file.name.split('.').pop() || '').trim().toLowerCase();

  if (
    BLOCKED_UPLOAD_EXTENSIONS.has(ext) ||
    mime.includes('svg') ||
    mime.includes('html') ||
    mime.includes('javascript')
  ) {
    return `SVG, HTML, and script files are not allowed. Please choose a valid JPG, PNG, WebP, or GIF ${noun}.`;
  }

  const validExt = ALLOWED_IMAGE_EXTENSIONS.has(ext);
  const validMime = AVATAR_ALLOWED_MIME_TYPES.has(mime);

  // Require BOTH an allowed raster MIME type and an allowed file extension
  if (!validMime || !validExt) {
    return `Please choose a valid JPG, PNG, WebP, or GIF ${noun}.`;
  }
  if (file.size <= 0) {
    return `The selected ${noun} file appears to be empty.`;
  }
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return `File must be ${mb} MB or smaller.`;
  }
  return null;
}

export function validateAvatarImageFile(file: File): string | null {
  return validateRasterImageFile(file, AVATAR_MAX_BYTES, 'image');
}

/**
 * Extracts a safe relative storage object path inside giftkart-media/avatars/<userId>/...
 * Returns null if the URL does not strictly belong to the given user's avatar folder.
 */
export function extractOwnedAvatarStoragePath(
  publicUrl: string | null | undefined,
  userId: string
): string | null {
  if (!publicUrl || !userId) return null;
  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx < 0) return null;
  const rawPath = decodeURIComponent(publicUrl.slice(idx + marker.length).split('?')[0] || '');
  const expectedPrefix = `avatars/${userId}/`;
  if (!rawPath.startsWith(expectedPrefix) || rawPath.includes('..')) {
    return null;
  }
  return rawPath;
}

/**
 * Best-effort removal of a customer's previous avatar in giftkart-media/avatars/<userId>/...
 * Strictly scoped to the authenticated user's own avatar folder; never throws to callers.
 */
export async function removeOldCustomerAvatar(
  previousUrl: string | null | undefined,
  userId: string
): Promise<void> {
  try {
    const ownedPath = extractOwnedAvatarStoragePath(previousUrl, userId);
    if (!ownedPath) return;
    const client = getSupabaseClient();
    await client.storage.from(SUPABASE_MEDIA_BUCKET).remove([ownedPath]);
  } catch {
    // Non-blocking cleanup (safe even if storage DELETE policy is not applied yet)
  }
}

export const REVIEW_PHOTO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB max per review photo

export function validateReviewImageFile(file: File): string | null {
  return validateRasterImageFile(file, REVIEW_PHOTO_MAX_BYTES, 'photo');
}

/**
 * Uploads an image File or Blob to Supabase Storage (giftkart-media bucket)
 * and returns its public HTTPS URL.
 */
export async function uploadImageToSupabaseStorage(
  folder: 'products' | 'categories' | 'banners' | 'branding' | 'avatars' | 'reviews',
  file: File,
  ownerScope?: string
): Promise<string> {
  if (folder === 'avatars') {
    const validationError = validateAvatarImageFile(file);
    if (validationError) {
      throw new Error(validationError);
    }
  } else if (folder === 'reviews') {
    const validationError = validateReviewImageFile(file);
    if (validationError) {
      throw new Error(validationError);
    }
  } else {
    const validationError = validateRasterImageFile(file, ADMIN_ASSET_MAX_BYTES, 'image');
    if (validationError) {
      throw new Error(validationError);
    }
  }

  const client = getSupabaseClient();
  const rawExt = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const safeExt = ALLOWED_IMAGE_EXTENSIONS.has(rawExt) ? rawExt : 'jpg';
  const safeOwnerScope = ownerScope ? ownerScope.replace(/[^a-zA-Z0-9_-]/g, '') : undefined;
  const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
  const path = safeOwnerScope
    ? `${folder}/${safeOwnerScope}/${uniqueName}`
    : `${folder}/${uniqueName}`;

  const { error } = await client.storage.from(SUPABASE_MEDIA_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    upsert: folder !== 'avatars' && folder !== 'reviews',
    contentType: AVATAR_ALLOWED_MIME_TYPES.has((file.type || '').toLowerCase())
      ? file.type.toLowerCase()
      : 'image/jpeg',
  });
  if (error) {
    throw new Error(error.message || 'Image upload to Supabase Storage failed.');
  }
  const { data } = client.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Uploads a customer's review photo to Supabase Storage under
 * giftkart-media/reviews/<authenticatedUserId>/... and returns its public HTTPS URL.
 */
export async function uploadReviewPhotoToSupabaseStorage(
  file: File
): Promise<string> {
  const validationError = validateReviewImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  const client = getSupabaseClient();
  const { data: sessionData } = await client.auth.getSession();
  let uid = sessionData.session?.user?.id ?? null;
  if (!uid) {
    const { data: userData } = await client.auth.getUser();
    uid = userData.user?.id ?? null;
  }
  if (!uid) {
    throw new Error('Please sign in to upload review photos.');
  }
  return uploadImageToSupabaseStorage('reviews', file, uid);
}

