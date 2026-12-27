-- ============================================================================
-- MIGRATION 028: SERVER-AUTHORITATIVE INNATE PHYSIQUE (90% / 10%) & SPIRIT ROOT
--
-- Strictly additive & idempotent (0 destructive SQL statements anywhere).
--   1. Table `public.character_innate_talents` keyed by UNIQUE (user_id, character_uid)
--      with `user_id text NOT NULL` matching `app_private.resolve_actor_user_id(p_token)`.
--   2. Strict RLS: direct client writes revoked; SELECT own rows only; mutations
--      ONLY via atomic SECURITY DEFINER RPC `public.rpc_roll_or_get_innate_talent`.
--   3. Single-draw cumulative random roll (exact 90.00% Common / 10.00% Rare table)
--      & immutable per-character lock (ZERO re-rolling allowed!).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.character_innate_talents (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             text        NOT NULL,
  character_uid       text        NOT NULL,
  physique_id         text        NOT NULL,
  physique_tier       text        NOT NULL,
  spirit_root_element text        NOT NULL,
  spirit_root_grade   text        NOT NULL,
  rolled_at           timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_character_innate_talents_user_char
  ON public.character_innate_talents (user_id, character_uid);

CREATE INDEX IF NOT EXISTS idx_character_innate_talents_user
  ON public.character_innate_talents (user_id);

ALTER TABLE public.character_innate_talents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.character_innate_talents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.character_innate_talents TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename  = 'character_innate_talents'
       AND policyname = 'character_innate_talents_select_own'
  ) THEN
    CREATE POLICY character_innate_talents_select_own
      ON public.character_innate_talents
      FOR SELECT
      TO authenticated
      USING (auth.uid()::text = user_id);
  END IF;
END $$;

