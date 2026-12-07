# GiftKart — Complete Feature Documentation

এই ডকুমেন্টে **Customer Website**, **Admin Panel**, এবং **Delivery Portal**-এর প্রতিটি বাস্তব ফিচার, তাদের কাজের ধরন এবং সংশ্লিষ্ট Source Code File উল্লেখ করা হয়েছে।

---

## PART A — Customer Website (Storefront)

### 1. Homepage ও Hero Banner
- **কাজ:**
  - Desktop-এ অ্যানাউন্সমেন্ট বার, ডেলিভারি লোকেশন বার, হিরো স্লাইডার (`hero_banners`), Shop by Category গ্রিড, Today's Deals, Trending Gifts এবং ক্যাটাগরি-ভিত্তিক প্রোডাক্ট শোকেস দেখায়।
  - Mobile-এ আলাদা App-style হোমপেজ (`MobileHomePage`) চলে, যেখানে ডায়নামিক **Mobile Animated Hero** (`mobile_animation_banners` — MP4/WebM/GIF/Image + Poster + Fallback) সাপোর্ট আছে।
- **Source Files:**
  - `src/pages/storefront/HomePage.tsx`
  - `src/components/storefront/HomeSections.tsx`
  - `src/components/storefront/HomeProductShowcase.tsx`
  - `src/components/storefront/MobileHomePage.tsx`
  - `src/components/storefront/MobileAnimatedHero.tsx`
  - `src/components/storefront/AnnouncementBar.tsx`

### 2. Product Listing ও Categories
- **কাজ:**
  - সমস্ত প্রোডাক্ট লিস্টিং (`/shop`), ক্যাটাগরি-ভিত্তিক লিস্টিং (`/category/:slug`), এবং মোবাইলের জন্য ডেডিকেটেড ক্যাটাগরি ব্রাউজার (`/categories` + ভার্টিকাল সাইডবার)।
  - ক্যাটাগরি ও সাবক্যাটাগরি ফিল্টারিং, অকেশন ট্যাগ (`occasion_tags`), স্টক স্ট্যাটাস (`IN_STOCK`, `OUT_OF_STOCK`, `PREORDER`), ডিসকাউন্ট পার্সেন্টেজ ও রিয়েল অ্যাভারেজ রেটিং দেখায়।
- **Source Files:**
  - `src/pages/storefront/CatalogPages.tsx`
  - `src/components/storefront/MobileCategoriesPage.tsx`
  - `src/components/storefront/CategoryVerticalSidebar.tsx`
  - `src/components/storefront/CategoryArtworkIcon.tsx`
  - `src/components/storefront/ProductCard.tsx`
  - `src/utils/productCatalog.ts`

### 3. Product Details ও Image Gallery
- **কাজ:**
  - মাল্টি-ইমেজ গ্যালারি, প্রোডাক্ট ভ্যারিয়েন্ট সিলেকশন (`variants` JSONB — যেমন Size/Color/Style), পার্সোনালাইজেশন মেসেজ ইনপুট (`supportsPersonalization`, `personalizationPrompt`), কাস্টম ফটো ফাইলনেম সাপোর্ট (`supportsPhotoUpload`), পিনকোড-ভিত্তিক ডেলিভারি এস্টিমেট, শেয়ার মোডাল (Web Share API / Copy Link), Add to Cart ও Buy Now।
  - ডেস্কটপ ও মোবাইলের জন্য আলাদা অপ্টিমাইজড ভিউ।
- **Source Files:**
  - `src/pages/storefront/ProductDetailPage.tsx`
  - `src/components/storefront/MobileProductDetailPage.tsx`
  - `src/components/storefront/ProductShareModal.tsx`
  - `src/components/ui/ProductImage.tsx`
  - `src/components/ui/ProductPrice.tsx`
  - `src/utils/deliveryEstimate.ts`

### 4. Search ও Filtering
- **কাজ:**
  - গ্লোবাল সার্চ ওভারলে (`SearchOverlay` — lazy-loaded) এবং `/shop` পেজে ক্যাটাগরি, সাবক্যাটাগরি, অকেশন, প্রাইস রেঞ্জ ও সর্টিং (Featured, Price Low-High, Price High-Low, Newest) ফিল্টার।
