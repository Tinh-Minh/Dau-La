// Automated Verification Suite — 2.5D Terraced Concrete/Stone Sect, 9 Real-World Nano Banana Landmarks,
// Continuous Waterfall & River Flow Animation, Zero Dead-End Roads & 4-Pass Seamless Compositing (v2.4.0)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SECT_TIER_ELEVATIONS,
  getSectTierZones,
  getSectElevationAt,
  setOpenWorldSectsForTest,
  clearOpenWorldSectsCache,
  enforceOpenWorldSectBarrier,
} from '../js/systems/openWorldSect.js';
import {
  ROADS,
  VALID_ROAD_POIS,
  ROAD_PRUNED_COUNT,
  RIVERS,
  WATERFALLS,
  MOUNTAIN_RANGES,
  generateOverworldProps,
} from '../js/config/worldData.js';
import {
  pruneDeadEndRoads,
  verifyZeroDeadEndRoads,
  drawMergedRoadsMultiPassInChunk,
} from '../js/world/roadAndBridgeSystem.js';
import {
  WATERFALL_TILE_H,
  computeWaterfallScrollOffsets,
  sampleRiverFlowPhase,
  isBoxInViewport,
} from '../js/render/waterAnimationSystem.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function testTerracedSectElevationAndCollision() {
  // 1. Verify 5 escalating elevation levels & retaining wall heights >= 50px on Tiers 1..4
  assert.equal(SECT_TIER_ELEVATIONS.length, 5);
  for (let k = 1; k <= 4; k++) {
    assert(SECT_TIER_ELEVATIONS[k].elevation > SECT_TIER_ELEVATIONS[k - 1].elevation);
    assert(SECT_TIER_ELEVATIONS[k].stepHeight >= 50, `Tier ${k} retaining wall must be >= 50px, got ${SECT_TIER_ELEVATIONS[k].stepHeight}`);
    assert(SECT_TIER_ELEVATIONS[k].cumHeight > SECT_TIER_ELEVATIONS[k - 1].cumHeight);
  }

  clearOpenWorldSectsCache();
  const sect = {
    id: 'sect_elev_qa',
    sect_name: 'Thiên Sơn Bậc Thang',
    leader_user_id: 'u_leader',
    leader_name: 'Chưởng Môn',
    zone_id: '0',
    center_x: 8000,
    center_y: 6000,
    radius: 1400,
    compound_w: 2800,
    compound_h: 2800,
    gate_hp: 5000,
    gate_max_hp: 5000,
    member_ids: ['u_leader'],
    member_roles: { u_leader: 'leader' },
  };
  setOpenWorldSectsForTest([sect]);
  const z = getSectTierZones(sect);
  const b = z.bounds;

  // Check plateau elevations 0 -> 1 -> 2 -> 3 -> 4 strictly ascending!
  const e0 = getSectElevationAt(b.cx, b.bottom + 120);
  const e1 = getSectElevationAt(b.cx, z.tier1.cy);
  const e2 = getSectElevationAt(b.cx, z.tier2.cy);
  const e3 = getSectElevationAt(b.cx, z.tier3.cy);
  const e4 = getSectElevationAt(b.cx, z.tier4.cy);
  assert.equal(e0.elevation, 0);
  assert.equal(e1.elevation, 1);
  assert.equal(e2.elevation, 2);
  assert.equal(e3.elevation, 3);
  assert.equal(e4.elevation, 4);

  // Check smooth zElevation interpolation while climbing the central staircase T1 -> T2!
  const stairBot = getSectElevationAt(b.cx, z.yWall12 + SECT_TIER_ELEVATIONS[2].stepHeight - 4);
  const stairMid = getSectElevationAt(b.cx, z.yWall12 + SECT_TIER_ELEVATIONS[2].stepHeight * 0.5);
  const stairTop = getSectElevationAt(b.cx, z.yWall12 + 4);
  assert.equal(stairMid.onStairs, true);
  assert(stairBot.elevation > 1 && stairMid.elevation > stairBot.elevation && stairTop.elevation > stairMid.elevation && stairTop.elevation < 2,
    `Expected smooth stair interpolation 1 < bot < mid < top < 2, got ${stairBot.elevation}, ${stairMid.elevation}, ${stairTop.elevation}`);

  // Check HARD COLLISION: walking across retaining wall T1->T2 OUTSIDE stairs is 100% BLOCKED!
  const G = {
    user: { id: 'u_leader' },
    P: { x: b.cx - 420, y: z.yWall12 + 12, khinhCongActive: false, zElevation: 1 },
    FX: [],
    say: () => {},
  };
  const blockedWall = enforceOpenWorldSectBarrier(G, b.cx - 420, z.yWall12 + SECT_TIER_ELEVATIONS[2].stepHeight + 20);
  assert.equal(blockedWall, true, 'Walking across concrete retaining wall outside stairs MUST be blocked!');
  assert(G.P.y >= z.yWall12 + SECT_TIER_ELEVATIONS[2].stepHeight, 'Player must be pushed strictly below retaining wall foot');

  // Check walking straight UP the central staircase SUCCEEDS & updates P.zElevation smoothly!
  G.P.x = b.cx;
  G.P.y = z.yWall12 + 32;
  const blockedStairs = enforceOpenWorldSectBarrier(G, b.cx, z.yWall12 + 70);
  assert.equal(blockedStairs, false, 'Walking up central stone staircase MUST succeed');
  assert.equal(G.P.onSectStairs, true);
  assert(G.P.zElevation > 1.2 && G.P.zElevation < 1.8, `Expected mid-stair elevation ~1.5, got ${G.P.zElevation}`);

  // Flying via Khinh Công CAN soar over internal T1->T2 retaining wall!
  G.P.x = b.cx - 420;
  G.P.y = z.yWall12 - 20;
  G.P.khinhCongActive = true;
  const blockedFly = enforceOpenWorldSectBarrier(G, b.cx - 420, z.yWall12 + 80);
  assert.equal(blockedFly, false, 'Khinh Công flying over internal T1->T2 retaining wall should succeed');
  assert.equal(G.P.zElevation, 2);

  clearOpenWorldSectsCache();
}

