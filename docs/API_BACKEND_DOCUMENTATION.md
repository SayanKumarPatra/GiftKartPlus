# GiftKart — API & Backend Documentation

GiftKart-এর ব্যাকএন্ড আর্কিটেকচার তিনটি বাস্তব স্তরে কাজ করে:
1. **Primary Production Backend (Supabase):** PostgREST queries, PL/pgSQL RPCs, Supabase Auth, Supabase Storage, Supabase Realtime, এবং Deno Edge Function (`giftkart-telegram-notify`)।
2. **Vercel Serverless Location Proxy (`/api/location/*`):** পিনকোড ও GPS রিভার্স জিওকোডিং API।
3. **Local / Fallback Express Backend (`server.ts`):** Supabase কনফিগার না থাকলে বা লোকাল ডেভেলপমেন্টে Vite middleware-এর সাথে চলে (ডিস্ক JSON স্টোরেজ, HMAC Auth, SSE, Web Push VAPID)।

---

## 1. Service Registry & Dual-Mode Routing

- **File:** `src/services/registry.ts` এবং `src/lib/supabase.ts`
- `isSupabaseConfigured()` চেক করে `VITE_SUPABASE_URL` এবং `VITE_SUPABASE_PUBLISHABLE_KEY` (বা `VITE_SUPABASE_ANON_KEY`) আছে কিনা।
- সত্য হলে অ্যাপ `src/services/supabase/*` সার্ভিসগুলো এক্সপোর্ট করে; অন্যথায় `src/services/local/*` সার্ভিসগুলো (যা `src/storage/serverSync.ts` দিয়ে `server.ts`-এ কথা বলে) চালু হয়।

---

## 2. Supabase Queries & RPC Functions

### 2.1 Direct PostgREST Table Queries (`src/services/supabase/*`)
সব পাবলিক ও অ্যাডমিন কোয়েরিতে `SELECT *`-এর পরিবর্তে **Explicit Column Projection** ব্যবহার করা হয়েছে:
- `supabaseCatalogService.ts`: `categories`, `subcategories`, `products` (কলাম প্রজেকশন `CATEGORY_COLS`, `PRODUCT_COLS`), সার্চ/ফিল্টার, অ্যাডমিন CRUD।
- `supabaseOrderService.ts`:
  - `listOrdersPaginated`: সার্ভার-সাইড পেজিনেশন (`.range(from, to)`), `.or()` সার্চ, `.in()` স্ট্যাটাস ফিল্টার, `.gte()` তারিখ ফিল্টার, এবং `count: 'exact'`।
  - `getAdminOrderBadgeSummary`: লাইটওয়েট `head: true, count: 'exact'` কোয়েরি (অর্ডার ব্যাজ কাউন্টার)।
  - `updateOrderStatus`: অ্যাডমিন স্ট্যাটাস আপডেট (ডেলিভার্ড ব্লকড), `order_status_history` ও `order_notifications` ইনসার্ট।
  - `requestOrderAddressChange` / `resolveOrderAddressChange`: শিপমেন্টের আগে ঠিকানা পরিবর্তনের অনুরোধ (`customer_addresses` টেবিলের বিশেষ রেকর্ড ব্যবহার করে)।
- `supabaseCommunityService.ts`: `customer_wishlists`, `product_reviews` (`getRealReviewsCount` head-only), `newsletter_subscribers`।
- `supabaseSettingsAndPromoService.ts`: `store_settings`, `hero_banners`, `coupons`, `delivery_zones`, `store_notifications`, `gift_wrap_config`, `gift_wrap_styles`, `admin_activity_logs`।
- `supabaseAuthServices.ts`: `customers`, `customer_addresses`, `customer_carts`, `admin_users`।

### 2.2 PostgreSQL RPC Calls (`supabase.rpc(...)`)

