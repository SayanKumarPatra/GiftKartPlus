import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Heart, Package } from 'lucide-react';
import { useCategories, useProducts } from '../../hooks/useStoreData';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import type { OccasionTag, Product } from '../../types';
import { ProductCard } from '../../components/storefront/ProductCard';
import { MobileCategoriesPage } from '../../components/storefront/MobileCategoriesPage';
import { CategoryArtworkIcon } from '../../components/storefront/CategoryArtworkIcon';
import { CategoryVerticalSidebar } from '../../components/storefront/CategoryVerticalSidebar';
import { EmptyWishlistView } from '../../components/storefront/EmptyWishlistView';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  buildStorefrontCategoryGroups,
  canNavigateBackInApp,
  isAllGiftsCategory,
  resolveCategoryBySlug,
} from '../../utils/storefrontHelpers';

type CatalogSortOption = 'featured' | 'price-asc' | 'price-desc' | 'discount';

function sortCatalogProducts(list: Product[], sortBy: CatalogSortOption): Product[] {
  if (sortBy === 'featured') return list;
  const copy = [...list];
  if (sortBy === 'price-asc') {
    return copy.sort((a, b) => a.priceInr - b.priceInr);
  }
  if (sortBy === 'price-desc') {
    return copy.sort((a, b) => b.priceInr - a.priceInr);
  }
  if (sortBy === 'discount') {
    const getDiscountPct = (p: Product) => {
      const mrp = p.compareAtPriceInr ?? 0;
      return mrp > p.priceInr ? ((mrp - p.priceInr) / mrp) * 100 : 0;
    };
    return copy.sort((a, b) => getDiscountPct(b) - getDiscountPct(a));
  }
  return copy;
}

interface ShopPageProps {
  bestSellersOnly?: boolean;
  customizableOnly?: boolean;
  isSearchPage?: boolean;
}

