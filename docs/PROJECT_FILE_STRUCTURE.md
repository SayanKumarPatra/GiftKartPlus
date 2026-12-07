# GiftKart — Complete Project File Structure

এই ডকুমেন্টে GiftKart প্রজেক্টের সম্পূর্ণ Folder ও File Structure এবং প্রতিটি গুরুত্বপূর্ণ ফাইলের নির্দিষ্ট ভূমিকা ব্যাখ্যা করা হয়েছে।

---

## 1. Root Directory Structure

```text
/
├── index.html                  # Main HTML entry, Google Fonts (Inter + Tiro Bangla), PWA manifest, SW boot-recovery watchdog
├── package.json                # Dependencies ও npm scripts (dev, build, preview, lint, start)
├── tsconfig.json               # TypeScript compiler config (ES2022, react-jsx, noEmit)
├── vite.config.ts              # Vite 8 config, React + Tailwind v4 plugins, vendor manualChunks, es2020 target
├── vercel.json                 # Vercel SPA rewrite rules ও static/HTML Cache-Control headers
├── metadata.json               # AI Studio applet metadata (name, description, permissions)
├── .env.example                # Environment variable template (কোনো সিক্রেট নেই)
├── server.ts                   # Express dev/fallback backend (3,889 lines): disk JSON persistence, HMAC auth, SSE, Web Push, /api/location/*
├── api/                        # Vercel Serverless Functions (Production Location APIs)
├── public/                     # Static assets, PWA icons, manifest, Service Worker (sw.js)
├── src/                        # Main React + TypeScript Frontend Application
├── supabase/                   # PostgreSQL SQL Migrations (001-007), config.toml, Deno Edge Function
└── docs/                       # Complete Developer Audit Documentation (এই ফোল্ডার)
```

---

## 2. Main Entry Files

| File | কাজ |
|---|---|
| `index.html` | অ্যাপের HTML শেল, SEO/OpenGraph মেটাডেটা, Google Fonts প্রিলোড, PWA আইকন এবং স্টেল ক্যাশ/চ্যাঙ্ক এরর রিকভারি ওয়াচডগ স্ক্রিপ্ট। |
| `src/main.tsx` | React root মাউন্ট (`createRoot`), `RootErrorBoundary` (স্ট্যাটিক চ্যাঙ্ক এরর হলে অটো-রিকভারি), Service Worker (`/sw.js`) রেজিস্ট্রেশন ও আপডেট হ্যান্ডলিং। |
| `src/App.tsx` | রুট অ্যাপ কম্পোনেন্ট — `BrowserRouter` এবং `AppRouter` রেন্ডার করে। |
| `src/routes/AppRouter.tsx` | টপ-লেভেল প্যানেল রাউটার: `/delivery/*`, `/admin/*`, এবং `/*` (Storefront)-কে আলাদা Lazy-loaded Shell-এ ভাগ করে। |
| `src/index.css` | গ্লোবাল বেস স্টাইল (`@import "tailwindcss";`, ফন্ট ও রুট ভ্যারিয়েবল)। |

---

## 3. Isolated Panel Shells & Layouts

| File | কাজ |
|---|---|
| `src/panels/StorefrontPanelShell.tsx` | Customer Storefront-এর সম্পূর্ণ প্রোভাইডার ট্রি (`ToastProvider`, `AuthProvider`, `LanguageProvider`, `CartProvider`, `LiveNotificationHost`, `StorefrontRealtimeController`), `storefront.css`, এবং সমস্ত স্টোরফ্রন্ট রুট। |
| `src/panels/AdminPanelShell.tsx` | Admin Panel-এর আইসোলেটেড শেল (`AuthProvider`, `AdminRealtimeController`, `AdminRouteGuard`, `AdminLayout`), `admin.css`, এবং সমস্ত `/admin/*` রুট। |
| `src/panels/DeliveryPanelShell.tsx` | Delivery Portal-এর জিরো-ব্লোট আইসোলেটেড শেল (`delivery.css` + `DeliveryPortalPage` মাত্র)। |
| `src/layouts/StorefrontLayout.tsx` | স্টোরফ্রন্ট শেল লেআউট — `useIsDesktop()` দিয়ে ভিউপোর্ট-অনুযায়ী `DesktopHeader` বনাম `MobileHeader` + `MobileBottomNav`, `SearchOverlay`, `CartDrawer`, `ProductShareHost`, `StorefrontFooter` রেন্ডার করে। |
| `src/layouts/AdminLayout.tsx` | অ্যাডমিন সাইডবার, টপবার, `AdminMobileBottomNav`, অর্ডার/রিভিউ ব্যাজ কাউন্টার এবং `AdminNavigationProvider` র‍্যাপার। |

