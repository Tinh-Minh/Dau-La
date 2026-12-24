-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 002: SMART HYBRID SAVE, SESSION LOCK,
-- 3-SLOT ROTATING BACKUPS, SERVER-AUTHORITATIVE SANITY CHECKS, RLS LOCKDOWN,
-- DEADLOCK-FREE ATOMIC MARKET TRADES & CHAT XSS/RATE-LIMIT HARDENING
--
-- Target: Supabase PostgreSQL (idempotent — safe to run multiple times)
-- Compatible with BOTH native Supabase Auth (auth.uid()) AND existing
-- app_private.account_sessions custom token authentication.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS app_private;

-- ============================================================================
-- 1. SCHEMA EXTENSIONS (SMART SAVE, 3-SLOT BACKUPS, CHEAT FLAGS, CHECKS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.game_saves (
  user_id            text PRIMARY KEY,
  save_payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_saves
  ADD COLUMN IF NOT EXISTS session_token      uuid,
  ADD COLUMN IF NOT EXISTS save_revision      bigint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_cloud_save_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_backup_at     timestamptz,
  ADD COLUMN IF NOT EXISTS schema_version     integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS device_info        text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_game_saves_revision_pos' AND conrelid = 'public.game_saves'::regclass
  ) THEN
    ALTER TABLE public.game_saves
      ADD CONSTRAINT chk_game_saves_revision_pos CHECK (save_revision >= 1);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_game_saves_schema_pos' AND conrelid = 'public.game_saves'::regclass
  ) THEN
    ALTER TABLE public.game_saves
      ADD CONSTRAINT chk_game_saves_schema_pos CHECK (schema_version >= 1);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_game_saves_session_token
  ON public.game_saves (user_id, session_token);

