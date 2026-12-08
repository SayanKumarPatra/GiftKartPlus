import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Gift, Heart, Star, Zap } from 'lucide-react';
import type { Category, Product, ProductReview } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProductPrice } from '../ui/ProductPrice';
import {
  buildStorefrontCategoryGroups,
  getAvailableStorefrontProducts,
} from '../../utils/storefrontHelpers';

export interface RealProductReviewStats {
  average: number;
  count: number;
}

/**
 * Aggregates ONLY real submitted customer reviews from Supabase / backend.
 * Never invents fake ratings or falls back to sampleRating / sampleReviewCount.
 */
export function buildRealReviewStatsMap(
  reviews: ProductReview[]
): Map<string, RealProductReviewStats> {
  const buckets = new Map<string, { sum: number; count: number }>();

  for (const review of reviews) {
    if (!review.productId) continue;
    const numericRating = Number(review.rating);
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
      continue;
    }
    const existing = buckets.get(review.productId);
    if (existing) {
      existing.sum += numericRating;
      existing.count += 1;
    } else {
      buckets.set(review.productId, { sum: numericRating, count: 1 });
    }
  }

  const stats = new Map<string, RealProductReviewStats>();
  for (const [productId, { sum, count }] of buckets.entries()) {
    if (count > 0) {
      stats.set(productId, {
        average: sum / count,
        count,
      });
    }
  }
  return stats;
}

/**
 * Orders active in-stock products for Today's Deals (real discounted items first,
 * followed by best sellers / featured items, then remaining catalog items).
 */
export function getTodaysDealsProducts(products: Product[]): Product[] {
  const active = getAvailableStorefrontProducts(products);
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
}

interface HomeFullProductImageProps {
  src?: string;
  alt: string;
  priority?: boolean;
}

/**
 * Displays the complete, uncropped product image strictly preserving its original
 * aspect ratio using `object-contain` inside a dedicated pure-white space.
 * Never zooms, crops, stretches, or forces small/tall/wide images to fill the frame.
 */
