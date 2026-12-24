-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 007: 100 TIMED-PORTAL DUNGEONS & ANTI-CHEAT RPCs
--
-- Target: Supabase PostgreSQL (100% idempotent — safe to re-run)
-- Architecture:
--   - 5 Tiers with EXACT capacities: T1=30, T2=15, T3=20, T4=25, T5=40 players.
--   - Strict 15-minute server-clock recruiting gate: closes IMMEDIATELY on
--     reaching max_players ('full') OR when now() >= gate_closes_at ('timeout_15m').
--   - 100% RLS enabled on all 4 tables; direct client INSERT/UPDATE/DELETE REVOKED.
--   - public.dungeon_instances added to `supabase_realtime` (REPLICA IDENTITY FULL).
--   - Server-authoritative reward rolls inside PostgreSQL with anti-AFK (<1%),
--     anti-KS (<3%), anti-double-chest, anti-fake-DPS/1-hit (logs public.cheat_flags),
--     and PRIMARY KEY(instance_id, user_id) anti-rollback/double-claim lock.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLES (RLS 100% ENABLED, DIRECT WRITES REVOKED)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dungeon_instances (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dungeon_id      text NOT NULL,
  dungeon_name    text NOT NULL DEFAULT '',
  tier            integer NOT NULL CHECK (tier BETWEEN 1 AND 5),
  max_players     integer NOT NULL CHECK (max_players IN (15, 20, 25, 30, 40)),
  player_count    integer NOT NULL DEFAULT 0 CHECK (player_count >= 0),
  status          text NOT NULL DEFAULT 'open_recruiting'
                  CHECK (status IN ('open_recruiting', 'closed_running', 'cleared', 'failed')),
  opened_at       timestamptz NOT NULL DEFAULT now(),
  gate_closes_at  timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  closed_reason   text CHECK (closed_reason IS NULL OR closed_reason IN ('full', 'timeout_15m')),
  started_at      timestamptz,
  cleared_at      timestamptz,
  current_floor   integer NOT NULL DEFAULT 1 CHECK (current_floor >= 1),
  max_floors      integer NOT NULL CHECK (max_floors BETWEEN 8 AND 20),
  floor_started_at timestamptz NOT NULL DEFAULT now(),
  seed            bigint NOT NULL DEFAULT 1,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dungeon_instances_status_open
  ON public.dungeon_instances (status, gate_closes_at DESC);

CREATE INDEX IF NOT EXISTS idx_dungeon_instances_dungeon_id
  ON public.dungeon_instances (dungeon_id, opened_at DESC);

CREATE TABLE IF NOT EXISTS public.dungeon_participants (
  instance_id           uuid NOT NULL REFERENCES public.dungeon_instances(id) ON DELETE CASCADE,
  user_id               text NOT NULL,
  player_name           text NOT NULL DEFAULT 'Tu Sĩ',
  combat_power_snapshot bigint NOT NULL DEFAULT 100 CHECK (combat_power_snapshot >= 1),
  damage_dealt          bigint NOT NULL DEFAULT 0 CHECK (damage_dealt >= 0),
  damage_tanked         bigint NOT NULL DEFAULT 0 CHECK (damage_tanked >= 0),
  healing_done          bigint NOT NULL DEFAULT 0 CHECK (healing_done >= 0),
  contribution_score    bigint NOT NULL DEFAULT 0 CHECK (contribution_score >= 0),
  revives_used          integer NOT NULL DEFAULT 0 CHECK (revives_used BETWEEN 0 AND 3),
  is_killer             boolean NOT NULL DEFAULT false,
  joined_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_dungeon_participants_score
  ON public.dungeon_participants (instance_id, contribution_score DESC);

CREATE TABLE IF NOT EXISTS public.dungeon_run_claims (
  instance_id    uuid NOT NULL REFERENCES public.dungeon_instances(id) ON DELETE CASCADE,
  user_id        text NOT NULL,
  rank_position  integer NOT NULL CHECK (rank_position >= 1),
  reward_tier    text NOT NULL
                 CHECK (reward_tier IN ('main_chest', 'top_4_10', 'top_11_40', 'afk_zero', 'cheat_revoked')),
  reward_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  claimed_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (instance_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.dungeon_daily_entries (
  user_id    text NOT NULL,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  tier       integer NOT NULL CHECK (tier BETWEEN 1 AND 5),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  PRIMARY KEY (user_id, entry_date, tier)
);

-- Strict RLS & Permissions across all 4 tables
ALTER TABLE public.dungeon_instances    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_run_claims   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dungeon_daily_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dungeon_instances     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dungeon_participants  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dungeon_run_claims    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dungeon_daily_entries FROM PUBLIC, anon, authenticated;

-- Public read for live portal list & live top-40 leaderboard; claims & daily entries strictly via RPC
GRANT SELECT ON TABLE public.dungeon_instances    TO anon, authenticated;
GRANT SELECT ON TABLE public.dungeon_participants TO anon, authenticated;

DROP POLICY IF EXISTS dungeon_instances_public_read ON public.dungeon_instances;
CREATE POLICY dungeon_instances_public_read ON public.dungeon_instances
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS dungeon_participants_public_read ON public.dungeon_participants;
CREATE POLICY dungeon_participants_public_read ON public.dungeon_participants
  FOR SELECT TO anon, authenticated USING (true);

-- Enable Supabase Realtime on public.dungeon_instances
ALTER TABLE public.dungeon_instances REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'dungeon_instances'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.dungeon_instances;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. PRIVATE HELPERS (Exact Tier Capacities, Server-Side Loot Roll & Daily Caps)
-- ============================================================================

CREATE OR REPLACE FUNCTION app_private.dungeon_tier_max_players(p_tier integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_tier
    WHEN 1 THEN 30
    WHEN 2 THEN 15
    WHEN 3 THEN 20
    WHEN 4 THEN 25
    WHEN 5 THEN 40
    ELSE 30
  END;
$$;

CREATE OR REPLACE FUNCTION app_private.dungeon_roll_chest_rarity(
  p_tier       integer,
  p_reward_tier text
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_r numeric := random() * 100.0;
BEGIN
  IF p_reward_tier = 'main_chest' THEN
    -- Exact locked probabilities: Divine = 0% (T1-T3), strictly 5% (T4-T5)!
    IF p_tier = 1 THEN
      RETURN CASE WHEN v_r < 75.0 THEN 'common' ELSE 'rare' END;
    ELSIF p_tier = 2 THEN
      RETURN CASE WHEN v_r < 45.0 THEN 'common' WHEN v_r < 85.0 THEN 'rare' ELSE 'high' END;
    ELSIF p_tier = 3 THEN
      RETURN CASE WHEN v_r < 15.0 THEN 'common' WHEN v_r < 60.0 THEN 'rare' WHEN v_r < 90.0 THEN 'high' ELSE 'epic' END;
    ELSIF p_tier = 4 THEN
      RETURN CASE WHEN v_r < 25.0 THEN 'rare' WHEN v_r < 70.0 THEN 'high' WHEN v_r < 95.0 THEN 'epic' ELSE 'divine' END;
    ELSE
      -- Tier 5 Max Level: 35% High / 60% Epic / 5% Divine
      RETURN CASE WHEN v_r < 35.0 THEN 'high' WHEN v_r < 95.0 THEN 'epic' ELSE 'divine' END;
    END IF;
  ELSIF p_reward_tier = 'top_4_10' THEN
    -- Top 4-10: strictly capped at Common -> High (0% Epic, 0% Divine)
    IF p_tier <= 1 THEN
      RETURN CASE WHEN v_r < 75.0 THEN 'common' ELSE 'rare' END;
    ELSIF p_tier = 2 THEN
      RETURN CASE WHEN v_r < 50.0 THEN 'common' WHEN v_r < 88.0 THEN 'rare' ELSE 'high' END;
    ELSE
      RETURN CASE WHEN v_r < 25.0 THEN 'common' WHEN v_r < 70.0 THEN 'rare' ELSE 'high' END;
    END IF;
  ELSIF p_reward_tier = 'top_11_40' THEN
    -- Top 11-40: Participation gift capped at Common -> Rare (0% High/Epic/Divine)
    RETURN CASE WHEN v_r < 70.0 THEN 'common' ELSE 'rare' END;
  END IF;
  RETURN 'none';
END;
$$;

REVOKE ALL ON FUNCTION app_private.dungeon_tier_max_players(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.dungeon_roll_chest_rarity(integer, text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. RPC 1: rpc_dungeon_sync_or_open_portal (Auto-close expired + Open 15m Portal)
-- ============================================================================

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
AS $$
DECLARE
  v_existing public.dungeon_instances%ROWTYPE;
  v_created  public.dungeon_instances%ROWTYPE;
  v_max_p    integer;
  v_floors   integer;
  v_dname    text;
  v_msg      text;
BEGIN
  -- 1) Sweep any expired or full open_recruiting portals globally using server clock now()
  UPDATE public.dungeon_instances
     SET status        = CASE WHEN player_count > 0 THEN 'closed_running' ELSE 'failed' END,
         closed_reason = CASE WHEN player_count >= max_players THEN 'full' ELSE 'timeout_15m' END,
         started_at    = CASE WHEN player_count > 0 THEN COALESCE(started_at, now()) ELSE started_at END
   WHERE status = 'open_recruiting'
     AND (now() >= gate_closes_at OR player_count >= max_players);

  IF p_dungeon_id IS NULL OR btrim(p_dungeon_id) = '' THEN
    RETURN jsonb_build_object('ok', true, 'swept', true);
  END IF;

  -- 2) Return existing open portal for this dungeon if still open
  SELECT * INTO v_existing
    FROM public.dungeon_instances
   WHERE dungeon_id = p_dungeon_id
     AND status = 'open_recruiting'
     AND now() < gate_closes_at
     AND player_count < max_players
   ORDER BY opened_at DESC
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'created', false,
      'instance', to_jsonb(v_existing),
      'server_now_ms', (extract(epoch from now()) * 1000)::bigint
    );
  END IF;

  -- 3) Create a brand-new 15-minute recruiting portal
  v_max_p  := app_private.dungeon_tier_max_players(GREATEST(1, LEAST(5, COALESCE(p_tier, 1))));
  v_floors := GREATEST(8, LEAST(20, COALESCE(p_max_floors, 8)));
  v_dname  := COALESCE(NULLIF(public.sanitize_game_text(p_dungeon_name, 60), ''), p_dungeon_id);

  INSERT INTO public.dungeon_instances (
    dungeon_id, dungeon_name, tier, max_players, player_count,
    status, opened_at, gate_closes_at, current_floor, max_floors, seed
  )
  VALUES (
    p_dungeon_id, v_dname, GREATEST(1, LEAST(5, COALESCE(p_tier, 1))), v_max_p, 0,
    'open_recruiting', now(), now() + interval '15 minutes', 1, v_floors,
    (extract(epoch from now())::bigint % 2147483647)
  )
  RETURNING * INTO v_created;

  -- Broadcast global announcement into world_chat_messages (highlights High-Tier Bậc 4 & 5!)
  v_msg := CASE
    WHEN v_created.tier >= 4 THEN
      format('🔥 [Thông Báo Toàn Server] Bí Cảnh Cấp Cao [%s] (Bậc %s) đã mở cửa! Thời gian vào cổng: 15 phút (Tối đa %s người) — Đủ người hoặc hết 15 phút cổng sẽ lập tức đóng!', v_dname, v_created.tier, v_max_p)
    ELSE
      format('🌀 [Thông Báo Bí Cảnh] [%s] (Bậc %s) đã mở cửa trong 15 phút (Tối đa %s người)! Nhanh chóng báo danh trước khi cổng đóng!', v_dname, v_created.tier, v_max_p)
  END;

  IF to_regclass('public.world_chat_messages') IS NOT NULL THEN
    INSERT INTO public.world_chat_messages (channel, sender_id, sender_name, message_text)
    VALUES ('system', 'system', 'Thiên Đạo', v_msg);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'created', true,
    'instance', to_jsonb(v_created),
    'broadcast', v_msg,
    'server_now_ms', (extract(epoch from now()) * 1000)::bigint
  );
END;
$$;

-- ============================================================================
-- 4. RPC 2: rpc_dungeon_enter_portal (FOR UPDATE Atomic Join + Instant Full Close)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_dungeon_enter_portal(
  p_instance_id uuid,
  p_token       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid        text;
  v_inst       public.dungeon_instances%ROWTYPE;
  v_save       public.game_saves%ROWTYPE;
  v_lv         integer := 1;
  v_power      bigint := 120;
  v_pname      text := 'Tu Sĩ';
  v_daily_cap  integer;
  v_daily_used integer := 0;
  v_already    boolean := false;
  v_new_count  integer;
  v_closed_now boolean := false;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL OR v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập tài khoản trực tuyến hợp lệ.');
  END IF;

  -- Lock instance row atomically to prevent race conditions when players join simultaneously!
  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy phiên Bí Cảnh này.');
  END IF;

  -- Already inside this instance? Allow idempotent re-entry if still running/open
  SELECT EXISTS (
    SELECT 1 FROM public.dungeon_participants
     WHERE instance_id = p_instance_id AND user_id = v_uid
  ) INTO v_already;

  IF v_already THEN
    RETURN jsonb_build_object(
      'ok', true,
      'rejoined', true,
      'instance', to_jsonb(v_inst),
      'server_now_ms', (extract(epoch from now()) * 1000)::bigint
    );
  END IF;

  -- Check 15-minute server clock expiration FIRST
  IF v_inst.status = 'open_recruiting' AND now() >= v_inst.gate_closes_at THEN
    UPDATE public.dungeon_instances
       SET status        = CASE WHEN player_count > 0 THEN 'closed_running' ELSE 'failed' END,
           closed_reason = 'timeout_15m',
           started_at    = CASE WHEN player_count > 0 THEN COALESCE(started_at, now()) ELSE started_at END
     WHERE id = p_instance_id;
    RETURN jsonb_build_object('ok', false, 'code', 'PORTAL_CLOSED', 'error', 'Đã hết 15 phút mở cổng! Cổng Bí Cảnh đã đóng.');
  END IF;

  IF v_inst.status <> 'open_recruiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PORTAL_CLOSED', 'error', 'Cổng Bí Cảnh đã đóng hoặc phiên đã kết thúc.');
  END IF;

  IF v_inst.player_count >= v_inst.max_players THEN
    UPDATE public.dungeon_instances
       SET status = 'closed_running', closed_reason = 'full', started_at = COALESCE(started_at, now())
     WHERE id = p_instance_id;
    RETURN jsonb_build_object('ok', false, 'code', 'PORTAL_FULL', 'error', format('Bí Cảnh đã đủ %s/%s người và lập tức đóng cổng!', v_inst.max_players, v_inst.max_players));
  END IF;

  -- Load authoritative player level & combat power snapshot directly from game_saves
  SELECT * INTO v_save FROM public.game_saves WHERE user_id = v_uid;
  IF FOUND THEN
    v_lv    := GREATEST(1, COALESCE(v_save.level, NULLIF(v_save.save_payload->'P'->>'lv', '')::integer, 1));
    v_pname := COALESCE(NULLIF(v_save.character_name, ''), NULLIF(v_save.save_payload->'P'->>'name', ''), 'Tu Sĩ');
    v_power := GREATEST(120, (v_lv::bigint * 185) + COALESCE(NULLIF(v_save.save_payload->'P'->>'atk', '')::bigint, v_lv * 25) * 6);
  END IF;

  -- Daily tier cap check (blocks infinite farming)
  v_daily_cap := CASE WHEN v_inst.tier >= 4 THEN 4 ELSE 6 END;
  INSERT INTO public.dungeon_daily_entries (user_id, entry_date, tier, used_count)
  VALUES (v_uid, CURRENT_DATE, v_inst.tier, 0)
  ON CONFLICT (user_id, entry_date, tier) DO NOTHING;

  SELECT used_count INTO v_daily_used
    FROM public.dungeon_daily_entries
   WHERE user_id = v_uid AND entry_date = CURRENT_DATE AND tier = v_inst.tier
     FOR UPDATE;

  IF v_daily_used >= v_daily_cap THEN
    RETURN jsonb_build_object('ok', false, 'code', 'DAILY_LIMIT', 'error', format('Bạn đã dùng hết %s/%s lượt Bí Cảnh Bậc %s hôm nay.', v_daily_used, v_daily_cap, v_inst.tier));
  END IF;

  -- Register participant & increment daily counter
  INSERT INTO public.dungeon_participants (instance_id, user_id, player_name, combat_power_snapshot)
  VALUES (p_instance_id, v_uid, v_pname, v_power);

  UPDATE public.dungeon_daily_entries
     SET used_count = used_count + 1
   WHERE user_id = v_uid AND entry_date = CURRENT_DATE AND tier = v_inst.tier;

  v_new_count := v_inst.player_count + 1;
  v_closed_now := (v_new_count >= v_inst.max_players);

  UPDATE public.dungeon_instances
     SET player_count  = v_new_count,
         status        = CASE WHEN v_closed_now THEN 'closed_running' ELSE status END,
         closed_reason = CASE WHEN v_closed_now THEN 'full' ELSE closed_reason END,
         started_at    = CASE WHEN v_closed_now THEN now() ELSE COALESCE(started_at, now()) END
   WHERE id = p_instance_id
  RETURNING * INTO v_inst;

  RETURN jsonb_build_object(
    'ok', true,
    'closed_on_full', v_closed_now,
    'combat_power_snapshot', v_power,
    'instance', to_jsonb(v_inst),
    'server_now_ms', (extract(epoch from now()) * 1000)::bigint
  );
END;
$$;

-- ============================================================================
-- 5. RPC 3: rpc_dungeon_advance_floor (Strict Sequential Progression — Anti-Farm)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_dungeon_advance_floor(
  p_instance_id   uuid,
  p_floor_cleared integer,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid   text;
  v_inst  public.dungeon_instances%ROWTYPE;
  v_elap  double precision;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL OR v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Chưa xác thực tài khoản.');
  END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy phiên Bí Cảnh.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.dungeon_participants WHERE instance_id = p_instance_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_PARTICIPANT', 'error', 'Bạn không nằm trong danh sách thành viên phiên này.');
  END IF;

  IF v_inst.status NOT IN ('open_recruiting', 'closed_running') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE', 'error', 'Phiên Bí Cảnh đã kết thúc.');
  END IF;

  -- Strictly forbid floor skipping OR going backward to re-farm an already-cleared floor!
  IF p_floor_cleared <> v_inst.current_floor THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_FLOOR_SEQUENCE',
      'error', format('Không hợp lệ: chỉ được vượt tuần tự Tầng %s (không nhảy cóc hay quay lại tầng cũ).', v_inst.current_floor),
      'current_floor', v_inst.current_floor
    );
  END IF;

  IF v_inst.current_floor >= v_inst.max_floors THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AT_FINAL_FLOOR', 'error', 'Đã ở tầng cuối cùng.');
  END IF;

  v_elap := extract(epoch from (now() - COALESCE(v_inst.floor_started_at, v_inst.opened_at)));
  IF v_elap < 6.0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FLOOR_TOO_FAST', 'error', 'Thời gian vượt tầng quá nhanh so với quy định.');
  END IF;

  UPDATE public.dungeon_instances
     SET current_floor    = current_floor + 1,
         floor_started_at = now()
   WHERE id = p_instance_id
  RETURNING * INTO v_inst;

  RETURN jsonb_build_object('ok', true, 'current_floor', v_inst.current_floor, 'max_floors', v_inst.max_floors);
END;
$$;

-- ============================================================================
-- 6. RPC 4: rpc_dungeon_submit_and_claim_reward (Anti-Cheat, Fair Rank & PG Roll)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_dungeon_submit_and_claim_reward(
  p_instance_id    uuid,
  p_contributions  jsonb,
  p_killer_user_id text,
  p_boss_max_hp    bigint,
  p_token          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid           text;
  v_inst          public.dungeon_instances%ROWTYPE;
  v_elap          double precision;
  v_min_clear_sec double precision;
  v_boss_hp       bigint;
  v_afk_min       bigint;
  v_ks_min        bigint;
  v_entry         jsonb;
  v_p_uid         text;
  v_dmg           bigint;
  v_tank          bigint;
  v_heal          bigint;
  v_score         bigint;
  v_part          public.dungeon_participants%ROWTYPE;
  v_max_allowed   bigint;
  v_rank          integer := 0;
  v_reward_tier   text;
  v_rarity        text;
  v_gold_bonus    bigint;
  v_pills         integer;
  v_payload       jsonb;
  v_results       jsonb := '[]'::jsonb;
  v_my_claim      jsonb := NULL;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL OR v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Chưa xác thực tài khoản.');
  END IF;

  SELECT * INTO v_inst
    FROM public.dungeon_instances
   WHERE id = p_instance_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'error', 'Không tìm thấy phiên Bí Cảnh.');
  END IF;

  -- Anti-double-claim & Anti-F5-rollback lock via PRIMARY KEY(instance_id, user_id)
  SELECT to_jsonb(c) INTO v_my_claim
    FROM public.dungeon_run_claims c
   WHERE c.instance_id = p_instance_id AND c.user_id = v_uid;

  IF v_my_claim IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CLAIMED', 'error', 'Bạn đã nhận thưởng phiên Bí Cảnh này rồi!', 'claim', v_my_claim);
  END IF;

  v_boss_hp := GREATEST(1000, COALESCE(p_boss_max_hp, 100000));
  v_afk_min := CEIL(v_boss_hp * 0.01)::bigint;
  v_ks_min  := CEIL(v_boss_hp * 0.03)::bigint;

  v_elap := GREATEST(1.0, extract(epoch from (now() - COALESCE(v_inst.started_at, v_inst.opened_at))));
  v_min_clear_sec := GREATEST(20.0, v_inst.max_floors * 3.5);

  -- 1) Update participant contribution stats with server-side Fake-DPS / 1-Hit sanity verification
  IF jsonb_typeof(p_contributions) = 'array' THEN
    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_contributions) LOOP
      v_p_uid := NULLIF(v_entry->>'user_id', '');
      IF v_p_uid IS NULL THEN CONTINUE; END IF;

      SELECT * INTO v_part
        FROM public.dungeon_participants
       WHERE instance_id = p_instance_id AND user_id = v_p_uid;

      IF NOT FOUND THEN CONTINUE; END IF;

      v_dmg   := GREATEST(0, COALESCE(NULLIF(v_entry->>'damage_dealt', '')::bigint, 0));
      v_tank  := GREATEST(0, COALESCE(NULLIF(v_entry->>'damage_tanked', '')::bigint, 0));
      v_heal  := GREATEST(0, COALESCE(NULLIF(v_entry->>'healing_done', '')::bigint, 0));
      v_score := v_dmg + FLOOR(v_tank * 0.25)::bigint + FLOOR(v_heal * 0.35)::bigint;

      UPDATE public.dungeon_participants
         SET damage_dealt       = v_dmg,
             damage_tanked      = v_tank,
             healing_done       = v_heal,
             contribution_score = v_score,
             is_killer          = (v_p_uid = p_killer_user_id)
       WHERE instance_id = p_instance_id AND user_id = v_p_uid;
    END LOOP;
  END IF;

  -- 2) Rank all participants descending by contribution_score and roll rewards inside PostgreSQL!
  FOR v_part IN
    SELECT *
      FROM public.dungeon_participants
     WHERE instance_id = p_instance_id
     ORDER BY contribution_score DESC, damage_dealt DESC, joined_at ASC
  LOOP
    v_rank := v_rank + 1;
    -- Max plausible damage ceiling: combat_power_snapshot * elapsed_sec * safety_factor(18)
    v_max_allowed := GREATEST(50000::bigint, FLOOR(v_part.combat_power_snapshot * v_elap * 18.0)::bigint);

    IF v_elap < v_min_clear_sec OR v_part.damage_dealt > v_max_allowed THEN
      v_reward_tier := 'cheat_revoked';
      v_rarity      := 'none';
      v_gold_bonus  := 0;
      v_pills       := 0;
      INSERT INTO public.cheat_flags (user_id, flag_code, severity, details)
      VALUES (
        v_part.user_id,
        'DUNGEON_FAKE_DPS_OR_ONEHIT',
        'critical',
        jsonb_build_object(
          'instance_id', p_instance_id,
          'elapsed_sec', v_elap,
          'min_clear_sec', v_min_clear_sec,
          'damage_dealt', v_part.damage_dealt,
          'max_allowed', v_max_allowed,
          'power_snapshot', v_part.combat_power_snapshot
        )
      );
    ELSIF v_part.contribution_score < v_afk_min THEN
      -- Anti-AFK (<1% boss HP): 0 rewards!
      v_reward_tier := 'afk_zero';
      v_rarity      := 'none';
      v_gold_bonus  := 0;
      v_pills       := 0;
    ELSIF v_rank <= 3 THEN
      -- Top 1-3: 1 Main Chest (+ Trảm Thủ Linh Thạch bonus if also killer with >=3% dmg — NEVER 2 chests!)
      v_reward_tier := 'main_chest';
      v_rarity      := app_private.dungeon_roll_chest_rarity(v_inst.tier, 'main_chest');
      v_gold_bonus  := (400 * v_inst.tier) + (CASE WHEN v_part.is_killer AND v_part.damage_dealt >= v_ks_min THEN 300 * v_inst.tier ELSE 0 END);
      v_pills       := 3 + v_inst.tier;
    ELSIF v_part.is_killer AND v_part.damage_dealt >= v_ks_min THEN
      -- Valid Last-Hit Killer outside Top 3 (>= 3% boss HP): 1 Main Chest!
      v_reward_tier := 'main_chest';
      v_rarity      := app_private.dungeon_roll_chest_rarity(v_inst.tier, 'main_chest');
      v_gold_bonus  := 350 * v_inst.tier;
      v_pills       := 2 + v_inst.tier;
    ELSIF v_rank <= 10 THEN
      -- Top 4-10: Gold + Pills + Gear strictly capped Common -> High (0% Epic/Divine)
      v_reward_tier := 'top_4_10';
      v_rarity      := app_private.dungeon_roll_chest_rarity(v_inst.tier, 'top_4_10');
      v_gold_bonus  := 260 * v_inst.tier;
      v_pills       := 2 + v_inst.tier;
    ELSE
      -- Top 11-40: Participation Gift strictly capped Common -> Rare (0% High/Epic/Divine)
      v_reward_tier := 'top_11_40';
      v_rarity      := app_private.dungeon_roll_chest_rarity(v_inst.tier, 'top_11_40');
      v_gold_bonus  := 140 * v_inst.tier;
      v_pills       := 1 + v_inst.tier;
    END IF;

    v_payload := jsonb_build_object(
      'rank', v_rank,
      'user_id', v_part.user_id,
      'player_name', v_part.player_name,
      'contribution_score', v_part.contribution_score,
      'damage_dealt', v_part.damage_dealt,
      'is_killer', v_part.is_killer,
      'killer_qualified', (v_part.is_killer AND v_part.damage_dealt >= v_ks_min),
      'reward_tier', v_reward_tier,
      'chest_count', CASE WHEN v_reward_tier = 'main_chest' THEN 1 ELSE 0 END,
      'item_rarity', v_rarity,
      'gold', v_gold_bonus,
      'pills', v_pills
    );

    INSERT INTO public.dungeon_run_claims (instance_id, user_id, rank_position, reward_tier, reward_payload)
    VALUES (p_instance_id, v_part.user_id, v_rank, v_reward_tier, v_payload)
    ON CONFLICT (instance_id, user_id) DO NOTHING;

    v_results := v_results || jsonb_build_array(v_payload);
    IF v_part.user_id = v_uid THEN
      v_my_claim := v_payload;
    END IF;
  END LOOP;

  UPDATE public.dungeon_instances
     SET status     = 'cleared',
         cleared_at = now()
   WHERE id = p_instance_id;

  RETURN jsonb_build_object(
    'ok', true,
    'instance_id', p_instance_id,
    'my_claim', v_my_claim,
    'leaderboard', v_results
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_dungeon_sync_or_open_portal(text, integer, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_enter_portal(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_advance_floor(uuid, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_dungeon_submit_and_claim_reward(uuid, jsonb, text, bigint, text) TO anon, authenticated;

-- Register schema-ready marker in world_global_registry (zero-404 auto-discovery by client!)
DO $$
BEGIN
  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES (
      'system_schema:dungeons_100',
      'system_schema',
      'dungeons_100',
      'system',
      'Migration 007 (100 Dungeons)',
      false,
      jsonb_build_object('migration', '007', 'ready', true)
    )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;

COMMIT;

