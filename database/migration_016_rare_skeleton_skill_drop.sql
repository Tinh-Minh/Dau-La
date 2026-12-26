-- ============================================================================
-- ĐẤU TU ĐẠI LỤC — MIGRATION 016: RARE SKILL DROP (0.1% B4-B5 DUNGEON AUTHORITATIVE)
--
-- Target: Supabase PostgreSQL (100% idempotent, ZERO DROP / DELETE / TRUNCATE!)
-- Core Guarantees:
--   1. Public hall-of-fame table `public.rare_skill_drops` (RLS enabled: public
--      SELECT only; REVOKE INSERT/UPDATE/DELETE from anon/authenticated; writes
--      strictly via SECURITY DEFINER RPC).
--   2. Anti-spam ledger `app_private.rare_skill_roll_log` preventing duplicate
--      client RPC spam per dungeon completion.
--   3. Authoritative RPC `public.rpc_roll_dungeon_rare_skill(p_dungeon_tier,
--      p_dungeon_id, p_token)`:
--        - Validates active session token from `app_private.account_sessions`.
--        - Hard-enforces `p_dungeon_tier IN (4, 5)` -> 0% drop for B1/B2/B3/map.
--        - Server-side `random() < 0.001` (exact 0.1% probability).
--        - On hit: logs to `public.rare_skill_drops` and returns
--          `{ ok: true, dropped: true, itemId: 'skill_book_summon_skeleton',
--             skillId: 'summon_skeleton', rarity: 'mythic' }`.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.rare_skill_drops (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        text NOT NULL,
  character_name text NOT NULL DEFAULT 'Tu Sĩ',
  skill_id       text NOT NULL,
  dungeon_tier   integer NOT NULL CHECK (dungeon_tier IN (4, 5)),
  dungeon_id     text,
  dropped_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rare_skill_drops_recent
  ON public.rare_skill_drops (dropped_at DESC);

CREATE INDEX IF NOT EXISTS idx_rare_skill_drops_user
  ON public.rare_skill_drops (user_id, skill_id);

ALTER TABLE public.rare_skill_drops ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'rare_skill_drops'
       AND policyname = 'rare_skill_drops_public_read'
  ) THEN
    CREATE POLICY rare_skill_drops_public_read
      ON public.rare_skill_drops
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.rare_skill_drops FROM anon, authenticated;
GRANT SELECT ON TABLE public.rare_skill_drops TO anon, authenticated;

-- Private anti-spam roll log (1 authoritative roll per player per dungeon instance/key)
CREATE TABLE IF NOT EXISTS app_private.rare_skill_roll_log (
  user_id      text NOT NULL,
  dungeon_key  text NOT NULL,
  dungeon_tier integer NOT NULL,
  dropped      boolean NOT NULL DEFAULT false,
  rolled_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dungeon_key)
);

CREATE OR REPLACE FUNCTION public.rpc_roll_dungeon_rare_skill(
  p_dungeon_tier integer,
  p_dungeon_id   text,
  p_token        text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, extensions
AS $function$
DECLARE
  v_thash       text;
  v_uid         text;
  v_char_name   text;
  v_dkey        text;
  v_inserted    text;
  v_roll        double precision;
  v_hit         boolean;
  v_drop_id     uuid;
BEGIN
  -- 1. Strict session authentication via active session token
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'dropped', false,
      'error', 'AUTH_REQUIRED',
      'message', 'Cần đăng nhập hợp lệ để nhận thưởng Bí Cảnh.'
    );
  END IF;

  v_thash := encode(extensions.digest(btrim(p_token), 'sha256'), 'hex');

  SELECT s.user_id INTO v_uid
    FROM app_private.account_sessions s
   WHERE s.token_hash = v_thash
     AND s.expires_at > now()
   LIMIT 1;

  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'dropped', false,
      'error', 'AUTH_EXPIRED',
      'message', 'Phiên đăng nhập đã hết hạn.'
    );
  END IF;

  -- 2. Strict B4-B5 Dungeon Tier Gate (0% on B1, B2, B3 or open world)
  IF p_dungeon_tier IS NULL OR p_dungeon_tier NOT IN (4, 5) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'dropped', false,
      'reason', 'TIER_NOT_ELIGIBLE',
      'dungeonTier', COALESCE(p_dungeon_tier, 0),
      'dropRate', 0
    );
  END IF;

  -- 3. Anti-spam guard: strictly 1 roll per (user_id, dungeon_key)
  v_dkey := COALESCE(
    NULLIF(left(btrim(p_dungeon_id), 120), ''),
    'tier_' || p_dungeon_tier::text || '_' || to_char(now(), 'YYYYMMDDHH24MI')
  );

  INSERT INTO app_private.rare_skill_roll_log (user_id, dungeon_key, dungeon_tier, dropped)
  VALUES (v_uid, v_dkey, p_dungeon_tier, false)
  ON CONFLICT (user_id, dungeon_key) DO NOTHING
  RETURNING dungeon_key INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'dropped', false,
      'reason', 'ALREADY_ROLLED',
      'dungeonTier', p_dungeon_tier,
      'dropRate', 0.001
    );
  END IF;

  -- 4. Authoritative Server Roll: exact 0.1% (0.001) probability
  v_roll := random();
  v_hit := (v_roll < 0.001);

  IF v_hit THEN
    SELECT COALESCE(
      NULLIF(btrim(gs.data->'P'->>'name'), ''),
      NULLIF(btrim(p.display_name), ''),
      'Tu Sĩ'
    )
    INTO v_char_name
    FROM public.profiles p
    LEFT JOIN public.game_saves gs ON gs.user_id = p.id::text
    WHERE p.id::text = v_uid
    LIMIT 1;

    v_char_name := COALESCE(v_char_name, 'Tu Sĩ');

    INSERT INTO public.rare_skill_drops (
      user_id, character_name, skill_id, dungeon_tier, dungeon_id
    ) VALUES (
      v_uid, v_char_name, 'summon_skeleton', p_dungeon_tier, left(COALESCE(p_dungeon_id, ''), 120)
    )
    RETURNING id INTO v_drop_id;

    UPDATE app_private.rare_skill_roll_log
       SET dropped = true
     WHERE user_id = v_uid
       AND dungeon_key = v_dkey;

    RETURN jsonb_build_object(
      'ok', true,
      'dropped', true,
      'dropId', v_drop_id,
      'itemId', 'skill_book_summon_skeleton',
      'skillId', 'summon_skeleton',
      'rarity', 'mythic',
      'dungeonTier', p_dungeon_tier,
      'dropRate', 0.001,
      'characterName', v_char_name
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'dropped', false,
    'reason', 'NO_DROP',
    'dungeonTier', p_dungeon_tier,
    'dropRate', 0.001
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_roll_dungeon_rare_skill(integer, text, text) TO anon, authenticated;

COMMIT;
