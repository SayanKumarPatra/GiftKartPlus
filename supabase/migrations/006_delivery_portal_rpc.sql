-- ============================================================================
-- GIFTKART — DELIVERY PORTAL SECURE CONFIG & ATOMIC RPCs (ADDITIVE MIGRATION)
-- Non-destructive migration: does NOT drop, alter, or reset any existing tables,
-- policies, orders, customers, or admin accounts.
--
-- Features:
--   1. public.delivery_portal_config table (Admin-only RLS; stores bcrypt-hashed
--      Delivery Portal PIN & Merchant UPI ID/Payee Name for dynamic QR codes)
--   2. public.admin_get_delivery_portal_config() &
--      public.admin_save_delivery_portal_config(...) (requires is_giftkart_admin())
--   3. public.delivery_verify_pin(p_pin) (verifies Delivery PIN without granting
--      any Admin Panel permission)
--   4. public.delivery_lookup_order(p_pin, p_order_number) (returns ONLY minimal
--      delivery fields for active undelivered orders; blocks PII leakage for
--      already delivered/cancelled orders)
--   5. public.delivery_complete_order(...) (row-locked atomic delivery + payment
--      update preventing duplicate completion; enforces separate delivery &
--      payment statuses; requires explicit Cash confirmation or verified UPI UTR)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Delivery Portal Config Table (Strictly Admin-only RLS)
CREATE TABLE IF NOT EXISTS public.delivery_portal_config (
  id TEXT PRIMARY KEY DEFAULT 'primary' CHECK (id = 'primary'),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  pin_hash TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  upi_payee_name TEXT NOT NULL DEFAULT 'GiftKart',
  updated_by_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_delivery_portal_config_updated_at ON public.delivery_portal_config;
CREATE TRIGGER trg_delivery_portal_config_updated_at
  BEFORE UPDATE ON public.delivery_portal_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.delivery_portal_config (id, is_enabled, pin_hash, upi_id, upi_payee_name)
VALUES ('primary', TRUE, '', '', 'GiftKart')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.delivery_portal_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "delivery_portal_config_admin_only" ON public.delivery_portal_config;
CREATE POLICY "delivery_portal_config_admin_only" ON public.delivery_portal_config
  FOR ALL
  USING (public.is_giftkart_admin())
  WITH CHECK (public.is_giftkart_admin());

-- 2. Admin RPC: Read Delivery Portal Settings (never returns pin_hash)
CREATE OR REPLACE FUNCTION public.admin_get_delivery_portal_config()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.delivery_portal_config%ROWTYPE;
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin privileges required.';
  END IF;

  SELECT * INTO v_cfg FROM public.delivery_portal_config WHERE id = 'primary';

  RETURN jsonb_build_object(
    'isEnabled', COALESCE(v_cfg.is_enabled, TRUE),
    'pinConfigured', COALESCE(v_cfg.pin_hash, '') <> '',
    'upiId', COALESCE(v_cfg.upi_id, ''),
    'upiPayeeName', COALESCE(NULLIF(TRIM(v_cfg.upi_payee_name), ''), 'GiftKart'),
    'updatedAt', v_cfg.updated_at
  );
END;
$$;

-- 3. Admin RPC: Save Delivery Portal PIN & Merchant UPI Config
CREATE OR REPLACE FUNCTION public.admin_save_delivery_portal_config(
  p_is_enabled BOOLEAN DEFAULT TRUE,
  p_new_pin TEXT DEFAULT NULL,
  p_upi_id TEXT DEFAULT '',
  p_upi_payee_name TEXT DEFAULT 'GiftKart'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_pin TEXT := TRIM(COALESCE(p_new_pin, ''));
  v_clean_upi TEXT := TRIM(COALESCE(p_upi_id, ''));
  v_clean_payee TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_upi_payee_name, '')), ''), 'GiftKart');
  v_admin_email TEXT := LOWER(COALESCE(auth.jwt() ->> 'email', 'admin.giftkart@gmail.com'));
  v_existing public.delivery_portal_config%ROWTYPE;
  v_next_hash TEXT;
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin privileges required.';
  END IF;

  IF v_clean_pin <> '' AND v_clean_pin !~ '^[0-9]{4,8}$' THEN
    RAISE EXCEPTION 'Delivery Portal PIN must be 4 to 8 digits.';
  END IF;

  IF v_clean_upi <> '' AND v_clean_upi !~ '^[a-zA-Z0-9._-]{2,80}@[a-zA-Z0-9.-]{2,40}$' THEN
    RAISE EXCEPTION 'Please enter a valid Merchant UPI ID (example: storename@upi).';
  END IF;

  SELECT * INTO v_existing FROM public.delivery_portal_config WHERE id = 'primary';

  IF v_clean_pin <> '' THEN
    v_next_hash := crypt(v_clean_pin, gen_salt('bf', 10));
  ELSE
    v_next_hash := COALESCE(v_existing.pin_hash, '');
  END IF;

  INSERT INTO public.delivery_portal_config (
    id, is_enabled, pin_hash, upi_id, upi_payee_name, updated_by_email, updated_at
  ) VALUES (
    'primary', COALESCE(p_is_enabled, TRUE), v_next_hash, v_clean_upi, v_clean_payee, v_admin_email, NOW()
  )
  ON CONFLICT (id) DO UPDATE
    SET is_enabled = EXCLUDED.is_enabled,
        pin_hash = EXCLUDED.pin_hash,
        upi_id = EXCLUDED.upi_id,
        upi_payee_name = EXCLUDED.upi_payee_name,
        updated_by_email = EXCLUDED.updated_by_email,
        updated_at = NOW();

  INSERT INTO public.admin_activity_logs (id, action, target, actor_email, timestamp)
  VALUES (
    'log-' || (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT::TEXT || '-delcfg',
    'Updated Delivery Portal & UPI Settings',
    'Delivery Portal',
    v_admin_email,
    NOW()
  );

  RETURN public.admin_get_delivery_portal_config();
END;
$$;

-- 4. Delivery Portal Public Status (Zero secrets, zero PII)
CREATE OR REPLACE FUNCTION public.delivery_portal_status()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.delivery_portal_config%ROWTYPE;
BEGIN
  SELECT * INTO v_cfg FROM public.delivery_portal_config WHERE id = 'primary';
  RETURN jsonb_build_object(
    'enabled', COALESCE(v_cfg.is_enabled, TRUE),
    'pinConfigured', COALESCE(v_cfg.pin_hash, '') <> '',
    'upiConfigured', COALESCE(TRIM(v_cfg.upi_id), '') <> ''
  );
END;
$$;

-- 5. Delivery Portal PIN Verification (Strictly isolated from Admin privileges)
CREATE OR REPLACE FUNCTION public.delivery_verify_pin(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_cfg public.delivery_portal_config%ROWTYPE;
  v_pin TEXT := TRIM(COALESCE(p_pin, ''));
BEGIN
  SELECT * INTO v_cfg FROM public.delivery_portal_config WHERE id = 'primary';

  IF NOT FOUND OR COALESCE(v_cfg.pin_hash, '') = '' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'PIN_NOT_CONFIGURED',
      'error', 'Delivery Portal PIN is not configured yet. Please set it in Admin Panel → Settings → Delivery Portal & UPI.'
    );
  END IF;

  IF NOT COALESCE(v_cfg.is_enabled, TRUE) THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'PORTAL_DISABLED',
      'error', 'Delivery Portal is currently paused by the store administrator.'
    );
  END IF;

  IF v_pin = '' OR crypt(v_pin, v_cfg.pin_hash) <> v_cfg.pin_hash THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_PIN',
      'error', 'Incorrect Delivery Portal PIN. Please try again.'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'upiConfigured', COALESCE(TRIM(v_cfg.upi_id), '') <> '',
    'upiId', COALESCE(TRIM(v_cfg.upi_id), ''),
    'upiPayeeName', COALESCE(NULLIF(TRIM(v_cfg.upi_payee_name), ''), 'GiftKart')
  );
