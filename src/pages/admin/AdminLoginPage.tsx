import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import { BrandLogo } from '../../components/ui/BrandLogo';

const REMEMBER_EMAIL_KEY = 'gk_admin_remember_email';

export function AdminLoginPage() {
  const {
    adminSession,
    isAdminPasscodeConfigured,
    authorizedAdminEmail,
    setupAdminPasscode,
    signInAdminDemo,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    (location.state as { from?: string } | null)?.from || '/admin';

  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    if (adminSession) {
      navigate(from, { replace: true });
    }
  }, [adminSession, navigate, from]);

  const isFirstTimeSetup = !isSupabaseConfigured() && !isAdminPasscodeConfigured;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Please enter your authorized admin email address.');
      return;
    }
    if (!passcode.trim()) {
      setError('Please enter your admin password.');
      return;
    }

    if (isFirstTimeSetup) {
      if (passcode.trim().length < 6) {
        setError('Admin password must be at least 6 characters.');
        return;
      }
      if (passcode.trim() !== confirmPasscode.trim()) {
        setError('Passwords do not match. Please confirm your password.');
        return;
      }
    }

    setSubmitting(true);
    try {
      try {
        if (rememberMe) {
          localStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
        } else {
          localStorage.removeItem(REMEMBER_EMAIL_KEY);
        }
      } catch {
        // Ignore storage restrictions
      }

      if (isFirstTimeSetup) {
        await setupAdminPasscode({
          email: normalizedEmail,
          passcode: passcode.trim(),
          displayName: 'GiftKart Store Admin',
        });
      } else {
        await signInAdminDemo({
          email: normalizedEmail,
          passcode: passcode.trim(),
        });
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to authenticate admin credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F8F7] px-4 py-8 text-[#172B25]">
      <div className="w-full max-w-[400px]">
        {/* Clean White Stitch Login Card */}
        <div className="rounded-[28px] border border-[#E1EAE5] bg-white p-6 shadow-[0_18px_42px_-20px_rgba(7,91,67,0.18)] sm:p-7">
          {/* Brand Logo + Subtitle */}
          <div className="flex flex-col items-center text-center">
            <BrandLogo size="md" />
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#E8F7F0] px-3 py-1 text-[11px] font-extrabold text-[#087A55]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{isFirstTimeSetup ? 'First-Time Admin Setup' : 'Authorized Admin Access'}</span>
            </span>
            <h1 className="mt-3 text-[20px] font-extrabold tracking-tight text-[#172B25]">
              {isFirstTimeSetup ? 'Create Admin Password' : 'Sign in to GiftKart'}
            </h1>
            <p className="mt-1 text-[12px] text-[#4A5C56]">
              {isFirstTimeSetup
                ? 'Set up your secure administrator credentials to continue.'
                : 'Manage orders, products, verified reviews & store settings.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {/* Admin Email */}
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-[12px] font-bold text-[#172B25]"
              >
                Admin Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your admin email"
                  className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] pl-10 pr-3.5 text-[13.5px] font-medium text-[#172B25] placeholder:text-[#71817A] transition-colors focus:border-[#087A55] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
                />
              </div>
            </div>

            {/* Admin Password */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="admin-password"
                  className="text-[12px] font-bold text-[#172B25]"
                >
                  {isFirstTimeSetup ? 'Create Password' : 'Password'}
                </label>
                {!isFirstTimeSetup && (
                  <button
                    type="button"
                    onClick={() => setForgotOpen(true)}
                    className="cursor-pointer text-[11.5px] font-bold text-[#087A55] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
                <input
                  id="admin-password"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete={isFirstTimeSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter your password"
                  className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] pl-10 pr-11 text-[13.5px] font-medium text-[#172B25] placeholder:text-[#71817A] transition-colors focus:border-[#087A55] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#4A5C56] hover:bg-[#E8F7F0] hover:text-[#087A55]"
                >
                  {showPasscode ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Confirm Password (First-Time Local Setup Only) */}
            {isFirstTimeSetup && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="mb-1.5 block text-[12px] font-bold text-[#172B25]"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
                  <input
                    id="admin-confirm-password"
                    type={showPasscode ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter your password"
                    className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] pl-10 pr-3.5 text-[13.5px] font-medium text-[#172B25] placeholder:text-[#71817A] transition-colors focus:border-[#087A55] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
                  />
                </div>
              </div>
            )}

            {/* Remember Me */}
            {!isFirstTimeSetup && (
              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#4A5C56] select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD8D2] accent-[#087A55]"
                />
                <span>Remember admin email on this device</span>
              </label>
            )}

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[12px] font-semibold text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#BA1A1A]" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Green Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#087A55] text-[14px] font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(8,122,85,0.65)] transition-all hover:bg-[#075B43] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Signing in...'
                  : isFirstTimeSetup
                    ? 'Save Password & Enter'
                    : 'Secure Login'}
              </span>
            </button>
          </form>

          <div className="mt-5 border-t border-[#EDF3F0] pt-4 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#4A5C56] transition-colors hover:text-[#087A55]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to GiftKart Storefront</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Forgot Password Info Modal */}
      {forgotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin Password Recovery"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F241D]/45 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setForgotOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E1EAE5] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                  <HelpCircle className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-[14.5px] font-extrabold text-[#172B25]">
                    Admin Password Reset
                  </h2>
                  <p className="text-[11px] text-[#4A5C56]">
                    Protected single-admin access
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                aria-label="Close"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-[#F0F6F3] text-[#4A5C56]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-[#4A5C56]">
              For store security, GiftKart Admin login is restricted to the authorized administrator account{' '}
              <strong className="text-[#172B25]">{authorizedAdminEmail}</strong>. You can reset your Supabase Auth password from your Supabase Dashboard → Authentication → Users, or update it anytime inside Admin Security once logged in.
            </p>
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="mt-4 h-10 w-full cursor-pointer rounded-xl bg-[#087A55] text-xs font-extrabold text-white hover:bg-[#075B43]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
