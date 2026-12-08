import { useCallback, useEffect, useRef, useState } from 'react';
import { services } from '../services/registry';
import { storeEvents, type StoreEventTopic } from '../storage/storeEvents';
import { storeQueryCache } from '../services/cache/storeQueryCache';
import type {
  AdminActivityLog,
  AdminPaymentRecord,
  Category,
  Coupon,
  DemoOrder,
  GiftWrapConfig,
  MobileAnimationBanner,
  NewsletterSubscriber,
  OrderNotificationRecord,
  Product,
  ProductFilterParams,
  ProductReview,
  RecentlyDeletedBundle,
  RegisteredCustomer,
  SavedAddress,
  StoreNotification,
  StoreSettings,
} from '../types';
import type { MobileAnimationListResult } from '../services/interfaces';

interface AsyncState<T> {
  data: T;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

interface ResourceCacheOptions {
  cacheKey: string;
  staleTimeMs?: number;
  persist?: boolean;
  enabled?: boolean;
}

function useAsyncStoreResource<T>(
  fetcher: () => Promise<T>,
  initialValue: T,
  topics: StoreEventTopic[],
  options: ResourceCacheOptions
): AsyncState<T> {
  const { cacheKey, staleTimeMs = 30_000, persist = false, enabled = true } = options;

  const initialSnapshot = enabled ? storeQueryCache.peek<T>(cacheKey, persist) : null;
  const [data, setData] = useState<T>(() =>
    initialSnapshot ? initialSnapshot.data : initialValue
  );
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    enabled ? !initialSnapshot : false
  );
  const [error, setError] = useState<string | null>(null);
  const hasDataRef = useRef<boolean>(Boolean(initialSnapshot));
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  // Sync state immediately if cacheKey or enabled changes (e.g., navigating between orders/categories)
  const prevKeyRef = useRef(`${enabled ? '1' : '0'}:${cacheKey}`);
  const nextCompositeKey = `${enabled ? '1' : '0'}:${cacheKey}`;
  if (prevKeyRef.current !== nextCompositeKey) {
    prevKeyRef.current = nextCompositeKey;
    if (!enabled) {
      hasDataRef.current = false;
      setData(initialValue);
      setIsLoading(false);
    } else {
      const nextSnap = storeQueryCache.peek<T>(cacheKey, persist);
      if (nextSnap) {
        hasDataRef.current = true;
        setData(nextSnap.data);
        setIsLoading(false);
      } else {
        hasDataRef.current = false;
        setData(initialValue);
        setIsLoading(true);
      }
    }
  }

  const mountedRef = useRef(true);
  const activeCacheKeyRef = useRef(cacheKey);
  activeCacheKeyRef.current = cacheKey;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runFetch = useCallback(
    async (force: boolean) => {
      if (!enabled) {
        if (mountedRef.current) setIsLoading(false);
        return;
      }
      const targetKey = cacheKey;
      if (!hasDataRef.current && mountedRef.current) {
        setIsLoading(true);
      }
      if (mountedRef.current) setError(null);
      try {
        const result = await storeQueryCache.fetch<T>(
          targetKey,
          () => fetcherRef.current(),
          {
            staleTimeMs,
            topics,
            persist,
            force,
          }
        );
        if (!mountedRef.current || activeCacheKeyRef.current !== targetKey) return;
        hasDataRef.current = true;
        setData(result);
      } catch (err) {
        if (!mountedRef.current || activeCacheKeyRef.current !== targetKey) return;
        setError(err instanceof Error ? err.message : 'Unable to load store data.');
      } finally {
        if (mountedRef.current && activeCacheKeyRef.current === targetKey) {
          setIsLoading(false);
        }
      }
    },
    [cacheKey, enabled, persist, staleTimeMs, topics]
  );

  const refresh = useCallback(() => runFetch(true), [runFetch]);

  useEffect(() => {
    if (!enabled) return;
    const unsubKey = storeQueryCache.subscribe<T>(cacheKey, (nextData) => {
      if (!mountedRef.current || activeCacheKeyRef.current !== cacheKey) return;
      hasDataRef.current = true;
      setData(nextData);
      setIsLoading(false);
    });
    void runFetch(false);
    return unsubKey;
  }, [cacheKey, enabled, runFetch]);

  useEffect(() => {
    if (!enabled) return;
    return storeEvents.subscribe((topic) => {
      if (topic === 'all' || topics.includes(topic)) {
        // Deduplicated across all mounted hooks sharing the same cacheKey
        void runFetch(false);
      }
    });
  }, [enabled, runFetch, topics]);

  return { data, isLoading, error, refresh };
}

