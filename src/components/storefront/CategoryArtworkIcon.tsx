import { useId } from 'react';

interface CategoryArtworkIconProps {
  slug: string;
  categoryId?: string;
  className?: string;
}

type CanonicalIconKey =
  | 'all-gifts'
  | 'photo-frame'
  | 'coffee-mugs'
  | 't-shirt-prints'
  | 'home-decor'
  | 'hand-made'
  | 'keychain'
  | 'gifts-bag-box'
  | 'led-lighting'
  | 'pvc-card';

function resolveIconKey(slug: string, categoryId?: string): CanonicalIconKey {
  const s = `${slug} ${categoryId ?? ''}`.toLowerCase();
  if (s.includes('photo-frame') || s.includes('frame')) return 'photo-frame';
  if (s.includes('coffee') || s.includes('mug')) return 'coffee-mugs';
  if (s.includes('t-shirt') || s.includes('tshirt') || s.includes('shirt')) {
    return 't-shirt-prints';
  }
  if (s.includes('home-decor') || s.includes('decor')) return 'home-decor';
  if (s.includes('hand-made') || s.includes('handmade') || s.includes('craft')) {
    return 'hand-made';
  }
  if (s.includes('keychain') || s.includes('key-chain')) return 'keychain';
  if (s.includes('bag') || s.includes('box') || s.includes('hamper')) {
    return 'gifts-bag-box';
  }
  if (s.includes('led') || s.includes('light') || s.includes('lamp')) {
    return 'led-lighting';
  }
  if (s.includes('pvc') || s.includes('card')) return 'pvc-card';
  return 'all-gifts';
}

/**
 * High-craft, glossy multi-layered category illustrations styled in GiftKart's
 * purple-magenta-pink & warm-gold palette to match the reference sidebar icons.
 */
