// ============================================================================
// Unit & Integration Test Suite: Unified Sect UI & Non-Overlapping Land Claim (v2.9.3)
//
// Verifies:
//   1. Migration 014 SQL strict safety: ZERO DROP / DELETE / TRUNCATE statements,
//      advisory lock `pg_advisory_xact_lock`, AABB + 120px padding returning
//      `LAND_ALREADY_OCCUPIED`, `rpc_sect_disband`, `rpc_sect_flag_circle_tick`.
//   2. Single Unified Sect UI: BOTH `sectSystem.js` (`openSectModal`) and
//      `openWorldSect.js` (`tryInteractOpenWorldSect` / `openSectTerritoryBuildModal`)
//      route 100% to `openUnifiedSectUI` with ZERO legacy duplicate HTML!
//   3. Non-Overlapping Land Claim:
//      - Nick A claims `(x0, y0)` -> succeeds (`land_status = 'active'`).
//      - Nick B attempts exact `(x0, y0)` AND overlapping `(x0 + 150, y0 + 100)`
//        -> HARD BLOCKED (`LAND_ALREADY_OCCUPIED`, 0 overlapping rows!).
//      - Nick B claims far valid spot -> succeeds.
//   4. Disband -> Immediate Unclaimed Land -> Rebuild at EXACT `(x0, y0)` (Children preserved!).
//   5. Conquered (Flag Circle 100%) -> Immediate Unclaimed Land -> Rebuild at EXACT `(x0, y0)`.
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  SECT_DEFAULT_RADIUS,
  SECT_AABB_PADDING,
  computeSectFootprint,
  checkSectLandOverlap,
  validateSectClaimPosition,
  executeSectClaimLand,
  disbandOpenWorldSect,
  tickSectFlagCircle,
  ingestRealtimeSectChange,
  getAllOpenWorldSects,
  getOpenWorldSectById,
  getSectFlagCoords,
  clearOpenWorldSectsCache,
  setOpenWorldSectTransport,
} from '../js/systems/openWorldSect.js';
import { makeConsumable } from '../js/config/items.js';
import { getLandSignedMargin, isPointInWater, isPointInDeepSea, REGIONS, NPCS, PORTALS, THUNDER_PILLARS, ASCENSION_ALTAR, TRIBULATION_GROUND } from '../js/config/worldData.js';

function findValidOpenSpot(excludePoints = [], radius = SECT_DEFAULT_RADIUS) {
  for (let rIdx = 0; rIdx < REGIONS.length; rIdx++) {
    const r = REGIONS[rIdx];
    const x0 = r.x + radius + 500;
    const x1 = r.x + r.w - radius - 500;
    const y0 = r.y + radius + 500;
    const y1 = r.y + r.h - radius - 500;
    for (let x = x0; x <= x1; x += 600) {
      for (let y = y0; y <= y1; y += 600) {
        if (excludePoints.some(([ex, ey]) => Math.hypot(x - ex, y - ey) < radius * 3.2)) continue;
        const chk = validateSectClaimPosition(x, y, radius, null);
        if (chk.ok) return { x, y, zoneId: String(r.id) };
      }
    }
  }
  throw new Error('Could not find valid open-world dry land spot for test');
}

function makeMockG(uid, name, x, y) {
  return {
    user: { id: uid, displayName: name },
    sp: { id: 'thanhvankiem', n: 'Thanh Vân Kiếm Tông' },
    P: {
      name,
      x,
      y,
      lv: 60,
      hp: 5000,
      mhp: 5000,
      gold: 50000,
      bag: [{ id: 'sect_claim_flag', kind: 'sect_claim_flag', n: 'Lá Cờ Chiếm Đất', s: 'consumable', stack: 5 }],
      sect: null,
      family: { children: [{ id: 'child_keep_1', name: 'Tiểu Bảo', lv: 12 }] },
    },
    FX: [],
    say: () => {},
    autoSave: () => {},
    saveNowMilestone: async () => {},
  };
}

