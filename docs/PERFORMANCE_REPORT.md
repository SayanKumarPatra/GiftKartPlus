# GiftKart — Current Performance & Optimization Report (STEP 1–4)

> **Audit Honesty Principle:** এই রিপোর্টে শুধুমাত্র বর্তমান Source Code, `vite.config.ts`, `vercel.json`, `public/sw.js`, এবং `public/assets/` থেকে **সরাসরি যাচাইকৃত** অপ্টিমাইজেশন ও বাস্তব ফাইল সাইজ লেখা হয়েছে। পূর্বের (Pre-optimization) ঐতিহাসিক Lighthouse Score, Network Transfer বা Production Response Time লগ ওয়ার্কস্পেসে সংরক্ষিত না থাকায় সেগুলোকে স্পষ্টভাবে `Not Found / Not Verified` হিসেবে উল্লেখ করা হয়েছে।

---

## 1. Implemented Optimizations Overview (STEP 1 → STEP 4)

### 1.1 Database Query Optimization (`src/services/supabase/*`)
- **Explicit Column Projection:** `SELECT *`-এর বদলে নির্দিষ্ট কলাম লিস্ট (`CATEGORY_COLS`, `PRODUCT_COLS`, `STORE_SETTINGS_COLS`, `HERO_BANNER_COLS`, ইত্যাদি) ব্যবহার করে পে-লোড সাইজ কমানো হয়েছে।
- **Head-Only Count Queries:** অ্যাডমিন নেভিগেশন ব্যাজ (`getAdminOrderBadgeSummary`) এবং রিভিউ কাউন্ট (`getRealReviewsCount`)-এ `{ head: true, count: 'exact' }` ব্যবহার করে রো ডেটা ট্রান্সফার শূন্য করা হয়েছে।
- **Conditional Hydration Skipping:** `supabaseOrderService.ts`-এ চূড়ান্ত (Finalized: `Delivered` / `Cancelled`) অর্ডারগুলোর জন্য অপ্রয়োজনীয় `hydrateAddressChangeRequests` কোয়েরি এড়িয়ে যাওয়া হয়।
- **Database Indexes:** `orders`, `products`, `product_reviews`, এবং সফট-ডিলিট কলাম (`WHERE deleted_at IS NULL`)-এ ডেডিকেটেড ইনডেক্স যুক্ত আছে (`Migrations 001, 002, 005`)।

### 1.2 Server-Side Pagination & SWR Caching
- **Server-Side Paginated Admin Orders:** `listOrdersPaginated` (`supabaseOrderService.ts`) PostgreSQL `.range(from, to)`, `.or()`, `.in()`, এবং `.gte()` ব্যবহার করে কেবল বর্তমান পেজের অর্ডার লোড করে।
- **Custom SWR Cache (`src/services/cache/storeQueryCache.ts`):**
  - ইন-মেমোরি স্টেল-হোয়াইল-রিভ্যালিডেট ক্যাশ (কনফিগারেবল `staleTimeMs`: `8s`–`60s`)।
  - **In-Flight Deduplication:** একই সময়ে একাধিক কম্পোনেন্ট একই কী চাইলে একটিই নেটওয়ার্ক রিকোয়েস্ট যায়।
  - **Persistent Public Snapshots:** পাবলিক ডেটা (Products, Categories, Settings, Hero Banners, Coupons, Delivery Zones) `localStorage` (`giftkart:swr:v1:*`)-এ `30 min TTL` ও সর্বোচ্চ `1.8 MB` ক্যাপসহ সংরক্ষিত হয় — ফলে রিপিট ভিজিটে ইনস্ট্যান্ট ফার্স্ট পেইন্ট হয়।
  - **Warm Order Detail Seeding:** `MyOrdersPage` থেকে লোড হওয়া অর্ডারগুলো দিয়ে সিঙ্গেল অর্ডার ক্যাশ প্রি-সিড করা হয়।
  - **Topic-Scoped Invalidation:** মিউটেশন বা Realtime ইভেন্টে কেবল নির্দিষ্ট টপিকের ক্যাশ ইনভ্যালিডেট হয়।
- **Auth Hydration Coalescing (`src/context/AuthContext.tsx`):** `800ms` ডুপ্লিকেট কল কোয়ালেসিং, `30s` ট্যাব-ভিজিবিলিটি কুলডাউন, এবং `/delivery` রুটে Auth হাইড্রেশন সম্পূর্ণ স্কিপ।

