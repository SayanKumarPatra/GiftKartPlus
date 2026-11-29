import type {
  IMobileAnimationService,
  MobileAnimationListResult,
  MobileAnimationUploadProgress,
} from '../interfaces';
import type {
  MobileAnimationBanner,
  MobileAnimationFormat,
  MobileAnimationStatus,
} from '../../types';
import type { ValidatedAnimationFile } from '../../utils/animationValidation';
import {
  SUPABASE_ANIMATION_BUCKET,
  getSupabaseClient,
  getSupabaseProjectUrl,
  getSupabasePublishableKey,
  isSupabaseSchemaMissingError,
} from '../../lib/supabase';
import { storeEvents } from '../../storage/storeEvents';

export const ANIMATION_MIGRATION_HINT =
  'Dynamic Animation Banner database migration is not installed yet. Run supabase/migrations/003_mobile_animation_banners.sql in your Supabase SQL Editor.';

function mapAnimationRow(row: Record<string, unknown>): MobileAnimationBanner {
  return {
    id: String(row.id ?? ''),
    fileName: String(row.file_name ?? 'animation'),
    storageBucket: String(row.storage_bucket ?? SUPABASE_ANIMATION_BUCKET),
    storagePath: String(row.storage_path ?? ''),
    publicUrl: String(row.public_url ?? ''),
    fileFormat: String(row.file_format ?? 'mp4') as MobileAnimationFormat,
    mimeType: String(row.mime_type ?? 'video/mp4'),
    fileSizeBytes: Number(row.file_size_bytes ?? 0),
    durationSeconds:
      row.duration_seconds !== null && row.duration_seconds !== undefined
        ? Number(row.duration_seconds)
        : null,
    width: row.width !== null && row.width !== undefined ? Number(row.width) : null,
    height: row.height !== null && row.height !== undefined ? Number(row.height) : null,
    videoCodec:
      typeof row.video_codec === 'string' && row.video_codec ? row.video_codec : null,
    posterUrl:
      typeof row.poster_url === 'string' && row.poster_url ? row.poster_url : null,
    posterStoragePath:
      typeof row.poster_storage_path === 'string' && row.poster_storage_path
        ? row.poster_storage_path
        : null,
    status: String(row.status ?? 'DRAFT') as MobileAnimationStatus,
    uploadedBy:
      typeof row.uploaded_by === 'string' && row.uploaded_by ? row.uploaded_by : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
    publishedAt:
      typeof row.published_at === 'string' && row.published_at ? row.published_at : null,
  };
}

function createAnimationId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `anim-${Date.now()}-${rand}`;
}

function isBucketMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('bucket not found') ||
    lower.includes('the resource was not found') ||
    lower.includes('no such bucket')
  );
}

/**
 * Uploads binary media to Supabase Storage with live progress updates using
 * ONLY the authenticated Admin's session JWT + publishable key (never service role key).
 */
async function uploadToStorageWithProgress(params: {
  bucket: string;
  path: string;
  file: Blob;
  contentType: string;
  accessToken: string;
  onPercent?: (percent: number) => void;
}): Promise<void> {
  const { bucket, path, file, contentType, accessToken, onPercent } = params;
  const baseUrl = getSupabaseProjectUrl().replace(/\/+$/, '');
  const publishableKey = getSupabasePublishableKey();
  const encodedPath = path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const endpoint = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('apikey', publishableKey);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', 'max-age=31536000');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onPercent?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onPercent?.(100);
        resolve();
        return;
      }
      let message = `Storage upload failed (HTTP ${xhr.status}).`;
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          message?: string;
          error?: string;
        };
        if (parsed.message || parsed.error) {
          message = String(parsed.message || parsed.error);
        }
      } catch {
        // Use HTTP status fallback message
      }
      if (isBucketMissingError(message)) {
        reject(new Error(ANIMATION_MIGRATION_HINT));
        return;
      }
      if (xhr.status === 401 || xhr.status === 403) {
        reject(
          new Error(
            'Unauthorized: Please sign in as the GiftKart store administrator to upload animations.'
          )
        );
        return;
      }
      if (xhr.status === 413) {
        reject(
          new Error(
            'Uploaded file exceeds the Supabase Storage bucket file size limit.'
          )
        );
        return;
      }
      reject(new Error(message));
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading animation to Supabase Storage. Existing animation remains active.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Animation upload was cancelled.'));
    };

    xhr.send(file);
  });
}

