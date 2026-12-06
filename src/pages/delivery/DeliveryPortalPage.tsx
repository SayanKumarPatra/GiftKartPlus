import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  MapPin,
  Package,
  Phone,
  QrCode,
  ScanBarcode,
  Search,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { BRAND_ASSETS } from '../../config/appConfig';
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

const DELIVERY_HERO_IMAGE = '/assets/giftkart-delivery-boy.png';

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

export function DeliveryPortalPage() {
  const [statusLoading, setStatusLoading] = useState(true);
  const [portalStatus, setPortalStatus] = useState<DeliveryPortalStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Delivery session strictly in React state (never persisted to localStorage)
  const [session, setSession] = useState<DeliveryAuthSession | null>(null);
  const [upiConfig, setUpiConfig] = useState<DeliveryUpiConfig>({
    upiConfigured: false,
    upiId: '',
    upiPayeeName: 'GiftKart',
  });

  // PIN unlock state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Order search state
  const [orderQuery, setOrderQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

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

  useEffect(() => {
    document.title = 'GiftKart Delivery Portal';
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
    if (focusSearch) {
      setOrderQuery('');
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }

  function handleLockPortal() {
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
      window.setTimeout(() => searchInputRef.current?.focus(), 80);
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

  async function handleOrderSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!session || searching) return;
    const cleaned = orderQuery.trim().replace(/^#/, '').toUpperCase();
    if (!cleaned) {
      setSearchError('অনুগ্রহ করে সঠিক অর্ডার আইডি লিখুন (যেমন: GK-2026-0023)।');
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
          : 'অর্ডারটি খুঁজে পাওয়া যায়নি। অনুগ্রহ করে অর্ডার আইডি যাচাই করুন।'
      );
    } finally {
      setSearching(false);
    }
  }

  const canSubmitCompletion = useMemo(() => {
    if (!activeOrder || completing || !deliveryHandoverChecked) return false;
    if (isOrderAlreadyPaid) return true;
    if (paymentChoice === 'CASH') {
      return cashCollectedChecked;
    }
    // UPI: strictly require configured UPI ID, valid UTR/Ref ID (min 6 chars), AND explicit verification check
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

  // =========================================================================
  // RENDER: SHARED BRAND HEADER BAR
  // =========================================================================
  const renderBrandHeader = () => (
    <header className="w-full border-b border-[#EBD8FF]/80 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <img
            src={BRAND_ASSETS.logo}
            alt="GiftKart"
            referrerPolicy="no-referrer"
            className="h-9 w-auto object-contain sm:h-10"
          />
          <span className="hidden rounded-md bg-[#F3E8FF] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#6A11CB] sm:inline-flex">
            DELIVERY PORTAL
          </span>
        </div>

        {session ? (
          <button
            type="button"
            onClick={handleLockPortal}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#EBD8FF] bg-[#FAF5FF] px-3 text-xs font-bold text-[#6A11CB] transition-colors hover:bg-[#F3E8FF] active:scale-[0.98]"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>লক করুন</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5FF] px-2.5 py-1 text-[11px] font-bold text-[#6A11CB]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>সুরক্ষিত অ্যাক্সেস</span>
          </span>
        )}
      </div>
    </header>
  );

  // =========================================================================
  // RENDER: STEP 3 — DELIVERY COMPLETED RECEIPT
  // =========================================================================
  if (session && activeOrder && completedResult) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#F5ECFF] via-[#FAF6FF] to-white text-[#24133D]">
        {renderBrandHeader()}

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
                <span className="text-sm font-extrabold text-[#6A11CB]">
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
                    <span className="font-mono text-[11px] font-bold text-[#6A11CB]">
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

              <button
                type="button"
                onClick={() => resetOrderWorkspace(true)}
                className="mt-2 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#6A11CB] to-[#8E24AA] text-sm font-extrabold text-white shadow-[0_12px_24px_-12px_rgba(106,17,203,0.65)] transition-transform active:scale-[0.99]"
              >
                <Search className="h-4 w-4" />
                <span>পরবর্তী অর্ডার খুঁজুন</span>
              </button>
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
      <div className="min-h-screen bg-gradient-to-b from-[#F4EAFF] via-[#FAF6FF] to-white pb-10 text-[#24133D]">
        {renderBrandHeader()}

        {/* Purple Subheader Bar matching mobile delivery reference */}
        <div className="bg-gradient-to-r from-[#5B0EB5] via-[#6A11CB] to-[#8A2BE2] text-white shadow-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => resetOrderWorkspace(false)}
                aria-label="Back to Order Search"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold leading-tight sm:text-lg">
                  অর্ডার বিবরণ
                </h1>
                <p className="text-[11px] font-medium text-white/80">
                  {activeOrder.fulfillmentStatus}
                </p>
              </div>
            </div>

            <span className="shrink-0 rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-extrabold tracking-wide text-[#0F6E43] shadow-xs">
              {activeOrder.orderNumber}
            </span>
          </div>
        </div>

        <main className="mx-auto max-w-4xl px-3.5 pt-4 sm:px-5 sm:pt-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
            {/* LEFT COLUMN: CUSTOMER INFO + ORDER INFO */}
            <div className="space-y-3.5 lg:col-span-6">
              {/* Customer Info Card */}
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_10px_24px_-18px_rgba(106,17,203,0.28)]">
                <div className="flex items-center gap-2 bg-[#F3E8FF] px-4 py-2.5 text-[#5B13B0]">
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
                    <div className="flex items-center gap-2.5 min-w-0">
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
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_10px_24px_-18px_rgba(106,17,203,0.28)]">
                <div className="flex items-center justify-between bg-[#F3E8FF] px-4 py-2.5 text-[#5B13B0]">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 shrink-0" />
                    <h2 className="text-xs font-extrabold tracking-wide sm:text-sm">
                      অর্ডার তথ্য
                    </h2>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10.5px] font-extrabold ${
                      isOrderAlreadyPaid
                        ? 'bg-[#DCFCE7] text-[#0F6E43]'
                        : 'bg-[#FFF1F5] text-[#C81E56]'
                    }`}
                  >
                    {isOrderAlreadyPaid ? 'Paid' : 'Unpaid'}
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
                    <p className="text-lg font-black text-[#6A11CB]">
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
              <section className="overflow-hidden rounded-2xl border border-[#EBD8FF] bg-white shadow-[0_10px_24px_-18px_rgba(106,17,203,0.28)]">
                <div className="flex items-center gap-2 bg-[#F3E8FF] px-4 py-2.5 text-[#5B13B0]">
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
                              ? 'border-[#6A11CB] bg-[#F7F1FF] shadow-[0_0_0_2px_rgba(106,17,203,0.14)]'
                              : 'border-[#E5DCF2] bg-white hover:border-[#C5A3F0]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                                paymentChoice === 'UPI'
                                  ? 'border-[#6A11CB]'
                                  : 'border-[#B6A7CE]'
                              }`}
                            >
                              {paymentChoice === 'UPI' && (
                                <span className="h-2.5 w-2.5 rounded-full bg-[#6A11CB]" />
                              )}
                            </span>
                            <QrCode className="h-5 w-5 text-[#6A11CB]" />
                            <span className="text-[13.5px] font-extrabold text-[#1F1235]">
                              UPI পেমেন্ট (QR কোড)
                            </span>
                          </span>
                          <span className="rounded-md bg-[#FAF5FF] px-2 py-0.5 text-[10.5px] font-bold text-[#6A11CB]">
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

                      {/* UPI QR & MANUAL VERIFICATION PANEL (NEVER AUTO-MARKS PAID) */}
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
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#6A11CB]">
                                  {upiConfig.upiPayeeName || 'GiftKart'} • UPI QR
                                </p>
                                {upiQrDataUrl ? (
                                  <img
                                    src={upiQrDataUrl}
                                    alt={`UPI QR for Order ${activeOrder.orderNumber}`}
                                    className="my-2 h-48 w-48 rounded-xl border border-[#F1E8FF] object-contain p-1"
                                  />
                                ) : (
                                  <div className="my-2 flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-[#D8B4FE] text-xs font-semibold text-[#6A11CB]">
                                    {upiQrError || 'QR তৈরি হচ্ছে...'}
                                  </div>
                                )}
                                <p className="text-base font-black text-[#1F1235]">
                                  {formatInr(activeOrder.dueAmountInr)}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] font-bold text-[#6A11CB]">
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
                                  className="h-11 w-full rounded-xl border border-[#D4B8F7] bg-white px-3 font-mono text-sm font-bold text-[#1F1235] placeholder:font-sans placeholder:font-medium placeholder:text-[#9888B0] focus:border-[#6A11CB] focus:outline-none"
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
                                  className="mt-0.5 h-5 w-5 shrink-0 accent-[#6A11CB]"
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
                      className="h-10 w-full rounded-xl border border-[#E5DCF2] bg-[#FAF8FC] px-3 text-xs font-medium text-[#24133D] placeholder:text-[#8E7EA8] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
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
  // RENDER: STEP 0 (PIN GATE) & STEP 1 (ORDER SEARCH SCREEN)
  // =========================================================================
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F4E9FF] via-[#FBF7FF] to-white text-[#24133D]">
      {renderBrandHeader()}

      <main className="mx-auto max-w-4xl px-4 py-5 sm:py-8">
        <div className="mx-auto max-w-md lg:grid lg:max-w-4xl lg:grid-cols-12 lg:items-center lg:gap-8">
          {/* HERO SECTION WITH TRANSPARENT 3D DELIVERY BOY ILLUSTRATION */}
          <section className="flex flex-col items-center text-center lg:col-span-6">
            <div className="relative flex w-full max-w-[330px] items-center justify-center rounded-3xl bg-[radial-gradient(circle_at_50%_55%,rgba(235,216,255,0.68)_0%,rgba(255,255,255,0)_72%)] px-2 pt-1 pb-2 sm:max-w-[380px]">
              <img
                src={DELIVERY_HERO_IMAGE}
                alt="GiftKart Delivery Partner with Scooter and Gift Box"
                referrerPolicy="no-referrer"
                className="h-auto w-full max-w-[300px] object-contain drop-shadow-[0_14px_22px_rgba(106,17,203,0.16)] sm:max-w-[350px]"
              />
            </div>

            <h1 className="mt-1 text-[26px] font-black tracking-tight text-[#4A0D99] sm:text-3xl">
              GiftKart Delivery
            </h1>
            <p className="mt-1 text-sm font-semibold text-[#5C4A78]">
              অর্ডার যাচাই ও ডেলিভারি নিশ্চিত করুন
            </p>
          </section>

          {/* ACTION CARD: PIN GATE OR ORDER SEARCH */}
          <section className="mt-4 space-y-3.5 lg:col-span-6 lg:mt-0">
            {statusLoading ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-[#EBD8FF] bg-white px-5 py-10 text-center shadow-[0_14px_30px_-20px_rgba(106,17,203,0.3)]">
                <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
                <p className="mt-3 text-xs font-bold text-[#6B5B84]">
                  ডেলিভারি পোর্টাল প্রস্তুত হচ্ছে...
                </p>
              </div>
            ) : statusError ? (
              <div className="rounded-3xl border border-[#FECACA] bg-white p-5 shadow-sm">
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
              <div className="rounded-3xl border border-[#EBD8FF] bg-white p-5 shadow-[0_14px_30px_-20px_rgba(106,17,203,0.3)]">
                <div className="flex items-start gap-2.5 text-[#5B13B0]">
                  <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#6A11CB]" />
                  <div>
                    <h2 className="text-sm font-extrabold text-[#2D115B]">
                      ডেলিভারি পোর্টাল এখনো সক্রিয় করা হয়নি
                    </h2>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                      স্টোর অ্যাডমিনকে{' '}
                      <span className="font-bold text-[#6A11CB]">
                        Admin Panel → Settings → Delivery Portal &amp; UPI QR
                      </span>{' '}
                      থেকে একবার সেটআপ ও ডেলিভারি PIN চালু করতে হবে। চালু হলেই এই পেজ থেকে অর্ডার যাচাই ও ডেলিভারি সম্পন্ন করা যাবে।
                    </p>
                  </div>
                </div>
              </div>
            ) : !portalStatus?.pinConfigured && !session ? (
              <div className="rounded-3xl border border-[#EBD8FF] bg-white p-5 shadow-[0_14px_30px_-20px_rgba(106,17,203,0.3)]">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#6A11CB]" />
                  <div>
                    <h2 className="text-sm font-extrabold text-[#2D115B]">
                      ডেলিভারি পোর্টাল PIN সেট করা হয়নি
                    </h2>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                      গ্রাহকের তথ্য সুরক্ষিত রাখতে ডেলিভারি পোর্টাল PIN চালু করা বাধ্যতামূলক। অনুগ্রহ করে Admin Panel → Settings → Delivery Portal &amp; UPI QR থেকে ৪–৮ সংখ্যার একটি Access PIN সেট করুন।
                    </p>
                  </div>
                </div>
              </div>
            ) : !portalStatus?.enabled && !session ? (
              <div className="rounded-3xl border border-[#EBD8FF] bg-white p-5 shadow-sm">
                <div className="flex items-start gap-2.5 text-[#6A11CB]">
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
              /* STEP 0: SECURE DELIVERY PARTNER PIN UNLOCK CARD */
              <form
                onSubmit={handleUnlockSubmit}
                className="rounded-3xl border border-[#EBD8FF] bg-white p-5 shadow-[0_18px_36px_-22px_rgba(106,17,203,0.38)]"
              >
                <div className="mb-3.5 flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E8FF] text-[#6A11CB]">
                    <KeyRound className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-extrabold text-[#24133D]">
                      ডেলিভারি পিন যাচাই করুন
                    </h2>
                    <p className="text-[11px] font-semibold text-[#6B5B84]">
                      শুধুমাত্র অনুমোদিত ডেলিভারি পার্টনারদের জন্য
                    </p>
                  </div>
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
                    className="h-12 w-full rounded-2xl border border-[#D8C2F4] bg-[#FAF8FC] pr-11 pl-4 text-base font-extrabold tracking-[0.22em] text-[#24133D] placeholder:tracking-normal placeholder:text-xs placeholder:font-semibold placeholder:text-[#8E7EA8] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#6A11CB] hover:bg-[#F3E8FF]"
                  >
                    {showPin ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {pinError && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{pinError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={pinSubmitting || pinInput.trim().length < 4}
                  className="mt-3.5 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#6A11CB] via-[#7E1AD9] to-[#FF4D8D] text-sm font-extrabold text-white shadow-[0_14px_26px_-14px_rgba(106,17,203,0.75)] transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <ShieldCheck className="h-4.5 w-4.5" />
                  <span>{pinSubmitting ? 'যাচাই হচ্ছে...' : 'পোর্টাল আনলক করুন'}</span>
                </button>
              </form>
            ) : (
              /* STEP 1: ORDER ID SEARCH CARD (MATCHING ATTACHED REFERENCE) */
              <>
                <form
                  onSubmit={handleOrderSearch}
                  className="rounded-3xl border border-[#EBD8FF] bg-white p-5 shadow-[0_18px_36px_-22px_rgba(106,17,203,0.38)]"
                >
                  <div className="mb-3 flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E8FF] text-[#6A11CB]">
                      <ScanBarcode className="h-5 w-5" />
                    </span>
                    <label
                      htmlFor="delivery-order-id"
                      className="text-base font-extrabold text-[#1F1235]"
                    >
                      অর্ডার আইডি লিখুন
                    </label>
                  </div>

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
                    placeholder="GK-2026-0023"
                    className="h-12 w-full rounded-2xl border border-[#D8C2F4] bg-[#FAF8FC] px-4 text-base font-bold text-[#1F1235] placeholder:font-medium placeholder:text-[#9888B0] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                  />

                  {searchError && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{searchError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={searching || !orderQuery.trim()}
                    className="mt-3.5 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#6A11CB] to-[#8C1FE0] text-[15px] font-extrabold text-white shadow-[0_14px_26px_-14px_rgba(106,17,203,0.78)] transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <Search className="h-4.5 w-4.5" />
                    <span>{searching ? 'খোঁজা হচ্ছে...' : 'অর্ডার সার্চ করুন'}</span>
                  </button>
                </form>

                {/* Hint strip */}
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#EBD8FF] bg-white/90 px-4 py-3 text-xs font-semibold text-[#5C4A78] shadow-xs">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6A11CB]" />
                  <span>
                    অর্ডার আইডি প্যাকেটের গায়ে বা WhatsApp-এ দেওয়া আছে।
                  </span>
                </div>
              </>
            )}
          </section>
        </div>

        {/* 3-Step Visual Delivery Workflow Strip */}
        <section className="mx-auto mt-6 max-w-md rounded-3xl border border-[#EBD8FF]/80 bg-gradient-to-r from-[#F6EEFF] via-[#FCF9FF] to-[#FFF0F6] px-4 py-4 lg:mt-10 lg:max-w-3xl">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="flex flex-col items-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#6A11CB] shadow-sm ring-1 ring-[#EBD8FF]">
                <Search className="h-4.5 w-4.5" />
              </span>
              <p className="mt-2 text-[11px] font-extrabold leading-tight text-[#2D115B] sm:text-xs">
                ১. অর্ডার খুঁজুন
              </p>
            </div>
            <div className="flex flex-col items-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#6A11CB] shadow-sm ring-1 ring-[#EBD8FF]">
                <Package className="h-4.5 w-4.5" />
              </span>
              <p className="mt-2 text-[11px] font-extrabold leading-tight text-[#2D115B] sm:text-xs">
                ২. ডেলিভারি দিন
              </p>
            </div>
            <div className="flex flex-col items-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0F7A4D] text-white shadow-sm">
                <Check className="h-4.5 w-4.5" />
              </span>
              <p className="mt-2 text-[11px] font-extrabold leading-tight text-[#2D115B] sm:text-xs">
                ৩. পেমেন্ট নিশ্চিত করুন
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
