import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Package,
  Pencil,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useProductReviews, useProducts } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime } from '../../utils/format';
import type { ProductReview } from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
} from '../../components/admin/AdminSharedUI';

type RatingFilter = 'ALL' | 5 | 4 | 3 | 2 | 1;
type PhotoFilter = 'ALL' | 'WITH_PHOTOS';
type VisibilityFilter = 'ALL' | 'APPROVED' | 'HIDDEN';

const DESKTOP_PAGE_SIZE = 10;

function isReviewEdited(review: ProductReview): boolean {
  if (!review.updatedAt || !review.createdAt) return false;
  const created = Date.parse(review.createdAt);
  const updated = Date.parse(review.updatedAt);
  return Number.isFinite(created) && Number.isFinite(updated) && updated - created > 1000;
}

function splitDateAndTime(iso: string): { date: string; time: string } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return { date: formatDateTime(iso), time: '' };
  }
  return {
    date: dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: dt.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

function buildPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 6) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (current < total - 2) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function GreenStars({
  rating,
  size = 'sm',
}: {
  rating: number;
  size?: 'xs' | 'sm' | 'md';
}) {
  const cls =
    size === 'xs'
      ? 'h-3 w-3'
      : size === 'md'
      ? 'h-5 w-5'
      : 'h-3.5 w-3.5';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${cls} ${
            star <= Math.round(rating)
              ? 'fill-[#10A875] text-[#10A875]'
              : 'fill-[#E8F7F0] text-[#CBE4D8]'
          }`}
        />
      ))}
    </span>
  );
}

export function AdminReviewsPage() {
  const { data: reviews, isLoading } = useProductReviews();
  const { data: products } = useProducts({ includeInactive: true });

  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('ALL');
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('ALL');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<ProductReview | null>(null);
  const [editRating, setEditRating] = useState<number>(5);
  const [editComment, setEditComment] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProductReview | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [lightbox, setLightbox] = useState<{
    photos: string[];
    index: number;
    caption: string;
  } | null>(null);

  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  const productImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.images?.[0]) {
        map.set(p.id, p.images[0]);
      }
    }
    return map;
  }, [products]);

  const realReviews = useMemo(
    () =>
      [...reviews]
        .filter((r) => !r.isSampleData)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [reviews]
  );

  const stats = useMemo(() => {
    const total = realReviews.length;
    const approved = realReviews.filter((r) => r.isApproved).length;
    const hidden = total - approved;
    const avg =
      total > 0
        ? realReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / total
        : 0;
    return { total, approved, hidden, avg };
  }, [realReviews]);

  const productFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of realReviews) {
      if (r.productId && !map.has(r.productId)) {
        map.set(r.productId, r.productName || 'Product');
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [realReviews]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return realReviews.filter((rev) => {
      if (productFilter !== 'ALL' && rev.productId !== productFilter) {
        return false;
      }
      if (ratingFilter !== 'ALL' && Math.round(rev.rating) !== ratingFilter) {
        return false;
      }
      if (photoFilter === 'WITH_PHOTOS' && (!rev.photos || rev.photos.length === 0)) {
        return false;
      }
      if (visibilityFilter === 'APPROVED' && !rev.isApproved) return false;
      if (visibilityFilter === 'HIDDEN' && rev.isApproved) return false;

      if (!q) return true;
      return (
        rev.productName.toLowerCase().includes(q) ||
        rev.authorName.toLowerCase().includes(q) ||
        (rev.orderNumber || '').toLowerCase().includes(q) ||
        (rev.comment || '').toLowerCase().includes(q) ||
        (rev.customerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [realReviews, productFilter, ratingFilter, photoFilter, visibilityFilter, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, productFilter, ratingFilter, photoFilter, visibilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / DESKTOP_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * DESKTOP_PAGE_SIZE;
  const paginatedDesktopReviews = filteredReviews.slice(
    pageStartIndex,
    pageStartIndex + DESKTOP_PAGE_SIZE
  );
  const showingFrom = filteredReviews.length === 0 ? 0 : pageStartIndex + 1;
  const showingTo = Math.min(pageStartIndex + DESKTOP_PAGE_SIZE, filteredReviews.length);

  async function handleToggleVisibility(review: ProductReview) {
    setBusyId(review.id);
    try {
      const nextApproved = !review.isApproved;
      await services.community.adminUpdateReview(review.id, {
        isApproved: nextApproved,
      });
      await services.adminAuth.logActivity(
        nextApproved ? 'Approved Customer Review' : 'Hidden Customer Review',
        `${review.productName} (${review.authorName})`
      );
      showNotice(
        nextApproved
          ? 'Review is now Approved and visible on the storefront.'
          : 'Review hidden from public storefront.'
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update review visibility.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  function openEditModal(review: ProductReview) {
    setEditTarget(review);
    setEditRating(review.rating);
    setEditComment(review.comment || '');
  }

  async function handleSaveEdit() {
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await services.community.adminUpdateReview(editTarget.id, {
        rating: editRating,
        comment: editComment.trim(),
      });
      await services.adminAuth.logActivity(
        'Edited Customer Review',
        `${editTarget.productName} (${editTarget.authorName})`
      );
      setEditTarget(null);
      showNotice('Customer review updated and synced live.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to save review changes.',
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await services.community.deleteReview(deleteTarget.id);
      await services.adminAuth.logActivity(
        'Deleted Customer Review',
        `${deleteTarget.productName} (${deleteTarget.authorName})`
      );
      setDeleteTarget(null);
      showNotice('Customer review deleted.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete review.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3 pb-4 lg:space-y-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* =====================================================================
          DESKTOP FILTER BAR (Reference Screen 2 — Single Row Search + 4 Dropdowns)
         ===================================================================== */}
      <div className="hidden items-center gap-3 lg:flex">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817A]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order ID, Customer or Product..."
            className="h-11 w-full rounded-xl border border-[#E1EAE5] bg-white pl-10 pr-4 text-[13px] font-medium text-[#172B25] placeholder:text-[#71817A] shadow-2xs focus:border-[#087A55] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by product"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="h-11 max-w-[200px] shrink-0 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-[13px] font-semibold text-[#172B25] shadow-2xs focus:border-[#087A55] focus:outline-none"
        >
          <option value="ALL">All Products</option>
          {productFilterOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by rating"
          value={String(ratingFilter)}
          onChange={(e) =>
            setRatingFilter(
              e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as RatingFilter)
            )
          }
          className="h-11 shrink-0 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-[13px] font-semibold text-[#172B25] shadow-2xs focus:border-[#087A55] focus:outline-none"
        >
          <option value="ALL">All Ratings</option>
          <option value="5">5 Stars</option>
          <option value="4">4 Stars</option>
          <option value="3">3 Stars</option>
          <option value="2">2 Stars</option>
          <option value="1">1 Star</option>
        </select>

        <select
          aria-label="Filter by review photos"
          value={photoFilter}
          onChange={(e) => setPhotoFilter(e.target.value as PhotoFilter)}
          className="h-11 shrink-0 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-[13px] font-semibold text-[#172B25] shadow-2xs focus:border-[#087A55] focus:outline-none"
        >
          <option value="ALL">All Reviews</option>
          <option value="WITH_PHOTOS">With Photo</option>
        </select>

        <select
          aria-label="Filter by status"
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value as VisibilityFilter)}
          className="h-11 shrink-0 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white px-3.5 text-[13px] font-semibold text-[#172B25] shadow-2xs focus:border-[#087A55] focus:outline-none"
        >
          <option value="ALL">All Status</option>
          <option value="APPROVED">Approved ({stats.approved})</option>
          <option value="HIDDEN">Hidden ({stats.hidden})</option>
        </select>
      </div>

      {/* =====================================================================
          MOBILE KPI STRIP & FILTERS (< 1024px — Preserved Compact Design)
         ===================================================================== */}
      <div className="space-y-3 lg:hidden">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]">
            <p className="text-[10.5px] font-bold text-[#71817A]">Total Reviews</p>
            <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#172B25]">
              {stats.total}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]">
            <p className="text-[10.5px] font-bold text-[#71817A]">Avg. Rating</p>
            <div className="mt-0.5 flex items-center gap-1">
              <span className="text-[18px] font-extrabold tabular-nums text-[#087A55]">
                {stats.avg > 0 ? stats.avg.toFixed(1) : '—'}
              </span>
              <Star className="h-4 w-4 fill-[#10A875] text-[#10A875]" />
            </div>
          </div>
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]">
            <p className="text-[10.5px] font-bold text-[#71817A]">Approved Live</p>
            <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#087A55]">
              {stats.approved}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]">
            <p className="text-[10.5px] font-bold text-[#71817A]">Hidden</p>
            <p className="mt-0.5 text-[18px] font-extrabold tabular-nums text-[#B45309]">
              {stats.hidden}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#087A55]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, customer, order ID, or comment..."
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white pl-9 pr-3 text-xs font-semibold text-[#172B25] placeholder:text-[#71817A] shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)] focus:border-[#087A55] focus:outline-none"
            />
          </div>
          {productFilterOptions.length > 0 && (
            <select
              aria-label="Filter reviews by product"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="h-10 w-full shrink-0 rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-bold text-[#172B25] shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)] focus:border-[#087A55] focus:outline-none sm:w-auto sm:max-w-[220px]"
            >
              <option value="ALL">All Products ({productFilterOptions.length})</option>
              {productFilterOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(['ALL', 5, 4, 3, 2, 1] as RatingFilter[]).map((val) => {
              const active = ratingFilter === val;
              return (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setRatingFilter(val)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                    active
                      ? 'bg-[#087A55] text-white shadow-xs'
                      : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/45'
                  }`}
                >
                  {val === 'ALL' ? (
                    <span>All Ratings</span>
                  ) : (
                    <>
                      <span>{val}</span>
                      <Star
                        className={`h-3 w-3 ${
                          active
                            ? 'fill-white text-white'
                            : 'fill-[#10A875] text-[#10A875]'
                        }`}
                      />
                    </>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setPhotoFilter((prev) => (prev === 'ALL' ? 'WITH_PHOTOS' : 'ALL'))
              }
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                photoFilter === 'WITH_PHOTOS'
                  ? 'bg-[#10A875] text-white shadow-xs'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/45'
              }`}
            >
              <Camera className="h-3 w-3" />
              <span>With Photos</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'APPROVED', 'HIDDEN'] as VisibilityFilter[]).map((vis) => {
              const active = visibilityFilter === vis;
              const label =
                vis === 'ALL'
                  ? `All (${stats.total})`
                  : vis === 'APPROVED'
                  ? `Approved (${stats.approved})`
                  : `Hidden (${stats.hidden})`;
              return (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisibilityFilter(vis)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                    active
                      ? 'bg-[#E8F7F0] text-[#075B43] ring-1 ring-[#087A55]/30'
                      : 'bg-[#F0F6F3] text-[#4A5C56] hover:bg-[#E8F7F0]/70'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* =====================================================================
          REVIEWS CONTENT (Loading / Empty / Desktop Table + Mobile Cards)
         ===================================================================== */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 animate-pulse rounded-2xl border border-[#E1EAE5] bg-white"
            />
          ))}
        </div>
      ) : filteredReviews.length === 0 ? (
        <AdminEmptyState
          icon={<Star className="h-5 w-5" />}
          title={
            realReviews.length === 0
              ? 'No customer reviews yet.'
              : 'No matching reviews found.'
          }
          description={
            realReviews.length === 0
              ? 'Verified customer reviews submitted after order delivery will appear here automatically for moderation.'
              : 'Try adjusting your search query, rating filter, or visibility filter.'
          }
        />
      ) : (
        <>
          {/* DESKTOP DATA TABLE (>= 1024px — Reference Screen 2) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_24px_-18px_rgba(7,91,67,0.2)] lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F8FBFA] text-[12px] font-bold text-[#4A5C56]">
                    <th className="px-5 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Customer &amp; Order</th>
                    <th className="px-4 py-3.5">Rating &amp; Review</th>
                    <th className="px-4 py-3.5">Photos</th>
                    <th className="px-4 py-3.5">Date</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0] text-[13px]">
                  {paginatedDesktopReviews.map((review) => {
                    const thumb = productImageMap.get(review.productId);
                    const edited = isReviewEdited(review);
                    const photos = Array.isArray(review.photos) ? review.photos : [];
                    const isBusy = busyId === review.id;
                    const { date, time } = splitDateAndTime(review.createdAt);

                    return (
                      <tr
                        key={review.id}
                        className="transition-colors hover:bg-[#F8FBFA]"
                      >
                        {/* Product */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={review.productName}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <Package className="h-5 w-5 text-[#71817A]" />
                              )}
                            </div>
                            <div className="min-w-0 max-w-[180px]">
                              <p className="truncate text-[13px] font-extrabold text-[#172B25]">
                                {review.productName}
                              </p>
                              {review.verifiedPurchase !== false && (
                                <p className="mt-0.5 text-[11px] font-medium text-[#71817A]">
                                  Verified Purchase
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Customer & Order */}
                        <td className="px-4 py-3.5">
                          <p className="text-[13px] font-bold text-[#172B25]">
                            {review.authorName}
                          </p>
                          <p className="mt-0.5 font-mono text-[11.5px] font-semibold text-[#71817A]">
                            {review.orderNumber
                              ? `Order: #${review.orderNumber}`
                              : review.customerEmail || 'Store Customer'}
                          </p>
                        </td>

                        {/* Rating & Review */}
                        <td className="max-w-[290px] px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <GreenStars rating={review.rating} size="sm" />
                            {edited && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold text-[#087A55]">
                                <Pencil className="h-2.5 w-2.5" />
                                Edited
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-[#4A5C56]">
                            {review.comment || 'Customer rated without written comment.'}
                          </p>
                        </td>

                        {/* Photos */}
                        <td className="px-4 py-3.5">
                          {photos.length === 0 ? (
                            <span className="text-xs font-medium text-[#9CA9A3]">—</span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              {photos.slice(0, 2).map((url, idx) => {
                                const overflow = idx === 1 && photos.length > 2;
                                return (
                                  <button
                                    key={`${review.id}-tbl-photo-${idx}`}
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        photos,
                                        index: idx,
                                        caption: `${review.authorName} · ${review.productName}`,
                                      })
                                    }
                                    aria-label={`Open review photo ${idx + 1}`}
                                    className="group relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] focus:outline-none focus:ring-2 focus:ring-[#087A55]"
                                  >
                                    <img
                                      src={url}
                                      alt={`Review attachment ${idx + 1}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                    />
                                    {overflow && (
                                      <span className="absolute inset-0 flex items-center justify-center bg-[#0D1E18]/65 text-[11px] font-extrabold text-white">
                                        +{photos.length - 1}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>

                        {/* Date */}
                        <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                          <p className="text-[12.5px] font-semibold text-[#172B25]">{date}</p>
                          {time && (
                            <p className="mt-0.5 text-[11px] font-medium text-[#71817A]">
                              {time}
                            </p>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${
                              review.isApproved
                                ? 'bg-[#E8F7F0] text-[#075B43]'
                                : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {!review.isApproved && <EyeOff className="h-3 w-3" />}
                            <span>{review.isApproved ? 'Approved' : 'Hidden'}</span>
                          </span>
                        </td>

                        {/* Action Icons */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleVisibility(review)}
                              title={review.isApproved ? 'Hide review' : 'Approve review'}
                              aria-label={review.isApproved ? 'Hide review' : 'Approve review'}
                              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#4A5C56] transition-colors hover:border-[#E1EAE5] hover:bg-[#F0F6F3] hover:text-[#087A55] disabled:opacity-50"
                            >
                              {review.isApproved ? (
                                <Eye className="h-4 w-4" />
                              ) : (
                                <EyeOff className="h-4 w-4 text-[#B45309]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(review)}
                              title="Edit review"
                              aria-label="Edit review"
                              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#4A5C56] transition-colors hover:border-[#E1EAE5] hover:bg-[#E8F7F0] hover:text-[#087A55]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(review)}
                              title="Delete review"
                              aria-label="Delete review"
                              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[#DC2626] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between border-t border-[#EDF3F0] bg-white px-5 py-3.5">
              <p className="text-[12.5px] font-medium tabular-nums text-[#71817A]">
                Showing {showingFrom} – {showingTo} of {filteredReviews.length}{' '}
                {filteredReviews.length === 1 ? 'review' : 'reviews'}
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-white text-[#4A5C56] transition-colors hover:border-[#087A55] hover:text-[#087A55] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {buildPageNumbers(safePage, totalPages).map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="flex h-8 w-8 items-center justify-center text-xs font-bold text-[#71817A]"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`flex h-8 min-w-[32px] cursor-pointer items-center justify-center rounded-lg px-2 text-xs font-bold tabular-nums transition-colors ${
                        item === safePage
                          ? 'bg-[#087A55] text-white shadow-xs'
                          : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55] hover:text-[#087A55]'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-white text-[#4A5C56] transition-colors hover:border-[#087A55] hover:text-[#087A55] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* MOBILE CARD LIST (< 1024px — Preserved Compact Design) */}
          <div className="space-y-2.5 lg:hidden">
            {filteredReviews.map((review) => {
              const thumb = productImageMap.get(review.productId);
              const edited = isReviewEdited(review);
              const photos = Array.isArray(review.photos) ? review.photos : [];
              const isBusy = busyId === review.id;

              return (
                <article
                  key={review.id}
                  className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)] transition-colors hover:border-[#087A55]/30"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={review.productName}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#087A55]">
                            <Star className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-[13px] font-extrabold text-[#172B25]">
                          {review.productName}
                        </h3>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-semibold text-[#4A5C56]">
                          <span className="font-bold text-[#172B25]">{review.authorName}</span>
                          {review.orderNumber && (
                            <span className="font-mono text-[#087A55]">
                              #{review.orderNumber}
                            </span>
                          )}
                          <span className="text-[#71817A]">
                            {formatDateTime(review.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        review.isApproved
                          ? 'bg-[#E8F7F0] text-[#075B43]'
                          : 'bg-[#FEF3C7] text-[#78350F]'
                      }`}
                    >
                      {review.isApproved ? 'Approved' : 'Hidden'}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <GreenStars rating={review.rating} size="sm" />
                    <span className="text-[11.5px] font-extrabold text-[#087A55]">
                      {review.rating.toFixed(1)}
                    </span>
                    {review.verifiedPurchase !== false && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[9.5px] font-bold text-[#075B43]">
                        <ShieldCheck className="h-3 w-3" />
                        Verified
                      </span>
                    )}
                    {edited && (
                      <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[9.5px] font-bold text-[#1E3A8A]">
                        Edited
                      </span>
                    )}
                  </div>

                  {review.comment ? (
                    <p className="mt-2 text-[12px] font-medium leading-relaxed text-[#172B25]">
                      {review.comment}
                    </p>
                  ) : (
                    <p className="mt-2 text-[11.5px] italic text-[#71817A]">
                      Customer rated without written comment.
                    </p>
                  )}

                  {photos.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {photos.map((url, idx) => (
                        <button
                          key={`${review.id}-photo-${idx}`}
                          type="button"
                          onClick={() =>
                            setLightbox({
                              photos,
                              index: idx,
                              caption: `${review.authorName} · ${review.productName}`,
                            })
                          }
                          className="group relative h-12 w-12 cursor-pointer overflow-hidden rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] focus:outline-none focus:ring-2 focus:ring-[#087A55]"
                          aria-label={`Open review photo ${idx + 1}`}
                        >
                          <img
                            src={url}
                            alt={`Review photo ${idx + 1}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#EDF3F0] pt-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleVisibility(review)}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                        review.isApproved
                          ? 'border border-[#E1EAE5] bg-[#F5F8F7] text-[#4A5C56] hover:bg-[#FEF3C7] hover:text-[#78350F]'
                          : 'bg-[#087A55] text-white hover:bg-[#075B43]'
                      }`}
                    >
                      {review.isApproved ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(review)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#E1EAE5] bg-[#F0F6F3] px-2.5 text-[11px] font-bold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(review)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[11px] font-bold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Edit Review Modal */}
      <AdminSheetModal
        open={Boolean(editTarget)}
        title="Edit Customer Review"
        subtitle={
          editTarget ? `${editTarget.productName} · by ${editTarget.authorName}` : undefined
        }
        onClose={() => !savingEdit && setEditTarget(null)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
              className="h-10 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void handleSaveEdit()}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white hover:bg-[#075B43] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{savingEdit ? 'Saving...' : 'Save Review'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#172B25]">
              Star Rating
            </label>
            <div className="flex items-center gap-2 rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7] px-3.5 py-2.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setEditRating(star)}
                  className="cursor-pointer p-0.5 transition-transform active:scale-90"
                  aria-label={`Set rating to ${star} stars`}
                >
                  <Star
                    className={`h-7 w-7 ${
                      star <= editRating
                        ? 'fill-[#10A875] text-[#10A875]'
                        : 'fill-white text-[#CBE4D8]'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-auto text-xs font-extrabold text-[#087A55]">
                {editRating} / 5
              </span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold text-[#172B25]">Review Comment</label>
              <span className="text-[11px] font-semibold text-[#71817A]">
                {editComment.length}/500
              </span>
            </div>
            <textarea
              rows={4}
              maxLength={500}
              value={editComment}
              onChange={(e) => setEditComment(e.target.value)}
              placeholder="Customer review comment..."
              className="w-full rounded-2xl border border-[#E1EAE5] bg-white px-3.5 py-2.5 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
            />
          </div>
        </div>
      </AdminSheetModal>

      {/* Delete Review Confirmation */}
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer Review?"
        message={
          deleteTarget
            ? `Permanently delete the review by ${deleteTarget.authorName} on "${deleteTarget.productName}"? This will immediately remove it from the storefront.`
            : ''
        }
        confirmLabel={deleting ? 'Deleting...' : 'Delete Review'}
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />

      {/* Full-Screen Photo Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#0D1E18]/90 p-4 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative flex w-full max-w-2xl flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex w-full items-center justify-between text-white">
              <p className="truncate text-xs font-bold text-white/90">
                {lightbox.caption} ({lightbox.index + 1}/{lightbox.photos.length})
              </p>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close photo viewer"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightbox.photos[lightbox.index]}
              alt={lightbox.caption}
              className="max-h-[75vh] w-auto max-w-full rounded-2xl border border-white/20 object-contain shadow-2xl"
            />
            {lightbox.photos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {lightbox.photos.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    onClick={() => setLightbox({ ...lightbox, index: i })}
                    className={`h-12 w-12 cursor-pointer overflow-hidden rounded-lg border-2 ${
                      i === lightbox.index ? 'border-[#10A875]' : 'border-transparent opacity-70'
                    }`}
                  >
                    <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
