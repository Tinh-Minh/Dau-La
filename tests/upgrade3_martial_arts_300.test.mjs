import assert from 'node:assert/strict';
import { FACTIONS } from '../js/config/factions.js';
import { WEAPON_TYPES, WEAPON_TYPE_META, makeItem, getEquippedWeaponType, inferWeaponTypeFromItem } from '../js/config/items.js';
import {
  WORLD_MANUALS_300,
  WORLD_MANUALS_300_BY_ID,
  WORLD_MANUAL_RARITIES,
  getAllWorldManuals,
  getWorldManuals300Stats,
} from '../js/data/worldManuals300.js';
import { MANUALS_300 } from '../js/config/manuals300.js';
import { DIVINE_MANUALS_50 } from '../js/config/divineManuals50.js';
import {
  MANUAL_DROP_RATES,
  rollRandomWorldManual,
  grantRandomWorldManualDrop,
} from '../js/systems/manualDropPool.js';
import {
  ensureSkillLoadout,
  isFactionExclusiveSkill,
  checkSkillWeaponRequirement,
  learnSkill,
  equipSkillToSlot,
  getEquippedSkill,
} from '../js/systems/skillLoadout.js';
import { castSkill } from '../js/systems/combat.js';
import { createPlayer, recalcStats } from '../js/entities/player.js';
import { migrateLoadedData } from '../js/core/saveSystem.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

// ---------------------------------------------------------------------------
// 1. EXACT 300 NEW WORLD MANUALS: COUNTS, UNIQUENESS, WEAPON TYPES & TIER SCALING
// ---------------------------------------------------------------------------
test('WORLD_MANUALS_300 has exactly 300 unique manuals with exact rarity distribution 177/45/39/24/15', () => {
  assert.equal(WORLD_MANUALS_300.length, 300, 'Must have exactly 300 new World Manuals');
  const summary = getWorldManuals300Stats();
  assert.equal(summary.total, 300);
  assert.deepEqual(summary.byRarity, {
    common: 177,
    rare: 45,
    high: 39,
    epic: 24,
    divine: 15,
  });

  const ids = new Set();
  const names = new Set();
  for (const m of WORLD_MANUALS_300) {
    assert.ok(m.id && typeof m.id === 'string', 'Manual must have string id');
    assert.ok(!ids.has(m.id), `Duplicate ID in WORLD_MANUALS_300: ${m.id}`);
    ids.add(m.id);

    assert.ok(m.name && typeof m.name === 'string', 'Manual must have string name');
    assert.ok(!names.has(m.name), `Duplicate name in WORLD_MANUALS_300: ${m.name}`);
    names.add(m.name);

    assert.equal(m.manualCategory, 'world');
    assert.equal(m.isWorldManual, true);
    assert.ok(WEAPON_TYPES.includes(m.weaponType), `Invalid weaponType ${m.weaponType} on ${m.id}`);
    assert.ok(m.weaponLabel && m.weaponLabel.length > 0, `Missing weaponLabel on ${m.id}`);
    assert.ok(WORLD_MANUAL_RARITIES[m.rarity], `Invalid rarity ${m.rarity} on ${m.id}`);
    assert.ok(m.desc && m.desc.length >= 10, `Missing desc on ${m.id}`);
    assert.ok(m.specialSkill && m.specialSkill.name, `Missing specialSkill on ${m.id}`);
    assert.ok(m.passiveBonus && m.passiveBonus.atk > 0, `Missing passiveBonus on ${m.id}`);
  }

  const allWorld = getAllWorldManuals();
  // Zero ID collisions with legacy MANUALS_300 and DIVINE_MANUALS_50, and 100% retro-tagged
  for (const legacy of [...MANUALS_300, ...DIVINE_MANUALS_50]) {
    assert.ok(!WORLD_MANUALS_300_BY_ID[legacy.id], `ID collision with legacy manual: ${legacy.id}`);
    assert.ok(WEAPON_TYPES.includes(legacy.weaponType), `Legacy world manual ${legacy.id} missing canonical weaponType`);
    assert.equal(legacy.manualCategory, 'world', `Legacy world manual ${legacy.id} missing manualCategory='world'`);
  }

  assert.equal(allWorld.length, 300 + MANUALS_300.length + DIVINE_MANUALS_50.length);

  // All 7 weapon types covered with > 0 manuals
  for (const wt of WEAPON_TYPES) {
    assert.ok((summary.byWeapon[wt] || 0) > 0, `Weapon type ${wt} must have > 0 manuals in WORLD_MANUALS_300`);
  }
  console.log('  [ByWeapon]', JSON.stringify(summary.byWeapon));
});