-- ============================================================================
-- ATOMIC SERVER-AUTHORITATIVE RPC: `public.rpc_roll_or_get_innate_talent`
--   - Returns existing immutable record if (v_uid, p_character_uid) already exists!
--   - Rolls ONCE via single `v_phys_roll := random()` with exact cumulative IF/ELSIF
--     thresholds summing to 100.00% (90.00% Common / 10.00% Rare).
--   - Rolls Spirit Root Grade & Element with single random draws each.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_roll_or_get_innate_talent(
  p_character_uid text,
  p_token         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app_private
AS $$
DECLARE
  v_uid         text;
  v_cuid        text := btrim(COALESCE(p_character_uid, ''));
  v_row         public.character_innate_talents%ROWTYPE;
  v_phys_roll   double precision;
  v_grade_roll  double precision;
  v_elem_roll   double precision;
  v_phys_id     text;
  v_phys_tier   text;
  v_sr_grade    text;
  v_sr_elem     text;
BEGIN
  v_uid := btrim(COALESCE(app_private.resolve_actor_user_id(p_token), ''));
  IF v_uid = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Phiên đăng nhập không hợp lệ.');
  END IF;

  IF v_cuid = '' OR length(v_cuid) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_CHARACTER_UID', 'error', 'Mã định danh nhân vật không hợp lệ.');
  END IF;

  -- Serialize concurrent creation requests for the exact same (user, character) pair
  PERFORM pg_advisory_xact_lock(hashtext('innate_talent_' || v_uid || '_' || v_cuid));

  SELECT * INTO v_row
    FROM public.character_innate_talents
   WHERE user_id       = v_uid
     AND character_uid = v_cuid;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'created', false,
      'talent', jsonb_build_object(
        'characterUid',      v_row.character_uid,
        'physiqueId',        v_row.physique_id,
        'physiqueTier',      v_row.physique_tier,
        'spiritRootElement', v_row.spirit_root_element,
        'spiritRootGrade',   v_row.spirit_root_grade,
        'rolledAt',          v_row.rolled_at,
        'source',            'server'
      )
    );
  END IF;

  -- STRICT SINGLE-DRAW CUMULATIVE ROLL FOR 17 PHYSIQUES (90.00% Common / 10.00% Rare)
  v_phys_roll := random();
  IF v_phys_roll < 0.6000 THEN
    v_phys_id := 'pham_the';              v_phys_tier := 'common';
  ELSIF v_phys_roll < 0.9000 THEN
    v_phys_id := 'hau_thien_the';         v_phys_tier := 'common';
  ELSIF v_phys_roll < 0.9300 THEN
    v_phys_id := 'linh_the';              v_phys_tier := 'spirit';
  ELSIF v_phys_roll < 0.9500 THEN
    v_phys_id := 'dia_linh_the';          v_phys_tier := 'spirit';
  ELSIF v_phys_roll < 0.9650 THEN
    v_phys_id := 'tien_thien_the';        v_phys_tier := 'innate';
  ELSIF v_phys_roll < 0.9750 THEN
    v_phys_id := 'hoang_the';             v_phys_tier := 'innate';
  ELSIF v_phys_roll < 0.9770 THEN
    v_phys_id := 'thuan_duong_the';       v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9790 THEN
    v_phys_id := 'bang_phach_the';        v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9810 THEN
    v_phys_id := 'loi_trach_the';         v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9855 THEN
    v_phys_id := 'than_hon_hu_khong_the'; v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9900 THEN
    v_phys_id := 'de_ba_chien_the';       v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9930 THEN
    v_phys_id := 'bat_tu_sinh_co_the';    v_phys_tier := 'special';
  ELSIF v_phys_roll < 0.9960 THEN
    v_phys_id := 'hoang_co_thanh_the';    v_phys_tier := 'saint';
  ELSIF v_phys_roll < 0.9980 THEN
    v_phys_id := 'tien_thien_dao_the';    v_phys_tier := 'saint';
  ELSIF v_phys_roll < 0.9990 THEN
    v_phys_id := 'am_duong_dung_hop_the'; v_phys_tier := 'supreme';
  ELSIF v_phys_roll < 0.9995 THEN
    v_phys_id := 'hon_don_the';           v_phys_tier := 'supreme';
  ELSE
    v_phys_id := 'hong_mong_tien_the';    v_phys_tier := 'supreme';
  END IF;

  -- STRICT SINGLE-DRAW ROLL FOR SPIRIT ROOT GRADE (45 / 28 / 16 / 8 / 3)
  v_grade_roll := random();
  IF v_grade_roll < 0.45 THEN
    v_sr_grade := 'ngu_hanh_tap';
  ELSIF v_grade_roll < 0.73 THEN
    v_sr_grade := 'tu_linh';
  ELSIF v_grade_roll < 0.89 THEN
    v_sr_grade := 'tam_linh';
  ELSIF v_grade_roll < 0.97 THEN
    v_sr_grade := 'song_linh';
  ELSE
    v_sr_grade := 'thien_linh_can';
  END IF;

  -- STRICT SINGLE-DRAW ROLL FOR SPIRIT ROOT ELEMENT (5 Basic 76% + 3 Mutant 24%)
  v_elem_roll := random();
  IF v_elem_roll < 0.152 THEN
    v_sr_elem := 'kim';
  ELSIF v_elem_roll < 0.304 THEN
    v_sr_elem := 'moc';
  ELSIF v_elem_roll < 0.456 THEN
    v_sr_elem := 'thuy';
  ELSIF v_elem_roll < 0.608 THEN
    v_sr_elem := 'hoa';
  ELSIF v_elem_roll < 0.760 THEN
    v_sr_elem := 'tho';
  ELSIF v_elem_roll < 0.840 THEN
    v_sr_elem := 'loi';
  ELSIF v_elem_roll < 0.920 THEN
    v_sr_elem := 'bang';
  ELSE
    v_sr_elem := 'phong';
  END IF;

  INSERT INTO public.character_innate_talents (
    user_id, character_uid, physique_id, physique_tier,
    spirit_root_element, spirit_root_grade, rolled_at
  )
  VALUES (
    v_uid, v_cuid, v_phys_id, v_phys_tier,
    v_sr_elem, v_sr_grade, now()
  )
  ON CONFLICT (user_id, character_uid) DO NOTHING;

  SELECT * INTO v_row
    FROM public.character_innate_talents
   WHERE user_id       = v_uid
     AND character_uid = v_cuid;

  RETURN jsonb_build_object(
    'ok', true,
    'created', true,
    'talent', jsonb_build_object(
      'characterUid',      v_row.character_uid,
      'physiqueId',        v_row.physique_id,
      'physiqueTier',      v_row.physique_tier,
      'spiritRootElement', v_row.spirit_root_element,
      'spiritRootGrade',   v_row.spirit_root_grade,
      'rolledAt',          v_row.rolled_at,
      'source',            'server'
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_roll_or_get_innate_talent(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_roll_or_get_innate_talent(text, text) TO anon, authenticated;
