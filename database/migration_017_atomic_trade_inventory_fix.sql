-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 017: ATOMIC 1-1 TRADE INVENTORY & STACKABLE FIX
--
-- Strictly additive & idempotent (ZERO destructive DDL/DML statements).
-- Fixes root causes of "Vật phẩm không còn tồn tại trong Bối Bao!":
--   1. Supports BOTH unique equipment (`uid`) AND stackable items without `uid`
--      (Đan Phương, Dược Liệu, Hồi Huyết Đan, Đá Cường Hóa...) matched cleanly by
--      `itemId`/`id` + `name`/`enh`/`t`, reading `stack`/`qty`/`count`.
--   2. Merges stackable items cleanly on receiver side (strict conservation law:
--      sumBefore === sumAfter, 0 dupe, 0 loss).
--   3. Resolves `activeSlot` / `activeSlotIndex` across `slots[i].P`,
--      `slots[i].data.P`, and root `P` (plus `bag`/`inventory` & `gold`/`linhThach`).
--   4. On genuine validation error, auto-unlocks BOTH sides on `trade_sessions`
--      and returns item-specific message + updated session so clients never spam.
-- ============================================================================

ALTER TABLE public.trade_sessions
  ADD COLUMN IF NOT EXISTS slot_a integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS slot_b integer NOT NULL DEFAULT 0;

-- Helper 1: Extract offered items accurately (supports unique `uid` AND stackables by `itemId`/`id`)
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
  v_req_enh       integer;
  v_req_slot_idx  integer;
  v_req_stackable boolean;
  v_req_qty       integer;
  v_need_qty      integer;
  v_matched_any   boolean;
  v_item_uid      text;
  v_item_id       text;
  v_item_name     text;
  v_item_enh      integer;
  v_stack         integer;
  v_take_now      integer;
  v_updated_item  jsonb;
  v_taken_piece   jsonb;
  v_has_exact_uid boolean;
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
    v_req_enh := COALESCE(NULLIF(v_req->>'enhance', '')::integer, NULLIF(v_req->>'enh', '')::integer, -1);
    v_req_slot_idx := COALESCE(NULLIF(v_req->>'slotIndex', '')::integer, -1);
    v_req_stackable := COALESCE((v_req->>'isStackable')::boolean, false);
    v_req_qty := GREATEST(1, COALESCE(NULLIF(v_req->>'qty', '')::integer, NULLIF(v_req->>'stack', '')::integer, NULLIF(v_req->>'count', '')::integer, 1));

    IF v_req_uid = '' AND v_req_item_id = '' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ITEM', 'error', format('Vật phẩm [%s] không hợp lệ.', v_req_name));
    END IF;

    -- Detect whether an actual item in bag carries exact `uid = v_req_uid`
    v_has_exact_uid := false;
    IF v_req_uid <> '' THEN
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        IF COALESCE(v_bag->v_j->>'uid', '') = v_req_uid THEN
          v_has_exact_uid := true;
          EXIT;
        END IF;
      END LOOP;
    END IF;

    v_need_qty := v_req_qty;
    v_matched_any := false;
    v_rem := '[]'::jsonb;

    -- Pass A: Exact UID match (equipment & uniquely identified items)
    IF v_has_exact_uid THEN
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        v_item := v_bag->v_j;
        IF v_need_qty > 0 AND COALESCE(v_item->>'uid', '') = v_req_uid THEN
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

    -- Pass B: Stackable / non-UID match (by itemId/id, prioritizing matching enhance & slotIndex)
    ELSE
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        v_item := v_bag->v_j;
        v_item_uid := btrim(COALESCE(v_item->>'uid', ''));
        v_item_id := btrim(COALESCE(v_item->>'id', v_item->>'itemId', ''));
        v_item_name := btrim(COALESCE(v_item->>'n', v_item->>'name', ''));
        v_item_enh := COALESCE(NULLIF(v_item->>'enh', '')::integer, NULLIF(v_item->>'enhance', '')::integer, 0);

        IF v_need_qty > 0
           AND (
             (v_req_item_id <> '' AND v_item_id = v_req_item_id)
             OR (v_req_item_id = '' AND v_req_name <> '' AND v_item_name = v_req_name)
           )
           AND (v_req_enh < 0 OR v_item_enh = v_req_enh)
           AND (NOT v_req_stackable OR v_item_uid = '' OR v_item_id = v_req_item_id)
           AND NOT COALESCE((v_item->>'isDivineUnique')::boolean, false)
           AND NOT COALESCE((v_item->>'bound')::boolean, false)
           AND NOT COALESCE((v_item->>'locked')::boolean, false)
           AND NOT COALESCE((v_item->>'equipped')::boolean, false)
        THEN
          -- If non-stackable item without uid had a specific slotIndex, prefer matching slotIndex when other attributes match
          IF NOT v_req_stackable AND v_req_slot_idx >= 0 AND v_req_slot_idx < jsonb_array_length(v_bag) AND v_j <> v_req_slot_idx THEN
            -- Check if target slotIndex itself is a valid match; if so defer to that slotIndex
            IF COALESCE(v_bag->v_req_slot_idx->>'id', v_bag->v_req_slot_idx->>'itemId', '') = v_req_item_id
               AND (v_req_enh < 0 OR COALESCE(NULLIF(v_bag->v_req_slot_idx->>'enh', '')::integer, 0) = v_req_enh) THEN
              v_rem := v_rem || jsonb_build_array(v_item);
              CONTINUE;
            END IF;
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

