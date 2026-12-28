-- ============================================================================
-- MIGRATION 034: INDEPENDENT RNG DUNGEON CHESTS & SINGLE-DENOMINATION STONES
-- (v2.16.16 — ZERO DROP / ZERO DELETE / ZERO TRUNCATE)
--
-- Updates `public.rpc_dungeon_claim_chest` so EVERY reward group rolls its OWN
-- independent `random()` — chests NEVER guarantee every category:
--   1. Spirit Stones (STRICTLY single denomination: ha_pham OR thuong_pham, 0 mixed):
--      - Floor chest: 60% roll (40% none) -> 95% 5..10 Hạ Phẩm | 5% 1..2 Thượng Phẩm
--      - Boss chest:  75% roll (25% none) -> 85% 5..10 Hạ Phẩm | 15% 1..2 Thượng Phẩm
--   2. Common Materials / Herbs / Trash (stackable):
--      - Floor chest: 65% roll (35% none) -> 1..2 common mats
--      - Boss chest:  75% roll (25% none) -> 1..3 common mats
--   3. Martial Manual OR Pill Recipe:
--      - Both floor & boss: 20% roll (80% none) -> 50% manual / 50% pill_recipe
--   4. Weapon OR Equipment:
--      - Both floor & boss: 5% roll (95% none):
--        * B1–B4 (tier <= 4): 70% Phàm–Linh (t=0..1) | 30% Cấp Hiếm (t=2) | 0% Thần!
--        * B5    (tier >= 5): 50% Cấp Hiếm (t=2) | 30% Cực–Thiên (t=3..4) | 20% Cấp Thần (t=5 -> 1.0% total!)
--   5. Diamonds (Kim Cương):
--      - Floor chest: 0%
--      - Boss chest:  20% roll (80% none) -> 1..(tier * 2)
--   6. All-miss handling:
--      - Floor chest (~10.64%): genuinely empty (`empty_chest: true`), still marked claimed!
--      - Boss chest  (~3.80%): light consolation prize (5 Hạ Phẩm OR 1 common material).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_dungeon_claim_chest(
  p_instance_id    uuid,
  p_chest_id       uuid,
  p_character_name text DEFAULT 'Tu Sĩ'::text,
  p_token          text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'app_private', 'extensions'
AS $function$
DECLARE
  v_uid           text;
  v_char_name     text := public.sanitize_game_text(COALESCE(NULLIF(btrim(p_character_name), ''), 'Tu Sĩ'), 40);
  v_inst          public.dungeon_instances%ROWTYPE;
  v_chest         public.dungeon_chests%ROWTYPE;
  v_tier          integer;
  v_is_boss       boolean;
  v_state_seq     bigint := 1;

  -- Group 1: Single-Denomination Spirit Stones
  v_stone_curr    text := NULL;      -- 'ha_pham' | 'thuong_pham' | NULL
  v_stone_amt     integer := 0;      -- unit count in v_stone_curr
  v_gold_hapham   integer := 0;      -- canonical totalHaPham (strictly single-denomination!)

  -- Group 2: Common Materials / Herbs / Trash
  v_mat_pool      text[] := ARRAY[
    'raw_linh_grass', 'raw_iron_ore', 'raw_beast_hide', 'raw_beast_bone',
    'raw_spirit_wood', 'raw_wild_flower', 'raw_mineral_dust', 'herb_100', 'enhance_stone'
  ];
  v_mat_count     integer := 0;
  v_materials     jsonb := '[]'::jsonb;
  v_mat_idx       integer;
  v_i             integer;

  -- Group 3: Manual OR Pill Recipe
  v_scroll_drop   jsonb := NULL;

  -- Group 4: Weapon OR Equipment
  v_equip_drop    jsonb := NULL;
  v_eq_r          double precision;
  v_eq_tier       integer;
  v_eq_rarity     text;
  v_eq_kind       text;

  -- Group 5: Diamonds (Boss chest only)
  v_diamonds      integer := 0;
  v_max_diam      integer;

  -- Rare B4-B5 Skeleton Summon Book (0.1% Boss chest)
  v_rare_drop     jsonb := NULL;

  v_empty_chest   boolean := false;
  v_consolation   boolean := false;
  v_rewards       jsonb;
  v_now           timestamptz := now();
  v_now_ms        bigint;
  v_expires_ms    bigint;
  v_rem_sec       integer;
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

  v_tier    := GREATEST(1, LEAST(5, COALESCE(v_inst.tier, v_chest.tier, 1)));
  v_is_boss := v_chest.chest_type IN ('boss', 'main_reward');
  v_max_diam := v_tier * 2;

  -- =========================================================================
  -- ROLL #1: SPIRIT STONES (INDEPENDENT · STRICT SINGLE DENOMINATION!)
  -- =========================================================================
  IF (v_is_boss AND random() < 0.75) OR ((NOT v_is_boss) AND random() < 0.60) THEN
    IF (v_is_boss AND random() < 0.15) OR ((NOT v_is_boss) AND random() < 0.05) THEN
      v_stone_curr  := 'thuong_pham';
      v_stone_amt   := 1 + floor(random() * 2)::integer; -- 1..2 Linh Thạch Thượng Phẩm
      v_gold_hapham := v_stone_amt * 100;
    ELSE
      v_stone_curr  := 'ha_pham';
      v_stone_amt   := 5 + floor(random() * 6)::integer; -- 5..10 Linh Thạch Hạ Phẩm
      v_gold_hapham := v_stone_amt;
    END IF;
  END IF;

  -- =========================================================================
  -- ROLL #2: COMMON MATERIALS / HERBS / TRASH (INDEPENDENT!)
  -- =========================================================================
  IF (v_is_boss AND random() < 0.75) OR ((NOT v_is_boss) AND random() < 0.65) THEN
    v_mat_count := CASE WHEN v_is_boss
      THEN 1 + floor(random() * 3)::integer   -- 1..3 items
      ELSE 1 + floor(random() * 2)::integer   -- 1..2 items
    END;
    FOR v_i IN 1..v_mat_count LOOP
      v_mat_idx := 1 + floor(random() * array_length(v_mat_pool, 1))::integer;
      v_materials := v_materials || jsonb_build_array(jsonb_build_object(
        'kind', v_mat_pool[LEAST(array_length(v_mat_pool, 1), GREATEST(1, v_mat_idx))],
        'qty', 1
      ));
    END LOOP;
  END IF;

  -- =========================================================================
  -- ROLL #3: MARTIAL MANUAL OR PILL RECIPE (INDEPENDENT: 20% HIT / 80% NONE!)
  -- =========================================================================
  IF random() < 0.20 THEN
    IF random() < 0.50 THEN
      v_scroll_drop := jsonb_build_object('category', 'manual', 'tier', LEAST(3, GREATEST(1, v_tier)));
    ELSE
      v_scroll_drop := jsonb_build_object('category', 'pill_recipe', 'tier', LEAST(3, GREATEST(1, v_tier)));
    END IF;
  END IF;

  -- =========================================================================
  -- ROLL #4: WEAPON OR EQUIPMENT (INDEPENDENT: 5% HIT / 95% NONE!)
  --   B1-B4 (tier <= 4): 70% Phàm-Linh (t=0..1) | 30% Cấp Hiếm (t=2) | 0% Thần!
  --   B5    (tier >= 5): 50% Cấp Hiếm (t=2) | 30% Cực-Thiên (t=3..4) | 20% Thần (t=5 -> 1.0% total!)
  -- =========================================================================
  IF random() < 0.05 THEN
    v_eq_kind := CASE WHEN random() < 0.40 THEN 'weapon' ELSE 'gear' END;
    v_eq_r := random();
    IF v_tier <= 4 THEN
      IF v_eq_r < 0.70 THEN
        v_eq_tier   := CASE WHEN random() < 0.50 THEN 0 ELSE 1 END;
        v_eq_rarity := CASE WHEN v_eq_tier = 0 THEN 'common' ELSE 'spirit' END;
      ELSE
        v_eq_tier   := 2;
        v_eq_rarity := 'rare';
      END IF;
    ELSE
      IF v_eq_r < 0.50 THEN
        v_eq_tier   := 2;
        v_eq_rarity := 'rare';
      ELSIF v_eq_r < 0.80 THEN
        v_eq_tier   := CASE WHEN random() < 0.55 THEN 3 ELSE 4 END;
        v_eq_rarity := CASE WHEN v_eq_tier = 3 THEN 'epic' ELSE 'celestial' END;
      ELSE
        v_eq_tier   := 5;
        v_eq_rarity := 'divine';
      END IF;
    END IF;
    v_equip_drop := jsonb_build_object(
      'kind', v_eq_kind,
      'tier', v_eq_tier,
      'rarity', v_eq_rarity
    );
  END IF;

  -- =========================================================================
  -- ROLL #5: DIAMONDS (INDEPENDENT: 0% FLOOR / 20% BOSS!)
  -- =========================================================================
  IF v_is_boss AND random() < 0.20 THEN
    v_diamonds := LEAST(v_max_diam, GREATEST(1, 1 + floor(random() * v_max_diam)::integer));
  END IF;

  -- Keep B4-B5 rare skeleton summon book (0.1% Boss chest)
  IF v_tier >= 4 AND v_is_boss THEN
    BEGIN
      v_rare_drop := public.rpc_roll_dungeon_rare_skill(
        v_tier, 'chest_' || v_chest.id::text, p_token
      );
    EXCEPTION WHEN others THEN
      v_rare_drop := NULL;
    END;
  END IF;

  -- =========================================================================
  -- ALL-MISS HANDLING:
  --   Floor chest (~10.6%): genuinely EMPTY (`empty_chest: true`), still claimed!
  --   Boss chest  (~3.8%):  1 light consolation (5 Hạ Phẩm OR 1 common material)
  -- =========================================================================
  IF v_gold_hapham = 0
     AND v_mat_count = 0
     AND v_scroll_drop IS NULL
     AND v_equip_drop IS NULL
     AND v_diamonds = 0
     AND NOT COALESCE((v_rare_drop->>'dropped')::boolean, false) THEN
    IF v_is_boss THEN
      v_consolation := true;
      IF random() < 0.50 THEN
        v_stone_curr  := 'ha_pham';
        v_stone_amt   := 5;
        v_gold_hapham := 5;
      ELSE
        v_mat_count := 1;
        v_mat_idx := 1 + floor(random() * array_length(v_mat_pool, 1))::integer;
        v_materials := jsonb_build_array(jsonb_build_object(
          'kind', v_mat_pool[LEAST(array_length(v_mat_pool, 1), GREATEST(1, v_mat_idx))],
          'qty', 1
        ));
      END IF;
    ELSE
      v_empty_chest := true;
    END IF;
  END IF;

  v_rewards := jsonb_build_object(
    'rngMode', 'independent_v2',
    'empty_chest', v_empty_chest,
    'consolation', v_consolation,
    'gold', v_gold_hapham,
    'haPham', CASE WHEN v_stone_curr = 'ha_pham' THEN v_stone_amt ELSE 0 END,
    'thuongPham', CASE WHEN v_stone_curr = 'thuong_pham' THEN v_stone_amt ELSE 0 END,
    'stoneCurrency', v_stone_curr,
    'stoneAmount', v_stone_amt,
    'materials', v_materials,
    'manualOrRecipe', v_scroll_drop,
    'equipment', v_equip_drop,
    'diamonds', v_diamonds,
    'rareSkillDrop', v_rare_drop,
    -- Legacy zeroed fields so old readers never fabricate phantom pills/stones/gear
    'pills', 0,
    'stones', 0,
    'herbs', 0,
    'protectCharm', 0,
    'itemTier', CASE WHEN v_equip_drop IS NOT NULL THEN (v_equip_drop->>'tier')::integer ELSE NULL END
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
    'empty_chest', v_empty_chest,
    'rewards', v_rewards,
    'stateSeq', COALESCE(v_state_seq, 1),
    'expires_at', v_inst.expires_at,
    'expiresAtMs', v_expires_ms,
    'remaining_sec', v_rem_sec,
    'server_now', v_now,
    'serverNowMs', v_now_ms
  );
END;
$function$;
