-- ============================================================================
-- GIFTKART — DYNAMIC MOBILE ANIMATION BANNER UPLOAD & MANAGEMENT SYSTEM
-- Target Project: ozopjebyoakjjvdsawzl
-- Migration: 003_mobile_animation_banners.sql
--
-- STRICT DATABASE SAFETY GUARANTEES:
--   • 100% ADDITIVE & IDEMPOTENT (safe to run multiple times without errors)
--   • ZERO DROP TABLE, ZERO TRUNCATE, ZERO column deletion or renaming
--   • ZERO changes to existing orders, customers, products, payments, or auth
--   • ZERO modification of existing giftkart-media bucket or existing RLS rules
--   • Enforces single active published animation via partial unique index
--   • Atomic SECURITY DEFINER RPCs verify public.is_giftkart_admin() on every write
--   • Automatically preserves previous published animation as BACKUP for instant Rollback
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ADDITIVE TABLE: public.mobile_animation_banners
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mobile_animation_banners (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL CHECK (LENGTH(TRIM(file_name)) > 0 AND LENGTH(file_name) <= 255),
  storage_bucket TEXT NOT NULL DEFAULT 'giftkart-hero-animations'
    CHECK (storage_bucket = 'giftkart-hero-animations'),
  storage_path TEXT NOT NULL UNIQUE
    CHECK (
      storage_path !~ '\.\.'
      AND storage_path ~ '^animations/[a-zA-Z0-9._-]+$'
    ),
  public_url TEXT NOT NULL CHECK (public_url ~* '^https://'),
  file_format TEXT NOT NULL
    CHECK (file_format IN ('mp4', 'webm', 'gif', 'png', 'webp', 'rive', 'lottie')),
  mime_type TEXT NOT NULL
    CHECK (
      mime_type IN (
        'video/mp4',
        'video/webm',
        'image/gif',
        'image/png',
        'image/webp',
        'application/octet-stream',
        'application/json'
      )
    ),
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 52428800),
  duration_seconds NUMERIC(8, 2) CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  video_codec TEXT,
  poster_url TEXT CHECK (poster_url IS NULL OR poster_url ~* '^https://'),
  poster_storage_path TEXT CHECK (
    poster_storage_path IS NULL
    OR (poster_storage_path !~ '\.\.' AND poster_storage_path ~ '^posters/[a-zA-Z0-9._-]+$')
  ),
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PUBLISHED', 'BACKUP', 'DISABLED')),
  uploaded_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

-- Guarantee at PostgreSQL level that AT MOST ONE animation is PUBLISHED at any moment
CREATE UNIQUE INDEX IF NOT EXISTS idx_mobile_animation_banners_single_published
  ON public.mobile_animation_banners ((1))
  WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_mobile_animation_banners_status_updated
  ON public.mobile_animation_banners (status, updated_at DESC);

DROP TRIGGER IF EXISTS trg_mobile_animation_banners_updated_at ON public.mobile_animation_banners;
CREATE TRIGGER trg_mobile_animation_banners_updated_at
  BEFORE UPDATE ON public.mobile_animation_banners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (Public reads ONLY PUBLISHED; Admin manages ALL)
-- ----------------------------------------------------------------------------
ALTER TABLE public.mobile_animation_banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mobile_animation_banners_public_read" ON public.mobile_animation_banners;
CREATE POLICY "mobile_animation_banners_public_read"
  ON public.mobile_animation_banners
  FOR SELECT
  USING (status = 'PUBLISHED' OR public.is_giftkart_admin());

DROP POLICY IF EXISTS "mobile_animation_banners_admin_write" ON public.mobile_animation_banners;
CREATE POLICY "mobile_animation_banners_admin_write"
  ON public.mobile_animation_banners
  FOR ALL
  USING (public.is_giftkart_admin())
  WITH CHECK (public.is_giftkart_admin());

-- ----------------------------------------------------------------------------
-- 3. DEDICATED SUPABASE STORAGE BUCKET & STRICT POLICIES
--    Separate from giftkart-media so existing 5MB image bucket stays untouched.
--    50MB hard bucket ceiling allows Admin to configure max upload size (default 10MB)
--    without needing future SQL migrations.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'giftkart-hero-animations',
  'giftkart-hero-animations',
  TRUE,
  52428800,
  ARRAY['video/mp4', 'video/webm', 'image/gif', 'image/png', 'image/webp', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE
  SET public = TRUE,
      file_size_limit = GREATEST(COALESCE(storage.buckets.file_size_limit, 0), 52428800),
      allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'image/gif', 'image/png', 'image/webp', 'image/jpeg'];

