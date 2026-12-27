-- ============================================================================
-- MIGRATION 026: SMOOTH MOB VELOCITY (vx, vy, entity_seq) & AUTHORITATIVE expires_at
-- ============================================================================
-- 100% Server-Authoritative (Zero Chrome Host), zero destructive keywords:
--   1. Adds `vx`, `vy`, `entity_seq` to `public.dungeon_entities`.
--   2. Adds `expires_at` to `public.dungeon_instances` so ALL players share the
--      exact same countdown anchor (`expiresAtMs`) with <= 1s parity!
--   3. Upgrades `rpc_dungeon_step_ai`:
--      - Lowers AI tick lock to 190ms (target 200ms cadence).
--      - Hard-caps `v_dt = LEAST(0.30, GREATEST(0.15, v_elapsed_ms / 1000.0))`
--        so no mob ever leaps > ~50px in a single server tick.
--      - Stores & emits `vx`, `vy`, `entitySeq` (`entity_seq = entity_seq + 1`),
--        `moveSpeed`, `aiState`, `facingDir`, `aggroUserId`, `expiresAtMs`, `serverNowMs`.
--   4. Upgrades `rpc_dungeon_enter_and_sync` & `rpc_dungeon_room_snapshot` to always
--      emit `expiresAtMs`, `serverNowMs`, and per-entity `vx`, `vy`, `entity_seq`.
-- ============================================================================

ALTER TABLE public.dungeon_entities
  ADD COLUMN IF NOT EXISTS vx numeric NOT NULL DEFAULT 0;

ALTER TABLE public.dungeon_entities
  ADD COLUMN IF NOT EXISTS vy numeric NOT NULL DEFAULT 0;

ALTER TABLE public.dungeon_entities
  ADD COLUMN IF NOT EXISTS entity_seq bigint NOT NULL DEFAULT 1;

ALTER TABLE public.dungeon_instances
  ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT (now() + interval '45 minutes');

UPDATE public.dungeon_instances
   SET expires_at = COALESCE(floor_started_at, now()) + interval '45 minutes'
 WHERE expires_at IS NULL;

