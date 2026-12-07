# GiftKart — Future Development Roadmap

এই রোডম্যাপটি বর্তমান কোডবেসের বাস্তব অবস্থা, অসমাপ্ত/পেন্ডিং কাজ এবং আর্কিটেকচারাল লিমিটেশন বিশ্লেষণ করে **Short-term**, **Medium-term**, এবং **Long-term** ধাপে সাজানো হয়েছে।

---

## 1. Short-Term Improvements (Immediate Hygiene, Security & Performance — 1–4 Weeks)

| # | Task | Priority | Dependency | সম্ভাব্য Risk | Complexity |
|---|---|---|---|---|---|
| S1 | **Remove Temporary STEP 5 Test Component:** `AdminCategoriesPage.tsx` থেকে `TempStep5CategoryMigrationTest.tsx` আনমাউন্ট ও রিমুভ করা (Base64→Storage মাইগ্রেশন সম্পন্ন ও ভেরিফাই হওয়ার পর)। | **High** | লাইভ DB-তে সব ক্যাটাগরি/প্রোডাক্ট Base64 ইমেজ Storage URL-এ মাইগ্রেট নিশ্চিত করা | মাইগ্রেশন অসম্পূর্ণ থাকলে কিছু ক্যাটাগরি ইমেজ Base64-এ থেকে যেতে পারে | **Low** |
| S2 | **Unused Asset Cleanup & Logo Compression:** অব্যবহৃত `public/assets/giftkart-delivery-boy.png` (1.1 MB) ও `src/assets/images/*.jpg` (~2.83 MB) যাচাই করে অপসারণ এবং 900 KB লোগো PNG-কে অপ্টিমাইজড WebP/PNG (<60 KB)-এ রূপান্তর। | **High** | `orderReceiptPdf.ts`-এ PDF লোগো রেন্ডারিং টেস্ট | PDF রিসিপ্টে লোগোর গুণমান বা অ্যাসপেক্ট রেশিও পরিবর্তন হতে পারে | **Low** |
| S3 | **Fix Realtime Publication Mismatch:** `supabaseRealtime.ts`-এ সাবস্ক্রাইব করা `order_status_history`, `customer_addresses`, ও `admin_activity_logs` টেবিলগুলোকে নতুন Migration (`008`) দিয়ে `supabase_realtime`-এ যোগ করা অথবা অপ্রয়োজনীয় সাবস্ক্রিপশন সরানো। | **Medium** | নতুন SQL Migration + স্টেজিং টেস্টিং | অতিরিক্ত Realtime ইভেন্ট ফায়ার হলে কোটা সামান্য বাড়তে পারে | **Low** |
| S4 | **Server-Side Price & Coupon Recalculation Hardening:** `place_giftkart_order` RPC-তে ক্লায়েন্ট পে-লোডের দাম ও কুপন ডিসকাউন্টের পরিবর্তে সরাসরি `products` ও `coupons` টেবিল থেকে সার্ভার-সাইড দাম রি-কম্পিউট করা। | **High** | Migration `008` + Checkout রিগ্রেশন টেস্ট | ভ্যারিয়েন্ট প্রাইসিং বা ফ্রি-ডেলিভারি থ্রেশহোল্ডে মিসম্যাচ হলে অর্ডার ফেল হতে পারে | **Medium** |
| S5 | **Automated Test Baseline (Vitest / Smoke Tests):** `orderLifecycle.ts`, `orderBarcode.ts`, `storeQueryCache.ts`, ও চেকআউট ক্যালকুলেশনের জন্য ইউনিট টেস্ট যোগ করা। | **Medium** | Dev dependency (`vitest`) | প্রোডাকশন কোডে জিরো রিস্ক | **Low** |

---

## 2. Medium-Term Improvements (Core Feature Completion — 1–3 Months)

