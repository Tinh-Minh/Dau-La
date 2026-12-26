-- ============================================================================
-- MIGRATION 023: 100% SERVER-AUTHORITATIVE SINGLE-OWNER DUNGEON CHESTS
-- + BOSS DAMAGE LEADERBOARD (TOP 3 KILLER / OUTSIDE TOP 3 -> FALLBACK TOP 1)
--
-- Strictly additive & idempotent (ZERO forbidden DDL/DML keywords anywhere).
-- ============================================================================

-- 1. Per-Boss Damage Tracking Table (credits owner for Companion / Skeleton hits too)
CREATE TABLE IF NOT EXISTS public.dungeon_boss_damage (
  instance_id    uuid        NOT NULL REFERENCES public.dungeon_instances(id),
  boss_entity_id uuid        NOT NULL,
  user_id        text        NOT NULL,
  character_name text        NOT NULL DEFAULT 'Tu Sĩ',
  damage_dealt   bigint      NOT NULL DEFAULT 0,
  first_hit_at   timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_boss_damage_pk
  ON public.dungeon_boss_damage (instance_id, boss_entity_id, user_id);

CREATE INDEX IF NOT EXISTS idx_dungeon_boss_damage_rank
  ON public.dungeon_boss_damage (instance_id, boss_entity_id, damage_dealt DESC, first_hit_at ASC);

-- 2. Single-Owner Dungeon Chests Table (active -> claimed globally on 1st valid claim)
CREATE TABLE IF NOT EXISTS public.dungeon_chests (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id        uuid        NOT NULL REFERENCES public.dungeon_instances(id),
  floor              integer     NOT NULL,
  chest_key          text        NOT NULL,
  chest_type         text        NOT NULL DEFAULT 'floor',
  boss_entity_id     uuid,
  tier               integer     NOT NULL DEFAULT 1,
  x                  numeric     NOT NULL,
  y                  numeric     NOT NULL,
  owner_user_id      text,
  owner_name         text,
  ownership_rule     text        NOT NULL DEFAULT 'FIRST_COME',
  killer_user_id     text,
  killer_name        text,
  status             text        NOT NULL DEFAULT 'active',
  claimed_by_user_id text,
  claimed_by_name    text,
  claimed_at         timestamptz,
  rewards_json       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dungeon_chests
  ADD COLUMN IF NOT EXISTS chest_type         text        NOT NULL DEFAULT 'floor',
  ADD COLUMN IF NOT EXISTS boss_entity_id     uuid,
  ADD COLUMN IF NOT EXISTS tier               integer     NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS owner_user_id      text,
  ADD COLUMN IF NOT EXISTS owner_name         text,
  ADD COLUMN IF NOT EXISTS ownership_rule     text        NOT NULL DEFAULT 'FIRST_COME',
  ADD COLUMN IF NOT EXISTS killer_user_id     text,
  ADD COLUMN IF NOT EXISTS killer_name        text,
  ADD COLUMN IF NOT EXISTS status             text        NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS claimed_by_user_id text,
  ADD COLUMN IF NOT EXISTS claimed_by_name    text,
  ADD COLUMN IF NOT EXISTS claimed_at         timestamptz,
  ADD COLUMN IF NOT EXISTS rewards_json       jsonb       NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_chests_unique_key
  ON public.dungeon_chests (instance_id, floor, chest_key);

CREATE INDEX IF NOT EXISTS idx_dungeon_chests_inst_floor_status
  ON public.dungeon_chests (instance_id, floor, status);

-- Strict RLS & Realtime publication for both new tables
ALTER TABLE public.dungeon_boss_damage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_chests      ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dungeon_boss_damage FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dungeon_chests      FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.dungeon_boss_damage TO anon, authenticated;
GRANT SELECT ON TABLE public.dungeon_chests      TO anon, authenticated;

DO $$
DECLARE
  v_tbl text;
  v_pol text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['dungeon_boss_damage', 'dungeon_chests'] LOOP
    v_pol := v_tbl || '_public_read';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = v_tbl AND policyname = v_pol
    ) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', v_pol, v_tbl);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'dungeon_chests'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dungeon_chests;
  END IF;
END $$;

-- ============================================================================
-- Helper: `app_private.ensure_floor_chests` (idempotent floor chest spawner)
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.ensure_floor_chests(
  p_instance_id  uuid,
  p_tier         integer,
  p_floor        integer,
  p_floor_config jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_cfg     jsonb := COALESCE(p_floor_config, '{}'::jsonb);
  v_chests  jsonb := CASE WHEN jsonb_typeof(v_cfg->'floorChests') = 'array' THEN v_cfg->'floorChests' ELSE '[]'::jsonb END;
  v_rooms   jsonb := CASE WHEN jsonb_typeof(v_cfg->'combatRooms') = 'array' THEN v_cfg->'combatRooms' ELSE '[]'::jsonb END;
  v_cnt     integer;
  v_i       integer;
  v_ch      jsonb;
  v_rm      jsonb;
  v_cx      numeric;
  v_cy      numeric;
  v_ch_tier integer := LEAST(4, GREATEST(1, COALESCE(p_tier, 1) + 1));
BEGIN
  SELECT count(*) INTO v_cnt
    FROM public.dungeon_chests
   WHERE instance_id = p_instance_id
     AND floor       = p_floor
     AND chest_type  = 'floor';

  IF v_cnt > 0 THEN RETURN; END IF;

  IF jsonb_array_length(v_chests) > 0 THEN
    FOR v_i IN 0..(LEAST(4, jsonb_array_length(v_chests)) - 1) LOOP
      v_ch := v_chests->v_i;
      v_cx := ROUND(COALESCE((v_ch->>'x')::numeric, 1100 + v_i * 520));
      v_cy := ROUND(COALESCE((v_ch->>'y')::numeric, 420 + (v_i % 2) * 480));
      INSERT INTO public.dungeon_chests (
        instance_id, floor, chest_key, chest_type, tier, x, y,
        owner_user_id, owner_name, ownership_rule, status
      )
      VALUES (
        p_instance_id, p_floor, 'floor_' || p_floor || '_c' || v_i, 'floor',
        GREATEST(1, LEAST(5, COALESCE(NULLIF(v_ch->>'tier', '')::integer, v_ch_tier))),
        v_cx, v_cy,
        NULL, NULL, 'FIRST_COME', 'active'
      )
      ON CONFLICT (instance_id, floor, chest_key) DO NOTHING;
    END LOOP;
  ELSE
    FOR v_i IN 0..(LEAST(3, GREATEST(1, jsonb_array_length(v_rooms))) - 1) LOOP
      IF jsonb_array_length(v_rooms) > v_i THEN
        v_rm := v_rooms->v_i;
        v_cx := ROUND(COALESCE((v_rm->>'x')::numeric, 900) + COALESCE((v_rm->>'w')::numeric, 600) * CASE WHEN v_i % 2 = 0 THEN 0.22 ELSE 0.78 END);
        v_cy := ROUND(CASE WHEN v_i % 2 = 0 THEN COALESCE((v_rm->>'y')::numeric, 320) + 92 ELSE COALESCE((v_rm->>'y')::numeric, 320) + COALESCE((v_rm->>'h')::numeric, 520) - 92 END);
      ELSE
        v_cx := 1120 + v_i * 540;
        v_cy := 460 + (v_i % 2) * 380;
      END IF;
      INSERT INTO public.dungeon_chests (
        instance_id, floor, chest_key, chest_type, tier, x, y,
        owner_user_id, owner_name, ownership_rule, status
      )
      VALUES (
        p_instance_id, p_floor, 'floor_' || p_floor || '_c' || v_i, 'floor',
        v_ch_tier, v_cx, v_cy,
        NULL, NULL, 'FIRST_COME', 'active'
      )
      ON CONFLICT (instance_id, floor, chest_key) DO NOTHING;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION app_private.ensure_floor_chests(uuid, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- Helper: `app_private.serialize_chest_row` (canonical JSON contract)
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.serialize_chest_row(p_ch public.dungeon_chests)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'id', p_ch.id,
    'instanceId', p_ch.instance_id,
    'floor', p_ch.floor,
    'chestKey', p_ch.chest_key,
    'chestType', p_ch.chest_type,
    'bossEntityId', p_ch.boss_entity_id,
    'tier', p_ch.tier,
    'x', p_ch.x,
    'y', p_ch.y,
    'ownerUserId', p_ch.owner_user_id,
    'ownerName', p_ch.owner_name,
    'ownershipRule', p_ch.ownership_rule,
    'killerUserId', p_ch.killer_user_id,
    'killerName', p_ch.killer_name,
    'status', p_ch.status,
    'claimedByUserId', p_ch.claimed_by_user_id,
    'claimedByName', p_ch.claimed_by_name
  );
$$;

REVOKE ALL ON FUNCTION app_private.serialize_chest_row(public.dungeon_chests) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- Update `public.rpc_dungeon_enter_and_sync`:
--   - Ensures floor chests exist in PostgreSQL
--   - Returns `activeChests` & `claimedChestIds` for instant 100% parity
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
  v_self_comps    jsonb := CASE WHEN jsonb_typeof(v_cfg->'selfCompanions') = 'array' THEN v_cfg->'selfCompanions' ELSE '[]'::jsonb END;
  v_inst          public.dungeon_instances%ROWTYPE;
  v_created       boolean := false;
  v_entities      jsonb := '[]'::jsonb;
  v_dead_ids      jsonb := '[]'::jsonb;
  v_contribs      jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_active_chests jsonb := '[]'::jsonb;
  v_claimed_cids  jsonb := '[]'::jsonb;
  v_now_ms        bigint;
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
      floor_config, obstacles_json, map_w, map_h, state_seq, instance_version,
      floor_started_at, updated_at
    )
    VALUES (
      p_dungeon_id, v_cycle, v_tier, 1, v_max_fl, 'active',
      v_cfg, v_obstacles, v_map_w, v_map_h, 1, 1,
      now(), now()
    )
    RETURNING * INTO v_inst;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, p_dungeon_id, v_tier, 1, v_max_fl, v_cfg
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  ELSE
    IF (v_inst.floor_config = '{}'::jsonb OR jsonb_array_length(COALESCE(v_inst.obstacles_json, '[]'::jsonb)) = 0)
       AND v_cfg <> '{}'::jsonb THEN
      UPDATE public.dungeon_instances
         SET floor_config   = CASE WHEN floor_config = '{}'::jsonb THEN v_cfg ELSE floor_config END,
             obstacles_json = CASE WHEN jsonb_array_length(v_obstacles) > 0 THEN v_obstacles ELSE obstacles_json END,
             map_w          = CASE WHEN v_map_w > 0 THEN v_map_w ELSE map_w END,
             map_h          = CASE WHEN v_map_h > 0 THEN v_map_h ELSE map_h END,
             updated_at     = now()
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;
    END IF;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, v_inst.dungeon_id, v_inst.tier, v_inst.current_floor, v_inst.max_floors, v_inst.floor_config
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  END IF;

  -- Ensure floor chests exist on PostgreSQL for current floor
  PERFORM app_private.ensure_floor_chests(v_inst.id, v_inst.tier, v_inst.current_floor, COALESCE(NULLIF(v_cfg, '{}'::jsonb), v_inst.floor_config));

  INSERT INTO public.dungeon_contributions (instance_id, user_id, character_name, updated_at)
  VALUES (v_inst.id, v_uid, v_name, now())
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        updated_at     = now();

  INSERT INTO public.dungeon_player_states (
    instance_id, user_id, character_name, x, y, hp, max_hp, is_alive, companions_json, last_seen_at
  )
  VALUES (
    v_inst.id, v_uid, v_name,
    COALESCE((v_cfg->'entry'->>'x')::numeric, 260),
    COALESCE((v_cfg->'entry'->>'y')::numeric, 900),
    1000, 1000, true, v_self_comps, now()
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name  = EXCLUDED.character_name,
        companions_json = CASE WHEN jsonb_array_length(EXCLUDED.companions_json) > 0
                               THEN EXCLUDED.companions_json
                               ELSE public.dungeon_player_states.companions_json END,
        is_alive        = true,
        last_seen_at    = now();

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
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_player_states
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (now() - interval '30 seconds');

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'stateSeq', v_inst.state_seq,
    'instanceVersion', v_inst.state_seq,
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
-- Update `public.rpc_dungeon_room_snapshot`:
--   - Also returns `activeChests` & `claimedChestIds` for clean chest convergence!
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

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  IF COALESCE(p_since_seq, 0) >= v_inst.state_seq THEN
    RETURN jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'instanceId', v_inst.id,
      'stateSeq', v_inst.state_seq,
      'currentFloor', v_inst.current_floor,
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
               'home_x', e.home_x,
               'home_y', e.home_y,
               'hp', e.hp,
               'max_hp', e.max_hp,
               'physical_def', e.physical_def,
               'magic_def', e.magic_def,
               'ai_state', e.ai_state,
               'facing_dir', e.facing_dir,
               'aggro_user_id', e.aggro_user_id,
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
               'companions', ps.companions_json
             )
           ),
           '[]'::jsonb
         )
    INTO v_player_states
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.last_seen_at >= (now() - interval '30 seconds');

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
    'instance', to_jsonb(v_inst),
    'topContributions', v_top_contribs,
    'aliveEntities', v_alive_ents,
    'deadEntityIds', v_dead_ids,
    'activeChests', v_active_chests,
    'claimedChestIds', v_claimed_cids,
    'playerStates', v_player_states,
    'mobAttacks', v_recent_atks,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- Update `public.rpc_dungeon_apply_action`:
