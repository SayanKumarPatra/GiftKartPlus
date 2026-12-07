import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  SUPABASE_MEDIA_BUCKET,
} from '../../lib/supabase';

/**
 * TEMPORARY STEP 5 SINGLE-IMAGE TEST UTILITY
 * Strictly locked to `categories.id = 'cat-all-gifts'` ONLY.
 * Uses existing authenticated Admin session & existing RLS policies.
 * Does NOT touch any other record, does NOT delete any Storage object,
 * and will be removed cleanly once STEP 5 single-image testing is confirmed.
 */
const TARGET_CATEGORY_ID = 'cat-all-gifts' as const;
const TARGET_FOLDER = 'categories/migrated' as const;
const BACKUP_STORAGE_KEY = 'giftkart_temp_step5_cat_all_gifts_backup_v1';

interface CategoryDbRow {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  image_url: string | null;
  sort_order?: number;
  is_active?: boolean;
  updated_at?: string;
}

interface BackupSnapshot {
  createdAt: string;
  recordId: typeof TARGET_CATEGORY_ID;
  originalRow: CategoryDbRow;
  originalImageUrl: string;
  originalBase64Bytes: number;
  decodedBinaryBytes: number;
  mime: string;
  dimensions: string;
  hasAlpha: boolean;
  sha256: string;
  sha12: string;
  downloaded: boolean;
}

interface UploadVerification {
  storagePath: string;
  publicUrl: string;
  alreadyExisted: boolean;
  httpStatus: number;
  contentType: string;
  fetchedBytes: number;
  expectedBytes: number;
  renderedWidth: number;
  renderedHeight: number;
  verifiedAt: string;
}

function parseBase64Webp(dataUrl: string): {
  mime: string;
  bytes: Uint8Array;
  isValidWebp: boolean;
  dimensions: string;
  hasAlpha: boolean;
} {
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    throw new Error('Current cat-all-gifts image_url is not a Base64 data URL.');
  }
  const mime = match[1].toLowerCase();
  const binaryStr = window.atob(match[2]);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const riff =
    bytes.length >= 12 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF';
  const webp =
    bytes.length >= 12 &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP';
  const isValidWebp = riff && webp;

  let dimensions = 'unknown';
  let hasAlpha = false;
  if (isValidWebp && bytes.length >= 30) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === 'VP8X') {
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      hasAlpha = Boolean(bytes[20] & 0x10);
      dimensions = `${w}x${h}`;
    } else if (chunk === 'VP8 ') {
      const w = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      const h = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
      dimensions = `${w}x${h}`;
    }
  }

  return { mime, bytes, isValidWebp, dimensions, hasAlpha };
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function verifyBrowserImageRender(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      } else {
        reject(new Error('Image loaded with 0 dimensions.'));
      }
    };
    img.onerror = () => reject(new Error('Browser failed to render uploaded WebP URL.'));
    img.src = `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`;
  });
}

