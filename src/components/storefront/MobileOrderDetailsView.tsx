import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Headset,
  Home,
  Loader2,
  Lock,
  MapPin,
  Package,
  Pencil,
  Phone,
  PhoneCall,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { services } from '../../services/registry';
import type { DemoOrder, OrderFulfillmentStatus, StoreSettings } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import {
  OrderTrackingVehicleLottie,
  type VehicleMotionMode,
} from './OrderTrackingVehicleLottie';
import { MobileOrderDetailsReviewSection } from './MobileOrderDetailsReviewSection';
import { OrderBarcode } from '../order/OrderBarcode';
import { formatInr } from '../../utils/format';
import {
  calculateItemPricing,
  calculateOrderPricing,
} from '../../utils/pricing';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import {
  canCustomerCancelOrder,
  cleanWhatsAppDigits,
  normalizeOfficialContactFields,
} from '../../utils/storefrontHelpers';
import {
  downloadOrderReceiptPdf,
  isOrderReceiptAvailable,
  resolveOrderDeliveredAt,
} from '../../utils/orderReceiptPdf';
import { getDateLocale } from '../../i18n/bengaliAutoTranslate';
import type { LanguageCode } from '../../i18n/translations';

type TimelineStage =
  | 'Order Placed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

interface TimelineEntry {
  key: Exclude<TimelineStage, 'Cancelled'>;
  label: string;
  dateLine: string;
  timeLine: string;
  state: 'completed' | 'current' | 'pending';
}

interface MobileOrderDetailsViewProps {
  order: DemoOrder;
  storeSettings: StoreSettings | null;
  onBack: () => void;
  onOrderUpdated?: (updatedOrder: DemoOrder) => void;
  focusReviewOrderId?: string | null;
  focusReviewProductId?: string | null;
  focusReviewActive?: boolean;
  initialReviewRating?: number | null;
}

function mapCanonicalToStage(status: OrderFulfillmentStatus): TimelineStage {
  const canonical = normalizeOrderStatus(status);
  switch (canonical) {
    case 'New Order':
      return 'Order Placed';
    case 'Processing':
    case 'Packed':
      return 'Processing';
    case 'Shipped':
    case 'In Transit':
    case 'Out for Delivery':
      return 'Shipped';
    case 'Delivered':
      return 'Delivered';
    case 'Cancelled':
    case 'Delivery Failed':
    case 'Returned':
      return 'Cancelled';
    default:
      return 'Order Placed';
  }
}

function formatCompactDateParts(
  iso: string | undefined,
  language: LanguageCode
): { dateLine: string; timeLine: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const locale = getDateLocale(language);

  const dateLine = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
  }).format(date);

  const rawTime = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  const timeLine =
    language === 'en'
      ? rawTime.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())
      : rawTime;

  return { dateLine, timeLine };
}

function formatShortDateOnly(
  iso: string | undefined,
  language: LanguageCode
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

function formatOrderInfoDateTime(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const locale = getDateLocale(language);
  const datePart = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timePart = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  const normalizedTime =
    language === 'en'
      ? timePart.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())
      : timePart;
  return `${datePart} | ${normalizedTime}`;
}

function formatIndianMobileDisplay(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return trimmed;
}

function getStatusPillMeta(
  stage: TimelineStage,
  t: ReturnType<typeof useLanguage>['t']
): { label: string; pillClass: string; iconColor: string } {
  switch (stage) {
    case 'Order Placed':
      return {
        label: t('stepOrderPlaced'),
        pillClass: 'bg-[#F3E8FF] text-[#7A18D6]',
        iconColor: 'text-[#7A18D6]',
      };
    case 'Processing':
      return {
        label: t('stepProcessing'),
        pillClass: 'bg-[#FEF3C7] text-[#C25E00]',
        iconColor: 'text-[#EA6A12]',
      };
    case 'Shipped':
      return {
        label: t('statusShipped'),
        pillClass: 'bg-[#DCFCE7] text-[#15803D]',
        iconColor: 'text-[#EA6A12]',
      };
    case 'Delivered':
      return {
        label: t('statusDelivered'),
        pillClass: 'bg-[#DCFCE7] text-[#15803D]',
        iconColor: 'text-[#15803D]',
      };
    case 'Cancelled':
      return {
        label: t('statusCancelled'),
        pillClass: 'bg-[#FFE4EE] text-[#C81E68]',
        iconColor: 'text-[#C81E68]',
      };
  }
}