-- Helper 2: Merge received items cleanly into receiver bag (stacks identical stackables without uid)
CREATE OR REPLACE FUNCTION app_private.merge_trade_items_into_bag(
  p_bag      jsonb,
  p_incoming jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_bag        jsonb := CASE WHEN jsonb_typeof(p_bag) = 'array' THEN p_bag ELSE '[]'::jsonb END;
  v_inc        jsonb := CASE WHEN jsonb_typeof(p_incoming) = 'array' THEN p_incoming ELSE '[]'::jsonb END;
  v_item       jsonb;
  v_cur        jsonb;
  v_can_stack  boolean;
  v_inc_id     text;
  v_inc_name   text;
  v_inc_tier   integer;
  v_inc_qty    integer;
  v_cur_qty    integer;
  v_merged     boolean;
  v_updated    jsonb;
  v_i          integer;
  v_j          integer;
BEGIN
  FOR v_i IN 0..(jsonb_array_length(v_inc) - 1) LOOP
    v_item := v_inc->v_i;
    v_inc_id := btrim(COALESCE(v_item->>'id', v_item->>'itemId', ''));
    v_inc_name := btrim(COALESCE(v_item->>'n', v_item->>'name', ''));
    v_inc_tier := COALESCE(NULLIF(v_item->>'t', '')::integer, 0);
    v_inc_qty := GREATEST(1, COALESCE(
      NULLIF(v_item->>'stack', '')::integer,
      NULLIF(v_item->>'qty', '')::integer,
      NULLIF(v_item->>'count', '')::integer,
      1
    ));

    -- Only stack when item has no unique `uid` AND is a stackable type (or already has stack/qty/count > 0 without equip slot)
    v_can_stack := btrim(COALESCE(v_item->>'uid', '')) = ''
      AND v_inc_id <> ''
      AND COALESCE(v_item->>'slot', '') = ''
      AND COALESCE(NULLIF(v_item->>'enh', '')::integer, 0) = 0
      AND (
        v_item ? 'stack' OR v_item ? 'qty' OR v_item ? 'count'
        OR COALESCE(v_item->>'k', v_item->>'type', '') IN ('pill', 'herb', 'recipe', 'pill_recipe', 'material', 'stone', 'consumable', 'mat', 'seed', 'fish', 'dish', 'manual')
      );

    v_merged := false;
    IF v_can_stack THEN
      FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
        v_cur := v_bag->v_j;
        IF btrim(COALESCE(v_cur->>'uid', '')) = ''
           AND btrim(COALESCE(v_cur->>'id', v_cur->>'itemId', '')) = v_inc_id
           AND btrim(COALESCE(v_cur->>'n', v_cur->>'name', '')) = v_inc_name
           AND COALESCE(NULLIF(v_cur->>'t', '')::integer, 0) = v_inc_tier
           AND COALESCE(v_cur->>'slot', '') = ''
        THEN
          v_cur_qty := GREATEST(1, COALESCE(
            NULLIF(v_cur->>'stack', '')::integer,
            NULLIF(v_cur->>'qty', '')::integer,
            NULLIF(v_cur->>'count', '')::integer,
            1
          ));
          v_updated := jsonb_set(v_cur, '{stack}', to_jsonb(v_cur_qty + v_inc_qty), true);
          IF v_updated ? 'qty' THEN v_updated := jsonb_set(v_updated, '{qty}', to_jsonb(v_cur_qty + v_inc_qty), true); END IF;
          IF v_updated ? 'count' THEN v_updated := jsonb_set(v_updated, '{count}', to_jsonb(v_cur_qty + v_inc_qty), true); END IF;
          v_bag := jsonb_set(v_bag, ARRAY[v_j::text], v_updated, false);
          v_merged := true;
          EXIT;
        END IF;
      END LOOP;
    END IF;

    IF NOT v_merged THEN
      v_bag := v_bag || jsonb_build_array(v_item);
    END IF;
  END LOOP;

  RETURN v_bag;
END;
$$;

REVOKE ALL ON FUNCTION app_private.merge_trade_items_into_bag(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- Update rpc_trade_update_offer: records activeCharSlot when present & auto-unlocks BOTH sides
CREATE OR REPLACE FUNCTION public.rpc_trade_update_offer(
  p_trade_id uuid,
  p_items    jsonb,
  p_gold     bigint,
  p_token    text DEFAULT NULL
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

  IF jsonb_array_length(v_items) > 0 AND (v_items->0 ? 'activeCharSlot') THEN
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
       SET offer_a_items = v_items,
           offer_a_gold  = v_gold,
           slot_a        = COALESCE(v_slot, slot_a),
           locked_a      = false,
           locked_b      = false,
           confirmed_a   = false,
           confirmed_b   = false,
           updated_at    = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET offer_b_items = v_items,
           offer_b_gold  = v_gold,
           slot_b        = COALESCE(v_slot, slot_b),
           locked_a      = false,
           locked_b      = false,
           confirmed_a   = false,
           confirmed_b   = false,
           updated_at    = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_s));
END;
$$;

-- Update rpc_trade_confirm: supports activeSlot/slots[i].P/slots[i].data.P/root P,
-- stackable merging, auto-unlocks BOTH sides on validation failure, returns myInventory & myGold!
CREATE OR REPLACE FUNCTION public.rpc_trade_confirm(
  p_trade_id uuid,
  p_token    text DEFAULT NULL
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
  v_path_a        text := 'root'; -- 'slots_p' | 'slots_data_p' | 'root'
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
  v_rev_a         bigint;
  v_rev_b         bigint;
  v_first_uid     text;
  v_second_uid    text;
  v_caller_is_a   boolean := false;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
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
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    v_s.confirmed_b := true;
    v_caller_is_a := false;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  -- Only 1 side confirmed so far -> persist flag & wait for partner's confirm
  IF NOT (v_s.confirmed_a AND v_s.confirmed_b) THEN
    UPDATE public.trade_sessions
       SET confirmed_a = v_s.confirmed_a,
           confirmed_b = v_s.confirmed_b,
           updated_at  = now()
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

  v_slot_a := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_pay_a->>'activeSlot', '')::integer,
    NULLIF(v_pay_a->>'activeSlotIndex', '')::integer,
    v_s.slot_a,
    0
  )));
  v_slot_b := GREATEST(0, LEAST(2, COALESCE(
    NULLIF(v_pay_b->>'activeSlot', '')::integer,
    NULLIF(v_pay_b->>'activeSlotIndex', '')::integer,
    v_s.slot_b,
    0
  )));

  -- Resolve player object for A (supports slots[i].P, slots[i].data.P, and root P)
  IF jsonb_typeof(v_pay_a->'slots') = 'array' AND jsonb_array_length(v_pay_a->'slots') > v_slot_a THEN
    IF jsonb_typeof((v_pay_a->'slots')->v_slot_a->'P') = 'object' THEN
      v_path_a := 'slots_p';
      v_pa := (v_pay_a->'slots')->v_slot_a->'P';
    ELSIF jsonb_typeof((v_pay_a->'slots')->v_slot_a->'data'->'P') = 'object' THEN
      v_path_a := 'slots_data_p';
      v_pa := (v_pay_a->'slots')->v_slot_a->'data'->'P';
    ELSE
      v_path_a := 'root';
      v_pa := COALESCE(v_pay_a->'P', '{}'::jsonb);
    END IF;
  ELSE
    v_path_a := 'root';
    v_pa := COALESCE(v_pay_a->'P', '{}'::jsonb);
  END IF;

  -- Resolve player object for B
  IF jsonb_typeof(v_pay_b->'slots') = 'array' AND jsonb_array_length(v_pay_b->'slots') > v_slot_b THEN
    IF jsonb_typeof((v_pay_b->'slots')->v_slot_b->'P') = 'object' THEN
      v_path_b := 'slots_p';
      v_pb := (v_pay_b->'slots')->v_slot_b->'P';
    ELSIF jsonb_typeof((v_pay_b->'slots')->v_slot_b->'data'->'P') = 'object' THEN
      v_path_b := 'slots_data_p';
      v_pb := (v_pay_b->'slots')->v_slot_b->'data'->'P';
    ELSE
      v_path_b := 'root';
      v_pb := COALESCE(v_pay_b->'P', '{}'::jsonb);
    END IF;
  ELSE
    v_path_b := 'root';
    v_pb := COALESCE(v_pay_b->'P', '{}'::jsonb);
  END IF;

  IF NOT (v_pa ? 'bag') AND (v_pa ? 'inventory') THEN v_bag_key_a := 'inventory'; END IF;
  IF NOT (v_pb ? 'bag') AND (v_pb ? 'inventory') THEN v_bag_key_b := 'inventory'; END IF;
  IF NOT (v_pa ? 'gold') AND (v_pa ? 'linhThach') THEN v_gold_key_a := 'linhThach'; END IF;
  IF NOT (v_pb ? 'gold') AND (v_pb ? 'linhThach') THEN v_gold_key_b := 'linhThach'; END IF;

  v_gold_a := COALESCE(NULLIF(v_pa->>v_gold_key_a, '')::bigint, v_save_a.gold, 0);
  v_gold_b := COALESCE(NULLIF(v_pb->>v_gold_key_b, '')::bigint, v_save_b.gold, 0);

  IF v_gold_a < v_s.offer_a_gold THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_A', 'error', format('[%s] không đủ Linh Thạch giao dịch!', v_s.name_a), 'session', to_jsonb(v_s));
  END IF;
  IF v_gold_b < v_s.offer_b_gold THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_B', 'error', format('[%s] không đủ Linh Thạch giao dịch!', v_s.name_b), 'session', to_jsonb(v_s));
  END IF;

  v_ext_a := app_private.extract_trade_items_from_bag(v_pa->v_bag_key_a, v_s.offer_a_items);
  IF NOT COALESCE((v_ext_a->>'ok')::boolean, false) THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN v_ext_a || jsonb_build_object('side', 'a', 'session', to_jsonb(v_s));
  END IF;

  v_ext_b := app_private.extract_trade_items_from_bag(v_pb->v_bag_key_b, v_s.offer_b_items);
  IF NOT COALESCE((v_ext_b->>'ok')::boolean, false) THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN v_ext_b || jsonb_build_object('side', 'b', 'session', to_jsonb(v_s));
  END IF;

  v_new_bag_a := app_private.merge_trade_items_into_bag(v_ext_a->'remaining_bag', v_ext_b->'taken_items');
  v_new_bag_b := app_private.merge_trade_items_into_bag(v_ext_b->'remaining_bag', v_ext_a->'taken_items');

  IF jsonb_array_length(v_new_bag_a) > 48 THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_A', 'error', format('Bối Bao của [%s] không đủ chỗ trống!', v_s.name_a), 'session', to_jsonb(v_s));
  END IF;
  IF jsonb_array_length(v_new_bag_b) > 48 THEN
    UPDATE public.trade_sessions
       SET locked_a = false, locked_b = false, confirmed_a = false, confirmed_b = false, updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_B', 'error', format('Bối Bao của [%s] không đủ chỗ trống!', v_s.name_b), 'session', to_jsonb(v_s));
  END IF;

  v_new_gold_a := v_gold_a - v_s.offer_a_gold + v_s.offer_b_gold;
  v_new_gold_b := v_gold_b - v_s.offer_b_gold + v_s.offer_a_gold;

  v_pa := jsonb_set(jsonb_set(v_pa, ARRAY[v_gold_key_a], to_jsonb(v_new_gold_a), true), ARRAY[v_bag_key_a], v_new_bag_a, true);
  v_pb := jsonb_set(jsonb_set(v_pb, ARRAY[v_gold_key_b], to_jsonb(v_new_gold_b), true), ARRAY[v_bag_key_b], v_new_bag_b, true);

  IF v_path_a = 'slots_p' THEN
    v_pay_a := jsonb_set(v_pay_a, ARRAY['slots', v_slot_a::text, 'P'], v_pa, true);
  ELSIF v_path_a = 'slots_data_p' THEN
    v_pay_a := jsonb_set(v_pay_a, ARRAY['slots', v_slot_a::text, 'data', 'P'], v_pa, true);
  END IF;
  IF jsonb_typeof(v_pay_a->'P') = 'object' OR v_path_a = 'root' THEN
    v_pay_a := jsonb_set(v_pay_a, '{P}', v_pa, true);
  END IF;

  IF v_path_b = 'slots_p' THEN
    v_pay_b := jsonb_set(v_pay_b, ARRAY['slots', v_slot_b::text, 'P'], v_pb, true);
  ELSIF v_path_b = 'slots_data_p' THEN
    v_pay_b := jsonb_set(v_pay_b, ARRAY['slots', v_slot_b::text, 'data', 'P'], v_pb, true);
  END IF;
  IF jsonb_typeof(v_pay_b->'P') = 'object' OR v_path_b = 'root' THEN
    v_pay_b := jsonb_set(v_pay_b, '{P}', v_pb, true);
  END IF;

  v_rev_a := COALESCE(v_save_a.save_revision, 1) + 1;
  v_rev_b := COALESCE(v_save_b.save_revision, 1) + 1;

  UPDATE public.game_saves
     SET save_payload = v_pay_a,
         gold         = v_new_gold_a,
         save_revision = v_rev_a,
         updated_at   = now()
   WHERE user_id = v_s.user_a;

  UPDATE public.game_saves
     SET save_payload = v_pay_b,
         gold         = v_new_gold_b,
         save_revision = v_rev_b,
         updated_at   = now()
   WHERE user_id = v_s.user_b;

  INSERT INTO public.trade_logs (trade_id, user_a, user_b, offer_a_items, offer_a_gold, offer_b_items, offer_b_gold)
  VALUES (v_s.trade_id, v_s.user_a, v_s.user_b, v_ext_a->'taken_items', v_s.offer_a_gold, v_ext_b->'taken_items', v_s.offer_b_gold)
  ON CONFLICT (trade_id) DO NOTHING;

  UPDATE public.trade_sessions
     SET confirmed_a = true,
         confirmed_b = true,
         status      = 'completed',
         updated_at  = now()
   WHERE trade_id = p_trade_id
   RETURNING * INTO v_s;

  RETURN jsonb_build_object(
    'ok', true,
    'completed', true,
    'session', to_jsonb(v_s),
    'gold_a', v_new_gold_a,
    'gold_b', v_new_gold_b,
    'bag_a', v_new_bag_a,
    'bag_b', v_new_bag_b,
    'myGold', CASE WHEN v_caller_is_a THEN v_new_gold_a ELSE v_new_gold_b END,
    'myInventory', CASE WHEN v_caller_is_a THEN v_new_bag_a ELSE v_new_bag_b END,
    'rev_a', v_rev_a,
    'rev_b', v_rev_b
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_confirm(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_trade_confirm(uuid, text) TO anon, authenticated;
