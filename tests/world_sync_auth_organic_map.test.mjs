// Automated Test Suite (New 100%): Pha 1 Global World Clock Sync, Pha 2 RAM-Only Auth, Pha 3 Organic Continents & Vast Ocean
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Provide clean mock Web Storage for Node environment before importing auth/save modules
function makeMemStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    _keys: () => [...m.keys()],
  };
}
globalThis.localStorage = makeMemStorage();
globalThis.sessionStorage = makeMemStorage();

import {
  WORLD_SEED,
  calibrateWorldClockOnce,
  getSyncedWorldNowMs,
  getWorldClockSyncStatus,
  createWorldClockState,
  updateWorldClock,
  getWorldClockInfo,
  getSyncedWeatherAt,
  getSyncedOceanCycle,
  getSyncedWorldEvents,
  getSyncedPatrolSlot,
  _setWorldClockOffsetForTest,
} from '../js/core/worldClock.js';
import { getActiveMarketEvent } from '../js/systems/economyEngine.js';
import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';
import { LocalStorageAuthAdapter, purgeLegacyAuthStorage } from '../js/services/authService.js';
import { WORLD_W, WORLD_H, ZONE_W, ZONE_H, MIN_CONTINENT_LAND_AREA } from '../js/config/constants.js';
import {
  REGIONS,
  SEA_ISLETS,
  SEA_LANE_PATHS,
  NPCS,
  PORTALS,
  THUNDER_PILLARS,
  ASCENSION_ALTAR,
  WATERS,
  getLandSignedMargin,
  isPointInDeepSea,
  isSafeInteriorLand,
  findNearestSafeShore,
  pointInPolygon,
  generateOverworldProps,
} from '../js/config/worldData.js';
import { getAllMonsterCamps } from '../js/systems/monsterCamps.js';
import { initWildVeins } from '../js/systems/spiritVein.js';
import { GATHER_NODES } from '../js/systems/lifeSkills.js';