---

## 4. Pages ও Routes (`src/pages/`)

### 4.1 Customer Storefront Pages (`src/pages/storefront/`)

| File | প্রধান Exports / কাজ |
|---|---|
| `HomePage.tsx` | `HomePage` — ভিউপোর্ট অনুযায়ী Desktop হোম সেকশন বা `MobileHomePage` রেন্ডার করে। |
| `CatalogPages.tsx` | `ShopPage`, `CategoryPage` — প্রোডাক্ট লিস্টিং, ক্যাটাগরি ফিল্টার, প্রাইস/অকেশন/সর্টিং ফিল্টার। |
| `ProductDetailPage.tsx` | `ProductDetailPage` — প্রোডাক্ট গ্যালারি, ভ্যারিয়েন্ট, পার্সোনালাইজেশন, রিভিউ ও Add to Cart/Buy Now। |
| `CartAndCheckoutPages.tsx` | `CartPage`, `CheckoutPage`, `OrderConfirmationPage` — কার্ট, চেকআউট (COD), কুপন, ডেলিভারি অ্যাড্রেস ও অর্ডার কনফার্মেশন। |
| `AccountAndOrderPages.tsx` | `CustomerAccountPage`, `MyOrdersPage` — সাইন-ইন/সাইন-আপ/Google OAuth, প্রোফাইল, ঠিকানা, পাসওয়ার্ড রিসেট এবং অর্ডার হিস্ট্রি/ডিটেইলস। |
| `CustomerExtraPages.tsx` | `WishlistPage`, `OrderTrackingPage`, `NotFoundPage` — উইশলিস্ট, পাবলিক অর্ডার ট্র্যাকিং ও 404 পেজ। |
| `InfoAndPolicyPages.tsx` | `AboutUsPage`, `ContactUsPage`, `FaqPage`, `PolicyPage` — তথ্য, সাপোর্ট ও পলিসি পেজসমূহ। |

### 4.2 Admin Pages (`src/pages/admin/`)

| File | কাজ |
|---|---|
| `AdminLoginPage.tsx` | অ্যাডমিন লগইন ইন্টারফেস। |
| `AdminDashboardAndMorePages.tsx` | `AdminDashboardPage` — KPI কার্ড, সামারি অ্যানালিটিক্স, রিসেন্ট অর্ডার। |
| `AdminProductsPage.tsx` | প্রোডাক্ট CRUD, মাল্টি-ইমেজ আপলোড, ভ্যারিয়েন্ট ও ট্রান্সলেশন। |
| `AdminCategoriesPage.tsx` | ক্যাটাগরি ও সাবক্যাটাগরি CRUD (+ অস্থায়ী `TempStep5CategoryMigrationTest` মাউন্ট করা আছে)। |
| `AdminOrdersPage.tsx` | পেজিনেটেড অর্ডার ম্যানেজমেন্ট, স্ট্যাটাস আপডেট (`Out for Delivery` পর্যন্ত), বারকোড, অ্যাড্রেস চেঞ্জ অ্যাপ্রুভাল, ইনভয়েস। |
| `AdminPaymentsPage.tsx` | Read-only পেমেন্ট মনিটরিং ও রেকর্ড সফট-ডিলিট (`Delivery Portal Only` এনফোর্সড)। |
| `AdminCustomersPage.tsx` | কাস্টমার ডিরেক্টরি, ব্লক/অ্যাক্টিভ টগল, সফট-ডিলিট। |
| `AdminBannerPage.tsx` | ডেস্কটপ হিরো ব্যানার ও মোবাইল অ্যানিমেশন ব্যানার ম্যানেজার। |
| `AdminOffersPage.tsx` | কুপন ও ডিসকাউন্ট অফার ম্যানেজমেন্ট। |
| `AdminReviewsPage.tsx` | প্রোডাক্ট রিভিউ মডারেশন (Approve / Delete)। |
| `AdminNotificationsPage.tsx` | স্টোরওয়াইড নোটিফিকেশন ও অর্ডার অ্যালার্ট লগ। |
| `AdminSettingsPage.tsx` | স্টোর কনফিগ, ডেলিভারি জোন, Delivery Portal PIN & UPI QR কনফিগারেশন, SEO, Social, Policies। |
| `AdminSecurityPage.tsx` | অ্যাডমিন সিকিউরিটি, পাসওয়ার্ড আপডেট ও `admin_activity_logs`। |
| `AdminRecentlyDeletedPage.tsx` | সফট-ডিলিট রিসাইকেল বিন (Customer / Order / Payment রিস্টোর বা পার্মানেন্ট ডিলিট)। |

