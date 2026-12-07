import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CartItem, GiftWrapSelection, GiftWrapStyle, Product } from '../types';
import { STORAGE_KEYS, readStorage, writeStorage } from '../storage/localStorageEngine';
import { storeEvents } from '../storage/storeEvents';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  isSupabaseSchemaMissingError,
} from '../lib/supabase';
import { useAuth } from './AuthContext';

const DEFAULT_GIFT_WRAP: GiftWrapSelection = {
  enabled: false,
  styleId: null,
  styleNameSnapshot: '',
  chargeInrSnapshot: 0,
  recipientName: '',
  giftMessage: '',
};

interface AddToCartOptions {
  quantity?: number;
  selectedVariants?: Record<string, string>;
  personalizationDetails?: string;
  customPhotoFileName?: string;
  customPhotoPreviewUrl?: string;
}

interface CartContextValue {
  items: CartItem[];
  wishlistIds: string[];
  isWishlistLoading: boolean;
  giftWrap: GiftWrapSelection;
  isCartDrawerOpen: boolean;
  itemCount: number;
  subtotalInr: number;
  giftWrapChargeInr: number;
  estimatedTotalInr: number;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  addToCart: (product: Product, options?: AddToCartOptions) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => boolean;
  isWishlisted: (productId: string) => boolean;
  refreshWishlist: () => Promise<void>;
  setGiftWrapEnabled: (enabled: boolean, defaultStyle?: GiftWrapStyle) => void;
  selectGiftWrapStyle: (style: GiftWrapStyle) => void;
  updateGiftWrapDetails: (
    details: Partial<Pick<GiftWrapSelection, 'recipientName' | 'giftMessage'>>
  ) => void;
  resetGiftWrap: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function getAccountWishlistKey(
  customerId?: string | null,
  email?: string | null
): string | null {
  const normalizedId = customerId?.trim();
  if (normalizedId) {
    return `${STORAGE_KEYS.WISHLIST_IDS}:uid:${normalizedId}`;
  }
  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail) return null;
  return `${STORAGE_KEYS.WISHLIST_IDS}:${normalizedEmail}`;
}

function deduplicateIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of ids) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  return unique;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { customerAccount } = useAuth();
  const customerId = customerAccount?.id ?? null;
  const customerEmail = customerAccount?.email ?? null;
  const wishlistStorageKey = getAccountWishlistKey(customerId, customerEmail);

  const [items, setItems] = useState<CartItem[]>(() =>
    readStorage<CartItem[]>(STORAGE_KEYS.CART_ITEMS, [])
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [isWishlistLoading, setIsWishlistLoading] = useState(false);
  const [giftWrap, setGiftWrap] = useState<GiftWrapSelection>(DEFAULT_GIFT_WRAP);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  const wishlistIdsRef = useRef<string[]>([]);
  const wishlistHydrationSeqRef = useRef(0);
  const activeCustomerIdRef = useRef<string | null>(customerId);
  const pendingWishlistMutationsRef = useRef<Map<string, { version: number; desiredSaved: boolean }>>(
    new Map()
  );
  const mutationCounterRef = useRef(0);
  const hydratedRemoteCartForRef = useRef<string | null>(null);
  const cartSyncTimerRef = useRef<number | null>(null);

  activeCustomerIdRef.current = customerId;

  const commitWishlistState = useCallback(
    (nextIds: string[], storageKey: string | null) => {
      const unique = deduplicateIds(nextIds);
      wishlistIdsRef.current = unique;
      setWishlistIds(unique);
      if (storageKey) {
        writeStorage(storageKey, unique);
      }
    },
    []
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.CART_ITEMS, items);
  }, [items]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.CART_GIFT_WRAP, giftWrap);
  }, [giftWrap]);

  const fetchWishlistFromSupabase = useCallback(
    async (targetCustomerId: string, targetStorageKey: string | null) => {
      if (!isSupabaseConfigured()) {
        setIsWishlistLoading(false);
        return;
      }

      const seq = ++wishlistHydrationSeqRef.current;

      try {
        const client = getSupabaseClient();
        const { data: sessionData, error: sessionErr } = await client.auth.getSession();
        const sessionUid = sessionData.session?.user?.id ?? null;

        if (
          seq !== wishlistHydrationSeqRef.current ||
          activeCustomerIdRef.current !== targetCustomerId
        ) {
          return;
        }

        if (sessionErr || !sessionUid || sessionUid !== targetCustomerId) {
          return;
        }

        const { data: wishRows, error: wishErr } = await client
          .from('customer_wishlists')
          .select('product_id, created_at')
          .eq('customer_id', sessionUid)
          .order('created_at', { ascending: false });

        if (
          seq !== wishlistHydrationSeqRef.current ||
          activeCustomerIdRef.current !== targetCustomerId
        ) {
          return;
        }

        if (!wishErr && Array.isArray(wishRows)) {
          const remoteIds = deduplicateIds(
            wishRows.map((r) => String((r as { product_id?: unknown }).product_id ?? ''))
          );

          // Respect any in-flight optimistic toggle for specific products so hydration never clobbers a live click
          let merged = [...remoteIds];
          for (const [prodId, pending] of pendingWishlistMutationsRef.current.entries()) {
            if (pending.desiredSaved) {
              if (!merged.includes(prodId)) {
                merged = [prodId, ...merged];
              }
            } else {
              merged = merged.filter((id) => id !== prodId);
            }
          }

          commitWishlistState(merged, targetStorageKey);
        } else if (wishErr && !isSupabaseSchemaMissingError(wishErr)) {
          console.warn('[GiftKart] Wishlist load failed:', wishErr.message);
        }
      } catch (err) {
        console.warn('[GiftKart] Wishlist load error:', err);
      } finally {
        if (
          seq === wishlistHydrationSeqRef.current &&
          activeCustomerIdRef.current === targetCustomerId
        ) {
          setIsWishlistLoading(false);
        }
      }
    },
    [commitWishlistState]
  );

  const refreshWishlist = useCallback(async () => {
    if (!customerId || !wishlistStorageKey) return;
    await fetchWishlistFromSupabase(customerId, wishlistStorageKey);
  }, [customerId, wishlistStorageKey, fetchWishlistFromSupabase]);

  // Hydrate wishlist & cart from Supabase for the currently signed-in customer
  useEffect(() => {
    pendingWishlistMutationsRef.current.clear();

    if (!wishlistStorageKey || !customerId) {
      wishlistHydrationSeqRef.current += 1;
      wishlistIdsRef.current = [];
      setWishlistIds([]);
      setIsWishlistLoading(false);
      hydratedRemoteCartForRef.current = null;
      return;
    }

    const storedForUser = deduplicateIds(readStorage<string[]>(wishlistStorageKey, []));
    wishlistIdsRef.current = storedForUser;
    setWishlistIds(storedForUser);

    if (!isSupabaseConfigured()) {
      setIsWishlistLoading(false);
      return;
    }

    setIsWishlistLoading(true);
    let active = true;

    void fetchWishlistFromSupabase(customerId, wishlistStorageKey);

    // 2. Hydrate Persistent Cart (once per logged-in customer)
    if (hydratedRemoteCartForRef.current !== customerId) {
      hydratedRemoteCartForRef.current = customerId;
      void (async () => {
        try {
          const client = getSupabaseClient();
          const { data: sessionData } = await client.auth.getSession();
          const sessionUid = sessionData.session?.user?.id ?? null;
          if (!active || !sessionUid || sessionUid !== customerId) return;

          const { data: cartRow, error: cartErr } = await client
            .from('customer_carts')
            .select('items, gift_wrap')
            .eq('customer_id', sessionUid)
            .maybeSingle();

          if (!active) return;
          if (!cartErr && cartRow) {
            const remoteItems = Array.isArray(cartRow.items)
              ? (cartRow.items as CartItem[])
              : [];
            const remoteWrap =
              cartRow.gift_wrap &&
              typeof cartRow.gift_wrap === 'object' &&
              'enabled' in cartRow.gift_wrap
                ? (cartRow.gift_wrap as GiftWrapSelection)
                : null;

            setItems((localItems) =>
              localItems.length === 0 && remoteItems.length > 0 ? remoteItems : localItems
            );
            if (remoteWrap) {
              setGiftWrap((localWrap) =>
                !localWrap.enabled && remoteWrap.enabled ? remoteWrap : localWrap
              );
            }
          }
        } catch {
          // Keep localStorage cache seamlessly
        }
      })();
    }

    return () => {
      active = false;
    };
  }, [wishlistStorageKey, customerId, fetchWishlistFromSupabase]);

  // Live Realtime + cross-tab wishlist sync for the signed-in customer
  useEffect(() => {
    if (!customerId || !wishlistStorageKey) return;

    const unsubscribe = storeEvents.subscribe((topic) => {
      if (topic === 'wishlist' && pendingWishlistMutationsRef.current.size === 0) {
        void fetchWishlistFromSupabase(customerId, wishlistStorageKey);
      }
    });

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === wishlistStorageKey &&
        pendingWishlistMutationsRef.current.size === 0
      ) {
        const synced = deduplicateIds(readStorage<string[]>(wishlistStorageKey, []));
        wishlistIdsRef.current = synced;
        setWishlistIds(synced);
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', handleStorage);
    };
  }, [customerId, wishlistStorageKey, fetchWishlistFromSupabase]);

  // Debounce-persist cart + gift wrap to Supabase customer_carts when authenticated
  useEffect(() => {
    if (!customerId || !isSupabaseConfigured() || typeof window === 'undefined') {
      return;
    }
    if (cartSyncTimerRef.current !== null) {
      window.clearTimeout(cartSyncTimerRef.current);
    }
    cartSyncTimerRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          const client = getSupabaseClient();
          const { data: sessionData } = await client.auth.getSession();
          const sessionUid = sessionData.session?.user?.id ?? null;
          if (!sessionUid || sessionUid !== customerId) return;

          await client
            .from('customer_carts')
            .upsert(
              {
                customer_id: sessionUid,
                items,
                gift_wrap: giftWrap,
              },
              { onConflict: 'customer_id' }
            );
        } catch {
          // Non-blocking cart sync
        }
      })();
    }, 450);

    return () => {
      if (cartSyncTimerRef.current !== null) {
        window.clearTimeout(cartSyncTimerRef.current);
      }
    };
  }, [customerId, items, giftWrap]);

  const addToCart = useCallback((product: Product, options?: AddToCartOptions) => {
    const qty = Math.max(1, options?.quantity ?? 1);
    const selectedVariants = options?.selectedVariants ?? {};
    const personalizationDetails = (options?.personalizationDetails ?? '').trim();
    const customPhotoFileName = options?.customPhotoFileName;
    const customPhotoPreviewUrl = options?.customPhotoPreviewUrl;
    const signature = `${product.id}::${JSON.stringify(selectedVariants)}::${personalizationDetails}::${customPhotoFileName ?? ''}`;

    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.cartItemId === signature);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          unitPriceInr: product.priceInr,
          compareAtPriceInr: product.compareAtPriceInr,
          quantity: next[existingIdx].quantity + qty,
        };
        return next;
      }
      const nextItem: CartItem = {
        cartItemId: signature,
        productId: product.id,
        productSlug: product.slug,
        productName: product.name,
        productSku: product.sku,
        unitPriceInr: product.priceInr,
        compareAtPriceInr: product.compareAtPriceInr,
        quantity: qty,
        selectedVariants,
        personalizationDetails,
        customPhotoFileName,
        customPhotoPreviewUrl,
        image: product.images[0],
      };
      return [...prev, nextItem];
    });
  }, []);

  const updateQuantity = useCallback((cartItemId: string, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((i) => i.cartItemId !== cartItemId);
      }
      return prev.map((i) =>
        i.cartItemId === cartItemId ? { ...i, quantity } : i
      );
    });
  }, []);

  const removeItem = useCallback((cartItemId: string) => {
    setItems((prev) => prev.filter((i) => i.cartItemId !== cartItemId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setGiftWrap(DEFAULT_GIFT_WRAP);
  }, []);

  const persistWishlistMutation = useCallback(
    async (
      targetCustomerId: string,
      targetStorageKey: string,
      productId: string,
      shouldSave: boolean,
      mutationVersion: number
    ) => {
      const revertIfLatest = () => {
        if (activeCustomerIdRef.current !== targetCustomerId) return;
        const currentPending = pendingWishlistMutationsRef.current.get(productId);
        if (!currentPending || currentPending.version !== mutationVersion) return;

        pendingWishlistMutationsRef.current.delete(productId);
        const reverted = shouldSave
          ? wishlistIdsRef.current.filter((id) => id !== productId)
          : [productId, ...wishlistIdsRef.current.filter((id) => id !== productId)];
        commitWishlistState(reverted, targetStorageKey);
      };

      try {
        const client = getSupabaseClient();
        const { data: sessionData, error: sessionErr } = await client.auth.getSession();
        const sessionUser = sessionData.session?.user ?? null;

        if (sessionErr || !sessionUser || sessionUser.id !== targetCustomerId) {
          console.warn('[GiftKart] Wishlist save requires an active authenticated session.');
          revertIfLatest();
          return;
        }

        if (shouldSave) {
          let { error } = await client
            .from('customer_wishlists')
            .upsert(
              { customer_id: sessionUser.id, product_id: productId },
              { onConflict: 'customer_id,product_id', ignoreDuplicates: true }
            );

          // Self-heal missing customer row (e.g. Google OAuth or pre-migration auth user)
          if (
            error &&
            error.code === '23503' &&
            String(error.message ?? '').toLowerCase().includes('customer')
          ) {
            const meta = (sessionUser.user_metadata ?? {}) as Record<string, unknown>;
            const normalizedEmail = (sessionUser.email ?? customerAccount?.email ?? '')
              .trim()
              .toLowerCase();
            const fullName =
              customerAccount?.fullName?.trim() ||
              String(meta.full_name ?? meta.name ?? '').trim() ||
              normalizedEmail.split('@')[0] ||
              'GiftKart Customer';

            if (normalizedEmail) {
              await client.from('customers').insert({
                id: sessionUser.id,
                full_name: fullName,
                email: normalizedEmail,
                phone: customerAccount?.phone?.trim() || String(meta.phone ?? '').trim(),
                default_city:
                  customerAccount?.defaultCity?.trim() ||
                  String(meta.default_city ?? 'Jalchak').trim() ||
                  'Jalchak',
                avatar_url:
                  customerAccount?.avatarUrl ??
                  (typeof meta.avatar_url === 'string' ? meta.avatar_url : null),
                status: 'ACTIVE',
              });

              const retry = await client
                .from('customer_wishlists')
                .upsert(
                  { customer_id: sessionUser.id, product_id: productId },
                  { onConflict: 'customer_id,product_id', ignoreDuplicates: true }
                );
              error = retry.error;
            }
          }

          if (error && !isSupabaseSchemaMissingError(error)) {
            console.warn('[GiftKart] Failed to save wishlist item to Supabase:', error.message);
            revertIfLatest();
            return;
          }
        } else {
          const { error } = await client
            .from('customer_wishlists')
            .delete()
            .eq('customer_id', sessionUser.id)
            .eq('product_id', productId);

          if (error && !isSupabaseSchemaMissingError(error)) {
            console.warn(
              '[GiftKart] Failed to remove wishlist item from Supabase:',
              error.message
            );
            revertIfLatest();
            return;
          }
        }

        const currentPending = pendingWishlistMutationsRef.current.get(productId);
        if (currentPending && currentPending.version === mutationVersion) {
          pendingWishlistMutationsRef.current.delete(productId);
        }
      } catch (err) {
        console.warn('[GiftKart] Wishlist sync exception:', err);
        revertIfLatest();
      }
    },
    [commitWishlistState, customerAccount]
  );

  const toggleWishlist = useCallback(
    (rawProductId: string) => {
      const productId = typeof rawProductId === 'string' ? rawProductId.trim() : '';
      if (!productId || !wishlistStorageKey || !customerId) {
        return false;
      }

      const wasSaved = wishlistIdsRef.current.includes(productId);
      const added = !wasSaved;
      const next = added
        ? [productId, ...wishlistIdsRef.current.filter((id) => id !== productId)]
        : wishlistIdsRef.current.filter((id) => id !== productId);

      commitWishlistState(next, wishlistStorageKey);

      if (isSupabaseConfigured()) {
        const version = ++mutationCounterRef.current;
        pendingWishlistMutationsRef.current.set(productId, {
          version,
          desiredSaved: added,
        });
        void persistWishlistMutation(
          customerId,
          wishlistStorageKey,
          productId,
          added,
          version
        );
      }

      return added;
    },
    [wishlistStorageKey, customerId, commitWishlistState, persistWishlistMutation]
  );

  const isWishlisted = useCallback(
    (productId: string) =>
      Boolean(wishlistStorageKey && customerId) && wishlistIds.includes(productId),
    [wishlistIds, wishlistStorageKey, customerId]
  );

  const setGiftWrapEnabled = useCallback((_enabled: boolean, _defaultStyle?: GiftWrapStyle) => {
    setGiftWrap(DEFAULT_GIFT_WRAP);
  }, []);

  const selectGiftWrapStyle = useCallback((_style: GiftWrapStyle) => {
    setGiftWrap(DEFAULT_GIFT_WRAP);
  }, []);

  const updateGiftWrapDetails = useCallback(
    (_details: Partial<Pick<GiftWrapSelection, 'recipientName' | 'giftMessage'>>) => {
      setGiftWrap(DEFAULT_GIFT_WRAP);
    },
    []
  );

  const resetGiftWrap = useCallback(() => {
    setGiftWrap(DEFAULT_GIFT_WRAP);
  }, []);

  const summary = useMemo(() => {
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalInr = items.reduce(
      (sum, item) => sum + item.unitPriceInr * item.quantity,
      0
    );
    const giftWrapChargeInr = 0;
    const estimatedTotalInr = subtotalInr;
    return { itemCount, subtotalInr, giftWrapChargeInr, estimatedTotalInr };
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        wishlistIds,
        isWishlistLoading,
        giftWrap,
        isCartDrawerOpen,
        ...summary,
        openCartDrawer: () => setIsCartDrawerOpen(true),
        closeCartDrawer: () => setIsCartDrawerOpen(false),
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        toggleWishlist,
        isWishlisted,
        refreshWishlist,
        setGiftWrapEnabled,
        selectGiftWrapStyle,
        updateGiftWrapDetails,
        resetGiftWrap,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
