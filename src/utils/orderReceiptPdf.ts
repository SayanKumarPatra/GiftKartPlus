import type { jsPDF as JsPdfDocument } from 'jspdf';
import type { DemoOrder, OrderReceiptRecord, StoreSettings } from '../types';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
} from './orderLifecycle';
import { normalizeOfficialContactFields } from './storefrontHelpers';
import { calculateOrderPricing } from './pricing';

/**
 * Official GiftKart Master Receipt Constants (strictly matching Reference Template)
 */
export const RECEIPT_LOGO_URL =
  '/assets/aistudio/GiftKart_Gift_Cart_Logo_604a8052.png';
export const GOOGLE_REVIEW_URL =
  'https://g.page/r/CcQff11HnPMHEAE/review';
export const OFFICIAL_RECEIPT_WEBSITE = 'giftkarts.vercel.app';
export const OFFICIAL_RECEIPT_ADDRESS = 'Jalchak, West Bengal, India';
export const OFFICIAL_RECEIPT_PHONE = '+91 9239505791';
export const OFFICIAL_RECEIPT_EMAIL = 'hello.giftkart@gmail.com';

// Exact SVG paths from the Reference HTML template
const ICON_SVGS = {
  pin: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  phone:
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
  mail: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  user: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  cart: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h3l2.5 12h11L20 7H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/></svg>',
  headset:
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="14" width="4" height="6" rx="1.5"/><rect x="17.5" y="14" width="4" height="6" rx="1.5"/><path d="M19.5 20c0 1.5-2 2-5 2"/></svg>',
  globe:
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
} as const;

type ReceiptIconKey = keyof typeof ICON_SVGS;

let cachedQrDataUrl: string | null = null;
let cachedIconPngs: Partial<Record<ReceiptIconKey, string>> = {};
let cachedGoogleWordmarkPng: { dataUrl: string; aspect: number } | null = null;

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeImageSrc(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

/**
 * Generates a real, ISO/IEC 18004 scannable QR code PNG data URL for GiftKart's
 * Google Review URL using the `qrcode` library (never an AI image).
 */
export async function generateGoogleReviewQrDataUrl(): Promise<string> {
  if (cachedQrDataUrl) return cachedQrDataUrl;
  const qrModule = (await import('qrcode')) as typeof import('qrcode') & {
    default?: typeof import('qrcode');
  };
  const toDataURL = qrModule.toDataURL ?? qrModule.default?.toDataURL;
  if (typeof toDataURL !== 'function') {
    throw new Error('QR code generator is unavailable');
  }
  const dataUrl = await toDataURL(GOOGLE_REVIEW_URL, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 512,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
  cachedQrDataUrl = dataUrl;
  return dataUrl;
}

/**
 * Returns true ONLY when the order's Delivery Status is Delivered / Delivery Completed.
 * Used as the strict customer eligibility gate across storefront & receipt views.
 */
export function isOrderReceiptAvailable(order?: DemoOrder | null): boolean {
  if (!order) return false;
  return normalizeOrderStatus(order.fulfillmentStatus) === 'Delivered';
}

/**
 * Separate Admin-only permission gate: allows an authenticated Admin to preview,
 * download, and print any order's invoice regardless of current order status.
 * Customers must NEVER pass isAuthenticatedAdmin=true.
 */
export function canAdminAccessOrderInvoice(
  order?: DemoOrder | null,
  isAuthenticatedAdmin = false
): boolean {
  return Boolean(order && isAuthenticatedAdmin);
}

/**
 * Deterministic, unique Receipt Number shared between Customer & Admin Panel.
 */
export function buildOrderReceiptNumber(orderNumber: string): string {
  const clean = String(orderNumber || '').trim().toUpperCase();
  return `RCP-${clean || 'ORDER'}`;
}

/**
 * Extracts real delivery date/timestamp from shipping details or status history.
 */
export function resolveOrderDeliveredAt(order: DemoOrder): string | undefined {
  if (order.receipt?.deliveredAt) {
    return order.receipt.deliveredAt;
  }
  if (order.shippingDetails?.deliveredAt) {
    return order.shippingDetails.deliveredAt;
  }
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (normalizeOrderStatus(history[i].status) === 'Delivered') {
      return history[i].timestamp;
    }
  }
  if (normalizeOrderStatus(order.fulfillmentStatus) === 'Delivered') {
    return order.updatedAt || order.createdAt;
  }
  return undefined;
}

/**
 * Computes the actual paid / collected amount from real order & payment records.
 * Never fabricates Paid status or fake payment totals.
 */
export function resolveOrderPaidAmountInr(order: DemoOrder): number {
  const canonicalPayment = normalizePaymentStatus(order);
  const explicitCollected = order.paymentDetails?.collectedAmountInr;
  if (typeof explicitCollected === 'number' && !Number.isNaN(explicitCollected)) {
    if (canonicalPayment === 'Unpaid') {
      return 0;
    }
    return Math.max(0, explicitCollected);
  }
  if (canonicalPayment === 'Paid' || canonicalPayment === 'Payment Collected') {
    return Math.max(0, Number(order.grandTotalInr) || 0);
  }
  return 0;
}

/**
 * Single source of truth for Receipt Record metadata used by Customer & Admin Panel.
 */
export function resolveOrderReceipt(order: DemoOrder): OrderReceiptRecord {
  const paymentStatus = normalizePaymentStatus(order);
  const paidAmountInr = resolveOrderPaidAmountInr(order);
  const deliveredAt = resolveOrderDeliveredAt(order);
  const existing = order.receipt;

  return {
    receiptNumber:
      existing?.receiptNumber || buildOrderReceiptNumber(order.orderNumber),
    orderId: order.id,
    orderNumber: order.orderNumber,
    issuedAt:
      existing?.issuedAt || deliveredAt || order.updatedAt || order.createdAt,
    deliveredAt,
    deliveryStatus: 'Delivered',
    paymentMethod: order.paymentMethod || 'Cash on Delivery (COD)',
    paymentStatus,
    grandTotalInr: Math.max(0, Number(order.grandTotalInr) || 0),
    paidAmountInr,
  };
}

/**
 * Formats timestamps cleanly to match reference layout: "05 Dec 2026, 05:49 PM".
 */
export function formatReceiptDateTime(raw?: string): string {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;

  const datePart = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

  const timePart = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());

  return `${datePart}, ${timePart}`;
}

/**
 * Builds clean, deduplicated full delivery address string with PIN code.
 */
export function buildCleanDeliveryAddress(order: DemoOrder): string {
  const parts = [
    order.customer.addressLine1,
    order.customer.addressLine2,
    order.customer.city,
    order.customer.state,
  ]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);

  const uniqueParts = parts.filter(
    (part, index) =>
      index === 0 ||
      !parts
        .slice(0, index)
        .some((prev) => prev.toLowerCase() === part.toLowerCase())
  );

  const base = uniqueParts.join(', ');
  const pin = (order.customer.pincode || '').trim();
  if (base && pin) return `${base} - ${pin}`;
  return base || pin;
}

function formatInrNumber(amount: number): string {
  return Math.round(Math.max(0, Number(amount) || 0)).toLocaleString('en-IN');
}

function resolveReceiptStoreInfo(storeSettings?: StoreSettings | null) {
  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: storeSettings?.supportEmail,
    supportPhone: storeSettings?.supportPhone,
    contactVersion: storeSettings?.contactVersion,
    socialLinks: storeSettings?.socialLinks,
  });

  return {
    address: OFFICIAL_RECEIPT_ADDRESS,
    phone: resolvedContact.supportPhone || OFFICIAL_RECEIPT_PHONE,
    email: resolvedContact.supportEmail || OFFICIAL_RECEIPT_EMAIL,
    website: OFFICIAL_RECEIPT_WEBSITE,
    logoUrl: RECEIPT_LOGO_URL,
  };
}

