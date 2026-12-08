import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Globe,
  Headset,
  Heart,
  LogOut,
  MapPin,
  Package,
  Search,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { NotificationBell } from './NotificationBell';
import { DeliveryLocationEditorPanel } from './DeliveryLocationEditorPanel';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useStoreSettings } from '../../hooks/useStoreData';
import { useDeliveryLocation } from '../../hooks/useDeliveryLocation';
import type { TranslationKey } from '../../i18n/translations';

interface DesktopHeaderProps {
  onOpenSearch: () => void;
}

const DESKTOP_NAV_LINKS: { labelKey: TranslationKey; to: string; end: boolean }[] = [
  { labelKey: 'home', to: '/', end: true },
  { labelKey: 'categories', to: '/categories', end: false },
  { labelKey: 'allGifts', to: '/shop', end: false },
  { labelKey: 'myOrders', to: '/my-orders', end: false },
  { labelKey: 'helpSupport', to: '/contact', end: false },
];

export function DesktopHeader({ onOpenSearch }: DesktopHeaderProps) {
  const { itemCount, wishlistIds, openCartDrawer } = useCart();
  const { customerAccount, signOutCustomer } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { data: settings } = useStoreSettings();
  const {
    location: deliveryLocation,
    locationLabel,
    status: locationStatus,
    errorCode: locationErrorCode,
    errorMessage: locationErrorMessage,
    gpsAddressHint,
    serviceability,
    savedAddressEntries,
    requestCurrentLocation,
    lookupManualPincode,
    confirmManualPincode,
    selectSavedAddress,
  } = useDeliveryLocation(settings?.deliveryZones);

  const [accountOpen, setAccountOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const headerRef = useRef<HTMLDivElement>(null);
  const locationMenuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setAccountOpen(false);
    setLocationOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (headerRef.current && !headerRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (locationMenuRef.current && !locationMenuRef.current.contains(target)) {
        setLocationOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      onOpenSearch();
      return;
    }
    navigate(`/search?search=${encodeURIComponent(trimmed)}`);
  }

  async function handleLogout() {
    await signOutCustomer();
    setAccountOpen(false);
    navigate('/');
  }

  const accountInitial = (customerAccount?.fullName?.trim()?.[0] || '').toUpperCase();

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 hidden shrink-0 border-b border-[#EAE0F6] bg-white/98 shadow-[0_2px_14px_-8px_rgba(43,11,78,0.12)] backdrop-blur-md lg:block"
    >
      {/* Primary Brand + Search + Utility Row */}
      <div className="mx-auto flex h-[70px] max-w-[1360px] items-center justify-between gap-5 px-6 xl:gap-7 xl:px-8">
        {/* Left: Official Original GiftKart Brand Logo */}
        <Link
          to="/"
          aria-label="GiftKart Home"
          className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A11CB]"
        >
          <BrandLogo size="md" showTagline />
        </Link>

        {/* Center: Clean Pill Search Bar matching Mobile Storefront DNA */}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          className="flex h-[44px] min-w-0 max-w-2xl flex-1 items-center overflow-hidden rounded-full border border-[#DFD2F2] bg-[#FAF8FC] pl-4 pr-1 transition-all duration-150 focus-within:border-[#6A11CB] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6A11CB]/14"
        >
          <Search
            aria-hidden="true"
            className="mr-2.5 h-[17px] w-[17px] shrink-0 text-[#7A6894]"
          />
          <label htmlFor="desktop-header-search" className="sr-only">
            {t('search')}
          </label>
          <input
            id="desktop-header-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchDesktopPlaceholder')}
            className="w-full min-w-0 bg-transparent text-[13.5px] font-medium text-[#1E1035] placeholder:text-[#7E7094] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={language === 'bn' ? 'সার্চ মুছুন' : 'Clear search'}
              className="mr-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7A6894] transition-colors hover:bg-[#F2E9FF] hover:text-[#1E1035]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            aria-label={t('search')}
            className="inline-flex h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#6A11CB] px-5 text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-[#560DA8] active:bg-[#46098C]"
          >
            <span>{t('search')}</span>
          </button>
        </form>

        {/* Right: Wishlist | Notifications | Account Dropdown | Direct Cart CTA */}
        <div className="flex shrink-0 items-center gap-2 xl:gap-3">
          <Link
            to="/wishlist"
            aria-label={`${t('wishlist')} (${wishlistIds.length})`}
            className="group relative inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold text-[#1E1035] transition-colors duration-150 hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
          >
            <span className="relative flex items-center justify-center">
              <Heart className="h-[19px] w-[19px] text-[#6A11CB] transition-colors group-hover:text-[#FF4D8D]" />
              {wishlistIds.length > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF4D8D] px-1 font-mono text-[9.5px] font-bold tabular-nums text-white ring-2 ring-white">
                  {wishlistIds.length}
                </span>
              )}
            </span>
            <span className="hidden xl:inline">{t('wishlist')}</span>
          </Link>

          <NotificationBell variant="desktop" />

          {/* Account Menu */}
          <div
            className="relative"
            onMouseEnter={() => setAccountOpen(true)}
            onMouseLeave={() => setAccountOpen(false)}
          >
            <Link
              to="/account"
              className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-[13px] font-semibold text-[#1E1035] transition-colors duration-150 hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
            >
              {customerAccount && accountInitial ? (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[12px] font-extrabold text-[#6A11CB]">
                  {accountInitial}
                </span>
              ) : (
                <User className="h-[19px] w-[19px] text-[#6A11CB]" />
              )}
              <span className="max-w-[110px] truncate">
                {customerAccount ? customerAccount.fullName.split(' ')[0] : t('signIn')}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#594A6B] transition-transform duration-150 ${
                  accountOpen ? 'rotate-180' : ''
                }`}
              />
            </Link>

            {accountOpen && (
              <div className="absolute right-0 top-full z-50 w-60 pt-2">
                <div className="rounded-2xl border border-[#EAE0F6] bg-white p-1.5 shadow-[0_14px_34px_-12px_rgba(43,11,78,0.18)]">
                  {customerAccount && (
                    <div className="mb-1 border-b border-[#F2E8FF] px-3 py-2.5">
                      <p className="truncate text-[13px] font-bold text-[#1E1035]">
                        {customerAccount.fullName}
                      </p>
                      <p className="truncate text-[11px] text-[#6F5D88]">
                        {customerAccount.email}
                      </p>
                    </div>
                  )}

                  <Link
                    to="/account"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-[#2B0B4E] transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                  >
                    <User className="h-4 w-4 text-[#6A11CB]" />
                    <span>{customerAccount ? t('profile') : t('loginRegister')}</span>
                  </Link>
                  <Link
                    to="/my-orders"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-[#2B0B4E] transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                  >
                    <Package className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('myOrders')}</span>
                  </Link>
                  <Link
                    to="/addresses"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-[#2B0B4E] transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                  >
                    <MapPin className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('savedAddresses')}</span>
                  </Link>
                  <Link
                    to="/account?tab=language"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-[#2B0B4E] transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                  >
                    <Globe className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('language')}</span>
                  </Link>
                  <Link
                    to="/contact"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold text-[#2B0B4E] transition-colors hover:bg-[#FAF5FF] hover:text-[#6A11CB]"
                  >
                    <Headset className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('helpSupport')}</span>
                  </Link>

                  {customerAccount && (
                    <>
                      <div className="my-1 h-px bg-[#F2E8FF]" />
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold text-[#C81E68] transition-colors hover:bg-[#FFF0F6]"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>{t('signOut')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="h-5 w-px bg-[#EAE0F6]" aria-hidden="true" />

          {/* Direct Cart Drawer Trigger with Live Item Count */}
          <button
            type="button"
            onClick={openCartDrawer}
            aria-label={`${t('cart')} (${itemCount})`}
            className="group relative inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#E6D6FC] bg-[#FAF5FF] px-4 text-[13px] font-bold text-[#6A11CB] transition-all duration-150 hover:border-[#6A11CB]/40 hover:bg-[#F3E8FF]"
          >
            <ShoppingCart className="h-[18px] w-[18px] shrink-0 stroke-[2.2]" />
            <span>{t('cart')}</span>
            {itemCount > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FF4D8D] px-1.5 font-mono text-[10.5px] font-extrabold tabular-nums text-white">
                {itemCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Secondary Navigation + Delivery Location + Language Bar */}
      <nav
        aria-label="Primary desktop navigation"
        className="border-t border-[#F3EAFF] bg-[#FCFAFF]"
      >
        <div className="mx-auto flex h-[42px] max-w-[1360px] items-center justify-between gap-4 px-6 xl:px-8">
          <div className="flex items-center gap-6 xl:gap-8">
            {DESKTOP_NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `relative flex h-[42px] shrink-0 items-center whitespace-nowrap text-[13px] font-semibold transition-colors duration-150 ${
                    isActive
                      ? 'text-[#6A11CB] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2.5px] after:rounded-full after:bg-gradient-to-r after:from-[#6A11CB] after:to-[#FF4D8D]'
                      : 'text-[#4B3963] hover:text-[#6A11CB]'
                  }`
                }
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </div>

          <div className="flex min-w-0 items-center gap-3 xl:gap-4">
            {/* Global Desktop Delivery Location Selector */}
            <div ref={locationMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setLocationOpen((prev) => !prev)}
                aria-expanded={locationOpen}
                aria-label="Select delivery location"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] text-[#1E1035] transition-colors hover:bg-[#F3EAFF]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
                <span className="text-[#685782]">
                  {language === 'bn' ? 'ডেলিভারি:' : 'Deliver to'}
                </span>
                <span className="max-w-[165px] truncate font-bold text-[#1E1035]">
                  {locationStatus === 'detecting' && !locationLabel
                    ? language === 'bn'
                      ? 'খোঁজা হচ্ছে...'
                      : 'Detecting...'
                    : locationLabel || (language === 'bn' ? 'লোকেশন বেছে নিন' : 'Select Location')}
                </span>
                {serviceability.serviceable && (
                  <span className="hidden text-[11px] font-bold text-[#008C1E] xl:inline">
                    · {language === 'bn' ? 'উপলব্ধ' : 'Available'}
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#594A6B] transition-transform duration-150 ${
                    locationOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {locationOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 max-h-[min(78vh,560px)] w-[370px] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#EBD8FF] bg-white p-4 shadow-[0_16px_40px_-14px_rgba(43,11,78,0.22)]">
                  <DeliveryLocationEditorPanel
                    compact
                    currentLocation={deliveryLocation}
                    status={locationStatus}
                    errorCode={locationErrorCode}
                    errorMessage={locationErrorMessage}
                    gpsAddressHint={gpsAddressHint}
                    savedAddressEntries={savedAddressEntries}
                    onRequestGps={() => requestCurrentLocation(true)}
                    onLookupPincode={lookupManualPincode}
                    onConfirmPincode={confirmManualPincode}
                    onSelectSavedAddress={selectSavedAddress}
                    onApplied={() => setLocationOpen(false)}
                  />
                </div>
              )}
            </div>

            <span className="h-4 w-px bg-[#E5D6FA]" aria-hidden="true" />

            {/* Language Switcher */}
            <div
              role="group"
              aria-label={t('chooseLanguage')}
              className="inline-flex items-center rounded-full border border-[#E5D4FA] bg-white p-0.5 text-[11px] font-bold"
            >
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`cursor-pointer rounded-full px-2.5 py-0.5 transition-colors ${
                  language === 'en'
                    ? 'bg-[#6A11CB] text-white'
                    : 'text-[#594A6B] hover:text-[#6A11CB]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`font-tiro-bangla cursor-pointer rounded-full px-2.5 py-0.5 transition-colors ${
                  language === 'bn'
                    ? 'bg-[#6A11CB] text-white'
                    : 'text-[#594A6B] hover:text-[#6A11CB]'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}
