import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Headset,
  Heart,
  Info,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Send,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { useStoreSettings } from '../../hooks/useStoreData';
import type { LanguageCode } from '../../i18n/translations';
import { BrandLogo } from '../ui/BrandLogo';
import { LanguageSelector } from './LanguageSelector';
import {
  canNavigateBackInApp,
  normalizeOfficialContactFields,
} from '../../utils/storefrontHelpers';

const SIGNUP_ILLUSTRATION =
  '/assets/aistudio/3D_Purple_Clipboard_Registration_Icon_30307bae.webp';
const LOGIN_ILLUSTRATION =
  '/assets/aistudio/Vibrant_Purple_Shopping_Bag_Scene_2fb63564.webp';
const FORGOT_ILLUSTRATION =
  '/assets/aistudio/Glossy_Purple_Forgot_Password_Envelope_7c26fe9d.webp';

type AuthScreenMode = 'login' | 'signup' | 'forgot';
type AccountSubView =
  | 'main'
  | 'settings'
  | 'notifications'
  | 'language';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POST_AUTH_REDIRECT_KEY = 'giftkart:post_auth_redirect';

function getSafeInternalRedirect(target?: string | null): string | null {
  if (!target || typeof target !== 'string') return null;
  const trimmed = target.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed === '/account') {
    return null;
  }
  return trimmed;
}

function GoogleOfficialLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3.01c-1.08.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.26a7.2 7.2 0 0 1 0-4.52v-3.1H1.25a12 12 0 0 0 0 10.72l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.64l4 3.1C6.2 6.89 8.86 4.77 12 4.77Z"
      />
    </svg>
  );
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.76 14.08c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37.2 0 .4.01.57.02.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.61.17.3.76 1.25 1.63 2.03 1.12 1 2.06 1.31 2.36 1.46.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.72-.17 1.4Z" />
    </svg>
  );
}

const ACCOUNT_COPY: Record<
  LanguageCode,
  {
    subtitle: string;
    ordersDesc: string;
    wishlistDesc: string;
    addressesDesc: string;
    languageDesc: string;
    supportDesc: string;
    chatNow: string;
    addPhone: string;
    verifyEmail: string;
    emailVerified: string;
    signOutConfirm: string;
    languageUpdated: string;
  }
> = {
  en: {
    subtitle: 'Manage your orders, address, language and more.',
    ordersDesc: 'Track and manage',
    wishlistDesc: 'Your saved products',
    addressesDesc: 'Delivery locations',
    languageDesc: 'Choose your preferred language',
    supportDesc: 'Get help on WhatsApp',
    chatNow: 'Chat Now',
    addPhone: 'Add phone number',
    verifyEmail: 'Verify Email',
    emailVerified: 'Verified email',
    signOutConfirm: 'Are you sure you want to sign out?',
    languageUpdated: 'Website language updated',
  },
  bn: {
    subtitle: 'আপনার অর্ডার, ঠিকানা, ভাষা এবং অন্যান্য তথ্য পরিচালনা করুন।',
    ordersDesc: 'ট্র্যাক ও পরিচালনা',
    wishlistDesc: 'সেভ করা পণ্য',
    addressesDesc: 'ডেলিভারি ঠিকানা',
    languageDesc: 'পছন্দের ভাষা বেছে নিন',
    supportDesc: 'হোয়াটসঅ্যাপে সহায়তা নিন',
    chatNow: 'চ্যাট করুন',
    addPhone: 'ফোন নম্বর যোগ করুন',
    verifyEmail: 'ইমেইল ভেরিফাই',
    emailVerified: 'ভেরিফাইড ইমেইল',
    signOutConfirm: 'আপনি কি নিশ্চিতভাবে সাইন আউট করতে চান?',
    languageUpdated: 'ওয়েবসাইটের ভাষা আপডেট হয়েছে',
  },
  hi: {
    subtitle: 'अपने ऑर्डर, पता, भाषा और अन्य जानकारी प्रबंधित करें।',
    ordersDesc: 'ट्रैक और मैनेज',
    wishlistDesc: 'सेव किए गए प्रोडक्ट',
    addressesDesc: 'डिलीवरी के पते',
    languageDesc: 'अपनी पसंदीदा भाषा चुनें',
    supportDesc: 'व्हाट्सऐप पर मदद पाएं',
    chatNow: 'चैट करें',
    addPhone: 'फ़ोन नंबर जोड़ें',
    verifyEmail: 'ईमेल वेरिफाई',
    emailVerified: 'वेरिफाइड ईमेल',
    signOutConfirm: 'क्या आप वाकई साइन आउट करना चाहते हैं?',
    languageUpdated: 'वेबसाइट की भाषा अपडेट हो गई',
  },
};

