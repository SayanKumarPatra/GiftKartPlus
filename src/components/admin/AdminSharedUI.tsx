import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import {
  isSupabaseConfigured,
  uploadImageToSupabaseStorage,
} from '../../lib/supabase';
import { useHistoryOverlay } from '../../hooks/useHistoryOverlay';

function dataUrlToWebpFile(dataUrl: string, originalName: string): File | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);/);
    const mime = mimeMatch?.[1] || 'image/webp';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('png') ? 'png' : 'webp';
    const baseName = originalName.replace(/\.[^.]+$/, '') || 'giftkart-image';
    return new File([bytes], `${baseName}.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

/**
 * Compresses any phone/desktop image into a crisp lightweight WebP image.
 * When Supabase Storage is connected, uploads the compressed image to the
 * CDN-backed `giftkart-media` bucket (returns a fast HTTPS URL) and falls back
 * seamlessly to the compressed WebP data URL if storage upload is unavailable.
 */
export async function readImageFileAsDataUrl(
  file: File,
  maxDimension = 860,
  preserveTransparency = false,
  folder: 'products' | 'categories' | 'banners' | 'branding' = 'products'
): Promise<string> {
  const compressedDataUrl = await new Promise<string>((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, or WEBP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const { naturalWidth: w, naturalHeight: h } = img;
          const scale = Math.min(1, maxDimension / Math.max(w, h));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }

          if (preserveTransparency) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const webpUrl = canvas.toDataURL('image/webp', 0.78);
            if (webpUrl.startsWith('data:image/webp') && webpUrl.length < 150_000) {
              resolve(webpUrl);
              return;
            }
          }

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          let output = '';
          const qualities = [0.74, 0.6, 0.46, 0.34];
          for (const q of qualities) {
            const candidate = canvas.toDataURL('image/webp', q);
            output = candidate.startsWith('data:image/webp')
              ? candidate
              : canvas.toDataURL('image/jpeg', q);
            if (output.length <= 120_000) {
              break;
            }
          }

          resolve(output || rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });

  if (isSupabaseConfigured()) {
    const compressedFile = dataUrlToWebpFile(compressedDataUrl, file.name);
    if (compressedFile) {
      try {
        const publicUrl = await uploadImageToSupabaseStorage(folder, compressedFile);
        if (publicUrl) {
          return publicUrl;
        }
      } catch {
        // Fallback seamlessly to compressed WebP data URL if storage policy blocks upload
      }
    }
  }

  return compressedDataUrl;
}

/**
 * Mobile-first bottom sheet / centered modal portaled to document.body so it
 * ALWAYS paints above AdminMobileBottomNav, tracks visualViewport (soft keyboard),
 * scrolls smoothly via min-h-0 flex-1, and pins the Save footer cleanly in view.
 */
export function AdminSheetModal({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number;
    offsetTop: number;
  } | null>(null);

  useHistoryOverlay(open, onClose, 'admin-sheet');

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const updateViewport = () => {
      const vv = window.visualViewport;
      setViewportMetrics({
        height: Math.round(vv ? vv.height : window.innerHeight),
        offsetTop: Math.round(vv ? vv.offsetTop : 0),
      });
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const sheetMaxHeight = viewportMetrics
    ? `${Math.max(260, Math.round(viewportMetrics.height * 0.92))}px`
    : '88dvh';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-x-0 top-0 z-[200] flex items-end justify-center bg-[#0F241D]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      style={
        viewportMetrics
          ? {
              top: `${viewportMetrics.offsetTop}px`,
              height: `${viewportMetrics.height}px`,
            }
          : { bottom: 0 }
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-[20px] border border-[#E1EAE5] bg-white shadow-2xl sm:rounded-2xl lg:max-w-[540px]"
        style={{ maxHeight: sheetMaxHeight }}
      >
        {/* Sticky Top Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EDF3F0] bg-white px-3.5 py-3 lg:px-5 lg:py-4">
          <div className="min-w-0">
            <h3 className="truncate text-[14.5px] font-extrabold text-[#172B25] lg:text-[16px]">
              {title}
            </h3>
            {subtitle && (
              <p className="truncate text-[11px] font-medium text-[#4A5C56] lg:text-[12px]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#4A5C56] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55] lg:h-9 lg:w-9"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3 lg:px-5 lg:py-4">
          {children}
        </div>

        {/* Always-Visible Pinned Bottom Footer */}
        {footer && (
          <div
            className="shrink-0 border-t border-[#EDF3F0] bg-white px-3.5 pt-2.5 shadow-[0_-8px_20px_-12px_rgba(7,91,67,0.12)] lg:px-5 lg:pt-3.5"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function AdminToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A55] ${
        checked ? 'bg-[#087A55]' : 'bg-[#CBD8D2]'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[22px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function AdminToast({
  message,
  tone = 'success',
  onClose,
}: {
  message: string | null;
  tone?: 'success' | 'error';
  onClose: () => void;
}) {
  if (!message || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="status"
      className={`fixed left-1/2 top-4 z-[220] flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
        tone === 'error'
          ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
          : 'border border-[#CBE9DA] bg-white text-[#172B25] ring-1 ring-[#087A55]/15'
      }`}
    >
      <span className="flex items-center gap-2">
        {tone === 'error' ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#BA1A1A]" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#087A55]" />
        )}
        <span>{message}</span>
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="rounded-lg p-1 text-[#4A5C56] hover:bg-black/5"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>,
    document.body
  );
}

export function AdminConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  useHistoryOverlay(
    open,
    () => {
      if (!loading) onCancel();
    },
    'admin-confirm'
  );

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
      className="fixed inset-0 z-[210] flex items-center justify-center bg-[#0F241D]/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-xl lg:max-w-[420px] lg:p-5">
        <h3
          id="admin-confirm-title"
          className="text-[14.5px] font-extrabold text-[#172B25] lg:text-[16px]"
        >
          {title}
        </h3>
        <p className="mt-1.5 text-[12px] leading-relaxed text-[#4A5C56]">
          {message}
        </p>
        {children && <div className="mt-2.5">{children}</div>}
        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="h-9 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-xs font-bold text-[#4A5C56] transition-colors hover:bg-[#F5F8F7] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`h-9 cursor-pointer rounded-xl px-3.5 text-xs font-bold text-white shadow-xs transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60 ${
              danger ? 'bg-[#BA1A1A] hover:bg-[#991B1B]' : 'bg-[#087A55] hover:bg-[#075B43]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBE0D6] bg-white px-4 py-6 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
        {icon}
      </div>
      <p className="mt-2 text-[13px] font-bold text-[#172B25]">{title}</p>
      {description && (
        <p className="mt-1 max-w-xs text-[11.5px] leading-relaxed text-[#4A5C56]">
          {description}
        </p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