| RPC Name | Caller Service File | Purpose |
|---|---|---|
| `place_giftkart_order` | `supabaseOrderService.ts` | অ্যাটমিক অর্ডার প্লেসমেন্ট + কার্ট ক্লিয়ার |
| `cancel_my_order` | `supabaseOrderService.ts` | কাস্টমার অর্ডার ক্যান্সেল (`New Order` / `Processing`) |
| `track_order_by_number` | `supabaseOrderService.ts` | লগইন ছাড়া পাবলিক অর্ডার ট্র্যাকিং |
| `admin_soft_delete_customer` / `_order` / `_payment` | `supabaseDeleteService.ts` | সফট ডিলিট |
| `admin_restore_customer` / `_order` / `_payment` | `supabaseDeleteService.ts` | রিসাইকেল বিন থেকে রিস্টোর |
| `admin_permanent_delete_customer` / `_order` / `_payment` | `supabaseDeleteService.ts` | স্থায়ী ডিলিট |
| `admin_list_recently_deleted` | `supabaseDeleteService.ts` | রিসাইকেল বিন তালিকা |
| `publish_mobile_animation_banner` | `supabaseAnimationService.ts` | মোবাইল অ্যানিমেশন ব্যানার পাবলিশ |
| `rollback_mobile_animation_banner` | `supabaseAnimationService.ts` | ব্যাকআপ ব্যানার রোলব্যাক |
| `disable_mobile_animation_banner` | `supabaseAnimationService.ts` | ব্যানার ডিসেবল |
| `remove_mobile_animation_banner` | `supabaseAnimationService.ts` | ব্যানার রিমুভ |
| `admin_get_delivery_portal_config` | `deliveryPortalService.ts` | অ্যাডমিন ডেলিভারি পোর্টাল কনফিগ রিড |
| `admin_save_delivery_portal_config` | `deliveryPortalService.ts` | PIN/UPI/স্ট্যাটাস সেভ |
| `delivery_portal_status` | `deliveryPortalService.ts` | পোর্টাল এনাবলড কিনা চেক |
| `delivery_verify_pin` | `deliveryPortalService.ts` | Delivery PIN bcrypt ভেরিফিকেশন |
| `delivery_lookup_order` | `deliveryPortalService.ts` | PIN-প্রোটেক্টেড অর্ডার লুকআপ |
| `delivery_complete_order` | `deliveryPortalService.ts` | অ্যাটমিক ডেলিভারি + পেমেন্ট কনফার্মেশন |

---

## 3. Supabase Edge Function (`giftkart-telegram-notify`)

- **Path:** `supabase/functions/giftkart-telegram-notify/index.ts`
- **Config:** `supabase/config.toml` → `[functions.giftkart-telegram-notify] verify_jwt = false`
- **Trigger:** Supabase Database Webhook (`POST` JSON payload with `type: 'INSERT'`, `schema: 'public'`, `table: 'orders' | 'customers'`).
- **Authentication & Verification Flow:**
  1. রিকোয়েস্ট হেডার `x-giftkart-webhook-secret` (অথবা `x-webhook-secret`) কে `GIFTKART_WEBHOOK_SECRET`-এর সাথে **constant-time comparison** দিয়ে যাচাই করে।
  2. কেবল `POST` মেথড এবং `public.orders` বা `public.customers`-এর `INSERT` ইভেন্ট প্রসেস করে (বাকি সব ইগনোর)।
  3. অ্যাডমিন ইমেইল (`admin.giftkart@gmail.com` বা `public.admin_users`-এ থাকা ইউজার) কাস্টমার রেজিস্ট্রেশন হিসেবে এলে তা বাদ দেয়।
  4. পে-লোডে বিশ্বাস না করে `SUPABASE_SECRET_KEYS` (বা `SUPABASE_SERVICE_ROLE_KEY`) দিয়ে সরাসরি Supabase REST API থেকে আসল `orders`/`order_items` বা `customers` রো রি-ভেরিফাই করে।
  5. ইন-মেমোরি ডিডুপ্লিকেশন (`60 min TTL` + in-flight Promise lock) দিয়ে ডুপ্লিকেট টেলিগ্রাম মেসেজ আটকায়।
  6. `TELEGRAM_BOT_TOKEN` ও `TELEGRAM_ADMIN_CHAT_ID` ব্যবহার করে `https://api.telegram.org/bot.../sendMessage`-এ ফরম্যাটেড HTML নোটিফিকেশন পাঠায়।
  7. সমস্ত লগে টোকেন, সিক্রেট ও ইমেইল অটো-রিড্যাক্ট (redacted) করা হয়।

---

