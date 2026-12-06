import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Box,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  Eye,
  FileDown,
  FileText,
  Gift,
  History,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Package,
  Pencil,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  useOrders,
  useProductReviews,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { formatDateTime, formatInr } from '../../utils/format';
import {
  CANONICAL_PAYMENT_STATUSES,
  CORE_ORDER_STAGES,
  EXCEPTION_ORDER_STATUSES,
  getAutoNotificationMessage,
  getOrderBadgeClasses,
  getPaymentBadgeClasses,
  getStatusDisplayLabel,
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import {
  downloadOrderReceiptPdf,
  isOrderReceiptAvailable,
  printOrderReceipt,
  resolveOrderReceipt,
} from '../../utils/orderReceiptPdf';
import { DeliveryVanTracker } from '../../components/order/DeliveryVanTracker';
import { OrderReceiptModal } from '../../components/order/OrderReceiptModal';
import type {
  CanonicalOrderStatus,
  CanonicalPaymentStatus,
  DemoOrder,
  OrderShippingDetails,
} from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
} from '../../components/admin/AdminSharedUI';

type OrderFilterTab =
  | 'All'
  | 'New Order'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Exceptions';

type DateRangeFilter = 'ALL' | 'TODAY' | '7D' | '30D';

const FILTER_TABS: { key: OrderFilterTab; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: 'New Order', label: 'New Order' },
  { key: 'Processing', label: 'Processing' },
  { key: 'Packed', label: 'Packed' },
  { key: 'Shipped', label: 'Shipped' },
  { key: 'In Transit', label: 'In Transit' },
  { key: 'Out for Delivery', label: 'Out for Delivery' },
  { key: 'Delivered', label: 'Delivered' },
  { key: 'Exceptions', label: 'Cancelled / Issues' },
];

const DATE_RANGE_OPTIONS: { key: DateRangeFilter; label: string }[] = [
  { key: 'ALL', label: 'All Dates' },
  { key: 'TODAY', label: 'Today' },
  { key: '7D', label: 'Last 7 Days' },
  { key: '30D', label: 'Last 30 Days' },
];

const ADDRESS_LOCKED_STATUSES = new Set<CanonicalOrderStatus>([
  'Delivered',
  'Cancelled',
  'Returned',
  'Delivery Failed',
]);

function toDateTimeLocalValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function toDateInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function matchesFilter(order: DemoOrder, tab: OrderFilterTab): boolean {
  if (tab === 'All') return true;
  const canonical = normalizeOrderStatus(order.fulfillmentStatus);
  if (tab === 'Exceptions') {
    return (
      canonical === 'Cancelled' ||
      canonical === 'Delivery Failed' ||
      canonical === 'Returned'
    );
  }
  return canonical === tab;
}

function matchesDateRange(createdAt: string, range: DateRangeFilter): boolean {
  if (range === 'ALL') return true;
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return true;
  const now = new Date();
  if (range === 'TODAY') {
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    return ts >= startOfToday;
  }
  const days = range === '7D' ? 7 : 30;
  return ts >= Date.now() - days * 24 * 60 * 60 * 1000;
}

function resolveTabFromQuery(statusParam: string | null): OrderFilterTab | null {
  if (!statusParam) return null;
  const normalized = statusParam.trim().toLowerCase();
  if (normalized === 'all') return 'All';
  if (normalized === 'new' || normalized === 'new order' || normalized === 'order placed') {
    return 'New Order';
  }
  if (normalized === 'processing') return 'Processing';
  if (normalized === 'packed') return 'Packed';
  if (normalized === 'shipped') return 'Shipped';
  if (normalized === 'in transit') return 'In Transit';
  if (normalized === 'out for delivery') return 'Out for Delivery';
  if (normalized === 'delivered') return 'Delivered';
  if (
    normalized === 'cancelled' ||
    normalized === 'exceptions' ||
    normalized === 'returned' ||
    normalized === 'delivery failed'
  ) {
    return 'Exceptions';
  }
  return null;
}

function getTileShortLabel(status: CanonicalOrderStatus): string {
  switch (status) {
    case 'New Order':
      return 'New';
    case 'Processing':
      return 'Processing';
    case 'Packed':
      return 'Packed';
    case 'Shipped':
      return 'Shipped';
    case 'In Transit':
      return 'In Transit';
    case 'Out for Delivery':
      return 'Out for Delivery';
    case 'Delivered':
      return 'Delivered';
    default:
      return status;
  }
}

function StatusTileIcon({ status }: { status: CanonicalOrderStatus }) {
  switch (status) {
    case 'New Order':
      return <Box className="h-4 w-4" />;
    case 'Processing':
      return <Settings className="h-4 w-4" />;
    case 'Packed':
      return <Gift className="h-4 w-4" />;
    case 'Shipped':
      return <Truck className="h-4 w-4" />;
    case 'In Transit':
      return <Navigation className="h-4 w-4" />;
    case 'Out for Delivery':
      return <Truck className="h-4 w-4" />;
    case 'Delivered':
      return <CheckCircle2 className="h-4 w-4" />;
    case 'Cancelled':
      return <XCircle className="h-3.5 w-3.5" />;
    case 'Delivery Failed':
      return <AlertTriangle className="h-3.5 w-3.5" />;
    case 'Returned':
      return <RotateCcw className="h-3.5 w-3.5" />;
  }
}

