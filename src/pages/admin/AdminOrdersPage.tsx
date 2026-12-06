import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileDown,
  Gift,
  Info,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Star,
  Trash2,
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
  | 'All Orders'
  | 'New Orders'
  | 'Processing'
  | 'Shipped'
  | 'Delivery'
  | 'Cancelled';

type DateRangeFilter = 'ALL' | 'TODAY' | '7D' | '30D';

const FILTER_TABS: { key: OrderFilterTab; label: string }[] = [
  { key: 'All Orders', label: 'All Orders' },
  { key: 'New Orders', label: 'New Orders' },
  { key: 'Processing', label: 'Processing' },
  { key: 'Shipped', label: 'Shipped' },
  { key: 'Delivery', label: 'Delivery' },
  { key: 'Cancelled', label: 'Cancelled' },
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

const MANUAL_STATUS_OPTIONS: CanonicalOrderStatus[] = [
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

function getAllowedStatusTransitions(
  currentStatus: CanonicalOrderStatus
): Set<CanonicalOrderStatus> {
  switch (currentStatus) {
    case 'Delivered':
    case 'Cancelled':
    case 'Returned':
    case 'Delivery Failed':
      return new Set();
    case 'New Order':
      return new Set(['Processing', 'Shipped', 'Delivered', 'Cancelled']);
    case 'Processing':
    case 'Packed':
      return new Set(['Shipped', 'Delivered', 'Cancelled']);
    case 'Shipped':
    case 'In Transit':
    case 'Out for Delivery':
      return new Set(['Delivered', 'Cancelled']);
    default:
      return new Set();
  }
}

function getStatusRestrictionNote(currentStatus: CanonicalOrderStatus): string | null {
  if (currentStatus === 'Delivered') {
    return 'This order is Delivered. Delivered orders are finalized and cannot be moved to another status.';
  }
  if (currentStatus === 'Cancelled') {
    return 'This order is Cancelled. Cancelled orders cannot be re-activated or changed.';
  }
  if (currentStatus === 'Returned' || currentStatus === 'Delivery Failed') {
    return `This order is marked ${currentStatus} and status changes are restricted.`;
  }
  return null;
}

function getAdminOrderPillClasses(status: CanonicalOrderStatus): string {
  switch (status) {
    case 'Delivered':
      return 'border-[#B6E2CE] bg-[#D9F3E7] text-[#075B43]';
    case 'Processing':
    case 'Packed':
    case 'Shipped':
    case 'In Transit':
    case 'Out for Delivery':
      return 'border-[#CBE4D8] bg-[#E8F7F0] text-[#087A55]';
    case 'New Order':
      return 'border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]';
    case 'Cancelled':
    case 'Delivery Failed':
    case 'Returned':
      return 'border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A]';
    default:
      return 'border-[#E1EAE5] bg-[#F5F8F7] text-[#4A5C56]';
  }
}

function getAdminPaymentPillClasses(status: CanonicalPaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'border-[#B6E2CE] bg-[#E8F7F0] text-[#075B43]';
    case 'Payment Collected':
      return 'border-[#CBE4D8] bg-[#F0F6F3] text-[#087A55]';
    case 'Refunded':
      return 'border-[#E1EAE5] bg-[#F5F8F7] text-[#4A5C56]';
    case 'Unpaid':
    default:
      return 'border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A]';
  }
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeAt(iso?: string): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  const datePart = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} at ${timePart}`;
}

function formatTimelineDateParts(iso?: string): { date: string; time: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    time: d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

function resolveOrderTypeLabel(paymentMethod?: string): string {
  const raw = (paymentMethod || '').trim();
  if (!raw) return 'COD';
  const lower = raw.toLowerCase();
  if (lower.includes('cod') || lower.includes('cash')) return 'COD';
  if (lower.includes('upi') || lower.includes('online') || lower.includes('card')) {
    return 'Online';
  }
  return raw;
}

function resolvePaymentMethodShort(paymentMethod?: string): string {
  const raw = (paymentMethod || '').trim();
  if (!raw) return 'COD';
  const lower = raw.toLowerCase();
  if (lower.includes('upi')) return 'UPI';
  if (lower.includes('cod') || lower.includes('cash')) return 'COD';
  return raw;
}

interface TimelineStageView {
  key: 'placed' | 'processing' | 'shipped' | 'delivered';
  label: string;
  completed: boolean;
  isCurrent: boolean;
  timestamp?: string;
}

function buildFourStepTimeline(order: DemoOrder): TimelineStageView[] {
  const canonical = normalizeOrderStatus(order.fulfillmentStatus);
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

  const findTimestamp = (statuses: CanonicalOrderStatus[]): string | undefined => {
    const matches = history.filter(
      (h) =>
        h.type !== 'NOTIFICATION_SENT' &&
        h.type !== 'PAYMENT_UPDATE' &&
        statuses.includes(normalizeOrderStatus(h.status))
    );
    return matches.length > 0 ? matches[matches.length - 1].timestamp : undefined;
  };

  const placedTs = findTimestamp(['New Order']) || order.createdAt;
  const processingTs = findTimestamp(['Processing', 'Packed']);
  const shippedTs = findTimestamp(['Shipped', 'In Transit', 'Out for Delivery']);
  const deliveredTs =
    findTimestamp(['Delivered']) || order.shippingDetails?.deliveredAt;

  const isException =
    canonical === 'Cancelled' ||
    canonical === 'Delivery Failed' ||
    canonical === 'Returned';

  let reachedLevel = 0;
  if (canonical === 'Delivered') reachedLevel = 3;
  else if (
    canonical === 'Shipped' ||
    canonical === 'In Transit' ||
    canonical === 'Out for Delivery'
  ) {
    reachedLevel = 2;
  } else if (canonical === 'Processing' || canonical === 'Packed') {
    reachedLevel = 1;
  } else if (isException) {
    if (deliveredTs) reachedLevel = 3;
    else if (shippedTs) reachedLevel = 2;
    else if (processingTs) reachedLevel = 1;
    else reachedLevel = 0;
  }

  return [
    {
      key: 'placed',
      label: 'Order Placed',
      completed: true,
      isCurrent: !isException && reachedLevel === 0,
      timestamp: placedTs,
    },
    {
      key: 'processing',
      label: 'Processing',
      completed: reachedLevel >= 1,
      isCurrent: !isException && reachedLevel === 1,
      timestamp: processingTs,
    },
    {
      key: 'shipped',
      label: 'Shipped',
      completed: reachedLevel >= 2,
      isCurrent: !isException && reachedLevel === 2,
      timestamp: shippedTs,
    },
    {
      key: 'delivered',
      label: 'Delivered',
      completed: reachedLevel >= 3,
      isCurrent: !isException && reachedLevel === 3,
      timestamp: deliveredTs,
    },
  ];
}

function toDateInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function matchesFilter(order: DemoOrder, tab: OrderFilterTab): boolean {
  if (tab === 'All Orders') return true;
  const canonical = normalizeOrderStatus(order.fulfillmentStatus);
  switch (tab) {
    case 'New Orders':
      return canonical === 'New Order';
    case 'Processing':
      return canonical === 'Processing' || canonical === 'Packed';
    case 'Shipped':
      return (
        canonical === 'Shipped' ||
        canonical === 'In Transit' ||
        canonical === 'Out for Delivery'
      );
    case 'Delivery':
      return canonical === 'Delivered';
    case 'Cancelled':
      return canonical === 'Cancelled';
    default:
      return true;
  }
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
  if (normalized === 'all' || normalized === 'all orders') return 'All Orders';
  if (
    normalized === 'new' ||
    normalized === 'new order' ||
    normalized === 'new orders' ||
    normalized === 'order placed'
  ) {
    return 'New Orders';
  }
  if (normalized === 'processing' || normalized === 'packed') return 'Processing';
  if (
    normalized === 'shipped' ||
    normalized === 'shipped / dispatched' ||
    normalized === 'in transit' ||
    normalized === 'out for delivery'
  ) {
    return 'Shipped';
  }
  if (normalized === 'delivered' || normalized === 'delivery') return 'Delivery';
  if (normalized === 'cancelled' || normalized === 'exceptions') {
    return 'Cancelled';
  }
  return null;
}

export function AdminOrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: orders } = useOrders();
  const { data: storeSettings } = useStoreSettings();
  const { data: allReviews } = useProductReviews();

  const [activeTab, setActiveTab] = useState<OrderFilterTab>('All Orders');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(20);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  // Responsive layout matcher so only one DOM tree is mounted at a time (zero duplicate inputs)
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync URL query params (?status=... & ?orderId=...)
  useEffect(() => {
    const statusParam = searchParams.get('status');
    const orderIdParam = searchParams.get('orderId');
    const mappedTab = resolveTabFromQuery(statusParam);
    if (mappedTab) {
      setActiveTab(mappedTab);
    }
    setSelectedOrderId(orderIdParam || null);
  }, [searchParams]);

  useEffect(() => {
    setVisibleCount(20);
  }, [activeTab, dateRange, searchQuery]);

  // Manual Order Status Update Form State (never auto-saves on selection)
  const [nextStatus, setNextStatus] = useState<CanonicalOrderStatus>('New Order');
  const [customerNote, setCustomerNote] = useState<string>('');
  const [shippingForm, setShippingForm] = useState<OrderShippingDetails>({});
  const [confirmStatusOpen, setConfirmStatusOpen] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const statusSubmitLockRef = useRef(false);

  // Edit Delivery Address Modal + Confirmation State
  const [editAddressOpen, setEditAddressOpen] = useState(false);
  const [confirmAddressOpen, setConfirmAddressOpen] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const addressSubmitLockRef = useRef(false);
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

  // Quick Actions / PDF / Receipt Preview / Delete Order / Lightbox
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [receiptPreviewOpen, setReceiptPreviewOpen] = useState(false);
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

  function resetDraftFromOrder(order: DemoOrder) {
    const canonical = normalizeOrderStatus(order.fulfillmentStatus);
    const existingShipping = order.shippingDetails || {};
    setNextStatus(canonical);
    setCustomerNote('');
    setShippingForm({
      courierName: existingShipping.courierName || '',
      trackingId: existingShipping.trackingId || '',
      shippedDate: existingShipping.shippedDate || toDateInputValue(),
      deliveryConfirmation: existingShipping.deliveryConfirmation || '',
      exceptionReason: existingShipping.exceptionReason || '',
      deliveryRemarks: existingShipping.deliveryRemarks || '',
    });
    setConfirmStatusOpen(false);
  }

  // Synchronize forms whenever selected order changes
  useEffect(() => {
    if (!selectedOrder) return;
    resetDraftFromOrder(selectedOrder);
    setAddressRejectNote('');
    setConfirmAddressOpen(false);
  }, [selectedOrder?.id, selectedOrder?.updatedAt]);

  const tabCounts = useMemo(() => {
    const counts: Record<OrderFilterTab, number> = {
      'All Orders': orders.length,
      'New Orders': 0,
      Processing: 0,
      Shipped: 0,
      Delivery: 0,
      Cancelled: 0,
    };
    for (const order of orders) {
      const canonical = normalizeOrderStatus(order.fulfillmentStatus);
      if (canonical === 'New Order') {
        counts['New Orders'] += 1;
      } else if (canonical === 'Processing' || canonical === 'Packed') {
        counts.Processing += 1;
      } else if (
        canonical === 'Shipped' ||
        canonical === 'In Transit' ||
        canonical === 'Out for Delivery'
      ) {
        counts.Shipped += 1;
      } else if (canonical === 'Delivered') {
        counts.Delivery += 1;
      } else if (canonical === 'Cancelled') {
        counts.Cancelled += 1;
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

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3800);
  }

  function openOrderDetail(orderId: string) {
    setSelectedOrderId(orderId);
    const next = new URLSearchParams(searchParams);
    next.set('orderId', orderId);
    setSearchParams(next);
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
    setConfirmAddressOpen(false);
    setEditAddressOpen(true);
  }

  function requestAddressSaveConfirmation() {
    if (!selectedOrder) return;
    const fullName = addressDraft.fullName.trim();
    const phoneDigits = addressDraft.phone.replace(/\D/g, '');
    const line1 = addressDraft.addressLine1.trim();
    const city = addressDraft.city.trim();
    const state = addressDraft.state.trim();
    const pincode = addressDraft.pincode.replace(/\D/g, '');

    if (!fullName || !line1 || !city || !state) {
      showNotice('Please fill in Full Name, House/Street, City, and State.', 'error');
      return;
    }
    if (phoneDigits.length < 10) {
      showNotice('Please enter a valid 10-digit mobile number.', 'error');
      return;
    }
    if (!/^\d{6}$/.test(pincode)) {
      showNotice('Please enter a valid 6-digit PIN code.', 'error');
      return;
    }
    setConfirmAddressOpen(true);
  }

  async function executeSaveDeliveryAddress() {
    if (!selectedOrder || addressSubmitLockRef.current || savingAddress) return;
    addressSubmitLockRef.current = true;
    setSavingAddress(true);
    try {
      await services.orders.adminUpdateOrderDeliveryAddress(selectedOrder.id, {
        fullName: addressDraft.fullName.trim(),
        phone: addressDraft.phone.trim(),
        addressLine1: addressDraft.addressLine1.trim(),
        addressLine2: addressDraft.addressLine2.trim() || undefined,
        city: addressDraft.city.trim(),
        state: addressDraft.state.trim(),
        pincode: addressDraft.pincode.replace(/\D/g, '').slice(0, 6),
        note: addressDraft.note.trim() || undefined,
      });
      setConfirmAddressOpen(false);
      setEditAddressOpen(false);
      showNotice(
        `Delivery address updated for #${selectedOrder.orderNumber}. Synced live with customer view & receipt.`
      );
    } catch (err) {
      setConfirmAddressOpen(false);
      showNotice(
        err instanceof Error ? err.message : 'Unable to update delivery address.',
        'error'
      );
    } finally {
      setSavingAddress(false);
      addressSubmitLockRef.current = false;
    }
  }

  function updateShippingField<K extends keyof OrderShippingDetails>(key: K, value: string) {
    setShippingForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleRequestStatusSave() {
    if (!selectedOrder || savingStatus || statusSubmitLockRef.current) return;
    const currentCanonical = normalizeOrderStatus(selectedOrder.fulfillmentStatus);
    const allowed = getAllowedStatusTransitions(currentCanonical);

    if (nextStatus === currentCanonical) {
      showNotice('Select a new order status before saving.', 'error');
      return;
    }
    if (!allowed.has(nextStatus)) {
      showNotice(
        `Status cannot be changed from ${getStatusDisplayLabel(
          currentCanonical
        )} to ${getStatusDisplayLabel(nextStatus)}.`,
        'error'
      );
      return;
    }
    setConfirmStatusOpen(true);
  }

  async function executeSaveOrderStatus() {
    if (!selectedOrder || statusSubmitLockRef.current || savingStatus) return;

    const currentCanonical = normalizeOrderStatus(selectedOrder.fulfillmentStatus);
    const allowed = getAllowedStatusTransitions(currentCanonical);
    if (nextStatus === currentCanonical || !allowed.has(nextStatus)) {
      setConfirmStatusOpen(false);
      showNotice('This status transition is not permitted for the current order.', 'error');
      return;
    }

    statusSubmitLockRef.current = true;
    setSavingStatus(true);
    try {
      const payloadShipping: Partial<OrderShippingDetails> = {};
      if (nextStatus === 'Shipped') {
        if (shippingForm.courierName?.trim()) {
          payloadShipping.courierName = shippingForm.courierName.trim();
        }
        if (shippingForm.trackingId?.trim()) {
          payloadShipping.trackingId = shippingForm.trackingId.trim();
        }
        if (shippingForm.shippedDate?.trim()) {
          payloadShipping.shippedDate = shippingForm.shippedDate.trim();
        }
      } else if (nextStatus === 'Delivered') {
        if (shippingForm.deliveryConfirmation?.trim()) {
          payloadShipping.deliveryConfirmation = shippingForm.deliveryConfirmation.trim();
        }
      } else if (nextStatus === 'Cancelled') {
        if (shippingForm.exceptionReason?.trim()) {
          payloadShipping.exceptionReason = shippingForm.exceptionReason.trim();
        }
      }

      const result = await services.orders.updateOrderStatusDetailed(selectedOrder.id, {
        status: nextStatus,
        customerNote: customerNote.trim() || undefined,
        shippingDetails: payloadShipping,
      });

      setConfirmStatusOpen(false);
      const label = getStatusDisplayLabel(nextStatus);
      if (result.notificationSent) {
        showNotice(
          `Order #${selectedOrder.orderNumber} updated to ${label}. Customer notified automatically.`
        );
      } else {
        showNotice(`Order #${selectedOrder.orderNumber} updated to ${label}.`);
      }
      setCustomerNote('');
    } catch (err) {
      setConfirmStatusOpen(false);
      showNotice(
        err instanceof Error ? err.message : 'Unable to update order status.',
        'error'
      );
    } finally {
      setSavingStatus(false);
      statusSubmitLockRef.current = false;
    }
  }

  async function handleDownloadReceivedCopy() {
    if (!selectedOrder || !isOrderReceiptAvailable(selectedOrder)) {
      showNotice(
        'Official Order Invoice unlocks only after the order is marked Delivered.',
        'error'
      );
      return;
    }
    setGeneratingPdf(true);
    try {
      await downloadOrderReceiptPdf(selectedOrder, storeSettings);
      const rcp = resolveOrderReceipt(selectedOrder);
      showNotice(`Official Invoice PDF (${rcp.receiptNumber}) downloaded.`);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to generate Official Invoice PDF.',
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
  // UNIFIED ORDER DETAILS VIEW (MOBILE + DESKTOP — GREEN & WHITE REFERENCE)
  // =========================================================================
  if (selectedOrder) {
    const canonicalStatus = normalizeOrderStatus(selectedOrder.fulfillmentStatus);
    const canonicalPayment = normalizePaymentStatus(selectedOrder);
    const isAlreadyPaid = canonicalPayment === 'Paid';
    const receiptAvailable = isOrderReceiptAvailable(selectedOrder);
    const canEditAddress = !ADDRESS_LOCKED_STATUSES.has(canonicalStatus);
    const allowedTransitions = getAllowedStatusTransitions(canonicalStatus);
    const statusRestrictionNote = getStatusRestrictionNote(canonicalStatus);
    const hasUnsavedStatusChange = nextStatus !== canonicalStatus;
    const canSaveStatus =
      hasUnsavedStatusChange && allowedTransitions.has(nextStatus) && !savingStatus;

    const cleanPhone = (selectedOrder.customer.phone || '').replace(/[^+\d]/g, '');
    const orderTypeLabel = resolveOrderTypeLabel(selectedOrder.paymentMethod);
    const paymentMethodShort = resolvePaymentMethodShort(selectedOrder.paymentMethod);

    const paidAmountDisplay =
      selectedOrder.paymentDetails?.collectedAmountInr !== undefined
        ? selectedOrder.paymentDetails.collectedAmountInr
        : isAlreadyPaid
        ? selectedOrder.grandTotalInr
        : 0;

    const transactionIdDisplay =
      selectedOrder.paymentReference?.trim() ||
      selectedOrder.receipt?.receiptNumber ||
      'Not available';

    const verifiedTimestamp =
      selectedOrder.paymentDetails?.confirmedAt ||
      selectedOrder.paymentDetails?.collectionDate ||
      (isAlreadyPaid ? selectedOrder.receipt?.issuedAt || selectedOrder.updatedAt : undefined);

    const timelineStages = buildFourStepTimeline(selectedOrder);
    const completedSegments = timelineStages.reduce(
      (acc, st, idx) => (idx > 0 && st.completed ? acc + 1 : acc),
      0
    );
    const progressPercent = Math.min(100, Math.max(0, (completedSegments / 3) * 100));

    const cancelHistoryEntry =
      canonicalStatus === 'Cancelled'
        ? [...(selectedOrder.statusHistory || [])]
            .reverse()
            .find((h) => normalizeOrderStatus(h.status) === 'Cancelled')
        : null;

    // -----------------------------------------------------------------------
    // SHARED SECTION CARDS (Single Source of Truth for Mobile & Desktop)
    // -----------------------------------------------------------------------

    // 2. ORDER PROGRESS CARD
    const orderProgressCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
              Order Progress
            </h3>
          </div>
          {canonicalStatus !== 'New Order' &&
            canonicalStatus !== 'Processing' &&
            canonicalStatus !== 'Shipped' &&
            canonicalStatus !== 'Delivered' && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${getAdminOrderPillClasses(
                  canonicalStatus
                )}`}
              >
                {getStatusDisplayLabel(canonicalStatus)}
              </span>
            )}
        </div>

        {/* 4-Stage Horizontal Green Timeline */}
        <div className="relative mt-4 px-1">
          {/* Connecting Line Track */}
          <div className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[13px] h-[2.5px] rounded-full bg-[#DCE7E1]">
            <div
              className="h-full rounded-full bg-[#087A55] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="relative grid grid-cols-4 gap-1">
            {timelineStages.map((stage) => {
              const parts = formatTimelineDateParts(stage.timestamp);
              const isHighlightLabel = stage.isCurrent || (stage.key === 'delivered' && stage.completed);
              return (
                <div key={stage.key} className="flex flex-col items-center text-center">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
                      stage.completed
                        ? 'border-[#087A55] bg-[#087A55] text-white shadow-[0_4px_10px_-4px_rgba(8,122,85,0.65)]'
                        : 'border-[#CBE0D6] bg-white text-[#9CA9A3]'
                    }`}
                  >
                    {stage.completed ? (
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-[#DCE7E1]" />
                    )}
                  </span>

                  <p
                    className={`mt-2 text-[11px] font-extrabold leading-tight sm:text-[12px] ${
                      isHighlightLabel
                        ? 'text-[#087A55]'
                        : stage.completed
                        ? 'text-[#172B25]'
                        : 'text-[#71817A]'
                    }`}
                  >
                    {stage.label}
                  </p>

                  {parts ? (
                    <div className="mt-0.5 text-[10px] font-medium leading-[1.3] text-[#4A5C56] sm:text-[10.5px]">
                      <span className="block">{parts.date}</span>
                      <span className="block tabular-nums text-[#71817A]">{parts.time}</span>
                    </div>
                  ) : (
                    <p className="mt-0.5 text-[10px] font-medium text-[#9CA9A3]">Pending</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Real Cancellation Info Strip (Only when order is Cancelled) */}
        {canonicalStatus === 'Cancelled' && (
          <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#BA1A1A]" />
            <div className="min-w-0">
              <p className="font-extrabold text-[#991B1B]">Order Cancelled</p>
              <p className="mt-0.5 text-[11.5px] font-medium text-[#7F1D1D]">
                Reason:{' '}
                {selectedOrder.shippingDetails?.exceptionReason ||
                  cancelHistoryEntry?.note ||
                  'Cancelled'}
              </p>
              {cancelHistoryEntry?.timestamp && (
                <p className="mt-0.5 text-[10.5px] font-medium text-[#991B1B]/80">
                  {formatDateTimeAt(cancelHistoryEntry.timestamp)}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    );

    // 3. UPDATE ORDER STATUS CARD (Manual Selection + Reset + Save Status)
    const updateStatusCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
              Update Order Status
            </h3>
            <span
              title="Select a new status and click Save Status to confirm and update the order."
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#087A55]/80"
            >
              <Info className="h-3.5 w-3.5" />
            </span>
          </div>
          {hasUnsavedStatusChange && (
            <span className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
              Unsaved
            </span>
          )}
        </div>

        {/* 4 Manual Status Radio Pills */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {MANUAL_STATUS_OPTIONS.map((option) => {
            const isSelected = nextStatus === option;
            const isSavedCurrent = canonicalStatus === option;
            const isAllowedTarget = allowedTransitions.has(option);
            const canClick = !savingStatus && (isAllowedTarget || isSavedCurrent);
            const isCancelledOption = option === 'Cancelled';

            let pillClasses =
              'border-[#E1EAE5] bg-white text-[#172B25] hover:border-[#087A55]/50 hover:bg-[#F5F8F7]';
            if (isCancelledOption) {
              pillClasses = isSelected
                ? 'border-[#BA1A1A] bg-[#BA1A1A] text-white shadow-[0_6px_14px_-8px_rgba(186,26,26,0.65)]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] hover:border-[#BA1A1A]';
            } else if (isSelected) {
              pillClasses =
                'border-[#087A55] bg-[#087A55] text-white shadow-[0_6px_14px_-8px_rgba(8,122,85,0.65)]';
            }

            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={!canClick}
                onClick={() => {
                  if (!canClick) return;
                  setNextStatus(option);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-2.5 py-2 text-[12.5px] font-bold transition-all ${pillClasses} ${
                  canClick ? 'cursor-pointer active:scale-[0.98]' : 'cursor-not-allowed opacity-45'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                    isSelected
                      ? 'border-white'
                      : isCancelledOption
                      ? 'border-[#BA1A1A]'
                      : 'border-[#71817A]'
                  }`}
                >
                  {isSelected && <span className="h-2 w-2 rounded-full bg-white" />}
                </span>
                <span className="truncate">{option}</span>
              </button>
            );
          })}
        </div>

        {/* Restriction Notice for Finalized Orders (Delivered / Cancelled / Returned) */}
        {statusRestrictionNote && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2 text-[11.5px] font-medium text-[#4A5C56]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#087A55]" />
            <span>{statusRestrictionNote}</span>
          </div>
        )}

        {/* Contextual Optional Details ONLY when Admin selects a new permitted transition */}
        {hasUnsavedStatusChange && allowedTransitions.has(nextStatus) && (
          <div className="mt-3 space-y-2 rounded-xl border border-[#CBE4D8] bg-[#F5F8F7] p-3">
            {nextStatus === 'Shipped' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                    Courier Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={shippingForm.courierName || ''}
                    onChange={(e) => updateShippingField('courierName', e.target.value)}
                    placeholder="e.g. GiftKart Express"
                    className="h-9 w-full rounded-lg border border-[#E1EAE5] bg-white px-2.5 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                    Tracking ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={shippingForm.trackingId || ''}
                    onChange={(e) => updateShippingField('trackingId', e.target.value)}
                    placeholder="e.g. GKEXP784563"
                    className="h-9 w-full rounded-lg border border-[#E1EAE5] bg-white px-2.5 font-mono text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {nextStatus === 'Cancelled' && (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#991B1B]">
                  Cancellation Reason (Optional)
                </label>
                <input
                  type="text"
                  value={shippingForm.exceptionReason || ''}
                  onChange={(e) => updateShippingField('exceptionReason', e.target.value)}
                  placeholder="Enter reason for cancelling this order"
                  className="h-9 w-full rounded-lg border border-[#FECACA] bg-white px-2.5 text-xs font-medium text-[#172B25] focus:border-[#BA1A1A] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                Customer Note (Optional)
              </label>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Optional note saved in order timeline"
                className="h-9 w-full rounded-lg border border-[#E1EAE5] bg-white px-2.5 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Reset & Save Status Buttons */}
        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={!hasUnsavedStatusChange || savingStatus}
            onClick={() => resetDraftFromOrder(selectedOrder)}
            className="inline-flex h-10 min-w-[104px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#087A55] bg-white px-4 text-[12.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] active:scale-[0.98] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#9CA9A3]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            disabled={!canSaveStatus}
            onClick={handleRequestStatusSave}
            className="inline-flex h-10 min-w-[138px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#075B43] px-5 text-[12.5px] font-extrabold text-white shadow-[0_8px_18px_-10px_rgba(7,91,67,0.7)] transition-colors hover:bg-[#087A55] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#B8CBC2] disabled:shadow-none"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{savingStatus ? 'Saving...' : 'Save Status'}</span>
          </button>
        </div>
      </section>
    );

    // 4. CUSTOMER INFORMATION CARD
    const customerInfoCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <User className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
                Customer Information
              </h3>
              <p className="mt-1.5 truncate text-[14px] font-extrabold text-[#172B25]">
                {selectedOrder.customer.fullName}
              </p>
              <div className="mt-1 space-y-1 text-[12.5px] font-medium text-[#4A5C56]">
                <a
                  href={cleanPhone ? `tel:${cleanPhone}` : undefined}
                  className="flex items-center gap-2 transition-colors hover:text-[#087A55]"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-[#087A55]" />
                  <span className="tabular-nums">{selectedOrder.customer.phone}</span>
                </a>
                {selectedOrder.customer.email && (
                  <p className="flex items-center gap-2 break-all">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#087A55]" />
                    <span>{selectedOrder.customer.email}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenCustomerProfile}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#087A55] bg-white px-3 text-[12px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] active:scale-[0.98]"
          >
            <span>View Profile</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>
    );

    // 5. DELIVERY ADDRESS CARD
    const deliveryAddressCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <MapPin className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
                Delivery Address
              </h3>
              <p className="mt-1.5 text-[14px] font-extrabold text-[#172B25]">
                {selectedOrder.customer.fullName}
              </p>
              <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-[#4A5C56]">
                {selectedOrder.customer.addressLine1}
                {selectedOrder.customer.addressLine2
                  ? `, ${selectedOrder.customer.addressLine2}`
                  : ''}
                <br />
                {selectedOrder.customer.city}, {selectedOrder.customer.state} —{' '}
                <span className="font-bold tabular-nums text-[#172B25]">
                  {selectedOrder.customer.pincode}
                </span>
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-[#172B25]">
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#087A55]" />
                <span className="tabular-nums">{selectedOrder.customer.phone}</span>
              </p>
            </div>
          </div>

          {canEditAddress ? (
            <button
              type="button"
              onClick={() => openEditAddressModal(selectedOrder)}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#087A55] bg-white px-3 text-[12px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] active:scale-[0.98]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Address</span>
            </button>
          ) : (
            <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-[11px] font-bold text-[#71817A]">
              <Lock className="h-3 w-3" />
              <span>Address Locked</span>
            </span>
          )}
        </div>

        {/* Preserved Existing Customer Address Change Request Review Gate */}
        {selectedOrder.shippingDetails?.addressChangeRequest &&
          (() => {
            const req = selectedOrder.shippingDetails.addressChangeRequest;
            const reqAddr = req.requestedAddress;
            if (req.status === 'PENDING') {
              return (
                <div className="mt-3.5 rounded-xl border border-[#FCD34D] bg-[#FEF3C7]/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                      <h4 className="text-xs font-extrabold text-[#78350F]">
                        Pending Customer Address Request
                      </h4>
                    </div>
                    <span className="rounded-full bg-[#FDE68A] px-2 py-0.5 text-[10px] font-extrabold text-[#78350F]">
                      Action Required
                    </span>
                  </div>

                  <div className="mt-2 rounded-lg border border-[#FDE68A] bg-white px-2.5 py-2 text-xs text-[#172B25]">
                    <p className="font-extrabold">
                      {reqAddr.fullName} · {reqAddr.phone}
                    </p>
                    <p className="mt-0.5 font-medium text-[#4A5C56]">
                      {reqAddr.addressLine1}
                      {reqAddr.addressLine2 ? `, ${reqAddr.addressLine2}` : ''}, {reqAddr.city},{' '}
                      {reqAddr.state} — {reqAddr.pincode}
                    </p>
                    {req.reason && (
                      <p className="mt-1 text-[11px] text-[#71817A]">
                        Note: &ldquo;{req.reason}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={addressRejectNote}
                      onChange={(e) => setAddressRejectNote(e.target.value)}
                      placeholder="Optional decline reason"
                      className="h-9 flex-1 rounded-lg border border-[#FDE68A] bg-white px-2.5 text-xs text-[#172B25] focus:border-[#087A55] focus:outline-none"
                    />
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        disabled={resolvingAddressChange}
                        onClick={() => void handleResolveAddressChange('REJECT')}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-[#FECACA] bg-white px-3 text-xs font-bold text-[#BA1A1A] hover:bg-[#FEF2F2] disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={resolvingAddressChange}
                        onClick={() => void handleResolveAddressChange('APPROVE')}
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg bg-[#087A55] px-3 text-xs font-extrabold text-white hover:bg-[#075B43] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{resolvingAddressChange ? 'Saving...' : 'Approve'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            }
            if (req.status === 'APPROVED') {
              return (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#CBE4D8] bg-[#E8F7F0]/75 px-3 py-2 text-[11.5px] font-semibold text-[#075B43]">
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
    );

    // 6. PRODUCT INFORMATION CARD
    const productInfoCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Box className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
              Product Information
            </h3>
          </div>
          <span className="text-[11.5px] font-bold text-[#71817A]">
            {selectedOrder.items.length} {selectedOrder.items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        <div className="mt-3 divide-y divide-[#EDF3F0]">
          {selectedOrder.items.map((item, idx) => (
            <div
              key={`${item.productId}-${idx}`}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                  {item.imageSnapshot ? (
                    <img
                      src={item.imageSnapshot}
                      alt={item.productNameSnapshot}
                      className="h-full w-full object-contain object-center"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#087A55]">
                      <Gift className="h-5 w-5" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-extrabold text-[#172B25]">
                    {item.productNameSnapshot}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] font-medium text-[#71817A]">
                    Product ID:{' '}
                    <span className="font-mono font-semibold text-[#4A5C56]">
                      {item.productSkuSnapshot || item.productId}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#4A5C56]">
                    Unit Price: <span className="tabular-nums">{formatInr(item.unitPriceInrSnapshot)}</span>
                  </p>
                  {Object.keys(item.selectedVariants || {}).length > 0 && (
                    <p className="mt-0.5 text-[11px] font-semibold text-[#087A55]">
                      {Object.entries(item.selectedVariants)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ')}
                    </p>
                  )}
                  {item.personalizationDetails && (
                    <p className="mt-0.5 text-[11px] font-medium text-[#075B43]">
                      Custom: {item.personalizationDetails}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="rounded-lg bg-[#F0F6F3] px-2.5 py-1 text-[11.5px] font-bold text-[#172B25]">
                  Qty: {item.quantity}
                </span>
                <span className="text-[15px] font-extrabold tabular-nums text-[#087A55]">
                  {formatInr(item.lineTotalInr)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    );

    // 7. ORDER SUMMARY CARD (Strictly Existing Order Amounts — Zero Recalculation)
    const orderSummaryCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center gap-2">
          <Receipt className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
          <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
            Order Summary
          </h3>
        </div>

        <div className="mt-3 space-y-2 text-[13px]">
          <div className="flex items-center justify-between text-[#4A5C56]">
            <span>Subtotal</span>
            <span className="font-bold tabular-nums text-[#172B25]">
              {formatInr(selectedOrder.subtotalInr)}
            </span>
          </div>

          <div className="flex items-center justify-between text-[#4A5C56]">
            <span>Delivery Charge</span>
            <span className="font-bold tabular-nums text-[#172B25]">
              {formatInr(selectedOrder.deliveryChargeInr)}
            </span>
          </div>

          {selectedOrder.giftWrapChargeInr > 0 && (
            <div className="flex items-center justify-between text-[#4A5C56]">
              <span>Gift Wrap</span>
              <span className="font-bold tabular-nums text-[#172B25]">
                {formatInr(selectedOrder.giftWrapChargeInr)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between text-[#4A5C56]">
            <span>
              Discount{selectedOrder.couponCode ? ` (${selectedOrder.couponCode})` : ''}
            </span>
            <span className="font-bold tabular-nums text-[#087A55]">
              - {formatInr(selectedOrder.discountInr)}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between rounded-xl bg-[#E8F7F0] px-3 py-2.5 text-[15px] font-extrabold text-[#172B25]">
            <span>Grand Total</span>
            <span className="tabular-nums text-[#075B43]">
              {formatInr(selectedOrder.grandTotalInr)}
            </span>
          </div>
        </div>
      </section>
    );

    // 8. PAYMENT INFORMATION CARD (Strictly Read-Only from Existing Database)
    const paymentInfoCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
          <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
            Payment Information
          </h3>
        </div>

        <dl className="mt-3 divide-y divide-[#EDF3F0] text-[12.5px]">
          <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
            <dt className="font-medium text-[#4A5C56]">Payment Method</dt>
            <dd className="text-right font-extrabold text-[#172B25]">
              {selectedOrder.paymentMethod || 'Cash on Delivery (COD)'}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="font-medium text-[#4A5C56]">Transaction ID</dt>
            <dd className="max-w-[60%] truncate text-right font-mono text-[12px] font-bold text-[#172B25]">
              {transactionIdDisplay}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="font-medium text-[#4A5C56]">Paid Amount</dt>
            <dd className="text-right font-extrabold tabular-nums text-[#172B25]">
              {formatInr(paidAmountDisplay)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="font-medium text-[#4A5C56]">Payment Status</dt>
            <dd className="text-right">
              {isAlreadyPaid ? (
                <span className="inline-flex items-center gap-1 font-extrabold text-[#087A55]">
                  <CheckCircle2 className="h-4 w-4 fill-[#087A55] text-white" />
                  <span>Paid</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-extrabold text-[#B45309]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>{canonicalPayment}</span>
                </span>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
            <dt className="font-medium text-[#4A5C56]">Verified At</dt>
            <dd className="text-right font-semibold text-[#172B25]">
              {verifiedTimestamp ? formatDateTimeAt(verifiedTimestamp) : 'Pending verification'}
            </dd>
          </div>
        </dl>
      </section>
    );

    // 9. CUSTOMER REVIEW CARD (Real Database Reviews Only — Zero Fake Reviews)
    const customerReviewCard = (
      <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)] lg:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Star className="h-4.5 w-4.5 shrink-0 text-[#087A55]" />
            <h3 className="text-[14.5px] font-extrabold tracking-tight text-[#172B25] lg:text-[15.5px]">
              Customer Review
            </h3>
          </div>
          {selectedOrderReviews.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('/admin/reviews')}
              className="cursor-pointer text-[11.5px] font-bold text-[#087A55] hover:underline"
            >
              View All
            </button>
          )}
        </div>

        {selectedOrderReviews.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] px-3 py-3 text-xs font-medium text-[#71817A]">
            No customer review submitted for this order yet.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {selectedOrderReviews.map((rev) => {
              const edited =
                Boolean(rev.updatedAt && rev.createdAt) &&
                Date.parse(rev.updatedAt || '') - Date.parse(rev.createdAt) > 1000;
              const photos = Array.isArray(rev.photos) ? rev.photos : [];
              const matchedItem = selectedOrder.items.find(
                (i) => i.productId === rev.productId
              );
              const productThumb = matchedItem?.imageSnapshot || selectedOrder.items[0]?.imageSnapshot;

              return (
                <div
                  key={rev.id}
                  className="rounded-xl border border-[#EDF3F0] bg-[#F8FBFA] p-3"
                >
                  <div className="flex items-start gap-3">
                    {productThumb && (
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E1EAE5] bg-white">
                        <img
                          src={productThumb}
                          alt={rev.productName}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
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
                          <span className="text-xs font-extrabold tabular-nums text-[#172B25]">
                            ({rev.rating.toFixed(1)})
                          </span>
                        </div>

                        {edited && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#D9F3E7] px-2 py-0.5 text-[10.5px] font-extrabold text-[#075B43]">
                            <Pencil className="h-2.5 w-2.5" />
                            <span>Edited</span>
                          </span>
                        )}
                      </div>

                      {rev.comment && (
                        <p className="mt-1.5 text-[12.5px] font-medium leading-relaxed text-[#172B25]">
                          &ldquo;{rev.comment}&rdquo;
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#4A5C56]">
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5 text-[#087A55]" />
                          <span>{rev.authorName}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-[#087A55]" />
                          <span>{formatShortDate(rev.createdAt)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {photos.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2 border-t border-[#E1EAE5] pt-2.5">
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
                            alt={`Customer upload ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );

    return (
      <div className="mx-auto max-w-4xl pb-6 lg:max-w-none">
        <AdminToast
          message={toast?.message ?? null}
          tone={toast?.tone}
          onClose={() => setToast(null)}
        />

        {/* 1A. DESKTOP ORDER HEADER BAR (>= 1024px) */}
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
                  Order #{selectedOrder.orderNumber}
                </h1>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-extrabold ${getAdminOrderPillClasses(
                    canonicalStatus
                  )}`}
                >
                  {canonicalStatus === 'Delivered' && (
                    <CheckCircle2 className="h-3.5 w-3.5 fill-[#087A55] text-white" />
                  )}
                  <span>{getStatusDisplayLabel(canonicalStatus)}</span>
                </span>
              </div>
              <p className="mt-0.5 truncate text-[12.5px] font-medium text-[#71817A]">
                {formatDateTimeAt(selectedOrder.createdAt)}
                {' · '}Amount:{' '}
                <span className="font-extrabold tabular-nums text-[#172B25]">
                  {formatInr(selectedOrder.grandTotalInr)}
                </span>
                {' · '}Payment:{' '}
                <span
                  className={`font-bold ${
                    isAlreadyPaid ? 'text-[#087A55]' : 'text-[#B45309]'
                  }`}
                >
                  {canonicalPayment} ({paymentMethodShort})
                </span>
                {' · '}Type:{' '}
                <span className="font-bold text-[#172B25]">{orderTypeLabel}</span>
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
                  : 'Invoice unlocks once order is Delivered'
              }
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#087A55] bg-white px-4 text-[12.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#9CA9A3]"
            >
              {receiptAvailable ? (
                <FileDown className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span>{generatingPdf ? 'Preparing PDF...' : 'Download Invoice'}</span>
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
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#087A55] bg-white px-4 text-[12.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#9CA9A3]"
            >
              <Printer className="h-4 w-4" />
              <span>Print Receipt</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteOrderTarget(selectedOrder)}
              title="Move Order to Recently Deleted"
              aria-label={`Delete order ${selectedOrder.orderNumber}`}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 1B. MOBILE GREEN TOP BAR + ORDER HEADER CARD (< 1024px) */}
        <div className="mb-3 space-y-2.5 lg:hidden">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#075B43] px-3 py-2.5 text-white shadow-[0_6px_16px_-10px_rgba(7,91,67,0.65)]">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={closeOrderDetail}
                aria-label="Back to Orders"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <ArrowLeft className="h-4.5 w-4.5 stroke-[2.3]" />
              </button>
              <h2 className="truncate text-[15px] font-extrabold tracking-tight text-white">
                Order Details
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setDeleteOrderTarget(selectedOrder)}
              aria-label={`Delete order ${selectedOrder.orderNumber}`}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-rose-100 transition-colors hover:bg-[#BA1A1A] hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <section className="rounded-2xl border border-[#E1EAE5] bg-white p-3.5 shadow-[0_4px_18px_-14px_rgba(8,122,85,0.22)]">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8F7F0] text-[#087A55]">
                  <ShoppingBag className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-[15px] font-extrabold tracking-tight text-[#172B25]">
                      Order #{selectedOrder.orderNumber}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${getAdminOrderPillClasses(
                        canonicalStatus
                      )}`}
                    >
                      {canonicalStatus === 'Delivered' && (
                        <CheckCircle2 className="h-3 w-3 fill-[#087A55] text-white" />
                      )}
                      <span>{getStatusDisplayLabel(canonicalStatus)}</span>
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] font-medium text-[#4A5C56]">
                    {formatDateTimeAt(selectedOrder.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={!receiptAvailable || generatingPdf}
                  onClick={() => void handleDownloadReceivedCopy()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-xl border border-[#087A55] bg-white px-2.5 text-[11.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#9CA9A3]"
                >
                  {receiptAvailable ? (
                    <FileDown className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  <span>{generatingPdf ? '...' : 'Invoice'}</span>
                </button>
                <button
                  type="button"
                  disabled={!receiptAvailable}
                  onClick={handlePrintReceivedCopy}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-xl border border-[#087A55] bg-white px-2.5 text-[11.5px] font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:border-[#E1EAE5] disabled:bg-[#F5F8F7] disabled:text-[#9CA9A3]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* 3-Column Header KPI Strip matching Reference Image */}
            <div className="mt-3 grid grid-cols-3 divide-x divide-[#EDF3F0] border-t border-[#EDF3F0] pt-3">
              <div className="flex items-center gap-2 pr-2">
                <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E8F7F0] text-[#087A55] sm:flex">
                  <Wallet className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-semibold text-[#71817A]">
                    Order Amount
                  </p>
                  <p className="truncate text-[13.5px] font-extrabold tabular-nums text-[#172B25]">
                    {formatInr(selectedOrder.grandTotalInr)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 px-2">
                <span
                  className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-full sm:flex ${
                    isAlreadyPaid
                      ? 'bg-[#E8F7F0] text-[#087A55]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  {isAlreadyPaid ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-semibold text-[#71817A]">Payment</p>
                  <p
                    className={`truncate text-[12px] font-extrabold ${
                      isAlreadyPaid ? 'text-[#087A55]' : 'text-[#B45309]'
                    }`}
                  >
                    {canonicalPayment} ({paymentMethodShort})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pl-2">
                <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E8F7F0] text-[#087A55] sm:flex">
                  <CreditCard className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-semibold text-[#71817A]">
                    Order Type
                  </p>
                  <p className="truncate text-[12px] font-extrabold text-[#172B25]">
                    {orderTypeLabel}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* MAIN CONTENT GRID — Single Mounted Tree per Breakpoint */}
        {isDesktopViewport ? (
          <div className="grid grid-cols-12 items-start gap-4">
            {/* Desktop Left Column (7/12): Progress -> Status Update -> Products -> Review */}
            <div className="col-span-7 space-y-4">
              {orderProgressCard}
              {updateStatusCard}
              {productInfoCard}
              {customerReviewCard}
            </div>

            {/* Desktop Right Column (5/12): Summary -> Payment -> Customer -> Address */}
            <div className="col-span-5 space-y-4">
              {orderSummaryCard}
              {paymentInfoCard}
              {customerInfoCard}
              {deliveryAddressCard}
            </div>
          </div>
        ) : (
          /* Mobile Exact Vertical Flow Matching Attached Reference Image */
          <div className="space-y-3">
            {orderProgressCard}
            {updateStatusCard}
            {customerInfoCard}
            {deliveryAddressCard}
            {productInfoCard}
            {orderSummaryCard}
            {paymentInfoCard}
            {customerReviewCard}
          </div>
        )}

        {/* Confirm Order Status Update Dialog (Required before every DB write) */}
        <AdminConfirmDialog
          open={confirmStatusOpen}
          title="Confirm Order Status Update?"
          message={`Update Order #${selectedOrder.orderNumber} from "${getStatusDisplayLabel(
            canonicalStatus
          )}" to "${getStatusDisplayLabel(
            nextStatus
          )}"? This will save to the database and notify the customer automatically.`}
          confirmLabel={savingStatus ? 'Updating...' : 'Confirm & Save'}
          danger={nextStatus === 'Cancelled'}
          loading={savingStatus}
          onConfirm={() => void executeSaveOrderStatus()}
          onCancel={() => {
            if (!savingStatus) setConfirmStatusOpen(false);
          }}
        >
          <div className="space-y-1.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A5C56]">Current Status</span>
              <span className="font-bold text-[#172B25]">
                {getStatusDisplayLabel(canonicalStatus)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A5C56]">New Status</span>
              <span
                className={`font-extrabold ${
                  nextStatus === 'Cancelled' ? 'text-[#BA1A1A]' : 'text-[#087A55]'
                }`}
              >
                {getStatusDisplayLabel(nextStatus)}
              </span>
            </div>
            {customerNote.trim() && (
              <div className="border-t border-[#E1EAE5] pt-1.5 text-[11px] text-[#4A5C56]">
                Note: <span className="font-semibold text-[#172B25]">{customerNote.trim()}</span>
              </div>
            )}
          </div>
        </AdminConfirmDialog>

        {/* Edit Delivery Address Modal (Pre-filled with Current Address) */}
        <AdminSheetModal
          open={editAddressOpen}
          title="Edit Delivery Address"
          subtitle={`Order #${selectedOrder.orderNumber} · Syncs live to Customer Order Details & Receipt`}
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
                onClick={requestAddressSaveConfirmation}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white hover:bg-[#075B43] disabled:opacity-60"
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                <span>Update Address</span>
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                  Full Name *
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
                  Phone Number *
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
                House / Street *
              </label>
              <input
                type="text"
                value={addressDraft.addressLine1}
                onChange={(e) =>
                  setAddressDraft((p) => ({ ...p, addressLine1: e.target.value }))
                }
                placeholder="House No., Street, Locality"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#172B25]">
                Landmark (Optional)
              </label>
              <input
                type="text"
                value={addressDraft.addressLine2}
                onChange={(e) =>
                  setAddressDraft((p) => ({ ...p, addressLine2: e.target.value }))
                }
                placeholder="Near landmark or area"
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
                  PIN Code *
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
                placeholder="e.g. Updated per customer request"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </AdminSheetModal>

        {/* Confirm Delivery Address Update Dialog */}
        <AdminConfirmDialog
          open={confirmAddressOpen}
          title="Confirm Delivery Address Update?"
          message={`Save this updated delivery address for Order #${selectedOrder.orderNumber}? The new address will immediately appear in Customer Order Details and Receipt.`}
          confirmLabel={savingAddress ? 'Saving...' : 'Confirm & Update'}
          loading={savingAddress}
          onConfirm={() => void executeSaveDeliveryAddress()}
          onCancel={() => {
            if (!savingAddress) setConfirmAddressOpen(false);
          }}
        >
          <div className="space-y-1 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5 text-xs text-[#172B25]">
            <p className="font-extrabold">
              {addressDraft.fullName.trim()} · {addressDraft.phone.trim()}
            </p>
            <p className="font-medium text-[#4A5C56]">
              {addressDraft.addressLine1.trim()}
              {addressDraft.addressLine2.trim()
                ? `, ${addressDraft.addressLine2.trim()}`
                : ''}
              , {addressDraft.city.trim()}, {addressDraft.state.trim()} —{' '}
              <span className="font-bold text-[#172B25]">{addressDraft.pincode.trim()}</span>
            </p>
          </div>
        </AdminConfirmDialog>

        {/* Official Order Receipt Preview & Download Modal */}
        <OrderReceiptModal
          order={receiptPreviewOpen && receiptAvailable ? selectedOrder : null}
          storeSettings={storeSettings}
          showPrintButton
          onClose={() => setReceiptPreviewOpen(false)}
          onDownloadComplete={() => {
            const rcp = resolveOrderReceipt(selectedOrder);
            showNotice(`Official Invoice PDF (${rcp.receiptNumber}) downloaded.`);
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

      {/* 6 Status Filter Tabs: Horizontal Scrollable on Mobile, Single Aligned Row on Desktop */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:grid lg:grid-cols-6 lg:gap-2 lg:overflow-visible">
        {FILTER_TABS.map((tab) => {
          const active = activeTab === tab.key;
          const count = tabCounts[tab.key] ?? 0;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11.5px] font-bold transition-all lg:w-full lg:px-2.5 lg:py-2 lg:text-[12px] ${
                active
                  ? 'bg-[#087A55] text-white shadow-[0_6px_14px_-8px_rgba(8,122,85,0.65)]'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/50 hover:bg-[#F5F8F7] hover:text-[#172B25]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold leading-none tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[#F0F6F3] text-[#087A55]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <AdminEmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title={
            activeTab === 'All Orders' && !searchQuery && dateRange === 'ALL'
              ? 'No orders yet.'
              : `No ${activeTab === 'All Orders' ? 'matching' : activeTab.toLowerCase()} orders found.`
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
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getAdminOrderPillClasses(
                                canonicalStatus
                              )}`}
                            >
                              {getStatusDisplayLabel(canonicalStatus)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getAdminPaymentPillClasses(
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
                              onClick={() => openOrderDetail(order.id)}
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
                    onClick={() => openOrderDetail(order.id)}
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
                            className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold ${getAdminOrderPillClasses(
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
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold ${getAdminPaymentPillClasses(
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
