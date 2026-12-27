-- ============================================================================
-- MIGRATION 029: FIX POSTGRESQL 42P10 ON `rpc_dungeon_enter_and_sync`
--                + RESTORE OBSTACLE-SAFE AI COLUMNS, MAX_LV = 112, & B4-B5 RARE SKILL CALL
--
-- Strictly additive & idempotent (0 destructive DDL/DML statements!).
--
-- Root Cause Fixed:
--   1. `migration_027` added `ON CONFLICT (instance_id, floor, template_id) DO NOTHING`
--      inside `app_private.spawn_dungeon_floor_entities` (both mob & boss inserts),
--      but `public.dungeon_entities` had NO unique index/constraint on
--      `(instance_id, floor, template_id)` — causing PostgreSQL `42P10`
--      (`invalid_column_reference`) -> HTTP 400 Bad Request on every new dungeon entry
--      or floor advance!
--   2. Adds `CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_entities_inst_floor_tpl`
--      on `public.dungeon_entities (instance_id, floor, template_id)` so both
--      `ON CONFLICT` clauses match an exact unique index atomically.
--   3. Upgrades `app_private.spawn_dungeon_floor_entities`:
--      - Preserves 100% v2.15.0 rebalanced HP/ATK/DEF/XP curves & Guaranteed Floor Boss
--        on EVERY floor (`1..max_floors`).
--      - Caps entity levels cleanly to `MAX_LV = 112` (v2.16.0).
--      - Restores wall/pillar obstacle push (`public.fn_move_entity_with_obstacles`),
--        explicit AI stats (`ai_state`, `aggro_radius`, `leash_radius`, `attack_range`,
--        `move_speed`, `attack_cooldown_ms`, `attack_damage`, `facing_dir`),
--        `floorBosses`/`finalBoss` config metadata, and `mobs_total` update.
--   4. Fixes 3-arg call to `public.rpc_roll_dungeon_rare_skill(integer, text, text)`
--      inside `rpc_dungeon_apply_action` & `rpc_dungeon_claim_chest` (was passing 4 args
--      in wrong order and getting silently swallowed by `EXCEPTION WHEN others`).
-- ============================================================================

-- 1. Create the missing UNIQUE INDEX required by `ON CONFLICT (instance_id, floor, template_id)`
CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_entities_inst_floor_tpl
  ON public.dungeon_entities (instance_id, floor, template_id);

