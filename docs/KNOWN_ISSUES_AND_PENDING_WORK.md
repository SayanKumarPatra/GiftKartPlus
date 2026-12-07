# GiftKart — Current Project Status, Known Bugs & Pending Work

> **Audit Standard:** শুধুমাত্র কোডবেস ও SQL মাইগ্রেশনে সম্পূর্ণভাবে বাস্তবায়িত ফিচারকেই `Completed` হিসেবে চিহ্নিত করা হয়েছে। যেগুলো আংশিক, স্টাব বা এখনো পরিকল্পনায় আছে, সেগুলো স্পষ্টভাবে `Partially Completed` বা `Not Implemented` বিভাগে রাখা হয়েছে।

---

## 1. Master Feature Status Table

| Feature / Subsystem | Status | Verified Details |
|---|---|---|
| **3-Panel Isolated Architecture** (Storefront, Admin, Delivery) | **Completed** | `AppRouter.tsx` + `StorefrontPanelShell`, `AdminPanelShell`, `DeliveryPanelShell` সম্পূর্ণ আইসোলেটেড। |
| **Customer Homepage, Catalog, Search, Filters & Product Details** | **Completed** | Desktop ও Mobile ডুয়াল UI, ভ্যারিয়েন্ট, পার্সোনালাইজেশন, শেয়ার মোডাল, পিনকোড ডেলিভারি এস্টিমেট। |
| **Customer Auth (Email/Password + Google OAuth + Password Reset)** | **Completed** | Supabase Auth + `customers` ট্রিগার + ভেরিফাইড ইমেইল লক (`Migration 004`)। |
| **Cart, Coupons, Saved Addresses & COD Checkout** | **Completed** | ক্রস-ডিভাইস কার্ট সিঙ্ক (`customer_carts`), GPS/PIN লুকআপ, কুপন ভ্যালিডেশন, `place_giftkart_order` RPC। |
| **My Orders, Public Tracking, Order Cancel & Official PDF Receipt** | **Completed** | `track_order_by_number` RPC, Lottie ভ্যান ট্র্যাকার, `cancel_my_order`, A4 PDF (`jspdf`) + Google Review QR + Print। |
| **Wishlist & Verified Purchase Reviews (with Photos)** | **Completed** | `customer_wishlists`, `product_reviews`, ডুপ্লিকেট প্রিভেনশন (`Migration 005`), অ্যাডমিন মডারেশন। |
| **Multi-Language i18n (`en`, `bn`, `hi`)** | **Completed** | ডায়নামিক বাংলা ও হিন্দি ল্যাঙ্গুয়েজ প্যাক + বাংলা অটো-ট্রান্সলেট ফলব্যাক। |
| **Admin Panel (Dashboard, Products, Categories, Orders, Customers, Banners, Mobile Animations, Offers, Reviews, Settings, Security, Recycle Bin)** | **Completed** | সম্পূর্ণ CRUD, সার্ভার-সাইড পেজিনেটেড অর্ডার, সফট-ডিলিট রিসাইকেল বিন (`Migration 002`), অ্যানিমেশন ব্যানার পাবলিশ/রোলব্যাক (`Migration 003`)। |
| **Delivery Portal (`/Delivery`) — PIN, Barcode/QR Scanner, Cash & Dynamic UPI QR + UTR** | **Completed** | bcrypt PIN (`Migration 006`), `html5-qrcode` স্ক্যানার (Torch + Zoom + POS Beep), ডায়নামিক NPCI UPI QR, ও 4-লেয়ার Admin Exclusivity Lock (`Migration 007`)। |
| **PWA Manifest & Service Worker v10** | **Completed** | `manifest.webmanifest`, `public/sw.js` v10, বুট ওয়াচডগ ও চ্যাঙ্ক এরর রিকভারি। |
| **Telegram Admin Alerts (`giftkart-telegram-notify`)** | **Partially Completed** | Deno Edge Function কোড সম্পূর্ণ ও সিকিউর; তবে লাইভ Supabase Dashboard-এ Database Webhook ও Edge Secrets কনফিগারেশন ওয়ার্কস্পেস থেকে যাচাইযোগ্য নয় (`Not Found / Not Verified`)। |
| **Web Push Lock-Screen Notifications (VAPID)** | **Partially Completed** | `server.ts` + `public/sw.js` + `pushNotifications.ts` Express মোডে কাজ করে, কিন্তু Vercel প্রোডাকশনে `/api/push/*` Serverless Endpoint নেই (কেবল ইন-অ্যাপ/ব্রাউজার লোকাল নোটিফিকেশন চলে)। |
| **Base64-to-Storage Image Migration (STEP 5)** | **Partially Completed** | `TempStep5CategoryMigrationTest.tsx` এখনো `AdminCategoriesPage.tsx`-এ `categories.cat-all-gifts` টেস্ট করার জন্য মাউন্ট করা আছে; লাইভ DB-এর বাকি রো-গুলোর মাইগ্রেশন স্ট্যাটাস `Not Found / Not Verified`। |
| **Custom Photo Upload for Personalized Products** | **Partially Completed** | `supportsPhotoUpload` ও `custom_photo_file_name` ফিল্ড সংরক্ষিত হয়, তবে কাস্টম প্রোডাক্ট ফটোর জন্য আলাদা ফাইল আপলোড/ডাউনলোড Storage পাইপলাইন নেই। |
| **Gift Wrapping Feature** | **Partially Completed (Disabled in UI)** | `gift_wrap_config` ও `gift_wrap_styles` টেবিল, RLS ও টাইপস আছে, কিন্তু `CartContext.tsx` বর্তমানে এটি ফোর্স-ডিসেবল (`enabled: false`, `charge = 0`) করে রেখেছে। |
| **Online Checkout Payment (Cashfree / Prepaid UPI / Cards)** | **Not Implemented** | চেকআউটে Online UPI "Temporarily Unavailable / Coming Soon"; `cashfree.interface.ts` শুধুমাত্র unconnected placeholder stub। |
| **WhatsApp Business Cloud API Automation** | **Not Implemented** | শুধুমাত্র `whatsapp.interface.ts` stub আছে; বর্তমান অ্যাপে কেবল `wa.me` ম্যানুয়াল চ্যাট লিংক ব্যবহৃত হয়। |
| **Transactional Email Service (Resend/SMTP)** | **Not Implemented** | শুধুমাত্র `email.interface.ts` stub আছে (Supabase Auth ইমেইল বাদে আলাদা অর্ডার/রিসিপ্ট ইমেইল নেই)। |
| **Analytics / Telemetry Integration** | **Not Implemented** | শুধুমাত্র `analytics.interface.ts` no-op stub আছে। |
| **Automated Unit / E2E Test Suite** | **Not Implemented** | `package.json`-এ কোনো টেস্ট রানার (Vitest/Playwright/Jest) বা টেস্ট ফাইল নেই। |

