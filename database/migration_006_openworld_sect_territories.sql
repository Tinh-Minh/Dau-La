-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 006: OPEN-WORLD SECT TERRITORIES & 5-MIN SIEGE WARFARE
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Security guarantees:
--   1. public.open_world_sects has RLS ENABLED: public SELECT only, ZERO direct
--      client INSERT/UPDATE/DELETE (all mutations go through SECURITY DEFINER RPCs).
--   2. Added to publication `supabase_realtime` (REPLICA IDENTITY FULL) so every
--      claim, upgrade, gate breach, 5-min capture countdown, occupation & destruction
--      streams in real time to all online players.
--   3. Server-authoritative identity via app_private.resolve_actor_user_id(p_token),
--      row-level FOR UPDATE locking in deterministic order (deadlock-free), exact
--      300-second server clock capture verification, and hard enforcement of the
--      occupy-vs-destroy rule (players who already belong to/lead another sect can
--      ONLY choose 'destroy', never 'occupy').
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLE: public.open_world_sects
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.open_world_sects (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sect_name          text NOT NULL CHECK (char_length(btrim(sect_name)) BETWEEN 2 AND 32),
  leader_user_id     text NOT NULL UNIQUE,
  leader_name        text NOT NULL DEFAULT 'Tông Chủ',
  zone_id            text NOT NULL,
  center_x           double precision NOT NULL,
  center_y           double precision NOT NULL,
  radius             double precision NOT NULL DEFAULT 620 CHECK (radius BETWEEN 480 AND 960),
  gate_angle         double precision NOT NULL DEFAULT 1.5708,
  level              integer NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 5),
  wall_level         integer NOT NULL DEFAULT 1 CHECK (wall_level BETWEEN 1 AND 5),
  gate_hp            integer NOT NULL DEFAULT 5000 CHECK (gate_hp >= 0),
  gate_max_hp        integer NOT NULL DEFAULT 5000 CHECK (gate_max_hp >= 1000),
  buildings          jsonb NOT NULL DEFAULT '{}'::jsonb,
  member_ids         text[] NOT NULL DEFAULT '{}'::text[],
  shield_until       timestamptz,
  siege_vulnerable   boolean NOT NULL DEFAULT false,
  capturer_user_id   text,
  capturer_name      text,
  capturer_has_sect  boolean NOT NULL DEFAULT false,
  capture_started_at timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_open_world_sects_zone
  ON public.open_world_sects (zone_id);

CREATE INDEX IF NOT EXISTS idx_open_world_sects_members_gin
  ON public.open_world_sects USING gin (member_ids);

CREATE INDEX IF NOT EXISTS idx_open_world_sects_capturer
  ON public.open_world_sects (capturer_user_id)
  WHERE capturer_user_id IS NOT NULL;

-- Strict RLS & Permissions
ALTER TABLE public.open_world_sects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated;

DROP POLICY IF EXISTS open_world_sects_public_read ON public.open_world_sects;
CREATE POLICY open_world_sects_public_read ON public.open_world_sects
  FOR SELECT TO anon, authenticated
  USING (true);

-- Enable Supabase Realtime postgres_changes (INSERT / UPDATE / DELETE)
ALTER TABLE public.open_world_sects REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'open_world_sects'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.open_world_sects;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. PRIVATE HELPERS (Slot-Aware Gold/Flag Mutation & Sect Wipe on Defeat)
-- ============================================================================

