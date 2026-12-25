-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 014: NON-OVERLAPPING SECT LAND CLAIM & SOFT LAND RELEASE
--
-- Target: Supabase PostgreSQL (100% idempotent, ZERO DROP / DELETE / TRUNCATE!)
-- Core Guarantees:
--   1. Adds authoritative AABB footprint bounds & soft-release columns on
--      public.open_world_sects:
--        - footprint_min_x, footprint_max_x, footprint_min_y, footprint_max_y
--        - land_status ('active' | 'disbanded' | 'conquered')
--        - released_at (timestamptz)
--        - previous_leader_user_id (text — preserves audit trail while freeing
--          UNIQUE(leader_user_id) on soft release without DELETE/DROP!)
--   2. Advisory transaction lock `pg_advisory_xact_lock` per zone_id in
--      `rpc_sect_claim_land` + strict AABB overlap check (padding = 120px)
--      returning `{ ok: false, code: 'LAND_ALREADY_OCCUPIED', error: 'LAND_ALREADY_OCCUPIED', message: ... }`.
--   3. New RPC `rpc_sect_disband(p_sect_id, p_token)`: soft-releases sect
--      (`status = 'fallen'`, `land_status = 'disbanded'`, `flag_alive = false`,
--      `released_at = now()`, frees `leader_user_id`) so the land immediately
--      becomes 100% unclaimed for ANY player to build on!
--   4. Upgrades `rpc_sect_flag_circle_tick`: when flag capture reaches 100%,
--      soft-releases sect (`status = 'fallen'`, `land_status = 'conquered'`,
--      `flag_alive = false`, `released_at = now()`, frees `leader_user_id`)
--      so conquered land immediately returns to unclaimed!
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTEND public.open_world_sects (Strictly additive — ZERO DROP/DELETE/TRUNCATE)
-- ============================================================================
ALTER TABLE public.open_world_sects
  ADD COLUMN IF NOT EXISTS footprint_min_x         numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS footprint_max_x         numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS footprint_min_y         numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS footprint_max_y         numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS land_status             text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS released_at             timestamptz,
  ADD COLUMN IF NOT EXISTS previous_leader_user_id text;

-- Add CHECK constraint for land_status idempotently without DROP
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.open_world_sects'::regclass
       AND conname = 'open_world_sects_land_status_chk'
  ) THEN
    ALTER TABLE public.open_world_sects
      ADD CONSTRAINT open_world_sects_land_status_chk
      CHECK (land_status IN ('active', 'disbanded', 'conquered'));
  END IF;
END $$;

-- Backfill AABB footprint coordinates for existing sects (strictly with WHERE clause)
UPDATE public.open_world_sects
   SET footprint_min_x = round((center_x - GREATEST(radius, compound_w * 0.5))::numeric, 2),
       footprint_max_x = round((center_x + GREATEST(radius, compound_w * 0.5))::numeric, 2),
       footprint_min_y = round((center_y - GREATEST(radius, compound_h * 0.5))::numeric, 2),
       footprint_max_y = round((center_y + GREATEST(radius, compound_h * 0.5))::numeric, 2)
 WHERE footprint_max_x <= footprint_min_x
    OR footprint_max_y <= footprint_min_y;

-- Backfill land_status for any legacy fallen/inactive sects
UPDATE public.open_world_sects
   SET land_status = 'conquered',
       released_at = COALESCE(released_at, updated_at, now()),
       previous_leader_user_id = COALESCE(previous_leader_user_id, leader_user_id),
       leader_user_id = CASE
         WHEN leader_user_id LIKE 'released:%' THEN leader_user_id
         ELSE 'released:' || id::text
       END
 WHERE (status = 'fallen' OR flag_alive = false)
   AND land_status = 'active';

-- Composite index for fast active-zone AABB queries
CREATE INDEX IF NOT EXISTS idx_open_world_sects_active_zone
  ON public.open_world_sects (zone_id, status, land_status);

-- Keep strict RLS & Realtime publication
ALTER TABLE public.open_world_sects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated;
ALTER TABLE public.open_world_sects REPLICA IDENTITY FULL;

