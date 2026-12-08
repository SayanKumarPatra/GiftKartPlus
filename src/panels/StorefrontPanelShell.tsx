import { Suspense, useEffect, useRef } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '../styles/storefront.css';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import { CartProvider } from '../context/CartContext';
import { StorefrontLayout } from '../layouts/StorefrontLayout';
import { HomePage } from '../pages/storefront/HomePage';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import {
  setSupabaseRealtimeScope,
  type RealtimeScope,
} from '../services/supabase/supabaseRealtime';
import { isSupabaseConfigured } from '../lib/supabase';
import { startLiveStoreSync } from '../storage/serverSync';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const LiveNotificationHost = lazyWithRetry(() =>
  import('../components/storefront/LiveNotificationHost').then((m) => ({
    default: m.LiveNotificationHost,
  }))
);

// Route-level code splitting for all secondary Customer Storefront pages
const ShopPage = lazyWithRetry(() =>
  import('../pages/storefront/CatalogPages').then((m) => ({ default: m.ShopPage }))
);
const AllCategoriesPage = lazyWithRetry(() =>
  import('../pages/storefront/CatalogPages').then((m) => ({
    default: m.AllCategoriesPage,
  }))
);
const CategoryDetailPage = lazyWithRetry(() =>
  import('../pages/storefront/CatalogPages').then((m) => ({
    default: m.CategoryDetailPage,
  }))
);
const WishlistPage = lazyWithRetry(() =>
  import('../pages/storefront/CatalogPages').then((m) => ({ default: m.WishlistPage }))
);
const ProductDetailPage = lazyWithRetry(() =>
  import('../pages/storefront/ProductDetailPage').then((m) => ({
    default: m.ProductDetailPage,
  }))
);
const CartPage = lazyWithRetry(() =>
  import('../pages/storefront/CartAndCheckoutPages').then((m) => ({
    default: m.CartPage,
  }))
);
const CheckoutPage = lazyWithRetry(() =>
  import('../pages/storefront/CartAndCheckoutPages').then((m) => ({
    default: m.CheckoutPage,
  }))
);
const OrderConfirmationPage = lazyWithRetry(() =>
  import('../pages/storefront/CartAndCheckoutPages').then((m) => ({
    default: m.OrderConfirmationPage,
  }))
);
const CustomerAccountPage = lazyWithRetry(() =>
  import('../pages/storefront/AccountAndOrderPages').then((m) => ({
    default: m.CustomerAccountPage,
  }))
);
const MobileEditProfilePage = lazyWithRetry(() =>
  import('../components/storefront/MobileEditProfilePage').then((m) => ({
    default: m.MobileEditProfilePage,
  }))
);
const MyOrdersPage = lazyWithRetry(() =>
  import('../pages/storefront/AccountAndOrderPages').then((m) => ({
    default: m.MyOrdersPage,
  }))
);
const CustomizationGuidePage = lazyWithRetry(() =>
  import('../pages/storefront/CustomerExtraPages').then((m) => ({
    default: m.CustomizationGuidePage,
  }))
);
const OrderDetailsPage = lazyWithRetry(() =>
  import('../pages/storefront/CustomerExtraPages').then((m) => ({
    default: m.OrderDetailsPage,
  }))
);
const SavedAddressesPage = lazyWithRetry(() =>
  import('../pages/storefront/CustomerExtraPages').then((m) => ({
    default: m.SavedAddressesPage,
  }))
);
const AboutUsPage = lazyWithRetry(() =>
  import('../pages/storefront/InfoAndPolicyPages').then((m) => ({
    default: m.AboutUsPage,
  }))
);
const ContactUsPage = lazyWithRetry(() =>
  import('../pages/storefront/InfoAndPolicyPages').then((m) => ({
    default: m.ContactUsPage,
  }))
);
const FaqPage = lazyWithRetry(() =>
  import('../pages/storefront/InfoAndPolicyPages').then((m) => ({
    default: m.FaqPage,
  }))
);
const PolicyPage = lazyWithRetry(() =>
  import('../pages/storefront/InfoAndPolicyPages').then((m) => ({
    default: m.PolicyPage,
  }))
);

function StorefrontRouteFallback() {
  return (
    <div
      aria-label="Loading page"
      className="flex min-h-[45vh] w-full items-center justify-center px-4 py-12"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
    </div>
  );
}

function NotFoundView() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <EmptyState
        title={t('pageNotFound')}
        description={t('pageNotFoundDesc')}
        action={
          <Link to="/">
            <Button size="sm" variant="accent">
              {t('goHome')}
            </Button>
          </Link>
        }
      />
    </div>
  );
}

