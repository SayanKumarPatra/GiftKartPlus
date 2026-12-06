import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Edit3,
  Film,
  Image as ImageIcon,
  Percent,
  Plus,
  Save,
  Tag,
  Trash2,
} from 'lucide-react';
import { useCoupons, useStoreSettings } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatInr } from '../../utils/format';
import type { Coupon, CouponDiscountType } from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
  AdminToggleSwitch,
} from '../../components/admin/AdminSharedUI';

interface OfferDraft {
  id: string;
  title: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  value: string;
  minOrderInr: string;
  maxDiscountInr: string;
  validFrom: string;
  validUntil: string;
  linkedBannerId: string;
  isActive: boolean;
}

const EMPTY_OFFER: OfferDraft = {
  id: '',
  title: '',
  code: '',
  description: '',
  discountType: 'PERCENTAGE',
  value: '',
  minOrderInr: '0',
  maxDiscountInr: '',
  validFrom: '',
  validUntil: '',
  linkedBannerId: '',
  isActive: true,
};

function getOfferStatus(coupon: Coupon): { label: string; badgeClass: string } {
  if (!coupon.isActive) {
    return { label: 'Inactive', badgeClass: 'bg-[#F0F6F3] text-[#71817A]' };
  }
  const today = new Date().toISOString().slice(0, 10);
  if (coupon.validUntil && today > coupon.validUntil.slice(0, 10)) {
    return { label: 'Expired', badgeClass: 'bg-[#FEF2F2] text-[#BA1A1A]' };
  }
  if (coupon.validFrom && today < coupon.validFrom.slice(0, 10)) {
    return { label: 'Scheduled', badgeClass: 'bg-[#FEF3C7] text-[#78350F]' };
  }
  return { label: 'Active', badgeClass: 'bg-[#E8F7F0] text-[#075B43]' };
}

