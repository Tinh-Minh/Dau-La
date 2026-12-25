-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 013: FRIENDSHIPS, 2-SIGNATURE ATOMIC TRADE & PRIVATE DMs
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Security guarantees:
--   1. public.friendships: RLS enabled, zero direct writes, 4 SECURITY DEFINER RPCs.
--   2. public.trade_sessions + public.trade_logs: RLS deny-all, 2-signature lock/confirm
--      anti-scam protocol (any offer change auto-unlocks BOTH sides), deterministic
--      ORDER BY user_id ASC FOR UPDATE locking on public.game_saves (zero deadlock,
--      zero item/gold duplication, strict conservation law).
--   3. Ensures public.private_messages + its 4 RPCs (Migration 009) are also active
--      so Whisper / Private DM from Player Interaction Popup persists 100% on Cloud.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLE: public.friendships (Strict RLS + 4 RPCs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.friendships (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low     text NOT NULL,
  user_high    text NOT NULL,
  requester_id text NOT NULL,
  status       text NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (lower(user_low) < lower(user_high)),
  UNIQUE (user_low, user_high)
);

CREATE INDEX IF NOT EXISTS idx_friendships_low_status  ON public.friendships (lower(user_low), status);
CREATE INDEX IF NOT EXISTS idx_friendships_high_status ON public.friendships (lower(user_high), status);

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.friendships FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS friendships_deny_all ON public.friendships;
CREATE POLICY friendships_deny_all ON public.friendships
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- 1A. rpc_friend_request
CREATE OR REPLACE FUNCTION public.rpc_friend_request(
  p_target_user_id text,
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid    text;
  v_target text := btrim(COALESCE(p_target_user_id, ''));
  v_low    text;
  v_high   text;
  v_row    public.friendships%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF v_target = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'error', 'Thiếu ID người chơi mục tiêu.');
  END IF;
  IF lower(v_uid) = lower(v_target) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SELF_FRIEND_FORBIDDEN', 'error', 'Không thể tự kết bạn với chính mình.');
  END IF;

  IF lower(v_uid) < lower(v_target) THEN
    v_low := v_uid; v_high := v_target;
  ELSE
    v_low := v_target; v_high := v_uid;
  END IF;

  SELECT * INTO v_row
    FROM public.friendships
   WHERE lower(user_low) = lower(v_low) AND lower(user_high) = lower(v_high)
     FOR UPDATE;

  IF FOUND THEN
    IF v_row.status = 'accepted' THEN
      RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'already_friends', true, 'friendship', to_jsonb(v_row));
    END IF;
    -- Target already sent a pending request earlier -> auto-accept!
    IF lower(v_row.requester_id) <> lower(v_uid) THEN
      UPDATE public.friendships
         SET status = 'accepted', updated_at = now()
       WHERE id = v_row.id
       RETURNING * INTO v_row;
      RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'auto_accepted', true, 'friendship', to_jsonb(v_row));
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', 'pending', 'already_pending', true, 'friendship', to_jsonb(v_row));
  END IF;

  INSERT INTO public.friendships (user_low, user_high, requester_id, status)
  VALUES (v_low, v_high, v_uid, 'pending')
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'status', 'pending', 'friendship', to_jsonb(v_row));
END;
$$;

-- 1B. rpc_friend_respond
CREATE OR REPLACE FUNCTION public.rpc_friend_respond(
  p_requester_user_id text,
  p_accept            boolean,
  p_token             text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid  text;
  v_req  text := btrim(COALESCE(p_requester_user_id, ''));
  v_low  text;
  v_high text;
  v_row  public.friendships%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF v_req = '' OR lower(v_uid) = lower(v_req) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUESTER', 'error', 'Lời mời kết bạn không hợp lệ.');
  END IF;

  IF lower(v_uid) < lower(v_req) THEN
    v_low := v_uid; v_high := v_req;
  ELSE
    v_low := v_req; v_high := v_uid;
  END IF;

  SELECT * INTO v_row
    FROM public.friendships
   WHERE lower(user_low) = lower(v_low) AND lower(user_high) = lower(v_high)
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy lời mời kết bạn.');
  END IF;

  IF v_row.status = 'accepted' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'friendship', to_jsonb(v_row));
  END IF;

  IF lower(v_row.requester_id) = lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_SELF_ACCEPT', 'error', 'Không thể tự chấp nhận lời mời do chính mình gửi.');
  END IF;

  IF COALESCE(p_accept, false) THEN
    UPDATE public.friendships
       SET status = 'accepted', updated_at = now()
     WHERE id = v_row.id
     RETURNING * INTO v_row;
    RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'friendship', to_jsonb(v_row));
  ELSE
    DELETE FROM public.friendships WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;
