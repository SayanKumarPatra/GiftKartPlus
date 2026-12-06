import type {
  IOrderService,
  OrderPaymentUpdateResult,
  OrderStatusUpdateResult,
} from '../interfaces';
import {
  ORDER_ADDRESS_CHANGE_ROW_LABEL,
  ORDER_ADDRESS_CHANGE_ROW_PREFIX,
  type ConfirmOrderPaymentInput,
  type CreateDemoOrderInput,
  type DemoOrder,
  type OrderAddressChangeRequest,
  type OrderCustomerDetails,
  type OrderFulfillmentStatus,
  type OrderNotificationRecord,
  type OrderShippingDetails,
  type PaymentRecordStatus,
  type RequestOrderAddressChangeInput,
  type UpdateOrderStatusInput,
} from '../../types';
import {
  getSupabaseClient,
  isSupabaseSchemaMissingError,
  reportSchemaNotInitializedOnce,
} from '../../lib/supabase';
import { storeEvents } from '../../storage/storeEvents';
import {
  buildShippingMetadataSummary,
  getAutoNotificationMessage,
  getPaymentConfirmedNotificationMessage,
  getStatusDisplayLabel,
  mapCanonicalPaymentToLegacyRecord,
  normalizeOrderStatus,
  normalizePaymentStatus,
} from '../../utils/orderLifecycle';
import { resolveOrderReceipt } from '../../utils/orderReceiptPdf';
import { LocalOrderService } from '../local/localOrderService';
import {
  SCHEMA_MIGRATION_HINT,
  mapOrderNotificationRow,
  mapOrderRow,
} from './supabaseMappers';

const ORDER_WITH_RELATIONS =
  '*, order_items(*), order_status_history(*), order_payments(*), order_notifications(*)';

async function getCurrentAdminActor(): Promise<{ name: string; email: string }> {
  const client = getSupabaseClient();
  const { data } = await client.auth.getUser();
  const user = data.user;
  if (!user) {
    throw new Error('Admin sign-in required.');
  }
  const { data: adminRow } = await client
    .from('admin_users')
    .select('display_name, email')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!adminRow) {
    throw new Error('Only the authorized GiftKart administrator can perform this action.');
  }
  return {
    name: String(adminRow.display_name || 'GiftKart Admin'),
    email: String(adminRow.email || user.email || 'admin.giftkart@gmail.com'),
  };
}

