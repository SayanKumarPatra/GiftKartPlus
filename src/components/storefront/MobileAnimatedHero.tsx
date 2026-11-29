import { useEffect, useMemo, useRef, useState } from 'react';
import type { MobileAnimationBanner, MobileAnimationFormat, StoreBanner } from '../../types';
import { isSafeMediaUrl } from '../../utils/animationValidation';
import heroTeddyGiftImg from '../../assets/images/mobile_hero_teddy_gift_1795934759620.jpg';
import heroCoffeeMugImg from '../../assets/images/mobile_hero_coffee_mug_1795934760691.jpg';
import heroMiniGiftImg from '../../assets/images/mobile_hero_mini_gift_1795934761603.jpg';

export interface ActiveMobileAnimationMedia {
  url: string;
  format: MobileAnimationFormat;
  mimeType?: string;
  posterUrl?: string | null;
  width?: number | null;
  height?: number | null;
}

interface MobileAnimatedHeroProps {
  /** Compact preview mode used inside Admin Banner Settings */
  preview?: boolean;
  /** Published dynamic animation (or local draft preview blob in Admin) */
  animation?: ActiveMobileAnimationMedia | null;
  /** Optional callback for Admin Preview verification before allowing Publish */
  onMediaStatusChange?: (status: 'loading' | 'ready' | 'error') => void;
  /** Allows Admin preview to verify playback even if OS reduced-motion is toggled */
  ignoreReducedMotion?: boolean;
}

/**
 * Resolves the active published animation from either the dedicated
 * mobile_animation_banners record or the fast store_settings.banner snapshot.
 */
