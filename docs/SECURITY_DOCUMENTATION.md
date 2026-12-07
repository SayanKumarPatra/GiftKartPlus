# GiftKart — Security Documentation & Developer Safety Rules

> **Zero-Secret Policy:** এই ডকুমেন্টে কোনো API Key, Password, Delivery PIN, JWT, Webhook Secret, বা Private Credential প্রকাশ করা হয়নি। শুধুমাত্র Environment Variable-এর নাম এবং আর্কিটেকচারাল সিকিউরিটি ডিজাইন নথিভুক্ত করা হয়েছে।

---

## 1. Customer Authentication Security

- **Provider:** Supabase Auth (Email/Password + Google OAuth) এবং `public.customers` টেবিলের সাথে `auth.users(id)` ১:১ ফরেন-কি লিংক।
- **Admin Email Separation:** `supabaseAuthServices.ts` ও `AuthContext.tsx`-এ কাস্টমার লগইন ফ্লো দিয়ে অ্যাডমিন ইমেইল (`admin.giftkart@gmail.com`) সাইন-ইন করা ব্লক করা হয়।
- **Verified Email Lock (`Migration 004`):** `trg_customers_lock_verified_email` (`BEFORE UPDATE` ট্রিগার) নন-অ্যাডমিন ইউজারদের নিজের `customers.email` পরিবর্তন করা ডাটাবেস লেভেলে আটকায়।
- **Sign-Out Data Hygiene:** সাইন-আউট হলে `storeQueryCache.ts` সমস্ত প্রাইভেট ক্যাশ টপিক (`orders`, `customers`, `notifications`, `payments`, `wishlist`, `cart`) মেমোরি থেকে মুছে দেয় এবং লোকাল স্টোরেজে কখনোই প্রাইভেট অর্ডার/কাস্টমার ডেটা স্ন্যাপশট করে না।
- **Fallback Express Mode:** `server.ts`-এ পাসওয়ার্ড `crypto.scryptSync` + র‍্যান্ডম সল্ট দিয়ে হ্যাশ করা হয় এবং HMAC-SHA256 সাইনড Bearer টোকেন (30 দিন TTL) ব্যবহৃত হয়।

---

## 2. Admin Authentication & Single-Admin Hardening

- **Single Authorized Admin:** সিস্টেমে একমাত্র অনুমোদিত অ্যাডমিন হলো `admin.giftkart@gmail.com`, যা:
  1. `auth.users`-এ নিবন্ধিত হতে হবে,
  2. `public.admin_users` টেবিলে `is_active = true` অবস্থায় থাকতে হবে,
  3. প্রতিটি ডাটাবেস পলিসিতে `public.is_giftkart_admin()` এবং প্রতিটি অ্যাডমিন RPC-তে `public.require_giftkart_admin_email()` দিয়ে যাচাই হয়।
- **Protected Routes (`AdminRouteGuard.tsx`):** `/admin/*`-এর প্রতিটি পেজ (লগইন বাদে) মাউন্টের আগে অথেন্টিকেটেড অ্যাডমিন সেশন যাচাই করে; অননুমোদিত ইউজারকে `/admin/login`-এ রিডাইরেক্ট করে।
- **Audit Trail:** গুরুত্বপূর্ণ অ্যাডমিন অপারেশন (সফট ডিলিট, রিস্টোর, পার্মানেন্ট ডিলিট, সেটিংস ও ডেলিভারি কনফিগ আপডেট) `public.admin_activity_logs`-এ লগ হয়।
- **Panel Isolation:** `/admin/*` শেল কখনোই কাস্টমার স্টোরফ্রন্টের স্টেট বা পাবলিক কার্টের সাথে মিশে না।

---

## 3. Delivery PIN Security & Exclusivity (`Migrations 006 & 007`)

GiftKart-এর অন্যতম শক্তিশালী সিকিউরিটি ডিজাইন হলো **Delivery Portal Exclusivity**:

