import { Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  ImagePlus,
  MapPin,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import {
  useCategories,
  useProductReviews,
  useProducts,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import { OFFICIAL_STORE_DELIVERY_ADDRESS } from '../../config/seedData';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { ProductImage } from '../../components/ui/ProductImage';
import { ProductPrice } from '../../components/ui/ProductPrice';
import { ProductCard } from '../../components/storefront/ProductCard';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { DeliveryLocationEditorPanel } from '../../components/storefront/DeliveryLocationEditorPanel';

const LazyMobileProductDetailPage = lazyWithRetry(() =>
  import('../../components/storefront/MobileProductDetailPage').then((m) => ({
    default: m.MobileProductDetailPage,
  }))
);
import { openProductShare } from '../../components/storefront/ProductShareModal';
import { ProductReviewsSection } from '../../components/storefront/ProductReviewsSection';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { formatInr } from '../../utils/format';
import { calculateEstimatedDeliveryByPin } from '../../utils/deliveryEstimate';
import { getDateLocale } from '../../i18n/bengaliAutoTranslate';
import {
  buildWhatsAppPersonalizationUrl,
  getVisibleVariantGroups,
  isProductPersonalized,
  normalizeOfficialContactFields,
} from '../../utils/storefrontHelpers';

const LEGACY_PERSONALIZATION_PROMPT = 'enter custom name or message to print';

function normalizeBestForCustomization(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase() === LEGACY_PERSONALIZATION_PROMPT) return '';
  return trimmed;
}

export function ProductDetailPage() {
  const isDesktop = useIsDesktop();
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { customerAccount } = useAuth();
  const { data: products, isLoading } = useProducts();
  const { data: categories } = useCategories();
  const { data: settings } = useStoreSettings();
  const {
    location: deliveryLocation,
    locationLabel,
    locationPincode,
    status: locationStatus,
    errorCode: locationErrorCode,
    errorMessage: locationErrorMessage,
    gpsAddressHint,
    serviceability,
    savedAddressEntries,
    requestCurrentLocation,
    lookupManualPincode,
    confirmManualPincode,
    selectSavedAddress,
  } = useDeliveryLocation(settings?.deliveryZones);
  const { items, addToCart, toggleWishlist, isWishlisted } = useCart();
  const { pushToast } = useToast();
  const {
    language,
    t,
    translateCategory,
    localizeEntity,
    translateVariant,
  } = useLanguage();

  const product = products.find((p) => p.slug === slug);
  const { data: productReviews } = useProductReviews(product?.id);
  const approvedReviews = productReviews.filter((r) => r.isApproved !== false && !r.isSampleData);
  const liveRatingAvg =
    approvedReviews.length > 0
      ? (
          approvedReviews.reduce(
            (sum, r) => sum + Math.min(5, Math.max(1, Number(r.rating) || 5)),
            0
          ) / approvedReviews.length
        ).toFixed(1)
      : null;
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [personalizationText, setPersonalizationText] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | undefined>(undefined);
  const [photoFileName, setPhotoFileName] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [desktopLocationEditorOpen, setDesktopLocationEditorOpen] = useState(false);

  const deliveryEstimate = useMemo(
    () => calculateEstimatedDeliveryByPin(locationPincode, getDateLocale(language)),
    [locationPincode, language]
  );

  useEffect(() => {
    setActiveImageIdx(0);
    setPersonalizationText('');
    setPhotoPreviewUrl(undefined);
    setPhotoFileName(undefined);
    setPhotoError(null);
    setQuantity(1);
    if (product) {
      const defaults: Record<string, string> = {};
      getVisibleVariantGroups(product).forEach((v) => {
        if (v.options.length > 0) {
          defaults[v.name] = v.options[0];
        }
      });
      setSelectedVariants(defaults);
    }
  }, [product?.id]);

  if (isLoading) {
    return (
      <div className="h-96 animate-pulse rounded-3xl border border-[#EBD8FF] bg-[#F8F2FF]" />
    );
  }

  if (!product) {
    return (
      <EmptyState
        title={t('productNotFound')}
        description={t('productNotFoundDesc')}
        action={
          <Link to="/shop">
            <Button size="sm">{t('allGifts')}</Button>
          </Link>
        }
      />
    );
  }

  const category = categories.find((c) => c.id === product.categoryId);
  const displayProductName = localizeEntity(product.name, 'name', product.translations);
  const displayProductDesc = localizeEntity(
    product.description,
    'description',
    product.translations
  );
  const displayCategoryName = category
    ? translateCategory(category.name, category.translations)
    : undefined;
  const visibleVariantGroups = getVisibleVariantGroups(product);
  const personalized = isProductPersonalized(product);
  const isOutOfStock = product.availability === 'OUT_OF_STOCK' || product.stockCount <= 0;
  const bestForCustomization = normalizeBestForCustomization(product.personalizationPrompt);
  const saved = isWishlisted(product.id);
  const isInCart = items.some(
    (item) =>
      item.productId === product.id &&
      JSON.stringify(item.selectedVariants) === JSON.stringify(selectedVariants)
  );

  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: settings?.supportEmail,
    supportPhone: settings?.supportPhone,
    contactVersion: settings?.contactVersion,
    socialLinks: settings?.socialLinks,
  });

  const whatsappUrl = buildWhatsAppPersonalizationUrl(
    resolvedContact.supportPhone,
    product,
    selectedVariants
  );

  const relatedProducts = products
    .filter(
      (p) =>
        p.id !== product.id &&
        p.isActive &&
        !p.isArchived &&
        p.availability !== 'OUT_OF_STOCK' &&
        p.stockCount > 0
    )
    .sort(
      (a, b) =>
        Number(b.categoryId === product.categoryId) -
        Number(a.categoryId === product.categoryId)
    )
    .slice(0, 4);

  function handlePhotoSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      setPhotoError(
        language === 'bn'
          ? 'অনুগ্রহ করে JPG, PNG, অথবা WebP ছবি নির্বাচন করুন।'
          : 'Please choose a JPG, PNG, or WebP image file.'
      );
      return;
    }
    setPhotoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreviewUrl(reader.result);
        setPhotoFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddToCart() {
    if (!product) return;
    if (isInCart) {
      navigate('/cart');
      return;
    }
    if (isOutOfStock) return;
    addToCart(product, {
      quantity,
      selectedVariants,
      personalizationDetails: personalizationText,
      customPhotoFileName: photoFileName,
      customPhotoPreviewUrl: photoPreviewUrl,
    });
    pushToast({
      title: t('addedToCart'),
      variant: 'success',
      compact: true,
    });
  }

  function handleBuyNow() {
    if (!product || isOutOfStock) return;
    if (!isInCart) {
      addToCart(product, {
        quantity,
        selectedVariants,
        personalizationDetails: personalizationText,
        customPhotoFileName: photoFileName,
        customPhotoPreviewUrl: photoPreviewUrl,
      });
    }
    if (!customerAccount) {
      pushToast({
        title: t('checkoutLoginNotice'),
        variant: 'info',
        compact: true,
      });
      navigate('/account', {
        state: {
          from: '/checkout',
          reason: 'checkout',
        },
      });
      return;
    }
    navigate('/checkout');
  }

  const galleryImages = product.images.length > 0 ? product.images : [''];
  const safeActiveImageIdx =
    activeImageIdx >= 0 && activeImageIdx < galleryImages.length ? activeImageIdx : 0;

  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense
          fallback={
            <div className="flex min-h-[55vh] items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
            </div>
          }
        >
          <LazyMobileProductDetailPage
            product={product}
            category={category}
            categories={categories}
            products={products}
            supportPhone={resolvedContact.supportPhone}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="space-y-10">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#6E5B85]"
        >
          <Link to="/" className="hover:text-[#6A11CB]">
            {t('home')}
          </Link>
          <span>/</span>
          <Link to="/categories" className="hover:text-[#6A11CB]">
            {t('categories')}
          </Link>
          {category && displayCategoryName && (
            <>
              <span>/</span>
              <Link to={`/category/${category.slug}`} className="hover:text-[#6A11CB]">
                {displayCategoryName}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="truncate font-semibold text-[#2B0B4E]">{displayProductName}</span>
        </nav>

        {/* Main Split Module */}
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start xl:gap-10">
          {/* Left: Sticky Product Gallery + Left Vertical Thumbnail Rail (xl) */}
          <div className="lg:col-span-6 lg:sticky lg:top-[132px]">
            <div className="flex flex-col gap-3.5 xl:flex-row-reverse xl:items-start">
              <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white p-4">
                <div className="relative overflow-hidden rounded-xl bg-white">
                  <ProductImage
                    src={galleryImages[safeActiveImageIdx]}
                    alt={product.name}
                    aspectClass="aspect-square"
                  />
                  {galleryImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveImageIdx(
                            (prev) => (prev - 1 + galleryImages.length) % galleryImages.length
                          )
                        }
                        aria-label="Previous product photo"
                        className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#EAE0F6] bg-white/95 text-[#2B0B4E] shadow-sm transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveImageIdx((prev) => (prev + 1) % galleryImages.length)
                        }
                        aria-label="Next product photo"
                        className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-[#EAE0F6] bg-white/95 text-[#2B0B4E] shadow-sm transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-[#1E1035]/72 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white backdrop-blur-[2px]">
                        {safeActiveImageIdx + 1} / {galleryImages.length}
                      </span>
                    </>
                  )}
                  <div className="absolute right-3 top-3 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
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
                      }}
                      aria-label="Toggle wishlist"
                      className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border shadow-xs transition-colors ${
                        saved
                          ? 'border-[#FF4D8D] bg-[#FFF0F6] text-[#FF4D8D]'
                          : 'border-[#EAE0F6] bg-white/95 text-[#6A11CB] hover:bg-[#FAF5FF]'
                      }`}
                    >
                      <Heart className={`h-5 w-5 ${saved ? 'fill-[#FF4D8D]' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openProductShare(product)}
                      aria-label={`${t('share')} ${displayProductName}`}
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#EAE0F6] bg-white/95 text-[#6A11CB] shadow-xs transition-colors hover:border-[#FF4D8D] hover:bg-[#FFF0F6] hover:text-[#FF4D8D]"
                    >
                      <Share2 className="h-4 w-4 stroke-[2.2]" />
                    </button>
                  </div>
                </div>
              </div>

              {galleryImages.length > 1 && (
                <div className="flex gap-2.5 overflow-x-auto pb-1 xl:w-[82px] xl:shrink-0 xl:flex-col xl:overflow-x-visible xl:pb-0">
                  {galleryImages.map((img, idx) => (
                    <button
                      key={`${img}-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`h-[76px] w-[76px] shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-white p-1 transition-all xl:h-[82px] xl:w-[82px] ${
                        idx === safeActiveImageIdx
                          ? 'border-[#6A11CB] shadow-xs'
                          : 'border-[#EAE0F6] opacity-75 hover:border-[#C9B3EA] hover:opacity-100'
                      }`}
                    >
                      <ProductImage
                        src={img}
                        alt={`${product.name} view ${idx + 1}`}
                        aspectClass="aspect-square"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Clean Single-Elevation Purchase & Personalization Column */}
          <div className="space-y-6 rounded-2xl border border-[#EAE0F6] bg-white p-7 lg:col-span-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="font-mono text-xs font-semibold text-[#7A6894]">
                    {displayCategoryName}
                    {product.sku?.trim() ? ` · ${product.sku.trim()}` : ''}
                  </p>
                  <span className="text-[#DCD0EF]">·</span>
                  <span
                    className={`text-xs font-bold ${
                      isOutOfStock ? 'text-rose-600' : 'text-[#008C1E]'
                    }`}
                  >
                    {isOutOfStock ? 'Unavailable' : 'In Stock'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openProductShare(product)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE0F6] bg-[#FAF6FF] px-3 py-1 text-xs font-bold text-[#6A11CB] whitespace-nowrap transition-colors hover:border-[#6A11CB] hover:bg-[#F3E8FF]"
                >
                  <Share2 className="h-3.5 w-3.5 stroke-[2.2]" />
                  <span>{t('share')}</span>
                </button>
              </div>
              <h1 className="mt-2 font-display text-[26px] font-extrabold leading-tight tracking-tight text-[#181028] xl:text-[30px]">
                {displayProductName}
              </h1>

              {liveRatingAvg && (
                <a
                  href="#customer-reviews"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#4B3963] hover:text-[#6A11CB]"
                >
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-2 py-0.5 font-extrabold text-amber-700 tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {liveRatingAvg}
                  </span>
                  <span>
                    {language === 'bn'
                      ? `${approvedReviews.length}টি যাচাইকৃত রিভিউ`
                      : `${approvedReviews.length} Verified ${approvedReviews.length === 1 ? 'Review' : 'Reviews'}`}
                  </span>
                </a>
              )}

              {/* Pricing Row */}
              <div className="mt-3.5">
                <ProductPrice
                  priceInr={product.priceInr}
                  compareAtPriceInr={product.compareAtPriceInr}
                  size="lg"
                  showSavings
                />
              </div>
              <p className="mt-1 text-xs text-[#6E5B85]">
                {t('inclusiveOfTaxes')} · {t('codLabel')}
              </p>

              {displayProductDesc && (
                <p className="mt-3.5 whitespace-pre-line text-sm leading-relaxed text-[#4B3963]">
                  {displayProductDesc}
                </p>
              )}

              {bestForCustomization && (
                <div className="mt-3 rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] px-3.5 py-2.5 text-xs">
                  <span className="font-bold text-[#4C1D95]">Best For Customization: </span>
                  <span className="font-medium text-[#3B2654]">{bestForCustomization}</span>
                </div>
              )}
            </div>

            {/* Filtered Variants (Hides Capacity / Handle Style, matching Mobile) */}
            {visibleVariantGroups.length > 0 && (
              <div className="space-y-4 border-t border-[#EFE3FF] pt-4">
                {visibleVariantGroups.map((group) => (
                  <div key={group.name}>
                    <p className="text-xs font-bold text-[#2B0B4E]">
                      {translateVariant(group.name)}:{' '}
                      <span className="text-[#6A11CB]">
                        {translateVariant(selectedVariants[group.name] ?? group.options[0])}
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {group.options.map((opt) => {
                        const active = selectedVariants[group.name] === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [group.name]: opt,
                              }))
                            }
                            className={`min-h-[38px] cursor-pointer rounded-xl px-4 text-xs font-bold transition-all ${
                              active
                                ? 'bg-[#6A11CB] text-white shadow-sm'
                                : 'border border-[#EBD8FF] bg-[#FAF6FF] text-[#2B0B4E] hover:border-[#6A11CB]/50'
                            }`}
                          >
                            {translateVariant(opt)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Personalization & WhatsApp Photo Sharing Card (Matches Mobile) */}
            {personalized && (
              <div className="space-y-4 rounded-2xl border border-[#EBD8FF] bg-[#FAF6FF] p-4">
                {product.supportsPersonalization && (
                  <div>
                    <label className="block text-xs font-bold text-[#2B0B4E]">
                      {language === 'bn'
                        ? 'পার্সোনালাইজেশন নোট / কাস্টম নাম'
                        : 'Personalization Note / Custom Name'}
                    </label>
                    <input
                      type="text"
                      value={personalizationText}
                      onChange={(e) => setPersonalizationText(e.target.value)}
                      maxLength={120}
                      placeholder={
                        language === 'bn'
                          ? t('personalizationPlaceholder')
                          : 'Enter custom name, date, or short message'
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 py-2.5 text-sm text-[#2B0B4E] focus:border-[#6A11CB] focus:outline-none"
                    />
                  </div>
                )}

                {product.supportsPhotoUpload && (
                  <div>
                    <label className="block text-xs font-bold text-[#2B0B4E]">
                      {language === 'bn'
                        ? 'কাস্টম ছবি যুক্ত করুন (ঐচ্ছিক)'
                        : 'Attach Custom Photo (Optional)'}
                    </label>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3">
                      <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#6A11CB]/50 bg-white px-4 text-xs font-bold text-[#6A11CB] hover:bg-[#FFF0F6]">
                        <ImagePlus className="h-4 w-4 text-[#FF4D8D]" />
                        <span>
                          {photoFileName ? t('changePhoto') : t('uploadPhoto')}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoSelect}
                          className="sr-only"
                        />
                      </label>

                      {photoPreviewUrl && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-[#EBD8FF] bg-white p-1.5 pr-3">
                          <img
                            src={photoPreviewUrl}
                            alt="Uploaded custom preview"
                            className="h-10 w-10 rounded-lg bg-[#FAF7FD] object-contain object-center"
                          />
                          <span className="max-w-[160px] truncate text-xs font-semibold text-[#2B0B4E]">
                            {photoFileName}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoPreviewUrl(undefined);
                              setPhotoFileName(undefined);
                            }}
                            aria-label={t('removePhoto')}
                            className="cursor-pointer rounded-lg p-1 text-[#6E5B85] hover:bg-[#FFF0F6] hover:text-[#C81E68]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    {photoError && (
                      <p className="mt-1 text-xs font-semibold text-[#C81E68]">
                        {photoError}
                      </p>
                    )}
                  </div>
                )}

                {/* WhatsApp Direct Customization Share Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-emerald-900">
                      {language === 'bn'
                        ? 'হোয়াটসঅ্যাপে ছবি বা কাস্টম তথ্য পাঠান'
                        : 'Share Photos or Custom Details on WhatsApp'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-800/80">
                      {language === 'bn'
                        ? `উচ্চ-মানের ছবি বা বিশেষ প্রিন্টের নির্দেশনা সরাসরি GiftKart-এ পাঠান (${resolvedContact.supportPhone})।`
                        : `Send high-resolution photos or special print instructions directly to GiftKart (${resolvedContact.supportPhone}).`}
                    </p>
                  </div>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#15803D]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{language === 'bn' ? 'হোয়াটসঅ্যাপ স্টুডিও' : 'WhatsApp Studio'}</span>
                  </a>
                </div>
              </div>
            )}

            {/* Quantity + Add to Cart + Buy Now */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-[#2B0B4E]">{t('quantity')}</span>
                <div className="inline-flex h-10 items-center rounded-lg border border-[#DFD2F2] bg-[#FAF6FF] px-1">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#2B0B4E] hover:bg-white"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[34px] text-center font-mono text-sm font-bold tabular-nums text-[#2B0B4E]">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(Math.max(1, product.stockCount), q + 1))
                    }
                    disabled={isOutOfStock}
                    aria-label="Increase quantity"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#2B0B4E] hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    isOutOfStock ? 'text-rose-600' : 'text-[#6E5B85]'
                  }`}
                >
                  {isOutOfStock
                    ? 'Unavailable (Out of Stock)'
                    : `${product.stockCount} ${t('available')}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={!isInCart && isOutOfStock}
                  className={`flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    isInCart
                      ? 'border-2 border-[#6A11CB] bg-[#F5ECFF] text-[#6A11CB] hover:bg-[#EDE0FF]'
                      : 'border-2 border-[#6A11CB] bg-white text-[#6A11CB] hover:bg-[#FAF5FF]'
                  }`}
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>
                    {isInCart
                      ? t('goToCart')
                      : !isOutOfStock
                        ? t('addToCart')
                        : 'Unavailable'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={isOutOfStock}
                  className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-sm font-bold text-white shadow-[0_10px_24px_-8px_rgba(106,17,203,0.45)] transition-all hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Zap className="h-4 w-4" />
                  <span>{t('buyNow')} · {formatInr(product.priceInr * quantity)}</span>
                </button>
              </div>
            </div>

            {/* Accurate Delivery Location & PIN-Based Estimated Delivery Checker */}
            <div className="rounded-xl border border-[#EFE3FF] bg-[#FAF7FF] p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#6E5B85]">
                      Deliver to
                      {deliveryLocation?.source === 'saved_address'
                        ? ` · Saved Address${deliveryLocation.savedAddressLabel ? ` (${deliveryLocation.savedAddressLabel})` : ''}`
                        : deliveryLocation?.source === 'gps'
                          ? ' · Current GPS Location'
                          : deliveryLocation?.source === 'manual_pin'
                            ? ' · Selected PIN'
                            : ''}
                    </p>
                    <p className="text-sm font-extrabold text-[#1E1035]">
                      {locationStatus === 'detecting'
                        ? 'Detecting accurate location...'
                        : locationLabel || 'Select delivery location or PIN code'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDesktopLocationEditorOpen((prev) => !prev)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#DFC4FF] bg-white px-2.5 py-1 text-xs font-bold text-[#6A11CB] transition-colors hover:bg-[#F5ECFF]"
                >
                  <Pencil className="h-3 w-3" />
                  <span>{desktopLocationEditorOpen ? 'Close' : 'Edit'}</span>
                </button>
              </div>

              <div className="mt-2.5 border-t border-[#EFE3FF] pt-2.5 text-xs">
                {deliveryEstimate ? (
                  <div className="space-y-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[#3B2654]">
                      <Truck className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                      <span>
                        Estimated delivery by{' '}
                        <strong className="text-[#2B0B4E]">
                          {deliveryEstimate.formattedDate}
                        </strong>
                      </span>
                      <span className="inline-block rounded bg-[#EFE3FF] px-1.5 py-0.5 text-[10.5px] font-bold text-[#6A11CB]">
                        {deliveryEstimate.isNextDay ? 'Next-day estimate' : '7-day estimate'}
                      </span>
                    </p>
                    <p
                      className={`pl-5 text-[11.5px] font-semibold ${
                        isOutOfStock ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {isOutOfStock
                        ? 'Product currently out of stock'
                        : `${serviceability.label} for PIN ${deliveryEstimate.pincode}`}
                    </p>
                  </div>
                ) : (
                  <p className="text-[#6E5B85]">
                    Enter a valid 6-digit delivery PIN code or allow GPS to view estimated delivery date and serviceability.
                  </p>
                )}
              </div>

              {(desktopLocationEditorOpen || !locationPincode) && (
                <div className="mt-3 border-t border-[#EFE3FF] pt-3">
                  <DeliveryLocationEditorPanel
                    compact
                    currentLocation={deliveryLocation}
                    status={locationStatus}
                    errorCode={locationErrorCode}
                    errorMessage={locationErrorMessage}
                    gpsAddressHint={gpsAddressHint}
                    savedAddressEntries={savedAddressEntries}
                    onRequestGps={() => requestCurrentLocation(true)}
                    onLookupPincode={lookupManualPincode}
                    onConfirmPincode={confirmManualPincode}
                    onSelectSavedAddress={selectSavedAddress}
                    onApplied={(label) => {
                      setDesktopLocationEditorOpen(false);
                      pushToast({
                        title: 'Delivery location updated',
                        description: label === 'GPS Location' ? undefined : label,
                        variant: 'success',
                        compact: true,
                      });
                    }}
                  />
                </div>
              )}
            </div>

            {/* Trust & Delivery Strip */}
            <div className="grid grid-cols-3 gap-3 border-t border-[#EFE3FF] pt-4 text-xs text-[#594A6B]">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D8D]" />
                <span>
                  {t('deliveryZone')}:{' '}
                  <strong className="text-[#2B0B4E]">
                    {OFFICIAL_STORE_DELIVERY_ADDRESS}
                  </strong>
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                <span>{t('codLabel')}</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {personalized
                    ? language === 'bn'
                      ? 'কাস্টমাইজড পণ্য ফেরতযোগ্য নয়'
                      : 'Customized items are non-returnable'
                    : language === 'bn'
                      ? 'অব্যবহৃত পণ্যে ৭ দিনের রিটার্ন'
                      : '7-day return on unused items'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Verified Customer Reviews */}
        <ProductReviewsSection product={product} />

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <section className="border-t border-[#EFE5FA] pt-8">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-[22px] font-extrabold tracking-tight text-[#181028]">
                {t('relatedGifts')}
              </h2>
              <Link
                to="/shop"
                className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#6A11CB] transition-colors hover:text-[#FF4D8D]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{t('exploreAllGifts')}</span>
              </Link>
            </div>
            <div className="grid grid-cols-4 gap-5">
              {relatedProducts.map((rel) => (
                <ProductCard
                  key={rel.id}
                  product={rel}
                  categoryLabel={categories.find((c) => c.id === rel.categoryId)?.name}
                />
              ))}
            </div>
          </section>
        )}
      </div>
  );
}
