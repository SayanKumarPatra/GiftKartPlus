import React, { useEffect, useState } from 'react';
import { Download, FileText, Loader2, Printer, X } from 'lucide-react';
import type { DemoOrder, StoreSettings } from '../../types';
import {
  buildCleanDeliveryAddress,
  canAdminAccessOrderInvoice,
  downloadOrderReceiptPdf,
  formatReceiptDateTime,
  generateGoogleReviewQrDataUrl,
  isOrderReceiptAvailable,
  OFFICIAL_RECEIPT_ADDRESS,
  OFFICIAL_RECEIPT_EMAIL,
  OFFICIAL_RECEIPT_PHONE,
  OFFICIAL_RECEIPT_WEBSITE,
  printOrderReceipt,
  RECEIPT_LOGO_URL,
  resolveOrderReceipt,
} from '../../utils/orderReceiptPdf';
import { normalizeOfficialContactFields } from '../../utils/storefrontHelpers';
import { calculateOrderPricing } from '../../utils/pricing';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useHistoryOverlay } from '../../hooks/useHistoryOverlay';

interface OrderReceiptModalProps {
  order: DemoOrder | null;
  storeSettings?: StoreSettings | null;
  onClose: () => void;
  showPrintButton?: boolean;
  /** Strictly separates Admin full-status invoice access from Customer Delivered-only access. */
  accessRole?: 'customer' | 'admin';
  onDownloadComplete?: () => void;
}

const formatInrClean = (amount: number): string =>
  `₹${Math.round(Math.max(0, Number(amount) || 0)).toLocaleString('en-IN')}`;

