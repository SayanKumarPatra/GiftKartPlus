import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgePercent,
  Ban,
  Briefcase,
  Calendar,
  Check,
  ChevronRight,
  CreditCard,
  Gift,
  Home,
  MapPin,
  Minus,
  MoreHorizontal,
  Package,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Ticket,
  Trash2,
  Truck,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  useCoupons,
  useProducts,
  useSavedAddresses,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { isSupabaseConfigured } from '../../lib/supabase';
import { STORAGE_KEYS, readStorage } from '../../storage/localStorageEngine';
import type { DemoOrder, SavedAddress } from '../../types';
import { ProductPrice } from '../../components/ui/ProductPrice';
import {
  CONTINUE_ACTION_BUTTON_CLASS,
  ContinueArrowIcon,
  PLACE_ORDER_ACTION_BUTTON_CLASS,
  PlaceOrderBagIcon,
} from '../../components/ui/CheckoutActionIcons';
import { formatDateTime, formatInr } from '../../utils/format';
import {
  validateEmail,
  validateIndianPhone,
  validateIndianPincode,
  validateRequired,
} from '../../utils/validation';
import {
  INDIAN_STATES,
  formatFullAddress,
  normalizeAddressType,
  pickSavedAddress,
  type AddressTypeOption,
} from '../../utils/storefrontHelpers';
import { usePincodeSuggestions } from '../../hooks/usePincodeSuggestions';
import { PincodeSuggestionsBox } from '../../components/storefront/PincodeSuggestionsBox';
import type { PincodeSuggestion } from '../../utils/locationHelpers';
import { ProductImage } from '../../components/ui/ProductImage';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { EmptyCartView } from '../../components/storefront/EmptyCartView';
import { PriceDetailsReceipt } from '../../components/storefront/PriceDetailsReceipt';
import { playMobileOrderSuccessSound } from '../../utils/orderSuccessSound';
import {
  calculateCartPricing,
  calculateItemPricing,
  calculateOrderPricing,
} from '../../utils/pricing';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const LazyMobileCartPage = lazyWithRetry(() =>
  import('../../components/storefront/MobileCartPage').then((m) => ({
    default: m.MobileCartPage,
  }))
);
const LazyMobileCheckoutPage = lazyWithRetry(() =>
  import('../../components/storefront/MobileCheckoutPage').then((m) => ({
    default: m.MobileCheckoutPage,
  }))
);
const LazyMobileOrderSuccessLottie = lazyWithRetry(() =>
  import('../../components/storefront/MobileOrderSuccessLottie').then((m) => ({
    default: m.MobileOrderSuccessLottie,
  }))
);

function ViewportLoadingSpinner() {
  return (
    <div className="flex min-h-[50vh] w-full items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
    </div>
  );
}

function normalizePhoneDigits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function CartPage() {
  const isDesktop = useIsDesktop();
  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<ViewportLoadingSpinner />}>
          <LazyMobileCartPage />
        </Suspense>
      </div>
    );
  }
  return <DesktopCartPage />;
}

