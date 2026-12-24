import assert from 'node:assert/strict';

import { PORTALS } from '../js/config/worldData.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';
import { buildDungeon, updateDungeon } from '../js/systems/dungeon.js';
import {
  verifyFloorPathBFS,
  triggerDungeonNextFloorTransition,
  tryInteractDungeon100,
} from '../js/systems/dungeonEngine.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

console.log('=== Unified Multi-Floor Dungeon Architecture & Floor 1 -> 2 Transition Tests ===');

await test('1. 100% of Overworld Portals (including Huyệt Động Cổ Lang, Cổ Mộ, Hồn Điện) build >= 8-floor expansive maps (ZERO 1-floor boxes)', () => {
  const allOverworldIds = [...PORTALS.map((p) => p.id), 'tomb', 'hall'];
  const uniqueIds = [...new Set(allOverworldIds)];
  assert.ok(uniqueIds.includes('wolf_cave'), 'Must include Huyệt Động Cổ Lang (wolf_cave)');

  for (const id of uniqueIds) {
    const dg = buildDungeon(id);
    assert.equal(dg.isDungeon100, true, `${id} must use unified multi-floor engine`);
    assert.ok(dg.maxFloors >= 8, `${id} has maxFloors=${dg.maxFloors} < 8 (no 1-floor dungeons allowed!)`);
    assert.equal(dg.floor, 1);
    assert.ok(dg.w >= 3600 && dg.h >= 2000, `${id} map ${dg.w}x${dg.h} smaller than 3600x2000`);
    assert.ok(dg.rooms.length >= 5, `${id} should have >= 5 connected rooms`);
    assert.ok(dg.pillars.length >= 6, `${id} should have 2.5D pillars with torches`);

    const mobs = dg.enemies.filter((e) => !e.boss);
    const elites = mobs.filter((e) => e.elite);
    const boss = dg.enemies.find((e) => e.boss);
    assert.ok(mobs.length >= 35, `${id} has only ${mobs.length} mobs (< 35)`);
    assert.ok(elites.length >= 4, `${id} has only ${elites.length} elites (< 4)`);
    assert.ok(boss && !boss.dead, `${id} missing Floor 1 Boss`);

    // Mandatory BFS reachability check from Start Sanctuary to Boss Arena!
    const reachable = verifyFloorPathBFS(dg.w, dg.h, dg.walls, dg.entry, { x: boss.x, y: boss.y });
    assert.equal(reachable, true, `${id} Floor 1 path from entry to Boss MUST be 100% BFS reachable`);
  }
});

await test('2. Sample across all 5 Tiers of 100 Dungeons (dg_001..dg_100) scale 3600x2000 up to 5400x2800 with BFS reachability', () => {
  const sampleIds = ['dg_001', 'dg_021', 'dg_041', 'dg_061', 'dg_081', 'dg_100'];
  for (const id of sampleIds) {
    const dg = buildDungeon(id);
    assert.ok(dg.maxFloors >= 8 && dg.maxFloors <= 20);
    assert.ok(dg.w >= 3600 && dg.h >= 2000);
    if (dg.dungeonDef.tier === 5) {
      assert.ok(dg.w >= 5400 && dg.h >= 2800, `Tier 5 must be >= 5400x2800, got ${dg.w}x${dg.h}`);
    }
    const boss = dg.enemies.find((e) => e.boss);
    assert.equal(verifyFloorPathBFS(dg.w, dg.h, dg.walls, dg.entry, { x: boss.x, y: boss.y }), true);
  }
  assert.equal(DUNGEONS_100.length, 100);
});

await test('3. Floor 1 -> Defeat Boss Tầng 1 -> Next-Floor Gate unlocks -> Step/[E] transitions to brand-new Floor 2!', async () => {
  const dg1 = buildDungeon('wolf_cave');
  assert.equal(dg1.floor, 1);
  assert.equal(dg1.maxFloors, 8);
  assert.equal(dg1.nextFloorGate.open, false);

  const f1Seed = dg1.floorSeed;
  const f1Boss = dg1.enemies.find((e) => e.boss);
  const f1BossName = f1Boss.nm;

  const G = {
    user: { id: 'local_self' },
    P: { name: 'Kiếm Tu', x: dg1.entry.x, y: dg1.entry.y, hp: 1000, mhp: 1000, mp: 500, mmp: 500, lv: 25, gold: 1000, pot: 5, bag: [] },
    cam: { cx: dg1.entry.x, cy: dg1.entry.y },
    dungeon: dg1,
    E: dg1.enemies,
    B: [],
    FX: [],
    groundRings: [],
    dungeonsCleared: {},
    hiddenDungeonsCleared: {},
    say: () => {},
    hurtPlayer: () => {},
    syncCompanions: () => {},
  };

  // Defeat Floor 1 Boss and tick updateDungeon -> Next-Floor Gate MUST unlock + banner appears!
  f1Boss.hp = 0;
  f1Boss.dead = 1;
  updateDungeon(G, 0.05);

  assert.equal(dg1.nextFloorGate.open, true, 'Next-Floor Teleport Gate MUST open immediately when Floor 1 Boss dies');
  assert.ok(dg1.floorClearBanner && dg1.floorClearBanner.text.includes('Tầng 2/8'), 'Must show Floor 1 Clear banner');

  // Move player to Next-Floor Gate & trigger transition via [E] / triggerDungeonNextFloorTransition
  G.P.x = dg1.nextFloorGate.x;
  G.P.y = dg1.nextFloorGate.y;
  const trRes = await triggerDungeonNextFloorTransition(G);
  assert.equal(trRes.ok, true, `Transition Floor 1 -> 2 failed: ${JSON.stringify(trRes)}`);

  const dg2 = G.dungeon;
  assert.equal(dg2.floor, 2, 'currentFloor MUST advance from 1 to 2');
  assert.equal(dg2.maxFloors, 8);
  assert.notEqual(dg2.floorSeed, f1Seed, 'Floor 2 must have a distinct procedural layout seed');
  assert.equal(dg2.nextFloorGate.open, false, 'Floor 2 gate starts locked until Floor 2 Boss dies');

  const f2Mobs = dg2.enemies.filter((e) => !e.boss && !e.dead);
  const f2Boss = dg2.enemies.find((e) => e.boss && !e.dead);
  assert.ok(f2Mobs.length >= 35, `Floor 2 must spawn fresh mobs (>=35), got ${f2Mobs.length}`);
  assert.ok(f2Boss && f2Boss.nm !== f1BossName, 'Floor 2 must have a brand-new Floor 2 Boss');
  assert.equal(verifyFloorPathBFS(dg2.w, dg2.h, dg2.walls, dg2.entry, { x: f2Boss.x, y: f2Boss.y }), true);
});

console.log(`\n🎉 ALL ${passed} UNIFIED MULTI-FLOOR DUNGEON & TRANSITION TESTS PASSED!`);

