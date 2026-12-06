import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Percent,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOrders, useProductReviews } from '../hooks/useStoreData';
import { BrandLogo } from '../components/ui/BrandLogo';
import { AdminMobileBottomNav } from '../components/admin/AdminMobileBottomNav';

const SIDEBAR_ITEMS = [
  { to: '/admin', label: 'Dashboard', Icon: LayoutDashboard, end: true },
  { to: '/admin/orders', label: 'Orders', Icon: ShoppingBag, end: false },
  { to: '/admin/products', label: 'Products', Icon: Package, end: false },
  { to: '/admin/reviews', label: 'Customer Reviews', Icon: Star, end: false },
  { to: '/admin/customers', label: 'Customers', Icon: Users, end: false },
  { to: '/admin/categories', label: 'Categories', Icon: Layers, end: false },
  { to: '/admin/banners', label: 'Banners & 3D Hero', Icon: ImageIcon, end: false },
  { to: '/admin/offers', label: 'Offers & Coupons', Icon: Percent, end: false },
  { to: '/admin/payments', label: 'Payments', Icon: CreditCard, end: false },
  { to: '/admin/notifications', label: 'Notifications', Icon: Bell, end: false },
  { to: '/admin/settings', label: 'Website Settings', Icon: Settings, end: false },
  { to: '/admin/security', label: 'Admin Security', Icon: Shield, end: false },
  { to: '/admin/recently-deleted', label: 'Recently Deleted', Icon: Trash2, end: false },
];

const MORE_DRAWER_ITEMS = [
  { to: '/admin/customers', label: 'Customers', subtitle: 'Directory, orders & reviews', Icon: Users },
  { to: '/admin/categories', label: 'Categories', subtitle: 'Storefront gift categories', Icon: Layers },
  { to: '/admin/banners', label: 'Banners & Offers', subtitle: 'Sliding, 3D Hero & Coupons', Icon: ImageIcon },
  { to: '/admin/payments', label: 'Payments', subtitle: 'COD & settlement records', Icon: CreditCard },
  { to: '/admin/settings', label: 'Website Settings', subtitle: 'Logo, contact, Google link & policies', Icon: Settings },
  { to: '/admin/notifications', label: 'Notifications', subtitle: 'Web push & storefront bell alerts', Icon: Bell },
  { to: '/admin/security', label: 'Admin Security', subtitle: 'Profile, password & activity logs', Icon: Shield },
  { to: '/admin/recently-deleted', label: 'Recently Deleted', subtitle: 'Restore or permanently remove', Icon: Trash2 },
];

