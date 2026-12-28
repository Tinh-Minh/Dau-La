-- ============================================================================
-- MIGRATION 031: AUTHORITATIVE DUNGEON TIMEOUT KICK + MICRO-BATCH HIT SUPPORT
--
-- Strictly additive & idempotent (0 destructive DDL/DML statements!).
-- Preserves 100% of migration_026, migration_029, and migration_030:
--   1. Hard Server-Authoritative Dungeon Timeout Enforcement across ALL 5 RPCs:
--      - `public.rpc_dungeon_enter_and_sync`
--      - `public.rpc_dungeon_apply_action`
--      - `public.rpc_dungeon_claim_chest`
--      - `public.rpc_dungeon_room_snapshot`
--      - `public.rpc_dungeon_step_ai`
--      Whenever `v_inst.status IN ('expired', 'closed')` OR
--      `v_inst.expires_at IS NOT NULL AND now() >= v_inst.expires_at`:
--        * Transitions `status = 'expired'` if still active.
--        * Rejects ALL new damage, chest claims, and entries.
--        * Returns `{ ok: false, expired: true, force_exit: true,
--                     reason: 'DUNGEON_TIMEOUT', code: 'DUNGEON_TIMEOUT',
--                     remaining_sec: 0, expires_at, expiresAtMs, server_now, serverNowMs }`.
--      Every active response also emits `expires_at`, `expiresAtMs`,
--      `server_now`, `serverNowMs`, and `remaining_sec`.
--   2. Micro-Batch Hit Support (`hitCount` / `hit_count` in 1..8) inside
--      `public.rpc_dungeon_apply_action` with per-batch anti-hack DPS ceiling
--      while preserving 100% of migration_030 Ha Pham caps, 20% mob item drops,
--      Top-3 Boss Chest ownership, and B4-B5 rare skill rolls!
-- ============================================================================

