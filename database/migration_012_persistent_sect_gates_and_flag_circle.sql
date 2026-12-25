-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 012: 24/24 PERSISTENT SECT, DUAL GATES & FLAG CIRCLE
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Architecture: Single 24/24 Persistent Online World Server
--   1. Extends public.open_world_sects (NEVER drops/wipes sects when leader offline):
--        - gate_policy           ('open' | 'closed', default 'open')
--        - inner_gate_hp         (default 15000, Tier 4 Master Gate HP)
--        - inner_gate_max_hp     (default 15000)
--        - flag_circle_radius    (default 130)
--        - flag_capture_progress (0.00 -> 100.00)
--        - flag_capturing_user_id (text — matches resolve_actor_user_id & leader_user_id)
--        - flag_capturing_name   (text)
--        - flag_last_tick_at     (timestamptz)
--        - flag_alive            (boolean default true)
--        - defense_logs          (jsonb array, capped at latest 20 entries)
--   2. Server-authoritative SECURITY DEFINER RPCs (FOR UPDATE + RLS 100%):
--        - rpc_sect_set_gate_policy(p_sect_id, p_policy, p_token)
--        - rpc_sect_repair_gates(p_sect_id, p_target, p_token)
--        - rpc_sect_damage_gate(p_sect_id, p_damage, p_token) — gate_hp=0 NEVER destroys flag!
--        - rpc_sect_damage_inner_gate(p_sect_id, p_damage, p_token) — inner_gate_hp=0 unlocks Tier 4 only!
--        - rpc_sect_flag_circle_tick(p_sect_id, p_player_x, p_player_y, p_token) — anti-cheat gate & radius check!
--        - rpc_sect_flag_decay_check(p_sect_id, p_token) — decays progress back to 0 when intruder leaves!
--   3. Also mirrors critical defense logs into offline leader's game_saves so
--      returning leaders always receive their offline defense report in System Chat.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTEND public.open_world_sects (100% backward compatible, zero data loss)
-- ============================================================================
ALTER TABLE public.open_world_sects
  ADD COLUMN IF NOT EXISTS gate_policy            text NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS inner_gate_hp          integer NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS inner_gate_max_hp      integer NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS flag_circle_radius     integer NOT NULL DEFAULT 130,
  ADD COLUMN IF NOT EXISTS flag_capture_progress  numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS flag_capturing_user_id text,
  ADD COLUMN IF NOT EXISTS flag_capturing_name    text,
  ADD COLUMN IF NOT EXISTS flag_last_tick_at      timestamptz,
  ADD COLUMN IF NOT EXISTS flag_alive             boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS defense_logs           jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Update status constraint cleanly to allow 'fallen' alongside 'active' & 'under_siege'
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.open_world_sects'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.open_world_sects DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.open_world_sects
  DROP CONSTRAINT IF EXISTS open_world_sects_status_v2_chk,
  ADD CONSTRAINT open_world_sects_status_v2_chk CHECK (status IN ('active', 'under_siege', 'fallen')),
  DROP CONSTRAINT IF EXISTS open_world_sects_gate_policy_chk,
  ADD CONSTRAINT open_world_sects_gate_policy_chk CHECK (gate_policy IN ('open', 'closed')),
  DROP CONSTRAINT IF EXISTS open_world_sects_inner_gate_hp_chk,
  ADD CONSTRAINT open_world_sects_inner_gate_hp_chk CHECK (inner_gate_hp >= 0 AND inner_gate_max_hp >= 5000),
  DROP CONSTRAINT IF EXISTS open_world_sects_flag_radius_chk,
  ADD CONSTRAINT open_world_sects_flag_radius_chk CHECK (flag_circle_radius BETWEEN 80 AND 240),
  DROP CONSTRAINT IF EXISTS open_world_sects_flag_prog_chk,
  ADD CONSTRAINT open_world_sects_flag_prog_chk CHECK (flag_capture_progress >= 0 AND flag_capture_progress <= 100);

-- Keep strict RLS & Realtime publication
ALTER TABLE public.open_world_sects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated;
ALTER TABLE public.open_world_sects REPLICA IDENTITY FULL;

