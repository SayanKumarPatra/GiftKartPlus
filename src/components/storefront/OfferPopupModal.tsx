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
    ? 'block h-auto w-auto max-w-full max-h-[75vh] max-h-[75dvh] rounded-none object-contain select-none'
    : 'block h-auto w-auto max-w-full max-h-[50vh] max-h-[50dvh] rounded-none object-contain select-none';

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
        className={`relative ${frameWidthClass} rounded-none bg-transparent transition-all duration-200 ease-out motion-reduce:transition-none ${
          visible ? 'scale-100 opacity-100 translate-y-0' : 'scale-95 opacity-0 translate-y-1'
        }`}
      >
        {/* Top-Right Minimal Circular Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close promotional popup"
          className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[#B0B0B0] bg-white text-[#111111] shadow-none transition-colors duration-150 hover:border-[#8C8C8C] hover:bg-[#F5F5F5] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 focus-visible:ring-offset-1"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-[18px] w-[18px]"
            aria-hidden="true"
          >
            <path d="M5.5 5.5 18.5 18.5" />
            <path d="M18.5 5.5 5.5 18.5" />
          </svg>
        </button>

        {/* Uncropped, Aspect-Ratio-Preserved Offer Banner (No Border Radius, No Extra Border/Shadow) */}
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
