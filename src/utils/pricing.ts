import type { CartItem } from '../types/cart';
import type { Product } from '../types/catalog';
import type { GiftWrapSelection } from '../types/giftWrap';
import type { DemoOrder, OrderItemSnapshot } from '../types/order';

/**
 * Single source of truth for INR pricing, discounts, and order snapshots
 * across Product Details, Cart, Checkout, Customer Orders, Admin Orders,
 * Order Confirmation, Receipt Preview Modal, and PDF / Printable Invoices.
 */

export interface ItemPricingBreakdown {
  originalUnitPriceInr: number;
  sellingUnitPriceInr: number;
  unitDiscountInr: number;
  discountPercent: number;
  quantity: number;
  lineOriginalTotalInr: number;
  lineSellingTotalInr: number;
  lineDiscountInr: number;
  hasDiscount: boolean;
}

export interface CartItemWithPricing {
  item: CartItem;
  pricing: ItemPricingBreakdown;
}

export interface CartPricingBreakdown {
  itemCount: number;
  originalSubtotalInr: number;
  sellingSubtotalInr: number;
  productDiscountInr: number;
  productDiscountPercent: number;
  couponDiscountInr: number;
  totalDiscountInr: number;
  totalDiscountPercent: number;
  giftWrapChargeInr: number;
  deliveryChargeInr: number;
  grandTotalInr: number;
  hasProductDiscount: boolean;
  hasCouponDiscount: boolean;
  hasAnyDiscount: boolean;
  itemsWithPricing: CartItemWithPricing[];
}

export interface OrderItemPricingBreakdown extends ItemPricingBreakdown {
  item: OrderItemSnapshot;
}

export interface OrderPricingBreakdown {
  itemCount: number;
  originalSubtotalInr: number;
  sellingSubtotalInr: number;
  productDiscountInr: number;
  productDiscountPercent: number;
  couponDiscountInr: number;
  totalDiscountInr: number;
  totalDiscountPercent: number;
  giftWrapChargeInr: number;
  deliveryChargeInr: number;
  grandTotalInr: number;
  hasProductDiscount: boolean;
  hasCouponDiscount: boolean;
  hasAnyDiscount: boolean;
  hasOriginalPriceSnapshot: boolean;
  items: OrderItemPricingBreakdown[];
}

export interface OrderPricingSnapshotItemPayload {
  productId: string;
  originalUnitPriceInr: number;
  sellingUnitPriceInr: number;
  discountPercent: number;
  discountAmountInr: number;
}

export interface OrderPricingSnapshotPayload {
  version: 1;
  originalSubtotalInr: number;
  productDiscountInr: number;
  couponDiscountInr: number;
  items: OrderPricingSnapshotItemPayload[];
}

export function roundInr(value: number | null | undefined): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

export function calculateDiscountPercent(
  originalPriceInr: number | null | undefined,
  sellingPriceInr: number | null | undefined,
): number {
  const original = roundInr(originalPriceInr);
  const selling = roundInr(sellingPriceInr);
  if (original <= 0 || original <= selling) return 0;
  return Math.round(((original - selling) / original) * 100);
}

export function calculateItemPricing(params: {
  sellingUnitPriceInr: number;
  originalUnitPriceInr?: number | null;
  quantity?: number;
}): ItemPricingBreakdown {
  const quantity = Math.max(1, Math.round(Number(params.quantity) || 1));
  const sellingUnitPriceInr = roundInr(params.sellingUnitPriceInr);
  const candidateOriginal = roundInr(params.originalUnitPriceInr);
  const originalUnitPriceInr =
    candidateOriginal > sellingUnitPriceInr
      ? candidateOriginal
      : sellingUnitPriceInr;
  const unitDiscountInr = Math.max(0, originalUnitPriceInr - sellingUnitPriceInr);
  const discountPercent = calculateDiscountPercent(
    originalUnitPriceInr,
    sellingUnitPriceInr,
  );
  const lineOriginalTotalInr = originalUnitPriceInr * quantity;
  const lineSellingTotalInr = sellingUnitPriceInr * quantity;
  const lineDiscountInr = Math.max(0, lineOriginalTotalInr - lineSellingTotalInr);

  return {
    originalUnitPriceInr,
    sellingUnitPriceInr,
    unitDiscountInr,
    discountPercent,
    quantity,
    lineOriginalTotalInr,
    lineSellingTotalInr,
    lineDiscountInr,
    hasDiscount: unitDiscountInr > 0,
  };
}