END;
$$;

-- 6. Delivery Order Lookup (Minimal Required Info Only, Active Orders Only)
CREATE OR REPLACE FUNCTION public.delivery_lookup_order(
  p_pin TEXT,
  p_order_number TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth JSONB;
  v_clean_order TEXT := UPPER(TRIM(REGEXP_REPLACE(COALESCE(p_order_number, ''), '^#', '')));
  v_order public.orders%ROWTYPE;
  v_status_lower TEXT;
  v_pay_status_upper TEXT;
  v_is_paid BOOLEAN;
  v_paid_amt NUMERIC(10, 2);
  v_due_amt NUMERIC(10, 2);
  v_items JSONB;
BEGIN
  v_auth := public.delivery_verify_pin(p_pin);
  IF NOT COALESCE((v_auth ->> 'ok')::BOOLEAN, FALSE) THEN
    RETURN v_auth;
  END IF;

  IF v_clean_order = '' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_ORDER_ID',
      'error', 'Please enter a valid Order ID.'
    );
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE UPPER(order_number) = v_clean_order
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_FOUND',
      'error', 'No GiftKart order found with Order ID ' || v_clean_order || '.'
    );
  END IF;

  v_status_lower := LOWER(TRIM(COALESCE(v_order.fulfillment_status, '')));

  IF v_status_lower IN ('delivered', 'completed') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ALREADY_DELIVERED',
      'error', 'Order ' || v_order.order_number || ' has already been delivered and completed.'
    );
  END IF;

  IF v_status_lower IN ('cancelled', 'canceled', 'returned', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_DELIVERABLE',
      'error', 'Order ' || v_order.order_number || ' is ' || v_order.fulfillment_status || ' and cannot be delivered.'
    );
  END IF;

  v_pay_status_upper := UPPER(TRIM(COALESCE(
    v_order.payment_details ->> 'status',
    v_order.payment_status,
    'UNPAID'
  )));
  v_is_paid := v_pay_status_upper IN ('PAID', 'SUCCESS');
  v_paid_amt := CASE
    WHEN v_is_paid THEN GREATEST(
      COALESCE((v_order.payment_details ->> 'collectedAmountInr')::NUMERIC, v_order.grand_total_inr),
      v_order.grand_total_inr
    )
    ELSE GREATEST(0, COALESCE((v_order.payment_details ->> 'collectedAmountInr')::NUMERIC, 0))
  END;
  v_due_amt := CASE
    WHEN v_is_paid THEN 0
    ELSE GREATEST(0, v_order.grand_total_inr - v_paid_amt)
  END;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', oi.id,
        'productName', oi.product_name_snapshot,
        'quantity', oi.quantity,
        'unitPriceInr', oi.unit_price_inr_snapshot,
        'lineTotalInr', oi.line_total_inr,
        'imageUrl', oi.image_snapshot
      )
      ORDER BY oi.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'upiConfig', jsonb_build_object(
      'upiConfigured', COALESCE((v_auth ->> 'upiConfigured')::BOOLEAN, FALSE),
      'upiId', COALESCE(v_auth ->> 'upiId', ''),
      'upiPayeeName', COALESCE(v_auth ->> 'upiPayeeName', 'GiftKart')
    ),
    'order', jsonb_build_object(
      'id', v_order.id,
      'orderNumber', v_order.order_number,
      'fulfillmentStatus', v_order.fulfillment_status,
      'paymentMethod', v_order.payment_method,
      'paymentStatus', CASE WHEN v_is_paid THEN 'Paid' ELSE 'Unpaid' END,
      'grandTotalInr', v_order.grand_total_inr,
      'paidAmountInr', v_paid_amt,
      'dueAmountInr', v_due_amt,
      'createdAt', v_order.created_at,
      'customer', jsonb_build_object(
        'fullName', COALESCE(v_order.customer_details ->> 'fullName', ''),
        'phone', COALESCE(v_order.customer_details ->> 'phone', ''),
        'addressLine1', COALESCE(v_order.customer_details ->> 'addressLine1', ''),
        'area', COALESCE(v_order.customer_details ->> 'area', ''),
        'landmark', COALESCE(v_order.customer_details ->> 'landmark', ''),
        'city', COALESCE(v_order.customer_details ->> 'city', ''),
        'state', COALESCE(v_order.customer_details ->> 'state', ''),
        'pincode', COALESCE(v_order.customer_details ->> 'pincode', '')
      ),
      'items', v_items
    )
  );
