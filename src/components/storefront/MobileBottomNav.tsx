import { Link, useLocation } from 'react-router-dom';
import { Home, LayoutGrid, ShoppingBag, ShoppingCart, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../context/LanguageContext';
import type { TranslationKey } from '../../i18n/translations';

interface MobileNavItem {
  id: 'home' | 'categories' | 'cart' | 'orders' | 'account';
  labelKey: TranslationKey;
  to: string;
  Icon: LucideIcon;
  matches: (pathname: string) => boolean;
}

const MOBILE_NAV_ITEMS: MobileNavItem[] = [
  {
    id: 'home',
    labelKey: 'home',
    to: '/',
    Icon: Home,
    matches: (pathname) => pathname === '/',
  },
  {
    id: 'categories',
    labelKey: 'categories',
    to: '/categories',
    Icon: LayoutGrid,
    matches: (pathname) =>
      pathname === '/categories' ||
      pathname.startsWith('/category/') ||
      pathname === '/shop',
  },
  {
    id: 'cart',
    labelKey: 'cart',
    to: '/cart',
    Icon: ShoppingCart,
    matches: (pathname) => pathname === '/cart' || pathname === '/checkout',
  },
  {
    id: 'orders',
    labelKey: 'orders',
    to: '/my-orders',
    Icon: ShoppingBag,
    matches: (pathname) =>
      pathname === '/my-orders' ||
      pathname.startsWith('/order/') ||
      pathname.startsWith('/order-confirmation/'),
  },
  {
    id: 'account',
    labelKey: 'account',
    to: '/account',
    Icon: User,
    matches: (pathname) =>
      pathname === '/account' ||
      pathname.startsWith('/account/') ||
      pathname === '/addresses' ||
      pathname === '/wishlist',
  },
];

function SolidHomeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M11.16 2.68a1.3 1.3 0 0 1 1.68 0l7.36 6.23c.51.43.8 1.06.8 1.72V19a2.25 2.25 0 0 1-2.25 2.25H15.2a.75.75 0 0 1-.75-.75v-4.25a2.45 2.45 0 0 0-4.9 0v4.25a.75.75 0 0 1-.75.75H5.25A2.25 2.25 0 0 1 3 19v-8.37c0-.66.29-1.29.8-1.72l7.36-6.23Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Fixed Mobile Bottom Navigation (Mobile Only: lg:hidden)
 * - 5 items: Home, Categories, Cart (with notification badge), Orders, Account
 * - Crisp White surface, Purple active icon/label (#6A11CB), Dark Navy inactive (#1E1B3A)
 * - Full iPhone & Android safe-area-inset-bottom support
 */
export function MobileBottomNav() {
  const { pathname } = useLocation();
  const { itemCount } = useCart();
  const { t } = useLanguage();

  return (
    <>
      {/* Exact spacer matching fixed 60px bottom bar + 1px border + safe area */}
      <div
        aria-hidden="true"
        className="h-[calc(61px+env(safe-area-inset-bottom,0px))] shrink-0 lg:hidden"
      />

      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EFE3FF] bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-6px_22px_-10px_rgba(43,11,78,0.14)] lg:hidden"
      >
        <div className="mx-auto grid h-[60px] max-w-[560px] grid-cols-5 items-center px-1">
          {MOBILE_NAV_ITEMS.map(({ id, labelKey, to, Icon, matches }) => {
            const isActive = matches(pathname);
            const showCartBadge = id === 'cart' && itemCount > 0;

            return (
              <Link
                key={id}
                to={to}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-[3px] rounded-xl px-1 py-1 text-center transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]/40"
              >
                <span className="relative inline-flex items-center justify-center">
                  {id === 'home' && isActive ? (
                    <SolidHomeIcon className="h-[22px] w-[22px] shrink-0 text-[#6A11CB]" />
                  ) : (
                    <Icon
                      aria-hidden="true"
                      className={`h-[21px] w-[21px] shrink-0 transition-colors ${
                        isActive
                          ? 'stroke-[2.2] text-[#6A11CB]'
                          : 'stroke-[1.9] text-[#1E1B3A]'
                      }`}
                    />
                  )}

                  {showCartBadge && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#FF4D8D] px-1 text-[9.5px] font-extrabold leading-none tabular-nums text-white shadow-xs">
                      {itemCount > 99 ? '99+' : itemCount}
                    </span>
                  )}
                </span>

                <span
                  className={`gk-mobile-nav-label max-w-full truncate text-[10.5px] leading-[1.15] tracking-[-0.01em] ${
                    isActive
                      ? 'font-bold text-[#6A11CB]'
                      : 'font-semibold text-[#1E1B3A]'
                  }`}
                >
                  {t(labelKey)}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