-- ============================================================================
-- 2. PRIVATE HELPERS (Defense Logs, Actor Name, Flag Coords, Offline Leader Log)
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.get_actor_display_name(p_user_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_payload     jsonb;
  v_active_slot integer := 0;
  v_name        text;
BEGIN
  SELECT save_payload INTO v_payload
    FROM public.game_saves
   WHERE user_id = p_user_id
   LIMIT 1;

  IF v_payload IS NULL THEN
    RETURN 'Tu Sĩ Lạ';
  END IF;

  IF v_payload ? 'activeSlot' THEN
    v_active_slot := GREATEST(0, LEAST(2, COALESCE(NULLIF(v_payload->>'activeSlot', '')::integer, 0)));
  END IF;

  IF jsonb_typeof(v_payload->'slots') = 'array'
     AND jsonb_array_length(v_payload->'slots') > v_active_slot
     AND jsonb_typeof((v_payload->'slots')->v_active_slot->'P') = 'object' THEN
    v_name := (v_payload->'slots')->v_active_slot->'P'->>'name';
  END IF;
  IF v_name IS NULL OR btrim(v_name) = '' THEN
    v_name := v_payload->'P'->>'name';
  END IF;

  RETURN COALESCE(NULLIF(public.sanitize_game_text(COALESCE(v_name, ''), 32), ''), 'Tu Sĩ Lạ');
END;
$$;

CREATE OR REPLACE FUNCTION app_private.append_sect_defense_log(
  p_existing jsonb,
  p_entry    jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_arr jsonb := CASE WHEN jsonb_typeof(p_existing) = 'array' THEN p_existing ELSE '[]'::jsonb END;
  v_out jsonb := jsonb_build_array(p_entry);
  v_i   integer;
  v_lim integer;
BEGIN
  v_lim := LEAST(19, jsonb_array_length(v_arr));
  FOR v_i IN 0..(v_lim - 1) LOOP
    v_out := v_out || jsonb_build_array(v_arr->v_i);
  END LOOP;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.record_leader_offline_defense_log(
  p_leader_user_id text,
  p_entry          jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_row     public.game_saves%ROWTYPE;
  v_payload jsonb;
  v_cur     jsonb;
  v_next    jsonb;
BEGIN
  IF p_leader_user_id IS NULL OR btrim(p_leader_user_id) = '' THEN
    RETURN;
  END IF;

  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = p_leader_user_id
     FOR UPDATE;

  IF NOT FOUND OR v_row.save_payload IS NULL OR v_row.save_payload = '{}'::jsonb THEN
    RETURN;
  END IF;

  v_payload := v_row.save_payload;
  v_cur := COALESCE(v_payload->'pendingSectDefenseLogs', '[]'::jsonb);
  v_next := app_private.append_sect_defense_log(v_cur, p_entry);
  v_payload := jsonb_set(v_payload, '{pendingSectDefenseLogs}', v_next, true);

  UPDATE public.game_saves
     SET save_payload = v_payload,
         updated_at   = now()
   WHERE user_id = p_leader_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.sect_flag_center_xy(
  p_center_x   double precision,
  p_center_y   double precision,
  p_radius     double precision,
  p_compound_h double precision
)
RETURNS TABLE(flag_x double precision, flag_y double precision)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_half_h  double precision;
  v_top     double precision;
  v_ywall34 double precision;
BEGIN
  v_half_h  := round(GREATEST(COALESCE(p_compound_h, 2800), COALESCE(p_radius, 1400) * 2) / 2.0);
  v_top     := p_center_y - v_half_h;
  v_ywall34 := round(p_center_y - v_half_h * 0.64);
  flag_x    := p_center_x;
  flag_y    := round(v_top + (v_ywall34 - v_top) * 0.72);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION app_private.get_actor_display_name(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.append_sect_defense_log(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.record_leader_offline_defense_log(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.sect_flag_center_xy(double precision, double precision, double precision, double precision) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. UPGRADE rpc_sect_claim_land (Initialize new dual-gate & flag-circle columns)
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
  v_init_cost  bigint := 1000;
  v_conflict   record;
  v_cost_res   jsonb;
  v_sect       public.open_world_sects%ROWTYPE;
  v_new_rev    bigint := 1;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF char_length(v_clean_name) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NAME', 'error', 'Tên Sơn Môn phải dài từ 2 đến 32 ký tự.');
  END IF;

  IF p_center_x IS NULL OR p_center_y IS NULL OR p_center_x < 0 OR p_center_y < 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_COORDS', 'error', 'Tọa độ cắm cờ không hợp lệ.');
  END IF;

  PERFORM 1 FROM public.open_world_sects ORDER BY id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.open_world_sects
     WHERE flag_alive = true
       AND (lower(leader_user_id) = lower(v_uid) OR v_uid = ANY(member_ids))
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_IN_SECT', 'error', 'Bạn đã sở hữu hoặc đang thuộc một Sơn Môn khác!');
  END IF;

  -- Clean up any fallen old sect owned by this user before allowing a fresh claim
  DELETE FROM public.open_world_sects
   WHERE flag_alive = false AND lower(leader_user_id) = lower(v_uid);

  SELECT id, sect_name INTO v_conflict
    FROM public.open_world_sects
   WHERE flag_alive = true
     AND sqrt(power(center_x - p_center_x, 2) + power(center_y - p_center_y, 2)) < (radius + v_radius + 360)
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TERRITORY_OVERLAP',
      'error', format('Quá gần địa phận của [%s] (cần cách tối thiểu r1 + r2 + 360px)!', v_conflict.sect_name)
    );
  END IF;

  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_init_cost, true);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  INSERT INTO public.open_world_sects (
    sect_name, leader_user_id, leader_name, zone_id,
    center_x, center_y, radius, compound_w, compound_h, gate_angle,
    level, wall_level, gate_hp, gate_max_hp,
    gate_policy, inner_gate_hp, inner_gate_max_hp,
    flag_circle_radius, flag_capture_progress, flag_alive, defense_logs,
    buildings, member_ids, member_roles, assembly_open, status,
    shield_until, siege_vulnerable,
    founder_class_id, facilities, npc_disciples, sect_warehouse, last_harvest_at
  ) VALUES (
    v_clean_name, v_uid, COALESCE(v_cost_res->>'player_name', 'Tông Chủ'), v_clean_zone,
    p_center_x, p_center_y, v_radius, v_comp_w, v_comp_h, 1.5708,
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
    'active',
    now() + interval '15 minutes',
    false,
    v_clean_cls,
    app_private.default_living_sect_facilities(),
    app_private.default_living_sect_disciples(),
    '{}'::jsonb,
    now()
  )
  RETURNING * INTO v_sect;

  v_new_rev := app_private.sync_actor_sect_in_save(v_uid, v_sect.id, v_sect.sect_name, 'leader', v_sect.level);

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gold_left', (v_cost_res->>'gold_left')::bigint,
    'save_revision', v_new_rev
  );
END;
$$;

-- ============================================================================
-- 4. NEW RPC: rpc_sect_set_gate_policy ('open' <-> 'closed', Leader ONLY)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_set_gate_policy(
  p_sect_id uuid,
  p_policy  text,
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
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_policy NOT IN ('open', 'closed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_POLICY', 'error', 'Chế độ cổng chỉ được là open hoặc closed.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ Tông Chủ mới có quyền Đóng/Mở Cửa Sơn Môn!');
  END IF;

  UPDATE public.open_world_sects
     SET gate_policy = p_policy,
         updated_at  = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'gate_policy', v_sect.gate_policy, 'sect', to_jsonb(v_sect));
END;
$$;

-- ============================================================================
-- 5. NEW RPC: rpc_sect_repair_gates ('outer' | 'inner' | 'both', Leader ONLY)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_repair_gates(
  p_sect_id uuid,
  p_target  text,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid      text;
  v_sect     public.open_world_sects%ROWTYPE;
  v_cost     bigint := 0;
  v_cost_res jsonb;
  v_new_out  integer;
  v_new_in   integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_target NOT IN ('outer', 'inner', 'both') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'error', 'Mục tiêu sửa chữa phải là outer, inner hoặc both.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ Tông Chủ mới được sửa chữa cổng Sơn Môn!');
  END IF;

  v_new_out := v_sect.gate_hp;
  v_new_in  := v_sect.inner_gate_hp;

  IF p_target IN ('outer', 'both') AND v_sect.gate_hp < v_sect.gate_max_hp THEN
    v_cost := v_cost + GREATEST(250, CEIL((v_sect.gate_max_hp - v_sect.gate_hp) * 0.12)::bigint);
    v_new_out := v_sect.gate_max_hp;
  END IF;
  IF p_target IN ('inner', 'both') AND v_sect.inner_gate_hp < v_sect.inner_gate_max_hp THEN
    v_cost := v_cost + GREATEST(400, CEIL((v_sect.inner_gate_max_hp - v_sect.inner_gate_hp) * 0.10)::bigint);
    v_new_in := v_sect.inner_gate_max_hp;
  END IF;

  IF v_cost <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FULL_HP', 'error', 'Cổng được chọn đang nguyên vẹn 100% HP!');
  END IF;

  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  UPDATE public.open_world_sects
     SET gate_hp       = v_new_out,
         inner_gate_hp = v_new_in,
         status        = CASE WHEN v_new_out > 0 AND v_new_in > 0 AND flag_capture_progress = 0 AND flag_alive THEN 'active' ELSE status END,
         updated_at    = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'target', p_target,
    'gold_spent', v_cost,
    'gold_left', (v_cost_res->>'gold_left')::bigint,
    'save_revision', (v_cost_res->>'save_revision')::bigint,
    'sect', to_jsonb(v_sect)
  );
END;
$$;

-- ============================================================================
-- 6. UPGRADE rpc_sect_damage_gate (Cổng Chính Tầng 1)
--    HARD LAW: gate_hp = 0 NEVER deletes sect, NEVER removes Flag, NEVER changes owner!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_damage_gate(
  p_sect_id uuid,
  p_damage  integer,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_actor_name text;
  v_sect       public.open_world_sects%ROWTYPE;
  v_dmg        integer := GREATEST(1, LEAST(850, COALESCE(p_damage, 100)));
  v_new_hp     integer;
  v_logs       jsonb;
  v_last_log   jsonb;
  v_should_log boolean := false;
  v_ev_type    text;
  v_entry      jsonb;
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
    RETURN jsonb_build_object('ok', false, 'code', 'FRIENDLY_FIRE', 'error', 'Không thể tự phá Cổng Chính Sơn Môn của chính mình.');
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SHIELD_ACTIVE',
      'shield_until', v_sect.shield_until,
      'error', 'Sơn Môn đang trong thời gian Khiên Bảo Hộ Tân Thủ 15 phút!'
    );
  END IF;

  v_new_hp := GREATEST(0, v_sect.gate_hp - v_dmg);
  v_logs   := COALESCE(v_sect.defense_logs, '[]'::jsonb);
  v_ev_type := CASE WHEN v_new_hp <= 0 AND v_sect.gate_hp > 0 THEN 'outer_gate_breached' ELSE 'outer_gate_attack' END;

  v_last_log := CASE WHEN jsonb_typeof(v_logs) = 'array' AND jsonb_array_length(v_logs) > 0 THEN v_logs->0 ELSE NULL END;
  IF v_ev_type = 'outer_gate_breached'
     OR v_last_log IS NULL
     OR (v_last_log->>'event') <> 'outer_gate_attack'
     OR (v_last_log->>'actor_id') <> v_uid
     OR EXTRACT(EPOCH FROM (now() - COALESCE((v_last_log->>'ts')::timestamptz, now() - interval '1 hour'))) >= 30 THEN
    v_should_log := true;
  END IF;

  IF v_should_log THEN
    v_actor_name := app_private.get_actor_display_name(v_uid);
    v_entry := jsonb_build_object(
      'ts', now(),
      'event', v_ev_type,
      'actor_id', v_uid,
      'actor_name', v_actor_name,
      'sect_name', v_sect.sect_name,
      'detail', CASE
        WHEN v_ev_type = 'outer_gate_breached' THEN format('[%s] đã đánh vỡ Cổng Chính Tầng 1! Cờ Trấn Phái tại Tầng 4 vẫn còn nguyên vẹn.', v_actor_name)
        ELSE format('[%s] đang tấn công Cổng Chính Tầng 1 (còn %s/%s HP).', v_actor_name, v_new_hp, v_sect.gate_max_hp)
      END
    );
    v_logs := app_private.append_sect_defense_log(v_logs, v_entry);
    PERFORM app_private.record_leader_offline_defense_log(v_sect.leader_user_id, v_entry);
  END IF;

  -- HARD LAW: NEVER deletes sect, NEVER touches flag_alive, NEVER changes leader_user_id!
  UPDATE public.open_world_sects
     SET gate_hp          = v_new_hp,
         status           = 'under_siege',
         last_attacked_at = now(),
         defense_logs     = v_logs,
         updated_at       = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gate_broken', (v_new_hp <= 0),
    'flag_alive', v_sect.flag_alive,
    'last_attacked_at', v_sect.last_attacked_at
  );
END;
$$;

-- ============================================================================
-- 7. NEW RPC: rpc_sect_damage_inner_gate (Cửa Tầng 4 — Tầng Môn Chủ)
--    HARD LAW: inner_gate_hp = 0 unlocks Tier 4 entry ONLY — NEVER removes Flag!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_damage_inner_gate(
  p_sect_id uuid,
  p_damage  integer,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_actor_name text;
  v_sect       public.open_world_sects%ROWTYPE;
  v_dmg        integer := GREATEST(1, LEAST(950, COALESCE(p_damage, 100)));
  v_new_hp     integer;
  v_logs       jsonb;
  v_last_log   jsonb;
  v_should_log boolean := false;
  v_ev_type    text;
  v_entry      jsonb;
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

  -- HARD LAW: Owner cannot break their own Tier 4 Master Gate
  IF lower(v_sect.leader_user_id) = lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FRIENDLY_FIRE', 'error', 'Tông Chủ không thể tự phá Cửa Tầng Môn Chủ của chính mình.');
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SHIELD_ACTIVE',
      'shield_until', v_sect.shield_until,
      'error', 'Sơn Môn đang trong thời gian Khiên Bảo Hộ Tân Thủ 15 phút!'
    );
  END IF;

  -- Anti-cheat: if outer gate is CLOSED and intact, outsider cannot reach Tier 4 Inner Gate
  IF v_sect.gate_policy = 'closed' AND v_sect.gate_hp > 0 AND NOT (v_uid = ANY(v_sect.member_ids)) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'OUTER_GATE_INTACT',
      'error', 'Sơn Môn đang Đóng Cửa — phải phá vỡ Cổng Chính Tầng 1 trước khi công phá Cửa Tầng Môn Chủ!'
    );
  END IF;

  v_new_hp  := GREATEST(0, v_sect.inner_gate_hp - v_dmg);
  v_logs    := COALESCE(v_sect.defense_logs, '[]'::jsonb);
  v_ev_type := CASE WHEN v_new_hp <= 0 AND v_sect.inner_gate_hp > 0 THEN 'inner_gate_breached' ELSE 'inner_gate_attack' END;

  v_last_log := CASE WHEN jsonb_typeof(v_logs) = 'array' AND jsonb_array_length(v_logs) > 0 THEN v_logs->0 ELSE NULL END;
  IF v_ev_type = 'inner_gate_breached'
     OR v_last_log IS NULL
     OR (v_last_log->>'event') <> 'inner_gate_attack'
     OR (v_last_log->>'actor_id') <> v_uid
     OR EXTRACT(EPOCH FROM (now() - COALESCE((v_last_log->>'ts')::timestamptz, now() - interval '1 hour'))) >= 30 THEN
    v_should_log := true;
  END IF;

  IF v_should_log THEN
    v_actor_name := app_private.get_actor_display_name(v_uid);
    v_entry := jsonb_build_object(
      'ts', now(),
      'event', v_ev_type,
      'actor_id', v_uid,
      'actor_name', v_actor_name,
      'sect_name', v_sect.sect_name,
      'detail', CASE
        WHEN v_ev_type = 'inner_gate_breached' THEN format('[%s] đã phá vỡ Cửa Tầng 4 (Đại Điện Chưởng Môn)! Vòng Tròn Cờ đang bị đe dọa!', v_actor_name)
        ELSE format('[%s] đang tấn công Cửa Tầng Môn Chủ (còn %s/%s HP).', v_actor_name, v_new_hp, v_sect.inner_gate_max_hp)
      END
    );
    v_logs := app_private.append_sect_defense_log(v_logs, v_entry);
    PERFORM app_private.record_leader_offline_defense_log(v_sect.leader_user_id, v_entry);
  END IF;

  -- HARD LAW: NEVER drops Flag automatically when inner_gate_hp = 0!
  UPDATE public.open_world_sects
     SET inner_gate_hp    = v_new_hp,
         status           = 'under_siege',
         last_attacked_at = now(),
         defense_logs     = v_logs,
         updated_at       = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'inner_gate_broken', (v_new_hp <= 0),
    'flag_alive', v_sect.flag_alive,
    'last_attacked_at', v_sect.last_attacked_at
  );