### 1.3 Realtime Listener Optimization (`src/services/supabase/supabaseRealtime.ts`)
- গ্লোবাল সব-টেবিল সাবস্ক্রিপশনের পরিবর্তে **Dynamic Scope Switching** ও **220ms Debounce** ব্যবহার করা হয়েছে:
  - `none` (Delivery Portal / Idle): **0 tables**
  - `storefront-public` (Home / Shop / Product / Cart): **7 tables**
  - `storefront-orders` (Checkout / My Orders / Tracking): **6 tables**
  - `admin` (`/admin/*`): **13 tables**

### 1.4 Strict Panel Isolation (`src/routes/AppRouter.tsx` + `src/panels/*`)
- ৩টি আলাদা টপ-লেভেল Lazy-Loaded Panel Shell:
  - `StorefrontPanelShell` → কেবল `storefront.css` (`15 KB`) + স্টোরফ্রন্ট প্রোভাইডার।
  - `AdminPanelShell` → কেবল `admin.css` (`551 B`) + `AuthProvider` + অ্যাডমিন রুট (কোনো `CartProvider`, `LanguageProvider`, i18n, বা `storefront.css` লোড হয় না)।
  - `DeliveryPanelShell` → কেবল `delivery.css` (`3.6 KB`) + `DeliveryPortalPage` (কোনো `AuthProvider`, `CartProvider`, `LanguageProvider`, `ToastProvider`, বা গ্লোবাল Realtime চ্যানেল নেই)।

### 1.5 Bundle Splitting & Lazy Loading
- **Vite Manual Chunks (`vite.config.ts`):**
  - `react-vendor`: `react`, `react-dom`, `react-router`, `react-router-dom`, `scheduler`
  - `supabase-vendor`: `@supabase/*`
  - `cssCodeSplit: true`, বিল্ড টার্গেট `es2020`, `chrome87`, `safari14`।
- **Route & Component Lazy Loading (`lazyWithRetry.ts`):**
  - সমস্ত সেকেন্ডারি স্টোরফ্রন্ট পেজ এবং ১৫টি অ্যাডমিন পেজ lazy-loaded।
  - **Viewport-Exclusive Mounting (`StorefrontLayout.tsx`):** `useIsDesktop()`-এর মাধ্যমে ডেস্কটপে কেবল `DesktopHeader` এবং মোবাইলে কেবল `MobileHeader` + `MobileBottomNav` মাউন্ট হয়।
  - **On-Demand Heavy Modules:** `SearchOverlay`, `CartDrawer`, `DeliveryBarcodeScannerModal` (`html5-qrcode`), `MobileOrderSuccessLottie` (`lottie-web`), `jspdf` (`downloadOrderReceiptPdf`), `qrcode` (`generateGoogleReviewQrDataUrl` / UPI QR), এবং বাংলা/হিন্দি ট্রান্সলেশন প্যাক (`translations.bn.ts` 35 KB, `translations.hi.ts` 33 KB) শুধুমাত্র প্রয়োজনের সময় ডায়নামিক ইমপোর্ট হয়।

### 1.6 Caching Headers & Service Worker (`vercel.json` + `public/sw.js` v10)
- **Vercel HTTP Cache Headers:**
  - `/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`: `no-cache, no-store, must-revalidate` (স্টেল শেল প্রতিরোধ)।
  - `/assets/*`, `/icons/*`: `public, max-age=31536000, immutable`।
- **Service Worker v10 (`public/sw.js`):**
  - `giftkart-static-v10`: MIME-যাচাইকৃত Cache-First (`/assets/*`, `/icons/*`)।
  - `giftkart-media-v10`: Stale-While-Revalidate (সর্বোচ্চ 120 এন্ট্রি) Supabase পাবলিক মিডিয়ার জন্য।
  - HTML নেভিগেশন সর্বদা Network-First `no-store`।

### 1.7 Image Optimization & Asset Cleanup Status (Verified Disk Audit)
- **Component-Level Optimization (`src/components/ui/ProductImage.tsx`):**
  - ডিফল্ট `loading="lazy"`, `decoding="async"`, `fetchPriority` (`high` কেবল LCP/priority ইমেজের জন্য), ক্যাশড ইমেজে `0ms` ফ্লিকার-মুক্ত রেন্ডার, এবং অ্যানিমেটেড স্কেলেটন প্লেসহোল্ডার।
