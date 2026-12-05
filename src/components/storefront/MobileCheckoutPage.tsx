import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgePercent,
  Ban,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  CreditCard,
  Heart,
  Home,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Mail,
  MapPin,
  Minus,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  Plus,
  ReceiptText,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Tag,
  Ticket,
  User,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  useCategories,
  useCoupons,
  useProducts,
  useSavedAddresses,
  useStoreSettings,
} from '../../hooks/useStoreData';
import { usePincodeSuggestions } from '../../hooks/usePincodeSuggestions';
import { PincodeSuggestionsBox } from './PincodeSuggestionsBox';
import type { PincodeSuggestion } from '../../utils/locationHelpers';
import { services } from '../../services/registry';
import { isSupabaseConfigured } from '../../lib/supabase';
import { STORAGE_KEYS, readStorage } from '../../storage/localStorageEngine';
import type { SavedAddress } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { EmptyCartView } from './EmptyCartView';
import {
  CONTINUE_ACTION_BUTTON_CLASS,
  ContinueArrowIcon,
  PLACE_ORDER_ACTION_BUTTON_CLASS,
  PlaceOrderBagIcon,
} from '../ui/CheckoutActionIcons';
import {
  playMobileOrderSuccessSound,
  preloadMobileOrderSuccessAssets,
  primeMobileOrderSuccessSound,
} from '../../utils/orderSuccessSound';
import { formatInr } from '../../utils/format';
import {
  validateEmail,
  validateIndianPhone,
  validateIndianPincode,
  validateRequired,
} from '../../utils/validation';
import { canNavigateBackInApp } from '../../utils/storefrontHelpers';
import { pickSavedAddress } from '../../utils/storefrontHelpers';

function normalizeIndianPhoneInput(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

type CheckoutStep = 1 | 2 | 3;

interface CheckoutRouterState {
  couponCode?: string;
  couponDiscount?: number;
  selectedAddressId?: string;
}

function getCategoryTagIcon(categoryName?: string): LucideIcon {
  if (!categoryName) return Tag;
  const lower = categoryName.toLowerCase();
  if (lower.includes('mug')) return Coffee;
  if (lower.includes('t-shirt') || lower.includes('tshirt')) return Shirt;
  if (lower.includes('frame') || lower.includes('photo')) return ImageIcon;
  if (lower.includes('led') || lower.includes('light')) return Lightbulb;
  if (lower.includes('cushion')) return Heart;
  if (lower.includes('keychain') || lower.includes('key chain')) return KeyRound;
  if (lower.includes('home')) return Home;
  if (lower.includes('box') || lower.includes('hamper')) return Package;
  if (lower.includes('bag')) return ShoppingBag;
  return Tag;
}

function UpiWordmarkIcon() {
  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5DFEC] bg-white px-1 shadow-2xs"
    >
      <div className="flex items-center gap-0.5">
        <span className="text-[11px] font-black italic tracking-tighter text-[#7B7485]">
          UPI
        </span>
        <span className="flex flex-col leading-none">
          <span className="h-1.5 w-1 -skew-x-12 bg-[#EA8B4B]/70" />
          <span className="mt-0.5 h-1.5 w-1 -skew-x-12 bg-[#3A9D5D]/70" />
        </span>
      </div>
    </div>
  );
}

