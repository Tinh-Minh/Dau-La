-- ============================================================================
-- MIGRATION 035: STAGE 1 — APP_PRIVATE SECURITY LOCK, FEATURE FLAGS,
-- SYSTEM MAILBOX, DAILY CHECK-IN, GIFTCODES, GLOBAL LEADERBOARD &
-- TRIBULATION ANTI-COMBAT-LOGGING (v2.18.0)
--
-- Strictly additive & idempotent (ZERO DROP / ZERO DELETE / ZERO TRUNCATE!).
-- All user/account IDs use `text` matching `app_private.resolve_actor_user_id`.
-- Strict Economy Invariants:
--   * Single-Denomination Spirit Stones (linhThachHa OR linhThachThuong, never mixed)
--   * ZERO free Diamonds (Kim Cuong) in Mail, Daily Check-in, Giftcodes or Leaderboard!
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. LOCK DOWN `app_private` SCHEMA & ENABLE RLS ON ALL 3 INTERNAL TABLES
-- ----------------------------------------------------------------------------
ALTER TABLE app_private.account_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.account_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.rare_skill_roll_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA app_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. FEATURE FLAGS (EMERGENCY KILL SWITCH)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feature_flags (
  flag_key    text PRIMARY KEY,
  is_enabled  boolean NOT NULL DEFAULT true,
  description text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.feature_flags TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'feature_flags' AND policyname = 'feature_flags_read_all'
  ) THEN
    CREATE POLICY feature_flags_read_all ON public.feature_flags
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;

INSERT INTO public.feature_flags (flag_key, is_enabled, description) VALUES
  ('system_mailbox', true, 'Hộp Thư Hệ Thống & nhận quà đính kèm nguyên tử'),
  ('daily_checkin', true, 'Điểm Danh 7 ngày theo giờ Việt Nam UTC+7 (0 Kim Cương)'),
  ('gift_codes', true, 'Đổi Mã Quà Tặng (Giftcode) có khóa dòng chống nhận trùng'),
  ('global_leaderboard', true, 'Bảng Xếp Hạng Toàn Server (Lực Chiến, Cảnh Giới, Lôi Đài, Sơn Môn)'),
  ('open_world_death_penalty', true, 'Phạt tử vong ngoài Thế Giới Mở từ Trúc Cơ (Lv.8+)'),
  ('gear_durability', true, 'Hao mòn độ bền trang bị & sửa đồ tại Thợ Rèn / Gia Viên'),
  ('tribulation_bottleneck_item', true, 'Yêu cầu Linh Vật Đột Phá tại Bình Cảnh Tầng 7 & chống Combat Logging')
ON CONFLICT (flag_key) DO NOTHING;