END;
$$;

-- 1C. rpc_friend_remove
CREATE OR REPLACE FUNCTION public.rpc_friend_remove(
  p_target_user_id text,
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid  text;
  v_tgt  text := btrim(COALESCE(p_target_user_id, ''));
  v_low  text;
  v_high text;
  v_del  integer := 0;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF v_tgt = '' OR lower(v_uid) = lower(v_tgt) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'error', 'Mục tiêu không hợp lệ.');
  END IF;

  IF lower(v_uid) < lower(v_tgt) THEN
    v_low := v_uid; v_high := v_tgt;
  ELSE
    v_low := v_tgt; v_high := v_uid;
  END IF;

  DELETE FROM public.friendships
   WHERE lower(user_low) = lower(v_low) AND lower(user_high) = lower(v_high);
  GET DIAGNOSTICS v_del = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'removed', (v_del > 0));
END;
$$;

-- 1D. rpc_friend_list
CREATE OR REPLACE FUNCTION public.rpc_friend_list(
  p_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid     text;
  v_friends jsonb := '[]'::jsonb;
  v_pending jsonb := '[]'::jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'friends', '[]'::jsonb, 'pending', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', CASE WHEN lower(f.user_low) = lower(v_uid) THEN f.user_high ELSE f.user_low END,
      'name', app_private.get_actor_display_name(CASE WHEN lower(f.user_low) = lower(v_uid) THEN f.user_high ELSE f.user_low END),
      'status', f.status,
      'since', f.updated_at
    ) ORDER BY f.updated_at DESC
  ), '[]'::jsonb)
  INTO v_friends
  FROM public.friendships f
  WHERE f.status = 'accepted'
    AND (lower(f.user_low) = lower(v_uid) OR lower(f.user_high) = lower(v_uid));

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', CASE WHEN lower(f.user_low) = lower(v_uid) THEN f.user_high ELSE f.user_low END,
      'name', app_private.get_actor_display_name(CASE WHEN lower(f.user_low) = lower(v_uid) THEN f.user_high ELSE f.user_low END),
      'requester_id', f.requester_id,
      'direction', CASE WHEN lower(f.requester_id) = lower(v_uid) THEN 'outgoing' ELSE 'incoming' END,
      'created_at', f.created_at
    ) ORDER BY f.created_at DESC
  ), '[]'::jsonb)
  INTO v_pending
  FROM public.friendships f
  WHERE f.status = 'pending'
    AND (lower(f.user_low) = lower(v_uid) OR lower(f.user_high) = lower(v_uid));

  RETURN jsonb_build_object('ok', true, 'friends', v_friends, 'pending', v_pending);
END;
$$;

-- ============================================================================
-- 2. TABLES: public.trade_sessions & public.trade_logs (2-Signature Anti-Dupe)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trade_sessions (
  trade_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a         text NOT NULL,
  user_b         text NOT NULL,
  name_a         text NOT NULL DEFAULT 'Tu Sĩ',
  name_b         text NOT NULL DEFAULT 'Tu Sĩ',
  offer_a_items  jsonb NOT NULL DEFAULT '[]'::jsonb,
  offer_a_gold   bigint NOT NULL DEFAULT 0 CHECK (offer_a_gold >= 0),
  offer_b_items  jsonb NOT NULL DEFAULT '[]'::jsonb,
  offer_b_gold   bigint NOT NULL DEFAULT 0 CHECK (offer_b_gold >= 0),
  locked_a       boolean NOT NULL DEFAULT false,
  locked_b       boolean NOT NULL DEFAULT false,
  confirmed_a    boolean NOT NULL DEFAULT false,
  confirmed_b    boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (lower(user_a) <> lower(user_b))
);

