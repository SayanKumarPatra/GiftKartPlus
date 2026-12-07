# GiftKart — New Developer Onboarding Guide & Safety Rules

এই গাইডটি অনুসরণ করে একজন নতুন Professional Developer নিরাপদে GiftKart প্রজেক্ট সেটআপ, লোকাল ডেভেলপমেন্ট, টেস্টিং এবং ডিপ্লয়মেন্ট শুরু করতে পারবেন।

---

## 1. Required Software

- **Node.js:** v20 LTS বা তার উপরে (TypeScript 7 + Vite 8 + Express 4-এর জন্য)
- **npm:** v10+
- **Git:** ভার্সন কন্ট্রোল ও নিরাপদ ব্রাঞ্চিংয়ের জন্য
- **Supabase CLI (ঐচ্ছিক, কিন্তু প্রস্তাবিত):** SQL মাইগ্রেশন ও Edge Function (`giftkart-telegram-notify`) ডিপ্লয় করার জন্য
- **Vercel CLI (ঐচ্ছিক):** প্রোডাকশন Vercel Serverless `/api/location/*` লোকালি টেস্ট করার জন্য
- **আধুনিক ব্রাউজার:** Chrome / Edge / Safari (ক্যামেরা বারকোড স্ক্যানার ও PWA টেস্টিংয়ের জন্য)

---

## 2. Project Setup & Dependencies Installation

1. রিপোজিটরি ক্লোন করুন এবং প্রজেক্ট রুটে যান:
   ```bash
   git clone <repository-url>
   cd <project-folder>
   ```
2. সব ডিপেন্ডেন্সি ইনস্টল করুন:
   ```bash
   npm install
   ```
3. গুরুত্বপূর্ণ স্ক্রিপ্টসমূহ (`package.json`):
   - `npm run dev` — `tsx server.ts` চালায় (পোর্ট `3000`-এ Express + Vite middleware)।
   - `npm run lint` — `tsc --noEmit` দিয়ে সম্পূর্ণ TypeScript টাইপ-চেক করে।
   - `npm run build` — `vite build` দিয়ে `dist/` প্রোডাকশন বান্ডেল তৈরি করে।
   - `npm run preview` — প্রোডাকশন বিল্ড লোকালি প্রিভিউ করে।
   - `npm start` — প্রোডাকশন Express সার্ভার (`tsx server.ts`) চালায়।

---

## 3. Environment Variables Setup

1. `.env.example` কপি করে `.env` তৈরি করুন (`.env` কখনোই Git-এ কমিট করবেন না):
   ```bash
   cp .env.example .env
   ```
2. **Supabase Mode (Production / Staging — প্রস্তাবিত)** চালাতে নিচের ভ্যারিয়েবলগুলো সেট করুন:
   - `VITE_SUPABASE_URL` — আপনার Supabase প্রজেক্টের URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase Publishable (বা Anon) Key
   - `VITE_APP_URL` — লোকাল ডেভে `http://localhost:3000` (প্রোডাকশনে আপনার Vercel ডোমেইন)
