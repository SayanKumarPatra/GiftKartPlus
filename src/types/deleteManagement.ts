import type { CanonicalPaymentStatus } from './order';

export interface AdminPaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  paymentMethod: string;
  status: CanonicalPaymentStatus;
  amountInr: number;
  orderTotalInr: number;
  collectionDate?: string;
  adminName?: string;
  adminEmail?: string;
  note?: string;
  timestamp: string;
}

export interface DeletedCustomerRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  defaultCity: string;
  status: 'ACTIVE' | 'BLOCKED';
  registeredAt: string;
  deletedAt: string;
  deletedBy?: string | null;
  orderCount: number;
}

export interface DeletedOrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  grandTotalInr: number;
  fulfillmentStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  itemCount: number;
  createdAt: string;
  deletedAt: string;
  deletedBy?: string | null;
}

export interface DeletedPaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  paymentMethod: string;
  status: string;
  amountInr: number;
  note?: string | null;
  recordedAt: string;
  deletedAt: string;
  deletedBy?: string | null;
  parentOrderDeleted?: boolean;
}

export interface RecentlyDeletedBundle {
  customers: DeletedCustomerRecord[];
  orders: DeletedOrderRecord[];
  payments: DeletedPaymentRecord[];
}
