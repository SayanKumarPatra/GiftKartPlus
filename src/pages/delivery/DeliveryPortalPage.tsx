import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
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
  Settings,
  ShieldCheck,
  Truck,
  User,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { BRAND_ASSETS } from '../../config/appConfig';
import { extractOrderReferenceFromScan } from '../../utils/orderBarcode';

const LazyDeliveryBarcodeScannerModal = lazyWithRetry(() =>
  import('../../components/delivery/DeliveryBarcodeScannerModal').then((m) => ({
    default: m.DeliveryBarcodeScannerModal,
  }))
);

const LazyMobileOrderSuccessLottie = lazyWithRetry(() =>
  import('../../components/storefront/MobileOrderSuccessLottie').then((m) => ({
    default: m.MobileOrderSuccessLottie,
  }))
);
import {
  loadDeliveryScanSoundEnabled,
  playScanSuccessBeep,
  saveDeliveryScanSoundEnabled,
  unlockScannerAudio,
} from '../../utils/deliveryScannerSound';
import {
  playMobileOrderSuccessSound,
  preloadMobileOrderSuccessAssets,
  primeMobileOrderSuccessSound,
} from '../../utils/orderSuccessSound';
import {
  DELIVERY_COPY,
  loadDeliveryLanguage,
  localizeDeliveryPortalError,
  saveDeliveryLanguage,
  type DeliveryLanguage,
} from '../../utils/deliveryI18n';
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
import {
  setSupabaseRealtimeScope,
  subscribeOrderSyncSignal,
} from '../../services/supabase/supabaseRealtime';
import { isSupabaseConfigured } from '../../lib/supabase';

type DeliveryView =
  | 'login'
  | 'search'
  | 'order_details'
  | 'delivery_confirm'
  | 'payment_confirm'
  | 'completed'
  | 'settings';

type PaymentChoice = 'CASH' | 'UPI';

const DELIVERY_SCOOTER_IMAGE = '/assets/giftkart-delivery-scooter.webp';

/** Unified GiftKart Delivery Portal Button Styles (matching Button Design Reference) */
const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#9C1B86] font-bold text-white transition-colors hover:bg-[#841471] active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY_BTN =
  'inline-flex items-center justify-center gap-2 rounded-xl border-[1.75px] border-[#9C1B86] bg-white font-bold text-[#9C1B86] transition-colors hover:bg-[#FDF2FA] active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';

function formatInr(amount: number): string {
  return `₹${Math.round(Math.max(0, Number(amount) || 0)).toLocaleString('en-IN')}`;
}

