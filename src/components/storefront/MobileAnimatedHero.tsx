import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import heroTeddyGiftImg from '../../assets/images/mobile_hero_teddy_gift_1795934759620.jpg';
import heroCoffeeMugImg from '../../assets/images/mobile_hero_coffee_mug_1795934760691.jpg';
import heroMiniGiftImg from '../../assets/images/mobile_hero_mini_gift_1795934761603.jpg';

interface MobileAnimatedHeroProps {
  /** Compact preview mode used inside Admin Banner Settings */
  preview?: boolean;
}

function SparkleStar({
  className,
  delay = '0s',
}: {
  className: string;
  delay?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ animationDelay: delay }}
      className={`gk-hero-sparkle pointer-events-none absolute ${className}`}
    >
      <path
        d="M12 1.5L14.2 9.8L22.5 12L14.2 14.2L12 22.5L9.8 14.2L1.5 12L9.8 9.8L12 1.5Z"
        fill="url(#gkSparkleGrad)"
      />
      <defs>
        <radialGradient id="gkSparkleGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#F5D0FE" />
          <stop offset="100%" stopColor="#FF4D8D" stopOpacity="0.4" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function GlowingHeart({
  className,
  delay = '0s',
}: {
  className: string;
  delay?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ animationDelay: delay }}
      className={`gk-hero-heart pointer-events-none absolute drop-shadow-[0_0_8px_rgba(255,77,141,0.85)] ${className}`}
    >
      <path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill="url(#gkHeartGrad)"
      />
      <defs>
        <linearGradient id="gkHeartGrad" x1="2" y1="3" x2="22" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF7BB0" />
          <stop offset="55%" stopColor="#FF4D8D" />
          <stop offset="100%" stopColor="#D91B60" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/**
 * Mode 2: Premium 3D Animated Hero Banner (Mobile Only)
 * - Continuous deep purple atmospheric environment with pink & violet radial glow
 * - Layered animated 3D Gift Box, Teddy Bear, Coffee Mug, Red Roses, Mini Gift Boxes,
 *   Glowing Hearts, Light Trails, Sparkles & Glowing Platform
 * - Strictly flat straight bottom boundary directly transitioning to white Category grid
 * - Zero sliders, zero carousels, zero pagination dots, zero floating card frames
 */