---

## 2. Known Bugs & Code Discrepancies (যাচাইকৃত)

1. **Temporary Debug/Test Widget Mounted in Production Admin UI:**
   - `src/pages/admin/AdminCategoriesPage.tsx` (লাইন ২৪ ও ৩০০)-এ `TempStep5CategoryMigrationTest` কম্পোনেন্টটি এখনো রেন্ডার হচ্ছে। STEP 5 টেস্টিং শেষ হলে এটি সরানো জরুরি।
2. **Realtime Publication vs. Client Subscription Mismatch:**
   - `src/services/supabase/supabaseRealtime.ts` ফাইলটি `order_status_history`, `customer_addresses`, এবং `admin_activity_logs` টেবিলে `postgres_changes` সাবস্ক্রাইব করে, কিন্তু SQL মাইগ্রেশন `001`–`007`-এ এই ৩টি টেবিল `supabase_realtime` পাবলিকেশনে যোগ করা হয়নি। (ফলে লাইভ ড্যাশবোর্ডে আলাদাভাবে যোগ করা না থাকলে এই ৩ টেবিলের Realtime ইভেন্ট ফায়ার করবে না।)
3. **Service Worker Registration Query Version Drift:**
   - `src/utils/pushNotifications.ts` (লাইন ৮০)-এ ফলব্যাক রেজিস্ট্রেশনে `/sw.js?v=5` লেখা আছে, যেখানে `src/main.tsx` ও `public/sw.js` এখন v10 আর্কিটেকচারে চলে।
