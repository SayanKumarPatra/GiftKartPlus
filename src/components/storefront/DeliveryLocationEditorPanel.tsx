import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import type { SavedAddress } from '../../types';
import type {
  DeliveryLocationData,
  LocationErrorCode,
  PincodeLookupInfo,
} from '../../utils/locationHelpers';
import type { DeliveryLocationStatus } from '../../hooks/useDeliveryLocation';

interface SavedAddressEntry {
  address: SavedAddress;
  location: DeliveryLocationData;
}

interface DeliveryLocationEditorPanelProps {
  currentLocation: DeliveryLocationData | null;
  status: DeliveryLocationStatus;
  errorCode: LocationErrorCode | null;
  errorMessage: string;
  savedAddressEntries: SavedAddressEntry[];
  onRequestGps: () => Promise<boolean>;
  onLookupPincode: (rawPin: string) => Promise<{
    ok: boolean;
    data?: PincodeLookupInfo;
    errorCode?: LocationErrorCode;
    errorMessage?: string;
  }>;
  onConfirmPincode: (info: PincodeLookupInfo) => boolean;
  onSelectSavedAddress: (address: SavedAddress) => boolean;
  onApplied?: (formattedAddress: string) => void;
  compact?: boolean;
}

export function DeliveryLocationEditorPanel({
  currentLocation,
  status,
  errorCode,
  errorMessage,
  savedAddressEntries,
  onRequestGps,
  onLookupPincode,
  onConfirmPincode,
  onSelectSavedAddress,
  onApplied,
  compact = false,
}: DeliveryLocationEditorPanelProps) {
  const [pinInput, setPinInput] = useState(currentLocation?.pincode ?? '');
  const [lookingUpPin, setLookingUpPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pendingPinPreview, setPendingPinPreview] = useState<PincodeLookupInfo | null>(
    null
  );

  const isDetectingGps = status === 'detecting';
  const showGpsRetry =
    errorCode === 'accuracy_too_low' ||
    errorCode === 'timeout' ||
    errorCode === 'reverse_geocode_failed';

  async function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pinInput.replace(/\D/g, '').trim();
    if (!/^[1-9]\d{5}$/.test(cleaned)) {
      setPendingPinPreview(null);
      setPinError('Please enter a valid 6-digit Indian PIN code (e.g., 721155).');
      return;
    }

    setPinError('');
    setLookingUpPin(true);
    const result = await onLookupPincode(cleaned);
    setLookingUpPin(false);

    if (!result.ok || !result.data) {
      setPendingPinPreview(null);
      setPinError(
        result.errorMessage || 'PIN code not found. Please check and try again.'
      );
      return;
    }

    setPendingPinPreview(result.data);
  }

  function handleConfirmPendingPin() {
    if (!pendingPinPreview) return;
    const ok = onConfirmPincode(pendingPinPreview);
    if (ok) {
      const label = pendingPinPreview.formattedAddress;
      setPendingPinPreview(null);
      setPinError('');
      onApplied?.(label);
    }
  }

  async function handleGpsClick() {
    setPinError('');
    setPendingPinPreview(null);
    const ok = await onRequestGps();
    if (ok) {
      onApplied?.('GPS Location');
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
      {/* Current Verified Location Banner (when available) */}
      {currentLocation && (
        <div className="rounded-xl border border-[#EBD8FF] bg-[#FAF6FF] px-3 py-2 text-left">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-semibold text-[#6E5B85]">
                {currentLocation.source === 'saved_address'
                  ? `Saved Address${currentLocation.savedAddressLabel ? ` · ${currentLocation.savedAddressLabel}` : ''}`
                  : currentLocation.source === 'gps'
                    ? `Current GPS Location${currentLocation.accuracy ? ` (±${currentLocation.accuracy}m)` : ''}`
                    : 'Selected PIN Location'}
              </p>
              <p className="text-[12.5px] font-bold leading-snug text-[#1E1035]">
                {currentLocation.formattedAddress}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Priority 1: Customer Saved Delivery Addresses */}
      {savedAddressEntries.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6E5B85]">
            Saved Addresses
          </p>
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
            {savedAddressEntries.map(({ address, location }) => {
              const isSelected =
                currentLocation?.source === 'saved_address' &&
                currentLocation.savedAddressId === address.id;
              return (
                <button
                  key={address.id}
                  type="button"
                  onClick={() => {
                    if (onSelectSavedAddress(address)) {
                      onApplied?.(location.formattedAddress);
                    }
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[#6A11CB] bg-[#F5ECFF]'
                      : 'border-[#EAE2F5] bg-white hover:bg-[#FAF7FF]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12px] font-bold text-[#1E1035]">
                        {address.label || 'Saved Address'}
                      </span>
                      {address.isDefault && (
                        <span className="shrink-0 rounded bg-[#EBD8FF] px-1.5 py-0.5 text-[9.5px] font-bold text-[#6A11CB]">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] font-medium text-[#4A3C61]">
                      {location.formattedAddress}
                    </p>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-[#6A11CB] stroke-[2.4]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Priority 3: Verified Manual 6-Digit PIN Code Entry */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#6E5B85]">
          Enter 6-Digit PIN Code
        </p>
        <form onSubmit={handleLookupSubmit} className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setPinInput(digits);
              if (pinError) setPinError('');
              if (pendingPinPreview && digits !== pendingPinPreview.pincode) {
                setPendingPinPreview(null);
              }
            }}
            placeholder="e.g. 721155"
            aria-label="6-digit Indian PIN code"
            className="h-[40px] min-w-0 flex-1 rounded-xl border border-[#DFD2F2] bg-[#FAF6FF] px-3 font-mono text-[13.5px] font-bold tracking-wider text-[#1E1035] placeholder:font-sans placeholder:text-[12.5px] placeholder:font-medium placeholder:tracking-normal placeholder:text-[#84729B] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookingUpPin}
            className="inline-flex h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6A11CB] px-3.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#580EAA] disabled:opacity-60"
          >
            {lookingUpPin ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <span>Check</span>
            )}
          </button>
        </form>

        {pinError && (
          <div className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-left text-[11.5px] font-medium text-rose-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{pinError}</span>
          </div>
        )}

        {pendingPinPreview && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-left">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-emerald-700">
              Verified PIN Location
            </p>
            <p className="mt-0.5 text-[13px] font-extrabold text-[#1E1035]">
              {pendingPinPreview.formattedAddress}
            </p>
            {pendingPinPreview.district && (
              <p className="mt-0.5 text-[11px] text-[#4A3C61]">
                District: {pendingPinPreview.district}
              </p>
            )}
            <button
              type="button"
              onClick={handleConfirmPendingPin}
              className="mt-2 inline-flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-3 text-[12px] font-bold text-white transition-colors hover:bg-[#15803D]"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Confirm This Location</span>
            </button>
          </div>
        )}
      </div>

      {/* Priority 2: High-Accuracy GPS Location & Clear Error/Retry Handling */}
      <div className="space-y-2 border-t border-[#EFE6FA] pt-2.5">
        <button
          type="button"
          disabled={isDetectingGps}
          onClick={() => void handleGpsClick()}
          className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#DFC4FF] bg-[#FAF5FF] px-3.5 text-[12.5px] font-bold text-[#6A11CB] transition-colors hover:bg-[#F3E8FF] disabled:opacity-65"
        >
          {isDetectingGps ? (
            <>
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>Detecting accurate GPS location...</span>
            </>
          ) : showGpsRetry ? (
            <>
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>Retry GPS Location</span>
            </>
          ) : (
            <>
              <LocateFixed className="h-4 w-4 shrink-0" />
              <span>Use Current GPS Location</span>
            </>
          )}
        </button>

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-[11.5px] leading-snug text-amber-900">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
