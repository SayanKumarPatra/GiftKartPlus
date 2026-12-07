# GiftKart — Complete Database Documentation (Supabase PostgreSQL)

> **Verification Scope:** এই ডকুমেন্টের প্রতিটি Table, Column, Data Type, Constraint, Index, RLS Policy, Function, Trigger, Realtime Publication, এবং Storage Bucket সরাসরি প্রজেক্টের ৭টি SQL Migration ফাইল (`supabase/migrations/001` থেকে `007`) যাচাই করে লেখা হয়েছে।
>
> **Live Database Note:** এই অডিটে লাইভ Supabase প্রজেক্টে (`ozopjebyoakjjvdsawzl`) সরাসরি SQL কানেকশন ছিল না। তাই মাইগ্রেশন স্ক্রিপ্টের বাইরে ম্যানুয়ালি Supabase Dashboard-এ কোনো অতিরিক্ত টেবিল/ইনডেক্স/পলিসি যোগ করা হয়ে থাকলে তা `Not Found / Not Verified`।

---

## 1. Schema Summary

- **Schema:** `public` (+ `auth.users`, `storage.buckets`, `storage.objects`)
- **Total Tables:** **25** (`23` in Migration 001 + `1` in Migration 003 + `1` in Migration 006)
- **Extensions Used:** `pgcrypto` (Delivery PIN bcrypt hashing — `crypt` / `gen_salt('bf', 10)`)
- **Sequences:** `public.giftkart_order_seq` (অর্ডার নম্বর `GK-YYYY-XXXX` জেনারেট করতে ব্যবহৃত)

---

## 2. Complete Table Catalog (25 Tables)

### A. Identity, Accounts & Customer State (5 Tables)

#### 1. `public.admin_users`
- **উদ্দেশ্য ও ফিচার:** অনুমোদিত অ্যাডমিন অ্যাকাউন্ট ভেরিফিকেশন (Admin Login, `is_giftkart_admin()` RLS হেল্পার)।
- **Columns:**
  - `user_id` `UUID` **PK**, **FK** → `auth.users(id) ON DELETE CASCADE`
  - `email` `TEXT` `NOT NULL UNIQUE`
  - `display_name` `TEXT` `NOT NULL`
  - `role` `TEXT` `NOT NULL CHECK (role IN ('SINGLE_ADMIN', 'SUPER_ADMIN'))`
  - `is_active` `BOOLEAN` `NOT NULL DEFAULT true`
  - `created_at` `TIMESTAMPTZ`, `updated_at` `TIMESTAMPTZ`
- **RLS:** `admin_users_self_read` (নিজের রো রিড) এবং `admin_users_admin_all` (সক্রিয় অ্যাডমিনের ফুল অ্যাক্সেস)।

#### 2. `public.customers`
- **উদ্দেশ্য ও ফিচার:** কাস্টমার প্রোফাইল, অ্যাকাউন্ট স্ট্যাটাস (`ACTIVE`/`BLOCKED`), নোটিফিকেশন প্রেফারেন্স, ও সফট ডিলিট (Customer Profile, Admin Customers, Recently Deleted)।
- **Columns:**
  - `id` `UUID` **PK**, **FK** → `auth.users(id) ON DELETE CASCADE`
  - `full_name` `TEXT` `NOT NULL DEFAULT ''`
  - `email` `TEXT` `NOT NULL UNIQUE`
  - `phone` `TEXT` `NOT NULL DEFAULT ''`
  - `default_city` `TEXT` `NOT NULL DEFAULT 'Jalchak'`
  - `avatar_url` `TEXT`
  - `status` `TEXT` `NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED'))`
  - `whatsapp_updates_on` `BOOLEAN` `DEFAULT true`
  - `order_updates_on` `BOOLEAN` `DEFAULT true`
  - `offers_on` `BOOLEAN` `DEFAULT true`
  - `registered_at` `TIMESTAMPTZ`, `updated_at` `TIMESTAMPTZ`
  - *(Migration 002)* `deleted_at` `TIMESTAMPTZ`, `deleted_by` `TEXT`
- **RLS:** কাস্টমার কেবল নিজের নন-ডিলিটেড রো পড়তে/ইনসার্ট/আপডেট করতে পারে; অ্যাডমিন সব রো পরিচালনা করতে পারে।