export function ShopPage({
  bestSellersOnly = false,
  customizableOnly = false,
  isSearchPage = false,
}: ShopPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: categories } = useCategories();
  const { language, t, translateCategory, translateOccasion } = useLanguage();

  const categorySlug = searchParams.get('category') ?? '';
  const subcategorySlug = searchParams.get('subcategory') ?? '';
  const occasionParam = (searchParams.get('occasion') ?? '') as OccasionTag | '';
  const searchQuery = searchParams.get('search') ?? '';

  const activeCategory = resolveCategoryBySlug(categorySlug, categories);
  const activeSubcategory = activeCategory?.subcategories.find(
    (s) => s.slug === subcategorySlug
  );

  const { data: products, isLoading } = useProducts({
    categoryId:
      activeCategory && !isAllGiftsCategory(activeCategory)
        ? activeCategory.id
        : undefined,
    subcategoryId: activeSubcategory?.id,
    occasion: occasionParam || undefined,
    search: searchQuery || undefined,
    bestSellersOnly,
    customizableOnly,
  });

  const [sortBy, setSortBy] = useState<CatalogSortOption>('featured');
  const [visibleCount, setVisibleCount] = useState(16);
  useEffect(() => {
    setVisibleCount(16);
  }, [categorySlug, subcategorySlug, occasionParam, searchQuery, bestSellersOnly, customizableOnly]);

  const sortedProducts = useMemo(
    () => sortCatalogProducts(products, sortBy),
    [products, sortBy]
  );

  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const desktopFilterCategories = useMemo(
    () =>
      categories
        .filter((c) => c.isActive && !isAllGiftsCategory(c))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const hasActiveFilter = Boolean(
    categorySlug || subcategorySlug || occasionParam || searchQuery
  );

  const pageHeading = bestSellersOnly
    ? t('bestSellers')
    : customizableOnly
      ? t('customizeGift')
      : isSearchPage
        ? searchQuery
          ? `${t('searchResultsFor')} "${searchQuery}"`
          : t('search')
        : activeSubcategory
          ? translateCategory(activeSubcategory.name)
          : activeCategory
            ? translateCategory(activeCategory.name, activeCategory.translations)
            : occasionParam
              ? translateOccasion(occasionParam)
              : searchQuery
                ? searchQuery
                : t('allGifts');

  function handleSelectDesktopCategory(slug: string) {
    const next = new URLSearchParams(searchParams);
    next.delete('subcategory');
    if (!slug) {
      next.delete('category');
    } else {
      next.set('category', slug);
    }
    setSearchParams(next);
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Mobile Header (< 900px — Preserved Verbatim) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3FF] pb-3 lg:hidden">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => {
              if (canNavigateBackInApp()) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('back')}</span>
          </button>
          <h1 className="mt-1 truncate text-xl font-extrabold tracking-tight text-[#2B0B4E] sm:text-2xl">
            {pageHeading}
          </h1>
          <p className="text-xs font-medium text-[#6E5B85]">
            {isLoading
              ? t('loading')
              : `${products.length} ${t('giftsFound')}`}
          </p>
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="rounded-full border border-[#EBD8FF] bg-[#FAF5FF] px-3.5 py-1.5 text-xs font-bold text-[#6A11CB] transition-colors hover:bg-[#F1E4FF]"
          >
            {t('allGifts')}
          </button>
        )}
      </div>

      {/* Desktop Header + Quick Category Filter Bar + Sort Control (>= 900px) */}
      <div className="hidden space-y-4 border-b border-[#EFE5FA] pb-5 lg:block">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
            >
              <Link to="/" className="transition-colors hover:text-[#6A11CB]">
                {t('home')}
              </Link>
              <span>/</span>
              <span className="font-semibold text-[#2B0B4E]">{pageHeading}</span>
            </nav>
            <h1 className="mt-1.5 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[#181028]">
              {pageHeading}
            </h1>
            <p className="mt-0.5 text-[13px] font-medium tabular-nums text-[#685782]">
              {isLoading
                ? t('loading')
                : `${sortedProducts.length} ${t('giftsFound')}`}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchParams({});
                  setSortBy('featured');
                }}
                className="h-9.5 cursor-pointer rounded-xl border border-[#E6D6FC] bg-[#FAF5FF] px-3.5 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB]/40 hover:bg-[#F1E4FF]"
              >
                {t('allGifts')}
              </button>
            )}
            <div className="flex items-center gap-2">
              <label
                htmlFor="desktop-shop-sort"
                className="text-xs font-semibold text-[#685782]"
              >
                {t('sortBy')}
              </label>
              <select
                id="desktop-shop-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CatalogSortOption)}
                className="h-9.5 cursor-pointer rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-xs font-semibold text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
              >
                <option value="featured">{t('sortFeatured')}</option>
                <option value="price-asc">{t('sortPriceLowHigh')}</option>
                <option value="price-desc">{t('sortPriceHighLow')}</option>
                <option value="discount">
                  {language === 'bn' ? 'সর্বোচ্চ ছাড়' : 'Biggest Discount'}
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Desktop Quick Category Switcher Strip */}
        {!isSearchPage && desktopFilterCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => handleSelectDesktopCategory('')}
              className={`h-8.5 cursor-pointer rounded-full px-3.5 text-[12.5px] font-bold transition-colors ${
                !categorySlug
                  ? 'bg-[#6A11CB] text-white'
                  : 'border border-[#EAE0F6] bg-white text-[#4B3963] hover:border-[#6A11CB]/40 hover:text-[#6A11CB]'
              }`}
            >
              {t('allGifts')}
            </button>
            {desktopFilterCategories.map((cat) => {
              const active = activeCategory?.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectDesktopCategory(cat.slug)}
                  className={`h-8.5 cursor-pointer rounded-full px-3.5 text-[12.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#6A11CB] font-bold text-white'
                      : 'border border-[#EAE0F6] bg-white text-[#4B3963] hover:border-[#6A11CB]/40 hover:text-[#6A11CB]'
                  }`}
                >
                  {translateCategory(cat.name, cat.translations)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-72 animate-pulse rounded-2xl border border-[#EBD8FF] bg-[#F8F2FF] lg:h-[340px]"
            />
          ))}
        </div>
      ) : sortedProducts.length === 0 ? (
        <EmptyState
          title={t('noSearchResults')}
          description={t('tryDifferentKeywords')}
          icon={<Package className="h-5 w-5" />}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button size="sm" onClick={() => setSearchParams({})}>
                {t('allGifts')}
              </Button>
              <Link to="/categories">
                <Button size="sm" variant="glass">
                  {t('browseCategories')}
                </Button>
              </Link>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
            {sortedProducts.slice(0, visibleCount).map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryLabel={catNameById.get(product.categoryId)}
                priority={idx < 4}
              />
            ))}
          </div>
          {sortedProducts.length > visibleCount && (
            <div className="flex justify-center pt-2 lg:pt-4">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 16)}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[#DFC4FF] bg-[#FCFAFF] px-6 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB] hover:bg-white lg:h-11 lg:px-8 lg:text-[13px]"
              >
                <span>
                  {t('viewAll')} ({sortedProducts.length - visibleCount}+)
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AllCategoriesPage() {
  const isDesktop = useIsDesktop();
  const { data: categories } = useCategories();
  const { data: products, isLoading } = useProducts();
  const { language, t, translateCategory } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sortBy, setSortBy] = useState<CatalogSortOption>('featured');

  const categoryGroups = useMemo(
    () => buildStorefrontCategoryGroups(categories, products),
    [categories, products]
  );

  const rawCatParam = searchParams.get('cat') ?? 'all-gifts';

  const resolvedCat = useMemo(
    () => resolveCategoryBySlug(rawCatParam, categories),
    [rawCatParam, categories]
  );
  const activeGroup =
    categoryGroups.find((g) => g.slug === (resolvedCat?.slug ?? rawCatParam)) ??
    categoryGroups[0];

  const sortedProducts = useMemo(
    () => sortCatalogProducts(activeGroup?.products ?? [], sortBy),
    [activeGroup, sortBy]
  );

  const catNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <MobileCategoriesPage />
      </div>
    );
  }

  return (
    <div className="bg-white">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE5FA] pb-5">
        <div>
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
          >
            <Link to="/" className="transition-colors hover:text-[#6A11CB]">
              {t('home')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#2B0B4E]">{t('categories')}</span>
            {activeGroup && activeGroup.id !== 'all-gifts' && (
              <>
                <span>/</span>
                <span className="font-semibold text-[#6A11CB]">
                  {translateCategory(activeGroup.label)}
                </span>
              </>
            )}
          </nav>
          <div className="mt-2 flex items-center gap-3">
            {activeGroup && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF5FF] ring-1 ring-[#EFE5FA]">
                <CategoryArtworkIcon
                  slug={activeGroup.slug}
                  categoryId={activeGroup.categoryId}
                  className="h-7 w-7 shrink-0"
                />
              </span>
            )}
            <div>
              <h1 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-[#181028]">
                {activeGroup ? translateCategory(activeGroup.label) : t('categories')}
              </h1>
              <p className="mt-0.5 text-[13px] font-medium tabular-nums text-[#685782]">
                {isLoading
                  ? t('loading')
                  : `${sortedProducts.length} ${t('giftsFound')}`}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <label
            htmlFor="desktop-cat-sort"
            className="text-xs font-semibold text-[#685782]"
          >
            {t('sortBy')}
          </label>
          <select
            id="desktop-cat-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as CatalogSortOption)}
            className="h-9.5 cursor-pointer rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-xs font-semibold text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
          >
            <option value="featured">{t('sortFeatured')}</option>
            <option value="price-asc">{t('sortPriceLowHigh')}</option>
            <option value="price-desc">{t('sortPriceHighLow')}</option>
            <option value="discount">
              {language === 'bn' ? 'সর্বোচ্চ ছাড়' : 'Biggest Discount'}
            </option>
          </select>
        </div>
      </div>

      <div className="flex items-start gap-7 bg-white">
        {/* Left Sticky Spacious Desktop Category Sidebar */}
        <CategoryVerticalSidebar
          variant="desktop"
          categories={categoryGroups}
          activeCategoryId={activeGroup?.id ?? 'all-gifts'}
          onSelectCategory={(id) =>
            setSearchParams(id === 'all-gifts' ? {} : { cat: id })
          }
          translateCategory={translateCategory}
        />

        {/* Right Product Grid (All products of selected category) */}
        <section
          aria-live="polite"
          aria-label={activeGroup ? translateCategory(activeGroup.label) : t('categories')}
          className="min-w-0 flex-1"
        >
          {isLoading ? (
            <div className="grid grid-cols-3 gap-5 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[340px] animate-pulse rounded-2xl border border-[#EBD8FF] bg-[#FAF7FF]"
                />
              ))}
            </div>
          ) : sortedProducts.length === 0 ? (
            <EmptyState
              title={t('noProductsMatch')}
              description={t('catalogEmptyDesc')}
              icon={
                activeGroup ? (
                  <CategoryArtworkIcon
                    slug={activeGroup.slug}
                    categoryId={activeGroup.categoryId}
                    className="h-9 w-9"
                  />
                ) : (
                  <Package className="h-5 w-5" />
                )
              }
              action={
                <Button size="sm" onClick={() => setSearchParams({})}>
                  {t('allGifts')}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-3 gap-5 xl:grid-cols-4">
              {sortedProducts.map((product, idx) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryLabel={catNameById.get(product.categoryId)}
                  priority={idx < 4}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function CategoryDetailPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { data: categories } = useCategories();
  const { language, t, translateCategory } = useLanguage();

  const category = resolveCategoryBySlug(slug, categories);
  const isAllGifts = isAllGiftsCategory(category);

  const { data: fetchedProducts, isLoading } = useProducts({
    categoryId: category
      ? isAllGifts
        ? undefined
        : category.id
      : '__no_matching_category__',
  });

  const [sortBy, setSortBy] = useState<CatalogSortOption>('featured');
  const [visibleCount, setVisibleCount] = useState(16);
  useEffect(() => {
    setVisibleCount(16);
    setSortBy('featured');
  }, [slug]);

  const products = useMemo(
    () => (category ? sortCatalogProducts(fetchedProducts, sortBy) : []),
    [category, fetchedProducts, sortBy]
  );

  const categoryTitle = category
    ? translateCategory(category.name, category.translations)
    : undefined;

  if (!categoryTitle) {
    return (
      <EmptyState
        title={t('noProductsMatch')}
        description={t('tryDifferentKeywords')}
        action={
          <Link to="/shop">
            <Button size="sm">{t('allGifts')}</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Mobile Header (< 900px — Preserved Verbatim) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3FF] pb-3 lg:hidden">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => {
              if (canNavigateBackInApp()) {
                navigate(-1);
              } else {
                navigate('/');
              }
            }}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('back')}</span>
          </button>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-[#2B0B4E] sm:text-2xl">
            {categoryTitle}
          </h1>
          <p className="text-xs font-medium text-[#6E5B85]">
            {isLoading
              ? t('loading')
              : `${products.length} ${t('giftsFound')}`}
          </p>
        </div>

        <Link
          to="/shop"
          className="rounded-full border border-[#EBD8FF] bg-[#FAF5FF] px-3.5 py-1.5 text-xs font-bold text-[#6A11CB] transition-colors hover:bg-[#F1E4FF]"
        >
          {t('allGifts')}
        </Link>
      </div>

      {/* Desktop Category Header with Breadcrumb & Sort (>= 900px) */}
      <div className="hidden items-end justify-between gap-4 border-b border-[#EFE5FA] pb-5 lg:flex">
        <div className="min-w-0">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
          >
            <Link to="/" className="transition-colors hover:text-[#6A11CB]">
              {t('home')}
            </Link>
            <span>/</span>
            <Link to="/categories" className="transition-colors hover:text-[#6A11CB]">
              {t('categories')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#2B0B4E]">{categoryTitle}</span>
          </nav>
          <div className="mt-2 flex items-center gap-3">
            {category && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF5FF] ring-1 ring-[#EFE5FA]">
                <CategoryArtworkIcon
                  slug={category.slug}
                  categoryId={category.id}
                  className="h-7 w-7 shrink-0"
                />
              </span>
            )}
            <div>
              <h1 className="font-display text-[28px] font-extrabold leading-tight tracking-tight text-[#181028]">
                {categoryTitle}
              </h1>
              <p className="mt-0.5 text-[13px] font-medium tabular-nums text-[#685782]">
                {isLoading
                  ? t('loading')
                  : `${products.length} ${t('giftsFound')}`}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="desktop-cat-detail-sort"
              className="text-xs font-semibold text-[#685782]"
            >
              {t('sortBy')}
            </label>
            <select
              id="desktop-cat-detail-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CatalogSortOption)}
              className="h-9.5 cursor-pointer rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-xs font-semibold text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
            >
              <option value="featured">{t('sortFeatured')}</option>
              <option value="price-asc">{t('sortPriceLowHigh')}</option>
              <option value="price-desc">{t('sortPriceHighLow')}</option>
              <option value="discount">
                {language === 'bn' ? 'সর্বোচ্চ ছাড়' : 'Biggest Discount'}
              </option>
            </select>
          </div>
          <Link
            to="/shop"
            className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-[#E6D6FC] bg-[#FAF5FF] px-4 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB]/40 hover:bg-[#F1E4FF]"
          >
            <span>{t('allGifts')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-72 animate-pulse rounded-2xl border border-[#EBD8FF] bg-[#F8F2FF] lg:h-[340px]"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          title={t('catalogEmptyTitle')}
          description={t('catalogEmptyDesc')}
          icon={<Package className="h-5 w-5" />}
          action={
            <Link to="/shop">
              <Button size="sm">{t('allGifts')}</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
            {products.slice(0, visibleCount).map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                categoryLabel={category?.name}
                priority={idx < 4}
              />
            ))}
          </div>
          {products.length > visibleCount && (
            <div className="flex justify-center pt-2 lg:pt-4">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 16)}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[#DFC4FF] bg-[#FCFAFF] px-6 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB] hover:bg-white lg:h-11 lg:px-8 lg:text-[13px]"
              >
                <span>
                  {t('viewAll')} ({products.length - visibleCount}+)
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function WishlistPage() {
  const { wishlistIds, isWishlistLoading, refreshWishlist } = useCart();
  const { customerAccount, isAuthReady } = useAuth();
  const { data: products, isLoading: productsLoading } = useProducts();
  const { data: categories } = useCategories();
  const { t } = useLanguage();
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  useEffect(() => {
    if (customerAccount?.id) {
      void refreshWishlist();
    }
  }, [customerAccount?.id, refreshWishlist]);

  if (
    !isAuthReady ||
    (customerAccount &&
      (isWishlistLoading || (wishlistIds.length > 0 && productsLoading)))
  ) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="h-56 animate-pulse rounded-2xl border border-[#EFE3FF] bg-[#FAF5FF]" />
      </div>
    );
  }

  const productById = new Map(products.map((p) => [p.id, p]));
  const savedProducts = customerAccount
    ? wishlistIds
        .map((id) => productById.get(id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
    : [];

  if (!customerAccount || savedProducts.length === 0) {
    return (
      <div className="-mx-3.5 -my-4 bg-white sm:-mx-6 sm:-my-5 lg:mx-auto lg:my-0 lg:max-w-3xl lg:rounded-2xl">
        <EmptyWishlistView />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Mobile Header (< 900px — Preserved) */}
      <div className="gk-promo-gradient rounded-3xl border border-[#EBD8FF] p-6 sm:p-8 lg:hidden">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold text-[#3B0764] sm:text-3xl">
          <Heart className="h-6 w-6 fill-[#FF4D8D] text-[#FF4D8D] sm:h-7 sm:w-7" />
          <span>{t('wishlist')}</span>
        </h1>
        <p className="mt-1.5 text-sm text-[#4B2C70]">
          {customerAccount.fullName} ({customerAccount.email})
        </p>
      </div>

      {/* Clean Tailored Desktop Wishlist Header (>= 900px) */}
      <div className="hidden items-end justify-between gap-4 border-b border-[#EFE5FA] pb-5 lg:flex">
        <div>
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
          >
            <Link to="/" className="transition-colors hover:text-[#6A11CB]">
              {t('home')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#2B0B4E]">{t('wishlist')}</span>
          </nav>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-[28px] font-extrabold tracking-tight text-[#181028]">
            <Heart className="h-6 w-6 fill-[#FF4D8D] text-[#FF4D8D]" />
            <span>{t('wishlist')}</span>
          </h1>
          <p className="mt-0.5 text-[13px] font-medium text-[#685782]">
            {customerAccount.fullName} ·{' '}
            <span className="tabular-nums font-semibold text-[#1E1035]">
              {savedProducts.length} {savedProducts.length === 1 ? t('item') : t('items')}
            </span>
          </p>
        </div>

        <Link
          to="/shop"
          className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-[#E6D6FC] bg-[#FAF5FF] px-4 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB]/40 hover:bg-[#F1E4FF]"
        >
          <span>{t('exploreAllGifts')}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
        {savedProducts.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            categoryLabel={catMap.get(product.categoryId)}
          />
        ))}
      </div>
    </div>
  );
}
