# GiftKart — Technology Stack

> **Strict Audit Rule:** এখানে শুধুমাত্র সেইসব Technology, Library ও Service-ই তালিকাভুক্ত করা হয়েছে যেগুলো বর্তমান `package.json`, `vite.config.ts`, `vercel.json`, `supabase/`, `server.ts`, এবং `src/` কোডবেসে **বাস্তবে ব্যবহৃত হয়েছে**। অব্যবহৃত বা শুধু Placeholder হিসেবে থাকা টেকনোলজিগুলোকে আলাদা সেকশনে স্পষ্টভাবে চিহ্নিত করা হয়েছে।

---

## 1. Programming Languages

| Language | Version / Spec | ব্যবহার |
|---|---|---|
| **TypeScript** | `~7.0.2` (ES2022 target, `react-jsx`) | সম্পূর্ণ Frontend (`src/`), Local Express Backend (`server.ts`), এবং Vercel Serverless API (`api/`). |
| **SQL / PL/pgSQL** | PostgreSQL (Supabase) | Database Schema, RLS Policies, Triggers, এবং `SECURITY DEFINER` RPC Functions (`supabase/migrations/001`–`007`). |
| **TypeScript (Deno)** | Deno Runtime (`@supabase/functions-js` / `Deno.serve`) | Supabase Edge Function (`supabase/functions/giftkart-telegram-notify/index.ts`). |
| **CSS** | CSS3 + Tailwind v4 directives | গ্লোবাল ও প্যানেল-আইসোলেটেড স্টাইলশিট (`src/index.css`, `src/styles/storefront.css`, `admin.css`, `delivery.css`). |
| **JavaScript (ES6+)** | Browser Service Worker API | PWA Service Worker (`public/sw.js`) এবং `index.html` boot watchdog script। |

---

## 2. Frontend Framework & Build Tooling

| Technology | Exact Version (`package.json`) | ভূমিকা |
|---|---|---|
| **React** | `19.0.1` | মূল UI ফ্রেমওয়ার্ক (Functional Components, Hooks, `React.lazy`, `Suspense`, `memo`). |
| **React DOM** | `19.0.1` | ব্রাউজার রেন্ডারিং (`createRoot` in `src/main.tsx`). |
| **React Router DOM** | `7.18.6` | ক্লায়েন্ট-সাইড রাউটিং (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `Outlet`, `useParams`, `useSearchParams`). |
| **Vite** | `8.3.0` | ডেভেলপমেন্ট বান্ডলার ও প্রোডাকশন বিল্ড টুল (`vite.config.ts`, `manualChunks`, CSS code splitting). |
| **@vitejs/plugin-react** | `6.1.1` | Vite-এর জন্য React JSX ও Fast Refresh প্লাগইন। |

---

## 3. UI & CSS Framework

| Technology | Exact Version | ব্যবহার |
|---|---|---|
| **Tailwind CSS** | `4.3.3` | ইউটিলিটি-ফার্স্ট স্টাইলিং (`@import "tailwindcss";`). |
| **@tailwindcss/vite** | `4.3.3` | Tailwind CSS v4 Vite ইন্টিগ্রেশন প্লাগইন। |
| **lucide-react** | `0.546.0` | Storefront, Admin Panel এবং Delivery Portal জুড়ে ভেক্টর আইকন লাইব্রেরি। |
| **Google Fonts** | Webfont CDN (`index.html`) | `Inter` (ইংরেজি UI ফন্ট) এবং `Tiro Bangla` (বাংলা টাইপোগ্রাফি সাপোর্ট)। |

---

## 4. Client Libraries & Packages (বাস্তবে ব্যবহৃত)

