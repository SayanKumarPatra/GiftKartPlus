import type {
  AdminActivityLog,
  AdminDemoSession,
  AdminPaymentRecord,
  AdminSignInInput,
  Category,
  ConfirmOrderPaymentInput,
  Coupon,
  CreateDemoOrderInput,
  CustomerAccountStatus,
  CustomerDemoAccount,
  CustomerPasswordSignInInput,
  CustomerProfileUpdateInput,
  CustomerSignInInput,
  CustomerSignUpInput,
  CustomerSignUpResult,
  DeliveryZone,
  DemoOrder,
  GiftWrapConfig,
  GiftWrapStyle,
  OrderFulfillmentStatus,
  OrderNotificationRecord,
  PaymentRecordStatus,
  Product,
  ProductFilterParams,
  RecentlyDeletedBundle,
  RegisteredCustomer,
  RequestOrderAddressChangeInput,
  StoreNotification,
  StoreSettings,
  Subcategory,
  UpdateOrderStatusInput,
} from '../../types';

export interface ICatalogService {
  getCategories(includeInactive?: boolean): Promise<Category[]>;
  getCategoryBySlug(slug: string): Promise<Category | null>;
  saveCategory(category: Category): Promise<Category>;
  deleteCategory(categoryId: string, fallbackCategoryId?: string): Promise<void>;
  saveSubcategory(categoryId: string, subcategory: Subcategory): Promise<Category>;
  deleteSubcategory(categoryId: string, subcategoryId: string): Promise<Category>;

  getProducts(filters?: ProductFilterParams): Promise<Product[]>;
  getProductBySlug(slug: string): Promise<Product | null>;
  getProductById(id: string): Promise<Product | null>;
  saveProduct(
    product: Omit<Product, 'createdAt' | 'updatedAt'> &
      Partial<Pick<Product, 'createdAt' | 'updatedAt'>>
  ): Promise<Product>;
  assignProductsToCategory(categoryId: string, productIds: string[]): Promise<void>;
  deleteProduct(productId: string): Promise<void>;
}

export interface IGiftWrapService {
  getConfig(): Promise<GiftWrapConfig>;
  setGloballyEnabled(enabled: boolean): Promise<GiftWrapConfig>;
  upsertStyle(style: GiftWrapStyle): Promise<GiftWrapConfig>;
  deleteStyle(styleId: string): Promise<GiftWrapConfig>;
}

export interface OrderStatusUpdateResult {
  order: DemoOrder;
  notificationSent: boolean;
  duplicateSkipped: boolean;
  notification?: OrderNotificationRecord | null;
}

export interface OrderPaymentUpdateResult {
  order: DemoOrder;
  notificationSent: boolean;
}

export type AdminOrderFilterTabKey =
  | 'All Orders'
  | 'New Orders'
  | 'Processing'
  | 'Shipped'
  | 'Delivery'
  | 'Cancelled';

export type AdminOrderDateRangeKey = 'ALL' | 'TODAY' | '7D' | '30D';
export type AdminOrderPaymentFilterKey = 'ALL' | 'PAID' | 'UNPAID' | 'FAILED' | 'REFUNDED';

export interface AdminOrderQueryParams {
  page: number;
  pageSize: number;
  statusTab?: AdminOrderFilterTabKey;
  dateRange?: AdminOrderDateRangeKey;
  paymentFilter?: AdminOrderPaymentFilterKey;
  searchQuery?: string;
}