const CATALOG_TOPICS: StoreEventTopic[] = ['catalog'];
const GIFT_WRAP_TOPICS: StoreEventTopic[] = ['giftWrap'];
const SETTINGS_TOPICS: StoreEventTopic[] = ['settings'];
const ORDER_TOPICS: StoreEventTopic[] = ['orders'];
const COUPON_TOPICS: StoreEventTopic[] = ['coupons'];
const COMMUNITY_TOPICS: StoreEventTopic[] = ['community'];
const SAVED_ADDRESS_TOPICS: StoreEventTopic[] = ['community', 'auth'];
const CUSTOMER_TOPICS: StoreEventTopic[] = ['customers', 'orders', 'auth'];
const DELETE_MGMT_TOPICS: StoreEventTopic[] = ['customers', 'orders', 'auth'];
const ACTIVITY_TOPICS: StoreEventTopic[] = ['activity', 'auth'];
const ADMIN_BADGE_TOPICS: StoreEventTopic[] = ['orders', 'community', 'auth'];

export interface AdminNavBadgeSummary {
  pendingOrdersCount: number;
  pendingAddressChangeCount: number;
  realReviewsCount: number;
}

const EMPTY_ADMIN_NAV_BADGES: AdminNavBadgeSummary = {
  pendingOrdersCount: 0,
  pendingAddressChangeCount: 0,
  realReviewsCount: 0,
};

const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_PRODUCTS: Product[] = [];
const EMPTY_NOTIFICATIONS: StoreNotification[] = [];
const EMPTY_ORDERS: DemoOrder[] = [];
const EMPTY_ORDER_NOTIFICATIONS: OrderNotificationRecord[] = [];
const EMPTY_COUPONS: Coupon[] = [];
const EMPTY_CUSTOMERS: RegisteredCustomer[] = [];
const EMPTY_ACTIVITY_LOGS: AdminActivityLog[] = [];
const EMPTY_ADDRESSES: SavedAddress[] = [];
const EMPTY_REVIEWS: ProductReview[] = [];
const EMPTY_SUBSCRIBERS: NewsletterSubscriber[] = [];
const EMPTY_ADMIN_PAYMENTS: AdminPaymentRecord[] = [];
const EMPTY_RECENTLY_DELETED: RecentlyDeletedBundle = {
  customers: [],
  orders: [],
  payments: [],
};
const EMPTY_MOBILE_ANIMATIONS: MobileAnimationListResult = {
  items: [],
  migrationRequired: false,
};

export function useCategories(includeInactive = false): AsyncState<Category[]> {
  const fetcher = useCallback(
    () => services.catalog.getCategories(includeInactive),
    [includeInactive]
  );
  return useAsyncStoreResource(fetcher, EMPTY_CATEGORIES, CATALOG_TOPICS, {
    cacheKey: `categories:${includeInactive ? 'all' : 'active'}`,
    staleTimeMs: 45_000,
    persist: !includeInactive,
  });
}

export function useProducts(filters?: ProductFilterParams): AsyncState<Product[]> {
  const normalizedFilters: ProductFilterParams = {};
  if (filters) {
    if (filters.categoryId) normalizedFilters.categoryId = filters.categoryId;
    if (filters.subcategoryId) normalizedFilters.subcategoryId = filters.subcategoryId;
    if (filters.occasion) normalizedFilters.occasion = filters.occasion;
    if (filters.search) normalizedFilters.search = filters.search;
    if (filters.bestSellersOnly) normalizedFilters.bestSellersOnly = true;
    if (filters.featuredOnly) normalizedFilters.featuredOnly = true;
    if (filters.customizableOnly) normalizedFilters.customizableOnly = true;
    if (filters.includeInactive) normalizedFilters.includeInactive = true;
    if (filters.sortBy) normalizedFilters.sortBy = filters.sortBy;
  }
  const filterKey = JSON.stringify(normalizedFilters);
  const isDefaultStorefrontList = filterKey === '{}';

  const fetcher = useCallback(() => {
    const parsed = JSON.parse(filterKey) as ProductFilterParams;
    return services.catalog.getProducts(parsed);
  }, [filterKey]);

  return useAsyncStoreResource(fetcher, EMPTY_PRODUCTS, CATALOG_TOPICS, {
    cacheKey: `products:${filterKey}`,
    staleTimeMs: 45_000,
    persist: isDefaultStorefrontList,
  });
}

export function useGiftWrapConfig(): AsyncState<GiftWrapConfig | null> {
  const fetcher = useCallback(() => services.giftWrap.getConfig(), []);
  return useAsyncStoreResource<GiftWrapConfig | null>(
    fetcher,
    null,
    GIFT_WRAP_TOPICS,
    {
      cacheKey: 'gift_wrap_config',
      staleTimeMs: 60_000,
      persist: true,
    }
  );
}