interface LoadedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  format: 'PNG' | 'JPEG';
}

async function loadImagePreservingAspect(
  src: string,
  options?: { maxDim?: number; format?: 'png' | 'jpeg'; fillWhite?: boolean }
): Promise<LoadedImageResult | null> {
  if (!isSafeImageSrc(src)) return null;
  const maxDim = options?.maxDim ?? 420;
  const format = options?.format ?? 'png';
  const fillWhite = options?.fillWhite ?? format === 'jpeg';

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 5000);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        if (fillWhite) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        resolve({
          dataUrl:
            format === 'png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', 0.92),
          width: targetW,
          height: targetH,
          format: format === 'png' ? 'PNG' : 'JPEG',
        });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };

    img.src = src;
  });
}

async function svgStringToPngDataUrl(
  svgMarkup: string,
  size = 128
): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        svgMarkup
      )}`;
      const img = new Image();
      const timeout = window.setTimeout(() => resolve(null), 3000);
      img.onload = () => {
        window.clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      img.src = encoded;
    } catch {
      resolve(null);
    }
  });
}

async function loadAllReceiptIcons(): Promise<
  Partial<Record<ReceiptIconKey, string>>
> {
  const keys = Object.keys(ICON_SVGS) as ReceiptIconKey[];
  const missing = keys.filter((k) => !cachedIconPngs[k]);
  if (missing.length > 0) {
    const rendered = await Promise.all(
      missing.map(async (key) => ({
        key,
        url: await svgStringToPngDataUrl(ICON_SVGS[key], 128),
      }))
    );
    for (const item of rendered) {
      if (item.url) {
        cachedIconPngs[item.key] = item.url;
      }
    }
  }
  return cachedIconPngs;
}

/**
 * Renders a crisp high-DPI multicolor "Google" wordmark PNG matching Google brand palette.
 */
function renderGoogleWordmarkPng(): { dataUrl: string; aspect: number } | null {
  if (cachedGoogleWordmarkPng) return cachedGoogleWordmarkPng;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const fontPx = 112;
    const fontSpec = `500 ${fontPx}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    ctx.font = fontSpec;
    const letters: Array<[string, string]> = [
      ['G', '#4285F4'],
      ['o', '#EA4335'],
      ['o', '#FBBC04'],
      ['g', '#4285F4'],
      ['l', '#34A853'],
      ['e', '#EA4335'],
    ];
    const tracking = -2.5;
    let totalWidth = 12;
    for (let i = 0; i < letters.length; i += 1) {
      totalWidth += ctx.measureText(letters[i][0]).width;
      if (i < letters.length - 1) totalWidth += tracking;
    }
    const width = Math.ceil(totalWidth + 12);
    const height = Math.ceil(fontPx * 1.28);

    canvas.width = width;
    canvas.height = height;
    const drawCtx = canvas.getContext('2d');
    if (!drawCtx) return null;

    drawCtx.clearRect(0, 0, width, height);
    drawCtx.font = fontSpec;
    drawCtx.textBaseline = 'alphabetic';

    let x = 10;
    const baseline = Math.round(fontPx * 0.96);
    for (let i = 0; i < letters.length; i += 1) {
      const [ch, color] = letters[i];
      drawCtx.fillStyle = color;
      drawCtx.fillText(ch, x, baseline);
      x += drawCtx.measureText(ch).width + tracking;
    }

    cachedGoogleWordmarkPng = {
      dataUrl: canvas.toDataURL('image/png'),
      aspect: width / height,
    };
    return cachedGoogleWordmarkPng;
  } catch {
    return null;
  }
}

/**
 * Draws a razor-sharp vector Indian Rupee symbol (₹) scaled cleanly to the font size.
 * Returns the width consumed in mm so numbers align accurately right after it.
 */
function drawVectorRupeeSymbol(
  doc: JsPdfDocument,
  x: number,
  baselineY: number,
  fontSizePt: number,
  bold: boolean,
  color: [number, number, number] = [17, 17, 17]
): number {
  const h = fontSizePt * 0.258;
  const w = h * 0.62;
  const top = baselineY - h;
  const lw = h * (bold ? 0.135 : 0.105);

  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(lw);
  doc.setLineCap('round');
  doc.setLineJoin('round');

  // Two horizontal bars
  doc.line(x, top + lw * 0.3, x + w, top + lw * 0.3);
  doc.line(x, top + h * 0.31, x + w, top + h * 0.31);

  // Curved shoulder using small smooth polyline segments
  const pts: Array<[number, number]> = [
    [x + w * 0.26, top + lw * 0.3],
    [x + w * 0.56, top + h * 0.08],
    [x + w * 0.69, top + h * 0.23],
    [x + w * 0.68, top + h * 0.39],
    [x + w * 0.52, top + h * 0.53],
    [x + w * 0.12, top + h * 0.57],
  ];
  for (let i = 0; i < pts.length - 1; i += 1) {
    doc.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }

  // Diagonal leg down to baseline
  doc.line(x + w * 0.14, top + h * 0.57, x + w * 0.78, baselineY);

  return w + fontSizePt * 0.04;
}

/**
 * Draws a formatted Indian Rupee value (e.g. "₹349" or "-₹50") with crisp vector ₹ symbol.
 */
function drawInrAmount(
  doc: JsPdfDocument,
  amount: number,
  x: number,
  baselineY: number,
  options: {
    fontSize: number;
    bold?: boolean;
    align?: 'left' | 'center' | 'right';
    negative?: boolean;
    color?: [number, number, number];
  }
): void {
  const {
    fontSize,
    bold = false,
    align = 'left',
    negative = false,
    color = [17, 17, 17],
  } = options;
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(color[0], color[1], color[2]);

  const numStr = formatInrNumber(amount);
  const numWidth = doc.getTextWidth(numStr);
  const minusStr = negative && amount > 0 ? '-' : '';
  const minusWidth = minusStr ? doc.getTextWidth(minusStr) : 0;
  const rupeeW = fontSize * 0.258 * 0.62 + fontSize * 0.04;
  const totalW = minusWidth + rupeeW + numWidth;

  let startX = x;
  if (align === 'center') {
    startX = x - totalW / 2;
  } else if (align === 'right') {
    startX = x - totalW;
  }

  if (minusStr) {
    doc.text(minusStr, startX, baselineY);
    startX += minusWidth;
  }
  const consumed = drawVectorRupeeSymbol(doc, startX, baselineY, fontSize, bold, color);
  doc.text(numStr, startX + consumed, baselineY);
}

/**
 * Draws a crisp filled 5-point vector star (#FBBC04) centered at (cx, cy).
 */
function drawFivePointStar(
  doc: JsPdfDocument,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): void {
  const points: Array<[number, number]> = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  const deltas: Array<[number, number]> = [];
  for (let i = 1; i < points.length; i += 1) {
    deltas.push([points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]);
  }
  doc.setFillColor(251, 188, 4);
  doc.lines(deltas, points[0][0], points[0][1], [1, 1], 'F', true);
}

function triggerPdfBlobDownload(doc: JsPdfDocument, filename: string): void {
  try {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      URL.revokeObjectURL(url);
    }, 2500);
  } catch {
    doc.save(filename);
  }
}

/**
 * Generates and downloads GiftKart's Official Pixel-Matched A4 Portrait Order Receipt PDF
 * strictly following the Master Reference Template with 100% dynamic Supabase order data
 * and a real scannable QR code pointing to https://g.page/r/CcQff11HnPMHEAE/review.
 */