END;
$$;

-- ============================================================================
-- 8. NEW RPC: rpc_sect_flag_circle_tick (Authoritative Flag Circle Verification)
--    Server enforces:
--      (a) actor != owner AND actor not member of sect
--      (b) inner_gate_hp <= 0 (anti fly-hack / wall-clip!)
--      (c) distance(player, flag_center) <= flag_circle_radius
--      (d) server-clock rate-limited progression (5%/sec => 100% in 20s)
--      (e) >= 5s idle/outside decays progress cleanly back to 0 (Flag stays intact!)
--      (f) ONLY when flag_capture_progress >= 100 does Flag fall!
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
  v_logs        jsonb;
  v_entry       jsonb;
  v_flag_fallen boolean := false;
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

  IF NOT v_sect.flag_alive THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FLAG_ALREADY_FALLEN', 'error', 'Cờ Trấn Phái của Sơn Môn này đã bị hạ!', 'sect', to_jsonb(v_sect));
  END IF;

  -- (a) Strictly outsiders only (owner & sect members cannot capture own flag)
  IF lower(v_sect.leader_user_id) = lower(v_uid) OR v_uid = ANY(v_sect.member_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Thành viên Sơn Môn không thể chiếm Cờ Trấn Phái của chính mình.');
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SHIELD_ACTIVE', 'error', 'Sơn Môn đang có Khiên Bảo Hộ 15 phút.');
  END IF;

  -- (b) ANTI-CHEAT HARD LAW: Tier 4 Inner Gate MUST be breached (inner_gate_hp <= 0)!
  IF v_sect.inner_gate_hp > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INNER_GATE_INTACT',
      'inner_gate_hp', v_sect.inner_gate_hp,
      'error', 'Chống gian lận: Cửa Tầng Môn Chủ (Tầng 4) chưa bị phá vỡ — không thể tiến vào Vòng Tròn Cờ!'
    );
  END IF;

  -- (c) Exact authoritative distance check against Tier 4 Flag Altar
  SELECT fx.flag_x, fx.flag_y INTO v_fx, v_fy
    FROM app_private.sect_flag_center_xy(v_sect.center_x, v_sect.center_y, v_sect.radius, v_sect.compound_h) fx;

  IF p_player_x IS NULL OR p_player_y IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_COORDS', 'error', 'Tọa độ không hợp lệ.');
  END IF;

  v_dist := sqrt(power(p_player_x - v_fx, 2) + power(p_player_y - v_fy, 2));
  v_logs := COALESCE(v_sect.defense_logs, '[]'::jsonb);

  IF v_dist > v_sect.flag_circle_radius THEN
    -- Outside Flag Circle: decay progress if stale >= 5s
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

  -- Check if another outsider is actively holding within the last 5 seconds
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
    -- Continuous presence inside circle: server-clock rate limit (5%/sec => 20s continuous hold to reach 100%)
    v_dt_sec := GREATEST(0, LEAST(2.5, v_gap_sec));
    v_prog   := LEAST(100, round((COALESCE(v_sect.flag_capture_progress, 0) + v_dt_sec * 5.0)::numeric, 2));
  ELSE
    -- Fresh entry (or previous hold expired > 5s ago -> decay/reset)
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
      'detail', format('🔥 Cờ Trấn Phái [%s] đã bị [%s] hạ gục sau khi đứng giữ trọn Vòng Tròn Cờ!', v_sect.sect_name, v_actor_name)
    );
    v_logs := app_private.append_sect_defense_log(v_logs, v_entry);
    PERFORM app_private.record_leader_offline_defense_log(v_sect.leader_user_id, v_entry);

    UPDATE public.open_world_sects
       SET flag_capture_progress  = 100,
           flag_capturing_user_id = v_uid,
           flag_capturing_name    = v_actor_name,
           flag_last_tick_at      = now(),
           flag_alive             = false,
           siege_vulnerable       = true,
           status                 = 'fallen',
           defense_logs           = v_logs,
           updated_at             = now()
     WHERE id = p_sect_id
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
    'distance', round(v_dist::numeric, 1),
    'radius', v_sect.flag_circle_radius,
    'sect', to_jsonb(v_sect)
  );
