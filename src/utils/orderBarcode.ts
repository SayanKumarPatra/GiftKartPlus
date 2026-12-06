/**
 * Safe Order Reference utilities for GiftKart Barcodes & Delivery Scanner.
 *
 * Security Principle:
 * - Barcodes encode ONLY the sanitized Order Reference (e.g. "GK-2026-0066").
 * - No customer name, phone, address, email, or payment data is ever embedded.
 * - Looking up an order via /Delivery still strictly requires an authorized
 *   Delivery Partner PIN verified on the server/Supabase.
 */

const VALID_GIFTKART_ORDER_REF_REGEX = /^GK-[A-Z0-9]{2,}(?:-[A-Z0-9]+)*$/;

/**
 * Returns a clean, Code 128-safe Order Reference string (uppercase, no PII).
 */
export function sanitizeOrderBarcodeValue(orderNumber: string | null | undefined): string {
  const cleaned = String(orderNumber || '')
    .trim()
    .replace(/^#/, '')
    .replace(/[^A-Za-z0-9-]/g, '')
    .toUpperCase()
    .slice(0, 32);
  return cleaned;
}

export type BarcodeScanParseResult =
  | { ok: true; orderNumber: string }
  | { ok: false; error: string };

/**
 * Extracts and validates a GiftKart Order Reference from raw Barcode / QR scan text.
 * Rejects unrelated barcodes (e.g. grocery EAN/UPC, random URLs, malformed text).
 */
export function extractOrderReferenceFromScan(
  rawScanned: string,
  lang: 'en' | 'bn' = 'en'
): BarcodeScanParseResult {
  const isBn = lang === 'bn';
  const raw = String(rawScanned || '').trim();
  if (!raw) {
    return {
      ok: false,
      error: isBn
        ? 'বারকোড সঠিকভাবে পড়া যায়নি। অনুগ্রহ করে আবার স্ক্যান করুন।'
        : 'Could not read the barcode clearly. Please scan again.',
    };
  }

  let candidate = raw;

  // Support optional GiftKart order URL QR codes (e.g. https://.../order/GK-2026-0066)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      const match = parsed.pathname.match(/\/order\/([^/?#]+)/i);
      if (match?.[1]) {
        candidate = decodeURIComponent(match[1]);
      } else {
        return {
          ok: false,
          error: isBn
            ? 'অবৈধ কিউআর কোড! এটি সঠিক GiftKart অর্ডার বারকোড নয়। অনুগ্রহ করে সঠিক অর্ডার বারকোড স্ক্যান করুন।'
            : 'Invalid QR code. This is not a valid GiftKart Order barcode.',
        };
      }
    } catch {
      return {
        ok: false,
        error: isBn
          ? 'অবৈধ বারকোড বা কিউআর কোড। অনুগ্রহ করে সঠিক GiftKart অর্ডার বারকোড স্ক্যান করুন।'
          : 'Invalid barcode or QR code. Please scan a valid GiftKart Order barcode.',
      };
    }
  } else if (/^GIFTKART:/i.test(raw)) {
    candidate = raw.replace(/^GIFTKART:/i, '').trim();
  }

  const normalized = candidate
    .trim()
    .replace(/^#/, '')
    .toUpperCase();

  if (
    normalized.length < 6 ||
    normalized.length > 28 ||
    !VALID_GIFTKART_ORDER_REF_REGEX.test(normalized)
  ) {
    return {
      ok: false,
      error: isBn
        ? 'অবৈধ বারকোড স্ক্যান করা হয়েছে! এটি সঠিক GiftKart অর্ডার আইডি নয়। অনুগ্রহ করে সঠিক বারকোড স্ক্যান করুন অথবা অর্ডার আইডি লিখুন।'
        : 'Invalid barcode scanned. This is not a valid GiftKart Order ID. Please scan the order barcode or enter the Order ID manually.',
    };
  }

  return {
    ok: true,
    orderNumber: normalized,
  };
}
