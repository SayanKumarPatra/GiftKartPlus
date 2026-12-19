import { Package } from 'lucide-react';
import { SafeIllustration } from '../ui/SafeIllustration';

const EMPTY_ORDERS_ILLUSTRATION_SRC =
  '/assets/aistudio/No_Orders_True_Transparent_7f5249ad.webp';

/**
 * Clean, responsive My Orders Empty State shared across Mobile and Desktop.
 * Displays strictly the illustration, heading, and description on a pure white surface.
 */
export function EmptyOrdersView() {
  return (
    <section
      aria-label="No Orders Yet"
      className="flex w-full flex-col items-center justify-center bg-white px-5 py-10 text-center sm:px-8 sm:py-14"
    >
      <div className="flex w-full max-w-[272px] items-center justify-center sm:max-w-[332px]">
        <SafeIllustration
          src={EMPTY_ORDERS_ILLUSTRATION_SRC}
          alt="No orders yet illustration"
          FallbackIcon={Package}
          width={1199}
          height={834}
          className="h-auto w-full select-none object-contain"
          fallbackClassName="h-28 w-28 sm:h-32 sm:w-32"
        />
      </div>

      <h1 className="mt-5 font-display text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-[#2B0B4E] sm:mt-6 sm:text-[28px]">
        No Orders Yet!
      </h1>

      <p className="mt-2.5 max-w-[310px] text-[14px] leading-[1.6] text-[#635178] sm:max-w-[400px] sm:text-[15.5px]">
        You haven’t placed any orders yet. Start shopping now and get your
        favorite gifts delivered to you!
      </p>
    </section>
  );
}
