# GiftKart — Project Overview & Order/Payment Workflow

> **Audit Scope:** বর্তমান Source Code, Supabase SQL Migrations (`001`–`007`), Edge Function (`giftkart-telegram-notify`), Express Server (`server.ts`), এবং Vercel Serverless API (`/api/location/*`) যাচাই করে তৈরি।

---

## 1. GiftKart কী ধরনের Website?

**GiftKart** (*"Har Gift Mein Ek Kahani."*) হলো একটি **Personalized & Curated Gifting E-Commerce Web Application (SPA + PWA)**। এটি মূলত **Jalchak, Pingla, Paschim Medinipur, West Bengal** এবং আশেপাশের West Bengal / India delivery zone-এর জন্য তৈরি করা হয়েছে।

এখানে কাস্টমাররা Personalized Coffee Mug, Photo Frame, T-Shirt Print, Gift Box, Handmade Gift, PVC Card এবং অন্যান্য occasion-based gift ব্রাউজ, কাস্টমাইজ (text personalization / custom photo file metadata), অর্ডার, লাইভ ট্র্যাক এবং ডেলিভারির পর অফিসিয়াল PDF Receipt ডাউনলোড করতে পারেন।

---

## 2. Website-এর উদ্দেশ্য ও মূল Functionality

- **Hyperlocal + Regional Gifting Commerce:** পিনকোড-ভিত্তিক লোকেশন ডিটেকশন (GPS Reverse Geocode + India Post PIN lookup) ও ডেলিভারি চার্জ/অ্যাজ্টিমেটেড ডেলিভারি হিসাব।
- **Multi-Language Storefront:** English (`en`), বাংলা (`bn`), এবং हिन्दी (`hi`) — ডায়নামিক ল্যাঙ্গুয়েজ প্যাক ও বাংলা অটো-ট্রান্সলেশন সাপোর্ট।
- **Mobile-First + Desktop Dual UI:** একই URL-এ মোবাইলের জন্য App-like UI (`MobileHeader`, `MobileBottomNav`, `MobileHomePage`, `MobileCartPage`, `MobileCheckoutPage`, `MobileOrdersPage`) এবং ডেস্কটপের জন্য সম্পূর্ণ আলাদা Desktop UI (`DesktopHeader`, `StorefrontFooter`, `HomeSections`)।
- **Strict Role & Workflow Separation:**
  - কাস্টমার অর্ডার প্লেস ও ট্র্যাক করে।
  - অ্যাডমিন প্রোডাক্ট, ক্যাটাগরি, অর্ডার প্রসেসিং, প্যাকিং ও শিপিং পরিচালনা করে।
  - **ডেলিভারি কনফার্মেশন ও পেমেন্ট কালেকশন (Cash / UPI)** শুধুমাত্র ডেডিকেটেড `/Delivery` পোর্টাল থেকে ডেলিভারি পার্টনারের PIN যাচাই করেই সম্পন্ন করা যায় — অ্যাডমিন প্যানেল থেকেও এটি বাইপাস করা সম্ভব নয় (PostgreSQL Trigger + RLS দ্বারা লক করা)।
- **Installable PWA:** Service Worker (`public/sw.js` v10) ও Web App Manifest (`public/manifest.webmanifest`) এর মাধ্যমে মোবাইল ও ডেস্কটপে ইনস্টলযোগ্য।

---

## 3. তিনটি Panel-এর ভূমিকা (Three Isolated Panels)

`src/routes/AppRouter.tsx`-এ পুরো অ্যাপ্লিকেশনকে **৩টি সম্পূর্ণ বিচ্ছিন্ন (Isolated) Panel Shell**-এ ভাগ করা হয়েছে:

| Panel | Base Route | Shell Component | মূল ব্যবহারকারী | প্রধান দায়িত্ব |
|---|---|---|---|---|
| **Customer Website (Storefront)** | `/*` | `src/panels/StorefrontPanelShell.tsx` | সাধারণ ভিজিটর ও রেজিস্টার্ড কাস্টমার | প্রোডাক্ট ব্রাউজিং, সার্চ, ফিল্টার, উইশলিস্ট, কার্ট, চেকআউট, অর্ডার ট্র্যাকিং, রিভিউ, প্রোফাইল ও ঠিকানা ব্যবস্থাপনা, ইনভয়েস ডাউনলোড, হেল্প/সাপোর্ট। |
| **Admin Panel** | `/admin/*` | `src/panels/AdminPanelShell.tsx` | একমাত্র অনুমোদিত অ্যাডমিন (`admin.giftkart@gmail.com`) | ড্যাশবোর্ড অ্যানালিটিক্স, প্রোডাক্ট/ক্যাটাগরি/সাবক্যাটাগরি CRUD, অর্ডার প্রসেসিং (`New Order` → `Out for Delivery`), কাস্টমার ও রিভিউ মডারেশন, ব্যানার/মোবাইল অ্যানিমেশন ব্যানার/কুপন, নোটিফিকেশন, ওয়েবসাইট সেটিংস, সফট-ডিলিট রিসাইকেল বিন, পেমেন্ট মনিটরিং (Read-Only)। |
| **Delivery Portal** | `/delivery/*` (Case-insensitive, যেমন `/Delivery`) | `src/panels/DeliveryPanelShell.tsx` | অনুমোদিত ডেলিভারি পার্টনার | Delivery PIN দিয়ে সেশন আনলক, Order ID সার্চ বা ক্যামেরা Barcode/QR স্ক্যান, অর্ডার ডিটেইলস ও ঠিকানা যাচাই, ডেলিভারি কনফার্মেশন, Cash বা Dynamic UPI QR + UTR পেমেন্ট সংগ্রহ এবং অর্ডার `Delivered` + `Paid` মার্ক করা। |

