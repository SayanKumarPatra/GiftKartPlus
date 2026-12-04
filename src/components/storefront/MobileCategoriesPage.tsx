import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Heart, Search, Share2 } from 'lucide-react';
import { useCategories, useProducts } from '../../hooks/useStoreData';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProductPrice } from '../ui/ProductPrice';
import {
  buildStorefrontCategoryGroups,
  resolveCategoryBySlug,
} from '../../utils/storefrontHelpers';
import { openProductShare } from './ProductShareModal';
import { CategoryArtworkIcon } from './CategoryArtworkIcon';
import { CategoryVerticalSidebar } from './CategoryVerticalSidebar';

export function MobileCategoriesPage() {
  const { data: categories } = useCategories();
  const { data: products, isLoading } = useProducts();
  const { toggleWishlist, isWishlisted } = useCart();
  const { customerAccount } = useAuth();
  const { t, translateCategory, localizeEntity } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryGroups = useMemo(
    () => buildStorefrontCategoryGroups(categories, products),
    [categories, products]
  );

  const rawCatParam = searchParams.get('cat');
  const resolvedParamCategory = useMemo(
    () => resolveCategoryBySlug(rawCatParam, categories),
    [rawCatParam, categories]
  );

  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    resolvedParamCategory?.slug ?? 'all-gifts'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const rightPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (resolvedParamCategory) {
      setActiveCategoryId(resolvedParamCategory.slug);
    } else if (!rawCatParam) {
      setActiveCategoryId('all-gifts');
    }
  }, [rawCatParam, resolvedParamCategory]);

  const visibleSidebarCategories = categoryGroups;

  const activeCategoryDef =
    visibleSidebarCategories.find((c) => c.id === activeCategoryId) ??
    visibleSidebarCategories[0];

  const displayedProducts = activeCategoryDef?.products ?? [];

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      navigate('/search');
      return;
    }
    navigate(`/search?search=${encodeURIComponent(trimmed)}`);
  }

  function handleSelectCategory(id: string) {
    if (id === activeCategoryId) return;
    setActiveCategoryId(id);
    setSearchParams(id === 'all-gifts' ? {} : { cat: id });
    if (rightPanelRef.current) {
      const rect = rightPanelRef.current.getBoundingClientRect();
      if (rect.top < 110) {
        window.scrollTo({
          top: Math.max(0, window.scrollY + rect.top - 116),
          behavior: 'smooth',
        });
      }
    }
  }

  function handleWishlistToggle(e: React.MouseEvent, productId: string) {
    e.preventDefault();
    e.stopPropagation();
    if (!customerAccount) {
      navigate('/account', {
        state: { from: location.pathname, reason: 'wishlist' },
      });
      return;
    }
    toggleWishlist(productId);
  }

  return (
    <div className="min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-white">
      {/* Search Bar Directly Below Existing Mobile Header */}
      <div className="border-b border-[#EFE5FA] bg-white px-3 py-2.5">
        <form
          onSubmit={handleSearchSubmit}
          className="flex h-[42px] w-full items-center gap-2.5 rounded-full border border-[#EBD8FF] bg-[#FAF7FF]/60 px-3.5 focus-within:border-[#6A11CB]/50 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6A11CB]/15"
        >
          <Search className="h-[18px] w-[18px] shrink-0 text-[#6A11CB] stroke-[2.2]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className="h-full w-full min-w-0 bg-transparent text-[13px] font-medium text-[#2B0B4E] placeholder:text-[#7E6B95] focus:outline-none"
          />
        </form>
      </div>

      {/* Main Split Layout: LEFT Vertical Category Sidebar + RIGHT Direct 2-Column Product Grid */}
      <div className="flex w-full items-start bg-white">
        {/* LEFT SIDEBAR: Clean Borderless Vertical Category List */}
        <CategoryVerticalSidebar
          variant="mobile"
          categories={visibleSidebarCategories}
          activeCategoryId={activeCategoryDef?.id ?? activeCategoryId}
          onSelectCategory={handleSelectCategory}
          translateCategory={translateCategory}
        />

        {/* RIGHT SECTION: Direct 2-Column Product Grid */}
        <section
          ref={rightPanelRef}
          aria-live="polite"
          aria-label={translateCategory(activeCategoryDef?.label ?? 'All Gifts')}
          className="min-w-0 flex-1 bg-white px-2.5 pb-6 pt-3 min-[390px]:px-3"
        >
          {/* Active Category Title & Product Count */}
          <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-1.5">
              {activeCategoryDef && (
                <CategoryArtworkIcon
                  slug={activeCategoryDef.slug}
                  categoryId={activeCategoryDef.categoryId}
                  className="h-5 w-5 shrink-0"
                />
              )}
              <h1 className="truncate text-[14.5px] font-extrabold tracking-[-0.01em] text-[#2B0B4E] min-[390px]:text-[15.5px]">
                {translateCategory(activeCategoryDef?.label ?? 'All Gifts')}
              </h1>
            </div>
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#75628E]">
              {isLoading
                ? '...'
                : `${displayedProducts.length} ${displayedProducts.length === 1 ? t('item') : t('items')}`}
            </span>
          </div>

          {/* 2-Column Product Grid */}
          {isLoading ? (
            <div className="grid grid-cols-2 gap-2 min-[390px]:gap-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[200px] animate-pulse rounded-2xl border border-[#EFE3FF] bg-[#FAF7FF]"
                />
              ))}
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="mt-2 rounded-2xl border border-[#EFE5FA] bg-white px-4 py-8 text-center">
              {activeCategoryDef && (
                <div className="mx-auto flex h-14 w-14 items-center justify-center">
                  <CategoryArtworkIcon
                    slug={activeCategoryDef.slug}
                    categoryId={activeCategoryDef.categoryId}
                    className="h-12 w-12"
                  />
                </div>
              )}
              <p className="mt-3 text-[13.5px] font-extrabold text-[#2B0B4E]">
                {translateCategory(activeCategoryDef?.label ?? 'All Gifts')}
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E5B85]">
                {t('catalogEmptyDesc')}
              </p>
              <button
                type="button"
                onClick={() => handleSelectCategory('all-gifts')}
                className="mt-4 inline-flex min-h-[38px] items-center justify-center rounded-full bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] px-4 text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(106,17,203,0.24)] active:scale-95"
              >
                {t('exploreGifts')}
              </button>
            </div>
          ) : (
              <div className="grid grid-cols-2 gap-2 min-[390px]:gap-2.5">
                {displayedProducts.map((product) => {
                  const wishlisted = isWishlisted(product.id);
                  const displayName = localizeEntity(
                    product.name,
                    'name',
                    product.translations
                  );

                return (
                  <article
                    key={product.id}
                    className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white shadow-[0_3px_12px_rgba(106,17,203,0.06)] transition-transform duration-150 active:scale-[0.985]"
                  >
                    {/* Product Image + Wishlist Heart */}
                    <Link
                      to={`/product/${product.slug}`}
                      className="relative block aspect-[5/4] w-full overflow-hidden bg-[#FAF6FF]"
                    >
                      <img
                        src={product.images[0]}
                        alt={displayName}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full max-h-full max-w-full object-contain object-center"
                      />

                      <div className="absolute right-1.5 top-1.5 flex flex-col gap-1">
                        <button
                          type="button"
                          onClick={(e) => handleWishlistToggle(e, product.id)}
                          aria-label={
                            wishlisted ? t('removeFromWishlist') : t('saveToWishlist')
                          }
                          className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-white/92 text-[#6A11CB] shadow-xs active:scale-90"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              wishlisted
                                ? 'fill-[#FF4D8D] text-[#FF4D8D]'
                                : 'text-[#4B148C] stroke-[2]'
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
                          className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-white/92 text-[#6A11CB] shadow-xs active:scale-90"
                        >
                          <Share2 className="h-3 w-3 stroke-[2.1]" />
                        </button>
                      </div>
                    </Link>

                    {/* Compact Product Info + Price */}
                    <Link
                      to={`/product/${product.slug}`}
                      className="block p-1.5"
                    >
                      <p className="line-clamp-2 text-[11px] font-bold leading-[1.22] text-[#2B0B4E] min-[390px]:text-[11.5px]">
                        {displayName}
                      </p>

                      <div className="mt-1.5">
                        <ProductPrice
                          priceInr={product.priceInr}
                          compareAtPriceInr={product.compareAtPriceInr}
                          size="xs"
                        />
                      </div>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