export async function downloadOrderReceiptPdf(
  order: DemoOrder,
  storeSettings?: StoreSettings | null,
  options?: { requireDelivered?: boolean }
): Promise<void> {
  if (options?.requireDelivered && !isOrderReceiptAvailable(order)) {
    throw new Error(
      'Invoice download is only available after your order has been delivered.'
    );
  }
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm

  const marginX = 10.5;
  const contentWidth = pageWidth - marginX * 2; // 189mm
  const storeInfo = resolveReceiptStoreInfo(storeSettings);
  const receipt = resolveOrderReceipt(order);
  const orderDateLabel = formatReceiptDateTime(order.createdAt);
  const deliveredDateLabel = formatReceiptDateTime(receipt.deliveredAt);
  const fullDeliveryAddress = buildCleanDeliveryAddress(order);

  // Load HD logo, QR code, exact reference SVG icons, Google logo & product photos concurrently
  const [logoImg, qrDataUrl, icons, itemThumbs] = await Promise.all([
    loadImagePreservingAspect(storeInfo.logoUrl, {
      maxDim: 960,
      format: 'png',
      fillWhite: false,
    }),
    generateGoogleReviewQrDataUrl(),
    loadAllReceiptIcons(),
    Promise.all(
      order.items.map((item) =>
        item.imageSnapshot
          ? loadImagePreservingAspect(item.imageSnapshot, {
              maxDim: 280,
              format: 'jpeg',
              fillWhite: true,
            })
          : Promise.resolve(null)
      )
    ),
  ]);
  const googleWordmark = renderGoogleWordmarkPng();

  // Pure white A4 page background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // =========================================================================
  // 1. HEADER SECTION
  // =========================================================================
  const headerTop = 10.5;
  const colSplitX = marginX + contentWidth / 2; // 105mm
  const leftColW = colSplitX - marginX - 4.5; // 90mm
  const rightColX = colSplitX + 4.5; // 109.5mm
  const rightColW = pageWidth - marginX - rightColX; // 90mm

  // Left: Original GiftKart Purple-Pink Logo (aspect preserved)
  let leftY = headerTop;
  if (logoImg) {
    const aspect = logoImg.width / Math.max(1, logoImg.height);
    const maxLogoW = 73;
    const maxLogoH = 25;
    let drawW = maxLogoW;
    let drawH = drawW / aspect;
    if (drawH > maxLogoH) {
      drawH = maxLogoH;
      drawW = drawH * aspect;
    }
    doc.addImage(logoImg.dataUrl, logoImg.format, marginX, leftY, drawW, drawH);
    leftY += drawH + 4;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(63, 10, 107);
    doc.text('GiftKart', marginX, leftY + 12);
    leftY += 20;
  }

  // Left: Store Address, Mobile Number, Email with exact outline icons
  const contactRows: Array<{ icon: ReceiptIconKey; text: string }> = [
    { icon: 'pin', text: storeInfo.address },
    { icon: 'phone', text: storeInfo.phone },
    { icon: 'mail', text: storeInfo.email },
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(17, 17, 17);
  for (const row of contactRows) {
    const ic = icons[row.icon];
    if (ic) {
      doc.addImage(ic, 'PNG', marginX + 0.5, leftY - 3.6, 4.5, 4.5);
    }
    doc.text(row.text, marginX + 8.2, leftY);
    leftY += 6.2;
  }

  // Right: ORDER RECEIPT / TAX INVOICE + Grey Meta Box
  const rightCenterX = rightColX + rightColW / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21.5);
  doc.setTextColor(17, 17, 17);
  doc.text('ORDER RECEIPT', rightCenterX, headerTop + 7.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('TAX INVOICE', rightCenterX, headerTop + 13.4, { align: 'center' });

  const metaRows: Array<[string, string]> = [
    ['Receipt No', receipt.receiptNumber],
    ['Order ID', order.orderNumber],
    ['Order Date', orderDateLabel || '—'],
    ...(deliveredDateLabel
      ? ([['Delivery Date', deliveredDateLabel]] as Array<[string, string]>)
      : ([['Delivery Date', '—']] as Array<[string, string]>)),
  ];

  const metaBoxTop = headerTop + 17;
  const metaRowStep = 5.6;
  const metaBoxH = metaRows.length * metaRowStep + 5.4;

  doc.setFillColor(239, 239, 240);
  doc.roundedRect(rightColX, metaBoxTop, rightColW, metaBoxH, 2.6, 2.6, 'F');

  let metaY = metaBoxTop + 5.8;
  doc.setFontSize(9.5);
  doc.setTextColor(17, 17, 17);
  for (const [label, value] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, rightColX + 4.2, metaY);
    doc.setFont('helvetica', 'normal');
    doc.text(':', rightColX + 31.8, metaY);
    const clippedVal = doc.splitTextToSize(value, rightColW - 38)[0] || value;
    doc.text(clippedVal, rightColX + 35, metaY);
    metaY += metaRowStep;
  }

  const headerBottom = Math.max(leftY - 1.2, metaBoxTop + metaBoxH) + 3.8;

  // Vertical divider inside header
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.line(colSplitX, headerTop + 0.5, colSplitX, headerBottom - 3.8);

  // Solid black horizontal rule under header
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(0.45);
  doc.line(marginX, headerBottom, marginX + contentWidth, headerBottom);

  // =========================================================================
  // 2. CUSTOMER DETAILS & DELIVERY ADDRESS (SIDE-BY-SIDE)
  // =========================================================================
  const infoTop = headerBottom + 4.5;
  const barH = 8.4;

  // Left bar: CUSTOMER DETAILS
  doc.setFillColor(239, 239, 240);
  doc.roundedRect(marginX, infoTop, leftColW, barH, 2.2, 2.2, 'F');
  if (icons.user) {
    doc.addImage(icons.user, 'PNG', marginX + 3.6, infoTop + 1.9, 4.6, 4.6);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.4);
  doc.setTextColor(17, 17, 17);
  doc.text('CUSTOMER DETAILS', marginX + 10.8, infoTop + 5.7);

  // Right bar: DELIVERY ADDRESS
  doc.setFillColor(239, 239, 240);
  doc.roundedRect(rightColX, infoTop, rightColW, barH, 2.2, 2.2, 'F');
  if (icons.pin) {
    doc.addImage(icons.pin, 'PNG', rightColX + 3.6, infoTop + 1.9, 4.6, 4.6);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.4);
  doc.setTextColor(17, 17, 17);
  doc.text('DELIVERY ADDRESS', rightColX + 10.8, infoTop + 5.7);

  // Left rows (strictly real fields; omit empty optional fields)
  const customerRows: Array<[string, string]> = [
    ['Name', order.customer.fullName?.trim() || '—'],
    ['Phone', order.customer.phone?.trim() || '—'],
    ...(order.customer.email?.trim()
      ? ([['Email', order.customer.email.trim()]] as Array<[string, string]>)
      : []),
    ...(order.customer.deliveryZoneNameSnapshot?.trim()
      ? ([['Delivery Zone', order.customer.deliveryZoneNameSnapshot.trim()]] as Array<
          [string, string]
        >)
      : []),
  ];

  let custY = infoTop + barH + 5.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(17, 17, 17);
  const custValMaxW = leftColW - 34;
  for (const [label, value] of customerRows) {
    const wrapped = doc.splitTextToSize(value, custValMaxW);
    doc.text(label, marginX + 2.2, custY);
    doc.text(':', marginX + 29.8, custY);
    doc.text(wrapped, marginX + 33, custY);
    custY += wrapped.length * 4.9 + 0.6;
  }

  // Right address paragraph
  let addrY = infoTop + barH + 5.2;
  const addrLines = fullDeliveryAddress
    ? doc.splitTextToSize(fullDeliveryAddress, rightColW - 4.5)
    : ['—'];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(17, 17, 17);
  doc.text(addrLines, rightColX + 2.2, addrY, { lineHeightFactor: 1.48 });
  addrY += addrLines.length * 5.2;

  const infoBottom = Math.max(custY, addrY) + 3.2;

  // Vertical divider between Customer Details and Delivery Address
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.line(colSplitX, infoTop + 0.4, colSplitX, infoBottom - 3.2);

  // Horizontal divider under Customer & Delivery
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(0.45);
  doc.line(marginX, infoBottom, marginX + contentWidth, infoBottom);

  // =========================================================================
  // 3. ORDER ITEMS TABLE (AUTO-PAGINATES CLEANLY FOR MULTIPLE PRODUCTS)
  // =========================================================================
  let y = infoBottom + 6.8;

  // ORDER ITEMS heading
  if (icons.cart) {
    doc.addImage(icons.cart, 'PNG', marginX + 0.8, y - 4.3, 5.2, 5.2);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(17, 17, 17);
  doc.text('ORDER ITEMS', marginX + 8.6, y);
  y += 3.8;

  // Column widths summing to exact 189mm
  const colW = {
    desc: 77,
    sku: 28,
    qty: 14,
    unit: 24,
    disc: 22,
    total: 24,
  };
  const colX = {
    desc: marginX,
    sku: marginX + colW.desc,
    qty: marginX + colW.desc + colW.sku,
    unit: marginX + colW.desc + colW.sku + colW.qty,
    disc: marginX + colW.desc + colW.sku + colW.qty + colW.unit,
    total: marginX + colW.desc + colW.sku + colW.qty + colW.unit + colW.disc,
  };
  const headerRowH = 9.4;

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(239, 239, 240);
    doc.roundedRect(marginX, topY, contentWidth, headerRowH, 2.4, 2.4, 'F');
    // Square off bottom corners of header strip so rows join flush
    doc.rect(marginX, topY + headerRowH - 2.6, contentWidth, 2.6, 'F');

    // White vertical header dividers matching reference HTML
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.35);
    for (const sepX of [colX.sku, colX.qty, colX.unit, colX.disc, colX.total]) {
      doc.line(sepX, topY + 0.3, sepX, topY + headerRowH - 0.3);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.setTextColor(17, 17, 17);
    const textY = topY + 6.1;
    doc.text('Item Description', colX.desc + 4.8, textY);
    doc.text('SKU', colX.sku + colW.sku / 2, textY, { align: 'center' });
    doc.text('Qty', colX.qty + colW.qty / 2, textY, { align: 'center' });
    doc.text('Unit Price', colX.unit + colW.unit / 2, textY, { align: 'center' });
    doc.text('Discount', colX.disc + colW.disc / 2, textY, { align: 'center' });
    doc.text('Total', colX.total + colW.total / 2, textY, { align: 'center' });
  };

  let tableBlockTop = y;
  drawTableHeader(tableBlockTop);
  y = tableBlockTop + headerRowH;

  const drawTableBlockBorder = (topY: number, bottomY: number) => {
    doc.setDrawColor(217, 217, 220);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, topY, contentWidth, bottomY - topY, 2.4, 2.4, 'S');
  };

  const orderPricing = calculateOrderPricing(order);

  for (let i = 0; i < orderPricing.items.length; i += 1) {
    const entry = orderPricing.items[i];
    const item = entry.item;
    const thumb = itemThumbs[i];

    const thumbBoxW = 20;
    const thumbBoxH = 16;
    const textX = thumb ? colX.desc + 3.8 + thumbBoxW + 3.4 : colX.desc + 4.6;
    const textMaxW = colX.sku - textX - 2.6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.7);
    const nameLines = doc.splitTextToSize(
      item.productNameSnapshot || 'Product',
      textMaxW
    );

    const subLines: string[] = [];
    const variantStr = Object.entries(item.selectedVariants || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
    if (variantStr) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      subLines.push(...doc.splitTextToSize(variantStr, textMaxW));
    }
    if (item.personalizationDetails?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      subLines.push(
        ...doc.splitTextToSize(
          `Note: ${item.personalizationDetails.trim()}`,
          textMaxW
        )
      );
    }

    const nameBlockH = nameLines.length * 4.4;
    const subBlockH = subLines.length > 0 ? subLines.length * 3.4 + 1.2 : 0;
    const textBlockH = nameBlockH + subBlockH;
    const rowH = Math.max(thumb ? 22 : 14, textBlockH + 6.4);

    // Clean automatic page break if row won't fit on current page
    if (y + rowH > pageHeight - 16) {
      drawTableBlockBorder(tableBlockTop, y);
      doc.addPage();
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageWidth, pageHeight, 'F');
      tableBlockTop = 14;
      drawTableHeader(tableBlockTop);
      y = tableBlockTop + headerRowH;
    }

    // Top row separator (between body rows)
    if (y > tableBlockTop + headerRowH + 0.1) {
      doc.setDrawColor(236, 236, 238);
      doc.setLineWidth(0.3);
      doc.line(marginX + 0.3, y, marginX + contentWidth - 0.3, y);
    }

    // Vertical column borders inside body row
    doc.setDrawColor(217, 217, 220);
    doc.setLineWidth(0.32);
    for (const sepX of [colX.sku, colX.qty, colX.unit, colX.disc, colX.total]) {
      doc.line(sepX, y, sepX, y + rowH);
    }

    // Product thumbnail (aspect-ratio preserved, centered in box)
    if (thumb) {
      const ratio = Math.min(thumbBoxW / thumb.width, thumbBoxH / thumb.height);
      const drawW = thumb.width * ratio;
      const drawH = thumb.height * ratio;
      const imgX = colX.desc + 3.8 + (thumbBoxW - drawW) / 2;
      const imgY = y + (rowH - drawH) / 2;
      try {
        doc.addImage(thumb.dataUrl, thumb.format, imgX, imgY, drawW, drawH);
      } catch {
        // Ignore broken image gracefully
      }
    }

    // Product title + optional variant/personalization subline (vertically centered)
    const textStartY = y + (rowH - textBlockH) / 2 + 3.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.7);
    doc.setTextColor(17, 17, 17);
    doc.text(nameLines, textX, textStartY, { lineHeightFactor: 1.25 });

    if (subLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(85, 85, 85);
      doc.text(subLines, textX, textStartY + nameBlockH + 0.6, {
        lineHeightFactor: 1.2,
      });
    }

    const rowCenterBaselineY = y + rowH / 2 + 1.3;

    // SKU
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.3);
    doc.setTextColor(17, 17, 17);
    const skuText = (item.productSkuSnapshot || '—').trim();
    const skuLines = doc.splitTextToSize(skuText, colW.sku - 3);
    doc.text(
      skuLines.slice(0, 2),
      colX.sku + colW.sku / 2,
      skuLines.length > 1 ? rowCenterBaselineY - 1.8 : rowCenterBaselineY,
      { align: 'center' }
    );

    // Qty
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.text(String(item.quantity), colX.qty + colW.qty / 2, rowCenterBaselineY, {
      align: 'center',
    });

    // Unit Price (show Original + Selling when discounted, else Selling)
    if (entry.hasDiscount) {
      drawInrAmount(
        doc,
        entry.originalUnitPriceInr,
        colX.unit + colW.unit / 2,
        rowCenterBaselineY - 2.1,
        {
          fontSize: 7.8,
          bold: false,
          align: 'center',
          color: [120, 120, 126],
        }
      );
      drawInrAmount(
        doc,
        entry.sellingUnitPriceInr,
        colX.unit + colW.unit / 2,
        rowCenterBaselineY + 2.3,
        {
          fontSize: 9.6,
          bold: true,
          align: 'center',
        }
      );
    } else {
      drawInrAmount(
        doc,
        entry.sellingUnitPriceInr,
        colX.unit + colW.unit / 2,
        rowCenterBaselineY,
        {
          fontSize: 9.8,
          bold: false,
          align: 'center',
        }
      );
    }

    // Per-item Discount from single source of truth
    if (entry.hasDiscount) {
      drawInrAmount(
        doc,
        entry.lineDiscountInr,
        colX.disc + colW.disc / 2,
        rowCenterBaselineY - 1.7,
        {
          fontSize: 9.2,
          bold: true,
          align: 'center',
          negative: true,
          color: [21, 128, 61],
        }
      );
      if (entry.discountPercent > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(21, 128, 61);
        doc.text(
          `(${entry.discountPercent}% OFF)`,
          colX.disc + colW.disc / 2,
          rowCenterBaselineY + 2.5,
          { align: 'center' }
        );
      }
    } else {
      drawInrAmount(doc, 0, colX.disc + colW.disc / 2, rowCenterBaselineY, {
        fontSize: 9.8,
        bold: false,
        align: 'center',
      });
    }

    // Line Total (bold)
    drawInrAmount(
      doc,
      entry.lineSellingTotalInr,
      colX.total + colW.total / 2,
      rowCenterBaselineY,
      {
        fontSize: 10.1,
        bold: true,
        align: 'center',
      }
    );

    y += rowH;
  }

  // Draw crisp outer rounded border for the final table block
  drawTableBlockBorder(tableBlockTop, y);

  // =========================================================================
  // 4. THANK YOU & BILLING SUMMARY + GOOGLE REVIEW + FOOTER
  // =========================================================================
  // Ensure the bottom trio never gets clipped at page bottom
  const hasGiftWrap = orderPricing.giftWrapChargeInr > 0;
  const billingRowCount =
    (orderPricing.hasProductDiscount ? 2 : 0) +
    1 + // Subtotal
    (hasGiftWrap ? 1 : 0) +
    1 + // Delivery Charge
    (orderPricing.hasCouponDiscount || !orderPricing.hasProductDiscount ? 1 : 0);
  const totalsCardH =
    6.4 +
    billingRowCount * 7.2 -
    4.4 +
    10.6 +
    (orderPricing.hasAnyDiscount ? 7.2 : 0) +
    8.2;
  const reviewBoxH = 38.5;
  const footerBlockH = 18;
  const neededBottomH = 8 + totalsCardH + 8 + reviewBoxH + 8 + footerBlockH + 4;

  if (y + neededBottomH > pageHeight - 8) {
    doc.addPage();
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
    y = 14;
  }

  const summaryTop = y + 8;
  const summaryGap = 7;
  const summaryLeftW = 89;
  const summaryRightX = marginX + summaryLeftW + summaryGap;
  const summaryRightW = contentWidth - summaryLeftW - summaryGap; // 93mm

  // Right: Billing Summary Card
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.roundedRect(summaryRightX, summaryTop, summaryRightW, totalsCardH, 2.6, 2.6, 'FD');

  let ty = summaryTop + 6.4;
  const padL = summaryRightX + 4.8;
  const padR = summaryRightX + summaryRightW - 4.8;

  const drawBillingRow = (
    label: string,
    drawRight: () => void,
    withBottomBorder = true,
    labelColor: [number, number, number] = [17, 17, 17],
    labelBold = false
  ) => {
    doc.setFont('helvetica', labelBold ? 'bold' : 'normal');
    doc.setFontSize(10.1);
    doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
    doc.text(label, padL, ty);
    drawRight();
    if (withBottomBorder) {
      doc.setDrawColor(236, 236, 238);
      doc.setLineWidth(0.28);
      doc.line(summaryRightX + 1.5, ty + 2.4, summaryRightX + summaryRightW - 1.5, ty + 2.4);
    }
    ty += 7.2;
  };

  if (orderPricing.hasProductDiscount) {
    drawBillingRow(
      'Original Price',
      () => {
        drawInrAmount(doc, orderPricing.originalSubtotalInr, padR, ty, {
          fontSize: 10.1,
          bold: false,
          align: 'right',
          color: [95, 95, 102],
        });
      },
      true,
      [95, 95, 102]
    );
    drawBillingRow(
      `Product Discount (${orderPricing.productDiscountPercent}%)`,
      () => {
        drawInrAmount(doc, orderPricing.productDiscountInr, padR, ty, {
          fontSize: 10.1,
          bold: true,
          align: 'right',
          negative: true,
          color: [21, 128, 61],
        });
      },
      true,
      [21, 128, 61],
      true
    );
  }

  // Subtotal
  drawBillingRow('Subtotal', () => {
    drawInrAmount(doc, orderPricing.sellingSubtotalInr, padR, ty, {
      fontSize: 10.1,
      bold: false,
      align: 'right',
    });
  });

  // Gift Wrap Charge (only if real order has gift wrap charge > 0)
  if (hasGiftWrap) {
    drawBillingRow('Gift Wrap', () => {
      drawInrAmount(doc, orderPricing.giftWrapChargeInr, padR, ty, {
        fontSize: 10.1,
        bold: false,
        align: 'right',
      });
    });
  }

  // Delivery Charge
  const hasDiscountRowAfterDelivery =
    orderPricing.hasCouponDiscount || !orderPricing.hasProductDiscount;
  drawBillingRow(
    'Delivery Charge',
    () => {
      if (orderPricing.deliveryChargeInr > 0) {
        drawInrAmount(doc, orderPricing.deliveryChargeInr, padR, ty, {
          fontSize: 10.1,
          bold: false,
          align: 'right',
        });
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.1);
        doc.setTextColor(17, 17, 17);
        doc.text('FREE', padR, ty, { align: 'right' });
      }
    },
    hasDiscountRowAfterDelivery
  );

  // Coupon Discount or Zero Discount Row
  if (orderPricing.hasCouponDiscount) {
    const discountLabel = order.couponCode
      ? `Coupon Discount (${order.couponCode})`
      : 'Coupon Discount';
    drawBillingRow(
      discountLabel,
      () => {
        drawInrAmount(doc, orderPricing.couponDiscountInr, padR, ty, {
          fontSize: 10.1,
          bold: true,
          align: 'right',
          negative: true,
          color: [21, 128, 61],
        });
      },
      false,
      [21, 128, 61],
      true
    );
  } else if (!orderPricing.hasProductDiscount) {
    drawBillingRow(
      'Discount',
      () => {
        drawInrAmount(doc, 0, padR, ty, {
          fontSize: 10.1,
          bold: false,
          align: 'right',
        });
      },
      false
    );
  }

  // Highlighted Grand Total bar (#EFEFF0)
  const grandTop = ty - 4.4;
  const grandH = 10.6;
  doc.setFillColor(239, 239, 240);
  doc.roundedRect(
    summaryRightX + 1.2,
    grandTop,
    summaryRightW - 2.4,
    grandH,
    2.4,
    2.4,
    'F'
  );
  const grandTextY = grandTop + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(17, 17, 17);
  doc.text('Grand Total', padL, grandTextY);
  drawInrAmount(doc, orderPricing.grandTotalInr, padR, grandTextY, {
    fontSize: 14.5,
    bold: true,
    align: 'right',
  });

  // Total Savings strip when any discount applies
  let nextRowY = grandTop + grandH + 5.8;
  if (orderPricing.hasAnyDiscount) {
    const saveTop = grandTop + grandH + 1.2;
    doc.setFillColor(236, 253, 245);
    doc.roundedRect(
      summaryRightX + 1.2,
      saveTop,
      summaryRightW - 2.4,
      6.4,
      1.8,
      1.8,
      'F'
    );
    const saveTextY = saveTop + 4.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(21, 128, 61);
    doc.text(
      orderPricing.totalDiscountPercent > 0
        ? `You Save (${orderPricing.totalDiscountPercent}% OFF)`
        : 'You Save',
      padL,
      saveTextY
    );
    drawInrAmount(doc, orderPricing.totalDiscountInr, padR, saveTextY, {
      fontSize: 9.2,
      bold: true,
      align: 'right',
      color: [21, 128, 61],
    });
    nextRowY = saveTop + 6.4 + 5.2;
  }

  // Payment Method row
  const payTextY = nextRowY;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(17, 17, 17);
  doc.text('Payment Method', padL, payTextY);
  const payValue = doc.splitTextToSize(receipt.paymentMethod, summaryRightW * 0.56)[0] || receipt.paymentMethod;
  doc.text(payValue, padR, payTextY, { align: 'right' });

  // Left: Thank You Message (vertically centered against Billing Card)
  const thankTitleLines = ['Thank you for shopping', 'with GiftKart!'];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.2);
  const thankBodyLines = doc.splitTextToSize(
    'We truly appreciate your order and hope your personalized gift brings a warm smile. Keep this official receipt for your records.',
    summaryLeftW - 8
  );
  const thankTotalH = 12.6 + 2.5 + thankBodyLines.length * 4.9;
  const thankStartY = summaryTop + Math.max(1, (totalsCardH - thankTotalH) / 2);

  // Bold 3px black vertical left border
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(0.85);
  doc.line(marginX + 0.5, thankStartY, marginX + 0.5, thankStartY + thankTotalH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.2);
  doc.setTextColor(17, 17, 17);
  doc.text(thankTitleLines[0], marginX + 6, thankStartY + 5);
  doc.text(thankTitleLines[1], marginX + 6, thankStartY + 11.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.1);
  doc.setTextColor(28, 28, 28);
  doc.text(thankBodyLines, marginX + 6, thankStartY + 18.2, {
    lineHeightFactor: 1.42,
  });

  // =========================================================================
  // 5. GOOGLE REVIEW SECTION (WITH REAL SCANNABLE QR CODE)
  // =========================================================================
  const reviewTop = summaryTop + totalsCardH + 7.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, reviewTop, contentWidth, reviewBoxH, 3.2, 3.2, 'FD');

  // Column 1: Google Wordmark (left)
  const gLeftW = 32;
  const gLeftCenterX = marginX + 3.5 + gLeftW / 2;
  if (googleWordmark) {
    const drawW = 29;
    const drawH = drawW / googleWordmark.aspect;
    doc.addImage(
      googleWordmark.dataUrl,
      'PNG',
      gLeftCenterX - drawW / 2,
      reviewTop + (reviewBoxH - drawH) / 2 + 0.4,
      drawW,
      drawH
    );
  }

  // Divider 1
  const revDiv1X = marginX + 37.5;
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.line(revDiv1X, reviewTop + 4.5, revDiv1X, reviewTop + reviewBoxH - 4.5);

  // Column 2: Review copy + 5 golden stars (#FBBC04)
  const revTextX = revDiv1X + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(17, 17, 17);
  doc.text('Enjoyed your GiftKart Experience?', revTextX, reviewTop + 12.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(34, 34, 34);
  doc.text('Rate us on Google and help us grow!', revTextX, reviewTop + 17.8);

  // 5 crisp vector gold stars
  const starY = reviewTop + 26.8;
  for (let s = 0; s < 5; s += 1) {
    drawFivePointStar(doc, revTextX + 3.6 + s * 8.4, starY, 3.6, 1.5);
  }

  // Divider 2
  const revDiv2X = marginX + 113.5;
  doc.setDrawColor(217, 217, 220);
  doc.setLineWidth(0.35);
  doc.line(revDiv2X, reviewTop + 4.5, revDiv2X, reviewTop + reviewBoxH - 4.5);

  // Column 3: Real QR Code generated via `qrcode` library
  const qrSize = 31.5;
  const qrX = revDiv2X + 4.8;
  const qrY = reviewTop + (reviewBoxH - qrSize) / 2;
  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

  // Column 4: "Scan the QR Code / to Rate Us on / Google"
  const scanCenterX = qrX + qrSize + (marginX + contentWidth - (qrX + qrSize)) / 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.6);
  doc.setTextColor(17, 17, 17);
  doc.text('Scan the QR Code', scanCenterX, reviewTop + 13, { align: 'center' });
  doc.text('to Rate Us on', scanCenterX, reviewTop + 18.2, { align: 'center' });

  if (googleWordmark) {
    const smW = 24;
    const smH = smW / googleWordmark.aspect;
    doc.addImage(
      googleWordmark.dataUrl,
      'PNG',
      scanCenterX - smW / 2,
      reviewTop + 21.2,
      smW,
      smH
    );
  }

  // =========================================================================
  // 6. FOOTER SECTION (3 EQUAL COLUMNS WITH ICONS & DIVIDERS)
  // =========================================================================
  const footerTop = reviewTop + reviewBoxH + 7.5;
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(0.45);
  doc.line(marginX, footerTop, marginX + contentWidth, footerTop);

  const footCols: Array<{ icon: ReceiptIconKey; title: string; value: string }> = [
    { icon: 'headset', title: 'Customer Support', value: storeInfo.phone },
    { icon: 'mail', title: 'Email Us', value: storeInfo.email },
    { icon: 'globe', title: 'Visit Our Website', value: storeInfo.website },
  ];

  const footColW = contentWidth / 3;
  const footContentY = footerTop + 5;

  for (let c = 0; c < footCols.length; c += 1) {
    const col = footCols[c];
    const colStartX = marginX + c * footColW + (c === 0 ? 0.5 : 3.5);
    const ic = icons[col.icon];
    if (ic) {
      doc.addImage(ic, 'PNG', colStartX, footContentY, 8.6, 8.6);
    }

    const txtX = colStartX + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(17, 17, 17);
    doc.text(col.title, txtX, footContentY + 3.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(34, 34, 34);
    const valStr = doc.splitTextToSize(col.value, footColW - 15)[0] || col.value;
    doc.text(valStr, txtX, footContentY + 8);

    if (c < 2) {
      const divX = marginX + (c + 1) * footColW;
      doc.setDrawColor(217, 217, 220);
      doc.setLineWidth(0.35);
      doc.line(divX, footContentY - 0.5, divX, footContentY + 9.4);
    }
  }

  triggerPdfBlobDownload(doc, `GiftKart-Receipt-${order.orderNumber}.pdf`);
}