export class SupabaseMobileAnimationService implements IMobileAnimationService {
  private async requireAdminSession(): Promise<{
    accessToken: string;
    email: string;
  }> {
    const client = getSupabaseClient();
    const { data, error } = await client.auth.getSession();
    const session = data.session;
    if (error || !session?.access_token || !session.user) {
      throw new Error(
        'Admin sign-in is required before uploading or modifying animations.'
      );
    }

    const { data: isAdmin, error: adminErr } = await client.rpc('is_giftkart_admin');
    if (adminErr || isAdmin !== true) {
      throw new Error(
        'Unauthorized: Only the active GiftKart administrator can manage mobile animations.'
      );
    }

    return {
      accessToken: session.access_token,
      email: (session.user.email ?? '').toLowerCase(),
    };
  }

  async getPublishedAnimation(): Promise<MobileAnimationBanner | null> {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('mobile_animation_banners')
      .select('*')
      .eq('status', 'PUBLISHED')
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return null;
      }
      throw new Error(error.message || 'Failed to load published mobile animation.');
    }

    return data ? mapAnimationRow(data as Record<string, unknown>) : null;
  }

  async listAllAnimations(): Promise<MobileAnimationListResult> {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('mobile_animation_banners')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return { items: [], migrationRequired: true };
      }
      throw new Error(error.message || 'Failed to load animation history.');
    }

    return {
      items: ((data ?? []) as Record<string, unknown>[]).map(mapAnimationRow),
      migrationRequired: false,
    };
  }

  /**
   * Safe Publish & Replace Workflow:
   * 1. Verifies Admin Auth JWT + is_giftkart_admin()
   * 2. Uploads optional extracted poster image + main media file to Supabase Storage with live progress
   * 3. Inserts DRAFT metadata row in mobile_animation_banners (old animation stays LIVE!)
   * 4. Calls atomic publish_mobile_animation_banner() RPC which preserves old active animation as BACKUP
   * 5. If ANY step fails, cleans up only the newly uploaded draft artifacts so the previous live animation is NEVER harmed
   */
  async uploadAndPublishAnimation(
    validated: ValidatedAnimationFile,
    onProgress?: (progress: MobileAnimationUploadProgress) => void
  ): Promise<MobileAnimationBanner> {
    onProgress?.({
      phase: 'VALIDATING',
      percent: 5,
      label: 'Verifying admin permission & file integrity...',
    });

    const { accessToken, email } = await this.requireAdminSession();
    const client = getSupabaseClient();
    const animationId = createAnimationId();
    const mediaStoragePath = `animations/${animationId}.${validated.fileFormat}`;
    let posterStoragePath: string | null = null;
    let posterPublicUrl: string | null = null;
    let mediaUploaded = false;
    let draftInserted = false;

    try {
      // Optional poster upload for instant video first-paint & reduced-motion fallback
      if (validated.posterBlob && validated.posterBlob.size > 0) {
        onProgress?.({
          phase: 'UPLOADING_POSTER',
          percent: 12,
          label: 'Uploading static poster fallback frame...',
        });
        const candidatePosterPath = `posters/${animationId}.webp`;
        try {
          await uploadToStorageWithProgress({
            bucket: SUPABASE_ANIMATION_BUCKET,
            path: candidatePosterPath,
            file: validated.posterBlob,
            contentType: 'image/webp',
            accessToken,
          });
          posterStoragePath = candidatePosterPath;
          posterPublicUrl = client.storage
            .from(SUPABASE_ANIMATION_BUCKET)
            .getPublicUrl(candidatePosterPath).data.publicUrl;
        } catch (posterErr) {
          if (
            posterErr instanceof Error &&
            posterErr.message === ANIMATION_MIGRATION_HINT
          ) {
            throw posterErr;
          }
          // Non-fatal: built-in purple static fallback still protects load & reduced-motion
          posterStoragePath = null;
          posterPublicUrl = null;
        }
      }

      // Upload main animation media with real progress tracking (15% -> 82%)
      onProgress?.({
        phase: 'UPLOADING_MEDIA',
        percent: 15,
        label: `Uploading ${validated.fileFormat.toUpperCase()} to Supabase Storage...`,
      });

      await uploadToStorageWithProgress({
        bucket: SUPABASE_ANIMATION_BUCKET,
        path: mediaStoragePath,
        file: validated.file,
        contentType: validated.mimeType,
        accessToken,
        onPercent: (pct) => {
          const mapped = Math.round(15 + pct * 0.67);
          onProgress?.({
            phase: 'UPLOADING_MEDIA',
            percent: mapped,
            label: `Uploading ${validated.fileFormat.toUpperCase()} (${pct}%)...`,
          });
        },
      });
      mediaUploaded = true;

      const publicUrl = client.storage
        .from(SUPABASE_ANIMATION_BUCKET)
        .getPublicUrl(mediaStoragePath).data.publicUrl;

      // Save DRAFT metadata row (existing PUBLISHED animation stays untouched!)
      onProgress?.({
        phase: 'SAVING_METADATA',
        percent: 86,
        label: 'Saving validated animation metadata...',
      });

      const { error: insertErr } = await client
        .from('mobile_animation_banners')
        .insert({
          id: animationId,
          file_name: validated.fileName,
          storage_bucket: SUPABASE_ANIMATION_BUCKET,
          storage_path: mediaStoragePath,
          public_url: publicUrl,
          file_format: validated.fileFormat,
          mime_type: validated.mimeType,
          file_size_bytes: validated.fileSizeBytes,
          duration_seconds: validated.durationSeconds,
          width: validated.width,
          height: validated.height,
          video_codec: validated.videoCodec,
          poster_url: posterPublicUrl,
          poster_storage_path: posterStoragePath,
          status: 'DRAFT',
          uploaded_by: email,
        });

      if (insertErr) {
        if (isSupabaseSchemaMissingError(insertErr)) {
          throw new Error(ANIMATION_MIGRATION_HINT);
        }
        throw new Error(insertErr.message || 'Failed to save animation metadata.');
      }
      draftInserted = true;

      // Atomic publish RPC (demotes previous PUBLISHED to BACKUP, activates new one)
      onProgress?.({
        phase: 'PUBLISHING',
        percent: 94,
        label: 'Publishing live & archiving previous backup...',
      });

      const { data: publishedRow, error: pubErr } = await client.rpc(
        'publish_mobile_animation_banner',
        { p_animation_id: animationId }
      );

      if (pubErr) {
        if (isSupabaseSchemaMissingError(pubErr)) {
          throw new Error(ANIMATION_MIGRATION_HINT);
        }
        throw new Error(
          pubErr.message ||
            'Failed to publish new animation. Previous animation remains active.'
        );
      }

      onProgress?.({
        phase: 'PUBLISHING',
        percent: 100,
        label: 'Published live to GiftKart Mobile Homepage!',
      });

      storeEvents.emit('settings');
      return mapAnimationRow((publishedRow ?? {}) as Record<string, unknown>);
    } catch (err) {
      // Safe rollback cleanup of ONLY the failed draft upload (NEVER touches active banner)
      try {
        if (draftInserted) {
          await client
            .from('mobile_animation_banners')
            .delete()
            .eq('id', animationId)
            .eq('status', 'DRAFT');
        }
        const pathsToCleanup: string[] = [];
        if (mediaUploaded) pathsToCleanup.push(mediaStoragePath);
        if (posterStoragePath) pathsToCleanup.push(posterStoragePath);
        if (pathsToCleanup.length > 0) {
          await client.storage.from(SUPABASE_ANIMATION_BUCKET).remove(pathsToCleanup);
        }
      } catch {
        // Best-effort cleanup
      }
      throw err;
    }
  }

  async publishExistingAnimation(animationId: string): Promise<MobileAnimationBanner> {
    await this.requireAdminSession();
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('publish_mobile_animation_banner', {
      p_animation_id: animationId,
    });
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(ANIMATION_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to publish animation.');
    }
    storeEvents.emit('settings');
    return mapAnimationRow((data ?? {}) as Record<string, unknown>);
  }

  async rollbackToBackup(backupId?: string): Promise<MobileAnimationBanner> {
    await this.requireAdminSession();
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('rollback_mobile_animation_banner', {
      p_backup_id: backupId ?? null,
    });
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(ANIMATION_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to rollback to backup animation.');
    }
    storeEvents.emit('settings');
    return mapAnimationRow((data ?? {}) as Record<string, unknown>);
  }

  async disableAnimation(animationId: string): Promise<MobileAnimationBanner> {
    await this.requireAdminSession();
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('disable_mobile_animation_banner', {
      p_animation_id: animationId,
    });
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(ANIMATION_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to disable animation.');
    }
    storeEvents.emit('settings');
    return mapAnimationRow((data ?? {}) as Record<string, unknown>);
  }

  async removeAnimation(animationId: string): Promise<void> {
    await this.requireAdminSession();
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('remove_mobile_animation_banner', {
      p_animation_id: animationId,
    });
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(ANIMATION_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to remove animation.');
    }

    const removed = (data ?? {}) as {
      storageBucket?: string;
      storagePath?: string;
      posterStoragePath?: string | null;
    };
    const pathsToDelete = [
      removed.storagePath,
      removed.posterStoragePath ?? undefined,
    ].filter((p): p is string => Boolean(p && !p.includes('..')));

    if (pathsToDelete.length > 0) {
      try {
        await client.storage
          .from(removed.storageBucket || SUPABASE_ANIMATION_BUCKET)
          .remove(pathsToDelete);
      } catch {
        // DB row already removed atomically; ignore non-blocking storage GC error
      }
    }

    storeEvents.emit('settings');
  }
}