-- 3-Slot Rotating Save Backups per Player (slot_index 1..3)
CREATE TABLE IF NOT EXISTS public.player_save_backups (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        text NOT NULL,
  slot_index     integer NOT NULL CHECK (slot_index BETWEEN 1 AND 3),
  save_revision  bigint NOT NULL CHECK (save_revision >= 1),
  schema_version integer NOT NULL DEFAULT 20 CHECK (schema_version >= 1),
  reason         text NOT NULL DEFAULT 'periodic',
  payload        jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_player_save_backups_user_slot UNIQUE (user_id, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_player_save_backups_user_created
  ON public.player_save_backups (user_id, created_at DESC);

-- Silent Anomaly Audit Log (NEVER readable/writable directly by players)
CREATE TABLE IF NOT EXISTS public.cheat_flags (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    text NOT NULL,
  flag_code  text NOT NULL,
  severity   text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  details    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cheat_flags_user_created
  ON public.cheat_flags (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cheat_flags_code_created
  ON public.cheat_flags (flag_code, created_at DESC);

-- Non-negative currency/stat CHECK constraints on existing economy & arena tables (idempotent)
DO $$
BEGIN
  IF to_regclass('public.market_listings') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_market_price_pos' AND conrelid = 'public.market_listings'::regclass) THEN
      ALTER TABLE public.market_listings ADD CONSTRAINT chk_market_price_pos CHECK (price_gold > 0) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_market_ref_nonneg' AND conrelid = 'public.market_listings'::regclass) THEN
      ALTER TABLE public.market_listings ADD CONSTRAINT chk_market_ref_nonneg CHECK (market_ref_gold >= 0) NOT VALID;
    END IF;
  END IF;

  IF to_regclass('public.arena_matches') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_arena_wager_nonneg' AND conrelid = 'public.arena_matches'::regclass) THEN
      ALTER TABLE public.arena_matches ADD CONSTRAINT chk_arena_wager_nonneg CHECK (wager_gold >= 0 AND payout_gold >= 0) NOT VALID;
    END IF;
  END IF;

  IF to_regclass('public.arena_fighters') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_arena_fighter_bounds' AND conrelid = 'public.arena_fighters'::regclass) THEN
      ALTER TABLE public.arena_fighters ADD CONSTRAINT chk_arena_fighter_bounds CHECK (lv BETWEEN 1 AND 108 AND hp >= 0 AND atk >= 0 AND wins >= 0) NOT VALID;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. STRICT ROW-LEVEL SECURITY (RLS) LOCKDOWN ON 100% OF TABLES
--    - Zero direct client INSERT/UPDATE/DELETE on sensitive tables/columns.
--    - cheat_flags is 100% inaccessible to anon/authenticated roles.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  all_tables text[] := ARRAY[
    'game_saves',
    'player_save_backups',
    'cheat_flags',
    'player_profiles',
    'market_listings',
    'market_payouts',
    'world_chat_messages',
    'arena_fighters',
    'arena_matches',
    'world_global_registry',
    'auction_lots'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      -- Revoke direct client mutations across every game table (all writes MUST go via SECURITY DEFINER RPCs)
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon, authenticated', tbl);
    END IF;
  END LOOP;
END $$;

-- Lock ALL private/sensitive tables & schema completely from direct anon/authenticated SELECT or writes
-- (All personal reads & writes MUST flow through verified SECURITY DEFINER RPCs)
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'app_private') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA app_private FROM PUBLIC, anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA app_private FROM PUBLIC, anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

REVOKE ALL ON TABLE public.cheat_flags FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS cheat_flags_deny_all ON public.cheat_flags;
CREATE POLICY cheat_flags_deny_all ON public.cheat_flags
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON TABLE public.game_saves FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS game_saves_select_own ON public.game_saves;
DROP POLICY IF EXISTS game_saves_deny_direct ON public.game_saves;
CREATE POLICY game_saves_deny_direct ON public.game_saves
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON TABLE public.player_save_backups FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS player_save_backups_select_own ON public.player_save_backups;
DROP POLICY IF EXISTS player_save_backups_deny_direct ON public.player_save_backups;
CREATE POLICY player_save_backups_deny_direct ON public.player_save_backups
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DO $$
BEGIN
  IF to_regclass('public.market_payouts') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.market_payouts FROM PUBLIC, anon, authenticated';
    DROP POLICY IF EXISTS market_payouts_deny_direct ON public.market_payouts;
    CREATE POLICY market_payouts_deny_direct ON public.market_payouts
      FOR ALL TO anon, authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;

-- Public read-only policies for non-sensitive multiplayer feeds (only when tables exist)
DO $$
BEGIN
  IF to_regclass('public.player_profiles') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.player_profiles TO anon, authenticated';
    DROP POLICY IF EXISTS player_profiles_public_read ON public.player_profiles;
    CREATE POLICY player_profiles_public_read ON public.player_profiles
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;

  IF to_regclass('public.market_listings') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.market_listings TO anon, authenticated';
    DROP POLICY IF EXISTS market_listings_public_read ON public.market_listings;
    CREATE POLICY market_listings_public_read ON public.market_listings
      FOR SELECT TO anon, authenticated
      USING (status = 'active');
  END IF;

  IF to_regclass('public.world_chat_messages') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.world_chat_messages TO anon, authenticated';
    DROP POLICY IF EXISTS world_chat_public_read ON public.world_chat_messages;
    CREATE POLICY world_chat_public_read ON public.world_chat_messages
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;

  IF to_regclass('public.arena_fighters') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.arena_fighters TO anon, authenticated';
    DROP POLICY IF EXISTS arena_fighters_public_read ON public.arena_fighters;
    CREATE POLICY arena_fighters_public_read ON public.arena_fighters
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;

  IF to_regclass('public.arena_matches') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.arena_matches TO anon, authenticated';
    DROP POLICY IF EXISTS arena_matches_public_read ON public.arena_matches;
    CREATE POLICY arena_matches_public_read ON public.arena_matches
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;

  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON TABLE public.world_global_registry TO anon, authenticated';
    DROP POLICY IF EXISTS world_registry_public_read ON public.world_global_registry;
    CREATE POLICY world_registry_public_read ON public.world_global_registry
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;
END $$;

-- ============================================================================
-- 3. SERVER-AUTHORITATIVE HELPER FUNCTIONS (IDENTITY + XSS SANITIZER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sanitize_game_text(
  p_input   text,
  p_max_len integer DEFAULT 160
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_clean text;
BEGIN
  IF p_input IS NULL THEN
    RETURN '';
  END IF;
  v_clean := p_input;
  -- Strip ASCII control characters, HTML tags/angle brackets, and script URI schemes
  v_clean := regexp_replace(v_clean, E'[\\x00-\\x1F\\x7F]', '', 'g');
  v_clean := regexp_replace(v_clean, '<[^>]*>', '', 'g');
  v_clean := replace(replace(v_clean, '<', ''), '>', '');
  v_clean := regexp_replace(v_clean, '(javascript|vbscript|data)\s*:', '', 'gi');
  v_clean := btrim(v_clean);
  IF length(v_clean) > GREATEST(1, p_max_len) THEN
    v_clean := left(v_clean, GREATEST(1, p_max_len));
  END IF;
  RETURN v_clean;
END;
$$;

-- Derive acting user_id strictly from verified auth.uid() OR server-side app_private.account_sessions
-- Matches live schema: app_private.account_sessions(token_hash TEXT PRIMARY KEY, user_id TEXT, expires_at TIMESTAMPTZ)
-- NEVER accepts a raw user_id from client input!
CREATE OR REPLACE FUNCTION app_private.resolve_actor_user_id(
  p_token text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid  text;
  v_hash text;
BEGIN
  -- 1) Prefer verified Supabase Auth JWT auth.uid() when present
  BEGIN
    v_uid := NULLIF((SELECT auth.uid())::text, '');
  EXCEPTION WHEN OTHERS THEN
    v_uid := NULL;
  END;
  IF v_uid IS NOT NULL THEN
    RETURN v_uid;
  END IF;

  -- 2) Fallback: verify custom session token strictly against app_private.account_sessions.token_hash (SHA-256)
  IF p_token IS NOT NULL AND length(btrim(p_token)) >= 16
     AND to_regclass('app_private.account_sessions') IS NOT NULL THEN
    v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
    SELECT s.user_id::text
      INTO v_uid
      FROM app_private.account_sessions s
     WHERE s.token_hash = v_hash
       AND (s.expires_at IS NULL OR s.expires_at > now())
     LIMIT 1;
    IF v_uid IS NOT NULL THEN
      RETURN v_uid;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION app_private.resolve_actor_user_id(text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. CORE SMART SAVE & SESSION LOCK RPCs
-- ============================================================================

-- 4A. Claim exclusive single-device session (invalidates any previous device session!)
CREATE OR REPLACE FUNCTION public.claim_game_session(
  p_device_info text DEFAULT '',
  p_token       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid         text;
  v_new_session uuid := gen_random_uuid();
  v_device      text := public.sanitize_game_text(COALESCE(p_device_info, ''), 120);
  v_row         public.game_saves%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  INSERT INTO public.game_saves (user_id, save_payload, session_token, save_revision, device_info, schema_version, updated_at)
  VALUES (v_uid, '{}'::jsonb, v_new_session, 1, v_device, 20, now())
  ON CONFLICT (user_id) DO UPDATE
    SET session_token = EXCLUDED.session_token,
        device_info   = EXCLUDED.device_info
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'session_token', v_row.session_token,
    'save_revision', v_row.save_revision,
    'schema_version', v_row.schema_version,
    'payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END,
    'last_cloud_save_at', v_row.last_cloud_save_at
  );
END;
$$;

-- 4B. Smart Hybrid Save RPC with Session Lock + Optimistic Revision + Rate Limit + Sanity Check + 3-Slot Backup
CREATE OR REPLACE FUNCTION public.smart_save_player(
  p_session_token     uuid,
  p_expected_revision bigint,
  p_is_milestone      boolean DEFAULT false,
  p_milestone_reason  text    DEFAULT 'periodic',
  p_payload           jsonb   DEFAULT '{}'::jsonb,
  p_token             text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid            text;
  v_row            public.game_saves%ROWTYPE;
  v_elapsed_sec    numeric;
  v_elapsed_min    numeric;
  v_old_p          jsonb;
  v_new_p          jsonb;
  v_old_gold       bigint;
  v_new_gold       bigint;
  v_old_lv         integer;
  v_new_lv         integer;
  v_new_crystal    bigint;
  v_new_hp         numeric;
  v_new_mp         numeric;
  v_bag_len        integer;
  v_reason         text := public.sanitize_game_text(COALESCE(p_milestone_reason, 'periodic'), 48);
  v_clean_payload  jsonb;
  v_clean_name     text;
  v_clean_sect     text;
  v_max_gold_delta bigint;
  v_max_lv_delta   integer;
  v_forged_furnace text;
  v_old_divine_cnt integer := 0;
  v_new_divine_cnt integer := 0;
  v_backup_time_ok boolean := false;
  v_backup_lv_ok   boolean := false;
  v_backup_div_ok  boolean := false;
  v_backup_reason  text;
  v_did_backup     boolean := false;
  v_slot           integer;
  v_new_rev        bigint;
  v_schema_ver     integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR jsonb_typeof(p_payload->'P') <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'Dữ liệu lưu không hợp lệ.');
  END IF;

  -- Lock player save row strictly for atomic revision & session verification
  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'Chưa khởi tạo phiên Cloud.');
  END IF;

  -- 1) Exclusive Session Token Verification
  IF v_row.session_token IS NULL OR p_session_token IS NULL OR v_row.session_token <> p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'Tài khoản vừa đăng nhập ở thiết bị khác — Phiên hiện tại đã tạm dừng để bảo vệ dữ liệu.'
    );
  END IF;

  -- 2) Optimistic Concurrency Control (prevent stale local overwrite of newer cloud save)
  IF p_expected_revision IS NULL OR v_row.save_revision <> p_expected_revision THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'REVISION_CONFLICT',
      'server_revision', v_row.save_revision,
      'server_payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END,
      'last_cloud_save_at', v_row.last_cloud_save_at
    );
  END IF;

  -- 3) Tiered Rate Limiting (20s periodic / 2s milestone anti-spam)
  v_elapsed_sec := CASE
    WHEN v_row.last_cloud_save_at IS NULL THEN 999999
    ELSE GREATEST(0, EXTRACT(EPOCH FROM (now() - v_row.last_cloud_save_at)))
  END;

  IF NOT COALESCE(p_is_milestone, false) AND v_elapsed_sec < 20 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'retry_after_sec', CEIL(20 - v_elapsed_sec)::integer
    );
  ELSIF COALESCE(p_is_milestone, false) AND v_elapsed_sec < 2 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'retry_after_sec', CEIL(2 - v_elapsed_sec)::integer
    );
  END IF;

  -- 4) Server-Authoritative Sanity Checks (anti-F12 tamper, silent cheat_flags logging)
  v_old_p       := COALESCE(v_row.save_payload->'P', '{}'::jsonb);
  v_new_p       := p_payload->'P';
  v_old_gold    := COALESCE(NULLIF(v_old_p->>'gold', '')::bigint, 0);
  v_new_gold    := COALESCE(NULLIF(v_new_p->>'gold', '')::bigint, 0);
  v_old_lv      := COALESCE(NULLIF(v_old_p->>'lv', '')::integer, 1);
  v_new_lv      := COALESCE(NULLIF(v_new_p->>'lv', '')::integer, 1);
  v_new_crystal := COALESCE(NULLIF(v_new_p->>'spiritCrystal', '')::bigint, 0);
  v_new_hp      := COALESCE(NULLIF(v_new_p->>'hp', '')::numeric, 1);
  v_new_mp      := COALESCE(NULLIF(v_new_p->>'mp', '')::numeric, 0);
  v_bag_len     := CASE WHEN jsonb_typeof(v_new_p->'bag') = 'array' THEN jsonb_array_length(v_new_p->'bag') ELSE 0 END;

  -- Structural bounds check
  IF v_new_gold < 0 OR v_new_crystal < 0 OR v_new_hp < 0 OR v_new_mp < 0 OR v_new_lv < 1 OR v_new_lv > 108 OR v_bag_len > 125 THEN
    INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
    VALUES (
      v_uid,
      'INVALID_BOUNDS',
      'high',
      jsonb_build_object('gold', v_new_gold, 'crystal', v_new_crystal, 'lv', v_new_lv, 'bag_len', v_bag_len, 'reason', v_reason)
    );
    RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Dữ liệu nhân vật vượt ngưỡng hợp lệ.');
  END IF;

  -- Delta-per-elapsed-time check (only when an existing save already exists on server)
  IF v_row.save_payload <> '{}'::jsonb AND v_old_p <> '{}'::jsonb THEN
    v_elapsed_min    := GREATEST(1, LEAST(1440, v_elapsed_sec / 60.0));
    v_max_gold_delta := GREATEST(250000, FLOOR(v_elapsed_min * 60000)::bigint);
    v_max_lv_delta   := GREATEST(18, CEIL(v_elapsed_min * 4)::integer);

    IF (v_new_gold - v_old_gold) > v_max_gold_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (
        v_uid,
        'GOLD_SPIKE',
        'high',
        jsonb_build_object('old_gold', v_old_gold, 'new_gold', v_new_gold, 'delta', v_new_gold - v_old_gold, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason)
      );
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Biến động Linh Thạch bất thường.');
    END IF;

    IF (v_new_lv - v_old_lv) > v_max_lv_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (
        v_uid,
        'LEVEL_JUMP',
        'high',
        jsonb_build_object('old_lv', v_old_lv, 'new_lv', v_new_lv, 'delta', v_new_lv - v_old_lv, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason)
      );
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Bước nhảy Cảnh Giới bất thường.');
    END IF;
  END IF;

  -- Cross-check Divine Unique Furnaces in bag/active against world_global_registry (if table exists)
  IF to_regclass('public.world_global_registry') IS NOT NULL AND jsonb_typeof(v_new_p->'bag') = 'array' THEN
    SELECT r.item_id
      INTO v_forged_furnace
      FROM jsonb_array_elements(v_new_p->'bag') AS elem
      JOIN public.world_global_registry r
        ON r.category = 'divine_pool_furnaces'
       AND r.item_id = COALESCE(elem->>'furnaceId', elem->>'id')
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true
       AND r.owner_account_id IS NOT NULL
       AND r.owner_account_id <> v_uid
     LIMIT 1;

    IF v_forged_furnace IS NOT NULL THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'DIVINE_OWNERSHIP_FORGERY', 'critical', jsonb_build_object('item_id', v_forged_furnace));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Vật phẩm Cấp Thần không khớp sổ Thiên Đạo.');
    END IF;
  END IF;

  -- 5) Sanitize user-controlled text fields inside payload against stored XSS
  v_clean_payload := p_payload;
  v_clean_name := public.sanitize_game_text(COALESCE(v_new_p->>'name', 'Tu Sĩ'), 40);
  IF v_clean_name = '' THEN v_clean_name := 'Tu Sĩ'; END IF;
  v_clean_payload := jsonb_set(v_clean_payload, '{P,name}', to_jsonb(v_clean_name), true);

  IF jsonb_typeof(v_new_p->'sect') = 'object' AND (v_new_p->'sect'->>'name') IS NOT NULL THEN
    v_clean_sect := public.sanitize_game_text(v_new_p->'sect'->>'name', 48);
    IF v_clean_sect <> '' THEN
      v_clean_payload := jsonb_set(v_clean_payload, '{P,sect,name}', to_jsonb(v_clean_sect), true);
    END IF;
  END IF;

  -- 6) Server-Verified 3-Slot Rotating Backup Snapshot
  --    NEVER trusts client p_milestone_reason / p_is_milestone to rotate backups (prevents 3-slot wipe spam).
  --    Only rotates when server proves: (a) >= 15 minutes elapsed since last_backup_at, OR
  --    (b) genuine progression (new_lv > old_lv OR net gain of valid isDivineUnique items).
  --    'pre_restore' is strictly reserved for restore_save_backup().
  IF jsonb_typeof(v_old_p->'bag') = 'array' THEN
    SELECT count(*)::integer
      INTO v_old_divine_cnt
      FROM jsonb_array_elements(v_old_p->'bag') AS elem
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true;
  END IF;

  IF jsonb_typeof(v_new_p->'bag') = 'array' THEN
    SELECT count(*)::integer
      INTO v_new_divine_cnt
      FROM jsonb_array_elements(v_new_p->'bag') AS elem
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true;
  END IF;

  v_backup_time_ok := (v_row.last_backup_at IS NULL OR (now() - v_row.last_backup_at) >= interval '15 minutes');
  v_backup_lv_ok   := (v_old_p <> '{}'::jsonb AND v_new_lv > v_old_lv);
  v_backup_div_ok  := (v_old_p <> '{}'::jsonb AND v_new_divine_cnt > v_old_divine_cnt);

  IF v_row.save_payload <> '{}'::jsonb AND (v_backup_time_ok OR v_backup_lv_ok OR v_backup_div_ok) THEN
    v_backup_reason := CASE
      WHEN v_backup_div_ok THEN 'divine_drop'
      WHEN v_backup_lv_ok  THEN 'breakthrough'
      ELSE 'periodic'
    END;
    v_slot := ((v_row.save_revision - 1) % 3)::integer + 1;
    INSERT INTO public.player_save_backups (user_id, slot_index, save_revision, schema_version, reason, payload, created_at)
    VALUES (v_uid, v_slot, v_row.save_revision, COALESCE(v_row.schema_version, 20), v_backup_reason, v_row.save_payload, now())
    ON CONFLICT (user_id, slot_index) DO UPDATE
      SET save_revision  = EXCLUDED.save_revision,
          schema_version = EXCLUDED.schema_version,
          reason         = EXCLUDED.reason,
          payload        = EXCLUDED.payload,
          created_at     = EXCLUDED.created_at;
    v_did_backup := true;
  END IF;

  -- 7) Commit new revision atomically (syncing summary metadata columns too)
  v_new_rev    := v_row.save_revision + 1;
  v_schema_ver := GREATEST(1, COALESCE(NULLIF(v_clean_payload->>'v', '')::integer, 20));

  UPDATE public.game_saves
     SET character_name     = v_clean_name,
         soul_idx           = COALESCE(NULLIF(v_new_p->>'soulIdx', '')::integer, soul_idx),
         level              = v_new_lv,
         gold               = v_new_gold,
         spirit_crystal     = v_new_crystal,
         save_version       = v_schema_ver,
         save_payload       = v_clean_payload,
         save_revision      = v_new_rev,
         schema_version     = v_schema_ver,
         last_cloud_save_at = now(),
         last_backup_at     = CASE WHEN v_did_backup THEN now() ELSE last_backup_at END,
         updated_at         = now()
   WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'last_cloud_save_at', now(),
    'backed_up', v_did_backup
  );
