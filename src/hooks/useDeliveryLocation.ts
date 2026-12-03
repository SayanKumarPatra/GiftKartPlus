import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeliveryZone } from '../types';
import { extractValidSixDigitPin } from '../utils/deliveryEstimate';

const SESSION_DETECTED_KEY = 'giftkart:geo_detected_label';
const SESSION_DETECTED_PIN_KEY = 'giftkart:geo_detected_pincode';
const SESSION_PROMPTED_KEY = 'giftkart:geo_auto_prompted';
const MANUAL_CITY_STORAGE_KEY = 'giftkart:manual_delivery_location';
const MANUAL_PIN_STORAGE_KEY = 'giftkart:manual_delivery_pincode';

export type DeliveryLocationStatus =
  | 'idle'
  | 'detecting'
  | 'detected'
  | 'manual'
  | 'denied'
  | 'unavailable';

interface ReverseGeocodeResult {
  label: string;
  city: string;
  locality: string;
  state: string;
  postcode: string;
}

const STATE_ABBREVIATIONS: Record<string, string> = {
  'west bengal': 'WB',
  maharashtra: 'MH',
  karnataka: 'KA',
  'tamil nadu': 'TN',
  'uttar pradesh': 'UP',
  'madhya pradesh': 'MP',
  'andhra pradesh': 'AP',
  telangana: 'TS',
  gujarat: 'GJ',
  rajasthan: 'RJ',
  kerala: 'KL',
  odisha: 'OD',
  bihar: 'BR',
  jharkhand: 'JH',
  assam: 'AS',
  punjab: 'PB',
  haryana: 'HR',
  delhi: 'DL',
};

function formatStateShort(state: string): string {
  const trimmed = state.trim();
  if (!trimmed) return '';
  return STATE_ABBREVIATIONS[trimmed.toLowerCase()] ?? trimmed;
}

function formatLocationLabel(
  locality: string,
  city: string,
  state: string
): string {
  const primary = (locality || city).trim();
  const shortState = formatStateShort(state);
  if (primary && shortState && primary.toLowerCase() !== shortState.toLowerCase()) {
    return `${primary}, ${shortState}`;
  }
  return primary || shortState || '';
}

