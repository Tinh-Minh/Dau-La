-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 018: MULTI-SLOT SAVE SANITY & ATOMIC TRADE FIX
--
-- Strictly additive & idempotent (ZERO destructive DDL/DML statements).
-- Fixes all 5 forensic root causes verified on live DB (`Thiên Kiếm Đế` + `Minh`):
--   1. `smart_save_player` now compares gold/level deltas against the SAME
--      character slot (`slots[new_slot].P`) instead of comparing Slot 0 (Lv.92)
--      against Slot 1 (Lv.12), eliminating false `GOLD_SPIKE` / `LEVEL_JUMP`
--      rejections when switching character slots! Also allows `trade_*_sync`
--      forced flushes with a 0.5s window so Lock->Confirm never hits 2s throttle.
--   2. `trade_sessions` gains `slot_a_explicit` / `slot_b_explicit` flags and
--      explicit-slot RPCs (`rpc_trade_*_v2`) + updated legacy RPCs so the exact
--      active character slot (`p_slot_index`) takes strict priority over stale
--      `save_payload->>'activeSlot'`.
--   3. Raises trade bag capacity check from legacy hardcoded `48` to canonical
--      `125` (`MAX_BAG = 125`, matching `js/config/items.js` & `smart_save_player`).
--   4. Hardens `app_private.extract_trade_items_from_bag`: matches exact `uid`
--      first, then safely falls back to `(id/itemId + base name without +enh + enh)`
--      and stackable `(id/itemId + qty)` for legacy items that lack `uid` in DB.
--   5. Writes updated `bag` & `gold` strictly to the traded slot (`slots[slot].P`)
--      and mirrors root `P` + top-level `gold` only when `slot` is the activeSlot.
-- ============================================================================

ALTER TABLE public.trade_sessions
  ADD COLUMN IF NOT EXISTS slot_a integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS slot_b integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS slot_a_explicit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS slot_b_explicit boolean NOT NULL DEFAULT false;

-- Helper A: Strip trailing enhancement / stack suffixes (" +12", " ×10") for clean base-name comparison
CREATE OR REPLACE FUNCTION app_private.strip_item_enhance_suffix(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(btrim(regexp_replace(COALESCE(p_name, ''), '\s*(\+\d+|×\d+|x\d+)\s*$', '', 'gi')));
$$;

REVOKE ALL ON FUNCTION app_private.strip_item_enhance_suffix(text) FROM PUBLIC, anon, authenticated;

-- Helper B: Resolve player object, path, bag_key, and gold_key for a specific character slot (0..2)
CREATE OR REPLACE FUNCTION app_private.resolve_save_slot_player(
  p_payload jsonb,
  p_slot    integer
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_pay      jsonb := COALESCE(p_payload, '{}'::jsonb);
  v_slot     integer := GREATEST(0, LEAST(2, COALESCE(p_slot, 0)));
  v_path     text := 'root';
  v_p        jsonb := '{}'::jsonb;
  v_bag_key  text := 'bag';
  v_gold_key text := 'gold';
BEGIN
  IF jsonb_typeof(v_pay->'slots') = 'array' AND jsonb_array_length(v_pay->'slots') > v_slot THEN
    IF jsonb_typeof((v_pay->'slots')->v_slot->'P') = 'object' THEN
      v_path := 'slots_p';
      v_p := (v_pay->'slots')->v_slot->'P';
    ELSIF jsonb_typeof((v_pay->'slots')->v_slot->'data'->'P') = 'object' THEN
      v_path := 'slots_data_p';
      v_p := (v_pay->'slots')->v_slot->'data'->'P';
    ELSE
      v_path := 'root';
      v_p := COALESCE(v_pay->'P', '{}'::jsonb);
    END IF;
  ELSE
    v_path := 'root';
    v_p := COALESCE(v_pay->'P', '{}'::jsonb);
  END IF;

  IF NOT (v_p ? 'bag') AND (v_p ? 'inventory') THEN v_bag_key := 'inventory'; END IF;
  IF NOT (v_p ? 'gold') AND (v_p ? 'linhThach') THEN v_gold_key := 'linhThach'; END IF;

  RETURN jsonb_build_object(
    'slot', v_slot,
    'path', v_path,
    'bag_key', v_bag_key,
    'gold_key', v_gold_key,
    'player', v_p
  );
END;
$$;

REVOKE ALL ON FUNCTION app_private.resolve_save_slot_player(jsonb, integer) FROM PUBLIC, anon, authenticated;

-- Helper C: Write updated player object back to exact slot path (only mirroring root `P` if slot == activeSlot)
CREATE OR REPLACE FUNCTION app_private.write_save_slot_player(
  p_payload jsonb,
  p_slot    integer,
  p_path    text,
  p_player  jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_pay         jsonb := COALESCE(p_payload, '{}'::jsonb);
  v_slot        integer := GREATEST(0, LEAST(2, COALESCE(p_slot, 0)));
  v_active_slot integer := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_pay->>'activeSlot', '')::integer,
    NULLIF(v_pay->>'activeSlotIndex', '')::integer,
    v_slot
  )));
