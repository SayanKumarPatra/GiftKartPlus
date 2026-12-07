import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AnimationItem } from 'lottie-web';
import {
  getCachedMobileOrderSuccessLottieData,
  loadMobileOrderSuccessLottieData,
} from '../../utils/orderSuccessSound';

interface MobileOrderSuccessLottieProps {
  orderKey: string;
  label: string;
  showOnAllViewports?: boolean;
  sizeClassName?: string;
}

/**
 * Compact, smooth 60fps vector Lottie animation player for Order & Delivery Confirmation.
 * Dynamically imports lottie-web on mount so unused pages never download the Lottie runtime.
 */
export function MobileOrderSuccessLottie({
  orderKey,
  label,
  showOnAllViewports = false,
  sizeClassName,
}: MobileOrderSuccessLottieProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let anim: AnimationItem | null = null;
    setFailed(false);

    const init = async () => {
      try {
        const [lottieMod, animationData] = await Promise.all([
          import('lottie-web'),
          getCachedMobileOrderSuccessLottieData()
            ? Promise.resolve(getCachedMobileOrderSuccessLottieData())
            : loadMobileOrderSuccessLottieData(),
        ]);

        if (!active || !containerRef.current) return;
        if (!animationData) {
          setFailed(true);
          return;
        }

        const lottie = lottieMod.default;
        containerRef.current.innerHTML = '';
        anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: false,
          autoplay: true,
          animationData,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: false,
          },
        });
        anim.addEventListener('DOMLoaded', () => {
          if (active && anim && anim.isPaused) {
            anim.goToAndPlay(0, true);
          }
        });
        anim.addEventListener('data_failed', () => {
          console.error('[GiftKart OrderAnimation] Lottie data_failed event triggered.');
          if (active) setFailed(true);
        });
        if (anim.isPaused) {
          anim.goToAndPlay(0, true);
        }
      } catch (err) {
        console.error('[GiftKart OrderAnimation] Failed to initialize Lottie animation:', err);
        if (active) setFailed(true);
      }
    };

    void init();

    return () => {
      active = false;
      if (anim) {
        anim.destroy();
        anim = null;
      }
    };
  }, [orderKey]);

  const visibilityClass = showOnAllViewports ? '' : 'lg:hidden';

  if (failed) {
    return (
      <div
        role="img"
        aria-label={label}
        className={`flex h-14 w-14 items-center justify-center rounded-full bg-[#22B51E] ring-[7px] ring-[#EAF8E8] ${visibilityClass}`}
      >
        <Check className="h-7 w-7 text-white stroke-[3.4]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      className={`relative flex items-center justify-center overflow-visible ${
        sizeClassName || '-my-7 h-[144px] w-[144px]'
      } ${visibilityClass}`}
    >
      <div
        ref={containerRef}
        className="h-full w-full select-none will-change-transform"
      />
    </div>
  );
}
