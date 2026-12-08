import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useStoreSettings } from '../../hooks/useStoreData';
import type { PopupDeviceType } from '../../types';
import {
  isSafePopupImageUrl,
  recordPopupDismissal,
  resolvePopupOffersConfig,
  shouldShowPopupNow,
} from '../../services/popupOfferService';
import { OfferPopupModal } from './OfferPopupModal';

/**
 * Customer Homepage-only promotional popup controller.
 * Guarantees:
 *  - Renders ONLY on Homepage (`pathname === '/'`).
 *  - Mobile viewport (< 900px) uses ONLY Mobile popup settings & image.
 *  - Desktop viewport (>= 900px) uses ONLY Desktop popup settings & image.
 *  - Never cross-displays a Mobile image on Desktop or a Desktop image on Mobile.
 *  - Waits for Homepage load + configured display delay before opening.
 *  - Enforces device-separate repeat frequency cooldown via safe client storage.
 *  - Closes immediately if Admin disables the active popup or deletes its image.
 */
export function HomepageOfferPopup() {
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const { data: settings, isLoading } = useStoreSettings();

  const activeDevice: PopupDeviceType = isDesktop ? 'desktop' : 'mobile';
  const isHomepage = pathname === '/' || pathname === '';

  const popupOffers = useMemo(
    () => resolvePopupOffersConfig(settings?.banner),
    [settings?.banner]
  );
  const activeConfig = popupOffers[activeDevice];

  const [isOpen, setIsOpen] = useState(false);
  const [openedForDevice, setOpenedForDevice] = useState<PopupDeviceType | null>(null);
  const [imageLoadFailedForVersion, setImageLoadFailedForVersion] = useState<string | null>(null);
  const delayTimerRef = useRef<number | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
  }, []);

  // Immediately close if user leaves Homepage, switches viewport across 900px,
  // or Admin disables the popup / deletes its image live.
  useEffect(() => {
    const canDisplay =
      isHomepage &&
      activeConfig.enabled &&
      isSafePopupImageUrl(activeConfig.imageUrl) &&
      imageLoadFailedForVersion !== `${activeDevice}:${activeConfig.campaignVersion}:${activeConfig.imageUrl}`;

    if (!canDisplay || (openedForDevice && openedForDevice !== activeDevice)) {
      clearPendingTimer();
      setIsOpen(false);
      setOpenedForDevice(null);
    }
  }, [
    isHomepage,
    activeDevice,
    activeConfig.enabled,
    activeConfig.imageUrl,
    activeConfig.campaignVersion,
    openedForDevice,
    imageLoadFailedForVersion,
    clearPendingTimer,
  ]);

  // Schedule popup display after Homepage load completion + configured delay
  useEffect(() => {
    clearPendingTimer();

    if (!isHomepage || isLoading) return;
    if (!activeConfig.enabled || !isSafePopupImageUrl(activeConfig.imageUrl)) return;

    const failureSignature = `${activeDevice}:${activeConfig.campaignVersion}:${activeConfig.imageUrl}`;
    if (imageLoadFailedForVersion === failureSignature) return;

    if (!shouldShowPopupNow(activeConfig, activeDevice)) {
      return;
    }

    let cancelled = false;

    const startDelayCountdown = () => {
      if (cancelled) return;
      const delayMs = Math.max(0, Math.round(activeConfig.delaySeconds * 1000));
      delayTimerRef.current = window.setTimeout(() => {
        delayTimerRef.current = null;
        if (cancelled) return;
        if (shouldShowPopupNow(activeConfig, activeDevice)) {
          setOpenedForDevice(activeDevice);
          setIsOpen(true);
        }
      }, delayMs);
    };

    if (typeof document !== 'undefined' && document.readyState === 'complete') {
      startDelayCountdown();
    } else if (typeof window !== 'undefined') {
      const onWindowLoad = () => {
        window.removeEventListener('load', onWindowLoad);
        startDelayCountdown();
      };
      window.addEventListener('load', onWindowLoad, { once: true });
      // Fallback in case load event already fired during SPA hydration
      const fallbackId = window.setTimeout(() => {
        window.removeEventListener('load', onWindowLoad);
        if (!cancelled && delayTimerRef.current === null) {
          startDelayCountdown();
        }
      }, 600);

      return () => {
        cancelled = true;
        window.removeEventListener('load', onWindowLoad);
        window.clearTimeout(fallbackId);
        clearPendingTimer();
      };
    }

    return () => {
      cancelled = true;
      clearPendingTimer();
    };
  }, [
    isHomepage,
    isLoading,
    activeDevice,
    activeConfig,
    imageLoadFailedForVersion,
    clearPendingTimer,
  ]);

  const handleClose = useCallback(() => {
    clearPendingTimer();
    setIsOpen(false);
    setOpenedForDevice(null);
    recordPopupDismissal(activeDevice, activeConfig.campaignVersion);
  }, [activeDevice, activeConfig.campaignVersion, clearPendingTimer]);

  const handleImageError = useCallback(() => {
    clearPendingTimer();
    setIsOpen(false);
    setOpenedForDevice(null);
    setImageLoadFailedForVersion(
      `${activeDevice}:${activeConfig.campaignVersion}:${activeConfig.imageUrl}`
    );
  }, [activeDevice, activeConfig.campaignVersion, activeConfig.imageUrl, clearPendingTimer]);

  if (
    !isHomepage ||
    !activeConfig.enabled ||
    !isSafePopupImageUrl(activeConfig.imageUrl) ||
    openedForDevice !== activeDevice
  ) {
    return null;
  }

  return (
    <OfferPopupModal
      open={isOpen}
      device={activeDevice}
      imageUrl={activeConfig.imageUrl}
      onClose={handleClose}
      onImageError={handleImageError}
    />
  );
}