END;
$$;

-- 7. Atomic Delivery & Payment Completion RPC
--    • Row-locked (FOR UPDATE) to prevent duplicate completion
--    • Separate Delivery Status & Payment Status tracking
--    • Never marks Payment Paid unless Cash confirmed OR verified UPI UTR provided
CREATE OR REPLACE FUNCTION public.delivery_complete_order(
  p_pin TEXT,
  p_order_number TEXT,
  p_payment_mode TEXT,
  p_payment_collected BOOLEAN,
  p_upi_utr TEXT DEFAULT NULL,
  p_delivery_confirmed BOOLEAN DEFAULT FALSE,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth JSONB;
  v_clean_order TEXT := UPPER(TRIM(REGEXP_REPLACE(COALESCE(p_order_number, ''), '^#', '')));
  v_mode TEXT := UPPER(TRIM(COALESCE(p_payment_mode, '')));
  v_utr TEXT := UPPER(TRIM(COALESCE(p_upi_utr, '')));
  v_note TEXT := LEFT(TRIM(COALESCE(p_note, '')), 220);
  v_order public.orders%ROWTYPE;
  v_status_lower TEXT;
  v_already_paid BOOLEAN;
  v_now TIMESTAMPTZ := NOW();
  v_next_pay_canonical TEXT;
  v_next_pay_legacy TEXT;
  v_next_pay_method TEXT;
  v_next_pay_ref TEXT;
  v_collected_amt NUMERIC(10, 2);
  v_pay_note TEXT;
  v_next_shipping JSONB;
  v_next_pay_details JSONB;
  v_next_receipt JSONB;
  v_ts_ms TEXT;
BEGIN
  v_auth := public.delivery_verify_pin(p_pin);
  IF NOT COALESCE((v_auth ->> 'ok')::BOOLEAN, FALSE) THEN
    RETURN v_auth;
  END IF;

  IF NOT COALESCE(p_delivery_confirmed, FALSE) THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'DELIVERY_CONFIRMATION_REQUIRED',
      'error', 'Please confirm that the product has been handed over to the customer.'
    );
  END IF;

  -- Lock order row atomically to prevent concurrent duplicate completion
  SELECT *
  INTO v_order
  FROM public.orders
  WHERE UPPER(order_number) = v_clean_order
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_FOUND',
      'error', 'Order not found.'
    );
  END IF;

  v_status_lower := LOWER(TRIM(COALESCE(v_order.fulfillment_status, '')));
  IF v_status_lower IN ('delivered', 'completed') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ALREADY_DELIVERED',
      'error', 'This order has already been marked Delivered. Duplicate completion is blocked.'
    );
  END IF;

  IF v_status_lower IN ('cancelled', 'canceled', 'returned', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_DELIVERABLE',
      'error', 'Cancelled or returned orders cannot be marked delivered.'
    );
  END IF;

  v_already_paid := UPPER(TRIM(COALESCE(
    v_order.payment_details ->> 'status',
    v_order.payment_status,
    'UNPAID'
  ))) IN ('PAID', 'SUCCESS');

  v_ts_ms := (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT::TEXT;

  IF v_already_paid THEN
    v_next_pay_canonical := 'Paid';
    v_next_pay_legacy := 'PAID';
    v_next_pay_method := v_order.payment_method;
    v_next_pay_ref := v_order.payment_reference;
    v_collected_amt := GREATEST(
      COALESCE((v_order.payment_details ->> 'collectedAmountInr')::NUMERIC, v_order.grand_total_inr),
      v_order.grand_total_inr
    );
    v_next_pay_details := COALESCE(v_order.payment_details, '{}'::jsonb);
    v_pay_note := 'Prepaid order handed over to customer via Delivery Portal.';
  ELSIF COALESCE(p_payment_collected, FALSE) THEN
    IF v_mode = 'CASH' THEN
      v_next_pay_canonical := 'Paid';
      v_next_pay_legacy := 'PAID';
      v_next_pay_method := 'Cash (Paid at Delivery)';
      v_next_pay_ref := COALESCE(NULLIF(v_order.payment_reference, ''), 'CASH-' || REGEXP_REPLACE(v_order.order_number, '[^A-Z0-9]', '', 'g'));
      v_collected_amt := v_order.grand_total_inr;
      v_pay_note := 'Cash payment of ₹' || ROUND(v_collected_amt)::TEXT || ' collected at delivery via GiftKart Delivery Portal.';
    ELSIF v_mode = 'UPI' THEN
      IF NOT COALESCE((v_auth ->> 'upiConfigured')::BOOLEAN, FALSE) THEN
        RETURN jsonb_build_object(
          'ok', FALSE,
          'code', 'UPI_NOT_CONFIGURED',
          'error', 'Merchant UPI ID is not configured in Admin Settings.'
        );
      END IF;
      IF v_utr = '' OR v_utr !~ '^[A-Z0-9_-]{6,36}$' THEN
        RETURN jsonb_build_object(
          'ok', FALSE,
          'code', 'UPI_UTR_REQUIRED',
          'error', 'Enter the verified UPI Transaction / UTR Reference ID (6–36 characters) before marking UPI payment as Paid.'
        );
      END IF;
      v_next_pay_canonical := 'Paid';
      v_next_pay_legacy := 'PAID';
      v_next_pay_method := 'UPI (Paid at Delivery)';
      v_next_pay_ref := v_utr;
      v_collected_amt := v_order.grand_total_inr;
      v_pay_note := 'UPI payment of ₹' || ROUND(v_collected_amt)::TEXT || ' verified at delivery (UTR: ' || v_utr || ').';
    ELSE
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'INVALID_PAYMENT_MODE',
        'error', 'Select Cash or UPI to confirm payment collection.'
      );
    END IF;

    v_next_pay_details := jsonb_build_object(
      'status', 'Paid',
      'collectedAmountInr', v_collected_amt,
      'collectionDate', v_now,
      'confirmedByAdminName', 'GiftKart Delivery Partner',
      'confirmedByAdminEmail', 'delivery@giftkart',
      'confirmedAt', v_now,
      'note', CASE WHEN v_note <> '' THEN v_pay_note || ' Note: ' || v_note ELSE v_pay_note END
    );
  ELSE
    -- Strictly keep Payment Status as Unpaid if money was NOT collected
    v_next_pay_canonical := 'Unpaid';
    v_next_pay_legacy := 'UNPAID';
    v_next_pay_method := v_order.payment_method;
    v_next_pay_ref := v_order.payment_reference;
    v_collected_amt := 0;
    v_pay_note := 'Order handed over; payment not marked collected.';
    v_next_pay_details := COALESCE(v_order.payment_details, '{}'::jsonb) || jsonb_build_object(
      'status', 'Unpaid',
      'collectedAmountInr', 0
    );
  END IF;

  v_next_shipping := COALESCE(v_order.shipping_details, '{}'::jsonb) || jsonb_build_object(
    'deliveredAt', v_now,
    'deliveryNote', CASE WHEN v_note <> '' THEN v_note ELSE 'Delivered via GiftKart Delivery Portal' END
  );

  v_next_receipt := jsonb_build_object(
    'receiptNumber', COALESCE(NULLIF(v_order.receipt ->> 'receiptNumber', ''), 'RCP-' || UPPER(v_order.order_number)),
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'issuedAt', COALESCE(NULLIF(v_order.receipt ->> 'issuedAt', ''), v_now::TEXT),
    'deliveredAt', v_now::TEXT,
    'deliveryStatus', 'Delivered',
    'paymentMethod', v_next_pay_method,
    'paymentStatus', v_next_pay_canonical,
    'grandTotalInr', v_order.grand_total_inr,
    'paidAmountInr', CASE WHEN v_next_pay_canonical = 'Paid' THEN v_collected_amt ELSE 0 END
  );

  -- Authorize ONLY this transaction for Delivery & Payment mutation
  PERFORM set_config('giftkart.delivery_portal_tx', 'authorized', TRUE);

  UPDATE public.orders
  SET fulfillment_status = 'Delivered',
      payment_status = v_next_pay_legacy,
      payment_method = v_next_pay_method,
      payment_reference = v_next_pay_ref,
      shipping_details = v_next_shipping,
      payment_details = v_next_pay_details,
      receipt = v_next_receipt,
      updated_at = v_now
  WHERE id = v_order.id;

  -- Record payment transaction if newly collected
  IF NOT v_already_paid AND v_next_pay_canonical = 'Paid' THEN
    INSERT INTO public.order_payments (
      id, order_id, status, amount_inr, collection_date, admin_name, admin_email, note, timestamp
    ) VALUES (
      'pay-' || v_ts_ms || '-del',
      v_order.id,
      'Paid',
      v_collected_amt,
      v_now,
      'GiftKart Delivery Partner',
      'delivery@giftkart',
      v_pay_note,
      v_now
    );

    INSERT INTO public.order_status_history (
      id, order_id, event_type, status, note, updated_by, admin_name, metadata_summary, timestamp
    ) VALUES (
      'hist-' || v_ts_ms || '-delpay',
      v_order.id,
      'PAYMENT_UPDATE',
      'Delivered',
      v_pay_note,
      'Delivery Partner',
      'GiftKart Delivery Portal',
      'Payment: Paid (' || v_mode || ') • Collected ₹' || ROUND(v_collected_amt)::TEXT,
      v_now
    );

    INSERT INTO public.order_notifications (
      id, order_id, order_number, customer_id, customer_email, event_key, status,
      title, message, delivery_status, triggered_by, admin_name, sent_at
    ) VALUES (
      'notif-' || v_ts_ms || '-delpay',
      v_order.id,
      v_order.order_number,
      v_order.customer_id,
      v_order.customer_email,
      'PAYMENT:Paid',
      'Payment Confirmed',
      'Order ' || v_order.order_number || ' • Payment Successful',
      'Thank you! Payment of ₹' || ROUND(v_collected_amt)::TEXT || ' for order ' || v_order.order_number || ' has been confirmed at delivery.',
      'DELIVERED_TO_APP',
      'Delivery Partner',
      'GiftKart Delivery Portal',
      v_now
    )
    ON CONFLICT (order_id, event_key) DO NOTHING;
  END IF;

  -- Record Delivery status history & customer notification
  INSERT INTO public.order_status_history (
    id, order_id, event_type, status, note, updated_by, admin_name, metadata_summary, timestamp
  ) VALUES (
    'hist-' || v_ts_ms || '-del',
    v_order.id,
    'STATUS_UPDATE',
    'Delivered',
    CASE WHEN v_note <> '' THEN 'Delivered to customer. ' || v_note ELSE 'Order delivered to customer via GiftKart Delivery Portal.' END,
    'Delivery Partner',
    'GiftKart Delivery Portal',
    'Delivered • Payment: ' || v_next_pay_canonical,
    v_now
  );

  INSERT INTO public.order_notifications (
    id, order_id, order_number, customer_id, customer_email, event_key, status,
    title, message, delivery_status, triggered_by, admin_name, sent_at
  ) VALUES (
    'notif-' || v_ts_ms || '-del',
    v_order.id,
    v_order.order_number,
    v_order.customer_id,
    v_order.customer_email,
    'STATUS:Delivered',
    'Delivered',
    'Order ' || v_order.order_number || ' • Delivered',
    'Your GiftKart order ' || v_order.order_number || ' has been delivered! We hope you love your gift.',
    'DELIVERED_TO_APP',
    'Delivery Partner',
    'GiftKart Delivery Portal',
    v_now
  )
  ON CONFLICT (order_id, event_key) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'orderNumber', v_order.order_number,
    'fulfillmentStatus', 'Delivered',
    'paymentStatus', v_next_pay_canonical,
    'paymentMethod', v_next_pay_method,
    'paymentReference', v_next_pay_ref,
    'collectedAmountInr', CASE WHEN v_next_pay_canonical = 'Paid' THEN v_collected_amt ELSE 0 END,
    'deliveredAt', v_now
  );
END;
$$;

-- Restrict direct execution privileges appropriately
REVOKE ALL ON FUNCTION public.admin_get_delivery_portal_config() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_save_delivery_portal_config(BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_delivery_portal_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_delivery_portal_config(BOOLEAN, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.delivery_portal_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delivery_verify_pin(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delivery_lookup_order(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delivery_complete_order(TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.delivery_portal_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_verify_pin(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_lookup_order(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_complete_order(TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT) TO anon, authenticated;
