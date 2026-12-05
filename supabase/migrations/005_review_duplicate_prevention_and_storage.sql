-- ============================================================================
-- GiftKart Migration 005: Strict Product Review Duplicate Prevention & Storage
-- Non-destructive & idempotent:
--   - Preserves all existing product_reviews rows, ratings, comments & photos
--   - Never deletes, renames, or merges existing records
--   - Enforces DB-level uniqueness on (customer_id, order_id, product_id)
--   - Tightens INSERT RLS so only the verified owner of a Delivered order
--     containing the exact product_id can insert a review
--   - Ensures giftkart-media bucket (5 MB image limit) allows customer uploads
--     strictly under reviews/<auth.uid()>/...
-- ============================================================================

-- 1. Safe Audit + Composite Unique Index on (customer_id, order_id, product_id)
-- Only applies to rows with non-null customer_id and order_id so legacy rows
-- with NULL order_id/customer_id remain completely untouched.
DO $$
DECLARE
  v_dup_count INTEGER := 0;
BEGIN
  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT customer_id, order_id, product_id
    FROM public.product_reviews
    WHERE customer_id IS NOT NULL
      AND order_id IS NOT NULL
    GROUP BY customer_id, order_id, product_id
    HAVING COUNT(*) > 1
  ) dup;

  IF v_dup_count > 0 THEN
    RAISE NOTICE 'GiftKart Audit: % duplicate (customer_id, order_id, product_id) group(s) detected in product_reviews. Skipping unique index creation until manually reviewed.', v_dup_count;
  ELSE
    EXECUTE '
      CREATE UNIQUE INDEX IF NOT EXISTS idx_product_reviews_customer_order_product
      ON public.product_reviews (customer_id, order_id, product_id)
      WHERE customer_id IS NOT NULL AND order_id IS NOT NULL
    ';
  END IF;
END $$;

-- Ensure existing (order_id, product_id) unique index stays intact as well
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_reviews_order_product
  ON public.product_reviews (order_id, product_id)
  WHERE order_id IS NOT NULL;

-- Helpful lookup index for fast customer + order review hydration
CREATE INDEX IF NOT EXISTS idx_product_reviews_customer_order
  ON public.product_reviews (customer_id, order_id)
  WHERE customer_id IS NOT NULL AND order_id IS NOT NULL;

-- 2. Harden Customer Review INSERT RLS Policy
-- Requires:
--   a) Authenticated user matching customer_id = auth.uid()
--   b) Non-null order_id belonging to auth.uid()
--   c) Order fulfillment_status is Delivered / Completed
--   d) Product actually exists in order_items for that order
DROP POLICY IF EXISTS "reviews_customer_insert" ON public.product_reviews;
CREATE POLICY "reviews_customer_insert" ON public.product_reviews
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND customer_id = auth.uid()
    AND order_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      INNER JOIN public.order_items oi
        ON oi.order_id = o.id
       AND oi.product_id = product_reviews.product_id
      WHERE o.id = product_reviews.order_id
        AND (
          o.customer_id = auth.uid()
          OR LOWER(COALESCE(o.customer_email, '')) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
        )
        AND o.fulfillment_status IN ('Delivered', 'Completed')
    )
  );

-- 3. Ensure giftkart-media Storage Bucket & Customer Review Photo Upload Policy
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'giftkart-media',
  'giftkart-media',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "giftkart_media_customer_avatar_review_upload" ON storage.objects;
CREATE POLICY "giftkart_media_customer_avatar_review_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'giftkart-media'
    AND auth.uid() IS NOT NULL
    AND (
      name LIKE ('avatars/' || auth.uid()::text || '/%')
      OR name LIKE ('reviews/' || auth.uid()::text || '/%')
    )
  );