export function MobileOrderDetailsView({
  order,
  storeSettings,
  onBack,
  onOrderUpdated,
  focusReviewOrderId,
  focusReviewProductId,
  focusReviewActive,
  initialReviewRating,
}: MobileOrderDetailsViewProps) {
  const { customerAccount } = useAuth();
  const {
    language,
    t,
    localizeEntity,
    translatePaymentMethod,
    translatePaymentStatus,
    translatePlace,
  } = useLanguage();
  const { pushToast } = useToast();

  const [currentOrder, setCurrentOrder] = useState<DemoOrder>(order);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Delivery Address Edit Pencil -> Help Page & Helpline Support Popup
  const [addressHelpModalOpen, setAddressHelpModalOpen] = useState(false);

  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: storeSettings?.supportEmail,
    supportPhone: storeSettings?.supportPhone,
    contactVersion: storeSettings?.contactVersion,
    socialLinks: storeSettings?.socialLinks,
  });
  const helplinePhoneDisplay = resolvedContact.supportPhone;
  const helplineTelHref = `tel:+${cleanWhatsAppDigits(resolvedContact.supportPhone)}`;

  useEffect(() => {
    setCurrentOrder(order);
  }, [order]);

  const stage = mapCanonicalToStage(currentOrder.fulfillmentStatus);
  const statusMeta = getStatusPillMeta(stage, t);

  // Strict delivery gate: Invoice download is allowed ONLY when actual status is Delivered
  const isInvoiceDownloadAllowed = isOrderReceiptAvailable(currentOrder);

  // Strict security validation for Review Section & Product-Specific Navigation:
  // 1) Customer must be logged in & own this order
  // 2) Order ID (when passed in URL) must match currentOrder.id
  // 3) Product ID (when passed in URL) must belong to currentOrder.items
  // 4) Order status from database must be Delivered
  const isAuthenticatedOwner = useMemo(() => {
    if (!customerAccount) return false;
    if (
      currentOrder.customerAccountId &&
      currentOrder.customerAccountId === customerAccount.id
    ) {
      return true;
    }
    const accountEmail = customerAccount.email?.trim().toLowerCase();
    const orderEmail = currentOrder.customer.email?.trim().toLowerCase();
    return Boolean(accountEmail && orderEmail && accountEmail === orderEmail);
  }, [
    customerAccount,
    currentOrder.customerAccountId,
    currentOrder.customer.email,
  ]);

  const orderIdMatches =
    !focusReviewOrderId || focusReviewOrderId === currentOrder.id;

  const matchedReviewItem = useMemo(() => {
    if (!focusReviewProductId) return null;
    return (
      currentOrder.items.find(
        (item) => item.productId === focusReviewProductId
      ) ?? null
    );
  }, [currentOrder.items, focusReviewProductId]);

  const hasExplicitReviewQuery = Boolean(
    focusReviewActive || focusReviewProductId || focusReviewOrderId
  );
  const hasInvalidReviewQuery =
    hasExplicitReviewQuery &&
    (!orderIdMatches || (Boolean(focusReviewProductId) && !matchedReviewItem));

  const isValidTargetedReview = Boolean(
    isAuthenticatedOwner &&
      isInvoiceDownloadAllowed &&
      stage === 'Delivered' &&
      orderIdMatches &&
      matchedReviewItem
  );

  const shouldShowReviewSection = Boolean(
    stage === 'Delivered' &&
      isInvoiceDownloadAllowed &&
      isAuthenticatedOwner &&
      !hasInvalidReviewQuery
  );

  // For multi-product orders opened via a specific product's review CTA, show that exact product first
  const displayedOrderItems = useMemo(() => {
    if (!isValidTargetedReview || !matchedReviewItem || currentOrder.items.length <= 1) {
      return currentOrder.items;
    }
    const targetItems = currentOrder.items.filter(
      (item) => item.productId === matchedReviewItem.productId
    );
    const otherItems = currentOrder.items.filter(
      (item) => item.productId !== matchedReviewItem.productId
    );
    return [...targetItems, ...otherItems];
  }, [currentOrder.items, isValidTargetedReview, matchedReviewItem]);

  // Strict cancellation rule: ONLY when status is "Order Placed" (New Order)
  const canCancelOrder =
    canCustomerCancelOrder(currentOrder.fulfillmentStatus) &&
    normalizeOrderStatus(currentOrder.fulfillmentStatus) === 'New Order';

  // Show edit pencil icon on active orders before Delivered / Cancelled
  const showAddressEditPencil = stage !== 'Delivered' && stage !== 'Cancelled';

  const paymentStatus = normalizePaymentStatus(currentOrder);
  const isPaid =
    paymentStatus === 'Paid' || paymentStatus === 'Payment Collected';
  const rawPaymentMethod =
    currentOrder.paymentMethod?.trim() || 'Cash on Delivery (COD)';
  const localizedPaymentMethod = translatePaymentMethod(rawPaymentMethod);

  // Resolve real timestamps from order.statusHistory / shippingDetails
  const history = Array.isArray(currentOrder.statusHistory)
    ? currentOrder.statusHistory
    : [];
  const placedEntry = history.find(
    (h) =>
      h.status === 'New Order' ||
      h.status === 'New' ||
      h.status === 'Demo Placed'
  );
  const processingEntry =
    history.find((h) => h.status === 'Packed') ??
    history.find((h) => h.status === 'Processing') ??
    history.find((h) => h.status === 'Preparing') ??
    history.find((h) => h.status === 'Confirmed');
  const shippedEntry =
    history.find((h) => h.status === 'Out for Delivery') ??
    history.find((h) => h.status === 'In Transit') ??
    history.find((h) => h.status === 'Shipped');
  const deliveredIso = resolveOrderDeliveredAt(currentOrder);
  const cancelledEntry = history.find(
    (h) =>
      h.status === 'Cancelled' ||
      h.status === 'Delivery Failed' ||
      h.status === 'Returned'
  );

  const stageRank: Record<Exclude<TimelineStage, 'Cancelled'>, number> = {
    'Order Placed': 0,
    Processing: 1,
    Shipped: 2,
    Delivered: 3,
  };
  const activeIdx = stage === 'Cancelled' ? -1 : stageRank[stage];

  const placedParts = formatCompactDateParts(
    placedEntry?.timestamp ?? currentOrder.createdAt,
    language
  );
  const processingParts = formatCompactDateParts(
    processingEntry?.timestamp ??
      currentOrder.shippingDetails?.packingCompletedAt ??
      (activeIdx === 1 ? currentOrder.updatedAt : undefined),
    language
  );
  const shippedParts = formatCompactDateParts(
    shippedEntry?.timestamp ??
      currentOrder.shippingDetails?.shippedDate ??
      currentOrder.shippingDetails?.outForDeliveryDate ??
      (activeIdx === 2 ? currentOrder.updatedAt : undefined),
    language
  );
  const deliveredParts = formatCompactDateParts(deliveredIso, language);
  const expectedDeliveryDate = formatShortDateOnly(
    currentOrder.shippingDetails?.expectedDeliveryDate,
    language
  );

  const expectedLabel =
    language === 'bn'
      ? 'সম্ভাব্য'
      : language === 'hi'
        ? 'अपेक्षित'
        : 'Expected';

  const timelineSteps: TimelineEntry[] = [
    {
      key: 'Order Placed',
      label: t('stepOrderPlaced'),
      dateLine: placedParts?.dateLine ?? '—',
      timeLine: placedParts?.timeLine ?? '',
      state: activeIdx === 0 ? 'current' : activeIdx > 0 ? 'completed' : 'pending',
    },
    {
      key: 'Processing',
      label: t('stepProcessing'),
      dateLine: processingParts?.dateLine ?? '—',
      timeLine: processingParts?.timeLine ?? '',
      state:
        activeIdx > 1 ? 'completed' : activeIdx === 1 ? 'current' : 'pending',
    },
    {
      key: 'Shipped',
      label: t('statusShipped'),
      dateLine: shippedParts?.dateLine ?? '—',
      timeLine: shippedParts?.timeLine ?? '',
      state:
        activeIdx > 2 ? 'completed' : activeIdx === 2 ? 'current' : 'pending',
    },
    {
      key: 'Delivered',
      label: t('statusDelivered'),
      dateLine:
        deliveredParts?.dateLine ??
        (expectedDeliveryDate ? expectedLabel : '—'),
      timeLine:
        deliveredParts?.timeLine ??
        (expectedDeliveryDate ? expectedDeliveryDate : ''),
      state: activeIdx >= 3 ? 'current' : 'pending',
    },
  ];

  // Vehicle horizontal track placement (clamped inside 14%..86% to prevent clipping on 360px screens)
  const vehicleLeftByStage: Record<number, number> = {
    0: 14,
    1: 37.5,
    2: 62.5,
    3: 86,
  };
  const targetVehicleLeft = vehicleLeftByStage[activeIdx] ?? 14;
  const filledTrackPercent =
    activeIdx <= 0 ? 0 : activeIdx === 1 ? 33.333 : activeIdx === 2 ? 66.666 : 100;

  // Starting from Processing (activeIdx >= 1), vehicle smoothly rides forward to its milestone
  const vehicleMotionMode: VehicleMotionMode =
    stage === 'Processing' || stage === 'Shipped'
      ? 'cruising'
      : stage === 'Delivered'
        ? 'arrived'
        : 'idle';

  const [displayedVehicleLeft, setDisplayedVehicleLeft] = useState<number>(() =>
    activeIdx >= 1 ? vehicleLeftByStage[activeIdx - 1] ?? 14 : targetVehicleLeft
  );

  useEffect(() => {
    if (activeIdx <= 0) {
      setDisplayedVehicleLeft(targetVehicleLeft);
      return;
    }
    const startLeft = vehicleLeftByStage[activeIdx - 1] ?? 14;
    setDisplayedVehicleLeft(startLeft);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setDisplayedVehicleLeft(targetVehicleLeft);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [currentOrder.id, activeIdx, targetVehicleLeft]);

  // Clean, deduplicated full delivery address
  const addressParts = [
    currentOrder.customer.addressLine1,
    currentOrder.customer.addressLine2,
    translatePlace(currentOrder.customer.city),
    currentOrder.customer.state ? translatePlace(currentOrder.customer.state) : '',
  ]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);

  const uniqueAddressParts = addressParts.filter(
    (part, index) =>
      index === 0 ||
      !addressParts
        .slice(0, index)
        .some((prev) => prev.toLowerCase() === part.toLowerCase())
  );

  const fullDeliveryAddress = currentOrder.customer.pincode
    ? `${uniqueAddressParts.join(', ')} – ${currentOrder.customer.pincode}`
    : uniqueAddressParts.join(', ');

  const formattedMobile = formatIndianMobileDisplay(currentOrder.customer.phone);

  const paymentSummaryBadge = isPaid
    ? `${translatePaymentStatus(paymentStatus)} (${
        rawPaymentMethod.toLowerCase().includes('upi')
          ? 'UPI'
          : rawPaymentMethod.toLowerCase().includes('cod') ||
              rawPaymentMethod.toLowerCase().includes('cash')
            ? 'COD'
            : localizedPaymentMethod
      })`
    : localizedPaymentMethod;

  async function handleDownloadInvoice() {
    if (!isInvoiceDownloadAllowed || downloadingInvoice) return;
    setDownloadingInvoice(true);
    try {
      // Authoritative backend/database delivery status verification before PDF generation
      const liveOrder = await services.orders.getOrderByNumber(
        currentOrder.orderNumber
      );
      if (liveOrder) {
        setCurrentOrder(liveOrder);
        if (liveOrder.fulfillmentStatus !== currentOrder.fulfillmentStatus) {
          onOrderUpdated?.(liveOrder);
        }
      }
      const verifiedOrder = liveOrder ?? currentOrder;
      if (!isOrderReceiptAvailable(verifiedOrder)) {
        pushToast({
          title: 'Invoice Download Unavailable',
          description:
            'Your order has not been delivered yet. You can download the invoice after delivery.',
          variant: 'error',
        });
        return;
      }

      await downloadOrderReceiptPdf(verifiedOrder, storeSettings, {
        requireDelivered: true,
      });
      pushToast({
        title:
          language === 'bn'
            ? 'ইনভয়েস ডাউনলোড হয়েছে'
            : language === 'hi'
              ? 'इनवॉइस डाउनलोड हो गया'
              : 'Invoice Downloaded',
        description: `${verifiedOrder.orderNumber} PDF saved.`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title:
          language === 'bn'
            ? 'ইনভয়েস ডাউনলোড ব্যর্থ হয়েছে'
            : 'Could not download invoice',
        description:
          language === 'bn'
            ? 'অনুগ্রহ করে আবার চেষ্টা করুন।'
            : 'Please try again in a moment.',
        variant: 'error',
      });
    } finally {
      setDownloadingInvoice(false);
    }
  }

  async function handleConfirmCancelOrder() {
    if (!canCancelOrder || cancellingOrder) return;
    setCancellingOrder(true);
    setCancelError(null);
    try {
      const updated = await services.orders.cancelOrderByCustomer(
        currentOrder.id,
        'Cancelled by customer before processing.'
      );
      setCurrentOrder(updated);
      onOrderUpdated?.(updated);
      setCancelModalOpen(false);
      pushToast({
        title:
          language === 'bn'
            ? 'অর্ডার বাতিল করা হয়েছে'
            : language === 'hi'
              ? 'ऑर्डर रद्द कर दिया गया'
              : 'Order Cancelled',
        description:
          language === 'bn'
            ? `অর্ডার #${updated.orderNumber} সফলভাবে বাতিল হয়েছে।`
            : `Order #${updated.orderNumber} has been cancelled.`,
        variant: 'success',
      });
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : language === 'bn'
            ? 'অর্ডার বাতিল করা যায়নি। প্রসেসিং শুরু হয়ে গেলে অর্ডার বাতিল করা যায় না।'
            : 'Unable to cancel this order once processing has started.'
      );
    } finally {
      setCancellingOrder(false);
    }
  }

  return (
    <div className="min-h-[calc(100dvh-118px)] w-full overflow-x-clip bg-white pb-20">
      {/* Compact Top Lavender Header Strip (Arrow-Only Back Icon, No 'My Orders' Text) */}
      <div className="bg-gradient-to-r from-[#F2E5FF] via-[#F7EEFF] to-[#FDEEF9] px-3 py-2 sm:px-4">
        <div className="mx-auto w-full max-w-[460px]">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('myOrders')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#6A11CB] shadow-[0_1px_4px_rgba(43,11,78,0.09)] transition-transform active:scale-95"
            >
              <ArrowLeft className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            </button>

            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8E1CE2] to-[#6A11CB] text-white shadow-[0_4px_10px_rgba(122,24,214,0.24)]">
              <Package className="h-4.5 w-4.5 stroke-[2.1]" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[16.5px] font-extrabold leading-tight tracking-[-0.015em] text-[#230B44]">
                {language === 'bn'
                  ? 'অর্ডারের বিবরণ'
                  : language === 'hi'
                    ? 'ऑर्डर विवरण'
                    : 'Order Details'}
              </h1>
              <p className="mt-0.5 text-[11px] font-medium leading-tight text-[#4E3E66]">
                {language === 'bn'
                  ? 'অর্ডারের তথ্য, স্ট্যাটাস ও ডেলিভারির বিবরণ দেখুন'
                  : language === 'hi'
                    ? 'ऑर्डर की जानकारी, स्थिति और डिलीवरी विवरण देखें'
                    : 'View your order information, status and delivery details'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Flat White Divider-Separated Content */}
      <div className="mx-auto w-full max-w-[460px] px-3 sm:px-4">
        {/* 1. Product Details (Compact Row, Thin Bottom Divider) */}
        <section
          aria-label="Product Details"
          className="border-b border-[#E7DAF7] py-2"
        >
          <ul className="divide-y divide-[#F3ECFB]">
            {displayedOrderItems.map((item, idx) => {
              const localizedName = localizeEntity(
                item.productNameSnapshot,
                'name'
              );
              const itemPricing = calculateItemPricing({
                sellingUnitPriceInr: item.unitPriceInrSnapshot,
                originalUnitPriceInr: item.originalUnitPriceInrSnapshot,
                quantity: item.quantity,
              });
              const lineSelling = item.lineTotalInr || itemPricing.lineSellingTotalInr;
              const lineOriginal = Math.max(itemPricing.lineOriginalTotalInr, lineSelling);
              const lineDiscount = Math.max(0, lineOriginal - lineSelling);
              const discountPct = item.discountPercentSnapshot || itemPricing.discountPercent;
              return (
                <li
                  key={`${item.productSkuSnapshot}-${idx}`}
                  className="flex items-center gap-2.5 py-1.5 first:pt-0 last:pb-0"
                >
                  <div className="h-[56px] w-[62px] shrink-0 overflow-hidden rounded-[9px] border border-[#EFE8F6] bg-[#F7F6FA]">
                    <ProductImage
                      src={item.imageSnapshot}
                      alt={localizedName}
                      aspectClass="h-full w-full"
                      eager
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words text-[13px] font-extrabold leading-snug text-[#230B44] min-[390px]:text-[13.5px]">
                      {localizedName}
                    </h2>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="text-[11.5px] font-medium text-[#5E5273]">
                        {t('qtyShort')}:{' '}
                        <span className="font-extrabold text-[#230B44]">
                          {item.quantity}
                        </span>
                        {lineDiscount > 0 && discountPct > 0 && (
                          <span className="ml-1.5 font-bold text-[#15803D]">
                            · {discountPct}% OFF
                          </span>
                        )}
                      </p>
                      <div className="flex items-baseline gap-1.5 text-right">
                        {lineDiscount > 0 && (
                          <span className="text-[11px] font-semibold tabular-nums text-[#8E8899] line-through">
                            {formatInr(lineOriginal)}
                          </span>
                        )}
                        <p className="text-[15px] font-extrabold leading-none tabular-nums text-[#F0127A] min-[390px]:text-[15.5px]">
                          {formatInr(lineSelling)}
                        </p>
                      </div>
                    </div>
                    {lineDiscount > 0 && (
                      <p className="mt-0.5 text-[10.5px] font-bold text-[#15803D]">
                        You Save: {formatInr(lineDiscount)}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 2. Order Status & Smooth Forward-Cruising Vehicle Timeline */}
        <section
          aria-label="Order Status"
          className="border-b border-[#E7DAF7] py-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {stage === 'Shipped' ? (
              <Truck
                className={`h-[16px] w-[16px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : stage === 'Delivered' ? (
              <CheckCircle2
                className={`h-[16px] w-[16px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : stage === 'Cancelled' ? (
              <XCircle
                className={`h-[16px] w-[16px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : (
              <Package
                className={`h-[16px] w-[16px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            )}
            <h2 className="text-[13.5px] font-extrabold text-[#230B44]">
              {t('orderStatus')}:
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-tight ${statusMeta.pillClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {stage === 'Cancelled' ? (
            <div className="mt-2 rounded-[10px] border border-[#FFD1E5] bg-[#FFF4F8] px-2.5 py-1.5 text-[11.5px] text-[#9D174D]">
              <p className="font-bold">
                {formatOrderInfoDateTime(
                  cancelledEntry?.timestamp ??
                    currentOrder.updatedAt ??
                    currentOrder.createdAt,
                  language
                )}
              </p>
              {cancelledEntry?.note && (
                <p className="mt-0.5 text-[11px] leading-snug text-[#B81D5E]">
                  {cancelledEntry.note}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-1">
              {/* Dedicated Compact Vehicle Lane Above Track (Zero Overlap) */}
              <div className="relative h-[48px] w-full overflow-hidden min-[390px]:h-[52px]">
                <div
                  className="absolute bottom-0 -translate-x-1/2 transition-[left] duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[left]"
                  style={{ left: `${displayedVehicleLeft}%` }}
                >
                  <OrderTrackingVehicleLottie
                    motionMode={vehicleMotionMode}
                    label={`Order status ${statusMeta.label}`}
                  />
                </div>
              </div>

              {/* Horizontal Track Line + 4 Stage Milestone Dots */}
              <div className="relative">
                {/* Base Track Bar spanning center of col 1 (12.5%) to col 4 (87.5%) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[9px] h-[3.5px] overflow-hidden rounded-full bg-[#E4DCF0]"
                >
                  <div
                    className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#8E1CE2] via-[#B41CE8] to-[#EB1B80] transition-all duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${filledTrackPercent}%` }}
                  >
                    {vehicleMotionMode === 'cruising' && (
                      <span className="gk-track-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
                    )}
                  </div>
                </div>

                {/* 4 Columns: Dot + Label + Real Timestamp */}
                <ol className="relative z-10 grid grid-cols-4 gap-0.5">
                  {timelineSteps.map((step) => {
                    const isCurrent = step.state === 'current';
                    const isCompleted = step.state === 'completed';

                    return (
                      <li
                        key={step.key}
                        className="flex flex-col items-center text-center"
                      >
                        {/* Milestone Circle */}
                        <div className="flex h-[20px] w-[20px] items-center justify-center rounded-full bg-white">
                          {isCompleted && (
                            <span className="flex h-[19px] w-[19px] items-center justify-center rounded-full bg-[#8E1CE2] text-white shadow-[0_2px_6px_rgba(142,28,226,0.26)]">
                              <Check
                                className="h-2.5 w-2.5 stroke-[3.2]"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                          {isCurrent && (
                            <span className="flex h-[19px] w-[19px] items-center justify-center rounded-full border-[2.5px] border-[#EB1B80] bg-white shadow-[0_0_0_2.5px_rgba(235,27,128,0.14)]">
                              <span className="h-2 w-2 rounded-full bg-[#EB1B80]" />
                            </span>
                          )}
                          {step.state === 'pending' && (
                            <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[#CEC5DC] bg-white" />
                          )}
                        </div>

                        {/* Stage Name */}
                        <div className="mt-1 flex min-h-[22px] items-center justify-center">
                          <span
                            className={
                              isCurrent
                                ? 'inline-block rounded-full bg-[#FDE68A] px-1.5 py-0.5 text-[9.5px] font-extrabold leading-tight text-[#230B44] min-[390px]:px-2 min-[390px]:text-[10px]'
                                : isCompleted
                                  ? 'text-[9.5px] font-extrabold leading-[1.15] text-[#230B44] min-[390px]:text-[10px]'
                                  : 'text-[9.5px] font-bold leading-[1.15] text-[#5B4F70] min-[390px]:text-[10px]'
                            }
                          >
                            {step.label}
                          </span>
                        </div>

                        {/* Date & Time Lines */}
                        <div className="mt-0.5 text-[9px] font-medium leading-[1.2] tabular-nums text-[#675C7A] min-[390px]:text-[9.5px]">
                          <p className="truncate">{step.dateLine}</p>
                          {step.timeLine ? (
                            <p className="truncate">{step.timeLine}</p>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
        </section>

        {/* 2B. Delivered Product Review System (Shown ONLY when Verified Owner + Order Status === Delivered + Valid Target) */}
        {shouldShowReviewSection && (
          <MobileOrderDetailsReviewSection
            order={currentOrder}
            targetProductId={
              isValidTargetedReview ? matchedReviewItem?.productId ?? null : null
            }
            shouldFocusTarget={Boolean(isValidTargetedReview && focusReviewActive)}
            initialRatingForTarget={
              isValidTargetedReview ? initialReviewRating ?? null : null
            }
          />
        )}

        {/* 3. Order Information (Compact 4 Rows, Flat with Thin Dividers) */}
        <section
          aria-label="Order Information"
          className="border-b border-[#E7DAF7] py-2"
        >
          <div className="mb-1 flex items-center gap-1.5">
            <ClipboardList
              className="h-[15px] w-[15px] shrink-0 text-[#7A18D6] stroke-[2.1]"
              aria-hidden="true"
            />
            <h2 className="text-[13.5px] font-extrabold text-[#230B44]">
              {language === 'bn'
                ? 'অর্ডারের তথ্য'
                : language === 'hi'
                  ? 'ऑर्डर जानकारी'
                  : 'Order Information'}
            </h2>
          </div>

          <dl className="divide-y divide-[#F2EAF9] text-[12px]">
            <div className="py-1.5 first:pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="shrink-0 font-medium text-[#5A4E6E]">
                  {language === 'bn' ? 'অর্ডার আইডি' : 'Order ID'}
                </dt>
                <dd className="min-w-0 truncate text-right font-bold tabular-nums text-[#230B44]">
                  {currentOrder.orderNumber}
                </dd>
              </div>
              <div className="mt-1.5 flex justify-center">
                <OrderBarcode orderNumber={currentOrder.orderNumber} align="center" />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 py-1.5">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {t('orderDateTime')}
              </dt>
              <dd className="min-w-0 text-right font-semibold tabular-nums text-[#230B44]">
                {formatOrderInfoDateTime(currentOrder.createdAt, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 py-1.5">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {t('paymentMethod')}
              </dt>
              <dd className="min-w-0 text-right">
                <span
                  className={`inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-snug ${
                    isPaid
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : 'bg-[#F3E8FF] text-[#6A11CB]'
                  }`}
                >
                  {paymentSummaryBadge}
                </span>
              </dd>
            </div>

            {(() => {
              const orderPricing = calculateOrderPricing(currentOrder);
              return (
                <>
                  {orderPricing.hasProductDiscount && (
                    <>
                      <div className="flex items-center justify-between gap-2 py-1.5">
                        <dt className="shrink-0 font-medium text-[#5A4E6E]">
                          Original Price
                        </dt>
                        <dd className="text-right font-semibold tabular-nums text-[#8E8899] line-through">
                          {formatInr(orderPricing.originalSubtotalInr)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1.5">
                        <dt className="shrink-0 font-semibold text-[#15803D]">
                          {t('productDiscount')} ({orderPricing.productDiscountPercent}%)
                        </dt>
                        <dd className="text-right font-bold tabular-nums text-[#15803D]">
                          - {formatInr(orderPricing.productDiscountInr)}
                        </dd>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 font-medium text-[#5A4E6E]">
                      {t('subtotal')}
                    </dt>
                    <dd className="text-right font-semibold tabular-nums text-[#230B44]">
                      {formatInr(orderPricing.sellingSubtotalInr)}
                    </dd>
                  </div>
                  {orderPricing.hasCouponDiscount && (
                    <div className="flex items-center justify-between gap-2 py-1.5">
                      <dt className="shrink-0 font-semibold text-[#15803D]">
                        {t('couponDiscount')}
                        {currentOrder.couponCode ? ` (${currentOrder.couponCode})` : ''}
                      </dt>
                      <dd className="text-right font-bold tabular-nums text-[#15803D]">
                        - {formatInr(orderPricing.couponDiscountInr)}
                      </dd>
                    </div>
                  )}
                  {orderPricing.giftWrapChargeInr > 0 && (
                    <div className="flex items-center justify-between gap-2 py-1.5">
                      <dt className="shrink-0 font-medium text-[#5A4E6E]">
                        Gift Wrap
                      </dt>
                      <dd className="text-right font-semibold tabular-nums text-[#230B44]">
                        + {formatInr(orderPricing.giftWrapChargeInr)}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 font-medium text-[#5A4E6E]">
                      {t('deliveryCharge')}
                    </dt>
                    <dd className="text-right font-bold tabular-nums text-[#15803D]">
                      {orderPricing.deliveryChargeInr === 0
                        ? t('free')
                        : formatInr(orderPricing.deliveryChargeInr)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 pb-0.5 pt-1.5">
                    <dt className="shrink-0 font-semibold text-[#3C2B57]">
                      {language === 'bn'
                        ? 'মোট পরিমাণ'
                        : language === 'hi'
                          ? 'कुल राशि'
                          : 'Final Price'}
                    </dt>
                    <dd className="text-right text-[15.5px] font-extrabold leading-none tabular-nums text-[#F0127A]">
                      {formatInr(orderPricing.grandTotalInr)}
                    </dd>
                  </div>
                  {orderPricing.hasAnyDiscount && (
                    <div className="pt-1.5">
                      <p className="rounded-[9px] bg-[#DCFCE7] px-2.5 py-1 text-center text-[11.5px] font-bold text-[#15803D]">
                        You Save: {formatInr(orderPricing.totalDiscountInr)}
                        {orderPricing.totalDiscountPercent > 0
                          ? ` (${orderPricing.totalDiscountPercent}% OFF)`
                          : ''}
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </dl>
        </section>

        {/* 4. Delivery Details (With Pencil Edit Icon -> Help Page & Helpline Popup) */}
        <section
          aria-label="Delivery Details"
          className="border-b border-[#E7DAF7] py-2"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <MapPin
                className="h-[15px] w-[15px] shrink-0 text-[#7A18D6] stroke-[2.2]"
                aria-hidden="true"
              />
              <h2 className="truncate text-[13.5px] font-extrabold text-[#230B44]">
                {language === 'bn'
                  ? 'ডেলিভারির বিবরণ'
                  : language === 'hi'
                    ? 'डिलीवरी विवरण'
                    : 'Delivery Details'}
              </h2>
            </div>

            {showAddressEditPencil && (
              <button
                type="button"
                onClick={() => setAddressHelpModalOpen(true)}
                aria-label={
                  language === 'bn'
                    ? 'ডেলিভারি ঠিকানা পরিবর্তন করুন'
                    : language === 'hi'
                      ? 'डिलीवरी पता बदलें'
                      : 'Edit Delivery Address'
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[#DEC9FA] bg-[#F8F1FF] text-[#6A11CB] transition-colors active:scale-95 active:bg-[#EFE2FF]"
              >
                <Pencil className="h-3.5 w-3.5 stroke-[2.2]" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="space-y-1 text-[12px]">
            <div className="flex items-center gap-2">
              <User
                className="h-3.5 w-3.5 shrink-0 text-[#4B1D8C] stroke-[2]"
                aria-hidden="true"
              />
              <p className="min-w-0 truncate text-[12.5px] font-extrabold text-[#230B44]">
                {currentOrder.customer.fullName}
              </p>
            </div>

            <div className="flex items-start gap-2">
              <Home
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4B1D8C] stroke-[2]"
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 break-words font-medium leading-snug text-[#3D2E54]">
                {fullDeliveryAddress}
              </p>
            </div>

            {formattedMobile && (
              <div className="flex items-center gap-2">
                <Phone
                  className="h-3.5 w-3.5 shrink-0 text-[#4B1D8C] stroke-[2]"
                  aria-hidden="true"
                />
                <p className="min-w-0 font-semibold tabular-nums text-[#230B44]">
                  {formattedMobile}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* 5. Bottom Two Action Buttons (Strict Status-Based Logic) */}
        <div className="grid grid-cols-2 gap-2.5 pt-2.5">
          {canCancelOrder ? (
            <button
              type="button"
              disabled={cancellingOrder}
              onClick={() => {
                setCancelError(null);
                setCancelModalOpen(true);
              }}
              className="inline-flex h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-[8px] border-[1.5px] border-[#9F2089] bg-white px-2 text-[13px] font-bold leading-none tracking-[-0.01em] text-[#9F2089] whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#FDF4FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/35 disabled:cursor-not-allowed disabled:opacity-45 min-[390px]:gap-2 min-[390px]:text-[13.5px]"
            >
              <XCircle
                className="h-[17px] w-[17px] shrink-0 stroke-[2.1] text-[#9F2089]"
                aria-hidden="true"
              />
              <span className="truncate">
                {language === 'bn'
                  ? 'অর্ডার বাতিল'
                  : language === 'hi'
                    ? 'ऑर्डर रद्द करें'
                    : 'Cancel Order'}
              </span>
            </button>
          ) : (
            <Link
              to="/contact"
              className="inline-flex h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-[8px] border-[1.5px] border-[#9F2089] bg-white px-2 text-[13px] font-bold leading-none tracking-[-0.01em] text-[#9F2089] whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#FDF4FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/35 min-[390px]:gap-2 min-[390px]:text-[13.5px]"
            >
              <Headset
                className="h-[17px] w-[17px] shrink-0 stroke-[2.1] text-[#9F2089]"
                aria-hidden="true"
              />
              <span className="truncate">
                {language === 'bn'
                  ? 'সাহায্য প্রয়োজন?'
                  : language === 'hi'
                    ? 'मदद चाहिए?'
                    : 'Need Help?'}
              </span>
            </Link>
          )}

          <button
            type="button"
            disabled={!isInvoiceDownloadAllowed || downloadingInvoice}
            aria-disabled={!isInvoiceDownloadAllowed}
            onClick={() => void handleDownloadInvoice()}
            className="inline-flex h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-[8px] bg-[#9F2089] px-2 text-[13px] font-bold leading-none tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#861973] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/45 disabled:cursor-not-allowed disabled:opacity-45 min-[390px]:gap-2 min-[390px]:text-[13.5px]"
          >
            {downloadingInvoice ? (
              <Loader2
                className="h-[17px] w-[17px] shrink-0 animate-spin text-white"
                aria-hidden="true"
              />
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1">
                <Download
                  className="h-[17px] w-[17px] shrink-0 stroke-[2.1] text-white"
                  aria-hidden="true"
                />
                {!isInvoiceDownloadAllowed && (
                  <Lock
                    className="h-[12.5px] w-[12.5px] shrink-0 stroke-[2.3] text-white"
                    aria-hidden="true"
                  />
                )}
              </span>
            )}
            <span className="truncate">
              {downloadingInvoice
                ? language === 'bn'
                  ? 'ডাউনলোড হচ্ছে...'
                  : 'Downloading...'
                : language === 'bn'
                  ? 'ইনভয়েস ডাউনলোড'
                  : language === 'hi'
                    ? 'इनवॉइस डाउनलोड'
                    : 'Download Invoice'}
            </span>
          </button>
        </div>

        {/* 5B. Delivery-Based Invoice Availability Notice */}
        {isInvoiceDownloadAllowed ? (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-3 rounded-[12px] border border-[#CEEFDA] bg-[#E7FAEE] px-3 py-2.5"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#0E9448]">
              <CheckCircle2
                className="h-[19px] w-[19px] stroke-[2.1]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-extrabold leading-snug text-[#0D7A3B] min-[390px]:text-[13px]">
                Invoice Ready!
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-[1.4] text-[#22543D] min-[390px]:text-[11.5px]">
                Your order has been delivered. You can now download the invoice.
              </p>
            </div>
          </div>
        ) : stage !== 'Cancelled' ? (
          <div
            role="status"
            className="mt-2.5 flex items-center gap-3 rounded-[12px] border border-[#FCD9E6] bg-[#FFF0F5] px-3 py-2.5"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#D81B60]">
              <Lock
                className="h-[18px] w-[18px] stroke-[2.1]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-extrabold leading-snug text-[#230B44] min-[390px]:text-[13px]">
                Invoice Download Unavailable
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-[1.4] text-[#4E3E66] min-[390px]:text-[11.5px]">
                Your order has not been delivered yet. You can download the invoice after delivery.
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Delivery Address Edit -> Help Page & Helpline Contact Popup Modal */}
      {addressHelpModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-addr-help-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18072E]/50 px-4 backdrop-blur-[2px]"
          onClick={() => setAddressHelpModalOpen(false)}
        >
          <div
            className="relative w-full max-w-[348px] rounded-[20px] border border-[#EFE2FF] bg-white p-4 shadow-[0_20px_48px_-12px_rgba(24,7,46,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setAddressHelpModalOpen(false)}
              aria-label="Close"
              className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-[#F6F1FC] text-[#5B4874] active:bg-[#EBE0FA]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#F3E8FF] text-[#6A11CB]">
              <Headset className="h-5 w-5 stroke-[2.2]" aria-hidden="true" />
            </div>

            <h3
              id="mobile-addr-help-title"
              className="mt-2.5 text-center text-[15.5px] font-extrabold leading-snug text-[#230B44]"
            >
              {language === 'bn'
                ? 'ডেলিভারি ঠিকানা পরিবর্তন করতে চান?'
                : language === 'hi'
                  ? 'डिलीवरी पता बदलना चाहते हैं?'
                  : 'Need to Change Delivery Address?'}
            </h3>

            <p className="mt-1.5 text-center text-[12px] leading-relaxed text-[#5E5273]">
              {language === 'bn'
                ? 'অর্ডার সম্পন্ন হওয়ার পর সরাসরি ঠিকানা পরিবর্তন করা যায় না। ডেলিভারি ঠিকানা পরিবর্তনের জন্য আমাদের হেল্প পেজে যান অথবা হেল্পলাইন নাম্বারে যোগাযোগ করুন।'
                : language === 'hi'
                  ? 'ऑर्डर प्लेस होने के बाद पता सीधे बदला नहीं जा सकता। कृपया हमारे हेल्प पेज पर जाएं या नीचे दिए गए हेल्पलाइन नंबर पर संपर्क करें।'
                  : 'Delivery address cannot be edited directly after placing an order. Please visit our Help Page or contact our Helpline number for assistance.'}
            </p>

            {/* Official Helpline Number Display Strip */}
            <div className="mt-3 flex items-center justify-between gap-2 rounded-[12px] border border-[#EAE0F8] bg-[#FAF6FF] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[#7A6696]">
                  {language === 'bn'
                    ? 'হেল্পলাইন নাম্বার'
                    : language === 'hi'
                      ? 'हेल्पलाइन नंबर'
                      : 'Helpline Number'}
                </p>
                <p className="truncate text-[13.5px] font-extrabold tabular-nums text-[#230B44]">
                  {helplinePhoneDisplay}
                </p>
              </div>
              <a
                href={helplineTelHref}
                className="inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-[#9F2089] px-3 text-[12.5px] font-bold leading-none tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#861973] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/45"
              >
                <PhoneCall
                  className="h-[15px] w-[15px] shrink-0 stroke-[2.1] text-white"
                  aria-hidden="true"
                />
                <span>
                  {language === 'bn'
                    ? 'কল করুন'
                    : language === 'hi'
                      ? 'कॉल करें'
                      : 'Call Now'}
                </span>
              </a>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAddressHelpModalOpen(false)}
                className="inline-flex h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-[8px] border-[1.5px] border-[#9F2089] bg-white px-2.5 text-[12.5px] font-bold leading-none tracking-[-0.01em] text-[#9F2089] whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#FDF4FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/35 min-[390px]:text-[13px]"
              >
                <X
                  className="h-[16px] w-[16px] shrink-0 stroke-[2.2] text-[#9F2089]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {language === 'bn' ? 'বন্ধ করুন' : language === 'hi' ? 'बंद करें' : 'Close'}
                </span>
              </button>

              <Link
                to="/contact"
                onClick={() => setAddressHelpModalOpen(false)}
                className="inline-flex h-[42px] min-w-0 items-center justify-center gap-1.5 rounded-[8px] bg-[#9F2089] px-2.5 text-[12.5px] font-bold leading-none tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 active:scale-[0.985] active:bg-[#861973] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2089]/45 min-[390px]:text-[13px]"
              >
                <Headset
                  className="h-[16px] w-[16px] shrink-0 stroke-[2.1] text-white"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {language === 'bn'
                    ? 'হেল্প পেজে যান'
                    : language === 'hi'
                      ? 'हेल्प पेज पर जाएं'
                      : 'Go to Help Page'}
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Popup Modal (Only reachable when status === Order Placed) */}
      {cancelModalOpen && canCancelOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-cancel-order-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18072E]/50 px-4 backdrop-blur-[2px]"
          onClick={() => {
            if (!cancellingOrder) setCancelModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-[340px] rounded-[20px] border border-[#EFE2FF] bg-white p-5 shadow-[0_20px_48px_-12px_rgba(24,7,46,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FFF1F2] text-[#E11D48]">
              <AlertTriangle
                className="h-5 w-5 stroke-[2.2]"
                aria-hidden="true"
              />
            </div>

            <h3
              id="mobile-cancel-order-title"
              className="mt-3 text-center text-[16px] font-extrabold text-[#230B44]"
            >
              {language === 'bn'
                ? 'অর্ডারটি বাতিল করতে চান?'
                : language === 'hi'
                  ? 'क्या आप यह ऑर्डर रद्द करना चाहते हैं?'
                  : 'Cancel this order?'}
            </h3>

            <p className="mt-1.5 text-center text-[12.5px] leading-relaxed text-[#5E5273]">
              {language === 'bn'
                ? `অর্ডার #${currentOrder.orderNumber} বাতিল করলে এটি আর পুনরায় চালু করা যাবে না।`
                : language === 'hi'
                  ? `ऑर्डर #${currentOrder.orderNumber} रद्द करने के बाद इसे वापस नहीं किया जा सकता।`
                  : `Are you sure you want to cancel order #${currentOrder.orderNumber}? This action cannot be undone.`}
            </p>

            {cancelError && (
              <div className="mt-3 rounded-[10px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-center text-[11.5px] font-semibold text-[#BE123C]">
                {cancelError}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => setCancelModalOpen(false)}
                className="flex h-[42px] items-center justify-center rounded-full border-[1.5px] border-[#D8C5F2] bg-white px-3 text-[12.5px] font-extrabold text-[#4E3E66] active:bg-[#FAF5FF] disabled:opacity-50"
              >
                {language === 'bn'
                  ? 'না, থাকুক'
                  : language === 'hi'
                    ? 'नहीं रखें'
                    : 'Keep Order'}
              </button>

              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => void handleConfirmCancelOrder()}
                className="flex h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#E11D48] px-3 text-[12.5px] font-extrabold text-white shadow-[0_4px_12px_rgba(225,29,72,0.28)] active:opacity-90 disabled:opacity-60"
              >
                {cancellingOrder && (
                  <Loader2
                    className="h-3.5 w-3.5 shrink-0 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span className="whitespace-nowrap">
                  {cancellingOrder
                    ? language === 'bn'
                      ? 'বাতিল হচ্ছে...'
                      : 'Cancelling...'
                    : language === 'bn'
                      ? 'হ্যাঁ, বাতিল করুন'
                      : language === 'hi'
                        ? 'हाँ, रद्द करें'
                        : 'Yes, Cancel'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
