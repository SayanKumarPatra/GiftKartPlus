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
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAdminNavBadges } from '../hooks/useStoreData';
import { BrandLogo } from '../components/ui/BrandLogo';
import { AdminMobileBottomNav } from '../components/admin/AdminMobileBottomNav';
import { AdminToast } from '../components/admin/AdminSharedUI';
import {
  AdminNavigationProvider,
  useAdminNavigation,
} from '../context/AdminNavigationContext';
import { useHistoryOverlay } from '../hooks/useHistoryOverlay';

const SIDEBAR_GROUPS = [
  {
    heading: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', Icon: LayoutDashboard, end: true },
    ],
  },
  {
    heading: 'Store & Orders',
    items: [
      { to: '/admin/orders', label: 'Orders', Icon: ShoppingCart, end: false },
      { to: '/admin/products', label: 'Products', Icon: Package, end: false },
      { to: '/admin/categories', label: 'Categories', Icon: LayoutGrid, end: false },
      { to: '/admin/customers', label: 'Customers', Icon: Users, end: false },
      { to: '/admin/reviews', label: 'Reviews', Icon: Star, end: false },
    ],
  },
  {
    heading: 'Marketing & Finance',
    items: [
      { to: '/admin/banners', label: 'Banners', Icon: ImageIcon, end: false },
      { to: '/admin/offers', label: 'Offers', Icon: Tag, end: false },
      { to: '/admin/popups', label: 'Popup Manager', Icon: Megaphone, end: false },
      { to: '/admin/payments', label: 'Payments', Icon: CreditCard, end: false },
    ],
  },
  {
    heading: 'System',
    items: [
      { to: '/admin/settings', label: 'Settings', Icon: Settings, end: false },
      { to: '/admin/security', label: 'Security', Icon: ShieldCheck, end: false },
      { to: '/admin/recently-deleted', label: 'Recently Deleted', Icon: Trash2, end: false },
    ],
  },
];

const MORE_DRAWER_ITEMS = [
  { to: '/admin/customers', label: 'Customers', subtitle: 'Directory, orders & reviews', Icon: Users },
  { to: '/admin/categories', label: 'Categories', subtitle: 'Storefront gift categories', Icon: Layers },
  { to: '/admin/banners', label: 'Banners & Offers', subtitle: 'Sliding, 3D Hero & Coupons', Icon: ImageIcon },
  { to: '/admin/popups', label: 'Popup Manager', subtitle: 'Mobile & Desktop offer popups', Icon: Megaphone },
  { to: '/admin/payments', label: 'Payments', subtitle: 'COD & settlement records', Icon: CreditCard },
  { to: '/admin/settings', label: 'Website Settings', subtitle: 'Logo, contact, Google link & policies', Icon: Settings },
  { to: '/admin/notifications', label: 'Notifications', subtitle: 'Web push & storefront bell alerts', Icon: Bell },
  { to: '/admin/security', label: 'Admin Security', subtitle: 'Profile, password & activity logs', Icon: Shield },
  { to: '/admin/recently-deleted', label: 'Recently Deleted', subtitle: 'Restore or permanently remove', Icon: Trash2 },
];

interface AdminPageMeta {
  title: string;
  desktopTitle: string;
  subtitle: string;
  backTo?: string;
  showDesktopBack?: boolean;
}

