/**
 * Reference-matched icons and button style constants for GiftKart's
 * Continue / Proceed / Checkout and Place Order buttons across Mobile & Desktop.
 */

export const CONTINUE_ACTION_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-[#960D7E] bg-white px-5 font-bold tracking-[-0.01em] text-[#960D7E] whitespace-nowrap transition-colors duration-150 hover:bg-[#FDF4FB] active:scale-[0.985] active:bg-[#FAEBF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/35 disabled:cursor-not-allowed disabled:opacity-50';

export const PLACE_ORDER_ACTION_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-[#960D7E] px-5 font-bold tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 hover:bg-[#800A6B] active:scale-[0.985] active:bg-[#6E085C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/45 disabled:cursor-not-allowed disabled:opacity-50';

export function ContinueArrowIcon({ className = 'h-[19px] w-[19px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="2.5"
        y="3.5"
        width="19"
        height="17"
        rx="4.2"
        stroke="currentColor"
        strokeWidth="1.9"
      />
      <path
        d="M7.5 12H16.2"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
      <path
        d="M12.8 8.6L16.3 12L12.8 15.4"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlaceOrderBagIcon({ className = 'h-[19px] w-[19px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M8.5 8.5V7.1C8.5 5.15 10.07 3.6 12 3.6C13.93 3.6 15.5 5.15 15.5 7.1V8.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.45 8.2H17.55C18.62 8.2 19.52 9.01 19.63 10.07L20.47 18.25C20.6 19.55 19.58 20.7 18.27 20.7H5.73C4.42 20.7 3.4 19.55 3.53 18.25L4.37 10.07C4.48 9.01 5.38 8.2 6.45 8.2ZM12 18.05C12 18.05 15.65 15.65 15.65 13.15C15.65 11.96 14.72 11.05 13.62 11.05C12.92 11.05 12.33 11.42 12 11.98C11.67 11.42 11.08 11.05 10.38 11.05C9.28 11.05 8.35 11.96 8.35 13.15C8.35 15.65 12 18.05 12 18.05Z"
        fill="currentColor"
      />
    </svg>
  );
}
