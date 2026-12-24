-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 009: PERSISTENT 1-1 PRIVATE MESSAGES & DUNGEON WAVE DEDUP
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Security guarantees:
--   1. public.private_messages has RLS ENABLED with DENY-ALL direct access and
--      REVOKE ALL from PUBLIC, anon, authenticated (strangers can NEVER snoop DMs!).
--   2. All DM operations go strictly through 4 SECURITY DEFINER RPCs authenticated
--      via app_private.resolve_actor_user_id(p_token):
--        - rpc_private_chat_send(p_receiver_user_id, p_content, p_token)
--        - rpc_private_chat_list_threads(p_token)
--        - rpc_private_chat_get_history(p_partner_user_id, p_limit, p_token)
--        - rpc_private_chat_mark_read(p_partner_user_id, p_token)
--   3. public.dungeon_announce_waves locks portal announcements strictly to at most
--      1 consolidated row per wave_key (eliminates multi-client world_chat_messages spam!).
--   4. Registers zero-404 auto-discovery marker in world_global_registry (item_id='private_messages').
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLE: public.private_messages (Permanent 1-1 Player-to-Player DMs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.private_messages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id   text NOT NULL,
  receiver_user_id text NOT NULL,
  sender_name      text NOT NULL DEFAULT 'Tu Sĩ',
  receiver_name    text NOT NULL DEFAULT 'Tu Sĩ',
  content          text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 300),
  is_read          boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (lower(sender_user_id) <> lower(receiver_user_id))
);

CREATE INDEX IF NOT EXISTS idx_private_messages_pair_time
  ON public.private_messages (
    LEAST(lower(sender_user_id), lower(receiver_user_id)),
    GREATEST(lower(sender_user_id), lower(receiver_user_id)),
    created_at DESC
  );

CREATE INDEX IF NOT EXISTS idx_private_messages_receiver_unread
  ON public.private_messages (lower(receiver_user_id), is_read, created_at DESC);

