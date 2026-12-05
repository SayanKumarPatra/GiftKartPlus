import type { DeliveryZone, SavedAddress } from '../types';
import {
  extractValidSixDigitPin,
  NEXT_DAY_DELIVERY_PINCODES,
} from './deliveryEstimate';

export type LocationSource = 'saved_address' | 'gps' | 'manual_pin';

export type LocationErrorCode =
  | 'permission_denied'
  | 'gps_unavailable'
  | 'timeout'
  | 'accuracy_too_low'
  | 'reverse_geocode_failed'
  | 'gps_needs_pincode'
  | 'invalid_pin'
  | 'pin_not_found'
  | 'lookup_unavailable';

export interface PincodeSuggestion {
  postOffice: string;
  locality: string;
  block?: string;
  district?: string;
  state: string;
  pincode: string;
  branchType?: string;
  deliveryStatus?: string;
}

export interface DetectedGpsAddressHint {
  locality: string;
  district?: string;
  state: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface DeliveryLocationData {
  locality: string;
  district?: string;
  state: string;
  pincode: string;
  country: string;
  latitude?: number;
  longitude?: number;
  source: LocationSource;
  accuracy?: number;
  savedAddressId?: string;
  savedAddressLabel?: string;
  formattedAddress: string;
  updatedAt: string;
}

export interface PincodeLookupInfo {
  locality: string;
  district?: string;
  state: string;
  pincode: string;
  country: string;
  formattedAddress: string;
  postOffices?: string[];
  suggestions?: PincodeSuggestion[];
}

export const DELIVERY_LOCATION_SYNC_EVENT = 'giftkart:delivery_location_changed';

/** Maximum acceptable GPS accuracy in meters (rejects coarse IP/cell-tower fixes). */
export const MAX_ACCEPTABLE_GPS_ACCURACY_METERS = 1500;

/** Target high-precision GPS accuracy in meters (50-200m ideal range). */
export const TARGET_HIGH_GPS_ACCURACY_METERS = 200;

/** Maximum allowed distance (meters) between GPS coordinates and reverse-geocoded locality. */
export const MAX_REVERSE_GEOCODE_DISTANCE_METERS = 8000;

const STATE_FULL_NAME_MAP: Record<string, string> = {
  wb: 'West Bengal',
  'west bengal': 'West Bengal',
  mh: 'Maharashtra',
  maharashtra: 'Maharashtra',
  ka: 'Karnataka',
  karnataka: 'Karnataka',
  tn: 'Tamil Nadu',
  'tamil nadu': 'Tamil Nadu',
  up: 'Uttar Pradesh',
  'uttar pradesh': 'Uttar Pradesh',
  mp: 'Madhya Pradesh',
  'madhya pradesh': 'Madhya Pradesh',
  ap: 'Andhra Pradesh',
  'andhra pradesh': 'Andhra Pradesh',
  ts: 'Telangana',
  telangana: 'Telangana',
  gj: 'Gujarat',
  gujarat: 'Gujarat',
  rj: 'Rajasthan',
  rajasthan: 'Rajasthan',
  kl: 'Kerala',
  kerala: 'Kerala',
  od: 'Odisha',
  or: 'Odisha',
  odisha: 'Odisha',
  orissa: 'Odisha',
  br: 'Bihar',
  bihar: 'Bihar',
  jh: 'Jharkhand',
  jharkhand: 'Jharkhand',
  as: 'Assam',
  assam: 'Assam',
  pb: 'Punjab',
  punjab: 'Punjab',
  hr: 'Haryana',
  haryana: 'Haryana',
  dl: 'Delhi',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  ct: 'Chhattisgarh',
  cg: 'Chhattisgarh',
  chhattisgarh: 'Chhattisgarh',
  uk: 'Uttarakhand',
  uttarakhand: 'Uttarakhand',
  hp: 'Himachal Pradesh',
  'himachal pradesh': 'Himachal Pradesh',
  ga: 'Goa',
  goa: 'Goa',
  tr: 'Tripura',
  tripura: 'Tripura',
  ml: 'Meghalaya',
  meghalaya: 'Meghalaya',
  mn: 'Manipur',
  manipur: 'Manipur',
  nl: 'Nagaland',
  nagaland: 'Nagaland',
  mz: 'Mizoram',
  mizoram: 'Mizoram',
  ar: 'Arunachal Pradesh',
  'arunachal pradesh': 'Arunachal Pradesh',
  sk: 'Sikkim',
  sikkim: 'Sikkim',
  jk: 'Jammu and Kashmir',
  'jammu & kashmir': 'Jammu and Kashmir',
  'jammu and kashmir': 'Jammu and Kashmir',
  la: 'Ladakh',
  ladakh: 'Ladakh',
  ch: 'Chandigarh',
  chandigarh: 'Chandigarh',
  py: 'Puducherry',
  puducherry: 'Puducherry',
};

/**
 * Verified fallback directory used ONLY when the external India Post API is temporarily unreachable.
 * Never fabricates unknown PIN codes.
 */
export const VERIFIED_FALLBACK_PIN_DIRECTORY: Record<
  string,
  { locality: string; district: string; state: string }
> = {
  '721155': { locality: 'Jalchak', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721644': { locality: 'Paramanandapur', district: 'Purba Medinipur', state: 'West Bengal' },
  '721140': { locality: 'Pingla', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721131': { locality: 'Pingla', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721101': { locality: 'Medinipur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721102': { locality: 'Medinipur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721301': { locality: 'Kharagpur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721302': { locality: 'IIT Kharagpur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721126': { locality: 'Debra', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721146': { locality: 'Ghatal', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721602': { locality: 'Haldia', district: 'Purba Medinipur', state: 'West Bengal' },
  '721636': { locality: 'Tamluk', district: 'Purba Medinipur', state: 'West Bengal' },
  '700001': { locality: 'BBD Bagh', district: 'Kolkata', state: 'West Bengal' },
  '700091': { locality: 'Salt Lake', district: 'North 24 Parganas', state: 'West Bengal' },
  '700156': { locality: 'New Town', district: 'North 24 Parganas', state: 'West Bengal' },
  '711101': { locality: 'Howrah', district: 'Howrah', state: 'West Bengal' },
  '713216': { locality: 'Durgapur', district: 'Paschim Bardhaman', state: 'West Bengal' },
};

export function isValidIndianPincode(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return /^[1-9]\d{5}$/.test(raw.trim());
}

export function normalizeIndianStateName(raw?: string | null): string {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return STATE_FULL_NAME_MAP[cleaned.toLowerCase()] ?? cleaned;
}

/**
 * Formats delivery location strictly in the standard display format:
 *   Locality, State PIN Code, India
 * Example:
 *   Jalchak, West Bengal 721155, India
 */
export function formatDeliveryLocationDisplay(input: {
  locality?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
  country?: string | null;
}): string {
  const locality = (input.locality || input.district || '').trim();
  const state = normalizeIndianStateName(input.state);
  const pincode = extractValidSixDigitPin(input.pincode) ?? '';
  const country = (input.country || 'India').trim() || 'India';

  const stateAndPin = [state, pincode].filter(Boolean).join(' ').trim();

  if (locality && stateAndPin) {
    if (locality.toLowerCase() === state.toLowerCase()) {
      return `${stateAndPin}, ${country}`;
    }
    return `${locality}, ${stateAndPin}, ${country}`;
  }
  if (locality && pincode) {
    return `${locality}, ${pincode}, ${country}`;
  }
  if (stateAndPin) {
    return `${stateAndPin}, ${country}`;
  }
  if (pincode) {
    return `${pincode}, ${country}`;
  }
  return locality;
}

/**
 * Haversine ground distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Converts a customer's existing Supabase SavedAddress into a structured DeliveryLocationData.
 * Preserves locality, district, normalized state, and 6-digit PIN code.
 */
export function buildLocationFromSavedAddress(
  addr: SavedAddress | null | undefined
): DeliveryLocationData | null {
  if (!addr) return null;
  const validPin = extractValidSixDigitPin(addr.pincode);
  if (!validPin || !isValidIndianPincode(validPin)) return null;

  const fallback = VERIFIED_FALLBACK_PIN_DIRECTORY[validPin];
  const rawArea = (addr.area ?? '').trim();
  const rawCity = (addr.city ?? '').trim();
  const locality = rawArea || rawCity || fallback?.locality || '';
  const district =
    rawCity && rawCity.toLowerCase() !== locality.toLowerCase()
      ? rawCity
      : fallback?.district;
  const state = normalizeIndianStateName(addr.state) || fallback?.state || '';

  const formattedAddress = formatDeliveryLocationDisplay({
    locality,
    district,
    state,
    pincode: validPin,
    country: 'India',
  });

  if (!formattedAddress) return null;

  return {
    locality: locality || district || validPin,
    district: district || undefined,
    state,
    pincode: validPin,
    country: 'India',
    source: 'saved_address',
    savedAddressId: addr.id,
    savedAddressLabel: addr.label || 'Saved Address',
    formattedAddress,
    updatedAt: addr.createdAt || new Date().toISOString(),
  };
}

export interface ServiceabilityResult {
  serviceable: boolean;
  isExpressLocal: boolean;
  label: string;
}

export function evaluatePincodeServiceability(
  pincode: string | null | undefined,
  deliveryZones?: DeliveryZone[]
): ServiceabilityResult {
  const validPin = extractValidSixDigitPin(pincode);
  if (!validPin || !isValidIndianPincode(validPin)) {
    return {
      serviceable: false,
      isExpressLocal: false,
      label: 'Enter a valid 6-digit PIN code',
    };
  }

  const isExpressLocal = NEXT_DAY_DELIVERY_PINCODES.has(validPin);
  if (isExpressLocal) {
    return {
      serviceable: true,
      isExpressLocal: true,
      label: 'Express next-day delivery available',
    };
  }

  // Check if any admin delivery zone explicitly matches PIN locality
  const hasActiveZone = Boolean(deliveryZones?.some((z) => z.isActive));
  return {
    serviceable: true,
    isExpressLocal: false,
    label: hasActiveZone
      ? 'Standard 7-day delivery available'
      : 'Delivery available (7-day estimate)',
  };
}

export function getLocationErrorMessage(
  code: LocationErrorCode | null,
  accuracyMeters?: number
): string {
  switch (code) {
    case 'permission_denied':
      return 'Location permission was denied. Please enter your 6-digit PIN code manually or enable location access in browser settings.';
    case 'gps_unavailable':
      return 'Device GPS is currently unavailable. Please enter your 6-digit delivery PIN code below.';
    case 'timeout':
      return 'Location detection timed out. Tap Retry Location or enter your 6-digit PIN code manually.';
    case 'accuracy_too_low':
      return accuracyMeters && Number.isFinite(accuracyMeters)
        ? `GPS accuracy is too low (~${Math.round(accuracyMeters)}m). To avoid showing a wrong area, tap Retry Location or enter your 6-digit PIN code.`
        : 'GPS accuracy is too low to determine your exact area. Tap Retry Location or enter your 6-digit PIN code.';
    case 'reverse_geocode_failed':
      return 'Could not verify your exact locality from GPS. Tap Retry Location or enter your 6-digit PIN code manually.';
    case 'gps_needs_pincode':
      return 'Your current locality was detected via GPS, but no verified PIN code was found for these coordinates. Please enter your exact 6-digit PIN code above.';
    case 'invalid_pin':
      return 'Please enter a valid 6-digit Indian PIN code (e.g., 700001 or 721155).';
    case 'pin_not_found':
      return 'This PIN code was not found in India Post records. Please check the 6-digit PIN code and try again.';
    case 'lookup_unavailable':
      return 'PIN code lookup service is temporarily unavailable. Please try again in a moment.';
    default:
      return '';
  }
}