test('WORLD_MANUALS_300 strictly scales power across rarities (common < rare < high < epic < divine)', () => {
  const tiers = ['common', 'rare', 'high', 'epic', 'divine'];
  const avgActiveD = {};
  const avgPassiveScore = {};
  for (const r of tiers) {
    const items = WORLD_MANUALS_300.filter((m) => m.rarity === r);
    assert.ok(items.length > 0, `Rarity ${r} must have manuals`);
    avgActiveD[r] = items.reduce((s, m) => s + Number(m.d || 0), 0) / items.length;
    avgPassiveScore[r] = items.reduce((s, m) => {
      const b = m.passiveBonus || {};
      return s + (b.atk || 0) + (b.skillAtk || 0) + (b.hp || 0) / 10 + (b.def || 0);
    }, 0) / items.length;
    console.log(`  [Tier ${r.padEnd(6)}] count=${String(items.length).padStart(3)} avgDmgMult=${avgActiveD[r].toFixed(2)} avgPassiveScore=${avgPassiveScore[r].toFixed(1)}`);
  }
  for (let i = 0; i < tiers.length - 1; i++) {
    assert.ok(
      avgActiveD[tiers[i]] < avgActiveD[tiers[i + 1]],
      `Expected active dmg ${tiers[i]}(${avgActiveD[tiers[i]].toFixed(2)}) < ${tiers[i + 1]}(${avgActiveD[tiers[i + 1]].toFixed(2)})`
    );
    assert.ok(
      avgPassiveScore[tiers[i]] < avgPassiveScore[tiers[i + 1]],
      `Expected passive score ${tiers[i]}(${avgPassiveScore[tiers[i]].toFixed(1)}) < ${tiers[i + 1]}(${avgPassiveScore[tiers[i + 1]].toFixed(1)})`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. MONTE CARLO 20,000 DROP DISTRIBUTION TEST (59% / 15% / 13% / 8% / 5%)
// ---------------------------------------------------------------------------
test('Monte Carlo 20,000 world manual drops converge within ±1.2% of 59/15/13/8/5%', () => {
  let seed = 0x20261860;
  const rng = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const N = 20000;
  const counts = { common: 0, rare: 0, high: 0, epic: 0, divine: 0 };
  const weaponCounts = {};
  for (let i = 0; i < N; i++) {
    const res = rollRandomWorldManual({ rng, pool: 'new300' });
    const m = res && res.manual;
    assert.ok(m && WORLD_MANUALS_300_BY_ID[m.id], 'Rolled manual must be from WORLD_MANUALS_300');
    counts[res.rarity]++;
    weaponCounts[m.weaponType] = (weaponCounts[m.weaponType] || 0) + 1;
  }

  for (const { rarity, weight } of MANUAL_DROP_RATES) {
    const actualPct = (counts[rarity] / N) * 100;
    const expectedPct = weight * 100;
    const diff = Math.abs(actualPct - expectedPct);
    console.log(`  [MonteCarlo] ${rarity.padEnd(6)}: ${counts[rarity]}/${N} = ${actualPct.toFixed(2)}% (target ${expectedPct.toFixed(1)}%, diff ${diff.toFixed(2)}%)`);
    assert.ok(diff <= 1.2, `Rarity ${rarity} drifted too far: ${actualPct.toFixed(2)}% vs ${expectedPct}%`);
  }
  for (const wt of WEAPON_TYPES) {
    assert.ok((weaponCounts[wt] || 0) > 100, `Expected weapon ${wt} to drop regularly in 20,000 trials`);
  }
});

// ---------------------------------------------------------------------------
// 3. CLASS-EXCLUSIVITY LOCK (100% BLOCK CROSS-FACTION LEARNING/EQUIPPING/CASTING)
// ---------------------------------------------------------------------------
test('Cross-faction Martial Arts learning, equipping & casting are 100% blocked', () => {
  const facA = FACTIONS[0];
  const facB = FACTIONS[1];
  assert.notEqual(facA.id, facB.id);

  const P = createPlayer('KiemTuTest');
  P.gold = 99999;
  ensureSkillLoadout(P, facA);

  const ownSkill = facA.sk[0];
  const foreignActive = facB.sk[0];
  const foreignPassive = facB.passives[0];

  assert.equal(isFactionExclusiveSkill(ownSkill.id), true);
  assert.equal(isFactionExclusiveSkill(foreignActive.id), true);
  assert.equal(isFactionExclusiveSkill(foreignPassive.id), true);
  assert.equal(isFactionExclusiveSkill(WORLD_MANUALS_300[0]), false);

  // Attempt to learn Class B active & passive as Class A -> BLOCKED
  const resLearnA = learnSkill(P, foreignActive.id, facA, { forceConfirm: true });
  assert.equal(resLearnA.ok, false);
  assert.equal(resLearnA.code, 'CROSS_FACTION_FORBIDDEN');
  assert.ok(!P.learnedSkills.includes(foreignActive.id));

  const resLearnP = learnSkill(P, foreignPassive.id, facA, { forceConfirm: true });
  assert.equal(resLearnP.ok, false);
  assert.equal(resLearnP.code, 'CROSS_FACTION_FORBIDDEN');
  assert.ok(!P.learnedSkills.includes(foreignPassive.id));

  // Attempt to force-equip Class B active -> BLOCKED
  const resEq = equipSkillToSlot(P, foreignActive.id, 5, facA);
  assert.equal(resEq.ok, false);
  assert.equal(resEq.code, 'CROSS_FACTION_FORBIDDEN');

  // Even if tampered directly into equippedSkills, castSkill MUST reject it!
  P.equippedSkills[5] = foreignActive.id;
  const mockG = {
    P,
    sp: facA,
    E: [],
    B: [],
    FX: [],
    mouseWorld: { valid: false, x: P.x + 120, y: P.y },
    say: () => {},
    shoot: () => {},
    onEnemyKilled: () => {},
  };
  const castRes = castSkill(mockG, 5);
  assert.equal(castRes.ok, false);
  assert.equal(castRes.code, 'CROSS_FACTION_FORBIDDEN');
});

test('Legacy save migration cleanly strips cross-faction exclusive skills & refunds Linh Thach', () => {
  const facA = FACTIONS[0];
  const facB = FACTIONS[1];
  const worldManual = WORLD_MANUALS_300[0];

  const legacyPlayer = createPlayer('OldSaveHero');
  legacyPlayer.gold = 500;
  ensureSkillLoadout(legacyPlayer, facA);
  legacyPlayer.learnedSkills.push(facB.sk[0].id, facB.passives[0].id, worldManual.id);
  legacyPlayer.equippedSkills[5] = facB.sk[0].id;

  const saveBlob = {
    v: 20,
    soulIdx: 0,
    gender: 'male',
    appearanceIdx: -1,
    P: legacyPlayer,
    activeSlot: 0,
    slots: [
      {
        soulIdx: 0,
        gender: 'male',
        appearanceIdx: -1,
        P: legacyPlayer,
      },
      null,
      null,
    ],
  };

  const migrated = migrateLoadedData(saveBlob);
  assert.ok(migrated && migrated.P, 'Migrated save must remain valid');
  assert.ok(!migrated.P.learnedSkills.includes(facB.sk[0].id), 'Foreign active skill must be stripped');
  assert.ok(!migrated.P.learnedSkills.includes(facB.passives[0].id), 'Foreign passive skill must be stripped');
  assert.notEqual(migrated.P.equippedSkills[5], facB.sk[0].id, 'Foreign equipped skill must be unequipped');
  assert.ok(migrated.P.learnedSkills.includes(worldManual.id), 'Valid World Manual must be preserved');
  assert.equal(migrated.P.gold, 500 + 2 * 150, 'Must refund 150 LT per stripped cross-faction skill');
  assert.ok(migrated.P._crossFactionCleanupNotice && migrated.P._crossFactionCleanupNotice.includes('300'), 'Must attach refund notice');
});

// ---------------------------------------------------------------------------
// 4. WEAPON-TYPE CASTING CONSTRAINT (HOLD MATCHING WEAPON TO CAST WORLD MANUAL)
// ---------------------------------------------------------------------------
test('World Manual casting is blocked without matching weapon and succeeds after equipping matching weapon', () => {
  const facA = FACTIONS[0];
  const P = createPlayer('WeaponGateHero');
  P.lv = 30;
  P.gold = 50000;
  P.mp = 999;
  P.mmp = 999;
  ensureSkillLoadout(P, facA);
  recalcStats(P);

  // Pick a bow_dart World Manual from WORLD_MANUALS_300
  const bowManual = WORLD_MANUALS_300.find((m) => m.weaponType === 'bow_dart');
  assert.ok(bowManual, 'Must find a bow_dart manual in WORLD_MANUALS_300');

  // Any class CAN learn & equip World Manuals
  P.ownedManuals.push(bowManual.id);
  const learnRes = learnSkill(P, bowManual.id, facA, { forceConfirm: true });
  assert.equal(learnRes.ok, true, `Any class should be able to learn World Manual: ${learnRes.error}`);
  const eqRes = equipSkillToSlot(P, bowManual.id, 5, facA);
  assert.equal(eqRes.ok, true, 'Should equip World Manual to slot 6');
  assert.equal(getEquippedSkill(P, facA, 5)?.id, bowManual.id);

  // Target enemy within range
  const target = {
    id: 'dummy_mob',
    x: P.x + 120,
    y: P.y,
    hp: 5000,
    mhp: 5000,
    dead: 0,
    hostile: true,
    r: 18,
  };
  let lastToast = '';
  const mockG = {
    P,
    sp: facA,
    E: [target],
    B: [],
    FX: [],
    mouseWorld: { valid: true, x: target.x, y: target.y },
    say: (msg) => { lastToast = msg; },
    shoot: (x, y, a, v, d, own, c, r, lv, slow, extra) => {
      mockG.B.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, own, c, r, lv, slow, ...extra });
    },
    hurtEnemy: (e, dmg) => { e.hp = Math.max(0, e.hp - dmg); },
    onEnemyKilled: () => {},
  };

  // Case A: NO weapon equipped -> BLOCKED (WRONG_WEAPON), 0 MP spent, 0 CD
  P.eq.weapon = null;
  assert.equal(getEquippedWeaponType(P), null);
  const chkNone = checkSkillWeaponRequirement(P, bowManual);
  assert.equal(chkNone.ok, false);
  const mpBeforeNone = P.mp;
  const castNone = castSkill(mockG, 5);
  assert.equal(castNone.ok, false);
  assert.equal(castNone.code, 'WRONG_WEAPON');
  assert.equal(P.mp, mpBeforeNone, 'Blocked cast must NOT spend MP');
  assert.equal(P.cd[5], 0, 'Blocked cast must NOT trigger cooldown');
  assert.ok(lastToast.includes(WEAPON_TYPE_META.bow_dart.label), `Toast should mention required weapon: ${lastToast}`);

  // Case B: Wrong weapon equipped (sword instead of bow_dart) -> BLOCKED
  P.eq.weapon = makeItem(2, 'weapon', 'sword');
  assert.equal(getEquippedWeaponType(P), 'sword');
  assert.equal(inferWeaponTypeFromItem(P.eq.weapon), 'sword');
  const castWrong = castSkill(mockG, 5);
  assert.equal(castWrong.ok, false);
  assert.equal(castWrong.code, 'WRONG_WEAPON');
  assert.equal(P.mp, mpBeforeNone);
  assert.equal(P.cd[5], 0);

  // Case C: Equip matching bow_dart weapon -> SUCCEEDS!
  P.eq.weapon = makeItem(2, 'weapon', 'bow_dart');
  assert.equal(getEquippedWeaponType(P), 'bow_dart');
  const castOk = castSkill(mockG, 5);
  assert.equal(castOk.ok, true, `Expected cast to succeed with matching bow_dart weapon, got ${JSON.stringify(castOk)}`);
  assert.ok(P.mp < mpBeforeNone, 'Successful cast must spend MP');
  assert.ok(P.cd[5] > 0, 'Successful cast must start cooldown');
  assert.ok(target.hp < 5000 || mockG.B.length > 0, 'Successful cast must deal damage or fire projectile');
});

test('grantRandomWorldManualDrop grants manual, avoids duplicate spam, and emits broadcast on divine', () => {
  const P = createPlayer('DropTester');
  P.ownedManuals = [];
  let said = '';
  let broadcasted = '';
  const mockG = {
    P,
    say: (m) => { said = m; },
    broadcastSystem: (m) => { broadcasted = m; },
    autoSave: () => {},
  };
  // Force dropChance check pass (0.01) then rarity roll divine (0.99 > 0.95) then weapon roll (0.5)
  const seq = [0.01, 0.99, 0.5, 0.5];
  let idx = 0;
  const dropped = grantRandomWorldManualDrop(mockG, 'Hạ Boss', 1.0, () => seq[idx++ % seq.length]);
  assert.ok(dropped && dropped.rarity === 'divine' && dropped.manual, `Should drop a divine World Manual, got ${JSON.stringify(dropped)}`);
  assert.ok(P.ownedManuals.includes(dropped.manual.id), 'Dropped manual must be added to ownedManuals');
  assert.ok(said.includes(dropped.manual.n), 'Toast should announce dropped manual name');
  assert.ok(broadcasted.includes(dropped.manual.n), 'Divine manual drop should trigger system broadcast');
});

console.log(`\nALL ${passed} UPGRADE 3 MARTIAL ARTS & 300 WORLD MANUALS TESTS PASSED!`);
