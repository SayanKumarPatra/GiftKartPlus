import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  FileVideo,
  Film,
  HardDrive,
  History,
  MapPin,
  Menu,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { services } from '../../services/registry';
import { useAdminMobileAnimations, useStoreSettings } from '../../hooks/useStoreData';
import type { MobileAnimationBanner, MobileBannerMode } from '../../types';
import type { MobileAnimationUploadProgress } from '../../services/interfaces';
import {
  DEFAULT_ANIMATION_MAX_SIZE_MB,
  V1_ACCEPTED_FILE_INPUT,
  clampAnimationMaxSizeMb,
  formatBytes,
  formatDurationSeconds,
  validateAnimationUploadFile,
  type ValidatedAnimationFile,
} from '../../utils/animationValidation';
import {
  MobileAnimatedHero,
  resolveActiveMobileAnimation,
  type ActiveMobileAnimationMedia,
} from '../storefront/MobileAnimatedHero';
import { BrandLogo } from '../ui/BrandLogo';
import { AdminConfirmDialog } from './AdminSharedUI';

interface AdminAnimationBannerManagerProps {
  activeMode: MobileBannerMode;
  onNotice: (message: string, tone?: 'success' | 'error') => void;
}

const MAX_SIZE_OPTIONS_MB = [5, 10, 15, 25, 50] as const;

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusMeta(status: MobileAnimationBanner['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'PUBLISHED':
      return {
        label: 'Active / Published',
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'BACKUP':
      return {
        label: 'Backup (Rollback Ready)',
        classes: 'bg-[#F5ECFF] text-[#6A11CB] border-[#DFC7FA]',
      };
    case 'DISABLED':
      return {
        label: 'Disabled',
        classes: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    default:
      return {
        label: 'Draft',
        classes: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

function MobileFramePreview({
  animation,
  caption,
  onMediaStatusChange,
}: {
  animation: ActiveMobileAnimationMedia | null;
  caption: string;
  onMediaStatusChange?: (status: 'loading' | 'ready' | 'error') => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[340px] overflow-hidden rounded-2xl border border-[#DFCEF7] bg-white shadow-sm">
      <div className="relative w-full overflow-hidden bg-transparent text-[#1E1B3A]">
        <MobileAnimatedHero
          preview
          animation={animation}
          onMediaStatusChange={onMediaStatusChange}
          ignoreReducedMotion
        />

        {/* Overlaid Header (Menu, Transparent Logo, Bell, Cart) + Location + Search */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col">
          <div className="flex items-center justify-between px-2.5 pt-2 pb-1">
            <div className="flex items-center gap-1.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/75 text-[#1E1B3A] shadow-xs ring-1 ring-white/55 backdrop-blur-md">
                <Menu className="h-3.5 w-3.5" />
              </span>
              <BrandLogo size="xs" />
            </div>
            <div className="flex items-center gap-1">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/75 text-[#1E1B3A] shadow-xs ring-1 ring-white/55 backdrop-blur-md">
                <Bell className="h-3 w-3" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/75 text-[#1E1B3A] shadow-xs ring-1 ring-white/55 backdrop-blur-md">
                <ShoppingCart className="h-3 w-3" />
              </span>
            </div>
          </div>

          <div className="px-2.5 pb-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2 py-0.5 text-[9.5px] font-bold text-[#1E1B3A] shadow-xs ring-1 ring-white/55 backdrop-blur-md">
              <MapPin className="h-2.5 w-2.5 text-[#FF4D8D]" />
              <span>Deliver to Your Area</span>
            </span>
          </div>

          <div className="px-2.5 pb-1">
            <div className="flex h-7 items-center gap-1.5 rounded-full bg-white/95 px-2.5 text-[9.5px] text-[#7D708E] shadow-xs ring-1 ring-white/70 backdrop-blur-md">
              <Search className="h-3 w-3 text-[#1E1B3A]" />
              <span className="truncate">Search for gifts, mugs, t-shirts, keychains...</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[#F4ECFF] bg-white px-3 py-2">
        <span className="text-[10px] font-extrabold text-[#1E1035]">
          Shop by Category
        </span>
        <span className="text-[9.5px] font-semibold text-[#6A11CB]">{caption}</span>
      </div>
    </div>
  );
}

export function AdminAnimationBannerManager({
  activeMode,
  onNotice,
}: AdminAnimationBannerManagerProps) {
  const { data: settings } = useStoreSettings();
  const {
    data: animationList,
    isLoading: loadingHistory,
    refresh: refreshAnimations,
  } = useAdminMobileAnimations();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const configuredMaxSizeMb = clampAnimationMaxSizeMb(
    settings?.banner?.animationMaxSizeMb ?? DEFAULT_ANIMATION_MAX_SIZE_MB
  );

  const [maxSizeDraftMb, setMaxSizeDraftMb] = useState<number>(configuredMaxSizeMb);
  const [savingMaxSize, setSavingMaxSize] = useState(false);

  // Staged upload & mandatory preview state
  const [isDragging, setIsDragging] = useState(false);
  const [validatingFile, setValidatingFile] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [stagedFile, setStagedFile] = useState<ValidatedAnimationFile | null>(null);
  const [stagedObjectUrl, setStagedObjectUrl] = useState<string | null>(null);
  const [stagedPosterUrl, setStagedPosterUrl] = useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  // Upload/publish progress state
  const [publishing, setPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<MobileAnimationUploadProgress | null>(null);

  // Action confirmation modals
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [disableTarget, setDisableTarget] = useState<MobileAnimationBanner | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MobileAnimationBanner | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<MobileAnimationBanner | null>(null);
  const [inspectItem, setInspectItem] = useState<MobileAnimationBanner | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  useEffect(() => {
    setMaxSizeDraftMb(configuredMaxSizeMb);
  }, [configuredMaxSizeMb]);

  // Revoke local object URLs cleanly whenever staged file changes or component unmounts
  useEffect(() => {
    return () => {
      if (stagedObjectUrl) URL.revokeObjectURL(stagedObjectUrl);
      if (stagedPosterUrl) URL.revokeObjectURL(stagedPosterUrl);
    };
  }, [stagedObjectUrl, stagedPosterUrl]);

  const items = animationList.items;
  const migrationRequired = animationList.migrationRequired;

  const currentPublished = useMemo(
    () => items.find((item) => item.status === 'PUBLISHED') ?? null,
    [items]
  );

  const historyItems = useMemo(
    () => items.filter((item) => item.status !== 'PUBLISHED'),
    [items]
  );

  const latestBackup = useMemo(
    () => items.find((item) => item.status === 'BACKUP') ?? null,
    [items]
  );

  const liveMediaPreview = useMemo(
    () => resolveActiveMobileAnimation(currentPublished, settings?.banner),
    [currentPublished, settings?.banner]
  );

  const stagedPreviewMedia = useMemo<ActiveMobileAnimationMedia | null>(() => {
    if (!stagedFile || !stagedObjectUrl) return null;
    return {
      url: stagedObjectUrl,
      format: stagedFile.fileFormat,
      mimeType: stagedFile.mimeType,
      posterUrl: stagedPosterUrl,
      width: stagedFile.width,
      height: stagedFile.height,
    };
  }, [stagedFile, stagedObjectUrl, stagedPosterUrl]);

  function clearStagedSelection() {
    if (stagedObjectUrl) URL.revokeObjectURL(stagedObjectUrl);
    if (stagedPosterUrl) URL.revokeObjectURL(stagedPosterUrl);
    setStagedFile(null);
    setStagedObjectUrl(null);
    setStagedPosterUrl(null);
    setPreviewStatus('idle');
    setValidationError(null);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function processSelectedFile(file: File | null | undefined) {
    if (!file) return;
    setValidationError(null);
    setValidatingFile(true);
    setPreviewStatus('loading');

    try {
      const result = await validateAnimationUploadFile(file, configuredMaxSizeMb);
      if (!result.valid || !result.data) {
        clearStagedSelection();
        setValidationError(
          result.error || 'Selected file failed animation validation.'
        );
        return;
      }

      if (stagedObjectUrl) URL.revokeObjectURL(stagedObjectUrl);
      if (stagedPosterUrl) URL.revokeObjectURL(stagedPosterUrl);

      const nextUrl = URL.createObjectURL(result.data.file);
      const nextPoster = result.data.posterBlob
        ? URL.createObjectURL(result.data.posterBlob)
        : null;

      setStagedFile(result.data);
      setStagedObjectUrl(nextUrl);
      setStagedPosterUrl(nextPoster);
      setPreviewStatus('loading');
    } catch (err) {
      clearStagedSelection();
      setValidationError(
        err instanceof Error ? err.message : 'Unable to inspect selected file.'
      );
    } finally {
      setValidatingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    void processSelectedFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (publishing || validatingFile) return;
    const file = e.dataTransfer.files?.[0];
    void processSelectedFile(file);
  }

  async function handleSaveMaxSizeMb(nextMb: number) {
    const clamped = clampAnimationMaxSizeMb(nextMb);
    setMaxSizeDraftMb(clamped);
    setSavingMaxSize(true);
    try {
      const latest = await services.settings.getSettings();
      await services.settings.updateSettings({
        ...latest,
        banner: {
          ...latest.banner,
          animationMaxSizeMb: clamped,
        },
      });
      await services.adminAuth.logActivity(
        `Updated max animation upload size to ${clamped} MB`,
        'Animation Banner Settings'
      );
      onNotice(`Maximum animation file size updated to ${clamped} MB.`);
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : 'Unable to update file size limit.',
        'error'
      );
    } finally {
      setSavingMaxSize(false);
    }
  }

  async function executePublishStagedAnimation() {
    if (!stagedFile || previewStatus !== 'ready') return;
    setConfirmPublishOpen(false);
    setPublishing(true);
    setValidationError(null);

    try {
      const published = await services.mobileAnimations.uploadAndPublishAnimation(
        stagedFile,
        (progress) => setUploadProgress(progress)
      );
      await services.adminAuth.logActivity(
        `Published mobile animation banner "${published.fileName}" (${published.fileFormat.toUpperCase()})`,
        'Animation Banner'
      );
      clearStagedSelection();
      await refreshAnimations();
      onNotice(
        'New animation published live! Previous animation has been safely backed up for instant rollback.'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Upload/publish failed. Your previous active animation remains untouched.';
      setValidationError(msg);
      setUploadProgress(null);
      onNotice(msg, 'error');
    } finally {
      setPublishing(false);
    }
  }

  async function executeDisableAnimation() {
    if (!disableTarget) return;
    const target = disableTarget;
    setDisableTarget(null);
    setBusyActionId(target.id);
    try {
      await services.mobileAnimations.disableAnimation(target.id);
      await services.adminAuth.logActivity(
        `Disabled mobile animation "${target.fileName}"`,
        'Animation Banner'
      );
      await refreshAnimations();
      onNotice(
        'Custom animation disabled. Animation section now collapses cleanly with zero blank space.'
      );
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : 'Unable to disable animation.',
        'error'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function executeRollbackAnimation() {
    if (!rollbackTarget) return;
    const target = rollbackTarget;
    setRollbackTarget(null);
    setBusyActionId(target.id);
    try {
      if (target.status === 'BACKUP') {
        await services.mobileAnimations.rollbackToBackup(target.id);
      } else {
        await services.mobileAnimations.publishExistingAnimation(target.id);
      }
      await services.adminAuth.logActivity(
        `Rolled back / activated mobile animation "${target.fileName}"`,
        'Animation Banner'
      );
      await refreshAnimations();
      onNotice(`"${target.fileName}" is now live on GiftKart Mobile Homepage.`);
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : 'Unable to activate backup animation.',
        'error'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function executeRemoveAnimation() {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoveTarget(null);
    setBusyActionId(target.id);
    try {
      await services.mobileAnimations.removeAnimation(target.id);
      await services.adminAuth.logActivity(
        `Removed mobile animation "${target.fileName}"`,
        'Animation Banner'
      );
      if (inspectItem?.id === target.id) {
        setInspectItem(null);
      }
      await refreshAnimations();
      onNotice(`Animation "${target.fileName}" permanently removed.`);
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : 'Unable to remove animation.',
        'error'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  const canPublishStaged =
    Boolean(stagedFile) && previewStatus === 'ready' && !publishing && !validatingFile;

  return (
    <section
      aria-labelledby="admin-dynamic-animation-heading"
      className="rounded-2xl border border-[#EBD8FF] bg-white p-3.5 shadow-[0_10px_26px_-14px_rgba(106,17,203,0.22)] lg:p-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#F2E9FF] pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="admin-dynamic-animation-heading"
              className="text-[15px] font-extrabold text-[#1E1035]"
            >
              Dynamic Animation Banner Upload &amp; Management
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                activeMode === 'ANIMATED_HERO'
                  ? 'border-[#DFC7FA] bg-[#F5ECFF] text-[#6A11CB]'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <Film className="h-3 w-3" />
              {activeMode === 'ANIMATED_HERO'
                ? 'Animation Mode Active'
                : 'Sliding Mode Active (Upload Ready)'}
            </span>
          </div>
          <p className="mt-0.5 text-[11.5px] text-[#685782]">
            Upload MP4, WebM, GIF, PNG, or WebP for the Mobile Homepage animation area. Previous
            active animations stay live until replaced and are kept as rollback backups.
          </p>
        </div>

        {/* Configurable Max Size Selector (Default 10 MB) */}
        <div className="flex items-center gap-2 rounded-xl border border-[#E6D6FA] bg-[#FAF6FF] px-2.5 py-1.5">
          <Sliders className="h-3.5 w-3.5 text-[#6A11CB]" />
          <label
            htmlFor="admin-anim-max-mb"
            className="text-[11px] font-bold text-[#4A3860]"
          >
            Max Size:
          </label>
          <select
            id="admin-anim-max-mb"
            value={maxSizeDraftMb}
            disabled={savingMaxSize}
            onChange={(e) => void handleSaveMaxSizeMb(Number(e.target.value))}
            className="cursor-pointer rounded-lg border border-[#DCC6F7] bg-white px-2 py-1 text-[11px] font-extrabold text-[#6A11CB] focus:border-[#6A11CB] focus:outline-none disabled:opacity-60"
          >
            {MAX_SIZE_OPTIONS_MB.map((mb) => (
              <option key={mb} value={mb}>
                {mb} MB
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Additive Migration Notice if SQL 003 hasn't been executed yet */}
      {migrationRequired && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="min-w-0 space-y-1">
            <p className="font-extrabold">
              Supabase Setup Required Before First Upload
            </p>
            <p className="text-[11.5px] leading-relaxed text-amber-900">
              Run the additive migration file{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                supabase/migrations/003_mobile_animation_banners.sql
              </code>{' '}
              once in your Supabase SQL Editor. It safely creates the{' '}
              <strong>mobile_animation_banners</strong> table,{' '}
              <strong>giftkart-hero-animations</strong> Storage bucket, RLS policies, and
              atomic publish/rollback functions without touching any existing tables.
            </p>
          </div>
        </div>
      )}

      {/* Responsive 2-Column Desktop / Stacked Mobile Grid */}
      <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* LEFT COLUMN: CURRENT LIVE ANIMATION STATUS & PREVIEW */}
        <div className="flex flex-col rounded-2xl border border-[#EFE3FF] bg-[#FCFAFF] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-extrabold text-[#1E1035]">
                Current Animation
              </h3>
              <p className="text-[11px] text-[#685782]">
                Live on Mobile Customer Website when Animation Banner is ON
              </p>
            </div>
            {currentPublished ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                  statusMeta(currentPublished.status).classes
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E2D1FA] bg-white px-2.5 py-0.5 text-[10.5px] font-bold text-[#6A11CB]">
                No Upload Yet
              </span>
            )}
          </div>

          <MobileFramePreview
            animation={liveMediaPreview}
            caption={
              currentPublished
                ? `${currentPublished.fileFormat.toUpperCase()} Live`
                : 'Empty (Collapses)'
            }
          />

          {/* Current File Metadata Grid */}
          {currentPublished ? (
            <div className="mt-3 rounded-xl border border-[#EAE0FA] bg-white p-2.5">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div className="col-span-2 min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-[#7E6C96]">
                    File Name
                  </span>
                  <span className="block truncate font-extrabold text-[#1E1035]">
                    {currentPublished.fileName}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-[#7E6C96]">
                    Format &amp; Size
                  </span>
                  <span className="font-bold text-[#1E1035]">
                    {currentPublished.fileFormat.toUpperCase()} ·{' '}
                    {formatBytes(currentPublished.fileSizeBytes)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-[#7E6C96]">
                    Dimensions &amp; Loop
                  </span>
                  <span className="font-bold text-[#1E1035]">
                    {currentPublished.width && currentPublished.height
                      ? `${currentPublished.width}×${currentPublished.height}px`
                      : 'Responsive'}
                    {currentPublished.durationSeconds
                      ? ` · ${formatDurationSeconds(currentPublished.durationSeconds)}`
                      : ''}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-[#7E6C96]">
                    Last Published / Updated
                  </span>
                  <span className="font-semibold text-[#4A3860]">
                    {formatDateTime(
                      currentPublished.publishedAt || currentPublished.updatedAt
                    )}
                  </span>
                </div>
              </div>

              {/* Active Animation Controls */}
              <div className="mt-3 flex flex-wrap gap-2 border-t border-[#F2E9FF] pt-2.5">
                <button
                  type="button"
                  disabled={publishing || busyActionId === currentPublished.id}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#9B23EA] px-3 text-[11.5px] font-extrabold text-white shadow-xs transition-transform active:scale-95 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Replace Animation</span>
                </button>
                <button
                  type="button"
                  disabled={publishing || busyActionId === currentPublished.id}
                  onClick={() => setDisableTarget(currentPublished)}
                  className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11.5px] font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>Disable</span>
                </button>
                <button
                  type="button"
                  disabled={publishing || busyActionId === currentPublished.id}
                  onClick={() => setRemoveTarget(currentPublished)}
                  aria-label="Remove current animation"
                  className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#FF4D8D]/35 bg-[#FFF0F6] px-3 text-[11.5px] font-bold text-[#C81E68] transition-colors hover:bg-[#FFE2EE] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-[#DCC6F7] bg-white p-3 text-center">
              <p className="text-[12px] font-bold text-[#2B0B4E]">
                No custom animation uploaded yet
              </p>
              <p className="mt-0.5 text-[11px] text-[#685782]">
                Upload an MP4, WebM, GIF, PNG, or WebP animation. The container stays completely
                transparent and collapses with zero blank space when empty.
              </p>
              {latestBackup && (
                <button
                  type="button"
                  disabled={busyActionId === latestBackup.id}
                  onClick={() => setRollbackTarget(latestBackup)}
                  className="mt-2.5 inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#6A11CB]/30 bg-[#F5ECFF] px-3 text-[11.5px] font-extrabold text-[#6A11CB]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restore Last Backup ({latestBackup.fileName})</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: UPLOAD / REPLACE + MANDATORY PREVIEW + SAFE PUBLISH */}
        <div className="flex flex-col rounded-2xl border border-[#EFE3FF] bg-[#FCFAFF] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-extrabold text-[#1E1035]">
                {currentPublished ? 'Replace / Upload New Animation' : 'Upload New Animation'}
              </h3>
              <p className="text-[11px] text-[#685782]">
                Primary: MP4, WebM · Optional: GIF, PNG, WebP · Max {configuredMaxSizeMb} MB
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#6A11CB] ring-1 ring-[#E6D6FA]">
              <ShieldCheck className="h-3 w-3" />
              Verified Upload
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={V1_ACCEPTED_FILE_INPUT}
            onChange={handleFileInputChange}
            className="hidden"
          />

          {/* Validation Error Banner */}
          {validationError && (
            <div
              role="alert"
              className="mb-2.5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11.5px] font-semibold text-rose-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="min-w-0 flex-1">{validationError}</div>
              <button
                type="button"
                onClick={() => setValidationError(null)}
                aria-label="Dismiss validation error"
                className="shrink-0 cursor-pointer text-rose-500 hover:text-rose-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Drag & Drop + Mobile File Picker Zone (shown when no staged file yet) */}
          {!stagedFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!publishing && !validatingFile) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-1 flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                isDragging
                  ? 'border-[#6A11CB] bg-[#F3E8FF]'
                  : 'border-[#D4BCF5] bg-white hover:border-[#6A11CB]'
              }`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6A11CB] to-[#FF4D8D] text-white shadow-sm">
                <UploadCloud className="h-6 w-6" />
              </span>

              <p className="mt-3 text-[13px] font-extrabold text-[#1E1035]">
                {validatingFile
                  ? 'Inspecting format, codec & dimensions...'
                  : 'Drag & drop animation here'}
              </p>
              <p className="mt-1 max-w-[280px] text-[11px] leading-relaxed text-[#685782]">
                Inspects real file format, MIME type, video codec, dimensions, duration &amp;
                size (up to {configuredMaxSizeMb} MB).
              </p>

              <button
                type="button"
                disabled={validatingFile || publishing}
                onClick={() => fileInputRef.current?.click()}
                className="mt-3.5 inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#9B23EA] px-5 text-xs font-extrabold text-white shadow-sm transition-transform active:scale-95 disabled:opacity-55"
              >
                <FileVideo className="h-4 w-4" />
                <span>{validatingFile ? 'Validating...' : 'Choose File'}</span>
              </button>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold text-[#685782]">
                <span className="rounded-md bg-[#F5ECFF] px-2 py-0.5 text-[#6A11CB]">
                  MP4 (H.264)
                </span>
                <span className="rounded-md bg-[#F5ECFF] px-2 py-0.5 text-[#6A11CB]">
                  WebM (VP9)
                </span>
                <span className="rounded-md bg-[#F8F5FC] px-2 py-0.5">GIF</span>
                <span className="rounded-md bg-[#F8F5FC] px-2 py-0.5">PNG</span>
                <span className="rounded-md bg-[#F8F5FC] px-2 py-0.5">WebP</span>
              </div>
              <div className="mt-3 w-full max-w-[300px] rounded-xl border border-[#EAE0FA] bg-[#FAF6FF] px-3 py-2 text-left text-[10.5px] text-[#4A3860]">
                <p className="font-extrabold text-[#1E1035]">
                  Recommended Canvas: 1080 × 1350 px (4:5 Portrait)
                </p>
                <p className="mt-0.5 leading-snug text-[#685782]">
                  GIF or Alpha-transparent WebM recommended. Header, Location &amp; Search float as
                  overlays on top — keep main artwork centered below the top overlay zone.
                </p>
              </div>
            </div>
          ) : (
            /* Mandatory Staged Preview & Safe Publish Flow */
            <div className="flex flex-1 flex-col space-y-3">
              {/* Mandatory Preview Status Pill */}
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11.5px] font-bold ${
                  previewStatus === 'ready'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : previewStatus === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-[#E2D1FA] bg-white text-[#6A11CB]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {previewStatus === 'ready' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : previewStatus === 'error' ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  ) : (
                    <PlayCircle className="h-4 w-4 shrink-0 animate-pulse text-[#6A11CB]" />
                  )}
                  <span>
                    {previewStatus === 'ready'
                      ? 'Preview Verified — Ready to Publish'
                      : previewStatus === 'error'
                        ? 'Preview Playback Failed — Publish Blocked'
                        : 'Verifying Live Preview Playback...'}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={clearStagedSelection}
                  className="cursor-pointer text-[11px] font-extrabold underline opacity-80 hover:opacity-100 disabled:opacity-40"
                >
                  Cancel
                </button>
              </div>

              {/* Mandatory Live Mobile Preview Player */}
              <MobileFramePreview
                animation={stagedPreviewMedia}
                caption="New Upload Preview"
                onMediaStatusChange={setPreviewStatus}
              />

              {/* Validated Metadata Summary */}
              <div className="rounded-xl border border-[#EAE0FA] bg-white p-2.5 text-[11px]">
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2 truncate font-extrabold text-[#1E1035]">
                    {stagedFile.fileName}
                  </div>
                  <div className="flex items-center gap-1.5 text-[#5D4C75]">
                    <HardDrive className="h-3.5 w-3.5 text-[#6A11CB]" />
                    <span className="font-bold">
                      {stagedFile.fileFormat.toUpperCase()} ·{' '}
                      {formatBytes(stagedFile.fileSizeBytes)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#5D4C75]">
                    <Clock className="h-3.5 w-3.5 text-[#6A11CB]" />
                    <span className="font-bold">
                      {stagedFile.width}×{stagedFile.height}px
                      {stagedFile.durationSeconds
                        ? ` · ${formatDurationSeconds(stagedFile.durationSeconds)}`
                        : ''}
                    </span>
                  </div>
                </div>

                {stagedFile.warnings.length > 0 && (
                  <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-800">
                    {stagedFile.warnings.map((w, i) => (
                      <p key={i}>• {w}</p>
                    ))}
                  </div>
                )}
              </div>

              {/* Upload Progress Bar */}
              {uploadProgress && (
                <div className="rounded-xl border border-[#DFC7FA] bg-white p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#2B0B4E]">
                    <span>{uploadProgress.label}</span>
                    <span className="tabular-nums text-[#6A11CB]">
                      {uploadProgress.percent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EFE3FF]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] transition-all duration-200"
                      style={{ width: `${uploadProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Staged Actions: Choose Different / Cancel / Publish & Update */}
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DFCEF7] bg-white px-3 text-xs font-bold text-[#4A3860] hover:bg-[#FAF6FF] disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>Change File</span>
                </button>
                <button
                  type="button"
                  disabled={!canPublishStaged}
                  onClick={() => setConfirmPublishOpen(true)}
                  className="inline-flex min-h-[42px] flex-[1.6] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6A11CB] via-[#7E1DE0] to-[#FF4D8D] px-4 text-xs font-extrabold text-white shadow-sm transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {publishing
                      ? 'Publishing...'
                      : currentPublished
                        ? 'Replace & Publish Live'
                        : 'Publish & Update'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BACKUP & HISTORY (ONE-CLICK ROLLBACK) */}
      <div className="mt-4 rounded-2xl border border-[#EFE3FF] bg-[#FCFAFF] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#6A11CB]" />
            <h3 className="text-[13px] font-extrabold text-[#1E1035]">
              Backup History &amp; Rollback
            </h3>
          </div>
          <span className="text-[11px] font-bold text-[#685782]">
            {loadingHistory
              ? 'Loading...'
              : `${historyItems.length} Saved Backup${historyItems.length === 1 ? '' : 's'}`}
          </span>
        </div>

        {historyItems.length === 0 ? (
          <p className="mt-2 text-[11.5px] text-[#75648E]">
            When you replace or disable an animation, previous versions are automatically saved
            here so you can rollback in one tap without re-uploading.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {historyItems.map((item) => {
              const badge = statusMeta(item.status);
              const isInspecting = inspectItem?.id === item.id;
              const isBusy = busyActionId === item.id;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#EAE0FA] bg-white p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[12.5px] font-extrabold text-[#1E1035]">
                          {item.fileName}
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#685782]">
                        {item.fileFormat.toUpperCase()} · {formatBytes(item.fileSizeBytes)}
                        {item.width && item.height
                          ? ` · ${item.width}×${item.height}px`
                          : ''}
                        {item.durationSeconds
                          ? ` · ${formatDurationSeconds(item.durationSeconds)}`
                          : ''}
                        {' · '}
                        {formatDateTime(item.publishedAt || item.updatedAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectItem(isInspecting ? null : item)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#E2D1FA] bg-[#FAF6FF] px-2.5 text-[11px] font-bold text-[#6A11CB]"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        <span>{isInspecting ? 'Hide' : 'Preview'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || publishing}
                        onClick={() => setRollbackTarget(item)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-[#6A11CB] px-2.5 text-[11px] font-extrabold text-white transition-transform active:scale-95 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>
                          {item.status === 'BACKUP' ? 'Rollback Live' : 'Publish Live'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || publishing}
                        onClick={() => setRemoveTarget(item)}
                        aria-label={`Remove ${item.fileName}`}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#FF4D8D]/30 bg-[#FFF0F6] text-[#C81E68] hover:bg-[#FFE2EE] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isInspecting && (
                    <div className="mt-3 border-t border-[#F2E9FF] pt-3">
                      <MobileFramePreview
                        animation={{
                          url: item.publicUrl,
                          format: item.fileFormat,
                          mimeType: item.mimeType,
                          posterUrl: item.posterUrl,
                          width: item.width,
                          height: item.height,
                        }}
                        caption="Backup Preview"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Publish Confirmation Dialog */}
      <AdminConfirmDialog
        open={confirmPublishOpen}
        title={currentPublished ? 'Replace & Publish Live Animation?' : 'Publish Animation Live?'}
        message={
          currentPublished
            ? `This will upload "${stagedFile?.fileName ?? ''}" and make it live on the GiftKart Mobile Homepage. Your current animation ("${currentPublished.fileName}") will be preserved as a rollback backup.`
            : `This will upload "${stagedFile?.fileName ?? ''}" to Supabase Storage and publish it live on the GiftKart Mobile Homepage.`
        }
        confirmLabel="Publish & Update"
        danger={false}
        onConfirm={() => void executePublishStagedAnimation()}
        onCancel={() => setConfirmPublishOpen(false)}
      />

      {/* Disable Confirmation Dialog */}
      <AdminConfirmDialog
        open={Boolean(disableTarget)}
        title="Disable Custom Animation?"
        message="The uploaded file will be kept safely in your history so you can re-publish anytime. Until then, the animation section collapses cleanly with no blank space."
        confirmLabel="Disable Animation"
        danger={false}
        onConfirm={() => void executeDisableAnimation()}
        onCancel={() => setDisableTarget(null)}
      />

      {/* Rollback / Restore Confirmation Dialog */}
      <AdminConfirmDialog
        open={Boolean(rollbackTarget)}
        title={
          rollbackTarget?.status === 'BACKUP'
            ? 'Rollback to This Backup Animation?'
            : 'Publish This Animation Live?'
        }
        message={`"${rollbackTarget?.fileName ?? ''}" will immediately become the single active mobile animation banner. Any currently active animation will be kept as a backup.`}
        confirmLabel="Activate Live"
        danger={false}
        onConfirm={() => void executeRollbackAnimation()}
        onCancel={() => setRollbackTarget(null)}
      />

      {/* Permanent Remove Confirmation Dialog */}
      <AdminConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove Animation Permanently?"
        message={`"${removeTarget?.fileName ?? ''}" and its stored media file will be permanently removed from Supabase Storage. This cannot be undone.`}
        confirmLabel="Remove Animation"
        danger
        onConfirm={() => void executeRemoveAnimation()}
        onCancel={() => setRemoveTarget(null)}
      />
    </section>
  );
}
