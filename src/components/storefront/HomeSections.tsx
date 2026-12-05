import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, MapPin } from 'lucide-react';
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
 * 0. DESKTOP DELIVERY LOCATION BAR (Priority 1 Saved / 2 GPS / 3 Manual PIN)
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
      <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 xl:px-8">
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
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                Delivery Available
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
 * 1. DESKTOP PROMOTIONAL HERO BANNER CAROUSEL
 * ========================================================================== */
export function HeroSliderSection() {
  const { data: settings } = useStoreSettings();
  const slides = useMemo(() => {
    const source = Array.isArray(settings?.heroSlides) ? settings.heroSlides : [];
    return source
      .filter((s) => s.isActive && Boolean(s.imageUrl))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [settings?.heroSlides]);

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeSlide = slides[safeIndex];

  if (!activeSlide) return null;

  return (
    <section aria-label="Promotional Banners" className="bg-white pt-1.5 pb-2">
      <div className="mx-auto max-w-[1400px] px-6 xl:px-8">
        <div className="group relative overflow-hidden rounded-2xl border border-[#EBD8FF] bg-[#FAF5FF] shadow-[0_8px_24px_-14px_rgba(106,17,203,0.2)]">
          <Link
            to={activeSlide.ctaHref || '/shop'}
            className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]"
          >
            <div className="relative h-[235px] w-full xl:h-[275px]">
              <ProductImage
                src={activeSlide.imageUrl}
                alt={`${activeSlide.titlePrefix} ${activeSlide.titleHighlight}`.trim()}
                aspectClass="h-full w-full"
                fit="cover"
                eager
                priority
              />
            </div>
          </Link>

          {slides.length > 1 && (
            <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 backdrop-blur-sm">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Go to banner ${idx + 1}`}
                  className={`h-1.5 cursor-pointer rounded-full transition-all ${
                    idx === safeIndex
                      ? 'w-6 bg-[#FF4D8D]'
                      : 'w-1.5 bg-white/75 hover:bg-white'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 2. DESKTOP SHOP BY CATEGORY (All 10 Active Official Categories Synchronized)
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
      className="bg-white py-3.5"
    >
      <div className="mx-auto max-w-[1400px] px-6 xl:px-8">
        <div className="mb-2.5 flex items-end justify-between gap-4">
          <div>
            <h2
              id="desktop-shop-by-category"
              className="font-display text-[20px] font-bold tracking-tight text-[#1E1035]"
            >
              {t('shopByCategory')}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[#685782]">
              {t('browseOurCuratedCategories')}
            </p>
          </div>
          <Link
            to="/categories"
            className="inline-flex items-center gap-1 text-[13px] font-bold text-[#6A11CB] transition-colors hover:text-[#FF4D8D]"
          >
            <span>{t('categories')}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-5 gap-3">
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
                className="group flex flex-col items-center rounded-xl border border-[#EFE4FF] bg-[#FCFAFF] p-3 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6A11CB]/40 hover:bg-white hover:shadow-[0_10px_22px_-12px_rgba(106,17,203,0.22)]"
              >
                <div className="flex h-[74px] w-[74px] items-center justify-center overflow-hidden rounded-xl bg-white p-1.5 shadow-[0_2px_8px_rgba(106,17,203,0.06)]">
                  {group.isPngArtwork ? (
                    <img
                      src={group.artworkUrl}
                      alt={localizedLabel}
                      loading="lazy"
                      className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-108"
                    />
                  ) : (
                    <ProductImage
                      src={group.artworkUrl}
                      alt={localizedLabel}
                      aspectClass="h-full w-full rounded-lg"
                      zoomOnHover
                    />
                  )}
                </div>
                <span className="mt-2.5 line-clamp-2 text-[12.5px] font-bold leading-snug text-[#2B0B4E] group-hover:text-[#6A11CB]">
                  {localizedLabel}
                </span>
                <span className="mt-0.5 text-[11px] font-medium tabular-nums text-[#7C6997]">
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
 * 3. DESKTOP TODAY'S DEALS (Borderless Divider Grid, Full Uncropped Images)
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
 * 4. DESKTOP CATEGORY-WISE PRODUCT SECTIONS (No Extra Filter/Sort Bar)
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

