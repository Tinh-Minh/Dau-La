-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 011: LIVING SECT (300 DISCIPLES, 9 FACILITIES, 9 OFFICES)
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Upgrades public.open_world_sects & adds server-authoritative RPCs:
--   1. Columns on public.open_world_sects:
--        - founder_class_id text NOT NULL DEFAULT 'kiem_tu'
--        - facilities       jsonb NOT NULL DEFAULT '{}'::jsonb
--        - npc_disciples    jsonb NOT NULL DEFAULT '[]'::jsonb
--        - sect_warehouse   jsonb NOT NULL DEFAULT '{}'::jsonb
--        - last_harvest_at  timestamptz NOT NULL DEFAULT now()
--        - last_attacked_at timestamptz
--   2. Upgrades rpc_sect_claim_land (saves founder_class_id + 6 starter Lv.1
--      facilities + 5 starter disciples from the 300-template pool).
--   3. Adds rpc_sect_recruit_or_promote_disciple (recruit unique templateId 1-300,
--      promote outer->inner->core->personal, assign 9 Elder/Instructor offices,
--      assign facility zone).
--   4. Adds rpc_sect_upgrade_and_harvest_facility (upgrade Lv 1->5 deducting
--      Linh Thạch atomically; harvest using SERVER CLOCK now() - last_harvest_at
--      with +50% specialty match bonus for assigned Elder/Instructor).
--   5. Upgrades rpc_sect_damage_gate (stamps last_attacked_at = now() &
--      status = 'under_siege' for instant Realtime defense mobilization).
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTEND public.open_world_sects (100% backward compatible)
-- ============================================================================
ALTER TABLE public.open_world_sects
  ADD COLUMN IF NOT EXISTS founder_class_id text NOT NULL DEFAULT 'kiem_tu',
  ADD COLUMN IF NOT EXISTS facilities       jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS npc_disciples    jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sect_warehouse   jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS last_harvest_at  timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_attacked_at timestamptz;

-- Default starter facilities & 5 living disciples backfill for existing sects that are empty
UPDATE public.open_world_sects
   SET facilities = jsonb_build_object(
         'herb_garden',        jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'alchemy_furnace',    jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'blacksmith_forge',   jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'fishing_pond',       jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'beast_ranch',        jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'training_ground',    jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'scripture_pavilion', jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'enforcement_hall',   jsonb_build_object('level', 1, 'last_harvest_at', now()),
         'guardian_tower',     jsonb_build_object('level', 1, 'last_harvest_at', now())
       )
 WHERE facilities IS NULL OR facilities = '{}'::jsonb;

UPDATE public.open_world_sects
   SET npc_disciples = jsonb_build_array(
         jsonb_build_object('id', 'sd_init_1', 'templateId', 'disciple_tpl_001', 'name', 'Lâm Thanh Phong', 'rank', 'outer', 'officeRole', null, 'specialty', 'herb',     'level', 10, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'herb_garden'),
         jsonb_build_object('id', 'sd_init_2', 'templateId', 'disciple_tpl_002', 'name', 'Trần Nhược Thủy', 'rank', 'outer', 'officeRole', null, 'specialty', 'alchemy',  'level', 11, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'alchemy_furnace'),
         jsonb_build_object('id', 'sd_init_3', 'templateId', 'disciple_tpl_003', 'name', 'Mộ Vô Kỵ',        'rank', 'outer', 'officeRole', null, 'specialty', 'forge',    'level', 12, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'blacksmith_forge'),
         jsonb_build_object('id', 'sd_init_4', 'templateId', 'disciple_tpl_004', 'name', 'Hàn Thanh Tuyết', 'rank', 'outer', 'officeRole', null, 'specialty', 'fishing',  'level', 11, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'fishing_pond'),
         jsonb_build_object('id', 'sd_init_5', 'templateId', 'disciple_tpl_009', 'name', 'Sở Hạo Thiên',    'rank', 'inner', 'officeRole', null, 'specialty', 'teaching', 'level', 14, 'loyalty', 75, 'contribution', 220, 'assignedZone', 'training_ground')
       )
 WHERE npc_disciples IS NULL OR jsonb_typeof(npc_disciples) <> 'array' OR jsonb_array_length(npc_disciples) = 0;

-- Keep strict RLS & Realtime publication
ALTER TABLE public.open_world_sects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated;

