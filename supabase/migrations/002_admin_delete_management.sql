-- ============================================================================
-- GIFTKART — ADMIN DELETE MANAGEMENT & RECENTLY DELETED (SOFT DELETE + RESTORE + SECURE PERMANENT DELETE)
-- Target Project: ozopjebyoakjjvdsawzl
-- Migration: 002_admin_delete_management.sql
--
-- Guarantees:
--   • Preserves ALL existing tables, columns, rows, and foreign-key relationships
--   • Soft deletes Customers, Orders, and Payment Records in-place using deleted_at / deleted_by
--     so Original Record IDs, Order Items, Status History, and Relationships stay 100% intact
--   • Customer Delete NEVER deletes or corrupts Order History or Payment History
--   • Payment Delete NEVER alters the parent Order's Payment Status or other Payment Records
--   • Order Permanent Delete atomically removes ONLY that order & its cascade children
--   • Strict Admin-Only security via RLS + SECURITY DEFINER RPCs checking is_giftkart_admin()
--   • Prevents duplicate delete, duplicate restore, self-deletion of active admin, and partial failures
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ADD SOFT-DELETE COLUMNS & PARTIAL INDEXES TO EXISTING TABLES (IDEMPOTENT)
-- ----------------------------------------------------------------------------
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by TEXT DEFAULT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by TEXT DEFAULT NULL;