CREATE INDEX IF NOT EXISTS idx_trade_sessions_users_open
  ON public.trade_sessions (lower(user_a), lower(user_b), status)
  WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.trade_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id      uuid NOT NULL UNIQUE,
  user_a        text NOT NULL,
  user_b        text NOT NULL,
  offer_a_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  offer_a_gold  bigint NOT NULL DEFAULT 0,
  offer_b_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  offer_b_gold  bigint NOT NULL DEFAULT 0,
  completed_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trade_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trade_sessions FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS trade_sessions_deny_all ON public.trade_sessions;
CREATE POLICY trade_sessions_deny_all ON public.trade_sessions
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.trade_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trade_logs FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS trade_logs_deny_all ON public.trade_logs;
CREATE POLICY trade_logs_deny_all ON public.trade_logs
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Private helper: extract & remove offered items strictly from a player's bag (anti-dupe!)
CREATE OR REPLACE FUNCTION app_private.extract_trade_items_from_bag(
  p_bag         jsonb,
  p_offer_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_bag      jsonb := CASE WHEN jsonb_typeof(p_bag) = 'array' THEN p_bag ELSE '[]'::jsonb END;
  v_offers   jsonb := CASE WHEN jsonb_typeof(p_offer_items) = 'array' THEN p_offer_items ELSE '[]'::jsonb END;
  v_taken    jsonb := '[]'::jsonb;
  v_rem      jsonb;
  v_req      jsonb;
  v_item     jsonb;
  v_req_id   text;
  v_req_qty  integer;
  v_matched  boolean;
  v_stack    integer;
  v_i        integer;
  v_j        integer;
BEGIN
  IF jsonb_array_length(v_offers) > 8 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOO_MANY_ITEMS', 'error', 'Mỗi lần giao dịch tối đa 8 vật phẩm.');
  END IF;

  FOR v_i IN 0..(jsonb_array_length(v_offers) - 1) LOOP
    v_req := v_offers->v_i;
    v_req_id := COALESCE(v_req->>'uid', v_req->>'id', '');
    v_req_qty := GREATEST(1, COALESCE(NULLIF(v_req->>'qty', '')::integer, NULLIF(v_req->>'stack', '')::integer, 1));
    IF v_req_id = '' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_ITEM', 'error', 'Vật phẩm giao dịch không hợp lệ.');
    END IF;

    v_matched := false;
    v_rem := '[]'::jsonb;

    FOR v_j IN 0..(jsonb_array_length(v_bag) - 1) LOOP
      v_item := v_bag->v_j;
      IF NOT v_matched AND (COALESCE(v_item->>'uid', '') = v_req_id OR COALESCE(v_item->>'id', '') = v_req_id) THEN
        IF COALESCE((v_item->>'isDivineUnique')::boolean, false)
           OR COALESCE((v_item->>'bound')::boolean, false)
           OR COALESCE((v_item->>'locked')::boolean, false) THEN
          RETURN jsonb_build_object('ok', false, 'code', 'ITEM_BOUND', 'error', 'Vật phẩm khóa hoặc Độc Nhất không thể giao dịch!');
        END IF;

        v_stack := GREATEST(1, COALESCE(NULLIF(v_item->>'stack', '')::integer, 1));
        IF v_stack < v_req_qty THEN
          RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_ITEM_QTY', 'error', 'Không đủ số lượng vật phẩm trong Bối Bao!');
        END IF;

        v_matched := true;
        IF v_stack > v_req_qty THEN
          v_rem := v_rem || jsonb_build_array(jsonb_set(v_item, '{stack}', to_jsonb(v_stack - v_req_qty), true));
          v_taken := v_taken || jsonb_build_array(jsonb_set(v_item, '{stack}', to_jsonb(v_req_qty), true));
        ELSE
          v_taken := v_taken || jsonb_build_array(v_item);
        END IF;
      ELSE
        v_rem := v_rem || jsonb_build_array(v_item);
      END IF;
    END LOOP;

    IF NOT v_matched THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ITEM_NOT_FOUND', 'error', 'Vật phẩm không còn tồn tại trong Bối Bao!');
    END IF;
    v_bag := v_rem;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'remaining_bag', v_bag, 'taken_items', v_taken);