-- Helper: wipe P.sect cleanly from a user's save_payload (all slots & top-level P)
-- so defeated leaders & members immediately return to pristine "no sect" state.
CREATE OR REPLACE FUNCTION app_private.clear_user_sect_in_save(
  p_user_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_row     public.game_saves%ROWTYPE;
  v_payload jsonb;
  v_slots   jsonb;
  v_new_s   jsonb := '[]'::jsonb;
  v_el      jsonb;
  v_i       integer;
BEGIN
  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND OR v_row.save_payload IS NULL OR v_row.save_payload = '{}'::jsonb THEN
    RETURN;
  END IF;

  v_payload := v_row.save_payload;
  IF jsonb_typeof(v_payload->'P') = 'object' THEN
    v_payload := jsonb_set(v_payload, '{P,sect}', 'null'::jsonb, true);
  END IF;

  IF jsonb_typeof(v_payload->'slots') = 'array' THEN
    v_slots := v_payload->'slots';
    FOR v_i IN 0..(jsonb_array_length(v_slots) - 1) LOOP
      v_el := v_slots->v_i;
      IF jsonb_typeof(v_el) = 'object' AND jsonb_typeof(v_el->'P') = 'object' THEN
        v_el := jsonb_set(v_el, '{P,sect}', 'null'::jsonb, true);
      END IF;
      v_new_s := v_new_s || jsonb_build_array(v_el);
    END LOOP;
    v_payload := jsonb_set(v_payload, '{slots}', v_new_s, true);
  END IF;

  UPDATE public.game_saves
     SET save_payload  = v_payload,
         save_revision = COALESCE(save_revision, 1) + 1,
         updated_at    = now()
   WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION app_private.clear_user_sect_in_save(text) FROM PUBLIC, anon, authenticated;

-- Helper: atomically deduct Linh Thạch (and optionally 1 sect_claim_flag) from actor's active save
CREATE OR REPLACE FUNCTION app_private.deduct_actor_sect_cost(
  p_user_id      text,
  p_gold_cost    bigint,
  p_consume_flag boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_row         public.game_saves%ROWTYPE;
  v_payload     jsonb;
  v_active_slot integer := 0;
  v_has_slots   boolean := false;
  v_p           jsonb;
  v_gold        bigint;
  v_bag         jsonb;
  v_new_bag     jsonb := '[]'::jsonb;
  v_item        jsonb;
  v_flag_found  boolean := false;
  v_stack       integer;
  v_i           integer;
  v_new_rev     bigint;
BEGIN
  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND OR v_row.save_payload IS NULL OR v_row.save_payload = '{}'::jsonb THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_SAVE', 'error', 'Không tìm thấy dữ liệu nhân vật trên máy chủ.');
  END IF;

  v_payload := v_row.save_payload;
  IF v_payload ? 'activeSlot' THEN
    v_active_slot := GREATEST(0, LEAST(2, COALESCE(NULLIF(v_payload->>'activeSlot', '')::integer, 0)));
  END IF;

  IF jsonb_typeof(v_payload->'slots') = 'array'
     AND jsonb_array_length(v_payload->'slots') > v_active_slot
     AND jsonb_typeof((v_payload->'slots')->v_active_slot->'P') = 'object' THEN
    v_has_slots := true;
    v_p := (v_payload->'slots')->v_active_slot->'P';
  ELSIF jsonb_typeof(v_payload->'P') = 'object' THEN
    v_p := v_payload->'P';
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'NO_PLAYER', 'error', 'Dữ liệu nhân vật chưa sẵn sàng.');
  END IF;

  v_gold := COALESCE((v_p->>'gold')::bigint, 0);
  IF v_gold < p_gold_cost THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INSUFFICIENT_GOLD',
      'error', format('Không đủ Linh Thạch (cần %s LT, hiện có %s LT).', p_gold_cost, v_gold)
    );
  END IF;

  IF p_consume_flag THEN
    v_bag := COALESCE(v_p->'bag', '[]'::jsonb);
    IF jsonb_typeof(v_bag) <> 'array' THEN
      v_bag := '[]'::jsonb;
    END IF;

    FOR v_i IN 0..(jsonb_array_length(v_bag) - 1) LOOP
      v_item := v_bag->v_i;
      IF NOT v_flag_found AND (
        COALESCE(v_item->>'kind', '') = 'sect_claim_flag'
        OR COALESCE(v_item->>'id', '') = 'sect_claim_flag'
      ) THEN
        v_flag_found := true;
        v_stack := COALESCE(NULLIF(v_item->>'stack', '')::integer, 1);
        IF v_stack > 1 THEN
          v_item := jsonb_set(v_item, '{stack}', to_jsonb(v_stack - 1), true);
          v_new_bag := v_new_bag || jsonb_build_array(v_item);
        END IF;
      ELSE
        v_new_bag := v_new_bag || jsonb_build_array(v_item);
      END IF;
    END LOOP;

    IF NOT v_flag_found THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'MISSING_CLAIM_FLAG',
        'error', 'Cần có vật phẩm Lá Cờ Chiếm Đất (sect_claim_flag) trong Túi Đồ để cắm cờ lập phái!'
      );
    END IF;
    v_p := jsonb_set(v_p, '{bag}', v_new_bag, true);
  END IF;

  v_p := jsonb_set(v_p, '{gold}', to_jsonb(v_gold - p_gold_cost), true);

  IF v_has_slots THEN
    v_payload := jsonb_set(v_payload, ARRAY['slots', v_active_slot::text, 'P'], v_p, true);
  END IF;
  IF jsonb_typeof(v_payload->'P') = 'object' THEN
    v_payload := jsonb_set(v_payload, '{P}', v_p, true);
  END IF;

  v_new_rev := COALESCE(v_row.save_revision, 1) + 1;
  UPDATE public.game_saves
     SET save_payload  = v_payload,
         save_revision = v_new_rev,
         updated_at    = now()
   WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'gold_left', v_gold - p_gold_cost,
    'player_name', public.sanitize_game_text(COALESCE(v_p->>'name', 'Tông Chủ'), 32),
    'save_revision', v_new_rev
  );
