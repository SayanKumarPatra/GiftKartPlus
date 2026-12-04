import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Heart,
  MapPin,
  Mic,
  Search,
  Share2,
  X,
  Zap,
} from 'lucide-react';
import {
  useCategories,
  useProducts,
  usePublishedMobileAnimation,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProductImage } from '../ui/ProductImage';
import { formatInr } from '../../utils/format';
import { buildStorefrontCategoryGroups } from '../../utils/storefrontHelpers';
import {
  playRefreshSound,
  preloadRefreshSound,
  unlockRefreshSound,
} from '../../utils/refreshSound';
import { openProductShare } from './ProductShareModal';
import {
  MobileAnimatedHero,
  resolveActiveMobileAnimation,
} from './MobileAnimatedHero';
import { DeliveryLocationEditorPanel } from './DeliveryLocationEditorPanel';
import type { MobileBannerMode } from '../../types';

interface MobileHeroSlide {
  id: string;
  imageUrl: string;
  alt: string;
  href: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  ctaLabel: string;
}

function getRemainingDealTime(): string {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(23, 59, 59, 999);
  const diffSec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')} : ${String(mins).padStart(2, '0')} : ${String(secs).padStart(2, '0')}`;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function MobileHomePage() {
  const { data: settings } = useStoreSettings();
  const { data: publishedAnimation } = usePublishedMobileAnimation();
  const { data: categories } = useCategories();
  const { data: products, isLoading: productsLoading } = useProducts();
  const { toggleWishlist, isWishlisted } = useCart();
  const { customerAccount } = useAuth();
  const { t, translateCategory, localizeEntity } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [searchQuery, setSearchQuery] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [resetTick, setResetTick] = useState(0);
  const [visibleCount, setVisibleCount] = useState(12);
  const [dealCountdown, setDealCountdown] = useState<string>(() => getRemainingDealTime());
  const [locationPopupOpen, setLocationPopupOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem('gk_mobile_home_selected_cat') || '';
    } catch {
      return '';
    }
  });
  const [failedCategoryIds, setFailedCategoryIds] = useState<Record<string, boolean>>({});

  const {
    location: deliveryLocation,
    locationLabel,
    status: locationStatus,
    errorCode: locationErrorCode,
    errorMessage: locationErrorMessage,
    savedAddressEntries,
    requestCurrentLocation,
    lookupManualPincode,
    confirmManualPincode,
    selectSavedAddress,
  } = useDeliveryLocation(settings?.deliveryZones);

  const compactHomeLocationText = useMemo(() => {
    if (!deliveryLocation) return locationLabel || null;
    const shortStateMap: Record<string, string> = {
      'west bengal': 'WB',
      maharashtra: 'MH',
      karnataka: 'KA',
      'tamil nadu': 'TN',
      'uttar pradesh': 'UP',
      'madhya pradesh': 'MP',
      'andhra pradesh': 'AP',
      telangana: 'TS',
      gujarat: 'GJ',
      rajasthan: 'RJ',
      kerala: 'KL',
      odisha: 'OD',
      bihar: 'BR',
      jharkhand: 'JH',
      assam: 'AS',
      punjab: 'PB',
      haryana: 'HR',
      delhi: 'DL',
      chhattisgarh: 'CG',
      uttarakhand: 'UK',
      'himachal pradesh': 'HP',
      'jammu and kashmir': 'JK',
      'arunachal pradesh': 'AR',
    };
    const locality = deliveryLocation.locality.trim();
    const state = deliveryLocation.state.trim();
    const shortState = shortStateMap[state.toLowerCase()] ?? state;
    const pin = deliveryLocation.pincode.trim();
    if (locality && shortState && pin) {
      return `${locality}, ${shortState} ${pin}`;
    }
    if (locality && pin) {
      return `${locality} ${pin}`;
    }
    return deliveryLocation.formattedAddress;
  }, [deliveryLocation, locationLabel]);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const locationPopupOpenRef = useRef(false);
  locationPopupOpenRef.current = locationPopupOpen;

  // Strictly mutually exclusive Banner Mode read from existing Supabase store_settings.banner JSONB
  const bannerMode: MobileBannerMode =
    settings?.banner?.mobileBannerMode === 'ANIMATED_HERO'
      ? 'ANIMATED_HERO'
      : 'SLIDING_BANNER';
  const isAnimatedHero = bannerMode === 'ANIMATED_HERO';

  const activeMobileAnimation = useMemo(
    () => resolveActiveMobileAnimation(publishedAnimation, settings?.banner),
    [publishedAnimation, settings?.banner]
  );

  // Live Today's Deals countdown timer (updates every second)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setDealCountdown(getRemainingDealTime());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Cleanup voice recognition on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  // Mobile Homescreen ONLY: Play Refresh Sound on normal native browser pull-to-refresh
  // (100% passive listeners — zero custom UI, zero preventDefault, normal browser PTR preserved)
  useEffect(() => {
    preloadRefreshSound();

    const MOVE_TRIGGER_DY = 46;
    const END_TRIGGER_DY = 44;
    const CANCEL_TRIGGER_DY = 6;
    const PLAY_COOLDOWN_MS = 450;

    let startX = 0;
    let startY = 0;
    let maxDownwardDy = 0;
    let maxHorizontalDx = 0;
    let tracking = false;
    let soundPlayedForGesture = false;
    let lastPlayedAt = 0;

    const getScrollTop = () =>
      window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

    const triggerSoundOnce = () => {
      if (soundPlayedForGesture) return;
      const now = Date.now();
      if (now - lastPlayedAt < PLAY_COOLDOWN_MS) return;
      soundPlayedForGesture = true;
      lastPlayedAt = now;
      playRefreshSound();
    };

    const handleUnlockGesture = () => {
      unlockRefreshSound();
    };

    const handlePtrTouchStart = (e: TouchEvent) => {
      unlockRefreshSound();

      if (
        e.touches.length !== 1 ||
        locationPopupOpenRef.current ||
        Boolean(document.querySelector('[role="dialog"]')) ||
        getScrollTop() > 2
      ) {
        tracking = false;
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
      maxDownwardDy = 0;
      maxHorizontalDx = 0;
      soundPlayedForGesture = false;
      tracking = true;
    };

    const handlePtrTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;

      if (getScrollTop() > 2) {
        tracking = false;
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;
      const dx = Math.abs(touch.clientX - startX);
      const dy = touch.clientY - startY;

      if (dx > maxHorizontalDx) {
        maxHorizontalDx = dx;
      }

      // Ignore horizontal swipes (e.g. Sliding Banner / Category Row) and upward scrolling
      if (dy < -6 || (dx > 12 && dx > Math.abs(dy))) {
        tracking = false;
        return;
      }

      if (dy > maxDownwardDy) {
        maxDownwardDy = dy;
      }

      if (dy >= MOVE_TRIGGER_DY && dy > dx * 1.3) {
        triggerSoundOnce();
      }
    };

    const handlePtrTouchEnd = () => {
      if (tracking && maxDownwardDy >= END_TRIGGER_DY && maxDownwardDy > maxHorizontalDx * 1.2) {
        triggerSoundOnce();
      }
      tracking = false;
      maxDownwardDy = 0;
      maxHorizontalDx = 0;
    };

    // On Android Chrome, native pull-to-refresh claims the downward pull early via touchcancel (~8-18px)
    const handlePtrTouchCancel = () => {
      if (
        tracking &&
        getScrollTop() <= 2 &&
        maxDownwardDy >= CANCEL_TRIGGER_DY &&
        maxDownwardDy >= maxHorizontalDx
      ) {
        triggerSoundOnce();
      }
      tracking = false;
      maxDownwardDy = 0;
      maxHorizontalDx = 0;
    };

    window.addEventListener('pointerdown', handleUnlockGesture, { passive: true });
    window.addEventListener('touchstart', handlePtrTouchStart, { passive: true });
    window.addEventListener('touchmove', handlePtrTouchMove, { passive: true });
    window.addEventListener('touchend', handlePtrTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handlePtrTouchCancel, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleUnlockGesture);
      window.removeEventListener('touchstart', handlePtrTouchStart);
      window.removeEventListener('touchmove', handlePtrTouchMove);
      window.removeEventListener('touchend', handlePtrTouchEnd);
      window.removeEventListener('touchcancel', handlePtrTouchCancel);
    };
  }, []);

  const heroEntries = useMemo<MobileHeroSlide[]>(() => {
    const sourceSlides = Array.isArray(settings?.heroSlides)
      ? settings.heroSlides
      : [];

    return sourceSlides
      .filter((s) => s.isActive && Boolean(s.imageUrl))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        id: s.id,
        imageUrl: s.imageUrl,
        alt: `${s.titlePrefix} ${s.titleHighlight}`.trim() || 'GiftKart Banner',
        href: s.ctaHref || '/shop',
        titlePrefix: s.titlePrefix,
        titleHighlight: s.titleHighlight,
        subtitle: s.subtitle,
        ctaLabel: s.ctaLabel || 'Shop Now',
      }));
  }, [settings?.heroSlides]);

  const slideCount = heroEntries.length;
  const safeSlideIndex = slideCount > 0 ? activeSlide % slideCount : 0;

  // Auto-sliding strictly runs ONLY in Traditional Sliding Banner mode
  useEffect(() => {
    if (isAnimatedHero || slideCount <= 1) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slideCount);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isAnimatedHero, slideCount, resetTick]);

  // Real active categories synchronized with Supabase in exact sortOrder
  const allMobileCategories = useMemo(
    () =>
      buildStorefrontCategoryGroups(categories, products).map((group) => ({
        id: group.id,
        label: translateCategory(group.label),
        to: group.isAllGifts
          ? '/shop'
          : `/category/${encodeURIComponent(group.slug)}`,
        imageUrl: group.artworkUrl,
        isPng: group.isPngArtwork,
        Icon: group.Icon,
      })),
    [categories, products, translateCategory]
  );

  const activeCategoryId = useMemo(() => {
    if (
      selectedCategoryId &&
      allMobileCategories.some((cat) => cat.id === selectedCategoryId)
    ) {
      return selectedCategoryId;
    }
    return '';
  }, [selectedCategoryId, allMobileCategories]);

  function handleCategorySelect(categoryId: string) {
    setSelectedCategoryId(categoryId);
    try {
      window.sessionStorage.setItem('gk_mobile_home_selected_cat', categoryId);
    } catch {
      // Ignore storage restrictions
    }
  }

  // Real active products from Supabase DB prioritized for Today's Deals (discounts & best sellers first)
  const dealProducts = useMemo(() => {
    const active = products.filter(
      (p) => p.isActive && !p.isArchived && p.stockCount > 0
    );
    const discounted = active.filter(
      (p) => (p.compareAtPriceInr ?? 0) > p.priceInr
    );
    const prioritized = active.filter(
      (p) =>
        !((p.compareAtPriceInr ?? 0) > p.priceInr) &&
        (p.isBestSeller || p.isFeatured)
    );
    const rest = active.filter(
      (p) =>
        !((p.compareAtPriceInr ?? 0) > p.priceInr) &&
        !p.isBestSeller &&
        !p.isFeatured
    );
    return [...discounted, ...prioritized, ...rest];
  }, [products]);

  function jumpToSlide(idx: number) {
    setActiveSlide(idx);
    setResetTick((tick) => tick + 1);
  }

  function handleTouchStart(e: React.TouchEvent) {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (
      touchStartX.current === null ||
      touchStartY.current === null ||
      slideCount <= 1
    ) {
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) return;
    const deltaX = touch.clientX - touchStartX.current;
    const deltaY = touch.clientY - touchStartY.current;

    if (Math.abs(deltaX) > 32 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) {
        jumpToSlide((safeSlideIndex + 1) % slideCount);
      } else {
        jumpToSlide((safeSlideIndex - 1 + slideCount) % slideCount);
      }
    }

    touchStartX.current = null;
    touchStartY.current = null;
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      navigate('/shop');
      return;
    }
    navigate(`/search?search=${encodeURIComponent(trimmed)}`);
  }

  function handleVoiceSearch() {
    if (voiceListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setVoiceListening(false);
      return;
    }

    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      }
    ).SpeechRecognition ??
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceFeedback('Voice search is not supported on this browser. Type your gift query.');
      window.setTimeout(() => setVoiceFeedback(null), 3200);
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        setVoiceListening(false);
        if (spoken) {
          setSearchQuery(spoken);
          navigate(`/search?search=${encodeURIComponent(spoken)}`);
        }
      };
      recognition.onerror = () => {
        setVoiceListening(false);
        setVoiceFeedback('Could not hear clearly. Please try again or type to search.');
        window.setTimeout(() => setVoiceFeedback(null), 3000);
      };
      recognition.onend = () => {
        setVoiceListening(false);
      };
      recognitionRef.current = recognition;
      setVoiceListening(true);
      setVoiceFeedback(null);
      recognition.start();
    } catch {
      setVoiceListening(false);
      setVoiceFeedback('Unable to start microphone. Please allow mic permission.');
      window.setTimeout(() => setVoiceFeedback(null), 3000);
    }
  }

  function handleWishlistToggle(productId: string) {
    if (!customerAccount) {
      navigate('/account', {
        state: {
          from: `${location.pathname}${location.search}`,
          reason: 'wishlist',
        },
      });
      return;
    }
    toggleWishlist(productId);
  }

  return (
    <div className="w-full overflow-x-clip bg-white">
      {isAnimatedHero ? (
        /* =====================================================================
           MODE 2: UNIFIED FULL-BLEED ANIMATION HERO SECTION
           - Starts at Mobile Status Bar (top: 0) and ends directly before Shop by Category
           - Completely transparent container (zero fixed blue, purple, or white background)
           - Header (fixed transparent overlay), Deliver To, and Search Bar float over Animation
           ===================================================================== */
        <section
          aria-label="GiftKart Animated Hero Section"
          className="relative w-full overflow-hidden bg-transparent text-[#1E1B3A]"
        >
          {/* Full-Bleed Animated Visual (Original Aspect Ratio & Transparency Preserved) */}
          <MobileAnimatedHero animation={activeMobileAnimation} />

          {/* Overlay Layer: Deliver To Location + Search Bar positioned below fixed Header */}
          <div
            className={
              activeMobileAnimation
                ? 'pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col pt-[calc(env(safe-area-inset-top,0px)+54px)]'
                : 'relative z-20 flex flex-col pt-[calc(env(safe-area-inset-top,0px)+54px)] pb-1.5'
            }
          >
            {/* A. Overlaid Delivery Location Chip */}
            <div className="pointer-events-auto px-3 pt-0.5 pb-1.5">
              <button
                type="button"
                onClick={() => setLocationPopupOpen(true)}
                aria-label="Select delivery location"
                className="inline-flex min-h-[28px] max-w-full cursor-pointer items-center gap-1 rounded-full bg-white/75 px-2.5 py-0.5 text-[11.5px] leading-tight text-[#1E1B3A] shadow-[0_2px_10px_-4px_rgba(18,3,42,0.22)] ring-1 ring-white/55 backdrop-blur-md transition-opacity active:opacity-80 min-[375px]:text-[12px]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
                <span className="shrink-0 text-[#4F3E64]">Deliver to</span>
                <span className="text-left font-bold">
                  {locationStatus === 'detecting' && !compactHomeLocationText
                    ? 'Detecting location...'
                    : compactHomeLocationText || 'Select Location'}
                </span>
              </button>
            </div>

            {/* B. Overlaid White Pill Search Bar + Working Voice Microphone */}
            <div aria-label="Search gifts" className="pointer-events-auto px-3 pb-1.5">
              <form
                onSubmit={handleSearchSubmit}
                role="search"
                className="flex h-[40px] w-full items-center gap-2 rounded-full bg-white/95 px-3 shadow-[0_8px_22px_-8px_rgba(18,3,42,0.28)] ring-1 ring-white/70 backdrop-blur-md transition-shadow focus-within:ring-2 focus-within:ring-[#6A11CB]/50"
              >
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-[#1E1B3A]"
                >
                  <Search className="h-[18px] w-[18px] stroke-[2.1]" />
                </button>
                <label htmlFor="mobile-home-search" className="sr-only">
                  Search for gifts, mugs, t-shirts, keychains
                </label>
                <input
                  id="mobile-home-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search for gifts, mugs, t-shirts, keychains..."
                  className="w-full min-w-0 bg-transparent text-[13px] font-medium text-[#1E1B3A] placeholder:text-[#7D708E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleVoiceSearch}
                  aria-label={voiceListening ? 'Stop voice search' : 'Search by voice'}
                  className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    voiceListening
                      ? 'bg-[#FF4D8D] text-white'
                      : 'text-[#1E1B3A] active:bg-[#F3E8FF]'
                  }`}
                >
                  <Mic className="h-[17px] w-[17px] stroke-[2.1]" />
                </button>
              </form>

              {voiceListening && (
                <p className="mt-1.5 inline-block rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-[#6A11CB] backdrop-blur-xs">
                  Listening... speak a gift name (e.g. Coffee Mug, Photo Frame)
                </p>
              )}
              {voiceFeedback && (
                <p className="mt-1.5 inline-block rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-medium text-[#685782] backdrop-blur-xs">
                  {voiceFeedback}
                </p>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* =====================================================================
           MODE 1: TRADITIONAL SLIDING BANNER (100% SEPARATE & UNCHANGED)
           ===================================================================== */
        <div className="w-full bg-white text-[#1E1B3A]">
          {/* A. Delivery Location Row */}
          <div className="px-3 pt-0.5 pb-1">
            <button
              type="button"
              onClick={() => setLocationPopupOpen(true)}
              aria-label="Select delivery location"
              className="inline-flex min-h-[26px] max-w-full cursor-pointer items-center gap-1 rounded-lg px-0.5 text-[11.5px] leading-tight text-[#1E1B3A] transition-opacity active:opacity-80 min-[375px]:text-[12px]"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
              <span className="shrink-0 text-[#594A6B]">Deliver to</span>
              <span className="text-left font-bold">
                {locationStatus === 'detecting' && !compactHomeLocationText
                  ? 'Detecting location...'
                  : compactHomeLocationText || 'Select Location'}
              </span>
            </button>
          </div>

          {/* B. White Pill Search Bar + Working Voice Microphone */}
          <section aria-label="Search gifts" className="px-3 pb-1.5">
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              className="flex h-[40px] w-full items-center gap-2 rounded-full border border-[#E5D8F6] bg-white px-3 shadow-[0_4px_14px_-8px_rgba(106,17,203,0.16)] transition-shadow focus-within:ring-2 focus-within:ring-[#6A11CB]/50"
            >
              <button
                type="submit"
                aria-label="Submit search"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-[#1E1B3A]"
              >
                <Search className="h-[18px] w-[18px] stroke-[2.1]" />
              </button>
              <label htmlFor="mobile-home-search" className="sr-only">
                Search for gifts, mugs, t-shirts, keychains
              </label>
              <input
                id="mobile-home-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search for gifts, mugs, t-shirts, keychains..."
                className="w-full min-w-0 bg-transparent text-[13px] font-medium text-[#1E1B3A] placeholder:text-[#7D708E] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleVoiceSearch}
                aria-label={voiceListening ? 'Stop voice search' : 'Search by voice'}
                className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  voiceListening
                    ? 'bg-[#FF4D8D] text-white'
                    : 'text-[#1E1B3A] active:bg-[#F3E8FF]'
                }`}
              >
                <Mic className="h-[17px] w-[17px] stroke-[2.1]" />
              </button>
            </form>

            {voiceListening && (
              <p className="mt-1.5 px-2 text-[11px] font-semibold text-[#6A11CB]">
                Listening... speak a gift name (e.g. Coffee Mug, Photo Frame)
              </p>
            )}
            {voiceFeedback && (
              <p className="mt-1.5 px-2 text-[11px] font-medium text-[#685782]">
                {voiceFeedback}
              </p>
            )}
          </section>

          {/* C. Traditional Sliding Banner */}
          <section aria-label="Promotional offers" className="px-3 pt-0.5 pb-1.5">
            {heroEntries.length > 0 ? (
              <>
                <div
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  className="relative aspect-[2.55/1] w-full overflow-hidden rounded-2xl bg-[#F6EEFF] shadow-[0_8px_20px_-12px_rgba(106,17,203,0.24)] ring-1 ring-[#EFE3FF]"
                >
                  <div
                    className="flex h-full w-full transition-transform duration-500 ease-out will-change-transform"
                    style={{
                      transform: `translate3d(-${safeSlideIndex * 100}%, 0, 0)`,
                    }}
                  >
                    {heroEntries.map((entry, idx) => (
                      <Link
                        key={entry.id}
                        to={entry.href}
                        className="relative block h-full w-full shrink-0"
                      >
                        <img
                          src={entry.imageUrl}
                          alt={entry.alt}
                          loading={idx === 0 ? 'eager' : 'lazy'}
                          fetchPriority={idx === 0 ? 'high' : 'low'}
                          decoding="async"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="h-full w-full select-none object-cover object-center"
                        />
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Compact Pagination Dots below banner */}
                {slideCount > 1 && (
                  <div className="mt-1.5 flex items-center justify-center gap-1.5">
                    {heroEntries.map((entry, idx) => (
                      <button
                        key={entry.id}
                        type="button"
                        aria-label={`View banner ${idx + 1}`}
                        onClick={() => jumpToSlide(idx)}
                        className={`block cursor-pointer rounded-full transition-all duration-300 ${
                          idx === safeSlideIndex
                            ? 'h-1.5 w-4 bg-[#6A11CB]'
                            : 'h-1.5 w-1.5 bg-[#D6C6EC]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <Link
                to="/shop"
                className="flex aspect-[2.55/1] w-full flex-col justify-center rounded-2xl bg-gradient-to-r from-[#FFF0F6] via-[#FCE6F3] to-[#F2E6FF] px-5 shadow-[0_8px_20px_-12px_rgba(106,17,203,0.22)] ring-1 ring-[#EBD8FF]"
              >
                <p className="text-[18px] font-black leading-tight text-[#4B148C]">
                  Special Gift Collection
                </p>
                <p className="mt-0.5 text-[11.5px] font-semibold text-[#5E4A75]">
                  For Your Loved Ones
                </p>
                <span className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-[#6A11CB] px-3 py-1 text-[11px] font-extrabold text-white">
                  <span>Shop Now</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          UNIFIED WHITE CONTENT ZONE (IDENTICAL IN BOTH MODES)
          1. Shop by Category (5 Columns × 2 Rows = 10 Official Categories)
          2. Today's Deals (Live Countdown + Real DB Products + Add to Cart)
         ===================================================================== */}
      <div className="bg-white">
        {/* D. SHOP BY CATEGORY (Compact Single-Shape Borderless Horizontal Swipe Row) */}
        <section aria-labelledby="mobile-categories-heading" className="pt-1 pb-1">
          <div className="mb-1.5 flex items-center justify-between gap-2 px-3">
            <h2
              id="mobile-categories-heading"
              className="text-[15px] font-extrabold tracking-tight text-[#1E1035]"
            >
              Shop by Category
            </h2>

            <Link
              to="/categories"
              className="inline-flex min-h-[24px] items-center gap-0.5 text-[12px] font-bold text-[#6A11CB] transition-opacity active:opacity-75"
            >
              <span>{t('viewAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 stroke-[2.3]" />
            </Link>
          </div>

          <div
            role="list"
            aria-label="Shop by Category"
            className="no-scrollbar flex flex-nowrap items-start gap-3 overflow-x-auto overscroll-x-contain px-3 pb-1 scroll-smooth"
          >
            {allMobileCategories.map((cat, idx) => {
              const isSelected = cat.id === activeCategoryId;
              const CategoryIcon = cat.Icon;
              const isLongLabel = cat.label.length > 11;

              return (
                <Link
                  key={cat.id}
                  role="listitem"
                  to={cat.to}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => handleCategorySelect(cat.id)}
                  className="relative flex h-[70px] w-[62px] shrink-0 flex-col items-center pt-[4px] transition-transform duration-150 active:scale-[0.96] focus-visible:outline-none"
                >
                  {/* Single Upper Background Shape Only (50px tall so product floats 20px below onto white) */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 top-0 h-[50px] rounded-[12px] transition-colors duration-150 ${
                      isSelected ? 'bg-[#FCE0F2]' : 'bg-[#F1F1F3]'
                    }`}
                  />

                  {/* Top-Centered Compact Category Name */}
                  <span
                    className={`relative z-10 flex h-[18px] w-full shrink-0 items-center justify-center px-0.5 text-center font-bold leading-[1.03] tracking-[-0.015em] break-words ${
                      isLongLabel ? 'text-[8px]' : 'text-[9px]'
                    } ${isSelected ? 'text-[#D81B60]' : 'text-[#1E1035]'}`}
                  >
                    {cat.label}
                  </span>

                  {/* Direct Floating Product Image Layer (closer to label, moderately larger, pops 20px below backdrop) */}
                  {failedCategoryIds[cat.id] ? (
                    <CategoryIcon
                      aria-hidden="true"
                      className="relative z-20 mt-1 h-8 w-8 shrink-0 text-[#6A11CB] stroke-[1.8]"
                    />
                  ) : (
                    <img
                      src={cat.imageUrl}
                      alt={cat.label}
                      loading={idx < 5 ? 'eager' : 'lazy'}
                      decoding="async"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedCategoryIds((prev) =>
                          prev[cat.id] ? prev : { ...prev, [cat.id]: true }
                        )
                      }
                      className={`relative z-20 mt-[1px] h-[47px] w-[58px] shrink-0 select-none bg-transparent object-contain object-bottom ${
                        cat.isPng
                          ? 'drop-shadow-[0_2px_3px_rgba(30,16,53,0.10)]'
                          : 'rounded-md'
                      }`}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </section>

        {/* E. TODAY'S DEALS (Live Countdown + Real Products + Add to Cart) */}
        <section
          aria-labelledby="mobile-deals-heading"
          className="px-3 pt-2 pb-2"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2
              id="mobile-deals-heading"
              className="flex items-center gap-1.5 text-[15.5px] font-extrabold tracking-tight text-[#1E1035]"
            >
              <Zap
                aria-hidden="true"
                className="h-[17px] w-[17px] shrink-0 fill-[#FF4D8D] text-[#FF4D8D]"
              />
              <span>Today&apos;s Deals</span>
            </h2>

            <span className="inline-flex items-center rounded-full bg-[#FFEAF2] px-2.5 py-0.5 text-[10.5px] font-extrabold tabular-nums text-[#C81E68] ring-1 ring-[#FF4D8D]/20">
              Ends in {dealCountdown}
            </span>
          </div>

          {productsLoading ? (
            <div className="grid grid-cols-2 gap-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white p-2"
                >
                  <div className="aspect-square animate-pulse rounded-xl bg-[#F4EBFF]" />
                  <div className="mt-2 space-y-1.5">
                    <div className="h-3.5 w-4/5 animate-pulse rounded bg-[#F4EBFF]" />
                    <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#F4EBFF]" />
                    <div className="mt-2 h-8 w-full animate-pulse rounded-xl bg-[#F4EBFF]" />
                  </div>
                </div>
              ))}
            </div>
          ) : dealProducts.length === 0 ? (
            <div className="rounded-2xl border border-[#EBD8FF] bg-[#FAF6FF] px-4 py-8 text-center">
              <p className="text-[13px] font-bold text-[#2B0B4E]">
                {t('catalogEmptyTitle')}
              </p>
              <p className="mt-1 text-[11.5px] text-[#685782]">
                {t('catalogEmptyDesc')}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {dealProducts.slice(0, visibleCount).map((product, idx) => {
                  const saved = isWishlisted(product.id);
                  const compareAt = product.compareAtPriceInr ?? 0;
                  const hasDiscount = compareAt > product.priceInr;
                  const discountPercent = hasDiscount
                    ? Math.round(((compareAt - product.priceInr) / compareAt) * 100)
                    : 0;
                  const displayName = localizeEntity(
                    product.name,
                    'name',
                    product.translations
                  );

                  return (
                    <article
                      key={product.id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white p-1.5 shadow-[0_4px_14px_-10px_rgba(106,17,203,0.16)]"
                    >
                      <div className="relative overflow-hidden rounded-xl bg-[#FAF6FF]">
                        <Link to={`/product/${product.slug}`} className="block">
                          <ProductImage
                            src={product.images[0]}
                            alt={displayName}
                            aspectClass="aspect-[5/4]"
                            fit="contain"
                            priority={idx < 2}
                          />
                        </Link>

                        {discountPercent > 0 && (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-[#FF4D8D] px-1.5 py-[2px] text-[9px] font-extrabold leading-none text-white shadow-xs">
                            {discountPercent}% OFF
                          </span>
                        )}

                        <div className="absolute right-1.5 top-1.5 flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => handleWishlistToggle(product.id)}
                            aria-label={
                              saved ? t('removeFromWishlist') : t('saveToWishlist')
                            }
                            className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow-xs ring-1 ring-[#EBD8FF]/80 transition-transform active:scale-90"
                          >
                            <Heart
                              className={`h-3.5 w-3.5 ${
                                saved
                                  ? 'fill-[#FF4D8D] text-[#FF4D8D]'
                                  : 'stroke-[2.1] text-[#4B148C]'
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              openProductShare(product);
                            }}
                            aria-label={`${t('share')} ${displayName}`}
                            className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#6A11CB] shadow-xs ring-1 ring-[#EBD8FF]/80 transition-transform active:scale-90"
                          >
                            <Share2 className="h-3 w-3 stroke-[2.1]" />
                          </button>
                        </div>
                      </div>

                      <Link
                        to={`/product/${product.slug}`}
                        className="block px-0.5 pt-1.5 pb-0.5"
                      >
                        <h3 className="line-clamp-2 text-[11.5px] font-bold leading-[1.22] text-[#1E1035]">
                          {displayName}
                        </h3>

                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="text-[13px] font-extrabold tabular-nums text-[#6A11CB]">
                            {formatInr(product.priceInr)}
                          </span>
                          {hasDiscount && (
                            <span className="text-[10.5px] font-medium tabular-nums text-[#8B7AA0] line-through">
                              {formatInr(compareAt)}
                            </span>
                          )}
                        </div>
                      </Link>
                    </article>
                  );
                })}
              </div>

              {dealProducts.length > visibleCount && (
                <div className="mt-2.5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 12)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[#DFC4FF] bg-white px-5 text-xs font-extrabold text-[#6A11CB] shadow-xs transition-colors hover:bg-[#FAF5FF] active:scale-95"
                  >
                    <span>
                      {t('viewAll')} ({dealProducts.length - visibleCount}+)
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Accurate Delivery Location Modal (Priority 1 Saved Addresses / 2 GPS / 3 Manual PIN) */}
      {locationPopupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-location-permission-title"
        >
          <div
            className="fixed inset-0 bg-[#1E1035]/50 backdrop-blur-xs"
            onClick={() => setLocationPopupOpen(false)}
          />
          <div className="relative z-10 max-h-[85dvh] w-full max-w-[360px] overflow-y-auto rounded-3xl border border-[#EFE3FF] bg-white px-4 pt-4 pb-5 shadow-[0_24px_54px_-16px_rgba(43,11,78,0.45)]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3E8FF] text-[#6A11CB]">
                  <MapPin className="h-4 w-4 stroke-[2.2]" />
                </div>
                <h3
                  id="mobile-location-permission-title"
                  className="text-[15px] font-extrabold tracking-tight text-[#1E1035]"
                >
                  Delivery Location
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLocationPopupOpen(false)}
                aria-label="Close delivery location dialog"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#F6EEFF] text-[#6A11CB] active:bg-[#EAD9FF]"
              >
                <X className="h-3.5 w-3.5 stroke-[2.4]" />
              </button>
            </div>

            <DeliveryLocationEditorPanel
              currentLocation={deliveryLocation}
              status={locationStatus}
              errorCode={locationErrorCode}
              errorMessage={locationErrorMessage}
              savedAddressEntries={savedAddressEntries}
              onRequestGps={() => requestCurrentLocation(true)}
              onLookupPincode={lookupManualPincode}
              onConfirmPincode={confirmManualPincode}
              onSelectSavedAddress={selectSavedAddress}
              onApplied={() => setLocationPopupOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
