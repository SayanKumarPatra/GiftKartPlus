import { useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { useRecentlyDeleted } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime, formatInr } from '../../utils/format';
import type {
  DeletedCustomerRecord,
  DeletedOrderRecord,
  DeletedPaymentRecord,
} from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminToast,
} from '../../components/admin/AdminSharedUI';
import { AdminSystemHubTabs } from '../../components/admin/AdminSystemHubTabs';

type DeletedCategory = 'customers' | 'orders' | 'payments';

type PermanentDeleteTarget =
  | { type: 'customer'; record: DeletedCustomerRecord }
  | { type: 'order'; record: DeletedOrderRecord }
  | { type: 'payment'; record: DeletedPaymentRecord };

export function AdminRecentlyDeletedPage() {
  const { data: deleted, isLoading, error, refresh } = useRecentlyDeleted();
  const [activeCategory, setActiveCategory] = useState<DeletedCategory>('customers');
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [permanentTarget, setPermanentTarget] = useState<PermanentDeleteTarget | null>(null);
  const [deletingPermanently, setDeletingPermanently] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(null);

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3800);
  }

  async function handleRestoreCustomer(record: DeletedCustomerRecord) {
    const key = `customer:${record.id}`;
    setRestoringKey(key);
    try {
      await services.deleteManagement.restoreCustomer(record.id);
      await refresh();
      showNotice(`Customer "${record.fullName}" restored successfully.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to restore customer record.',
        'error'
      );
    } finally {
      setRestoringKey(null);
    }
  }

  async function handleRestoreOrder(record: DeletedOrderRecord) {
    const key = `order:${record.id}`;
    setRestoringKey(key);
    try {
      await services.deleteManagement.restoreOrder(record.id);
      await refresh();
      showNotice(`Order #${record.orderNumber} and its items restored successfully.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to restore order record.',
        'error'
      );
    } finally {
      setRestoringKey(null);
    }
  }

  async function handleRestorePayment(record: DeletedPaymentRecord) {
    const key = `payment:${record.id}`;
    setRestoringKey(key);
    try {
      await services.deleteManagement.restorePayment(record.id);
      await refresh();
      showNotice(`Payment record ${record.id} restored successfully.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to restore payment record.',
        'error'
      );
    } finally {
      setRestoringKey(null);
    }
  }

  async function confirmPermanentDelete() {
    if (!permanentTarget) return;
    setDeletingPermanently(true);
    try {
      if (permanentTarget.type === 'customer') {
        await services.deleteManagement.permanentDeleteCustomer(permanentTarget.record.id);
        await refresh();
        showNotice(
          `Customer "${permanentTarget.record.fullName}" was permanently deleted.`
        );
      } else if (permanentTarget.type === 'order') {
        await services.deleteManagement.permanentDeleteOrder(permanentTarget.record.id);
        await refresh();
        showNotice(
          `Order #${permanentTarget.record.orderNumber} was permanently deleted.`
        );
      } else {
        await services.deleteManagement.permanentDeletePayment(permanentTarget.record.id);
        await refresh();
        showNotice(
          `Payment record ${permanentTarget.record.id} was permanently deleted.`
        );
      }
      setPermanentTarget(null);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Permanent delete failed. Please try again.',
        'error'
      );
    } finally {
      setDeletingPermanently(false);
    }
  }

  const tabs: Array<{
    key: DeletedCategory;
    label: string;
    count: number;
    Icon: typeof Users;
  }> = [
    {
      key: 'customers',
      label: 'Customers',
      count: deleted.customers.length,
      Icon: Users,
    },
    {
      key: 'orders',
      label: 'Orders',
      count: deleted.orders.length,
      Icon: ShoppingBag,
    },
    {
      key: 'payments',
      label: 'Payments',
      count: deleted.payments.length,
      Icon: CreditCard,
    },
  ];

  const permanentDialogMeta = (() => {
    if (!permanentTarget) return null;
    if (permanentTarget.type === 'customer') {
      const r = permanentTarget.record;
      return {
        title: 'Permanently Delete Customer?',
        message:
          'This action cannot be undone. The customer profile will be permanently removed from the database and cannot be restored.',
        primaryLabel: r.fullName || 'Customer',
        secondaryLabel: r.email || r.phone || r.id,
        recordId: r.id,
        warning:
          'Existing orders and payment history remain safely preserved for store records.',
      };
    }
    if (permanentTarget.type === 'order') {
      const r = permanentTarget.record;
      return {
        title: 'Permanently Delete Order?',
        message:
          'This action cannot be undone. This order and its associated items, timeline, and payment entries will be permanently deleted from the database.',
        primaryLabel: `#${r.orderNumber}`,
        secondaryLabel: `${r.customerName} · ${formatInr(r.grandTotalInr)}`,
        recordId: r.id,
        warning:
          'No other customer, order, or unrelated payment record will be affected.',
      };
    }
    const r = permanentTarget.record;
    return {
      title: 'Permanently Delete Payment Record?',
      message:
        'This action cannot be undone. The selected payment record will be permanently removed from the database and cannot be restored.',
      primaryLabel: r.id,
      secondaryLabel: `Order #${r.orderNumber} · ${formatInr(r.amountInr)}`,
      recordId: r.id,
      warning:
        'Financial & Legal Notice: Verify this record is not required for accounting or tax compliance. The parent order status and other payment records will remain unchanged.',
    };
  })();

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* System Management Hub Navigation */}
      <AdminSystemHubTabs />

      {/* Page Intro */}
      <div className="px-0.5">
        <h2 className="text-[16px] font-extrabold tracking-tight text-[#172B25]">
          Recently Deleted
        </h2>
        <p className="text-[11.5px] font-medium text-[#71817A]">
          Restore deleted Customers, Orders, or Payments, or permanently remove them.
        </p>
      </div>

      {/* Category Switcher (Customers / Orders / Payments) */}
      <div
        role="tablist"
        aria-label="Recently Deleted categories"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-[#E1EAE5] bg-white p-1 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]"
      >
        {tabs.map(({ key, label, count, Icon }) => {
          const active = activeCategory === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategory(key)}
              className={`flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-extrabold whitespace-nowrap transition-all ${
                active
                  ? 'bg-[#087A55] text-white shadow-xs'
                  : 'text-[#4A5C56] hover:bg-[#F0F6F3] hover:text-[#087A55]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
              <span
                className={`shrink-0 tabular-nums text-[10px] ${
                  active ? 'text-white/90' : 'text-[#71817A]'
                }`}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#BA1A1A]" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">Unable to load Recently Deleted records</p>
            <p className="mt-0.5 leading-relaxed">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-20 animate-pulse rounded-2xl border border-[#E1EAE5] bg-white/80"
            />
          ))}
        </div>
      ) : activeCategory === 'customers' ? (
        deleted.customers.length === 0 ? (
          <AdminEmptyState
            icon={<Users className="h-5 w-5" />}
            title="No deleted customers"
            description="Customers moved to Recently Deleted will appear here so you can restore or permanently remove them."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(7,91,67,0.16)] md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EDF3F0] bg-[#F5F8F7] text-[11px] font-extrabold text-[#4A5C56]">
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Email / Phone</th>
                      <th className="px-4 py-3 text-right">Orders</th>
                      <th className="px-4 py-3">Deleted Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3F0]">
                    {deleted.customers.map((customer) => {
                      const isRestoring = restoringKey === `customer:${customer.id}`;
                      return (
                        <tr key={customer.id} className="hover:bg-[#F8FBFA]">
                          <td className="px-4 py-3">
                            <p className="font-extrabold text-[#172B25]">
                              {customer.fullName || 'Customer'}
                            </p>
                            <p className="mt-0.5 font-mono text-[10.5px] text-[#71817A]">
                              {customer.id}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#172B25]">
                              {customer.email || '—'}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#71817A]">
                              {customer.phone || 'No phone'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-[#087A55]">
                            {customer.orderCount}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-[11.5px] tabular-nums text-[#4A5C56]">
                            {formatDateTime(customer.deletedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={isRestoring}
                                onClick={() => void handleRestoreCustomer(customer)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPermanentTarget({ type: 'customer', record: customer })
                                }
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-[11.5px] font-bold text-[#BA1A1A] whitespace-nowrap transition-colors hover:bg-[#FEE2E2]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Permanent Delete</span>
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

            {/* Mobile Compact Cards */}
            <div className="space-y-2 md:hidden">
              {deleted.customers.map((customer) => {
                const isRestoring = restoringKey === `customer:${customer.id}`;
                return (
                  <div
                    key={customer.id}
                    className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                          {customer.fullName || 'Customer'}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-[#4A5C56]">
                          {customer.email || '—'}
                        </p>
                        {customer.phone && (
                          <p className="text-[10.5px] text-[#71817A]">{customer.phone}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] font-extrabold tabular-nums text-[#087A55]">
                        {customer.orderCount} {customer.orderCount === 1 ? 'order' : 'orders'}
                      </span>
                    </div>
                    <p className="mt-2 border-t border-[#EDF3F0] pt-1.5 text-[10.5px] tabular-nums text-[#71817A]">
                      Deleted: {formatDateTime(customer.deletedAt)}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => void handleRestoreCustomer(customer)}
                        className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-2 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{isRestoring ? 'Restoring...' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPermanentTarget({ type: 'customer', record: customer })
                        }
                        className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2 text-[11px] font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Permanent Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )
      ) : activeCategory === 'orders' ? (
        deleted.orders.length === 0 ? (
          <AdminEmptyState
            icon={<ShoppingBag className="h-5 w-5" />}
            title="No deleted orders"
            description="Orders moved to Recently Deleted will appear here along with their order items for easy restoration."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(7,91,67,0.16)] md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EDF3F0] bg-[#F5F8F7] text-[11px] font-extrabold text-[#4A5C56]">
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">Customer &amp; Contact</th>
                      <th className="px-4 py-3 text-right">Order Amount</th>
                      <th className="px-4 py-3">Deleted Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3F0]">
                    {deleted.orders.map((order) => {
                      const isRestoring = restoringKey === `order:${order.id}`;
                      return (
                        <tr key={order.id} className="hover:bg-[#F8FBFA]">
                          <td className="px-4 py-3">
                            <p className="font-extrabold text-[#172B25]">
                              #{order.orderNumber}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#71817A]">
                              {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'} ·{' '}
                              {order.paymentStatus}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-[#172B25]">{order.customerName}</p>
                            <p className="mt-0.5 text-[11px] text-[#71817A]">
                              {order.customerPhone || order.customerEmail || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#087A55]">
                            {formatInr(order.grandTotalInr)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-[11.5px] tabular-nums text-[#4A5C56]">
                            {formatDateTime(order.deletedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={isRestoring}
                                onClick={() => void handleRestoreOrder(order)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPermanentTarget({ type: 'order', record: order })
                                }
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-[11.5px] font-bold text-[#BA1A1A] whitespace-nowrap transition-colors hover:bg-[#FEE2E2]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Permanent Delete</span>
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

            {/* Mobile Compact Cards */}
            <div className="space-y-2 md:hidden">
              {deleted.orders.map((order) => {
                const isRestoring = restoringKey === `order:${order.id}`;
                return (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                          #{order.orderNumber}
                        </p>
                        <p className="mt-0.5 truncate text-[11.5px] font-bold text-[#4A5C56]">
                          {order.customerName}
                        </p>
                        <p className="truncate text-[10.5px] text-[#71817A]">
                          {order.customerPhone || order.customerEmail || '—'} ·{' '}
                          {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                      <span className="shrink-0 text-[13.5px] font-extrabold tabular-nums text-[#087A55]">
                        {formatInr(order.grandTotalInr)}
                      </span>
                    </div>
                    <p className="mt-2 border-t border-[#EDF3F0] pt-1.5 text-[10.5px] tabular-nums text-[#71817A]">
                      Deleted: {formatDateTime(order.deletedAt)}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => void handleRestoreOrder(order)}
                        className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-2 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{isRestoring ? 'Restoring...' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPermanentTarget({ type: 'order', record: order })
                        }
                        className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2 text-[11px] font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Permanent Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )
      ) : deleted.payments.length === 0 ? (
        <AdminEmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="No deleted payments"
          description="Deleted payment records will appear here so you can restore them or permanently delete duplicate entries."
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(7,91,67,0.16)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F5F8F7] text-[11px] font-extrabold text-[#4A5C56]">
                    <th className="px-4 py-3">Payment ID &amp; Order</th>
                    <th className="px-4 py-3">Customer &amp; Contact</th>
                    <th className="px-4 py-3 text-right">Payment Amount</th>
                    <th className="px-4 py-3">Deleted Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0]">
                  {deleted.payments.map((payment) => {
                    const isRestoring = restoringKey === `payment:${payment.id}`;
                    return (
                      <tr key={payment.id} className="hover:bg-[#F8FBFA]">
                        <td className="px-4 py-3">
                          <p className="font-mono text-[11.5px] font-extrabold text-[#172B25]">
                            {payment.id}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#71817A]">
                            Order #{payment.orderNumber} · {payment.status}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#172B25]">{payment.customerName}</p>
                          <p className="mt-0.5 text-[11px] text-[#71817A]">
                            {payment.customerPhone || payment.customerEmail || '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#087A55]">
                          {formatInr(payment.amountInr)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[11.5px] tabular-nums text-[#4A5C56]">
                          {formatDateTime(payment.deletedAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isRestoring}
                              onClick={() => void handleRestorePayment(payment)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPermanentTarget({ type: 'payment', record: payment })
                              }
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-[11.5px] font-bold text-[#BA1A1A] whitespace-nowrap transition-colors hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Permanent Delete</span>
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

          {/* Mobile Compact Cards */}
          <div className="space-y-2 md:hidden">
            {deleted.payments.map((payment) => {
              const isRestoring = restoringKey === `payment:${payment.id}`;
              return (
                <div
                  key={payment.id}
                  className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11.5px] font-extrabold text-[#172B25]">
                        {payment.id}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] font-bold text-[#4A5C56]">
                        Order #{payment.orderNumber} · {payment.customerName}
                      </p>
                      <p className="truncate text-[10.5px] text-[#71817A]">
                        {payment.customerPhone || payment.customerEmail || '—'} ·{' '}
                        {payment.status}
                      </p>
                    </div>
                    <span className="shrink-0 text-[13.5px] font-extrabold tabular-nums text-[#087A55]">
                      {formatInr(payment.amountInr)}
                    </span>
                  </div>
                  <p className="mt-2 border-t border-[#EDF3F0] pt-1.5 text-[10.5px] tabular-nums text-[#71817A]">
                    Deleted: {formatDateTime(payment.deletedAt)}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isRestoring}
                      onClick={() => void handleRestorePayment(payment)}
                      className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-2 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#D7EFE3] disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{isRestoring ? 'Restoring...' : 'Restore'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPermanentTarget({ type: 'payment', record: payment })
                      }
                      className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2 text-[11px] font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Permanent Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Permanent Delete Confirmation Popup */}
      <AdminConfirmDialog
        open={Boolean(permanentDialogMeta)}
        title={permanentDialogMeta?.title ?? 'Permanent Delete'}
        message={permanentDialogMeta?.message ?? ''}
        confirmLabel="Permanent Delete"
        danger
        loading={deletingPermanently}
        onConfirm={() => void confirmPermanentDelete()}
        onCancel={() => {
          if (!deletingPermanently) setPermanentTarget(null);
        }}
      >
        {permanentDialogMeta && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
              <p className="font-extrabold text-[#172B25]">
                {permanentDialogMeta.primaryLabel}
              </p>
              <p className="mt-0.5 text-[11.5px] font-semibold text-[#4A5C56]">
                {permanentDialogMeta.secondaryLabel}
              </p>
              <p className="mt-1 break-all font-mono text-[10.5px] text-[#71817A]">
                ID: {permanentDialogMeta.recordId}
              </p>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#BA1A1A]" />
              <p className="font-medium leading-relaxed">{permanentDialogMeta.warning}</p>
            </div>
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
