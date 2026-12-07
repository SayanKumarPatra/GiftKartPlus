# GiftKart — Complete Routes & Navigation Map

`src/routes/AppRouter.tsx` টপ-লেভেলে URL প্রিফিক্স অনুযায়ী অ্যাপটিকে ৩টি বিচ্ছিন্ন প্যানেল শেলে ভাগ করে:
1. `/delivery` বা `/delivery/*` (Case-insensitive, যেমন `/Delivery`) → `DeliveryPanelShell`
2. `/admin` বা `/admin/*` → `AdminPanelShell`
3. বাকি সব রুট (`/*`) → `StorefrontPanelShell`

---

## 1. Customer Storefront Routes (`src/panels/StorefrontPanelShell.tsx`)

সব স্টোরফ্রন্ট রুট `StorefrontLayout`-এর ভেতরে রেন্ডার হয়।

| Route Path | উদ্দেশ্য | ব্যবহারকারী | Auth Requirement | Component (`File`) | প্রধান Functionality |
|---|---|---|---|---|---|
| `/` | হোমপেজ | Public / Customer | None | `HomePage` (`src/pages/storefront/HomePage.tsx`) | Desktop হিরো স্লাইডার / Mobile অ্যানিমেটেড হিরো, ক্যাটাগরি গ্রিড, Today's Deals, Trending Gifts, ক্যাটাগরি শোকেস। |
| `/shop` | সম্পূর্ণ প্রোডাক্ট ক্যাটালগ | Public / Customer | None | `ShopPage` (`src/pages/storefront/CatalogPages.tsx`) | সার্চ, ক্যাটাগরি/অকেশন/প্রাইস ফিল্টার ও সর্টিং। |
| `/categories` | মোবাইল/ডেস্কটপ ক্যাটাগরি ব্রাউজার | Public / Customer | None | `MobileCategoriesPage` (`src/components/storefront/MobileCategoriesPage.tsx`) | ক্যাটাগরি ও সাবক্যাটাগরি ভার্টিকাল নেভিগেশন। |
| `/category/:slug` | নির্দিষ্ট ক্যাটাগরির পণ্য | Public / Customer | None | `CategoryPage` (`src/pages/storefront/CatalogPages.tsx`) | স্লাগ অনুযায়ী ক্যাটাগরি/সাবক্যাটাগরি ফিল্টার্ড প্রোডাক্ট লিস্ট। |
| `/product/:slug` | প্রোডাক্ট ডিটেইলস পেজ | Public / Customer | None | `ProductDetailPage` (`src/pages/storefront/ProductDetailPage.tsx`) | ইমেজ গ্যালারি, ভ্যারিয়েন্ট, পার্সোনালাইজেশন, পিনকোড ডেলিভারি এস্টিমেট, রিভিউ, Add to Cart / Buy Now। |
| `/cart` | শপিং কার্ট | Public / Customer | None | `CartPage` (`src/pages/storefront/CartAndCheckoutPages.tsx`) | আইটেম কোয়ান্টিটি আপডেট, রিমুভ, প্রাইস ব্রেকডাউন, চেকআউট লিংক। |
| `/checkout` | চেকআউট ও অর্ডার প্লেসমেন্ট | Customer | Customer Login (প্রম্পট/সাইন-ইন) | `CheckoutPage` (`src/pages/storefront/CartAndCheckoutPages.tsx`) | ঠিকানা নির্বাচন/GPS অটোফিল, কুপন অ্যাপ্লাই, COD অর্ডার প্লেস (`place_giftkart_order`)। |
| `/order-confirmation/:orderId` | অর্ডার সফল কনফার্মেশন | Customer | Customer Session | `OrderConfirmationPage` (`src/pages/storefront/CartAndCheckoutPages.tsx`) | অর্ডার সামারি, Lottie সাকসেস অ্যানিমেশন, অর্ডার ট্র্যাকিং ও My Orders লিংক। |
| `/account` | কাস্টমার অ্যাকাউন্ট ও লগইন | Public / Customer | None (লগইন না থাকলে Auth ফর্ম) | `CustomerAccountPage` (`src/pages/storefront/AccountAndOrderPages.tsx`) | Email/Password ও Google OAuth লগইন/রেজিস্ট্রেশন, প্রোফাইল এডিট, অ্যাভাটার আপলোড, ঠিকানা ও প্রেফারেন্স। |
| `/reset-password` | পাসওয়ার্ড রিসেট | Public / Customer | Recovery Link Token | `CustomerAccountPage` (`src/pages/storefront/AccountAndOrderPages.tsx`) | Supabase Auth রিকভারি লিংক থেকে নতুন পাসওয়ার্ড সেট। |
| `/my-orders` | কাস্টমার অর্ডার হিস্ট্রি | Customer | Customer Login | `MyOrdersPage` (`src/pages/storefront/AccountAndOrderPages.tsx`) | সব অর্ডার তালিকা, স্ট্যাটাস ফিল্টার, ডিটেইলস, ক্যান্সেল, অ্যাড্রেস চেঞ্জ রিকোয়েস্ট, ডেলিভার্ড ইনভয়েস PDF ও রিভিউ। |
| `/wishlist` | সেভ করা উইশলিস্ট | Public / Customer | Optional (সিঙ্কের জন্য লগইন) | `WishlistPage` (`src/pages/storefront/CustomerExtraPages.tsx`) | উইশলিস্ট আইটেম দেখা, রিমুভ ও কার্টে যোগ। |
| `/track-order` | পাবলিক অর্ডার ট্র্যাকিং | Public / Customer | None | `OrderTrackingPage` (`src/pages/storefront/CustomerExtraPages.tsx`) | Order Number (`GK-YYYY-XXXX`) দিয়ে PII-মাস্কড লাইভ ট্র্যাকিং ও ভ্যান প্রগ্রেস অ্যানিমেশন। |
| `/about` | আমাদের সম্পর্কে | Public | None | `AboutUsPage` (`src/pages/storefront/InfoAndPolicyPages.tsx`) | GiftKart ব্র্যান্ড পরিচিতি ও স্টুডিও তথ্য। |
| `/contact` | যোগাযোগ | Public | None | `ContactUsPage` (`src/pages/storefront/InfoAndPolicyPages.tsx`) | ফোন, ইমেইল, WhatsApp ও লোকেশন তথ্য। |
| `/faq` | সাধারণ প্রশ্নোত্তর | Public | None | `FaqPage` (`src/pages/storefront/InfoAndPolicyPages.tsx`) | অর্ডার, ডেলিভারি, কাস্টমাইজেশন ও পেমেন্ট FAQ। |
| `/help` | হেল্প ও সাপোর্ট সেন্টার | Public / Customer | None | `MobileHelpSupportPage` (`src/components/storefront/MobileHelpSupportPage.tsx`) | কাস্টমার সাপোর্ট শর্টকাট, অর্ডার হেল্প ও WhatsApp কন্টাক্ট। |
| `/privacy-policy` | প্রাইভেসি পলিসি | Public | None | `PolicyPage type="privacy"` (`InfoAndPolicyPages.tsx`) | ডায়নামিক `store_settings.policies` থেকে প্রাইভেসি পলিসি। |
| `/terms-and-conditions` | শর্তাবলি | Public | None | `PolicyPage type="terms"` (`InfoAndPolicyPages.tsx`) | Terms & Conditions। |
| `/refund-policy` | রিফান্ড ও ক্যান্সেলেশন পলিসি | Public | None | `PolicyPage type="refund"` (`InfoAndPolicyPages.tsx`) | Refund & Cancellation Policy। |
| `*` | 404 Not Found | Public | None | `NotFoundPage` (`src/pages/storefront/CustomerExtraPages.tsx`) | অকার্যকর URL-এর জন্য ফলব্যাক পেজ। |