-- 2. Harden `app_private.spawn_dungeon_floor_entities` (42P10-proof, MAX_LV=112, obstacle-safe AI)
CREATE OR REPLACE FUNCTION app_private.spawn_dungeon_floor_entities(
  p_instance_id  uuid,
  p_dungeon_id   integer,
  p_tier         integer,
  p_floor        integer,
  p_max_floors   integer,
  p_floor_config jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_cfg           jsonb := COALESCE(p_floor_config, '{}'::jsonb);
  v_tier          integer := GREATEST(1, LEAST(5, COALESCE(p_tier, 1)));
  v_floor         integer := GREATEST(1, COALESCE(p_floor, 1));
  v_max_floors    integer := GREATEST(1, COALESCE(p_max_floors, 15));
  v_is_final      boolean := (v_floor >= v_max_floors);
  v_min_lv        integer := GREATEST(1, LEAST(112, COALESCE(NULLIF(v_cfg->>'minLv', '')::integer, 10 + (v_tier - 1) * 20)));
  v_max_lv        integer := GREATEST(v_min_lv, LEAST(112, COALESCE(NULLIF(v_cfg->>'maxLv', '')::integer, v_min_lv + 20)));
  v_floor_lv      integer;
  v_mobs_total    integer := GREATEST(4, LEAST(100, COALESCE(NULLIF(v_cfg->>'mobCount', '')::integer, 48)));
  v_elite_count   integer := GREATEST(1, LEAST(v_mobs_total, COALESCE(NULLIF(v_cfg->>'eliteCount', '')::integer, 6)));
  v_theme_label   text := COALESCE(NULLIF(btrim(v_cfg->>'themeLabel'), ''), 'Bí Cảnh');
  v_dg_name       text := COALESCE(NULLIF(btrim(v_cfg->>'dungeonName'), ''), format('Bí Cảnh #%s', p_dungeon_id));
  v_sprites       jsonb := CASE WHEN jsonb_typeof(v_cfg->'mobSprites') = 'array' AND jsonb_array_length(v_cfg->'mobSprites') > 0
                                THEN v_cfg->'mobSprites'
                                ELSE '["mon_wolf_dark","mon_beast_fire","mon_golem_stone"]'::jsonb END;
  v_rooms         jsonb := CASE WHEN jsonb_typeof(v_cfg->'combatRooms') = 'array' AND jsonb_array_length(v_cfg->'combatRooms') > 0
                                THEN v_cfg->'combatRooms'
                                ELSE '[{"x":980,"y":280,"w":760,"h":460,"cx":1360,"cy":510},{"x":980,"y":1020,"w":760,"h":460,"cx":1360,"cy":1250},{"x":1860,"y":540,"w":760,"h":680,"cx":2240,"cy":880}]'::jsonb END;
  v_boss_room     jsonb := CASE WHEN jsonb_typeof(v_cfg->'bossRoom') = 'object'
                                THEN v_cfg->'bossRoom'
                                ELSE '{"cx":2980,"cy":900}'::jsonb END;
  v_obstacles     jsonb := CASE WHEN jsonb_typeof(v_cfg->'obstacles') = 'array' THEN v_cfg->'obstacles' ELSE '[]'::jsonb END;
  v_map_w         numeric := GREATEST(1200, COALESCE(NULLIF(v_cfg->>'mapW', '')::numeric, 3600));
  v_map_h         numeric := GREATEST(900, COALESCE(NULLIF(v_cfg->>'mapH', '')::numeric, 2000));
  v_i             integer;
  v_is_elite      boolean;
  v_rm            jsonb;
  v_hx            numeric;
  v_hy            numeric;
  v_pos_safe      jsonb;
  v_hash_x        bigint;
  v_hash_y        bigint;
  v_mob_lv        integer;
  v_mob_base_hp   numeric;
  v_mob_hp        bigint;
  v_mob_atk       integer;
  v_mob_def       integer;
  v_mob_xp        integer;
  v_mob_sprite    text;
  v_boss_json     jsonb;
  v_boss_lv       integer;
  v_boss_base_hp  numeric;
  v_boss_hp       bigint;
  v_boss_atk      integer;
  v_boss_def      integer;
  v_boss_xp       integer;
  v_boss_name     text;
  v_boss_sprite   text;
  v_boss_tpl_id   text;
  v_boss_skills   jsonb := '[]'::jsonb;
  v_boss_x        numeric;
  v_boss_y        numeric;
  v_existing_cnt  integer := 0;
BEGIN
  IF jsonb_typeof(v_obstacles) = 'array' AND jsonb_array_length(v_obstacles) > 0 THEN
    UPDATE public.dungeon_instances
       SET obstacles_json = v_obstacles,
           map_w          = v_map_w,
           map_h          = v_map_h,
           updated_at     = now()
     WHERE id = p_instance_id;
  END IF;

  SELECT count(*)::integer INTO v_existing_cnt
    FROM public.dungeon_entities
   WHERE instance_id = p_instance_id
     AND floor       = v_floor;

  IF v_existing_cnt > 0 THEN
    RETURN jsonb_build_object('ok', true, 'reused', true, 'count', v_existing_cnt);
  END IF;

  v_floor_lv := LEAST(112, GREATEST(1,
    v_min_lv + floor(((v_floor - 1)::numeric / GREATEST(1, v_max_floors - 1)::numeric) * (v_max_lv - v_min_lv))::integer
  ));

  FOR v_i IN 0..(v_mobs_total - 1) LOOP
    v_is_elite := (v_i < v_elite_count);
    v_rm := v_rooms->(v_i % jsonb_array_length(v_rooms));

    v_hash_x := abs(hashtext(p_instance_id::text || '_f' || v_floor::text || '_x_' || v_i::text));
    v_hash_y := abs(hashtext(p_instance_id::text || '_f' || v_floor::text || '_y_' || v_i::text));

    v_hx := round(
      COALESCE((v_rm->>'x')::numeric, 1000) + 90
      + ((v_hash_x % 1000)::numeric / 1000.0) * GREATEST(80, COALESCE((v_rm->>'w')::numeric, 640) - 180)
    );
    v_hy := round(
      COALESCE((v_rm->>'y')::numeric, 400) + 90
      + ((v_hash_y % 1000)::numeric / 1000.0) * GREATEST(80, COALESCE((v_rm->>'h')::numeric, 420) - 180)
    );

    v_pos_safe := public.fn_move_entity_with_obstacles(
      v_hx, v_hy, 0, 0, CASE WHEN v_is_elite THEN 22 ELSE 16 END, v_obstacles, v_map_w, v_map_h
    );
    v_hx := COALESCE((v_pos_safe->>'x')::numeric, v_hx);
    v_hy := COALESCE((v_pos_safe->>'y')::numeric, v_hy);

    v_mob_lv := LEAST(112, GREATEST(1, v_floor_lv + CASE WHEN v_is_elite THEN 2 ELSE 0 END));
    v_mob_base_hp := 135 + (v_mob_lv - 1) * 26 + power(GREATEST(0, v_mob_lv - 1)::numeric, 1.98) * 0.55;
    v_mob_hp := GREATEST(120, round(v_mob_base_hp * CASE WHEN v_is_elite THEN 2.4 ELSE 1.0 END)::bigint);
    v_mob_atk := GREATEST(12, round((14 + (v_mob_lv - 1) * 2.4 + power(GREATEST(0, v_mob_lv - 1)::numeric, 1.85) * 0.045) * CASE WHEN v_is_elite THEN 1.45 ELSE 1.0 END)::integer);
    v_mob_def := GREATEST(6, round((8 + (v_mob_lv - 1) * 0.68) * CASE WHEN v_is_elite THEN 1.2 ELSE 1.0 END)::integer);
    v_mob_xp := GREATEST(12, round((80 + v_mob_lv * 45 + power(v_mob_lv::numeric, 2.15) * 3.8) / LEAST(58.0, 9.0 + v_mob_lv * 0.42) * CASE WHEN v_is_elite THEN 2.4 ELSE 1.0 END)::integer);
    v_mob_sprite := COALESCE(v_sprites->>(v_i % jsonb_array_length(v_sprites)), 'mon_wolf_dark');

    INSERT INTO public.dungeon_entities (
      instance_id, floor, entity_kind, template_id, name, level,
      x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
      ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
      facing_dir, meta, status
    )
    VALUES (
      p_instance_id,
      v_floor,
      'mob',
      format('dg_%s_f%s_m%s', lpad(p_dungeon_id::text, 3, '0'), v_floor, v_i),
      CASE WHEN v_is_elite
        THEN format('Tinh Anh %s (Lv.%s)', v_theme_label, v_mob_lv)
        ELSE format('Quái %s (Lv.%s)', v_theme_label, v_mob_lv)
      END,
      v_mob_lv,
      v_hx, v_hy, v_hx, v_hy,
      v_mob_hp, v_mob_hp,
      v_mob_def, GREATEST(5, round(v_mob_def * 0.9)::integer),
      'idle',
      CASE WHEN v_is_elite THEN 500 ELSE 400 END,
      780,
      CASE WHEN v_is_elite THEN 125 ELSE 92 END,
      CASE WHEN v_is_elite THEN 170 ELSE 155 END,
      CASE WHEN v_is_elite THEN 1150 ELSE 1300 END,
      v_mob_atk,
      1,
      jsonb_build_object(
        'elite', v_is_elite,
        'tier', v_tier,
        'atk', v_mob_atk,
        'sprite', v_mob_sprite,
        'xp', v_mob_xp,
        'gold', 0,
        'r', CASE WHEN v_is_elite THEN 22 ELSE 16 END,
        'sp', CASE WHEN v_is_elite THEN 170 ELSE 155 END
      ),
      'alive'
    )
    ON CONFLICT (instance_id, floor, template_id) DO NOTHING;
  END LOOP;

  -- GUARANTEED FLOOR BOSS ON EVERY FLOOR (1..max_floors) -> spawns Boss Chest on kill!
  v_boss_x := ROUND(COALESCE(NULLIF(v_boss_room->>'cx', '')::numeric, 2980) + 40);
  v_boss_y := ROUND(COALESCE(NULLIF(v_boss_room->>'cy', '')::numeric, 900));
  v_pos_safe := public.fn_move_entity_with_obstacles(v_boss_x, v_boss_y, 0, 0, 28, v_obstacles, v_map_w, v_map_h);
  v_boss_x := COALESCE((v_pos_safe->>'x')::numeric, v_boss_x);
  v_boss_y := COALESCE((v_pos_safe->>'y')::numeric, v_boss_y);

  v_boss_tpl_id := CASE WHEN v_is_final THEN 'boss_final' ELSE format('boss_f%s', v_floor) END;

  IF v_is_final THEN
    v_boss_json := COALESCE(v_cfg->'finalBoss', '{}'::jsonb);
    v_boss_name := COALESCE(
      NULLIF(btrim(v_boss_json->>'name'), ''),
      NULLIF(btrim(v_cfg->>'finalBossName'), ''),
      format('Chúa Tể %s', v_dg_name)
    );
    v_boss_sprite := COALESCE(
      NULLIF(btrim(v_boss_json->>'sprite'), ''),
      NULLIF(btrim(v_cfg->>'finalBossSprite'), ''),
      'boss_ancient_dragon'
    );
    v_boss_skills := CASE
      WHEN jsonb_typeof(v_boss_json->'specialSkills') = 'array' THEN v_boss_json->'specialSkills'
      WHEN jsonb_typeof(v_cfg->'bossSkills') = 'array' THEN v_cfg->'bossSkills'
      ELSE '[]'::jsonb
    END;
  ELSE
    v_boss_json := NULL;
    IF jsonb_typeof(v_cfg->'floorBosses') = 'array' AND jsonb_array_length(v_cfg->'floorBosses') >= v_floor THEN
      v_boss_json := (v_cfg->'floorBosses')->(v_floor - 1);
    END IF;
    v_boss_name := COALESCE(
      NULLIF(btrim(v_boss_json->>'name'), ''),
      NULLIF(btrim(v_cfg->>'floorBossName'), ''),
      format('Thủ Vệ Tầng %s · %s', v_floor, v_theme_label)
    );
    v_boss_sprite := COALESCE(
      NULLIF(btrim(v_boss_json->>'sprite'), ''),
      NULLIF(btrim(v_cfg->>'floorBossSprite'), ''),
      'mon_golem_stone'
    );
    v_boss_skills := CASE
      WHEN v_boss_json IS NOT NULL AND v_boss_json ? 'specialSkill' AND v_boss_json->'specialSkill' IS NOT NULL
        THEN jsonb_build_array(v_boss_json->'specialSkill')
      WHEN jsonb_typeof(v_cfg->'bossSkills') = 'array' THEN v_cfg->'bossSkills'
      ELSE '[]'::jsonb
    END;
  END IF;

  v_boss_lv := LEAST(112, GREATEST(2, v_floor_lv + CASE WHEN v_is_final THEN 6 ELSE 3 END));
  v_boss_base_hp := 135 + (v_boss_lv - 1) * 26 + power(GREATEST(0, v_boss_lv - 1)::numeric, 1.98) * 0.55;
  v_boss_hp := GREATEST(900, round(v_boss_base_hp * CASE WHEN v_is_final THEN 9.2 ELSE 6.5 END)::bigint);
  v_boss_atk := GREATEST(28, round((14 + (v_boss_lv - 1) * 2.4 + power(GREATEST(0, v_boss_lv - 1)::numeric, 1.85) * 0.045) * CASE WHEN v_is_final THEN 2.45 ELSE 2.05 END)::integer);
  v_boss_def := GREATEST(12, round((8 + (v_boss_lv - 1) * 0.68) * CASE WHEN v_is_final THEN 1.55 ELSE 1.35 END)::integer);
  v_boss_xp := GREATEST(80, round((80 + v_boss_lv * 45 + power(v_boss_lv::numeric, 2.15) * 3.8) / LEAST(58.0, 9.0 + v_boss_lv * 0.42) * CASE WHEN v_is_final THEN 9.0 ELSE 6.2 END)::integer);

  INSERT INTO public.dungeon_entities (
    instance_id, floor, entity_kind, template_id, name, level,
    x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
    ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
    facing_dir, meta, status
  )
  VALUES (
    p_instance_id,
    v_floor,
    'boss',
    v_boss_tpl_id,
    v_boss_name,
    v_boss_lv,
    v_boss_x, v_boss_y, v_boss_x, v_boss_y,
    v_boss_hp, v_boss_hp,
    v_boss_def, v_boss_def,
    'idle', 500, 780, 240, 175, 1150, v_boss_atk,
    -1,
    jsonb_build_object(
      'boss', true,
      'isFloorBoss', NOT v_is_final,
      'isFinalBoss', v_is_final,
      'finalBoss', v_is_final,
      'tier', v_tier,
      'atk', v_boss_atk,
      'sprite', v_boss_sprite,
      'xp', v_boss_xp,
      'gold', 0,
      'r', CASE WHEN v_is_final THEN 42 ELSE 34 END,
      'sp', 175,
      'skills', v_boss_skills,
      'specialSkills', v_boss_skills
    ),
    'alive'
  )
  ON CONFLICT (instance_id, floor, template_id) DO NOTHING;

  UPDATE public.dungeon_instances
     SET current_floor    = v_floor,
         mobs_total       = (SELECT count(*) FROM public.dungeon_entities WHERE instance_id = p_instance_id AND floor = v_floor AND entity_kind <> 'boss'),
         mobs_alive       = (SELECT count(*) FROM public.dungeon_entities WHERE instance_id = p_instance_id AND floor = v_floor AND entity_kind <> 'boss' AND status = 'alive'),
         boss_alive       = EXISTS (SELECT 1 FROM public.dungeon_entities WHERE instance_id = p_instance_id AND floor = v_floor AND entity_kind = 'boss' AND status = 'alive'),
         state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         floor_started_at = now(),
         updated_at       = now()
   WHERE id = p_instance_id;

  RETURN jsonb_build_object('ok', true, 'reused', false, 'mobs', v_mobs_total, 'hasBoss', true);
END;
$$;

REVOKE ALL ON FUNCTION app_private.spawn_dungeon_floor_entities(uuid, integer, integer, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;

-- 3. Patch `public.rpc_dungeon_apply_action` to call 3-arg `rpc_roll_dungeon_rare_skill(integer, text, text)`
--    while keeping 100% of v2.15.0 30%->1 Ha Pham drops & Boss Chest single-owner logic!
CREATE OR REPLACE FUNCTION public.rpc_dungeon_apply_action(
  p_instance_id   uuid,
  p_floor         integer,
  p_hits          jsonb,
  p_support_score bigint DEFAULT 0,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid            text;
  v_actor_name     text;
  v_inst           public.dungeon_instances%ROWTYPE;
  v_hits           jsonb := CASE WHEN jsonb_typeof(p_hits) = 'array' THEN p_hits ELSE '[]'::jsonb END;
  v_hit            jsonb;
  v_ent            public.dungeon_entities%ROWTYPE;
  v_ent_id         uuid;
  v_raw_dmg        bigint;
  v_valid_dmg      bigint;
  v_new_hp         bigint;
  v_killed         boolean;
  v_is_elite       boolean;
  v_drop_ha_pham   integer;
  v_total_dmg      bigint := 0;
  v_boss_dmg       bigint := 0;
  v_sup_score      bigint := GREATEST(0, LEAST(500000, COALESCE(p_support_score, 0)));
  v_updated_ents   jsonb := '[]'::jsonb;
  v_dead_ids       jsonb := '[]'::jsonb;
  v_drops          jsonb := '[]'::jsonb;
  v_spawned_chests jsonb := '[]'::jsonb;
  v_mobs_alive     integer := 0;
  v_boss_alive     boolean := false;
  v_floor_adv      boolean := false;
  v_new_floor      integer := NULL;
  v_new_fl_ents    jsonb := '[]'::jsonb;
  v_new_fl_chests  jsonb := '[]'::jsonb;
  v_cleared        boolean := false;
  v_rare_drop      jsonb := NULL;
  v_top_contribs   jsonb := '[]'::jsonb;
  v_top1_uid       text;
  v_top1_name      text;
  v_top3_uids      text[];
  v_boss_top3      jsonb := '[]'::jsonb;
  v_owner_uid      text;
  v_owner_name     text;
  v_owner_rule     text;
  v_ch_type        text;
  v_ch_row         public.dungeon_chests%ROWTYPE;
  v_i              integer;
  v_max_hits       integer;
  v_now_ms         bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phòng phó bản.');
  END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND', 'error', 'Phòng phó bản không tồn tại.');
  END IF;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  IF v_inst.status <> 'active' OR (p_floor IS NOT NULL AND p_floor <> v_inst.current_floor) THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC), '[]'::jsonb)
      INTO v_new_fl_ents
      FROM public.dungeon_entities e
     WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor AND e.status = 'alive';

    RETURN jsonb_build_object(
      'ok', true,
      'staleFloor', true,
      'instance', to_jsonb(v_inst),
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
      'updatedEntities', '[]'::jsonb,
      'deadEntityIds', '[]'::jsonb,
      'spawnedChests', '[]'::jsonb,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'floorAdvanced', (p_floor IS NOT NULL AND v_inst.current_floor > p_floor),
      'newFloor', v_inst.current_floor,
      'newFloorEntities', v_new_fl_ents,
      'cleared', (v_inst.status = 'cleared'),
      'serverNowMs', v_now_ms
    );
  END IF;

  SELECT COALESCE(character_name, 'Tu Sĩ') INTO v_actor_name
    FROM public.dungeon_contributions
   WHERE instance_id = v_inst.id
     AND user_id     = v_uid;
  IF v_actor_name IS NULL THEN
    SELECT COALESCE(character_name, 'Tu Sĩ') INTO v_actor_name
      FROM public.dungeon_player_states
     WHERE instance_id = v_inst.id
       AND user_id     = v_uid;
  END IF;
  IF v_actor_name IS NULL THEN
    v_actor_name := 'Tu Sĩ';
  END IF;

  v_max_hits := LEAST(40, jsonb_array_length(v_hits));
  FOR v_i IN 0..(v_max_hits - 1) LOOP
    v_hit := v_hits->v_i;
    BEGIN
      v_ent_id := NULLIF(btrim(COALESCE(v_hit->>'entityId', '')), '')::uuid;
    EXCEPTION WHEN others THEN
      v_ent_id := NULL;
    END;
    IF v_ent_id IS NULL THEN CONTINUE; END IF;

    SELECT * INTO v_ent
      FROM public.dungeon_entities
     WHERE id          = v_ent_id
       AND instance_id = v_inst.id
       AND floor       = v_inst.current_floor
       FOR UPDATE;

    IF NOT FOUND OR v_ent.status <> 'alive' THEN
      IF FOUND AND v_ent.status = 'dead' THEN
        v_dead_ids := v_dead_ids || jsonb_build_array(v_ent.id);
      END IF;
      CONTINUE;
    END IF;

    v_raw_dmg := GREATEST(1, COALESCE(NULLIF(v_hit->>'damage', '')::bigint, 1));
    v_valid_dmg := LEAST(
      v_raw_dmg,
      GREATEST(250000::bigint, ROUND(v_ent.max_hp * 0.45)::bigint)
    );
    v_new_hp := GREATEST(0::bigint, v_ent.hp - v_valid_dmg);
    v_killed := (v_new_hp = 0);

    UPDATE public.dungeon_entities
       SET hp            = v_new_hp,
           status        = CASE WHEN v_killed THEN 'dead' ELSE 'alive' END,
           ai_state      = CASE WHEN v_killed THEN 'dead' ELSE 'chase' END,
           aggro_user_id = v_uid,
           state_version = state_version + 1,
           updated_at    = now()
     WHERE id = v_ent.id
     RETURNING * INTO v_ent;

    v_total_dmg := v_total_dmg + v_valid_dmg;

    IF v_ent.entity_kind = 'boss' THEN
      v_boss_dmg := v_boss_dmg + v_valid_dmg;

      INSERT INTO public.dungeon_boss_damage (
        instance_id, boss_entity_id, user_id, character_name, damage_dealt, first_hit_at, updated_at
      )
      VALUES (
        v_inst.id, v_ent.id, v_uid, v_actor_name, v_valid_dmg, now(), now()
      )
      ON CONFLICT (instance_id, boss_entity_id, user_id) DO UPDATE
        SET damage_dealt   = public.dungeon_boss_damage.damage_dealt + EXCLUDED.damage_dealt,
            character_name = EXCLUDED.character_name,
            updated_at     = now();

      IF v_killed THEN
        SELECT
          (array_agg(r.user_id ORDER BY r.damage_dealt DESC, r.first_hit_at ASC))[1],
          (array_agg(r.character_name ORDER BY r.damage_dealt DESC, r.first_hit_at ASC))[1],
          COALESCE(array_agg(r.user_id ORDER BY r.damage_dealt DESC, r.first_hit_at ASC), ARRAY[]::text[]),
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'userId', r.user_id,
                'characterName', r.character_name,
                'damageDealt', r.damage_dealt
              )
              ORDER BY r.damage_dealt DESC, r.first_hit_at ASC
            ),
            '[]'::jsonb
          )
        INTO v_top1_uid, v_top1_name, v_top3_uids, v_boss_top3
        FROM (
          SELECT user_id, character_name, damage_dealt, first_hit_at
            FROM public.dungeon_boss_damage
           WHERE instance_id    = v_inst.id
             AND boss_entity_id = v_ent.id
           ORDER BY damage_dealt DESC, first_hit_at ASC
           LIMIT 3
        ) r;

        IF v_uid = ANY(v_top3_uids) THEN
          v_owner_uid  := v_uid;
          v_owner_name := v_actor_name;
          v_owner_rule := 'TOP3_KILLER';
        ELSE
          v_owner_uid  := COALESCE(v_top1_uid, v_uid);
          v_owner_name := COALESCE(v_top1_name, v_actor_name);
          v_owner_rule := 'OUTSIDE_TOP3_FALLBACK_TOP1';
        END IF;

        v_ch_type := CASE WHEN v_inst.current_floor >= v_inst.max_floors THEN 'main_reward' ELSE 'boss' END;

        INSERT INTO public.dungeon_chests (
          instance_id, floor, chest_key, chest_type, boss_entity_id, tier, x, y,
          owner_user_id, owner_name, ownership_rule, killer_user_id, killer_name, status
        )
        VALUES (
          v_inst.id, v_inst.current_floor, 'boss_' || v_ent.id::text, v_ch_type, v_ent.id, v_inst.tier, v_ent.x, v_ent.y,
          v_owner_uid, v_owner_name, v_owner_rule, v_uid, v_actor_name, 'active'
        )
        ON CONFLICT (instance_id, floor, chest_key) DO UPDATE
          SET owner_user_id = public.dungeon_chests.owner_user_id
        RETURNING * INTO v_ch_row;

        v_spawned_chests := v_spawned_chests || jsonb_build_array(
          app_private.serialize_chest_row(v_ch_row) || jsonb_build_object('bossTop3', v_boss_top3)
        );
      END IF;
    END IF;

    v_updated_ents := v_updated_ents || jsonb_build_array(
      jsonb_build_object(
        'id', v_ent.id,
        'hp', v_ent.hp,
        'max_hp', v_ent.max_hp,
        'status', v_ent.status,
        'ai_state', v_ent.ai_state,
        'x', v_ent.x,
        'y', v_ent.y,
        'facing_dir', v_ent.facing_dir,
        'aggro_user_id', v_ent.aggro_user_id,
        'state_version', v_ent.state_version,
        'validDamage', v_valid_dmg,
        'killed', v_killed,
        'isBoss', (v_ent.entity_kind = 'boss'),
        'isCrit', COALESCE((v_hit->>'isCrit')::boolean, false),
        'damageType', COALESCE(v_hit->>'damageType', 'physical')
      )
    );

    IF v_killed THEN
      v_dead_ids := v_dead_ids || jsonb_build_array(v_ent.id);
      v_is_elite := COALESCE((v_ent.meta->>'elite')::boolean, false);

      IF v_ent.entity_kind = 'boss' THEN
        v_drop_ha_pham := 0;
      ELSIF v_is_elite THEN
        v_drop_ha_pham := LEAST(45, GREATEST(5, 5 + (v_inst.tier - 1) * 6 + floor(random() * 15)::integer));
      ELSE
        v_drop_ha_pham := CASE WHEN random() < 0.30 THEN 1 ELSE 0 END;
      END IF;

      v_drops := v_drops || jsonb_build_array(
        jsonb_build_object(
          'entityId', v_ent.id,
          'name', v_ent.name,
          'xp', COALESCE((v_ent.meta->>'xp')::integer, 20),
          'gold', v_drop_ha_pham,
          'haPham', v_drop_ha_pham,
          'isElite', v_is_elite,
          'isBoss', (v_ent.entity_kind = 'boss')
        )
      );
    END IF;
  END LOOP;

  IF v_total_dmg > 0 OR v_sup_score > 0 THEN
    INSERT INTO public.dungeon_contributions (
      instance_id, user_id, character_name,
      damage_dealt, boss_damage_dealt, support_buff_score, total_score, updated_at
    )
    VALUES (
      v_inst.id, v_uid, v_actor_name,
      v_total_dmg, v_boss_dmg, v_sup_score, v_total_dmg + v_sup_score, now()
    )
    ON CONFLICT (instance_id, user_id) DO UPDATE
      SET damage_dealt       = public.dungeon_contributions.damage_dealt + EXCLUDED.damage_dealt,
          boss_damage_dealt  = public.dungeon_contributions.boss_damage_dealt + EXCLUDED.boss_damage_dealt,
          support_buff_score = public.dungeon_contributions.support_buff_score + EXCLUDED.support_buff_score,
          total_score        = public.dungeon_contributions.total_score + EXCLUDED.total_score,
          updated_at         = now();
  END IF;

  SELECT count(*) FILTER (WHERE entity_kind <> 'boss' AND status = 'alive'),
         COALESCE(bool_or(entity_kind = 'boss' AND status = 'alive'), false)
    INTO v_mobs_alive, v_boss_alive
    FROM public.dungeon_entities
   WHERE instance_id = v_inst.id
     AND floor       = v_inst.current_floor;

  UPDATE public.dungeon_instances
     SET mobs_alive       = v_mobs_alive,
         boss_alive       = v_boss_alive,
         state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         updated_at       = now()
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  IF v_mobs_alive = 0 AND NOT v_boss_alive THEN
    IF v_inst.current_floor < v_inst.max_floors THEN
      v_new_floor := v_inst.current_floor + 1;
      UPDATE public.dungeon_instances
         SET current_floor    = v_new_floor,
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = now()
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;

      PERFORM app_private.spawn_dungeon_floor_entities(
        v_inst.id, v_inst.dungeon_id, v_inst.tier, v_new_floor, v_inst.max_floors, v_inst.floor_config
      );
      PERFORM app_private.ensure_floor_chests(v_inst.id, v_inst.tier, v_new_floor, v_inst.floor_config);

      SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
      SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC), '[]'::jsonb)
        INTO v_new_fl_ents
        FROM public.dungeon_entities e
       WHERE e.instance_id = v_inst.id AND e.floor = v_new_floor AND e.status = 'alive';

      SELECT COALESCE(jsonb_agg(app_private.serialize_chest_row(ch) ORDER BY ch.created_at ASC), '[]'::jsonb)
        INTO v_new_fl_chests
        FROM public.dungeon_chests ch
       WHERE ch.instance_id = v_inst.id AND ch.floor = v_new_floor AND ch.status = 'active';
      v_floor_adv := true;
    ELSE
      UPDATE public.dungeon_instances
         SET status           = 'cleared',
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = now()
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;
      v_cleared := true;

      IF v_inst.tier >= 4 THEN
        BEGIN
          v_rare_drop := public.rpc_roll_dungeon_rare_skill(
            v_inst.tier, 'clear_' || v_inst.id::text, p_token
          );
        EXCEPTION WHEN others THEN
          v_rare_drop := NULL;
        END;
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'user_id', c.user_id,
               'player_name', c.character_name,
               'damage_dealt', c.damage_dealt,
               'damage_taken', c.damage_taken,
               'healing_shield_done', c.healing_shield_done,
               'support_buff_score', c.support_buff_score,
               'total_score', c.total_score,
               'boss_damage_dealt', c.boss_damage_dealt
             )
             ORDER BY c.total_score DESC, c.damage_dealt DESC, c.updated_at ASC
           ),
           '[]'::jsonb
         )
    INTO v_top_contribs
    FROM public.dungeon_contributions c
   WHERE c.instance_id = v_inst.id;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'instance', to_jsonb(v_inst),
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'updatedEntities', v_updated_ents,
    'deadEntityIds', v_dead_ids,
    'spawnedChests', v_spawned_chests,
    'drops', v_drops,
    'topContributions', v_top_contribs,
    'floorAdvanced', v_floor_adv,
    'newFloor', v_new_floor,
    'newFloorEntities', v_new_fl_ents,
    'newFloorChests', v_new_fl_chests,
    'cleared', v_cleared,
    'rareSkillDrop', v_rare_drop,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 4. Patch `public.rpc_dungeon_claim_chest` to call 3-arg `rpc_roll_dungeon_rare_skill(integer, text, text)`
