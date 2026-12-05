import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  FileText,
  Headset,
  Info,
  Loader2,
  MapPin,
  Package,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  useCustomerOrders,
  useProductReviews,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import type { DemoOrder, OrderFulfillmentStatus, ProductReview, StoreSettings } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { DeliveryVanTracker } from '../order/DeliveryVanTracker';
import { OrderReceiptModal } from '../order/OrderReceiptModal';
import { EmptyOrdersView } from './EmptyOrdersView';
import { ProductReviewModal, type ReviewModalTarget } from './ProductReviewModal';
import { formatInr } from '../../utils/format';
import {
  getOrderBadgeClasses,
  getPaymentBadgeClasses,
  getStatusDisplayLabel,
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import {
  downloadOrderReceiptPdf,
  isOrderReceiptAvailable,
  resolveOrderReceipt,
} from '../../utils/orderReceiptPdf';
import { getDateLocale } from '../../i18n/bengaliAutoTranslate';
import type { LanguageCode, TranslationKey } from '../../i18n/translations';

type DisplayOrderStatus =
  | 'Order Placed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

interface TimelineStep {
  label: string;
  dateLabel: string;
  state: 'completed' | 'current' | 'pending';
  detail: string;
}

interface MobileOrderViewModel {
  rawOrder: DemoOrder;
  id: string;
  orderNumber: string;
  orderIdLabel: string;
  placedOn: string;
  deliveredOn?: string;
  primaryProductName: string;
  extraItemsCount: number;
  productImage?: string;
  totalQuantity: number;
  items: DemoOrder['items'];
  subtotalInr: number;
  discountInr: number;
  giftWrapChargeInr: number;
  shippingChargeInr: number;
  grandTotalInr: number;
  rawStatus: OrderFulfillmentStatus;
  displayStatus: DisplayOrderStatus;
  exactStatusLabel: string;
  canCancel: boolean;
  paymentMethod: string;
  paymentBadge: string;
  deliveryAddress: {
    name: string;
    line1: string;
    line2?: string;
    cityStatePin: string;
    phone: string;
  };
  timeline: TimelineStep[];
  cancellationNote?: string;
}

interface OrderLocalizationHelpers {
  language: LanguageCode;
  t: (key: TranslationKey) => string;
  translateOrderStatus: (status: string) => string;
  translatePaymentStatus: (status: string) => string;
  translatePaymentMethod: (method: string) => string;
  localizeEntity: (fallback: string, field: 'name' | 'shortDescription' | 'description') => string;
  translatePlace: (text: string) => string;
}

function formatShortDate(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
  });
}