function formatDateTimeLocale(iso: string, lang: DeliveryLanguage): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(lang === 'bn' ? 'bn-IN' : 'en-IN', {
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
  const navigate = useNavigate();

  // Persistent Language Preference (English default, instant switch with zero reload)
  const [language, setLanguage] = useState<DeliveryLanguage>(() => loadDeliveryLanguage());
  const copy = DELIVERY_COPY[language];

  // Persistent Barcode Scanner POS Sound Preference (ON by default)
  const [scanSoundEnabled, setScanSoundEnabled] = useState<boolean>(() =>
    loadDeliveryScanSoundEnabled()
  );

  // Navigation state across the 7-page Delivery Portal flow
  const [view, setView] = useState<DeliveryView>('login');
  const [returnViewFromSettings, setReturnViewFromSettings] =
    useState<DeliveryView>('login');

  // Portal availability state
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

  // Page 1: PIN login state
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Page 2 & 3: Order search & bottom-sheet scanner state
  const [orderQuery, setOrderQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Page 4, 5 & 6: Order details, delivery confirmation & payment confirmation state
  const [activeOrder, setActiveOrder] = useState<DeliveryOrderSummary | null>(null);
  const [deliveryHandoverChecked, setDeliveryHandoverChecked] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('CASH');
  const [cashCollectedChecked, setCashCollectedChecked] = useState(false);
  const [upiUtrInput, setUpiUtrInput] = useState('');
  const [upiVerifiedChecked, setUpiVerifiedChecked] = useState(false);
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

  const deliveryLangClass =
    language === 'bn'
      ? 'delivery-portal-root delivery-lang-bn'
      : 'delivery-portal-root delivery-lang-en';

  // Keep document title, html lang attribute, and Tiro Bangla font state synchronized
  useEffect(() => {
    document.title = copy.pageTitle;
  }, [copy.pageTitle]);

  useEffect(() => {
    const htmlEl = document.documentElement;
    const prevLang = htmlEl.lang;
    const hadLangBn = htmlEl.classList.contains('lang-bn');

    htmlEl.lang = language;
    if (language === 'bn') {
      htmlEl.classList.add('lang-bn');
      if (typeof document !== 'undefined' && 'fonts' in document) {
        void document.fonts.load('400 16px "Tiro Bangla"').catch(() => {
          // Fallback silently if Font Loading API is unavailable
        });
      }
    } else {
      htmlEl.classList.remove('lang-bn');
    }

    return () => {
      htmlEl.lang = prevLang || 'en';
      if (hadLangBn) {
        htmlEl.classList.add('lang-bn');
      } else {
        htmlEl.classList.remove('lang-bn');
      }
    };
  }, [language]);

  // Fetch initial Delivery Portal availability
  useEffect(() => {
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
            err instanceof Error ? err.message : copy.connectionErrorFallback
          );
        }
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Preload reused main-site Green Checkmark Lottie JSON & Confirmation MP3 before delivery completion
  useEffect(() => {
    if (view === 'delivery_confirm' || view === 'payment_confirm') {
      preloadMobileOrderSuccessAssets({ ignoreViewportCheck: true });
    }
  }, [view]);

  // Isolated Delivery Portal Realtime scope: active ONLY while unlocked via valid PIN
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    setSupabaseRealtimeScope(session ? 'delivery' : 'none');
    return () => {
      setSupabaseRealtimeScope('none');
    };
  }, [session]);

  // Silently synchronize the currently opened Delivery order whenever Admin or another
  // Delivery device updates its status, address, or payment (guarded by sequence & PIN auth)
  const deliverySyncSeqRef = useRef(0);
  const activeOrderNumberRef = useRef<string | null>(null);
  activeOrderNumberRef.current = activeOrder?.orderNumber?.trim().toUpperCase() || null;
  const viewRef = useRef<DeliveryView>(view);
  viewRef.current = view;
  const completingRef = useRef<boolean>(completing);
  completingRef.current = completing;

  useEffect(() => {
    if (!session) return;
    let disposed = false;

    const refreshActiveDeliveryOrder = async (signalOrderNumber?: string) => {
      const currentOrderNumber = activeOrderNumberRef.current;
      if (!currentOrderNumber || completingRef.current) return;
      if (
        viewRef.current !== 'order_details' &&
        viewRef.current !== 'delivery_confirm' &&
        viewRef.current !== 'payment_confirm'
      ) {
        return;
      }
      if (
        signalOrderNumber &&
        signalOrderNumber.trim().toUpperCase() !== currentOrderNumber
      ) {
        return;
      }

      const seq = ++deliverySyncSeqRef.current;
      try {
        const res = await lookupDeliveryOrder(session, currentOrderNumber);
        if (disposed || seq !== deliverySyncSeqRef.current) return;
        if (activeOrderNumberRef.current !== currentOrderNumber) return;

        setActiveOrder(res.order);
        setUpiConfig(res.upiConfig);

        const nextLower = (res.order.fulfillmentStatus || '').trim().toLowerCase();
        const nowLocked =
          nextLower === 'delivered' ||
          nextLower === 'completed' ||
          nextLower === 'cancelled' ||
          nextLower === 'canceled' ||
          nextLower === 'returned' ||
          nextLower === 'refunded';

        if (
          nowLocked &&
          (viewRef.current === 'delivery_confirm' ||
            viewRef.current === 'payment_confirm')
        ) {
          setCompleteError(null);
          setView('order_details');
        }
      } catch (err) {
        if (disposed || seq !== deliverySyncSeqRef.current) return;
        if (err instanceof DeliveryPortalError && err.code === 'UNAUTHORIZED') {
          handleLockPortal();
        }
      }
    };

    const unsubscribeSignal = subscribeOrderSyncSignal((signal) => {
      void refreshActiveDeliveryOrder(signal.orderNumber);
    });

    // Local Express SSE fallback when running without Supabase
    let expressEs: EventSource | null = null;
    if (session.mode === 'express' && typeof EventSource !== 'undefined') {
      try {
        expressEs = new EventSource('/api/store/events');
        expressEs.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data) as {
              type?: string;
              topics?: string[];
            };
            if (
              parsed.type === 'store:updated' &&
              (!parsed.topics ||
                parsed.topics.includes('orders') ||
                parsed.topics.includes('all'))
            ) {
              void refreshActiveDeliveryOrder();
            }
          } catch {
            // Ignore malformed SSE frames
          }
        };
      } catch {
        expressEs = null;
      }
    }

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void refreshActiveDeliveryOrder();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      disposed = true;
      unsubscribeSignal();
      if (expressEs) {
        expressEs.close();
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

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

  const orderStatusLower = (activeOrder?.fulfillmentStatus || '').trim().toLowerCase();
  const isOrderAlreadyDelivered =
    orderStatusLower === 'delivered' || orderStatusLower === 'completed';
  const isOrderNotDeliverable =
    orderStatusLower === 'cancelled' ||
    orderStatusLower === 'canceled' ||
    orderStatusLower === 'returned' ||
    orderStatusLower === 'refunded';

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

  // Generate Dynamic UPI QR Code whenever UPI is selected on Payment Confirmation page
  useEffect(() => {
    let cancelled = false;
    if (view !== 'payment_confirm' || paymentChoice !== 'UPI' || !upiPaymentUri) {
      setUpiQrDataUrl(null);
      setUpiQrError(null);
      return;
    }

    void import('qrcode')
      .then((mod) =>
        mod.default.toDataURL(upiPaymentUri, {
          width: 260,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#2D115B',
            light: '#FFFFFF',
          },
        })
      )
      .then((url) => {
        if (!cancelled) {
          setUpiQrDataUrl(url);
          setUpiQrError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpiQrDataUrl(null);
          setUpiQrError(copy.upiQrError);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [view, paymentChoice, upiPaymentUri, copy.upiQrError]);

  function handleLanguageChange(nextLang: DeliveryLanguage) {
    setLanguage(nextLang);
    saveDeliveryLanguage(nextLang);
    // Clear stale localized errors so UI immediately reflects the newly chosen language
    setPinError(null);
    setSearchError(null);
    setCompleteError(null);
  }

  function handleScanSoundToggle(nextEnabled: boolean) {
    setScanSoundEnabled(nextEnabled);
    saveDeliveryScanSoundEnabled(nextEnabled);
    if (nextEnabled) {
      unlockScannerAudio();
      playScanSuccessBeep({ enabled: true, force: true });
    }
  }

  function openSettingsPage() {
    setMenuOpen(false);
    setScannerOpen(false);
    if (view !== 'settings') {
      setReturnViewFromSettings(view);
      setView('settings');
    }
  }

  function closeSettingsPage() {
    if (!session) {
      setView('login');
      return;
    }
    const target =
      returnViewFromSettings === 'settings' || returnViewFromSettings === 'login'
        ? 'search'
        : returnViewFromSettings;
    if (
      (target === 'order_details' ||
        target === 'delivery_confirm' ||
        target === 'payment_confirm') &&
      !activeOrder
    ) {
      setView('search');
      return;
    }
    if (target === 'completed' && !completedResult) {
      setView('search');
      return;
    }
    setView(target);
  }

  function resetToOrderSearch(options?: { clearQuery?: boolean; openScanner?: boolean }) {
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
    setView(session ? 'search' : 'login');
    if (options?.clearQuery) {
      setOrderQuery('');
    }
    if (options?.openScanner) {
      unlockScannerAudio();
      window.setTimeout(() => setScannerOpen(true), 40);
    } else if (options?.clearQuery) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }

  function handleLockPortal() {
    setScannerOpen(false);
    setMenuOpen(false);
    setSession(null);
    setPinInput('');
    setPinError(null);
    setActiveOrder(null);
    setCompletedResult(null);
    setOrderQuery('');
    setSearchError(null);
    setCompleteError(null);
    setView('login');
    // Language preference intentionally remains persisted across logout & re-login!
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
      setView('search');
    } catch (err) {
      setPinError(localizeDeliveryPortalError(err, language, copy.pinInvalidFallback));
    } finally {
      setPinSubmitting(false);
    }
  }

  async function runOrderLookup(rawOrderId: string) {
    if (!session || searching) return;
    const cleaned = rawOrderId.trim().replace(/^#/, '').toUpperCase();
    if (!cleaned) {
      setSearchError(copy.enterValidOrderId);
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
      setView('order_details');
    } catch (err) {
      if (err instanceof DeliveryPortalError && err.code === 'UNAUTHORIZED') {
        handleLockPortal();
        setPinError(localizeDeliveryPortalError(err, language, copy.pinInvalidFallback));
        return;
      }
      setSearchError(
        localizeDeliveryPortalError(err, language, copy.orderNotFoundFallback)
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
    const parsed = extractOrderReferenceFromScan(rawValue, language);
    if (!parsed.ok) {
      setSearchError(parsed.error);
      return;
    }
    setOrderQuery(parsed.orderNumber);
    setSearchError(null);
    void runOrderLookup(parsed.orderNumber);
  }

  const canSubmitPaymentAndDelivery = useMemo(() => {
    if (!activeOrder || completing || !deliveryHandoverChecked) return false;
    if (isOrderAlreadyPaid) return true;
    if (paymentChoice === 'CASH') {
      return cashCollectedChecked;
    }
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
      setCompleteError(copy.handoverRequiredError);
      return;
    }
    if (!isOrderAlreadyPaid) {
      if (paymentChoice === 'CASH' && !cashCollectedChecked) {
        setCompleteError(copy.cashRequiredError);
        return;
      }
      if (paymentChoice === 'UPI') {
        if (!upiConfig.upiConfigured) {
          setCompleteError(copy.upiNotConfiguredError);
          return;
        }
        const cleanUtr = upiUtrInput.trim().toUpperCase();
        if (!/^[A-Z0-9_-]{6,36}$/.test(cleanUtr)) {
          setCompleteError(copy.upiUtrInvalidError);
          return;
        }
        if (!upiVerifiedChecked) {
          setCompleteError(copy.upiVerifiedRequiredError);
          return;
        }
      }
    }

    // Unlock mobile/PWA audio synchronously during the user click gesture before async API call
    if (scanSoundEnabled) {
      primeMobileOrderSuccessSound({ ignoreViewportCheck: true });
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
      setView('completed');
      if (scanSoundEnabled) {
        void playMobileOrderSuccessSound(`delivery:${result.orderNumber}`, {
          ignoreViewportCheck: true,
        });
      }
    } catch (err) {
      if (err instanceof DeliveryPortalError && err.code === 'UNAUTHORIZED') {
        handleLockPortal();
        setPinError(localizeDeliveryPortalError(err, language, copy.pinInvalidFallback));
        return;
      }
      setCompleteError(
        localizeDeliveryPortalError(err, language, copy.completeGenericError)
      );
    } finally {
      setCompleting(false);
    }
  }

  function handleHeaderBack() {
    setMenuOpen(false);
    switch (view) {
      case 'settings':
        closeSettingsPage();
        return;
      case 'payment_confirm':
        setCompleteError(null);
        setView('delivery_confirm');
        return;
      case 'delivery_confirm':
        setCompleteError(null);
        setView('order_details');
        return;
      case 'order_details':
      case 'completed':
        resetToOrderSearch({ clearQuery: false });
        return;
      case 'search':
      case 'login':
      default:
        navigate('/');
        return;
    }
  }

  // =========================================================================
  // SHARED HEADER (Official Original GiftKart Logo + Delivery Pill + Settings)
  // =========================================================================
  const renderDeliveryHeader = () => (
    <header className="sticky top-0 z-30 w-full border-b border-[#EFE7F8] bg-white">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-3 sm:px-5 lg:h-16 lg:max-w-5xl lg:px-6">
        <button
          type="button"
          onClick={handleHeaderBack}
          aria-label={copy.backLabel}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#4A148C] transition-colors hover:bg-[#F7F1FC] active:scale-95"
        >
          <ArrowLeft className="h-5 w-5 stroke-[2.2]" />
        </button>

        {/* Original Official GiftKart Logo + Delivery Pill Badge */}
        <div className="flex items-center gap-2 select-none">
          <img
            src={BRAND_ASSETS.logo}
            alt="GiftKart"
            referrerPolicy="no-referrer"
            className="h-8 w-auto object-contain sm:h-9"
          />
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#6A11CB] to-[#B81D84] px-2.5 py-0.5 text-[11.5px] font-bold tracking-wide text-white">
            <Truck className="h-3.5 w-3.5 shrink-0" />
            <span>{copy.brandBadge}</span>
          </span>
        </div>

        {/* Right Controls: Direct Settings Button + Compact Overflow Menu */}
        <div ref={menuContainerRef} className="relative flex items-center gap-0.5">
          {view !== 'settings' && (
            <button
              type="button"
              onClick={openSettingsPage}
              aria-label={copy.settingsLabel}
              title={copy.settingsLabel}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#4A148C] transition-colors hover:bg-[#F7F1FC] active:scale-95"
            >
              <Settings className="h-[18px] w-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={copy.menuLabel}
            aria-expanded={menuOpen}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#4A148C] transition-colors hover:bg-[#F7F1FC] active:scale-95"
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          {menuOpen && (
            <div className="absolute top-11 right-0 w-52 overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white py-1.5 shadow-[0_14px_30px_-14px_rgba(74,20,140,0.28)]">
              <button
                type="button"
                onClick={openSettingsPage}
                className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-[#24133D] hover:bg-[#FAF5FF]"
              >
                <Globe className="h-3.5 w-3.5 text-[#9C1B86]" />
                <span>{copy.settingsLabel}</span>
              </button>
              {session && (
                <button
                  type="button"
                  onClick={handleLockPortal}
                  className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-[#9C1B86] hover:bg-[#FDF2FA]"
                >
                  <Lock className="h-3.5 w-3.5 text-[#9C1B86]" />
                  <span>{copy.lockPortal}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/');
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-[#5C4A78] hover:bg-[#FAF5FF]"
              >
                <Home className="h-3.5 w-3.5 text-[#7B5EA7]" />
                <span>{copy.storeHome}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );

  // =========================================================================
  // SHARED 3-STEP FLOW INDICATOR (Order Details → Delivery → Payment)
  // =========================================================================
  const renderFlowStepper = (activeStep: 1 | 2 | 3) => {
    const steps = isOrderAlreadyPaid
      ? [
          { num: 1 as const, label: copy.stepDetails },
          { num: 2 as const, label: copy.stepDelivery },
        ]
      : [
          { num: 1 as const, label: copy.stepDetails },
          { num: 2 as const, label: copy.stepDelivery },
          { num: 3 as const, label: copy.stepPayment },
        ];

    return (
      <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-[#EFE7F8] bg-white px-3.5 py-2.5">
        {steps.map((step, index) => {
          const isDone = activeStep > step.num;
          const isCurrent = activeStep === step.num;
          return (
            <React.Fragment key={step.num}>
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
                    isDone
                      ? 'bg-[#087A55] text-white'
                      : isCurrent
                        ? 'bg-[#9C1B86] text-white'
                        : 'bg-[#F3ECFA] text-[#7D6C94]'
                  }`}
                >
                  {isDone ? <Check className="h-3.5 w-3.5 stroke-[2.6]" /> : step.num}
                </span>
                <span
                  className={`truncate text-xs font-bold ${
                    isCurrent
                      ? 'text-[#24133D]'
                      : isDone
                        ? 'text-[#087A55]'
                        : 'text-[#84759A]'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div
                  className={`h-[2px] flex-1 rounded-full ${
                    activeStep > step.num ? 'bg-[#087A55]' : 'bg-[#EAE0F6]'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  // =========================================================================
  // PAGE 7: SETTINGS PAGE (COMPACT, CLEAN & ESSENTIAL-ONLY)
  // =========================================================================
  if (view === 'settings') {
    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-[#FAF8FC] text-[#24133D]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-[440px] px-4 py-4 sm:py-6 lg:max-w-xl lg:px-6 lg:py-8">
          <h1 className="mb-3 text-lg font-extrabold tracking-tight text-[#24133D] lg:mb-4 lg:text-xl">
            {copy.settingsTitle}
          </h1>

          {/* Single Compact Grouped Settings Card */}
          <div className="divide-y divide-[#F0E9F7] overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:shadow-[0_14px_34px_-22px_rgba(74,20,140,0.2)]">
            {/* Row 1: Language Selection (English Default / বাংলা Tiro Bangla) */}
            <div className="p-3.5">
              <div className="mb-2.5 flex items-center gap-2">
                <Globe className="h-4 w-4 shrink-0 text-[#9C1B86]" />
                <span className="text-[13px] font-extrabold text-[#24133D]">
                  {copy.languageSectionTitle}
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label={copy.languageSectionTitle}
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    { code: 'en' as const, label: copy.englishLabel },
                    { code: 'bn' as const, label: copy.bengaliLabel },
                  ] as const
                ).map((opt) => {
                  const selected = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleLanguageChange(opt.code)}
                      className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-xs font-extrabold transition-colors ${
                        opt.code === 'bn' ? 'font-tiro-bangla' : ''
                      } ${
                        selected
                          ? 'border-[#9C1B86] bg-[#9C1B86] text-white'
                          : 'border-[#E2D6F0] bg-[#FAF7FD] text-[#3D255B] hover:border-[#C5A4E6]'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Sound ON/OFF Switch */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                {scanSoundEnabled ? (
                  <Volume2 className="h-4 w-4 shrink-0 text-[#9C1B86]" />
                ) : (
                  <VolumeX className="h-4 w-4 shrink-0 text-[#8E7EA8]" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-extrabold text-[#24133D]">
                    {copy.scannerSoundToggleLabel}
                  </p>
                  <p className="text-[11px] font-medium text-[#6B5F7D]">
                    {scanSoundEnabled
                      ? copy.scannerSoundEnabledSub
                      : copy.scannerSoundDisabledSub}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={scanSoundEnabled}
                aria-label={copy.scannerSoundToggleLabel}
                onClick={() => handleScanSoundToggle(!scanSoundEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  scanSoundEnabled ? 'bg-[#9C1B86]' : 'bg-[#D3C6E4]'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
                    scanSoundEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            {/* Row 3: Account & Security Status */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#9C1B86]" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-extrabold text-[#24133D]">
                    {copy.accessSectionTitle}
                  </p>
                  <p className="truncate text-[11px] font-medium text-[#6B5F7D]">
                    {copy.partnerRoleValue}
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  session
                    ? 'bg-[#E8F7F0] text-[#087A55]'
                    : 'bg-[#F5EAFB] text-[#9C1B86]'
                }`}
              >
                {session ? copy.sessionActiveValue : copy.sessionLockedValue}
              </span>
            </div>
          </div>

          {session && (
            <button
              type="button"
              onClick={handleLockPortal}
              className={`${SECONDARY_BTN} mt-3 h-11 w-full text-xs`}
            >
              <Lock className="h-4 w-4" />
              <span>{copy.lockPortal}</span>
            </button>
          )}
        </main>
      </div>
    );
  }

  // =========================================================================
  // COMPLETED RECEIPT (REUSES MAIN WEBSITE GREEN CHECKMARK LOTTIE & SOUND)
  // =========================================================================
  if (session && activeOrder && completedResult && view === 'completed') {
    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-[#FAF8FC] text-[#24133D]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-[460px] px-4 py-5 sm:py-8 lg:max-w-xl lg:px-6 lg:py-10">
          <div className="overflow-hidden rounded-2xl border border-[#CBE4D8] bg-white lg:shadow-[0_18px_42px_-24px_rgba(8,122,85,0.22)]">
            <div className="flex flex-col items-center border-b border-[#E3F3EA] bg-[#F4FBF7] px-5 pt-5 pb-5 text-center">
              <Suspense
                fallback={
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#22B51E] text-white">
                    <Check className="h-7 w-7 stroke-[3.2]" />
                  </div>
                }
              >
                <LazyMobileOrderSuccessLottie
                  orderKey={completedResult.orderNumber}
                  label={copy.completedTitle}
                  showOnAllViewports
                  sizeClassName="-my-4 h-[118px] w-[118px]"
                />
              </Suspense>
              <h1 className="mt-2 text-xl font-extrabold tracking-tight text-[#087A55]">
                {copy.completedTitle}
              </h1>
              <p className="mt-1 text-xs font-medium text-[#4A655C]">
                {copy.completedSubtitle}
              </p>
            </div>

            <div className="space-y-3 p-5">
              <div className="flex items-center justify-between rounded-xl border border-[#EAE0F6] bg-[#FAF6FE] px-3.5 py-2.5">
                <span className="text-xs font-bold text-[#5D4482]">
                  {copy.orderIdLabel}
                </span>
                <span className="text-sm font-extrabold text-[#9C1B86]">
                  #{completedResult.orderNumber}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#E2ECE7] bg-[#F5F8F7] p-3">
                  <p className="text-[11px] font-semibold text-[#5E6E68]">
                    {copy.deliveryStatusLabel}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-extrabold text-[#087A55]">
                    <Check className="h-3.5 w-3.5" />
                    {completedResult.fulfillmentStatus}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2ECE7] bg-[#F5F8F7] p-3">
                  <p className="text-[11px] font-semibold text-[#5E6E68]">
                    {copy.paymentStatusLabel}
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
                  <span className="text-[#6B5B84]">{copy.customerLabel}</span>
                  <span className="font-bold text-[#24133D]">
                    {activeOrder.customer.fullName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B5B84]">{copy.paymentMethodLabel}</span>
                  <span className="font-bold text-[#24133D]">
                    {completedResult.paymentMethod}
                  </span>
                </div>
                {completedResult.paymentReference && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6B5B84]">{copy.referenceUtrLabel}</span>
                    <span className="font-mono text-[11px] font-bold text-[#9C1B86]">
                      {completedResult.paymentReference}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B5B84]">{copy.completedTimeLabel}</span>
                  <span className="font-semibold text-[#473761]">
                    {formatDateTimeLocale(completedResult.deliveredAt, language)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    resetToOrderSearch({ clearQuery: true, openScanner: true })
                  }
                  className={`${PRIMARY_BTN} h-12 w-full text-sm`}
                >
                  <Scan className="h-4.5 w-4.5" />
                  <span>{copy.scanNextOrder}</span>
                </button>
                <button
                  type="button"
                  onClick={() => resetToOrderSearch({ clearQuery: true })}
                  className={`${SECONDARY_BTN} h-11 w-full text-sm`}
                >
                  <Search className="h-4 w-4" />
                  <span>{copy.backToOrderSearch}</span>
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PAGE 6: PAYMENT CONFIRMATION PAGE (CASH OR DYNAMIC UPI QR + UTR)
  // =========================================================================
  if (session && activeOrder && view === 'payment_confirm') {
    const dueFormatted = formatInr(activeOrder.dueAmountInr);

    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-[#FAF8FC] pb-10 text-[#24133D]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-[520px] px-4 pt-4 sm:pt-6 lg:max-w-2xl lg:px-6 lg:pt-8">
          {renderFlowStepper(3)}

          <div className="mb-3 lg:mb-4">
            <h1 className="text-xl font-extrabold tracking-tight text-[#24133D] lg:text-2xl">
              {copy.paymentConfirmTitle}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#6B5F7D] lg:text-[13px]">
              {copy.paymentConfirmSubtitle}
            </p>
          </div>

          <section className="overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:shadow-[0_16px_40px_-24px_rgba(74,20,140,0.2)]">
            {/* Payable Summary Bar */}
            <div className="flex items-center justify-between gap-3 border-b border-[#EFE7F8] bg-[#FAF5FD] px-4 py-3.5">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#7A5B9B]">
                  {copy.amountToCollectLabel}
                </p>
                <p className="mt-0.5 text-xs font-bold text-[#24133D]">
                  #{activeOrder.orderNumber} • {activeOrder.customer.fullName}
                </p>
              </div>
              <p className="text-xl font-black tabular-nums text-[#9C1B86]">
                {dueFormatted}
              </p>
            </div>

            <div className="space-y-3.5 p-4">
              <p className="text-xs font-extrabold text-[#473761]">
                {copy.selectPaymentMethod}
              </p>

              {/* Cash & UPI Radio Selectors */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentChoice('CASH');
                    setCompleteError(null);
                  }}
                  className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    paymentChoice === 'CASH'
                      ? 'border-[#087A55] bg-[#EDFBF4]'
                      : 'border-[#E5DCF2] bg-white hover:border-[#C9AEE6]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                        paymentChoice === 'CASH' ? 'border-[#087A55]' : 'border-[#B6A7CE]'
                      }`}
                    >
                      {paymentChoice === 'CASH' && (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#087A55]" />
                      )}
                    </span>
                    <Banknote className="h-5 w-5 text-[#087A55]" />
                    <span className="text-[13.5px] font-extrabold text-[#1F1235]">
                      {copy.cashOptionTitle}
                    </span>
                  </span>
                  <span className="text-xs font-extrabold text-[#087A55]">
                    {dueFormatted}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentChoice('UPI');
                    setCompleteError(null);
                  }}
                  className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    paymentChoice === 'UPI'
                      ? 'border-[#9C1B86] bg-[#FDF2FA]'
                      : 'border-[#E5DCF2] bg-white hover:border-[#C9AEE6]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                        paymentChoice === 'UPI' ? 'border-[#9C1B86]' : 'border-[#B6A7CE]'
                      }`}
                    >
                      {paymentChoice === 'UPI' && (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#9C1B86]" />
                      )}
                    </span>
                    <QrCode className="h-5 w-5 text-[#9C1B86]" />
                    <span className="text-[13.5px] font-extrabold text-[#1F1235]">
                      {copy.upiOptionTitle}
                    </span>
                  </span>
                  <span className="rounded-md bg-[#F7E8F4] px-2 py-0.5 text-[10.5px] font-bold text-[#9C1B86]">
                    {copy.dynamicQrBadge}
                  </span>
                </button>
              </div>

              {/* Cash Verification Panel */}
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
                      {copy.cashConfirmCheckbox(dueFormatted)}
                    </span>
                  </label>
                </div>
              )}

              {/* UPI Dynamic QR & Manual Verification Panel */}
              {paymentChoice === 'UPI' && (
                <div className="space-y-3 rounded-xl border border-[#E5CEF0] bg-[#FAF6FE] p-3.5">
                  {!upiConfig.upiConfigured ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-extrabold">{copy.upiNotConfiguredTitle}</p>
                        <p className="mt-0.5 leading-relaxed">
                          {copy.upiNotConfiguredBody}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col items-center rounded-xl border border-[#EAE0F6] bg-white p-3.5 text-center">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#9C1B86]">
                          {copy.upiQrHeading(upiConfig.upiPayeeName || 'GiftKart')}
                        </p>
                        {upiQrDataUrl ? (
                          <img
                            src={upiQrDataUrl}
                            alt={`UPI QR for Order ${activeOrder.orderNumber}`}
                            className="my-2 h-44 w-44 rounded-xl border border-[#F1E8FF] object-contain p-1"
                          />
                        ) : (
                          <div className="my-2 flex h-44 w-44 items-center justify-center rounded-xl border border-dashed border-[#D8B4FE] text-xs font-semibold text-[#9C1B86]">
                            {upiQrError || copy.upiQrGenerating}
                          </div>
                        )}
                        <p className="text-base font-black text-[#1F1235]">
                          {dueFormatted}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] font-bold text-[#9C1B86]">
                          {upiConfig.upiId}
                        </p>
                        <p className="mt-1 text-[10.5px] font-medium text-[#6B5B84]">
                          {copy.upiQrScanHint}
                        </p>
                      </div>

                      <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-semibold leading-relaxed text-[#92400E]">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{copy.upiVerificationWarning}</span>
                      </div>

                      <div>
                        <label
                          htmlFor="delivery-upi-utr"
                          className="mb-1 block text-[11.5px] font-extrabold text-[#3B1E66]"
                        >
                          {copy.upiUtrLabel}
                        </label>
                        <input
                          id="delivery-upi-utr"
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
                          placeholder={copy.upiUtrPlaceholder}
                          className="h-11 w-full rounded-xl border border-[#D4B8F7] bg-white px-3 font-mono text-sm font-bold text-[#1F1235] placeholder:font-sans placeholder:font-medium placeholder:text-[#9888B0] focus:border-[#9C1B86] focus:outline-none"
                        />
                      </div>

                      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#EAE0F6] bg-white p-2.5">
                        <input
                          type="checkbox"
                          checked={upiVerifiedChecked}
                          onChange={(e) => {
                            setUpiVerifiedChecked(e.target.checked);
                            setCompleteError(null);
                          }}
                          className="mt-0.5 h-5 w-5 shrink-0 accent-[#9C1B86]"
                        />
                        <span className="text-xs font-bold leading-relaxed text-[#2D115B]">
                          {copy.upiVerifiedCheckbox(dueFormatted)}
                        </span>
                      </label>
                    </>
                  )}
                </div>
              )}

              {completeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{completeError}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={!canSubmitPaymentAndDelivery}
                  onClick={() => void handleCompleteDelivery()}
                  className={`${PRIMARY_BTN} h-12 w-full text-sm`}
                >
                  <CheckCircle2 className="h-4.5 w-4.5" />
                  <span>
                    {completing
                      ? copy.updatingDelivery
                      : copy.confirmPaymentAndDeliver}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={completing}
                  onClick={() => {
                    setCompleteError(null);
                    setView('delivery_confirm');
                  }}
                  className={`${SECONDARY_BTN} h-11 w-full text-sm`}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{copy.backToDeliveryConfirm}</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PAGE 5: DELIVERY CONFIRMATION PAGE
  // =========================================================================
  if (session && activeOrder && view === 'delivery_confirm') {
    const fullAddress = formatAddressLines(activeOrder.customer);
    const totalFormatted = formatInr(activeOrder.grandTotalInr);

    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-[#FAF8FC] pb-10 text-[#24133D]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-[520px] px-4 pt-4 sm:pt-6 lg:max-w-2xl lg:px-6 lg:pt-8">
          {renderFlowStepper(2)}

          <div className="mb-3 lg:mb-4">
            <h1 className="text-xl font-extrabold tracking-tight text-[#24133D] lg:text-2xl">
              {copy.deliveryConfirmTitle}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#6B5F7D] lg:text-[13px]">
              {copy.deliveryConfirmSubtitle}
            </p>
          </div>

          <section className="overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:shadow-[0_16px_40px_-24px_rgba(74,20,140,0.2)]">
            {/* Compact Recipient & Order Recap */}
            <div className="space-y-2 border-b border-[#EFE7F8] bg-[#FAF6FE] p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#6B5F7D]">{copy.orderIdLabel}</span>
                <span className="font-extrabold text-[#9C1B86]">
                  #{activeOrder.orderNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#6B5F7D]">
                  {copy.deliveringToLabel}
                </span>
                <span className="font-extrabold text-[#24133D]">
                  {activeOrder.customer.fullName || copy.customerFallback}
                </span>
              </div>
              <p className="leading-relaxed font-medium text-[#5C4A78]">
                {fullAddress || copy.addressUnavailable}
              </p>
            </div>

            <div className="space-y-3.5 p-4">
              {isOrderAlreadyPaid && (
                <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#087A55]" />
                    <div>
                      <p className="text-xs font-extrabold text-[#087A55]">
                        {copy.prepaidReadyTitle}
                      </p>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#166534]">
                        {copy.prepaidReadyBody(totalFormatted)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Physical Handover Verification Checkbox */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E1EAE5] bg-[#F8FAF9] p-3.5">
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
                  {copy.handoverCheckboxLabel}
                </span>
              </label>

              {/* Optional Short Delivery Note */}
              <input
                type="text"
                maxLength={180}
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                placeholder={copy.deliveryNotePlaceholder}
                className="h-11 w-full rounded-xl border border-[#DDD2EC] bg-[#FAF8FC] px-3.5 text-xs font-medium text-[#24133D] placeholder:text-[#8E7EA8] focus:border-[#9C1B86] focus:bg-white focus:outline-none"
              />

              {completeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-bold text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{completeError}</span>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="space-y-2.5 pt-1">
                {isOrderAlreadyPaid ? (
                  <button
                    type="button"
                    disabled={!deliveryHandoverChecked || completing}
                    onClick={() => void handleCompleteDelivery()}
                    className={`${PRIMARY_BTN} h-12 w-full text-sm`}
                  >
                    <CheckCircle2 className="h-4.5 w-4.5" />
                    <span>
                      {completing ? copy.updatingDelivery : copy.completeDeliveryNow}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!deliveryHandoverChecked}
                    onClick={() => {
                      if (!deliveryHandoverChecked) {
                        setCompleteError(copy.handoverRequiredError);
                        return;
                      }
                      setCompleteError(null);
                      setView('payment_confirm');
                    }}
                    className={`${PRIMARY_BTN} h-12 w-full text-sm`}
                  >
                    <Wallet className="h-4.5 w-4.5" />
                    <span>{copy.proceedToPayment}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={completing}
                  onClick={() => {
                    setCompleteError(null);
                    setView('order_details');
                  }}
                  className={`${SECONDARY_BTN} h-11 w-full text-sm`}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{copy.backToDetails}</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PAGE 4: ORDER DETAILS PAGE
  // =========================================================================
  if (session && activeOrder && view === 'order_details') {
    const cleanPhone = activeOrder.customer.phone.replace(/[^\d+]/g, '');
    const fullAddress = formatAddressLines(activeOrder.customer);
    const cannotProceedDelivery = isOrderAlreadyDelivered || isOrderNotDeliverable;

    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-[#FAF8FC] pb-10 text-[#24133D]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-3xl px-4 pt-4 sm:pt-6 lg:max-w-5xl lg:px-6 lg:pt-8">
          {!cannotProceedDelivery && renderFlowStepper(1)}

          {/* Order Header Summary Bar */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#EAE0F6] bg-white px-4 py-3.5 lg:mb-5 lg:px-6 lg:py-4">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#7D6C94]">
                {copy.orderDetailsTitle}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-[#24133D] lg:text-xl">
                  #{activeOrder.orderNumber}
                </h1>
                <span className="inline-flex rounded-full bg-[#F5EBFA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#9C1B86]">
                  {activeOrder.fulfillmentStatus}
                </span>
              </div>
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                isOrderAlreadyPaid
                  ? 'bg-[#DCFCE7] text-[#087A55]'
                  : 'bg-[#FFF1F5] text-[#C81E56]'
              }`}
            >
              {isOrderAlreadyPaid ? copy.paidBadge : copy.unpaidBadge}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
            {/* Customer Information Card */}
            <section className="overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:col-span-5">
              <div className="flex items-center gap-2 border-b border-[#F3ECFA] bg-[#FAF6FE] px-4 py-2.5 text-[#6A1B9A]">
                <User className="h-4 w-4 shrink-0" />
                <h2 className="text-xs font-extrabold uppercase tracking-wide">
                  {copy.customerInfoTitle}
                </h2>
              </div>
              <div className="space-y-3 p-4 text-[13px]">
                <div className="flex items-start gap-2.5">
                  <User className="mt-0.5 h-4 w-4 shrink-0 text-[#9C1B86]" />
                  <p className="font-extrabold text-[#24133D]">
                    {activeOrder.customer.fullName || copy.customerFallback}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Phone className="h-4 w-4 shrink-0 text-[#9C1B86]" />
                    <span className="truncate font-bold text-[#24133D]">
                      {activeOrder.customer.phone || '—'}
                    </span>
                  </div>
                  {cleanPhone && (
                    <a
                      href={`tel:${cleanPhone}`}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#E8F7F0] px-2.5 text-[11px] font-extrabold text-[#087A55] transition-colors hover:bg-[#D5F0E3]"
                    >
                      <Phone className="h-3 w-3" />
                      <span>{copy.callCustomer}</span>
                    </a>
                  )}
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#9C1B86]" />
                  <p className="leading-relaxed font-medium text-[#473761]">
                    {fullAddress || copy.addressUnavailable}
                  </p>
                </div>
              </div>
            </section>

            {/* Order Items & Amount Summary Card */}
            <section className="overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:col-span-7">
              <div className="flex items-center justify-between border-b border-[#F3ECFA] bg-[#FAF6FE] px-4 py-2.5 text-[#6A1B9A]">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 shrink-0" />
                  <h2 className="text-xs font-extrabold uppercase tracking-wide">
                    {copy.orderItemsTitle}
                  </h2>
                </div>
                <span className="text-[11px] font-bold text-[#6B5F7D]">
                  {activeOrder.paymentMethod}
                </span>
              </div>

              <div className="space-y-3.5 p-4">
                <div className="divide-y divide-[#F3ECFA]">
                  {activeOrder.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#EAE0F6] bg-[#FAF6FE]">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.productName}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Package className="h-6 w-6 text-[#9C1B86]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-[13px] font-extrabold leading-snug text-[#24133D]">
                          {item.productName}
                        </p>
                        <span className="mt-1 inline-block rounded-md bg-[#F4EFFA] px-2 py-0.5 text-[11px] font-bold text-[#5C4A78]">
                          {copy.qtyLabel}: {item.quantity}
                        </span>
                      </div>
                      <p className="shrink-0 text-sm font-extrabold tabular-nums text-[#087A55]">
                        {formatInr(item.lineTotalInr || item.unitPriceInr * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Total Payable Highlight */}
                <div className="flex items-center justify-between rounded-xl border border-[#EFE3F8] bg-[#FAF5FD] px-3.5 py-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#4A148C]">
                      {isOrderAlreadyPaid
                        ? copy.totalAmountPaidLabel
                        : copy.totalAmountDueLabel}
                    </p>
                    <p className="text-[11px] font-semibold text-[#7A5B9B]">
                      {copy.paymentMethodLabel}: {activeOrder.paymentMethod}
                    </p>
                  </div>
                  <p className="text-lg font-black tabular-nums text-[#9C1B86]">
                    {isOrderAlreadyPaid
                      ? formatInr(activeOrder.grandTotalInr)
                      : formatInr(activeOrder.dueAmountInr)}
                  </p>
                </div>

                {cannotProceedDelivery && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#E5DCF2] bg-[#FAF8FC] px-3.5 py-2.5 text-xs font-bold text-[#5C4A78]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#9C1B86]" />
                    <span>
                      {isOrderAlreadyDelivered
                        ? copy.alreadyDeliveredNotice
                        : copy.notDeliverableNotice}
                    </span>
                  </div>
                )}

                {/* Unified Action Buttons */}
                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => resetToOrderSearch({ clearQuery: true })}
                    className={`${SECONDARY_BTN} h-12 w-full text-sm`}
                  >
                    <Search className="h-4 w-4" />
                    <span>{copy.searchAnotherOrder}</span>
                  </button>

                  {!cannotProceedDelivery && (
                    <button
                      type="button"
                      onClick={() => {
                        setCompleteError(null);
                        setView('delivery_confirm');
                      }}
                      className={`${PRIMARY_BTN} h-12 w-full text-sm`}
                    >
                      <span>{copy.proceedToDelivery}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PAGE 2: DELIVERY HOME / ORDER SEARCH PAGE (Exact Compact Reference Match)
  // =========================================================================
  if (session && view === 'search') {
    return (
      <div
        lang={language}
        data-delivery-lang={language}
        className={`${deliveryLangClass} min-h-screen bg-white text-[#24133D] sm:bg-[#FAF8FC]`}
      >
        {renderDeliveryHeader()}

        <main className="mx-auto w-full max-w-[440px] px-4 pt-7 pb-10 sm:mt-8 sm:rounded-3xl sm:border sm:border-[#EFE7F8] sm:bg-white sm:p-7 lg:mt-10 lg:max-w-4xl lg:p-9 lg:shadow-[0_18px_46px_-26px_rgba(74,20,140,0.22)]">
          <div className="text-center lg:text-left">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#24133D] lg:text-[28px]">
              {copy.searchTitle}
            </h1>
            <p className="mt-1.5 text-[13.5px] font-medium text-[#6B5F7D] lg:text-[14px]">
              {copy.searchSubtitle}
            </p>
          </div>

          <div className="lg:mt-7 lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-7">
            {/* Left Column on Desktop: Primary Camera Barcode / QR Scan */}
            <div className="lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:rounded-2xl lg:border lg:border-[#EFE7F8] lg:bg-[#FAF6FE] lg:p-6">
              <div className="hidden lg:flex lg:flex-col lg:items-center lg:pb-5 lg:pt-2 lg:text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-[#9C1B86] shadow-xs ring-1 ring-[#EAE0F6]">
                  <Scan className="h-8 w-8 stroke-[2]" />
                </span>
                <p className="mt-3 text-sm font-extrabold text-[#24133D]">
                  {copy.scanBarcodeCta}
                </p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#6B5F7D]">
                  {copy.orderIdHint}
                </p>
              </div>

              <button
                type="button"
                disabled={searching}
                onClick={() => {
                  unlockScannerAudio();
                  setSearchError(null);
                  setScannerOpen(true);
                }}
                className={`${PRIMARY_BTN} mt-6 h-[54px] w-full text-[15px] lg:mt-0`}
              >
                <Scan className="h-5 w-5 shrink-0 stroke-[2.2]" />
                <span>{copy.scanBarcodeCta}</span>
              </button>
            </div>

            {/* Hairline OR Divider (Mobile Only) */}
            <div className="my-5 flex items-center gap-3 lg:hidden">
              <div className="h-px flex-1 bg-[#EAE3F2]" />
              <span className="rounded-full bg-[#F5EFFA] px-3.5 py-0.5 text-xs font-bold text-[#6B5F7D]">
                {copy.orDivider}
              </span>
              <div className="h-px flex-1 bg-[#EAE3F2]" />
            </div>

            {/* Right Column on Desktop: Manual Order ID Search Form */}
            <div className="lg:col-span-7 lg:flex lg:flex-col lg:justify-center lg:rounded-2xl lg:border lg:border-[#EFE7F8] lg:bg-white lg:p-6">
              <form onSubmit={handleOrderSearch} className="space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-[#4A148C]" />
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
                    placeholder={copy.orderIdPlaceholder}
                    className="h-[52px] w-full rounded-xl border border-[#C7B3DF] bg-white pr-10 pl-10 text-[14.5px] font-bold text-[#24133D] placeholder:font-medium placeholder:text-[#7D7090] focus:border-[#9C1B86] focus:ring-2 focus:ring-[#9C1B86]/15 focus:outline-none"
                  />
                  {orderQuery && (
                    <button
                      type="button"
                      aria-label={copy.clearInput}
                      onClick={() => {
                        setOrderQuery('');
                        setSearchError(null);
                        searchInputRef.current?.focus();
                      }}
                      className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#7D7090] hover:bg-[#F5EFFA] hover:text-[#4A148C]"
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
                  className={`${PRIMARY_BTN} h-[52px] w-full text-[15px]`}
                >
                  {searching ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
                      <span>{copy.searchingOrder}</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-4.5 w-4.5 stroke-[2.3]" />
                      <span>{copy.findOrderCta}</span>
                    </>
                  )}
                </button>
              </form>

              {/* Compact Order ID Instruction Strip */}
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#EFE7F8] bg-[#FAF7FD] px-3.5 py-3 text-xs font-medium leading-relaxed text-[#5C4A78]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#9C1B86]" />
                <span>{copy.orderIdHint}</span>
              </div>
            </div>
          </div>
        </main>

        {/* Page 3: Compact Bottom-Sheet Barcode & QR Scanner (Lazy-loaded ONLY when scanner is opened) */}
        {scannerOpen && (
          <Suspense fallback={null}>
            <LazyDeliveryBarcodeScannerModal
              open={scannerOpen}
              copy={copy}
              soundEnabled={scanSoundEnabled}
              onClose={() => setScannerOpen(false)}
              onScanned={handleBarcodeScanned}
              onFallbackManual={() => {
                setScannerOpen(false);
                window.setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
            />
          </Suspense>
        )}
      </div>
    );
  }

  // =========================================================================
  // PAGE 1: DELIVERY PIN LOGIN PAGE (Exact PIN Login Reference Match)
  // =========================================================================
  return (
    <div
      lang={language}
      data-delivery-lang={language}
      className={`${deliveryLangClass} min-h-screen bg-gradient-to-b from-[#FAF5FF] to-white text-[#24133D]`}
    >
      {renderDeliveryHeader()}

      <main className="mx-auto w-full max-w-[440px] px-4 pt-5 pb-10 sm:pt-8 lg:max-w-4xl lg:px-6 lg:pt-12">
        {statusLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#9C1B86]" />
            <p className="mt-3 text-xs font-bold text-[#6B5F7D]">
              {copy.loadingPortal}
            </p>
          </div>
        ) : statusError ? (
          <div className="rounded-2xl border border-[#FECACA] bg-white p-4">
            <div className="flex items-start gap-2.5 text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="text-sm font-extrabold">{copy.connectionErrorTitle}</h2>
                <p className="mt-1 text-xs font-medium leading-relaxed">
                  {statusError}
                </p>
              </div>
            </div>
          </div>
        ) : portalStatus?.migrationMissing ? (
          <div className="rounded-2xl border border-[#EAE0F6] bg-white p-4">
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#9C1B86]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#24133D]">
                  {copy.setupRequiredTitle}
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  {copy.setupRequiredBody}
                </p>
              </div>
            </div>
          </div>
        ) : !portalStatus?.pinConfigured ? (
          <div className="rounded-2xl border border-[#EAE0F6] bg-white p-4">
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#9C1B86]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#24133D]">
                  {copy.pinNotSetTitle}
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  {copy.pinNotSetBody}
                </p>
              </div>
            </div>
          </div>
        ) : !portalStatus?.enabled ? (
          <div className="rounded-2xl border border-[#EAE0F6] bg-white p-4">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#9C1B86]" />
              <div>
                <h2 className="text-sm font-extrabold text-[#24133D]">
                  {copy.portalDisabledTitle}
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5C4A78]">
                  {copy.portalDisabledBody}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleUnlockSubmit}
            className="space-y-4 lg:grid lg:grid-cols-12 lg:items-center lg:space-y-0 lg:overflow-hidden lg:rounded-3xl lg:border lg:border-[#E8DCF7] lg:bg-white lg:shadow-[0_20px_50px_-28px_rgba(74,20,140,0.22)]"
          >
            {/* Left Visual Brand Column on Desktop (Vertical Top on Mobile) */}
            <div className="space-y-4 lg:col-span-5 lg:flex lg:h-full lg:flex-col lg:items-center lg:justify-center lg:border-r lg:border-[#EFE7F8] lg:bg-gradient-to-br lg:from-[#FAF4FF] lg:to-[#F3E8FF] lg:px-8 lg:py-10">
              {/* Clean Transparent Purple Delivery Scooter Illustration */}
              <div className="flex justify-center pt-1 lg:pt-0">
                <img
                  src={DELIVERY_SCOOTER_IMAGE}
                  alt="GiftKart Delivery Scooter"
                  width={678}
                  height={487}
                  decoding="async"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  className="h-auto w-full max-w-[235px] object-contain sm:max-w-[260px]"
                />
              </div>

              {/* Centered Heading & Subtitle */}
              <div className="text-center">
                <h1 className="text-[25px] font-extrabold leading-tight tracking-tight text-[#24133D]">
                  {copy.pinTitle}
                </h1>
                <p className="mx-auto mt-1.5 max-w-[310px] text-[13.5px] font-medium leading-relaxed text-[#6B5F7D]">
                  {copy.pinSubtitle}
                </p>
              </div>
            </div>

            {/* Right PIN Entry Column on Desktop */}
            <div className="space-y-4 lg:col-span-7 lg:p-10">
              {/* Delivery PIN Input with Key Icon & Show/Hide Toggle */}
              <div className="relative pt-1 lg:pt-0">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 mt-0.5 h-[18px] w-[18px] -translate-y-1/2 text-[#7B1FA2] lg:mt-0" />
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
                  placeholder={copy.pinPlaceholder}
                  className="h-[52px] w-full rounded-xl border border-[#B99AD9] bg-white pr-11 pl-10 text-base font-extrabold tracking-[0.22em] text-[#24133D] placeholder:tracking-normal placeholder:text-[13.5px] placeholder:font-medium placeholder:text-[#7D7090] focus:border-[#9C1B86] focus:ring-2 focus:ring-[#9C1B86]/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? copy.hidePin : copy.showPin}
                  className="absolute top-1/2 right-2.5 mt-0.5 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#7B1FA2] hover:bg-[#F5EEFC] lg:mt-0"
                >
                  {showPin ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>

              {pinError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{pinError}</span>
                </div>
              )}

              {/* Primary Portal Login Button */}
              <button
                type="submit"
                disabled={pinSubmitting || pinInput.trim().length < 4}
                className={`${PRIMARY_BTN} h-[52px] w-full text-[15px]`}
              >
                <ShieldCheck className="h-5 w-5" />
                <span>{pinSubmitting ? copy.pinVerifying : copy.pinSubmit}</span>
                <ArrowRight className="h-4.5 w-4.5" />
              </button>

              {/* Compact PIN Instruction Box */}
              <div className="flex items-center justify-center gap-2 rounded-xl border border-[#EFE7F8] bg-[#FAF7FD] px-3.5 py-2.5 text-xs font-medium text-[#5C4A78] lg:justify-start">
                <Info className="h-4 w-4 shrink-0 text-[#9C1B86]" />
                <span>{copy.pinHint}</span>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
