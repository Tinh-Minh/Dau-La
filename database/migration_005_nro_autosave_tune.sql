-- ============================================================================
-- Migration 005: NRO 100% Online Autosave & Lightweight Session Check RPC
-- Project: Đấu Tu Đại Lục (iogyrqqdibtstzsltgny)
-- Purpose:
--   1. Add read-only public.check_game_session() so client can verify
--      single-device session_token & fetch latest save_revision on tab return
--      or reconnect without creating a new session or triggering REVISION_CONFLICT.
--   2. Keep 100% of Migration 002/003 security guarantees intact:
--      - RLS enabled on 100% public tables
--      - Legacy rpc_save_game & rpc_market_buy_listing remain REVOKED
--      - player_save_backups (3 rotating slots) preserved server-side for admin recovery
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_game_session(
  p_session_token uuid,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid text;
  v_row public.game_saves%ROWTYPE;
BEGIN
  v_uid := app_private.resolve_actor_user_id(p_token);
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'UNAUTHORIZED',
      'error', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
    );
  END IF;

  SELECT *
    INTO v_row
    FROM public.game_saves
   WHERE user_id = v_uid
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'SESSION_MISSING',
      'error', 'Chưa khởi tạo phiên lưu trên máy chủ.'
    );
  END IF;

  IF p_session_token IS NULL OR v_row.session_token IS DISTINCT FROM p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'valid', false,
      'code', 'SESSION_REPLACED',
      'error', 'Tài khoản đã được đăng nhập ở nơi khác. Phiên hiện tại đã bị ngắt kết nối.'
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'valid', true,
    'save_revision', COALESCE(v_row.save_revision, 1),
    'last_cloud_save_at', v_row.last_cloud_save_at,
    'payload', CASE WHEN v_row.save_payload = '{}'::jsonb THEN NULL ELSE v_row.save_payload END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_game_session(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_game_session(uuid, text) TO anon, authenticated;

-- Re-confirm legacy backdoor RPCs stay revoked (idempotent safety check)
DO $$
BEGIN
  IF to_regprocedure('public.rpc_save_game(text,jsonb)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rpc_save_game(text,jsonb) FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.rpc_market_buy_listing(text,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rpc_market_buy_listing(text,text) FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

COMMENT ON FUNCTION public.check_game_session(uuid, text) IS
  'Verifies active single-device session_token and returns canonical save_revision for NRO-style online autosave & reconnect resync.';

-- Register zero-404 auto-discovery marker in world_global_registry
DO $$
BEGIN
  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES (
      'system_schema:nro_session_check', 'system_schema', 'nro_session_check', 'system', 'Migration 005 (Session Check)', false,
      jsonb_build_object('migration', '005', 'ready', true)
    )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;