### 4.3 Delivery Portal Page (`src/pages/delivery/`)

| File | কাজ |
|---|---|
| `DeliveryPortalPage.tsx` | সম্পূর্ণ Delivery Partner UI: PIN আনলক, Order ID সার্চ, ক্যামেরা বারকোড স্ক্যানার ইন্টিগ্রেশন, অর্ডার ডিটেইলস, Cash/Dynamic UPI QR + UTR কনফার্মেশন, এবং EN/BN টগল। |

---

## 5. Components (`src/components/`)

### 5.1 Admin Modules (`src/components/admin/`)
- `AdminRouteGuard.tsx` — প্রোটেক্টেড অ্যাডমিন রুট গার্ড।
- `AdminAnimationBannerManager.tsx` — মোবাইল অ্যানিমেশন ব্যানার আপলোড, প্রিভিউ, পাবলিশ, রোলব্যাক, ডিসেবল।
- `AdminMarketingHubTabs.tsx` — ব্যানার/অফার/নোটিফিকেশন ট্যাব নেভিগেশন।
- `AdminSystemHubTabs.tsx` — সেটিংস/সিকিউরিটি/রিসেন্টলি ডিলিটেড ট্যাব নেভিগেশন।
- `AdminMobileBottomNav.tsx` — মোবাইল স্ক্রিনে অ্যাডমিন বটম নেভিগেশন।
- `AdminSharedUI.tsx` — কমন মোডাল (`AdminSheetModal`), টগল (`AdminToggleSwitch`), টোস্ট (`AdminToast`), কনফার্ম ডায়ালগ (`AdminConfirmDialog`), এম্পটি স্টেট, ইমেজ রিডার।
- `TempStep5CategoryMigrationTest.tsx` — **অস্থায়ী (Temporary)** STEP 5 সিঙ্গেল-ইমেজ Base64→Storage মাইগ্রেশন টেস্ট ইউটিলিটি (`categories.cat-all-gifts`)।

### 5.2 Delivery Modules (`src/components/delivery/`)
- `DeliveryBarcodeScannerModal.tsx` — `html5-qrcode` বটম-শিট ক্যামেরা স্ক্যানার (অটোফোকাস, জুম প্রিসেট, ফ্ল্যাশলাইট টগল, অ্যানিমেটেড স্ক্যান লাইন, এরর হ্যান্ডলিং)।

### 5.3 Shared Order Modules (`src/components/order/`)
- `OrderBarcode.tsx` — `jsbarcode` Code-128 অর্ডার রেফারেন্স বারকোড।
- `DeliveryVanTracker.tsx` — অ্যানিমেটেড অর্ডার প্রগ্রেস ট্র্যাকার।
- `OrderReceiptModal.tsx` — ইনভয়েস প্রিভিউ, PDF ডাউনলোড ও প্রিন্ট মোডাল।

