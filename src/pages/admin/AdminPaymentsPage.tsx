import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, Lock, Trash2 } from 'lucide-react';
import { useAdminPayments, useOrders } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime, formatInr } from '../../utils/format';
import {
  CANONICAL_PAYMENT_STATUSES,
  getPaymentBadgeClasses,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import type { AdminPaymentRecord, CanonicalPaymentStatus } from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
} from '../../components/admin/AdminSharedUI';
import { AdminSystemHubTabs } from '../../components/admin/AdminSystemHubTabs';

type PaymentTab = 'All' | CanonicalPaymentStatus;
const PAYMENT_TABS: PaymentTab[] = ['All', ...CANONICAL_PAYMENT_STATUSES];

export function AdminPaymentsPage() {
  const { data: paymentRecords, refresh: refreshPayments } = useAdminPayments();
  const { data: orders } = useOrders();
  const [activeTab, setActiveTab] = useState<PaymentTab>('All');
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminPaymentRecord | null>(null);
  const [deletingPayment, setDeletingPayment] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(null);

  const orderById = useMemo(
    () => new Map(orders.map((order) => [order.id, order])),
    [orders]
  );

  // Use real public.order_payments records; keep legacy fallback strictly read-only if migration 002 hasn't run yet
  const transactions = useMemo<AdminPaymentRecord[]>(() => {
    if (paymentRecords.length > 0) {
      return paymentRecords;
    }
    return orders.map((order) => {
      const latestEntry = order.paymentHistory?.[0];
      return {
        id: latestEntry?.id || `pay-init-${order.id}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentReference:
          order.paymentReference ||
          `TXN-${order.orderNumber.replace(/[^A-Z0-9]/g, '')}`,
        customerName: order.customer.fullName,
        customerEmail: order.customer.email,
        customerPhone: order.customer.phone,
        paymentMethod: order.paymentMethod || 'Cash on Delivery (COD)',
        status: latestEntry?.status ?? normalizePaymentStatus(order),
        amountInr:
          latestEntry?.amountInr ??
          (order.paymentDetails?.collectedAmountInr &&
          order.paymentDetails.collectedAmountInr > 0
            ? order.paymentDetails.collectedAmountInr
            : order.grandTotalInr),
        orderTotalInr: order.grandTotalInr,
        collectionDate: latestEntry?.collectionDate ?? order.paymentDetails?.collectionDate,
        adminName: latestEntry?.adminName ?? order.paymentDetails?.confirmedByAdminName,
        adminEmail: latestEntry?.adminEmail ?? order.paymentDetails?.confirmedByAdminEmail,
        note: latestEntry?.note ?? order.paymentDetails?.note,
        timestamp: latestEntry?.timestamp ?? order.createdAt,
      };
    });
  }, [paymentRecords, orders]);

  const paymentSummary = useMemo(() => {
    let settledTotal = 0;
    let settledCount = 0;
    let pendingCount = 0;
    for (const txn of transactions) {
      if (txn.status === 'Paid' || txn.status === 'Payment Collected') {
        settledTotal += txn.amountInr;
        settledCount += 1;
      } else if (txn.status === 'Unpaid') {
        pendingCount += 1;
      }
    }
    return { settledTotal, settledCount, pendingCount };
  }, [transactions]);

  const filtered = useMemo(() => {
    if (activeTab === 'All') return transactions;
    return transactions.filter((t) => t.status === activeTab);
  }, [transactions, activeTab]);

  const selectedTxn = useMemo(
    () => transactions.find((t) => t.id === selectedPaymentId) ?? null,
    [transactions, selectedPaymentId]
  );

  const selectedOrder = selectedTxn ? orderById.get(selectedTxn.orderId) ?? null : null;
  const selectedOrderPaymentStatus = selectedOrder
    ? normalizePaymentStatus(selectedOrder)
    : selectedTxn?.status ?? 'Unpaid';

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3800);
  }

  async function handleMarkPayment(
    orderId: string,
    orderNumber: string,
    amountInr: number,
    nextStatus: CanonicalPaymentStatus
  ) {
    setUpdating(true);
    try {
      const res = await services.orders.confirmOrderPayment(orderId, {
        status: nextStatus,
        collectedAmountInr: nextStatus === 'Unpaid' ? 0 : amountInr,
        note: `Payment status updated to ${nextStatus} from Payments Management.`,
      });
      await refreshPayments();
      showNotice(
        res.notificationSent
          ? `Payment for #${orderNumber} confirmed as ${nextStatus}. Customer notified.`
          : `Payment for #${orderNumber} saved as ${nextStatus}.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update payment status.',
        'error'
      );
    } finally {
      setUpdating(false);
    }
  }

  async function confirmDeletePayment() {
    if (!deleteTarget) return;
    setDeletingPayment(true);
    try {
      await services.deleteManagement.softDeletePayment(deleteTarget.id);
      const removedId = deleteTarget.id;
      if (selectedPaymentId === removedId) {
        setSelectedPaymentId(null);
      }
      setDeleteTarget(null);
      await refreshPayments();
      showNotice(
        `Payment record ${removedId} moved to Recently Deleted. Order payment status was not changed.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete payment record.',
        'error'
      );
    } finally {
      setDeletingPayment(false);
    }
  }

  const isFinancialComplianceRecord =
    deleteTarget?.status === 'Paid' ||
    deleteTarget?.status === 'Payment Collected' ||
    deleteTarget?.status === 'Refunded';

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* System Management Hub Navigation */}
      <AdminSystemHubTabs />

      {/* Live Payment KPI Summary */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-[#71817A]">
              Collected Value
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1 text-[17px] font-extrabold tabular-nums text-[#172B25]">
            {formatInr(paymentSummary.settledTotal)}
          </p>
          <p className="mt-0.5 text-[10.5px] font-medium text-[#4A5C56]">
            {paymentSummary.settledCount} settled{' '}
            {paymentSummary.settledCount === 1 ? 'record' : 'records'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E1EAE5] bg-white p-3 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-[#71817A]">
              Pending COD
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
              <CreditCard className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1 text-[17px] font-extrabold tabular-nums text-[#172B25]">
            {paymentSummary.pendingCount}
          </p>
          <p className="mt-0.5 text-[10.5px] font-medium text-[#4A5C56]">
            {transactions.length} total{' '}
            {transactions.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>
      </div>

      {/* Payment Status Filter Tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {PAYMENT_TABS.map((tab) => {
          const active = activeTab === tab;
          const count =
            tab === 'All'
              ? transactions.length
              : transactions.filter((t) => t.status === tab).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                active
                  ? 'bg-[#087A55] text-white shadow-xs'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#CBE4D8] hover:bg-[#F0F6F3]'
              }`}
            >
              {tab} {count > 0 ? `(${count})` : ''}
            </button>
          );
        })}
      </div>

      {/* Real Order Payment Transactions List */}
      {filtered.length === 0 ? (
        <AdminEmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="No payment transactions recorded yet."
          description="Real COD and online payment records from customer orders will appear here automatically."
        />
      ) : (
        <>
          {/* Desktop Table Layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(7,91,67,0.16)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F5F8F7] text-[11px] font-extrabold text-[#4A5C56]">
                    <th className="px-4 py-3">Payment ID</th>
                    <th className="px-4 py-3">Order &amp; Customer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Recorded</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0]">
                  {filtered.map((txn) => (
                    <tr key={txn.id} className="hover:bg-[#F8FBFA]">
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11.5px] font-extrabold text-[#172B25]">
                          {txn.id}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-[#71817A]">
                          {txn.paymentMethod}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-[#172B25]">
                          #{txn.orderNumber}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#4A5C56]">
                          {txn.customerName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${getPaymentBadgeClasses(
                            txn.status
                          )}`}
                        >
                          {txn.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#087A55]">
                        {formatInr(txn.amountInr)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] tabular-nums text-[#71817A]">
                        {formatDateTime(txn.timestamp)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentId(txn.id)}
                            className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#D7EFE3]"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete payment ${txn.id}`}
                            title="Delete payment record"
                            onClick={() => setDeleteTarget(txn)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Compact Cards */}
          <div className="space-y-2 md:hidden">
            {filtered.map((txn) => (
              <div
                key={txn.id}
                className="flex w-full items-center gap-2 rounded-2xl border border-[#E1EAE5] bg-white px-2.5 py-2.5 shadow-[0_6px_16px_-12px_rgba(7,91,67,0.14)]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPaymentId(txn.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E8F7F0] text-[#087A55]">
                      <CreditCard className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11.5px] font-extrabold text-[#172B25]">
                        {txn.id}
                      </p>
                      <p className="truncate text-[11px] text-[#4A5C56]">
                        #{txn.orderNumber} · {txn.customerName}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-[13px] font-extrabold tabular-nums text-[#172B25]">
                      {formatInr(txn.amountInr)}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold ${getPaymentBadgeClasses(
                        txn.status
                      )}`}
                    >
                      {txn.status}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  aria-label={`Delete payment ${txn.id}`}
                  title="Delete payment record"
                  onClick={() => setDeleteTarget(txn)}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors active:scale-95 hover:bg-[#FEE2E2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Transaction Details Sheet Modal */}
      <AdminSheetModal
        open={Boolean(selectedTxn)}
        title="Payment Settlement Details"
        subtitle={selectedTxn?.id}
        onClose={() => setSelectedPaymentId(null)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                if (selectedTxn) setDeleteTarget(selectedTxn);
              }}
              className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs font-extrabold text-[#BA1A1A] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Record</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedPaymentId(null)}
              className="h-10 cursor-pointer rounded-xl bg-[#087A55] text-xs font-extrabold text-white transition-colors hover:bg-[#075B43]"
            >
              Done
            </button>
          </div>
        }
      >
        {selectedTxn && (
          <div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Payment ID</dt>
                <dd className="break-all text-right font-mono font-extrabold text-[#172B25]">
                  {selectedTxn.id}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Reference ID</dt>
                <dd className="font-bold text-[#172B25]">
                  {selectedTxn.paymentReference}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Order Number</dt>
                <dd className="font-bold text-[#172B25]">
                  #{selectedTxn.orderNumber}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Customer</dt>
                <dd className="font-bold text-[#172B25]">
                  {selectedTxn.customerName}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Payment Method</dt>
                <dd className="font-semibold text-[#172B25]">
                  {selectedTxn.paymentMethod}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Recorded Amount</dt>
                <dd className="text-sm font-extrabold tabular-nums text-[#087A55]">
                  {formatInr(selectedTxn.amountInr)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Order Total</dt>
                <dd className="font-extrabold tabular-nums text-[#172B25]">
                  {formatInr(selectedTxn.orderTotalInr)}
                </dd>
              </div>
              {selectedTxn.adminName && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#71817A]">Recorded By</dt>
                  <dd className="font-semibold text-[#172B25]">
                    {selectedTxn.adminName}
                  </dd>
                </div>
              )}
              {selectedTxn.note && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#71817A]">Note</dt>
                  <dd className="max-w-[65%] text-right font-medium text-[#4A5C56]">
                    {selectedTxn.note}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-[#71817A]">Recorded On</dt>
                <dd className="font-medium tabular-nums text-[#4A5C56]">
                  {formatDateTime(selectedTxn.timestamp)}
                </dd>
              </div>
            </dl>

            {selectedOrder && (
              <div className="mt-4 border-t border-[#EDF3F0] pt-3">
                <p className="mb-2 text-[11.5px] font-bold text-[#4A5C56]">
                  Update Order Payment Status
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {CANONICAL_PAYMENT_STATUSES.map((st) => {
                    const isLockedPaid =
                      selectedOrderPaymentStatus === 'Paid' && st === 'Paid';
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={updating || isLockedPaid}
                        onClick={() =>
                          void handleMarkPayment(
                            selectedOrder.id,
                            selectedOrder.orderNumber,
                            selectedOrder.grandTotalInr,
                            st
                          )
                        }
                        className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${
                          selectedOrderPaymentStatus === st
                            ? 'border-[#087A55] bg-[#087A55] text-white'
                            : 'border-[#E1EAE5] bg-[#F5F8F7] text-[#4A5C56] hover:border-[#CBE4D8] hover:bg-[#E8F7F0] hover:text-[#087A55]'
                        }`}
                      >
                        {isLockedPaid && <Lock className="h-3 w-3" />}
                        <span>{st}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </AdminSheetModal>

      {/* Payment Delete Confirmation Popup with Financial/Legal Warning */}
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Move Payment Record to Recently Deleted?"
        message="This payment entry will be moved to Recently Deleted and can be restored later. The parent order's payment status and other payment records will NOT be altered."
        confirmLabel="Delete Payment"
        danger
        loading={deletingPayment}
        onConfirm={() => void confirmDeletePayment()}
        onCancel={() => {
          if (!deletingPayment) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="space-y-2.5">
            <div className="space-y-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#71817A]">Payment ID</span>
                <span className="break-all text-right font-mono font-extrabold text-[#172B25]">
                  {deleteTarget.id}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#71817A]">Order ID</span>
                <span className="font-bold text-[#172B25]">
                  #{deleteTarget.orderNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#71817A]">Amount</span>
                <span className="font-extrabold tabular-nums text-[#087A55]">
                  {formatInr(deleteTarget.amountInr)}
                </span>
              </div>
            </div>

            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11.5px] ${
                isFinancialComplianceRecord
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  : 'border-[#FDE68A] bg-[#FEF3C7] text-[#78350F]'
              }`}
            >
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isFinancialComplianceRecord ? 'text-[#BA1A1A]' : 'text-[#B45309]'
                }`}
              />
              <p className="font-medium leading-relaxed">
                {isFinancialComplianceRecord
                  ? 'Financial & Legal Record Warning: This is a settled payment/refund entry. Confirm it is a duplicate or erroneous record before deleting, as accounting and tax regulations may require retaining genuine payment records.'
                  : 'Financial Record Notice: Only remove duplicate, test, or invalid payment records. Original order status remains unchanged.'}
              </p>
            </div>
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