export function MobileAnimatedHero({ preview = false }: MobileAnimatedHeroProps) {
  return (
    <section
      aria-label="GiftKart Featured Collection"
      className={`relative w-full overflow-hidden select-none ${
        preview ? 'min-h-[210px] px-3 pt-2.5 pb-4' : 'min-h-[256px] px-3.5 pt-2 pb-5 min-[390px]:min-h-[272px]'
      }`}
    >
      {/* Layer 0: Deep Purple Atmospheric Lighting + Pink/Violet Radial Glow + Light Rays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(68% 72% at 72% 48%, rgba(255, 77, 141, 0.30) 0%, rgba(154, 46, 232, 0.22) 45%, rgba(43, 4, 100, 0) 78%), radial-gradient(62% 58% at 24% 38%, rgba(192, 132, 252, 0.20) 0%, rgba(59, 7, 120, 0) 72%)',
        }}
      />

      {/* Animated Radial Light Rays */}
      <div
        aria-hidden="true"
        className="gk-hero-rays pointer-events-none absolute -top-10 right-[-10%] h-[290px] w-[290px] rounded-full opacity-50"
        style={{
          background:
            'conic-gradient(from 15deg at 50% 50%, rgba(235,216,255,0) 0deg, rgba(235,216,255,0.16) 18deg, rgba(235,216,255,0) 36deg, rgba(255,77,141,0.18) 64deg, rgba(235,216,255,0) 90deg, rgba(235,216,255,0.15) 128deg, rgba(235,216,255,0) 158deg, rgba(255,77,141,0.16) 202deg, rgba(235,216,255,0) 240deg, rgba(235,216,255,0.14) 290deg, rgba(235,216,255,0) 360deg)',
          maskImage: 'radial-gradient(closest-side, black 25%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(closest-side, black 25%, transparent 100%)',
        }}
      />

      {/* Animated Curved Neon Light Trails */}
      <svg
        viewBox="0 0 390 250"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="none"
      >
        <path
          d="M150 226 C215 244, 338 238, 378 202 C398 182, 374 150, 326 142"
          stroke="url(#gkTrailPink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          className="gk-hero-trail"
        />
        <path
          d="M185 44 C248 16, 330 28, 366 78"
          stroke="url(#gkTrailLavender)"
          strokeWidth="1.6"
          strokeLinecap="round"
          className="gk-hero-trail"
          style={{ animationDelay: '1.6s' }}
        />
        <defs>
          <linearGradient id="gkTrailPink" x1="150" y1="226" x2="378" y2="142" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EBD8FF" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#FF4D8D" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="gkTrailLavender" x1="185" y1="44" x2="366" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EBD8FF" stopOpacity="0" />
            <stop offset="50%" stopColor="#EBD8FF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FF7BB0" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      </svg>

      {/* Soft Floating Particles & Twinkling Sparkles */}
      <SparkleStar className="left-[42%] top-[10%] h-3.5 w-3.5" delay="0s" />
      <SparkleStar className="right-[22%] top-[14%] h-3 w-3" delay="0.9s" />
      <SparkleStar className="left-[50%] bottom-[26%] h-3 w-3" delay="1.4s" />
      <SparkleStar className="right-[6%] bottom-[38%] h-4 w-4" delay="0.5s" />
      <SparkleStar className="left-[12%] bottom-[16%] h-2.5 w-2.5" delay="1.8s" />

      <span
        aria-hidden="true"
        className="gk-hero-sparkle pointer-events-none absolute left-[38%] top-[28%] h-1.5 w-1.5 rounded-full bg-[#FFE4F2] shadow-[0_0_8px_#FF4D8D]"
        style={{ animationDelay: '0.4s' }}
      />
      <span
        aria-hidden="true"
        className="gk-hero-sparkle pointer-events-none absolute right-[36%] top-[6%] h-1.5 w-1.5 rounded-full bg-[#EBD8FF] shadow-[0_0_8px_#EBD8FF]"
        style={{ animationDelay: '1.2s' }}
      />

      {/* Glowing Heart Elements */}
      <GlowingHeart
        className={preview ? 'right-[38%] top-[18%] h-3.5 w-3.5' : 'right-[39%] top-[16%] h-4 w-4'}
        delay="0.2s"
      />
      <GlowingHeart
        className={preview ? 'right-[7%] bottom-[26%] h-3 w-3' : 'right-[6%] bottom-[24%] h-3.5 w-3.5'}
        delay="1.5s"
      />

      {/* Two-Column Composition: Left Copy + Right Layered 3D Objects */}
      <div className="relative z-10 grid grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] items-center gap-1">
        {/* Left: Hero Heading, Supporting Text & CTA Button */}
        <div className="flex flex-col items-start pr-1">
          <h1
            className={`font-black italic uppercase tracking-tight leading-[0.98] text-white drop-shadow-[0_4px_14px_rgba(24,3,52,0.55)] ${
              preview
                ? 'text-[17px]'
                : 'text-[23px] min-[375px]:text-[25px] min-[410px]:text-[27px]'
            }`}
          >
            <span className="block">GIFT</span>
            <span className="block">SOMETHING</span>
            <span className="relative inline-block bg-gradient-to-r from-[#FF6DA3] via-[#FF4D8D] to-[#FFA6C9] bg-clip-text text-transparent drop-shadow-[0_3px_14px_rgba(255,77,141,0.45)]">
              SPECIAL
              <span
                aria-hidden="true"
                className="mt-0.5 block h-[2.5px] w-full rounded-full bg-gradient-to-r from-[#FF4D8D] via-[#FFD166] to-transparent"
              />
            </span>
          </h1>

          <p
            className={`mt-2.5 max-w-[178px] font-medium leading-[1.35] text-[#F3E8FF] ${
              preview ? 'text-[10.5px]' : 'text-[12.5px] min-[390px]:text-[13.5px]'
            }`}
          >
            Make Every Moment Unforgettable
          </p>

          <div className={preview ? 'mt-3' : 'mt-4'}>
            {preview ? (
              <span className="inline-flex h-7 items-center gap-1 rounded-full bg-gradient-to-r from-[#FF4D8D] to-[#FF2473] px-3 text-[10px] font-extrabold tracking-wide text-white shadow-[0_6px_18px_-4px_rgba(255,77,141,0.75)]">
                <span>SHOP NOW</span>
                <ArrowRight className="h-3 w-3 stroke-[2.6]" />
              </span>
            ) : (
              <Link
                to="/shop"
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-[#FF4D8D] to-[#FF2473] px-4.5 py-2 text-[12.5px] font-extrabold tracking-wide text-white shadow-[0_10px_24px_-6px_rgba(255,77,141,0.85)] ring-1 ring-white/25 transition-transform duration-150 active:scale-95"
              >
                <span>SHOP NOW</span>
                <ArrowRight className="h-3.5 w-3.5 stroke-[2.6]" />
              </Link>
            )}
          </div>
        </div>

        {/* Right: Multi-Layer 3D Objects Stage */}
        <div
          className={`relative flex items-end justify-center ${
            preview ? 'h-[175px]' : 'h-[222px] min-[390px]:h-[238px]'
          }`}
        >
          {/* Soft Glowing Neon Platform Aura */}
          <div
            aria-hidden="true"
            className="gk-hero-platform pointer-events-none absolute bottom-1 left-1/2 h-8 w-[92%] -translate-x-1/2 rounded-full blur-md"
            style={{
              background:
                'radial-gradient(50% 50% at 50% 50%, rgba(255, 77, 141, 0.72) 0%, rgba(168, 85, 247, 0.45) 55%, rgba(59, 7, 120, 0) 100%)',
            }}
          />

          {/* Separate Layer: Small Floating 3D Gift Box (Top-Left of Teddy) */}
          <div
            className={`gk-hero-float-mini pointer-events-none absolute z-20 ${
              preview
                ? '-left-1 top-0 h-11 w-11'
                : '-left-2 -top-1 h-14 w-14 min-[390px]:h-16 min-[390px]:w-16'
            }`}
          >
            <img
              src={heroMiniGiftImg}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-full object-cover mix-blend-lighten"
              style={{
                maskImage: 'radial-gradient(closest-side, black 64%, transparent 100%)',
                WebkitMaskImage: 'radial-gradient(closest-side, black 64%, transparent 100%)',
              }}
            />
          </div>

          {/* Separate Layer: Floating 3D Coffee Mug with Red Heart (Top-Right) */}
          <div
            className={`gk-hero-float-mug pointer-events-none absolute z-20 ${
              preview
                ? '-right-1 -top-1 h-12 w-12'
                : '-right-1.5 -top-1 h-16 w-16 min-[390px]:h-[72px] min-[390px]:w-[72px]'
            }`}
          >
            <img
              src={heroCoffeeMugImg}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-full object-cover mix-blend-lighten"
              style={{
                maskImage: 'radial-gradient(closest-side, black 66%, transparent 100%)',
                WebkitMaskImage: 'radial-gradient(closest-side, black 66%, transparent 100%)',
              }}
            />
          </div>

          {/* Centerpiece Layer: 3D Teddy Bear + Pink Gift Box + Red Roses + Glowing Platform */}
          <div className="gk-hero-float-main relative z-10 flex h-full w-full items-end justify-center">
            <img
              src={heroTeddyGiftImg}
              alt="3D GiftKart Teddy Bear, Pink Gift Box and Red Roses"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              referrerPolicy="no-referrer"
              className={`h-full w-auto max-w-[112%] object-contain object-bottom mix-blend-lighten ${
                preview ? 'scale-[1.05]' : 'scale-[1.08]'
              }`}
              style={{
                maskImage:
                  'radial-gradient(ellipse 84% 88% at 50% 56%, black 66%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(ellipse 84% 88% at 50% 56%, black 66%, transparent 100%)',
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