- **Source Files:**
  - `src/components/storefront/SearchOverlay.tsx`
  - `src/pages/storefront/CatalogPages.tsx`
  - `src/utils/productCatalog.ts`

### 5. Cart ও Checkout
- **কাজ:**
  - স্লাইড-ওভার `CartDrawer` (ডেস্কটপ), `/cart` পেজ (`CartPage` / `MobileCartPage`), এবং মাল্টি-স্টেপ `/checkout` (`CheckoutPage` / `MobileCheckoutPage`)।
  - লগ-ইন করা কাস্টমারের কার্ট Supabase `customer_carts`-এ সিঙ্ক হয়; গেস্ট কার্ট `localStorage`-এ থাকে এবং লগইনে মার্জ হয়।
  - চেকআউটে সেভড অ্যাড্রেস সিলেকশন বা নতুন অ্যাড্রেস এন্ট্রি, GPS/পিনকোড অটোফিল (`/api/location/*`), কুপন কোড ভ্যালিডেশন (`coupons`), ডেলিভারি জোন চার্জ ক্যালকুলেশন, এবং **Cash on Delivery (COD)** অর্ডার প্লেসমেন্ট (`place_giftkart_order` RPC)।
  - অর্ডার প্লেস হলে `/order-confirmation/:orderId` পেজে Lottie অ্যানিমেশন ও অর্ডার সাকসেস সাউন্ড দেখায়।
  - **গুরুত্বপূর্ণ নোট (Gift Wrap):** ডাটাবেসে `gift_wrap_config` ও `gift_wrap_styles` টেবিল থাকলেও বর্তমান `CartContext.tsx` গিফট র‍্যাপ ফিচারকে ফোর্স-ডিসেবল (`enabled: false`, `giftWrapChargeInr = 0`) করে রেখেছে।
- **Source Files:**
  - `src/context/CartContext.tsx`
  - `src/components/storefront/CartDrawer.tsx`
  - `src/components/storefront/EmptyCartView.tsx`
  - `src/components/storefront/PriceDetailsReceipt.tsx`
  - `src/pages/storefront/CartAndCheckoutPages.tsx`
  - `src/components/storefront/MobileCartPage.tsx`
  - `src/components/storefront/MobileCheckoutPage.tsx`
  - `src/components/storefront/MobileOrderSuccessLottie.tsx`
  - `src/components/storefront/DeliveryLocationEditorPanel.tsx`
  - `src/components/storefront/PincodeSuggestionsBox.tsx`
  - `src/hooks/useDeliveryLocation.ts`
  - `src/hooks/usePincodeSuggestions.ts`

### 6. Customer Registration / Login ও Google Authentication
- **কাজ:**
  - Email + Password রেজিস্ট্রেশন ও লগইন, Forgot Password / Reset Password ফ্লো (`/reset-password`), এবং **Google OAuth** (`supabase.auth.signInWithOAuth({ provider: 'google' })`)।
  - অ্যাডমিন ইমেইল (`admin.giftkart@gmail.com`) দিয়ে কাস্টমার সাইন-ইন আটকানো হয় (সেপারেশন রুল)।
  - নতুন ইউজার সাইন-আপ করলে ডাটাবেস ট্রিগার `handle_new_auth_user()` স্বয়ংক্রিয়ভাবে `public.customers`-এ প্রোফাইল তৈরি করে।
- **Source Files:**
  - `src/context/AuthContext.tsx`
  - `src/services/supabase/supabaseAuthServices.ts`
  - `src/pages/storefront/AccountAndOrderPages.tsx`
  - `src/components/storefront/MobileAccountAuthPages.tsx`
  - `src/components/ui/AuthActionButtons.tsx`

### 7. Customer Profile ও Address Management
- **কাজ:**
  - নাম, ফোন, ডিফল্ট শহর ও অ্যাভাটার ইমেজ আপলোড (`giftkart-media/avatars/<uid>/`)। ভেরিফাইড ইমেইল পরিবর্তন ডাটাবেস ট্রিগার (`trg_customers_lock_verified_email`) দ্বারা লক করা।
  - একাধিক ডেলিভারি অ্যাড্রেস যোগ, এডিট, ডিফল্ট সেট ও ডিলিট (`customer_addresses`)।
  - নোটিফিকেশন প্রেফারেন্স (`whatsapp_updates_on`, `order_updates_on`, `offers_on`)।
