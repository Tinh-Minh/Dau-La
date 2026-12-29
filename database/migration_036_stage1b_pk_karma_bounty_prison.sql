-- ============================================================================
-- MIGRATION 036: STAGE 1B — PK ĐỎ · SÁT KHÍ 4 CẤP · TRUY NÃ · THIÊN LAO · CHỢ ĐEN HUYẾT CHÂU
-- Strictly Additive SQL (ZERO DROP / DELETE / TRUNCATE)
-- Server-Authoritative Atomic Transactions (`SECURITY DEFINER`, `SELECT ... FOR UPDATE`)
-- Zero Free Diamonds · Single-Denomination Spirit Stones Only
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FEATURE FLAG KILL SWITCH (`pk_karma_bounty_prison`)
-- ----------------------------------------------------------------------------
INSERT INTO public.feature_flags (flag_key, is_enabled, description)
VALUES (
  'pk_karma_bounty_prison',
  true,
  'Giai đoạn 1B: Hệ thống Đồ Sát PK Đỏ, Sát Khí 4 cấp, Lệnh Truy Nã, Thiên Lao & Chợ Đen Huyết Châu'
)
ON CONFLICT (flag_key) DO UPDATE
  SET description = EXCLUDED.description,
      updated_at  = now();

-- ----------------------------------------------------------------------------
-- 2. TABLES (`pk_profiles`, `pk_kill_logs`, `bounty_board`) + STRICT RLS
-- NOTE: All account IDs across live DB (`player_profiles.id`, `resolve_actor_user_id`) are `text`.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pk_profiles (
  account_id              text PRIMARY KEY,
  slot_index              integer NOT NULL DEFAULT 0,
  pk_karma                integer NOT NULL DEFAULT 0 CHECK (pk_karma >= 0),
  righteous_points        integer NOT NULL DEFAULT 0 CHECK (righteous_points >= 0),
  blood_pearls            integer NOT NULL DEFAULT 0 CHECK (blood_pearls >= 0),
  bounty_pool_ha          bigint  NOT NULL DEFAULT 0 CHECK (bounty_pool_ha >= 0),
  yellow_until            timestamptz NULL,
  combat_lock_until       timestamptz NULL,
  ghost_vulnerable_until  timestamptz NULL,
  prison_until            timestamptz NULL,
  prison_tasks_required   integer NOT NULL DEFAULT 0 CHECK (prison_tasks_required >= 0),
  prison_tasks_done       integer NOT NULL DEFAULT 0 CHECK (prison_tasks_done >= 0),
  last_prison_work_at     timestamptz NULL,
  last_cleanse_monster_at timestamptz NULL,
  daily_bounty_earned_ha  bigint  NOT NULL DEFAULT 0 CHECK (daily_bounty_earned_ha >= 0),
  daily_bounty_day        date NULL,
  last_region_id          integer NULL,
  last_x                  double precision NULL,
  last_y                  double precision NULL,
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pk_kill_logs (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  killer_account_id      text NOT NULL,
  victim_account_id      text NOT NULL,
  killer_level           integer NOT NULL DEFAULT 1,
  victim_level           integer NOT NULL DEFAULT 1,
  killer_karma_before    integer NOT NULL DEFAULT 0,
  victim_karma_before    integer NOT NULL DEFAULT 0,
  karma_delta            integer NOT NULL DEFAULT 0,
  bounty_claimed_ha      bigint  NOT NULL DEFAULT 0,
  blood_pearls_awarded   integer NOT NULL DEFAULT 0,
  is_self_defense        boolean NOT NULL DEFAULT false,
  is_anti_farm_blocked   boolean NOT NULL DEFAULT false,
  block_reason           text NULL,
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bounty_board (
  target_account_id text PRIMARY KEY,
  target_name       text NOT NULL DEFAULT 'Ma Đầu',
  target_level      integer NOT NULL DEFAULT 15,
  target_realm      text NOT NULL DEFAULT 'Kết Đan Tầng 1',
  pk_karma          integer NOT NULL DEFAULT 300,
  bounty_ha         bigint  NOT NULL DEFAULT 0 CHECK (bounty_ha >= 0),
  region_id         integer NOT NULL DEFAULT 0,
  pos_x             double precision NOT NULL DEFAULT 0,
  pos_y             double precision NOT NULL DEFAULT 0,
  active            boolean NOT NULL DEFAULT true,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pk_profiles_karma ON public.pk_profiles (pk_karma DESC);
CREATE INDEX IF NOT EXISTS idx_pk_kill_logs_pair_recent ON public.pk_kill_logs (killer_account_id, victim_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pk_kill_logs_victim_recent ON public.pk_kill_logs (victim_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bounty_board_active ON public.bounty_board (active, bounty_ha DESC, pk_karma DESC);

ALTER TABLE public.pk_profiles  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pk_kill_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bounty_board ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pk_profiles  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.pk_kill_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.bounty_board FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. INTERNAL HELPER: DETERMINE 4-TIER PK STATUS + SINGLE-DENOM NORMALIZER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.pk_tier_of(p_karma integer, p_yellow_until timestamptz)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_karma, 0) >= 300 THEN 'crimson'
    WHEN COALESCE(p_karma, 0) >= 100 THEN 'red'
    WHEN p_yellow_until IS NOT NULL AND p_yellow_until > now() THEN 'yellow'
    ELSE 'white'
  END;
$$;

CREATE OR REPLACE FUNCTION app_private.normalize_single_stone_ha(p_raw bigint)
RETURNS bigint
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_raw, 0) <= 0 THEN 0::bigint
    WHEN p_raw < 100 THEN p_raw
    ELSE (ROUND(p_raw::numeric / 100.0) * 100)::bigint
  END;
$$;

-- ----------------------------------------------------------------------------
-- 4. RPC: GET PK STATE (`rpc_pk_get_state`)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_get_state(p_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid     text;
  v_now     timestamptz := now();
  v_now_ms  bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_prof    public.pk_profiles%ROWTYPE;
  v_tier    text;
  v_in_pris boolean := false;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'enabled', false,
      'tier', 'white',
      'pkKarma', 0,
      'righteousPoints', 0,
      'bloodPearls', 0,
      'bountyPoolHa', 0,
      'inPrison', false,
      'serverNowMs', v_now_ms
    );
  END IF;

  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  INSERT INTO public.pk_profiles (account_id)
  VALUES (v_uid)
  ON CONFLICT (account_id) DO NOTHING;

  SELECT * INTO v_prof
    FROM public.pk_profiles
   WHERE account_id = v_uid
   FOR UPDATE;

  -- Auto-release ONLY if prison timer has expired (NEVER auto-reduces pk_karma while offline/idle!)
  IF v_prof.prison_until IS NOT NULL AND v_prof.prison_until <= v_now THEN
    UPDATE public.pk_profiles
       SET prison_until = NULL,
           prison_tasks_required = 0,
           prison_tasks_done = 0,
           updated_at = v_now
     WHERE account_id = v_uid;
    v_prof.prison_until := NULL;
    v_prof.prison_tasks_required := 0;
    v_prof.prison_tasks_done := 0;
  END IF;

  v_tier := app_private.pk_tier_of(v_prof.pk_karma, v_prof.yellow_until);
  v_in_pris := (v_prof.prison_until IS NOT NULL AND v_prof.prison_until > v_now);

  RETURN jsonb_build_object(
    'ok', true,
    'enabled', true,
    'accountId', v_uid,
    'tier', v_tier,
    'pkKarma', v_prof.pk_karma,
    'righteousPoints', v_prof.righteous_points,
    'bloodPearls', v_prof.blood_pearls,
    'bountyPoolHa', v_prof.bounty_pool_ha,
    'yellowUntilMs', CASE WHEN v_prof.yellow_until IS NOT NULL AND v_prof.yellow_until > v_now THEN floor(extract(epoch FROM v_prof.yellow_until) * 1000)::bigint ELSE 0 END,
    'combatLockUntilMs', CASE WHEN v_prof.combat_lock_until IS NOT NULL AND v_prof.combat_lock_until > v_now THEN floor(extract(epoch FROM v_prof.combat_lock_until) * 1000)::bigint ELSE 0 END,
    'ghostVulnerableUntilMs', CASE WHEN v_prof.ghost_vulnerable_until IS NOT NULL AND v_prof.ghost_vulnerable_until > v_now THEN floor(extract(epoch FROM v_prof.ghost_vulnerable_until) * 1000)::bigint ELSE 0 END,
    'inPrison', v_in_pris,
    'prisonUntilMs', CASE WHEN v_in_pris THEN floor(extract(epoch FROM v_prof.prison_until) * 1000)::bigint ELSE 0 END,
    'prisonTasksRequired', v_prof.prison_tasks_required,
    'prisonTasksDone', v_prof.prison_tasks_done,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC: RECORD AGGRESSION (`rpc_pk_record_aggression`)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_record_aggression(
  p_token             text,
  p_target_account_id text,
  p_target_lv         integer DEFAULT 15,
  p_in_war_zone       boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_target     text := btrim(COALESCE(p_target_account_id, ''));
  v_now        timestamptz := now();
  v_lock_until timestamptz := v_now + interval '45 seconds';
  v_yel_until  timestamptz := v_now + interval '90 seconds';
  v_first      text;
  v_second     text;
  v_atk_prof   public.pk_profiles%ROWTYPE;
  v_tgt_prof   public.pk_profiles%ROWTYPE;
  v_tgt_tier   text;
  v_self_def   boolean := false;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Đồ Sát PK Đỏ đang tạm bảo trì.');
  END IF;

  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  IF v_target = '' OR v_target = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'error', 'Mục tiêu không hợp lệ.');
  END IF;

  -- Absolute Newbie Protection: < Lv.15 outside war zone cannot be attacked!
  IF COALESCE(p_target_lv, 15) < 15 AND NOT COALESCE(p_in_war_zone, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NEWBIE_PROTECTED',
      'error', 'Tân thủ dưới cấp 15 được Thiên Đạo bảo hộ — không thể tấn công Đồ Sát!'
    );
  END IF;

  INSERT INTO public.pk_profiles (account_id) VALUES (v_uid)    ON CONFLICT (account_id) DO NOTHING;
  INSERT INTO public.pk_profiles (account_id) VALUES (v_target) ON CONFLICT (account_id) DO NOTHING;

  -- Lock BOTH rows in deterministic account_id ASC order to eliminate deadlocks!
  v_first  := LEAST(v_uid, v_target);
  v_second := GREATEST(v_uid, v_target);
  PERFORM 1 FROM public.pk_profiles WHERE account_id = v_first  FOR UPDATE;
  PERFORM 1 FROM public.pk_profiles WHERE account_id = v_second FOR UPDATE;

  SELECT * INTO v_atk_prof FROM public.pk_profiles WHERE account_id = v_uid;
  SELECT * INTO v_tgt_prof FROM public.pk_profiles WHERE account_id = v_target;

  v_tgt_tier := app_private.pk_tier_of(v_tgt_prof.pk_karma, v_tgt_prof.yellow_until);
  v_self_def := (v_tgt_tier IN ('yellow', 'red', 'crimson'));

  -- Lock combat 45s on BOTH sides; only flag attacker Yellow (90s) if hitting an innocent White player!
  UPDATE public.pk_profiles
     SET combat_lock_until = GREATEST(COALESCE(combat_lock_until, v_now), v_lock_until),
         yellow_until      = CASE
                               WHEN (NOT v_self_def) AND pk_karma < 100
                               THEN GREATEST(COALESCE(yellow_until, v_now), v_yel_until)
                               ELSE yellow_until
                             END,
         updated_at        = v_now
   WHERE account_id = v_uid;

  UPDATE public.pk_profiles
     SET combat_lock_until = GREATEST(COALESCE(combat_lock_until, v_now), v_lock_until),
         updated_at        = v_now
   WHERE account_id = v_target;

  SELECT * INTO v_atk_prof FROM public.pk_profiles WHERE account_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'isSelfDefense', v_self_def,
    'attackerTier', app_private.pk_tier_of(v_atk_prof.pk_karma, v_atk_prof.yellow_until),
    'targetTier', v_tgt_tier,
    'combatLockUntilMs', floor(extract(epoch FROM v_lock_until) * 1000)::bigint,
    'yellowUntilMs', CASE WHEN v_atk_prof.yellow_until IS NOT NULL AND v_atk_prof.yellow_until > v_now THEN floor(extract(epoch FROM v_atk_prof.yellow_until) * 1000)::bigint ELSE 0 END,
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: RESOLVE PK KILL (`rpc_pk_resolve_kill`) — ATOMIC ANTI-FARM & ANTI-RACE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_resolve_kill(
  p_token                            text,
  p_victim_account_id                text,
  p_killer_lv                        integer,
  p_victim_lv                        integer,
  p_same_ip_or_device                boolean DEFAULT false,
  p_same_sect_or_party_or_friend_48h boolean DEFAULT false,
  p_victim_penalty_ha                bigint  DEFAULT 0,
  p_victim_name                      text    DEFAULT NULL,
  p_victim_realm                     text    DEFAULT NULL,
  p_region_id                        integer DEFAULT 0,
  p_pos_x                            double precision DEFAULT 0,
  p_pos_y                            double precision DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_killer           text;
  v_victim           text := btrim(COALESCE(p_victim_account_id, ''));
  v_now              timestamptz := now();
  v_today_vn         date := (v_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_first            text;
  v_second           text;
  v_k_prof           public.pk_profiles%ROWTYPE;
  v_v_prof           public.pk_profiles%ROWTYPE;
  v_k_tier_before    text;
  v_v_tier_before    text;
  v_k_tier_after     text;
  v_is_self_defense  boolean := false;
  v_lv_gap           integer := GREATEST(0, COALESCE(p_killer_lv, 1) - COALESCE(p_victim_lv, 1));
  v_recent_kills_24h integer := 0;
  v_recent_resolved  integer := 0;
  v_anti_farm        boolean := false;
  v_block_reason     text := NULL;
  v_karma_delta      integer := 0;
  v_killer_karma_new integer := 0;
  v_pearls_awarded   integer := 0;
  v_righteous_delta  integer := 0;
  v_bounty_claimed   bigint  := 0;
  v_bounty_cap_rem   bigint  := 1500; -- Daily cap: 15 Thượng Phẩm (1.500 Hạ Phẩm)
  v_reward_eligible  boolean := false;
  v_bloodlust_ok     boolean := false;
  v_xp_loss_pct      numeric := 0.05;
  v_dur_loss         integer := 10;
  v_drop_bag_pct     numeric := 0.00;
  v_prison_mins      integer := 0;
  v_prison_tasks     integer := 0;
  v_cripple_eq       boolean := false;
  v_add_bounty_ha    bigint  := 0;
  v_k_name           text := 'Tu Sĩ';
  v_k_realm          text := 'Kết Đan Tầng 1';
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Đồ Sát PK Đỏ đang tạm bảo trì.');
  END IF;

  v_killer := app_private.resolve_actor_user_id(p_token);
  IF v_killer IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  IF v_victim = '' OR v_victim = v_killer THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TARGET', 'error', 'Mục tiêu không hợp lệ.');
  END IF;

  IF COALESCE(p_victim_lv, 1) < 15 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NEWBIE_PROTECTED', 'error', 'Tân thủ dưới cấp 15 được bảo hộ tuyệt đối!');
  END IF;

  -- Serialize concurrent kill resolutions against the same victim (prevents 5x parallel bounty double-claim!)
  PERFORM pg_advisory_xact_lock(hashtext('pk_resolve_victim_' || v_victim));

  INSERT INTO public.pk_profiles (account_id) VALUES (v_killer) ON CONFLICT (account_id) DO NOTHING;
  INSERT INTO public.pk_profiles (account_id) VALUES (v_victim) ON CONFLICT (account_id) DO NOTHING;

  -- Lock BOTH rows in deterministic ASC order (zero deadlocks!)
  v_first  := LEAST(v_killer, v_victim);
  v_second := GREATEST(v_killer, v_victim);
  PERFORM 1 FROM public.pk_profiles WHERE account_id = v_first  FOR UPDATE;
  PERFORM 1 FROM public.pk_profiles WHERE account_id = v_second FOR UPDATE;

  SELECT * INTO v_k_prof FROM public.pk_profiles WHERE account_id = v_killer;
  SELECT * INTO v_v_prof FROM public.pk_profiles WHERE account_id = v_victim;

  -- Guard parallel race condition on the exact same death event!
  SELECT COUNT(*) INTO v_recent_resolved
    FROM public.pk_kill_logs
   WHERE victim_account_id = v_victim
     AND created_at > v_now - interval '5 seconds';

  IF v_recent_resolved > 0 OR (v_v_prof.prison_until IS NOT NULL AND v_v_prof.prison_until > v_now) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_RESOLVED',
      'error', 'Mục tiêu vừa bị hạ gục và giải quyết truy nã trước đó.'
    );
  END IF;

  v_k_tier_before := app_private.pk_tier_of(v_k_prof.pk_karma, v_k_prof.yellow_until);
  v_v_tier_before := app_private.pk_tier_of(v_v_prof.pk_karma, v_v_prof.yellow_until);

  -- Anti-Clone-Farm check (24h repeat kill count > 2, same IP/device, or same sect/party/friend within 48h)
  SELECT COUNT(*) INTO v_recent_kills_24h
    FROM public.pk_kill_logs
   WHERE killer_account_id = v_killer
     AND victim_account_id = v_victim
     AND created_at >= v_now - interval '24 hours';

  IF COALESCE(p_same_ip_or_device, false) THEN
    v_anti_farm := true;
    v_block_reason := 'SAME_IP_OR_DEVICE';
  ELSIF COALESCE(p_same_sect_or_party_or_friend_48h, false) THEN
    v_anti_farm := true;
    v_block_reason := 'SAME_SECT_PARTY_OR_FRIEND_48H';
  ELSIF v_recent_kills_24h >= 2 THEN
    v_anti_farm := true;
    v_block_reason := 'REPEAT_KILL_LIMIT_24H';
  END IF;

  -- Reset killer's daily bounty tracker on new VN day
  IF v_k_prof.daily_bounty_day IS DISTINCT FROM v_today_vn THEN
    v_k_prof.daily_bounty_earned_ha := 0;
  END IF;
  v_bounty_cap_rem := GREATEST(0::bigint, 1500::bigint - COALESCE(v_k_prof.daily_bounty_earned_ha, 0));

  IF v_v_tier_before IN ('yellow', 'red', 'crimson') THEN
    -- SELF-DEFENSE / RIGHTEOUS KILL (+0 Karma!)
    v_is_self_defense := true;
    v_karma_delta := 0;
    v_killer_karma_new := v_k_prof.pk_karma;

    IF v_v_tier_before = 'crimson' THEN
      v_xp_loss_pct  := 0.25;
      v_dur_loss     := 35;
      v_drop_bag_pct := 0.40;
      v_prison_mins  := 25;
      v_prison_tasks := 15;
      v_cripple_eq   := true;
      IF NOT v_anti_farm THEN
        v_righteous_delta := 80;
        v_bounty_claimed  := app_private.normalize_single_stone_ha(LEAST(v_bounty_cap_rem, GREATEST(0::bigint, v_v_prof.bounty_pool_ha)));
        v_reward_eligible := true;
      END IF;
    ELSIF v_v_tier_before = 'red' THEN
      v_xp_loss_pct  := 0.15;
      v_dur_loss     := 25;
      v_drop_bag_pct := 0.25;
      v_prison_mins  := 10;
      v_prison_tasks := 6;
      v_cripple_eq   := false;
      IF NOT v_anti_farm THEN
        v_righteous_delta := 30;
        v_bounty_claimed  := app_private.normalize_single_stone_ha(LEAST(v_bounty_cap_rem, GREATEST(0::bigint, v_v_prof.bounty_pool_ha)));
        v_reward_eligible := true;
      END IF;
    ELSE -- 'yellow'
      v_xp_loss_pct  := 0.08;
      v_dur_loss     := 15;
      v_drop_bag_pct := 0.10;
      v_prison_mins  := 0;
      v_prison_tasks := 0;
      v_cripple_eq   := false;
      IF NOT v_anti_farm THEN
        v_righteous_delta := 10;
        v_reward_eligible := true;
      END IF;
    END IF;

    -- Update Killer (righteous points & daily bounty earned; NEVER grants Diamonds!)
    UPDATE public.pk_profiles
       SET righteous_points       = righteous_points + v_righteous_delta,
           daily_bounty_earned_ha = CASE WHEN daily_bounty_day = v_today_vn THEN daily_bounty_earned_ha + v_bounty_claimed ELSE v_bounty_claimed END,
           daily_bounty_day       = v_today_vn,
           updated_at             = v_now
     WHERE account_id = v_killer;

    -- Update Victim (imprison if Red/Crimson, clear bounty pool & active bounty board!)
    UPDATE public.pk_profiles
       SET yellow_until           = NULL,
           combat_lock_until      = NULL,
           ghost_vulnerable_until = NULL,
           bounty_pool_ha         = CASE WHEN v_v_tier_before IN ('red', 'crimson') THEN 0 ELSE bounty_pool_ha END,
           prison_until           = CASE WHEN v_prison_mins > 0 THEN v_now + (v_prison_mins || ' minutes')::interval ELSE prison_until END,
           prison_tasks_required  = CASE WHEN v_prison_tasks > 0 THEN v_prison_tasks ELSE prison_tasks_required END,
           prison_tasks_done      = CASE WHEN v_prison_tasks > 0 THEN 0 ELSE prison_tasks_done END,
           updated_at             = v_now
     WHERE account_id = v_victim;

    IF v_v_tier_before IN ('red', 'crimson') THEN
      UPDATE public.bounty_board
         SET active     = false,
             bounty_ha  = 0,
             updated_at = v_now
       WHERE target_account_id = v_victim;
    END IF;

  ELSE
    -- MURDER OF INNOCENT WHITE PLAYER!
    v_is_self_defense := false;
    v_xp_loss_pct  := 0.05;
    v_dur_loss     := 10;
    v_prison_mins  := 0;
    v_prison_tasks := 0;
    v_cripple_eq   := false;

    IF v_lv_gap > 15 THEN
      -- Anti-Griefing (> 15 level difference): 3x Karma straight to Crimson (>= 300), ZERO loot/pearls/buff!
      v_karma_delta     := 300;
      v_reward_eligible := false;
      v_bloodlust_ok    := false;
      v_pearls_awarded  := 0;
      v_drop_bag_pct    := 0.00;
      IF v_block_reason IS NULL THEN
        v_block_reason := 'LEVEL_GAP_GRIEFING_PENALTY';
      END IF;
    ELSE
      v_karma_delta := 100;
      IF v_anti_farm THEN
        v_reward_eligible := false;
        v_bloodlust_ok    := false;
        v_pearls_awarded  := 0;
        v_drop_bag_pct    := 0.00;
      ELSE
        v_reward_eligible := true;
        v_bloodlust_ok    := true;
        v_pearls_awarded  := 2;
        v_drop_bag_pct    := 0.12;
      END IF;
    END IF;

    v_killer_karma_new := v_k_prof.pk_karma + v_karma_delta;
    -- Bounty pool funded strictly from killer's penalty escrow (single-denomination, never prints money!)
    v_add_bounty_ha := app_private.normalize_single_stone_ha(
      LEAST(500::bigint, GREATEST(CASE WHEN v_killer_karma_new >= 300 THEN 200::bigint ELSE 50::bigint END, COALESCE(p_victim_penalty_ha, 0)))
    );

    UPDATE public.pk_profiles
       SET pk_karma          = v_killer_karma_new,
           blood_pearls      = blood_pearls + v_pearls_awarded,
           bounty_pool_ha    = app_private.normalize_single_stone_ha(LEAST(2000::bigint, bounty_pool_ha + v_add_bounty_ha)),
           yellow_until      = NULL,
           combat_lock_until = GREATEST(COALESCE(combat_lock_until, v_now), v_now + interval '45 seconds'),
           last_region_id    = COALESCE(p_region_id, last_region_id),
           last_x            = COALESCE(p_pos_x, last_x),
           last_y            = COALESCE(p_pos_y, last_y),
           updated_at        = v_now
     WHERE account_id = v_killer;

    -- Clear combat lock on victim after respawn
    UPDATE public.pk_profiles
       SET combat_lock_until      = NULL,
           ghost_vulnerable_until = NULL,
           updated_at             = v_now
     WHERE account_id = v_victim;

    -- If killer reached Crimson (>= 300), publish on Global Bounty Board!
    IF v_killer_karma_new >= 300 THEN
      SELECT COALESCE(NULLIF(btrim(p.display_name), ''), p.username, 'Ma Đầu'),
             COALESCE(NULLIF(btrim(p.realm_label), ''), 'Kết Đan Tầng 1')
        INTO v_k_name, v_k_realm
        FROM public.player_profiles p
       WHERE p.id = v_killer;

      SELECT bounty_pool_ha INTO v_add_bounty_ha FROM public.pk_profiles WHERE account_id = v_killer;

      INSERT INTO public.bounty_board (
        target_account_id, target_name, target_level, target_realm,
        pk_karma, bounty_ha, region_id, pos_x, pos_y, active, updated_at
      )
      VALUES (
        v_killer,
        COALESCE(v_k_name, 'Ma Đầu'),
        GREATEST(1, COALESCE(p_killer_lv, 15)),
        COALESCE(v_k_realm, 'Kết Đan Tầng 1'),
        v_killer_karma_new,
        v_add_bounty_ha,
        COALESCE(p_region_id, 0),
        COALESCE(p_pos_x, 0),
        COALESCE(p_pos_y, 0),
        true,
        v_now
      )
      ON CONFLICT (target_account_id) DO UPDATE
        SET target_name  = EXCLUDED.target_name,
            target_level = EXCLUDED.target_level,
            target_realm = EXCLUDED.target_realm,
            pk_karma     = EXCLUDED.pk_karma,
            bounty_ha    = EXCLUDED.bounty_ha,
            region_id    = EXCLUDED.region_id,
            pos_x        = EXCLUDED.pos_x,
            pos_y        = EXCLUDED.pos_y,
            active       = true,
            updated_at   = v_now;
    END IF;
  END IF;

  SELECT * INTO v_k_prof FROM public.pk_profiles WHERE account_id = v_killer;
  v_k_tier_after := app_private.pk_tier_of(v_k_prof.pk_karma, v_k_prof.yellow_until);

  INSERT INTO public.pk_kill_logs (
    killer_account_id, victim_account_id, killer_level, victim_level,
    killer_karma_before, victim_karma_before, karma_delta,
    bounty_claimed_ha, blood_pearls_awarded,
    is_self_defense, is_anti_farm_blocked, block_reason, created_at
  )
  VALUES (
    v_killer, v_victim, GREATEST(1, COALESCE(p_killer_lv, 1)), GREATEST(1, COALESCE(p_victim_lv, 1)),
    v_k_prof.pk_karma - v_karma_delta, v_v_prof.pk_karma, v_karma_delta,
    v_bounty_claimed, v_pearls_awarded,
    v_is_self_defense, v_anti_farm, v_block_reason, v_now
  );

  RETURN jsonb_build_object(
    'ok', true,
    'isSelfDefense', v_is_self_defense,
    'isAntiFarmBlocked', v_anti_farm,
    'blockReason', v_block_reason,
    'rewardEligible', v_reward_eligible,
    'bloodlustAllowed', v_bloodlust_ok,
    'karmaDelta', v_karma_delta,
    'killerKarmaAfter', v_k_prof.pk_karma,
    'killerTierBefore', v_k_tier_before,
    'killerTierAfter', v_k_tier_after,
    'victimTierBefore', v_v_tier_before,
    'righteousDelta', v_righteous_delta,
    'bloodPearlsAwarded', v_pearls_awarded,
    'bountyClaimedHa', v_bounty_claimed,
    'diamondsAwarded', 0,
    'victimPenalty', jsonb_build_object(
      'xpLossPct', v_xp_loss_pct,
      'durabilityLoss', v_dur_loss,
      'dropUnlockedBagPct', v_drop_bag_pct,
      'prisonMinutes', v_prison_mins,
      'prisonTasks', v_prison_tasks,
      'crippleEquipped', v_cripple_eq
    ),
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC: DISCONNECT GHOST WINDOW 30s (`rpc_pk_mark_disconnect_ghost`)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_mark_disconnect_ghost(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid   text;
  v_now   timestamptz := now();
  v_prof  public.pk_profiles%ROWTYPE;
  v_until timestamptz := v_now + interval '30 seconds';
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', true, 'ghostActive', false);
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  INSERT INTO public.pk_profiles (account_id) VALUES (v_uid) ON CONFLICT (account_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;

  IF (v_prof.combat_lock_until IS NOT NULL AND v_prof.combat_lock_until > v_now) OR v_prof.pk_karma >= 100 THEN
    UPDATE public.pk_profiles
       SET ghost_vulnerable_until = GREATEST(COALESCE(ghost_vulnerable_until, v_now), v_until),
           updated_at = v_now
     WHERE account_id = v_uid;
    RETURN jsonb_build_object(
      'ok', true,
      'ghostActive', true,
      'ghostVulnerableUntilMs', floor(extract(epoch FROM v_until) * 1000)::bigint
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'ghostActive', false);
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. RPC: BOUNTY BOARD LIST & WANTED POSITION UPDATE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_get_bounty_board(p_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_rows   jsonb := '[]'::jsonb;
  v_now_ms bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', true, 'enabled', false, 'entries', '[]'::jsonb, 'serverNowMs', v_now_ms);
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'targetAccountId', b.target_account_id,
    'targetName', b.target_name,
    'targetLevel', b.target_level,
    'targetRealm', b.target_realm,
    'pkKarma', b.pk_karma,
    'bountyHa', b.bounty_ha,
    'regionId', b.region_id,
    'posX', b.pos_x,
    'posY', b.pos_y,
    'updatedAtMs', floor(extract(epoch FROM b.updated_at) * 1000)::bigint
  ) ORDER BY b.bounty_ha DESC, b.pk_karma DESC, b.updated_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM public.bounty_board b
   WHERE b.active = true
     AND b.pk_karma >= 300;

  RETURN jsonb_build_object(
    'ok', true,
    'enabled', true,
    'entries', v_rows,
    'serverNowMs', v_now_ms
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_pk_update_wanted_position(
  p_token        text,
  p_region_id    integer,
  p_x            double precision,
  p_y            double precision,
  p_target_name  text DEFAULT NULL,
  p_target_lv    integer DEFAULT NULL,
  p_target_realm text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid   text;
  v_now   timestamptz := now();
  v_prof  public.pk_profiles%ROWTYPE;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', true, 'throttled', true);
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  INSERT INTO public.pk_profiles (account_id) VALUES (v_uid) ON CONFLICT (account_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;

  IF v_prof.updated_at > v_now - interval '4 seconds' AND v_prof.last_x IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'throttled', true);
  END IF;

  UPDATE public.pk_profiles
     SET last_region_id = COALESCE(p_region_id, 0),
         last_x         = COALESCE(p_x, 0),
         last_y         = COALESCE(p_y, 0),
         updated_at     = v_now
   WHERE account_id = v_uid;

  IF v_prof.pk_karma >= 300 AND (v_prof.prison_until IS NULL OR v_prof.prison_until <= v_now) THEN
    INSERT INTO public.bounty_board (
      target_account_id, target_name, target_level, target_realm,
      pk_karma, bounty_ha, region_id, pos_x, pos_y, active, updated_at
    )
    VALUES (
      v_uid,
      COALESCE(NULLIF(btrim(p_target_name), ''), 'Ma Đầu'),
      GREATEST(1, COALESCE(p_target_lv, 15)),
      COALESCE(NULLIF(btrim(p_target_realm), ''), 'Kết Đan Tầng 1'),
      v_prof.pk_karma,
      GREATEST(200::bigint, v_prof.bounty_pool_ha),
      COALESCE(p_region_id, 0),
      COALESCE(p_x, 0),
      COALESCE(p_y, 0),
      true,
      v_now
    )
    ON CONFLICT (target_account_id) DO UPDATE
      SET target_name  = COALESCE(NULLIF(btrim(p_target_name), ''), public.bounty_board.target_name),
          target_level = COALESCE(p_target_lv, public.bounty_board.target_level),
          target_realm = COALESCE(NULLIF(btrim(p_target_realm), ''), public.bounty_board.target_realm),
          pk_karma     = v_prof.pk_karma,
          bounty_ha    = GREATEST(public.bounty_board.bounty_ha, v_prof.bounty_pool_ha),
          region_id    = COALESCE(p_region_id, 0),
          pos_x        = COALESCE(p_x, 0),
          pos_y        = COALESCE(p_y, 0),
          active       = true,
          updated_at   = v_now;
  END IF;

  RETURN jsonb_build_object('ok', true, 'throttled', false, 'wantedActive', (v_prof.pk_karma >= 300));
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. RPC: PRISON WORK (5s ANTI-MACRO COOLDOWN) & PRISON BAIL (3x FEE, KEEPS KARMA)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_prison_work(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid        text;
  v_now        timestamptz := now();
  v_prof       public.pk_profiles%ROWTYPE;
  v_new_done   integer;
  v_new_karma  integer;
  v_new_until  timestamptz;
  v_released   boolean := false;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Thiên Lao đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_prof.prison_until IS NULL OR v_prof.prison_until <= v_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_IN_PRISON', 'error', 'Bạn hiện không bị giam giữ tại Thiên Lao.');
  END IF;

  -- Strict 5-second anti-macro cooldown between prison tasks!
  IF v_prof.last_prison_work_at IS NOT NULL AND v_prof.last_prison_work_at > v_now - interval '5 seconds' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'WORK_COOLDOWN',
      'retryAfterSec', CEIL(EXTRACT(EPOCH FROM ((v_prof.last_prison_work_at + interval '5 seconds') - v_now)))::integer,
      'error', 'Thao tác quá nhanh! Cần tối thiểu 5 giây giữa mỗi lượt khổ sai đập đá / chép kinh.'
    );
  END IF;

  v_new_done  := LEAST(GREATEST(1, v_prof.prison_tasks_required), v_prof.prison_tasks_done + 1);
  v_new_karma := GREATEST(0, v_prof.pk_karma - 20);
  v_new_until := v_prof.prison_until - interval '90 seconds';

  IF v_new_done >= GREATEST(1, v_prof.prison_tasks_required) OR v_new_until <= v_now THEN
    v_released  := true;
    v_new_until := NULL;
  END IF;

  UPDATE public.pk_profiles
     SET pk_karma              = v_new_karma,
         prison_tasks_done     = CASE WHEN v_released THEN 0 ELSE v_new_done END,
         prison_tasks_required = CASE WHEN v_released THEN 0 ELSE prison_tasks_required END,
         prison_until          = v_new_until,
         last_prison_work_at   = v_now,
         updated_at            = v_now
   WHERE account_id = v_uid;

  IF v_new_karma < 300 THEN
    UPDATE public.bounty_board SET active = false, updated_at = v_now WHERE target_account_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'released', v_released,
    'karmaReduced', v_prof.pk_karma - v_new_karma,
    'pkKarma', v_new_karma,
    'tier', app_private.pk_tier_of(v_new_karma, v_prof.yellow_until),
    'prisonTasksDone', CASE WHEN v_released THEN 0 ELSE v_new_done END,
    'prisonTasksRequired', CASE WHEN v_released THEN 0 ELSE v_prof.prison_tasks_required END,
    'prisonUntilMs', CASE WHEN v_released THEN 0 ELSE floor(extract(epoch FROM v_new_until) * 1000)::bigint END,
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_pk_prison_bail(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid       text;
  v_now       timestamptz := now();
  v_prof      public.pk_profiles%ROWTYPE;
  v_bail_ha   bigint;
  v_new_karma integer;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Thiên Lao đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_prof.prison_until IS NULL OR v_prof.prison_until <= v_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_IN_PRISON', 'error', 'Bạn hiện không bị giam giữ tại Thiên Lao.');
  END IF;

  -- Bail costs 3x base penalty (Single-Denomination Thượng Phẩm: Red = 3 Thượng = 300 Hạ; Crimson = 9 Thượng = 900 Hạ)
  -- Does NOT wipe all pk_karma (retains 70% karma so player must still cleanse via gameplay!)
  v_bail_ha   := CASE WHEN v_prof.pk_karma >= 300 THEN 900::bigint ELSE 300::bigint END;
  v_new_karma := GREATEST(0, floor(v_prof.pk_karma * 0.70)::integer);

  UPDATE public.pk_profiles
     SET pk_karma              = v_new_karma,
         prison_until          = NULL,
         prison_tasks_required = 0,
         prison_tasks_done     = 0,
         updated_at            = v_now
   WHERE account_id = v_uid;

  IF v_new_karma < 300 THEN
    UPDATE public.bounty_board SET active = false, updated_at = v_now WHERE target_account_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'released', true,
    'bailCostHa', v_bail_ha,
    'bailCurrency', 'thuong_pham',
    'bailAmount', (v_bail_ha / 100)::integer,
    'pkKarma', v_new_karma,
    'tier', app_private.pk_tier_of(v_new_karma, v_prof.yellow_until),
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. RPC: CLEANSE KARMA (`rpc_pk_cleanse_karma`) — ONLY MONSTER KILL OR TỊNH TÂM ĐAN
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_cleanse_karma(
  p_token  text,
  p_source text,
  p_amount integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid       text;
  v_src       text := lower(btrim(COALESCE(p_source, '')));
  v_qty       integer := GREATEST(1, LEAST(5, COALESCE(p_amount, 1)));
  v_now       timestamptz := now();
  v_prof      public.pk_profiles%ROWTYPE;
  v_delta     integer := 0;
  v_new_karma integer;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Sát Khí đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  IF v_src NOT IN ('monster_kill', 'tinh_tam_dan') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_CLEANSE_SOURCE',
      'error', 'Sát Khí không thể tự giảm khi đứng thành an toàn hay offline! Hãy đánh quái ngoài bản đồ mở, làm khổ sai Thiên Lao hoặc dùng Tịnh Tâm Đan.'
    );
  END IF;

  INSERT INTO public.pk_profiles (account_id) VALUES (v_uid) ON CONFLICT (account_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;

  IF v_prof.pk_karma <= 0 THEN
    RETURN jsonb_build_object('ok', true, 'karmaReduced', 0, 'pkKarma', 0, 'tier', app_private.pk_tier_of(0, v_prof.yellow_until));
  END IF;

  IF v_src = 'monster_kill' THEN
    IF v_prof.last_cleanse_monster_at IS NOT NULL AND v_prof.last_cleanse_monster_at > v_now - interval '3 seconds' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'CLEANSE_RATE_LIMIT', 'error', 'Giới hạn tốc độ rửa Sát Khí từ quái (tối đa 1 lần / 3 giây).');
    END IF;
    v_delta := LEAST(10, v_qty * 5);
  ELSE -- 'tinh_tam_dan'
    v_delta := v_qty * 60;
  END IF;

  v_new_karma := GREATEST(0, v_prof.pk_karma - v_delta);

  UPDATE public.pk_profiles
     SET pk_karma                = v_new_karma,
         last_cleanse_monster_at = CASE WHEN v_src = 'monster_kill' THEN v_now ELSE last_cleanse_monster_at END,
         updated_at              = v_now
   WHERE account_id = v_uid;

  IF v_new_karma < 300 THEN
    UPDATE public.bounty_board SET active = false, updated_at = v_now WHERE target_account_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'source', v_src,
    'karmaReduced', v_prof.pk_karma - v_new_karma,
    'pkKarma', v_new_karma,
    'tier', app_private.pk_tier_of(v_new_karma, v_prof.yellow_until),
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 11. RPC: BLACK MARKET BLOOD PEARL SHOP (`rpc_pk_buy_black_market`) — 0 DIAMONDS!
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_pk_buy_black_market(
  p_token      text,
  p_offer_id   text,
  p_free_slots integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid      text;
  v_offer    text := lower(btrim(COALESCE(p_offer_id, '')));
  v_now      timestamptz := now();
  v_prof     public.pk_profiles%ROWTYPE;
  v_cost     integer := 0;
  v_name     text;
  v_item_id  text;
  v_qty      integer := 1;
  v_title_id text := NULL;
BEGIN
  IF NOT app_private.is_feature_enabled('pk_karma_bounty_prison') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Chợ Đen Ma Vực đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  IF v_offer = 'bm_poison_pill' THEN
    v_cost := 4;  v_name := 'Huyết Sát Độc Đan'; v_item_id := 'bm_blood_poison_pill'; v_qty := 2;
  ELSIF v_offer = 'bm_tinh_tam_dan' THEN
    v_cost := 6;  v_name := 'Tịnh Tâm Đan';      v_item_id := 'tinh_tam_dan';         v_qty := 1;
  ELSIF v_offer = 'bm_enhance_pack' THEN
    v_cost := 8;  v_name := 'Đá Cường Hóa';      v_item_id := 'enhance_stone';        v_qty := 5;
  ELSIF v_offer = 'bm_demon_manual' THEN
    v_cost := 12; v_name := 'Bí Kíp Ma Đạo · Huyết Ảnh Chưởng'; v_item_id := 'bm_blood_shadow_manual'; v_qty := 1;
  ELSIF v_offer = 'bm_title_ma_dau' THEN
    v_cost := 18; v_name := 'Danh Hiệu: Huyết Sát Ma Đầu'; v_item_id := NULL; v_qty := 0; v_title_id := 'Huyết Sát Ma Đầu';
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OFFER', 'error', 'Vật phẩm Chợ Đen không tồn tại.');
  END IF;

  IF v_item_id IS NOT NULL AND GREATEST(0, COALESCE(p_free_slots, 0)) < 1 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVENTORY_FULL', 'error', 'Túi đồ cần ít nhất 1 ô trống để mua vật phẩm Chợ Đen.');
  END IF;

  INSERT INTO public.pk_profiles (account_id) VALUES (v_uid) ON CONFLICT (account_id) DO NOTHING;
  SELECT * INTO v_prof FROM public.pk_profiles WHERE account_id = v_uid FOR UPDATE;

  IF v_prof.blood_pearls < v_cost THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INSUFFICIENT_BLOOD_PEARLS',
      'need', v_cost,
      'have', v_prof.blood_pearls,
      'error', format('Cần %s Huyết Châu (hiện có %s Huyết Châu).', v_cost, v_prof.blood_pearls)
    );
  END IF;

  UPDATE public.pk_profiles
     SET blood_pearls = blood_pearls - v_cost,
         updated_at   = v_now
   WHERE account_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'offerId', v_offer,
    'costBloodPearls', v_cost,
    'bloodPearlsLeft', v_prof.blood_pearls - v_cost,
    'diamondsAwarded', 0,
    'reward', jsonb_build_object(
      'name', v_name,
      'itemId', v_item_id,
      'qty', v_qty,
      'bound', true,
      'title', v_title_id
    ),
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

-- Grant execute strictly on public Stage 1B RPCs
GRANT EXECUTE ON FUNCTION public.rpc_pk_get_state(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_record_aggression(text, text, integer, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_resolve_kill(text, text, integer, integer, boolean, boolean, bigint, text, text, integer, double precision, double precision) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_mark_disconnect_ghost(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_get_bounty_board(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_update_wanted_position(text, integer, double precision, double precision, text, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_prison_work(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_prison_bail(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_cleanse_karma(text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_pk_buy_black_market(text, text, integer) TO anon, authenticated;
