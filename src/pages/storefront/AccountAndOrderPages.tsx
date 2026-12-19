import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  Headset,
  Heart,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Package,
  PencilLine,
  Phone,
  RotateCcw,
  Save,
  Settings,
  ShoppingBag,
  Truck,
  User,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { SafeIllustration } from '../../components/ui/SafeIllustration';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { useCustomerOrders } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import type { DemoOrder } from '../../types';
import { formatDateTime, formatInr } from '../../utils/format';
import { calculateOrderPricing } from '../../utils/pricing';
import {
  canCustomerCancelOrder,
  getCustomerOrderStatusLabel,
  getOrderTimelineStepIndex,
  type CustomerOrderDisplayStatus,
} from '../../utils/storefrontHelpers';
import {
  getOrderBadgeClasses,
  getPaymentBadgeClasses,
  getStatusDisplayLabel,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import {
  AUTH_PRIMARY_BUTTON_CLASS,
  AUTH_SECONDARY_BUTTON_CLASS,
  AuthDoubleForwardIcon,
  GoogleBadgeIcon,
} from '../../components/ui/AuthActionButtons';
import { ProductImage } from '../../components/ui/ProductImage';
import { EmptyOrdersView } from '../../components/storefront/EmptyOrdersView';
import { LanguageSelector } from '../../components/storefront/LanguageSelector';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const LazyMobileOrdersPage = lazyWithRetry(() =>
  import('../../components/storefront/MobileOrdersPage').then((m) => ({
    default: m.MobileOrdersPage,
  }))
);
const LazyMobileAccountAuthPages = lazyWithRetry(() =>
  import('../../components/storefront/MobileAccountAuthPages').then((m) => ({
    default: m.MobileAccountAuthPages,
  }))
);

function AccountViewportFallback() {
  return (
    <div className="flex min-h-[50vh] w-full items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
    </div>
  );
}

const DESKTOP_LOGIN_ILLUSTRATION =
  '/assets/aistudio/Vibrant_Purple_Shopping_Bag_Scene_2fb63564.webp';
const DESKTOP_SIGNUP_ILLUSTRATION =
  '/assets/aistudio/3D_Purple_Clipboard_Registration_Icon_30307bae.webp';
const DESKTOP_FORGOT_ILLUSTRATION =
  '/assets/aistudio/Glossy_Purple_Forgot_Password_Envelope_7c26fe9d.webp';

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

type DesktopAuthMode = 'login' | 'signup' | 'forgot';
type DesktopAccountTab = 'overview' | 'edit-profile' | 'preferences' | 'language';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CustomerAccountPage() {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<AccountViewportFallback />}>
          <LazyMobileAccountAuthPages />
        </Suspense>
      </div>
    );
  }
  return <DesktopCustomerAccountPage />;
}

