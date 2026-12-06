import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  Info,
  KeyRound,
  Lock,
  MapPin,
  MoreVertical,
  Package,
  Phone,
  QrCode,
  Scan,
  Search,
  ShieldCheck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { DeliveryBarcodeScannerModal } from '../../components/delivery/DeliveryBarcodeScannerModal';
import { extractOrderReferenceFromScan } from '../../utils/orderBarcode';
import {
  buildUpiPaymentUri,
  completeDeliveryOrder,
  DeliveryPortalError,
  fetchDeliveryPortalStatus,
  lookupDeliveryOrder,
  unlockDeliveryPortal,
  type DeliveryAuthSession,
  type DeliveryCompleteResult,
  type DeliveryOrderSummary,
  type DeliveryPortalStatus,
  type DeliveryUpiConfig,
} from '../../services/deliveryPortalService';

type PaymentChoice = 'CASH' | 'UPI';

function formatInr(amount: number): string {
  return `₹${Math.round(Math.max(0, Number(amount) || 0)).toLocaleString('en-IN')}`;
}

function formatDateTimeBn(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatAddressLines(customer: DeliveryOrderSummary['customer']): string {
  const parts = [
    customer.addressLine1,
    customer.area,
    customer.landmark ? `Near ${customer.landmark}` : '',
    customer.city,
    customer.state,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  const joined = parts.join(', ');
  return customer.pincode?.trim() ? `${joined} - ${customer.pincode.trim()}` : joined;
}

/** Minimal purple line-art parcel + magnifying glass empty-state icon matching Reference UI */
function EmptySearchParcelIcon() {
  return (
    <svg
      width="112"
      height="112"
      viewBox="0 0 112 112"
      fill="none"
      aria-hidden="true"
      className="mx-auto"
    >
      {/* Sparkle rays top-left */}
      <path
        d="M27 25L21 18M37 18L35 9M21 36L13 34"
        stroke="#C49AEF"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Parcel body */}
      <path
        d="M29 44L56 30L83 44V74L56 88L29 74V44Z"
        fill="#F4ECFC"
        stroke="#C7A6EC"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Top flap highlight */}
      <path
        d="M29 44L56 58L83 44"
        stroke="#C7A6EC"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M56 58V88" stroke="#C7A6EC" strokeWidth="3.2" strokeLinecap="round" />
      {/* Center tape stripe */}
      <path
        d="M42.5 37L69.5 51V62L63 58.6V54.5L36 40.5L42.5 37Z"
        fill="#DFC6F7"
      />
      {/* Magnifying glass overlay bottom-right */}
      <circle
        cx="75"
        cy="75"
        r="14"
        fill="#FFFFFF"
        stroke="#9B45D6"
        strokeWidth="3.8"
      />
      <path
        d="M85.5 85.5L96 96"
        stroke="#9B45D6"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DeliveryPortalPage() {
  const navigate = useNavigate();

  const [statusLoading, setStatusLoading] = useState(true);
  const [portalStatus, setPortalStatus] = useState<DeliveryPortalStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Delivery session strictly in React memory (never persisted to localStorage)
  const [session, setSession] = useState<DeliveryAuthSession | null>(null);
  const [upiConfig, setUpiConfig] = useState<DeliveryUpiConfig>({
    upiConfigured: false,
    upiId: '',
    upiPayeeName: 'GiftKart',
  });

  // Header overflow menu state
  const [menuOpen, setMenuOpen] = useState(false);

  // PIN unlock state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Order search & camera scanner state
  const [orderQuery, setOrderQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Active order & delivery confirmation state
  const [activeOrder, setActiveOrder] = useState<DeliveryOrderSummary | null>(null);
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('CASH');
  const [cashCollectedChecked, setCashCollectedChecked] = useState(false);
  const [upiUtrInput, setUpiUtrInput] = useState('');
  const [upiVerifiedChecked, setUpiVerifiedChecked] = useState(false);
  const [deliveryHandoverChecked, setDeliveryHandoverChecked] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<DeliveryCompleteResult | null>(
    null
  );

  // Dynamic UPI QR Data URL
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | null>(null);
  const [upiQrError, setUpiQrError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = 'GiftKart Delivery';
    let cancelled = false;
    setStatusLoading(true);
    fetchDeliveryPortalStatus()
      .then((res) => {
        if (!cancelled) {
          setPortalStatus(res);
          setStatusError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusError(
            err instanceof Error
              ? err.message
              : 'Delivery Portal status could not be loaded.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(ev: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(ev.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const isOrderAlreadyPaid = useMemo(() => {
    if (!activeOrder) return false;
    return activeOrder.paymentStatus === 'Paid' || activeOrder.dueAmountInr <= 0;
  }, [activeOrder]);

  const upiPaymentUri = useMemo(() => {
    if (
      !activeOrder ||
      isOrderAlreadyPaid ||
      !upiConfig.upiConfigured ||
      !upiConfig.upiId
    ) {
      return null;
    }
    return buildUpiPaymentUri({
      upiId: upiConfig.upiId,
      payeeName: upiConfig.upiPayeeName || 'GiftKart',
      amountInr: activeOrder.dueAmountInr,
      orderNumber: activeOrder.orderNumber,
    });
  }, [activeOrder, isOrderAlreadyPaid, upiConfig]);

  // Generate dynamic UPI QR code whenever UPI is selected on an unpaid order
  useEffect(() => {
    let cancelled = false;
    if (paymentChoice !== 'UPI' || !upiPaymentUri) {
      setUpiQrDataUrl(null);
      setUpiQrError(null);
      return;
    }

    QRCode.toDataURL(upiPaymentUri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#2D115B',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setUpiQrDataUrl(url);
          setUpiQrError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpiQrDataUrl(null);
          setUpiQrError('UPI QR তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [paymentChoice, upiPaymentUri]);

  function resetOrderWorkspace(focusSearch = false) {
    setActiveOrder(null);
    setCompletedResult(null);
    setPaymentChoice('CASH');
    setCashCollectedChecked(false);
    setUpiUtrInput('');
    setUpiVerifiedChecked(false);
    setDeliveryHandoverChecked(false);
    setDeliveryNote('');
    setCompleteError(null);
    setSearchError(null);
    setMenuOpen(false);
    if (focusSearch) {
      setOrderQuery('');
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }

  function handleLockPortal() {
    setScannerOpen(false);
    setSession(null);
    setPinInput('');
    setPinError(null);
    resetOrderWorkspace(false);
    setOrderQuery('');
  }

  async function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pinSubmitting) return;
    setPinSubmitting(true);
    setPinError(null);
    try {
      const authed = await unlockDeliveryPortal(pinInput);
      setSession(authed);
      setUpiConfig(authed.upiConfig);
      setPinInput('');
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : 'ডেলিভারি পোর্টাল পিন সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setPinSubmitting(false);
    }
  }

  async function runOrderLookup(rawOrderId: string) {
    if (!session || searching) return;
    const cleaned = rawOrderId.trim().replace(/^#/, '').toUpperCase();
    if (!cleaned) {
      setSearchError('অনুগ্রহ করে সঠিক অর্ডার আইডি লিখুন (যেমন: GK-2026-0066)।');
      return;
    }

    setSearching(true);
    setSearchError(null);
    setCompleteError(null);
    try {
      const res = await lookupDeliveryOrder(session, cleaned);
      setActiveOrder(res.order);
      setUpiConfig(res.upiConfig);
      setPaymentChoice('CASH');
      setCashCollectedChecked(false);
      setUpiUtrInput('');
      setUpiVerifiedChecked(false);
      setDeliveryHandoverChecked(false);
      setDeliveryNote('');
      setCompletedResult(null);
    } catch (err) {
      if (err instanceof DeliveryPortalError && err.code === 'UNAUTHORIZED') {
        handleLockPortal();
        setPinError(err.message);
        return;
      }
      setSearchError(
        err instanceof Error
          ? err.message
          : 'অর্ডারটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে সঠিক অর্ডার আইডি যাচাই করুন।'
      );
    } finally {
      setSearching(false);
    }
  }

  async function handleOrderSearch(e: React.FormEvent) {
    e.preventDefault();
    await runOrderLookup(orderQuery);
  }

  function handleBarcodeScanned(rawValue: string) {
    setScannerOpen(false);
    const parsed = extractOrderReferenceFromScan(rawValue);
    if (!parsed.ok) {
      setSearchError(parsed.error);
      return;
    }
    setOrderQuery(parsed.orderNumber);
    setSearchError(null);
    void runOrderLookup(parsed.orderNumber);
  }

  const canSubmitCompletion = useMemo(() => {
    if (!activeOrder || completing || !deliveryHandoverChecked) return false;
    if (isOrderAlreadyPaid) return true;
    if (paymentChoice === 'CASH') {
      return cashCollectedChecked;
    }
    // UPI: strictly require configured UPI ID, valid UTR/Ref ID (6–36 chars), AND explicit verification check
    const cleanUtr = upiUtrInput.trim().toUpperCase();
    return (
      upiConfig.upiConfigured &&
      /^[A-Z0-9_-]{6,36}$/.test(cleanUtr) &&
      upiVerifiedChecked
    );
  }, [
    activeOrder,
    completing,
    deliveryHandoverChecked,
    isOrderAlreadyPaid,
    paymentChoice,
    cashCollectedChecked,
    upiConfig.upiConfigured,
    upiUtrInput,
    upiVerifiedChecked,
  ]);

  async function handleCompleteDelivery() {
    if (!session || !activeOrder || completing) return;
    if (!deliveryHandoverChecked) {
      setCompleteError('আগে পণ্য গ্রাহকের হাতে ডেলিভারি দেওয়ার নিশ্চয়তা টিক দিন।');
      return;
    }
    if (!isOrderAlreadyPaid) {
      if (paymentChoice === 'CASH' && !cashCollectedChecked) {
        setCompleteError('নগদ টাকা বুঝে পাওয়ার নিশ্চয়তা টিক দিন।');
        return;
      }
      if (paymentChoice === 'UPI') {
        if (!upiConfig.upiConfigured) {
          setCompleteError(
            'Admin Settings-এ Merchant UPI ID সেট করা নেই। অনুগ্রহ করে নগদ (Cash) ব্যবহার করুন অথবা Admin-কে জানান।'
          );
          return;
        }
        const cleanUtr = upiUtrInput.trim().toUpperCase();
        if (!/^[A-Z0-9_-]{6,36}$/.test(cleanUtr)) {
          setCompleteError(
            'UPI পেমেন্ট যাচাই করতে সঠিক ৬–৩৬ অক্ষরের UTR / Transaction Reference ID লিখুন।'
          );
          return;
        }
        if (!upiVerifiedChecked) {
          setCompleteError(
            'মার্চেন্ট অ্যাপে UPI পেমেন্ট সফলভাবে জমা হওয়ার নিশ্চয়তা টিক দিন।'
          );
          return;
        }
      }
    }

    setCompleting(true);
    setCompleteError(null);
    try {
      const result = await completeDeliveryOrder(session, {
        orderNumber: activeOrder.orderNumber,
        paymentMode: isOrderAlreadyPaid ? 'PREPAID' : paymentChoice,
        paymentCollected: isOrderAlreadyPaid
          ? true
          : paymentChoice === 'CASH'
            ? cashCollectedChecked
            : upiVerifiedChecked,
        upiUtr:
          !isOrderAlreadyPaid && paymentChoice === 'UPI'
            ? upiUtrInput.trim().toUpperCase()
            : undefined,
        deliveryConfirmed: deliveryHandoverChecked,
        note: deliveryNote.trim() || undefined,
      });
      setCompletedResult(result);
    } catch (err) {
      if (err instanceof DeliveryPortalError && err.code === 'UNAUTHORIZED') {
        handleLockPortal();
        setPinError(err.message);
        return;
      }
      setCompleteError(
        err instanceof Error
          ? err.message
          : 'ডেলিভারি আপডেট করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setCompleting(false);
    }
  }

  function handleHeaderBack() {
    if (activeOrder || completedResult) {
      resetOrderWorkspace(false);
      return;
    }
    navigate('/');
  }

  // =========================================================================
  // RENDER: COMPACT GIFTKART DELIVERY HEADER (MATCHING REFERENCE IMAGE)
  // =========================================================================
  const renderDeliveryHeader = () => (
    <header className="sticky top-0 z-30 w-full border-b border-[#EFE8F7] bg-white">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-3 sm:px-4">
        <button
          type="button"
          onClick={handleHeaderBack}
          aria-label={activeOrder ? 'অর্ডার সার্চে ফিরুন' : 'হোমপেজে যান'}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#4A148C] transition-colors hover:bg-[#F5EEFC] active:scale-95"
        >
          <ArrowLeft className="h-5 w-5 stroke-[2.2]" />
        </button>

        {/* GiftKart Delivery Brand Logo Lockup */}
        <div className="flex items-center gap-1.5 select-none">
          <span className="text-[22px] font-black italic tracking-tight leading-none">
            <span className="text-[#350B63]">Gift</span>
            <span className="text-[#E91E63]">Kart</span>
          </span>
          <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#7B1FA2] to-[#8E24AA] px-2.5 py-0.5 text-[13px] font-bold italic leading-tight text-white shadow-xs">
            Delivery
          </span>
        </div>

        {/* Overflow Menu (Lock / Home) */}
        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="মেনু"
            aria-expanded={menuOpen}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#4A148C] transition-colors hover:bg-[#F5EEFC] active:scale-95"
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-48 overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white py-1.5 shadow-[0_14px_30px_-12px_rgba(74,20,140,0.28)]">
              {session && (
                <button
                  type="button"
                  onClick={handleLockPortal}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-[#4A148C] hover:bg-[#FAF5FF]"
                >
                  <Lock className="h-3.5 w-3.5 text-[#7B1FA2]" />
                  <span>পোর্টাল লক করুন</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/');
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-[#473761] hover:bg-[#FAF5FF]"
              >
                <Home className="h-3.5 w-3.5 text-[#7B5EA7]" />
                <span>মূল ওয়েবসাইট</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );

  // =========================================================================
  // RENDER: STEP 3 — DELIVERY COMPLETED RECEIPT
  // =========================================================================
  if (session && activeOrder && completedResult) {
    return (
      <div className="min-h-screen bg-[#FAF8FC] text-[#24133D]">
        {renderDeliveryHeader()}

        <main className="mx-auto max-w-md px-4 py-6 sm:py-10">
          <div className="overflow-hidden rounded-3xl border border-[#CBE4D8] bg-white shadow-[0_18px_40px_-20px_rgba(8,122,85,0.28)]">
            <div className="bg-gradient-to-r from-[#087A55] to-[#10A875] px-5 py-6 text-center text-white">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/20 ring-4 ring-white/25">
                <CheckCircle2 className="h-8 w-8 text-white" />
              </div>
              <h1 className="text-xl font-extrabold tracking-tight">
                ডেলিভারি সম্পন্ন হয়েছে
              </h1>
              <p className="mt-1 text-xs font-medium text-white/90">
                অর্ডার এবং পেমেন্ট তথ্য লাইভ ডাটাবেসে আপডেট হয়েছে
              </p>
            </div>

            <div className="space-y-3 p-5">
              <div className="flex items-center justify-between rounded-xl border border-[#EBD8FF] bg-[#FAF5FF] px-3.5 py-2.5">
                <span className="text-xs font-bold text-[#5D4482]">অর্ডার আইডি</span>
                <span className="text-sm font-extrabold text-[#6A1B9A]">
                  #{completedResult.orderNumber}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#E2ECE7] bg-[#F5F8F7] p-3">
                  <p className="text-[11px] font-semibold text-[#5E6E68]">
                    ডেলিভারি স্ট্যাটাস
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-extrabold text-[#087A55]">
                    <Check className="h-3.5 w-3.5" />
                    {completedResult.fulfillmentStatus}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2ECE7] bg-[#F5F8F7] p-3">
                  <p className="text-[11px] font-semibold text-[#5E6E68]">
                    পেমেন্ট স্ট্যাটাস
                  </p>
                  <p
                    className={`mt-1 text-xs font-extrabold ${
                      completedResult.paymentStatus === 'Paid'
                        ? 'text-[#087A55]'
                        : 'text-[#B45309]'
                    }`}
                  >
                    {completedResult.paymentStatus}
                    {completedResult.collectedAmountInr > 0
                      ? ` (${formatInr(completedResult.collectedAmountInr)})`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-[#EDE7F6] bg-white p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B5B84]">গ্রাহক</span>
                  <span className="font-bold text-[#24133D]">
                    {activeOrder.customer.fullName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B5B84]">পেমেন্ট মাধ্যম</span>
                  <span className="font-bold text-[#24133D]">
                    {completedResult.paymentMethod}
                  </span>
                </div>
                {completedResult.paymentReference && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B5B84]">রেফারেন্স / UTR</span>
                    <span className="font-mono text-[11px] font-bold text-[#6A1B9A]">
                      {completedResult.paymentReference}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B5B84]">সময়</span>
                  <span className="font-semibold text-[#473761]">
                    {formatDateTimeBn(completedResult.deliveredAt)}
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    resetOrderWorkspace(false);
                    setOrderQuery('');
                    setScannerOpen(true);
                  }}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#8E24AA] via-[#7B1FA2] to-[#6A1B9A] text-sm font-extrabold text-white shadow-[0_12px_24px_-12px_rgba(106,27,154,0.65)] transition-transform active:scale-[0.99]"
                >
                  <Scan className="h-4.5 w-4.5" />
                  <span>পরবর্তী অর্ডার স্ক্যান করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => resetOrderWorkspace(true)}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E1C4FA] text-sm font-extrabold text-[#4A148C] transition-colors hover:bg-[#D5B1F6] active:scale-[0.99]"
                >
                  <Search className="h-4 w-4" />
                  <span>অর্ডার খুঁজুন পেজে ফিরুন</span>
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // RENDER: STEP 2 — ORDER DETAILS, PAYMENT & DELIVERY CONFIRMATION
  // =========================================================================
  if (session && activeOrder) {
    const cleanPhone = activeOrder.customer.phone.replace(/[^\d+]/g, '');
    const fullAddress = formatAddressLines(activeOrder.customer);

    return (
      <div className="min-h-screen bg-[#FAF8FC] pb-10 text-[#24133D]">
        {renderDeliveryHeader()}

        {/* Order Status Summary Bar */}
        <div className="bg-gradient-to-r from-[#6A1B9A] via-[#7B1FA2] to-[#8E24AA] text-white shadow-xs">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-white/80">
                অর্ডার বিবরণ • স্ট্যাটাস
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="truncate text-base font-extrabold leading-tight sm:text-lg">
                  {activeOrder.orderNumber}
                </h1>
                <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {activeOrder.fulfillmentStatus}
                </span>
              </div>
            </div>

            <span
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                isOrderAlreadyPaid
                  ? 'bg-[#DCFCE7] text-[#0F6E43]'
                  : 'bg-[#FFF1F5] text-[#C81E56]'
              }`}
            >
              {isOrderAlreadyPaid ? 'Paid' : 'Unpaid'}
            </span>
          </div>
        </div>

        <main className="mx-auto max-w-4xl px-3.5 pt-4 sm:px-5 sm:pt-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
            {/* LEFT COLUMN: CUSTOMER INFO + ORDER INFO */}
            <div className="space-y-3.5 lg:col-span-6">
              {/* Customer Info Card */}
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_8px_22px_-16px_rgba(106,27,154,0.22)]">
                <div className="flex items-center gap-2 bg-[#F5ECFF] px-4 py-2.5 text-[#5B13B0]">
                  <User className="h-4 w-4 shrink-0" />
                  <h2 className="text-xs font-extrabold tracking-wide sm:text-sm">
                    গ্রাহকের তথ্য
                  </h2>
                </div>
                <div className="space-y-2.5 p-4 text-[13px]">
                  <div className="flex items-start gap-2.5">
                    <User className="mt-0.5 h-4 w-4 shrink-0 text-[#7B5EA7]" />
                    <p className="font-extrabold text-[#1F1235]">
                      {activeOrder.customer.fullName || 'গ্রাহক'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0 text-[#7B5EA7]" />
                      <span className="truncate font-bold text-[#2D1A4C]">
                        {activeOrder.customer.phone || '—'}
                      </span>
                    </div>
                    {cleanPhone && (
                      <a
                        href={`tel:${cleanPhone}`}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#E8F7F0] px-2.5 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#D5F0E3]"
                      >
                        <Phone className="h-3 w-3" />
                        <span>কল করুন</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#7B5EA7]" />
                    <p className="leading-relaxed font-medium text-[#473761]">
                      {fullAddress || 'ঠিকানা পাওয়া যায়নি'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Order Info Card */}
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_8px_22px_-16px_rgba(106,27,154,0.22)]">
                <div className="flex items-center justify-between bg-[#F5ECFF] px-4 py-2.5 text-[#5B13B0]">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 shrink-0" />
                    <h2 className="text-xs font-extrabold tracking-wide sm:text-sm">
                      অর্ডার তথ্য
                    </h2>
                  </div>
                  <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10.5px] font-extrabold text-[#5B13B0]">
                    {activeOrder.fulfillmentStatus}
                  </span>
                </div>

                <div className="space-y-3 p-4">
                  <div className="divide-y divide-[#F3ECFC]">
                    {activeOrder.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#EBD8FF] bg-[#FAF5FF]">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.productName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Package className="h-6 w-6 text-[#8B5CF6]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[13px] font-extrabold leading-snug text-[#1F1235]">
                            {item.productName}
                          </p>
                          <span className="mt-1 inline-block rounded-md bg-[#F4F0FA] px-2 py-0.5 text-[11px] font-bold text-[#5C4A78]">
                            Qty: {item.quantity}
                          </span>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-[#087A55]">
                          {formatInr(item.lineTotalInr || item.unitPriceInr * item.quantity)}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Payable Due Highlight Bar */}
                  <div className="flex items-center justify-between rounded-xl bg-gradient-to-r from-[#F3E8FF] to-[#FCE7F3] px-3.5 py-2.5">
                    <div>
                      <p className="text-xs font-extrabold text-[#5B13B0]">
                        {isOrderAlreadyPaid
                          ? 'মোট মূল্য (ইতিমধ্যে পরিশোধিত)'
                          : 'মোট পরিমাণ (পরিশোধযোগ্য)'}
                      </p>
                      <p className="text-[10.5px] font-semibold text-[#7A5B9B]">
                        {activeOrder.paymentMethod}
                      </p>
                    </div>
                    <p className="text-lg font-black text-[#6A1B9A]">
                      {isOrderAlreadyPaid
                        ? formatInr(activeOrder.grandTotalInr)
                        : formatInr(activeOrder.dueAmountInr)}
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN: PAYMENT COLLECTION + DELIVERY CONFIRMATION */}
            <div className="space-y-3.5 lg:col-span-6">
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_8px_22px_-16px_rgba(106,27,154,0.22)]">
                <div className="flex items-center gap-2 bg-[#F5ECFF] px-4 py-2.5 text-[#5B13B0]">
                  <Wallet className="h-4 w-4 shrink-0" />
                  <h2 className="text-xs font-extrabold tracking-wide sm:text-sm">
                    পেমেন্ট পদ্ধতি নির্বাচন করুন
                  </h2>
                </div>

                <div className="space-y-3 p-4">
                  {isOrderAlreadyPaid ? (
                    <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#087A55]" />
                        <div>
                          <p className="text-xs font-extrabold text-[#087A55]">
                            Prepaid অর্ডার — পেমেন্ট সম্পন্ন
                          </p>
                          <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#166534]">
                            এই অর্ডারের সম্পূর্ণ টাকা ({formatInr(activeOrder.grandTotalInr)}) আগে থেকেই পরিশোধিত। গ্রাহকের কাছ থেকে অতিরিক্ত টাকা নেওয়ার প্রয়োজন নেই।
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Payment Radio Options */}
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentChoice('CASH');
                            setCompleteError(null);
                          }}
                          className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                            paymentChoice === 'CASH'
                              ? 'border-[#10A875] bg-[#EDFBF4] shadow-[0_0_0_2px_rgba(16,168,117,0.16)]'
                              : 'border-[#E5DCF2] bg-white hover:border-[#C5A3F0]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                                paymentChoice === 'CASH'
                                  ? 'border-[#087A55]'
                                  : 'border-[#B6A7CE]'
                              }`}
                            >
                              {paymentChoice === 'CASH' && (
                                <span className="h-2.5 w-2.5 rounded-full bg-[#087A55]" />
                              )}
                            </span>
                            <Banknote className="h-5 w-5 text-[#087A55]" />
                            <span className="text-[13.5px] font-extrabold text-[#1F1235]">
                              নগদ (Cash)
                            </span>
                          </span>
                          <span className="text-xs font-extrabold text-[#087A55]">
                            {formatInr(activeOrder.dueAmountInr)}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPaymentChoice('UPI');
                            setCompleteError(null);
                          }}
                          className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                            paymentChoice === 'UPI'
                              ? 'border-[#7B1FA2] bg-[#F7F1FF] shadow-[0_0_0_2px_rgba(123,31,162,0.14)]'
                              : 'border-[#E5DCF2] bg-white hover:border-[#C5A3F0]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                                paymentChoice === 'UPI'
                                  ? 'border-[#7B1FA2]'
                                  : 'border-[#B6A7CE]'
                              }`}
                            >
                              {paymentChoice === 'UPI' && (
                                <span className="h-2.5 w-2.5 rounded-full bg-[#7B1FA2]" />
                              )}
                            </span>
                            <QrCode className="h-5 w-5 text-[#7B1FA2]" />
                            <span className="text-[13.5px] font-extrabold text-[#1F1235]">
                              UPI পেমেন্ট (QR কোড)
                            </span>
                          </span>
                          <span className="rounded-md bg-[#FAF5FF] px-2 py-0.5 text-[10.5px] font-bold text-[#7B1FA2]">
                            Dynamic QR
                          </span>
                        </button>
                      </div>

                      {/* CASH CONFIRMATION PANEL */}
                      {paymentChoice === 'CASH' && (
                        <div className="rounded-xl border border-[#CBE4D8] bg-[#F4FBF7] p-3">
                          <label className="flex cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={cashCollectedChecked}
                              onChange={(e) => {
                                setCashCollectedChecked(e.target.checked);
                                setCompleteError(null);
                              }}
                              className="mt-0.5 h-5 w-5 shrink-0 accent-[#087A55]"
                            />
                            <span className="text-xs font-bold leading-relaxed text-[#14532D]">
                              আমি গ্রাহকের কাছ থেকে সম্পূর্ণ নগদ{' '}
                              <span className="font-black">
                                {formatInr(activeOrder.dueAmountInr)}
                              </span>{' '}
                              হাতে বুঝে পেয়েছি।
                            </span>
                          </label>
                        </div>
                      )}

                      {/* UPI QR & MANUAL VERIFICATION PANEL */}
                      {paymentChoice === 'UPI' && (
                        <div className="space-y-3 rounded-xl border border-[#DEC9FA] bg-[#FAF6FF] p-3.5">
                          {!upiConfig.upiConfigured ? (
                            <div className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <p className="font-extrabold">
                                  Merchant UPI ID এখনো সেট করা হয়নি
                                </p>
                                <p className="mt-0.5 leading-relaxed">
                                  Admin Panel → Settings → Delivery Portal &amp; UPI QR থেকে Merchant UPI ID যুক্ত করলে এখানে অটোমেটিক QR কোড তৈরি হবে। আপাতত নগদ (Cash) নির্বাচন করুন।
                                </p>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-col items-center rounded-2xl border border-[#EBD8FF] bg-white p-3.5 text-center shadow-xs">
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#6A1B9A]">
                                  {upiConfig.upiPayeeName || 'GiftKart'} • UPI QR
                                </p>
                                {upiQrDataUrl ? (
                                  <img
                                    src={upiQrDataUrl}
                                    alt={`UPI QR for Order ${activeOrder.orderNumber}`}
                                    className="my-2 h-48 w-48 rounded-xl border border-[#F1E8FF] object-contain p-1"
                                  />
                                ) : (
                                  <div className="my-2 flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-[#D8B4FE] text-xs font-semibold text-[#6A1B9A]">
                                    {upiQrError || 'QR তৈরি হচ্ছে...'}
                                  </div>
                                )}
                                <p className="text-base font-black text-[#1F1235]">
                                  {formatInr(activeOrder.dueAmountInr)}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] font-bold text-[#6A1B9A]">
                                  {upiConfig.upiId}
                                </p>
                                <p className="mt-1 text-[10.5px] font-medium text-[#6B5B84]">
                                  GPay, PhonePe, Paytm বা যেকোনো UPI অ্যাপে স্ক্যান করুন
                                </p>
                              </div>

                              <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-semibold leading-relaxed text-[#92400E]">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                  QR তৈরি হলেই পেমেন্ট Paid হয় না। পেমেন্ট অ্যাপে সফল লেনদেন যাচাই করে নিচের ঘরে UTR / Transaction Reference ID লিখুন।
                                </span>
                              </div>

                              <div>
                                <label className="mb-1 block text-[11.5px] font-extrabold text-[#3B1E66]">
                                  যাচাইকৃত UPI UTR / Transaction Reference ID *
                                </label>
                                <input
                                  type="text"
                                  value={upiUtrInput}
                                  onChange={(e) => {
                                    setUpiUtrInput(
                                      e.target.value
                                        .replace(/[^a-zA-Z0-9_-]/g, '')
                                        .toUpperCase()
                                        .slice(0, 36)
                                    );
                                    setCompleteError(null);
                                  }}
                                  placeholder="যেমন: 432156789012"
                                  className="h-11 w-full rounded-xl border border-[#D4B8F7] bg-white px-3 font-mono text-sm font-bold text-[#1F1235] placeholder:font-sans placeholder:font-medium placeholder:text-[#9888B0] focus:border-[#7B1FA2] focus:outline-none"
                                />
                              </div>

                              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#EBD8FF] bg-white p-2.5">
                                <input
                                  type="checkbox"
                                  checked={upiVerifiedChecked}
                                  onChange={(e) => {
                                    setUpiVerifiedChecked(e.target.checked);
                                    setCompleteError(null);
                                  }}
                                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#7B1FA2]"
                                />
                                <span className="text-xs font-bold leading-relaxed text-[#2D115B]">
                                  আমি মার্চেন্ট অ্যাপে{' '}
                                  <span className="font-black">
                                    {formatInr(activeOrder.dueAmountInr)}
                                  </span>{' '}
                                  সফলভাবে জমা হয়েছে তা যাচাই করেছি।
                                </span>
                              </label>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {/* Separate Delivery Handover Confirmation */}
                  <div className="border-t border-[#F1E8FF] pt-3">
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F8FAF9] p-3">
                      <input
                        type="checkbox"
                        checked={deliveryHandoverChecked}
                        onChange={(e) => {
                          setDeliveryHandoverChecked(e.target.checked);
                          setCompleteError(null);
                        }}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-[#087A55]"
                      />
                      <span className="text-xs font-extrabold leading-relaxed text-[#172B25]">
                        আমি নিশ্চিত করছি যে, পণ্যটি গ্রাহকের হাতে সঠিকভাবে ডেলিভারি দিয়েছি।
                      </span>
                    </label>
                  </div>

                  {/* Optional short delivery note */}
                  <div>
                    <input
                      type="text"
                      maxLength={180}
                      value={deliveryNote}
                      onChange={(e) => setDeliveryNote(e.target.value)}
                      placeholder="ডেলিভারি নোট (ঐচ্ছিক, যেমন: গ্রাহক নিজে গ্রহণ করেছেন)"
                      className="h-10 w-full rounded-xl border border-[#E5DCF2] bg-[#FAF8FC] px-3 text-xs font-medium text-[#24133D] placeholder:text-[#8E7EA8] focus:border-[#7B1FA2] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {completeError && (
                    <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{completeError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!canSubmitCompletion}
                    onClick={() => void handleCompleteDelivery()}
                    className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0F7A4D] text-sm font-extrabold text-white shadow-[0_12px_24px_-12px_rgba(15,122,77,0.7)] transition-all hover:bg-[#0B6640] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#A6C4B6] disabled:shadow-none"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span>
                      {completing ? 'আপডেট হচ্ছে...' : 'ডেলিভারি সম্পন্ন করুন'}
                    </span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // RENDER: STEP 0 (COMPACT PIN GATE) & STEP 1 (MOBILE-FIRST SEARCH PAGE)
  // =========================================================================
  return (
    <div className="min-h-screen bg-white text-[#24133D] sm:bg-[#FAF8FC]">
      {renderDeliveryHeader()}

      <main className="mx-auto w-full max-w-[460px] px-4 pt-6 pb-10 sm:mt-6 sm:rounded-3xl sm:border sm:border-[#EFE7F8] sm:bg-white sm:p-7 sm:shadow-[0_16px_38px_-24px_rgba(74,20,140,0.22)]">
        {statusLoading ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#7B1FA2]" />
            <p className="mt-3 text-xs font-bold text-[#6B5F7D]">
              ডেলিভারি পোর্টাল প্রস্তুত হচ্ছে...
            </p>
          </div>
        ) : statusError ? (
          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4">
            <div className="flex items-start gap-2.5 text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="text-sm font-extrabold">সংযোগে সমস্যা হয়েছে</h2>
                <p className="mt-1 text-xs font-medium leading-relaxed">
                  {statusError}
                </p>
              </div>
            </div>
          </div>
        ) : portalStatus?.migrationMissing ? (
          <div className="rounded-2xl border border-[#EBD8FF] bg-[#FAF6FF] p-4">
            <div className="flex items-start gap-2.5 text-[#5B13B0]">
              <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#7B1FA2]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#24133D]">
                  ডেলিভারি পোর্টাল এখনো সক্রিয় করা হয়নি
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  স্টোর অ্যাডমিনকে{' '}
                  <span className="font-bold text-[#7B1FA2]">
                    Admin Panel → Settings → Delivery Portal &amp; UPI QR
                  </span>{' '}
                  থেকে একবার সেটআপ ও ডেলিভারি PIN চালু করতে হবে।
                </p>
              </div>
            </div>
          </div>
        ) : !portalStatus?.pinConfigured && !session ? (
          <div className="rounded-2xl border border-[#EBD8FF] bg-[#FAF6FF] p-4">
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#7B1FA2]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#24133D]">
                  ডেলিভারি পোর্টাল PIN সেট করা হয়নি
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  গ্রাহকের তথ্য সুরক্ষিত রাখতে ডেলিভারি পোর্টাল PIN চালু করা বাধ্যতামূলক। অনুগ্রহ করে Admin Panel → Settings → Delivery Portal &amp; UPI QR থেকে ৪–৮ সংখ্যার একটি Access PIN সেট করুন।
                </p>
              </div>
            </div>
          </div>
        ) : !portalStatus?.enabled && !session ? (
          <div className="rounded-2xl border border-[#EBD8FF] bg-[#FAF6FF] p-4">
            <div className="flex items-start gap-2.5 text-[#6A1B9A]">
              <Lock className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="text-sm font-extrabold">
                  ডেলিভারি পোর্টাল সাময়িকভাবে বন্ধ আছে
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  স্টোর অ্যাডমিন বর্তমানে Delivery Portal বন্ধ রেখেছেন। প্রয়োজনে অ্যাডমিনের সাথে যোগাযোগ করুন।
                </p>
              </div>
            </div>
          </div>
        ) : !session ? (
          /* STEP 0: COMPACT SECURE DELIVERY PARTNER PIN GATE */
          <form onSubmit={handleUnlockSubmit} className="space-y-4">
            <div>
              <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#7B1FA2]">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="text-[24px] font-extrabold tracking-tight text-[#24133D]">
                ডেলিভারি পিন যাচাই করুন
              </h1>
              <p className="mt-1 text-[13.5px] font-medium text-[#6B5F7D]">
                শুধুমাত্র অনুমোদিত ডেলিভারি পার্টনার অর্ডার খুঁজতে ও ডেলিভারি নিশ্চিত করতে পারবেন
              </p>
            </div>

            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setPinError(null);
                }}
                placeholder="৪–৮ সংখ্যার ডেলিভারি পিন লিখুন"
                className="h-[52px] w-full rounded-2xl border border-[#8E5AB8] bg-white pr-11 pl-4 text-base font-extrabold tracking-[0.22em] text-[#24133D] placeholder:tracking-normal placeholder:text-[13.5px] placeholder:font-medium placeholder:text-[#786D8A] focus:border-[#6A1B9A] focus:ring-2 focus:ring-[#7B1FA2]/15 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#7B1FA2] hover:bg-[#F3E8FF]"
              >
                {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {pinError && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pinSubmitting || pinInput.trim().length < 4}
              className="flex h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#8E24AA] via-[#7B1FA2] to-[#6A1B9A] text-[15px] font-extrabold text-white shadow-[0_12px_24px_-12px_rgba(106,27,154,0.72)] transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
            >
              <ShieldCheck className="h-5 w-5" />
              <span>{pinSubmitting ? 'যাচাই হচ্ছে...' : 'পোর্টাল আনলক করুন'}</span>
            </button>
          </form>
        ) : (
          /* STEP 1: COMPACT MOBILE-FIRST ORDER SEARCH PAGE (EXACT REFERENCE MATCH) */
          <div>
            {/* Title & Subtitle */}
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#24133D]">
              অর্ডার খুঁজুন
            </h1>
            <p className="mt-1.5 text-[14px] font-medium text-[#6B5F7D]">
              বারকোড/কিউআর স্ক্যান করুন বা অর্ডার আইডি লিখুন
            </p>

            {/* Primary CTA: Open Live Camera Barcode / QR Scanner */}
            <button
              type="button"
              disabled={searching}
              onClick={() => {
                setSearchError(null);
                setScannerOpen(true);
              }}
              className="mt-5 flex h-[58px] w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#9C27B0] via-[#7B1FA2] to-[#6A1B9A] px-4 text-[16px] font-extrabold text-white shadow-[0_12px_24px_-12px_rgba(106,27,154,0.75)] transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Scan className="h-6 w-6 shrink-0 stroke-[2.2]" />
              <span>বারকোড / কিউআর স্ক্যান করুন</span>
            </button>

            {/* Hairline Divider with "অথবা" */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#EAE3F2]" />
              <span className="rounded-full bg-[#F4EFFA] px-4 py-1 text-xs font-bold text-[#6B5F7D]">
                অথবা
              </span>
              <div className="h-px flex-1 bg-[#EAE3F2]" />
            </div>

            {/* Manual Order ID Search Form */}
            <form onSubmit={handleOrderSearch} className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-[#3B1760]" />
                <input
                  ref={searchInputRef}
                  id="delivery-order-id"
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  value={orderQuery}
                  onChange={(e) => {
                    setOrderQuery(e.target.value.toUpperCase());
                    setSearchError(null);
                  }}
                  placeholder="অর্ডার আইডি লিখুন (যেমন: GK-2026-0066)"
                  className="h-[52px] w-full rounded-2xl border border-[#8E5AB8] bg-white pr-10 pl-11 text-[14.5px] font-bold text-[#24133D] placeholder:font-medium placeholder:text-[#786D8A] focus:border-[#6A1B9A] focus:ring-2 focus:ring-[#7B1FA2]/15 focus:outline-none"
                />
                {orderQuery && (
                  <button
                    type="button"
                    aria-label="মুছুন"
                    onClick={() => {
                      setOrderQuery('');
                      setSearchError(null);
                      searchInputRef.current?.focus();
                    }}
                    className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#786D8A] hover:bg-[#F3E8FF] hover:text-[#4A148C]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {searchError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{searchError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={searching || !orderQuery.trim()}
                className="flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E1C4FA] text-[15.5px] font-extrabold text-[#4A148C] transition-colors hover:bg-[#D5B1F6] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {searching ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#4A148C]/30 border-t-[#4A148C]" />
                    <span>অর্ডার খোঁজা হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Search className="h-4.5 w-4.5 stroke-[2.3]" />
                    <span>অর্ডার খুঁজুন</span>
                  </>
                )}
              </button>
            </form>

            {/* Minimal Empty State (Zero Recent Orders / Stats / Large Hero Image) */}
            <div className="mt-10 pb-2 text-center">
              <EmptySearchParcelIcon />
              <h2 className="mt-3 text-[18px] font-extrabold tracking-tight text-[#24133D]">
                এখনো কোনো অর্ডার খোঁজা হয়নি
              </h2>
              <p className="mx-auto mt-1.5 max-w-[260px] text-[13px] font-medium leading-relaxed text-[#6B5F7D]">
                বারকোড/কিউআর স্ক্যান করুন অথবা অর্ডার আইডি লিখে খুঁজুন
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Live Camera Barcode & QR Scanner Overlay */}
      <DeliveryBarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={handleBarcodeScanned}
        onFallbackManual={() => {
          setScannerOpen(false);
          window.setTimeout(() => searchInputRef.current?.focus(), 60);
        }}
      />
    </div>
  );
}
