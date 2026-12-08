import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { useStoreSettings } from '../../hooks/useStoreData';
import type { PopupDeviceConfig, PopupDeviceType } from '../../types';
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
 *  - Reacts immediately to live Admin updates (Enable/Disable, Image, Delay, Frequency)
 *    without requiring a page refresh, while ignoring changes made to the other device.
 *  - Waits for Homepage load + configured display delay before opening.
 *  - Enforces device-separate repeat frequency cooldown via safe client storage.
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

  // Extract primitives strictly for the active viewport device so edits to the
  // OTHER device's popup settings never disturb this viewport's timer or modal.
  const cfgEnabled = activeConfig.enabled;
  const cfgImageUrl = activeConfig.imageUrl;
  const cfgDelaySeconds = activeConfig.delaySeconds;
  const cfgFrequencyValue = activeConfig.frequencyValue;
  const cfgFrequencyUnit = activeConfig.frequencyUnit;
  const cfgCampaignVersion = activeConfig.campaignVersion;

  const hasValidImage = isSafePopupImageUrl(cfgImageUrl);
  const failureSignature = `${activeDevice}:${cfgCampaignVersion}:${cfgImageUrl}`;

  const [isOpen, setIsOpen] = useState(false);
  const [openedForDevice, setOpenedForDevice] = useState<PopupDeviceType | null>(null);
  const [imageLoadFailedForVersion, setImageLoadFailedForVersion] = useState<string | null>(null);

  const delayTimerRef = useRef<number | null>(null);
  const isOpenRef = useRef(false);
  const openedForDeviceRef = useRef<PopupDeviceType | null>(null);
  isOpenRef.current = isOpen;
  openedForDeviceRef.current = openedForDevice;

  const clearPendingTimer = useCallback(() => {
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
  }, []);

  // Immediately close if user leaves Homepage, switches viewport across 900px,
  // or Admin disables this device's popup / deletes its image live.
  useEffect(() => {
    const canDisplay =
      isHomepage &&
      cfgEnabled &&
      hasValidImage &&
      imageLoadFailedForVersion !== failureSignature;

    if (!canDisplay || (openedForDevice && openedForDevice !== activeDevice)) {
      clearPendingTimer();
      setIsOpen(false);
      setOpenedForDevice(null);
    }
  }, [
    isHomepage,
    activeDevice,
    cfgEnabled,
    hasValidImage,
    failureSignature,
    openedForDevice,
    imageLoadFailedForVersion,
    clearPendingTimer,
  ]);

  // Schedule popup display after Homepage load completion + configured delay.
  // Re-evaluates automatically whenever THIS device's live settings change from Admin.
  useEffect(() => {
    clearPendingTimer();

    if (!isHomepage || isLoading) return;
    if (!cfgEnabled || !hasValidImage) return;
    if (imageLoadFailedForVersion === failureSignature) return;

    // If modal is already open for this exact device, keep it open seamlessly
    // (imageUrl updates live inside OfferPopupModal without restarting the timer).
    if (isOpenRef.current && openedForDeviceRef.current === activeDevice) {
      return;
    }

    const effectiveConfig: PopupDeviceConfig = {
      enabled: cfgEnabled,
      imageUrl: cfgImageUrl,
      delaySeconds: cfgDelaySeconds,
      frequencyValue: cfgFrequencyValue,
      frequencyUnit: cfgFrequencyUnit,
      campaignVersion: cfgCampaignVersion,
    };

    if (!shouldShowPopupNow(effectiveConfig, activeDevice)) {
      return;
    }

    let cancelled = false;

    const startDelayCountdown = () => {
      if (cancelled) return;
      const delayMs = Math.max(0, Math.round(cfgDelaySeconds * 1000));
      delayTimerRef.current = window.setTimeout(() => {
        delayTimerRef.current = null;
        if (cancelled) return;
        if (shouldShowPopupNow(effectiveConfig, activeDevice)) {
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
    cfgEnabled,
    cfgImageUrl,
    cfgDelaySeconds,
    cfgFrequencyValue,
    cfgFrequencyUnit,
    cfgCampaignVersion,
    hasValidImage,
    failureSignature,
    imageLoadFailedForVersion,
    clearPendingTimer,
  ]);

  const handleClose = useCallback(() => {
    clearPendingTimer();
    setIsOpen(false);
    setOpenedForDevice(null);
    recordPopupDismissal(activeDevice, cfgCampaignVersion);
  }, [activeDevice, cfgCampaignVersion, clearPendingTimer]);

  const handleImageError = useCallback(() => {
    clearPendingTimer();
    setIsOpen(false);
    setOpenedForDevice(null);
    setImageLoadFailedForVersion(failureSignature);
  }, [failureSignature, clearPendingTimer]);

  if (
    !isHomepage ||
    !cfgEnabled ||
    !hasValidImage ||
    openedForDevice !== activeDevice
  ) {
    return null;
  }

  return (
    <OfferPopupModal
      open={isOpen}
      device={activeDevice}
      imageUrl={cfgImageUrl}
      onClose={handleClose}
      onImageError={handleImageError}
    />
  );
}