---

## 2. Admin Panel Routes (`src/panels/AdminPanelShell.tsx`)

`/admin/login` বাদে বাকি সমস্ত রুট `AdminRouteGuard` এবং `AdminLayout`-এর দ্বারা সুরক্ষিত।

| Route Path | উদ্দেশ্য | ব্যবহারকারী | Auth Requirement | Component (`File`) | প্রধান Functionality |
|---|---|---|---|---|---|
| `/admin/login` | অ্যাডমিন লগইন | Admin | Public (লগইন থাকলে ড্যাশবোর্ডে রিডাইরেক্ট) | `AdminLoginPage` (`src/pages/admin/AdminLoginPage.tsx`) | ইমেইল/পাসওয়ার্ড দিয়ে সিঙ্গেল-অ্যাডমিন (`admin.giftkart@gmail.com`) সাইন-ইন। |
| `/admin` | ড্যাশবোর্ড রিডাইরেক্ট | Admin | Admin Auth | `Navigate` → `/admin/dashboard` | `/admin/dashboard`-এ রিডাইরেক্ট করে। |
| `/admin/dashboard` | অ্যাডমিন ড্যাশবোর্ড | Admin | Admin Auth (`AdminRouteGuard`) | `AdminDashboardPage` (`src/pages/admin/AdminDashboardAndMorePages.tsx`) | অর্ডার, রেভিনিউ, কাস্টমার, রিভিউ KPI ও রিসেন্ট অর্ডার ওভারভিউ। |
| `/admin/products` | প্রোডাক্ট ম্যানেজমেন্ট | Admin | Admin Auth | `AdminProductsPage` (`src/pages/admin/AdminProductsPage.tsx`) | প্রোডাক্ট তৈরি, এডিট, স্টক, ভ্যারিয়েন্ট, ছবি আপলোড ও আর্কাইভ। |
| `/admin/categories` | ক্যাটাগরি ও সাবক্যাটাগরি | Admin | Admin Auth | `AdminCategoriesPage` (`src/pages/admin/AdminCategoriesPage.tsx`) | ক্যাটাগরি/সাবক্যাটাগরি CRUD (+ অস্থায়ী `TempStep5CategoryMigrationTest`)। |
| `/admin/orders` | অর্ডার ও শিপিং ম্যানেজমেন্ট | Admin | Admin Auth | `AdminOrdersPage` (`src/pages/admin/AdminOrdersPage.tsx`) | সার্ভার-সাইড পেজিনেটেড অর্ডার, স্ট্যাটাস আপডেট (`Out for Delivery` পর্যন্ত), বারকোড, অ্যাড্রেস চেঞ্জ অ্যাপ্রুভাল, ইনভয়েস PDF। |
| `/admin/payments` | পেমেন্ট মনিটরিং (Read-Only) | Admin | Admin Auth | `AdminPaymentsPage` (`src/pages/admin/AdminPaymentsPage.tsx`) | পেমেন্ট হিস্ট্রি/UTR দেখা ও সফট-ডিলিট; কালেকশন/কনফার্মেশন লকড (`Delivery Portal Only`)। |
| `/admin/customers` | কাস্টমার ডিরেক্টরি | Admin | Admin Auth | `AdminCustomersPage` (`src/pages/admin/AdminCustomersPage.tsx`) | কাস্টমার তালিকা, ব্লক/আনব্লক, সফট ডিলিট। |
| `/admin/banners` | ব্যানার ও মোবাইল অ্যানিমেশন | Admin | Admin Auth | `AdminBannerPage` (`src/pages/admin/AdminBannerPage.tsx`) | ডেস্কটপ হিরো স্লাইডার ও মোবাইল ভিডিও/অ্যানিমেশন ব্যানার পাবলিশ/রোলব্যাক। |
| `/admin/offers` | কুপন ও অফার | Admin | Admin Auth | `AdminOffersPage` (`src/pages/admin/AdminOffersPage.tsx`) | ডিসকাউন্ট কুপন তৈরি, মেয়াদ ও মিনিমাম অর্ডার সেট। |
| `/admin/reviews` | রিভিউ মডারেশন | Admin | Admin Auth | `AdminReviewsPage` (`src/pages/admin/AdminReviewsPage.tsx`) | কাস্টমার রিভিউ অ্যাপ্রুভ/আনঅ্যাপ্রুভ ও ডিলিট। |
| `/admin/notifications` | নোটিফিকেশন সেন্টার | Admin | Admin Auth | `AdminNotificationsPage` (`src/pages/admin/AdminNotificationsPage.tsx`) | স্টোর ব্রডকাস্ট তৈরি ও অর্ডার নোটিফিকেশন লগ। |
| `/admin/settings` | ওয়েবসাইট ও ডেলিভারি সেটিংস | Admin | Admin Auth | `AdminSettingsPage` (`src/pages/admin/AdminSettingsPage.tsx`) | স্টোর ইনফো, ডেলিভারি জোন, Delivery Portal PIN & UPI QR কনফিগ, SEO, Social, Policies। |
| `/admin/security` | সিকিউরিটি ও অডিট লগ | Admin | Admin Auth | `AdminSecurityPage` (`src/pages/admin/AdminSecurityPage.tsx`) | পাসওয়ার্ড পরিবর্তন ও `admin_activity_logs`। |
| `/admin/recently-deleted` | রিসাইকেল বিন | Admin | Admin Auth | `AdminRecentlyDeletedPage` (`src/pages/admin/AdminRecentlyDeletedPage.tsx`) | সফট-ডিলিট করা Customer, Order ও Payment রিস্টোর বা পার্মানেন্ট ডিলিট। |
| `/admin/*` | আনম্যাচড অ্যাডমিন রুট | Admin | Admin Auth | `Navigate` → `/admin/dashboard` | ড্যাশবোর্ডে রিডাইরেক্ট করে। |

