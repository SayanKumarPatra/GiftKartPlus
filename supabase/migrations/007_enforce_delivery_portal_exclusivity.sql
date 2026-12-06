-- ============================================================================
-- GIFTKART — STRICT ADMIN vs DELIVERY PORTAL PERMISSION SEPARATION (MIGRATION 007)
-- Additive & non-destructive: preserves all existing orders, customers, tables,
-- soft-delete/restore RPCs, and normal Admin order management (Processing,
-- Packed, Shipped, Cancelled, Edit Address, Invoices).
--
-- Security Guarantees Enforced at PostgreSQL / RLS Level:
--   1. ONLY public.delivery_complete_order(...) (verified via Delivery PIN) sets
--      the transaction-local guard `giftkart.delivery_portal_tx = 'authorized'`.
--   2. BEFORE UPDATE trigger on public.orders strictly BLOCKS any direct Admin
--      API/SQL update attempting to:
--        - mark fulfillment_status as 'Delivered' or 'Completed'
--        - inject/change shipping_details->deliveredAt or deliveryConfirmation
--        - mutate payment_status or payment_details (payment collection/confirmation)
--   3. RLS on public.order_payments removes direct Admin INSERT/UPDATE/DELETE
--      (`order_payments_admin_manage`), keeping Admin strictly READ-ONLY via
--      `order_payments_own_or_admin_select` (while existing SECURITY DEFINER
--      RPCs for checkout, delivery completion, and soft-delete continue working).
-- ============================================================================

-- 1. Update delivery_complete_order to set transaction-scoped authorization flag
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
SET search_path = public, extensions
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

-- 2. BEFORE UPDATE Trigger on public.orders: Strictly block Admin Delivery & Payment Confirmation
CREATE OR REPLACE FUNCTION public.enforce_delivery_portal_exclusivity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_is_delivery_tx BOOLEAN := current_setting('giftkart.delivery_portal_tx', TRUE) = 'authorized';
  v_old_status TEXT := LOWER(TRIM(COALESCE(OLD.fulfillment_status, '')));
  v_new_status TEXT := LOWER(TRIM(COALESCE(NEW.fulfillment_status, '')));
  v_old_pay TEXT := UPPER(TRIM(COALESCE(OLD.payment_status, '')));
  v_new_pay TEXT := UPPER(TRIM(COALESCE(NEW.payment_status, '')));
BEGIN
  IF v_is_delivery_tx THEN
    RETURN NEW;
  END IF;

  -- Block marking an order as Delivered / Completed outside /Delivery Portal
  IF v_new_status IN ('delivered', 'completed') AND v_new_status IS DISTINCT FROM v_old_status THEN
    RAISE EXCEPTION 'Forbidden: Delivery completion is restricted exclusively to authorized Delivery Partners via /Delivery.'
      USING ERRCODE = '42501';
  END IF;

  -- Block setting deliveredAt / deliveryConfirmation fields outside /Delivery Portal
  IF (COALESCE(NEW.shipping_details ->> 'deliveredAt', '') IS DISTINCT FROM COALESCE(OLD.shipping_details ->> 'deliveredAt', ''))
     OR (COALESCE(NEW.shipping_details ->> 'deliveryConfirmation', '') IS DISTINCT FROM COALESCE(OLD.shipping_details ->> 'deliveryConfirmation', '')) THEN
    RAISE EXCEPTION 'Forbidden: Delivery confirmation timestamps and details can only be recorded via /Delivery.'
      USING ERRCODE = '42501';
  END IF;

  -- Block mutating payment status or payment collection details outside /Delivery Portal
  IF (v_new_pay IS DISTINCT FROM v_old_pay)
     OR (COALESCE(NEW.payment_details, '{}'::jsonb) IS DISTINCT FROM COALESCE(OLD.payment_details, '{}'::jsonb)) THEN
    RAISE EXCEPTION 'Forbidden: Payment collection and payment confirmation are restricted exclusively to authorized Delivery Partners via /Delivery.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_delivery_portal_exclusivity ON public.orders;
CREATE TRIGGER trg_enforce_delivery_portal_exclusivity
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_delivery_portal_exclusivity();

-- 3. Tighten RLS on public.order_payments: Admin has READ-ONLY direct table access
--    (Existing SECURITY DEFINER RPCs for checkout, delivery completion & soft-delete continue working)
DROP POLICY IF EXISTS "order_payments_admin_manage" ON public.order_payments;

REVOKE ALL ON FUNCTION public.delivery_complete_order(TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delivery_complete_order(TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN, TEXT) TO anon, authenticated;
