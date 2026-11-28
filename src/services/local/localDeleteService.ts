import type { IDeleteManagementService } from '../interfaces';
import type {
  AdminDemoSession,
  AdminPaymentRecord,
  DeletedCustomerRecord,
  DeletedOrderRecord,
  DeletedPaymentRecord,
  DemoOrder,
  OrderPaymentHistoryEntry,
  RecentlyDeletedBundle,
} from '../../types';
import { STORAGE_KEYS, readStorage } from '../../storage/localStorageEngine';
import {
  ensureServerHydrated,
  getAdminBearerToken,
  getLiveStore,
  saveAdminCollection,
} from '../../storage/serverSync';
import { normalizePaymentStatus } from '../../utils/orderLifecycle';
import { storeEvents } from '../../storage/storeEvents';

function requireLocalAdminEmail(): string {
  if (!getAdminBearerToken()) {
    throw new Error('Forbidden: Only an authorized GiftKart administrator can perform this action.');
  }
  const session = readStorage<AdminDemoSession | null>(STORAGE_KEYS.ADMIN_DEMO_SESSION, null);
  return session?.email || 'admin.giftkart@gmail.com';
}

function ensurePaymentEntries(order: DemoOrder): OrderPaymentHistoryEntry[] {
  if (Array.isArray(order.paymentHistory)) {
    return order.paymentHistory;
  }
  const status = normalizePaymentStatus(order);
  return [
    {
      id: `pay-init-${order.id}`,
      status,
      amountInr:
        order.paymentDetails?.collectedAmountInr && order.paymentDetails.collectedAmountInr > 0
          ? order.paymentDetails.collectedAmountInr
          : order.grandTotalInr,
      timestamp: order.createdAt,
      collectionDate: order.paymentDetails?.collectionDate,
      adminName: order.paymentDetails?.confirmedByAdminName,
      adminEmail: order.paymentDetails?.confirmedByAdminEmail,
      note:
        order.paymentDetails?.note ||
        (status === 'Paid'
          ? 'Initial order payment recorded.'
          : 'Initial COD payment record awaiting collection.'),
    },
  ];
}

function notifyAll(): void {
  storeEvents.emit('customers');
  storeEvents.emit('orders');
  storeEvents.emit('activity');
}