END;
$$;

-- ============================================================================
-- 9. NEW RPC: rpc_sect_flag_decay_check (Decays progress to 0 when intruder leaves)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_flag_decay_check(
  p_sect_id uuid,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid     text;
  v_sect    public.open_world_sects%ROWTYPE;
  v_gap_sec double precision;
  v_prog    numeric(5,2);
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

  IF NOT v_sect.flag_alive OR COALESCE(v_sect.flag_capture_progress, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', true, 'flag_capture_progress', v_sect.flag_capture_progress, 'flag_alive', v_sect.flag_alive, 'sect', to_jsonb(v_sect));
  END IF;

  -- If the capturer explicitly left or >= 5s elapsed without an inside tick, decay progress back to 0!
  v_gap_sec := CASE
    WHEN v_sect.flag_last_tick_at IS NULL THEN 999
    ELSE EXTRACT(EPOCH FROM (now() - v_sect.flag_last_tick_at))
  END;

  IF lower(COALESCE(v_sect.flag_capturing_user_id, '')) = lower(v_uid)
     OR lower(v_sect.leader_user_id) = lower(v_uid)
     OR v_uid = ANY(v_sect.member_ids)
     OR v_gap_sec >= 5.0 THEN
    v_prog := CASE
      WHEN v_gap_sec >= 15.0 OR lower(v_sect.leader_user_id) = lower(v_uid) OR v_uid = ANY(v_sect.member_ids) THEN 0
      ELSE GREATEST(0, round((v_sect.flag_capture_progress - GREATEST(15.0, (GREATEST(0, v_gap_sec - 5.0) * 12.0)))::numeric, 2))
    END;

    UPDATE public.open_world_sects
       SET flag_capture_progress  = v_prog,
           flag_capturing_user_id = CASE WHEN v_prog <= 0 THEN NULL ELSE flag_capturing_user_id END,
           flag_capturing_name    = CASE WHEN v_prog <= 0 THEN NULL ELSE flag_capturing_name END,
           updated_at             = now()
     WHERE id = p_sect_id
     RETURNING * INTO v_sect;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'flag_capture_progress', v_sect.flag_capture_progress,
    'flag_alive', v_sect.flag_alive,
    'sect', to_jsonb(v_sect)
  );
END;
$$;

-- ============================================================================
-- 10. STRICT PERMISSION GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_set_gate_policy(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_set_gate_policy(uuid, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_repair_gates(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_repair_gates(uuid, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_damage_inner_gate(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_damage_inner_gate(uuid, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_flag_circle_tick(uuid, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_flag_circle_tick(uuid, double precision, double precision, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_flag_decay_check(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_flag_decay_check(uuid, text) TO anon, authenticated;

COMMIT;