## 4. Vercel Serverless Location APIs (`/api/location/*`)

এই দুটি এন্ডপয়েন্ট প্রোডাকশনে Vercel Serverless Function হিসেবে এবং লোকাল ডেভেলপমেন্টে `server.ts`-এ মিরর হিসেবে কাজ করে:

| Method & Endpoint | Source File | Input | External Upstream & Fallback Chain |
|---|---|---|---|
| `GET /api/location/pincode/[pincode]` | `api/location/pincode/[pincode].ts` | ৬-ডিজিট ভারতীয় পিনকোড (যেমন `721155`) | 1) `api.postalpincode.in/pincode/{pin}` → 2) `api.zippopotam.us/IN/{pin}` → 3) কোডে থাকা ১৭টি ভেরিফায়েড West Bengal পিনকোড ম্যাপ (`721155` Jalchak ইত্যাদি)। |
| `GET /api/location/reverse?lat=&lon=` | `api/location/reverse.ts` | `lat` ও `lon` কোঅর্ডিনেট | 1) OpenStreetMap Nominatim (zoom 18) → 2) Komoot Photon fallback → India Post PIN API ক্রস-চেক (সর্বোচ্চ ৮,০০০ মিটার দূরত্ব যাচাই)। |

---

## 5. Local / Fallback Express API (`server.ts`)

Supabase এনভায়রনমেন্ট ভ্যারিয়েবল না থাকলে `server.ts` (পোর্ট `3000`) নিচের API গ্রুপগুলো সার্ভ করে:

- **Store Bootstrap & Realtime:** `GET /api/health`, `GET /api/store/state`, `GET /api/store/events` (Server-Sent Events)
- **Location Proxy:** `GET /api/location/pincode/:pincode`, `GET /api/location/reverse`
- **Customer Auth & Account:** `/api/auth/customer/register`, `/login`, `/logout`, `/me`, `/profile`, `/addresses`, `/wishlist`, `/cart`
- **Admin Auth & Management:** `/api/auth/admin/login`, `/logout`, `/me`, `/password`, `/api/admin/products`, `/categories`, `/subcategories`, `/banners`, `/coupons`, `/zones`, `/settings`, `/notifications`, `/customers`, `/orders`, `/payments`, `/reviews`, `/recently-deleted/*`, `/mobile-animations/*`
- **Orders & Tracking:** `POST /api/orders`, `GET /api/orders/track/:orderNumber`, `POST /api/orders/:id/cancel`
- **Delivery Portal:** `GET /api/delivery/status`, `POST /api/delivery/verify-pin`, `POST /api/delivery/lookup-order`, `POST /api/delivery/complete-order`, `GET/PUT /api/admin/delivery-portal/config`
- **Web Push (VAPID):** `GET /api/push/public-key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe`

> **গুরুত্বপূর্ণ:** প্রোডাকশনে Vercel-এ ডিপ্লয় করলে `server.ts` চলে না; তখন কেবল Supabase + `/api/location/*` সক্রিয় থাকে। ফলে `/api/push/*` (VAPID Web Push) কেবল Express সার্ভার মোডেই কাজ করে।

---

## 6. Authentication Flow

1. **Customer Email/Password:** `supabase.auth.signUp` / `signInWithPassword` → `handle_new_auth_user()` ট্রিগার `public.customers` তৈরি করে → `AuthContext.tsx` সেশন হাইড্রেট করে ও লোকাল গেস্ট কার্ট মার্জ করে।
2. **Customer Google OAuth:** `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })` → OAuth কলব্যাক → `onAuthStateChange` সেশন রিস্টোর করে।
3. **Admin Login:** `/admin/login` → `supabase.auth.signInWithPassword` → `public.admin_users` ও `admin.giftkart@gmail.com` যাচাই → `AdminRouteGuard` অ্যাক্সেস অনুমোদন করে।
4. **Delivery Partner:** `/Delivery` → `delivery_verify_pin` RPC → React ইন-মেমোরি `DeliveryAuthSession` (কোনো `localStorage` বা JWT নয়)।

---

## 7. Storage Upload & Download Flow