-- ============================================================================
-- 2. PRIVATE HELPER: DEFAULT FACILITIES + STARTER DISCIPLES BUILDER
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.default_living_sect_facilities()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    'herb_garden',        jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'alchemy_furnace',    jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'blacksmith_forge',   jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'fishing_pond',       jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'beast_ranch',        jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'training_ground',    jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'scripture_pavilion', jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'enforcement_hall',   jsonb_build_object('level', 1, 'last_harvest_at', now()),
    'guardian_tower',     jsonb_build_object('level', 1, 'last_harvest_at', now())
  );
$$;

CREATE OR REPLACE FUNCTION app_private.default_living_sect_disciples()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_array(
    jsonb_build_object('id', 'sd_init_1', 'templateId', 'disciple_tpl_001', 'name', 'Lâm Thanh Phong', 'rank', 'outer', 'officeRole', null, 'specialty', 'herb',     'level', 10, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'herb_garden'),
    jsonb_build_object('id', 'sd_init_2', 'templateId', 'disciple_tpl_002', 'name', 'Trần Nhược Thủy', 'rank', 'outer', 'officeRole', null, 'specialty', 'alchemy',  'level', 11, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'alchemy_furnace'),
    jsonb_build_object('id', 'sd_init_3', 'templateId', 'disciple_tpl_003', 'name', 'Mộ Vô Kỵ',        'rank', 'outer', 'officeRole', null, 'specialty', 'forge',    'level', 12, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'blacksmith_forge'),
    jsonb_build_object('id', 'sd_init_4', 'templateId', 'disciple_tpl_004', 'name', 'Hàn Thanh Tuyết', 'rank', 'outer', 'officeRole', null, 'specialty', 'fishing',  'level', 11, 'loyalty', 70, 'contribution', 120, 'assignedZone', 'fishing_pond'),
    jsonb_build_object('id', 'sd_init_5', 'templateId', 'disciple_tpl_009', 'name', 'Sở Hạo Thiên',    'rank', 'inner', 'officeRole', null, 'specialty', 'teaching', 'level', 14, 'loyalty', 75, 'contribution', 220, 'assignedZone', 'training_ground')
  );
$$;

