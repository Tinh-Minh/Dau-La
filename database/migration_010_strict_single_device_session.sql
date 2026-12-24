-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 010: STRICT SINGLE-DEVICE SESSION LOCK & INSTANT KICK
--
-- Project: iogyrqqdibtstzsltgny (Supabase PostgreSQL)
-- Idempotent: Safe to re-run multiple times.
-- Architectural Invariants:
--   1. public.user_active_sessions is the SINGLE SOURCE OF TRUTH for the 1 active
--      session_token per user_id (RLS enabled, deny-all for anon/authenticated).
--   2. claim_game_session ALWAYS generates a brand-new UUID via gen_random_uuid()
--      on PostgreSQL and atomically replaces any prior device's session_token
--      (mirroring into game_saves.session_token for complete parity).
--   3. rpc_verify_active_session(p_token, p_session_token) provides ultra-fast
--      verification for Realtime Push confirmation & 5s Web Worker heartbeat.
--   4. smart_save_player, restore_save_backup & rpc_market_buy_listing_safe
--      STRICTLY verify p_session_token against user_active_sessions with ZERO
--      NULL bypass — returning error = 'SESSION_REPLACED' on any mismatch.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS app_private;

-- ============================================================================
-- 1. SINGLE SOURCE OF TRUTH TABLE: public.user_active_sessions
--    NOTE: user_id is text to match live game_saves.user_id & resolve_actor_user_id()
--    (supports both custom usr_* IDs and native Supabase Auth UUID strings).
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_active_sessions (
  user_id            text PRIMARY KEY,
  session_token      uuid NOT NULL,
  device_fingerprint text,
  claimed_at         timestamptz NOT NULL DEFAULT now(),
  last_seen_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_active_sessions_user_token
  ON public.user_active_sessions (user_id, session_token);

-- Strict RLS lockdown: ZERO direct SELECT/INSERT/UPDATE/DELETE for anon/authenticated
ALTER TABLE public.user_active_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_active_sessions FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS user_active_sessions_deny_all ON public.user_active_sessions;
CREATE POLICY user_active_sessions_deny_all ON public.user_active_sessions
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Seed existing active sessions from public.game_saves (idempotent)
INSERT INTO public.user_active_sessions (user_id, session_token, device_fingerprint, claimed_at, last_seen_at)
SELECT gs.user_id,
       gs.session_token,
       gs.device_info,
       COALESCE(gs.updated_at, now()),
       COALESCE(gs.last_cloud_save_at, gs.updated_at, now())
  FROM public.game_saves gs
 WHERE gs.session_token IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- 2. CLAIM EXCLUSIVE SESSION RPC (ALWAYS GENERATES FRESH UUID ON POSTGRESQL)
-- ============================================================================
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
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'UNAUTHORIZED',
      'error', 'UNAUTHORIZED',
      'message', 'Phiên đăng nhập không hợp lệ.'
    );
  END IF;

  -- Atomically overwrite the single active session for this user_id
  INSERT INTO public.user_active_sessions (user_id, session_token, device_fingerprint, claimed_at, last_seen_at)
  VALUES (v_uid, v_new_session, v_device, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET session_token      = EXCLUDED.session_token,
        device_fingerprint = EXCLUDED.device_fingerprint,
        claimed_at         = now(),
        last_seen_at       = now();

  -- Mirror into public.game_saves so both tables remain 100% synchronized
  INSERT INTO public.game_saves (user_id, save_payload, session_token, save_revision, device_info, schema_version, updated_at)
  VALUES (v_uid, '{}'::jsonb, v_new_session, 1, v_device, 20, now())
  ON CONFLICT (user_id) DO UPDATE
    SET session_token = EXCLUDED.session_token,
        device_info   = EXCLUDED.device_info
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'user_id', v_uid,
    'session_token', v_new_session,
    'save_revision', v_row.save_revision,
    'schema_version', v_row.schema_version,
    'payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END,
    'last_cloud_save_at', v_row.last_cloud_save_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_game_session(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_game_session(text, text) TO anon, authenticated;

-- ============================================================================
-- 3. ULTRA-LIGHTWEIGHT ACTIVE SESSION VERIFICATION RPC
--    Called on: Realtime Broadcast push verification + 5s Web Worker Heartbeat
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_verify_active_session(
  p_token         text,
  p_session_token uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid           text;
  v_active_token  uuid;
  v_save_revision bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'UNAUTHORIZED',
      'error', 'SESSION_REPLACED',
      'message', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
    );
  END IF;

  IF p_session_token IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  SELECT uas.session_token
    INTO v_active_token
    FROM public.user_active_sessions uas
   WHERE uas.user_id = v_uid
   LIMIT 1;

  IF NOT FOUND OR v_active_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  UPDATE public.user_active_sessions
     SET last_seen_at = now()
   WHERE user_id = v_uid;

  SELECT COALESCE(gs.save_revision, 1)
    INTO v_save_revision
    FROM public.game_saves gs
   WHERE gs.user_id = v_uid
   LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'valid', true,
    'status', 'ACTIVE',
    'save_revision', COALESCE(v_save_revision, 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_verify_active_session(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_verify_active_session(text, uuid) TO anon, authenticated;

-- Compatibility wrapper: check_game_session delegates to the same user_active_sessions source of truth
CREATE OR REPLACE FUNCTION public.check_game_session(
  p_session_token uuid,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_res jsonb;
BEGIN
  v_res := public.rpc_verify_active_session(p_token, p_session_token);
  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.check_game_session(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_game_session(uuid, text) TO anon, authenticated;

-- ============================================================================
-- 4. HARDENED smart_save_player (STRICT user_active_sessions LOCK — ZERO BYPASS)
-- ============================================================================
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
  v_active_token   uuid;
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
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'SESSION_REPLACED', 'message', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  -- STRICT SINGLE-DEVICE SESSION LOCK (ZERO NULL BYPASS!)
  IF p_session_token IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  SELECT uas.session_token
    INTO v_active_token
    FROM public.user_active_sessions uas
   WHERE uas.user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR v_active_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR jsonb_typeof(p_payload->'P') <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'Dữ liệu lưu không hợp lệ.');
  END IF;

  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR v_row.session_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  -- Optimistic Concurrency Control
  IF p_expected_revision IS NULL OR v_row.save_revision <> p_expected_revision THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'REVISION_CONFLICT',
      'server_revision', v_row.save_revision,
      'server_payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END,
      'last_cloud_save_at', v_row.last_cloud_save_at
    );
  END IF;

  -- Tiered Rate Limiting (20s periodic / 2s milestone anti-spam)
  v_elapsed_sec := CASE
    WHEN v_row.last_cloud_save_at IS NULL THEN 999999
    ELSE GREATEST(0, EXTRACT(EPOCH FROM (now() - v_row.last_cloud_save_at)))
  END;

  IF NOT COALESCE(p_is_milestone, false) AND v_elapsed_sec < 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(20 - v_elapsed_sec)::integer);
  ELSIF COALESCE(p_is_milestone, false) AND v_elapsed_sec < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(2 - v_elapsed_sec)::integer);
  END IF;

  -- Server-Authoritative Sanity Checks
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

  IF v_new_gold < 0 OR v_new_crystal < 0 OR v_new_hp < 0 OR v_new_mp < 0 OR v_new_lv < 1 OR v_new_lv > 108 OR v_bag_len > 125 THEN
    INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
    VALUES (v_uid, 'INVALID_BOUNDS', 'high', jsonb_build_object('gold', v_new_gold, 'crystal', v_new_crystal, 'lv', v_new_lv, 'bag_len', v_bag_len, 'reason', v_reason));
    RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Dữ liệu nhân vật vượt ngưỡng hợp lệ.');
  END IF;

  IF v_row.save_payload <> '{}'::jsonb AND v_old_p <> '{}'::jsonb THEN
    v_elapsed_min    := GREATEST(1, LEAST(1440, v_elapsed_sec / 60.0));
    v_max_gold_delta := GREATEST(250000, FLOOR(v_elapsed_min * 60000)::bigint);
    v_max_lv_delta   := GREATEST(18, CEIL(v_elapsed_min * 4)::integer);

    IF (v_new_gold - v_old_gold) > v_max_gold_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'GOLD_SPIKE', 'high', jsonb_build_object('old_gold', v_old_gold, 'new_gold', v_new_gold, 'delta', v_new_gold - v_old_gold, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Biến động Linh Thạch bất thường.');
    END IF;

    IF (v_new_lv - v_old_lv) > v_max_lv_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'LEVEL_JUMP', 'high', jsonb_build_object('old_lv', v_old_lv, 'new_lv', v_new_lv, 'delta', v_new_lv - v_old_lv, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Bước nhảy Cảnh Giới bất thường.');
    END IF;
  END IF;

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

  -- Sanitize user-controlled text fields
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

  -- Server-Verified 3-Slot Rotating Backup Snapshot
  IF jsonb_typeof(v_old_p->'bag') = 'array' THEN
    SELECT count(*)::integer INTO v_old_divine_cnt
      FROM jsonb_array_elements(v_old_p->'bag') AS elem
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true;
  END IF;
  IF jsonb_typeof(v_new_p->'bag') = 'array' THEN
    SELECT count(*)::integer INTO v_new_divine_cnt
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

  UPDATE public.user_active_sessions
     SET last_seen_at = now()
   WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'last_cloud_save_at', now(),
    'backed_up', v_did_backup
  );
END;
$$;

REVOKE ALL ON FUNCTION public.smart_save_player(uuid, bigint, boolean, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.smart_save_player(uuid, bigint, boolean, text, jsonb, text) TO anon, authenticated;

-- ============================================================================
-- 5. HARDENED restore_save_backup & rpc_market_buy_listing_safe WITH SESSION LOCK
-- ============================================================================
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
  v_uid          text;
  v_active_token uuid;
  v_row          public.game_saves%ROWTYPE;
  v_backup       public.player_save_backups%ROWTYPE;
  v_pre_slot     integer;
  v_new_rev      bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'SESSION_REPLACED', 'message', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_slot_index IS NULL OR p_slot_index NOT BETWEEN 1 AND 3 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_SLOT', 'error', 'Mốc dự phòng phải từ 1 đến 3.');
  END IF;

  SELECT uas.session_token INTO v_active_token
    FROM public.user_active_sessions uas
   WHERE uas.user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR p_session_token IS NULL OR v_active_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'SESSION_REPLACED', 'message', 'Tài khoản đã được đăng nhập ở thiết bị khác');
  END IF;

  SELECT * INTO v_row FROM public.game_saves WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_row.session_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'SESSION_REPLACED', 'message', 'Tài khoản đã được đăng nhập ở thiết bị khác');
  END IF;

  SELECT * INTO v_backup FROM public.player_save_backups WHERE user_id = v_uid AND slot_index = p_slot_index;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy mốc sao lưu này.');
  END IF;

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

  UPDATE public.user_active_sessions SET last_seen_at = now() WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'payload', v_backup.payload,
    'restored_from_revision', v_backup.save_revision
  );
END;
$$;

REVOKE ALL ON FUNCTION public.restore_save_backup(integer, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_save_backup(integer, uuid, text) TO anon, authenticated;

-- Drop legacy 2-arg overload cleanly so PostgREST resolves strictly to the 3-arg session-verified RPC
DROP FUNCTION IF EXISTS public.rpc_market_buy_listing_safe(text, text);

CREATE OR REPLACE FUNCTION public.rpc_market_buy_listing_safe(
  p_listing_id    text,
  p_token         text DEFAULT NULL,
  p_session_token uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_buyer_uid    text;
  v_active_token uuid;
  v_seller_uid   text;
  v_price        bigint;
  v_fee          bigint;
  v_net          bigint;
  v_item         jsonb;
  v_item_name    text;
  v_seller_name  text;
  v_buyer_name   text;
  v_buyer_row    public.game_saves%ROWTYPE;
  v_buyer_gold   bigint;
  v_buyer_bag    jsonb;
  v_new_gold     bigint;
  v_new_bag      jsonb;
  v_lock_uid     text;
BEGIN
  v_buyer_uid := app_private.resolve_actor_user_id(p_token);
  IF v_buyer_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'SESSION_REPLACED', 'message', 'Vui lòng đăng nhập để giao dịch.');
  END IF;

  -- STRICT SINGLE-DEVICE SESSION LOCK (ZERO NULL BYPASS!)
  SELECT uas.session_token INTO v_active_token
    FROM public.user_active_sessions uas
   WHERE uas.user_id = v_buyer_uid
     FOR UPDATE;

  IF NOT FOUND OR p_session_token IS NULL OR v_active_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'SESSION_REPLACED', 'message', 'Tài khoản đã được đăng nhập ở thiết bị khác');
  END IF;

  IF to_regclass('public.market_listings') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAVAILABLE', 'error', 'Chợ chưa được khởi tạo.');
  END IF;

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

  UPDATE public.user_active_sessions SET last_seen_at = now() WHERE user_id = v_buyer_uid;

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

REVOKE ALL ON FUNCTION public.rpc_market_buy_listing_safe(text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_market_buy_listing_safe(text, text, uuid) TO anon, authenticated;

-- Re-verify legacy backdoor RPCs stay revoked
DO $$
BEGIN
  IF to_regprocedure('public.rpc_save_game(text,jsonb)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rpc_save_game(text,jsonb) FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.rpc_market_buy_listing(text,text,text,bigint)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rpc_market_buy_listing(text,text,text,bigint) FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

-- Register zero-404 auto-discovery schema markers in public.world_global_registry
DO $$
BEGIN
  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES
      (
        'system_schema:nro_session_check', 'system_schema', 'nro_session_check', 'system',
        'Migration 010 (Session Check)', false,
        jsonb_build_object('migration', '010', 'ready', true)
      ),
      (
        'system_schema:strict_single_device', 'system_schema', 'strict_single_device', 'system',
        'Migration 010 (Strict Single Device Session)', false,
        jsonb_build_object('migration', '010', 'ready', true)
      )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;

-- Notify PostgREST to reload schema cache immediately
NOTIFY pgrst, 'reload schema';

COMMIT;