export function useStoreSettings(): AsyncState<StoreSettings | null> {
  const fetcher = useCallback(() => services.settings.getSettings(), []);
  return useAsyncStoreResource<StoreSettings | null>(
    fetcher,
    null,
    SETTINGS_TOPICS,
    {
      cacheKey: 'store_settings',
      staleTimeMs: 60_000,
      persist: true,
    }
  );
}

export function useStoreNotifications(
  includeInactive = false
): AsyncState<StoreNotification[]> {
  const fetcher = useCallback(
    () => services.notifications.listNotifications(includeInactive),
    [includeInactive]
  );
  return useAsyncStoreResource<StoreNotification[]>(
    fetcher,
    EMPTY_NOTIFICATIONS,
    SETTINGS_TOPICS,
    {
      cacheKey: `store_notifications:${includeInactive ? 'all' : 'active'}`,
      staleTimeMs: 45_000,
      persist: !includeInactive,
    }
  );
}

export function useOrders(): AsyncState<DemoOrder[]> {
  const fetcher = useCallback(() => services.orders.listOrders(), []);
  return useAsyncStoreResource(fetcher, EMPTY_ORDERS, ORDER_TOPICS, {
    cacheKey: 'orders:all',
    staleTimeMs: 15_000,
    persist: false,
  });
}

export function useCustomerOrders(
  customerAccountId?: string,
  email?: string
): AsyncState<DemoOrder[]> {
  const hasIdentity = Boolean(customerAccountId?.trim() || email?.trim());
  const fetcher = useCallback(async () => {
    const orders = await services.orders.getOrdersByCustomerAccount(
      customerAccountId,
      email
    );
    for (const order of orders) {
      if (order.orderNumber) {
        storeQueryCache.seedOrder(order, ORDER_TOPICS);
      }
    }
    return orders;
  }, [customerAccountId, email]);
  return useAsyncStoreResource(fetcher, EMPTY_ORDERS, ORDER_TOPICS, {
    cacheKey: `customer_orders:${customerAccountId ?? ''}:${(email ?? '').toLowerCase()}`,
    staleTimeMs: 30_000,
    persist: false,
    enabled: hasIdentity,
  });
}

export function useOrderByNumber(orderNumber?: string): AsyncState<DemoOrder | null> & {
  setCachedOrder: (order: DemoOrder) => void;
} {
  const normalized = (orderNumber || '').trim().toUpperCase();
  const cacheKey = `order_detail:${normalized}`;

  const fetcher = useCallback(
    () => services.orders.getOrderByNumber(normalized),
    [normalized]
  );

  const resource = useAsyncStoreResource<DemoOrder | null>(
    fetcher,
    null,
    ORDER_TOPICS,
    {
      cacheKey,
      staleTimeMs: 8_000,
      persist: false,
      enabled: Boolean(normalized),
    }
  );

  const setCachedOrder = useCallback((nextOrder: DemoOrder) => {
    storeQueryCache.setOrder(nextOrder, ORDER_TOPICS);
  }, []);

  return { ...resource, setCachedOrder };
}

export function useCustomerOrderNotifications(
  customerAccountId?: string,
  email?: string
): AsyncState<OrderNotificationRecord[]> {
  const hasIdentity = Boolean(customerAccountId?.trim() || email?.trim());
  const fetcher = useCallback(
    () => services.orders.getCustomerOrderNotifications(customerAccountId, email),
    [customerAccountId, email]
  );
  return useAsyncStoreResource(
    fetcher,
    EMPTY_ORDER_NOTIFICATIONS,
    ORDER_TOPICS,
    {
      cacheKey: `customer_order_notifs:${customerAccountId ?? ''}:${(email ?? '').toLowerCase()}`,
      staleTimeMs: 30_000,
      persist: false,
      enabled: hasIdentity,
    }
  );
}

export function useAdminNavBadges(enabled = true): AsyncState<AdminNavBadgeSummary> {
  const fetcher = useCallback(async (): Promise<AdminNavBadgeSummary> => {
    const [orderBadges, realReviewsCount] = await Promise.all([
      services.orders.getAdminOrderBadgeSummary(),
      services.community.getRealReviewsCount(),
    ]);
    return {
      pendingOrdersCount: orderBadges.pendingOrdersCount,
      pendingAddressChangeCount: orderBadges.pendingAddressChangeCount,
      realReviewsCount,
    };
  }, []);

  return useAsyncStoreResource(
    fetcher,
    EMPTY_ADMIN_NAV_BADGES,
    ADMIN_BADGE_TOPICS,
    {
      cacheKey: 'admin_nav_badges',
      staleTimeMs: 30_000,
      persist: false,
      enabled,
    }
  );
}

