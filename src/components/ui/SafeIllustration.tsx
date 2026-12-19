import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

interface SafeIllustrationProps {
  src: string;
  alt: string;
  FallbackIcon: LucideIcon;
  className?: string;
  fallbackClassName?: string;
  width?: number;
  height?: number;
  decoding?: 'async' | 'sync' | 'auto';
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}

/**
 * Renders the provided illustration image when available, and gracefully falls
 * back to a GiftKart-branded icon badge if the static asset is absent/unavailable
 * so broken image icons never appear in the UI.
 */
export function SafeIllustration({
  src,
  alt,
  FallbackIcon,
  className = '',
  fallbackClassName = 'h-24 w-24',
  width,
  height,
  decoding = 'async',
  referrerPolicy = 'no-referrer',
}: SafeIllustrationProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`mx-auto flex items-center justify-center rounded-3xl border border-[#EBD8FF] bg-gradient-to-br from-[#F7EEFF] via-[#FDF4FF] to-[#FFEAF3] text-[#6A11CB] shadow-[0_10px_26px_-14px_rgba(106,17,203,0.28)] ${fallbackClassName}`}
      >
        <FallbackIcon className="h-[46%] w-[46%] stroke-[1.75]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      decoding={decoding}
      referrerPolicy={referrerPolicy}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