END;
$$;

REVOKE ALL ON FUNCTION app_private.deduct_actor_sect_cost(text, bigint, boolean) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. CORE OPEN-WORLD SECT WARFARE RPCs (SECURITY DEFINER + FOR UPDATE)
-- ============================================================================

-- 3A. Claim open-world land by planting sect_claim_flag + paying initial Linh Thạch
CREATE OR REPLACE FUNCTION public.rpc_sect_claim_land(
  p_sect_name text,
  p_zone_id   text,
  p_center_x  double precision,
  p_center_y  double precision,
  p_radius    double precision DEFAULT 620,
  p_token     text DEFAULT NULL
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
  v_radius     double precision := GREATEST(500, LEAST(760, COALESCE(p_radius, 620)));
  v_init_cost  bigint := 1000;
  v_conflict   record;
  v_cost_res   jsonb;
  v_sect       public.open_world_sects%ROWTYPE;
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

  -- Lock table rows in deterministic order to check overlapping claims & duplicate ownership
  PERFORM 1 FROM public.open_world_sects ORDER BY id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.open_world_sects
     WHERE leader_user_id = v_uid OR v_uid = ANY(member_ids)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_IN_SECT', 'error', 'Bạn đã sở hữu hoặc đang thuộc một Sơn Môn khác!');
  END IF;

  SELECT id, sect_name INTO v_conflict
    FROM public.open_world_sects
   WHERE sqrt(power(center_x - p_center_x, 2) + power(center_y - p_center_y, 2)) < (radius + v_radius + 300)
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TERRITORY_OVERLAP',
      'error', format('Quá gần địa phận của [%s] (cần cách tối thiểu r1 + r2 + 300px)!', v_conflict.sect_name)
    );
  END IF;

  -- Verify & deduct 1 sect_claim_flag + 1,000 Linh Thạch atomically from server save
  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_init_cost, true);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  INSERT INTO public.open_world_sects (
    sect_name, leader_user_id, leader_name, zone_id,
    center_x, center_y, radius, gate_angle,
    level, wall_level, gate_hp, gate_max_hp,
    buildings, member_ids, shield_until, siege_vulnerable
  ) VALUES (
    v_clean_name, v_uid, COALESCE(v_cost_res->>'player_name', 'Tông Chủ'), v_clean_zone,
    p_center_x, p_center_y, v_radius, 1.5708,
    1, 1, 5000, 5000,
    jsonb_build_object('main_hall', 1, 'alchemy_pavilion', 0, 'treasury_vault', 0, 'watchtower', 0, 'spirit_array', 0),
    ARRAY[v_uid],
    now() + interval '15 minutes',
    false
  )
  RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gold_left', (v_cost_res->>'gold_left')::bigint,
    'save_revision', (v_cost_res->>'save_revision')::bigint
  );
END;
$$;

