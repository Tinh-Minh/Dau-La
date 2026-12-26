-- ============================================================================
-- MIGRATION 021: PROACTIVE 100% SERVER-AUTHORITATIVE DUNGEON MOB & BOSS AI
-- (ZERO Chrome/Client-Host Dependence — PostgreSQL drives aggro, chase, leash,
--  attack cooldowns, attack_seq, delta compression & monotonic instanceVersion)
--
-- STRICT SQL SAFETY GUARANTEE:
--   - ZERO destructive keywords (no table removals, no row removals, no truncations)
--   - 100% idempotent (CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
--     CREATE OR REPLACE FUNCTION, UPDATE ... WHERE ...)
--   - RLS enabled on all public tables; mutations strictly via SECURITY DEFINER RPCs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dungeon_player_states (
  instance_id     uuid NOT NULL REFERENCES public.dungeon_instances(id),
  user_id         text NOT NULL,
  character_name  text NOT NULL DEFAULT 'Tu Sĩ',
  x               numeric NOT NULL DEFAULT 260,
  y               numeric NOT NULL DEFAULT 900,
  hp              bigint NOT NULL DEFAULT 1000,
  max_hp          bigint NOT NULL DEFAULT 1000,
  is_alive        boolean NOT NULL DEFAULT true,
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_dungeon_player_states_inst_seen
  ON public.dungeon_player_states (instance_id, is_alive, last_seen_at DESC);

ALTER TABLE public.dungeon_player_states ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename  = 'dungeon_player_states'
       AND policyname = 'dungeon_player_states_public_read'
  ) THEN
    CREATE POLICY dungeon_player_states_public_read
      ON public.dungeon_player_states
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;
END $$;

REVOKE ALL ON public.dungeon_player_states FROM anon, authenticated;
GRANT SELECT ON public.dungeon_player_states TO anon, authenticated;

-- Extend dungeon_instances with monotonic version & server AI tick clock
ALTER TABLE public.dungeon_instances
  ADD COLUMN IF NOT EXISTS instance_version bigint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_ai_tick_at  timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z'::timestamptz;

-- Extend dungeon_entities with full server-side proactive AI parameters & state
ALTER TABLE public.dungeon_entities
  ADD COLUMN IF NOT EXISTS ai_state            text NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS aggro_radius        integer NOT NULL DEFAULT 400,
  ADD COLUMN IF NOT EXISTS leash_radius        integer NOT NULL DEFAULT 760,
  ADD COLUMN IF NOT EXISTS attack_range        integer NOT NULL DEFAULT 88,
  ADD COLUMN IF NOT EXISTS move_speed          integer NOT NULL DEFAULT 160,
  ADD COLUMN IF NOT EXISTS attack_cooldown_ms  integer NOT NULL DEFAULT 1350,
  ADD COLUMN IF NOT EXISTS attack_damage       integer NOT NULL DEFAULT 32,
  ADD COLUMN IF NOT EXISTS last_attack_at      timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z'::timestamptz,
  ADD COLUMN IF NOT EXISTS attack_seq          integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_x            numeric,
  ADD COLUMN IF NOT EXISTS target_y            numeric;

-- Backfill any existing alive dungeon_entities with proactive AI parameters
UPDATE public.dungeon_entities
   SET aggro_radius       = CASE WHEN entity_kind = 'boss' THEN 500 ELSE 400 END,
       leash_radius       = 760,
       attack_range       = CASE WHEN entity_kind = 'boss' THEN 220 ELSE 88 END,
       move_speed         = CASE WHEN entity_kind = 'boss' THEN 185
                                 WHEN COALESCE((meta->>'elite')::boolean, false) THEN 172
                                 ELSE 158 END,
       attack_cooldown_ms = CASE WHEN entity_kind = 'boss' THEN 1200
                                 WHEN COALESCE((meta->>'elite')::boolean, false) THEN 1300
                                 ELSE 1400 END,
       attack_damage      = GREATEST(
                              14,
                              COALESCE(NULLIF((meta->>'atk')::integer, 0), 16 + level * CASE WHEN entity_kind = 'boss' THEN 3 ELSE 2 END)
                            )
 WHERE status = 'alive';