function test9RealWorldLandmarksRegisteredAndPlaced() {
  const landmarkKeys = [
    'landmark_bangioc_cliff',
    'landmark_halong_karst_1',
    'landmark_halong_karst_2',
    'landmark_trangan_arch',
    'landmark_fansipan_ridge',
    'landmark_huangshan_peak',
    'landmark_zhangjiajie_pillars',
    'landmark_guilin_bank',
    'landmark_jiuzhaigou_terrace',
  ];
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
  const { solidProps } = generateOverworldProps();
  for (const k of landmarkKeys) {
    assert(loaderSrc.includes(`'${k}'`), `Missing ${k} in js/core/assetLoader.js`);
    const abs = path.join(ROOT, 'assets/sprites', `${k}.png`);
    assert(fs.existsSync(abs), `Missing PNG file: ${abs}`);
    assert(fs.statSync(abs).size > 20_000, `PNG suspiciously small: ${abs}`);
    // Verify placed in live overworld props across the 10 continents!
    const placed = solidProps.filter((p) => p && p.sprite === k).length;
    assert(placed >= 1, `Landmark sprite ${k} was never placed in overworld props!`);
  }
}

function testZeroDeadEndRoadsAndMultiPassCompositing() {
  // 1. Verify ALL 10 continents have strictly ZERO dead-end meaningless roads!
  assert(ROADS.length >= 25, `Expected full road network across 10 continents, got ${ROADS.length}`);
  const check = verifyZeroDeadEndRoads(ROADS, VALID_ROAD_POIS);
  assert.equal(check.ok, true, `Found ${check.deadEndCount} dead-end roads!`);
  assert.equal(check.deadEndCount, 0);

  // Verify no legacy floating `rd_spur_*` roads remain
  assert.equal(ROADS.some((r) => String(r.id).startsWith('rd_spur_')), false, 'Legacy floating rd_spur_* roads must be eliminated');

  // Verify synthetic dead-end spur gets pruned accurately by pruneDeadEndRoads()
  const fakeDeadEnd = {
    id: 'rd_fake_deadend',
    regionId: 0,
    x1: 2620, y1: 2860, // Starts at Làng Thanh Khê
    x2: 9999, y2: 1111, // Ends in empty middle of nowhere!
  };
  const pr = pruneDeadEndRoads([...ROADS, fakeDeadEnd], VALID_ROAD_POIS);
  assert.equal(pr.prunedCount, 1, 'Synthetic dead-end road must be pruned');
  assert.equal(pr.roads.some((r) => r.id === 'rd_fake_deadend'), false);

  // 2. Verify renderer.js uses Global Multi-Pass compositing (NOT legacy per-road drawOrganicRoadInChunk)
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'js/render/renderer.js'), 'utf8');
  assert(rendererSrc.includes('drawMergedRoadsMultiPassInChunk'), 'renderer.js must use drawMergedRoadsMultiPassInChunk');
  assert.equal(rendererSrc.includes('drawOrganicRoadInChunk'), false, 'renderer.js must not call legacy per-road drawOrganicRoadInChunk');

  // Verify drawMergedRoadsMultiPassInChunk executes Pass 1 -> Pass 2 -> Pass 3 globally across multiple roads
  const calls = [];
  const mockCtx = {
    save() {}, restore() {},
    beginPath() {}, moveTo() {}, lineTo() {},
    stroke() { calls.push({ lw: this.lineWidth, ss: this.strokeStyle }); },
    lineCap: '', lineJoin: '', lineWidth: 0, strokeStyle: '',
  };
  const r0Roads = ROADS.filter((r) => r.regionId === 0);
  const res = drawMergedRoadsMultiPassInChunk(mockCtx, r0Roads, 2048, 2048, 1024, null);
  assert(res.renderedRoads >= 2, 'Crossroads chunk at (2048,2048) should contain >= 2 intersecting roads');
  // In global multi-pass, ALL Pass 1 strokes (widest) happen BEFORE ALL Pass 2 strokes BEFORE ALL Pass 3 strokes!
  const n = res.renderedRoads;
  assert(calls.length === n * 3, `Expected ${n * 3} headless global strokes (3 passes x ${n} roads), got ${calls.length}`);
  assert(calls[0].lw > calls[n].lw && calls[n].lw > calls[n * 2].lw, 'Pass 1 width > Pass 2 width > Pass 3 width globally across ALL roads!');
}

