-- ============================================================================
-- MIGRATION 032: MANUAL 2-WAY DUNGEON FLOOR PORTALS, SEPARATED BOSS CHEST
--                (>= 260px FROM NEXT-FLOOR GATE), NO FLOOR-1 EXIT PORTAL
--
-- Strictly additive & idempotent (ZERO DROP / DELETE / TRUNCATE!).
-- Preserves 100% of migration_030 & migration_031:
--   - Hard DUNGEON_TIMEOUT kick on expires_at <= now()
--   - Micro-batch hitCount (1..8) support
--   - Strict Ha Pham caps + 20% mob item drop + 20% Boss Chest Diamonds
--   - Top-3 Boss Chest ownership + B4-B5 rare skill roll
-- Changes:
--   1. Adds `unlocked_max_floor` & `cleared_floors` to `dungeon_instances`
--      and `current_floor` to `dungeon_player_states`.
--   2. `rpc_dungeon_apply_action`:
--      - REMOVES forced auto-jump to Floor N+1 when Boss/mobs fall!
--      - Spawns Boss Chest strictly separated (`>= 260px`, ~405px default)
--        from Next-Floor Gate / Final Completion Gate inside `bossRoom`.
--      - Marks floor cleared + unlocks `unlocked_max_floor = N+1` (or
--        `finalExitUnlocked = true` on `max_floors`) while KEEPING players
--        on Floor N so they can loot freely!
--   3. NEW `public.rpc_dungeon_change_floor(p_instance_id, p_target_floor, p_floor_config, p_token)`:
--      - Supports manual 2-way floor transitions (`N -> N+1` and `N -> N-1`).
--      - Rejects `p_target_floor < 1` (`EXIT_PORTAL_DISABLED_ON_FLOOR_1`).
--      - Rejects `N -> N+1` unless Floor N Boss is defeated (`FLOOR_LOCKED_BOSS_ALIVE`).
--      - Spawns entities & floor chests ONCE per floor (reuses exact alive/dead
--        mobs/bosses and active/claimed chests when returning `N -> N-1`:
--        ZERO boss respawn, ZERO chest dupe, unclaimed chests remain intact!).
--   4. Upgrades `rpc_dungeon_enter_and_sync` & `rpc_dungeon_room_snapshot` to
--      expose `unlockedMaxFloor`, `clearedFloors`, `nextPortalUnlocked`,
--      `prevPortalEnabled`, `exitPortalEnabled`, and `finalExitUnlocked`.
-- ============================================================================

ALTER TABLE public.dungeon_instances
  ADD COLUMN IF NOT EXISTS unlocked_max_floor integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cleared_floors     jsonb   NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.dungeon_player_states
  ADD COLUMN IF NOT EXISTS current_floor integer NOT NULL DEFAULT 1;

