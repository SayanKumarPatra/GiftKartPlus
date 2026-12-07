import { useEffect, useRef, useState } from 'react';
import { Truck } from 'lucide-react';
import type { AnimationItem } from 'lottie-web';

export const ORDER_TRACKING_VEHICLE_LOTTIE_URL =
  '/assets/aistudio/IJsZqHzE0D_6e369058.json';

type LottieJson = Record<string, unknown>;

let cachedRawVehicleLottie: LottieJson | null = null;
let vehicleLottiePromise: Promise<LottieJson | null> | null = null;

function prepareCompactVehicleLottie(raw: LottieJson): LottieJson {
  const cloned = JSON.parse(JSON.stringify(raw)) as {
    w?: number;
    h?: number;
    layers?: Array<{
      refId?: string;
      hd?: boolean;
      ks?: { p?: { k?: number[] } };
    }>;
  };

  // Crop tightly around the animated rider + scooter precomp (comp_0)
  // and hide the oversized background scenery outline (comp_1) so the
  // vehicle sits cleanly on the compact mobile tracking line without
  // clipping or cluttering surrounding timeline labels.
  if (Array.isArray(cloned.layers)) {
    const hasScooterLayer = cloned.layers.some((l) => l.refId === 'comp_0');
    if (hasScooterLayer) {
      cloned.w = 920;
      cloned.h = 880;
      for (const layer of cloned.layers) {
        if (layer.refId === 'comp_1') {
          layer.hd = true;
        } else if (
          layer.refId === 'comp_0' &&
          layer.ks?.p &&
          Array.isArray(layer.ks.p.k)
        ) {
          layer.ks.p.k = [440, 470, 0];
        }
      }
    }
  }

  return cloned as LottieJson;
}

export async function loadOrderTrackingVehicleLottie(): Promise<LottieJson | null> {
  if (cachedRawVehicleLottie) {
    return prepareCompactVehicleLottie(cachedRawVehicleLottie);
  }
  if (!vehicleLottiePromise) {
    vehicleLottiePromise = fetch(ORDER_TRACKING_VEHICLE_LOTTIE_URL, {
      cache: 'force-cache',
    })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json() as Promise<LottieJson>;
      })
      .then((json) => {
        cachedRawVehicleLottie = json;
        return json;
      })
      .catch((err) => {
        console.error(
          '[GiftKart OrderTracking] Failed to load vehicle Lottie JSON:',
          err
        );
        vehicleLottiePromise = null;
        return null;
      });
  }

  const raw = await vehicleLottiePromise;
  return raw ? prepareCompactVehicleLottie(raw) : null;
}

export type VehicleMotionMode = 'idle' | 'cruising' | 'arrived';

interface OrderTrackingVehicleLottieProps {
  /**
   * Motion state tied to order status:
   * - 'idle': Order Placed (calm standby at start)
   * - 'cruising': Processing / Shipped (smooth active forward-moving animation)
   * - 'arrived': Delivered (calm settled state at destination)
   */
  motionMode?: VehicleMotionMode;
  /** Accessible label describing current vehicle progress */
  label: string;
}

function getSpeedForMode(mode: VehicleMotionMode): number {
  switch (mode) {
    case 'cruising':
      return 1.45;
    case 'idle':
      return 0.35;
    case 'arrived':
      return 0.3;
  }
}

/**
 * Renders the user-provided Lottie delivery vehicle smoothly above the
 * mobile 4-step order tracking timeline.
 */
export function OrderTrackingVehicleLottie({
  motionMode = 'cruising',
  label,
}: OrderTrackingVehicleLottieProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const motionModeRef = useRef<VehicleMotionMode>(motionMode);
  const [failed, setFailed] = useState(false);

  motionModeRef.current = motionMode;

  useEffect(() => {
    let active = true;
    setFailed(false);

    void Promise.all([import('lottie-web'), loadOrderTrackingVehicleLottie()])
      .then(([lottieMod, animationData]) => {
        if (!active || !containerRef.current) return;
        if (!animationData) {
          setFailed(true);
          return;
        }

        const lottie = lottieMod.default;
        containerRef.current.innerHTML = '';
        const anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMax meet',
            progressiveLoad: false,
          },
        });
        animRef.current = anim;
        anim.setSubframe(true);
        anim.setSpeed(getSpeedForMode(motionModeRef.current));
        anim.addEventListener('data_failed', () => {
          console.error(
            '[GiftKart OrderTracking] Lottie vehicle data_failed event triggered.'
          );
          if (active) setFailed(true);
        });
        if (anim.isPaused) {
          anim.goToAndPlay(0, true);
        }
      })
      .catch((err) => {
        console.error(
          '[GiftKart OrderTracking] Failed to initialize vehicle Lottie:',
          err
        );
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (animRef.current) {
        animRef.current.destroy();
        animRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (animRef.current) {
      animRef.current.setSpeed(getSpeedForMode(motionMode));
      if (animRef.current.isPaused) {
        animRef.current.play();
      }
    }
  }, [motionMode]);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={label}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3E8FF] text-[#7A18D6]"
      >
        <Truck className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
      </div>
    );
  }

  const isCruising = motionMode === 'cruising';

  return (
    <div
      role="img"
      aria-label={label}
      className="pointer-events-none relative flex items-end justify-center select-none"
    >
      {/* Subtle forward-motion speed lines behind rear wheel starting at Processing */}
      {isCruising && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[10px] -left-[13px] flex flex-col items-end gap-[3.5px]"
        >
          <span className="gk-scooter-streak-1 block h-[2px] w-[14px] rounded-full bg-gradient-to-l from-[#EB1B80] to-transparent" />
          <span className="gk-scooter-streak-2 block h-[2px] w-[10px] rounded-full bg-gradient-to-l from-[#8E1CE2] to-transparent" />
          <span className="gk-scooter-streak-3 block h-[1.5px] w-[12px] rounded-full bg-gradient-to-l from-[#D946EF] to-transparent" />
        </div>
      )}

      <div
        className={`h-[48px] w-[54px] will-change-transform min-[390px]:h-[52px] min-[390px]:w-[58px] ${
          isCruising ? 'gk-scooter-cruising' : ''
        }`}
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>
    </div>
  );
}