- **Source Files:**
  - `src/pages/storefront/AccountAndOrderPages.tsx`
  - `src/components/storefront/MobileEditProfilePage.tsx`
  - `src/components/storefront/MobileSavedAddressesPage.tsx`
  - `src/services/supabase/supabaseAuthServices.ts`

### 8. My Orders ও Order Details
- **কাজ:**
  - কাস্টমারের সমস্ত অর্ডারের তালিকা (`/my-orders`), স্ট্যাটাস ফিল্টার, অর্ডার ডিটেইলস, আইটেম স্ন্যাপশট, স্ট্যাটাস হিস্ট্রি টাইমলাইন, অর্ডার ক্যান্সেল (`cancel_my_order` RPC — শুধুমাত্র `New Order` / `Processing` অবস্থায়), এবং শিপমেন্টের আগে ঠিকানা পরিবর্তনের অনুরোধ (Address Change Request)।
- **Source Files:**
  - `src/pages/storefront/AccountAndOrderPages.tsx`
  - `src/components/storefront/MobileOrdersPage.tsx`
  - `src/components/storefront/MobileOrderDetailsView.tsx`
  - `src/components/storefront/EmptyOrdersView.tsx`
  - `src/services/supabase/supabaseOrderService.ts`

### 9. Order Tracking
- **কাজ:**
  - লগইন ছাড়াই Order Number (`GK-YYYY-XXXX`) দিয়ে পাবলিক অর্ডার ট্র্যাকিং (`/track-order`), `track_order_by_number` RPC ব্যবহার করে (PII মাস্ক করা থাকে — পুরো ঠিকানা/ফোন দেখায় না)।
  - অ্যানিমেটেড ডেলিভারি ভ্যান প্রগ্রেস ট্র্যাকার (`DeliveryVanTracker` + `OrderTrackingVehicleLottie`) ও স্টেপ-বাই-স্টেপ স্ট্যাটাস হিস্ট্রি।
- **Source Files:**
  - `src/pages/storefront/CustomerExtraPages.tsx` (`OrderTrackingPage`)
  - `src/components/order/DeliveryVanTracker.tsx`
  - `src/components/storefront/OrderTrackingVehicleLottie.tsx`
  - `src/utils/orderLifecycle.ts`

### 10. Wishlist
- **কাজ:**
  - প্রোডাক্ট উইশলিস্টে যোগ/বাদ দেওয়া এবং `/wishlist` পেজে তালিকা দেখা। লগ-ইন কাস্টমারের উইশলিস্ট `customer_wishlists` টেবিলে সিঙ্ক হয়।
- **Source Files:**
  - `src/pages/storefront/CustomerExtraPages.tsx` (`WishlistPage`)
  - `src/components/storefront/EmptyWishlistView.tsx`
  - `src/services/supabase/supabaseCommunityService.ts`

### 11. Reviews ও Ratings
- **কাজ:**
  - ডেলিভার্ড অর্ডারের প্রোডাক্টের জন্য Verified Purchase রিভিউ (১–৫ স্টার, কমেন্ট, এবং ছবি আপলোড — `giftkart-media/reviews/<uid>/`)।
  - ডুপ্লিকেট রিভিউ প্রতিরোধ করা হয় `Migration 005`-এর ইউনিক ইনডেক্স (`idx_product_reviews_unique_customer_order_product`) দিয়ে।
- **Source Files:**
  - `src/components/storefront/ProductReviewsSection.tsx`
  - `src/components/storefront/ProductReviewModal.tsx`
  - `src/components/storefront/MobileOrderDetailsReviewSection.tsx`
  - `src/services/supabase/supabaseCommunityService.ts`

### 12. Help / Support ও Policy Pages
- **কাজ:**
  - About Us (`/about`), Contact Us (`/contact`), FAQ (`/faq`), Help Center (`/help`), Privacy Policy (`/privacy-policy`), Terms & Conditions (`/terms-and-conditions`), Refund & Cancellation Policy (`/refund-policy`)।
  - WhatsApp, Phone ও Email সরাসরি যোগাযোগ বাটন।
- **Source Files:**
  - `src/pages/storefront/InfoAndPolicyPages.tsx`
  - `src/components/storefront/MobileHelpSupportPage.tsx`

