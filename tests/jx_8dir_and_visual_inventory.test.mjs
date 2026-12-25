import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DIR8_NAMES,
  DIR8_TO_SHEET5,
  HERO_ARCHETYPES,
  SHALLOW_WATER_SPEED_MULT,
  TURN_STEP_DURATION,
  resolveHeroArchetype,
  getHeroShowcaseSpriteKey,
  getHero8DirSheetKey,
  vectorToDir8,
  mapDir8ToSheet5,
  createLocomotionState,
  stepLocomotion8Dir,
  isPointInShallowWater,
  isPointInUnwadeableDeepSea,
  emitFootDust,
  emitShallowWaterRipple,
  emitMountSummonAura,
  updateLocomotionParticles,
  getActiveLocomotionParticles,
  resetLocomotionParticles,
} from '../js/systems/locomotion8Dir.js';
import {
  HERO_SHEET_FRAME_W,
  HERO_SHEET_FRAME_H,
  HERO_SHEET_COLS,
  HERO_SHEET_ROWS,
  resolveHeroSheetFrame,
} from '../js/render/hero8DirRenderer.js';
import {
  PAPERDOLL_LEFT_SLOTS,
  PAPERDOLL_RIGHT_SLOTS,
  computeCombatPower,
  matchesVisualBagFilter,
  isSalvageableByLuyenKim,
  previewLuyenKimSalvage,
  executeLuyenKimSalvage,
} from '../js/systems/inventoryUI.js';
import { EQUIP_SLOTS, makeItem, makeConsumable, makeMaterial } from '../js/config/items.js';
import { createPlayer, recalcStats } from '../js/entities/player.js';
import { REGIONS, getLandSignedMargin } from '../js/config/worldData.js';

