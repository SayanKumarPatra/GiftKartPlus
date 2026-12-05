import { useCallback, useRef, useState } from 'react';
import { lookupIndianPincode } from './useDeliveryLocation';
import type { PincodeLookupInfo, PincodeSuggestion } from '../utils/locationHelpers';

export function usePincodeSuggestions() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<PincodeSuggestion[]>([]);
  const seqRef = useRef(0);

  const resetLookup = useCallback(() => {
    seqRef.current += 1;
    setLoading(false);
    setError('');
    setSuggestions([]);
  }, []);

  const triggerLookup = useCallback(
    async (
      rawPin: string,
      onResolved?: (info: PincodeLookupInfo, list: PincodeSuggestion[]) => void
    ): Promise<void> => {
      const digits = rawPin.replace(/\D/g, '').slice(0, 6);
      const seq = ++seqRef.current;

      if (digits.length < 6) {
        setLoading(false);
        setError('');
        setSuggestions([]);
        return;
      }

      if (!/^[1-9]\d{5}$/.test(digits)) {
        setLoading(false);
        setSuggestions([]);
        setError('Please enter a valid 6-digit Indian PIN code (cannot start with 0).');
        return;
      }

      setLoading(true);
      setError('');
      const res = await lookupIndianPincode(digits);
      if (seq !== seqRef.current) return;
      setLoading(false);

      if (!res.ok || !res.data) {
        setSuggestions([]);
        setError(
          res.errorMessage || 'PIN code not found. Please check the 6-digit PIN code.'
        );
        return;
      }

      const list: PincodeSuggestion[] =
        Array.isArray(res.data.suggestions) && res.data.suggestions.length > 0
          ? res.data.suggestions
          : (res.data.postOffices ?? [res.data.locality]).map((po) => ({
              postOffice: po,
              locality: po,
              district: res.data!.district,
              state: res.data!.state,
              pincode: digits,
            }));

      setSuggestions(list);
      setError('');
      onResolved?.(res.data, list);
    },
    []
  );

  return {
    loading,
    error,
    suggestions,
    triggerLookup,
    resetLookup,
  };
}