function getAdminPageTitle(pathname: string): { title: string; backTo?: string } {
  if (pathname === '/admin' || pathname === '/admin/') {
    return { title: 'Dashboard' };
  }
  if (pathname.startsWith('/admin/products')) {
    return { title: 'Products', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/orders')) {
    return { title: 'All Orders', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/reviews')) {
    return { title: 'Reviews Management', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/customers')) {
    return { title: 'Customers', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/categories')) {
    return { title: 'Categories', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/banners')) {
    return { title: 'Banners & Offers', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/offers')) {
    return { title: 'Banners & Offers', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/payments')) {
    return { title: 'Payments & Settings', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/notifications')) {
    return { title: 'Notifications', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/settings')) {
    return { title: 'Payments & Settings', backTo: '/admin' };
  }
  if (pathname.startsWith('/admin/security')) {
    return { title: 'Admin Security', backTo: '/admin/settings' };
  }
  if (pathname.startsWith('/admin/recently-deleted')) {
    return { title: 'Recently Deleted', backTo: '/admin/settings' };
  }
  if (pathname.startsWith('/admin/more')) {
    return { title: 'More Options', backTo: '/admin' };
  }
  return { title: 'Dashboard' };
}

export function AdminLayout() {
  const { adminSession, signOutAdmin } = useAuth();
  const { data: orders } = useOrders();
  const { data: reviews } = useProductReviews();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isDashboard = pathname === '/admin' || pathname === '/admin/';
  const { title, backTo } = getAdminPageTitle(pathname);

  const pendingOrdersCount = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'New Order' ||
      o.fulfillmentStatus === 'New' ||
      o.fulfillmentStatus === 'Demo Placed'
  ).length;

  const pendingAddressReqs = orders.filter(
    (o) => o.shippingDetails?.addressChangeRequest?.status === 'PENDING'
  ).length;

  const realReviewsCount = reviews.filter((r) => !r.isSampleData).length;
  const totalAlerts = pendingOrdersCount + pendingAddressReqs;
  const adminInitial = (adminSession?.displayName?.trim()?.[0] || 'A').toUpperCase();

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  async function handleSignOut() {
    setDrawerOpen(false);
    await signOutAdmin();
    navigate('/admin/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-[#F5F8F7] text-[#172B25] lg:flex">
      {/* Desktop Left Sidebar (>= 1024px) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E1EAE5] lg:bg-white">
        <div className="flex items-center justify-between border-b border-[#EDF3F0] px-4 py-4">
          <Link to="/admin" className="inline-flex items-center">
            <BrandLogo size="sm" />
          </Link>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
          {SIDEBAR_ITEMS.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#E8F7F0] font-extrabold text-[#087A55]'
                    : 'text-[#4A5C56] hover:bg-[#F5F8F7] hover:text-[#087A55]'
                }`
              }
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">{label}</span>
              </span>
              {to === '/admin/orders' && pendingOrdersCount > 0 && (
                <span className="rounded-full bg-[#BA1A1A] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {pendingOrdersCount}
                </span>
              )}
              {to === '/admin/reviews' && realReviewsCount > 0 && (
                <span className="rounded-full bg-[#E8F7F0] px-1.5 py-0.5 text-[10px] font-extrabold text-[#087A55]">
                  {realReviewsCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-1.5 border-t border-[#EDF3F0] p-3">
          <Link
            to="/"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2 text-xs font-bold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>View Live Store</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Frosted Glass Top App Bar */}
        <header className="sticky top-0 z-40 border-b border-[#E1EAE5] bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-13 max-w-5xl items-center justify-between gap-2 px-3 lg:h-15 lg:px-6">
            <div className="flex min-w-0 items-center gap-2">
              {isDashboard ? (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open admin menu"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#172B25] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55] lg:hidden"
                  >
                    <Menu className="h-[18px] w-[18px]" />
                  </button>
                  {/* Original GiftKart Logo with NO extra "Admin Panel" label beside it */}
                  <Link to="/admin" className="inline-flex items-center lg:hidden">
                    <BrandLogo size="sm" />
                  </Link>
                  <div className="hidden lg:block">
                    <h1 className="text-[17px] font-extrabold tracking-tight text-[#172B25]">
                      Dashboard
                    </h1>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigate(backTo || '/admin')}
                    aria-label="Go back"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#172B25] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55]"
                  >
                    <ArrowLeft className="h-4 w-4 stroke-[2.2]" />
                  </button>
                  <h1 className="truncate text-[15px] font-extrabold tracking-tight text-[#172B25] lg:text-[17px]">
                    {title}
                  </h1>
                </>
              )}
            </div>

            {/* Right Actions: Live Notification Bell + Profile Avatar */}
            <div className="flex shrink-0 items-center gap-1.5">
              <Link
                to="/admin/notifications"
                aria-label="Notifications"
                className="relative flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-[#F0F6F3] text-[#172B25] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55]"
              >
                <Bell className="h-[17px] w-[17px]" />
                {totalAlerts > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#10A875] ring-2 ring-white" />
                )}
              </Link>

              <Link
                to="/admin/settings"
                aria-label="Admin settings and profile"
                title={adminSession?.email || 'Admin Profile'}
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-[#087A55] text-[11.5px] font-extrabold text-white shadow-xs transition-transform active:scale-95 hover:bg-[#075B43]"
              >
                {adminInitial}
              </Link>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-22 pt-3 lg:px-6 lg:pb-8 lg:pt-4">
          <Outlet />
        </main>
      </div>

      {/* Floating 5-Tab Bottom Navigation (Mobile Only) */}
      <AdminMobileBottomNav onOpenMore={() => setDrawerOpen(true)} />

      {/* Mobile Slide-Over More Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation menu"
          className="fixed inset-0 z-[180] flex bg-[#0F241D]/45 backdrop-blur-[2px] lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-[84%] max-w-[310px] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EDF3F0] px-3.5 py-3">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#4A5C56]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#EDF3F0] bg-[#F5F8F7] px-3.5 py-2.5">
              <p className="truncate text-[12.5px] font-extrabold text-[#172B25]">
                {adminSession?.displayName || 'GiftKart Admin'}
              </p>
              <p className="truncate text-[10.5px] font-medium text-[#4A5C56]">
                {adminSession?.email || 'Authorized Administrator'}
              </p>
            </div>

            <div className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2.5">
              <p className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#71817A]">
                Store Management
              </p>
              {MORE_DRAWER_ITEMS.map(({ to, label, subtitle, Icon }) => {
                const active = pathname.startsWith(to);
                return (
                  <Link
                    key={to}
                    to={to}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors ${
                      active
                        ? 'bg-[#E8F7F0] text-[#087A55]'
                        : 'text-[#172B25] hover:bg-[#F5F8F7]'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? 'bg-[#087A55] text-white'
                          : 'bg-[#F0F6F3] text-[#087A55]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-bold">{label}</p>
                      <p className="truncate text-[10.5px] text-[#4A5C56]">{subtitle}</p>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="space-y-1.5 border-t border-[#EDF3F0] p-2.5">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] text-[11.5px] font-bold text-[#087A55]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>View Customer Storefront</span>
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[11.5px] font-bold text-[#BA1A1A]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
