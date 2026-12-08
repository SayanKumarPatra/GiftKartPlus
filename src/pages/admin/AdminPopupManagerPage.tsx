import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Eye,
  Monitor,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStoreSettings } from '../../hooks/useStoreData';
import type {
  PopupDeviceConfig,
  PopupDeviceType,
  PopupFrequencyUnit,
} from '../../types';
import {
  evaluatePopupDimensionWarning,
  formatFrequencyLabel,
  isSafePopupImageUrl,
  POPUP_MAX_DELAY_SECONDS,
  POPUP_MAX_FREQUENCY_VALUE,
  POPUP_RECOMMENDATIONS,
  resolvePopupOffersConfig,
  safelyDeleteUnusedPopupImage,
  savePopupDeviceConfig,
  uploadPopupBannerImage,
} from '../../services/popupOfferService';
import { services } from '../../services/registry';
import {
  AdminConfirmDialog,
  AdminToast,
  AdminToggleSwitch,
} from '../../components/admin/AdminSharedUI';
import { AdminMarketingHubTabs } from '../../components/admin/AdminMarketingHubTabs';
import { OfferPopupModal } from '../../components/storefront/OfferPopupModal';

const DELAY_PRESETS = [1, 2, 5] as const;

interface PopupSectionProps {
  device: PopupDeviceType;
  savedConfig: PopupDeviceConfig;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function isSameDraft(a: PopupDeviceConfig, b: PopupDeviceConfig): boolean {
  return (
    a.enabled === b.enabled &&
    a.imageUrl === b.imageUrl &&
    a.delaySeconds === b.delaySeconds &&
    a.frequencyValue === b.frequencyValue &&
    a.frequencyUnit === b.frequencyUnit
  );
}

const PopupDeviceEditorSection: React.FC<PopupSectionProps> = ({
  device,
  savedConfig,
  onNotify,
}) => {
  const spec = POPUP_RECOMMENDATIONS[device];
  const isMobile = device === 'mobile';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<PopupDeviceConfig>(savedConfig);
  const [dimensionWarning, setDimensionWarning] = useState<string | undefined>(() =>
    savedConfig.imageWidth && savedConfig.imageHeight
      ? evaluatePopupDimensionWarning(device, savedConfig.imageWidth, savedConfig.imageHeight)
      : undefined
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Sync local draft when server settings refresh (only if user has no unsaved edits for this section)
  const prevSavedSignatureRef = useRef<string>('');
  const savedSignature = `${savedConfig.enabled}|${savedConfig.imageUrl}|${savedConfig.delaySeconds}|${savedConfig.frequencyValue}|${savedConfig.frequencyUnit}|${savedConfig.updatedAt ?? ''}`;

  useEffect(() => {
    if (prevSavedSignatureRef.current === savedSignature) return;
    prevSavedSignatureRef.current = savedSignature;
    setDraft(savedConfig);
    setDimensionWarning(
      savedConfig.imageWidth && savedConfig.imageHeight
        ? evaluatePopupDimensionWarning(device, savedConfig.imageWidth, savedConfig.imageHeight)
        : undefined
    );
  }, [savedSignature, savedConfig, device]);

  const hasImage = isSafePopupImageUrl(draft.imageUrl);
  const hasUnsavedChanges = useMemo(
    () => !isSameDraft(draft, savedConfig),
    [draft, savedConfig]
  );

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploading(true);

    // Track any unsaved staging upload that gets replaced before clicking Save
    const priorUnsavedUrl =
      draft.imageUrl && draft.imageUrl !== savedConfig.imageUrl ? draft.imageUrl : undefined;
    const priorUnsavedPath =
      draft.storagePath && draft.storagePath !== savedConfig.storagePath
        ? draft.storagePath
        : undefined;

    try {
      const uploaded = await uploadPopupBannerImage(device, file);

      setDraft((prev) => ({
        ...prev,
        imageUrl: uploaded.publicUrl,
        storagePath: uploaded.storagePath,
        imageWidth: uploaded.width > 0 ? uploaded.width : undefined,
        imageHeight: uploaded.height > 0 ? uploaded.height : undefined,
      }));
      setDimensionWarning(uploaded.warning);

      // Clean up superseded unsaved staging file (never touches saved live image!)
      if (priorUnsavedUrl && priorUnsavedUrl !== uploaded.publicUrl) {
        try {
          const latest = await services.settings.getSettings();
          void safelyDeleteUnusedPopupImage(priorUnsavedUrl, priorUnsavedPath, latest, device);
        } catch {
          // Non-blocking cleanup
        }
      }

      onNotify(
        `${spec.label} image uploaded. Click Save Changes to publish.`,
        'success'
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to upload popup banner image.';
      setUploadError(message);
      onNotify(message, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveChanges() {
    setSaving(true);
    setUploadError(null);
    try {
      const nextPayload: PopupDeviceConfig = {
        ...draft,
        delaySeconds: Math.max(
          0,
          Math.min(POPUP_MAX_DELAY_SECONDS, Math.round(Number(draft.delaySeconds) || 0))
        ),
        frequencyValue: Math.max(
          1,
          Math.min(POPUP_MAX_FREQUENCY_VALUE, Math.round(Number(draft.frequencyValue) || 1))
        ),
      };

      const savedSettings = await savePopupDeviceConfig(device, nextPayload, {
        previousImageUrl: savedConfig.imageUrl,
        previousStoragePath: savedConfig.storagePath,
        activitySummary: `Saved ${spec.label} settings (${
          nextPayload.enabled ? 'Enabled' : 'Disabled'
        }, delay ${nextPayload.delaySeconds}s, repeat ${formatFrequencyLabel(
          nextPayload.frequencyValue,
          nextPayload.frequencyUnit
        )})`,
      });

      const resolved = resolvePopupOffersConfig(savedSettings.banner)[device];
      setDraft(resolved);
      onNotify(
        resolved.enabled && !isSafePopupImageUrl(resolved.imageUrl)
          ? `${spec.label} saved. Upload an image for it to appear on the Homepage.`
          : `${spec.label} settings saved successfully.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : `Failed to save ${spec.label} settings.`,
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteImage() {
    setDeleting(true);
    setUploadError(null);
    const targetUrl = draft.imageUrl;
    const targetPath = draft.storagePath;

    try {
      // If the image was only staged in draft and never saved, simply discard & clean it safely
      if (targetUrl && targetUrl !== savedConfig.imageUrl) {
        const latest = await services.settings.getSettings();
        void safelyDeleteUnusedPopupImage(targetUrl, targetPath, latest, device);
        setDraft((prev) => ({
          ...prev,
          imageUrl: '',
          storagePath: undefined,
          imageWidth: undefined,
          imageHeight: undefined,
          enabled: false,
        }));
        setDimensionWarning(undefined);
        setDeleteDialogOpen(false);
        onNotify(`${spec.label} image removed.`, 'success');
        return;
      }

      const clearedConfig: PopupDeviceConfig = {
        ...draft,
        imageUrl: '',
        storagePath: undefined,
        imageWidth: undefined,
        imageHeight: undefined,
        enabled: false,
      };

      const savedSettings = await savePopupDeviceConfig(device, clearedConfig, {
        previousImageUrl: savedConfig.imageUrl,
        previousStoragePath: savedConfig.storagePath,
        activitySummary: `Deleted ${spec.label} banner image`,
      });

      const resolved = resolvePopupOffersConfig(savedSettings.banner)[device];
      setDraft(resolved);
      setDimensionWarning(undefined);
      setDeleteDialogOpen(false);
      onNotify(`${spec.label} image deleted and popup disabled.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : `Unable to delete ${spec.label} image.`,
        'error'
      );
    } finally {
      setDeleting(false);
    }
  }

  const DeviceIcon = isMobile ? Smartphone : Monitor;

  return (
    <section
      aria-label={`${spec.label} Settings`}
      className="flex flex-col rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.16)] lg:p-5"
    >
      {/* Section Header + Independent Enable/Disable Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDF3F0] pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
            <DeviceIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-extrabold tracking-tight text-[#172B25]">
              {isMobile ? 'Mobile Popup Settings' : 'Desktop Popup Settings'}
            </h2>
            <p className="mt-0.5 text-[12px] text-[#4A5C56]">
              {isMobile
                ? 'Mobile browsers (< 900px) · Recommended 720 × 900 px (4:5)'
                : 'Desktop browsers (≥ 900px) · Recommended 1200 × 675 px (16:9)'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <span
            className={`text-[12px] font-bold ${
              draft.enabled ? 'text-[#087A55]' : 'text-[#71817A]'
            }`}
          >
            {draft.enabled ? 'Enabled' : 'Disabled'}
          </span>
          <AdminToggleSwitch
            checked={draft.enabled}
            onChange={(checked) => setDraft((prev) => ({ ...prev, enabled: checked }))}
            label={`Enable ${spec.label}`}
          />
        </div>
      </div>

      {/* Hidden File Input (JPG, PNG, WebP only) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={(e) => void handleFileSelected(e)}
        className="hidden"
      />

      {/* Banner Upload & Uncropped Preview Area */}
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] font-bold text-[#172B25]">
            {isMobile ? 'Mobile Banner Image' : 'Desktop Banner Image'}
          </p>
          <p className="text-[11.5px] tabular-nums text-[#71817A]">
            JPG, PNG, WebP · Max 2 MB · {spec.recommendedWidth} × {spec.recommendedHeight} px
          </p>
        </div>

        {hasImage ? (
          <div className="space-y-3">
            {/* Uncropped, Aspect-Ratio-Preserved Preview Stage */}
            <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
              <img
                src={draft.imageUrl}
                alt={`${spec.label} Banner Preview`}
                referrerPolicy="no-referrer"
                className={`block h-auto w-auto max-w-full rounded-xl object-contain shadow-sm ${
                  isMobile ? 'max-h-[290px]' : 'max-h-[220px]'
                }`}
              />
            </div>

            {/* Quiet Metadata Line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#4A5C56]">
              <span className="tabular-nums">
                {draft.imageWidth && draft.imageHeight
                  ? `Uploaded: ${draft.imageWidth} × ${draft.imageHeight} px`
                  : 'Image uploaded'}
                {' · '}
                Display: {spec.displayWidthNote} · {spec.maxHeightNote}
              </span>
            </div>

            {/* Image Actions: Replace, Delete, Preview */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploading || saving || deleting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#CFE2D9] bg-[#F5FBF8] px-3.5 text-[12px] font-bold text-[#087A55] transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
                <span>{uploading ? 'Uploading...' : 'Replace Image'}</span>
              </button>

              <button
                type="button"
                disabled={uploading || saving || deleting}
                onClick={() => setPreviewOpen(true)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-[12px] font-bold text-[#172B25] transition-colors hover:border-[#087A55]/45 hover:bg-[#F5F8F7] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Eye className="h-3.5 w-3.5 text-[#087A55]" />
                <span>Preview Popup</span>
              </button>

              <button
                type="button"
                disabled={uploading || saving || deleting}
                onClick={() => setDeleteDialogOpen(true)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-[12px] font-bold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Image</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={uploading || saving}
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#B7D5C8] bg-[#F8FBFA] px-4 py-8 text-center transition-colors hover:border-[#087A55] hover:bg-[#EDF7F2] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
              <Upload className={`h-5 w-5 ${uploading ? 'animate-bounce' : ''}`} />
            </span>
            <p className="mt-2.5 text-[13px] font-bold text-[#172B25]">
              {uploading
                ? 'Validating & uploading banner...'
                : `Upload ${isMobile ? 'Mobile' : 'Desktop'} Banner`}
            </p>
            <p className="mt-1 text-[11.5px] text-[#4A5C56]">
              Recommended: {spec.recommendedWidth} × {spec.recommendedHeight} px ({spec.aspectLabel}) · JPG, PNG, WebP · Max 2 MB
            </p>
          </button>
        )}

        {/* Dimension / Ratio Advisory Warning (Non-blocking, never crops or stretches) */}
        {dimensionWarning && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#92400E]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <span>{dimensionWarning}</span>
          </div>
        )}

        {/* Upload Validation Error */}
        {uploadError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#991B1B]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Helpful Notice if Enabled Without Banner Image */}
        {draft.enabled && !hasImage && (
          <p className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2 text-[11.5px] font-medium text-[#4A5C56]">
            Popup will not appear on {isMobile ? 'Mobile' : 'Desktop'} Homepage until a banner image is uploaded.
          </p>
        )}
      </div>

      {/* Timing Controls: Display Delay & Single Repeat Frequency */}
      <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#EDF3F0] pt-4 sm:grid-cols-2">
        {/* Popup Display Delay */}
        <div>
          <label
            htmlFor={`popup-delay-${device}`}
            className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#172B25]"
          >
            <Clock className="h-3.5 w-3.5 text-[#087A55]" />
            <span>Popup Display Delay</span>
          </label>
          <p className="mt-0.5 text-[11px] text-[#71817A]">
            Seconds after Homepage finishes loading
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {DELAY_PRESETS.map((sec) => {
              const active = draft.delaySeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, delaySeconds: sec }))}
                  className={`h-8 cursor-pointer rounded-lg px-2.5 text-[12px] font-bold tabular-nums transition-colors ${
                    active
                      ? 'bg-[#087A55] text-white'
                      : 'border border-[#E1EAE5] bg-[#F5F8F7] text-[#4A5C56] hover:border-[#087A55]/45 hover:text-[#172B25]'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
            <div className="flex items-center gap-1.5">
              <input
                id={`popup-delay-${device}`}
                type="number"
                min={0}
                max={POPUP_MAX_DELAY_SECONDS}
                step={1}
                value={draft.delaySeconds}
                onChange={(e) => {
                  const parsed = Math.max(
                    0,
                    Math.min(POPUP_MAX_DELAY_SECONDS, Math.round(Number(e.target.value) || 0))
                  );
                  setDraft((prev) => ({ ...prev, delaySeconds: parsed }));
                }}
                className="h-8 w-18 rounded-lg border border-[#D4E2DC] bg-white px-2.5 text-[12.5px] font-bold tabular-nums text-[#172B25] focus:border-[#087A55] focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
              />
              <span className="text-[11.5px] font-medium text-[#71817A]">sec</span>
            </div>
          </div>
        </div>

        {/* Popup Frequency — Strictly ONE Single Setting per Device */}
        <div>
          <label
            htmlFor={`popup-freq-${device}`}
            className="block text-[12.5px] font-bold text-[#172B25]"
          >
            Popup Frequency
          </label>
          <p className="mt-0.5 text-[11px] text-[#71817A]">
            Wait time before re-showing after close
          </p>

          <div className="mt-2 flex items-center gap-2">
            <input
              id={`popup-freq-${device}`}
              type="number"
              min={1}
              max={POPUP_MAX_FREQUENCY_VALUE}
              step={1}
              value={draft.frequencyValue}
              onChange={(e) => {
                const parsed = Math.max(
                  1,
                  Math.min(POPUP_MAX_FREQUENCY_VALUE, Math.round(Number(e.target.value) || 1))
                );
                setDraft((prev) => ({ ...prev, frequencyValue: parsed }));
              }}
              className="h-9 w-22 rounded-xl border border-[#D4E2DC] bg-white px-3 text-[13px] font-bold tabular-nums text-[#172B25] focus:border-[#087A55] focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
            />
            <select
              aria-label={`${spec.label} frequency unit`}
              value={draft.frequencyUnit}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  frequencyUnit: e.target.value as PopupFrequencyUnit,
                }))
              }
              className="h-9 flex-1 cursor-pointer rounded-xl border border-[#D4E2DC] bg-white px-3 text-[12.5px] font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
            >
              <option value="seconds">Seconds</option>
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </div>
          <p className="mt-1.5 text-[11px] tabular-nums text-[#4A5C56]">
            Repeats after{' '}
            <span className="font-bold text-[#172B25]">
              {formatFrequencyLabel(draft.frequencyValue, draft.frequencyUnit)}
            </span>
          </p>
        </div>
      </div>

      {/* Section Footer: Independent Save Changes & Preview */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#EDF3F0] pt-4">
        <span className="text-[11.5px] font-medium text-[#71817A]">
          {hasUnsavedChanges
            ? 'Unsaved changes in this section'
            : savedConfig.updatedAt
            ? `Saved · ${isMobile ? 'Mobile only' : 'Desktop only'}`
            : `Independent ${isMobile ? 'Mobile' : 'Desktop'} control`}
        </span>

        <div className="flex items-center gap-2">
          {!hasImage && (
            <button
              type="button"
              disabled
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[12px] font-bold text-[#9AA8A2] cursor-not-allowed"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || uploading || deleting}
            onClick={() => void handleSaveChanges()}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#087A55] px-4 text-[12.5px] font-bold text-white shadow-xs transition-colors hover:bg-[#075B43] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Live Preview Modal using the exact Storefront OfferPopupModal */}
      <OfferPopupModal
        open={previewOpen}
        device={device}
        imageUrl={draft.imageUrl}
        onClose={() => setPreviewOpen(false)}
        isPreview
      />

      {/* Delete Image Confirmation Dialog */}
      <AdminConfirmDialog
        open={deleteDialogOpen}
        title={`Delete ${spec.label} Image?`}
        message={`This removes the ${
          isMobile ? 'Mobile' : 'Desktop'
        } popup banner and disables the ${
          isMobile ? 'Mobile' : 'Desktop'
        } popup immediately. Your ${
          isMobile ? 'Desktop' : 'Mobile'
        } popup settings will remain untouched.`}
        confirmLabel="Delete Image"
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDeleteImage()}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </section>
  );
};

export function AdminPopupManagerPage() {
  const { data: settings, isLoading } = useStoreSettings();
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  const popupOffers = useMemo(
    () => resolvePopupOffersConfig(settings?.banner),
    [settings?.banner]
  );

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }

  return (
    <div className="space-y-4">
      <AdminMarketingHubTabs activeTab="POPUPS" />

      {/* Quiet Informational Summary Bar */}
      <div className="rounded-2xl border border-[#E1EAE5] bg-white px-4 py-3 text-[12.5px] text-[#4A5C56]">
        <p className="font-semibold text-[#172B25]">
          Homepage Promotional Popup Control (Mobile &amp; Desktop Separate)
        </p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-[#4A5C56]">
          Mobile and Desktop popups operate completely independently and appear only on the Customer Homepage. A banner uploaded for one device is never displayed on the other.
        </p>
      </div>

      {isLoading && !settings ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="h-[460px] animate-pulse rounded-2xl border border-[#E1EAE5] bg-white" />
          <div className="h-[460px] animate-pulse rounded-2xl border border-[#E1EAE5] bg-white" />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <PopupDeviceEditorSection
            device="mobile"
            savedConfig={popupOffers.mobile}
            onNotify={showNotice}
          />
          <PopupDeviceEditorSection
            device="desktop"
            savedConfig={popupOffers.desktop}
            onNotify={showNotice}
          />
        </div>
      )}

      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />
    </div>
  );
}
