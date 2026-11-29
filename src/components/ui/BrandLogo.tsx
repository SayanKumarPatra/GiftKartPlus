import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { BRAND_ASSETS } from '../../config/appConfig';
import { useStoreSettings } from '../../hooks/useStoreData';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
}

export function BrandLogo({
  size = 'md',
  showTagline = false,
  inverted = false,
}: BrandLogoProps) {
  const { data: settings } = useStoreSettings();
  const customLogoUrl = settings?.logoUrl?.trim() || '';
  const defaultOfficialLogo = BRAND_ASSETS.logo;

  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);

  // Reset image fallback cleanly whenever store settings logoUrl changes
  useEffect(() => {
    setFallbackStage(0);
  }, [customLogoUrl]);

  const activeSrc =
    fallbackStage === 0 && customLogoUrl
      ? customLogoUrl
      : fallbackStage <= 1
        ? defaultOfficialLogo
        : '';

  const storeName = settings?.storeName?.trim() || 'GiftKart';
  const tagline = settings?.tagline?.trim() || 'Har Gift Mein Ek Kahani.';

  const heightClass =
    size === 'xs'
      ? 'h-6'
      : size === 'sm'
        ? inverted
          ? 'h-8 sm:h-9'
          : 'h-9 sm:h-10'
        : size === 'lg'
          ? 'h-14'
          : 'h-11 sm:h-12';

  function handleImageError() {
    if (fallbackStage === 0 && customLogoUrl && customLogoUrl !== defaultOfficialLogo) {
      setFallbackStage(1);
    } else {
      setFallbackStage(2);
    }
  }

  return (
    <span className="inline-flex flex-col items-start whitespace-nowrap shrink-0">
      {activeSrc ? (
        <span
          className={
            inverted
              ? 'inline-flex items-center rounded-xl bg-white/95 px-2 py-1 shadow-[0_4px_14px_-4px_rgba(18,3,42,0.45)] ring-1 ring-white/80'
              : 'inline-flex items-center'
          }
        >
          <img
            src={activeSrc}
            alt={`${storeName} — ${tagline}`}
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className={`${heightClass} w-auto max-w-[200px] object-contain select-none`}
          />
        </span>
      ) : (
        <span className="inline-flex items-center gap-2">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
            style={{ background: 'linear-gradient(135deg, #6A11CB 0%, #FF4D8D 100%)' }}
          >
            <Gift className="h-4 w-4" />
          </span>
          <span className="flex flex-col">
            <span
              className={`text-xl font-extrabold leading-none tracking-tight ${
                inverted ? 'text-white' : 'text-[#6A11CB]'
              }`}
            >
              {storeName}
            </span>
            {showTagline && (
              <span
                className={`mt-0.5 text-[10px] font-semibold tracking-wide ${
                  inverted ? 'text-[#EBD8FF]' : 'text-[#6A11CB]/80'
                }`}
              >
                {tagline}
              </span>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