### 5.4 Storefront Components (`src/components/storefront/`)
- **Navigation & Layout:** `AnnouncementBar.tsx`, `DesktopHeader.tsx`, `MobileHeader.tsx`, `MobileBottomNav.tsx`, `StorefrontFooter.tsx`, `SearchOverlay.tsx`, `LanguageSelector.tsx`, `NotificationBell.tsx`, `LiveNotificationHost.tsx`.
- **Home & Catalog:** `HomeSections.tsx`, `HomeProductShowcase.tsx`, `MobileHomePage.tsx`, `MobileAnimatedHero.tsx`, `MobileCategoriesPage.tsx`, `CategoryVerticalSidebar.tsx`, `CategoryArtworkIcon.tsx`, `ProductCard.tsx`, `MobileProductDetailPage.tsx`, `ProductShareModal.tsx`.
- **Cart, Checkout & Location:** `CartDrawer.tsx`, `MobileCartPage.tsx`, `MobileCheckoutPage.tsx`, `PriceDetailsReceipt.tsx`, `DeliveryLocationEditorPanel.tsx`, `PincodeSuggestionsBox.tsx`, `MobileOrderSuccessLottie.tsx`.
- **Account, Orders & Reviews:** `MobileAccountAuthPages.tsx`, `MobileEditProfilePage.tsx`, `MobileSavedAddressesPage.tsx`, `MobileOrdersPage.tsx`, `MobileOrderDetailsView.tsx`, `MobileOrderDetailsReviewSection.tsx`, `ProductReviewsSection.tsx`, `ProductReviewModal.tsx`, `OrderTrackingVehicleLottie.tsx`, `MobileHelpSupportPage.tsx`.
- **Empty States:** `EmptyCartView.tsx`, `EmptyOrdersView.tsx`, `EmptyWishlistView.tsx`.

### 5.5 Reusable UI Primitives (`src/components/ui/`)
- `ProductImage.tsx` (lazy/eager + aspect-ratio + skeleton fallback), `ProductPrice.tsx`, `BrandLogo.tsx`, `Button.tsx`, `GlassSurface.tsx`, `EmptyState.tsx`, `AuthActionButtons.tsx`, `CheckoutActionIcons.tsx`, `SocialBrandIcons.tsx`.

---

## 6. Contexts, Providers & Custom Hooks

### Contexts (`src/context/`)
- `AuthContext.tsx` — Customer ও Admin অথেন্টিকেশন স্টেট, সেশন হাইড্রেশন কোয়ালেসিং (800ms dedupe, 30s visibility cooldown), ও সাইন-আউটে প্রাইভেট ক্যাশ ক্লিয়ার।
- `CartContext.tsx` — কার্ট আইটেম স্টেট, কোয়ান্টিটি/রিমুভ, লগ-ইন কাস্টমার Supabase সিঙ্ক (Gift Wrap বর্তমানে ফোর্স-ডিসেবল)।
- `LanguageContext.tsx` — `en`/`bn`/`hi` ভাষা স্টেট ও ডায়নামিক ল্যাঙ্গুয়েজ প্যাক লোডিং।
- `ToastContext.tsx` — গ্লোবাল টোস্ট নোটিফিকেশন।
- `AdminNavigationContext.tsx` — অ্যাডমিন ড্রয়ার ও নেভিগেশন স্টেট।

### Hooks (`src/hooks/`)
- `useStoreData.ts` — SWR-ক্যাশড ডাটা হুকস (`useProducts`, `useCategories`, `useHeroBanners`, `useStoreSettings`, `useMyOrders`, `useOrderById`, `useAdminOrders`, ইত্যাদি)।
- `useDeliveryLocation.ts` — পিনকোড/GPS লোকেশন রেজল্যুশন ও লোকাল পার্সিস্টেন্স।
- `usePincodeSuggestions.ts` — পিনকোড অটো-সাজেশন ও ডেলিভারি জোন ম্যাচিং।
- `useMediaQuery.ts` — `useIsDesktop()` ও রেসপন্সিভ ব্রেকপয়েন্ট হুক।
- `useHistoryOverlay.ts` — মোবাইল মোডাল/ড্রয়ারের জন্য ব্রাউজার ব্যাক-বাটন সাপোর্ট।

