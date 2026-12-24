-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 008: FIX SECT VANISH & 4-TIER OPEN-WORLD SECT COMPOUND
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Fixes & Upgrades:
--   1. Ensures public.open_world_sects exists with 100% RLS + public SELECT
--      for anon & authenticated + supabase_realtime REPLICA IDENTITY FULL.
--   2. Expands territory geometry for the grand 4-Tier Compound (2200x2800 base,
--      radius up to 1800, compound_w, compound_h, status, member_roles jsonb,
--      assembly_open boolean for Leader summoning Elders/Disciples to Tier 3/4).
--   3. Fixes rpc_sect_claim_land:
--        - Always sets member_ids = ARRAY[v_uid], member_roles = {v_uid: 'leader'},
--          status = 'active', siege_vulnerable = false, shield_until = now() + 15m,
--          gate_hp = gate_max_hp.
--        - Atomically writes P.sect (territoryId, name, role='leader', level) into
--          public.game_saves AND returns the new save_revision so smart_save_player
--          NEVER overwrites the newly claimed sect with a stale payload!
--   4. Adds rpc_sect_get_my_status (explicit server confirmation so client NEVER
--      wipes player's sect on empty/failed polls), rpc_sect_assign_role (Leader
--      appoints elder / inner_disciple / outer_disciple), and rpc_sect_set_assembly.
--   5. Registers system_schema marker using the exact column `item_id` in
--      public.world_global_registry for zero-404 auto-discovery!
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. ENSURE & EXPAND TABLE: public.open_world_sects (4-Tier Compound Ready)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.open_world_sects (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sect_name          text NOT NULL CHECK (char_length(btrim(sect_name)) BETWEEN 2 AND 32),
  leader_user_id     text NOT NULL UNIQUE,
  leader_name        text NOT NULL DEFAULT 'Tông Chủ',
  zone_id            text NOT NULL DEFAULT '0',
  center_x           double precision NOT NULL,
  center_y           double precision NOT NULL,
  radius             double precision NOT NULL DEFAULT 1400,
  compound_w         double precision NOT NULL DEFAULT 2200,
  compound_h         double precision NOT NULL DEFAULT 2800,
  gate_angle         double precision NOT NULL DEFAULT 1.5708,
  level              integer NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 5),
  wall_level         integer NOT NULL DEFAULT 1 CHECK (wall_level BETWEEN 1 AND 5),
  gate_hp            integer NOT NULL DEFAULT 5000 CHECK (gate_hp >= 0),
  gate_max_hp        integer NOT NULL DEFAULT 5000 CHECK (gate_max_hp >= 1000),
  buildings          jsonb NOT NULL DEFAULT '{}'::jsonb,
  member_ids         text[] NOT NULL DEFAULT '{}'::text[],
  member_roles       jsonb NOT NULL DEFAULT '{}'::jsonb,
  assembly_open      boolean NOT NULL DEFAULT false,
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'under_siege')),
  shield_until       timestamptz,
  siege_vulnerable   boolean NOT NULL DEFAULT false,
  capturer_user_id   text,
  capturer_name      text,
  capturer_has_sect  boolean NOT NULL DEFAULT false,
  capture_started_at timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Upgrade existing table columns & relax old 480..960 radius CHECK cleanly
