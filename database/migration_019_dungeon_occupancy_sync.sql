-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 019: AUTHORITATIVE DUNGEON OCCUPANCY & SERVER CLOCK
--
-- Strictly additive & idempotent (ZERO destructive DDL/DML statements).
-- Establishes a single authoritative source of truth for all 100 Dungeons:
--   1. `public.dungeon_portal_occupancy`: tracks active players per
--      `(dungeon_id, cycle_key, user_id)` with 45s heartbeat staleness expiry,
--      RLS enabled, and `supabase_realtime` publication active.
--   2. `public.rpc_dungeon_join`: advisory-locked atomic join (auto-expires
--      stale >45s rows, auto-leaves previous portal, enforces `activeCount < max`).
--   3. `public.rpc_dungeon_leave`: soft-leaves active occupancy & returns fresh count.
--   4. `public.rpc_dungeon_heartbeat`: refreshes `last_seen_at`, expires stale rows,
--      returns fresh `activeCount` & `serverNowMs`.
--   5. `public.rpc_dungeon_lobby_snapshot`: single-packet `serverNowMs` +
--      `countsByDungeon` map for instant Server Clock + Lobby parity across clients.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dungeon_portal_occupancy (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dungeon_id     integer NOT NULL,
  cycle_key      text NOT NULL,
  user_id        text NOT NULL,
  character_name text NOT NULL DEFAULT 'Tu Sĩ',
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'expired')),
  joined_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  left_at        timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dungeon_occupancy_unique_user
  ON public.dungeon_portal_occupancy (dungeon_id, cycle_key, user_id);

CREATE INDEX IF NOT EXISTS idx_dungeon_occupancy_active
  ON public.dungeon_portal_occupancy (cycle_key, status, last_seen_at);

CREATE INDEX IF NOT EXISTS idx_dungeon_occupancy_dungeon_active
  ON public.dungeon_portal_occupancy (dungeon_id, status, last_seen_at);

CREATE INDEX IF NOT EXISTS idx_dungeon_occupancy_user_active
  ON public.dungeon_portal_occupancy (user_id, status);

ALTER TABLE public.dungeon_portal_occupancy ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dungeon_portal_occupancy FROM PUBLIC;
GRANT SELECT ON TABLE public.dungeon_portal_occupancy TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename  = 'dungeon_portal_occupancy'
       AND policyname = 'dungeon_occupancy_public_read'
  ) THEN
    CREATE POLICY dungeon_occupancy_public_read
      ON public.dungeon_portal_occupancy
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
         FROM pg_publication_tables
        WHERE pubname    = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename  = 'dungeon_portal_occupancy'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dungeon_portal_occupancy;
  END IF;
END $$;

