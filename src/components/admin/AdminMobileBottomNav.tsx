import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  LayoutGrid,
  Package,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { useOrders } from '../../hooks/useStoreData';

const MORE_SUBPATHS = [
  '/admin/more',
  '/admin/banners',
  '/admin/categories',
  '/admin/notifications',
  '/admin/offers',
  '/admin/customers',
  '/admin/payments',
  '/admin/recently-deleted',
  '/admin/settings',
  '/admin/security',
];

export function AdminMobileBottomNav({
  onOpenMore,
}: {
  onOpenMore?: () => void;
}) {
  const { pathname } = useLocation();
  const { data: orders } = useOrders();

  // Never render bottom navigation on the Admin Login page
  if (pathname === '/admin/login') {
    return null;
  }

  const pendingOrdersCount = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'New Order' ||
      o.fulfillmentStatus === 'New' ||
      o.fulfillmentStatus === 'Demo Placed'
  ).length;

  const isDashboardActive = pathname === '/admin' || pathname === '/admin/';
  const isOrdersActive = pathname.startsWith('/admin/orders');
  const isProductsActive = pathname.startsWith('/admin/products');
  const isReviewsActive = pathname.startsWith('/admin/reviews');
  const isMoreActive = MORE_SUBPATHS.some((p) => pathname.startsWith(p));

  const navItems = [
    {
      key: 'dashboard',
      to: '/admin',
      label: 'Dashboard',
      Icon: LayoutDashboard,
      active: isDashboardActive,
      badge: 0,
    },
    {
      key: 'orders',
      to: '/admin/orders',
      label: 'Orders',
      Icon: ShoppingBag,
      active: isOrdersActive,
      badge: pendingOrdersCount,
    },
    {
      key: 'products',
      to: '/admin/products',
      label: 'Products',
      Icon: Package,
      active: isProductsActive,
      badge: 0,
    },
    {
      key: 'reviews',
      to: '/admin/reviews',
      label: 'Reviews',
      Icon: Star,
      active: isReviewsActive,
      badge: 0,
    },
  ];

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-2.5 pb-2 lg:hidden"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 8px)' }}
    >
      <nav
        aria-label="Admin bottom navigation"
        className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center rounded-full border border-[#E1EAE5] bg-white/95 px-1 py-1 shadow-[0_10px_28px_-8px_rgba(7,91,67,0.22)] backdrop-blur-md"
      >
        {navItems.map(({ key, to, label, Icon, active, badge }) => (
          <Link
            key={key}
            to={to}
            aria-current={active ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1 transition-all active:scale-95 ${
              active
                ? 'bg-[#E8F7F0] text-[#087A55]'
                : 'text-[#4A5C56] hover:text-[#087A55]'
            }`}
          >
            <span className="relative flex h-4.5 w-4.5 items-center justify-center">
              <Icon
                className={`h-[17px] w-[17px] ${
                  active ? 'stroke-[2.25] text-[#087A55]' : 'stroke-[1.9]'
                }`}
              />
              {badge > 0 && (
                <span className="absolute -right-2.5 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#BA1A1A] px-1 text-[8.5px] font-extrabold leading-none text-white shadow-xs">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </span>
            <span
              className={`max-w-full truncate px-0.5 text-[9.5px] leading-tight ${
                active ? 'font-extrabold text-[#087A55]' : 'font-semibold text-[#4A5C56]'
              }`}
            >
              {label}
            </span>
          </Link>
        ))}

        {onOpenMore ? (
          <button
            type="button"
            onClick={onOpenMore}
            aria-label="More admin sections"
            className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full py-1 transition-all active:scale-95 ${
              isMoreActive
                ? 'bg-[#E8F7F0] text-[#087A55]'
                : 'text-[#4A5C56] hover:text-[#087A55]'
            }`}
          >
            <span className="relative flex h-4.5 w-4.5 items-center justify-center">
              <LayoutGrid
                className={`h-[17px] w-[17px] ${
                  isMoreActive ? 'stroke-[2.25] text-[#087A55]' : 'stroke-[1.9]'
                }`}
              />
            </span>
            <span
              className={`max-w-full truncate px-0.5 text-[9.5px] leading-tight ${
                isMoreActive ? 'font-extrabold text-[#087A55]' : 'font-semibold text-[#4A5C56]'
              }`}
            >
              More
            </span>
          </button>
        ) : (
          <Link
            to="/admin/more"
            aria-current={isMoreActive ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1 transition-all active:scale-95 ${
              isMoreActive
                ? 'bg-[#E8F7F0] text-[#087A55]'
                : 'text-[#4A5C56] hover:text-[#087A55]'
            }`}
          >
            <span className="relative flex h-4.5 w-4.5 items-center justify-center">
              <LayoutGrid
                className={`h-[17px] w-[17px] ${
                  isMoreActive ? 'stroke-[2.25] text-[#087A55]' : 'stroke-[1.9]'
                }`}
              />
            </span>
            <span
              className={`max-w-full truncate px-0.5 text-[9.5px] leading-tight ${
                isMoreActive ? 'font-extrabold text-[#087A55]' : 'font-semibold text-[#4A5C56]'
              }`}
            >
              More
            </span>
          </Link>
        )}
      </nav>
    </div>
  );
}