### 13. Receipt ও Invoice
- **কাজ:**
  - অর্ডার `Delivered` হলে কাস্টমারের জন্য অফিসিয়াল A4 Portrait PDF ডাউনলোড (`jspdf`) এবং হিডেন-iframe প্রিন্ট আনলক হয়।
  - এতে GiftKart লোগো, কাস্টমার ও ঠিকানা, আইটেম থাম্বনেইল, ভেক্টর `₹` সিম্বল, পেমেন্ট মেথড, এবং `qrcode` দিয়ে তৈরি স্ক্যানেবল Google Review QR কোড থাকে।
- **Source Files:**
  - `src/utils/orderReceiptPdf.ts`
  - `src/components/order/OrderReceiptModal.tsx`

### 14. Language System (i18n)
- **কাজ:**
  - ৩টি ভাষা সাপোর্ট করে: English (`en`), বাংলা (`bn`), हिन्दी (`hi`)।
  - ইংরেজি ডিফল্ট বান্ডেলে থাকে; `bn` এবং `hi` ডিকশনারি `dynamic import()` এর মাধ্যমে অন-ডিমান্ড লোড হয় (`LanguageContext.tsx`)। বাংলা প্রোডাক্ট/ক্যাটাগরি টেক্সটের জন্য `bengaliAutoTranslate.ts` ফলব্যাক আছে।
- **Source Files:**
  - `src/context/LanguageContext.tsx`
  - `src/components/storefront/LanguageSelector.tsx`
  - `src/i18n/translations.ts`, `translations.en.ts`, `translations.bn.ts`, `translations.hi.ts`, `bengaliAutoTranslate.ts`

### 15. Mobile ও Desktop UI + Live Notifications
- **কাজ:**
  - `useIsDesktop()` মিডিয়া-কোয়েরি হুক (`src/hooks/useMediaQuery.ts`) ব্যবহার করে কেবল সক্রিয় ভিউপোর্টের হেডার/নেভিগেশন মাউন্ট হয় (`DesktopHeader` বনাম `MobileHeader` + `MobileBottomNav`)।
  - কাস্টমার অর্ডার স্ট্যাটাস আপডেট হলে `LiveNotificationHost` ও `NotificationBell`-এ রিয়েলটাইম নোটিফিকেশন ও সাউন্ড প্লে হয়।
- **Source Files:**
  - `src/layouts/StorefrontLayout.tsx`
  - `src/components/storefront/DesktopHeader.tsx`
  - `src/components/storefront/MobileHeader.tsx`
  - `src/components/storefront/MobileBottomNav.tsx`
  - `src/components/storefront/StorefrontFooter.tsx`
  - `src/components/storefront/LiveNotificationHost.tsx`
  - `src/components/storefront/NotificationBell.tsx`

---

## PART B — Admin Panel (`/admin/*`)

### 1. Admin Authentication ও Security
- **কাজ:**
  - ডেডিকেটেড অ্যাডমিন লগইন পেজ (`/admin/login`)। শুধুমাত্র `admin.giftkart@gmail.com` (`public.admin_users` সক্রিয় রেকর্ড) অ্যাক্সেস পায়।
  - `AdminRouteGuard` প্রতিটি প্রোটেক্টেড রুটে সেশন ও অ্যাডমিন রোল যাচাই করে। `/admin/security`-এ সিকিউরিটি কনফিগারেশন, পাসওয়ার্ড পরিবর্তন ও অ্যাক্টিভিটি লগ দেখা যায়।
- **Source Files:**
  - `src/pages/admin/AdminLoginPage.tsx`
  - `src/components/admin/AdminRouteGuard.tsx`
  - `src/pages/admin/AdminSecurityPage.tsx`
  - `src/layouts/AdminLayout.tsx`

### 2. Dashboard ও Analytics
- **কাজ:**
  - মোট অর্ডার, পেন্ডিং অর্ডার, ডেলিভার্ড অর্ডার, মোট রেভিনিউ, কাস্টমার সংখ্যা, রিভিউ স্ট্যাটাস, রিসেন্ট অর্ডার লিস্ট, এবং কুইক-অ্যাকশন শর্টকাট।
- **Source Files:**
  - `src/pages/admin/AdminDashboardAndMorePages.tsx` (`AdminDashboardPage`)

