import { useState } from 'react';
import { Gift } from 'lucide-react';
import { BRAND_ASSETS } from '../../config/appConfig';
import { useStoreSettings } from '../../hooks/useStoreData';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
}

export function BrandLogo({
  size = 'md',
  showTagline = false,
  inverted = false,
}: BrandLogoProps) {
  const { data: settings } = useStoreSettings();
  const [imgFailed, setImgFailed] = useState(false);

  const logoSrc = settings?.logoUrl?.trim() || BRAND_ASSETS.logo;
  const storeName = settings?.storeName?.trim() || 'GiftKart';
  const tagline = settings?.tagline?.trim() || 'Gift For Every Occasion';

  const heightClass =
    size === 'sm' ? 'h-9 sm:h-10' : size === 'lg' ? 'h-14' : 'h-11 sm:h-12';

  if (inverted) {
    const isGiftKart = storeName.toLowerCase() === 'giftkart';
    return (
      <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-[0_4px_14px_rgba(255,77,141,0.45)] ring-1 ring-white/25"
          style={{ background: 'linear-gradient(135deg, #FF4D8D 0%, #9B23EA 100%)' }}
        >
          <Gift className="h-[18px] w-[18px] stroke-[2.2]" />
        </span>
        <span className="flex flex-col leading-none">
          <span className="text-[19px] font-black tracking-tight text-white">
            {isGiftKart ? (
              <>
                Gift<span className="text-[#FF6DA3]">Kart</span>
              </>
            ) : (
              storeName
            )}
          </span>
          <span className="mt-[2px] text-[8.5px] font-semibold tracking-wide text-[#EBD8FF]">
            Gift For Every Occasion
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-start whitespace-nowrap shrink-0">
      {!imgFailed ? (
        <img
          src={logoSrc}
          alt={`${storeName} — ${tagline}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${heightClass} w-auto max-w-[200px] object-contain select-none`}
        />
      ) : (
        <span className="inline-flex items-center gap-2">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
            style={{ background: 'linear-gradient(135deg, #6A11CB 0%, #FF4D8D 100%)' }}
          >
            <Gift className="h-4 w-4" />
          </span>
          <span className="flex flex-col">
            <span className="text-xl font-extrabold leading-none tracking-tight text-[#6A11CB]">
              {storeName}
            </span>
            {showTagline && (
              <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-[#6A11CB]/80">
                {tagline}
              </span>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