function getAdminPageMeta(pathname: string, search: string, firstName: string): AdminPageMeta {
  const params = new URLSearchParams(search);
  const hasOrderId = Boolean(params.get('orderId'));
  const hasCustomerId = Boolean(params.get('customerId'));

  if (pathname === '/admin' || pathname === '/admin/') {
    return {
      title: 'Dashboard',
      desktopTitle: 'Dashboard',
      subtitle: `Welcome back, ${firstName}! Here's your store overview.`,
    };
  }
  if (pathname.startsWith('/admin/products')) {
    return {
      title: 'Products',
      desktopTitle: 'Products',
      subtitle: 'Manage your GiftKart catalog, pricing, images and stock availability.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/orders')) {
    if (hasOrderId) {
      return {
        title: 'Order Details',
        desktopTitle: 'Order Details',
        subtitle: 'Manage fulfillment status, delivery address, payment and customer review.',
        backTo: '/admin/orders',
        showDesktopBack: true,
      };
    }
    return {
      title: 'All Orders',
      desktopTitle: 'Orders',
      subtitle: 'Track orders, update delivery stages, edit addresses and issue invoices.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/reviews')) {
    return {
      title: 'Reviews Management',
      desktopTitle: 'Customer Reviews',
      subtitle: 'Manage, approve, hide or delete customer reviews.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/customers')) {
    if (hasCustomerId) {
      return {
        title: 'Customer Details',
        desktopTitle: 'Customer Details',
        subtitle: 'View customer summary, order history, saved addresses and reviews.',
        backTo: '/admin/customers',
        showDesktopBack: true,
      };
    }
    return {
      title: 'Customers',
      desktopTitle: 'Customers',
      subtitle: 'Browse customer profiles, spending totals, order history and reviews.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/categories')) {
    return {
      title: 'Categories',
      desktopTitle: 'Categories',
      subtitle: 'Organize storefront gift categories, imagery and display ordering.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/banners')) {
    return {
      title: 'Banners & Offers',
      desktopTitle: 'Banners & Hero',
      subtitle: 'Update homepage sliding banners, promotional visuals and hero highlights.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/offers')) {
    return {
      title: 'Banners & Offers',
      desktopTitle: 'Offers & Coupons',
      subtitle: 'Create and manage promotional coupon codes and store discounts.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/popups')) {
    return {
      title: 'Popup Manager',
      desktopTitle: 'Popup Manager',
      subtitle: 'Manage separate Mobile and Desktop promotional homepage popups, timing and repeat frequency.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/payments')) {
    return {
      title: 'Payments & Settings',
      desktopTitle: 'Payments',
      subtitle: 'Review COD settlements, payment collections and transaction records.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/notifications')) {
    return {
      title: 'Notifications',
      desktopTitle: 'Notifications',
      subtitle: 'Monitor order alerts, address change requests and storefront notices.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/settings')) {
    return {
      title: 'Payments & Settings',
      desktopTitle: 'Settings',
      subtitle: 'Configure store identity, contact links, delivery zones and policies.',
      backTo: '/admin',
    };
  }
  if (pathname.startsWith('/admin/security')) {
    return {
      title: 'Admin Security',
      desktopTitle: 'Security',
      subtitle: 'Manage administrator credentials, password and audit activity logs.',
      backTo: '/admin/settings',
    };
  }
  if (pathname.startsWith('/admin/recently-deleted')) {
    return {
      title: 'Recently Deleted',
      desktopTitle: 'Recently Deleted',
      subtitle: 'Restore recently removed records or clear items permanently.',
      backTo: '/admin/settings',
    };
  }
  if (pathname.startsWith('/admin/more')) {
    return {
      title: 'More Options',
      desktopTitle: 'More Options',
      subtitle: 'Quick access to store administration tools.',
      backTo: '/admin',
    };
  }
  return {
    title: 'Dashboard',
    desktopTitle: 'Dashboard',
    subtitle: `Welcome back, ${firstName}! Here's your store overview.`,
  };
}

export function AdminLayout() {
  return (
    <AdminNavigationProvider>
      <AdminLayoutShell />
    </AdminNavigationProvider>
  );
}