-- Helper: deterministic Boss Arena separated coordinates (Boss Chest vs Next/Final Gate >= 280px apart!)
CREATE OR REPLACE FUNCTION app_private.compute_boss_chest_coords(
  p_floor_config jsonb,
  p_fallback_x   numeric,
  p_fallback_y   numeric
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_br      jsonb := CASE WHEN jsonb_typeof(p_floor_config->'bossRoom') = 'object' THEN p_floor_config->'bossRoom' ELSE '{}'::jsonb END;
  v_cx      numeric := COALESCE(NULLIF(v_br->>'cx', '')::numeric, COALESCE(p_fallback_x, 2980));
  v_cy      numeric := COALESCE(NULLIF(v_br->>'cy', '')::numeric, COALESCE(p_fallback_y, 900));
  v_chest_x numeric := COALESCE(NULLIF(v_br->>'chestX', '')::numeric, ROUND(v_cx - 170));
  v_chest_y numeric := COALESCE(NULLIF(v_br->>'chestY', '')::numeric, ROUND(v_cy + 110));
  v_gate_x  numeric := COALESCE(NULLIF(v_br->>'nextGateX', '')::numeric, ROUND(v_cx + 170));
  v_gate_y  numeric := COALESCE(NULLIF(v_br->>'nextGateY', '')::numeric, ROUND(v_cy - 110));
  v_dist    numeric;
BEGIN
  v_dist := sqrt(power(v_chest_x - v_gate_x, 2) + power(v_chest_y - v_gate_y, 2));
  IF v_dist < 280 THEN
    v_chest_x := ROUND(v_cx - 170);
    v_chest_y := ROUND(v_cy + 110);
    v_gate_x  := ROUND(v_cx + 170);
    v_gate_y  := ROUND(v_cy - 110);
  END IF;
  RETURN jsonb_build_object(
    'chestX', v_chest_x,
    'chestY', v_chest_y,
    'gateX',  v_gate_x,
    'gateY',  v_gate_y,
    'dist',   ROUND(sqrt(power(v_chest_x - v_gate_x, 2) + power(v_chest_y - v_gate_y, 2)))
  );
END;
$$;

-- Helper: append floor number to `cleared_floors` JSON array without duplicates
CREATE OR REPLACE FUNCTION app_private.append_cleared_floor(
  p_cleared jsonb,
  p_floor   integer
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_arr jsonb := CASE WHEN jsonb_typeof(p_cleared) = 'array' THEN p_cleared ELSE '[]'::jsonb END;
BEGIN
  IF v_arr @> to_jsonb(ARRAY[p_floor]) THEN
    RETURN v_arr;
  END IF;
  RETURN v_arr || jsonb_build_array(p_floor);
END;
$$;

-- 1. Upgrade `public.rpc_dungeon_enter_and_sync` (emits manual portal unlock flags)
CREATE OR REPLACE FUNCTION public.rpc_dungeon_enter_and_sync(
  p_dungeon_id     integer,
  p_cycle_key      text,
  p_tier           integer,
  p_max_floors     integer,
  p_floor_config   jsonb,
  p_character_name text,
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_cycle         text := btrim(COALESCE(p_cycle_key, ''));
  v_name          text := public.sanitize_game_text(COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'), 40);
  v_tier          integer := GREATEST(1, LEAST(5, COALESCE(p_tier, 1)));
  v_max_fl        integer := GREATEST(1, LEAST(30, COALESCE(p_max_floors, 15)));
  v_cfg           jsonb := COALESCE(p_floor_config, '{}'::jsonb);
  v_obstacles     jsonb := CASE WHEN jsonb_typeof(v_cfg->'obstacles') = 'array' THEN v_cfg->'obstacles' ELSE '[]'::jsonb END;
  v_map_w         numeric := GREATEST(1200, COALESCE(NULLIF(v_cfg->>'mapW', '')::numeric, 3600));
  v_map_h         numeric := GREATEST(900, COALESCE(NULLIF(v_cfg->>'mapH', '')::numeric, 2000));
  v_entry_x       numeric := COALESCE(NULLIF((v_cfg->'entry'->>'x')::numeric, 0), 260);
  v_entry_y       numeric := COALESCE(NULLIF((v_cfg->'entry'->>'y')::numeric, 0), 900);
  v_safe_rad      numeric := GREATEST(180, COALESCE(NULLIF((v_cfg->>'safeSpawnRadius')::numeric, 0), 240));
  v_self_comps    jsonb := CASE WHEN jsonb_typeof(v_cfg->'selfCompanions') = 'array' THEN v_cfg->'selfCompanions' ELSE '[]'::jsonb END;
  v_inst          public.dungeon_instances%ROWTYPE;
  v_self_ps       public.dungeon_player_states%ROWTYPE;
  v_created       boolean := false;
  v_entities      jsonb := '[]'::jsonb;
  v_dead_ids      jsonb := '[]'::jsonb;
  v_contribs      jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_active_chests jsonb := '[]'::jsonb;
  v_claimed_cids  jsonb := '[]'::jsonb;
  v_boss_alive    boolean := true;
  v_next_unlocked boolean := false;
  v_final_exit    boolean := false;
  v_now           timestamptz := now();
  v_now_ms        bigint;
  v_expires_ms    bigint;
  v_rem_sec       integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_dungeon_id IS NULL OR p_dungeon_id < 1 OR p_dungeon_id > 100 OR v_cycle = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thông tin phó bản không hợp lệ.');
  END IF;
  IF v_name = '' THEN v_name := 'Tu Sĩ'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dungeon_inst_' || p_dungeon_id::text || '_' || v_cycle));

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE dungeon_id = p_dungeon_id
     AND cycle_key  = v_cycle
     FOR UPDATE;

  IF NOT FOUND THEN
    v_created := true;
    INSERT INTO public.dungeon_instances (
      dungeon_id, cycle_key, tier, current_floor, max_floors, unlocked_max_floor, cleared_floors, status,
      floor_config, obstacles_json, map_w, map_h, spawn_x, spawn_y, safe_spawn_radius,
      state_seq, instance_version, floor_started_at, expires_at, updated_at
    )
    VALUES (
      p_dungeon_id, v_cycle, v_tier, 1, v_max_fl, 1, '[]'::jsonb, 'active',
      v_cfg, v_obstacles, v_map_w, v_map_h, v_entry_x, v_entry_y, v_safe_rad,
      1, 1, v_now, v_now + interval '45 minutes', v_now
    )
    RETURNING * INTO v_inst;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, p_dungeon_id, v_tier, 1, v_max_fl, v_cfg
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  ELSE
    IF v_inst.status IN ('expired', 'closed')
       OR (v_inst.expires_at IS NOT NULL AND v_now >= v_inst.expires_at) THEN
      IF v_inst.status NOT IN ('expired', 'closed') THEN
        UPDATE public.dungeon_instances
           SET status           = 'expired',
               state_seq        = state_seq + 1,
               instance_version = state_seq + 1,
               updated_at       = v_now
         WHERE id = v_inst.id
         RETURNING * INTO v_inst;
      END IF;
      v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
      v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now)) * 1000)::bigint;
      RETURN jsonb_build_object(
        'ok', false,
        'expired', true,
        'force_exit', true,
        'reason', 'DUNGEON_TIMEOUT',
        'code', 'DUNGEON_TIMEOUT',
        'error', 'Bí Cảnh đã hết thời gian!',
        'remaining_sec', 0,
        'expires_at', v_inst.expires_at,
        'expiresAtMs', v_expires_ms,
        'server_now', v_now,
        'serverNowMs', v_now_ms
      );
    END IF;

    IF v_cfg <> '{}'::jsonb THEN
      UPDATE public.dungeon_instances
         SET floor_config      = CASE WHEN floor_config = '{}'::jsonb OR NOT (floor_config->'bossRoom' ? 'chestX') THEN v_cfg ELSE floor_config END,
             obstacles_json    = CASE WHEN jsonb_array_length(v_obstacles) > 0 THEN v_obstacles ELSE obstacles_json END,
             map_w             = CASE WHEN v_map_w > 0 THEN v_map_w ELSE map_w END,
             map_h             = CASE WHEN v_map_h > 0 THEN v_map_h ELSE map_h END,
             spawn_x           = v_entry_x,
             spawn_y           = v_entry_y,
             safe_spawn_radius = v_safe_rad,
             expires_at        = COALESCE(expires_at, COALESCE(floor_started_at, v_now) + interval '45 minutes'),
             updated_at        = v_now
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;
    END IF;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, v_inst.dungeon_id, v_inst.tier, v_inst.current_floor, v_inst.max_floors, v_inst.floor_config
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  END IF;

  PERFORM app_private.ensure_floor_chests(v_inst.id, v_inst.tier, v_inst.current_floor, COALESCE(NULLIF(v_cfg, '{}'::jsonb), v_inst.floor_config));

  INSERT INTO public.dungeon_contributions (instance_id, user_id, character_name, updated_at)
  VALUES (v_inst.id, v_uid, v_name, v_now)
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        updated_at     = v_now;

  INSERT INTO public.dungeon_player_states (
    instance_id, user_id, character_name, x, y, hp, max_hp,
    is_alive, revives_left, is_spectator, pos_seq, current_floor, companions_json, last_seen_at
  )
  VALUES (
    v_inst.id, v_uid, v_name,
    v_inst.spawn_x, v_inst.spawn_y,
    1000, 1000, true, 3, false, 1, v_inst.current_floor, v_self_comps, v_now
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name  = EXCLUDED.character_name,
        current_floor   = v_inst.current_floor,
        companions_json = CASE WHEN jsonb_array_length(EXCLUDED.companions_json) > 0
                               THEN EXCLUDED.companions_json
                               ELSE public.dungeon_player_states.companions_json END,
        last_seen_at    = v_now
  RETURNING * INTO v_self_ps;

  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC), '[]'::jsonb)
    INTO v_entities
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor AND e.status = 'alive';

  SELECT COALESCE(jsonb_agg(e.id), '[]'::jsonb)
    INTO v_dead_ids
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor AND e.status = 'dead';

  SELECT COALESCE(bool_or(e.entity_kind = 'boss' AND e.status = 'alive'), false)
    INTO v_boss_alive
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor;

  v_next_unlocked := (v_inst.current_floor < v_inst.max_floors)
                     AND (NOT v_boss_alive OR v_inst.unlocked_max_floor > v_inst.current_floor);
  v_final_exit    := (v_inst.current_floor >= v_inst.max_floors)
                     AND (NOT v_boss_alive OR v_inst.status = 'cleared');

  SELECT COALESCE(jsonb_agg(app_private.serialize_chest_row(ch) ORDER BY ch.created_at ASC), '[]'::jsonb)
    INTO v_active_chests
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_inst.current_floor AND ch.status = 'active';

  SELECT COALESCE(jsonb_agg(ch.id), '[]'::jsonb)
    INTO v_claimed_cids
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_inst.current_floor AND ch.status = 'claimed';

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
    INTO v_contribs
    FROM public.dungeon_contributions c
   WHERE c.instance_id = v_inst.id;

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'user_id', ps.user_id,
               'character_name', ps.character_name,
               'x', ps.x,
               'y', ps.y,
               'hp', ps.hp,
               'max_hp', ps.max_hp,
               'is_alive', ps.is_alive,
               'is_spectator', ps.is_spectator,
               'revives_left', ps.revives_left,
               'pos_seq', ps.pos_seq,
               'current_floor', ps.current_floor,
               'invulnerable_until_ms', CASE WHEN ps.invulnerable_until IS NOT NULL
                                             THEN floor(extract(epoch FROM ps.invulnerable_until) * 1000)::bigint
                                             ELSE 0 END,
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_player_states
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (v_now - interval '30 seconds');

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;
  v_rem_sec    := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'currentFloor', v_inst.current_floor,
    'maxFloors', v_inst.max_floors,
    'unlockedMaxFloor', GREATEST(1, v_inst.unlocked_max_floor),
    'clearedFloors', COALESCE(v_inst.cleared_floors, '[]'::jsonb),
    'nextPortalUnlocked', v_next_unlocked,
    'prevPortalEnabled', (v_inst.current_floor >= 2),
    'exitPortalEnabled', false,
    'finalExitUnlocked', v_final_exit,
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', v_now,
    'spawnX', v_inst.spawn_x,
    'spawnY', v_inst.spawn_y,
    'safeSpawnRadius', v_inst.safe_spawn_radius,
    'selfPlayerState', jsonb_build_object(
      'revivesLeft', v_self_ps.revives_left,
      'isAlive', v_self_ps.is_alive,
      'isSpectator', v_self_ps.is_spectator,
      'hp', v_self_ps.hp,
      'posSeq', v_self_ps.pos_seq,
      'currentFloor', v_inst.current_floor,
      'invulnerableUntilMs', CASE WHEN v_self_ps.invulnerable_until IS NOT NULL
                                  THEN floor(extract(epoch FROM v_self_ps.invulnerable_until) * 1000)::bigint
                                  ELSE 0 END
    ),
    'instance', to_jsonb(v_inst),
    'entities', v_entities,
    'deadEntityIds', v_dead_ids,
    'activeChests', v_active_chests,
    'claimedChestIds', v_claimed_cids,
    'contributions', v_contribs,
    'playerStates', v_player_states,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 2. Upgrade `public.rpc_dungeon_apply_action`:
