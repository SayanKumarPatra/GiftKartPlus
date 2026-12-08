import { storeEvents, type StoreEventTopic } from '../../storage/storeEvents';
import type { DemoOrder } from '../../types';

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  topics: StoreEventTopic[];
  persist: boolean;
}

interface FetchOptions {
  staleTimeMs?: number;
  topics: StoreEventTopic[];
  persist?: boolean;
  force?: boolean;
}

const PERSIST_PREFIX = 'giftkart:swr:v1:';
const PERSIST_MAX_AGE_MS = 30 * 60 * 1000; // 30 minutes max for persisted storefront snapshot
const PERSIST_MAX_BYTES = 1_800_000; // Safely caches full catalog/categories while staying well under 5MB localStorage limit

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const dirtyInflightKeys = new Set<string>();
const keyGenerations = new Map<string, number>();
const keyListeners = new Map<string, Set<(data: unknown) => void>>();

function bumpGeneration(key: string): number {
  const next = (keyGenerations.get(key) ?? 0) + 1;
  keyGenerations.set(key, next);
  return next;
}

/**
 * Computes a monotonic freshness timestamp for an order across its main updated_at,
 * status history, payment history, and notification records so stale responses
 * can never overwrite newer concurrent updates from another device.
 */
export function getOrderVersionMs(order: DemoOrder | null | undefined): number {
  if (!order) return 0;
  let maxMs = 0;

  const consider = (iso?: string | null) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  };

  consider(order.updatedAt);
  consider(order.createdAt);
  consider(order.shippingDetails?.deliveredAt);
  consider(order.paymentDetails?.confirmedAt);
  consider(order.paymentDetails?.collectionDate);

  if (Array.isArray(order.statusHistory)) {
    for (const h of order.statusHistory) consider(h?.timestamp);
  }
  if (Array.isArray(order.paymentHistory)) {
    for (const p of order.paymentHistory) consider(p?.timestamp);
  }
  if (Array.isArray(order.notifications)) {
    for (const n of order.notifications) consider(n?.sentAt);
  }
  return maxMs;
}

/**
 * Returns true if `incoming` is at least as fresh as `existing` (or `existing` is absent).
 * Prevents out-of-order HTTP responses from rolling back a newer status or payment update.
 */
export function isIncomingOrderFresher(
  existing: DemoOrder | null | undefined,
  incoming: DemoOrder
): boolean {
  if (!existing) return true;
  if (existing.id && incoming.id && existing.id !== incoming.id) return true;

  const existingMs = getOrderVersionMs(existing);
  const incomingMs = getOrderVersionMs(incoming);

  if (incomingMs > existingMs) return true;
  if (incomingMs < existingMs) return false;

  // Equal timestamps: prefer the record with more hydrated items/history/payment/notification entries
  const existingDepth =
    (existing.items?.length ?? 0) +
    (existing.statusHistory?.length ?? 0) +
    (existing.paymentHistory?.length ?? 0) +
    (existing.notifications?.length ?? 0);
  const incomingDepth =
    (incoming.items?.length ?? 0) +
    (incoming.statusHistory?.length ?? 0) +
    (incoming.paymentHistory?.length ?? 0) +
    (incoming.notifications?.length ?? 0);

  return incomingDepth >= existingDepth;
}

function readPersistedSnapshot<T>(key: string): { data: T; fetchedAt: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PERSIST_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: T; fetchedAt?: number };
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'number' ||
      parsed.data === undefined
    ) {
      return null;
    }
    if (Date.now() - parsed.fetchedAt > PERSIST_MAX_AGE_MS) {
      window.localStorage.removeItem(`${PERSIST_PREFIX}${key}`);
      return null;
    }
    return { data: parsed.data, fetchedAt: parsed.fetchedAt };
  } catch {
    return null;
  }
}

function writePersistedSnapshot<T>(key: string, data: T, fetchedAt: number): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify({ data, fetchedAt });
    if (serialized.length > PERSIST_MAX_BYTES) {
      // Skip persisting oversized payloads (e.g. legacy base64 data URLs)
      return;
    }
    window.localStorage.setItem(`${PERSIST_PREFIX}${key}`, serialized);
  } catch {
    // Ignore storage quota / private mode failures silently
  }
}

