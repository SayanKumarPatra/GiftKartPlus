import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Facebook,
  Globe,
  Heart,
  HelpCircle,
  Home,
  Info,
  Instagram,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Phone,
  ShoppingCart,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { GoogleReviewIcon } from '../ui/SocialBrandIcons';
import { NotificationBell } from './NotificationBell';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../context/LanguageContext';
import { useStoreSettings } from '../../hooks/useStoreData';
import type { TranslationKey } from '../../i18n/translations';
import { normalizeOfficialContactFields } from '../../utils/storefrontHelpers';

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
  const [isScrolled, setIsScrolled] = useState(false);
  const { t } = useLanguage();
  const { itemCount, openCartDrawer } = useCart();
  const { data: settings } = useStoreSettings();
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  const isHome = location.pathname === '/';
  const isAnimatedHeroHome =
    isHome && settings?.banner?.mobileBannerMode === 'ANIMATED_HERO';

  useEffect(() => {
    if (!isAnimatedHeroHome) {
      setIsScrolled(false);
      return;
    }
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 18);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isAnimatedHeroHome]);

  const showFloatingOverlay = isAnimatedHeroHome && !isScrolled;
  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: settings?.supportEmail,
    supportPhone: settings?.supportPhone,
    contactVersion: settings?.contactVersion,
    socialLinks: settings?.socialLinks,
  });

  return (
    <>
      <header
        className={
          isAnimatedHeroHome
            ? `fixed inset-x-0 top-0 z-40 flex min-h-[54px] w-full shrink-0 items-center justify-between px-2.5 pt-[env(safe-area-inset-top,0px)] transition-colors duration-200 sm:px-4 lg:hidden ${
                showFloatingOverlay
                  ? 'border-b border-transparent bg-transparent'
                  : 'border-b border-[#EFE3FF]/85 bg-white/92 shadow-xs backdrop-blur-md'
              }`
            : `sticky top-0 z-40 flex h-[54px] w-full shrink-0 items-center justify-between px-2.5 transition-colors duration-200 sm:px-4 lg:hidden ${
                isHome
                  ? 'border-b border-transparent bg-white'
                  : 'border-b border-[#EFE3FF]/90 bg-white'
              }`
        }
      >
        {/* Left: Hamburger Menu + GiftKart Brand Logo (Transparent Background, Zero White Box) */}
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={t('menu')}
            className={
              showFloatingOverlay
                ? 'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/75 text-[#1E1B3A] shadow-[0_2px_10px_-3px_rgba(18,3,42,0.22)] ring-1 ring-white/55 backdrop-blur-md transition-colors active:bg-white/90'
                : 'flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#1E1B3A] transition-colors active:bg-[#EBD8FF]/50'
            }
          >
            <Menu className="h-[20px] w-[20px] stroke-[2.15]" />
          </button>

          <Link
            to="/"
            aria-label="GiftKart Home"
            className="inline-flex min-w-0 items-center"
          >
            <BrandLogo size="sm" />
          </Link>
        </div>

        {/* Right: Animation Hero Mode shows Notification + Cart; Sliding/Other pages keep Notification + Help */}
        <div className="flex shrink-0 items-center gap-1">
          <NotificationBell variant="mobile" overlay={showFloatingOverlay} />

          {isAnimatedHeroHome ? (
            <button
              type="button"
              onClick={openCartDrawer}
              aria-label={t('cart')}
              className={
                showFloatingOverlay
                  ? 'relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/75 text-[#1E1B3A] shadow-[0_2px_10px_-3px_rgba(18,3,42,0.22)] ring-1 ring-white/55 backdrop-blur-md transition-colors active:bg-white/90'
                  : 'relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#1E1B3A] transition-colors active:bg-[#EBD8FF]/50'
              }
            >
              <ShoppingCart className="h-[19px] w-[19px] stroke-[1.95]" />
              {itemCount > 0 && (
                <span className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#FF4D8D] px-1 text-[9.5px] font-extrabold leading-none text-white shadow-xs">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </button>
          ) : (
            <Link
              to="/contact"
              aria-label="Help and Support"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#1E1B3A] transition-colors active:bg-[#EBD8FF]/50"
            >
              <HelpCircle className="h-[19px] w-[19px] stroke-[1.9]" />
            </Link>
          )}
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

            {/* Pinned Official Social Links Footer inside Mobile/Tablet Drawer */}
            <div className="shrink-0 rounded-br-2xl border-t border-[#EFE3FF] bg-[#FCFAFF] px-3.5 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
              <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#7E6A96]">
                {t('connectWithGiftKart')}
              </p>
              <div className="flex items-center gap-2.5">
                <a
                  href={resolvedContact.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="GiftKart on Instagram"
                  aria-label="GiftKart on Instagram"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shadow-xs transition-transform active:scale-95"
                >
                  <Instagram className="h-4 w-4 stroke-[2.1]" />
                </a>
                <a
                  href={resolvedContact.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="GiftKart on Facebook"
                  aria-label="GiftKart on Facebook"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1877F2] text-white shadow-xs transition-transform active:scale-95"
                >
                  <Facebook className="h-4 w-4 fill-white stroke-white stroke-[1.5]" />
                </a>
                <a
                  href={resolvedContact.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="GiftKart on WhatsApp"
                  aria-label="GiftKart on WhatsApp"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#25D366] text-white shadow-xs transition-transform active:scale-95"
                >
                  <MessageCircle className="h-4 w-4 stroke-[2.1]" />
                </a>
                <a
                  href={resolvedContact.googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Review GiftKart on Google"
                  aria-label="Review GiftKart on Google"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-xs ring-1 ring-[#E2D2F8] transition-transform active:scale-95"
                >
                  <GoogleReviewIcon className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