function resolveStorefrontRealtimeScope(pathname: string): RealtimeScope {
  const path = pathname.toLowerCase();

  // Static informational & policy pages need 0 Realtime subscriptions
  if (
    path === '/about' ||
    path === '/contact' ||
    path === '/faq' ||
    path === '/customization-guide' ||
    path === '/terms' ||
    path.endsWith('-policy')
  ) {
    return 'none';
  }

  // Customer order tracking, orders list, checkout, account, and addresses
  if (
    path.startsWith('/my-orders') ||
    path.startsWith('/order/') ||
    path.startsWith('/order-confirmation/') ||
    path.startsWith('/checkout') ||
    path.startsWith('/account') ||
    path.startsWith('/addresses')
  ) {
    return 'storefront-orders';
  }

  return 'storefront-public';
}

function StorefrontRealtimeController() {
  const { pathname } = useLocation();
  const { customerAccount } = useAuth();
  const customerId = customerAccount?.id ?? null;
  const prevCustomerIdRef = useRef<string | null>(customerId);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const identityChanged = prevCustomerIdRef.current !== customerId;
    prevCustomerIdRef.current = customerId;
    setSupabaseRealtimeScope(resolveStorefrontRealtimeScope(pathname), {
      forceResubscribe: identityChanged,
    });
  }, [pathname, customerId]);

  useEffect(() => {
    return () => {
      if (isSupabaseConfigured()) {
        setSupabaseRealtimeScope('none');
      }
    };
  }, []);

  return null;
}

/**
 * Isolated Customer Storefront panel shell.
 * Mounts customer-only providers (Toast, Auth, Language, Cart, LiveNotificationHost)
 * and Storefront routes without leaking into Admin Panel or Delivery Portal.
 */
export function StorefrontPanelShell() {
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      startLiveStoreSync();
    }
  }, []);

  return (
    <ToastProvider>
      <AuthProvider>
        <LanguageProvider>
          <CartProvider>
            <Suspense fallback={null}>
              <LiveNotificationHost />
            </Suspense>
            <StorefrontRealtimeController />
            <Suspense fallback={<StorefrontRouteFallback />}>
              <Routes>
                <Route path="/" element={<StorefrontLayout />}>
                  <Route index element={<HomePage />} />
                  <Route path="shop" element={<ShopPage />} />
                  <Route path="customize" element={<ShopPage customizableOnly />} />
                  <Route path="best-sellers" element={<ShopPage bestSellersOnly />} />
                  <Route path="search" element={<ShopPage isSearchPage />} />
                  <Route path="categories" element={<AllCategoriesPage />} />
                  <Route path="category/:slug" element={<CategoryDetailPage />} />
                  <Route path="product/:slug" element={<ProductDetailPage />} />
                  <Route path="wishlist" element={<WishlistPage />} />
                  <Route path="cart" element={<CartPage />} />
                  <Route path="checkout" element={<CheckoutPage />} />
                  <Route
                    path="order-confirmation/:orderNumber"
                    element={<OrderConfirmationPage />}
                  />
                  <Route path="order/:orderNumber" element={<OrderDetailsPage />} />
                  <Route path="addresses" element={<SavedAddressesPage />} />
                  <Route path="account" element={<CustomerAccountPage />} />
                  <Route path="account/edit-profile" element={<MobileEditProfilePage />} />
                  <Route path="my-orders" element={<MyOrdersPage />} />
                  <Route path="track-order" element={<Navigate to="/my-orders" replace />} />
                  <Route path="customization-guide" element={<CustomizationGuidePage />} />
                  <Route path="about" element={<AboutUsPage />} />
                  <Route path="contact" element={<ContactUsPage />} />
                  <Route path="faq" element={<FaqPage />} />
                  <Route
                    path="shipping-policy"
                    element={<PolicyPage type="shipping" />}
                  />
                  <Route
                    path="return-policy"
                    element={<PolicyPage type="return" />}
                  />
                  <Route
                    path="cancellation-policy"
                    element={<PolicyPage type="cancellation" />}
                  />
                  <Route
                    path="privacy-policy"
                    element={<PolicyPage type="privacy" />}
                  />
                  <Route path="terms" element={<PolicyPage type="terms" />} />
                  <Route path="*" element={<NotFoundView />} />
                </Route>
              </Routes>
            </Suspense>
          </CartProvider>
        </LanguageProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