---

## 3. Delivery Portal Routes (`src/panels/DeliveryPanelShell.tsx`)

`AppRouter.tsx` কেস-ইনসেন্সিটিভ ম্যাচিং (`/delivery` এবং `/Delivery` উভয়ই) সাপোর্ট করে।

| Route Path | উদ্দেশ্য | ব্যবহারকারী | Auth Requirement | Component (`File`) | প্রধান Functionality |
|---|---|---|---|---|---|
| `/delivery` / `/Delivery` | ডেলিভারি পার্টনার পোর্টাল | Delivery Partner | Delivery PIN (React মেমোরি সেশন, `delivery_verify_pin` RPC) | `DeliveryPortalPage` (`src/pages/delivery/DeliveryPortalPage.tsx`) | PIN আনলক, Order ID সার্চ, ক্যামেরা Barcode/QR স্ক্যানার (`DeliveryBarcodeScannerModal`), অর্ডার ডিটেইলস, Cash বা Dynamic UPI QR + UTR পেমেন্ট সংগ্রহ ও ডেলিভারি কনফার্ম (`delivery_complete_order`)। |
| `/delivery/*` | যেকোনো সাবপাথ | Delivery Partner | Delivery PIN | `DeliveryPortalPage` | মূল ডেলিভারি পোর্টালে রেন্ডার হয়। |