#### 3. `public.customer_addresses`
- **উদ্দেশ্য ও ফিচার:** কাস্টমারের সেভ করা ডেলিভারি অ্যাড্রেসসমূহ (Profile, Checkout)। *বিশেষ নোট:* শিপমেন্টের আগে কাস্টমারের অর্ডার অ্যাড্রেস-চেঞ্জ রিকোয়েস্টগুলোও বিশেষ প্রিফিক্সযুক্ত `id`/`label` ব্যবহার করে এই টেবিলে সংরক্ষিত হয় (`supabaseOrderService.ts`)।
- **Columns:**
  - `id` `TEXT` **PK**
  - `customer_id` `UUID` `NOT NULL` **FK** → `public.customers(id) ON DELETE CASCADE`
  - `label`, `full_name`, `phone`, `email`, `address_line1`, `area`, `landmark`, `delivery_zone_id`, `city`, `state`, `pincode` (`TEXT`)
  - `is_default` `BOOLEAN` `NOT NULL DEFAULT false`
  - `created_at` `TIMESTAMPTZ`, `updated_at` `TIMESTAMPTZ`
- **RLS:** কাস্টমার কেবল নিজের অ্যাড্রেস CRUD করতে পারে; অ্যাডমিনের রিড/ম্যানেজ অ্যাক্সেস আছে।

#### 4. `public.customer_wishlists`
- **উদ্দেশ্য ও ফিচার:** কাস্টমারের সেভ করা উইশলিস্ট প্রোডাক্ট (Wishlist Page, Product Card)।
- **Columns:**
  - `customer_id` `UUID` **FK** → `public.customers(id) ON DELETE CASCADE`
  - `product_id` `TEXT` **FK** → `public.products(id) ON DELETE CASCADE`
  - `created_at` `TIMESTAMPTZ`
  - **Composite PK:** `(customer_id, product_id)`
- **RLS:** কাস্টমার নিজের রো CRUD; অ্যাডমিন রিড অ্যাক্সেস।

#### 5. `public.customer_carts`
- **উদ্দেশ্য ও ফিচার:** লগ-ইন করা কাস্টমারের ক্রস-ডিভাইস কার্ট সিঙ্ক (Cart Drawer, Cart Page, Checkout)।
- **Columns:**
  - `customer_id` `UUID` **PK**, **FK** → `public.customers(id) ON DELETE CASCADE`
  - `items` `JSONB` `NOT NULL DEFAULT '[]'::jsonb`
  - `gift_wrap` `JSONB` `NOT NULL DEFAULT '{}'::jsonb`
  - `updated_at` `TIMESTAMPTZ`
- **RLS:** কাস্টমার কেবল নিজের কার্ট CRUD করতে পারে।

---

### B. Product Catalog & Merchandising (5 Tables)

#### 6. `public.categories`
- **উদ্দেশ্য ও ফিচার:** প্রোডাক্ট ক্যাটাগরি লিস্টিং, হোমপেজ ক্যাটাগরি গ্রিড, ও অ্যাডমিন ক্যাটাগরি ম্যানেজমেন্ট।
- **Columns:**
  - `id` `TEXT` **PK**
  - `slug` `TEXT` `NOT NULL UNIQUE`
  - `name` `TEXT` `NOT NULL`
  - `description` `TEXT`
  - `image_url` `TEXT`
  - `sort_order` `INTEGER` `NOT NULL DEFAULT 0`
  - `is_active` `BOOLEAN` `NOT NULL DEFAULT true`
  - `translations` `JSONB` `NOT NULL DEFAULT '{}'::jsonb`
  - `created_at` `TIMESTAMPTZ`, `updated_at` `TIMESTAMPTZ`
- **RLS:** পাবলিক শুধু `is_active = true` রিড; অ্যাডমিন ফুল CRUD।

#### 7. `public.subcategories`
- **উদ্দেশ্য ও ফিচার:** প্রতিটি ক্যাটাগরির অধীনে সাবক্যাটাগরি ফিল্টারিং।
- **Columns:**
  - `id` `TEXT` **PK**
  - `category_id` `TEXT` `NOT NULL` **FK** → `public.categories(id) ON DELETE CASCADE`
  - `slug` `TEXT` `NOT NULL`, `name` `TEXT` `NOT NULL`
  - `is_active` `BOOLEAN` `DEFAULT true`, `sort_order` `INTEGER` `DEFAULT 0`
  - `created_at`, `updated_at` `TIMESTAMPTZ`
  - **Unique Constraint:** `(category_id, slug)`
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

