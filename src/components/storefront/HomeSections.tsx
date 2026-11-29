import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Flame, LocateFixed, MapPin } from 'lucide-react';
import { ProductCard } from './ProductCard';
import { ProductImage } from '../ui/ProductImage';
import {
  useCategories,
  useProducts,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import {
  buildPopulatedCategoryGroups,
  getAvailableStorefrontProducts,
} from '../../utils/storefrontHelpers';
import { useLanguage } from '../../context/LanguageContext';

/* ============================================================================
 * 0. DESKTOP DELIVERY LOCATION BAR (Automatic Official Browser Geolocation)
 * ========================================================================== */
export function DesktopDeliveryLocationBar() {
  const { data: settings } = useStoreSettings();
  const {
    locationLabel,
    status,
    matchedZone,
    activeZoneOptions,
    requestCurrentLocation,
    selectManualLocation,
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
            {matchedZone && (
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
            <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-[#EBD8FF] bg-white p-2 shadow-lg shadow-[#2B0B4E]/10">
              <button
                type="button"
                onClick={() => {
                  requestCurrentLocation(true);
                  setDropdownOpen(false);
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#6A11CB] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#550DA8]"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                <span>
                  {status === 'detecting'
                    ? 'Detecting...'
                    : 'Use Current Location'}
                </span>
              </button>

              {activeZoneOptions.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-[#F2E8FF] pt-2">
                  {activeZoneOptions.map((zoneLabel) => {
                    const active = zoneLabel === locationLabel;
                    return (
                      <button
                        key={zoneLabel}
                        type="button"
                        onClick={() => {
                          selectManualLocation(zoneLabel);
                          setDropdownOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#F5ECFF] text-[#6A11CB]'
                            : 'text-[#2B0B4E] hover:bg-[#FAF5FF]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
                          <span>{zoneLabel}</span>
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-[#6A11CB]" />}
                      </button>
                    );
                  })}
                </div>
              )}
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
 * 3. DESKTOP TRENDING GIFTS (4-5 Column Highlight Row)
 * ========================================================================== */
export function TrendingGiftsSection() {
  const { data: products, isLoading } = useProducts();
  const { data: categories } = useCategories();
  const { t } = useLanguage();

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const trendingProducts = useMemo(() => {
    const available = getAvailableStorefrontProducts(products);
    const prioritized = available.filter((p) => p.isBestSeller || p.isFeatured);
    const others = available.filter((p) => !p.isBestSeller && !p.isFeatured);
    return [...prioritized, ...others].slice(0, 5);
  }, [products]);

  if (!isLoading && trendingProducts.length === 0) return null;

  return (
    <section
      aria-labelledby="desktop-trending-gifts"
      className="border-y border-[#F2E9FF] bg-[#FAF7FF] py-4"
    >
      <div className="mx-auto max-w-[1400px] px-6 xl:px-8">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#6A11CB] to-[#FF4D8D] text-white shadow-xs">
              <Flame className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="desktop-trending-gifts"
                className="font-display text-[20px] font-bold tracking-tight text-[#1E1035]"
              >
                {t('trendingGifts')}
              </h2>
              <p className="text-[12.5px] text-[#685782]">
                {t('popularRightNow')}
              </p>
            </div>
          </div>

          <Link
            to="/shop"
            className="inline-flex items-center gap-1 text-[13px] font-bold text-[#6A11CB] transition-colors hover:text-[#FF4D8D]"
          >
            <span>{t('viewAll')}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-4 gap-3.5 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[290px] animate-pulse rounded-xl border border-[#ECE2FA] bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-3.5 xl:grid-cols-5">
            {trendingProducts.map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryLabel={categoryNameById.get(product.categoryId)}
                priority={idx < 4}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ============================================================================
 * 4. DESKTOP PRODUCT LISTING (Full Store Catalog in 4-5 Column Grid)
 * ========================================================================== */
export function ProductListingSection() {
  const { data: products, isLoading } = useProducts();
  const { data: categories } = useCategories();
  const { t, translateCategory } = useLanguage();
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all-gifts');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>(
    'featured'
  );
  const [visibleCount, setVisibleCount] = useState(15);

  useEffect(() => {
    setVisibleCount(15);
  }, [selectedGroupId, sortBy]);

  const categoryGroups = useMemo(
    () => buildPopulatedCategoryGroups(categories, products),
    [categories, products]
  );

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const displayedProducts = useMemo(() => {
    const activeGroup =
      categoryGroups.find((g) => g.id === selectedGroupId) ?? categoryGroups[0];
    const base = [...(activeGroup?.products ?? [])];
    if (sortBy === 'price-asc') {
      return base.sort((a, b) => a.priceInr - b.priceInr);
    }
    if (sortBy === 'price-desc') {
      return base.sort((a, b) => b.priceInr - a.priceInr);
    }
    return base;
  }, [categoryGroups, selectedGroupId, sortBy]);

  return (
    <section
      aria-labelledby="desktop-product-listing"
      className="bg-white py-5"
    >
      <div className="mx-auto max-w-[1400px] px-6 xl:px-8">
        {/* Heading + Sort Control */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#EFE4FF] pb-3">
          <div>
            <h2
              id="desktop-product-listing"
              className="font-display text-[20px] font-bold tracking-tight text-[#1E1035]"
            >
              {t('exploreAllGifts')}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[#685782]">
              {t('showingResults')}{' '}
              <span className="font-semibold tabular-nums text-[#2B0B4E]">
                {displayedProducts.length}
              </span>{' '}
              {t('giftsFound')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label
              htmlFor="home-desktop-sort"
              className="text-xs font-semibold text-[#5E4B78]"
            >
              {t('sortBy')}
            </label>
            <select
              id="home-desktop-sort"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'featured' | 'price-asc' | 'price-desc'
                )
              }
              className="h-9 rounded-lg border border-[#DCD0EF] bg-white px-3 text-xs font-semibold text-[#2B0B4E] focus:border-[#6A11CB] focus:outline-none"
            >
              <option value="featured">{t('sortFeatured')}</option>
              <option value="price-asc">{t('sortPriceLowHigh')}</option>
              <option value="price-desc">{t('sortPriceHighLow')}</option>
            </select>
          </div>
        </div>

        {/* Clean Category Filter Tabs (Only Populated Categories) */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {categoryGroups.map((group) => {
            const active = selectedGroupId === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedGroupId(group.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#6A11CB] text-white shadow-xs'
                    : 'border border-[#EBD8FF] bg-[#FCFAFF] text-[#3A2259] hover:border-[#6A11CB]/40 hover:text-[#6A11CB]'
                }`}
              >
                {translateCategory(group.label)}
              </button>
            );
          })}
        </div>

        {/* 4–5 Column Product Grid */}
        {isLoading ? (
          <div className="mt-4 grid grid-cols-4 gap-3.5 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="h-[290px] animate-pulse rounded-xl border border-[#ECE2FA] bg-[#FAF7FF]"
              />
            ))}
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="mt-4 rounded-xl border border-[#EBD8FF] bg-[#FAF7FF] px-6 py-10 text-center">
            <p className="text-sm font-semibold text-[#2B0B4E]">
              {t('noProductsMatch')}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-4 gap-3.5 xl:grid-cols-5">
              {displayedProducts.slice(0, visibleCount).map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryLabel={categoryNameById.get(product.categoryId)}
                />
              ))}
            </div>
            {displayedProducts.length > visibleCount && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 15)}
                  className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[#DFC4FF] bg-[#FCFAFF] px-6 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB] hover:bg-white"
                >
                  <span>
                    {t('viewAll')} ({displayedProducts.length - visibleCount}+)
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

