/**
 * Shared reference-matched button styles and icons for GiftKart's
 * Sign In, Forgot Password, and Create Account pages across Mobile & Desktop.
 */

export const AUTH_PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-[#960D7E] px-3 font-bold tracking-[-0.01em] text-white whitespace-nowrap transition-colors duration-150 hover:bg-[#800A6B] active:scale-[0.985] active:bg-[#6E085C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/45 disabled:cursor-not-allowed disabled:opacity-60';

export const AUTH_SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-[#960D7E] bg-white px-3 font-bold tracking-[-0.01em] text-[#960D7E] whitespace-nowrap transition-colors duration-150 hover:bg-[#FDF4FB] active:scale-[0.985] active:bg-[#FAEBF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#960D7E]/35 disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Crisp white double-forward arrow triangles (▶▶) matching the reference
 * Send Reset Link and Create Account primary buttons.
 */
export function AuthDoubleForwardIcon({
  className = 'h-[16px] w-[18px]',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 22 18"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M2.2 2.4C2.2 1.65 3.02 1.2 3.66 1.6L11.1 6.32C11.68 6.69 11.68 7.53 11.1 7.9L3.66 12.62C3.02 13.02 2.2 12.57 2.2 11.82V2.4Z"
        transform="translate(0 1.9)"
        fill="currentColor"
      />
      <path
        d="M10.4 2.4C10.4 1.65 11.22 1.2 11.86 1.6L19.3 6.32C19.88 6.69 19.88 7.53 19.3 7.9L11.86 12.62C11.22 13.02 10.4 12.57 10.4 11.82V2.4Z"
        transform="translate(0 1.9)"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Official multi-color Google G icon presented inside a crisp white circular badge
 * for solid purple-magenta "Continue with Google" buttons.
 */
export function GoogleBadgeIcon({
  className = 'h-[22px] w-[22px]',
}: {
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-[68%] w-[68%]">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3.01c-1.08.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.25 14.26a7.2 7.2 0 0 1 0-4.52v-3.1H1.25a12 12 0 0 0 0 10.72l4-3.1Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.64l4 3.1C6.2 6.89 8.86 4.77 12 4.77Z"
        />
      </svg>
    </span>
  );
}
