import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

import {
  REGIONS,
  SUB_BIOMES,
  RIVERS,
  RIVER_BRIDGES,
  WORLD_LANDMARKS,
  COASTAL_PIERS,
  BUILDINGS,
  NPCS,
  PORTALS,
  getRegionSubBiomes,
  getSubBiomeAt,
  isPointInDeepSea,
  isPointInWater,
  isPointInRiver,
  isPointOnRiverBridge,
  generateOverworldProps,
} from '../js/config/worldData.js';
import { getAllMonsterCamps, getRegionMonsterCamps, CAMPS_PER_REGION } from '../js/systems/monsterCamps.js';
import {
  getBiomeClimateState,
  computeSyncedLightningStrike,
  updateBiomeWeather,
  resetBiomeWeatherRuntime,
  LIGHTNING_TELEGRAPH_SEC,
  LIGHTNING_SHOCK_SEC,
} from '../js/systems/biomeWeather.js';
import { updateKhinhCong, KHINH_CONG_DRAIN_LAND } from '../js/systems/khinhCong.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

console.log('=== Upgrade 1: Living Biomes, Landmarks, Sprites & Synced Dynamic Climate Tests ===');

test('1. All 10 continents contain multiple diverse deterministic Sub-Biomes (total >= 30)', () => {
  assert.ok(SUB_BIOMES.length >= 30, `Expected >= 30 sub-biomes, got ${SUB_BIOMES.length}`);
  for (const r of REGIONS) {
    const subs = getRegionSubBiomes(r.id);
    assert.ok(subs.length >= 3, `Region ${r.id} (${r.name}) must have >= 3 sub-biomes, got ${subs.length}`);
    for (const sb of subs) {
      assert.equal(isPointInDeepSea(sb.cx, sb.cy, 0), false, `Sub-biome ${sb.id} center must not be in deep sea`);
      const resolved = getSubBiomeAt(sb.cx, sb.cy);
      assert.ok(resolved && resolved.regionId === r.id, `getSubBiomeAt(${sb.cx},${sb.cy}) should resolve in region ${r.id}`);
    }
  }
  // Starter Continent (Region 0) must include village/terrace, flower hill, river valley, and dangerous dark forest
  const r0Kinds = new Set(getRegionSubBiomes(0).map((s) => s.kind));
  for (const req of ['village_terrace', 'flower_hill', 'river_valley', 'dark_forest']) {
    assert.ok(r0Kinds.has(req), `Region 0 must contain sub-biome kind "${req}"`);
  }
  // Global ecosystems coverage across all continents
  const allKinds = new Set(SUB_BIOMES.map((s) => s.kind));
  for (const req of [
    'flower_hill', 'dark_forest', 'bamboo_grove', 'toxic_swamp', 'spirit_spring',
    'crystal_forest', 'thunder_plains', 'scorching_dunes', 'desert_oasis',
    'lava_rift', 'frozen_tundra', 'frozen_lake', 'snow_village',
    'ancient_battlefield', 'supernatural_sanctuary',
  ]) {
    assert.ok(allKinds.has(req), `World must include ecosystem "${req}"`);
  }
});

test('2. Inland Rivers & Walkable Bridges: bridges allow safe crossing over water', () => {
  assert.ok(RIVERS.length >= 5, `Expected >= 5 inland rivers, got ${RIVERS.length}`);
  assert.ok(RIVER_BRIDGES.length >= 5, `Expected >= 5 walkable river bridges, got ${RIVER_BRIDGES.length}`);
  for (const riv of RIVERS) {
    for (const [px, py] of riv.pts) {
      assert.equal(isPointInDeepSea(px, py, 0), false, `River ${riv.id} control point must stay inside continent`);
    }
  }
  for (const br of RIVER_BRIDGES) {
    assert.ok(isPointOnRiverBridge(br.x, br.y, 0), `Bridge ${br.id} center must register as on-bridge`);
    assert.equal(isPointInRiver(br.x, br.y, 0), null, `Bridge ${br.id} center must NOT block walking as river water`);
    assert.equal(isPointInWater(br.x, br.y, 0), null, `Bridge ${br.id} center must be safely walkable`);
  }
});

test('3. World Landmarks & Coastal Piers: high density, 0 in deep sea, 0 colliding with cities/NPCs/portals', () => {
  assert.ok(WORLD_LANDMARKS.length >= 60, `Expected >= 60 world landmarks, got ${WORLD_LANDMARKS.length}`);
  assert.ok(COASTAL_PIERS.length >= 15, `Expected >= 15 coastal boat piers, got ${COASTAL_PIERS.length}`);
  for (const b of WORLD_LANDMARKS) {
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;
    assert.equal(isPointInDeepSea(cx, cy, 0), false, `Landmark ${b.id} must not be in deep sea`);
    assert.equal(isPointInWater(cx, cy, 0), null, `Landmark ${b.id} must not be inside river/lake`);
    const r = REGIONS[b.regionId];
    const c = r.cityRect;
    const insideCity = cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h;
    assert.equal(insideCity, false, `Landmark ${b.id} must not overlap cityRect`);
    for (const n of NPCS) {
      assert.ok(Math.hypot(cx - n.x, cy - n.y) >= 120, `Landmark ${b.id} too close to NPC ${n.nm}`);
    }
    for (const p of PORTALS) {
      assert.ok(Math.hypot(cx - p.x, cy - p.y) >= 160, `Landmark ${b.id} too close to Portal ${p.id}`);
    }
  }
  for (const pier of COASTAL_PIERS) {
    assert.equal(isPointInDeepSea(pier.x, pier.y, 0), false, `Coastal pier ${pier.id} must sit on sandy beach, not deep sea`);
  }
  const { solidProps, groundDetails } = generateOverworldProps();
  assert.ok(solidProps.length >= 600, `Expected lush solidProps >= 600, got ${solidProps.length}`);
  assert.ok(groundDetails.length >= 1500, `Expected lush groundDetails >= 1500, got ${groundDetails.length}`);
});

