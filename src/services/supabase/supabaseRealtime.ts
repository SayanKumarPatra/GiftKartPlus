import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';
import { storeEvents, type StoreEventTopic } from '../../storage/storeEvents';
import { storeQueryCache } from '../cache/storeQueryCache';

export type RealtimeScope =
  | 'none'
  | 'storefront-public'
  | 'storefront-orders'
  | 'admin'
  | 'delivery';

export type OrderSyncSignalKind =
  | 'status'
  | 'payment'
  | 'delivery'
  | 'address'
  | 'created'
  | 'cancelled'
  | 'deleted';

export type OrderSyncSignalSource = 'admin' | 'delivery' | 'customer';

/**
 * Strictly zero-PII invalidation signal broadcast across devices.
 * Never includes customer names, emails, phones, addresses, or payment secrets.
 * Receiving devices always refetch authoritative data via their own RLS / PIN RPC.
 */
export interface OrderSyncSignal {
  orderId?: string;
  orderNumber?: string;
  updatedAt: string;
  versionMs: number;
  source: OrderSyncSignalSource;
  kind: OrderSyncSignalKind;
  originClientId?: string;
}

export interface SettingsSyncSignal {
  section: 'popup' | 'banner' | 'settings';
  device?: 'mobile' | 'desktop';
  updatedAt: string;
  versionMs: number;
  originClientId?: string;
}

type OrderSyncListener = (signal: OrderSyncSignal) => void;

const ORDER_BROADCAST_CHANNEL = 'giftkart-order-sync-v1';
const ORDER_BROADCAST_EVENT = 'order_sync';
const SETTINGS_BROADCAST_EVENT = 'settings_sync';
const TAB_BROADCAST_NAME = 'giftkart:order-sync:v1';

const SCOPE_TABLES: Record<
  Exclude<RealtimeScope, 'none' | 'delivery'>,
  Record<string, StoreEventTopic>