export function calculateCartPricing(params: {
  items: CartItem[];
  productById?: Map<string, Product>;
  couponDiscountInr?: number;
  giftWrapChargeInr?: number;
  deliveryChargeInr?: number;
}): CartPricingBreakdown {
  const itemsWithPricing: CartItemWithPricing[] = params.items.map((item) => {
    const product = params.productById?.get(item.productId);
    const sellingUnitPriceInr = roundInr(
      product ? product.priceInr : item.unitPriceInr,
    );
    const originalUnitPriceInr = roundInr(
      product?.compareAtPriceInr ?? item.compareAtPriceInr ?? sellingUnitPriceInr,
    );
    const pricing = calculateItemPricing({
      sellingUnitPriceInr,
      originalUnitPriceInr,
      quantity: item.quantity,
    });
    return { item, pricing };
  });

  const itemCount = itemsWithPricing.reduce(
    (sum, entry) => sum + entry.pricing.quantity,
    0,
  );
  const originalSubtotalInr = itemsWithPricing.reduce(
    (sum, entry) => sum + entry.pricing.lineOriginalTotalInr,
    0,
  );
  const sellingSubtotalInr = itemsWithPricing.reduce(
    (sum, entry) => sum + entry.pricing.lineSellingTotalInr,
    0,
  );
  const productDiscountInr = Math.max(0, originalSubtotalInr - sellingSubtotalInr);
  const productDiscountPercent = calculateDiscountPercent(
    originalSubtotalInr,
    sellingSubtotalInr,
  );
  const couponDiscountInr = Math.min(
    sellingSubtotalInr,
    roundInr(params.couponDiscountInr),
  );
  const totalDiscountInr = productDiscountInr + couponDiscountInr;
  const effectiveAfterDiscounts = Math.max(
    0,
    sellingSubtotalInr - couponDiscountInr,
  );
  const totalDiscountPercent = calculateDiscountPercent(
    originalSubtotalInr,
    effectiveAfterDiscounts,
  );
  const giftWrapChargeInr = roundInr(params.giftWrapChargeInr);
  const deliveryChargeInr = roundInr(params.deliveryChargeInr);
  // Selling subtotal already reflects product discount; never subtract productDiscountInr twice.
  const grandTotalInr =
    effectiveAfterDiscounts + giftWrapChargeInr + deliveryChargeInr;

  return {
    itemCount,
    originalSubtotalInr,
    sellingSubtotalInr,
    productDiscountInr,
    productDiscountPercent,
    couponDiscountInr,
    totalDiscountInr,
    totalDiscountPercent,
    giftWrapChargeInr,
    deliveryChargeInr,
    grandTotalInr,
    hasProductDiscount: productDiscountInr > 0,
    hasCouponDiscount: couponDiscountInr > 0,
    hasAnyDiscount: totalDiscountInr > 0,
    itemsWithPricing,
  };
}