#### 8. `public.products`
- **উদ্দেশ্য ও ফিচার:** মূল প্রোডাক্ট ক্যাটালগ (Shop, Product Details, Search, Admin Products)।
- **Columns:**
  - `id` `TEXT` **PK**, `slug` `TEXT UNIQUE`, `sku` `TEXT UNIQUE`
  - `name`, `short_description`, `description` (`TEXT`)
  - `price_inr` `NUMERIC(10,2)`, `compare_at_price_inr` `NUMERIC(10,2)`
  - `category_id` `TEXT` **FK** → `public.categories(id) ON DELETE RESTRICT`
  - `subcategory_id` `TEXT` **FK** → `public.subcategories(id) ON DELETE SET NULL`
  - `occasion_tags` `TEXT[]`, `images` `TEXT[]`, `variants` `JSONB`
  - `availability` `TEXT` `CHECK (availability IN ('IN_STOCK', 'OUT_OF_STOCK', 'PREORDER'))`
  - `stock_count` `INTEGER`
  - `is_best_seller`, `is_featured`, `is_active`, `is_archived` (`BOOLEAN`)
  - `supports_personalization`, `supports_photo_upload` (`BOOLEAN`), `personalization_prompt` `TEXT`
  - `translations` `JSONB`, `created_at`, `updated_at` `TIMESTAMPTZ`
- **RLS:** পাবলিক শুধু `is_active = true AND is_archived = false` রিড; অ্যাডমিন ফুল CRUD।

#### 9. `public.gift_wrap_config` (Singleton: `id = 'primary'`)
- **উদ্দেশ্য ও ফিচার:** গ্লোবাল গিফট র‍্যাপ কনফিগারেশন (ডাটাবেসে বিদ্যমান, তবে বর্তমানে `CartContext.tsx`-এ ফ্রন্টএন্ডে নিষ্ক্রিয়)।
- **Columns:** `id` `TEXT` **PK** (`'primary'`), `globally_enabled` `BOOLEAN`, `default_charge_inr` `NUMERIC(10,2)`, `max_message_length` `INTEGER`, `updated_at` `TIMESTAMPTZ`।
- **RLS:** পাবলিক রিড; অ্যাডমিন আপডেট।

#### 10. `public.gift_wrap_styles`
- **উদ্দেশ্য ও ফিচার:** গিফট র‍্যাপ স্টাইল অপশনসমূহ (ফ্রন্টএন্ডে বর্তমানে নিষ্ক্রিয়)।
- **Columns:** `id` `TEXT` **PK**, `name`, `description`, `charge_inr` `NUMERIC(10,2)`, `accent_color_hex`, `is_active` `BOOLEAN`, `sort_order` `INTEGER`, `created_at`, `updated_at`।
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

---

### C. Storefront Marketing, Zones & Settings (6 Tables)

#### 11. `public.delivery_zones`
- **উদ্দেশ্য ও ফিচার:** এলাকাভিত্তিক ডেলিভারি চার্জ, ফ্রি ডেলিভারি থ্রেশহোল্ড ও আনুমানিক ডেলিভারি দিন।
- **Columns:** `id` `TEXT` **PK**, `name`, `state`, `charge_inr` `NUMERIC(10,2)`, `free_delivery_above_inr` `NUMERIC(10,2)`, `estimated_days` `TEXT`, `is_active` `BOOLEAN`, `sort_order` `INTEGER`, `created_at`, `updated_at`।
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

#### 12. `public.hero_banners`
- **উদ্দেশ্য ও ফিচার:** ডেস্কটপ হোমপেজ হিরো স্লাইডার ব্যানার।
- **Columns:** `id` `TEXT` **PK**, `title_prefix`, `title_highlight`, `subtitle`, `cta_label`, `cta_href`, `image_url`, `occasion_tag`, `is_active` `BOOLEAN`, `sort_order` `INTEGER`, `created_at`, `updated_at`।
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

#### 13. `public.mobile_animation_banners` *(Migration 003)*
- **উদ্দেশ্য ও ফিচার:** মোবাইল হোমপেজের ডায়নামিক অ্যানিমেশন/ভিডিও হিরো ব্যানার ম্যানেজমেন্ট (Draft, Published, Backup, Disabled লাইফসাইকেল)।
- **Columns:**
  - `id` `TEXT` **PK**, `title` `TEXT`, `media_type` `TEXT` (`'VIDEO'|'GIF'|'IMAGE'`), `mime_type` `TEXT`
  - `file_size_bytes` `BIGINT`, `storage_bucket` `TEXT`, `storage_path` `TEXT`, `public_url` `TEXT`
  - `poster_storage_path` `TEXT`, `poster_url` `TEXT`, `fallback_image_url` `TEXT`
  - `status` `TEXT` `CHECK (status IN ('DRAFT', 'PUBLISHED', 'BACKUP', 'DISABLED'))`
  - `display_options` `JSONB`, `uploaded_by_email` `TEXT`, `published_at` `TIMESTAMPTZ`, `created_at`, `updated_at`