-- ============================================================================
-- Update `app_private.spawn_dungeon_floor_entities` to populate AI parameters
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
  v_existing    integer := 0;
  v_min_lv      integer := GREATEST(1, COALESCE(NULLIF(p_floor_config->>'minLv', '')::integer, p_tier * 16));
  v_max_lv      integer := GREATEST(v_min_lv, COALESCE(NULLIF(p_floor_config->>'maxLv', '')::integer, v_min_lv + 20));
  v_mob_count   integer := GREATEST(4, LEAST(100, COALESCE(NULLIF(p_floor_config->>'mobCount', '')::integer, 48)));
  v_elite_count integer := GREATEST(1, LEAST(14, COALESCE(NULLIF(p_floor_config->>'eliteCount', '')::integer, 6)));
  v_theme_label text    := COALESCE(NULLIF(btrim(p_floor_config->>'themeLabel'), ''), 'Bí Cảnh');
  v_dg_name     text    := COALESCE(NULLIF(btrim(p_floor_config->>'dungeonName'), ''), 'Bí Cảnh #' || p_dungeon_id);
  v_is_final    boolean := (p_floor >= GREATEST(1, p_max_floors));
  v_floor_lv    integer;
  v_tier_scale  numeric;
  v_rooms       jsonb   := COALESCE(p_floor_config->'combatRooms', '[]'::jsonb);
  v_room_cnt    integer := CASE WHEN jsonb_typeof(v_rooms) = 'array' THEN jsonb_array_length(v_rooms) ELSE 0 END;
  v_sprites     jsonb   := COALESCE(p_floor_config->'mobSprites', '["mon_wolf_dark"]'::jsonb);
  v_spr_cnt     integer := CASE WHEN jsonb_typeof(v_sprites) = 'array' THEN GREATEST(1, jsonb_array_length(v_sprites)) ELSE 1 END;
  v_boss_room   jsonb   := COALESCE(p_floor_config->'bossRoom', '{"cx":2980,"cy":900}'::jsonb);
  v_i           integer;
  v_rm          jsonb;
  v_rx          numeric;
  v_ry          numeric;
  v_rw          numeric;
  v_rh          numeric;
  v_h1          bigint;
  v_h2          bigint;
  v_mx          numeric;
  v_my          numeric;
  v_is_elite    boolean;
  v_mob_lv      integer;
  v_mob_hp      bigint;
  v_mob_atk     integer;
  v_mob_pdef    integer;
  v_mob_mdef    integer;
  v_mob_xp      integer;
  v_mob_gold    integer;
  v_sprite      text;
  v_boss_json   jsonb;
  v_boss_name   text;
  v_boss_lv     integer;
  v_boss_hp     bigint;
  v_boss_atk    integer;
  v_boss_pdef   integer;
  v_boss_mdef   integer;
  v_boss_spr    text;
  v_boss_skills jsonb;
  v_bx          numeric;
  v_by          numeric;
  v_spawned     integer := 0;