---

## 7. Services, API, Storage & Utilities

### Supabase & Local Services (`src/services/`)
- `src/lib/supabase.ts` — সিঙ্গেলটন Supabase ক্লায়েন্ট, এনভায়রনমেন্ট চেক (`isSupabaseConfigured`), স্টোরেজ বাকেট কনস্ট্যান্ট।
- `src/services/registry.ts` — Supabase বনাম Local/Express সার্ভিস সুইচার।
- `src/services/deliveryPortalService.ts` — Delivery Portal RPC / Express API ক্লায়েন্ট (`delivery_portal_status`, `delivery_verify_pin`, `delivery_lookup_order`, `delivery_complete_order`, `admin_get/save_delivery_portal_config`)।
- `src/services/cache/storeQueryCache.ts` — ইন-মেমোরি SWR ক্যাশ, ইন-ফ্লাইট রিকোয়েস্ট ডিডুপ্লিকেশন, ও `localStorage` পাবলিক স্ন্যাপশট ক্যাশ।
- `src/services/supabase/` (9 files):
  - `supabaseAuthServices.ts`, `supabaseCatalogService.ts`, `supabaseOrderService.ts`, `supabaseCommunityService.ts`, `supabaseSettingsAndPromoService.ts`, `supabaseAnimationService.ts`, `supabaseDeleteService.ts`, `supabaseMappers.ts`, `supabaseRealtime.ts`।
- `src/services/local/` (9 files): Supabase না থাকলে `server.ts` / `localStorage`-এর মাধ্যমে চালানোর মিরর ইমপ্লিমেন্টেশন।
- `src/services/interfaces/index.ts` — সার্ভিস কন্ট্রাক্ট ইন্টারফেস।
- `src/services/integrations/` (5 files): `supabase.interface.ts` (সক্রিয় কনফিগ মেটা), এবং `cashfree.interface.ts`, `whatsapp.interface.ts`, `email.interface.ts`, `analytics.interface.ts` (সবগুলোই unconnected placeholder stub)।

### Storage & State Infrastructure (`src/storage/`)
- `localStorageEngine.ts` — টাইপ-সেফ লোকাল স্টোরেজ হেল্পার।
- `serverSync.ts` — Express `server.ts` HTTP ক্লায়েন্ট ও SSE কানেকশন ম্যানেজার।
- `storeEvents.ts` — টপিক-ভিত্তিক পাব/সাব ইভেন্ট বাস (`products`, `categories`, `orders`, `settings`, ইত্যাদি)।

### Types (`src/types/`)
- `auth.ts`, `cart.ts`, `catalog.ts`, `deleteManagement.ts`, `giftWrap.ts`, `order.ts`, `settings.ts`, `index.ts`।

### Utilities (`src/utils/`)
- `orderLifecycle.ts` (ক্যানোনিকাল অর্ডার ও পেমেন্ট স্ট্যাটাস, প্রগ্রেস %, নোটিফিকেশন টেক্সট), `orderReceiptPdf.ts` (A4 PDF + হিডেন-iframe প্রিন্ট), `orderBarcode.ts` (Code-128 স্যানিটাইজেশন ও স্ক্যান পার্সার), `lazyWithRetry.ts` (স্টেল চ্যাঙ্ক অটো-রিকভারি), `deliveryEstimate.ts`, `deliveryI18n.ts`, `deliveryScannerSound.ts`, `notificationSound.ts`, `orderSuccessSound.ts`, `refreshSound.ts`, `pushNotifications.ts`, `animationValidation.ts`, `locationHelpers.ts`, `productCatalog.ts`, `storefrontHelpers.ts`, `format.ts`, `validation.ts`।

