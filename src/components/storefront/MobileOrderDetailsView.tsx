import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Headset,
  Home,
  Loader2,
  MapPin,
  MapPinHouse,
  Package,
  Phone,
  Send,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { services } from '../../services/registry';
import type { DemoOrder, OrderFulfillmentStatus, StoreSettings } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import {
  OrderTrackingVehicleLottie,
  type VehicleMotionMode,
} from './OrderTrackingVehicleLottie';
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
import { lookupIndianPincode } from '../../hooks/useDeliveryLocation';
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

  // Delivery Address "Request Change" Modal State (Customer NEVER edits order address directly)
  const [addrModalOpen, setAddrModalOpen] = useState(false);
  const [submittingAddrReq, setSubmittingAddrReq] = useState(false);
  const [addrReqError, setAddrReqError] = useState<string | null>(null);
  const [addrForm, setAddrForm] = useState({
    fullName: order.customer.fullName || '',
    phone: order.customer.phone || '',
    addressLine1: order.customer.addressLine1 || '',
    addressLine2: order.customer.addressLine2 || '',
    pincode: order.customer.pincode || '',
    city: order.customer.city || '',
    state: order.customer.state || '',
    reason: '',
  });

  useEffect(() => {
    setCurrentOrder(order);
  }, [order]);

  const stage = mapCanonicalToStage(currentOrder.fulfillmentStatus);
  const statusMeta = getStatusPillMeta(stage, t);

  // Strict cancellation rule: ONLY when status is "Order Placed" (New Order)
  const canCancelOrder =
    canCustomerCancelOrder(currentOrder.fulfillmentStatus) &&
    normalizeOrderStatus(currentOrder.fulfillmentStatus) === 'New Order';

  // Address Change Request eligibility (any active order before Delivered / Cancelled)
  const addressChangeRequest = currentOrder.shippingDetails?.addressChangeRequest;
  const canRequestAddressChange =
    stage !== 'Delivered' &&
    stage !== 'Cancelled' &&
    addressChangeRequest?.status !== 'PENDING';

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

  // Silent PIN auto-fill for District & State inside Request Change modal
  useEffect(() => {
    if (!addrModalOpen) return;
    const cleanPin = addrForm.pincode.replace(/\D/g, '');
    if (cleanPin.length !== 6) return;
    let active = true;
    void lookupIndianPincode(cleanPin).then((res) => {
      if (!active || !res.ok || !res.data) return;
      setAddrForm((prev) => ({
        ...prev,
        city: res.data?.district || prev.city,
        state: res.data?.state || prev.state,
      }));
    });
    return () => {
      active = false;
    };
  }, [addrForm.pincode, addrModalOpen]);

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

  function openRequestAddressChangeModal() {
    setAddrReqError(null);
    setAddrForm({
      fullName: currentOrder.customer.fullName || '',
      phone: currentOrder.customer.phone || '',
      addressLine1: currentOrder.customer.addressLine1 || '',
      addressLine2: currentOrder.customer.addressLine2 || '',
      pincode: currentOrder.customer.pincode || '',
      city: currentOrder.customer.city || '',
      state: currentOrder.customer.state || '',
      reason: '',
    });
    setAddrModalOpen(true);
  }

  async function handleSubmitAddressChangeRequest(e: FormEvent) {
    e.preventDefault();
    if (submittingAddrReq) return;
    setAddrReqError(null);

    if (
      !addrForm.fullName.trim() ||
      !addrForm.addressLine1.trim() ||
      !addrForm.city.trim() ||
      !addrForm.state.trim()
    ) {
      setAddrReqError(
        language === 'bn'
          ? 'অনুগ্রহ করে সব প্রয়োজনীয় ঠিকানার তথ্য পূরণ করুন।'
          : 'Please complete all required address fields.'
      );
      return;
    }
    if (addrForm.phone.replace(/\D/g, '').length < 10) {
      setAddrReqError(
        language === 'bn'
          ? 'সঠিক ১০ সংখ্যার মোবাইল নম্বর দিন।'
          : 'Please enter a valid 10-digit mobile number.'
      );
      return;
    }
    if (!/^\d{6}$/.test(addrForm.pincode.replace(/\D/g, ''))) {
      setAddrReqError(
        language === 'bn'
          ? 'সঠিক ৬ সংখ্যার পিন কোড দিন।'
          : 'Please enter a valid 6-digit PIN code.'
      );
      return;
    }

    setSubmittingAddrReq(true);
    try {
      const updated = await services.orders.requestOrderAddressChange(currentOrder.id, {
        fullName: addrForm.fullName.trim(),
        phone: addrForm.phone.trim(),
        addressLine1: addrForm.addressLine1.trim(),
        addressLine2: addrForm.addressLine2.trim() || undefined,
        city: addrForm.city.trim(),
        state: addrForm.state.trim(),
        pincode: addrForm.pincode.replace(/\D/g, '').slice(0, 6),
        reason: addrForm.reason.trim() || undefined,
      });
      setCurrentOrder(updated);
      onOrderUpdated?.(updated);
      setAddrModalOpen(false);
      pushToast({
        title:
          language === 'bn'
            ? 'ঠিকানা পরিবর্তনের অনুরোধ পাঠানো হয়েছে'
            : language === 'hi'
              ? 'पता बदलने का अनुरोध भेजा गया'
              : 'Address Change Requested',
        description:
          language === 'bn'
            ? 'অ্যাডমিন অনুমোদন করলে ডেলিভারি ঠিকানা আপডেট হবে।'
            : 'Sent to Admin for review. Address updates after approval.',
        variant: 'success',
      });
    } catch (err) {
      setAddrReqError(
        err instanceof Error
          ? err.message
          : language === 'bn'
            ? 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।'
            : 'Could not submit address change request. Please try again.'
      );
    } finally {
      setSubmittingAddrReq(false);
    }
  }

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
    <div className="min-h-[calc(100dvh-118px)] w-full overflow-x-clip bg-white pb-20">
      {/* Compact Top Lavender Header Strip */}
      <div className="bg-gradient-to-r from-[#F2E5FF] via-[#F7EEFF] to-[#FDEEF9] px-3 pb-2 pt-1.5 sm:px-4">
        <div className="mx-auto w-full max-w-[460px]">
          <button
            type="button"
            onClick={onBack}
            className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-[#6A11CB] shadow-[0_1px_3px_rgba(43,11,78,0.08)] active:scale-[0.98]"
          >
            <ArrowLeft className="h-3 w-3 stroke-[2.4]" aria-hidden="true" />
            <span>{t('myOrders')}</span>
          </button>

          <div className="flex items-center gap-2.5">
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
            {currentOrder.items.map((item, idx) => {
              const localizedName = localizeEntity(
                item.productNameSnapshot,
                'name'
              );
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
                      </p>
                      <p className="text-[15px] font-extrabold leading-none tabular-nums text-[#F0127A] min-[390px]:text-[15.5px]">
                        {formatInr(item.lineTotalInr)}
                      </p>
                    </div>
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
            <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0.5">
              <dt className="shrink-0 font-medium text-[#5A4E6E]">
                {language === 'bn' ? 'অর্ডার আইডি' : 'Order ID'}
              </dt>
              <dd className="min-w-0 truncate text-right font-bold tabular-nums text-[#230B44]">
                {currentOrder.orderNumber}
              </dd>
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

            <div className="flex items-center justify-between gap-2 pb-0.5 pt-1.5">
              <dt className="shrink-0 font-semibold text-[#3C2B57]">
                {language === 'bn'
                  ? 'মোট পরিমাণ'
                  : language === 'hi'
                    ? 'कुल राशि'
                    : 'Total Amount'}
              </dt>
              <dd className="text-right text-[15.5px] font-extrabold leading-none tabular-nums text-[#F0127A]">
                {formatInr(currentOrder.grandTotalInr)}
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Delivery Details (With "Request Change" -> Admin Approval Flow) */}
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

            {addressChangeRequest?.status === 'PENDING' ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  {language === 'bn' ? 'অনুমোদন বাকি' : 'Pending Approval'}
                </span>
              </span>
            ) : canRequestAddressChange ? (
              <button
                type="button"
                onClick={openRequestAddressChangeModal}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DEC9FA] bg-[#F8F1FF] px-2.5 py-1 text-[10.5px] font-extrabold text-[#6A11CB] transition-colors active:bg-[#EFE2FF]"
              >
                <MapPinHouse className="h-3 w-3 shrink-0 stroke-[2.2]" aria-hidden="true" />
                <span>
                  {language === 'bn'
                    ? 'পরিবর্তনের অনুরোধ'
                    : language === 'hi'
                      ? 'बदलाव का अनुरोध'
                      : 'Request Change'}
                </span>
              </button>
            ) : addressChangeRequest?.status === 'APPROVED' ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-extrabold text-[#15803D]">
                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{language === 'bn' ? 'আপডেট হয়েছে' : 'Updated'}</span>
              </span>
            ) : null}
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

          {/* Pending / Approved / Rejected Address Change Request Status Box */}
          {addressChangeRequest?.status === 'PENDING' && (
            <div className="mt-2 rounded-[10px] border border-amber-200/90 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950">
              <p className="font-extrabold text-amber-900">
                {language === 'bn'
                  ? 'ঠিকানা পরিবর্তনের অনুরোধ অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে'
                  : 'Address change request awaiting Admin approval'}
              </p>
              <p className="mt-0.5 leading-snug text-amber-900/90">
                <span className="font-bold">
                  {addressChangeRequest.requestedAddress.fullName}
                </span>{' '}
                · {addressChangeRequest.requestedAddress.addressLine1}
                {addressChangeRequest.requestedAddress.addressLine2
                  ? `, ${addressChangeRequest.requestedAddress.addressLine2}`
                  : ''}
                , {addressChangeRequest.requestedAddress.city},{' '}
                {addressChangeRequest.requestedAddress.state} –{' '}
                {addressChangeRequest.requestedAddress.pincode}
              </p>
            </div>
          )}

          {addressChangeRequest?.status === 'APPROVED' && (
            <div className="mt-2 flex items-center gap-1.5 rounded-[10px] border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                {language === 'bn'
                  ? 'অ্যাডমিন আপনার নতুন ডেলিভারি ঠিকানা অনুমোদন ও আপডেট করেছেন।'
                  : 'Your delivery address change was approved & updated by Admin.'}
              </span>
            </div>
          )}

          {addressChangeRequest?.status === 'REJECTED' && (
            <div className="mt-2 rounded-[10px] border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[11px] text-rose-800">
              <p className="font-bold">
                {language === 'bn'
                  ? 'পূর্বের ঠিকানা পরিবর্তনের অনুরোধ অনুমোদিত হয়নি।'
                  : 'Previous address change request was declined.'}
              </p>
              {addressChangeRequest.rejectionNote && (
                <p className="mt-0.5 text-[10.5px] leading-snug text-rose-700">
                  {addressChangeRequest.rejectionNote}
                </p>
              )}
            </div>
          )}
        </section>

        {/* 5. Bottom Two Action Buttons (Strict Status-Based Logic) */}
        <div className="grid grid-cols-2 gap-2 pt-2.5">
          {canCancelOrder ? (
            <button
              type="button"
              disabled={cancellingOrder}
              onClick={() => {
                setCancelError(null);
                setCancelModalOpen(true);
              }}
              className="flex h-[42px] items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#E11D48] bg-white px-2.5 text-[12px] font-extrabold text-[#E11D48] transition-colors active:bg-[#FFF1F2] disabled:opacity-60 min-[390px]:text-[12.5px]"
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
              className="flex h-[42px] items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#8B2CE2] bg-white px-2.5 text-[12px] font-extrabold text-[#7A18D6] transition-colors active:bg-[#FAF5FF] min-[390px]:text-[12.5px]"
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
            className="flex h-[42px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#EB1B80] to-[#7D18D4] px-2.5 text-[12px] font-extrabold text-white shadow-[0_4px_12px_rgba(125,24,212,0.24)] transition-opacity active:opacity-90 disabled:opacity-60 min-[390px]:text-[12.5px]"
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

      {/* Request Delivery Address Change Modal (Sends Request to Admin for Approval) */}
      {addrModalOpen && canRequestAddressChange && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-req-addr-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#18072E]/50 p-3 backdrop-blur-[2px] sm:items-center"
          onClick={() => {
            if (!submittingAddrReq) setAddrModalOpen(false);
          }}
        >
          <div
            className="max-h-[86dvh] w-full max-w-[380px] overflow-y-auto rounded-[20px] border border-[#EFE2FF] bg-white p-4 shadow-[0_20px_48px_-12px_rgba(24,7,46,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#6A11CB]">
                  <MapPinHouse className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="mobile-req-addr-title"
                    className="text-[14.5px] font-extrabold leading-tight text-[#230B44]"
                  >
                    {language === 'bn'
                      ? 'ঠিকানা পরিবর্তনের অনুরোধ'
                      : 'Request Address Change'}
                  </h3>
                  <p className="mt-0.5 text-[11px] font-medium text-[#6B5A82]">
                    {language === 'bn'
                      ? 'অ্যাডমিন অনুমোদন করলেই ঠিকানা পরিবর্তন হবে।'
                      : 'Admin approval is required before the address updates.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingAddrReq}
                onClick={() => setAddrModalOpen(false)}
                aria-label="Close"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F6F1FC] text-[#5B4874] active:bg-[#EBE0FA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmitAddressChangeRequest(e)}
              className="mt-3 space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {t('fullName')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={addrForm.fullName}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {t('phoneNumber')} *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    value={addrForm.phone}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, phone: e.target.value }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold tabular-nums text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                  {language === 'bn'
                    ? 'বাড়ি / ফ্ল্যাট / রাস্তার ঠিকানা'
                    : language === 'hi'
                      ? 'मकान / फ्लैट / सड़क का पता'
                      : 'House / Flat / Street Address'}{' '}
                  *
                </label>
                <input
                  type="text"
                  required
                  value={addrForm.addressLine1}
                  onChange={(e) =>
                    setAddrForm((p) => ({ ...p, addressLine1: e.target.value }))
                  }
                  className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold text-[#230B44] outline-none focus:border-[#7A18D6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {t('landmarkOptional')}
                  </label>
                  <input
                    type="text"
                    value={addrForm.addressLine2}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, addressLine2: e.target.value }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {t('pincode')} *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={addrForm.pincode}
                    onChange={(e) =>
                      setAddrForm((p) => ({
                        ...p,
                        pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                      }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-bold tabular-nums text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {language === 'bn' ? 'জেলা / শহর' : 'District / City'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={addrForm.city}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, city: e.target.value }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                    {t('state')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={addrForm.state}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, state: e.target.value }))
                    }
                    className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-semibold text-[#230B44] outline-none focus:border-[#7A18D6]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-0.5 block text-[10.5px] font-bold text-[#5E4D76]">
                  {language === 'bn' ? 'কারণ / নোট (ঐচ্ছিক)' : 'Note for Admin (Optional)'}
                </label>
                <input
                  type="text"
                  value={addrForm.reason}
                  onChange={(e) =>
                    setAddrForm((p) => ({ ...p, reason: e.target.value }))
                  }
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: ভুল পিন কোড বা নতুন বাসার ঠিকানা'
                      : 'e.g. Updated house number or delivery landmark'
                  }
                  className="h-9 w-full rounded-[10px] border border-[#E5D7F7] bg-[#FCF9FF] px-2.5 text-[12px] font-medium text-[#230B44] placeholder:text-[#9D8EB4] outline-none focus:border-[#7A18D6]"
                />
              </div>

              {addrReqError && (
                <div className="rounded-[10px] border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                  {addrReqError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1.5">
                <button
                  type="button"
                  disabled={submittingAddrReq}
                  onClick={() => setAddrModalOpen(false)}
                  className="flex h-10 items-center justify-center rounded-full border border-[#D8C5F2] bg-white text-[12px] font-extrabold text-[#4E3E66] active:bg-[#FAF5FF] disabled:opacity-50"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submittingAddrReq}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#EB1B80] to-[#7D18D4] px-3 text-[12px] font-extrabold text-white shadow-[0_4px_12px_rgba(125,24,212,0.25)] active:opacity-90 disabled:opacity-60"
                >
                  {submittingAddrReq ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {submittingAddrReq
                      ? language === 'bn'
                        ? 'পাঠানো হচ্ছে...'
                        : 'Sending...'
                      : language === 'bn'
                        ? 'অনুরোধ পাঠান'
                        : 'Send Request'}
                  </span>
                </button>
              </div>
            </form>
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