ALTER TABLE public.open_world_sects
  ADD COLUMN IF NOT EXISTS compound_w    double precision NOT NULL DEFAULT 2200,
  ADD COLUMN IF NOT EXISTS compound_h    double precision NOT NULL DEFAULT 2800,
  ADD COLUMN IF NOT EXISTS member_roles  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS assembly_open boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status        text NOT NULL DEFAULT 'active';

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.open_world_sects'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%radius%'
  LOOP
    EXECUTE format('ALTER TABLE public.open_world_sects DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.open_world_sects
  DROP CONSTRAINT IF EXISTS open_world_sects_radius_v2_chk,
  ADD CONSTRAINT open_world_sects_radius_v2_chk CHECK (radius BETWEEN 480 AND 2200);

CREATE INDEX IF NOT EXISTS idx_open_world_sects_zone
  ON public.open_world_sects (zone_id);
CREATE INDEX IF NOT EXISTS idx_open_world_sects_members_gin
  ON public.open_world_sects USING gin (member_ids);
CREATE INDEX IF NOT EXISTS idx_open_world_sects_capturer
  ON public.open_world_sects (capturer_user_id)
  WHERE capturer_user_id IS NOT NULL;

-- Backfill leader into member_ids & member_roles for any existing rows
UPDATE public.open_world_sects
   SET member_ids   = CASE WHEN leader_user_id = ANY(member_ids) THEN member_ids ELSE array_prepend(leader_user_id, member_ids) END,
       member_roles = COALESCE(member_roles, '{}'::jsonb) || jsonb_build_object(leader_user_id, 'leader'),
       status       = COALESCE(NULLIF(status, ''), 'active'),
       compound_w   = GREATEST(COALESCE(compound_w, 2200), 2200),
       compound_h   = GREATEST(COALESCE(compound_h, 2800), 2800);

-- Strict RLS: public SELECT for anon & authenticated, ZERO direct client writes
ALTER TABLE public.open_world_sects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated;

DROP POLICY IF EXISTS open_world_sects_public_read ON public.open_world_sects;
CREATE POLICY open_world_sects_public_read ON public.open_world_sects
  FOR SELECT TO anon, authenticated
  USING (true);

-- Ensure Supabase Realtime streams INSERT / UPDATE / DELETE cleanly
ALTER TABLE public.open_world_sects REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'open_world_sects'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.open_world_sects;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. PRIVATE HELPER: ATOMIC SECT METADATA SYNC INTO game_saves
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.sync_actor_sect_in_save(
  p_user_id   text,
  p_sect_id   uuid,
  p_sect_name text,
  p_role      text DEFAULT 'leader',
  p_level     integer DEFAULT 1
)
RETURNS bigint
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
  v_sect_obj    jsonb;
  v_new_rev     bigint := 1;
BEGIN
  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND OR v_row.save_payload IS NULL OR v_row.save_payload = '{}'::jsonb THEN
    RETURN COALESCE(v_row.save_revision, 1);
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
    RETURN COALESCE(v_row.save_revision, 1);
  END IF;

  v_sect_obj := CASE WHEN jsonb_typeof(v_p->'sect') = 'object' THEN v_p->'sect' ELSE '{}'::jsonb END;
  v_sect_obj := v_sect_obj || jsonb_build_object(
    'founded', true,
    'territoryId', p_sect_id::text,
    'name', p_sect_name,
    'role', p_role,
    'level', p_level
  );
  v_p := jsonb_set(v_p, '{sect}', v_sect_obj, true);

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

  RETURN v_new_rev;
END;
$$;

REVOKE ALL ON FUNCTION app_private.sync_actor_sect_in_save(text, uuid, text, text, integer) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. UPDATED RPC: rpc_sect_claim_land (4-Tier Compound + Atomic Save Revision!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_claim_land(
  p_sect_name text,
  p_zone_id   text,
  p_center_x  double precision,
  p_center_y  double precision,
  p_radius    double precision DEFAULT 1400,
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
  v_radius     double precision := GREATEST(620, LEAST(1800, COALESCE(p_radius, 1400)));
  v_comp_w     double precision := 2200;
  v_comp_h     double precision := 2800;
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

  -- Deterministic lock prevents overlap race conditions & duplicate ownership
  PERFORM 1 FROM public.open_world_sects ORDER BY id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.open_world_sects
     WHERE lower(leader_user_id) = lower(v_uid) OR v_uid = ANY(member_ids)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_IN_SECT', 'error', 'Bạn đã sở hữu hoặc đang thuộc một Sơn Môn khác!');
  END IF;

  SELECT id, sect_name INTO v_conflict
    FROM public.open_world_sects
   WHERE sqrt(power(center_x - p_center_x, 2) + power(center_y - p_center_y, 2)) < (radius + v_radius + 360)
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'TERRITORY_OVERLAP',
      'error', format('Quá gần địa phận của [%s] (cần cách tối thiểu r1 + r2 + 360px)!', v_conflict.sect_name)
    );
  END IF;

  -- Deduct 1 sect_claim_flag + 1,000 Linh Thạch atomically from server save
  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_init_cost, true);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  INSERT INTO public.open_world_sects (
    sect_name, leader_user_id, leader_name, zone_id,
    center_x, center_y, radius, compound_w, compound_h, gate_angle,
    level, wall_level, gate_hp, gate_max_hp,
    buildings, member_ids, member_roles, assembly_open, status,
    shield_until, siege_vulnerable
  ) VALUES (
    v_clean_name, v_uid, COALESCE(v_cost_res->>'player_name', 'Tông Chủ'), v_clean_zone,
    p_center_x, p_center_y, v_radius, v_comp_w, v_comp_h, 1.5708,
    1, 1, 5000, 5000,
    jsonb_build_object(
      'main_hall', 1,
      'disciple_dorm', 1,
      'elder_pavilion', 1,
      'library_pavilion', 1,
      'alchemy_pavilion', 0,
      'forge_pavilion', 0,
      'treasury_vault', 0,
      'watchtower', 1,
      'spirit_array', 0
    ),
    ARRAY[v_uid],
    jsonb_build_object(v_uid, 'leader'),
    false,
    'active',
    now() + interval '15 minutes',
    false
  )
  RETURNING * INTO v_sect;

  -- Immediately mirror sect metadata into game_saves & return authoritative save_revision!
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
-- 4. NEW RPC: rpc_sect_get_my_status (Anti-Vanish Explicit Server Truth Check)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_get_my_status(
  p_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid  text;
  v_sect public.open_world_sects%ROWTYPE;
  v_role text;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE lower(leader_user_id) = lower(v_uid) OR v_uid = ANY(member_ids)
   ORDER BY created_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'has_sect', false, 'sect', null, 'role', null);
  END IF;

  v_role := CASE
    WHEN lower(v_sect.leader_user_id) = lower(v_uid) THEN 'leader'
    ELSE COALESCE(NULLIF(v_sect.member_roles->>v_uid, ''), 'outer_disciple')
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'has_sect', true,
    'sect', to_jsonb(v_sect),
    'role', v_role
  );