BEGIN
  SELECT count(*) INTO v_existing
    FROM public.dungeon_entities
   WHERE instance_id = p_instance_id
     AND floor       = p_floor;

  IF v_existing > 0 THEN
    RETURN jsonb_build_object('spawned', 0, 'existing', v_existing);
  END IF;

  v_floor_lv := ROUND(
    v_min_lv + ((GREATEST(1, p_floor) - 1)::numeric / GREATEST(1, GREATEST(1, p_max_floors) - 1)::numeric) * (v_max_lv - v_min_lv)
  )::integer;
  v_tier_scale := 1.0 + (GREATEST(1, p_tier) - 1) * 0.42;

  FOR v_i IN 0..(v_mob_count - 1) LOOP
    v_is_elite := (v_i < v_elite_count);
    IF v_room_cnt > 0 THEN
      v_rm := v_rooms->(v_i % v_room_cnt);
      v_rx := COALESCE((v_rm->>'x')::numeric, 800);
      v_ry := COALESCE((v_rm->>'y')::numeric, 320);
      v_rw := GREATEST(240, COALESCE((v_rm->>'w')::numeric, 620));
      v_rh := GREATEST(240, COALESCE((v_rm->>'h')::numeric, 620));
    ELSE
      v_rx := 760 + (v_i % 3) * 720;
      v_ry := 280 + ((v_i / 3) % 2) * 520;
      v_rw := 580;
      v_rh := 480;
    END IF;

    v_h1 := abs(hashtext(p_instance_id::text || ':f' || p_floor || ':x:' || v_i));
    v_h2 := abs(hashtext(p_instance_id::text || ':f' || p_floor || ':y:' || v_i));
    v_mx := ROUND(v_rx + 90 + ((v_h1 % 1000)::numeric / 1000.0) * GREATEST(80, v_rw - 180));
    v_my := ROUND(v_ry + 90 + ((v_h2 % 1000)::numeric / 1000.0) * GREATEST(80, v_rh - 180));

    v_mob_lv   := GREATEST(1, v_floor_lv + CASE WHEN v_is_elite THEN 3 ELSE 0 END);
    v_mob_hp   := GREATEST(120, ROUND((CASE WHEN v_is_elite THEN 760 ELSE 260 END) * (1 + v_mob_lv * 0.14) * v_tier_scale))::bigint;
    v_mob_atk  := GREATEST(14, ROUND((CASE WHEN v_is_elite THEN 26 ELSE 15 END) + v_mob_lv * (CASE WHEN v_is_elite THEN 2.05 ELSE 1.35 END) * v_tier_scale))::integer;
    v_mob_pdef := GREATEST(1, ROUND((CASE WHEN v_is_elite THEN 5 ELSE 2 END) + v_mob_lv * 0.28))::integer;
    v_mob_mdef := GREATEST(1, ROUND(v_mob_pdef * 0.85))::integer;
    v_mob_xp   := GREATEST(12, ROUND((CASE WHEN v_is_elite THEN 65 ELSE 22 END) * (1 + v_mob_lv * 0.12)))::integer;
    v_mob_gold := GREATEST(4, ROUND(v_mob_xp * 0.35))::integer;
    v_sprite   := COALESCE(v_sprites->>(v_i % v_spr_cnt), 'mon_wolf_dark');

    INSERT INTO public.dungeon_entities (
      instance_id, floor, template_id, entity_kind, name, level,
      x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
      ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
      meta, status
    )
    VALUES (
      p_instance_id, p_floor,
      'f' || p_floor || '_m' || v_i,
      'mob',
      CASE WHEN v_is_elite THEN 'Tinh Anh ' ELSE 'Quái ' END || v_theme_label || ' (Lv.' || v_mob_lv || ')',
      v_mob_lv,
      v_mx, v_my, v_mx, v_my,
      v_mob_hp, v_mob_hp, v_mob_pdef, v_mob_mdef,
      'idle', 400, 760, 88,
      CASE WHEN v_is_elite THEN 172 ELSE 158 END,
      CASE WHEN v_is_elite THEN 1300 ELSE 1400 END,
      v_mob_atk,
      jsonb_build_object(
        'elite', v_is_elite,
        'atk', v_mob_atk,
        'xp', v_mob_xp,
        'gold', v_mob_gold,
        'r', CASE WHEN v_is_elite THEN 22 ELSE 16 END,
        'sp', CASE WHEN v_is_elite THEN 172 ELSE 158 END,
        'sprite', v_sprite
      ),
      'alive'
    );
    v_spawned := v_spawned + 1;
  END LOOP;

  -- Spawn authoritative Floor Boss OR Final Boss in Boss Arena
  v_bx := ROUND(COALESCE((v_boss_room->>'cx')::numeric, 2980) + 40);
  v_by := ROUND(COALESCE((v_boss_room->>'cy')::numeric, 900));

  IF v_is_final THEN
    v_boss_json   := COALESCE(p_floor_config->'finalBoss', '{}'::jsonb);
    v_boss_name   := COALESCE(NULLIF(v_boss_json->>'name', ''), 'Boss Cuối · ' || v_dg_name);
    v_boss_lv     := GREATEST(v_max_lv + 2, COALESCE(NULLIF(v_boss_json->>'lv', '')::integer, v_max_lv + p_tier * 2));
    v_boss_hp     := GREATEST(4000, ROUND(14000 * power(GREATEST(1, p_tier), 2.05)))::bigint;
    v_boss_spr    := COALESCE(NULLIF(v_boss_json->>'sprite', ''), v_sprites->>0, 'boss_como');
    v_boss_skills := COALESCE(v_boss_json->'specialSkills', '[]'::jsonb);
  ELSE
    v_boss_json := NULL;
    IF jsonb_typeof(p_floor_config->'floorBosses') = 'array' AND jsonb_array_length(p_floor_config->'floorBosses') >= p_floor THEN
      v_boss_json := (p_floor_config->'floorBosses')->(p_floor - 1);
    END IF;
    v_boss_name   := COALESCE(NULLIF(v_boss_json->>'name', ''), 'Thủ Vệ Tầng ' || p_floor || ' · ' || v_dg_name);
    v_boss_lv     := GREATEST(v_floor_lv + 4, COALESCE(NULLIF(v_boss_json->>'lv', '')::integer, v_floor_lv + 4));
    v_boss_hp     := GREATEST(1800, ROUND(14000 * power(GREATEST(1, p_tier), 2.05) * (0.26 + 0.03 * p_floor)))::bigint;
    v_boss_spr    := COALESCE(NULLIF(v_boss_json->>'sprite', ''), v_sprites->>0, 'boss_como');
    v_boss_skills := CASE WHEN v_boss_json ? 'specialSkill' AND v_boss_json->'specialSkill' IS NOT NULL
                          THEN jsonb_build_array(v_boss_json->'specialSkill')
                          ELSE '[]'::jsonb END;
  END IF;

  v_boss_atk  := GREATEST(32, ROUND(34 + v_boss_lv * 2.9 * (1 + (GREATEST(1, p_tier) - 1) * 0.35)))::integer;
  v_boss_pdef := GREATEST(4, ROUND(8 + v_boss_lv * 0.45))::integer;
  v_boss_mdef := GREATEST(4, ROUND(v_boss_pdef * 0.9))::integer;

  INSERT INTO public.dungeon_entities (
    instance_id, floor, template_id, entity_kind, name, level,
    x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
    ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
    meta, status
  )
  VALUES (
    p_instance_id, p_floor,
    CASE WHEN v_is_final THEN 'final_boss' ELSE 'floor_boss_' || p_floor END,
    'boss',
    v_boss_name,
    v_boss_lv,
    v_bx, v_by, v_bx, v_by,
    v_boss_hp, v_boss_hp, v_boss_pdef, v_boss_mdef,
    'idle', 500, 760, 220, 185, 1200, v_boss_atk,
    jsonb_build_object(
      'elite', false,
      'boss', true,
      'isFloorBoss', NOT v_is_final,
      'isFinalBoss', v_is_final,
      'atk', v_boss_atk,
      'xp', GREATEST(120, v_boss_lv * 45 * CASE WHEN v_is_final THEN 2 ELSE 1 END),
      'gold', GREATEST(40, v_boss_lv * 22 * CASE WHEN v_is_final THEN 2 ELSE 1 END),
      'r', 28,
      'sp', 185,
      'sprite', v_boss_spr,
      'specialSkills', v_boss_skills
    ),
    'alive'
  );
  v_spawned := v_spawned + 1;

  UPDATE public.dungeon_instances
     SET mobs_total       = v_mob_count,
         mobs_alive       = v_mob_count,
         boss_alive       = true,
         instance_version = instance_version + 1,
         updated_at       = now()
   WHERE id = p_instance_id;

  RETURN jsonb_build_object('spawned', v_spawned, 'floor', p_floor);
