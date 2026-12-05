import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Headset,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Truck,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import type { DemoOrder, OrderFulfillmentStatus, StoreSettings } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { formatInr } from '../../utils/format';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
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
  timestampLabel: string;
  state: 'completed' | 'current' | 'pending';
}

interface MobileOrderDetailsViewProps {
  order: DemoOrder;
  storeSettings: StoreSettings | null;
  onBack: () => void;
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

function formatStepDateTime(iso: string | undefined, language: LanguageCode): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const formatted = new Intl.DateTimeFormat(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return language === 'en'
    ? formatted.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())
    : formatted;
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
): { label: string; pillClass: string; iconColor: string; activeColor: string; activeRing: string } {
  switch (stage) {
    case 'Order Placed':
      return {
        label: t('stepOrderPlaced'),
        pillClass: 'bg-[#F3E8FF] text-[#7A18D6]',
        iconColor: 'text-[#7A18D6]',
        activeColor: 'text-[#7A18D6]',
        activeRing: 'border-[#7A18D6]',
      };
    case 'Processing':
      return {
        label: t('stepProcessing'),
        pillClass: 'bg-[#FDE6B8]/85 text-[#C85A08]',
        iconColor: 'text-[#EA6A12]',
        activeColor: 'text-[#D96B08]',
        activeRing: 'border-[#EA7A0C]',
      };
    case 'Shipped':
      return {
        label: t('statusShipped'),
        pillClass: 'bg-[#E6F8EC] text-[#11993E]',
        iconColor: 'text-[#11993E]',
        activeColor: 'text-[#11993E]',
        activeRing: 'border-[#16A34A]',
      };
    case 'Delivered':
      return {
        label: t('statusDelivered'),
        pillClass: 'bg-[#DCFCE7] text-[#15803D]',
        iconColor: 'text-[#15803D]',
        activeColor: 'text-[#15803D]',
        activeRing: 'border-[#16A34A]',
      };
    case 'Cancelled':
      return {
        label: t('statusCancelled'),
        pillClass: 'bg-[#FFE4EE] text-[#C81E68]',
        iconColor: 'text-[#C81E68]',
        activeColor: 'text-[#C81E68]',
        activeRing: 'border-[#C81E68]',
      };
  }
}