-- ============================================================================
-- 2. UPGRADE rpc_sect_claim_land (Advisory Lock + Exact AABB + 120px Padding)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_claim_land(
  p_sect_name        text,
  p_zone_id          text,
  p_center_x         double precision,
  p_center_y         double precision,
  p_radius           double precision DEFAULT 1400,
  p_token            text DEFAULT NULL,
  p_founder_class_id text DEFAULT 'kiem_tu'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_clean_name text := public.sanitize_game_text(COALESCE(p_sect_name, ''), 32);
  v_clean_zone text := public.sanitize_game_text(COALESCE(p_zone_id, '0'), 24);
  v_clean_cls  text := COALESCE(NULLIF(regexp_replace(lower(btrim(COALESCE(p_founder_class_id, 'kiem_tu'))), '[^a-z0-9_]', '', 'g'), ''), 'kiem_tu');
  v_radius     double precision := GREATEST(620, LEAST(1800, COALESCE(p_radius, 1400)));
  v_comp_w     double precision := GREATEST(2200, v_radius * 2);
  v_comp_h     double precision := GREATEST(2800, v_radius * 2);
  v_half_w     double precision := GREATEST(v_radius, v_comp_w * 0.5);
  v_half_h     double precision := GREATEST(v_radius, v_comp_h * 0.5);
  v_new_min_x  numeric := round((p_center_x - v_half_w)::numeric, 2);
  v_new_max_x  numeric := round((p_center_x + v_half_w)::numeric, 2);
  v_new_min_y  numeric := round((p_center_y - v_half_h)::numeric, 2);
  v_new_max_y  numeric := round((p_center_y + v_half_h)::numeric, 2);
  v_padding    numeric := 120;
  v_init_cost  bigint := 1000;
  v_conflict   record;
  v_cost_res   jsonb;
  v_sect       public.open_world_sects%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'UNAUTHORIZED', 'message', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF char_length(v_clean_name) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NAME', 'error', 'INVALID_NAME', 'message', 'Tên Sơn Môn phải dài từ 2 đến 32 ký tự.');
  END IF;

  IF p_center_x IS NULL OR p_center_y IS NULL OR p_center_x < 0 OR p_center_y < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_COORDS', 'error', 'INVALID_COORDS', 'message', 'Tọa độ cắm cờ không hợp lệ.');
  END IF;

  -- Transaction-scoped advisory lock per zone prevents 2 concurrent players claiming overlapping land!
  PERFORM pg_advisory_xact_lock(hashtext('sect_land_' || COALESCE(v_clean_zone, '0')));

  -- Ensure actor does not already lead or belong to an active sect
  IF EXISTS (
    SELECT 1 FROM public.open_world_sects s
     WHERE s.land_status = 'active'
       AND s.flag_alive = true
       AND s.status IN ('active', 'under_siege')
       AND (lower(s.leader_user_id) = lower(v_uid) OR v_uid = ANY(s.member_ids))
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_IN_SECT',
      'error', 'ALREADY_IN_SECT',
      'message', 'Bạn đã sở hữu hoặc đang thuộc một Sơn Môn khác!'
    );
  END IF;

  -- Soft-detach any legacy inactive record still carrying this actor's leader_user_id (ZERO DELETE!)
  UPDATE public.open_world_sects
     SET previous_leader_user_id = COALESCE(previous_leader_user_id, leader_user_id),
         leader_user_id = 'released:' || id::text,
         member_ids = '{}'::text[],
         released_at = COALESCE(released_at, now()),
         updated_at = now()
   WHERE lower(leader_user_id) = lower(v_uid)
     AND (land_status <> 'active' OR flag_alive = false OR status = 'fallen');

  -- Strict authoritative AABB overlap check (+120px safety buffer) against ALL active sects in the same zone
  SELECT s.id, s.sect_name INTO v_conflict
    FROM public.open_world_sects s
   WHERE s.zone_id = v_clean_zone
     AND s.land_status = 'active'
     AND s.flag_alive = true
     AND s.status IN ('active', 'under_siege')
     AND NOT (
       v_new_max_x + v_padding < s.footprint_min_x OR
       v_new_min_x - v_padding > s.footprint_max_x OR
       v_new_max_y + v_padding < s.footprint_min_y OR
       v_new_min_y - v_padding > s.footprint_max_y
     )
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'LAND_ALREADY_OCCUPIED',
      'error', 'LAND_ALREADY_OCCUPIED',
      'conflict_sect_id', v_conflict.id,
      'conflict_sect_name', v_conflict.sect_name,
      'message', format('Khu đất này đã có Sơn Môn [%s] chiếm giữ, không thể đặt chồng lên!', v_conflict.sect_name)
    );
  END IF;

  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_init_cost, true);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  INSERT INTO public.open_world_sects (
    sect_name, leader_user_id, leader_name, zone_id,
    center_x, center_y, radius, compound_w, compound_h, gate_angle,
    footprint_min_x, footprint_max_x, footprint_min_y, footprint_max_y,
    level, wall_level, gate_hp, gate_max_hp,
    gate_policy, inner_gate_hp, inner_gate_max_hp,
    flag_circle_radius, flag_capture_progress, flag_alive, defense_logs,
    buildings, member_ids, member_roles, assembly_open,
    status, land_status, released_at,
    shield_until, siege_vulnerable,
    founder_class_id, facilities, npc_disciples, sect_warehouse, last_harvest_at
  ) VALUES (
    v_clean_name, v_uid, COALESCE(v_cost_res->>'player_name', 'Tông Chủ'), v_clean_zone,
    p_center_x, p_center_y, v_radius, v_comp_w, v_comp_h, 1.5708,
    v_new_min_x, v_new_max_x, v_new_min_y, v_new_max_y,
    1, 1, 5000, 5000,
    'open', 15000, 15000,
    130, 0, true, '[]'::jsonb,
    jsonb_build_object(
      'main_hall', 1, 'disciple_dorm', 1, 'elder_pavilion', 1, 'library_pavilion', 1,
      'alchemy_pavilion', 1, 'forge_pavilion', 1, 'treasury_vault', 0, 'watchtower', 1, 'spirit_array', 0
    ),
    ARRAY[v_uid],
    jsonb_build_object(v_uid, 'leader'),
    false,
    'active', 'active', NULL,
    now() + interval '15 minutes',
    false,
    v_clean_cls,
    app_private.default_living_sect_facilities(),
    app_private.default_living_sect_disciples(),
    '{}'::jsonb,
    now()
  )
  RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gold_left', COALESCE((v_cost_res->>'gold_left')::bigint, 0),
    'save_revision', COALESCE((v_cost_res->>'save_revision')::bigint, 1)
  );