-- Public storefront can ONLY read objects inside giftkart-hero-animations that are
-- either published animations or posters (or if caller is authenticated admin)
DROP POLICY IF EXISTS "giftkart_hero_animations_public_read" ON storage.objects;
CREATE POLICY "giftkart_hero_animations_public_read"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'giftkart-hero-animations'
    AND (
      public.is_giftkart_admin()
      OR EXISTS (
        SELECT 1
        FROM public.mobile_animation_banners mab
        WHERE mab.status = 'PUBLISHED'
          AND (mab.storage_path = storage.objects.name OR mab.poster_storage_path = storage.objects.name)
      )
    )
  );

DROP POLICY IF EXISTS "giftkart_hero_animations_admin_insert" ON storage.objects;
CREATE POLICY "giftkart_hero_animations_admin_insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'giftkart-hero-animations'
    AND public.is_giftkart_admin()
    AND (name LIKE 'animations/%' OR name LIKE 'posters/%')
    AND name !~ '\.\.'
  );

DROP POLICY IF EXISTS "giftkart_hero_animations_admin_update" ON storage.objects;
CREATE POLICY "giftkart_hero_animations_admin_update"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'giftkart-hero-animations' AND public.is_giftkart_admin())
  WITH CHECK (bucket_id = 'giftkart-hero-animations' AND public.is_giftkart_admin());

DROP POLICY IF EXISTS "giftkart_hero_animations_admin_delete" ON storage.objects;
CREATE POLICY "giftkart_hero_animations_admin_delete"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'giftkart-hero-animations' AND public.is_giftkart_admin());

