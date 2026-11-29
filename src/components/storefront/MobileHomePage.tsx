import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gift,
  Heart,
  MapPin,
  Mic,
  Search,
  Share2,
  ShoppingCart,
  X,
  Zap,
} from 'lucide-react';
import {
  useCategories,
  useProducts,
  usePublishedMobileAnimation,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProductImage } from '../ui/ProductImage';
import { formatInr } from '../../utils/format';
import {
  buildStorefrontCategoryGroups,
  isProductPersonalized,
} from '../../utils/storefrontHelpers';
import { openProductShare } from './ProductShareModal';
import {
  MobileAnimatedHero,
  resolveActiveMobileAnimation,
} from './MobileAnimatedHero';
import type { MobileBannerMode, Product } from '../../types';
import giftWrapHandsImg from '../../assets/images/mobile_gift_wrap_hands_1795934761907.jpg';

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

const DELIVERY_LOCATION_STORAGE_KEY = 'giftkart:mobile_delivery_city';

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
  const { addToCart, toggleWishlist, isWishlisted } = useCart();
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
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(DELIVERY_LOCATION_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // Ignore storage access errors
    }
    return 'Durgapur, WB';
  });

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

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

  const deliveryCityOptions = useMemo(() => {
    const options = new Set<string>(['Durgapur, WB']);
    if (customerAccount?.defaultCity?.trim()) {
      const city = customerAccount.defaultCity.trim();
      options.add(city.includes(',') ? city : `${city}, WB`);
    }
    for (const zone of settings?.deliveryZones ?? []) {
      if (!zone.isActive) continue;
      const stateShort =
        zone.state.trim().toLowerCase() === 'west bengal'
          ? 'WB'
          : zone.state.trim();
      options.add(`${zone.name.trim()}, ${stateShort}`);
    }
    return Array.from(options);
  }, [customerAccount?.defaultCity, settings?.deliveryZones]);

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

  function handleSelectCity(city: string) {
    setSelectedCity(city);
    setLocationPickerOpen(false);
    try {
      window.localStorage.setItem(DELIVERY_LOCATION_STORAGE_KEY, city);
    } catch {
      // Ignore storage errors
    }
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

  function handleQuickAddToCart(product: Product) {
    if (isProductPersonalized(product)) {
      navigate(`/product/${product.slug}`);
      return;
    }
    const defaultVariants: Record<string, string> = {};
    for (const group of product.variants ?? []) {
      if (group.options.length > 0) {
        defaultVariants[group.name] = group.options[0];
      }
    }
    addToCart(product, { quantity: 1, selectedVariants: defaultVariants });
    setAddedProductId(product.id);
    window.setTimeout(() => {
      setAddedProductId((current) => (current === product.id ? null : current));
    }, 1500);
  }

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-white pb-4">
      {/* =====================================================================
          TOP ZONE: AUTOMATICALLY SWITCHES BETWEEN MODE 1 (LIGHT) & MODE 2 (PURPLE)
          - Mode 1 (SLIDING_BANNER): Clean White Background + Traditional Slider
          - Mode 2 (ANIMATED_HERO): Continuous Deep Purple Gradient + 3D Hero
            with STRICTLY FLAT STRAIGHT BOTTOM EDGE transitioning to White
         ===================================================================== */}
      <div
        className={isAnimatedHero ? 'w-full text-white' : 'w-full bg-white text-[#1E1B3A]'}
        style={
          isAnimatedHero
            ? {
                background:
                  'linear-gradient(180deg, #3B0778 0%, #580FB8 42%, #3D087D 82%, #2B0464 100%)',
              }
            : undefined
        }
      >
        {/* A. Delivery Location Row */}
        <div className="px-3 pt-1 pb-1.5">
          <button
            type="button"
            onClick={() => setLocationPickerOpen(true)}
            aria-label="Select delivery location"
            className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-lg px-0.5 text-[12.5px] transition-opacity active:opacity-80 ${
              isAnimatedHero ? 'text-white' : 'text-[#1E1B3A]'
            }`}
          >
            <MapPin
              className={`h-3.5 w-3.5 shrink-0 ${
                isAnimatedHero ? 'text-[#FF6DA3]' : 'text-[#FF4D8D]'
              }`}
            />
            <span className={isAnimatedHero ? 'text-[#EBD8FF]' : 'text-[#594A6B]'}>
              Deliver to
            </span>
            <span className="font-bold">{selectedCity}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 ${
                isAnimatedHero ? 'text-[#EBD8FF]' : 'text-[#594A6B]'
              }`}
            />
          </button>
        </div>

        {/* B. White Pill Search Bar + Working Voice Microphone */}
        <section
          aria-label="Search gifts"
          className={isAnimatedHero ? 'px-3 pb-1.5' : 'px-3 pb-2.5'}
        >
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            className={`flex h-[42px] w-full items-center gap-2 rounded-full bg-white px-3.5 transition-shadow focus-within:ring-2 focus-within:ring-[#6A11CB]/50 ${
              isAnimatedHero
                ? 'shadow-[0_8px_22px_-8px_rgba(18,3,42,0.55)] ring-1 ring-white/40'
                : 'border border-[#E5D8F6] shadow-[0_4px_14px_-8px_rgba(106,17,203,0.16)]'
            }`}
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
            <p
              className={`mt-1.5 px-2 text-[11px] font-semibold ${
                isAnimatedHero ? 'text-[#FFD6E7]' : 'text-[#6A11CB]'
              }`}
            >
              Listening... speak a gift name (e.g. Coffee Mug, Photo Frame)
            </p>
          )}
          {voiceFeedback && (
            <p
              className={`mt-1.5 px-2 text-[11px] font-medium ${
                isAnimatedHero ? 'text-[#EBD8FF]' : 'text-[#685782]'
              }`}
            >
              {voiceFeedback}
            </p>
          )}
        </section>

        {/* C. MUTUALLY EXCLUSIVE BANNER PRESENTATION (NEVER BOTH AT ONCE!) */}
        {isAnimatedHero ? (
          <MobileAnimatedHero animation={activeMobileAnimation} />
        ) : (
          <section aria-label="Promotional offers" className="px-3 pt-0.5 pb-3">
            {heroEntries.length > 0 ? (
              <>
                <div
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  className="relative aspect-[2.15/1] w-full overflow-hidden rounded-2xl bg-[#F6EEFF] shadow-[0_10px_24px_-12px_rgba(106,17,203,0.28)] ring-1 ring-[#EFE3FF]"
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

                  {/* Manual Left / Right Navigation Arrows */}
                  {slideCount > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          jumpToSlide((safeSlideIndex - 1 + slideCount) % slideCount)
                        }
                        aria-label="Previous banner"
                        className="absolute left-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#2B0B4E]/65 text-white shadow-sm backdrop-blur-xs transition-transform active:scale-90"
                      >
                        <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToSlide((safeSlideIndex + 1) % slideCount)}
                        aria-label="Next banner"
                        className="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#2B0B4E]/65 text-white shadow-sm backdrop-blur-xs transition-transform active:scale-90"
                      >
                        <ChevronRight className="h-4 w-4 stroke-[2.5]" />
                      </button>
                    </>
                  )}
                </div>

                {/* Pagination Dots cleanly below banner (matches Reference Image Mode 1) */}
                {slideCount > 1 && (
                  <div className="mt-2.5 flex items-center justify-center gap-1.5">
                    {heroEntries.map((entry, idx) => (
                      <button
                        key={entry.id}
                        type="button"
                        aria-label={`View banner ${idx + 1}`}
                        onClick={() => jumpToSlide(idx)}
                        className={`block cursor-pointer rounded-full transition-all duration-300 ${
                          idx === safeSlideIndex
                            ? 'h-2 w-5 bg-[#6A11CB]'
                            : 'h-2 w-2 bg-[#D6C6EC]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <Link
                to="/shop"
                className="flex aspect-[2.15/1] w-full flex-col justify-center rounded-2xl bg-gradient-to-r from-[#FFF0F6] via-[#FCE6F3] to-[#F2E6FF] px-5 shadow-[0_8px_20px_-12px_rgba(106,17,203,0.22)] ring-1 ring-[#EBD8FF]"
              >
                <p className="text-[19px] font-black leading-tight text-[#4B148C]">
                  Special Gift Collection
                </p>
                <p className="mt-1 text-[12px] font-semibold text-[#5E4A75]">
                  For Your Loved Ones
                </p>
                <span className="mt-3 inline-flex w-fit items-center gap-1 rounded-full bg-[#6A11CB] px-3.5 py-1.5 text-[11.5px] font-extrabold text-white">
                  <span>Shop Now</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            )}
          </section>
        )}
      </div>

      {/* =====================================================================
          UNIFIED WHITE CONTENT ZONE (IDENTICAL IN BOTH MODES)
          1. Shop by Category (5 Columns × 2 Rows = 10 Official Categories)
          2. Gift Wrapping Available! Banner
          3. Today's Deals (Live Countdown + Real DB Products + Add to Cart)
         ===================================================================== */}
      <div className="bg-white">
        {/* D. SHOP BY CATEGORY (5-Column Mobile Grid — 10 Official Categories) */}
        <section aria-labelledby="mobile-categories-heading" className="px-3 pt-3.5 pb-2">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-1 rounded-full bg-gradient-to-b from-[#FF4D8D] to-[#6A11CB]"
              />
              <h2
                id="mobile-categories-heading"
                className="text-[16px] font-extrabold tracking-tight text-[#1E1035]"
              >
                Shop by Category
              </h2>
            </div>

            <Link
              to="/categories"
              className="inline-flex min-h-[32px] items-center gap-0.5 text-[12.5px] font-bold text-[#6A11CB] transition-opacity active:opacity-75"
            >
              <span>{t('viewAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 stroke-[2.3]" />
            </Link>
          </div>

          <div className="grid grid-cols-5 gap-x-1.5 gap-y-3">
            {allMobileCategories.map((cat, idx) => (
              <Link
                key={cat.id}
                to={cat.to}
                className="group flex flex-col items-center text-center transition-transform duration-150 active:scale-95"
              >
                <div className="flex aspect-square w-full max-w-[60px] items-center justify-center overflow-hidden rounded-xl bg-[#F9F4FF] p-1.5 ring-1 ring-[#F1E6FF]">
                  <img
                    src={cat.imageUrl}
                    alt={cat.label}
                    loading={idx < 10 ? 'eager' : 'lazy'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain drop-shadow-[0_3px_6px_rgba(43,11,78,0.12)]"
                  />
                </div>
                <span className="mt-1.5 line-clamp-2 w-full text-[10px] font-semibold leading-[1.18] text-[#1E1B3A] min-[390px]:text-[10.5px]">
                  {cat.label}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* E. GIFT WRAPPING AVAILABLE! PROMO BANNER */}
        <section aria-label="Gift wrapping service" className="px-3 pt-2.5 pb-2">
          <Link
            to="/shop"
            className="group flex min-h-[82px] w-full items-center justify-between overflow-hidden rounded-2xl border border-[#EBD8FF] bg-gradient-to-r from-[#F4EBFF] via-[#FCF4FF] to-[#FFE7F1] shadow-[0_6px_18px_-12px_rgba(106,17,203,0.22)] transition-transform duration-150 active:scale-[0.99]"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-3 pr-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#6A11CB] shadow-xs ring-1 ring-[#EBD8FF]">
                <Gift className="h-5 w-5 stroke-[2.1]" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[13.5px] font-extrabold leading-snug text-[#4B148C] min-[390px]:text-[14.5px]">
                  Gift Wrapping Available!
                </h2>
                <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-[1.3] text-[#4E3D66]">
                  Make your gift more special with premium wrapping.
                </p>
              </div>
            </div>

            <div className="relative h-[84px] w-[108px] shrink-0 overflow-hidden min-[390px]:w-[120px]">
              <img
                src={giftWrapHandsImg}
                alt="Premium pink and purple gift wrapping"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-[42%_26%]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#FDEBF4] to-transparent"
              />
            </div>
          </Link>
        </section>

        {/* F. TODAY'S DEALS (Live Countdown + Real Products + Add to Cart) */}
        <section
          aria-labelledby="mobile-deals-heading"
          className="px-3 pt-3 pb-3"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2
              id="mobile-deals-heading"
              className="flex items-center gap-1.5 text-[16px] font-extrabold tracking-tight text-[#1E1035]"
            >
              <Zap
                aria-hidden="true"
                className="h-[18px] w-[18px] shrink-0 fill-[#FF4D8D] text-[#FF4D8D]"
              />
              <span>Today&apos;s Deals</span>
            </h2>

            <span className="inline-flex items-center rounded-full bg-[#FFEAF2] px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-[#C81E68] ring-1 ring-[#FF4D8D]/20">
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
              <div className="grid grid-cols-2 gap-2.5">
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
                  const isAdded = addedProductId === product.id;

                  return (
                    <article
                      key={product.id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white p-2 shadow-[0_6px_16px_-10px_rgba(106,17,203,0.16)]"
                    >
                      <div className="relative overflow-hidden rounded-xl bg-[#FAF6FF]">
                        <Link to={`/product/${product.slug}`} className="block">
                          <ProductImage
                            src={product.images[0]}
                            alt={displayName}
                            aspectClass="aspect-square"
                            priority={idx < 2}
                          />
                        </Link>

                        {discountPercent > 0 && (
                          <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-[#FF4D8D] px-2 py-[3px] text-[9.5px] font-extrabold leading-none text-white shadow-xs">
                            {discountPercent}% OFF
                          </span>
                        )}

                        <div className="absolute right-1.5 top-1.5 flex flex-col gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleWishlistToggle(product.id)}
                            aria-label={
                              saved ? t('removeFromWishlist') : t('saveToWishlist')
                            }
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow-xs ring-1 ring-[#EBD8FF]/80 transition-transform active:scale-90"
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
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#6A11CB] shadow-xs ring-1 ring-[#EBD8FF]/80 transition-transform active:scale-90"
                          >
                            <Share2 className="h-3.5 w-3.5 stroke-[2.1]" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col justify-between pt-2">
                        <Link to={`/product/${product.slug}`} className="block">
                          <h3 className="line-clamp-2 min-h-[32px] text-[12px] font-bold leading-[1.3] text-[#1E1035]">
                            {displayName}
                          </h3>

                          <div className="mt-1.5 flex items-baseline gap-1.5">
                            <span className="text-[14px] font-extrabold tabular-nums text-[#6A11CB]">
                              {formatInr(product.priceInr)}
                            </span>
                            {hasDiscount && (
                              <span className="text-[11px] font-medium tabular-nums text-[#8B7AA0] line-through">
                                {formatInr(compareAt)}
                              </span>
                            )}
                          </div>
                        </Link>

                        <button
                          type="button"
                          onClick={() => handleQuickAddToCart(product)}
                          className={`mt-2 flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11.5px] font-extrabold transition-all duration-150 active:scale-95 ${
                            isAdded
                              ? 'bg-emerald-600 text-white'
                              : 'bg-gradient-to-r from-[#6A11CB] to-[#8C24E3] text-white shadow-[0_6px_14px_-8px_rgba(106,17,203,0.65)]'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="h-3.5 w-3.5 stroke-[2.6]" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <ShoppingCart className="h-3.5 w-3.5 stroke-[2.2]" />
                              <span>
                                {isProductPersonalized(product)
                                  ? 'Customize'
                                  : 'Add to Cart'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {dealProducts.length > visibleCount && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 12)}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-[#DFC4FF] bg-white px-5 text-xs font-extrabold text-[#6A11CB] shadow-xs transition-colors hover:bg-[#FAF5FF] active:scale-95"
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

      {/* Clean Bottom Sheet for Delivery Location Selection */}
      {locationPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Choose delivery location"
        >
          <div
            className="fixed inset-0 bg-[#1E1035]/45 backdrop-blur-xs"
            onClick={() => setLocationPickerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[480px] rounded-t-3xl bg-white px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#DFD2F2]" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[15px] font-extrabold text-[#1E1035]">
                Choose Delivery Location
              </h3>
              <button
                type="button"
                onClick={() => setLocationPickerOpen(false)}
                aria-label="Close location picker"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F5ECFF] text-[#6A11CB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {deliveryCityOptions.map((city) => {
                const active = city === selectedCity;
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => handleSelectCity(city)}
                    className={`flex min-h-[46px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 text-left text-[13px] font-bold transition-colors ${
                      active
                        ? 'border-[#6A11CB] bg-[#F5ECFF] text-[#6A11CB]'
                        : 'border-[#EFE3FF] bg-white text-[#1E1B3A] active:bg-[#FAF6FF]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-[#FF4D8D]" />
                      <span>{city}</span>
                    </span>
                    {active && <Check className="h-4 w-4 text-[#6A11CB]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
