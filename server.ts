import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type * as WebPushType from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushType;

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const AUTHORIZED_ADMIN_EMAIL = 'admin.giftkart@gmail.com';
const ADMIN_SECURITY_NOTE =
  'Server-verified scrypt authentication with live cross-device store synchronization.';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'giftkart-store.json');
const AUTH_FILE = path.join(DATA_DIR, 'giftkart-auth.json');
const PUSH_FILE = path.join(DATA_DIR, 'giftkart-push.json');
const DELIVERY_FILE = path.join(DATA_DIR, 'giftkart-delivery.json');

// Session signing key: uses env secret if set, otherwise a fresh in-memory random 32-byte key
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

// Distinct signing key for Delivery Portal tokens (strictly isolated from Admin tokens)
const DELIVERY_SIGNING_KEY = crypto
  .createHash('sha256')
  .update(`${SESSION_SIGNING_KEY}:giftkart-delivery-portal-v1`)
  .digest('hex');

// Distinct signing key for Customer session tokens (strictly isolated from Admin & Delivery tokens)
const CUSTOMER_SIGNING_KEY = crypto
  .createHash('sha256')
  .update(`${SESSION_SIGNING_KEY}:giftkart-customer-session-v1`)
  .digest('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const DELIVERY_TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const CUSTOMER_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const revokedTokenIds = new Set<string>();

interface AdminAuthRecord {
  email: string;
  displayName: string;
  salt: string;
  passcodeHash: string;
  updatedAt: string;
}

interface AdminSessionPayload {
  jti: string;
  email: string;
  displayName: string;
  signedInAt: string;
  exp: number;
}

interface CustomerSessionPayload {
  jti: string;
  customerId: string;
  email: string;
  exp: number;
}

interface StoreDatabase {
  version: number;
  updatedAt: string;
  categories: unknown[];
  products: unknown[];
  storeSettings: Record<string, unknown>;
  giftWrapConfig: Record<string, unknown>;
  coupons: unknown[];
  orders: Record<string, unknown>[];
  registeredCustomers: Record<string, unknown>[];
  productReviews: Record<string, unknown>[];
  newsletterSubscribers: Record<string, unknown>[];
  adminActivityLogs: Record<string, unknown>[];
}

const DEFAULT_CATEGORIES = [
  {
    id: 'cat-all-gifts',
    slug: 'all-gifts',
    name: 'All Gifts',
    description: 'Explore every personalized and curated gift collection across GiftKart.',
    imageUrl: '/assets/aistudio/Glossy_Purple_Gift_Box_with_Golden_Bow-edited_09de3fec.webp',
    sortOrder: 1,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-photo-frame',
    slug: 'photo-frame',
    name: 'Photo Frame',
    description:
      'Memory frames across Normal, LED Lighting, Stone Print, Crystal, Collage, Wooden, and Acrylic finishes.',
    imageUrl: '/assets/aistudio/Romantic_Framed_Couple_on_Golden_Pedestal_ac3f2968.webp',
    sortOrder: 2,
    isActive: true,
    subcategories: [
      { id: 'sub-frame-normal', slug: 'normal', name: 'Normal', isActive: true, sortOrder: 1 },
      { id: 'sub-frame-led', slug: 'led-lighting', name: 'LED Lighting', isActive: true, sortOrder: 2 },
      { id: 'sub-frame-stone', slug: 'stone-print', name: 'Stone Print', isActive: true, sortOrder: 3 },
      { id: 'sub-frame-crystal', slug: 'crystal', name: 'Crystal', isActive: true, sortOrder: 4 },
      { id: 'sub-frame-collage', slug: 'collage', name: 'Collage', isActive: true, sortOrder: 5 },
      { id: 'sub-frame-wooden', slug: 'wooden', name: 'Wooden', isActive: true, sortOrder: 6 },
      { id: 'sub-frame-acrylic', slug: 'acrylic', name: 'Acrylic', isActive: true, sortOrder: 7 },
    ],
  },
  {
    id: 'cat-coffee-mugs',
    slug: 'coffee-mugs',
    name: 'Coffee Mugs',
    description: 'Custom ceramic, magic heat-reveal, photo, couple, and name-printed coffee mugs.',
    imageUrl: '/assets/aistudio/Festive_Red_Ribbon_Coffee_Mug_195c9bba.webp',
    sortOrder: 3,
    isActive: true,
    subcategories: [
      { id: 'sub-mug-normal', slug: 'normal-mug', name: 'Normal Mug', isActive: true, sortOrder: 1 },
      { id: 'sub-mug-magic', slug: 'magic-mug', name: 'Magic Mug', isActive: true, sortOrder: 2 },
      { id: 'sub-mug-photo', slug: 'photo-mug', name: 'Photo Mug', isActive: true, sortOrder: 3 },
      { id: 'sub-mug-couple', slug: 'couple-mug', name: 'Couple Mug', isActive: true, sortOrder: 4 },
      { id: 'sub-mug-name', slug: 'name-printed', name: 'Name Printed', isActive: true, sortOrder: 5 },
      { id: 'sub-mug-color', slug: 'color-changing', name: 'Color Changing', isActive: true, sortOrder: 6 },
    ],
  },
  {
    id: 'cat-tshirt-prints',
    slug: 't-shirt-prints',
    name: 'T-shirt Prints',
    description:
      'Custom printed T-shirts in Regular, Infinity, Leather Print, Couple, Name, Oversized, and Polo styles.',
    imageUrl: '/assets/aistudio/Tropical_Sunset_T-Shirt_on_Golden_Display_cf5d3e8e.webp',
    sortOrder: 4,
    isActive: true,
    subcategories: [
      { id: 'sub-tshirt-regular', slug: 'regular', name: 'Regular', isActive: true, sortOrder: 1 },
      { id: 'sub-tshirt-infinity', slug: 'infinity', name: 'Infinity', isActive: true, sortOrder: 2 },
      { id: 'sub-tshirt-leather', slug: 'leather-print', name: 'Leather Print', isActive: true, sortOrder: 3 },
      { id: 'sub-tshirt-couple', slug: 'couple', name: 'Couple', isActive: true, sortOrder: 4 },
      { id: 'sub-tshirt-name', slug: 'name', name: 'Name', isActive: true, sortOrder: 5 },
      { id: 'sub-tshirt-oversized', slug: 'oversized', name: 'Oversized', isActive: true, sortOrder: 6 },
      { id: 'sub-tshirt-polo', slug: 'polo', name: 'Polo', isActive: true, sortOrder: 7 },
    ],
  },
  {
    id: 'cat-home-decor',
    slug: 'home-decor',
    name: 'Home Decor',
    description: 'Custom wall clocks, tabletop nameplates, photo keepsakes, and home decor accents.',
    imageUrl: '/assets/aistudio/Warm_Buddha_Moonlight_Decor_Display_c24a114f.webp',
    sortOrder: 5,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-hand-made',
    slug: 'hand-made',
    name: 'Hand Made',
    description: 'Artisan explosion boxes, scrapbook albums, and handcrafted personalized keepsakes.',
    imageUrl: '/assets/images/category_handmade_gift_1795289475494.webp',
    sortOrder: 6,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-keychain',
    slug: 'keychain',
    name: 'KeyChain',
    description: 'Engraved metal, acrylic photo, and wooden monogram keychains.',
    imageUrl: '/assets/aistudio/Golden_Pedestal_Keychain_Collection_b507d441.webp',
    sortOrder: 7,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-gifts-bag-box',
    slug: 'gifts-bag-box',
    name: 'Gifts Bag + Box',
    description: 'Signature rigid presentation gift boxes, hampers, and boutique ribbon gift bags.',
    imageUrl: '/assets/aistudio/Luxury_Purple_Valentine_Gift_Hamper_7db1384e.webp',
    sortOrder: 8,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-led-lighting',
    slug: 'led-lighting',
    name: 'LED Lighting',
    description: 'Custom 3D heart photo lamps, moon lamps, and warm acrylic bedside keepsakes.',
    imageUrl: '/assets/aistudio/Romantic_Moonlight_Couple_Lamp_Gift_Set_a4d8a6f1.webp',
    sortOrder: 9,
    isActive: true,
    subcategories: [],
  },
  {
    id: 'cat-pvc-card',
    slug: 'pvc-card',
    name: 'PVC Card',
    description: 'Custom printed glossy PVC photo cards, wallet keepsake cards, and personalized ID cards.',
    imageUrl: '/assets/images/category_pvc_card_1795608982570.webp',
    sortOrder: 10,
    isActive: true,
    subcategories: [],
  },
];

const DEFAULT_GIFT_WRAP_CONFIG = {
  globallyEnabled: true,
  defaultChargeInr: 79,
  maxMessageLength: 220,
  styles: [
    {
      id: 'wrap-lavender-silk',
      name: 'Royal Lavender Silk',
      description: 'Matte lavender boutique wrap tied with deep purple satin ribbon and wax seal.',
      chargeInr: 79,
      accentColorHex: '#6A11CB',
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'wrap-rose-ribbon',
      name: 'Rose Pink Celebration',
      description: 'Pearl white textured paper layered with vibrant pink silk bow and message card.',
      chargeInr: 99,
      accentColorHex: '#FF4D8D',
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'wrap-white-pearl',
      name: 'Minimal Pearl White',
      description: 'Crisp cotton-finish white wrap with soft lavender cord and handwritten tag.',
      chargeInr: 59,
      accentColorHex: '#EBD8FF',
      isActive: true,
      sortOrder: 3,
    },
    {
      id: 'wrap-festive-foil',
      name: 'Festive Keepsake Foil',
      description: 'Heavyweight blush-lavender celebration wrap with shimmer bow for milestones.',
      chargeInr: 129,
      accentColorHex: '#9333EA',
      isActive: true,
      sortOrder: 4,
    },
  ],
};

const DEFAULT_STORE_SETTINGS = {
  storeName: 'GiftKart',
  tagline: 'Har Gift Mein Ek Kahani.',
  logoUrl: '',
  maintenanceMode: false,
  currencyCode: 'INR',
  currencySymbol: '₹',
  supportEmail: 'hello.giftkart@gmail.com',
  supportPhone: '+91 9239505791',
  contactVersion: 2,
  serviceCitiesSummary: 'Jalchak, West Bengal',
  deliveryZones: [
    {
      id: 'zone-jalchak',
      name: 'Jalchak',
      state: 'West Bengal',
      chargeInr: 49,
      freeDeliveryAboveInr: 999,
      estimatedDays: '1–2 business days',
      isActive: true,
    },
  ],
  banner: {
    enabled: true,
    headline: 'Har Gift Mein Ek Kahani.',
    subheadline: 'Personalized gifts crafted with love for Jalchak.',
    ctaLabel: 'Shop Now',
    ctaHref: '/shop',
  },
  heroSlides: [],
  announcement: {
    enabled: true,
    desktopText: 'Delivery in Jalchak • Custom Photo & Name Gifts Available',
    mobileText: 'Serving Jalchak • Personalized Gifts',
    showSupportLink: true,
    showTrackOrderLink: true,
  },
  newsletter: {
    enabled: true,
    heading: 'Stay Connected with GiftKart',
    description:
      'Get new personalized gift ideas, seasonal collections, and launch announcements for Jalchak.',
    buttonLabel: 'Subscribe',
  },
  pageContent: {
    aboutHeadline: 'Har Gift Mein Ek Kahani.',
    aboutStory:
      'GiftKart is an online personalized gift and accessories storefront crafted for Jalchak, West Bengal. Every mug, T-shirt print, illuminated photo frame, and boutique gift hamper is prepared with attention to personal memories.',
    customizationHeadline: 'How GiftKart Customization Works',
    customizationNote:
      'Select your preferred product variant, add your custom name, date, or dedication note, and attach a clear photo preview. Optional boutique gift wrapping and personal message cards can be configured directly in your Gift Bag.',
  },
  socialLinks: {
    instagram: 'https://www.instagram.com/giftkart.online',
    facebook: 'https://www.facebook.com/share/18v7Ev2crP/',
    whatsapp: 'https://wa.me/919239505791',
    youtube: '',
  },
  seo: {
    title: 'GiftKart — Har Gift Mein Ek Kahani | Personalized Gift Store',
    description:
      'Shop personalized photo frames, custom coffee mugs, T-shirt prints, LED lighting, handmade gifts, and gift hampers in Jalchak, West Bengal.',
  },
  policies: {
    privacyPolicy:
      'GiftKart collects only the information required to process, personalize, and deliver your orders (such as your name, contact number, email address, delivery address, and uploaded customization photos). Your data is never sold to third parties.',
    termsAndConditions:
      'All customized gift items are produced specifically according to the text, photos, and options submitted at checkout. Please review spelling and image clarity carefully before placing your order.',
    refundPolicy:
      'Non-customized, unused products in original packaging are eligible for return or refund within 7 days of delivery. Personalized or customized items containing customer-uploaded photos, names, or custom text are strictly non-returnable and non-refundable unless damaged on arrival.',
  },
  footerContent: {
    description:
      'Personalized photo frames, custom coffee mugs, printed T-shirts, handmade keepsakes, and curated gift boxes delivered across Jalchak.',
    copyrightText: '© 2026 GiftKart. All rights reserved.',
  },
};

function createDefaultStore(): StoreDatabase {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    categories: DEFAULT_CATEGORIES,
    products: [],
    storeSettings: DEFAULT_STORE_SETTINGS,
    giftWrapConfig: DEFAULT_GIFT_WRAP_CONFIG,
    coupons: [],
    orders: [],
    registeredCustomers: [],
    productReviews: [],
    newsletterSubscribers: [],
    adminActivityLogs: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function atomicWriteJson(filePath: string, payload: unknown): void {
  ensureDataDir();
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

function loadStoreFromDisk(): StoreDatabase {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    const initial = createDefaultStore();
    atomicWriteJson(STORE_FILE, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
    const defaults = createDefaultStore();
    const mergedSettings: Record<string, unknown> =
      parsed.storeSettings && typeof parsed.storeSettings === 'object'
        ? { ...defaults.storeSettings, ...parsed.storeSettings }
        : { ...defaults.storeSettings };

    const existingContactVersion =
      typeof mergedSettings.contactVersion === 'number'
        ? mergedSettings.contactVersion
        : 0;
    let migratedOnDisk = false;
    if (existingContactVersion < 2) {
      mergedSettings.supportEmail = DEFAULT_STORE_SETTINGS.supportEmail;
      mergedSettings.supportPhone = DEFAULT_STORE_SETTINGS.supportPhone;
      mergedSettings.contactVersion = 2;
      const existingSocial =
        mergedSettings.socialLinks && typeof mergedSettings.socialLinks === 'object'
          ? (mergedSettings.socialLinks as Record<string, unknown>)
          : {};
      mergedSettings.socialLinks = {
        ...DEFAULT_STORE_SETTINGS.socialLinks,
        ...existingSocial,
        whatsapp: DEFAULT_STORE_SETTINGS.socialLinks.whatsapp,
      };
      migratedOnDisk = true;
    }

    const loaded: StoreDatabase = {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : defaults.updatedAt,
      categories: Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : defaults.categories,
      products: Array.isArray(parsed.products) ? parsed.products : [],
      storeSettings: mergedSettings,
      giftWrapConfig:
        parsed.giftWrapConfig && typeof parsed.giftWrapConfig === 'object'
          ? { ...defaults.giftWrapConfig, ...parsed.giftWrapConfig }
          : defaults.giftWrapConfig,
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      registeredCustomers: Array.isArray(parsed.registeredCustomers)
        ? parsed.registeredCustomers
        : [],
      productReviews: Array.isArray(parsed.productReviews) ? parsed.productReviews : [],
      newsletterSubscribers: Array.isArray(parsed.newsletterSubscribers)
        ? parsed.newsletterSubscribers
        : [],
      adminActivityLogs: Array.isArray(parsed.adminActivityLogs) ? parsed.adminActivityLogs : [],
    };
    if (migratedOnDisk) {
      loaded.version += 1;
      loaded.updatedAt = new Date().toISOString();
      atomicWriteJson(STORE_FILE, loaded);
    }
    return loaded;
  } catch (err) {
    console.error('[GiftKart Server] Failed to parse store file, initializing clean store:', err);
    const initial = createDefaultStore();
    atomicWriteJson(STORE_FILE, initial);
    return initial;
  }
}

function loadAuthRecord(): AdminAuthRecord | null {
  ensureDataDir();
  if (!fs.existsSync(AUTH_FILE)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthRecord>;
    if (
      parsed &&
      parsed.email === AUTHORIZED_ADMIN_EMAIL &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passcodeHash === 'string' &&
      parsed.passcodeHash.length > 0
    ) {
      return {
        email: parsed.email,
        displayName: parsed.displayName || 'GiftKart Store Admin',
        salt: parsed.salt,
        passcodeHash: parsed.passcodeHash,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveAuthRecord(record: AdminAuthRecord): void {
  atomicWriteJson(AUTH_FILE, record);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  const derived = crypto.scryptSync(password, saltHex, 64);
  return derived.toString('hex');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminPasscode(): string {
  return typeof process.env.ADMIN_PASSCODE === 'string' ? process.env.ADMIN_PASSCODE.trim() : '';
}

function signAdminToken(payload: AdminSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): AdminSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  if (!timingSafeStringEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminSessionPayload;
    if (
      !payload ||
      payload.email !== AUTHORIZED_ADMIN_EMAIL ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() ||
      revokedTokenIds.has(payload.jti)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice(7).trim() || null;
}

function signCustomerToken(payload: CustomerSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', CUSTOMER_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `cust.${encoded}.${sig}`;
}

function verifyCustomerToken(token: string): CustomerSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'cust') return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', CUSTOMER_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as CustomerSessionPayload;
    if (
      !payload ||
      typeof payload.customerId !== 'string' ||
      !payload.customerId.trim() ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() ||
      revokedTokenIds.has(payload.jti)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function resolveRequestAuth(req: Request): {
  admin: AdminSessionPayload | null;
  customer: CustomerSessionPayload | null;
} {
  const token = extractBearerToken(req);
  if (!token) {
    return { admin: null, customer: null };
  }
  if (token.startsWith('cust.')) {
    return { admin: null, customer: verifyCustomerToken(token) };
  }
  return { admin: verifyAdminToken(token), customer: null };
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const first = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : '';
  return (first || req.ip || req.socket?.remoteAddress || 'unknown').trim().slice(0, 80);
}

function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  errorMessage: string;
}) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (buckets.get(ip) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= options.maxRequests) {
      buckets.set(ip, recent);
      const retryAfterSec = Math.max(1, Math.ceil(options.windowMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.errorMessage });
      return;
    }
    recent.push(now);
    buckets.set(ip, recent);
    if (buckets.size > 2000) {
      for (const [k, timestamps] of buckets.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }
    next();
  };
}

function roundInrServer(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

function maskCustomerName(rawName: unknown): string {
  const parts = String(rawName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'GiftKart Customer';
  return parts
    .map((part, idx) => (idx === 0 ? `${part.slice(0, 2)}${part.length > 2 ? '***' : ''}` : `${part[0]}***`))
    .join(' ');
}

function buildRedactedPublicTrackingOrder(order: Record<string, unknown>): Record<string, unknown> {
  const rawCust =
    order.customer && typeof order.customer === 'object'
      ? (order.customer as Record<string, unknown>)
      : {};
  const rawShip =
    order.shippingDetails && typeof order.shippingDetails === 'object'
      ? (order.shippingDetails as Record<string, unknown>)
      : {};
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    mode: order.mode,
    customer: {
      fullName: maskCustomerName(rawCust.fullName),
      email: '',
      phone: '',
      addressLine1: '',
      addressLine2: '',
      city: String(rawCust.city || ''),
      state: String(rawCust.state || ''),
      pincode: String(rawCust.pincode || ''),
    },
    items: Array.isArray(order.items) ? order.items : [],
    giftWrap: order.giftWrap,
    subtotalInr: order.subtotalInr,
    originalSubtotalInr: order.originalSubtotalInr,
    productDiscountInr: order.productDiscountInr,
    couponDiscountInr: order.couponDiscountInr,
    giftWrapChargeInr: order.giftWrapChargeInr,
    discountInr: order.discountInr,
    deliveryChargeInr: order.deliveryChargeInr,
    grandTotalInr: order.grandTotalInr,
    couponCode: order.couponCode,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentGatewayStatus: order.paymentGatewayStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    shippingDetails: {
      courierName: rawShip.courierName,
      trackingId: rawShip.trackingId,
      shippedDate: rawShip.shippedDate,
      expectedDeliveryDate: rawShip.expectedDeliveryDate,
      outForDeliveryDate: rawShip.outForDeliveryDate,
      deliveredAt: rawShip.deliveredAt,
    },
    statusHistory: Array.isArray(order.statusHistory) ? order.statusHistory : [],
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    piiRedacted: true,
  };
}

function buildAdminSessionResponse(payload: AdminSessionPayload) {
  return {
    id: 'admin-giftkart-primary',
    email: AUTHORIZED_ADMIN_EMAIL,
    displayName: payload.displayName || 'GiftKart Store Admin',
    role: 'SINGLE_ADMIN' as const,
    securityDisclaimer: ADMIN_SECURITY_NOTE,
    signedInAt: payload.signedInAt,
  };
}

function sanitizeHrefOrImage(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (/^(javascript|vbscript):/i.test(trimmed)) {
    return '';
  }
  if (/^data:/i.test(trimmed) && !/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(trimmed)) {
    return '';
  }
  return value;
}

function sanitizeDeepStrings(input: unknown): unknown {
  if (typeof input === 'string') {
    return sanitizeHrefOrImage(input);
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeDeepStrings(item));
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      out[k] = sanitizeDeepStrings(v);
    }
    return out;
  }
  return input;
}

function buildCustomerId(email: string): string {
  const clean = email.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return `GK-CUST-${clean.slice(0, 12).toUpperCase() || Date.now().toString(36).toUpperCase()}`;
}

function generateOrderNumber(sequence: number): string {
  const year = new Date().getFullYear();
  return `GK-${year}-${String(sequence).padStart(4, '0')}`;
}

let storeDb: StoreDatabase = loadStoreFromDisk();

// Real-time Server-Sent Events clients connected across all devices (mobile + desktop)
const sseClients = new Set<Response>();

function broadcastStoreUpdate(topics: string[]): void {
  const message = JSON.stringify({
    type: 'store:updated',
    topics,
    version: storeDb.version,
    updatedAt: storeDb.updatedAt,
  });
  const frame = `data: ${message}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  customerAccountId?: string;
  customerEmail?: string;
  userAgent?: string;
  createdAt: string;
  updatedAt: string;
}

interface PushDatabase {
  vapidPublicKey: string;
  vapidPrivateKey: string;
  subscriptions: StoredPushSubscription[];
}

function isSafePushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^127\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeSafeRelativePath(rawUrl: unknown): string {
  const str = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (str.startsWith('/') && !str.startsWith('//') && !/^\/\\/.test(str)) {
    return str.slice(0, 200);
  }
  return '/';
}

function loadPushDatabase(): PushDatabase {
  let existing: Partial<PushDatabase> | null = null;
  try {
    if (fs.existsSync(PUSH_FILE)) {
      const raw = fs.readFileSync(PUSH_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PushDatabase>;
      if (parsed && typeof parsed === 'object') {
        existing = parsed;
      }
    }
  } catch {
    existing = null;
  }

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();

  let vapidPublicKey = envPub || (typeof existing?.vapidPublicKey === 'string' ? existing.vapidPublicKey : '');
  let vapidPrivateKey = envPriv || (typeof existing?.vapidPrivateKey === 'string' ? existing.vapidPrivateKey : '');
  let needsSave = false;

  if (!vapidPublicKey || !vapidPrivateKey) {
    const generated = webpush.generateVAPIDKeys();
    vapidPublicKey = generated.publicKey;
    vapidPrivateKey = generated.privateKey;
    needsSave = true;
  }

  const subscriptions = Array.isArray(existing?.subscriptions)
    ? existing.subscriptions.filter(
        (sub): sub is StoredPushSubscription =>
          Boolean(sub) &&
          typeof sub.endpoint === 'string' &&
          isSafePushEndpoint(sub.endpoint) &&
          Boolean(sub.keys?.p256dh) &&
          Boolean(sub.keys?.auth)
      )
    : [];

  const db: PushDatabase = {
    vapidPublicKey,
    vapidPrivateKey,
    subscriptions,
  };

  if (needsSave || !fs.existsSync(PUSH_FILE)) {
    atomicWriteJson(PUSH_FILE, db);
  }

  const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:hello.giftkart@gmail.com').trim();
  try {
    webpush.setVapidDetails(vapidSubject, db.vapidPublicKey, db.vapidPrivateKey);
  } catch {
    // Regenerate cleanly if malformed env/disk key exists
    const fresh = webpush.generateVAPIDKeys();
    db.vapidPublicKey = fresh.publicKey;
    db.vapidPrivateKey = fresh.privateKey;
    atomicWriteJson(PUSH_FILE, db);
    webpush.setVapidDetails(vapidSubject, db.vapidPublicKey, db.vapidPrivateKey);
  }

  return db;
}

const pushDb: PushDatabase = loadPushDatabase();

interface OutgoingPushPayload {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  sentAt: string;
  customerAccountId?: string;
  customerEmail?: string;
}

function broadcastLivePushSse(payload: OutgoingPushPayload): void {
  const message = JSON.stringify({
    type: 'push:notification',
    notification: payload,
  });
  const frame = `data: ${message}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function dispatchWebPushAlert(
  input: {
    id?: string;
    title: string;
    body: string;
    url?: string;
    tag?: string;
    customerAccountId?: string;
    customerEmail?: string;
  },
  targetCustomerOnly = false
): Promise<{ totalDevices: number; delivered: number; removedExpired: number }> {
  const now = new Date().toISOString();
  const payload: OutgoingPushPayload = {
    id: input.id || `push-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim().slice(0, 110) || 'GiftKart Update',
    body: input.body.trim().slice(0, 320) || 'You have a new update from GiftKart.',
    url: sanitizeSafeRelativePath(input.url),
    tag: input.tag || `giftkart-${Date.now()}`,
    sentAt: now,
    customerAccountId: input.customerAccountId,
    customerEmail: input.customerEmail?.trim().toLowerCase(),
  };

  // Broadcast over public SSE ONLY for store-wide public notifications (never leak customer-targeted PII)
  if (!targetCustomerOnly && !payload.customerAccountId && !payload.customerEmail) {
    broadcastLivePushSse(payload);
  }

  const normalizedEmail = (input.customerEmail || '').trim().toLowerCase();
  const targetAccountId = (input.customerAccountId || '').trim();

  const matchingSubs = targetCustomerOnly
    ? pushDb.subscriptions.filter(
        (sub) =>
          (targetAccountId && sub.customerAccountId === targetAccountId) ||
          (normalizedEmail && (sub.customerEmail || '').toLowerCase() === normalizedEmail)
      )
    : pushDb.subscriptions;

  if (matchingSubs.length === 0) {
    return { totalDevices: 0, delivered: 0, removedExpired: 0 };
  }

  const wirePayload = JSON.stringify({
    id: payload.id,
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
    icon: '/icons/icon-192x192.png?v=2',
    badge: '/icons/icon-192x192.png?v=2',
  });

  const expiredEndpoints = new Set<string>();
  let delivered = 0;

  await Promise.all(
    matchingSubs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          wirePayload,
          { TTL: 60 * 60 * 12, urgency: 'high' }
        );
        delivered += 1;
      } catch (err: unknown) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.size > 0) {
    pushDb.subscriptions = pushDb.subscriptions.filter(
      (sub) => !expiredEndpoints.has(sub.endpoint)
    );
    atomicWriteJson(PUSH_FILE, pushDb);
  }

  return {
    totalDevices: matchingSubs.length,
    delivered,
    removedExpired: expiredEndpoints.size,
  };
}

function commitStoreChange(topics: string[]): void {
  storeDb.version += 1;
  storeDb.updatedAt = new Date().toISOString();
  atomicWriteJson(STORE_FILE, storeDb);
  broadcastStoreUpdate(topics);
}

function appendAdminLog(action: string, target: string, actorEmail = AUTHORIZED_ADMIN_EMAIL): void {
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    target,
    actorEmail,
    timestamp: new Date().toISOString(),
  };
  storeDb.adminActivityLogs = [entry, ...storeDb.adminActivityLogs].slice(0, 60);
  commitStoreChange(['activity']);
}

function upsertCustomerRecord(input: {
  id?: string;
  fullName: string;
  email: string;
  phone: string;
  defaultCity?: string;
}): Record<string, unknown> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanPhone = input.phone.trim();
  const cleanName = input.fullName.trim();
  const now = new Date().toISOString();

  const existingIdx = storeDb.registeredCustomers.findIndex(
    (c) =>
      (input.id && c.id === input.id) ||
      (normalizedEmail && String(c.email ?? '').toLowerCase() === normalizedEmail)
  );

  if (existingIdx >= 0) {
    const existing = storeDb.registeredCustomers[existingIdx];
    const updated = {
      ...existing,
      fullName: cleanName || existing.fullName,
      phone: cleanPhone || existing.phone,
      defaultCity: input.defaultCity?.trim() || existing.defaultCity || 'Jalchak',
      updatedAt: now,
    };
    storeDb.registeredCustomers[existingIdx] = updated;
    return updated;
  }

  const created = {
    id: input.id || buildCustomerId(normalizedEmail || cleanPhone),
    fullName: cleanName || 'Customer',
    email: normalizedEmail,
    phone: cleanPhone,
    defaultCity: input.defaultCity?.trim() || 'Jalchak',
    status: 'ACTIVE',
    registeredAt: now,
    updatedAt: now,
  };
  storeDb.registeredCustomers = [created, ...storeDb.registeredCustomers];
  return created;
}

interface AuthedRequest extends Request {
  adminPayload?: AdminSessionPayload;
}

function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin sign-in required. Please log in again.' });
    return;
  }
  const payload = verifyAdminToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
    return;
  }
  req.adminPayload = payload;
  next();
}

const COLLECTION_TOPICS: Record<string, { topic: string; expectArray: boolean }> = {
  categories: { topic: 'catalog', expectArray: true },
  products: { topic: 'catalog', expectArray: true },
  storeSettings: { topic: 'settings', expectArray: false },
  giftWrapConfig: { topic: 'giftWrap', expectArray: false },
  coupons: { topic: 'coupons', expectArray: true },
  orders: { topic: 'orders', expectArray: true },
  registeredCustomers: { topic: 'customers', expectArray: true },
  productReviews: { topic: 'community', expectArray: true },
  newsletterSubscribers: { topic: 'community', expectArray: true },
  adminActivityLogs: { topic: 'activity', expectArray: true },
};

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global iframe-safe security headers (preserves AI Studio iframe preview & OAuth popups)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  // Scoped JSON payload limits: 12MB ONLY for authenticated admin collection saves, 2MB everywhere else
  const adminCollectionJsonParser = express.json({ limit: '12mb' });
  const defaultJsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.method === 'PUT' && req.path.startsWith('/api/admin/store/')) {
      adminCollectionJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  const adminAuthRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 8,
    errorMessage: 'Too many admin authentication attempts. Please wait 15 minutes and try again.',
  });
  const publicOrderRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    errorMessage: 'Too many order requests. Please wait a few minutes and try again.',
  });
  const publicTrackRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 30,
    errorMessage: 'Too many order tracking lookups. Please wait a moment and try again.',
  });
  const publicWriteRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    errorMessage: 'Too many requests. Please slow down and try again shortly.',
  });

  // Prevent browser/proxy caching of dynamic API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-GiftKart-Backend', '1');
    next();
  });

  // =========================================================================
  // 1. REAL-TIME LIVE SYNC STREAM (SSE — Desktop & Mobile Stay In Sync)
  // =========================================================================
  app.get('/api/store/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const initPayload = JSON.stringify({
      type: 'connected',
      version: storeDb.version,
      updatedAt: storeDb.updatedAt,
    });
    res.write(`data: ${initPayload}\n\n`);

    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // =========================================================================
  // 2. PUBLIC STOREFRONT DATA (Banners, Products, Categories, Offers, Reviews)
  // =========================================================================
  app.get('/api/store/public', (_req, res) => {
    res.json({
      version: storeDb.version,
      updatedAt: storeDb.updatedAt,
      data: {
        categories: storeDb.categories,
        products: storeDb.products,
        storeSettings: storeDb.storeSettings,
        giftWrapConfig: storeDb.giftWrapConfig,
        coupons: storeDb.coupons,
        productReviews: storeDb.productReviews,
      },
    });
  });

  // =========================================================================
  // 3. PUBLIC CUSTOMER ACTIONS (Sign-In, Order Placement, Track, Cancel, Reviews)
  // =========================================================================
  app.get('/api/public/customers/status', (req, res) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) {
      res.json({ blocked: false });
      return;
    }
    const found = storeDb.registeredCustomers.find(
      (c) => String(c.email || '').toLowerCase() === email
    );
    res.json({ blocked: found?.status === 'BLOCKED' });
  });

  app.post('/api/public/customers/signin', publicWriteRateLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const fullName = String(body?.fullName || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const defaultCity = String(body?.defaultCity || 'Jalchak').trim();

    if (!fullName || !email) {
      res.status(400).json({ error: 'Please provide your full name and email address.' });
      return;
    }

    const existing = storeDb.registeredCustomers.find(
      (c) => String(c.email || '').toLowerCase() === email
    );
    if (existing?.status === 'BLOCKED') {
      res.status(403).json({
        error:
          'This customer account has been blocked by the store administrator. Please contact support.',
      });
      return;
    }

    const synced = upsertCustomerRecord({
      id: typeof existing?.id === 'string' ? existing.id : undefined,
      fullName,
      email,
      phone,
      defaultCity,
    });
    commitStoreChange(['customers']);

    const customerToken = signCustomerToken({
      jti: crypto.randomBytes(16).toString('hex'),
      customerId: String(synced.id || ''),
      email: String(synced.email || email).toLowerCase(),
      exp: Date.now() + CUSTOMER_TOKEN_TTL_MS,
    });

    res.json({
      customerToken,
      account: {
        id: synced.id,
        fullName: synced.fullName,
        email: synced.email,
        phone: synced.phone,
        defaultCity: synced.defaultCity,
        isDemoMode: false,
        signedInAt: new Date().toISOString(),
      },
    });
  });

  app.post('/api/public/orders', publicOrderRateLimiter, (req, res) => {
    const auth = resolveRequestAuth(req);
    const input = sanitizeDeepStrings(req.body) as Record<string, unknown>;
    const customer = (input?.customer || {}) as Record<string, unknown>;
    const items = Array.isArray(input?.items) ? (input.items as Record<string, unknown>[]) : [];
    const giftWrap = (input?.giftWrap || {}) as Record<string, unknown>;

    const customerEmail = String(customer.email || '').trim().toLowerCase();
    const customerName = String(customer.fullName || '').trim();
    const customerPhone = String(customer.phone || '').trim();

    if (!auth.customer && !auth.admin) {
      res.status(401).json({ error: 'Please log in to your GiftKart account to place an order.' });
      return;
    }

    const customerAccountId = auth.customer
      ? auth.customer.customerId
      : typeof input.customerAccountId === 'string'
        ? input.customerAccountId.trim()
        : '';

    if (!customerAccountId) {
      res.status(401).json({ error: 'Please log in to your GiftKart account to place an order.' });
      return;
    }

    if (!customerName || !customerPhone || items.length === 0 || items.length > 50) {
      res.status(400).json({ error: 'Order requires customer name, phone, and at least one item.' });
      return;
    }

    const existingCustomer = storeDb.registeredCustomers.find(
      (c) =>
        c.id === customerAccountId ||
        (auth.customer?.email && String(c.email || '').toLowerCase() === auth.customer.email)
    );
    if (!existingCustomer) {
      res.status(401).json({ error: 'Please log in to your GiftKart account to place an order.' });
      return;
    }
    if (existingCustomer.status === 'BLOCKED') {
      res.status(403).json({
        error: 'Your account has been restricted by the administrator and cannot place new orders.',
      });
      return;
    }

    const authoritativeEmail = String(existingCustomer.email || auth.customer?.email || customerEmail)
      .trim()
      .toLowerCase();

    const syncedCustomer = upsertCustomerRecord({
      id: String(existingCustomer.id || customerAccountId),
      fullName: customerName,
      email: authoritativeEmail,
      phone: customerPhone,
      defaultCity: String(customer.city || 'Jalchak'),
    });

    // Authoritative server-side pricing & discount recalculation from storeDb.products
    const productById = new Map<string, Record<string, unknown>>();
    for (const rawProduct of storeDb.products) {
      if (rawProduct && typeof rawProduct === 'object') {
        const prod = rawProduct as Record<string, unknown>;
        const pid = String(prod.id || '').trim();
        if (pid) productById.set(pid, prod);
      }
    }

    const frozenItems: Record<string, unknown>[] = [];
    let originalSubtotalInr = 0;
    let sellingSubtotalInr = 0;

    for (const item of items) {
      const productId = String(item.productId || '').trim();
      const qty = Math.min(99, Math.max(1, Math.floor(Number(item.quantity) || 1)));
      const catalogProduct = productById.get(productId);

      if (!catalogProduct || catalogProduct.isActive === false) {
        res.status(400).json({
          error: `Product "${String(item.productNameSnapshot || productId || 'Item')}" is no longer available.`,
        });
        return;
      }

      const sellingUnitPriceInr = roundInrServer(catalogProduct.priceInr);
      const rawCompareAt = roundInrServer(catalogProduct.compareAtPriceInr);
      const hasDiscount = rawCompareAt > sellingUnitPriceInr && sellingUnitPriceInr > 0;
      const originalUnitPriceInr = hasDiscount ? rawCompareAt : sellingUnitPriceInr;
      const discountPercent = hasDiscount
        ? Math.round(((originalUnitPriceInr - sellingUnitPriceInr) / originalUnitPriceInr) * 100)
        : 0;
      const lineOriginalTotalInr = roundInrServer(originalUnitPriceInr * qty);
      const lineSellingTotalInr = roundInrServer(sellingUnitPriceInr * qty);
      const lineDiscountInr = Math.max(0, lineOriginalTotalInr - lineSellingTotalInr);

      originalSubtotalInr += lineOriginalTotalInr;
      sellingSubtotalInr += lineSellingTotalInr;

      const productImages = Array.isArray(catalogProduct.images) ? catalogProduct.images : [];
      frozenItems.push({
        productId,
        productNameSnapshot: String(catalogProduct.name || item.productNameSnapshot || 'Gift Item'),
        productSkuSnapshot: String(catalogProduct.sku || item.productSkuSnapshot || ''),
        unitPriceInrSnapshot: sellingUnitPriceInr,
        ...(hasDiscount
          ? {
              originalUnitPriceInrSnapshot: originalUnitPriceInr,
              discountPercentSnapshot: discountPercent,
              discountAmountInrSnapshot: lineDiscountInr,
            }
          : {}),
        quantity: qty,
        lineTotalInr: lineSellingTotalInr,
        selectedVariants:
          item.selectedVariants && typeof item.selectedVariants === 'object'
            ? item.selectedVariants
            : {},
        personalizationDetails: item.personalizationDetails,
        customPhotoFileName: item.customPhotoFileName,
        imageSnapshot:
          typeof productImages[0] === 'string' && productImages[0]
            ? productImages[0]
            : item.imageSnapshot,
      });
    }

    const productDiscountInr = Math.max(0, originalSubtotalInr - sellingSubtotalInr);

    // Authoritative coupon validation against storeDb.coupons
    const rawCouponCode =
      typeof input.couponCode === 'string' ? input.couponCode.trim().toUpperCase() : '';
    let couponDiscountInr = 0;
    let verifiedCouponCode: string | undefined;

    if (rawCouponCode) {
      const matchedCoupon = storeDb.coupons.find((raw) => {
        if (!raw || typeof raw !== 'object') return false;
        const c = raw as Record<string, unknown>;
        return String(c.code || '').trim().toUpperCase() === rawCouponCode;
      }) as Record<string, unknown> | undefined;

      if (matchedCoupon && matchedCoupon.isActive !== false) {
        const nowMs = Date.now();
        const startsAtMs = matchedCoupon.startsAt ? Date.parse(String(matchedCoupon.startsAt)) : NaN;
        const expiresAtMs = matchedCoupon.expiresAt
          ? Date.parse(String(matchedCoupon.expiresAt))
          : NaN;
        const minOrderInr = roundInrServer(matchedCoupon.minOrderInr);
        const withinDates =
          (Number.isNaN(startsAtMs) || nowMs >= startsAtMs) &&
          (Number.isNaN(expiresAtMs) || nowMs <= expiresAtMs);

        if (withinDates && sellingSubtotalInr >= minOrderInr) {
          const couponType = String(matchedCoupon.type || '').toUpperCase();
          const couponVal = Number(matchedCoupon.value) || 0;
          let computed = 0;
          if (couponType === 'PERCENT') {
            computed = Math.round((sellingSubtotalInr * Math.min(100, Math.max(0, couponVal))) / 100);
            const maxCap = roundInrServer(matchedCoupon.maxDiscountInr);
            if (maxCap > 0) {
              computed = Math.min(computed, maxCap);
            }
          } else if (couponType === 'FLAT') {
            computed = roundInrServer(couponVal);
          }
          couponDiscountInr = Math.min(sellingSubtotalInr, Math.max(0, computed));
          if (couponDiscountInr > 0) {
            verifiedCouponCode = rawCouponCode;
          }
        }
      }
    }

    // Authoritative gift wrap charge from storeDb.giftWrapConfig
    const wrapConfig = storeDb.giftWrapConfig as Record<string, unknown>;
    const wrapStyles = Array.isArray(wrapConfig?.styles)
      ? (wrapConfig.styles as Array<Record<string, unknown>>)
      : [];
    const wrapEnabled = Boolean(giftWrap.enabled) && wrapConfig?.globallyEnabled !== false;
    let wrapCharge = 0;
    let resolvedStyleId: unknown = undefined;
    let resolvedStyleName: unknown = undefined;
    if (wrapEnabled) {
      const requestedStyleId = String(giftWrap.styleId || '').trim();
      const matchedStyle =
        wrapStyles.find((s) => String(s.id || '') === requestedStyleId && s.isActive !== false) ??
        wrapStyles.find((s) => s.isActive !== false);
      if (matchedStyle) {
        wrapCharge = roundInrServer(matchedStyle.chargeInr);
        resolvedStyleId = matchedStyle.id;
        resolvedStyleName = matchedStyle.name;
      } else {
        wrapCharge = roundInrServer(wrapConfig?.defaultChargeInr ?? 0);
      }
    }

    const frozenGiftWrap = {
      enabled: wrapEnabled,
      styleId: resolvedStyleId,
      styleNameSnapshot: resolvedStyleName,
      chargeInrSnapshot: wrapCharge,
      recipientName: wrapEnabled ? giftWrap.recipientName : undefined,
      giftMessage: wrapEnabled ? giftWrap.giftMessage : undefined,
    };

    // Authoritative delivery charge from storeDb.storeSettings.deliveryZones
    const deliveryZones = Array.isArray(storeDb.storeSettings?.deliveryZones)
      ? (storeDb.storeSettings.deliveryZones as Array<Record<string, unknown>>)
      : [];
    const requestedCity = String(customer.city || '').trim().toLowerCase();
    const matchedZone =
      deliveryZones.find(
        (z) => z.isActive !== false && String(z.name || '').trim().toLowerCase() === requestedCity
      ) ?? deliveryZones.find((z) => z.isActive !== false);
    let deliveryChargeInr = 0;
    if (matchedZone) {
      const freeThreshold = roundInrServer(matchedZone.freeDeliveryAboveInr);
      const zoneCharge = roundInrServer(matchedZone.chargeInr);
      deliveryChargeInr =
        freeThreshold > 0 && sellingSubtotalInr >= freeThreshold ? 0 : zoneCharge;
    }

    const grandTotalInr = roundInrServer(
      Math.max(0, sellingSubtotalInr - couponDiscountInr) + wrapCharge + deliveryChargeInr
    );

    const now = new Date().toISOString();
    const sequence = storeDb.orders.length + 1;
    const orderNumber = generateOrderNumber(sequence);

    // Security rule: never allow client to forge PAID status while online gateway is unconnected
    const canonicalPaymentStatus = 'Unpaid';
    const paymentStatus = 'UNPAID';
    const orderId = `ord-${Date.now()}-${sequence}`;
    const initialNotifId = `notif-${Date.now()}-${sequence}`;
    const initialNotification = {
      id: initialNotifId,
      orderId,
      orderNumber,
      customerAccountId: syncedCustomer.id,
      customerEmail: authoritativeEmail,
      eventKey: 'STATUS:New Order',
      status: 'New Order',
      title: `Order ${orderNumber} • New Order`,
      message: 'Your GiftKart order has been received successfully.',
      sentAt: now,
      deliveryStatus: 'DELIVERED_TO_APP',
      triggeredBy: 'System',
    };

    const newOrder: Record<string, unknown> = {
      id: orderId,
      orderNumber,
      mode: 'LIVE_ORDER',
      customerAccountId: syncedCustomer.id,
      customer: {
        ...customer,
        email: authoritativeEmail,
      },
      items: frozenItems,
      giftWrap: frozenGiftWrap,
      subtotalInr: sellingSubtotalInr,
      ...(productDiscountInr > 0
        ? {
            originalSubtotalInr,
            productDiscountInr,
          }
        : {}),
      couponDiscountInr,
      giftWrapChargeInr: wrapCharge,
      discountInr: couponDiscountInr,
      deliveryChargeInr,
      grandTotalInr,
      couponCode: verifiedCouponCode,
      paymentMethod: String(input.paymentMethod || 'Cash on Delivery (COD)'),
      paymentStatus,
      paymentReference: `TXN-${orderNumber.replace(/[^A-Z0-9]/g, '')}`,
      paymentGatewayStatus: 'CASHFREE_NOT_CONNECTED',
      fulfillmentStatus: 'New Order',
      shippingDetails: {},
      paymentDetails: {
        status: canonicalPaymentStatus,
        collectedAmountInr: 0,
        note: 'Awaiting Cash on Delivery payment collection.',
      },
      paymentHistory: [],
      notifications: [initialNotification],
      statusHistory: [
        {
          id: `hist-${Date.now()}-1`,
          type: 'ORDER_CREATED',
          status: 'New Order',
          timestamp: now,
          note: 'Order placed by customer and received at GiftKart.',
          updatedBy: 'System',
        },
        {
          id: `hist-${Date.now()}-2`,
          type: 'NOTIFICATION_SENT',
          status: 'New Order',
          timestamp: now,
          note: initialNotification.message,
          updatedBy: 'System',
          metadataSummary: 'Automatic customer notification delivered to GiftKart App',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    storeDb.orders = [newOrder, ...storeDb.orders];
    commitStoreChange(['orders', 'customers']);
    res.status(201).json({ order: newOrder });
  });

  app.get('/api/public/orders/track', publicTrackRateLimiter, (req, res) => {
    const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
    if (!orderNumber) {
      res.json({ order: null });
      return;
    }
    const found =
      storeDb.orders.find((o) => String(o.orderNumber || '').toUpperCase() === orderNumber) ??
      null;
    if (!found) {
      res.json({ order: null });
      return;
    }
    const auth = resolveRequestAuth(req);
    const cust = (found.customer || {}) as Record<string, unknown>;
    const orderEmail = String(cust.email || '').trim().toLowerCase();
    const isOwner = Boolean(
      auth.customer &&
        (found.customerAccountId === auth.customer.customerId ||
          (orderEmail && orderEmail === auth.customer.email))
    );
    if (auth.admin || isOwner) {
      res.json({ order: found });
      return;
    }
    // Redact PII for unauthenticated guest tracking lookups
    res.json({ order: buildRedactedPublicTrackingOrder(found) });
  });

  app.get('/api/public/orders/customer', (req, res) => {
    const auth = resolveRequestAuth(req);
    if (!auth.customer && !auth.admin) {
      res.status(401).json({ error: 'Please sign in to view your orders.' });
      return;
    }

    const accountId = auth.customer
      ? auth.customer.customerId
      : String(req.query.accountId || '').trim();
    const email = auth.customer
      ? auth.customer.email
      : String(req.query.email || '').trim().toLowerCase();

    if (!accountId && !email) {
      res.json({ orders: [] });
      return;
    }
    const matching = storeDb.orders
      .filter((o) => {
        const cust = (o.customer || {}) as Record<string, unknown>;
        const orderEmail = String(cust.email || '').trim().toLowerCase();
        return (
          (accountId && o.customerAccountId === accountId) ||
          (email && orderEmail === email)
        );
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({ orders: matching });
  });

  app.get('/api/public/notifications/customer', (req, res) => {
    const auth = resolveRequestAuth(req);
    if (!auth.customer && !auth.admin) {
      res.status(401).json({ error: 'Please sign in to view your order notifications.' });
      return;
    }

    const accountId = auth.customer
      ? auth.customer.customerId
      : String(req.query.accountId || '').trim();
    const email = auth.customer
      ? auth.customer.email
      : String(req.query.email || '').trim().toLowerCase();

    if (!accountId && !email) {
      res.json({ notifications: [] });
      return;
    }
    const notifications: Record<string, unknown>[] = [];
    for (const order of storeDb.orders) {
      const cust = (order.customer || {}) as Record<string, unknown>;
      const orderEmail = String(cust.email || '').trim().toLowerCase();
      const matchesCustomer =
        (accountId && order.customerAccountId === accountId) ||
        (email && orderEmail === email);
      if (!matchesCustomer) continue;
      if (Array.isArray(order.notifications)) {
        for (const notif of order.notifications) {
          if (notif && typeof notif === 'object') {
            notifications.push(notif as Record<string, unknown>);
          }
        }
      }
    }
    notifications.sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')));
    res.json({ notifications });
  });

  app.post('/api/public/orders/:orderId/cancel', publicWriteRateLimiter, (req, res) => {
    const auth = resolveRequestAuth(req);
    if (!auth.customer && !auth.admin) {
      res.status(401).json({ error: 'Please sign in to cancel your order.' });
      return;
    }

    const orderId = String(req.params.orderId || '');
    const reason = String((req.body as Record<string, unknown>)?.reason || '').trim().slice(0, 300);

    const idx = storeDb.orders.findIndex((o) => o.id === orderId);
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const target = storeDb.orders[idx];
    const targetCust = (target.customer || {}) as Record<string, unknown>;
    const targetEmail = String(targetCust.email || '').trim().toLowerCase();

    if (auth.customer) {
      const ownsOrder =
        target.customerAccountId === auth.customer.customerId ||
        (targetEmail && targetEmail === auth.customer.email);
      if (!ownsOrder) {
        res.status(403).json({ error: 'You do not have permission to cancel this order.' });
        return;
      }
    }
    const currentStatus = String(target.fulfillmentStatus || '');
    if (
      currentStatus !== 'New Order' &&
      currentStatus !== 'New' &&
      currentStatus !== 'Demo Placed'
    ) {
      res.status(400).json({ error: 'Order cannot be cancelled once processing has started.' });
      return;
    }

    const now = new Date().toISOString();
    const existingHistory = Array.isArray(target.statusHistory) ? target.statusHistory : [];
    const existingNotifications = Array.isArray(target.notifications)
      ? (target.notifications as Record<string, unknown>[])
      : [];
    const hasCancelledNotif = existingNotifications.some(
      (n) => String(n.eventKey || '') === 'STATUS:Cancelled'
    );
    const cust = (target.customer || {}) as Record<string, unknown>;
    const cancelNotif = hasCancelledNotif
      ? null
      : {
          id: `notif-${Date.now()}-cancel`,
          orderId: String(target.id || ''),
          orderNumber: String(target.orderNumber || ''),
          customerAccountId: target.customerAccountId,
          customerEmail: String(cust.email || '').trim().toLowerCase(),
          eventKey: 'STATUS:Cancelled',
          status: 'Cancelled',
          title: `Order ${String(target.orderNumber || '')} • Cancelled`,
          message: 'Your order has been cancelled.',
          sentAt: now,
          deliveryStatus: 'DELIVERED_TO_APP',
          triggeredBy: 'Customer',
          customerNote: reason || undefined,
        };

    const updated = {
      ...target,
      fulfillmentStatus: 'Cancelled',
      notifications: cancelNotif ? [cancelNotif, ...existingNotifications] : existingNotifications,
      statusHistory: [
        ...existingHistory,
        {
          id: `hist-${Date.now()}-cancel`,
          type: 'CUSTOMER_ACTION',
          status: 'Cancelled',
          timestamp: now,
          note: reason || 'Cancelled by customer before processing.',
          updatedBy: 'Customer',
        },
        ...(cancelNotif
          ? [
              {
                id: `hist-${Date.now()}-cancel-notif`,
                type: 'NOTIFICATION_SENT',
                status: 'Cancelled',
                timestamp: now,
                note: cancelNotif.message,
                updatedBy: 'System',
                metadataSummary: 'Automatic customer notification delivered to GiftKart App',
              },
            ]
          : []),
      ],
      updatedAt: now,
    };
    storeDb.orders[idx] = updated;
    commitStoreChange(['orders']);
    res.json({ order: updated });
  });

  app.post('/api/public/newsletter', publicWriteRateLimiter, (req, res) => {
    const clean = String((req.body as Record<string, unknown>)?.email || '')
      .trim()
      .toLowerCase();
    if (!clean || !clean.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const existing = storeDb.newsletterSubscribers.find(
      (s) => String(s.email || '').toLowerCase() === clean
    );
    if (existing) {
      res.json({ added: false, subscriber: existing });
      return;
    }
    const subscriber = {
      id: `sub-${Date.now()}`,
      email: clean,
      subscribedAt: new Date().toISOString(),
    };
    storeDb.newsletterSubscribers = [subscriber, ...storeDb.newsletterSubscribers];
    commitStoreChange(['community']);
    res.status(201).json({ added: true, subscriber });
  });

  app.post('/api/public/reviews', publicWriteRateLimiter, (req, res) => {
    const auth = resolveRequestAuth(req);
    if (!auth.customer && !auth.admin) {
      res.status(401).json({ error: 'Please sign in to submit a verified review.' });
      return;
    }

    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const cleanText = (val: unknown, maxLen: number): string =>
      typeof val === 'string'
        ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen)
        : '';

    const productId = cleanText(rawBody.productId, 120);
    const orderId = cleanText(rawBody.orderId, 120);
    const customerId = auth.customer
      ? auth.customer.customerId
      : cleanText(rawBody.customerId, 120);
    const customerEmail = auth.customer
      ? auth.customer.email
      : cleanText(rawBody.customerEmail, 160).toLowerCase();
    const customerPhone = cleanText(rawBody.customerPhone, 30).replace(/\D/g, '').slice(-10);
    const comment = cleanText(rawBody.comment, 500);
    const ratingNum = Number(rawBody.rating);

    if (!productId || !orderId) {
      res.status(400).json({ error: 'Order and product information are required to submit a review.' });
      return;
    }
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      res.status(400).json({ error: 'Please select a star rating between 1 and 5.' });
      return;
    }

    // Verify order exists, belongs to this authenticated customer, is Delivered, and contains this product
    const matchedOrder = storeDb.orders.find((o) => String(o.id || '') === orderId);
    if (!matchedOrder) {
      res.status(404).json({ error: 'Order not found for review verification.' });
      return;
    }

    const orderStatusLower = String(matchedOrder.fulfillmentStatus || '').trim().toLowerCase();
    if (orderStatusLower !== 'delivered' && orderStatusLower !== 'completed') {
      res.status(403).json({
        error: 'Reviews can only be submitted after your order has been delivered.',
      });
      return;
    }

    const orderCustomer = (matchedOrder.customer ?? {}) as Record<string, unknown>;
    const orderCustomerId = String(
      matchedOrder.customerAccountId || matchedOrder.customerId || ''
    ).trim();
    const orderEmail = String(orderCustomer.email || '').trim().toLowerCase();
    const orderPhone = String(orderCustomer.phone || '').replace(/\D/g, '').slice(-10);

    const ownsOrder =
      Boolean(auth.admin) ||
      (Boolean(customerId) && Boolean(orderCustomerId) && customerId === orderCustomerId) ||
      (Boolean(customerEmail) && Boolean(orderEmail) && customerEmail === orderEmail);

    if (!ownsOrder) {
      res.status(403).json({ error: 'Only the customer who received this order can review it.' });
      return;
    }

    const orderItems = Array.isArray(matchedOrder.items)
      ? (matchedOrder.items as Array<Record<string, unknown>>)
      : [];
    const matchedItem = orderItems.find((item) => String(item.productId || '') === productId);
    if (!matchedItem) {
      res.status(400).json({ error: 'This product was not part of the specified order.' });
      return;
    }

    // Validate optional customer review photos (max 5 safe raster data URLs or https storage URLs)
    const SAFE_IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
    const SAFE_HTTPS_IMAGE_URL = /^https:\/\/[^\s"'<>]+$/i;
    const rawPhotos = Array.isArray(rawBody.photos) ? rawBody.photos.slice(0, 5) : [];
    const safePhotos: string[] = [];
    for (const p of rawPhotos) {
      if (
        typeof p === 'string' &&
        ((p.length <= 450_000 && SAFE_IMAGE_DATA_URL.test(p)) ||
          (p.length <= 2048 && SAFE_HTTPS_IMAGE_URL.test(p)))
      ) {
        safePhotos.push(p);
      }
    }

    const nowIso = new Date().toISOString();
    const existing = storeDb.productReviews.find(
      (r) => String(r.orderId || '') === orderId && String(r.productId || '') === productId
    );
    const authorName =
      cleanText(rawBody.authorName, 80) ||
      String(orderCustomer.fullName || 'Verified Buyer').trim();

    const verifiedReview: Record<string, unknown> = {
      id: existing ? String(existing.id) : `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId,
      productName:
        String(matchedItem.productNameSnapshot || cleanText(rawBody.productName, 140) || 'GiftKart Gift'),
      orderId,
      orderNumber: String(matchedOrder.orderNumber || ''),
      customerId: orderCustomerId || customerId || undefined,
      customerEmail: orderEmail || customerEmail || undefined,
      customerPhone: orderPhone || customerPhone || undefined,
      authorName,
      rating: ratingNum,
      comment,
      photos: safePhotos,
      verifiedPurchase: true,
      isSampleData: false,
      isApproved: true,
      createdAt: existing ? String(existing.createdAt || nowIso) : nowIso,
      updatedAt: nowIso,
    };

    storeDb.productReviews = existing
      ? storeDb.productReviews.map((r) => (String(r.id) === String(existing.id) ? verifiedReview : r))
      : [verifiedReview, ...storeDb.productReviews];

    commitStoreChange(['community']);
    res.status(existing ? 200 : 201).json({
      review: verifiedReview,
      reviews: storeDb.productReviews,
    });
  });

  // =========================================================================
  // 4. SERVER-SIDE ADMIN AUTHENTICATION (Shared Across Desktop & Mobile)
  // =========================================================================
  app.get('/api/admin/auth/status', (_req, res) => {
    const envPasscode = getEnvAdminPasscode();
    const record = loadAuthRecord();
    const configured = Boolean(envPasscode || record?.passcodeHash);
    res.json({
      configured,
      authorizedEmail: AUTHORIZED_ADMIN_EMAIL,
      hasEnvOverride: Boolean(envPasscode),
    });
  });

  app.post('/api/admin/auth/setup', adminAuthRateLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = String(body?.email || '').trim().toLowerCase();
    const passcode = String(body?.passcode || '').trim();
    const displayName = String(body?.displayName || 'GiftKart Store Admin').trim();

    if (email !== AUTHORIZED_ADMIN_EMAIL) {
      res
        .status(403)
        .json({ error: `Unauthorized admin email. Only ${AUTHORIZED_ADMIN_EMAIL} is permitted.` });
      return;
    }
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters long.' });
      return;
    }
    if (getEnvAdminPasscode() || loadAuthRecord()?.passcodeHash) {
      res.status(409).json({ error: 'Admin password is already configured. Please sign in.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passcodeHash = hashPasswordScrypt(passcode, salt);
    const now = new Date().toISOString();

    saveAuthRecord({
      email: AUTHORIZED_ADMIN_EMAIL,
      displayName: displayName || 'GiftKart Store Admin',
      salt,
      passcodeHash,
      updatedAt: now,
    });

    const payload: AdminSessionPayload = {
      jti: crypto.randomBytes(16).toString('hex'),
      email: AUTHORIZED_ADMIN_EMAIL,
      displayName: displayName || 'GiftKart Store Admin',
      signedInAt: now,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const token = signAdminToken(payload);
    appendAdminLog('Admin Password Configured & Signed In', 'Admin Security');

    res.json({
      token,
      session: buildAdminSessionResponse(payload),
    });
  });

  app.post('/api/admin/auth/login', adminAuthRateLimiter, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const email = String(body?.email || '').trim().toLowerCase();
    const passcode = String(body?.passcode || '').trim();

    if (email !== AUTHORIZED_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Access denied. Use the authorized GiftKart admin email.' });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    const record = loadAuthRecord();

    if (envPasscode) {
      if (!timingSafeStringEqual(passcode, envPasscode)) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    } else {
      if (!record?.passcodeHash) {
        res.status(400).json({
          error: 'Admin password is not configured yet. Please set up your admin password first.',
        });
        return;
      }
      const candidateHash = hashPasswordScrypt(passcode, record.salt);
      if (!timingSafeStringEqual(candidateHash, record.passcodeHash)) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const payload: AdminSessionPayload = {
      jti: crypto.randomBytes(16).toString('hex'),
      email: AUTHORIZED_ADMIN_EMAIL,
      displayName: record?.displayName || 'GiftKart Store Admin',
      signedInAt: now,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const token = signAdminToken(payload);
    appendAdminLog('Admin Signed In', 'Admin Panel');

    res.json({
      token,
      session: buildAdminSessionResponse(payload),
    });
  });

  app.get('/api/admin/auth/me', requireAdminAuth, (req: AuthedRequest, res) => {
    const record = loadAuthRecord();
    const payload = req.adminPayload!;
    const merged: AdminSessionPayload = {
      ...payload,
      displayName: record?.displayName || payload.displayName,
    };
    res.json({ session: buildAdminSessionResponse(merged) });
  });

  app.post('/api/admin/auth/logout', requireAdminAuth, (req: AuthedRequest, res) => {
    if (req.adminPayload?.jti) {
      revokedTokenIds.add(req.adminPayload.jti);
    }
    appendAdminLog('Admin Signed Out', 'Admin Session');
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/change-password', requireAdminAuth, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const currentPasscode = String(body?.currentPasscode || '').trim();
    const nextPasscode = String(body?.nextPasscode || '').trim();

    if (getEnvAdminPasscode()) {
      res.status(400).json({
        error: 'Admin password is managed by server environment secret ADMIN_PASSCODE.',
      });
      return;
    }

    const record = loadAuthRecord();
    if (!record?.passcodeHash) {
      res.status(400).json({ error: 'No admin password configured.' });
      return;
    }
    if (nextPasscode.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }
    const currentHash = hashPasswordScrypt(currentPasscode, record.salt);
    if (!timingSafeStringEqual(currentHash, record.passcodeHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHash = hashPasswordScrypt(nextPasscode, newSalt);
    saveAuthRecord({
      ...record,
      salt: newSalt,
      passcodeHash: newHash,
      updatedAt: new Date().toISOString(),
    });
    appendAdminLog('Admin Password Updated', 'Admin Security');
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/profile', requireAdminAuth, (req: AuthedRequest, res) => {
    const displayName = String((req.body as Record<string, unknown>)?.displayName || '').trim();
    if (!displayName) {
      res.status(400).json({ error: 'Display name cannot be empty.' });
      return;
    }
    const record = loadAuthRecord();
    if (record) {
      saveAuthRecord({
        ...record,
        displayName,
        updatedAt: new Date().toISOString(),
      });
    }
    const updatedPayload: AdminSessionPayload = {
      ...req.adminPayload!,
      displayName,
    };
    const token = signAdminToken(updatedPayload);
    appendAdminLog('Updated Admin Profile', displayName);
    res.json({
      token,
      session: buildAdminSessionResponse(updatedPayload),
    });
  });

  app.post('/api/admin/auth/activity', requireAdminAuth, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const action = String(body?.action || '').trim();
    const target = String(body?.target || '').trim();
    if (action) {
      appendAdminLog(action, target || 'Admin Panel');
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/auth/activity', requireAdminAuth, (_req, res) => {
    storeDb.adminActivityLogs = [];
    commitStoreChange(['activity']);
    res.json({ ok: true });
  });

  // =========================================================================
  // 5. PROTECTED ADMIN STORE ROUTES (Saves Live & Broadcasts Everywhere!)
  // =========================================================================
  app.get('/api/admin/store', requireAdminAuth, (_req, res) => {
    res.json({
      version: storeDb.version,
      updatedAt: storeDb.updatedAt,
      data: {
        categories: storeDb.categories,
        products: storeDb.products,
        storeSettings: storeDb.storeSettings,
        giftWrapConfig: storeDb.giftWrapConfig,
        coupons: storeDb.coupons,
        orders: storeDb.orders,
        registeredCustomers: storeDb.registeredCustomers,
        productReviews: storeDb.productReviews,
        newsletterSubscribers: storeDb.newsletterSubscribers,
        adminActivityLogs: storeDb.adminActivityLogs,
      },
    });
  });

  app.put('/api/admin/store/:collection', requireAdminAuth, (req: AuthedRequest, res) => {
    const collection = String(req.params.collection || '');
    const meta = Object.prototype.hasOwnProperty.call(COLLECTION_TOPICS, collection)
      ? COLLECTION_TOPICS[collection]
      : undefined;
    if (!meta) {
      res.status(400).json({ error: `Unsupported collection: ${collection}` });
      return;
    }

    const incoming = (req.body as { data?: unknown })?.data;
    if (meta.expectArray && !Array.isArray(incoming)) {
      res.status(400).json({ error: `Expected an array for "${collection}".` });
      return;
    }
    if (!meta.expectArray && (!incoming || typeof incoming !== 'object' || Array.isArray(incoming))) {
      res.status(400).json({ error: `Expected an object for "${collection}".` });
      return;
    }

    let sanitized = sanitizeDeepStrings(incoming);
    if (collection === 'products' && Array.isArray(sanitized)) {
      sanitized = sanitized.map((entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        const item = entry as Record<string, unknown>;
        const rawImages = Array.isArray(item.images) ? item.images : [];
        const cleanImages = Array.from(
          new Set(
            rawImages
              .map((u) => (typeof u === 'string' ? u.trim() : ''))
              .filter((u) => u.length > 0)
          )
        ).slice(0, 8);
        return {
          ...item,
          images: cleanImages,
        };
      });
    }
    if (collection === 'storeSettings' && sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)) {
      const settingsObj = sanitized as Record<string, unknown>;
      settingsObj.contactVersion = 2;
      if (!String(settingsObj.supportEmail ?? '').trim()) {
        settingsObj.supportEmail = DEFAULT_STORE_SETTINGS.supportEmail;
      }
      if (!String(settingsObj.supportPhone ?? '').trim()) {
        settingsObj.supportPhone = DEFAULT_STORE_SETTINGS.supportPhone;
      }
    }
    if (collection === 'orders' && Array.isArray(sanitized)) {
      const existingById = new Map<string, Record<string, unknown>>();
      for (const existingOrder of storeDb.orders) {
        const oid = String(existingOrder.id || '');
        if (oid) existingById.set(oid, existingOrder);
      }

      for (const entry of sanitized) {
        if (!entry || typeof entry !== 'object') continue;
        const nextOrder = entry as Record<string, unknown>;
        const oid = String(nextOrder.id || '');
        const prevOrder = oid ? existingById.get(oid) : undefined;
        const prevStatus = String(prevOrder?.fulfillmentStatus || '').trim().toLowerCase();
        const nextStatus = String(nextOrder.fulfillmentStatus || '').trim().toLowerCase();

        if (
          (nextStatus === 'delivered' || nextStatus === 'completed') &&
          nextStatus !== prevStatus
        ) {
          res.status(403).json({
            code: 'DELIVERY_PORTAL_ONLY',
            error:
              'Delivery completion and confirmation are restricted exclusively to authorized Delivery Partners via /Delivery.',
          });
          return;
        }

        if (prevOrder) {
          const prevShip =
            prevOrder.shippingDetails && typeof prevOrder.shippingDetails === 'object'
              ? (prevOrder.shippingDetails as Record<string, unknown>)
              : {};
          const nextShip =
            nextOrder.shippingDetails && typeof nextOrder.shippingDetails === 'object'
              ? (nextOrder.shippingDetails as Record<string, unknown>)
              : {};

          if (
            String(nextShip.deliveredAt || '') !== String(prevShip.deliveredAt || '') ||
            String(nextShip.deliveryConfirmation || '') !==
              String(prevShip.deliveryConfirmation || '')
          ) {
            res.status(403).json({
              code: 'DELIVERY_PORTAL_ONLY',
              error:
                'Delivery confirmation details can only be recorded by authorized Delivery Partners via /Delivery.',
            });
            return;
          }

          const prevPayStatus = String(prevOrder.paymentStatus || '').trim().toUpperCase();
          const nextPayStatus = String(nextOrder.paymentStatus || '').trim().toUpperCase();
          const prevPayDetails = JSON.stringify(prevOrder.paymentDetails ?? null);
          const nextPayDetails = JSON.stringify(nextOrder.paymentDetails ?? null);
          if (nextPayStatus !== prevPayStatus || nextPayDetails !== prevPayDetails) {
            res.status(403).json({
              code: 'DELIVERY_PORTAL_ONLY',
              error:
                'Payment collection and payment confirmation are restricted exclusively to authorized Delivery Partners via /Delivery.',
            });
            return;
          }
        }
      }
    }
    (storeDb as unknown as Record<string, unknown>)[collection] = sanitized;
    commitStoreChange([meta.topic]);

    res.json({
      ok: true,
      version: storeDb.version,
      updatedAt: storeDb.updatedAt,
    });
  });

  const ALLOWED_ADMIN_ORDER_STATUSES = new Set([
    'New Order',
    'Processing',
    'Packed',
    'Shipped',
    'In Transit',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Delivery Failed',
    'Returned',
  ]);

  const AUTO_NOTIFICATION_MESSAGES: Record<string, string> = {
    'New Order': 'Your GiftKart order has been received successfully.',
    Processing: 'Your order is being prepared.',
    Packed: 'Your gift has been packed and is ready for dispatch.',
    Shipped: 'Your order has been shipped.',
    'In Transit': 'Your order is on the way.',
    'Out for Delivery': 'Your order is out for delivery. Please stay available.',
    Delivered: 'Your order has been successfully delivered. Thank you for shopping with GiftKart!',
    Cancelled: 'Your order has been cancelled.',
    'Delivery Failed': 'We were unable to deliver your order. Please contact us.',
    Returned: 'Your order return has been recorded by GiftKart.',
  };

  app.post('/api/admin/orders/:orderId/status', requireAdminAuth, (req: AuthedRequest, res) => {
    const orderId = String(req.params.orderId || '');
    const body = sanitizeDeepStrings(req.body) as Record<string, unknown>;
    const status = String(body?.status || '').trim();

    if (!ALLOWED_ADMIN_ORDER_STATUSES.has(status)) {
      res.status(400).json({ error: `Invalid order status: "${status}".` });
      return;
    }

    // Strict Role Separation: Admin Panel cannot mark orders Delivered / Completed
    if (status === 'Delivered' || status.toLowerCase() === 'completed') {
      res.status(403).json({
        code: 'DELIVERY_PORTAL_ONLY',
        error:
          'Delivery completion and confirmation are restricted exclusively to authorized Delivery Partners via /Delivery.',
      });
      return;
    }

    const idx = storeDb.orders.findIndex((o) => String(o.id || '') === orderId);
    if (idx < 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const target = storeDb.orders[idx];
    const adminName = req.adminPayload?.displayName || 'GiftKart Admin';
    const adminEmail = req.adminPayload?.email || AUTHORIZED_ADMIN_EMAIL;
    const now = new Date().toISOString();
    const rawUpdateDateTime = String(body?.updateDateTime || '').trim();
    const effectiveTimestamp =
      rawUpdateDateTime && !Number.isNaN(Date.parse(rawUpdateDateTime))
        ? new Date(rawUpdateDateTime).toISOString()
        : now;
    const customerNote = String(body?.customerNote || '').trim();

    const incomingShipping =
      body?.shippingDetails && typeof body.shippingDetails === 'object'
        ? (body.shippingDetails as Record<string, unknown>)
        : {};
    const existingShipping =
      target.shippingDetails && typeof target.shippingDetails === 'object'
        ? (target.shippingDetails as Record<string, unknown>)
        : {};

    const mergedShipping: Record<string, unknown> = { ...existingShipping };
    const shippingKeys = [
      'packingCompletedAt',
      'packingNote',
      'courierName',
      'trackingId',
      'shippedDate',
      'currentShippingUpdate',
      'expectedDeliveryDate',
      'outForDeliveryDate',
      'deliveryRemarks',
      'exceptionReason',
    ];
    for (const key of shippingKeys) {
      if (incomingShipping[key] !== undefined) {
        const val = String(incomingShipping[key] ?? '').trim();
        if (val) {
          mergedShipping[key] = val;
        }
      }
    }

    const metaParts: string[] = [];
    if (status === 'Packed') {
      if (mergedShipping.packingCompletedAt) metaParts.push(`Packed on ${mergedShipping.packingCompletedAt}`);
      if (mergedShipping.packingNote) metaParts.push(`Packing: ${mergedShipping.packingNote}`);
    } else if (status === 'Shipped') {
      if (mergedShipping.courierName) metaParts.push(`Courier: ${mergedShipping.courierName}`);
      if (mergedShipping.trackingId) metaParts.push(`Tracking ID: ${mergedShipping.trackingId}`);
      if (mergedShipping.shippedDate) metaParts.push(`Shipped: ${mergedShipping.shippedDate}`);
    } else if (status === 'In Transit') {
      if (mergedShipping.currentShippingUpdate) metaParts.push(`Transit: ${mergedShipping.currentShippingUpdate}`);
      if (mergedShipping.expectedDeliveryDate) metaParts.push(`ETA: ${mergedShipping.expectedDeliveryDate}`);
    } else if (status === 'Out for Delivery') {
      if (mergedShipping.outForDeliveryDate) metaParts.push(`Delivery Date: ${mergedShipping.outForDeliveryDate}`);
      if (mergedShipping.deliveryRemarks) metaParts.push(`Remarks: ${mergedShipping.deliveryRemarks}`);
    } else if (status === 'Delivered') {
      if (mergedShipping.deliveredAt) metaParts.push(`Delivered: ${mergedShipping.deliveredAt}`);
      if (mergedShipping.deliveryConfirmation) metaParts.push(`Confirmed: ${mergedShipping.deliveryConfirmation}`);
    } else if (status === 'Cancelled' || status === 'Delivery Failed' || status === 'Returned') {
      if (mergedShipping.exceptionReason) metaParts.push(`Reason: ${mergedShipping.exceptionReason}`);
      if (mergedShipping.deliveryRemarks) metaParts.push(`Remarks: ${mergedShipping.deliveryRemarks}`);
    }
    const metadataSummary = metaParts.length > 0 ? metaParts.join(' • ') : undefined;

    const existingNotifications = Array.isArray(target.notifications)
      ? (target.notifications as Record<string, unknown>[])
      : [];
    const eventKey = `STATUS:${status}`;
    const alreadySentForStatus = existingNotifications.some(
      (n) => String(n.eventKey || '') === eventKey
    );

    const cust = (target.customer || {}) as Record<string, unknown>;
    const orderNumber = String(target.orderNumber || '');
    const displayStatus = status === 'Shipped' ? 'Shipped / Dispatched' : status;
    const autoMessage = AUTO_NOTIFICATION_MESSAGES[status] || `Order status updated to ${displayStatus}.`;

    const newNotification = alreadySentForStatus
      ? null
      : {
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          orderId,
          orderNumber,
          customerAccountId: target.customerAccountId,
          customerEmail: String(cust.email || '').trim().toLowerCase(),
          eventKey,
          status,
          title: `Order ${orderNumber} • ${displayStatus}`,
          message: autoMessage,
          sentAt: now,
          deliveryStatus: 'DELIVERED_TO_APP',
          triggeredBy: 'Admin',
          adminName,
          customerNote: customerNote || undefined,
        };

    const existingHistory = Array.isArray(target.statusHistory) ? target.statusHistory : [];
    const nextHistory = [
      ...existingHistory,
      {
        id: `hist-${Date.now()}-st`,
        type: 'STATUS_UPDATE',
        status,
        timestamp: effectiveTimestamp,
        note: customerNote || `Order status updated to ${displayStatus}.`,
        updatedBy: 'Admin',
        adminName,
        adminEmail,
        metadataSummary,
      },
      ...(newNotification
        ? [
            {
              id: `hist-${Date.now()}-nf`,
              type: 'NOTIFICATION_SENT',
              status,
              timestamp: now,
              note: newNotification.message,
              updatedBy: 'System',
              adminName,
              metadataSummary: 'Automatic customer notification sent to GiftKart App',
            },
          ]
        : []),
    ];

    const existingReceipt =
      target.receipt && typeof target.receipt === 'object'
        ? (target.receipt as Record<string, unknown>)
        : null;
    const existingPaymentDetailsForReceipt =
      target.paymentDetails && typeof target.paymentDetails === 'object'
        ? (target.paymentDetails as Record<string, unknown>)
        : {};
    const canonicalPaymentForReceipt =
      String(existingPaymentDetailsForReceipt.status || '') ||
      (target.paymentStatus === 'PAID' || target.paymentStatus === 'SUCCESS'
        ? 'Paid'
        : target.paymentStatus === 'PAYMENT_COLLECTED'
        ? 'Payment Collected'
        : target.paymentStatus === 'REFUNDED'
        ? 'Refunded'
        : 'Unpaid');
    const orderTotalForReceipt = Math.max(0, Number(target.grandTotalInr) || 0);
    const paidAmountForReceipt =
      canonicalPaymentForReceipt === 'Unpaid'
        ? 0
        : existingPaymentDetailsForReceipt.collectedAmountInr !== undefined
        ? Math.max(0, Number(existingPaymentDetailsForReceipt.collectedAmountInr) || 0)
        : canonicalPaymentForReceipt === 'Paid' || canonicalPaymentForReceipt === 'Payment Collected'
        ? orderTotalForReceipt
        : 0;

    if (status === 'Delivered' && !mergedShipping.deliveredAt) {
      mergedShipping.deliveredAt = effectiveTimestamp;
    }

    const nextReceipt =
      status === 'Delivered'
        ? {
            receiptNumber:
              String(existingReceipt?.receiptNumber || '').trim() ||
              `RCP-${orderNumber.toUpperCase()}`,
            orderId,
            orderNumber,
            issuedAt: String(existingReceipt?.issuedAt || '').trim() || now,
            deliveredAt: String(mergedShipping.deliveredAt || effectiveTimestamp),
            deliveryStatus: 'Delivered',
            paymentMethod: String(target.paymentMethod || 'Cash on Delivery (COD)'),
            paymentStatus: canonicalPaymentForReceipt,
            grandTotalInr: orderTotalForReceipt,
            paidAmountInr: paidAmountForReceipt,
          }
        : target.receipt;

    const updatedOrder = {
      ...target,
      fulfillmentStatus: status,
      shippingDetails: mergedShipping,
      receipt: nextReceipt,
      notifications: newNotification
        ? [newNotification, ...existingNotifications]
        : existingNotifications,
      statusHistory: nextHistory,
      updatedAt: now,
    };

    storeDb.orders[idx] = updatedOrder;
    appendAdminLog(`Updated Order Status → ${displayStatus}`, orderNumber);
    commitStoreChange(['orders', 'activity']);

    if (newNotification) {
      void dispatchWebPushAlert(
        {
          id: newNotification.id,
          title: newNotification.title,
          body: newNotification.message,
          url: `/order/${encodeURIComponent(orderNumber)}`,
          tag: `order-status-${orderNumber}-${status}`,
          customerAccountId:
            typeof newNotification.customerAccountId === 'string'
              ? newNotification.customerAccountId
              : undefined,
          customerEmail: newNotification.customerEmail,
        },
        true
      );
    }

    res.json({
      order: updatedOrder,
      notificationSent: Boolean(newNotification),
      duplicateSkipped: alreadySentForStatus,
      notification: newNotification,
    });
  });

  app.post('/api/admin/orders/:orderId/payment', requireAdminAuth, (_req: AuthedRequest, res) => {
    // Strict Role Separation: Admin Panel cannot collect or confirm order payments
    res.status(403).json({
      code: 'DELIVERY_PORTAL_ONLY',
      error:
        'Payment collection and payment confirmation are restricted exclusively to authorized Delivery Partners via /Delivery.',
    });
  });

  // =========================================================================
  // 5B. WEB PUSH NOTIFICATION SUBSCRIPTION & ADMIN BROADCAST ROUTES
  // =========================================================================
  app.get('/api/push/public-key', (_req, res) => {
    res.json({
      publicKey: pushDb.vapidPublicKey,
      enabled: true,
    });
  });

  app.post('/api/push/subscribe', publicWriteRateLimiter, (req, res) => {
    const body = req.body as {
      subscription?: {
        endpoint?: unknown;
        keys?: { p256dh?: unknown; auth?: unknown };
      };
    };

    const endpoint = String(body?.subscription?.endpoint || '').trim();
    const p256dh = String(body?.subscription?.keys?.p256dh || '').trim();
    const auth = String(body?.subscription?.keys?.auth || '').trim();

    if (!endpoint || !isSafePushEndpoint(endpoint) || !p256dh || !auth) {
      res.status(400).json({ error: 'Invalid push subscription payload.' });
      return;
    }

    // Bind customer identity ONLY from verified customer session token (prevents push account hijacking)
    const reqAuth = resolveRequestAuth(req);
    const customerAccountId = reqAuth.customer ? reqAuth.customer.customerId : undefined;
    const customerEmail = reqAuth.customer ? reqAuth.customer.email : undefined;
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 180);
    const now = new Date().toISOString();

    const existingIdx = pushDb.subscriptions.findIndex((s) => s.endpoint === endpoint);
    if (existingIdx >= 0) {
      const prev = pushDb.subscriptions[existingIdx];
      pushDb.subscriptions[existingIdx] = {
        ...prev,
        keys: { p256dh, auth },
        customerAccountId: customerAccountId ?? prev.customerAccountId,
        customerEmail: customerEmail ?? prev.customerEmail,
        userAgent: userAgent || prev.userAgent,
        updatedAt: now,
      };
    } else {
      pushDb.subscriptions.unshift({
        endpoint,
        keys: { p256dh, auth },
        customerAccountId,
        customerEmail,
        userAgent,
        createdAt: now,
        updatedAt: now,
      });
      if (pushDb.subscriptions.length > 1000) {
        pushDb.subscriptions = pushDb.subscriptions.slice(0, 1000);
      }
    }

    atomicWriteJson(PUSH_FILE, pushDb);
    res.json({ ok: true, subscribed: true });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const endpoint = String((req.body as { endpoint?: unknown })?.endpoint || '').trim();
    if (endpoint) {
      const before = pushDb.subscriptions.length;
      pushDb.subscriptions = pushDb.subscriptions.filter((s) => s.endpoint !== endpoint);
      if (pushDb.subscriptions.length !== before) {
        atomicWriteJson(PUSH_FILE, pushDb);
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/push/stats', requireAdminAuth, (_req, res) => {
    const uniqueEmails = new Set(
      pushDb.subscriptions
        .map((s) => (s.customerEmail || '').trim().toLowerCase())
        .filter(Boolean)
    );
    res.json({
      totalDevices: pushDb.subscriptions.length,
      uniqueCustomers: uniqueEmails.size,
      vapidReady: Boolean(pushDb.vapidPublicKey),
    });
  });

  app.post('/api/admin/push/broadcast', requireAdminAuth, async (req: AuthedRequest, res) => {
    const body = sanitizeDeepStrings(req.body) as Record<string, unknown>;
    const title = String(body?.title || '').trim().slice(0, 110);
    const message = String(body?.message || '').trim().slice(0, 320);
    const url = sanitizeSafeRelativePath(body?.url);
    const id = String(body?.id || '').trim() || `push-${Date.now()}`;

    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }

    const result = await dispatchWebPushAlert(
      {
        id,
        title,
        body: message,
        url,
        tag: `giftkart-broadcast-${id}`,
      },
      false
    );

    appendAdminLog(
      `Sent Phone Push Alert "${title}" (${result.delivered}/${result.totalDevices} devices)`,
      'Notification Management'
    );

    res.json({
      ok: true,
      ...result,
    });
  });

  // =========================================================================
  // 5C. GIFTKART DELIVERY PORTAL (/Delivery) — ISOLATED SECURE API
  //     • Strictly separate from Admin Panel privileges (DELIVERY_SIGNING_KEY)
  //     • Zero customer PII returned without valid Delivery PIN token
  //     • Atomic duplicate-completion protection & separate payment/delivery status
  // =========================================================================
  interface DeliveryPortalConfigRecord {
    isEnabled: boolean;
    pinSalt: string;
    pinHash: string;
    upiId: string;
    upiPayeeName: string;
    updatedAt: string;
  }

  interface DeliverySessionPayload {
    scope: 'DELIVERY_PORTAL';
    jti: string;
    issuedAt: string;
    exp: number;
  }

  function getEnvDeliveryPin(): string | null {
    const val = (process.env.DELIVERY_PORTAL_PIN || '').trim();
    return /^[0-9]{4,8}$/.test(val) ? val : null;
  }

  function loadDeliveryPortalConfig(): DeliveryPortalConfigRecord {
    const fallback: DeliveryPortalConfigRecord = {
      isEnabled: true,
      pinSalt: '',
      pinHash: '',
      upiId: '',
      upiPayeeName: 'GiftKart',
      updatedAt: new Date().toISOString(),
    };
    try {
      if (!fs.existsSync(DELIVERY_FILE)) return fallback;
      const raw = fs.readFileSync(DELIVERY_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DeliveryPortalConfigRecord>;
      return {
        isEnabled: parsed?.isEnabled !== false,
        pinSalt: typeof parsed?.pinSalt === 'string' ? parsed.pinSalt : '',
        pinHash: typeof parsed?.pinHash === 'string' ? parsed.pinHash : '',
        upiId: typeof parsed?.upiId === 'string' ? parsed.upiId.trim() : '',
        upiPayeeName:
          typeof parsed?.upiPayeeName === 'string' && parsed.upiPayeeName.trim()
            ? parsed.upiPayeeName.trim()
            : 'GiftKart',
        updatedAt:
          typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
      };
    } catch {
      return fallback;
    }
  }

  function saveDeliveryPortalConfig(record: DeliveryPortalConfigRecord): void {
    atomicWriteJson(DELIVERY_FILE, record);
  }

  function signDeliveryToken(payload: DeliverySessionPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', DELIVERY_SIGNING_KEY)
      .update(encoded)
      .digest('base64url');
    return `del.${encoded}.${sig}`;
  }

  function verifyDeliveryToken(token: string): DeliverySessionPayload | null {
    if (!token || !token.startsWith('del.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', DELIVERY_SIGNING_KEY)
      .update(encoded)
      .digest('base64url');
    if (!timingSafeStringEqual(sig, expectedSig)) return null;
    try {
      const payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as DeliverySessionPayload;
      if (
        payload?.scope !== 'DELIVERY_PORTAL' ||
        typeof payload.exp !== 'number' ||
        payload.exp < Date.now()
      ) {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  }

  const DELIVERY_PIN_WINDOW_MS = 5 * 60_000;
  const DELIVERY_PIN_MAX_FAILS = 10;
  const deliveryPinFailMap = new Map<string, { count: number; resetAt: number }>();

  function getClientIp(req: Request): string {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
    return fwd || req.ip || 'unknown';
  }

  function isDeliveryRateLimited(ip: string): boolean {
    const now = Date.now();
    const rec = deliveryPinFailMap.get(ip);
    if (!rec || rec.resetAt <= now) {
      if (rec) deliveryPinFailMap.delete(ip);
      return false;
    }
    return rec.count >= DELIVERY_PIN_MAX_FAILS;
  }

  function recordDeliveryPinFailure(ip: string): void {
    const now = Date.now();
    const rec = deliveryPinFailMap.get(ip);
    if (!rec || rec.resetAt <= now) {
      deliveryPinFailMap.set(ip, { count: 1, resetAt: now + DELIVERY_PIN_WINDOW_MS });
    } else {
      rec.count += 1;
    }
  }

  function requireDeliveryAuth(req: Request, res: Response, next: NextFunction): void {
    const token = extractBearerToken(req);
    const payload = token ? verifyDeliveryToken(token) : null;
    if (!payload) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        error: 'Delivery Portal session expired or locked. Please verify your PIN again.',
      });
      return;
    }
    const cfg = loadDeliveryPortalConfig();
    if (!cfg.isEnabled) {
      res.status(403).json({
        code: 'PORTAL_DISABLED',
        error: 'Delivery Portal is currently paused by the store administrator.',
      });
      return;
    }
    next();
  }

  // Admin: Read & Update Delivery Portal PIN and Merchant UPI Settings
  app.get('/api/admin/delivery-config', requireAdminAuth, (_req, res) => {
    const cfg = loadDeliveryPortalConfig();
    const envPin = getEnvDeliveryPin();
    res.json({
      isEnabled: cfg.isEnabled,
      pinConfigured: Boolean(envPin || cfg.pinHash),
      hasEnvPinOverride: Boolean(envPin),
      upiId: cfg.upiId,
      upiPayeeName: cfg.upiPayeeName || 'GiftKart',
      updatedAt: cfg.updatedAt,
    });
  });

  app.put('/api/admin/delivery-config', requireAdminAuth, (req: AuthedRequest, res) => {
    const body = sanitizeDeepStrings(req.body) as Record<string, unknown>;
    const existing = loadDeliveryPortalConfig();
    const isEnabled =
      typeof body?.isEnabled === 'boolean' ? body.isEnabled : existing.isEnabled;
    const newPin = typeof body?.newPin === 'string' ? body.newPin.trim() : '';
    const upiId =
      typeof body?.upiId === 'string' ? body.upiId.trim().slice(0, 120) : existing.upiId;
    const upiPayeeName =
      typeof body?.upiPayeeName === 'string' && body.upiPayeeName.trim()
        ? body.upiPayeeName.trim().slice(0, 80)
        : existing.upiPayeeName || 'GiftKart';

    if (newPin && !/^[0-9]{4,8}$/.test(newPin)) {
      res.status(400).json({ error: 'Delivery Portal PIN must be 4 to 8 digits.' });
      return;
    }
    if (upiId && !/^[a-zA-Z0-9._-]{2,80}@[a-zA-Z0-9.-]{2,40}$/.test(upiId)) {
      res.status(400).json({
        error: 'Please enter a valid Merchant UPI ID (example: storename@upi).',
      });
      return;
    }

    let pinSalt = existing.pinSalt;
    let pinHash = existing.pinHash;
    if (newPin) {
      pinSalt = crypto.randomBytes(16).toString('hex');
      pinHash = hashPasswordScrypt(newPin, pinSalt);
    }

    const updated: DeliveryPortalConfigRecord = {
      isEnabled,
      pinSalt,
      pinHash,
      upiId,
      upiPayeeName,
      updatedAt: new Date().toISOString(),
    };
    saveDeliveryPortalConfig(updated);
    appendAdminLog('Updated Delivery Portal & UPI Settings', 'Delivery Portal');

    const envPin = getEnvDeliveryPin();
    res.json({
      isEnabled: updated.isEnabled,
      pinConfigured: Boolean(envPin || updated.pinHash),
      hasEnvPinOverride: Boolean(envPin),
      upiId: updated.upiId,
      upiPayeeName: updated.upiPayeeName,
      updatedAt: updated.updatedAt,
    });
  });

  // Public Delivery Portal Status (Zero secrets, zero PII)
  app.get('/api/delivery/status', (_req, res) => {
    const cfg = loadDeliveryPortalConfig();
    const envPin = getEnvDeliveryPin();
    res.json({
      enabled: cfg.isEnabled,
      pinConfigured: Boolean(envPin || cfg.pinHash),
      upiConfigured: Boolean(cfg.upiId),
    });
  });

  // Delivery Portal PIN Unlock -> Returns short-lived isolated Delivery Bearer token
  app.post('/api/delivery/auth', (req, res) => {
    const ip = getClientIp(req);
    if (isDeliveryRateLimited(ip)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many failed PIN attempts. Please wait 5 minutes and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const pin = String(body.pin || '').trim();
    const cfg = loadDeliveryPortalConfig();
    const envPin = getEnvDeliveryPin();

    if (!envPin && !cfg.pinHash) {
      res.status(503).json({
        code: 'PIN_NOT_CONFIGURED',
        error:
          'Delivery Portal PIN is not configured yet. Please set it in Admin Panel → Settings → Delivery Portal & UPI.',
      });
      return;
    }

    if (!cfg.isEnabled) {
      res.status(403).json({
        code: 'PORTAL_DISABLED',
        error: 'Delivery Portal is currently paused by the store administrator.',
      });
      return;
    }

    let valid = false;
    if (envPin) {
      valid = timingSafeStringEqual(pin, envPin);
    } else if (cfg.pinSalt && cfg.pinHash) {
      const candidateHash = hashPasswordScrypt(pin, cfg.pinSalt);
      valid = timingSafeStringEqual(candidateHash, cfg.pinHash);
    }

    if (!valid) {
      recordDeliveryPinFailure(ip);
      res.status(401).json({
        code: 'INVALID_PIN',
        error: 'Incorrect Delivery Portal PIN. Please try again.',
      });
      return;
    }

    deliveryPinFailMap.delete(ip);
    const now = new Date().toISOString();
    const token = signDeliveryToken({
      scope: 'DELIVERY_PORTAL',
      jti: crypto.randomBytes(16).toString('hex'),
      issuedAt: now,
      exp: Date.now() + DELIVERY_TOKEN_TTL_MS,
    });

    res.json({
      ok: true,
      token,
      upiConfigured: Boolean(cfg.upiId),
      upiId: cfg.upiId,
      upiPayeeName: cfg.upiPayeeName || 'GiftKart',
    });
  });

  // Delivery Portal Order Lookup (Minimal Required Info Only, Active Orders Only)
  app.post('/api/delivery/orders/lookup', requireDeliveryAuth, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const cleanOrderNumber = String(body.orderNumber || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase()
      .slice(0, 60);

    if (!cleanOrderNumber) {
      res.status(400).json({
        code: 'INVALID_ORDER_ID',
        error: 'Please enter a valid Order ID.',
      });
      return;
    }

    const order = storeDb.orders.find(
      (o) => String(o.orderNumber || '').trim().toUpperCase() === cleanOrderNumber
    );

    if (!order) {
      res.status(404).json({
        code: 'ORDER_NOT_FOUND',
        error: `No GiftKart order found with Order ID ${cleanOrderNumber}.`,
      });
      return;
    }

    const fulfillmentStatus = String(order.fulfillmentStatus || 'New Order');
    const statusLower = fulfillmentStatus.trim().toLowerCase();
    if (statusLower === 'delivered' || statusLower === 'completed') {
      res.status(409).json({
        code: 'ALREADY_DELIVERED',
        error: `Order ${String(order.orderNumber)} has already been delivered and completed.`,
      });
      return;
    }
    if (
      statusLower === 'cancelled' ||
      statusLower === 'canceled' ||
      statusLower === 'returned' ||
      statusLower === 'refunded'
    ) {
      res.status(409).json({
        code: 'ORDER_NOT_DELIVERABLE',
        error: `Order ${String(order.orderNumber)} is ${fulfillmentStatus} and cannot be delivered.`,
      });
      return;
    }

    const payDetails =
      order.paymentDetails && typeof order.paymentDetails === 'object'
        ? (order.paymentDetails as Record<string, unknown>)
        : {};
    const rawPayStatus = String(payDetails.status || order.paymentStatus || 'UNPAID')
      .trim()
      .toUpperCase();
    const isPaid = rawPayStatus === 'PAID' || rawPayStatus === 'SUCCESS';
    const grandTotalInr = Math.max(0, Number(order.grandTotalInr || 0));
    const paidAmountInr = isPaid
      ? Math.max(Number(payDetails.collectedAmountInr || grandTotalInr), grandTotalInr)
      : Math.max(0, Number(payDetails.collectedAmountInr || 0));
    const dueAmountInr = isPaid ? 0 : Math.max(0, grandTotalInr - paidAmountInr);

    const customer =
      order.customer && typeof order.customer === 'object'
        ? (order.customer as Record<string, unknown>)
        : {};
    const rawItems = Array.isArray(order.items)
      ? (order.items as Record<string, unknown>[])
      : [];

    const cfg = loadDeliveryPortalConfig();

    res.json({
      ok: true,
      upiConfig: {
        upiConfigured: Boolean(cfg.upiId),
        upiId: cfg.upiId,
        upiPayeeName: cfg.upiPayeeName || 'GiftKart',
      },
      order: {
        id: String(order.id || ''),
        orderNumber: String(order.orderNumber || cleanOrderNumber),
        fulfillmentStatus,
        paymentMethod: String(order.paymentMethod || 'Cash on Delivery (COD)'),
        paymentStatus: isPaid ? 'Paid' : 'Unpaid',
        grandTotalInr,
        paidAmountInr,
        dueAmountInr,
        createdAt: String(order.createdAt || ''),
        customer: {
          fullName: String(customer.fullName || ''),
          phone: String(customer.phone || ''),
          addressLine1: String(customer.addressLine1 || ''),
          area: String(customer.area || ''),
          landmark: String(customer.landmark || ''),
          city: String(customer.city || ''),
          state: String(customer.state || ''),
          pincode: String(customer.pincode || ''),
        },
        items: rawItems.map((item, idx) => ({
          id: String(item.id || `item-${idx}`),
          productName: String(item.productNameSnapshot || item.productName || 'Gift Item'),
          quantity: Math.max(1, Number(item.quantity || 1)),
          unitPriceInr: Math.max(0, Number(item.unitPriceInrSnapshot || item.unitPriceInr || 0)),
          lineTotalInr: Math.max(0, Number(item.lineTotalInr || 0)),
          imageUrl:
            typeof item.imageSnapshot === 'string'
              ? item.imageSnapshot
              : typeof item.imageUrl === 'string'
                ? item.imageUrl
                : null,
        })),
      },
    });
  });

  // Delivery Portal Atomic Order & Payment Completion
  app.post('/api/delivery/orders/complete', requireDeliveryAuth, (req, res) => {
    const body = sanitizeDeepStrings(req.body) as Record<string, unknown>;
    const cleanOrderNumber = String(body.orderNumber || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase()
      .slice(0, 60);
    const paymentMode = String(body.paymentMode || '').trim().toUpperCase();
    const paymentCollected = Boolean(body.paymentCollected);
    const upiUtr = String(body.upiUtr || '').trim().toUpperCase().slice(0, 36);
    const deliveryConfirmed = Boolean(body.deliveryConfirmed);
    const note = String(body.note || '').trim().slice(0, 220);

    if (!deliveryConfirmed) {
      res.status(400).json({
        code: 'DELIVERY_CONFIRMATION_REQUIRED',
        error: 'Please confirm that the product has been handed over to the customer.',
      });
      return;
    }

    const idx = storeDb.orders.findIndex(
      (o) => String(o.orderNumber || '').trim().toUpperCase() === cleanOrderNumber
    );
    if (idx === -1) {
      res.status(404).json({
        code: 'ORDER_NOT_FOUND',
        error: `Order ${cleanOrderNumber} not found.`,
      });
      return;
    }

    const target = storeDb.orders[idx];
    const currentStatusLower = String(target.fulfillmentStatus || '').trim().toLowerCase();
    if (currentStatusLower === 'delivered' || currentStatusLower === 'completed') {
      res.status(409).json({
        code: 'ALREADY_DELIVERED',
        error: 'This order has already been marked Delivered. Duplicate completion is blocked.',
      });
      return;
    }
    if (
      currentStatusLower === 'cancelled' ||
      currentStatusLower === 'canceled' ||
      currentStatusLower === 'returned' ||
      currentStatusLower === 'refunded'
    ) {
      res.status(409).json({
        code: 'ORDER_NOT_DELIVERABLE',
        error: 'Cancelled or returned orders cannot be marked delivered.',
      });
      return;
    }

    const cfg = loadDeliveryPortalConfig();
    const existingPayDetails =
      target.paymentDetails && typeof target.paymentDetails === 'object'
        ? (target.paymentDetails as Record<string, unknown>)
        : {};
    const rawPayStatus = String(existingPayDetails.status || target.paymentStatus || 'UNPAID')
      .trim()
      .toUpperCase();
    const alreadyPaid = rawPayStatus === 'PAID' || rawPayStatus === 'SUCCESS';

    const orderTotal = Math.max(0, Number(target.grandTotalInr || 0));
    const orderId = String(target.id || '');
    const orderNumber = String(target.orderNumber || cleanOrderNumber);
    const now = new Date().toISOString();

    let nextPayCanonical: 'Paid' | 'Unpaid' = alreadyPaid ? 'Paid' : 'Unpaid';
    let nextPayLegacy: 'PAID' | 'UNPAID' = alreadyPaid ? 'PAID' : 'UNPAID';
    let nextPayMethod = String(target.paymentMethod || 'Cash on Delivery (COD)');
    let nextPayRef = String(target.paymentReference || '');
    let collectedAmount = alreadyPaid ? orderTotal : 0;
    let payNote = '';
    let nextPayDetails: Record<string, unknown> = { ...existingPayDetails };

    if (!alreadyPaid) {
      if (paymentCollected) {
        if (paymentMode === 'CASH') {
          nextPayCanonical = 'Paid';
          nextPayLegacy = 'PAID';
          nextPayMethod = 'Cash (Paid at Delivery)';
          nextPayRef = nextPayRef || `CASH-${orderNumber.replace(/[^A-Z0-9]/g, '')}`;
          collectedAmount = orderTotal;
          payNote = `Cash payment of ₹${Math.round(orderTotal).toLocaleString('en-IN')} collected at delivery via GiftKart Delivery Portal.`;
        } else if (paymentMode === 'UPI') {
          if (!cfg.upiId) {
            res.status(400).json({
              code: 'UPI_NOT_CONFIGURED',
              error: 'Merchant UPI ID is not configured in Admin Settings.',
            });
            return;
          }
          if (!/^[A-Z0-9_-]{6,36}$/.test(upiUtr)) {
            res.status(400).json({
              code: 'UPI_UTR_REQUIRED',
              error:
                'Enter the verified UPI Transaction / UTR Reference ID (6–36 characters) before marking UPI payment as Paid.',
            });
            return;
          }
          nextPayCanonical = 'Paid';
          nextPayLegacy = 'PAID';
          nextPayMethod = 'UPI (Paid at Delivery)';
          nextPayRef = upiUtr;
          collectedAmount = orderTotal;
          payNote = `UPI payment of ₹${Math.round(orderTotal).toLocaleString('en-IN')} verified at delivery (UTR: ${upiUtr}).`;
        } else {
          res.status(400).json({
            code: 'INVALID_PAYMENT_MODE',
            error: 'Select Cash or UPI to confirm payment collection.',
          });
          return;
        }

        nextPayDetails = {
          status: 'Paid',
          collectedAmountInr: collectedAmount,
          collectionDate: now,
          confirmedByAdminName: 'GiftKart Delivery Partner',
          confirmedByAdminEmail: 'delivery@giftkart',
          confirmedAt: now,
          note: note ? `${payNote} Note: ${note}` : payNote,
        };
      } else {
        nextPayCanonical = 'Unpaid';
        nextPayLegacy = 'UNPAID';
        collectedAmount = 0;
        nextPayDetails = {
          ...existingPayDetails,
          status: 'Unpaid',
          collectedAmountInr: 0,
        };
      }
    }

    const existingShipping =
      target.shippingDetails && typeof target.shippingDetails === 'object'
        ? (target.shippingDetails as Record<string, unknown>)
        : {};
    const nextShipping = {
      ...existingShipping,
      deliveredAt: now,
      deliveryNote: note || 'Delivered via GiftKart Delivery Portal',
    };

    const existingReceipt =
      target.receipt && typeof target.receipt === 'object'
        ? (target.receipt as Record<string, unknown>)
        : null;
    const syncedReceipt = {
      receiptNumber:
        String(existingReceipt?.receiptNumber || '').trim() ||
        `RCP-${orderNumber.toUpperCase()}`,
      orderId,
      orderNumber,
      issuedAt: String(existingReceipt?.issuedAt || '').trim() || now,
      deliveredAt: now,
      deliveryStatus: 'Delivered',
      paymentMethod: nextPayMethod,
      paymentStatus: nextPayCanonical,
      grandTotalInr: orderTotal,
      paidAmountInr: nextPayCanonical === 'Paid' ? collectedAmount : 0,
    };

    const existingHistory = Array.isArray(target.statusHistory) ? target.statusHistory : [];
    const existingPaymentHistory = Array.isArray(target.paymentHistory)
      ? target.paymentHistory
      : [];
    const existingNotifications = Array.isArray(target.notifications)
      ? target.notifications
      : [];

    const customerObj =
      target.customer && typeof target.customer === 'object'
        ? (target.customer as Record<string, unknown>)
        : {};
    const customerEmail = String(customerObj.email || '').trim().toLowerCase();
    const customerAccountId =
      typeof target.customerAccountId === 'string' ? target.customerAccountId : undefined;

    const newNotifications: Record<string, unknown>[] = [];
    const newHistory: Record<string, unknown>[] = [];
    const nextPaymentHistory = [...existingPaymentHistory];

    if (!alreadyPaid && nextPayCanonical === 'Paid') {
      nextPaymentHistory.unshift({
        id: `pay-${Date.now()}-del`,
        status: 'Paid',
        amountInr: collectedAmount,
        collectionDate: now,
        adminName: 'GiftKart Delivery Partner',
        adminEmail: 'delivery@giftkart',
        note: payNote,
        timestamp: now,
      });

      newHistory.push({
        id: `hist-${Date.now()}-delpay`,
        type: 'PAYMENT_UPDATE',
        status: 'Delivered',
        timestamp: now,
        note: payNote,
        updatedBy: 'Delivery Partner',
        adminName: 'GiftKart Delivery Portal',
        metadataSummary: `Payment: Paid (${paymentMode}) • Collected ₹${Math.round(collectedAmount).toLocaleString('en-IN')}`,
      });

      const hasPaidNotif = existingNotifications.some(
        (n) => (n as Record<string, unknown>)?.eventKey === 'PAYMENT:Paid'
      );
      if (!hasPaidNotif) {
        newNotifications.push({
          id: `notif-${Date.now()}-delpay`,
          orderId,
          orderNumber,
          customerAccountId,
          customerEmail,
          eventKey: 'PAYMENT:Paid',
          status: 'Payment Confirmed',
          title: `Order ${orderNumber} • Payment Successful`,
          message: `Thank you! Payment of ₹${Math.round(collectedAmount).toLocaleString('en-IN')} for order ${orderNumber} has been confirmed at delivery.`,
          sentAt: now,
          deliveryStatus: 'DELIVERED_TO_APP',
          triggeredBy: 'Delivery Partner',
          adminName: 'GiftKart Delivery Portal',
        });
      }
    }

    newHistory.push({
      id: `hist-${Date.now()}-del`,
      type: 'STATUS_UPDATE',
      status: 'Delivered',
      timestamp: now,
      note: note
        ? `Delivered to customer. ${note}`
        : 'Order delivered to customer via GiftKart Delivery Portal.',
      updatedBy: 'Delivery Partner',
      adminName: 'GiftKart Delivery Portal',
      metadataSummary: `Delivered • Payment: ${nextPayCanonical}`,
    });

    const hasDeliveredNotif = existingNotifications.some(
      (n) => (n as Record<string, unknown>)?.eventKey === 'STATUS:Delivered'
    );
    if (!hasDeliveredNotif) {
      newNotifications.push({
        id: `notif-${Date.now()}-del`,
        orderId,
        orderNumber,
        customerAccountId,
        customerEmail,
        eventKey: 'STATUS:Delivered',
        status: 'Delivered',
        title: `Order ${orderNumber} • Delivered`,
        message: `Your GiftKart order ${orderNumber} has been delivered! We hope you love your gift.`,
        sentAt: now,
        deliveryStatus: 'DELIVERED_TO_APP',
        triggeredBy: 'Delivery Partner',
        adminName: 'GiftKart Delivery Portal',
      });
    }

    const updatedOrder = {
      ...target,
      fulfillmentStatus: 'Delivered',
      paymentStatus: nextPayLegacy,
      paymentMethod: nextPayMethod,
      paymentReference: nextPayRef,
      shippingDetails: nextShipping,
      paymentDetails: nextPayDetails,
      receipt: syncedReceipt,
      paymentHistory: nextPaymentHistory,
      notifications: [...newNotifications, ...existingNotifications],
      statusHistory: [...existingHistory, ...newHistory],
      updatedAt: now,
    };

    storeDb.orders[idx] = updatedOrder;
    commitStoreChange(['orders']);

    if (newNotifications.length > 0) {
      const topNotif = newNotifications[newNotifications.length - 1];
      void dispatchWebPushAlert(
        {
          id: String(topNotif.id || `del-${Date.now()}`),
          title: String(topNotif.title || `Order ${orderNumber} • Delivered`),
          body: String(topNotif.message || ''),
          url: `/order/${encodeURIComponent(orderNumber)}`,
          tag: `order-delivered-${orderNumber}`,
          customerAccountId,
          customerEmail,
        },
        true
      );
    }

    res.json({
      ok: true,
      orderNumber,
      fulfillmentStatus: 'Delivered',
      paymentStatus: nextPayCanonical,
      paymentMethod: nextPayMethod,
      paymentReference: nextPayRef,
      collectedAmountInr: nextPayCanonical === 'Paid' ? collectedAmount : 0,
      deliveredAt: now,
    });
  });

  // =========================================================================
  // 5B. ACCURATE DELIVERY LOCATION & INDIAN PIN CODE VERIFICATION API
  //     Server-side proxy with strict validation, rate limiting, TTL caching,
  //     distance verification, and India Post cross-check (zero frontend keys).
  // =========================================================================
  const LOCATION_RATE_WINDOW_MS = 60_000;
  const LOCATION_RATE_MAX_PER_IP = 45;
  const locationRateMap = new Map<string, { count: number; resetAt: number }>();

  interface CachedLocationEntry<T> {
    data: T;
    expiresAt: number;
  }
  const pincodeCache = new Map<
    string,
    CachedLocationEntry<{
      locality: string;
      district: string;
      state: string;
      pincode: string;
      country: string;
      postOffices: string[];
      suggestions: Array<{
        postOffice: string;
        locality: string;
        block?: string;
        district: string;
        state: string;
        pincode: string;
        branchType?: string;
        deliveryStatus?: string;
      }>;
    }>
  >();
  const reverseCache = new Map<
    string,
    CachedLocationEntry<{
      locality: string;
      district: string;
      state: string;
      pincode: string;
      formattedAddress: string;
      country: string;
      latitude: number;
      longitude: number;
      distanceMeters: number;
      verified: boolean;
      needsPincode: boolean;
      suggestions?: Array<{
        postOffice: string;
        locality: string;
        block?: string;
        district: string;
        state: string;
        pincode: string;
        branchType?: string;
        deliveryStatus?: string;
      }>;
    }>
  >();

  const SERVER_VERIFIED_FALLBACK_PINS: Record<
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

  function setBoundedCache<T>(map: Map<string, T>, key: string, value: T, maxSize = 2000): void {
    if (map.size >= maxSize) {
      const oldestKey = map.keys().next().value;
      if (oldestKey !== undefined) map.delete(oldestKey);
    }
    map.set(key, value);
  }

  function checkLocationRateLimit(req: Request): boolean {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    if (locationRateMap.size > 5000) {
      for (const [k, v] of locationRateMap) {
        if (v.resetAt <= now) locationRateMap.delete(k);
      }
    }
    const existing = locationRateMap.get(ip);
    if (!existing || existing.resetAt <= now) {
      locationRateMap.set(ip, { count: 1, resetAt: now + LOCATION_RATE_WINDOW_MS });
      return true;
    }
    if (existing.count >= LOCATION_RATE_MAX_PER_IP) {
      return false;
    }
    existing.count += 1;
    return true;
  }

  function serverHaversineMeters(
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
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  async function fetchJsonWithTimeout(
    url: string,
    timeoutMs: number,
    headers: Record<string, string> = {}
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GiftKartStore/1.0 (+https://giftkart.online)',
          ...headers,
        },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function normalizeCleanField(value?: string | null): string {
    const trimmed = String(value || '').trim().replace(/\s+/g, ' ');
    if (!trimmed || trimmed.toUpperCase() === 'NA' || trimmed.toUpperCase() === 'N/A') {
      return '';
    }
    return trimmed;
  }

  function buildFormattedAddress(parts: Array<string | undefined | null>): string {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of parts) {
      const clean = normalizeCleanField(part);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out.join(', ');
  }

  interface ServerPincodeSuggestion {
    postOffice: string;
    locality: string;
    block?: string;
    district: string;
    state: string;
    pincode: string;
    branchType?: string;
    deliveryStatus?: string;
  }

  async function lookupIndianPincodeServer(pincode: string): Promise<{
    found: boolean;
    unreachable?: boolean;
    data?: {
      locality: string;
      district: string;
      state: string;
      pincode: string;
      country: string;
      postOffices: string[];
      suggestions: ServerPincodeSuggestion[];
    };
  }> {
    const now = Date.now();
    const cached = pincodeCache.get(pincode);
    if (cached && cached.expiresAt > now) {
      return { found: true, data: cached.data };
    }

    let primaryNetworkError = false;

    // 1. Primary official India Post directory API
    try {
      const raw = (await fetchJsonWithTimeout(
        `https://api.postalpincode.in/pincode/${pincode}`,
        7000
      )) as Array<{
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
      const postOffices = Array.isArray(entry?.PostOffice) ? entry.PostOffice : [];

      if (entry?.Status === 'Success' && postOffices.length > 0) {
        const dedupedMap = new Map<string, ServerPincodeSuggestion>();
        for (const po of postOffices) {
          const name = normalizeCleanField(po.Name);
          const district = normalizeCleanField(po.District) || normalizeCleanField(po.Division);
          const state = normalizeCleanField(po.State);
          const block = normalizeCleanField(po.Block);
          const branchType = normalizeCleanField(po.BranchType);
          const deliveryStatus = normalizeCleanField(po.DeliveryStatus);
          if (!name || !state) continue;
          const key = name.toLowerCase();
          if (!dedupedMap.has(key)) {
            dedupedMap.set(key, {
              postOffice: name,
              locality: name,
              ...(block && block.toLowerCase() !== name.toLowerCase() ? { block } : {}),
              district,
              state,
              pincode,
              ...(branchType ? { branchType } : {}),
              ...(deliveryStatus ? { deliveryStatus } : {}),
            });
          }
        }

        const scoreSuggestion = (s: ServerPincodeSuggestion): number => {
          const isDelivery = s.deliveryStatus === 'Delivery';
          const isMainOffice =
            s.branchType === 'Sub Post Office' || s.branchType === 'Head Post Office';
          if (isDelivery && isMainOffice) return 0;
          if (isDelivery) return 1;
          if (isMainOffice) return 2;
          return 3;
        };

        const suggestions = Array.from(dedupedMap.values()).sort((a, b) => {
          const diff = scoreSuggestion(a) - scoreSuggestion(b);
          return diff !== 0 ? diff : a.postOffice.localeCompare(b.postOffice);
        });

        if (suggestions.length > 0) {
          const verifiedKnown = SERVER_VERIFIED_FALLBACK_PINS[pincode];
          const primarySuggestion =
            (verifiedKnown
              ? suggestions.find(
                  (s) => s.postOffice.toLowerCase() === verifiedKnown.locality.toLowerCase()
                )
              : undefined) ?? suggestions[0];

          const result = {
            locality: primarySuggestion.locality,
            district: primarySuggestion.district,
            state: primarySuggestion.state,
            pincode,
            country: 'India',
            postOffices: suggestions.map((s) => s.postOffice),
            suggestions,
          };
          setBoundedCache(pincodeCache, pincode, {
            data: result,
            expiresAt: now + 1000 * 60 * 60 * 24, // 24h
          });
          return { found: true, data: result };
        }
      }

      if (entry?.Status === 'Error' || entry?.Status === '404') {
        return { found: false };
      }
    } catch {
      primaryNetworkError = true;
    }

    // 2. Secondary real postal API fallback (Zippopotam.us India dataset — allowlisted URL only)
    if (primaryNetworkError) {
      try {
        const zippo = (await fetchJsonWithTimeout(
          `https://api.zippopotam.us/IN/${pincode}`,
          5000
        )) as {
          places?: Array<{
            'place name'?: string;
            state?: string;
          }>;
        };
        const places = Array.isArray(zippo?.places) ? zippo.places : [];
        const suggestions: ServerPincodeSuggestion[] = [];
        const seen = new Set<string>();
        for (const place of places) {
          const name = normalizeCleanField(place['place name']);
          const state = normalizeCleanField(place.state);
          if (!name || !state) continue;
          const key = name.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          suggestions.push({
            postOffice: name,
            locality: name,
            district: '',
            state,
            pincode,
          });
        }
        if (suggestions.length > 0) {
          const result = {
            locality: suggestions[0].locality,
            district: suggestions[0].district,
            state: suggestions[0].state,
            pincode,
            country: 'India',
            postOffices: suggestions.map((s) => s.postOffice),
            suggestions,
          };
          setBoundedCache(pincodeCache, pincode, {
            data: result,
            expiresAt: now + 1000 * 60 * 60 * 6, // 6h
          });
          return { found: true, data: result };
        }
      } catch (err) {
        // Zippopotam returns HTTP 404 when a PIN genuinely does not exist
        if (err instanceof Error && err.message === 'HTTP 404') {
          return { found: false };
        }
      }

      // 3. Verified exact fallback ONLY when both real upstream APIs are temporarily unreachable
      const fallback = SERVER_VERIFIED_FALLBACK_PINS[pincode];
      if (fallback) {
        const suggestion: ServerPincodeSuggestion = {
          postOffice: fallback.locality,
          locality: fallback.locality,
          district: fallback.district,
          state: fallback.state,
          pincode,
        };
        return {
          found: true,
          data: {
            ...fallback,
            pincode,
            country: 'India',
            postOffices: [fallback.locality],
            suggestions: [suggestion],
          },
        };
      }
      return { found: false, unreachable: true };
    }

    return { found: false };
  }

  app.get('/api/location/pincode/:pincode', async (req, res) => {
    if (!checkLocationRateLimit(req)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many location requests. Please wait a moment and try again.',
      });
      return;
    }

    const pincode = String(req.params.pincode || '').trim();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      res.status(400).json({
        code: 'INVALID_PIN',
        error: 'Please enter a valid 6-digit Indian PIN code.',
      });
      return;
    }

    const lookup = await lookupIndianPincodeServer(pincode);
    if (!lookup.found || !lookup.data) {
      if (lookup.unreachable) {
        res.status(503).json({
          code: 'LOOKUP_UNAVAILABLE',
          error: 'PIN code verification service is temporarily unavailable. Please try again.',
        });
        return;
      }
      res.status(404).json({
        code: 'PIN_NOT_FOUND',
        error: 'PIN code not found. Please check the 6-digit Indian PIN code.',
      });
      return;
    }

    res.json(lookup.data);
  });

  app.get('/api/location/reverse', async (req, res) => {
    if (!checkLocationRateLimit(req)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many location requests. Please wait a moment and try again.',
      });
      return;
    }

    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      res.status(400).json({
        code: 'INVALID_COORDS',
        error: 'Valid GPS coordinates are required.',
      });
      return;
    }

    const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    const now = Date.now();
    const cached = reverseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.json(cached.data);
      return;
    }

    const MAX_ALLOWED_DISTANCE_METERS = 8000;
    let candidate: {
      locality: string;
      district: string;
      state: string;
      pincode: string;
      formattedAddress: string;
      distanceMeters: number;
    } | null = null;

    // Real reverse-geocoded address without a verified postal code (NEVER guess a PIN from coordinates)
    let addressOnlyCandidate: {
      locality: string;
      district: string;
      state: string;
      formattedAddress: string;
      distanceMeters: number;
    } | null = null;

    // 1. Optional server-side Google Geocoding API (only if configured in server env — never exposed to client)
    const googleKey = (process.env.GOOGLE_MAPS_GEOCODING_API_KEY || '').trim();
    if (googleKey) {
      try {
        const googleData = (await fetchJsonWithTimeout(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
            `${lat},${lon}`
          )}&language=en&key=${encodeURIComponent(googleKey)}`,
          6000
        )) as {
          status?: string;
          results?: Array<{
            formatted_address?: string;
            address_components?: Array<{ long_name?: string; types?: string[] }>;
            geometry?: { location?: { lat?: number; lng?: number } };
          }>;
        };

        if (googleData.status === 'OK' && Array.isArray(googleData.results)) {
          for (const item of googleData.results) {
            const comps = item.address_components ?? [];
            const findComp = (...types: string[]) =>
              comps.find((c) => types.some((t) => c.types?.includes(t)))?.long_name?.trim() || '';
            const postcode = findComp('postal_code').replace(/\D/g, '');
            const locality =
              findComp('sublocality_level_1', 'sublocality', 'neighborhood') ||
              findComp('locality') ||
              findComp('administrative_area_level_3');
            const district = findComp('administrative_area_level_3', 'administrative_area_level_2');
            const state = findComp('administrative_area_level_1');
            const resLat = Number(item.geometry?.location?.lat);
            const resLon = Number(item.geometry?.location?.lng);
            const dist =
              Number.isFinite(resLat) && Number.isFinite(resLon)
                ? serverHaversineMeters(lat, lon, resLat, resLon)
                : 0;
            const formatted =
              normalizeCleanField(item.formatted_address) ||
              buildFormattedAddress([locality, district, state]);

            if (dist <= MAX_ALLOWED_DISTANCE_METERS && locality && state) {
              if (!addressOnlyCandidate) {
                addressOnlyCandidate = {
                  locality,
                  district,
                  state,
                  formattedAddress: formatted,
                  distanceMeters: Math.round(dist),
                };
              }
              if (/^[1-9]\d{5}$/.test(postcode)) {
                candidate = {
                  locality,
                  district,
                  state,
                  pincode: postcode,
                  formattedAddress: formatted,
                  distanceMeters: Math.round(dist),
                };
                break;
              }
            }
          }
        }
      } catch {
        // Fall through to Nominatim
      }
    }

    // 2. Primary Open-Data High-Precision Reverse Geocoder: OpenStreetMap Nominatim (zoom=18)
    if (!candidate) {
      try {
        const nom = (await fetchJsonWithTimeout(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
            String(lat)
          )}&lon=${encodeURIComponent(String(lon))}&zoom=18&addressdetails=1&accept-language=en`,
          7000
        )) as {
          lat?: string;
          lon?: string;
          display_name?: string;
          address?: {
            road?: string;
            neighbourhood?: string;
            suburb?: string;
            village?: string;
            hamlet?: string;
            town?: string;
            city_district?: string;
            city?: string;
            county?: string;
            state_district?: string;
            state?: string;
            postcode?: string;
            country_code?: string;
          };
        };

        const addr = nom?.address ?? {};
        const resLat = Number(nom?.lat);
        const resLon = Number(nom?.lon);
        const dist =
          Number.isFinite(resLat) && Number.isFinite(resLon)
            ? serverHaversineMeters(lat, lon, resLat, resLon)
            : 0;

        const postcodeRaw = String(addr.postcode || '').replace(/\D/g, '').trim();
        const locality = normalizeCleanField(
          addr.village ||
            addr.hamlet ||
            addr.suburb ||
            addr.neighbourhood ||
            addr.town ||
            addr.city_district ||
            addr.city ||
            ''
        );
        const district = normalizeCleanField(addr.state_district || addr.county || addr.city || '');
        const state = normalizeCleanField(addr.state || '');
        const formatted = buildFormattedAddress([
          addr.road,
          locality,
          addr.county,
          district,
          state,
        ]);

        if (dist <= MAX_ALLOWED_DISTANCE_METERS && state) {
          if (locality && !addressOnlyCandidate) {
            addressOnlyCandidate = {
              locality,
              district,
              state,
              formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
              distanceMeters: Math.round(dist),
            };
          }
          if (/^[1-9]\d{5}$/.test(postcodeRaw)) {
            candidate = {
              locality,
              district,
              state,
              pincode: postcodeRaw,
              formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
              distanceMeters: Math.round(dist),
            };
          }
        }
      } catch {
        // Fall through to Photon
      }
    }

    // 3. Secondary High-Precision Reverse Geocoder: Photon (Komoot)
    if (!candidate) {
      try {
        const photon = (await fetchJsonWithTimeout(
          `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
            String(lat)
          )}&lon=${encodeURIComponent(String(lon))}&lang=en`,
          6500
        )) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: {
              name?: string;
              street?: string;
              locality?: string;
              district?: string;
              city?: string;
              county?: string;
              state?: string;
              postcode?: string;
            };
          }>;
        };

        const features = Array.isArray(photon?.features) ? photon.features : [];
        for (const feat of features) {
          const props = feat.properties ?? {};
          const coords = feat.geometry?.coordinates;
          const dist =
            Array.isArray(coords) && coords.length === 2
              ? serverHaversineMeters(lat, lon, Number(coords[1]), Number(coords[0]))
              : 0;
          const postcodeRaw = String(props.postcode || '').replace(/\D/g, '').trim();
          const locality = normalizeCleanField(
            props.locality || props.district || props.name || props.city || ''
          );
          const district = normalizeCleanField(props.county || props.city || '');
          const state = normalizeCleanField(props.state || '');
          const formatted = buildFormattedAddress([
            props.street,
            locality,
            district,
            state,
          ]);

          if (dist <= MAX_ALLOWED_DISTANCE_METERS && state) {
            if (locality && !addressOnlyCandidate) {
              addressOnlyCandidate = {
                locality,
                district,
                state,
                formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
                distanceMeters: Math.round(dist),
              };
            }
            if (/^[1-9]\d{5}$/.test(postcodeRaw)) {
              candidate = {
                locality,
                district,
                state,
                pincode: postcodeRaw,
                formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
                distanceMeters: Math.round(dist),
              };
              break;
            }
          }
        }
      } catch {
        // No further fallback — never fabricate location or guess PIN from coordinates
      }
    }

    // Helper to return honest reverse-geocoded address without guessing any PIN code
    const sendAddressOnlyResponse = (addrOnly: NonNullable<typeof addressOnlyCandidate>) => {
      const payload = {
        locality: addrOnly.locality,
        district: addrOnly.district,
        state: addrOnly.state,
        pincode: '',
        formattedAddress: addrOnly.formattedAddress,
        country: 'India',
        latitude: lat,
        longitude: lon,
        distanceMeters: addrOnly.distanceMeters,
        verified: true,
        needsPincode: true,
      };
      setBoundedCache(reverseCache, cacheKey, {
        data: payload,
        expiresAt: now + 1000 * 60 * 10,
      });
      res.json(payload);
    };

    if (!candidate) {
      if (addressOnlyCandidate) {
        sendAddressOnlyResponse(addressOnlyCandidate);
        return;
      }
      res.status(422).json({
        code: 'REVERSE_GEOCODE_FAILED',
        error:
          'Could not verify an exact nearby locality from your GPS coordinates. Please enter your 6-digit PIN code manually.',
      });
      return;
    }

    // 4. Cross-verify the returned PIN code against India Post records to prevent wrong-area PINs
    const pinCheck = await lookupIndianPincodeServer(candidate.pincode);
    if (pinCheck.found && pinCheck.data) {
      const geocodeStateNorm = candidate.state.toLowerCase();
      const postStateNorm = pinCheck.data.state.toLowerCase();
      // Reject mismatched PIN — return honest locality without guessing a PIN
      if (
        geocodeStateNorm &&
        postStateNorm &&
        !geocodeStateNorm.includes(postStateNorm) &&
        !postStateNorm.includes(geocodeStateNorm)
      ) {
        if (addressOnlyCandidate) {
          sendAddressOnlyResponse(addressOnlyCandidate);
          return;
        }
        res.status(422).json({
          code: 'LOCATION_MISMATCH',
          error:
            'Detected PIN code did not match your GPS region. Please enter your 6-digit PIN code manually.',
        });
        return;
      }

      const matchedOffice = candidate.locality
        ? pinCheck.data.postOffices.find(
            (po) => po.toLowerCase() === candidate!.locality.toLowerCase()
          )
        : undefined;
      const finalLocality = matchedOffice || candidate.locality || pinCheck.data.locality;
      const finalDistrict = pinCheck.data.district || candidate.district;
      const finalState = pinCheck.data.state || candidate.state;
      const finalPayload = {
        locality: finalLocality,
        district: finalDistrict,
        state: finalState,
        pincode: candidate.pincode,
        formattedAddress:
          candidate.formattedAddress ||
          buildFormattedAddress([finalLocality, finalDistrict, finalState]),
        country: 'India',
        latitude: lat,
        longitude: lon,
        distanceMeters: candidate.distanceMeters,
        verified: true,
        needsPincode: false,
        suggestions: pinCheck.data.suggestions,
      };
      setBoundedCache(reverseCache, cacheKey, {
        data: finalPayload,
        expiresAt: now + 1000 * 60 * 15, // 15 min
      });
      res.json(finalPayload);
      return;
    }

    if (!pinCheck.found && !pinCheck.unreachable) {
      // India Post explicitly says this PIN does not exist — never use it; show honest locality if available
      if (addressOnlyCandidate) {
        sendAddressOnlyResponse(addressOnlyCandidate);
        return;
      }
      res.status(422).json({
        code: 'PIN_NOT_FOUND',
        error:
          'GPS returned an unverified PIN code. Please enter your 6-digit delivery PIN code manually.',
      });
      return;
    }

    if (!candidate.locality) {
      res.status(422).json({
        code: 'REVERSE_GEOCODE_FAILED',
        error:
          'Could not verify your exact locality name from GPS. Please enter your 6-digit PIN code manually.',
      });
      return;
    }

    // If India Post was temporarily unreachable, return the distance-verified Nominatim/Photon result
    const verifiedPayload = {
      locality: candidate.locality,
      district: candidate.district,
      state: candidate.state,
      pincode: candidate.pincode,
      formattedAddress:
        candidate.formattedAddress ||
        buildFormattedAddress([candidate.locality, candidate.district, candidate.state]),
      country: 'India',
      latitude: lat,
      longitude: lon,
      distanceMeters: candidate.distanceMeters,
      verified: true,
      needsPincode: false,
    };
    setBoundedCache(reverseCache, cacheKey, {
      data: verifiedPayload,
      expiresAt: now + 1000 * 60 * 10,
    });
    res.json(verifiedPayload);
  });

  // =========================================================================
  // 6. VITE DEV MIDDLEWARE OR PRODUCTION STATIC ASSETS
  // =========================================================================
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'sw.js'));
    });
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Safe generic error handler (never exposes stack traces, DB schemas, or secrets)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      err && typeof err === 'object' && 'status' in err
        ? Number((err as { status?: number }).status)
        : 500;
    const errType =
      err && typeof err === 'object' && 'type' in err
        ? String((err as { type?: string }).type)
        : '';

    if (status === 413 || errType === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (status === 400 || errType === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    console.error('[GiftKart Server] Unhandled request error:', err instanceof Error ? err.message : 'Unexpected error');
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GiftKart Server] Live sync server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[GiftKart Server] Fatal startup error:', err);
  process.exit(1);
});
