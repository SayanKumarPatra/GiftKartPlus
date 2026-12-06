import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileText,
  Info,
  KeyRound,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Settings,
  Share2,
  Shield,
  Truck,
  Upload,
} from 'lucide-react';
import {
  DeliveryPortalError,
  getAdminDeliveryPortalConfig,
  saveAdminDeliveryPortalConfig,
  type DeliveryPortalAdminConfig,
} from '../../services/deliveryPortalService';
import deliveryPortalMigrationSql from '../../../supabase/migrations/006_delivery_portal_rpc.sql?raw';
import deliveryExclusivityMigrationSql from '../../../supabase/migrations/007_enforce_delivery_portal_exclusivity.sql?raw';
import { useStoreSettings } from '../../hooks/useStoreData';
import { BRAND_ASSETS } from '../../config/appConfig';
import { services } from '../../services/registry';
import type { StoreSettings } from '../../types';
import {
  AdminToast,
  AdminToggleSwitch,
  readImageFileAsDataUrl,
} from '../../components/admin/AdminSharedUI';
import { AdminSystemHubTabs } from '../../components/admin/AdminSystemHubTabs';
import {
  cleanWhatsAppDigits,
  normalizeOfficialContactFields,
  OFFICIAL_GIFTKART_FACEBOOK_URL,
  OFFICIAL_GIFTKART_GOOGLE_REVIEW_URL,
  OFFICIAL_GIFTKART_INSTAGRAM_URL,
  STORE_CONTACT_MIGRATION_VERSION,
} from '../../utils/storefrontHelpers';

type SettingsSectionId =
  | 'general'
  | 'deliveryPortal'
  | 'contact'
  | 'social'
  | 'seo'
  | 'about'
  | 'policies'
  | 'footer';

const SETTINGS_GROUPS: {
  id: SettingsSectionId;
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'general',
    title: 'General Settings',
    subtitle: 'Website name, logo & maintenance mode',
    Icon: Settings,
  },
  {
    id: 'deliveryPortal',
    title: 'Delivery Portal & UPI QR',
    subtitle: 'Delivery partner access PIN, Merchant UPI ID & /Delivery status',
    Icon: Truck,
  },
  {
    id: 'contact',
    title: 'Contact Information',
    subtitle: 'Support email, phone & service area',
    Icon: Phone,
  },
  {
    id: 'social',
    title: 'Social Media Links',
    subtitle: 'Instagram, Facebook, Google Review & WhatsApp',
    Icon: Share2,
  },
  {
    id: 'seo',
    title: 'SEO Settings',
    subtitle: 'Search engine title & meta description',
    Icon: Search,
  },
  {
    id: 'about',
    title: 'About Page',
    subtitle: 'Store story & brand headline',
    Icon: Info,
  },
  {
    id: 'policies',
    title: 'Policy Pages',
    subtitle: 'Privacy, Terms & Conditions, Refund Policy',
    Icon: Shield,
  },
  {
    id: 'footer',
    title: 'Footer Content',
    subtitle: 'Footer brand copy & copyright text',
    Icon: FileText,
  },
];

function normalizeOptionalUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function AdminSettingsPage() {
  const { data: settings } = useStoreSettings();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);
  const [draft, setDraft] = useState<StoreSettings | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(null);
  const [deliveryConfig, setDeliveryConfig] = useState<DeliveryPortalAdminConfig | null>(null);
  const [deliveryConfigLoading, setDeliveryConfigLoading] = useState(false);
  const [deliveryConfigError, setDeliveryConfigError] = useState<string | null>(null);
  const [deliveryMigrationMissing, setDeliveryMigrationMissing] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [deliveryDraft, setDeliveryDraft] = useState({
    isEnabled: true,
    newPin: '',
    upiId: '',
    upiPayeeName: 'GiftKart',
  });
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  async function loadDeliveryPortalAdminConfig() {
    setDeliveryConfigLoading(true);
    setDeliveryConfigError(null);
    setDeliveryMigrationMissing(false);
    try {
      const cfg = await getAdminDeliveryPortalConfig();
      setDeliveryConfig(cfg);
      setDeliveryDraft({
        isEnabled: cfg.isEnabled,
        newPin: '',
        upiId: cfg.upiId,
        upiPayeeName: cfg.upiPayeeName || 'GiftKart',
      });
    } catch (err) {
      if (err instanceof DeliveryPortalError && err.code === 'MIGRATION_MISSING') {
        setDeliveryMigrationMissing(true);
      } else {
        setDeliveryConfigError(
          err instanceof Error
            ? err.message
            : 'Unable to load Delivery Portal settings.'
        );
      }
    } finally {
      setDeliveryConfigLoading(false);
    }
  }

  useEffect(() => {
    if (settings && !draft) {
      setDraft(settings);
    }
  }, [settings, draft]);

  async function openSection(id: SettingsSectionId) {
    const base = settings ?? (await services.settings.getSettings());
    const resolved = normalizeOfficialContactFields({
      supportEmail: base.supportEmail,
      supportPhone: base.supportPhone,
      contactVersion: base.contactVersion,
      socialLinks: base.socialLinks,
    });
    setDraft({
      ...base,
      socialLinks: {
        instagram: resolved.instagramUrl,
        facebook: resolved.facebookUrl,
        whatsapp: resolved.whatsappUrl,
        googleReview: resolved.googleReviewUrl,
        youtube: resolved.youtubeUrl,
      },
      seo: {
        title: base.seo?.title ?? '',
        description: base.seo?.description ?? '',
      },
      policies: {
        privacyPolicy: base.policies?.privacyPolicy ?? '',
        termsAndConditions: base.policies?.termsAndConditions ?? '',
        refundPolicy: base.policies?.refundPolicy ?? '',
      },
      footerContent: {
        description: base.footerContent?.description ?? '',
        copyrightText: base.footerContent?.copyrightText ?? '',
      },
    });
    setActiveSection(id);

    if (id === 'deliveryPortal') {
      await loadDeliveryPortalAdminConfig();
    }
  }

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    setUploadingLogo(true);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 420, true, 'branding');
      setDraft({ ...draft, logoUrl: dataUrl });
      showNotice('Logo ready! Tap "Save Changes" below.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to upload logo.',
        'error'
      );
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (activeSection === 'deliveryPortal') {
      setSaving(true);
      setDeliveryConfigError(null);
      try {
        const cleanPin = deliveryDraft.newPin.trim();
        if (cleanPin && !/^[0-9]{4,8}$/.test(cleanPin)) {
          throw new Error('Delivery Portal PIN must be 4 to 8 digits.');
        }
        const savedCfg = await saveAdminDeliveryPortalConfig({
          isEnabled: deliveryDraft.isEnabled,
          newPin: cleanPin || undefined,
          upiId: deliveryDraft.upiId.trim(),
          upiPayeeName: deliveryDraft.upiPayeeName.trim() || 'GiftKart',
        });
        setDeliveryConfig(savedCfg);
        setDeliveryDraft({
          isEnabled: savedCfg.isEnabled,
          newPin: '',
          upiId: savedCfg.upiId,
          upiPayeeName: savedCfg.upiPayeeName || 'GiftKart',
        });
        await services.adminAuth.logActivity(
          'Updated Delivery Portal & UPI Settings',
          'Delivery Portal'
        );
        showNotice('Delivery Portal & Merchant UPI settings saved!');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not save Delivery Portal settings.';
        setDeliveryConfigError(msg);
        showNotice(msg, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!draft) return;
    setSaving(true);
    try {
      const nextPhone = draft.supportPhone.trim() || '+91 9239505791';
      const nextEmail = draft.supportEmail.trim() || 'hello.giftkart@gmail.com';
      const nextWhatsapp =
        activeSection === 'contact'
          ? `https://wa.me/${cleanWhatsAppDigits(nextPhone)}`
          : normalizeOptionalUrl(draft.socialLinks?.whatsapp ?? '') ||
            `https://wa.me/${cleanWhatsAppDigits(nextPhone)}`;

      const sanitized: StoreSettings = {
        ...draft,
        storeName: draft.storeName.trim() || 'GiftKart',
        supportEmail: nextEmail,
        supportPhone: nextPhone,
        contactVersion: STORE_CONTACT_MIGRATION_VERSION,
        socialLinks: draft.socialLinks
          ? {
              instagram:
                normalizeOptionalUrl(draft.socialLinks.instagram) ||
                OFFICIAL_GIFTKART_INSTAGRAM_URL,
              facebook:
                normalizeOptionalUrl(draft.socialLinks.facebook) ||
                OFFICIAL_GIFTKART_FACEBOOK_URL,
              whatsapp: nextWhatsapp,
              googleReview:
                normalizeOptionalUrl(draft.socialLinks.googleReview ?? '') ||
                OFFICIAL_GIFTKART_GOOGLE_REVIEW_URL,
              youtube: normalizeOptionalUrl(draft.socialLinks.youtube),
            }
          : {
              instagram: OFFICIAL_GIFTKART_INSTAGRAM_URL,
              facebook: OFFICIAL_GIFTKART_FACEBOOK_URL,
              whatsapp: nextWhatsapp,
              googleReview: OFFICIAL_GIFTKART_GOOGLE_REVIEW_URL,
              youtube: '',
            },
      };
      await services.settings.updateSettings(sanitized);
      const sectionTitle =
        SETTINGS_GROUPS.find((g) => g.id === activeSection)?.title ||
        'Website Settings';
      await services.adminAuth.logActivity(`Updated ${sectionTitle}`, 'Website Settings');
      showNotice(`${sectionTitle} saved to live storefront!`);
      setActiveSection(null);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Could not save settings.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'h-10 w-full rounded-xl border border-[#DCE7E1] bg-[#F5F8F7] px-3 text-[13px] text-[#172B25] placeholder:text-[#71817A] focus:border-[#087A55] focus:bg-white focus:outline-none';
  const textareaClass =
    'w-full rounded-xl border border-[#DCE7E1] bg-[#F5F8F7] p-3 text-xs leading-relaxed text-[#172B25] placeholder:text-[#71817A] focus:border-[#087A55] focus:bg-white focus:outline-none';

  if (activeSection && draft) {
    const sectionMeta = SETTINGS_GROUPS.find((g) => g.id === activeSection);
    return (
      <div className="space-y-3 pb-4">
        <AdminToast
          message={toast?.message ?? null}
          tone={toast?.tone}
          onClose={() => setToast(null)}
        />

        <button
          type="button"
          onClick={() => setActiveSection(null)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#CBE4D8] bg-[#E8F7F0] px-3 py-1 text-xs font-extrabold text-[#087A55] transition-colors hover:bg-[#D7EFE3]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Settings</span>
        </button>

        <form
          onSubmit={handleSave}
          noValidate
          className="space-y-3 rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_8px_20px_-14px_rgba(7,91,67,0.16)]"
        >
          <div className="border-b border-[#EDF3F0] pb-2">
            <h2 className="text-[15px] font-extrabold text-[#172B25]">
              {sectionMeta?.title}
            </h2>
            <p className="text-[11px] text-[#71817A]">
              {sectionMeta?.subtitle}
            </p>
          </div>

          {activeSection === 'general' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Website Name
                </label>
                <input
                  type="text"
                  value={draft.storeName}
                  onChange={(e) =>
                    setDraft({ ...draft, storeName: e.target.value })
                  }
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Tagline
                </label>
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(e) =>
                    setDraft({ ...draft, tagline: e.target.value })
                  }
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Website Logo
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-xs font-bold text-[#087A55] transition-colors hover:bg-[#D7EFE3]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                  </button>
                  {draft.logoUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, logoUrl: '' })}
                      className="h-9 cursor-pointer rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-bold text-[#BA1A1A] hover:bg-[#FEE2E2]"
                    >
                      Use Default
                    </button>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-2.5">
                  <img
                    src={draft.logoUrl?.trim() || BRAND_ASSETS.logo}
                    alt="Active GiftKart logo preview"
                    referrerPolicy="no-referrer"
                    className="h-11 w-auto rounded-lg border border-[#E1EAE5] bg-white px-2 py-1 object-contain"
                  />
                  <span className="text-[11px] font-semibold text-[#4A5C56]">
                    {draft.logoUrl?.trim() ? 'Custom Logo Active' : 'Official GiftKart Logo Active'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
                <div>
                  <p className="text-xs font-extrabold text-[#172B25]">
                    Maintenance Mode
                  </p>
                  <p className="text-[11px] text-[#71817A]">
                    Temporarily pause public storefront while keeping Admin accessible
                  </p>
                </div>
                <AdminToggleSwitch
                  checked={Boolean(draft.maintenanceMode)}
                  onChange={(next) =>
                    setDraft({ ...draft, maintenanceMode: next })
                  }
                  label="Toggle maintenance mode"
                />
              </div>
            </>
          )}

          {activeSection === 'deliveryPortal' && (
            <div className="space-y-3">
              {deliveryConfigLoading ? (
                <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-4 text-center text-xs font-semibold text-[#4A5C56]">
                  Loading Delivery Portal settings...
                </div>
              ) : (
                <>
                  {deliveryMigrationMissing && (
                    <div className="space-y-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-[#92400E]">
                      <div>
                        <p className="text-xs font-extrabold">
                          One-Time Supabase SQL Setup Required
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed font-medium">
                          1. Tap <strong>Copy SQL</strong> below, open your{' '}
                          <strong>Supabase Dashboard → SQL Editor</strong>, paste, and click{' '}
                          <strong>Run</strong> (100% additive — does not change existing tables or orders).
                          <br />
                          2. Return here, tap <strong>Check Again</strong>, then set your Delivery PIN &amp; Merchant UPI ID.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (navigator.clipboard) {
                              void navigator.clipboard.writeText(
                                `${deliveryPortalMigrationSql}\n\n${deliveryExclusivityMigrationSql}`
                              );
                            }
                            setCopiedSql(true);
                            showNotice('Supabase Delivery Portal SQL copied to clipboard!');
                            window.setTimeout(() => setCopiedSql(false), 3000);
                          }}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#087A55] px-3 text-xs font-extrabold text-white shadow-xs hover:bg-[#075B43]"
                        >
                          {copiedSql ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>SQL Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Setup SQL</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void loadDeliveryPortalAdminConfig()}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D97706]/40 bg-white px-3 text-xs font-extrabold text-[#92400E] hover:bg-[#FEF3C7]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Check Again</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {deliveryConfigError && (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-semibold text-[#B91C1C]">
                      {deliveryConfigError}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#172B25]">
                        Delivery Portal URL
                      </p>
                      <p className="truncate text-[11px] font-semibold text-[#087A55]">
                        {typeof window !== 'undefined'
                          ? `${window.location.origin}/Delivery`
                          : '/Delivery'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const url =
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/Delivery`
                            : '/Delivery';
                        if (navigator.clipboard) {
                          void navigator.clipboard.writeText(url);
                        }
                        setCopiedPortalUrl(true);
                        window.setTimeout(() => setCopiedPortalUrl(false), 2000);
                      }}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#CBE4D8] bg-white px-2.5 text-[11px] font-bold text-[#087A55] hover:bg-[#E8F7F0]"
                    >
                      {copiedPortalUrl ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
                    <div>
                      <p className="text-xs font-extrabold text-[#172B25]">
                        Enable Delivery Portal
                      </p>
                      <p className="text-[11px] text-[#71817A]">
                        Allow authorized delivery boys to verify orders and complete deliveries at /Delivery
                      </p>
                    </div>
                    <AdminToggleSwitch
                      checked={deliveryDraft.isEnabled}
                      onChange={(next) =>
                        setDeliveryDraft({ ...deliveryDraft, isEnabled: next })
                      }
                      label="Toggle delivery portal"
                    />
                  </div>

                  <div className="rounded-xl border border-[#E1EAE5] bg-white p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#172B25]">
                        <KeyRound className="h-3.5 w-3.5 text-[#087A55]" />
                        Delivery Partner Access PIN
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold ${
                          deliveryConfig?.pinConfigured
                            ? 'bg-[#E8F7F0] text-[#087A55]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {deliveryConfig?.pinConfigured ? 'PIN Active' : 'Not Configured'}
                      </span>
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      autoComplete="new-password"
                      maxLength={8}
                      placeholder={
                        deliveryConfig?.pinConfigured
                          ? 'Enter new 4–8 digit PIN to rotate (leave blank to keep current)'
                          : 'Set a 4–8 digit Delivery Access PIN'
                      }
                      value={deliveryDraft.newPin}
                      onChange={(e) =>
                        setDeliveryDraft({
                          ...deliveryDraft,
                          newPin: e.target.value.replace(/\D/g, '').slice(0, 8),
                        })
                      }
                      className={inputClass}
                    />
                    <p className="text-[11px] leading-relaxed text-[#71817A]">
                      Stored securely as a one-way cryptographic hash. Never grants Admin Panel access.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E1EAE5] bg-white p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#172B25]">
                        <QrCode className="h-3.5 w-3.5 text-[#087A55]" />
                        Merchant UPI QR Configuration
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold ${
                          deliveryDraft.upiId.trim()
                            ? 'bg-[#E8F7F0] text-[#087A55]'
                            : 'bg-[#F3F4F6] text-[#6B7280]'
                        }`}
                      >
                        {deliveryDraft.upiId.trim() ? 'UPI Ready' : 'Not Set'}
                      </span>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#4A5C56]">
                        Merchant UPI ID (VPA)
                      </label>
                      <input
                        type="text"
                        placeholder="example: giftkart@okaxis"
                        value={deliveryDraft.upiId}
                        onChange={(e) =>
                          setDeliveryDraft({ ...deliveryDraft, upiId: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#4A5C56]">
                        UPI Payee / Business Name
                      </label>
                      <input
                        type="text"
                        placeholder="GiftKart"
                        value={deliveryDraft.upiPayeeName}
                        onChange={(e) =>
                          setDeliveryDraft({
                            ...deliveryDraft,
                            upiPayeeName: e.target.value,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#71817A]">
                      Used to generate dynamic order-amount UPI QR codes on /Delivery. Generating a QR never marks an order Paid — the delivery partner must verify payment and enter the UTR/Transaction Ref ID.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {activeSection === 'contact' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={draft.supportEmail}
                  onChange={(e) =>
                    setDraft({ ...draft, supportEmail: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Contact Number
                </label>
                <input
                  type="tel"
                  value={draft.supportPhone}
                  onChange={(e) =>
                    setDraft({ ...draft, supportPhone: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Service Area Summary
                </label>
                <input
                  type="text"
                  value={draft.serviceCitiesSummary}
                  onChange={(e) =>
                    setDraft({ ...draft, serviceCitiesSummary: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
            </>
          )}

          {activeSection === 'social' && (
            <>
              {(
                [
                  { key: 'instagram', label: 'Instagram Link', placeholder: OFFICIAL_GIFTKART_INSTAGRAM_URL },
                  { key: 'facebook', label: 'Facebook Link', placeholder: OFFICIAL_GIFTKART_FACEBOOK_URL },
                  { key: 'googleReview', label: 'Google Review Link', placeholder: OFFICIAL_GIFTKART_GOOGLE_REVIEW_URL },
                  { key: 'whatsapp', label: 'WhatsApp Link', placeholder: 'https://wa.me/919239505791' },
                  { key: 'youtube', label: 'YouTube Link', placeholder: 'youtube.com/@yourchannel' },
                ] as const
              ).map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={draft.socialLinks?.[key] ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        socialLinks: {
                          instagram: draft.socialLinks?.instagram ?? '',
                          facebook: draft.socialLinks?.facebook ?? '',
                          whatsapp: draft.socialLinks?.whatsapp ?? '',
                          googleReview: draft.socialLinks?.googleReview ?? '',
                          youtube: draft.socialLinks?.youtube ?? '',
                          [key]: e.target.value,
                        },
                      })
                    }
                    placeholder={placeholder}
                    className={inputClass}
                  />
                </div>
              ))}
            </>
          )}

          {activeSection === 'seo' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  SEO Title
                </label>
                <input
                  type="text"
                  value={draft.seo?.title ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      seo: {
                        title: e.target.value,
                        description: draft.seo?.description ?? '',
                      },
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  SEO Meta Description
                </label>
                <textarea
                  rows={4}
                  value={draft.seo?.description ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      seo: {
                        title: draft.seo?.title ?? '',
                        description: e.target.value,
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
            </>
          )}

          {activeSection === 'about' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  About Headline
                </label>
                <input
                  type="text"
                  value={draft.pageContent.aboutHeadline}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pageContent: {
                        ...draft.pageContent,
                        aboutHeadline: e.target.value,
                      },
                    })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  About Page Content
                </label>
                <textarea
                  rows={5}
                  value={draft.pageContent.aboutStory}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      pageContent: {
                        ...draft.pageContent,
                        aboutStory: e.target.value,
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
            </>
          )}

          {activeSection === 'policies' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Privacy Policy Statement
                </label>
                <textarea
                  rows={3}
                  value={draft.policies?.privacyPolicy ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      policies: {
                        privacyPolicy: e.target.value,
                        termsAndConditions: draft.policies?.termsAndConditions ?? '',
                        refundPolicy: draft.policies?.refundPolicy ?? '',
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Terms &amp; Conditions Statement
                </label>
                <textarea
                  rows={3}
                  value={draft.policies?.termsAndConditions ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      policies: {
                        privacyPolicy: draft.policies?.privacyPolicy ?? '',
                        termsAndConditions: e.target.value,
                        refundPolicy: draft.policies?.refundPolicy ?? '',
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Return &amp; Refund Policy Statement
                </label>
                <textarea
                  rows={3}
                  value={draft.policies?.refundPolicy ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      policies: {
                        privacyPolicy: draft.policies?.privacyPolicy ?? '',
                        termsAndConditions: draft.policies?.termsAndConditions ?? '',
                        refundPolicy: e.target.value,
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
            </>
          )}

          {activeSection === 'footer' && (
            <>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Footer Brand Description
                </label>
                <textarea
                  rows={3}
                  value={draft.footerContent?.description ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      footerContent: {
                        description: e.target.value,
                        copyrightText: draft.footerContent?.copyrightText ?? '',
                      },
                    })
                  }
                  className={textareaClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                  Copyright Text
                </label>
                <input
                  type="text"
                  value={draft.footerContent?.copyrightText ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      footerContent: {
                        description: draft.footerContent?.description ?? '',
                        copyrightText: e.target.value,
                      },
                    })
                  }
                  className={inputClass}
                />
              </div>
            </>
          )}

          <div className="sticky bottom-[70px] z-20 -mx-3.5 rounded-b-2xl border-t border-[#EDF3F0] bg-white/98 px-3.5 py-2.5 shadow-[0_-8px_20px_-14px_rgba(7,91,67,0.18)] backdrop-blur-sm lg:bottom-0">
            <button
              type="submit"
              disabled={saving || uploadingLogo}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#075B43] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* System Management Hub Navigation */}
      <AdminSystemHubTabs />

      <div className="space-y-2">
        {SETTINGS_GROUPS.map(({ id, title, subtitle, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => void openSection(id)}
            className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white px-3 py-2.5 text-left shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)] transition-all active:scale-[0.99] hover:border-[#087A55]/40"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                <Icon className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                  {title}
                </p>
                <p className="truncate text-[11px] font-medium text-[#71817A]">
                  {subtitle}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#71817A]" />
          </button>
        ))}
      </div>
    </div>
  );
}
