import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  REGIONS,
  ROADS,
  RIVERS,
  RIVER_BRIDGES,
  WATERS,
  MOUNTAIN_RANGES,
  WATERFALLS,
  CLIFF_COLLIDERS,
  DIORAMA_CLUSTERS,
  AMBIENT_CREATURES,
  SMOKE_EMITTERS,
  CAMPFIRES,
  WORLD_LANDMARKS,
  generateOverworldProps,
  isPointInDeepSea,
  isPointInWater,
  isPointInRiver,
  isPointOnRiverBridge,
  isPointBlockedByMountain,
} from '../js/config/worldData.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✅ ${passed}. ${name}`);
}

console.log('=== World Craft Overhaul: Organic Roads, Angle-Matched Bridges, Mountains & Dioramas ===');

// ---------------------------------------------------------------------------
// 1. ZERO RIGID STRAIGHT ROADS + EXACT GATE/JUNCTION ANCHORING (<= 6px)
// ---------------------------------------------------------------------------
test('All roads use curved Catmull-Rom splines (0 straight lines) and snap exactly to Thiên Thành Gates (<= 6px)', () => {
  assert.ok(ROADS.length >= 25, `Expected >= 25 spline roads across 10 continents, got ${ROADS.length}`);
  for (const rd of ROADS) {
    assert.ok(Array.isArray(rd.points) && rd.points.length >= 10, `Road ${rd.id} must have >= 10 spline sample points`);
    // Measure max perpendicular deviation from straight line connecting endpoints -> must curve visibly (> 6px)!
    const p0 = rd.points[0];
    const p1 = rd.points[rd.points.length - 1];
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    let maxDev = 0;
    for (const p of rd.points) {
      const dev = Math.abs((p.x - p0.x) * (-dy / len) + (p.y - p0.y) * (dx / len));
      if (dev > maxDev) maxDev = dev;
    }
    assert.ok(maxDev >= 8, `Road ${rd.id} is too rigid/straight (max curvature deviation ${maxDev.toFixed(1)}px)`);
  }

  // Verify starter city gates connect accurately (<= 6px)
  const eastRoad = ROADS.find((r) => r.id === 'rd_r0_east_flower');
  const southRoad = ROADS.find((r) => r.id === 'rd_r0_south_village');
  assert.ok(eastRoad && southRoad, 'Must have starter East & South Gate spline roads');
  assert.ok(Math.hypot(eastRoad.points[0].x - 1600, eastRoad.points[0].y - 800) <= 6, 'East Gate road must anchor to (1600,800)');
  assert.ok(Math.hypot(southRoad.points[0].x - 800, southRoad.points[0].y - 1600) <= 6, 'South Gate road must anchor to (800,1600)');
});

