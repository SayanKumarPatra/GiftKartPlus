import { useEffect, useState } from 'react';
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
  MapPin,
  Package,
  Phone,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { services } from '../../services/registry';
import type { DemoOrder, OrderFulfillmentStatus, StoreSettings } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { OrderTrackingVehicleLottie } from './OrderTrackingVehicleLottie';
import { formatInr } from '../../utils/format';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import { canCustomerCancelOrder } from '../../utils/storefrontHelpers';
import {
  downloadOrderReceiptPdf,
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
}: MobileOrderDetailsViewProps) {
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

  useEffect(() => {
    setCurrentOrder(order);
  }, [order]);

  const stage = mapCanonicalToStage(currentOrder.fulfillmentStatus);
  const statusMeta = getStatusPillMeta(stage, t);

  // Strict cancellation rule: ONLY when status is "Order Placed" (New Order)
  const canCancelOrder =
    canCustomerCancelOrder(currentOrder.fulfillmentStatus) &&
    normalizeOrderStatus(currentOrder.fulfillmentStatus) === 'New Order';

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
  const vehicleLeftPercent = vehicleLeftByStage[activeIdx] ?? 14;
  const filledTrackPercent =
    activeIdx <= 0 ? 0 : activeIdx === 1 ? 33.333 : activeIdx === 2 ? 66.666 : 100;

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
    if (downloadingInvoice) return;
    setDownloadingInvoice(true);
    try {
      await downloadOrderReceiptPdf(currentOrder, storeSettings);
      pushToast({
        title:
          language === 'bn'
            ? 'ইনভয়েস ডাউনলোড হয়েছে'
            : language === 'hi'
              ? 'इनवॉइस डाउनलोड हो गया'
              : 'Invoice Downloaded',
        description: `${currentOrder.orderNumber} PDF saved.`,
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
    <div className="min-h-[calc(100dvh-118px)] w-full overflow-x-clip bg-white pb-24">
      {/* Compact Top Lavender Header Strip */}
      <div className="bg-gradient-to-r from-[#F2E5FF] via-[#F7EEFF] to-[#FDEEF9] px-3.5 pb-3 pt-2 sm:px-4">
        <div className="mx-auto w-full max-w-[460px]">
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-bold text-[#6A11CB] shadow-[0_1px_3px_rgba(43,11,78,0.08)] active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />
            <span>{t('myOrders')}</span>
          </button>

          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8E1CE2] to-[#6A11CB] text-white shadow-[0_4px_10px_rgba(122,24,214,0.28)]">
              <Package className="h-5 w-5 stroke-[2.1]" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[18px] font-extrabold leading-tight tracking-[-0.015em] text-[#230B44]">
                {language === 'bn'
                  ? 'অর্ডারের বিবরণ'
                  : language === 'hi'
                    ? 'ऑर्डर विवरण'
                    : 'Order Details'}
              </h1>
              <p className="mt-0.5 text-[11.5px] font-medium leading-snug text-[#4E3E66]">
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

      {/* Flat White Divider-Separated Content */}
      <div className="mx-auto w-full max-w-[460px] px-3.5 sm:px-4">
        {/* 1. Product Details (Single Row, Flat with Thin Bottom Divider) */}
        <section
          aria-label="Product Details"
          className="border-b border-[#E7DAF7] py-3"
        >
          <ul className="divide-y divide-[#F3ECFB]">
            {currentOrder.items.map((item, idx) => {
              const localizedName = localizeEntity(
                item.productNameSnapshot,
                'name'
              );
              return (
                <li
                  key={`${item.productSkuSnapshot}-${idx}`}
                  className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <div className="h-[64px] w-[70px] shrink-0 overflow-hidden rounded-[10px] border border-[#EFE8F6] bg-[#F7F6FA]">
                    <ProductImage
                      src={item.imageSnapshot}
                      alt={localizedName}
                      aspectClass="h-full w-full"
                      eager
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words text-[13.5px] font-extrabold leading-snug text-[#230B44] min-[390px]:text-[14px]">
                      {localizedName}
                    </h2>
                    <p className="mt-0.5 text-[12px] font-medium text-[#5E5273]">
                      {t('qtyShort')}:{' '}
                      <span className="font-extrabold text-[#230B44]">
                        {item.quantity}
                      </span>
                    </p>
                    <p className="mt-1 text-[16px] font-extrabold leading-none tabular-nums text-[#F0127A] min-[390px]:text-[17px]">
                      {formatInr(item.lineTotalInr)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 2. Order Status & Horizontal Vehicle Timeline */}
        <section
          aria-label="Order Status"
          className="border-b border-[#E7DAF7] py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {stage === 'Shipped' ? (
              <Truck
                className={`h-[18px] w-[18px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : stage === 'Delivered' ? (
              <CheckCircle2
                className={`h-[18px] w-[18px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : stage === 'Cancelled' ? (
              <XCircle
                className={`h-[18px] w-[18px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            ) : (
              <Package
                className={`h-[18px] w-[18px] shrink-0 stroke-[2.1] ${statusMeta.iconColor}`}
                aria-hidden="true"
              />
            )}
            <h2 className="text-[14px] font-extrabold text-[#230B44]">
              {t('orderStatus')}:
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold leading-tight ${statusMeta.pillClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {stage === 'Cancelled' ? (
            <div className="mt-2.5 rounded-[10px] border border-[#FFD1E5] bg-[#FFF4F8] px-3 py-2 text-[12px] text-[#9D174D]">
              <p className="font-bold">
                {formatOrderInfoDateTime(
                  cancelledEntry?.timestamp ??
                    currentOrder.updatedAt ??
                    currentOrder.createdAt,
                  language
                )}
              </p>
              {cancelledEntry?.note && (
                <p className="mt-0.5 text-[11.5px] leading-snug text-[#B81D5E]">
                  {cancelledEntry.note}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-2">
              {/* Dedicated Vehicle Lane Above Progress Bar (Zero Overlap) */}
              <div className="relative h-[54px] w-full overflow-hidden min-[390px]:h-[58px]">
                <div
                  className="absolute bottom-0 -translate-x-1/2 transition-all duration-500 ease-out"
                  style={{ left: `${vehicleLeftPercent}%` }}
                >
                  <OrderTrackingVehicleLottie
                    isMoving={stage !== 'Delivered'}
                    label={`Order status ${statusMeta.label}`}
                  />
                </div>
              </div>

              {/* Horizontal Track Line + 4 Stage Milestone Dots */}
              <div className="relative">
                {/* Base Track Bar spanning center of col 1 (12.5%) to col 4 (87.5%) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[10px] h-[3.5px] overflow-hidden rounded-full bg-[#E4DCF0]"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8E1CE2] via-[#B41CE8] to-[#EB1B80] transition-all duration-500 ease-out"
                    style={{ width: `${filledTrackPercent}%` }}
                  />
                </div>

                {/* 4 Columns: Dot + Label + Real Timestamp */}
                <ol className="relative z-10 grid grid-cols-4 gap-1">
                  {timelineSteps.map((step) => {
                    const isCurrent = step.state === 'current';
                    const isCompleted = step.state === 'completed';

                    return (
                      <li
                        key={step.key}
                        className="flex flex-col items-center text-center"
                      >
                        {/* Milestone Circle */}
                        <div className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white">
                          {isCompleted && (
                            <span className="flex h-[21px] w-[21px] items-center justify-center rounded-full bg-[#8E1CE2] text-white shadow-[0_2px_6px_rgba(142,28,226,0.28)]">
                              <Check
                                className="h-3 w-3 stroke-[3.2]"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                          {isCurrent && (
                            <span className="flex h-[21px] w-[21px] items-center justify-center rounded-full border-[2.5px] border-[#EB1B80] bg-white shadow-[0_0_0_3px_rgba(235,27,128,0.14)]">
                              <span className="h-2.5 w-2.5 rounded-full bg-[#EB1B80]" />
                            </span>
                          )}
                          {step.state === 'pending' && (
                            <span className="flex h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-[#CEC5DC] bg-white" />
                          )}
                        </div>

                        {/* Stage Name (Active Stage Highlighted Badge like Reference) */}
                        <div className="mt-1.5 flex min-h-[26px] items-center justify-center">
                          <span
                            className={
                              isCurrent
                                ? 'inline-block rounded-full bg-[#FDE68A] px-2 py-0.5 text-[10px] font-extrabold leading-tight text-[#230B44] min-[390px]:px-2.5 min-[390px]:text-[10.5px]'
                                : isCompleted
                                  ? 'text-[10px] font-extrabold leading-[1.2] text-[#230B44] min-[390px]:text-[10.5px]'
                                  : 'text-[10px] font-bold leading-[1.2] text-[#5B4F70] min-[390px]:text-[10.5px]'
                            }
                          >
                            {step.label}
                          </span>
                        </div>

                        {/* Date & Time Lines */}
                        <div className="mt-0.5 text-[9.5px] font-medium leading-[1.25] tabular-nums text-[#675C7A] min-[390px]:text-[10px]">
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

        {/* 3. Order Information (Strictly 4 Rows, Flat with Thin Dividers) */}
        <section
          aria-label="Order Information"
          className="border-b border-[#E7DAF7] py-3"
        >
          <div className="mb-1.5 flex items-center gap-2">
            <ClipboardList
              className="h-[17px] w-[17px] shrink-0 text-[#7A18D6] stroke-[2.1]"
              aria-hidden="true"
            />
            <h2 className="text-[14px] font-extrabold text-[#230B44]">
              {language === 'bn'
                ? 'অর্ডারের তথ্য'
                : language === 'hi'
                  ? 'ऑर्डर जानकारी'
                  : 'Order Information'}
            </h2>
          </div>

          <dl className="divide-y divide-[#F2EAF9] text-[12.5px]">
            <div className="flex items-center justify-between gap-2 py-2 first:pt-1">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {language === 'bn' ? 'অর্ডার আইডি' : 'Order ID'}
              </dt>
              <dd className="min-w-0 truncate text-right font-bold tabular-nums text-[#230B44]">
                {currentOrder.orderNumber}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {t('orderDateTime')}
              </dt>
              <dd className="min-w-0 text-right font-semibold tabular-nums text-[#230B44]">
                {formatOrderInfoDateTime(currentOrder.createdAt, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {t('paymentMethod')}
              </dt>
              <dd className="min-w-0 text-right">
                <span
                  className={`inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-snug ${
                    isPaid
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : 'bg-[#F3E8FF] text-[#6A11CB]'
                  }`}
                >
                  {paymentSummaryBadge}
                </span>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 pb-0.5 pt-2">
              <dt className="shrink-0 font-semibold text-[#3C2B57]">
                {language === 'bn'
                  ? 'মোট পরিমাণ'
                  : language === 'hi'
                    ? 'कुल राशि'
                    : 'Total Amount'}
              </dt>
              <dd className="text-right text-[16.5px] font-extrabold leading-none tabular-nums text-[#F0127A]">
                {formatInr(currentOrder.grandTotalInr)}
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Delivery Details (Flat with Thin Bottom Divider — NO Edit Icon/Option) */}
        <section
          aria-label="Delivery Details"
          className="border-b border-[#E7DAF7] py-3"
        >
          <div className="mb-2 flex items-center gap-2">
            <MapPin
              className="h-[17px] w-[17px] shrink-0 text-[#7A18D6] stroke-[2.2]"
              aria-hidden="true"
            />
            <h2 className="text-[14px] font-extrabold text-[#230B44]">
              {language === 'bn'
                ? 'ডেলিভারির বিবরণ'
                : language === 'hi'
                  ? 'डिलीवरी विवरण'
                  : 'Delivery Details'}
            </h2>
          </div>

          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex items-center gap-2.5">
              <User
                className="h-4 w-4 shrink-0 text-[#4B1D8C] stroke-[2]"
                aria-hidden="true"
              />
              <p className="min-w-0 truncate text-[13px] font-extrabold text-[#230B44]">
                {currentOrder.customer.fullName}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <Home
                className="mt-0.5 h-4 w-4 shrink-0 text-[#4B1D8C] stroke-[2]"
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 break-words font-medium leading-snug text-[#3D2E54]">
                {fullDeliveryAddress}
              </p>
            </div>

            {formattedMobile && (
              <div className="flex items-center gap-2.5">
                <Phone
                  className="h-4 w-4 shrink-0 text-[#4B1D8C] stroke-[2]"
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
        <div className="grid grid-cols-2 gap-2.5 pt-3.5">
          {canCancelOrder ? (
            <button
              type="button"
              disabled={cancellingOrder}
              onClick={() => {
                setCancelError(null);
                setCancelModalOpen(true);
              }}
              className="flex h-[44px] items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#E11D48] bg-white px-2.5 text-[12.5px] font-extrabold text-[#E11D48] transition-colors active:bg-[#FFF1F2] disabled:opacity-60 min-[390px]:text-[13px]"
            >
              <XCircle
                className="h-4 w-4 shrink-0 stroke-[2.2]"
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">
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
              className="flex h-[44px] items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#8B2CE2] bg-white px-2.5 text-[12.5px] font-extrabold text-[#7A18D6] transition-colors active:bg-[#FAF5FF] min-[390px]:text-[13px]"
            >
              <Headset
                className="h-4 w-4 shrink-0 stroke-[2.1]"
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">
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
            disabled={downloadingInvoice}
            onClick={() => void handleDownloadInvoice()}
            className="flex h-[44px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#EB1B80] to-[#7D18D4] px-2.5 text-[12.5px] font-extrabold text-white shadow-[0_4px_12px_rgba(125,24,212,0.24)] transition-opacity active:opacity-90 disabled:opacity-60 min-[390px]:text-[13px]"
          >
            {downloadingInvoice ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Download
                className="h-4 w-4 shrink-0 stroke-[2.2]"
                aria-hidden="true"
              />
            )}
            <span className="whitespace-nowrap">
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
      </div>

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