test('4. Tiered Monster Camps: 48 per region (480 total), 0 in deep sea, dangerTier aligned with Sub-Biomes', () => {
  const all = getAllMonsterCamps();
  assert.equal(all.length, REGIONS.length * CAMPS_PER_REGION);
  let tier3Count = 0;
  for (const r of REGIONS) {
    const camps = getRegionMonsterCamps(r.id);
    assert.equal(camps.length, CAMPS_PER_REGION);
    for (const c of camps) {
      assert.equal(isPointInDeepSea(c.x, c.y, 0), false, `Camp ${c.id} must not be in deep sea`);
      assert.equal(isPointInWater(c.x, c.y, 0), null, `Camp ${c.id} must not be in water`);
      assert.ok([1, 2, 3].includes(c.dangerTier), `Camp ${c.id} must have valid dangerTier`);
      if (c.dangerTier === 3) tier3Count++;
    }
  }
  assert.ok(tier3Count >= 80, `Expected >= 80 dangerTier-3 camps in dangerous sub-biomes, got ${tier3Count}`);
});

test('5. All 10 new biome/landmark PNG sprites exist, match SPRITE_KEYS, and are valid non-empty PNGs', () => {
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
  const expectedKeys = [
    'bldg_village_cottage', 'bldg_ancient_shrine', 'bldg_watchtower', 'bldg_ancient_ruins', 'bldg_bandit_camp',
    'prop_boat_pier', 'prop_flower_meadow', 'prop_swamp_tree', 'prop_spirit_crystal', 'prop_ancient_bones',
  ];
  for (const key of expectedKeys) {
    assert.ok(loaderSrc.includes(`'${key}'`), `SPRITE_KEYS missing '${key}'`);
    const filePath = path.join(ROOT, 'assets/sprites', `${key}.png`);
    assert.ok(fs.existsSync(filePath), `Missing PNG file: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length > 500, `PNG file too small/corrupt: ${key}.png`);
    // PNG magic signature
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4E);
    assert.equal(buf[3], 0x47);
  }
});

test('6. Synced Climate Modifiers: Cold slows movement (-17%..-24%), Heat drains Khinh Công (+35%) & MP (-28%), Oasis/City mitigates', () => {
  const fixedNow = 1760000400000;
  // Cold Frozen Tundra in Băng Vực (Region 8)
  const tundra = SUB_BIOMES.find((s) => s.id === 'r8_frozen_tundra');
  const coldState = getBiomeClimateState(tundra.cx, tundra.cy, fixedNow, { attrs: { con: 5 }, pillBuffs: {} });
  assert.equal(coldState.coldActive, true, 'Frozen Tundra outdoors should activate coldActive');
  assert.ok(coldState.moveSpeedMult <= 0.84 && coldState.moveSpeedMult >= 0.75, `Expected cold moveSpeedMult in [0.75..0.84], got ${coldState.moveSpeedMult}`);

  // Warm shelter inside Hàn Băng Thành neutralizes cold slow!
  const iceCity = REGIONS[8].cityRect;
  const cityWarmState = getBiomeClimateState(iceCity.x + 120, iceCity.y + 120, fixedNow, { attrs: { con: 5 }, pillBuffs: {} });
  assert.equal(cityWarmState.coldActive, false, 'Inside Ice City must neutralize freezing cold');
  assert.equal(cityWarmState.moveSpeedMult, 1.0);

  // Scorching Dunes in Sa Mạc (Region 5)
  const dunes = SUB_BIOMES.find((s) => s.id === 'r5_scorching_dunes');
  const heatState = getBiomeClimateState(dunes.cx, dunes.cy, fixedNow, { attrs: { con: 5 }, pillBuffs: {} });
  assert.equal(heatState.heatActive, true, 'Scorching Dunes outdoors should activate heatActive');
  assert.ok(Math.abs(heatState.khinhCongDrainMult - 1.35) < 0.01, `Expected +35% Khinh Công drain, got ${heatState.khinhCongDrainMult}`);
  const expectedMpMult = heatState.spiritBonusActive ? 0.72 * 1.22 : 0.72;
  assert.ok(Math.abs(heatState.mpRegenMult - expectedMpMult) < 0.01, `Expected reduced MP regen (~${expectedMpMult}), got ${heatState.mpRegenMult}`);

  // Verify Khinh Công actually drains 35% faster when G.envState.khinhCongDrainMult === 1.35
  const mockP1 = { x: dunes.cx, y: dunes.cy, khinhCong: 100, khinhCongMax: 100, khinhCongActive: true, khinhCongAlt: 28 };
  const mockP2 = { x: dunes.cx, y: dunes.cy, khinhCong: 100, khinhCongMax: 100, khinhCongActive: true, khinhCongAlt: 28 };
  updateKhinhCong({ P: mockP1, envState: { khinhCongDrainMult: 1.0 }, FX: [], say: () => {} }, 1.0);
  updateKhinhCong({ P: mockP2, envState: { khinhCongDrainMult: 1.35 }, FX: [], say: () => {} }, 1.0);
  const drainedNormal = 100 - mockP1.khinhCong;
  const drainedHeat = 100 - mockP2.khinhCong;
  assert.ok(Math.abs(drainedNormal - KHINH_CONG_DRAIN_LAND) < 0.01);
  assert.ok(Math.abs(drainedHeat - KHINH_CONG_DRAIN_LAND * 1.35) < 0.05, `Heat should drain 1.35x faster (${drainedHeat} vs ${drainedNormal})`);

  // Flower Hill boosts MP regen & Meditation XP
  const flowerHill = SUB_BIOMES.find((s) => s.id === 'r0_flower_hill');
  const flowerState = getBiomeClimateState(flowerHill.cx, flowerHill.cy, fixedNow, { attrs: { con: 5 }, pillBuffs: {} });
  assert.equal(flowerState.spiritBonusActive, true);
  assert.ok(flowerState.mpRegenMult > 1.15 && flowerState.meditationXpMult > 1.15);

  // Toxic Swamp activates miasma DoT when CON < 35, resisted when CON >= 35
  const swamp = SUB_BIOMES.find((s) => s.id === 'r1_toxic_swamp');
  const toxicLowCon = getBiomeClimateState(swamp.cx, swamp.cy, fixedNow, { attrs: { con: 10 }, pillBuffs: {} });
  const toxicHighCon = getBiomeClimateState(swamp.cx, swamp.cy, fixedNow, { attrs: { con: 40 }, pillBuffs: {} });
  assert.equal(toxicLowCon.toxicActive, true);
  assert.ok(toxicLowCon.poisonDpsPct > 0);
  assert.equal(toxicHighCon.toxicActive, false);
});

test('7. Real Lightning Strike: 1.5s telegraph warning -> bolt deals damage + 0.8s shock, 100% synced across 2 clients', () => {
  resetBiomeWeatherRuntime();
  const thunder = SUB_BIOMES.find((s) => s.id === 'r3_thunder_plains');
  const slotStart = 1760002500000 - (1760002500000 % 7500);

  // 2 different clients querying the same area at the same synced server timestamp get IDENTICAL strike coords & timing!
  const clientA = computeSyncedLightningStrike(3, thunder.cx, thunder.cy, slotStart + 200);
  const clientB = computeSyncedLightningStrike(3, thunder.cx, thunder.cy, slotStart + 200);
  assert.deepEqual(clientA, clientB, 'Lightning strike position & timing must be 100% synced across clients');
  assert.equal(clientA.impactMs - clientA.spawnMs, LIGHTNING_TELEGRAPH_SEC * 1000);

  // Standing directly on the strike target: safe during 1.5s telegraph, zapped on impact!
  const P = { x: clientA.x, y: clientA.y, hp: 200, mhp: 200, shockTimer: 0, attrs: { con: 5 }, pillBuffs: {} };
  const G = { P, E: [], FX: [], shake: 0, say: () => {} };

  // Frame 1: at spawn + 200ms (inside 1.5s telegraph window -> NO damage yet!)
  updateBiomeWeather(G, 0.05, slotStart + 200);
  assert.equal(P.hp, 200, 'Player must NOT take lightning damage during the 1.5s warning window');
  assert.equal(P.shockTimer, 0);

  // Frame 2: at impact + 50ms -> bolt lands -> HP decreases & shockTimer === 0.8s!
  updateBiomeWeather(G, 0.05, clientA.impactMs + 50);
  assert.ok(P.hp < 200, `Player standing inside lightning strike should take damage (hp=${P.hp})`);
  assert.ok(P.shockTimer >= LIGHTNING_SHOCK_SEC - 0.01, `Player should receive ${LIGHTNING_SHOCK_SEC}s shock stun (got ${P.shockTimer})`);

  // 2-client climate state equality at identical world timestamp
  const stateA = getBiomeClimateState(thunder.cx, thunder.cy, slotStart + 500, P);
  const stateB = getBiomeClimateState(thunder.cx, thunder.cy, slotStart + 500, P);
  assert.equal(stateA.weather.id, stateB.weather.id);
  assert.equal(stateA.hudPillText, stateB.hudPillText);
  assert.equal(stateA.lightningActive, true);
});

console.log(`\n🎉 ALL ${passed} UPGRADE 1 BIOMES & WEATHER TESTS PASSED!`);