REVOKE ALL ON FUNCTION app_private.default_living_sect_facilities() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.default_living_sect_disciples() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. UPGRADE rpc_sect_claim_land (Stores founder_class_id + 6+ facilities + 5 starter disciples)
--    Drop old 6-arg overload first so PostgREST resolves cleanly with 0 ambiguity!
-- ============================================================================
DROP FUNCTION IF EXISTS public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text);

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

  v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_init_cost, true);
  IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN
    RETURN v_cost_res;
  END IF;

  INSERT INTO public.open_world_sects (
    sect_name, leader_user_id, leader_name, zone_id,
    center_x, center_y, radius, compound_w, compound_h, gate_angle,
    level, wall_level, gate_hp, gate_max_hp,
    buildings, member_ids, member_roles, assembly_open, status,
    shield_until, siege_vulnerable,
    founder_class_id, facilities, npc_disciples, sect_warehouse, last_harvest_at
  ) VALUES (
    v_clean_name, v_uid, COALESCE(v_cost_res->>'player_name', 'Tông Chủ'), v_clean_zone,
    p_center_x, p_center_y, v_radius, v_comp_w, v_comp_h, 1.5708,
    1, 1, 5000, 5000,
    jsonb_build_object(
      'main_hall', 1,
      'disciple_dorm', 1,
      'elder_pavilion', 1,
      'library_pavilion', 1,
      'alchemy_pavilion', 1,
      'forge_pavilion', 1,
      'treasury_vault', 0,
      'watchtower', 1,
      'spirit_array', 0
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
-- 4. NEW RPC: rpc_sect_recruit_or_promote_disciple
--    Actions:
--      - 'recruit': adds a new NPC disciple with unique templateId (1..300) in sect
--      - 'promote_rank': outer -> inner -> core -> personal (validates loyalty/level/contrib)
--      - 'assign_office': appoints 1 of 9 offices (8 Elder offices max 1 each; instructor max 3)
--      - 'assign_zone': reassigns disciple to one of 9 facility zones
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_recruit_or_promote_disciple(
  p_sect_id uuid,
  p_action  text,
  p_payload jsonb DEFAULT '{}'::jsonb,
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
  v_list          jsonb;
  v_new_list      jsonb := '[]'::jsonb;
  v_item          jsonb;
  v_target_id     text;
  v_tpl_id        text;
  v_name          text;
  v_spec          text;
  v_zone          text;
  v_rank          text;
  v_office        text;
  v_max_disciples integer;
  v_office_max    integer;
  v_office_cnt    integer := 0;
  v_found         boolean := false;
  v_lv            integer;
  v_loy           integer;
  v_contrib       integer;
  v_cost          bigint := 0;
  v_cost_res      jsonb;
  v_valid_zones   text[] := ARRAY[
    'herb_garden', 'alchemy_furnace', 'blacksmith_forge', 'fishing_pond',
    'beast_ranch', 'training_ground', 'scripture_pavilion', 'enforcement_hall', 'guardian_tower'
  ];
  v_valid_offices text[] := ARRAY[
    'elder_scripture', 'elder_alchemy', 'elder_forge', 'elder_herb',
    'elder_guardian', 'elder_enforcement', 'elder_law', 'instructor', 'elder_beast'
  ];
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

  IF lower(v_sect.leader_user_id) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ Tông Chủ mới được chiêu mộ, thăng bậc hoặc phong chức đệ tử.');
  END IF;

  v_list := CASE WHEN jsonb_typeof(v_sect.npc_disciples) = 'array' THEN v_sect.npc_disciples ELSE '[]'::jsonb END;
  v_max_disciples := 8 + GREATEST(1, v_sect.level) * 4;

  IF p_action = 'recruit' THEN
    IF jsonb_array_length(v_list) >= v_max_disciples THEN
      RETURN jsonb_build_object('ok', false, 'code', 'MAX_DISCIPLES', 'error', format('Đã đạt hạn mức %s đệ tử (nâng cấp Sơn Môn để mở thêm).', v_max_disciples));
    END IF;

    v_tpl_id := public.sanitize_game_text(COALESCE(p_payload->>'templateId', ''), 32);
    IF v_tpl_id !~ '^disciple_tpl_(00[1-9]|0[1-9][0-9]|[12][0-9]{2}|300)$' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TEMPLATE', 'error', 'Mã mẫu đệ tử không hợp lệ (chỉ chấp nhận 001..300).');
    END IF;

    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_list) elem
       WHERE elem->>'templateId' = v_tpl_id
    ) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'DUPLICATE_TEMPLATE', 'error', 'Mẫu đệ tử này đã phục vụ trong Sơn Môn!');
    END IF;

    v_name := public.sanitize_game_text(COALESCE(p_payload->>'name', 'Đệ Tử Mới'), 32);
    v_spec := public.sanitize_game_text(COALESCE(p_payload->>'specialty', 'herb'), 24);
    v_zone := COALESCE(p_payload->>'assignedZone', 'herb_garden');
    IF NOT (v_zone = ANY(v_valid_zones)) THEN v_zone := 'herb_garden'; END IF;
    v_lv := GREATEST(1, LEAST(80, COALESCE((p_payload->>'level')::integer, 10)));

    v_cost := 150;
    v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
    IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;

    v_item := jsonb_build_object(
      'id', COALESCE(NULLIF(public.sanitize_game_text(COALESCE(p_payload->>'id', ''), 40), ''), 'sd_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
      'templateId', v_tpl_id,
      'name', v_name,
      'rank', 'outer',
      'officeRole', null,
      'specialty', v_spec,
      'level', v_lv,
      'loyalty', 68,
      'contribution', 60,
      'assignedZone', v_zone
    );
    v_new_list := v_list || jsonb_build_array(v_item);

  ELSIF p_action = 'promote_rank' THEN
    v_target_id := COALESCE(p_payload->>'discipleId', '');
    v_rank := COALESCE(p_payload->>'targetRank', '');
    IF v_rank NOT IN ('inner', 'core', 'personal', 'instructor', 'elder') THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_RANK', 'error', 'Cấp bậc mục tiêu không hợp lệ.');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_list) LOOP
      IF v_item->>'id' = v_target_id THEN
        v_found := true;
        v_lv := COALESCE((v_item->>'level')::integer, 1);
        v_loy := COALESCE((v_item->>'loyalty')::integer, 50);
        v_contrib := COALESCE((v_item->>'contribution')::integer, 0);

        IF v_rank = 'core' AND (v_lv < 15 OR v_loy < 70) THEN
          RETURN jsonb_build_object('ok', false, 'code', 'REQUIREMENTS_NOT_MET', 'error', 'Phong Đệ Tử Nòng Cốt cần Cấp ≥ 15 và Trung Thành ≥ 70!');
        END IF;
        IF v_rank = 'elder' AND (v_lv < 20 OR v_loy < 75) THEN
          RETURN jsonb_build_object('ok', false, 'code', 'REQUIREMENTS_NOT_MET', 'error', 'Phong Trưởng Lão cần Cấp ≥ 20 và Trung Thành ≥ 75!');
        END IF;

        v_item := jsonb_set(v_item, '{rank}', to_jsonb(v_rank), true);
      END IF;
      v_new_list := v_new_list || jsonb_build_array(v_item);
    END LOOP;
    IF NOT v_found THEN
      RETURN jsonb_build_object('ok', false, 'code', 'DISCIPLE_NOT_FOUND', 'error', 'Không tìm thấy đệ tử trong Sơn Môn.');
    END IF;

  ELSIF p_action = 'assign_office' THEN
    v_target_id := COALESCE(p_payload->>'discipleId', '');
    v_office := NULLIF(COALESCE(p_payload->>'officeRole', ''), '');
    IF v_office IS NOT NULL AND NOT (v_office = ANY(v_valid_offices)) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OFFICE', 'error', 'Chức vụ Trưởng Lão / Giáo Tập không hợp lệ.');
    END IF;

    IF v_office IS NOT NULL THEN
      v_office_max := CASE WHEN v_office = 'instructor' THEN 3 ELSE 1 END;
      SELECT count(*) INTO v_office_cnt
        FROM jsonb_array_elements(v_list) elem
       WHERE elem->>'officeRole' = v_office
         AND elem->>'id' <> v_target_id;
      IF v_office_cnt >= v_office_max THEN
        RETURN jsonb_build_object('ok', false, 'code', 'OFFICE_FULL', 'error', format('Chức vụ này đã đủ %s/%s suất! Hãy miễn nhiệm người cũ trước.', v_office_cnt, v_office_max));
      END IF;
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_list) LOOP
      IF v_item->>'id' = v_target_id THEN
        v_found := true;
        IF v_office IS NULL THEN
          v_item := jsonb_set(v_item, '{officeRole}', 'null'::jsonb, true);
        ELSE
          v_item := jsonb_set(v_item, '{officeRole}', to_jsonb(v_office), true);
          IF v_office = 'instructor' THEN
            v_item := jsonb_set(v_item, '{rank}', '"instructor"'::jsonb, true);
            v_item := jsonb_set(v_item, '{assignedZone}', '"training_ground"'::jsonb, true);
          ELSE
            v_item := jsonb_set(v_item, '{rank}', '"elder"'::jsonb, true);
          END IF;
        END IF;
      END IF;
      v_new_list := v_new_list || jsonb_build_array(v_item);
    END LOOP;
    IF NOT v_found THEN
      RETURN jsonb_build_object('ok', false, 'code', 'DISCIPLE_NOT_FOUND', 'error', 'Không tìm thấy đệ tử để bổ nhiệm.');
    END IF;

  ELSIF p_action = 'assign_zone' THEN
    v_target_id := COALESCE(p_payload->>'discipleId', '');
    v_zone := COALESCE(p_payload->>'assignedZone', '');
    IF NOT (v_zone = ANY(v_valid_zones)) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ZONE', 'error', 'Khu công năng không hợp lệ.');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_list) LOOP
      IF v_item->>'id' = v_target_id THEN
        v_found := true;
        v_item := jsonb_set(v_item, '{assignedZone}', to_jsonb(v_zone), true);
      END IF;
      v_new_list := v_new_list || jsonb_build_array(v_item);
    END LOOP;
    IF NOT v_found THEN
      RETURN jsonb_build_object('ok', false, 'code', 'DISCIPLE_NOT_FOUND', 'error', 'Không tìm thấy đệ tử để điều động.');
    END IF;

  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ACTION', 'error', 'Thao tác quản lý đệ tử không hợp lệ.');
  END IF;

  UPDATE public.open_world_sects
     SET npc_disciples = v_new_list,
         updated_at    = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gold_left', CASE WHEN v_cost_res IS NOT NULL THEN (v_cost_res->>'gold_left')::bigint ELSE NULL END
  );