-- 3B. Upgrade territory walls, gate, sect level, or outdoor buildings using Linh Thạch
CREATE OR REPLACE FUNCTION public.rpc_sect_upgrade_territory(
  p_sect_id      uuid,
  p_upgrade_type text,
  p_token        text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_sect       public.open_world_sects%ROWTYPE;
  v_cost       bigint := 0;
  v_cost_res   jsonb;
  v_bldgs      jsonb;
  v_cur_lv     integer;
  v_new_max_hp integer;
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

  IF v_sect.leader_user_id <> v_uid AND NOT (v_uid = ANY(v_sect.member_ids)) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ thành viên thuộc Sơn Môn mới được xây dựng nâng cấp.');
  END IF;

  v_bldgs := COALESCE(v_sect.buildings, '{}'::jsonb);

  CASE p_upgrade_type
    WHEN 'wall' THEN
      IF v_sect.wall_level >= 5 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'MAX_LEVEL', 'error', 'Tường Rào & Cổng Chính đã đạt cấp tối đa (Cấp 5).');
      END IF;
      v_cost := v_sect.wall_level * 900;
      v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
      IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;
      v_new_max_hp := 5000 + (v_sect.wall_level) * 3500;
      UPDATE public.open_world_sects
         SET wall_level  = wall_level + 1,
             gate_max_hp = v_new_max_hp,
             gate_hp     = LEAST(v_new_max_hp, gate_hp + 3500),
             updated_at  = now()
       WHERE id = p_sect_id
       RETURNING * INTO v_sect;

    WHEN 'gate_repair' THEN
      IF v_sect.gate_hp >= v_sect.gate_max_hp THEN
        RETURN jsonb_build_object('ok', false, 'code', 'FULL_HP', 'error', 'Cổng Chính đang nguyên vẹn 100% HP.');
      END IF;
      v_cost := GREATEST(250, CEIL((v_sect.gate_max_hp - v_sect.gate_hp) * 0.12)::bigint);
      v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
      IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;
      UPDATE public.open_world_sects
         SET gate_hp    = gate_max_hp,
             updated_at = now()
       WHERE id = p_sect_id
       RETURNING * INTO v_sect;

    WHEN 'sect_level' THEN
      IF v_sect.level >= 5 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'MAX_LEVEL', 'error', 'Quy mô Sơn Môn đã đạt cấp tối đa (Cấp 5).');
      END IF;
      v_cost := v_sect.level * 1500;
      v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
      IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;
      UPDATE public.open_world_sects
         SET level      = level + 1,
             radius     = LEAST(860, radius + 45),
             updated_at = now()
       WHERE id = p_sect_id
       RETURNING * INTO v_sect;

    WHEN 'main_hall', 'alchemy_pavilion', 'treasury_vault', 'watchtower', 'spirit_array' THEN
      v_cur_lv := COALESCE((v_bldgs->>p_upgrade_type)::integer, 0);
      IF v_cur_lv >= 3 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'MAX_LEVEL', 'error', 'Công trình này đã đạt Cấp 3 tối đa.');
      END IF;
      v_cost := (v_cur_lv + 1) * 750;
      v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
      IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;
      v_bldgs := jsonb_set(v_bldgs, ARRAY[p_upgrade_type], to_jsonb(v_cur_lv + 1), true);
      UPDATE public.open_world_sects
         SET buildings  = v_bldgs,
             updated_at = now()
       WHERE id = p_sect_id
       RETURNING * INTO v_sect;

    ELSE
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_UPGRADE', 'error', 'Hạng mục nâng cấp không hợp lệ.');
  END CASE;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gold_spent', v_cost,
    'gold_left', (v_cost_res->>'gold_left')::bigint,
    'save_revision', (v_cost_res->>'save_revision')::bigint
  );
END;
$$;

-- 3C. Siege Damage to Main Gate (server-clamped, respects 15-min newbie shield)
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
  v_uid   text;
  v_sect  public.open_world_sects%ROWTYPE;
  v_dmg   integer := GREATEST(1, LEAST(850, COALESCE(p_damage, 100)));
  v_new_hp integer;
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

  IF v_sect.leader_user_id = v_uid OR v_uid = ANY(v_sect.member_ids) THEN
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
  UPDATE public.open_world_sects
     SET gate_hp    = v_new_hp,
         updated_at = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'sect', to_jsonb(v_sect), 'gate_broken', (v_new_hp <= 0));
END;
$$;