function formatFullDate(iso: string, language: LanguageCode): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function mapFulfillmentToDisplayStatus(
  status: OrderFulfillmentStatus
): DisplayOrderStatus {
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

function buildOrderTimeline(
  order: DemoOrder,
  loc: OrderLocalizationHelpers
): TimelineStep[] {
  const placedEntry = order.statusHistory.find(
    (h) => h.status === 'New Order' || h.status === 'New' || h.status === 'Demo Placed'
  );
  const processingEntry =
    order.statusHistory.find((h) => h.status === 'Packed') ??
    order.statusHistory.find((h) => h.status === 'Processing') ??
    order.statusHistory.find((h) => h.status === 'Preparing') ??
    order.statusHistory.find((h) => h.status === 'Confirmed');
  const shippedEntry =
    order.statusHistory.find((h) => h.status === 'Out for Delivery') ??
    order.statusHistory.find((h) => h.status === 'In Transit') ??
    order.statusHistory.find((h) => h.status === 'Shipped');
  const deliveredEntry = order.statusHistory.find(
    (h) => h.status === 'Completed' || h.status === 'Delivered'
  );

  const placedDate = formatShortDate(placedEntry?.timestamp ?? order.createdAt, loc.language);
  const displayStatus = mapFulfillmentToDisplayStatus(order.fulfillmentStatus);
  const isBn = loc.language === 'bn';

  const stepIndex: Record<Exclude<DisplayOrderStatus, 'Cancelled'>, number> = {
    'Order Placed': 0,
    Processing: 1,
    Shipped: 2,
    Delivered: 3,
  };

  const currentIdx =
    displayStatus === 'Cancelled' ? 0 : stepIndex[displayStatus];

  return [
    {
      label: loc.t('stepOrderPlaced'),
      dateLabel: placedDate,
      state: currentIdx === 0 ? 'current' : 'completed',
      detail: isBn
        ? 'আপনার GiftKart অর্ডারটি সফলভাবে গৃহীত ও নিশ্চিত হয়েছে।'
        : 'Your GiftKart order has been received and confirmed.',
    },
    {
      label: loc.t('stepProcessing'),
      dateLabel: processingEntry
        ? formatShortDate(processingEntry.timestamp, loc.language)
        : currentIdx === 1
          ? loc.t('nowLabel')
          : '',
      state:
        currentIdx > 1 ? 'completed' : currentIdx === 1 ? 'current' : 'pending',
      detail:
        processingEntry?.note ||
        (isBn
          ? 'আমাদের গিফটিং স্টুডিও আপনার অর্ডারটি যত্ন সহকারে তৈরি ও মান যাচাই করছে।'
          : 'Our gifting studio is preparing and quality-checking your order.'),
    },
    {
      label: loc.t('stepShippedDispatch'),
      dateLabel: shippedEntry
        ? formatShortDate(shippedEntry.timestamp, loc.language)
        : currentIdx === 2
          ? loc.t('inTransitShort')
          : '',
      state:
        currentIdx > 2 ? 'completed' : currentIdx === 2 ? 'current' : 'pending',
      detail:
        shippedEntry?.note ||
        (isBn
          ? 'প্যাকেজটি পাঠানো হয়েছে এবং আপনার ডেলিভারি ঠিকানার পথে রয়েছে।'
          : 'Package dispatched and on the way to your delivery address.'),
    },
    {
      label: loc.t('stepDelivered'),
      dateLabel: deliveredEntry
        ? formatShortDate(deliveredEntry.timestamp, loc.language)
        : '',
      state: currentIdx >= 3 ? 'completed' : 'pending',
      detail:
        deliveredEntry?.note ||
        (isBn
          ? 'সুরক্ষিত প্যাকেজিং সহ আপনার ঠিকানায় নিরাপদে ডেলিভারি সম্পন্ন হয়েছে।'
          : 'Delivered safely to your doorstep with protective packaging.'),
    },
  ];
}

function toMobileOrderViewModel(
  order: DemoOrder,
  loc: OrderLocalizationHelpers
): MobileOrderViewModel {
  const displayStatus = mapFulfillmentToDisplayStatus(order.fulfillmentStatus);
  const canonicalStatus = normalizeOrderStatus(order.fulfillmentStatus);
  const canonicalPayment = normalizePaymentStatus(order);
  const firstItem = order.items[0];
  const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const deliveredEntry = order.statusHistory.find(
    (h) => h.status === 'Completed' || h.status === 'Delivered'
  );
  const cancelledEntry = order.statusHistory.find(
    (h) =>
      h.status === 'Cancelled' ||
      h.status === 'Delivery Failed' ||
      h.status === 'Returned'
  );
  const rawPaymentMethod = order.paymentMethod?.trim() || 'Cash on Delivery (COD)';
  const rawPrimaryName = firstItem?.productNameSnapshot ?? 'GiftKart Order';

  return {
    rawOrder: order,
    id: order.id,
    orderNumber: order.orderNumber,
    orderIdLabel: `${loc.t('orderShort')} #${order.orderNumber}`,
    placedOn: formatFullDate(order.createdAt, loc.language),
    deliveredOn: deliveredEntry
      ? formatFullDate(deliveredEntry.timestamp, loc.language)
      : undefined,
    primaryProductName: loc.localizeEntity(rawPrimaryName, 'name'),
    extraItemsCount: Math.max(0, order.items.length - 1),
    productImage: firstItem?.imageSnapshot,
    totalQuantity,
    items: order.items,
    subtotalInr: order.subtotalInr,
    discountInr: order.discountInr,
    giftWrapChargeInr: order.giftWrapChargeInr,
    shippingChargeInr: order.deliveryChargeInr,
    grandTotalInr: order.grandTotalInr,
    rawStatus: order.fulfillmentStatus,
    displayStatus,
    exactStatusLabel: loc.translateOrderStatus(getStatusDisplayLabel(canonicalStatus)),
    // Strictly cancellable ONLY before Processing begins
    canCancel: canonicalStatus === 'New Order',
    paymentMethod: loc.translatePaymentMethod(rawPaymentMethod),
    paymentBadge: loc.translatePaymentStatus(canonicalPayment),
    deliveryAddress: {
      name: order.customer.fullName,
      line1: order.customer.addressLine1,
      line2: order.customer.addressLine2,
      cityStatePin: `${loc.translatePlace(order.customer.city)}, ${loc.translatePlace(order.customer.state)} — ${order.customer.pincode}`,
      phone: order.customer.phone,
    },
    timeline: buildOrderTimeline(order, loc),
    cancellationNote: cancelledEntry?.note,
  };
}

function getCompactStatusBadgeMeta(
  status: DisplayOrderStatus,
  t: (key: TranslationKey) => string
): { label: string; className: string } {
  switch (status) {
    case 'Order Placed':
      return {
        label: t('stepOrderPlaced'),
        className: 'bg-[#F3E8FF] text-[#7A18D6]',
      };
    case 'Processing':
      return {
        label: t('stepProcessing'),
        className: 'bg-[#FFF2DF] text-[#EA6A12]',
      };
    case 'Shipped':
      return {
        label: t('statusShipped'),
        className: 'bg-[#E8FAEE] text-[#11993E]',
      };
    case 'Delivered':
      return {
        label: t('statusDelivered'),
        className: 'bg-[#E6F8EC] text-[#15803D]',
      };
    case 'Cancelled':
      return {
        label: t('statusCancelled'),
        className: 'bg-[#FFF0F6] text-[#C81E68]',
      };
  }
}

function CompactOrderStatusBadge({
  status,
  t,
}: {
  status: DisplayOrderStatus;
  t: (key: TranslationKey) => string;
}) {
  const { label, className } = getCompactStatusBadgeMeta(status, t);

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[10.5px] font-bold leading-none min-[390px]:px-2.5 min-[390px]:text-[11px] ${className}`}
    >
      {status === 'Shipped' ? (
        <Truck className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />
      ) : status === 'Delivered' ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />
      ) : status === 'Cancelled' ? (
        <XCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />
      ) : (
        <Package className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

function MobileOrderDetailsView({
  order,
  onBack,
  onOrderCancelled,
  allReviews,
  onOpenReview,
  storeSettings,
  onPreviewReceipt,
}: {
  order: MobileOrderViewModel;
  onBack: () => void;
  onOrderCancelled: () => void;
  allReviews: ProductReview[];
  onOpenReview: (item: DemoOrder['items'][number], orderObj: DemoOrder, existing?: ProductReview) => void;
  storeSettings: StoreSettings | null;
  onPreviewReceipt: (orderObj: DemoOrder) => void;
}) {
  const { pushToast } = useToast();
  const { t, localizeEntity } = useLanguage();
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const isDeliveredOrder = isOrderReceiptAvailable(order.rawOrder);
  const receiptInfo = isDeliveredOrder ? resolveOrderReceipt(order.rawOrder) : null;

  async function handleDownloadReceipt() {
    if (!isDeliveredOrder || downloadingReceipt) return;
    setDownloadingReceipt(true);
    try {
      await downloadOrderReceiptPdf(order.rawOrder, storeSettings);
      pushToast({
        title: t('officialOrderReceipt'),
        description: t('receiptDownloadedToast'),
        variant: 'success',
      });
    } catch {
      pushToast({
        title: t('officialOrderReceipt'),
        description: 'Could not generate PDF receipt. Please try again.',
        variant: 'error',
      });
    } finally {
      setDownloadingReceipt(false);
    }
  }

  async function handleConfirmCancel() {
    if (!order.canCancel || cancelling) return;
    setCancelling(true);
    try {
      await services.orders.cancelOrderByCustomer(
        order.id,
        'Cancelled by customer before processing.'
      );
      setConfirmCancelOpen(false);
      onOrderCancelled();
      pushToast({
        title: t('orderCancelled'),
        description: `${order.orderIdLabel} ${t('orderCancelledSuccess')}`,
        variant: 'info',
      });
    } catch (err) {
      pushToast({
        title: t('unableToCancelOrder'),
        description:
          err instanceof Error
            ? err.message
            : t('processingCancelBlocked'),
        variant: 'error',
      });
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="px-3.5 pb-8 pt-3">
      {/* Back Header */}
      <button
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-bold text-[#6A11CB] shadow-[0_2px_8px_rgba(106,17,203,0.08)] active:scale-[0.98]"
      >
        <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" />
        <span>{t('myOrders')}</span>
      </button>

      <div className="space-y-3">
        {/* Order Header & Items Card */}
        <div className="rounded-[22px] border border-[#EFE2FF] bg-white p-4 shadow-[0_6px_18px_rgba(106,17,203,0.07)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-[16px] font-extrabold text-[#2B0B4E]">
                {order.orderIdLabel}
              </h1>
              <p className="mt-0.5 text-[11.5px] font-medium text-[#6F5C88]">
                {t('orderDate')}: {order.placedOn}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold ${getOrderBadgeClasses(
                order.rawStatus
              )}`}
            >
              {order.exactStatusLabel}
            </span>
          </div>

          {/* Product Items List */}
          <div className="mt-3.5 divide-y divide-[#F2E8FF] border-t border-[#F2E8FF] pt-3">
            {order.items.map((item, idx) => {
              const existingRev = allReviews.find(
                (r) => r.orderId === order.id && r.productId === item.productId
              );
              const localizedItemName = localizeEntity(item.productNameSnapshot, 'name');
              return (
                <div
                  key={`${item.productSkuSnapshot}-${idx}`}
                  className="py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-[70px] w-[70px] shrink-0 overflow-hidden rounded-2xl border border-[#EFE2FF] bg-[#FAF6FF]">
                      <ProductImage
                        src={item.imageSnapshot}
                        alt={localizedItemName}
                        aspectClass="aspect-square"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-extrabold leading-snug text-[#2B0B4E]">
                        {localizedItemName}
                      </p>
                      <p className="mt-0.5 text-[12px] font-semibold text-[#6F5C88]">
                        {t('quantity')}: {item.quantity}
                      </p>
                      <p className="mt-0.5 text-[14.5px] font-extrabold tabular-nums text-[#6A11CB]">
                        {formatInr(item.lineTotalInr)}
                      </p>
                    </div>
                  </div>

                  {isDeliveredOrder && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[#FAF6FF] px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-[#5E4A77]">
                        {existingRev
                          ? `${existingRev.rating}/5 ★ · ${t('ratedLiveOnStore')}`
                          : t('deliveredShareReviewPrompt')}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenReview(item, order.rawOrder, existingRev)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold active:scale-95 ${
                          existingRev
                            ? 'border border-[#DEC7FF] bg-white text-[#6A11CB]'
                            : 'bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] text-white shadow-xs'
                        }`}
                      >
                        <Star
                          className={`h-3 w-3 ${
                            existingRev ? 'fill-amber-400 text-amber-400' : 'fill-white text-white'
                          }`}
                        />
                        <span>{existingRev ? t('editReview') : t('rateAndReview')}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Animated Live GiftKart Delivery Van Tracker */}
        <DeliveryVanTracker order={order.rawOrder} compact />

        {/* Official Order Receipt Card — STRICTLY visible only after Delivery Completed */}
        {isDeliveredOrder && receiptInfo && (
          <div className="rounded-[22px] border border-[#DEC7FF] bg-gradient-to-br from-[#FAF5FF] via-white to-[#FFF3F9] p-4 shadow-[0_6px_18px_rgba(106,17,203,0.08)]">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6A11CB] to-[#8E2DE2] text-white shadow-sm">
                <FileText className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-extrabold text-[#2B0B4E]">
                  {t('officialOrderReceipt')}
                </p>
                <p className="mt-0.5 text-[11px] font-bold text-[#6A11CB] break-all">
                  {t('receiptNumberLabel')}: {receiptInfo.receiptNumber}
                </p>
                <p className="mt-1 text-[11.5px] leading-snug text-[#5E4A77]">
                  {t('receiptReadyDesc')}
                </p>
              </div>
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onPreviewReceipt(order.rawOrder)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-[#DEC7FF] bg-white px-3 text-[12px] font-bold text-[#6A11CB] shadow-xs active:scale-[0.98]"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t('viewReceipt')}</span>
              </button>
              <button
                type="button"
                disabled={downloadingReceipt}
                onClick={() => void handleDownloadReceipt()}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#6A11CB] to-[#8E2DE2] px-3 text-[12px] font-bold text-white shadow-[0_6px_14px_rgba(106,17,203,0.25)] active:scale-[0.98] disabled:opacity-60"
              >
                {downloadingReceipt ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {downloadingReceipt ? t('downloadingReceipt') : t('downloadReceipt')}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Order Status / Tracking Timeline */}
        {order.displayStatus === 'Cancelled' ? (
          <div className="rounded-[22px] border border-[#FFD1E5] bg-[#FFF0F6] p-4 shadow-[0_6px_18px_rgba(255,77,141,0.08)]">
            <div className="flex items-start gap-2.5">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C81E68]" />
              <div>
                <h2 className="text-[14px] font-extrabold text-[#9D174D]">
                  {order.exactStatusLabel}
                </h2>
                <p className="mt-0.5 text-[12px] leading-snug text-[#C81E68]">
                  {order.cancellationNote ||
                    'Please check your order updates or contact GiftKart support.'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[22px] border border-[#EFE2FF] bg-white p-4 shadow-[0_6px_18px_rgba(106,17,203,0.06)]">
            <div className="mb-3 flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#6A11CB]" />
              <h2 className="text-[13.5px] font-extrabold text-[#2B0B4E]">
                {t('orderStatus')}
              </h2>
            </div>

            <ol className="space-y-3.5">
              {order.timeline.map((step, idx) => {
                const isLast = idx === order.timeline.length - 1;
                return (
                  <li key={step.label} className="relative flex gap-3">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[9px] top-5 h-[calc(100%+4px)] w-[2px] ${
                          step.state === 'completed'
                            ? 'bg-[#16A34A]'
                            : 'bg-[#E5DFF0]'
                        }`}
                      />
                    )}
                    <div className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white">
                      {step.state === 'completed' && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#16A34A] text-white">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                      {step.state === 'current' && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full border-[3.5px] border-[#6A11CB] bg-white ring-3 ring-[#EBD8FF]/80" />
                      )}
                      {step.state === 'pending' && (
                        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[#CFC6DE] bg-white" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[12.5px] font-bold ${
                            step.state === 'pending'
                              ? 'text-[#8B7AA0]'
                              : 'text-[#2B0B4E]'
                          }`}
                        >
                          {step.label}
                        </span>
                        {step.dateLabel && (
                          <span
                            className={`shrink-0 text-[11px] font-semibold ${
                              step.state === 'current'
                                ? 'text-[#6A11CB]'
                                : 'text-[#75628E]'
                            }`}
                          >
                            {step.dateLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-[#6F5C88]">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* Delivery Address Section */}
        <div className="rounded-[22px] border border-[#EFE2FF] bg-white p-4 shadow-[0_6px_18px_rgba(106,17,203,0.06)]">
          <div className="mb-2 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#FF4D8D]" />
            <h2 className="text-[13.5px] font-extrabold text-[#2B0B4E]">
              {t('deliveryAddress')}
            </h2>
          </div>
          <p className="text-[13px] font-bold text-[#2B0B4E]">
            {order.deliveryAddress.name}
          </p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-[#5E4A77]">
            {order.deliveryAddress.line1}
            {order.deliveryAddress.line2
              ? `, ${order.deliveryAddress.line2}`
              : ''}
          </p>
          <p className="text-[12px] font-semibold text-[#6A11CB]">
            {order.deliveryAddress.cityStatePin}
          </p>
          <p className="mt-1 text-[11.5px] font-medium text-[#6F5C88]">
            {t('phoneNumber')}: {order.deliveryAddress.phone}
          </p>
        </div>

        {/* Payment Method Section (Strictly reflects customer's chosen payment method) */}
        <div className="rounded-[22px] border border-[#EFE2FF] bg-white p-4 shadow-[0_6px_18px_rgba(106,17,203,0.06)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#6A11CB]" />
              <h2 className="text-[13.5px] font-extrabold text-[#2B0B4E]">
                {t('paymentMethod')}
              </h2>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${getPaymentBadgeClasses(
                normalizePaymentStatus(order.rawOrder)
              )}`}
            >
              {order.paymentBadge}
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] font-semibold text-[#5E4A77]">
            {order.paymentMethod}
          </p>
        </div>

        {/* Price Summary Section */}
        <div className="rounded-[22px] border border-[#EFE2FF] bg-white p-4 shadow-[0_6px_18px_rgba(106,17,203,0.06)]">
          <h2 className="mb-2.5 text-[13.5px] font-extrabold text-[#2B0B4E]">
            {t('priceDetails')}
          </h2>
          <div className="space-y-2 text-[12.5px]">
            <div className="flex items-center justify-between text-[#5E4A77]">
              <span>{t('subtotal')}</span>
              <span className="font-semibold tabular-nums text-[#2B0B4E]">
                {formatInr(order.subtotalInr)}
              </span>
            </div>
            {order.discountInr > 0 && (
              <div className="flex items-center justify-between text-[#15803D]">
                <span>{t('couponDiscount')}</span>
                <span className="font-semibold tabular-nums">
                  - {formatInr(order.discountInr)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-[#5E4A77]">
              <span>{t('deliveryCharge')}</span>
              <span className="font-semibold text-[#15803D]">
                {order.shippingChargeInr === 0
                  ? t('free')
                  : formatInr(order.shippingChargeInr)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-[#F0E4FF] pt-2.5 text-[14px] font-extrabold text-[#2B0B4E]">
              <span>{t('grandTotal')}</span>
              <span className="tabular-nums text-[#6A11CB]">
                {formatInr(order.grandTotalInr)}
              </span>
            </div>
          </div>
        </div>

        {/* Strict Before-Processing Cancellation Policy Notice (when Processing or Shipped) */}
        {(order.displayStatus === 'Processing' ||
          order.displayStatus === 'Shipped') && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#EFE2FF] bg-[#FAF6FF] px-3.5 py-3 text-[12px] text-[#5B4775]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
            <p className="leading-snug">
              {order.displayStatus === 'Processing'
                ? t('processingCancelBlocked')
                : t('shippedCancelBlocked')}
            </p>
          </div>
        )}

        {/* Inline Cancel Confirmation Box (ONLY available before Processing) */}
        {order.canCancel && confirmCancelOpen && (
          <div className="rounded-[20px] border border-[#FFD1E5] bg-[#FFF0F6] p-4 shadow-[0_6px_16px_rgba(255,77,141,0.1)]">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C81E68]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-extrabold text-[#9D174D]">
                  {t('cancelOrder')}?
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-[#C81E68]">
                  {t('canCancelBeforeProcessing')}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOpen(false)}
                    disabled={cancelling}
                    className="flex h-[40px] items-center justify-center rounded-full border border-[#E5D3FF] bg-white px-3 text-[12.5px] font-bold text-[#3B0764] active:scale-[0.98]"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmCancel()}
                    disabled={cancelling}
                    className="flex h-[40px] items-center justify-center rounded-full bg-[#C81E68] px-3 text-[12.5px] font-bold text-white shadow-xs active:scale-[0.98] disabled:opacity-60"
                  >
                    {cancelling ? '...' : t('cancelOrder')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div
          className={`grid gap-2.5 pt-1 ${
            order.canCancel ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {order.canCancel && (
            <button
              type="button"
              onClick={() => setConfirmCancelOpen(true)}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[#FFB8D4] bg-white px-3 text-[13px] font-bold text-[#C81E68] shadow-[0_3px_10px_rgba(255,77,141,0.1)] active:scale-[0.98]"
            >
              <XCircle className="h-4 w-4 shrink-0" />
              <span>{t('cancelOrder')}</span>
            </button>
          )}

          <Link
            to="/contact"
            className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[#E6D3FF] bg-white px-3 text-[13px] font-bold text-[#6A11CB] shadow-[0_3px_10px_rgba(106,17,203,0.08)] active:scale-[0.98]"
          >
            <Headset className="h-4 w-4 shrink-0" />
            <span>{t('contactSupport')}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}


export function MobileOrdersPage() {
  const { customerAccount } = useAuth();
  const { data: rawOrders, refresh: reloadOrders } = useCustomerOrders(
    customerAccount?.id,
    customerAccount?.email
  );
  const { data: allReviews, refresh: refreshReviews } = useProductReviews();
  const { data: storeSettings } = useStoreSettings();
  const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(null);
  const [receiptModalOrder, setReceiptModalOrder] = useState<DemoOrder | null>(null);

  function handleOpenReview(
    item: DemoOrder['items'][number],
    orderObj: DemoOrder,
    existing?: ProductReview
  ) {
    setReviewTarget({
      orderId: orderObj.id,
      orderNumber: orderObj.orderNumber,
      productId: item.productId,
      productName: item.productNameSnapshot,
      productImage: item.imageSnapshot,
      customerId: customerAccount?.id || orderObj.customerAccountId,
      customerEmail: customerAccount?.email || orderObj.customer.email,
      customerPhone: customerAccount?.phone || orderObj.customer.phone,
      authorName: customerAccount?.fullName || orderObj.customer.fullName,
      existingReview: existing,
    });
  }

  const { pushToast } = useToast();
  const {
    language,
    t,
    translateOrderStatus,
    translatePaymentStatus,
    translatePaymentMethod,
    localizeEntity,
    translatePlace,
  } = useLanguage();
  const [searchParams] = useSearchParams();

  const previewParam = searchParams.get('view');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const isEmptyPreview = previewParam === 'empty';

  const ordersSource = useMemo<MobileOrderViewModel[]>(() => {
    if (isEmptyPreview || !customerAccount) return [];
    const loc: OrderLocalizationHelpers = {
      language,
      t,
      translateOrderStatus,
      translatePaymentStatus,
      translatePaymentMethod,
      localizeEntity,
      translatePlace,
    };
    return rawOrders.map((order) => toMobileOrderViewModel(order, loc));
  }, [
    rawOrders,
    customerAccount,
    isEmptyPreview,
    language,
    t,
    translateOrderStatus,
    translatePaymentStatus,
    translatePaymentMethod,
    localizeEntity,
    translatePlace,
  ]);

  const selectedOrder = selectedOrderId
    ? ordersSource.find((o) => o.id === selectedOrderId) ?? null
    : null;

  const isEmptyOrdersView = !selectedOrder && ordersSource.length === 0;

  return (
    <div
      className={
        isEmptyOrdersView
          ? 'flex min-h-[calc(100dvh-132px)] w-full flex-col justify-center overflow-x-clip bg-white'
          : selectedOrder
            ? 'min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-[#FAF6FF] pb-20 pt-1.5'
            : 'min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-white pb-24 pt-2.5'
      }
    >
      {selectedOrder ? (
        /* ORDER DETAILS VIEW */
        <MobileOrderDetailsView
          order={selectedOrder}
          onBack={() => setSelectedOrderId(null)}
          onOrderCancelled={reloadOrders}
          allReviews={allReviews}
          onOpenReview={handleOpenReview}
          storeSettings={storeSettings}
          onPreviewReceipt={(orderObj) => setReceiptModalOrder(orderObj)}
        />
      ) : ordersSource.length === 0 ? (
        /* EMPTY ORDERS SCREEN (Shown for both logged-out visitors and customers with 0 orders) */
        <EmptyOrdersView />
      ) : (
        /* COMPACT MOBILE MY ORDERS LIST */
        <section
          aria-label="My Orders"
          className="w-full px-3.5 pt-0.5"
        >
          {/* 1. My Orders Header Banner (Dedicated Box Icon Container + Heading & Subtitle) */}
          <div className="flex items-center gap-3 rounded-[16px] bg-[#F4E9FE] px-3.5 py-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#E7D5FC] bg-white text-[#7A18D6] shadow-[0_2px_8px_rgba(106,17,203,0.08)]">
              <Package className="h-5 w-5 stroke-[2.1]" aria-hidden="true" />
            </div>
            <span
              aria-hidden="true"
              className="h-7 w-px shrink-0 bg-[#DFC9F9]"
            />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[19px] font-extrabold leading-tight tracking-[-0.015em] text-[#230B44] min-[390px]:text-[20px]">
                {t('myOrders')}
              </h1>
              <p className="mt-0.5 truncate text-[12px] font-medium leading-snug text-[#4E3E66]">
                {language === 'en'
                  ? 'Track and manage your orders'
                  : t('trackYourOrder')}
              </p>
            </div>
          </div>

          {/* 2. Flat Divider-Separated Order List (No Cards, No Filter Tabs, No Progress Tracker) */}
          <div className="mt-2 divide-y divide-[#E7DDF4] border-b border-[#E7DDF4]">
            {ordersSource.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => setSelectedOrderId(order.id)}
                aria-label={`View details for ${order.orderIdLabel}`}
                className="flex w-full items-center gap-2.5 py-3 text-left transition-colors active:bg-[#FAF5FF] min-[390px]:gap-3"
              >
                {/* Left: Uniform Compact Product Image */}
                <div className="h-[56px] w-[60px] shrink-0 overflow-hidden rounded-[10px] border border-[#EFE8F6] bg-[#F7F6FA] min-[390px]:h-[60px] min-[390px]:w-[66px]">
                  <ProductImage
                    src={order.productImage}
                    alt={order.primaryProductName}
                    aspectClass="h-full w-full"
                    eager
                  />
                </div>

                {/* Middle: Product Name, Quantity & Price */}
                <div className="min-w-0 flex-1">
                  <h2 className="line-clamp-2 break-words text-[13px] font-extrabold leading-[1.28] text-[#230B44] min-[390px]:text-[13.5px]">
                    {order.primaryProductName}
                    {order.extraItemsCount > 0
                      ? ` +${order.extraItemsCount}`
                      : ''}
                  </h2>
                  <div className="mt-1 flex items-center gap-1.5 text-[12px] leading-none min-[390px]:text-[12.5px]">
                    <span className="font-medium text-[#5F5473]">
                      {t('qtyShort')}:{' '}
                      <span className="font-extrabold text-[#230B44]">
                        {order.totalQuantity}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-3 w-px shrink-0 bg-[#D8CCE8]"
                    />
                    <span className="font-extrabold tabular-nums text-[#230B44]">
                      {formatInr(order.grandTotalInr)}
                    </span>
                  </div>
                </div>

                {/* Right: Status Badge & Arrow Icon */}
                <div className="flex shrink-0 items-center gap-1 min-[390px]:gap-1.5">
                  <CompactOrderStatusBadge status={order.displayStatus} t={t} />
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-[#7A18D6] stroke-[2.4]"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <ProductReviewModal
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSubmitted={() => {
          refreshReviews();
        }}
      />

      <OrderReceiptModal
        order={receiptModalOrder}
        storeSettings={storeSettings}
        onClose={() => setReceiptModalOrder(null)}
        onDownloadComplete={() => {
          pushToast({
            title: t('officialOrderReceipt'),
            description: t('receiptDownloadedToast'),
            variant: 'success',
          });
        }}
      />
    </div>
  );
}