- **Upload (`giftkart-media`):**
  - Admin ইমেজ (Products, Categories, Banners, Branding): `supabase.storage.from('giftkart-media').upload(path, file)` → `getPublicUrl(path)` ডাটাবেসে সেভ হয়।
  - Customer Avatar ও Review Photos: পাথ `avatars/${user.id}/...` এবং `reviews/${user.id}/...` ব্যবহার করে যাতে Storage RLS অনুমোদন দেয়।
- **Upload (`giftkart-hero-animations`):**
  - `supabaseAnimationService.ts` ফাইল টাইপ/সাইজ ভ্যালিডেট (`animationValidation.ts`) করে `animations/` ও `posters/` ফোল্ডারে আপলোড করে এবং `mobile_animation_banners` টেবিলে মেটাডেটা সেভ করে।
- **Download / Caching:** পাবলিক URL-গুলো ব্রাউজার ও Service Worker (`giftkart-media-v10`, Stale-While-Revalidate max 120 entries) দ্বারা ক্যাশড হয়।

---

## 8. Realtime Events & Frontend → Backend Data Flow

```text
[User Action / Mutation]
        │
        ▼
[Service Layer (src/services/supabase/*)] ──► [Supabase Postgres / RPC]
        │                                               │
        │ (Immediate local invalidation)                │ (postgres_changes WS)
        ▼                                               ▼
[storeEvents.emit(topic)] <──────────── [supabaseRealtime.ts (220ms debounce)]
        │
        ▼
[storeQueryCache.ts invalidates matching SWR keys]
        │
        ▼
[useStoreData.ts hooks re-fetch active mounted queries & re-render UI]
```

- **Dynamic Realtime Scopes (`src/services/supabase/supabaseRealtime.ts`):**
  - `none` (Delivery Portal / Unmounted): **0 tables**
  - `storefront-public` (Home, Shop, Product, Cart): **7 tables** (`products`, `categories`, `subcategories`, `hero_banners`, `mobile_animation_banners`, `coupons`, `store_settings`, `delivery_zones`, `store_notifications` এর মধ্যে সক্রিয় সাবসেট)
  - `storefront-orders` (My Orders, Checkout, Confirmation, Tracking): **6 tables** (`orders`, `order_status_history`, `order_notifications`, `order_payments`, `customer_addresses`, `product_reviews`)
  - `admin` (`/admin/*`): **13 tables** (ক্যাটালগ + অর্ডার + কাস্টমার + পেমেন্ট + অ্যানিমেশন + রিভিউ + লগ)

---

## 9. Error Handling & API Security Rules

- **Typed Domain Errors:** `DeliveryPortalError` (`MIGRATION_MISSING`, `INVALID_PIN`, `ORDER_NOT_FOUND`, `PORTAL_DISABLED`, ইত্যাদি) এবং `isBackendUnavailableError` (`serverSync.ts`) ফ্রন্টএন্ডে স্পষ্ট ইউজার মেসেজ দেখায়।
- **Chunk Load Recovery:** `lazyWithRetry.ts` এবং `RootErrorBoundary` (`src/main.tsx`) ডিপ্লয়মেন্টের পর পুরোনো JS চ্যাঙ্ক 404 হলে স্বয়ংক্রিয়ভাবে রিট্রাই ও SW ক্যাশ রিসেট করে।
- **API Security Rules:**
  - ফ্রন্টএন্ডে কখনোই `SUPABASE_SERVICE_ROLE_KEY` বা `SUPABASE_SECRET_KEYS` ব্যবহৃত হয় না — কেবল Publishable/Anon Key।
  - সমস্ত সেন্সিটিভ মিউটেশন (`place_giftkart_order`, `cancel_my_order`, `delivery_complete_order`, `admin_soft_delete_*`) ডাটাবেস সার্ভার-সাইড `SECURITY DEFINER` RPC ও RLS-এ ভ্যালিডেট হয়।
  - অ্যাডমিন প্যানেল থেকে ডেলিভারি বা পেমেন্ট কনফার্মেশন API লেভেলেও নিষিদ্ধ (UI + Service + DB Trigger + RLS চার স্তরে লক)।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Database Documentation](./DATABASE_DOCUMENTATION.md) · [Security Documentation](./SECURITY_DOCUMENTATION.md) · [Routes Documentation](./ROUTES_DOCUMENTATION.md)*
