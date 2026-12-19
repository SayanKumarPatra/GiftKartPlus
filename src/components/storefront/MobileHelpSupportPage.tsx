import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  CreditCard,
  Facebook,
  Headset,
  Instagram,
  Mail,
  MessageCircle,
  Package,
  Phone,
  RotateCcw,
  ShoppingBag,
  Truck,
  User,
  UserPlus,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { GoogleReviewIcon } from '../ui/SocialBrandIcons';
import { SafeIllustration } from '../ui/SafeIllustration';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import type { TranslationKey } from '../../i18n/translations';
import { useStoreSettings } from '../../hooks/useStoreData';
import {
  cleanWhatsAppDigits,
  normalizeOfficialContactFields,
} from '../../utils/storefrontHelpers';

const LOGGED_OUT_HELP_ILLUSTRATION =
  '/assets/aistudio/3D_Headset_Support_Illustration_e1278b5b.webp';
const SUPPORT_GIRL_ILLUSTRATION =
  '/assets/aistudio/Cheerful_Customer_Support_Agent_with_Laptop_b3ec24dc.webp';

const WHATSAPP_PREFILLED_MESSAGE =
  'Hello GiftKart Support, I need help with an issue.';

interface SupportTopicItem {
  id: string;
  labelKey: TranslationKey;
  Icon: LucideIcon;
}

const SUPPORT_TOPICS: SupportTopicItem[] = [
  {
    id: 'order-issues',
    labelKey: 'supportTopicOrder',
    Icon: ShoppingBag,
  },
  {
    id: 'payment-issues',
    labelKey: 'supportTopicPayment',
    Icon: CreditCard,
  },
  {
    id: 'delivery-issues',
    labelKey: 'supportTopicDelivery',
    Icon: Truck,
  },
  {
    id: 'return-refund',
    labelKey: 'supportTopicReturn',
    Icon: RotateCcw,
  },
  {
    id: 'product-issues',
    labelKey: 'supportTopicProduct',
    Icon: Package,
  },
  {
    id: 'other-queries',
    labelKey: 'supportTopicOther',
    Icon: MessageCircle,
  },
];

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.6 5.95L0 24l6.32-1.66a11.84 11.84 0 0 0 5.74 1.46h.01c6.55 0 11.89-5.34 11.89-11.9 0-3.18-1.24-6.17-3.44-8.42ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.75.98 1-3.65-.24-.37a9.84 9.84 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.91-9.89 2.64 0 5.13 1.03 7 2.9a9.82 9.82 0 0 1 2.9 7c0 5.46-4.44 9.89-9.89 9.89Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.21 5.08 4.5.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  );
}

