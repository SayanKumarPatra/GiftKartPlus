import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Send,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  isSupabaseConfigured,
  removeOldCustomerAvatar,
  uploadImageToSupabaseStorage,
  validateAvatarImageFile,
} from '../../lib/supabase';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFriendlyNetworkOrAuthError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message || fallback;
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg)) {
    return 'Network error: Save operation failed. Please check your internet connection and try again.';
  }
  return msg;
}

/**
 * Dedicated Mobile Edit Profile Page (/account/edit-profile)
 * - Strictly scoped to Mobile viewports (< lg); Desktop redirects safely to /account without altering Desktop layout
 * - Preserves existing GiftKart Header & Mobile Bottom Navigation via StorefrontLayout
 * - Compact circular profile photo with Supabase Storage upload & file validation
 * - Editable Full Name & Optional Phone Number (no OTP)
 * - Supabase Magic Link Email Verification + Immutable Verified Email Lock
 */
export function MobileEditProfilePage() {
  const {
    customerAccount,
    isAuthReady,
    updateCustomerProfile,
    sendCustomerEmailVerification,
    refreshCustomerAccount,
  } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Form fields
  const [fullName, setFullName] = useState(customerAccount?.fullName ?? '');
  const [phone, setPhone] = useState(customerAccount?.phone ?? '');
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(
    customerAccount?.avatarUrl ?? null
  );
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Submission & verification state
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState<'idle' | 'uploading' | 'saving'>('idle');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Magic Link verification state
  const [sendingVerification, setSendingVerification] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [verificationSentMessage, setVerificationSentMessage] = useState<string | null>(null);
  const [verificationLinkExpired, setVerificationLinkExpired] = useState(false);
  const [verificationBanner, setVerificationBanner] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Refs for input focus, file picker, object URL cleanup, and duplicate-request prevention
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectPreviewUrlRef = useRef<string | null>(null);
  const saveInFlightRef = useRef(false);
  const verifyInFlightRef = useRef(false);

  // Guard 1: Redirect unauthenticated visitors immediately to Login
  useEffect(() => {
    if (!isAuthReady) return;
    if (!customerAccount) {
      navigate('/account', {
        replace: true,
        state: {
          from: '/account/edit-profile',
          mode: 'login',
        },
      });
    }
  }, [isAuthReady, customerAccount, navigate]);

  // Guard 2: Desktop viewport safety — keep Desktop layout completely unchanged
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      navigate('/account', { replace: true });
    }
  }, [navigate]);

  // Sync local form fields when authenticated profile hydrates/updates
  useEffect(() => {
    if (!customerAccount) return;
    setFullName(customerAccount.fullName);
    setPhone(customerAccount.phone);
    if (!pendingAvatarFile) {
      setAvatarPreviewUrl(customerAccount.avatarUrl ?? null);
    }
  }, [customerAccount, pendingAvatarFile]);

  // Revoke temporary blob preview URLs cleanly
  useEffect(() => {
    return () => {
      if (objectPreviewUrlRef.current) {
        URL.revokeObjectURL(objectPreviewUrlRef.current);
        objectPreviewUrlRef.current = null;
      }
    };
  }, []);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  // Inspect Magic Link callback status (verified=1 OR expired/invalid link errors in hash/search)
  useEffect(() => {
    if (!isAuthReady) return;
    const hashRaw = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
    const hashParams = new URLSearchParams(hashRaw);

    const errCode = searchParams.get('error_code') || hashParams.get('error_code') || '';
    const errParam = searchParams.get('error') || hashParams.get('error') || '';
    const errDesc =
      searchParams.get('error_description') || hashParams.get('error_description') || '';

    if (
      errCode === 'otp_expired' ||
      errParam === 'access_denied' ||
      /expired|invalid/i.test(errDesc)
    ) {
      setVerificationLinkExpired(true);
      setVerificationSentMessage(null);
      setFormError(null);
    }

    const returnedVerified = searchParams.get('verified') === '1';
    if (returnedVerified || hashParams.has('access_token')) {
      void refreshCustomerAccount().then((fresh) => {
        if (fresh?.emailVerified) {
          setVerificationBanner('Your email address has been verified successfully.');
          setVerificationLinkExpired(false);
          setVerificationSentMessage(null);
          pushToast({
            title: 'Email Verified',
            description: 'Your email is now verified and secured.',
            variant: 'success',
          });
        }
      });
      if (returnedVerified) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('verified');
        setSearchParams(nextParams, { replace: true });
      }
    } else if (customerAccount) {
      // Quietly confirm live email verification status from Supabase Auth on entry
      void refreshCustomerAccount();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthReady]);

  function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same image triggers onChange
    e.target.value = '';
    if (!file) return;

    const validationErr = validateAvatarImageFile(file);
    if (validationErr) {
      setAvatarError(validationErr);
      pushToast({
        title: 'Invalid Photo',
        description: validationErr,
        variant: 'error',
      });
      return;
    }

    setAvatarError(null);
    setFormError(null);
    setFormSuccess(null);

    if (objectPreviewUrlRef.current) {
      URL.revokeObjectURL(objectPreviewUrlRef.current);
    }
    const blobUrl = URL.createObjectURL(file);
    objectPreviewUrlRef.current = blobUrl;
    setPendingAvatarFile(file);
    setAvatarPreviewUrl(blobUrl);
  }

  async function handleSendVerificationEmail() {
    if (!customerAccount || customerAccount.emailVerified) return;
    if (verifyInFlightRef.current || sendingVerification || resendCooldownSec > 0) return;

    verifyInFlightRef.current = true;
    setSendingVerification(true);
    setFormError(null);
    setVerificationLinkExpired(false);

    try {
      await sendCustomerEmailVerification('/account/edit-profile?verified=1');
      setResendCooldownSec(60);
      const notice = `Verification Magic Link sent to ${customerAccount.email}. Open your inbox and tap the link to verify.`;
      setVerificationSentMessage(notice);
      pushToast({
        title: 'Verification Link Sent',
        description: 'Please check your email inbox and open the verification link.',
        variant: 'success',
      });
    } catch (err) {
      const msg = getFriendlyNetworkOrAuthError(
        err,
        'Could not send verification email. Please try again.'
      );
      setFormError(msg);
      pushToast({
        title: 'Verification Error',
        description: msg,
        variant: 'error',
      });
    } finally {
      verifyInFlightRef.current = false;
      setSendingVerification(false);
    }
  }

  async function handleRefreshVerificationStatus() {
    if (refreshingStatus) return;
    setRefreshingStatus(true);
    try {
      const fresh = await refreshCustomerAccount();
      if (fresh?.emailVerified) {
        setVerificationBanner('Your email address is verified.');
        setVerificationSentMessage(null);
        setVerificationLinkExpired(false);
        pushToast({
          title: 'Email Verified',
          description: 'Your email verification status has been updated.',
          variant: 'success',
        });
      } else {
        pushToast({
          title: 'Still Pending',
          description: 'Please open the Magic Link in your email inbox first, then try again.',
          variant: 'info',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Refresh Failed',
        description: getFriendlyNetworkOrAuthError(err, 'Unable to check verification status.'),
        variant: 'error',
      });
    } finally {
      setRefreshingStatus(false);
    }
  }

  async function handleSaveChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!customerAccount) return;
    if (saveInFlightRef.current || saving) return;

    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setFormError('Please enter your full name.');
      nameInputRef.current?.focus();
      return;
    }

    if (trimmedPhone) {
      const digitsOnly = trimmedPhone.replace(/\D/g, '');
      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        setFormError('Please enter a valid phone number or leave it blank.');
        phoneInputRef.current?.focus();
        return;
      }
    }

    saveInFlightRef.current = true;
    setSaving(true);
    setFormError(null);
    setFormSuccess(null);
    setAvatarError(null);

    const previousAvatarUrl = customerAccount.avatarUrl;
    let nextAvatarUrl: string | undefined = customerAccount.avatarUrl;

    try {
      if (pendingAvatarFile) {
        const validationErr = validateAvatarImageFile(pendingAvatarFile);
        if (validationErr) {
          throw new Error(validationErr);
        }
        if (!isSupabaseConfigured()) {
          throw new Error('Supabase Storage is not configured for photo uploads.');
        }

        setSavingStage('uploading');
        nextAvatarUrl = await uploadImageToSupabaseStorage(
          'avatars',
          pendingAvatarFile,
          customerAccount.id
        );
      }

      setSavingStage('saving');
      const updated = await updateCustomerProfile({
        fullName: trimmedName,
        phone: trimmedPhone,
        defaultCity: customerAccount.defaultCity || 'Jalchak',
        ...(nextAvatarUrl !== undefined ? { avatarUrl: nextAvatarUrl } : {}),
      });

      // Clean up temporary blob preview and best-effort remove previous avatar owned by this user
      if (pendingAvatarFile && nextAvatarUrl && nextAvatarUrl !== previousAvatarUrl) {
        if (objectPreviewUrlRef.current) {
          URL.revokeObjectURL(objectPreviewUrlRef.current);
          objectPreviewUrlRef.current = null;
        }
        setPendingAvatarFile(null);
        setAvatarPreviewUrl(updated.avatarUrl ?? nextAvatarUrl);
        if (previousAvatarUrl) {
          void removeOldCustomerAvatar(previousAvatarUrl, customerAccount.id);
        }
      }

      setFormSuccess('Your profile has been updated successfully.');
      pushToast({
        title: 'Profile Saved',
        description: 'Your personal details have been updated.',
        variant: 'success',
      });
    } catch (err) {
      const message = getFriendlyNetworkOrAuthError(
        err,
        'Unable to save profile changes. Please try again.'
      );
      setFormError(message);
      pushToast({
        title: 'Save Failed',
        description: message,
        variant: 'error',
      });
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
      setSavingStage('idle');
    }
  }

  if (!isAuthReady) {
    return (
      <div className="-mx-3.5 -my-4 min-h-[calc(100dvh-132px)] bg-gradient-to-b from-[#FCE8F6] via-[#F9EEFF] to-[#F4EAFF] px-4 py-6 sm:-mx-6 sm:-my-5 lg:hidden">
        <div className="mx-auto max-w-[420px] space-y-3">
          <div className="h-9 w-36 animate-pulse rounded-full bg-white/80" />
          <div className="h-[440px] animate-pulse rounded-[26px] bg-white/85" />
        </div>
      </div>
    );
  }

  if (!customerAccount) {
    return null;
  }

  const isEmailVerified = Boolean(customerAccount.emailVerified);

  return (
    <div className="-mx-3.5 -my-4 min-h-[calc(100dvh-132px)] overflow-x-clip bg-gradient-to-b from-[#FCE8F6] via-[#F9EEFF] to-[#F4EAFF] px-3.5 pb-6 pt-3 sm:-mx-6 sm:-my-5 lg:hidden">
      <section aria-label="Edit Profile" className="mx-auto w-full max-w-[420px]">
        {/* 2. Back to My Account */}
        <Link
          to="/account"
          className="mb-3 inline-flex min-h-[38px] items-center gap-2 rounded-full border border-white/90 bg-white/95 px-4 py-1.5 text-[13px] font-extrabold text-[#6A11CB] shadow-[0_4px_14px_rgba(106,17,203,0.1)] backdrop-blur-sm transition-transform active:scale-95"
        >
          <ArrowLeft className="h-4 w-4 shrink-0 stroke-[2.4]" aria-hidden="true" />
          <span>Back to My Account</span>
        </Link>

        {/* Main Premium Glass Card */}
        <div className="rounded-[26px] border border-white/90 bg-white/92 px-4 pb-5 pt-4.5 shadow-[0_14px_34px_-10px_rgba(106,17,203,0.14)] backdrop-blur-md">
          {/* 3. Edit Profile Heading & 4. Short Description */}
          <h1 className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-[#1E0A3C]">
            Edit Profile
          </h1>
          <p className="mt-1 text-[12.5px] font-medium leading-[1.4] text-[#5B4778]">
            Update your personal details and account information.
          </p>

          {/* 5. Compact Circular Profile Photo & 6. Change Profile Photo */}
          <div className="mt-4 flex flex-col items-center">
            <div className="relative">
              <div className="flex h-[88px] w-[88px] items-center justify-center overflow-hidden rounded-full border-[3px] border-[#D8B4FE] bg-gradient-to-br from-[#F4E6FF] via-[#FCE7F3] to-[#EBD8FF] text-[24px] font-extrabold text-[#6A11CB] shadow-[0_6px_18px_rgba(106,17,203,0.14)]">
                {avatarPreviewUrl ? (
                  <img
                    src={avatarPreviewUrl}
                    alt={fullName || 'Profile photo'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{getInitials(fullName || customerAccount.fullName)}</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={saving}
                aria-label="Change Profile Photo"
                className="absolute -bottom-0.5 -right-0.5 flex h-8 w-8 items-center justify-center rounded-full border-[2.5px] border-white bg-[#6A11CB] text-white shadow-[0_3px_10px_rgba(106,17,203,0.34)] transition-transform active:scale-90 disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5 stroke-[2.2]" aria-hidden="true" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarSelect}
                className="sr-only"
              />
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className="mt-2.5 min-h-[32px] px-2 text-[13.5px] font-extrabold text-[#6A11CB] transition-colors active:text-[#FF4D8D] disabled:opacity-60"
            >
              Change Profile Photo
            </button>

            {pendingAvatarFile && !avatarError && (
              <p className="mt-0.5 text-[11px] font-semibold text-[#7A6299]">
                New photo selected — tap Save Changes to upload
              </p>
            )}

            {avatarError && (
              <p className="mt-1 text-center text-[11.5px] font-semibold text-[#D61F69]">
                {avatarError}
              </p>
            )}
          </div>

          {/* Inline Alerts (Verification Confirmed / Expired Link / Errors / Success) */}
          {verificationBanner && (
            <div className="mt-3.5 flex items-start gap-2 rounded-2xl border border-[#BFECCB] bg-[#EEFBF2] px-3 py-2.5 text-[12px] font-semibold text-[#15803D]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{verificationBanner}</span>
            </div>
          )}

          {verificationLinkExpired && !isEmailVerified && (
            <div className="mt-3.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] text-amber-900">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">Verification link expired or already used.</p>
                  <p className="mt-0.5 text-[11.5px] text-amber-800">
                    Request a fresh Magic Link below to verify your email address.
                  </p>
                  <button
                    type="button"
                    disabled={sendingVerification || resendCooldownSec > 0}
                    onClick={() => void handleSendVerificationEmail()}
                    className="mt-2 inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#6A11CB] px-3 py-1 text-[11.5px] font-bold text-white active:scale-95 disabled:opacity-60"
                  >
                    <Send className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {resendCooldownSec > 0
                        ? `Resend in ${resendCooldownSec}s`
                        : 'Resend Verification Link'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mt-3.5 flex items-start gap-2 rounded-2xl border border-[#FFC4DC] bg-[#FFF2F7] px-3 py-2.5 text-[12px] font-semibold text-[#C81E68]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div
              role="status"
              className="mt-3.5 flex items-start gap-2 rounded-2xl border border-[#BFECCB] bg-[#EEFBF2] px-3 py-2.5 text-[12px] font-semibold text-[#15803D]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{formSuccess}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSaveChanges(e)} noValidate className="mt-4 space-y-3">
            {/* 7. Full Name Card */}
            <div className="flex items-center gap-3 rounded-[18px] border border-[#EDE0FF] bg-[#FCFAFF] px-3 py-2.5 shadow-[0_2px_10px_rgba(106,17,203,0.04)] transition-colors focus-within:border-[#6A11CB]/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6A11CB]/12">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#6A11CB]">
                <User className="h-[18px] w-[18px] stroke-[2.1]" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <label
                  htmlFor="gk-mobile-edit-name"
                  className="block text-[11.5px] font-semibold leading-tight text-[#5E4A78]"
                >
                  Full Name
                </label>
                <input
                  ref={nameInputRef}
                  id="gk-mobile-edit-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (formError) setFormError(null);
                    if (formSuccess) setFormSuccess(null);
                  }}
                  placeholder="Enter your full name"
                  className="mt-0.5 w-full bg-transparent text-[14.5px] font-extrabold leading-snug text-[#1E0A3C] placeholder:font-medium placeholder:text-[#9886B0] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => nameInputRef.current?.focus()}
                aria-label="Edit Full Name"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#6A11CB] transition-colors active:bg-[#F3E8FF]"
              >
                <Pencil className="h-[17px] w-[17px] stroke-[2.1]" aria-hidden="true" />
              </button>
            </div>

            {/* 8. Email Address Card & 9. Verified / Verify Email Status */}
            {isEmailVerified ? (
              /* VERIFIED EMAIL LOCKED STATE (Read-Only, Zero Edit/Change Controls) */
              <div className="rounded-[18px] border border-[#CBEFD6] bg-[#EFFAF2] px-3 py-3 shadow-[0_2px_10px_rgba(22,163,74,0.06)]">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EFE3FF] text-[#6A11CB]">
                    <Mail className="h-[18px] w-[18px] stroke-[2.1]" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-[11.5px] font-semibold leading-tight text-[#4E3E66]">
                        Email Address
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#16A34A] px-2.5 py-0.5 text-[11px] font-extrabold leading-none text-white shadow-xs">
                        <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                        <span>Verified</span>
                      </span>
                    </div>

                    <p className="mt-1 break-all text-[13.5px] font-extrabold leading-snug text-[#1E0A3C]">
                      {customerAccount.email}
                    </p>

                    <p className="mt-1 text-[11.5px] font-bold text-[#15803D]">
                      Your email is verified.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* UNVERIFIED EMAIL STATE (Magic Link Verification Flow) */
              <div className="rounded-[18px] border border-[#EBD8FF] bg-[#FBF7FF] px-3 py-3 shadow-[0_2px_10px_rgba(106,17,203,0.05)]">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#6A11CB]">
                    <Mail className="h-[18px] w-[18px] stroke-[2.1]" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-[11.5px] font-semibold leading-tight text-[#5E4A78]">
                        Email Address
                      </span>
                      <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-extrabold leading-none text-amber-800">
                        Not Verified
                      </span>
                    </div>

                    <p className="mt-1 break-all text-[13.5px] font-extrabold leading-snug text-[#1E0A3C]">
                      {customerAccount.email}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={sendingVerification || resendCooldownSec > 0}
                        onClick={() => void handleSendVerificationEmail()}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#6A11CB] px-3.5 py-1.5 text-[12px] font-bold text-white shadow-[0_4px_12px_rgba(106,17,203,0.22)] transition-transform active:scale-95 disabled:opacity-60"
                      >
                        {sendingVerification ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {sendingVerification
                            ? 'Sending...'
                            : resendCooldownSec > 0
                              ? `Resend in ${resendCooldownSec}s`
                              : verificationSentMessage
                                ? 'Resend Verification Link'
                                : 'Verify Email'}
                        </span>
                      </button>

                      {verificationSentMessage && (
                        <button
                          type="button"
                          disabled={refreshingStatus}
                          onClick={() => void handleRefreshVerificationStatus()}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[#DFC7FF] bg-white px-3 py-1 text-[11.5px] font-bold text-[#6A11CB] active:scale-95 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${refreshingStatus ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Check Status</span>
                        </button>
                      )}
                    </div>

                    {verificationSentMessage ? (
                      <p className="mt-2 text-[11.5px] font-semibold leading-[1.4] text-[#5B21B6]">
                        {verificationSentMessage}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[11px] font-medium text-[#705D8C]">
                        Verify via Magic Link sent to your email inbox.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 10. Phone Number (Optional) Card — No OTP or SMS Verification */}
            <div className="flex items-center gap-3 rounded-[18px] border border-[#EDE0FF] bg-[#FCFAFF] px-3 py-2.5 shadow-[0_2px_10px_rgba(106,17,203,0.04)] transition-colors focus-within:border-[#6A11CB]/55 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6A11CB]/12">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F3E8FF] text-[#6A11CB]">
                <Phone className="h-[18px] w-[18px] stroke-[2.1]" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <label
                  htmlFor="gk-mobile-edit-phone"
                  className="block text-[11.5px] font-semibold leading-tight text-[#5E4A78]"
                >
                  Phone Number{' '}
                  <span className="font-bold text-[#FF4D8D]">(Optional)</span>
                </label>
                <input
                  ref={phoneInputRef}
                  id="gk-mobile-edit-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (formError) setFormError(null);
                    if (formSuccess) setFormSuccess(null);
                  }}
                  placeholder="Add phone number (optional)"
                  className="mt-0.5 w-full bg-transparent text-[14.5px] font-extrabold leading-snug text-[#1E0A3C] placeholder:font-medium placeholder:text-[#9886B0] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => phoneInputRef.current?.focus()}
                aria-label="Edit Phone Number"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#6A11CB] transition-colors active:bg-[#F3E8FF]"
              >
                <Pencil className="h-[17px] w-[17px] stroke-[2.1]" aria-hidden="true" />
              </button>
            </div>

            {/* 11. Save Changes Button */}
            <button
              type="submit"
              disabled={saving}
              className="mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#6A11CB] via-[#A21CAF] to-[#FF4D8D] px-5 text-[15px] font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(106,17,203,0.4)] transition-transform active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {saving
                  ? savingStage === 'uploading'
                    ? 'Uploading Photo...'
                    : 'Saving Changes...'
                  : 'Save Changes'}
              </span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
