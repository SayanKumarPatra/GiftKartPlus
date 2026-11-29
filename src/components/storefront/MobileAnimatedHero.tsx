import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { MobileAnimationBanner, MobileAnimationFormat, StoreBanner } from '../../types';
import { isSafeMediaUrl } from '../../utils/animationValidation';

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

/**
 * Mobile Animation Section (Mobile Customer Website ONLY)
 * - Strictly transparent container (`bg-transparent`): zero fixed blue, purple, or white background
 * - Compact responsive height (`clamp(130px, min(43vw, 24dvh), 210px)`) adapting to both
 *   Portrait & Landscape viewports (~155–185px on standard phones, smaller on compact phones)
 * - Preserves original uploaded animation width/height, aspect ratio, colors & alpha transparency
 *   without cropping, stretching, or altering the uploaded animation's own background
 * - Collapses cleanly with zero blank space when no animation is uploaded or on load error
 */
export function MobileAnimatedHero({
  preview = false,
  animation = null,
  onMediaStatusChange,
  ignoreReducedMotion = false,
}: MobileAnimatedHeroProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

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

  // Handle cached images that finish decoding synchronously before React attaches onLoad
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setMediaState('ready');
      onMediaStatusChange?.('ready');
    }
  }, [safeAnimation?.url]);

  // Pause video when scrolled completely out of viewport (battery & 60fps scroll hygiene)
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
            // Autoplay fallback handled cleanly by poster/first frame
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

  // Responsive height adjusted slightly taller (90% scale, +12.5% from previous 80%)
  // while keeping banner width 100% full edge-to-edge with zero side gaps or distortion
  const responsiveMaxHeight = useMemo(() => {
    const hasDimensions =
      Boolean(safeAnimation?.width) &&
      Boolean(safeAnimation?.height) &&
      (safeAnimation?.width ?? 0) > 0 &&
      (safeAnimation?.height ?? 0) > 0;

    if (preview) {
      if (hasDimensions) {
        const previewNaturalH =
          340 * ((safeAnimation!.height as number) / (safeAnimation!.width as number));
        const adjustedPreviewH = Math.round(Math.min(previewNaturalH, 460) * 0.9);
        return `${Math.max(150, Math.min(414, adjustedPreviewH))}px`;
      }
      return '414px';
    }

    if (hasDimensions) {
      const naturalVw =
        ((safeAnimation!.height as number) / (safeAnimation!.width as number)) * 100;
      const targetVw = Number((Math.min(naturalVw, 175) * 0.9).toFixed(2));
      return `clamp(164px, min(${targetVw}vw, 75dvh), 675px)`;
    }

    return 'clamp(324px, min(157.5vw, 75dvh), 675px)';
  }, [preview, safeAnimation?.width, safeAnimation?.height]);

  // Collapse cleanly with ZERO unnecessary blank space when no animation exists or fails on live site
  if (!safeAnimation || (!preview && mediaState === 'error')) {
    if (!preview) {
      return null;
    }
    return (
      <section
        ref={containerRef}
        aria-label="GiftKart Featured Visual Banner"
        className="flex min-h-[220px] w-full items-end justify-center bg-transparent px-3 pb-4 pt-[118px] text-center select-none"
      >
        <div className="w-full rounded-xl border border-dashed border-[#DFCEF7] bg-transparent px-3 py-4">
          <p className="text-[11px] font-bold text-[#4A3860]">
            No custom animation uploaded yet
          </p>
          <p className="mt-0.5 text-[10px] text-[#7D6C94]">
            Recommended: 1080×1350 px (4:5 Portrait) GIF or WebM.
          </p>
        </div>
      </section>
    );
  }

  const showDynamicVideo = isVideoFormat && mediaState !== 'error';
  const showDynamicImage = (isStaticImageFormat || isGifFormat) && mediaState !== 'error';

  const containerStyle: CSSProperties = {
    width: '100%',
    maxWidth: '100%',
    height: responsiveMaxHeight,
    marginInline: 0,
  };

  const mediaStyle: CSSProperties = {
    width: '100%',
    maxWidth: '100%',
    height: '100%',
    marginInline: 0,
  };

  return (
    <section
      ref={containerRef}
      aria-label="GiftKart Featured Visual Banner"
      style={containerStyle}
      className="relative mx-0 flex w-full max-w-full items-center justify-center overflow-hidden bg-transparent px-0 select-none"
    >
      {/* Dynamic MP4 / WebM Video — Full-Bleed Edge-to-Edge Width, Exact Aspect Ratio (Zero Stretch) */}
      {showDynamicVideo && (
        effectiveReducedMotion && safePosterUrl ? (
          <img
            key={`${safeAnimation.url}-poster`}
            ref={imgRef}
            src={safePosterUrl}
            alt="GiftKart animated banner preview"
            width={safeAnimation.width ?? undefined}
            height={safeAnimation.height ?? undefined}
            loading="eager"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            style={mediaStyle}
            onLoad={markReady}
            onError={markError}
            className="block h-full w-full max-w-full bg-transparent object-cover object-center"
          />
        ) : (
          <video
            key={safeAnimation.url}
            ref={videoRef}
            autoPlay={!effectiveReducedMotion}
            loop={!effectiveReducedMotion}
            muted
            playsInline
            disablePictureInPicture
            preload={preview ? 'auto' : 'metadata'}
            poster={safePosterUrl ?? undefined}
            width={safeAnimation.width ?? undefined}
            height={safeAnimation.height ?? undefined}
            style={mediaStyle}
            onLoadedData={markReady}
            onCanPlay={markReady}
            onError={markError}
            className="block h-full w-full max-w-full bg-transparent object-cover object-center"
          >
            <source
              src={safeAnimation.url}
              type={
                safeAnimation.mimeType ||
                (safeAnimation.format === 'webm' ? 'video/webm' : 'video/mp4')
              }
            />
          </video>
        )
      )}

      {/* Dynamic GIF / PNG / WebP Visual — Full-Bleed Edge-to-Edge Width, Exact Aspect Ratio (Zero Stretch) */}
      {showDynamicImage && (
        <img
          key={safeAnimation.url}
          ref={imgRef}
          src={safeAnimation.url}
          alt="GiftKart animated banner"
          width={safeAnimation.width ?? undefined}
          height={safeAnimation.height ?? undefined}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          style={mediaStyle}
          onLoad={markReady}
          onError={markError}
          className="block h-full w-full max-w-full bg-transparent object-cover object-center"
        />
      )}
    </section>
  );
}