-- 1) Authoritative Join RPC
CREATE OR REPLACE FUNCTION public.rpc_dungeon_join(
  p_dungeon_id     integer,
  p_cycle_key      text,
  p_character_name text,
  p_max_players    integer,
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
  v_max           integer := GREATEST(1, LEAST(100, COALESCE(p_max_players, 25)));
  v_already_in    boolean := false;
  v_active_count  integer := 0;
  v_members       jsonb := '[]'::jsonb;
  v_now_ms        bigint;
  v_prev_row      record;
  v_prev_dg_id    integer := NULL;
  v_prev_cycle    text := NULL;
  v_prev_count    integer := 0;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_dungeon_id IS NULL OR p_dungeon_id < 1 OR p_dungeon_id > 100 OR v_cycle = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thông tin cổng Bí Cảnh không hợp lệ.');
  END IF;
  IF v_name = '' THEN v_name := 'Tu Sĩ'; END IF;

  -- Serialize joins per portal cycle to prevent exceeding max_players under concurrent clicks
  PERFORM pg_advisory_xact_lock(hashtext('dungeon_occ_' || p_dungeon_id::text || '_' || v_cycle));

  -- Soft-expire disconnected players (>45s without heartbeat)
  UPDATE public.dungeon_portal_occupancy
     SET status  = 'expired',
         left_at = now()
   WHERE dungeon_id   = p_dungeon_id
     AND cycle_key    = v_cycle
     AND status       = 'active'
     AND last_seen_at < now() - interval '45 seconds';

  -- Auto-leave any OTHER active portal held by this player so 1 user is never double-counted
  SELECT dungeon_id, cycle_key
    INTO v_prev_row
    FROM public.dungeon_portal_occupancy
   WHERE user_id = v_uid
     AND status  = 'active'
     AND (dungeon_id <> p_dungeon_id OR cycle_key <> v_cycle)
   LIMIT 1;

  IF FOUND THEN
    v_prev_dg_id := v_prev_row.dungeon_id;
    v_prev_cycle := v_prev_row.cycle_key;
    UPDATE public.dungeon_portal_occupancy
       SET status       = 'left',
           left_at      = now(),
           last_seen_at = now()
     WHERE user_id = v_uid
       AND status  = 'active'
       AND (dungeon_id <> p_dungeon_id OR cycle_key <> v_cycle);

    SELECT count(*)::integer INTO v_prev_count
      FROM public.dungeon_portal_occupancy
     WHERE dungeon_id   = v_prev_dg_id
       AND cycle_key    = v_prev_cycle
       AND status       = 'active'
       AND last_seen_at >= now() - interval '45 seconds';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.dungeon_portal_occupancy
     WHERE dungeon_id = p_dungeon_id
       AND cycle_key  = v_cycle
       AND user_id    = v_uid
       AND status     = 'active'
  ) INTO v_already_in;

  SELECT count(*)::integer INTO v_active_count
    FROM public.dungeon_portal_occupancy
   WHERE dungeon_id   = p_dungeon_id
     AND cycle_key    = v_cycle
     AND status       = 'active'
     AND last_seen_at >= now() - interval '45 seconds';

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  IF NOT v_already_in AND v_active_count >= v_max THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DUNGEON_FULL',
      'error', format('Bí Cảnh đã đủ %s/%s người!', v_active_count, v_max),
      'dungeonId', p_dungeon_id,
      'cycleKey', v_cycle,
      'activeCount', v_active_count,
      'maxPlayers', v_max,
      'serverNowMs', v_now_ms
    );
  END IF;

  INSERT INTO public.dungeon_portal_occupancy (
    dungeon_id, cycle_key, user_id, character_name, status, joined_at, last_seen_at, left_at
  )
  VALUES (
    p_dungeon_id, v_cycle, v_uid, v_name, 'active', now(), now(), NULL
  )
  ON CONFLICT (dungeon_id, cycle_key, user_id) DO UPDATE
    SET status         = 'active',
        character_name = EXCLUDED.character_name,
        last_seen_at   = now(),
        left_at        = NULL;

  SELECT count(*)::integer,
         COALESCE(
           jsonb_agg(
             jsonb_build_object('userId', user_id, 'name', character_name)
             ORDER BY joined_at ASC
           ),
           '[]'::jsonb
         )
    INTO v_active_count, v_members
    FROM public.dungeon_portal_occupancy
   WHERE dungeon_id   = p_dungeon_id
     AND cycle_key    = v_cycle
     AND status       = 'active'
     AND last_seen_at >= now() - interval '45 seconds';

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'rejoined', v_already_in,
    'dungeonId', p_dungeon_id,
    'cycleKey', v_cycle,
    'activeCount', v_active_count,
    'maxPlayers', v_max,
    'members', v_members,
    'prevDungeonId', v_prev_dg_id,
    'prevCycleKey', v_prev_cycle,
    'prevActiveCount', v_prev_count,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 2) Authoritative Leave RPC
CREATE OR REPLACE FUNCTION public.rpc_dungeon_leave(
  p_dungeon_id integer DEFAULT NULL,
  p_cycle_key  text DEFAULT NULL,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid          text;
  v_cycle        text := NULLIF(btrim(COALESCE(p_cycle_key, '')), '');
  v_dg_id        integer := p_dungeon_id;
  v_eff_cycle    text := v_cycle;
  v_active_count integer := 0;
  v_now_ms       bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF v_dg_id IS NULL OR v_eff_cycle IS NULL THEN
    SELECT dungeon_id, cycle_key
      INTO v_dg_id, v_eff_cycle
      FROM public.dungeon_portal_occupancy
     WHERE user_id = v_uid
       AND status  = 'active'
       AND (p_dungeon_id IS NULL OR dungeon_id = p_dungeon_id)
     ORDER BY last_seen_at DESC
     LIMIT 1;
  END IF;

  IF v_dg_id IS NOT NULL AND v_eff_cycle IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('dungeon_occ_' || v_dg_id::text || '_' || v_eff_cycle));
    UPDATE public.dungeon_portal_occupancy
       SET status  = 'expired',
           left_at = now()
     WHERE dungeon_id   = v_dg_id
       AND cycle_key    = v_eff_cycle
       AND status       = 'active'
       AND last_seen_at < now() - interval '45 seconds';
  END IF;

  UPDATE public.dungeon_portal_occupancy
     SET status       = 'left',
         left_at      = now(),
         last_seen_at = now()
   WHERE user_id = v_uid
     AND status  = 'active'
     AND (p_dungeon_id IS NULL OR dungeon_id = p_dungeon_id)
     AND (v_cycle IS NULL OR cycle_key = v_cycle);

  IF v_dg_id IS NOT NULL AND v_eff_cycle IS NOT NULL THEN
    SELECT count(*)::integer INTO v_active_count
      FROM public.dungeon_portal_occupancy
     WHERE dungeon_id   = v_dg_id
       AND cycle_key    = v_eff_cycle
       AND status       = 'active'
       AND last_seen_at >= now() - interval '45 seconds';
  END IF;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'dungeonId', v_dg_id,
    'cycleKey', v_eff_cycle,
    'activeCount', v_active_count,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 3) Authoritative 15s Heartbeat + Stale 45s Sweeper RPC