### 3. Product Management
- **কাজ:**
  - প্রোডাক্ট তৈরি, এডিট, আর্কাইভ/ডিলিট, মাল্টি-ইমেজ আপলোড (`giftkart-media/products/`), SKU, প্রাইস/কম্পেয়ার-অ্যাট প্রাইস, স্টক কাউন্ট, অ্যাভেইলেবিলিটি, ভ্যারিয়েন্ট, পার্সোনালাইজেশন ফ্ল্যাগ, Best Seller / Featured টগল, এবং বাংলা/হিন্দি ট্রান্সলেশন।
- **Source Files:**
  - `src/pages/admin/AdminProductsPage.tsx`
  - `src/services/supabase/supabaseCatalogService.ts`

### 4. Category ও Subcategory Management
- **কাজ:**
  - ক্যাটাগরি ও সাবক্যাটাগরি CRUD, সর্ট অর্ডার, অ্যাক্টিভ টগল, ইমেজ আপলোড (`giftkart-media/categories/`)।
  - **নোট:** বর্তমানে `AdminCategoriesPage.tsx`-এর লাইন ৩০০-এ অস্থায়ী `TempStep5CategoryMigrationTest` কম্পোনেন্ট মাউন্ট করা আছে (`cat-all-gifts` Base64→Storage টেস্ট ইউটিলিটি)।
- **Source Files:**
  - `src/pages/admin/AdminCategoriesPage.tsx`
  - `src/components/admin/TempStep5CategoryMigrationTest.tsx` *(Temporary Utility)*

### 5. Customer Management
- **কাজ:**
  - রেজিস্টার্ড কাস্টমার লিস্ট, সার্চ, অর্ডার হিস্ট্রি, কাস্টমার `ACTIVE` / `BLOCKED` স্ট্যাটাস টগল, এবং সফট ডিলিট (`admin_soft_delete_customer` RPC)।
- **Source Files:**
  - `src/pages/admin/AdminCustomersPage.tsx`

### 6. Order Management & Delivery Monitoring
- **কাজ:**
  - সার্ভার-সাইড পেজিনেটেড ও ফিল্টারযোগ্য অর্ডার টেবিল (`listOrdersPaginated`), স্ট্যাটাস আপডেট (`Processing`, `Packed`, `Shipped`, `In Transit`, `Out for Delivery`, `Cancelled`, `Delivery Failed`, `Returned`), কুরিয়ার/ট্র্যাকিং তথ্য যোগ, অর্ডার বারকোড প্রিন্ট (`OrderBarcode`), কাস্টমার অ্যাড্রেস-চেঞ্জ রিকোয়েস্ট অ্যাপ্রুভ/রিজেক্ট, যেকোনো স্ট্যাটাসের অর্ডারের ইনভয়েস PDF প্রিভিউ/ডাউনলোড/প্রিন্ট, এবং সফট ডিলিট।
  - **Delivery Monitoring & Restriction:** অ্যাডমিন প্যানেলে `Delivered` স্ট্যাটাস সেট করা **সম্পূর্ণ নিষিদ্ধ (Disabled + DB Trigger locked)**। ডেলিভারি পার্টনার `/Delivery` থেকে কনফার্ম করলে অ্যাডমিন প্যানেলে রিয়েলটাইমে ডেলিভারি ও পেমেন্ট স্ট্যাটাস আপডেট হয়।
- **Source Files:**
  - `src/pages/admin/AdminOrdersPage.tsx`
  - `src/components/order/OrderBarcode.tsx`
  - `src/components/order/OrderReceiptModal.tsx`
  - `src/services/supabase/supabaseOrderService.ts`

### 7. Payment Management (Read-Only Monitoring)
- **কাজ:**
  - `order_payments` ও অর্ডারের পেমেন্ট লগ দেখা, মোট কালেক্টেড অ্যামাউন্ট ও আনপেইড অ্যামাউন্ট মনিটরিং, Cash বনাম UPI (UTR সহ) পেমেন্ট রেকর্ড দেখা, এবং পেমেন্ট রেকর্ড সফট-ডিলিট (`admin_soft_delete_payment`)।
  - **Security Lock:** পেমেন্ট কালেকশন ও পেমেন্ট কনফার্মেশন বাটন অ্যাডমিন প্যানেলে **Read-Only / Disabled** (`Delivery Portal Only`)।
