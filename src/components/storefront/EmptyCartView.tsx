import { Link } from 'react-router-dom';
import { ShoppingCart } from 'lucide-react';
import { SafeIllustration } from '../ui/SafeIllustration';

interface EmptyCartViewProps {
  compact?: boolean;
  to?: string;
  onAction?: () => void;
}

const EMPTY_CART_ILLUSTRATION_SRC =
  '/assets/aistudio/Shopping_Cart_Stroll_with_Cat_bb6fb74d.webp';

/**
 * Clean, responsive Empty Cart state shared across Mobile Cart, Desktop Cart,
 * Cart Drawer, and Empty Checkout Guard.
 */
export function EmptyCartView({
  compact = false,
  to = '/shop',
  onAction,
}: EmptyCartViewProps) {
  return (
    <div
      className={`flex w-full flex-col items-center justify-center text-center ${
        compact ? 'px-4 py-6' : 'px-5 py-8 sm:py-12'
      }`}
    >
      <div
        className={`flex items-center justify-center ${
          compact
            ? 'h-[168px] w-[168px]'
            : 'h-[216px] w-[216px] sm:h-[248px] sm:w-[248px]'
        }`}
      >
        <SafeIllustration
          src={EMPTY_CART_ILLUSTRATION_SRC}
          alt="Empty shopping cart illustration"
          FallbackIcon={ShoppingCart}
          width={1187}
          height={1326}
          className="h-full w-full select-none object-contain"
          fallbackClassName={compact ? 'h-24 w-24' : 'h-28 w-28 sm:h-32 sm:w-32'}
        />
      </div>

      <h2
        className={`font-extrabold tracking-[-0.015em] text-[#1E1035] ${
          compact
            ? 'mt-3 text-[17px]'
            : 'mt-4 text-[19px] sm:text-[22px]'
        }`}
      >
        Your cart is empty
      </h2>

      <p
        className={`leading-[1.55] text-[#6B5B7E] ${
          compact
            ? 'mt-1.5 max-w-[260px] text-[12.5px]'
            : 'mt-2 max-w-[290px] text-[13.5px] sm:max-w-[340px] sm:text-[14px]'
        }`}
      >
        Just relax, let us help you find some first-class products
      </p>

      <Link
        to={to}
        onClick={onAction}
        className={`inline-flex items-center justify-center rounded-[10px] bg-[#960D7E] font-bold tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 hover:bg-[#800A6B] active:scale-[0.985] active:bg-[#6E085C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/45 ${
          compact
            ? 'mt-5 h-[42px] min-w-[172px] px-6 text-[13.5px]'
            : 'mt-6 h-[46px] min-w-[200px] px-7 text-[15px]'
        }`}
      >
        Start Shopping
      </Link>
    </div>
  );
}