async function run() {
  // =========================================================================
  // 1. PHA 1 — GLOBAL SYNCED WORLD CLOCK & UNIFIED WORLD STATE
  // =========================================================================
  {
    const sql4 = fs.readFileSync(path.join(ROOT, 'database/migration_004_world_time_sync.sql'), 'utf8');
    assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.get_world_clock()'), 'Migration 004 must define get_world_clock()');
    assert.ok(sql4.includes('SECURITY DEFINER') && sql4.includes('SET search_path = public'), 'Migration 004 must lock search_path');
    assert.ok(sql4.includes('GRANT EXECUTE ON FUNCTION public.get_world_clock() TO anon, authenticated'), 'Migration 004 must allow anon & authenticated read-only access');

    // RTT/2 offset calibration test
    const fakeServerAheadMs = 45_000;
    const cal = await calibrateWorldClockOnce(async () => ({
      ok: true,
      server_epoch_ms: Date.now() + fakeServerAheadMs,
      world_seed: WORLD_SEED,
    }));
    assert.equal(cal.ok, true, 'Clock calibration must succeed');
    assert.ok(Math.abs(cal.offsetMs - fakeServerAheadMs) < 500, `Offset should match +45s server delta, got ${cal.offsetMs}`);
    assert.equal(getWorldClockSyncStatus().syncedFromServer, true);

    // Nick A & Nick B synced clock must agree within < 1 second
    const clkA = createWorldClockState({ totalMinutes: 120 }); // Attempt to inject 02:00 AM from old personal save
    const clkB = createWorldClockState({ totalMinutes: 900 }); // Attempt to inject 15:00 PM from another save
    updateWorldClock(clkA, 12);
    updateWorldClock(clkB, 0);
    const infoA = getWorldClockInfo(clkA);
    const infoB = getWorldClockInfo(clkB);
    assert.equal(infoA.day, infoB.day, 'Nick A and Nick B must share identical World Day');
    assert.equal(infoA.hour, infoB.hour, 'Nick A and Nick B must share identical World Hour');
    assert.ok(Math.abs(infoA.totalMinutes - infoB.totalMinutes) < 1, 'Drift between Nick A and Nick B must be < 1s');

    // Personal save must NEVER serialize or restore personal worldClock
    const dummyG = {
      user: { id: 'usr_clk_test' },
      activeSlot: 0,
      accountSlots: [null, null, null],
      soulIdx: 0,
      gender: 'male',
      appearanceIdx: -1,
      P: { name: 'Tester', lv: 5, x: 460, y: 460, hp: 100, mhp: 100, mp: 50, mmp: 50, gold: 100, bag: [], eq: {} },
      worldClock: clkA,
      unlockedCities: [0],
    };
    const payload = buildSavePayload(dummyG);
    assert.equal(payload.worldClock, null, 'buildSavePayload must NOT save personal worldClock');
    const mig = migrateLoadedData({ v: 19, P: { x: 460, y: 460, lv: 5, bag: [] }, worldClock: { totalMinutes: 42 } });
    assert.equal(mig.worldClock, undefined, 'migrateLoadedData must strip legacy personal worldClock');

    // Deterministic Weather, Ocean Cycle, World Events, Market Event & Patrols
    const fixedNow = 1767225600000;
    for (let rid = 0; rid < 10; rid++) {
      const wA = getSyncedWeatherAt(rid, fixedNow);
      const wB = getSyncedWeatherAt(rid, fixedNow);
      assert.deepEqual(wA, wB, `Region ${rid} weather must be 100% deterministic`);
    }
    assert.deepEqual(getSyncedOceanCycle(fixedNow), getSyncedOceanCycle(fixedNow));
    assert.deepEqual(getSyncedWorldEvents(fixedNow), getSyncedWorldEvents(fixedNow));
    assert.deepEqual(getSyncedPatrolSlot(5, 45, 2, fixedNow), getSyncedPatrolSlot(5, 45, 2, fixedNow));

    // Global market event must be identical for lv 1 player and lv 75 player on the same synced day!
    const pLow = { lv: 1 };
    const pHigh = { lv: 75 };
    const evLow = getActiveMarketEvent(pLow, clkA);
    const evHigh = getActiveMarketEvent(pHigh, clkB);
    assert.equal(evLow.id, evHigh.id, 'Global daily market event must be identical for all players regardless of level');

    // Reset offset back to 0 cleanly
    _setWorldClockOffsetForTest(0, false);
  }

  // =========================================================================
  // 2. PHA 2 — STRICT RAM-ONLY AUTH SESSION (ZERO AUTO-LOGIN ON NEW TAB)
  // =========================================================================
  {
    // Pre-seed legacy persisted auth tokens and verify purgeLegacyAuthStorage wipes all of them
    localStorage.setItem('dtdl_session_v1', '{"id":"old"}');
    localStorage.setItem('dtdl_cloud_token_v1', 'stale_tok');
    localStorage.setItem('dtdl_cloud_token_owner_v1', 'old');
    sessionStorage.setItem('dtdl_session_v1', '{"id":"old"}');
    sessionStorage.setItem('dtdl_cloud_token_v1', 'stale_tok');
    purgeLegacyAuthStorage();
    assert.equal(localStorage.getItem('dtdl_session_v1'), null);
    assert.equal(localStorage.getItem('dtdl_cloud_token_v1'), null);
    assert.equal(sessionStorage.getItem('dtdl_session_v1'), null);
    assert.equal(sessionStorage.getItem('dtdl_cloud_token_v1'), null);

    // Register & login -> session exists ONLY in RAM, NEVER written to localStorage or sessionStorage!
    const reg = await LocalStorageAuthAdapter.register({
      username: 'ramonly01',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      displayName: 'RAM Test',
    });
    assert.equal(reg.ok, true);
    const cur = await LocalStorageAuthAdapter.getCurrentUser();
    assert.equal(cur.username, 'ramonly01');
    assert.equal(localStorage.getItem('dtdl_session_v1'), null, 'Login MUST NOT write session to localStorage');
    assert.equal(sessionStorage.getItem('dtdl_session_v1'), null, 'Login MUST NOT write session to sessionStorage');
    assert.equal(localStorage.getItem('dtdl_cloud_token_v1'), null, 'Login MUST NOT write token to localStorage');
    assert.equal(sessionStorage.getItem('dtdl_cloud_token_v1'), null, 'Login MUST NOT write token to sessionStorage');

    await LocalStorageAuthAdapter.logout();
    assert.equal(await LocalStorageAuthAdapter.getCurrentUser(), null);

    // Static check on game.js login form
    const gameSrc = fs.readFileSync(path.join(ROOT, 'js/core/game.js'), 'utf8');
    assert.equal(gameSrc.includes('id="authRem"'), false, 'Remember-login checkbox MUST be removed');
    assert.ok(gameSrc.includes('id="authUser" type="text" autocomplete="off"'), 'authUser must disable autofill');
    assert.ok(gameSrc.includes('id="authPass" type="password" autocomplete="new-password"'), 'authPass must disable autofill');
    assert.ok(gameSrc.includes('purgeLegacyAuthStorage();') && gameSrc.includes("showAuthScreen('login');"), 'Boot sequence must purge legacy auth storage and always show login screen');
  }

  // =========================================================================
  // 3. PHA 3 — 10 ORGANIC CONTINENTS, RANDOM ASPECT RATIOS & VAST GREAT OCEAN
  // =========================================================================
  {
    assert.ok(WORLD_W >= 200000 && WORLD_H >= 100000, `World ocean must be expanded, got ${WORLD_W}x${WORLD_H}`);
    assert.equal(REGIONS.length, 10);

    const archetypes = new Set();
    const aspects = [];
    for (const r of REGIONS) {
      archetypes.add(r.archetype);
      aspects.push(r.aspectRatio);
      assert.ok(r.landArea >= MIN_CONTINENT_LAND_AREA, `Continent ${r.name} shrunk below ZONE_W*ZONE_H (${r.landArea} < ${MIN_CONTINENT_LAND_AREA})`);
      assert.ok(Array.isArray(r.landPoly) && r.landPoly.length >= 100, `Continent ${r.name} must have detailed organic polygon`);

      // Verify all 4 corners of cityRect are safely inside dry land
      const c = r.cityRect;
      for (const [cx, cy] of [[c.x + 20, c.y + 20], [c.x + c.w - 20, c.y + 20], [c.x + 20, c.y + c.h - 20], [c.x + c.w - 20, c.y + c.h - 20]]) {
        assert.ok(!isPointInDeepSea(cx, cy, 0), `City ${r.city} corner (${cx},${cy}) fell into sea!`);
      }
    }
    assert.equal(archetypes.size, 10, 'All 10 continents must have 10 unique organic archetypes');
    const minAsp = Math.min(...aspects);
    const maxAsp = Math.max(...aspects);
    assert.ok(minAsp < 0.80 && maxAsp > 1.80, `Continents must have genuinely varied tall & wide proportions, got ${minAsp}..${maxAsp}`);

    // Zero overlap across all 45 pairs & wide ocean separation (>= 5,000 px)
    let minGap = Infinity;
    for (let i = 0; i < REGIONS.length; i++) {
      for (let j = i + 1; j < REGIONS.length; j++) {
        for (const pt of REGIONS[i].landPoly) {
          assert.equal(pointInPolygon(pt[0], pt[1], REGIONS[j].landPoly), false, `Continents ${i} and ${j} overlap!`);
        }
        for (let a = 0; a < REGIONS[i].landPoly.length; a += 3) {
          const pa = REGIONS[i].landPoly[a];
          for (let b = 0; b < REGIONS[j].landPoly.length; b += 3) {
            const pb = REGIONS[j].landPoly[b];
            const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
            if (d < minGap) minGap = d;
          }
        }
      }
    }
    assert.ok(minGap >= 5000, `Great Ocean gap between continents must be >= 5000px, got ${Math.round(minGap)}px`);

    // Stepping-stone islets along all 13 routes reachable by Khinh Công (< 2400 px per hop)
    assert.equal(SEA_LANE_PATHS.length, 13);
    const steppingStones = SEA_ISLETS.filter((i) => i.isSteppingStone);
    assert.ok(steppingStones.length >= 100, `Expected >= 100 stepping-stone islets, got ${steppingStones.length}`);
    for (const lane of SEA_LANE_PATHS) {
      for (let i = 1; i < lane.points.length; i++) {
        const hop = Math.hypot(lane.points[i][0] - lane.points[i - 1][0], lane.points[i][1] - lane.points[i - 1][1]);
        assert.ok(hop < 2400, `Khinh Công hop too wide (${Math.round(hop)}px) on route ${lane.from}<->${lane.to}`);
      }
    }

    // 100% Dry Interior Land Safety for ALL gameplay entities
    assert.ok(isSafeInteriorLand(460, 460, 200), 'Starter spawn (460, 460) must be safe dry land');
    assert.ok(isSafeInteriorLand(1620, 820, 200), 'Homestead gate must be safe dry land');
    assert.ok(isSafeInteriorLand(1740, 520, 200), 'Sect gate must be safe dry land');
    for (const n of NPCS) assert.ok(!isPointInDeepSea(n.x, n.y, 10), `NPC ${n.nm} in sea!`);
    for (const p of PORTALS) assert.ok(isSafeInteriorLand(p.x, p.y, 200), `Portal ${p.id} not on dry interior land!`);
    for (const tp of THUNDER_PILLARS) assert.ok(isSafeInteriorLand(tp.x, tp.y, 200), `Thunder pillar ${tp.id} not on dry land!`);
    assert.ok(isSafeInteriorLand(ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, 200), 'Ascension altar must be on dry land');
    for (const gn of GATHER_NODES) assert.ok(isSafeInteriorLand(gn.x, gn.y, 160), `Gather node ${gn.id} not on dry land!`);

    const camps = getAllMonsterCamps();
    assert.equal(camps.length, 480);
    for (const c of camps) assert.ok(isSafeInteriorLand(c.x, c.y, 200), `Monster camp ${c.id} in sea/coast!`);

    const veins = initWildVeins();
    assert.equal(veins.length, 4);
    for (const v of veins) assert.ok(isSafeInteriorLand(v.x, v.y, 200), `Wild vein ${v.id} not on dry land!`);

    const { solidProps } = generateOverworldProps();
    for (const sp of solidProps) assert.ok(!isPointInDeepSea(sp.x, sp.y, 0), `Solid prop in deep sea!`);

    // Old save coordinate inside vast ocean auto-rescued cleanly
    const deepX = 48000, deepY = 50000;
    assert.ok(isPointInDeepSea(deepX, deepY, 0));
    const safePt = findNearestSafeShore(deepX, deepY);
    assert.ok(!isPointInDeepSea(safePt.x, safePt.y, 0), 'findNearestSafeShore must return dry beach/islet');

    // Performance check: 10,000 getLandSignedMargin queries < 150ms
    const t0 = performance.now();
    for (let i = 0; i < 10000; i++) getLandSignedMargin((i * 9773) % WORLD_W, (i * 4919) % WORLD_H);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 150, `getLandSignedMargin too slow: ${elapsed.toFixed(2)}ms for 10k queries`);
  }

  console.log('WORLD_SYNC_AUTH_ORGANIC_MAP_TEST_OK');
}

run().catch((err) => {
  console.error('WORLD_SYNC_AUTH_ORGANIC_MAP_TEST_FAILED:', err);
  process.exit(1);
});

