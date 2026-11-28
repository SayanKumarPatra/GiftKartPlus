import { useMemo, useState } from 'react';
import { AlertTriangle, CreditCard, Lock, Trash2 } from 'lucide-react';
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
              className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-bold transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] text-white shadow-xs'
                  : 'border border-[#EBD8FF] bg-white text-[#4A3860]'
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
          <div className="hidden overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_8px_22px_-16px_rgba(106,17,203,0.18)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EFE3FF] bg-[#FAF6FF] text-[11px] font-extrabold text-[#594A6B]">
                    <th className="px-4 py-3">Payment ID</th>
                    <th className="px-4 py-3">Order &amp; Customer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Recorded</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2E9FF]">
                  {filtered.map((txn) => (
                    <tr key={txn.id} className="hover:bg-[#FCF9FF]">
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11.5px] font-extrabold text-[#2B0B4E]">
                          {txn.id}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-[#6E5B85]">
                          {txn.paymentMethod}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-[#2B0B4E]">
                          #{txn.orderNumber}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#6E5B85]">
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
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#2B0B4E]">
                        {formatInr(txn.amountInr)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] tabular-nums text-[#6E5B85]">
                        {formatDateTime(txn.timestamp)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentId(txn.id)}
                            className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#E2D4F4] bg-[#FAF6FF] px-3 text-[11.5px] font-bold text-[#6A11CB] whitespace-nowrap transition-colors hover:bg-[#F1E6FF]"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete payment ${txn.id}`}
                            title="Delete payment record"
                            onClick={() => setDeleteTarget(txn)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#FF4D8D]/35 bg-[#FFF0F6] text-[#C81E62] transition-colors hover:bg-[#FFE1EE]"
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
          <div className="space-y-2.5 md:hidden">
            {filtered.map((txn) => (
              <div
                key={txn.id}
                className="flex w-full items-center gap-2 rounded-2xl border border-[#EBD8FF]/90 bg-white px-3 py-3 shadow-[0_6px_16px_-12px_rgba(106,17,203,0.18)]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPaymentId(txn.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2.5 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4EAFF] text-[#6A11CB]">
                      <CreditCard className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[12px] font-extrabold text-[#2B0B4E]">
                        {txn.id}
                      </p>
                      <p className="truncate text-[11.5px] text-[#6E5B85]">
                        #{txn.orderNumber} · {txn.customerName}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[13.5px] font-extrabold tabular-nums text-[#2B0B4E]">
                      {formatInr(txn.amountInr)}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getPaymentBadgeClasses(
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
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#FF4D8D]/30 bg-[#FFF0F6] text-[#C81E62] transition-colors active:scale-95 hover:bg-[#FFE1EE]"
                >
                  <Trash2 className="h-4 w-4" />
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
              className="flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FF4D8D]/35 bg-[#FFF0F6] text-xs font-extrabold text-[#C81E62] hover:bg-[#FFE1EE]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Record</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedPaymentId(null)}
              className="h-11 cursor-pointer rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#540CA6] text-xs font-extrabold text-white"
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
                <dt className="text-[#6E5B85]">Payment ID</dt>
                <dd className="break-all text-right font-mono font-extrabold text-[#2B0B4E]">
                  {selectedTxn.id}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Reference ID</dt>
                <dd className="font-bold text-[#2B0B4E]">
                  {selectedTxn.paymentReference}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Order Number</dt>
                <dd className="font-bold text-[#2B0B4E]">
                  #{selectedTxn.orderNumber}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Customer</dt>
                <dd className="font-bold text-[#2B0B4E]">
                  {selectedTxn.customerName}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Payment Method</dt>
                <dd className="font-semibold text-[#2B0B4E]">
                  {selectedTxn.paymentMethod}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Recorded Amount</dt>
                <dd className="text-sm font-extrabold tabular-nums text-[#6A11CB]">
                  {formatInr(selectedTxn.amountInr)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Order Total</dt>
                <dd className="font-extrabold tabular-nums text-[#2B0B4E]">
                  {formatInr(selectedTxn.orderTotalInr)}
                </dd>
              </div>
              {selectedTxn.adminName && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E5B85]">Recorded By</dt>
                  <dd className="font-semibold text-[#2B0B4E]">
                    {selectedTxn.adminName}
                  </dd>
                </div>
              )}
              {selectedTxn.note && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6E5B85]">Note</dt>
                  <dd className="max-w-[65%] text-right font-medium text-[#4A3860]">
                    {selectedTxn.note}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-[#6E5B85]">Recorded On</dt>
                <dd className="font-medium tabular-nums text-[#4A3860]">
                  {formatDateTime(selectedTxn.timestamp)}
                </dd>
              </div>
            </dl>

            {selectedOrder && (
              <div className="mt-4 border-t border-[#EFE3FF] pt-3">
                <p className="mb-2 text-[11.5px] font-bold text-[#4A3860]">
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
                            ? 'border-[#6A11CB] bg-[#6A11CB] text-white'
                            : 'border-[#EBD8FF] bg-[#FAF6FF] text-[#4A3860]'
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
            <div className="rounded-xl border border-[#EBD8FF] bg-[#FAF6FF] px-3 py-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5B85]">Payment ID</span>
                <span className="break-all text-right font-mono font-extrabold text-[#1E1035]">
                  {deleteTarget.id}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5B85]">Order ID</span>
                <span className="font-bold text-[#1E1035]">
                  #{deleteTarget.orderNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6E5B85]">Amount</span>
                <span className="font-extrabold tabular-nums text-[#6A11CB]">
                  {formatInr(deleteTarget.amountInr)}
                </span>
              </div>
            </div>

            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11.5px] ${
                isFinancialComplianceRecord
                  ? 'border-[#FF4D8D]/40 bg-[#FFF0F6] text-[#9E1650]'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isFinancialComplianceRecord ? 'text-[#FF4D8D]' : 'text-amber-600'
                }`}
              />
              <p className="leading-relaxed font-medium">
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
