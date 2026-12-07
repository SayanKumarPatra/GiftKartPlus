import { ArrowDown } from 'lucide-react';
import { formatInr } from '../../utils/format';
import { calculateItemPricing } from '../../utils/pricing';

export type ProductPriceSize = 'xs' | 'sm' | 'md' | 'lg';

interface ProductPriceProps {
  priceInr: number;
  compareAtPriceInr?: number | null;
  size?: ProductPriceSize;
  showSavings?: boolean;
  className?: string;
}

const SIZE_STYLES: Record<
  ProductPriceSize,
  {
    wrapper: string;
    arrow: string;
    discount: string;
    mrp: string;
    price: string;
    savings: string;
  }
> = {
  xs: {
    wrapper: 'gap-x-1 gap-y-0.5',
    arrow: 'h-2.5 w-2.5 stroke-[3.1]',
    discount: 'text-[10.5px] font-extrabold',
    mrp: 'text-[10.5px] font-semibold',
    price: 'text-[13.5px] font-extrabold',
    savings: 'text-[10.5px] font-bold',
  },
  sm: {
    wrapper: 'gap-x-1.5 gap-y-0.5',
    arrow: 'h-3 w-3 stroke-[3]',
    discount: 'text-[11px] font-extrabold min-[375px]:text-[11.5px] lg:text-[12px]',
    mrp: 'text-[11px] font-semibold min-[375px]:text-[11.5px] lg:text-[12px]',
    price: 'text-[14px] font-black min-[375px]:text-[14.5px] lg:text-[16px]',
    savings: 'text-[11.5px] font-bold',
  },
  md: {
    wrapper: 'gap-x-2 gap-y-1',
    arrow: 'h-3.5 w-3.5 stroke-[3]',
    discount: 'text-[13.5px] font-extrabold',
    mrp: 'text-[14.5px] font-semibold',
    price: 'text-[22px] font-black tracking-[-0.02em]',
    savings: 'text-[12.5px] font-bold',
  },
  lg: {
    wrapper: 'gap-x-2.5 gap-y-1',
    arrow: 'h-4 w-4 stroke-[3]',
    discount: 'text-[15px] font-extrabold',
    mrp: 'text-[16px] font-semibold',
    price: 'text-[28px] font-black tracking-[-0.02em]',
    savings: 'text-[13px] font-bold',
  },
};

/**
 * Unified GiftKart product price display used consistently across
 * Homepage, Categories, Product Cards, Wishlist, Cart, Search, and Product Details.
 *
 * Format: ↓ 30%  ₹70  ₹49 (+ optional You Save: ₹21 on Product Detail views)
 */
export function ProductPrice({
  priceInr,
  compareAtPriceInr,
  size = 'sm',
  showSavings = false,
  className = '',
}: ProductPriceProps) {
  const pricing = calculateItemPricing({
    sellingUnitPriceInr: priceInr,
    originalUnitPriceInr: compareAtPriceInr,
    quantity: 1,
  });

  const s = SIZE_STYLES[size];

  return (
    <div
      className={`inline-flex flex-wrap items-baseline leading-none ${s.wrapper} ${className}`}
    >
      {pricing.discountPercent > 0 && (
        <span
          className={`inline-flex items-center gap-[1px] leading-none text-[#008C1E] tabular-nums ${s.discount}`}
        >
          <ArrowDown className={`shrink-0 ${s.arrow}`} aria-hidden="true" />
          <span>{pricing.discountPercent}%</span>
        </span>
      )}

      {pricing.hasDiscount && (
        <span
          className={`leading-none text-[#8E8899] line-through tabular-nums ${s.mrp}`}
        >
          {formatInr(pricing.originalUnitPriceInr)}
        </span>
      )}

      <span className={`leading-none text-[#FF0F7B] tabular-nums ${s.price}`}>
        {formatInr(pricing.sellingUnitPriceInr)}
      </span>

      {showSavings && pricing.hasDiscount && (
        <span
          className={`w-full pt-0.5 leading-snug text-[#008C1E] tabular-nums ${s.savings}`}
        >
          You Save: {formatInr(pricing.unitDiscountInr)} ({pricing.discountPercent}% OFF)
        </span>
      )}
    </div>
  );
}
