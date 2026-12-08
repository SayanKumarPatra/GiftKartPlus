import { Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '../styles/admin.css';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { AdminRouteGuard } from '../components/admin/AdminRouteGuard';
import { setSupabaseRealtimeScope } from '../services/supabase/supabaseRealtime';
import { isSupabaseConfigured } from '../lib/supabase';
import { startLiveStoreSync } from '../storage/serverSync';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const AdminLayout = lazyWithRetry(() =>
  import('../layouts/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const AdminLoginPage = lazyWithRetry(() =>
  import('../pages/admin/AdminLoginPage').then((m) => ({
    default: m.AdminLoginPage,
  }))
);
const AdminDashboardPage = lazyWithRetry(() =>
  import('../pages/admin/AdminDashboardAndMorePages').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const AdminMorePage = lazyWithRetry(() =>
  import('../pages/admin/AdminDashboardAndMorePages').then((m) => ({
    default: m.AdminMorePage,
  }))
);
const AdminBannerPage = lazyWithRetry(() =>
  import('../pages/admin/AdminBannerPage').then((m) => ({
    default: m.AdminBannerPage,
  }))
);
const AdminProductsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminProductsPage').then((m) => ({
    default: m.AdminProductsPage,
  }))
);
const AdminCategoriesPage = lazyWithRetry(() =>
  import('../pages/admin/AdminCategoriesPage').then((m) => ({
    default: m.AdminCategoriesPage,
  }))
);
const AdminOrdersPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOrdersPage').then((m) => ({
    default: m.AdminOrdersPage,
  }))
);
const AdminReviewsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminReviewsPage').then((m) => ({
    default: m.AdminReviewsPage,
  }))
);
const AdminOffersPage = lazyWithRetry(() =>
  import('../pages/admin/AdminOffersPage').then((m) => ({
    default: m.AdminOffersPage,
  }))
);
const AdminPopupManagerPage = lazyWithRetry(() =>
  import('../pages/admin/AdminPopupManagerPage').then((m) => ({
    default: m.AdminPopupManagerPage,
  }))
);
const AdminCustomersPage = lazyWithRetry(() =>
  import('../pages/admin/AdminCustomersPage').then((m) => ({
    default: m.AdminCustomersPage,
  }))
);
const AdminNotificationsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminNotificationsPage').then((m) => ({
    default: m.AdminNotificationsPage,
  }))
);
const AdminPaymentsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminPaymentsPage').then((m) => ({
    default: m.AdminPaymentsPage,
  }))
);
const AdminSettingsPage = lazyWithRetry(() =>
  import('../pages/admin/AdminSettingsPage').then((m) => ({
    default: m.AdminSettingsPage,
  }))
);
const AdminSecurityPage = lazyWithRetry(() =>
  import('../pages/admin/AdminSecurityPage').then((m) => ({
    default: m.AdminSecurityPage,
  }))
);
const AdminRecentlyDeletedPage = lazyWithRetry(() =>
  import('../pages/admin/AdminRecentlyDeletedPage').then((m) => ({
    default: m.AdminRecentlyDeletedPage,
  }))
);

function AdminLoadingFallback() {
  return (
    <div
      aria-label="Loading Admin Panel"
      className="flex min-h-[55vh] w-full items-center justify-center px-4 py-12"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#D5EBE2] border-t-[#087A55]" />
    </div>
  );
}

function AdminRealtimeController() {
  const { pathname } = useLocation();
  const { adminSession } = useAuth();
  const hasAdminSession = Boolean(adminSession);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const isLogin = pathname.toLowerCase().startsWith('/admin/login');
    setSupabaseRealtimeScope(!isLogin && hasAdminSession ? 'admin' : 'none');
  }, [pathname, hasAdminSession]);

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
 * Strictly isolated Admin Panel shell.
 * Mounts ONLY AuthProvider + Admin Realtime scope + Admin routes.
 * Excludes Customer CartProvider, LanguageProvider, Storefront Translations,
 * Storefront CSS, and LiveNotificationHost.
 */
export function AdminPanelShell() {
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      startLiveStoreSync();
    }
  }, []);

  return (
    <div className="gk-admin-shell min-h-dvh">
      <AuthProvider>
        <AdminRealtimeController />
        <Suspense fallback={<AdminLoadingFallback />}>
          <Routes>
            <Route path="login" element={<AdminLoginPage />} />
            <Route
              path="/"
              element={
                <AdminRouteGuard>
                  <AdminLayout />
                </AdminRouteGuard>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="more" element={<AdminMorePage />} />
              <Route path="banners" element={<AdminBannerPage />} />
              <Route path="products" element={<AdminProductsPage />} />
              <Route path="categories" element={<AdminCategoriesPage />} />
              <Route path="orders" element={<AdminOrdersPage />} />
              <Route path="reviews" element={<AdminReviewsPage />} />
              <Route path="offers" element={<AdminOffersPage />} />
              <Route path="popups" element={<AdminPopupManagerPage />} />
              <Route path="notifications" element={<AdminNotificationsPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="payments" element={<AdminPaymentsPage />} />
              <Route path="recently-deleted" element={<AdminRecentlyDeletedPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="security" element={<AdminSecurityPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </div>
  );
}