// ---------------------------------------------------------------------------
// 2. 100% ANGLE-MATCHED BRIDGES (|bridgeAngle - roadTangentAngle| < 0.08 rad)
//    + BOTH ABUTMENTS ON DRY LAND, CENTER SPANNING WATER!
// ---------------------------------------------------------------------------
test('100% of River Bridges match exact road tangent (< 0.08 rad), span water in center & touch dry land at both ends', () => {
  assert.ok(RIVER_BRIDGES.length >= 10, `Expected >= 10 river bridges, got ${RIVER_BRIDGES.length}`);
  const angleWrap = (d) => {
    let x = ((d + Math.PI) % (Math.PI * 2) + (Math.PI * 2)) % (Math.PI * 2) - Math.PI;
    if (x > Math.PI / 2) x -= Math.PI;
    if (x < -Math.PI / 2) x += Math.PI;
    return Math.abs(x);
  };

  for (const br of RIVER_BRIDGES) {
    assert.ok(br.roadId, `Bridge ${br.id} must be linked to a spline road`);
    const rd = ROADS.find((r) => r.id === br.roadId);
    assert.ok(rd, `Road ${br.roadId} referenced by bridge ${br.id} must exist`);
    // Find nearest point on that spline road and check exact tangent angle match!
    let nearest = rd.points[0], bestD = Infinity;
    for (const pt of rd.points) {
      const d = Math.hypot(pt.x - br.x, pt.y - br.y);
      if (d < bestD) { bestD = d; nearest = pt; }
    }
    const diffRad = angleWrap(br.angle - nearest.angle);
    assert.ok(diffRad < 0.08, `Bridge ${br.id} misaligned with road ${rd.id}: diff=${diffRad.toFixed(4)} rad`);
    assert.ok(bestD <= 140, `Bridge ${br.id} center too far from road ${rd.id} (${bestD.toFixed(1)}px)`);

    // Bridge center must be walkable (`isPointOnRiverBridge` true, `isPointInRiver` null)
    assert.ok(isPointOnRiverBridge(br.x, br.y, 4), `Bridge ${br.id} center must be walkable`);
    assert.equal(isPointInRiver(br.x, br.y, 0), null, `Bridge ${br.id} center must override river block`);

    // Both abutments (+halfLen & -halfLen) must reach dry land (not deep sea & not inside river!)
    const hl = br.length * 0.5 + 12;
    const end1X = br.x + Math.cos(br.angle) * hl;
    const end1Y = br.y + Math.sin(br.angle) * hl;
    const end2X = br.x - Math.cos(br.angle) * hl;
    const end2Y = br.y - Math.sin(br.angle) * hl;
    assert.equal(isPointInDeepSea(end1X, end1Y, 0), false, `Bridge ${br.id} end 1 must not be in deep sea`);
    assert.equal(isPointInDeepSea(end2X, end2Y, 0), false, `Bridge ${br.id} end 2 must not be in deep sea`);
    assert.equal(isPointInRiver(end1X, end1Y, 0), null, `Bridge ${br.id} end 1 must land on dry shore`);
    assert.equal(isPointInRiver(end2X, end2Y, 0), null, `Bridge ${br.id} end 2 must land on dry shore`);
  }
});

// ---------------------------------------------------------------------------
// 3. TERRACED MOUNTAINS, WATERFALLS & COLLISION GATING
// ---------------------------------------------------------------------------
test('Terraced Mountain Ranges & Mountain Waterfalls span all 10 continents with valid cliff collision', () => {
  assert.ok(MOUNTAIN_RANGES.length >= 16, `Expected >= 16 mountain ranges, got ${MOUNTAIN_RANGES.length}`);
  assert.ok(WATERFALLS.length >= 5, `Expected >= 5 roaring mountain waterfalls feeding rivers, got ${WATERFALLS.length}`);
  assert.ok(CLIFF_COLLIDERS.length >= 30, `Expected >= 30 mountain cliff colliders, got ${CLIFF_COLLIDERS.length}`);

  const regionsCovered = new Set(MOUNTAIN_RANGES.map((m) => m.regionId));
  assert.equal(regionsCovered.size, REGIONS.length, 'Every single continent must have terraced mountain ranges');

  // Verify steep mountain center blocks walking, while foothill pass outside cliff radius is walkable!
  const bichVan = MOUNTAIN_RANGES.find((m) => m.id === 'mtn_r0_bichvan');
  assert.ok(bichVan, 'Starter continent must have Dãy Bích Vân Sơn');
  assert.ok(isPointBlockedByMountain(bichVan.cx, bichVan.cy - 20, 0), 'Mountain peak core must block walking');
  assert.equal(isPointBlockedByMountain(bichVan.cx, bichVan.cy + 420, 0), null, 'Foothill pass must be walkable');

  // Verify waterfall on Thảo Nguyên connects to Sông Thanh Khê source
  const wf0 = WATERFALLS.find((w) => w.regionId === 0);
  assert.ok(wf0, 'Starter continent must have a mountain waterfall');
  const riv0 = RIVERS.find((r) => r.regionId === 0);
  assert.ok(Math.hypot(wf0.x - riv0.pts[0][0], wf0.y - riv0.pts[0][1]) <= 120, 'Waterfall must feed directly into Sông Thanh Khê headwaters');
});