export class LocalDeleteManagementService implements IDeleteManagementService {
  async listActivePayments(): Promise<AdminPaymentRecord[]> {
    if (!getAdminBearerToken()) return [];
    await ensureServerHydrated();
    const orders = getLiveStore().orders.filter((o) => !o.deletedAt);
    const records: AdminPaymentRecord[] = [];
    for (const order of orders) {
      const entries = ensurePaymentEntries(order).filter((p) => !p.deletedAt);
      const ref =
        order.paymentReference || `TXN-${order.orderNumber.replace(/[^A-Z0-9]/g, '')}`;
      for (const entry of entries) {
        records.push({
          id: entry.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          paymentReference: ref,
          customerName: order.customer.fullName,
          customerEmail: order.customer.email,
          customerPhone: order.customer.phone,
          paymentMethod: order.paymentMethod || 'Cash on Delivery (COD)',
          status: entry.status,
          amountInr: entry.amountInr,
          orderTotalInr: order.grandTotalInr,
          collectionDate: entry.collectionDate,
          adminName: entry.adminName,
          adminEmail: entry.adminEmail,
          note: entry.note,
          timestamp: entry.timestamp,
        });
      }
    }
    return records.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  async listRecentlyDeleted(): Promise<RecentlyDeletedBundle> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const state = getLiveStore();

    const customers: DeletedCustomerRecord[] = state.registeredCustomers
      .filter((c) => Boolean(c.deletedAt))
      .map((c) => ({
        id: c.id,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        defaultCity: c.defaultCity,
        status: c.status,
        registeredAt: c.registeredAt,
        deletedAt: c.deletedAt!,
        deletedBy: c.deletedBy ?? null,
        orderCount: state.orders.filter(
          (o) =>
            o.customerAccountId === c.id ||
            (c.email && o.customer.email.toLowerCase() === c.email.toLowerCase())
        ).length,
      }))
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

    const orders: DeletedOrderRecord[] = state.orders
      .filter((o) => Boolean(o.deletedAt))
      .map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer.fullName,
        customerEmail: o.customer.email,
        customerPhone: o.customer.phone,
        grandTotalInr: o.grandTotalInr,
        fulfillmentStatus: o.fulfillmentStatus,
        paymentStatus: normalizePaymentStatus(o),
        paymentMethod: o.paymentMethod || 'Cash on Delivery (COD)',
        itemCount: o.items.reduce((sum, i) => sum + Math.max(1, i.quantity), 0),
        createdAt: o.createdAt,
        deletedAt: o.deletedAt!,
        deletedBy: o.deletedBy ?? null,
      }))
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

    const payments: DeletedPaymentRecord[] = [];
    for (const order of state.orders) {
      const entries = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
      for (const entry of entries) {
        if (!entry.deletedAt) continue;
        payments.push({
          id: entry.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customer.fullName,
          customerEmail: order.customer.email,
          customerPhone: order.customer.phone,
          paymentMethod: order.paymentMethod || 'Cash on Delivery (COD)',
          status: entry.status,
          amountInr: entry.amountInr,
          note: entry.note ?? null,
          recordedAt: entry.timestamp,
          deletedAt: entry.deletedAt,
          deletedBy: entry.deletedBy ?? null,
          parentOrderDeleted: Boolean(order.deletedAt),
        });
      }
    }
    payments.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

    return { customers, orders, payments };
  }

  async softDeleteCustomer(customerId: string): Promise<void> {
    const adminEmail = requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().registeredCustomers;
    const idx = list.findIndex((c) => c.id === customerId);
    if (idx < 0) throw new Error('Customer record not found.');
    if (list[idx].deletedAt) throw new Error('This customer is already in Recently Deleted.');
    const now = new Date().toISOString();
    const next = [...list];
    next[idx] = { ...list[idx], deletedAt: now, deletedBy: adminEmail, updatedAt: now };
    await saveAdminCollection('registeredCustomers', next, 'customers');
    notifyAll();
  }

  async restoreCustomer(customerId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().registeredCustomers;
    const idx = list.findIndex((c) => c.id === customerId);
    if (idx < 0) throw new Error('Deleted customer record not found.');
    if (!list[idx].deletedAt) throw new Error('This customer is already active.');
    const now = new Date().toISOString();
    const next = [...list];
    next[idx] = { ...list[idx], deletedAt: null, deletedBy: null, updatedAt: now };
    await saveAdminCollection('registeredCustomers', next, 'customers');
    notifyAll();
  }

  async permanentDeleteCustomer(customerId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().registeredCustomers;
    const target = list.find((c) => c.id === customerId);
    if (!target) throw new Error('Deleted customer record not found.');
    if (!target.deletedAt) {
      throw new Error('Customer must be moved to Recently Deleted before permanent deletion.');
    }
    const next = list.filter((c) => c.id !== customerId);
    await saveAdminCollection('registeredCustomers', next, 'customers');
    notifyAll();
  }

  async softDeleteOrder(orderId: string): Promise<void> {
    const adminEmail = requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    const idx = list.findIndex((o) => o.id === orderId);
    if (idx < 0) throw new Error('Order record not found.');
    if (list[idx].deletedAt) throw new Error('This order is already in Recently Deleted.');
    const now = new Date().toISOString();
    const next = [...list];
    next[idx] = { ...list[idx], deletedAt: now, deletedBy: adminEmail, updatedAt: now };
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }

  async restoreOrder(orderId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    const idx = list.findIndex((o) => o.id === orderId);
    if (idx < 0) throw new Error('Deleted order record not found.');
    if (!list[idx].deletedAt) throw new Error('This order is already active.');
    const now = new Date().toISOString();
    const next = [...list];
    next[idx] = { ...list[idx], deletedAt: null, deletedBy: null, updatedAt: now };
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }

  async permanentDeleteOrder(orderId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    const target = list.find((o) => o.id === orderId);
    if (!target) throw new Error('Deleted order record not found.');
    if (!target.deletedAt) {
      throw new Error('Order must be moved to Recently Deleted before permanent deletion.');
    }
    const next = list.filter((o) => o.id !== orderId);
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }

  async softDeletePayment(paymentId: string): Promise<void> {
    const adminEmail = requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    const now = new Date().toISOString();
    let found = false;

    const next = list.map((order) => {
      const entries = ensurePaymentEntries(order);
      const matchIdx = entries.findIndex((p) => p.id === paymentId);
      if (matchIdx < 0) return order;
      if (entries[matchIdx].deletedAt) {
        throw new Error('This payment record is already in Recently Deleted.');
      }
      found = true;
      const updatedEntries = [...entries];
      updatedEntries[matchIdx] = {
        ...entries[matchIdx],
        deletedAt: now,
        deletedBy: adminEmail,
      };
      // Strictly preserves order.paymentStatus and order.paymentDetails unchanged
      return { ...order, paymentHistory: updatedEntries };
    });

    if (!found) throw new Error('Payment record not found.');
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }

  async restorePayment(paymentId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    let found = false;

    const next = list.map((order) => {
      const entries = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
      const matchIdx = entries.findIndex((p) => p.id === paymentId);
      if (matchIdx < 0) return order;
      if (!entries[matchIdx].deletedAt) {
        throw new Error('This payment record is already active.');
      }
      found = true;
      const updatedEntries = [...entries];
      updatedEntries[matchIdx] = {
        ...entries[matchIdx],
        deletedAt: null,
        deletedBy: null,
      };
      return { ...order, paymentHistory: updatedEntries };
    });

    if (!found) throw new Error('Deleted payment record not found.');
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }

  async permanentDeletePayment(paymentId: string): Promise<void> {
    requireLocalAdminEmail();
    await ensureServerHydrated();
    const list = getLiveStore().orders;
    let found = false;

    const next = list.map((order) => {
      const entries = Array.isArray(order.paymentHistory) ? order.paymentHistory : [];
      const target = entries.find((p) => p.id === paymentId);
      if (!target) return order;
      if (!target.deletedAt) {
        throw new Error('Payment record must be moved to Recently Deleted before permanent deletion.');
      }
      found = true;
      return {
        ...order,
        paymentHistory: entries.filter((p) => p.id !== paymentId),
      };
    });

    if (!found) throw new Error('Deleted payment record not found.');
    await saveAdminCollection('orders', next, 'orders');
    notifyAll();
  }
}