1. **Hashed PIN Storage:** `public.delivery_portal_config` টেবিলে Delivery PIN কখনোই প্লেইনটেক্সটে থাকে না — `pgcrypto` `crypt(pin, gen_salt('bf', 10))` (bcrypt cost 10) হ্যাশ হিসেবে সংরক্ষিত থাকে।
2. **Zero Client Exposure:** `delivery_portal_config` টেবিলে পাবলিক বা কাস্টমারের কোনো `SELECT` RLS পলিসি নেই। এমনকি `admin_get_delivery_portal_config()` RPC-ও `pin_hash` রিটার্ন করে না (কেবল `has_pin: boolean` পাঠায়)।
3. **In-Memory Session Only:** `/Delivery` পোর্টালে আনলক করা PIN সেশন কেবল React কম্পোনেন্ট মেমোরিতে থাকে; `localStorage` বা `sessionStorage`-এ কখনোই সংরক্ষণ হয় না। পেজ রিলোড বা Lock বাটনে ক্লিক করলে সেশন মুছে যায়।
4. **Minimum Data Disclosure:** `delivery_lookup_order` RPC কেবল একটি নির্দিষ্ট Order Number-এর ডেলিভারি তথ্য দেয় — ডেলিভারি পার্টনার কখনোই অর্ডারের তালিকা, কাস্টমার ডাটাবেস বা অ্যাডমিন মেট্রিক্স দেখতে পারে না।
5. **PII-Free Barcodes:** `OrderBarcode.tsx` ও `src/utils/orderBarcode.ts` বারকোডে শুধুমাত্র স্যানিটাইজড অর্ডার রেফারেন্স (যেমন `GK-2026-0066`) এনকোড করে — কোনো নাম, ফোন, ঠিকানা বা অ্যামাউন্ট নয়।
6. **4-Layer Admin Lock on Delivery & Payment (`Migration 007`):**
   - **UI Layer:** `AdminOrdersPage.tsx` ও `AdminPaymentsPage.tsx`-এ `Delivered` অপশন ও পেমেন্ট কালেকশন বাটন disabled।
   - **Service / API Layer:** `supabaseOrderService.ts` ও `server.ts` অ্যাডমিন থেকে `Delivered` বা পেমেন্ট মিউটেশন প্রত্যাখ্যান করে।
   - **RLS Layer:** `order_payments_admin_manage` পলিসি ড্রপ করে `order_payments_admin_select` (read-only) রাখা হয়েছে।
   - **Database Trigger Layer:** `trg_enforce_delivery_portal_exclusivity` (`BEFORE UPDATE` on `orders`) যেকোনো সরাসরি আপডেট আটকে দেয় যদি না সেটি `delivery_complete_order` RPC-এর ভেতরকার ট্রানজেকশন-লোকাল ফ্ল্যাগ `giftkart.delivery_portal_tx = 'authorized'` সহ আসে।
7. **Concurrency Protection:** `delivery_complete_order` অর্ডার রো-তে `SELECT ... FOR UPDATE` লক নেয় যাতে একই অর্ডারে ডাবল ডেলিভারি কনফার্মেশন বা ডুপ্লিকেট পেমেন্ট রেকর্ড তৈরি না হয়।

---

## 4. Supabase Row Level Security (RLS) Summary

সব ২৫টি টেবিলে RLS এনাবল করা আছে:
- **Public Catalog Tables** (`categories`, `subcategories`, `products`, `hero_banners`, `coupons`, `delivery_zones`, `store_notifications`, `gift_wrap_styles`, `mobile_animation_banners`): পাবলিক কেবল সক্রিয়/পাবলিশড রো পড়তে পারে; লেখা কেবল অ্যাডমিনের জন্য।
- **Customer-Private Tables** (`customers`, `customer_addresses`, `customer_wishlists`, `customer_carts`, `orders`, `order_items`, `order_status_history`, `order_payments`, `order_notifications`): `auth.uid()` ম্যাচিং দ্বারা কাস্টমার কেবল নিজের ডেটাই দেখতে পারে।
- **Admin-Only Tables** (`admin_users`, `admin_activity_logs`, `delivery_portal_config`, `newsletter_subscribers` SELECT): শুধুমাত্র `is_giftkart_admin()` অ্যাক্সেস পায়।
- **Soft-Delete Filtering:** `customers`, `orders`, `order_payments`-এর কাস্টমার-ফেসিং RLS পলিসিতে `deleted_at IS NULL` শর্ত থাকে।

---

## 5. Storage Access Security