/**
 * Safely prints GiftKart's Official Order Receipt using a hidden DOM iframe,
 * rendering the exact pixel-matched A4 HTML & CSS reference template with
 * dynamic order data and a real scannable QR code.
 */
export async function printOrderReceipt(
  order: DemoOrder,
  storeSettings?: StoreSettings | null,
  options?: { requireDelivered?: boolean }
): Promise<void> {
  if (options?.requireDelivered && !isOrderReceiptAvailable(order)) {
    throw new Error(
      'Invoice printing is only available after your order has been delivered.'
    );
  }
  const storeInfo = resolveReceiptStoreInfo(storeSettings);
  const receipt = resolveOrderReceipt(order);
  const orderDateLabel = formatReceiptDateTime(order.createdAt);
  const deliveredDateLabel = formatReceiptDateTime(receipt.deliveredAt);
  const fullAddress = buildCleanDeliveryAddress(order);
  const qrDataUrl = await generateGoogleReviewQrDataUrl();

  const orderPricing = calculateOrderPricing(order);

  const itemsHtml = orderPricing.items
    .map((entry) => {
      const { item } = entry;
      const variants = Object.entries(item.selectedVariants || {})
        .map(([k, v]) => `${escapeHtml(k)}: ${escapeHtml(v)}`)
        .join(' | ');
      const imgHtml = isSafeImageSrc(item.imageSnapshot)
        ? `<img src="${escapeHtml(item.imageSnapshot)}" alt="${escapeHtml(
            item.productNameSnapshot
          )}" />`
        : '';

      const unitPriceCell = entry.hasDiscount
        ? `<span style="display:block;font-size:12px;color:#777;text-decoration:line-through;">&#8377;${escapeHtml(
            formatInrNumber(entry.originalUnitPriceInr)
          )}</span><b>&#8377;${escapeHtml(formatInrNumber(entry.sellingUnitPriceInr))}</b>`
        : `&#8377;${escapeHtml(formatInrNumber(entry.sellingUnitPriceInr))}`;

      const discountCell = entry.hasDiscount
        ? `<span style="color:#15803d;font-weight:700;">-&#8377;${escapeHtml(
            formatInrNumber(entry.lineDiscountInr)
          )}${
            entry.discountPercent > 0
              ? `<small style="display:block;font-size:11.5px;">(${entry.discountPercent}% OFF)</small>`
              : ''
          }</span>`
        : '&#8377;0';

      return `
        <tr>
          <td class="desc">
            ${imgHtml}
            <span>
              ${escapeHtml(item.productNameSnapshot)}
              ${
                variants
                  ? `<small style="display:block;font-weight:400;color:#555;font-size:12px;margin-top:2px;">${variants}</small>`
                  : ''
              }
              ${
                item.personalizationDetails?.trim()
                  ? `<small style="display:block;font-weight:400;color:#555;font-size:12px;margin-top:2px;">Note: ${escapeHtml(
                      item.personalizationDetails.trim()
                    )}</small>`
                  : ''
              }
            </span>
          </td>
          <td>${escapeHtml(item.productSkuSnapshot || '—')}</td>
          <td>${escapeHtml(item.quantity)}</td>
          <td>${unitPriceCell}</td>
          <td>${discountCell}</td>
          <td class="total">&#8377;${escapeHtml(formatInrNumber(entry.lineSellingTotalInr))}</td>
        </tr>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>GiftKart Order Receipt - ${escapeHtml(order.orderNumber)}</title>
<style>
  :root{
    --ink:#111;
    --muted:#444;
    --panel:#efeff0;
    --line:#d9d9dc;
    --star:#fbbc04;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  body{
    background:#fff;
    font-family:"Segoe UI","Helvetica Neue",Arial,sans-serif;
    color:var(--ink);
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact;
  }
  .receipt{
    width:100%;max-width:794px;margin:0 auto;background:#fff;
    padding:28px 26px 22px;
  }
  svg.ic{width:22px;height:22px;stroke:var(--ink);fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
  .head{display:grid;grid-template-columns:1fr 1px 1fr;gap:0 26px;padding-bottom:20px;border-bottom:1.5px solid var(--ink)}
  .head .vr{background:var(--line)}
  .logo{width:100%;max-width:300px;display:block;margin-bottom:14px}
  .contact{list-style:none;display:grid;gap:10px}
  .contact li{display:flex;gap:14px;align-items:center;font-size:15.5px}
  .title{text-align:center}
  .title h1{font-size:33px;font-weight:800;letter-spacing:.5px;line-height:1.05}
  .title h2{font-size:20px;font-weight:700;margin-top:2px}
  .meta{margin-top:14px;background:var(--panel);border-radius:10px;padding:12px 16px;text-align:left;display:grid;gap:5px;font-size:15px}
  .meta div{display:grid;grid-template-columns:116px 14px 1fr}
  .meta dt{font-weight:700}

  .info{display:grid;grid-template-columns:1fr 1px 1fr;gap:0 20px;padding:18px 0;border-bottom:1.5px solid var(--ink)}
  .info .vr{background:var(--line)}
  .bar{display:flex;align-items:center;gap:12px;background:var(--panel);border-radius:8px;padding:9px 16px;font-weight:800;font-size:18.5px;letter-spacing:.3px;margin-bottom:12px}
  .rows{display:grid;gap:3px;font-size:15.5px;padding-left:8px}
  .rows div{display:grid;grid-template-columns:126px 14px 1fr}
  .addr{font-size:15.5px;line-height:1.55;padding-left:8px}

  .items-title{display:flex;align-items:center;gap:12px;font-weight:800;font-size:19.5px;margin:18px 0 10px 4px}
  table{width:100%;border-collapse:separate;border-spacing:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:15.5px}
  th{background:var(--panel);padding:10px 8px;font-weight:700;text-align:center;border-right:1px solid #fff}
  th:first-child{text-align:left;padding-left:18px}
  td{padding:10px 8px;text-align:center;border-right:1px solid var(--line);border-top:1px solid #ececee;vertical-align:middle}
  tbody tr:first-child td{border-top:0}
  td:last-child,th:last-child{border-right:0}
  td.desc{text-align:left;font-weight:700;display:flex;align-items:center;gap:14px;padding-left:14px;line-height:1.3}
  td.desc img{width:76px;height:62px;object-fit:contain;border-radius:3px;flex:none;background:#fff}
  td.total{font-weight:800}

  .summary{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:24px 0 22px;align-items:center;break-inside:avoid}
  .thanks{border-left:3px solid var(--ink);padding:2px 0 2px 20px}
  .thanks h3{font-size:24px;line-height:1.2;margin-bottom:8px}
  .thanks p{font-size:16px;line-height:1.5}
  .totals{border:1px solid var(--line);border-radius:10px;padding:2px 4px;font-size:16.5px}
  .totals div{display:flex;justify-content:space-between;padding:7px 16px;border-bottom:1px solid #ececee}
  .totals div:last-child{border-bottom:0}
  .totals .grand{background:var(--panel);border-radius:10px;font-size:23px;font-weight:800;padding:10px 16px;margin:2px 0;border-bottom:0}
  .totals .free{font-weight:800}
  .totals .pay{padding-bottom:10px}

  .review{display:grid;grid-template-columns:auto 1px 1fr 1px auto auto;gap:18px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:16px 18px;break-inside:avoid}
  .review .vr{align-self:stretch;background:var(--line)}
  .g{font-weight:500;letter-spacing:-1px;font-size:36px;line-height:1}
  .g.sm{font-size:30px}
  .g .b{color:#4285f4}.g .r{color:#ea4335}.g .y{color:#fbbc04}.g .gr{color:#34a853}
  .review b{font-size:16.5px}
  .review p{font-size:15.5px;margin-top:2px}
  .stars{color:var(--star);font-size:32px;letter-spacing:2px;line-height:1.1;margin-top:4px}
  .review img{width:124px;height:124px;display:block}
  .scan{text-align:center;font-size:15.5px;line-height:1.4}
  .scan .g{display:block;margin-top:4px}

  .foot{display:grid;grid-template-columns:repeat(3,1fr);margin-top:22px;padding-top:16px;border-top:1.5px solid var(--ink);break-inside:avoid}
  .foot > div{display:flex;align-items:center;gap:12px;padding:0 12px;border-right:1px solid var(--line)}
  .foot > div:first-child{padding-left:0}
  .foot > div:last-child{border-right:0}
  .foot svg.ic{width:34px;height:34px;stroke-width:1.6}
  .foot b{display:block;font-size:15.5px}
  .foot span{font-size:14.5px;word-break:break-all}

  @media print{
    @page{size:A4 portrait;margin:0}
    body{background:#fff;padding:0}
    .receipt{max-width:none;padding:11mm}
  }
</style>
</head>
<body>
<main class="receipt">
  <header class="head">
    <div>
      <img class="logo" src="${escapeHtml(storeInfo.logoUrl)}" alt="GiftKart – Har Gift Mein Ek Kahani" />
      <ul class="contact">
        <li>${ICON_SVGS.pin.replace('<svg ', '<svg class="ic" ')}<span>${escapeHtml(storeInfo.address)}</span></li>
        <li>${ICON_SVGS.phone.replace('<svg ', '<svg class="ic" ')}<span>${escapeHtml(storeInfo.phone)}</span></li>
        <li>${ICON_SVGS.mail.replace('<svg ', '<svg class="ic" ')}<span>${escapeHtml(storeInfo.email)}</span></li>
      </ul>
    </div>
    <div class="vr"></div>
    <div class="title">
      <h1>ORDER RECEIPT</h1>
      <h2>TAX INVOICE</h2>
      <dl class="meta">
        <div><dt>Receipt No</dt><dd>:</dd><dd>${escapeHtml(receipt.receiptNumber)}</dd></div>
        <div><dt>Order ID</dt><dd>:</dd><dd>${escapeHtml(order.orderNumber)}</dd></div>
        <div><dt>Order Date</dt><dd>:</dd><dd>${escapeHtml(orderDateLabel || '—')}</dd></div>
        <div><dt>Delivery Date</dt><dd>:</dd><dd>${escapeHtml(deliveredDateLabel || '—')}</dd></div>
      </dl>
    </div>
  </header>

  <section class="info">
    <div>
      <div class="bar">${ICON_SVGS.user.replace('<svg ', '<svg class="ic" ')}<span>CUSTOMER DETAILS</span></div>
      <div class="rows">
        <div><span>Name</span><span>:</span><span>${escapeHtml(order.customer.fullName || '—')}</span></div>
        <div><span>Phone</span><span>:</span><span>${escapeHtml(order.customer.phone || '—')}</span></div>
        ${
          order.customer.email?.trim()
            ? `<div><span>Email</span><span>:</span><span>${escapeHtml(order.customer.email.trim())}</span></div>`
            : ''
        }
        ${
          order.customer.deliveryZoneNameSnapshot?.trim()
            ? `<div><span>Delivery Zone</span><span>:</span><span>${escapeHtml(
                order.customer.deliveryZoneNameSnapshot.trim()
              )}</span></div>`
            : ''
        }
      </div>
    </div>
    <div class="vr"></div>
    <div>
      <div class="bar">${ICON_SVGS.pin.replace('<svg ', '<svg class="ic" ')}<span>DELIVERY ADDRESS</span></div>
      <p class="addr">${escapeHtml(fullAddress || '—')}</p>
    </div>
  </section>

  <div class="items-title">${ICON_SVGS.cart.replace('<svg ', '<svg class="ic" ')}<span>ORDER ITEMS</span></div>
  <table>
    <thead>
      <tr>
        <th style="width:40%">Item Description</th>
        <th>SKU</th>
        <th>Qty</th>
        <th>Unit Price</th>
        <th>Discount</th>
        <th>Total</th>
      </tr>
    </thead>
    <tbody>${itemsHtml}</tbody>
  </table>

  <section class="summary">
    <div class="thanks">
      <h3>Thank you for shopping<br>with GiftKart!</h3>
      <p>We truly appreciate your order and hope your personalized gift brings a warm smile. Keep this official receipt for your records.</p>
    </div>
    <div class="totals">
      ${
        orderPricing.hasProductDiscount
          ? `<div style="color:#555"><span>Original Price</span><span style="text-decoration:line-through">&#8377;${escapeHtml(
              formatInrNumber(orderPricing.originalSubtotalInr)
            )}</span></div>
             <div style="color:#15803d;font-weight:700"><span>Product Discount (${orderPricing.productDiscountPercent}%)</span><span>-&#8377;${escapeHtml(
              formatInrNumber(orderPricing.productDiscountInr)
            )}</span></div>`
          : ''
      }
      <div><span>Subtotal</span><span>&#8377;${escapeHtml(
        formatInrNumber(orderPricing.sellingSubtotalInr)
      )}</span></div>
      ${
        orderPricing.giftWrapChargeInr > 0
          ? `<div><span>Gift Wrap</span><span>&#8377;${escapeHtml(
              formatInrNumber(orderPricing.giftWrapChargeInr)
            )}</span></div>`
          : ''
      }
      <div><span>Delivery Charge</span><span class="${
        orderPricing.deliveryChargeInr > 0 ? '' : 'free'
      }">${
    orderPricing.deliveryChargeInr > 0
      ? `&#8377;${escapeHtml(formatInrNumber(orderPricing.deliveryChargeInr))}`
      : 'FREE'
  }</span></div>
      ${
        orderPricing.hasCouponDiscount
          ? `<div style="color:#15803d;font-weight:700"><span>Coupon Discount${
              order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''
            }</span><span>-&#8377;${escapeHtml(
              formatInrNumber(orderPricing.couponDiscountInr)
            )}</span></div>`
          : !orderPricing.hasProductDiscount
            ? `<div><span>Discount</span><span>&#8377;0</span></div>`
            : ''
      }
      <div class="grand"><span>Grand Total</span><span>&#8377;${escapeHtml(
        formatInrNumber(orderPricing.grandTotalInr)
      )}</span></div>
      ${
        orderPricing.hasAnyDiscount
          ? `<div style="background:#ecfdf5;border-radius:8px;color:#15803d;font-weight:700;font-size:14.5px;margin:2px 0;"><span>You Save</span><span>&#8377;${escapeHtml(
              formatInrNumber(orderPricing.totalDiscountInr)
            )}${
              orderPricing.totalDiscountPercent > 0
                ? ` (${orderPricing.totalDiscountPercent}% OFF)`
                : ''
            }</span></div>`
          : ''
      }
      <div class="pay"><span>Payment Method</span><span>${escapeHtml(
        receipt.paymentMethod
      )}</span></div>
    </div>
  </section>

  <section class="review">
    <div class="g" aria-label="Google"><span class="b">G</span><span class="r">o</span><span class="y">o</span><span class="b">g</span><span class="gr">l</span><span class="r">e</span></div>
    <div class="vr"></div>
    <div>
      <b>Enjoyed your GiftKart Experience?</b>
      <p>Rate us on Google and help us grow!</p>
      <div class="stars" aria-label="5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
    </div>
    <div class="vr"></div>
    <img src="${qrDataUrl}" alt="QR code to rate GiftKart on Google" />
    <div class="scan">
      Scan the QR Code<br>to Rate Us on
      <span class="g sm" aria-label="Google"><span class="b">G</span><span class="r">o</span><span class="y">o</span><span class="b">g</span><span class="gr">l</span><span class="r">e</span></span>
    </div>
  </section>

  <footer class="foot">
    <div>
      ${ICON_SVGS.headset.replace('<svg ', '<svg class="ic" ')}
      <p><b>Customer Support</b><span>${escapeHtml(storeInfo.phone)}</span></p>
    </div>
    <div>
      ${ICON_SVGS.mail.replace('<svg ', '<svg class="ic" ')}
      <p><b>Email Us</b><span>${escapeHtml(storeInfo.email)}</span></p>
    </div>
    <div>
      ${ICON_SVGS.globe.replace('<svg ', '<svg class="ic" ')}
      <p><b>Visit Our Website</b><span>${escapeHtml(storeInfo.website)}</span></p>
    </div>
  </footer>
</main>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  }, 400);
}