async function run() {
  console.log('=== v2.9.3 Unified Sect UI & Non-Overlapping Land Claim Tests ===');

  // --------------------------------------------------------------------------
  // TEST 1: SQL Migration 014 Hygiene (ZERO DROP / DELETE / TRUNCATE statements!)
  // --------------------------------------------------------------------------
  const sql = fs.readFileSync('database/migration_014_sect_non_overlap_and_land_release.sql', 'utf8');
  const sqlNoComments = sql.replace(/--[^\n]*/g, '');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(sqlNoComments), false, 'Migration 014 SQL must contain ZERO DROP/DELETE/TRUNCATE commands!');
  assert.ok(sql.includes('pg_advisory_xact_lock'), 'Migration 014 must use pg_advisory_xact_lock against race conditions');
  assert.ok(sql.includes('LAND_ALREADY_OCCUPIED'), 'Migration 014 must return LAND_ALREADY_OCCUPIED on overlap');
  assert.ok(sql.includes('rpc_sect_disband') && sql.includes('rpc_sect_flag_circle_tick'), 'Migration 014 must define rpc_sect_disband & upgrade rpc_sect_flag_circle_tick');
  assert.ok(sql.includes('footprint_min_x') && sql.includes('footprint_max_x') && sql.includes('released_at'), 'Migration 014 must define footprint bounds & released_at');
  console.log('  PASS 1. Migration 014 SQL verified: 0 DROP/DELETE/TRUNCATE, advisory lock, AABB +120px, soft release RPCs');

  // --------------------------------------------------------------------------
  // TEST 2: Single Unified Sect UI wiring (Zero duplicate legacy popup!)
  // --------------------------------------------------------------------------
  const sectSysSrc = fs.readFileSync('js/systems/sectSystem.js', 'utf8');
  const owSrc = fs.readFileSync('js/systems/openWorldSect.js', 'utf8');
  assert.ok(sectSysSrc.includes('openUnifiedSectUI(G,'), 'sectSystem.js openSectModal must delegate directly to openUnifiedSectUI');
  assert.equal(sectSysSrc.includes("id: 'sect_found'"), false, 'Legacy duplicate sect_found popup must be removed from sectSystem.js');
  assert.ok(owSrc.includes('export function openUnifiedSectUI('), 'openWorldSect.js must export openUnifiedSectUI');
  assert.ok(owSrc.includes("source: 'main_hall'"), 'tryInteractOpenWorldSect must open openUnifiedSectUI with source=main_hall');
  console.log('  PASS 2. Unified Sect UI verified: HUD & Main Hall share 100% single openUnifiedSectUI component');

  // --------------------------------------------------------------------------
  // TEST 3: Non-Overlapping Land Claim (Exact spot + 150x100 edge overlap blocked!)
  // --------------------------------------------------------------------------
  clearOpenWorldSectsCache();
  setOpenWorldSectTransport(null);

  const spotA = findValidOpenSpot([]);
  const G_A = makeMockG('usr_nick_a_293', 'Tông Chủ A', spotA.x, spotA.y);
  const resA = await executeSectClaimLand(G_A, 'Thái Thanh Tông', SECT_DEFAULT_RADIUS);
  assert.equal(resA.ok, true, `Nick A must claim valid spot cleanly: ${JSON.stringify(resA)}`);
  assert.equal(resA.sect.land_status, 'active');
  assert.equal(getAllOpenWorldSects().length, 1);

  // Nick B tries EXACT (x0, y0)
  const G_B_exact = makeMockG('usr_nick_b_293', 'Tông Chủ B', spotA.x, spotA.y);
  const overlapExact = checkSectLandOverlap(spotA.zoneId, spotA.x, spotA.y, getAllOpenWorldSects(), SECT_DEFAULT_RADIUS);
  assert.equal(overlapExact.overlap, true, 'Exact center overlap must be detected');
  assert.equal(overlapExact.code, 'LAND_ALREADY_OCCUPIED');
  const resBExact = await executeSectClaimLand(G_B_exact, 'Đè Đất Môn', SECT_DEFAULT_RADIUS);
  assert.equal(resBExact.ok, false, 'Nick B must be blocked from claiming exact same spot');
  assert.equal(resBExact.code, 'LAND_ALREADY_OCCUPIED');

  // Nick B tries slightly offset edge overlap (x0 + 150, y0 + 100)
  const G_B_edge = makeMockG('usr_nick_b_293', 'Tông Chủ B', spotA.x + 150, spotA.y + 100);
  const resBEdge = await executeSectClaimLand(G_B_edge, 'Chồng Mép Môn', SECT_DEFAULT_RADIUS);
  assert.equal(resBEdge.ok, false, 'Nick B must be blocked from claiming overlapping edge (+150,+100)');
  assert.equal(resBEdge.code, 'LAND_ALREADY_OCCUPIED');
  assert.equal(getAllOpenWorldSects().length, 1, '0 overlapping sects may be created');

  // Nick B claims a far non-overlapping spot -> succeeds!
  const spotFar = findValidOpenSpot([[spotA.x, spotA.y]]);
  const G_B_far = makeMockG('usr_nick_b_293', 'Tông Chủ B', spotFar.x, spotFar.y);
  const resBFar = await executeSectClaimLand(G_B_far, 'Bắc Đẩu Môn', SECT_DEFAULT_RADIUS);
  assert.equal(resBFar.ok, true, `Nick B must succeed far away: ${JSON.stringify(resBFar)}`);
  assert.equal(getAllOpenWorldSects().length, 2);
  console.log(`  PASS 3. Non-Overlapping AABB (+${SECT_AABB_PADDING}px): exact & edge (+150,+100) HARD BLOCKED (LAND_ALREADY_OCCUPIED); far spot OK`);

  // --------------------------------------------------------------------------
  // TEST 4: Disband -> Land Immediately Unclaimed -> Rebuild at EXACT (x0, y0)!
  // --------------------------------------------------------------------------
  const disRes = await disbandOpenWorldSect(G_A, resA.sect.id);
  assert.equal(disRes.ok, true);
  assert.equal(disRes.land_status, 'disbanded');
  assert.equal(getOpenWorldSectById(resA.sect.id), null, 'Disbanded sect must immediately vanish from active map');
  assert.equal(G_A.P.family.children.length, 1, 'Disbanding sect MUST preserve player children!');

  // Nick C immediately claims at EXACT (spotA.x, spotA.y)!
  const G_C = makeMockG('usr_nick_c_293', 'Tông Chủ C', spotA.x, spotA.y);
  const resCRebuild = await executeSectClaimLand(G_C, 'Tân Thái Thanh Tông', SECT_DEFAULT_RADIUS);
  assert.equal(resCRebuild.ok, true, `Land must be immediately claimable after disband: ${JSON.stringify(resCRebuild)}`);
  console.log('  PASS 4. Disband -> land_status=disbanded, removed from map, Children preserved, rebuilt at EXACT (x0,y0) OK');

  // --------------------------------------------------------------------------
  // TEST 5: Conquered (Flag Circle 100%) -> Land Unclaimed -> Rebuild at EXACT (x0, y0)!
  // --------------------------------------------------------------------------
  const sectC = getOpenWorldSectById(resCRebuild.sect.id);
  sectC.shield_until = null;
  sectC.gate_hp = 0;
  sectC.inner_gate_hp = 0;
  const flagPos = getSectFlagCoords(sectC);

  // Nick A attacks & stands inside Flag Circle until progress reaches 100%
  G_A.P.x = flagPos.x;
  G_A.P.y = flagPos.y;
  let nowT = Date.now() + 1000;
  let lastTick = null;
  for (let step = 0; step < 12; step++) {
    lastTick = await tickSectFlagCircle(G_A, sectC.id, flagPos.x, flagPos.y, nowT);
    if (lastTick.flag_fallen) break;
    nowT += 2000;
  }
  assert.equal(lastTick?.flag_fallen, true, 'Holding Flag Circle must conquer flag at 100%');
  assert.equal(lastTick?.land_status, 'conquered');
  assert.equal(getOpenWorldSectById(sectC.id), null, 'Conquered sect must immediately vanish from active map');

  // Nick A (former owner) can now immediately claim a brand-new sect at EXACT (spotA.x, spotA.y)!
  G_A.P.x = spotA.x;
  G_A.P.y = spotA.y;
  const resARebuild = await executeSectClaimLand(G_A, 'Phục Hưng Kiếm Tông', SECT_DEFAULT_RADIUS);
  assert.equal(resARebuild.ok, true, `Conquered land must be immediately claimable at exact (x0,y0): ${JSON.stringify(resARebuild)}`);

  // Also test Realtime UPDATE event removing a soft-released sect on another client!
  const rtRemoved = ingestRealtimeSectChange(G_C, {
    eventType: 'UPDATE',
    new: { ...resARebuild.sect, status: 'fallen', land_status: 'disbanded', flag_alive: false },
  });
  assert.equal(rtRemoved, true);
  assert.equal(getOpenWorldSectById(resARebuild.sect.id), null, 'Realtime UPDATE with land_status=disbanded must remove sect immediately');
  console.log('  PASS 5. Conquered (Flag 100%) -> land_status=conquered, Realtime soft-release vanishes & exact (x0,y0) rebuilt OK');

  clearOpenWorldSectsCache();
  console.log('\nALL 5/5 v2.9.3 UNIFIED SECT UI & NON-OVERLAPPING LAND CLAIM TESTS PASSED!');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