export function resolveActiveMobileAnimation(
  publishedRow?: MobileAnimationBanner | null,
  bannerSettings?: StoreBanner | null
): ActiveMobileAnimationMedia | null {
  if (
    publishedRow &&
    publishedRow.status === 'PUBLISHED' &&
    isSafeMediaUrl(publishedRow.publicUrl)
  ) {
    return {
      url: publishedRow.publicUrl,
      format: publishedRow.fileFormat,
      mimeType: publishedRow.mimeType,
      posterUrl: isSafeMediaUrl(publishedRow.posterUrl) ? publishedRow.posterUrl : null,
      width: publishedRow.width,
      height: publishedRow.height,
    };
  }

  if (
    bannerSettings?.activeAnimationUrl &&
    bannerSettings?.activeAnimationFormat &&
    isSafeMediaUrl(bannerSettings.activeAnimationUrl)
  ) {
    return {
      url: bannerSettings.activeAnimationUrl,
      format: bannerSettings.activeAnimationFormat,
      mimeType: bannerSettings.activeAnimationMimeType,
      posterUrl: isSafeMediaUrl(bannerSettings.activeAnimationPosterUrl)
        ? bannerSettings.activeAnimationPosterUrl
        : null,
      width: bannerSettings.activeAnimationWidth,
      height: bannerSettings.activeAnimationHeight,
    };
  }

  return null;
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
        fill="url(#gkHeroSparkleGrad)"
      />
      <defs>
        <radialGradient id="gkHeroSparkleGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#F5D0FE" />
          <stop offset="100%" stopColor="#FF4D8D" stopOpacity="0.4" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function NeonHeartOutline({
  className,
  delay = '0s',
}: {
  className: string;
  delay?: string;
}) {
  return (
    <svg
      viewBox="0 0 36 34"
      fill="none"
      aria-hidden="true"
      style={{ animationDelay: delay }}
      className={`gk-hero-heart pointer-events-none absolute drop-shadow-[0_0_12px_rgba(255,77,141,0.95)] ${className}`}
    >
      <path
        d="M18 30.2C18 30.2 5 22.2 4.2 13C3.6 7.5 8 4 12.6 4.4C15.5 4.7 17.3 6.6 18 8.3C18.7 6.6 20.5 4.7 23.4 4.4C28 4 32.4 7.5 31.8 13C31 22.2 18 30.2 18 30.2Z"
        stroke="#FF70B0"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 30.2C18 30.2 5 22.2 4.2 13C3.6 7.5 8 4 12.6 4.4C15.5 4.7 17.3 6.6 18 8.3C18.7 6.6 20.5 4.7 23.4 4.4C28 4 32.4 7.5 31.8 13C31 22.2 18 30.2 18 30.2Z"
        stroke="#FFE4F2"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Pure visual full-width built-in 3D GiftKart stage (zero text, zero buttons, zero dots).
 * Used both as the default Mobile Animation Banner AND as the instant static fallback
 * while dynamic video/media loads, on network error, or when prefers-reduced-motion is enabled.
 */
function BuiltInVisualStage({
  preview,
  staticOnly,
}: {
  preview: boolean;
  staticOnly: boolean;
}) {
  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Deep Purple + Magenta Pink Atmospheric Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(72% 76% at 54% 58%, rgba(255, 77, 141, 0.34) 0%, rgba(168, 85, 247, 0.24) 46%, rgba(43, 4, 100, 0) 78%), radial-gradient(60% 56% at 18% 36%, rgba(236, 72, 153, 0.22) 0%, rgba(59, 7, 120, 0) 72%)',
        }}
      />

      {/* Soft Radial Light Rays (disabled for staticOnly / reduced motion) */}
      {!staticOnly && (
        <div
          aria-hidden="true"
          className="gk-hero-rays pointer-events-none absolute left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-45"
          style={{
            background:
              'conic-gradient(from 10deg at 50% 50%, rgba(235,216,255,0) 0deg, rgba(235,216,255,0.16) 18deg, rgba(235,216,255,0) 38deg, rgba(255,77,141,0.18) 68deg, rgba(235,216,255,0) 96deg, rgba(255,214,138,0.14) 136deg, rgba(235,216,255,0) 170deg, rgba(255,77,141,0.17) 216deg, rgba(235,216,255,0) 254deg, rgba(235,216,255,0.14) 304deg, rgba(235,216,255,0) 360deg)',
            maskImage: 'radial-gradient(closest-side, black 24%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(closest-side, black 24%, transparent 100%)',
          }}
        />
      )}

      {/* Sweeping Golden & Pink Glowing Light Trails wrapping around Teddy & Gift Box */}
      <svg
        viewBox="0 0 390 250"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="none"
      >
        <path
          d="M90 218 C145 246, 304 246, 368 206 C388 192, 370 164, 324 156"
          stroke="url(#gkBuiltTrailGold)"
          strokeWidth="2.6"
          strokeLinecap="round"
          className={staticOnly ? 'opacity-75' : 'gk-hero-trail'}
        />
        <path
          d="M132 138 C108 118, 128 96, 198 86 C272 76, 342 74, 368 58"
          stroke="url(#gkBuiltTrailPink)"
          strokeWidth="2.1"
          strokeLinecap="round"
          className={staticOnly ? 'opacity-70' : 'gk-hero-trail'}
          style={staticOnly ? undefined : { animationDelay: '1.3s' }}
        />
        <defs>
          <linearGradient id="gkBuiltTrailGold" x1="90" y1="218" x2="368" y2="156" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF7BB0" stopOpacity="0.2" />
            <stop offset="48%" stopColor="#FFE19C" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="gkBuiltTrailPink" x1="132" y1="138" x2="368" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE19C" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#FF4D8D" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#EBD8FF" stopOpacity="0.2" />
          </linearGradient>
        </defs>
      </svg>

      {/* Glowing Neon Heart Outline (Left, matching Reference Image) */}
      <NeonHeartOutline
        className={`${preview ? 'left-[10%] top-[24%] h-7 w-7' : 'left-[9%] top-[23%] h-9 w-9 min-[390px]:h-10 min-[390px]:w-10'} ${
          staticOnly ? '!animate-none' : ''
        }`}
        delay="0.2s"
      />

      {/* Twinkling Sparkles & Soft Bokeh Orbs */}
      <SparkleStar
        className={`left-[23%] top-[26%] h-3.5 w-3.5 ${staticOnly ? '!animate-none' : ''}`}
        delay="0s"
      />
      <SparkleStar
        className={`left-[36%] top-[10%] h-3 w-3 ${staticOnly ? '!animate-none' : ''}`}
        delay="0.8s"
      />
      <SparkleStar
        className={`right-[26%] top-[12%] h-3.5 w-3.5 ${staticOnly ? '!animate-none' : ''}`}
        delay="1.4s"
      />
      <SparkleStar
        className={`right-[8%] top-[44%] h-4 w-4 ${staticOnly ? '!animate-none' : ''}`}
        delay="0.5s"
      />
      <SparkleStar
        className={`left-[14%] bottom-[22%] h-3 w-3 ${staticOnly ? '!animate-none' : ''}`}
        delay="1.7s"
      />

      {/* Floating Mini Pink/Purple Gift Box (Top-Left of Teddy) */}
      <div
        className={`${staticOnly ? '' : 'gk-hero-float-mini'} pointer-events-none absolute z-20 ${
          preview
            ? 'left-[22%] top-[2%] h-12 w-12'
            : 'left-[23%] top-[2%] h-14 w-14 min-[390px]:h-16 min-[390px]:w-16'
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

      {/* Floating Premium Coffee Mug with Red Heart (Top-Right) */}
      <div
        className={`${staticOnly ? '' : 'gk-hero-float-mug'} pointer-events-none absolute z-20 ${
          preview
            ? 'right-[6%] top-[5%] h-14 w-14'
            : 'right-[6%] top-[5%] h-[68px] w-[68px] min-[390px]:h-[78px] min-[390px]:w-[78px]'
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

      {/* Soft Glowing Neon Platform Aura */}
      <div
        aria-hidden="true"
        className={`${staticOnly ? '' : 'gk-hero-platform'} pointer-events-none absolute bottom-1.5 left-1/2 h-9 w-[80%] -translate-x-1/2 rounded-full blur-md`}
        style={{
          background:
            'radial-gradient(50% 50% at 50% 50%, rgba(255, 77, 141, 0.78) 0%, rgba(168, 85, 247, 0.48) 56%, rgba(59, 7, 120, 0) 100%)',
        }}
      />

      {/* Full-Width Centered 3D Teddy Bear, Gift Box & Red Roses Stage */}
      <div
        className={`${staticOnly ? '' : 'gk-hero-float-main'} relative z-10 flex h-full w-full items-end justify-center px-2 pt-2`}
      >
        <img
          src={heroTeddyGiftImg}
          alt="GiftKart 3D Teddy Bear, Gift Boxes, Coffee Mug and Red Roses"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-auto max-w-full object-contain object-bottom mix-blend-lighten"
          style={{
            maskImage:
              'radial-gradient(ellipse 88% 92% at 50% 56%, black 68%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 88% 92% at 50% 56%, black 68%, transparent 100%)',
          }}
        />
      </div>
    </div>
  );
}

/**
 * Mode 2: Dynamic Mobile Animation Banner (Mobile Customer Website ONLY)
 * - Strictly pure visual full-width animation area:
 *   • ZERO headline / promotional text
 *   • ZERO buttons / CTAs
 *   • ZERO pagination dots / sliders / carousels
 *   • Strictly straight flat bottom edge seamlessly joining Shop by Category (zero extra gap)
 * - Supports dynamic uploaded MP4, WebM, GIF, PNG, WebP animations from Supabase Storage
 * - Instant static poster/artwork fallback while loading, on error, or for prefers-reduced-motion
 * - Viewport IntersectionObserver pauses offscreen video for battery & 60fps scroll hygiene
 */
export function MobileAnimatedHero({
  preview = false,
  animation = null,
  onMediaStatusChange,
  ignoreReducedMotion = false,
}: MobileAnimatedHeroProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [mediaState, setMediaState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const safeAnimation = useMemo(() => {
    if (!animation || !isSafeMediaUrl(animation.url)) return null;
    if (!['mp4', 'webm', 'gif', 'png', 'webp'].includes(animation.format)) return null;
    return animation;
  }, [animation]);

  const effectiveReducedMotion = prefersReducedMotion && !ignoreReducedMotion;
  const isVideoFormat =
    safeAnimation?.format === 'mp4' || safeAnimation?.format === 'webm';
  const isGifFormat = safeAnimation?.format === 'gif';
  const isStaticImageFormat =
    safeAnimation?.format === 'png' || safeAnimation?.format === 'webp';

  // Listen to OS prefers-reduced-motion changes cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (evt: MediaQueryListEvent) => setPrefersReducedMotion(evt.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Reset media load state whenever animation URL/format changes
  useEffect(() => {
    if (!safeAnimation) {
      setMediaState('idle');
      onMediaStatusChange?.('ready');
      return;
    }
    // If reduced motion suppresses moving video/gif, fallback static image is immediately ready
    if (effectiveReducedMotion && (isVideoFormat || isGifFormat)) {
      setMediaState('ready');
      onMediaStatusChange?.('ready');
      return;
    }
    setMediaState('loading');
    onMediaStatusChange?.('loading');
  }, [
    safeAnimation?.url,
    safeAnimation?.format,
    effectiveReducedMotion,
    isVideoFormat,
    isGifFormat,
  ]);

  // Pause video when scrolled completely out of viewport (memory + scroll performance)
  useEffect(() => {
    if (preview || !isVideoFormat || effectiveReducedMotion) return;
    const el = containerRef.current;
    const video = videoRef.current;
    if (!el || !video || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) {
          void video.play().catch(() => {
            // Autoplay fallback handled smoothly by poster/static layer
          });
        } else {
          video.pause();
        }
      },
      { threshold: 0.08 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [preview, isVideoFormat, effectiveReducedMotion, safeAnimation?.url]);

  // Ensure video reference is paused on unmount to prevent background media leaks
  useEffect(() => {
    return () => {
      const video = videoRef.current;
      if (video) {
        video.pause();
      }
    };
  }, []);

  function markReady() {
    setMediaState('ready');
    onMediaStatusChange?.('ready');
  }

  function markError() {
    setMediaState('error');
    onMediaStatusChange?.('error');
  }

  const safePosterUrl =
    safeAnimation?.posterUrl && isSafeMediaUrl(safeAnimation.posterUrl)
      ? safeAnimation.posterUrl
      : null;

  // Responsive container ratio matching uploaded asset safely (clamped so it never stretches too tall or crops key visuals)
  const containerAspectStyle = useMemo(() => {
    if (safeAnimation?.width && safeAnimation?.height) {
      const rawRatio = safeAnimation.width / safeAnimation.height;
      const clampedRatio = Math.max(1.25, Math.min(2.1, rawRatio));
      return { aspectRatio: String(clampedRatio) };
    }
    return undefined;
  }, [safeAnimation?.width, safeAnimation?.height]);

  const showDynamicVideo =
    Boolean(safeAnimation) &&
    isVideoFormat &&
    !effectiveReducedMotion &&
    mediaState !== 'error';

  const showDynamicImage =
    Boolean(safeAnimation) &&
    (isStaticImageFormat || (isGifFormat && !effectiveReducedMotion)) &&
    mediaState !== 'error';

  const showReducedMotionPoster =
    Boolean(safeAnimation) &&
    effectiveReducedMotion &&
    (isVideoFormat || isGifFormat) &&
    Boolean(safePosterUrl);

  return (
    <section
      ref={containerRef}
      aria-label="GiftKart Featured Visual Banner"
      style={containerAspectStyle}
      className={`relative w-full overflow-hidden select-none ${
        containerAspectStyle
          ? preview
            ? 'max-h-[250px] min-h-[168px]'
            : 'max-h-[320px] min-h-[210px]'
          : preview
            ? 'aspect-[16/10] min-h-[186px]'
            : 'aspect-[16/10.4] min-h-[224px] min-[390px]:min-h-[248px] max-h-[310px]'
      }`}
    >
      {/* Layer 1: Always-ready Static/Built-in Fallback underneath so loading or network errors never flash empty */}
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${
          (showDynamicVideo || showDynamicImage) && mediaState === 'ready'
            ? 'pointer-events-none opacity-0'
            : 'opacity-100'
        }`}
      >
        {showReducedMotionPoster && safePosterUrl ? (
          <img
            src={safePosterUrl}
            alt="GiftKart featured animation static preview"
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <BuiltInVisualStage
            preview={preview}
            staticOnly={effectiveReducedMotion || Boolean(safeAnimation)}
          />
        )}
      </div>

      {/* Layer 2A: Dynamic MP4 / WebM Looping Video (Muted, Inline, Lazy-aware, Poster-backed) */}
      {showDynamicVideo && safeAnimation && (
        <video
          key={safeAnimation.url}
          ref={videoRef}
          autoPlay
          loop
          muted
          playsInline
          disablePictureInPicture
          preload={preview ? 'auto' : 'metadata'}
          poster={safePosterUrl ?? undefined}
          onLoadedData={markReady}
          onCanPlay={markReady}
          onError={markError}
          className={`relative z-10 block h-full w-full object-cover object-center transition-opacity duration-300 ${
            mediaState === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <source
            src={safeAnimation.url}
            type={
              safeAnimation.mimeType ||
              (safeAnimation.format === 'webm' ? 'video/webm' : 'video/mp4')
            }
          />
        </video>
      )}

      {/* Layer 2B: Dynamic GIF / PNG / WebP Full-Width Visual */}
      {showDynamicImage && safeAnimation && (
        <img
          key={safeAnimation.url}
          src={safeAnimation.url}
          alt="GiftKart animated banner"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={markReady}
          onError={markError}
          className={`relative z-10 block h-full w-full object-cover object-center transition-opacity duration-300 ${
            mediaState === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </section>
  );
}