export function calculateOrderPricing(order: DemoOrder): OrderPricingBreakdown {
  const items: OrderItemPricingBreakdown[] = (order.items || []).map((item) => {
    const sellingUnitPriceInr = roundInr(item.unitPriceInrSnapshot);
    const explicitOriginal = roundInr(item.originalUnitPriceInrSnapshot);
    const pricing = calculateItemPricing({
      sellingUnitPriceInr,
      originalUnitPriceInr:
        explicitOriginal > sellingUnitPriceInr
          ? explicitOriginal
          : sellingUnitPriceInr,
      quantity: item.quantity,
    });
    // Preserve exact snapshotted lineTotalInr for legacy/special orders if it differs.
    const storedLineTotal = roundInr(item.lineTotalInr);
    const lineSellingTotalInr =
      storedLineTotal > 0 ? storedLineTotal : pricing.lineSellingTotalInr;
    const lineOriginalTotalInr = Math.max(
      pricing.lineOriginalTotalInr,
      lineSellingTotalInr,
    );
    const lineDiscountInr = Math.max(0, lineOriginalTotalInr - lineSellingTotalInr);
    const discountPercent =
      item.discountPercentSnapshot && item.discountPercentSnapshot > 0
        ? Math.round(item.discountPercentSnapshot)
        : calculateDiscountPercent(lineOriginalTotalInr, lineSellingTotalInr);

    return {
      ...pricing,
      lineOriginalTotalInr,
      lineSellingTotalInr,
      lineDiscountInr,
      discountPercent,
      hasDiscount: lineDiscountInr > 0,
      item,
    };
  });

  const itemCount = items.reduce((sum, entry) => sum + entry.quantity, 0);
  const itemsOriginalSum = items.reduce(
    (sum, entry) => sum + entry.lineOriginalTotalInr,
    0,
  );
  const itemsSellingSum = items.reduce(
    (sum, entry) => sum + entry.lineSellingTotalInr,
    0,
  );

  const sellingSubtotalInr =
    roundInr(order.subtotalInr) > 0 ? roundInr(order.subtotalInr) : itemsSellingSum;

  const hasItemOriginalSnapshot = items.some(
    (entry) =>
      roundInr(entry.item.originalUnitPriceInrSnapshot) >
      roundInr(entry.item.unitPriceInrSnapshot),
  );
  const explicitOriginalSubtotal = roundInr(order.originalSubtotalInr);
  const explicitProductDiscount = roundInr(order.productDiscountInr);

  // Determine original subtotal without ever altering legacy orders that lack an MRP snapshot.
  let originalSubtotalInr = sellingSubtotalInr;
  let hasOriginalPriceSnapshot = false;

  if (explicitOriginalSubtotal > sellingSubtotalInr) {
    originalSubtotalInr = explicitOriginalSubtotal;
    hasOriginalPriceSnapshot = true;
  } else if (hasItemOriginalSnapshot && itemsOriginalSum > sellingSubtotalInr) {
    originalSubtotalInr = itemsOriginalSum;
    hasOriginalPriceSnapshot = true;
  } else if (explicitProductDiscount > 0) {
    originalSubtotalInr = sellingSubtotalInr + explicitProductDiscount;
    hasOriginalPriceSnapshot = true;
  }

  const productDiscountInr = hasOriginalPriceSnapshot
    ? Math.max(0, originalSubtotalInr - sellingSubtotalInr)
    : 0;
  const productDiscountPercent = calculateDiscountPercent(
    originalSubtotalInr,
    sellingSubtotalInr,
  );

  // order.discountInr is the coupon discount in GiftKart's schema (preserving legacy orders).
  const couponDiscountInr =
    order.couponDiscountInr !== undefined
      ? roundInr(order.couponDiscountInr)
      : roundInr(order.discountInr);

  const totalDiscountInr = productDiscountInr + couponDiscountInr;
  const effectiveAfterDiscounts = Math.max(
    0,
    sellingSubtotalInr - couponDiscountInr,
  );
  const totalDiscountPercent = calculateDiscountPercent(
    originalSubtotalInr,
    effectiveAfterDiscounts,
  );

  const giftWrapChargeInr = order.giftWrap?.enabled
    ? roundInr(order.giftWrap.chargeInrSnapshot)
    : 0;
  const deliveryChargeInr = roundInr(order.deliveryChargeInr);
  // Always respect the persisted grandTotalInr snapshot so legacy orders never drift.
  const grandTotalInr = roundInr(order.grandTotalInr);

  return {
    itemCount,
    originalSubtotalInr,
    sellingSubtotalInr,
    productDiscountInr,
    productDiscountPercent,
    couponDiscountInr,
    totalDiscountInr,
    totalDiscountPercent,
    giftWrapChargeInr,
    deliveryChargeInr,
    grandTotalInr,
    hasProductDiscount: productDiscountInr > 0,
    hasCouponDiscount: couponDiscountInr > 0,
    hasAnyDiscount: totalDiscountInr > 0,
    hasOriginalPriceSnapshot,
    items,
  };
}