- **Special Index:** Partial unique index নিশ্চিত করে যে একই সময়ে সর্বোচ্চ ১টি রো-ই `status = 'PUBLISHED'` হতে পারে।
- **RLS:** পাবলিক শুধু `status = 'PUBLISHED'` রিড; অ্যাডমিন ফুল CRUD + RPC।

#### 14. `public.coupons`
- **উদ্দেশ্য ও ফিচার:** ডিসকাউন্ট কুপন কোড ও চেকআউট ডিসকাউন্ট ভ্যালিডেশন।
- **Columns:** `id` `TEXT` **PK**, `code` `TEXT UNIQUE`, `title`, `description`, `discount_type` (`'PERCENTAGE'|'FLAT_INR'`), `value` `NUMERIC(10,2)`, `min_order_inr`, `max_discount_inr`, `valid_from`, `valid_until`, `linked_banner_id` **FK** → `public.hero_banners(id) ON DELETE SET NULL`, `is_active` `BOOLEAN`, `created_at`, `updated_at`।
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

#### 15. `public.store_settings` (Singleton: `id = 'primary'`)
- **উদ্দেশ্য ও ফিচার:** সম্পূর্ণ স্টোর কনফিগারেশন (যোগাযোগ, অ্যানাউন্সমেন্ট বার, নিউজলেটার, পেজ কন্টেন্ট, সোশ্যাল লিংক, SEO, পলিসি, ফুটার, এবং অ্যাক্টিভ মোবাইল অ্যানিমেশন মেটা)।
- **Columns:** `id` `TEXT` **PK** (`'primary'`), স্টোর মেটা কলামসমূহ + `banner`, `announcement`, `newsletter`, `page_content`, `social_links`, `seo`, `policies`, `footer_content` (`JSONB`), `contact_version` `INTEGER`, `updated_at` `TIMESTAMPTZ`।
- **RLS:** পাবলিক রিড; অ্যাডমিন আপডেট।

#### 16. `public.store_notifications`
- **উদ্দেশ্য ও ফিচার:** অ্যাডমিন কর্তৃক প্রকাশিত স্টোরওয়াইড নোটিফিকেশন ব্রডকাস্ট।
- **Columns:** `id` `TEXT` **PK**, `title`, `message`, `target_audience`, `is_active` `BOOLEAN`, `created_at`, `updated_at`।
- **RLS:** পাবলিক অ্যাক্টিভ রিড; অ্যাডমিন ফুল CRUD।

---

### D. Orders, Payments & Order Lifecycle (5 Tables)

#### 17. `public.orders`
- **উদ্দেশ্য ও ফিচার:** মূল অর্ডার রেকর্ড (Checkout, My Orders, Tracking, Admin Orders, Delivery Portal, Telegram Notify)।
- **Columns:**
  - `id` `TEXT` **PK**, `order_number` `TEXT NOT NULL UNIQUE`
  - `mode` `TEXT`, `customer_id` `UUID` **FK** → `public.customers(id) ON DELETE SET NULL`, `customer_email` `TEXT`
  - `customer_details` `JSONB`, `gift_wrap` `JSONB`
  - `subtotal_inr`, `gift_wrap_charge_inr`, `delivery_charge_inr`, `discount_inr`, `grand_total_inr` (`NUMERIC(10,2)`)
  - `coupon_code` `TEXT`, `payment_method` `TEXT`, `payment_status` `TEXT`, `payment_reference` `TEXT`, `payment_gateway_status` `TEXT`
  - `fulfillment_status` `TEXT`
  - `shipping_details` `JSONB`, `payment_details` `JSONB`, `receipt` `JSONB`
  - `created_at`, `updated_at` `TIMESTAMPTZ`
  - *(Migration 002)* `deleted_at` `TIMESTAMPTZ`, `deleted_by` `TEXT`
- **RLS:** কাস্টমার শুধু নিজের নন-ডিলিটেড অর্ডার পড়তে পারে (ইনসার্ট কেবল `place_giftkart_order` RPC দিয়ে); অ্যাডমিন আপডেট করতে পারে কিন্তু **Migration 007 Trigger** অ্যাডমিনকে `Delivered` বা `payment_status`/`payment_details` পরিবর্তন করতে দেয় না।