--    while keeping 100% of v2.15.0 20% Boss Diamonds (B1:1-2..B5:1-10) & 0% Floor Chest Diamonds!
CREATE OR REPLACE FUNCTION public.rpc_dungeon_claim_chest(
  p_instance_id    uuid,
  p_chest_id       uuid,
  p_character_name text DEFAULT 'Tu Sĩ',
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_char_name  text := public.sanitize_game_text(COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'), 40);
  v_chest      public.dungeon_chests%ROWTYPE;
  v_tier       integer;
  v_state_seq  bigint := 1;
  v_gold       integer;
  v_diamonds   integer := 0;
  v_max_diam   integer;
  v_pills      integer;
  v_stones     integer;
  v_herbs      integer;
  v_item_tier  integer;
  v_rare_drop  jsonb := NULL;
  v_rewards    jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED', 'code', 'UNAUTHORIZED');
  END IF;
  IF p_instance_id IS NULL OR p_chest_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_INPUT', 'code', 'INVALID_INPUT');
  END IF;
  IF v_char_name = '' THEN v_char_name := 'Tu Sĩ'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('single_chest_' || p_chest_id::text));

  SELECT * INTO v_chest
    FROM public.dungeon_chests
   WHERE id          = p_chest_id
     AND instance_id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'CHEST_NOT_FOUND', 'code', 'CHEST_NOT_FOUND');
  END IF;

  IF v_chest.status <> 'active' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'CHEST_ALREADY_CLAIMED',
      'code', 'CHEST_ALREADY_CLAIMED',
      'chestId', v_chest.id,
      'claimedByUserId', v_chest.claimed_by_user_id,
      'claimedByName', COALESCE(v_chest.claimed_by_name, 'Tu Sĩ')
    );
  END IF;

  IF (v_chest.chest_type IN ('boss', 'main_reward') OR v_chest.owner_user_id IS NOT NULL)
     AND v_chest.owner_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'CHEST_OWNED_BY_OTHER',
      'code', 'CHEST_OWNED_BY_OTHER',
      'chestId', v_chest.id,
      'ownerUserId', v_chest.owner_user_id,
      'ownerName', COALESCE(v_chest.owner_name, 'Tu Sĩ'),
      'ownershipRule', v_chest.ownership_rule
    );
  END IF;

  v_tier := GREATEST(1, LEAST(5, COALESCE(v_chest.tier, 1)));
  v_max_diam := v_tier * 2;

  IF v_chest.chest_type = 'main_reward' THEN
    v_gold := CASE v_tier
      WHEN 1 THEN 100 + floor(random() * 101)::integer
      WHEN 2 THEN 300 + floor(random() * 251)::integer
      WHEN 3 THEN 700 + floor(random() * 501)::integer
      WHEN 4 THEN 1400 + floor(random() * 801)::integer
      ELSE        2000 + floor(random() * 1501)::integer
    END;
    v_pills     := 3 + v_tier;
    v_stones    := 3 + v_tier * 2;
    v_herbs     := 3 + v_tier;
    v_item_tier := LEAST(5, GREATEST(2, v_tier));
    IF random() < 0.20 THEN
      v_diamonds := LEAST(v_max_diam, GREATEST(1, 1 + floor(random() * v_max_diam)::integer));
    END IF;
  ELSIF v_chest.chest_type = 'boss' THEN
    v_gold := CASE v_tier
      WHEN 1 THEN 50 + floor(random() * 71)::integer
      WHEN 2 THEN 150 + floor(random() * 151)::integer
      WHEN 3 THEN 350 + floor(random() * 351)::integer
      WHEN 4 THEN 700 + floor(random() * 701)::integer
      ELSE        1200 + floor(random() * 1301)::integer
    END;
    v_pills     := 2 + v_tier;
    v_stones    := 2 + v_tier;
    v_herbs     := 2 + v_tier;
    v_item_tier := LEAST(5, GREATEST(1, v_tier));
    IF random() < 0.20 THEN
      v_diamonds := LEAST(v_max_diam, GREATEST(1, 1 + floor(random() * v_max_diam)::integer));
    END IF;
  ELSE
    v_gold := CASE v_tier
      WHEN 1 THEN 5 + floor(random() * 8)::integer
      WHEN 2 THEN 12 + floor(random() * 9)::integer
      WHEN 3 THEN 20 + floor(random() * 9)::integer
      WHEN 4 THEN 28 + floor(random() * 9)::integer
      ELSE        36 + floor(random() * 10)::integer
    END;
    v_diamonds  := 0;
    v_pills     := 1 + LEAST(2, v_tier);
    v_stones    := 1 + v_tier;
    v_herbs     := 2;
    v_item_tier := LEAST(4, GREATEST(1, v_tier));
  END IF;

  IF v_tier >= 4 AND v_chest.chest_type IN ('boss', 'main_reward') THEN
    BEGIN
      v_rare_drop := public.rpc_roll_dungeon_rare_skill(
        v_tier, 'chest_' || v_chest.id::text, p_token
      );
    EXCEPTION WHEN others THEN
      v_rare_drop := NULL;
    END;
  END IF;

  v_rewards := jsonb_build_object(
    'gold', v_gold,
    'haPham', v_gold,
    'diamonds', v_diamonds,
    'pills', v_pills,
    'stones', v_stones,
    'herbs', v_herbs,
    'protectCharm', CASE WHEN v_tier >= 3 AND v_chest.chest_type IN ('boss', 'main_reward') THEN 1 ELSE 0 END,
    'itemTier', v_item_tier,
    'rareSkillDrop', v_rare_drop
  );

  UPDATE public.dungeon_chests
     SET status             = 'claimed',
         claimed_by_user_id = v_uid,
         claimed_by_name    = v_char_name,
         claimed_at         = now(),
         rewards_json       = v_rewards
   WHERE id = v_chest.id;

  UPDATE public.dungeon_instances
     SET state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         updated_at       = now()
   WHERE id = p_instance_id
   RETURNING state_seq INTO v_state_seq;

  RETURN jsonb_build_object(
    'ok', true,
    'chestId', v_chest.id,
    'chestType', v_chest.chest_type,
    'status', 'claimed',
    'claimedByUserId', v_uid,
    'claimedByName', v_char_name,
    'rewards', v_rewards,
    'stateSeq', COALESCE(v_state_seq, 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_claim_chest(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_claim_chest(uuid, uuid, text, text) TO anon, authenticated;