const HomeFullProductImage = memo(function HomeFullProductImage({
  src,
  alt,
  priority = false,
}: HomeFullProductImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    if (
      imgRef.current &&
      imgRef.current.complete &&
      imgRef.current.naturalWidth > 0
    ) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex h-[154px] w-full flex-col items-center justify-center bg-white px-3 text-center min-[375px]:h-[168px] sm:h-[186px] lg:h-[224px]">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FAF5FF] text-[#6A11CB]">
          <Gift className="h-5 w-5 text-[#FF4D8D]" aria-hidden="true" />
        </div>
        <span className="mt-2 line-clamp-2 text-[11px] font-semibold text-[#6E5C89]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div className="relative flex h-[154px] w-full items-center justify-center bg-white p-1.5 min-[375px]:h-[168px] sm:h-[186px] lg:h-[224px] lg:p-3">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-3 animate-pulse rounded-lg bg-[#FAF6FF]"
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        referrerPolicy="no-referrer"
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`h-auto w-auto max-h-full max-w-full select-none object-contain object-center transition-all duration-200 lg:group-hover:scale-[1.03] ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
});

interface HomeProductTileProps {
  product: Product;
  reviewStats?: RealProductReviewStats;
  priority?: boolean;
}

/**
 * Clean, borderless shopping-app product tile separated strictly by subtle
 * hairline column/row dividers — zero outer card boxes or rounded borders.
 */
const HomeProductTile = memo(function HomeProductTile({
  product,
  reviewStats,
  priority = false,
}: HomeProductTileProps) {
  const { toggleWishlist, isWishlisted } = useCart();
  const { customerAccount } = useAuth();
  const { t, localizeEntity } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const saved = isWishlisted(product.id);
  const displayName = localizeEntity(product.name, 'name', product.translations);

  function handleWishlistClick() {
    if (!customerAccount) {
      navigate('/account', {
        state: {
          from: `${location.pathname}${location.search}`,
          reason: 'wishlist',
        },
      });
      return;
    }
    toggleWishlist(product.id);
  }

  return (
    <article className="group flex h-full min-w-0 flex-col border-r border-b border-[#EAE4F3] bg-white px-3 pt-2.5 pb-3.5 sm:px-3.5 sm:pt-3 sm:pb-4 lg:px-5 lg:pt-4 lg:pb-5 lg:transition-colors lg:duration-150 lg:hover:bg-[#FDFBFF]">
      {/* Dedicated Pure-White Image Slot + Clean Wishlist Heart */}
      <div className="relative bg-white lg:rounded-xl">
        <Link
          to={`/product/${product.slug}`}
          className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]/40"
        >
          <HomeFullProductImage
            src={product.images[0]}
            alt={displayName}
            priority={priority}
          />
        </Link>

        <button
          type="button"
          onClick={handleWishlistClick}
          aria-label={saved ? t('removeFromWishlist') : t('saveToWishlist')}
          className="absolute right-0.5 top-0.5 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#1E1035] transition-transform duration-150 hover:bg-[#FAF5FF] active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]/45 lg:right-1 lg:top-1 lg:h-9 lg:w-9 lg:border lg:border-[#EFE5FA] lg:shadow-2xs"
        >
          <Heart
            className={`h-[18px] w-[18px] ${
              saved
                ? 'fill-[#FF0F7B] text-[#FF0F7B]'
                : 'stroke-[1.9] text-[#2B0B4E]'
            }`}
          />
        </button>
      </div>

      {/* Product Title, Real Rating (when available), and Unified GiftKart Price */}
      <Link
        to={`/product/${product.slug}`}
        className="mt-2.5 flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]/40 lg:mt-3"
      >
        <h3 className="line-clamp-2 text-[13px] font-bold leading-[1.32] tracking-[-0.01em] text-[#181028] transition-colors group-hover:text-[#6A11CB] sm:text-[13.5px] lg:text-[14.5px] lg:leading-[1.38]">
          {displayName}
        </h3>

        {reviewStats && reviewStats.count > 0 && (
          <div className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-semibold tabular-nums leading-none text-[#4A3B63] lg:mt-1.5 lg:text-[12px]">
            <Star
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 fill-[#008C1E] text-[#008C1E]"
            />
            <span className="font-bold text-[#008C1E]">
              {reviewStats.average.toFixed(1)}
            </span>
            <span className="text-[#786891]">({reviewStats.count})</span>
          </div>
        )}

        <div className="mt-auto pt-1.5 lg:pt-2.5">
          <ProductPrice
            priceInr={product.priceInr}
            compareAtPriceInr={product.compareAtPriceInr}
            size="sm"
          />
        </div>
      </Link>
    </article>
  );
});

interface HomeProductDividerGridProps {
  products: Product[];
  reviewStatsMap: Map<string, RealProductReviewStats>;
  prioritizeFirstCount?: number;
  desktopColumns?: 4 | 5;
}

/**
 * Responsive borderless product grid with subtle hairline dividers ONLY between
 * columns and rows (zero outer box border via overflow-hidden + -mr-px -mb-px).
 * Mobile: 2 columns · Tablet: 3 columns · Desktop: 4–5 columns.
 */
export function HomeProductDividerGrid({
  products,
  reviewStatsMap,
  prioritizeFirstCount = 0,
  desktopColumns = 4,
}: HomeProductDividerGridProps) {
  const gridColsClass =
    desktopColumns === 5
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';

  return (
    <div className="overflow-hidden bg-white lg:rounded-2xl lg:border lg:border-[#EAE4F3]">
      <div className={`-mr-px -mb-px grid ${gridColsClass}`}>
        {products.map((product, idx) => (
          <HomeProductTile
            key={product.id}
            product={product}
            reviewStats={reviewStatsMap.get(product.id)}
            priority={idx < prioritizeFirstCount}
          />
        ))}
      </div>
    </div>
  );
}

interface HomeTodaysDealsSectionProps {
  products: Product[];
  reviews: ProductReview[];
  isLoading: boolean;
  /** Maximum deal items shown on Home before View All */
  maxItems?: number;
  /** Desktop container vs Mobile full-bleed layout */
  variant: 'mobile' | 'desktop';
  dealCountdown?: string;
}

export function HomeTodaysDealsSection({
  products,
  reviews,
  isLoading,
  maxItems = 4,
  variant,
  dealCountdown,
}: HomeTodaysDealsSectionProps) {
  const { t } = useLanguage();

  const dealProducts = useMemo(
    () => getTodaysDealsProducts(products).slice(0, maxItems),
    [products, maxItems]
  );

  const reviewStatsMap = useMemo(
    () => buildRealReviewStatsMap(reviews),
    [reviews]
  );

  if (!isLoading && dealProducts.length === 0) {
    if (variant === 'desktop') return null;
    return (
      <section aria-labelledby="home-deals-heading" className="bg-white px-3 py-4">
        <div className="rounded-xl border border-[#EAE4F3] bg-[#FAF7FF] px-4 py-7 text-center">
          <p className="text-[13.5px] font-bold text-[#2B0B4E]">
            {t('catalogEmptyTitle')}
          </p>
          <p className="mt-1 text-[12px] text-[#685782]">
            {t('catalogEmptyDesc')}
          </p>
        </div>
      </section>
    );
  }

  const isDesktop = variant === 'desktop';

  return (
    <section
      aria-labelledby="home-deals-heading"
      className={
        isDesktop
          ? 'border-t border-[#EFE7F8] bg-white py-7'
          : 'border-t border-[#F0EAF7] bg-white pt-3 pb-1'
      }
    >
      <div className={isDesktop ? 'mx-auto max-w-[1360px] px-6 xl:px-8' : ''}>
        <div
          className={`flex items-center justify-between gap-2 ${
            isDesktop ? 'mb-4' : 'mb-2 px-3'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Zap
              aria-hidden="true"
              className={`shrink-0 fill-[#FF0F7B] text-[#FF0F7B] ${
                isDesktop ? 'h-[22px] w-[22px]' : 'h-[18px] w-[18px]'
              }`}
            />
            <h2
              id="home-deals-heading"
              className={`truncate font-extrabold tracking-tight text-[#181028] ${
                isDesktop ? 'font-display text-[22px]' : 'text-[16.5px]'
              }`}
            >
              Today&apos;s Deals
            </h2>
            {dealCountdown && isDesktop && (
              <span className="ml-1 hidden whitespace-nowrap text-[12px] font-bold tabular-nums text-[#C81E68] sm:inline">
                · Ends in {dealCountdown}
              </span>
            )}
          </div>

          <Link
            to="/shop"
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-bold text-[#6A11CB] transition-colors hover:text-[#FF0F7B] active:opacity-75 ${
              isDesktop ? 'text-[13.5px]' : 'text-[13px]'
            }`}
          >
            <span>{t('viewAll')}</span>
            <ArrowRight className="h-4 w-4 stroke-[2.4]" aria-hidden="true" />
          </Link>
        </div>

        {isLoading ? (
          <div className="overflow-hidden bg-white">
            <div
              className={`-mr-px -mb-px grid ${
                isDesktop
                  ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                  : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {Array.from({ length: isDesktop ? 5 : 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="border-r border-b border-[#EAE4F3] bg-white px-3 py-3"
                >
                  <div className="h-[154px] animate-pulse rounded-lg bg-[#FAF6FF] lg:h-[200px]" />
                  <div className="mt-2.5 h-3.5 w-4/5 animate-pulse rounded bg-[#F5EEFF]" />
                  <div className="mt-1.5 h-4 w-3/5 animate-pulse rounded bg-[#F5EEFF]" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <HomeProductDividerGrid
            products={dealProducts}
            reviewStatsMap={reviewStatsMap}
            prioritizeFirstCount={isDesktop ? 5 : 2}
            desktopColumns={isDesktop ? 5 : 4}
          />
        )}
      </div>
    </section>
  );
}

interface HomeCategoryProductSectionsProps {
  categories: Category[];
  products: Product[];
  reviews: ProductReview[];
  isLoading: boolean;
  variant: 'mobile' | 'desktop';
}

/**
 * Renders every active Admin Panel category (Photo Frame, Coffee Mugs, T-Shirt Prints,
 * Home Decor, etc.) as its own dedicated Home Page section with Category Icon, Name,
 * View All link, and all products belonging to that category in the borderless divider grid.
 * Automatically updates whenever new categories or products are added in Admin Panel.
 */
export function HomeCategoryProductSections({
  categories,
  products,
  reviews,
  isLoading,
  variant,
}: HomeCategoryProductSectionsProps) {
  const { t, translateCategory } = useLanguage();

  const categorySections = useMemo(
    () =>
      buildStorefrontCategoryGroups(categories, products).filter(
        (group) => !group.isAllGifts && group.products.length > 0
      ),
    [categories, products]
  );

  const reviewStatsMap = useMemo(
    () => buildRealReviewStatsMap(reviews),
    [reviews]
  );

  const isDesktop = variant === 'desktop';

  if (isLoading) {
    return (
      <div className="bg-white">
        {Array.from({ length: 2 }).map((_, sectionIdx) => (
          <section
            key={sectionIdx}
            className={
              isDesktop
                ? 'border-t border-[#EFE7F8] bg-white py-7'
                : 'border-t border-[#EAE4F3] bg-white pt-3.5 pb-1'
            }
          >
            <div className={isDesktop ? 'mx-auto max-w-[1360px] px-6 xl:px-8' : ''}>
              <div
                className={`flex items-center justify-between ${
                  isDesktop ? 'mb-4' : 'mb-2 px-3'
                }`}
              >
                <div className="h-5 w-36 animate-pulse rounded bg-[#F4ECFF]" />
                <div className="h-4 w-16 animate-pulse rounded bg-[#F4ECFF]" />
              </div>
              <div className="overflow-hidden bg-white lg:rounded-2xl lg:border lg:border-[#EAE4F3]">
                <div className="-mr-px -mb-px grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {Array.from({ length: isDesktop ? 5 : 2 }).map((__, idx) => (
                    <div
                      key={idx}
                      className="border-r border-b border-[#EAE4F3] bg-white px-3 py-3"
                    >
                      <div className="h-[154px] animate-pulse rounded-lg bg-[#FAF6FF] lg:h-[200px]" />
                      <div className="mt-2.5 h-3.5 w-4/5 animate-pulse rounded bg-[#F5EEFF]" />
                      <div className="mt-1.5 h-4 w-3/5 animate-pulse rounded bg-[#F5EEFF]" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>
    );
  }

  if (categorySections.length === 0) return null;

  return (
    <div className="bg-white">
      {categorySections.map((group) => {
        const CategoryIcon = group.Icon;
        const localizedLabel = translateCategory(group.label);
        const headingId = `home-cat-${variant}-${group.slug}`;

        return (
          <section
            key={group.categoryId}
            aria-labelledby={headingId}
            className={
              isDesktop
                ? 'border-t border-[#EFE7F8] bg-white py-7'
                : 'border-t border-[#EAE4F3] bg-white pt-3.5 pb-1'
            }
          >
            <div className={isDesktop ? 'mx-auto max-w-[1360px] px-6 xl:px-8' : ''}>
              {/* Section Header: Category Icon + Category Name + View All */}
              <div
                className={`flex items-center justify-between gap-2 ${
                  isDesktop ? 'mb-4' : 'mb-2 px-3'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <CategoryIcon
                    aria-hidden="true"
                    className={`shrink-0 text-[#6A11CB] stroke-[2.1] ${
                      isDesktop ? 'h-[22px] w-[22px]' : 'h-[19px] w-[19px]'
                    }`}
                  />
                  <h2
                    id={headingId}
                    className={`truncate font-extrabold tracking-tight text-[#181028] ${
                      isDesktop ? 'font-display text-[22px]' : 'text-[16.5px]'
                    }`}
                  >
                    {localizedLabel}
                  </h2>
                </div>

                <Link
                  to={`/category/${encodeURIComponent(group.slug)}`}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-bold text-[#6A11CB] transition-colors hover:text-[#FF0F7B] active:opacity-75 ${
                    isDesktop ? 'text-[13.5px]' : 'text-[13px]'
                  }`}
                >
                  <span>{t('viewAll')}</span>
                  <ArrowRight
                    className="h-4 w-4 stroke-[2.4]"
                    aria-hidden="true"
                  />
                </Link>
              </div>

              {/* All Products in this Category */}
              <HomeProductDividerGrid
                products={group.products}
                reviewStatsMap={reviewStatsMap}
                desktopColumns={4}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
