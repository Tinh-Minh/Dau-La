-- ============================================================================
-- MIGRATION 025: SERVER-AUTHORITATIVE MULTI-SLOT & IMMUTABLE CLASS GUARD
-- ============================================================================
-- Enforces strict cross-slot isolation on public.smart_save_player:
--   1. Rejects payloads where slots[activeSlot].P is missing/null or where
--      top-level soulIdx/classId contradicts slots[activeSlot] (SLOT_PAYLOAD_MISMATCH).
--   2. Enforces immutable classId / soulIdx per occupied characterUid / slot:
--      once a character is created, a client CANNOT overwrite its classId or
--      soulIdx with another slot's class (CLASS_IMMUTABLE_VIOLATION).
--   3. Forbids silently overwriting an occupied slot with a different characterUid
--      without explicitly removing that slot first.
--   4. Supports instant slot transitions ('delete_slot', 'new_character', 'switch_slot')
--      without hitting the 2-second milestone cooldown.
-- Strict non-destructive SQL: uses CREATE OR REPLACE FUNCTION only.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.smart_save_player(
  p_session_token     uuid,
  p_expected_revision bigint,
  p_is_milestone      boolean DEFAULT false,
  p_milestone_reason  text    DEFAULT 'periodic'::text,
  p_payload           jsonb   DEFAULT '{}'::jsonb,
  p_token             text    DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'app_private'
AS $$
DECLARE
  v_uid              text;
  v_active_token     uuid;
  v_row              public.game_saves%ROWTYPE;
  v_elapsed_sec      numeric;
  v_elapsed_min      numeric;
  v_old_slot         integer := 0;
  v_new_slot         integer := 0;
  v_old_p            jsonb;
  v_has_old_slot     boolean := false;
  v_new_p            jsonb;
  v_old_gold         bigint;
  v_new_gold         bigint;
  v_old_lv           integer;
  v_new_lv           integer;
  v_new_crystal      bigint;
  v_new_hp           numeric;
  v_new_mp           numeric;
  v_bag_len          integer;
  v_reason           text := public.sanitize_game_text(COALESCE(p_milestone_reason, 'periodic'), 48);
  v_is_trade_sync    boolean := false;
  v_clean_payload    jsonb;
  v_clean_name       text;
  v_clean_sect       text;
  v_max_gold_delta   bigint;
  v_max_lv_delta     integer;
  v_forged_furnace   text;
  v_old_divine_cnt   integer := 0;
  v_new_divine_cnt   integer := 0;
  v_backup_time_ok   boolean := false;
  v_backup_lv_ok     boolean := false;
  v_backup_div_ok    boolean := false;
  v_backup_reason    text;
  v_did_backup       boolean := false;
  v_slot             integer;
  v_new_rev          bigint;
  v_schema_ver       integer;

  -- Multi-slot class immutability & envelope integrity locals
  v_active_slot_obj  jsonb;
  v_root_soul        integer;
  v_slot_soul        integer;
  v_root_cls         text;
  v_slot_cls         text;
  v_i                integer;
  v_prev_slot_obj    jsonb;
  v_inc_slot_obj     jsonb;
  v_prev_uid         text;
  v_inc_uid          text;
  v_prev_soul        integer;
  v_inc_soul         integer;
  v_prev_cls         text;
  v_inc_cls          text;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'SESSION_REPLACED', 'message', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_session_token IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  SELECT uas.session_token
    INTO v_active_token
    FROM public.user_active_sessions uas
   WHERE uas.user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR v_active_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR jsonb_typeof(p_payload->'P') <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'Dữ liệu lưu không hợp lệ.');
  END IF;

  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND OR v_row.session_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'SESSION_REPLACED',
      'message', 'Tài khoản đã được đăng nhập ở thiết bị khác'
    );
  END IF;

  IF p_expected_revision IS NULL OR v_row.save_revision <> p_expected_revision THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'REVISION_CONFLICT',
      'server_revision', v_row.save_revision,
      'server_payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END,
      'last_cloud_save_at', v_row.last_cloud_save_at
    );
  END IF;

  v_elapsed_sec := CASE
    WHEN v_row.last_cloud_save_at IS NULL THEN 999999
    ELSE GREATEST(0, EXTRACT(EPOCH FROM (now() - v_row.last_cloud_save_at)))
  END;

  v_is_trade_sync := v_reason IN (
    'trade_pre_sync',
    'trade_offer_sync',
    'trade_lock_sync',
    'trade_confirm_sync',
    'slot_switch',
    'switch_slot',
    'new_character',
    'delete_slot'
  );

  IF NOT COALESCE(p_is_milestone, false) AND v_elapsed_sec < 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(20 - v_elapsed_sec)::integer);
  ELSIF COALESCE(p_is_milestone, false) AND NOT v_is_trade_sync AND v_elapsed_sec < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(2 - v_elapsed_sec)::integer);
  ELSIF v_is_trade_sync AND v_elapsed_sec < 0.35 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', 1);
  END IF;

  v_old_slot := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_row.save_payload->>'activeSlot', '')::integer,
    NULLIF(v_row.save_payload->>'activeSlotIndex', '')::integer,
    0
  )));
  v_new_slot := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(p_payload->>'activeSlot', '')::integer,
    NULLIF(p_payload->>'activeSlotIndex', '')::integer,
    v_old_slot
  )));

  -- GUARD 1: Active slot envelope consistency check (blocks nullified slots[activeSlot].P or mismatched root/slot class)
  IF jsonb_typeof(p_payload->'slots') = 'array' AND jsonb_array_length(p_payload->'slots') > v_new_slot THEN
    v_active_slot_obj := (p_payload->'slots')->v_new_slot;
    IF v_active_slot_obj IS NULL OR jsonb_typeof(v_active_slot_obj) <> 'object' OR jsonb_typeof(v_active_slot_obj->'P') <> 'object' THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'SLOT_ENVELOPE_CORRUPT', 'high', jsonb_build_object('active_slot', v_new_slot, 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SLOT_PAYLOAD_MISMATCH', 'error', 'Dữ liệu ô nhân vật đang chọn bị thiếu hoặc không hợp lệ.');
    END IF;

    v_root_soul := COALESCE(NULLIF(p_payload->>'soulIdx', '')::integer, NULLIF(p_payload->'P'->>'soulIdx', '')::integer);
    v_slot_soul := COALESCE(NULLIF(v_active_slot_obj->>'soulIdx', '')::integer, NULLIF(v_active_slot_obj->'P'->>'soulIdx', '')::integer);
    v_root_cls  := NULLIF(btrim(COALESCE(p_payload->>'classId', p_payload->'P'->>'classId', p_payload->'P'->>'factionId', '')), '');
    v_slot_cls  := NULLIF(btrim(COALESCE(v_active_slot_obj->>'classId', v_active_slot_obj->'P'->>'classId', v_active_slot_obj->'P'->>'factionId', '')), '');

    IF (v_root_soul IS NOT NULL AND v_slot_soul IS NOT NULL AND v_root_soul <> v_slot_soul)
       OR (v_root_cls IS NOT NULL AND v_slot_cls IS NOT NULL AND v_root_cls <> v_slot_cls) THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'SLOT_ROOT_CLASS_MISMATCH', 'critical', jsonb_build_object(
        'active_slot', v_new_slot, 'root_soul', v_root_soul, 'slot_soul', v_slot_soul,
        'root_cls', v_root_cls, 'slot_cls', v_slot_cls, 'reason', v_reason
      ));
      RETURN jsonb_build_object('ok', false, 'code', 'SLOT_PAYLOAD_MISMATCH', 'error', 'Phát hiện xung đột môn phái giữa dữ liệu gốc và ô nhân vật.');
    END IF;
  END IF;

  -- GUARD 2: Server-authoritative immutable classId / soulIdx & characterUid protection across ALL 3 slots
  IF v_row.save_payload IS NOT NULL AND v_row.save_payload <> '{}'::jsonb THEN
    FOR v_i IN 0..2 LOOP
      v_prev_slot_obj := NULL;
      IF jsonb_typeof(v_row.save_payload->'slots') = 'array'
         AND jsonb_array_length(v_row.save_payload->'slots') > v_i
         AND jsonb_typeof((v_row.save_payload->'slots')->v_i->'P') = 'object' THEN
        v_prev_slot_obj := (v_row.save_payload->'slots')->v_i;
      ELSIF v_i = v_old_slot AND jsonb_typeof(v_row.save_payload->'P') = 'object' THEN
        v_prev_slot_obj := v_row.save_payload;
      END IF;

      v_inc_slot_obj := NULL;
      IF jsonb_typeof(p_payload->'slots') = 'array'
         AND jsonb_array_length(p_payload->'slots') > v_i
         AND jsonb_typeof((p_payload->'slots')->v_i->'P') = 'object' THEN
        v_inc_slot_obj := (p_payload->'slots')->v_i;
      ELSIF v_i = v_new_slot AND jsonb_typeof(p_payload->'P') = 'object' THEN
        v_inc_slot_obj := p_payload;
      END IF;

      IF v_prev_slot_obj IS NOT NULL AND v_inc_slot_obj IS NOT NULL THEN
        v_prev_uid  := NULLIF(btrim(COALESCE(v_prev_slot_obj->>'characterUid', v_prev_slot_obj->'P'->>'characterUid', '')), '');
        v_inc_uid   := NULLIF(btrim(COALESCE(v_inc_slot_obj->>'characterUid',  v_inc_slot_obj->'P'->>'characterUid',  '')), '');
        v_prev_soul := COALESCE(NULLIF(v_prev_slot_obj->>'soulIdx', '')::integer, NULLIF(v_prev_slot_obj->'P'->>'soulIdx', '')::integer);
        v_inc_soul  := COALESCE(NULLIF(v_inc_slot_obj->>'soulIdx',  '')::integer, NULLIF(v_inc_slot_obj->'P'->>'soulIdx',  '')::integer);
        v_prev_cls  := NULLIF(btrim(COALESCE(
          v_prev_slot_obj->>'originalClassId',
          v_prev_slot_obj->>'classId',
          v_prev_slot_obj->'P'->>'originalClassId',
          v_prev_slot_obj->'P'->>'classId',
          v_prev_slot_obj->'P'->>'factionId',
          ''
        )), '');
        v_inc_cls   := NULLIF(btrim(COALESCE(
          v_inc_slot_obj->>'classId',
          v_inc_slot_obj->'P'->>'classId',
          v_inc_slot_obj->'P'->>'factionId',
          ''
        )), '');

        -- Forbid silently replacing an occupied slot with a different characterUid
        IF v_prev_uid IS NOT NULL AND v_inc_uid IS NOT NULL AND v_prev_uid <> v_inc_uid THEN
          INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
          VALUES (v_uid, 'SLOT_UID_OVERWRITE_BLOCKED', 'critical', jsonb_build_object(
            'slot', v_i, 'prev_uid', v_prev_uid, 'inc_uid', v_inc_uid, 'reason', v_reason
          ));
          RETURN jsonb_build_object(
            'ok', false,
            'code', 'CLASS_IMMUTABLE_VIOLATION',
            'error', 'Ô nhân vật đã có người — không thể ghi đè nhân vật khác vào cùng Slot!',
            'slot', v_i
          );
        END IF;

        -- Forbid mutating classId or soulIdx of an existing character
        IF (v_prev_uid IS NOT NULL AND v_inc_uid IS NOT NULL AND v_prev_uid = v_inc_uid)
           OR (v_reason <> 'new_character' AND (v_prev_uid IS NULL OR v_inc_uid IS NULL)) THEN
          IF (v_prev_soul IS NOT NULL AND v_inc_soul IS NOT NULL AND v_prev_soul <> v_inc_soul)
             OR (v_prev_cls IS NOT NULL AND v_inc_cls IS NOT NULL AND v_prev_cls <> v_inc_cls) THEN
            INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
            VALUES (v_uid, 'SLOT_CLASS_OVERWRITE_BLOCKED', 'critical', jsonb_build_object(
              'slot', v_i, 'prev_uid', v_prev_uid, 'inc_uid', v_inc_uid,
              'prev_soul', v_prev_soul, 'inc_soul', v_inc_soul,
              'prev_class', v_prev_cls, 'inc_class', v_inc_cls,
              'reason', v_reason
            ));
            RETURN jsonb_build_object(
              'ok', false,
              'code', 'CLASS_IMMUTABLE_VIOLATION',
              'error', 'Môn phái nhân vật là bất biến — máy chủ đã chặn ghi đè trái phép giữa các Slot!',
              'slot', v_i,
              'expected_soul_idx', v_prev_soul,
              'expected_class_id', v_prev_cls
            );
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_old_p := '{}'::jsonb;
  v_has_old_slot := false;
  IF v_row.save_payload IS NOT NULL AND v_row.save_payload <> '{}'::jsonb THEN
    IF jsonb_typeof(v_row.save_payload->'slots') = 'array' AND jsonb_array_length(v_row.save_payload->'slots') > v_new_slot THEN
      IF jsonb_typeof((v_row.save_payload->'slots')->v_new_slot->'P') = 'object' THEN
        v_old_p := (v_row.save_payload->'slots')->v_new_slot->'P';
        v_has_old_slot := true;
      ELSIF jsonb_typeof((v_row.save_payload->'slots')->v_new_slot->'data'->'P') = 'object' THEN
        v_old_p := (v_row.save_payload->'slots')->v_new_slot->'data'->'P';
        v_has_old_slot := true;
      END IF;
    END IF;
    IF NOT v_has_old_slot AND v_new_slot = v_old_slot AND jsonb_typeof(v_row.save_payload->'P') = 'object' THEN
      v_old_p := v_row.save_payload->'P';
      v_has_old_slot := true;
    END IF;
  END IF;

  v_new_p       := p_payload->'P';
  v_old_gold    := COALESCE(NULLIF(v_old_p->>'gold', '')::bigint, 0);
  v_new_gold    := COALESCE(NULLIF(v_new_p->>'gold', '')::bigint, 0);
  v_old_lv      := COALESCE(NULLIF(v_old_p->>'lv', '')::integer, 1);
  v_new_lv      := COALESCE(NULLIF(v_new_p->>'lv', '')::integer, 1);
  v_new_crystal := COALESCE(NULLIF(v_new_p->>'spiritCrystal', '')::bigint, 0);
  v_new_hp      := COALESCE(NULLIF(v_new_p->>'hp', '')::numeric, 1);
  v_new_mp      := COALESCE(NULLIF(v_new_p->>'mp', '')::numeric, 0);
  v_bag_len     := CASE WHEN jsonb_typeof(v_new_p->'bag') = 'array' THEN jsonb_array_length(v_new_p->'bag') ELSE 0 END;

  IF v_new_gold < 0 OR v_new_crystal < 0 OR v_new_hp < 0 OR v_new_mp < 0 OR v_new_lv < 1 OR v_new_lv > 108 OR v_bag_len > 125 THEN
    INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
    VALUES (v_uid, 'INVALID_BOUNDS', 'high', jsonb_build_object('gold', v_new_gold, 'crystal', v_new_crystal, 'lv', v_new_lv, 'bag_len', v_bag_len, 'slot', v_new_slot, 'reason', v_reason));
    RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Dữ liệu nhân vật vượt ngưỡng hợp lệ.');
  END IF;

  IF v_has_old_slot AND v_old_p <> '{}'::jsonb THEN
    v_elapsed_min    := GREATEST(1, LEAST(1440, v_elapsed_sec / 60.0));
    v_max_gold_delta := GREATEST(250000, FLOOR(v_elapsed_min * 60000)::bigint);
    v_max_lv_delta   := GREATEST(18, CEIL(v_elapsed_min * 4)::integer);

    IF (v_new_gold - v_old_gold) > v_max_gold_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'GOLD_SPIKE', 'high', jsonb_build_object('slot', v_new_slot, 'old_gold', v_old_gold, 'new_gold', v_new_gold, 'delta', v_new_gold - v_old_gold, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Biến động Linh Thạch bất thường.');
    END IF;

    IF (v_new_lv - v_old_lv) > v_max_lv_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'LEVEL_JUMP', 'high', jsonb_build_object('slot', v_new_slot, 'old_lv', v_old_lv, 'new_lv', v_new_lv, 'delta', v_new_lv - v_old_lv, 'elapsed_sec', round(v_elapsed_sec, 1), 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Bước nhảy Cảnh Giới bất thường.');
    END IF;
  ELSIF v_row.save_payload <> '{}'::jsonb THEN
    IF v_new_gold > 250000 THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'GOLD_SPIKE', 'high', jsonb_build_object('slot', v_new_slot, 'old_gold', 0, 'new_gold', v_new_gold, 'delta', v_new_gold, 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Biến động Linh Thạch bất thường.');
    END IF;
    IF v_new_lv > 20 THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'LEVEL_JUMP', 'high', jsonb_build_object('slot', v_new_slot, 'old_lv', 1, 'new_lv', v_new_lv, 'delta', v_new_lv - 1, 'reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Bước nhảy Cảnh Giới bất thường.');
    END IF;
  END IF;

  IF to_regclass('public.world_global_registry') IS NOT NULL AND jsonb_typeof(v_new_p->'bag') = 'array' THEN
    SELECT r.item_id
      INTO v_forged_furnace
      FROM jsonb_array_elements(v_new_p->'bag') AS elem
      JOIN public.world_global_registry r
        ON r.category = 'divine_pool_furnaces'
       AND r.item_id = COALESCE(elem->>'furnaceId', elem->>'id')
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true
       AND r.owner_account_id IS NOT NULL
       AND r.owner_account_id <> v_uid
     LIMIT 1;

    IF v_forged_furnace IS NOT NULL THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'DIVINE_OWNERSHIP_FORGERY', 'critical', jsonb_build_object('item_id', v_forged_furnace));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Vật phẩm Cấp Thần không khớp sổ Thiên Đạo.');
    END IF;
  END IF;

  v_clean_payload := p_payload;
  v_clean_name := public.sanitize_game_text(COALESCE(v_new_p->>'name', 'Tu Sĩ'), 40);
  IF v_clean_name = '' THEN v_clean_name := 'Tu Sĩ'; END IF;
  v_clean_payload := jsonb_set(v_clean_payload, '{P,name}', to_jsonb(v_clean_name), true);
  IF jsonb_typeof(v_clean_payload->'slots') = 'array'
     AND jsonb_array_length(v_clean_payload->'slots') > v_new_slot
     AND jsonb_typeof((v_clean_payload->'slots')->v_new_slot->'P') = 'object' THEN
    v_clean_payload := jsonb_set(v_clean_payload, ARRAY['slots', v_new_slot::text, 'P', 'name'], to_jsonb(v_clean_name), true);
  END IF;

  IF jsonb_typeof(v_new_p->'sect') = 'object' AND (v_new_p->'sect'->>'name') IS NOT NULL THEN
    v_clean_sect := public.sanitize_game_text(v_new_p->'sect'->>'name', 48);
    IF v_clean_sect <> '' THEN
      v_clean_payload := jsonb_set(v_clean_payload, '{P,sect,name}', to_jsonb(v_clean_sect), true);
    END IF;
  END IF;

  IF jsonb_typeof(v_old_p->'bag') = 'array' THEN
    SELECT count(*)::integer INTO v_old_divine_cnt
      FROM jsonb_array_elements(v_old_p->'bag') AS elem
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true;
  END IF;
  IF jsonb_typeof(v_new_p->'bag') = 'array' THEN
    SELECT count(*)::integer INTO v_new_divine_cnt
      FROM jsonb_array_elements(v_new_p->'bag') AS elem
     WHERE COALESCE((elem->>'isDivineUnique')::boolean, false) = true;
  END IF;

  v_backup_time_ok := (v_row.last_backup_at IS NULL OR (now() - v_row.last_backup_at) >= interval '15 minutes');
  v_backup_lv_ok   := (v_has_old_slot AND v_old_p <> '{}'::jsonb AND v_new_lv > v_old_lv);
  v_backup_div_ok  := (v_has_old_slot AND v_old_p <> '{}'::jsonb AND v_new_divine_cnt > v_old_divine_cnt);

  IF v_row.save_payload <> '{}'::jsonb AND (v_backup_time_ok OR v_backup_lv_ok OR v_backup_div_ok) THEN
    v_backup_reason := CASE
      WHEN v_backup_div_ok THEN 'divine_drop'
      WHEN v_backup_lv_ok  THEN 'breakthrough'
      ELSE 'periodic'
    END;
    v_slot := ((v_row.save_revision - 1) % 3)::integer + 1;
    INSERT INTO public.player_save_backups (user_id, slot_index, save_revision, schema_version, reason, payload, created_at)
    VALUES (v_uid, v_slot, v_row.save_revision, COALESCE(v_row.schema_version, 20), v_backup_reason, v_row.save_payload, now())
    ON CONFLICT (user_id, slot_index) DO UPDATE
      SET save_revision  = EXCLUDED.save_revision,
          schema_version = EXCLUDED.schema_version,
          reason         = EXCLUDED.reason,
          payload        = EXCLUDED.payload,
          created_at     = EXCLUDED.created_at;
    v_did_backup := true;
  END IF;

  v_new_rev    := v_row.save_revision + 1;
  v_schema_ver := GREATEST(1, COALESCE(NULLIF(v_clean_payload->>'v', '')::integer, 20));

  UPDATE public.game_saves
     SET character_name     = v_clean_name,
         soul_idx           = COALESCE(NULLIF(v_new_p->>'soulIdx', '')::integer, NULLIF(v_clean_payload->>'soulIdx', '')::integer, soul_idx),
         level              = v_new_lv,
         gold               = v_new_gold,
         spirit_crystal     = v_new_crystal,
         save_version       = v_schema_ver,
         save_payload       = v_clean_payload,
         save_revision      = v_new_rev,
         schema_version     = v_schema_ver,
         last_cloud_save_at = now(),
         last_backup_at     = CASE WHEN v_did_backup THEN now() ELSE last_backup_at END,
         updated_at         = now()
   WHERE user_id = v_uid;

  UPDATE public.user_active_sessions
     SET last_seen_at = now()
   WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'active_slot', v_new_slot,
    'last_cloud_save_at', now(),
    'backed_up', v_did_backup
  );
END;
$$;