CREATE OR REPLACE FUNCTION app_private.is_feature_enabled(p_flag_key text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_enabled boolean;
BEGIN
  SELECT is_enabled INTO v_enabled
    FROM public.feature_flags
   WHERE flag_key = p_flag_key;
  RETURN COALESCE(v_enabled, true);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_get_feature_flags()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_flags jsonb := '{}'::jsonb;
  v_now_ms bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  SELECT COALESCE(jsonb_object_agg(flag_key, is_enabled), '{}'::jsonb)
    INTO v_flags
    FROM public.feature_flags;
  RETURN jsonb_build_object(
    'ok', true,
    'flags', v_flags,
    'serverNowMs', v_now_ms
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. SYSTEM MAILBOX (`public.system_mails` + `public.mail_claims`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_mails (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_account_id text NULL,
  title             text NOT NULL,
  body              text NOT NULL DEFAULT '',
  attachments       jsonb NOT NULL DEFAULT '{}'::jsonb,
  category          text NOT NULL DEFAULT 'system' CHECK (category IN ('system', 'leaderboard', 'compensation', 'event')),
  dedup_key         text UNIQUE NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);

CREATE TABLE IF NOT EXISTS public.mail_claims (
  mail_id    uuid NOT NULL REFERENCES public.system_mails(id) ON DELETE RESTRICT,
  account_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mail_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_system_mails_target_exp ON public.system_mails (target_account_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_claims_account ON public.mail_claims (account_id, claimed_at DESC);

ALTER TABLE public.system_mails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_mails FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.mail_claims FROM PUBLIC, anon, authenticated;

-- Seed 1 non-expiring-soon welcome mail (Single-Denomination 20 Hạ Phẩm + 1 Đá Cường Hóa, 0 Kim Cương)
INSERT INTO public.system_mails (target_account_id, title, body, attachments, category, dedup_key, expires_at)
VALUES (
  NULL,
  'Thư Chào Mừng Tu Sĩ — Bản Cập Nhật Tu Luyện Mới',
  'Chào mừng đạo hữu bước vào kỷ nguyên tu luyện mới tại Đấu Tu Đại Lục! Ban Quản Trị gửi tặng lễ vật khởi hành (không bao gồm Kim Cương). Hãy nhớ mang theo Đan Dược và Linh Vật Đột Phá khi độ kiếp ngoài hoang dã!',
  jsonb_build_object(
    'linhThachHa', 20,
    'linhThachThuong', 0,
    'items', jsonb_build_array(
      jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 1, 'bound', true)
    )
  ),
  'system',
  'stage1_welcome_mail_v1',
  now() + interval '180 days'
)
ON CONFLICT (dedup_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rpc_mail_list(p_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid      text;
  v_now      timestamptz := now();
  v_now_ms   bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_mails    jsonb := '[]'::jsonb;
  v_unclaimed int := 0;
BEGIN
  IF NOT app_private.is_feature_enabled('system_mailbox') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hộp Thư Hệ Thống đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'title', m.title,
      'body', m.body,
      'category', m.category,
      'attachments', m.attachments,
      'createdAt', m.created_at,
      'expiresAt', m.expires_at,
      'claimed', (c.mail_id IS NOT NULL),
      'claimedAt', c.claimed_at
    ) ORDER BY (c.mail_id IS NOT NULL) ASC, m.created_at DESC
  ), '[]'::jsonb),
  COUNT(*) FILTER (WHERE c.mail_id IS NULL)
    INTO v_mails, v_unclaimed
    FROM public.system_mails m
    LEFT JOIN public.mail_claims c
      ON c.mail_id = m.id AND c.account_id = v_uid
   WHERE (m.target_account_id IS NULL OR m.target_account_id = v_uid)
     AND m.expires_at > v_now;

  RETURN jsonb_build_object(
    'ok', true,
    'mails', v_mails,
    'unclaimedCount', v_unclaimed,
    'serverNowMs', v_now_ms
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_mail_claim(
  p_token                text,
  p_mail_id              uuid,
  p_free_inventory_slots integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid          text;
  v_mail         public.system_mails%ROWTYPE;
  v_now          timestamptz := now();
  v_items        jsonb;
  v_needed_slots integer := 0;
  v_free_slots   integer := GREATEST(0, COALESCE(p_free_inventory_slots, 0));
  v_ha           integer := 0;
  v_thuong       integer := 0;
  v_claimed_id   uuid;
BEGIN
  IF NOT app_private.is_feature_enabled('system_mailbox') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hộp Thư Hệ Thống đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;
  IF p_mail_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã thư.');
  END IF;

  -- Deterministic per-(account, mail) transaction lock against concurrent double-click / multi-tab races
  PERFORM pg_advisory_xact_lock(hashtext('mail_claim_' || v_uid || '_' || p_mail_id::text));

  SELECT * INTO v_mail
    FROM public.system_mails
   WHERE id = p_mail_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'MAIL_NOT_FOUND', 'error', 'Thư không tồn tại.');
  END IF;

  IF v_mail.target_account_id IS NOT NULL AND v_mail.target_account_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'error', 'Bạn không có quyền nhận thư này.');
  END IF;

  IF v_mail.expires_at <= v_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'MAIL_EXPIRED', 'error', 'Thư này đã hết hạn nhận thưởng.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.mail_claims WHERE mail_id = p_mail_id AND account_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CLAIMED', 'error', 'Thư này đã được nhận thưởng trước đó.');
  END IF;

  v_items := COALESCE(v_mail.attachments->'items', '[]'::jsonb);
  IF jsonb_typeof(v_items) = 'array' THEN
    SELECT COUNT(*) INTO v_needed_slots
      FROM jsonb_array_elements(v_items) elem
     WHERE COALESCE((elem->>'qty')::integer, 1) > 0;
  END IF;

  -- UNHAPPY-CASE GUARD: Refuse claim WITHOUT marking claimed if inventory is full!
  IF v_needed_slots > v_free_slots THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVENTORY_FULL',
      'neededSlots', v_needed_slots,
      'freeSlots', v_free_slots,
      'error', format('Túi đồ cần tối thiểu %s ô trống để nhận thư này (hiện còn %s ô). Thư vẫn được giữ nguyên!', v_needed_slots, v_free_slots)
    );
  END IF;

  INSERT INTO public.mail_claims (mail_id, account_id, claimed_at)
  VALUES (p_mail_id, v_uid, v_now)
  ON CONFLICT (mail_id, account_id) DO NOTHING
  RETURNING mail_id INTO v_claimed_id;

  IF v_claimed_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CLAIMED', 'error', 'Thư này đã được nhận thưởng trước đó.');
  END IF;

  -- Enforce strict single-denomination & ZERO free diamonds!
  v_thuong := GREATEST(0, COALESCE((v_mail.attachments->>'linhThachThuong')::integer, 0));
  v_ha     := CASE WHEN v_thuong > 0 THEN 0 ELSE GREATEST(0, COALESCE((v_mail.attachments->>'linhThachHa')::integer, 0)) END;

  RETURN jsonb_build_object(
    'ok', true,
    'mailId', p_mail_id,
    'claimedAt', v_now,
    'rewards', jsonb_build_object(
      'linhThachHa', v_ha,
      'linhThachThuong', v_thuong,
      'totalHaPham', (v_thuong * 100) + v_ha,
      'diamonds', 0,
      'items', v_items
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. DAILY CHECK-IN 7 DAYS (`public.daily_checkins`) — 0 DIAMONDS!
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_checkins (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   text NOT NULL,
  checkin_date date NOT NULL,
  streak_day   integer NOT NULL CHECK (streak_day BETWEEN 1 AND 7),
  reward       jsonb NOT NULL DEFAULT '{}'::jsonb,
  claimed_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, checkin_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_checkins_account ON public.daily_checkins (account_id, checkin_date DESC);

ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_checkins FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.get_checkin_day_reward(p_day integer)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE GREATEST(1, LEAST(7, COALESCE(p_day, 1)))
    WHEN 1 THEN jsonb_build_object(
      'day', 1, 'label', 'Ngày 1', 'linhThachHa', 15, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 1, 'bound', true))
    )
    WHEN 2 THEN jsonb_build_object(
      'day', 2, 'label', 'Ngày 2', 'linhThachHa', 20, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(jsonb_build_object('id', 'herb_100', 'name', 'Thảo Dược 100 Năm', 'qty', 2, 'bound', true))
    )
    WHEN 3 THEN jsonb_build_object(
      'day', 3, 'label', 'Ngày 3', 'linhThachHa', 25, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 2, 'bound', true))
    )
    WHEN 4 THEN jsonb_build_object(
      'day', 4, 'label', 'Ngày 4', 'linhThachHa', 30, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(jsonb_build_object('id', 'beast_core', 'name', 'Yêu Đan Hồn Thú', 'qty', 1, 'bound', true))
    )
    WHEN 5 THEN jsonb_build_object(
      'day', 5, 'label', 'Ngày 5', 'linhThachHa', 35, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(jsonb_build_object('id', 'protect_charm', 'name', 'Bùa Bảo Hộ', 'qty', 1, 'bound', true))
    )
    WHEN 6 THEN jsonb_build_object(
      'day', 6, 'label', 'Ngày 6', 'linhThachHa', 40, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(
        jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 2, 'bound', true),
        jsonb_build_object('id', 'herb_1000', 'name', 'Thảo Dược 1000 Năm', 'qty', 1, 'bound', true)
      )
    )
    ELSE jsonb_build_object(
      'day', 7, 'label', 'Ngày 7', 'linhThachHa', 60, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(
        jsonb_build_object('id', 'bt_truc_co_dan', 'name', 'Trúc Cơ Đan', 'qty', 1, 'bound', true),
        jsonb_build_object('id', 'protect_charm', 'name', 'Bùa Bảo Hộ', 'qty', 1, 'bound', true)
      )
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_daily_checkin_status(p_token text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_today_vn      date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_now_ms        bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
  v_claimed_today boolean := false;
  v_total_days    integer := 0;
  v_next_day      integer := 1;
  v_ladder        jsonb := '[]'::jsonb;
  v_i             integer;
BEGIN
  IF NOT app_private.is_feature_enabled('daily_checkin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Điểm Danh đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.daily_checkins WHERE account_id = v_uid AND checkin_date = v_today_vn),
         COUNT(*)
    INTO v_claimed_today, v_total_days
    FROM public.daily_checkins
   WHERE account_id = v_uid;

  IF v_claimed_today THEN
    v_next_day := ((GREATEST(1, v_total_days) - 1) % 7) + 1;
  ELSE
    v_next_day := (v_total_days % 7) + 1;
  END IF;

  FOR v_i IN 1..7 LOOP
    v_ladder := v_ladder || jsonb_build_array(app_private.get_checkin_day_reward(v_i));
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'todayVn', v_today_vn::text,
    'claimedToday', v_claimed_today,
    'currentDay', v_next_day,
    'totalClaimedDays', v_total_days,
    'ladder', v_ladder,
    'serverNowMs', v_now_ms
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_daily_checkin_claim(
  p_token                text,
  p_free_inventory_slots integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid          text;
  v_today_vn     date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_total_days   integer := 0;
  v_day          integer := 1;
  v_reward       jsonb;
  v_items        jsonb;
  v_needed_slots integer := 0;
  v_free_slots   integer := GREATEST(0, COALESCE(p_free_inventory_slots, 0));
  v_inserted_id  uuid;
BEGIN
  IF NOT app_private.is_feature_enabled('daily_checkin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Điểm Danh đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('daily_checkin_' || v_uid || '_' || v_today_vn::text));

  IF EXISTS (SELECT 1 FROM public.daily_checkins WHERE account_id = v_uid AND checkin_date = v_today_vn) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CHECKED_IN', 'error', 'Hôm nay bạn đã điểm danh rồi! Quay lại sau 00:00:00.');
  END IF;

  SELECT COUNT(*) INTO v_total_days FROM public.daily_checkins WHERE account_id = v_uid;
  v_day := (v_total_days % 7) + 1;
  v_reward := app_private.get_checkin_day_reward(v_day);
  v_items := COALESCE(v_reward->'items', '[]'::jsonb);

  IF jsonb_typeof(v_items) = 'array' THEN
    SELECT COUNT(*) INTO v_needed_slots
      FROM jsonb_array_elements(v_items) elem
     WHERE COALESCE((elem->>'qty')::integer, 1) > 0;
  END IF;

  IF v_needed_slots > v_free_slots THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVENTORY_FULL',
      'neededSlots', v_needed_slots,
      'freeSlots', v_free_slots,
      'error', format('Túi đồ cần %s ô trống để nhận quà Điểm Danh Ngày %s.', v_needed_slots, v_day)
    );
  END IF;

  INSERT INTO public.daily_checkins (account_id, checkin_date, streak_day, reward)
  VALUES (v_uid, v_today_vn, v_day, v_reward)
  ON CONFLICT (account_id, checkin_date) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CHECKED_IN', 'error', 'Hôm nay bạn đã điểm danh rồi!');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'todayVn', v_today_vn::text,
    'streakDay', v_day,
    'rewards', v_reward || jsonb_build_object('totalHaPham', COALESCE((v_reward->>'linhThachHa')::integer, 0), 'diamonds', 0)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. GIFT CODES (`public.gift_codes` + `public.gift_code_redemptions`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gift_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE,
  title      text NOT NULL DEFAULT 'Quà Tặng Hệ Thống',
  rewards    jsonb NOT NULL DEFAULT '{}'::jsonb,
  max_uses   integer NOT NULL DEFAULT 1000 CHECK (max_uses >= 1),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at  timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_code_redemptions (
  code_id     uuid NOT NULL REFERENCES public.gift_codes(id) ON DELETE RESTRICT,
  account_id  text NOT NULL,
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (code_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_gift_code_redemptions_account ON public.gift_code_redemptions (account_id, redeemed_at DESC);

ALTER TABLE public.gift_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_code_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gift_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.gift_code_redemptions FROM PUBLIC, anon, authenticated;

INSERT INTO public.gift_codes (code, title, rewards, max_uses, starts_at, expires_at, is_active) VALUES
  (
    'DAUTU2026',
    'Lễ Vật Khai Môn Đấu Tu 2026',
    jsonb_build_object(
      'linhThachHa', 30, 'linhThachThuong', 0, 'diamonds', 0,
      'items', jsonb_build_array(
        jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 2, 'bound', true),
        jsonb_build_object('id', 'bt_truc_co_dan', 'name', 'Trúc Cơ Đan', 'qty', 1, 'bound', true)
      )
    ),
    10000,
    now() - interval '1 day',
    now() + interval '365 days',
    true
  ),
  (
    'DAUTUEXPIRED',
    'Mã Quà Hết Hạn (Kiểm Thử)',
    jsonb_build_object('linhThachHa', 10, 'linhThachThuong', 0, 'diamonds', 0, 'items', '[]'::jsonb),
    100,
    now() - interval '30 days',
    now() - interval '1 day',
    true
  )
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rpc_redeem_gift_code(
  p_token                text,
  p_code                 text,
  p_free_inventory_slots integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid          text;
  v_norm_code    text := upper(btrim(COALESCE(p_code, '')));
  v_row          public.gift_codes%ROWTYPE;
  v_now          timestamptz := now();
  v_items        jsonb;
  v_needed_slots integer := 0;
  v_free_slots   integer := GREATEST(0, COALESCE(p_free_inventory_slots, 0));
  v_ha           integer := 0;
  v_thuong       integer := 0;
  v_inserted_id  uuid;
BEGIN
  IF NOT app_private.is_feature_enabled('gift_codes') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Hệ thống Giftcode đang tạm bảo trì.');
  END IF;
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;
  IF v_norm_code = '' OR length(v_norm_code) > 40 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CODE', 'error', 'Mã quà tặng không hợp lệ.');
  END IF;

  -- Lock the gift_codes row FOR UPDATE so used_count & redemptions are strictly atomic!
  SELECT * INTO v_row
    FROM public.gift_codes
   WHERE code = v_norm_code
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CODE', 'error', 'Mã quà tặng không tồn tại hoặc nhập sai.');
  END IF;

  IF NOT v_row.is_active THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CODE_INACTIVE', 'error', 'Mã quà tặng này đã bị tạm khóa.');
  END IF;

  IF v_now < v_row.starts_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CODE_NOT_STARTED', 'error', 'Mã quà tặng chưa đến thời gian sử dụng.');
  END IF;

  IF v_now > v_row.expires_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CODE_EXPIRED', 'error', 'Mã quà tặng đã hết hạn sử dụng.');
  END IF;

  IF v_row.used_count >= v_row.max_uses THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CODE_LIMIT_REACHED', 'error', 'Mã quà tặng đã hết lượt sử dụng.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.gift_code_redemptions WHERE code_id = v_row.id AND account_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_REDEEMED', 'error', 'Tài khoản này đã sử dụng mã quà tặng này rồi.');
  END IF;

  v_items := COALESCE(v_row.rewards->'items', '[]'::jsonb);
  IF jsonb_typeof(v_items) = 'array' THEN
    SELECT COUNT(*) INTO v_needed_slots
      FROM jsonb_array_elements(v_items) elem
     WHERE COALESCE((elem->>'qty')::integer, 1) > 0;
  END IF;

  IF v_needed_slots > v_free_slots THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVENTORY_FULL',
      'neededSlots', v_needed_slots,
      'freeSlots', v_free_slots,
      'error', format('Túi đồ cần %s ô trống để nhận Giftcode (hiện còn %s ô).', v_needed_slots, v_free_slots)
    );
  END IF;

  INSERT INTO public.gift_code_redemptions (code_id, account_id, redeemed_at)
  VALUES (v_row.id, v_uid, v_now)
  ON CONFLICT (code_id, account_id) DO NOTHING
  RETURNING code_id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_REDEEMED', 'error', 'Tài khoản này đã sử dụng mã quà tặng này rồi.');
  END IF;

  UPDATE public.gift_codes
     SET used_count = used_count + 1
   WHERE id = v_row.id;

  v_thuong := GREATEST(0, COALESCE((v_row.rewards->>'linhThachThuong')::integer, 0));
  v_ha     := CASE WHEN v_thuong > 0 THEN 0 ELSE GREATEST(0, COALESCE((v_row.rewards->>'linhThachHa')::integer, 0)) END;

  RETURN jsonb_build_object(
    'ok', true,
    'code', v_row.code,
    'title', v_row.title,
    'rewards', jsonb_build_object(
      'linhThachHa', v_ha,
      'linhThachThuong', v_thuong,
      'totalHaPham', (v_thuong * 100) + v_ha,
      'diamonds', 0,
      'items', v_items
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. GLOBAL LEADERBOARD & WEEKLY RESET (`leaderboard_snapshots` + `season_rewards`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leaderboard_snapshots (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_key     text NOT NULL,
  board_type   text NOT NULL CHECK (board_type IN ('power', 'realm', 'arena', 'sect')),
  rank_pos     integer NOT NULL CHECK (rank_pos >= 1),
  account_id   text NOT NULL,
  display_name text NOT NULL,
  score        bigint NOT NULL CHECK (score >= 0),
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (week_key, board_type, rank_pos)
);

CREATE TABLE IF NOT EXISTS public.season_rewards (
  week_key     text PRIMARY KEY,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  rewards_sent integer NOT NULL DEFAULT 0,
  summary      jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_lb_snapshots_week_board ON public.leaderboard_snapshots (week_key, board_type, rank_pos);

ALTER TABLE public.leaderboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.season_rewards FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_get_global_leaderboard(
  p_board text DEFAULT 'power',
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_board       text := lower(btrim(COALESCE(p_board, 'power')));
  v_limit       integer := GREATEST(1, LEAST(100, COALESCE(p_limit, 50)));
  v_rows        jsonb := '[]'::jsonb;
  v_vn_now      timestamp := now() AT TIME ZONE 'Asia/Ho_Chi_Minh';
  v_week_start  date := date_trunc('week', v_vn_now)::date; -- Monday 00:00 UTC+7
  v_next_mon_ts timestamptz := ((v_week_start + 7)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_week_key    text := to_char(v_week_start, 'IYYY-"W"IW');
  v_now_ms      bigint := floor(extract(epoch FROM now()) * 1000)::bigint;
BEGIN
  IF NOT app_private.is_feature_enabled('global_leaderboard') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FEATURE_DISABLED', 'error', 'Bảng Xếp Hạng đang tạm bảo trì.');
  END IF;

  IF v_board NOT IN ('power', 'realm', 'arena', 'sect') THEN
    v_board := 'power';
  END IF;

  IF v_board = 'power' THEN
    WITH flagged AS (
      SELECT DISTINCT user_id FROM public.cheat_flags
       WHERE lower(COALESCE(severity, '')) IN ('high', 'critical', 'severe', 'ban')
    ),
    ranked AS (
      SELECT
        p.id AS account_id,
        COALESCE(NULLIF(btrim(gs.character_name), ''), NULLIF(btrim(p.display_name), ''), p.username, 'Tu Sĩ') AS display_name,
        LEAST(249999, GREATEST(0, COALESCE(
          NULLIF(p.dao_hanh, 0),
          NULLIF(af.dao_hanh, 0),
          (65 + LEAST(112, GREATEST(1, COALESCE(gs.level, p.level, 1))) * 140)
        ))) AS score,
        LEAST(112, GREATEST(1, COALESCE(gs.level, p.level, 1))) AS lv,
        COALESCE(NULLIF(btrim(p.realm_label), ''), NULLIF(btrim(af.realm), ''), 'Luyện Khí Tầng 1') AS realm_label
      FROM public.player_profiles p
      LEFT JOIN public.game_saves gs ON gs.user_id = p.id
      LEFT JOIN public.arena_fighters af ON af.user_id = p.id
      LEFT JOIN flagged f ON f.user_id = p.id
      WHERE f.user_id IS NULL
        AND COALESCE(p.dao_hanh, 0) BETWEEN 0 AND 250000
        AND COALESCE(af.dao_hanh, 0) BETWEEN 0 AND 250000
        AND COALESCE(gs.level, p.level, 1) BETWEEN 1 AND 112
      ORDER BY score DESC, lv DESC, p.created_at ASC
      LIMIT v_limit
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'rank', rn,
      'accountId', account_id,
      'displayName', display_name,
      'score', score,
      'level', lv,
      'realmLabel', realm_label
    ) ORDER BY rn), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT row_number() OVER () AS rn, * FROM ranked) t;

  ELSIF v_board = 'realm' THEN
    WITH flagged AS (
      SELECT DISTINCT user_id FROM public.cheat_flags
       WHERE lower(COALESCE(severity, '')) IN ('high', 'critical', 'severe', 'ban')
    ),
    ranked AS (
      SELECT
        p.id AS account_id,
        COALESCE(NULLIF(btrim(gs.character_name), ''), NULLIF(btrim(p.display_name), ''), p.username, 'Tu Sĩ') AS display_name,
        LEAST(112, GREATEST(1, COALESCE(gs.level, p.level, 1))) AS score,
        LEAST(249999, GREATEST(0, COALESCE(p.dao_hanh, 0))) AS dao_hanh,
        COALESCE(NULLIF(btrim(p.realm_label), ''), 'Luyện Khí Tầng 1') AS realm_label
      FROM public.player_profiles p
      LEFT JOIN public.game_saves gs ON gs.user_id = p.id
      LEFT JOIN flagged f ON f.user_id = p.id
      WHERE f.user_id IS NULL
        AND COALESCE(gs.level, p.level, 1) BETWEEN 1 AND 112
        AND COALESCE(p.dao_hanh, 0) BETWEEN 0 AND 250000
      ORDER BY score DESC, dao_hanh DESC, p.created_at ASC
      LIMIT v_limit
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'rank', rn,
      'accountId', account_id,
      'displayName', display_name,
      'score', score,
      'level', score,
      'daoHanh', dao_hanh,
      'realmLabel', realm_label
    ) ORDER BY rn), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT row_number() OVER () AS rn, * FROM ranked) t;

  ELSIF v_board = 'arena' THEN
    WITH flagged AS (
      SELECT DISTINCT user_id FROM public.cheat_flags
       WHERE lower(COALESCE(severity, '')) IN ('high', 'critical', 'severe', 'ban')
    ),
    ranked AS (
      SELECT
        a.user_id AS account_id,
        COALESCE(NULLIF(btrim(a.name), ''), 'Võ Giả') AS display_name,
        GREATEST(0, COALESCE(a.wins, 0)) AS score,
        LEAST(249999, GREATEST(0, COALESCE(a.dao_hanh, 0))) AS dao_hanh,
        LEAST(112, GREATEST(1, COALESCE(a.lv, 1))) AS lv,
        COALESCE(a.soul_name, '') AS soul_name
      FROM public.arena_fighters a
      LEFT JOIN flagged f ON f.user_id = a.user_id
      WHERE f.user_id IS NULL
        AND COALESCE(a.dao_hanh, 0) BETWEEN 0 AND 250000
        AND COALESCE(a.lv, 1) BETWEEN 1 AND 112
      ORDER BY score DESC, dao_hanh DESC
      LIMIT v_limit
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'rank', rn,
      'accountId', account_id,
      'displayName', display_name,
      'score', score,
      'wins', score,
      'daoHanh', dao_hanh,
      'level', lv,
      'soulName', soul_name
    ) ORDER BY rn), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT row_number() OVER () AS rn, * FROM ranked) t;

  ELSE -- 'sect'
    WITH flagged AS (
      SELECT DISTINCT user_id FROM public.cheat_flags
       WHERE lower(COALESCE(severity, '')) IN ('high', 'critical', 'severe', 'ban')
    ),
    ranked AS (
      SELECT
        s.leader_user_id AS account_id,
        COALESCE(NULLIF(btrim(s.sect_name), ''), 'Sơn Môn') AS display_name,
        COALESCE(s.leader_name, 'Tông Chủ') AS leader_name,
        GREATEST(1, COALESCE(s.level, 1)) AS sect_lv,
        COALESCE(array_length(s.member_ids, 1), 1) AS member_count,
        (GREATEST(1, COALESCE(s.level, 1)) * 1000 + COALESCE(array_length(s.member_ids, 1), 1) * 50) AS score
      FROM public.open_world_sects s
      LEFT JOIN flagged f ON f.user_id = s.leader_user_id
      WHERE f.user_id IS NULL
        AND COALESCE(s.status, 'active') = 'active'
        AND COALESCE(s.land_status, 'claimed') = 'claimed'
      ORDER BY score DESC, sect_lv DESC, s.created_at ASC
      LIMIT v_limit
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'rank', rn,
      'accountId', account_id,
      'displayName', display_name,
      'leaderName', leader_name,
      'level', sect_lv,
      'memberCount', member_count,
      'score', score
    ) ORDER BY rn), '[]'::jsonb)
      INTO v_rows
      FROM (SELECT row_number() OVER () AS rn, * FROM ranked) t;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'board', v_board,
    'weekKey', v_week_key,
    'nextWeeklyResetMs', floor(extract(epoch FROM v_next_mon_ts) * 1000)::bigint,
    'serverNowMs', v_now_ms,
    'entries', v_rows
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_finalize_weekly_leaderboard(p_week_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_week_key text := btrim(COALESCE(p_week_key, ''));
  v_inserted text;
  v_board    text;
  v_lb       jsonb;
  v_entry    jsonb;
  v_rank     integer;
  v_acc      text;
  v_name     text;
  v_att      jsonb;
  v_sent     integer := 0;
BEGIN
  IF v_week_key = '' THEN
    v_week_key := to_char(date_trunc('week', now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'IYYY-"W"IW');
  END IF;

  -- Strictly idempotent: running twice for the same week_key never double-grants rewards!
  INSERT INTO public.season_rewards (week_key, finalized_at, rewards_sent)
  VALUES (v_week_key, now(), 0)
  ON CONFLICT (week_key) DO NOTHING
  RETURNING week_key INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'alreadyFinalized', true, 'weekKey', v_week_key);
  END IF;

  FOREACH v_board IN ARRAY ARRAY['power', 'realm', 'arena', 'sect'] LOOP
    v_lb := public.rpc_get_global_leaderboard(v_board, 50);
    IF COALESCE((v_lb->>'ok')::boolean, false) THEN
      FOR v_entry IN SELECT * FROM jsonb_array_elements(COALESCE(v_lb->'entries', '[]'::jsonb)) LOOP
        v_rank := COALESCE((v_entry->>'rank')::integer, 0);
        v_acc  := COALESCE(v_entry->>'accountId', '');
        v_name := COALESCE(v_entry->>'displayName', 'Tu Sĩ');
        IF v_rank >= 1 AND v_acc <> '' THEN
          INSERT INTO public.leaderboard_snapshots (week_key, board_type, rank_pos, account_id, display_name, score, meta)
          VALUES (v_week_key, v_board, v_rank, v_acc, v_name, GREATEST(0, COALESCE((v_entry->>'score')::bigint, 0)), v_entry)
          ON CONFLICT (week_key, board_type, rank_pos) DO NOTHING;

          -- Send weekly Top 1..50 Power rewards via system_mails (Single-Denomination, 0 Diamonds!)
          IF v_board = 'power' AND v_rank <= 50 THEN
            IF v_rank = 1 THEN
              v_att := jsonb_build_object(
                'linhThachHa', 0, 'linhThachThuong', 5, 'diamonds', 0, 'title', 'Thiên Bảng Đệ Nhất (Tuần)',
                'items', jsonb_build_array(
                  jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 3, 'bound', true),
                  jsonb_build_object('id', 'protect_charm', 'name', 'Bùa Bảo Hộ', 'qty', 2, 'bound', true)
                )
              );
            ELSIF v_rank <= 3 THEN
              v_att := jsonb_build_object(
                'linhThachHa', 0, 'linhThachThuong', 3, 'diamonds', 0, 'title', 'Thiên Bảng Tam Giáp (Tuần)',
                'items', jsonb_build_array(
                  jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 2, 'bound', true),
                  jsonb_build_object('id', 'protect_charm', 'name', 'Bùa Bảo Hộ', 'qty', 1, 'bound', true)
                )
              );
            ELSIF v_rank <= 10 THEN
              v_att := jsonb_build_object(
                'linhThachHa', 0, 'linhThachThuong', 2, 'diamonds', 0, 'title', 'Thiên Bảng Thập Cường (Tuần)',
                'items', jsonb_build_array(
                  jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 2, 'bound', true)
                )
              );
            ELSE
              v_att := jsonb_build_object(
                'linhThachHa', 50, 'linhThachThuong', 0, 'diamonds', 0,
                'items', jsonb_build_array(
                  jsonb_build_object('id', 'enhance_stone', 'name', 'Đá Cường Hóa', 'qty', 1, 'bound', true)
                )
              );
            END IF;

            INSERT INTO public.system_mails (target_account_id, title, body, attachments, category, dedup_key, expires_at)
            VALUES (
              v_acc,
              format('Thưởng Bảng Xếp Hạng Tuần %s — Hạng #%s', v_week_key, v_rank),
              format('Chúc mừng %s đạt Hạng #%s BXH Đạo Hạnh tuần %s! Nhận lễ vật tôn vinh (không bao gồm Kim Cương).', v_name, v_rank, v_week_key),
              v_att,
              'leaderboard',
              'weekly_lb_' || v_week_key || '_' || v_acc,
              now() + interval '14 days'
            )
            ON CONFLICT (dedup_key) DO NOTHING;
            v_sent := v_sent + 1;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  UPDATE public.season_rewards
     SET rewards_sent = v_sent,
         summary = jsonb_build_object('boards', 4, 'powerMailsSent', v_sent)
   WHERE week_key = v_week_key;

  RETURN jsonb_build_object('ok', true, 'alreadyFinalized', false, 'weekKey', v_week_key, 'rewardsSent', v_sent);
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. TRIBULATION ANTI-COMBAT-LOGGING SESSIONS (`public.tribulation_sessions`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tribulation_sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       text NOT NULL,
  character_uid    text NOT NULL DEFAULT 'default',
  target_realm     integer NOT NULL CHECK (target_realm BETWEEN 1 AND 112),
  item_id          text NOT NULL,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'succeeded', 'failed_timeout', 'failed_death')),
  started_at       timestamptz NOT NULL DEFAULT now(),
  grace_expires_at timestamptz NOT NULL DEFAULT (now() + interval '45 seconds'),
  resolved_at      timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_trib_sessions_acc_status ON public.tribulation_sessions (account_id, status, started_at DESC);

ALTER TABLE public.tribulation_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tribulation_sessions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_tribulation_begin(
  p_token         text,
  p_target_realm  integer,
  p_item_id       text,
  p_character_uid text DEFAULT 'default'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid           text;
  v_char_uid      text := COALESCE(NULLIF(btrim(p_character_uid), ''), 'default');
  v_item_id       text := btrim(COALESCE(p_item_id, ''));
  v_now           timestamptz := now();
  v_grace_until   timestamptz := v_now + interval '45 seconds';
  v_expired_count integer := 0;
  v_sess_id       uuid;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;
  IF p_target_realm IS NULL OR p_target_realm < 2 OR p_target_realm > 112 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REALM', 'error', 'Cảnh giới đột phá không hợp lệ.');
  END IF;
  IF app_private.is_feature_enabled('tribulation_bottleneck_item') AND v_item_id = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'MISSING_ITEM', 'error', 'Thiếu Linh Vật Đột Phá bắt buộc.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('trib_session_' || v_uid));

  -- Mark any previously abandoned sessions past 45s grace window as failed_timeout!
  UPDATE public.tribulation_sessions
     SET status = 'failed_timeout',
         resolved_at = v_now
   WHERE account_id = v_uid
     AND status = 'active'
     AND grace_expires_at <= v_now;
  GET DIAGNOSTICS v_expired_count = ROW_COUNT;

  -- If another session is still active within 45s grace window, close it as failed_death before starting a fresh one
  UPDATE public.tribulation_sessions
     SET status = 'failed_death',
         resolved_at = v_now
   WHERE account_id = v_uid
     AND character_uid = v_char_uid
     AND status = 'active';

  INSERT INTO public.tribulation_sessions (account_id, character_uid, target_realm, item_id, status, started_at, grace_expires_at)
  VALUES (v_uid, v_char_uid, p_target_realm, COALESCE(NULLIF(v_item_id, ''), 'none'), 'active', v_now, v_grace_until)
  RETURNING id INTO v_sess_id;

  RETURN jsonb_build_object(
    'ok', true,
    'sessionId', v_sess_id,
    'targetRealm', p_target_realm,
    'itemId', v_item_id,
    'graceWindowSec', 45,
    'graceExpiresAtMs', floor(extract(epoch FROM v_grace_until) * 1000)::bigint,
    'priorTimedOutCount', v_expired_count,
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tribulation_resolve(
  p_token      text,
  p_session_id uuid,
  p_success    boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid     text;
  v_sess    public.tribulation_sessions%ROWTYPE;
  v_now     timestamptz := now();
  v_status  text;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Vui lòng đăng nhập lại.');
  END IF;
  IF p_session_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_INPUT', 'error', 'Thiếu mã phiên Độ Kiếp.');
  END IF;

  SELECT * INTO v_sess
    FROM public.tribulation_sessions
   WHERE id = p_session_id
     AND account_id = v_uid
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SESSION_NOT_FOUND', 'error', 'Không tìm thấy phiên Độ Kiếp.');
  END IF;

  IF v_sess.status <> 'active' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyResolved', true,
      'status', v_sess.status,
      'xpLossPct', CASE WHEN v_sess.status = 'succeeded' THEN 0 ELSE 0.15 END,
      'itemRefunded', false
    );
  END IF;

  -- If client disconnected/reconnected AFTER the 45s grace window, force failed_timeout even if client claims success!
  IF v_now > v_sess.grace_expires_at THEN
    v_status := 'failed_timeout';
  ELSIF COALESCE(p_success, false) THEN
    v_status := 'succeeded';
  ELSE
    v_status := 'failed_death';
  END IF;

  UPDATE public.tribulation_sessions
     SET status = v_status,
         resolved_at = v_now
   WHERE id = v_sess.id;

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyResolved', false,
    'sessionId', v_sess.id,
    'status', v_status,
    'combatLogged', (v_status = 'failed_timeout'),
    'xpLossPct', CASE WHEN v_status = 'succeeded' THEN 0 ELSE 0.15 END,
    'itemRefunded', false,
    'serverNowMs', floor(extract(epoch FROM v_now) * 1000)::bigint
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_tribulation_check_pending(
  p_token         text,
  p_character_uid text DEFAULT 'default'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private, extensions
AS $$
DECLARE
  v_uid      text;
  v_char_uid text := COALESCE(NULLIF(btrim(p_character_uid), ''), 'default');
  v_sess     public.tribulation_sessions%ROWTYPE;
  v_now      timestamptz := now();
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_sess
    FROM public.tribulation_sessions
   WHERE account_id = v_uid
     AND character_uid = v_char_uid
     AND status = 'active'
   ORDER BY started_at DESC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'hasPendingFailure', false);
  END IF;

  -- Any active session encountered on fresh login/reload (abandoned via Alt+F4 or past 45s grace) is resolved as failed_timeout!
  UPDATE public.tribulation_sessions
     SET status = 'failed_timeout',
         resolved_at = v_now
   WHERE id = v_sess.id;

  RETURN jsonb_build_object(
    'ok', true,
    'hasPendingFailure', true,
    'combatLogged', true,
    'sessionId', v_sess.id,
    'targetRealm', v_sess.target_realm,
    'itemId', v_sess.item_id,
    'xpLossPct', 0.15,
    'itemRefunded', false
  );
END;
$$;

-- Grant execute strictly on public RPCs
GRANT EXECUTE ON FUNCTION public.rpc_get_feature_flags() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mail_list(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mail_claim(text, uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_daily_checkin_status(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_daily_checkin_claim(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_redeem_gift_code(text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_global_leaderboard(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_finalize_weekly_leaderboard(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tribulation_begin(text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tribulation_resolve(text, uuid, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_tribulation_check_pending(text, text) TO anon, authenticated;