#### 18. `public.order_items`
- **উদ্দেশ্য ও ফিচার:** অর্ডারের প্রতিটি পণ্যের অপরিবর্তনীয় স্ন্যাপশট (নাম, SKU, দাম, ভ্যারিয়েন্ট, পার্সোনালাইজেশন, ইমেজ)।
- **Columns:** `id` `TEXT` **PK**, `order_id` `TEXT` **FK** → `public.orders(id) ON DELETE CASCADE`, `product_id` `TEXT` **FK** → `public.products(id) ON DELETE SET NULL`, স্ন্যাপশট কলামসমূহ (`product_name_snapshot`, `product_sku_snapshot`, `unit_price_inr_snapshot`, `quantity`, `line_total_inr`, `selected_variants` `JSONB`, `personalization_details`, `custom_photo_file_name`, `image_snapshot`), `created_at`।
- **RLS:** কাস্টমার নিজের অর্ডারের আইটেম রিড; অ্যাডমিন রিড।

#### 19. `public.order_status_history`
- **উদ্দেশ্য ও ফিচার:** অর্ডারের প্রতিটি স্ট্যাটাস ও পেমেন্ট ইভেন্টের অডিট টাইমলাইন।
- **Columns:** `id` `TEXT` **PK**, `order_id` `TEXT` **FK** → `public.orders(id) ON DELETE CASCADE`, `event_type`, `status`, `note`, `updated_by`, `admin_name`, `admin_email`, `metadata_summary`, `timestamp` `TIMESTAMPTZ`।
- **RLS:** কাস্টমার নিজের অর্ডারের হিস্ট্রি রিড; অ্যাডমিন রিড/ইনসার্ট।

#### 20. `public.order_payments`
- **উদ্দেশ্য ও ফিচার:** প্রতিটি অর্ডারের পেমেন্ট কালেকশন লগ (Cash / UPI + UTR)।
- **Columns:** `id` `TEXT` **PK**, `order_id` `TEXT` **FK** → `public.orders(id) ON DELETE CASCADE`, `status`, `amount_inr` `NUMERIC(10,2)`, `collection_date`, `admin_name`, `admin_email`, `note`, `timestamp` `TIMESTAMPTZ`, *(Migration 002)* `deleted_at`, `deleted_by`।
- **RLS (Hardened in Migration 007):** `order_payments_admin_manage` ড্রপ করে `order_payments_admin_select` রাখা হয়েছে — অর্থাৎ অ্যাডমিন সরাসরি `INSERT`/`UPDATE` করতে পারে না; শুধুমাত্র `delivery_complete_order` (`SECURITY DEFINER`) নতুন পেমেন্ট রেকর্ড তৈরি করে।

#### 21. `public.order_notifications`
- **উদ্দেশ্য ও ফিচার:** প্রতিটি অর্ডার স্ট্যাটাস পরিবর্তনে কাস্টমারের জন্য জেনারেটেড নোটিফিকেশন রেকর্ড।
- **Columns:** `id` `TEXT` **PK**, `order_id` `TEXT` **FK** → `public.orders(id) ON DELETE CASCADE`, `order_number`, `customer_id` **FK** → `public.customers(id) ON DELETE SET NULL`, `customer_email`, `event_key`, `status`, `title`, `message`, `delivery_status`, `triggered_by`, `admin_name`, `customer_note`, `sent_at` `TIMESTAMPTZ`।
- **Unique Constraint:** `(order_id, event_key)` (ডুপ্লিকেট নোটিফিকেশন প্রতিরোধ)।
- **RLS:** কাস্টমার নিজের অর্ডার নোটিফিকেশন রিড; অ্যাডমিন রিড/ইনসার্ট।

---

### E. Community, Audit & Delivery Security (4 Tables)

#### 22. `public.product_reviews`
- **উদ্দেশ্য ও ফিচার:** ভেরিফায়েড কাস্টমার রিভিউ ও রেটিং (Product Page, My Orders, Admin Reviews)।
- **Columns:** `id` `TEXT` **PK**, `product_id` **FK** → `public.products(id) ON DELETE CASCADE`, `product_name`, `order_id` **FK** → `public.orders(id) ON DELETE SET NULL`, `order_number`, `customer_id` **FK** → `public.customers(id) ON DELETE SET NULL`, `customer_email`, `customer_phone`, `author_name`, `rating` `INTEGER CHECK (1..5)`, `comment`, `photos` `TEXT[]`, `verified_purchase` `BOOLEAN`, `is_approved` `BOOLEAN`, `created_at`, `updated_at`।
- **Unique Index (Migration 005):** `idx_product_reviews_unique_customer_order_product` — একই কাস্টমার একই অর্ডারের একই প্রোডাক্টে একাধিক রিভিউ দিতে পারবে না।
- **RLS:** পাবলিক শুধু `is_approved = true` রিড; লগ-ইন কাস্টমার নিজের ভেরিফায়েড রিভিউ ইনসার্ট ও নিজের রিভিউ রিড; অ্যাডমিন ফুল ম্যানেজ।