export function useCoupons(): AsyncState<Coupon[]> {
  const fetcher = useCallback(() => services.promotions.listCoupons(), []);
  return useAsyncStoreResource(fetcher, EMPTY_COUPONS, COUPON_TOPICS, {
    cacheKey: 'coupons:all',
    staleTimeMs: 45_000,
    persist: true,
  });
}

export function useRegisteredCustomers(): AsyncState<RegisteredCustomer[]> {
  const fetcher = useCallback(() => services.customers.listCustomers(), []);
  return useAsyncStoreResource(fetcher, EMPTY_CUSTOMERS, CUSTOMER_TOPICS, {
    cacheKey: 'customers:all',
    staleTimeMs: 20_000,
    persist: false,
  });
}

export function useAdminActivityLogs(): AsyncState<AdminActivityLog[]> {
  const fetcher = useCallback(() => services.adminAuth.getActivityLogs(), []);
  return useAsyncStoreResource(fetcher, EMPTY_ACTIVITY_LOGS, ACTIVITY_TOPICS, {
    cacheKey: 'admin_activity_logs',
    staleTimeMs: 20_000,
    persist: false,
  });
}

export function useSavedAddresses(accountId?: string): AsyncState<SavedAddress[]> {
  const fetcher = useCallback(() => services.community.listSavedAddresses(), []);
  return useAsyncStoreResource(fetcher, EMPTY_ADDRESSES, SAVED_ADDRESS_TOPICS, {
    cacheKey: accountId ? `saved_addresses:${accountId}` : 'saved_addresses:guest',
    staleTimeMs: 30_000,
    persist: false,
  });
}

export function useProductReviews(
  productId?: string,
  enabled = true
): AsyncState<ProductReview[]> {
  const fetcher = useCallback(
    () => services.community.listReviews(productId),
    [productId]
  );
  return useAsyncStoreResource(fetcher, EMPTY_REVIEWS, COMMUNITY_TOPICS, {
    cacheKey: `product_reviews:${productId ?? 'all'}`,
    staleTimeMs: 30_000,
    persist: false,
    enabled,
  });
}

export function useOrderReviews(
  orderId?: string,
  enabled = true
): AsyncState<ProductReview[]> {
  const cleanId = (orderId || '').trim();
  const fetcher = useCallback(
    () => services.community.listReviewsByOrder(cleanId),
    [cleanId]
  );
  return useAsyncStoreResource(fetcher, EMPTY_REVIEWS, COMMUNITY_TOPICS, {
    cacheKey: `order_reviews:${cleanId || 'none'}`,
    staleTimeMs: 30_000,
    persist: false,
    enabled: Boolean(enabled && cleanId),
  });
}

export function useNewsletterSubscribers(): AsyncState<NewsletterSubscriber[]> {
  const fetcher = useCallback(
    () => services.community.listNewsletterSubscribers(),
    []
  );
  return useAsyncStoreResource(fetcher, EMPTY_SUBSCRIBERS, COMMUNITY_TOPICS, {
    cacheKey: 'newsletter_subscribers',
    staleTimeMs: 30_000,
    persist: false,
  });
}

export function useAdminPayments(): AsyncState<AdminPaymentRecord[]> {
  const fetcher = useCallback(() => services.deleteManagement.listActivePayments(), []);
  return useAsyncStoreResource(fetcher, EMPTY_ADMIN_PAYMENTS, DELETE_MGMT_TOPICS, {
    cacheKey: 'admin_payments:active',
    staleTimeMs: 15_000,
    persist: false,
  });
}

export function useRecentlyDeleted(): AsyncState<RecentlyDeletedBundle> {
  const fetcher = useCallback(() => services.deleteManagement.listRecentlyDeleted(), []);
  return useAsyncStoreResource(fetcher, EMPTY_RECENTLY_DELETED, DELETE_MGMT_TOPICS, {
    cacheKey: 'admin_recently_deleted:all',
    staleTimeMs: 10_000,
    persist: false,
  });
}

export function usePublishedMobileAnimation(): AsyncState<MobileAnimationBanner | null> {
  const fetcher = useCallback(() => services.mobileAnimations.getPublishedAnimation(), []);
  return useAsyncStoreResource<MobileAnimationBanner | null>(
    fetcher,
    null,
    SETTINGS_TOPICS,
    {
      cacheKey: 'mobile_animation_banner:published',
      staleTimeMs: 30_000,
      persist: true,
    }
  );
}

export function useAdminMobileAnimations(): AsyncState<MobileAnimationListResult> {
  const fetcher = useCallback(() => services.mobileAnimations.listAllAnimations(), []);
  return useAsyncStoreResource<MobileAnimationListResult>(
    fetcher,
    EMPTY_MOBILE_ANIMATIONS,
    SETTINGS_TOPICS,
    {
      cacheKey: 'mobile_animation_banner:admin_all',
      staleTimeMs: 10_000,
      persist: false,
    }
  );
}