-- Strict RLS Deny-All: ZERO direct client SELECT/INSERT/UPDATE/DELETE!
ALTER TABLE public.private_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.private_messages FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS private_messages_deny_all ON public.private_messages;
CREATE POLICY private_messages_deny_all ON public.private_messages
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- ============================================================================
-- 2. RPC 1: rpc_private_chat_send (Self-DM block, XSS sanitize, Rate-Limit)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_private_chat_send(
  p_receiver_user_id text,
  p_content          text,
  p_token            text DEFAULT NULL,
  p_receiver_name    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_sender_uid   text;
  v_recv_uid     text := btrim(COALESCE(p_receiver_user_id, ''));
  v_clean_body   text := public.sanitize_game_text(COALESCE(p_content, ''), 260);
  v_sender_name  text := 'Tu Sĩ';
  v_recv_name    text := public.sanitize_game_text(COALESCE(p_receiver_name, 'Tu Sĩ'), 32);
  v_recent_cnt   integer := 0;
  v_inserted     public.private_messages%ROWTYPE;
BEGIN
  v_sender_uid := app_private.resolve_actor_user_id(p_token);
  IF v_sender_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF v_recv_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_RECEIVER', 'error', 'Thiếu người nhận tin nhắn riêng.');
  END IF;

  IF lower(v_sender_uid) = lower(v_recv_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SELF_DM_FORBIDDEN', 'error', 'Không thể tự nhắn tin riêng cho chính mình.');
  END IF;

  IF char_length(v_clean_body) < 1 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EMPTY_CONTENT', 'error', 'Nội dung tin nhắn không được để trống.');
  END IF;

  -- Server-side rate limit: max 12 DMs per 10 seconds per sender
  SELECT count(*) INTO v_recent_cnt
    FROM public.private_messages
   WHERE lower(sender_user_id) = lower(v_sender_uid)
     AND created_at >= now() - interval '10 seconds';

  IF v_recent_cnt >= 12 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'error', 'Bạn đang nhắn quá nhanh — vui lòng đợi vài giây.');
  END IF;

  -- Resolve canonical display names from player_profiles if available
  SELECT COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Tu Sĩ')
    INTO v_sender_name
    FROM public.player_profiles
   WHERE lower(id::text) = lower(v_sender_uid)
   LIMIT 1;
  v_sender_name := public.sanitize_game_text(COALESCE(v_sender_name, 'Tu Sĩ'), 32);

  IF v_recv_name = '' OR v_recv_name = 'Tu Sĩ' THEN
    SELECT COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Tu Sĩ')
      INTO v_recv_name
      FROM public.player_profiles
     WHERE lower(id::text) = lower(v_recv_uid)
     LIMIT 1;
    v_recv_name := public.sanitize_game_text(COALESCE(v_recv_name, 'Tu Sĩ'), 32);
  END IF;

  INSERT INTO public.private_messages (
    sender_user_id, receiver_user_id, sender_name, receiver_name, content, is_read
  ) VALUES (
    v_sender_uid, v_recv_uid, v_sender_name, v_recv_name, v_clean_body, false
  )
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object(
    'ok', true,
    'message', to_jsonb(v_inserted)
  );
END;
$$;

-- ============================================================================
-- 3. RPC 2: rpc_private_chat_list_threads (All 1-1 DM Partners + Unread Counts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_private_chat_list_threads(
  p_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid     text;
  v_threads jsonb := '[]'::jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'threads', '[]'::jsonb);
  END IF;

  WITH scoped AS (
    SELECT
      CASE WHEN lower(sender_user_id) = lower(v_uid) THEN receiver_user_id ELSE sender_user_id END AS partner_id,
      CASE WHEN lower(sender_user_id) = lower(v_uid) THEN receiver_name ELSE sender_name END AS partner_name,
      content,
      created_at,
      (lower(receiver_user_id) = lower(v_uid) AND NOT is_read) AS is_unread
    FROM public.private_messages
    WHERE lower(sender_user_id) = lower(v_uid)
       OR lower(receiver_user_id) = lower(v_uid)
  ),
  ranked AS (
    SELECT
      partner_id,
      partner_name,
      content AS last_content,
      created_at AS last_at,
      ROW_NUMBER() OVER (PARTITION BY lower(partner_id) ORDER BY created_at DESC) AS rn,
      SUM(CASE WHEN is_unread THEN 1 ELSE 0 END) OVER (PARTITION BY lower(partner_id)) AS unread_count
    FROM scoped
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'partner_user_id', partner_id,
        'partner_name', partner_name,
        'last_content', last_content,
        'last_at', last_at,
        'unread_count', unread_count
      ) ORDER BY last_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_threads
  FROM ranked
  WHERE rn = 1;

  RETURN jsonb_build_object('ok', true, 'threads', v_threads);
END;
$$;

-- ============================================================================
-- 4. RPC 3: rpc_private_chat_get_history (Strictly Scoped to Actor <-> Partner)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_private_chat_get_history(
  p_partner_user_id text,
  p_limit           integer DEFAULT 100,
  p_token           text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid   text;
  v_pid   text := btrim(COALESCE(p_partner_user_id, ''));
  v_lim   integer := GREATEST(1, LEAST(300, COALESCE(p_limit, 100)));
  v_msgs  jsonb := '[]'::jsonb;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'messages', '[]'::jsonb);
  END IF;
  IF v_pid = '' THEN
    RETURN jsonb_build_object('ok', true, 'messages', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(sub.row_json ORDER BY sub.created_at ASC), '[]'::jsonb)
    INTO v_msgs
    FROM (
      SELECT to_jsonb(pm) AS row_json, pm.created_at
        FROM public.private_messages pm
       WHERE (lower(pm.sender_user_id) = lower(v_uid) AND lower(pm.receiver_user_id) = lower(v_pid))
          OR (lower(pm.sender_user_id) = lower(v_pid) AND lower(pm.receiver_user_id) = lower(v_uid))
       ORDER BY pm.created_at DESC
       LIMIT v_lim
    ) sub;

  RETURN jsonb_build_object('ok', true, 'messages', v_msgs);
END;
$$;

-- ============================================================================
-- 5. RPC 4: rpc_private_chat_mark_read
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_private_chat_mark_read(
  p_partner_user_id text,
  p_token           text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid     text;
  v_pid     text := btrim(COALESCE(p_partner_user_id, ''));
  v_updated integer := 0;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  UPDATE public.private_messages
     SET is_read = true
   WHERE lower(receiver_user_id) = lower(v_uid)
     AND lower(sender_user_id) = lower(v_pid)
     AND is_read = false;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'marked_count', v_updated);
END;
$$;

-- ============================================================================
-- 6. DUNGEON ANNOUNCEMENT WAVE DEDUP (Eliminates Per-Dungeon Chat Spam!)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dungeon_announce_waves (
  wave_key     text PRIMARY KEY,
  summary_text text NOT NULL,
  announced_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dungeon_announce_waves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dungeon_announce_waves FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS dungeon_announce_waves_deny_all ON public.dungeon_announce_waves;
CREATE POLICY dungeon_announce_waves_deny_all ON public.dungeon_announce_waves
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Upgrade rpc_dungeon_sync_or_open_portal (if dungeon_instances exists) so it NEVER spams world_chat_messages!
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'dungeon_instances'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.rpc_dungeon_sync_or_open_portal(
        p_dungeon_id   text,
        p_tier         integer DEFAULT 1,
        p_max_floors   integer DEFAULT 8,
        p_dungeon_name text    DEFAULT '',
        p_token        text    DEFAULT NULL
      )
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, app_private
      AS $body$
      DECLARE
        v_existing public.dungeon_instances%ROWTYPE;
        v_created  public.dungeon_instances%ROWTYPE;
        v_max_p    integer;
        v_floors   integer;
        v_dname    text;
        v_wave_key  text;
        v_wave_rows integer := 0;
      BEGIN
        UPDATE public.dungeon_instances
           SET status        = CASE WHEN player_count > 0 THEN 'closed_running' ELSE 'failed' END,
               closed_reason = CASE WHEN player_count >= max_players THEN 'full' ELSE 'timeout_15m' END,
               started_at    = CASE WHEN player_count > 0 THEN COALESCE(started_at, now()) ELSE started_at END
         WHERE status = 'open_recruiting'
           AND (now() >= gate_closes_at OR player_count >= max_players);

        SELECT * INTO v_existing
          FROM public.dungeon_instances
         WHERE dungeon_id = p_dungeon_id
           AND status = 'open_recruiting'
           AND now() < gate_closes_at
           AND player_count < max_players
         ORDER BY opened_at DESC
         LIMIT 1;

        IF FOUND THEN
          RETURN jsonb_build_object('ok', true, 'created', false, 'instance', to_jsonb(v_existing));
        END IF;

        v_max_p  := app_private.dungeon_tier_max_players(GREATEST(1, LEAST(5, COALESCE(p_tier, 1))));
        v_floors := GREATEST(8, LEAST(20, COALESCE(p_max_floors, 8)));
        v_dname  := public.sanitize_game_text(COALESCE(NULLIF(p_dungeon_name, ''), p_dungeon_id), 64);

        INSERT INTO public.dungeon_instances (
          dungeon_id, dungeon_name, tier, max_players, player_count,
          status, opened_at, gate_closes_at, current_floor, max_floors, seed
        ) VALUES (
          p_dungeon_id, v_dname, GREATEST(1, LEAST(5, COALESCE(p_tier, 1))), v_max_p, 0,
          'open_recruiting', now(), now() + interval '15 minutes', 1, v_floors,
          (extract(epoch from now())::bigint * 131 + floor(random() * 9999)::bigint)
        )
        RETURNING * INTO v_created;

        -- Wave-level deduplication: at most 1 single consolidated notice per 15-min wave window (NEVER spam per dungeon!)
        v_wave_key := 'wave_' || floor(extract(epoch from now()) / 900)::bigint::text;
        INSERT INTO public.dungeon_announce_waves (wave_key, summary_text)
        VALUES (v_wave_key, format('🌀 Đợt Mở Cổng Bí Cảnh mới đã khai mở (15 phút)! Mở Sảnh 100 Bí Cảnh để xem toàn bộ cổng đang mở.'))
        ON CONFLICT (wave_key) DO NOTHING;
        GET DIAGNOSTICS v_wave_rows = ROW_COUNT;

        RETURN jsonb_build_object('ok', true, 'created', true, 'wave_announced', (v_wave_rows > 0), 'instance', to_jsonb(v_created));
      END;
      $body$;
    $fn$;
  END IF;
END $$;

-- Grants for all 4 Private Chat RPCs
REVOKE ALL ON FUNCTION public.rpc_private_chat_send(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_private_chat_list_threads(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_private_chat_get_history(text, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_private_chat_mark_read(text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rpc_private_chat_send(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_private_chat_list_threads(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_private_chat_get_history(text, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_private_chat_mark_read(text, text) TO anon, authenticated;

-- Register zero-404 auto-discovery marker in world_global_registry (exact column: item_id)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'world_global_registry'
  ) THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES (
      'system_schema:private_messages',
      'system_schema',
      'private_messages',
      'system',
      'Migration 009 (1-1 Private Messages & Wave Dedup)',
      false,
      jsonb_build_object('version', 9)
    )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;

COMMIT;