### Internationalization (`src/i18n/`)
- `translations.ts`, `translations.en.ts` (19 KB), `translations.bn.ts` (35 KB), `translations.hi.ts` (33 KB), `bengaliAutoTranslate.ts` (18 KB)।

### Styles (`src/styles/`)
- `storefront.css` (15 KB), `delivery.css` (3.6 KB), `admin.css` (551 B) — প্রতিটি প্যানেল শেল কেবল নিজস্ব CSS ইমপোর্ট করে।

---

## 8. Assets, Backend & Supabase Files

### Static Assets (`public/` & `src/assets/`)
- `public/manifest.webmanifest`, `public/sw.js`
- `public/icons/` — PWA ফ্যাভিকন ও অ্যাপ আইকন (`16x16`, `32x32`, `192x192`, `512x512`, `apple-touch-icon`, maskable আইকন)।
- `public/assets/images/` — ৬টি WebP প্রোডাক্ট/ক্যাটাগরি স্টুডিও ইমেজ (10 KB – 51 KB)।
- `public/assets/aistudio/` — ২১টি ইলাস্ট্রেশন (বেশিরভাগ `.webp`), লোগো PNG (`900 KB`), ২টি Lottie `.json` (`370 KB`, `28 KB`), ২টি সাউন্ড `.mp3` (`74 KB`, `20 KB`), ১টি `.gif` (`52 KB`)।
- `public/assets/giftkart-delivery-scooter.webp` (50 KB) এবং অব্যবহৃত `public/assets/giftkart-delivery-boy.png` (1.1 MB)।
- `src/assets/images/` — ৫টি অব্যবহৃত লেগ্যাসি `.jpg` ফাইল (মোট ~2.83 MB; কোডে সরাসরি ইমপোর্ট নেই)।

### Serverless APIs (`api/`)
- `api/location/pincode/[pincode].ts` — পিনকোড লুকআপ Vercel Serverless Function।
- `api/location/reverse.ts` — GPS রিভার্স জিওকোডিং Vercel Serverless Function।

### Supabase Directory (`supabase/`)
- `supabase/config.toml` — Supabase প্রজেক্ট ও Edge Function কনফিগ (`verify_jwt = false`)।
- `supabase/functions/giftkart-telegram-notify/index.ts` & `deno.json` — Telegram অ্যাডমিন নোটিফিকেশন Edge Function।
- `supabase/migrations/001_giftkart_complete_schema.sql` — ২৩টি কোর টেবিল, RLS, ট্রিগার, অর্ডার/ট্র্যাকিং RPC ও `giftkart-media` বাকেট।
- `supabase/migrations/002_admin_delete_management.sql` — সফট-ডিলিট কলাম ও রিসাইকেল বিন RPC।
- `supabase/migrations/003_mobile_animation_banners.sql` — `mobile_animation_banners` টেবিল, `giftkart-hero-animations` বাকেট ও পাবলিশ/রোলব্যাক RPC।
- `supabase/migrations/004_profile_verified_email_lock.sql` — ভেরিফাইড ইমেইল লক ট্রিগার ও অ্যাভাটার স্টোরেজ UPDATE/DELETE পলিসি।
- `supabase/migrations/005_review_duplicate_prevention_and_storage.sql` — ডুপ্লিকেট রিভিউ প্রতিরোধ ও রিভিউ স্টোরেজ পলিসি।
- `supabase/migrations/006_delivery_portal_rpc.sql` — `delivery_portal_config` টেবিল ও Delivery Portal RPC ফাংশন।
- `supabase/migrations/007_enforce_delivery_portal_exclusivity.sql` — অ্যাডমিন প্যানেলে ডেলিভারি ও পেমেন্ট কনফার্মেশন লক করার DB ট্রিগার ও RLS হার্ডেনিং।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Routes Documentation](./ROUTES_DOCUMENTATION.md) · [Database Documentation](./DATABASE_DOCUMENTATION.md) · [Performance Report](./PERFORMANCE_REPORT.md)*