> = {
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

const CLIENT_INSTANCE_ID = `gk-${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;

let activeScope: RealtimeScope = 'none';
let activeDbChannel: RealtimeChannel | null = null;
let activeBroadcastChannel: RealtimeChannel | null = null;
let dbChannelStatus: string = 'IDLE';
let broadcastChannelStatus: string = 'IDLE';
let hasConnectedOnceForScope = false;
let activeAuthUserId: string | null = null;
let scopeGeneration = 0;

let reconnectTimer: number | null = null;
let reconnectAttempt = 0;
let fallbackSyncTimer: number | null = null;
let hiddenSinceMs: number | null = null;
let lastCatchUpAtMs = 0;

let lifecycleInitialized = false;
let authListenerInitialized = false;
let tabBroadcastChannel: BroadcastChannel | null = null;

const debounceTimers = new Map<StoreEventTopic, number>();
const orderSyncListeners = new Set<OrderSyncListener>();
const lastSeenOrderVersions = new Map<string, number>();
let lastSeenSettingsVersionMs = 0;

function isOrderAwareScope(scope: RealtimeScope): boolean {
  return scope === 'storefront-orders' || scope === 'admin' || scope === 'delivery';
}

function shouldMountBroadcastChannel(scope: RealtimeScope): boolean {
  // Mount the shared zero-PII broadcast channel for all active scopes:
  // - Admin publishes order & popup/settings signals
  // - Public storefront (guest & signed-in) receives instant popup/settings updates
  // - Order & delivery scopes receive instant order updates
  return scope !== 'none';
}

function getCatchUpTopics(scope: RealtimeScope): StoreEventTopic[] {
  switch (scope) {
    case 'admin':
      return ['orders', 'customers', 'community'];
    case 'storefront-orders':
      return ['orders', 'community'];
    case 'storefront-public':
      return activeAuthUserId ? ['orders', 'settings', 'catalog'] : ['settings'];
    case 'delivery':
      return ['orders'];
    default:
      return [];
  }
}

function emitTopicInvalidation(topic: StoreEventTopic, immediate = false): void {
  storeQueryCache.markTopicStale(topic);

  if (typeof window === 'undefined' || immediate) {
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
  }, 120);
  debounceTimers.set(topic, timer);
}

function clearScheduledReconnect(): void {
  if (reconnectTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function stopFallbackSync(): void {
  if (fallbackSyncTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(fallbackSyncTimer);
    fallbackSyncTimer = null;
  }
}

function isRealtimeHealthyForScope(scope: RealtimeScope): boolean {
  if (scope === 'none') return true;
  if (scope === 'delivery') {
    return broadcastChannelStatus === 'SUBSCRIBED';
  }
  const dbOk = dbChannelStatus === 'SUBSCRIBED';
  const broadcastOk = !shouldMountBroadcastChannel(scope) || broadcastChannelStatus === 'SUBSCRIBED';
  return dbOk && broadcastOk;
}

function notifyOrderSyncListeners(signal: OrderSyncSignal): void {
  orderSyncListeners.forEach((listener) => {
    try {
      listener(signal);
    } catch {
      // Isolate individual listener failures
    }
  });
}

function triggerCatchUpSync(reason: 'reconnect' | 'visibility' | 'online' | 'fallback'): void {
  if (activeScope === 'none') return;
  const now = Date.now();
  // Prevent burst refetches when focus + visibilitychange + online fire together
  if (reason !== 'reconnect' && now - lastCatchUpAtMs < 1_000) {
    return;
  }
  lastCatchUpAtMs = now;

  const topics = getCatchUpTopics(activeScope);
  for (const topic of topics) {
    emitTopicInvalidation(topic, true);
  }

  if (activeScope === 'delivery') {
    notifyOrderSyncListeners({
      updatedAt: new Date(now).toISOString(),
      versionMs: now,
      source: 'admin',
      kind: 'status',
    });
  }
}

function ensureFallbackSyncState(): void {
  if (typeof window === 'undefined') return;
  const needsFallback =
    activeScope !== 'none' &&
    (isOrderAwareScope(activeScope) || activeScope === 'storefront-public') &&
    !isRealtimeHealthyForScope(activeScope) &&
    document.visibilityState === 'visible' &&
    navigator.onLine !== false;

  if (!needsFallback) {
    stopFallbackSync();
    return;
  }

  if (fallbackSyncTimer !== null) return;
  // Safe low-frequency recovery ONLY while WebSocket is degraded/disconnected;
  // automatically stops as soon as Realtime reaches SUBSCRIBED.
  fallbackSyncTimer = window.setInterval(() => {
    if (
      activeScope === 'none' ||
      isRealtimeHealthyForScope(activeScope) ||
      document.visibilityState !== 'visible' ||
      navigator.onLine === false
    ) {
      if (isRealtimeHealthyForScope(activeScope) || activeScope === 'none') {
        stopFallbackSync();
      }
      return;
    }
    triggerCatchUpSync('fallback');
  }, 12_000);
}

function scheduleReconnect(): void {
  if (typeof window === 'undefined' || activeScope === 'none') return;
  if (navigator.onLine === false) return;
  if (reconnectTimer !== null) return;

  const baseDelay = Math.min(20_000, 1_500 * Math.pow(2, Math.min(reconnectAttempt, 4)));
  const jitter = Math.round(Math.random() * 500);
  reconnectAttempt += 1;

  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (activeScope === 'none' || navigator.onLine === false) return;
    void mountChannelsForScope(activeScope, true);
  }, baseDelay + jitter);
}

function teardownChannels(): void {
  clearScheduledReconnect();
  stopFallbackSync();

  if (activeDbChannel) {
    const ch = activeDbChannel;
    activeDbChannel = null;
    dbChannelStatus = 'IDLE';
    try {
      const client = getSupabaseClient();
      void client.removeChannel(ch);
    } catch {
      // Ignore teardown errors
    }
  } else {
    dbChannelStatus = 'IDLE';
  }

  if (activeBroadcastChannel) {
    const ch = activeBroadcastChannel;
    activeBroadcastChannel = null;
    broadcastChannelStatus = 'IDLE';
    try {
      const client = getSupabaseClient();
      void client.removeChannel(ch);
    } catch {
      // Ignore teardown errors
    }
  } else {
    broadcastChannelStatus = 'IDLE';
  }
}

function normalizeVersionMs(signal: Partial<OrderSyncSignal>): number {
  if (typeof signal.versionMs === 'number' && Number.isFinite(signal.versionMs) && signal.versionMs > 0) {
    return signal.versionMs;
  }
  const parsed = signal.updatedAt ? Date.parse(signal.updatedAt) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now();
}

function handleIncomingOrderSyncSignal(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const candidate = raw as Partial<OrderSyncSignal>;
  if (candidate.originClientId && candidate.originClientId === CLIENT_INSTANCE_ID) {
    return;
  }

  const versionMs = normalizeVersionMs(candidate);
  const orderNumber =
    typeof candidate.orderNumber === 'string' && candidate.orderNumber.trim()
      ? candidate.orderNumber.trim().toUpperCase()
      : undefined;
  const orderId =
    typeof candidate.orderId === 'string' && candidate.orderId.trim()
      ? candidate.orderId.trim()
      : undefined;

  const dedupeKey = orderNumber ? `num:${orderNumber}` : orderId ? `id:${orderId}` : null;
  if (dedupeKey) {
    const prevVersion = lastSeenOrderVersions.get(dedupeKey) ?? 0;
    if (versionMs < prevVersion) {
      // Stale out-of-order signal: ignore to prevent older data from displacing newer updates
      return;
    }
    lastSeenOrderVersions.set(dedupeKey, versionMs);
    if (lastSeenOrderVersions.size > 400) {
      const oldestKey = lastSeenOrderVersions.keys().next().value;
      if (oldestKey) lastSeenOrderVersions.delete(oldestKey);
    }
  }

  const normalizedSignal: OrderSyncSignal = {
    orderId,
    orderNumber,
    updatedAt:
      typeof candidate.updatedAt === 'string' && candidate.updatedAt
        ? candidate.updatedAt
        : new Date(versionMs).toISOString(),
    versionMs,
    source: candidate.source ?? 'admin',
    kind: candidate.kind ?? 'status',
    originClientId: candidate.originClientId,
  };

  if (orderNumber) {
    storeQueryCache.invalidateKey(`order_detail:${orderNumber}`);
  }
  emitTopicInvalidation('orders', false);
  notifyOrderSyncListeners(normalizedSignal);
}

function handleIncomingSettingsSyncSignal(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const candidate = raw as Partial<SettingsSyncSignal>;
  if (candidate.originClientId && candidate.originClientId === CLIENT_INSTANCE_ID) {
    return;
  }

  const parsedMs = candidate.updatedAt ? Date.parse(candidate.updatedAt) : NaN;
  const versionMs =
    typeof candidate.versionMs === 'number' && Number.isFinite(candidate.versionMs) && candidate.versionMs > 0
      ? candidate.versionMs
      : Number.isFinite(parsedMs) && parsedMs > 0
      ? parsedMs
      : Date.now();

  if (versionMs < lastSeenSettingsVersionMs) {
    return;
  }
  lastSeenSettingsVersionMs = versionMs;

  // Immediately clear both memory & persisted localStorage settings cache and trigger live refetch
  storeQueryCache.invalidateKey('store_settings');
  emitTopicInvalidation('settings', true);
}

function initTabBroadcastChannel(): void {
  if (typeof window === 'undefined' || tabBroadcastChannel) return;
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    tabBroadcastChannel = new BroadcastChannel(TAB_BROADCAST_NAME);
    tabBroadcastChannel.onmessage = (event) => {
      const data = event.data as Record<string, unknown> | null;
      if (data && data.__syncType === 'settings') {
        handleIncomingSettingsSyncSignal(data.payload);
        return;
      }
      handleIncomingOrderSyncSignal(data);
    };
  } catch {
    tabBroadcastChannel = null;
  }
}

function initBrowserLifecycleListeners(): void {
  if (typeof window === 'undefined' || lifecycleInitialized) return;
  lifecycleInitialized = true;
  initTabBroadcastChannel();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenSinceMs = Date.now();
      stopFallbackSync();
      return;
    }

    const awayMs = hiddenSinceMs ? Date.now() - hiddenSinceMs : 0;
    hiddenSinceMs = null;

    if (activeScope === 'none') return;

    if (!isRealtimeHealthyForScope(activeScope)) {
      reconnectAttempt = 0;
      void mountChannelsForScope(activeScope, true);
    }
    if (
      awayMs >= 1_200 ||
      activeScope === 'storefront-public' ||
      !isRealtimeHealthyForScope(activeScope)
    ) {
      triggerCatchUpSync('visibility');
    }
    ensureFallbackSyncState();
  });

  window.addEventListener('focus', () => {
    if (activeScope === 'storefront-public' && document.visibilityState === 'visible') {
      triggerCatchUpSync('visibility');
    }
  });

  window.addEventListener('online', () => {
    if (activeScope === 'none') return;
    reconnectAttempt = 0;
    void mountChannelsForScope(activeScope, true);
    triggerCatchUpSync('online');
  });

  window.addEventListener('offline', () => {
    stopFallbackSync();
    clearScheduledReconnect();
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || activeScope === 'none') return;
    reconnectAttempt = 0;
    void mountChannelsForScope(activeScope, true);
    triggerCatchUpSync('visibility');
  });
}

function initSupabaseAuthSyncListener(): void {
  if (authListenerInitialized || !isSupabaseConfigured() || typeof window === 'undefined') {
    return;
  }
  authListenerInitialized = true;

  try {
    const client = getSupabaseClient();
    client.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user?.id ?? null;
      const accessToken = session?.access_token ?? null;
      const userChanged = nextUserId !== activeAuthUserId;
      activeAuthUserId = nextUserId;

      if (accessToken) {
        void client.realtime.setAuth(accessToken);
      }

      if (activeScope === 'none' || activeScope === 'delivery') {
        return;
      }

      // Whenever a user signs in/out or switches accounts, re-subscribe postgres_changes
      // with the fresh JWT so RLS evaluates the authenticated user immediately!
      if (userChanged || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        reconnectAttempt = 0;
        void mountChannelsForScope(activeScope, true);
      }
    });
  } catch {
    // Ignore if Supabase client cannot initialize
  }
}

async function syncRealtimeAuthBeforeSubscribe(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    const session = data.session;
    activeAuthUserId = session?.user?.id ?? null;
    if (session?.access_token) {
      await client.realtime.setAuth(session.access_token);
    }
  } catch {
    // Continue gracefully for public/delivery scopes
  }
}

async function mountChannelsForScope(
  targetScope: RealtimeScope,
  isReconnect: boolean
): Promise<void> {
  const myGen = ++scopeGeneration;
  teardownChannels();

  if (targetScope === 'none' || !isSupabaseConfigured() || typeof window === 'undefined') {
    return;
  }

  // Bind current Supabase Auth JWT to Realtime WebSocket before subscribing (critical for RLS)
  if (targetScope !== 'delivery') {
    await syncRealtimeAuthBeforeSubscribe();
  }

  // Abort if scope changed while awaiting session/JWT
  if (myGen !== scopeGeneration || targetScope !== activeScope) {
    return;
  }

  const client = getSupabaseClient();

  // 1. Authoritative Postgres Changes Channel (Storefront & Admin)
  if (targetScope !== 'delivery') {
    const tables = SCOPE_TABLES[targetScope];
    const dbChannel = client.channel(`giftkart-live-${targetScope}-${myGen}`);

    for (const [table, topic] of Object.entries(tables)) {
      dbChannel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          if (table === 'orders' || table === 'order_payments' || table === 'order_notifications') {
            const nextRow = (payload.new ?? null) as Record<string, unknown> | null;
            const oldRow = (payload.old ?? null) as Record<string, unknown> | null;
            const rawOrderNum =
              (nextRow?.order_number as string | undefined) ||
              (oldRow?.order_number as string | undefined);
            if (rawOrderNum && typeof rawOrderNum === 'string') {
              storeQueryCache.invalidateKey(`order_detail:${rawOrderNum.trim().toUpperCase()}`);
            }
          }
          if (table === 'store_settings') {
            storeQueryCache.invalidateKey('store_settings');
            emitTopicInvalidation('settings', true);
            return;
          }
          emitTopicInvalidation(topic, false);
        }
      );
    }

    activeDbChannel = dbChannel;
    dbChannelStatus = 'JOINING';

    dbChannel.subscribe((status) => {
      if (activeDbChannel !== dbChannel) return;
      dbChannelStatus = status;

      if (status === 'SUBSCRIBED') {
        reconnectAttempt = 0;
        clearScheduledReconnect();
        ensureFallbackSyncState();
        if (isReconnect || hasConnectedOnceForScope) {
          triggerCatchUpSync('reconnect');
        }
        hasConnectedOnceForScope = true;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        ensureFallbackSyncState();
        scheduleReconnect();
      }
    });
  }

  // 2. Shared Zero-PII Cross-Device Broadcast Channel (Orders + Popup/Store Settings)
  if (shouldMountBroadcastChannel(targetScope)) {
    const broadcastChannel = client.channel(ORDER_BROADCAST_CHANNEL, {
      config: {
        broadcast: { self: false, ack: false },
      },
    });

    broadcastChannel.on('broadcast', { event: ORDER_BROADCAST_EVENT }, (msg) => {
      // Guest storefront visitors do not need order invalidations
      if (targetScope === 'storefront-public' && !activeAuthUserId) return;
      handleIncomingOrderSyncSignal(msg?.payload);
    });

    broadcastChannel.on('broadcast', { event: SETTINGS_BROADCAST_EVENT }, (msg) => {
      if (targetScope === 'delivery') return;
      handleIncomingSettingsSyncSignal(msg?.payload);
    });

    activeBroadcastChannel = broadcastChannel;
    broadcastChannelStatus = 'JOINING';

    broadcastChannel.subscribe((status) => {
      if (activeBroadcastChannel !== broadcastChannel) return;
      broadcastChannelStatus = status;

      if (status === 'SUBSCRIBED') {
        reconnectAttempt = 0;
        clearScheduledReconnect();
        ensureFallbackSyncState();
        if (targetScope === 'delivery' && (isReconnect || hasConnectedOnceForScope)) {
          triggerCatchUpSync('reconnect');
        }
        if (targetScope === 'delivery') {
          hasConnectedOnceForScope = true;
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        ensureFallbackSyncState();
        scheduleReconnect();
      }
    });
  }

  ensureFallbackSyncState();
}

/**
 * Dynamically scopes Supabase Realtime subscriptions to ONLY what the active panel/page needs:
 * - 'none': Static policy pages, Admin Login, Locked Delivery Login (0 channels)
 * - 'storefront-public': Storefront catalog/settings (+ order broadcast if signed in)
 * - 'storefront-orders': My Orders, Order Details, Order Confirmation, Checkout, Account, Addresses
 * - 'admin': Authenticated Admin Panel
 * - 'delivery': Unlocked Delivery Portal (zero-PII order broadcast ONLY, 100% PIN-isolated)
 */
export function setSupabaseRealtimeScope(
  nextScope: RealtimeScope,
  options?: { forceResubscribe?: boolean }
): void {
  if (typeof window === 'undefined') {
    return;
  }

  initBrowserLifecycleListeners();

  if (!isSupabaseConfigured()) {
    activeScope = nextScope;
    return;
  }

  initSupabaseAuthSyncListener();

  if (nextScope === activeScope && !options?.forceResubscribe) {
    return;
  }

  const prevScope = activeScope;
  activeScope = nextScope;
  hasConnectedOnceForScope = false;
  reconnectAttempt = 0;

  // Entering an order-aware scope from a non-order scope silently marks order cache stale
  // (keeps cached UI visible immediately while fetching 1 fresh live snapshot).
  const prevWatchedOrders = isOrderAwareScope(prevScope);
  if (!prevWatchedOrders && isOrderAwareScope(nextScope)) {
    storeQueryCache.markTopicStale('orders');
    if (nextScope === 'admin') {
      storeQueryCache.markTopicStale('community');
      storeQueryCache.markTopicStale('customers');
    }
  }

  void mountChannelsForScope(nextScope, false);
}

/**
 * Subscribes a lightweight callback (used by Delivery Portal) to incoming zero-PII order sync signals.
 */
export function subscribeOrderSyncSignal(listener: OrderSyncListener): () => void {
  initBrowserLifecycleListeners();
  orderSyncListeners.add(listener);
  return () => {
    orderSyncListeners.delete(listener);
  };
}

/**
 * Broadcasts a zero-PII invalidation signal after a confirmed database mutation succeeds.
 * Works across all connected devices (Laptop, Desktop, Mobile, Tablet) via Supabase Realtime Broadcast
 * AND across same-device browser tabs via BroadcastChannel.
 * Never throws or blocks callers if offline or timed out.
 */
export async function publishOrderSyncSignal(input: {
  orderId?: string;
  orderNumber?: string;
  updatedAt?: string;
  source: OrderSyncSignalSource;
  kind: OrderSyncSignalKind;
}): Promise<void> {
  const now = Date.now();
  const updatedAt = input.updatedAt || new Date(now).toISOString();
  const parsedMs = Date.parse(updatedAt);
  const versionMs = Number.isFinite(parsedMs) && parsedMs > 0 ? Math.max(parsedMs, now) : now;
  const orderNumber = input.orderNumber?.trim().toUpperCase() || undefined;
  const orderId = input.orderId?.trim() || undefined;

  const payload: OrderSyncSignal = {
    orderId,
    orderNumber,
    updatedAt,
    versionMs,
    source: input.source,
    kind: input.kind,
    originClientId: CLIENT_INSTANCE_ID,
  };

  if (orderNumber) {
    lastSeenOrderVersions.set(`num:${orderNumber}`, versionMs);
  }
  if (orderId) {
    lastSeenOrderVersions.set(`id:${orderId}`, versionMs);
  }

  // 1. Instant same-device multi-tab sync
  initTabBroadcastChannel();
  try {
    tabBroadcastChannel?.postMessage(payload);
  } catch {
    // Ignore same-device BroadcastChannel failures
  }

  // 2. Universal cross-device Supabase Realtime Broadcast
  if (!isSupabaseConfigured() || typeof window === 'undefined') {
    return;
  }

  try {
    if (activeBroadcastChannel && broadcastChannelStatus === 'SUBSCRIBED') {
      await activeBroadcastChannel.send({
        type: 'broadcast',
        event: ORDER_BROADCAST_EVENT,
        payload,
      });
      return;
    }

    // Fallback ephemeral sender when active scope doesn't currently hold the broadcast channel
    const client = getSupabaseClient();
    const tempChannel = client.channel(ORDER_BROADCAST_CHANNEL, {
      config: { broadcast: { self: false, ack: false } },
    });

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        void client.removeChannel(tempChannel);
        resolve();
      };

      const timeoutId = window.setTimeout(finish, 2_500);

      tempChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void tempChannel
            .send({
              type: 'broadcast',
              event: ORDER_BROADCAST_EVENT,
              payload,
            })
            .finally(finish);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          finish();
        }
      });
    });
  } catch {
    // Non-blocking: postgres_changes & reconnect catch-up remain intact
  }
}

/**
 * Broadcasts a zero-PII store/popup settings invalidation signal across all open
 * Customer & Admin devices (Supabase Realtime Broadcast) and same-device tabs
 * (BroadcastChannel) immediately after Admin saves changes.
 */
export async function publishSettingsSyncSignal(input?: {
  section?: 'popup' | 'banner' | 'settings';
  device?: 'mobile' | 'desktop';
  updatedAt?: string;
}): Promise<void> {
  const now = Date.now();
  const updatedAt = input?.updatedAt || new Date(now).toISOString();
  const parsedMs = Date.parse(updatedAt);
  const versionMs = Number.isFinite(parsedMs) && parsedMs > 0 ? Math.max(parsedMs, now) : now;
  lastSeenSettingsVersionMs = Math.max(lastSeenSettingsVersionMs, versionMs);

  const payload: SettingsSyncSignal = {
    section: input?.section ?? 'settings',
    device: input?.device,
    updatedAt,
    versionMs,
    originClientId: CLIENT_INSTANCE_ID,
  };

  // 1. Instant same-device multi-tab sync (works in both Supabase and local/Express modes)
  initTabBroadcastChannel();
  try {
    tabBroadcastChannel?.postMessage({ __syncType: 'settings', payload });
  } catch {
    // Ignore BroadcastChannel failures
  }

  // 2. Universal cross-device Supabase Realtime Broadcast
  if (!isSupabaseConfigured() || typeof window === 'undefined') {
    return;
  }

  try {
    if (activeBroadcastChannel && broadcastChannelStatus === 'SUBSCRIBED') {
      await activeBroadcastChannel.send({
        type: 'broadcast',
        event: SETTINGS_BROADCAST_EVENT,
        payload,
      });
      return;
    }

    const client = getSupabaseClient();
    const tempChannel = client.channel(ORDER_BROADCAST_CHANNEL, {
      config: { broadcast: { self: false, ack: false } },
    });

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        void client.removeChannel(tempChannel);
        resolve();
      };

      const timeoutId = window.setTimeout(finish, 2_500);

      tempChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void tempChannel
            .send({
              type: 'broadcast',
              event: SETTINGS_BROADCAST_EVENT,
              payload,
            })
            .finally(finish);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          finish();
        }
      });
    });
  } catch {
    // Non-blocking: postgres_changes & visibility/reconnect catch-up remain intact
  }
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
