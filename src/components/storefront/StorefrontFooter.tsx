import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Facebook,
  Headset,
  Info,
  Instagram,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Truck,
  Youtube,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { GoogleReviewIcon } from '../ui/SocialBrandIcons';
import { BRAND_ASSETS } from '../../config/appConfig';
import { OFFICIAL_STORE_DELIVERY_ADDRESS } from '../../config/seedData';
import { useStoreSettings } from '../../hooks/useStoreData';
import { useLanguage } from '../../context/LanguageContext';
import {
  cleanWhatsAppDigits,
  normalizeOfficialContactFields,
} from '../../utils/storefrontHelpers';

export function StorefrontFooter() {
  const { data: settings } = useStoreSettings();
  const { language, t, translateCategory } = useLanguage();
  const { pathname } = useLocation();
  const [openMobileGroup, setOpenMobileGroup] = useState<string | null>(null);
  const isHome = pathname === '/';

  const QUICK_LINKS = [
    { label: t('home'), to: '/' },
    { label: t('allGifts'), to: '/shop' },
    { label: translateCategory('Photo Frames'), to: '/category/photo-frame' },
    { label: translateCategory('Coffee Mugs'), to: '/category/coffee-mugs' },
    { label: translateCategory('LED Lamps'), to: '/category/led-lighting' },
    { label: t('categories'), to: '/categories' },
  ];

  const SUPPORT_LINKS = [
    { label: t('contactUs'), to: '/contact' },
    { label: t('faq'), to: '/faq' },
    { label: t('returnsRefunds'), to: '/return-policy' },
    { label: t('shippingDelivery'), to: '/shipping-policy' },
    { label: t('privacyPolicy'), to: '/privacy-policy' },
    { label: t('termsConditions'), to: '/terms' },
  ];

  const ABOUT_LINKS = [
    { label: t('aboutUs'), to: '/about' },
    { label: t('customizationStudio'), to: '/customization-guide' },
    { label: t('contactSupport'), to: '/contact' },
  ];

  const officialDeliveryAddress = OFFICIAL_STORE_DELIVERY_ADDRESS;

  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: settings?.supportEmail,
    supportPhone: settings?.supportPhone,
    contactVersion: settings?.contactVersion,
    socialLinks: settings?.socialLinks,
  });

  const instagramUrl = resolvedContact.instagramUrl;
  const facebookUrl = resolvedContact.facebookUrl;
  const whatsappUrl = resolvedContact.whatsappUrl;
  const googleReviewUrl = resolvedContact.googleReviewUrl;
  const youtubeUrl = resolvedContact.youtubeUrl;
  const supportEmail = resolvedContact.supportEmail;
  const supportPhone = resolvedContact.supportPhone;
  const supportPhoneTel = `tel:+${cleanWhatsAppDigits(supportPhone)}`;

  const rawFooterDesc = settings?.footerContent?.description?.trim();
  const isDefaultEnglishDesc =
    !rawFooterDesc || rawFooterDesc.startsWith('Har Gift Mein Ek Kahani');
  const footerDesc =
    language === 'en'
      ? rawFooterDesc || t('footerDefaultDesc')
      : isDefaultEnglishDesc
        ? t('footerDefaultDesc')
        : rawFooterDesc;

  const rawCopyright = settings?.footerContent?.copyrightText?.trim();
  const isDefaultEnglishCopyright =
    !rawCopyright ||
    rawCopyright === '© 2026 GiftKart. All Rights Reserved.' ||
    rawCopyright === '© GiftKart. All rights reserved.';
  const copyrightText =
    language === 'en'
      ? rawCopyright || t('footerDefaultCopyright')
      : isDefaultEnglishCopyright
        ? t('footerDefaultCopyright')
        : rawCopyright;
  const footerLogoSrc = settings?.logoUrl?.trim() || BRAND_ASSETS.logo;

  const socialButtons = (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={instagramUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="GiftKart on Instagram"
        aria-label="GiftKart on Instagram"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6A11CB]/10 text-[#6A11CB] transition-colors hover:bg-[#6A11CB]/18"
      >
        <Instagram className="h-3.5 w-3.5" />
      </a>
      <a
        href={facebookUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="GiftKart on Facebook"
        aria-label="GiftKart on Facebook"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1877F2]/12 text-[#1877F2] transition-colors hover:bg-[#1877F2]/20"
      >
        <Facebook className="h-3.5 w-3.5" />
      </a>
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Chat with GiftKart on WhatsApp"
        aria-label="GiftKart on WhatsApp"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366]/15 text-[#15803D] transition-colors hover:bg-[#25D366]/25"
      >
        <MessageCircle className="h-3.5 w-3.5" />
      </a>
      <a
        href={googleReviewUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Review GiftKart on Google"
        aria-label="Review GiftKart on Google"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-white ring-1 ring-[#E2D2F8] transition-colors hover:bg-[#FAF5FF]"
      >
        <GoogleReviewIcon className="h-3.5 w-3.5" />
      </a>
      {youtubeUrl && (
        <a
          href={youtubeUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="GiftKart on YouTube"
          aria-label="GiftKart on YouTube"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF4D8D]/12 text-[#FF4D8D] transition-colors hover:bg-[#FF4D8D]/20"
        >
          <Youtube className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );

  const toggleGroup = (id: string) => {
    setOpenMobileGroup((prev) => (prev === id ? null : id));
  };

  return (
    <footer
      className={`gk-footer-gradient relative overflow-hidden border-t border-[#EBD8FF] ${
        isHome ? 'block' : 'hidden md:block'
      }`}
    >
      {/* REFINED DESKTOP 5-COLUMN FOOTER (>= 900px) */}
      <div className="mx-auto hidden max-w-[1360px] px-6 py-10 lg:block xl:px-8">
        <div className="grid grid-cols-12 items-start gap-8 xl:gap-10">
          {/* Column 1: Brand + Short Copy + Social */}
          <div className="col-span-3 min-w-0">
            <Link to="/" aria-label="GiftKart Home" className="inline-block">
              <BrandLogo size="md" showTagline />
            </Link>
            <p className="mt-3 text-[13px] leading-relaxed text-[#594A6B]">
              {footerDesc}
            </p>
            <div className="mt-4">{socialButtons}</div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="col-span-2 min-w-0">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#2B0B4E]">
              {t('quickLinks')}
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-[13px] font-medium text-[#594A6B]">
              {QUICK_LINKS.map((item) => (
                <li key={item.to + item.label}>
                  <Link
                    to={item.to}
                    className="inline-block transition-colors duration-150 hover:text-[#6A11CB]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Customer Support */}
          <div className="col-span-2 min-w-0">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#2B0B4E]">
              {t('footerSupport')}
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-[13px] font-medium text-[#594A6B]">
              {SUPPORT_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-block transition-colors duration-150 hover:text-[#6A11CB]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: About GiftKart */}
          <div className="col-span-2 min-w-0">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#2B0B4E]">
              {t('footerCompany')}
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-[13px] font-medium text-[#594A6B]">
              {ABOUT_LINKS.map((item) => (
                <li key={item.to + item.label}>
                  <Link
                    to={item.to}
                    className="inline-block transition-colors duration-150 hover:text-[#6A11CB]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 5: Delivery & Contact */}
          <div className="col-span-3 min-w-0">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#2B0B4E]">
              {t('deliveryInfo')}
            </h3>
            <ul className="mt-3.5 space-y-2 text-[13px] font-semibold text-[#2B0B4E]">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D8D]" />
                <span className="leading-snug">{officialDeliveryAddress}</span>
              </li>
            </ul>
            <div className="mt-4 space-y-2 text-[13px] text-[#594A6B]">
              <a
                href={`mailto:${supportEmail}`}
                className="flex items-center gap-2 break-all transition-colors duration-150 hover:text-[#6A11CB]"
              >
                <Mail className="h-4 w-4 shrink-0 text-[#6A11CB]" />
                <span>{supportEmail}</span>
              </a>
              <a
                href={supportPhoneTel}
                className="flex items-center gap-2 whitespace-nowrap tabular-nums transition-colors duration-150 hover:text-[#6A11CB]"
              >
                <Phone className="h-4 w-4 shrink-0 text-[#6A11CB]" />
                <span>{supportPhone}</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* BALANCED TABLET FOOTER (768px – 1023px) */}
      <div className="mx-auto hidden max-w-4xl px-6 py-6 md:block lg:hidden">
        <div className="grid grid-cols-12 items-start gap-x-6 gap-y-6">
          {/* Brand + Official Social Links */}
          <div className="col-span-6 min-w-0">
            <Link to="/" aria-label="GiftKart Home" className="inline-block">
              <BrandLogo size="sm" showTagline />
            </Link>
            <p className="mt-2 text-xs leading-relaxed text-[#594A6B]">
              {footerDesc}
            </p>
            <div className="mt-3">{socialButtons}</div>
          </div>

          {/* Delivery & Direct Contact */}
          <div className="col-span-6 min-w-0">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#2B0B4E]">
              {t('deliveryInfo')}
            </h3>
            <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-[#2B0B4E]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF4D8D]" />
              <span>{officialDeliveryAddress}</span>
            </p>
            <div className="mt-2.5 space-y-1.5 text-xs text-[#594A6B]">
              <a
                href={`mailto:${supportEmail}`}
                className="flex items-center gap-1.5 break-all transition-colors hover:text-[#6A11CB]"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                <span>{supportEmail}</span>
              </a>
              <a
                href={supportPhoneTel}
                className="flex items-center gap-1.5 whitespace-nowrap tabular-nums transition-colors hover:text-[#6A11CB]"
              >
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                <span>{supportPhone}</span>
              </a>
            </div>
          </div>

          {/* Navigation Columns */}
          <div className="col-span-4 min-w-0 border-t border-[#E6D4FC]/80 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#2B0B4E]">
              {t('quickLinks')}
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs font-medium text-[#594A6B]">
              {QUICK_LINKS.map((item) => (
                <li key={item.to + item.label}>
                  <Link to={item.to} className="inline-block transition-colors hover:text-[#6A11CB]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-4 min-w-0 border-t border-[#E6D4FC]/80 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#2B0B4E]">
              {t('footerSupport')}
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs font-medium text-[#594A6B]">
              {SUPPORT_LINKS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="inline-block transition-colors hover:text-[#6A11CB]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-4 min-w-0 border-t border-[#E6D4FC]/80 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#2B0B4E]">
              {t('footerCompany')}
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs font-medium text-[#594A6B]">
              {ABOUT_LINKS.map((item) => (
                <li key={item.to + item.label}>
                  <Link to={item.to} className="inline-block transition-colors hover:text-[#6A11CB]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* COMPACT & FLAT TWO-COLUMN MOBILE FOOTER (< 768px — Home Page Only) */}
      {isHome && (
        <>
          <div className="bg-gradient-to-br from-[#F5E8FF] via-[#F2E3FF] to-[#EFE0FF] px-2.5 py-2.5 md:hidden">
            <div className="grid grid-cols-[minmax(0,42%)_1px_minmax(0,58%)] items-center gap-1.5">
              {/* Left Column: Official GiftKart Logo + 4 Compact Official Social Icons */}
              <div className="flex flex-col items-center justify-center text-center">
                <Link
                  to="/"
                  aria-label="GiftKart — Har Gift Mein Ek Kahani."
                  className="inline-flex items-center justify-center"
                >
                  <img
                    src={footerLogoSrc}
                    alt={`${settings?.storeName || 'GiftKart'} — ${settings?.tagline || 'Har Gift Mein Ek Kahani.'}`}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.src.endsWith(BRAND_ASSETS.logo)) {
                        img.src = BRAND_ASSETS.logo;
                      }
                    }}
                    className="h-auto w-full max-w-[104px] select-none object-contain min-[390px]:max-w-[116px]"
                  />
                </Link>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 min-[390px]:gap-2">
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="GiftKart on Instagram"
                    aria-label="GiftKart on Instagram"
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shadow-xs transition-transform active:scale-95 min-[390px]:h-7 min-[390px]:w-7"
                  >
                    <Instagram className="h-3.5 w-3.5 stroke-[2.2]" />
                  </a>
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="GiftKart on Facebook"
                    aria-label="GiftKart on Facebook"
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-[#1877F2] text-white shadow-xs transition-transform active:scale-95 min-[390px]:h-7 min-[390px]:w-7"
                  >
                    <Facebook className="h-3.5 w-3.5 fill-white stroke-white stroke-[1.5]" />
                  </a>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="GiftKart on WhatsApp"
                    aria-label="GiftKart on WhatsApp"
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-[#25D366] text-white shadow-xs transition-transform active:scale-95 min-[390px]:h-7 min-[390px]:w-7"
                  >
                    <MessageCircle className="h-3.5 w-3.5 stroke-[2.2]" />
                  </a>
                  <a
                    href={googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Review GiftKart on Google"
                    aria-label="Review GiftKart on Google"
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white shadow-xs ring-1 ring-[#E2D2F8] transition-transform active:scale-95 min-[390px]:h-7 min-[390px]:w-7"
                  >
                    <GoogleReviewIcon className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Thin Vertical Lavender Divider */}
              <div aria-hidden="true" className="my-0.5 w-[1px] self-stretch bg-[#C8A8EC]/70" />

              {/* Right Column: 4 Flat Compact Interactive Accordions */}
              <div className="min-w-0 space-y-1">
                {[
                  { id: 'quick', title: t('quickLinks'), Icon: Link2, links: QUICK_LINKS },
                  { id: 'support', title: t('footerSupport'), Icon: Headset, links: SUPPORT_LINKS },
                  { id: 'about', title: t('aboutUs'), Icon: Info, links: ABOUT_LINKS },
                ].map(({ id, title, Icon, links }) => {
                  const isOpen = openMobileGroup === id;
                  return (
                    <div
                      key={id}
                      className={`overflow-hidden border border-[#E5D3FF]/90 bg-white/78 shadow-[0_1px_6px_-4px_rgba(106,17,203,0.14)] transition-all ${
                        isOpen ? 'rounded-xl' : 'rounded-full'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroup(id)}
                        aria-expanded={isOpen}
                        className="flex min-h-[25px] w-full items-center justify-between gap-1 px-1.5 py-0.5 text-left"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EFE2FF] text-[#5B11B8] min-[390px]:h-[18px] min-[390px]:w-[18px]">
                            <Icon className="h-2.5 w-2.5 stroke-[2.1] min-[390px]:h-3 min-[390px]:w-3" />
                          </span>
                          <span className="truncate text-[10px] font-bold text-[#2B0B4E] min-[390px]:text-[10.5px]">
                            {title}
                          </span>
                        </span>
                        <ChevronDown
                          className={`h-3 w-3 shrink-0 text-[#5B11B8] transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <ul className="space-y-0.5 border-t border-[#EFE3FF] px-2.5 py-1.5 text-[10px] font-medium text-[#4A3860]">
                          {links.map((item) => (
                            <li key={item.label}>
                              <Link
                                to={item.to}
                                className="block py-0.5 transition-colors hover:text-[#6A11CB]"
                              >
                                {item.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}

                {/* 4th Accordion: We Deliver To */}
                <div
                  className={`overflow-hidden border border-[#E5D3FF]/90 bg-white/78 shadow-[0_1px_6px_-4px_rgba(106,17,203,0.14)] transition-all ${
                    openMobileGroup === 'deliver' ? 'rounded-xl' : 'rounded-full'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup('deliver')}
                    aria-expanded={openMobileGroup === 'deliver'}
                    className="flex min-h-[25px] w-full items-center justify-between gap-1 px-1.5 py-0.5 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EFE2FF] text-[#5B11B8] min-[390px]:h-[18px] min-[390px]:w-[18px]">
                        <Truck className="h-2.5 w-2.5 stroke-[2.1] min-[390px]:h-3 min-[390px]:w-3" />
                      </span>
                      <span className="truncate text-[10px] font-bold text-[#2B0B4E] min-[390px]:text-[10.5px]">
                        {t('deliveryInfo')}
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 text-[#5B11B8] transition-transform duration-200 ${
                        openMobileGroup === 'deliver' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {openMobileGroup === 'deliver' && (
                    <div className="space-y-0.5 border-t border-[#EFE3FF] px-2.5 py-1.5 text-[10px] text-[#4A3860]">
                      <p className="flex items-center gap-1 font-semibold text-[#2B0B4E]">
                        <MapPin className="h-2.5 w-2.5 shrink-0 text-[#FF4D8D]" />
                        <span>{officialDeliveryAddress}</span>
                      </p>
                      <a
                        href={`mailto:${supportEmail}`}
                        className="block break-all text-[10px] leading-snug text-[#594A6B] hover:text-[#6A11CB]"
                      >
                        {supportEmail}
                      </a>
                      <a
                        href={supportPhoneTel}
                        className="block text-[10px] leading-snug text-[#594A6B] hover:text-[#6A11CB]"
                      >
                        {supportPhone}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Compact Flat Purple Copyright Bar — Mobile Only (< 768px, Home Page Only) */}
          <div className="bg-[#6A11CB] px-2.5 py-1.5 text-center text-[9.5px] font-medium text-white min-[390px]:text-[10px] md:hidden">
            <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 leading-tight">
              <span>{copyrightText}</span>
              <span className="text-white/55">|</span>
              <span>{t('madeInIndia')} 🇮🇳</span>
            </p>
          </div>
        </>
      )}

      {/* Compact Solid Royal Purple Bottom Bar — Tablet & Desktop (>= 768px) */}
      <div className="hidden bg-[#6A11CB] px-4 py-2.5 text-center text-[11.5px] font-medium text-white md:block lg:px-6 xl:px-8">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-center gap-x-3 gap-y-1 lg:justify-between">
          <span>{copyrightText}</span>
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5">
            <span>{t('madeInBengal')}</span>
            <span className="text-white/40">|</span>
            <span className="text-white/90">{officialDeliveryAddress}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
