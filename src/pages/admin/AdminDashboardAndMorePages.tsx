import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LogOut,
  Megaphone,
  Package,
  Pencil,
  Percent,
  PlusCircle,
  RefreshCw,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  useCategories,
  useOrders,
  useProductReviews,
  useProducts,
  useRegisteredCustomers,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { formatDateTime } from '../../utils/format';
import { normalizeOrderStatus } from '../../utils/orderLifecycle';

const MOBILE_QUICK_ACTIONS = [
  {
    to: '/admin/products',
    label: 'Products',
    Icon: Package,
    bg: 'bg-[#E8F7F0]',
    fg: 'text-[#087A55]',
  },
  {
    to: '/admin/orders',
    label: 'Orders',
    Icon: ShoppingBag,
    bg: 'bg-[#E0F2FE]',
    fg: 'text-[#0369A1]',
  },
  {
    to: '/admin/banners',
    label: 'Banners',
    Icon: ImageIcon,
    bg: 'bg-[#FEF3C7]',
    fg: 'text-[#B45309]',
  },
  {
    to: '/admin/customers',
    label: 'Customers',
    Icon: Users,
    bg: 'bg-[#EEF2FF]',
    fg: 'text-[#4338CA]',
  },
];

const DESKTOP_QUICK_ACTIONS = [
  {
    to: '/admin/products?new=1',
    label: 'Add Product',
    Icon: PlusCircle,
  },
  {
    to: '/admin/orders',
    label: 'Update Order',
    Icon: Truck,
  },
  {
    to: '/admin/reviews',
    label: 'Manage Reviews',
    Icon: Star,
  },
  {
    to: '/admin/banners',
    label: 'Edit Banners',
    Icon: ImageIcon,
  },
];

function formatRelativeOrDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return formatDateTime(iso);
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} min ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} hr ago`;
  return formatDateTime(iso);
}

export function AdminDashboardPage() {
  const { adminSession } = useAuth();
  const { data: orders, refresh: refreshOrders } = useOrders();
  const { data: products, refresh: refreshProducts } = useProducts({ includeInactive: true });
  const { data: customers, refresh: refreshCustomers } = useRegisteredCustomers();
  const { data: reviews, refresh: refreshReviews } = useProductReviews();
  const { refresh: refreshCategories } = useCategories(true);
  const { refresh: refreshSettings } = useStoreSettings();

  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  async function handleLiveSync() {
    if (syncing) return;
    setSyncing(true);
    try {
      await Promise.all([
        refreshOrders(),
        refreshProducts(),
        refreshCustomers(),
        refreshReviews(),
        refreshCategories(),
        refreshSettings(),
      ]);
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    } finally {
      setSyncing(false);
    }
  }

  // Real product image lookup for Recent Reviews
  const productImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.images[0]) map.set(p.id, p.images[0]);
    }
    return map;
  }, [products]);

  // Real KPI calculations (Zero demo / hardcoded numbers)
  const realReviews = useMemo(
    () => reviews.filter((r) => !r.isSampleData),
    [reviews]
  );
  const totalOrdersCount = orders.length;
  const totalCustomersCount = customers.length;
  const verifiedReviewsCount = realReviews.length;
  const reviewsWithPhotosCount = useMemo(
    () => realReviews.filter((r) => Array.isArray(r.photos) && r.photos.length > 0).length,
    [realReviews]
  );

  const recent7dReviewsCount = useMemo(() => {
    const cutoff = Date.now() - 7 * 86_400_000;
    return realReviews.filter((r) => Date.parse(r.createdAt) >= cutoff).length;
  }, [realReviews]);

  const averageRating = useMemo(() => {
    if (realReviews.length === 0) return null;
    const sum = realReviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    return sum / realReviews.length;
  }, [realReviews]);

  // Real Orders by Status breakdown
  const statusBreakdown = useMemo(() => {
    let placed = 0;
    let processing = 0;
    let shipped = 0;
    let delivered = 0;
    let cancelled = 0;

    for (const order of orders) {
      const canonical = normalizeOrderStatus(order.fulfillmentStatus);
      if (canonical === 'New Order') {
        placed += 1;
      } else if (canonical === 'Processing' || canonical === 'Packed') {
        processing += 1;
      } else if (
        canonical === 'Shipped' ||
        canonical === 'In Transit' ||
        canonical === 'Out for Delivery'
      ) {
        shipped += 1;
      } else if (canonical === 'Delivered') {
        delivered += 1;
      } else {
        cancelled += 1;
      }
    }

    const total = Math.max(1, orders.length);
    return [
      {
        label: 'Order Placed (Pending)',
        shortLabel: 'Order Placed',
        queryStatus: 'New Order',
        count: placed,
        percent: Math.round((placed / total) * 100),
        dot: 'bg-[#1D4ED8]',
        bar: 'bg-[#1D4ED8]',
        pill: 'bg-[#DBEAFE] text-[#1E3A8A]',
        Icon: Package,
        iconBg: 'bg-[#E8F7F0]',
        iconFg: 'text-[#087A55]',
      },
      {
        label: 'Processing',
        shortLabel: 'Processing',
        queryStatus: 'Processing',
        count: processing,
        percent: Math.round((processing / total) * 100),
        dot: 'bg-[#D97706]',
        bar: 'bg-[#D97706]',
        pill: 'bg-[#FEF3C7] text-[#78350F]',
        Icon: RefreshCw,
        iconBg: 'bg-[#E8F7F0]',
        iconFg: 'text-[#087A55]',
      },
      {
        label: 'Shipped',
        shortLabel: 'Shipped',
        queryStatus: 'Shipped',
        count: shipped,
        percent: Math.round((shipped / total) * 100),
        dot: 'bg-[#0891B2]',
        bar: 'bg-[#0891B2]',
        pill: 'bg-[#CFFAFE] text-[#155E75]',
        Icon: Truck,
        iconBg: 'bg-[#FEF3C7]',
        iconFg: 'text-[#D97706]',
      },
      {
        label: 'Delivered',
        shortLabel: 'Delivered',
        queryStatus: 'Delivered',
        count: delivered,
        percent: Math.round((delivered / total) * 100),
        dot: 'bg-[#087A55]',
        bar: 'bg-[#10A875]',
        pill: 'bg-[#E8F7F0] text-[#075B43]',
        Icon: CheckCircle2,
        iconBg: 'bg-[#E8F7F0]',
        iconFg: 'text-[#087A55]',
      },
      {
        label: 'Cancelled',
        shortLabel: 'Cancelled',
        queryStatus: 'Exceptions',
        count: cancelled,
        percent: Math.round((cancelled / total) * 100),
        dot: 'bg-[#BA1A1A]',
        bar: 'bg-[#BA1A1A]',
        pill: 'bg-[#FEE2E2] text-[#991B1B]',
        Icon: XCircle,
        iconBg: 'bg-[#FEF2F2]',
        iconFg: 'text-[#DC2626]',
      },
    ];
  }, [orders]);

  const recentReviews = useMemo(
    () =>
      [...realReviews]
        .sort((a, b) => {
          const timeA = Math.max(Date.parse(a.updatedAt || '') || 0, Date.parse(a.createdAt) || 0);
          const timeB = Math.max(Date.parse(b.updatedAt || '') || 0, Date.parse(b.createdAt) || 0);
          return timeB - timeA;
        })
        .slice(0, 5),
    [realReviews]
  );

  const firstName =
    adminSession?.displayName?.trim().split(/\s+/)[0] || 'Admin';

  return (
    <>
      {/* =====================================================================
          PREMIUM DESKTOP DASHBOARD (>= 1024px — Reference Screen 1 Layout)
         ===================================================================== */}
      <div className="hidden space-y-5 lg:block">
        {/* Row 1: 4 Horizontal Summary KPI Cards */}
        <section aria-label="Store KPIs" className="grid grid-cols-4 gap-4">
          <Link
            to="/admin/orders"
            className="flex items-center gap-4 rounded-2xl border border-[#E1EAE5] bg-white px-5 py-4 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.18)] transition-all hover:-translate-y-0.5 hover:border-[#10A875]/60"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
              <ShoppingBag className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[#4A5C56]">
                Total Orders
              </p>
              <p className="mt-0.5 text-[28px] font-extrabold leading-tight tabular-nums text-[#172B25]">
                {totalOrdersCount.toLocaleString('en-IN')}
              </p>
            </div>
          </Link>

          <Link
            to="/admin/customers"
            className="flex items-center gap-4 rounded-2xl border border-[#E1EAE5] bg-white px-5 py-4 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.18)] transition-all hover:-translate-y-0.5 hover:border-[#10A875]/60"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
              <Users className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[#4A5C56]">
                Total Customers
              </p>
              <p className="mt-0.5 text-[28px] font-extrabold leading-tight tabular-nums text-[#172B25]">
                {totalCustomersCount.toLocaleString('en-IN')}
              </p>
            </div>
          </Link>

          <Link
            to="/admin/reviews"
            className="flex items-center gap-4 rounded-2xl border border-[#E1EAE5] bg-white px-5 py-4 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.18)] transition-all hover:-translate-y-0.5 hover:border-[#10A875]/60"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7]/75 text-[#D97706]">
              <Star className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[#4A5C56]">
                Verified Reviews
              </p>
              <div className="mt-0.5 flex items-center gap-2">
                <p className="text-[28px] font-extrabold leading-tight tabular-nums text-[#172B25]">
                  {verifiedReviewsCount.toLocaleString('en-IN')}
                </p>
                {recent7dReviewsCount > 0 && (
                  <span className="rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[11px] font-extrabold tabular-nums text-[#087A55]">
                    +{recent7dReviewsCount}
                  </span>
                )}
              </div>
            </div>
          </Link>

          <Link
            to="/admin/reviews"
            className="flex items-center gap-4 rounded-2xl border border-[#E1EAE5] bg-white px-5 py-4 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.18)] transition-all hover:-translate-y-0.5 hover:border-[#10A875]/60"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7]/75 text-[#D97706]">
              <Star className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[#4A5C56]">
                Avg. Rating
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <p className="text-[28px] font-extrabold leading-tight tabular-nums text-[#172B25]">
                  {averageRating !== null ? averageRating.toFixed(1) : '—'}
                </p>
                {averageRating !== null && (
                  <Star className="h-5 w-5 fill-[#F59E0B] text-[#F59E0B]" />
                )}
              </div>
              <p className="text-[11px] font-medium text-[#71817A]">
                ({verifiedReviewsCount} {verifiedReviewsCount === 1 ? 'Review' : 'Reviews'})
              </p>
            </div>
          </Link>
        </section>

        {/* Row 2: 5-Column Horizontal Orders by Status Strip */}
        <section aria-label="Orders by Status" className="grid grid-cols-5 gap-3.5">
          {statusBreakdown.map((item) => {
            const StatusIcon = item.Icon;
            return (
              <Link
                key={item.shortLabel}
                to={`/admin/orders?status=${encodeURIComponent(item.queryStatus)}`}
                className="flex items-center gap-3.5 rounded-2xl border border-[#E1EAE5] bg-white px-4 py-3.5 shadow-[0_6px_18px_-14px_rgba(7,91,67,0.16)] transition-all hover:-translate-y-0.5 hover:border-[#10A875]/60"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.iconBg} ${item.iconFg}`}
                >
                  <StatusIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold text-[#4A5C56]">
                    {item.shortLabel}
                  </p>
                  <p className="mt-0.5 text-[22px] font-extrabold leading-tight tabular-nums text-[#172B25]">
                    {item.count.toLocaleString('en-IN')}
                  </p>
                </div>
              </Link>
            );
          })}
        </section>

        {/* Row 3: 2-Column Split — Recent Reviews (Left 8 cols) + Quick Actions (Right 4 cols) */}
        <div className="grid grid-cols-12 gap-5">
          {/* Left: Recent Reviews */}
          <section className="col-span-8 rounded-2xl border border-[#E1EAE5] bg-white p-5 shadow-[0_8px_24px_-18px_rgba(7,91,67,0.18)]">
            <div className="flex items-center justify-between gap-3 border-b border-[#EDF3F0] pb-3.5">
              <h2 className="text-[17px] font-extrabold tracking-tight text-[#172B25]">
                Recent Reviews
              </h2>
              <Link
                to="/admin/reviews"
                className="inline-flex items-center gap-1 text-[13px] font-bold text-[#087A55] transition-colors hover:text-[#075B43]"
              >
                <span>View All</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {recentReviews.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBE0D6] bg-[#F5F8F7] px-6 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                  <Star className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-extrabold text-[#172B25]">
                  No customer reviews yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-[#4A5C56]">
                  Verified customer reviews submitted on delivered orders will sync here live.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EDF3F0]">
                {recentReviews.map((rev) => {
                  const img = productImageMap.get(rev.productId);
                  const edited =
                    Boolean(rev.updatedAt && rev.createdAt) &&
                    Date.parse(rev.updatedAt || '') - Date.parse(rev.createdAt) > 1000;
                  const ts = edited && rev.updatedAt ? rev.updatedAt : rev.createdAt;
                  return (
                    <Link
                      key={rev.id}
                      to="/admin/reviews"
                      className="grid grid-cols-12 items-center gap-4 py-3.5 transition-colors hover:bg-[#F8FBFA]"
                    >
                      {/* Product Thumbnail + Name + Customer */}
                      <div className="col-span-5 flex min-w-0 items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                          {img ? (
                            <img
                              src={img}
                              alt={rev.productName}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-[#71817A]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                            {rev.productName || 'GiftKart Product'}
                          </p>
                          <p className="mt-0.5 truncate text-[12px] font-medium text-[#71817A]">
                            by {rev.authorName}
                          </p>
                        </div>
                      </div>

                      {/* Green Stars + Review Comment */}
                      <div className="col-span-5 min-w-0">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`h-3.5 w-3.5 ${
                                n <= Math.round(rev.rating)
                                  ? 'fill-[#10A875] text-[#10A875]'
                                  : 'fill-[#E8F7F0] text-[#CBE4D8]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[12.5px] text-[#4A5C56]">
                          {rev.comment || 'Rated without written comment.'}
                        </p>
                      </div>

                      {/* Timestamp + Edited Badge */}
                      <div className="col-span-2 flex flex-col items-end justify-center gap-1 text-right">
                        <span className="whitespace-nowrap text-[11px] font-medium text-[#71817A]">
                          {formatRelativeOrDate(ts)}
                        </span>
                        {edited && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold text-[#087A55]">
                            <Pencil className="h-2.5 w-2.5" />
                            Edited
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Quick Actions Card */}
          <section className="col-span-4 flex flex-col justify-between rounded-2xl border border-[#E1EAE5] bg-white p-5 shadow-[0_8px_24px_-18px_rgba(7,91,67,0.18)]">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-[#EDF3F0] pb-3.5">
                <h2 className="text-[17px] font-extrabold tracking-tight text-[#172B25]">
                  Quick Actions
                </h2>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleLiveSync()}
                  title={lastSyncedAt ? `Last synced at ${lastSyncedAt}` : 'Refresh live store data'}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-[11.5px] font-bold text-[#087A55] transition-colors hover:bg-[#E8F7F0] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing' : 'Sync'}</span>
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {DESKTOP_QUICK_ACTIONS.map(({ to, label, Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="flex h-12 items-center gap-3.5 rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] px-4 text-[13.5px] font-bold text-[#172B25] transition-all hover:border-[#087A55] hover:bg-[#E8F7F0] hover:text-[#075B43]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span>{label}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-3.5 py-2.5 text-[11.5px]">
              <span className="font-semibold text-[#4A5C56]">Catalog Products</span>
              <span className="font-extrabold tabular-nums text-[#087A55]">
                {products.length} Active
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* =====================================================================
          COMPACT MOBILE DASHBOARD (< 1024px — Preserved Unchanged)
         ===================================================================== */}
      <div className="space-y-3.5 lg:hidden">
        {/* Welcome Row + Live Sync Action */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className="truncate text-[18px] font-extrabold tracking-tight text-[#172B25] sm:text-[20px]">
              Welcome, {firstName}
            </h2>
            <p className="truncate text-[11.5px] font-medium text-[#4A5C56]">
              {lastSyncedAt
                ? `Live store overview · Synced ${lastSyncedAt}`
                : 'Live store overview'}
            </p>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleLiveSync()}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#CBE0D6] bg-white px-3 text-[11.5px] font-extrabold text-[#087A55] shadow-xs transition-colors hover:bg-[#E8F7F0] active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing' : 'Sync'}</span>
          </button>
        </div>

        {/* 4 Borderless Quick Actions */}
        <section aria-label="Quick Actions" className="grid grid-cols-4 gap-2 sm:gap-2.5">
          {MOBILE_QUICK_ACTIONS.map(({ to, label, Icon, bg, fg }) => (
            <Link
              key={to}
              to={to}
              className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl bg-white px-1.5 py-2.5 text-center shadow-[0_6px_16px_-14px_rgba(7,91,67,0.28)] ring-1 ring-[#E1EAE5]/90 transition-all hover:-translate-y-0.5 hover:ring-[#10A875]/45 active:scale-[0.97]"
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${bg} ${fg}`}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="w-full truncate text-[11px] font-bold text-[#172B25]">
                {label}
              </span>
            </Link>
          ))}
        </section>

        {/* 4 KPI Summary Cards */}
        <section aria-label="Store KPIs" className="grid grid-cols-2 gap-2.5">
          <Link
            to="/admin/orders"
            className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.25)] transition-colors hover:border-[#10A875]/50"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-bold text-[#4A5C56]">
                Total Orders
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                <ShoppingBag className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className="mt-2 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
              {totalOrdersCount}
            </p>
            <p className="mt-1 truncate text-[10.5px] font-semibold text-[#087A55]">
              {products.length} catalog products
            </p>
          </Link>

          <Link
            to="/admin/customers"
            className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.25)] transition-colors hover:border-[#10A875]/50"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-bold text-[#4A5C56]">
                Customers
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#4338CA]">
                <Users className="h-3.5 w-3.5" />
              </span>
            </div>
            <p className="mt-2 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
              {totalCustomersCount}
            </p>
            <p className="mt-1 truncate text-[10.5px] font-semibold text-[#4A5C56]">
              Registered accounts
            </p>
          </Link>

          <Link
            to="/admin/reviews"
            className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.25)] transition-colors hover:border-[#10A875]/50"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-bold text-[#4A5C56]">
                Verified Reviews
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#10A875]">
                <Star className="h-3.5 w-3.5 fill-[#10A875]" />
              </span>
            </div>
            <p className="mt-2 text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
              {verifiedReviewsCount}
            </p>
            <p className="mt-1 truncate text-[10.5px] font-semibold text-[#087A55]">
              {reviewsWithPhotosCount} with photos
            </p>
          </Link>

          <Link
            to="/admin/reviews"
            className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.25)] transition-colors hover:border-[#10A875]/50"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-bold text-[#4A5C56]">
                Avg. Rating
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                <Star className="h-3.5 w-3.5 fill-[#087A55]" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <p className="text-[22px] font-extrabold leading-none tabular-nums text-[#172B25]">
                {averageRating !== null ? averageRating.toFixed(1) : '—'}
              </p>
              {averageRating !== null && (
                <span className="text-[11px] font-extrabold text-[#10A875]">/ 5.0</span>
              )}
            </div>
            <p className="mt-1 truncate text-[10.5px] font-semibold text-[#4A5C56]">
              {verifiedReviewsCount > 0 ? 'Delivered orders' : 'No ratings yet'}
            </p>
          </Link>
        </section>

        {/* Mobile Orders by Status & Recent Reviews */}
        <div className="grid grid-cols-1 gap-3">
          <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.2)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[14px] font-extrabold text-[#172B25]">
                  Orders by Status
                </h3>
                <p className="text-[11px] text-[#4A5C56]">
                  Tap any status to filter All Orders
                </p>
              </div>
              <Link
                to="/admin/orders"
                className="shrink-0 text-[11.5px] font-extrabold text-[#087A55] hover:underline"
              >
                View All
              </Link>
            </div>

            <div className="mt-3 space-y-1.5">
              {statusBreakdown.map((item) => (
                <Link
                  key={item.label}
                  to={`/admin/orders?status=${encodeURIComponent(item.queryStatus)}`}
                  className="-mx-2 block rounded-xl px-2 py-1.5 transition-colors hover:bg-[#F5F8F7]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="flex min-w-0 items-center gap-2 font-bold text-[#172B25]">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums ${item.pill}`}
                    >
                      {item.count}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EDF3F0]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${item.bar}`}
                      style={{
                        width: `${
                          orders.length > 0 ? Math.max(item.count > 0 ? 6 : 0, item.percent) : 0
                        }%`,
                      }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_18px_-16px_rgba(7,91,67,0.2)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[14px] font-extrabold text-[#172B25]">
                  Recent Reviews
                </h3>
                <p className="text-[11px] text-[#4A5C56]">
                  Verified customer feedback &amp; ratings
                </p>
              </div>
              <Link
                to="/admin/reviews"
                className="shrink-0 text-[11.5px] font-extrabold text-[#087A55] hover:underline"
              >
                Manage
              </Link>
            </div>

            {recentReviews.length === 0 ? (
              <div className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBE0D6] bg-[#F5F8F7] px-4 py-6 text-center">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                  <Star className="h-4.5 w-4.5" />
                </span>
                <p className="mt-2 text-xs font-extrabold text-[#172B25]">
                  No customer reviews yet
                </p>
                <p className="mt-0.5 text-[11px] text-[#4A5C56]">
                  Reviews submitted on delivered orders will appear here live.
                </p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#EDF3F0]">
                {recentReviews.map((rev) => {
                  const img = productImageMap.get(rev.productId);
                  const edited =
                    Boolean(rev.updatedAt && rev.createdAt) &&
                    Date.parse(rev.updatedAt || '') - Date.parse(rev.createdAt) > 1000;
                  return (
                    <Link
                      key={rev.id}
                      to="/admin/reviews"
                      className="flex items-start gap-2.5 py-2.5 transition-colors first:pt-0 last:pb-0 hover:bg-[#F5F8F7]/60"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                        {img ? (
                          <img
                            src={img}
                            alt={rev.productName}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Package className="h-4 w-4 text-[#71817A]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <p className="truncate text-[12px] font-extrabold text-[#172B25]">
                              {rev.productName || 'GiftKart Product'}
                            </p>
                            {edited && (
                              <span className="shrink-0 rounded-full bg-[#DBEAFE] px-1.5 py-0.5 text-[9px] font-bold text-[#1E3A8A]">
                                Edited
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`h-3 w-3 ${
                                  n <= rev.rating
                                    ? 'fill-[#10A875] text-[#10A875]'
                                    : 'text-[#D0DDD7]'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#4A5C56]">
                          {rev.comment || 'Rated without written comment.'}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] font-semibold text-[#71817A]">
                          {rev.authorName} ·{' '}
                          {formatDateTime(edited && rev.updatedAt ? rev.updatedAt : rev.createdAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

const MORE_ITEMS = [
  {
    to: '/admin/customers',
    label: 'All Customers',
    subtitle: 'Directory, order history & customer reviews',
    Icon: Users,
  },
  {
    to: '/admin/categories',
    label: 'Categories',
    subtitle: 'Manage storefront gift categories & ordering',
    Icon: Layers,
  },
  {
    to: '/admin/banners',
    label: 'Banners & 3D Hero',
    subtitle: 'Traditional sliding & 3D animated banners',
    Icon: ImageIcon,
  },
  {
    to: '/admin/offers',
    label: 'Offers & Coupons',
    subtitle: 'Discounts, promo codes & schedules',
    Icon: Percent,
  },
  {
    to: '/admin/popups',
    label: 'Popup Manager',
    subtitle: 'Separate Mobile & Desktop homepage popups',
    Icon: Megaphone,
  },
  {
    to: '/admin/payments',
    label: 'Payments',
    subtitle: 'COD collections & settlement records',
    Icon: CreditCard,
  },
  {
    to: '/admin/notifications',
    label: 'Notifications',
    subtitle: 'Send storefront bell & push alerts',
    Icon: Bell,
  },
  {
    to: '/admin/settings',
    label: 'Website Settings',
    subtitle: 'Logo, contact info, Google Review link & policies',
    Icon: Settings,
  },
  {
    to: '/admin/security',
    label: 'Admin Security',
    subtitle: 'Profile, password & activity logs',
    Icon: Shield,
  },
  {
    to: '/admin/recently-deleted',
    label: 'Recently Deleted',
    subtitle: 'Restore or permanently remove records',
    Icon: Trash2,
  },
];

export function AdminMorePage() {
  const { adminSession, signOutAdmin } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOutAdmin();
    navigate('/admin/login', { replace: true });
  }

  return (
    <div className="space-y-2.5">
      {/* Compact Admin Identity Card */}
      <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-14px_rgba(7,91,67,0.22)]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#087A55] text-xs font-extrabold text-white">
            {(adminSession?.displayName?.trim()?.[0] || 'A').toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
              {adminSession?.displayName || 'GiftKart Admin'}
            </p>
            <p className="truncate text-[11px] font-medium text-[#4A5C56]">
              {adminSession?.email}
            </p>
          </div>
        </div>
        <Link
          to="/"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#E8F7F0] px-2.5 text-[11px] font-extrabold text-[#087A55]"
        >
          <ExternalLink className="h-3 w-3" />
          <span>Store</span>
        </Link>
      </div>

      {/* Menu Cards */}
      <div className="space-y-1.5">
        {MORE_ITEMS.map(({ to, label, subtitle, Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white px-3 py-2.5 shadow-[0_4px_14px_-12px_rgba(7,91,67,0.2)] transition-all hover:border-[#10A875]/45 active:scale-[0.99]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-extrabold text-[#172B25]">
                  {label}
                </p>
                <p className="truncate text-[11px] text-[#4A5C56]">
                  {subtitle}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#71817A]" />
          </Link>
        ))}
      </div>

      {/* Sign Out Button */}
      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
      >
        <LogOut className="h-4 w-4" />
        <span>Sign Out of Admin</span>
      </button>
    </div>
  );
}