function DesktopCartPage() {
  const {
    items,
    subtotalInr,
    updateQuantity,
    removeItem,
  } = useCart();
  const { customerAccount } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const { language, t, localizeEntity, translateVariant } = useLanguage();
  const { data: products } = useProducts();
  const { data: coupons } = useCoupons();

  const [couponInput, setCouponInput] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | undefined>();
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive),
    [coupons]
  );

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const pricing = useMemo(() => {
    const calc = calculateCartPricing({
      items,
      productById,
      couponDiscountInr: couponDiscount,
      giftWrapChargeInr: 0,
      deliveryChargeInr: 0,
    });
    return {
      totalMrp: calc.originalSubtotalInr,
      productSavings: calc.productDiscountInr,
      productDiscountPercent: calc.productDiscountPercent,
      totalSavings: calc.totalDiscountInr,
      totalDiscountPercent: calc.totalDiscountPercent,
      totalPayable: calc.grandTotalInr,
    };
  }, [items, productById, couponDiscount]);

  async function applyCouponCode(codeToApply: string) {
    const trimmed = codeToApply.trim().toUpperCase();
    if (!trimmed) {
      setCouponFeedback({ type: 'error', message: t('enterValidCoupon') });
      return;
    }
    const res = await services.promotions.validateCoupon(trimmed, subtotalInr);
    if (!res.valid) {
      setCouponDiscount(0);
      setAppliedCouponCode(undefined);
      setCouponFeedback({ type: 'error', message: res.message });
      return;
    }
    setCouponInput(res.coupon?.code ?? trimmed);
    setCouponDiscount(res.discountInr);
    setAppliedCouponCode(res.coupon?.code ?? trimmed);
    setCouponFeedback({ type: 'success', message: res.message });
  }

  async function handleApplyCoupon(e: React.FormEvent) {
    e.preventDefault();
    await applyCouponCode(couponInput);
  }

  function handleRemoveCoupon() {
    setCouponInput('');
    setCouponDiscount(0);
    setAppliedCouponCode(undefined);
    setCouponFeedback(null);
  }

  return (
    <div>
        {items.length === 0 ? (
          <div className="mx-auto my-6 max-w-2xl rounded-3xl border border-[#EFE3FF] bg-white py-6 shadow-[0_8px_24px_-16px_rgba(106,17,203,0.12)]">
            <EmptyCartView />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE5FA] pb-5">
              <div>
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#7A6894]"
                >
                  <Link to="/" className="transition-colors hover:text-[#6A11CB]">
                    {t('home')}
                  </Link>
                  <span>/</span>
                  <span className="font-semibold text-[#2B0B4E]">{t('yourCart')}</span>
                </nav>
                <h1 className="mt-1.5 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[#181028]">
                  {t('yourCart')}
                </h1>
                <p className="mt-0.5 text-[13px] font-medium tabular-nums text-[#685782]">
                  {items.reduce((sum, i) => sum + i.quantity, 0)}{' '}
                  {items.reduce((sum, i) => sum + i.quantity, 0) === 1 ? t('item') : t('items')} · {t('orderSummary')}
                </p>
              </div>
              <Link
                to="/shop"
                className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-[#E6D6FC] bg-[#FAF5FF] px-4 text-xs font-bold text-[#6A11CB] transition-colors hover:border-[#6A11CB]/40 hover:bg-[#F1E4FF]"
              >
                <span>{t('continueShopping')}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              {/* Left: Cart Items inside crisp single-elevation card */}
              <div className="overflow-hidden rounded-2xl border border-[#EAE0F6] bg-white lg:col-span-8">
                <div className="flex items-center justify-between border-b border-[#F2E9FC] bg-[#FCFAFF] px-6 py-3 text-[11.5px] font-bold uppercase tracking-wider text-[#7A6894]">
                  <span>{t('orderItems')}</span>
                  <span>{t('total')}</span>
                </div>
                <div className="divide-y divide-[#F2E9FC] px-6">
                  {items.map((item) => {
                    const matchedProduct = productById.get(item.productId);
                    const effectiveMrp =
                      matchedProduct?.compareAtPriceInr ?? item.compareAtPriceInr;
                    const unitMrp =
                      effectiveMrp && effectiveMrp > item.unitPriceInr
                        ? effectiveMrp
                        : undefined;
                    return (
                      <div
                        key={item.cartItemId}
                        className="flex gap-5 py-5"
                      >
                        <Link
                          to={`/product/${item.productSlug}`}
                          className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-[#EFE5FA] bg-white p-1.5 transition-colors hover:border-[#6A11CB]/40"
                        >
                          <ProductImage
                            src={item.image}
                            alt={item.productName}
                            aspectClass="aspect-square"
                          />
                        </Link>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              to={`/product/${item.productSlug}`}
                              className="text-sm font-bold text-[#1E1035] hover:text-[#6A11CB]"
                            >
                              {localizeEntity(item.productName, 'name')}
                            </Link>
                            <button
                              type="button"
                              onClick={() => removeItem(item.cartItemId)}
                              aria-label={`${t('remove')} ${localizeEntity(item.productName, 'name')}`}
                              className="cursor-pointer rounded-lg p-1 text-[#8B7AA0] hover:bg-[#FFF0F6] hover:text-[#C81E68]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="font-mono text-[11px] text-[#7A6894]">
                            {t('sku')}: {item.productSku}
                          </p>
                          {Object.keys(item.selectedVariants).length > 0 && (
                            <p className="mt-1 text-xs text-[#594A6B]">
                              {Object.entries(item.selectedVariants)
                                .map(([k, v]) => `${translateVariant(k)}: ${translateVariant(v)}`)
                                .join(' · ')}
                            </p>
                          )}
                          {item.personalizationDetails && (
                            <p className="mt-1 text-xs font-semibold text-[#6A11CB]">
                              {language === 'bn' ? 'কাস্টম নোট' : 'Custom Note'}:{' '}
                              {item.personalizationDetails}
                            </p>
                          )}
                          {item.customPhotoFileName && (
                            <p className="mt-0.5 text-xs font-semibold text-[#FF4D8D]">
                              {language === 'bn' ? 'সংযুক্ত ছবি' : 'Photo Attached'}:{' '}
                              {item.customPhotoFileName}
                            </p>
                          )}

                          <div className="mt-3 flex items-center justify-between">
                            <div className="inline-flex items-center rounded-lg border border-[#DFD2F2] bg-[#FAF6FF]">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(item.cartItemId, item.quantity - 1)
                                }
                                className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#2B0B4E] hover:text-[#6A11CB]"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[28px] text-center font-mono text-xs font-bold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(item.cartItemId, item.quantity + 1)
                                }
                                className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#2B0B4E] hover:text-[#6A11CB]"
                                aria-label="Increase quantity"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <ProductPrice
                              priceInr={item.unitPriceInr * item.quantity}
                              compareAtPriceInr={
                                unitMrp ? unitMrp * item.quantity : undefined
                              }
                              size="sm"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Coupon Row + Scalloped Receipt Paper Price Details & Checkout Button */}
              <div className="space-y-4 lg:col-span-4 lg:sticky lg:top-[132px]">
                {/* Compact Borderless Coupon Section */}
                <div className="space-y-2.5 border-b border-[#EFE3FF] pb-3.5">
                  <form onSubmit={(e) => void handleApplyCoupon(e)} className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A11CB]" />
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder={t('enterPromoCode')}
                        className="h-10 w-full rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] pl-9 pr-3 font-mono text-xs font-bold text-[#2B0B4E] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    {appliedCouponCode ? (
                      <Button
                        type="button"
                        variant="glass"
                        size="sm"
                        onClick={handleRemoveCoupon}
                      >
                        {t('remove')}
                      </Button>
                    ) : (
                      <Button type="submit" variant="glass" size="sm">
                        {t('apply')}
                      </Button>
                    )}
                  </form>

                  {activeCoupons.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeCoupons.slice(0, 3).map((coupon) => (
                        <button
                          key={coupon.id}
                          type="button"
                          onClick={() => void applyCouponCode(coupon.code)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition-colors ${
                            appliedCouponCode === coupon.code
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-[#EBD8FF] bg-[#FAF6FF] text-[#6A11CB] hover:border-[#6A11CB]'
                          }`}
                        >
                          <Ticket className="h-3 w-3" />
                          <span className="font-mono">{coupon.code}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {couponFeedback && (
                    <p
                      className={`text-xs font-semibold ${
                        couponFeedback.type === 'success'
                          ? 'text-emerald-700'
                          : 'text-[#C81E68]'
                      }`}
                    >
                      {couponFeedback.message}
                    </p>
                  )}
                </div>

                {/* Shop Receipt Scalloped Price Details */}
                <PriceDetailsReceipt
                  itemCount={items.reduce((sum, i) => sum + i.quantity, 0)}
                  productPriceInr={pricing.totalMrp}
                  productDiscountInr={pricing.productSavings}
                  couponDiscountInr={couponDiscount}
                  appliedCouponCode={appliedCouponCode}
                  showFreeDeliveryRow
                  grandTotalInr={pricing.totalPayable}
                />

                <button
                  type="button"
                  onClick={() => {
                    if (!customerAccount) {
                      pushToast({
                        title: t('checkoutLoginNotice'),
                        variant: 'info',
                        compact: true,
                      });
                      navigate('/account', {
                        state: { from: '/checkout', reason: 'checkout' },
                      });
                      return;
                    }
                    navigate('/checkout', {
                      state: { couponCode: appliedCouponCode, couponDiscount },
                    });
                  }}
                  className={`${CONTINUE_ACTION_BUTTON_CLASS} h-12 w-full text-[15px]`}
                >
                  <ContinueArrowIcon className="h-[19px] w-[19px]" />
                  <span>{t('proceedToCheckout')}</span>
                </button>

                <div className="flex items-center justify-center gap-4 text-[11px] font-medium text-[#6E5B85]">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {t('checkout')}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5 text-[#6A11CB]" />
                    {t('codLabel')}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

type DesktopCheckoutStep = 1 | 2 | 3;

interface DesktopCheckoutRouterState {
  couponCode?: string;
  couponDiscount?: number;
  selectedAddressId?: string;
}

const DESKTOP_ADDRESS_TYPE_OPTIONS: Array<{
  value: AddressTypeOption;
  label: string;
  Icon: typeof Home;
}> = [
  { value: 'Home', label: 'Home', Icon: Home },
  { value: 'Work', label: 'Work', Icon: Briefcase },
  { value: 'Other', label: 'Other', Icon: MoreHorizontal },
];

export function CheckoutPage() {
  const isDesktop = useIsDesktop();
  const { items, giftWrap, subtotalInr, giftWrapChargeInr, clearCart } = useCart();
  const { customerAccount, isAuthReady } = useAuth();
  const { pushToast } = useToast();
  const {
    language,
    t,
    localizeEntity,
    translateVariant,
    translatePlace,
  } = useLanguage();
  const localizeAddressTypeLabel = (raw?: string) => {
    const normalized = normalizeAddressType(raw);
    return normalized === 'Home'
      ? t('homeLabel')
      : normalized === 'Work'
        ? t('workLabel')
        : t('otherLabel');
  };
  const { data: settings } = useStoreSettings();
  const { data: savedAddresses } = useSavedAddresses(customerAccount?.id);
  const { data: products } = useProducts();
  const { data: coupons } = useCoupons();
  const navigate = useNavigate();
  const location = useLocation();
  const routerState = (location.state ?? null) as DesktopCheckoutRouterState | null;

  const activeZones = settings?.deliveryZones.filter((z) => z.isActive) ?? [];
  const activeCoupons = useMemo(() => coupons.filter((c) => c.isActive), [coupons]);

  // Only read unscoped localStorage addresses in pure local fallback mode;
  // when Supabase is active, load addresses strictly for the signed-in customer.
  const [initialSavedAddress] = useState<SavedAddress | null>(() => {
    if (isSupabaseConfigured()) return null;
    const stored = readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []);
    if (routerState?.selectedAddressId) {
      const matched = stored.find((a) => a.id === routerState.selectedAddressId);
      if (matched) return matched;
    }
    return pickSavedAddress(stored);
  });

  const [step, setStep] = useState<DesktopCheckoutStep>(initialSavedAddress ? 2 : 1);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    initialSavedAddress?.id ?? null
  );
  const [addressHydrated, setAddressHydrated] = useState<boolean>(
    Boolean(initialSavedAddress)
  );

  const [fullName, setFullName] = useState(
    initialSavedAddress?.fullName ?? customerAccount?.fullName ?? ''
  );
  const [phone, setPhone] = useState(
    normalizePhoneDigits(initialSavedAddress?.phone ?? customerAccount?.phone ?? '')
  );
  const [email, setEmail] = useState(
    initialSavedAddress?.email ?? customerAccount?.email ?? ''
  );
  const [addressLine1, setAddressLine1] = useState(
    initialSavedAddress?.addressLine1 ?? ''
  );
  const [landmark, setLandmark] = useState(initialSavedAddress?.landmark ?? '');
  const [pincode, setPincode] = useState(initialSavedAddress?.pincode ?? '');
  const [stateName, setStateName] = useState(
    initialSavedAddress?.state || 'West Bengal'
  );
  const [city, setCity] = useState(initialSavedAddress?.city || '');
  const [area, setArea] = useState(initialSavedAddress?.area || '');
  const [addressType, setAddressType] = useState<AddressTypeOption>(
    normalizeAddressType(initialSavedAddress?.label)
  );
  const [saveForFuture, setSaveForFuture] = useState(true);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Step 2: Coupon state
  const [couponInput, setCouponInput] = useState(routerState?.couponCode ?? '');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | undefined>(
    routerState?.couponCode
  );
  const [couponDiscount, setCouponDiscount] = useState(
    routerState?.couponDiscount ?? 0
  );
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Step 3: Payment state (COD active, UPI Coming Soon)
  const [paymentMethod] = useState<'cod'>('cod');
  const [submitting, setSubmitting] = useState(false);

  const lastAccountIdRef = useRef<string | undefined>(customerAccount?.id);

  // Enforce mandatory customer login before accessing checkout
  useEffect(() => {
    if (!isAuthReady || customerAccount) return;
    pushToast({
      title: t('checkoutLoginNotice'),
      variant: 'info',
      compact: true,
    });
    navigate('/account', {
      replace: true,
      state: { from: '/checkout', reason: 'checkout' },
    });
  }, [isAuthReady, customerAccount, navigate, pushToast, t]);

  // Reset form hydration cleanly if the signed-in customer switches accounts
  useEffect(() => {
    if (lastAccountIdRef.current !== customerAccount?.id) {
      lastAccountIdRef.current = customerAccount?.id;
      setAddressHydrated(false);
      setSelectedAddressId(null);
      setFullName(customerAccount?.fullName ?? '');
      setPhone(normalizePhoneDigits(customerAccount?.phone ?? ''));
      setEmail(customerAccount?.email ?? '');
      setAddressLine1('');
      setLandmark('');
      setPincode('');
      setCity('');
      setArea('');
      setStep(1);
    }
  }, [customerAccount]);

  // Auto-fill account email/name/phone if still blank
  useEffect(() => {
    if (customerAccount?.email && !email) {
      setEmail(customerAccount.email);
    }
    if (customerAccount?.fullName && !fullName && !addressHydrated) {
      setFullName(customerAccount.fullName);
    }
    if (customerAccount?.phone && !phone && !addressHydrated) {
      setPhone(normalizePhoneDigits(customerAccount.phone));
    }
  }, [customerAccount, email, fullName, phone, addressHydrated]);

  // Hydrate saved address strictly from the signed-in customer's Supabase savedAddresses
  useEffect(() => {
    if (addressHydrated || savedAddresses.length === 0) return;
    const preferred =
      (routerState?.selectedAddressId
        ? savedAddresses.find((a) => a.id === routerState.selectedAddressId)
        : null) ?? pickSavedAddress(savedAddresses);
    if (!preferred) return;

    setSelectedAddressId(preferred.id);
    setFullName(preferred.fullName || customerAccount?.fullName || '');
    setPhone(normalizePhoneDigits(preferred.phone || customerAccount?.phone || ''));
    setEmail(customerAccount?.email || preferred.email || '');
    setAddressLine1(preferred.addressLine1 || '');
    setLandmark(preferred.landmark ?? '');
    setPincode(preferred.pincode || '');
    setStateName(preferred.state || 'West Bengal');
    setCity(preferred.city || '');
    setArea(preferred.area || '');
    setAddressType(normalizeAddressType(preferred.label));
    setAddressHydrated(true);
    setStep(2);
  }, [savedAddresses, addressHydrated, routerState?.selectedAddressId, customerAccount]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const pricing = useMemo(() => {
    const calc = calculateCartPricing({
      items,
      productById,
      couponDiscountInr: couponDiscount,
      giftWrapChargeInr,
      deliveryChargeInr: 0,
    });
    return {
      totalMrp: calc.originalSubtotalInr,
      productSavings: calc.productDiscountInr,
      productDiscountPercent: calc.productDiscountPercent,
      totalSavings: calc.totalDiscountInr,
      totalDiscountPercent: calc.totalDiscountPercent,
      grandTotalInr: calc.grandTotalInr,
      calc,
    };
  }, [items, productById, giftWrapChargeInr, couponDiscount]);

  const {
    loading: pinLoading,
    error: pinLookupError,
    suggestions: pinSuggestions,
    triggerLookup: triggerPinLookup,
    resetLookup: resetPinLookup,
  } = usePincodeSuggestions();

  function applySavedAddressToForm(addr: SavedAddress) {
    setSelectedAddressId(addr.id);
    setFullName(addr.fullName);
    setPhone(normalizePhoneDigits(addr.phone));
    setEmail(addr.email || customerAccount?.email || '');
    setAddressLine1(addr.addressLine1);
    setLandmark(addr.landmark ?? '');
    setPincode(addr.pincode);
    setStateName(addr.state || 'West Bengal');
    setCity(addr.city || '');
    setArea(addr.area || '');
    setAddressType(normalizeAddressType(addr.label));
    setFormErrors({});
    resetPinLookup();
  }

  function handlePinChange(rawValue: string) {
    const cleanPin = rawValue.replace(/\D/g, '').slice(0, 6);
    setPincode(cleanPin);
    if (formErrors.pincode) {
      setFormErrors((prev) => ({ ...prev, pincode: '' }));
    }
    void triggerPinLookup(cleanPin, (info) => {
      setStateName(info.state);
      if (info.district) setCity(info.district);
      if (info.locality) setArea(info.locality);
    });
  }

  function handleSelectPinSuggestion(item: PincodeSuggestion) {
    setArea(item.locality || item.postOffice);
    if (item.district) setCity(item.district);
    if (item.state) setStateName(item.state);
    setFormErrors((prev) => ({ ...prev, area: '', city: '', state: '', pincode: '' }));
  }

  async function handleContinueFromStep1(e: React.FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};

    const nameCheck = validateRequired(fullName, 'Full name');
    if (!nameCheck.valid) errors.fullName = nameCheck.error!;

    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.valid) errors.phone = phoneCheck.error!;

    if (email.trim()) {
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) errors.email = emailCheck.error!;
    }

    const addrCheck = validateRequired(addressLine1, 'House / Street address');
    if (!addrCheck.valid) errors.addressLine1 = addrCheck.error!;

    const pinCheck = validateIndianPincode(pincode);
    if (!pinCheck.valid) errors.pincode = pinCheck.error!;

    if (!stateName.trim()) {
      errors.state =
        language === 'bn' ? 'অনুগ্রহ করে আপনার রাজ্য নির্বাচন করুন।' : 'Please select your state.';
    }
    if (!city.trim()) {
      errors.city =
        language === 'bn' ? 'অনুগ্রহ করে শহর বা জেলা লিখুন।' : 'Please enter city or district.';
    }
    if (!area.trim()) {
      errors.area =
        language === 'bn' ? 'অনুগ্রহ করে এলাকা বা অঞ্চল লিখুন।' : 'Please enter area or locality.';
    }

    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    if (saveForFuture) {
      const defaultZone = activeZones[0];
      const payload: SavedAddress = {
        id: selectedAddressId ?? `addr-${Date.now()}`,
        label: addressType,
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || customerAccount?.email || '',
        addressLine1: addressLine1.trim(),
        landmark: landmark.trim() || undefined,
        area: area.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
        deliveryZoneId: defaultZone?.id ?? 'zone-jalchak',
        isDefault: savedAddresses.length === 0,
        createdAt: new Date().toISOString(),
      };
      await services.community.saveAddress(payload);
      setSelectedAddressId(payload.id);
    }

    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleApplyCoupon(codeToTry: string) {
    const clean = codeToTry.trim().toUpperCase();
    if (!clean) {
      setCouponFeedback({ type: 'error', message: t('enterValidCoupon') });
      return;
    }
    const res = await services.promotions.validateCoupon(clean, subtotalInr);
    if (!res.valid) {
      setCouponDiscount(0);
      setAppliedCouponCode(undefined);
      setCouponFeedback({ type: 'error', message: res.message });
      return;
    }
    setCouponInput(res.coupon?.code ?? clean);
    setAppliedCouponCode(res.coupon?.code ?? clean);
    setCouponDiscount(res.discountInr);
    setCouponFeedback({ type: 'success', message: res.message });
  }

  async function handlePlaceOrder() {
    if (submitting || items.length === 0) return;
    if (!customerAccount) {
      pushToast({
        title: t('checkoutLoginNotice'),
        variant: 'info',
        compact: true,
      });
      navigate('/account', {
        replace: true,
        state: { from: '/checkout', reason: 'checkout' },
      });
      return;
    }
    setSubmitting(true);
    try {
      const matchedZone =
        activeZones.find(
          (z) => z.name.toLowerCase() === city.trim().toLowerCase()
        ) ?? activeZones[0];
      const zoneId = matchedZone?.id ?? 'zone-jalchak';
      const zoneName = city.trim() || matchedZone?.name || 'Jalchak';
      const zoneState = stateName.trim() || matchedZone?.state || 'West Bengal';

      const created = await services.orders.createDemoOrder({
        customerAccountId: customerAccount?.id,
        customer: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || customerAccount?.email || '',
          addressLine1: addressLine1.trim(),
          addressLine2: landmark.trim() || area.trim() || undefined,
          deliveryZoneId: zoneId,
          deliveryZoneNameSnapshot: zoneName,
          city: zoneName,
          state: zoneState,
          pincode: pincode.trim(),
        },
        items: items.map((item) => {
          const matched = productById.get(item.productId);
          const itemCalc = calculateItemPricing({
            sellingUnitPriceInr: matched ? matched.priceInr : item.unitPriceInr,
            originalUnitPriceInr:
              matched?.compareAtPriceInr ?? item.compareAtPriceInr,
            quantity: item.quantity,
          });
          return {
            productId: item.productId,
            productNameSnapshot: item.productName,
            productSkuSnapshot: item.productSku,
            unitPriceInrSnapshot: itemCalc.sellingUnitPriceInr,
            originalUnitPriceInrSnapshot: itemCalc.hasDiscount
              ? itemCalc.originalUnitPriceInr
              : undefined,
            discountPercentSnapshot: itemCalc.hasDiscount
              ? itemCalc.discountPercent
              : undefined,
            discountAmountInrSnapshot: itemCalc.hasDiscount
              ? itemCalc.lineDiscountInr
              : undefined,
            quantity: itemCalc.quantity,
            lineTotalInr: itemCalc.lineSellingTotalInr,
            selectedVariants: { ...item.selectedVariants },
            personalizationDetails: item.personalizationDetails,
            customPhotoFileName: item.customPhotoFileName,
            imageSnapshot: item.image,
          };
        }),
        giftWrap,
        subtotalInr: pricing.calc.sellingSubtotalInr,
        originalSubtotalInr: pricing.calc.hasProductDiscount
          ? pricing.calc.originalSubtotalInr
          : undefined,
        productDiscountInr: pricing.calc.hasProductDiscount
          ? pricing.calc.productDiscountInr
          : undefined,
        couponDiscountInr: couponDiscount,
        giftWrapChargeInr,
        discountInr: couponDiscount,
        deliveryChargeInr: 0,
        grandTotalInr: pricing.grandTotalInr,
        couponCode: couponDiscount > 0 ? appliedCouponCode : undefined,
        paymentMethod: 'Cash on Delivery (COD)',
      });

      clearCart();
      navigate(`/order-confirmation/${created.orderNumber}`, { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  const formattedAddressPreview = formatFullAddress({
    id: selectedAddressId ?? 'preview',
    label: addressType,
    fullName,
    phone,
    email,
    addressLine1,
    landmark,
    area,
    city: city || 'Jalchak',
    state: stateName || 'West Bengal',
    pincode,
    deliveryZoneId: 'zone-jalchak',
    isDefault: false,
    createdAt: '',
  });

  const STEPS: Array<{ num: DesktopCheckoutStep; label: string }> = [
    { num: 1, label: t('deliveryAddress') },
    { num: 2, label: t('orderSummary') },
    { num: 3, label: t('paymentMethod') },
  ];

  if (!isAuthReady) {
    return (
      <div className="flex min-h-[55vh] w-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E6D4FF] border-t-[#6A11CB]" />
      </div>
    );
  }

  if (!customerAccount) {
    return null;
  }

  if (!isDesktop) {
    return (
      <div className="-mx-3.5 -my-4 sm:-mx-6 sm:-my-5">
        <Suspense fallback={<ViewportLoadingSpinner />}>
          <LazyMobileCheckoutPage />
        </Suspense>
      </div>
    );
  }

  return (
    <div>
        {items.length === 0 ? (
          <div className="mx-auto my-6 max-w-2xl rounded-3xl border border-[#EFE3FF] bg-white py-6 shadow-[0_8px_24px_-16px_rgba(106,17,203,0.12)]">
            <EmptyCartView />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top Header + 3-Step Progress Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EFE5FA] pb-5">
              <div>
                <Link
                  to="/cart"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6A11CB] transition-colors hover:text-[#FF4D8D]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t('myCart')}</span>
                </Link>
                <h1 className="mt-1 font-display text-[28px] font-extrabold leading-tight tracking-tight text-[#181028]">
                  {t('checkout')}
                </h1>
              </div>

              <ol
                aria-label="Checkout progress"
                className="flex items-center gap-2.5"
              >
                {STEPS.map((s, idx) => {
                  const completed = step > s.num;
                  const active = step === s.num;
                  return (
                    <li key={s.num} className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={s.num > step}
                        onClick={() => {
                          if (s.num < step) setStep(s.num);
                        }}
                        className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          active
                            ? 'bg-[#6A11CB] text-white'
                            : completed
                              ? 'cursor-pointer bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'cursor-default border border-[#EFE5FA] bg-[#FCFAFF] text-[#8E7CA8]'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : completed
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white text-[#8E7CA8]'
                          }`}
                        >
                          {completed ? <Check className="h-3 w-3" /> : s.num}
                        </span>
                        <span>{s.label}</span>
                      </button>
                      {idx < STEPS.length - 1 && (
                        <ChevronRight className="h-4 w-4 text-[#C6B3DE]" />
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Main 2-Column Checkout Grid */}
            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              {/* Left Active Step Column */}
              <div className="space-y-5 lg:col-span-7">
                {/* STEP 1: ADDRESS FORM */}
                {step === 1 && (
                  <form
                    onSubmit={(e) => void handleContinueFromStep1(e)}
                    className="space-y-5 rounded-2xl border border-[#EAE0F6] bg-white p-7"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-extrabold text-[#1E1035]">
                          1 · {t('deliveryAddress')}
                        </h2>
                        <p className="text-xs text-[#685782]">
                          {t('contactDetails')}
                        </p>
                      </div>
                      <Link
                        to="/addresses"
                        className="text-xs font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
                      >
                        {t('savedAddresses')} →
                      </Link>
                    </div>

                    {/* Quick-Select Saved Addresses */}
                    {savedAddresses.length > 0 && (
                      <div className="rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] p-3.5">
                        <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6A11CB]">
                          <MapPin className="h-3.5 w-3.5 text-[#FF4D8D]" />
                          <span>{t('useSavedAddress')}</span>
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {savedAddresses.map((addr) => {
                            const selected = selectedAddressId === addr.id;
                            return (
                              <button
                                key={addr.id}
                                type="button"
                                onClick={() => applySavedAddressToForm(addr)}
                                className={`cursor-pointer rounded-xl border p-3 text-left transition-all ${
                                  selected
                                    ? 'border-[#6A11CB] bg-white shadow-xs ring-1 ring-[#6A11CB]/25'
                                    : 'border-[#EBD8FF] bg-white/80 hover:border-[#6A11CB]/50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[#1E1035]">
                                    {addr.fullName}
                                  </span>
                                  <span className="rounded bg-[#F4EBFF] px-1.5 py-0.5 text-[10px] font-bold text-[#6A11CB]">
                                    {localizeAddressTypeLabel(addr.label)}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-[11px] text-[#594A6B]">
                                  {translatePlace(formatFullAddress(addr))}
                                </p>
                                <p className="mt-1 font-mono text-[11px] text-[#7A6894]">
                                  +91 {normalizePhoneDigits(addr.phone)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 9-Field Compact Structured Address Form */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('fullName')} *
                        </label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={t('fullName')}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.fullName && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.fullName}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('phoneNumber')} *
                        </label>
                        <div className="mt-1 flex h-10 items-center overflow-hidden rounded-xl border border-[#DFD2F2] bg-white focus-within:border-[#6A11CB]">
                          <span className="flex h-full items-center border-r border-[#EFE3FF] bg-[#FAF6FF] px-3 text-xs font-bold text-[#6A11CB]">
                            +91
                          </span>
                          <input
                            type="tel"
                            maxLength={10}
                            value={phone}
                            onChange={(e) =>
                              setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                            }
                            placeholder={t('phoneNumber')}
                            className="h-full w-full px-3 text-sm text-[#1E1035] focus:outline-none"
                          />
                        </div>
                        {formErrors.phone && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.phone}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('emailAddress')}
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.email && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.email}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('addressLine')} *
                        </label>
                        <input
                          type="text"
                          value={addressLine1}
                          onChange={(e) => setAddressLine1(e.target.value)}
                          placeholder={t('addressLine')}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.addressLine1 && (
                          <p className="mt-1 text-xs text-[#C81E68]">
                            {formErrors.addressLine1}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('landmarkOptional')}
                        </label>
                        <input
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          placeholder={t('landmarkOptional')}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('pincode')} *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={pincode}
                          onChange={(e) => handlePinChange(e.target.value)}
                          placeholder="700001 / 721155"
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 font-mono text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.pincode && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.pincode}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('state')} *
                        </label>
                        <select
                          value={stateName}
                          onChange={(e) => setStateName(e.target.value)}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3 text-sm font-medium text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        >
                          {(!INDIAN_STATES.includes(stateName) && stateName
                            ? [stateName, ...INDIAN_STATES]
                            : INDIAN_STATES
                          ).map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        {formErrors.state && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.state}</p>
                        )}
                      </div>

                      {(pinLoading || pinLookupError || pinSuggestions.length > 0) && (
                        <div className="sm:col-span-2">
                          <PincodeSuggestionsBox
                            pincode={pincode}
                            loading={pinLoading}
                            error={pinLookupError}
                            suggestions={pinSuggestions}
                            selectedLocality={area}
                            onSelectSuggestion={handleSelectPinSuggestion}
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('city')} *
                        </label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder={t('city')}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.city && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.city}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#2B0B4E]">
                          {t('areaLocality')} *
                        </label>
                        <input
                          type="text"
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          placeholder={t('areaLocality')}
                          className="mt-1 h-10 w-full rounded-xl border border-[#DFD2F2] bg-white px-3.5 text-sm text-[#1E1035] focus:border-[#6A11CB] focus:outline-none"
                        />
                        {formErrors.area && (
                          <p className="mt-1 text-xs text-[#C81E68]">{formErrors.area}</p>
                        )}
                      </div>
                    </div>

                    {/* Address Type */}
                    <div>
                      <p className="text-xs font-bold text-[#2B0B4E]">{t('addressTypeTitle')} *</p>
                      <div className="mt-2 grid grid-cols-3 gap-2.5">
                        {DESKTOP_ADDRESS_TYPE_OPTIONS.map(({ value, Icon }) => {
                          const active = addressType === value;
                          const labelText =
                            value === 'Home'
                              ? t('homeLabel')
                              : value === 'Work'
                                ? t('workLabel')
                                : t('otherLabel');
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setAddressType(value)}
                              className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-bold transition-all ${
                                active
                                  ? 'border-[#6A11CB] bg-[#6A11CB] text-white shadow-xs'
                                  : 'border-[#DFD2F2] bg-white text-[#2B0B4E] hover:border-[#6A11CB]/50'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              <span>{labelText}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#4B3963]">
                      <input
                        type="checkbox"
                        checked={saveForFuture}
                        onChange={(e) => setSaveForFuture(e.target.checked)}
                        className="h-4 w-4 accent-[#6A11CB]"
                      />
                      <span>{t('saveAddress')}</span>
                    </label>

                    <button
                      type="submit"
                      className={`${CONTINUE_ACTION_BUTTON_CLASS} h-12 w-full text-[15px]`}
                    >
                      <ContinueArrowIcon className="h-[19px] w-[19px]" />
                      <span>{t('continueBtn')}</span>
                    </button>
                  </form>
                )}

                {/* STEP 2: CONFIRM DETAILS */}
                {step === 2 && (
                  <div className="space-y-5">
                    {/* Delivering To Card */}
                    <div className="rounded-2xl border border-[#EFE3FF] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF5FF] text-[#6A11CB]">
                            <MapPin className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-bold uppercase tracking-wider text-[#7A6894]">
                                {t('deliveryAddress')}
                              </p>
                              <span className="rounded bg-[#F4EBFF] px-2 py-0.5 text-[10px] font-bold text-[#6A11CB]">
                                {localizeAddressTypeLabel(addressType)}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-extrabold text-[#1E1035]">
                              {fullName}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-[#594A6B]">
                              {translatePlace(formattedAddressPreview)}
                            </p>
                            <p className="mt-1 text-xs font-semibold text-[#685782]">
                              +91 {phone}
                              {email ? ` · ${email}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className="cursor-pointer rounded-lg border border-[#DFD2F2] bg-[#FAF6FF] px-3 py-1.5 text-xs font-bold text-[#6A11CB] hover:bg-[#F1E4FF]"
                        >
                          {t('change')}
                        </button>
                      </div>
                    </div>

                    {/* Ordered Items Review */}
                    <div className="rounded-2xl border border-[#EFE3FF] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]">
                      <h2 className="mb-3.5 text-base font-extrabold text-[#1E1035]">
                        {t('orderItems')} ({items.reduce((s, i) => s + i.quantity, 0)})
                      </h2>
                      <div className="divide-y divide-[#EFE3FF]">
                        {items.map((item) => (
                          <div
                            key={item.cartItemId}
                            className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0"
                          >
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EFE3FF] bg-[#FAF6FF]">
                              <ProductImage
                                src={item.image}
                                alt={item.productName}
                                aspectClass="aspect-square"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-[#1E1035]">
                                {localizeEntity(item.productName, 'name')}
                              </p>
                              <p className="mt-0.5 text-xs text-[#685782]">
                                {t('qtyShort')}: {item.quantity} · {formatInr(item.unitPriceInr)}{' '}
                                {language === 'bn' ? 'প্রতিটি' : 'each'}
                              </p>
                              {Object.keys(item.selectedVariants).length > 0 && (
                                <p className="mt-0.5 text-xs text-[#594A6B]">
                                  {Object.entries(item.selectedVariants)
                                    .map(([k, v]) => `${translateVariant(k)}: ${translateVariant(v)}`)
                                    .join(' · ')}
                                </p>
                              )}
                              {item.personalizationDetails && (
                                <p className="mt-0.5 text-xs font-semibold text-[#6A11CB]">
                                  {language === 'bn' ? 'নোট' : 'Note'}: {item.personalizationDetails}
                                </p>
                              )}
                              {item.customPhotoFileName && (
                                <p className="text-xs font-semibold text-[#FF4D8D]">
                                  {language === 'bn' ? 'ছবি' : 'Photo'}: {item.customPhotoFileName}
                                </p>
                              )}
                            </div>
                            <span className="font-mono text-sm font-extrabold tabular-nums text-[#6A11CB]">
                              {formatInr(item.unitPriceInr * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Apply Coupon Card */}
                    <div className="rounded-2xl border border-[#EFE3FF] bg-white p-5 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]">
                      <h3 className="text-sm font-extrabold text-[#1E1035]">
                        {t('applyCoupon')}
                      </h3>
                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder={t('enterPromoCode')}
                          className="h-10 flex-1 rounded-xl border border-[#DFD2F2] bg-[#FAF8FC] px-3.5 font-mono text-xs font-bold text-[#2B0B4E] focus:border-[#6A11CB] focus:bg-white focus:outline-none"
                        />
                        <Button
                          type="button"
                          variant="glass"
                          size="sm"
                          onClick={() => void handleApplyCoupon(couponInput)}
                        >
                          {t('apply')}
                        </Button>
                      </div>
                      {activeCoupons.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {activeCoupons.slice(0, 4).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => void handleApplyCoupon(c.code)}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition-colors ${
                                appliedCouponCode === c.code
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : 'border-[#EBD8FF] bg-[#FAF6FF] text-[#6A11CB] hover:border-[#6A11CB]'
                              }`}
                            >
                              <Ticket className="h-3 w-3" />
                              <span className="font-mono">{c.code}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {couponFeedback && (
                        <p
                          className={`mt-2 text-xs font-semibold ${
                            couponFeedback.type === 'success'
                              ? 'text-emerald-700'
                              : 'text-[#C81E68]'
                          }`}
                        >
                          {couponFeedback.message}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setStep(3);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`${CONTINUE_ACTION_BUTTON_CLASS} h-12 w-full text-[15px]`}
                    >
                      <ContinueArrowIcon className="h-[19px] w-[19px]" />
                      <span>{t('continueBtn')}</span>
                    </button>
                  </div>
                )}

                {/* STEP 3: PAYMENT METHOD */}
                {step === 3 && (
                  <div className="space-y-5 rounded-2xl border border-[#EFE3FF] bg-white p-6 shadow-[0_8px_24px_-14px_rgba(106,17,203,0.12)]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-extrabold text-[#1E1035]">
                          3 · {t('paymentMethod')}
                        </h2>
                        <p className="text-xs text-[#685782]">
                          {t('codDesc')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="cursor-pointer text-xs font-bold text-[#6A11CB] hover:text-[#FF4D8D]"
                      >
                        ← {t('back')}
                      </button>
                    </div>

                    <div className="space-y-3">
                      {/* Active Cash on Delivery (COD) */}
                      <div className="flex items-start justify-between gap-4 rounded-xl border-2 border-[#6A11CB] bg-[#FAF6FF] p-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#6A11CB] bg-[#6A11CB] text-white">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <PackageCheck className="h-4 w-4 text-[#6A11CB]" />
                              <span className="text-sm font-extrabold text-[#1E1035]">
                                {t('codLabel')}
                              </span>
                              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                {t('available')}
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-[#594A6B]">
                              {t('codDesc')}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-extrabold text-[#6A11CB]">
                          {formatInr(pricing.grandTotalInr)}
                        </span>
                      </div>

                      {/* UPI Coming Soon / Temporarily Unavailable */}
                      <div className="flex items-start justify-between gap-4 rounded-xl border border-[#EFE3FF] bg-[#FAFAFC] p-4 opacity-70">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#D4C7E5] bg-white text-[#9D8BB5]">
                            <Ban className="h-3 w-3" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <CreditCard className="h-4 w-4 text-[#7A6894]" />
                              <span className="text-sm font-bold text-[#4B3963]">
                                {t('onlinePaymentLabel')} (UPI)
                              </span>
                              <span className="rounded bg-neutral-200 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
                                {language === 'bn' ? 'শীঘ্রই আসছে' : 'Coming Soon'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#6E5B85]">
                              {language === 'bn'
                                ? 'UPI অনলাইন পেমেন্ট সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে ক্যাশ অন ডেলিভারি (COD)-এর মাধ্যমে অর্ডার করুন।'
                                : 'UPI online payment is temporarily unavailable. Please place your order using Cash on Delivery.'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Compact Delivering To Confirmation */}
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#EFE3FF] bg-[#FCFAFF] px-4 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[#1E1035]">
                          {t('deliveryAddress')}: {fullName} ({localizeAddressTypeLabel(addressType)})
                        </p>
                        <p className="truncate text-[#685782]">
                          {translatePlace(formattedAddressPreview)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="shrink-0 cursor-pointer font-bold text-[#6A11CB] hover:underline"
                      >
                        {t('edit')}
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={submitting || paymentMethod !== 'cod'}
                      onClick={() => void handlePlaceOrder()}
                      className={`${PLACE_ORDER_ACTION_BUTTON_CLASS} h-12 w-full text-[15px]`}
                    >
                      <PlaceOrderBagIcon className="h-[19px] w-[19px]" />
                      <span>
                        {submitting
                          ? t('placingOrder')
                          : `${t('placeOrder')} · ${formatInr(pricing.grandTotalInr)}`}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right Sticky Order Price Summary */}
              <aside className="space-y-4 rounded-2xl border border-[#EAE0F6] bg-white p-6 lg:col-span-5 lg:sticky lg:top-[132px]">
                <h2 className="text-base font-extrabold text-[#1E1035]">
                  {t('orderSummary')} ({items.reduce((s, i) => s + i.quantity, 0)} {t('items')})
                </h2>

                <ul className="divide-y divide-[#F3EAFF] text-xs">
                  {items.map((item) => {
                    const matched = productById.get(item.productId);
                    const itemCalc = calculateItemPricing({
                      sellingUnitPriceInr: matched ? matched.priceInr : item.unitPriceInr,
                      originalUnitPriceInr:
                        matched?.compareAtPriceInr ?? item.compareAtPriceInr,
                      quantity: item.quantity,
                    });
                    return (
                      <li key={item.cartItemId} className="flex items-center gap-3 py-2.5 first:pt-0">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#EFE3FF] bg-[#FAF6FF]">
                          <ProductImage
                            src={item.image}
                            alt={item.productName}
                            aspectClass="aspect-square"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-[#1E1035]">
                            {localizeEntity(item.productName, 'name')}
                          </p>
                          <p className="text-[11px] text-[#685782]">
                            {t('qtyShort')}: {item.quantity}
                            {itemCalc.hasDiscount && (
                              <span className="ml-1.5 font-semibold text-emerald-700">
                                · {itemCalc.discountPercent}% OFF (Save {formatInr(itemCalc.lineDiscountInr)})
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {itemCalc.hasDiscount && (
                            <p className="font-mono text-[10.5px] tabular-nums text-[#8E8899] line-through">
                              {formatInr(itemCalc.lineOriginalTotalInr)}
                            </p>
                          )}
                          <span className="font-mono font-bold tabular-nums text-[#6A11CB]">
                            {formatInr(itemCalc.lineSellingTotalInr)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <dl className="space-y-2 border-t border-[#EFE3FF] pt-3.5 text-sm">
                  {pricing.productSavings > 0 && (
                    <>
                      <div className="flex justify-between text-[#594A6B]">
                        <span>Original Price</span>
                        <span className="font-mono font-semibold tabular-nums text-[#7B6496] line-through">
                          {formatInr(pricing.totalMrp)}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          {t('productDiscount')} ({pricing.productDiscountPercent}%)
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatInr(pricing.productSavings)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-[#594A6B]">
                    <span>{t('subtotal')}</span>
                    <span className="font-mono font-bold tabular-nums text-[#1E1035]">
                      {formatInr(pricing.calc.sellingSubtotalInr)}
                    </span>
                  </div>
                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>{t('couponDiscount')} ({appliedCouponCode})</span>
                      <span className="font-mono font-bold tabular-nums">
                        -{formatInr(couponDiscount)}
                      </span>
                    </div>
                  )}
                  {giftWrapChargeInr > 0 && (
                    <div className="flex justify-between text-[#594A6B]">
                      <span>Gift Wrap</span>
                      <span className="font-mono font-bold tabular-nums text-[#1E1035]">
                        +{formatInr(giftWrapChargeInr)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#594A6B]">
                    <span>{t('deliveryCharge')}</span>
                    <span className="font-bold text-emerald-700">{t('free')}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#EFE3FF] pt-3 text-base font-extrabold text-[#1E1035]">
                    <span>{t('grandTotal')}</span>
                    <span className="font-mono tabular-nums text-[#6A11CB]">
                      {formatInr(pricing.grandTotalInr)}
                    </span>
                  </div>
                </dl>

                {pricing.totalSavings > 0 && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-800">
                    <BadgePercent className="h-4 w-4 shrink-0" />
                    <span>
                      You Save: {formatInr(pricing.totalSavings)}
                      {pricing.totalDiscountPercent > 0 ? ` (${pricing.totalDiscountPercent}% OFF)` : ''}
                    </span>
                  </div>
                )}
              </aside>
            </div>
          </div>
        )}
      </div>
  );
}

export function OrderConfirmationPage() {
  const isDesktop = useIsDesktop();
  const { orderNumber } = useParams();
  const location = useLocation();
  const navState = location.state as {
    orderJustPlaced?: boolean;
    createdOrder?: DemoOrder;
  } | null;
  const initialOrder =
    navState?.createdOrder && navState.createdOrder.orderNumber === orderNumber
      ? navState.createdOrder
      : null;

  const {
    language,
    t,
    localizeEntity,
    translatePaymentMethod,
    translatePlace,
    formatDate,
  } = useLanguage();
  const [order, setOrder] = useState<DemoOrder | null>(initialOrder);
  const [loading, setLoading] = useState(!initialOrder);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (initialOrder) {
      setOrder(initialOrder);
      setLoading(false);
      return;
    }
    let active = true;
    if (orderNumber) {
      void services.orders
        .getOrderByNumber(orderNumber)
        .then((res) => {
          if (active) setOrder(res);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [orderNumber, initialOrder]);

  useEffect(() => {
    if (!loading && order && navState?.orderJustPlaced) {
      void playMobileOrderSuccessSound(order.orderNumber);
    }
  }, [loading, order, navState?.orderJustPlaced]);

  if (loading) {
    return (
      <div className="mx-auto max-w-md bg-white px-4 py-12">
        <div className="h-72 animate-pulse rounded-[18px] bg-[#F5ECFF]" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <EmptyState
          title={t('noOrdersYet')}
          description={t('noOrdersDesc')}
          action={
            <Link to="/my-orders">
              <Button size="sm">{t('myOrders')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const orderPricing = calculateOrderPricing(order);
  const totalProductCount = orderPricing.itemCount;

  const addressParts = [
    order.customer.addressLine1,
    order.customer.addressLine2,
    translatePlace(order.customer.city),
    order.customer.state ? translatePlace(order.customer.state) : '',
  ]
    .map((part) => (part ?? '').trim())
    .filter(Boolean);

  const uniqueAddressParts = addressParts.filter(
    (part, index) =>
      index === 0 ||
      !addressParts
        .slice(0, index)
        .some((prev) => prev.toLowerCase() === part.toLowerCase())
  );

  const fullDeliveryAddress = order.customer.pincode
    ? `${uniqueAddressParts.join(', ')} - ${order.customer.pincode}`
    : uniqueAddressParts.join(', ');

  const formattedOrderDateTime =
    language === 'bn'
      ? formatDate(order.createdAt, {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : formatDateTime(order.createdAt).replace(/\b(am|pm)\b/i, (meridiem) =>
          meridiem.toUpperCase()
        );

  return (
    <div className="-mx-3.5 -my-4 min-h-[calc(100dvh-110px)] bg-white px-3.5 pb-24 pt-4 sm:-mx-6 sm:-my-5 lg:mx-auto lg:my-0 lg:min-h-0 lg:max-w-xl lg:px-0 lg:pb-12 lg:pt-8">
      <div className="mx-auto flex w-full max-w-[460px] flex-col items-center text-center lg:max-w-[540px]">
        {/* 1. Order Confirmed Section: Mount Lottie ONLY on Mobile, static icon on Desktop */}
        {!isDesktop ? (
          <Suspense
            fallback={
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#22B51E] ring-[7px] ring-[#EAF8E8]">
                <Check className="h-7 w-7 text-white stroke-[3.4]" aria-hidden="true" />
              </div>
            }
          >
            <LazyMobileOrderSuccessLottie
              orderKey={order.orderNumber}
              label={t('orderConfirmedTitle')}
            />
          </Suspense>
        ) : (
          <div
            role="img"
            aria-label={t('orderConfirmedTitle')}
            className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#22B51E] ring-[9px] ring-[#EAF8E8]"
          >
            <Check
              className="h-9 w-9 text-white stroke-[3.4]"
              aria-hidden="true"
            />
          </div>
        )}

        <div className="mt-1.5 lg:mt-5">
          <h1 className="text-[20px] font-extrabold leading-tight tracking-[-0.02em] text-[#230B44] min-[390px]:text-[21px] lg:text-[28px]">
            {t('orderConfirmedTitle')}
          </h1>
          <p className="mt-1 text-[12px] leading-[1.4] text-[#554B68] min-[390px]:text-[12.5px] lg:mt-1.5 lg:text-[14px] lg:leading-[1.5]">
            {language === 'en' ? (
              <>
                Thank you for shopping with{' '}
                <span className="font-bold text-[#230B44]">GiftKart</span>.
                <br />
                Your order has been placed successfully.
              </>
            ) : (
              t('orderConfirmedDesc')
            )}
          </p>
        </div>

        {/* 2, 3 & 4. Unified Compact Order Summary Card */}
        <div className="mt-3.5 w-full overflow-hidden rounded-[14px] border border-[#E7DFF2] bg-white text-left lg:mt-6 lg:rounded-[18px]">
          {/* Order Items Header */}
          <div className="flex items-center gap-2 border-b border-[#EFE8FA] bg-[#FAF6FF] px-3 py-2 lg:gap-2.5 lg:px-4 lg:py-3">
            <ShoppingBag
              className="h-4 w-4 shrink-0 text-[#6A11CB] stroke-[2.1] lg:h-[19px] lg:w-[19px]"
              aria-hidden="true"
            />
            <h2 className="text-[13.5px] font-extrabold tracking-[-0.01em] text-[#230B44] lg:text-[15.5px]">
              {t('orderItems')} ({totalProductCount})
            </h2>
          </div>

          {/* Order Items List (Compact Single-Row Product Items) */}
          <ul className="divide-y divide-[#F1EBF8] px-3 lg:px-4">
            {orderPricing.items.map((entry, idx) => {
              const { item } = entry;
              return (
                <li
                  key={`${item.productSkuSnapshot}-${idx}`}
                  className="flex items-center gap-2.5 py-2.5 lg:gap-3.5 lg:py-3.5"
                >
                  <div className="h-11 w-12 shrink-0 overflow-hidden rounded-[8px] border border-[#EFEAF6] bg-[#F7F6FA] lg:h-[62px] lg:w-[68px] lg:rounded-[10px]">
                    <ProductImage
                      src={item.imageSnapshot}
                      alt={item.productNameSnapshot}
                      aspectClass="h-full w-full"
                      eager
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 lg:block">
                      <p className="text-[12.5px] font-bold leading-snug text-[#230B44] lg:line-clamp-2 lg:text-[14.5px]">
                        {localizeEntity(item.productNameSnapshot, 'name')}
                      </p>
                      <span className="shrink-0 text-[11px] font-medium text-[#655B7A] lg:mt-1 lg:block lg:text-[13px]">
                        {t('qtyShort')}: {item.quantity}
                        {entry.hasDiscount && (
                          <span className="ml-1.5 font-bold text-[#15803D]">
                            · {entry.discountPercent}% OFF (Save {formatInr(entry.lineDiscountInr)})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 pl-1 text-right">
                    {entry.hasDiscount && (
                      <p className="text-[11px] font-semibold tabular-nums text-[#8E8899] line-through">
                        {formatInr(entry.lineOriginalTotalInr)}
                      </p>
                    )}
                    <span className="text-[13.5px] font-extrabold tabular-nums text-[#F0127A] lg:text-[15.5px]">
                      {formatInr(entry.lineSellingTotalInr)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Order Information Rows (Compact Single Rows) */}
          <div className="divide-y divide-[#F1EBF8] border-t border-[#EFE8FA] px-3 lg:px-4">
            <div className="flex items-start gap-2 py-2 lg:gap-3 lg:py-3">
              <div className="flex w-[118px] shrink-0 items-center gap-1.5 text-[#5C5170] min-[390px]:w-[126px] lg:w-[162px] lg:gap-2">
                <MapPin
                  className="h-3.5 w-3.5 shrink-0 text-[#230B44] stroke-[1.85] lg:h-[17px] lg:w-[17px]"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap text-[11.5px] font-medium leading-tight min-[390px]:text-[12px] lg:text-[13px]">
                  {t('deliveryAddress')}
                </span>
              </div>
              <span
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-px shrink-0 bg-[#E6DDF2] lg:h-4"
              />
              <span className="min-w-0 flex-1 break-words text-right text-[11.5px] font-bold leading-snug text-[#230B44] min-[390px]:text-[12px] lg:text-[13px]">
                {fullDeliveryAddress}
              </span>
            </div>

            <div className="flex items-center gap-2 py-2 lg:gap-3 lg:py-3">
              <div className="flex w-[118px] shrink-0 items-center gap-1.5 text-[#5C5170] min-[390px]:w-[126px] lg:w-[162px] lg:gap-2">
                <CreditCard
                  className="h-3.5 w-3.5 shrink-0 text-[#230B44] stroke-[1.85] lg:h-[17px] lg:w-[17px]"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap text-[11.5px] font-medium leading-tight min-[390px]:text-[12px] lg:text-[13px]">
                  {t('paymentMethod')}
                </span>
              </div>
              <span
                aria-hidden="true"
                className="h-3.5 w-px shrink-0 bg-[#E6DDF2] lg:h-4"
              />
              <span className="min-w-0 flex-1 text-right text-[11.5px] font-bold leading-snug text-[#230B44] min-[390px]:text-[12px] lg:text-[13px]">
                {translatePaymentMethod(
                  order.paymentMethod || 'Cash on Delivery (COD)'
                )}
              </span>
            </div>

            <div className="flex items-center gap-2 py-2 lg:gap-3 lg:py-3">
              <div className="flex w-[118px] shrink-0 items-center gap-1.5 text-[#5C5170] min-[390px]:w-[126px] lg:w-[162px] lg:gap-2">
                <Calendar
                  className="h-3.5 w-3.5 shrink-0 text-[#230B44] stroke-[1.85] lg:h-[17px] lg:w-[17px]"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap text-[11.5px] font-medium leading-tight min-[390px]:text-[12px] lg:text-[13px]">
                  {t('orderDateTime')}
                </span>
              </div>
              <span
                aria-hidden="true"
                className="h-3.5 w-px shrink-0 bg-[#E6DDF2] lg:h-4"
              />
              <span className="min-w-0 flex-1 text-right text-[11.5px] font-bold tabular-nums leading-snug text-[#230B44] min-[390px]:text-[12px] lg:text-[13px]">
                {formattedOrderDateTime}
              </span>
            </div>
          </div>

          {/* Price & Discount Breakdown */}
          <div className="border-t border-[#EFE8FA] px-3 pb-2.5 pt-2.5 lg:px-4 lg:pb-3.5 lg:pt-3">
            <dl className="mb-2 space-y-1 text-[12px] lg:text-[13px]">
              {orderPricing.hasProductDiscount && (
                <>
                  <div className="flex items-center justify-between text-[#5C5170]">
                    <dt>Original Price</dt>
                    <dd className="font-semibold tabular-nums text-[#8E8899] line-through">
                      {formatInr(orderPricing.originalSubtotalInr)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between font-semibold text-[#15803D]">
                    <dt>
                      {t('productDiscount')} ({orderPricing.productDiscountPercent}%)
                    </dt>
                    <dd className="tabular-nums">
                      - {formatInr(orderPricing.productDiscountInr)}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between text-[#5C5170]">
                <dt>{t('subtotal')}</dt>
                <dd className="font-bold tabular-nums text-[#230B44]">
                  {formatInr(orderPricing.sellingSubtotalInr)}
                </dd>
              </div>
              {orderPricing.hasCouponDiscount && (
                <div className="flex items-center justify-between font-semibold text-[#15803D]">
                  <dt>
                    {t('couponDiscount')}
                    {order.couponCode ? ` (${order.couponCode})` : ''}
                  </dt>
                  <dd className="tabular-nums">
                    - {formatInr(orderPricing.couponDiscountInr)}
                  </dd>
                </div>
              )}
              {orderPricing.giftWrapChargeInr > 0 && (
                <div className="flex items-center justify-between text-[#5C5170]">
                  <dt>Gift Wrap</dt>
                  <dd className="font-bold tabular-nums text-[#230B44]">
                    + {formatInr(orderPricing.giftWrapChargeInr)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between text-[#5C5170]">
                <dt>{t('deliveryCharge')}</dt>
                <dd className="font-bold tabular-nums text-[#15803D]">
                  {orderPricing.deliveryChargeInr === 0
                    ? t('free')
                    : formatInr(orderPricing.deliveryChargeInr)}
                </dd>
              </div>
            </dl>

            {/* Grand Total Highlighted Lavender Row */}
            <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[#F2E7FB] px-3 py-2.5 lg:gap-3 lg:rounded-[12px] lg:px-4 lg:py-3.5">
              <div className="flex items-center gap-2 lg:gap-2.5">
                <Tag
                  className="h-4 w-4 shrink-0 text-[#230B44] stroke-[2] lg:h-[18px] lg:w-[18px]"
                  aria-hidden="true"
                />
                <span className="text-[14px] font-extrabold tracking-[-0.01em] text-[#230B44] lg:text-[16px]">
                  {t('grandTotal')}
                </span>
              </div>
              <span className="text-[17.5px] font-extrabold leading-none tabular-nums text-[#F0127A] lg:text-[21px]">
                {formatInr(orderPricing.grandTotalInr)}
              </span>
            </div>

            {orderPricing.hasAnyDiscount && (
              <div className="mt-2 flex items-center justify-center gap-1.5 rounded-[10px] bg-[#DCFCE7] px-3 py-1.5 text-[12px] font-bold text-[#15803D] lg:text-[13px]">
                <BadgePercent className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  You Save: {formatInr(orderPricing.totalDiscountInr)}
                  {orderPricing.totalDiscountPercent > 0
                    ? ` (${orderPricing.totalDiscountPercent}% OFF)`
                    : ''}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Single Action Option: My Orders (Unchanged Purple-Pink Style) */}
        <div className="mt-3.5 w-full lg:mt-5">
          <Link
            to="/my-orders"
            className={`${PLACE_ORDER_ACTION_BUTTON_CLASS} h-[48px] w-full text-[15px]`}
          >
            <Package className="h-[19px] w-[19px] shrink-0 stroke-[2.2]" />
            <span>{t('myOrders')}</span>
            <ChevronRight className="h-5 w-5 shrink-0 stroke-[2.4]" />
          </Link>
        </div>
      </div>
    </div>
  );
}
