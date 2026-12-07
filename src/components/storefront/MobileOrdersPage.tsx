import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Package,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  useCustomerOrders,
  useProductReviews,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { useHistoryOverlay } from '../../hooks/useHistoryOverlay';
import type {
  DemoOrder,
  OrderFulfillmentStatus,
  ProductReview,
} from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { EmptyOrdersView } from './EmptyOrdersView';
import { MobileOrderDetailsView } from './MobileOrderDetailsView';
import { formatInr } from '../../utils/format';
import { calculateItemPricing, calculateOrderPricing } from '../../utils/pricing';
import { normalizeOrderStatus } from '../../utils/orderLifecycle';
import type { TranslationKey } from '../../i18n/translations';

type DisplayOrderStatus =
  | 'Order Placed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

interface MobileOrderViewModel {
  rawOrder: DemoOrder;
  id: string;
  orderIdLabel: string;
  primaryProductName: string;
  extraItemsCount: number;
  productImage?: string;
  totalQuantity: number;
  grandTotalInr: number;
  displayStatus: DisplayOrderStatus;
}

interface OrderLocalizationHelpers {
  t: (key: TranslationKey) => string;
  localizeEntity: (
    fallback: string,
    field: 'name' | 'shortDescription' | 'description'
  ) => string;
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

function toMobileOrderViewModel(
  order: DemoOrder,
  loc: OrderLocalizationHelpers
): MobileOrderViewModel {
  const displayStatus = mapFulfillmentToDisplayStatus(order.fulfillmentStatus);
  const firstItem = order.items[0];
  const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const rawPrimaryName = firstItem?.productNameSnapshot ?? 'GiftKart Order';

  return {
    rawOrder: order,
    id: order.id,
    orderIdLabel: `${loc.t('orderShort')} #${order.orderNumber}`,
    primaryProductName: loc.localizeEntity(rawPrimaryName, 'name'),
    extraItemsCount: Math.max(0, order.items.length - 1),
    productImage: firstItem?.imageSnapshot,
    totalQuantity,
    grandTotalInr: order.grandTotalInr,
    displayStatus,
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

export function MobileOrdersPage() {
  const { customerAccount } = useAuth();
  const { data: rawOrders, refresh: refreshOrders } = useCustomerOrders(
    customerAccount?.id,
    customerAccount?.email
  );
  const hasDeliveredOrders = useMemo(
    () =>
      Boolean(customerAccount) &&
      rawOrders.some(
        (order) =>
          mapFulfillmentToDisplayStatus(order.fulfillmentStatus) === 'Delivered' &&
          order.items.length > 0
      ),
    [customerAccount, rawOrders]
  );
  const { data: allReviews } = useProductReviews(undefined, hasDeliveredOrders);
  const { data: storeSettings } = useStoreSettings();
  const { language, t, localizeEntity } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const previewParam = searchParams.get('view');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const closeSelectedOrder = useCallback(() => {
    setSelectedOrderId(null);
  }, []);
  useHistoryOverlay(Boolean(selectedOrderId), closeSelectedOrder, 'mobile-order-detail');

  const isEmptyPreview = previewParam === 'empty';

  function navigateToProductReview(
    order: DemoOrder,
    productId: string,
    selectedStar?: number
  ) {
    if (!customerAccount) return;
    const ownsOrder =
      (Boolean(order.customerAccountId) &&
        order.customerAccountId === customerAccount.id) ||
      (Boolean(customerAccount.email) &&
        Boolean(order.customer.email) &&
        order.customer.email.trim().toLowerCase() ===
          customerAccount.email.trim().toLowerCase());

    if (
      !ownsOrder ||
      normalizeOrderStatus(order.fulfillmentStatus) !== 'Delivered' ||
      !order.items.some((it) => it.productId === productId)
    ) {
      return;
    }
    const params = new URLSearchParams({
      orderId: order.id,
      productId,
      review: '1',
    });
    if (
      typeof selectedStar === 'number' &&
      selectedStar >= 1 &&
      selectedStar <= 5
    ) {
      params.set('rating', String(Math.round(selectedStar)));
    }
    navigate(`/order/${encodeURIComponent(order.orderNumber)}?${params.toString()}`);
  }

  const ordersSource = useMemo<MobileOrderViewModel[]>(() => {
    if (isEmptyPreview || !customerAccount) return [];
    const loc: OrderLocalizationHelpers = {
      t,
      localizeEntity,
    };
    return rawOrders.map((order) => toMobileOrderViewModel(order, loc));
  }, [rawOrders, customerAccount, isEmptyPreview, t, localizeEntity]);

  const reviewByOrderProduct = useMemo(() => {
    const map = new Map<string, ProductReview>();
    for (const review of allReviews) {
      if (review.orderId && review.productId) {
        const key = `${review.orderId}::${review.productId}`;
        if (!map.has(key)) {
          map.set(key, review);
        }
      }
    }
    return map;
  }, [allReviews]);

  const selectedOrder = selectedOrderId
    ? ordersSource.find((o) => o.id === selectedOrderId) ?? null
    : null;

  const isEmptyOrdersView = !selectedOrder && ordersSource.length === 0;

  if (selectedOrder) {
    return (
      <MobileOrderDetailsView
        order={selectedOrder.rawOrder}
        storeSettings={storeSettings}
        onBack={() => setSelectedOrderId(null)}
        onOrderUpdated={() => {
          refreshOrders();
        }}
      />
    );
  }

  return (
    <div
      className={
        isEmptyOrdersView
          ? 'flex min-h-[calc(100dvh-132px)] w-full flex-col justify-center overflow-x-clip bg-white'
          : 'min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-white pb-24 pt-2.5'
      }
    >
      {ordersSource.length === 0 ? (
        /* EMPTY ORDERS SCREEN (Shown for both logged-out visitors and customers with 0 orders) */
        <EmptyOrdersView />
      ) : (
        /* COMPACT MOBILE MY ORDERS LIST */
        <section aria-label="My Orders" className="w-full px-3.5 pt-0.5">
          {/* 1. My Orders Header Banner (Dedicated Box Icon Container + Heading & Subtitle) */}
          <div className="flex items-center gap-3 rounded-[16px] bg-[#F4E9FE] px-3.5 py-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#E7D5FC] bg-white text-[#7A18D6] shadow-[0_2px_8px_rgba(106,17,203,0.08)]">
              <Package className="h-5 w-5 stroke-[2.1]" aria-hidden="true" />
            </div>
            <span aria-hidden="true" className="h-7 w-px shrink-0 bg-[#DFC9F9]" />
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

          {/* 2. Flat Divider-Separated Order List */}
          <div className="mt-2 divide-y divide-[#E7DDF4] border-b border-[#E7DDF4]">
            {ordersSource.map((order) => {
              // Non-delivered orders stay 100% unchanged
              if (
                order.displayStatus !== 'Delivered' ||
                order.rawOrder.items.length === 0
              ) {
                return (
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
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] leading-none min-[390px]:text-[12.5px]">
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
                        {(() => {
                          const orderPricing = calculateOrderPricing(order.rawOrder);
                          return (
                            <>
                              {orderPricing.hasProductDiscount && (
                                <span className="text-[11px] font-semibold tabular-nums text-[#8E8899] line-through">
                                  {formatInr(orderPricing.originalSubtotalInr)}
                                </span>
                              )}
                              <span className="font-extrabold tabular-nums text-[#230B44]">
                                {formatInr(order.grandTotalInr)}
                              </span>
                              {orderPricing.hasAnyDiscount && (
                                <span className="text-[10.5px] font-bold text-[#15803D]">
                                  Saved {formatInr(orderPricing.totalDiscountInr)}
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Right: Status Badge & Arrow Icon */}
                    <div className="flex shrink-0 items-center gap-1 min-[390px]:gap-1.5">
                      <CompactOrderStatusBadge
                        status={order.displayStatus}
                        t={t}
                      />
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#7A18D6] stroke-[2.4]"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              }

              // Delivered order: render each delivered product with its own isolated Review Section below a thin divider
              const isSingleItemOrder = order.rawOrder.items.length === 1;

              return order.rawOrder.items.map((item, itemIdx) => {
                const reviewKey = `${order.id}::${item.productId}`;
                const existingReview = reviewByOrderProduct.get(reviewKey);
                const selectedRating = existingReview
                  ? existingReview.rating
                  : 5;
                const localizedItemName = localizeEntity(
                  item.productNameSnapshot,
                  'name'
                );
                const displayPriceInr = isSingleItemOrder
                  ? order.grandTotalInr
                  : item.lineTotalInr;

                return (
                  <div
                    key={`${order.id}-${item.productId}-${itemIdx}`}
                    className="w-full"
                  >
                    {/* Delivered Product Row */}
                    <button
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      aria-label={`View details for ${localizedItemName}`}
                      className="flex w-full items-center gap-2.5 py-3 text-left transition-colors active:bg-[#FAF5FF] min-[390px]:gap-3"
                    >
                      <div className="h-[56px] w-[60px] shrink-0 overflow-hidden rounded-[10px] border border-[#EFE8F6] bg-[#F7F6FA] min-[390px]:h-[60px] min-[390px]:w-[66px]">
                        <ProductImage
                          src={item.imageSnapshot}
                          alt={localizedItemName}
                          aspectClass="h-full w-full"
                          eager
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <h2 className="line-clamp-2 break-words text-[13px] font-extrabold leading-[1.28] text-[#230B44] min-[390px]:text-[13.5px]">
                          {localizedItemName}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] leading-none min-[390px]:text-[12.5px]">
                          <span className="font-medium text-[#5F5473]">
                            {t('qtyShort')}:{' '}
                            <span className="font-extrabold text-[#230B44]">
                              {item.quantity}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="h-3 w-px shrink-0 bg-[#D8CCE8]"
                          />
                          {(() => {
                            const orderPricing = calculateOrderPricing(order.rawOrder);
                            const itemPricing = calculateItemPricing({
                              sellingUnitPriceInr: item.unitPriceInrSnapshot,
                              originalUnitPriceInr: item.originalUnitPriceInrSnapshot,
                              quantity: item.quantity,
                            });
                            const showOriginal = isSingleItemOrder
                              ? orderPricing.hasProductDiscount
                                ? orderPricing.originalSubtotalInr
                                : 0
                              : itemPricing.hasDiscount
                                ? itemPricing.lineOriginalTotalInr
                                : 0;
                            const savedAmount = isSingleItemOrder
                              ? orderPricing.totalDiscountInr
                              : itemPricing.lineDiscountInr;
                            return (
                              <>
                                {showOriginal > displayPriceInr && (
                                  <span className="text-[11px] font-semibold tabular-nums text-[#8E8899] line-through">
                                    {formatInr(showOriginal)}
                                  </span>
                                )}
                                <span className="font-extrabold tabular-nums text-[#230B44]">
                                  {formatInr(displayPriceInr)}
                                </span>
                                {savedAmount > 0 && (
                                  <span className="text-[10.5px] font-bold text-[#15803D]">
                                    Saved {formatInr(savedAmount)}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1 min-[390px]:gap-1.5">
                        <CompactOrderStatusBadge status="Delivered" t={t} />
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#7A18D6] stroke-[2.4]"
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {/* Thin Divider Line between Delivered Product and Review Section */}
                    <div className="border-t border-[#DFD8EA]" />

                    {/* Compact Delivered Product Review Section (No extra card, box, or background) */}
                    <div className="pb-3 pt-2.5">
                      <p className="text-[13px] font-bold leading-snug text-[#1D1030] min-[390px]:text-[13.5px]">
                        We are glad you loved the product!
                      </p>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        {/* 5 Interactive Green Stars -> Navigate to Product-Specific Order Details Review Section */}
                        <div
                          role="group"
                          aria-label={`Rate ${localizedItemName}`}
                          className="flex items-center gap-0.5 min-[390px]:gap-1"
                        >
                          {[1, 2, 3, 4, 5].map((starValue) => {
                            const isFilled = starValue <= selectedRating;
                            return (
                              <button
                                key={starValue}
                                type="button"
                                aria-label={`Rate ${starValue} out of 5 stars for ${localizedItemName}`}
                                onClick={() =>
                                  navigateToProductReview(
                                    order.rawOrder,
                                    item.productId,
                                    existingReview ? undefined : starValue
                                  )
                                }
                                className="flex h-9 w-7 cursor-pointer items-center justify-center transition-transform active:scale-90 min-[390px]:w-8"
                              >
                                <Star
                                  className={`h-[24px] w-[24px] transition-colors min-[390px]:h-[26px] min-[390px]:w-[26px] ${
                                    isFilled
                                      ? 'fill-[#0D9B55] text-[#0D9B55]'
                                      : 'fill-transparent text-[#B8C7BE] stroke-[1.7]'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>

                        {/* Add Photos/Comment Button -> Navigate to Product-Specific Order Details Review Section */}
                        {existingReview ? (
                          <button
                            type="button"
                            onClick={() =>
                              navigateToProductReview(
                                order.rawOrder,
                                item.productId
                              )
                            }
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#BDE7CE] bg-[#F1FBF5] px-2.5 py-2 text-[12px] font-bold leading-none text-[#118448] transition-colors active:bg-[#E3F7EB] min-[390px]:px-3 min-[390px]:text-[12.5px]"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 stroke-[2.2]"
                              aria-hidden="true"
                            />
                            <span>Reviewed</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              navigateToProductReview(
                                order.rawOrder,
                                item.productId
                              )
                            }
                            className="shrink-0 cursor-pointer whitespace-nowrap rounded-[8px] border-[1.4px] border-[#A8168E] bg-white px-3 py-2 text-[12px] font-bold leading-none text-[#A8168E] transition-all active:scale-[0.98] active:bg-[#FDF2FA] min-[390px]:px-3.5 min-[390px]:text-[13px]"
                          >
                            Add Photos/Comment
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              });
            })}
          </div>
        </section>
      )}
    </div>
  );
}