ALTER TABLE public.order_payments
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_customers_active
  ON public.customers (registered_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_customers_deleted_at
  ON public.customers (deleted_at DESC)
  WHERE deleted_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_active
  ON public.orders (created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_deleted_at
  ON public.orders (deleted_at DESC)
  WHERE deleted_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_order_payments_active
  ON public.order_payments (timestamp DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_order_payments_deleted_at
  ON public.order_payments (deleted_at DESC)
  WHERE deleted_at IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. NON-DESTRUCTIVE BACKFILL OF INITIAL PAYMENT RECORDS FOR EXISTING ORDERS
--    Ensures every existing order has a real, independently manageable record
--    in public.order_payments without duplicating orders that already have one.
-- ----------------------------------------------------------------------------
INSERT INTO public.order_payments (
  id,
  order_id,
  status,
  amount_inr,
  collection_date,
  admin_name,
  admin_email,
  note,
  timestamp
)
SELECT
  'pay-init-' || o.id,
  o.id,
  CASE
    WHEN UPPER(COALESCE(o.payment_status, '')) IN ('PAID', 'SUCCESS')
      OR COALESCE(o.payment_details ->> 'status', '') = 'Paid' THEN 'Paid'
    WHEN COALESCE(o.payment_details ->> 'status', '') = 'Payment Collected'
      OR UPPER(COALESCE(o.payment_status, '')) = 'PAYMENT_COLLECTED' THEN 'Payment Collected'
    WHEN COALESCE(o.payment_details ->> 'status', '') = 'Refunded'
      OR UPPER(COALESCE(o.payment_status, '')) = 'REFUNDED' THEN 'Refunded'
    ELSE 'Unpaid'
  END,
  CASE
    WHEN NULLIF(TRIM(COALESCE(o.payment_details ->> 'collectedAmountInr', '')), '') ~ '^[0-9]+(\.[0-9]+)?$'
      AND (o.payment_details ->> 'collectedAmountInr')::numeric > 0
      THEN (o.payment_details ->> 'collectedAmountInr')::numeric
    ELSE GREATEST(0, COALESCE(o.grand_total_inr, 0))
  END,
  CASE
    WHEN COALESCE(o.payment_details ->> 'collectionDate', '') ~ '^\d{4}-\d{2}-\d{2}'
      THEN (o.payment_details ->> 'collectionDate')::timestamptz
    WHEN UPPER(COALESCE(o.payment_status, '')) IN ('PAID', 'SUCCESS') THEN o.created_at
    ELSE NULL
  END,
  NULLIF(o.payment_details ->> 'confirmedByAdminName', ''),
  NULLIF(o.payment_details ->> 'confirmedByAdminEmail', ''),
  COALESCE(
    NULLIF(o.payment_details ->> 'note', ''),
    CASE
      WHEN UPPER(COALESCE(o.payment_status, '')) IN ('PAID', 'SUCCESS') THEN 'Initial order payment recorded.'
      ELSE 'Initial COD payment record awaiting collection.'
    END
  ),
  o.created_at
FROM public.orders o
WHERE NOT EXISTS (
  SELECT 1 FROM public.order_payments op WHERE op.order_id = o.id
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. UPDATE EXISTING STOREFRONT RPCs TO RESPECT SOFT-DELETED RECORDS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_giftkart_order(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_customer JSONB := COALESCE(payload -> 'customer', '{}'::jsonb);
  v_customer_email TEXT := LOWER(TRIM(COALESCE(v_customer ->> 'email', '')));
  v_customer_name TEXT := TRIM(COALESCE(v_customer ->> 'fullName', ''));
  v_customer_phone TEXT := TRIM(COALESCE(v_customer ->> 'phone', ''));
  v_items JSONB := COALESCE(payload -> 'items', '[]'::jsonb);
  v_gift_wrap JSONB := COALESCE(payload -> 'giftWrap', '{}'::jsonb);
  v_seq BIGINT;
  v_order_number TEXT;
  v_order_id TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_status TEXT;
  v_payment_method TEXT := COALESCE(NULLIF(TRIM(payload ->> 'paymentMethod'), ''), 'Cash on Delivery (COD)');
  v_raw_pay_status TEXT := UPPER(COALESCE(payload ->> 'paymentStatus', 'UNPAID'));
  v_is_paid BOOLEAN := v_raw_pay_status IN ('PAID', 'SUCCESS');
  v_canonical_pay TEXT := CASE WHEN v_is_paid THEN 'Paid' ELSE 'Unpaid' END;
  v_legacy_pay TEXT := CASE WHEN v_is_paid THEN 'PAID' ELSE 'UNPAID' END;
  v_subtotal NUMERIC(10, 2) := GREATEST(0, COALESCE((payload ->> 'subtotalInr')::numeric, 0));
  v_wrap_charge NUMERIC(10, 2) := CASE WHEN COALESCE((v_gift_wrap ->> 'enabled')::boolean, FALSE) THEN GREATEST(0, COALESCE((payload ->> 'giftWrapChargeInr')::numeric, 0)) ELSE 0 END;
  v_discount NUMERIC(10, 2) := GREATEST(0, COALESCE((payload ->> 'discountInr')::numeric, 0));
  v_delivery NUMERIC(10, 2) := GREATEST(0, COALESCE((payload ->> 'deliveryChargeInr')::numeric, 0));
  v_grand_total NUMERIC(10, 2) := GREATEST(0, COALESCE((payload ->> 'grandTotalInr')::numeric, 0));
  v_item JSONB;
  v_idx INTEGER := 0;
  v_notif_id TEXT;
  v_hist1_id TEXT;
  v_hist2_id TEXT;
  v_pay_id TEXT;
BEGIN
  IF v_customer_name = '' OR v_customer_phone = '' OR jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'Order requires customer name, phone, and at least one item.';
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT status INTO v_status FROM public.customers WHERE id = v_uid AND deleted_at IS NULL;
    IF v_status = 'BLOCKED' THEN
      RAISE EXCEPTION 'Your account has been restricted by the administrator and cannot place new orders.';
    END IF;
    UPDATE public.customers
    SET full_name = COALESCE(NULLIF(full_name, ''), v_customer_name),
        phone = COALESCE(NULLIF(phone, ''), v_customer_phone),
        default_city = COALESCE(NULLIF(TRIM(v_customer ->> 'city'), ''), default_city),
        updated_at = v_now
    WHERE id = v_uid AND deleted_at IS NULL;
  ELSIF v_customer_email <> '' THEN
    SELECT status INTO v_status FROM public.customers WHERE LOWER(email) = v_customer_email AND deleted_at IS NULL LIMIT 1;
    IF v_status = 'BLOCKED' THEN
      RAISE EXCEPTION 'This customer account has been restricted by the administrator.';
    END IF;
  END IF;

  v_seq := NEXTVAL('public.giftkart_order_seq');
  v_order_number := 'GK-' || EXTRACT(YEAR FROM v_now)::INT::TEXT || '-' || LPAD(v_seq::TEXT, 4, '0');
  v_order_id := 'ord-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || v_seq::TEXT;

  INSERT INTO public.orders (
    id, order_number, mode, customer_id, customer_email, customer_details, gift_wrap,
    subtotal_inr, gift_wrap_charge_inr, discount_inr, delivery_charge_inr, grand_total_inr,
    coupon_code, payment_method, payment_status, payment_reference, payment_gateway_status,
    fulfillment_status, shipping_details, payment_details, created_at, updated_at
  ) VALUES (
    v_order_id,
    v_order_number,
    'LIVE_ORDER',
    v_uid,
    v_customer_email,
    v_customer,
    jsonb_set(v_gift_wrap, '{chargeInrSnapshot}', to_jsonb(v_wrap_charge), TRUE),
    v_subtotal,
    v_wrap_charge,
    v_discount,
    v_delivery,
    v_grand_total,
    NULLIF(TRIM(COALESCE(payload ->> 'couponCode', '')), ''),
    v_payment_method,
    v_legacy_pay,
    'TXN-' || REGEXP_REPLACE(v_order_number, '[^A-Z0-9]', '', 'g'),
    'CASHFREE_NOT_CONNECTED',
    'New Order',
    '{}'::jsonb,
    jsonb_build_object(
      'status', v_canonical_pay,
      'collectedAmountInr', CASE WHEN v_is_paid THEN v_grand_total ELSE 0 END,
      'collectionDate', CASE WHEN v_is_paid THEN v_now ELSE NULL END,
      'confirmedAt', CASE WHEN v_is_paid THEN v_now ELSE NULL END,
      'note', CASE WHEN v_is_paid THEN 'Prepaid at checkout.' ELSE 'Awaiting Cash on Delivery payment collection.' END
    ),
    v_now,
    v_now
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.order_items (
      id, order_id, product_id, product_name_snapshot, product_sku_snapshot,
      unit_price_inr_snapshot, quantity, line_total_inr, selected_variants,
      personalization_details, custom_photo_file_name, image_snapshot, created_at
    ) VALUES (
      v_order_id || '-item-' || v_idx::TEXT,
      v_order_id,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.products p WHERE p.id = (v_item ->> 'productId'))
        THEN v_item ->> 'productId'
        ELSE NULL
      END,
      COALESCE(v_item ->> 'productNameSnapshot', 'Gift Item'),
      COALESCE(v_item ->> 'productSkuSnapshot', ''),
      GREATEST(0, COALESCE((v_item ->> 'unitPriceInrSnapshot')::numeric, 0)),
      GREATEST(1, COALESCE((v_item ->> 'quantity')::integer, 1)),
      GREATEST(0, COALESCE((v_item ->> 'unitPriceInrSnapshot')::numeric, 0)) * GREATEST(1, COALESCE((v_item ->> 'quantity')::integer, 1)),
      COALESCE(v_item -> 'selectedVariants', '{}'::jsonb),
      COALESCE(v_item ->> 'personalizationDetails', ''),
      v_item ->> 'customPhotoFileName',
      v_item ->> 'imageSnapshot',
      v_now
    );

    UPDATE public.products
    SET stock_count = GREATEST(0, stock_count - GREATEST(1, COALESCE((v_item ->> 'quantity')::integer, 1))),
        availability = CASE
          WHEN GREATEST(0, stock_count - GREATEST(1, COALESCE((v_item ->> 'quantity')::integer, 1))) = 0 THEN 'OUT_OF_STOCK'
          ELSE availability
        END,
        updated_at = v_now
    WHERE id = (v_item ->> 'productId');
  END LOOP;

  -- Record initial payment ledger entry in order_payments for every order
  v_pay_id := 'pay-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || v_seq::TEXT;
  INSERT INTO public.order_payments (id, order_id, status, amount_inr, collection_date, note, timestamp)
  VALUES (
    v_pay_id,
    v_order_id,
    v_canonical_pay,
    v_grand_total,
    CASE WHEN v_is_paid THEN v_now ELSE NULL END,
    CASE WHEN v_is_paid THEN 'Prepaid at checkout.' ELSE 'Initial COD payment record awaiting collection.' END,
    v_now
  );

  v_notif_id := 'notif-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || v_seq::TEXT;
  INSERT INTO public.order_notifications (
    id, order_id, order_number, customer_id, customer_email, event_key, status,
    title, message, delivery_status, triggered_by, sent_at
  ) VALUES (
    v_notif_id, v_order_id, v_order_number, v_uid, v_customer_email,
    'STATUS:New Order', 'New Order',
    'Order ' || v_order_number || ' • New Order',
    'Thank you for your order! Your GiftKart order has been placed successfully and is awaiting confirmation.',
    'DELIVERED_TO_APP', 'System', v_now
  );

  v_hist1_id := 'hist-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-1';
  v_hist2_id := 'hist-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-2';
  INSERT INTO public.order_status_history (id, order_id, event_type, status, note, updated_by, metadata_summary, timestamp)
  VALUES
    (v_hist1_id, v_order_id, 'ORDER_CREATED', 'New Order', 'Order placed by customer and received at GiftKart.', 'System', NULL, v_now),
    (v_hist2_id, v_order_id, 'NOTIFICATION_SENT', 'New Order', 'Thank you for your order! Your GiftKart order has been placed successfully and is awaiting confirmation.', 'System', 'Automatic customer notification delivered to GiftKart', v_now);

  RETURN jsonb_build_object(
    'id', v_order_id,
    'orderNumber', v_order_number
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_my_order(p_order_id TEXT, p_reason TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := LOWER(COALESCE(auth.jwt() ->> 'email', ''));
  v_order public.orders%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_reason TEXT := COALESCE(NULLIF(TRIM(p_reason), ''), 'Cancelled by customer.');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to cancel your order.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order.customer_id IS DISTINCT FROM v_uid AND LOWER(v_order.customer_email) <> v_email THEN
    RAISE EXCEPTION 'You do not have permission to cancel this order.';
  END IF;

  IF v_order.fulfillment_status NOT IN ('New Order', 'New', 'Demo Placed') THEN
    RAISE EXCEPTION 'Order cannot be cancelled once processing has started.';
  END IF;

  UPDATE public.orders
  SET fulfillment_status = 'Cancelled',
      updated_at = v_now
  WHERE id = p_order_id AND deleted_at IS NULL;

  INSERT INTO public.order_status_history (id, order_id, event_type, status, note, updated_by, timestamp)
  VALUES (
    'hist-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-cancel',
    p_order_id,
    'CUSTOMER_ACTION',
    'Cancelled',
    v_reason,
    'Customer',
    v_now
  );

  INSERT INTO public.order_notifications (
    id, order_id, order_number, customer_id, customer_email, event_key, status,
    title, message, delivery_status, triggered_by, customer_note, sent_at
  ) VALUES (
    'notif-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-cancel',
    v_order.id,
    v_order.order_number,
    v_order.customer_id,
    v_order.customer_email,
    'STATUS:Cancelled',
    'Cancelled',
    'Order ' || v_order.order_number || ' • Cancelled',
    'Your GiftKart order has been cancelled as requested.',
    'DELIVERED_TO_APP',
    'Customer',
    v_reason,
    v_now
  )
  ON CONFLICT (order_id, event_key) DO NOTHING;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.track_order_by_number(p_order_number TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_order_number, '')));
  v_order public.orders%ROWTYPE;
  v_items JSONB;
  v_history JSONB;
  v_payments JSONB;
  v_notifications JSONB;
BEGIN
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE UPPER(order_number) = v_clean
    AND deleted_at IS NULL
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(oi) ORDER BY oi.created_at ASC), '[]'::jsonb)
  INTO v_items FROM public.order_items oi WHERE oi.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(h) ORDER BY h.timestamp ASC), '[]'::jsonb)
  INTO v_history FROM public.order_status_history h WHERE h.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.timestamp DESC), '[]'::jsonb)
  INTO v_payments FROM public.order_payments p
  WHERE p.order_id = v_order.id AND p.deleted_at IS NULL;

  SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.sent_at DESC), '[]'::jsonb)
  INTO v_notifications FROM public.order_notifications n WHERE n.order_id = v_order.id;

  RETURN jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', v_items,
    'history', v_history,
    'payments', v_payments,
    'notifications', v_notifications
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. HARDEN ROW LEVEL SECURITY (RLS) FOR SOFT-DELETED VISIBILITY & ADMIN DELETE
-- ----------------------------------------------------------------------------
-- Customers: Normal users can ONLY read/update their own non-deleted profile; Admin manages all.
DROP POLICY IF EXISTS "customers_own_or_admin_select" ON public.customers;
CREATE POLICY "customers_own_or_admin_select" ON public.customers
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR (auth.uid() = id AND deleted_at IS NULL)
  );

