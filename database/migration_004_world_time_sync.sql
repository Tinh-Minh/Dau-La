-- ============================================================================
-- Migration 004: Global World Clock & Unified World State Sync (Idempotent)
-- Project: Đấu Tu Đại Lục (iogyrqqdibtstzsltgny)
-- Purpose: Provide a lightweight read-only server time & world_seed RPC so
--          ALL players across all devices/tabs share 100% identical Day/Night,
--          Weather, Ocean Tide/Waves, World Events, Resource & Patrol Cycles.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_world_clock()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'ok', true,
    'server_epoch_ms', (floor(extract(epoch from clock_timestamp()) * 1000))::bigint,
    'world_seed', 20260418,
    'world_epoch_ms', 1735689600000::bigint,
    'game_minutes_per_real_sec', 1.0
  );
$$;

REVOKE ALL ON FUNCTION public.get_world_clock() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_world_clock() TO anon, authenticated;

COMMENT ON FUNCTION public.get_world_clock() IS
  'Read-only server epoch timestamp (ms) and deterministic world_seed for 100% unified world time/weather/events across all players.';

-- Register zero-404 auto-discovery marker in world_global_registry
DO $$
BEGIN
  IF to_regclass('public.world_global_registry') IS NOT NULL THEN
    INSERT INTO public.world_global_registry (
      registry_key, category, item_id, owner_account_id, owner_name, permanently_locked, metadata
    ) VALUES (
      'system_schema:world_clock', 'system_schema', 'world_clock', 'system', 'Migration 004 (World Clock)', false,
      jsonb_build_object('migration', '004', 'ready', true)
    )
    ON CONFLICT (registry_key) DO UPDATE
      SET owner_name = EXCLUDED.owner_name,
          metadata   = EXCLUDED.metadata;
  END IF;
END $$;

