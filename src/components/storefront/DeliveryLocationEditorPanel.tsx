import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { SavedAddress } from '../../types';
import {
  formatDeliveryLocationDisplay,
  type DeliveryLocationData,
  type DetectedGpsAddressHint,
  type LocationErrorCode,
  type PincodeLookupInfo,
  type PincodeSuggestion,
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
  gpsAddressHint?: DetectedGpsAddressHint | null;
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
  gpsAddressHint,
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
  const [localityFilter, setLocalityFilter] = useState('');
  const requestSeqRef = useRef(0);
  const pinSectionRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const isDetectingGps = status === 'detecting';
  const showGpsRetry =
    errorCode === 'accuracy_too_low' ||
    errorCode === 'timeout' ||
    errorCode === 'reverse_geocode_failed';

  const runPincodeLookup = useCallback(
    async (rawPin: string) => {
      const cleaned = rawPin.replace(/\D/g, '').trim();
      const seq = ++requestSeqRef.current;

      if (!/^[1-9]\d{5}$/.test(cleaned)) {
        setLookingUpPin(false);
        setPendingPinPreview(null);
        setLocalityFilter('');
        setPinError('Please enter a valid 6-digit Indian PIN code (e.g., 700001 or 721155).');
        return;
      }

      setPinError('');
      setLookingUpPin(true);
      const result = await onLookupPincode(cleaned);
      if (seq !== requestSeqRef.current) return;
      setLookingUpPin(false);

      if (!result.ok || !result.data) {
        setPendingPinPreview(null);
        setLocalityFilter('');
        setPinError(
          result.errorMessage || 'PIN code not found. Please check the 6-digit PIN code and try again.'
        );
        return;
      }

      setLocalityFilter('');
      setPendingPinPreview(result.data);
    },
    [onLookupPincode]
  );

  // Auto-focus PIN input when GPS returned a real locality without a verified PIN
  useEffect(() => {
    if (gpsAddressHint && pinInputRef.current) {
      pinInputRef.current.focus();
    }
  }, [gpsAddressHint]);

  function handlePinInputChange(rawValue: string) {
    const digits = rawValue.replace(/\D/g, '').slice(0, 6);
    setPinInput(digits);

    if (digits.length < 6) {
      requestSeqRef.current += 1;
      setLookingUpPin(false);
      setPinError('');
      setPendingPinPreview(null);
      setLocalityFilter('');
      return;
    }

    if (!/^[1-9]\d{5}$/.test(digits)) {
      requestSeqRef.current += 1;
      setLookingUpPin(false);
      setPendingPinPreview(null);
      setPinError('Please enter a valid 6-digit Indian PIN code (cannot start with 0).');
      return;
    }

    // Automatically fetch real Post Office / Locality suggestions on 6 digits
    void runPincodeLookup(digits);
  }

  async function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runPincodeLookup(pinInput);
  }

  const allSuggestions = useMemo<PincodeSuggestion[]>(() => {
    if (!pendingPinPreview) return [];
    if (Array.isArray(pendingPinPreview.suggestions) && pendingPinPreview.suggestions.length > 0) {
      return pendingPinPreview.suggestions;
    }
    if (Array.isArray(pendingPinPreview.postOffices) && pendingPinPreview.postOffices.length > 0) {
      return pendingPinPreview.postOffices.map((po) => ({
        postOffice: po,
        locality: po,
        district: pendingPinPreview.district,
        state: pendingPinPreview.state,
        pincode: pendingPinPreview.pincode,
      }));
    }
    return [
      {
        postOffice: pendingPinPreview.locality,
        locality: pendingPinPreview.locality,
        district: pendingPinPreview.district,
        state: pendingPinPreview.state,
        pincode: pendingPinPreview.pincode,
      },
    ];
  }, [pendingPinPreview]);

  const filteredSuggestions = useMemo(() => {
    const query = localityFilter.trim().toLowerCase();
    if (!query) return allSuggestions;
    return allSuggestions.filter((item) => {
      const haystack = `${item.postOffice} ${item.block ?? ''} ${item.district ?? ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [allSuggestions, localityFilter]);

  function handleSelectSuggestion(suggestion: PincodeSuggestion) {
    const formattedAddress = formatDeliveryLocationDisplay({
      locality: suggestion.locality || suggestion.postOffice,
      district: suggestion.district,
      state: suggestion.state,
      pincode: suggestion.pincode,
      country: 'India',
    });

    const chosenInfo: PincodeLookupInfo = {
      locality: suggestion.locality || suggestion.postOffice,
      district: suggestion.district,
      state: suggestion.state,
      pincode: suggestion.pincode,
      country: 'India',
      formattedAddress,
      postOffices: allSuggestions.map((s) => s.postOffice),
      suggestions: allSuggestions,
    };

    const ok = onConfirmPincode(chosenInfo);
    if (ok) {
      setPendingPinPreview(null);
      setLocalityFilter('');
      setPinError('');
      onApplied?.(formattedAddress);
    }
  }

  async function handleGpsClick() {
    setPinError('');
    setPendingPinPreview(null);
    setLocalityFilter('');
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

      {/* Priority 3: Verified Manual 6-Digit PIN Code Search + Live Post Office Suggestions */}
      <div ref={pinSectionRef} className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#6E5B85]">
          Search by 6-Digit PIN Code
        </p>
        <form onSubmit={handleLookupSubmit} className="flex gap-2">
          <input
            ref={pinInputRef}
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            value={pinInput}
            onFocus={() => {
              // Keep search input + suggestions visible above mobile keyboard
              window.setTimeout(() => {
                pinSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                });
              }, 120);
            }}
            onChange={(e) => handlePinInputChange(e.target.value)}
            placeholder="e.g. 700001, 721155, 734001"
            aria-label="6-digit Indian PIN code"
            className="h-[40px] min-w-0 flex-1 rounded-xl border border-[#DFD2F2] bg-[#FAF6FF] px-3 font-mono text-[13.5px] font-bold tracking-wider text-[#1E1035] placeholder:font-sans placeholder:text-[12px] placeholder:font-medium placeholder:tracking-normal placeholder:text-[#84729B] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookingUpPin}
            className="inline-flex h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#6A11CB] px-3.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#580EAA] disabled:opacity-60"
          >
            {lookingUpPin ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                <span>Check</span>
              </>
            )}
          </button>
        </form>

        {lookingUpPin && (
          <div className="flex items-center gap-2 rounded-xl border border-[#E7D8FA] bg-[#FAF6FF] px-3 py-2 text-[11.5px] font-semibold text-[#6A11CB]">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <span>Fetching Post Office &amp; Locality for PIN {pinInput}...</span>
          </div>
        )}

        {pinError && !lookingUpPin && (
          <div
            role="alert"
            className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-left text-[11.5px] font-medium text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{pinError}</span>
          </div>
        )}

        {/* Selectable Post Office / Locality Suggestions List */}
        {pendingPinPreview && !lookingUpPin && allSuggestions.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-[#DEC9FA] bg-white shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-[#F2E8FF] bg-[#FAF6FF] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wide text-[#6A11CB]">
                  Location Suggestions ({allSuggestions.length})
                </p>
                <p className="truncate text-[11px] font-medium text-[#594A6B]">
                  {pendingPinPreview.district
                    ? `${pendingPinPreview.district}, ${pendingPinPreview.state}`
                    : pendingPinPreview.state}{' '}
                  · PIN {pendingPinPreview.pincode}
                </p>
              </div>
            </div>

            {allSuggestions.length > 5 && (
              <div className="border-b border-[#F2E8FF] bg-white px-2.5 py-1.5">
                <input
                  type="text"
                  value={localityFilter}
                  onChange={(e) => setLocalityFilter(e.target.value)}
                  placeholder="Filter locality or post office..."
                  aria-label="Filter locality suggestions"
                  className="h-8 w-full rounded-lg border border-[#E6DAF8] bg-[#FAF7FF] px-2.5 text-[12px] font-medium text-[#1E1035] placeholder:text-[#8A79A1] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div
              role="listbox"
              aria-label="Available localities for this PIN code"
              className={`${
                compact ? 'max-h-48' : 'max-h-52'
              } divide-y divide-[#F5EEFF] overflow-y-auto overscroll-contain`}
            >
              {filteredSuggestions.length === 0 ? (
                <p className="px-3 py-3 text-center text-[11.5px] font-medium text-[#6E5B85]">
                  No matching post office found for &ldquo;{localityFilter}&rdquo;.
                </p>
              ) : (
                filteredSuggestions.map((item) => {
                  const isCurrent =
                    currentLocation?.pincode === item.pincode &&
                    currentLocation.locality.toLowerCase() === item.postOffice.toLowerCase();
                  const subParts = [
                    item.block && item.block.toLowerCase() !== item.postOffice.toLowerCase()
                      ? item.block
                      : undefined,
                    item.district,
                    item.state,
                  ].filter(Boolean);

                  return (
                    <button
                      key={`${item.pincode}-${item.postOffice}`}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      onClick={() => handleSelectSuggestion(item)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'bg-[#F3E8FF]'
                          : 'bg-white hover:bg-[#FAF6FF] active:bg-[#F3E8FF]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[12.5px] font-bold leading-snug text-[#1E1035]">
                              {item.postOffice}
                            </span>
                            {item.branchType && (
                              <span className="rounded bg-[#F4EAFF] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#6A11CB]">
                                {item.branchType.replace(' Post Office', '')}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] font-medium text-[#594A6B]">
                            {subParts.join(', ')} - {item.pincode}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#6A11CB]/10 px-2 py-1 text-[10.5px] font-bold text-[#6A11CB]">
                        Select
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Priority 2: High-Accuracy GPS Location & Honest Reverse Geocoding (Never Guesses PIN) */}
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

        {/* Honest Reverse-Geocoded Locality & Address when GPS coordinates lack a verified PIN */}
        {gpsAddressHint && (
          <div className="rounded-xl border border-[#D8B4FE] bg-[#FAF5FF] px-3 py-2.5 text-left">
            <div className="flex items-start gap-2">
              <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
              <div className="min-w-0 flex-1">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wide text-[#6A11CB]">
                  Detected GPS Locality
                </p>
                <p className="mt-0.5 text-[12.5px] font-bold leading-snug text-[#1E1035]">
                  {gpsAddressHint.formattedAddress}
                </p>
                <p className="mt-1 text-[11px] leading-snug text-[#594A6B]">
                  No verified PIN code was found at these GPS coordinates. Please enter your exact 6-digit PIN code above to confirm delivery.
                </p>
              </div>
            </div>
          </div>
        )}

        {errorMessage && errorCode !== 'gps_needs_pincode' && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-[11.5px] leading-snug text-amber-900">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Priority 1: Customer Saved Delivery Addresses */}
      {savedAddressEntries.length > 0 && (
        <div className="space-y-1.5 border-t border-[#EFE6FA] pt-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#6E5B85]">
            Saved Addresses
          </p>
          <div className="max-h-36 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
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
    </div>
  );
}
