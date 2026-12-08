import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { apiRequest } from '../storage/serverSync';
import { storeEvents } from '../storage/storeEvents';
import { publishOrderSyncSignal } from './supabase/supabaseRealtime';

export interface DeliveryPortalStatus {
  enabled: boolean;
  pinConfigured: boolean;
  upiConfigured: boolean;
  migrationMissing?: boolean;
}

export interface DeliveryPortalAdminConfig {
  isEnabled: boolean;
  pinConfigured: boolean;
  hasEnvPinOverride?: boolean;
  upiId: string;
  upiPayeeName: string;
  updatedAt?: string;
}

export interface DeliveryUpiConfig {
  upiConfigured: boolean;
  upiId: string;
  upiPayeeName: string;
}

export interface DeliveryOrderItemSummary {
  id: string;
  productName: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  imageUrl?: string | null;
}

export interface DeliveryOrderSummary {
  id: string;
  orderNumber: string;
  fulfillmentStatus: string;
  paymentMethod: string;
  paymentStatus: 'Paid' | 'Unpaid';
  grandTotalInr: number;
  paidAmountInr: number;
  dueAmountInr: number;
  createdAt: string;
  customer: {
    fullName: string;
    phone: string;
    addressLine1: string;
    area: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  };
  items: DeliveryOrderItemSummary[];
}

export interface DeliveryAuthSession {
  mode: 'supabase' | 'express';
  /** Held strictly in memory — never persisted to localStorage */
  pin?: string;
  token?: string;
  upiConfig: DeliveryUpiConfig;
}

export interface DeliveryCompleteInput {
  orderNumber: string;
  paymentMode: 'CASH' | 'UPI' | 'PREPAID';
  paymentCollected: boolean;
  upiUtr?: string;
  deliveryConfirmed: boolean;
  note?: string;
}

export interface DeliveryCompleteResult {
  orderNumber: string;
  fulfillmentStatus: string;
  paymentStatus: 'Paid' | 'Unpaid';
  paymentMethod: string;
  paymentReference?: string;
  collectedAmountInr: number;
  deliveredAt: string;
}

export class DeliveryPortalError extends Error {
  readonly code: string;
  constructor(message: string, code = 'ERROR') {
    super(message);
    this.name = 'DeliveryPortalError';
    this.code = code;
  }
}

function isRpcMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

const MIGRATION_HINT =
  'Delivery Portal database functions are not initialized yet. Please run supabase/migrations/006_delivery_portal_rpc.sql once in your Supabase SQL Editor.';

