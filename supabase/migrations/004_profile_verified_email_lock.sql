-- ============================================================================
-- GIFTKART — VERIFIED EMAIL LOCK & OWN-AVATAR STORAGE POLICIES (NON-DESTRUCTIVE)
-- • Creates ZERO new tables and modifies ZERO existing columns or user data
-- • Enforces immutable email on public.customers at both RLS and Trigger levels
-- • Adds own-folder UPDATE/DELETE storage policies for avatars/<auth.uid()>/%
-- ============================================================================

-- 1. Harden customers self-update RLS policy:
--    Customer may update ONLY their own row, and may never change `status` or `email`.
DROP POLICY IF EXISTS "customers_own_update" ON public.customers;
CREATE POLICY "customers_own_update" ON public.customers
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND status = (SELECT c.status FROM public.customers c WHERE c.id = auth.uid())
    AND LOWER(email) = LOWER((SELECT c.email FROM public.customers c WHERE c.id = auth.uid()))
  );

-- 2. Database-level trigger enforcing Verified Email Lock on public.customers
--    Checks auth.users.email_confirmed_at directly so no client-side bypass can alter a verified email.
CREATE OR REPLACE FUNCTION public.prevent_verified_email_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_confirmed_at TIMESTAMPTZ;
BEGIN
  IF LOWER(COALESCE(NEW.email, '')) IS DISTINCT FROM LOWER(COALESCE(OLD.email, '')) THEN
    -- Allow primary store admin administrative corrections if ever needed
    IF public.is_giftkart_admin() THEN
      RETURN NEW;
    END IF;

    SELECT u.email_confirmed_at
    INTO v_confirmed_at
    FROM auth.users u
    WHERE u.id = OLD.id;

    IF v_confirmed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Verified email address is locked and cannot be changed.'
        USING ERRCODE = '42501';
    END IF;

    -- Also block direct customer email edits on public.customers (email is governed by Supabase Auth)
    RAISE EXCEPTION 'Customer email cannot be changed directly from profile update.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_lock_verified_email ON public.customers;
CREATE TRIGGER trg_customers_lock_verified_email
  BEFORE UPDATE OF email ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_verified_email_change();

-- 3. Allow authenticated customers to clean up or replace ONLY their own old avatar
--    strictly inside giftkart-media/avatars/<auth.uid()>/%
DROP POLICY IF EXISTS "giftkart_media_customer_avatar_own_update" ON storage.objects;
CREATE POLICY "giftkart_media_customer_avatar_own_update" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'giftkart-media'
    AND auth.uid() IS NOT NULL
    AND name LIKE ('avatars/' || auth.uid()::text || '/%')
  )
  WITH CHECK (
    bucket_id = 'giftkart-media'
    AND auth.uid() IS NOT NULL
    AND name LIKE ('avatars/' || auth.uid()::text || '/%')
  );

DROP POLICY IF EXISTS "giftkart_media_customer_avatar_own_delete" ON storage.objects;
CREATE POLICY "giftkart_media_customer_avatar_own_delete" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'giftkart-media'
    AND auth.uid() IS NOT NULL
    AND name LIKE ('avatars/' || auth.uid()::text || '/%')
  );
