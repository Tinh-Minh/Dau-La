-- ============================================================================
-- Migration 015: Real Authoritative Change Password RPC (v2.9.5)
-- Strictly additive & idempotent (non-destructive DDL + RPC only)
-- Verifies active session token + current bcrypt password before updating hash.
-- ============================================================================

ALTER TABLE app_private.account_credentials
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.rpc_change_password(
  p_current_password text,
  p_new_password text,
  p_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, extensions
AS $function$
DECLARE
  v_thash    text;
  v_uid      text;
  v_cred     record;
  v_new_hash text;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'AUTH_REQUIRED',
      'message', 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.'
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
      'error', 'AUTH_EXPIRED',
      'message', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    );
  END IF;

  IF p_current_password IS NULL OR p_current_password = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'MISSING_CURRENT_PASSWORD',
      'field', 'currentPassword',
      'message', 'Vui lòng nhập mật khẩu hiện tại.'
    );
  END IF;

  IF p_new_password IS NULL OR length(p_new_password) < 6 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'WEAK_NEW_PASSWORD',
      'field', 'newPassword',
      'message', 'Mật khẩu mới cần tối thiểu 6 ký tự.'
    );
  END IF;

  IF length(p_new_password) > 128 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'PASSWORD_TOO_LONG',
      'field', 'newPassword',
      'message', 'Mật khẩu mới tối đa 128 ký tự.'
    );
  END IF;

  IF p_new_password = p_current_password THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'SAME_PASSWORD',
      'field', 'newPassword',
      'message', 'Mật khẩu mới không được trùng mật khẩu hiện tại.'
    );
  END IF;

  SELECT user_id, password_hash INTO v_cred
  FROM app_private.account_credentials
  WHERE user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'ACCOUNT_NOT_FOUND',
      'message', 'Không tìm thấy thông tin tài khoản.'
    );
  END IF;

  IF extensions.crypt(p_current_password, v_cred.password_hash) <> v_cred.password_hash THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'WRONG_CURRENT_PASSWORD',
      'field', 'currentPassword',
      'message', 'Mật khẩu hiện tại không đúng.'
    );
  END IF;

  v_new_hash := extensions.crypt(p_new_password, extensions.gen_salt('bf', 10));

  UPDATE app_private.account_credentials
  SET password_hash = v_new_hash,
      updated_at = now()
  WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'message', 'Đổi mật khẩu thành công.'
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_change_password(text, text, text) TO anon, authenticated;