export function MobileCheckoutPage() {
  const {
    items,
    itemCount,
    subtotalInr,
    giftWrap,
    giftWrapChargeInr,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const { customerAccount, isAuthReady } = useAuth();
  const { pushToast } = useToast();
  const { t, translateCategory, localizeEntity, translatePlace } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as CheckoutRouterState | null) ?? null;

  const { data: settings } = useStoreSettings();
  const { data: savedAddresses, refresh: refreshSavedAddresses } =
    useSavedAddresses(customerAccount?.id);
  const { data: products } = useProducts({ includeInactive: true });
  const { data: categories } = useCategories(true);
  const { data: coupons } = useCoupons();

  const activeZones = useMemo(
    () => settings?.deliveryZones.filter((z) => z.isActive) ?? [],
    [settings?.deliveryZones]
  );

  // Only read unscoped localStorage addresses in pure local fallback mode;
  // when Supabase is active, always load addresses strictly for the signed-in customer.
  const initialSavedAddress = useMemo(() => {
    if (isSupabaseConfigured()) return null;
    const stored = readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []);
    return pickSavedAddress(stored, routeState?.selectedAddressId);
  }, [routeState?.selectedAddressId]);

  const startedAtConfirmStep = Boolean(initialSavedAddress);

  // Step state: skip Step 1 when a saved address already exists; otherwise start at Step 1
  const [step, setStep] = useState<CheckoutStep>(() =>
    initialSavedAddress ? 2 : 1
  );

  // Step 1 form state
  const [fullName, setFullName] = useState(
    () => initialSavedAddress?.fullName || customerAccount?.fullName || ''
  );
  const [phone, setPhone] = useState(() =>
    normalizeIndianPhoneInput(
      initialSavedAddress?.phone || customerAccount?.phone || ''
    )
  );
  const [email, setEmail] = useState(
    () => customerAccount?.email || initialSavedAddress?.email || ''
  );
  const [addressLine1, setAddressLine1] = useState(
    () => initialSavedAddress?.addressLine1 || ''
  );
  // Landmark is strictly optional and NEVER auto-filled from PIN / Post Office
  const [landmark, setLandmark] = useState(
    () => initialSavedAddress?.landmark || ''
  );
  // Post Office / Locality (stored in SavedAddress.area)
  const [locality, setLocality] = useState(
    () => initialSavedAddress?.area || ''
  );
  const [pincode, setPincode] = useState(
    () => initialSavedAddress?.pincode || ''
  );
  const [resolvedCity, setResolvedCity] = useState(
    () => initialSavedAddress?.city || ''
  );
  const [resolvedState, setResolvedState] = useState(
    () => initialSavedAddress?.state || ''
  );
  const [saveForFuture, setSaveForFuture] = useState(true);
  const [activeAddressId, setActiveAddressId] = useState<string | null>(
    () => initialSavedAddress?.id ?? routeState?.selectedAddressId ?? null
  );
  const [addressPrefilled, setAddressPrefilled] = useState(() =>
    Boolean(initialSavedAddress)
  );
  const [pinDropdownOpen, setPinDropdownOpen] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressSaveError, setAddressSaveError] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const {
    loading: pinLoading,
    error: pinLookupError,
    suggestions: pinSuggestions,
    triggerLookup: triggerPinLookup,
    resetLookup: resetPinLookup,
  } = usePincodeSuggestions();

  // Step 2 coupon state (synced from Cart router state when present)
  const [couponPanelOpen, setCouponPanelOpen] = useState(false);
  const [couponInput, setCouponInput] = useState(routeState?.couponCode ?? '');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | undefined>(
    routeState?.couponCode
  );
  const [couponDiscount, setCouponDiscount] = useState<number>(
    routeState?.couponDiscount ?? 0
  );
  const [couponValidating, setCouponValidating] = useState(false);
  const [couponError, setCouponError] = useState('');

  // Step 3 payment state (only COD is active; UPI is disabled)
  const [paymentMethod] = useState<'cod'>('cod');
  const [amountExpanded, setAmountExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const submittingRef = useRef(false);

  const lastAccountIdRef = useRef<string | undefined>(customerAccount?.id);

  // Preload mobile order success Lottie JSON and MP3 audio early for zero playback delay
  useEffect(() => {
    preloadMobileOrderSuccessAssets();
  }, []);

  // Enforce mandatory customer login before checkout / ordering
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
      setAddressPrefilled(false);
      setActiveAddressId(null);
      setFullName(customerAccount?.fullName || '');
      setPhone(normalizeIndianPhoneInput(customerAccount?.phone || ''));
      setEmail(customerAccount?.email || '');
      setAddressLine1('');
      setLandmark('');
      setLocality('');
      setPincode('');
      setResolvedCity('');
      setResolvedState('');
      setPinDropdownOpen(false);
      setAddressSaveError('');
      setOrderError('');
      resetPinLookup();
      setStep(1);
    }
  }, [customerAccount, resetPinLookup]);

  // Auto-fill Email/Name/Phone from Login Account whenever available
  useEffect(() => {
    if (customerAccount?.email && !email) {
      setEmail(customerAccount.email);
    }
    if (customerAccount?.fullName && !fullName && !addressPrefilled) {
      setFullName(customerAccount.fullName);
    }
    if (customerAccount?.phone && !phone && !addressPrefilled) {
      setPhone(normalizeIndianPhoneInput(customerAccount.phone));
    }
  }, [customerAccount, email, fullName, phone, addressPrefilled]);

  // Fallback async hydration if savedAddresses arrives after mount
  useEffect(() => {
    if (addressPrefilled || savedAddresses.length === 0) return;
    const preferred = pickSavedAddress(
      savedAddresses,
      routeState?.selectedAddressId
    );
    if (!preferred) return;

    setActiveAddressId(preferred.id);
    setFullName(preferred.fullName || customerAccount?.fullName || '');
    setPhone(
      normalizeIndianPhoneInput(preferred.phone || customerAccount?.phone || '')
    );
    setEmail(customerAccount?.email || preferred.email || '');
    setAddressLine1(preferred.addressLine1 || '');
    setLandmark(preferred.landmark || '');
    setLocality(preferred.area || '');
    setPincode(preferred.pincode || '');
    setResolvedCity(preferred.city || '');
    setResolvedState(preferred.state || '');
    setPinDropdownOpen(false);
    setAddressPrefilled(true);
    setStep(2);
  }, [savedAddresses, addressPrefilled, routeState?.selectedAddressId, customerAccount]);

  // Re-validate applied coupon if cart subtotal changes
  useEffect(() => {
    if (!appliedCouponCode) return;
    let active = true;
    void services.promotions
      .validateCoupon(appliedCouponCode, subtotalInr)
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setCouponDiscount(res.discountInr);
        } else {
          setCouponDiscount(0);
          setAppliedCouponCode(undefined);
        }
      });
    return () => {
      active = false;
    };
  }, [appliedCouponCode, subtotalInr]);

  // Scroll smoothly to top when transitioning between checkout steps
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const activeCoupons = useMemo(
    () => coupons.filter((c) => c.isActive),
    [coupons]
  );

  const matchedZone = useMemo(() => {
    const matchedSaved = savedAddresses.find((a) => a.id === activeAddressId);
    if (matchedSaved) {
      const bySaved = activeZones.find(
        (z) =>
          z.id === matchedSaved.deliveryZoneId ||
          z.name.toLowerCase() === matchedSaved.city.toLowerCase()
      );
      if (bySaved) return bySaved;
    }
    const byCustomerCity = activeZones.find(
      (z) =>
        z.name.toLowerCase() === (customerAccount?.defaultCity ?? '').toLowerCase()
    );
    return byCustomerCity ?? activeZones[0] ?? null;
  }, [activeZones, savedAddresses, activeAddressId, customerAccount?.defaultCity]);

  // Real catalog prices and real discount math
  const pricing = useMemo(() => {
    let totalProductPriceInr = 0;
    let catalogDiscountInr = 0;

    for (const item of items) {
      const catalogProduct = productById.get(item.productId);
      const compareAt =
        catalogProduct?.compareAtPriceInr &&
        catalogProduct.compareAtPriceInr > item.unitPriceInr
          ? catalogProduct.compareAtPriceInr
          : item.unitPriceInr;

      totalProductPriceInr += compareAt * item.quantity;
      catalogDiscountInr += (compareAt - item.unitPriceInr) * item.quantity;
    }

    const totalDiscountInr = catalogDiscountInr + couponDiscount;
    const orderTotalInr = Math.max(
      0,
      subtotalInr + giftWrapChargeInr - couponDiscount
    );

    return {
      totalProductPriceInr,
      catalogDiscountInr,
      totalDiscountInr,
      orderTotalInr,
    };
  }, [items, productById, couponDiscount, subtotalInr, giftWrapChargeInr]);

  function handleBack() {
    if (step === 3) {
      setStep(2);
      return;
    }
    if (step === 2) {
      if (startedAtConfirmStep) {
        if (canNavigateBackInApp()) {
          navigate(-1);
        } else {
          navigate('/cart');
        }
        return;
      }
      setStep(1);
      return;
    }
    if (step === 1 && startedAtConfirmStep && fullName.trim() && addressLine1.trim() && pincode.trim()) {
      setStep(2);
      return;
    }
    if (canNavigateBackInApp()) {
      navigate(-1);
    } else {
      navigate('/cart');
    }
  }

  function handleApplySavedAddress(addrId: string) {
    const addr = savedAddresses.find((a) => a.id === addrId);
    if (!addr) return;
    setActiveAddressId(addr.id);
    setFullName(addr.fullName);
    setPhone(normalizeIndianPhoneInput(addr.phone));
    setEmail(customerAccount?.email || addr.email || email);
    setAddressLine1(addr.addressLine1);
    setLandmark(addr.landmark || '');
    setLocality(addr.area || '');
    setPincode(addr.pincode);
    setResolvedCity(addr.city || '');
    setResolvedState(addr.state || '');
    setFormErrors({});
    setAddressSaveError('');
    setPinDropdownOpen(false);
    resetPinLookup();
  }

  function handleStartNewAddress() {
    setActiveAddressId(null);
    setFullName(customerAccount?.fullName || '');
    setPhone(normalizeIndianPhoneInput(customerAccount?.phone || ''));
    setEmail(customerAccount?.email || '');
    setAddressLine1('');
    setLandmark('');
    setLocality('');
    setPincode('');
    setResolvedCity('');
    setResolvedState('');
    setFormErrors({});
    setAddressSaveError('');
    setPinDropdownOpen(false);
    resetPinLookup();
  }

  function handlePinInputChange(rawValue: string) {
    const digits = rawValue.replace(/\D/g, '').slice(0, 6);
    setPincode(digits);
    setAddressSaveError('');
    if (formErrors.pincode) {
      setFormErrors((prev) => ({ ...prev, pincode: '' }));
    }
    if (digits.length < 6) {
      setPinDropdownOpen(false);
    }
    void triggerPinLookup(digits, (info, list) => {
      // NEVER auto-fill Landmark; only fill District, State, and single-match Post Office
      if (info.district) {
        setResolvedCity(info.district);
        setFormErrors((prev) => (prev.resolvedCity ? { ...prev, resolvedCity: '' } : prev));
      }
      if (info.state) {
        setResolvedState(info.state);
        setFormErrors((prev) => (prev.resolvedState ? { ...prev, resolvedState: '' } : prev));
      }
      if (list.length === 1) {
        setLocality(list[0].postOffice || list[0].locality);
        setFormErrors((prev) => (prev.locality ? { ...prev, locality: '' } : prev));
        setPinDropdownOpen(false);
      } else if (list.length > 1) {
        setLocality((prev) => {
          const prevLower = prev.trim().toLowerCase();
          const stillValid = list.some(
            (item) =>
              item.postOffice.toLowerCase() === prevLower ||
              item.locality.toLowerCase() === prevLower
          );
          return stillValid ? prev : '';
        });
        setPinDropdownOpen(true);
      }
    });
  }

  function handleSelectPinSuggestion(item: PincodeSuggestion) {
    // Strictly populate Post Office / Locality, District, and State — NEVER Landmark
    setLocality(item.postOffice || item.locality);
    if (item.district) setResolvedCity(item.district);
    if (item.state) setResolvedState(item.state);
    setPinDropdownOpen(false);
    setAddressSaveError('');
    setFormErrors((prev) => ({
      ...prev,
      pincode: '',
      locality: '',
      resolvedCity: '',
      resolvedState: '',
    }));
  }

  function validateDeliveryAddressFields(): Record<string, string> {
    const errors: Record<string, string> = {};

    const nameRes = validateRequired(fullName, 'Full Name');
    if (!nameRes.valid) errors.fullName = nameRes.error!;

    const phoneRes = validateIndianPhone(phone);
    if (!phoneRes.valid) errors.phone = phoneRes.error!;

    const trimmedEmail = email.trim();
    if (trimmedEmail) {
      const emailRes = validateEmail(trimmedEmail);
      if (!emailRes.valid) errors.email = emailRes.error!;
    }

    const addrRes = validateRequired(addressLine1, 'House / Flat / Street Address');
    if (!addrRes.valid) errors.addressLine1 = addrRes.error!;

    const pinRes = validateIndianPincode(pincode);
    if (!pinRes.valid) errors.pincode = pinRes.error!;

    const localityRes = validateRequired(locality, 'Post Office / Locality');
    if (!localityRes.valid) errors.locality = localityRes.error!;

    const cityRes = validateRequired(resolvedCity, 'District');
    if (!cityRes.valid) errors.resolvedCity = cityRes.error!;

    const stateRes = validateRequired(resolvedState, 'State');
    if (!stateRes.valid) errors.resolvedState = stateRes.error!;

    return errors;
  }

  async function handleStep1Continue(e: React.FormEvent) {
    e.preventDefault();
    if (savingAddress) return;
    setAddressSaveError('');

    const errors = validateDeliveryAddressFields();
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      pushToast({
        title: t('incompleteDeliveryDetails'),
        description: t('fillRequiredAddressFields'),
        variant: 'error',
      });
      return;
    }

    // Save address to Supabase / local store when checked
    if (saveForFuture) {
      setSavingAddress(true);
      try {
        const existing = savedAddresses.find((a) => a.id === activeAddressId);
        const city =
          resolvedCity.trim() || existing?.city || matchedZone?.name || 'West Bengal';
        const state =
          resolvedState.trim() || existing?.state || matchedZone?.state || 'West Bengal';
        const matchedZoneForAddress =
          activeZones.find(
            (z) =>
              z.name.toLowerCase() === locality.trim().toLowerCase() ||
              z.name.toLowerCase() === city.toLowerCase()
          ) ?? matchedZone;
        const deliveryZoneId =
          existing?.deliveryZoneId || matchedZoneForAddress?.id || 'zone-jalchak';

        const newId = existing?.id ?? `addr-${Date.now()}`;
        await services.community.saveAddress({
          id: newId,
          label: existing?.label || 'Home',
          fullName: fullName.trim(),
          phone: normalizeIndianPhoneInput(phone),
          email: email.trim() || customerAccount?.email || '',
          addressLine1: addressLine1.trim(),
          area: locality.trim(),
          landmark: landmark.trim() || undefined,
          deliveryZoneId,
          city,
          state,
          pincode: pincode.trim(),
          isDefault: true,
          createdAt: existing?.createdAt ?? new Date().toISOString(),
        });
        setActiveAddressId(newId);
        void refreshSavedAddresses();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not save your delivery address. Please try again.';
        setAddressSaveError(message);
        pushToast({
          title: 'Failed to save address',
          description: message,
          variant: 'error',
        });
        return;
      } finally {
        setSavingAddress(false);
      }
    }

    setPinDropdownOpen(false);
    setStep(2);
  }

  async function applyCouponCode(rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setCouponError(t('enterValidCoupon'));
      return;
    }
    setCouponError('');
    setCouponValidating(true);
    try {
      const res = await services.promotions.validateCoupon(code, subtotalInr);
      if (!res.valid) {
        setCouponDiscount(0);
        setAppliedCouponCode(undefined);
        setCouponError(res.message);
        return;
      }
      setCouponDiscount(res.discountInr);
      setAppliedCouponCode(res.coupon?.code ?? code);
      setCouponInput(res.coupon?.code ?? code);
      setCouponError('');
      setCouponPanelOpen(false);
    } finally {
      setCouponValidating(false);
    }
  }

  function handleClearCoupon() {
    setAppliedCouponCode(undefined);
    setCouponDiscount(0);
    setCouponInput('');
    setCouponError('');
  }

  async function handlePlaceOrder() {
    if (submittingRef.current || submitting || items.length === 0) return;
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
    if (paymentMethod !== 'cod') return;

    // Re-validate delivery address before submitting to prevent invalid orders
    const addrErrors = validateDeliveryAddressFields();
    if (Object.keys(addrErrors).length > 0) {
      setFormErrors(addrErrors);
      setStep(1);
      pushToast({
        title: t('incompleteDeliveryDetails'),
        description: t('fillRequiredAddressFields'),
        variant: 'error',
      });
      return;
    }

    const existing = savedAddresses.find((a) => a.id === activeAddressId);
    const zoneId = existing?.deliveryZoneId || matchedZone?.id || 'zone-jalchak';
    const zoneCity =
      resolvedCity.trim() || existing?.city || matchedZone?.name || 'West Bengal';
    const zoneState =
      resolvedState.trim() || existing?.state || matchedZone?.state || 'West Bengal';

    // Combine Post Office / Locality + optional Landmark cleanly without duplication
    const secondaryParts = [locality.trim(), landmark.trim()].filter(Boolean);
    const uniqueSecondary = secondaryParts.filter(
      (part, index) =>
        index === 0 ||
        !secondaryParts
          .slice(0, index)
          .some((prev) => prev.toLowerCase() === part.toLowerCase())
    );
    const addressLine2 = uniqueSecondary.join(', ') || undefined;

    submittingRef.current = true;
    setSubmitting(true);
    setOrderError('');
    // Silently unlock mobile audio on the Place Order tap (no sound if order fails)
    primeMobileOrderSuccessSound();
    try {
      const created = await services.orders.createDemoOrder({
        customerAccountId: customerAccount?.id,
        customer: {
          fullName: fullName.trim(),
          phone: normalizeIndianPhoneInput(phone),
          email: email.trim() || customerAccount?.email || '',
          addressLine1: addressLine1.trim(),
          addressLine2,
          deliveryZoneId: zoneId,
          deliveryZoneNameSnapshot: locality.trim() || zoneCity,
          city: zoneCity,
          state: zoneState,
          pincode: pincode.trim(),
        },
        items: items.map((item) => ({
          productId: item.productId,
          productNameSnapshot: item.productName,
          productSkuSnapshot: item.productSku,
          unitPriceInrSnapshot: item.unitPriceInr,
          quantity: item.quantity,
          lineTotalInr: item.unitPriceInr * item.quantity,
          selectedVariants: { ...item.selectedVariants },
          personalizationDetails: item.personalizationDetails,
          customPhotoFileName: item.customPhotoFileName,
          imageSnapshot: item.image,
        })),
        giftWrap,
        subtotalInr,
        giftWrapChargeInr,
        discountInr: couponDiscount,
        deliveryChargeInr: 0,
        grandTotalInr: pricing.orderTotalInr,
        couponCode: couponDiscount > 0 ? appliedCouponCode : undefined,
        paymentMethod:
          paymentMethod === 'cod' ? 'Cash on Delivery (COD)' : 'UPI Payment',
      });

      clearCart();
      void playMobileOrderSuccessSound(created.orderNumber);
      pushToast({
        title: `${t('orderPlacedPrefix')} ${created.orderNumber} ${t('orderPlacedSuffix')}`,
        description: t('codOrderConfirmedDesc'),
        variant: 'success',
      });
      navigate(`/order-confirmation/${created.orderNumber}`, {
        replace: true,
        state: { orderJustPlaced: true, createdOrder: created },
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to place your order right now. Please try again.';
      setOrderError(message);
      pushToast({
        title: 'Order could not be placed',
        description: message,
        variant: 'error',
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (!isAuthReady) {
    return (
      <div className="flex min-h-[calc(100dvh-128px)] w-full items-center justify-center bg-[#FDF9FF] px-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E6D4FF] border-t-[#6A11CB]" />
      </div>
    );
  }

  if (!customerAccount) {
    return null;
  }

  // Empty cart fallback (blocks checkout & place order when cart is empty)
  if (items.length === 0) {
    return (
      <div className="flex min-h-[calc(100dvh-120px)] w-full flex-col bg-white px-3 pb-8 pt-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigate('/cart')}
            aria-label="Back to cart"
            className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full text-[#2B0B4E] active:bg-[#F5ECFF]"
          >
            <ArrowLeft className="h-5 w-5 stroke-[2.3]" />
          </button>
          <h1 className="text-[17.5px] font-extrabold text-[#2B0B4E]">{t('checkout')}</h1>
        </div>

        <div className="flex flex-1 items-center justify-center">
          <EmptyCartView />
        </div>
      </div>
    );
  }

  const displayCityState = (() => {
    const existing = savedAddresses.find((a) => a.id === activeAddressId);
    const city = resolvedCity.trim() || existing?.city || matchedZone?.name || '';
    const state = resolvedState.trim() || existing?.state || matchedZone?.state || 'West Bengal';
    return city ? `${translatePlace(city)}, ${translatePlace(state)}` : translatePlace(state);
  })();

  const localizedStepLabels: { step: CheckoutStep; label: string }[] = [
    { step: 1, label: t('deliveryAddress') },
    { step: 2, label: t('orderSummary') },
    { step: 3, label: t('paymentMethod') },
  ];

  return (
    <div className="min-h-[calc(100dvh-128px)] w-full overflow-x-clip bg-gradient-to-b from-[#FDF9FF] via-[#FAF5FF] to-[#F6EEFF] pb-24 pt-2">
      {/* TOP CHECKOUT BAR */}
      <div className="flex items-center gap-1 px-3 pb-0.5 pt-1">
        <button
          type="button"
          onClick={handleBack}
          aria-label={t('back')}
          className="-ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#2B0B4E] transition-colors active:bg-[#EBD8FF]/60"
        >
          <ArrowLeft className="h-[19px] w-[19px] stroke-[2.3]" />
        </button>
        <h1 className="text-[17px] font-extrabold tracking-[-0.015em] text-[#2B0B4E]">
          {t('checkout')}
        </h1>
      </div>

      {/* 3-STEP PROGRESS INDICATOR */}
      <nav aria-label="Checkout progress" className="px-4 pb-2 pt-1">
        <div className="relative flex items-start justify-between">
          {/* Connector Lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[16%] right-[50%] top-[12px] h-[2px] rounded-full transition-colors duration-200"
            style={{
              backgroundColor: step > 1 ? '#6A11CB' : '#E6D4FF',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[50%] right-[16%] top-[12px] h-[2px] rounded-full transition-colors duration-200"
            style={{
              backgroundColor: step > 2 ? '#6A11CB' : '#E6D4FF',
            }}
          />

          {localizedStepLabels.map((item) => {
            const isCompleted = step > item.step;
            const isCurrent = step === item.step;
            const canClick = isCompleted;

            return (
              <button
                key={item.step}
                type="button"
                disabled={!canClick}
                onClick={() => {
                  if (canClick) setStep(item.step);
                }}
                aria-current={isCurrent ? 'step' : undefined}
                className={`relative z-10 flex w-1/3 flex-col items-center gap-1 text-center ${
                  canClick ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <span
                  className={`flex h-[25px] w-[25px] items-center justify-center rounded-full text-[12px] font-extrabold transition-all ${
                    isCurrent
                      ? 'bg-[#6A11CB] text-white shadow-[0_3px_10px_rgba(106,17,203,0.32)]'
                      : isCompleted
                        ? 'border-[1.8px] border-[#6A11CB] bg-white text-[#6A11CB]'
                        : 'border-[1.5px] border-[#D8C5F3] bg-white text-[#85729F]'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.7]" />
                  ) : (
                    item.step
                  )}
                </span>
                <span
                  className={`px-1 text-[10.5px] leading-tight text-center ${
                    isCurrent
                      ? 'font-extrabold text-[#2B0B4E]'
                      : isCompleted
                        ? 'font-bold text-[#3B0764]'
                        : 'font-medium text-[#75628E]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ================================================================
          STEP 1: DELIVERY ADDRESS
      ================================================================ */}
      {step === 1 && (
        <form
          onSubmit={(e) => void handleStep1Continue(e)}
          noValidate
          className="px-3"
        >
          <section className="rounded-[18px] border border-[#EBD8FF] bg-white/95 p-3 shadow-[0_5px_18px_-10px_rgba(106,17,203,0.14)]">
            <div className="flex items-center gap-1.5">
              <MapPin
                aria-hidden="true"
                className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[2.2]"
              />
              <h2 className="text-[15px] font-extrabold text-[#5B10B8]">
                {t('deliveryAddress')}
              </h2>
            </div>

            {/* Optional Quick-Select Saved Addresses Strip */}
            {savedAddresses.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {savedAddresses.map((addr) => {
                  const isPicked = activeAddressId === addr.id;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => handleApplySavedAddress(addr.id)}
                      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        isPicked
                          ? 'border-[#6A11CB] bg-[#F3E8FF] text-[#6A11CB]'
                          : 'border-[#E6D4FF] bg-white text-[#4B3568]'
                      }`}
                    >
                      {addr.label} · {addr.pincode}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleStartNewAddress}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    activeAddressId === null
                      ? 'border-[#6A11CB] bg-[#F3E8FF] text-[#6A11CB]'
                      : 'border-dashed border-[#CBB1F2] bg-white text-[#6A11CB]'
                  }`}
                >
                  + New
                </button>
              </div>
            )}

            <div className="mt-2 space-y-2">
              {/* Full Name (Required) */}
              <div>
                <label
                  htmlFor="mc-full-name"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.fullName ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <User
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('fullName')} <span className="text-[#FF247A]">*</span>
                    </span>
                    <input
                      id="mc-full-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (formErrors.fullName) {
                          setFormErrors((prev) => ({ ...prev, fullName: '' }));
                        }
                      }}
                      placeholder={t('fullName')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.fullName && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.fullName}
                  </p>
                )}
              </div>

              {/* Mobile Number (Required) */}
              <div>
                <label
                  htmlFor="mc-phone"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.phone ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <Phone
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('phoneNumber')} <span className="text-[#FF247A]">*</span>
                    </span>
                    <input
                      id="mc-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                        if (formErrors.phone) {
                          setFormErrors((prev) => ({ ...prev, phone: '' }));
                        }
                      }}
                      placeholder={t('phoneNumber')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold tabular-nums text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.phone && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.phone}
                  </p>
                )}
              </div>

              {/* Email Address (Auto-filled from login account) */}
              <div>
                <label
                  htmlFor="mc-email"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.email ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <Mail
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('emailAddress')}
                    </span>
                    <input
                      id="mc-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (formErrors.email) {
                          setFormErrors((prev) => ({ ...prev, email: '' }));
                        }
                      }}
                      placeholder="you@example.com"
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.email && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.email}
                  </p>
                )}
              </div>

              {/* House / Flat / Building / Street (Required) */}
              <div>
                <label
                  htmlFor="mc-address"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.addressLine1 ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <Home
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('addressLine')}{' '}
                      <span className="text-[#FF247A]">*</span>
                    </span>
                    <input
                      id="mc-address"
                      type="text"
                      required
                      value={addressLine1}
                      onChange={(e) => {
                        setAddressLine1(e.target.value);
                        if (formErrors.addressLine1) {
                          setFormErrors((prev) => ({ ...prev, addressLine1: '' }));
                        }
                      }}
                      placeholder={t('addressLine')}
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.addressLine1 && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.addressLine1}
                  </p>
                )}
              </div>

              {/* Landmark (Strictly Optional — NEVER Auto-Filled) */}
              <div>
                <label
                  htmlFor="mc-landmark"
                  className="flex items-center gap-2.5 rounded-xl border border-[#DEC9FA] bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB]"
                >
                  <MapPin
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('landmarkOptional')}
                    </span>
                    <input
                      id="mc-landmark"
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Near school, temple, market (optional)"
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              {/* PIN Code (Required) + Compact Collapsible Post Office Dropdown */}
              <div>
                <label
                  htmlFor="mc-pincode"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.pincode ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <LayoutGrid
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      {t('pincode')} <span className="text-[#FF247A]">*</span>
                    </span>
                    <input
                      id="mc-pincode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={pincode}
                      onChange={(e) => handlePinInputChange(e.target.value)}
                      placeholder="6-digit PIN code"
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold tabular-nums text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.pincode && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.pincode}
                  </p>
                )}
                <PincodeSuggestionsBox
                  compact
                  pincode={pincode}
                  loading={pinLoading}
                  error={pinLookupError}
                  suggestions={pinSuggestions}
                  selectedLocality={locality}
                  isOpen={pinDropdownOpen}
                  onClose={() => setPinDropdownOpen(false)}
                  onToggleOpen={() => setPinDropdownOpen((prev) => !prev)}
                  onSelectSuggestion={handleSelectPinSuggestion}
                />
              </div>

              {/* Post Office / Locality (Required — Filled from PIN Dropdown or Typed) */}
              <div>
                <label
                  htmlFor="mc-locality"
                  className={`flex items-center gap-2.5 rounded-xl border bg-white px-3 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                    formErrors.locality ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                  }`}
                >
                  <Navigation
                    aria-hidden="true"
                    className="h-[17px] w-[17px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-semibold leading-none text-[#5E4B78]">
                      Post Office / Locality <span className="text-[#FF247A]">*</span>
                    </span>
                    <input
                      id="mc-locality"
                      type="text"
                      required
                      value={locality}
                      onChange={(e) => {
                        setLocality(e.target.value);
                        if (formErrors.locality) {
                          setFormErrors((prev) => ({ ...prev, locality: '' }));
                        }
                      }}
                      placeholder="Select or enter Post Office / Locality"
                      className="mt-0.5 w-full bg-transparent text-[13.5px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                    />
                  </div>
                </label>
                {formErrors.locality && (
                  <p className="mt-0.5 pl-1 text-[11px] font-semibold text-[#C81E68]">
                    {formErrors.locality}
                  </p>
                )}
              </div>

              {/* District & State (Compact 2-Column Row, Auto-filled from PIN) */}
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label
                    htmlFor="mc-district"
                    className={`flex items-center gap-2 rounded-xl border bg-white px-2.5 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                      formErrors.resolvedCity ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                    }`}
                  >
                    <Building2
                      aria-hidden="true"
                      className="h-[15px] w-[15px] shrink-0 text-[#6A11CB] stroke-[1.9]"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold leading-none text-[#5E4B78]">
                        District <span className="text-[#FF247A]">*</span>
                      </span>
                      <input
                        id="mc-district"
                        type="text"
                        required
                        value={resolvedCity}
                        onChange={(e) => {
                          setResolvedCity(e.target.value);
                          if (formErrors.resolvedCity) {
                            setFormErrors((prev) => ({ ...prev, resolvedCity: '' }));
                          }
                        }}
                        placeholder="District"
                        className="mt-0.5 w-full bg-transparent text-[13px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                      />
                    </div>
                  </label>
                  {formErrors.resolvedCity && (
                    <p className="mt-0.5 pl-1 text-[10.5px] font-semibold text-[#C81E68]">
                      {formErrors.resolvedCity}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="mc-state"
                    className={`flex items-center gap-2 rounded-xl border bg-white px-2.5 py-1.5 transition-colors focus-within:border-[#6A11CB] ${
                      formErrors.resolvedState ? 'border-[#FF4D8D]' : 'border-[#DEC9FA]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold leading-none text-[#5E4B78]">
                        {t('state')} <span className="text-[#FF247A]">*</span>
                      </span>
                      <input
                        id="mc-state"
                        type="text"
                        required
                        value={resolvedState}
                        onChange={(e) => {
                          setResolvedState(e.target.value);
                          if (formErrors.resolvedState) {
                            setFormErrors((prev) => ({ ...prev, resolvedState: '' }));
                          }
                        }}
                        placeholder={t('state')}
                        className="mt-0.5 w-full bg-transparent text-[13px] font-bold text-[#2B0B4E] placeholder:font-normal placeholder:text-[#9D8CB5] focus:outline-none"
                      />
                    </div>
                  </label>
                  {formErrors.resolvedState && (
                    <p className="mt-0.5 pl-1 text-[10.5px] font-semibold text-[#C81E68]">
                      {formErrors.resolvedState}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Save Address for Future Orders Checkbox */}
            <label className="mt-2 flex min-h-[34px] cursor-pointer items-center gap-2 select-none">
              <button
                type="button"
                role="checkbox"
                aria-checked={saveForFuture}
                onClick={() => setSaveForFuture((prev) => !prev)}
                className={`flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-md border transition-colors ${
                  saveForFuture
                    ? 'border-[#6A11CB] bg-[#6A11CB] text-white'
                    : 'border-[#C9B3EC] bg-white'
                }`}
              >
                {saveForFuture && <Check className="h-3 w-3 stroke-[3]" />}
              </button>
              <span className="text-[12.5px] font-semibold text-[#2B0B4E]">
                {t('saveAddress')}
              </span>
            </label>

            {addressSaveError && (
              <div
                role="alert"
                className="mt-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] font-semibold text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{addressSaveError}</span>
              </div>
            )}
          </section>

          {/* Step 1 Continue Button */}
          <div className="mt-2.5">
            <button
              type="submit"
              disabled={savingAddress}
              className={`${CONTINUE_ACTION_BUTTON_CLASS} h-[46px] w-full text-[15px] disabled:opacity-60`}
            >
              {savingAddress ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <ContinueArrowIcon className="h-[19px] w-[19px]" />
              )}
              <span>{savingAddress ? 'Saving Address...' : t('continueBtn')}</span>
            </button>
          </div>
        </form>
      )}

      {/* ================================================================
          STEP 2: CONFIRM DETAILS
      ================================================================ */}
      {step === 2 && (
        <div className="space-y-2 px-3">
          {/* Delivering To Card */}
          <section
            aria-label={t('deliveryAddress')}
            className="rounded-[16px] border border-[#EBD8FF] bg-white p-2.5 shadow-[0_4px_14px_-10px_rgba(106,17,203,0.14)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MapPin
                  aria-hidden="true"
                  className="h-[16px] w-[16px] shrink-0 text-[#6A11CB] stroke-[2.2]"
                />
                <h2 className="text-[14px] font-extrabold text-[#2B0B4E]">
                  {t('deliveryAddress')}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-[#DEC7FF] bg-[#FAF6FF] px-2.5 py-1 text-[11.5px] font-extrabold text-[#5B10B8] transition-transform active:scale-95"
              >
                {t('change')}
              </button>
            </div>

            <div className="mt-1.5 rounded-xl border border-[#EFE2FF] bg-[#FAF6FF] px-2.5 py-2">
              <div className="flex items-start gap-1.5">
                <User
                  aria-hidden="true"
                  className="mt-0.5 h-[14px] w-[14px] shrink-0 text-[#5B10B8] stroke-[2]"
                />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-extrabold leading-tight text-[#2B0B4E]">
                    {fullName}
                  </p>
                  <p className="mt-0.5 break-words text-[11.5px] leading-[1.35] text-[#4B3568]">
                    {[
                      addressLine1.trim(),
                      landmark.trim(),
                      locality.trim() ? translatePlace(locality.trim()) : '',
                      displayCityState,
                    ]
                      .filter(Boolean)
                      .filter(
                        (part, idx, arr) =>
                          idx === 0 ||
                          part.toLowerCase() !== arr[idx - 1].toLowerCase()
                      )
                      .join(', ')}{' '}
                    - {pincode}
                  </p>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-[#EFE2FF] pt-1.5 text-[11.5px] font-semibold text-[#3B2654]">
                <p className="flex items-center gap-1.5">
                  <Phone
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 text-[#5B10B8]"
                  />
                  <span className="tabular-nums">{phone}</span>
                </p>
                {email.trim() && (
                  <p className="flex min-w-0 items-center gap-1.5">
                    <Mail
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 text-[#5B10B8]"
                    />
                    <span className="truncate">{email.trim()}</span>
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Cart Products List Card */}
          <section
            aria-label="Order items"
            className="divide-y divide-[#F2E6FF] rounded-[16px] border border-[#EBD8FF] bg-white shadow-[0_4px_14px_-10px_rgba(106,17,203,0.14)]"
          >
            {items.map((item) => {
              const catalogProduct = productById.get(item.productId);
              const displayProductName = localizeEntity(
                item.productName,
                'name',
                catalogProduct?.translations
              );
              const categoryLabel =
                (catalogProduct &&
                  categoryNameById.get(catalogProduct.categoryId)) ||
                'GiftKart';
              const CategoryIcon = getCategoryTagIcon(categoryLabel);

              return (
                <div
                  key={item.cartItemId}
                  className="flex items-center gap-2.5 p-2.5"
                >
                  <div className="h-[64px] w-[64px] shrink-0 overflow-hidden rounded-xl border border-[#F2E6FF] bg-[#FAF6FF]">
                    <ProductImage
                      src={item.image}
                      alt={displayProductName}
                      aspectClass="aspect-square"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#DEC7FF] bg-[#F5ECFF] px-2 py-[1.5px] text-[10px] font-bold leading-none text-[#6A11CB]">
                      <CategoryIcon
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 stroke-[2.2]"
                      />
                      <span className="truncate">{translateCategory(categoryLabel)}</span>
                    </span>

                    <p className="mt-0.5 line-clamp-1 text-[13px] font-extrabold leading-snug text-[#2B0B4E]">
                      {displayProductName}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <p className="text-[15px] font-extrabold leading-tight tabular-nums text-[#FF1F7A]">
                        {formatInr(item.unitPriceInr * item.quantity)}
                      </p>
                      <div
                        className="inline-flex h-[28px] shrink-0 items-center rounded-full border border-[#E5D3FF] bg-[#F6EEFF] px-0.5"
                        aria-label={`${t('qtyShort')} ${displayProductName}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.cartItemId, Math.max(1, item.quantity - 1))
                          }
                          disabled={item.quantity <= 1}
                          aria-label={`Decrease quantity of ${displayProductName}`}
                          className="flex h-[26px] w-[26px] items-center justify-center rounded-full text-[#4C1D95] transition-colors active:bg-[#EBD8FF] disabled:opacity-35"
                        >
                          <Minus className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                        </button>
                        <span className="min-w-[22px] text-center text-[12.5px] font-extrabold tabular-nums text-[#2B0B4E]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.cartItemId, item.quantity + 1)
                          }
                          aria-label={`Increase quantity of ${displayProductName}`}
                          className="flex h-[26px] w-[26px] items-center justify-center rounded-full text-[#4C1D95] transition-colors active:bg-[#EBD8FF]"
                        >
                          <Plus className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.cartItemId)}
                    aria-label={`${t('remove')} ${displayProductName}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center self-start rounded-full bg-[#F6EEFF] text-[#6A11CB] transition-colors active:scale-90 active:bg-[#FFE3F2] active:text-[#FF0F7B]"
                  >
                    <X className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </section>

          {/* Apply Coupon Section */}
          <section aria-label="Apply coupon">
            <div className="overflow-hidden rounded-xl border border-[#E6D4FF] bg-[#F4ECFF]">
              <button
                type="button"
                onClick={() => setCouponPanelOpen((prev) => !prev)}
                aria-expanded={couponPanelOpen}
                className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors active:bg-[#EDE0FF]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Ticket
                    aria-hidden="true"
                    className="h-[18px] w-[18px] shrink-0 text-[#FF4D8D] stroke-[2]"
                  />
                  {appliedCouponCode ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[13px] font-extrabold text-[#2B0B4E]">
                        {appliedCouponCode} {t('applied')}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10.5px] font-bold text-[#15803D]">
                        -{formatInr(couponDiscount)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[13.5px] font-extrabold text-[#2B0B4E]">
                      {t('applyCoupon')}
                    </span>
                  )}
                </div>

                <ChevronRight
                  aria-hidden="true"
                  className={`h-[17px] w-[17px] shrink-0 text-[#4C1D95] stroke-[2.3] transition-transform duration-200 ${
                    couponPanelOpen ? 'rotate-90' : ''
                  }`}
                />
              </button>

              {couponPanelOpen && (
                <div className="border-t border-[#E6D4FF] bg-white px-3 pb-3 pt-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void applyCouponCode(couponInput);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        if (couponError) setCouponError('');
                      }}
                      placeholder={t('enterPromoCode')}
                      aria-label={t('promoCode')}
                      className="h-[38px] min-w-0 flex-1 rounded-xl border border-[#E6D4FF] bg-[#FAF6FF] px-3 font-mono text-[12.5px] font-bold uppercase text-[#2B0B4E] placeholder:font-sans placeholder:font-medium placeholder:normal-case placeholder:text-[#84729B] focus:border-[#6A11CB] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={couponValidating}
                      className="h-[38px] shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#6A11CB] to-[#FF4D8D] px-3.5 text-[12.5px] font-extrabold text-white shadow-sm active:scale-95 disabled:opacity-50"
                    >
                      {couponValidating ? '...' : t('apply')}
                    </button>
                  </form>

                  {couponError && (
                    <p className="mt-1.5 text-[11.5px] font-semibold text-[#C81E68]">
                      {couponError}
                    </p>
                  )}

                  {appliedCouponCode && (
                    <div className="mt-2 flex items-center justify-between rounded-xl bg-[#ECFDF5] px-2.5 py-1.5 text-[11.5px]">
                      <span className="font-bold text-[#15803D]">
                        {appliedCouponCode} (-{formatInr(couponDiscount)})
                      </span>
                      <button
                        type="button"
                        onClick={handleClearCoupon}
                        className="font-extrabold text-[#C81E68]"
                      >
                        {t('remove')}
                      </button>
                    </div>
                  )}

                  {activeCoupons.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {activeCoupons.map((coupon) => {
                        const isApplied = appliedCouponCode === coupon.code;
                        return (
                          <div
                            key={coupon.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE3FF] bg-[#FAF6FF] px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-[12px] font-extrabold text-[#6A11CB]">
                                {coupon.code}
                              </p>
                              <p className="mt-0.5 text-[10.5px] leading-snug text-[#5B4775]">
                                {coupon.description}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void applyCouponCode(coupon.code)}
                              disabled={isApplied || couponValidating}
                              className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-extrabold active:scale-95 ${
                                isApplied
                                  ? 'bg-[#DCFCE7] text-[#15803D]'
                                  : 'border border-[#DEC7FF] bg-white text-[#6A11CB]'
                              }`}
                            >
                              {isApplied ? t('applied') : t('apply')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Price Details Card */}
          <section
            aria-label="Price details"
            className="rounded-[16px] border border-[#EBD8FF] bg-white p-3 shadow-[0_4px_14px_-10px_rgba(106,17,203,0.14)]"
          >
            <div className="flex items-center gap-1.5">
              <ReceiptText
                aria-hidden="true"
                className="h-[17px] w-[17px] shrink-0 text-[#5B10B8] stroke-[2]"
              />
              <h2 className="text-[14px] font-extrabold text-[#2B0B4E]">
                {t('priceDetails')}{' '}
                <span className="font-semibold text-[#5E477A]">
                  ({itemCount} {itemCount === 1 ? t('item') : t('items')})
                </span>
              </h2>
            </div>

            <dl className="mt-2 space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="font-medium text-[#2B0B4E]">{t('productPrice')}</dt>
                <dd className="font-bold tabular-nums text-[#2B0B4E]">
                  {formatInr(pricing.totalProductPriceInr)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2">
                <dt className="font-semibold text-[#16A34A]">
                  {t('productDiscount')}
                </dt>
                <dd className="font-bold tabular-nums text-[#16A34A]">
                  - {formatInr(pricing.catalogDiscountInr)}
                </dd>
              </div>

              {couponDiscount > 0 && appliedCouponCode && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-semibold text-[#16A34A]">
                    {t('couponDiscount')} ({appliedCouponCode})
                  </dt>
                  <dd className="font-bold tabular-nums text-[#16A34A]">
                    - {formatInr(couponDiscount)}
                  </dd>
                </div>
              )}
            </dl>

            <div className="my-2 border-t border-[#EFE3FF]" />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-extrabold text-[#2B0B4E]">
                {t('grandTotal')}
              </span>
              <span className="text-[17px] font-extrabold tabular-nums text-[#5B10B8]">
                {formatInr(pricing.orderTotalInr)}
              </span>
            </div>

            {pricing.totalDiscountInr > 0 && (
              <div className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-[#DCFCE7] px-3 py-1.5 text-[12px] font-bold text-[#15803D]">
                <BadgePercent
                  aria-hidden="true"
                  className="h-[17px] w-[17px] shrink-0 fill-[#16A34A] text-white"
                />
                <span>
                  {t('discount')}: {formatInr(pricing.totalDiscountInr)}
                </span>
              </div>
            )}
          </section>

          {/* Step 2 Continue Button */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setStep(3)}
              className={`${CONTINUE_ACTION_BUTTON_CLASS} h-[46px] w-full text-[15px]`}
            >
              <ContinueArrowIcon className="h-[19px] w-[19px]" />
              <span>{t('continueBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          STEP 3: PAYMENT (ONLY UPI DISABLED + COD ACTIVE)
      ================================================================ */}
      {step === 3 && (
        <div className="space-y-2.5 px-3">
          {/* Total Amount Collapsible Lavender Bar */}
          <div className="overflow-hidden rounded-xl border border-[#E6D4FF] bg-[#F4ECFF]">
            <button
              type="button"
              onClick={() => setAmountExpanded((prev) => !prev)}
              aria-expanded={amountExpanded}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
            >
              <span className="inline-flex items-center gap-1.5 text-[14.5px] font-extrabold text-[#5B10B8]">
                <span>{t('grandTotal')}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 stroke-[2.5] transition-transform duration-200 ${
                    amountExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
              <span className="text-[17.5px] font-extrabold tabular-nums text-[#5B10B8]">
                {formatInr(pricing.orderTotalInr)}
              </span>
            </button>

            {amountExpanded && (
              <div className="space-y-1.5 border-t border-[#E6D4FF] bg-white px-3.5 py-2.5 text-[12.5px]">
                <div className="flex justify-between text-[#4B3568]">
                  <span>
                    {t('productPrice')} ({itemCount}{' '}
                    {itemCount === 1 ? t('item') : t('items')})
                  </span>
                  <span className="font-bold tabular-nums text-[#2B0B4E]">
                    {formatInr(pricing.totalProductPriceInr)}
                  </span>
                </div>
                {pricing.totalDiscountInr > 0 && (
                  <div className="flex justify-between font-semibold text-[#16A34A]">
                    <span>{t('discount')}</span>
                    <span className="tabular-nums">
                      - {formatInr(pricing.totalDiscountInr)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#F2E6FF] pt-1.5 font-extrabold text-[#2B0B4E]">
                  <span>{t('grandTotal')}</span>
                  <span className="tabular-nums text-[#5B10B8]">
                    {formatInr(pricing.orderTotalInr)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Select Payment Method */}
          <section aria-label={t('paymentMethod')} className="space-y-2">
            <div className="flex items-center gap-1.5 pt-0.5">
              <CreditCard
                aria-hidden="true"
                className="h-[18px] w-[18px] shrink-0 text-[#5B10B8] stroke-[2.2]"
              />
              <h2 className="text-[15px] font-extrabold text-[#2B0B4E]">
                {t('paymentMethod')}
              </h2>
            </div>

            {/* 1. UPI Payment — DISABLED & NOT SELECTABLE */}
            <div
              aria-disabled="true"
              className="flex cursor-not-allowed select-none items-center gap-3 rounded-[16px] border border-[#E6E1EE] bg-[#F3F1F6] p-3"
            >
              <UpiWordmarkIcon />

              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-extrabold leading-tight text-[#847D8F]">
                  {t('onlinePaymentLabel')} (UPI)
                </p>
                <p className="mt-0.5 text-[12px] font-medium leading-snug text-[#C81E68]">
                  {t('upiUnavailableNotice')}
                </p>
              </div>

              <Ban
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-[#FF85B3] stroke-[2]"
              />
            </div>

            {/* 2. Cash on Delivery (COD) — ACTIVE & SELECTED */}
            <button
              type="button"
              role="radio"
              aria-checked={paymentMethod === 'cod'}
              className="flex w-full items-center gap-3 rounded-[16px] border-[1.6px] border-[#6A11CB] bg-white p-3 text-left shadow-[0_5px_16px_-10px_rgba(106,17,203,0.22)] transition-transform active:scale-[0.99]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5ECFF] text-[#6A11CB]">
                <PackageCheck className="h-[20px] w-[20px] stroke-[2]" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-extrabold leading-tight text-[#2B0B4E]">
                  {t('codLabel')}
                </p>
                <p className="mt-0.5 text-[12px] font-medium leading-snug text-[#5B4775]">
                  {t('codDesc')}
                </p>
              </div>

              <span
                aria-hidden="true"
                className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full border-2 border-[#6A11CB] bg-white"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#6A11CB]" />
              </span>
            </button>
          </section>

          {/* Safe & Secure Order Notice */}
          <section
            aria-label="Safe and secure order"
            className="flex items-center gap-3 rounded-[16px] border border-[#E6D4FF] bg-[#F5EEFF] p-3"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6A11CB] text-white shadow-[0_4px_12px_rgba(106,17,203,0.28)]">
              <ShieldCheck className="h-5 w-5 stroke-[2.2]" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-extrabold text-[#2B0B4E]">
                {t('reliableDelivery')}
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-[#533F6E]">
                {t('reliableDeliveryDesc')}
              </p>
            </div>
          </section>

          {/* Visible Order Placement Error Alert */}
          {orderError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12px] font-semibold text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{orderError}</span>
            </div>
          )}

          {/* Place Order Button */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => void handlePlaceOrder()}
              disabled={submitting}
              className={`${PLACE_ORDER_ACTION_BUTTON_CLASS} h-[46px] w-full text-[15px] disabled:opacity-60`}
            >
              {submitting ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <PlaceOrderBagIcon className="h-[19px] w-[19px]" />
              )}
              <span>{submitting ? t('placingOrder') : t('placeOrder')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