END;
$$;

-- ============================================================================
-- 3. NEW RPC: rpc_sect_disband (Soft-Release Land Immediately -> 100% Unclaimed!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_disband(
  p_sect_id uuid,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid  text;
  v_sect public.open_world_sects%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'UNAUTHORIZED', 'message', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'NOT_FOUND', 'message', 'Sơn Môn không tồn tại.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'FORBIDDEN', 'message', 'Chỉ Tông Chủ mới có quyền giải tán Sơn Môn!');
  END IF;

  IF v_sect.land_status <> 'active' OR NOT v_sect.flag_alive THEN
    RETURN jsonb_build_object('ok', true, 'already_released', true, 'sect', to_jsonb(v_sect));
  END IF;

  -- Soft release: marks land_status='disbanded', status='fallen', flag_alive=false, frees leader_user_id & clears sect NPCs
  UPDATE public.open_world_sects
     SET status                  = 'fallen',
         land_status             = 'disbanded',
         flag_alive              = false,
         released_at             = now(),
         previous_leader_user_id = leader_user_id,
         leader_user_id          = 'released:' || id::text,
         member_ids              = '{}'::text[],
         member_roles            = '{}'::jsonb,
         npc_disciples           = '[]'::jsonb,
         capturer_user_id        = NULL,
         capturer_name           = NULL,
         flag_capturing_user_id  = NULL,
         flag_capturing_name     = NULL,
         updated_at              = now()
   WHERE id = p_sect_id
     AND land_status = 'active'
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'released', true,
    'land_status', 'disbanded',
    'sect_id', v_sect.id,
    'sect', to_jsonb(v_sect)
  );
END;
$$;

-- ============================================================================
-- 4. UPGRADE rpc_sect_flag_circle_tick (On 100% Capture -> land_status='conquered',
--    released_at=now(), frees leader_user_id -> Land Immediately Unclaimed!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_flag_circle_tick(
  p_sect_id  uuid,
  p_player_x double precision,
  p_player_y double precision,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid         text;
  v_actor_name  text;
  v_sect        public.open_world_sects%ROWTYPE;
  v_fx          double precision;
  v_fy          double precision;
  v_dist        double precision;
  v_gap_sec     double precision;
  v_dt_sec      double precision;
  v_prog        numeric(5,2);
  v_flag_fallen boolean := false;
  v_logs        jsonb;
  v_entry       jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  IF lower(v_sect.leader_user_id) = lower(v_uid) OR v_uid = ANY(v_sect.member_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_CAPTURE_OWN', 'error', 'Không thể chiếm Cờ của chính Sơn Môn mình!');
  END IF;

  IF NOT v_sect.flag_alive OR v_sect.land_status <> 'active' THEN
    RETURN jsonb_build_object('ok', true, 'flag_fallen', true, 'flag_alive', false, 'land_status', v_sect.land_status, 'flag_capture_progress', 100, 'sect', to_jsonb(v_sect));
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SHIELD_ACTIVE', 'error', 'Sơn Môn đang trong thời gian Khiên Bảo Vệ tân thủ!');
  END IF;

  IF v_sect.gate_policy = 'closed' AND v_sect.gate_hp > 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'OUTER_GATE_INTACT', 'error', 'Phải phá vỡ Cổng Chính Tầng 1 trước!');
  END IF;

  IF v_sect.inner_gate_hp > 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INNER_GATE_INTACT', 'error', 'Cửa Tầng 4 (Tầng Môn Chủ) vẫn đang khóa cứng! Phải đánh vỡ Cửa Tầng 4 trước khi chiếm Cờ.');
  END IF;

  SELECT fx.flag_x, fx.flag_y INTO v_fx, v_fy
    FROM app_private.sect_flag_center_xy(v_sect.center_x, v_sect.center_y, v_sect.radius, v_sect.compound_h) fx;

  IF p_player_x IS NULL OR p_player_y IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_COORDS', 'error', 'Tọa độ không hợp lệ.');
  END IF;

  v_dist := sqrt(power(p_player_x - v_fx, 2) + power(p_player_y - v_fy, 2));
  v_logs := COALESCE(v_sect.defense_logs, '[]'::jsonb);

  IF v_dist > v_sect.flag_circle_radius THEN
    v_prog := COALESCE(v_sect.flag_capture_progress, 0);
    IF v_sect.flag_last_tick_at IS NOT NULL THEN
      v_gap_sec := EXTRACT(EPOCH FROM (now() - v_sect.flag_last_tick_at));
      IF v_gap_sec >= 5.0 AND v_prog > 0 THEN
        v_prog := GREATEST(0, round((v_prog - LEAST(100, (v_gap_sec - 5.0) * 10.0))::numeric, 2));
        UPDATE public.open_world_sects
           SET flag_capture_progress  = v_prog,
               flag_capturing_user_id = CASE WHEN v_prog <= 0 THEN NULL ELSE flag_capturing_user_id END,
               flag_capturing_name    = CASE WHEN v_prog <= 0 THEN NULL ELSE flag_capturing_name END,
               updated_at             = now()
         WHERE id = p_sect_id
         RETURNING * INTO v_sect;
      END IF;
    END IF;
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'OUTSIDE_FLAG_CIRCLE',
      'distance', round(v_dist::numeric, 1),
      'radius', v_sect.flag_circle_radius,
      'flag_capture_progress', v_sect.flag_capture_progress,
      'flag_alive', true,
      'sect', to_jsonb(v_sect)
    );
  END IF;

  v_gap_sec := CASE
    WHEN v_sect.flag_last_tick_at IS NULL THEN 999
    ELSE EXTRACT(EPOCH FROM (now() - v_sect.flag_last_tick_at))
  END;

  IF v_sect.flag_capturing_user_id IS NOT NULL
     AND lower(v_sect.flag_capturing_user_id) <> lower(v_uid)
     AND v_gap_sec < 5.0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_CAPTURING',
      'capturer_name', COALESCE(v_sect.flag_capturing_name, 'Kẻ Công Thành'),
      'error', 'Đang có người chơi khác đứng trong Vòng Tròn Cờ Trấn Phái!'
    );
  END IF;

  v_actor_name := app_private.get_actor_display_name(v_uid);

  IF v_sect.flag_capturing_user_id IS NOT NULL
     AND lower(v_sect.flag_capturing_user_id) = lower(v_uid)
     AND v_gap_sec < 5.0 THEN
    v_dt_sec := GREATEST(0, LEAST(2.5, v_gap_sec));
    v_prog   := LEAST(100, round((COALESCE(v_sect.flag_capture_progress, 0) + v_dt_sec * 5.0)::numeric, 2));
  ELSE
    v_prog := 2.50;
    v_entry := jsonb_build_object(
      'ts', now(),
      'event', 'flag_circle_entered',
      'actor_id', v_uid,
      'actor_name', v_actor_name,
      'sect_name', v_sect.sect_name,
      'detail', format('⚠️ [%s] đã xâm nhập Vòng Tròn Cờ Trấn Phái tại Tầng 4!', v_actor_name)
    );
    v_logs := app_private.append_sect_defense_log(v_logs, v_entry);
    PERFORM app_private.record_leader_offline_defense_log(v_sect.leader_user_id, v_entry);
  END IF;

  IF v_prog >= 100 THEN
    v_flag_fallen := true;
    v_entry := jsonb_build_object(
      'ts', now(),
      'event', 'flag_fallen',
      'actor_id', v_uid,
      'actor_name', v_actor_name,
      'sect_name', v_sect.sect_name,
      'detail', format('🔥 Cờ Trấn Phái [%s] đã bị [%s] hạ gục! Khu đất đã trở về Vô Chủ.', v_sect.sect_name, v_actor_name)
    );
    v_logs := app_private.append_sect_defense_log(v_logs, v_entry);
    PERFORM app_private.record_leader_offline_defense_log(v_sect.leader_user_id, v_entry);

    UPDATE public.open_world_sects
       SET flag_capture_progress   = 100,
           flag_capturing_user_id  = v_uid,
           flag_capturing_name     = v_actor_name,
           flag_last_tick_at       = now(),
           flag_alive              = false,
           siege_vulnerable        = true,
           status                  = 'fallen',
           land_status             = 'conquered',
           released_at             = now(),
           previous_leader_user_id = leader_user_id,
           leader_user_id          = 'released:' || id::text,
           member_ids              = '{}'::text[],
           member_roles            = '{}'::jsonb,
           npc_disciples           = '[]'::jsonb,
           defense_logs            = v_logs,
           updated_at              = now()
     WHERE id = p_sect_id
       AND land_status = 'active'
     RETURNING * INTO v_sect;
  ELSE
    UPDATE public.open_world_sects
       SET flag_capture_progress  = v_prog,
           flag_capturing_user_id = v_uid,
           flag_capturing_name    = v_actor_name,
           flag_last_tick_at      = now(),
           status                 = 'under_siege',
           defense_logs           = v_logs,
           updated_at             = now()
     WHERE id = p_sect_id
     RETURNING * INTO v_sect;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'flag_capture_progress', v_sect.flag_capture_progress,
    'flag_fallen', v_flag_fallen,
    'flag_alive', v_sect.flag_alive,
    'land_status', v_sect.land_status,
    'distance', round(v_dist::numeric, 1),
    'radius', v_sect.flag_circle_radius,
    'sect', to_jsonb(v_sect)
  );
END;
$$;

-- ============================================================================
-- 5. GRANTS (Strictly SECURITY DEFINER RPC-only access)
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_disband(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_disband(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_flag_circle_tick(uuid, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_flag_circle_tick(uuid, double precision, double precision, text) TO anon, authenticated;

COMMIT;