DROP POLICY IF EXISTS "customers_own_update" ON public.customers;
CREATE POLICY "customers_own_update" ON public.customers
  FOR UPDATE USING (auth.uid() = id AND deleted_at IS NULL)
  WITH CHECK (
    auth.uid() = id
    AND deleted_at IS NULL
    AND deleted_by IS NULL
    AND status = (SELECT c.status FROM public.customers c WHERE c.id = auth.uid())
  );

DROP POLICY IF EXISTS "customers_admin_delete" ON public.customers;
CREATE POLICY "customers_admin_delete" ON public.customers
  FOR DELETE USING (public.is_giftkart_admin());

-- Orders: Normal users NEVER see soft-deleted orders; Admin manages all.
DROP POLICY IF EXISTS "orders_own_or_admin_select" ON public.orders;
CREATE POLICY "orders_own_or_admin_select" ON public.orders
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR (
      deleted_at IS NULL
      AND (
        customer_id = auth.uid()
        OR (auth.uid() IS NOT NULL AND LOWER(customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
      )
    )
  );

-- Order Items: Normal users only see items of non-deleted own orders.
DROP POLICY IF EXISTS "order_items_own_or_admin_select" ON public.order_items;
CREATE POLICY "order_items_own_or_admin_select" ON public.order_items
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.deleted_at IS NULL
        AND (
          o.customer_id = auth.uid()
          OR (auth.uid() IS NOT NULL AND LOWER(o.customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
        )
    )
  );

-- Order History: Normal users only see history of non-deleted own orders.
DROP POLICY IF EXISTS "order_history_own_or_admin_select" ON public.order_status_history;
CREATE POLICY "order_history_own_or_admin_select" ON public.order_status_history
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_status_history.order_id
        AND o.deleted_at IS NULL
        AND (
          o.customer_id = auth.uid()
          OR (auth.uid() IS NOT NULL AND LOWER(o.customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
        )
    )
  );

-- Order Payments: Normal users only see non-deleted payments of non-deleted own orders.
DROP POLICY IF EXISTS "order_payments_own_or_admin_select" ON public.order_payments;
CREATE POLICY "order_payments_own_or_admin_select" ON public.order_payments
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR (
      deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = order_payments.order_id
          AND o.deleted_at IS NULL
          AND (
            o.customer_id = auth.uid()
            OR (auth.uid() IS NOT NULL AND LOWER(o.customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
          )
      )
    )
  );

-- Order Notifications: Normal users only see notifications for non-deleted own orders.
DROP POLICY IF EXISTS "order_notifications_own_or_admin_select" ON public.order_notifications;
CREATE POLICY "order_notifications_own_or_admin_select" ON public.order_notifications
  FOR SELECT USING (
    public.is_giftkart_admin()
    OR (
      (
        customer_id = auth.uid()
        OR (auth.uid() IS NOT NULL AND LOWER(customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')))
      )
      AND EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = order_notifications.order_id
          AND o.deleted_at IS NULL
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. INTERNAL HELPER: VERIFY AUTHORIZED ADMIN & RETURN ADMIN EMAIL
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.require_giftkart_admin_email()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Forbidden: Only an authorized GiftKart administrator can perform this action.'
      USING ERRCODE = '42501';
  END IF;

  SELECT au.email INTO v_email
  FROM public.admin_users au
  WHERE au.user_id = auth.uid() AND au.is_active = TRUE
  LIMIT 1;

  RETURN COALESCE(NULLIF(TRIM(v_email), ''), 'admin.giftkart@gmail.com');
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ATOMIC ADMIN RPCs — CUSTOMERS (SOFT DELETE, RESTORE, PERMANENT DELETE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_soft_delete_customer(p_customer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_customer public.customers%ROWTYPE;
BEGIN
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_users au
    WHERE au.user_id = p_customer_id AND au.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Cannot delete the active GiftKart administrator account.';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer record not found.';
  END IF;

  IF v_customer.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'This customer is already in Recently Deleted.';
  END IF;

  UPDATE public.customers
  SET deleted_at = v_now,
      deleted_by = v_admin_email,
      updated_at = v_now
  WHERE id = p_customer_id AND deleted_at IS NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Moved Customer to Recently Deleted',
    COALESCE(NULLIF(v_customer.email, ''), v_customer.full_name),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_customer.id,
    'fullName', v_customer.full_name,
    'deletedAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_restore_customer(p_customer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_customer public.customers%ROWTYPE;
BEGIN
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required.';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted customer record not found.';
  END IF;

  IF v_customer.deleted_at IS NULL THEN
    RAISE EXCEPTION 'This customer is already active and does not need restoration.';
  END IF;

  UPDATE public.customers
  SET deleted_at = NULL,
      deleted_by = NULL,
      updated_at = v_now
  WHERE id = p_customer_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Restored Customer from Recently Deleted',
    COALESCE(NULLIF(v_customer.email, ''), v_customer.full_name),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_customer.id,
    'fullName', v_customer.full_name,
    'restoredAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_permanent_delete_customer(p_customer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_customer public.customers%ROWTYPE;
BEGIN
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_users au
    WHERE au.user_id = p_customer_id AND au.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Cannot permanently delete the active GiftKart administrator account.';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted customer record not found.';
  END IF;

  IF v_customer.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Customer must be moved to Recently Deleted before permanent deletion.';
  END IF;

  -- FK safety:
  --   orders.customer_id -> ON DELETE SET NULL (Order History & Payment History stay 100% preserved!)
  --   order_notifications.customer_id -> ON DELETE SET NULL
  --   product_reviews.customer_id -> ON DELETE SET NULL
  --   customer_addresses / wishlists / carts -> ON DELETE CASCADE (only for this deleted customer)
  DELETE FROM public.customers
  WHERE id = p_customer_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Permanently Deleted Customer',
    COALESCE(NULLIF(v_customer.email, ''), v_customer.full_name),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_customer.id,
    'permanentlyDeleted', TRUE
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. ATOMIC ADMIN RPCs — ORDERS (SOFT DELETE, RESTORE, PERMANENT DELETE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_soft_delete_order(p_order_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_order public.orders%ROWTYPE;
BEGIN
  IF COALESCE(TRIM(p_order_id), '') = '' THEN
    RAISE EXCEPTION 'Order ID is required.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order record not found.';
  END IF;

  IF v_order.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'This order is already in Recently Deleted.';
  END IF;

  UPDATE public.orders
  SET deleted_at = v_now,
      deleted_by = v_admin_email,
      updated_at = v_now
  WHERE id = p_order_id AND deleted_at IS NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Moved Order to Recently Deleted',
    v_order.order_number,
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_order.id,
    'orderNumber', v_order.order_number,
    'deletedAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_restore_order(p_order_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_order public.orders%ROWTYPE;
BEGIN
  IF COALESCE(TRIM(p_order_id), '') = '' THEN
    RAISE EXCEPTION 'Order ID is required.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted order record not found.';
  END IF;

  IF v_order.deleted_at IS NULL THEN
    RAISE EXCEPTION 'This order is already active and does not need restoration.';
  END IF;

  -- Restores original Order ID + all linked order_items, status_history, order_payments & notifications intact
  UPDATE public.orders
  SET deleted_at = NULL,
      deleted_by = NULL,
      updated_at = v_now
  WHERE id = p_order_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Restored Order from Recently Deleted',
    v_order.order_number,
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_order.id,
    'orderNumber', v_order.order_number,
    'restoredAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_permanent_delete_order(p_order_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_order public.orders%ROWTYPE;
BEGIN
  IF COALESCE(TRIM(p_order_id), '') = '' THEN
    RAISE EXCEPTION 'Order ID is required.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted order record not found.';
  END IF;

  IF v_order.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Order must be moved to Recently Deleted before permanent deletion.';
  END IF;

  -- Atomically deletes ONLY this order and its owned child rows (order_items, order_status_history,
  -- order_payments, order_notifications) via ON DELETE CASCADE. product_reviews.order_id -> SET NULL.
  -- Customer record and all other orders/payments remain completely untouched.
  DELETE FROM public.orders
  WHERE id = p_order_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Permanently Deleted Order',
    v_order.order_number,
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_order.id,
    'orderNumber', v_order.order_number,
    'permanentlyDeleted', TRUE
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. ATOMIC ADMIN RPCs — PAYMENTS (SOFT DELETE, RESTORE, PERMANENT DELETE)
--    Strictly modifies ONLY the selected order_payments row; NEVER alters
--    public.orders.payment_status, payment_details, or other payment rows.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_soft_delete_payment(p_payment_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_payment public.order_payments%ROWTYPE;
  v_order_number TEXT;
BEGIN
  IF COALESCE(TRIM(p_payment_id), '') = '' THEN
    RAISE EXCEPTION 'Payment ID is required.';
  END IF;

  SELECT * INTO v_payment
  FROM public.order_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found.';
  END IF;

  IF v_payment.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'This payment record is already in Recently Deleted.';
  END IF;

  SELECT order_number INTO v_order_number FROM public.orders WHERE id = v_payment.order_id;

  UPDATE public.order_payments
  SET deleted_at = v_now,
      deleted_by = v_admin_email
  WHERE id = p_payment_id AND deleted_at IS NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Moved Payment Record to Recently Deleted',
    v_payment.id || COALESCE(' (' || v_order_number || ')', ''),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_payment.id,
    'orderId', v_payment.order_id,
    'deletedAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_restore_payment(p_payment_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_payment public.order_payments%ROWTYPE;
  v_order_number TEXT;
BEGIN
  IF COALESCE(TRIM(p_payment_id), '') = '' THEN
    RAISE EXCEPTION 'Payment ID is required.';
  END IF;

  SELECT * INTO v_payment
  FROM public.order_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted payment record not found.';
  END IF;

  IF v_payment.deleted_at IS NULL THEN
    RAISE EXCEPTION 'This payment record is already active and does not need restoration.';
  END IF;

  SELECT order_number INTO v_order_number FROM public.orders WHERE id = v_payment.order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent order no longer exists; cannot restore orphaned payment record.';
  END IF;

  UPDATE public.order_payments
  SET deleted_at = NULL,
      deleted_by = NULL
  WHERE id = p_payment_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Restored Payment Record from Recently Deleted',
    v_payment.id || COALESCE(' (' || v_order_number || ')', ''),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_payment.id,
    'orderId', v_payment.order_id,
    'restoredAt', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_permanent_delete_payment(p_payment_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_email TEXT := public.require_giftkart_admin_email();
  v_now TIMESTAMPTZ := NOW();
  v_payment public.order_payments%ROWTYPE;
  v_order_number TEXT;
BEGIN
  IF COALESCE(TRIM(p_payment_id), '') = '' THEN
    RAISE EXCEPTION 'Payment ID is required.';
  END IF;

  SELECT * INTO v_payment
  FROM public.order_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deleted payment record not found.';
  END IF;

  IF v_payment.deleted_at IS NULL THEN
    RAISE EXCEPTION 'Payment record must be moved to Recently Deleted before permanent deletion.';
  END IF;

  SELECT order_number INTO v_order_number FROM public.orders WHERE id = v_payment.order_id;

  -- Strictly deletes ONLY this single payment record without modifying public.orders or sibling payments
  DELETE FROM public.order_payments
  WHERE id = p_payment_id AND deleted_at IS NOT NULL;

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT || '-' || SUBSTRING(gen_random_uuid()::TEXT, 1, 6),
    'Permanently Deleted Payment Record',
    v_payment.id || COALESCE(' (' || v_order_number || ')', ''),
    v_admin_email,
    v_now
  );

  RETURN jsonb_build_object(
    'id', v_payment.id,
    'permanentlyDeleted', TRUE
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. ATOMIC ADMIN RPC — LIST RECENTLY DELETED (STRICTLY ADMIN-ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_recently_deleted()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customers JSONB;
  v_orders JSONB;
  v_payments JSONB;
BEGIN
  PERFORM public.require_giftkart_admin_email();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'fullName', c.full_name,
        'email', c.email,
        'phone', c.phone,
        'defaultCity', c.default_city,
        'status', c.status,
        'registeredAt', c.registered_at,
        'deletedAt', c.deleted_at,
        'deletedBy', c.deleted_by,
        'orderCount', (
          SELECT COUNT(*)::INTEGER
          FROM public.orders o
          WHERE o.customer_id = c.id
             OR (c.email <> '' AND LOWER(o.customer_email) = LOWER(c.email))
        )
      )
      ORDER BY c.deleted_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_customers
  FROM public.customers c
  WHERE c.deleted_at IS NOT NULL;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'orderNumber', o.order_number,
        'customerName', COALESCE(o.customer_details ->> 'fullName', 'Customer'),
        'customerEmail', COALESCE(NULLIF(o.customer_details ->> 'email', ''), o.customer_email, ''),
        'customerPhone', COALESCE(o.customer_details ->> 'phone', ''),
        'grandTotalInr', o.grand_total_inr,
        'fulfillmentStatus', o.fulfillment_status,
        'paymentStatus', COALESCE(o.payment_details ->> 'status', o.payment_status, 'Unpaid'),
        'paymentMethod', o.payment_method,
        'itemCount', (
          SELECT COALESCE(SUM(oi.quantity), 0)::INTEGER
          FROM public.order_items oi
          WHERE oi.order_id = o.id
        ),
        'createdAt', o.created_at,
        'deletedAt', o.deleted_at,
        'deletedBy', o.deleted_by
      )
      ORDER BY o.deleted_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_orders
  FROM public.orders o
  WHERE o.deleted_at IS NOT NULL;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'orderId', p.order_id,
        'orderNumber', COALESCE(o.order_number, p.order_id),
        'customerName', COALESCE(o.customer_details ->> 'fullName', 'Customer'),
        'customerEmail', COALESCE(NULLIF(o.customer_details ->> 'email', ''), o.customer_email, ''),
        'customerPhone', COALESCE(o.customer_details ->> 'phone', ''),
        'paymentMethod', COALESCE(o.payment_method, 'Cash on Delivery (COD)'),
        'status', p.status,
        'amountInr', p.amount_inr,
        'note', p.note,
        'recordedAt', p.timestamp,
        'deletedAt', p.deleted_at,
        'deletedBy', p.deleted_by,
        'parentOrderDeleted', (o.deleted_at IS NOT NULL)
      )
      ORDER BY p.deleted_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_payments
  FROM public.order_payments p
  LEFT JOIN public.orders o ON o.id = p.order_id
  WHERE p.deleted_at IS NOT NULL;

  RETURN jsonb_build_object(
    'customers', v_customers,
    'orders', v_orders,
    'payments', v_payments
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. LEAST-PRIVILEGE FUNCTION GRANTS & REALTIME PUBLICATION SYNC
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.require_giftkart_admin_email() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_soft_delete_customer(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_restore_customer(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_permanent_delete_customer(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_soft_delete_order(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_restore_order(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_permanent_delete_order(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_soft_delete_payment(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_restore_payment(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_permanent_delete_payment(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_recently_deleted() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_soft_delete_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restore_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_permanent_delete_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_soft_delete_order(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restore_order(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_permanent_delete_order(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_soft_delete_payment(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restore_payment(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_permanent_delete_payment(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_recently_deleted() TO authenticated;

-- Ensure order_payments emits realtime changes for live Mobile <-> Desktop sync
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'order_payments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_payments;
  END IF;
END $$;

-- Refresh PostgREST schema cache automatically
NOTIFY pgrst, 'reload schema';