3. **Local Express Fallback Mode** চালাতে চাইলে উপরের দুটি `VITE_SUPABASE_*` ফাঁকা রাখুন; তখন `server.ts` স্বয়ংক্রিয়ভাবে লোকাল `data/*.json` ডিস্ক স্টোরেজ ব্যবহার করবে।
4. **Telegram Edge Function Secrets** (শুধুমাত্র Supabase Edge Functions ড্যাশবোর্ড/CLI-তে সেট করতে হবে, ফ্রন্টএন্ড `.env`-এ নয়):
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`, `GIFTKART_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEYS`

---

## 4. Supabase Connection & Database Migrations

নতুন ডেভ/স্টেজিং Supabase প্রজেক্ট সেটআপ করার সময় **`supabase/migrations/` ফোল্ডারের ৭টি SQL ফাইল অবশ্যই ক্রমানুসারে (`001` থেকে `007`) রান করতে হবে**:

1. `001_giftkart_complete_schema.sql` — ২৩টি মূল টেবিল, RLS, `handle_new_auth_user()`, অর্ডার/ট্র্যাকিং RPC ও `giftkart-media` বাকেট।
2. `002_admin_delete_management.sql` — সফট ডিলিট ও রিসাইকেল বিন RPC।
3. `003_mobile_animation_banners.sql` — `mobile_animation_banners` টেবিল, `giftkart-hero-animations` বাকেট ও পাবলিশ/রোলব্যাক RPC।
4. `004_profile_verified_email_lock.sql` — ভেরিফাইড ইমেইল লক ট্রিগার ও অ্যাভাটার স্টোরেজ পলিসি।
5. `005_review_duplicate_prevention_and_storage.sql` — ডুপ্লিকেট রিভিউ প্রতিরোধ ইনডেক্স ও রিভিউ ফটো স্টোরেজ।
6. `006_delivery_portal_rpc.sql` — `delivery_portal_config` টেবিল ও Delivery Portal RPC ফাংশনসমূহ।
7. `007_enforce_delivery_portal_exclusivity.sql` — অ্যাডমিন প্যানেলে ডেলিভারি ও পেমেন্ট লক করার ট্রিগার ও RLS হার্ডেনিং।

### Auth Configuration Checklist (Supabase Dashboard)
- **Authentication → Providers:** Email/Password এবং Google OAuth এনাবল করুন।
- **URL Configuration:** Site URL এবং Redirect URLs-এ লোকাল (`http://localhost:3000`) ও প্রোডাকশন ডোমেইন যোগ করুন।
- **Admin Account Provisioning:** `admin.giftkart@gmail.com` অ্যাকাউন্টটি Auth-এ তৈরি হলে `on_auth_user_created` ট্রিগার স্বয়ংক্রিয়ভাবে `public.admin_users`-এ অ্যাডমিন রোল যুক্ত করে।
- **Delivery PIN Setup:** অ্যাডমিন হিসেবে `/admin/settings` → **Delivery Portal & UPI QR** সেকশনে গিয়ে পোর্টাল এনাবল করুন, ৪–১২ ডিজিটের Delivery PIN সেট করুন এবং Merchant UPI ID দিন।

---

## 5. Local Development Workflow

1. ডেভ সার্ভার চালু করুন:
   ```bash
   npm run dev
   ```
2. ব্রাউজারে ওপেন করুন:
   - **Customer Storefront:** `http://localhost:3000/`
   - **Admin Panel:** `http://localhost:3000/admin/login`
   - **Delivery Portal:** `http://localhost:3000/Delivery`
3. *নোট:* `server.ts` লোকাল ডেভে `/api/location/pincode/:pincode` এবং `/api/location/reverse` সরাসরি হ্যান্ডেল করে।

---

## 6. Build & Testing Checklist

কমিট বা ডিপ্লয়ের আগে অবশ্যই নিচের ধাপগুলো সম্পন্ন করুন:

1. **TypeScript Check:**
   ```bash
   npm run lint
   ```
2. **Production Build:**
   ```bash
   npm run build
   ```
3. **Manual Regression Checklist (৩টি প্যানেলেই):**
   - [ ] **Storefront:** হোমপেজ (Desktop + Mobile), প্রোডাক্ট ডিটেইলস, কার্ট, কুপন, COD চেকআউট, অর্ডার ট্র্যাকিং, লগইন/লগআউট, ভাষা পরিবর্তন (`en`/`bn`/`hi`)।
   - [ ] **Admin Panel:** অ্যাডমিন লগইন, অর্ডার `Processing` → `Out for Delivery` আপডেট, নিশ্চিত করা যে `Delivered` ও পেমেন্ট কনফার্মেশন Disabled আছে, প্রোডাক্ট/ক্যাটাগরি এডিট।
   - [ ] **Delivery Portal (`/Delivery`):** PIN আনলক, Order ID সার্চ / বারকোড স্ক্যান, Cash বা UPI QR + UTR দিয়ে ডেলিভারি কনফার্মেশন, এবং কাস্টমার পেজে PDF Receipt আনলক হওয়া যাচাই।

---

## 7. Deployment

- **Frontend + Location APIs (Vercel):**
  - Git রিপোজিটরি Vercel-এ কানেক্ট করে `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_URL` এনভায়রনমেন্ট ভ্যারিয়েবল দিন।
  - `vercel.json` স্বয়ংক্রিয়ভাবে Vite বিল্ড (`dist/`), `/api/location/*` Serverless Functions, SPA রিরাইট ও ক্যাশ হেডার কনফিগার করে।
- **Supabase Edge Function (`giftkart-telegram-notify`):**
  ```bash
  supabase functions deploy giftkart-telegram-notify --no-verify-jwt
  ```
  এবং Supabase Dashboard-এ `public.orders` ও `public.customers` টেবিলের `INSERT` ইভেন্টের জন্য Database Webhook (`x-giftkart-webhook-secret` হেডারসহ) সংযুক্ত করুন।

