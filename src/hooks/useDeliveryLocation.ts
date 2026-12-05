import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { DeliveryZone, SavedAddress } from '../types';
import { extractValidSixDigitPin } from '../utils/deliveryEstimate';
import {
  buildLocationFromSavedAddress,
  DELIVERY_LOCATION_SYNC_EVENT,
  evaluatePincodeServiceability,
  formatDeliveryLocationDisplay,
  getLocationErrorMessage,
  haversineDistanceMeters,
  isValidIndianPincode,
  MAX_ACCEPTABLE_GPS_ACCURACY_METERS,
  MAX_REVERSE_GEOCODE_DISTANCE_METERS,
  normalizeIndianStateName,
  TARGET_HIGH_GPS_ACCURACY_METERS,
  VERIFIED_FALLBACK_PIN_DIRECTORY,
  type DeliveryLocationData,
  type DetectedGpsAddressHint,
  type LocationErrorCode,
  type PincodeLookupInfo,
  type PincodeSuggestion,
} from '../utils/locationHelpers';
import { useSavedAddresses } from './useStoreData';

const STORAGE_GPS_LOCATION_KEY = 'giftkart:v2_gps_location';
const STORAGE_MANUAL_LOCATION_KEY = 'giftkart:v2_manual_location';
const STORAGE_SELECTED_SAVED_ADDR_PREFIX = 'giftkart:v2_selected_saved_addr:';
const STORAGE_GPS_AUTO_PROMPTED_KEY = 'giftkart:v2_gps_auto_prompted';
const STORAGE_ACTIVE_OVERRIDE_KEY = 'giftkart:v2_active_override_source'; // 'manual_pin' | 'gps' | ''

export type DeliveryLocationStatus =
  | 'idle'
  | 'detecting'
  | 'saved_address'
  | 'detected'
  | 'manual'
  | 'denied'
  | 'accuracy_too_low'
  | 'timeout'
  | 'reverse_geocode_failed'
  | 'unavailable';

interface ApiReverseResult {
  locality?: string;
  district?: string;
  state?: string;
  pincode?: string;
  formattedAddress?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  distanceMeters?: number;
  verified?: boolean;
  needsPincode?: boolean;
  suggestions?: PincodeSuggestion[];
  code?: string;
  error?: string;
}

interface ApiPincodeResult {
  locality?: string;
  district?: string;
  state?: string;
  pincode?: string;
  country?: string;
  postOffices?: string[];
  suggestions?: PincodeSuggestion[];
  code?: string;
  error?: string;
}

