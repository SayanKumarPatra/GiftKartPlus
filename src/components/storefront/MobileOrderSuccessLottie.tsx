import { useEffect, useRef } from 'react';
import lottie, { type AnimationItem } from 'lottie-web';
import { loadMobileOrderSuccessLottieData } from '../../utils/orderSuccessSound';

interface MobileOrderSuccessLottieProps {
  orderKey: string;
  label: string;
}

/**
 * Smooth 60fps vector Lottie animation player for Mobile Order Success screen.
 * Uses the user-provided Lottie JSON asset via lottie-web SVG renderer.
 */
export function MobileOrderSuccessLottie({
  orderKey,
  label,
}: MobileOrderSuccessLottieProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    let anim: AnimationItem | null = null;

    void loadMobileOrderSuccessLottieData().then((animationData) => {
      if (!active || !containerRef.current || !animationData) return;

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
    });

    return () => {
      active = false;
      if (anim) {
        anim.destroy();
        anim = null;
      }
    };
  }, [orderKey]);

  return (
    <div
      role="img"
      aria-label={label}
      className="relative -my-6 flex h-[212px] w-[212px] items-center justify-center overflow-visible min-[390px]:h-[228px] min-[390px]:w-[228px] lg:hidden"
    >
      <div
        ref={containerRef}
        className="h-full w-full select-none will-change-transform"
      />
    </div>
  );
}
