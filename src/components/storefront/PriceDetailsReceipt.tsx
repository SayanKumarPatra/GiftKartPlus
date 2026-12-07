import { BadgePercent, Heart, ReceiptText, Wallet } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatInr } from '../../utils/format';
import { calculateDiscountPercent, roundInr } from '../../utils/pricing';

interface PriceDetailsReceiptProps {
  itemCount: number;
  productPriceInr: number;
  productDiscountInr: number;
  couponDiscountInr?: number;
  appliedCouponCode?: string;
  giftWrapChargeInr?: number;
  deliveryChargeInr?: number;
  showFreeDeliveryRow?: boolean;
  grandTotalInr: number;
}

const RECEIPT_BARCODE_WIDTHS = [
  2.2, 1, 1.5, 2.6, 1, 1.8, 1, 2.4, 1.2, 1, 2.8, 1.2, 1.6, 1, 2.2, 1.4, 1, 2.6,
  1.1, 1.5, 1, 2.4, 1.2, 1.8, 1, 2.2, 1.2, 1.5, 2.6, 1, 1.8, 1.2, 2.2, 1, 1.6,
];

function ReceiptBarcodeSvg() {
  let cursorX = 0;
  const bars: Array<{ x: number; w: number }> = [];
  for (let i = 0; i < RECEIPT_BARCODE_WIDTHS.length; i++) {
    const w = RECEIPT_BARCODE_WIDTHS[i];
    bars.push({ x: cursorX, w });
    cursorX += w + (i % 3 === 0 ? 1.8 : 1.3);
  }

  return (
    <svg
      viewBox={`0 0 ${Math.ceil(cursorX)} 24`}
      fill="none"
      aria-hidden="true"
      className="mx-auto h-[22px] w-[144px] max-w-full"
    >
      {bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.w}
          height={24}
          rx={0.4}
          fill="#9F8FB4"
          opacity={idx % 4 === 0 ? 0.85 : 0.62}
        />
      ))}
    </svg>
  );
}

/**
 * Shop-receipt styled Price Details paper with scalloped paper-cutting edges
 * at the top and bottom, purple-pink Grand Total band, total discount strip,
 * receipt barcode, and GiftKart thank-you footer.
 */