- **WebP Conversion Completed (Verified):**
  - `public/assets/images/`-এর ৬টি স্টুডিও ইমেজই `.webp` (10 KB – 51 KB, মোট ~200 KB)।
  - `public/assets/aistudio/`-এর ১৫টি ইলাস্ট্রেশন `.webp` (13 KB – 248 KB) এবং `public/assets/giftkart-delivery-scooter.webp` (50 KB)।
- **Pending Asset Cleanup & STEP 5 Migration (Verified Findings):**
  1. `public/assets/giftkart-delivery-boy.png` (**1.1 MB**) — কোডবেসে কোথাও রেফারেন্স নেই (অব্যবহৃত বড় PNG)।
  2. `src/assets/images/*.jpg` (৫টি ফাইল, মোট **~2.83 MB**) — সরাসরি কোনো ইমপোর্ট নেই (কেবল `storefrontHelpers.ts`-এ একটি পাথ-চেক গার্ড আছে)।
  3. `public/assets/aistudio/GiftKart_Gift_Cart_Logo_604a8052.png` (**900 KB**) — এখনো আনকম্প্রেসড PNG হিসেবে হেডার ও PDF রিসিপ্টে ব্যবহৃত হচ্ছে।
  4. `TempStep5CategoryMigrationTest.tsx` নির্দেশ করে যে ডাটাবেসের কিছু ক্যাটাগরি/প্রোডাক্ট রো-তে এখনো Base64 ডেটা URL থাকতে পারে (STEP 5 Storage মাইগ্রেশন আংশিক/পরীক্ষাধীন — লাইভ DB কাউন্ট `Not Found / Not Verified`)।

---

## 2. Before / After Performance Comparison Table

| Optimization Area | Before (Historical Baseline) | After (Verified in Current Codebase) | Verification Status |
|---|---|---|---|
| **Panel Entry & Shell Isolation** | Single shared bundle/providers *(inferred from architecture)* | 3 isolated lazy shells (`Storefront`, `Admin`, `Delivery`); Delivery has 0 global contexts/CSS bloat | **Verified (Code)** |
| **Realtime Active Subscriptions** | Global all-table subscription | Dynamic Scopes: `0` (Delivery), `6–7` (Storefront), `13` (Admin) + `220ms` debounce | **Verified (Code)** |
| **Admin Orders Query** | Unpaginated full fetch *(historical)* | Server-side `.range()` pagination + PostgREST filters + `head: true` badge count | **Verified (Code)** |
| **Public Repeat-Visit Caching** | Fresh fetch on mount *(historical)* | In-memory SWR (`8s–60s`) + `localStorage` snapshot (`30m` TTL, `1.8 MB` cap) + in-flight dedupe | **Verified (Code)** |
| **Header Viewport Mounting** | Both headers or non-exclusive *(historical)* | `useIsDesktop()` mounts only active viewport header (`DesktopHeader` OR `MobileHeader`+`MobileBottomNav`) | **Verified (Code)** |
| **i18n Bundle Impact** | All languages bundled *(historical)* | Only `en` (19 KB) initial; `bn` (35 KB) & `hi` (33 KB) dynamic-imported on demand | **Verified (Code)** |
| **Heavy Libraries (`jspdf`, `qrcode`, `html5-qrcode`, `lottie-web`)** | Initial/shared load *(historical)* | All loaded via dynamic `import()` / `lazyWithRetry` only when opened | **Verified (Code)** |
| **Studio & UI Illustrations** | Legacy PNG/JPG | Converted to `.webp` (`10–60 KB` typical); remaining `900 KB` Logo PNG + `3.93 MB` unused legacy files pending cleanup | **Verified (Filesystem)** |
| **Lighthouse Score (Mobile/Desktop)** | `Not Found / Not Verified` | `Not Found / Not Verified` (লাইভ প্রোডাকশন অডিট রান করা হয়নি) | **Not Verified** |
| **Production Bundle Size (gzip KB)** | `Not Found / Not Verified` | `Not Found / Not Verified` (Read-Only অডিটে নতুন বিল্ড রান করা হয়নি) | **Not Verified** |
| **DB Latency / TTFB (ms)** | `Not Found / Not Verified` | `Not Found / Not Verified` (লাইভ প্রোডাকশন মেট্রিকস ওয়ার্কস্পেসে নেই) | **Not Verified** |

---

*সংশ্লিষ্ট ডকুমেন্ট: [Known Issues & Pending Work](./KNOWN_ISSUES_AND_PENDING_WORK.md) · [Development Roadmap](./DEVELOPMENT_ROADMAP.md) · [Project File Structure](./PROJECT_FILE_STRUCTURE.md)*