/**
 * Builds a valid NPCI UPI payment URI for dynamic QR code generation.
 * Strictly locks amount (am) to exact due INR and currency to INR.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  orderNumber: string;
}): string {
  const pa = params.upiId.trim();
  const pn = (params.payeeName || 'GiftKart').trim().slice(0, 60);
  const am = Math.max(0, Number(params.amountInr) || 0).toFixed(2);
  const tn = `GiftKart Order ${params.orderNumber.trim()}`.slice(0, 50);
  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });
  return `upi://pay?${query.toString()}`;
}

// ============================================================================
// ADMIN CONFIGURATION METHODS (Requires Admin Authentication)
// ============================================================================
export async function getAdminDeliveryPortalConfig(): Promise<DeliveryPortalAdminConfig> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_get_delivery_portal_config');
    if (error) {
      if (isRpcMissingError(error)) {
        throw new DeliveryPortalError(MIGRATION_HINT, 'MIGRATION_MISSING');
      }
      throw new DeliveryPortalError(
        error.message || 'Unable to load Delivery Portal settings.',
        'ADMIN_CONFIG_ERROR'
      );
    }
    const obj = (data ?? {}) as Record<string, unknown>;
    return {
      isEnabled: obj.isEnabled !== false,
      pinConfigured: Boolean(obj.pinConfigured),
      upiId: String(obj.upiId || ''),
      upiPayeeName: String(obj.upiPayeeName || 'GiftKart'),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    };
  }

  return apiRequest<DeliveryPortalAdminConfig>('/api/admin/delivery-config', {
    method: 'GET',
    requireAdmin: true,
  });
}

export async function saveAdminDeliveryPortalConfig(input: {
  isEnabled: boolean;
  newPin?: string;
  upiId: string;
  upiPayeeName: string;
}): Promise<DeliveryPortalAdminConfig> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('admin_save_delivery_portal_config', {
      p_is_enabled: input.isEnabled,
      p_new_pin: input.newPin?.trim() ? input.newPin.trim() : null,
      p_upi_id: input.upiId.trim(),
      p_upi_payee_name: input.upiPayeeName.trim() || 'GiftKart',
    });
    if (error) {
      if (isRpcMissingError(error)) {
        throw new DeliveryPortalError(MIGRATION_HINT, 'MIGRATION_MISSING');
      }
      throw new DeliveryPortalError(
        error.message || 'Unable to save Delivery Portal settings.',
        'ADMIN_CONFIG_ERROR'
      );
    }
    const obj = (data ?? {}) as Record<string, unknown>;
    return {
      isEnabled: obj.isEnabled !== false,
      pinConfigured: Boolean(obj.pinConfigured),
      upiId: String(obj.upiId || ''),
      upiPayeeName: String(obj.upiPayeeName || 'GiftKart'),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    };
  }

  return apiRequest<DeliveryPortalAdminConfig>('/api/admin/delivery-config', {
    method: 'PUT',
    requireAdmin: true,
    body: {
      isEnabled: input.isEnabled,
      newPin: input.newPin?.trim() || '',
      upiId: input.upiId.trim(),
      upiPayeeName: input.upiPayeeName.trim() || 'GiftKart',
    },
  });
}

// ============================================================================
// DELIVERY PORTAL RUNTIME METHODS (Strictly Isolated From Admin Auth)
// ============================================================================
export async function fetchDeliveryPortalStatus(): Promise<DeliveryPortalStatus> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('delivery_portal_status');
    if (error) {
      if (isRpcMissingError(error)) {
        return {
          enabled: false,
          pinConfigured: false,
          upiConfigured: false,
          migrationMissing: true,
        };
      }
      throw new DeliveryPortalError(
        error.message || 'Unable to check Delivery Portal status.'
      );
    }
    const obj = (data ?? {}) as Record<string, unknown>;
    return {
      enabled: obj.enabled !== false,
      pinConfigured: Boolean(obj.pinConfigured),
      upiConfigured: Boolean(obj.upiConfigured),
    };
  }

  const response = await fetch('/api/delivery/status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new DeliveryPortalError(
      String(payload.error || 'Unable to check Delivery Portal status.')
    );
  }
  return {
    enabled: payload.enabled !== false,
    pinConfigured: Boolean(payload.pinConfigured),
    upiConfigured: Boolean(payload.upiConfigured),
  };
}

export async function unlockDeliveryPortal(pin: string): Promise<DeliveryAuthSession> {
  const cleanPin = pin.trim();
  if (!cleanPin) {
    throw new DeliveryPortalError('অনুগ্রহ করে ডেলিভারি পোর্টাল পিন লিখুন।', 'INVALID_PIN');
  }

  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('delivery_verify_pin', {
      p_pin: cleanPin,
    });
    if (error) {
      if (isRpcMissingError(error)) {
        throw new DeliveryPortalError(MIGRATION_HINT, 'MIGRATION_MISSING');
      }
      throw new DeliveryPortalError(
        error.message || 'PIN verification failed.',
        'VERIFY_ERROR'
      );
    }
    const res = (data ?? {}) as Record<string, unknown>;
    if (!res.ok) {
      throw new DeliveryPortalError(
        String(res.error || 'Incorrect Delivery Portal PIN.'),
        String(res.code || 'INVALID_PIN')
      );
    }
    return {
      mode: 'supabase',
      pin: cleanPin,
      upiConfig: {
        upiConfigured: Boolean(res.upiConfigured),
        upiId: String(res.upiId || ''),
        upiPayeeName: String(res.upiPayeeName || 'GiftKart'),
      },
    };
  }

  const response = await fetch('/api/delivery/auth', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pin: cleanPin }),
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || !payload.ok || typeof payload.token !== 'string') {
    throw new DeliveryPortalError(
      String(payload.error || 'Incorrect Delivery Portal PIN.'),
      String(payload.code || 'INVALID_PIN')
    );
  }

  return {
    mode: 'express',
    token: payload.token,
    upiConfig: {
      upiConfigured: Boolean(payload.upiConfigured),
      upiId: String(payload.upiId || ''),
      upiPayeeName: String(payload.upiPayeeName || 'GiftKart'),
    },
  };
}

export async function lookupDeliveryOrder(
  session: DeliveryAuthSession,
  orderNumber: string
): Promise<{ order: DeliveryOrderSummary; upiConfig: DeliveryUpiConfig }> {
  const cleanOrder = orderNumber.trim().replace(/^#/, '').toUpperCase();
  if (!cleanOrder) {
    throw new DeliveryPortalError('অনুগ্রহ করে সঠিক অর্ডার আইডি লিখুন।', 'INVALID_ORDER_ID');
  }

  if (session.mode === 'supabase') {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('delivery_lookup_order', {
      p_pin: session.pin ?? '',
      p_order_number: cleanOrder,
    });
    if (error) {
      throw new DeliveryPortalError(
        error.message || 'Unable to search order.',
        'LOOKUP_ERROR'
      );
    }
    const res = (data ?? {}) as Record<string, unknown>;
    if (!res.ok || !res.order) {
      throw new DeliveryPortalError(
        String(res.error || 'Order could not be found.'),
        String(res.code || 'ORDER_NOT_FOUND')
      );
    }
    const upiObj = (res.upiConfig ?? {}) as Record<string, unknown>;
    return {
      order: res.order as DeliveryOrderSummary,
      upiConfig: {
        upiConfigured: Boolean(upiObj.upiConfigured),
        upiId: String(upiObj.upiId || ''),
        upiPayeeName: String(upiObj.upiPayeeName || 'GiftKart'),
      },
    };
  }

  const response = await fetch('/api/delivery/orders/lookup', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token ?? ''}`,
    },
    body: JSON.stringify({ orderNumber: cleanOrder }),
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || !payload.ok || !payload.order) {
    throw new DeliveryPortalError(
      String(payload.error || 'Order could not be found.'),
      String(payload.code || (response.status === 401 ? 'UNAUTHORIZED' : 'ORDER_NOT_FOUND'))
    );
  }
  const upiObj = (payload.upiConfig ?? {}) as Record<string, unknown>;
  return {
    order: payload.order as DeliveryOrderSummary,
    upiConfig: {
      upiConfigured: Boolean(upiObj.upiConfigured),
      upiId: String(upiObj.upiId || ''),
      upiPayeeName: String(upiObj.upiPayeeName || 'GiftKart'),
    },
  };
}

export async function completeDeliveryOrder(
  session: DeliveryAuthSession,
  input: DeliveryCompleteInput
): Promise<DeliveryCompleteResult> {
  if (session.mode === 'supabase') {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('delivery_complete_order', {
      p_pin: session.pin ?? '',
      p_order_number: input.orderNumber.trim(),
      p_payment_mode: input.paymentMode,
      p_payment_collected: input.paymentCollected,
      p_upi_utr: input.upiUtr?.trim() || null,
      p_delivery_confirmed: input.deliveryConfirmed,
      p_note: input.note?.trim() || null,
    });
    if (error) {
      throw new DeliveryPortalError(
        error.message || 'Unable to complete delivery.',
        'COMPLETE_ERROR'
      );
    }
    const res = (data ?? {}) as Record<string, unknown>;
    if (!res.ok) {
      throw new DeliveryPortalError(
        String(res.error || 'Unable to complete delivery.'),
        String(res.code || 'COMPLETE_ERROR')
      );
    }
    const result: DeliveryCompleteResult = {
      orderNumber: String(res.orderNumber || input.orderNumber),
      fulfillmentStatus: String(res.fulfillmentStatus || 'Delivered'),
      paymentStatus: res.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
      paymentMethod: String(res.paymentMethod || ''),
      paymentReference:
        typeof res.paymentReference === 'string' ? res.paymentReference : undefined,
      collectedAmountInr: Number(res.collectedAmountInr || 0),
      deliveredAt: String(res.deliveredAt || new Date().toISOString()),
    };
    storeEvents.emit('orders');
    void publishOrderSyncSignal({
      orderNumber: result.orderNumber,
      updatedAt: result.deliveredAt,
      source: 'delivery',
      kind: result.paymentStatus === 'Paid' ? 'payment' : 'delivery',
    });
    return result;
  }

  const response = await fetch('/api/delivery/orders/complete', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token ?? ''}`,
    },
    body: JSON.stringify(input),
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || !payload.ok) {
    throw new DeliveryPortalError(
      String(payload.error || 'Unable to complete delivery.'),
      String(payload.code || (response.status === 401 ? 'UNAUTHORIZED' : 'COMPLETE_ERROR'))
    );
  }
  const expressResult: DeliveryCompleteResult = {
    orderNumber: String(payload.orderNumber || input.orderNumber),
    fulfillmentStatus: String(payload.fulfillmentStatus || 'Delivered'),
    paymentStatus: payload.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
    paymentMethod: String(payload.paymentMethod || ''),
    paymentReference:
      typeof payload.paymentReference === 'string' ? payload.paymentReference : undefined,
    collectedAmountInr: Number(payload.collectedAmountInr || 0),
    deliveredAt: String(payload.deliveredAt || new Date().toISOString()),
  };
  storeEvents.emit('orders');
  void publishOrderSyncSignal({
    orderNumber: expressResult.orderNumber,
    updatedAt: expressResult.deliveredAt,
    source: 'delivery',
    kind: expressResult.paymentStatus === 'Paid' ? 'payment' : 'delivery',
  });
  return expressResult;
}
