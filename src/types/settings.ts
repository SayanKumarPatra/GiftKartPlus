import type { OccasionTag } from './catalog';

export interface DeliveryZone {
  id: string;
  name: string;
  state: string;
  chargeInr: number;
  freeDeliveryAboveInr: number;
  estimatedDays: string;
  isActive: boolean;
}

export type CouponDiscountType = 'PERCENTAGE' | 'FLAT_INR';

export interface Coupon {
  id: string;
  code: string;
  title?: string;
  description: string;
  discountType: CouponDiscountType;
  value: number;
  minOrderInr: number;
  maxDiscountInr?: number;
  validFrom?: string;
  validUntil?: string;
  linkedBannerId?: string;
  isActive: boolean;
  createdAt: string;
}

export type MobileBannerMode = 'SLIDING_BANNER' | 'ANIMATED_HERO';

export type MobileAnimationFormat =
  | 'mp4'
  | 'webm'
  | 'gif'
  | 'png'
  | 'webp'
  | 'rive'
  | 'lottie';

export type MobileAnimationStatus = 'DRAFT' | 'PUBLISHED' | 'BACKUP' | 'DISABLED';

export interface MobileAnimationBanner {
  id: string;
  fileName: string;
  storageBucket: string;
  storagePath: string;
  publicUrl: string;
  fileFormat: MobileAnimationFormat;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds?: number | null;
  width?: number | null;
  height?: number | null;
  videoCodec?: string | null;
  posterUrl?: string | null;
  posterStoragePath?: string | null;
  status: MobileAnimationStatus;
  uploadedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export type PopupDeviceType = 'mobile' | 'desktop';

export type PopupFrequencyUnit = 'seconds' | 'minutes' | 'hours';

export interface PopupDeviceConfig {
  enabled: boolean;
  imageUrl: string;
  storagePath?: string;
  imageWidth?: number;
  imageHeight?: number;
  delaySeconds: number;
  frequencyValue: number;
  frequencyUnit: PopupFrequencyUnit;
  campaignVersion: string;
  updatedAt?: string;
}

export interface PopupOffersConfig {
  mobile: PopupDeviceConfig;
  desktop: PopupDeviceConfig;
}

export interface StoreBanner {
  enabled: boolean;
  headline: string;
  subheadline: string;
  ctaLabel: string;
  ctaHref: string;
  mobileBannerMode?: MobileBannerMode;
  animationMaxSizeMb?: number;
  activeAnimationId?: string;
  activeAnimationUrl?: string;
  activeAnimationFormat?: MobileAnimationFormat;
  activeAnimationMimeType?: string;
  activeAnimationPosterUrl?: string | null;
  activeAnimationWidth?: number | null;
  activeAnimationHeight?: number | null;
  activeAnimationUpdatedAt?: string;
  popupOffers?: PopupOffersConfig;
}

export interface HeroSlide {
  id: string;
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
  occasionTag?: OccasionTag;
  isActive: boolean;
  sortOrder: number;
}

export interface AnnouncementBarConfig {
  enabled: boolean;
  desktopText: string;
  mobileText: string;
  showSupportLink: boolean;
  showTrackOrderLink: boolean;
}

export interface NewsletterConfig {
  enabled: boolean;
  heading: string;
  description: string;
  buttonLabel: string;
}

export interface PageContentConfig {
  aboutHeadline: string;
  aboutStory: string;
  customizationHeadline: string;
  customizationNote: string;
}

export interface StoreSocialLinks {
  instagram: string;
  facebook: string;
  whatsapp: string;
  googleReview?: string;
  youtube: string;
}

export interface StoreSeoConfig {
  title: string;
  description: string;
}

export interface StorePoliciesConfig {
  privacyPolicy: string;
  termsAndConditions: string;
  refundPolicy: string;
}

export interface StoreFooterConfig {
  description: string;
  copyrightText: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  email: string;
  addressLine1: string;
  area: string;
  landmark?: string;
  deliveryZoneId: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  productName: string;
  orderId?: string;
  orderNumber?: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  authorName: string;
  rating: number;
  comment: string;
  photos?: string[];
  verifiedPurchase?: boolean;
  isSampleData: boolean;
  isApproved: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  subscribedAt: string;
}

export type NotificationTargetAudience = 'ALL_REGISTERED_USERS';

export interface StoreNotification {
  id: string;
  title: string;
  message: string;
  targetAudience: NotificationTargetAudience;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  logoUrl?: string;
  maintenanceMode?: boolean;
  currencyCode: 'INR';
  currencySymbol: '₹';
  supportEmail: string;
  supportPhone: string;
  serviceCitiesSummary: string;
  deliveryZones: DeliveryZone[];
  banner: StoreBanner;
  heroSlides: HeroSlide[];
  announcement: AnnouncementBarConfig;
  newsletter: NewsletterConfig;
  pageContent: PageContentConfig;
  socialLinks?: StoreSocialLinks;
  seo?: StoreSeoConfig;
  policies?: StorePoliciesConfig;
  footerContent?: StoreFooterConfig;
  notifications?: StoreNotification[];
  contactVersion?: number;
}