> **Isolation Architecture:** Admin Panel কখনোই Storefront-এর `CartProvider`, `LanguageProvider`, `storefront.css` বা `LiveNotificationHost` লোড করে না। একইভাবে Delivery Portal-এ কোনো `AuthProvider`, `CartProvider`, `LanguageProvider`, বা গ্লোবাল Realtime চ্যানেল মাউন্ট হয় না।

---

## 4. সম্পূর্ণ System Architecture

```text
+-------------------------------------------------------------------------+
|                        CLIENT BROWSER / PWA                             |
|  React 19 + React Router 7 + Vite 8 + Tailwind CSS 4 + SW v10           |
|                                                                         |
|  +----------------------+ +-------------------+ +--------------------+  |
|  | StorefrontPanelShell | | AdminPanelShell   | | DeliveryPanelShell |  |
|  | (/* routes)          | | (/admin/* routes) | | (/delivery/*)      |  |
|  +----------+-----------+ +---------+---------+ +----------+---------+  |
|             |                       |                      |            |
|             +-----------+-----------+----------------------+            |
|                         v                                               |
|         Service Registry (src/services/registry.ts)                     |
|         + SWR Cache & Deduplication (storeQueryCache.ts)                |
+---------+---------------------------------------+-----------------------+
          |                                       |
          | (Production / Supabase Mode)          | (Local Fallback Mode)
          v                                       v
+-------------------------------------+  +--------------------------------+
|       SUPABASE BACKEND              |  | EXPRESS SERVER (server.ts)     |
|  - PostgreSQL (25 tables)           |  | - Disk JSON Store (data/*.json)|
|  - Row Level Security (RLS)         |  | - HMAC Auth & Delivery Tokens  |
|  - PL/pgSQL RPCs & Triggers         |  | - SSE (/api/store/events)      |
|  - Supabase Auth (Email + Google)   |  | - Web Push VAPID (web-push)    |
|  - Storage (2 public buckets)       |  +--------------------------------+
|  - Realtime WebSockets (Scoped)     |
|  - Edge Function (Deno):            |  +--------------------------------+
|    giftkart-telegram-notify  ------>|  | VERCEL SERVERLESS FUNCTIONS    |
|    (Order/Customer -> Telegram Bot) |  | - /api/location/pincode/[pin]  |
+-------------------------------------+  | - /api/location/reverse        |
                                         | (India Post + Nominatim/Photon)|
                                         +--------------------------------+
```

---

## 5. Frontend, Backend ও Database কীভাবে একসঙ্গে কাজ করে

1. **Dual-Mode Registry (`src/services/registry.ts`):**
   - `VITE_SUPABASE_URL` এবং `VITE_SUPABASE_PUBLISHABLE_KEY` (বা `VITE_SUPABASE_ANON_KEY`) সেট থাকলে অ্যাপ **Supabase Mode**-এ চলে (`src/services/supabase/*`)।
   - উক্ত এনভায়রনমেন্ট ভ্যারিয়েবল না থাকলে অ্যাপ স্বয়ংক্রিয়ভাবে **Local/Express Mode**-এ (`src/services/local/*` + `server.ts`) ফলব্যাক করে।
2. **SWR Caching & Store Events (`src/services/cache/storeQueryCache.ts` + `src/storage/storeEvents.ts`):**
   - ফ্রন্টএন্ড `useStoreData.ts` হুকগুলোর মাধ্যমে ডেটা ফেচ করে। পাবলিক ডেটা (Products, Categories, Hero Banners, Store Settings, Delivery Zones, Coupons) মেমোরি ও `localStorage` (`giftkart:swr:v1:*`) এ ক্যাশ হয়।
   - কোনো mutation হলে বা Supabase Realtime ইভেন্ট এলে নির্দিষ্ট `StoreEventTopic` emit হয়ে কেবল সংশ্লিষ্ট ক্যাশ কী ইনভ্যালিডেট ও রিফেচ হয়।
