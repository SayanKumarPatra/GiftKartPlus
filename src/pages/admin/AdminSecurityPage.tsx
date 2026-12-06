import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminActivityLogs } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime } from '../../utils/format';
import { AdminToast } from '../../components/admin/AdminSharedUI';
import { AdminSystemHubTabs } from '../../components/admin/AdminSystemHubTabs';

export function AdminSecurityPage() {
  const navigate = useNavigate();
  const {
    adminSession,
    changeAdminPasscode,
    updateAdminProfile,
    signOutAdmin,
  } = useAuth();
  const { data: logs } = useAdminActivityLogs();

  const [displayName, setDisplayName] = useState(
    adminSession?.displayName || 'GiftKart Store Admin'
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(null);

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      showNotice('Display name cannot be empty.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateAdminProfile(displayName);
      showNotice('Admin profile saved.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update profile.',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword.trim()) {
      showNotice('Enter your current password.', 'error');
      return;
    }
    if (newPassword.trim().length < 6) {
      showNotice('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      showNotice('New password and confirmation do not match.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      await changeAdminPasscode(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showNotice('Admin password updated successfully!');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to change password.',
        'error'
      );
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleClearLogs() {
    await services.adminAuth.clearActivityLogs();
    showNotice('Activity log cleared.');
  }

  async function handleLogout() {
    await signOutAdmin();
    navigate('/admin/login', { replace: true });
  }

  const inputClass =
    'h-10 w-full rounded-xl border border-[#DCE7E1] bg-[#F5F8F7] px-3 text-xs text-[#172B25] placeholder:text-[#71817A] focus:border-[#087A55] focus:bg-white focus:outline-none';

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* System Management Hub Navigation */}
      <AdminSystemHubTabs />

      {/* Admin Profile Card */}
      <form
        onSubmit={handleSaveProfile}
        noValidate
        className="space-y-2.5 rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-12px_rgba(7,91,67,0.14)]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
            <UserCheck className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[13.5px] font-extrabold text-[#172B25]">
              Admin Profile
            </h2>
            <p className="truncate text-[11px] text-[#71817A]">
              {adminSession?.email}
            </p>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
            Display Name
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#DCE7E1] bg-[#F5F8F7] px-3 text-[13px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#075B43] disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </form>

      {/* Change Password Card */}
      <form
        onSubmit={handleChangePassword}
        noValidate
        className="space-y-2.5 rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-12px_rgba(7,91,67,0.14)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
              <KeyRound className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[13.5px] font-extrabold text-[#172B25]">
                Change Password
              </h2>
              <p className="truncate text-[11px] text-[#71817A]">
                Salted SHA-256 verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-2.5 text-[11px] font-bold text-[#087A55]"
          >
            {showPasswords ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Hide</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Show</span>
              </>
            )}
          </button>
        </div>

        <input
          type={showPasswords ? 'text' : 'password'}
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder="Current password"
          className={inputClass}
        />
        <input
          type={showPasswords ? 'text' : 'password'}
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (min 6 chars)"
          className={inputClass}
        />
        <input
          type={showPasswords ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Confirm new password"
          className={inputClass}
        />

        <button
          type="submit"
          disabled={savingPassword}
          className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#172B25] text-xs font-extrabold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{savingPassword ? 'Updating...' : 'Save New Password'}</span>
        </button>
      </form>

      {/* Session & Logout */}
      <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_18px_-12px_rgba(7,91,67,0.14)]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
            <ShieldCheck className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#172B25]">
              Active Admin Session
            </p>
            <p className="truncate text-[10.5px] text-[#71817A]">
              Signed in {adminSession?.signedInAt ? formatDateTime(adminSession.signedInAt) : 'now'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11.5px] font-bold text-[#BA1A1A] hover:bg-[#FEE2E2]"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Log Out</span>
        </button>
      </div>

      {/* Real Admin Activity Logs */}
      <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-12px_rgba(7,91,67,0.14)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#087A55]" />
            <h2 className="text-[13.5px] font-extrabold text-[#172B25]">
              Activity Logs ({logs.length})
            </h2>
          </div>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearLogs()}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#BA1A1A] hover:underline"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="mt-2.5 text-xs text-[#71817A]">
            No admin activity recorded yet.
          </p>
        ) : (
          <div className="mt-2.5 max-h-60 divide-y divide-[#EDF3F0] overflow-y-auto pr-1">
            {logs.map((entry) => (
              <div key={entry.id} className="py-2 first:pt-0 last:pb-0">
                <p className="text-xs font-bold text-[#172B25]">{entry.action}</p>
                <p className="text-[11px] text-[#71817A]">
                  {entry.target} · {formatDateTime(entry.timestamp)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