function DesktopCustomerAccountPage() {
  const {
    customerAccount,
    isAuthReady,
    signUpCustomer,
    signInCustomer,
    signInCustomerWithGoogle,
    sendCustomerPasswordReset,
    updateCustomerProfile,
    signOutCustomer,
  } = useAuth();
  const { wishlistIds } = useCart();
  const { pushToast } = useToast();
  const { language, languages, t } = useLanguage();
  const { data: orders } = useCustomerOrders(
    customerAccount?.id,
    customerAccount?.email
  );
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const currentLanguageLabel =
    languages.find((l) => l.code === language)?.nativeName ?? 'English';

  const navState = location.state as {
    from?: string;
    mode?: DesktopAuthMode;
    reason?: string;
  } | null;

  const queryMode = searchParams.get('mode') as DesktopAuthMode | null;
  const queryTab = searchParams.get('tab');
  const initialMode: DesktopAuthMode =
    queryMode === 'signup' || queryMode === 'forgot' || queryMode === 'login'
      ? queryMode
      : navState?.mode === 'signup'
        ? 'signup'
        : navState?.mode === 'forgot'
          ? 'forgot'
          : 'login';

  const [authMode, setAuthMode] = useState<DesktopAuthMode>(initialMode);
  const [activeTab, setActiveTab] = useState<DesktopAccountTab>(
    queryTab === 'language' ? 'language' : 'overview'
  );
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginErrors, setLoginErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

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

  // Forgot Password & Live Auth notice state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [authStatusNotice, setAuthStatusNotice] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Edit Profile & Preferences state
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [editName, setEditName] = useState(customerAccount?.fullName ?? '');
  const [editEmail, setEditEmail] = useState(customerAccount?.email ?? '');
  const [editPhone, setEditPhone] = useState(customerAccount?.phone ?? '');
  const [profileSavedNotice, setProfileSavedNotice] = useState(false);
  const [orderUpdatesOn, setOrderUpdatesOn] = useState(true);
  const [offersOn, setOffersOn] = useState(true);
  const [whatsappUpdatesOn, setWhatsappUpdatesOn] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (queryMode === 'signup' || queryMode === 'login' || queryMode === 'forgot') {
      setAuthMode(queryMode);
    } else if (navState?.mode) {
      setAuthMode(navState.mode);
    }
  }, [queryMode, navState?.mode]);

  useEffect(() => {
    if (queryTab === 'language') {
      setActiveTab('language');
    }
  }, [queryTab]);

  useEffect(() => {
    if (customerAccount) {
      setEditName(customerAccount.fullName);
      setEditEmail(customerAccount.email);
      setEditPhone(customerAccount.phone);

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

  const myOrdersCount = useMemo(() => {
    if (!customerAccount) return 0;
    return orders.filter(
      (o) =>
        o.customerAccountId === customerAccount.id ||
        o.customer.email.toLowerCase() === customerAccount.email.toLowerCase()
    ).length;
  }, [orders, customerAccount]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    const errs: { email?: string; password?: string } = {};
    if (!loginEmail.trim()) {
      errs.email = isBn
        ? 'অনুগ্রহ করে আপনার ইমেইল ঠিকানা লিখুন।'
        : 'Please enter your email address.';
    } else if (!EMAIL_PATTERN.test(loginEmail.trim())) {
      errs.email = isBn
        ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'
        : 'Please enter a valid email address.';
    }
    if (!loginPassword.trim()) {
      errs.password = isBn
        ? 'অনুগ্রহ করে আপনার পাসওয়ার্ড লিখুন।'
        : 'Please enter your password.';
    } else if (loginPassword.trim().length < 6) {
      errs.password = isBn
        ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
        : 'Password must be at least 6 characters.';
    }
    setLoginErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      await signInCustomer({
        email: loginEmail.trim(),
        password: loginPassword.trim(),
      });
      pushToast({
        title: isBn ? 'লগইন সফল হয়েছে' : 'Signed In Successfully',
        description: isBn ? 'GiftKart-এ আবার স্বাগতম।' : 'Welcome back to GiftKart.',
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

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    const errs: { name?: string; email?: string; password?: string } = {};
    if (!signupName.trim()) {
      errs.name = isBn
        ? 'অনুগ্রহ করে আপনার সম্পূর্ণ নাম লিখুন।'
        : 'Please enter your full name.';
    }
    if (!signupEmail.trim()) {
      errs.email = isBn ? 'ইমেইল ঠিকানা আবশ্যক।' : 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(signupEmail.trim())) {
      errs.email = isBn
        ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'
        : 'Please enter a valid email address.';
    }
    if (!signupPassword.trim()) {
      errs.password = isBn
        ? 'অনুগ্রহ করে একটি পাসওয়ার্ড তৈরি করুন।'
        : 'Please create a password.';
    } else if (signupPassword.trim().length < 6) {
      errs.password = isBn
        ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
        : 'Password must be at least 6 characters.';
    }
    setSignupErrors(errs);
    if (Object.keys(errs).length > 0) return;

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

  async function handleGoogleContinue() {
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
            ? 'গুগল সাইন-ইন চালু করা যায়নি।'
            : 'Unable to start Google Sign-In.';
      setAuthStatusNotice(message);
      pushToast({
        title: isBn ? 'গুগল সাইন-ইন ত্রুটি' : 'Google Sign-In Error',
        description: message,
        variant: 'error',
      });
      setAuthSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isBn = language === 'bn';
    if (!forgotEmail.trim() || !EMAIL_PATTERN.test(forgotEmail.trim())) {
      setForgotError(
        isBn
          ? 'অনুগ্রহ করে একটি সঠিক নিবন্ধিত ইমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid registered email address.'
      );
      return;
    }
    setForgotError('');
    setAuthStatusNotice(null);
    setAuthSubmitting(true);
    try {
      await sendCustomerPasswordReset(forgotEmail.trim());
      const msg = isBn
        ? 'আপনার ইমেইলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে।'
        : 'Password reset link has been sent to your email address.';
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
            ? 'রিসেট লিংক পাঠানো যায়নি। আবার চেষ্টা করুন।'
            : 'Unable to send password reset email.';
      setAuthStatusNotice(message);
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editName.trim()) return;
    try {
      await updateCustomerProfile({
        fullName: editName.trim(),
        phone: editPhone.replace(/\D/g, '').slice(-10),
        defaultCity: customerAccount?.defaultCity || 'Jalchak',
        avatarUrl: avatarPreviewUrl || customerAccount?.avatarUrl,
      });
      setProfileSavedNotice(true);
      window.setTimeout(() => setProfileSavedNotice(false), 3000);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'প্রোফাইল আপডেট ব্যর্থ' : 'Profile Update Failed',
        description: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    }
  }

  function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  const activeIllustration =
    authMode === 'signup'
      ? DESKTOP_SIGNUP_ILLUSTRATION
      : authMode === 'forgot'
        ? DESKTOP_FORGOT_ILLUSTRATION
        : DESKTOP_LOGIN_ILLUSTRATION;

  return (
    <div className="mx-auto max-w-6xl">
        {!isAuthReady ? (
          <div className="h-80 animate-pulse rounded-2xl bg-[#FAF5FF]" />
        ) : !customerAccount ? (
          /* LOGGED-OUT SPLIT AUTH EXPERIENCE */
          <div className="mx-auto grid max-w-[920px] grid-cols-12 overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white shadow-[0_14px_40px_-20px_rgba(43,11,78,0.14)]">
            {/* Left Visual Brand Column with Mobile 3D Illustrations */}
            <div className="col-span-5 flex flex-col items-center justify-center border-r border-[#F1E6FF] bg-gradient-to-b from-[#FAF5FF] via-[#FDF8FF] to-[#FFF4F9] p-9 text-center">
              <SafeIllustration
                src={activeIllustration}
                alt="GiftKart Account Illustration"
                FallbackIcon={
                  authMode === 'signup'
                    ? UserPlus
                    : authMode === 'forgot'
                      ? KeyRound
                      : LogIn
                }
                className="h-44 w-auto object-contain drop-shadow-[0_12px_22px_rgba(106,17,203,0.14)]"
                fallbackClassName="h-32 w-32"
              />
              <h2 className="mt-5 font-display text-[22px] font-extrabold tracking-tight text-[#181028]">
                {authMode === 'signup'
                  ? t('createAccount')
                  : authMode === 'forgot'
                    ? t('account')
                    : t('welcomeBack')}
              </h2>
              <p className="mt-2 max-w-[260px] text-[12.5px] leading-relaxed text-[#594A6B]">
                {t('guestAccountNote')}
              </p>

              {/* Language Switcher Accessible Before Login */}
              <LanguageSelector compact className="mt-6 w-full text-left" />
            </div>

            {/* Right Interactive Auth Form Column */}
            <div className="col-span-7 p-9">
              {navState?.reason === 'wishlist' && (
                <div className="mb-4 rounded-xl border border-[#EBD8FF] bg-[#FAF5FF] px-4 py-2.5 text-xs font-semibold text-[#6A11CB]">
                  {t('wishlistLoginNotice')}
                </div>
              )}
              {navState?.reason === 'checkout' && (
                <div className="mb-4 rounded-xl border border-[#FFD1E6] bg-[#FFF5FA] px-4 py-2.5 text-xs font-bold text-[#C81E68]">
                  {t('checkoutLoginNotice')}
                </div>
              )}

              {authMode !== 'forgot' && (
                <div className="mb-6 flex border-b border-[#EFE3FF]">
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`cursor-pointer border-b-2 pb-2.5 pr-6 text-sm font-bold transition-colors ${
                      authMode === 'login'
                        ? 'border-[#6A11CB] text-[#6A11CB]'
                        : 'border-transparent text-[#7A6894] hover:text-[#1E1035]'
                    }`}
                  >
                    {t('signIn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('signup')}
                    className={`cursor-pointer border-b-2 pb-2.5 px-6 text-sm font-bold transition-colors ${
                      authMode === 'signup'
                        ? 'border-[#6A11CB] text-[#6A11CB]'
                        : 'border-transparent text-[#7A6894] hover:text-[#1E1035]'
                    }`}
                  >
                    {t('createAccount')}
                  </button>
                </div>
              )}

              {/* LOGIN FORM */}
              {authMode === 'login' && (
                <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#2B0B4E]">
                      {t('emailAddress')}
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C75A8]" />
                      <input
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder={t('enterEmailAddress')}
                        className="h-11 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] pl-10 pr-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    {loginErrors.email && (
                      <p className="mt-1 text-xs font-semibold text-[#C81E68]">{loginErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('passwordLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthStatusNotice(null);
                          setAuthMode('forgot');
                        }}
                        className="cursor-pointer text-xs font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
                      >
                        {t('forgotPasswordQuestion')}
                      </button>
                    </div>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C75A8]" />
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder={t('enterPassword')}
                        className="h-11 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] pl-10 pr-10 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label="Toggle password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[#7A6894] hover:text-[#6A11CB]"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {loginErrors.password && (
                      <p className="mt-1 text-xs font-semibold text-[#C81E68]">{loginErrors.password}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className={`${AUTH_PRIMARY_BUTTON_CLASS} text-[14px]`}
                  >
                    <AuthDoubleForwardIcon className="h-[16px] w-[18px]" />
                    <span>{authSubmitting ? t('loading') : t('signIn')}</span>
                  </button>

                  <div className="relative my-4 flex items-center justify-center">
                    <span className="h-px flex-1 bg-[#EFE3FF]" />
                    <span className="px-3 text-[11px] font-semibold text-[#8C75A8]">
                      {t('orDivider')}
                    </span>
                    <span className="h-px flex-1 bg-[#EFE3FF]" />
                  </div>

                  {authStatusNotice && (
                    <div className="rounded-xl border border-[#DFC8FF] bg-[#F6EDFF] px-3.5 py-2.5 text-xs font-medium text-[#4B148C]">
                      {authStatusNotice}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginErrors({});
                        setAuthStatusNotice(null);
                        setAuthMode('signup');
                      }}
                      className={`${AUTH_SECONDARY_BUTTON_CLASS} text-[13.5px]`}
                    >
                      <User className="h-[18px] w-[18px] shrink-0 stroke-[2]" />
                      <span>{t('createAccount')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={authSubmitting}
                      onClick={() => void handleGoogleContinue()}
                      className={`${AUTH_PRIMARY_BUTTON_CLASS} text-[13.5px]`}
                    >
                      <GoogleBadgeIcon className="h-[22px] w-[22px]" />
                      <span>{t('continueWithGoogle')}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* SIGN UP FORM */}
              {authMode === 'signup' && (
                <form onSubmit={(e) => void handleSignUpSubmit(e)} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-[#2B0B4E]">
                      {t('fullName')} *
                    </label>
                    <input
                      type="text"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder={t('enterFullName')}
                      className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                    />
                    {signupErrors.name && (
                      <p className="mt-1 text-xs font-semibold text-[#C81E68]">{signupErrors.name}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('emailAddress')} *
                      </label>
                      <input
                        type="email"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder={t('enterEmailAddress')}
                        className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                      {signupErrors.email && (
                        <p className="mt-1 text-xs font-semibold text-[#C81E68]">{signupErrors.email}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('phoneNumber')}
                      </label>
                      <input
                        type="tel"
                        maxLength={10}
                        value={signupPhone}
                        onChange={(e) =>
                          setSignupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder={t('enterMobileNumber')}
                        className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#2B0B4E]">
                      {t('passwordLabel')} *
                    </label>
                    <div className="relative mt-1">
                      <input
                        type={showSignupPassword ? 'text' : 'password'}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder={t('createStrongPassword')}
                        className="h-10 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] pl-3.5 pr-10 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword((prev) => !prev)}
                        aria-label="Toggle password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[#7A6894]"
                      >
                        {showSignupPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {signupErrors.password && (
                      <p className="mt-1 text-xs font-semibold text-[#C81E68]">
                        {signupErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSignupErrors({});
                        setAuthStatusNotice(null);
                        setAuthMode('login');
                      }}
                      className={`${AUTH_SECONDARY_BUTTON_CLASS} text-[13.5px]`}
                    >
                      <ArrowLeft className="h-[18px] w-[18px] shrink-0 stroke-[2.2]" />
                      <span>{t('backToLogin')}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className={`${AUTH_PRIMARY_BUTTON_CLASS} text-[13.5px]`}
                    >
                      <AuthDoubleForwardIcon className="h-[16px] w-[18px]" />
                      <span>{authSubmitting ? t('loading') : t('createAccount')}</span>
                    </button>
                  </div>

                  {authStatusNotice && (
                    <div className="rounded-xl border border-[#DFC8FF] bg-[#F6EDFF] px-3.5 py-2.5 text-xs font-medium text-[#4B148C]">
                      {authStatusNotice}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={authSubmitting}
                    onClick={() => void handleGoogleContinue()}
                    className={`${AUTH_PRIMARY_BUTTON_CLASS} text-[13.5px]`}
                  >
                    <GoogleBadgeIcon className="h-[22px] w-[22px]" />
                    <span>{t('continueWithGoogle')}</span>
                  </button>
                </form>
              )}

              {/* FORGOT PASSWORD FORM */}
              {authMode === 'forgot' && (
                <div className="space-y-4">
                  <h1 className="font-display text-xl font-bold text-[#1E1035]">
                    {t('forgotPasswordQuestion')}
                  </h1>
                  <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('emailAddress')}
                      </label>
                      <input
                        type="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder={t('enterEmailAddress')}
                        className="mt-1 h-11 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] px-3.5 text-sm focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                      {forgotError && (
                        <p className="mt-1 text-xs font-semibold text-[#C81E68]">{forgotError}</p>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthStatusNotice(null);
                          setAuthMode('login');
                        }}
                        className={`${AUTH_SECONDARY_BUTTON_CLASS} text-[13.5px]`}
                      >
                        <ArrowLeft className="h-[18px] w-[18px] shrink-0 stroke-[2.2]" />
                        <span>{t('backToLogin')}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={authSubmitting}
                        className={`${AUTH_PRIMARY_BUTTON_CLASS} text-[13.5px]`}
                      >
                        <AuthDoubleForwardIcon className="h-[16px] w-[18px]" />
                        <span>{authSubmitting ? t('loading') : t('sendResetLink')}</span>
                      </button>
                    </div>
                    {authStatusNotice && (
                      <div className="rounded-xl border border-[#DFC8FF] bg-[#F6EDFF] px-3.5 py-2.5 text-xs font-medium text-[#4B148C]">
                        {authStatusNotice}
                      </div>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* LOGGED-IN 2-COLUMN DESKTOP ACCOUNT DASHBOARD */
          <div className="grid grid-cols-12 items-start gap-6">
            {/* Left Account Sidebar */}
            <aside className="col-span-4 space-y-4 rounded-2xl border border-[#EFE3FF] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]">
              <div className="flex items-center gap-3.5 border-b border-[#EFE3FF] pb-4">
                <div className="relative">
                  {avatarPreviewUrl ? (
                    <img
                      src={avatarPreviewUrl}
                      alt={customerAccount.fullName}
                      className="h-14 w-14 rounded-full object-cover ring-2 ring-[#EBD8FF]"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#6A11CB] to-[#FF4D8D] text-base font-extrabold text-white">
                      {getInitials(customerAccount.fullName)}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Update profile photo"
                    className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white bg-[#2B0B4E] text-white shadow-xs hover:bg-[#6A11CB]"
                  >
                    <Camera className="h-3 w-3" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarSelect}
                    className="sr-only"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold text-[#1E1035]">
                    {customerAccount.fullName}
                  </p>
                  <p className="truncate text-xs text-[#685782]">
                    {customerAccount.email}
                  </p>
                </div>
              </div>

              <nav aria-label="Account navigation" className="space-y-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                    activeTab === 'overview'
                      ? 'bg-[#FAF5FF] text-[#6A11CB]'
                      : 'text-[#2B0B4E] hover:bg-[#FAF8FC]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <User className="h-4 w-4" />
                    <span>{t('myAccount')}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('edit-profile')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                    activeTab === 'edit-profile'
                      ? 'bg-[#FAF5FF] text-[#6A11CB]'
                      : 'text-[#2B0B4E] hover:bg-[#FAF8FC]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <PencilLine className="h-4 w-4" />
                    <span>{t('editProfile')}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('language')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                    activeTab === 'language'
                      ? 'bg-[#FAF5FF] text-[#6A11CB]'
                      : 'text-[#2B0B4E] hover:bg-[#FAF8FC]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('appLanguage')}</span>
                  </span>
                  <span className="rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10.5px] font-bold text-[#6A11CB]">
                    {currentLanguageLabel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('preferences')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                    activeTab === 'preferences'
                      ? 'bg-[#FAF5FF] text-[#6A11CB]'
                      : 'text-[#2B0B4E] hover:bg-[#FAF8FC]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Settings className="h-4 w-4" />
                    <span>{t('accountSettings')}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>

                <div className="my-2 h-px bg-[#EFE3FF]" />

                <Link
                  to="/my-orders"
                  className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[#2B0B4E] hover:bg-[#FAF8FC] hover:text-[#6A11CB]"
                >
                  <span className="flex items-center gap-2.5">
                    <Package className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('myOrders')}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#7A6894]">
                    {myOrdersCount}
                  </span>
                </Link>

                <Link
                  to="/addresses"
                  className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[#2B0B4E] hover:bg-[#FAF8FC] hover:text-[#6A11CB]"
                >
                  <span className="flex items-center gap-2.5">
                    <MapPin className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('savedAddresses')}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#9B8AB4]" />
                </Link>

                <Link
                  to="/wishlist"
                  className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[#2B0B4E] hover:bg-[#FAF8FC] hover:text-[#6A11CB]"
                >
                  <span className="flex items-center gap-2.5">
                    <Heart className="h-4 w-4 text-[#FF4D8D]" />
                    <span>{t('wishlist')}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#7A6894]">
                    {wishlistIds.length}
                  </span>
                </Link>

                <Link
                  to="/contact"
                  className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[#2B0B4E] hover:bg-[#FAF8FC] hover:text-[#6A11CB]"
                >
                  <span className="flex items-center gap-2.5">
                    <Headset className="h-4 w-4 text-[#6A11CB]" />
                    <span>{t('helpSupport')}</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#9B8AB4]" />
                </Link>
              </nav>

              <div className="border-t border-[#EFE3FF] pt-3">
                {!confirmLogout ? (
                  <button
                    type="button"
                    onClick={() => setConfirmLogout(true)}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#FFD1E5] bg-[#FFF0F6]/70 py-2.5 text-xs font-bold text-[#C81E68] transition-colors hover:bg-[#FFF0F6]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t('signOut')}</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-[#FFD1E5] bg-[#FFF0F6]/80 p-3 text-center">
                    <p className="text-xs font-bold text-[#9D174D]">
                      {t('signOut')}?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmLogout(false)}
                        className="flex-1 cursor-pointer rounded-lg border border-[#DFD2F2] bg-white py-1.5 text-xs font-bold text-[#2B0B4E]"
                      >
                        {t('cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmLogout(false);
                          void signOutCustomer();
                        }}
                        className="flex-1 cursor-pointer rounded-lg bg-[#FF4D8D] py-1.5 text-xs font-bold text-white hover:bg-[#E03576]"
                      >
                        {t('signOut')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Right Active Content Panel */}
            <div className="col-span-8 rounded-2xl border border-[#EAE0F6] bg-white p-7">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1035]">
                      {language === 'bn'
                        ? `স্বাগতম, ${customerAccount.fullName}`
                        : `Hello, ${customerAccount.fullName}`}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#685782]">
                      {language === 'bn'
                        ? 'আপনার GiftKart প্রোফাইল, সংরক্ষিত ডেলিভারি ঠিকানা, উইশলিস্ট ও অর্ডার ইতিহাস পরিচালনা করুন।'
                        : 'Manage your GiftKart profile, saved delivery addresses, wishlist, and order history.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <Link
                      to="/my-orders"
                      className="rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] p-4 transition-all hover:border-[#6A11CB]/40"
                    >
                      <Package className="h-5 w-5 text-[#6A11CB]" />
                      <p className="mt-2 font-mono text-2xl font-extrabold text-[#1E1035]">
                        {myOrdersCount}
                      </p>
                      <p className="text-xs font-semibold text-[#685782]">
                        {language === 'bn' ? 'মোট অর্ডার' : 'Total Orders'}
                      </p>
                    </Link>

                    <Link
                      to="/wishlist"
                      className="rounded-xl border border-[#EFE3FF] bg-[#FFF5FA] p-4 transition-all hover:border-[#FF4D8D]/40"
                    >
                      <Heart className="h-5 w-5 text-[#FF4D8D]" />
                      <p className="mt-2 font-mono text-2xl font-extrabold text-[#1E1035]">
                        {wishlistIds.length}
                      </p>
                      <p className="text-xs font-semibold text-[#685782]">
                        {t('wishlist')}
                      </p>
                    </Link>

                    <Link
                      to="/addresses"
                      className="rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] p-4 transition-all hover:border-[#6A11CB]/40"
                    >
                      <MapPin className="h-5 w-5 text-[#6A11CB]" />
                      <p className="mt-2 text-sm font-extrabold text-[#1E1035]">
                        {t('savedAddresses')}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-[#685782]">
                        {language === 'bn'
                          ? 'ডেলিভারির তথ্য পরিচালনা করুন →'
                          : 'Manage delivery details →'}
                      </p>
                    </Link>
                  </div>

                  <div className="rounded-xl border border-[#EFE3FF] bg-[#FCFAFF] p-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-extrabold text-[#1E1035]">
                        {t('profileDetails')}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('edit-profile')}
                        className="cursor-pointer text-xs font-bold text-[#6A11CB] hover:underline"
                      >
                        {t('editProfile')}
                      </button>
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-4 text-xs">
                      <div>
                        <dt className="text-[#7A6894]">{t('fullName')}</dt>
                        <dd className="mt-0.5 font-bold text-[#1E1035]">
                          {customerAccount.fullName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#7A6894]">{t('emailAddress')}</dt>
                        <dd className="mt-0.5 truncate font-bold text-[#1E1035]">
                          {customerAccount.email}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#7A6894]">{t('phoneNumber')}</dt>
                        <dd className="mt-0.5 font-mono font-bold text-[#1E1035]">
                          {customerAccount.phone ||
                            (language === 'bn' ? 'যোগ করা হয়নি' : 'Not added')}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              )}

              {activeTab === 'edit-profile' && (
                <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
                  <div>
                    <h1 className="font-display text-xl font-bold text-[#1E1035]">
                      {t('editProfile')}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#685782]">
                      {t('editProfileSubtitle')}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('fullName')}
                      </label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm focus:border-[#6A11CB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('emailAddress')}
                      </label>
                      <input
                        type="email"
                        required
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm focus:border-[#6A11CB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#2B0B4E]">
                        {t('phoneNumber')}
                      </label>
                      <div className="relative mt-1">
                        <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C75A8]" />
                        <input
                          type="tel"
                          maxLength={10}
                          value={editPhone}
                          onChange={(e) =>
                            setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          className="h-10 w-full rounded-xl border border-[#DFD2F2] bg-white pl-9 pr-3.5 text-sm focus:border-[#6A11CB] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {profileSavedNotice && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                      <Check className="h-4 w-4" />
                      {t('profileUpdatedDesc')}
                    </p>
                  )}

                  <div className="pt-1">
                    <button
                      type="submit"
                      className={`${AUTH_PRIMARY_BUTTON_CLASS} sm:w-auto sm:px-6 text-[14px]`}
                    >
                      <Save className="h-[17px] w-[17px] shrink-0 stroke-[2.2]" aria-hidden="true" />
                      <span>{t('saveChanges')}</span>
                    </button>
                  </div>
                </form>
              )}

              {activeTab === 'preferences' && (
                <div className="space-y-4">
                  <div>
                    <h1 className="font-display text-xl font-bold text-[#1E1035]">
                      {t('accountSettings')}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#685782]">
                      {t('notificationsSubtitle')}
                    </p>
                  </div>

                  <div className="divide-y divide-[#EFE3FF] rounded-xl border border-[#EFE3FF]">
                    {[
                      {
                        label: t('orderDeliveryUpdates'),
                        desc: t('orderDeliveryUpdatesDesc'),
                        checked: orderUpdatesOn,
                        onToggle: () => setOrderUpdatesOn((v) => !v),
                      },
                      {
                        label: t('whatsappOrderAlerts'),
                        desc: t('whatsappOrderAlertsDesc'),
                        checked: whatsappUpdatesOn,
                        onToggle: () => setWhatsappUpdatesOn((v) => !v),
                      },
                      {
                        label: t('specialGiftOffers'),
                        desc: t('specialGiftOffersDesc'),
                        checked: offersOn,
                        onToggle: () => setOffersOn((v) => !v),
                      },
                    ].map((pref) => (
                      <label
                        key={pref.label}
                        className="flex cursor-pointer items-center justify-between gap-4 p-4"
                      >
                        <div className="flex items-start gap-3">
                          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                          <div>
                            <p className="text-sm font-bold text-[#1E1035]">
                              {pref.label}
                            </p>
                            <p className="text-xs text-[#685782]">{pref.desc}</p>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={pref.checked}
                          onChange={pref.onToggle}
                          className="h-4 w-4 shrink-0 accent-[#6A11CB]"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'language' && (
                <div className="space-y-4">
                  <LanguageSelector />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
  );
}

const ORDER_FILTER_TABS: Array<'All' | CustomerOrderDisplayStatus> = [
  'All',
  'Order Placed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const PROGRESS_STAGES = ['Order Placed', 'Processing', 'Shipped', 'Delivered'] as const;

export function MyOrdersPage() {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<AccountViewportFallback />}>
          <LazyMobileOrdersPage />
        </Suspense>
      </div>
    );
  }
  return <DesktopMyOrdersPage />;
}

function DesktopMyOrdersPage() {
  const { customerAccount, isAuthReady } = useAuth();
  const { data: orders } = useCustomerOrders(
    customerAccount?.id,
    customerAccount?.email
  );
  const { addToCart } = useCart();
  const {
    language,
    t,
    localizeEntity,
    translateOrderStatus,
    translatePaymentStatus,
    translatePaymentMethod,
    translatePlace,
    formatDate,
  } = useLanguage();
  const navigate = useNavigate();

  const [activeFilter, setActiveFilter] = useState<'All' | CustomerOrderDisplayStatus>(
    'All'
  );
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const customerOrders = useMemo(() => {
    if (!customerAccount) return [];
    return orders;
  }, [orders, customerAccount]);

  const countsByStatus = useMemo(() => {
    const counts: Record<string, number> = { All: customerOrders.length };
    for (const order of customerOrders) {
      const label = getCustomerOrderStatusLabel(order.fulfillmentStatus);
      counts[label] = (counts[label] ?? 0) + 1;
    }
    return counts;
  }, [customerOrders]);

  const filteredOrders = useMemo(() => {
    if (activeFilter === 'All') return customerOrders;
    return customerOrders.filter(
      (order) => getCustomerOrderStatusLabel(order.fulfillmentStatus) === activeFilter
    );
  }, [customerOrders, activeFilter]);

  async function handleConfirmCancel(order: DemoOrder) {
    if (!canCustomerCancelOrder(order.fulfillmentStatus) || cancellingId) return;
    setCancellingId(order.id);
    setCancelError(null);
    try {
      await services.orders.cancelOrderByCustomer(order.id);
      setConfirmCancelId(null);
    } catch (err) {
      setCancelError(
        err instanceof Error
          ? err.message
          : 'Cancellation is unavailable once processing has started.'
      );
    } finally {
      setCancellingId(null);
    }
  }

  async function handleReorder(order: DemoOrder) {
    if (reorderingOrderId) return;
    setReorderingOrderId(order.id);
    try {
      const uniqueIds = Array.from(
        new Set(order.items.map((line) => line.productId).filter(Boolean))
      );
      const fetched = await Promise.all(
        uniqueIds.map((id) => services.catalog.getProductById(id).catch(() => null))
      );
      const byId = new Map(
        fetched.filter((p): p is NonNullable<typeof p> => Boolean(p)).map((p) => [p.id, p])
      );
      for (const line of order.items) {
        const matched = byId.get(line.productId);
        if (matched && matched.stockCount > 0) {
          addToCart(matched, {
            quantity: line.quantity,
            selectedVariants: line.selectedVariants,
            personalizationDetails: line.personalizationDetails,
          });
        }
      }
      navigate('/cart');
    } finally {
      setReorderingOrderId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
        {!isAuthReady ? (
          <div className="h-72 animate-pulse rounded-2xl bg-[#FAF5FF]" />
        ) : customerOrders.length === 0 ? (
          /* EMPTY ORDERS STATE (Shown for both logged-out visitors and customers with 0 orders) */
          <div className="mx-auto flex min-h-[480px] max-w-2xl items-center justify-center rounded-2xl border border-[#EAE0F6] bg-white px-6 py-8">
            <EmptyOrdersView />
          </div>
        ) : (
          /* LOGGED-IN ORDERS DASHBOARD */
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE5FA] pb-5">
              <div>
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
                >
                  <Link to="/" className="transition-colors hover:text-[#6A11CB]">
                    {t('home')}
                  </Link>
                  <span>/</span>
                  <span className="font-semibold text-[#2B0B4E]">{t('myOrders')}</span>
                </nav>
                <h1 className="mt-1.5 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[#181028]">
                  {t('myOrders')}
                </h1>
                <p className="mt-0.5 text-[13px] font-medium text-[#685782]">
                  {t('noOrdersDesc')}
                </p>
              </div>
              <Link
                to="/shop"
                className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-[#E6D6FC] bg-[#FAF5FF] px-4 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB]/40 hover:bg-[#F1E4FF]"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>{t('continueShopping')}</span>
              </Link>
            </div>

            {/* Status Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter orders by status"
              className="flex flex-wrap items-center gap-2 border-b border-[#EFE5FA] pb-4"
            >
              {ORDER_FILTER_TABS.map((tab) => {
                const active = activeFilter === tab;
                const count = countsByStatus[tab] ?? 0;
                const tabLabel =
                  tab === 'All'
                    ? t('allOrders')
                    : tab === 'Order Placed'
                      ? t('stepOrderPlaced')
                      : tab === 'Processing'
                        ? t('stepProcessing')
                        : tab === 'Shipped'
                          ? t('stepShippedDispatch')
                          : tab === 'Delivered'
                            ? t('stepDelivered')
                            : t('statusCancelled');
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveFilter(tab)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[#6A11CB] text-white'
                        : 'border border-[#EAE0F6] bg-white text-[#4B3963] hover:border-[#6A11CB]/40 hover:text-[#6A11CB]'
                    }`}
                  >
                    <span>{tabLabel}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[#FAF5FF] text-[#6A11CB]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {cancelError && (
              <div className="rounded-xl border border-[#FFD1E5] bg-[#FFF0F6] px-4 py-2.5 text-xs font-semibold text-[#C81E68]">
                {cancelError}
              </div>
            )}

            {filteredOrders.length === 0 ? (
              <EmptyState
                title={t('noOrdersYet')}
                description={t('noOrdersDesc')}
                icon={<Package className="h-5 w-5" />}
                action={
                  activeFilter === 'All' ? (
                    <Link to="/shop">
                      <Button size="sm">{t('shopNow')}</Button>
                    </Link>
                  ) : (
                    <Button size="sm" onClick={() => setActiveFilter('All')}>
                      {t('allOrders')}
                    </Button>
                  )
                }
              />
            ) : (
              <div className="space-y-4">
                {filteredOrders.map((order) => {
                  const statusLabel = getCustomerOrderStatusLabel(
                    order.fulfillmentStatus
                  );
                  const exactStatusLabel = getStatusDisplayLabel(order.fulfillmentStatus);
                  const badgeClass = getOrderBadgeClasses(order.fulfillmentStatus);
                  const paymentStatus = normalizePaymentStatus(order);
                  const stepIdx = getOrderTimelineStepIndex(order.fulfillmentStatus);
                  const cancellable = canCustomerCancelOrder(order.fulfillmentStatus);
                  const primaryItem = order.items[0];
                  const totalQty = order.items.reduce((s, i) => s + i.quantity, 0);

                  return (
                    <article
                      key={order.id}
                      className="overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]"
                    >
                      {/* Top Metadata Row */}
                      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F3EAFF] bg-[#FCFAFF] px-5 py-3 text-xs">
                        <div className="flex flex-wrap items-center gap-6">
                          <div>
                            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7A6894]">
                              {t('orderNumber')}
                            </p>
                            <p className="font-mono font-extrabold text-[#6A11CB]">
                              {order.orderNumber}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7A6894]">
                              {t('orderDate')}
                            </p>
                            <p className="font-semibold text-[#1E1035]">
                              {language === 'bn'
                                ? formatDate(order.createdAt, {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : formatDateTime(order.createdAt)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7A6894]">
                              {t('paymentMethod')}
                            </p>
                            <p className="font-bold text-[#1E1035]">
                              {translatePaymentMethod(
                                order.paymentMethod || 'Cash on Delivery (COD)'
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7A6894]">
                              {t('total')}
                            </p>
                            {(() => {
                              const orderPricing = calculateOrderPricing(order);
                              return (
                                <div className="flex flex-wrap items-baseline gap-1.5">
                                  {orderPricing.hasProductDiscount && (
                                    <span className="font-mono text-xs tabular-nums text-[#8E8899] line-through">
                                      {formatInr(orderPricing.originalSubtotalInr)}
                                    </span>
                                  )}
                                  <p className="font-mono font-extrabold tabular-nums text-[#1E1035]">
                                    {formatInr(orderPricing.grandTotalInr)}
                                  </p>
                                  {orderPricing.hasAnyDiscount && (
                                    <span className="text-[11px] font-bold text-emerald-700">
                                      (Saved {formatInr(orderPricing.totalDiscountInr)}
                                      {orderPricing.totalDiscountPercent > 0
                                        ? ` · ${orderPricing.totalDiscountPercent}%`
                                        : ''}
                                      )
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold ${getPaymentBadgeClasses(
                              paymentStatus
                            )}`}
                          >
                            {translatePaymentStatus(paymentStatus)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${badgeClass}`}
                          >
                            {translateOrderStatus(exactStatusLabel)}
                          </span>
                        </div>
                      </div>

                      {/* Body: Product Preview + 4-Step Live Progress Stepper */}
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-5">
                          <div className="flex items-start gap-4">
                            {primaryItem && (
                              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EFE3FF] bg-[#FAF6FF]">
                                <ProductImage
                                  src={primaryItem.imageSnapshot}
                                  alt={primaryItem.productNameSnapshot}
                                  aspectClass="aspect-square"
                                />
                              </div>
                            )}
                            <div>
                              <p className="text-sm font-extrabold text-[#1E1035]">
                                {primaryItem
                                  ? localizeEntity(primaryItem.productNameSnapshot, 'name')
                                  : language === 'bn'
                                    ? 'GiftKart অর্ডার'
                                    : 'GiftKart Order'}
                                {order.items.length > 1 && (
                                  <span className="ml-1.5 text-xs font-semibold text-[#6A11CB]">
                                    +{order.items.length - 1} {t('moreItems')}{' '}
                                    {order.items.length - 1 === 1 ? t('item') : t('items')}
                                  </span>
                                )}
                              </p>
                              <p className="mt-0.5 text-xs text-[#685782]">
                                {t('qtyShort')}: {totalQty} ·{' '}
                                {language === 'bn' ? 'ডেলিভারি' : 'Delivering to'}{' '}
                                <span className="font-semibold text-[#2B0B4E]">
                                  {order.customer.fullName},{' '}
                                  {translatePlace(order.customer.city)} -{' '}
                                  {order.customer.pincode}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            {statusLabel === 'Delivered' && (
                              <button
                                type="button"
                                disabled={reorderingOrderId === order.id}
                                onClick={() => void handleReorder(order)}
                                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD2F2] bg-[#FAF6FF] px-3.5 text-xs font-bold text-[#6A11CB] hover:bg-[#F1E4FF] disabled:opacity-60"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>
                                  {reorderingOrderId === order.id
                                    ? t('loading')
                                    : t('reorder')}
                                </span>
                              </button>
                            )}
                            <Link
                              to={`/order/${order.orderNumber}`}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#DFD2F2] bg-white px-3.5 text-xs font-bold text-[#1E1035] transition-colors hover:border-[#6A11CB] hover:text-[#6A11CB]"
                            >
                              <span>{t('viewOrderDetails')}</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>

                        {/* 4-Step Live Horizontal Progress Stepper */}
                        {statusLabel !== 'Cancelled' ? (
                          <div className="mt-5 border-t border-[#F3EAFF] pt-4">
                            <ol className="grid grid-cols-4 gap-2">
                              {PROGRESS_STAGES.map((stage, idx) => {
                                const done = stepIdx >= idx;
                                return (
                                  <li key={stage} className="flex items-center gap-2">
                                    <span
                                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                        done
                                          ? 'bg-[#6A11CB] text-white'
                                          : 'border border-[#DFD2F2] bg-[#FAF8FC] text-[#9B8AB4]'
                                      }`}
                                    >
                                      {done ? (
                                        <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                                      ) : (
                                        idx + 1
                                      )}
                                    </span>
                                    <span
                                      className={`text-xs font-bold ${
                                        done ? 'text-[#1E1035]' : 'text-[#9B8AB4]'
                                      }`}
                                    >
                                      {translateOrderStatus(stage)}
                                    </span>
                                    {idx < PROGRESS_STAGES.length - 1 && (
                                      <span
                                        className={`h-0.5 flex-1 rounded-full ${
                                          stepIdx > idx ? 'bg-[#6A11CB]' : 'bg-[#EFE3FF]'
                                        }`}
                                      />
                                    )}
                                  </li>
                                );
                              })}
                            </ol>
                          </div>
                        ) : (
                          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#FFD1E5] bg-[#FFF0F6]/80 px-3.5 py-2 text-xs font-semibold text-[#C81E68]">
                            <XCircle className="h-4 w-4 shrink-0" />
                            <span>{t('orderCancelled')}</span>
                          </div>
                        )}

                        {/* Strict Pre-Processing Cancellation Row */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F3EAFF] pt-3.5 text-xs">
                          {cancellable ? (
                            confirmCancelId === order.id ? (
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-bold text-[#9D174D]">
                                  {t('cancelOrder')}?
                                </span>
                                <button
                                  type="button"
                                  disabled={cancellingId === order.id}
                                  onClick={() => void handleConfirmCancel(order)}
                                  className="cursor-pointer rounded-lg bg-[#FF4D8D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#E03576] disabled:opacity-50"
                                >
                                  {cancellingId === order.id
                                    ? t('loading')
                                    : t('cancelOrder')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(null)}
                                  className="cursor-pointer rounded-lg border border-[#DFD2F2] bg-white px-3 py-1.5 text-xs font-bold text-[#2B0B4E]"
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(order.id)}
                                  className="cursor-pointer rounded-lg border border-[#FFD1E5] bg-[#FFF0F6]/70 px-3 py-1.5 text-xs font-bold text-[#C81E68] transition-colors hover:bg-[#FFF0F6]"
                                >
                                  {t('cancelOrder')}
                                </button>
                                <span className="text-[11px] text-[#7A6894]">
                                  {t('canCancelBeforeProcessing')}
                                </span>
                              </div>
                            )
                          ) : statusLabel === 'Processing' ||
                            statusLabel === 'Shipped' ? (
                            <span className="text-xs font-medium text-[#685782]">
                              {t('processingCancelBlocked')}
                            </span>
                          ) : (
                            <span />
                          )}

                          <Link
                            to="/contact"
                            className="font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
                          >
                            {t('needHelp')}
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
  );
}