---

## 8. Database Safety Guidelines

- প্রোডাকশন ডাটাবেসে পরীক্ষা-নিরীক্ষা না করে সর্বদা আলাদা **Staging / Dev Supabase Project** ব্যবহার করুন।
- কোনো স্কিমা পরিবর্তনের আগে Supabase SQL ডাম্প বা পয়েন্ট-ইন-টাইম ব্যাকআপ নিন।
- সবসময় idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`) মাইগ্রেশন লিখুন এবং রোলব্যাক স্ক্রিপ্ট প্রস্তুত রাখুন।

---

## 9. Troubleshooting (সাধারণ সমস্যা ও সমাধান)

| সমস্যা | সম্ভাব্য কারণ | সমাধান |
|---|---|---|
| `/Delivery`-এ `MIGRATION_MISSING` এরর | `006_delivery_portal_rpc.sql` বা `007_*.sql` রান হয়নি | Supabase SQL Editor-এ মাইগ্রেশন `006` ও `007` রান করুন (`/admin/settings`-এ ইনলাইন SQL হেল্পারও আছে)। |
| ডিপ্লয়ের পর সাদা স্ক্রিন বা `Failed to fetch dynamically imported module` | ব্রাউজারে পুরোনো Service Worker ক্যাশড HTML/Chunk | `index.html` ওয়াচডগ ও `lazyWithRetry.ts` সাধারণত অটো-রিলোড করে; না হলে DevTools → Application → Service Workers → Unregister ও Hard Reload করুন। |
| Admin Panel-এ `Delivered` বা পেমেন্ট বাটন কাজ করছে না | এটি বাগ নয় — **Migration 007** দ্বারা ইচ্ছাকৃতভাবে লকড | ডেলিভারি ও পেমেন্ট কনফার্ম করতে `/Delivery` পোর্টাল ও Delivery PIN ব্যবহার করুন। |
| ক্যামেরা বারকোড স্ক্যানার ওপেন হচ্ছে না | `HTTP` (non-HTTPS) অরিজিন বা ক্যামেরা পারমিশন ডিনাইড | `https://` বা `localhost`-এ চালান এবং ব্রাউজার ক্যামেরা পারমিশন দিন; বিকল্প হিসেবে ম্যানুয়াল Order ID ইনপুট ব্যবহার করুন। |
| প্রোডাকশনে Web Push (`/api/push/*`) ব্যর্থ হচ্ছে | Vercel-এ `server.ts` চলে না; `/api/push/*` কেবল Express মোডে আছে | এটি পরিচিত আর্কিটেকচারাল লিমিটেশন (`KNOWN_ISSUES_AND_PENDING_WORK.md` দেখুন)। |
| Admin Login-এ "Unauthorized" দেখাচ্ছে | ইউজার ইমেইল `admin.giftkart@gmail.com` নয় বা `public.admin_users`-এ `is_active = true` নেই | `public.admin_users` টেবিলে সঠিক `user_id`, ইমেইল ও `is_active = true` যাচাই করুন। |

---

## 10. Developer Safety Rules (Part 14 — Mandatory Rules)

1. **অনুমতি ছাড়া Existing Database Table বা Column পরিবর্তন করবেন না।**
2. **লাইভ Customer, Order বা Payment ডেটা কখনোই সরাসরি Delete করবেন না।**
3. **Existing RLS Policy, Admin Auth, বা Delivery Portal Exclusivity Trigger (`007`) কখনোই দুর্বল বা বন্ধ করবেন না।**
4. **ডাটাবেস রেফারেন্স যাচাই না করে Supabase Storage (`giftkart-media`, `giftkart-hero-animations`) থেকে কোনো ফাইল Delete করবেন না।**
5. **Existing Storefront, Admin বা Delivery Portal Functionality নষ্ট করবেন না।**
6. **প্রতিটি বড় পরিবর্তনের আগে সম্পূর্ণ Code + Database Backup নিন।**
7. **প্রতিটি পরিবর্তনের পরে `npm run lint`, `npm run build` এবং ৩-প্যানেল Regression Testing বাধ্যতামূলক।**

---

*সংশ্লিষ্ট ডকুমেন্ট: [Security Documentation](./SECURITY_DOCUMENTATION.md) · [Database Documentation](./DATABASE_DOCUMENTATION.md) · [Known Issues & Pending Work](./KNOWN_ISSUES_AND_PENDING_WORK.md)*
