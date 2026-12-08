import { Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Clock,
  Download,
  Eye,
  FileText,
  Gift,
  Home,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Package,
  PencilLine,
  Phone,
  Plus,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { services } from '../../services/registry';
import {
  useOrderByNumber,
  useOrderReviews,
  useSavedAddresses,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { STUDIO_MEDIA } from '../../config/appConfig';
import type { DemoOrder, SavedAddress } from '../../types';
import { formatDateTime, formatInr } from '../../utils/format';
import { calculateOrderPricing } from '../../utils/pricing';
import {
  validateEmail,
  validateIndianPhone,
  validateIndianPincode,
  validateRequired,
} from '../../utils/validation';
import {
  INDIAN_STATES,
  canCustomerCancelOrder,
  formatFullAddress,
  getCustomerOrderStatusLabel,
  getOrderStatusBadgeClasses,
  getOrderTimelineStepIndex,
  normalizeAddressType,
  type AddressTypeOption,
} from '../../utils/storefrontHelpers';
import { usePincodeSuggestions } from '../../hooks/usePincodeSuggestions';
import { PincodeSuggestionsBox } from '../../components/storefront/PincodeSuggestionsBox';
import type { PincodeSuggestion } from '../../utils/locationHelpers';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ProductImage } from '../../components/ui/ProductImage';
import { DeliveryVanTracker } from '../../components/order/DeliveryVanTracker';
import { OrderReceiptModal } from '../../components/order/OrderReceiptModal';
import {
  ProductReviewModal,
  type ReviewModalTarget,
} from '../../components/storefront/ProductReviewModal';
import {
  getOrderBadgeClasses,
  getPaymentBadgeClasses,
  getStatusDisplayLabel,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import {
  downloadOrderReceiptPdf,
  isOrderReceiptAvailable,
  resolveOrderReceipt,
} from '../../utils/orderReceiptPdf';
import { OrderBarcode } from '../../components/order/OrderBarcode';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const LazyMobileOrderDetailsView = lazyWithRetry(() =>
  import('../../components/storefront/MobileOrderDetailsView').then((m) => ({
    default: m.MobileOrderDetailsView,
  }))
);
const LazyMobileSavedAddressesPage = lazyWithRetry(() =>
  import('../../components/storefront/MobileSavedAddressesPage').then((m) => ({
    default: m.MobileSavedAddressesPage,
  }))
);

function CustomerExtraViewportFallback() {
  return (
    <div className="flex min-h-[50vh] w-full items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
    </div>
  );
}

/* ============================================================================
 * #14 ORDER DETAILS PAGE (/order/:orderNumber)
 * ========================================================================== */
export function OrderDetailsPage() {
  const isDesktop = useIsDesktop();
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { customerAccount } = useAuth();

  const reviewOrderIdParam = searchParams.get('orderId')?.trim() || null;
  const reviewProductIdParam = searchParams.get('productId')?.trim() || null;
  const focusReviewParam = searchParams.get('review') === '1';
  const rawRatingParam = Number(searchParams.get('rating'));
  const initialReviewRatingParam =
    Number.isInteger(rawRatingParam) && rawRatingParam >= 1 && rawRatingParam <= 5
      ? rawRatingParam
      : null;
  const {
    language,
    t,
    localizeEntity,
    translateOrderStatus,
    translatePaymentStatus,
    translatePaymentMethod,
    translateVariant,
    translatePlace,
    formatDate,
  } = useLanguage();
  const {
    data: order,
    isLoading: loading,
    setCachedOrder,
  } = useOrderByNumber(orderNumber);
  const isDeliveredOrder = Boolean(
    order && getCustomerOrderStatusLabel(order.fulfillmentStatus) === 'Delivered'
  );
  const { data: allReviews, refresh: refreshReviews } = useOrderReviews(
    order?.id,
    isDeliveredOrder
  );
  const { data: storeSettings } = useStoreSettings();
  const { pushToast } = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<ReviewModalTarget | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);

  async function handleCancelOrder() {
    if (!order || !canCustomerCancelOrder(order.fulfillmentStatus) || cancelling) {
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await services.orders.cancelOrderByCustomer(order.id);
      setCachedOrder(updated);
      setConfirmCancel(false);
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : 'Order cannot be cancelled once processing has started.'
      );
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-[#F4EBFF]" />
        <div className="h-64 animate-pulse rounded-2xl bg-[#FAF6FF]" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <EmptyState
          title={t('noOrdersYet')}
          description={t('noOrdersDesc')}
          icon={<Package className="h-5 w-5" />}
          action={
            <Link to="/my-orders">
              <Button size="sm">{t('myOrders')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const displayStatus = getCustomerOrderStatusLabel(order.fulfillmentStatus);
  const exactStatusLabel = getStatusDisplayLabel(order.fulfillmentStatus);
  const statusBadgeClass = getOrderBadgeClasses(order.fulfillmentStatus);
  const paymentStatus = normalizePaymentStatus(order);
  const cancellable = canCustomerCancelOrder(order.fulfillmentStatus);
  const receiptAvailable = isOrderReceiptAvailable(order);
  const receiptInfo = receiptAvailable ? resolveOrderReceipt(order) : null;

  async function handleDownloadReceiptPdf() {
    if (!order || !receiptAvailable || downloadingReceipt) return;
    setDownloadingReceipt(true);
    try {
      await downloadOrderReceiptPdf(order, storeSettings);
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

  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<CustomerExtraViewportFallback />}>
          <LazyMobileOrderDetailsView
            order={order}
            storeSettings={storeSettings}
            onBack={() => navigate('/my-orders')}
            onOrderUpdated={(updated) => setCachedOrder(updated)}
            focusReviewOrderId={reviewOrderIdParam}
            focusReviewProductId={reviewProductIdParam}
            focusReviewActive={focusReviewParam}
            initialReviewRating={initialReviewRatingParam}
          />
        </Suspense>
      </div>
    );
  }

  const orderPricing = calculateOrderPricing(order);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#7A6894]">
        <Link to="/" className="transition-colors hover:text-[#6A11CB]">{t('home')}</Link>
        <span>/</span>
        <Link to="/my-orders" className="transition-colors hover:text-[#6A11CB]">{t('myOrders')}</Link>
        <span>/</span>
        <span className="break-all font-bold text-[#1E1035]">{order.orderNumber}</span>
      </nav>

      {/* Full-Width Order Summary Header */}
      <div className="rounded-2xl border border-[#EAE0F6] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A6894]">
              {language === 'bn' ? 'অর্ডার বিবরণ' : 'Order Summary'}
            </p>
            <h1 className="mt-1 break-all font-mono text-2xl font-extrabold text-[#181028] xl:text-3xl">
              {order.orderNumber}
            </h1>
            <div className="mt-2.5">
              <OrderBarcode orderNumber={order.orderNumber} align="left" />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#594A6B]">
              {t('placedOnLabel')}{' '}
              {language === 'bn'
                ? formatDate(order.createdAt, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : formatDateTime(order.createdAt)}{' '}
              · {t('paymentMethod')}:{' '}
              <strong className="text-[#6A11CB]">
                {translatePaymentMethod(
                  order.paymentMethod || 'Cash on Delivery (COD)'
                )}
              </strong>
            </p>
          </div>
          <div className="text-right">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${getPaymentBadgeClasses(
                  paymentStatus
                )}`}
              >
                {language === 'bn' ? 'পেমেন্ট' : 'Payment'}:{' '}
                {translatePaymentStatus(paymentStatus)}
              </span>
              <span
                className={`inline-flex rounded-full border px-3.5 py-1 text-xs font-bold ${statusBadgeClass}`}
              >
                {translateOrderStatus(exactStatusLabel)}
              </span>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-extrabold tabular-nums text-[#181028]">
              {formatInr(orderPricing.grandTotalInr)}
            </p>
          </div>
        </div>
      </div>

      {/* Main 2-Column Desktop Order Workspace */}
      <div className="grid grid-cols-12 items-start gap-7">
        {/* Left Column (8 cols): Live Delivery Tracker + Ordered Items + Activity Log */}
        <div className="col-span-8 space-y-6">
          {/* Live Animated GiftKart Delivery Van Tracker */}
          <DeliveryVanTracker order={order} />

          {/* Ordered Items */}
          <div className="space-y-4 rounded-2xl border border-[#EAE0F6] bg-white p-6">
            <h2 className="text-base font-extrabold text-[#181028]">
              {t('orderItems')} ({orderPricing.itemCount})
            </h2>
            <div className="divide-y divide-[#F2E9FC]">
              {orderPricing.items.map((entry, idx) => {
                const { item } = entry;
                return (
                  <div
                    key={`${item.productSkuSnapshot}-${idx}`}
                    className="flex gap-4 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#EFE5FA] bg-white p-1">
                      <ProductImage
                        src={item.imageSnapshot}
                        alt={item.productNameSnapshot}
                        aspectClass="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#181028]">
                            {localizeEntity(item.productNameSnapshot, 'name')}
                          </p>
                          <p className="mt-0.5 font-mono text-[11.5px] text-[#7B6496]">
                            {t('sku')}: {item.productSkuSnapshot} ·{' '}
                            {entry.hasDiscount && (
                              <span className="mr-1 text-[#9A8BB0] line-through">
                                {formatInr(entry.originalUnitPriceInr)}
                              </span>
                            )}
                            {formatInr(entry.sellingUnitPriceInr)} × {item.quantity}
                          </p>
                          {entry.hasDiscount && (
                            <p className="mt-0.5 text-[11.5px] font-bold text-emerald-700">
                              Discount: {entry.discountPercent}% · You Save: {formatInr(entry.lineDiscountInr)}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          {entry.hasDiscount && (
                            <p className="font-mono text-xs tabular-nums text-[#8E8899] line-through">
                              {formatInr(entry.lineOriginalTotalInr)}
                            </p>
                          )}
                          <span className="font-mono text-sm font-extrabold tabular-nums text-[#6A11CB]">
                            {formatInr(entry.lineSellingTotalInr)}
                          </span>
                        </div>
                      </div>
                      {Object.keys(item.selectedVariants).length > 0 && (
                        <p className="mt-1 text-xs text-[#594A6B]">
                          {Object.entries(item.selectedVariants)
                            .map(([k, v]) => `${translateVariant(k)}: ${translateVariant(v)}`)
                            .join(' · ')}
                        </p>
                      )}
                      {item.personalizationDetails && (
                        <p className="mt-1 text-xs font-semibold text-[#6A11CB]">
                          {t('personalizationDetails')}: {item.personalizationDetails}
                        </p>
                      )}
                      {item.customPhotoFileName && (
                        <p className="mt-0.5 text-xs font-medium text-[#FF4D8D]">
                          {t('photoUploaded')}: {item.customPhotoFileName}
                        </p>
                      )}
                      {displayStatus === 'Delivered' && (() => {
                        const existingRev = allReviews.find(
                          (r) => r.orderId === order.id && r.productId === item.productId
                        );
                        return (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EFE5FA] bg-[#FAF6FF] px-3.5 py-2.5">
                            <span className="text-xs font-semibold text-[#594A6B]">
                              {existingRev
                                ? language === 'bn'
                                  ? `আপনার রেটিং ${existingRev.rating}/5 ★ — ${t('ratedLiveOnStore')}`
                                  : `You rated ${existingRev.rating}/5 ★ — Live on product page`
                                : t('reviewDeliveredPrompt')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewTarget({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  productId: item.productId,
                                  productName: item.productNameSnapshot,
                                  productImage: item.imageSnapshot,
                                  customerId: customerAccount?.id || order.customerAccountId,
                                  customerEmail: customerAccount?.email || order.customer.email,
                                  customerPhone: customerAccount?.phone || order.customer.phone,
                                  authorName: customerAccount?.fullName || order.customer.fullName,
                                  existingReview: existingRev,
                                })
                              }
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-transform active:scale-95 ${
                                existingRev
                                  ? 'border border-[#DEC7FF] bg-white text-[#6A11CB] hover:bg-[#F5ECFF]'
                                  : 'bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] text-white shadow-xs'
                              }`}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  existingRev ? 'fill-amber-400 text-amber-400' : 'fill-white text-white'
                                }`}
                              />
                              <span>{existingRev ? t('editReview') : t('rateAndReview')}</span>
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Status History & Cancellation Controls */}
          <div className="space-y-4 rounded-2xl border border-[#EAE0F6] bg-white p-6">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-[#181028]">
              <Clock className="h-4 w-4 text-[#6A11CB]" />
              <span>{language === 'bn' ? 'অর্ডার কার্যকলাপ লগ' : 'Order Activity Log'}</span>
            </h2>
            <ol className="space-y-3 border-l-2 border-[#EBD8FF] pl-5">
              {order.statusHistory.map((entry, idx) => (
                <li key={`${entry.timestamp}-${idx}`} className="relative text-xs">
                  <span className="absolute -left-[25px] top-1 h-3 w-3 rounded-full bg-[#6A11CB]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#1E1035]">
                      {translateOrderStatus(getCustomerOrderStatusLabel(entry.status))}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#7B6496]">
                      {language === 'bn'
                        ? formatDate(entry.timestamp, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                  {entry.note && <p className="mt-0.5 text-[#594A6B]">{entry.note}</p>}
                </li>
              ))}
            </ol>

            {cancelError && (
              <p className="rounded-xl border border-[#FFD1E5] bg-[#FFF0F6] px-3.5 py-2 text-xs font-semibold text-[#C81E68]">
                {cancelError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-[#EFE5FA] pt-4">
              <Link to="/my-orders">
                <Button variant="glass" size="sm">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t('myOrders')}</span>
                </Button>
              </Link>

              {cancellable &&
                (confirmCancel ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#9D174D]">
                      {t('cancelOrder')}?
                    </span>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelOrder()}
                      className="cursor-pointer rounded-lg bg-[#C81E68] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#9D174D] disabled:opacity-50"
                    >
                      {cancelling ? '...' : t('cancelOrder')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="cursor-pointer rounded-lg border border-[#DFD2F2] bg-white px-3 py-1.5 text-xs font-bold text-[#2B0B4E]"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="glass"
                    size="sm"
                    onClick={() => setConfirmCancel(true)}
                    className="border-[#FFD1E5] text-[#C81E68] hover:border-[#FF85B3] hover:bg-[#FFF0F6]"
                  >
                    {t('cancelOrder')}
                  </Button>
                ))}

              {(displayStatus === 'Processing' || displayStatus === 'Shipped') && (
                <span className="text-xs font-medium text-[#685782]">
                  {t('processingCancelBlocked')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Sticky Column (4 cols): Official Receipt + Price Summary + Delivery Address */}
        <aside className="sticky top-[132px] col-span-4 space-y-5">
          {/* Official Order Receipt Banner — STRICTLY visible ONLY when Delivered */}
          {receiptAvailable && receiptInfo && (
            <div className="space-y-3.5 rounded-2xl border border-[#DEC7FF] bg-gradient-to-b from-[#FAF5FF] to-white p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6A11CB] to-[#8E2DE2] text-white">
                  <FileText className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#181028]">
                    {t('officialOrderReceipt')}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11.5px] font-bold text-[#6A11CB]">
                    {receiptInfo.receiptNumber}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#594A6B]">
                    {t('receiptReadyDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={downloadingReceipt}
                  onClick={() => void handleDownloadReceiptPdf()}
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#8E2DE2] px-4 text-xs font-bold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {downloadingReceipt ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {downloadingReceipt ? t('downloadingReceipt') : `${t('downloadReceipt')} (PDF)`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptModalOpen(true)}
                  className="inline-flex h-9.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DEC7FF] bg-white px-4 text-xs font-bold text-[#6A11CB] transition-colors hover:bg-[#F7EEFF]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('viewReceipt')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Price Summary Card */}
          <div className="space-y-2 rounded-2xl border border-[#EAE0F6] bg-white p-5 text-[13px]">
            <p className="pb-1 text-sm font-extrabold text-[#181028]">{t('orderSummary')}</p>
            {orderPricing.hasProductDiscount && (
              <>
                <div className="flex justify-between text-[#594A6B]">
                  <span>Original Price</span>
                  <span className="font-mono tabular-nums text-[#8E8899] line-through">
                    {formatInr(orderPricing.originalSubtotalInr)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-emerald-700">
                  <span>
                    {t('productDiscount')} ({orderPricing.productDiscountPercent}%)
                  </span>
                  <span className="font-mono tabular-nums">
                    -{formatInr(orderPricing.productDiscountInr)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between text-[#594A6B]">
              <span>{t('subtotal')}</span>
              <span className="font-mono font-semibold tabular-nums text-[#1E1035]">
                {formatInr(orderPricing.sellingSubtotalInr)}
              </span>
            </div>
            {orderPricing.hasCouponDiscount && (
              <div className="flex justify-between font-semibold text-emerald-700">
                <span>
                  {t('couponDiscount')} {order.couponCode ? `(${order.couponCode})` : ''}
                </span>
                <span className="font-mono tabular-nums">
                  -{formatInr(orderPricing.couponDiscountInr)}
                </span>
              </div>
            )}
            {orderPricing.giftWrapChargeInr > 0 && (
              <div className="flex justify-between text-[#594A6B]">
                <span>Gift Wrap</span>
                <span className="font-mono tabular-nums">
                  +{formatInr(orderPricing.giftWrapChargeInr)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-[#594A6B]">
              <span>{t('deliveryCharge')}</span>
              <span className="font-mono font-bold tabular-nums text-emerald-700">
                {orderPricing.deliveryChargeInr === 0
                  ? t('free')
                  : formatInr(orderPricing.deliveryChargeInr)}
              </span>
            </div>
            <div className="flex justify-between text-[#594A6B]">
              <span>{t('paymentMethod')}</span>
              <span className="font-bold text-[#1E1035]">
                {translatePaymentMethod(order.paymentMethod || 'Cash on Delivery (COD)')}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#EFE5FA] pt-2.5 text-base font-extrabold text-[#181028]">
              <span>{t('grandTotal')}</span>
              <span className="font-mono tabular-nums text-[#6A11CB]">
                {formatInr(orderPricing.grandTotalInr)}
              </span>
            </div>
            {orderPricing.hasAnyDiscount && (
              <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-bold tabular-nums text-emerald-800">
                You Save: {formatInr(orderPricing.totalDiscountInr)}
                {orderPricing.totalDiscountPercent > 0
                  ? ` (${orderPricing.totalDiscountPercent}% OFF)`
                  : ''}
              </div>
            )}
          </div>

          {/* Delivery Address Card */}
          <div className="space-y-1.5 rounded-2xl border border-[#EAE0F6] bg-white p-5 text-[13px]">
            <p className="flex items-center gap-1.5 pb-1 text-sm font-extrabold text-[#181028]">
              <MapPin className="h-4 w-4 text-[#FF4D8D]" />
              <span>{t('deliveryAddress')}</span>
            </p>
            <p className="font-bold text-[#1E1035]">{order.customer.fullName}</p>
            <p className="leading-relaxed text-[#594A6B]">{order.customer.addressLine1}</p>
            {order.customer.addressLine2 && (
              <p className="text-[#594A6B]">{order.customer.addressLine2}</p>
            )}
            <p className="font-semibold text-[#6A11CB]">
              {translatePlace(order.customer.city)}, {translatePlace(order.customer.state)} — {order.customer.pincode}
            </p>
            <p className="pt-0.5 font-mono text-xs text-[#594A6B]">
              {order.customer.phone}
              {order.customer.email ? ` · ${order.customer.email}` : ''}
            </p>
          </div>
        </aside>
      </div>

      <ProductReviewModal
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSubmitted={() => {
          refreshReviews();
        }}
      />

      <OrderReceiptModal
        order={receiptModalOpen && receiptAvailable ? order : null}
        storeSettings={storeSettings}
        onClose={() => setReceiptModalOpen(false)}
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

const DESKTOP_ADDRESS_TYPES: Array<{
  value: AddressTypeOption;
  label: string;
  Icon: typeof Home;
}> = [
  { value: 'Home', label: 'Home', Icon: Home },
  { value: 'Work', label: 'Work', Icon: Briefcase },
  { value: 'Other', label: 'Other', Icon: MoreHorizontal },
];

/* ============================================================================
 * #15 SAVED ADDRESSES PAGE (/addresses) — Full Desktop Parity with Mobile
 * ========================================================================== */
export function SavedAddressesPage() {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<CustomerExtraViewportFallback />}>
          <LazyMobileSavedAddressesPage />
        </Suspense>
      </div>
    );
  }
  return <DesktopSavedAddressesPage />;
}

function DesktopSavedAddressesPage() {
  const { customerAccount } = useAuth();
  const { data: addresses } = useSavedAddresses(customerAccount?.id);
  const { data: settings } = useStoreSettings();
  const { language, t, translatePlace } = useLanguage();
  const localizeAddressTypeLabel = (raw?: string) => {
    const normalized = normalizeAddressType(raw);
    return normalized === 'Home'
      ? t('homeLabel')
      : normalized === 'Work'
        ? t('workLabel')
        : t('otherLabel');
  };

  const activeZones = (settings?.deliveryZones ?? []).filter((z) => z.isActive);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(customerAccount?.email ?? '');
  const [addressLine1, setAddressLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [stateName, setStateName] = useState('West Bengal');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [addressType, setAddressType] = useState<AddressTypeOption>('Home');
  const [isDefault, setIsDefault] = useState(true);
  const [saveForFuture, setSaveForFuture] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const {
    loading: pinLoading,
    error: pinLookupError,
    suggestions: pinSuggestions,
    triggerLookup: triggerPinLookup,
    resetLookup: resetPinLookup,
  } = usePincodeSuggestions();

  useEffect(() => {
    if (customerAccount?.email && !editingId && !email) {
      setEmail(customerAccount.email);
    }
  }, [customerAccount?.email, editingId, email]);

  function resetForm() {
    setEditingId(null);
    setFullName('');
    setPhone('');
    setEmail(customerAccount?.email ?? '');
    setAddressLine1('');
    setLandmark('');
    setPincode('');
    setStateName('West Bengal');
    setCity('');
    setArea('');
    setAddressType('Home');
    setIsDefault(addresses.length === 0);
    setSaveForFuture(true);
    setError(null);
    resetPinLookup();
  }

  function startEditAddress(addr: SavedAddress) {
    setEditingId(addr.id);
    setFullName(addr.fullName);
    const digits = addr.phone.replace(/\D/g, '');
    setPhone(digits.length > 10 ? digits.slice(-10) : digits);
    setEmail(addr.email || customerAccount?.email || '');
    setAddressLine1(addr.addressLine1);
    setLandmark(addr.landmark ?? '');
    setPincode(addr.pincode);
    setStateName(addr.state || 'West Bengal');
    setCity(addr.city || '');
    setArea(addr.area || '');
    setAddressType(normalizeAddressType(addr.label));
    setIsDefault(addr.isDefault);
    setSaveForFuture(true);
    setError(null);
    setSavedBanner(null);
    resetPinLookup();
  }

  function handlePinChange(raw: string) {
    const cleanPin = raw.replace(/\D/g, '').slice(0, 6);
    setPincode(cleanPin);
    void triggerPinLookup(cleanPin, (info) => {
      setStateName(info.state);
      if (info.district) setCity(info.district);
      if (info.locality) setArea(info.locality);
    });
  }

  function handleSelectPinSuggestion(item: PincodeSuggestion) {
    setArea(item.locality || item.postOffice);
    if (item.district) setCity(item.district);
    if (item.state) setStateName(item.state);
  }

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedBanner(null);

    const nameRes = validateRequired(fullName, 'Full name');
    if (!nameRes.valid) return setError(nameRes.error!);
    const phoneRes = validateIndianPhone(phone);
    if (!phoneRes.valid) return setError(phoneRes.error!);
    if (email.trim()) {
      const emailRes = validateEmail(email);
      if (!emailRes.valid) return setError(emailRes.error!);
    }
    const addrRes = validateRequired(addressLine1, 'House / Street address');
    if (!addrRes.valid) return setError(addrRes.error!);
    const pinRes = validateIndianPincode(pincode);
    if (!pinRes.valid) return setError(pinRes.error!);
    if (!stateName.trim()) {
      return setError(
        language === 'bn' ? 'অনুগ্রহ করে আপনার রাজ্য নির্বাচন করুন।' : 'Please select your state.'
      );
    }
    if (!city.trim()) {
      return setError(
        language === 'bn' ? 'অনুগ্রহ করে শহর বা জেলা লিখুন।' : 'Please enter city or district.'
      );
    }
    if (!area.trim()) {
      return setError(
        language === 'bn' ? 'অনুগ্রহ করে এলাকা বা অঞ্চল লিখুন।' : 'Please enter area or locality.'
      );
    }

    const defaultZone = activeZones[0];
    const payload: SavedAddress = {
      id: editingId ?? `addr-${Date.now()}`,
      label: addressType,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || customerAccount?.email || '',
      addressLine1: addressLine1.trim(),
      landmark: landmark.trim() || undefined,
      area: area.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: pincode.trim(),
      deliveryZoneId: defaultZone?.id ?? 'zone-jalchak',
      isDefault,
      createdAt: new Date().toISOString(),
    };

    await services.community.saveAddress(payload);
    setSavedBanner(
      editingId ? t('addressUpdatedSuccess') : t('addressSavedSuccess')
    );
    resetForm();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
        <div className="border-b border-[#EFE3FF] pb-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-[#7A6894]"
          >
            <Link to="/" className="hover:text-[#6A11CB]">
              {t('home')}
            </Link>
            <span>/</span>
            <Link to="/account" className="hover:text-[#6A11CB]">
              {t('account')}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#1E1035]">{t('savedAddresses')}</span>
          </nav>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-[#1E1035]">
            {t('savedAddresses')}
          </h1>
          <p className="mt-0.5 text-[13px] text-[#685782]">
            {t('manageProfile')}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left: Saved Address Cards */}
          <div className="space-y-3.5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#1E1035]">
                {t('savedAddresses')} ({addresses.length})
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer text-xs font-bold text-[#6A11CB] hover:underline"
                >
                  + {t('addNewAddress')}
                </button>
              )}
            </div>

            {addresses.length === 0 ? (
              <EmptyState
                title={t('noSavedAddresses')}
                description={t('deliveryAddress')}
                icon={<MapPin className="h-5 w-5" />}
              />
            ) : (
              addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`rounded-2xl border p-4 transition-all ${
                    addr.isDefault
                      ? 'border-[#6A11CB] bg-[#FAF6FF] shadow-xs'
                      : 'border-[#EFE3FF] bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => void services.community.setDefaultAddress(addr.id)}
                        aria-label={`Set ${addr.fullName} as default address`}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 ${
                          addr.isDefault
                            ? 'border-[#6A11CB] bg-[#6A11CB] text-white'
                            : 'border-[#C9B5E6] bg-white hover:border-[#6A11CB]'
                        }`}
                      >
                        {addr.isDefault && <Check className="h-3 w-3 stroke-[3]" />}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-[#1E1035]">
                            {addr.fullName}
                          </span>
                          <span className="rounded bg-[#F4EBFF] px-2 py-0.5 text-[10px] font-bold text-[#6A11CB]">
                            {localizeAddressTypeLabel(addr.label)}
                          </span>
                          {addr.isDefault && (
                            <span className="rounded bg-[#6A11CB] px-2 py-0.5 text-[10px] font-bold text-white">
                              {t('defaultAddress')}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#4B3963]">
                          {translatePlace(formatFullAddress(addr))}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-4 text-[11.5px] font-medium text-[#685782]">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#6A11CB]" />
                            {addr.phone}
                          </span>
                          {addr.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3 w-3 text-[#6A11CB]" />
                              {addr.email}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center gap-3 border-t border-[#EFE3FF] pt-3 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => startEditAddress(addr)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[#6A11CB] hover:text-[#FF4D8D]"
                    >
                      <PencilLine className="h-3.5 w-3.5" />
                      <span>{t('edit')}</span>
                    </button>
                    <span className="h-3.5 w-px bg-[#EBD8FF]" />
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === addr.id) resetForm();
                        void services.community.deleteAddress(addr.id);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[#7A6894] hover:text-[#C81E68]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('remove')}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Right: 9-Field Add / Edit Address Form */}
          <form
            onSubmit={(e) => void handleSaveAddress(e)}
            className="space-y-4 rounded-2xl border border-[#EFE3FF] bg-white p-6 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)] lg:col-span-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-[#1E1035]">
                <Plus className="h-4 w-4 text-[#FF4D8D]" />
                <span>{editingId ? t('editAddress') : t('addNewAddress')}</span>
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer text-xs font-bold text-[#7A6894] hover:text-[#1E1035]"
                >
                  {t('cancel')}
                </button>
              )}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('fullName')} *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t('enterFullName')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('phoneNumber')} *
                </label>
                <div className="mt-1 flex h-10 items-center overflow-hidden rounded-xl border border-[#DFD2F2] bg-white focus-within:border-[#6A11CB]">
                  <span className="flex h-full items-center border-r border-[#EFE3FF] bg-[#FAF6FF] px-2.5 text-xs font-bold text-[#6A11CB]">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                    placeholder={t('enterMobileNumber')}
                    className="h-full w-full px-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('emailAddress')}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('enterEmailAddress')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('addressLine')} *
                </label>
                <input
                  type="text"
                  required
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  placeholder={t('addressLine')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('landmarkOptional')}
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder={t('landmarkOptional')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('pincode')} *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => handlePinChange(e.target.value)}
                  placeholder="700001 / 721155"
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 font-mono text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('state')} *
                </label>
                <select
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                >
                  {(!INDIAN_STATES.includes(stateName) && stateName
                    ? [stateName, ...INDIAN_STATES]
                    : INDIAN_STATES
                  ).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {(pinLoading || pinLookupError || pinSuggestions.length > 0) && (
                <div className="sm:col-span-2">
                  <PincodeSuggestionsBox
                    pincode={pincode}
                    loading={pinLoading}
                    error={pinLookupError}
                    suggestions={pinSuggestions}
                    selectedLocality={area}
                    onSelectSuggestion={handleSelectPinSuggestion}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('city')} *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t('city')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#2B0B4E]">
                  {t('areaLocality')} *
                </label>
                <input
                  type="text"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder={t('areaLocality')}
                  className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm focus:border-[#6A11CB] focus:outline-none"
                />
              </div>
            </div>

            {/* Address Type */}
            <div>
              <p className="text-xs font-bold text-[#2B0B4E]">{t('addressTypeTitle')} *</p>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {DESKTOP_ADDRESS_TYPES.map(({ value, Icon }) => {
                  const active = addressType === value;
                  const labelText =
                    value === 'Home'
                      ? t('homeLabel')
                      : value === 'Work'
                        ? t('workLabel')
                        : t('otherLabel');
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setAddressType(value)}
                      className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all ${
                        active
                          ? 'border-[#6A11CB] bg-[#6A11CB] text-white'
                          : 'border-[#DFD2F2] bg-white text-[#2B0B4E] hover:border-[#6A11CB]/50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{labelText}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Additional Checkboxes */}
            <div className="space-y-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#4B3963]">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="h-4 w-4 accent-[#6A11CB]"
                />
                <span>{t('setAsDefault')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#4B3963]">
                <input
                  type="checkbox"
                  checked={saveForFuture}
                  onChange={(e) => setSaveForFuture(e.target.checked)}
                  className="h-4 w-4 accent-[#6A11CB]"
                />
                <span>{t('saveAddress')}</span>
              </label>
            </div>

            {error && (
              <p className="rounded-xl bg-[#FFF0F6] px-3 py-2 text-xs font-semibold text-[#C81E68]">
                {error}
              </p>
            )}
            {savedBanner && (
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <Check className="h-4 w-4" />
                {savedBanner}
              </p>
            )}

            <button
              type="submit"
              className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF247A] text-sm font-bold text-white shadow-[0_8px_20px_-6px_rgba(106,17,203,0.4)] transition-opacity hover:opacity-95"
            >
              {editingId ? t('saveChanges') : t('saveAddress')}
            </button>
          </form>
        </div>
      </div>
  );
}

/* ============================================================================
 * #24 CUSTOMIZATION GUIDE PAGE (/customization-guide)
 * ========================================================================== */
export function CustomizationGuidePage() {
  const { data: settings } = useStoreSettings();
  const { language, t } = useLanguage();
  const isBn = language === 'bn';

  const steps = isBn
    ? [
        {
          step: '০১',
          title: 'আপনার পছন্দের পণ্য ও ফিনিশ বেছে নিন',
          body: 'আমাদের ক্যাটালগ থেকে সরাসরি ফটো ফ্রেম, কফি মগ, টি-শার্ট প্রিন্ট, হোম ডেকোর, এলইডি লাইটিং, কী-চেইন এবং পিভিসি কার্ড বেছে নিন।',
          img: STUDIO_MEDIA.coffeeMug,
        },
        {
          step: '০২',
          title: 'সঠিক নাম, তারিখ বা বার্তা লিখুন',
          body: 'প্রোডাক্ট পেজের পার্সোনালাইজেশন ঘরে সঠিক বানানে নাম, তারিখ বা সংক্ষিপ্ত বার্তা লিখুন। চেকআউটের আগে বানান পুনরায় যাচাই করুন।',
          img: STUDIO_MEDIA.tshirtPrint,
        },
        {
          step: '০৩',
          title: 'স্পষ্ট ও উচ্চ-মানের ছবি আপলোড করুন',
          body: 'মগ, ফ্রেম ও পোশাকে চমৎকার প্রিন্টের জন্য পরিষ্কার আলোয় তোলা ছবি ব্যবহার করুন। ঝাপসা বা অতিরিক্ত ক্রপ করা স্ক্রিনশট এড়িয়ে চলুন।',
          img: STUDIO_MEDIA.photoFrame,
        },
        {
          step: '০৪',
          title: 'ডেলিভারি ঠিকানা যাচাই ও অর্ডার নিশ্চিতকরণ',
          body: 'কার্টে আপনার প্রোডাক্টের বিবরণ ও ডেলিভারি ঠিকানা যাচাই করুন এবং সহজেই অর্ডার নিশ্চিত করুন।',
          img: STUDIO_MEDIA.giftBox,
        },
      ]
    : [
        {
          step: '01',
          title: 'Select Your Base Product & Finish',
          body: 'Choose from photo frames, coffee mugs, T-shirt prints, home decor, LED lighting, keychains, and PVC cards directly from the product catalog.',
          img: STUDIO_MEDIA.coffeeMug,
        },
        {
          step: '02',
          title: 'Enter Exact Name, Date or Message',
          body: 'Provide exact spelling, dates, or short messages in the personalization field on the product page. Double-check spelling before checkout.',
          img: STUDIO_MEDIA.tshirtPrint,
        },
        {
          step: '03',
          title: 'Upload a Clear, High-Resolution Photo',
          body: 'Use a well-lit, front-facing photograph for best print sharpness on mugs, frames, and apparel. Avoid heavily cropped or low-light screenshots.',
          img: STUDIO_MEDIA.photoFrame,
        },
        {
          step: '04',
          title: 'Final Review & Order Confirmation',
          body: 'Double-check your customization note, verify your delivery address, and confirm your order.',
          img: STUDIO_MEDIA.giftBox,
        },
      ];

  return (
    <div className="mx-auto max-w-4xl pb-2">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-[12px] text-neutral-500"
      >
        <Link to="/" className="transition-colors hover:text-neutral-900">
          {t('home')}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-neutral-800">{t('customizationStudio')}</span>
      </nav>

      {/* Clean Editorial Header */}
      <header className="mt-2.5 border-b border-neutral-200 pb-4">
        <h1 className="text-[22px] font-bold tracking-tight text-neutral-900 sm:text-[26px]">
          {isBn
            ? 'GiftKart কাস্টমাইজেশন যেভাবে কাজ করে'
            : settings?.pageContent?.customizationHeadline ??
              'How GiftKart Customization Works'}
        </h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-neutral-600 sm:text-[14px]">
          {isBn
            ? 'চমৎকার প্রিন্ট মানের জন্য ছবি এবং পার্সোনালাইজড লেখা প্রস্তুত করার ধাপে ধাপে নির্দেশিকা।'
            : settings?.pageContent?.customizationNote ??
              'Step-by-step instructions for preparing photos and personalized text for crisp print results.'}
        </p>
      </header>

      {/* Structured 4-Step Editorial Grid */}
      <section
        aria-label="Customization steps"
        className="grid divide-y divide-neutral-200 border-b border-neutral-200 md:grid-cols-2 md:divide-x md:divide-y-0"
      >
        {steps.map(({ step, title, body, img }, index) => (
          <div
            key={step}
            className={`flex gap-3.5 py-4 sm:py-5 ${
              index % 2 === 0 ? 'md:pr-6' : 'md:pl-6'
            } ${index >= 2 ? 'md:border-t md:border-neutral-200' : ''}`}
          >
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded border border-neutral-200 bg-neutral-50">
              <ProductImage
                src={img}
                alt={title}
                aspectClass="h-full w-full"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium text-neutral-400 tabular-nums">
                {isBn ? `ধাপ ${step}` : `Step ${step}`}
              </p>
              <h2 className="mt-0.5 text-[14px] font-semibold text-neutral-900">
                {title}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-600">
                {body}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Neutral Important Policy Notice */}
      <section className="mt-4 rounded border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-[12.5px] text-neutral-600">
        <p className="font-semibold text-neutral-900">
          {isBn
            ? 'কাস্টমাইজড অর্ডার সম্পর্কিত গুরুত্বপূর্ণ তথ্য'
            : 'Important Note on Customized Orders'}
        </p>
        <p className="mt-0.5 leading-relaxed">
          {isBn
            ? 'ব্যক্তিগত ছবি, নাম বা প্রিন্টেড বার্তাযুক্ত কাস্টমাইজড পণ্য ফেরত বা রিফান্ডযোগ্য নয় (তবে ডেলিভারির ৪৮ ঘণ্টার মধ্যে যাচাইকৃত ক্ষতি বা ভুল পণ্য প্রদানের ক্ষেত্রে ব্যতিক্রম প্রযোজ্য)। অর্ডার প্রসেসিং শুরু হওয়ার পর বাতিল করা যাবে না।'
            : 'Customized products carrying personal photos, names, or printed messages are non-returnable and non-refundable (except verified transit damage or wrong item reported within 48 hours). Orders cannot be cancelled once Processing begins.'}
        </p>
      </section>

      {/* Action Footer */}
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
          <Link
            to="/return-policy"
            className="text-neutral-700 underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-[#6A11CB] hover:decoration-[#6A11CB]"
          >
            {t('returnsRefunds')}
          </Link>
          <Link
            to="/cancellation-policy"
            className="text-neutral-700 underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-[#6A11CB] hover:decoration-[#6A11CB]"
          >
            {isBn ? 'বাতিলকরণ নীতিমালা' : 'Cancellation Policy'}
          </Link>
        </div>
        <Link
          to="/customize"
          className="inline-flex shrink-0 items-center whitespace-nowrap rounded border border-neutral-900 bg-neutral-900 px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-neutral-800"
        >
          {isBn ? 'কাস্টমাইজযোগ্য উপহার দেখুন' : 'Browse Customizable Gifts'}
        </Link>
      </footer>
    </div>
  );
}