| # | Task | Priority | Dependency | সম্ভাব্য Risk | Complexity |
|---|---|---|---|---|---|
| M1 | **Live Online Payment Gateway (Cashfree / Razorpay UPI & Cards):** `cashfree.interface.ts` স্টাব প্রতিস্থাপন করে Supabase Edge Function-এর মাধ্যমে নিরাপদ অর্ডার সেশন ক্রিয়েশন, HMAC Webhook ভেরিফিকেশন এবং চেকআউটে অনলাইন UPI/কার্ড পেমেন্ট চালু করা। | **High** | মার্চেন্ট KYC, সার্ভার-সাইড Webhook Edge Function, Migration `007` ট্রিগারে `payment_gateway_tx` অনুমোদন যোগ | ডাবল পেমেন্ট, অসম্পূর্ণ ওয়েবহুক বা রিফান্ড সিঙ্ক এরর | **High** |
| M2 | **Dedicated Order Address-Change Table:** বর্তমানে `customer_addresses` টেবিলের বিশেষ প্রিফিক্স রো-এর পরিবর্তে আলাদা `order_address_change_requests` টেবিল ও RLS তৈরি করা। | **Medium** | নতুন SQL Migration + `supabaseOrderService.ts` আপডেট | পুরোনো পেন্ডিং রিকোয়েস্ট ডেটা মাইগ্রেশন দরকার হবে | **Medium** |
| M3 | **Production Web Push via Supabase Edge Function:** বর্তমানে Express-only `/api/push/*` (VAPID) কে Supabase টেবিল (`push_subscriptions`) + Edge Function-এ সরিয়ে Vercel প্রোডাকশনে লক-স্ক্রিন পুশ নোটিফিকেশন চালু করা। | **Medium** | `push_subscriptions` টেবিল + VAPID Edge Secret | iOS Safari PWA পারমিশন ও সাবস্ক্রিপশন এক্সপায়ারি হ্যান্ডলিং | **Medium** |
| M4 | **Delivery Partner Rate Limiting & Individual Accounts:** `delivery_verify_pin`-এ ব্রুট-ফোর্স প্রোটেকশন (রেট লিমিট / লকআউট) এবং ভবিষ্যতে একাধিক ডেলিভারি পার্টনারের আলাদা অডিট ট্র্যাকিং (`partner_name` / `partner_id`)। | **High** | নতুন Migration + Admin Delivery Settings UI | ভুল লকআউট লজিক বৈধ ডেলিভারি পার্টনারকে ব্লক করতে পারে | **Medium** |
| M5 | **Custom Photo Upload at Product/Checkout:** বর্তমানে `custom_photo_file_name` মেটাডেটা স্টোর হয়; কাস্টমারের আপলোড করা কাস্টম গিফট ফটো প্রাইভেট Supabase Storage বাকেটে নিরাপদে সংরক্ষণ ও অ্যাডমিন অর্ডার পেজে ডাউনলোড সাপোর্ট। | **Medium** | নতুন প্রাইভেট Storage Bucket + Signed URL পলিসি | স্টোরেজ কোটা বৃদ্ধি ও বড় ফাইল আপলোড ফেলিওর | **Medium** |
| M6 | **Gift Wrap Decision (Re-enable or Cleanly Deprecate):** `CartContext.tsx`-এ বর্তমানে ফোর্স-ডিসেবল থাকা Gift Wrap ফিচারটি পুনরায় চালু করা অথবা অ্যাডমিন ও UI থেকে স্পষ্টভাবে আর্কিভ করা। | **Low** | প্রোডাক্ট/বিজনেস সিদ্ধান্ত | প্রাইস সামারি ও PDF রিসিপ্ট ক্যালকুলেশন ভেরিফিকেশন প্রয়োজন | **Low** |

---

## 3. Long-Term Improvements (Scale, Growth & Automation — 3–6+ Months)

| # | Task | Priority | Dependency | সম্ভাব্য Risk | Complexity |
|---|---|---|---|---|---|
| L1 | **Transactional Email & WhatsApp Business API Automation:** `email.interface.ts` ও `whatsapp.interface.ts` স্টাবগুলোকে বাস্তব Resend/SMTP এবং WhatsApp Cloud API Edge Function-এ রূপান্তর করে অর্ডার কনফার্মেশন, শিপিং ও PDF রিসিপ্ট অটো-ডেলিভারি। | **Medium** | Meta WhatsApp Business approval, Domain SPF/DKIM/DMARC | টেমপ্লেট রিজেকশন ও প্রতি-মেসেজ খরচ | **High** |
| L2 | **Inventory Reservation & Automated Stock Deduction:** অর্ডার প্লেস হলে স্বয়ংক্রিয়ভাবে `products.stock_count` কমানো এবং ক্যান্সেল হলে স্টক রিস্টোর করা। | **Medium** | `place_giftkart_order` ও `cancel_my_order` RPC আপডেট | কনকারেন্ট চেকআউটে রেস কন্ডিশন (রো-লকিং প্রয়োজন) | **Medium** |
| L3 | **Multi-Admin RBAC (Role-Based Access Control):** সিঙ্গেল অ্যাডমিন (`admin.giftkart@gmail.com`) মডেল থেকে স্টাফ রোল (যেমন `ORDER_MANAGER`, `CATALOG_EDITOR`, `SUPER_ADMIN`) সমর্থন। | **Low** | `admin_users` RLS ও `require_giftkart_admin_email()` রিফ্যাক্টর | পারমিশন মিসকনফিগারেশনে সিকিউরিটি রিস্ক | **High** |
| L4 | **Production Observability & Real Analytics:** `analytics.interface.ts`-কে প্রাইভেসি-ফ্রেন্ডলি অ্যানালিটিক্স ও Error Tracking (যেমন Sentry)-এ যুক্ত করা এবং বাস্তব Core Web Vitals মনিটরিং চালু করা। | **Low** | প্রাইভেসি পলিসি আপডেট | থার্ড-পার্টি স্ক্রিপ্টে বান্ডেল সাইজ বৃদ্ধি (defer লোডিং আবশ্যক) | **Low** |
| L5 | **Shipping Courier API & Return/Refund Automation:** Shiprocket/Delhivery-এর মতো কুরিয়ার অ্যাগ্রিগেটর ইন্টিগ্রেশন, অটো AWB জেনারেট এবং রিটার্ন/রিফান্ড ওয়ার্কফ্লো। | **Low** | অনলাইন পেমেন্ট গেটওয়ে (M1) + কুরিয়ার অ্যাকাউন্ট | থার্ড-পার্টি API ডাউনটাইম ও ওয়েবহুক ড্রিফট | **High** |

---

*সংশ্লিষ্ট ডকুমেন্ট: [Known Issues & Pending Work](./KNOWN_ISSUES_AND_PENDING_WORK.md) · [Performance Report](./PERFORMANCE_REPORT.md) · [Developer Onboarding](./DEVELOPER_ONBOARDING.md)*