export interface PaginatedOrdersResult {
  items: DemoOrder[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  tabCounts: Record<AdminOrderFilterTabKey, number>;
}

export interface AdminOrderBadgeSummary {
  pendingOrdersCount: number;
  pendingAddressChangeCount: number;
}

export interface IOrderService {
  listOrders(): Promise<DemoOrder[]>;
  listOrdersPaginated(params: AdminOrderQueryParams): Promise<PaginatedOrdersResult>;
  getOrderById(orderId: string): Promise<DemoOrder | null>;
  getAdminOrderBadgeSummary(): Promise<AdminOrderBadgeSummary>;
  getOrderByNumber(orderNumber: string): Promise<DemoOrder | null>;
  getOrdersByCustomerAccount(customerAccountId?: string, email?: string): Promise<DemoOrder[]>;
  getCustomerOrderNotifications(
    customerAccountId?: string,
    email?: string
  ): Promise<OrderNotificationRecord[]>;
  createDemoOrder(input: CreateDemoOrderInput): Promise<DemoOrder>;
  updateOrderStatus(
    orderId: string,
    nextStatus: OrderFulfillmentStatus,
    note?: string
  ): Promise<DemoOrder>;
  updateOrderStatusDetailed(
    orderId: string,
    input: UpdateOrderStatusInput
  ): Promise<OrderStatusUpdateResult>;
  updatePaymentStatus(
    orderId: string,
    paymentStatus: PaymentRecordStatus,
    note?: string
  ): Promise<DemoOrder>;
  confirmOrderPayment(
    orderId: string,
    input: ConfirmOrderPaymentInput
  ): Promise<OrderPaymentUpdateResult>;
  cancelOrderByCustomer(orderId: string, reason?: string): Promise<DemoOrder>;
  requestOrderAddressChange(
    orderId: string,
    input: RequestOrderAddressChangeInput
  ): Promise<DemoOrder>;
  resolveOrderAddressChange(
    orderId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string
  ): Promise<DemoOrder>;
  adminUpdateOrderDeliveryAddress(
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
  ): Promise<DemoOrder>;
}

export interface CouponValidationResult {
  valid: boolean;
  coupon?: Coupon;
  discountInr: number;
  message: string;
}

export interface IPromotionService {
  listCoupons(): Promise<Coupon[]>;
  validateCoupon(code: string, subtotalInr: number): Promise<CouponValidationResult>;
  upsertCoupon(coupon: Coupon): Promise<Coupon>;
  deleteCoupon(couponId: string): Promise<void>;
}

export interface IStoreSettingsService {
  getSettings(): Promise<StoreSettings>;
  updateSettings(settings: StoreSettings): Promise<StoreSettings>;
  upsertDeliveryZone(zone: DeliveryZone): Promise<StoreSettings>;
  deleteDeliveryZone(zoneId: string): Promise<StoreSettings>;
}

export interface INotificationService {
  listNotifications(includeInactive?: boolean): Promise<StoreNotification[]>;
  saveNotification(
    input: Omit<StoreNotification, 'createdAt' | 'updatedAt'> &
      Partial<Pick<StoreNotification, 'createdAt' | 'updatedAt'>>
  ): Promise<StoreNotification>;
  toggleNotification(id: string, isActive: boolean): Promise<StoreNotification | null>;
  deleteNotification(id: string): Promise<void>;
}

/**
 * Replaceable Customer Directory interface ready for future Supabase wiring.
 */
export interface ICustomerDirectoryService {
  listCustomers(): Promise<RegisteredCustomer[]>;
  getCustomerById(customerId: string): Promise<RegisteredCustomer | null>;
  getCustomerByEmail(email: string): Promise<RegisteredCustomer | null>;
  upsertCustomer(input: {
    id?: string;
    fullName: string;
    email: string;
    phone: string;
    defaultCity?: string;
  }): Promise<RegisteredCustomer>;
  setCustomerStatus(
    customerId: string,
    status: CustomerAccountStatus
  ): Promise<RegisteredCustomer>;
}

/**
 * Replaceable Customer Authentication interface.
 * Future phase will swap in SupabaseAuthCustomerAdapter without UI changes.
 */
export interface ICustomerAuthService {
  readonly isDemoImplementation: boolean;
  readonly providerLabel: string;
  getCurrentAccount(): Promise<CustomerDemoAccount | null>;
  refreshCurrentAccount(): Promise<CustomerDemoAccount | null>;
  signUp(input: CustomerSignUpInput): Promise<CustomerSignUpResult>;
  signInWithPassword(input: CustomerPasswordSignInInput): Promise<CustomerDemoAccount>;
  signInWithGoogle(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  sendEmailVerificationMagicLink(redirectPath?: string): Promise<void>;
  updateProfile(input: CustomerProfileUpdateInput): Promise<CustomerDemoAccount>;
  signInDemo(input: CustomerSignInInput): Promise<CustomerDemoAccount>;
  signOut(): Promise<void>;
}

/**
 * Replaceable Single Admin Authentication interface.
 * Never hardcodes credentials; verifies salted SHA-256 hash locally and is ready for Supabase Auth.
 */
export interface IAdminAuthService {
  readonly isDemoImplementation: boolean;
  readonly providerLabel: string;
  readonly securityDisclaimer: string;
  readonly authorizedEmail: string;
  isPasscodeConfigured(): Promise<boolean>;
  setupPasscode(input: AdminSignInInput & { displayName?: string }): Promise<AdminDemoSession>;
  getSession(): Promise<AdminDemoSession | null>;
  signIn(input: AdminSignInInput): Promise<AdminDemoSession>;
  changePasscode(currentPasscode: string, nextPasscode: string): Promise<void>;
  updateProfile(displayName: string): Promise<AdminDemoSession>;
  getActivityLogs(): Promise<AdminActivityLog[]>;
  logActivity(action: string, target: string): Promise<void>;
  clearActivityLogs(): Promise<void>;
  signOut(): Promise<void>;
}

export interface PaymentGatewayDescriptor {
  provider: 'CASHFREE';
  connected: false;
  statusCode: 'INTEGRATION_READY_NOT_CONNECTED';
  statusLabel: 'Integration Ready — Not Connected';
  description: string;
}

export interface CashfreeSessionRequest {
  orderNumber: string;
  amountInr: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
}

export interface CashfreeSessionResponse {
  paymentSessionId: string;
  cfOrderId: string;
}

export interface IPaymentGatewayService {
  getDescriptor(): PaymentGatewayDescriptor;
  createPaymentSession(request: CashfreeSessionRequest): Promise<CashfreeSessionResponse>;
  verifyPaymentStatus(orderNumber: string): Promise<{ verified: false; reason: string }>;
}

export interface IDeleteManagementService {
  listActivePayments(): Promise<AdminPaymentRecord[]>;
  listRecentlyDeleted(): Promise<RecentlyDeletedBundle>;
  softDeleteCustomer(customerId: string): Promise<void>;
  restoreCustomer(customerId: string): Promise<void>;
  permanentDeleteCustomer(customerId: string): Promise<void>;
  softDeleteOrder(orderId: string): Promise<void>;
  restoreOrder(orderId: string): Promise<void>;
  permanentDeleteOrder(orderId: string): Promise<void>;
  softDeletePayment(paymentId: string): Promise<void>;
  restorePayment(paymentId: string): Promise<void>;
  permanentDeletePayment(paymentId: string): Promise<void>;
}

export interface MobileAnimationUploadProgress {
  phase: 'VALIDATING' | 'UPLOADING_POSTER' | 'UPLOADING_MEDIA' | 'SAVING_METADATA' | 'PUBLISHING';
  percent: number;
  label: string;
}

export interface MobileAnimationListResult {
  items: import('../../types').MobileAnimationBanner[];
  migrationRequired: boolean;
}

export interface IMobileAnimationService {
  getPublishedAnimation(): Promise<import('../../types').MobileAnimationBanner | null>;
  listAllAnimations(): Promise<MobileAnimationListResult>;
  uploadAndPublishAnimation(
    validated: import('../../utils/animationValidation').ValidatedAnimationFile,
    onProgress?: (progress: MobileAnimationUploadProgress) => void
  ): Promise<import('../../types').MobileAnimationBanner>;
  publishExistingAnimation(animationId: string): Promise<import('../../types').MobileAnimationBanner>;
  rollbackToBackup(backupId?: string): Promise<import('../../types').MobileAnimationBanner>;
  disableAnimation(animationId: string): Promise<import('../../types').MobileAnimationBanner>;
  removeAnimation(animationId: string): Promise<void>;
}