-- 3D. Unlock siege vulnerability once Leader is killed OR all defending members are wiped
CREATE OR REPLACE FUNCTION public.rpc_sect_report_defender_wiped(
  p_sect_id uuid,
  p_reason  text DEFAULT 'leader_killed',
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

  IF p_reason NOT IN ('leader_killed', 'defenders_wiped', 'no_defenders_alive') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REASON', 'error', 'Điều kiện mở khóa chiếm cờ không hợp lệ.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  IF v_sect.leader_user_id = v_uid OR v_uid = ANY(v_sect.member_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Thành viên phe thủ không thể tự mở khóa cướp cờ.');
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SHIELD_ACTIVE', 'error', 'Sơn Môn vẫn đang có Khiên Bảo Hộ 15 phút.');
  END IF;

  UPDATE public.open_world_sects
     SET siege_vulnerable = true,
         updated_at       = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'sect', to_jsonb(v_sect));
END;
$$;

-- 3E. Start 5-Minute (300s) Central Flag Capture
CREATE OR REPLACE FUNCTION public.rpc_sect_start_capture(
  p_sect_id uuid,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_sect          public.open_world_sects%ROWTYPE;
  v_capturer_name text := 'Kẻ Công Thành';
  v_has_sect      boolean := false;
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

  IF v_sect.leader_user_id = v_uid OR v_uid = ANY(v_sect.member_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Không thể chiếm cờ Sơn Môn của chính mình.');
  END IF;

  IF v_sect.shield_until IS NOT NULL AND v_sect.shield_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SHIELD_ACTIVE', 'error', 'Sơn Môn đang được Khiên Bảo Hộ 15 phút che chở.');
  END IF;

  IF NOT v_sect.siege_vulnerable THEN
    RETURN jsonb_build_object('ok', false, 'code', 'DEFENDERS_ALIVE', 'error', 'Phải hạ gục Bang Chủ hoặc tiêu diệt sạch phe Thủ trước khi chiếm Cờ!');
  END IF;

  IF v_sect.capturer_user_id IS NOT NULL AND v_sect.capturer_user_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CAPTURING', 'error', 'Đang có người khác tranh đoạt Cờ Trung Tâm!');
  END IF;

  -- Authoritatively check on DB whether capturer ALREADY owns/belongs to any other sect
  v_has_sect := EXISTS (
    SELECT 1 FROM public.open_world_sects
     WHERE id <> p_sect_id
       AND (leader_user_id = v_uid OR v_uid = ANY(member_ids))
  );

  SELECT COALESCE(NULLIF(public.sanitize_game_text(save_payload->'P'->>'name', 32), ''), 'Kẻ Công Thành')
    INTO v_capturer_name
    FROM public.game_saves
   WHERE user_id = v_uid
   LIMIT 1;

  UPDATE public.open_world_sects
     SET capturer_user_id   = v_uid,
         capturer_name      = COALESCE(v_capturer_name, 'Kẻ Công Thành'),
         capturer_has_sect  = v_has_sect,
         capture_started_at = CASE WHEN capturer_user_id = v_uid AND capture_started_at IS NOT NULL THEN capture_started_at ELSE now() END,
         updated_at         = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'capturer_has_sect', v_has_sect,
    'server_now', now()
  );
END;
$$;

-- 3F. Cancel active capture (capturer left circle, died, or defender contested)
CREATE OR REPLACE FUNCTION public.rpc_sect_cancel_capture(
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
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  -- Only active capturer or a defending member can cancel capture
  IF v_sect.capturer_user_id IS DISTINCT FROM v_uid
     AND v_sect.leader_user_id <> v_uid
     AND NOT (v_uid = ANY(v_sect.member_ids)) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Không có quyền hủy tiến trình chiếm cờ.');
  END IF;

  UPDATE public.open_world_sects
     SET capturer_user_id   = NULL,
         capturer_name      = NULL,
         capturer_has_sect  = false,
         capture_started_at = NULL,
         updated_at         = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'sect', to_jsonb(v_sect));
END;
$$;

-- 3G. Resolve Capture after EXACT 300s (5 minutes) on Server Clock
--     HARD LAW:
--       - If capturer ALREADY has a sect -> ONLY 'destroy' allowed ('occupy' strictly rejected!)
--       - If capturer has NO sect -> 'occupy' (take over territory) OR 'destroy' (wipe flag & return land to unclaimed)
--       - In BOTH outcomes, old leader & ALL old members lose their sect permanently!
CREATE OR REPLACE FUNCTION public.rpc_sect_resolve_capture(
  p_sect_id uuid,
  p_choice  text,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid         text;
  v_sect        public.open_world_sects%ROWTYPE;
  v_elapsed_sec numeric;
  v_has_sect    boolean := false;
  v_old_members text[];
  v_m_uid       text;
  v_new_leader  text;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_choice NOT IN ('occupy', 'destroy') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CHOICE', 'error', 'Lựa chọn chỉ được là occupy hoặc destroy.');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại hoặc đã bị phá hủy.');
  END IF;

  IF v_sect.capturer_user_id IS DISTINCT FROM v_uid OR v_sect.capture_started_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_CAPTURER', 'error', 'Bạn không phải người đang chiếm giữ Cờ Trung Tâm.');
  END IF;

  -- Server-authoritative 300-second (5-minute) elapsed check (defeats client clock tampering!)
  v_elapsed_sec := EXTRACT(EPOCH FROM (now() - v_sect.capture_started_at));
  IF v_elapsed_sec < 300 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'CAPTURE_TOO_EARLY',
      'remaining_sec', CEIL(300 - v_elapsed_sec)::integer,
      'error', format('Chưa đủ 5 phút chiếm cờ! Còn %s giây nữa.', CEIL(300 - v_elapsed_sec)::integer)
    );
  END IF;

  -- Re-check live DB ownership to guarantee actor cannot hold 2 sects
  v_has_sect := EXISTS (
    SELECT 1 FROM public.open_world_sects
     WHERE id <> p_sect_id
       AND (leader_user_id = v_uid OR v_uid = ANY(member_ids))
  );

  IF p_choice = 'occupy' AND v_has_sect THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_HAS_SECT',
      'error', 'Bạn đã thuộc một Sơn Môn khác — KHÔNG thể chiếm đóng thêm! Chỉ được phép chọn Xóa Bỏ Tông Môn (destroy).'
    );
  END IF;

  -- Collect all old members + leader in sorted order for deadlock-free save wipe
  SELECT ARRAY(
    SELECT DISTINCT u
      FROM unnest(array_append(COALESCE(v_sect.member_ids, '{}'::text[]), v_sect.leader_user_id)) AS u
     WHERE u IS NOT NULL AND u <> ''
     ORDER BY u ASC
  ) INTO v_old_members;

  FOREACH v_m_uid IN ARRAY v_old_members LOOP
    PERFORM app_private.clear_user_sect_in_save(v_m_uid);
  END LOOP;

  IF p_choice = 'occupy' THEN
    SELECT COALESCE(NULLIF(public.sanitize_game_text(save_payload->'P'->>'name', 32), ''), 'Tân Tông Chủ')
      INTO v_new_leader
      FROM public.game_saves
     WHERE user_id = v_uid
     LIMIT 1;

    UPDATE public.open_world_sects
       SET leader_user_id     = v_uid,
           leader_name        = COALESCE(v_new_leader, 'Tân Tông Chủ'),
           member_ids         = ARRAY[v_uid],
           gate_hp            = gate_max_hp,
           siege_vulnerable   = false,
           capturer_user_id   = NULL,
           capturer_name      = NULL,
           capturer_has_sect  = false,
           capture_started_at = NULL,
           shield_until       = now() + interval '15 minutes',
           updated_at         = now()
     WHERE id = p_sect_id
     RETURNING * INTO v_sect;

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'occupy',
      'sect', to_jsonb(v_sect),
      'wiped_user_ids', to_jsonb(v_old_members)
    );
  ELSE
    -- p_choice = 'destroy': permanently erase sect, flag & buildings; return land to unclaimed
    DELETE FROM public.open_world_sects WHERE id = p_sect_id;

    RETURN jsonb_build_object(
      'ok', true,
      'action', 'destroy',
      'destroyed_sect_id', p_sect_id,
      'destroyed_sect_name', v_sect.sect_name,
      'wiped_user_ids', to_jsonb(v_old_members)
    );
  END IF;
