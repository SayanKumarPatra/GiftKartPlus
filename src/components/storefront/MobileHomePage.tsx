import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Heart,
  LocateFixed,
  MapPin,
  Mic,
  RefreshCw,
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
  const { data: settings, refresh: refreshSettings } = useStoreSettings();
  const { data: publishedAnimation, refresh: refreshPublishedAnimation } =
    usePublishedMobileAnimation();
  const { data: categories, refresh: refreshCategories } = useCategories();
  const {
    data: products,
    isLoading: productsLoading,
    refresh: refreshProducts,
  } = useProducts();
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
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const {
    locationLabel,
    status: locationStatus,
    matchedZone,
    requestCurrentLocation,
  } = useDeliveryLocation(settings?.deliveryZones);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const locationPopupOpenRef = useRef(false);
  locationPopupOpenRef.current = locationPopupOpen;

  const refreshCallbacksRef = useRef({
    refreshSettings,
    refreshPublishedAnimation,
    refreshCategories,
    refreshProducts,
  });
  refreshCallbacksRef.current = {
    refreshSettings,
    refreshPublishedAnimation,
    refreshCategories,
    refreshProducts,
  };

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

  // Mobile Homescreen ONLY: Pull-to-Refresh gesture + Refresh Sound on every pull
  useEffect(() => {
    preloadRefreshSound();

    const prevHtmlOverscroll = document.documentElement.style.overscrollBehaviorY;
    const prevBodyOverscroll = document.body.style.overscrollBehaviorY;
    // Contain browser-native hard reload on Mobile Home so our custom PTR & audio play cleanly
    document.documentElement.style.overscrollBehaviorY = 'contain';
    document.body.style.overscrollBehaviorY = 'contain';

    const PULL_THRESHOLD = 58;
    const MAX_PULL = 92;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let pulling = false;

    const getScrollTop = () =>
      window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

    const handlePtrTouchStart = (e: TouchEvent) => {
      unlockRefreshSound();

      if (
        e.touches.length !== 1 ||
        isRefreshingRef.current ||
        locationPopupOpenRef.current ||
        Boolean(document.querySelector('[role="dialog"]'))
      ) {
        tracking = false;
        pulling = false;
        return;
      }

      if (getScrollTop() > 1) {
        tracking = false;
        pulling = false;
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      pulling = false;
    };

    const handlePtrTouchMove = (e: TouchEvent) => {
      if (!tracking || isRefreshingRef.current || e.touches.length !== 1) return;

      if (getScrollTop() > 1) {
        tracking = false;
        pulling = false;
        if (pullDistanceRef.current !== 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!pulling) {
        // Preserve horizontal swipes (e.g. Sliding Banner) and normal upward scroll
        if (dy < 0 || (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy))) {
          tracking = false;
          return;
        }
        if (dy > 10 && dy > Math.abs(dx) * 1.35) {
          pulling = true;
        } else {
          return;
        }
      }

      if (pulling) {
        if (dy <= 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
          return;
        }
        if (e.cancelable) {
          e.preventDefault();
        }
        const damped = Math.min(MAX_PULL, Math.round((dy - 10) * 0.48));
        pullDistanceRef.current = damped;
        setPullDistance(damped);
      }
    };

    const finishPull = () => {
      if (!tracking) return;
      const shouldRefresh = pulling && pullDistanceRef.current >= PULL_THRESHOLD;
      tracking = false;
      pulling = false;

      if (!shouldRefresh) {
        if (pullDistanceRef.current !== 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
        return;
      }

      // Play refresh sound synchronously inside touchend user gesture — works every single time
      playRefreshSound();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore unsupported vibration
        }
      }

      isRefreshingRef.current = true;
      setIsRefreshing(true);
      pullDistanceRef.current = 54;
      setPullDistance(54);

      const {
        refreshSettings: refSettings,
        refreshPublishedAnimation: refAnim,
        refreshCategories: refCats,
        refreshProducts: refProds,
      } = refreshCallbacksRef.current;

      const minVisualDelay = new Promise<void>((resolve) => {
        window.setTimeout(resolve, 650);
      });

      void Promise.allSettled([
        refSettings(),
        refAnim(),
        refCats(),
        refProds(),
        minVisualDelay,
      ]).finally(() => {
        isRefreshingRef.current = false;
        setIsRefreshing(false);
        pullDistanceRef.current = 0;
        setPullDistance(0);
      });
    };

    window.addEventListener('touchstart', handlePtrTouchStart, { passive: true });
    window.addEventListener('touchmove', handlePtrTouchMove, { passive: false });
    window.addEventListener('touchend', finishPull, { passive: true });
    window.addEventListener('touchcancel', finishPull, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handlePtrTouchStart);
      window.removeEventListener('touchmove', handlePtrTouchMove);
      window.removeEventListener('touchend', finishPull);
      window.removeEventListener('touchcancel', finishPull);
      document.documentElement.style.overscrollBehaviorY = prevHtmlOverscroll;
      document.body.style.overscrollBehaviorY = prevBodyOverscroll;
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

  // Real active categories (10 official categories displayed in 5-column × 2-row grid)
  const allMobileCategories = useMemo(
    () =>
      buildStorefrontCategoryGroups(categories, products)
        .slice(0, 10)
        .map((group) => ({
          id: group.id,
          label: translateCategory(group.label),
          to: group.isAllGifts
            ? '/shop'
            : `/category/${encodeURIComponent(group.slug)}`,
          imageUrl: group.artworkUrl,
          isPng: group.isPngArtwork,
        })),
    [categories, products, translateCategory]
  );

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

  const pullProgress = Math.min(1, pullDistance / 58);

  return (
    <div className="w-full overflow-x-clip bg-white">
      {/* Mobile Homescreen Pull-to-Refresh Floating Indicator (Zero Layout Shift) */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          aria-live="polite"
          aria-label={isRefreshing ? 'Refreshing GiftKart' : 'Pull down to refresh'}
          className="pointer-events-none fixed left-1/2 top-0 z-50 lg:hidden"
          style={{
            transform: `translate3d(-50%, ${Math.max(12, pullDistance + 10)}px, 0)`,
            opacity: isRefreshing ? 1 : Math.min(1, pullProgress * 1.15),
            transition: isRefreshing ? 'transform 180ms ease-out, opacity 150ms ease' : 'none',
          }}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 shadow-[0_8px_22px_-6px_rgba(106,17,203,0.38)] ring-1 ring-[#EBD8FF] backdrop-blur-md">
            <RefreshCw
              className={`h-[19px] w-[19px] stroke-[2.3] ${
                isRefreshing
                  ? 'animate-spin text-[#FF4D8D]'
                  : pullProgress >= 1
                    ? 'text-[#FF4D8D]'
                    : 'text-[#6A11CB]'
              }`}
              style={
                isRefreshing
                  ? undefined
                  : { transform: `rotate(${Math.round(pullProgress * 220)}deg)` }
              }
            />
          </div>
        </div>
      )}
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
                className="inline-flex min-h-[28px] max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-white/75 px-2.5 py-0.5 text-[12px] text-[#1E1B3A] shadow-[0_2px_10px_-4px_rgba(18,3,42,0.22)] ring-1 ring-white/55 backdrop-blur-md transition-opacity active:opacity-80"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
                <span className="shrink-0 text-[#4F3E64]">Deliver to</span>
                <span className="truncate font-bold">
                  {locationStatus === 'detecting' && !locationLabel
                    ? 'Detecting location...'
                    : locationLabel || 'Select Location'}
                </span>
                {matchedZone && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-[1px] text-[9.5px] font-bold text-emerald-700">
                    Available
                  </span>
                )}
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
              className="inline-flex min-h-[26px] max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-0.5 text-[12px] text-[#1E1B3A] transition-opacity active:opacity-80"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
              <span className="shrink-0 text-[#594A6B]">Deliver to</span>
              <span className="truncate font-bold">
                {locationStatus === 'detecting' && !locationLabel
                  ? 'Detecting location...'
                  : locationLabel || 'Select Location'}
              </span>
              {matchedZone && (
                <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-[1px] text-[9.5px] font-bold text-emerald-700">
                  Available
                </span>
              )}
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
        {/* D. SHOP BY CATEGORY (5-Column Mobile Grid — 10 Official Categories) */}
        <section aria-labelledby="mobile-categories-heading" className="px-3 pt-2 pb-1.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-1 rounded-full bg-gradient-to-b from-[#FF4D8D] to-[#6A11CB]"
              />
              <h2
                id="mobile-categories-heading"
                className="text-[15.5px] font-extrabold tracking-tight text-[#1E1035]"
              >
                Shop by Category
              </h2>
            </div>

            <Link
              to="/categories"
              className="inline-flex min-h-[28px] items-center gap-0.5 text-[12px] font-bold text-[#6A11CB] transition-opacity active:opacity-75"
            >
              <span>{t('viewAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 stroke-[2.3]" />
            </Link>
          </div>

          <div className="grid grid-cols-5 gap-x-1.5 gap-y-2">
            {allMobileCategories.map((cat, idx) => (
              <Link
                key={cat.id}
                to={cat.to}
                className="group flex flex-col items-center text-center transition-transform duration-150 active:scale-95"
              >
                <div className="flex aspect-square w-full max-w-[58px] items-center justify-center overflow-hidden rounded-xl bg-[#F9F4FF] p-1.5 ring-1 ring-[#F1E6FF]">
                  <img
                    src={cat.imageUrl}
                    alt={cat.label}
                    loading={idx < 10 ? 'eager' : 'lazy'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain drop-shadow-[0_3px_6px_rgba(43,11,78,0.12)]"
                  />
                </div>
                <span className="mt-1 line-clamp-2 w-full text-[10px] font-semibold leading-[1.15] text-[#1E1B3A] min-[390px]:text-[10.5px]">
                  {cat.label}
                </span>
              </Link>
            ))}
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

      {/* Professional Native-Style Location Permission Popup (Mobile Only — Zero City List) */}
      {locationPopupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-5 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-location-permission-title"
        >
          <div
            className="fixed inset-0 bg-[#1E1035]/50 backdrop-blur-xs"
            onClick={() => setLocationPopupOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[330px] overflow-hidden rounded-3xl border border-[#EFE3FF] bg-white px-5 pt-5 pb-4 text-center shadow-[0_24px_54px_-16px_rgba(43,11,78,0.45)]">
            <button
              type="button"
              onClick={() => setLocationPopupOpen(false)}
              aria-label="Close location permission dialog"
              className="absolute right-3 top-3 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#F6EEFF] text-[#6A11CB] active:bg-[#EAD9FF]"
            >
              <X className="h-3.5 w-3.5 stroke-[2.4]" />
            </button>

            <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6A11CB] to-[#FF4D8D] text-white shadow-[0_10px_22px_-8px_rgba(106,17,203,0.55)]">
              <MapPin className="h-6 w-6 stroke-[2.2]" />
            </div>

            <h3
              id="mobile-location-permission-title"
              className="mt-3 text-[16px] font-extrabold tracking-tight text-[#1E1035]"
            >
              Allow Location Access
            </h3>

            <p className="mt-1.5 text-[12px] leading-relaxed text-[#5D4C75]">
              Allow GiftKart to detect your current location automatically so we can show accurate delivery availability for your area.
            </p>

            {locationStatus === 'denied' && (
              <p className="mt-2 rounded-xl bg-[#FAF5FF] px-3 py-1.5 text-[11px] font-medium text-[#6A11CB]">
                Location access was previously blocked. Tap Allow below or enable it in your browser settings.
              </p>
            )}

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setLocationPopupOpen(false);
                  requestCurrentLocation(true);
                }}
                className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#8C24E3] px-4 text-[13px] font-extrabold text-white shadow-[0_8px_18px_-8px_rgba(106,17,203,0.65)] transition-transform active:scale-[0.98]"
              >
                <LocateFixed className="h-4 w-4 shrink-0" />
                <span>
                  {locationStatus === 'detecting'
                    ? 'Detecting Location...'
                    : 'Allow Location Access'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLocationPopupOpen(false)}
                className="flex min-h-[36px] w-full cursor-pointer items-center justify-center rounded-xl text-[12px] font-bold text-[#6E5B85] transition-colors active:bg-[#F8F2FF]"
              >
                Not Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