BEGIN
  IF p_path = 'slots_p' THEN
    v_pay := jsonb_set(v_pay, ARRAY['slots', v_slot::text, 'P'], p_player, true);
  ELSIF p_path = 'slots_data_p' THEN
    v_pay := jsonb_set(v_pay, ARRAY['slots', v_slot::text, 'data', 'P'], p_player, true);
  END IF;

  IF p_path = 'root' OR v_slot = v_active_slot THEN
    v_pay := jsonb_set(v_pay, '{P}', p_player, true);
  END IF;

  RETURN v_pay;
END;
$$;

REVOKE ALL ON FUNCTION app_private.write_save_slot_player(jsonb, integer, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Helper D: Hardened item extraction (exact UID first -> safe legacy fallback by id/itemId + stripped base name + enhance)
CREATE OR REPLACE FUNCTION app_private.extract_trade_items_from_bag(
  p_bag         jsonb,
  p_offer_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_bag           jsonb := CASE WHEN jsonb_typeof(p_bag) = 'array' THEN p_bag ELSE '[]'::jsonb END;
  v_offers        jsonb := CASE WHEN jsonb_typeof(p_offer_items) = 'array' THEN p_offer_items ELSE '[]'::jsonb END;
  v_taken         jsonb := '[]'::jsonb;
  v_rem           jsonb;
  v_req           jsonb;
  v_item          jsonb;
  v_req_uid       text;
  v_req_item_id   text;
  v_req_name      text;
  v_req_base_name text;
  v_req_enh       integer;
  v_req_slot_idx  integer;
  v_req_stackable boolean;
  v_req_qty       integer;
  v_need_qty      integer;
  v_matched_any   boolean;
  v_item_uid      text;
  v_item_id       text;
  v_item_name     text;
  v_item_base     text;
  v_item_enh      integer;
  v_stack         integer;
  v_take_now      integer;
  v_updated_item  jsonb;
  v_taken_piece   jsonb;
  v_has_exact_uid boolean;
  v_slot_matches  boolean;
  v_i             integer;
  v_j             integer;
BEGIN
  IF jsonb_array_length(v_offers) > 8 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOO_MANY_ITEMS', 'error', 'Mỗi lần giao dịch tối đa 8 vật phẩm.');
  END IF;

  FOR v_i IN 0..(jsonb_array_length(v_offers) - 1) LOOP
    v_req := v_offers->v_i;
    v_req_uid := btrim(COALESCE(v_req->>'itemUid', v_req->>'uid', ''));
    v_req_item_id := btrim(COALESCE(v_req->>'itemId', v_req->>'id', ''));
    v_req_name := btrim(COALESCE(v_req->>'name', v_req->>'n', v_req_item_id, 'Vật phẩm'));
    v_req_base_name := app_private.strip_item_enhance_suffix(v_req_name);
    v_req_enh := COALESCE(NULLIF(v_req->>'enhance', '')::integer, NULLIF(v_req->>'enh', '')::integer, -1);
    v_req_slot_idx := COALESCE(NULLIF(v_req->>'slotIndex', '')::integer, -1);
    v_req_stackable := COALESCE((v_req->>'isStackable')::boolean, false);
    v_req_qty := GREATEST(1, COALESCE(NULLIF(v_req->>'qty', '')::integer, NULLIF(v_req->>'stack', '')::integer, NULLIF(v_req->>'count', '')::integer, 1));

    IF v_req_uid = '' AND v_req_item_id = '' AND v_req_base_name = '' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ITEM', 'error', format('Vật phẩm [%s] không hợp lệ.', v_req_name));
    END IF;

    -- Pass A check: does any bag item carry exact `uid = v_req_uid`?
    v_has_exact_uid := false;
    IF v_req_uid <> '' THEN
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        IF btrim(COALESCE(v_bag->v_j->>'uid', '')) = v_req_uid THEN
          v_has_exact_uid := true;
          EXIT;
        END IF;
      END LOOP;
    END IF;

    v_need_qty := v_req_qty;
    v_matched_any := false;
    v_rem := '[]'::jsonb;

    -- Pass A: Exact UID match
    IF v_has_exact_uid THEN
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        v_item := v_bag->v_j;
        IF v_need_qty > 0 AND btrim(COALESCE(v_item->>'uid', '')) = v_req_uid THEN
          IF COALESCE((v_item->>'isDivineUnique')::boolean, false)
             OR COALESCE((v_item->>'bound')::boolean, false)
             OR COALESCE((v_item->>'locked')::boolean, false)
             OR COALESCE((v_item->>'equipped')::boolean, false) THEN
            RETURN jsonb_build_object('ok', false, 'code', 'ITEM_BOUND', 'error', format('Vật phẩm [%s] đang khóa, đang mặc hoặc Độc Nhất — không thể giao dịch!', v_req_name));
          END IF;

          v_stack := GREATEST(1, COALESCE(
            NULLIF(v_item->>'stack', '')::integer,
            NULLIF(v_item->>'qty', '')::integer,
            NULLIF(v_item->>'count', '')::integer,
            1
          ));
          v_matched_any := true;
          v_take_now := LEAST(v_stack, v_need_qty);
          v_need_qty := v_need_qty - v_take_now;

          v_taken_piece := v_item;
          IF v_stack > v_take_now THEN
            v_updated_item := jsonb_set(v_item, '{stack}', to_jsonb(v_stack - v_take_now), true);
            IF v_updated_item ? 'qty' THEN v_updated_item := jsonb_set(v_updated_item, '{qty}', to_jsonb(v_stack - v_take_now), true); END IF;
            IF v_updated_item ? 'count' THEN v_updated_item := jsonb_set(v_updated_item, '{count}', to_jsonb(v_stack - v_take_now), true); END IF;
            v_rem := v_rem || jsonb_build_array(v_updated_item);

            v_taken_piece := jsonb_set(v_taken_piece, '{stack}', to_jsonb(v_take_now), true);
            IF v_taken_piece ? 'qty' THEN v_taken_piece := jsonb_set(v_taken_piece, '{qty}', to_jsonb(v_take_now), true); END IF;
            IF v_taken_piece ? 'count' THEN v_taken_piece := jsonb_set(v_taken_piece, '{count}', to_jsonb(v_take_now), true); END IF;
          END IF;
          v_taken := v_taken || jsonb_build_array(v_taken_piece);
        ELSE
          v_rem := v_rem || jsonb_build_array(v_item);
        END IF;
      END LOOP;

    -- Pass B: Stackables & legacy DB items without `uid` (matched by id/itemId + stripped base name + enhance)
    ELSE
      v_slot_matches := false;
      IF NOT v_req_stackable AND v_req_slot_idx >= 0 AND v_req_slot_idx < jsonb_array_length(v_bag) THEN
        v_item := v_bag->v_req_slot_idx;
        v_item_uid := btrim(COALESCE(v_item->>'uid', ''));
        v_item_id := btrim(COALESCE(v_item->>'id', v_item->>'itemId', ''));
        v_item_base := app_private.strip_item_enhance_suffix(COALESCE(v_item->>'n', v_item->>'name', ''));
        v_item_enh := COALESCE(NULLIF(v_item->>'enh', '')::integer, NULLIF(v_item->>'enhance', '')::integer, 0);
        IF (v_item_uid = '' OR v_req_uid = '' OR v_item_uid = v_req_uid)
           AND (
             (v_req_item_id <> '' AND v_item_id = v_req_item_id)
             OR (v_req_base_name <> '' AND v_item_base = v_req_base_name)
           )
           AND (v_req_enh < 0 OR v_item_enh = v_req_enh)
           AND NOT COALESCE((v_item->>'isDivineUnique')::boolean, false)
           AND NOT COALESCE((v_item->>'bound')::boolean, false)
           AND NOT COALESCE((v_item->>'locked')::boolean, false)
           AND NOT COALESCE((v_item->>'equipped')::boolean, false)
        THEN
          v_slot_matches := true;
        END IF;
      END IF;

      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        v_item := v_bag->v_j;
        v_item_uid := btrim(COALESCE(v_item->>'uid', ''));
        v_item_id := btrim(COALESCE(v_item->>'id', v_item->>'itemId', ''));
        v_item_name := btrim(COALESCE(v_item->>'n', v_item->>'name', ''));
        v_item_base := app_private.strip_item_enhance_suffix(v_item_name);
        v_item_enh := COALESCE(NULLIF(v_item->>'enh', '')::integer, NULLIF(v_item->>'enhance', '')::integer, 0);

        -- If exact slotIndex matched a non-stackable item, take that exact index first
        IF v_slot_matches AND v_j <> v_req_slot_idx THEN
          v_rem := v_rem || jsonb_build_array(v_item);
          CONTINUE;
        END IF;

        IF v_need_qty > 0
           AND (v_item_uid = '' OR v_req_uid = '' OR v_item_uid = v_req_uid OR v_req_stackable)
           AND (
             (v_req_item_id <> '' AND v_item_id = v_req_item_id)
             OR (
               v_req_base_name <> ''
               AND v_item_base = v_req_base_name
               AND (v_req_item_id = '' OR v_item_uid = '')
             )
           )
           AND (v_req_enh < 0 OR v_item_enh = v_req_enh)
           AND NOT COALESCE((v_item->>'isDivineUnique')::boolean, false)
           AND NOT COALESCE((v_item->>'bound')::boolean, false)
           AND NOT COALESCE((v_item->>'locked')::boolean, false)
           AND NOT COALESCE((v_item->>'equipped')::boolean, false)
        THEN
          v_stack := GREATEST(1, COALESCE(
            NULLIF(v_item->>'stack', '')::integer,
            NULLIF(v_item->>'qty', '')::integer,
            NULLIF(v_item->>'count', '')::integer,
            1
          ));
          v_matched_any := true;
          v_take_now := LEAST(v_stack, v_need_qty);
          v_need_qty := v_need_qty - v_take_now;

          v_taken_piece := v_item;
          IF v_stack > v_take_now THEN
            v_updated_item := jsonb_set(v_item, '{stack}', to_jsonb(v_stack - v_take_now), true);
            IF v_updated_item ? 'qty' THEN v_updated_item := jsonb_set(v_updated_item, '{qty}', to_jsonb(v_stack - v_take_now), true); END IF;
            IF v_updated_item ? 'count' THEN v_updated_item := jsonb_set(v_updated_item, '{count}', to_jsonb(v_stack - v_take_now), true); END IF;
            v_rem := v_rem || jsonb_build_array(v_updated_item);

            v_taken_piece := jsonb_set(v_taken_piece, '{stack}', to_jsonb(v_take_now), true);
            IF v_taken_piece ? 'qty' THEN v_taken_piece := jsonb_set(v_taken_piece, '{qty}', to_jsonb(v_take_now), true); END IF;
            IF v_taken_piece ? 'count' THEN v_taken_piece := jsonb_set(v_taken_piece, '{count}', to_jsonb(v_take_now), true); END IF;
          END IF;
          v_taken := v_taken || jsonb_build_array(v_taken_piece);
        ELSE
          v_rem := v_rem || jsonb_build_array(v_item);
        END IF;
      END LOOP;
    END IF;

    IF NOT v_matched_any THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'ITEM_NOT_FOUND',
        'itemName', v_req_name,
        'error', format('Vật phẩm [%s] không còn tồn tại trong Bối Bao!', v_req_name)
      );
    END IF;

    IF v_need_qty > 0 THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'INSUFFICIENT_ITEM_QTY',
        'itemName', v_req_name,
        'error', format('Vật phẩm [%s] không đủ số lượng trong Bối Bao (cần %s)!', v_req_name, v_req_qty)
      );
    END IF;

    v_bag := v_rem;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'remaining_bag', v_bag, 'taken_items', v_taken);