-- 1. Upgrade `public.rpc_dungeon_enter_and_sync` with Hard Timeout Rejection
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
      dungeon_id, cycle_key, tier, current_floor, max_floors, status,
      floor_config, obstacles_json, map_w, map_h, spawn_x, spawn_y, safe_spawn_radius,
      state_seq, instance_version, floor_started_at, expires_at, updated_at
    )
    VALUES (
      p_dungeon_id, v_cycle, v_tier, 1, v_max_fl, 'active',
      v_cfg, v_obstacles, v_map_w, v_map_h, v_entry_x, v_entry_y, v_safe_rad,
      1, 1, v_now, v_now + interval '45 minutes', v_now
    )
    RETURNING * INTO v_inst;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, p_dungeon_id, v_tier, 1, v_max_fl, v_cfg
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  ELSE
    -- HARD TIMEOUT GUARD: reject re-entry into an expired or closed dungeon instance!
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
    is_alive, revives_left, is_spectator, pos_seq, companions_json, last_seen_at
  )
  VALUES (
    v_inst.id, v_uid, v_name,
    v_inst.spawn_x, v_inst.spawn_y,
    1000, 1000, true, 3, false, 1, v_self_comps, v_now
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name  = EXCLUDED.character_name,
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
     AND ps.last_seen_at >= (v_now - interval '30 seconds');

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;
  v_rem_sec    := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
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

-- 2. Upgrade `public.rpc_dungeon_apply_action` with Hard Timeout Rejection + Micro-Batch `hitCount` Support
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

  -- HARD TIMEOUT GUARD: reject ALL damage immediately after expires_at!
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

  -- Spectator hard lock check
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

    -- Support micro-batched hits (`hitCount` 1..8) while keeping strict anti-hack DPS ceiling per hit!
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

  UPDATE public.dungeon_instances
     SET mobs_alive       = v_mobs_alive,
         boss_alive       = v_boss_alive,
         state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         updated_at       = v_now
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  IF v_mobs_alive = 0 AND NOT v_boss_alive THEN
    IF v_inst.current_floor < v_inst.max_floors THEN
      v_new_floor := v_inst.current_floor + 1;
      UPDATE public.dungeon_instances
         SET current_floor    = v_new_floor,
             state_seq        = state_seq + 1,
             instance_version = state_seq + 1,
             updated_at       = v_now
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
             updated_at       = v_now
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

  v_now_ms     := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, now() + interval '45 minutes')) * 1000)::bigint;
  v_rem_sec    := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, now() + interval '45 minutes') - now())))::integer);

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
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', now(),
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 3. Upgrade `public.rpc_dungeon_claim_chest` with Hard Timeout Rejection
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
  v_inst       public.dungeon_instances%ROWTYPE;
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
  v_now        timestamptz := now();
  v_now_ms     bigint;
  v_expires_ms bigint;
  v_rem_sec    integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED', 'code', 'UNAUTHORIZED');
  END IF;
  IF p_instance_id IS NULL OR p_chest_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_INPUT', 'code', 'INVALID_INPUT');
  END IF;
  IF v_char_name = '' THEN v_char_name := 'Tu Sĩ'; END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INSTANCE_NOT_FOUND', 'code', 'INSTANCE_NOT_FOUND');
  END IF;

  v_now_ms     := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_expires_ms := floor(extract(epoch FROM COALESCE(v_inst.expires_at, v_now + interval '45 minutes')) * 1000)::bigint;

  -- HARD TIMEOUT GUARD: reject ALL chest claims after expires_at!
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

  v_rem_sec := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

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

  v_tier := GREATEST(1, LEAST(5, COALESCE(v_inst.tier, v_chest.tier, 1)));
  v_max_diam := v_tier * 2;

  IF v_chest.chest_type IN ('boss', 'main_reward') THEN
    v_gold := CASE v_tier
      WHEN 1 THEN 15 + floor(random() * 21)::integer
      WHEN 2 THEN 35 + floor(random() * 41)::integer
      WHEN 3 THEN 75 + floor(random() * 76)::integer
      WHEN 4 THEN 150 + floor(random() * 151)::integer
      ELSE        300 + floor(random() * 301)::integer
    END;
    v_pills     := CASE WHEN v_chest.chest_type = 'main_reward' THEN 3 + v_tier ELSE 2 + v_tier END;
    v_stones    := CASE WHEN v_chest.chest_type = 'main_reward' THEN 3 + v_tier * 2 ELSE 2 + v_tier END;
    v_herbs     := 2 + v_tier;
    v_item_tier := LEAST(5, GREATEST(1, v_tier));
    IF random() < 0.20 THEN
      v_diamonds := LEAST(v_max_diam, GREATEST(1, 1 + floor(random() * v_max_diam)::integer));
    END IF;
  ELSE
    v_gold := CASE v_tier
      WHEN 1 THEN 3 + floor(random() * 3)::integer
      WHEN 2 THEN 5 + floor(random() * 4)::integer
      WHEN 3 THEN 7 + floor(random() * 4)::integer
      WHEN 4 THEN 9 + floor(random() * 4)::integer
      ELSE        11 + floor(random() * 5)::integer
    END;
    v_diamonds  := 0;
    v_pills     := 1;
    v_stones    := 1;
    v_herbs     := 1;
    v_item_tier := LEAST(3, GREATEST(0, v_tier - 1));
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
         claimed_at         = v_now,
         rewards_json       = v_rewards
   WHERE id = v_chest.id;

  UPDATE public.dungeon_instances
     SET state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         updated_at       = v_now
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
    'stateSeq', COALESCE(v_state_seq, 1),
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', v_now,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 4. Upgrade `public.rpc_dungeon_room_snapshot` with Hard Timeout Signal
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

  v_rem_sec := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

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
     AND ps.last_seen_at >= (v_now - interval '30 seconds');

  IF COALESCE(p_since_seq, 0) >= v_inst.state_seq THEN
    RETURN jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'instanceId', v_inst.id,
      'stateSeq', v_inst.state_seq,
      'currentFloor', v_inst.current_floor,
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

-- 5. Upgrade `public.rpc_dungeon_step_ai` with Hard Timeout Signal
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
  v_rem_sec       integer;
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

  v_rem_sec := GREATEST(0, floor(extract(epoch FROM (COALESCE(v_inst.expires_at, v_now + interval '45 minutes') - v_now)))::integer);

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
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'remaining_sec', v_rem_sec,
      'spawnX', v_spawn_x,
      'spawnY', v_spawn_y,
      'safeSpawnRadius', v_safe_radius,
      'players', v_players_json,
      'playerStates', v_players_json,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_elapsed_ms := floor(extract(epoch FROM (v_now - v_inst.last_ai_tick_at)) * 1000)::bigint;
  IF v_elapsed_ms < 220 THEN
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
      'expires_at', v_inst.expires_at,
      'expiresAtMs', v_expires_ms,
      'remaining_sec', v_rem_sec,
      'spawnX', v_spawn_x,
      'spawnY', v_spawn_y,
      'safeSpawnRadius', v_safe_radius,
      'players', v_players_json,
      'playerStates', v_players_json,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', v_attacks,
      'server_now', v_now,
      'serverNowMs', v_now_ms
    );
  END IF;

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
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'spawnX', v_spawn_x,
    'spawnY', v_spawn_y,
    'safeSpawnRadius', v_safe_radius,
    'players', v_players_json,
    'playerStates', v_players_json,
    'changedEntities', v_changed,
    'mobAttacks', v_attacks,
    'server_now', v_now,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_claim_chest(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_claim_chest(uuid, uuid, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) TO anon, authenticated;