END;
$$;

-- ============================================================================
-- 5. NEW RPC: rpc_sect_assign_role (Leader Appoints Elder / Inner / Outer Disciple)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_assign_role(
  p_sect_id        uuid,
  p_target_user_id text,
  p_role           text,
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid  text;
  v_sect public.open_world_sects%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_role NOT IN ('elder', 'inner_disciple', 'outer_disciple') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ROLE', 'error', 'Chức vụ không hợp lệ (chỉ chấp nhận elder, inner_disciple, outer_disciple).');
  END IF;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy Sơn Môn.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ Chưởng Môn / Tông Chủ mới có quyền phong chức!');
  END IF;

  IF lower(p_target_user_id) = lower(v_sect.leader_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_DEMOTE_LEADER', 'error', 'Không thể tự giáng chức Chưởng Môn.');
  END IF;

  UPDATE public.open_world_sects
     SET member_ids   = CASE WHEN p_target_user_id = ANY(member_ids) THEN member_ids ELSE array_append(member_ids, p_target_user_id) END,
         member_roles = COALESCE(member_roles, '{}'::jsonb) || jsonb_build_object(p_target_user_id, p_role),
         updated_at   = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'sect', to_jsonb(v_sect));
END;
$$;

-- ============================================================================
-- 6. NEW RPC: rpc_sect_set_assembly (Leader Opens/Closes Summit Assembly for Tier 3/4)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_set_assembly(
  p_sect_id uuid,
  p_open    boolean,
  p_token   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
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
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy Sơn Môn.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ Tông Chủ mới có quyền mở/đóng Lệnh Triệu Tập Nghị Sự!');
  END IF;

  UPDATE public.open_world_sects
     SET assembly_open = COALESCE(p_open, false),
         updated_at    = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object('ok', true, 'sect', to_jsonb(v_sect));
END;
$$;

-- Grants for all new/updated RPCs
REVOKE ALL ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_sect_get_my_status(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_sect_assign_role(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_sect_set_assembly(uuid, boolean, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_sect_get_my_status(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_sect_assign_role(uuid, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_sect_set_assembly(uuid, boolean, text) TO anon, authenticated;

-- ============================================================================
-- 7. REGISTER ZERO-404 SCHEMA MARKER IN world_global_registry (exact column: item_id)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'world_global_registry'
  ) THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES (
      'system_schema:open_world_sects',
      'system_schema',
      'open_world_sects',
      'system',
      'Migration 008 (4-Tier Sect)',
      false,
      jsonb_build_object('version', 8, 'tiers', 4, 'compound_w', 2200, 'compound_h', 2800)
    )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;

COMMIT;