CREATE OR REPLACE FUNCTION public.rpc_dungeon_heartbeat(
  p_dungeon_id integer,
  p_cycle_key  text,
  p_token      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid          text;
  v_cycle        text := btrim(COALESCE(p_cycle_key, ''));
  v_active_count integer := 0;
  v_now_ms       bigint;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;
  IF p_dungeon_id IS NULL OR v_cycle = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã Bí Cảnh.');
  END IF;

  UPDATE public.dungeon_portal_occupancy
     SET last_seen_at = now()
   WHERE dungeon_id = p_dungeon_id
     AND cycle_key  = v_cycle
     AND user_id    = v_uid
     AND status     = 'active';

  UPDATE public.dungeon_portal_occupancy
     SET status  = 'expired',
         left_at = now()
   WHERE dungeon_id   = p_dungeon_id
     AND cycle_key    = v_cycle
     AND status       = 'active'
     AND last_seen_at < now() - interval '45 seconds';

  SELECT count(*)::integer INTO v_active_count
    FROM public.dungeon_portal_occupancy
   WHERE dungeon_id   = p_dungeon_id
     AND cycle_key    = v_cycle
     AND status       = 'active'
     AND last_seen_at >= now() - interval '45 seconds';

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'dungeonId', p_dungeon_id,
    'cycleKey', v_cycle,
    'activeCount', v_active_count,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- 4) Authoritative Lobby Snapshot + Server Clock RPC (callable by anon & authenticated)
CREATE OR REPLACE FUNCTION public.rpc_dungeon_lobby_snapshot(
  p_cycle_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_cycle  text := NULLIF(btrim(COALESCE(p_cycle_key, '')), '');
  v_counts jsonb := '{}'::jsonb;
  v_now_ms bigint;
BEGIN
  -- Sweep expired rows cleanly so snapshot & realtime table stay accurate
  UPDATE public.dungeon_portal_occupancy
     SET status  = 'expired',
         left_at = now()
   WHERE status       = 'active'
     AND last_seen_at < now() - interval '45 seconds';

  SELECT COALESCE(
           jsonb_object_agg(
             agg.dungeon_id::text,
             jsonb_build_object(
               'activeCount', agg.active_count,
               'cycleKey', agg.cycle_key,
               'members', agg.members
             )
           ),
           '{}'::jsonb
         )
    INTO v_counts
    FROM (
      SELECT dungeon_id,
             max(cycle_key) AS cycle_key,
             count(*)::integer AS active_count,
             jsonb_agg(
               jsonb_build_object('userId', user_id, 'name', character_name)
               ORDER BY joined_at ASC
             ) AS members
        FROM public.dungeon_portal_occupancy
       WHERE status       = 'active'
         AND last_seen_at >= now() - interval '45 seconds'
         AND (v_cycle IS NULL OR cycle_key = v_cycle)
       GROUP BY dungeon_id
    ) agg;

  v_now_ms := floor(extract(epoch FROM now()) * 1000)::bigint;

  RETURN jsonb_build_object(
    'ok', true,
    'serverNowMs', v_now_ms,
    'countsByDungeon', v_counts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_dungeon_join(integer, text, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_join(integer, text, text, integer, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_leave(integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_leave(integer, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_heartbeat(integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_heartbeat(integer, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_dungeon_lobby_snapshot(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_lobby_snapshot(text) TO anon, authenticated;