export function CategoryArtworkIcon({
  slug,
  categoryId,
  className = 'h-9 w-9',
}: CategoryArtworkIconProps) {
  const uid = useId().replace(/:/g, '');
  const key = resolveIconKey(slug, categoryId);

  switch (key) {
    case 'all-gifts':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-box`} x1="8" y1="20" x2="40" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF3D8B" />
              <stop offset="55%" stopColor="#E61568" />
              <stop offset="100%" stopColor="#B80C56" />
            </linearGradient>
            <linearGradient id={`${uid}-lid`} x1="6" y1="15" x2="42" y2="23" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF5CA0" />
              <stop offset="100%" stopColor="#D81367" />
            </linearGradient>
            <linearGradient id={`${uid}-rib`} x1="20" y1="14" x2="28" y2="43" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE169" />
              <stop offset="55%" stopColor="#FFB703" />
              <stop offset="100%" stopColor="#F48C06" />
            </linearGradient>
            <linearGradient id={`${uid}-bow`} x1="14" y1="6" x2="34" y2="17" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF6B9D" />
              <stop offset="100%" stopColor="#D6125E" />
            </linearGradient>
          </defs>
          {/* Ribbon Bow Loops */}
          <path
            d="M23.5 15.5C18.5 15.5 12.2 13.6 12.6 9.5C13 6.2 17.5 6.4 20.6 9.3C22.2 10.8 23.3 13 24 15.2"
            fill={`url(#${uid}-bow)`}
            stroke="#5D0E75"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M24.5 15.5C29.5 15.5 35.8 13.6 35.4 9.5C35 6.2 30.5 6.4 27.4 9.3C25.8 10.8 24.7 13 24 15.2"
            fill={`url(#${uid}-bow)`}
            stroke="#5D0E75"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Gift Box Body */}
          <rect
            x="9.5"
            y="22.5"
            width="29"
            height="19.5"
            rx="3.2"
            fill={`url(#${uid}-box)`}
            stroke="#5D0E75"
            strokeWidth="1.6"
          />
          {/* Subtle Top Shadow Under Lid */}
          <rect x="10.3" y="23.2" width="27.4" height="2.6" fill="#7D0840" opacity="0.24" />
          {/* Gift Box Lid */}
          <rect
            x="7"
            y="15.5"
            width="34"
            height="7.5"
            rx="2.6"
            fill={`url(#${uid}-lid)`}
            stroke="#5D0E75"
            strokeWidth="1.6"
          />
          {/* Vertical Golden Ribbon */}
          <rect
            x="20.6"
            y="15.6"
            width="6.8"
            height="26.3"
            fill={`url(#${uid}-rib)`}
            stroke="#5D0E75"
            strokeWidth="1.4"
          />
          {/* Horizontal Golden Ribbon Accent on Body */}
          <rect
            x="10.3"
            y="30.2"
            width="27.4"
            height="4"
            fill={`url(#${uid}-rib)`}
            opacity="0.95"
          />
          <rect x="21.3" y="16.3" width="5.4" height="24.9" fill={`url(#${uid}-rib)`} />
          {/* Glossy Highlight */}
          <path d="M12.5 26.2V38.2" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.32" />
          {/* Bow Center Knot */}
          <circle cx="24" cy="15.2" r="2.7" fill="#FFD166" stroke="#5D0E75" strokeWidth="1.5" />
        </svg>
      );

    case 'photo-frame':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-fr`} x1="5" y1="10" x2="43" y2="39" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF5FA2" />
              <stop offset="55%" stopColor="#D91B7A" />
              <stop offset="100%" stopColor="#94116F" />
            </linearGradient>
            <linearGradient id={`${uid}-bg`} x1="10" y1="14" x2="38" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF5FA" />
              <stop offset="100%" stopColor="#F5E4FF" />
            </linearGradient>
            <clipPath id={`${uid}-clip`}>
              <rect x="10.5" y="14.5" width="27" height="19" rx="1.6" />
            </clipPath>
          </defs>
          {/* Outer Beveled Pink Frame */}
          <rect
            x="5.5"
            y="9.5"
            width="37"
            height="29"
            rx="3.6"
            fill={`url(#${uid}-fr)`}
            stroke="#510E70"
            strokeWidth="1.7"
          />
          {/* Inner White Mat */}
          <rect
            x="9"
            y="13"
            width="30"
            height="22"
            rx="2"
            fill="#FFFFFF"
            stroke="#7A1862"
            strokeWidth="1"
          />
          {/* Portrait Scene Inside */}
          <g clipPath={`url(#${uid}-clip)`}>
            <rect x="10.5" y="14.5" width="27" height="19" fill={`url(#${uid}-bg)`} />
            {/* Left Person (Father) */}
            <path d="M11.5 34.5C11.5 29.8 14 27.6 17 27.6C20 27.6 22.3 29.8 22.3 34.5Z" fill="#7C2AE8" />
            <circle cx="17" cy="22.8" r="3.2" fill="#FFCAA8" stroke="#5E2B2B" strokeWidth="0.7" />
            <path d="M13.8 22.4C13.9 19.8 15.6 18.8 17.2 19C18.9 19.1 20.1 20.1 20.2 22.2C19.2 21.1 17.5 20.7 15.8 21.2C14.9 21.4 14.3 21.9 13.8 22.4Z" fill="#2F1836" />
            {/* Right Person (Mother) */}
            <path d="M25.6 34.5C25.6 29.8 28 27.6 31 27.6C34 27.6 36.5 29.8 36.5 34.5Z" fill="#EC287C" />
            <path d="M27.3 22.5C27.3 19.6 29 18.4 31 18.4C33 18.4 34.7 19.6 34.7 22.5V26.4C33.8 26.9 28.2 26.9 27.3 26.4V22.5Z" fill="#2F1836" />
            <circle cx="31" cy="22.9" r="3" fill="#FFCAA8" stroke="#5E2B2B" strokeWidth="0.7" />
            {/* Center Child */}
            <path d="M19.5 34.5C19.5 30.8 21.5 29 24 29C26.5 29 28.5 30.8 28.5 34.5Z" fill="#FF9F1C" />
            <circle cx="24" cy="25.2" r="2.8" fill="#FFD1B3" stroke="#5E2B2B" strokeWidth="0.7" />
            <path d="M21.2 24.8C21.4 22.5 22.8 21.7 24.2 21.8C25.6 21.9 26.7 22.8 26.8 24.7C25.8 23.7 23.8 23.4 21.2 24.8Z" fill="#3B1E42" />
            {/* Tiny smiles */}
            <path d="M16.1 23.8C16.6 24.3 17.4 24.3 17.9 23.8" stroke="#6E2D3B" strokeWidth="0.7" strokeLinecap="round" />
            <path d="M23.2 26.1C23.6 26.6 24.4 26.6 24.8 26.1" stroke="#6E2D3B" strokeWidth="0.7" strokeLinecap="round" />
            <path d="M30.2 23.9C30.6 24.4 31.4 24.4 31.8 23.9" stroke="#6E2D3B" strokeWidth="0.7" strokeLinecap="round" />
          </g>
          {/* Frame Corner Specular Accent */}
          <path d="M7.5 11.5H15.5" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
        </svg>
      );

    case 'coffee-mugs':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-mug`} x1="9" y1="14" x2="34" y2="39" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE1F1" />
              <stop offset="52%" stopColor="#F5A8D6" />
              <stop offset="100%" stopColor="#D764B5" />
            </linearGradient>
            <linearGradient id={`${uid}-rim`} x1="10" y1="12" x2="33" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF5FA" />
              <stop offset="100%" stopColor="#E9C2F2" />
            </linearGradient>
            <linearGradient id={`${uid}-hrt`} x1="17" y1="22" x2="26" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF3D8B" />
              <stop offset="100%" stopColor="#C10E62" />
            </linearGradient>
          </defs>
          {/* Mug Handle */}
          <path
            d="M32.5 19.5H36C39.2 19.5 41.3 21.8 41.3 25.1C41.3 28.4 39.2 30.8 36 30.8H32.5"
            stroke="#5A1084"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
          <path
            d="M32.5 19.5H36C38.6 19.5 40.3 21.5 40.3 25.1C40.3 28.6 38.6 30.8 36 30.8H32.5"
            stroke="#F493CB"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Mug Body */}
          <path
            d="M10 15.8C10 14.3 15.1 13 21.5 13C27.9 13 33 14.3 33 15.8V32.5C33 36.4 29.8 39.2 25.8 39.2H17.2C13.2 39.2 10 36.4 10 32.5V15.8Z"
            fill={`url(#${uid}-mug)`}
            stroke="#5A1084"
            strokeWidth="1.7"
          />
          {/* Top Rim Ellipse */}
          <ellipse
            cx="21.5"
            cy="15.8"
            rx="11.4"
            ry="3.1"
            fill={`url(#${uid}-rim)`}
            stroke="#5A1084"
            strokeWidth="1.5"
          />
          {/* Inner Coffee Surface */}
          <ellipse cx="21.5" cy="16.1" rx="8.3" ry="1.6" fill="#C485C9" opacity="0.45" />
          {/* Glossy Highlight */}
          <path d="M13.2 21.5V33.2" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" opacity="0.55" />
          {/* Center Heart Emblem */}
          <path
            d="M21.5 32.6C21.5 32.6 15.8 29.1 15.8 25.2C15.8 23.2 17.3 21.8 19.1 21.8C20.2 21.8 21.1 22.4 21.5 23.3C21.9 22.4 22.8 21.8 23.9 21.8C25.7 21.8 27.2 23.2 27.2 25.2C27.2 29.1 21.5 32.6 21.5 32.6Z"
            fill={`url(#${uid}-hrt)`}
            stroke="#5A1084"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 't-shirt-prints':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-tee`} x1="10" y1="10" x2="38" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="70%" stopColor="#F9F4FF" />
              <stop offset="100%" stopColor="#ECE0FC" />
            </linearGradient>
          </defs>
          {/* Crew-Neck T-Shirt Body */}
          <path
            d="M17.2 10.5L11.2 12.8L6.5 20.2L12.2 23.8L14.5 20.5V38.5C14.5 39.6 15.4 40.5 16.5 40.5H31.5C32.6 40.5 33.5 39.6 33.5 38.5V20.5L35.8 23.8L41.5 20.2L36.8 12.8L30.8 10.5C29.4 13.4 26.8 14.8 24 14.8C21.2 14.8 18.6 13.4 17.2 10.5Z"
            fill={`url(#${uid}-tee)`}
            stroke="#6415A6"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Inner Neck Collar Depth */}
          <path
            d="M17.5 10.7C19.3 12.3 21.5 13 24 13C26.5 13 28.7 12.3 30.5 10.7"
            stroke="#A87CE3"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Subtle Shoulder & Hem Accents */}
          <path d="M16.5 37.6H31.5" stroke="#D9C3F7" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M14.5 20.5L15.6 17.6" stroke="#CDB2F4" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M33.5 20.5L32.4 17.6" stroke="#CDB2F4" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );

    case 'home-decor':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-shade`} x1="12" y1="10" x2="36" y2="27" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE66D" />
              <stop offset="55%" stopColor="#FFB703" />
              <stop offset="100%" stopColor="#F48C06" />
            </linearGradient>
            <linearGradient id={`${uid}-glow`} x1="24" y1="26" x2="24" y2="35" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE066" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FFE066" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-base`} x1="16" y1="36" x2="32" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFCA3A" />
              <stop offset="100%" stopColor="#E07A00" />
            </linearGradient>
          </defs>
          {/* Soft Warm Light Glow Below Shade */}
          <path d="M14 26.5H34L37 34.5H11L14 26.5Z" fill={`url(#${uid}-glow)`} />
          {/* Lamp Stem */}
          <rect
            x="22.4"
            y="26"
            width="3.2"
            height="11.5"
            fill="#F4A20C"
            stroke="#8C4200"
            strokeWidth="1.4"
          />
          {/* Pull Chain Detail */}
          <path d="M29.2 26.5V30.8" stroke="#A65200" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="29.2" cy="31.5" r="1.15" fill="#FFB703" stroke="#8C4200" strokeWidth="0.9" />
          {/* Lamp Base */}
          <path
            d="M16 40.2C16 38 18.8 36.8 24 36.8C29.2 36.8 32 38 32 40.2C32 41 31.3 41.5 30.5 41.5H17.5C16.7 41.5 16 41 16 40.2Z"
            fill={`url(#${uid}-base)`}
            stroke="#8C4200"
            strokeWidth="1.5"
          />
          {/* Lampshade */}
          <path
            d="M16.2 10.5H31.8C32.7 10.5 33.4 11.1 33.7 11.9L38.2 24.4C38.6 25.5 37.8 26.6 36.6 26.6H11.4C10.2 26.6 9.4 25.5 9.8 24.4L14.3 11.9C14.6 11.1 15.3 10.5 16.2 10.5Z"
            fill={`url(#${uid}-shade)`}
            stroke="#8C4200"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Specular Shine on Shade */}
          <path d="M16.6 13.8L13.8 23" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'hand-made':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <radialGradient id={`${uid}-yarn`} cx="38%" cy="34%" r="68%">
              <stop offset="0%" stopColor="#FF77B7" />
              <stop offset="55%" stopColor="#DF1D83" />
              <stop offset="100%" stopColor="#9B1068" />
            </radialGradient>
          </defs>
          {/* Knitting Needle Behind (Bottom-Left Tip) */}
          <path
            d="M9.5 38.5L36.8 11.2"
            stroke="#59107E"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M10.2 37.8L36.2 11.8"
            stroke="#F4A8D6"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          {/* Needle Top Bead */}
          <circle cx="37.5" cy="10.5" r="2.7" fill="#FF4D94" stroke="#59107E" strokeWidth="1.5" />
          {/* Yarn Ball */}
          <circle
            cx="24"
            cy="24.5"
            r="13.5"
            fill={`url(#${uid}-yarn)`}
            stroke="#59107E"
            strokeWidth="1.7"
          />
          {/* Layered Yarn Strands */}
          <path
            d="M13 18.8C18.2 15.5 25.8 15.8 32.5 20.2"
            stroke="#FFD2EA"
            strokeWidth="1.45"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d="M11.3 23.8C17.4 19.6 26.8 19.8 36 25.4"
            stroke="#59107E"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.7"
          />
          <path
            d="M13.5 31.2C18.5 25.8 25.4 23.2 35.4 28.8"
            stroke="#FFD2EA"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M17.4 13C22.4 18.4 25.8 26.4 25 37.2"
            stroke="#59107E"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.65"
          />
          <path
            d="M23.2 11.6C27.5 17.5 30.2 25.4 29.4 36.2"
            stroke="#FFD2EA"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.72"
          />
          {/* Loose Yarn Tail */}
          <path
            d="M27.5 37.2C31.5 39.2 35.8 39.2 38.5 36.5"
            stroke="#D91B7A"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'keychain':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-ring`} x1="23" y1="8" x2="39" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F3E8FF" />
              <stop offset="50%" stopColor="#B88CEB" />
              <stop offset="100%" stopColor="#7229B8" />
            </linearGradient>
            <linearGradient id={`${uid}-kh`} x1="9" y1="20" x2="29" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF66A8" />
              <stop offset="55%" stopColor="#E11B7E" />
              <stop offset="100%" stopColor="#A60C67" />
            </linearGradient>
          </defs>
          {/* Metallic Split Key Ring */}
          <circle
            cx="31.5"
            cy="15.5"
            r="8.2"
            stroke="#561082"
            strokeWidth="3.6"
          />
          <circle
            cx="31.5"
            cy="15.5"
            r="8.2"
            stroke={`url(#${uid}-ring)`}
            strokeWidth="1.9"
          />
          {/* Small Connector Link */}
          <path
            d="M25.6 21.4L22.5 24.5"
            stroke="#561082"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M25.6 21.4L22.5 24.5"
            stroke="#D9B8FC"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          {/* Glossy Heart Charm */}
          <path
            d="M19.5 40.5C19.5 40.5 8.5 34.1 8.5 26.6C8.5 22.8 11.4 20 14.9 20C17 20 18.7 21.1 19.5 22.7C20.3 21.1 22 20 24.1 20C27.6 20 30.5 22.8 30.5 26.6C30.5 34.1 19.5 40.5 19.5 40.5Z"
            fill={`url(#${uid}-kh)`}
            stroke="#561082"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          {/* Inner White Heart */}
          <path
            d="M19.5 34.3C19.5 34.3 14.2 31.1 14.2 27.5C14.2 25.8 15.5 24.5 17.1 24.5C18.1 24.5 19 25 19.5 25.9C20 25 20.9 24.5 21.9 24.5C23.5 24.5 24.8 25.8 24.8 27.5C24.8 31.1 19.5 34.3 19.5 34.3Z"
            fill="#FFFFFF"
          />
          {/* Subtle Gloss Curve */}
          <path d="M11.6 25.8C11.7 23.7 13.1 22.5 14.9 22.3" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'gifts-bag-box':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-bag`} x1="10" y1="16" x2="38" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF529B" />
              <stop offset="58%" stopColor="#DF1475" />
              <stop offset="100%" stopColor="#A10B5F" />
            </linearGradient>
          </defs>
          {/* Back Bag Handle */}
          <path
            d="M19 16.5V13.8C19 10.6 21.2 8.5 24 8.5C26.8 8.5 29 10.6 29 13.8V16.5"
            stroke="#9B32C4"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Bag Body */}
          <path
            d="M11.8 17.5C12 16.3 13 15.5 14.2 15.5H33.8C35 15.5 36 16.3 36.2 17.5L39 37.8C39.2 39.4 38 40.8 36.4 40.8H11.6C10 40.8 8.8 39.4 9 37.8L11.8 17.5Z"
            fill={`url(#${uid}-bag)`}
            stroke="#560E78"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          {/* Front Bag Handle */}
          <path
            d="M17.5 18.5V14.2C17.5 10.7 20.4 8 24 8C27.6 8 30.5 10.7 30.5 14.2V18.5"
            stroke="#560E78"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Handle Studs */}
          <circle cx="17.5" cy="19.2" r="1.4" fill="#FFD6EB" stroke="#560E78" strokeWidth="1" />
          <circle cx="30.5" cy="19.2" r="1.4" fill="#FFD6EB" stroke="#560E78" strokeWidth="1" />
          {/* Glossy Highlight & Side Gusset Line */}
          <path d="M13.6 22.5L12.1 35.8" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />
          <path d="M34 19.5L36.2 37.5" stroke="#6E0742" strokeWidth="1.3" strokeLinecap="round" opacity="0.3" />
        </svg>
      );

    case 'led-lighting':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <radialGradient id={`${uid}-bulb`} cx="44%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#FFFBE0" />
              <stop offset="42%" stopColor="#FFE14D" />
              <stop offset="82%" stopColor="#FFB000" />
              <stop offset="100%" stopColor="#E67E00" />
            </radialGradient>
            <linearGradient id={`${uid}-cap`} x1="18" y1="33" x2="30" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C89AF6" />
              <stop offset="55%" stopColor="#8B3BD6" />
              <stop offset="100%" stopColor="#5A149E" />
            </linearGradient>
          </defs>
          {/* Bulb Glass Dome */}
          <path
            d="M24 7.5C17 7.5 12 12.6 12 19.3C12 23.6 14.3 26.8 16.5 29.4C17.6 30.7 18.2 32.1 18.4 33.6H29.6C29.8 32.1 30.4 30.7 31.5 29.4C33.7 26.8 36 23.6 36 19.3C36 12.6 31 7.5 24 7.5Z"
            fill={`url(#${uid}-bulb)`}
            stroke="#7A3600"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          {/* Inner Filament Arch */}
          <path
            d="M21 33V24.5C21 22.8 22.3 21.8 24 21.8C25.7 21.8 27 22.8 27 24.5V33"
            stroke="#FFF4B8"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path d="M21.2 24.2L24 22.4L26.8 24.2" stroke="#D96B00" strokeWidth="1.1" strokeLinecap="round" />
          {/* Specular Reflection on Glass */}
          <path
            d="M16.2 17.5C16.5 14.3 18.8 11.9 21.8 11.4"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.78"
          />
          {/* Ribbed Purple Screw Base */}
          <rect
            x="18.3"
            y="33.5"
            width="11.4"
            height="6.4"
            rx="1.8"
            fill={`url(#${uid}-cap)`}
            stroke="#4C0E82"
            strokeWidth="1.5"
          />
          <path d="M18.6 36.2H29.4" stroke="#E8D4FF" strokeWidth="1.15" />
          <path d="M19.2 38.4H28.8" stroke="#E8D4FF" strokeWidth="1.15" />
          {/* Bottom Contact Tip */}
          <path
            d="M21 40H27C26.7 41.6 25.5 42.4 24 42.4C22.5 42.4 21.3 41.6 21 40Z"
            fill="#56108C"
          />
        </svg>
      );

    case 'pvc-card':
      return (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id={`${uid}-card`} x1="6" y1="12" x2="42" y2="37" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="58%" stopColor="#FFF0F8" />
              <stop offset="100%" stopColor="#F5C7E8" />
            </linearGradient>
            <linearGradient id={`${uid}-strip`} x1="6" y1="12" x2="42" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9B23D8" />
              <stop offset="100%" stopColor="#E61E82" />
            </linearGradient>
            <linearGradient id={`${uid}-av`} x1="11" y1="20" x2="21" y2="32" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF5CA0" />
              <stop offset="100%" stopColor="#C11270" />
            </linearGradient>
          </defs>
          {/* Card Outer Body */}
          <rect
            x="5.5"
            y="12"
            width="37"
            height="24"
            rx="4"
            fill={`url(#${uid}-card)`}
            stroke="#591082"
            strokeWidth="1.7"
          />
          {/* Top Magenta-Purple Header Band */}
          <path
            d="M6.3 15.8C6.3 13.9 7.8 12.8 9.6 12.8H38.4C40.2 12.8 41.7 13.9 41.7 15.8V17.4H6.3V15.8Z"
            fill={`url(#${uid}-strip)`}
          />
          {/* Portrait Photo Box on Left */}
          <rect
            x="10"
            y="20.2"
            width="11.2"
            height="12"
            rx="2.2"
            fill="#FCE2F2"
            stroke="#891D8A"
            strokeWidth="1.15"
          />
          {/* Portrait Silhouette */}
          <circle cx="15.6" cy="24.2" r="2.2" fill={`url(#${uid}-av)`} />
          <path
            d="M11.9 31.2C12.2 28.8 13.7 27.6 15.6 27.6C17.5 27.6 19 28.8 19.3 31.2"
            fill={`url(#${uid}-av)`}
          />
          {/* Right Card Text Lines */}
          <rect x="24.2" y="21.4" width="13.5" height="2.4" rx="1.2" fill="#D91B7A" />
          <rect x="24.2" y="25.6" width="11" height="2" rx="1" fill="#8C48B8" />
          <rect x="24.2" y="29.4" width="8.5" height="2" rx="1" fill="#B57CD9" />
        </svg>
      );
  }
}