#### 23. `public.newsletter_subscribers`
- **উদ্দেশ্য ও ফিচার:** স্টোরফ্রন্ট ফুটার নিউজলেটার সাবস্ক্রিপশন।
- **Columns:** `id` `TEXT` **PK**, `email` `TEXT NOT NULL UNIQUE`, `subscribed_at` `TIMESTAMPTZ`।
- **RLS:** পাবলিক `INSERT` অনুমোদিত; শুধুমাত্র অ্যাডমিন `SELECT`/`DELETE` করতে পারে।

#### 24. `public.admin_activity_logs`
- **উদ্দেশ্য ও ফিচার:** অ্যাডমিনের প্রতিটি গুরুত্বপূর্ণ অ্যাকশনের অডিট লগ (`/admin/security`)।
- **Columns:** `id` `TEXT` **PK**, `action`, `target`, `actor_email`, `timestamp` `TIMESTAMPTZ`।
- **RLS:** শুধুমাত্র অ্যাডমিন রিড/ইনসার্ট।

#### 25. `public.delivery_portal_config` *(Migration 006)*
- **উদ্দেশ্য ও ফিচার:** সিঙ্গেলটন (`id = 'primary'`) Delivery Portal সেটিংস ও bcrypt-হ্যাশড Delivery PIN স্টোরেজ।
- **Columns:** `id` `TEXT` **PK** (`'primary'`), `is_enabled` `BOOLEAN`, `pin_hash` `TEXT` (bcrypt cost 10 — কখনোই ক্লায়েন্টে পাঠানো হয় না), `upi_id` `TEXT`, `upi_payee_name` `TEXT`, `updated_by_email` `TEXT`, `updated_at` `TIMESTAMPTZ`।
- **RLS:** স্ট্রিক্টলি অ্যাডমিন-অনলি। ডেলিভারি পার্টনাররা শুধুমাত্র `SECURITY DEFINER` RPC-এর মাধ্যমে `pin_hash` যাচাই করতে পারে।

---

## 3. Entity Relationships (ER Overview)

```text
auth.users (1) ──── (0..1) admin_users
auth.users (1) ──── (0..1) customers
                              ├── (1..N) customer_addresses
                              ├── (1..N) customer_wishlists ──> products
                              ├── (0..1) customer_carts
                              ├── (1..N) orders
                              └── (1..N) product_reviews

categories (1) ──── (0..N) subcategories
categories (1) ──── (0..N) products <──── (0..N) subcategories (SET NULL)
hero_banners (1) ── (0..N) coupons (SET NULL)

orders (1) ──────── (1..N) order_items ──> products (SET NULL)
           ├─────── (1..N) order_status_history
           ├─────── (0..N) order_payments
           ├─────── (0..N) order_notifications
           └─────── (0..N) product_reviews (SET NULL)
```

---

## 4. Database Indexes (যাচাইকৃত)

মাইগ্রেশনগুলোতে Primary Key ও Unique ইনডেক্স ছাড়াও নিচের পারফরম্যান্স ও কনস্ট্রেইন্ট ইনডেক্সগুলো তৈরি করা আছে:
- `products`: `category_id`, `subcategory_id`, `is_active`/`is_archived`, `is_featured`/`is_best_seller`
- `orders`: `customer_id`, `customer_email`, `fulfillment_status`, `created_at DESC`, এবং *(Migration 002)* নন-ডিলিটেড পার্শিয়াল ইনডেক্স (`WHERE deleted_at IS NULL`)
- `order_items`, `order_status_history`, `order_payments`, `order_notifications`: `order_id` ফরেন-কি ইনডেক্সসমূহ
- `customers` ও `order_payments`: *(Migration 002)* `deleted_at` সফট-ডিলিট ইনডেক্স
- `mobile_animation_banners`: পার্শিয়াল ইউনিক ইনডেক্স (`WHERE status = 'PUBLISHED'`) — সিঙ্গেল অ্যাক্টিভ ব্যানার গ্যারান্টি
- `product_reviews`: `product_id`, `is_approved`, এবং *(Migration 005)* `idx_product_reviews_unique_customer_order_product` (`UNIQUE (customer_id, order_id, product_id) WHERE customer_id IS NOT NULL AND order_id IS NOT NULL`)

---

## 5. Database Triggers & Functions (PL/pgSQL)

### 5.1 Triggers