export function MobileHelpSupportPage() {
  const { customerAccount, isAuthReady } = useAuth();
  const { t } = useLanguage();
  const { data: settings } = useStoreSettings();
  const [searchParams] = useSearchParams();

  const previewParam = searchParams.get('view'); // optional preview override: logged-out | logged-in

  const isLoggedInView =
    previewParam === 'logged-out'
      ? false
      : previewParam === 'logged-in'
        ? true
        : Boolean(customerAccount);

  const encodedMessage = encodeURIComponent(WHATSAPP_PREFILLED_MESSAGE);
  const resolvedContact = normalizeOfficialContactFields({
    supportEmail: settings?.supportEmail,
    supportPhone: settings?.supportPhone,
    contactVersion: settings?.contactVersion,
    socialLinks: settings?.socialLinks,
  });
  const cleanPhone = cleanWhatsAppDigits(resolvedContact.supportPhone);
  const whatsappHref = `https://wa.me/${cleanPhone}?text=${encodedMessage}`;
  const supportPhoneDisplay = resolvedContact.supportPhone;
  const supportEmail = resolvedContact.supportEmail;
  const instagramUrl = resolvedContact.instagramUrl;
  const facebookUrl = resolvedContact.facebookUrl;
  const googleReviewUrl = resolvedContact.googleReviewUrl;

  return (
    <div className="min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-gradient-to-b from-[#FCE9F6] via-[#FAF0FF] to-[#F6EEFF] pt-1.5 sm:py-4">

      {/* Prevent flashing Logged-out screen while persisted auth session hydrates */}
      {!isAuthReady && !previewParam ? (
        <div className="px-4 py-10">
          <div className="mx-auto h-52 max-w-[340px] animate-pulse rounded-[24px] bg-white/70" />
        </div>
      ) : !isLoggedInView ? (
        /* STATE A — USER NOT LOGGED IN (Strictly NO WhatsApp button, NO form, NO personal info) */
        <section
          aria-label="Login Required for Help and Support"
          className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pb-5 pt-2 text-center sm:px-6"
        >
          {/* Uploaded PNG #1: Help & Support Illustration (Original Ratio, Centered) */}
          <div className="flex w-full items-center justify-center py-1">
            <SafeIllustration
              src={LOGGED_OUT_HELP_ILLUSTRATION}
              alt="GiftKart Help and Support Illustration"
              FallbackIcon={Headset}
              className="mx-auto h-auto w-full max-w-[172px] object-contain drop-shadow-[0_10px_22px_rgba(106,17,203,0.12)] min-[390px]:max-w-[192px]"
              fallbackClassName="h-24 w-24 min-[390px]:h-28 min-[390px]:w-28"
            />
          </div>

          <h1 className="mt-1.5 text-[22px] font-extrabold tracking-[-0.02em] text-[#2B0B4E] min-[390px]:text-[24px]">
            {t('helpSupport')}
          </h1>

          <p className="mt-1.5 max-w-[290px] text-[12.5px] leading-[1.45] text-[#523D6D]">
            {t('signInPrompt')}
          </p>

          {/* Primary & Secondary Auth Buttons */}
          <div className="mt-4 w-full max-w-[348px] space-y-2.5">
            <Link
              to="/account"
              state={{ from: '/contact' }}
              className="flex min-h-[46px] w-full items-center justify-between rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-[14.5px] font-bold text-white shadow-[0_8px_22px_rgba(106,17,203,0.28)] transition-transform active:scale-[0.985]"
            >
              <span className="flex items-center gap-2.5">
                <User className="h-[19px] w-[19px] shrink-0 stroke-[2]" />
                <span>{t('signIn')}</span>
              </span>
              <ChevronRight className="h-[19px] w-[19px] shrink-0 stroke-[2.2]" />
            </Link>

            <Link
              to="/account"
              state={{ from: '/contact', mode: 'signup' }}
              className="flex min-h-[44px] w-full items-center justify-start gap-2.5 rounded-full border border-[#EBD8FF] bg-white px-5 text-[14px] font-bold text-[#6A11CB] shadow-[0_4px_14px_rgba(106,17,203,0.08)] transition-transform active:scale-[0.985]"
            >
              <UserPlus className="h-[19px] w-[19px] shrink-0 text-[#6A11CB] stroke-[2]" />
              <span>{t('createAccount')}</span>
            </Link>
          </div>
        </section>
      ) : (
        /* STATE B — USER ALREADY LOGGED IN (Support Girl + WhatsApp Card + 6 Help Categories) */
        <section
          aria-label="GiftKart Customer Help and WhatsApp Support"
          className="mx-auto w-full max-w-xl px-3.5 pb-5 pt-1 sm:px-6"
        >
          {/* Top Heading + Support Girl Illustration Blended Seamlessly */}
          <div className="relative flex items-end justify-between gap-1">
            <div className="min-w-0 flex-1 pb-4 pl-0.5">
              <h1 className="text-[20px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[#2B0B4E] min-[390px]:text-[22px]">
                {t('helpSupport')}
              </h1>
              <p className="mt-1 text-[12.5px] font-medium text-[#564073]">
                {t('needHelp')}
              </p>
            </div>

            {/* Uploaded PNG #2: GiftKart Support Girl (Original Ratio, Clean Blend) */}
            <div className="relative z-10 -mb-2 w-[128px] shrink-0 min-[390px]:w-[142px] min-[412px]:w-[152px]">
              <SafeIllustration
                src={SUPPORT_GIRL_ILLUSTRATION}
                alt="GiftKart Support Representative"
                FallbackIcon={Headset}
                className="h-auto w-full object-contain drop-shadow-[0_6px_14px_rgba(106,17,203,0.12)]"
                fallbackClassName="h-20 w-20 min-[390px]:h-24 min-[390px]:w-24"
              />
            </div>
          </div>

          {/* Premium WhatsApp Contact Card */}
          <div className="relative z-20 rounded-[20px] border border-[#EFE2FF] bg-white p-3.5 shadow-[0_8px_22px_rgba(106,17,203,0.09)]">
            <div className="flex items-center gap-3">
              <div className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_6px_14px_rgba(37,211,102,0.3)]">
                <WhatsAppIcon className="h-[24px] w-[24px]" />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-[14.5px] font-extrabold leading-tight text-[#2B0B4E] min-[390px]:text-[15.5px]">
                  {t('callUs')}
                </h2>
                <p className="mt-0.5 text-[11.5px] leading-[1.35] text-[#5B4775] min-[390px]:text-[12px]">
                  {t('contactSupport')}
                </p>
              </div>
            </div>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex min-h-[44px] w-full items-center justify-between rounded-full bg-gradient-to-r from-[#18B852] via-[#22C55E] to-[#16A34A] px-4 text-[13.5px] font-extrabold text-white shadow-[0_6px_16px_rgba(22,163,74,0.28)] transition-transform active:scale-[0.985]"
            >
              <span className="w-4 shrink-0" aria-hidden="true" />
              <span className="flex items-center gap-2">
                <WhatsAppIcon className="h-[17px] w-[17px] shrink-0" />
                <span>{t('chatOnWhatsApp')}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 stroke-[2.4]" />
            </a>
          </div>

          {/* Support Topics Section (Informational 2-Column Grid — No Forms/Tickets/FAQ) */}
          <div className="mt-3.5">
            <h2 className="mb-2 pl-0.5 text-[13px] font-extrabold text-[#2B0B4E] min-[390px]:text-[13.5px]">
              {t('supportIntroTitle')}
            </h2>

            <div className="grid grid-cols-2 gap-2">
              {SUPPORT_TOPICS.map(({ id, labelKey, Icon }) => (
                <div
                  key={id}
                  className="flex items-center gap-2 rounded-xl border border-[#EFE2FF] bg-white px-2.5 py-2.5 shadow-[0_3px_10px_rgba(106,17,203,0.05)]"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F6EEFF] text-[#6A11CB]">
                    <Icon className="h-[15px] w-[15px] stroke-[1.95]" />
                  </div>
                  <span className="text-[11.5px] font-bold leading-[1.25] text-[#2B0B4E] min-[390px]:text-[12px]">
                    {t(labelKey)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Direct Contact & Official Social Channels */}
          <div className="mt-3.5 rounded-[20px] border border-[#EFE2FF] bg-white p-3.5 shadow-[0_4px_14px_rgba(106,17,203,0.06)]">
            <h2 className="text-[13px] font-extrabold text-[#2B0B4E]">
              {t('connectWithGiftKart')}
            </h2>
            <div className="mt-2 space-y-1.5 text-[12px] font-semibold text-[#4B3568]">
              <a
                href={`tel:+${cleanPhone}`}
                className="flex items-center gap-2 rounded-xl bg-[#FAF6FF] px-3 py-2 text-[#2B0B4E] active:bg-[#F2E6FF]"
              >
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                <span className="tabular-nums">{supportPhoneDisplay}</span>
              </a>
              <a
                href={`mailto:${supportEmail}`}
                className="flex items-center gap-2 rounded-xl bg-[#FAF6FF] px-3 py-2 text-[#2B0B4E] active:bg-[#F2E6FF]"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#6A11CB]" />
                <span className="truncate">{supportEmail}</span>
              </a>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] px-3 text-[11.5px] font-bold text-white shadow-xs transition-transform active:scale-95"
              >
                <Instagram className="h-3.5 w-3.5 shrink-0" />
                <span>Instagram</span>
              </a>
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#1877F2] px-3 text-[11.5px] font-bold text-white shadow-xs transition-transform active:scale-95"
              >
                <Facebook className="h-3.5 w-3.5 shrink-0 fill-white" />
                <span>Facebook</span>
              </a>
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="col-span-2 flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2D2F8] bg-[#FAF6FF] px-3 text-[11.5px] font-bold text-[#2B0B4E] shadow-xs transition-transform active:scale-95 sm:col-span-1"
              >
                <GoogleReviewIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Google Review</span>
              </a>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