END;
$$;

-- 4C. List up to 3 Rotating Backups belonging strictly to acting player
CREATE OR REPLACE FUNCTION public.list_save_backups(
  p_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid   text;
  v_items jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'backups', '[]'::jsonb);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'slot_index', b.slot_index,
        'save_revision', b.save_revision,
        'schema_version', b.schema_version,
        'reason', b.reason,
        'created_at', b.created_at,
        'char_name', COALESCE(b.payload->'P'->>'name', 'Tu Sĩ'),
        'lv', COALESCE(NULLIF(b.payload->'P'->>'lv', '')::integer, 1),
        'gold', COALESCE(NULLIF(b.payload->'P'->>'gold', '')::bigint, 0)
      )
      ORDER BY b.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.player_save_backups b
  WHERE b.user_id = v_uid;

  RETURN jsonb_build_object('ok', true, 'backups', v_items);
END;
$$;

-- 4D. Restore Backup Slot Safely (verifies session_token, snapshots current save first, increments save_revision)
CREATE OR REPLACE FUNCTION public.restore_save_backup(
  p_slot_index    integer,
  p_session_token uuid,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid        text;
  v_row        public.game_saves%ROWTYPE;
  v_backup     public.player_save_backups%ROWTYPE;
  v_pre_slot   integer;
  v_new_rev    bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_slot_index IS NULL OR p_slot_index NOT BETWEEN 1 AND 3 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_SLOT', 'error', 'Mốc dự phòng phải từ 1 đến 3.');
  END IF;

  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR v_row.session_token IS NULL OR p_session_token IS NULL OR v_row.session_token <> p_session_token THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'Phiên đã bị thay thế trên thiết bị khác.');
  END IF;

  SELECT * INTO v_backup
    FROM public.player_save_backups
   WHERE user_id = v_uid AND slot_index = p_slot_index;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy mốc sao lưu này.');
  END IF;

  -- Snapshot current state into an adjacent slot BEFORE overwriting (pre_restore safety net)
  IF v_row.save_payload <> '{}'::jsonb THEN
    v_pre_slot := (p_slot_index % 3) + 1;
    INSERT INTO public.player_save_backups (user_id, slot_index, save_revision, schema_version, reason, payload, created_at)
    VALUES (v_uid, v_pre_slot, v_row.save_revision, COALESCE(v_row.schema_version, 20), 'pre_restore', v_row.save_payload, now())
    ON CONFLICT (user_id, slot_index) DO UPDATE
      SET save_revision  = EXCLUDED.save_revision,
          schema_version = EXCLUDED.schema_version,
          reason         = EXCLUDED.reason,
          payload        = EXCLUDED.payload,
          created_at     = EXCLUDED.created_at;
  END IF;

  v_new_rev := v_row.save_revision + 1;

  UPDATE public.game_saves
     SET character_name     = COALESCE(NULLIF(public.sanitize_game_text(v_backup.payload->'P'->>'name', 40), ''), character_name),
         level              = GREATEST(1, COALESCE(NULLIF(v_backup.payload->'P'->>'lv', '')::integer, level)),
         gold               = GREATEST(0, COALESCE(NULLIF(v_backup.payload->'P'->>'gold', '')::bigint, gold)),
         spirit_crystal     = GREATEST(0, COALESCE(NULLIF(v_backup.payload->'P'->>'spiritCrystal', '')::bigint, spirit_crystal)),
         save_version       = v_backup.schema_version,
         save_payload       = v_backup.payload,
         save_revision      = v_new_rev,
         schema_version     = v_backup.schema_version,
         last_cloud_save_at = now(),
         last_backup_at     = now(),
         updated_at         = now()
   WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'payload', v_backup.payload,
    'restored_from_revision', v_backup.save_revision
  );