| Trigger Name | Table(s) | Function | কাজ |
|---|---|---|---|
| `set_*_updated_at` | ১৫টি টেবিল (`admin_users`, `customers`, `customer_addresses`, `customer_carts`, `categories`, `subcategories`, `products`, `gift_wrap_config`, `gift_wrap_styles`, `delivery_zones`, `hero_banners`, `coupons`, `store_settings`, `store_notifications`, `orders`, `product_reviews`, `mobile_animation_banners`, `delivery_portal_config`) | `public.set_updated_at()` | প্রতিটি `UPDATE`-এ স্বয়ংক্রিয়ভাবে `updated_at = now()` সেট করে। |
| `on_auth_user_created` | `auth.users` (`AFTER INSERT`) | `public.handle_new_auth_user()` | নতুন Auth ইউজার তৈরি হলে `public.customers`-এ রো তৈরি করে এবং ইমেইল `admin.giftkart@gmail.com` হলে `public.admin_users`-এ প্রমোট করে। |
| `trg_customers_lock_verified_email` *(M004)* | `public.customers` (`BEFORE UPDATE`) | `public.prevent_verified_email_change()` | নন-অ্যাডমিন কাস্টমার যাতে নিজের ভেরিফায়েড ইমেইল বদলাতে না পারে তা ডাটাবেস লেভেলে ব্লক করে। |
| `trg_enforce_delivery_portal_exclusivity` *(M007)* | `public.orders` (`BEFORE UPDATE`) | `public.enforce_delivery_portal_exclusivity()` | `current_setting('giftkart.delivery_portal_tx', true) = 'authorized'` না থাকলে কোনোভাবেই `fulfillment_status`-কে `Delivered`/`Completed` করা বা `payment_status`/`payment_details`/`payment_reference` পরিবর্তন করা আটকে দেয়। |

### 5.2 RPC Functions (`SECURITY DEFINER` ও Helper Functions)

| Function | Migration | Caller | কাজ |
|---|---|---|---|
| `is_giftkart_admin()` | 001 | RLS / Internal | বর্তমান `auth.uid()` সক্রিয় `admin_users` রো-এর মালিক কিনা যাচাই করে। |
| `require_giftkart_admin_email()` | 002 | Admin RPCs | সেশন JWT ইমেইল ও `admin_users` যাচাই করে অ্যাডমিন ইমেইল রিটার্ন করে। |
| `place_giftkart_order(p_payload jsonb)` | 001 | Authenticated Customer | অ্যাটমিকভাবে `giftkart_order_seq` থেকে অর্ডার নম্বর তৈরি করে, `orders`, `order_items`, `order_status_history`, `order_notifications` ইনসার্ট করে এবং `customer_carts` ক্লিয়ার করে। |
| `cancel_my_order(p_order_id text, p_reason text)` | 001 | Authenticated Customer | কেবল নিজস্ব `New Order` বা `Processing` অর্ডার ক্যান্সেল করে এবং হিস্ট্রি/নোটিফিকেশন যোগ করে। |
| `track_order_by_number(p_order_number text)` | 001 | Public (`anon`/`authenticated`) | লগইন ছাড়াই PII-মাস্কড অর্ডার ট্র্যাকিং ডিটেইলস ও স্ট্যাটাস হিস্ট্রি রিটার্ন করে। |
| `admin_soft_delete_customer / order / payment` | 002 | Admin | রেকর্ড হার্ড-ডিলিট না করে `deleted_at` ও `deleted_by` সেট করে ও অডিট লগ লেখে। |
| `admin_restore_customer / order / payment` | 002 | Admin | সফট-ডিলিট করা রেকর্ড রিসাইকেল বিন থেকে রিস্টোর করে। |
| `admin_permanent_delete_customer / order / payment` | 002 | Admin | কেবল আগেই সফট-ডিলিট হওয়া রেকর্ড স্থায়ীভাবে মুছে ফেলে। |
| `admin_list_recently_deleted()` | 002 | Admin | সফট-ডিলিট হওয়া Customer, Order ও Payment তালিকা একত্রে রিটার্ন করে। |
| `_sync_store_settings_active_animation()` | 003 | Internal | সক্রিয় `PUBLISHED` অ্যানিমেশন মেটাডেটা `store_settings`-এ সিঙ্ক করে। |
| `publish_mobile_animation_banner(p_banner_id)` | 003 | Admin | পূর্বের `PUBLISHED` ব্যানারকে `BACKUP`-এ পাঠিয়ে নতুন ব্যানার পাবলিশ করে। |
| `rollback_mobile_animation_banner(p_banner_id)` | 003 | Admin | ব্যাকআপ ব্যানার পুনরায় `PUBLISHED` অবস্থায় ফিরিয়ে আনে। |
| `disable_mobile_animation_banner(p_banner_id)` | 003 | Admin | অ্যানিমেশন ব্যানার নিষ্ক্রিয় করে। |
| `remove_mobile_animation_banner(p_banner_id)` | 003 | Admin | অ্যানিমেশন ব্যানার রেকর্ড ডিলিট করে। |
| `admin_get_delivery_portal_config()` | 006 | Admin | Delivery Portal সেটিংস রিটার্ন করে (`pin_hash` বাদে, `has_pin` বুলিয়ানসহ)। |
| `admin_save_delivery_portal_config(...)` | 006 | Admin | পোর্টাল অন/অফ, নতুন PIN (bcrypt hash করে সেভ), UPI ID ও Payee Name আপডেট করে। |
| `delivery_portal_status()` | 006 | Public (`anon`) | পোর্টাল চালু আছে কিনা ও PIN সেট আছে কিনা (পাবলিক সেফ মেটা) জানায়। |
| `delivery_verify_pin(p_pin text)` | 006 | Public (`anon`) | `pgcrypto` `crypt()` দিয়ে PIN যাচাই করে। |
| `delivery_lookup_order(p_pin text, p_order_number text)` | 006 | Public (`anon`) | PIN যাচাই করে নির্দিষ্ট অর্ডারের ডেলিভারি ডিটেইলস ও UPI কনফিগ রিটার্ন করে। |
| `delivery_complete_order(p_pin, p_order_number, p_payment_mode, p_upi_transaction_id, p_note)` | 006 + 007 | Public (`anon`) | PIN যাচাই, `FOR UPDATE` রো লক, `set_config('giftkart.delivery_portal_tx', 'authorized', true)`, অর্ডার `Delivered` + `PAID` আপডেট, এবং `order_payments`, `order_status_history`, `order_notifications` ইনসার্ট। |