END;
$$;

-- ============================================================================
-- Update `public.rpc_dungeon_apply_action` to bump `instance_version` atomically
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
      'staleFloor', true,
      'instance', to_jsonb(v_inst),
      'instanceVersion', v_inst.instance_version,
      'updatedEntities', '[]'::jsonb,
      'floorAdvanced', (p_floor IS NOT NULL AND v_inst.current_floor > p_floor),
      'newFloor', v_inst.current_floor,
      'newFloorEntities', v_new_fl_ents,
      'cleared', (v_inst.status = 'completed'),
      'serverNowMs', v_now_ms
    );
  END IF;

  SELECT COALESCE(character_name, 'Tu Sĩ') INTO v_actor_name
    FROM public.dungeon_contributions
   WHERE instance_id = v_inst.id
     AND user_id     = v_uid;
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
         instance_version = instance_version + 1,
         updated_at       = now()
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  IF v_mobs_alive = 0 AND NOT v_boss_alive THEN
    IF v_inst.current_floor < v_inst.max_floors THEN
      v_new_floor := v_inst.current_floor + 1;
      UPDATE public.dungeon_instances
         SET current_floor    = v_new_floor,
             instance_version = instance_version + 1,
             updated_at       = now()
       WHERE id = v_inst.id
       RETURNING * INTO v_inst;

      PERFORM app_private.spawn_dungeon_floor_entities(
        v_inst.id, v_inst.dungeon_id, v_inst.tier, v_new_floor, v_inst.max_floors, v_inst.floor_config
      );

      SELECT * INTO v_inst FROM public.dungeon_instances WHERE id = v_inst.id;
      SELECT COALESCE(
               jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC),
               '[]'::jsonb
             )
        INTO v_new_fl_ents
        FROM public.dungeon_entities e
       WHERE e.instance_id = v_inst.id
         AND e.floor       = v_new_floor
         AND e.status      = 'alive';
      v_floor_adv := true;
    ELSE
      UPDATE public.dungeon_instances
         SET status           = 'completed',
             completed_at     = now(),
             instance_version = instance_version + 1,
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
    'instanceVersion', v_inst.instance_version,
    'updatedEntities', v_updated_ents,
    'drops', v_drops,
    'topContributions', v_top_contribs,
    'floorAdvanced', v_floor_adv,
    'newFloor', v_new_floor,
    'newFloorEntities', v_new_fl_ents,
    'cleared', v_cleared,
    'rareSkillDrop', v_rare_drop,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- RPC 5: `public.rpc_dungeon_step_ai`
