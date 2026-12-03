export const NEXT_DAY_DELIVERY_PINCODES = new Set(['721155', '721644', '721140']);
export const NEXT_DAY_DELIVERY_DAYS = 1;
export const STANDARD_DELIVERY_DAYS = 7;

/**
 * Extracts a strict 6-digit numeric Indian PIN code from a string
 * (e.g., "721155" or "Jalchak, WB - 721155").
 * Returns null if no exact 6-digit PIN code is present.
 */
export function extractValidSixDigitPin(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^\d{6}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/\b(\d{6})\b/);
  return match ? match[1] : null;
}

export interface PinDeliveryEstimate {
  pincode: string;
  days: number;
  isNextDay: boolean;
  estimatedDate: Date;
  formattedDate: string;
}

/**
 * Computes an Estimated Delivery Date strictly from a valid 6-digit PIN code
 * using the user's current local calendar date and local time zone.
 *
 * Rules:
 * - 721155, 721644, 721140 -> Next day (+1 local calendar day)
 * - Any other valid 6-digit PIN -> 7 days (+7 local calendar days)
 * - Missing or non-6-digit PIN -> null (never guesses a delivery date)
 */
export function calculateEstimatedDeliveryByPin(
  rawPinOrAddress: string | null | undefined,
  locale: string = 'en-IN',
  now: Date = new Date()
): PinDeliveryEstimate | null {
  const pincode = extractValidSixDigitPin(rawPinOrAddress);
  if (!pincode) return null;

  const isNextDay = NEXT_DAY_DELIVERY_PINCODES.has(pincode);
  const days = isNextDay ? NEXT_DAY_DELIVERY_DAYS : STANDARD_DELIVERY_DAYS;

  // Construct using local year, month, and day so timezone/DST shifts never skew calendar days
  const estimatedDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + days
  );

  const formattedDate = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(estimatedDate);

  return {
    pincode,
    days,
    isNextDay,
    estimatedDate,
    formattedDate,
  };
}