- **Source Files:**
  - `src/pages/admin/AdminPaymentsPage.tsx`

### 8. Banner, Mobile Animation Banner ও Offer Management
- **কাজ:**
  - ডেস্কটপ হিরো ব্যানার CRUD (`hero_banners`), মোবাইল অ্যানিমেশন ব্যানার ম্যানেজার (`mobile_animation_banners` — ড্রাফট, পাবলিশ, ব্যাকআপ রোলব্যাক, ডিসেবল, রিমুভ, `giftkart-hero-animations` বাকেটে আপলোড), এবং কুপন/অফার ম্যানেজমেন্ট (`coupons` — Percentage/Flat, Min Order, Max Discount, Validity Window, Banner Link)।
- **Source Files:**
  - `src/pages/admin/AdminBannerPage.tsx`
  - `src/components/admin/AdminAnimationBannerManager.tsx`
  - `src/pages/admin/AdminOffersPage.tsx`
  - `src/components/admin/AdminMarketingHubTabs.tsx`
  - `src/services/supabase/supabaseAnimationService.ts`

### 9. Reviews Management
- **কাজ:**
  - কাস্টমার রিভিউ মডারেশন (Approve / Unapprove / Delete), রেটিং ও ফটো প্রিভিউ।
- **Source Files:**
  - `src/pages/admin/AdminReviewsPage.tsx`

### 10. Website Settings ও Delivery Portal Config
- **কাজ:**
  - স্টোর নাম, সাপোর্ট ইমেইল/ফোন, অ্যানাউন্সমেন্ট বার, নিউজলেটার কনফিগ, সোশ্যাল মিডিয়া লিংক, SEO মেটাডেটা, পলিসি পেজ কন্টেন্ট, ফুটার কন্টেন্ট, ডেলিভারি জোন (`delivery_zones`), এবং **Delivery Portal & UPI QR Settings** (`delivery_portal_config` — Portal Enable/Disable, 4–12 digit Delivery PIN সেট/রোটেশন, Merchant UPI ID ও Payee Name)।
- **Source Files:**
  - `src/pages/admin/AdminSettingsPage.tsx`
  - `src/services/supabase/supabaseSettingsAndPromoService.ts`
  - `src/services/deliveryPortalService.ts`

### 11. Notification Management ও Recently Deleted (Recycle Bin)
- **কাজ:**
  - স্টোরওয়াইড নোটিফিকেশন ব্রডকাস্ট (`store_notifications`), অর্ডার নোটিফিকেশন লগ (`order_notifications`), এবং সফট-ডিলিট করা Customer/Order/Payment রিস্টোর বা পার্মানেন্ট ডিলিট (`/admin/recently-deleted`)।
- **Source Files:**
  - `src/pages/admin/AdminNotificationsPage.tsx`
  - `src/pages/admin/AdminRecentlyDeletedPage.tsx`
  - `src/services/supabase/supabaseDeleteService.ts`
  - `src/components/admin/AdminSystemHubTabs.tsx`

---

## PART C — Delivery Portal (`/delivery` / `/Delivery`)

### 1. Delivery PIN Authentication
- **কাজ:**
  - পোর্টাল স্ট্যাটাস চেক (`delivery_portal_status` RPC) করে অ্যাডমিন পোর্টাল চালু রেখেছে কিনা দেখে।
  - ডেলিভারি পার্টনার ৪–১২ ডিজিটের PIN দিলে `delivery_verify_pin` RPC (`pgcrypto` bcrypt) দিয়ে যাচাই হয়। সেশন কেবল React মেমোরিতে থাকে (লক/রিলোডে পুনরায় PIN দিতে হয়)।
- **Source Files:**
  - `src/pages/delivery/DeliveryPortalPage.tsx`
  - `src/services/deliveryPortalService.ts`
  - `supabase/migrations/006_delivery_portal_rpc.sql`