async function reverseGeocodeCoords(
  latitude: number,
  longitude: number
): Promise<ReverseGeocodeResult | null> {
  // Primary: BigDataCloud client reverse geocode with explicit GPS latitude & longitude
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      String(latitude)
    )}&longitude=${encodeURIComponent(String(longitude))}&localityLanguage=en`;
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        postcode?: string;
      };
      const locality = (data.locality ?? '').trim();
      const city = (data.city ?? '').trim();
      const state = (data.principalSubdivision ?? '').trim();
      const postcode = (data.postcode ?? '').trim();
      const label = formatLocationLabel(locality, city, state);
      if (label) {
        return { label, city, locality, state, postcode };
      }
    }
  } catch {
    // Fall through to secondary reverse geocoder
  }

  // Backup: OpenStreetMap Nominatim reverse geocoding using the exact GPS coordinates
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(latitude)
    )}&lon=${encodeURIComponent(String(longitude))}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        address?: {
          suburb?: string;
          village?: string;
          town?: string;
          city?: string;
          county?: string;
          state?: string;
          postcode?: string;
        };
      };
      const addr = data.address ?? {};
      const locality = (
        addr.suburb ||
        addr.village ||
        addr.town ||
        addr.city ||
        addr.county ||
        ''
      ).trim();
      const city = (addr.city || addr.town || addr.village || '').trim();
      const state = (addr.state ?? '').trim();
      const postcode = (addr.postcode ?? '').trim();
      const label = formatLocationLabel(locality, city, state);
      if (label) {
        return { label, city, locality, state, postcode };
      }
    }
  } catch {
    // Silently fail without faking any location
  }

  return null;
}

export function formatZoneLabel(zone: DeliveryZone): string {
  const shortState = formatStateShort(zone.state);
  return shortState ? `${zone.name.trim()}, ${shortState}` : zone.name.trim();
}

export function useDeliveryLocation(deliveryZones?: DeliveryZone[]) {
  const [locationLabel, setLocationLabel] = useState<string | null>(() => {
    try {
      const manual = window.localStorage.getItem(MANUAL_CITY_STORAGE_KEY)?.trim();
      if (manual) return manual;
      const sessionDetected = window.sessionStorage
        .getItem(SESSION_DETECTED_KEY)
        ?.trim();
      if (sessionDetected) return sessionDetected;
    } catch {
      // Ignore storage access errors
    }
    return null;
  });

  const [locationPincode, setLocationPincode] = useState<string | null>(() => {
    try {
      const manualPin = extractValidSixDigitPin(
        window.localStorage.getItem(MANUAL_PIN_STORAGE_KEY)
      );
      if (manualPin) return manualPin;
      const manualFromLabel = extractValidSixDigitPin(
        window.localStorage.getItem(MANUAL_CITY_STORAGE_KEY)
      );
      if (manualFromLabel) return manualFromLabel;
      const detectedPin = extractValidSixDigitPin(
        window.sessionStorage.getItem(SESSION_DETECTED_PIN_KEY)
      );
      if (detectedPin) return detectedPin;
    } catch {
      // Ignore storage access errors
    }
    return null;
  });

  const [status, setStatus] = useState<DeliveryLocationStatus>(() => {
    try {
      if (window.localStorage.getItem(MANUAL_CITY_STORAGE_KEY)?.trim()) {
        return 'manual';
      }
      if (window.sessionStorage.getItem(SESSION_DETECTED_KEY)?.trim()) {
        return 'detected';
      }
    } catch {
      // Ignore storage access errors
    }
    return 'idle';
  });

  const inFlightRef = useRef(false);

  const requestCurrentLocation = useCallback((isManualTrigger = false) => {
    if (inFlightRef.current) return;
    if (
      typeof window === 'undefined' ||
      !('geolocation' in navigator) ||
      !window.isSecureContext
    ) {
      setStatus('unavailable');
      return;
    }

    inFlightRef.current = true;
    setStatus('detecting');

    try {
      window.sessionStorage.setItem(SESSION_PROMPTED_KEY, '1');
    } catch {
      // Ignore storage errors
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        void reverseGeocodeCoords(latitude, longitude).then((resolved) => {
          inFlightRef.current = false;
          if (resolved?.label) {
            const validPin = extractValidSixDigitPin(resolved.postcode);
            setLocationLabel(resolved.label);
            setLocationPincode(validPin);
            setStatus('detected');
            try {
              window.sessionStorage.setItem(SESSION_DETECTED_KEY, resolved.label);
              if (validPin) {
                window.sessionStorage.setItem(SESSION_DETECTED_PIN_KEY, validPin);
              } else {
                window.sessionStorage.removeItem(SESSION_DETECTED_PIN_KEY);
              }
              if (isManualTrigger) {
                window.localStorage.removeItem(MANUAL_CITY_STORAGE_KEY);
                window.localStorage.removeItem(MANUAL_PIN_STORAGE_KEY);
              }
            } catch {
              // Ignore storage errors
            }
          } else {
            setStatus('unavailable');
          }
        });
      },
      (err) => {
        inFlightRef.current = false;
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('denied');
        } else {
          setStatus('unavailable');
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 5 * 60 * 1000,
      }
    );
  }, []);

  // Automatically trigger browser's official Geolocation permission once on Homepage load
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('geolocation' in navigator) ||
      !window.isSecureContext
    ) {
      return;
    }

    let hasManualSelection = false;
    let hasSessionDetected = false;
    let alreadyPromptedThisSession = false;

    try {
      hasManualSelection = Boolean(
        window.localStorage.getItem(MANUAL_CITY_STORAGE_KEY)?.trim()
      );
      hasSessionDetected = Boolean(
        window.sessionStorage.getItem(SESSION_DETECTED_KEY)?.trim()
      );
      alreadyPromptedThisSession =
        window.sessionStorage.getItem(SESSION_PROMPTED_KEY) === '1';
    } catch {
      // Ignore storage errors
    }

    if (hasManualSelection || hasSessionDetected) {
      return;
    }

    let cancelled = false;

    const triggerIfAllowed = async () => {
      try {
        if ('permissions' in navigator && navigator.permissions?.query) {
          const perm = await navigator.permissions.query({
            name: 'geolocation' as PermissionName,
          });
          if (cancelled) return;
          if (perm.state === 'denied') {
            setStatus('denied');
            return;
          }
          if (perm.state === 'granted') {
            requestCurrentLocation(false);
            return;
          }
        }
      } catch {
        // Safari/iOS may not support permissions.query for geolocation — proceed safely
      }

      if (!cancelled && !alreadyPromptedThisSession) {
        requestCurrentLocation(false);
      }
    };

    void triggerIfAllowed();

    return () => {
      cancelled = true;
    };
  }, [requestCurrentLocation]);

  const selectManualLocation = useCallback((label: string, explicitPincode?: string) => {
    const cleaned = label.trim();
    if (!cleaned) return;
    const validPin =
      extractValidSixDigitPin(explicitPincode) ?? extractValidSixDigitPin(cleaned);
    setLocationLabel(cleaned);
    setLocationPincode(validPin);
    setStatus('manual');
    try {
      window.localStorage.setItem(MANUAL_CITY_STORAGE_KEY, cleaned);
      if (validPin) {
        window.localStorage.setItem(MANUAL_PIN_STORAGE_KEY, validPin);
      } else {
        window.localStorage.removeItem(MANUAL_PIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const activeZoneOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const zone of deliveryZones ?? []) {
      if (!zone.isActive) continue;
      const formatted = formatZoneLabel(zone);
      if (formatted && !seen.has(formatted)) {
        seen.add(formatted);
        list.push(formatted);
      }
    }
    return list;
  }, [deliveryZones]);

  const matchedZone = useMemo(() => {
    if (!locationLabel || !deliveryZones?.length) return null;
    const normalized = locationLabel.toLowerCase();
    return (
      deliveryZones.find((zone) => {
        if (!zone.isActive) return false;
        const zoneName = zone.name.trim().toLowerCase();
        return Boolean(zoneName && normalized.includes(zoneName));
      }) ?? null
    );
  }, [deliveryZones, locationLabel]);

  return {
    locationLabel,
    locationPincode,
    status,
    matchedZone,
    activeZoneOptions,
    requestCurrentLocation,
    selectManualLocation,
  };
}