4. **Order Address Change Stored in `customer_addresses` Table:**
   - `supabaseOrderService.ts` অর্ডার অ্যাড্রেস-চেঞ্জ রিকোয়েস্ট রাখার জন্য আলাদা টেবিলের বদলে `customer_addresses` টেবিলে বিশেষ প্রিফিক্সযুক্ত রো ব্যবহার করে — এটি কাজ করলেও দীর্ঘমেয়াদে স্কিমা ক্লিনলিনেস ও কোয়েরি ফিল্টারিংয়ে জটিলতা তৈরি করে।

---

## 3. Technical Limitations

- **Single Hardcoded Admin Email:** `admin.giftkart@gmail.com` একাধিক SQL মাইগ্রেশন (`001`, `002`, `006`, `007`), Edge Function এবং ফ্রন্টএন্ড সার্ভিসে নির্ধারিত। নতুন অ্যাডমিন ইমেইল যোগ করতে হলে একাধিক স্তরে পরিবর্তন লাগবে।
- **Delivery PIN Brute-Force Rate Limiting Absent in SQL RPC:** `delivery_verify_pin` bcrypt ব্যবহার করে নিরাপদে হ্যাশ যাচাই করে, তবে ডাটাবেস লেভেলে ব্যর্থ প্রচেষ্টার কাউন্টার বা টেম্পোরারি লকআউট নেই।
- **Vercel vs. Express Feature Parity:** Vercel-এ `server.ts` চলে না, তাই `web-push` VAPID এন্ডপয়েন্ট (`/api/push/*`) প্রোডাকশনে সক্রিয় নয়।
- **In-Memory Edge Function Deduplication:** `giftkart-telegram-notify`-এর ৬০-মিনিটের ডুপ্লিকেট প্রিভেনশন ইন-মেমোরি `Map`-এ চলে; Deno isolate কোল্ড-স্টার্ট হলে এটি রিসেট হয়।
- **Client-Supplied Pricing in Order Payload:** `place_giftkart_order` RPC-তে অর্ডারের দাম/ডিসকাউন্ট সার্ভার-সাইড `products` ও `coupons` টেবিল থেকে সম্পূর্ণ রি-কম্পিউট করার বদলে পে-লোড ডেটার উপর নির্ভর করে — উচ্চ-নিরাপত্তার জন্য সার্ভার-সাইড রি-ক্যালকুলেশন যুক্ত করা উচিত।
- **No Automated Stock Deduction:** অর্ডার প্লেস বা ক্যান্সেল হলে `products.stock_count` স্বয়ংক্রিয়ভাবে আপডেট হয় না।

---

## 4. Pending Improvements (Cleanup & Optimization)

- **Remove Unused Legacy Assets (~3.93 MB):**
  - `public/assets/giftkart-delivery-boy.png` (`1.1 MB`, কোথাও রেফারেন্স নেই)
  - `src/assets/images/` ফোল্ডারের ৫টি `.jpg` ফাইল (`~2.83 MB`, কোনো ইমপোর্ট নেই)
- **Optimize Brand Logo Asset:** `public/assets/aistudio/GiftKart_Gift_Cart_Logo_604a8052.png` বর্তমানে **900 KB**; এটি কম্প্রেস করে WebP/অপ্টিমাইজড PNG করা হলে প্রতিটি পেজ লোড ও PDF জেনারেট দ্রুত হবে।
- **Clean Up Unused Template References:** `.env.example`-এ `GEMINI_API_KEY` এবং `metadata.json`-এ `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` ব্যবহার না হওয়ায় বিভ্রান্তি দূর করতে ডকুমেন্ট/ক্লিনআপ করা যেতে পারে।
- **Run Live Production Audit:** ডিপ্লয়কৃত Vercel URL-এ Lighthouse, Bundle Visualizer এবং Supabase Query Explain Analyze চালিয়ে বাস্তব Before/After মেট্রিকস রেকর্ড করা।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Development Roadmap](./DEVELOPMENT_ROADMAP.md) · [Performance Report](./PERFORMANCE_REPORT.md) · [Security Documentation](./SECURITY_DOCUMENTATION.md)*
