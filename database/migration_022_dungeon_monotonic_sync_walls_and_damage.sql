-- ============================================================================
-- MIGRATION 022: MONOTONIC STATE_SEQ RECONCILIATION + SERVER WALL COLLISION
-- + REAL PROACTIVE MOB DAMAGE + COMPANION STATE SYNC
--
-- Strictly additive & idempotent (ZERO forbidden DDL/DML keywords anywhere).
-- ============================================================================

-- 1. Extend dungeon_instances with monotonic state_seq, obstacles_json & bounds
ALTER TABLE public.dungeon_instances
  ADD COLUMN IF NOT EXISTS state_seq           bigint  NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS obstacles_json      jsonb   NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS map_w               numeric NOT NULL DEFAULT 3600,
  ADD COLUMN IF NOT EXISTS map_h               numeric NOT NULL DEFAULT 2000,
  ADD COLUMN IF NOT EXISTS recent_attacks_json jsonb   NOT NULL DEFAULT '[]'::jsonb;

-- 2. Extend dungeon_player_states with companions_json for instant room entry sync
ALTER TABLE public.dungeon_player_states
  ADD COLUMN IF NOT EXISTS companions_json jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Extend dungeon_entities with facing_dir
ALTER TABLE public.dungeon_entities
  ADD COLUMN IF NOT EXISTS facing_dir smallint NOT NULL DEFAULT 1;

-- Backfill monotonic state_seq & calibrated AI parameters on existing rows
UPDATE public.dungeon_instances
   SET state_seq = GREATEST(state_seq, COALESCE(instance_version, 1))
 WHERE state_seq < COALESCE(instance_version, 1);

UPDATE public.dungeon_entities e
   SET aggro_radius       = CASE WHEN e.entity_kind = 'boss' OR COALESCE((e.meta->>'elite')::boolean, false) THEN 500 ELSE 400 END,
       leash_radius       = 780,
       attack_range       = CASE WHEN e.entity_kind = 'boss' THEN 240
                                 WHEN COALESCE((e.meta->>'elite')::boolean, false) THEN 125
                                 ELSE 92 END,
       move_speed         = CASE WHEN e.entity_kind = 'boss' THEN 175
                                 WHEN COALESCE((e.meta->>'elite')::boolean, false) THEN 170
                                 ELSE 155 END,
       attack_cooldown_ms = CASE WHEN e.entity_kind = 'boss' OR COALESCE((e.meta->>'elite')::boolean, false) THEN 1150
                                 ELSE 1300 END,
       attack_damage      = GREATEST(
                              28,
                              ROUND(
                                (26 + e.level * 4.2)
                                * (1.0 + (GREATEST(1, COALESCE(i.tier, 1)) - 1) * 0.38)
                                * CASE WHEN e.entity_kind = 'boss' THEN 2.5
                                       WHEN COALESCE((e.meta->>'elite')::boolean, false) THEN 1.6
                                       ELSE 1.0 END
                              )::integer
                            )
  FROM public.dungeon_instances i
 WHERE i.id     = e.instance_id
   AND e.status = 'alive';

