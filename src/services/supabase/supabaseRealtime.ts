import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';
import { storeEvents, type StoreEventTopic } from '../../storage/storeEvents';
import { storeQueryCache } from '../cache/storeQueryCache';

export type RealtimeScope =
  | 'none'
  | 'storefront-public'
  | 'storefront-orders'
  | 'admin';

const SCOPE_TABLES: Record<Exclude<RealtimeScope, 'none'>, Record<string, StoreEventTopic>> = {
  'storefront-public': {
    categories: 'catalog',
    subcategories: 'catalog',
    products: 'catalog',
    store_settings: 'settings',
    hero_banners: 'settings',
    mobile_animation_banners: 'settings',
    store_notifications: 'settings',
  },
  'storefront-orders': {
    orders: 'orders',
    order_status_history: 'orders',
    order_payments: 'orders',
    order_notifications: 'orders',
    customer_addresses: 'community',
    product_reviews: 'community',
  },
  admin: {
    orders: 'orders',
    order_status_history: 'orders',
    order_payments: 'orders',
    order_notifications: 'orders',
    customers: 'customers',
    customer_addresses: 'community',
    product_reviews: 'community',
    products: 'catalog',
    categories: 'catalog',
    store_settings: 'settings',
    coupons: 'coupons',
    store_notifications: 'settings',
    admin_activity_logs: 'activity',
  },
};

let activeScope: RealtimeScope = 'none';
let activeChannel: RealtimeChannel | null = null;
const debounceTimers = new Map<StoreEventTopic, number>();

function emitDebounced(topic: StoreEventTopic): void {
  if (typeof window === 'undefined') {
    storeEvents.emit(topic);
    return;
  }
  const existing = debounceTimers.get(topic);
  if (existing !== undefined) {
    window.clearTimeout(existing);
  }
  const timer = window.setTimeout(() => {
    debounceTimers.delete(topic);
    storeEvents.emit(topic);
  }, 220);
  debounceTimers.set(topic, timer);
}

function teardownChannel(): void {
  if (!activeChannel) return;
  try {
    const client = getSupabaseClient();
    void client.removeChannel(activeChannel);
  } catch {
    // Ignore teardown errors
  }
  activeChannel = null;
}

/**
 * Dynamically scopes Supabase Realtime postgres_changes subscriptions to ONLY the
 * tables needed by the active panel/page:
 * - 'none': Delivery Portal, Admin Login, static policy pages (0 subscriptions)
 * - 'storefront-public': Public storefront catalog/settings (7 tables)
 * - 'storefront-orders': Customer Orders / Order Details / Checkout / Account (6 tables)
 * - 'admin': Authenticated Admin Panel (13 tables)
 */
export function setSupabaseRealtimeScope(nextScope: RealtimeScope): void {
  if (!isSupabaseConfigured() || typeof window === 'undefined') {
    return;
  }
  if (nextScope === activeScope) {
    return;
  }

  const prevScope = activeScope;
  teardownChannel();
  activeScope = nextScope;

  // If entering an order/admin scope from a scope that wasn't listening to orders,
  // silently mark order entries stale (keeps cached data visible in 0ms while forcing 1 fresh background sync).
  const prevWatchedOrders = prevScope === 'storefront-orders' || prevScope === 'admin';
  if (!prevWatchedOrders && (nextScope === 'storefront-orders' || nextScope === 'admin')) {
    storeQueryCache.markTopicStale('orders');
    if (nextScope === 'admin') {
      storeQueryCache.markTopicStale('community');
      storeQueryCache.markTopicStale('customers');
    }
  }

  if (nextScope === 'none') {
    return;
  }

  const tables = SCOPE_TABLES[nextScope];
  const client = getSupabaseClient();
  const channel = client.channel(`giftkart-live-${nextScope}`);

  for (const [table, topic] of Object.entries(tables)) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        emitDebounced(topic);
      }
    );
  }

  activeChannel = channel;
  channel.subscribe();
}

export function getActiveRealtimeScope(): RealtimeScope {
  return activeScope;
}

/**
 * Backwards-compatible helper: activates minimal public storefront scope if called directly.
 */
export function startSupabaseRealtimeSync(): void {
  if (activeScope === 'none') {
    setSupabaseRealtimeScope('storefront-public');
  }
}