export function AdminOffersPage() {
  const navigate = useNavigate();
  const { data: coupons } = useCoupons();
  const { data: settings } = useStoreSettings();
  const [searchParams, setSearchParams] = useSearchParams();

  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<OfferDraft>(EMPTY_OFFER);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  const banners = settings?.heroSlides ?? [];

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setDraft(EMPTY_OFFER);
      setEditorOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  function openNewOffer() {
    setDraft(EMPTY_OFFER);
    setEditorOpen(true);
  }

  function openEditOffer(coupon: Coupon) {
    setDraft({
      id: coupon.id,
      title: coupon.title || '',
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      value: String(coupon.value),
      minOrderInr: String(coupon.minOrderInr),
      maxDiscountInr: coupon.maxDiscountInr ? String(coupon.maxDiscountInr) : '',
      validFrom: coupon.validFrom?.slice(0, 10) || '',
      validUntil: coupon.validUntil?.slice(0, 10) || '',
      linkedBannerId: coupon.linkedBannerId || '',
      isActive: coupon.isActive,
    });
    setEditorOpen(true);
  }

  async function handleSaveOffer(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleanCode = draft.code.trim().toUpperCase().replace(/\s+/g, '');
    const numericValue = Number(draft.value);
    const minOrder = Math.max(0, Number(draft.minOrderInr) || 0);
    const maxDisc = draft.maxDiscountInr.trim() ? Number(draft.maxDiscountInr) : undefined;

    if (!cleanCode) {
      showNotice('Enter a valid coupon code (e.g. FESTIVE10).', 'error');
      return;
    }
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      showNotice('Enter a valid discount value.', 'error');
      return;
    }
    if (draft.discountType === 'PERCENTAGE' && numericValue > 90) {
      showNotice('Percentage discount cannot exceed 90%.', 'error');
      return;
    }
    if (draft.validFrom && draft.validUntil && draft.validFrom > draft.validUntil) {
      showNotice('End date must be on or after the start date.', 'error');
      return;
    }

    setSaving(true);
    try {
      const existing = draft.id ? coupons.find((c) => c.id === draft.id) : undefined;
      const saved: Coupon = {
        id: existing?.id || `offer-${Date.now()}`,
        code: cleanCode,
        title: draft.title.trim() || cleanCode,
        description:
          draft.description.trim() ||
          (draft.discountType === 'PERCENTAGE'
            ? `${numericValue}% off on orders above ${formatInr(minOrder)}`
            : `Flat ${formatInr(numericValue)} off on orders above ${formatInr(minOrder)}`),
        discountType: draft.discountType,
        value: numericValue,
        minOrderInr: minOrder,
        maxDiscountInr:
          maxDisc && Number.isFinite(maxDisc) && maxDisc > 0 ? maxDisc : undefined,
        validFrom: draft.validFrom || undefined,
        validUntil: draft.validUntil || undefined,
        linkedBannerId: draft.linkedBannerId || undefined,
        isActive: draft.isActive,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      await services.promotions.upsertCoupon(saved);
      await services.adminAuth.logActivity(
        existing ? `Updated offer ${cleanCode}` : `Created offer ${cleanCode}`,
        'Offers & Promotions'
      );
      setEditorOpen(false);
      showNotice(
        existing
          ? `Offer ${cleanCode} saved!`
          : `Offer ${cleanCode} saved & ready for checkout!`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not save offer.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(coupon: Coupon, nextActive: boolean) {
    try {
      await services.promotions.upsertCoupon({ ...coupon, isActive: nextActive });
      await services.adminAuth.logActivity(
        `${nextActive ? 'Activated' : 'Deactivated'} offer ${coupon.code}`,
        'Offers & Promotions'
      );
      showNotice(`Offer ${coupon.code} ${nextActive ? 'activated' : 'paused'}.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to update offer.', 'error');
    }
  }

  async function confirmDeleteOffer() {
    if (!deleteTarget) return;
    try {
      await services.promotions.deleteCoupon(deleteTarget.id);
      await services.adminAuth.logActivity(
        `Deleted offer ${deleteTarget.code}`,
        'Offers & Promotions'
      );
      setDeleteTarget(null);
      showNotice('Offer deleted.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to delete offer.', 'error');
    }
  }

  return (
    <div className="space-y-3.5 pb-6">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* Screen 11 Unified 3-Tab Switcher: Banner Settings | 3D Banner | Offers */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#E1EAE5] bg-white p-1.5 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]">
        <button
          type="button"
          onClick={() => navigate('/admin/banners')}
          className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold text-[#4A5C56] transition-all hover:bg-[#F5F8F7]"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>Banner Settings</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/admin/banners?tab=3d')}
          className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold text-[#4A5C56] transition-all hover:bg-[#F5F8F7]"
        >
          <Film className="h-3.5 w-3.5" />
          <span>3D Banner</span>
        </button>
        <button
          type="button"
          className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-[11.5px] font-extrabold text-white shadow-xs"
        >
          <Percent className="h-3.5 w-3.5" />
          <span>Offers</span>
        </button>
      </div>

      <div className="px-0.5">
        <p className="text-[13.5px] font-extrabold text-[#172B25]">
          Coupons &amp; Promotional Offers
        </p>
        <p className="text-[11.5px] text-[#71817A]">
          Automatically validated before checkout with expiry handling
        </p>
      </div>

      {/* Offers List */}
      {coupons.length === 0 ? (
        <AdminEmptyState
          icon={<Percent className="h-5 w-5" />}
          title="No offers or coupons created yet."
          description="Create percentage or flat ₹ coupon codes with optional validity schedules."
        />
      ) : (
        <div className="space-y-2.5">
          {coupons.map((coupon) => {
            const status = getOfferStatus(coupon);
            const linkedBanner = banners.find((b) => b.id === coupon.linkedBannerId);
            return (
              <div
                key={coupon.id}
                className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                      {coupon.discountType === 'PERCENTAGE' ? (
                        <Percent className="h-5 w-5" />
                      ) : (
                        <Tag className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-extrabold tracking-wide text-[#172B25]">
                          {coupon.code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${status.badgeClass}`}
                        >
                          {status.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12px] font-bold text-[#087A55]">
                        {coupon.discountType === 'PERCENTAGE'
                          ? `${coupon.value}% OFF`
                          : `Flat ${formatInr(coupon.value)} OFF`}
                        {coupon.minOrderInr > 0
                          ? ` · Min ${formatInr(coupon.minOrderInr)}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-[#4A5C56]">
                        {coupon.description}
                      </p>
                      {(coupon.validFrom || coupon.validUntil) && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#71817A]">
                          <Calendar className="h-3 w-3 text-[#087A55]" />
                          <span>
                            {coupon.validFrom ? coupon.validFrom.slice(0, 10) : 'Now'} →{' '}
                            {coupon.validUntil
                              ? coupon.validUntil.slice(0, 10)
                              : 'No expiry'}
                          </span>
                        </p>
                      )}
                      {linkedBanner && (
                        <p className="mt-0.5 text-[11px] font-semibold text-[#087A55]">
                          Linked Banner: {linkedBanner.titlePrefix}
                        </p>
                      )}
                    </div>
                  </div>

                  <AdminToggleSwitch
                    checked={coupon.isActive}
                    onChange={(next) => void handleToggleActive(coupon, next)}
                    label={`Toggle ${coupon.code}`}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-[#EDF3F0] pt-2">
                  <button
                    type="button"
                    onClick={() => openEditOffer(coupon)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] hover:bg-[#087A55] hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(coupon)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 text-[11.5px] font-bold text-[#BA1A1A] hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Primary Create Offer Button */}
      <button
        type="button"
        onClick={openNewOffer}
        className="flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#087A55] px-5 text-[13.5px] font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(8,122,85,0.6)] transition-all hover:bg-[#075B43] active:scale-[0.98]"
      >
        <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
        <span>Create New Offer</span>
      </button>

      {/* Create / Edit Offer Modal */}
      <AdminSheetModal
        open={editorOpen}
        title={draft.id ? 'Edit Offer / Coupon' : 'Create Offer / Coupon'}
        subtitle="Applied live at GiftKart checkout"
        onClose={() => setEditorOpen(false)}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="h-11 flex-1 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveOffer()}
              className="flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-sm hover:bg-[#075B43] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Offer'}</span>
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveOffer} noValidate className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Coupon Code *
              </label>
              <input
                type="text"
                value={draft.code}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    code: e.target.value.toUpperCase(),
                  }))
                }
                placeholder="FESTIVE10"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-extrabold uppercase text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Discount Type
              </label>
              <select
                value={draft.discountType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    discountType: e.target.value as CouponDiscountType,
                  }))
                }
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-bold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FLAT_INR">Flat Amount (₹)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Discount Value ({draft.discountType === 'PERCENTAGE' ? '%' : '₹'}) *
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={draft.value}
                onChange={(e) => setDraft((prev) => ({ ...prev, value: e.target.value }))}
                placeholder={draft.discountType === 'PERCENTAGE' ? '10' : '100'}
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Min Order (₹)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.minOrderInr}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, minOrderInr: e.target.value }))
                }
                placeholder="499"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Start Date
              </label>
              <input
                type="date"
                value={draft.validFrom}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, validFrom: e.target.value }))
                }
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                End Date (Auto Expiry)
              </label>
              <input
                type="date"
                value={draft.validUntil}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, validUntil: e.target.value }))
                }
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {banners.length > 0 && (
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Link to Sliding Banner (Optional)
              </label>
              <select
                value={draft.linkedBannerId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, linkedBannerId: e.target.value }))
                }
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              >
                <option value="">None</option>
                {banners.map((b) => (
                  <option key={b.id} value={b.id}>
                    {`${b.titlePrefix} ${b.titleHighlight}`.trim() || b.id}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
              Offer Description
            </label>
            <input
              type="text"
              value={draft.description}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Short note shown to customers..."
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5">
            <span className="text-xs font-bold text-[#172B25]">Offer Active</span>
            <AdminToggleSwitch
              checked={draft.isActive}
              onChange={(next) => setDraft((prev) => ({ ...prev, isActive: next }))}
              label="Toggle offer active status"
            />
          </div>
        </form>
      </AdminSheetModal>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Offer?"
        message={`Remove coupon code "${deleteTarget?.code ?? ''}"? Customers will no longer be able to apply it.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDeleteOffer()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