export function PriceDetailsReceipt({
  itemCount,
  productPriceInr,
  productDiscountInr,
  couponDiscountInr = 0,
  appliedCouponCode,
  giftWrapChargeInr = 0,
  deliveryChargeInr,
  showFreeDeliveryRow = false,
  grandTotalInr,
}: PriceDetailsReceiptProps) {
  const { t } = useLanguage();
  const safeOriginal = roundInr(productPriceInr);
  const safeProductDiscount = roundInr(productDiscountInr);
  const safeCouponDiscount = roundInr(couponDiscountInr);
  const totalDiscountInr = Math.max(0, safeProductDiscount + safeCouponDiscount);
  const productDiscountPercent = calculateDiscountPercent(
    safeOriginal,
    Math.max(0, safeOriginal - safeProductDiscount),
  );
  const totalDiscountPercent = calculateDiscountPercent(
    safeOriginal,
    Math.max(0, safeOriginal - totalDiscountInr),
  );

  return (
    <div className="gk-receipt-paper-wrap">
      <div className="gk-receipt-paper px-4 pb-5 pt-5">
        {/* Receipt Header */}
        <div className="flex items-center gap-2 border-b border-dashed border-[#DFCCF7] pb-2.5">
          <ReceiptText
            aria-hidden="true"
            className="h-[19px] w-[19px] shrink-0 text-[#891AB8] stroke-[2]"
          />
          <h2 className="text-[15.5px] font-extrabold text-[#2B0B4E]">
            {t('priceDetails')}{' '}
            <span className="font-semibold text-[#665082]">
              ({itemCount} {itemCount === 1 ? t('item') : t('items')})
            </span>
          </h2>
        </div>

        {/* Receipt Line Items */}
        <dl className="mt-3 space-y-2 text-[14px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="font-medium text-[#2B0B4E]">{t('productPrice')}</dt>
            <dd className="font-bold tabular-nums text-[#2B0B4E]">
              {formatInr(productPriceInr)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2">
            <dt className="font-semibold text-[#16A34A]">
              {t('productDiscount')}
              {productDiscountPercent > 0 ? ` (${productDiscountPercent}%)` : ''}
            </dt>
            <dd className="font-bold tabular-nums text-[#16A34A]">
              - {formatInr(safeProductDiscount)}
            </dd>
          </div>

          {safeCouponDiscount > 0 && (
            <div className="flex items-center justify-between gap-2">
              <dt className="font-semibold text-[#16A34A]">
                {t('couponDiscount')}
                {appliedCouponCode ? ` (${appliedCouponCode})` : ''}
              </dt>
              <dd className="font-bold tabular-nums text-[#16A34A]">
                - {formatInr(safeCouponDiscount)}
              </dd>
            </div>
          )}

          {giftWrapChargeInr > 0 && (
            <div className="flex items-center justify-between gap-2">
              <dt className="font-medium text-[#2B0B4E]">Gift Wrap</dt>
              <dd className="font-bold tabular-nums text-[#2B0B4E]">
                + {formatInr(giftWrapChargeInr)}
              </dd>
            </div>
          )}

          {typeof deliveryChargeInr === 'number' && deliveryChargeInr > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <dt className="font-medium text-[#2B0B4E]">
                {t('deliveryCharge')}
              </dt>
              <dd className="font-bold tabular-nums text-[#2B0B4E]">
                + {formatInr(deliveryChargeInr)}
              </dd>
            </div>
          ) : (
            showFreeDeliveryRow && (
              <div className="flex items-center justify-between gap-2">
                <dt className="font-medium text-[#2B0B4E]">
                  {t('deliveryCharge')}
                </dt>
                <dd className="font-bold text-[#16A34A]">{t('free')}</dd>
              </div>
            )
          )}
        </dl>

        {/* Dotted Receipt Perforation Line */}
        <div className="my-3 border-t border-dashed border-[#DFCCF7]" />

        {/* Purple-Pink Highlighted Grand Total Strip */}
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F5EDFF] pl-3 pr-1 py-1">
          <div className="flex items-center gap-2">
            <Wallet
              aria-hidden="true"
              className="h-[18px] w-[18px] shrink-0 text-[#4C1D95] stroke-[1.9]"
            />
            <span className="text-[15px] font-extrabold text-[#2B0B4E]">
              {t('grandTotal')}
            </span>
          </div>
          <span className="rounded-lg bg-[#FFDCEB] px-3.5 py-1 text-[18px] font-extrabold leading-tight tabular-nums text-[#E50F6B]">
            {formatInr(grandTotalInr)}
          </span>
        </div>

        {/* Total Discount Savings Banner directly below Grand Total */}
        {totalDiscountInr > 0 && (
          <div className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-[#DCFCE7] px-3 py-1.5 text-[12px] font-bold text-[#15803D]">
            <BadgePercent
              aria-hidden="true"
              className="h-[17px] w-[17px] shrink-0 fill-[#16A34A] text-white"
            />
            <span>
              You Save: {formatInr(totalDiscountInr)}
              {totalDiscountPercent > 0 ? ` (${totalDiscountPercent}% OFF)` : ''}
            </span>
          </div>
        )}

        {/* Receipt Barcode & Thank You Note */}
        <div className="mt-3.5 text-center">
          <ReceiptBarcodeSvg />
          <p className="mt-2 inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-[#4D3B63]">
            <Heart
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#FF2E7E] stroke-[2]"
            />
            <span>Thank you for shopping with GiftKart!</span>
            <Heart
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#FF2E7E] stroke-[2]"
            />
          </p>
        </div>
      </div>
    </div>
  );
}