function readStoredLocation(storage: Storage, key: string): DeliveryLocationData | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeliveryLocationData>;
    if (
      !parsed ||
      typeof parsed.pincode !== 'string' ||
      !isValidIndianPincode(parsed.pincode) ||
      typeof parsed.locality !== 'string' ||
      !parsed.locality.trim()
    ) {
      return null;
    }
    const state = normalizeIndianStateName(parsed.state);
    const formattedAddress = formatDeliveryLocationDisplay({
      locality: parsed.locality,
      district: parsed.district,
      state,
      pincode: parsed.pincode,
      country: parsed.country || 'India',
    });
    if (!formattedAddress) return null;
    return {
      locality: parsed.locality.trim(),
      district: parsed.district?.trim() || undefined,
      state,
      pincode: parsed.pincode.trim(),
      country: 'India',
      latitude: typeof parsed.latitude === 'number' ? parsed.latitude : undefined,
      longitude: typeof parsed.longitude === 'number' ? parsed.longitude : undefined,
      source:
        parsed.source === 'saved_address' ||
        parsed.source === 'gps' ||
        parsed.source === 'manual_pin'
          ? parsed.source
          : 'manual_pin',
      accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : undefined,
      savedAddressId: parsed.savedAddressId,
      savedAddressLabel: parsed.savedAddressLabel,
      formattedAddress,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeStoredLocation(
  storage: Storage,
  key: string,
  data: DeliveryLocationData | null
): void {
  try {
    if (!data) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function broadcastLocationSync(): void {
  try {
    window.dispatchEvent(new CustomEvent(DELIVERY_LOCATION_SYNC_EVENT));
  } catch {
    // Ignore event dispatch errors
  }
}

/**
 * Verifies a 6-digit Indian PIN code via GiftKart's server-side India Post proxy,
 * falling back to direct India Post API if running on a static-only host.
 * Never fabricates unknown PIN codes.
 */
export async function lookupIndianPincode(rawPin: string): Promise<{
  ok: boolean;
  data?: PincodeLookupInfo;
  errorCode?: LocationErrorCode;
  errorMessage?: string;
}> {
  const cleaned = rawPin.replace(/\D/g, '').trim();
  if (!isValidIndianPincode(cleaned)) {
    return {
      ok: false,
      errorCode: 'invalid_pin',
      errorMessage: getLocationErrorMessage('invalid_pin'),
    };
  }

  // 1. Primary: Server-side rate-limited & cached endpoint
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7500);
    const res = await fetch(`/api/location/pincode/${encodeURIComponent(cleaned)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as ApiPincodeResult;
      if (res.ok && payload.locality && payload.state && payload.pincode) {
        const state = normalizeIndianStateName(payload.state);
        const district = payload.district?.trim() || undefined;
        const normalizedSuggestions: PincodeSuggestion[] =
          Array.isArray(payload.suggestions) && payload.suggestions.length > 0
            ? payload.suggestions
                .filter((s) => Boolean(s?.postOffice || s?.locality))
                .map((s) => ({
                  postOffice: (s.postOffice || s.locality).trim(),
                  locality: (s.locality || s.postOffice).trim(),
                  block: s.block?.trim() || undefined,
                  district: s.district?.trim() || district,
                  state: normalizeIndianStateName(s.state || state),
                  pincode: cleaned,
                  branchType: s.branchType?.trim() || undefined,
                  deliveryStatus: s.deliveryStatus?.trim() || undefined,
                }))
            : Array.isArray(payload.postOffices) && payload.postOffices.length > 0
              ? payload.postOffices.map((po) => ({
                  postOffice: po.trim(),
                  locality: po.trim(),
                  district,
                  state,
                  pincode: cleaned,
                }))
              : [
                  {
                    postOffice: payload.locality.trim(),
                    locality: payload.locality.trim(),
                    district,
                    state,
                    pincode: cleaned,
                  },
                ];

        return {
          ok: true,
          data: {
            locality: payload.locality.trim(),
            district,
            state,
            pincode: cleaned,
            country: 'India',
            formattedAddress: formatDeliveryLocationDisplay({
              locality: payload.locality,
              district,
              state,
              pincode: cleaned,
              country: 'India',
            }),
            postOffices: normalizedSuggestions.map((s) => s.postOffice),
            suggestions: normalizedSuggestions,
          },
        };
      }
      if (payload.code === 'PIN_NOT_FOUND') {
        return {
          ok: false,
          errorCode: 'pin_not_found',
          errorMessage: getLocationErrorMessage('pin_not_found'),
        };
      }
      if (payload.code === 'INVALID_PIN') {
        return {
          ok: false,
          errorCode: 'invalid_pin',
          errorMessage: getLocationErrorMessage('invalid_pin'),
        };
      }
    }
  } catch {
    // Fall through to direct postal APIs if /api route is unavailable
  }

  let confirmedNotFound = false;

  // 2. Direct official India Post API (full Post Office list)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`https://api.postalpincode.in/pincode/${cleaned}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (res.ok) {
      const raw = (await res.json()) as Array<{
        Status?: string;
        PostOffice?: Array<{
          Name?: string;
          Block?: string;
          District?: string;
          Division?: string;
          State?: string;
          BranchType?: string;
          DeliveryStatus?: string;
        }> | null;
      }>;
      const entry = Array.isArray(raw) ? raw[0] : null;
      const offices = Array.isArray(entry?.PostOffice) ? entry.PostOffice : [];

      if (entry?.Status === 'Success' && offices.length > 0) {
        const deduped = new Map<string, PincodeSuggestion>();
        for (const po of offices) {
          const name = String(po.Name || '').trim();
          const poState = normalizeIndianStateName(po.State);
          const poDistrict = String(po.District || po.Division || '').trim() || undefined;
          const rawBlock = String(po.Block || '').trim();
          const block =
            rawBlock && rawBlock.toUpperCase() !== 'NA' && rawBlock.toLowerCase() !== name.toLowerCase()
              ? rawBlock
              : undefined;
          if (!name || !poState) continue;
          const key = name.toLowerCase();
          if (!deduped.has(key)) {
            deduped.set(key, {
              postOffice: name,
              locality: name,
              block,
              district: poDistrict,
              state: poState,
              pincode: cleaned,
              branchType: String(po.BranchType || '').trim() || undefined,
              deliveryStatus: String(po.DeliveryStatus || '').trim() || undefined,
            });
          }
        }

        const score = (s: PincodeSuggestion) => {
          const isDelivery = s.deliveryStatus === 'Delivery';
          const isMain = s.branchType === 'Sub Post Office' || s.branchType === 'Head Post Office';
          if (isDelivery && isMain) return 0;
          if (isDelivery) return 1;
          if (isMain) return 2;
          return 3;
        };

        const suggestions = Array.from(deduped.values()).sort((a, b) => {
          const diff = score(a) - score(b);
          return diff !== 0 ? diff : a.postOffice.localeCompare(b.postOffice);
        });

        if (suggestions.length > 0) {
          const known = VERIFIED_FALLBACK_PIN_DIRECTORY[cleaned];
          const primary =
            (known
              ? suggestions.find(
                  (s) => s.postOffice.toLowerCase() === known.locality.toLowerCase()
                )
              : undefined) ?? suggestions[0];

          return {
            ok: true,
            data: {
              locality: primary.locality,
              district: primary.district,
              state: primary.state,
              pincode: cleaned,
              country: 'India',
              formattedAddress: formatDeliveryLocationDisplay({
                locality: primary.locality,
                district: primary.district,
                state: primary.state,
                pincode: cleaned,
                country: 'India',
              }),
              postOffices: suggestions.map((s) => s.postOffice),
              suggestions,
            },
          };
        }
      }

      if (entry?.Status === 'Error' || entry?.Status === '404') {
        confirmedNotFound = true;
      }
    }
  } catch {
    // Fall through to secondary real postal API
  }

  // 3. Secondary real postal API on global Cloudflare CDN (CORS-enabled, reliable on Indian mobile networks)
  if (!confirmedNotFound) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`https://api.zippopotam.us/IN/${cleaned}`, {
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (res.status === 404) {
        confirmedNotFound = true;
      } else if (res.ok) {
        const zippo = (await res.json()) as {
          places?: Array<{
            'place name'?: string;
            state?: string;
          }>;
        };
        const places = Array.isArray(zippo?.places) ? zippo.places : [];
        const known = VERIFIED_FALLBACK_PIN_DIRECTORY[cleaned];
        const seen = new Set<string>();
        const suggestions: PincodeSuggestion[] = [];
        for (const place of places) {
          const name = String(place['place name'] || '').trim();
          const st = normalizeIndianStateName(place.state);
          if (!name || !st) continue;
          const key = name.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          suggestions.push({
            postOffice: name,
            locality: name,
            district: known?.district,
            state: st,
            pincode: cleaned,
          });
        }
        if (suggestions.length > 0) {
          const primary = suggestions[0];
          return {
            ok: true,
            data: {
              locality: primary.locality,
              district: primary.district,
              state: primary.state,
              pincode: cleaned,
              country: 'India',
              formattedAddress: formatDeliveryLocationDisplay({
                locality: primary.locality,
                district: primary.district,
                state: primary.state,
                pincode: cleaned,
                country: 'India',
              }),
              postOffices: suggestions.map((s) => s.postOffice),
              suggestions,
            },
          };
        }
      }
    } catch {
      // Both upstream postal APIs unreachable
    }
  }

  if (confirmedNotFound) {
    return {
      ok: false,
      errorCode: 'pin_not_found',
      errorMessage: getLocationErrorMessage('pin_not_found'),
    };
  }

  // 4. Verified exact directory ONLY when all real upstream postal APIs are unreachable
  const fallback = VERIFIED_FALLBACK_PIN_DIRECTORY[cleaned];
  if (fallback) {
    const suggestion: PincodeSuggestion = {
      postOffice: fallback.locality,
      locality: fallback.locality,
      district: fallback.district,
      state: fallback.state,
      pincode: cleaned,
    };
    return {
      ok: true,
      data: {
        locality: fallback.locality,
        district: fallback.district,
        state: fallback.state,
        pincode: cleaned,
        country: 'India',
        formattedAddress: formatDeliveryLocationDisplay({
          locality: fallback.locality,
          district: fallback.district,
          state: fallback.state,
          pincode: cleaned,
          country: 'India',
        }),
        postOffices: [fallback.locality],
        suggestions: [suggestion],
      },
    };
  }

  return {
    ok: false,
    errorCode: 'lookup_unavailable',
    errorMessage: getLocationErrorMessage('lookup_unavailable'),
  };
}