END;
$$;

-- ============================================================================
-- 5. HARDENED ATOMIC MARKET PURCHASE (DETERMINISTIC LOCK ORDER) & CHAT XSS/RATE-LIMIT
-- ============================================================================

-- Deadlock-free 2-party atomic market purchase: locks listing + buyer/seller game_saves in ASC user_id order
CREATE OR REPLACE FUNCTION public.rpc_market_buy_listing_safe(
  p_listing_id text,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_buyer_uid   text;
  v_seller_uid  text;
  v_price       bigint;
  v_fee         bigint;
  v_net         bigint;
  v_item        jsonb;
  v_item_name   text;
  v_seller_name text;
  v_buyer_name  text;
  v_buyer_row   public.game_saves%ROWTYPE;
  v_buyer_gold  bigint;
  v_buyer_bag   jsonb;
  v_new_gold    bigint;
  v_new_bag     jsonb;
  v_lock_uid    text;
BEGIN
  v_buyer_uid := app_private.resolve_actor_user_id(p_token);
  IF v_buyer_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập để giao dịch.');
  END IF;

  IF to_regclass('public.market_listings') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAVAILABLE', 'error', 'Chợ chưa được khởi tạo.');
  END IF;

  -- Lock listing row first so double-clicks / parallel buyers cannot buy the same item twice
  SELECT seller_user_id, seller_name, price_gold, item_name, item_json
    INTO v_seller_uid, v_seller_name, v_price, v_item_name, v_item
    FROM public.market_listings
   WHERE id = p_listing_id AND status = 'active'
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'LISTING_GONE', 'error', 'Vật phẩm đã có người mua hoặc bị gỡ.');
  END IF;

  IF v_seller_uid = v_buyer_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SELF_TRADE', 'error', 'Không thể tự mua vật phẩm của chính mình.');
  END IF;

  -- Acquire deterministic row locks on buyer & seller saves in strictly ascending user_id order (prevents deadlocks!)
  FOR v_lock_uid IN
    SELECT user_id
      FROM public.game_saves
     WHERE user_id IN (v_buyer_uid, v_seller_uid)
     ORDER BY user_id ASC
     FOR UPDATE
  LOOP
    NULL;
  END LOOP;

  SELECT * INTO v_buyer_row FROM public.game_saves WHERE user_id = v_buyer_uid;
  IF NOT FOUND OR v_buyer_row.save_payload = '{}'::jsonb THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_SAVE', 'error', 'Không tìm thấy hồ sơ người mua.');
  END IF;

  v_buyer_gold := COALESCE(NULLIF(v_buyer_row.save_payload->'P'->>'gold', '')::bigint, 0);
  v_buyer_bag  := COALESCE(v_buyer_row.save_payload->'P'->'bag', '[]'::jsonb);
  v_buyer_name := COALESCE(NULLIF(public.sanitize_game_text(v_buyer_row.save_payload->'P'->>'name', 40), ''), 'Tu Sĩ');

  IF v_buyer_gold < v_price THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_FUNDS', 'error', 'Không đủ Linh Thạch!');
  END IF;

  IF jsonb_typeof(v_buyer_bag) = 'array' AND jsonb_array_length(v_buyer_bag) >= 125 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL', 'error', 'Túi đồ đã đầy (125/125)! Hãy dọn bớt ô.');
  END IF;

  v_new_gold := v_buyer_gold - v_price;
  v_new_bag  := CASE WHEN jsonb_typeof(v_buyer_bag) = 'array' THEN v_buyer_bag || jsonb_build_array(v_item) ELSE jsonb_build_array(v_item) END;
  v_fee      := floor(v_price * 0.05)::bigint;
  v_net      := GREATEST(1, v_price - v_fee);

  UPDATE public.market_listings
     SET status        = 'sold',
         buyer_user_id = v_buyer_uid,
         buyer_name    = v_buyer_name,
         sold_at       = now()
   WHERE id = p_listing_id;

  UPDATE public.game_saves
     SET gold = v_new_gold,
         save_payload = jsonb_set(
           jsonb_set(save_payload, '{P,gold}', to_jsonb(v_new_gold), true),
           '{P,bag}', v_new_bag, true
         ),
         save_revision      = save_revision + 1,
         last_cloud_save_at = now(),
         updated_at         = now()
   WHERE user_id = v_buyer_uid;

  IF to_regclass('public.market_payouts') IS NOT NULL THEN
    INSERT INTO public.market_payouts (seller_user_id, buyer_name, item_name, gross_gold, fee_gold, net_gold, claimed, created_at)
    VALUES (v_seller_uid, v_buyer_name, COALESCE(v_item_name, COALESCE(v_item->>'n', 'Vật Phẩm')), v_price, v_fee, v_net, false, now());
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'item', v_item,
    'price', v_price,
    'sellerName', public.sanitize_game_text(v_seller_name, 40),
    'serverGold', v_new_gold,
    'save_revision', v_buyer_row.save_revision + 1
  );