### 2. Order ID Search ও Camera Barcode/QR Scanner
- **কাজ:**
  - ম্যানুয়াল Order ID ইনপুট (`GK-YYYY-XXXX`) অথবা ক্যামেরা-ভিত্তিক **Barcode & QR Scanner** (`html5-qrcode`) দিয়ে অর্ডার খোঁজা (`delivery_lookup_order` RPC)।
  - স্ক্যানারে রয়েছে: অটোফোকাস, হার্ডওয়্যার জুম প্রিসেট, ফ্ল্যাশলাইট (Torch) টগল, ভ্যালিড/ইনভ্যালিড POS বিপ সাউন্ড (`deliveryScannerSound.ts`), এবং ভাইব্রেশন ফিডব্যাক।
  - `extractOrderReferenceFromScan` (`src/utils/orderBarcode.ts`) শুধুমাত্র বৈধ `GK-*` অর্ডার রেফারেন্স বা `/order/GK-*` URL গ্রহণ করে এবং অপ্রাসঙ্গিক বারকোড প্রত্যাখ্যান করে।
- **Source Files:**
  - `src/components/delivery/DeliveryBarcodeScannerModal.tsx`
  - `src/utils/orderBarcode.ts`
  - `src/utils/deliveryScannerSound.ts`

### 3. Order Details, Delivery Confirmation ও Payment Collection
- **কাজ:**
  - ডেলিভারির জন্য প্রয়োজনীয় সীমিত তথ্য দেখায়: Order Number, Customer Name, Phone (`tel:` কল লিংক), Delivery Address, Items, Grand Total, Current Fulfillment & Payment Status।
  - ডেলিভারি কনফার্ম করার সময় পার্টনার দুটি পেমেন্ট মোডের একটি বেছে নেয়:
    1. **Cash Collected (`CASH`):** নগদ টাকা গ্রহণ নিশ্চিত করে।
    2. **UPI Payment (`UPI`):** কনফিগারকৃত Merchant UPI ID + অর্ডারের exact `grandTotalInr` দিয়ে ডায়নামিক NPCI `upi://pay?...` QR কোড দেখায় এবং কাস্টমারের পেমেন্টের পর ৬–৩৬ ক্যারেক্টারের **UPI Transaction ID / UTR** লিখে সাবমিট করে।
  - `delivery_complete_order` RPC অ্যাটমিকভাবে (`FOR UPDATE` row lock) অর্ডারকে `Delivered` এবং `PAID` হিসেবে চিহ্নিত করে এবং অডিট রেকর্ড (`order_payments`, `order_status_history`, `order_notifications`) তৈরি করে।
  - পোর্টালে নিজস্ব **English / বাংলা** টগল (`src/utils/deliveryI18n.ts`) রয়েছে।
- **Source Files:**
  - `src/pages/delivery/DeliveryPortalPage.tsx`
  - `src/utils/deliveryI18n.ts`
  - `src/services/deliveryPortalService.ts`
  - `supabase/migrations/006_delivery_portal_rpc.sql`
  - `supabase/migrations/007_enforce_delivery_portal_exclusivity.sql`

### 4. Realtime Synchronization ও Security Restrictions
- **কাজ:**
  - Delivery Portal নিজে কোনো হেভি গ্লোবাল Realtime চ্যানেল সাবস্ক্রাইব করে না (মোবাইল ডেটা ও ব্যাটারি সাশ্রয়ের জন্য)। তবে `delivery_complete_order` RPC যখন `orders`, `order_payments` ও `order_notifications` আপডেট করে, তখন Supabase Realtime স্বয়ংক্রিয়ভাবে Customer Storefront এবং Admin Panel-এ তাৎক্ষণিক লাইভ আপডেট পাঠিয়ে দেয়।
  - **Security Restrictions:** ডেলিভারি পার্টনার অন্য কোনো অর্ডারের তালিকা ব্রাউজ করতে পারে না (শুধু নির্দিষ্ট Order Number লুকআপ), কাস্টমারের পাসওয়ার্ড/ইমেইল হিস্ট্রি বা অ্যাডমিন ডেটা দেখতে পারে না, এবং আগে থেকেই `Delivered` বা `Cancelled` অর্ডার পুনরায় কনফার্ম করতে পারে না।

---

*সংশ্লিষ্ট ডকুমেন্ট: [Routes Documentation](./ROUTES_DOCUMENTATION.md) · [Database Documentation](./DATABASE_DOCUMENTATION.md) · [Security Documentation](./SECURITY_DOCUMENTATION.md)*
