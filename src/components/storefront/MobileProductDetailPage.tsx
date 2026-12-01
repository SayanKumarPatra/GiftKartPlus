import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Heart,
  LocateFixed,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Share2,
  ShoppingCart,
  Star,
  TicketPercent,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import type { Category, Coupon, Product, ProductReview } from '../../types';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  useCoupons,
  useCustomerOrders,
  useProductReviews,
  useSavedAddresses,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { formatZoneLabel, useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import { services } from '../../services/registry';
import { ProductImage } from '../ui/ProductImage';
import { formatInr } from '../../utils/format';
import { cleanWhatsAppDigits } from '../../utils/storefrontHelpers';
import { getDateLocale } from '../../i18n/bengaliAutoTranslate';
import type { LanguageCode } from '../../i18n/translations';
import { openProductShare } from './ProductShareModal';
import { ProductReviewModal, type ReviewModalTarget } from './ProductReviewModal';

interface MobileProductDetailPageProps {
  product: Product;
  category?: Category;
  categories: Category[];
  products: Product[];
  supportPhone?: string;
}

const SAFE_PHOTO_SRC =
  /^(https?:\/\/|\/|data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$)/i;

function getSafeReviewPhotos(photos?: string[]): string[] {
  if (!Array.isArray(photos)) return [];
  return photos.filter((src) => typeof src === 'string' && SAFE_PHOTO_SRC.test(src));
}

function formatReviewDate(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats an expected delivery date string (e.g. "Monday, 7 Dec") from existing DeliveryZone.estimatedDays.
 */
function buildExpectedDeliveryDate(
  estimatedDaysRaw: string | undefined,
  language: LanguageCode
): string {
  const raw = (estimatedDaysRaw || '').trim();
  const locale = getDateLocale(language);
  const fmt = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  if (!raw) {
    const target = new Date();
    target.setDate(target.getDate() + 3);
    return fmt.format(target);
  }

  const lower = raw.toLowerCase();
  if (lower.includes('same day') || lower.includes('today')) {
    return `Today, ${new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
    }).format(new Date())}`;
  }

  const numbers =
    raw
      .match(/\d+/g)
      ?.map((n) => parseInt(n, 10))
      .filter((n) => n >= 0 && n <= 30) ?? [];

  if (numbers.length > 0) {
    const maxDay = Math.max(...numbers);
    const target = new Date();
    target.setDate(target.getDate() + maxDay);
    return fmt.format(target);
  }

  return raw;
}

function isCouponCurrentlyActive(coupon: Coupon): boolean {
  if (!coupon.isActive) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  if (coupon.validFrom && todayIso < coupon.validFrom.slice(0, 10)) return false;
  if (coupon.validUntil && todayIso > coupon.validUntil.slice(0, 10)) return false;
  return true;
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.6 5.95L0 24l6.32-1.66a11.84 11.84 0 0 0 5.74 1.46h.01c6.55 0 11.89-5.34 11.89-11.9 0-3.18-1.24-6.17-3.44-8.42ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.75.98 1-3.65-.24-.37a9.84 9.84 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.91-9.89 2.64 0 5.13 1.03 7 2.9a9.82 9.82 0 0 1 2.9 7c0 5.46-4.44 9.89-9.89 9.89Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.21 5.08 4.5.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  );
}

function buildDefaultVariants(targetProduct: Product): Record<string, string> {
  const defaults: Record<string, string> = {};
  targetProduct.variants.forEach((variant) => {
    if (variant.options.length > 0) {
      defaults[variant.name] = variant.options[0];
    }
  });
  return defaults;
}

export function MobileProductDetailPage({
  product,
  category,
  products,
  supportPhone,
}: MobileProductDetailPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { customerAccount } = useAuth();
  const { items, addToCart, toggleWishlist, isWishlisted } = useCart();
  const { pushToast } = useToast();
  const { language, t, translateCategory, localizeEntity, translateVariant } = useLanguage();

  // Existing real store data hooks (zero DB/schema changes)
  const { data: settings } = useStoreSettings();
  const { data: coupons } = useCoupons();
  const { data: allReviews, refresh: refreshReviews } = useProductReviews();
  const { data: customerOrders } = useCustomerOrders(
    customerAccount?.id,
    customerAccount?.email
  );
  const { data: savedAddresses } = useSavedAddresses(customerAccount?.id);

  // Existing delivery location hook
  const {
    locationLabel,
    status: locationStatus,
    matchedZone,
    requestCurrentLocation,
    selectManualLocation,
  } = useDeliveryLocation(settings?.deliveryZones);

  const displayName = localizeEntity(product.name, 'name', product.translations);
  const displayDesc = localizeEntity(
    product.description?.trim() || product.shortDescription?.trim() || '',
    'description',
    product.translations
  );
  const displayCategoryName = category
    ? translateCategory(category.name, category.translations)
    : undefined;
  const sidebarParam = category?.slug || 'all-gifts';

  // Image gallery & variant selection state
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() =>
    buildDefaultVariants(product)
  );
  const touchStartX = useRef<number | null>(null);

  // Accordion states: both start cleanly collapsed (arrow pointing down) matching reference design
  const [productDetailsOpen, setProductDetailsOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);

  // Coupon modal state (wired to existing services.promotions.validateCoupon)
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponError, setCouponError] = useState('');
  const [couponValidating, setCouponValidating] = useState(false);

  // Delivery location edit modal state
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [manualLocationInput, setManualLocationInput] = useState('');
  const [manualLocationError, setManualLocationError] = useState('');

  // Review write modal & image lightbox state
  const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const reviewsSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setActiveImageIdx(0);
    setSelectedVariants(buildDefaultVariants(product));
    setAppliedCouponCode('');
    setCouponDiscount(0);
    setCouponInput('');
    setCouponError('');
    setProductDetailsOpen(false);
    setReviewsOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [product.id]);

  // Real approved reviews for THIS product
  const liveReviews = useMemo(
    () =>
      allReviews
        .filter(
          (r) =>
            r.productId === product.id &&
            r.isApproved !== false &&
            !r.isSampleData &&
            Boolean(r.authorName?.trim()) &&
            Boolean(
              r.comment?.trim() || (Array.isArray(r.photos) && r.photos.length > 0)
            )
        )
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt).getTime() -
            new Date(a.updatedAt || a.createdAt).getTime()
        ),
    [allReviews, product.id]
  );

  const reviewStats = useMemo(() => {
    const count = liveReviews.length;
    if (count === 0) {
      return {
        avg: 0,
        avgText: '',
        count: 0,
        breakdown: [5, 4, 3, 2, 1].map((s) => ({ star: s, count: 0, pct: 0 })),
      };
    }
    const sum = liveReviews.reduce(
      (acc, r) => acc + Math.min(5, Math.max(1, Number(r.rating) || 5)),
      0
    );
    const breakdown = [5, 4, 3, 2, 1].map((star) => {
      const c = liveReviews.filter((r) => Math.round(r.rating) === star).length;
      return { star, count: c, pct: Math.round((c / count) * 100) };
    });
    const avg = Number((sum / count).toFixed(1));
    return {
      avg,
      avgText: avg.toFixed(1),
      count,
      breakdown,
    };
  }, [liveReviews]);

  // Real rating lookup map for Similar Products (zero demo ratings)
  const ratingMapByProductId = useMemo(() => {
    const buckets: Record<string, { sum: number; count: number }> = {};
    for (const r of allReviews) {
      if (
        r.isApproved === false ||
        r.isSampleData ||
        !r.authorName?.trim() ||
        !(r.comment?.trim() || (Array.isArray(r.photos) && r.photos.length > 0))
      ) {
        continue;
      }
      if (!buckets[r.productId]) {
        buckets[r.productId] = { sum: 0, count: 0 };
      }
      buckets[r.productId].sum += Math.min(5, Math.max(1, Number(r.rating) || 5));
      buckets[r.productId].count += 1;
    }
    const result: Record<string, { avg: string; count: number }> = {};
    for (const [pid, stat] of Object.entries(buckets)) {
      if (stat.count > 0) {
        result[pid] = {
          avg: (stat.sum / stat.count).toFixed(1),
          count: stat.count,
        };
      }
    }
    return result;
  }, [allReviews]);

  // Verified delivered order check for Write / Edit Review
  const eligibleDeliveredOrder = useMemo(() => {
    if (!customerAccount) return null;
    return (
      customerOrders.find((order) => {
        const statusLower = String(order.fulfillmentStatus || '').trim().toLowerCase();
        if (statusLower !== 'delivered' && statusLower !== 'completed') return false;
        return order.items.some((item) => item.productId === product.id);
      }) ?? null
    );
  }, [customerAccount, customerOrders, product.id]);

  const myExistingReview = useMemo(() => {
    if (!eligibleDeliveredOrder) return undefined;
    return liveReviews.find(
      (r) => r.orderId === eligibleDeliveredOrder.id && r.productId === product.id
    );
  }, [eligibleDeliveredOrder, liveReviews, product.id]);

  // Active coupons from existing DB (strictly genuine, non-expired)
  const activeCoupons = useMemo(
    () => coupons.filter((c) => isCouponCurrentlyActive(c)),
    [coupons]
  );

  // Price & genuine discount calculation
  const originalPriceInr =
    product.compareAtPriceInr && product.compareAtPriceInr > product.priceInr
      ? product.compareAtPriceInr
      : null;

  const discountPct = originalPriceInr
    ? Math.round(((originalPriceInr - product.priceInr) / originalPriceInr) * 100)
    : 0;

  // Delivery location & expected date derived from existing settings/zones/savedAddresses
  const defaultSavedAddress = useMemo(
    () => savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0] ?? null,
    [savedAddresses]
  );

  const resolvedLocationPrimary = useMemo(() => {
    if (locationLabel) return locationLabel;
    if (defaultSavedAddress?.pincode) return defaultSavedAddress.pincode;
    if (defaultSavedAddress) {
      return [defaultSavedAddress.city, defaultSavedAddress.state].filter(Boolean).join(', ');
    }
    return '';
  }, [locationLabel, defaultSavedAddress]);

  const activeDeliveryZones = useMemo(
    () => (settings?.deliveryZones ?? []).filter((z) => z.isActive),
    [settings?.deliveryZones]
  );

  const effectiveDeliveryZone = matchedZone ?? activeDeliveryZones[0] ?? null;

  const expectedDeliveryDate = useMemo(
    () => buildExpectedDeliveryDate(effectiveDeliveryZone?.estimatedDays, language),
    [effectiveDeliveryZone?.estimatedDays, language]
  );

  const isInCart = useMemo(() => {
    const selectedSig = JSON.stringify(selectedVariants);
    return items.some(
      (item) =>
        item.productId === product.id &&
        JSON.stringify(item.selectedVariants) === selectedSig
    );
  }, [items, product.id, selectedVariants]);

  const galleryImages = useMemo(
    () => (product.images.length > 0 ? product.images : ['']),
    [product.images]
  );

  const safeImageIdx =
    activeImageIdx >= 0 && activeImageIdx < galleryImages.length ? activeImageIdx : 0;

  // Genuine product-specific options only
  const visibleVariantGroups = useMemo(() => {
    return product.variants.filter((group) => {
      if (group.options.length <= 1) return false;
      const normalized = group.name.trim().toLowerCase();
      if (normalized === 'capacity' || normalized === 'handle style') {
        return false;
      }
      return true;
    });
  }, [product.variants]);

  // Admin-controlled customization flag (strictly hidden when disabled for this product)
  const showPersonalizationCard = Boolean(
    product.supportsPersonalization || product.supportsPhotoUpload
  );

  const whatsappHref = useMemo(() => {
    const prefilled = product.supportsPhotoUpload
      ? `Hello GiftKart! After placing my order, I would like to send my photo and custom message for "${product.name}".`
      : `Hello GiftKart! After placing my order, I would like to send my custom text for "${product.name}".`;
    const encoded = encodeURIComponent(prefilled);
    const digitsOnly = cleanWhatsAppDigits(supportPhone);
    return `https://wa.me/${digitsOnly}?text=${encoded}`;
  }, [product.name, product.supportsPhotoUpload, supportPhone]);

  // Real specifications built strictly from existing product DB fields
  const productSpecs = useMemo(() => {
    const rows: { label: string; value: string }[] = [];
    if (displayCategoryName) {
      rows.push({ label: 'Category', value: displayCategoryName });
    }
    if (product.sku?.trim()) {
      rows.push({ label: 'Product Code', value: product.sku.trim() });
    }
    rows.push({
      label: 'Availability',
      value: product.stockCount > 0 ? 'In Stock' : 'Out of Stock',
    });
    if (product.occasionTags.length > 0) {
      rows.push({
        label: 'Best For',
        value: product.occasionTags.slice(0, 4).join(', '),
      });
    }
    for (const group of visibleVariantGroups) {
      rows.push({
        label: translateVariant(group.name),
        value: group.options.map((opt) => translateVariant(opt)).join(', '),
      });
    }
    if (showPersonalizationCard) {
      rows.push({
        label: 'Customization',
        value: product.supportsPhotoUpload
          ? 'Custom Photo & Message via WhatsApp'
          : 'Custom Text via WhatsApp',
      });
    }
    return rows;
  }, [
    displayCategoryName,
    product.sku,
    product.stockCount,
    product.occasionTags,
    product.supportsPhotoUpload,
    visibleVariantGroups,
    showPersonalizationCard,
    translateVariant,
  ]);

  // Existing recommendation logic reused for Similar Products horizontal swipe strip
  const similarProducts = useMemo(() => {
    const productOccasions = new Set(product.occasionTags);
    return products
      .filter(
        (item) =>
          item.isActive &&
          !item.isArchived &&
          item.id !== product.id &&
          item.stockCount > 0
      )
      .sort((a, b) => {
        const sameCatDiff =
          Number(b.categoryId === product.categoryId) -
          Number(a.categoryId === product.categoryId);
        if (sameCatDiff !== 0) return sameCatDiff;

        const aSharedOccasions = a.occasionTags.filter((tag) =>
          productOccasions.has(tag)
        ).length;
        const bSharedOccasions = b.occasionTags.filter((tag) =>
          productOccasions.has(tag)
        ).length;
        if (bSharedOccasions !== aSharedOccasions) {
          return bSharedOccasions - aSharedOccasions;
        }

        return (
          Number(b.isBestSeller || b.isFeatured) - Number(a.isBestSeller || a.isFeatured)
        );
      })
      .slice(0, 8);
  }, [products, product.id, product.categoryId, product.occasionTags]);

  const similarViewAllHref = category?.slug
    ? `/category/${encodeURIComponent(category.slug)}`
    : '/shop';

  const isOutOfStock = product.stockCount <= 0;

  function handleGalleryTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function handleGalleryTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (touchStartX.current === null || galleryImages.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const deltaX = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(deltaX) < 36) return;
    if (deltaX < 0) {
      setActiveImageIdx((prev) => (prev + 1) % galleryImages.length);
    } else {
      setActiveImageIdx((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
    }
  }

  async function applyCouponCode(rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setCouponError(t('enterValidCoupon'));
      return;
    }
    setCouponValidating(true);
    setCouponError('');
    try {
      const res = await services.promotions.validateCoupon(code, product.priceInr);
      if (!res.valid || res.discountInr <= 0) {
        setCouponError(res.message || t('enterValidCoupon'));
        return;
      }
      setAppliedCouponCode(code);
      setCouponDiscount(res.discountInr);
      setCouponInput(code);
      setCouponModalOpen(false);
      pushToast({
        title: `${code} ${t('couponAppliedToast')}`,
        variant: 'success',
        compact: true,
      });
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : t('enterValidCoupon'));
    } finally {
      setCouponValidating(false);
    }
  }

  function handleClearCoupon() {
    setAppliedCouponCode('');
    setCouponDiscount(0);
    setCouponInput('');
    setCouponError('');
  }

  function openDeliveryEditor() {
    setManualLocationInput(locationLabel || defaultSavedAddress?.pincode || '');
    setManualLocationError('');
    setDeliveryModalOpen(true);
  }

  function handleSaveManualLocation(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manualLocationInput.trim();
    if (!cleaned || cleaned.length < 3) {
      setManualLocationError('Please enter a valid city, area, or 6-digit PIN code.');
      return;
    }
    setManualLocationError('');
    selectManualLocation(cleaned);
    setDeliveryModalOpen(false);
    pushToast({
      title: `Delivery location updated to ${cleaned}`,
      variant: 'success',
      compact: true,
    });
  }

  function handleOpenReviewsFromSummary() {
    setReviewsOpen(true);
    window.setTimeout(() => {
      reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function openWriteReview() {
    if (!eligibleDeliveredOrder || !customerAccount) return;
    setReviewTarget({
      orderId: eligibleDeliveredOrder.id,
      orderNumber: eligibleDeliveredOrder.orderNumber,
      productId: product.id,
      productName: product.name,
      productImage: product.images[0],
      customerId: customerAccount.id,
      customerEmail: customerAccount.email,
      customerPhone: customerAccount.phone || eligibleDeliveredOrder.customer.phone,
      authorName: customerAccount.fullName || eligibleDeliveredOrder.customer.fullName,
      existingReview: myExistingReview,
    });
  }

  function handleAddToCart() {
    if (isInCart) {
      navigate('/cart');
      return;
    }
    if (isOutOfStock) return;
    addToCart(product, {
      quantity: 1,
      selectedVariants,
    });
    pushToast({
      title: t('addedToCart'),
      variant: 'success',
      compact: true,
    });
  }

  function handleBuyNow() {
    if (isOutOfStock) return;
    addToCart(product, {
      quantity: 1,
      selectedVariants,
    });
    navigate('/checkout', {
      state:
        appliedCouponCode && couponDiscount > 0
          ? {
              couponCode: appliedCouponCode,
              couponDiscount,
            }
          : undefined,
    });
  }

  function handleWishlistAction(targetProductId: string) {
    if (!customerAccount) {
      navigate('/account', {
        state: {
          from: `${location.pathname}${location.search}`,
          reason: 'wishlist',
        },
      });
      return;
    }
    toggleWishlist(targetProductId);
  }

  const productWishlisted = isWishlisted(product.id);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-white pb-[154px] text-[#111111]">
      {/* =====================================================================
          1. PRODUCT IMAGE GALLERY (Preserved Exactly As Before)
         ===================================================================== */}
      <section aria-label="Product photos">
        <div
          onTouchStart={handleGalleryTouchStart}
          onTouchEnd={handleGalleryTouchEnd}
          className="relative w-full overflow-hidden rounded-none border-b border-[#EBD8FF]/70 bg-[#FDF7FC]"
        >
          <ProductImage
            src={galleryImages[safeImageIdx]}
            alt={product.name}
            aspectClass="aspect-[4/3]"
          />

          <div className="absolute right-2.5 top-2.5 z-10 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => handleWishlistAction(product.id)}
              aria-label={
                productWishlisted ? t('removeFromWishlist') : t('saveToWishlist')
              }
              className={`flex h-9 w-9 items-center justify-center rounded-full bg-white/92 shadow-[0_4px_12px_rgba(43,11,78,0.14)] ring-1 ring-[#EBD8FF]/90 transition-transform active:scale-90 ${
                productWishlisted ? 'text-[#FF4D8D]' : 'text-[#4C1D95]'
              }`}
            >
              <Heart
                className={`h-4 w-4 stroke-[2.2] ${
                  productWishlisted ? 'fill-[#FF4D8D]' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => openProductShare(product)}
              aria-label={`${t('share')} ${displayName}`}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/92 text-[#6A11CB] shadow-[0_4px_12px_rgba(43,11,78,0.14)] ring-1 ring-[#EBD8FF]/90 transition-transform active:scale-90"
            >
              <Share2 className="h-4 w-4 stroke-[2.2]" />
            </button>
          </div>

          {galleryImages.length > 1 && (
            <>
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#1E1035]/45 px-2.5 py-1 backdrop-blur-[2px]">
                {galleryImages.map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safeImageIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/55'
                    }`}
                  />
                ))}
              </div>
              <span className="pointer-events-none absolute bottom-2.5 right-2.5 z-10 rounded-full bg-[#1E1035]/65 px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-white backdrop-blur-[2px]">
                {safeImageIdx + 1} / {galleryImages.length}
              </span>
            </>
          )}
        </div>

        {/* Product Thumbnail Strip (Only when multiple real images exist) */}
        {galleryImages.length > 1 && (
          <div className="no-scrollbar mt-2.5 flex items-center gap-2 overflow-x-auto px-3.5 pb-0.5">
            {galleryImages.map((img, idx) => {
              const isSelected = idx === safeImageIdx;
              return (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`View image ${idx + 1} of ${product.name}`}
                  aria-pressed={isSelected}
                  className={`relative h-[56px] w-[74px] shrink-0 overflow-hidden rounded-[8px] p-[2px] transition-all ${
                    isSelected
                      ? 'bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] shadow-[0_3px_10px_rgba(106,17,203,0.16)]'
                      : 'border border-[#EBD8FF] bg-white opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="h-full w-full overflow-hidden rounded-[6px] bg-[#FDF7FC]">
                    <ProductImage
                      src={img}
                      alt={`${product.name} thumbnail ${idx + 1}`}
                      aspectClass="aspect-[4/3]"
                      className="h-full w-full"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* =====================================================================
          2. PRODUCT INFORMATION + 3. APPLY COUPON (Exact Reference Layout)
         ===================================================================== */}
      <section aria-label="Product information" className="px-3.5 pt-2.5">
        {/* Compact Lavender Category Badge */}
        {category && displayCategoryName && (
          <Link
            to={`/categories?cat=${sidebarParam}`}
            className="inline-block rounded-[7px] bg-[#EFE2FF] px-2.5 py-1 text-[11px] font-extrabold uppercase leading-none tracking-[0.03em] text-[#6A11CB] transition-colors active:bg-[#E5CEFF]"
          >
            {displayCategoryName}
          </Link>
        )}

        {/* Product Name */}
        <h1 className="mt-1.5 text-[17.5px] font-extrabold leading-[1.28] tracking-[-0.015em] text-[#111111]">
          {displayName}
        </h1>

        {/* Clean Green Inline Rating & Count (Only when real reviews exist) */}
        {reviewStats.count > 0 && (
          <button
            type="button"
            onClick={handleOpenReviewsFromSummary}
            className="mt-1.5 inline-flex items-center gap-1 text-[13px] transition-opacity active:opacity-75"
          >
            <span className="font-extrabold text-[#15803D] tabular-nums">
              {reviewStats.avgText}
            </span>
            <Star
              className="h-3.5 w-3.5 fill-[#16A34A] text-[#16A34A]"
              aria-hidden="true"
            />
            <span className="ml-0.5 font-semibold text-[#8A7F99] tabular-nums">
              ({reviewStats.count} {reviewStats.count === 1 ? 'Rating' : 'Ratings'})
            </span>
          </button>
        )}

        {/* Price Strip: [ ↓ XX% OFF ]  ₹MRP  ₹Price  |  [ 🎟 Apply Coupon > ] */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {discountPct > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E5F7E8] px-2.5 py-1 text-[#008C1E]">
                <ArrowDown
                  className="h-3.5 w-3.5 shrink-0 stroke-[2.8]"
                  aria-hidden="true"
                />
                <span className="text-[15px] font-black leading-none tabular-nums">
                  {discountPct}%
                </span>
                <span className="ml-0.5 text-[10px] font-extrabold uppercase leading-none">
                  OFF
                </span>
              </span>
            )}

            {originalPriceInr && (
              <span className="text-[15px] font-bold leading-none text-[#8E8899] line-through tabular-nums">
                {formatInr(originalPriceInr)}
              </span>
            )}

            <span className="text-[22px] font-black leading-none tracking-[-0.02em] text-[#FF0F7B] tabular-nums">
              {formatInr(product.priceInr)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="h-4 w-[1.5px] shrink-0 bg-[#2A2036]/75"
            />

            <button
              type="button"
              onClick={() => {
                setCouponError('');
                setCouponModalOpen(true);
              }}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-[#FFE3F2] px-2.5 py-1.5 text-[12px] font-extrabold text-[#6A11CB] whitespace-nowrap transition-transform active:scale-95 min-[375px]:px-3"
            >
              <TicketPercent
                className="h-4 w-4 shrink-0 text-[#FF0F7B] stroke-[2.2]"
                aria-hidden="true"
              />
              <span>
                {appliedCouponCode && couponDiscount > 0
                  ? appliedCouponCode
                  : t('applyCoupon')}
              </span>
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0 text-[#6A11CB] stroke-[2.6]"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Applied Eligible Coupon Confirmation */}
        {appliedCouponCode && couponDiscount > 0 && (
          <div className="mt-1.5 flex items-center gap-2 text-[11.5px]">
            <span className="font-bold text-[#15803D] tabular-nums">
              {appliedCouponCode} applied — save {formatInr(couponDiscount)}
            </span>
            <button
              type="button"
              onClick={handleClearCoupon}
              className="font-bold text-[#FF0F7B] underline-offset-2 active:underline"
            >
              {t('remove')}
            </button>
          </div>
        )}

        {/* Product-Specific Variants (Conditional — Only when genuine variants exist) */}
        {visibleVariantGroups.length > 0 && (
          <div className="mt-3 space-y-2.5 border-t border-[#F3EAFF] pt-2.5">
            {visibleVariantGroups.map((group) => (
              <div key={group.name}>
                <p className="text-[12px] font-bold text-[#3B0764]">
                  {translateVariant(group.name)}:{' '}
                  <span className="font-extrabold text-[#6A11CB]">
                    {translateVariant(selectedVariants[group.name] ?? group.options[0])}
                  </span>
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {group.options.map((opt) => {
                    const isActive = selectedVariants[group.name] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setSelectedVariants((prev) => ({ ...prev, [group.name]: opt }))
                        }
                        className={`min-h-[34px] rounded-full px-3 text-[12px] font-bold whitespace-nowrap transition-all active:scale-[0.97] ${
                          isActive
                            ? 'bg-[#6A11CB] text-white shadow-[0_3px_10px_rgba(106,17,203,0.22)]'
                            : 'border border-[#EBD8FF] bg-[#FAF6FF] text-[#3B0764]'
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
      </section>

      {/* =====================================================================
          4. DELIVERY DETAILS CARD (Exact White Bordered Card with Edit + Rows)
         ===================================================================== */}
      <section aria-label="Delivery details" className="mt-3 px-3.5">
        <div className="overflow-hidden rounded-[14px] border border-[#E8DCF4] bg-white px-3.5 py-2.5">
          {/* Card Header */}
          <div className="flex items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <Truck
                className="h-[18px] w-[18px] shrink-0 text-[#6A11CB] stroke-[2.1]"
                aria-hidden="true"
              />
              <h2 className="text-[14px] font-extrabold text-[#111111]">
                Delivery details
              </h2>
            </div>

            <button
              type="button"
              onClick={openDeliveryEditor}
              className="inline-flex min-h-[28px] items-center gap-1 px-1 text-[12.5px] font-extrabold text-[#6A11CB] transition-opacity active:opacity-70"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0 stroke-[2.2]" aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>

          {/* Row 1: Location / PIN Code */}
          <button
            type="button"
            onClick={openDeliveryEditor}
            className="flex min-h-[38px] w-full items-center justify-between gap-2 border-t border-[#F2EBF8] py-2 text-left transition-colors active:bg-[#FAF7FE]"
          >
            <span className="flex min-w-0 items-center gap-2.5 text-[13px]">
              <MapPin
                className="h-[16px] w-[16px] shrink-0 text-[#111111] stroke-[2.1]"
                aria-hidden="true"
              />
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                {locationStatus === 'detecting' ? (
                  <span className="font-semibold text-[#6E5B85]">
                    Detecting location...
                  </span>
                ) : resolvedLocationPrimary ? (
                  <>
                    <span className="font-extrabold text-[#111111]">
                      {resolvedLocationPrimary}
                    </span>
                    <span className="font-medium text-[#2A2036] underline decoration-[#2A2036]/70 underline-offset-2">
                      Select delivery location
                    </span>
                  </>
                ) : (
                  <span className="font-medium text-[#2A2036] underline decoration-[#2A2036]/70 underline-offset-2">
                    Select delivery location
                  </span>
                )}
              </span>
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-[#7A6F89] stroke-[2.1]"
              aria-hidden="true"
            />
          </button>

          {/* Row 2: Expected Delivery Date */}
          <button
            type="button"
            onClick={openDeliveryEditor}
            className="flex min-h-[38px] w-full items-center justify-between gap-2 border-t border-[#F2EBF8] pt-2 text-left transition-colors active:bg-[#FAF7FE]"
          >
            <span className="flex min-w-0 items-center gap-2.5 text-[13px]">
              <Truck
                className="h-[16px] w-[16px] shrink-0 text-[#111111] stroke-[2]"
                aria-hidden="true"
              />
              <span className="truncate text-[#222222]">
                Delivery by{' '}
                <strong className="font-extrabold text-[#111111]">
                  {expectedDeliveryDate}
                </strong>
              </span>
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-[#7A6F89] stroke-[2.1]"
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      {/* =====================================================================
          5. PRODUCT DETAILS ACCORDION (Clean Row — Description + Specs + WhatsApp)
         ===================================================================== */}
      <section aria-label="Product details" className="mt-2.5 px-3.5">
        <div className="overflow-hidden rounded-[12px] border border-[#E8DCF4] bg-white">
          <button
            type="button"
            onClick={() => setProductDetailsOpen((prev) => !prev)}
            aria-expanded={productDetailsOpen}
            className="flex min-h-[46px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors active:bg-[#FAF7FE]"
          >
            <span className="flex items-center gap-2.5">
              <FileText
                className="h-[18px] w-[18px] shrink-0 text-[#6A11CB] stroke-[2.1]"
                aria-hidden="true"
              />
              <span className="text-[14.5px] font-extrabold text-[#111111]">
                Product Details
              </span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 text-[#6A11CB] stroke-[2.5] transition-transform duration-200 ${
                productDetailsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {productDetailsOpen && (
            <div className="space-y-3 border-t border-[#F2EBF8] px-3.5 pb-3.5 pt-3">
              {/* Verbatim Product Description from Database */}
              {displayDesc && (
                <p className="whitespace-pre-line text-[13px] leading-[1.58] text-[#3B2654]">
                  {displayDesc}
                </p>
              )}

              {/* Existing Product Specifications (Real DB Fields Only) */}
              {productSpecs.length > 0 && (
                <dl className="divide-y divide-[#F5EEFF] rounded-xl border border-[#F2E6FF] bg-[#FDFBFF] px-3 py-1">
                  {productSpecs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex items-start justify-between gap-3 py-2 text-[12px]"
                    >
                      <dt className="shrink-0 font-semibold text-[#6E5B85]">
                        {spec.label}
                      </dt>
                      <dd className="text-right font-bold text-[#1E1035]">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {/* 8. WhatsApp Customization (Inside Product Details — Strictly Admin-Controlled Flag) */}
              {showPersonalizationCard && (
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#EBD8FF] bg-[#F8F3FF] px-3 py-2.5 min-[360px]:flex-nowrap">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white">
                    <WhatsAppIcon className="h-4 w-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-extrabold leading-[1.25] text-[#4C1D95]">
                      {t('photoAndCustomText')}
                    </p>
                    <p className="mt-0.5 break-words text-[11px] leading-[1.35] text-[#4B3568]">
                      {t('sendPhotoWhatsappNote').replace(
                        '{phone}',
                        supportPhone?.trim() || '+91 9239505791'
                      )}
                    </p>
                  </div>

                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border border-[#25D366] bg-white px-3 py-1 text-[11.5px] font-extrabold text-[#16A34A] whitespace-nowrap transition-colors active:scale-95"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" />
                    <span>{t('whatsappShort')}</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          6. RATINGS AND REVIEWS ACCORDION (Arrow Down Closed -> Arrow Up Open)
         ===================================================================== */}
      <section
        id="customer-reviews"
        ref={reviewsSectionRef}
        aria-label="Ratings and reviews"
        className="mt-2 px-3.5"
      >
        <div className="overflow-hidden rounded-[12px] border border-[#E8DCF4] bg-white">
          <button
            type="button"
            onClick={() => setReviewsOpen((prev) => !prev)}
            aria-expanded={reviewsOpen}
            className="flex min-h-[46px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors active:bg-[#FAF7FE]"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Star
                className="h-[18px] w-[18px] shrink-0 text-[#6A11CB] stroke-[2.1]"
                aria-hidden="true"
              />
              <span className="truncate text-[14.5px] font-extrabold text-[#111111]">
                Ratings and reviews
              </span>
            </span>

            <span className="flex shrink-0 items-center gap-1.5">
              {reviewStats.count > 0 && (
                <span className="inline-flex items-center gap-1 text-[13px]">
                  <span className="font-extrabold text-[#111111] tabular-nums">
                    {reviewStats.avgText}
                  </span>
                  <Star
                    className="h-3.5 w-3.5 fill-[#16A34A] text-[#16A34A]"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[#8A7F99] tabular-nums">
                    ({reviewStats.count})
                  </span>
                </span>
              )}
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 text-[#6A11CB] stroke-[2.5] transition-transform duration-200 ${
                  reviewsOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {reviewsOpen && (
            <div className="border-t border-[#F2EBF8] px-3.5 pb-3.5 pt-3">
              {/* Write / Edit Review Button (Verified Delivered Buyers Only) */}
              {eligibleDeliveredOrder && (
                <div className="mb-3 flex justify-end">
                  <button
                    type="button"
                    onClick={openWriteReview}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] px-3.5 py-1.5 text-[11.5px] font-bold text-white shadow-xs transition-transform active:scale-95"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>
                      {myExistingReview ? t('editYourReview') : t('writeReview')}
                    </span>
                  </button>
                </div>
              )}

              {reviewStats.count > 0 ? (
                <>
                  {/* Rating Score + Breakdown Bars */}
                  <div className="rounded-xl border border-[#EFE3FF] bg-[#FBF8FF] p-3">
                    <div className="flex items-center gap-3.5">
                      <div className="shrink-0 text-center">
                        <div className="flex items-baseline justify-center gap-0.5">
                          <span className="text-[28px] font-extrabold leading-none tabular-nums text-[#111111]">
                            {reviewStats.avgText}
                          </span>
                          <span className="text-[11px] font-bold text-[#7A6894]">/5</span>
                        </div>
                        <div className="mt-1 flex items-center justify-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-3 w-3 ${
                                s <= Math.round(reviewStats.avg)
                                  ? 'fill-[#16A34A] text-[#16A34A]'
                                  : 'text-[#DDD0EE]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="mt-1 text-[10.5px] font-semibold text-[#6E5B85] tabular-nums">
                          {reviewStats.count}{' '}
                          {reviewStats.count === 1 ? 'review' : 'reviews'}
                        </p>
                      </div>

                      <div className="flex-1 space-y-1">
                        {reviewStats.breakdown.map((row) => (
                          <div
                            key={row.star}
                            className="flex items-center gap-1.5 text-[10.5px]"
                          >
                            <span className="w-6 shrink-0 font-bold tabular-nums text-[#3B2654]">
                              {row.star}★
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#ECE0FA]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D]"
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                            <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-[#7A6894]">
                              {row.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Customer Review Items + Photos */}
                  <div className="mt-2.5 space-y-2.5">
                    {liveReviews.map((review: ProductReview) => {
                      const safePhotos = getSafeReviewPhotos(review.photos);
                      const initial = (review.authorName || 'V')
                        .trim()
                        .charAt(0)
                        .toUpperCase();

                      return (
                        <article
                          key={review.id}
                          className="rounded-xl border border-[#F2E6FF] bg-white p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6A11CB] to-[#FF4D8D] text-[11px] font-extrabold text-white">
                                {initial}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-[12.5px] font-bold text-[#111111]">
                                  {review.authorName}
                                </p>
                                <div className="flex flex-wrap items-center gap-1 text-[10px]">
                                  {review.verifiedPurchase !== false && (
                                    <span className="inline-flex items-center gap-0.5 font-bold text-[#15803D]">
                                      <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                                      <span>{t('verifiedBuyer')}</span>
                                    </span>
                                  )}
                                  <span className="text-[#9B8AB4]">·</span>
                                  <span className="text-[#7A6894]">
                                    {formatReviewDate(review.createdAt, language)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-[#E5F7E8] px-1.5 py-0.5">
                              <span className="text-[11px] font-extrabold tabular-nums text-[#15803D]">
                                {Number(review.rating).toFixed(1)}
                              </span>
                              <Star className="h-2.5 w-2.5 fill-[#16A34A] text-[#16A34A]" />
                            </div>
                          </div>

                          {review.comment && (
                            <p className="mt-2 text-[12.5px] leading-[1.5] text-[#3B2654]">
                              {review.comment}
                            </p>
                          )}

                          {safePhotos.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {safePhotos.map((photoSrc, idx) => (
                                <button
                                  key={`${review.id}-photo-${idx}`}
                                  type="button"
                                  onClick={() => setLightboxPhoto(photoSrc)}
                                  aria-label={`View customer review photo ${idx + 1}`}
                                  className="h-14 w-14 overflow-hidden rounded-lg border border-[#EBD8FF] bg-[#FAF6FF] transition-transform active:scale-95"
                                >
                                  <img
                                    src={photoSrc}
                                    alt={`Customer photo by ${review.authorName}`}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-[#F2E6FF] bg-[#FBF8FF] px-3.5 py-4 text-center">
                  <p className="text-[12.5px] font-bold text-[#111111]">
                    {t('noReviewsYet')}
                  </p>
                  <p className="mt-1 text-[11px] text-[#6E5B85]">
                    {eligibleDeliveredOrder
                      ? t('reviewDeliveredPrompt')
                      : t('reviewVerifiedNote')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          7. SIMILAR PRODUCTS (Exact Reference Clean Cards + Horizontal Swipe)
         ===================================================================== */}
      {similarProducts.length > 0 && (
        <section aria-labelledby="similar-products-heading" className="mt-4">
          <div className="mb-2.5 flex items-center justify-between gap-2 px-3.5">
            <div className="flex items-center gap-2">
              <Box
                className="h-[19px] w-[19px] shrink-0 text-[#6A11CB] stroke-[2.1]"
                aria-hidden="true"
              />
              <h2
                id="similar-products-heading"
                className="text-[15.5px] font-extrabold tracking-[-0.01em] text-[#111111]"
              >
                Similar Products
              </h2>
            </div>

            <Link
              to={similarViewAllHref}
              className="inline-flex min-h-[28px] items-center gap-0.5 text-[12px] font-bold text-[#6A11CB] transition-opacity active:opacity-75"
            >
              <span>{t('viewAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 stroke-[2.3]" />
            </Link>
          </div>

          <div
            role="list"
            aria-label="Similar Products"
            className="no-scrollbar flex flex-nowrap gap-2.5 overflow-x-auto overscroll-x-contain px-3.5 pb-1 scroll-smooth"
          >
            {similarProducts.map((rel) => {
              const relWishlisted = isWishlisted(rel.id);
              const relDisplayName = localizeEntity(rel.name, 'name', rel.translations);
              const relCompareAt =
                rel.compareAtPriceInr && rel.compareAtPriceInr > rel.priceInr
                  ? rel.compareAtPriceInr
                  : null;
              const relDiscountPct = relCompareAt
                ? Math.round(((relCompareAt - rel.priceInr) / relCompareAt) * 100)
                : 0;
              const relRating = ratingMapByProductId[rel.id];

              return (
                <article
                  key={rel.id}
                  role="listitem"
                  className="flex w-[116px] shrink-0 flex-col min-[375px]:w-[122px]"
                >
                  {/* Clean Rounded Square Product Image with Overlay Heart & Bottom-Left Rating */}
                  <div className="relative overflow-hidden rounded-[12px] bg-[#F7F3FB]">
                    <Link
                      to={`/product/${rel.slug}`}
                      aria-label={relDisplayName}
                      className="block"
                    >
                      <ProductImage
                        src={rel.images[0]}
                        alt={relDisplayName}
                        aspectClass="aspect-square"
                      />
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleWishlistAction(rel.id)}
                      aria-label={
                        relWishlisted ? t('removeFromWishlist') : t('saveToWishlist')
                      }
                      className={`absolute right-1.5 top-1.5 flex h-6.5 w-6.5 items-center justify-center rounded-full backdrop-blur-[2px] transition-transform active:scale-90 ${
                        relWishlisted
                          ? 'bg-white/95 text-[#FF0F7B]'
                          : 'bg-black/35 text-white'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 stroke-[2.1] ${
                          relWishlisted ? 'fill-[#FF0F7B]' : ''
                        }`}
                      />
                    </button>

                    {relRating && (
                      <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-[6px] bg-white/95 px-1.5 py-0.5 text-[10.5px] font-extrabold leading-none text-[#111111] shadow-xs tabular-nums">
                        <span>{relRating.avg}</span>
                        <Star className="h-2.5 w-2.5 fill-[#16A34A] text-[#16A34A]" />
                      </span>
                    )}
                  </div>

                  {/* Clean Direct Text Info Below Image (Title -> Green % OFF -> MRP + Pink Price) */}
                  <Link
                    to={`/product/${rel.slug}`}
                    className="mt-1.5 flex flex-1 flex-col px-0.5"
                  >
                    <h3 className="truncate text-[12px] font-extrabold leading-[1.3] text-[#111111]">
                      {relDisplayName}
                    </h3>

                    {relDiscountPct > 0 && (
                      <p className="mt-0.5 text-[11.5px] font-extrabold leading-tight text-[#008C1E] tabular-nums">
                        {relDiscountPct}% OFF
                      </p>
                    )}

                    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                      {relCompareAt && (
                        <span className="text-[12px] font-semibold leading-none text-[#8E8899] line-through tabular-nums">
                          {formatInr(relCompareAt)}
                        </span>
                      )}
                      <span className="text-[14.5px] font-black leading-none text-[#FF0F7B] tabular-nums">
                        {formatInr(rel.priceInr)}
                      </span>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* =====================================================================
          COMPACT FLOATING BOTTOM PURCHASE BAR (Unchanged Ergonomics + Coupon Pass-Through)
         ===================================================================== */}
      <div
        role="region"
        aria-label={t('buyNow')}
        className="pointer-events-none fixed inset-x-3 bottom-[calc(86px+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-[436px] lg:hidden"
      >
        <div className="pointer-events-auto grid grid-cols-2 gap-2 rounded-full border border-[#EBD8FF] bg-white/95 p-1.5 shadow-[0_8px_22px_-6px_rgba(106,17,203,0.22)] backdrop-blur-md">
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!isInCart && isOutOfStock}
            className={`inline-flex h-[40px] items-center justify-center gap-1.5 rounded-full border px-2.5 text-[12px] font-bold whitespace-nowrap transition-all active:scale-[0.98] disabled:opacity-45 min-[380px]:text-[12.5px] ${
              isInCart
                ? 'border-[#6A11CB] bg-[#F5ECFF] text-[#6A11CB]'
                : 'border-[#6A11CB] bg-white text-[#2B0B4E]'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5 shrink-0 text-[#6A11CB] stroke-[2.2]" />
            <span className="truncate">
              {isInCart
                ? t('goToCart')
                : isOutOfStock
                  ? t('outOfStock')
                  : t('addToCart')}
            </span>
            {isInCart && (
              <ArrowRight className="h-3 w-3 shrink-0 text-[#6A11CB] stroke-[2.5]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleBuyNow}
            disabled={isOutOfStock}
            className="inline-flex h-[40px] items-center justify-center gap-1 rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-2.5 text-[12px] font-bold text-white shadow-[0_4px_12px_-3px_rgba(255,77,141,0.48)] whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-45 min-[380px]:text-[12.5px]"
          >
            <Zap className="h-3.5 w-3.5 shrink-0 fill-white text-white" />
            <span className="truncate">{t('buyNow')}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          EXISTING COUPON SYSTEM BOTTOM SHEET (Verified Eligible Coupons Only)
         ===================================================================== */}
      {couponModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdp-coupon-sheet-title"
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
        >
          <div
            className="fixed inset-0 bg-[#1E1035]/50 backdrop-blur-xs"
            onClick={() => setCouponModalOpen(false)}
          />
          <div className="relative z-10 max-h-[82dvh] w-full max-w-[460px] overflow-y-auto rounded-t-3xl border-t border-[#EFE3FF] bg-white px-4 pb-6 pt-3 shadow-[0_-18px_40px_rgba(30,16,53,0.25)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#DFCEF5]" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TicketPercent className="h-5 w-5 text-[#FF0F7B]" aria-hidden="true" />
                <h3
                  id="pdp-coupon-sheet-title"
                  className="text-[16px] font-extrabold text-[#111111]"
                >
                  {t('applyCoupon')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCouponModalOpen(false)}
                aria-label="Close coupon sheet"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6EEFF] text-[#6A11CB] active:bg-[#EAD9FF]"
              >
                <X className="h-4 w-4 stroke-[2.3]" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void applyCouponCode(couponInput);
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase());
                  if (couponError) setCouponError('');
                }}
                placeholder={t('enterPromoCode')}
                aria-label="Coupon code"
                className="h-[42px] min-w-0 flex-1 rounded-xl border border-[#E6D4FF] bg-[#FAF6FF] px-3 font-mono text-[13px] font-bold uppercase text-[#111111] placeholder:font-sans placeholder:font-medium placeholder:normal-case placeholder:text-[#84729B] focus:border-[#6A11CB] focus:outline-none"
              />
              <button
                type="submit"
                disabled={couponValidating}
                className="h-[42px] shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] px-4 text-[13px] font-extrabold text-white active:scale-95 disabled:opacity-50"
              >
                {couponValidating ? '...' : t('apply')}
              </button>
            </form>

            {couponError && (
              <p className="mt-2 text-[12px] font-semibold text-[#C81E68]">
                {couponError}
              </p>
            )}

            {appliedCouponCode && couponDiscount > 0 && (
              <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#ECFDF5] px-3 py-2 text-[12px]">
                <span className="inline-flex items-center gap-1 font-bold text-[#15803D]">
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {appliedCouponCode} (-{formatInr(couponDiscount)})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleClearCoupon}
                  className="font-extrabold text-[#C81E68]"
                >
                  {t('remove')}
                </button>
              </div>
            )}

            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#76628E]">
                {t('availableCoupons')}
              </p>

              {activeCoupons.length === 0 ? (
                <div className="rounded-xl border border-[#F2E6FF] bg-[#FAF6FF] px-3.5 py-4 text-center text-[12px] text-[#6E5B85]">
                  No active coupons available right now.
                </div>
              ) : (
                activeCoupons.map((coupon) => {
                  const isApplied = appliedCouponCode === coupon.code;
                  const isEligibleForItem = product.priceInr >= coupon.minOrderInr;

                  return (
                    <div
                      key={coupon.id}
                      className="flex items-center justify-between gap-2.5 rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[12.5px] font-extrabold text-[#6A11CB]">
                          {coupon.code}
                        </p>
                        {coupon.description && (
                          <p className="mt-0.5 text-[11.5px] leading-snug text-[#4B3568]">
                            {coupon.description}
                          </p>
                        )}
                        {!isEligibleForItem && coupon.minOrderInr > 0 && (
                          <p className="mt-0.5 text-[10.5px] font-semibold text-[#C81E68]">
                            Min order {formatInr(coupon.minOrderInr)} required
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void applyCouponCode(coupon.code)}
                        disabled={isApplied || couponValidating || !isEligibleForItem}
                        className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11.5px] font-extrabold transition-transform active:scale-95 disabled:opacity-45 ${
                          isApplied
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'border border-[#DEC7FF] bg-white text-[#6A11CB]'
                        }`}
                      >
                        {isApplied ? t('applied') : t('apply')}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          DELIVERY LOCATION EDIT BOTTOM SHEET (Wired to Existing useDeliveryLocation)
         ===================================================================== */}
      {deliveryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdp-delivery-sheet-title"
          className="fixed inset-0 z-50 flex items-end justify-center lg:hidden"
        >
          <div
            className="fixed inset-0 bg-[#1E1035]/50 backdrop-blur-xs"
            onClick={() => setDeliveryModalOpen(false)}
          />
          <div className="relative z-10 max-h-[82dvh] w-full max-w-[460px] overflow-y-auto rounded-t-3xl border-t border-[#EFE3FF] bg-white px-4 pb-6 pt-3 shadow-[0_-18px_40px_rgba(30,16,53,0.25)]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#DFCEF5]" />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-[#6A11CB]" aria-hidden="true" />
                <h3
                  id="pdp-delivery-sheet-title"
                  className="text-[16px] font-extrabold text-[#111111]"
                >
                  Edit Delivery Location
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeliveryModalOpen(false)}
                aria-label="Close delivery editor"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6EEFF] text-[#6A11CB] active:bg-[#EAD9FF]"
              >
                <X className="h-4 w-4 stroke-[2.3]" />
              </button>
            </div>

            <form onSubmit={handleSaveManualLocation} className="mt-3 flex gap-2">
              <input
                type="text"
                value={manualLocationInput}
                onChange={(e) => {
                  setManualLocationInput(e.target.value);
                  if (manualLocationError) setManualLocationError('');
                }}
                placeholder="Enter City, Area or 6-digit PIN"
                aria-label="Delivery city or PIN code"
                className="h-[42px] min-w-0 flex-1 rounded-xl border border-[#E6D4FF] bg-[#FAF6FF] px-3 text-[13px] font-semibold text-[#111111] placeholder:font-medium placeholder:text-[#84729B] focus:border-[#6A11CB] focus:outline-none"
              />
              <button
                type="submit"
                className="h-[42px] shrink-0 whitespace-nowrap rounded-xl bg-[#6A11CB] px-4 text-[13px] font-extrabold text-white active:scale-95"
              >
                Save
              </button>
            </form>

            {manualLocationError && (
              <p className="mt-1.5 text-[11.5px] font-semibold text-[#C81E68]">
                {manualLocationError}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setDeliveryModalOpen(false);
                requestCurrentLocation(true);
              }}
              className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#DFC4FF] bg-[#FAF5FF] px-4 text-[12.5px] font-extrabold text-[#6A11CB] transition-colors active:bg-[#EFE3FF]"
            >
              <LocateFixed className="h-4 w-4 shrink-0" />
              <span>
                {locationStatus === 'detecting'
                  ? 'Detecting Current Location...'
                  : 'Use Current GPS Location'}
              </span>
            </button>

            {savedAddresses.length > 0 && (
              <div className="mt-4 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#76628E]">
                  Saved Addresses
                </p>
                {savedAddresses.map((addr) => {
                  const formatted = [addr.city, addr.state].filter(Boolean).join(', ');
                  const fullLabel = addr.pincode
                    ? `${formatted} - ${addr.pincode}`
                    : formatted;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => {
                        selectManualLocation(fullLabel);
                        setDeliveryModalOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] px-3 py-2 text-left text-[12px] transition-colors active:bg-[#EFE3FF]"
                    >
                      <span className="min-w-0 truncate font-bold text-[#111111]">
                        {addr.label}: {fullLabel}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                    </button>
                  );
                })}
              </div>
            )}

            {activeDeliveryZones.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#76628E]">
                  Serviceable Areas
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeDeliveryZones.map((zone) => {
                    const zoneLabel = formatZoneLabel(zone);
                    return (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => {
                          selectManualLocation(zoneLabel);
                          setDeliveryModalOpen(false);
                        }}
                        className="rounded-full border border-[#EBD8FF] bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#3B0764] transition-colors active:border-[#6A11CB] active:bg-[#F5ECFF]"
                      >
                        {zoneLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Write / Edit Review Modal (Existing Component) */}
      <ProductReviewModal
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSubmitted={() => {
          void refreshReviews();
        }}
      />

      {/* Full-Screen Review Photo Lightbox */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customer review photo preview"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxPhoto}
            alt="Customer review photo full view"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