END;
$$;

-- ============================================================================
-- 5. NEW RPC: rpc_sect_upgrade_and_harvest_facility
--    - mode = 'upgrade': upgrades facility Lv 1 -> 5 (atomic Linh Thạch deduction)
--    - mode = 'harvest': SERVER CLOCK now() - last_harvest_at (anti time-hack!),
--      applies facility level mult + Elder buff + +50% specialty match bonus!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_sect_upgrade_and_harvest_facility(
  p_sect_id      uuid,
  p_facility_key text,
  p_mode         text,
  p_token        text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid            text;
  v_sect           public.open_world_sects%ROWTYPE;
  v_facs           jsonb;
  v_fac            jsonb;
  v_lv             integer;
  v_cost           bigint;
  v_cost_res       jsonb;
  v_last_ts        timestamptz;
  v_elapsed_hours  double precision;
  v_base_per_hr    double precision;
  v_res_key        text;
  v_office_id      text;
  v_match_spec     text;
  v_has_elder      boolean := false;
  v_matched_spec   boolean := false;
  v_has_law_elder  boolean := false;
  v_mult           double precision := 1.0;
  v_amount         integer;
  v_wh             jsonb;
  v_cur_qty        integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  CASE p_facility_key
    WHEN 'herb_garden'        THEN v_base_per_hr := 18;  v_res_key := 'herbs';          v_office_id := 'elder_herb';        v_match_spec := 'herb';
    WHEN 'alchemy_furnace'    THEN v_base_per_hr := 10;  v_res_key := 'pills';          v_office_id := 'elder_alchemy';     v_match_spec := 'alchemy';
    WHEN 'blacksmith_forge'   THEN v_base_per_hr := 12;  v_res_key := 'enhance_stones'; v_office_id := 'elder_forge';       v_match_spec := 'forge';
    WHEN 'fishing_pond'       THEN v_base_per_hr := 14;  v_res_key := 'spirit_fish';    v_office_id := 'elder_beast';       v_match_spec := 'fishing';
    WHEN 'beast_ranch'        THEN v_base_per_hr := 9;   v_res_key := 'beast_cores';    v_office_id := 'elder_beast';       v_match_spec := 'beast';
    WHEN 'training_ground'    THEN v_base_per_hr := 120; v_res_key := 'tu_vi';          v_office_id := 'instructor';        v_match_spec := 'teaching';
    WHEN 'scripture_pavilion' THEN v_base_per_hr := 24;  v_res_key := 'contribution';   v_office_id := 'elder_scripture';   v_match_spec := 'scripture';
    WHEN 'enforcement_hall'   THEN v_base_per_hr := 65;  v_res_key := 'gold';           v_office_id := 'elder_enforcement'; v_match_spec := 'law';
    WHEN 'guardian_tower'     THEN v_base_per_hr := 45;  v_res_key := 'gold';           v_office_id := 'elder_guardian';    v_match_spec := 'combat';
    ELSE
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_FACILITY', 'error', 'Khu công năng không hợp lệ.');
  END CASE;

  SELECT * INTO v_sect
    FROM public.open_world_sects
   WHERE id = p_sect_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Sơn Môn không tồn tại.');
  END IF;

  IF lower(v_sect.leader_user_id) <> lower(v_uid) AND NOT (v_uid = ANY(v_sect.member_ids)) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Chỉ thành viên Sơn Môn mới được thao tác khu công năng.');
  END IF;

  v_facs := COALESCE(v_sect.facilities, app_private.default_living_sect_facilities());
  v_fac  := COALESCE(v_facs->p_facility_key, jsonb_build_object('level', 1, 'last_harvest_at', COALESCE(v_sect.last_harvest_at, now())));
  v_lv   := GREATEST(1, LEAST(5, COALESCE((v_fac->>'level')::integer, 1)));

  IF p_mode = 'upgrade' THEN
    IF v_lv >= 5 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'MAX_LEVEL', 'error', 'Khu công năng này đã đạt Cấp 5 tối đa!');
    END IF;
    v_cost := v_lv * 550;
    v_cost_res := app_private.deduct_actor_sect_cost(v_uid, v_cost, false);
    IF NOT COALESCE((v_cost_res->>'ok')::boolean, false) THEN RETURN v_cost_res; END IF;

    v_fac := jsonb_set(v_fac, '{level}', to_jsonb(v_lv + 1), true);
    v_facs := jsonb_set(v_facs, ARRAY[p_facility_key], v_fac, true);

    UPDATE public.open_world_sects
       SET facilities = v_facs,
           updated_at = now()
     WHERE id = p_sect_id
     RETURNING * INTO v_sect;

    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'upgrade',
      'facility_key', p_facility_key,
      'new_level', v_lv + 1,
      'gold_spent', v_cost,
      'gold_left', (v_cost_res->>'gold_left')::bigint,
      'sect', to_jsonb(v_sect)
    );

  ELSIF p_mode = 'harvest' THEN
    v_last_ts := COALESCE((v_fac->>'last_harvest_at')::timestamptz, v_sect.last_harvest_at, now() - interval '10 minutes');
    v_elapsed_hours := GREATEST(0, LEAST(24.0, EXTRACT(EPOCH FROM (now() - v_last_ts)) / 3600.0));
    IF v_elapsed_hours < (1.0 / 60.0) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'COOLDOWN', 'error', 'Khu công năng vừa mới thu hoạch — vui lòng chờ ít nhất 1 phút!');
    END IF;

    -- Inspect assigned Elder / Instructor & Law Elder directly from server npc_disciples!
    SELECT
      bool_or(elem->>'officeRole' = v_office_id),
      bool_or(elem->>'officeRole' = v_office_id AND (elem->>'specialty' = v_match_spec OR (v_office_id = 'elder_beast' AND elem->>'specialty' IN ('beast', 'fishing')))),
      bool_or(elem->>'officeRole' = 'elder_law')
      INTO v_has_elder, v_matched_spec, v_has_law_elder
      FROM jsonb_array_elements(COALESCE(v_sect.npc_disciples, '[]'::jsonb)) elem;

    v_mult := 1.0 + (v_lv - 1) * 0.35;
    IF COALESCE(v_has_elder, false) THEN v_mult := v_mult * 1.25; END IF;
    IF COALESCE(v_matched_spec, false) THEN v_mult := v_mult * 1.50; END IF; -- +50% Đúng Người Đúng Việc!
    IF COALESCE(v_has_law_elder, false) THEN v_mult := v_mult * 1.15; END IF; -- +15% Kỷ Luật Pháp Luật!

    v_amount := GREATEST(1, FLOOR(v_base_per_hr * v_elapsed_hours * v_mult)::integer);
    v_wh := COALESCE(v_sect.sect_warehouse, '{}'::jsonb);
    v_cur_qty := COALESCE((v_wh->>v_res_key)::integer, 0);
    v_wh := jsonb_set(v_wh, ARRAY[v_res_key], to_jsonb(v_cur_qty + v_amount), true);

    v_fac := jsonb_set(v_fac, '{last_harvest_at}', to_jsonb(now()), true);
    v_facs := jsonb_set(v_facs, ARRAY[p_facility_key], v_fac, true);

    UPDATE public.open_world_sects
       SET facilities      = v_facs,
           sect_warehouse  = v_wh,
           last_harvest_at = now(),
           updated_at      = now()
     WHERE id = p_sect_id
     RETURNING * INTO v_sect;

    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'harvest',
      'facility_key', p_facility_key,
      'resource_key', v_res_key,
      'harvested_amount', v_amount,
      'specialty_bonus_applied', COALESCE(v_matched_spec, false),
      'multiplier', round(v_mult::numeric, 2),
      'sect', to_jsonb(v_sect)
    );
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MODE', 'error', 'Chế độ thao tác không hợp lệ (chỉ hỗ trợ upgrade/harvest).');
  END IF;
END;
$$;

-- ============================================================================
-- 6. UPGRADE rpc_sect_damage_gate (Stamps last_attacked_at & status='under_siege')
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
  v_uid    text;
  v_sect   public.open_world_sects%ROWTYPE;
  v_dmg    integer := GREATEST(1, LEAST(850, COALESCE(p_damage, 100)));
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
  UPDATE public.open_world_sects
     SET gate_hp          = v_new_hp,
         status           = 'under_siege',
         last_attacked_at = now(),
         updated_at       = now()
   WHERE id = p_sect_id
   RETURNING * INTO v_sect;

  RETURN jsonb_build_object(
    'ok', true,
    'sect', to_jsonb(v_sect),
    'gate_broken', (v_new_hp <= 0),
    'last_attacked_at', v_sect.last_attacked_at
  );
END;
$$;

-- ============================================================================
-- 7. STRICT PERMISSION GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_claim_land(text, text, double precision, double precision, double precision, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_recruit_or_promote_disciple(uuid, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_recruit_or_promote_disciple(uuid, text, jsonb, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_upgrade_and_harvest_facility(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_upgrade_and_harvest_facility(uuid, text, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_sect_damage_gate(uuid, integer, text) TO anon, authenticated;

COMMIT;
