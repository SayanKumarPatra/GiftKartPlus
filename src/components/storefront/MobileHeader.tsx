import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Globe,
  Heart,
  Home,
  Info,
  MapPin,
  Menu,
  Package,
  Phone,
  ShoppingCart,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { NotificationBell } from './NotificationBell';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../context/LanguageContext';
import { useStoreSettings } from '../../hooks/useStoreData';
import type { TranslationKey } from '../../i18n/translations';

interface MobileHeaderProps {
  onOpenSearch?: () => void;
}

interface DrawerMainLink {
  labelKey: TranslationKey;
  to: string;
  Icon: LucideIcon;
}

const MOBILE_DRAWER_MAIN_LINKS: DrawerMainLink[] = [
  { labelKey: 'home', to: '/', Icon: Home },
  { labelKey: 'myOrders', to: '/my-orders', Icon: Package },
  { labelKey: 'wishlist', to: '/wishlist', Icon: Heart },
  { labelKey: 'savedAddresses', to: '/addresses', Icon: MapPin },
  { labelKey: 'language', to: '/account?tab=language', Icon: Globe },
  { labelKey: 'aboutUs', to: '/about', Icon: Info },
  { labelKey: 'contactUs', to: '/contact', Icon: Phone },
];

const MOBILE_DRAWER_POLICY_LINKS: { labelKey: TranslationKey; to: string }[] = [
  { labelKey: 'privacyPolicy', to: '/privacy-policy' },
  { labelKey: 'termsConditions', to: '/terms' },
  { labelKey: 'shippingDelivery', to: '/shipping-policy' },
  { labelKey: 'returnsRefunds', to: '/return-policy' },
  { labelKey: 'faq', to: '/faq' },
];

export function MobileHeader(_props: MobileHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { itemCount } = useCart();
  const { t } = useLanguage();
  const { data: settings } = useStoreSettings();
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  const isHome = location.pathname === '/';
  const isPurpleHeroMode =
    isHome && settings?.banner?.mobileBannerMode === 'ANIMATED_HERO';

  return (
    <>
      <header
        className={`sticky top-0 z-40 flex h-[56px] w-full items-center justify-between px-2.5 transition-colors duration-200 lg:hidden ${
          isPurpleHeroMode
            ? 'border-b border-transparent bg-[#3B0778]/96 backdrop-blur-md'
            : isHome
              ? 'border-b border-transparent bg-white/98 backdrop-blur-md'
              : 'border-b border-[#EFE3FF]/90 bg-white/98 backdrop-blur-md'
        }`}
      >
        {/* Left: Hamburger Menu + GiftKart Brand Logo */}
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={t('menu')}
            className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors ${
              isPurpleHeroMode
                ? 'text-white active:bg-white/15'
                : 'text-[#1E1B3A] active:bg-[#EBD8FF]/50'
            }`}
          >
            <Menu className="h-[22px] w-[22px] stroke-[2.1]" />
          </button>

          <Link
            to="/"
            aria-label="GiftKart Home"
            className="inline-flex min-w-0 items-center"
          >
            <BrandLogo size="sm" inverted={isPurpleHeroMode} />
          </Link>
        </div>

        {/* Right: Notification Bell + Cart with Count Badge */}
        <div className="flex shrink-0 items-center gap-1">
          <NotificationBell variant="mobile" inverted={isPurpleHeroMode} />

          <Link
            to="/cart"
            aria-label={`${t('cart')} (${itemCount})`}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              isPurpleHeroMode
                ? 'text-white active:bg-white/15'
                : 'text-[#1E1B3A] active:bg-[#EBD8FF]/50'
            }`}
          >
            <ShoppingCart className="h-[20px] w-[20px] stroke-[2]" />
            {itemCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF4D8D] px-1 text-[9.5px] font-extrabold tabular-nums text-white shadow-xs">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </Link>
        </div>
      </header>

      {/* Compact Refined Mobile Navigation Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#2B0B4E]/40 backdrop-blur-xs"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative flex h-full w-[280px] max-w-[82vw] flex-col rounded-r-2xl bg-white shadow-[12px_0_32px_-12px_rgba(43,11,78,0.28)]">
            {/* Soft Brand Drawer Header */}
            <div className="flex h-[56px] shrink-0 items-center justify-between rounded-tr-2xl border-b border-[#EFE3FF] bg-gradient-to-r from-[#FDF0F6] to-[#F6ECFF] px-3.5">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={t('close')}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/85 text-[#4B148C] ring-1 ring-[#EBD8FF] transition-colors active:bg-[#EFE2FF]"
              >
                <X className="h-4 w-4 stroke-[2.2]" />
              </button>
            </div>

            {/* Tight, Naturally Stacked Drawer Body */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5">
              <nav aria-label={t('menu')} className="space-y-0.5">
                {MOBILE_DRAWER_MAIN_LINKS.map(({ labelKey, to, Icon }) => {
                  const isActive =
                    to === '/'
                      ? location.pathname === '/'
                      : to.includes('?')
                        ? `${location.pathname}${location.search}` === to
                        : location.pathname.startsWith(to);

                  return (
                    <Link
                      key={to}
                      to={to}
                      className={`flex min-h-[42px] items-center justify-between rounded-xl px-2.5 py-1.5 text-[13.5px] transition-colors ${
                        isActive
                          ? 'bg-[#F3E7FF] font-bold text-[#6A11CB]'
                          : 'font-semibold text-[#2B0B4E] active:bg-[#F8F2FF]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                            isActive
                              ? 'bg-[#6A11CB] text-white'
                              : 'bg-[#F5ECFF] text-[#6A11CB]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 stroke-[2.1]" />
                        </span>
                        <span>{t(labelKey)}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 ${
                          isActive ? 'text-[#6A11CB]' : 'text-[#A291B6]'
                        }`}
                      />
                    </Link>
                  );
                })}
              </nav>

              {/* Compact Policies Section */}
              <div className="mt-3 border-t border-[#EFE3FF] pt-2.5">
                <p className="mb-1 px-2.5 text-[10.5px] font-bold uppercase tracking-wider text-[#7E6A96]">
                  {t('footerPolicies')}
                </p>
                <nav aria-label="Policies and legal" className="space-y-0.5">
                  {MOBILE_DRAWER_POLICY_LINKS.map((link) => {
                    const isActive = location.pathname === link.to;
                    return (
                      <Link
                        key={link.to}
                        to={link.to}
                        className={`flex min-h-[34px] items-center justify-between rounded-lg px-2.5 text-[12.5px] transition-colors ${
                          isActive
                            ? 'bg-[#F5ECFF] font-semibold text-[#6A11CB]'
                            : 'font-medium text-[#55446B] active:bg-[#F8F2FF]'
                        }`}
                      >
                        <span>{t(link.labelKey)}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-[#B5A6C7]" />
                      </Link>
                    );
                  })}
                </nav>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