---

## 6. Realtime Publication (`supabase_realtime`)

মাইগ্রেশন `001`, `002`, ও `003`-এ মোট **১৬টি টেবিল** `supabase_realtime` পাবলিকেশনে যোগ করা হয়েছে:
`categories`, `subcategories`, `products`, `hero_banners`, `coupons`, `gift_wrap_config`, `gift_wrap_styles`, `delivery_zones`, `store_settings`, `store_notifications`, `orders`, `order_notifications`, `product_reviews`, `customers`, `order_payments`, `mobile_animation_banners`।

> **Audit Discrepancy Found:** ক্লায়েন্ট ফাইল `src/services/supabase/supabaseRealtime.ts`-এ `storefront-orders` ও `admin` স্কোপের সাবস্ক্রিপশন লিস্টে `order_status_history`, `customer_addresses`, এবং `admin_activity_logs` টেবিলের নামও আছে, কিন্তু SQL মাইগ্রেশন `001`–`007`-এ এই ৩টি টেবিলকে `supabase_realtime` পাবলিকেশনে `ALTER PUBLICATION ... ADD TABLE` করা হয়নি। (লাইভ ড্যাশবোর্ডে ম্যানুয়ালি যোগ করা হয়ে থাকলে তা `Not Verified`।)

---

## 7. Supabase Storage Buckets & Folder Structure

| Bucket Name | Visibility | Max File Size | Allowed MIME Types | Folder Structure | Access Policies (RLS on `storage.objects`) |
|---|---|---|---|---|---|
| **`giftkart-media`** *(M001, M004, M005)* | Public Read | **5 MB** | `image/jpeg`, `image/png`, `image/webp`, `image/gif` | `products/`<br>`categories/`<br>`categories/migrated/` *(temp)*<br>`banners/`<br>`branding/`<br>`avatars/<user_id>/`<br>`reviews/<user_id>/` | - Public `SELECT` on bucket.<br>- Admin full `INSERT`/`UPDATE`/`DELETE`.<br>- Authenticated Customer `INSERT`/`UPDATE`/`DELETE` শুধুমাত্র নিজের `avatars/<auth.uid()>/%` ও `reviews/<auth.uid()>/%` ফোল্ডারে। |
| **`giftkart-hero-animations`** *(M003)* | Public Read (Restricted) | **50 MB** (UI-তে configurable 1–50 MB, default 10 MB) | `video/mp4`, `video/webm`, `image/gif`, `image/png`, `image/webp`, `image/jpeg` | `animations/`<br>`posters/` | - Admin full CRUD.<br>- Public `SELECT` কেবলমাত্র সেই অবজেক্টগুলোর জন্য যেগুলো `mobile_animation_banners`-এ `status = 'PUBLISHED'` হিসেবে রেফারেন্স করা আছে। |

---

*সংশ্লিষ্ট ডকুমেন্ট: [API & Backend Documentation](./API_BACKEND_DOCUMENTATION.md) · [Security Documentation](./SECURITY_DOCUMENTATION.md) · [Developer Onboarding](./DEVELOPER_ONBOARDING.md)*
