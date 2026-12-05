import { useEffect, useRef, useState } from 'react';
import { Truck } from 'lucide-react';
import lottie, { type AnimationItem } from 'lottie-web';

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

interface OrderTrackingVehicleLottieProps {
  /** Whether the order is still actively moving toward delivery */
  isMoving?: boolean;
  /** Accessible label describing current vehicle progress */
  label: string;
}

/**
 * Renders the user-provided Lottie delivery vehicle smoothly above the
 * mobile 4-step order tracking timeline.
 */
export function OrderTrackingVehicleLottie({
  isMoving = true,
  label,
}: OrderTrackingVehicleLottieProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    void loadOrderTrackingVehicleLottie().then((animationData) => {
      if (!active || !containerRef.current) return;
      if (!animationData) {
        setFailed(true);
        return;
      }

      try {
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
        anim.setSpeed(isMoving ? 1 : 0.45);
        anim.addEventListener('data_failed', () => {
          console.error(
            '[GiftKart OrderTracking] Lottie vehicle data_failed event triggered.'
          );
          if (active) setFailed(true);
        });
        if (anim.isPaused) {
          anim.goToAndPlay(0, true);
        }
      } catch (err) {
        console.error(
          '[GiftKart OrderTracking] Failed to initialize vehicle Lottie:',
          err
        );
        if (active) setFailed(true);
      }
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
      animRef.current.setSpeed(isMoving ? 1 : 0.45);
    }
  }, [isMoving]);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={label}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3E8FF] text-[#7A18D6]"
      >
        <Truck className="h-5 w-5 stroke-[2.2]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      className="pointer-events-none h-[56px] w-[62px] select-none will-change-transform min-[390px]:h-[60px] min-[390px]:w-[66px]"
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