export function MobileOrderDetailsView({
  order,
  storeSettings,
  onBack,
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
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [addressEditOpen, setAddressEditOpen] = useState(false);

  const stage = mapCanonicalToStage(order.fulfillmentStatus);
  const statusMeta = getStatusPillMeta(stage, t);
  const canEditAddress = stage === 'Order Placed' || stage === 'Processing';
  const paymentStatus = normalizePaymentStatus(order);
  const isPaid =
    paymentStatus === 'Paid' || paymentStatus === 'Payment Collected';
  const rawPaymentMethod =
    order.paymentMethod?.trim() || 'Cash on Delivery (COD)';
  const localizedPaymentMethod = translatePaymentMethod(rawPaymentMethod);

  // Resolve real timestamps from order.statusHistory / order metadata
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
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
  const deliveredIso = resolveOrderDeliveredAt(order);
  const cancelledEntry = history.find(
    (h) =>
      h.status === 'Cancelled' ||
      h.status === 'Delivery Failed' ||
      h.status === 'Returned'
  );

  const yetToBeUpdatedLabel =
    language === 'bn'
      ? 'এখনো আপডেট হয়নি'
      : language === 'hi'
        ? 'अभी अपडेट नहीं हुआ'
        : 'Yet to be updated';

  const stageRank: Record<Exclude<TimelineStage, 'Cancelled'>, number> = {
    'Order Placed': 0,
    Processing: 1,
    Shipped: 2,
    Delivered: 3,
  };

  const activeIdx = stage === 'Cancelled' ? 0 : stageRank[stage];

  const timelineSteps: TimelineEntry[] = [
    {
      key: 'Order Placed',
      label: t('stepOrderPlaced'),
      timestampLabel:
        formatStepDateTime(placedEntry?.timestamp ?? order.createdAt, language) ||
        yetToBeUpdatedLabel,
      state: activeIdx === 0 ? 'current' : 'completed',
    },
    {
      key: 'Processing',
      label: t('stepProcessing'),
      timestampLabel:
        formatStepDateTime(
          processingEntry?.timestamp ??
            order.shippingDetails?.packingCompletedAt ??
            (activeIdx === 1 ? order.updatedAt : undefined),
          language
        ) || yetToBeUpdatedLabel,
      state:
        activeIdx > 1 ? 'completed' : activeIdx === 1 ? 'current' : 'pending',
    },
    {
      key: 'Shipped',
      label: t('statusShipped'),
      timestampLabel:
        formatStepDateTime(
          shippedEntry?.timestamp ??
            order.shippingDetails?.shippedDate ??
            order.shippingDetails?.outForDeliveryDate ??
            (activeIdx === 2 ? order.updatedAt : undefined),
          language
        ) || yetToBeUpdatedLabel,
      state:
        activeIdx > 2 ? 'completed' : activeIdx === 2 ? 'current' : 'pending',
    },
    {
      key: 'Delivered',
      label: t('statusDelivered'),
      timestampLabel:
        formatStepDateTime(deliveredIso, language) || yetToBeUpdatedLabel,
      state: activeIdx >= 3 ? 'completed' : 'pending',
    },
  ];

  // Clean, deduplicated full delivery address
  const addressParts = [
    order.customer.addressLine1,
    order.customer.addressLine2,
    translatePlace(order.customer.city),
    order.customer.state ? translatePlace(order.customer.state) : '',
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

  const fullDeliveryAddress = order.customer.pincode
    ? `${uniqueAddressParts.join(', ')} – ${order.customer.pincode}`
    : uniqueAddressParts.join(', ');

  const formattedMobile = formatIndianMobileDisplay(order.customer.phone);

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
      await downloadOrderReceiptPdf(order, storeSettings);
      pushToast({
        title:
          language === 'bn'
            ? 'ইনভয়েস ডাউনলোড হয়েছে'
            : language === 'hi'
              ? 'इनवॉइस डाउनलोड हो गया'
              : 'Invoice Downloaded',
        description: `${order.orderNumber} PDF saved.`,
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

  return (
    <div className="min-h-[calc(100dvh-118px)] w-full overflow-x-clip bg-[#F7F2FC] px-3 pb-24 pt-2.5 sm:px-4">
      <div className="mx-auto w-full max-w-[460px] space-y-2.5">
        {/* Compact Back Row */}
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-bold text-[#6A11CB] shadow-[0_1px_4px_rgba(43,11,78,0.06)] active:scale-[0.98]"
        >
          <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />
          <span>{t('myOrders')}</span>
        </button>

        {/* Order Details Header Banner */}
        <div className="flex items-center gap-3 rounded-[16px] bg-gradient-to-r from-[#EFE2FE] via-[#F5EAFF] to-[#FDECF8] px-3.5 py-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#7A18D6] text-white shadow-[0_4px_12px_rgba(122,24,214,0.28)]">
            <Package className="h-5 w-5 stroke-[2.1]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[18.5px] font-extrabold leading-tight tracking-[-0.015em] text-[#230B44]">
              {language === 'bn'
                ? 'অর্ডারের বিবরণ'
                : language === 'hi'
                  ? 'ऑर्डर विवरण'
                  : 'Order Details'}
            </h1>
            <p className="mt-0.5 text-[11.5px] font-medium leading-snug text-[#4F3E68]">
              {language === 'bn'
                ? 'অর্ডারের তথ্য, স্ট্যাটাস ও ডেলিভারির বিবরণ দেখুন'
                : language === 'hi'
                  ? 'ऑर्डर की जानकारी, स्थिति और डिलीवरी विवरण देखें'
                  : 'View your order information, status and delivery details'}
            </p>
          </div>
        </div>

        {/* 1. Product Details Card */}
        <section
          aria-label="Product Details"
          className="rounded-[14px] border border-[#EAE0F6] bg-white px-3 py-2.5 shadow-[0_2px_8px_rgba(43,11,78,0.04)]"
        >
          <ul className="divide-y divide-[#F2EAF9]">
            {order.items.map((item, idx) => {
              const localizedName = localizeEntity(
                item.productNameSnapshot,
                'name'
              );
              return (
                <li
                  key={`${item.productSkuSnapshot}-${idx}`}
                  className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <div className="h-[62px] w-[68px] shrink-0 overflow-hidden rounded-[10px] border border-[#EFE8F6] bg-[#F7F6FA]">
                    <ProductImage
                      src={item.imageSnapshot}
                      alt={localizedName}
                      aspectClass="h-full w-full"
                      eager
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words text-[13.5px] font-extrabold leading-snug text-[#230B44]">
                      {localizedName}
                    </h2>
                    <p className="mt-0.5 text-[12px] font-medium text-[#5E5273]">
                      {t('qtyShort')}:{' '}
                      <span className="font-bold text-[#230B44]">
                        {item.quantity}
                      </span>
                    </p>
                    <p className="mt-1 text-[15.5px] font-extrabold leading-none tabular-nums text-[#7A18D6]">
                      {formatInr(item.lineTotalInr)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 2. Order Status & Vertical Timeline Card */}
        <section
          aria-label="Order Status"
          className="rounded-[14px] border border-[#EAE0F6] bg-white px-3.5 py-3 shadow-[0_2px_8px_rgba(43,11,78,0.04)]"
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
            <h2 className="text-[13.5px] font-extrabold text-[#230B44]">
              {t('orderStatus')}:
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold leading-tight ${statusMeta.pillClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {stage === 'Cancelled' ? (
            <div className="mt-2.5 rounded-[10px] border border-[#FFD1E5] bg-[#FFF2F7] px-3 py-2 text-[12px] text-[#9D174D]">
              <p className="font-bold">
                {cancelledEntry?.timestamp
                  ? formatStepDateTime(cancelledEntry.timestamp, language)
                  : formatStepDateTime(order.updatedAt || order.createdAt, language)}
              </p>
              {cancelledEntry?.note && (
                <p className="mt-0.5 text-[11.5px] leading-snug text-[#B81D5E]">
                  {cancelledEntry.note}
                </p>
              )}
            </div>
          ) : (
            <ol className="mt-3 pl-0.5">
              {timelineSteps.map((step, idx) => {
                const isLast = idx === timelineSteps.length - 1;
                const nextStep = timelineSteps[idx + 1];

                let connectorClass = 'bg-[#D6D0E2]';
                if (
                  step.state === 'completed' &&
                  nextStep?.state === 'completed'
                ) {
                  connectorClass = 'bg-[#E91E79]';
                } else if (
                  step.state === 'completed' &&
                  nextStep?.state === 'current'
                ) {
                  connectorClass =
                    stage === 'Processing'
                      ? 'bg-[#EA7A0C]'
                      : stage === 'Shipped'
                        ? 'bg-[#16A34A]'
                        : 'bg-[#E91E79]';
                }

                const currentDotBg =
                  stage === 'Processing'
                    ? 'bg-[#EA7A0C]'
                    : stage === 'Shipped' || stage === 'Delivered'
                      ? 'bg-[#16A34A]'
                      : 'bg-[#7A18D6]';

                return (
                  <li
                    key={step.key}
                    className={`relative flex items-start gap-3 ${
                      isLast ? '' : 'pb-3'
                    }`}
                  >
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[10px] top-[22px] bottom-0 w-[2.5px] ${connectorClass}`}
                      />
                    )}

                    <div className="relative z-10 mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-white">
                      {step.state === 'completed' && (
                        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#E91E79] text-white">
                          <Check
                            className="h-3 w-3 stroke-[3.2]"
                            aria-hidden="true"
                          />
                        </span>
                      )}
                      {step.state === 'current' && (
                        <span
                          className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-[3px] bg-white ${statusMeta.activeRing}`}
                        >
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${currentDotBg}`}
                          />
                        </span>
                      )}
                      {step.state === 'pending' && (
                        <span className="flex h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-[#BEB7CB] bg-white" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13px] leading-tight ${
                          step.state === 'current'
                            ? `font-extrabold ${statusMeta.activeColor}`
                            : step.state === 'completed'
                              ? 'font-extrabold text-[#230B44]'
                              : 'font-bold text-[#2D2142]'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="mt-0.5 text-[11.5px] font-medium leading-tight text-[#665B7A]">
                        {step.timestampLabel}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* 3. Order Information Card (Strictly 4 Rows: Order ID, Date & Time, Payment, Total Amount) */}
        <section
          aria-label="Order Information"
          className="rounded-[14px] border border-[#EAE0F6] bg-white px-3.5 py-3 shadow-[0_2px_8px_rgba(43,11,78,0.04)]"
        >
          <div className="mb-2 flex items-center gap-2">
            <ClipboardList
              className="h-[17px] w-[17px] shrink-0 text-[#7A18D6] stroke-[2]"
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
            <div className="flex items-center justify-between gap-2 py-2 first:pt-0.5">
              <dt className="shrink-0 font-medium text-[#5F5473]">
                {language === 'bn' ? 'অর্ডার আইডি' : 'Order ID'}
              </dt>
              <dd className="min-w-0 truncate text-right font-bold tabular-nums text-[#230B44]">
                {order.orderNumber}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="shrink-0 font-medium text-[#5F5473]">
                {t('orderDateTime')}
              </dt>
              <dd className="min-w-0 text-right font-semibold tabular-nums text-[#230B44]">
                {formatOrderInfoDateTime(order.createdAt, language)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="shrink-0 font-medium text-[#5F5473]">
                {t('paymentMethod')}
              </dt>
              <dd className="min-w-0 text-right">
                <span
                  className={`inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-snug ${
                    isPaid
                      ? 'bg-[#E6F8EC] text-[#11993E]'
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
              <dd className="text-right text-[15.5px] font-extrabold leading-none tabular-nums text-[#7A18D6]">
                {formatInr(order.grandTotalInr)}
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Delivery Details Card */}
        <section
          aria-label="Delivery Details"
          className="rounded-[14px] border border-[#EAE0F6] bg-white px-3.5 py-3 shadow-[0_2px_8px_rgba(43,11,78,0.04)]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin
                className="h-[17px] w-[17px] shrink-0 text-[#7A18D6] stroke-[2.1]"
                aria-hidden="true"
              />
              <h2 className="text-[13.5px] font-extrabold text-[#230B44]">
                {language === 'bn'
                  ? 'ডেলিভারির বিবরণ'
                  : language === 'hi'
                    ? 'डिलीवरी विवरण'
                    : 'Delivery Details'}
              </h2>
            </div>

            {canEditAddress && (
              <button
                type="button"
                onClick={() => setAddressEditOpen((prev) => !prev)}
                aria-label="Edit delivery address"
                aria-expanded={addressEditOpen}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#E4D7F5] bg-[#FAF6FF] text-[#7A18D6] transition-colors active:bg-[#EFE2FE]"
              >
                <Pencil className="h-3.5 w-3.5 stroke-[2.2]" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-2 space-y-0.5 text-[12px]">
            <p className="text-[13px] font-extrabold leading-snug text-[#230B44]">
              {order.customer.fullName}
            </p>
            <p className="break-words font-medium leading-snug text-[#46385C]">
              {fullDeliveryAddress}
            </p>
            {formattedMobile && (
              <p className="pt-0.5 font-semibold text-[#230B44]">
                {language === 'bn' ? 'মোবাইল' : 'Mobile'}: {formattedMobile}
              </p>
            )}
          </div>

          {canEditAddress && addressEditOpen && (
            <div className="mt-2.5 rounded-[10px] border border-[#EADCF8] bg-[#FAF6FF] p-2.5 text-[11.5px] text-[#4E3E66]">
              <p className="leading-snug">
                {language === 'bn'
                  ? 'ডেলিভারির ঠিকানা পরিবর্তন করতে সাপোর্টে যোগাযোগ করুন অথবা আপনার সেভ করা ঠিকানা আপডেট করুন।'
                  : 'Update your saved addresses or contact support before dispatch to change this order’s delivery address.'}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Link
                  to="/addresses"
                  className="inline-flex h-7 items-center justify-center rounded-full border border-[#DEC7FF] bg-white px-2.5 text-[11px] font-bold text-[#6A11CB] active:bg-[#F4E9FE]"
                >
                  {language === 'bn' ? 'ঠিকানা পরিবর্তন' : 'Saved Addresses'}
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex h-7 items-center justify-center rounded-full bg-[#7A18D6] px-2.5 text-[11px] font-bold text-white active:opacity-90"
                >
                  {language === 'bn' ? 'সাপোর্টে বলুন' : 'Request Change'}
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* 5. Bottom Two Action Buttons: Need Help? & Download Invoice */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Link
            to="/contact"
            className="flex h-[44px] items-center justify-center gap-1.5 rounded-full border-[1.5px] border-[#8B2CE2] bg-white px-2.5 text-[12.5px] font-extrabold text-[#7A18D6] transition-colors active:bg-[#FAF5FF] min-[390px]:text-[13px]"
          >
            <Headset className="h-4 w-4 shrink-0 stroke-[2.1]" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {language === 'bn'
                ? 'সাহায্য প্রয়োজন?'
                : language === 'hi'
                  ? 'मदद चाहिए?'
                  : 'Need Help?'}
            </span>
          </Link>

          <button
            type="button"
            disabled={downloadingInvoice}
            onClick={() => void handleDownloadInvoice()}
            className="flex h-[44px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#EB1B80] to-[#7D18D4] px-2.5 text-[12.5px] font-extrabold text-white shadow-[0_4px_12px_rgba(125,24,212,0.25)] transition-opacity active:opacity-90 disabled:opacity-60 min-[390px]:text-[13px]"
          >
            {downloadingInvoice ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 shrink-0 stroke-[2.2]" aria-hidden="true" />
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
    </div>
  );
}