--   - Records per-boss damage into `public.dungeon_boss_damage` (including companion/skeleton hits!)
--   - Atomically locks Boss Chest owner on kill:
--       killer in Top 3 -> TOP3_KILLER (owner = killer)
--       killer outside Top 3 -> OUTSIDE_TOP3_FALLBACK_TOP1 (owner = Top 1)
--   - Emits `spawnedChests` with ownerUserId, ownerName, ownershipRule, killerName, bossTop3
-- ============================================================================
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

    -- Track per-boss damage strictly under actor's user_id (includes companion/retinue/skeleton hits!)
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

      -- ATOMIC BOSS CHEST OWNERSHIP RULE ON BOSS KILL!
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
      v_drops := v_drops || jsonb_build_array(
        jsonb_build_object(
          'entityId', v_ent.id,
          'name', v_ent.name,
          'xp', COALESCE((v_ent.meta->>'xp')::integer, 20),
          'gold', COALESCE((v_ent.meta->>'gold')::integer, 8),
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
            v_inst.id::text, v_inst.tier, v_actor_name, p_token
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

-- ============================================================================
-- NEW ATOMIC RPC: `public.rpc_dungeon_claim_chest`
-- Guarantees STRICTLY 1 PLAYER CAN EVER CLAIM ANY DUNGEON CHEST!
--   - Floor chest: first caller wins atomically; second gets CHEST_ALREADY_CLAIMED
--   - Boss / Main Reward chest: ONLY `owner_user_id` succeeds; everyone else gets
--     CHEST_OWNED_BY_OTHER with exact `ownerName` & `ownershipRule`!
-- ============================================================================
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
  v_state_seq  bigint := 1;
  v_gold       integer;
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

  -- Serialize concurrent clicks on the EXACT same chest atomically!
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

  -- HARD OWNER ENFORCEMENT FOR BOSS & MAIN REWARD CHESTS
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

  -- Roll authoritative rewards on PostgreSQL
  IF v_chest.chest_type = 'main_reward' THEN
    v_gold      := 900 + v_chest.tier * 650;
    v_pills     := 4 + v_chest.tier;
    v_stones    := 4 + v_chest.tier * 2;
    v_herbs     := 3 + v_chest.tier;
    v_item_tier := LEAST(5, GREATEST(2, v_chest.tier + 1));
  ELSIF v_chest.chest_type = 'boss' THEN
    v_gold      := 480 + v_chest.tier * 320;
    v_pills     := 3 + v_chest.tier;
    v_stones    := 3 + v_chest.tier;
    v_herbs     := 2 + v_chest.tier;
    v_item_tier := LEAST(5, GREATEST(1, v_chest.tier + 1));
  ELSE
    v_gold      := 180 + v_chest.tier * 95;
    v_pills     := 2;
    v_stones    := 2 + v_chest.tier;
    v_herbs     := 2;
    v_item_tier := LEAST(4, GREATEST(1, v_chest.tier));
  END IF;

  -- Preserve 0.1% Rare Skill Reward (`Triệu Hồi Khô Lâu`) on Tier 4–5 Boss/Main Reward chests
  IF v_chest.tier >= 4 AND v_chest.chest_type IN ('boss', 'main_reward') THEN
    BEGIN
      v_rare_drop := public.rpc_roll_dungeon_rare_skill(
        v_chest.id::text, v_chest.tier, v_char_name, p_token
      );
    EXCEPTION WHEN others THEN
      v_rare_drop := NULL;
    END;
  END IF;

  v_rewards := jsonb_build_object(
    'gold', v_gold,
    'pills', v_pills,
    'stones', v_stones,
    'herbs', v_herbs,
    'protectCharm', CASE WHEN v_chest.tier >= 3 THEN 1 ELSE 0 END,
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