async function logAdminOrderActivity(
  action: string,
  target: string,
  actorEmail: string
): Promise<void> {
  try {
    const client = getSupabaseClient();
    await client.from('admin_activity_logs').insert({
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      target,
      actor_email: actorEmail,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-blocking audit log
  }
}

export class SupabaseOrderService implements IOrderService {
  private readonly fallback = new LocalOrderService();

  private async hydrateAddressChangeRequests(orders: DemoOrder[]): Promise<DemoOrder[]> {
    if (orders.length === 0) return orders;
    const client = getSupabaseClient();
    const requestIds = orders.map((o) => `${ORDER_ADDRESS_CHANGE_ROW_PREFIX}${o.id}`);

    try {
      const { data, error } = await client
        .from('customer_addresses')
        .select('*')
        .eq('label', ORDER_ADDRESS_CHANGE_ROW_LABEL)
        .in('id', requestIds);

      if (error || !Array.isArray(data) || data.length === 0) {
        return orders;
      }

      const byOrderId = new Map<string, Record<string, unknown>>();
      for (const raw of data as Record<string, unknown>[]) {
        const id = String(raw.id ?? '');
        if (id.startsWith(ORDER_ADDRESS_CHANGE_ROW_PREFIX)) {
          byOrderId.set(id.slice(ORDER_ADDRESS_CHANGE_ROW_PREFIX.length), raw);
        }
      }

      if (byOrderId.size === 0) return orders;

      return orders.map((order) => {
        const reqRow = byOrderId.get(order.id);
        if (!reqRow) return order;

        const requestedAt = String(
          reqRow.updated_at || reqRow.created_at || new Date().toISOString()
        );
        const existingReq = order.shippingDetails?.addressChangeRequest;
        const resolvedMs = existingReq?.resolvedAt ? Date.parse(existingReq.resolvedAt) : 0;
        const requestedMs = Date.parse(requestedAt);

        if (
          existingReq?.resolvedAt &&
          !Number.isNaN(resolvedMs) &&
          !Number.isNaN(requestedMs) &&
          requestedMs <= resolvedMs
        ) {
          return order;
        }

        const pendingRequest: OrderAddressChangeRequest = {
          status: 'PENDING',
          requestedAt,
          requestedAddress: {
            fullName: String(reqRow.full_name ?? '').trim(),
            phone: String(reqRow.phone ?? '').trim(),
            addressLine1: String(reqRow.address_line1 ?? '').trim(),
            addressLine2:
              typeof reqRow.landmark === 'string' && reqRow.landmark.trim()
                ? reqRow.landmark.trim()
                : undefined,
            city: String(reqRow.city ?? '').trim(),
            state: String(reqRow.state ?? '').trim(),
            pincode: String(reqRow.pincode ?? '').trim(),
          },
          reason:
            typeof reqRow.area === 'string' && reqRow.area.trim()
              ? reqRow.area.trim()
              : undefined,
        };

        return {
          ...order,
          shippingDetails: {
            ...(order.shippingDetails || {}),
            addressChangeRequest: pendingRequest,
          },
        };
      });
    } catch {
      return orders;
    }
  }

  private async fetchOrderById(orderId: string): Promise<DemoOrder | null> {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('orders')
      .select(ORDER_WITH_RELATIONS)
      .eq('id', orderId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Failed to load order details.');
    }
    if (!data) return null;
    const mapped = mapOrderRow(data as Record<string, unknown>);
    const [hydrated] = await this.hydrateAddressChangeRequests([mapped]);
    return hydrated ?? mapped;
  }

  async listOrders(): Promise<DemoOrder[]> {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      return [];
    }

    const { data, error } = await client
      .from('orders')
      .select(ORDER_WITH_RELATIONS)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === '42703' || String(error.message ?? '').includes('deleted_at')) {
        const legacy = await client
          .from('orders')
          .select(ORDER_WITH_RELATIONS)
          .order('created_at', { ascending: false });
        if (legacy.error) {
          if (isSupabaseSchemaMissingError(legacy.error)) {
            reportSchemaNotInitializedOnce('orders');
            return [];
          }
          throw new Error(legacy.error.message || 'Failed to load orders from Supabase.');
        }
        const legacyMapped = ((legacy.data ?? []) as Record<string, unknown>[])
          .filter((row) => !row.deleted_at)
          .map((row) => mapOrderRow(row));
        return this.hydrateAddressChangeRequests(legacyMapped);
      }
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('orders');
        return [];
      }
      throw new Error(error.message || 'Failed to load orders from Supabase.');
    }

    const mapped = ((data ?? []) as Record<string, unknown>[])
      .filter((row) => !row.deleted_at)
      .map((row) => mapOrderRow(row));
    return this.hydrateAddressChangeRequests(mapped);
  }

  async getOrderByNumber(orderNumber: string): Promise<DemoOrder | null> {
    const normalized = orderNumber.trim().toUpperCase();
    if (!normalized) return null;

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('track_order_by_number', {
      p_order_number: normalized,
    });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('track_order_by_number');
        return this.fallback.getOrderByNumber(normalized);
      }
      throw new Error(error.message || 'Failed to track order.');
    }

    if (!data || typeof data !== 'object') {
      return null;
    }

    const payload = data as {
      order?: Record<string, unknown>;
      items?: Record<string, unknown>[];
      history?: Record<string, unknown>[];
      payments?: Record<string, unknown>[];
      notifications?: Record<string, unknown>[];
    };
    if (!payload.order) return null;

    return mapOrderRow(
      payload.order,
      payload.items ?? [],
      payload.history ?? [],
      payload.payments ?? [],
      payload.notifications ?? []
    );
  }

  async getOrdersByCustomerAccount(
    customerAccountId?: string,
    email?: string
  ): Promise<DemoOrder[]> {
    const cleanId = (customerAccountId || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanId && !cleanEmail) return [];

    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      return [];
    }

    const { data, error } = await client
      .from('orders')
      .select(ORDER_WITH_RELATIONS)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === '42703' || String(error.message ?? '').includes('deleted_at')) {
        const legacy = await client
          .from('orders')
          .select(ORDER_WITH_RELATIONS)
          .order('created_at', { ascending: false });
        if (legacy.error) {
          if (isSupabaseSchemaMissingError(legacy.error)) {
            reportSchemaNotInitializedOnce('orders');
            return [];
          }
          throw new Error(legacy.error.message || 'Failed to load customer orders.');
        }
        const legacyOrders = ((legacy.data ?? []) as Record<string, unknown>[])
          .filter((row) => !row.deleted_at)
          .map((row) => mapOrderRow(row));
        const legacyFiltered = legacyOrders.filter(
          (o) =>
            (cleanId && o.customerAccountId === cleanId) ||
            (cleanEmail && o.customer.email.trim().toLowerCase() === cleanEmail)
        );
        return this.hydrateAddressChangeRequests(legacyFiltered);
      }
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('orders');
        return [];
      }
      throw new Error(error.message || 'Failed to load customer orders.');
    }

    const orders = ((data ?? []) as Record<string, unknown>[])
      .filter((row) => !row.deleted_at)
      .map((row) => mapOrderRow(row));
    const filtered = orders.filter(
      (o) =>
        (cleanId && o.customerAccountId === cleanId) ||
        (cleanEmail && o.customer.email.trim().toLowerCase() === cleanEmail)
    );
    return this.hydrateAddressChangeRequests(filtered);
  }

  async getCustomerOrderNotifications(
    customerAccountId?: string,
    email?: string
  ): Promise<OrderNotificationRecord[]> {
    const cleanId = (customerAccountId || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanId && !cleanEmail) return [];

    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      return [];
    }

    const { data, error } = await client
      .from('order_notifications')
      .select('*')
      .order('sent_at', { ascending: false });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('order_notifications');
        return [];
      }
      throw new Error(error.message || 'Failed to load order notifications.');
    }

    return ((data ?? []) as Record<string, unknown>[])
      .map(mapOrderNotificationRow)
      .filter(
        (n) =>
          (cleanId && n.customerAccountId === cleanId) ||
          (cleanEmail && (n.customerEmail || '').trim().toLowerCase() === cleanEmail)
      );
  }

  async createDemoOrder(input: CreateDemoOrderInput): Promise<DemoOrder> {
    const client = getSupabaseClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    let sessionUser = sessionData?.session?.user ?? null;
    if (!sessionUser?.id) {
      const { data: userData } = await client.auth.getUser();
      sessionUser = userData.user ?? null;
    }
    if ((sessionError && !sessionUser?.id) || !sessionUser?.id) {
      throw new Error('Please log in to your GiftKart account to place an order.');
    }

    const verifiedPayload: CreateDemoOrderInput = {
      ...input,
      customerAccountId: sessionUser.id,
      customer: {
        ...input.customer,
        email: input.customer.email?.trim() || sessionUser.email || '',
      },
    };

    const { data, error } = await client.rpc('place_giftkart_order', {
      payload: verifiedPayload,
    });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Unable to place your order. Please try again.');
    }

    const result = (data ?? {}) as { id?: string; orderNumber?: string };
    const orderNumber = String(result.orderNumber ?? '');
    const hydrated = orderNumber ? await this.getOrderByNumber(orderNumber) : null;
    if (!hydrated) {
      throw new Error('Order was placed, but failed to load order confirmation.');
    }

    storeEvents.emit('orders');
    storeEvents.emit('catalog');
    return hydrated;
  }

  async updateOrderStatusDetailed(
    orderId: string,
    input: UpdateOrderStatusInput
  ): Promise<OrderStatusUpdateResult> {
    const admin = await getCurrentAdminActor();
    const client = getSupabaseClient();
    const target = await this.fetchOrderById(orderId);
    if (!target) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const canonicalStatus = normalizeOrderStatus(input.status);
    const now = new Date().toISOString();
    const effectiveTimestamp =
      input.updateDateTime && !Number.isNaN(Date.parse(input.updateDateTime))
        ? new Date(input.updateDateTime).toISOString()
        : now;
    const customerNote = input.customerNote?.trim() || '';

    const mergedShipping: OrderShippingDetails = {
      ...(target.shippingDetails || {}),
    };
    if (input.shippingDetails) {
      for (const [k, v] of Object.entries(input.shippingDetails)) {
        if (typeof v === 'string' && v.trim()) {
          (mergedShipping as Record<string, string>)[k] = v.trim();
        }
      }
    }
    if (canonicalStatus === 'Delivered' && !mergedShipping.deliveredAt) {
      mergedShipping.deliveredAt = effectiveTimestamp;
    }

    const metadataSummary = buildShippingMetadataSummary(canonicalStatus, mergedShipping);
    const existingNotifications = Array.isArray(target.notifications)
      ? target.notifications
      : [];
    const eventKey = `STATUS:${canonicalStatus}`;
    const alreadySent = existingNotifications.some((n) => n.eventKey === eventKey);
    const displayLabel = getStatusDisplayLabel(canonicalStatus);

    const updatedPreview: DemoOrder = {
      ...target,
      fulfillmentStatus: canonicalStatus,
      shippingDetails: mergedShipping,
      updatedAt: now,
    };
    const nextReceipt =
      canonicalStatus === 'Delivered'
        ? resolveOrderReceipt(updatedPreview)
        : target.receipt ?? null;

    const { error: updateErr } = await client
      .from('orders')
      .update({
        fulfillment_status: canonicalStatus,
        shipping_details: mergedShipping,
        receipt: nextReceipt,
        updated_at: now,
      })
      .eq('id', orderId);

    if (updateErr) {
      if (isSupabaseSchemaMissingError(updateErr)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(updateErr.message || 'Failed to update order status.');
    }

    let newNotification: OrderNotificationRecord | null = null;
    if (!alreadySent) {
      const notifId = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const notifPayload = {
        id: notifId,
        order_id: target.id,
        order_number: target.orderNumber,
        customer_id: target.customerAccountId ?? null,
        customer_email: target.customer.email.trim().toLowerCase(),
        event_key: eventKey,
        status: canonicalStatus,
        title: `Order ${target.orderNumber} • ${displayLabel}`,
        message: getAutoNotificationMessage(canonicalStatus),
        delivery_status: 'DELIVERED_TO_APP',
        triggered_by: 'Admin',
        admin_name: admin.name,
        customer_note: customerNote || null,
        sent_at: now,
      };
      const { error: notifErr } = await client
        .from('order_notifications')
        .upsert(notifPayload, { onConflict: 'order_id,event_key', ignoreDuplicates: true });
      if (!notifErr) {
        newNotification = mapOrderNotificationRow(notifPayload);
      }
    }

    const historyRows = [
      {
        id: `hist-${Date.now()}-st-${Math.random().toString(36).slice(2, 5)}`,
        order_id: target.id,
        event_type: 'STATUS_UPDATE',
        status: canonicalStatus,
        note: customerNote || `Order status updated to ${displayLabel}.`,
        updated_by: 'Admin',
        admin_name: admin.name,
        admin_email: admin.email,
        metadata_summary: metadataSummary ?? null,
        timestamp: effectiveTimestamp,
      },
      ...(newNotification
        ? [
            {
              id: `hist-${Date.now()}-nf-${Math.random().toString(36).slice(2, 5)}`,
              order_id: target.id,
              event_type: 'NOTIFICATION_SENT',
              status: canonicalStatus,
              note: newNotification.message,
              updated_by: 'System',
              admin_name: admin.name,
              admin_email: null,
              metadata_summary: 'Automatic customer notification sent to GiftKart',
              timestamp: now,
            },
          ]
        : []),
    ];

    await client.from('order_status_history').insert(historyRows);
    await logAdminOrderActivity(
      `Updated Order Status → ${displayLabel}`,
      target.orderNumber,
      admin.email
    );

    const hydrated = (await this.fetchOrderById(orderId)) ?? updatedPreview;
    storeEvents.emit('orders');
    storeEvents.emit('activity');

    return {
      order: hydrated,
      notificationSent: Boolean(newNotification),
      duplicateSkipped: alreadySent,
      notification: newNotification,
    };
  }

  async updateOrderStatus(
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
    note?: string
  ): Promise<DemoOrder> {
    const res = await this.updateOrderStatusDetailed(orderId, {
      status: normalizeOrderStatus(nextStatus),
      customerNote: note,
    });
    return res.order;
  }

  async confirmOrderPayment(
    orderId: string,
    input: ConfirmOrderPaymentInput
  ): Promise<OrderPaymentUpdateResult> {
    const admin = await getCurrentAdminActor();
    const client = getSupabaseClient();
    const target = await this.fetchOrderById(orderId);
    if (!target) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const currentCanonical = normalizePaymentStatus(target);
    if (currentCanonical === 'Paid' && input.status === 'Paid') {
      throw new Error(
        'Payment has already been confirmed as Paid for this order. Duplicate confirmation is blocked.'
      );
    }

    const now = new Date().toISOString();
    const collectedAmount =
      input.collectedAmountInr !== undefined
        ? Math.max(0, Number(input.collectedAmountInr) || 0)
        : input.status === 'Unpaid'
          ? 0
          : target.grandTotalInr;
    const collectionDate =
      input.collectionDate && !Number.isNaN(Date.parse(input.collectionDate))
        ? new Date(input.collectionDate).toISOString()
        : input.status === 'Unpaid'
          ? undefined
          : now;
    const note =
      input.note?.trim() ||
      (input.status === 'Paid'
        ? `COD payment of ₹${Math.round(collectedAmount).toLocaleString('en-IN')} confirmed by ${admin.name}.`
        : `Payment status updated to ${input.status}.`);

    const nextPaymentDetails = {
      status: input.status,
      collectedAmountInr: collectedAmount,
      collectionDate,
      confirmedByAdminName: admin.name,
      confirmedByAdminEmail: admin.email,
      confirmedAt: now,
      note,
    };
    const legacyPayStatus = mapCanonicalPaymentToLegacyRecord(input.status);
    const updatedPreview: DemoOrder = {
      ...target,
      paymentStatus: legacyPayStatus,
      paymentDetails: nextPaymentDetails,
      updatedAt: now,
    };
    const nextReceipt =
      target.receipt || normalizeOrderStatus(target.fulfillmentStatus) === 'Delivered'
        ? resolveOrderReceipt(updatedPreview)
        : null;

    const { error: updateErr } = await client
      .from('orders')
      .update({
        payment_status: legacyPayStatus,
        payment_details: nextPaymentDetails,
        receipt: nextReceipt,
        updated_at: now,
      })
      .eq('id', orderId);

    if (updateErr) {
      if (isSupabaseSchemaMissingError(updateErr)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(updateErr.message || 'Failed to confirm order payment.');
    }

    await client.from('order_payments').insert({
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      order_id: target.id,
      status: input.status,
      amount_inr: collectedAmount,
      collection_date: collectionDate ?? null,
      admin_name: admin.name,
      admin_email: admin.email,
      note,
      timestamp: now,
    });

    const existingNotifications = Array.isArray(target.notifications)
      ? target.notifications
      : [];
    const paidEventKey = 'PAYMENT:Paid';
    const alreadyNotified = existingNotifications.some((n) => n.eventKey === paidEventKey);
    let paidNotificationSent = false;

    if (input.status === 'Paid' && !alreadyNotified) {
      const { error: notifErr } = await client.from('order_notifications').upsert(
        {
          id: `notif-${Date.now()}-pay`,
          order_id: target.id,
          order_number: target.orderNumber,
          customer_id: target.customerAccountId ?? null,
          customer_email: target.customer.email.trim().toLowerCase(),
          event_key: paidEventKey,
          status: 'Payment Confirmed',
          title: `Order ${target.orderNumber} • Payment Successful`,
          message: getPaymentConfirmedNotificationMessage(
            target.orderNumber,
            collectedAmount
          ),
          delivery_status: 'DELIVERED_TO_APP',
          triggered_by: 'Admin',
          admin_name: admin.name,
          sent_at: now,
        },
        { onConflict: 'order_id,event_key', ignoreDuplicates: true }
      );
      paidNotificationSent = !notifErr;
    }

    await client.from('order_status_history').insert([
      {
        id: `hist-${Date.now()}-pay`,
        order_id: target.id,
        event_type: 'PAYMENT_UPDATE',
        status: target.fulfillmentStatus,
        note,
        updated_by: 'Admin',
        admin_name: admin.name,
        admin_email: admin.email,
        metadata_summary: `Payment: ${input.status} • Collected ₹${Math.round(collectedAmount).toLocaleString('en-IN')}`,
        timestamp: now,
      },
      ...(paidNotificationSent
        ? [
            {
              id: `hist-${Date.now()}-pay-nf`,
              order_id: target.id,
              event_type: 'NOTIFICATION_SENT',
              status: target.fulfillmentStatus,
              note: getPaymentConfirmedNotificationMessage(
                target.orderNumber,
                collectedAmount
              ),
              updated_by: 'System',
              admin_name: admin.name,
              admin_email: null,
              metadata_summary: 'Automatic payment confirmation sent to Customer',
              timestamp: now,
            },
          ]
        : []),
    ]);

    await logAdminOrderActivity(
      `Payment Updated → ${input.status}`,
      target.orderNumber,
      admin.email
    );

    const hydrated = (await this.fetchOrderById(orderId)) ?? updatedPreview;
    storeEvents.emit('orders');
    storeEvents.emit('activity');

    return {
      order: hydrated,
      notificationSent: paidNotificationSent,
    };
  }

  async updatePaymentStatus(
    orderId: string,
    paymentStatus: PaymentRecordStatus,
    note?: string
  ): Promise<DemoOrder> {
    const canonical = normalizePaymentStatus(paymentStatus);
    const res = await this.confirmOrderPayment(orderId, {
      status: canonical,
      note,
    });
    return res.order;
  }

  async cancelOrderByCustomer(orderId: string, reason?: string): Promise<DemoOrder> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('cancel_my_order', {
      p_order_id: orderId,
      p_reason: reason?.trim() || null,
    });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Unable to cancel this order.');
    }

    const hydrated = await this.fetchOrderById(orderId);
    if (!hydrated) {
      throw new Error('Order cancelled, but updated details could not be loaded.');
    }

    storeEvents.emit('orders');
    return hydrated;
  }

  async requestOrderAddressChange(
    orderId: string,
    input: RequestOrderAddressChangeInput
  ): Promise<DemoOrder> {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    let user = sessionData?.session?.user ?? null;
    if (!user?.id) {
      const { data: userData } = await client.auth.getUser();
      user = userData.user ?? null;
    }
    if (!user?.id) {
      throw new Error('Please sign in to submit an address change request.');
    }

    const target = await this.fetchOrderById(orderId);
    if (!target) {
      throw new Error('Order not found.');
    }
    const canonical = normalizeOrderStatus(target.fulfillmentStatus);
    if (
      canonical === 'Delivered' ||
      canonical === 'Cancelled' ||
      canonical === 'Returned' ||
      canonical === 'Delivery Failed'
    ) {
      throw new Error('Address change requests are not available for this order status.');
    }

    const fullName = input.fullName.trim();
    const phone = input.phone.trim();
    const addressLine1 = input.addressLine1.trim();
    const addressLine2 = input.addressLine2?.trim() || '';
    const city = input.city.trim();
    const state = input.state.trim();
    const pincode = input.pincode.replace(/\D/g, '').slice(0, 6);
    const reason = input.reason?.trim() || '';

    if (!fullName || !addressLine1 || !city || !state) {
      throw new Error('Please complete all required delivery address fields.');
    }
    if (phone.replace(/\D/g, '').length < 10) {
      throw new Error('Please enter a valid 10-digit mobile number.');
    }
    if (!/^\d{6}$/.test(pincode)) {
      throw new Error('Please enter a valid 6-digit PIN code.');
    }

    const now = new Date().toISOString();
    const requestRowId = `${ORDER_ADDRESS_CHANGE_ROW_PREFIX}${target.id}`;
    const rowPayload = {
      id: requestRowId,
      customer_id: user.id,
      label: ORDER_ADDRESS_CHANGE_ROW_LABEL,
      full_name: fullName,
      phone,
      email: target.customer.email || user.email || '',
      address_line1: addressLine1,
      area: reason,
      landmark: addressLine2 || null,
      delivery_zone_id: target.customer.deliveryZoneId || 'zone-jalchak',
      city,
      state,
      pincode,
      is_default: false,
      created_at: now,
      updated_at: now,
    };

    let { error } = await client
      .from('customer_addresses')
      .upsert(rowPayload, { onConflict: 'id' });

    if (error && error.code === '23503') {
      const fallbackEmail = (user.email || target.customer.email || '').trim().toLowerCase();
      await client.from('customers').upsert(
        {
          id: user.id,
          full_name: fullName || target.customer.fullName || 'GiftKart Customer',
          email: fallbackEmail,
          phone,
          default_city: city || 'Jalchak',
          status: 'ACTIVE',
        },
        { onConflict: 'id' }
      );
      const retry = await client
        .from('customer_addresses')
        .upsert(rowPayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Unable to submit your address change request.');
    }

    const hydrated = (await this.fetchOrderById(orderId)) ?? {
      ...target,
      shippingDetails: {
        ...(target.shippingDetails || {}),
        addressChangeRequest: {
          status: 'PENDING' as const,
          requestedAt: now,
          requestedAddress: {
            fullName,
            phone,
            addressLine1,
            addressLine2: addressLine2 || undefined,
            city,
            state,
            pincode,
          },
          reason: reason || undefined,
        },
      },
    };

    storeEvents.emit('orders');
    return hydrated;
  }

  async resolveOrderAddressChange(
    orderId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string
  ): Promise<DemoOrder> {
    const admin = await getCurrentAdminActor();
    const client = getSupabaseClient();
    const target = await this.fetchOrderById(orderId);
    if (!target) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const pendingReq = target.shippingDetails?.addressChangeRequest;
    if (!pendingReq || pendingReq.status !== 'PENDING') {
      throw new Error('There is no pending address change request for this order.');
    }

    const now = new Date().toISOString();
    const isApproved = decision === 'APPROVE';
    const cleanNote = note?.trim() || '';

    const resolvedRequest: OrderAddressChangeRequest = {
      ...pendingReq,
      status: isApproved ? 'APPROVED' : 'REJECTED',
      resolvedAt: now,
      resolvedBy: admin.name,
      rejectionNote: isApproved
        ? undefined
        : cleanNote || 'Address change request was declined by admin.',
    };

    const nextShipping: OrderShippingDetails = {
      ...(target.shippingDetails || {}),
      addressChangeRequest: resolvedRequest,
    };

    const nextCustomer: OrderCustomerDetails = isApproved
      ? {
          ...target.customer,
          fullName: pendingReq.requestedAddress.fullName || target.customer.fullName,
          phone: pendingReq.requestedAddress.phone || target.customer.phone,
          addressLine1:
            pendingReq.requestedAddress.addressLine1 || target.customer.addressLine1,
          addressLine2: pendingReq.requestedAddress.addressLine2 || undefined,
          city: pendingReq.requestedAddress.city || target.customer.city,
          state: pendingReq.requestedAddress.state || target.customer.state,
          pincode: pendingReq.requestedAddress.pincode || target.customer.pincode,
        }
      : target.customer;

    const updatePayload: Record<string, unknown> = {
      shipping_details: nextShipping,
      updated_at: now,
    };
    if (isApproved) {
      updatePayload.customer_details = nextCustomer;
    }

    const { error: updateErr } = await client
      .from('orders')
      .update(updatePayload)
      .eq('id', orderId);

    if (updateErr) {
      if (isSupabaseSchemaMissingError(updateErr)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(updateErr.message || 'Failed to update address change request.');
    }

    const formattedRequested = [
      pendingReq.requestedAddress.addressLine1,
      pendingReq.requestedAddress.addressLine2,
      pendingReq.requestedAddress.city,
      pendingReq.requestedAddress.state,
    ]
      .filter(Boolean)
      .join(', ');

    await client.from('order_status_history').insert({
      id: `hist-${Date.now()}-addr-${Math.random().toString(36).slice(2, 5)}`,
      order_id: target.id,
      event_type: 'CUSTOMER_ACTION',
      status: target.fulfillmentStatus,
      note: isApproved
        ? `Address change request approved by ${admin.name}. Updated delivery address to ${formattedRequested} - ${pendingReq.requestedAddress.pincode}.`
        : `Address change request declined by ${admin.name}.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
      updated_by: 'Admin',
      admin_name: admin.name,
      admin_email: admin.email,
      metadata_summary: isApproved
        ? 'Delivery Address Updated'
        : 'Address Change Request Rejected',
      timestamp: now,
    });

    await client.from('order_notifications').insert({
      id: `notif-${Date.now()}-addr-${Math.random().toString(36).slice(2, 5)}`,
      order_id: target.id,
      order_number: target.orderNumber,
      customer_id: target.customerAccountId ?? null,
      customer_email: target.customer.email.trim().toLowerCase(),
      event_key: `ADDR_CHANGE:${decision}:${Date.now()}`,
      status: normalizeOrderStatus(target.fulfillmentStatus),
      title: isApproved
        ? `Order ${target.orderNumber} • Address Updated`
        : `Order ${target.orderNumber} • Address Request Update`,
      message: isApproved
        ? `Your delivery address change request for Order #${target.orderNumber} has been approved by GiftKart Admin.`
        : `Your delivery address change request for Order #${target.orderNumber} could not be approved.${cleanNote ? ` ${cleanNote}` : ''}`,
      delivery_status: 'DELIVERED_TO_APP',
      triggered_by: 'Admin',
      admin_name: admin.name,
      customer_note: cleanNote || null,
      sent_at: now,
    });

    await logAdminOrderActivity(
      isApproved ? 'Approved Address Change Request' : 'Rejected Address Change Request',
      target.orderNumber,
      admin.email
    );

    const hydrated = (await this.fetchOrderById(orderId)) ?? {
      ...target,
      customer: nextCustomer,
      shippingDetails: nextShipping,
      updatedAt: now,
    };
    storeEvents.emit('orders');
    storeEvents.emit('activity');
    return hydrated;
  }

  async adminUpdateOrderDeliveryAddress(
    orderId: string,
    input: {
      fullName: string;
      phone: string;
      addressLine1: string;
      addressLine2?: string;
      city: string;
      state: string;
      pincode: string;
      note?: string;
    }
  ): Promise<DemoOrder> {
    const admin = await getCurrentAdminActor();
    const client = getSupabaseClient();
    const target = await this.fetchOrderById(orderId);
    if (!target) {
      throw new Error(`Order not found: ${orderId}`);
    }

    const canonical = normalizeOrderStatus(target.fulfillmentStatus);
    if (
      canonical === 'Delivered' ||
      canonical === 'Cancelled' ||
      canonical === 'Returned' ||
      canonical === 'Delivery Failed'
    ) {
      throw new Error('Delivery address cannot be modified once an order is Delivered or Cancelled.');
    }

    const fullName = input.fullName.trim();
    const phone = input.phone.trim();
    const addressLine1 = input.addressLine1.trim();
    const addressLine2 = input.addressLine2?.trim() || undefined;
    const city = input.city.trim();
    const state = input.state.trim();
    const pincode = input.pincode.replace(/\D/g, '').slice(0, 6);
    const note = input.note?.trim() || '';

    if (!fullName || !addressLine1 || !city || !state) {
      throw new Error('Please fill in recipient name, address line, city, and state.');
    }
    if (phone.replace(/\D/g, '').length < 10) {
      throw new Error('Please enter a valid 10-digit mobile number.');
    }
    if (!/^\d{6}$/.test(pincode)) {
      throw new Error('Please enter a valid 6-digit PIN code.');
    }

    const now = new Date().toISOString();
    const nextCustomer: OrderCustomerDetails = {
      ...target.customer,
      fullName,
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      pincode,
    };

    const { error: updateErr } = await client
      .from('orders')
      .update({
        customer_details: nextCustomer,
        updated_at: now,
      })
      .eq('id', orderId);

    if (updateErr) {
      if (isSupabaseSchemaMissingError(updateErr)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(updateErr.message || 'Failed to update delivery address.');
    }

    const formattedAddress = [addressLine1, addressLine2, city, state]
      .filter(Boolean)
      .join(', ');

    await client.from('order_status_history').insert({
      id: `hist-${Date.now()}-admedit-${Math.random().toString(36).slice(2, 5)}`,
      order_id: target.id,
      event_type: 'STATUS_UPDATE',
      status: target.fulfillmentStatus,
      note:
        note ||
        `Delivery address updated by ${admin.name} to ${formattedAddress} - ${pincode}.`,
      updated_by: 'Admin',
      admin_name: admin.name,
      admin_email: admin.email,
      metadata_summary: 'Delivery Address Edited by Admin',
      timestamp: now,
    });

    await client.from('order_notifications').insert({
      id: `notif-${Date.now()}-admedit-${Math.random().toString(36).slice(2, 5)}`,
      order_id: target.id,
      order_number: target.orderNumber,
      customer_id: target.customerAccountId ?? null,
      customer_email: target.customer.email.trim().toLowerCase(),
      event_key: `ADDR_ADMIN_EDIT:${Date.now()}`,
      status: canonical,
      title: `Order ${target.orderNumber} • Delivery Address Updated`,
      message: `Your delivery address for Order #${target.orderNumber} was updated by GiftKart Admin to ${formattedAddress} - ${pincode}.`,
      delivery_status: 'DELIVERED_TO_APP',
      triggered_by: 'Admin',
      admin_name: admin.name,
      customer_note: note || null,
      sent_at: now,
    });

    await logAdminOrderActivity('Updated Delivery Address', target.orderNumber, admin.email);

    const hydrated = (await this.fetchOrderById(orderId)) ?? {
      ...target,
      customer: nextCustomer,
      updatedAt: now,
    };
    storeEvents.emit('orders');
    storeEvents.emit('activity');
    return hydrated;
  }
}