function removePersistedSnapshot(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${PERSIST_PREFIX}${key}`);
  } catch {
    // Ignore
  }
}

function notifyKeyListeners(key: string, data: unknown): void {
  const subs = keyListeners.get(key);
  if (!subs || subs.size === 0) return;
  subs.forEach((fn) => {
    try {
      fn(data);
    } catch {
      // Ignore individual listener errors
    }
  });
}

function markKeyStaleInternal(key: string, entry?: CacheEntry<unknown>): void {
  bumpGeneration(key);
  if (inflightRequests.has(key)) {
    // Critical race guard: if a Realtime event arrives while an older fetch is still in flight,
    // queue a fresh follow-up fetch immediately after it settles so the update is never swallowed!
    dirtyInflightKeys.add(key);
  }
  const target = entry ?? memoryCache.get(key);
  if (target) {
    target.fetchedAt = 0;
    if (target.persist) {
      removePersistedSnapshot(key);
    }
  } else {
    removePersistedSnapshot(key);
  }
}

function patchOrderIntoCachedLists(nextOrder: DemoOrder): void {
  memoryCache.forEach((entry, key) => {
    if (
      !key.startsWith('customer_orders:') &&
      key !== 'orders:all'
    ) {
      return;
    }
    if (!Array.isArray(entry.data)) return;
    const list = entry.data as DemoOrder[];
    const idx = list.findIndex(
      (item) =>
        item &&
        (item.id === nextOrder.id ||
          (item.orderNumber &&
            nextOrder.orderNumber &&
            item.orderNumber.toUpperCase() === nextOrder.orderNumber.toUpperCase()))
    );
    if (idx === -1) return;
    if (!isIncomingOrderFresher(list[idx], nextOrder)) return;

    const updatedList = [...list];
    updatedList[idx] = nextOrder;
    entry.data = updatedList;
    notifyKeyListeners(key, updatedList);
  });
}

// Automatically mark matching cached entries stale whenever storeEvents fires
// (Admin saves, checkout stock updates, Realtime DB events, Auth sign-in/out).
storeEvents.subscribe((topic) => {
  memoryCache.forEach((entry, key) => {
    if (topic === 'all' || entry.topics.includes(topic)) {
      markKeyStaleInternal(key, entry);
    }
  });
  // Ensure settings keys (including localStorage-hydrated entries whose topics may still be empty
  // and in-flight requests) are ALWAYS invalidated immediately when settings change.
  if (topic === 'settings' || topic === 'all') {
    const settingsKeys = ['store_settings', 'published_mobile_animation'];
    for (const sKey of settingsKeys) {
      markKeyStaleInternal(sKey);
    }
    memoryCache.forEach((entry, key) => {
      if (key.startsWith('store_notifications:')) {
        markKeyStaleInternal(key, entry);
      }
    });
    inflightRequests.forEach((_, key) => {
      if (
        key === 'store_settings' ||
        key === 'published_mobile_animation' ||
        key.startsWith('store_notifications:')
      ) {
        bumpGeneration(key);
        dirtyInflightKeys.add(key);
      }
    });
  }
  // Also mark any in-flight order/payment keys that may not have committed to memoryCache yet
  if (topic === 'orders' || topic === 'all') {
    inflightRequests.forEach((_, key) => {
      if (
        key.startsWith('order_detail:') ||
        key.startsWith('customer_orders:') ||
        key.startsWith('customer_order_notifs:') ||
        key.startsWith('orders:') ||
        key.startsWith('admin_orders:') ||
        key.startsWith('admin_payments:') ||
        key === 'admin_nav_badges'
      ) {
        bumpGeneration(key);
        dirtyInflightKeys.add(key);
      }
    });
  }
});

export const storeQueryCache = {
  /**
   * Synchronously reads warm data from in-memory cache or persisted storefront snapshot.
   * Returns null if nothing is cached yet.
   */
  peek<T>(key: string, persist = false): { data: T; fetchedAt: number } | null {
    const mem = memoryCache.get(key);
    if (mem) {
      return { data: mem.data as T, fetchedAt: mem.fetchedAt };
    }
    if (persist) {
      const snap = readPersistedSnapshot<T>(key);
      if (snap) {
        // Hydrate into memory cache as stale (fetchedAt = 0) so UI renders
        // instantaneously while a single background revalidation fetches fresh live data.
        memoryCache.set(key, {
          data: snap.data,
          fetchedAt: 0,
          topics: [],
          persist: true,
        });
        return { data: snap.data, fetchedAt: 0 };
      }
    }
    return null;
  },

  /**
   * Subscribe to updates for a specific cache key so all mounted hooks using
   * the same key receive the freshly fetched result simultaneously.
   */
  subscribe<T>(key: string, listener: (data: T) => void): () => void {
    let subs = keyListeners.get(key);
    if (!subs) {
      subs = new Set();
      keyListeners.set(key, subs);
    }
    const wrapped = listener as (data: unknown) => void;
    subs.add(wrapped);
    return () => {
      const current = keyListeners.get(key);
      if (!current) return;
      current.delete(wrapped);
      if (current.size === 0) {
        keyListeners.delete(key);
      }
    };
  },

  /**
   * Deduplicated SWR fetch with stale-write & mid-flight invalidation protection:
   * - If fresh data exists in memory (within staleTimeMs) and !force, returns immediately.
   * - If an identical request is already in flight and NOT invalidated, shares the Promise.
   * - If a Realtime/mutation invalidation occurred while the request was in flight,
   *   automatically runs one clean follow-up fetch so updates are NEVER lost.
   */
  async fetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: FetchOptions
  ): Promise<T> {
    const staleTimeMs = options.staleTimeMs ?? 30_000;
    const persist = Boolean(options.persist);
    const force = Boolean(options.force);

    const existing = memoryCache.get(key);
    if (
      !force &&
      existing &&
      existing.fetchedAt > 0 &&
      Date.now() - existing.fetchedAt < staleTimeMs
    ) {
      if (existing.topics.length === 0) {
        existing.topics = options.topics;
      }
      return existing.data as T;
    }

    const pending = inflightRequests.get(key);
    if (pending) {
      if (force) {
        dirtyInflightKeys.add(key);
      }
      await pending.catch(() => undefined);
      // If a Realtime event or forced refresh arrived while `pending` was in flight,
      // fall through to fetch the latest committed state cleanly.
      const refreshed = memoryCache.get(key);
      if (
        !dirtyInflightKeys.has(key) &&
        refreshed &&
        refreshed.fetchedAt > 0 &&
        (!force || Date.now() - refreshed.fetchedAt < 1_000)
      ) {
        return refreshed.data as T;
      }
    }

    const executeFetch = async (): Promise<T> => {
      const startGen = keyGenerations.get(key) ?? 0;
      dirtyInflightKeys.delete(key);

      const result = await fetcher();
      const now = Date.now();
      const invalidatedMidFlight =
        dirtyInflightKeys.has(key) || (keyGenerations.get(key) ?? 0) !== startGen;

      // Guard single-order detail cache against rolling back to an older version
      const currentMem = memoryCache.get(key);
      if (
        key.startsWith('order_detail:') &&
        result &&
        typeof result === 'object' &&
        'orderNumber' in (result as Record<string, unknown>) &&
        currentMem?.data &&
        typeof currentMem.data === 'object' &&
        'orderNumber' in (currentMem.data as Record<string, unknown>)
      ) {
        if (
          !isIncomingOrderFresher(
            currentMem.data as DemoOrder,
            result as unknown as DemoOrder
          )
        ) {
          return currentMem.data as T;
        }
      }

      memoryCache.set(key, {
        data: result,
        // If invalidated while this request was in-flight, keep fetchedAt = 0 so the follow-up fetch runs!
        fetchedAt: invalidatedMidFlight ? 0 : now,
        topics: options.topics,
        persist,
      });
      if (persist && !invalidatedMidFlight) {
        writePersistedSnapshot(key, result, now);
      }
      notifyKeyListeners(key, result);
      return result;
    };

    const requestPromise = (async () => {
      try {
        const firstResult = await executeFetch();
        if (dirtyInflightKeys.has(key)) {
          return await executeFetch();
        }
        return firstResult;
      } finally {
        inflightRequests.delete(key);
      }
    })();

    inflightRequests.set(key, requestPromise);
    return requestPromise;
  },

  /**
   * Warmly seeds an entry into memory cache (e.g., seeding individual order detail cache
   * from My Orders list) without overwriting a fresher existing entry.
   */
  seed<T>(
    key: string,
    data: T,
    options: { topics: StoreEventTopic[]; fetchedAt?: number; persist?: boolean }
  ): void {
    const existing = memoryCache.get(key);
    const ts = options.fetchedAt ?? Date.now();
    if (existing && existing.fetchedAt >= ts) {
      return;
    }
    memoryCache.set(key, {
      data,
      fetchedAt: ts,
      topics: options.topics,
      persist: Boolean(options.persist),
    });
  },

  /**
   * Monotonic order cache seed: updates `order_detail:<ORDER_NUMBER>` ONLY if incoming
   * is newer (or equal-and-richer) and notifies any mounted Order Details subscribers immediately.
   */
  seedOrder(order: DemoOrder, topics: StoreEventTopic[] = ['orders']): void {
    if (!order?.orderNumber) return;
    const key = `order_detail:${order.orderNumber.trim().toUpperCase()}`;
    const existing = memoryCache.get(key)?.data as DemoOrder | null | undefined;
    if (existing && !isIncomingOrderFresher(existing, order)) {
      return;
    }
    memoryCache.set(key, {
      data: order,
      fetchedAt: Date.now(),
      topics,
      persist: false,
    });
    notifyKeyListeners(key, order);
  },

  /**
   * Monotonic order cache update: updates both `order_detail:<ORDER_NUMBER>` and any
   * cached order lists (`customer_orders:*`, `orders:all`) without allowing stale overwrites.
   */
  setOrder(order: DemoOrder, topics: StoreEventTopic[] = ['orders']): void {
    if (!order?.orderNumber) return;
    const key = `order_detail:${order.orderNumber.trim().toUpperCase()}`;
    const existing = memoryCache.get(key)?.data as DemoOrder | null | undefined;
    if (existing && !isIncomingOrderFresher(existing, order)) {
      return;
    }
    memoryCache.set(key, {
      data: order,
      fetchedAt: Date.now(),
      topics,
      persist: false,
    });
    notifyKeyListeners(key, order);
    patchOrderIntoCachedLists(order);
  },

  /**
   * Updates an existing cached entry immediately (e.g., after cancel/status update)
   * and notifies subscribed hooks without requiring an extra round-trip.
   */
  set<T>(
    key: string,
    data: T,
    options?: { topics?: StoreEventTopic[]; persist?: boolean }
  ): void {
    const existing = memoryCache.get(key);
    const now = Date.now();
    const topics = options?.topics ?? existing?.topics ?? [];
    const persist = options?.persist ?? existing?.persist ?? false;
    memoryCache.set(key, {
      data,
      fetchedAt: now,
      topics,
      persist,
    });
    if (persist) {
      writePersistedSnapshot(key, data, now);
    }
    notifyKeyListeners(key, data);
  },

  markTopicStale(topic: StoreEventTopic): void {
    memoryCache.forEach((entry, key) => {
      if (topic === 'all' || entry.topics.includes(topic)) {
        markKeyStaleInternal(key, entry);
      }
    });
  },

  clearPrivateTopics(): void {
    const privateTopics: StoreEventTopic[] = [
      'orders',
      'customers',
      'community',
      'activity',
      'auth',
    ];
    for (const [key, entry] of memoryCache.entries()) {
      if (entry.topics.some((t) => privateTopics.includes(t))) {
        memoryCache.delete(key);
        dirtyInflightKeys.delete(key);
        if (entry.persist) {
          removePersistedSnapshot(key);
        }
      }
    }
    if (typeof window !== 'undefined') {
      try {
        const privateKeyFragments = [
          'order',
          'customer',
          'notif',
          'activity',
          'admin',
          'address',
          'subscriber',
        ];
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const storageKey = window.localStorage.key(i);
          if (!storageKey || !storageKey.startsWith(PERSIST_PREFIX)) continue;
          const lowerSuffix = storageKey.slice(PERSIST_PREFIX.length).toLowerCase();
          if (privateKeyFragments.some((frag) => lowerSuffix.includes(frag))) {
            keysToRemove.push(storageKey);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
  },

  invalidateKey(key: string): void {
    markKeyStaleInternal(key);
  },
};