--    - NEVER auto-advances floor when Boss dies!
--    - Spawns Boss Chest strictly separated (`>= 280px`) from Next-Floor Gate!
--    - Unlocks `nextPortalUnlocked` / `finalExitUnlocked` while keeping player on current floor!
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
  v_hit_cnt        integer;
  v_raw_dmg        bigint;
  v_valid_dmg      bigint;
  v_new_hp         bigint;
  v_killed         boolean;
  v_boss_killed    boolean := false;
  v_is_elite       boolean;
  v_drop_ha_pham   integer;
  v_r1             double precision;
  v_r2             double precision;
  v_raw_mats       text[] := ARRAY[
    'raw_linh_grass',
    'raw_wild_flower',
    'raw_iron_ore',
    'raw_beast_hide',
    'raw_beast_bone',
    'raw_spirit_wood',
    'raw_mineral_dust'
  ];
  v_item_drop      jsonb;
  v_total_dmg      bigint := 0;
  v_boss_dmg       bigint := 0;
  v_sup_score      bigint := GREATEST(0, LEAST(500000, COALESCE(p_support_score, 0)));
  v_updated_ents   jsonb := '[]'::jsonb;
  v_dead_ids       jsonb := '[]'::jsonb;
  v_drops          jsonb := '[]'::jsonb;
  v_spawned_chests jsonb := '[]'::jsonb;
  v_mobs_alive     integer := 0;
  v_boss_alive     boolean := false;
  v_next_unlocked  boolean := false;
  v_final_exit     boolean := false;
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
  v_ch_coords      jsonb;
  v_ch_x           numeric;
  v_ch_y           numeric;
  v_ch_row         public.dungeon_chests%ROWTYPE;
  v_i              integer;
  v_max_hits       integer;
  v_now            timestamptz := now();
  v_now_ms         bigint;
  v_expires_ms     bigint;
  v_rem_sec        integer;
  v_is_spec        boolean := false;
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

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;

  IF v_inst.status IN ('expired', 'closed')
     OR (v_inst.expires_at IS NOT NULL AND v_now >= v_inst.expires_at) THEN
    IF v_inst.status NOT IN ('expired', 'closed') THEN
      UPDATE public.dungeon_instances
         SET status           = 'expired',
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = v_now
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;
    END IF;
    RETURN jsonb_build_object(
      'ok', false,
      'expired', true,
      'force_exit', true,
      'reason', 'DUNGEON_TIMEOUT',
      'code', 'DUNGEON_TIMEOUT',
      'error', 'Bí Cảnh đã hết thời gian!',
      'remaining_sec', 0,
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_rem_sec := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

  SELECT COALESCE(is_spectator, false) INTO v_is_spec
    FROM public.dungeon_player_states
   WHERE instance_id = v_inst.id AND user_id = v_uid;
  IF v_is_spec THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PLAYER_IS_SPECTATING_OR_DEAD',
      'error', 'PLAYER_IS_SPECTATING_OR_DEAD',
      'isSpectator', true,
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'remaining_sec', v_rem_sec,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  IF p_floor IS NOT NULL AND p_floor <> v_inst.current_floor THEN
    RETURN jsonb_build_object(
      'ok', true,
      'staleFloor', true,
      'instance', to_jsonb(v_inst),
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
      'currentFloor', v_inst.current_floor,
      'updatedEntities', '[]'::jsonb,
      'deadEntityIds', '[]'::jsonb,
      'spawnedChests', '[]'::jsonb,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'floorAdvanced', false,
      'nextPortalUnlocked', (v_inst.current_floor < v_inst.max_floors AND (NOT v_inst.boss_alive OR v_inst.unlocked_max_floor > v_inst.current_floor)),
      'prevPortalEnabled', (v_inst.current_floor >= 2),
      'exitPortalEnabled', false,
      'finalExitUnlocked', (v_inst.current_floor >= v_inst.max_floors AND NOT v_inst.boss_alive),
      'cleared', (v_inst.status = 'cleared'),
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'remaining_sec', v_rem_sec,
      'server_now', v_now,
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

    v_hit_cnt := GREATEST(1, LEAST(8, COALESCE(
      NULLIF(v_hit->>'hitCount', '')::integer,
      NULLIF(v_hit->>'hit_count', '')::integer,
      1
    )));
    v_raw_dmg := GREATEST(1, COALESCE(NULLIF(v_hit->>'damage', '')::bigint, 1));
    v_valid_dmg := LEAST(
      v_raw_dmg,
      GREATEST(250000::bigint * v_hit_cnt, ROUND(v_ent.max_hp * LEAST(0.90, 0.45 * v_hit_cnt))::bigint)
    );
    v_new_hp := GREATEST(0::bigint, v_ent.hp - v_valid_dmg);
    v_killed := (v_new_hp = 0);

    UPDATE public.dungeon_entities
       SET hp            = v_new_hp,
           status        = CASE WHEN v_killed THEN 'dead' ELSE 'alive' END,
           ai_state      = CASE WHEN v_killed THEN 'dead' ELSE 'chase' END,
           aggro_user_id = v_uid,
           state_version = state_version + 1,
           updated_at    = v_now
     WHERE id = v_ent.id
     RETURNING * INTO v_ent;

    v_total_dmg := v_total_dmg + v_valid_dmg;

    IF v_ent.entity_kind = 'boss' THEN
      v_boss_dmg := v_boss_dmg + v_valid_dmg;

      INSERT INTO public.dungeon_boss_damage (
        instance_id, boss_entity_id, user_id, character_name, damage_dealt, first_hit_at, updated_at
      )
      VALUES (
        v_inst.id, v_ent.id, v_uid, v_actor_name, v_valid_dmg, v_now, v_now
      )
      ON CONFLICT (instance_id, boss_entity_id, user_id) DO UPDATE
        SET damage_dealt   = public.dungeon_boss_damage.damage_dealt + EXCLUDED.damage_dealt,
            character_name = EXCLUDED.character_name,
            updated_at     = v_now;

      IF v_killed THEN
        v_boss_killed := true;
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

        -- Compute deterministic Boss Chest coordinates strictly separated (>= 280px) from Next-Floor Gate!
        v_ch_coords := app_private.compute_boss_chest_coords(v_inst.floor_config, v_ent.home_x, v_ent.home_y);
        v_ch_x := COALESCE((v_ch_coords->>'chestX')::numeric, v_ent.x);
        v_ch_y := COALESCE((v_ch_coords->>'chestY')::numeric, v_ent.y);

        INSERT INTO public.dungeon_chests (
          instance_id, floor, chest_key, chest_type, boss_entity_id, tier, x, y,
          owner_user_id, owner_name, ownership_rule, killer_user_id, killer_name, status
        )
        VALUES (
          v_inst.id, v_inst.current_floor, 'boss_' || v_ent.id::text, v_ch_type, v_ent.id, v_inst.tier, v_ch_x, v_ch_y,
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
        'hitCount', v_hit_cnt,
        'killed', v_killed,
        'isBoss', (v_ent.entity_kind = 'boss'),
        'isCrit', COALESCE((v_hit->>'isCrit')::boolean, false),
        'damageType', COALESCE(v_hit->>'damageType', 'physical')
      )
    );

    IF v_killed THEN
      v_dead_ids := v_dead_ids || jsonb_build_array(v_ent.id);
      v_is_elite := COALESCE((v_ent.meta->>'elite')::boolean, false);
      v_item_drop := NULL;

      IF v_ent.entity_kind = 'boss' THEN
        v_drop_ha_pham := 0;
      ELSIF v_is_elite THEN
        v_drop_ha_pham := CASE WHEN random() < 0.60 THEN 2 + floor(random() * 4)::integer ELSE 0 END;
      ELSE
        v_drop_ha_pham := CASE WHEN random() < 0.30 THEN 1 ELSE 0 END;
      END IF;

      IF v_ent.entity_kind <> 'boss' THEN
        v_r1 := random();
        IF v_r1 < 0.20 THEN
          v_r2 := random();
          IF v_r2 < 0.90 THEN
            v_item_drop := jsonb_build_object(
              'category', 'raw_material',
              'kind', v_raw_mats[1 + floor(random() * array_length(v_raw_mats, 1))::integer],
              'qty', 1,
              'quality', 'common'
            );
          ELSIF v_r2 < 0.95 THEN
            v_item_drop := jsonb_build_object(
              'category', 'low_gear',
              'tier', CASE WHEN v_r2 < 0.935 THEN 0 ELSE 1 END,
              'quality', 'common'
            );
          ELSIF v_r2 < 0.98 THEN
            v_item_drop := jsonb_build_object(
              'category', 'low_weapon',
              'tier', CASE WHEN v_r2 < 0.97 THEN 0 ELSE 1 END,
              'quality', 'common'
            );
          ELSE
            v_item_drop := jsonb_build_object(
              'category', 'low_manual',
              'tier', 1,
              'quality', 'common'
            );
          END IF;
        END IF;
      END IF;

      v_drops := v_drops || jsonb_build_array(
        jsonb_build_object(
          'entityId', v_ent.id,
          'name', v_ent.name,
          'level', v_ent.level,
          'xp', COALESCE((v_ent.meta->>'xp')::integer, 20),
          'gold', v_drop_ha_pham,
          'haPham', v_drop_ha_pham,
          'itemDrop', v_item_drop,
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
      v_total_dmg, v_boss_dmg, v_sup_score, v_total_dmg + v_sup_score, v_now
    )
    ON CONFLICT (instance_id, user_id) DO UPDATE
      SET damage_dealt       = public.dungeon_contributions.damage_dealt + EXCLUDED.damage_dealt,
          boss_damage_dealt  = public.dungeon_contributions.boss_damage_dealt + EXCLUDED.boss_damage_dealt,
          support_buff_score = public.dungeon_contributions.support_buff_score + EXCLUDED.support_buff_score,
          total_score        = public.dungeon_contributions.total_score + EXCLUDED.total_score,
          updated_at         = v_now;
  END IF;

  SELECT count(*) FILTER (WHERE entity_kind <> 'boss' AND status = 'alive'),
         COALESCE(bool_or(entity_kind = 'boss' AND status = 'alive'), false)
    INTO v_mobs_alive, v_boss_alive
    FROM public.dungeon_entities
   WHERE instance_id = v_inst.id
     AND floor       = v_inst.current_floor;

  -- MANUAL FLOOR PROGRESSION LAW:
  -- When Floor Boss dies, NEVER force-jump `current_floor`!
  -- Only mark current floor cleared + unlock next floor portal (or final exit portal on max_floors)!
  IF NOT v_boss_alive THEN
    v_next_unlocked := (v_inst.current_floor < v_inst.max_floors);
    v_final_exit    := (v_inst.current_floor >= v_inst.max_floors);
    UPDATE public.dungeon_instances
       SET mobs_alive         = v_mobs_alive,
           boss_alive         = false,
           cleared_floors     = app_private.append_cleared_floor(cleared_floors, v_inst.current_floor),
           unlocked_max_floor = GREATEST(unlocked_max_floor, LEAST(max_floors, v_inst.current_floor + 1)),
           status             = CASE WHEN v_inst.current_floor >= v_inst.max_floors THEN 'cleared' ELSE status END,
           state_seq          = state_seq + 1,
           instance_version   = state_seq + 1,
           updated_at         = v_now
     WHERE id = v_inst.id
     RETURNING * INTO v_inst;

    IF v_boss_killed AND v_inst.current_floor >= v_inst.max_floors THEN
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
  ELSE
    v_next_unlocked := (v_inst.current_floor < v_inst.max_floors AND v_inst.unlocked_max_floor > v_inst.current_floor);
    v_final_exit    := false;
    UPDATE public.dungeon_instances
       SET mobs_alive       = v_mobs_alive,
           boss_alive       = v_boss_alive,
           state_seq        = state_seq + 1,
           instance_version = state_seq + 1,
           updated_at       = v_now
     WHERE id = v_inst.id
     RETURNING * INTO v_inst;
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

  v_now_ms     := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, now() + interval '45 minutes')) * 1000)::bigint;
  v_rem_sec    := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, now() + interval '45 minutes') - now())))::integer);

  RETURN jsonb_build_object(
    'ok', true,
    'instance', to_jsonb(v_inst),
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'currentFloor', v_inst.current_floor,
    'maxFloors', v_inst.max_floors,
    'unlockedMaxFloor', GREATEST(1, v_inst.unlocked_max_floor),
    'clearedFloors', COALESCE(v_inst.cleared_floors, '[]'::jsonb),
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'updatedEntities', v_updated_ents,
    'deadEntityIds', v_dead_ids,
    'spawnedChests', v_spawned_chests,
    'drops', v_drops,
    'topContributions', v_top_contribs,
    'floorAdvanced', false,
    'nextPortalUnlocked', v_next_unlocked,
    'prevPortalEnabled', (v_inst.current_floor >= 2),
    'exitPortalEnabled', false,
    'finalExitUnlocked', v_final_exit,
    'bossKilled', v_boss_killed,
    'cleared', v_cleared,
    'rareSkillDrop', v_rare_drop,
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', now(),
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 3. NEW RPC: `public.rpc_dungeon_change_floor` — Authoritative 2-Way Manual Floor Navigation (`N -> N+1` & `N -> N-1`)
CREATE OR REPLACE FUNCTION public.rpc_dungeon_change_floor(
  p_instance_id  uuid,
  p_target_floor integer,
  p_floor_config jsonb DEFAULT NULL,
  p_token        text  DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_inst          public.dungeon_instances%ROWTYPE;
  v_now           timestamptz := now();
  v_now_ms        bigint;
  v_expires_ms    bigint;
  v_rem_sec       integer;
  v_cur_floor     integer;
  v_target        integer := COALESCE(p_target_floor, 0);
  v_direction     text;
  v_cur_boss_up   boolean := false;
  v_eff_cfg       jsonb;
  v_entities      jsonb := '[]'::jsonb;
  v_dead_ids      jsonb := '[]'::jsonb;
  v_active_chests jsonb := '[]'::jsonb;
  v_claimed_cids  jsonb := '[]'::jsonb;
  v_contribs      jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_mobs_alive    integer := 0;
  v_boss_alive    boolean := false;
  v_next_unlocked boolean := false;
  v_final_exit    boolean := false;
  v_dest_x        numeric;
  v_dest_y        numeric;
  v_br            jsonb;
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

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;

  -- Hard timeout guard
  IF v_inst.status IN ('expired', 'closed')
     OR (v_inst.expires_at IS NOT NULL AND v_now >= v_inst.expires_at) THEN
    IF v_inst.status NOT IN ('expired', 'closed') THEN
      UPDATE public.dungeon_instances
         SET status           = 'expired',
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = v_now
       WHERE id = v_inst.id;
    END IF;
    RETURN jsonb_build_object(
      'ok', false,
      'expired', true,
      'force_exit', true,
      'reason', 'DUNGEON_TIMEOUT',
      'code', 'DUNGEON_TIMEOUT',
      'error', 'Bí Cảnh đã hết thời gian!',
      'remaining_sec', 0,
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_cur_floor := GREATEST(1, COALESCE(v_inst.current_floor, 1));

  -- Hard Floor-1 Exit Block: target < 1 is ALWAYS rejected!
  IF v_target < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'EXIT_PORTAL_DISABLED_ON_FLOOR_1',
      'error', 'Tầng 1 không có cửa thoát ra ngoài Đại Lục!',
      'prevPortalEnabled', false,
      'exitPortalEnabled', false
    );
  END IF;

  IF v_target > v_inst.max_floors THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FLOOR_OUT_OF_RANGE', 'error', 'Tầng đích vượt quá số tầng của Bí Cảnh.');
  END IF;

  IF v_target = v_cur_floor THEN
    v_direction := 'same';
  ELSIF v_target = v_cur_floor + 1 THEN
    v_direction := 'next';
    SELECT EXISTS (
      SELECT 1 FROM public.dungeon_entities
       WHERE instance_id = v_inst.id
         AND floor       = v_cur_floor
         AND entity_kind = 'boss'
         AND status      = 'alive'
    ) INTO v_cur_boss_up;

    IF v_cur_boss_up AND v_target > GREATEST(1, COALESCE(v_inst.unlocked_max_floor, 1)) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'FLOOR_LOCKED_BOSS_ALIVE',
        'error', format('Cần hạ Boss Tầng %s để mở Cửa Xuống Tầng %s!', v_cur_floor, v_target)
      );
    END IF;
  ELSIF v_target = v_cur_floor - 1 THEN
    v_direction := 'prev';
  ELSE
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NON_ADJACENT_FLOOR',
      'error', 'Chỉ có thể di chuyển sang tầng liền kề qua Cửa Truyền Tống.'
    );
  END IF;

  v_eff_cfg := CASE
    WHEN p_floor_config IS NOT NULL AND p_floor_config <> '{}'::jsonb THEN p_floor_config
    ELSE COALESCE(v_inst.floor_config, '{}'::jsonb)
  END;

  -- Spawn target floor entities & chests ONLY ONCE (reuses exact alive/dead mobs & active/claimed chests on revisit!)
  PERFORM app_private.spawn_dungeon_floor_entities(
    v_inst.id, v_inst.dungeon_id, v_inst.tier, v_target, v_inst.max_floors, v_eff_cfg
  );
  PERFORM app_private.ensure_floor_chests(
    v_inst.id, v_inst.tier, v_target, v_eff_cfg
  );

  SELECT count(*) FILTER (WHERE entity_kind <> 'boss' AND status = 'alive'),
         COALESCE(bool_or(entity_kind = 'boss' AND status = 'alive'), false)
    INTO v_mobs_alive, v_boss_alive
    FROM public.dungeon_entities
   WHERE instance_id = v_inst.id
     AND floor       = v_target;

  -- Recompute safe destination coordinates (avoid standing directly on Next-Floor Gate when returning `N -> N-1`!)
  v_br := CASE WHEN jsonb_typeof(v_eff_cfg->'bossRoom') = 'object' THEN v_eff_cfg->'bossRoom' ELSE '{}'::jsonb END;
  IF v_direction = 'prev' THEN
    v_dest_x := COALESCE(NULLIF(v_br->>'cx', '')::numeric, 2980);
    v_dest_y := COALESCE(NULLIF(v_br->>'cy', '')::numeric, 900);
  ELSE
    v_dest_x := COALESCE(NULLIF((v_eff_cfg->'entry'->>'x')::numeric, 0), v_inst.spawn_x, 260);
    v_dest_y := COALESCE(NULLIF((v_eff_cfg->'entry'->>'y')::numeric, 0), v_inst.spawn_y, 900);
  END IF;

  UPDATE public.dungeon_instances
     SET current_floor      = v_target,
         unlocked_max_floor = GREATEST(unlocked_max_floor, v_target),
         floor_config       = v_eff_cfg,
         obstacles_json     = CASE WHEN jsonb_typeof(v_eff_cfg->'obstacles') = 'array' AND jsonb_array_length(v_eff_cfg->'obstacles') > 0 THEN v_eff_cfg->'obstacles' ELSE obstacles_json END,
         map_w              = GREATEST(1200, COALESCE(NULLIF(v_eff_cfg->>'mapW', '')::numeric, map_w)),
         map_h              = GREATEST(900, COALESCE(NULLIF(v_eff_cfg->>'mapH', '')::numeric, map_h)),
         spawn_x            = COALESCE(NULLIF((v_eff_cfg->'entry'->>'x')::numeric, 0), spawn_x),
         spawn_y            = COALESCE(NULLIF((v_eff_cfg->'entry'->>'y')::numeric, 0), spawn_y),
         mobs_alive         = v_mobs_alive,
         boss_alive         = v_boss_alive,
         state_seq          = state_seq + 1,
         instance_version   = state_seq + 1,
         updated_at         = v_now
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  UPDATE public.dungeon_player_states
     SET current_floor = v_target,
         x             = v_dest_x,
         y             = v_dest_y,
         pos_seq       = pos_seq + 1,
         last_seen_at  = v_now
   WHERE instance_id = v_inst.id
     AND user_id     = v_uid;

  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC), '[]'::jsonb)
    INTO v_entities
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_target AND e.status = 'alive';

  SELECT COALESCE(jsonb_agg(e.id), '[]'::jsonb)
    INTO v_dead_ids
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_target AND e.status = 'dead';

  SELECT COALESCE(jsonb_agg(app_private.serialize_chest_row(ch) ORDER BY ch.created_at ASC), '[]'::jsonb)
    INTO v_active_chests
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_target AND ch.status = 'active';

  SELECT COALESCE(jsonb_agg(ch.id), '[]'::jsonb)
    INTO v_claimed_cids
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_target AND ch.status = 'claimed';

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
    INTO v_contribs
    FROM public.dungeon_contributions c
   WHERE c.instance_id = v_inst.id;

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'user_id', ps.user_id,
               'character_name', ps.character_name,
               'x', ps.x,
               'y', ps.y,
               'hp', ps.hp,
               'max_hp', ps.max_hp,
               'is_alive', ps.is_alive,
               'is_spectator', ps.is_spectator,
               'revives_left', ps.revives_left,
               'pos_seq', ps.pos_seq,
               'current_floor', ps.current_floor,
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_player_states
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (v_now - interval '30 seconds');

  v_next_unlocked := (v_target < v_inst.max_floors)
                     AND (NOT v_boss_alive OR v_inst.unlocked_max_floor > v_target);
  v_final_exit    := (v_target >= v_inst.max_floors)
                     AND (NOT v_boss_alive OR v_inst.status = 'cleared');
  v_rem_sec       := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

  RETURN jsonb_build_object(
    'ok', true,
    'floor', v_target,
    'currentFloor', v_target,
    'maxFloors', v_inst.max_floors,
    'direction', v_direction,
    'unlockedMaxFloor', GREATEST(1, v_inst.unlocked_max_floor),
    'clearedFloors', COALESCE(v_inst.cleared_floors, '[]'::jsonb),
    'nextPortalUnlocked', v_next_unlocked,
    'prevPortalEnabled', (v_target >= 2),
    'exitPortalEnabled', false,
    'finalExitUnlocked', v_final_exit,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'mobsAlive', v_mobs_alive,
    'bossAlive', v_boss_alive,
    'destX', v_dest_x,
    'destY', v_dest_y,
    'spawnX', v_inst.spawn_x,
    'spawnY', v_inst.spawn_y,
    'safeSpawnRadius', v_inst.safe_spawn_radius,
    'instance', to_jsonb(v_inst),
    'entities', v_entities,
    'deadEntityIds', v_dead_ids,
    'activeChests', v_active_chests,
    'claimedChestIds', v_claimed_cids,
    'contributions', v_contribs,
    'playerStates', v_player_states,
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', v_now,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 4. Upgrade `public.rpc_dungeon_room_snapshot` (expose manual portal flags)
CREATE OR REPLACE FUNCTION public.rpc_dungeon_room_snapshot(
  p_instance_id uuid,
  p_since_seq   bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_inst          public.dungeon_instances%ROWTYPE;
  v_now           timestamptz := now();
  v_now_ms        bigint;
  v_expires_ms    bigint;
  v_rem_sec       integer;
  v_alive_ents    jsonb := '[]'::jsonb;
  v_dead_ids      jsonb := '[]'::jsonb;
  v_active_chests jsonb := '[]'::jsonb;
  v_claimed_cids  jsonb := '[]'::jsonb;
  v_top_contribs  jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_recent_atks   jsonb := '[]'::jsonb;
  v_next_unlocked boolean := false;
  v_final_exit    boolean := false;
BEGIN
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  END IF;

  SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = p_instance_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND');
  END IF;

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;

  IF v_inst.status IN ('expired', 'closed')
     OR (v_inst.expires_at IS NOT NULL AND v_now >= v_inst.expires_at) THEN
    IF v_inst.status NOT IN ('expired', 'closed') THEN
      UPDATE public.dungeon_instances
         SET status           = 'expired',
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = v_now
       WHERE id = v_inst.id;
    END IF;
    RETURN jsonb_build_object(
      'ok', false,
      'expired', true,
      'force_exit', true,
      'reason', 'DUNGEON_TIMEOUT',
      'code', 'DUNGEON_TIMEOUT',
      'remaining_sec', 0,
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_rem_sec       := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);
  v_next_unlocked := (v_inst.current_floor < v_inst.max_floors)
                     AND (NOT COALESCE(v_inst.boss_alive, true) OR v_inst.unlocked_max_floor > v_inst.current_floor);
  v_final_exit    := (v_inst.current_floor >= v_inst.max_floors)
                     AND (NOT COALESCE(v_inst.boss_alive, true) OR v_inst.status = 'cleared');

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'user_id', ps.user_id,
               'character_name', ps.character_name,
               'x', ps.x,
               'y', ps.y,
               'hp', ps.hp,
               'max_hp', ps.max_hp,
               'is_alive', ps.is_alive,
               'is_spectator', ps.is_spectator,
               'revives_left', ps.revives_left,
               'pos_seq', ps.pos_seq,
               'current_floor', ps.current_floor,
               'invulnerable_until_ms', CASE WHEN ps.invulnerable_until IS NOT NULL
                                             THEN floor(extract(epoch FROM ps.invulnerable_until) * 1000)::bigint
                                             ELSE 0 END,
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_player_states
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (v_now - interval '30 seconds');

  IF COALESCE(p_since_seq, 0) >= v_inst.state_seq THEN
    RETURN jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'instanceId', v_inst.id,
      'stateSeq', v_inst.state_seq,
      'currentFloor', v_inst.current_floor,
      'unlockedMaxFloor', GREATEST(1, v_inst.unlocked_max_floor),
      'nextPortalUnlocked', v_next_unlocked,
      'prevPortalEnabled', (v_inst.current_floor >= 2),
      'exitPortalEnabled', false,
      'finalExitUnlocked', v_final_exit,
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'remaining_sec', v_rem_sec,
      'playerStates', v_player_states,
      'players', v_player_states,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'id', e.id,
               'entity_kind', e.entity_kind,
               'template_id', e.template_id,
               'name', e.name,
               'level', e.level,
               'x', e.x,
               'y', e.y,
               'vx', e.vx,
               'vy', e.vy,
               'entity_seq', e.entity_seq,
               'entitySeq', e.entity_seq,
               'home_x', e.home_x,
               'home_y', e.home_y,
               'hp', e.hp,
               'max_hp', e.max_hp,
               'physical_def', e.physical_def,
               'magic_def', e.magic_def,
               'ai_state', e.ai_state,
               'facing_dir', e.facing_dir,
               'aggro_user_id', e.aggro_user_id,
               'move_speed', e.move_speed,
               'attack_seq', e.attack_seq,
               'attack_range', e.attack_range,
               'aggro_radius', e.aggro_radius,
               'state_version', e.state_version,
               'status', e.status,
               'meta', e.meta
             )
             ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC
           ),
           '[]'::jsonb
         )
    INTO v_alive_ents
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor AND e.status = 'alive';

  SELECT COALESCE(jsonb_agg(e.id), '[]'::jsonb)
    INTO v_dead_ids
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id AND e.floor = v_inst.current_floor AND e.status = 'dead';

  SELECT COALESCE(jsonb_agg(app_private.serialize_chest_row(ch) ORDER BY ch.created_at ASC), '[]'::jsonb)
    INTO v_active_chests
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_inst.current_floor AND ch.status = 'active';

  SELECT COALESCE(jsonb_agg(ch.id), '[]'::jsonb)
    INTO v_claimed_cids
    FROM public.dungeon_chests ch
   WHERE ch.instance_id = v_inst.id AND ch.floor = v_inst.current_floor AND ch.status = 'claimed';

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

  SELECT COALESCE(jsonb_agg(a), '[]'::jsonb)
    INTO v_recent_atks
    FROM jsonb_array_elements(COALESCE(v_inst.recent_attacks_json, '[]'::jsonb)) AS a
   WHERE COALESCE((a->>'tsMs')::bigint, 0) >= (v_now_ms - 3500);

  RETURN jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'instanceId', v_inst.id,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'currentFloor', v_inst.current_floor,
    'maxFloors', v_inst.max_floors,
    'unlockedMaxFloor', GREATEST(1, v_inst.unlocked_max_floor),
    'clearedFloors', COALESCE(v_inst.cleared_floors, '[]'::jsonb),
    'nextPortalUnlocked', v_next_unlocked,
    'prevPortalEnabled', (v_inst.current_floor >= 2),
    'exitPortalEnabled', false,
    'finalExitUnlocked', v_final_exit,
    'status', v_inst.status,
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'spawnX', v_inst.spawn_x,
    'spawnY', v_inst.spawn_y,
    'safeSpawnRadius', v_inst.safe_spawn_radius,
    'instance', to_jsonb(v_inst),
    'topContributions', v_top_contribs,
    'aliveEntities', v_alive_ents,
    'deadEntityIds', v_dead_ids,
    'activeChests', v_active_chests,
    'claimedChestIds', v_claimed_cids,
    'playerStates', v_player_states,
    'players', v_player_states,
    'mobAttacks', v_recent_atks,
    'server_now', v_now,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_change_floor(uuid, integer, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_change_floor(uuid, integer, jsonb, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) TO anon, authenticated;