const GoogleWordmark: React.FC<{ small?: boolean }> = ({ small = false }) => (
  <span
    aria-label="Google"
    className={`font-medium tracking-[-0.04em] leading-none select-none ${
      small ? 'text-[26px] sm:text-[28px]' : 'text-[30px] sm:text-[34px]'
    }`}
  >
    <span className="text-[#4285F4]">G</span>
    <span className="text-[#EA4335]">o</span>
    <span className="text-[#FBBC04]">o</span>
    <span className="text-[#4285F4]">g</span>
    <span className="text-[#34A853]">l</span>
    <span className="text-[#EA4335]">e</span>
  </span>
);

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({
  order,
  storeSettings,
  onClose,
  showPrintButton = false,
  accessRole = 'customer',
  onDownloadComplete,
}) => {
  const { t } = useLanguage();
  const { adminSession } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const isAuthorizedAdminAccess =
    accessRole === 'admin' &&
    canAdminAccessOrderInvoice(order, Boolean(adminSession));
  const isAccessPermitted =
    isAuthorizedAdminAccess || isOrderReceiptAvailable(order);

  useEffect(() => {
    if (!order || !isAccessPermitted) return;
    let active = true;
    generateGoogleReviewQrDataUrl()
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Handled cleanly if QR fails to initialize
      });
    return () => {
      active = false;
    };
  }, [order, isAccessPermitted]);

  useHistoryOverlay(Boolean(order && isAccessPermitted), onClose, 'order-receipt');

  if (!order || !isAccessPermitted) return null;

  const receipt = resolveOrderReceipt(order);
  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: storeSettings?.supportEmail,
    supportPhone: storeSettings?.supportPhone,
    contactVersion: storeSettings?.contactVersion,
    socialLinks: storeSettings?.socialLinks,
  });

  const storeAddress = OFFICIAL_RECEIPT_ADDRESS;
  const storePhone = resolvedContact.supportPhone || OFFICIAL_RECEIPT_PHONE;
  const storeEmail = resolvedContact.supportEmail || OFFICIAL_RECEIPT_EMAIL;
  const storeWebsite = OFFICIAL_RECEIPT_WEBSITE;

  const orderDateLabel = formatReceiptDateTime(order.createdAt) || '—';
  const deliveredDateLabel = formatReceiptDateTime(receipt.deliveredAt) || '—';
  const fullDeliveryAddress = buildCleanDeliveryAddress(order) || '—';
  const orderPricing = calculateOrderPricing(order);
  const hasGiftWrap = orderPricing.giftWrapChargeInr > 0;

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadOrderReceiptPdf(order, storeSettings, {
        requireDelivered: !isAuthorizedAdminAccess,
      });
      onDownloadComplete?.();
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = async () => {
    if (printing) return;
    setPrinting(true);
    try {
      await printOrderReceipt(order, storeSettings, {
        requireDelivered: !isAuthorizedAdminAccess,
      });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('officialOrderReceipt')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[94dvh] w-full max-w-[850px] flex-col overflow-hidden rounded-t-[20px] sm:rounded-[18px] bg-[#ECECEE] shadow-2xl border border-[#D9D9DC]">
        {/* Top Modal Utility Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#D9D9DC] bg-white px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#111111] text-white">
              <FileText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-bold text-[#111111] truncate">
                {t('officialOrderReceipt')}
              </p>
              <p className="text-[11px] font-semibold text-[#555555] truncate">
                {receipt.receiptNumber}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D9D9DC] bg-white text-[#111111] hover:bg-[#EFEFF0] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Official Pixel-Matched A4 Receipt Preview */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3.5 sm:px-5 sm:py-5">
          <div className="mx-auto w-full max-w-[794px] bg-white text-[#111111] px-4 py-5 sm:px-7 sm:py-7 border border-[#D9D9DC] font-sans">
            {/* 1. HEADER */}
            <header className="grid grid-cols-1 md:grid-cols-[1fr_1px_1fr] gap-4 md:gap-x-6 pb-4 sm:pb-5 border-b-[1.5px] border-[#111111]">
              <div>
                <img
                  src={RECEIPT_LOGO_URL}
                  alt="GiftKart – Har Gift Mein Ek Kahani"
                  className="w-full max-w-[275px] h-auto block mb-3.5"
                />
                <ul className="space-y-2 text-[13px] sm:text-[14px] text-[#111111]">
                  <li className="flex items-center gap-3">
                    <svg
                      className="w-[18px] h-[18px] stroke-[#111111] fill-none shrink-0"
                      viewBox="0 0 24 24"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                      <circle cx="12" cy="9.5" r="2.5" />
                    </svg>
                    <span>{storeAddress}</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <svg
                      className="w-[18px] h-[18px] stroke-[#111111] fill-none shrink-0"
                      viewBox="0 0 24 24"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
                    </svg>
                    <span>{storePhone}</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <svg
                      className="w-[18px] h-[18px] stroke-[#111111] fill-none shrink-0"
                      viewBox="0 0 24 24"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
                    </svg>
                    <span className="break-all">{storeEmail}</span>
                  </li>
                </ul>
              </div>

              <div className="hidden md:block bg-[#D9D9DC]" />

              <div className="text-center">
                <h1 className="text-[26px] sm:text-[31px] font-extrabold tracking-[0.02em] leading-[1.05] text-[#111111]">
                  ORDER RECEIPT
                </h1>
                <h2 className="text-[16px] sm:text-[19px] font-bold mt-0.5 text-[#111111]">
                  TAX INVOICE
                </h2>
                <dl className="mt-3 bg-[#EFEFF0] rounded-[10px] px-3.5 py-2.5 text-left space-y-1 text-[12.5px] sm:text-[13.5px] text-[#111111]">
                  <div className="grid grid-cols-[96px_12px_1fr] sm:grid-cols-[106px_12px_1fr]">
                    <dt className="font-bold">Receipt No</dt>
                    <dd>:</dd>
                    <dd className="break-all">{receipt.receiptNumber}</dd>
                  </div>
                  <div className="grid grid-cols-[96px_12px_1fr] sm:grid-cols-[106px_12px_1fr]">
                    <dt className="font-bold">Order ID</dt>
                    <dd>:</dd>
                    <dd className="break-all">{order.orderNumber}</dd>
                  </div>
                  <div className="grid grid-cols-[96px_12px_1fr] sm:grid-cols-[106px_12px_1fr]">
                    <dt className="font-bold">Order Date</dt>
                    <dd>:</dd>
                    <dd>{orderDateLabel}</dd>
                  </div>
                  <div className="grid grid-cols-[96px_12px_1fr] sm:grid-cols-[106px_12px_1fr]">
                    <dt className="font-bold">Delivery Date</dt>
                    <dd>:</dd>
                    <dd>{deliveredDateLabel}</dd>
                  </div>
                </dl>
              </div>
            </header>

            {/* 2. CUSTOMER DETAILS & DELIVERY ADDRESS */}
            <section className="grid grid-cols-1 md:grid-cols-[1fr_1px_1fr] gap-4 md:gap-x-5 py-4 border-b-[1.5px] border-[#111111]">
              <div>
                <div className="flex items-center gap-2.5 bg-[#EFEFF0] rounded-[8px] px-3.5 py-2 font-extrabold text-[15px] sm:text-[16.5px] tracking-[0.02em] mb-2.5">
                  <svg
                    className="w-[18px] h-[18px] stroke-[#111111] fill-none shrink-0"
                    viewBox="0 0 24 24"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21a8 8 0 0 1 16 0" />
                  </svg>
                  <span>CUSTOMER DETAILS</span>
                </div>
                <div className="space-y-1 text-[13px] sm:text-[14px] pl-1.5">
                  <div className="grid grid-cols-[102px_12px_1fr] sm:grid-cols-[112px_12px_1fr]">
                    <span>Name</span>
                    <span>:</span>
                    <span className="break-words">{order.customer.fullName || '—'}</span>
                  </div>
                  <div className="grid grid-cols-[102px_12px_1fr] sm:grid-cols-[112px_12px_1fr]">
                    <span>Phone</span>
                    <span>:</span>
                    <span className="break-words">{order.customer.phone || '—'}</span>
                  </div>
                  {order.customer.email?.trim() && (
                    <div className="grid grid-cols-[102px_12px_1fr] sm:grid-cols-[112px_12px_1fr]">
                      <span>Email</span>
                      <span>:</span>
                      <span className="break-all">{order.customer.email.trim()}</span>
                    </div>
                  )}
                  {order.customer.deliveryZoneNameSnapshot?.trim() && (
                    <div className="grid grid-cols-[102px_12px_1fr] sm:grid-cols-[112px_12px_1fr]">
                      <span>Delivery Zone</span>
                      <span>:</span>
                      <span className="break-words">
                        {order.customer.deliveryZoneNameSnapshot.trim()}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="hidden md:block bg-[#D9D9DC]" />

              <div>
                <div className="flex items-center gap-2.5 bg-[#EFEFF0] rounded-[8px] px-3.5 py-2 font-extrabold text-[15px] sm:text-[16.5px] tracking-[0.02em] mb-2.5">
                  <svg
                    className="w-[18px] h-[18px] stroke-[#111111] fill-none shrink-0"
                    viewBox="0 0 24 24"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                    <circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                  <span>DELIVERY ADDRESS</span>
                </div>
                <p className="text-[13px] sm:text-[14px] leading-[1.55] pl-1.5 break-words">
                  {fullDeliveryAddress}
                </p>
              </div>
            </section>

            {/* 3. ORDER ITEMS TABLE */}
            <div className="mt-4">
              <div className="flex items-center gap-2.5 font-extrabold text-[16px] sm:text-[17.5px] mb-2.5 pl-0.5">
                <svg
                  className="w-[19px] h-[19px] stroke-[#111111] fill-none shrink-0"
                  viewBox="0 0 24 24"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2 3h3l2.5 12h11L20 7H6" />
                  <circle cx="9" cy="20" r="1.5" />
                  <circle cx="17" cy="20" r="1.5" />
                </svg>
                <span>ORDER ITEMS</span>
              </div>

              <div className="overflow-x-auto rounded-[10px] border border-[#D9D9DC]">
                <table className="w-full min-w-[540px] border-collapse text-[13px] sm:text-[14px]">
                  <thead>
                    <tr className="bg-[#EFEFF0]">
                      <th className="w-[38%] py-2.5 px-3.5 text-left font-bold border-r border-white">
                        Item Description
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold border-r border-white">
                        SKU
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold border-r border-white">
                        Qty
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold border-r border-white">
                        Unit Price
                      </th>
                      <th className="py-2.5 px-2 text-center font-bold border-r border-white">
                        Discount
                      </th>
                      <th className="py-2.5 px-2.5 text-center font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderPricing.items.map((entry, idx) => {
                      const { item } = entry;
                      const variantStr = Object.entries(item.selectedVariants || {})
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' | ');

                      return (
                        <tr
                          key={`${item.productId}-${idx}`}
                          className={idx > 0 ? 'border-t border-[#D9D9DC]' : ''}
                        >
                          <td className="py-2.5 px-3 text-left border-r border-[#D9D9DC]">
                            <div className="flex items-center gap-3">
                              {item.imageSnapshot ? (
                                <img
                                  src={item.imageSnapshot}
                                  alt={item.productNameSnapshot}
                                  className="w-[62px] h-[52px] object-contain shrink-0 rounded-[3px] bg-white"
                                />
                              ) : null}
                              <div className="min-w-0">
                                <p className="font-bold leading-[1.3] text-[#111111] break-words">
                                  {item.productNameSnapshot}
                                </p>
                                {variantStr && (
                                  <p className="mt-0.5 text-[11px] font-normal text-[#444444] break-words">
                                    {variantStr}
                                  </p>
                                )}
                                {item.personalizationDetails?.trim() && (
                                  <p className="mt-0.5 text-[11px] font-normal text-[#444444] break-words">
                                    Note: {item.personalizationDetails.trim()}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center border-r border-[#D9D9DC] whitespace-nowrap">
                            {item.productSkuSnapshot || '—'}
                          </td>
                          <td className="py-2.5 px-2 text-center border-r border-[#D9D9DC]">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-2 text-center border-r border-[#D9D9DC] whitespace-nowrap">
                            {entry.hasDiscount ? (
                              <div className="leading-tight">
                                <span className="block text-[11px] text-[#777777] line-through">
                                  {formatInrClean(entry.originalUnitPriceInr)}
                                </span>
                                <span className="font-semibold text-[#111111]">
                                  {formatInrClean(entry.sellingUnitPriceInr)}
                                </span>
                              </div>
                            ) : (
                              formatInrClean(entry.sellingUnitPriceInr)
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center border-r border-[#D9D9DC] whitespace-nowrap">
                            {entry.hasDiscount ? (
                              <div className="leading-tight font-semibold text-[#15803D]">
                                <span>-{formatInrClean(entry.lineDiscountInr)}</span>
                                {entry.discountPercent > 0 && (
                                  <span className="block text-[10.5px]">
                                    ({entry.discountPercent}% OFF)
                                  </span>
                                )}
                              </div>
                            ) : (
                              formatInrClean(0)
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-extrabold whitespace-nowrap">
                            {formatInrClean(entry.lineSellingTotalInr)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 4. THANK YOU & BILLING SUMMARY */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-5 my-5 items-center">
              <div className="border-l-[3px] border-[#111111] pl-4 py-0.5">
                <h3 className="text-[20px] sm:text-[22px] font-extrabold leading-[1.2] mb-2 text-[#111111]">
                  Thank you for shopping
                  <br />
                  with GiftKart!
                </h3>
                <p className="text-[13.5px] sm:text-[14.5px] leading-[1.5] text-[#111111]">
                  We truly appreciate your order and hope your personalized gift brings a warm
                  smile. Keep this official receipt for your records.
                </p>
              </div>

              <div className="border border-[#D9D9DC] rounded-[10px] p-1 text-[14px] sm:text-[15px]">
                {orderPricing.hasProductDiscount && (
                  <>
                    <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE] text-[#555555]">
                      <span>Original Price</span>
                      <span className="line-through">
                        {formatInrClean(orderPricing.originalSubtotalInr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE] font-semibold text-[#15803D]">
                      <span>
                        Product Discount ({orderPricing.productDiscountPercent}%)
                      </span>
                      <span>-{formatInrClean(orderPricing.productDiscountInr)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE]">
                  <span>Subtotal</span>
                  <span>{formatInrClean(orderPricing.sellingSubtotalInr)}</span>
                </div>
                {hasGiftWrap && (
                  <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE]">
                    <span>Gift Wrap</span>
                    <span>{formatInrClean(orderPricing.giftWrapChargeInr)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE]">
                  <span>Delivery Charge</span>
                  <span className={orderPricing.deliveryChargeInr > 0 ? '' : 'font-extrabold'}>
                    {orderPricing.deliveryChargeInr > 0
                      ? formatInrClean(orderPricing.deliveryChargeInr)
                      : 'FREE'}
                  </span>
                </div>
                {orderPricing.hasCouponDiscount ? (
                  <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE] font-semibold text-[#15803D]">
                    <span>
                      Coupon Discount{order.couponCode ? ` (${order.couponCode})` : ''}
                    </span>
                    <span>-{formatInrClean(orderPricing.couponDiscountInr)}</span>
                  </div>
                ) : !orderPricing.hasProductDiscount ? (
                  <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE]">
                    <span>Discount</span>
                    <span>{formatInrClean(0)}</span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between bg-[#EFEFF0] rounded-[9px] px-3.5 py-2 my-0.5 text-[19px] sm:text-[21px] font-extrabold">
                  <span>Grand Total</span>
                  <span>{formatInrClean(orderPricing.grandTotalInr)}</span>
                </div>
                {orderPricing.hasAnyDiscount && (
                  <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-[#ECECEE] bg-[#ECFDF5] rounded-[7px] my-0.5 text-[13px] font-bold text-[#15803D]">
                    <span>You Save</span>
                    <span>
                      {formatInrClean(orderPricing.totalDiscountInr)}
                      {orderPricing.totalDiscountPercent > 0
                        ? ` (${orderPricing.totalDiscountPercent}% OFF)`
                        : ''}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 px-3.5 py-2 text-[13.5px] sm:text-[14.5px]">
                  <span className="shrink-0">Payment Method</span>
                  <span className="text-right">{receipt.paymentMethod}</span>
                </div>
              </div>
            </section>

            {/* 5. GOOGLE REVIEW BOX */}
            <section className="grid grid-cols-1 md:grid-cols-[auto_1px_1fr_1px_auto_auto] gap-3.5 md:gap-4 items-center justify-items-center md:justify-items-stretch border border-[#D9D9DC] rounded-[12px] px-4 py-3.5 text-center md:text-left">
              <div className="flex items-center justify-center">
                <GoogleWordmark />
              </div>

              <div className="hidden md:block self-stretch bg-[#D9D9DC]" />

              <div>
                <p className="text-[14.5px] sm:text-[15.5px] font-bold text-[#111111]">
                  Enjoyed your GiftKart Experience?
                </p>
                <p className="text-[13.5px] sm:text-[14px] text-[#111111] mt-0.5">
                  Rate us on Google and help us grow!
                </p>
                <div
                  aria-label="5 stars"
                  className="text-[#FBBC04] text-[26px] sm:text-[29px] tracking-[2px] leading-[1.1] mt-1"
                >
                  ★★★★★
                </div>
              </div>

              <div className="hidden md:block self-stretch bg-[#D9D9DC]" />

              <div className="flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR code to rate GiftKart on Google"
                    className="w-[106px] h-[106px] sm:w-[114px] sm:h-[114px] block bg-white"
                  />
                ) : (
                  <div className="w-[106px] h-[106px] sm:w-[114px] sm:h-[114px] flex items-center justify-center border border-[#D9D9DC] bg-[#FAFAFA] text-[11px] text-[#555555]">
                    QR Code
                  </div>
                )}
              </div>

              <div className="text-center text-[13.5px] sm:text-[14px] leading-[1.35] text-[#111111]">
                Scan the QR Code
                <br />
                to Rate Us on
                <div className="mt-1">
                  <GoogleWordmark small />
                </div>
              </div>
            </section>

            {/* 6. FOOTER */}
            <footer className="grid grid-cols-1 md:grid-cols-3 gap-3.5 md:gap-0 mt-5 pt-4 border-t-[1.5px] border-[#111111]">
              <div className="flex items-center gap-3 md:pr-3 md:border-r md:border-[#D9D9DC]">
                <svg
                  className="w-[32px] h-[32px] stroke-[#111111] fill-none shrink-0"
                  viewBox="0 0 24 24"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
                  <rect x="2.5" y="14" width="4" height="6" rx="1.5" />
                  <rect x="17.5" y="14" width="4" height="6" rx="1.5" />
                  <path d="M19.5 20c0 1.5-2 2-5 2" />
                </svg>
                <div className="min-w-0">
                  <p className="font-bold text-[13.5px] sm:text-[14px] leading-snug">
                    Customer Support
                  </p>
                  <p className="text-[12.5px] sm:text-[13px] text-[#111111] break-words">
                    {storePhone}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 md:px-3.5 md:border-r md:border-[#D9D9DC]">
                <svg
                  className="w-[32px] h-[32px] stroke-[#111111] fill-none shrink-0"
                  viewBox="0 0 24 24"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
                <div className="min-w-0">
                  <p className="font-bold text-[13.5px] sm:text-[14px] leading-snug">Email Us</p>
                  <p className="text-[12.5px] sm:text-[13px] text-[#111111] break-all">
                    {storeEmail}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 md:pl-3.5">
                <svg
                  className="w-[32px] h-[32px] stroke-[#111111] fill-none shrink-0"
                  viewBox="0 0 24 24"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
                </svg>
                <div className="min-w-0">
                  <p className="font-bold text-[13.5px] sm:text-[14px] leading-snug">
                    Visit Our Website
                  </p>
                  <p className="text-[12.5px] sm:text-[13px] text-[#111111] break-all">
                    {storeWebsite}
                  </p>
                </div>
              </div>
            </footer>
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#D9D9DC] bg-white px-4 py-3 sm:px-5 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
          {showPrintButton && (
            <button
              type="button"
              onClick={handlePrint}
              disabled={printing}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D9D9DC] bg-[#EFEFF0] px-4 py-2.5 text-[13px] font-bold text-[#111111] hover:bg-[#E2E2E5] disabled:opacity-60 transition-colors"
            >
              {printing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              Print
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-[13.5px] font-bold text-white hover:bg-[#2B2B2E] disabled:opacity-60 transition-colors"
          >
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('downloadingReceipt')}
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                {t('downloadReceipt')} (PDF)
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
