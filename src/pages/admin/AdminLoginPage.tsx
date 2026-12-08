import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Package,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import { BrandLogo } from '../../components/ui/BrandLogo';

const REMEMBER_EMAIL_KEY = 'gk_admin_remember_email';

export function AdminLoginPage() {
  const {
    adminSession,
    isAdminPasscodeConfigured,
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
      setError('Please enter your email address.');
      return;
    }
    if (!passcode.trim()) {
      setError('Please enter your password.');
      return;
    }

    if (isFirstTimeSetup) {
      if (passcode.trim().length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (passcode.trim() !== confirmPasscode.trim()) {
        setError('Passwords do not match.');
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
          : 'Invalid credentials. Access denied.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F8F7] px-4 py-8 text-[#172B25]">
      <div className="w-full max-w-[390px] lg:max-w-[820px]">
        <div className="overflow-hidden rounded-[26px] border border-[#E1EAE5] bg-white shadow-[0_18px_42px_-22px_rgba(7,91,67,0.16)] lg:grid lg:grid-cols-12">
          {/* Desktop Left Deep-Green Brand Workspace Panel (hidden on mobile) */}
          <div className="hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:bg-[#075B43] lg:p-8 lg:text-white">
            <div>
              <BrandLogo size="md" inverted />
              <p className="mt-5 text-[11px] font-bold uppercase tracking-wider text-emerald-200/80">
                Store Operations
              </p>
              <h2 className="mt-1.5 text-[22px] font-extrabold leading-snug tracking-tight text-white">
                GiftKart Admin Workspace
              </h2>
              <p className="mt-2 text-[12.5px] leading-relaxed text-white/75">
                Manage catalog inventory, process live customer orders, and configure storefront campaigns in one place.
              </p>
            </div>

            <div className="space-y-2.5 border-t border-white/15 pt-5 text-[12px] font-semibold text-white/90">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-200">
                  <Package className="h-3.5 w-3.5" />
                </span>
                <span>Catalog, pricing & discount controls</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-200">
                  <ShoppingBag className="h-3.5 w-3.5" />
                </span>
                <span>Real-time order tracking & invoices</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
                <span>Role-verified administrator access</span>
              </div>
            </div>
          </div>

          {/* Right Form Column (Full-width single card on mobile) */}
          <div className="p-6 sm:p-7 lg:col-span-7 lg:p-9">
            {/* Minimal Brand Header */}
            <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
              <div className="lg:hidden">
                <BrandLogo size="md" />
              </div>
              <h1 className="mt-4 text-[19px] font-extrabold tracking-tight text-[#172B25] lg:mt-0 lg:text-[22px]">
                {isFirstTimeSetup ? 'Account Setup' : 'Admin Sign In'}
              </h1>
              <p className="mt-1 text-[12px] font-medium text-[#71817A] lg:text-[13px]">
                Enter your credentials to continue.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {/* Email */}
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-[12px] font-bold text-[#172B25]"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter email"
                  className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] pl-10 pr-3.5 text-[13.5px] font-medium text-[#172B25] placeholder:text-[#71817A] transition-colors focus:border-[#087A55] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="admin-password"
                className="mb-1.5 block text-[12px] font-bold text-[#172B25]"
              >
                {isFirstTimeSetup ? 'Create Password' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
                <input
                  id="admin-password"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete={isFirstTimeSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter password"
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
                    placeholder="Re-enter password"
                    className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] pl-10 pr-3.5 text-[13.5px] font-medium text-[#172B25] placeholder:text-[#71817A] transition-colors focus:border-[#087A55] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A55]/15"
                  />
                </div>
              </div>
            )}

            {/* Remember Email */}
            {!isFirstTimeSetup && (
              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#4A5C56] select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBD8D2] accent-[#087A55]"
                />
                <span>Remember email</span>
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

            {/* Primary Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-[#087A55] text-[14px] font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(8,122,85,0.6)] transition-all hover:bg-[#075B43] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {submitting
                ? 'Signing in...'
                : isFirstTimeSetup
                  ? 'Continue'
                  : 'Sign In'}
            </button>
          </form>

            <div className="mt-5 border-t border-[#EDF3F0] pt-4 text-center lg:text-left">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#71817A] transition-colors hover:text-[#087A55]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Return to Store</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