END;
$$;

-- ============================================================================
-- 4. FUNCTION EXECUTE GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_upgrade_territory(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_upgrade_territory(uuid, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_report_defender_wiped(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_report_defender_wiped(uuid, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_start_capture(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_start_capture(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_cancel_capture(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_cancel_capture(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_resolve_capture(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_resolve_capture(uuid, text, text) TO anon, authenticated;

-- Register schema readiness marker in public.world_global_registry (if table exists)
-- so clients discover Migration 006 via HTTP 200 without ever probing with 404s.
DO $$
DECLARE
  v_key_col text;
BEGIN
  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    SELECT column_name INTO v_key_col
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'world_global_registry'
       AND column_name IN ('key', 'registry_key')
     LIMIT 1;

    IF v_key_col IS NOT NULL THEN
      EXECUTE format(
        'INSERT INTO public.world_global_registry (%I, category, item_id, owner_name, permanently_locked, metadata) ' ||
        'VALUES ($1, $2, $3, $4, true, $5) ON CONFLICT (%I) DO UPDATE SET metadata = EXCLUDED.metadata',
        v_key_col, v_key_col
      ) USING 'schema_migration_006_open_world_sects', 'system_schema', 'open_world_sects', 'system',
              jsonb_build_object('migration', '006', 'table', 'open_world_sects', 'applied_at', now());
    END IF;
  END IF;
END $$;

COMMIT;