3. **Database-First Business Rules:**
   - অর্ডার প্লেসমেন্ট (`place_giftkart_order`), অর্ডার ক্যান্সেলেশন (`cancel_my_order`), পাবলিক ট্র্যাকিং (`track_order_by_number`), সফট ডিলিট/রিস্টোর (`admin_soft_delete_*`, `admin_restore_*`), অ্যানিমেশন ব্যানার পাবলিশ (`publish_mobile_animation_banner`), এবং ডেলিভারি কনফার্মেশন (`delivery_complete_order`) — সব গুরুত্বপূর্ণ অপারেশন `SECURITY DEFINER` PostgreSQL RPC Function-এর মাধ্যমে অ্যাটমিকভাবে এক্সিকিউট হয়।
4. **Telegram Admin Alerts:**
   - নতুন অর্ডার বা নতুন কাস্টমার রেজিস্ট্রেশন হলে Supabase Database Webhook → `supabase/functions/giftkart-telegram-notify` Edge Function ট্রিগার করে, যা Postgres REST API থেকে রেকর্ড রি-ভেরিফাই করে Telegram Bot API-তে নোটিফিকেশন পাঠায়। *(বি.দ্র.: লাইভ Supabase Dashboard-এ Database Webhook কনফিগারেশন সরাসরি কোডবেস থেকে যাচাই করা যায়নি — `Not Found / Not Verified`।)*
5. **Location Resolution API:**
   - চেকআউট ও হেডার লোকেশন পিকার `/api/location/pincode/:pincode` এবং `/api/location/reverse?lat=&lon=` কল করে। Production (Vercel)-এ এগুলো `/api/location/*` Serverless Function হিসেবে চলে, আর লোকাল ডেভেলপমেন্টে `server.ts` একই এন্ডপয়েন্ট সার্ভ করে।

---

## 6. Complete Payment & Order Workflow (Part 10)

### 6.1 End-to-End Order Lifecycle

```text
[Customer Checkout]
   |  place_giftkart_order() RPC
   |  Payment Method: Cash on Delivery (COD)
   |  Order Status: "New Order" | Payment Status: "UNPAID"
   v
[Admin Panel: /admin/orders]
   |  1. Processing  ("Your order is being prepared.")
   |  2. Packed      ("Your gift has been packed and is ready for dispatch.")
   |  3. Shipped     ("Your order has been shipped." + Courier/Tracking ID)
   |  4. In Transit  ("Your order is on the way." + ETA)
   |  5. Out for Delivery ("Your order is out for delivery. Please stay available.")
   |  (Exception branches: Cancelled / Delivery Failed / Returned)
   |  **Admin CANNOT set "Delivered" or modify Payment Status (Locked by Migration 007)**
   v
[Delivery Portal: /Delivery]
   |  1. Delivery Partner authenticates via PIN (delivery_verify_pin RPC)
   |  2. Searches Order ID or scans Code-128 Barcode / QR (delivery_lookup_order RPC)
   |  3. Collects Payment:
   |       - Cash on Delivery (Cash collected at doorstep)
   |       - OR Dynamic NPCI UPI QR scanned by customer + Partner enters 6-36 char UTR/Ref ID
   |  4. Confirms Delivery -> delivery_complete_order() RPC (Row-locked FOR UPDATE)
   |       - Sets session flag: giftkart.delivery_portal_tx = 'authorized'
   |       - Updates orders.fulfillment_status = 'Delivered'
   |       - Updates orders.payment_status = 'PAID' (canonical: 'Paid')
   |       - Inserts audit rows in order_payments, order_status_history, order_notifications
   v
[Post-Delivery Realtime Sync]
   |  - Customer Storefront (/my-orders, /track-order): Shows Delivered + Paid
   |  - Official PDF Receipt & Print unlocked for Customer (isOrderReceiptAvailable === true)
   |  - Verified Purchase Review eligibility unlocked for Customer
   |  - Admin Panel (/admin/orders, /admin/payments): Read-only sync via Supabase Realtime
```

### 6.2 Order Status বনাম Payment Status (সম্পূর্ণ আলাদা সিস্টেম)

কোডবেসে (`src/utils/orderLifecycle.ts`) Order Fulfillment Status এবং Payment Status সম্পূর্ণ আলাদা রাখা হয়েছে। **কোনো অর্ডার শুধু `Delivered` হলেই তা অটোমেটিক `Paid` ধরে নেওয়া হয় না** (`normalizePaymentStatus` সরাসরি `paymentDetails.status` / `payment_status` পড়ে)।

#### Order Fulfillment Statuses (`orders.fulfillment_status`)