-- ----------------------------------------------------------------------------
-- 4. INTERNAL HELPER: SYNC ACTIVE ANIMATION SNAPSHOT INTO store_settings.banner
--    Keeps storefront first-paint instant without altering any table schema.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._sync_store_settings_active_animation()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active public.mobile_animation_banners%ROWTYPE;
BEGIN
  SELECT * INTO v_active
  FROM public.mobile_animation_banners
  WHERE status = 'PUBLISHED'
  ORDER BY published_at DESC NULLS LAST, updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.store_settings
    SET banner = COALESCE(banner, '{}'::jsonb) || jsonb_build_object(
          'activeAnimationId', v_active.id,
          'activeAnimationUrl', v_active.public_url,
          'activeAnimationFormat', v_active.file_format,
          'activeAnimationMimeType', v_active.mime_type,
          'activeAnimationPosterUrl', v_active.poster_url,
          'activeAnimationWidth', v_active.width,
          'activeAnimationHeight', v_active.height,
          'activeAnimationUpdatedAt', v_active.updated_at
        ),
        updated_at = NOW()
    WHERE id = 'primary';
  ELSE
    UPDATE public.store_settings
    SET banner = COALESCE(banner, '{}'::jsonb)
          - 'activeAnimationId'
          - 'activeAnimationUrl'
          - 'activeAnimationFormat'
          - 'activeAnimationMimeType'
          - 'activeAnimationPosterUrl'
          - 'activeAnimationWidth'
          - 'activeAnimationHeight'
          - 'activeAnimationUpdatedAt',
        updated_at = NOW()
    WHERE id = 'primary';
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. ATOMIC ADMIN RPC: PUBLISH MOBILE ANIMATION BANNER (SAFE REPLACE + BACKUP)
--    • Verifies Admin permission server-side
--    • Validates format, MIME type, and file size server-side
--    • Demotes previous PUBLISHED animation to BACKUP (never deletes it!)
--    • Promotes target animation to PUBLISHED atomically (zero duplicates!)
--    • Syncs store_settings.banner for live storefront realtime update
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.publish_mobile_animation_banner(p_animation_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.mobile_animation_banners%ROWTYPE;
  v_max_mb INTEGER := 10;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin authentication is required to publish mobile animations.';
  END IF;

  -- Lock table rows for atomic single-active transition (prevents race/duplicates)
  PERFORM id FROM public.mobile_animation_banners WHERE status = 'PUBLISHED' FOR UPDATE;

  SELECT * INTO v_target
  FROM public.mobile_animation_banners
  WHERE id = p_animation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Animation record not found.';
  END IF;

  -- Server-side format & MIME validation (v1 supported formats)
  IF v_target.file_format NOT IN ('mp4', 'webm', 'gif', 'png', 'webp') THEN
    RAISE EXCEPTION 'Unsupported animation format: %. Allowed: MP4, WebM, GIF, PNG, WebP.', v_target.file_format;
  END IF;

  IF (v_target.file_format = 'mp4' AND v_target.mime_type <> 'video/mp4')
     OR (v_target.file_format = 'webm' AND v_target.mime_type <> 'video/webm')
     OR (v_target.file_format = 'gif' AND v_target.mime_type <> 'image/gif')
     OR (v_target.file_format = 'png' AND v_target.mime_type <> 'image/png')
     OR (v_target.file_format = 'webp' AND v_target.mime_type <> 'image/webp') THEN
    RAISE EXCEPTION 'File format (%) does not match MIME type (%).', v_target.file_format, v_target.mime_type;
  END IF;

  -- Read configurable max file size from store_settings.banner (default 10MB, bounded 1..50MB)
  SELECT GREATEST(
    1,
    LEAST(
      50,
      COALESCE(NULLIF(TRIM(banner ->> 'animationMaxSizeMb'), '')::INTEGER, 10)
    )
  )
  INTO v_max_mb
  FROM public.store_settings
  WHERE id = 'primary';

  IF v_target.file_size_bytes > (v_max_mb::BIGINT * 1024 * 1024) THEN
    RAISE EXCEPTION 'Animation file exceeds the configured maximum size of % MB.', v_max_mb;
  END IF;

  -- If already PUBLISHED, make idempotent (never duplicate)
  IF v_target.status <> 'PUBLISHED' THEN
    -- Preserve any currently PUBLISHED animation as BACKUP
    UPDATE public.mobile_animation_banners
    SET status = 'BACKUP',
        updated_at = v_now
    WHERE status = 'PUBLISHED'
      AND id <> p_animation_id;

    UPDATE public.mobile_animation_banners
    SET status = 'PUBLISHED',
        published_at = v_now,
        updated_at = v_now
    WHERE id = p_animation_id
    RETURNING * INTO v_target;
  END IF;

  PERFORM public._sync_store_settings_active_animation();

  RETURN to_jsonb(v_target);
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ATOMIC ADMIN RPC: ROLLBACK TO PREVIOUS BACKUP ANIMATION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rollback_mobile_animation_banner(p_backup_id TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_backup public.mobile_animation_banners%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin authentication is required to rollback animations.';
  END IF;

  PERFORM id FROM public.mobile_animation_banners WHERE status = 'PUBLISHED' FOR UPDATE;

  IF p_backup_id IS NOT NULL AND TRIM(p_backup_id) <> '' THEN
    SELECT * INTO v_backup
    FROM public.mobile_animation_banners
    WHERE id = p_backup_id
      AND status IN ('BACKUP', 'DISABLED')
    FOR UPDATE;
  ELSE
    SELECT * INTO v_backup
    FROM public.mobile_animation_banners
    WHERE status = 'BACKUP'
    ORDER BY published_at DESC NULLS LAST, updated_at DESC
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No backup animation is available for rollback.';
  END IF;

  -- Move current PUBLISHED animation to BACKUP so rollback is also reversible
  UPDATE public.mobile_animation_banners
  SET status = 'BACKUP',
      updated_at = v_now
  WHERE status = 'PUBLISHED'
    AND id <> v_backup.id;

  UPDATE public.mobile_animation_banners
  SET status = 'PUBLISHED',
      published_at = v_now,
      updated_at = v_now
  WHERE id = v_backup.id
  RETURNING * INTO v_backup;

  PERFORM public._sync_store_settings_active_animation();

  RETURN to_jsonb(v_backup);
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. ATOMIC ADMIN RPC: DISABLE ACTIVE ANIMATION (KEEPS FILE & METADATA INTACT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.disable_mobile_animation_banner(p_animation_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.mobile_animation_banners%ROWTYPE;
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin authentication is required to disable animations.';
  END IF;

  UPDATE public.mobile_animation_banners
  SET status = 'DISABLED',
      updated_at = NOW()
  WHERE id = p_animation_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Animation record not found.';
  END IF;

  PERFORM public._sync_store_settings_active_animation();

  RETURN to_jsonb(v_row);
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. ATOMIC ADMIN RPC: REMOVE ANIMATION RECORD (RETURNS STORAGE PATHS TO CLEAN)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_mobile_animation_banner(p_animation_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_removed public.mobile_animation_banners%ROWTYPE;
BEGIN
  IF NOT public.is_giftkart_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin authentication is required to remove animations.';
  END IF;

  DELETE FROM public.mobile_animation_banners
  WHERE id = p_animation_id
  RETURNING * INTO v_removed;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Animation record not found.';
  END IF;

  PERFORM public._sync_store_settings_active_animation();

  RETURN jsonb_build_object(
    'id', v_removed.id,
    'storageBucket', v_removed.storage_bucket,
    'storagePath', v_removed.storage_path,
    'posterStoragePath', v_removed.poster_storage_path
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. REALTIME PUBLICATION & LEAST-PRIVILEGE GRANTS (IDEMPOTENT)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'mobile_animation_banners'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mobile_animation_banners;
  END IF;
END $$;

GRANT SELECT ON public.mobile_animation_banners TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.mobile_animation_banners TO authenticated;

GRANT EXECUTE ON FUNCTION public.publish_mobile_animation_banner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_mobile_animation_banner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.disable_mobile_animation_banner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_mobile_animation_banner(TEXT) TO authenticated;

-- Refresh PostgREST schema cache automatically
NOTIFY pgrst, 'reload schema';
