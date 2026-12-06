import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  MapPin,
  Menu,
  Percent,
  PlayCircle,
  Plus,
  Save,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePublishedMobileAnimation, useStoreSettings } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import type { HeroSlide, MobileBannerMode } from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
  AdminToggleSwitch,
  readImageFileAsDataUrl,
} from '../../components/admin/AdminSharedUI';
import { AdminAnimationBannerManager } from '../../components/admin/AdminAnimationBannerManager';
import { BrandLogo } from '../../components/ui/BrandLogo';
import {
  MobileAnimatedHero,
  resolveActiveMobileAnimation,
} from '../../components/storefront/MobileAnimatedHero';

interface BannerDraft {
  id: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
  isActive: boolean;
}

const EMPTY_BANNER: BannerDraft = {
  id: '',
  titlePrefix: '',
  titleHighlight: '',
  subtitle: '',
  ctaLabel: 'Shop Now',
  ctaHref: '/shop',
  imageUrl: '',
  isActive: true,
};

function createUniqueBannerId(): string {
  return `banner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function AdminBannerPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: settings } = useStoreSettings();
  const { data: publishedAnimation } = usePublishedMobileAnimation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeHubTab: 'SLIDING' | '3D' =
    searchParams.get('tab') === '3d' ? '3D' : 'SLIDING';

  const savedBannerMode: MobileBannerMode =
    settings?.banner?.mobileBannerMode === 'ANIMATED_HERO'
      ? 'ANIMATED_HERO'
      : 'SLIDING_BANNER';

  const activeMobileAnimation = useMemo(
    () => resolveActiveMobileAnimation(publishedAnimation, settings?.banner),
    [publishedAnimation, settings?.banner]
  );

  const [selectedMode, setSelectedMode] = useState<MobileBannerMode>(savedBannerMode);
  const [savingMode, setSavingMode] = useState(false);
  const [showModePreview, setShowModePreview] = useState(true);

  const [previewIdx, setPreviewIdx] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<BannerDraft>(EMPTY_BANNER);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HeroSlide | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  useEffect(() => {
    setSelectedMode(savedBannerMode);
  }, [savedBannerMode]);

  const slides = useMemo(() => {
    const raw = Array.isArray(settings?.heroSlides) ? settings.heroSlides : [];
    return [...raw].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [settings?.heroSlides]);

  const activeSlides = useMemo(
    () => slides.filter((s) => s.isActive && Boolean(s.imageUrl)),
    [slides]
  );

  const safePreviewIdx =
    activeSlides.length > 0 ? previewIdx % activeSlides.length : 0;
  const activePreview = activeSlides[safePreviewIdx];
  const hasUnsavedModeChange = selectedMode !== savedBannerMode;

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  function switchHubTab(tab: 'SLIDING' | '3D') {
    if (tab === '3D') {
      setSearchParams({ tab: '3d' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }

  function handleSelectMode(nextMode: MobileBannerMode) {
    setSelectedMode(nextMode);
  }

  async function handleSaveBannerMode() {
    setSavingMode(true);
    try {
      const latestSettings = await services.settings.getSettings();
      await services.settings.updateSettings({
        ...latestSettings,
        banner: {
          ...latestSettings.banner,
          mobileBannerMode: selectedMode,
        },
      });
      await services.adminAuth.logActivity(
        `Switched Mobile Banner Mode to ${
          selectedMode === 'ANIMATED_HERO'
            ? 'Premium 3D Animated Hero'
            : 'Traditional Sliding Banner'
        }`,
        'Banner Settings'
      );
      showNotice(
        selectedMode === 'ANIMATED_HERO'
          ? 'Saved! Mobile Homepage now displays Animation Banner Mode.'
          : 'Saved! Mobile Homepage now displays Traditional Sliding Banner Mode.'
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to save banner mode.',
        'error'
      );
    } finally {
      setSavingMode(false);
    }
  }

  async function persistSlides(nextSlides: HeroSlide[], activityLabel: string) {
    const currentSettings = await services.settings.getSettings();
    const reindexed = nextSlides.map((s, idx) => ({
      ...s,
      sortOrder: idx + 1,
    }));
    await services.settings.updateSettings({
      ...currentSettings,
      heroSlides: reindexed,
    });
    await services.adminAuth.logActivity(activityLabel, 'Banner Management');
  }

  function openNewBanner() {
    setDraft({ ...EMPTY_BANNER, id: createUniqueBannerId() });
    setEditorOpen(true);
  }

  function openEditBanner(slide: HeroSlide) {
    setDraft({
      id: slide.id,
      titlePrefix: slide.titlePrefix,
      titleHighlight: slide.titleHighlight,
      subtitle: slide.subtitle,
      ctaLabel: slide.ctaLabel || 'Shop Now',
      ctaHref: slide.ctaHref || '/shop',
      imageUrl: slide.imageUrl,
      isActive: slide.isActive,
    });
    setEditorOpen(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 960, false);
      setDraft((prev) => ({ ...prev, imageUrl: dataUrl }));
      showNotice('Banner photo ready! Tap "Save Banner" below.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to upload banner image.',
        'error'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSaveBanner(e?: React.FormEvent, keepOpenForAnother = false) {
    if (e) e.preventDefault();
    if (!draft.imageUrl.trim()) {
      showNotice('Please upload a banner photo or paste an image URL first.', 'error');
      return;
    }
    setSaving(true);
    try {
      const latestSettings = await services.settings.getSettings();
      const latestSlides = Array.isArray(latestSettings.heroSlides)
        ? [...latestSettings.heroSlides].sort((a, b) => a.sortOrder - b.sortOrder)
        : [];

      const exists = latestSlides.some((s) => s.id === draft.id);
      const nextSlide: HeroSlide = {
        id: draft.id || createUniqueBannerId(),
        titlePrefix: draft.titlePrefix.trim() || `Banner ${latestSlides.length + 1}`,
        titleHighlight: draft.titleHighlight.trim(),
        subtitle: draft.subtitle.trim(),
        ctaLabel: draft.ctaLabel.trim() || 'Shop Now',
        ctaHref: draft.ctaHref.trim() || '/shop',
        imageUrl: draft.imageUrl.trim(),
        isActive: draft.isActive,
        sortOrder: exists
          ? latestSlides.find((s) => s.id === draft.id)?.sortOrder ??
            latestSlides.length + 1
          : latestSlides.length + 1,
      };
      const nextSlides = exists
        ? latestSlides.map((s) => (s.id === nextSlide.id ? nextSlide : s))
        : [...latestSlides, nextSlide];

      await persistSlides(
        nextSlides,
        exists
          ? `Updated banner "${nextSlide.titlePrefix}"`
          : `Added banner "${nextSlide.titlePrefix}"`
      );

      if (keepOpenForAnother && !exists) {
        setDraft({ ...EMPTY_BANNER, id: createUniqueBannerId() });
        showNotice(`Banner #${nextSlides.length} saved! Ready to add another.`);
      } else {
        setEditorOpen(false);
        showNotice(
          exists
            ? 'Banner updated & saved!'
            : `Banner #${nextSlides.length} added to homepage slider!`
        );
      }
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Could not save banner.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBanner(slide: HeroSlide, nextActive: boolean) {
    try {
      const latestSettings = await services.settings.getSettings();
      const latestSlides = Array.isArray(latestSettings.heroSlides)
        ? [...latestSettings.heroSlides].sort((a, b) => a.sortOrder - b.sortOrder)
        : slides;
      const nextSlides = latestSlides.map((s) =>
        s.id === slide.id ? { ...s, isActive: nextActive } : s
      );
      await persistSlides(
        nextSlides,
        `${nextActive ? 'Enabled' : 'Disabled'} banner "${slide.titlePrefix}"`
      );
      showNotice(nextActive ? 'Banner activated.' : 'Banner hidden from storefront.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update banner.',
        'error'
      );
    }
  }

  async function handleMoveBanner(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    try {
      const reordered = [...slides];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(target, 0, moved);
      await persistSlides(reordered, 'Reordered storefront banners');
      showNotice('Banner display order saved.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to reorder banners.',
        'error'
      );
    }
  }

  async function confirmDeleteBanner() {
    if (!deleteTarget) return;
    try {
      const latestSettings = await services.settings.getSettings();
      const latestSlides = Array.isArray(latestSettings.heroSlides)
        ? latestSettings.heroSlides
        : slides;
      const nextSlides = latestSlides.filter((s) => s.id !== deleteTarget.id);
      await persistSlides(nextSlides, `Deleted banner "${deleteTarget.titlePrefix}"`);
      setDeleteTarget(null);
      showNotice('Banner removed from storefront slider.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete banner.',
        'error'
      );
    }
  }

  const isEditingExisting = slides.some((s) => s.id === draft.id);

  return (
    <div className="space-y-4 pb-6">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* Screen 11 Unified 3-Tab Switcher: Banner Settings | 3D Banner | Offers */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#E1EAE5] bg-white p-1.5 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]">
        <button
          type="button"
          onClick={() => switchHubTab('SLIDING')}
          className={`inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold transition-all ${
            activeHubTab === 'SLIDING'
              ? 'bg-[#087A55] text-white shadow-xs'
              : 'text-[#4A5C56] hover:bg-[#F5F8F7]'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>Banner Settings</span>
        </button>
        <button
          type="button"
          onClick={() => switchHubTab('3D')}
          className={`inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold transition-all ${
            activeHubTab === '3D'
              ? 'bg-[#087A55] text-white shadow-xs'
              : 'text-[#4A5C56] hover:bg-[#F5F8F7]'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          <span>3D Banner</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/admin/offers')}
          className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold text-[#4A5C56] transition-all hover:bg-[#F5F8F7]"
        >
          <Percent className="h-3.5 w-3.5" />
          <span>Offers</span>
        </button>
      </div>

      {/* MOBILE HOMEPAGE BANNER MODE SWITCHER */}
      <section
        aria-labelledby="admin-banner-mode-heading"
        className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_8px_22px_-16px_rgba(8,122,85,0.2)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2
              id="admin-banner-mode-heading"
              className="text-[15px] font-extrabold text-[#172B25]"
            >
              Mobile Homepage Banner Mode
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#4A5C56]">
              Active live mode:{' '}
              <span className="font-extrabold text-[#087A55]">
                {savedBannerMode === 'ANIMATED_HERO'
                  ? 'Animation Banner (Responsive Transparent Container)'
                  : 'Traditional Sliding Banner (Light Theme)'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowModePreview((prev) => !prev)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] transition-colors hover:bg-[#D5F0E3]"
          >
            {showModePreview ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Hide Preview</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Show Preview</span>
              </>
            )}
          </button>
        </div>

        {/* Mutually Exclusive Option Cards */}
        <div
          role="radiogroup"
          aria-label="Mobile Homepage Banner Mode"
          className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <div
            role="radio"
            aria-checked={selectedMode === 'SLIDING_BANNER'}
            tabIndex={0}
            onClick={() => handleSelectMode('SLIDING_BANNER')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelectMode('SLIDING_BANNER');
              }
            }}
            className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 transition-all ${
              selectedMode === 'SLIDING_BANNER'
                ? 'border-[#087A55] bg-[#E8F7F0]/75 shadow-xs'
                : 'border-[#E1EAE5] bg-[#F5F8F7] hover:border-[#087A55]/45'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  selectedMode === 'SLIDING_BANNER'
                    ? 'bg-[#087A55] text-white'
                    : 'bg-white text-[#087A55]'
                }`}
              >
                <ImageIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-[#172B25]">
                  Traditional Sliding Banner
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#4A5C56]">
                  Normal Light Theme · Rotates your uploaded banners
                </p>
              </div>
            </div>

            <div onClick={(e) => e.stopPropagation()}>
              <AdminToggleSwitch
                checked={selectedMode === 'SLIDING_BANNER'}
                onChange={(checked) =>
                  handleSelectMode(checked ? 'SLIDING_BANNER' : 'ANIMATED_HERO')
                }
                label="Enable Traditional Sliding Banner"
              />
            </div>
          </div>

          <div
            role="radio"
            aria-checked={selectedMode === 'ANIMATED_HERO'}
            tabIndex={0}
            onClick={() => handleSelectMode('ANIMATED_HERO')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelectMode('ANIMATED_HERO');
              }
            }}
            className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 transition-all ${
              selectedMode === 'ANIMATED_HERO'
                ? 'border-[#087A55] bg-[#E8F7F0]/75 shadow-xs'
                : 'border-[#E1EAE5] bg-[#F5F8F7] hover:border-[#087A55]/45'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  selectedMode === 'ANIMATED_HERO'
                    ? 'bg-[#10A875] text-white'
                    : 'bg-white text-[#087A55]'
                }`}
              >
                <PlayCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-extrabold text-[#172B25]">
                  Premium 3D Animated Hero
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#4A5C56]">
                  Full-bleed 1:1 (1080×1080) Transparent Hero · Overlaid Header &amp; Search
                </p>
              </div>
            </div>

            <div onClick={(e) => e.stopPropagation()}>
              <AdminToggleSwitch
                checked={selectedMode === 'ANIMATED_HERO'}
                onChange={(checked) =>
                  handleSelectMode(checked ? 'ANIMATED_HERO' : 'SLIDING_BANNER')
                }
                label="Enable Premium 3D Animated Hero"
              />
            </div>
          </div>
        </div>

        {/* Live Interactive Mobile Mode Preview */}
        {showModePreview && (
          <div className="mt-3 overflow-hidden rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7]">
            <div className="flex items-center justify-between border-b border-[#E1EAE5] px-3 py-2 text-[11px] font-bold text-[#4A5C56]">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#087A55]" />
                <span>
                  Mobile Live Preview:{' '}
                  {selectedMode === 'ANIMATED_HERO'
                    ? 'Mode 2 · Responsive Animation Banner'
                    : 'Mode 1 · Traditional Sliding Banner'}
                </span>
              </span>
              {hasUnsavedModeChange && (
                <span className="text-[10.5px] font-extrabold text-[#B45309]">
                  Unsaved Preview
                </span>
              )}
            </div>

            <div className="p-3">
              <div className="mx-auto max-w-[360px] overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-sm">
                {selectedMode === 'ANIMATED_HERO' ? (
                  <div className="relative w-full overflow-hidden bg-transparent text-[#1E1B3A]">
                    <MobileAnimatedHero
                      preview
                      animation={activeMobileAnimation}
                      ignoreReducedMotion
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col">
                      <div className="flex items-center justify-between px-2.5 pb-1 pt-2">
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
                          <span className="truncate">
                            Search for gifts, mugs, t-shirts, keychains...
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white p-2.5">
                    <div className="flex items-center justify-between pb-1.5 text-[10px] font-bold text-[#172B25]">
                      <BrandLogo size="xs" />
                      <span className="text-[#4A5C56]">Deliver to Your Area</span>
                    </div>
                    <div className="mb-2 flex h-7 items-center rounded-full border border-[#E1EAE5] bg-white px-2.5 text-[10px] text-[#71817A]">
                      Search for gifts, mugs, t-shirts, keychains...
                    </div>
                    {activePreview ? (
                      <div className="aspect-[2.55/1] w-full overflow-hidden rounded-xl bg-[#F0F6F3]">
                        <img
                          src={activePreview.imageUrl}
                          alt="Active sliding banner preview"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[2.55/1] w-full flex-col items-center justify-center rounded-xl bg-[#E8F7F0] text-center">
                        <p className="text-xs font-extrabold text-[#075B43]">
                          Special Gift Collection
                        </p>
                        <p className="text-[10px] text-[#4A5C56]">
                          Upload banners below to rotate in Light Mode
                        </p>
                      </div>
                    )}
                    <div className="mt-1.5 flex justify-center gap-1">
                      <span className="h-1.5 w-4 rounded-full bg-[#087A55]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#CBE4D8]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#CBE4D8]" />
                    </div>
                  </div>
                )}

                <div className="border-t border-[#EDF3F0] bg-white px-3 py-2">
                  <p className="text-[10px] font-extrabold text-[#172B25]">
                    Shop by Category · Today&apos;s Deals
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Save Changes Action Row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF3F0] pt-3">
          <p className="text-[11px] font-medium text-[#4A5C56]">
            Only one mode runs at a time. Desktop version stays unchanged.
          </p>
          <button
            type="button"
            disabled={savingMode || !hasUnsavedModeChange}
            onClick={() => void handleSaveBannerMode()}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] px-4 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-[#075B43] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingMode ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </section>

      {/* TAB CONTENT: 3D ANIMATION BANNER MANAGER */}
      {activeHubTab === '3D' && (
        <AdminAnimationBannerManager
          activeMode={savedBannerMode}
          onNotice={showNotice}
        />
      )}

      {/* TAB CONTENT: TRADITIONAL SLIDING BANNER LIBRARY */}
      {activeHubTab === 'SLIDING' && (
        <>
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_8px_20px_-16px_rgba(8,122,85,0.2)]">
            {activePreview ? (
              <div className="relative aspect-[3/1] w-full overflow-hidden rounded-xl bg-[#F0F6F3]">
                <img
                  src={activePreview.imageUrl}
                  alt={`${activePreview.titlePrefix} ${activePreview.titleHighlight}`.trim()}
                  className="h-full w-full object-cover"
                />
                {activeSlides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewIdx(
                          (safePreviewIdx - 1 + activeSlides.length) %
                            activeSlides.length
                        )
                      }
                      aria-label="Previous preview banner"
                      className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#172B25] shadow-xs"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewIdx((safePreviewIdx + 1) % activeSlides.length)
                      }
                      aria-label="Next preview banner"
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#172B25] shadow-xs"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 backdrop-blur-xs">
                      {activeSlides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setPreviewIdx(idx)}
                          aria-label={`Preview slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === safePreviewIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/55'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="flex aspect-[3/1] w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#A7D4BF] bg-[#F5F8F7] px-4 text-center">
                <ImageIcon className="h-6 w-6 text-[#087A55]/60" />
                <p className="mt-1 text-xs font-bold text-[#4A5C56]">
                  No active storefront banners
                </p>
              </div>
            )}

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-[14.5px] font-extrabold text-[#172B25]">
                  Sliding Banners Library
                </h2>
                <p className="text-[11.5px] text-[#71817A]">
                  Unlimited banners · Used on Desktop &amp; Mobile Sliding Banner Mode
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-full bg-[#E8F7F0] px-2.5 py-1 text-[11px] font-extrabold text-[#075B43]">
                  {activeSlides.length}/{slides.length} Active
                </span>
                <button
                  type="button"
                  onClick={openNewBanner}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#087A55] px-3 text-[11.5px] font-extrabold text-white shadow-xs transition-all hover:bg-[#075B43] active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {slides.length === 0 ? (
            <AdminEmptyState
              icon={<ImageIcon className="h-5 w-5" />}
              title="No banners added yet."
              description="Tap Add New Banner below to upload sliding banners for your homepage."
            />
          ) : (
            <div className="space-y-2.5">
              {slides.map((slide, idx) => {
                const label =
                  `${slide.titlePrefix} ${slide.titleHighlight}`.trim() ||
                  `Banner ${idx + 1}`;
                return (
                  <div
                    key={slide.id}
                    className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white p-2.5 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={slide.imageUrl}
                        alt={label}
                        className="h-12 w-20 shrink-0 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-extrabold text-[#172B25]">
                          {label}
                        </p>
                        <p className="truncate text-[11px] text-[#71817A]">
                          #{idx + 1} · Link: {slide.ctaHref || '/shop'}
                        </p>
                        <div className="mt-1 flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveBanner(idx, -1)}
                            aria-label="Move banner up"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] disabled:opacity-35"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === slides.length - 1}
                            onClick={() => void handleMoveBanner(idx, 1)}
                            aria-label="Move banner down"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] disabled:opacity-35"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditBanner(slide)}
                            aria-label={`Edit ${label}`}
                            className="flex h-6 cursor-pointer items-center gap-1 rounded-lg border border-[#E1EAE5] bg-white px-2 text-[10.5px] font-bold text-[#4A5C56] hover:border-[#087A55] hover:text-[#087A55]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(slide)}
                            aria-label={`Delete ${label}`}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <AdminToggleSwitch
                      checked={slide.isActive}
                      onChange={(next) => void handleToggleBanner(slide, next)}
                      label={`Toggle ${label}`}
                    />
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={openNewBanner}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#087A55] px-5 text-[13.5px] font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(8,122,85,0.6)] transition-all hover:bg-[#075B43] active:scale-[0.98]"
          >
            <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
            <span>Add New Banner</span>
          </button>
        </>
      )}

      {/* Sticky-Footer Add / Edit Banner Sheet */}
      <AdminSheetModal
        open={editorOpen}
        title={isEditingExisting ? 'Edit Banner' : 'Add New Banner'}
        subtitle="Upload photo and tap Save Banner below"
        onClose={() => setEditorOpen(false)}
        footer={
          <div className="space-y-1.5">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="h-10 flex-1 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploading}
                onClick={() => void handleSaveBanner(undefined, false)}
                className="flex h-10 flex-[1.5] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-sm hover:bg-[#075B43] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving...' : 'Save Banner'}</span>
              </button>
            </div>
            {!isEditingExisting && (
              <button
                type="button"
                disabled={saving || uploading}
                onClick={() => void handleSaveBanner(undefined, true)}
                className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] text-[11.5px] font-extrabold text-[#087A55] disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Save &amp; Add Another Banner</span>
              </button>
            )}
          </div>
        }
      >
        <form
          onSubmit={(e) => void handleSaveBanner(e, false)}
          noValidate
          className="space-y-3"
        >
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[11.5px] font-bold text-[#4A5C56]">
                Banner Photo (3:1 wide recommended) *
              </label>
              {draft.imageUrl && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#087A55]">
                  <Check className="h-3 w-3" />
                  Photo ready
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="group relative flex aspect-[3/1] w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#A7D4BF] bg-[#F5F8F7] transition-colors hover:border-[#087A55]"
            >
              {draft.imageUrl ? (
                <>
                  <img
                    src={draft.imageUrl}
                    alt="Banner preview"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-[#172B25]/80 px-2.5 py-1 text-[10.5px] font-bold text-white backdrop-blur-xs">
                    <Upload className="h-3 w-3" />
                    Change Photo
                  </span>
                </>
              ) : (
                <div className="flex flex-col items-center text-center">
                  <Upload className="h-5 w-5 text-[#087A55]" />
                  <span className="mt-1 text-xs font-bold text-[#087A55]">
                    {uploading ? 'Compressing photo...' : 'Tap to Upload Banner Photo'}
                  </span>
                </div>
              )}
            </button>

            <input
              type="text"
              value={draft.imageUrl.startsWith('data:') ? '' : draft.imageUrl}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, imageUrl: e.target.value }))
              }
              placeholder="Or paste image URL (https://... or /assets/...)"
              className="mt-2 h-9 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Banner Title
              </label>
              <input
                type="text"
                value={draft.titlePrefix}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, titlePrefix: e.target.value }))
                }
                placeholder="e.g. Festive Gifts"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Highlight Text
              </label>
              <input
                type="text"
                value={draft.titleHighlight}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, titleHighlight: e.target.value }))
                }
                placeholder="e.g. 20% Off"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
              Banner Subtitle (Optional)
            </label>
            <input
              type="text"
              value={draft.subtitle}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, subtitle: e.target.value }))
              }
              placeholder="e.g. Personalized mugs, photo frames & festive hampers"
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Button Label
              </label>
              <input
                type="text"
                value={draft.ctaLabel}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, ctaLabel: e.target.value }))
                }
                placeholder="Shop Now"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Banner Click Link
              </label>
              <input
                type="text"
                value={draft.ctaHref}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, ctaHref: e.target.value }))
                }
                placeholder="/shop or /category/photo-frame"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5">
            <span className="text-xs font-bold text-[#172B25]">
              Show on Live Storefront
            </span>
            <AdminToggleSwitch
              checked={draft.isActive}
              onChange={(next) => setDraft((prev) => ({ ...prev, isActive: next }))}
              label="Toggle banner active status"
            />
          </div>
        </form>
      </AdminSheetModal>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Banner?"
        message="This banner will be removed from the live storefront slider immediately."
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDeleteBanner()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
