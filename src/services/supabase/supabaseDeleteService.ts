import type { IDeleteManagementService } from '../interfaces';
import type {
  AdminPaymentRecord,
  CanonicalPaymentStatus,
  DeletedCustomerRecord,
  DeletedOrderRecord,
  DeletedPaymentRecord,
  RecentlyDeletedBundle,
} from '../../types';
import { getSupabaseClient, isSupabaseSchemaMissingError } from '../../lib/supabase';
import { storeEvents } from '../../storage/storeEvents';
import { publishOrderSyncSignal } from './supabaseRealtime';

const DELETE_MIGRATION_HINT =
  'Delete Management database migration is not installed yet. Run supabase/migrations/002_admin_delete_management.sql in your Supabase SQL Editor.';

function normalizeCanonicalPayment(raw: unknown): CanonicalPaymentStatus {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'paid' || val === 'success') return 'Paid';
  if (val === 'payment collected' || val === 'payment_collected') return 'Payment Collected';
  if (val === 'refunded') return 'Refunded';
  return 'Unpaid';
}

function isUndefinedColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '');
  const message = String((err as { message?: unknown }).message ?? '');
  return code === '42703' || message.includes('deleted_at');
}

function formatRpcError(err: unknown, fallbackMessage: string): Error {
  if (isSupabaseSchemaMissingError(err) || isUndefinedColumnError(err)) {
    return new Error(DELETE_MIGRATION_HINT);
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '').trim();
    if (msg) return new Error(msg);
  }
  return new Error(fallbackMessage);
}

function invalidateDeleteRelatedCaches(): void {
  storeEvents.emit('customers');
  storeEvents.emit('orders');
  storeEvents.emit('activity');
  void publishOrderSyncSignal({
    source: 'admin',
    kind: 'deleted',
  });
}

export class SupabaseDeleteManagementService implements IDeleteManagementService {
  async listActivePayments(): Promise<AdminPaymentRecord[]> {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      return [];
    }

    const { data, error } = await client
      .from('order_payments')
      .select(
        'id, order_id, status, amount_inr, collection_date, admin_name, admin_email, note, timestamp, deleted_at, orders!inner(id, order_number, payment_reference, payment_method, grand_total_inr, customer_email, customer_details, deleted_at)'
      )
      .is('deleted_at', null)
      .is('orders.deleted_at', null)
      .order('timestamp', { ascending: false });

    if (error) {
      if (isUndefinedColumnError(error) || isSupabaseSchemaMissingError(error)) {
        // Fallback read before migration 002 is executed so Payments page never crashes
        const legacy = await client
          .from('order_payments')
          .select(
            'id, order_id, status, amount_inr, collection_date, admin_name, admin_email, note, timestamp, orders!inner(id, order_number, payment_reference, payment_method, grand_total_inr, customer_email, customer_details)'
          )
          .order('timestamp', { ascending: false });
        if (legacy.error) {
          throw formatRpcError(legacy.error, 'Failed to load payment records.');
        }
        return this.mapPaymentRows((legacy.data ?? []) as Record<string, unknown>[]);
      }
      throw formatRpcError(error, 'Failed to load payment records.');
    }

    return this.mapPaymentRows((data ?? []) as Record<string, unknown>[]);
  }

  private mapPaymentRows(rows: Record<string, unknown>[]): AdminPaymentRecord[] {
    return rows
      .filter((row) => !row.deleted_at)
      .map((row) => {
        const orderObj = (
          Array.isArray(row.orders) ? row.orders[0] : row.orders
        ) as Record<string, unknown> | undefined;
        const customerDetails =
          orderObj?.customer_details && typeof orderObj.customer_details === 'object'
            ? (orderObj.customer_details as Record<string, unknown>)
            : {};
        const orderNumber = String(orderObj?.order_number ?? row.order_id ?? '');
        const paymentReference = String(
          orderObj?.payment_reference ??
            `TXN-${orderNumber.replace(/[^A-Z0-9]/g, '')}`
        );

        return {
          id: String(row.id ?? ''),
          orderId: String(row.order_id ?? ''),
          orderNumber,
          paymentReference,
          customerName: String(customerDetails.fullName ?? 'Customer'),
          customerEmail: String(customerDetails.email ?? orderObj?.customer_email ?? ''),
          customerPhone: String(customerDetails.phone ?? ''),
          paymentMethod: String(orderObj?.payment_method ?? 'Cash on Delivery (COD)'),
          status: normalizeCanonicalPayment(row.status),
          amountInr: Number(row.amount_inr ?? orderObj?.grand_total_inr ?? 0),
          orderTotalInr: Number(orderObj?.grand_total_inr ?? row.amount_inr ?? 0),
          collectionDate:
            typeof row.collection_date === 'string' && row.collection_date
              ? row.collection_date
              : undefined,
          adminName:
            typeof row.admin_name === 'string' && row.admin_name ? row.admin_name : undefined,
          adminEmail:
            typeof row.admin_email === 'string' && row.admin_email
              ? row.admin_email
              : undefined,
          note: typeof row.note === 'string' && row.note ? row.note : undefined,
          timestamp: String(row.timestamp ?? new Date().toISOString()),
        };
      });
  }

  async listRecentlyDeleted(): Promise<RecentlyDeletedBundle> {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) {
      return { customers: [], orders: [], payments: [] };
    }

    const { data, error } = await client.rpc('admin_list_recently_deleted');
    if (error) {
      throw formatRpcError(error, 'Failed to load Recently Deleted records.');
    }

    const payload = (data ?? {}) as {
      customers?: DeletedCustomerRecord[];
      orders?: DeletedOrderRecord[];
      payments?: DeletedPaymentRecord[];
    };

    return {
      customers: Array.isArray(payload.customers) ? payload.customers : [],
      orders: Array.isArray(payload.orders) ? payload.orders : [],
      payments: Array.isArray(payload.payments) ? payload.payments : [],
    };
  }

  async softDeleteCustomer(customerId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_soft_delete_customer', {
      p_customer_id: customerId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to delete customer.');
    }
    invalidateDeleteRelatedCaches();
  }

  async restoreCustomer(customerId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_restore_customer', {
      p_customer_id: customerId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to restore customer.');
    }
    invalidateDeleteRelatedCaches();
  }

  async permanentDeleteCustomer(customerId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_permanent_delete_customer', {
      p_customer_id: customerId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to permanently delete customer.');
    }
    invalidateDeleteRelatedCaches();
  }

  async softDeleteOrder(orderId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_soft_delete_order', {
      p_order_id: orderId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to delete order.');
    }
    invalidateDeleteRelatedCaches();
  }

  async restoreOrder(orderId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_restore_order', {
      p_order_id: orderId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to restore order.');
    }
    invalidateDeleteRelatedCaches();
  }

  async permanentDeleteOrder(orderId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_permanent_delete_order', {
      p_order_id: orderId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to permanently delete order.');
    }
    invalidateDeleteRelatedCaches();
  }

  async softDeletePayment(paymentId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_soft_delete_payment', {
      p_payment_id: paymentId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to delete payment record.');
    }
    invalidateDeleteRelatedCaches();
  }

  async restorePayment(paymentId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_restore_payment', {
      p_payment_id: paymentId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to restore payment record.');
    }
    invalidateDeleteRelatedCaches();
  }

  async permanentDeletePayment(paymentId: string): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.rpc('admin_permanent_delete_payment', {
      p_payment_id: paymentId,
    });
    if (error) {
      throw formatRpcError(error, 'Unable to permanently delete payment record.');
    }
    invalidateDeleteRelatedCaches();
  }
}