| Stage Type | Canonical Status | Display / Legacy Aliases | কে আপডেট করতে পারে? |
|---|---|---|---|
| Core Stage 1 | `New Order` | `New`, `Demo Placed`, `Confirmed` | System (Order Creation) |
| Core Stage 2 | `Processing` | `Preparing` | Admin Panel |
| Core Stage 3 | `Packed` | `Packed` | Admin Panel |
| Core Stage 4 | `Shipped` | `Shipped / Dispatched` | Admin Panel |
| Core Stage 5 | `In Transit` | `In Transit` | Admin Panel |
| Core Stage 6 | `Out for Delivery` | `Out for Delivery` | Admin Panel |
| Core Stage 7 | `Delivered` | `Completed` | **শুধুমাত্র Delivery Portal (`/Delivery`)** |
| Exception | `Cancelled` | `Cancelled` | Customer (শুধুমাত্র `New Order` / `Processing` অবস্থায়) অথবা Admin |
| Exception | `Delivery Failed` | `Delivery Failed` | Admin Panel |
| Exception | `Returned` | `Returned` | Admin Panel |

> **Finalized Order Lock:** কোনো অর্ডার `Delivered` বা `Cancelled` হয়ে গেলে সেটি Finalized হিসেবে লক হয়ে যায় এবং Admin Panel থেকে আর অন্য কোনো স্ট্যাটাসে নেওয়া যায় না।

#### Payment Statuses (`orders.payment_status` & `order_payments.status`)

| Canonical UI Status | Database Value | অর্থ | কে আপডেট করতে পারে? |
|---|---|---|---|
| `Unpaid` | `UNPAID` / `PENDING` / `FAILED` | অর্ডার প্লেস হয়েছে কিন্তু এখনো পেমেন্ট সংগ্রহ হয়নি (COD ডিফল্ট)। | System (Order Creation) |
| `Payment Collected` | `PAYMENT_COLLECTED` | পেমেন্ট সংগ্রহ হয়েছে (Legacy / intermediate status support)। | Delivery Portal / Historical Records |
| `Paid` | `PAID` / `SUCCESS` | ডেলিভারির সময় Cash বা UPI (UTR সহ) পেমেন্ট সফলভাবে গৃহীত ও নিশ্চিত হয়েছে। | **শুধুমাত্র Delivery Portal (`/Delivery`)** |
| `Refunded` | `REFUNDED` | রিফান্ড রেকর্ডকৃত (টাইপ ও UI সাপোর্ট আছে, তবে স্বয়ংক্রিয় রিফান্ড গেটওয়ে নেই)। | Historical / DB-level only |

### 6.3 বর্তমানে চালু Payment Method বনাম ভবিষ্যতে পরিকল্পিত Payment Integration

| Payment Method | বর্তমান অবস্থা | বাস্তবায়নের বিবরণ |
|---|---|---|
| **Cash on Delivery (COD)** | **চালু (Active — Checkout-এ একমাত্র সক্রিয় অপশন)** | `CartAndCheckoutPages.tsx` ও `MobileCheckoutPage.tsx`-এ কাস্টমার COD সিলেক্ট করে অর্ডার প্লেস করে। অর্ডার `UNPAID` হিসেবে তৈরি হয়। |
| **Doorstep Cash Collection** | **চালু (Active — `/Delivery` পোর্টালে)** | ডেলিভারি পার্টনার কাস্টমারের কাছ থেকে নগদ টাকা নিয়ে `CASH` মোডে ডেলিভারি কনফার্ম করে। |
| **Doorstep Dynamic UPI QR (NPCI `upi://pay`)** | **চালু (Active — `/Delivery` পোর্টালে)** | অ্যাডমিন সেটিংসে Merchant UPI ID ও Payee Name সেট থাকলে `/Delivery` পোর্টালে `qrcode` লাইব্রেরি দিয়ে ডায়নামিক অ্যামাউন্টসহ UPI QR তৈরি হয়। কাস্টমার পেমেন্ট করলে পার্টনার 6–36 ক্যারেক্টারের UPI Transaction ID / UTR লিখে কনফার্ম করে। |
| **Online Checkout UPI** | **বন্ধ / Coming Soon** | চেকআউট পেজে *"Online Payment (UPI)"* অপশনটি disabled/coming soon অবস্থায় দেখানো হয়। |
| **Cashfree Payment Gateway** | **পরিকল্পিত — সংযুক্ত নয় (`Not Connected`)** | `src/services/integrations/cashfree.interface.ts`-এ শুধুমাত্র `CashfreePlaceholderAdapter` TypeScript interface ও `CashfreeNotConnectedError` স্টাব আছে। কোনো লাইভ SDK বা ওয়েবহুক নেই। |

---

*সংশ্লিষ্ট ডকুমেন্ট: [Tech Stack](./TECH_STACK.md) · [Feature Documentation](./FEATURE_DOCUMENTATION.md) · [Database Documentation](./DATABASE_DOCUMENTATION.md)*
