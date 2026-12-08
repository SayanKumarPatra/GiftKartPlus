import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gift,
  MapPin,
  PackageCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { ProductImage } from '../ui/ProductImage';
import { DeliveryLocationEditorPanel } from './DeliveryLocationEditorPanel';
import {
  HomeCategoryProductSections,
  HomeTodaysDealsSection,
} from './HomeProductShowcase';
import {
  useCategories,
  useProductReviews,
  useProducts,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import { buildPopulatedCategoryGroups } from '../../utils/storefrontHelpers';
import { useLanguage } from '../../context/LanguageContext';

/* ============================================================================
 * 0. DESKTOP DELIVERY LOCATION BAR (Kept exported for backward compatibility)
 * ========================================================================== */
export function DesktopDeliveryLocationBar() {
  const { data: settings } = useStoreSettings();
  const {
    location: deliveryLocation,
    locationLabel,
    status,
    errorCode,
    errorMessage,
    gpsAddressHint,
    serviceability,
    savedAddressEntries,
    requestCurrentLocation,
    lookupManualPincode,
    confirmManualPincode,
    selectSavedAddress,
  } = useDeliveryLocation(settings?.deliveryZones);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div className="bg-white pt-2 pb-0.5">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between px-6 xl:px-8">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
            aria-label="Select delivery location"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] text-[#1E1035] transition-colors hover:bg-[#FAF5FF]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
            <span className="text-[#594A6B]">Deliver to</span>
            <span className="font-bold text-[#1E1035]">
              {status === 'detecting' && !locationLabel
                ? 'Detecting location...'
                : locationLabel || 'Select Location'}
            </span>
            {serviceability.serviceable && (
              <span className="text-[11px] font-bold text-[#008C1E]">
                · Delivery Available
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#594A6B] transition-transform duration-150 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 top-full z-40 mt-1 max-h-[min(78vh,560px)] w-[360px] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#EBD8FF] bg-white p-3.5 shadow-xl shadow-[#2B0B4E]/15">
              <DeliveryLocationEditorPanel
                compact
                currentLocation={deliveryLocation}
                status={status}
                errorCode={errorCode}
                errorMessage={errorMessage}
                gpsAddressHint={gpsAddressHint}
                savedAddressEntries={savedAddressEntries}
                onRequestGps={() => requestCurrentLocation(true)}
                onLookupPincode={lookupManualPincode}
                onConfirmPincode={confirmManualPincode}
                onSelectSavedAddress={selectSavedAddress}
                onApplied={() => setDropdownOpen(false)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. DESKTOP PROMOTIONAL HERO BANNER CAROUSEL + CLEAN STORE HIGHLIGHTS STRIP
 * ========================================================================== */
export function HeroSliderSection() {
  const { data: settings } = useStoreSettings();
  const { language } = useLanguage();
  const slides = useMemo(() => {
    const source = Array.isArray(settings?.heroSlides) ? settings.heroSlides : [];
    return source
      .filter((s) => s.isActive && Boolean(s.imageUrl))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [settings?.heroSlides]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;

  const goPrev = useCallback(() => {
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const goNext = useCallback(() => {
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  const storeHighlights =
    language === 'bn'
      ? [
          {
            Icon: Sparkles,
            title: 'কাস্টম ফটো ও নাম প্রিন্ট',
            subtitle: 'আপনার পছন্দের ছবি ও বার্তায় তৈরি',
          },
          {
            Icon: Gift,
            title: 'নিরাপদ গিফট প্যাকেজিং',
            subtitle: 'যত্নসহকারে সুরক্ষিত ডেলিভারি প্যাক',
          },
          {
            Icon: PackageCheck,
            title: 'ক্যাশ অন ডেলিভারি',
            subtitle: 'হাতে গিফট পেয়ে টাকা পরিশোধ করুন',
          },
          {
            Icon: Truck,
            title: 'জলচক দ্রুত ডেলিভারি',
            subtitle: 'বিশ্বস্ত ও সময়মতো হোম ডেলিভারি',
          },
        ]
      : [
          {
            Icon: Sparkles,
            title: 'Custom Photo & Name Print',
            subtitle: 'Personalized with your photo & note',
          },
          {
            Icon: Gift,
            title: 'Safe Gift-Ready Packaging',
            subtitle: 'Carefully cushioned & inspected',
          },
          {
            Icon: PackageCheck,
            title: 'Cash on Delivery Available',
            subtitle: 'Pay conveniently at your doorstep',
          },
          {
            Icon: Truck,
            title: 'Fast Local Delivery',
            subtitle: 'Fulfilled with care in Jalchak',
          },
        ];

  return (
    <section aria-label="Promotional Banners" className="bg-white pt-5 pb-3">
      <div className="mx-auto max-w-[1360px] px-6 xl:px-8">
        {slides.length > 0 && (
          <div
            className="group relative overflow-hidden rounded-[22px] border border-[#EAE0F6] bg-[#FAF5FF] shadow-[0_12px_32px_-18px_rgba(43,11,78,0.18)]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            {/* Smooth Horizontal Sliding Track */}
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
            >
              {slides.map((slide, idx) => (
                <Link
                  key={slide.id}
                  to={slide.ctaHref || '/shop'}
                  className="block w-full shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]"
                >
                  <div className="relative h-[300px] w-full xl:h-[360px] 2xl:h-[400px]">
                    <ProductImage
                      src={slide.imageUrl}
                      alt={`${slide.titlePrefix} ${slide.titleHighlight}`.trim() || 'GiftKart Promotional Banner'}
                      aspectClass="h-full w-full"
                      fit="cover"
                      eager={idx === 0}
                      priority={idx === 0}
                    />
                  </div>
                </Link>
              ))}
            </div>

            {/* Subtle Hover Prev/Next Navigation Arrows */}
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous banner"
                  className="absolute left-4 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/90 text-[#1E1035] opacity-0 shadow-md backdrop-blur-sm transition-all duration-150 hover:bg-white hover:text-[#6A11CB] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB] group-hover:opacity-100"
                >
                  <ChevronLeft className="h-5 w-5 stroke-[2.2]" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next banner"
                  className="absolute right-4 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/90 text-[#1E1035] opacity-0 shadow-md backdrop-blur-sm transition-all duration-150 hover:bg-white hover:text-[#6A11CB] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB] group-hover:opacity-100"
                >
                  <ChevronRight className="h-5 w-5 stroke-[2.2]" />
                </button>

                {/* Refined Bottom Pagination Indicators */}
                <div className="absolute bottom-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#1E1035]/35 px-3 py-1.5 backdrop-blur-sm">
                  {slides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`Go to banner ${idx + 1}`}
                      className={`h-1.5 cursor-pointer rounded-full transition-all duration-200 ${
                        idx === safeIndex
                          ? 'w-7 bg-[#FF4D8D]'
                          : 'w-1.5 bg-white/80 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Clean Unboxed Storefront Highlights Strip */}
        <div className="mt-5 grid grid-cols-4 divide-x divide-[#EFE5FA] rounded-2xl border border-[#EFE5FA] bg-[#FCFAFF] py-3.5">
          {storeHighlights.map(({ Icon, title, subtitle }) => (
            <div
              key={title}
              className="flex items-center gap-3 px-4 xl:px-5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#6A11CB] ring-1 ring-[#EFE5FA]">
                <Icon className="h-[19px] w-[19px] stroke-[2]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold text-[#1E1035]">
                  {title}
                </p>
                <p className="truncate text-[11.5px] font-medium text-[#685782]">
                  {subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 2. DESKTOP SHOP BY CATEGORY (Open-Air Floating Artwork Echoing Mobile DNA)
 * ========================================================================== */
export function ShopByCategorySection() {
  const { data: categories } = useCategories();
  const { data: products } = useProducts();
  const { t, translateCategory } = useLanguage();

  const categoryGroups = useMemo(
    () => buildPopulatedCategoryGroups(categories, products),
    [categories, products]
  );

  if (categoryGroups.length === 0) return null;

  return (
    <section
      aria-labelledby="desktop-shop-by-category"
      className="bg-white py-7"
    >
      <div className="mx-auto max-w-[1360px] px-6 xl:px-8">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2
              id="desktop-shop-by-category"
              className="font-display text-[22px] font-extrabold tracking-tight text-[#181028]"
            >
              {t('shopByCategory')}
            </h2>
            <p className="mt-0.5 text-[13px] font-medium text-[#685782]">
              {t('browseOurCuratedCategories')}
            </p>
          </div>
          <Link
            to="/categories"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#6A11CB] transition-colors duration-150 hover:text-[#FF4D8D]"
          >
            <span>{t('viewAll')}</span>
            <ArrowRight className="h-4 w-4 stroke-[2.3]" />
          </Link>
        </div>

        <div className="grid grid-cols-5 gap-x-5 gap-y-6">
          {categoryGroups.map((group) => {
            const localizedLabel = translateCategory(group.label);
            return (
              <Link
                key={group.id}
                to={
                  group.isAllGifts
                    ? '/categories?cat=all-gifts'
                    : `/categories?cat=${encodeURIComponent(group.slug)}`
                }
                className="group flex flex-col items-center rounded-2xl border border-[#F0E6FA] bg-white px-4 py-4 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6A11CB]/35 hover:bg-[#FDFBFF] hover:shadow-[0_12px_26px_-16px_rgba(106,17,203,0.22)]"
              >
                {/* Floating Category Artwork Pedestal (Matching Mobile Reference) */}
                <div className="relative flex h-[92px] w-[92px] items-center justify-center rounded-[22px] bg-[#F8F3FF] p-2 transition-colors duration-200 group-hover:bg-[#FFF0F7] xl:h-[104px] xl:w-[104px]">
                  {group.isPngArtwork ? (
                    <img
                      src={group.artworkUrl}
                      alt={localizedLabel}
                      loading="lazy"
                      className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(43,11,78,0.08)] transition-transform duration-200 group-hover:scale-108"
                    />
                  ) : (
                    <ProductImage
                      src={group.artworkUrl}
                      alt={localizedLabel}
                      aspectClass="h-full w-full rounded-xl"
                      zoomOnHover
                    />
                  )}
                </div>

                <span className="mt-3 line-clamp-2 text-[13.5px] font-bold leading-snug text-[#1E1035] transition-colors group-hover:text-[#6A11CB]">
                  {localizedLabel}
                </span>
                <span className="mt-0.5 text-[11.5px] font-medium tabular-nums text-[#7C6997]">
                  {group.products.length}{' '}
                  {group.products.length === 1 ? t('item') : t('items')}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 3. DESKTOP TODAY'S DEALS (Tailored Hairline Divider Grid, Uncropped Images)
 * ========================================================================== */
export function TrendingGiftsSection() {
  const { data: products, isLoading } = useProducts();
  const { data: reviews } = useProductReviews();

  return (
    <HomeTodaysDealsSection
      products={products}
      reviews={reviews}
      isLoading={isLoading}
      maxItems={5}
      variant="desktop"
    />
  );
}

/* ============================================================================
 * 4. DESKTOP CATEGORY-WISE PRODUCT SECTIONS
 * ========================================================================== */
export function ProductListingSection() {
  const { data: products, isLoading } = useProducts();
  const { data: categories } = useCategories();
  const { data: reviews } = useProductReviews();

  return (
    <HomeCategoryProductSections
      categories={categories}
      products={products}
      reviews={reviews}
      isLoading={isLoading}
      variant="desktop"
    />
  );
}