- **`giftkart-media`:**
  - পাবলিক রিড (ক্যাটালগ ইমেজ দেখানোর জন্য), সর্বোচ্চ 5 MB, কেবল ইমেজ MIME টাইপ (`jpeg`, `png`, `webp`, `gif`)।
  - কাস্টমার কেবল নিজের UID ফোল্ডারে (`avatars/<auth.uid()>/%` ও `reviews/<auth.uid()>/%`) ফাইল আপলোড/আপডেট/ডিলিট করতে পারে।
  - অ্যাডমিন ক্যাটালগ ও ব্র্যান্ডিং ফোল্ডার ম্যানেজ করে।
- **`giftkart-hero-animations`:**
  - অ্যাডমিন-অনলি রাইট, 50 MB সীমা।
  - পাবলিক রিড কেবল `mobile_animation_banners`-এ `status = 'PUBLISHED'` থাকা ফাইলগুলোতে সীমাবদ্ধ।

---

## 6. Edge Function & Webhook Security (`giftkart-telegram-notify`)

- `supabase/config.toml`-এ `verify_jwt = false` থাকায় ফাংশনটি নিজস্ব **Constant-Time Secret Verification** (`x-giftkart-webhook-secret` বনাম `GIFTKART_WEBHOOK_SECRET`) প্রয়োগ করে।
- ইনকামিং ওয়েবহুক পে-লোড সরাসরি বিশ্বাস না করে `SUPABASE_SECRET_KEYS` দিয়ে ডাটাবেস থেকে রেকর্ড রি-ভেরিফাই করে।
- লগ আউটপুটে সমস্ত সিক্রেট, টোকেন এবং ইমেইল মাস্ক/রিড্যাক্ট করা হয়।

---

## 7. Environment Variables Reference (Variable Names Only)

> **কখনোই `.env` ফাইল Git-এ কমিট করবেন না।**