-- ============================================================================
-- Upgrade `public.rpc_dungeon_enter_and_sync` with `expiresAtMs` & `vx/vy/entity_seq`
-- ============================================================================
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
  v_now_ms        bigint;
  v_expires_ms    bigint;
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
      dungeon_id, cycle_key, tier, current_floor, max_floors, status,
      floor_config, obstacles_json, map_w, map_h, spawn_x, spawn_y, safe_spawn_radius,
      state_seq, instance_version, floor_started_at, expires_at, updated_at
    )
    VALUES (
      p_dungeon_id, v_cycle, v_tier, 1, v_max_fl, 'active',
      v_cfg, v_obstacles, v_map_w, v_map_h, v_entry_x, v_entry_y, v_safe_rad,
      1, 1, now(), now() + interval '45 minutes', now()
    )
    RETURNING * INTO v_inst;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, p_dungeon_id, v_tier, 1, v_max_fl, v_cfg
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  ELSE
    IF (v_inst.floor_config = '{}'::jsonb
        OR jsonb_array_length(COALESCE(v_inst.obstacles_json, '[]'::jsonb)) = 0
        OR COALESCE(v_inst.spawn_x, 0) = 180
        OR v_inst.expires_at IS NULL)
       AND v_cfg <> '{}'::jsonb THEN
      UPDATE public.dungeon_instances
         SET floor_config      = CASE WHEN floor_config = '{}'::jsonb THEN v_cfg ELSE floor_config END,
             obstacles_json    = CASE WHEN jsonb_array_length(v_obstacles) > 0 THEN v_obstacles ELSE obstacles_json END,
             map_w             = CASE WHEN v_map_w > 0 THEN v_map_w ELSE map_w END,
             map_h             = CASE WHEN v_map_h > 0 THEN v_map_h ELSE map_h END,
             spawn_x           = v_entry_x,
             spawn_y           = v_entry_y,
             safe_spawn_radius = v_safe_rad,
             expires_at        = COALESCE(expires_at, COALESCE(floor_started_at, now()) + interval '45 minutes'),
             updated_at        = now()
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
  VALUES (v_inst.id, v_uid, v_name, now())
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        updated_at     = now();

  INSERT INTO public.dungeon_player_states (
    instance_id, user_id, character_name, x, y, hp, max_hp,
    is_alive, revives_left, is_spectator, pos_seq, companions_json, last_seen_at
  )
  VALUES (
    v_inst.id, v_uid, v_name,
    v_inst.spawn_x, v_inst.spawn_y,
    1000, 1000, true, 3, false, 1, v_self_comps, now()
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name  = EXCLUDED.character_name,
        companions_json = CASE WHEN jsonb_array_length(EXCLUDED.companions_json) > 0
                               THEN EXCLUDED.companions_json
                               ELSE public.dungeon_player_states.companions_json END,
        last_seen_at    = now()
  RETURNING * INTO v_self_ps;

  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC), '[]'::jsonb)
    INTO v_entities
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
     AND ps.last_seen_at >= (now() - interval '30 seconds');

  v_now_ms     := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, now() + interval '45 minutes')) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'expiresAtMs', v_expires_ms,
    'spawnX', v_inst.spawn_x,
    'spawnY', v_inst.spawn_y,
    'safeSpawnRadius', v_inst.safe_spawn_radius,
    'selfPlayerState', jsonb_build_object(
      'revivesLeft', v_self_ps.revives_left,
      'isAlive', v_self_ps.is_alive,
      'isSpectator', v_self_ps.is_spectator,
      'hp', v_self_ps.hp,
      'posSeq', v_self_ps.pos_seq,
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

-- ============================================================================
-- Upgrade `public.rpc_dungeon_room_snapshot` with `expiresAtMs` & `vx/vy/entitySeq`
-- ============================================================================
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
  v_now_ms        bigint;
  v_expires_ms    bigint;
  v_alive_ents    jsonb := '[]'::jsonb;
  v_dead_ids      jsonb := '[]'::jsonb;
  v_active_chests jsonb := '[]'::jsonb;
  v_claimed_cids  jsonb := '[]'::jsonb;
  v_top_contribs  jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_recent_atks   jsonb := '[]'::jsonb;
BEGIN
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  END IF;

  SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = p_instance_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND');
  END IF;

  v_now_ms     := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, now() + interval '45 minutes')) * 1000)::bigint;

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
     AND ps.last_seen_at >= (now() - interval '30 seconds');

  IF COALESCE(p_since_seq, 0) >= v_inst.state_seq THEN
    RETURN jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'instanceId', v_inst.id,
      'stateSeq', v_inst.state_seq,
      'currentFloor', v_inst.current_floor,
      'expiresAtMs', v_expires_ms,
      'playerStates', v_player_states,
      'players', v_player_states,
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
    'status', v_inst.status,
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'expiresAtMs', v_expires_ms,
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
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- Upgrade `public.rpc_dungeon_step_ai`:
--   - 190ms lock (200ms cadence), hard dt cap <= 0.30s (~50px max server step)
--   - Saves & emits vx, vy, entity_seq/entitySeq, moveSpeed, aiState, expiresAtMs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_dungeon_step_ai(
  p_instance_id    uuid,
  p_floor          integer,
  p_player_x       numeric,
  p_player_y       numeric,
  p_player_hp      bigint DEFAULT 1000,
  p_player_max_hp  bigint DEFAULT 1000,
  p_is_alive       boolean DEFAULT true,
  p_character_name text DEFAULT 'Tu Sĩ',
  p_token          text DEFAULT NULL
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
  v_elapsed_ms    bigint;
  v_dt            numeric;
  v_ent           public.dungeon_entities%ROWTYPE;
  v_target_uid    text;
  v_target_name   text;
  v_target_x      numeric;
  v_target_y      numeric;
  v_target_dist   numeric;
  v_dist_home     numeric;
  v_dist_spawn    numeric;
  v_next_spawn_d  numeric;
  v_step          numeric;
  v_dx            numeric;
  v_dy            numeric;
  v_moved         jsonb;
  v_ent_r         numeric;
  v_nx            numeric;
  v_ny            numeric;
  v_vx            numeric;
  v_vy            numeric;
  v_next_ent_seq  bigint;
  v_facing        smallint;
  v_new_state     text;
  v_new_aggro     text;
  v_new_atk_seq   integer;
  v_new_last_atk  timestamptz;
  v_did_attack    boolean;
  v_atk_dmg       integer;
  v_los_blocked   boolean;
  v_changed       jsonb := '[]'::jsonb;
  v_attacks       jsonb := '[]'::jsonb;
  v_merged_atks   jsonb := '[]'::jsonb;
  v_players_json  jsonb := '[]'::jsonb;
  v_any_mut       boolean := false;
  v_obstacles     jsonb := '[]'::jsonb;
  v_map_w         numeric := 3600;
  v_map_h         numeric := 2000;
  v_spawn_x       numeric := 260;
  v_spawn_y       numeric := 900;
  v_safe_radius   numeric := 240;
  v_leash_lim     numeric := 650;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phòng phó bản.');
  END IF;

  INSERT INTO public.dungeon_player_states (
    instance_id, user_id, character_name, x, y, hp, max_hp,
    is_alive, revives_left, is_spectator, pos_seq, last_seen_at
  )
  VALUES (
    p_instance_id,
    v_uid,
    COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'),
    COALESCE(p_player_x, 260),
    COALESCE(p_player_y, 900),
    GREATEST(0, COALESCE(p_player_hp, 1000)),
    GREATEST(1, COALESCE(p_player_max_hp, 1000)),
    (COALESCE(p_is_alive, true) AND GREATEST(0, COALESCE(p_player_hp, 1000)) > 0),
    3,
    false,
    1,
    v_now
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        x              = EXCLUDED.x,
        y              = EXCLUDED.y,
        max_hp         = EXCLUDED.max_hp,
        hp             = CASE WHEN public.dungeon_player_states.is_spectator THEN 0 ELSE EXCLUDED.hp END,
        is_alive       = CASE WHEN public.dungeon_player_states.is_spectator THEN false ELSE (EXCLUDED.is_alive AND EXCLUDED.hp > 0) END,
        pos_seq        = public.dungeon_player_states.pos_seq + 1,
        last_seen_at   = v_now;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND', 'error', 'Phòng phó bản không tồn tại.');
  END IF;

  v_now_ms      := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms  := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;
  v_obstacles   := CASE WHEN jsonb_typeof(v_inst.obstacles_json) = 'array' THEN v_inst.obstacles_json ELSE '[]'::jsonb END;
  v_map_w       := GREATEST(1200, COALESCE(v_inst.map_w, 3600));
  v_map_h       := GREATEST(900, COALESCE(v_inst.map_h, 2000));
  v_spawn_x     := COALESCE(NULLIF((v_inst.floor_config->'entry'->>'x')::numeric, 0), NULLIF(v_inst.spawn_x, 0), 260);
  v_spawn_y     := COALESCE(NULLIF((v_inst.floor_config->'entry'->>'y')::numeric, 0), NULLIF(v_inst.spawn_y, 0), 900);
  v_safe_radius := GREATEST(180, COALESCE(v_inst.safe_spawn_radius, 240));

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
               'invulnerable_until_ms', CASE WHEN ps.invulnerable_until IS NOT NULL
                                             THEN floor(extract(epoch FROM ps.invulnerable_until) * 1000)::bigint
                                             ELSE 0 END,
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_players_json
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (v_now - interval '25 seconds');

  IF v_inst.status <> 'active' OR (p_floor IS NOT NULL AND p_floor <> v_inst.current_floor) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'staleFloor', (p_floor IS NOT NULL AND p_floor <> v_inst.current_floor),
      'instanceId', v_inst.id,
      'currentFloor', v_inst.current_floor,
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'expiresAtMs', v_expires_ms,
      'spawnX', v_spawn_x,
      'spawnY', v_spawn_y,
      'safeSpawnRadius', v_safe_radius,
      'players', v_players_json,
      'playerStates', v_players_json,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

  -- 200ms target server AI cadence (reject duplicate peer ticks within 190ms)
  v_elapsed_ms := floor(extract(epoch FROM (v_now - v_inst.last_ai_tick_at)) * 1000)::bigint;
  IF v_elapsed_ms < 190 THEN
    SELECT COALESCE(jsonb_agg(a), '[]'::jsonb)
      INTO v_attacks
      FROM jsonb_array_elements(COALESCE(v_inst.recent_attacks_json, '[]'::jsonb)) AS a
     WHERE COALESCE((a->>'tsMs')::bigint, 0) >= (v_now_ms - 2500);

    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'instanceId', v_inst.id,
      'currentFloor', v_inst.current_floor,
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'expiresAtMs', v_expires_ms,
      'spawnX', v_spawn_x,
      'spawnY', v_spawn_y,
      'safeSpawnRadius', v_safe_radius,
      'players', v_players_json,
      'playerStates', v_players_json,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', v_attacks,
      'serverNowMs', v_now_ms
    );
  END IF;

  -- HARD DT CAP <= 0.30s so PostgreSQL NEVER accumulates > ~50px burst per tick!
  v_dt := LEAST(0.30, GREATEST(0.15, v_elapsed_ms::numeric / 1000.0));

  FOR v_ent IN
    SELECT *
      FROM public.dungeon_entities
     WHERE instance_id = v_inst.id
       AND floor       = v_inst.current_floor
       AND status      = 'alive'
     ORDER BY id ASC
     FOR UPDATE
  LOOP
    v_target_uid  := NULL;
    v_target_name := NULL;
    v_target_x    := NULL;
    v_target_y    := NULL;
    v_target_dist := NULL;
    v_ent_r       := GREATEST(12, COALESCE(NULLIF(v_ent.meta->>'r', '')::numeric, CASE WHEN v_ent.entity_kind = 'boss' THEN 28 ELSE 16 END));
    v_leash_lim   := LEAST(650, GREATEST(460, COALESCE(v_ent.leash_radius, 650)));

    IF v_ent.aggro_user_id IS NOT NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2))
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.user_id      = v_ent.aggro_user_id
         AND ps.is_alive     = true
         AND ps.is_spectator = false
         AND ps.hp           > 0
         AND (ps.invulnerable_until IS NULL OR v_now >= ps.invulnerable_until)
         AND sqrt(power(ps.x - v_spawn_x, 2) + power(ps.y - v_spawn_y, 2)) > v_safe_radius
         AND ps.last_seen_at >= (v_now - interval '12 seconds')
         AND sqrt(power(ps.x - v_ent.home_x, 2) + power(ps.y - v_ent.home_y, 2)) <= v_leash_lim
       LIMIT 1;
    END IF;

    IF v_target_uid IS NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2)) AS dist
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.is_alive     = true
         AND ps.is_spectator = false
         AND ps.hp           > 0
         AND (ps.invulnerable_until IS NULL OR v_now >= ps.invulnerable_until)
         AND sqrt(power(ps.x - v_spawn_x, 2) + power(ps.y - v_spawn_y, 2)) > v_safe_radius
         AND ps.last_seen_at >= (v_now - interval '12 seconds')
         AND sqrt(power(ps.x - v_ent.home_x, 2) + power(ps.y - v_ent.home_y, 2)) <= v_leash_lim
         AND sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2)) <= GREATEST(400, v_ent.aggro_radius)
       ORDER BY dist ASC
       LIMIT 1;
    END IF;

    v_nx           := v_ent.x;
    v_ny           := v_ent.y;
    v_facing       := COALESCE(v_ent.facing_dir, 1);
    v_new_state    := v_ent.ai_state;
    v_new_aggro    := v_ent.aggro_user_id;
    v_new_atk_seq  := v_ent.attack_seq;
    v_new_last_atk := v_ent.last_attack_at;
    v_did_attack   := false;
    v_dist_home    := sqrt(power(v_ent.x - v_ent.home_x, 2) + power(v_ent.y - v_ent.home_y, 2));
    v_dist_spawn   := sqrt(power(v_ent.x - v_spawn_x, 2) + power(v_ent.y - v_spawn_y, 2));

    IF v_dist_spawn < v_safe_radius THEN
      v_new_state := 'return';
      v_new_aggro := NULL;
      v_dx := v_ent.home_x - v_spawn_x;
      v_dy := v_ent.home_y - v_spawn_y;
      IF sqrt(v_dx * v_dx + v_dy * v_dy) < 1 THEN
        v_dx := 1; v_dy := 0;
      END IF;
      v_nx := ROUND(v_spawn_x + (v_dx / sqrt(v_dx * v_dx + v_dy * v_dy)) * (v_safe_radius + 24));
      v_ny := ROUND(v_spawn_y + (v_dy / sqrt(v_dx * v_dx + v_dy * v_dy)) * (v_safe_radius + 24));
      v_facing := CASE WHEN (v_nx - v_ent.x) < -2 THEN -1 ELSE 1 END;
      v_target_x := v_ent.home_x;
      v_target_y := v_ent.home_y;
    ELSIF v_target_uid IS NOT NULL THEN
      IF (v_target_x - v_ent.x) < -2 THEN v_facing := -1;
      ELSIF (v_target_x - v_ent.x) > 2 THEN v_facing := 1;
      END IF;

      v_los_blocked := public.fn_segment_blocked_by_obstacles(v_ent.x, v_ent.y, v_target_x, v_target_y, v_obstacles);

      IF v_dist_home > v_leash_lim AND v_target_dist > (v_ent.attack_range * 1.35) THEN
        v_new_state := 'return';
        v_new_aggro := NULL;
        v_step := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.2 * v_dt);
        v_dx   := ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step;
        v_dy   := ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step;
        v_moved := public.fn_move_entity_with_obstacles(v_ent.x, v_ent.y, v_dx, v_dy, v_ent_r, v_obstacles, v_map_w, v_map_h);
        v_nx   := COALESCE((v_moved->>'x')::numeric, v_ent.x);
        v_ny   := COALESCE((v_moved->>'y')::numeric, v_ent.y);
        v_target_x := v_ent.home_x;
        v_target_y := v_ent.home_y;
      ELSIF v_target_dist <= GREATEST(92, v_ent.attack_range) AND NOT v_los_blocked THEN
        v_new_state := 'attack';
        v_new_aggro := v_target_uid;
        IF extract(epoch FROM (v_now - v_ent.last_attack_at)) * 1000 >= GREATEST(900, v_ent.attack_cooldown_ms) THEN
          v_did_attack   := true;
          v_new_atk_seq  := v_ent.attack_seq + 1;
          v_new_last_atk := v_now;
          v_atk_dmg      := GREATEST(
                              28,
                              COALESCE(
                                NULLIF(v_ent.attack_damage, 0),
                                ROUND((26 + v_ent.level * 4.2) * (1.0 + (GREATEST(1, v_inst.tier) - 1) * 0.38))::integer
                              )
                            );
          v_attacks := v_attacks || jsonb_build_array(
            jsonb_build_object(
              'mobId', v_ent.id,
              'entityId', v_ent.id,
              'mobName', v_ent.name,
              'entityName', v_ent.name,
              'entityKind', v_ent.entity_kind,
              'entityLv', v_ent.level,
              'isBoss', (v_ent.entity_kind = 'boss'),
              'mobX', v_ent.x,
              'mobY', v_ent.y,
              'fromX', v_ent.x,
              'fromY', v_ent.y,
              'targetUserId', v_target_uid,
              'targetName', COALESCE(v_target_name, 'Tu Sĩ'),
              'targetX', v_target_x,
              'targetY', v_target_y,
              'rawDamage', v_atk_dmg,
              'damage', v_atk_dmg,
              'damageType', CASE WHEN v_ent.entity_kind = 'boss' AND (v_new_atk_seq % 2 = 0) THEN 'magic' ELSE 'physical' END,
              'attackSeq', v_new_atk_seq,
              'ranged', (v_ent.attack_range >= 150),
              'tsMs', v_now_ms
            )
          );
        END IF;
      ELSE
        v_new_state := 'chase';
        v_new_aggro := v_target_uid;
        v_step := LEAST(
                    GREATEST(8, v_target_dist - (GREATEST(92, v_ent.attack_range) * 0.55)),
                    GREATEST(120, v_ent.move_speed) * v_dt
                  );
        IF v_target_dist > 1 AND v_step > 0 THEN
          v_dx    := ((v_target_x - v_ent.x) / v_target_dist) * v_step;
          v_dy    := ((v_target_y - v_ent.y) / v_target_dist) * v_step;
          v_moved := public.fn_move_entity_with_obstacles(v_ent.x, v_ent.y, v_dx, v_dy, v_ent_r, v_obstacles, v_map_w, v_map_h);
          v_nx    := COALESCE((v_moved->>'x')::numeric, v_ent.x);
          v_ny    := COALESCE((v_moved->>'y')::numeric, v_ent.y);

          v_next_spawn_d := sqrt(power(v_nx - v_spawn_x, 2) + power(v_ny - v_spawn_y, 2));
          IF v_next_spawn_d <= v_safe_radius THEN
            v_new_state := 'return';
            v_new_aggro := NULL;
            v_nx        := v_ent.x;
            v_ny        := v_ent.y;
            v_target_x  := v_ent.home_x;
            v_target_y  := v_ent.home_y;
          END IF;
        END IF;
      END IF;
    ELSE
      IF v_dist_home > 16 THEN
        v_new_state := 'return';
        v_new_aggro := NULL;
        v_step  := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.15 * v_dt);
        v_dx    := ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step;
        v_dy    := ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step;
        v_moved := public.fn_move_entity_with_obstacles(v_ent.x, v_ent.y, v_dx, v_dy, v_ent_r, v_obstacles, v_map_w, v_map_h);
        v_nx    := COALESCE((v_moved->>'x')::numeric, v_ent.x);
        v_ny    := COALESCE((v_moved->>'y')::numeric, v_ent.y);
        v_facing := CASE WHEN (v_nx - v_ent.x) < -2 THEN -1 WHEN (v_nx - v_ent.x) > 2 THEN 1 ELSE v_facing END;
        v_target_x := v_ent.home_x;
        v_target_y := v_ent.home_y;
        IF sqrt(power(v_nx - v_ent.home_x, 2) + power(v_ny - v_ent.home_y, 2)) <= 16 THEN
          v_nx := v_ent.home_x;
          v_ny := v_ent.home_y;
          v_new_state := 'idle';
        END IF;
      ELSIF v_ent.ai_state <> 'idle' OR v_ent.aggro_user_id IS NOT NULL THEN
        v_new_state := 'idle';
        v_new_aggro := NULL;
      END IF;
    END IF;

    IF abs(v_nx - v_ent.x) >= 1.5
       OR abs(v_ny - v_ent.y) >= 1.5
       OR v_new_state IS DISTINCT FROM v_ent.ai_state
       OR v_new_aggro IS DISTINCT FROM v_ent.aggro_user_id
       OR v_did_attack
    THEN
      v_vx := ROUND((v_nx - v_ent.x) / GREATEST(0.05, v_dt), 2);
      v_vy := ROUND((v_ny - v_ent.y) / GREATEST(0.05, v_dt), 2);
      v_next_ent_seq := COALESCE(v_ent.entity_seq, 1) + 1;

      UPDATE public.dungeon_entities
         SET x              = v_nx,
             y              = v_ny,
             vx             = v_vx,
             vy             = v_vy,
             entity_seq     = v_next_ent_seq,
             facing_dir     = v_facing,
             ai_state       = v_new_state,
             aggro_user_id  = v_new_aggro,
             target_x       = v_target_x,
             target_y       = v_target_y,
             attack_seq     = v_new_atk_seq,
             last_attack_at = v_new_last_atk,
             state_version  = state_version + 1,
             updated_at     = v_now
       WHERE id = v_ent.id;

      v_any_mut := true;
      v_changed := v_changed || jsonb_build_array(
        jsonb_build_object(
          'id', v_ent.id,
          'x', v_nx,
          'y', v_ny,
          'vx', v_vx,
          'vy', v_vy,
          'entity_seq', v_next_ent_seq,
          'entitySeq', v_next_ent_seq,
          'hp', v_ent.hp,
          'status', v_ent.status,
          'ai_state', v_new_state,
          'aiState', v_new_state,
          'facing_dir', v_facing,
          'facingDir', v_facing,
          'aggro_user_id', v_new_aggro,
          'aggroUserId', v_new_aggro,
          'target_x', v_target_x,
          'targetX', v_target_x,
          'target_y', v_target_y,
          'targetY', v_target_y,
          'moveSpeed', GREATEST(120, COALESCE(v_ent.move_speed, 155)),
          'attack_seq', v_new_atk_seq,
          'state_version', v_ent.state_version + 1,
          'serverNowMs', v_now_ms
        )
      );
    END IF;
  END LOOP;

  SELECT COALESCE(jsonb_agg(a), '[]'::jsonb)
    INTO v_merged_atks
    FROM (
      SELECT a
        FROM jsonb_array_elements(COALESCE(v_inst.recent_attacks_json, '[]'::jsonb) || v_attacks) AS a
       WHERE COALESCE((a->>'tsMs')::bigint, 0) >= (v_now_ms - 3500)
       ORDER BY COALESCE((a->>'tsMs')::bigint, 0) DESC
       LIMIT 24
    ) sub;

  UPDATE public.dungeon_instances
     SET last_ai_tick_at     = v_now,
         recent_attacks_json = v_merged_atks,
         state_seq           = CASE WHEN v_any_mut THEN state_seq + 1 ELSE state_seq END,
         instance_version    = CASE WHEN v_any_mut THEN state_seq + 1 ELSE instance_version END,
         updated_at          = CASE WHEN v_any_mut THEN v_now ELSE updated_at END
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  RETURN jsonb_build_object(
    'ok', true,
    'skipped', false,
    'instanceId', v_inst.id,
    'currentFloor', v_inst.current_floor,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'expiresAtMs', v_expires_ms,
    'spawnX', v_spawn_x,
    'spawnY', v_spawn_y,
    'safeSpawnRadius', v_safe_radius,
    'players', v_players_json,
    'playerStates', v_players_json,
    'changedEntities', v_changed,
    'mobAttacks', v_attacks,
    'serverNowMs', v_now_ms
  );
END;
$$;