END;
$$;

-- Hardened World Chat RPC (server-derived actor, 2-second rate limit, strict HTML/XSS stripping)
CREATE OR REPLACE FUNCTION public.rpc_chat_post_message(
  p_token       text,
  p_id          text,
  p_channel     text,
  p_sender_name text,
  p_body        text,
  p_item_card   jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid        text;
  v_last_at    timestamptz;
  v_safe_chan  text;
  v_safe_name  text;
  v_safe_body  text;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập để chat Cloud.');
  END IF;

  IF to_regclass('public.world_chat_messages') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAVAILABLE', 'error', 'Bảng chat chưa tồn tại.');
  END IF;

  -- Enforce 2-second per-user chat rate limit on server
  SELECT max(created_at)
    INTO v_last_at
    FROM public.world_chat_messages
   WHERE sender_user_id = v_uid;

  IF v_last_at IS NOT NULL AND EXTRACT(EPOCH FROM (now() - v_last_at)) < 2.0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'error', 'Bạn nhắn quá nhanh — vui lòng đợi 2 giây giữa mỗi tin.');
  END IF;

  v_safe_chan := CASE WHEN p_channel IN ('world', 'trade') THEN p_channel ELSE 'world' END;
  v_safe_name := public.sanitize_game_text(COALESCE(p_sender_name, 'Tu Sĩ'), 32);
  IF v_safe_name = '' OR lower(v_safe_name) IN ('admin', 'gm', 'mod', 'system', 'thiên đạo', 'hệ thống') THEN
    v_safe_name := 'Tu Sĩ';
  END IF;

  v_safe_body := public.sanitize_game_text(COALESCE(p_body, ''), 200);
  IF v_safe_body = '' AND p_item_card IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EMPTY_BODY', 'error', 'Nội dung tin nhắn không được để trống.');
  END IF;

  INSERT INTO public.world_chat_messages (id, channel, sender_user_id, sender_name, body, item_card, created_at)
  VALUES (
    COALESCE(NULLIF(public.sanitize_game_text(p_id, 64), ''), 'msg_' || replace(gen_random_uuid()::text, '-', '')),
    v_safe_chan,
    v_uid,
    v_safe_name,
    v_safe_body,
    p_item_card,
    now()
  );

  RETURN jsonb_build_object('ok', true, 'sender', v_safe_name, 'body', v_safe_body);
END;
$$;

-- ============================================================================
-- 6. CLOSE LEGACY RPC BACKDOORS (PREVENT BYPASSING SESSION LOCK / SANITY / LOCKS)
-- ============================================================================
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT n.nspname AS schema_name,
           p.proname AS func_name,
           pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'rpc_save_game',
         'rpc_market_buy_listing',
         'rpc_save_player_raw',
         'rpc_overwrite_save'
       )
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated',
      rec.schema_name, rec.func_name, rec.args
    );
  END LOOP;
END $$;

-- Grant execute strictly to anon/authenticated for verified RPCs (functions internally verify auth.uid() / session token)
GRANT EXECUTE ON FUNCTION public.sanitize_game_text(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_game_session(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.smart_save_player(uuid, bigint, boolean, text, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_save_backups(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_save_backup(integer, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_market_buy_listing_safe(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_chat_post_message(text, text, text, text, text, jsonb) TO anon, authenticated;

COMMIT;
