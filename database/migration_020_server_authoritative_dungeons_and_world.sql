-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 020: 100% SERVER-AUTHORITATIVE DUNGEONS & WORLD
--
-- Strictly additive & idempotent (ZERO destructive DDL/DML statements).
-- Establishes Supabase PostgreSQL as the SINGLE SOURCE OF TRUTH for:
--   1. `public.dungeon_instances`: canonical dungeon room state per `(dungeon_id, cycle_key)`
--   2. `public.dungeon_entities`: server-spawned mobs & floor/final bosses with atomic HP
--   3. `public.dungeon_contributions`: server-tallied DPS / Tank / Heal / Support leaderboard
--   4. `public.world_shared_entities`: shared overworld World Bosses & zone entities with
--      automatic server-side respawn (`now() >= respawn_at`)
--   5. Authoritative RPCs: `rpc_dungeon_enter_and_sync`, `rpc_dungeon_apply_action`,
--      `rpc_world_sync_zone`, `rpc_world_apply_hit` — ZERO Chrome/client-host dependence!
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dungeon_instances (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dungeon_id       integer NOT NULL,
  cycle_key        text NOT NULL,
  tier             integer NOT NULL DEFAULT 1,
  current_floor    integer NOT NULL DEFAULT 1,
  max_floors       integer NOT NULL DEFAULT 15,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cleared', 'expired')),
  mobs_total       integer NOT NULL DEFAULT 0,
  mobs_alive       integer NOT NULL DEFAULT 0,
  boss_alive       boolean NOT NULL DEFAULT true,
  floor_config     jsonb NOT NULL DEFAULT '{}'::jsonb,
  floor_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_instances_key
  ON public.dungeon_instances (dungeon_id, cycle_key);

CREATE TABLE IF NOT EXISTS public.dungeon_entities (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id   uuid NOT NULL REFERENCES public.dungeon_instances(id),
  floor         integer NOT NULL,
  entity_kind   text NOT NULL CHECK (entity_kind IN ('mob', 'boss')),
  template_id   text NOT NULL,
  name          text NOT NULL,
  level         integer NOT NULL DEFAULT 1,
  x             numeric NOT NULL,
  y             numeric NOT NULL,
  home_x        numeric NOT NULL,
  home_y        numeric NOT NULL,
  hp            bigint NOT NULL,
  max_hp        bigint NOT NULL,
  physical_def  integer NOT NULL DEFAULT 0,
  magic_def     integer NOT NULL DEFAULT 0,
  meta          jsonb NOT NULL DEFAULT '{}'::jsonb,
  aggro_user_id text,
  status        text NOT NULL DEFAULT 'alive' CHECK (status IN ('alive', 'dead')),
  state_version bigint NOT NULL DEFAULT 1,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dungeon_entities_inst_floor
  ON public.dungeon_entities (instance_id, floor, status);

CREATE TABLE IF NOT EXISTS public.dungeon_contributions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id         uuid NOT NULL REFERENCES public.dungeon_instances(id),
  user_id             text NOT NULL,
  character_name      text NOT NULL DEFAULT 'Tu Sĩ',
  damage_dealt        bigint NOT NULL DEFAULT 0,
  damage_taken        bigint NOT NULL DEFAULT 0,
  healing_shield_done bigint NOT NULL DEFAULT 0,
  support_buff_score  bigint NOT NULL DEFAULT 0,
  total_score         bigint NOT NULL DEFAULT 0,
  boss_damage_dealt   bigint NOT NULL DEFAULT 0,
  reward_claimed      boolean NOT NULL DEFAULT false,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_contrib_unique
  ON public.dungeon_contributions (instance_id, user_id);

CREATE TABLE IF NOT EXISTS public.world_shared_entities (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id       text NOT NULL,
  spawn_key     text NOT NULL,
  entity_kind   text NOT NULL DEFAULT 'world_boss',
  name          text NOT NULL,
  level         integer NOT NULL DEFAULT 1,
  x             numeric NOT NULL,
  y             numeric NOT NULL,
  home_x        numeric NOT NULL,
  home_y        numeric NOT NULL,
  hp            bigint NOT NULL,
  max_hp        bigint NOT NULL,
  physical_def  integer NOT NULL DEFAULT 0,
  magic_def     integer NOT NULL DEFAULT 0,
  meta          jsonb NOT NULL DEFAULT '{}'::jsonb,
  aggro_user_id text,
  status        text NOT NULL DEFAULT 'alive' CHECK (status IN ('alive', 'dead')),
  respawn_sec   integer NOT NULL DEFAULT 90,
  respawn_at    timestamptz,
  state_version bigint NOT NULL DEFAULT 1,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_world_shared_zone_key
  ON public.world_shared_entities (zone_id, spawn_key);

CREATE INDEX IF NOT EXISTS idx_world_shared_zone_status
  ON public.world_shared_entities (zone_id, status, respawn_at);

-- Strict RLS on all 4 Server-Authoritative tables (public SELECT, writes strictly via SECURITY DEFINER RPCs)
ALTER TABLE public.dungeon_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.world_shared_entities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dungeon_instances FROM PUBLIC;
REVOKE ALL ON TABLE public.dungeon_entities FROM PUBLIC;
REVOKE ALL ON TABLE public.dungeon_contributions FROM PUBLIC;
REVOKE ALL ON TABLE public.world_shared_entities FROM PUBLIC;

GRANT SELECT ON TABLE public.dungeon_instances TO anon, authenticated;
GRANT SELECT ON TABLE public.dungeon_entities TO anon, authenticated;
GRANT SELECT ON TABLE public.dungeon_contributions TO anon, authenticated;
GRANT SELECT ON TABLE public.world_shared_entities TO anon, authenticated;

DO $$
DECLARE
  v_tbl text;
  v_pol text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['dungeon_instances', 'dungeon_entities', 'dungeon_contributions', 'world_shared_entities'] LOOP
    v_pol := v_tbl || '_public_read';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = v_tbl AND policyname = v_pol
    ) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', v_pol, v_tbl);
    END IF;

    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (
         SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
       ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- SERVER-SIDE DETERMINISTIC FLOOR ENTITY SPAWNER (ZERO CLIENT DEPENDENCE!)
-- Spawns the full floor roster (mobs + elites + Floor/Final Boss) inside PostgreSQL.
-- ============================================================================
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
  v_min_lv        integer := GREATEST(1, COALESCE(NULLIF(v_cfg->>'minLv', '')::integer, 10 + (v_tier - 1) * 25));
  v_max_lv        integer := GREATEST(v_min_lv, COALESCE(NULLIF(v_cfg->>'maxLv', '')::integer, v_min_lv + 25));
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
  v_tier_scale    numeric := 1.0 + (v_tier - 1) * 0.42;
  v_i             integer;
  v_is_elite      boolean;
  v_rm            jsonb;
  v_hx            numeric;
  v_hy            numeric;
  v_hash_x        bigint;
  v_hash_y        bigint;
  v_mob_lv        integer;
  v_mob_hp        bigint;
  v_mob_atk       integer;
  v_mob_def       integer;
  v_mob_sprite    text;
  v_boss_lv       integer;
  v_boss_hp       bigint;
  v_boss_atk      integer;
  v_boss_def      integer;
  v_boss_name     text;
  v_boss_sprite   text;
  v_boss_tpl_id   text;
  v_boss_skills   jsonb := '[]'::jsonb;
  v_boss_x        numeric;
  v_boss_y        numeric;
  v_existing_cnt  integer := 0;
BEGIN
  -- Idempotency guard: if entities for this (instance_id, floor) already exist, NEVER duplicate!
  SELECT count(*)::integer INTO v_existing_cnt
    FROM public.dungeon_entities
   WHERE instance_id = p_instance_id
     AND floor       = v_floor;

  IF v_existing_cnt > 0 THEN
    RETURN jsonb_build_object('ok', true, 'reused', true, 'count', v_existing_cnt);
  END IF;

  v_floor_lv := v_min_lv + floor(((v_floor - 1)::numeric / GREATEST(1, v_max_floors - 1)::numeric) * (v_max_lv - v_min_lv))::integer;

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

    v_mob_lv := GREATEST(1, v_floor_lv + CASE WHEN v_is_elite THEN 3 ELSE 0 END);
    v_mob_hp := GREATEST(60, round((CASE WHEN v_is_elite THEN 760 ELSE 260 END) * (1.0 + v_mob_lv * 0.14) * v_tier_scale)::bigint);
    v_mob_atk := GREATEST(8, round((CASE WHEN v_is_elite THEN 22 ELSE 12 END) + v_mob_lv * (CASE WHEN v_is_elite THEN 1.85 ELSE 1.15 END) * v_tier_scale)::integer);
    v_mob_def := GREATEST(1, round((CASE WHEN v_is_elite THEN 5 ELSE 2 END) + v_mob_lv * 0.28)::integer);
    v_mob_sprite := COALESCE(v_sprites->>(v_i % jsonb_array_length(v_sprites)), 'mon_wolf_dark');

    INSERT INTO public.dungeon_entities (
      instance_id, floor, entity_kind, template_id, name, level,
      x, y, home_x, home_y, hp, max_hp, physical_def, magic_def, meta, status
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
      v_mob_def,
      GREATEST(1, round(v_mob_def * 0.85)::integer),
      jsonb_build_object(
        'sprite', v_mob_sprite,
        'elite', v_is_elite,
        'atk', v_mob_atk,
        'sp', CASE WHEN v_is_elite THEN 82 ELSE 70 END,
        'r', CASE WHEN v_is_elite THEN 22 ELSE 16 END,
        'xp', GREATEST(12, round((CASE WHEN v_is_elite THEN 65 ELSE 22 END) * (1.0 + v_mob_lv * 0.12))::integer),
        'gold', GREATEST(4, round((CASE WHEN v_is_elite THEN 22 ELSE 8 END) * (1.0 + v_mob_lv * 0.10))::integer)
      ),
      'alive'
    );
  END LOOP;

  -- Floor Boss (Floors 1..max-1) OR Final Boss (Floor max)
  v_boss_x := COALESCE((v_boss_room->>'cx')::numeric, 2980);
  v_boss_y := COALESCE((v_boss_room->>'cy')::numeric, 900);

  IF v_is_final AND jsonb_typeof(v_cfg->'finalBoss') = 'object' THEN
    v_boss_tpl_id := COALESCE(NULLIF(v_cfg->'finalBoss'->>'id', ''), format('dg_%s_final_boss', lpad(p_dungeon_id::text, 3, '0')));
    v_boss_name   := COALESCE(NULLIF(v_cfg->'finalBoss'->>'name', ''), format('Chúa Tể %s', v_dg_name));
    v_boss_lv     := GREATEST(1, COALESCE(NULLIF(v_cfg->'finalBoss'->>'lv', '')::integer, v_max_lv + 6));
    v_boss_sprite := COALESCE(NULLIF(v_cfg->'finalBoss'->>'sprite', ''), COALESCE(v_sprites->>0, 'mon_golem_stone'));
    v_boss_skills := COALESCE(v_cfg->'finalBoss'->'specialSkills', '[]'::jsonb);
    v_boss_hp     := GREATEST(3000, COALESCE(NULLIF(v_cfg->'finalBoss'->>'hp', '')::bigint, round((18000 * v_tier * v_tier) + v_boss_lv * 950)::bigint));
  ELSE
    v_boss_tpl_id := format('dg_%s_fb_%s', lpad(p_dungeon_id::text, 3, '0'), v_floor);
    IF jsonb_typeof(v_cfg->'floorBosses') = 'array' AND jsonb_array_length(v_cfg->'floorBosses') >= v_floor THEN
      v_boss_name   := COALESCE(NULLIF((v_cfg->'floorBosses')->(v_floor - 1)->>'name', ''), format('Thủ Vệ Tầng %s (%s)', v_floor, v_dg_name));
      v_boss_lv     := GREATEST(1, COALESCE(NULLIF((v_cfg->'floorBosses')->(v_floor - 1)->>'lv', '')::integer, v_floor_lv + 4));
      v_boss_sprite := COALESCE(NULLIF((v_cfg->'floorBosses')->(v_floor - 1)->>'sprite', ''), COALESCE(v_sprites->>0, 'mon_golem_stone'));
      IF jsonb_typeof((v_cfg->'floorBosses')->(v_floor - 1)->'specialSkill') = 'object' THEN
        v_boss_skills := jsonb_build_array((v_cfg->'floorBosses')->(v_floor - 1)->'specialSkill');
      END IF;
    ELSE
      v_boss_name   := format('Thủ Vệ Tầng %s (%s)', v_floor, v_dg_name);
      v_boss_lv     := v_floor_lv + 4;
      v_boss_sprite := COALESCE(v_sprites->>0, 'mon_golem_stone');
    END IF;
    v_boss_hp := GREATEST(1600, round(((6000 * v_tier * v_tier) + v_boss_lv * 460) * (0.28 + 0.03 * v_floor))::bigint);
  END IF;

  v_boss_atk := GREATEST(24, round(30 + v_boss_lv * 2.6 * (1.0 + (v_tier - 1) * 0.35))::integer);
  v_boss_def := GREATEST(4, round(8 + v_boss_lv * 0.45)::integer);

  INSERT INTO public.dungeon_entities (
    instance_id, floor, entity_kind, template_id, name, level,
    x, y, home_x, home_y, hp, max_hp, physical_def, magic_def, meta, status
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
    v_boss_def,
    GREATEST(2, round(v_boss_def * 0.85)::integer),
    jsonb_build_object(
      'sprite', v_boss_sprite,
      'elite', false,
      'isFloorBoss', NOT v_is_final,
      'isFinalBoss', v_is_final,
      'atk', v_boss_atk,
      'sp', 92,
      'r', 28,
      'xp', GREATEST(120, round(v_boss_lv * 45 * CASE WHEN v_is_final THEN 2.2 ELSE 1.0 END)::integer),
      'gold', GREATEST(40, round(v_boss_lv * 20 * CASE WHEN v_is_final THEN 2.2 ELSE 1.0 END)::integer),
      'specialSkills', v_boss_skills
    ),
    'alive'
  );

  UPDATE public.dungeon_instances
     SET current_floor    = v_floor,
         mobs_total       = v_mobs_total,
         mobs_alive       = v_mobs_total,
         boss_alive       = true,
         floor_started_at = now(),
         updated_at       = now()
   WHERE id = p_instance_id;

  RETURN jsonb_build_object('ok', true, 'reused', false, 'mobsTotal', v_mobs_total, 'floor', v_floor);
END;
$$;

REVOKE ALL ON FUNCTION app_private.spawn_dungeon_floor_entities(uuid, integer, integer, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- RPC 1: `public.rpc_dungeon_enter_and_sync`
-- Creates Floor 1 entities server-side on first arrival; returns EXACT same
-- instance + entities + contributions to EVERY subsequent or F5 player!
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
  v_uid      text;
  v_cycle    text := btrim(COALESCE(p_cycle_key, ''));
  v_name     text := public.sanitize_game_text(COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'), 40);
  v_tier     integer := GREATEST(1, LEAST(5, COALESCE(p_tier, 1)));
  v_max_fl   integer := GREATEST(1, LEAST(30, COALESCE(p_max_floors, 15)));
  v_inst     public.dungeon_instances%ROWTYPE;
  v_created  boolean := false;
  v_entities jsonb := '[]'::jsonb;
  v_contribs jsonb := '[]'::jsonb;
  v_now_ms   bigint;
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
      dungeon_id, cycle_key, tier, current_floor, max_floors, status, floor_config, floor_started_at, updated_at
    )
    VALUES (
      p_dungeon_id, v_cycle, v_tier, 1, v_max_fl, 'active', COALESCE(p_floor_config, '{}'::jsonb), now(), now()
    )
    RETURNING * INTO v_inst;

    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, p_dungeon_id, v_tier, 1, v_max_fl, COALESCE(p_floor_config, '{}'::jsonb)
    );

    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  ELSE
    -- If floor_config was previously empty and caller supplies a valid config, persist it for future floors
    IF v_inst.floor_config = '{}'::jsonb AND p_floor_config IS NOT NULL AND p_floor_config <> '{}'::jsonb THEN
      UPDATE public.dungeon_instances
         SET floor_config = p_floor_config, updated_at = now()
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;
    END IF;
    -- Ensure entities exist for current_floor (self-heal if somehow empty)
    PERFORM app_private.spawn_dungeon_floor_entities(
      v_inst.id, v_inst.dungeon_id, v_inst.tier, v_inst.current_floor, v_inst.max_floors, v_inst.floor_config
    );
    SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
  END IF;

  INSERT INTO public.dungeon_contributions (instance_id, user_id, character_name, updated_at)
  VALUES (v_inst.id, v_uid, v_name, now())
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        updated_at     = now();

  SELECT COALESCE(
           jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC),
           '[]'::jsonb
         )
    INTO v_entities
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id
     AND e.floor       = v_inst.current_floor
     AND e.status      = 'alive';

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

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'created', v_created,
    'instance', to_jsonb(v_inst),
    'entities', v_entities,
    'contributions', v_contribs,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- RPC 2: `public.rpc_dungeon_apply_action`
-- Server-authoritative batched hit processor + contribution tally + automatic
-- server-side floor advancement & final clear (ZERO Chrome host dependence!).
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
  v_uid           text;
  v_actor_name    text;
  v_inst          public.dungeon_instances%ROWTYPE;
  v_hits          jsonb := CASE WHEN jsonb_typeof(p_hits) = 'array' THEN p_hits ELSE '[]'::jsonb END;
  v_hit           jsonb;
  v_ent           public.dungeon_entities%ROWTYPE;
  v_ent_id        uuid;
  v_raw_dmg       bigint;
  v_valid_dmg     bigint;
  v_new_hp        bigint;
  v_killed        boolean;
  v_total_dmg     bigint := 0;
  v_boss_dmg      bigint := 0;
  v_sup_score     bigint := GREATEST(0, LEAST(500000, COALESCE(p_support_score, 0)));
  v_updated_ents  jsonb := '[]'::jsonb;
  v_drops         jsonb := '[]'::jsonb;
  v_mobs_alive    integer := 0;
  v_boss_alive    boolean := false;
  v_floor_adv     boolean := false;
  v_new_floor     integer := NULL;
  v_new_fl_ents   jsonb := '[]'::jsonb;
  v_cleared       boolean := false;
  v_rare_drop     jsonb := NULL;
  v_top_contribs  jsonb := '[]'::jsonb;
  v_i             integer;
  v_max_hits      integer;
  v_now_ms        bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phó bản.');
  END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy phiên phó bản.');
  END IF;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  IF v_inst.status <> 'active' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'stale', true,
      'instance', to_jsonb(v_inst),
      'updatedEntities', '[]'::jsonb,
      'cleared', (v_inst.status = 'cleared'),
      'serverNowMs', v_now_ms
    );
  END IF;

  IF p_floor IS NOT NULL AND p_floor <> v_inst.current_floor THEN
    SELECT COALESCE(
             jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC),
             '[]'::jsonb
           )
      INTO v_new_fl_ents
      FROM public.dungeon_entities e
     WHERE e.instance_id = v_inst.id
       AND e.floor       = v_inst.current_floor
       AND e.status      = 'alive';

    RETURN jsonb_build_object(
      'ok', true,
      'floorMismatch', true,
      'floorAdvanced', true,
      'newFloor', v_inst.current_floor,
      'newFloorEntities', v_new_fl_ents,
      'instance', to_jsonb(v_inst),
      'updatedEntities', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_actor_name := app_private.get_actor_display_name(v_uid);
  v_max_hits := LEAST(40, jsonb_array_length(v_hits));

  FOR v_i IN 0..(v_max_hits - 1) LOOP
    v_hit := v_hits->v_i;
    BEGIN
      v_ent_id := NULLIF(btrim(COALESCE(v_hit->>'entityId', '')), '')::uuid;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE;
    END;
    IF v_ent_id IS NULL THEN CONTINUE; END IF;

    v_raw_dmg := GREATEST(0, COALESCE(NULLIF(v_hit->>'damage', '')::bigint, 0));
    IF v_raw_dmg <= 0 THEN CONTINUE; END IF;

    SELECT * INTO v_ent
      FROM public.dungeon_entities
     WHERE id          = v_ent_id
       AND instance_id = p_instance_id
       AND floor       = v_inst.current_floor
       FOR UPDATE;

    IF NOT FOUND OR v_ent.status <> 'alive' THEN
      CONTINUE;
    END IF;

    -- Server-side sanity clamp (prevents forged astronomical damage values)
    v_valid_dmg := GREATEST(1, LEAST(v_raw_dmg, GREATEST(500000::bigint, v_ent.max_hp)));
    v_new_hp := GREATEST(0::bigint, v_ent.hp - v_valid_dmg);
    v_killed := (v_new_hp = 0);

    UPDATE public.dungeon_entities
       SET hp            = v_new_hp,
           status        = CASE WHEN v_killed THEN 'dead' ELSE 'alive' END,
           aggro_user_id = v_uid,
           state_version = state_version + 1,
           updated_at    = now()
     WHERE id = v_ent.id
     RETURNING * INTO v_ent;

    v_total_dmg := v_total_dmg + v_valid_dmg;
    IF v_ent.entity_kind = 'boss' THEN
      v_boss_dmg := v_boss_dmg + v_valid_dmg;
    END IF;

    v_updated_ents := v_updated_ents || jsonb_build_array(jsonb_build_object(
      'id', v_ent.id,
      'template_id', v_ent.template_id,
      'entity_kind', v_ent.entity_kind,
      'hp', v_ent.hp,
      'max_hp', v_ent.max_hp,
      'status', v_ent.status,
      'aggro_user_id', v_ent.aggro_user_id,
      'state_version', v_ent.state_version,
      'validDamage', v_valid_dmg,
      'damageType', COALESCE(v_hit->>'damageType', 'physical'),
      'isCrit', COALESCE((v_hit->>'isCrit')::boolean, false),
      'killed', v_killed,
      'attackerUserId', v_uid
    ));

    IF v_killed THEN
      v_drops := v_drops || jsonb_build_array(jsonb_build_object(
        'entityId', v_ent.id,
        'entityKind', v_ent.entity_kind,
        'name', v_ent.name,
        'xp', COALESCE((v_ent.meta->>'xp')::integer, 20),
        'gold', COALESCE((v_ent.meta->>'gold')::integer, 8)
      ));
    END IF;
  END LOOP;

  IF v_total_dmg > 0 OR v_sup_score > 0 THEN
    INSERT INTO public.dungeon_contributions (
      instance_id, user_id, character_name, damage_dealt, boss_damage_dealt, support_buff_score, total_score, updated_at
    )
    VALUES (
      p_instance_id, v_uid, v_actor_name, v_total_dmg, v_boss_dmg, v_sup_score, v_total_dmg + v_sup_score, now()
    )
    ON CONFLICT (instance_id, user_id) DO UPDATE
      SET character_name     = COALESCE(NULLIF(public.dungeon_contributions.character_name, ''), EXCLUDED.character_name),
          damage_dealt       = public.dungeon_contributions.damage_dealt + EXCLUDED.damage_dealt,
          boss_damage_dealt  = public.dungeon_contributions.boss_damage_dealt + EXCLUDED.boss_damage_dealt,
          support_buff_score = public.dungeon_contributions.support_buff_score + EXCLUDED.support_buff_score,
          total_score        = public.dungeon_contributions.total_score + EXCLUDED.total_score,
          updated_at         = now();
  END IF;

  SELECT count(*) FILTER (WHERE entity_kind = 'mob' AND status = 'alive')::integer,
         COALESCE(bool_or(entity_kind = 'boss' AND status = 'alive'), false)
    INTO v_mobs_alive, v_boss_alive
    FROM public.dungeon_entities
   WHERE instance_id = p_instance_id
     AND floor       = v_inst.current_floor;

  UPDATE public.dungeon_instances
     SET mobs_alive = v_mobs_alive,
         boss_alive = v_boss_alive,
         updated_at = now()
   WHERE id = p_instance_id
   RETURNING * INTO v_inst;

  -- AUTOMATIC SERVER-SIDE FLOOR ADVANCEMENT & FINAL CLEAR!
  IF v_mobs_alive = 0 AND NOT v_boss_alive THEN
    IF v_inst.current_floor < v_inst.max_floors THEN
      v_new_floor := v_inst.current_floor + 1;
      PERFORM app_private.spawn_dungeon_floor_entities(
        p_instance_id, v_inst.dungeon_id, v_inst.tier, v_new_floor, v_inst.max_floors, v_inst.floor_config
      );
      SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = p_instance_id;
      SELECT COALESCE(
               jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC),
               '[]'::jsonb
             )
        INTO v_new_fl_ents
        FROM public.dungeon_entities e
       WHERE e.instance_id = p_instance_id
         AND e.floor       = v_new_floor
         AND e.status      = 'alive';
      v_floor_adv := true;
    ELSE
      UPDATE public.dungeon_instances
         SET status     = 'cleared',
             updated_at = now()
       WHERE id = p_instance_id
       RETURNING * INTO v_inst;
      v_cleared := true;

      -- Authoritative 0.1% B4-B5 Rare Skill Roll (`Triệu Hồi Khô Lâu`) on Final Clear
      IF v_inst.tier >= 4 AND to_regprocedure('public.rpc_roll_dungeon_rare_skill(integer,text,text)') IS NOT NULL THEN
        v_rare_drop := public.rpc_roll_dungeon_rare_skill(
          v_inst.tier,
          'dg_' || lpad(v_inst.dungeon_id::text, 3, '0'),
          p_token
        );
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
   WHERE c.instance_id = p_instance_id;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'instance', to_jsonb(v_inst),
    'updatedEntities', v_updated_ents,
    'topContributions', v_top_contribs,
    'floorAdvanced', v_floor_adv,
    'newFloor', v_new_floor,
    'newFloorEntities', v_new_fl_ents,
    'cleared', v_cleared,
    'drops', v_drops,
    'rareSkillDrop', v_rare_drop,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- RPC 3 & 4: SHARED OVERWORLD BOSSES & ZONE ENTITIES (AUTO SERVER RESPAWN!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_world_sync_zone(
  p_zone_id     text,
  p_zone_spawns jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_zone     text := btrim(COALESCE(p_zone_id, '0'));
  v_spawns   jsonb := CASE WHEN jsonb_typeof(p_zone_spawns) = 'array' THEN p_zone_spawns ELSE '[]'::jsonb END;
  v_sp       jsonb;
  v_i        integer;
  v_entities jsonb := '[]'::jsonb;
  v_now_ms   bigint;
BEGIN
  IF v_zone = '' THEN v_zone := '0'; END IF;

  -- Seed canonical shared entities idempotently (NEVER duplicates!)
  FOR v_i IN 0..(LEAST(40, jsonb_array_length(v_spawns)) - 1) LOOP
    v_sp := v_spawns->v_i;
    IF btrim(COALESCE(v_sp->>'spawnKey', '')) = '' THEN CONTINUE; END IF;
    INSERT INTO public.world_shared_entities (
      zone_id, spawn_key, entity_kind, name, level,
      x, y, home_x, home_y, hp, max_hp, physical_def, magic_def, meta, status, respawn_sec
    )
    VALUES (
      v_zone,
      btrim(v_sp->>'spawnKey'),
      COALESCE(NULLIF(btrim(v_sp->>'entityKind'), ''), 'world_boss'),
      COALESCE(NULLIF(btrim(v_sp->>'name'), ''), 'Boss Thế Giới'),
      GREATEST(1, COALESCE(NULLIF(v_sp->>'level', '')::integer, 20)),
      COALESCE((v_sp->>'x')::numeric, 1000),
      COALESCE((v_sp->>'y')::numeric, 1000),
      COALESCE((v_sp->>'x')::numeric, 1000),
      COALESCE((v_sp->>'y')::numeric, 1000),
      GREATEST(100, COALESCE(NULLIF(v_sp->>'maxHp', '')::bigint, 5000)),
      GREATEST(100, COALESCE(NULLIF(v_sp->>'maxHp', '')::bigint, 5000)),
      GREATEST(0, COALESCE(NULLIF(v_sp->>'physicalDef', '')::integer, 10)),
      GREATEST(0, COALESCE(NULLIF(v_sp->>'magicDef', '')::integer, 10)),
      COALESCE(v_sp->'meta', '{}'::jsonb),
      'alive',
      GREATEST(15, LEAST(3600, COALESCE(NULLIF(v_sp->>'respawnSec', '')::integer, 90)))
    )
    ON CONFLICT (zone_id, spawn_key) DO NOTHING;
  END LOOP;

  -- Server-side automatic respawn whenever now() >= respawn_at (zero Chrome dependence!)
  UPDATE public.world_shared_entities
     SET status        = 'alive',
         hp            = max_hp,
         x             = home_x,
         y             = home_y,
         aggro_user_id = NULL,
         respawn_at    = NULL,
         state_version = state_version + 1,
         updated_at    = now()
   WHERE zone_id    = v_zone
     AND status     = 'dead'
     AND respawn_at IS NOT NULL
     AND respawn_at <= now();

  SELECT COALESCE(jsonb_agg(to_jsonb(w) ORDER BY w.spawn_key ASC), '[]'::jsonb)
    INTO v_entities
    FROM public.world_shared_entities w
   WHERE w.zone_id = v_zone;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;
  RETURN jsonb_build_object('ok', true, 'zoneId', v_zone, 'entities', v_entities, 'serverNowMs', v_now_ms);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_world_apply_hit(
  p_entity_id uuid,
  p_damage    bigint,
  p_token     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid       text;
  v_ent       public.world_shared_entities%ROWTYPE;
  v_valid_dmg bigint;
  v_new_hp    bigint;
  v_killed    boolean := false;
  v_now_ms    bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_entity_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã thực thể thế giới.');
  END IF;

  SELECT * INTO v_ent
    FROM public.world_shared_entities
   WHERE id = p_entity_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Thực thể không tồn tại.');
  END IF;

  IF v_ent.status = 'dead' AND v_ent.respawn_at IS NOT NULL AND v_ent.respawn_at <= now() THEN
    v_ent.status := 'alive';
    v_ent.hp := v_ent.max_hp;
    v_ent.respawn_at := NULL;
  END IF;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  IF v_ent.status <> 'alive' THEN
    RETURN jsonb_build_object('ok', true, 'alreadyDead', true, 'entity', to_jsonb(v_ent), 'serverNowMs', v_now_ms);
  END IF;

  v_valid_dmg := GREATEST(1, LEAST(GREATEST(1, COALESCE(p_damage, 1)), GREATEST(500000::bigint, v_ent.max_hp)));
  v_new_hp := GREATEST(0::bigint, v_ent.hp - v_valid_dmg);
  v_killed := (v_new_hp = 0);

  UPDATE public.world_shared_entities
     SET hp            = v_new_hp,
         status        = CASE WHEN v_killed THEN 'dead' ELSE 'alive' END,
         aggro_user_id = v_uid,
         respawn_at    = CASE WHEN v_killed THEN now() + make_interval(secs => GREATEST(15, v_ent.respawn_sec)) ELSE NULL END,
         state_version = state_version + 1,
         updated_at    = now()
   WHERE id = v_ent.id
   RETURNING * INTO v_ent;

  RETURN jsonb_build_object(
    'ok', true,
    'entity', to_jsonb(v_ent),
    'validDamage', v_valid_dmg,
    'killed', v_killed,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_enter_and_sync(integer, text, integer, integer, jsonb, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_apply_action(uuid, integer, jsonb, bigint, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_world_sync_zone(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_world_sync_zone(text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_world_apply_hit(uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_world_apply_hit(uuid, bigint, text) TO anon, authenticated;