END;
$$;

REVOKE ALL ON FUNCTION app_private.extract_trade_items_from_bag(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- FIX 1: `public.smart_save_player` — Multi-Slot Aware Sanity Check!
-- Compares `new_gold`/`new_lv` against the SAME character slot (`slots[new_slot].P`)
-- instead of cross-comparing Slot 0 (Lv.92) against Slot 1 (Lv.12)!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.smart_save_player(
  p_session_token     uuid,
  p_expected_revision bigint,
  p_is_milestone      boolean DEFAULT false,
  p_milestone_reason  text DEFAULT 'periodic'::text,
  p_payload           jsonb DEFAULT '{}'::jsonb,
  p_token             text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid            text;
  v_active_token   uuid;
  v_row            public.game_saves%ROWTYPE;
  v_elapsed_sec    numeric;
  v_elapsed_min    numeric;
  v_old_slot       integer := 0;
  v_new_slot       integer := 0;
  v_old_slot_info  jsonb;
  v_old_p          jsonb;
  v_has_old_slot   boolean := false;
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
  v_is_trade_sync  boolean := false;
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

  v_is_trade_sync := v_reason IN ('trade_pre_sync', 'trade_offer_sync', 'trade_lock_sync', 'trade_confirm_sync', 'slot_switch');

  IF NOT COALESCE(p_is_milestone, false) AND v_elapsed_sec < 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(20 - v_elapsed_sec)::integer);
  ELSIF COALESCE(p_is_milestone, false) AND NOT v_is_trade_sync AND v_elapsed_sec < 2 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', CEIL(2 - v_elapsed_sec)::integer);
  ELSIF v_is_trade_sync AND v_elapsed_sec < 0.35 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_sec', 1);
  END IF;

  -- Resolve SAME-SLOT previous player state so switching Slot 1 (Lv.12) -> Slot 0 (Lv.92)
  -- compares Slot 0 against Slot 0's own history (NEVER false-flagging GOLD_SPIKE / LEVEL_JUMP)!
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
    -- Brand-new character created in a previously empty slot: prevent injecting hacked gold/level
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

-- ============================================================================
-- FIX 2: Unified Slot-Aware Trade Core (`app_private.exec_trade_confirm_core`)
--   - Priority: explicit `p_slot_index` > `trade_sessions.slot_a/b` (when explicit)
--               > `save_payload->>'activeSlot'` > 0
--   - Bag cap = 125 (`MAX_BAG`), NEVER 48!
--   - Writes strictly to the exact traded slot (`slots[slot].P`) & preserves others!
-- ============================================================================
CREATE OR REPLACE FUNCTION app_private.exec_trade_confirm_core(
  p_trade_id   uuid,
  p_token      text,
  p_slot_index integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_s             public.trade_sessions%ROWTYPE;
  v_save_a        public.game_saves%ROWTYPE;
  v_save_b        public.game_saves%ROWTYPE;
  v_pay_a         jsonb;
  v_pay_b         jsonb;
  v_slot_a        integer := 0;
  v_slot_b        integer := 0;
  v_info_a        jsonb;
  v_info_b        jsonb;
  v_path_a        text := 'root';
  v_path_b        text := 'root';
  v_pa            jsonb;
  v_pb            jsonb;
  v_bag_key_a     text := 'bag';
  v_bag_key_b     text := 'bag';
  v_gold_key_a    text := 'gold';
  v_gold_key_b    text := 'gold';
  v_gold_a        bigint;
  v_gold_b        bigint;
  v_ext_a         jsonb;
  v_ext_b         jsonb;
  v_new_bag_a     jsonb;
  v_new_bag_b     jsonb;
  v_new_gold_a    bigint;
  v_new_gold_b    bigint;
  v_active_a      integer;
  v_active_b      integer;
  v_rev_a         bigint;
  v_rev_b         bigint;
  v_first_uid     text;
  v_second_uid    text;
  v_caller_is_a   boolean := false;
  v_caller_slot   integer := NULL;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF p_slot_index IS NOT NULL THEN
    v_caller_slot := GREATEST(0, LEAST(2, p_slot_index));
  END IF;

  SELECT * INTO v_s
    FROM public.trade_sessions
   WHERE trade_id = p_trade_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Phiên giao dịch không tồn tại.');
  END IF;
  IF v_s.status = 'completed' THEN
    RETURN jsonb_build_object('ok', true, 'completed', true, 'already_completed', true, 'session', to_jsonb(v_s));
  END IF;
  IF v_s.status <> 'open' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'error', 'Phiên giao dịch đã bị hủy.');
  END IF;

  IF NOT (v_s.locked_a AND v_s.locked_b) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BOTH_MUST_LOCK', 'error', 'Cả hai bên phải bấm Khóa Giao Dịch trước khi Xác Nhận!');
  END IF;

  IF lower(v_s.user_a) = lower(v_uid) THEN
    v_s.confirmed_a := true;
    v_caller_is_a := true;
    IF v_caller_slot IS NOT NULL THEN
      v_s.slot_a := v_caller_slot;
      v_s.slot_a_explicit := true;
    END IF;
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    v_s.confirmed_b := true;
    v_caller_is_a := false;
    IF v_caller_slot IS NOT NULL THEN
      v_s.slot_b := v_caller_slot;
      v_s.slot_b_explicit := true;
    END IF;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  IF NOT (v_s.confirmed_a AND v_s.confirmed_b) THEN
    UPDATE public.trade_sessions
       SET confirmed_a     = v_s.confirmed_a,
           confirmed_b     = v_s.confirmed_b,
           slot_a          = v_s.slot_a,
           slot_b          = v_s.slot_b,
           slot_a_explicit = v_s.slot_a_explicit,
           slot_b_explicit = v_s.slot_b_explicit,
           updated_at      = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', true, 'completed', false, 'waiting_partner', true, 'session', to_jsonb(v_s));
  END IF;

  -- Deterministic lock order prevents deadlocks under concurrent trades!
  IF v_s.user_a < v_s.user_b THEN
    v_first_uid := v_s.user_a; v_second_uid := v_s.user_b;
  ELSE
    v_first_uid := v_s.user_b; v_second_uid := v_s.user_a;
  END IF;

  PERFORM 1 FROM public.game_saves WHERE user_id = v_first_uid FOR UPDATE;
  PERFORM 1 FROM public.game_saves WHERE user_id = v_second_uid FOR UPDATE;

  SELECT * INTO v_save_a FROM public.game_saves WHERE user_id = v_s.user_a;
  SELECT * INTO v_save_b FROM public.game_saves WHERE user_id = v_s.user_b;

  IF v_save_a.user_id IS NULL OR v_save_b.user_id IS NULL THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'MISSING_SAVE', 'error', 'Không tìm thấy dữ liệu nhân vật của 2 bên.', 'session', to_jsonb(v_s));
  END IF;

  v_pay_a := COALESCE(v_save_a.save_payload, '{}'::jsonb);
  v_pay_b := COALESCE(v_save_b.save_payload, '{}'::jsonb);

  v_active_a := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_pay_a->>'activeSlot', '')::integer,
    NULLIF(v_pay_a->>'activeSlotIndex', '')::integer,
    0
  )));
  v_active_b := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_pay_b->>'activeSlot', '')::integer,
    NULLIF(v_pay_b->>'activeSlotIndex', '')::integer,
    0
  )));

  -- FIXED SLOT PRIORITY: explicit traded slot ALWAYS wins over stale save_payload->>'activeSlot'!
  v_slot_a := CASE
    WHEN v_s.slot_a_explicit THEN GREATEST(0, LEAST(2, v_s.slot_a))
    WHEN jsonb_typeof(v_s.offer_a_items) = 'array' AND jsonb_array_length(v_s.offer_a_items) > 0 AND (v_s.offer_a_items->0 ? 'activeCharSlot')
      THEN GREATEST(0, LEAST(2, COALESCE(NULLIF(v_s.offer_a_items->0->>'activeCharSlot', '')::integer, v_active_a)))
    ELSE v_active_a
  END;

  v_slot_b := CASE
    WHEN v_s.slot_b_explicit THEN GREATEST(0, LEAST(2, v_s.slot_b))
    WHEN jsonb_typeof(v_s.offer_b_items) = 'array' AND jsonb_array_length(v_s.offer_b_items) > 0 AND (v_s.offer_b_items->0 ? 'activeCharSlot')
      THEN GREATEST(0, LEAST(2, COALESCE(NULLIF(v_s.offer_b_items->0->>'activeCharSlot', '')::integer, v_active_b)))
    ELSE v_active_b
  END;

  v_info_a := app_private.resolve_save_slot_player(v_pay_a, v_slot_a);
  v_info_b := app_private.resolve_save_slot_player(v_pay_b, v_slot_b);

  v_path_a     := v_info_a->>'path';
  v_path_b     := v_info_b->>'path';
  v_bag_key_a  := v_info_a->>'bag_key';
  v_bag_key_b  := v_info_b->>'bag_key';
  v_gold_key_a := v_info_a->>'gold_key';
  v_gold_key_b := v_info_b->>'gold_key';
  v_pa         := v_info_a->'player';
  v_pb         := v_info_b->'player';

  v_gold_a := COALESCE(NULLIF(v_pa->>v_gold_key_a, '')::bigint, v_save_a.gold, 0);
  v_gold_b := COALESCE(NULLIF(v_pb->>v_gold_key_b, '')::bigint, v_save_b.gold, 0);

  IF v_gold_a < v_s.offer_a_gold THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_A', 'error', format('[%s] không đủ Linh Thạch giao dịch!', COALESCE(v_pa->>'name', v_s.name_a)), 'session', to_jsonb(v_s));
  END IF;
  IF v_gold_b < v_s.offer_b_gold THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_B', 'error', format('[%s] không đủ Linh Thạch giao dịch!', COALESCE(v_pb->>'name', v_s.name_b)), 'session', to_jsonb(v_s));
  END IF;

  v_ext_a := app_private.extract_trade_items_from_bag(v_pa->v_bag_key_a, v_s.offer_a_items);
  IF NOT COALESCE((v_ext_a->>'ok')::boolean, false) THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN v_ext_a || jsonb_build_object('side', 'a', 'slot', v_slot_a, 'session', to_jsonb(v_s));
  END IF;

  v_ext_b := app_private.extract_trade_items_from_bag(v_pb->v_bag_key_b, v_s.offer_b_items);
  IF NOT COALESCE((v_ext_b->>'ok')::boolean, false) THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN v_ext_b || jsonb_build_object('side', 'b', 'slot', v_slot_b, 'session', to_jsonb(v_s));
  END IF;

  v_new_bag_a := app_private.merge_trade_items_into_bag(v_ext_a->'remaining_bag', v_ext_b->'taken_items');
  v_new_bag_b := app_private.merge_trade_items_into_bag(v_ext_b->'remaining_bag', v_ext_a->'taken_items');

  -- Canonical MAX_BAG = 125 (matching js/config/items.js & smart_save_player!)
  IF jsonb_array_length(v_new_bag_a) > 125 THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_A', 'error', format('Bối Bao của [%s] đã đầy (tối đa 125 ô)!', COALESCE(v_pa->>'name', v_s.name_a)), 'session', to_jsonb(v_s));
  END IF;
  IF jsonb_array_length(v_new_bag_b) > 125 THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_B', 'error', format('Bối Bao của [%s] đã đầy (tối đa 125 ô)!', COALESCE(v_pb->>'name', v_s.name_b)), 'session', to_jsonb(v_s));
  END IF;

  v_new_gold_a := v_gold_a - v_s.offer_a_gold + v_s.offer_b_gold;
  v_new_gold_b := v_gold_b - v_s.offer_b_gold + v_s.offer_a_gold;

  v_pa := jsonb_set(jsonb_set(v_pa, ARRAY[v_gold_key_a], to_jsonb(v_new_gold_a), true), ARRAY[v_bag_key_a], v_new_bag_a, true);
  v_pb := jsonb_set(jsonb_set(v_pb, ARRAY[v_gold_key_b], to_jsonb(v_new_gold_b), true), ARRAY[v_bag_key_b], v_new_bag_b, true);

  v_pay_a := app_private.write_save_slot_player(v_pay_a, v_slot_a, v_path_a, v_pa);
  v_pay_b := app_private.write_save_slot_player(v_pay_b, v_slot_b, v_path_b, v_pb);

  v_rev_a := COALESCE(v_save_a.save_revision, 1) + 1;
  v_rev_b := COALESCE(v_save_b.save_revision, 1) + 1;

  UPDATE public.game_saves
     SET save_payload  = v_pay_a,
         gold          = CASE WHEN v_slot_a = v_active_a OR v_path_a = 'root' THEN v_new_gold_a ELSE gold END,
         save_revision = v_rev_a,
         updated_at    = now()
   WHERE user_id = v_s.user_a;

  UPDATE public.game_saves
     SET save_payload  = v_pay_b,
         gold          = CASE WHEN v_slot_b = v_active_b OR v_path_b = 'root' THEN v_new_gold_b ELSE gold END,
         save_revision = v_rev_b,
         updated_at    = now()
   WHERE user_id = v_s.user_b;

  INSERT INTO public.trade_logs (trade_id, user_a, user_b, offer_a_items, offer_a_gold, offer_b_items, offer_b_gold)
  VALUES (v_s.trade_id, v_s.user_a, v_s.user_b, v_ext_a->'taken_items', v_s.offer_a_gold, v_ext_b->'taken_items', v_s.offer_b_gold)
  ON CONFLICT (trade_id) DO NOTHING;

  UPDATE public.trade_sessions
     SET slot_a          = v_slot_a,
         slot_b          = v_slot_b,
         slot_a_explicit = true,
         slot_b_explicit = true,
         confirmed_a     = true,
         confirmed_b     = true,
         status          = 'completed',
         updated_at      = now()
   WHERE trade_id = p_trade_id
   RETURNING * INTO v_s;

  RETURN jsonb_build_object(
    'ok', true,
    'completed', true,
    'session', to_jsonb(v_s),
    'slot_a', v_slot_a,
    'slot_b', v_slot_b,
    'gold_a', v_new_gold_a,
    'gold_b', v_new_gold_b,
    'bag_a', v_new_bag_a,
    'bag_b', v_new_bag_b,
    'mySlot', CASE WHEN v_caller_is_a THEN v_slot_a ELSE v_slot_b END,
    'myGold', CASE WHEN v_caller_is_a THEN v_new_gold_a ELSE v_new_gold_b END,
    'myInventory', CASE WHEN v_caller_is_a THEN v_new_bag_a ELSE v_new_bag_b END,
    'rev_a', v_rev_a,
    'rev_b', v_rev_b
  );
