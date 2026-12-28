-- ============================================================================
-- Migration 033: Trade Hub 5-Tab Server-Authoritative Hardening
-- STRICT ZERO DESTRUCTIVE DDL (0 DROP / 0 DELETE / 0 TRUNCATE)
--   - Rejects bound / locked items inside `rpc_market_create_listing`
--   - Uses 100% full Vietnamese currency wording in RPC errors
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_market_create_listing(
  p_token text,
  p_id text,
  p_seller_name text,
  p_item jsonb,
  p_price bigint,
  p_market_ref bigint
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'app_private', 'extensions'
AS $function$
DECLARE
  v_uid        TEXT := app_private.verify_token(p_token);
  v_save       public.game_saves%ROWTYPE;
  v_bag        JSONB;
  v_new_bag    JSONB := '[]'::jsonb;
  v_elem       JSONB;
  v_found_idx  INT := -1;
  v_idx        INT := 0;
  v_matched    JSONB;
  v_prof_name  TEXT;
  v_slot       TEXT;
  v_tier       INT;
  v_enh        INT;
  v_name       TEXT;
  v_iuid       TEXT;
  v_fid        TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vui lòng đăng nhập tài khoản trực tuyến để treo bán tại Sạp Hàng.');
  END IF;
  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'object' OR p_price IS NULL OR p_price < 1 OR p_price > 500000000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vật phẩm hoặc giá bán không hợp lệ (1–500.000.000 Linh Thạch Hạ Phẩm).');
  END IF;

  IF coalesce((p_item ->> 'bound')::BOOLEAN, false)
     OR coalesce((p_item ->> 'isBound')::BOOLEAN, false)
     OR coalesce((p_item ->> 'locked')::BOOLEAN, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vật phẩm đang khóa — không thể treo bán tại Sạp Hàng.');
  END IF;

  v_tier := coalesce((p_item ->> 't')::INT, 0);
  v_enh  := coalesce((p_item ->> 'enh')::INT, 0);
  IF v_tier < 0 OR v_tier > 6 OR v_enh < 0 OR v_enh > 15 THEN
    INSERT INTO public.anti_cheat_logs(user_id, violation_type, detail)
    VALUES (v_uid, 'invalid_market_item_stats', 'tier=' || v_tier || ' enh=' || v_enh);
    RETURN jsonb_build_object('ok', false, 'error', 'Chỉ số phẩm chất hoặc cường hóa vật phẩm không hợp lệ.');
  END IF;

  SELECT * INTO v_save FROM public.game_saves WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Chưa có dữ liệu nhân vật trên máy chủ.');
  END IF;

  v_bag := coalesce(v_save.save_payload -> 'P' -> 'bag', '[]'::jsonb);
  IF jsonb_typeof(v_bag) <> 'array' THEN
    v_bag := '[]'::jsonb;
  END IF;

  v_iuid := nullif(btrim(coalesce(p_item ->> 'uid', '')), '');
  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_bag) LOOP
    IF v_found_idx = -1 THEN
      IF (v_iuid IS NOT NULL AND (v_elem ->> 'uid') = v_iuid)
         OR (
           v_iuid IS NULL
           AND coalesce(v_elem ->> 'id', '') = coalesce(p_item ->> 'id', '')
           AND coalesce(v_elem ->> 'n', '') = coalesce(p_item ->> 'n', '')
           AND coalesce((v_elem ->> 't')::INT, 0) = v_tier
           AND coalesce((v_elem ->> 'enh')::INT, 0) = v_enh
         )
      THEN
        v_found_idx := v_idx;
        v_matched := v_elem;
        v_idx := v_idx + 1;
        CONTINUE;
      END IF;
    END IF;
    v_new_bag := v_new_bag || jsonb_build_array(v_elem);
    v_idx := v_idx + 1;
  END LOOP;

  IF v_found_idx = -1 THEN
    INSERT INTO public.anti_cheat_logs(user_id, violation_type, detail)
    VALUES (v_uid, 'fake_market_item', coalesce(p_item ->> 'n', 'unknown'));
    RETURN jsonb_build_object('ok', false, 'error', 'Vật phẩm không tồn tại trong Bối Bao đã lưu trên máy chủ.');
  END IF;

  IF coalesce((v_matched ->> 'bound')::BOOLEAN, false)
     OR coalesce((v_matched ->> 'isBound')::BOOLEAN, false)
     OR coalesce((v_matched ->> 'locked')::BOOLEAN, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vật phẩm đã khóa nhân vật trên máy chủ — không thể treo bán.');
  END IF;

  v_fid := CASE WHEN (v_matched ->> 'kind') = 'furnace' AND coalesce((v_matched ->> 'isDivineUnique')::BOOLEAN, false)
                THEN v_matched ->> 'furnaceId' ELSE NULL END;

  IF (v_iuid IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.market_listings WHERE status = 'active' AND (item_json ->> 'uid') = v_iuid
      ))
     OR (v_fid IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.market_listings WHERE status = 'active' AND (item_json ->> 'furnaceId') = v_fid
      ))
  THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vật phẩm hoặc Đan Lô này đang được treo bán trên sàn, không thể đăng trùng.');
  END IF;

  UPDATE public.game_saves
  SET save_payload = jsonb_set(save_payload, '{P,bag}', v_new_bag),
      updated_at = now()
  WHERE user_id = v_uid;

  SELECT display_name INTO v_prof_name FROM public.player_profiles WHERE id = v_uid;

  v_slot := coalesce(v_matched ->> 's', 'all');
  v_tier := coalesce((v_matched ->> 't')::INT, 0);
  v_name := left(coalesce(v_matched ->> 'n', 'Vật phẩm'), 120);

  INSERT INTO public.market_listings(
    id, seller_user_id, seller_name, item_slot, item_tier, item_name,
    item_json, price_gold, market_ref_gold, status, is_ai
  ) VALUES (
    p_id, v_uid, left(coalesce(v_prof_name, p_seller_name, 'Tu Sĩ'), 40), v_slot, v_tier, v_name,
    v_matched, p_price, greatest(1, coalesce(p_market_ref, p_price)), 'active', false
  );

  RETURN jsonb_build_object('ok', true);
END;
$function$;