function AdminLayoutShell() {
  const { adminSession, signOutAdmin } = useAuth();
  const { data: navBadges } = useAdminNavBadges(Boolean(adminSession));
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { goBack, exitAdminPanel, boundaryNotice, dismissBoundaryNotice } =
    useAdminNavigation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // First Mobile/Browser Back closes the mobile slide-over drawer cleanly
  useHistoryOverlay(drawerOpen, () => setDrawerOpen(false), 'admin-drawer');

  const isDashboard = pathname === '/admin' || pathname === '/admin/';
  const firstName = adminSession?.displayName?.trim().split(' ')[0] || 'Admin';
  const pageMeta = getAdminPageMeta(pathname, search, firstName);

  const pendingOrdersCount = navBadges.pendingOrdersCount;
  const pendingAddressReqs = navBadges.pendingAddressChangeCount;
  const realReviewsCount = navBadges.realReviewsCount;
  const totalAlerts = pendingOrdersCount + pendingAddressReqs;
  const adminInitial = (adminSession?.displayName?.trim()?.[0] || 'A').toUpperCase();
  const adminDisplayName = adminSession?.displayName?.trim() || 'Admin';

  // When viewing Order Details on desktop, the page itself renders the detailed header with status/invoice actions
  const isDesktopOrderDetail =
    pathname.startsWith('/admin/orders') && new URLSearchParams(search).has('orderId');

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  function handleNavigateFromDrawer(to: string) {
    // Replace the drawer's sentinel entry with the target Admin route so history stays 100% clean (no duplicate entries)
    setDrawerOpen(false);
    navigate(to, { replace: true });
  }

  async function handleSignOut() {
    setDrawerOpen(false);
    await signOutAdmin();
    exitAdminPanel('/admin/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-[#F5F8F7] text-[#172B25] lg:flex">
      {/* Premium Deep Green Desktop Left Sidebar (>= 900px) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[252px] lg:shrink-0 lg:flex-col lg:border-r lg:border-[#064E3B] lg:bg-[#075B43] lg:text-white">
        {/* Official Original GiftKart Logo inside crisp white container (zero color/ratio distortion) */}
        <div className="border-b border-white/10 px-4 pb-3.5 pt-4">
          <Link to="/admin" className="block">
            <BrandLogo size="sm" inverted />
          </Link>
          <p className="mt-1.5 pl-0.5 text-[11px] font-semibold tracking-wide text-white/75">
            Admin Workspace
          </p>
        </div>

        {/* Grouped 12 Navigation Items for Instant Desktop Scanability */}
        <nav className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-white/50">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-all ${
                        isActive
                          ? 'bg-[#10A875] font-bold text-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.3)]'
                          : 'font-medium text-white/85 hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                              isActive ? 'text-white' : 'text-white/75 group-hover:text-white'
                            }`}
                          />
                          <span className="truncate">{label}</span>
                        </span>
                        {to === '/admin/orders' && pendingOrdersCount > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              isActive
                                ? 'bg-white text-[#075B43]'
                                : 'bg-[#10A875] text-white'
                            }`}
                          >
                            {pendingOrdersCount}
                          </span>
                        )}
                        {to === '/admin/reviews' && realReviewsCount > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              isActive
                                ? 'bg-white/25 text-white'
                                : 'bg-[#10A875] text-white'
                            }`}
                          >
                            {realReviewsCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Storefront & Sign Out Actions */}
        <div className="space-y-1.5 border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => exitAdminPanel('/')}
            className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-bold text-white transition-colors hover:bg-white/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>View Live Store</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-black/15 px-3 text-xs font-bold text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top App Bar (< 1024px — Preserved Compact Design) */}
        <header className="sticky top-0 z-40 border-b border-[#E1EAE5] bg-white/95 backdrop-blur-md lg:hidden">
          <div className="mx-auto flex h-13 max-w-5xl items-center justify-between gap-2 px-3">
            <div className="flex min-w-0 items-center gap-2">
              {isDashboard ? (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open admin menu"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#172B25] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55]"
                  >
                    <Menu className="h-[18px] w-[18px]" />
                  </button>
                  <Link to="/admin" className="inline-flex items-center">
                    <BrandLogo size="sm" />
                  </Link>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => goBack(pageMeta.backTo || '/admin')}
                    aria-label="Go back"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#F0F6F3] text-[#172B25] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55]"
                  >
                    <ArrowLeft className="h-4 w-4 stroke-[2.2]" />
                  </button>
                  <h1 className="truncate text-[15px] font-extrabold tracking-tight text-[#172B25]">
                    {pageMeta.title}
                  </h1>
                </>
              )}
            </div>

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

        {/* Desktop Top Workspace Header (>= 1024px — Matches Reference Design) */}
        {!isDesktopOrderDetail && (
          <header className="hidden lg:sticky lg:top-0 lg:z-30 lg:block lg:border-b lg:border-[#E1EAE5]/80 lg:bg-[#F5F8F7]/95 lg:backdrop-blur-md">
            <div className="mx-auto flex h-[76px] max-w-[1440px] items-center justify-between gap-4 px-7">
              <div className="flex min-w-0 items-center gap-3">
                {pageMeta.showDesktopBack && (
                  <button
                    type="button"
                    onClick={() => goBack(pageMeta.backTo || '/admin')}
                    aria-label="Go back"
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#E1EAE5] bg-white text-[#172B25] shadow-2xs transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] hover:text-[#087A55]"
                  >
                    <ArrowLeft className="h-4.5 w-4.5 stroke-[2.2]" />
                  </button>
                )}
                <div className="min-w-0">
                  <h1 className="truncate text-[24px] font-extrabold leading-tight tracking-tight text-[#172B25]">
                    {pageMeta.desktopTitle}
                  </h1>
                  <p className="mt-0.5 truncate text-[12.5px] font-medium text-[#71817A]">
                    {pageMeta.subtitle}
                  </p>
                </div>
              </div>

              {/* Right: Notification Bell + Admin Avatar & Role */}
              <div className="flex shrink-0 items-center gap-3">
                <Link
                  to="/admin/notifications"
                  aria-label="Notifications"
                  className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#E1EAE5] bg-white text-[#172B25] shadow-2xs transition-colors hover:border-[#087A55]/40 hover:bg-[#E8F7F0] hover:text-[#087A55]"
                >
                  <Bell className="h-[19px] w-[19px]" />
                  {totalAlerts > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-extrabold tabular-nums text-white ring-2 ring-[#F5F8F7]">
                      {totalAlerts > 99 ? '99+' : totalAlerts}
                    </span>
                  )}
                </Link>

                <Link
                  to="/admin/security"
                  title={adminSession?.email || 'Admin Profile'}
                  className="flex items-center gap-2.5 rounded-full border border-transparent py-1 pl-1 pr-2.5 transition-colors hover:border-[#E1EAE5] hover:bg-white"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#087A55] text-[14px] font-extrabold text-white shadow-xs">
                    {adminInitial}
                  </span>
                  <span className="text-left leading-tight">
                    <span className="block max-w-[130px] truncate text-[13px] font-extrabold text-[#172B25]">
                      {adminDisplayName}
                    </span>
                    <span className="block text-[11px] font-medium text-[#71817A]">
                      Admin
                    </span>
                  </span>
                </Link>
              </div>
            </div>
          </header>
        )}

        {/* Page Body */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-22 pt-3 lg:max-w-[1440px] lg:px-7 lg:pb-10 lg:pt-5">
          <Outlet />
        </main>
      </div>

      {/* Floating 5-Tab Bottom Navigation (Mobile Only) */}
      <AdminMobileBottomNav
        onOpenMore={() => setDrawerOpen(true)}
        pendingOrdersCount={pendingOrdersCount}
      />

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
                  <button
                    key={to}
                    type="button"
                    onClick={() => handleNavigateFromDrawer(to)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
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
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 border-t border-[#EDF3F0] p-2.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  exitAdminPanel('/');
                }}
                className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] text-[11.5px] font-bold text-[#087A55]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>View Customer Storefront</span>
              </button>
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

      <AdminToast
        message={boundaryNotice}
        tone="success"
        onClose={dismissBoundaryNotice}
      />
    </div>
  );
}