| Package | Version | কোথায় ও কেন ব্যবহৃত হয় |
|---|---|---|
| **@supabase/supabase-js** | `2.119.2` | Supabase Database queries, RPC calls, Auth (Email/Password + Google OAuth), Storage uploads, এবং Realtime WebSocket channels (`src/lib/supabase.ts`, `src/services/supabase/*`). |
| **html5-qrcode** | `2.3.8` | Delivery Portal (`/Delivery`) ক্যামেরা-ভিত্তিক Barcode (Code-128, Code-39, Code-93, EAN-13, UPC-A, ITF) ও QR Code স্ক্যানিং (`src/components/delivery/DeliveryBarcodeScannerModal.tsx`). |
| **jsbarcode** | `3.12.3` | অর্ডারের জন্য PII-মুক্ত Code-128 অর্ডার রেফারেন্স বারকোড রেন্ডারিং (`src/components/order/OrderBarcode.tsx`). |
| **qrcode** | `1.5.4` | ১) ডেলিভারি পোর্টালে ডায়নামিক NPCI `upi://pay` QR কোড তৈরি (`DeliveryPortalPage.tsx`), ২) PDF রিসিপ্টে Google Review QR কোড তৈরি (`src/utils/orderReceiptPdf.ts`). |
| **jspdf** | `4.2.1` | কাস্টমার ও অ্যাডমিনের জন্য A4 পোর্ট্রেট অফিসিয়াল Order Receipt / Tax Invoice PDF জেনারেট (`src/utils/orderReceiptPdf.ts`). |
| **lottie-web** | `5.13.0` | মোবাইল অর্ডার সাকসেস অ্যানিমেশন (`MobileOrderSuccessLottie.tsx`) ও অর্ডার ট্র্যাকিং ভেহিকল অ্যানিমেশন (`OrderTrackingVehicleLottie.tsx`). |

---

## 5. Backend Technology

| Technology | Exact Version | ব্যবহার |
|---|---|---|
| **Express** | `4.21.2` | লোকাল ডেভেলপমেন্ট ও Supabase-বিহীন ফলব্যাক ব্যাকএন্ড (`server.ts`), যা পোর্ট `3000`-এ চলে, Vite middleware মাউন্ট করে, `data/*.json`-এ লোকাল ডেটা পার্সিস্ট করে এবং SSE + Web Push সার্ভ করে। |
| **tsx** | `4.21.0` | `server.ts` সরাসরি TypeScript-এ রান করার জন্য (`npm run dev` / `npm start`). |
| **dotenv** | `17.2.3` | `server.ts`-এ `.env` ফাইল লোড করার জন্য। |
| **web-push** | `4.0.0` | Express সার্ভারে VAPID-ভিত্তিক Web Push Notification পাঠানোর জন্য (`server.ts`, `src/utils/pushNotifications.ts`). *(বি.দ্র.: শুধুমাত্র Express ব্যাকএন্ড চালু থাকলে সক্রিয়; Vercel স্ট্যাটিক/সার্ভারলেস ডিপ্লয়মেন্টে এর আলাদা API রুট নেই।)* |
| **Vercel Serverless Functions** | Node.js Request/Response (`@vercel/node` runtime) | পিনকোড ও GPS রিভার্স জিওকোডিং প্রক্সি: `api/location/pincode/[pincode].ts` এবং `api/location/reverse.ts`। |
| **Supabase Edge Functions** | Deno (`Deno.serve`) | `supabase/functions/giftkart-telegram-notify/index.ts` — নতুন অর্ডার ও কাস্টমার রেজিস্ট্রেশনে অ্যাডমিনকে Telegram নোটিফিকেশন পাঠায়। |

---

## 6. Supabase Services (যাচাইকৃত)

Supabase Project Reference: `ozopjebyoakjjvdsawzl` (`supabase/config.toml`)।

| Supabase Service | ব্যবহার |
|---|---|
| **PostgreSQL Database** | ২৫টি প্রোডাকশন টেবিল, সিকোয়েন্স (`giftkart_order_seq`), `pgcrypto` এক্সটেনশন (Delivery PIN bcrypt hashing), ইনডেক্স, ট্রিগার ও ২০টির বেশি RPC ফাংশন। |
| **Row Level Security (RLS)** | প্রতিটি টেবিলে কাস্টমার-আইসোলেশন, পাবলিক রিড ফিল্টারিং, অ্যাডমিন-অনলি রাইট, এবং ডেলিভারি পোর্টাল এক্সক্লুসিভিটি পলিসি। |
| **Supabase Auth** | কাস্টমার Email/Password সাইন-আপ/লগইন, Google OAuth (`signInWithOAuth`), পাসওয়ার্ড রিসেট (`resetPasswordForEmail`), এবং সিঙ্গেল-অ্যাডমিন JWT অথেন্টিকেশন। |
| **Supabase Storage** | ২টি পাবলিক বাকেট: `giftkart-media` (5 MB ইমেজ লিমিট) এবং `giftkart-hero-animations` (50 MB ভিডিও/অ্যানিমেশন লিমিট)। |
| **Supabase Realtime** | `supabase_realtime` পাবলিকেশনের মাধ্যমে PostgreSQL `postgres_changes` WebSocket সিঙ্ক (ডায়নামিক স্কোপ-ভিত্তিক সাবস্ক্রিপশন)। |
| **Supabase Edge Functions** | `giftkart-telegram-notify` (Telegram Bot webhook handler, `verify_jwt = false`, custom HMAC/constant-time secret header authentication)। |