| Variable Name | Scope | ব্যবহৃত হয় যেখানে | কাজ |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Frontend (Public) | `src/lib/supabase.ts` | Supabase প্রজেক্টের বেস URL। |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend (Public) | `src/lib/supabase.ts` | Supabase Publishable / Anon Key (RLS দ্বারা সুরক্ষিত)। |
| `VITE_SUPABASE_ANON_KEY` | Frontend (Public Fallback) | `src/lib/supabase.ts` | `VITE_SUPABASE_PUBLISHABLE_KEY` না থাকলে ফলব্যাক নাম। |
| `VITE_APP_URL` / `APP_URL` | Frontend / Server | `.env.example`, `server.ts` | অ্যাপ্লিকেশনের ক্যানোনিকাল বেস URL (OAuth redirect / links)। |
| `PORT` | Local Express Server | `server.ts` | ডেভ/সার্ভার পোর্ট (ডিফল্ট `3000`)। |
| `GIFTKART_AUTH_SECRET` | Local Express Server (Private) | `server.ts` | Express মোডে Customer/Admin/Delivery HMAC টোকেন সাইন করার সিক্রেট। |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Local Express Server (Private) | `server.ts` | Express মোডে Web Push VAPID কী (না দিলে লোকাল ফাইল থেকে জেনারেট হয়)। |
| `TELEGRAM_BOT_TOKEN` | Supabase Edge Secret (Private) | `giftkart-telegram-notify` | Telegram Bot API টোকেন। |
| `TELEGRAM_ADMIN_CHAT_ID` | Supabase Edge Secret (Private) | `giftkart-telegram-notify` | অ্যাডমিনের Telegram Chat ID। |
| `GIFTKART_WEBHOOK_SECRET` | Supabase Edge Secret (Private) | `giftkart-telegram-notify` | Database Webhook হেডার ভেরিফিকেশন সিক্রেট। |
| `SUPABASE_URL` | Supabase Edge Env | `giftkart-telegram-notify` | Edge Function থেকে Postgres REST API কল। |
| `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase Edge Secret (Private) | `giftkart-telegram-notify` | ওয়েবহুক রেকর্ড সার্ভার-সাইড রি-ভেরিফিকেশন (কখনোই ফ্রন্টএন্ডে ব্যবহার করা যাবে না)। |
| `GEMINI_API_KEY` | Unused Template Var | `.env.example` | AI Studio টেমপ্লেট ভ্যারিয়েবল — বর্তমান GiftKart কোডবেসে ব্যবহৃত নয়। |

---

## 8. Order, Payment ও Sensitive Data Protection

- **Server-Calculated Totals & Atomic Creation:** `place_giftkart_order` RPC অর্ডার নম্বর সিকোয়েন্স থেকে তৈরি করে এবং কাস্টমার কার্ট ক্লিয়ার করে। *(দ্রষ্টব্য: মূল্য ভ্যালিডেশন আরও শক্তিশালী করার সুযোগ `KNOWN_ISSUES_AND_PENDING_WORK.md`-এ নথিভুক্ত আছে।)*
- **Receipt Gating:** কাস্টমারের জন্য PDF ইনভয়েস ডাউনলোড ও প্রিন্ট শুধুমাত্র `fulfillment_status === 'Delivered'` হলেই আনলক হয় (`isOrderReceiptAvailable`)।
- **XSS Prevention in Print Receipt:** `src/utils/orderReceiptPdf.ts`-এ HTML প্রিন্ট টেমপ্লেটে সমস্ত ডায়নামিক ভ্যালু `escapeHtml()` ও `isSafeImageSrc()` দিয়ে স্যানিটাইজ করা হয়।
- **UTR Validation:** ডেলিভারি পোর্টালে UPI পেমেন্ট কনফার্ম করতে ৬–৩৬ ক্যারেক্টারের আলফানিউমেরিক UTR/Reference বাধ্যতামূলক (UI ও PostgreSQL RPC উভয় স্তরে)।

---

## 9. Developer Safety Rules (Part 14 — বাধ্যতামূলক নিয়মাবলি)

যেকোনো নতুন ডেভেলপার GiftKart-এ কাজ শুরু করার আগে নিচের নিয়মগুলো কঠোরভাবে মানতে হবে:

1. **ডাটাবেস স্কিমা সুরক্ষা:** কোনো বিদ্যমান টেবিল, কলাম, কনস্ট্রেইন্ট বা RPC সিগনেচার প্রজেক্ট ওনারের স্পষ্ট অনুমতি ছাড়া পরিবর্তন বা ড্রপ করা যাবে না। নতুন পরিবর্তন সর্বদা নতুন নম্বরযুক্ত SQL Migration ফাইল (`008_*.sql` ইত্যাদি) হিসেবে লিখতে হবে।
2. **লাইভ কাস্টমার ডেটা সুরক্ষা:** প্রোডাকশন Supabase ডাটাবেস থেকে কখনোই সরাসরি লাইভ কাস্টমার, অর্ডার বা পেমেন্ট রেকর্ড `DELETE` বা `TRUNCATE` করা যাবে না।
3. **RLS ও Authentication দুর্বল করা নিষিদ্ধ:** কোনো টেবিলে RLS বন্ধ (`DISABLE ROW LEVEL SECURITY`) করা, `USING (true)` লিখে প্রাইভেট টেবিল খুলে দেওয়া, অথবা `Migration 007`-এর Delivery Portal Exclusivity ট্রিগার দুর্বল করা সম্পূর্ণ নিষিদ্ধ।
4. **Storage ফাইল সুরক্ষা:** `giftkart-media` বা `giftkart-hero-animations` বাকেট থেকে কোনো ফাইল ডাটাবেস রেফারেন্স যাচাই না করে ডিলিট করা যাবে না।
5. **Existing Functionality সংরক্ষণ:** কোনো নতুন ফিচার বা রিফ্যাক্টর করার সময় Customer Checkout, Admin Order Processing, এবং `/Delivery` PIN + Payment Confirmation ফ্লো যাতে ভেঙে না যায় তা নিশ্চিত করতে হবে।
6. **বড় পরিবর্তনের আগে Backup বাধ্যতামূলক:** যেকোনো ডাটাবেস মাইগ্রেশন, স্টোরেজ মাইগ্রেশন বা বড় রিফ্যাক্টরের আগে Supabase SQL/Table ব্যাকআপ এবং Git ব্রাঞ্চ/ট্যাগ তৈরি করতে হবে।
7. **প্রতিটি পরিবর্তনের পরে Regression Testing:** প্রতিটি কোড পরিবর্তনের পর `npm run lint`, `npm run build` এবং তিনটি প্যানেল (Storefront, Admin, Delivery Portal) ম্যানুয়ালি রিগ্রেশন টেস্ট করতে হবে।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Database Documentation](./DATABASE_DOCUMENTATION.md) · [Developer Onboarding](./DEVELOPER_ONBOARDING.md) · [Known Issues & Pending Work](./KNOWN_ISSUES_AND_PENDING_WORK.md)*