-- 100% SERVER-AUTHORITATIVE PROACTIVE MOB & BOSS AI TICK (350ms cadence,
-- 320ms duplicate-tick lock, delta-compressed `changedEntities` + `mobAttacks`)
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
  v_elapsed_ms    bigint;
  v_dt            numeric;
  v_ent           public.dungeon_entities%ROWTYPE;
  v_target_uid    text;
  v_target_name   text;
  v_target_x      numeric;
  v_target_y      numeric;
  v_target_dist   numeric;
  v_dist_home     numeric;
  v_step          numeric;
  v_nx            numeric;
  v_ny            numeric;
  v_new_state     text;
  v_new_aggro     text;
  v_new_atk_seq   integer;
  v_new_last_atk  timestamptz;
  v_did_attack    boolean;
  v_atk_dmg       integer;
  v_changed       jsonb := '[]'::jsonb;
  v_attacks       jsonb := '[]'::jsonb;
  v_any_mut       boolean := false;
  v_player_cnt    integer := 0;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phòng phó bản.');
  END IF;

  -- Always refresh caller's live pixel coordinates & alive state FIRST (even if tick skips!)
  INSERT INTO public.dungeon_player_states (
    instance_id, user_id, character_name, x, y, hp, max_hp, is_alive, last_seen_at
  )
  VALUES (
    p_instance_id,
    v_uid,
    COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'),
    COALESCE(p_player_x, 260),
    COALESCE(p_player_y, 900),
    GREATEST(0, COALESCE(p_player_hp, 1000)),
    GREATEST(1, COALESCE(p_player_max_hp, 1000)),
    COALESCE(p_is_alive, true),
    v_now
  )
  ON CONFLICT (instance_id, user_id) DO UPDATE
    SET character_name = EXCLUDED.character_name,
        x              = EXCLUDED.x,
        y              = EXCLUDED.y,
        hp             = EXCLUDED.hp,
        max_hp         = EXCLUDED.max_hp,
        is_alive       = EXCLUDED.is_alive,
        last_seen_at   = v_now;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND', 'error', 'Phòng phó bản không tồn tại.');
  END IF;

  v_now_ms := floor(extract(epoch FROM v_now) * 1000)::bigint;

  IF v_inst.status <> 'active' OR (p_floor IS NOT NULL AND p_floor <> v_inst.current_floor) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'staleFloor', (p_floor IS NOT NULL AND p_floor <> v_inst.current_floor),
      'instanceId', v_inst.id,
      'currentFloor', v_inst.current_floor,
      'instanceVersion', v_inst.instance_version,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

  -- Lock duplicate concurrent ticks from multiple clients inside the 320ms window!
  v_elapsed_ms := floor(extract(epoch FROM (v_now - v_inst.last_ai_tick_at)) * 1000)::bigint;
  IF v_elapsed_ms < 320 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', true,
      'instanceId', v_inst.id,
      'currentFloor', v_inst.current_floor,
      'instanceVersion', v_inst.instance_version,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_dt := LEAST(0.65, GREATEST(0.25, v_elapsed_ms::numeric / 1000.0));

  SELECT count(*) INTO v_player_cnt
    FROM public.dungeon_player_states ps
   WHERE ps.instance_id  = v_inst.id
     AND ps.is_alive     = true
     AND ps.last_seen_at >= (v_now - interval '15 seconds');

  IF v_player_cnt = 0 THEN
    UPDATE public.dungeon_instances
       SET last_ai_tick_at = v_now
     WHERE id = v_inst.id;
    RETURN jsonb_build_object(
      'ok', true,
      'skipped', false,
      'instanceId', v_inst.id,
      'currentFloor', v_inst.current_floor,
      'instanceVersion', v_inst.instance_version,
      'mobsAlive', v_inst.mobs_alive,
      'bossAlive', v_inst.boss_alive,
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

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

    -- 1) Keep current aggro target if still alive, seen recently & within leash radius
    IF v_ent.aggro_user_id IS NOT NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2))
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.user_id      = v_ent.aggro_user_id
         AND ps.is_alive     = true
         AND ps.last_seen_at >= (v_now - interval '15 seconds')
         AND sqrt(power(ps.x - v_ent.home_x, 2) + power(ps.y - v_ent.home_y, 2)) <= GREATEST(420, v_ent.leash_radius)
       LIMIT 1;
    END IF;

    -- 2) Otherwise PROACTIVELY detect nearest alive player entering aggro_radius!
    IF v_target_uid IS NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2)) AS dist
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.is_alive     = true
         AND ps.last_seen_at >= (v_now - interval '15 seconds')
         AND sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2)) <= GREATEST(380, v_ent.aggro_radius)
       ORDER BY dist ASC
       LIMIT 1;
    END IF;

    v_nx           := v_ent.x;
    v_ny           := v_ent.y;
    v_new_state    := v_ent.ai_state;
    v_new_aggro    := v_ent.aggro_user_id;
    v_new_atk_seq  := v_ent.attack_seq;
    v_new_last_atk := v_ent.last_attack_at;
    v_did_attack   := false;
    v_dist_home    := sqrt(power(v_ent.x - v_ent.home_x, 2) + power(v_ent.y - v_ent.home_y, 2));

    IF v_target_uid IS NOT NULL THEN
      IF v_dist_home > GREATEST(420, v_ent.leash_radius) AND v_target_dist > (v_ent.attack_range * 1.35) THEN
        v_new_state := 'leash';
        v_new_aggro := NULL;
        v_step := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.25 * v_dt);
        v_nx := ROUND(v_ent.x + ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step);
        v_ny := ROUND(v_ent.y + ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step);
      ELSIF v_target_dist <= GREATEST(75, v_ent.attack_range) THEN
        v_new_state := 'attack';
        v_new_aggro := v_target_uid;
        IF extract(epoch FROM (v_now - v_ent.last_attack_at)) * 1000 >= GREATEST(900, v_ent.attack_cooldown_ms) THEN
          v_did_attack   := true;
          v_new_atk_seq  := v_ent.attack_seq + 1;
          v_new_last_atk := v_now;
          v_atk_dmg      := GREATEST(14, COALESCE(v_ent.attack_damage, 16 + v_ent.level * 2));
          v_attacks := v_attacks || jsonb_build_array(
            jsonb_build_object(
              'entityId', v_ent.id,
              'entityName', v_ent.name,
              'entityKind', v_ent.entity_kind,
              'entityLv', v_ent.level,
              'isBoss', (v_ent.entity_kind = 'boss'),
              'fromX', v_ent.x,
              'fromY', v_ent.y,
              'targetUserId', v_target_uid,
              'targetName', COALESCE(v_target_name, 'Tu Sĩ'),
              'targetX', v_target_x,
              'targetY', v_target_y,
              'damage', v_atk_dmg,
              'attackSeq', v_new_atk_seq,
              'ranged', (v_ent.attack_range >= 150)
            )
          );
        END IF;
      ELSE
        v_new_state := 'chase';
        v_new_aggro := v_target_uid;
        v_step := LEAST(GREATEST(0, v_target_dist - (GREATEST(75, v_ent.attack_range) * 0.65)), GREATEST(120, v_ent.move_speed) * v_dt);
        IF v_target_dist > 1 AND v_step > 0 THEN
          v_nx := ROUND(v_ent.x + ((v_target_x - v_ent.x) / v_target_dist) * v_step);
          v_ny := ROUND(v_ent.y + ((v_target_y - v_ent.y) / v_target_dist) * v_step);
        END IF;
      END IF;
    ELSE
      -- No player nearby: smoothly return home if away, else remain idle without delta noise!
      IF v_dist_home > 16 THEN
        v_new_state := 'leash';
        v_new_aggro := NULL;
        v_step := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.15 * v_dt);
        v_nx := ROUND(v_ent.x + ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step);
        v_ny := ROUND(v_ent.y + ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step);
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

    -- DELTA COMPRESSION: ONLY mutate & emit entities that ACTUALLY moved, changed state/aggro, or attacked!
    IF abs(v_nx - v_ent.x) >= 2
       OR abs(v_ny - v_ent.y) >= 2
       OR v_new_state IS DISTINCT FROM v_ent.ai_state
       OR v_new_aggro IS DISTINCT FROM v_ent.aggro_user_id
       OR v_did_attack
    THEN
      UPDATE public.dungeon_entities
         SET x              = v_nx,
             y              = v_ny,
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
          'hp', v_ent.hp,
          'status', v_ent.status,
          'ai_state', v_new_state,
          'aggro_user_id', v_new_aggro,
          'target_x', v_target_x,
          'target_y', v_target_y,
          'attack_seq', v_new_atk_seq,
          'state_version', v_ent.state_version + 1
        )
      );
    END IF;
  END LOOP;

  UPDATE public.dungeon_instances
     SET last_ai_tick_at  = v_now,
         instance_version = CASE WHEN v_any_mut THEN instance_version + 1 ELSE instance_version END,
         updated_at       = CASE WHEN v_any_mut THEN v_now ELSE updated_at END
   WHERE id = v_inst.id
   RETURNING * INTO v_inst;

  RETURN jsonb_build_object(
    'ok', true,
    'skipped', false,
    'instanceId', v_inst.id,
    'currentFloor', v_inst.current_floor,
    'instanceVersion', v_inst.instance_version,
    'mobsAlive', v_inst.mobs_alive,
    'bossAlive', v_inst.boss_alive,
    'changedEntities', v_changed,
    'mobAttacks', v_attacks,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) TO anon, authenticated;