export function buildOrderPricingSnapshotPayload(params: {
  items: OrderItemSnapshot[];
  originalSubtotalInr?: number;
  productDiscountInr?: number;
  couponDiscountInr?: number;
}): OrderPricingSnapshotPayload {
  const mappedItems: OrderPricingSnapshotItemPayload[] = params.items.map((item) => {
    const pricing = calculateItemPricing({
      sellingUnitPriceInr: item.unitPriceInrSnapshot,
      originalUnitPriceInr: item.originalUnitPriceInrSnapshot,
      quantity: item.quantity,
    });
    return {
      productId: item.productId,
      originalUnitPriceInr: pricing.originalUnitPriceInr,
      sellingUnitPriceInr: pricing.sellingUnitPriceInr,
      discountPercent: pricing.discountPercent,
      discountAmountInr: pricing.lineDiscountInr,
    };
  });

  const computedOriginalSubtotal = mappedItems.reduce(
    (sum, entry, idx) =>
      sum + entry.originalUnitPriceInr * Math.max(1, params.items[idx]?.quantity || 1),
    0,
  );
  const computedSellingSubtotal = mappedItems.reduce(
    (sum, entry, idx) =>
      sum + entry.sellingUnitPriceInr * Math.max(1, params.items[idx]?.quantity || 1),
    0,
  );

  const originalSubtotalInr = Math.max(
    computedOriginalSubtotal,
    roundInr(params.originalSubtotalInr),
  );
  const productDiscountInr =
    params.productDiscountInr !== undefined
      ? roundInr(params.productDiscountInr)
      : Math.max(0, originalSubtotalInr - computedSellingSubtotal);

  return {
    version: 1,
    originalSubtotalInr,
    productDiscountInr,
    couponDiscountInr: roundInr(params.couponDiscountInr),
    items: mappedItems,
  };
}

export function extractOrderPricingSnapshotFromGiftWrap(
  rawGiftWrap: unknown,
): {
  cleanGiftWrap?: GiftWrapSelection;
  pricingSnapshot?: OrderPricingSnapshotPayload;
} {
  if (!rawGiftWrap || typeof rawGiftWrap !== 'object') {
    return { cleanGiftWrap: undefined, pricingSnapshot: undefined };
  }

  const record = rawGiftWrap as Record<string, unknown>;
  const rawSnapshot = record.pricingSnapshot;
  let pricingSnapshot: OrderPricingSnapshotPayload | undefined;

  if (rawSnapshot && typeof rawSnapshot === 'object') {
    const snap = rawSnapshot as Record<string, unknown>;
    const rawItems = Array.isArray(snap.items) ? snap.items : [];
    const items: OrderPricingSnapshotItemPayload[] = rawItems
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
      .map((entry) => ({
        productId: String(entry.productId || ''),
        originalUnitPriceInr: roundInr(Number(entry.originalUnitPriceInr)),
        sellingUnitPriceInr: roundInr(Number(entry.sellingUnitPriceInr)),
        discountPercent: Math.max(0, Math.round(Number(entry.discountPercent) || 0)),
        discountAmountInr: roundInr(Number(entry.discountAmountInr)),
      }));

    pricingSnapshot = {
      version: 1,
      originalSubtotalInr: roundInr(Number(snap.originalSubtotalInr)),
      productDiscountInr: roundInr(Number(snap.productDiscountInr)),
      couponDiscountInr: roundInr(Number(snap.couponDiscountInr)),
      items,
    };
  }

  const enabled = Boolean(record.enabled);
  const cleanGiftWrap: GiftWrapSelection = {
    enabled,
    styleId: typeof record.styleId === 'string' ? record.styleId : null,
    styleNameSnapshot: String(record.styleNameSnapshot ?? ''),
    chargeInrSnapshot: roundInr(Number(record.chargeInrSnapshot)),
    recipientName: String(record.recipientName ?? ''),
    giftMessage: String(record.giftMessage ?? ''),
  };

  return { cleanGiftWrap, pricingSnapshot };
}