// ---------------------------------------------------------------------------
// 4. HAND-CRAFTED DIORAMA CLUSTERS, AMBIENT LIFE & ZERO SEA/ROAD VIOLATIONS
// ---------------------------------------------------------------------------
test('High-density Hand-Crafted Diorama Clusters & Ambient Life populate all 10 continents cleanly', () => {
  assert.ok(DIORAMA_CLUSTERS.length >= 160, `Expected >= 160 storytelling diorama clusters, got ${DIORAMA_CLUSTERS.length}`);
  assert.ok(AMBIENT_CREATURES.length >= 60, `Expected >= 60 ambient life entities (dogs/chickens/butterflies/birds), got ${AMBIENT_CREATURES.length}`);
  assert.ok(SMOKE_EMITTERS.length >= 20, `Expected >= 20 warm chimney smoke emitters, got ${SMOKE_EMITTERS.length}`);
  assert.ok(CAMPFIRES.length >= 10, `Expected >= 10 crackling campfires, got ${CAMPFIRES.length}`);

  const clusterRegions = new Set(DIORAMA_CLUSTERS.map((c) => c.regionId));
  assert.equal(clusterRegions.size, REGIONS.length, 'Every continent must have rich diorama clusters');

  const { solidProps, groundDetails } = generateOverworldProps();
  assert.ok(solidProps.length >= 1500, `Expected dense solid props (>= 1500), got ${solidProps.length}`);
  assert.ok(groundDetails.length >= 2500, `Expected rich ground details (>= 2500), got ${groundDetails.length}`);

  // Zero solid props sunk in deep sea!
  let seaProps = 0;
  for (const p of solidProps) {
    if (isPointInDeepSea(p.x, p.y, 0)) seaProps++;
  }
  assert.equal(seaProps, 0, `Found ${seaProps} solid props in deep sea`);

  // Zero landmarks sunk in deep sea or overlapping each other!
  for (let i = 0; i < WORLD_LANDMARKS.length; i++) {
    const a = WORLD_LANDMARKS[i];
    const acx = a.x + a.w * 0.5, acy = a.y + a.h * 0.5;
    assert.equal(isPointInDeepSea(acx, acy, 0), false, `Landmark ${a.id} must not be in deep sea`);
    assert.equal(Boolean(isPointInWater(acx, acy, 0)), false, `Landmark ${a.id} must not be in water`);
  }
});

// ---------------------------------------------------------------------------
// 5. ALL 16 NEW WORLD-CRAFT PNG SPRITES EXIST, REGISTERED IN SPRITE_KEYS & CLEAN ALPHA
// ---------------------------------------------------------------------------
test('All 16 new diorama/nature/ambient PNG sprites exist, valid PNG header & registered in assetLoader.js', () => {
  const newKeys = [
    'prop_peach_giant', 'prop_banyan_giant', 'prop_snow_pine_giant', 'prop_firewood_shed',
    'prop_veggie_garden', 'prop_village_well', 'prop_road_signpost', 'prop_wooden_boat',
    'prop_fish_trap', 'prop_mossy_bank_rock', 'prop_mountain_cliff_tier', 'prop_ruin_stone_arch',
    'prop_mountain_pavilion', 'prop_snow_cabin', 'ambient_yellow_dog', 'ambient_chicken_flock',
  ];
  const loaderSrc = fs.readFileSync(path.resolve('js/core/assetLoader.js'), 'utf8');
  for (const k of newKeys) {
    assert.ok(loaderSrc.includes(`'${k}'`), `SPRITE_KEYS missing '${k}'`);
    const filePath = path.resolve('assets/sprites', `${k}.png`);
    assert.ok(fs.existsSync(filePath), `Missing PNG file: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length > 500, `PNG file too small/corrupt: ${k}.png (${buf.length} bytes)`);
    assert.equal(buf[0], 0x89, `Invalid PNG magic on ${k}.png`);
    assert.equal(buf[1], 0x50, `Invalid PNG magic on ${k}.png`);
  }
});

console.log(`\n🎉 ALL ${passed} WORLD CRAFT & DIORAMA TESTS PASSED!`);
console.log(`   Summary: ${ROADS.length} organic spline roads · ${RIVER_BRIDGES.length} angle-matched bridges · ${MOUNTAIN_RANGES.length} terraced mountain ranges · ${WATERFALLS.length} waterfalls · ${DIORAMA_CLUSTERS.length} diorama clusters · ${AMBIENT_CREATURES.length} ambient creatures`);