/**
 * Reverse geocodes verified high-accuracy GPS coordinates via GiftKart's server proxy
 * (with strict distance check + India Post PIN cross-verification), falling back safely
 * to direct Nominatim (zoom=18) + distance & India Post check on static hosts.
 * NEVER uses coarse IP fallback or guesses PIN codes from district/city names.
 */
type ReverseGeocodeOutcome =
  | { kind: 'verified'; location: DeliveryLocationData }
  | { kind: 'address_only'; hint: DetectedGpsAddressHint }
  | { kind: 'failed' };

async function reverseGeocodeVerifiedCoords(
  latitude: number,
  longitude: number,
  accuracyMeters: number
): Promise<ReverseGeocodeOutcome> {
  // 1. Primary: Server-side verified reverse geocode endpoint
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    const url = `/api/location/reverse?lat=${encodeURIComponent(
      String(latitude)
    )}&lon=${encodeURIComponent(String(longitude))}&accuracy=${encodeURIComponent(
      String(Math.round(accuracyMeters))
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as ApiReverseResult;
      if (res.ok && data.locality && data.state) {
        const state = normalizeIndianStateName(data.state);
        if (data.pincode && isValidIndianPincode(data.pincode) && !data.needsPincode) {
          const formattedAddress = formatDeliveryLocationDisplay({
            locality: data.locality,
            district: data.district,
            state,
            pincode: data.pincode,
            country: 'India',
          });
          return {
            kind: 'verified',
            location: {
              locality: data.locality.trim(),
              district: data.district?.trim() || undefined,
              state,
              pincode: data.pincode.trim(),
              country: 'India',
              latitude,
              longitude,
              source: 'gps',
              accuracy: Math.round(accuracyMeters),
              formattedAddress,
              updatedAt: new Date().toISOString(),
            },
          };
        }

        // Real reverse-geocoded locality & address WITHOUT a verified PIN code — NEVER guess PIN!
        if (data.needsPincode) {
          const fallbackFormatted = [data.locality, data.district, state]
            .map((p) => (p ?? '').trim())
            .filter(Boolean)
            .join(', ');
          return {
            kind: 'address_only',
            hint: {
              locality: data.locality.trim(),
              district: data.district?.trim() || undefined,
              state,
              formattedAddress: (data.formattedAddress || fallbackFormatted).trim(),
              latitude,
              longitude,
              accuracy: Math.round(accuracyMeters),
            },
          };
        }
      }
      // Only stop fallback when our own API actively rejected the coordinates
      if (
        data.code === 'REVERSE_GEOCODE_FAILED' ||
        data.code === 'LOCATION_MISMATCH' ||
        data.code === 'INVALID_COORDS' ||
        data.code === 'PIN_NOT_FOUND'
      ) {
        return { kind: 'failed' };
      }
    }
  } catch {
    // Fall through to direct Nominatim + India Post verification for static-only hosting
  }

  // 2. Fallback for static deployments: Direct Nominatim zoom=18 with strict distance & PIN check
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(latitude)
    )}&lon=${encodeURIComponent(String(longitude))}&zoom=18&addressdetails=1&accept-language=en`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    if (!res.ok) return { kind: 'failed' };
    const nom = (await res.json()) as {
      lat?: string;
      lon?: string;
      address?: {
        road?: string;
        village?: string;
        hamlet?: string;
        suburb?: string;
        neighbourhood?: string;
        town?: string;
        city_district?: string;
        city?: string;
        state_district?: string;
        county?: string;
        state?: string;
        postcode?: string;
      };
    };

    const resLat = Number(nom?.lat);
    const resLon = Number(nom?.lon);
    if (Number.isFinite(resLat) && Number.isFinite(resLon)) {
      const dist = haversineDistanceMeters(latitude, longitude, resLat, resLon);
      if (dist > MAX_REVERSE_GEOCODE_DISTANCE_METERS) {
        return { kind: 'failed' };
      }
    }

    const addr = nom?.address ?? {};
    const rawLocality = (
      addr.village ||
      addr.hamlet ||
      addr.suburb ||
      addr.neighbourhood ||
      addr.town ||
      addr.city_district ||
      addr.city ||
      ''
    ).trim();
    const rawDistrict = (addr.state_district || addr.county || addr.city || '').trim();
    const rawState = normalizeIndianStateName(addr.state);
    if (!rawState) return { kind: 'failed' };

    const formattedHint = [addr.road, rawLocality, rawDistrict, rawState]
      .map((p) => (p ?? '').trim())
      .filter((p, i, arr) => Boolean(p) && arr.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i)
      .join(', ');

    const pincode = extractValidSixDigitPin(addr.postcode);
    if (!pincode || !isValidIndianPincode(pincode)) {
      if (rawLocality) {
        return {
          kind: 'address_only',
          hint: {
            locality: rawLocality,
            district: rawDistrict || undefined,
            state: rawState,
            formattedAddress: formattedHint || `${rawLocality}, ${rawState}`,
            latitude,
            longitude,
            accuracy: Math.round(accuracyMeters),
          },
        };
      }
      return { kind: 'failed' };
    }

    // Cross-verify PIN with India Post to prevent mismatched state/region and resolve exact locality
    const pinVerified = await lookupIndianPincode(pincode);
    if (pinVerified.ok && pinVerified.data) {
      const postState = pinVerified.data.state.toLowerCase();
      const geoState = rawState.toLowerCase();
      if (postState && geoState && !postState.includes(geoState) && !geoState.includes(postState)) {
        if (rawLocality) {
          return {
            kind: 'address_only',
            hint: {
              locality: rawLocality,
              district: rawDistrict || undefined,
              state: rawState,
              formattedAddress: formattedHint || `${rawLocality}, ${rawState}`,
              latitude,
              longitude,
              accuracy: Math.round(accuracyMeters),
            },
          };
        }
        return { kind: 'failed' };
      }
      const locality = rawLocality || pinVerified.data.locality;
      const state = pinVerified.data.state || rawState;
      if (!locality) return { kind: 'failed' };
      return {
        kind: 'verified',
        location: {
          locality,
          district: pinVerified.data.district || rawDistrict || undefined,
          state,
          pincode,
          country: 'India',
          latitude,
          longitude,
          source: 'gps',
          accuracy: Math.round(accuracyMeters),
          formattedAddress: formatDeliveryLocationDisplay({
            locality,
            district: pinVerified.data.district,
            state,
            pincode,
            country: 'India',
          }),
          updatedAt: new Date().toISOString(),
        },
      };
    }

    if (rawLocality) {
      return {
        kind: 'address_only',
        hint: {
          locality: rawLocality,
          district: rawDistrict || undefined,
          state: rawState,
          formattedAddress: formattedHint || `${rawLocality}, ${rawState}`,
          latitude,
          longitude,
          accuracy: Math.round(accuracyMeters),
        },
      };
    }
  } catch {
    return { kind: 'failed' };
  }

  return { kind: 'failed' };
}