---

## 7. Authentication System

- **Customer Authentication:** Supabase Auth (`email + password`, `Google OAuth`, `resetPasswordForEmail`, `onAuthStateChange`) + `public.customers` অটো-প্রভিশনিং ট্রিগার (`handle_new_auth_user`)। লোকাল ফলব্যাকে Express `scrypt` + HMAC-SHA256 Bearer টোকেন (30 দিন TTL)।
- **Admin Authentication:** Supabase Auth JWT + `public.admin_users` টেবিলের মাধ্যমে ইমেইল-লকড সিঙ্গেল-অ্যাডমিন ভেরিফিকেশন (`admin.giftkart@gmail.com`)। লোকাল ফলব্যাকে Express `scrypt` + HMAC-SHA256 Bearer টোকেন (7 দিন TTL)।
- **Delivery Portal Authentication:** আলাদা স্ট্যাটলেস PIN সিস্টেম। `public.delivery_portal_config`-এ `pgcrypto` `bf` (bcrypt cost 10) হ্যাশ সংরক্ষিত থাকে; `delivery_verify_pin` RPC দিয়ে যাচাই করে শুধু React মেমোরিতে সেশন রাখা হয় (`localStorage`-এ সংরক্ষণ হয় না)। লোকাল ফলব্যাকে আলাদা `DELIVERY_SIGNING_KEY` টোকেন (8 ঘণ্টা TTL)।

---

## 8. Hosting & Deployment

| Platform / Config | Source File | বিবরণ |
|---|---|---|
| **Vercel** | `vercel.json` | ফ্রেমওয়ার্ক `vite`, বিল্ড কমান্ড `npm run build`, আউটপুট `dist/`, SPA রিরাইট (`/api/`, `/assets/`, `/icons/`, `/sw.js`, `/manifest.webmanifest` বাদে সব রুট `/index.html`-এ), ক্যাশ হেডার (`no-cache` HTML/SW/Manifest-এ; `immutable` 1-বছর `/assets/*` ও `/icons/*`-এ)। |
| **Node.js / Express Runtime** | `server.ts`, `package.json` | `PORT=3000` (AI Studio / Cloud Run / Local Dev), `npm run dev` ও `npm start` উভয়েই `tsx server.ts` চালায়। |

---

## 9. PWA & Service Worker

| Component | Source File | বিবরণ |
|---|---|---|
| **Web App Manifest** | `public/manifest.webmanifest` | `display: "standalone"`, `theme_color: "#6A11CB"`, `background_color: "#FFFFFF"`, ৪টি আইকন (`192x192`, `512x512`, maskable ভ্যারিয়েন্ট)। |
| **Service Worker** | `public/sw.js` (v10) | `giftkart-static-v10` (MIME-verified Cache-First `/assets/*` ও `/icons/*`), `giftkart-media-v10` (Stale-While-Revalidate max 120 entries Supabase public media), Network-First `no-store` HTML navigations, এবং Web Push + `notificationclick` হ্যান্ডলার। |
| **Boot Watchdog & Chunk Recovery** | `index.html`, `src/main.tsx`, `src/utils/lazyWithRetry.ts` | পুরোনো ক্যাশড chunk বা SW ভার্সন মিসম্যাচ হলে স্বয়ংক্রিয়ভাবে SW আনরেজিস্টার, ক্যাশ ক্লিয়ার ও পেজ রিকভারি করে। |

---

## 10. অন্যান্য External Integrations (বাস্তবে ব্যবহৃত)

