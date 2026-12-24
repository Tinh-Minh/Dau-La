-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 003: REALTIME WORLD CHAT PUBLICATION +
-- SERVER-SIDE 3-CHARACTER-SLOT LIMIT & SLOT-AWARE SANITY CHECKS
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- ============================================================================

BEGIN;

-- 1. Enable Supabase Realtime postgres_changes (INSERT) on public.world_chat_messages
DO $$
BEGIN
  IF to_regclass('public.world_chat_messages') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.world_chat_messages REPLICA IDENTITY DEFAULT';
    EXECUTE 'GRANT SELECT ON TABLE public.world_chat_messages TO anon, authenticated';

    DROP POLICY IF EXISTS world_chat_public_read ON public.world_chat_messages;
    CREATE POLICY world_chat_public_read ON public.world_chat_messages
      FOR SELECT TO anon, authenticated
      USING (true);

    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
      IF NOT EXISTS (
        SELECT 1
          FROM pg_publication_tables
         WHERE pubname = 'supabase_realtime'
           AND schemaname = 'public'
           AND tablename = 'world_chat_messages'
      ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.world_chat_messages;
      END IF;
    END IF;
  END IF;
END $$;

-- 2. Upgrade smart_save_player: enforce hard MAX 3 character slots on server &
--    perform slot-aware gold/level sanity delta checks so switching between Slot 1..3
--    never triggers false-positive LEVEL_JUMP / GOLD_SPIKE flags.
CREATE OR REPLACE FUNCTION public.smart_save_player(
  p_session_token     uuid,
  p_expected_revision bigint,
  p_is_milestone      boolean DEFAULT false,
  p_milestone_reason  text    DEFAULT 'periodic',
  p_payload           jsonb   DEFAULT '{}'::jsonb,
  p_token             text    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid            text;
  v_row            public.game_saves%ROWTYPE;
  v_elapsed_sec    numeric;
  v_elapsed_min    numeric;
  v_active_slot    integer := 0;
  v_old_slot_obj   jsonb;
  v_old_p          jsonb;
  v_new_p          jsonb;
  v_old_gold       bigint;
  v_new_gold       bigint;
  v_old_lv         integer;
  v_new_lv         integer;
  v_new_crystal    bigint;
  v_new_hp         numeric;
  v_new_mp         numeric;
  v_bag_len        integer;
  v_reason         text := public.sanitize_game_text(COALESCE(p_milestone_reason, 'periodic'), 48);
  v_clean_payload  jsonb;
  v_clean_name     text;
  v_clean_sect     text;
  v_max_gold_delta bigint;
  v_max_lv_delta   integer;
  v_forged_furnace text;
  v_old_divine_cnt integer := 0;
  v_new_divine_cnt integer := 0;
  v_backup_time_ok boolean := false;
  v_backup_lv_ok   boolean := false;
  v_backup_div_ok  boolean := false;
  v_backup_reason  text;
  v_did_backup     boolean := false;
  v_slot           integer;
  v_new_rev        bigint;
  v_schema_ver     integer;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR jsonb_typeof(p_payload->'P') <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'Dữ liệu lưu không hợp lệ.');
  END IF;

  -- Enforce hard maximum of 3 character slots per account on the server
  IF p_payload ? 'slots' THEN
    IF jsonb_typeof(p_payload->'slots') <> 'array' OR jsonb_array_length(p_payload->'slots') > 3 THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'SLOT_LIMIT_EXCEEDED', 'high', jsonb_build_object('reason', v_reason));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Vượt quá giới hạn tối đa 3 nhân vật mỗi tài khoản.');
    END IF;
  END IF;

  IF p_payload ? 'activeSlot' THEN
    v_active_slot := COALESCE(NULLIF(p_payload->>'activeSlot', '')::integer, 0);
    IF v_active_slot < 0 OR v_active_slot > 2 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Chỉ số slot nhân vật không hợp lệ (chỉ 0..2).');
    END IF;
  END IF;

  SELECT * INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_REPLACED', 'error', 'Chưa khởi tạo phiên Cloud.');
  END IF;

  IF v_row.session_token IS NULL OR p_session_token IS NULL OR v_row.session_token <> p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SESSION_REPLACED',
      'error', 'Tài khoản vừa đăng nhập ở thiết bị khác — Phiên hiện tại đã tạm dừng để bảo vệ dữ liệu.'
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

  IF NOT COALESCE(p_is_milestone, false) AND v_elapsed_sec < 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(20 - v_elapsed_sec)::integer);
  ELSIF COALESCE(p_is_milestone, false) AND v_elapsed_sec < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(2 - v_elapsed_sec)::integer);
  END IF;

  -- Resolve previous character state for the SAME slot (supports 3-slot switching cleanly)
  IF jsonb_typeof(v_row.save_payload->'slots') = 'array'
     AND jsonb_array_length(v_row.save_payload->'slots') > v_active_slot
     AND jsonb_typeof((v_row.save_payload->'slots')->v_active_slot) = 'object' THEN
    v_old_slot_obj := (v_row.save_payload->'slots')->v_active_slot;
    v_old_p := COALESCE(v_old_slot_obj->'P', '{}'::jsonb);
  ELSIF v_active_slot = 0 THEN
    v_old_p := COALESCE(v_row.save_payload->'P', '{}'::jsonb);
  ELSE
    v_old_p := '{}'::jsonb;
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
    VALUES (
      v_uid,
      'INVALID_BOUNDS',
      'high',
      jsonb_build_object('gold', v_new_gold, 'crystal', v_new_crystal, 'lv', v_new_lv, 'bag_len', v_bag_len, 'slot', v_active_slot, 'reason', v_reason)
    );
    RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Dữ liệu nhân vật vượt ngưỡng hợp lệ.');
  END IF;

  IF v_old_p <> '{}'::jsonb THEN
    v_elapsed_min    := GREATEST(1, LEAST(1440, v_elapsed_sec / 60.0));
    v_max_gold_delta := GREATEST(250000, FLOOR(v_elapsed_min * 60000)::bigint);
    v_max_lv_delta   := GREATEST(18, CEIL(v_elapsed_min * 4)::integer);

    IF (v_new_gold - v_old_gold) > v_max_gold_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'GOLD_SPIKE', 'high', jsonb_build_object('slot', v_active_slot, 'old_gold', v_old_gold, 'new_gold', v_new_gold, 'delta', v_new_gold - v_old_gold));
      RETURN jsonb_build_object('ok', false, 'code', 'SANITY_REJECTED', 'error', 'Biến động Linh Thạch bất thường.');
    END IF;

    IF (v_new_lv - v_old_lv) > v_max_lv_delta THEN
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (v_uid, 'LEVEL_JUMP', 'high', jsonb_build_object('slot', v_active_slot, 'old_lv', v_old_lv, 'new_lv', v_new_lv, 'delta', v_new_lv - v_old_lv));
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

  IF jsonb_typeof(v_new_p->'sect') = 'object' AND (v_new_p->'sect'->>'name') IS NOT NULL THEN
    v_clean_sect := public.sanitize_game_text(v_new_p->'sect'->>'name', 48);
    IF v_clean_sect <> '' THEN
      v_clean_payload := jsonb_set(v_clean_payload, '{P,sect,name}', to_jsonb(v_clean_sect), true);
    END IF;
  END IF;

  -- Server-verified 3-slot rotating backup snapshot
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
  v_backup_lv_ok   := (v_old_p <> '{}'::jsonb AND v_new_lv > v_old_lv);
  v_backup_div_ok  := (v_old_p <> '{}'::jsonb AND v_new_divine_cnt > v_old_divine_cnt);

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
         soul_idx           = COALESCE(NULLIF(v_new_p->>'soulIdx', '')::integer, soul_idx),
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

  RETURN jsonb_build_object(
    'ok', true,
    'save_revision', v_new_rev,
    'last_cloud_save_at', now(),
    'backed_up', v_did_backup
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.smart_save_player(uuid, bigint, boolean, text, jsonb, text) TO anon, authenticated;

COMMIT;