END;
$$;

REVOKE ALL ON FUNCTION app_private.exec_trade_confirm_core(uuid, text, integer) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- EXPLICIT-SLOT PUBLIC RPCs (`_v2`) + BACKWARD-COMPATIBLE ORIGINAL SIGNATURES
-- (Zero overloads, strictly additive CREATE OR REPLACE!)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_trade_create_session_v2(
  p_partner_user_id text,
  p_slot_index      integer DEFAULT NULL,
  p_partner_slot    integer DEFAULT NULL,
  p_token           text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid      text;
  v_partner  text := btrim(COALESCE(p_partner_user_id, ''));
  v_existing public.trade_sessions%ROWTYPE;
  v_created  public.trade_sessions%ROWTYPE;
  v_slot_self integer := CASE WHEN p_slot_index IS NOT NULL THEN GREATEST(0, LEAST(2, p_slot_index)) ELSE NULL END;
  v_slot_part integer := CASE WHEN p_partner_slot IS NOT NULL THEN GREATEST(0, LEAST(2, p_partner_slot)) ELSE NULL END;
  v_name_self text;
  v_name_part text;
  v_pay_self  jsonb;
  v_pay_part  jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF v_partner = '' OR lower(v_uid) = lower(v_partner) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PARTNER', 'error', 'Đối tác giao dịch không hợp lệ.');
  END IF;

  UPDATE public.trade_sessions
     SET status = 'cancelled', updated_at = now()
   WHERE status = 'open' AND updated_at < now() - interval '10 minutes';

  SELECT save_payload INTO v_pay_self FROM public.game_saves WHERE user_id = v_uid;
  SELECT save_payload INTO v_pay_part FROM public.game_saves WHERE user_id = v_partner;

  IF v_slot_self IS NOT NULL AND v_pay_self IS NOT NULL THEN
    v_name_self := NULLIF(btrim(COALESCE(app_private.resolve_save_slot_player(v_pay_self, v_slot_self)->'player'->>'name', '')), '');
  END IF;
  IF v_slot_part IS NOT NULL AND v_pay_part IS NOT NULL THEN
    v_name_part := NULLIF(btrim(COALESCE(app_private.resolve_save_slot_player(v_pay_part, v_slot_part)->'player'->>'name', '')), '');
  END IF;
  v_name_self := COALESCE(v_name_self, app_private.get_actor_display_name(v_uid));
  v_name_part := COALESCE(v_name_part, app_private.get_actor_display_name(v_partner));

  SELECT * INTO v_existing
    FROM public.trade_sessions
   WHERE status = 'open'
     AND (
       (lower(user_a) = lower(v_uid) AND lower(user_b) = lower(v_partner))
       OR (lower(user_a) = lower(v_partner) AND lower(user_b) = lower(v_uid))
     )
   ORDER BY created_at DESC
   LIMIT 1
     FOR UPDATE;

  IF FOUND THEN
    IF lower(v_existing.user_a) = lower(v_uid) THEN
      UPDATE public.trade_sessions
         SET slot_a          = COALESCE(v_slot_self, slot_a),
             slot_a_explicit = CASE WHEN v_slot_self IS NOT NULL THEN true ELSE slot_a_explicit END,
             name_a          = COALESCE(v_name_self, name_a),
             slot_b          = COALESCE(v_slot_part, slot_b),
             slot_b_explicit = CASE WHEN v_slot_part IS NOT NULL THEN true ELSE slot_b_explicit END,
             name_b          = COALESCE(v_name_part, name_b),
             updated_at      = now()
       WHERE trade_id = v_existing.trade_id
       RETURNING * INTO v_existing;
    ELSE
      UPDATE public.trade_sessions
         SET slot_b          = COALESCE(v_slot_self, slot_b),
             slot_b_explicit = CASE WHEN v_slot_self IS NOT NULL THEN true ELSE slot_b_explicit END,
             name_b          = COALESCE(v_name_self, name_b),
             slot_a          = COALESCE(v_slot_part, slot_a),
             slot_a_explicit = CASE WHEN v_slot_part IS NOT NULL THEN true ELSE slot_a_explicit END,
             name_a          = COALESCE(v_name_part, name_a),
             updated_at      = now()
       WHERE trade_id = v_existing.trade_id
       RETURNING * INTO v_existing;
    END IF;
    RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_existing));
  END IF;

  INSERT INTO public.trade_sessions (
    user_a, user_b, name_a, name_b,
    slot_a, slot_b, slot_a_explicit, slot_b_explicit
  )
  VALUES (
    v_uid, v_partner, v_name_self, v_name_part,
    COALESCE(v_slot_self, 0), COALESCE(v_slot_part, 0),
    (v_slot_self IS NOT NULL), (v_slot_part IS NOT NULL)
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_created));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_trade_update_offer_v2(
  p_trade_id   uuid,
  p_items      jsonb,
  p_gold       bigint,
  p_slot_index integer DEFAULT NULL,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid   text;
  v_s     public.trade_sessions%ROWTYPE;
  v_gold  bigint := GREATEST(0, COALESCE(p_gold, 0));
  v_items jsonb := CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END;
  v_slot  integer := NULL;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF jsonb_array_length(v_items) > 8 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOO_MANY_ITEMS', 'error', 'Tối đa 8 vật phẩm mỗi lần giao dịch.');
  END IF;

  IF p_slot_index IS NOT NULL THEN
    v_slot := GREATEST(0, LEAST(2, p_slot_index));
  ELSIF jsonb_array_length(v_items) > 0 AND (v_items->0 ? 'activeCharSlot') THEN
    v_slot := GREATEST(0, LEAST(2, COALESCE(NULLIF(v_items->0->>'activeCharSlot', '')::integer, 0)));
  END IF;

  SELECT * INTO v_s
    FROM public.trade_sessions
   WHERE trade_id = p_trade_id
     FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'open' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'error', 'Phiên giao dịch không tồn tại hoặc đã đóng.');
  END IF;

  IF lower(v_s.user_a) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET offer_a_items   = v_items,
           offer_a_gold    = v_gold,
           slot_a          = COALESCE(v_slot, slot_a),
           slot_a_explicit = CASE WHEN v_slot IS NOT NULL THEN true ELSE slot_a_explicit END,
           locked_a        = false,
           locked_b        = false,
           confirmed_a     = false,
           confirmed_b     = false,
           updated_at      = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET offer_b_items   = v_items,
           offer_b_gold    = v_gold,
           slot_b          = COALESCE(v_slot, slot_b),
           slot_b_explicit = CASE WHEN v_slot IS NOT NULL THEN true ELSE slot_b_explicit END,
           locked_a        = false,
           locked_b        = false,
           confirmed_a     = false,
           confirmed_b     = false,
           updated_at      = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_s));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_trade_lock_v2(
  p_trade_id   uuid,
  p_locked     boolean,
  p_slot_index integer DEFAULT NULL,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid  text;
  v_s    public.trade_sessions%ROWTYPE;
  v_lk   boolean := COALESCE(p_locked, true);
  v_slot integer := CASE WHEN p_slot_index IS NOT NULL THEN GREATEST(0, LEAST(2, p_slot_index)) ELSE NULL END;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  SELECT * INTO v_s
    FROM public.trade_sessions
   WHERE trade_id = p_trade_id
     FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'open' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_CLOSED', 'error', 'Phiên giao dịch đã đóng.');
  END IF;

  IF lower(v_s.user_a) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET locked_a        = v_lk,
           slot_a          = COALESCE(v_slot, slot_a),
           slot_a_explicit = CASE WHEN v_slot IS NOT NULL THEN true ELSE slot_a_explicit END,
           confirmed_a     = CASE WHEN v_lk THEN confirmed_a ELSE false END,
           confirmed_b     = CASE WHEN v_lk THEN confirmed_b ELSE false END,
           updated_at      = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET locked_b        = v_lk,
           slot_b          = COALESCE(v_slot, slot_b),
           slot_b_explicit = CASE WHEN v_slot IS NOT NULL THEN true ELSE slot_b_explicit END,
           confirmed_a     = CASE WHEN v_lk THEN confirmed_a ELSE false END,
           confirmed_b     = CASE WHEN v_lk THEN confirmed_b ELSE false END,
           updated_at      = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_s));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_trade_confirm_v2(
  p_trade_id   uuid,
  p_slot_index integer DEFAULT NULL,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
  SELECT app_private.exec_trade_confirm_core(p_trade_id, p_token, p_slot_index);
$$;

-- Keep legacy RPC signatures 100% intact & routed to the same fixed v2 logic!
CREATE OR REPLACE FUNCTION public.rpc_trade_update_offer(
  p_trade_id uuid,
  p_items    jsonb,
  p_gold     bigint,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
  SELECT public.rpc_trade_update_offer_v2(p_trade_id, p_items, p_gold, NULL, p_token);
$$;

CREATE OR REPLACE FUNCTION public.rpc_trade_confirm(
  p_trade_id uuid,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
  SELECT app_private.exec_trade_confirm_core(p_trade_id, p_token, NULL);
$$;

REVOKE ALL ON FUNCTION public.rpc_trade_create_session_v2(text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_create_session_v2(text, integer, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_update_offer_v2(uuid, jsonb, bigint, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_update_offer_v2(uuid, jsonb, bigint, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_lock_v2(uuid, boolean, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_lock_v2(uuid, boolean, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_confirm_v2(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_confirm_v2(uuid, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_confirm(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_confirm(uuid, text) TO anon, authenticated;