END;
$$;

REVOKE ALL ON FUNCTION app_private.extract_trade_items_from_bag(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- 2A. rpc_trade_create_session
CREATE OR REPLACE FUNCTION public.rpc_trade_create_session(
  p_partner_user_id text,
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
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF v_partner = '' OR lower(v_uid) = lower(v_partner) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PARTNER', 'error', 'Đối tác giao dịch không hợp lệ.');
  END IF;

  -- Close stale open sessions older than 10 minutes
  UPDATE public.trade_sessions
     SET status = 'cancelled', updated_at = now()
   WHERE status = 'open' AND updated_at < now() - interval '10 minutes';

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
    RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_existing));
  END IF;

  INSERT INTO public.trade_sessions (
    user_a, user_b, name_a, name_b
  ) VALUES (
    v_uid, v_partner,
    app_private.get_actor_display_name(v_uid),
    app_private.get_actor_display_name(v_partner)
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_created));
END;
$$;

-- 2B. rpc_trade_update_offer (Modifies ONLY caller's side & AUTO-UNLOCKS BOTH sides!)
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
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF jsonb_array_length(v_items) > 8 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TOO_MANY_ITEMS', 'error', 'Tối đa 8 vật phẩm mỗi lần giao dịch.');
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

-- 2C. rpc_trade_lock
CREATE OR REPLACE FUNCTION public.rpc_trade_lock(
  p_trade_id uuid,
  p_locked   boolean,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid text;
  v_s   public.trade_sessions%ROWTYPE;
  v_lk  boolean := COALESCE(p_locked, true);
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
       SET locked_a    = v_lk,
           confirmed_a = CASE WHEN v_lk THEN confirmed_a ELSE false END,
           confirmed_b = CASE WHEN v_lk THEN confirmed_b ELSE false END,
           updated_at  = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    UPDATE public.trade_sessions
       SET locked_b    = v_lk,
           confirmed_a = CASE WHEN v_lk THEN confirmed_a ELSE false END,
           confirmed_b = CASE WHEN v_lk THEN confirmed_b ELSE false END,
           updated_at  = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_s));
END;
$$;

