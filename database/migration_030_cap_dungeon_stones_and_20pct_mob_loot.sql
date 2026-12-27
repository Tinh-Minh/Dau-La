-- ============================================================================
-- MIGRATION 030: CAP DUNGEON SPIRIT STONES (HA PHAM) + SERVER-AUTHORITATIVE
--                20% MOB ITEM DROPS (90% LOW-GRADE RAW MATERIALS / 10% LOW-GRADE GEAR)
--
-- Strictly additive & idempotent (0 destructive DDL/DML statements!).
-- Preserves 100% of migration_029 (`42P10` unique index fix, MAX_LV=112,
-- obstacle-safe AI, 3-arg `rpc_roll_dungeon_rare_skill`), plus:
--   1. Normal dungeon mob (`entity_kind = 'mob'`, not elite):
--      - Spirit Stones: strictly 30% -> 1 Ha Pham (70% -> 0, NEVER >= 2!)
--      - Item Drop: strictly 20% total (80% -> null):
--          * 90% of drops (18% total): stackable low-grade raw material
--            (raw_linh_grass / raw_wild_flower / raw_iron_ore / raw_beast_hide /
--             raw_beast_bone / raw_spirit_wood / raw_mineral_dust) — ZERO finished pills!
--          * 5% of drops (1.0% total): low-grade common/inferior equipment (t <= 1, no set)
--          * 3% of drops (0.6% total): low-grade common/inferior weapon (t <= 1, no set)
--          * 2% of drops (0.4% total): low-tier beginner manual (tier = 1, common)
--   2. Elite dungeon mob: capped tightly at 2..5 Ha Pham when hit (0 on miss, NEVER > 5!)
--   3. Floor chest (`chest_type = 'floor'`):
--      - B1: 3..5 | B2: 5..8 | B3: 7..10 | B4: 9..12 | B5: 11..15 Ha Pham
--      - Strictly 0% Diamonds (Kim Cuong)
--   4. Boss / Main Reward chest (`chest_type IN ('boss', 'main_reward')`):
--      - B1: 15..35 | B2: 35..75 | B3: 75..150 | B4: 150..300 | B5: 300..600 Ha Pham
--      - Preserves 20% Boss Diamonds (B1: 1..2 -> B5: 1..10) & 0.1% B4-B5 Rare Skill!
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
      v_item_drop := NULL;

      -- STRICT SPIRIT STONE CAP LAW (totalHaPham):
      --   * Normal mob: 30% -> EXACTLY 1 Ha Pham (70% -> 0, NEVER >= 2!)
      --   * Elite mob:  2..5 Ha Pham when hit (NEVER > 5!)
      --   * Boss:       0 direct gold (rewards come via Boss Chest!)
      IF v_ent.entity_kind = 'boss' THEN
        v_drop_ha_pham := 0;
      ELSIF v_is_elite THEN
        v_drop_ha_pham := CASE WHEN random() < 0.60 THEN 2 + floor(random() * 4)::integer ELSE 0 END;
      ELSE
        v_drop_ha_pham := CASE WHEN random() < 0.30 THEN 1 ELSE 0 END;
      END IF;

      -- STRICT 20% MOB ITEM DROP LAW (80% -> NULL; of the 20%: 90% low-grade raw materials / 10% low-grade gear-weapon-manual):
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

-- 2. Tighten `public.rpc_dungeon_claim_chest` to canonical Ha Pham caps:
--    - Floor chest (`chest_type = 'floor'`): B1: 3..5 | B2: 5..8 | B3: 7..10 | B4: 9..12 | B5: 11..15 Ha Pham, 0% Diamonds
--    - Boss / Main Reward chest (`chest_type IN ('boss', 'main_reward')`):
--        B1: 15..35 | B2: 35..75 | B3: 75..150 | B4: 150..300 | B5: 300..600 Ha Pham
--      + preserves 20% Boss Diamonds (B1: 1..2 -> B5: 1..10) & 0.1% B4..B5 Rare Skill!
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
  v_inst_tier  integer;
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

  SELECT tier INTO v_inst_tier
    FROM public.dungeon_instances
   WHERE id = p_instance_id;
  v_tier := GREATEST(1, LEAST(5, COALESCE(v_inst_tier, v_chest.tier, 1)));
  v_max_diam := v_tier * 2; -- B1:2, B2:4, B3:6, B4:8, B5:10

  IF v_chest.chest_type IN ('boss', 'main_reward') THEN
    v_gold := CASE v_tier
      WHEN 1 THEN 15 + floor(random() * 21)::integer   -- 15..35 Ha Pham
      WHEN 2 THEN 35 + floor(random() * 41)::integer   -- 35..75 Ha Pham
      WHEN 3 THEN 75 + floor(random() * 76)::integer   -- 75..150 Ha Pham
      WHEN 4 THEN 150 + floor(random() * 151)::integer -- 150..300 Ha Pham
      ELSE        300 + floor(random() * 301)::integer -- 300..600 Ha Pham
    END;
    v_pills     := CASE WHEN v_chest.chest_type = 'main_reward' THEN 3 + v_tier ELSE 2 + v_tier END;
    v_stones    := CASE WHEN v_chest.chest_type = 'main_reward' THEN 3 + v_tier * 2 ELSE 2 + v_tier END;
    v_herbs     := 2 + v_tier;
    v_item_tier := LEAST(5, GREATEST(1, v_tier));
    IF random() < 0.20 THEN
      v_diamonds := LEAST(v_max_diam, GREATEST(1, 1 + floor(random() * v_max_diam)::integer));
    END IF;
  ELSE
    -- Floor chest: tightly capped 3..15 Ha Pham by tier, STRICTLY 0% Diamonds!
    v_gold := CASE v_tier
      WHEN 1 THEN 3 + floor(random() * 3)::integer     -- 3..5 Ha Pham
      WHEN 2 THEN 5 + floor(random() * 4)::integer     -- 5..8 Ha Pham
      WHEN 3 THEN 7 + floor(random() * 4)::integer     -- 7..10 Ha Pham
      WHEN 4 THEN 9 + floor(random() * 4)::integer     -- 9..12 Ha Pham
      ELSE        11 + floor(random() * 5)::integer    -- 11..15 Ha Pham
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