export function AdminOrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: orders } = useOrders();
  const { data: storeSettings } = useStoreSettings();
  const { data: allReviews } = useProductReviews();

  const [activeTab, setActiveTab] = useState<OrderFilterTab>('All');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(20);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  // Sync URL query params (?status=... & ?orderId=...)
  useEffect(() => {
    const statusParam = searchParams.get('status');
    const orderIdParam = searchParams.get('orderId');
    const mappedTab = resolveTabFromQuery(statusParam);
    if (mappedTab) {
      setActiveTab(mappedTab);
    }
    if (orderIdParam) {
      setSelectedOrderId(orderIdParam);
    }
  }, [searchParams]);

  useEffect(() => {
    setVisibleCount(20);
  }, [activeTab, dateRange, searchQuery]);

  // Order Status Update Form State
  const [nextStatus, setNextStatus] = useState<CanonicalOrderStatus>('New Order');
  const [updateDateTime, setUpdateDateTime] = useState<string>(toDateTimeLocalValue());
  const [customerNote, setCustomerNote] = useState<string>('');
  const [shippingForm, setShippingForm] = useState<OrderShippingDetails>({});
  const [savingStatus, setSavingStatus] = useState(false);

  // COD Payment Management Form State
  const [paymentStatusDraft, setPaymentStatusDraft] =
    useState<CanonicalPaymentStatus>('Unpaid');
  const [collectedAmountDraft, setCollectedAmountDraft] = useState<string>('0');
  const [collectionDateDraft, setCollectionDateDraft] = useState<string>(
    toDateTimeLocalValue()
  );
  const [paymentNoteDraft, setPaymentNoteDraft] = useState<string>('');
  const [paymentEditorOpen, setPaymentEditorOpen] = useState(false);
  const [confirmPaidOpen, setConfirmPaidOpen] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);

  // Edit Delivery Address Modal State
  const [editAddressOpen, setEditAddressOpen] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState({
    fullName: '',
    phone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    pincode: '',
    note: '',
  });

  // Quick Actions / PDF / Receipt Preview / Previous Orders Modal / Delete Order
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [receiptPreviewOpen, setReceiptPreviewOpen] = useState(false);
  const [previousOrdersOpen, setPreviousOrdersOpen] = useState(false);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<DemoOrder | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [reviewLightbox, setReviewLightbox] = useState<{
    photos: string[];
    index: number;
    caption: string;
  } | null>(null);

  // Address Change Request Review State
  const [resolvingAddressChange, setResolvingAddressChange] = useState(false);
  const [addressRejectNote, setAddressRejectNote] = useState('');

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const selectedOrderReviews = useMemo(() => {
    if (!selectedOrder) return [];
    return allReviews.filter(
      (r) => !r.isSampleData && r.orderId === selectedOrder.id
    );
  }, [allReviews, selectedOrder]);

  // Synchronize forms whenever selected order changes
  useEffect(() => {
    if (!selectedOrder) return;
    const canonical = normalizeOrderStatus(selectedOrder.fulfillmentStatus);
    const canonicalPay = normalizePaymentStatus(selectedOrder);
    const existingShipping = selectedOrder.shippingDetails || {};
    const existingPay = selectedOrder.paymentDetails;

    setNextStatus(canonical);
    setUpdateDateTime(toDateTimeLocalValue());
    setCustomerNote('');
    setShippingForm({
      packingCompletedAt: existingShipping.packingCompletedAt || toDateInputValue(),
      packingNote: existingShipping.packingNote || '',
      courierName: existingShipping.courierName || '',
      trackingId: existingShipping.trackingId || '',
      shippedDate: existingShipping.shippedDate || toDateInputValue(),
      currentShippingUpdate: existingShipping.currentShippingUpdate || '',
      expectedDeliveryDate: existingShipping.expectedDeliveryDate || '',
      outForDeliveryDate: existingShipping.outForDeliveryDate || toDateInputValue(),
      deliveryRemarks: existingShipping.deliveryRemarks || '',
      deliveredAt: existingShipping.deliveredAt || toDateTimeLocalValue(),
      deliveryConfirmation: existingShipping.deliveryConfirmation || '',
      exceptionReason: existingShipping.exceptionReason || '',
    });

    setPaymentStatusDraft(canonicalPay);
    setCollectedAmountDraft(
      String(
        existingPay?.collectedAmountInr !== undefined && existingPay.collectedAmountInr > 0
          ? existingPay.collectedAmountInr
          : selectedOrder.grandTotalInr
      )
    );
    setCollectionDateDraft(
      existingPay?.collectionDate
        ? toDateTimeLocalValue(new Date(existingPay.collectionDate))
        : toDateTimeLocalValue()
    );
    setPaymentNoteDraft(existingPay?.note || '');
    setPaymentEditorOpen(false);
    setAddressRejectNote('');
  }, [selectedOrder?.id, selectedOrder?.updatedAt]);

  const tabCounts = useMemo(() => {
    const counts: Record<OrderFilterTab, number> = {
      All: orders.length,
      'New Order': 0,
      Processing: 0,
      Packed: 0,
      Shipped: 0,
      'In Transit': 0,
      'Out for Delivery': 0,
      Delivered: 0,
      Exceptions: 0,
    };
    for (const order of orders) {
      const canonical = normalizeOrderStatus(order.fulfillmentStatus);
      if (
        canonical === 'Cancelled' ||
        canonical === 'Delivery Failed' ||
        canonical === 'Returned'
      ) {
        counts.Exceptions += 1;
      } else if (canonical in counts) {
        counts[canonical as OrderFilterTab] += 1;
      }
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (!matchesFilter(order, activeTab)) return false;
      if (!matchesDateRange(order.createdAt, dateRange)) return false;
      if (!q) return true;
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        (order.receipt?.receiptNumber || '').toLowerCase().includes(q) ||
        order.customer.fullName.toLowerCase().includes(q) ||
        order.customer.phone.toLowerCase().includes(q) ||
        (order.customer.email || '').toLowerCase().includes(q) ||
        (order.shippingDetails?.trackingId || '').toLowerCase().includes(q) ||
        order.items.some((i) => i.productNameSnapshot.toLowerCase().includes(q))
      );
    });
  }, [orders, activeTab, dateRange, searchQuery]);

  const customerPreviousOrders = useMemo(() => {
    if (!selectedOrder) return [];
    const email = (selectedOrder.customer.email || '').trim().toLowerCase();
    const phone = (selectedOrder.customer.phone || '').trim();
    return orders.filter((o) => {
      const sameAccount =
        selectedOrder.customerAccountId &&
        o.customerAccountId === selectedOrder.customerAccountId;
      const sameEmail = email && (o.customer.email || '').trim().toLowerCase() === email;
      const samePhone = phone && o.customer.phone.trim() === phone;
      return sameAccount || sameEmail || samePhone;
    });
  }, [orders, selectedOrder]);

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3800);
  }

  function closeOrderDetail() {
    setSelectedOrderId(null);
    if (searchParams.has('orderId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('orderId');
      setSearchParams(next, { replace: true });
    }
  }

  function openEditAddressModal(order: DemoOrder) {
    setAddressDraft({
      fullName: order.customer.fullName || '',
      phone: order.customer.phone || '',
      addressLine1: order.customer.addressLine1 || '',
      addressLine2: order.customer.addressLine2 || '',
      city: order.customer.city || '',
      state: order.customer.state || '',
      pincode: order.customer.pincode || '',
      note: '',
    });
    setEditAddressOpen(true);
  }

  async function handleSaveDeliveryAddress() {
    if (!selectedOrder) return;
    setSavingAddress(true);
    try {
      await services.orders.adminUpdateOrderDeliveryAddress(selectedOrder.id, {
        fullName: addressDraft.fullName,
        phone: addressDraft.phone,
        addressLine1: addressDraft.addressLine1,
        addressLine2: addressDraft.addressLine2 || undefined,
        city: addressDraft.city,
        state: addressDraft.state,
        pincode: addressDraft.pincode,
        note: addressDraft.note || undefined,
      });
      setEditAddressOpen(false);
      showNotice(
        `Delivery address updated for #${selectedOrder.orderNumber}. Synced live with customer view.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update delivery address.',
        'error'
      );
    } finally {
      setSavingAddress(false);
    }
  }

  function updateShippingField<K extends keyof OrderShippingDetails>(key: K, value: string) {
    setShippingForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSaveOrderStatus() {
    if (!selectedOrder) return;
    setSavingStatus(true);
    try {
      const payloadShipping: Partial<OrderShippingDetails> = {};
      if (nextStatus === 'Packed') {
        payloadShipping.packingCompletedAt = shippingForm.packingCompletedAt;
        payloadShipping.packingNote = shippingForm.packingNote;
      } else if (nextStatus === 'Shipped') {
        payloadShipping.courierName = shippingForm.courierName;
        payloadShipping.trackingId = shippingForm.trackingId;
        payloadShipping.shippedDate = shippingForm.shippedDate;
      } else if (nextStatus === 'In Transit') {
        payloadShipping.currentShippingUpdate = shippingForm.currentShippingUpdate;
        payloadShipping.expectedDeliveryDate = shippingForm.expectedDeliveryDate;
      } else if (nextStatus === 'Out for Delivery') {
        payloadShipping.outForDeliveryDate = shippingForm.outForDeliveryDate;
        payloadShipping.deliveryRemarks = shippingForm.deliveryRemarks;
      } else if (nextStatus === 'Delivered') {
        payloadShipping.deliveredAt = shippingForm.deliveredAt;
        payloadShipping.deliveryConfirmation = shippingForm.deliveryConfirmation;
      } else if (
        nextStatus === 'Cancelled' ||
        nextStatus === 'Delivery Failed' ||
        nextStatus === 'Returned'
      ) {
        payloadShipping.exceptionReason = shippingForm.exceptionReason;
        payloadShipping.deliveryRemarks = shippingForm.deliveryRemarks;
      }

      const result = await services.orders.updateOrderStatusDetailed(selectedOrder.id, {
        status: nextStatus,
        updateDateTime: updateDateTime ? new Date(updateDateTime).toISOString() : undefined,
        customerNote: customerNote.trim() || undefined,
        shippingDetails: payloadShipping,
      });

      const label = getStatusDisplayLabel(nextStatus);
      if (result.notificationSent) {
        showNotice(
          `Order #${selectedOrder.orderNumber} updated to ${label}. Customer notified automatically.`
        );
      } else if (result.duplicateSkipped) {
        showNotice(
          `Order #${selectedOrder.orderNumber} saved (${label}). Duplicate notification skipped.`
        );
      } else {
        showNotice(`Order #${selectedOrder.orderNumber} updated to ${label}.`);
      }
      setCustomerNote('');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update order status.',
        'error'
      );
    } finally {
      setSavingStatus(false);
    }
  }

  async function executePaymentUpdate(targetStatus: CanonicalPaymentStatus) {
    if (!selectedOrder) return;
    setSavingPayment(true);
    try {
      const amount = Math.max(0, Number(collectedAmountDraft) || 0);
      const result = await services.orders.confirmOrderPayment(selectedOrder.id, {
        status: targetStatus,
        collectedAmountInr:
          targetStatus === 'Unpaid' ? 0 : amount || selectedOrder.grandTotalInr,
        collectionDate: collectionDateDraft
          ? new Date(collectionDateDraft).toISOString()
          : undefined,
        note: paymentNoteDraft.trim() || undefined,
      });
      setConfirmPaidOpen(false);
      setPaymentEditorOpen(false);
      if (result.notificationSent) {
        showNotice(
          `Payment marked as ${targetStatus} for #${selectedOrder.orderNumber}. Customer notified.`
        );
      } else {
        showNotice(
          `Payment status saved as ${targetStatus} for #${selectedOrder.orderNumber}.`
        );
      }
    } catch (err) {
      setConfirmPaidOpen(false);
      showNotice(
        err instanceof Error ? err.message : 'Unable to save payment status.',
        'error'
      );
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleDownloadReceivedCopy() {
    if (!selectedOrder || !isOrderReceiptAvailable(selectedOrder)) {
      showNotice(
        'Official Order Receipt unlocks only after the order is marked Delivered.',
        'error'
      );
      return;
    }
    setGeneratingPdf(true);
    try {
      await downloadOrderReceiptPdf(selectedOrder, storeSettings);
      const rcp = resolveOrderReceipt(selectedOrder);
      showNotice(`Official Receipt PDF (${rcp.receiptNumber}) downloaded.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to generate Official Receipt PDF.',
        'error'
      );
    } finally {
      setGeneratingPdf(false);
    }
  }

  function handlePrintReceivedCopy() {
    if (!selectedOrder || !isOrderReceiptAvailable(selectedOrder)) {
      showNotice(
        'Official Order Receipt can be printed only after the order is Delivered.',
        'error'
      );
      return;
    }
    printOrderReceipt(selectedOrder, storeSettings);
  }

  function handleOpenCustomerProfile() {
    if (!selectedOrder) return;
    const params = new URLSearchParams();
    if (selectedOrder.customerAccountId) {
      params.set('customerId', selectedOrder.customerAccountId);
    }
    if (selectedOrder.customer.email) {
      params.set('email', selectedOrder.customer.email);
    }
    navigate(`/admin/customers?${params.toString()}`);
  }

  async function confirmDeleteOrder() {
    if (!deleteOrderTarget) return;
    setDeletingOrder(true);
    try {
      await services.deleteManagement.softDeleteOrder(deleteOrderTarget.id);
      const removedNumber = deleteOrderTarget.orderNumber;
      if (selectedOrderId === deleteOrderTarget.id) {
        closeOrderDetail();
      }
      setDeleteOrderTarget(null);
      showNotice(`Order #${removedNumber} moved to Recently Deleted.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete order.',
        'error'
      );
    } finally {
      setDeletingOrder(false);
    }
  }

  async function handleResolveAddressChange(decision: 'APPROVE' | 'REJECT') {
    if (!selectedOrder || resolvingAddressChange) return;
    setResolvingAddressChange(true);
    try {
      await services.orders.resolveOrderAddressChange(
        selectedOrder.id,
        decision,
        decision === 'REJECT' ? addressRejectNote.trim() || undefined : undefined
      );
      setAddressRejectNote('');
      showNotice(
        decision === 'APPROVE'
          ? `Address change approved & updated for #${selectedOrder.orderNumber}.`
          : `Address change request declined for #${selectedOrder.orderNumber}.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update address change request.',
        'error'
      );
    } finally {
      setResolvingAddressChange(false);
    }
  }

  // =========================================================================
  // ORDER DETAILS VIEW (SCREENS 04 & 05 — STITCH GREEN & WHITE)
  // =========================================================================
  if (selectedOrder) {
    const canonicalStatus = normalizeOrderStatus(selectedOrder.fulfillmentStatus);
    const canonicalPayment = normalizePaymentStatus(selectedOrder);
    const isAlreadyPaid = canonicalPayment === 'Paid';
    const receiptAvailable = isOrderReceiptAvailable(selectedOrder);
    const canEditAddress = !ADDRESS_LOCKED_STATUSES.has(canonicalStatus);
    const orderNotifications = Array.isArray(selectedOrder.notifications)
      ? selectedOrder.notifications
      : [];
    const willSkipDuplicateNotification = orderNotifications.some(
      (n) => n.eventKey === `STATUS:${nextStatus}`
    );
    const paymentHistory = Array.isArray(selectedOrder.paymentHistory)
      ? selectedOrder.paymentHistory
      : [];
    const activityTimeline = [...(selectedOrder.statusHistory || [])].reverse();
    const cleanPhone = (selectedOrder.customer.phone || '').replace(/[^+\d]/g, '');
    const collectedDisplay =
      selectedOrder.paymentDetails?.collectedAmountInr ??
      (isAlreadyPaid ? selectedOrder.grandTotalInr : 0);

    const cancelHistoryEntry =
      canonicalStatus === 'Cancelled'
        ? [...(selectedOrder.statusHistory || [])]
            .reverse()
            .find((h) => normalizeOrderStatus(h.status) === 'Cancelled')
        : null;

    return (
      <div className="mx-auto max-w-4xl pb-6 lg:max-w-none">
        <AdminToast
          message={toast?.message ?? null}
          tone={toast?.tone}
          onClose={() => setToast(null)}
        />

        {/* Desktop Clean Header Bar (Reference Screen 3 — >= 1024px) */}
        <div className="mb-5 hidden items-center justify-between gap-4 border-b border-[#E1EAE5] pb-4 lg:flex">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={closeOrderDetail}
              aria-label="Back to Orders"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#E1EAE5] bg-white text-[#172B25] shadow-2xs transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] hover:text-[#087A55]"
            >
              <ArrowLeft className="h-4.5 w-4.5 stroke-[2.2]" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="truncate text-[22px] font-extrabold tracking-tight text-[#172B25]">
                  Order Details #{selectedOrder.orderNumber}
                </h1>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-extrabold ${getOrderBadgeClasses(
                    canonicalStatus
                  )}`}
                >
                  {canonicalStatus === 'Delivered' && <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>{getStatusDisplayLabel(canonicalStatus)}</span>
                </span>
              </div>
              <p className="mt-0.5 truncate text-[12.5px] font-medium text-[#71817A]">
                Placed: <span className="font-semibold text-[#4A5C56]">{formatDateTime(selectedOrder.createdAt)}</span>
                {' · '}Total:{' '}
                <span className="font-bold tabular-nums text-[#172B25]">
                  {formatInr(selectedOrder.grandTotalInr)}
                </span>
                {' · '}Payment:{' '}
                <span className="font-semibold text-[#4A5C56]">
                  {canonicalPayment} ({selectedOrder.paymentMethod || 'COD'})
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={!receiptAvailable || generatingPdf}
              onClick={() => void handleDownloadReceivedCopy()}
              title={
                receiptAvailable
                  ? 'Download Official Invoice PDF'
                  : 'Unlocks once order is Delivered'
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#087A55]/40 bg-white px-4 text-[12.5px] font-bold text-[#087A55] shadow-2xs transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#71817A]"
            >
              {receiptAvailable ? (
                <FileDown className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span>
                {generatingPdf ? 'Preparing PDF...' : 'Download Invoice'}
              </span>
            </button>

            <button
              type="button"
              disabled={!receiptAvailable}
              onClick={handlePrintReceivedCopy}
              title={
                receiptAvailable
                  ? 'Print Official Order Receipt'
                  : 'Print unlocks once order is Delivered'
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#E1EAE5] bg-white px-4 text-[12.5px] font-bold text-[#087A55] shadow-2xs transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:bg-[#F5F8F7] disabled:text-[#71817A]"
            >
              <Printer className="h-4 w-4" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteOrderTarget(selectedOrder)}
              title="Delete Order"
              aria-label={`Delete order ${selectedOrder.orderNumber}`}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-[20px] border border-[#E1EAE5] bg-[#F5F8F7] shadow-[0_12px_32px_-20px_rgba(8,122,85,0.28)] lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none">
          {/* Mobile Top Deep Green Navigation Bar (< 1024px — Preserved) */}
          <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#075B43] via-[#087A55] to-[#10A875] px-3 py-2.5 text-white sm:px-4 lg:hidden">
            <button
              type="button"
              onClick={closeOrderDetail}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11.5px] font-extrabold text-white backdrop-blur-xs transition-colors hover:bg-white/25"
            >
              <ArrowLeft className="h-3.5 w-3.5 stroke-[2.4]" />
              <span className="sm:hidden">Back</span>
              <span className="hidden sm:inline">Back to Orders</span>
            </button>

            <h2 className="truncate text-[14px] font-extrabold tracking-tight text-white sm:text-[15px]">
              Order Details
            </h2>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={!receiptAvailable}
                onClick={handlePrintReceivedCopy}
                title={
                  receiptAvailable
                    ? 'Print Official Order Receipt'
                    : 'Print unlocks once order is Delivered'
                }
                className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 text-[11px] font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {receiptAvailable ? (
                  <Printer className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Print</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteOrderTarget(selectedOrder)}
                title="Delete Order"
                aria-label={`Delete order ${selectedOrder.orderNumber}`}
                className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full bg-[#BA1A1A] px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-[#991B1B]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5 p-2.5 sm:p-3.5 lg:space-y-4 lg:p-0">
            {/* 1. MOBILE ORDER OVERVIEW SUMMARY CARD (Desktop already shows full details in top header) */}
            <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_20px_-16px_rgba(8,122,85,0.22)] lg:hidden">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] text-[#087A55]">
                    <ShoppingBag className="h-4.5 w-4.5 stroke-[2.2]" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-[15.5px] font-extrabold tracking-tight text-[#172B25] sm:text-[17px]">
                      #{selectedOrder.orderNumber}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-[#4A5C56]">
                      <CalendarClock className="h-3 w-3 shrink-0 text-[#087A55]" />
                      <span className="truncate">
                        {formatDateTime(selectedOrder.createdAt)}
                      </span>
                    </p>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold shadow-xs ${getOrderBadgeClasses(
                    canonicalStatus
                  )}`}
                >
                  {getStatusDisplayLabel(canonicalStatus)}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#EDF3F0] pt-2.5 sm:grid-cols-2 sm:items-center">
                <div className="flex items-center gap-2 text-[11.5px] font-extrabold text-[#172B25]">
                  <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                    <Wallet className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">
                    {selectedOrder.paymentMethod || 'Cash on Delivery (COD)'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 sm:justify-end sm:border-l sm:border-[#EDF3F0] sm:pl-4">
                  <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#4A5C56]">
                    <Coins className="h-3.5 w-3.5 text-[#087A55]" />
                    <span>Order Amount</span>
                  </span>
                  <span className="text-[17px] font-extrabold tabular-nums text-[#087A55]">
                    {formatInr(selectedOrder.grandTotalInr)}
                  </span>
                </div>
              </div>

              {/* Mobile Cancellation Reason Banner */}
              {canonicalStatus === 'Cancelled' && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#BA1A1A]" />
                  <div className="min-w-0">
                    <p className="font-extrabold text-[#991B1B]">Order Cancelled</p>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-[#7F1D1D]">
                      Reason:{' '}
                      {selectedOrder.shippingDetails?.exceptionReason ||
                        cancelHistoryEntry?.note ||
                        'Cancelled by customer / admin'}
                    </p>
                    {cancelHistoryEntry?.timestamp && (
                      <p className="mt-0.5 text-[10.5px] font-medium text-[#991B1B]/80">
                        Cancelled on {formatDateTime(cancelHistoryEntry.timestamp)} · By{' '}
                        {cancelHistoryEntry.adminName || cancelHistoryEntry.updatedBy}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* ROW 1 (Desktop 12-Col Split): Status Stepper & Update (Left 8) + Cancellation / Payment / Receipt (Right 4) */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start lg:gap-4">
              <div className="space-y-3 lg:col-span-8 lg:space-y-4">
                {/* 2. ORDER PROGRESS TRACKER */}
                <DeliveryVanTracker order={selectedOrder} />

                {/* 3. UPDATE ORDER STATUS CARD */}
                <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_6px_20px_-16px_rgba(8,122,85,0.2)] lg:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                        <RefreshCw className="h-4 w-4" />
                      </span>
                      <h3 className="text-[14px] font-extrabold text-[#172B25] lg:text-[15.5px]">
                        Order Status <span className="text-[#087A55]">(Update)</span>
                      </h3>
                    </div>
                  </div>

                  {/* 7-Stage Visual Status Tiles */}
                  <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
                    {CORE_ORDER_STAGES.map((st) => {
                      const selected = nextStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setNextStatus(st)}
                          className={`relative flex min-h-[58px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-all active:scale-[0.97] ${
                            selected
                              ? 'border-[#087A55] bg-[#087A55] text-white shadow-[0_8px_16px_-10px_rgba(8,122,85,0.6)]'
                              : 'border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] hover:border-[#087A55]/45 hover:bg-[#E8F7F0]'
                          }`}
                        >
                          {selected && (
                            <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[#087A55] shadow-xs">
                              <Check className="h-2.5 w-2.5 stroke-[3.2]" />
                            </span>
                          )}
                          <StatusTileIcon status={st} />
                          <span
                            className={`text-[10px] leading-tight ${
                              selected ? 'font-extrabold text-white' : 'font-bold text-[#172B25]'
                            }`}
                          >
                            {getTileShortLabel(st)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Exception Status Selector Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-[#71817A]">
                      Other:
                    </span>
                    {EXCEPTION_ORDER_STATUSES.map((st) => {
                      const selected = nextStatus === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setNextStatus(st)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold transition-all ${
                            selected
                              ? 'border-[#BA1A1A] bg-[#BA1A1A] text-white shadow-xs'
                              : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:border-[#BA1A1A]'
                          }`}
                        >
                          <StatusTileIcon status={st} />
                          <span>{st}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Storefront Customer Feature Sync Indicators */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 py-2 text-[10.5px] font-bold">
                    <span className="mr-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#71817A]">
                      Customer View ({getStatusDisplayLabel(nextStatus)}):
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                        nextStatus === 'New Order'
                          ? 'bg-[#FEF3C7] text-[#78350F]'
                          : 'bg-white text-[#71817A] ring-1 ring-[#E1EAE5]'
                      }`}
                    >
                      {nextStatus === 'New Order' ? 'Cancel Order: Active' : 'Cancel Order: Locked'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                        nextStatus === 'Delivered'
                          ? 'bg-[#E8F7F0] text-[#075B43]'
                          : 'bg-white text-[#71817A] ring-1 ring-[#E1EAE5]'
                      }`}
                    >
                      {nextStatus === 'Delivered' ? 'Invoice PDF: Unlocked' : 'Invoice PDF: Locked'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                        nextStatus === 'Delivered'
                          ? 'bg-[#E8F7F0] text-[#075B43]'
                          : 'bg-white text-[#71817A] ring-1 ring-[#E1EAE5]'
                      }`}
                    >
                      {nextStatus === 'Delivered' ? 'Reviews: Unlocked' : 'Reviews: Locked'}
                    </span>
                  </div>

                  {/* Dynamic Status-Specific Shipping Fields */}
                  {nextStatus === 'Packed' && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7] p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Packing Completed Date
                        </label>
                        <input
                          type="date"
                          value={shippingForm.packingCompletedAt || ''}
                          onChange={(e) =>
                            updateShippingField('packingCompletedAt', e.target.value)
                          }
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Packing Note
                        </label>
                        <input
                          type="text"
                          value={shippingForm.packingNote || ''}
                          onChange={(e) => updateShippingField('packingNote', e.target.value)}
                          placeholder="e.g. Packed safely with protective box"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {nextStatus === 'Shipped' && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7] p-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Courier Name
                        </label>
                        <input
                          type="text"
                          value={shippingForm.courierName || ''}
                          onChange={(e) => updateShippingField('courierName', e.target.value)}
                          placeholder="e.g. GiftKart Express / Delhivery"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Tracking ID
                        </label>
                        <input
                          type="text"
                          value={shippingForm.trackingId || ''}
                          onChange={(e) => updateShippingField('trackingId', e.target.value)}
                          placeholder="e.g. GKEXP784563"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 font-mono text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Shipping Date
                        </label>
                        <input
                          type="date"
                          value={shippingForm.shippedDate || ''}
                          onChange={(e) => updateShippingField('shippedDate', e.target.value)}
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {nextStatus === 'In Transit' && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7] p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Current Shipping Update
                        </label>
                        <input
                          type="text"
                          value={shippingForm.currentShippingUpdate || ''}
                          onChange={(e) =>
                            updateShippingField('currentShippingUpdate', e.target.value)
                          }
                          placeholder="e.g. Arrived at regional hub"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#087A55]">
                          Expected Delivery Date
                        </label>
                        <input
                          type="date"
                          value={shippingForm.expectedDeliveryDate || ''}
                          onChange={(e) =>
                            updateShippingField('expectedDeliveryDate', e.target.value)
                          }
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {nextStatus === 'Out for Delivery' && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#CBE4D8] bg-[#E8F7F0]/60 p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#075B43]">
                          Delivery Date
                        </label>
                        <input
                          type="date"
                          value={shippingForm.outForDeliveryDate || ''}
                          onChange={(e) =>
                            updateShippingField('outForDeliveryDate', e.target.value)
                          }
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#075B43]">
                          Delivery Remarks
                        </label>
                        <input
                          type="text"
                          value={shippingForm.deliveryRemarks || ''}
                          onChange={(e) =>
                            updateShippingField('deliveryRemarks', e.target.value)
                          }
                          placeholder="e.g. Delivery partner will call before reaching"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {nextStatus === 'Delivered' && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#CBE4D8] bg-[#E8F7F0]/65 p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#075B43]">
                          Delivered Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          value={shippingForm.deliveredAt || ''}
                          onChange={(e) => updateShippingField('deliveredAt', e.target.value)}
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#075B43]">
                          Delivery Confirmation
                        </label>
                        <input
                          type="text"
                          value={shippingForm.deliveryConfirmation || ''}
                          onChange={(e) =>
                            updateShippingField('deliveryConfirmation', e.target.value)
                          }
                          placeholder="e.g. Handed directly to customer"
                          className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {(nextStatus === 'Cancelled' ||
                    nextStatus === 'Delivery Failed' ||
                    nextStatus === 'Returned') && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#991B1B]">
                          {nextStatus} Reason
                        </label>
                        <input
                          type="text"
                          value={shippingForm.exceptionReason || ''}
                          onChange={(e) =>
                            updateShippingField('exceptionReason', e.target.value)
                          }
                          placeholder={`Enter reason for ${nextStatus.toLowerCase()}`}
                          className="h-10 w-full rounded-xl border border-[#FECACA] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#BA1A1A] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-extrabold text-[#991B1B]">
                          Remarks
                        </label>
                        <input
                          type="text"
                          value={shippingForm.deliveryRemarks || ''}
                          onChange={(e) =>
                            updateShippingField('deliveryRemarks', e.target.value)
                          }
                          placeholder="Additional delivery or return note"
                          className="h-10 w-full rounded-xl border border-[#FECACA] bg-white px-3 text-xs font-medium text-[#172B25] focus:border-[#BA1A1A] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Update Date & Time + Customer Note Inputs */}
                  <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex items-center gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2">
                      <Calendar className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
                      <div className="min-w-0 flex-1">
                        <label className="block text-[10px] font-bold text-[#4A5C56]">
                          Update Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          value={updateDateTime}
                          onChange={(e) => setUpdateDateTime(e.target.value)}
                          className="mt-0.5 w-full bg-transparent text-xs font-extrabold text-[#172B25] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2">
                      <FileText className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
                      <div className="min-w-0 flex-1">
                        <label className="block text-[10px] font-bold text-[#4A5C56]">
                          Customer Note (Optional)
                        </label>
                        <input
                          type="text"
                          value={customerNote}
                          onChange={(e) => setCustomerNote(e.target.value)}
                          placeholder="Add note (e.g. Shipped via GiftKart Express...)"
                          className="mt-0.5 w-full bg-transparent text-xs font-semibold text-[#172B25] placeholder:text-[#71817A] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Automatic Notify Customer Banner */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0]/75 px-3.5 py-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#087A55] shadow-xs">
                        <Bell className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#172B25]">Notify Customer</p>
                        <p className="truncate text-[11px] font-medium text-[#4A5C56]">
                          &ldquo;{getAutoNotificationMessage(nextStatus)}&rdquo;
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#CBE4D8] bg-white px-3 py-1 text-[11px] font-extrabold text-[#075B43] shadow-xs">
                      <span>{willSkipDuplicateNotification ? 'Already Sent' : 'Auto Notify'}</span>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10A875]" />
                    </span>
                  </div>

                  {/* Dual Primary Action Buttons Row */}
                  <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => void handleSaveOrderStatus()}
                      className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#087A55] px-5 text-xs font-extrabold text-white shadow-[0_10px_20px_-10px_rgba(8,122,85,0.65)] transition-all hover:bg-[#075B43] active:scale-[0.99] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{savingStatus ? 'Saving Status...' : 'Save & Update Status'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!receiptAvailable || generatingPdf}
                      onClick={() => void handleDownloadReceivedCopy()}
                      className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#087A55]/60 bg-white px-5 text-xs font-extrabold text-[#087A55] shadow-xs transition-all hover:bg-[#E8F7F0] active:scale-[0.99] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#71817A]"
                    >
                      {receiptAvailable ? (
                        <FileDown className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      <span>
                        {!receiptAvailable
                          ? 'Receipt Locked Until Delivered'
                          : generatingPdf
                          ? 'Generating PDF...'
                          : 'Download Receipt'}
                      </span>
                      {receiptAvailable && (
                        <span className="rounded bg-[#E8F7F0] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#075B43]">
                          PDF
                        </span>
                      )}
                    </button>
                  </div>
                </section>
              </div>

              {/* Right Column (4 cols on Desktop): Cancellation Info + Payment Update + Receipt Card */}
              <div className="space-y-3 lg:col-span-4 lg:space-y-4">
                {/* Cancellation Info Card (Reference Screen 3 — prominently shown when Cancelled) */}
                {canonicalStatus === 'Cancelled' && (
                  <section className="hidden rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 shadow-[0_6px_18px_-14px_rgba(186,26,26,0.2)] lg:block">
                    <h3 className="text-[14px] font-extrabold text-[#991B1B]">
                      Cancellation Info
                    </h3>
                    <div className="mt-3 flex items-start gap-3 rounded-xl border border-[#FECACA] bg-white p-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#BA1A1A]">
                        <AlertTriangle className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 text-xs">
                        <p className="font-extrabold text-[#BA1A1A]">Order Cancelled</p>
                        <p className="mt-1 font-semibold text-[#172B25]">
                          Reason:{' '}
                          <span className="font-medium text-[#4A5C56]">
                            {selectedOrder.shippingDetails?.exceptionReason ||
                              cancelHistoryEntry?.note ||
                              'Cancelled by customer / admin'}
                          </span>
                        </p>
                        {cancelHistoryEntry?.timestamp && (
                          <p className="mt-0.5 text-[11px] font-medium text-[#71817A]">
                            Time: {formatDateTime(cancelHistoryEntry.timestamp)}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>
                )}

                {/* 4. PAYMENT UPDATE CARD (Strictly Decoupled from Delivery Status) */}
                <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(8,122,85,0.2)] lg:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                        <CreditCard className="h-4 w-4" />
                      </span>
                      <h3 className="text-[14.5px] font-extrabold text-[#172B25]">
                        Payment Update
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentEditorOpen((v) => !v)}
                      className="cursor-pointer rounded-full border border-[#E1EAE5] bg-[#F0F6F3] px-2.5 py-1 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                    >
                      {paymentEditorOpen ? 'Hide' : 'Edit'}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                        <Wallet className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#71817A]">Payment Method</p>
                        <p className="truncate text-xs font-extrabold text-[#172B25]">
                          {selectedOrder.paymentMethod || 'Cash on Delivery (COD)'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isAlreadyPaid
                            ? 'bg-[#E8F7F0] text-[#087A55]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {isAlreadyPaid ? (
                          <CheckCircle2 className="h-4.5 w-4.5" />
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-[#71817A]">Collection Status</p>
                        <p
                          className={`truncate text-xs font-extrabold tabular-nums ${
                            isAlreadyPaid ? 'text-[#087A55]' : 'text-[#B45309]'
                          }`}
                        >
                          {canonicalPayment} (
                          {formatInr(
                            isAlreadyPaid ? collectedDisplay : selectedOrder.grandTotalInr
                          )}
                          )
                        </p>
                      </div>
                    </div>

                    {!isAlreadyPaid ? (
                      <button
                        type="button"
                        disabled={savingPayment}
                        onClick={() => setConfirmPaidOpen(true)}
                        className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#10A875] px-4 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#087A55] active:scale-[0.98] disabled:opacity-60"
                      >
                        <Check className="h-4 w-4 stroke-[2.8]" />
                        <span>Mark as Paid</span>
                      </button>
                    ) : (
                      <div className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0] px-4 text-xs font-extrabold text-[#075B43]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Paid Confirmed</span>
                      </div>
                    )}
                  </div>

                  {isAlreadyPaid ? (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0]/75 px-3 py-2.5 text-xs">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#087A55]" />
                      <div className="min-w-0">
                        <p className="font-extrabold text-[#075B43]">Payment Successful</p>
                        <p className="text-[11px] font-medium text-[#4A5C56]">
                          Confirmed by{' '}
                          {selectedOrder.paymentDetails?.confirmedByAdminName || 'Admin'}
                          {selectedOrder.paymentDetails?.collectionDate
                            ? ` • ${formatDateTime(
                                selectedOrder.paymentDetails.collectionDate
                              )}`
                            : ''}
                          .
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2 text-[11px] text-[#4A5C56]">
                      Confirm COD payment only after collecting{' '}
                      <strong className="text-[#172B25]">
                        {formatInr(selectedOrder.grandTotalInr)}
                      </strong>
                      .
                    </p>
                  )}

                  {paymentEditorOpen && (
                    <div className="mt-3.5 space-y-2.5 border-t border-[#EDF3F0] pt-3.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                          Payment Status
                        </label>
                        <select
                          value={paymentStatusDraft}
                          onChange={(e) =>
                            setPaymentStatusDraft(e.target.value as CanonicalPaymentStatus)
                          }
                          className="h-9 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-bold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                        >
                          {CANONICAL_PAYMENT_STATUSES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              disabled={isAlreadyPaid && st === 'Paid'}
                            >
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                            Collected (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={collectedAmountDraft}
                            onChange={(e) => setCollectedAmountDraft(e.target.value)}
                            className="h-9 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-bold tabular-nums text-[#172B25] focus:border-[#087A55] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                            Date
                          </label>
                          <input
                            type="datetime-local"
                            value={collectionDateDraft}
                            onChange={(e) => setCollectionDateDraft(e.target.value)}
                            className="h-9 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2 text-[11px] font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={paymentNoteDraft}
                        onChange={(e) => setPaymentNoteDraft(e.target.value)}
                        placeholder="Payment note (e.g. Cash collected on doorstep)"
                        className="h-9 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={
                          savingPayment || (isAlreadyPaid && paymentStatusDraft === 'Paid')
                        }
                        onClick={() =>
                          paymentStatusDraft === 'Paid'
                            ? setConfirmPaidOpen(true)
                            : void executePaymentUpdate(paymentStatusDraft)
                        }
                        className="h-9 w-full cursor-pointer rounded-xl bg-[#087A55] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#075B43] disabled:opacity-50"
                      >
                        Save as {paymentStatusDraft}
                      </button>

                      {paymentHistory.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#71817A]">
                            Payment History
                          </p>
                          {paymentHistory.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-start justify-between gap-2 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-extrabold text-[#172B25]">
                                  {entry.status} · {formatInr(entry.amountInr)}
                                </span>
                                {entry.note && (
                                  <p className="text-[11px] text-[#4A5C56]">{entry.note}</p>
                                )}
                              </div>
                              <span className="shrink-0 text-[10px] font-semibold text-[#71817A]">
                                {formatDateTime(entry.timestamp)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* 2B. OFFICIAL ORDER RECEIPT RECORD (Strictly Delivered Only) */}
                {receiptAvailable ? (
                  (() => {
                    const savedReceipt = resolveOrderReceipt(selectedOrder);
                    return (
                      <section className="rounded-2xl border border-[#CBE4D8] bg-gradient-to-br from-[#E8F7F0] via-white to-[#F0F6F3] p-4 shadow-[0_8px_20px_-16px_rgba(8,122,85,0.22)]">
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#087A55] text-white shadow-sm">
                            <FileText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <h3 className="text-[13.5px] font-extrabold text-[#172B25]">
                                Official Receipt
                              </h3>
                              <span className="rounded-full bg-[#087A55] px-2 py-0.5 text-[9.5px] font-extrabold text-white">
                                Ready
                              </span>
                            </div>
                            <p className="mt-0.5 break-all font-mono text-[11px] font-extrabold text-[#087A55]">
                              {savedReceipt.receiptNumber}
                            </p>
                            <p className="mt-0.5 text-[10.5px] font-medium text-[#4A5C56]">
                              {formatDateTime(savedReceipt.issuedAt)} ·{' '}
                              <strong className="text-[#172B25]">
                                {formatInr(savedReceipt.paidAmountInr)}
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptPreviewOpen(true)}
                            className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#CBE4D8] bg-white text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintReceivedCopy}
                            className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#CBE4D8] bg-white text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Print</span>
                          </button>
                          <button
                            type="button"
                            disabled={generatingPdf}
                            onClick={() => void handleDownloadReceivedCopy()}
                            className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#087A55] text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-[#075B43] disabled:opacity-60"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            <span>{generatingPdf ? '...' : 'PDF'}</span>
                          </button>
                        </div>
                      </section>
                    );
                  })()
                ) : (
                  <section className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E1EAE5] bg-white px-4 py-3.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F0F6F3] text-[#71817A]">
                        <Lock className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[12.5px] font-extrabold text-[#172B25]">
                          Official Order Receipt Locked
                        </h3>
                        <p className="text-[11px] font-medium text-[#4A5C56]">
                          Unlocks automatically once marked <strong>Delivered</strong>.
                        </p>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            </div>

            {/* ROW 2 (Reference Screen 3 Middle Split): Delivery Address (Left) + Customer Review (Right) */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
              {/* 5. DELIVERY ADDRESS & CUSTOMER CARD */}
              <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(8,122,85,0.2)] lg:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF3F0] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <h3 className="text-[15px] font-extrabold text-[#172B25]">
                      Delivery Address
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEditAddress ? (
                      <button
                        type="button"
                        onClick={() => openEditAddressModal(selectedOrder)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#087A55] bg-[#E8F7F0]/70 px-3 text-[11.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#087A55] hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit Address</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F6F3] px-2.5 py-1 text-[10.5px] font-bold text-[#71817A]">
                        <Lock className="h-3 w-3" />
                        Address Locked
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenCustomerProfile}
                      className="h-8 cursor-pointer rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-[11px] font-bold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                    >
                      Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviousOrdersOpen(true)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-[11px] font-bold text-[#4A5C56] transition-colors hover:bg-[#E8F7F0] hover:text-[#087A55]"
                    >
                      <History className="h-3 w-3" />
                      <span>{customerPreviousOrders.length}</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3.5 space-y-2 text-[13px]">
                  <p className="text-[14.5px] font-extrabold text-[#172B25]">
                    {selectedOrder.customer.fullName}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#172B25]">
                      <Phone className="h-3.5 w-3.5 text-[#087A55]" />
                      {selectedOrder.customer.phone}
                    </span>
                    {cleanPhone && (
                      <a
                        href={`tel:${cleanPhone}`}
                        aria-label="Call Customer"
                        className="inline-flex h-6.5 items-center gap-1 rounded-full bg-[#E8F7F0] px-2.5 text-[10.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#087A55] hover:text-white"
                      >
                        <Phone className="h-3 w-3" />
                        <span>Call</span>
                      </a>
                    )}
                    {selectedOrder.customer.email && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#4A5C56]">
                        <Mail className="h-3.5 w-3.5 text-[#087A55]" />
                        <span className="truncate">{selectedOrder.customer.email}</span>
                      </span>
                    )}
                  </div>
                  <p className="pt-1 text-[12.5px] font-medium leading-relaxed text-[#4A5C56]">
                    {selectedOrder.customer.addressLine1}
                    {selectedOrder.customer.addressLine2
                      ? `, ${selectedOrder.customer.addressLine2}`
                      : ''}
                    <br />
                    {selectedOrder.customer.city}, {selectedOrder.customer.state} —{' '}
                    <span className="font-extrabold text-[#172B25]">
                      {selectedOrder.customer.pincode}
                    </span>
                  </p>
                  {selectedOrder.customer.deliveryZoneNameSnapshot && (
                    <p className="text-[11px] font-bold text-[#087A55]">
                      Zone: {selectedOrder.customer.deliveryZoneNameSnapshot}
                    </p>
                  )}
                </div>

                {/* Customer Delivery Address Change Request (Admin Approval Gate) */}
                {selectedOrder.shippingDetails?.addressChangeRequest &&
                  (() => {
                    const req = selectedOrder.shippingDetails.addressChangeRequest;
                    const reqAddr = req.requestedAddress;
                    if (req.status === 'PENDING') {
                      return (
                        <div className="mt-3.5 rounded-2xl border border-[#FCD34D] bg-[#FEF3C7]/70 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
                                <AlertTriangle className="h-4 w-4" />
                              </span>
                              <div>
                                <h4 className="text-xs font-extrabold text-[#78350F]">
                                  Pending Address Change Request
                                </h4>
                                <p className="text-[11px] font-medium text-[#92400E]">
                                  Requested {formatDateTime(req.requestedAt)}
                                </p>
                              </div>
                            </div>
                            <span className="rounded-full bg-[#FDE68A] px-2.5 py-0.5 text-[10px] font-extrabold text-[#78350F]">
                              Action Required
                            </span>
                          </div>

                          <div className="mt-2.5 rounded-xl border border-[#FDE68A] bg-white px-3 py-2.5 text-xs text-[#172B25]">
                            <p className="text-[10.5px] font-extrabold uppercase tracking-wide text-[#B45309]">
                              Requested New Delivery Address
                            </p>
                            <p className="mt-1 font-extrabold">
                              {reqAddr.fullName} · {reqAddr.phone}
                            </p>
                            <p className="mt-0.5 font-semibold text-[#4A5C56]">
                              {reqAddr.addressLine1}
                              {reqAddr.addressLine2 ? `, ${reqAddr.addressLine2}` : ''},{' '}
                              {reqAddr.city}, {reqAddr.state} —{' '}
                              <span className="font-extrabold text-[#172B25]">
                                {reqAddr.pincode}
                              </span>
                            </p>
                            {req.reason && (
                              <p className="mt-1 text-[11px] font-medium text-[#71817A]">
                                Customer Note: &ldquo;{req.reason}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              value={addressRejectNote}
                              onChange={(e) => setAddressRejectNote(e.target.value)}
                              placeholder="Optional decline reason"
                              className="h-9 flex-1 rounded-xl border border-[#FDE68A] bg-white px-3 text-xs font-medium text-[#172B25] placeholder:text-[#71817A] focus:border-[#087A55] focus:outline-none"
                            />
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={resolvingAddressChange}
                                onClick={() => void handleResolveAddressChange('REJECT')}
                                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#FECACA] bg-white px-3 text-[11.5px] font-extrabold text-[#BA1A1A] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                disabled={resolvingAddressChange}
                                onClick={() => void handleResolveAddressChange('APPROVE')}
                                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] px-3.5 text-[11.5px] font-extrabold text-white shadow-xs transition-colors hover:bg-[#075B43] disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                                <span>
                                  {resolvingAddressChange ? 'Updating...' : 'Approve'}
                                </span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (req.status === 'APPROVED') {
                      return (
                        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0]/80 px-3 py-2 text-[11.5px] font-semibold text-[#075B43]">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#087A55]" />
                          <span>
                            Address change approved by {req.resolvedBy || 'Admin'}
                            {req.resolvedAt ? ` on ${formatDateTime(req.resolvedAt)}` : ''}.
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] font-semibold text-[#991B1B]">
                        <XCircle className="h-4 w-4 shrink-0 text-[#BA1A1A]" />
                        <span>
                          Address change declined by {req.resolvedBy || 'Admin'}
                          {req.rejectionNote ? ` · ${req.rejectionNote}` : ''}.
                        </span>
                      </div>
                    );
                  })()}
              </section>

              {/* 6B. CUSTOMER REVIEW PREVIEW CARD (Paired Beside Delivery Address on Desktop) */}
              <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_8px_24px_-18px_rgba(8,122,85,0.2)] lg:p-5">
                <div className="flex items-center justify-between gap-2 border-b border-[#EDF3F0] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#10A875]">
                      <Star className="h-4 w-4 fill-[#10A875]" />
                    </span>
                    <h3 className="text-[15px] font-extrabold text-[#172B25]">
                      Customer Review{' '}
                      <span className="text-[13px] font-bold text-[#71817A]">
                        ({canonicalStatus === 'Delivered' ? 'Delivered' : selectedOrderReviews.length})
                      </span>
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/admin/reviews')}
                    className="cursor-pointer rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-1 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
                  >
                    Manage Reviews
                  </button>
                </div>

                {selectedOrderReviews.length === 0 ? (
                  <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBE0D6] bg-[#F8FBFA] px-4 py-6 text-center">
                    <Star className="h-6 w-6 text-[#9CA9A3]" />
                    <p className="mt-2 text-xs font-bold text-[#172B25]">
                      {canonicalStatus === 'Delivered'
                        ? 'No review submitted yet'
                        : 'Reviews unlock after delivery'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#71817A]">
                      {canonicalStatus === 'Delivered'
                        ? 'Customer ratings, comments and photos for this order will appear here live.'
                        : 'Once marked Delivered, the customer can submit ratings and photos.'}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3.5 space-y-3">
                    {selectedOrderReviews.map((rev) => {
                      const edited =
                        Boolean(rev.updatedAt && rev.createdAt) &&
                        Date.parse(rev.updatedAt || '') - Date.parse(rev.createdAt) > 1000;
                      const photos = Array.isArray(rev.photos) ? rev.photos : [];
                      return (
                        <div
                          key={rev.id}
                          className="rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`h-4 w-4 ${
                                      s <= Math.round(rev.rating)
                                        ? 'fill-[#10A875] text-[#10A875]'
                                        : 'fill-white text-[#CBE4D8]'
                                    }`}
                                  />
                                ))}
                              </span>
                              <span className="text-xs font-extrabold tabular-nums text-[#172B25]">
                                ({rev.rating.toFixed(1)})
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {edited && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-bold text-[#087A55]">
                                  <Pencil className="h-2.5 w-2.5" />
                                  Edited
                                </span>
                              )}
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  rev.isApproved
                                    ? 'bg-[#E8F7F0] text-[#075B43]'
                                    : 'bg-[#FEF3C7] text-[#B45309]'
                                }`}
                              >
                                {rev.isApproved ? 'Approved' : 'Hidden'}
                              </span>
                            </div>
                          </div>

                          <p className="mt-2 font-extrabold text-[#172B25]">
                            {rev.productName}
                          </p>
                          {rev.comment && (
                            <p className="mt-1 text-[12.5px] leading-relaxed text-[#4A5C56]">
                              &ldquo;{rev.comment}&rdquo;
                            </p>
                          )}

                          {photos.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {photos.map((photo, idx) => (
                                <button
                                  key={`${rev.id}-${idx}`}
                                  type="button"
                                  onClick={() =>
                                    setReviewLightbox({
                                      photos,
                                      index: idx,
                                      caption: `${rev.authorName} · ${rev.productName}`,
                                    })
                                  }
                                  className="h-14 w-14 cursor-pointer overflow-hidden rounded-xl border border-[#E1EAE5] bg-white transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#087A55]"
                                  aria-label={`View review photo ${idx + 1}`}
                                >
                                  <img
                                    src={photo}
                                    alt="Review attachment"
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}

                          <p className="mt-2 text-[10.5px] font-semibold text-[#71817A]">
                            {rev.authorName} · {formatDateTime(rev.createdAt)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* ROW 3 (Reference Screen 3 Bottom Split): Order Items (Left 7) + Order Summary (Right 5) */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
              {/* 6. ORDER ITEMS CARD */}
              <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_6px_20px_-16px_rgba(8,122,85,0.2)] lg:col-span-7 lg:p-5">
                <div className="flex items-center gap-2 border-b border-[#EDF3F0] pb-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                    <Package className="h-4 w-4" />
                  </span>
                  <h3 className="text-[15px] font-extrabold text-[#172B25]">
                    Order Items ({selectedOrder.items.length})
                  </h3>
                </div>

                <div className="mt-3 space-y-2.5">
                  {selectedOrder.items.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-white">
                          {item.imageSnapshot ? (
                            <img
                              src={item.imageSnapshot}
                              alt={item.productNameSnapshot}
                              className="h-full w-full max-h-full max-w-full object-contain object-center"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#087A55]">
                              <Gift className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                            {item.productNameSnapshot}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-[#4A5C56]">
                            Qty: {item.quantity}
                            {item.productSkuSnapshot ? ` · SKU: ${item.productSkuSnapshot}` : ''}
                          </p>
                          {Object.keys(item.selectedVariants || {}).length > 0 && (
                            <p className="mt-0.5 text-[11px] font-semibold text-[#087A55]">
                              {Object.entries(item.selectedVariants)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(' • ')}
                            </p>
                          )}
                          {item.personalizationDetails && (
                            <p className="mt-0.5 text-[11px] font-medium text-[#075B43]">
                              Note: {item.personalizationDetails}
                            </p>
                          )}
                        </div>
                      </div>

                      <p className="shrink-0 text-[15px] font-extrabold tabular-nums text-[#087A55]">
                        {formatInr(item.lineTotalInr)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* ORDER SUMMARY CARD */}
              <section className="flex flex-col justify-between rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_6px_20px_-16px_rgba(8,122,85,0.2)] lg:col-span-5 lg:p-5">
                <div>
                  <div className="flex items-center gap-2 border-b border-[#EDF3F0] pb-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                      <Coins className="h-4 w-4" />
                    </span>
                    <h3 className="text-[15px] font-extrabold text-[#172B25]">
                      Order Summary
                    </h3>
                  </div>

                  <div className="mt-3.5 space-y-2.5 text-[13px]">
                    <div className="flex justify-between text-[#4A5C56]">
                      <span>Subtotal</span>
                      <span className="font-bold tabular-nums text-[#172B25]">
                        {formatInr(selectedOrder.subtotalInr)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#4A5C56]">
                      <span>Shipping</span>
                      <span className="font-bold tabular-nums text-[#172B25]">
                        {selectedOrder.deliveryChargeInr > 0
                          ? formatInr(selectedOrder.deliveryChargeInr)
                          : '₹0'}
                      </span>
                    </div>
                    {selectedOrder.discountInr > 0 && (
                      <div className="flex justify-between text-[#087A55]">
                        <span>
                          Discount{' '}
                          {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}
                        </span>
                        <span className="font-extrabold tabular-nums">
                          -{formatInr(selectedOrder.discountInr)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-[#EDF3F0] pt-3 text-[16px] font-extrabold text-[#172B25]">
                      <span>{isAlreadyPaid ? 'Total Paid' : 'Total Payable'}</span>
                      <span className="tabular-nums text-[#087A55]">
                        {formatInr(selectedOrder.grandTotalInr)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-3 py-2 text-[11.5px] font-semibold text-[#4A5C56]">
                  <span>Payment Mode</span>
                  <span className="font-bold text-[#172B25]">
                    {selectedOrder.paymentMethod || 'Cash on Delivery (COD)'}
                  </span>
                </div>
              </section>
            </div>

            {/* 7. CUSTOMER NOTIFICATIONS & ORDER ACTIVITY TIMELINE */}
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 lg:gap-4">
              <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_8px_22px_-18px_rgba(8,122,85,0.18)] lg:p-5">
                <div className="flex items-center gap-2 border-b border-[#EDF3F0] pb-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                    <Bell className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-extrabold text-[#172B25]">
                    App Notifications ({orderNotifications.length})
                  </h3>
                </div>

                {orderNotifications.length === 0 ? (
                  <p className="mt-3 text-xs text-[#71817A]">
                    Automatic in-app customer notifications will appear here once sent.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {orderNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        className="rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-extrabold text-[#172B25]">{notif.title}</span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F7F0] px-2 py-0.5 text-[10px] font-extrabold text-[#075B43]">
                            <ShieldCheck className="h-3 w-3" />
                            Delivered
                          </span>
                        </div>
                        <p className="mt-1 text-[11.5px] text-[#4A5C56]">{notif.message}</p>
                        <p className="mt-1 text-[10px] font-semibold text-[#71817A]">
                          {formatDateTime(notif.sentAt)} · {notif.adminName || notif.triggeredBy}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-[#E1EAE5] bg-white p-4 shadow-[0_8px_22px_-18px_rgba(8,122,85,0.18)] lg:p-5">
                <div className="flex items-center gap-2 border-b border-[#EDF3F0] pb-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E8F7F0] text-[#087A55]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-extrabold text-[#172B25]">
                    Activity Timeline ({activityTimeline.length})
                  </h3>
                </div>

                <ol className="relative mt-3.5 space-y-3 border-l-2 border-[#CBE4D8] pl-4">
                  {activityTimeline.map((entry, idx) => {
                    const isNotification = entry.type === 'NOTIFICATION_SENT';
                    const isPayment = entry.type === 'PAYMENT_UPDATE';
                    return (
                      <li key={entry.id || `${entry.timestamp}-${idx}`} className="relative">
                        <span
                          className={`absolute -left-[22px] top-1 h-3 w-3 rounded-full border-2 border-white shadow-xs ${
                            isPayment
                              ? 'bg-[#10A875]'
                              : isNotification
                              ? 'bg-[#E8F7F0] ring-2 ring-[#087A55]'
                              : 'bg-[#087A55]'
                          }`}
                        />
                        <div className="rounded-xl border border-[#E1EAE5] bg-[#F8FBFA] p-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-extrabold text-[#172B25]">
                              {isPayment
                                ? 'Payment Updated'
                                : isNotification
                                ? 'Notification Sent'
                                : getStatusDisplayLabel(entry.status)}
                            </span>
                            <span className="text-[10px] font-semibold text-[#71817A]">
                              {formatDateTime(entry.timestamp)}
                            </span>
                          </div>
                          {entry.metadataSummary && (
                            <p className="mt-0.5 text-[11px] font-bold text-[#087A55]">
                              {entry.metadataSummary}
                            </p>
                          )}
                          {entry.note && (
                            <p className="mt-0.5 text-[11px] text-[#4A5C56]">{entry.note}</p>
                          )}
                          <p className="mt-1 text-[10px] font-semibold text-[#71817A]">
                            By {entry.adminName || entry.updatedBy}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </div>
          </div>
        </div>

        {/* Edit Delivery Address Modal (Live Sync to Customer Order Details & Receipt) */}
        <AdminSheetModal
          open={editAddressOpen}
          title="Edit Delivery Address"
          subtitle={`Order #${selectedOrder.orderNumber} · Syncs live to Customer Order Details`}
          onClose={() => !savingAddress && setEditAddressOpen(false)}
          footer={
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={savingAddress}
                onClick={() => setEditAddressOpen(false)}
                className="h-11 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingAddress}
                onClick={() => void handleSaveDeliveryAddress()}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white hover:bg-[#075B43] disabled:opacity-60"
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>{savingAddress ? 'Updating...' : 'Update Address'}</span>
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  Recipient Full Name *
                </label>
                <input
                  type="text"
                  value={addressDraft.fullName}
                  onChange={(e) =>
                    setAddressDraft((p) => ({ ...p, fullName: e.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  Mobile Number (10 digits) *
                </label>
                <input
                  type="tel"
                  value={addressDraft.phone}
                  onChange={(e) =>
                    setAddressDraft((p) => ({ ...p, phone: e.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                House / Street Address *
              </label>
              <input
                type="text"
                value={addressDraft.addressLine1}
                onChange={(e) =>
                  setAddressDraft((p) => ({ ...p, addressLine1: e.target.value }))
                }
                placeholder="House No., Street, Village / Locality"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                Landmark / Area (Optional)
              </label>
              <input
                type="text"
                value={addressDraft.addressLine2}
                onChange={(e) =>
                  setAddressDraft((p) => ({ ...p, addressLine2: e.target.value }))
                }
                placeholder="Near temple, market, school, etc."
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  City *
                </label>
                <input
                  type="text"
                  value={addressDraft.city}
                  onChange={(e) => setAddressDraft((p) => ({ ...p, city: e.target.value }))}
                  className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  State *
                </label>
                <input
                  type="text"
                  value={addressDraft.state}
                  onChange={(e) =>
                    setAddressDraft((p) => ({ ...p, state: e.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  Pincode (6 digits) *
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={addressDraft.pincode}
                  onChange={(e) =>
                    setAddressDraft((p) => ({
                      ...p,
                      pincode: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 font-mono text-xs font-bold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                Admin Note (Optional)
              </label>
              <input
                type="text"
                value={addressDraft.note}
                onChange={(e) => setAddressDraft((p) => ({ ...p, note: e.target.value }))}
                placeholder="e.g. Updated per customer phone call"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </AdminSheetModal>

        {/* Confirm Mark as Paid Dialog */}
        <AdminConfirmDialog
          open={confirmPaidOpen}
          title="Confirm COD Payment as Paid?"
          message={`Mark Order #${selectedOrder.orderNumber} as Paid with collected amount ${formatInr(
            Math.max(0, Number(collectedAmountDraft) || selectedOrder.grandTotalInr)
          )}? This will lock duplicate Paid confirmations and automatically notify the customer.`}
          confirmLabel={savingPayment ? 'Confirming...' : 'Confirm Paid'}
          onConfirm={() => void executePaymentUpdate('Paid')}
          onCancel={() => setConfirmPaidOpen(false)}
        />

        {/* View Previous Orders Sheet Modal */}
        <AdminSheetModal
          open={previousOrdersOpen}
          title="Customer Order History"
          subtitle={`${selectedOrder.customer.fullName} • ${customerPreviousOrders.length} orders`}
          onClose={() => setPreviousOrdersOpen(false)}
          footer={
            <button
              type="button"
              onClick={() => setPreviousOrdersOpen(false)}
              className="h-11 w-full cursor-pointer rounded-xl bg-[#087A55] text-xs font-extrabold text-white hover:bg-[#075B43]"
            >
              Close
            </button>
          }
        >
          <div className="space-y-2.5">
            {customerPreviousOrders.map((past) => {
              const isCurrent = past.id === selectedOrder.id;
              const pastStatus = normalizeOrderStatus(past.fulfillmentStatus);
              const pastPayment = normalizePaymentStatus(past);
              return (
                <button
                  key={past.id}
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(past.id);
                    setPreviousOrdersOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-all ${
                    isCurrent
                      ? 'border-[#087A55] bg-[#E8F7F0]/70'
                      : 'border-[#E1EAE5] bg-white hover:border-[#087A55]/45'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-[#172B25]">
                        #{past.orderNumber}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-[#087A55] px-2 py-0.5 text-[9.5px] font-bold text-white">
                          Viewing
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#4A5C56]">
                      {formatDateTime(past.createdAt)} • {past.items.length} item(s)
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getOrderBadgeClasses(
                          pastStatus
                        )}`}
                      >
                        {getStatusDisplayLabel(pastStatus)}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getPaymentBadgeClasses(
                          pastPayment
                        )}`}
                      >
                        {pastPayment}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-[#087A55]">
                    {formatInr(past.grandTotalInr)}
                  </span>
                </button>
              );
            })}
          </div>
        </AdminSheetModal>

        {/* Official Order Receipt Preview & Download Modal */}
        <OrderReceiptModal
          order={receiptPreviewOpen && receiptAvailable ? selectedOrder : null}
          storeSettings={storeSettings}
          showPrintButton
          onClose={() => setReceiptPreviewOpen(false)}
          onDownloadComplete={() => {
            const rcp = resolveOrderReceipt(selectedOrder);
            showNotice(`Official Receipt PDF (${rcp.receiptNumber}) downloaded.`);
          }}
        />

        {/* Order Delete Confirmation Popup */}
        <AdminConfirmDialog
          open={Boolean(deleteOrderTarget)}
          title="Move Order to Recently Deleted?"
          message="This order will be moved to Recently Deleted. All order items and linked details will be preserved so you can restore it anytime."
          confirmLabel="Delete Order"
          danger
          loading={deletingOrder}
          onConfirm={() => void confirmDeleteOrder()}
          onCancel={() => {
            if (!deletingOrder) setDeleteOrderTarget(null);
          }}
        >
          {deleteOrderTarget && (
            <div className="space-y-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#4A5C56]">Order ID</span>
                <span className="font-extrabold text-[#172B25]">
                  #{deleteOrderTarget.orderNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#4A5C56]">Customer Name</span>
                <span className="font-bold text-[#172B25]">
                  {deleteOrderTarget.customer.fullName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#4A5C56]">Order Amount</span>
                <span className="font-extrabold tabular-nums text-[#087A55]">
                  {formatInr(deleteOrderTarget.grandTotalInr)}
                </span>
              </div>
            </div>
          )}
        </AdminConfirmDialog>

        {/* Full-Screen Review Photo Lightbox inside Order Details */}
        {reviewLightbox && (
          <div
            className="fixed inset-0 z-[220] flex flex-col items-center justify-center bg-[#0D1E18]/90 p-4 backdrop-blur-xs"
            onClick={() => setReviewLightbox(null)}
          >
            <div
              className="relative flex w-full max-w-2xl flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex w-full items-center justify-between text-white">
                <p className="truncate text-xs font-bold text-white/90">
                  {reviewLightbox.caption} ({reviewLightbox.index + 1}/
                  {reviewLightbox.photos.length})
                </p>
                <button
                  type="button"
                  onClick={() => setReviewLightbox(null)}
                  aria-label="Close photo viewer"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <img
                src={reviewLightbox.photos[reviewLightbox.index]}
                alt={reviewLightbox.caption}
                className="max-h-[75vh] w-auto max-w-full rounded-2xl border border-white/20 object-contain shadow-2xl"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // ORDERS LIST VIEW (SCREEN 03 — STITCH GREEN & WHITE)
  // =========================================================================
  return (
    <div className="space-y-2.5 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* Search + Date Range Row */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#087A55]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Order ID, Customer, Phone, or Product..."
            className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white pl-9 pr-3 text-xs font-semibold text-[#172B25] placeholder:text-[#71817A] shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)] focus:border-[#087A55] focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter orders by date"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
          className="h-10 shrink-0 rounded-xl border border-[#E1EAE5] bg-white px-3 text-xs font-bold text-[#172B25] focus:border-[#087A55] focus:outline-none sm:w-36"
        >
          {DATE_RANGE_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Status Filter Tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {FILTER_TABS.map((tab) => {
          const active = activeTab === tab.key;
          const count = tabCounts[tab.key] ?? 0;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                active
                  ? 'bg-[#087A55] text-white shadow-xs'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/45'
              }`}
            >
              {tab.label} {count > 0 ? `(${count})` : ''}
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <AdminEmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title={
            activeTab === 'All' && !searchQuery && dateRange === 'ALL'
              ? 'No orders yet.'
              : 'No matching orders found.'
          }
          description="Real customer orders placed on GiftKart will sync here immediately for processing, shipping, and COD management."
        />
      ) : (
        <>
          {/* Desktop Table Layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(8,122,85,0.2)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F5F8F7] text-[11px] font-extrabold text-[#4A5C56]">
                    <th className="px-4 py-3">Order &amp; Product</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Status &amp; Payment</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0]">
                  {filteredOrders.slice(0, visibleCount).map((order) => {
                    const canonicalStatus = normalizeOrderStatus(order.fulfillmentStatus);
                    const canonicalPayment = normalizePaymentStatus(order);
                    const firstItem = order.items[0];
                    return (
                      <tr key={order.id} className="hover:bg-[#F5F8F7]/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                              {firstItem?.imageSnapshot ? (
                                <img
                                  src={firstItem.imageSnapshot}
                                  alt={firstItem.productNameSnapshot}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[#087A55]">
                                  <Gift className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-extrabold text-[#172B25]">
                                #{order.orderNumber}
                              </p>
                              <p className="max-w-[220px] truncate text-[11px] font-semibold text-[#4A5C56]">
                                {firstItem?.productNameSnapshot || 'Gift Order'}
                                {order.items.length > 1
                                  ? ` +${order.items.length - 1} more`
                                  : ''}
                              </p>
                              <p className="text-[10.5px] text-[#71817A]">
                                {formatDateTime(order.createdAt)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#172B25]">
                            {order.customer.fullName}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#4A5C56]">
                            {order.customer.phone} · {order.customer.city}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getOrderBadgeClasses(
                                canonicalStatus
                              )}`}
                            >
                              {getStatusDisplayLabel(canonicalStatus)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getPaymentBadgeClasses(
                                canonicalPayment
                              )}`}
                            >
                              {canonicalPayment}
                            </span>
                            {order.shippingDetails?.addressChangeRequest?.status ===
                              'PENDING' && (
                              <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#78350F]">
                                Address Change Req
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#087A55]">
                          {formatInr(order.grandTotalInr)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(order.id)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] whitespace-nowrap transition-colors hover:bg-[#087A55] hover:text-white"
                            >
                              <span>Manage</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete order ${order.orderNumber}`}
                              title="Delete order"
                              onClick={() => setDeleteOrderTarget(order)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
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
            {filteredOrders.slice(0, visibleCount).map((order) => {
              const canonicalStatus = normalizeOrderStatus(order.fulfillmentStatus);
              const canonicalPayment = normalizePaymentStatus(order);
              const firstItem = order.items[0];
              return (
                <div
                  key={order.id}
                  className="flex w-full items-center gap-2 rounded-2xl border border-[#E1EAE5] bg-white px-3 py-2.5 shadow-[0_4px_14px_-12px_rgba(8,122,85,0.2)]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedOrderId(order.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left transition-transform active:scale-[0.99]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                        {firstItem?.imageSnapshot ? (
                          <img
                            src={firstItem.imageSnapshot}
                            alt={firstItem.productNameSnapshot}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#087A55]">
                            <Gift className="h-4.5 w-4.5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[12.5px] font-extrabold text-[#172B25]">
                            #{order.orderNumber}
                          </span>
                          <span
                            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold ${getOrderBadgeClasses(
                              canonicalStatus
                            )}`}
                          >
                            {getStatusDisplayLabel(canonicalStatus)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] font-bold text-[#172B25]">
                          {order.customer.fullName}
                        </p>
                        <p className="truncate text-[10.5px] font-medium text-[#4A5C56]">
                          {firstItem?.productNameSnapshot || 'Gift Order'}
                          {order.items.length > 1 ? ` +${order.items.length - 1}` : ''}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${getPaymentBadgeClasses(
                              canonicalPayment
                            )}`}
                          >
                            {canonicalPayment}
                          </span>
                          <span className="truncate text-[9.5px] font-medium text-[#71817A]">
                            {formatDateTime(order.createdAt)}
                          </span>
                          {order.shippingDetails?.addressChangeRequest?.status ===
                            'PENDING' && (
                            <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-extrabold text-[#78350F]">
                              Addr Req
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-[13px] font-extrabold tabular-nums text-[#087A55]">
                        {formatInr(order.grandTotalInr)}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#087A55]">
                        Open
                        <ChevronRight className="h-3 w-3" />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Delete order ${order.orderNumber}`}
                    onClick={() => setDeleteOrderTarget(order)}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {filteredOrders.length > visibleCount && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 20)}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-[#E1EAE5] bg-white px-5 text-xs font-extrabold text-[#087A55] shadow-xs transition-colors hover:bg-[#E8F7F0]"
              >
                Load More Orders ({filteredOrders.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Order Delete Confirmation Popup (List View) */}
      <AdminConfirmDialog
        open={Boolean(deleteOrderTarget)}
        title="Move Order to Recently Deleted?"
        message="This order will be moved to Recently Deleted. All order items and linked details will be preserved so you can restore it anytime."
        confirmLabel="Delete Order"
        danger
        loading={deletingOrder}
        onConfirm={() => void confirmDeleteOrder()}
        onCancel={() => {
          if (!deletingOrder) setDeleteOrderTarget(null);
        }}
      >
        {deleteOrderTarget && (
          <div className="space-y-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A5C56]">Order ID</span>
              <span className="font-extrabold text-[#172B25]">
                #{deleteOrderTarget.orderNumber}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A5C56]">Customer Name</span>
              <span className="font-bold text-[#172B25]">
                {deleteOrderTarget.customer.fullName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A5C56]">Order Amount</span>
              <span className="font-extrabold tabular-nums text-[#087A55]">
                {formatInr(deleteOrderTarget.grandTotalInr)}
              </span>
            </div>
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