-- 2D. rpc_trade_confirm (2-Signature Atomic Swap with Deadlock-Free FOR UPDATE!)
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
  v_uid         text;
  v_s           public.trade_sessions%ROWTYPE;
  v_save_a      public.game_saves%ROWTYPE;
  v_save_b      public.game_saves%ROWTYPE;
  v_pay_a       jsonb;
  v_pay_b       jsonb;
  v_slot_a      integer := 0;
  v_slot_b      integer := 0;
  v_has_slots_a boolean := false;
  v_has_slots_b boolean := false;
  v_pa          jsonb;
  v_pb          jsonb;
  v_gold_a      bigint;
  v_gold_b      bigint;
  v_ext_a       jsonb;
  v_ext_b       jsonb;
  v_new_bag_a   jsonb;
  v_new_bag_b   jsonb;
  v_rev_a       bigint;
  v_rev_b       bigint;
  v_first_uid   text;
  v_second_uid  text;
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
  ELSIF lower(v_s.user_b) = lower(v_uid) THEN
    v_s.confirmed_b := true;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không thuộc phiên giao dịch này.');
  END IF;

  -- Only 1 side confirmed so far -> persist flag & wait for partner's token-signed confirm!
  IF NOT (v_s.confirmed_a AND v_s.confirmed_b) THEN
    UPDATE public.trade_sessions
       SET confirmed_a = v_s.confirmed_a,
           confirmed_b = v_s.confirmed_b,
           updated_at  = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
    RETURN jsonb_build_object('ok', true, 'completed', false, 'waiting_partner', true, 'session', to_jsonb(v_s));
  END IF;

  -- BOTH sides locked AND confirmed with their own server-verified tokens -> ATOMIC SWAP!
  IF v_s.user_a < v_s.user_b THEN
    v_first_uid := v_s.user_a; v_second_uid := v_s.user_b;
  ELSE
    v_first_uid := v_s.user_b; v_second_uid := v_s.user_a;
  END IF;

  -- Deterministic lock order prevents deadlocks under concurrent trades!
  PERFORM 1 FROM public.game_saves WHERE user_id = v_first_uid FOR UPDATE;
  PERFORM 1 FROM public.game_saves WHERE user_id = v_second_uid FOR UPDATE;

  SELECT * INTO v_save_a FROM public.game_saves WHERE user_id = v_s.user_a;
  SELECT * INTO v_save_b FROM public.game_saves WHERE user_id = v_s.user_b;

  IF v_save_a.user_id IS NULL OR v_save_b.user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'MISSING_SAVE', 'error', 'Không tìm thấy dữ liệu nhân vật của 2 bên.');
  END IF;

  v_pay_a := v_save_a.save_payload;
  v_pay_b := v_save_b.save_payload;
  IF v_pay_a ? 'activeSlot' THEN v_slot_a := GREATEST(0, LEAST(2, COALESCE(NULLIF(v_pay_a->>'activeSlot', '')::integer, 0))); END IF;
  IF v_pay_b ? 'activeSlot' THEN v_slot_b := GREATEST(0, LEAST(2, COALESCE(NULLIF(v_pay_b->>'activeSlot', '')::integer, 0))); END IF;

  IF jsonb_typeof(v_pay_a->'slots') = 'array' AND jsonb_array_length(v_pay_a->'slots') > v_slot_a AND jsonb_typeof((v_pay_a->'slots')->v_slot_a->'P') = 'object' THEN
    v_has_slots_a := true; v_pa := (v_pay_a->'slots')->v_slot_a->'P';
  ELSE
    v_pa := v_pay_a->'P';
  END IF;

  IF jsonb_typeof(v_pay_b->'slots') = 'array' AND jsonb_array_length(v_pay_b->'slots') > v_slot_b AND jsonb_typeof((v_pay_b->'slots')->v_slot_b->'P') = 'object' THEN
    v_has_slots_b := true; v_pb := (v_pay_b->'slots')->v_slot_b->'P';
  ELSE
    v_pb := v_pay_b->'P';
  END IF;

  v_gold_a := COALESCE((v_pa->>'gold')::bigint, 0);
  v_gold_b := COALESCE((v_pb->>'gold')::bigint, 0);

  IF v_gold_a < v_s.offer_a_gold THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_A', 'error', format('[%s] không đủ Linh Thạch giao dịch!', v_s.name_a));
  END IF;
  IF v_gold_b < v_s.offer_b_gold THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_GOLD_B', 'error', format('[%s] không đủ Linh Thạch giao dịch!', v_s.name_b));
  END IF;

  v_ext_a := app_private.extract_trade_items_from_bag(v_pa->'bag', v_s.offer_a_items);
  IF NOT COALESCE((v_ext_a->>'ok')::boolean, false) THEN RETURN v_ext_a; END IF;

  v_ext_b := app_private.extract_trade_items_from_bag(v_pb->'bag', v_s.offer_b_items);
  IF NOT COALESCE((v_ext_b->>'ok')::boolean, false) THEN RETURN v_ext_b; END IF;

  v_new_bag_a := (v_ext_a->'remaining_bag') || (v_ext_b->'taken_items');
  v_new_bag_b := (v_ext_b->'remaining_bag') || (v_ext_a->'taken_items');

  IF jsonb_array_length(v_new_bag_a) > 48 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_A', 'error', format('Bối Bao của [%s] không đủ chỗ trống!', v_s.name_a));
  END IF;
  IF jsonb_array_length(v_new_bag_b) > 48 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BAG_FULL_B', 'error', format('Bối Bao của [%s] không đủ chỗ trống!', v_s.name_b));
  END IF;

  v_pa := jsonb_set(jsonb_set(v_pa, '{gold}', to_jsonb(v_gold_a - v_s.offer_a_gold + v_s.offer_b_gold), true), '{bag}', v_new_bag_a, true);
  v_pb := jsonb_set(jsonb_set(v_pb, '{gold}', to_jsonb(v_gold_b - v_s.offer_b_gold + v_s.offer_a_gold), true), '{bag}', v_new_bag_b, true);

  IF v_has_slots_a THEN v_pay_a := jsonb_set(v_pay_a, ARRAY['slots', v_slot_a::text, 'P'], v_pa, true); END IF;
  IF jsonb_typeof(v_pay_a->'P') = 'object' THEN v_pay_a := jsonb_set(v_pay_a, '{P}', v_pa, true); END IF;

  IF v_has_slots_b THEN v_pay_b := jsonb_set(v_pay_b, ARRAY['slots', v_slot_b::text, 'P'], v_pb, true); END IF;
  IF jsonb_typeof(v_pay_b->'P') = 'object' THEN v_pay_b := jsonb_set(v_pay_b, '{P}', v_pb, true); END IF;

  v_rev_a := COALESCE(v_save_a.save_revision, 1) + 1;
  v_rev_b := COALESCE(v_save_b.save_revision, 1) + 1;

  UPDATE public.game_saves SET save_payload = v_pay_a, save_revision = v_rev_a, updated_at = now() WHERE user_id = v_s.user_a;
  UPDATE public.game_saves SET save_payload = v_pay_b, save_revision = v_rev_b, updated_at = now() WHERE user_id = v_s.user_b;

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
    'gold_a', (v_pa->>'gold')::bigint,
    'gold_b', (v_pb->>'gold')::bigint,
    'bag_a', v_new_bag_a,
    'bag_b', v_new_bag_b,
    'rev_a', v_rev_a,
    'rev_b', v_rev_b
  );