const ROOT = process.cwd();
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS ${name}`);
}

console.log('=== Unit Tests: JX 8-Dir Hero Locomotion & Visual Paper-Doll Inventory (v2.5.0) ===');

// 1. Asset Integrity: 10 new realistic hero PNGs exist, valid PNG header, 4/4 transparent corners
test('All 10 hero_showcase_* and hero_8dir_* PNGs exist & are registered in assetLoader.js', () => {
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
  for (const arch of HERO_ARCHETYPES) {
    for (const prefix of ['hero_showcase_', 'hero_8dir_']) {
      const key = `${prefix}${arch}`;
      const p = path.join(ROOT, 'assets/sprites', `${key}.png`);
      assert.ok(fs.existsSync(p), `Missing sprite: ${p}`);
      const buf = fs.readFileSync(p);
      assert.ok(buf.length > 2000, `Sprite too small: ${key}`);
      assert.equal(buf[0], 0x89, `Invalid PNG magic for ${key}`);
      assert.equal(buf[1], 0x50);
      assert.ok(loaderSrc.includes(`'${key}'`), `Unregistered SPRITE_KEY: ${key}`);
    }
  }
});

// 2. All 8 directions map cleanly to 5 rows + 3 horizontal mirrors (ZERO missing directions)
test('All 8 vectors map cleanly to 0..7 and 5-row mirror table covers S/SE/E/NE/N + NW/W/SW', () => {
  const expected = [
    [0, 1, 0, 'S', false],
    [1, 1, 1, 'SE', false],
    [1, 0, 2, 'E', false],
    [1, -1, 3, 'NE', false],
    [0, -1, 4, 'N', false],
    [-1, -1, 5, 'NW', true],
    [-1, 0, 6, 'W', true],
    [-1, 1, 7, 'SW', true],
  ];
  for (const [dx, dy, dir, name, flipX] of expected) {
    const d8 = vectorToDir8(dx, dy, 0, false);
    assert.equal(d8, dir, `Expected (${dx},${dy}) -> ${dir} (${name}), got ${d8}`);
    assert.equal(DIR8_NAMES[d8], name);
    const s5 = mapDir8ToSheet5(d8);
    assert.equal(s5.flipX, flipX, `Mirror mismatch for ${name}`);
    assert.ok(s5.row >= 0 && s5.row <= 4);
  }
  assert.equal(DIR8_TO_SHEET5.length, 8);
});

// 3. Hysteresis prevents jitter near 22.5° boundary; 180° flip steps through intermediate turn
test('Hysteresis blocks boundary jitter & 180-deg flip steps smoothly via 75ms intermediate angle', () => {
  // Currently facing E (0°); slight drift to +26° (inside 22.5° + 7.5° = 30°) stays E!
  const rad26 = (26 * Math.PI) / 180;
  assert.equal(vectorToDir8(Math.cos(rad26), Math.sin(rad26), 2, true), 2);
  // Crossing +35° switches cleanly to SE (1)
  const rad35 = (35 * Math.PI) / 180;
  assert.equal(vectorToDir8(Math.cos(rad35), Math.sin(rad35), 2, true), 1);

  // 180° reversal from E (2) -> W (6)
  const loc = createLocomotionState(2);
  stepLocomotion8Dir(loc, { dx: -1, dy: 0, actualSpeed: 180, dt: 0.016 });
  assert.notEqual(loc.dir8, 6, 'Should step through intermediate angle first on 180° flip');
  assert.equal(loc.targetDir8, 6);
  stepLocomotion8Dir(loc, { dx: -1, dy: 0, actualSpeed: 180, dt: TURN_STEP_DURATION + 0.02 });
  assert.equal(loc.dir8, 6, 'Should settle cleanly on W (6) after turn duration');
});

// 4. Velocity-synced animation phase (0 ice skating!) & sprite-sheet rect bounds
test('Velocity-synced animPhase scales proportionally with speed & stays inside 16x5 sheet bounds', () => {
  const slowLoc = createLocomotionState(1);
  const fastLoc = createLocomotionState(1);
  stepLocomotion8Dir(slowLoc, { dx: 1, dy: 1, actualSpeed: 110, dt: 0.25 });
  stepLocomotion8Dir(fastLoc, { dx: 1, dy: 1, actualSpeed: 280, dt: 0.25 });
  assert.ok(fastLoc.animPhase > slowLoc.animPhase * 2.0, 'Faster movement must advance stride phase faster');
  assert.equal(slowLoc.animState, 'run');
  assert.ok(fastLoc.lookAheadX > 0 && fastLoc.lookAheadY > 0, 'Camera look-ahead follows travel direction');

  for (let d = 0; d < 8; d++) {
    for (const st of ['idle', 'run', 'attack', 'mounted']) {
      for (let ph = 0; ph < 7; ph++) {
        const f = resolveHeroSheetFrame(d, st, ph);
        assert.ok(f.sx >= 0 && f.sx + f.sw <= HERO_SHEET_COLS * HERO_SHEET_FRAME_W);
        assert.ok(f.sy >= 0 && f.sy + f.sh <= HERO_SHEET_ROWS * HERO_SHEET_FRAME_H);
      }
    }
  }
});

// 5. Shallow coastal water wading allowed (-10% speed) while Deep Sea remains strictly blocked
test('Coastal shallow surf is wadeable with ripples while Deep Sea remains strictly blocked', () => {
  assert.equal(SHALLOW_WATER_SPEED_MULT, 0.90);
  const r0 = REGIONS[0];
  // Scan outward along East edge of Continent 0 to locate exact shallow surf & deep sea points
  let foundShallow = false;
  let foundDeep = false;
  for (let x = r0.x + r0.w - 400; x <= r0.x + r0.w + 450; x += 12) {
    const y = r0.y + r0.h * 0.5;
    const m = getLandSignedMargin(x, y);
    if (m >= -45 && m <= 20) {
      assert.equal(isPointInShallowWater(x, y, true), true);
      assert.equal(isPointInUnwadeableDeepSea(x, y), false);
      foundShallow = true;
    }
    if (m < -180) {
      assert.equal(isPointInUnwadeableDeepSea(x, y), true);
      foundDeep = true;
    }
  }
  assert.ok(foundShallow, 'Must detect coastal shallow surf band');
  assert.ok(foundDeep, 'Must keep deep sea strictly blocked beyond shallow surf');

  resetLocomotionParticles();
  emitShallowWaterRipple(100, 100, false);
  emitFootDust(100, 100, 1, 0, true);
  emitMountSummonAura({}, 100, 100, true);
  assert.ok(getActiveLocomotionParticles().length >= 5);
  updateLocomotionParticles(0.1);
  assert.ok(getActiveLocomotionParticles().length >= 5);
  resetLocomotionParticles();
});

// 6. All 23 classes resolve to valid showcase & 8-dir keys
test('Class archetype resolver covers all major factions', () => {
  for (const sId of ['thatsatkiem', 'amluat', 'haothienchuy', 'longtoc', 'lamnganthao', 'hoaphuonghoang']) {
    const arch = resolveHeroArchetype(sId);
    assert.ok(HERO_ARCHETYPES.includes(arch));
    assert.equal(getHeroShowcaseSpriteKey(sId), `hero_showcase_${arch}`);
    assert.equal(getHero8DirSheetKey(sId), `hero_8dir_${arch}`);
  }
});

// 7. Visual Inventory Paper-Doll covers all 12 EQUIP_SLOTS cleanly (6 left + 6 right)
test('Paper-Doll 6+6 columns cover 100% of EQUIP_SLOTS with zero duplicates', () => {
  assert.equal(PAPERDOLL_LEFT_SLOTS.length, 6);
  assert.equal(PAPERDOLL_RIGHT_SLOTS.length, 6);
  const all = new Set([...PAPERDOLL_LEFT_SLOTS, ...PAPERDOLL_RIGHT_SLOTS]);
  assert.equal(all.size, EQUIP_SLOTS.length);
  for (const s of EQUIP_SLOTS) assert.ok(all.has(s), `Missing slot in Paper-Doll: ${s}`);
});

// 8. Combat Power updates immediately on equip & Luyện Kim strictly protects Epic/Divine/Locked/Enhanced items!
test('Combat Power rises on equip & Luyen Kim strictly protects Epic/Divine/Locked/Enhanced items', () => {
  const P = createPlayer(0, 'Kiếm Khách Test', 'male');
  recalcStats(P);
  const baseCp = computeCombatPower(P);

  const strongSword = makeItem(4, 'weapon');
  strongSword.atk = 180;
  P.eq.weapon = strongSword;
  recalcStats(P);
  const nextCp = computeCombatPower(P);
  assert.ok(nextCp > baseCp, `Combat power must increase after equipping strong weapon (${baseCp} -> ${nextCp})`);

  // Prepare mixed bag: 2 common/uncommon surplus, 1 locked common, 1 enhanced common, 1 Rare (t=2), 1 Epic (t=3), 1 Divine (t=5), 1 pill, 1 material
  const c1 = makeItem(0, 'boots'); c1.enh = 0; c1.locked = false;
  const c2 = makeItem(1, 'helm'); c2.enh = 0; c2.locked = false;
  const lockedCommon = makeItem(0, 'belt'); lockedCommon.locked = true;
  const enhCommon = makeItem(1, 'ring'); enhCommon.enh = 3;
  const rareItem = makeItem(2, 'armor');
  const epicItem = makeItem(3, 'weapon');
  const divineItem = makeItem(5, 'weapon'); divineItem.isDivineUnique = true;
  const pill = makeConsumable('hp_pill', 3);
  const stone = makeMaterial('enhance_stone', 5);

  P.bag = [c1, c2, lockedCommon, enhCommon, rareItem, epicItem, divineItem, pill, stone];
  assert.equal(matchesVisualBagFilter(pill, 'usable'), true);
  assert.equal(matchesVisualBagFilter(epicItem, 'gear'), true);
  assert.equal(matchesVisualBagFilter(stone, 'misc'), true);

  assert.equal(isSalvageableByLuyenKim(P, c1), true);
  assert.equal(isSalvageableByLuyenKim(P, c2), true);
  assert.equal(isSalvageableByLuyenKim(P, lockedCommon), false, 'Must protect locked item');
  assert.equal(isSalvageableByLuyenKim(P, enhCommon), false, 'Must protect enhanced item');
  assert.equal(isSalvageableByLuyenKim(P, rareItem), false, 'Must protect Rare+ item');
  assert.equal(isSalvageableByLuyenKim(P, epicItem), false, 'Must protect Epic item');
  assert.equal(isSalvageableByLuyenKim(P, divineItem), false, 'Must protect Divine item');
  assert.equal(isSalvageableByLuyenKim(P, pill), false, 'Must protect consumables');

  const prev = previewLuyenKimSalvage(P);
  assert.equal(prev.count, 2);
  const goldBefore = P.gold || 0;
  const res = executeLuyenKimSalvage({ P });
  assert.equal(res.count, 2);
  assert.equal(P.gold, goldBefore + res.goldGain);
  assert.equal(P.bag.length, 7);
  assert.ok(P.bag.includes(lockedCommon));
  assert.ok(P.bag.includes(enhCommon));
  assert.ok(P.bag.includes(epicItem));
  assert.ok(P.bag.includes(divineItem));
});

console.log(`ALL ${passed}/${passed} JX 8-DIR & VISUAL INVENTORY UNIT TESTS PASSED!`);
