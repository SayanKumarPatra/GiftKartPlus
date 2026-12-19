import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { SafeIllustration } from '../ui/SafeIllustration';

const EMPTY_WISHLIST_ILLUSTRATION_SRC =
  '/assets/aistudio/ChatGPT_Image_Dec_4__2026__07_22_50_PM_941d0660.webp';

/**
 * Clean, responsive Wishlist Empty State shared across Mobile and Desktop.
 * Preserves the exact attached illustration on a pure white surface with
 * Heading, Description, and Start Shopping action button.
 */
export function EmptyWishlistView() {
  return (
    <section
      aria-label="No Items in Wishlist Yet"
      className="flex min-h-[calc(100dvh-210px)] w-full flex-col items-center justify-center bg-white px-5 py-8 text-center sm:min-h-[480px] sm:px-8 sm:py-12"
    >
      <div className="flex w-full max-w-[300px] items-center justify-center sm:max-w-[380px]">
        <SafeIllustration
          src={EMPTY_WISHLIST_ILLUSTRATION_SRC}
          alt="My Wishlist empty state illustration"
          FallbackIcon={Heart}
          width={1086}
          height={564}
          className="h-auto w-full select-none object-contain"
          fallbackClassName="h-28 w-28 sm:h-32 sm:w-32"
        />
      </div>

      <h1 className="mt-5 font-display text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-[#2B0B4E] sm:mt-6 sm:text-[26px]">
        No Items in Wishlist Yet!
      </h1>

      <p className="mt-2.5 max-w-[310px] text-[13.5px] leading-[1.6] text-[#635178] sm:max-w-[390px] sm:text-[15px]">
        Tap the ♡ icon on any product to add it to your wishlist and save it for
        later.
      </p>

      <Link
        to="/shop"
        className="mt-6 inline-flex h-[46px] min-w-[200px] items-center justify-center rounded-[10px] bg-[#960D7E] px-7 text-[15px] font-bold tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 hover:bg-[#800A6B] active:scale-[0.985] active:bg-[#6E085C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/45"
      >
        Start Shopping
      </Link>
    </section>
  );
}