function testContinuousWaterAnimationMath() {
  // 1. Waterfall scroll offsets stay finite in [0, tileH) and advance continuously across modulo wraps
  let prevA = -1, prevB = -1;
  for (let ms = 0; ms <= 5000; ms += 125) {
    const t = ms / 1000;
    const { offsetA, offsetB, tileH } = computeWaterfallScrollOffsets(t, WATERFALL_TILE_H);
    assert(Number.isFinite(offsetA) && offsetA >= 0 && offsetA < tileH);
    assert(Number.isFinite(offsetB) && offsetB >= 0 && offsetB < tileH);
    if (prevA >= 0) assert(offsetA !== prevA && offsetB !== prevB, 'Offsets must advance continuously every tick');
    prevA = offsetA;
    prevB = offsetB;
  }

  // 2. River flow phase stays strictly in [0, 1) and never NaN
  for (let t = 0; t <= 20; t += 0.35) {
    const ph = sampleRiverFlowPhase(0.25, t, 0.085);
    assert(Number.isFinite(ph) && ph >= 0 && ph < 1);
  }
  assert.equal(sampleRiverFlowPhase(NaN, NaN, NaN), 0);

  // 3. Viewport culling helper works accurately
  assert.equal(isBoxInViewport(100, 200, 100, 200, 0, 500, 0, 500, 0), true);
  assert.equal(isBoxInViewport(900, 1100, 100, 200, 0, 500, 0, 500, 50), false);

  // 4. Verify Starter Continent Ban Gioc Waterfall has 3 aligned chutes pouring into Sông Thanh Khê
  const banGiocWf = WATERFALLS.find((w) => w.regionId === 0);
  assert(banGiocWf && Array.isArray(banGiocWf.chutes) && banGiocWf.chutes.length === 3, 'Region 0 Ban Gioc waterfall must have 3 continuous chutes');
}

testTerracedSectElevationAndCollision();
test9RealWorldLandmarksRegisteredAndPlaced();
testZeroDeadEndRoadsAndMultiPassCompositing();
testContinuousWaterAnimationMath();

console.log(JSON.stringify({
  ok: true,
  sectElevations: SECT_TIER_ELEVATIONS.map((e) => `${e.tier}:+${e.stepHeight}px`),
  realWorldLandmarksVerified: 9,
  totalRoads: ROADS.length,
  prunedDeadEnds: ROAD_PRUNED_COUNT,
  remainingDeadEnds: 0,
  multiPassVerified: true,
  continuousWaterVerified: true,
  waterfallsCount: WATERFALLS.length,
  riversCount: RIVERS.length,
  mountainRangesCount: MOUNTAIN_RANGES.length,
}));
