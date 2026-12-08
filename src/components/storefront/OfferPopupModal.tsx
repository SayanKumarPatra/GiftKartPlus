import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PopupDeviceType } from '../../types';
import { isSafePopupImageUrl } from '../../services/popupOfferService';

interface OfferPopupModalProps {
  open: boolean;
  device: PopupDeviceType;
  imageUrl: string;
  onClose: () => void;
  onImageError?: () => void;
  isPreview?: boolean;
}

/**
 * Compact, GiftKart-branded responsive promotional popup modal.
 * Used identically on the Customer Homepage and in Admin Panel Preview:
 *  - Mobile:  ~320–360px width, max 75% viewport height, preserves 4:5 aspect ratio
 *  - Desktop: ~560–680px width, max 50% viewport height, preserves 16:9 aspect ratio
 *  - Zero cropping, zero stretching, zero unnecessary text or decoration.
 */
export function OfferPopupModal({
  open,
  device,
  imageUrl,
  onClose,
  onImageError,
  isPreview = false,
}: OfferPopupModalProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  const safeUrl = isSafePopupImageUrl(imageUrl) ? imageUrl.trim() : '';

  useEffect(() => {
    if (open && safeUrl) {
      setRendered(true);
      const rafId = window.requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    setVisible(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, safeUrl]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!rendered || !safeUrl || typeof document === 'undefined') {
    return null;
  }

  const isMobilePopup = device === 'mobile';

  // Mobile: compact 320–360px centered modal, max 75% viewport height
  // Desktop: compact 560–680px centered modal, max 50% viewport height so homepage stays visible
  const frameWidthClass = isMobilePopup
    ? 'w-fit max-w-[min(352px,calc(100vw-24px))]'
    : 'w-fit max-w-[min(640px,calc(100vw-48px))]';

  const imageConstraintClass = isMobilePopup
    ? 'block h-auto w-auto max-w-full max-h-[75vh] max-h-[75dvh] object-contain select-none'
    : 'block h-auto w-auto max-w-full max-h-[50vh] max-h-[50dvh] object-contain select-none';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPreview ? `GiftKart ${isMobilePopup ? 'Mobile' : 'Desktop'} Offer Popup Preview` : 'GiftKart Promotional Offer'}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-6 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        visible ? 'bg-[#160826]/55 opacity-100 backdrop-blur-[2px]' : 'bg-[#160826]/0 opacity-0'
      }`}
    >
      <div
        className={`relative ${frameWidthClass} overflow-hidden rounded-[20px] sm:rounded-[22px] border border-[#EBD8FF]/85 bg-white shadow-[0_24px_64px_-16px_rgba(32,10,64,0.48),0_0_0_1px_rgba(106,17,203,0.12)] transition-all duration-200 ease-out motion-reduce:transition-none ${
          visible ? 'scale-100 opacity-100 translate-y-0' : 'scale-95 opacity-0 translate-y-1'
        }`}
      >
        {/* Top-Right Compact Circular Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close promotional popup"
          className="absolute right-2.5 top-2.5 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#EBD8FF] bg-white/95 text-[#2D1154] shadow-[0_4px_14px_rgba(22,8,38,0.22)] backdrop-blur-xs transition-all duration-150 hover:border-[#6A11CB] hover:bg-[#6A11CB] hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D8D] focus-visible:ring-offset-2 sm:h-9 sm:w-9"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>

        {/* Uncropped, Aspect-Ratio-Preserved Offer Banner */}
        <img
          src={safeUrl}
          alt="GiftKart Special Offer"
          referrerPolicy="no-referrer"
          draggable={false}
          decoding="async"
          onError={() => {
            if (onImageError) {
              onImageError();
            } else {
              onClose();
            }
          }}
          className={imageConstraintClass}
        />
      </div>
    </div>,
    document.body
  );
}