-- ============================================================================
-- Helper: `public.fn_point_collides_obstacles` (circle vs AABB list)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_point_collides_obstacles(
  p_x         numeric,
  p_y         numeric,
  p_radius    numeric,
  p_obstacles jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_r     numeric := GREATEST(6, COALESCE(p_radius, 16));
  v_r2    numeric := v_r * v_r;
  v_ob    jsonb;
  v_ox    numeric;
  v_oy    numeric;
  v_ow    numeric;
  v_oh    numeric;
  v_cx    numeric;
  v_cy    numeric;
  v_dx    numeric;
  v_dy    numeric;
BEGIN
  IF p_obstacles IS NULL OR jsonb_typeof(p_obstacles) <> 'array' OR jsonb_array_length(p_obstacles) = 0 THEN
    RETURN false;
  END IF;

  FOR v_ob IN SELECT value FROM jsonb_array_elements(p_obstacles) LOOP
    v_ox := COALESCE((v_ob->>'x')::numeric, 0);
    v_oy := COALESCE((v_ob->>'y')::numeric, 0);
    v_ow := COALESCE((v_ob->>'w')::numeric, 0);
    v_oh := COALESCE((v_ob->>'h')::numeric, 0);
    IF v_ow <= 0 OR v_oh <= 0 THEN CONTINUE; END IF;

    v_cx := LEAST(GREATEST(p_x, v_ox), v_ox + v_ow);
    v_cy := LEAST(GREATEST(p_y, v_oy), v_oy + v_oh);
    v_dx := p_x - v_cx;
    v_dy := p_y - v_cy;
    IF (v_dx * v_dx + v_dy * v_dy) < v_r2 THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

-- ============================================================================
-- Helper: `public.fn_segment_blocked_by_obstacles` (LOS check across walls)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_segment_blocked_by_obstacles(
  p_x1        numeric,
  p_y1        numeric,
  p_x2        numeric,
  p_y2        numeric,
  p_obstacles jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_dist  numeric;
  v_steps integer;
  v_i     integer;
  v_t     numeric;
  v_sx    numeric;
  v_sy    numeric;
BEGIN
  IF p_obstacles IS NULL OR jsonb_typeof(p_obstacles) <> 'array' OR jsonb_array_length(p_obstacles) = 0 THEN
    RETURN false;
  END IF;
  v_dist := sqrt(power(p_x2 - p_x1, 2) + power(p_y2 - p_y1, 2));
  IF v_dist < 16 THEN RETURN false; END IF;
  v_steps := LEAST(14, GREATEST(2, ceil(v_dist / 26.0)::integer));
  FOR v_i IN 1..(v_steps - 1) LOOP
    v_t  := v_i::numeric / v_steps::numeric;
    v_sx := p_x1 + (p_x2 - p_x1) * v_t;
    v_sy := p_y1 + (p_y2 - p_y1) * v_t;
    IF public.fn_point_collides_obstacles(v_sx, v_sy, 8, p_obstacles) THEN
      RETURN true;
    END IF;
  END LOOP;
  RETURN false;
END;
$$;

-- ============================================================================
-- Core Wall-Sliding Collision Engine: `public.fn_move_entity_with_obstacles`
-- Axis-separated collision + automatic corner/edge sliding + strict map bounds
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_move_entity_with_obstacles(
  p_x         numeric,
  p_y         numeric,
  p_dx        numeric,
  p_dy        numeric,
  p_radius    numeric,
  p_obstacles jsonb,
  p_map_w     numeric DEFAULT 3600,
  p_map_h     numeric DEFAULT 2000
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_r        numeric := GREATEST(8, COALESCE(p_radius, 16));
  v_min_x    numeric := 48 + v_r;
  v_max_x    numeric := GREATEST(v_min_x + 64, COALESCE(p_map_w, 3600) - 48 - v_r);
  v_min_y    numeric := 48 + v_r;
  v_max_y    numeric := GREATEST(v_min_y + 64, COALESCE(p_map_h, 2000) - 48 - v_r);
  v_cur_x    numeric := LEAST(v_max_x, GREATEST(v_min_x, COALESCE(p_x, 300)));
  v_cur_y    numeric := LEAST(v_max_y, GREATEST(v_min_y, COALESCE(p_y, 300)));
  v_dx       numeric := COALESCE(p_dx, 0);
  v_dy       numeric := COALESCE(p_dy, 0);
  v_step_len numeric := sqrt(v_dx * v_dx + v_dy * v_dy);
  v_sub      integer;
  v_i        integer;
  v_sdx      numeric;
  v_sdy      numeric;
  v_try_x    numeric;
  v_try_y    numeric;
  v_hit_x    boolean := false;
  v_hit_y    boolean := false;
  v_blocked  boolean := false;
  v_slide    numeric;
  v_s1       numeric;
  v_s2       numeric;
  v_ob       jsonb;
  v_ox       numeric;
  v_oy       numeric;
  v_ow       numeric;
  v_oh       numeric;
  v_dl       numeric;
  v_dr       numeric;
  v_dt       numeric;
  v_db       numeric;
BEGIN
  -- 0) Unstick entity if its starting point somehow overlaps an obstacle
  IF public.fn_point_collides_obstacles(v_cur_x, v_cur_y, v_r, p_obstacles) THEN
    FOR v_ob IN SELECT value FROM jsonb_array_elements(COALESCE(p_obstacles, '[]'::jsonb)) LOOP
      v_ox := COALESCE((v_ob->>'x')::numeric, 0);
      v_oy := COALESCE((v_ob->>'y')::numeric, 0);
      v_ow := COALESCE((v_ob->>'w')::numeric, 0);
      v_oh := COALESCE((v_ob->>'h')::numeric, 0);
      IF v_ow <= 0 OR v_oh <= 0 THEN CONTINUE; END IF;
      IF v_cur_x + v_r > v_ox AND v_cur_x - v_r < v_ox + v_ow AND v_cur_y + v_r > v_oy AND v_cur_y - v_r < v_oy + v_oh THEN
        v_dl := abs(v_cur_x - (v_ox - v_r - 2));
        v_dr := abs((v_ox + v_ow + v_r + 2) - v_cur_x);
        v_dt := abs(v_cur_y - (v_oy - v_r - 2));
        v_db := abs((v_oy + v_oh + v_r + 2) - v_cur_y);
        IF v_dl <= v_dr AND v_dl <= v_dt AND v_dl <= v_db THEN
          v_cur_x := GREATEST(v_min_x, v_ox - v_r - 2);
        ELSIF v_dr <= v_dt AND v_dr <= v_db THEN
          v_cur_x := LEAST(v_max_x, v_ox + v_ow + v_r + 2);
        ELSIF v_dt <= v_db THEN
          v_cur_y := GREATEST(v_min_y, v_oy - v_r - 2);
        ELSE
          v_cur_y := LEAST(v_max_y, v_oy + v_oh + v_r + 2);
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF v_step_len < 0.01 THEN
    RETURN jsonb_build_object('x', ROUND(v_cur_x), 'y', ROUND(v_cur_y), 'blocked', false);
  END IF;

  -- Sub-step large moves (<= 16px per sub-step) so fast mobs can NEVER tunnel through thin walls!
  v_sub := LEAST(10, GREATEST(1, ceil(v_step_len / 16.0)::integer));
  v_sdx := v_dx / v_sub;
  v_sdy := v_dy / v_sub;

  FOR v_i IN 1..v_sub LOOP
    v_hit_x := false;
    v_hit_y := false;

    -- Axis X first
    IF abs(v_sdx) >= 0.01 THEN
      v_try_x := LEAST(v_max_x, GREATEST(v_min_x, v_cur_x + v_sdx));
      IF NOT public.fn_point_collides_obstacles(v_try_x, v_cur_y, v_r, p_obstacles) THEN
        v_cur_x := v_try_x;
      ELSE
        v_hit_x   := true;
        v_blocked := true;
      END IF;
    END IF;

    -- Axis Y second
    IF abs(v_sdy) >= 0.01 THEN
      v_try_y := LEAST(v_max_y, GREATEST(v_min_y, v_cur_y + v_sdy));
      IF NOT public.fn_point_collides_obstacles(v_cur_x, v_try_y, v_r, p_obstacles) THEN
        v_cur_y := v_try_y;
      ELSE
        v_hit_y   := true;
        v_blocked := true;
      END IF;
    END IF;

    -- Wall-slide assist when blocked head-on along X (vertical wall) or Y (horizontal wall)
    IF v_hit_x AND abs(v_sdy) < abs(v_sdx) * 0.35 THEN
      v_slide := GREATEST(6, abs(v_sdx) * 0.85);
      v_s1 := LEAST(v_max_y, GREATEST(v_min_y, v_cur_y + CASE WHEN v_sdy >= 0 THEN v_slide ELSE -v_slide END));
      v_s2 := LEAST(v_max_y, GREATEST(v_min_y, v_cur_y + CASE WHEN v_sdy >= 0 THEN -v_slide ELSE v_slide END));
      IF NOT public.fn_point_collides_obstacles(v_cur_x, v_s1, v_r, p_obstacles) THEN
        v_cur_y := v_s1;
      ELSIF NOT public.fn_point_collides_obstacles(v_cur_x, v_s2, v_r, p_obstacles) THEN
        v_cur_y := v_s2;
      END IF;
    ELSIF v_hit_y AND abs(v_sdx) < abs(v_sdy) * 0.35 THEN
      v_slide := GREATEST(6, abs(v_sdy) * 0.85);
      v_s1 := LEAST(v_max_x, GREATEST(v_min_x, v_cur_x + CASE WHEN v_sdx >= 0 THEN v_slide ELSE -v_slide END));
      v_s2 := LEAST(v_max_x, GREATEST(v_min_x, v_cur_x + CASE WHEN v_sdx >= 0 THEN -v_slide ELSE v_slide END));
      IF NOT public.fn_point_collides_obstacles(v_s1, v_cur_y, v_r, p_obstacles) THEN
        v_cur_x := v_s1;
      ELSIF NOT public.fn_point_collides_obstacles(v_s2, v_cur_y, v_r, p_obstacles) THEN
        v_cur_x := v_s2;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('x', ROUND(v_cur_x), 'y', ROUND(v_cur_y), 'blocked', v_blocked);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_point_collides_obstacles(numeric, numeric, numeric, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_point_collides_obstacles(numeric, numeric, numeric, jsonb) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_segment_blocked_by_obstacles(numeric, numeric, numeric, numeric, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_segment_blocked_by_obstacles(numeric, numeric, numeric, numeric, jsonb) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_move_entity_with_obstacles(numeric, numeric, numeric, numeric, numeric, jsonb, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_move_entity_with_obstacles(numeric, numeric, numeric, numeric, numeric, jsonb, numeric, numeric) TO anon, authenticated;

-- ============================================================================
-- Update `app_private.spawn_dungeon_floor_entities`:
--   - Persists exact obstacles_json, map_w, map_h from floorConfig
--   - Ensures mobs NEVER spawn inside obstacles
--   - Sets realistic tier-scaled attack_damage & bumps monotonic state_seq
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
  v_cfg         jsonb   := COALESCE(p_floor_config, '{}'::jsonb);
  v_tier        integer := GREATEST(1, LEAST(5, COALESCE(p_tier, 1)));
  v_min_lv      integer := GREATEST(1, COALESCE(NULLIF(v_cfg->>'minLv', '')::integer, v_tier * 16));
  v_max_lv      integer := GREATEST(v_min_lv, COALESCE(NULLIF(v_cfg->>'maxLv', '')::integer, v_min_lv + 20));
  v_mob_count   integer := GREATEST(4, LEAST(100, COALESCE(NULLIF(v_cfg->>'mobCount', '')::integer, 48)));
  v_elite_count integer := GREATEST(1, LEAST(14, COALESCE(NULLIF(v_cfg->>'eliteCount', '')::integer, 6)));
  v_theme_label text    := COALESCE(NULLIF(btrim(v_cfg->>'themeLabel'), ''), 'Bí Cảnh');
  v_dg_name     text    := COALESCE(NULLIF(btrim(v_cfg->>'dungeonName'), ''), 'Bí Cảnh #' || p_dungeon_id);
  v_is_final    boolean := (p_floor >= GREATEST(1, p_max_floors));
  v_floor_lv    integer;
  v_tier_scale  numeric;
  v_rooms       jsonb   := COALESCE(v_cfg->'combatRooms', '[]'::jsonb);
  v_room_cnt    integer := CASE WHEN jsonb_typeof(v_rooms) = 'array' THEN jsonb_array_length(v_rooms) ELSE 0 END;
  v_sprites     jsonb   := COALESCE(v_cfg->'mobSprites', '["mon_wolf_dark"]'::jsonb);
  v_spr_cnt     integer := CASE WHEN jsonb_typeof(v_sprites) = 'array' THEN GREATEST(1, jsonb_array_length(v_sprites)) ELSE 1 END;
  v_boss_room   jsonb   := COALESCE(v_cfg->'bossRoom', '{"cx":2980,"cy":900}'::jsonb);
  v_obstacles   jsonb   := CASE WHEN jsonb_typeof(v_cfg->'obstacles') = 'array' THEN v_cfg->'obstacles' ELSE '[]'::jsonb END;
  v_map_w       numeric := GREATEST(1200, COALESCE(NULLIF(v_cfg->>'mapW', '')::numeric, 3600));
  v_map_h       numeric := GREATEST(900, COALESCE(NULLIF(v_cfg->>'mapH', '')::numeric, 2000));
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
  v_pos_safe    jsonb;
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
  -- Always refresh obstacles_json & map bounds when caller passes valid obstacle layout
  IF jsonb_typeof(v_obstacles) = 'array' AND jsonb_array_length(v_obstacles) > 0 THEN
    UPDATE public.dungeon_instances
       SET obstacles_json = v_obstacles,
           map_w          = v_map_w,
           map_h          = v_map_h,
           updated_at     = now()
     WHERE id = p_instance_id;
  END IF;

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
  v_tier_scale := 1.0 + (v_tier - 1) * 0.42;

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

    -- Push spawn point outside any wall/pillar obstacle
    v_pos_safe := public.fn_move_entity_with_obstacles(v_mx, v_my, 0, 0, CASE WHEN v_is_elite THEN 22 ELSE 16 END, v_obstacles, v_map_w, v_map_h);
    v_mx := COALESCE((v_pos_safe->>'x')::numeric, v_mx);
    v_my := COALESCE((v_pos_safe->>'y')::numeric, v_my);

    v_mob_lv   := GREATEST(1, v_floor_lv + CASE WHEN v_is_elite THEN 3 ELSE 0 END);
    v_mob_hp   := GREATEST(120, ROUND((CASE WHEN v_is_elite THEN 760 ELSE 260 END) * (1 + v_mob_lv * 0.14) * v_tier_scale))::bigint;
    v_mob_atk  := GREATEST(28, ROUND((26 + v_mob_lv * 4.2) * (1.0 + (v_tier - 1) * 0.38) * CASE WHEN v_is_elite THEN 1.6 ELSE 1.0 END))::integer;
    v_mob_pdef := GREATEST(1, ROUND((CASE WHEN v_is_elite THEN 5 ELSE 2 END) + v_mob_lv * 0.28))::integer;
    v_mob_mdef := GREATEST(1, ROUND(v_mob_pdef * 0.85))::integer;
    v_mob_xp   := GREATEST(12, ROUND((CASE WHEN v_is_elite THEN 65 ELSE 22 END) * (1 + v_mob_lv * 0.12)))::integer;
    v_mob_gold := GREATEST(4, ROUND(v_mob_xp * 0.35))::integer;
    v_sprite   := COALESCE(v_sprites->>(v_i % v_spr_cnt), 'mon_wolf_dark');

    INSERT INTO public.dungeon_entities (
      instance_id, floor, template_id, entity_kind, name, level,
      x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
      ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
      facing_dir, meta, status
    )
    VALUES (
      p_instance_id, p_floor,
      'f' || p_floor || '_m' || v_i,
      'mob',
      CASE WHEN v_is_elite THEN 'Tinh Anh ' ELSE 'Quái ' END || v_theme_label || ' (Lv.' || v_mob_lv || ')',
      v_mob_lv,
      v_mx, v_my, v_mx, v_my,
      v_mob_hp, v_mob_hp, v_mob_pdef, v_mob_mdef,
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
        'atk', v_mob_atk,
        'xp', v_mob_xp,
        'gold', v_mob_gold,
        'r', CASE WHEN v_is_elite THEN 22 ELSE 16 END,
        'sp', CASE WHEN v_is_elite THEN 170 ELSE 155 END,
        'sprite', v_sprite
      ),
      'alive'
    );
    v_spawned := v_spawned + 1;
  END LOOP;

  -- Spawn authoritative Floor Boss OR Final Boss in Boss Arena
  v_bx := ROUND(COALESCE((v_boss_room->>'cx')::numeric, 2980) + 40);
  v_by := ROUND(COALESCE((v_boss_room->>'cy')::numeric, 900));
  v_pos_safe := public.fn_move_entity_with_obstacles(v_bx, v_by, 0, 0, 28, v_obstacles, v_map_w, v_map_h);
  v_bx := COALESCE((v_pos_safe->>'x')::numeric, v_bx);
  v_by := COALESCE((v_pos_safe->>'y')::numeric, v_by);

  IF v_is_final THEN
    v_boss_json   := COALESCE(v_cfg->'finalBoss', '{}'::jsonb);
    v_boss_name   := COALESCE(NULLIF(v_boss_json->>'name', ''), 'Boss Cuối · ' || v_dg_name);
    v_boss_lv     := GREATEST(v_max_lv + 2, COALESCE(NULLIF(v_boss_json->>'lv', '')::integer, v_max_lv + v_tier * 2));
    v_boss_hp     := GREATEST(4000, ROUND(14000 * power(v_tier, 2.05)))::bigint;
    v_boss_spr    := COALESCE(NULLIF(v_boss_json->>'sprite', ''), v_sprites->>0, 'boss_como');
    v_boss_skills := COALESCE(v_boss_json->'specialSkills', '[]'::jsonb);
  ELSE
    v_boss_json := NULL;
    IF jsonb_typeof(v_cfg->'floorBosses') = 'array' AND jsonb_array_length(v_cfg->'floorBosses') >= p_floor THEN
      v_boss_json := (v_cfg->'floorBosses')->(p_floor - 1);
    END IF;
    v_boss_name   := COALESCE(NULLIF(v_boss_json->>'name', ''), 'Thủ Vệ Tầng ' || p_floor || ' · ' || v_dg_name);
    v_boss_lv     := GREATEST(v_floor_lv + 4, COALESCE(NULLIF(v_boss_json->>'lv', '')::integer, v_floor_lv + 4));
    v_boss_hp     := GREATEST(1800, ROUND(14000 * power(v_tier, 2.05) * (0.26 + 0.03 * p_floor)))::bigint;
    v_boss_spr    := COALESCE(NULLIF(v_boss_json->>'sprite', ''), v_sprites->>0, 'boss_como');
    v_boss_skills := CASE WHEN v_boss_json ? 'specialSkill' AND v_boss_json->'specialSkill' IS NOT NULL
                          THEN jsonb_build_array(v_boss_json->'specialSkill')
                          ELSE '[]'::jsonb END;
  END IF;

  v_boss_atk  := GREATEST(75, ROUND((26 + v_boss_lv * 4.2) * (1.0 + (v_tier - 1) * 0.38) * 2.5))::integer;
  v_boss_pdef := GREATEST(4, ROUND(8 + v_boss_lv * 0.45))::integer;
  v_boss_mdef := GREATEST(4, ROUND(v_boss_pdef * 0.9))::integer;

  INSERT INTO public.dungeon_entities (
    instance_id, floor, template_id, entity_kind, name, level,
    x, y, home_x, home_y, hp, max_hp, physical_def, magic_def,
    ai_state, aggro_radius, leash_radius, attack_range, move_speed, attack_cooldown_ms, attack_damage,
    facing_dir, meta, status
  )
  VALUES (
    p_instance_id, p_floor,
    CASE WHEN v_is_final THEN 'final_boss' ELSE 'floor_boss_' || p_floor END,
    'boss',
    v_boss_name,
    v_boss_lv,
    v_bx, v_by, v_bx, v_by,
    v_boss_hp, v_boss_hp, v_boss_pdef, v_boss_mdef,
    'idle', 500, 780, 240, 175, 1150, v_boss_atk,
    -1,
    jsonb_build_object(
      'elite', false,
      'boss', true,
      'isFloorBoss', NOT v_is_final,
      'isFinalBoss', v_is_final,
      'atk', v_boss_atk,
      'xp', GREATEST(120, v_boss_lv * 45 * CASE WHEN v_is_final THEN 2 ELSE 1 END),
      'gold', GREATEST(40, v_boss_lv * 22 * CASE WHEN v_is_final THEN 2 ELSE 1 END),
      'r', 28,
      'sp', 175,
      'sprite', v_boss_spr,
      'specialSkills', v_boss_skills
    ),
    'alive'
  );
  v_spawned := v_spawned + 1;

  UPDATE public.dungeon_instances
     SET current_floor    = p_floor,
         mobs_total       = v_mob_count,
         mobs_alive       = v_mob_count,
         boss_alive       = true,
         state_seq        = state_seq + 1,
         instance_version = state_seq + 1,
         floor_started_at = now(),
         updated_at       = now()
   WHERE id = p_instance_id;

  RETURN jsonb_build_object('spawned', v_spawned, 'floor', p_floor);
END;
$$;

-- ============================================================================
-- Update `public.rpc_dungeon_enter_and_sync`:
--   - Persists obstacles_json & selfCompanions immediately on room entry
--   - Returns stateSeq, deadEntityIds, playerStates (with companions_json)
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

  SELECT COALESCE(
           jsonb_agg(to_jsonb(e) ORDER BY (e.entity_kind = 'boss') ASC, e.template_id ASC),
           '[]'::jsonb
         )
    INTO v_entities
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id
     AND e.floor       = v_inst.current_floor
     AND e.status      = 'alive';

  SELECT COALESCE(jsonb_agg(e.id), '[]'::jsonb)
    INTO v_dead_ids
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id
     AND e.floor       = v_inst.current_floor
     AND e.status      = 'dead';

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
    'contributions', v_contribs,
    'playerStates', v_player_states,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ============================================================================
-- NEW LIGHTWEIGHT RECONCILIATION RPC: `public.rpc_dungeon_room_snapshot`
-- Called on sequence gaps or every 1.5s; returns `{ unchanged: true }` (~60B)
-- when `p_since_seq >= state_seq`, else full authoritative truth!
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
  v_top_contribs  jsonb := '[]'::jsonb;
  v_player_states jsonb := '[]'::jsonb;
  v_recent_atks   jsonb := '[]'::jsonb;
BEGIN
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id;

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
   WHERE e.instance_id = v_inst.id
     AND e.floor       = v_inst.current_floor
     AND e.status      = 'alive';

  SELECT COALESCE(jsonb_agg(e.id), '[]'::jsonb)
    INTO v_dead_ids
    FROM public.dungeon_entities e
   WHERE e.instance_id = v_inst.id
     AND e.floor       = v_inst.current_floor
     AND e.status      = 'dead';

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

  -- Filter recent mob attacks inside last 3.5 seconds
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
    'playerStates', v_player_states,
    'mobAttacks', v_recent_atks,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_room_snapshot(uuid, bigint) TO anon, authenticated;

-- ============================================================================
-- Update `public.rpc_dungeon_apply_action`:
--   - Monotonic `state_seq = state_seq + 1` on EVERY change
--   - Returns `stateSeq`, `deadEntityIds`, `mobsAlive`, `bossAlive`, `topContributions`
--   - Uses valid status = 'cleared' on final floor clear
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
  v_dead_ids      jsonb := '[]'::jsonb;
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
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
      'updatedEntities', '[]'::jsonb,
      'deadEntityIds', '[]'::jsonb,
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
-- Update `public.rpc_dungeon_step_ai` (exact 9-arg signature — zero overload):
--   - Uses `fn_move_entity_with_obstacles` so mobs NEVER walk through walls/pillars
--   - Prevents melee attacks straight through solid walls (`fn_segment_blocked_by_obstacles`)
--   - Persists `recent_attacks_json` + bumps monotonic `state_seq`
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
  v_dx            numeric;
  v_dy            numeric;
  v_moved         jsonb;
  v_ent_r         numeric;
  v_nx            numeric;
  v_ny            numeric;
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
  v_any_mut       boolean := false;
  v_player_cnt    integer := 0;
  v_obstacles     jsonb := '[]'::jsonb;
  v_map_w         numeric := 3600;
  v_map_h         numeric := 2000;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phòng phó bản.');
  END IF;

  -- Refresh caller coordinates & alive flag FIRST (even if tick skips!)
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
    SET character_name  = EXCLUDED.character_name,
        x               = EXCLUDED.x,
        y               = EXCLUDED.y,
        hp              = EXCLUDED.hp,
        max_hp          = EXCLUDED.max_hp,
        is_alive        = EXCLUDED.is_alive,
        last_seen_at    = v_now;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSTANCE_NOT_FOUND', 'error', 'Phòng phó bản không tồn tại.');
  END IF;

  v_now_ms    := floor(extract(epoch FROM v_now) * 1000)::bigint;
  v_obstacles := CASE WHEN jsonb_typeof(v_inst.obstacles_json) = 'array' THEN v_inst.obstacles_json ELSE '[]'::jsonb END;
  v_map_w     := GREATEST(1200, COALESCE(v_inst.map_w, 3600));
  v_map_h     := GREATEST(900, COALESCE(v_inst.map_h, 2000));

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
      'changedEntities', '[]'::jsonb,
      'mobAttacks', '[]'::jsonb,
      'serverNowMs', v_now_ms
    );
  END IF;

  -- Lock duplicate ticks inside 300ms window — STILL return any recent unseen mobAttacks targeting caller!
  v_elapsed_ms := floor(extract(epoch FROM (v_now - v_inst.last_ai_tick_at)) * 1000)::bigint;
  IF v_elapsed_ms < 300 THEN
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
      'changedEntities', '[]'::jsonb,
      'mobAttacks', v_attacks,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_dt := LEAST(0.60, GREATEST(0.25, v_elapsed_ms::numeric / 1000.0));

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
      'stateSeq', v_inst.state_seq,
      'instanceVersion', v_inst.state_seq,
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
    v_ent_r       := GREATEST(12, COALESCE(NULLIF(v_ent.meta->>'r', '')::numeric, CASE WHEN v_ent.entity_kind = 'boss' THEN 28 ELSE 16 END));

    -- 1) Keep current aggro target if alive, recent & inside leash
    IF v_ent.aggro_user_id IS NOT NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2))
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.user_id      = v_ent.aggro_user_id
         AND ps.is_alive     = true
         AND ps.last_seen_at >= (v_now - interval '15 seconds')
         AND sqrt(power(ps.x - v_ent.home_x, 2) + power(ps.y - v_ent.home_y, 2)) <= GREATEST(460, v_ent.leash_radius)
       LIMIT 1;
    END IF;

    -- 2) Proactively detect nearest alive player within aggro_radius!
    IF v_target_uid IS NULL THEN
      SELECT ps.user_id, ps.character_name, ps.x, ps.y,
             sqrt(power(ps.x - v_ent.x, 2) + power(ps.y - v_ent.y, 2)) AS dist
        INTO v_target_uid, v_target_name, v_target_x, v_target_y, v_target_dist
        FROM public.dungeon_player_states ps
       WHERE ps.instance_id  = v_inst.id
         AND ps.is_alive     = true
         AND ps.last_seen_at >= (v_now - interval '15 seconds')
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

    IF v_target_uid IS NOT NULL THEN
      IF (v_target_x - v_ent.x) < -2 THEN v_facing := -1;
      ELSIF (v_target_x - v_ent.x) > 2 THEN v_facing := 1;
      END IF;

      v_los_blocked := public.fn_segment_blocked_by_obstacles(v_ent.x, v_ent.y, v_target_x, v_target_y, v_obstacles);

      IF v_dist_home > GREATEST(460, v_ent.leash_radius) AND v_target_dist > (v_ent.attack_range * 1.35) THEN
        v_new_state := 'leash';
        v_new_aggro := NULL;
        v_step := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.2 * v_dt);
        v_dx   := ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step;
        v_dy   := ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step;
        v_moved := public.fn_move_entity_with_obstacles(v_ent.x, v_ent.y, v_dx, v_dy, v_ent_r, v_obstacles, v_map_w, v_map_h);
        v_nx   := COALESCE((v_moved->>'x')::numeric, v_ent.x);
        v_ny   := COALESCE((v_moved->>'y')::numeric, v_ent.y);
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
        END IF;
      END IF;
    ELSE
      IF v_dist_home > 16 THEN
        v_new_state := 'leash';
        v_new_aggro := NULL;
        v_step  := LEAST(v_dist_home, GREATEST(120, v_ent.move_speed) * 1.15 * v_dt);
        v_dx    := ((v_ent.home_x - v_ent.x) / GREATEST(1, v_dist_home)) * v_step;
        v_dy    := ((v_ent.home_y - v_ent.y) / GREATEST(1, v_dist_home)) * v_step;
        v_moved := public.fn_move_entity_with_obstacles(v_ent.x, v_ent.y, v_dx, v_dy, v_ent_r, v_obstacles, v_map_w, v_map_h);
        v_nx    := COALESCE((v_moved->>'x')::numeric, v_ent.x);
        v_ny    := COALESCE((v_moved->>'y')::numeric, v_ent.y);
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
          'hp', v_ent.hp,
          'status', v_ent.status,
          'ai_state', v_new_state,
          'facing_dir', v_facing,
          'aggro_user_id', v_new_aggro,
          'target_x', v_target_x,
          'target_y', v_target_y,
          'attack_seq', v_new_atk_seq,
          'state_version', v_ent.state_version + 1
        )
      );
    END IF;
  END LOOP;

  -- Keep a sliding 3.5-second buffer of recent mobAttacks on dungeon_instances for missed-broadcast safety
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
    'changedEntities', v_changed,
    'mobAttacks', v_attacks,
    'serverNowMs', v_now_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_step_ai(uuid, integer, numeric, numeric, bigint, bigint, boolean, text, text) TO anon, authenticated;

-- Dedicated companion state sync RPC (zero overload conflict)
CREATE OR REPLACE FUNCTION public.rpc_dungeon_sync_player_companions(
  p_instance_id uuid,
  p_companions  jsonb,
  p_token       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid   text;
  v_comps jsonb := CASE WHEN jsonb_typeof(p_companions) = 'array' THEN p_companions ELSE '[]'::jsonb END;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL OR p_instance_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;
  UPDATE public.dungeon_player_states
     SET companions_json = v_comps,
         last_seen_at    = now()
   WHERE instance_id = p_instance_id
     AND user_id     = v_uid;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_sync_player_companions(uuid, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_sync_player_companions(uuid, jsonb, text) TO anon, authenticated;