export function TempStep5CategoryMigrationTest() {
  const [liveRow, setLiveRow] = useState<CategoryDbRow | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [backup, setBackup] = useState<BackupSnapshot | null>(() => {
    try {
      const raw = window.localStorage.getItem(BACKUP_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as BackupSnapshot) : null;
    } catch {
      return null;
    }
  });
  const [verification, setVerification] = useState<UploadVerification | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [rollbackVerified, setRollbackVerified] = useState<string | null>(null);
  const [dbUpdatedAt, setDbUpdatedAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const appendLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 14));
  }, []);

  const fetchLiveRecord = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoadingLive(true);
    setErrorMsg(null);
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('categories')
        .select('id, slug, name, description, image_url, sort_order, is_active, updated_at')
        .eq('id', TARGET_CATEGORY_ID)
        .single();
      if (error) throw error;
      setLiveRow(data as CategoryDbRow);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load cat-all-gifts.');
    } finally {
      setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    void fetchLiveRecord();
  }, [fetchLiveRecord]);

  const currentUrl = liveRow?.image_url ?? '';
  const isCurrentlyBase64 = currentUrl.startsWith('data:image/');
  const currentPayloadBytes = new TextEncoder().encode(currentUrl).length;

  async function handleCreateBackup(downloadNow: boolean) {
    setBusyStep('backup');
    setErrorMsg(null);
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('categories')
        .select('id, slug, name, description, image_url, sort_order, is_active, updated_at')
        .eq('id', TARGET_CATEGORY_ID)
        .single();
      if (error || !data) throw error ?? new Error('cat-all-gifts record not found.');
      const row = data as CategoryDbRow;
      setLiveRow(row);

      if (!row.image_url?.startsWith('data:image/')) {
        if (backup?.originalImageUrl?.startsWith('data:image/')) {
          if (downloadNow) {
            downloadBackupFiles(backup);
          }
          appendLog('Record already migrated; using preserved original Base64 backup.');
          return;
        }
        throw new Error('cat-all-gifts is not currently Base64 and no local backup exists.');
      }

      const parsed = parseBase64Webp(row.image_url);
      if (!parsed.isValidWebp) {
        throw new Error('Decoded bytes failed RIFF/WEBP header validation.');
      }
      const sha256 = await computeSha256Hex(parsed.bytes);
      const snapshot: BackupSnapshot = {
        createdAt: new Date().toISOString(),
        recordId: TARGET_CATEGORY_ID,
        originalRow: row,
        originalImageUrl: row.image_url,
        originalBase64Bytes: new TextEncoder().encode(row.image_url).length,
        decodedBinaryBytes: parsed.bytes.byteLength,
        mime: parsed.mime,
        dimensions: parsed.dimensions,
        hasAlpha: parsed.hasAlpha,
        sha256,
        sha12: sha256.slice(0, 12),
        downloaded: downloadNow,
      };
      window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(snapshot));
      setBackup(snapshot);

      if (downloadNow) {
        downloadBackupFiles(snapshot);
      }
      appendLog(
        `Backup created & validated: ${snapshot.mime} ${snapshot.dimensions} (Base64 ${(snapshot.originalBase64Bytes / 1024).toFixed(2)} KB → Binary ${(snapshot.decodedBinaryBytes / 1024).toFixed(2)} KB, sha=${snapshot.sha12}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup creation failed.');
    } finally {
      setBusyStep(null);
    }
  }

  function downloadBackupFiles(snap: BackupSnapshot) {
    triggerFileDownload(
      'cat-all-gifts-backup.json',
      JSON.stringify(snap, null, 2),
      'application/json'
    );
    const escapedSql = snap.originalImageUrl.replace(/'/g, "''");
    const sql = `-- STEP 5 Single-Image Test Rollback SQL (categories.cat-all-gifts)\n-- Created: ${snap.createdAt}\nUPDATE public.categories\nSET image_url = '${escapedSql}'\nWHERE id = 'cat-all-gifts';\n`;
    window.setTimeout(() => {
      triggerFileDownload('cat-all-gifts-rollback.sql', sql, 'text/sql');
    }, 250);
    const updated = { ...snap, downloaded: true };
    window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(updated));
    setBackup(updated);
    appendLog('Downloaded cat-all-gifts-backup.json and cat-all-gifts-rollback.sql.');
  }

  async function handleDecodeUploadAndVerify() {
    if (!backup) {
      setErrorMsg('Create & download the Pre-Migration Backup first (Step 1).');
      return;
    }
    setBusyStep('upload');
    setErrorMsg(null);
    try {
      const client = getSupabaseClient();
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData.session) {
        throw new Error('Admin Supabase Auth session is required (existing RLS enforced).');
      }

      const parsed = parseBase64Webp(backup.originalImageUrl);
      if (!parsed.isValidWebp) {
        throw new Error('Binary WebP validation failed (invalid RIFF/WEBP header).');
      }

      const fileName = `${TARGET_CATEGORY_ID}-${backup.sha12}.webp`;
      const storagePath = `${TARGET_FOLDER}/${fileName}`;

      // Check existing object first to prevent duplicate uploads & never overwrite
      const { data: existingList, error: listError } = await client.storage
        .from(SUPABASE_MEDIA_BUCKET)
        .list(TARGET_FOLDER, { search: fileName, limit: 10 });
      if (listError) {
        throw new Error(`Storage list check failed: ${listError.message}`);
      }
      const alreadyExisted = Boolean(existingList?.some((item) => item.name === fileName));

      if (!alreadyExisted) {
        const webpBlob = new Blob([parsed.bytes as BlobPart], { type: 'image/webp' });
        const { error: uploadError } = await client.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .upload(storagePath, webpBlob, {
            upsert: false,
            contentType: 'image/webp',
            cacheControl: '31536000',
          });
        if (uploadError) {
          throw new Error(`Storage upload blocked/failed: ${uploadError.message}`);
        }
        appendLog(`Uploaded new WebP (upsert: false) to ${SUPABASE_MEDIA_BUCKET}/${storagePath}.`);
      } else {
        appendLog(
          `Existing object detected at ${SUPABASE_MEDIA_BUCKET}/${storagePath} — skipped duplicate upload (no overwrite).`
        );
      }

      const { data: urlData } = client.storage
        .from(SUPABASE_MEDIA_BUCKET)
        .getPublicUrl(storagePath);
      const publicUrl = urlData.publicUrl;

      // Verify HTTP 200, MIME image/webp, exact file size, and browser rendering
      const res = await fetch(`${publicUrl}?verify=${Date.now()}`, { cache: 'no-store' });
      const contentType = res.headers.get('content-type') || '';
      const fetchedBlob = await res.blob();
      if (res.status !== 200) {
        throw new Error(`Public URL verification failed: HTTP ${res.status}`);
      }
      if (!contentType.toLowerCase().includes('image/webp')) {
        throw new Error(`Unexpected Content-Type: "${contentType}" (expected image/webp)`);
      }
      if (fetchedBlob.size !== parsed.bytes.byteLength) {
        throw new Error(
          `Size mismatch: uploaded ${parsed.bytes.byteLength} bytes, fetched ${fetchedBlob.size} bytes.`
        );
      }
      const rendered = await verifyBrowserImageRender(publicUrl);

      const result: UploadVerification = {
        storagePath,
        publicUrl,
        alreadyExisted,
        httpStatus: res.status,
        contentType,
        fetchedBytes: fetchedBlob.size,
        expectedBytes: parsed.bytes.byteLength,
        renderedWidth: rendered.width,
        renderedHeight: rendered.height,
        verifiedAt: new Date().toISOString(),
      };
      setVerification(result);
      appendLog(
        `Verified Public URL: HTTP ${result.httpStatus}, ${result.contentType}, ${result.fetchedBytes} bytes, rendered ${result.renderedWidth}x${result.renderedHeight}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload/verification failed.');
    } finally {
      setBusyStep(null);
    }
  }

  async function handleUpdateDbRecord() {
    if (!backup || !verification || verification.httpStatus !== 200) {
      setErrorMsg('Complete Step 1 (Backup) and Step 2 (Upload & Verify) first.');
      return;
    }
    setBusyStep('update');
    setErrorMsg(null);
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('categories')
        .update({ image_url: verification.publicUrl })
        .eq('id', TARGET_CATEGORY_ID)
        .select('id, slug, name, description, image_url, sort_order, is_active, updated_at')
        .single();
      if (error) throw error;

      const updatedRow = data as CategoryDbRow;
      setLiveRow(updatedRow);
      setDbUpdatedAt(new Date().toISOString());
      setRollbackVerified(null);
      const afterBytes = new TextEncoder().encode(updatedRow.image_url || '').length;
      appendLog(
        `Updated ONLY categories.cat-all-gifts: payload ${(backup.originalBase64Bytes / 1024).toFixed(2)} KB → ${afterBytes} bytes.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Database update failed.');
    } finally {
      setBusyStep(null);
    }
  }

  async function handleRollbackTest() {
    if (!backup?.originalImageUrl) {
      setErrorMsg('No original Base64 backup available for Rollback.');
      return;
    }
    setBusyStep('rollback');
    setErrorMsg(null);
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('categories')
        .update({ image_url: backup.originalImageUrl })
        .eq('id', TARGET_CATEGORY_ID)
        .select('id, slug, name, description, image_url, sort_order, is_active, updated_at')
        .single();
      if (error) throw error;

      const restoredRow = data as CategoryDbRow;
      setLiveRow(restoredRow);
      const restoredUrl = restoredRow.image_url || '';
      const exactMatch = restoredUrl === backup.originalImageUrl;
      if (!exactMatch) {
        throw new Error('Rollback verification failed: restored value does not match backup.');
      }
      const msg = `PASS — Exact original Base64 (${(backup.originalBase64Bytes / 1024).toFixed(2)} KB, sha=${backup.sha12}) restored to categories.cat-all-gifts.`;
      setRollbackVerified(msg);
      appendLog(`Rollback Test ${msg}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rollback test failed.');
    } finally {
      setBusyStep(null);
    }
  }

  if (!isSupabaseConfigured()) return null;

  return (
    <section
      aria-label="Temporary STEP 5 Single-Image Migration Test"
      className="rounded-2xl border border-[#C7E6D9] bg-[#F5FBF8] p-3.5 shadow-xs sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCEEE6] pb-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#087A55]">
            <ShieldCheck className="h-4 w-4" />
            <span>Temporary STEP 5 Test — Only `categories.cat-all-gifts`</span>
          </div>
          <p className="mt-0.5 text-[12px] text-[#355249]">
            Uses existing Admin Auth &amp; RLS (`giftkart-media/{TARGET_FOLDER}/`, `upsert: false`). Other 17 images &amp; Storage files remain untouched.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchLiveRecord()}
          disabled={loadingLive || busyStep !== null}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#C7E6D9] bg-white px-2.5 text-[11.5px] font-bold text-[#172B25] hover:bg-[#EDF7F2] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
          <span>Refresh Live DB</span>
        </button>
      </div>

      {/* Live DB Status Row */}
      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-[#DCEEE6] bg-white p-2.5">
          <p className="text-[10.5px] font-bold uppercase text-[#5C726B]">Live Record Status</p>
          <p className="mt-0.5 text-[12.5px] font-extrabold text-[#172B25]">
            {liveRow ? `${liveRow.name} (${liveRow.id})` : 'Loading…'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-[#087A55]">
            {isCurrentlyBase64
              ? `Base64 (${(currentPayloadBytes / 1024).toFixed(2)} KB)`
              : currentUrl
                ? `Storage URL (${currentPayloadBytes} bytes)`
                : 'Empty'}
          </p>
        </div>

        <div className="rounded-xl border border-[#DCEEE6] bg-white p-2.5">
          <p className="text-[10.5px] font-bold uppercase text-[#5C726B]">Backup Status</p>
          <p className="mt-0.5 text-[12.5px] font-extrabold text-[#172B25]">
            {backup ? `Ready (${backup.dimensions}, ${(backup.originalBase64Bytes / 1024).toFixed(2)} KB)` : 'Not created yet'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5C726B]">
            {backup ? (backup.downloaded ? 'JSON + SQL Downloaded' : 'Saved locally — Download recommended') : 'Required before upload'}
          </p>
        </div>

        <div className="rounded-xl border border-[#DCEEE6] bg-white p-2.5">
          <p className="text-[10.5px] font-bold uppercase text-[#5C726B]">Storage Upload &amp; Verify</p>
          <p className="mt-0.5 text-[12.5px] font-extrabold text-[#172B25]">
            {verification
              ? `HTTP ${verification.httpStatus} · ${verification.contentType}`
              : 'Pending Step 2'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5C726B]">
            {verification
              ? `${(verification.fetchedBytes / 1024).toFixed(2)} KB · Rendered ${verification.renderedWidth}×${verification.renderedHeight}`
              : 'upsert: false · Zero overwrite'}
          </p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleCreateBackup(true)}
          disabled={busyStep !== null}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#172B25] px-3 text-[12px] font-bold text-white hover:bg-[#233E36] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{busyStep === 'backup' ? 'Backing up…' : '1. Backup & Download JSON/SQL'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleDecodeUploadAndVerify()}
          disabled={!backup || busyStep !== null}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#087A55] px-3 text-[12px] font-bold text-white hover:bg-[#066244] disabled:opacity-50"
        >
          <UploadCloud className="h-3.5 w-3.5" />
          <span>{busyStep === 'upload' ? 'Uploading & Verifying…' : '2. Decode, Upload & Verify URL'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleUpdateDbRecord()}
          disabled={!verification || verification.httpStatus !== 200 || busyStep !== null}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#6A11CB] px-3 text-[12px] font-bold text-white hover:bg-[#550CA3] disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>{busyStep === 'update' ? 'Updating DB…' : '3. Update cat-all-gifts DB'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleRollbackTest()}
          disabled={!backup || busyStep !== null}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#D97706] bg-white px-3 text-[12px] font-bold text-[#B45309] hover:bg-[#FFFBEB] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{busyStep === 'rollback' ? 'Rolling Back…' : '4. Test Rollback (Restore Base64)'}</span>
        </button>
      </div>

      {/* Verification Preview & URL */}
      {verification && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#C7E6D9] bg-white p-2.5">
          <img
            src={verification.publicUrl}
            alt="Verified migrated WebP preview"
            className="h-14 w-14 shrink-0 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] object-contain p-1"
          />
          <div className="min-w-0 flex-1 text-[11.5px]">
            <p className="font-extrabold text-[#087A55]">
              Verified Public URL ({verification.alreadyExisted ? 'Existing Reused' : 'Newly Uploaded'})
            </p>
            <a
              href={verification.publicUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-[#355249] underline"
            >
              <span className="truncate">{verification.publicUrl}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
            <div className="mt-1 flex flex-wrap gap-3 text-[11px] font-semibold text-[#4A5C56]">
              {backup && (
                <span>
                  DB Payload: {(backup.originalBase64Bytes / 1024).toFixed(2)} KB →{' '}
                  {new TextEncoder().encode(verification.publicUrl).length} bytes
                </span>
              )}
              {dbUpdatedAt && <span className="text-[#6A11CB]">DB Updated ✓</span>}
              <a href="/" className="font-bold text-[#087A55] underline">
                Open Customer Storefront →
              </a>
            </div>
          </div>
        </div>
      )}

      {rollbackVerified && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11.5px] font-bold text-[#065F46]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Rollback Test: {rollbackVerified}</span>
        </div>
      )}

      {errorMsg && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] font-bold text-[#B91C1C]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {logs.length > 0 && (
        <div className="mt-2.5 rounded-xl border border-[#DCEEE6] bg-white/80 p-2 font-mono text-[10.5px] text-[#355249]">
          {logs.map((line, i) => (
            <div key={i} className="truncate">
              {line}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