---

## 4. API & Serverless Routes

| Endpoint | Runtime | Auth Requirement | কাজ |
|---|---|---|---|
| `GET /api/location/pincode/:pincode` | Vercel Serverless / Express | Public | পিনকোড থেকে পোস্ট অফিস, শহর ও জেলা লুকআপ। |
| `GET /api/location/reverse?lat=&lon=` | Vercel Serverless / Express | Public | GPS কোঅর্ডিনেট থেকে ঠিকানা ও পিনকোড রিভার্স জিওকোড। |
| `POST /functions/v1/giftkart-telegram-notify` | Supabase Edge Function | `x-giftkart-webhook-secret` | নতুন অর্ডার ও কাস্টমার রেজিস্ট্রেশনে Telegram অ্যাডমিন অ্যালার্ট। |
| `/api/store/*`, `/api/auth/*`, `/api/admin/*`, `/api/delivery/*`, `/api/push/*` | Express (`server.ts`) only | Session / Admin / Delivery Bearer Token | লোকাল/Supabase-বিহীন ফলব্যাক ব্যাকএন্ড রুট। |

---

*সংশ্লিষ্ট ডকুমেন্ট: [Feature Documentation](./FEATURE_DOCUMENTATION.md) · [Security Documentation](./SECURITY_DOCUMENTATION.md) · [Project Overview](./PROJECT_OVERVIEW.md)*