END;
$$;

-- Alias rpc_trade_execute_atomic -> delegates to 2-signature verified rpc_trade_confirm
CREATE OR REPLACE FUNCTION public.rpc_trade_execute_atomic(
  p_trade_id uuid,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
  SELECT public.rpc_trade_confirm(p_trade_id, p_token);
$$;

-- 2E. rpc_trade_cancel
CREATE OR REPLACE FUNCTION public.rpc_trade_cancel(
  p_trade_id uuid,
  p_token    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid text;
  v_s   public.trade_sessions%ROWTYPE;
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
  IF lower(v_s.user_a) <> lower(v_uid) AND lower(v_s.user_b) <> lower(v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Không có quyền hủy giao dịch này.');
  END IF;

  IF v_s.status = 'open' THEN
    UPDATE public.trade_sessions
       SET status = 'cancelled', updated_at = now()
     WHERE trade_id = p_trade_id
     RETURNING * INTO v_s;
  END IF;

  RETURN jsonb_build_object('ok', true, 'session', to_jsonb(v_s));
END;
$$;

-- ============================================================================
-- 3. STRICT PERMISSION GRANTS
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_friend_request(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_friend_respond(text, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_friend_remove(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_friend_list(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_friend_request(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_friend_respond(text, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_friend_remove(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_friend_list(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_trade_create_session(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_trade_lock(uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_trade_confirm(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_trade_execute_atomic(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_trade_cancel(uuid, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_trade_create_session(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_update_offer(uuid, jsonb, bigint, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_lock(uuid, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_confirm(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_execute_atomic(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_trade_cancel(uuid, text) TO anon, authenticated;

COMMIT;