function CompactAuthHeader({ onBack }: { onBack: () => void }) {
  return (
    <header className="sticky top-0 z-20 grid h-[50px] grid-cols-[40px_1fr_40px] items-center bg-[#FDF6FF]/92 px-3 backdrop-blur-md">
      <button
        type="button"
        onClick={onBack}
        aria-label="Go back"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EFE2FF] bg-white text-[#2B0B4E] shadow-[0_2px_8px_rgba(106,17,203,0.08)] active:scale-95"
      >
        <ArrowLeft className="h-[18px] w-[18px] stroke-[2.2]" />
      </button>

      <div className="flex items-center justify-center">
        <Link to="/" aria-label="GiftKart Home">
          <BrandLogo size="sm" />
        </Link>
      </div>

      <span className="h-9 w-9" aria-hidden="true" />
    </header>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MobileAccountAuthPages() {
  const {
    customerAccount,
    isAuthReady,
    signUpCustomer,
    signInCustomer,
    signInCustomerWithGoogle,
    sendCustomerPasswordReset,
    refreshCustomerAccount,
    updateCustomerProfile,
    signOutCustomer,
  } = useAuth();
  const { pushToast } = useToast();
  const { language, languages, setLanguage, t } = useLanguage();
  const { data: settings } = useStoreSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const officialContact = normalizeOfficialContactFields({
    supportEmail: settings?.supportEmail,
    supportPhone: settings?.supportPhone,
    contactVersion: settings?.contactVersion,
    socialLinks: settings?.socialLinks,
  });
  const officialWhatsAppUrl = officialContact.whatsappUrl;
  const accountCopy = ACCOUNT_COPY[language] ?? ACCOUNT_COPY.en;
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [customerAccount?.avatarUrl]);

  function handleWebsiteLanguageChange(nextCode: LanguageCode) {
    if (nextCode === language) return;
    setLanguage(nextCode);
    const nextOption = languages.find((item) => item.code === nextCode);
    const nextCopy = ACCOUNT_COPY[nextCode] ?? ACCOUNT_COPY.en;
    pushToast({
      title: nextOption
        ? `${nextCopy.languageUpdated}: ${nextOption.nativeName}`
        : nextCopy.languageUpdated,
      variant: 'success',
    });
  }

  const navState = location.state as {
    from?: string;
    mode?: 'login' | 'signup' | 'forgot';
    reason?: string;
  } | null;

  const queryMode = searchParams.get('mode') as AuthScreenMode | null;
  const queryTab = searchParams.get('tab');

  const initialMode: AuthScreenMode =
    queryMode === 'signup' ||
    queryMode === 'forgot' ||
    queryMode === 'login'
      ? queryMode
      : navState?.mode === 'signup'
        ? 'signup'
        : navState?.mode === 'forgot'
          ? 'forgot'
          : 'login';

  const [authMode, setAuthMode] = useState<AuthScreenMode>(initialMode);
  const [accountSubView, setAccountSubView] = useState<AccountSubView>(
    queryTab === 'language' ? 'language' : 'main'
  );
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  // Sign Up form state
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupErrors, setSignupErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginErrors, setLoginErrors] = useState<{
    email?: string;
    password?: string;
    form?: string;
  }>({});

  // Forgot Password form state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [authStatusNotice, setAuthStatusNotice] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Customer Notification & WhatsApp Preferences (persisted to Supabase customers table)
  const [orderUpdatesOn, setOrderUpdatesOn] = useState(
    customerAccount?.orderUpdatesOn !== false
  );
  const [offersOn, setOffersOn] = useState(customerAccount?.offersOn !== false);
  const [whatsappUpdatesOn, setWhatsappUpdatesOn] = useState(
    customerAccount?.whatsappUpdatesOn !== false
  );

  useEffect(() => {
    if (queryMode === 'signup' || queryMode === 'login' || queryMode === 'forgot') {
      setAuthMode(queryMode);
    } else if (navState?.mode) {
      setAuthMode(navState.mode);
    }
  }, [queryMode, navState?.mode]);

  useEffect(() => {
    if (queryTab === 'language') {
      setAccountSubView('language');
    } else if (queryTab === 'edit-profile') {
      navigate('/account/edit-profile', { replace: true });
    }
  }, [queryTab, navigate]);

  useEffect(() => {
    if (customerAccount) {
      setOrderUpdatesOn(customerAccount.orderUpdatesOn !== false);
      setOffersOn(customerAccount.offersOn !== false);
      setWhatsappUpdatesOn(customerAccount.whatsappUpdatesOn !== false);

      // Resume pending post-login destination (e.g., returning to /checkout after Google OAuth)
      try {
        const pendingTarget = getSafeInternalRedirect(
          window.sessionStorage.getItem(POST_AUTH_REDIRECT_KEY)
        );
        if (pendingTarget) {
          window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          navigate(pendingTarget, { replace: true });
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
  }, [customerAccount, navigate]);

  // Refresh live Supabase Auth verification status when opening My Account while logged in
  useEffect(() => {
    if (isAuthReady && customerAccount) {
      void refreshCustomerAccount();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthReady]);

  const isLoggedIn = Boolean(customerAccount);
  const activeProfile = customerAccount ?? {
    fullName: '',
    email: '',
    phone: '',
    defaultCity: 'Jalchak',
  };

  function handleAuthBack() {
    if (authMode === 'forgot') {
      setAuthMode('login');
      return;
    }
    if (canNavigateBackInApp()) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    const errors: { name?: string; email?: string; password?: string } = {};

    if (!signupName.trim()) {
      errors.name = isBn ? 'অনুগ্রহ করে আপনার সম্পূর্ণ নাম লিখুন।' : 'Please enter your full name.';
    }
    if (!signupEmail.trim()) {
      errors.email = isBn ? 'ইমেইল ঠিকানা প্রয়োজন।' : 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(signupEmail.trim())) {
      errors.email = isBn ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.';
    }
    if (!signupPassword.trim()) {
      errors.password = isBn ? 'অনুগ্রহ করে একটি পাসওয়ার্ড তৈরি করুন।' : 'Please create a password.';
    } else if (signupPassword.trim().length < 6) {
      errors.password = isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.';
    }

    setSignupErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      const result = await signUpCustomer({
        fullName: signupName.trim(),
        email: signupEmail.trim(),
        phone: signupPhone.trim(),
        password: signupPassword.trim(),
        defaultCity: 'Jalchak',
      });

      if (result.requiresEmailConfirmation) {
        const msg = isBn
          ? 'অ্যাকাউন্ট তৈরি হয়েছে! লগইন করার আগে অনুগ্রহ করে আপনার ইমেইলের কনফার্মেশন লিংকে ক্লিক করুন।'
          : result.message ||
            'Account created! Please check your email inbox to confirm your address before logging in.';
        setAuthStatusNotice(msg);
        pushToast({
          title: isBn ? 'ইমেইল ভেরিফিকেশন প্রয়োজন' : 'Verify Your Email',
          description: msg,
          variant: 'success',
        });
        setAuthMode('login');
        setLoginEmail(signupEmail.trim());
      } else {
        pushToast({
          title: isBn ? 'GiftKart-এ স্বাগতম!' : 'Welcome to GiftKart!',
          description: isBn
            ? 'আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে।'
            : 'Your account has been created successfully.',
          variant: 'success',
        });
        const safeTarget = getSafeInternalRedirect(navState?.from);
        if (safeTarget) {
          try {
            window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          } catch {
            // Ignore
          }
          navigate(safeTarget, { replace: true });
        }
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isBn
            ? 'অ্যাকাউন্ট তৈরি করা যায়নি। আবার চেষ্টা করুন।'
            : 'Unable to create your account. Please try again.';
      setAuthStatusNotice(message);
      pushToast({
        title: isBn ? 'সাইন-আপ ব্যর্থ' : 'Sign Up Failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    const errors: { email?: string; password?: string; form?: string } = {};

    if (!loginEmail.trim()) {
      errors.email = isBn ? 'অনুগ্রহ করে আপনার ইমেইল ঠিকানা লিখুন।' : 'Please enter your email address.';
    } else if (!EMAIL_PATTERN.test(loginEmail.trim())) {
      errors.email = isBn ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.';
    }

    if (!loginPassword.trim()) {
      errors.password = isBn ? 'অনুগ্রহ করে আপনার পাসওয়ার্ড লিখুন।' : 'Please enter your password.';
    } else if (loginPassword.trim().length < 6) {
      errors.password = isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.';
    }

    setLoginErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      await signInCustomer({
        email: loginEmail.trim(),
        password: loginPassword.trim(),
      });
      pushToast({
        title: isBn ? 'লগইন সফল হয়েছে' : 'Signed In Successfully',
        description: isBn
          ? 'GiftKart-এ আবার স্বাগতম।'
          : 'Welcome back to GiftKart.',
        variant: 'success',
      });
      const safeTarget = getSafeInternalRedirect(navState?.from);
      if (safeTarget) {
        try {
          window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        } catch {
          // Ignore
        }
        navigate(safeTarget, { replace: true });
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isBn
            ? 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।'
            : 'Invalid email or password.';
      setAuthStatusNotice(message);
      pushToast({
        title: isBn ? 'লগইন ব্যর্থ' : 'Sign In Failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleContinueWithGoogle() {
    const isBn = language === 'bn';
    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      const safeTarget = getSafeInternalRedirect(navState?.from);
      if (safeTarget) {
        try {
          window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safeTarget);
        } catch {
          // Ignore sessionStorage restrictions
        }
      }
      await signInCustomerWithGoogle();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isBn
            ? 'Google সাইন-ইন শুরু করা যায়নি।'
            : 'Unable to start Google Sign-In.';
      setAuthStatusNotice(message);
      pushToast({
        title: isBn ? 'Google সাইন-ইন ত্রুটি' : 'Google Sign-In Error',
        description: message,
        variant: 'error',
      });
      setAuthSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    const trimmed = forgotEmail.trim();
    if (!trimmed) {
      setForgotError(
        isBn
          ? 'অনুগ্রহ করে আপনার রেজিস্টার্ড ইমেইল ঠিকানা লিখুন।'
          : 'Please enter your registered email address.'
      );
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setForgotError(
        isBn
          ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid email address format.'
      );
      return;
    }
    setForgotError('');
    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      await sendCustomerPasswordReset(trimmed);
      const msg = isBn
        ? `${trimmed} ইমেইলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স চেক করুন।`
        : `Password reset link sent to ${trimmed}. Please check your inbox.`;
      setAuthStatusNotice(msg);
      pushToast({
        title: isBn ? 'রিসেট লিংক পাঠানো হয়েছে' : 'Reset Link Sent',
        description: msg,
        variant: 'success',
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isBn
            ? 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।'
            : 'Unable to send password reset email.';
      setAuthStatusNotice(message);
      pushToast({
        title: isBn ? 'ত্রুটি' : 'Reset Error',
        description: message,
        variant: 'error',
      });
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleTogglePreference(
    field: 'whatsappUpdatesOn' | 'orderUpdatesOn' | 'offersOn',
    nextValue: boolean
  ) {
    if (field === 'whatsappUpdatesOn') setWhatsappUpdatesOn(nextValue);
    if (field === 'orderUpdatesOn') setOrderUpdatesOn(nextValue);
    if (field === 'offersOn') setOffersOn(nextValue);
    try {
      await updateCustomerProfile({ [field]: nextValue });
    } catch {
      // Revert silently if offline
    }
  }

  async function handleConfirmLogout() {
    await signOutCustomer();
    setShowLogoutDialog(false);
    setAccountSubView('main');
    setAuthMode('login');
    pushToast({
      title: t('loggedOutTitle'),
      description: t('loggedOutDesc'),
      variant: 'info',
    });
  }

  // Prevent auth flicker on page refresh while auth state hydrates
  if (!isAuthReady && !queryMode) {
    return (
      <div className="min-h-[calc(100dvh-132px)] w-full bg-gradient-to-b from-[#FDF5FF] via-[#FAF0FF] to-[#F6EEFF] px-4 py-10">
        <div className="mx-auto h-40 max-w-[350px] animate-pulse rounded-[24px] bg-white/80" />
      </div>
    );
  }

  /* ==========================================================================
   * DEDICATED MOBILE LANGUAGE SELECTION VIEW (/account?tab=language)
   * Accessible from the dedicated Language option whether logged in or not
   * ======================================================================== */
  if (!isLoggedIn && queryTab === 'language') {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-clip bg-gradient-to-b from-[#FDF6FF] via-[#FAF1FF] to-[#F6EEFF] lg:hidden">
        <CompactAuthHeader
          onBack={() => {
            if (canNavigateBackInApp()) {
              navigate(-1);
            } else {
              navigate('/');
            }
          }}
        />
        <main className="mx-auto w-full max-w-[420px] px-4 py-4">
          <div className="rounded-[24px] border border-[#EFE2FF] bg-white p-5 shadow-[0_8px_24px_rgba(106,17,203,0.08)]">
            <LanguageSelector />
          </div>
        </main>
      </div>
    );
  }

  /* ==========================================================================
   * LOGGED-OUT AUTHENTICATION SCREENS (PAGES 1, 2, 3)
   * Full-screen mobile-only overlay (< 900px) with compact Back Arrow + Logo
   * ======================================================================== */
  if (!isLoggedIn) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-clip bg-gradient-to-b from-[#FDF6FF] via-[#FAF1FF] to-[#F6EEFF] lg:hidden">
        <CompactAuthHeader onBack={handleAuthBack} />

        {/* PAGE 1: CREATE NEW ACCOUNT (SIGN UP) */}
        {authMode === 'signup' && (
          <main className="mx-auto flex w-full max-w-[420px] flex-col items-center px-4 pb-6 pt-1">
            <div className="flex w-full items-center justify-center">
              <img
                src={SIGNUP_ILLUSTRATION}
                alt={t('createAccount')}
                decoding="async"
                className="h-auto w-full max-w-[138px] object-contain mix-blend-multiply min-[390px]:max-w-[156px]"
              />
            </div>

            <h1 className="mt-0.5 text-center text-[21px] font-extrabold tracking-[-0.02em] text-[#2B0B4E] min-[390px]:text-[23px]">
              {t('createAccount')}
            </h1>
            <p className="mt-1 max-w-[300px] text-center text-[12px] leading-[1.4] text-[#553F70]">
              {t('guestAccountNote')}
            </p>
            {navState?.reason === 'checkout' && (
              <div className="mt-2.5 w-full rounded-xl border border-[#FFD1E6] bg-[#FFF5FA] px-3 py-2 text-center text-[11.5px] font-bold text-[#C81E68]">
                {t('checkoutLoginNotice')}
              </div>
            )}
            {authStatusNotice && (
              <div className="mt-2.5 flex w-full items-start gap-2 rounded-xl border border-[#DFC8FF] bg-[#F6EDFF] px-3 py-2 text-left text-[11.5px] font-medium leading-[1.4] text-[#4B148C]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                <span>{authStatusNotice}</span>
              </div>
            )}

            <form
              onSubmit={(e) => void handleSignUpSubmit(e)}
              noValidate
              className="mt-3 w-full space-y-2"
            >
              {/* Full Name */}
              <div>
                <div
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    signupErrors.name ? 'border-[#FF4D8D]' : 'border-[#EDE0FF]'
                  }`}
                >
                  <User className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-signup-name"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('fullName')} <span className="text-[#FF4D8D]">*</span>
                    </label>
                    <input
                      id="gk-signup-name"
                      type="text"
                      autoComplete="name"
                      value={signupName}
                      onChange={(e) => {
                        setSignupName(e.target.value);
                        if (signupErrors.name)
                          setSignupErrors((p) => ({ ...p, name: undefined }));
                      }}
                      placeholder={t('enterFullName')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                </div>
                {signupErrors.name && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {signupErrors.name}
                  </p>
                )}
              </div>

              {/* Email Address */}
              <div>
                <div
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    signupErrors.email ? 'border-[#FF4D8D]' : 'border-[#EDE0FF]'
                  }`}
                >
                  <Mail className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-signup-email"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('emailAddress')} <span className="text-[#FF4D8D]">*</span>
                    </label>
                    <input
                      id="gk-signup-email"
                      type="email"
                      autoComplete="email"
                      value={signupEmail}
                      onChange={(e) => {
                        setSignupEmail(e.target.value);
                        if (signupErrors.email)
                          setSignupErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder={t('enterEmailAddress')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                </div>
                {signupErrors.email && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {signupErrors.email}
                  </p>
                )}
              </div>

              {/* Mobile Number (Optional — No OTP) */}
              <div>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#EDE0FF] bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15">
                  <Phone className="h-[18px] w-[18px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-signup-phone"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('phoneNumber')}{' '}
                      <span className="font-semibold text-[#7E6B95]">
                        {t('optionalTag')}
                      </span>
                    </label>
                    <input
                      id="gk-signup-phone"
                      type="tel"
                      autoComplete="tel"
                      value={signupPhone}
                      onChange={(e) => setSignupPhone(e.target.value)}
                      placeholder={t('enterMobileNumber')}
                      className="mt-0.5 w-full bg-transparent text-[13px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Password */}
              <div>
                <div
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    signupErrors.password
                      ? 'border-[#FF4D8D]'
                      : 'border-[#EDE0FF]'
                  }`}
                >
                  <Lock className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-signup-password"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('passwordLabel')} <span className="text-[#FF4D8D]">*</span>
                    </label>
                    <input
                      id="gk-signup-password"
                      type={showSignupPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={signupPassword}
                      onChange={(e) => {
                        setSignupPassword(e.target.value);
                        if (signupErrors.password)
                          setSignupErrors((p) => ({
                            ...p,
                            password: undefined,
                          }));
                      }}
                      placeholder={t('createStrongPassword')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((prev) => !prev)}
                    aria-label={
                      showSignupPassword ? 'Hide password' : 'Show password'
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6E5B85] active:bg-[#F5ECFF]"
                  >
                    {showSignupPassword ? (
                      <Eye className="h-[18px] w-[18px]" />
                    ) : (
                      <EyeOff className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
                {signupErrors.password && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {signupErrors.password}
                  </p>
                )}
              </div>

              {/* Primary Button: Create Account */}
              <button
                type="submit"
                disabled={authSubmitting}
                className="mt-1.5 flex min-h-[46px] w-full items-center justify-between rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-[14.5px] font-bold text-white shadow-[0_8px_22px_rgba(106,17,203,0.28)] transition-transform active:scale-[0.985] disabled:opacity-65"
              >
                <span className="w-5 shrink-0" aria-hidden="true" />
                <span className="flex items-center gap-2">
                  <UserPlus className="h-[18px] w-[18px] shrink-0 stroke-[2.1]" />
                  <span>{authSubmitting ? (language === 'bn' ? 'অপেক্ষা করুন...' : 'Creating...') : t('createAccount')}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 stroke-[2.3]" />
              </button>
            </form>

            {/* OR Divider */}
            <div className="my-3 flex w-full items-center gap-3">
              <span className="h-px flex-1 bg-[#E5D4FA]" />
              <span className="text-[11px] font-bold tracking-wider text-[#7A6693]">
                {t('orDivider')}
              </span>
              <span className="h-px flex-1 bg-[#E5D4FA]" />
            </div>

            {/* Continue with Google (Supabase OAuth) */}
            <button
              type="button"
              disabled={authSubmitting}
              onClick={() => void handleContinueWithGoogle()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-full border border-[#EAE0F8] bg-white px-5 text-[14px] font-bold text-[#2B0B4E] shadow-[0_4px_14px_rgba(106,17,203,0.08)] transition-transform active:scale-[0.985] disabled:opacity-65"
            >
              <GoogleOfficialLogo className="h-[18px] w-[18px] shrink-0" />
              <span>{t('continueWithGoogle')}</span>
            </button>

            {/* Existing Account Switch */}
            <p className="mt-3.5 text-center text-[12.5px] font-medium text-[#523D6D]">
              {t('alreadyHaveAccount')}{' '}
              <button
                type="button"
                onClick={() => {
                  setSignupErrors({});
                  setAuthMode('login');
                }}
                className="font-extrabold text-[#6A11CB] active:text-[#FF4D8D]"
              >
                {t('loginNow')}
              </button>
            </p>
          </main>
        )}

        {/* PAGE 2: LOGIN */}
        {authMode === 'login' && (
          <main className="mx-auto flex w-full max-w-[420px] flex-col items-center px-4 pb-6 pt-1">
            <div className="flex w-full items-center justify-center">
              <img
                src={LOGIN_ILLUSTRATION}
                alt="Login to GiftKart Illustration"
                decoding="async"
                className="h-auto w-full max-w-[162px] object-contain mix-blend-multiply min-[390px]:max-w-[180px]"
              />
            </div>

            <h1 className="mt-1 text-center text-[21px] font-extrabold tracking-[-0.02em] text-[#2B0B4E] min-[390px]:text-[23px]">
              {t('signIn')}
            </h1>
            <p className="mt-1 max-w-[300px] text-center text-[12.5px] leading-[1.4] text-[#553F70]">
              {t('signInPrompt')}
            </p>

            {navState?.reason === 'wishlist' && (
              <div className="mt-2.5 w-full rounded-xl border border-[#EBD8FF] bg-white/90 px-3 py-2 text-center text-[11.5px] font-semibold text-[#6A11CB]">
                {t('wishlistLoginNotice')}
              </div>
            )}
            {navState?.reason === 'checkout' && (
              <div className="mt-2.5 w-full rounded-xl border border-[#FFD1E6] bg-[#FFF5FA] px-3 py-2 text-center text-[11.5px] font-bold text-[#C81E68]">
                {t('checkoutLoginNotice')}
              </div>
            )}
            {authStatusNotice && (
              <div className="mt-2.5 flex w-full items-start gap-2 rounded-xl border border-[#DFC8FF] bg-[#F6EDFF] px-3 py-2 text-left text-[11.5px] font-medium leading-[1.4] text-[#4B148C]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                <span>{authStatusNotice}</span>
              </div>
            )}

            <form
              onSubmit={(e) => void handleLoginSubmit(e)}
              noValidate
              className="mt-3.5 w-full space-y-2.5"
            >
              {/* Email Address */}
              <div>
                <div
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    loginErrors.email ? 'border-[#FF4D8D]' : 'border-[#EDE0FF]'
                  }`}
                >
                  <Mail className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-login-email"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('emailAddress')}
                    </label>
                    <input
                      id="gk-login-email"
                      type="email"
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => {
                        setLoginEmail(e.target.value);
                        if (loginErrors.email)
                          setLoginErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder={t('enterEmailAddress')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                </div>
                {loginErrors.email && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {loginErrors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div>
                <div
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-[0_2px_10px_rgba(106,17,203,0.05)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    loginErrors.password
                      ? 'border-[#FF4D8D]'
                      : 'border-[#EDE0FF]'
                  }`}
                >
                  <Lock className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-login-password"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('passwordLabel')}
                    </label>
                    <input
                      id="gk-login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        if (loginErrors.password)
                          setLoginErrors((p) => ({
                            ...p,
                            password: undefined,
                          }));
                      }}
                      placeholder={t('enterPassword')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={
                      showLoginPassword ? 'Hide password' : 'Show password'
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6E5B85] active:bg-[#F5ECFF]"
                  >
                    {showLoginPassword ? (
                      <Eye className="h-[18px] w-[18px]" />
                    ) : (
                      <EyeOff className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
                {loginErrors.password && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {loginErrors.password}
                  </p>
                )}
              </div>

              {/* Forgot Password Link */}
              <div className="flex justify-end pr-1">
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(loginEmail);
                    setForgotError('');
                    setAuthStatusNotice(null);
                    setAuthMode('forgot');
                  }}
                  className="text-[12.5px] font-bold text-[#6A11CB] active:text-[#FF4D8D]"
                >
                  {t('forgotPasswordQuestion')}
                </button>
              </div>

              {/* Primary Button: Login / Sign In */}
              <button
                type="submit"
                disabled={authSubmitting}
                className="flex min-h-[46px] w-full items-center justify-between rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-[14.5px] font-bold text-white shadow-[0_8px_22px_rgba(106,17,203,0.28)] transition-transform active:scale-[0.985] disabled:opacity-65"
              >
                <span className="w-5 shrink-0" aria-hidden="true" />
                <span className="flex items-center gap-2">
                  <LogIn className="h-[18px] w-[18px] shrink-0 stroke-[2.1]" />
                  <span>{authSubmitting ? (language === 'bn' ? 'সাইন-ইন হচ্ছে...' : 'Signing In...') : t('loginOrSignIn')}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 stroke-[2.3]" />
              </button>
            </form>

            {/* OR Divider */}
            <div className="my-3 flex w-full items-center gap-3">
              <span className="h-px flex-1 bg-[#E5D4FA]" />
              <span className="text-[11px] font-bold tracking-wider text-[#7A6693]">
                {t('orDivider')}
              </span>
              <span className="h-px flex-1 bg-[#E5D4FA]" />
            </div>

            {/* Continue with Google (Supabase OAuth) */}
            <button
              type="button"
              disabled={authSubmitting}
              onClick={() => void handleContinueWithGoogle()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-full border border-[#EAE0F8] bg-white px-5 text-[14px] font-bold text-[#2B0B4E] shadow-[0_4px_14px_rgba(106,17,203,0.08)] transition-transform active:scale-[0.985] disabled:opacity-65"
            >
              <GoogleOfficialLogo className="h-[18px] w-[18px] shrink-0" />
              <span>{t('continueWithGoogle')}</span>
            </button>

            {/* Registration Link */}
            <p className="mt-3.5 text-center text-[12.5px] font-medium text-[#523D6D]">
              {t('dontHaveAccount')}{' '}
              <button
                type="button"
                onClick={() => {
                  setLoginErrors({});
                  setAuthMode('signup');
                }}
                className="font-extrabold text-[#6A11CB] active:text-[#FF4D8D]"
              >
                {t('createAccount')}
              </button>
            </p>
          </main>
        )}

        {/* PAGE 3: FORGOT PASSWORD */}
        {authMode === 'forgot' && (
          <main className="mx-auto flex w-full max-w-[420px] flex-col items-center px-4 pb-10 pt-3">
            <div className="flex w-full items-center justify-center">
              <img
                src={FORGOT_ILLUSTRATION}
                alt={t('forgotPasswordQuestion')}
                className="h-auto w-full max-w-[205px] object-contain mix-blend-multiply min-[390px]:max-w-[228px]"
              />
            </div>

            <h1 className="mt-2.5 text-center text-[24px] font-extrabold tracking-[-0.02em] text-[#2B0B4E] min-[390px]:text-[26px]">
              {t('forgotPasswordQuestion')}
            </h1>
            <p className="mt-2 max-w-[310px] text-center text-[13px] leading-[1.48] text-[#553F70]">
              {t('forgotPasswordDesc')}
            </p>

            <form
              onSubmit={handleForgotSubmit}
              noValidate
              className="mt-5 w-full space-y-3.5"
            >
              <div>
                <div
                  className={`flex items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 shadow-[0_3px_12px_rgba(106,17,203,0.06)] focus-within:border-[#6A11CB]/60 focus-within:ring-2 focus-within:ring-[#6A11CB]/15 ${
                    forgotError ? 'border-[#FF4D8D]' : 'border-[#EDE0FF]'
                  }`}
                >
                  <Mail className="h-[19px] w-[19px] shrink-0 text-[#4B148C] stroke-[1.9]" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gk-forgot-email"
                      className="block text-[11px] font-bold text-[#2B0B4E]"
                    >
                      {t('emailAddress')} <span className="text-[#FF4D8D]">*</span>
                    </label>
                    <input
                      id="gk-forgot-email"
                      type="email"
                      autoComplete="email"
                      value={forgotEmail}
                      onChange={(e) => {
                        setForgotEmail(e.target.value);
                        if (forgotError) setForgotError('');
                      }}
                      placeholder={t('enterEmailAddress')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-medium text-[#2B0B4E] placeholder:text-[#8876A0] focus:outline-none"
                    />
                  </div>
                </div>
                {forgotError && (
                  <p className="mt-1 pl-2 text-[11.5px] font-semibold text-[#E11D74]">
                    {forgotError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={authSubmitting}
                className="flex min-h-[50px] w-full items-center justify-between rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-[15px] font-bold text-white shadow-[0_8px_22px_rgba(106,17,203,0.28)] transition-transform active:scale-[0.985] disabled:opacity-65"
              >
                <span className="w-5 shrink-0" aria-hidden="true" />
                <span className="flex items-center gap-2.5">
                  <Send className="h-[18px] w-[18px] shrink-0 stroke-[2.1]" />
                  <span>{authSubmitting ? (language === 'bn' ? 'পাঠানো হচ্ছে...' : 'Sending...') : t('sendResetLink')}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 stroke-[2.3]" />
              </button>
            </form>

            {/* Backend Auth Pending Notice */}
            {authStatusNotice && (
              <div className="mt-4 flex w-full items-start gap-2.5 rounded-2xl border border-[#DFC8FF] bg-[#F6EDFF] px-3.5 py-3 text-left">
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#6A11CB]" />
                <p className="min-w-0 flex-1 text-[12px] font-medium leading-[1.45] text-[#3B1E5C]">
                  {authStatusNotice}
                </p>
              </div>
            )}

            {/* Information Card */}
            <div className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-[#E9D8FF] bg-[#F5EBFF]/90 px-4 py-3.5 text-left shadow-[0_3px_10px_rgba(106,17,203,0.05)]">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#6A11CB] shadow-xs">
                <Info className="h-[18px] w-[18px] stroke-[2.2]" />
              </div>
              <p className="text-[12px] font-medium leading-[1.45] text-[#3B1E5C]">
                {t('checkInboxInfo')}
              </p>
            </div>

            {/* Return to Login */}
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#6A11CB] active:text-[#FF4D8D]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{t('backToLogin')}</span>
            </button>
          </main>
        )}
      </div>
    );
  }

  /* ==========================================================================
   * PAGE 4: MY ACCOUNT (LOGGED-IN USER ONLY)
   * Renders inside StorefrontLayout so MobileBottomNav stays visible & Active
   * ======================================================================== */
  return (
    <div
      className={
        accountSubView === 'main'
          ? 'min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-[#F8F8FA] pb-5'
          : 'min-h-[calc(100dvh-132px)] w-full overflow-x-clip bg-[#F8F8FA] px-3 pb-5 pt-3'
      }
    >
      {/* SUB-VIEW: ACCOUNT SETTINGS */}
      {accountSubView === 'settings' && (
        <section aria-label={t('accountSettings')} className="mx-auto max-w-[420px]">
          <button
            type="button"
            onClick={() => setAccountSubView('main')}
            className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#6A11CB] shadow-[0_2px_8px_rgba(106,17,203,0.08)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" />
            <span>{t('backToMyAccount')}</span>
          </button>

          <div className="space-y-3 rounded-[24px] border border-[#EFE2FF] bg-white p-5 shadow-[0_8px_24px_rgba(106,17,203,0.08)]">
            <h1 className="text-[19px] font-extrabold text-[#2B0B4E]">
              {t('accountSettings')}
            </h1>
            <p className="text-[12px] text-[#6A5684]">
              {t('accountSettingsSubtitle')}
            </p>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between rounded-2xl border border-[#F0E4FF] bg-[#FCFAFF] px-3.5 py-3">
                <div>
                  <p className="text-[13px] font-bold text-[#2B0B4E]">
                    {t('defaultDeliveryCity')}
                  </p>
                  <p className="text-[11.5px] text-[#6A5684]">
                    Jalchak, West Bengal, India
                  </p>
                </div>
                <span className="rounded-full bg-[#F3E8FF] px-2.5 py-1 text-[11px] font-bold text-[#6A11CB]">
                  {t('activeBadge')}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[#F0E4FF] bg-[#FCFAFF] px-3.5 py-3">
                <div>
                  <p className="text-[13px] font-bold text-[#2B0B4E]">
                    {t('whatsappOrderAlerts')}
                  </p>
                  <p className="text-[11.5px] text-[#6A5684]">
                    {t('whatsappOrderAlertsDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={whatsappUpdatesOn}
                  onClick={() => void handleTogglePreference('whatsappUpdatesOn', !whatsappUpdatesOn)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${
                    whatsappUpdatesOn ? 'bg-[#6A11CB]' : 'bg-[#D8CBEB]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      whatsappUpdatesOn ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-VIEW: NOTIFICATIONS */}
      {accountSubView === 'notifications' && (
        <section aria-label={t('notificationsTitle')} className="mx-auto max-w-[420px]">
          <button
            type="button"
            onClick={() => setAccountSubView('main')}
            className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#6A11CB] shadow-[0_2px_8px_rgba(106,17,203,0.08)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" />
            <span>{t('backToMyAccount')}</span>
          </button>

          <div className="space-y-3 rounded-[24px] border border-[#EFE2FF] bg-white p-5 shadow-[0_8px_24px_rgba(106,17,203,0.08)]">
            <h1 className="text-[19px] font-extrabold text-[#2B0B4E]">
              {t('notificationsTitle')}
            </h1>
            <p className="text-[12px] text-[#6A5684]">
              {t('notificationsSubtitle')}
            </p>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between rounded-2xl border border-[#F0E4FF] bg-[#FCFAFF] px-3.5 py-3">
                <div>
                  <p className="text-[13px] font-bold text-[#2B0B4E]">
                    {t('orderDeliveryUpdates')}
                  </p>
                  <p className="text-[11.5px] text-[#6A5684]">
                    {t('orderDeliveryUpdatesDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={orderUpdatesOn}
                  onClick={() => void handleTogglePreference('orderUpdatesOn', !orderUpdatesOn)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${
                    orderUpdatesOn ? 'bg-[#6A11CB]' : 'bg-[#D8CBEB]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      orderUpdatesOn ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[#F0E4FF] bg-[#FCFAFF] px-3.5 py-3">
                <div>
                  <p className="text-[13px] font-bold text-[#2B0B4E]">
                    {t('specialGiftOffers')}
                  </p>
                  <p className="text-[11.5px] text-[#6A5684]">
                    {t('specialGiftOffersDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={offersOn}
                  onClick={() => void handleTogglePreference('offersOn', !offersOn)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${
                    offersOn ? 'bg-[#6A11CB]' : 'bg-[#D8CBEB]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      offersOn ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-VIEW: LANGUAGE */}
      {accountSubView === 'language' && (
        <section aria-label={t('language')} className="mx-auto max-w-[420px]">
          <button
            type="button"
            onClick={() => setAccountSubView('main')}
            className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#6A11CB] shadow-[0_2px_8px_rgba(106,17,203,0.08)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" />
            <span>{t('back')}</span>
          </button>

          <div className="rounded-[24px] border border-[#EFE2FF] bg-white p-5 shadow-[0_8px_24px_rgba(106,17,203,0.08)]">
            <LanguageSelector />
          </div>
        </section>
      )}

      {/* MAIN MY ACCOUNT SCREEN */}
      {accountSubView === 'main' && (
        <section aria-label={t('myAccount')} className="w-full">
          {/* Purple Account Heading Band */}
          <div className="bg-[#6A11CB] px-4 pb-[68px] pt-4 text-white">
            <div className="mx-auto max-w-[440px]">
              <h1 className="text-[23px] font-extrabold leading-tight tracking-[-0.015em] text-white">
                {t('myAccount')}
              </h1>
              <p className="mt-1 text-[13px] font-normal leading-snug text-white/90">
                {accountCopy.subtitle}
              </p>
            </div>
          </div>

          <div className="mx-auto -mt-[52px] max-w-[440px] space-y-3.5 px-4">
            {/* Layered White Profile Card */}
            <div className="rounded-[18px] border border-[#EAE6F3] bg-white px-4 py-4 shadow-[0_6px_18px_rgba(24,16,44,0.06)]">
              <div className="flex items-center gap-4">
                {/* Left Column: Circular Profile Photo */}
                <div className="flex h-[80px] w-[80px] shrink-0 items-center justify-center overflow-hidden rounded-full border-[2.5px] border-[#D8B4FE] bg-[#FAF6FF] text-[22px] font-extrabold text-[#6A11CB]">
                  {customerAccount?.avatarUrl && !avatarLoadError ? (
                    <img
                      src={customerAccount.avatarUrl}
                      alt={activeProfile.fullName}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarLoadError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{getInitials(activeProfile.fullName)}</span>
                  )}
                </div>

                {/* Right Column: Name, Email + Verified Badge, Phone, Edit Profile */}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[18px] font-extrabold leading-tight text-[#141022]">
                    {activeProfile.fullName}
                  </h2>

                  <div className="mt-1 flex min-w-0 items-center gap-1.5">
                    <p
                      title={activeProfile.email}
                      className="min-w-0 truncate text-[12.5px] font-normal leading-snug text-[#2D2640]"
                    >
                      {activeProfile.email}
                    </p>
                    {customerAccount?.emailVerified ? (
                      <span
                        title={accountCopy.emailVerified}
                        aria-label={accountCopy.emailVerified}
                        className="inline-flex shrink-0 items-center"
                      >
                        <BadgeCheck className="h-[17px] w-[17px] fill-[#1D9BF0] text-white" />
                      </span>
                    ) : (
                      <Link
                        to="/account/edit-profile"
                        className="shrink-0 whitespace-nowrap text-[11px] font-bold text-[#6A11CB] underline underline-offset-2 active:opacity-80"
                      >
                        {accountCopy.verifyEmail}
                      </Link>
                    )}
                  </div>

                  <div className="mt-0.5 text-[12.5px] leading-snug text-[#3B3350]">
                    {activeProfile.phone?.trim() ? (
                      <p className="truncate font-normal tabular-nums">
                        {activeProfile.phone.trim()}
                      </p>
                    ) : (
                      <Link
                        to="/account/edit-profile"
                        className="inline-block text-[12px] font-medium text-[#6A11CB] underline underline-offset-2 active:opacity-80"
                      >
                        {accountCopy.addPhone}
                      </Link>
                    )}
                  </div>

                  <Link
                    to="/account/edit-profile"
                    className="mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full border border-[#6A11CB]/70 bg-white px-4 py-1 text-[12.5px] font-bold text-[#6A11CB] transition-colors active:bg-[#F7F1FF]"
                  >
                    <Pencil className="h-3.5 w-3.5 stroke-[2.2]" aria-hidden="true" />
                    <span>{t('editProfile')}</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Quick Action 3-Card Row */}
            <div className="grid grid-cols-3 gap-2.5">
              {/* 1. My Orders */}
              <Link
                to="/my-orders"
                className="flex h-full flex-col items-center justify-start rounded-[16px] border border-[#EAE6F3] bg-white px-2 py-3.5 text-center shadow-[0_2px_8px_rgba(24,16,44,0.03)] transition-colors active:bg-[#FAF7FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#F2E6FF] text-[#6A11CB]">
                  <Package className="h-[22px] w-[22px] stroke-[2]" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-[12.5px] font-bold leading-tight text-[#141022]">
                  {t('myOrders')}
                </p>
                <p className="mt-1 text-[11px] leading-[1.3] text-[#645E73]">
                  {accountCopy.ordersDesc}
                </p>
              </Link>

              {/* 2. Wishlist */}
              <Link
                to="/wishlist"
                className="flex h-full flex-col items-center justify-start rounded-[16px] border border-[#EAE6F3] bg-white px-2 py-3.5 text-center shadow-[0_2px_8px_rgba(24,16,44,0.03)] transition-colors active:bg-[#FFF5F9]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#FFE8F1] text-[#FF4D8D]">
                  <Heart
                    className="h-[22px] w-[22px] fill-[#FF4D8D] text-[#FF4D8D]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2.5 text-[12.5px] font-bold leading-tight text-[#141022]">
                  {t('wishlist')}
                </p>
                <p className="mt-1 text-[11px] leading-[1.3] text-[#645E73]">
                  {accountCopy.wishlistDesc}
                </p>
              </Link>

              {/* 3. Saved Addresses */}
              <Link
                to="/addresses"
                className="flex h-full flex-col items-center justify-start rounded-[16px] border border-[#EAE6F3] bg-white px-2 py-3.5 text-center shadow-[0_2px_8px_rgba(24,16,44,0.03)] transition-colors active:bg-[#F5F9FF]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#E8F2FF] text-[#2563EB]">
                  <MapPin className="h-[22px] w-[22px] stroke-[2.1]" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-[12.5px] font-bold leading-tight text-[#141022]">
                  {t('savedAddresses')}
                </p>
                <p className="mt-1 text-[11px] leading-[1.3] text-[#645E73]">
                  {accountCopy.addressesDesc}
                </p>
              </Link>
            </div>

            {/* Website Language & Help & Support Card */}
            <div className="divide-y divide-[#EFEBF7] rounded-[16px] border border-[#EAE6F3] bg-white shadow-[0_2px_8px_rgba(24,16,44,0.03)]">
              {/* Website Language Row */}
              <div className="flex items-center gap-3 px-3.5 py-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#E6F7EE] text-[#15803D]">
                  <Languages className="h-[22px] w-[22px] stroke-[2]" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="gk-mobile-website-language"
                    className="block text-[14px] font-bold leading-tight text-[#141022]"
                  >
                    {t('appLanguage')}
                  </label>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-[#645E73]">
                    {accountCopy.languageDesc}
                  </p>
                </div>
                <div className="relative shrink-0">
                  <select
                    id="gk-mobile-website-language"
                    aria-label={t('appLanguage')}
                    value={language}
                    onChange={(e) =>
                      handleWebsiteLanguageChange(e.target.value as LanguageCode)
                    }
                    className="min-h-[38px] cursor-pointer appearance-none rounded-full border border-[#DFC7FF] bg-[#FAF5FF] pl-3.5 pr-8 text-[12.5px] font-bold text-[#6A11CB] outline-none transition-colors focus:border-[#6A11CB]"
                  >
                    {languages.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.nativeName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A11CB] stroke-[2.2]"
                  />
                </div>
              </div>

              {/* Help & Support Row */}
              <div className="flex items-center gap-3 px-3.5 py-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#FFF1E0] text-[#D97706]">
                  <Headset className="h-[22px] w-[22px] stroke-[2]" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold leading-tight text-[#141022]">
                    {t('helpSupport')}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-[#645E73]">
                    {accountCopy.supportDesc}
                  </p>
                </div>
                <a
                  href={officialWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#16A34A] px-3.5 py-1.5 text-[12px] font-bold text-white transition-colors active:bg-[#15803D]"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0" />
                  <span>{accountCopy.chatNow}</span>
                </a>
              </div>
            </div>

            {/* Full-Width Sign Out Button */}
            <button
              type="button"
              onClick={() => setShowLogoutDialog(true)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#FFEAF1] px-4 py-3 text-[14.5px] font-bold text-[#E11D64] transition-colors active:bg-[#FFDCE8]"
            >
              <LogOut className="h-[18px] w-[18px] stroke-[2.2]" aria-hidden="true" />
              <span>{t('signOut')}</span>
            </button>
          </div>
        </section>
      )}

      {/* Logout Confirmation Dialog */}
      {showLogoutDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gk-logout-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 px-5"
          onClick={() => setShowLogoutDialog(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[330px] rounded-[18px] border border-[#EAE6F3] bg-white p-5 text-center shadow-[0_16px_40px_rgba(20,16,34,0.2)]"
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#FFEAF1] text-[#E11D64]">
              <LogOut className="h-5 w-5 stroke-[2.2]" aria-hidden="true" />
            </div>
            <h2
              id="gk-logout-title"
              className="mt-3 text-[17px] font-extrabold text-[#141022]"
            >
              {t('signOut')}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#645E73]">
              {accountCopy.signOutConfirm}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowLogoutDialog(false)}
                className="min-h-[44px] rounded-[12px] border border-[#E5E0EE] bg-white text-[13.5px] font-bold text-[#2D2640] transition-colors active:bg-[#F7F6FA]"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmLogout()}
                className="min-h-[44px] rounded-[12px] bg-[#E11D64] text-[13.5px] font-bold text-white transition-colors active:bg-[#C81856]"
              >
                {t('signOut')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
