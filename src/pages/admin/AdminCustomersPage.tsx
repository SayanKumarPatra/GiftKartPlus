import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronRight,
  Gift,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import {
  useOrders,
  useProductReviews,
  useProducts,
  useRegisteredCustomers,
} from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime, formatInr } from '../../utils/format';
import {
  getOrderBadgeClasses,
  getStatusDisplayLabel,
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import type {
  DemoOrder,
  ProductReview,
  RegisteredCustomer,
  SavedAddress,
} from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminToast,
} from '../../components/admin/AdminSharedUI';

type CustomerStatusFilter = 'ALL' | 'ACTIVE' | 'BLOCKED';
type CustomerDetailTab = 'ORDERS' | 'ADDRESSES' | 'REVIEWS';

interface ExtractedAddress {
  key: string;
  label?: string;
  isDefault?: boolean;
  source: 'SAVED' | 'ORDER';
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  pincode: string;
  zone?: string;
  lastUsedAt: string;
}

function isReviewEdited(review: ProductReview): boolean {
  if (!review.updatedAt || !review.createdAt) return false;
  const created = Date.parse(review.createdAt);
  const updated = Date.parse(review.updatedAt);
  return Number.isFinite(created) && Number.isFinite(updated) && updated - created > 1000;
}

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return formatDateTime(iso);
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function AdminCustomersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: customers } = useRegisteredCustomers();
  const { data: orders } = useOrders();
  const { data: reviews } = useProductReviews();
  const { data: products } = useProducts({ includeInactive: true });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>('ALL');
  const [visibleCount, setVisibleCount] = useState(25);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<CustomerDetailTab>('ORDERS');
  const [savedAddressesForSelected, setSavedAddressesForSelected] = useState<SavedAddress[]>([]);
  const [blockTarget, setBlockTarget] = useState<RegisteredCustomer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RegisteredCustomer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  const productImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.images?.[0]) {
        map.set(p.id, p.images[0]);
      }
    }
    return map;
  }, [products]);

  useEffect(() => {
    setVisibleCount(25);
  }, [search, statusFilter]);

  useEffect(() => {
    setDetailTab('ORDERS');
    if (!selectedId) {
      setSavedAddressesForSelected([]);
      return;
    }
    let cancelled = false;
    void services.community
      .adminListCustomerAddresses(selectedId)
      .then((list) => {
        if (!cancelled) setSavedAddressesForSelected(list);
      })
      .catch(() => {
        if (!cancelled) setSavedAddressesForSelected([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    const paramId = searchParams.get('customerId')?.trim();
    const paramEmail = searchParams.get('email')?.trim().toLowerCase();
    if (!paramId && !paramEmail) {
      setSelectedId(null);
      return;
    }
    const match = customers.find(
      (c) =>
        (paramId && c.id === paramId) ||
        (paramEmail && c.email.toLowerCase() === paramEmail)
    );
    if (match) {
      setSelectedId(match.id);
    }
  }, [customers, searchParams]);

  function openCustomerDetail(id: string) {
    setSelectedId(id);
    setSearchParams({ customerId: id });
  }

  function closeCustomerDetail() {
    setSelectedId(null);
    if (searchParams.has('customerId') || searchParams.has('email')) {
      setSearchParams({}, { replace: true });
    }
  }

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3200);
  }

  const orderIndex = useMemo(() => {
    const byId = new Map<string, DemoOrder[]>();
    const byEmail = new Map<string, DemoOrder[]>();
    for (const o of orders) {
      if (o.customerAccountId) {
        const list = byId.get(o.customerAccountId) ?? [];
        list.push(o);
        byId.set(o.customerAccountId, list);
      }
      const em = (o.customer.email || '').trim().toLowerCase();
      if (em) {
        const list = byEmail.get(em) ?? [];
        list.push(o);
        byEmail.set(em, list);
      }
    }
    return { byId, byEmail };
  }, [orders]);

  function getOrdersForCustomer(customer: RegisteredCustomer): DemoOrder[] {
    const seen = new Set<string>();
    const result: DemoOrder[] = [];
    const byIdList = orderIndex.byId.get(customer.id) ?? [];
    const byEmailList = orderIndex.byEmail.get(customer.email.toLowerCase()) ?? [];
    for (const o of [...byIdList, ...byEmailList]) {
      if (!seen.has(o.id)) {
        seen.add(o.id);
        result.push(o);
      }
    }
    return result.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  function getSpentForCustomer(customer: RegisteredCustomer): number {
    return getOrdersForCustomer(customer)
      .filter((o) => normalizeOrderStatus(o.fulfillmentStatus) !== 'Cancelled')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);
  }

  function getReviewsForCustomer(customer: RegisteredCustomer): ProductReview[] {
    const email = customer.email.trim().toLowerCase();
    return reviews
      .filter(
        (r) =>
          !r.isSampleData &&
          (r.customerId === customer.id ||
            (email && (r.customerEmail || '').trim().toLowerCase() === email))
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  const statusCounts = useMemo(() => {
    const blocked = customers.filter((c) => c.status === 'BLOCKED').length;
    return {
      ALL: customers.length,
      ACTIVE: customers.length - blocked,
      BLOCKED: blocked,
    };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'ACTIVE' && c.status === 'BLOCKED') return false;
      if (statusFilter === 'BLOCKED' && c.status !== 'BLOCKED') return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) ?? null,
    [customers, selectedId]
  );

  async function confirmToggleBlock() {
    if (!blockTarget) return;
    const nextStatus = blockTarget.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED';
    await services.customers.setCustomerStatus(blockTarget.id, nextStatus);
    await services.adminAuth.logActivity(
      `${nextStatus === 'BLOCKED' ? 'Blocked' : 'Unblocked'} customer ${blockTarget.email}`,
      'Customers Management'
    );
    setBlockTarget(null);
    showNotice(
      nextStatus === 'BLOCKED'
        ? `${blockTarget.fullName} has been blocked.`
        : `${blockTarget.fullName} has been unblocked.`
    );
  }

  async function confirmDeleteCustomer() {
    if (!deleteTarget) return;
    setDeletingCustomer(true);
    try {
      await services.deleteManagement.softDeleteCustomer(deleteTarget.id);
      const removedName = deleteTarget.fullName;
      if (selectedId === deleteTarget.id) {
        closeCustomerDetail();
      }
      setDeleteTarget(null);
      showNotice(`${removedName} moved to Recently Deleted.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete customer.',
        'error'
      );
    } finally {
      setDeletingCustomer(false);
    }
  }

  // =========================================================================
  // CUSTOMER DETAILS SCREEN (Reference Screen 4 Desktop + Compact Mobile)
  // =========================================================================
  if (selectedCustomer) {
    const customerOrders = getOrdersForCustomer(selectedCustomer);
    const customerReviews = getReviewsForCustomer(selectedCustomer);
    const totalSpent = customerOrders
      .filter((o) => normalizeOrderStatus(o.fulfillmentStatus) !== 'Cancelled')
      .reduce((sum, o) => sum + o.grandTotalInr, 0);
    const avgRating =
      customerReviews.length > 0
        ? customerReviews.reduce((s, r) => s + Number(r.rating || 0), 0) /
          customerReviews.length
        : 0;
    const isBlocked = selectedCustomer.status === 'BLOCKED';

    // Merge customer's saved addresses from customer_addresses + unique delivery addresses from real orders
    const uniqueAddresses: ExtractedAddress[] = [];
    const addrSeen = new Set<string>();
    for (const saved of savedAddressesForSelected) {
      const key = `${saved.addressLine1.trim().toLowerCase()}|${saved.pincode.trim()}|${saved.phone.trim()}`;
      if (!addrSeen.has(key) && saved.addressLine1.trim()) {
        addrSeen.add(key);
        uniqueAddresses.push({
          key: `saved-${saved.id}`,
          label: saved.label || 'Saved',
          isDefault: saved.isDefault,
          source: 'SAVED',
          fullName: saved.fullName,
          phone: saved.phone,
          addressLine1: saved.addressLine1,
          addressLine2: [saved.area, saved.landmark].filter(Boolean).join(', ') || undefined,
          city: saved.city,
          state: saved.state,
          pincode: saved.pincode,
          lastUsedAt: saved.createdAt,
        });
      }
    }
    for (const o of customerOrders) {
      const c = o.customer;
      const key = `${c.addressLine1.trim().toLowerCase()}|${c.pincode.trim()}|${c.phone.trim()}`;
      if (!addrSeen.has(key) && c.addressLine1.trim()) {
        addrSeen.add(key);
        uniqueAddresses.push({
          key,
          source: 'ORDER',
          fullName: c.fullName,
          phone: c.phone,
          addressLine1: c.addressLine1,
          addressLine2: c.addressLine2,
          city: c.city,
          state: c.state,
          pincode: c.pincode,
          zone: c.deliveryZoneNameSnapshot,
          lastUsedAt: o.createdAt,
        });
      }
    }

    return (
      <div className="space-y-2.5 pb-4 lg:space-y-5">
        <AdminToast
          message={toast?.message ?? null}
          tone={toast?.tone}
          onClose={() => setToast(null)}
        />

        {/* Mobile Back Pill (< 1024px) */}
        <button
          type="button"
          onClick={closeCustomerDetail}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#E1EAE5] bg-white px-3 text-[11.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] lg:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Customers</span>
        </button>

        {/* ===================================================================
            DESKTOP CUSTOMER PROFILE HEADER CARD (>= 1024px — Reference Screen 4)
           =================================================================== */}
        <section className="hidden items-center justify-between gap-6 rounded-2xl border border-[#E1EAE5] bg-white p-5 shadow-[0_8px_24px_-18px_rgba(7,91,67,0.18)] lg:flex">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#087A55] text-2xl font-extrabold text-white shadow-xs">
              {(selectedCustomer.fullName[0] || 'C').toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-[21px] font-extrabold tracking-tight text-[#172B25]">
                  {selectedCustomer.fullName}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                    isBlocked
                      ? 'bg-[#FEF2F2] text-[#BA1A1A]'
                      : 'bg-[#E8F7F0] text-[#075B43]'
                  }`}
                >
                  {!isBlocked && <ShieldCheck className="h-3.5 w-3.5" />}
                  <span>{isBlocked ? 'Blocked' : 'Verified'}</span>
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[#4A5C56]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Mail className="h-3.5 w-3.5 text-[#087A55]" />
                  {selectedCustomer.email || '—'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Phone className="h-3.5 w-3.5 text-[#087A55]" />
                  {selectedCustomer.phone || 'Not provided'}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBlockTarget(selectedCustomer)}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-bold transition-colors ${
                    isBlocked
                      ? 'border border-[#CBE4D8] bg-[#E8F7F0] text-[#075B43] hover:bg-[#D5F0E3]'
                      : 'border border-[#FCD34D] bg-[#FEF3C7] text-[#78350F] hover:bg-[#FDE68A]'
                  }`}
                >
                  {isBlocked ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Unblock Account</span>
                    </>
                  ) : (
                    <>
                      <Ban className="h-3.5 w-3.5" />
                      <span>Block Account</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedCustomer)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-[11.5px] font-bold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>

          {/* 4 Horizontal KPI Tiles */}
          <div className="grid shrink-0 grid-cols-4 gap-3">
            <div className="min-w-[112px] rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-[#71817A]">Total Orders</p>
              <p className="mt-1 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
                {customerOrders.length}
              </p>
            </div>
            <div className="min-w-[128px] rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-[#71817A]">Total Spent</p>
              <p className="mt-1 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
                {formatInr(totalSpent)}
              </p>
            </div>
            <div className="min-w-[112px] rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-[#71817A]">Reviews Given</p>
              <p className="mt-1 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
                {customerReviews.length}
              </p>
            </div>
            <div className="min-w-[112px] rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-4 py-3 text-center">
              <p className="text-[11px] font-semibold text-[#71817A]">Avg. Rating</p>
              <p className="mt-1 inline-flex items-center justify-center gap-1 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
                <span>{avgRating > 0 ? avgRating.toFixed(1) : '—'}</span>
                {avgRating > 0 && (
                  <Star className="h-4.5 w-4.5 fill-[#F59E0B] text-[#F59E0B]" />
                )}
              </p>
            </div>
          </div>
        </section>

        {/* Desktop Clean Underline Tabs (>= 1024px) */}
        <div className="hidden items-center gap-7 border-b border-[#E1EAE5] px-1 lg:flex">
          {(
            [
              { key: 'ORDERS', label: 'Order History' },
              { key: 'ADDRESSES', label: `Saved Addresses (${uniqueAddresses.length})` },
              { key: 'REVIEWS', label: `Reviews (${customerReviews.length})` },
            ] as { key: CustomerDetailTab; label: string }[]
          ).map((t) => {
            const active = detailTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setDetailTab(t.key)}
                className={`-mb-px cursor-pointer border-b-2 pb-3 text-[13.5px] font-extrabold transition-colors ${
                  active
                    ? 'border-[#087A55] text-[#087A55]'
                    : 'border-transparent text-[#4A5C56] hover:text-[#172B25]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* ===================================================================
            MOBILE CUSTOMER PROFILE IDENTITY CARD & TABS (< 1024px — Preserved)
           =================================================================== */}
        <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-14px_rgba(8,122,85,0.2)] lg:hidden">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E8F7F0] text-sm font-extrabold text-[#087A55]">
                {(selectedCustomer.fullName[0] || 'C').toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-extrabold text-[#172B25]">
                  {selectedCustomer.fullName}
                </p>
                <p className="truncate font-mono text-[10.5px] font-semibold text-[#71817A]">
                  ID: {selectedCustomer.id}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                isBlocked
                  ? 'bg-[#FEF2F2] text-[#BA1A1A]'
                  : 'bg-[#E8F7F0] text-[#075B43]'
              }`}
            >
              {isBlocked ? 'Blocked' : 'Active'}
            </span>
          </div>

          <div className="mt-2.5 space-y-1 border-t border-[#EDF3F0] pt-2.5 text-[11.5px] text-[#4A5C56]">
            <p className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#087A55]" />
              <span className="truncate font-semibold text-[#172B25]">
                {selectedCustomer.email || '—'}
              </span>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#087A55]" />
              <span className="font-semibold text-[#172B25]">
                {selectedCustomer.phone || 'Not provided'}
              </span>
            </p>
            <p className="text-[10.5px] text-[#71817A]">
              Registered: {formatDateTime(selectedCustomer.registeredAt)}
              {selectedCustomer.defaultCity ? ` · ${selectedCustomer.defaultCity}` : ''}
            </p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[#EDF3F0] pt-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#F5F8F7] p-2 text-center">
              <p className="text-[10px] font-bold text-[#71817A]">Orders</p>
              <p className="mt-0.5 text-[14px] font-extrabold tabular-nums text-[#172B25]">
                {customerOrders.length}
              </p>
            </div>
            <div className="rounded-xl bg-[#F5F8F7] p-2 text-center">
              <p className="text-[10px] font-bold text-[#71817A]">Total Spent</p>
              <p className="mt-0.5 text-[14px] font-extrabold tabular-nums text-[#087A55]">
                {formatInr(totalSpent)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F5F8F7] p-2 text-center">
              <p className="text-[10px] font-bold text-[#71817A]">Reviews</p>
              <p className="mt-0.5 text-[14px] font-extrabold tabular-nums text-[#172B25]">
                {customerReviews.length}
              </p>
            </div>
            <div className="rounded-xl bg-[#F5F8F7] p-2 text-center">
              <p className="text-[10px] font-bold text-[#71817A]">Avg Rating</p>
              <p className="mt-0.5 inline-flex items-center justify-center gap-1 text-[14px] font-extrabold tabular-nums text-[#087A55]">
                <span>{avgRating > 0 ? avgRating.toFixed(1) : '—'}</span>
                {avgRating > 0 && (
                  <Star className="h-3 w-3 fill-[#10A875] text-[#10A875]" />
                )}
              </p>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setBlockTarget(selectedCustomer)}
              className={`flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[11.5px] font-extrabold transition-colors ${
                isBlocked
                  ? 'border border-[#CBE4D8] bg-[#E8F7F0] text-[#075B43] hover:bg-[#D5F0E3]'
                  : 'border border-[#FCD34D] bg-[#FEF3C7] text-[#78350F] hover:bg-[#FDE68A]'
              }`}
            >
              {isBlocked ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Unblock</span>
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Block</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(selectedCustomer)}
              className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[11.5px] font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Delete</span>
            </button>
          </div>
        </div>

        {/* Mobile 3-Tab Switcher (< 1024px) */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[#E1EAE5] bg-white p-1 lg:hidden">
          {(
            [
              { key: 'ORDERS', label: `Orders (${customerOrders.length})` },
              { key: 'ADDRESSES', label: `Addresses (${uniqueAddresses.length})` },
              { key: 'REVIEWS', label: `Reviews (${customerReviews.length})` },
            ] as { key: CustomerDetailTab; label: string }[]
          ).map((t) => {
            const active = detailTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setDetailTab(t.key)}
                className={`h-8.5 cursor-pointer truncate rounded-xl px-1 text-[11px] font-extrabold transition-all ${
                  active
                    ? 'bg-[#087A55] text-white shadow-xs'
                    : 'text-[#4A5C56] hover:bg-[#F5F8F7]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Order History (Desktop 8/4 Split with Reviews Given Panel + Mobile List) */}
        {detailTab === 'ORDERS' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
            {/* Left (8 cols on Desktop): Order History Table / Mobile List */}
            <div className="overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_20px_-16px_rgba(8,122,85,0.18)] lg:col-span-8">
              {customerOrders.length === 0 ? (
                <p className="py-10 text-center text-xs font-medium text-[#71817A]">
                  No orders placed by this customer yet.
                </p>
              ) : (
                <>
                  {/* Desktop Order History Table */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#EDF3F0] bg-[#F8FBFA] text-[12px] font-bold text-[#4A5C56]">
                          <th className="px-5 py-3.5">Order ID</th>
                          <th className="px-4 py-3.5">Products</th>
                          <th className="px-4 py-3.5">Amount</th>
                          <th className="px-4 py-3.5">Status</th>
                          <th className="px-5 py-3.5 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF3F0] text-[13px]">
                        {customerOrders.map((order) => {
                          const st = normalizeOrderStatus(order.fulfillmentStatus);
                          const firstItem = order.items[0];
                          return (
                            <tr
                              key={order.id}
                              onClick={() => navigate(`/admin/orders?orderId=${order.id}`)}
                              className="cursor-pointer transition-colors hover:bg-[#F8FBFA]"
                            >
                              <td className="whitespace-nowrap px-5 py-3.5 font-extrabold text-[#172B25]">
                                #{order.orderNumber}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                                    {firstItem?.imageSnapshot ? (
                                      <img
                                        src={firstItem.imageSnapshot}
                                        alt={firstItem.productNameSnapshot}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-contain"
                                      />
                                    ) : (
                                      <Gift className="h-4 w-4 text-[#087A55]" />
                                    )}
                                  </div>
                                  <div className="min-w-0 max-w-[220px]">
                                    <p className="truncate font-bold text-[#172B25]">
                                      {firstItem?.productNameSnapshot || 'Gift Order'}
                                    </p>
                                    {order.items.length > 1 && (
                                      <p className="text-[11px] font-medium text-[#71817A]">
                                        +{order.items.length - 1} more item
                                        {order.items.length - 1 === 1 ? '' : 's'}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 font-extrabold tabular-nums text-[#172B25]">
                                {formatInr(order.grandTotalInr)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5">
                                <span
                                  className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${getOrderBadgeClasses(
                                    st
                                  )}`}
                                >
                                  {getStatusDisplayLabel(st)}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-5 py-3.5 text-right text-[12px] font-medium tabular-nums text-[#4A5C56]">
                                {formatShortDate(order.createdAt)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Order History List */}
                  <div className="divide-y divide-[#EDF3F0] p-3.5 lg:hidden">
                    {customerOrders.map((order) => {
                      const st = normalizeOrderStatus(order.fulfillmentStatus);
                      return (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => navigate(`/admin/orders?orderId=${order.id}`)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left transition-colors first:pt-0 last:pb-0 hover:bg-[#F5F8F7]/60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-[#172B25]">
                                #{order.orderNumber}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${getOrderBadgeClasses(
                                  st
                                )}`}
                              >
                                {getStatusDisplayLabel(st)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11.5px] text-[#4A5C56]">
                              {order.items
                                .map((i) => `${i.productNameSnapshot} ×${i.quantity}`)
                                .join(', ')}
                            </p>
                            <p className="mt-0.5 text-[10.5px] font-semibold text-[#71817A]">
                              {formatDateTime(order.createdAt)} · Payment:{' '}
                              {normalizePaymentStatus(order)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-sm font-extrabold tabular-nums text-[#087A55]">
                              {formatInr(order.grandTotalInr)}
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#71817A]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Right (4 cols on Desktop — Reference Screen 4): Reviews Given Panel */}
            <aside className="hidden rounded-2xl border border-[#E1EAE5] bg-white p-5 shadow-[0_8px_20px_-16px_rgba(8,122,85,0.18)] lg:col-span-4 lg:block">
              <div className="flex items-center justify-between border-b border-[#EDF3F0] pb-3">
                <h3 className="text-[15.5px] font-extrabold text-[#172B25]">
                  Reviews Given ({customerReviews.length})
                </h3>
                {customerReviews.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDetailTab('REVIEWS')}
                    className="cursor-pointer text-[12px] font-bold text-[#087A55] hover:underline"
                  >
                    View All
                  </button>
                )}
              </div>

              {customerReviews.length === 0 ? (
                <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBE0D6] bg-[#F8FBFA] px-4 py-8 text-center">
                  <Star className="h-6 w-6 text-[#9CA9A3]" />
                  <p className="mt-2 text-xs font-bold text-[#172B25]">No reviews yet</p>
                  <p className="mt-0.5 text-[11px] text-[#71817A]">
                    Submitted reviews will show up here automatically.
                  </p>
                </div>
              ) : (
                <div className="mt-3 divide-y divide-[#EDF3F0]">
                  {customerReviews.slice(0, 4).map((rev) => {
                    const thumb = productImageMap.get(rev.productId);
                    const edited = isReviewEdited(rev);
                    return (
                      <div key={rev.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={rev.productName}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <Package className="h-4.5 w-4.5 text-[#71817A]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="truncate text-[12.5px] font-extrabold text-[#172B25]">
                              {rev.productName}
                            </p>
                            {edited && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#E8F7F0] px-1.5 py-0.5 text-[9.5px] font-bold text-[#087A55]">
                                <Pencil className="h-2.5 w-2.5" />
                                Edited
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`h-3 w-3 ${
                                    s <= Math.round(rev.rating)
                                      ? 'fill-[#10A875] text-[#10A875]'
                                      : 'fill-[#E8F7F0] text-[#CBE4D8]'
                                  }`}
                                />
                              ))}
                            </span>
                            <span className="text-[11px] font-bold tabular-nums text-[#4A5C56]">
                              ({rev.rating.toFixed(1)})
                            </span>
                          </div>
                          {rev.comment && (
                            <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-[#4A5C56]">
                              &ldquo;{rev.comment}&rdquo;
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
        )}

        {/* TAB 2: Saved / Delivery Addresses */}
        {detailTab === 'ADDRESSES' && (
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_8px_20px_-16px_rgba(8,122,85,0.18)] lg:p-5">
            {uniqueAddresses.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#71817A]">
                <p>No delivery addresses recorded from orders yet.</p>
                {selectedCustomer.defaultCity && (
                  <p className="mt-1 font-semibold text-[#172B25]">
                    Default City: {selectedCustomer.defaultCity}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {uniqueAddresses.map((addr) => (
                  <div
                    key={addr.key}
                    className="flex items-start gap-3 rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-3.5 text-xs"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#087A55]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[13px] font-extrabold text-[#172B25]">
                          {addr.fullName} · {addr.phone}
                        </p>
                        {addr.source === 'SAVED' && (
                          <span className="rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[9.5px] font-extrabold text-[#075B43]">
                            {addr.label || 'Saved'}
                            {addr.isDefault ? ' · Default' : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-medium leading-relaxed text-[#4A5C56]">
                        {addr.addressLine1}
                        {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}, {addr.city},{' '}
                        {addr.state} —{' '}
                        <strong className="text-[#172B25]">{addr.pincode}</strong>
                      </p>
                      <p className="mt-1.5 text-[10.5px] font-semibold text-[#71817A]">
                        {addr.zone ? `Zone: ${addr.zone} · ` : ''}
                        {addr.source === 'SAVED' ? 'Saved' : 'Used in order'}{' '}
                        {formatDateTime(addr.lastUsedAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Customer Reviews */}
        {detailTab === 'REVIEWS' && (
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_8px_20px_-16px_rgba(8,122,85,0.18)] lg:p-5">
            {customerReviews.length === 0 ? (
              <p className="py-6 text-center text-xs font-medium text-[#71817A]">
                This customer has not submitted any product reviews yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {customerReviews.map((rev) => {
                  const thumb = productImageMap.get(rev.productId);
                  const edited = isReviewEdited(rev);
                  return (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-white">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={rev.productName}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-[#71817A]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-extrabold text-[#172B25]">
                              {rev.productName}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`h-3.5 w-3.5 ${
                                      s <= Math.round(rev.rating)
                                        ? 'fill-[#10A875] text-[#10A875]'
                                        : 'fill-white text-[#CBE4D8]'
                                    }`}
                                  />
                                ))}
                              </span>
                              {edited && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E8F7F0] px-1.5 py-0.5 text-[9.5px] font-bold text-[#087A55]">
                                  <Pencil className="h-2.5 w-2.5" />
                                  Edited
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            rev.isApproved
                              ? 'bg-[#E8F7F0] text-[#075B43]'
                              : 'bg-[#FEF3C7] text-[#78350F]'
                          }`}
                        >
                          {rev.isApproved ? 'Approved' : 'Hidden'}
                        </span>
                      </div>
                      {rev.comment && (
                        <p className="mt-2 text-[12px] leading-relaxed text-[#4A5C56]">
                          &ldquo;{rev.comment}&rdquo;
                        </p>
                      )}
                      <p className="mt-2 text-[10.5px] font-semibold text-[#71817A]">
                        {formatDateTime(rev.createdAt)}
                        {rev.photos && rev.photos.length > 0
                          ? ` · ${rev.photos.length} photo${rev.photos.length === 1 ? '' : 's'}`
                          : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <AdminConfirmDialog
          open={Boolean(blockTarget)}
          title={isBlocked ? 'Unblock Customer?' : 'Block Customer?'}
          message={
            isBlocked
              ? `Allow ${selectedCustomer.fullName} to log in and place orders on GiftKart again?`
              : `Blocking ${selectedCustomer.fullName} will prevent login and new orders while preserving all existing purchase records.`
          }
          confirmLabel={isBlocked ? 'Unblock' : 'Block Customer'}
          danger={!isBlocked}
          onConfirm={() => void confirmToggleBlock()}
          onCancel={() => setBlockTarget(null)}
        />

        <AdminConfirmDialog
          open={Boolean(deleteTarget)}
          title="Move Customer to Recently Deleted?"
          message="This customer will be removed from the active list and moved to Recently Deleted. You can restore them anytime with their original ID intact."
          confirmLabel="Delete Customer"
          danger
          loading={deletingCustomer}
          onConfirm={() => void confirmDeleteCustomer()}
          onCancel={() => {
            if (!deletingCustomer) setDeleteTarget(null);
          }}
        >
          {deleteTarget && (
            <div className="space-y-2">
              <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
                <p className="font-extrabold text-[#172B25]">{deleteTarget.fullName}</p>
                <p className="mt-0.5 text-[11.5px] text-[#4A5C56]">
                  {deleteTarget.email || '—'}
                </p>
                {deleteTarget.phone && (
                  <p className="text-[11px] text-[#71817A]">{deleteTarget.phone}</p>
                )}
              </div>
              <p className="text-[11.5px] leading-relaxed text-[#4A5C56]">
                Existing order history ({getOrdersForCustomer(deleteTarget).length}) and
                payment records will remain safely preserved.
              </p>
            </div>
          )}
        </AdminConfirmDialog>
      </div>
    );
  }

  // =========================================================================
  // ALL CUSTOMERS LIST (Desktop Data Table + Compact Mobile Cards)
  // =========================================================================
  return (
    <div className="space-y-2.5 pb-4 lg:space-y-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* Search + Status Filter Row */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#087A55]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer by name, email, or mobile..."
            className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white pl-9 pr-3 text-xs font-semibold text-[#172B25] placeholder:text-[#71817A] shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)] focus:border-[#087A55] focus:outline-none lg:h-11 lg:text-[13px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'ALL', label: `All (${statusCounts.ALL})` },
              { key: 'ACTIVE', label: `Active (${statusCounts.ACTIVE})` },
              { key: 'BLOCKED', label: `Blocked (${statusCounts.BLOCKED})` },
            ] as { key: CustomerStatusFilter; label: string }[]
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-all lg:h-10 lg:rounded-xl lg:px-4 lg:text-xs ${
                  active
                    ? 'bg-[#087A55] text-white shadow-xs'
                    : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/45'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <AdminEmptyState
          icon={<Users className="h-5 w-5" />}
          title={
            customers.length === 0
              ? 'Your customer list is empty.'
              : 'No matching customers found.'
          }
          description="Customers who sign in or place orders on GiftKart will automatically sync here."
        />
      ) : (
        <>
          {/* Desktop Table Layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(8,122,85,0.2)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs lg:text-[13px]">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F8FBFA] text-[11.5px] font-bold text-[#4A5C56]">
                    <th className="px-5 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Contact</th>
                    <th className="px-4 py-3.5 text-right">Orders &amp; Spent</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0]">
                  {filteredCustomers.slice(0, visibleCount).map((customer) => {
                    const orderCount = getOrdersForCustomer(customer).length;
                    const spent = getSpentForCustomer(customer);
                    const isBlocked = customer.status === 'BLOCKED';
                    return (
                      <tr key={customer.id} className="transition-colors hover:bg-[#F8FBFA]">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#087A55] text-sm font-extrabold text-white">
                              {(customer.fullName[0] || 'C').toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-extrabold text-[#172B25]">
                                {customer.fullName}
                              </p>
                              <p className="text-[11px] text-[#71817A]">
                                Joined {formatDateTime(customer.registeredAt)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#172B25]">
                            {customer.email || '—'}
                          </p>
                          <p className="text-[11.5px] text-[#71817A]">
                            {customer.phone || 'Not provided'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="font-extrabold tabular-nums text-[#087A55]">
                            {formatInr(spent)}
                          </p>
                          <p className="text-[11px] font-semibold text-[#4A5C56]">
                            {orderCount} order{orderCount === 1 ? '' : 's'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                              isBlocked
                                ? 'bg-[#FEF2F2] text-[#BA1A1A]'
                                : 'bg-[#E8F7F0] text-[#075B43]'
                            }`}
                          >
                            {isBlocked ? 'Blocked' : 'Active'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openCustomerDetail(customer.id)}
                              className="inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3.5 text-[12px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#087A55] hover:text-white"
                            >
                              <span>View Profile</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete customer ${customer.fullName}`}
                              title="Delete customer"
                              onClick={() => setDeleteTarget(customer)}
                              className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Compact Card List */}
          <div className="space-y-2 md:hidden">
            {filteredCustomers.slice(0, visibleCount).map((customer) => {
              const orderCount = getOrdersForCustomer(customer).length;
              const spent = getSpentForCustomer(customer);
              const isBlocked = customer.status === 'BLOCKED';
              return (
                <div
                  key={customer.id}
                  className="flex w-full items-center gap-2 rounded-2xl border border-[#E1EAE5] bg-white px-3 py-2 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]"
                >
                  <button
                    type="button"
                    onClick={() => openCustomerDetail(customer.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F7F0] text-xs font-extrabold text-[#087A55]">
                        {(customer.fullName[0] || 'C').toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-[13px] font-extrabold text-[#172B25]">
                            {customer.fullName}
                          </p>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              isBlocked
                                ? 'bg-[#FEF2F2] text-[#BA1A1A]'
                                : 'bg-[#E8F7F0] text-[#075B43]'
                            }`}
                          >
                            {isBlocked ? 'Blocked' : 'Active'}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#4A5C56]">
                          {customer.email}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] font-semibold text-[#71817A]">
                          {formatDateTime(customer.registeredAt)} · {formatInr(spent)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#087A55]">
                        <ShoppingBag className="h-3 w-3" />
                        {orderCount}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-[#71817A]" />
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Delete customer ${customer.fullName}`}
                    title="Delete customer"
                    onClick={() => setDeleteTarget(customer)}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors active:scale-95 hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {filteredCustomers.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 25)}
              className="flex h-10 w-full cursor-pointer items-center justify-center rounded-2xl border border-[#E1EAE5] bg-white text-xs font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
            >
              Load More Customers ({filteredCustomers.length - visibleCount} remaining)
            </button>
          )}
        </>
      )}

      {/* Customer Delete Confirmation Popup */}
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Move Customer to Recently Deleted?"
        message="This customer will be removed from the active customer list and moved to Recently Deleted. You can restore them anytime with their original ID preserved."
        confirmLabel="Delete Customer"
        danger
        loading={deletingCustomer}
        onConfirm={() => void confirmDeleteCustomer()}
        onCancel={() => {
          if (!deletingCustomer) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="space-y-2">
            <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
              <p className="font-extrabold text-[#172B25]">{deleteTarget.fullName}</p>
              <p className="mt-0.5 text-[11.5px] text-[#4A5C56]">
                {deleteTarget.email || '—'}
              </p>
              {deleteTarget.phone && (
                <p className="text-[11px] text-[#71817A]">{deleteTarget.phone}</p>
              )}
            </div>
            <p className="text-[11.5px] leading-relaxed text-[#4A5C56]">
              Existing order history ({getOrdersForCustomer(deleteTarget).length}) and payment
              records will remain safely preserved.
            </p>
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