/**
 * Acquires a high-accuracy GPS reading targeting 50-200m precision.
 * Refines coarse initial fixes for up to 5.5s via watchPosition and rejects fixes > 1500m.
 */
function acquireHighAccuracyGps(): Promise<
  | { ok: true; position: GeolocationPosition }
  | { ok: false; errorCode: LocationErrorCode; accuracy?: number }
> {
  return new Promise((resolve) => {
    if (
      typeof window === 'undefined' ||
      !('geolocation' in navigator) ||
      !window.isSecureContext
    ) {
      resolve({ ok: false, errorCode: 'gps_unavailable' });
      return;
    }

    let settled = false;
    let bestPosition: GeolocationPosition | null = null;
    let watchId: number | null = null;
    let refineTimer: number | null = null;
    let hardTimeout: number | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // Ignore clearWatch errors
        }
        watchId = null;
      }
      if (refineTimer !== null) {
        window.clearTimeout(refineTimer);
        refineTimer = null;
      }
      if (hardTimeout !== null) {
        window.clearTimeout(hardTimeout);
        hardTimeout = null;
      }
    };

    const finishWithBest = () => {
      if (settled) return;
      settled = true;
      cleanup();

      if (!bestPosition) {
        resolve({ ok: false, errorCode: 'timeout' });
        return;
      }

      const acc = bestPosition.coords.accuracy;
      if (
        !Number.isFinite(acc) ||
        acc <= 0 ||
        acc > MAX_ACCEPTABLE_GPS_ACCURACY_METERS
      ) {
        resolve({
          ok: false,
          errorCode: 'accuracy_too_low',
          accuracy: Number.isFinite(acc) ? acc : undefined,
        });
        return;
      }

      resolve({ ok: true, position: bestPosition });
    };

    // Overall safety timeout (13s)
    hardTimeout = window.setTimeout(() => {
      finishWithBest();
    }, 13000);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled) return;
        const acc = pos.coords.accuracy;
        if (!bestPosition || acc < bestPosition.coords.accuracy) {
          bestPosition = pos;
        }

        // Achieved ideal 50-200m high-precision GPS lock — return immediately
        if (Number.isFinite(acc) && acc > 0 && acc <= TARGET_HIGH_GPS_ACCURACY_METERS) {
          finishWithBest();
          return;
        }

        // Otherwise allow a brief refinement window (5.5s) for GPS satellites to tighten accuracy
        if (refineTimer === null) {
          refineTimer = window.setTimeout(() => {
            finishWithBest();
          }, 5500);
        }
      },
      (err) => {
        if (settled) return;
        if (bestPosition) {
          finishWithBest();
          return;
        }
        settled = true;
        cleanup();
        if (err.code === err.PERMISSION_DENIED) {
          resolve({ ok: false, errorCode: 'permission_denied' });
        } else if (err.code === err.TIMEOUT) {
          resolve({ ok: false, errorCode: 'timeout' });
        } else {
          resolve({ ok: false, errorCode: 'gps_unavailable' });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

export function formatZoneLabel(zone: DeliveryZone): string {
  const state = normalizeIndianStateName(zone.state);
  return state ? `${zone.name.trim()}, ${state}` : zone.name.trim();
}

export function useDeliveryLocation(deliveryZones?: DeliveryZone[]) {
  const { customerAccount, isAuthReady } = useAuth();
  const { data: savedAddresses, isLoading: isSavedAddressesLoading } =
    useSavedAddresses(customerAccount?.id);

  const selectedSavedKey = customerAccount?.id
    ? `${STORAGE_SELECTED_SAVED_ADDR_PREFIX}${customerAccount.id}`
    : '';

  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState<string | null>(() => {
    if (!selectedSavedKey) return null;
    try {
      return window.localStorage.getItem(selectedSavedKey) || null;
    } catch {
      return null;
    }
  });

  const [manualLocation, setManualLocation] = useState<DeliveryLocationData | null>(() =>
    typeof window !== 'undefined'
      ? readStoredLocation(window.localStorage, STORAGE_MANUAL_LOCATION_KEY)
      : null
  );

  const [gpsLocation, setGpsLocation] = useState<DeliveryLocationData | null>(() =>
    typeof window !== 'undefined'
      ? readStoredLocation(window.sessionStorage, STORAGE_GPS_LOCATION_KEY)
      : null
  );

  const [activeOverrideSource, setActiveOverrideSource] = useState<'manual_pin' | 'gps' | ''>(() => {
    try {
      const val = window.sessionStorage.getItem(STORAGE_ACTIVE_OVERRIDE_KEY);
      return val === 'manual_pin' || val === 'gps' ? val : '';
    } catch {
      return '';
    }
  });

  const [detectingGps, setDetectingGps] = useState(false);
  const [errorCode, setErrorCode] = useState<LocationErrorCode | null>(null);
  const [lastGpsAccuracy, setLastGpsAccuracy] = useState<number | undefined>(undefined);
  const [gpsAddressHint, setGpsAddressHint] = useState<DetectedGpsAddressHint | null>(null);
  const inFlightRef = useRef(false);

  // Sync selectedSavedAddressId whenever signed-in customer changes
  useEffect(() => {
    if (!selectedSavedKey) {
      setSelectedSavedAddressId(null);
      return;
    }
    try {
      setSelectedSavedAddressId(window.localStorage.getItem(selectedSavedKey) || null);
    } catch {
      setSelectedSavedAddressId(null);
    }
  }, [selectedSavedKey]);

  // Listen to cross-component location sync events so Home, Header, and Product Page stay identical
  useEffect(() => {
    function handleSync() {
      setManualLocation(readStoredLocation(window.localStorage, STORAGE_MANUAL_LOCATION_KEY));
      setGpsLocation(readStoredLocation(window.sessionStorage, STORAGE_GPS_LOCATION_KEY));
      try {
        const override = window.sessionStorage.getItem(STORAGE_ACTIVE_OVERRIDE_KEY);
        setActiveOverrideSource(
          override === 'manual_pin' || override === 'gps' ? override : ''
        );
        if (selectedSavedKey) {
          setSelectedSavedAddressId(window.localStorage.getItem(selectedSavedKey) || null);
        }
      } catch {
        // Ignore storage read errors
      }
    }

    window.addEventListener(DELIVERY_LOCATION_SYNC_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(DELIVERY_LOCATION_SYNC_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [selectedSavedKey]);

  // Priority 1 Candidate: Existing Saved Delivery Addresses for logged-in customer
  const validSavedAddressEntries = useMemo(() => {
    if (!customerAccount) return [] as Array<{ address: SavedAddress; location: DeliveryLocationData }>;
    return savedAddresses
      .map((address) => {
        const loc = buildLocationFromSavedAddress(address);
        return loc ? { address, location: loc } : null;
      })
      .filter(
        (entry): entry is { address: SavedAddress; location: DeliveryLocationData } =>
          Boolean(entry)
      );
  }, [customerAccount, savedAddresses]);

  const preferredSavedLocation = useMemo<DeliveryLocationData | null>(() => {
    if (validSavedAddressEntries.length === 0) return null;

    // 1. Default Delivery Address (Priority 1 primary rule)
    const defaultEntry = validSavedAddressEntries.find((e) => e.address.isDefault);
    // 2. Customer's explicitly selected saved address (if chosen by user)
    const selectedEntry = selectedSavedAddressId
      ? validSavedAddressEntries.find((e) => e.address.id === selectedSavedAddressId)
      : undefined;

    if (selectedEntry) return selectedEntry.location;
    if (defaultEntry) return defaultEntry.location;
    // 3. Most recently created saved address
    return validSavedAddressEntries[0].location;
  }, [validSavedAddressEntries, selectedSavedAddressId]);

  // Strict 3-Tier Location Resolution:
  // Priority 1: Saved Address (unless user explicitly entered a manual PIN or explicitly requested GPS)
  // Priority 2: Verified High-Accuracy GPS Location
  // Priority 3: Verified Manual PIN Code
  const location = useMemo<DeliveryLocationData | null>(() => {
    if (activeOverrideSource === 'manual_pin' && manualLocation) {
      return manualLocation;
    }
    if (activeOverrideSource === 'gps' && gpsLocation) {
      return gpsLocation;
    }
    if (preferredSavedLocation) {
      return preferredSavedLocation;
    }
    if (gpsLocation) {
      return gpsLocation;
    }
    if (manualLocation) {
      return manualLocation;
    }
    return null;
  }, [activeOverrideSource, preferredSavedLocation, gpsLocation, manualLocation]);

  const status = useMemo<DeliveryLocationStatus>(() => {
    if (detectingGps) return 'detecting';
    if (errorCode === 'permission_denied') return 'denied';
    if (errorCode === 'accuracy_too_low') return 'accuracy_too_low';
    if (errorCode === 'timeout') return 'timeout';
    if (errorCode === 'reverse_geocode_failed') return 'reverse_geocode_failed';
    if (errorCode === 'gps_unavailable') return 'unavailable';
    if (location?.source === 'saved_address') return 'saved_address';
    if (location?.source === 'gps') return 'detected';
    if (location?.source === 'manual_pin') return 'manual';
    return 'idle';
  }, [detectingGps, errorCode, location]);

  const requestCurrentLocation = useCallback(async (isManualTrigger = false) => {
    if (inFlightRef.current) return false;
    if (
      typeof window === 'undefined' ||
      !('geolocation' in navigator) ||
      !window.isSecureContext
    ) {
      setErrorCode('gps_unavailable');
      return false;
    }

    inFlightRef.current = true;
    setDetectingGps(true);
    setErrorCode(null);
    setGpsAddressHint(null);
    setLastGpsAccuracy(undefined);

    try {
      window.localStorage.setItem(STORAGE_GPS_AUTO_PROMPTED_KEY, '1');
    } catch {
      // Ignore storage errors
    }

    const gpsResult = await acquireHighAccuracyGps();
    if (!gpsResult.ok) {
      inFlightRef.current = false;
      setDetectingGps(false);
      setErrorCode(gpsResult.errorCode);
      setLastGpsAccuracy(gpsResult.accuracy);
      return false;
    }

    const { latitude, longitude, accuracy } = gpsResult.position.coords;
    setLastGpsAccuracy(Math.round(accuracy));

    const outcome = await reverseGeocodeVerifiedCoords(latitude, longitude, accuracy);
    inFlightRef.current = false;
    setDetectingGps(false);

    if (outcome.kind === 'address_only') {
      // Show detected real locality & address without guessing any PIN code
      setGpsAddressHint(outcome.hint);
      setErrorCode('gps_needs_pincode');
      return false;
    }

    if (outcome.kind !== 'verified') {
      setErrorCode('reverse_geocode_failed');
      return false;
    }

    setErrorCode(null);
    setGpsAddressHint(null);
    setGpsLocation(outcome.location);
    writeStoredLocation(window.sessionStorage, STORAGE_GPS_LOCATION_KEY, outcome.location);
    if (isManualTrigger) {
      setActiveOverrideSource('gps');
      try {
        window.sessionStorage.setItem(STORAGE_ACTIVE_OVERRIDE_KEY, 'gps');
      } catch {
        // Ignore storage errors
      }
    }
    broadcastLocationSync();
    return true;
  }, []);

  // Priority 2 Auto-Trigger Rule:
  // - NEVER auto-requests GPS when customer has a Saved Address (Priority 1 wins!)
  // - NEVER re-prompts on every website open (checks persistent STORAGE_GPS_AUTO_PROMPTED_KEY)
  // - NEVER overwrites an existing manual PIN or already-detected GPS location
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('geolocation' in navigator) ||
      !window.isSecureContext
    ) {
      return;
    }
    if (!isAuthReady) return;
    if (customerAccount && isSavedAddressesLoading) return;
    if (preferredSavedLocation || gpsLocation || manualLocation) return;

    let alreadyPrompted = false;
    try {
      alreadyPrompted =
        window.localStorage.getItem(STORAGE_GPS_AUTO_PROMPTED_KEY) === '1';
    } catch {
      // Ignore storage errors
    }

    let cancelled = false;

    const autoCheckIfAllowed = async () => {
      try {
        if ('permissions' in navigator && navigator.permissions?.query) {
          const perm = await navigator.permissions.query({
            name: 'geolocation' as PermissionName,
          });
          if (cancelled) return;
          if (perm.state === 'denied') {
            setErrorCode('permission_denied');
            return;
          }
          // If permission is already granted and no Saved/Manual location exists, silently fetch accurate GPS
          if (perm.state === 'granted') {
            void requestCurrentLocation(false);
            return;
          }
        }
      } catch {
        // Safari/iOS may not support permissions.query — proceed carefully
      }

      // Ask at most once if user has no saved address and hasn't been prompted before
      if (!cancelled && !alreadyPrompted) {
        void requestCurrentLocation(false);
      }
    };

    void autoCheckIfAllowed();
    return () => {
      cancelled = true;
    };
  }, [
    isAuthReady,
    customerAccount,
    isSavedAddressesLoading,
    preferredSavedLocation,
    gpsLocation,
    manualLocation,
    requestCurrentLocation,
  ]);

  const selectSavedAddress = useCallback(
    (address: SavedAddress) => {
      const built = buildLocationFromSavedAddress(address);
      if (!built) return false;
      setErrorCode(null);
      setGpsAddressHint(null);
      setSelectedSavedAddressId(address.id);
      setActiveOverrideSource('');
      try {
        if (selectedSavedKey) {
          window.localStorage.setItem(selectedSavedKey, address.id);
        }
        window.sessionStorage.removeItem(STORAGE_ACTIVE_OVERRIDE_KEY);
      } catch {
        // Ignore storage errors
      }
      broadcastLocationSync();
      return true;
    },
    [selectedSavedKey]
  );

  const confirmManualPincode = useCallback((info: PincodeLookupInfo) => {
    if (!isValidIndianPincode(info.pincode)) return false;
    const state = normalizeIndianStateName(info.state);
    const data: DeliveryLocationData = {
      locality: info.locality.trim(),
      district: info.district?.trim() || undefined,
      state,
      pincode: info.pincode.trim(),
      country: 'India',
      source: 'manual_pin',
      formattedAddress: formatDeliveryLocationDisplay({
        locality: info.locality,
        district: info.district,
        state,
        pincode: info.pincode,
        country: 'India',
      }),
      updatedAt: new Date().toISOString(),
    };
    setErrorCode(null);
    setGpsAddressHint(null);
    setManualLocation(data);
    setActiveOverrideSource('manual_pin');
    writeStoredLocation(window.localStorage, STORAGE_MANUAL_LOCATION_KEY, data);
    try {
      window.sessionStorage.setItem(STORAGE_ACTIVE_OVERRIDE_KEY, 'manual_pin');
    } catch {
      // Ignore storage errors
    }
    broadcastLocationSync();
    return true;
  }, []);

  /**
   * Backward-compatible manual selector that validates and resolves 6-digit Indian PIN codes
   * into full "Locality, State PIN Code, India" format.
   */
  const selectManualLocation = useCallback(
    async (label: string, explicitPincode?: string) => {
      const pin =
        extractValidSixDigitPin(explicitPincode) ?? extractValidSixDigitPin(label);
      if (!pin || !isValidIndianPincode(pin)) {
        setErrorCode('invalid_pin');
        return {
          ok: false,
          errorCode: 'invalid_pin' as LocationErrorCode,
          errorMessage: getLocationErrorMessage('invalid_pin'),
        };
      }

      const lookup = await lookupIndianPincode(pin);
      if (!lookup.ok || !lookup.data) {
        setErrorCode(lookup.errorCode ?? 'pin_not_found');
        return lookup;
      }

      confirmManualPincode(lookup.data);
      return lookup;
    },
    [confirmManualPincode]
  );

  const clearError = useCallback(() => {
    setErrorCode(null);
  }, []);

  const locationLabel = location?.formattedAddress ?? null;
  const locationPincode = location?.pincode ?? null;
  const errorMessage = useMemo(
    () => getLocationErrorMessage(errorCode, lastGpsAccuracy),
    [errorCode, lastGpsAccuracy]
  );

  const serviceability = useMemo(
    () => evaluatePincodeServiceability(locationPincode, deliveryZones),
    [locationPincode, deliveryZones]
  );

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
    if (!location || !deliveryZones?.length) return null;
    if (serviceability.isExpressLocal) {
      return deliveryZones.find((zone) => zone.isActive) ?? null;
    }
    const normalized = location.formattedAddress.toLowerCase();
    return (
      deliveryZones.find((zone) => {
        if (!zone.isActive) return false;
        const zoneName = zone.name.trim().toLowerCase();
        return Boolean(zoneName && normalized.includes(zoneName));
      }) ?? null
    );
  }, [deliveryZones, location, serviceability.isExpressLocal]);

  return {
    location,
    locationLabel,
    locationPincode,
    status,
    errorCode,
    errorMessage,
    gpsAddressHint,
    lastGpsAccuracy,
    serviceability,
    matchedZone,
    activeZoneOptions,
    savedAddressEntries: validSavedAddressEntries,
    requestCurrentLocation,
    lookupManualPincode: lookupIndianPincode,
    confirmManualPincode,
    selectSavedAddress,
    selectManualLocation,
    clearError,
  };
}