| Integration | কোথায় ব্যবহৃত হয় | বিবরণ |
|---|---|---|
| **India Post Postal PIN Code API** (`api.postalpincode.in`) | `api/location/pincode/[pincode].ts`, `api/location/reverse.ts`, `server.ts` | ৬-ডিজিটের পিনকোড থেকে পোস্ট অফিস, শহর ও জেলা যাচাই। |
| **Zippopotam.us API** (`api.zippopotam.us/IN`) | `api/location/pincode/[pincode].ts`, `server.ts` | India Post API ব্যর্থ হলে সেকেন্ডারি ফলব্যাক। |
| **OpenStreetMap Nominatim & Komoot Photon** | `api/location/reverse.ts`, `server.ts` | ব্রাউজার GPS কোঅর্ডিনেট থেকে ঠিকানা ও পিনকোড নির্ণয় (৮ কিমি ম্যাক্স ডিসট্যান্স ক্রস-চেকসহ)। |
| **Telegram Bot API** (`api.telegram.org`) | `supabase/functions/giftkart-telegram-notify/index.ts` | নতুন অর্ডার ও নতুন কাস্টমার রেজিস্ট্রেশনে অ্যাডমিনকে তাৎক্ষণিক Telegram অ্যালার্ট পাঠানো। |
| **WhatsApp Deep Links (`wa.me`)** | `StorefrontFooter.tsx`, `InfoAndPolicyPages.tsx`, `MobileHelpSupportPage.tsx`, ইত্যাদি | সরাসরি ব্রাউজার/অ্যাপে WhatsApp চ্যাট ওপেন করা (কোনো API SDK নয়)। |
| **Google Review Deep Link & QR** | `src/utils/orderReceiptPdf.ts` | রিসিপ্ট PDF-এ `https://g.page/r/CcQff11HnPMHEAE/review` এর স্ক্যানেবল QR কোড। |
| **Web Audio API** | `src/utils/deliveryScannerSound.ts`, `notificationSound.ts`, `orderSuccessSound.ts`, `refreshSound.ts` | বারকোড স্ক্যান বিপ, অর্ডার কনফার্মেশন ও নোটিফিকেশন সাউন্ড। |

---

## 11. যেসব Technology বাস্তবে ব্যবহার করা হয়নি (Not Used / Placeholder Only)

নতুন ডেভেলপারদের বিভ্রান্তি এড়াতে স্পষ্ট করা হলো যে নিচের টেকনোলজিগুলো **বর্তমানে প্রজেক্টে ব্যবহৃত হচ্ছে না**:

- **Gemini AI / `@google/genai`:** `.env.example`-এ `GEMINI_API_KEY` এবং `metadata.json`-এ `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` টেমপ্লেট হিসেবে থাকলেও `package.json`, `src/`, `server.ts`, `api/`, বা `supabase/`-এ এর কোনো ব্যবহার বা ইমপোর্ট নেই।
- **Cashfree Payment Gateway SDK:** শুধুমাত্র `src/services/integrations/cashfree.interface.ts`-এ `CashfreePlaceholderAdapter` (`connected: false`) আছে।
- **WhatsApp Business Cloud API:** শুধুমাত্র `src/services/integrations/whatsapp.interface.ts` স্টাব আছে (`connected: false`)।
- **Transactional Email Provider (Resend/SendGrid/SMTP):** শুধুমাত্র `src/services/integrations/email.interface.ts` স্টাব আছে (`connected: false`)। Auth ইমেইলগুলো Supabase Auth নিজে পাঠায়।
- **Google Analytics / Telemetry SDK:** শুধুমাত্র `src/services/integrations/analytics.interface.ts` স্টাব আছে (`connected: false`)।
- **Redis / Prisma / Drizzle / GraphQL / Redux:** ব্যবহৃত হয়নি। স্টেট ম্যানেজমেন্ট React Context + Custom SWR Cache (`storeQueryCache.ts`) দিয়ে করা হয়েছে।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Project Overview](./PROJECT_OVERVIEW.md) · [Project File Structure](./PROJECT_FILE_STRUCTURE.md) · [API & Backend Documentation](./API_BACKEND_DOCUMENTATION.md)*
