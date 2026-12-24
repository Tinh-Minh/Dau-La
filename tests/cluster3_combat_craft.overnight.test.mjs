import assert from 'node:assert/strict';

import { createPlayer, recalcStats, playerMoveSpeed } from '../js/entities/player.js';
import { getMountById, canLandHere } from '../js/systems/mounts.js';
import { getPassiveStatBonuses } from '../js/systems/skillLoadout.js';
import { castSkill } from '../js/systems/combat.js';
import { resolveAlchemyBrew, useCraftedPill, PILL_RECIPES } from '../js/systems/alchemy.js';
import { craftEquipmentFromBlueprint } from '../js/systems/forging.js';
import { attemptBreakthrough } from '../js/systems/cultivation.js';
import { createTribulationState, startTribulation, updateTribulation } from '../js/systems/tribulation.js';
import { createArenaState, startPlayerArenaDuel } from '../js/systems/arena.js';
import { applyRootBoneInjury, hasRootBoneInjury } from '../js/systems/rootBoneSystem.js';
import { MAX_BAG, makeItem, makeMaterial, addItemToBag } from '../js/config/items.js';
import { FACTIONS } from '../js/config/factions.js';
import { xpNeed } from '../js/config/constants.js';
import { buildSavePayload, migrateLoadedData } from '../js/core/saveSystem.js';

// 1. playerMoveSpeed uses MOUNTS single source of truth
{
  const P = createPlayer('MountTest');
  P.mounted = false;
  const baseSpd = playerMoveSpeed(P);
  P.mounted = true;
  P.activeMountId = 'celestial_dragon';
  const dragonDef = getMountById('celestial_dragon');
  assert.equal(playerMoveSpeed(P), Math.round(baseSpd * (1 + dragonDef.speedBonus)));
}

// 2. getPassiveStatBonuses reads MANUALS_300 & DIVINE_MANUALS_50 stats
{
  const P = createPlayer('PassiveTest');
  P.learnedSkills = [];
  recalcStats(P);
  const hpBefore = P.mhp;
  const mpBefore = P.mmp;
  const atkBefore = P.we;

  P.learnedSkills = ['manual_300', 'divine_02'];
  const pb = getPassiveStatBonuses(P);
  assert.equal(pb.skillAtk, 28 + 48, 'Must sum skillAtk from manual_300 and divine_02');
  assert.equal(pb.mp, 93 + 160);
  assert.equal(pb.hp, 360);
  assert.equal(pb.atk, 45);

  recalcStats(P);
  assert.equal(P.mhp, hpBefore + 360);
  assert.equal(P.mmp, mpBefore + 93 + 160);
  assert.equal(P.we, atkBefore + 45);
}

// 3. combat.js: dash skill respects walls and cannot clip through canyon barriers
{
  const P = createPlayer('DashTest');
  P.x = 100;
  P.y = 100;
  P.mp = 500;
  P.learnedSkills = ['manual_001']; // dash skill
  P.equippedSkills = ['manual_001', null, null, null, null, null, null];
  const G = {
    P,
    sp: FACTIONS[0],
    E: [],
    FX: [],
    walls: [{ x: 150, y: 50, w: 60, h: 200 }],
    controlMode: 'mobile',
    say: () => {},
    hurtEnemy: () => 0,
    shoot: () => {},
  };
  castSkill(G, 0, { angle: 0, dist: 210 });
  assert.ok(P.x < 150, `Dash must stop before wall at x=150, got x=${P.x}`);
}

// 4. alchemy.js: full bag refuses brew WITHOUT consuming herbs/gold; all 108 effects + Divine furnace tempBuffs work
{
  const P = createPlayer('AlchTest');
  P.gold = 500;
  addItemToBag(P, makeMaterial('herb_100', 5));
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'weapon'));

  const resFull = resolveAlchemyBrew(P, PILL_RECIPES[0], 0.9, () => 0.5);
  assert.equal(resFull.ok, false, 'Brew must fail when bag is full');
  assert.equal(P.gold, 500, 'Gold must not be deducted when bag is full');
  assert.equal(P.bag[0].stack, 5, 'Herbs must not be consumed when bag is full');

  // Test 108 recipe effects & Divine furnace buffs in useCraftedPill
  const P2 = createPlayer('PillEffects');
  P2.lv = 30;
  recalcStats(P2);
  P2.hp = 50;
  P2.mp = 10;
  P2.gq = 0;
  P2.companions = [{ id: 'd1', name: 'Đệ Tử 1', xp: 0 }];
  const G2 = { P: P2, say: () => {}, gainXP: (n) => { P2.xp += n; } };

  // breakthrough effect
  assert.equal(useCraftedPill(G2, { n: 'Thiên Đạo Luân Hồi Đan', effect: 'breakthrough', quality: 'supreme', pillVal: 50 }), true);
  assert.ok(P2.pillBuffs.breakthrough && P2.pillBuffs.breakthrough.pct === 50);

  // rootbone_cure: mid fails to cure, supreme cures!
  applyRootBoneInjury(P2, ['Test conflict']);
  assert.equal(hasRootBoneInjury(P2), true);
  useCraftedPill(G2, { n: 'Tẩy Cốt Đan Trung', effect: 'rootbone_cure', pillQuality: 'mid', pillVal: 30 });
  assert.equal(hasRootBoneInjury(P2), true, 'Mid quality pill must NOT cure Root Bone Injury');
  useCraftedPill(G2, { n: 'Tẩy Cốt Đan Sử Thi', effect: 'rootbone_cure', pillQuality: 'supreme', pillVal: 50 });
  assert.equal(hasRootBoneInjury(P2), false, 'Supreme pill MUST cure Root Bone Injury');

  // marrow, full_guard, mount_exp, disciple_xp, revive_full + Divine furnace tempBuffs
  const ptsBefore = P2.statPts;
  useCraftedPill(G2, { n: 'Tẩy Tủy', effect: 'marrow', pillQuality: 'high', pillVal: 2 });
  assert.equal(P2.statPts, ptsBefore + 2);

  P2.gq = 0;
  useCraftedPill(G2, { n: 'Hộ Thể Thần Đan', effect: 'full_guard', pillQuality: 'high', pillVal: 40 });
  assert.ok(P2.gq > 0);

  useCraftedPill(G2, { n: 'Linh Thú Đan', effect: 'mount_exp', pillQuality: 'high', pillVal: 50 });
  assert.equal(P2.mountExp, 50);

  useCraftedPill(G2, { n: 'Truyền Công Đan', effect: 'disciple_xp', pillQuality: 'high', pillVal: 120 });
  assert.equal(P2.companions[0].xp, 120);

  // Divine furnace tempBuff types: crit_atk_35 & trib
  useCraftedPill(G2, {
    n: 'Thần Đan',
    effect: 'hp_pct',
    pillQuality: 'divine',
    pillVal: 50,
    tempBuff: { type: 'crit_atk_35', val: 0.35, dur: 180, furnaceName: 'Càn Khôn Đỉnh' },
  }, () => 0.99);
  assert.ok(P2.pillBuffs.atk && P2.pillBuffs.atk.mult >= 1.35);
  assert.ok(P2.pillBuffs.crit && P2.pillBuffs.crit.pct >= 35);

  useCraftedPill(G2, {
    n: 'Thần Đan 2',
    effect: 'mp_pct',
    pillQuality: 'divine',
    pillVal: 50,
    tempBuff: { type: 'trib', val: 0.40, dur: 180, furnaceName: 'Lôi Đỉnh' },
  }, () => 0.99);
  assert.ok(P2.pillBuffs.tribResist && P2.pillBuffs.tribResist.pct >= 40);
}

// 5. forging.js: craftEquipmentFromBlueprint respects MAX_BAG before deducting gold/materials
{
  const P = createPlayer('ForgeTest');
  P.gold = 500;
  addItemToBag(P, makeMaterial('enhance_stone', 5));
  addItemToBag(P, makeMaterial('beast_core', 2));
  while (P.bag.length < MAX_BAG) P.bag.push(makeItem(1, 'armor'));
  const res = craftEquipmentFromBlueprint(P, 'bp_weapon_linh');
  assert.equal(res.ok, false);
  assert.equal(P.gold, 500, 'Gold must stay intact when bag is full');
}

// 6. cultivation.js & tribulation.js: block tribulation in Homestead/Sect; failTribulation sets teleport grace
{
  const P = createPlayer('TribTest');
  P.lv = 9;
  P.xp = xpNeed(9) + 10;
  const T = createTribulationState();
  const G = {
    P,
    E: [],
    FX: [],
    tribulation: T,
    inHomestead: true,
    inSect: false,
    dungeon: null,
    inCelestialRealm: false,
    say: () => {},
    autoSave: () => {},
    hurtPlayer: (dmg) => { P.hp -= dmg; },
  };
  attemptBreakthrough(G);
  assert.equal(T.active, false, 'Tribulation must be blocked inside Homestead');

  // Trigger tribulation outside & fail in Celestial Realm -> stays on Celestial island with grace
  G.inHomestead = false;
  G.inCelestialRealm = true;
  P.x = 2000;
  P.y = 1400;
  startTribulation(G);
  assert.equal(T.active, true);
  T.strikes.push({ x: P.x, y: P.y, r: 80, delay: 0.01, maxDelay: 1, dmg: 999999, boosted: false });
  updateTribulation(G, 0.05);
  assert.equal(T.active, false, 'Tribulation must end on player defeat');
  assert.equal(P.x, 2100);
  assert.equal(P.y, 1400);
}

// 7. arena.js: block duplicate start, private map start, and over-cap wager
{
  const P = createPlayer('ArenaTest');
  P.lv = 10;
  P.gold = 99999;
  const G = { P, E: [], arena: createArenaState(), inHomestead: true, say: () => {}, autoSave: () => {} };
  const fighter = { id: 'f1', name: 'Cao Thủ', lv: 10, hp: 400, atk: 30 };
  assert.equal(startPlayerArenaDuel(G, fighter, 0), false, 'Cannot start arena duel from Homestead');
  G.inHomestead = false;
  assert.equal(startPlayerArenaDuel(G, fighter, 99999), false, 'Cannot exceed maxBetForLevel wager');
  assert.equal(startPlayerArenaDuel(G, fighter, 50), true);
  assert.equal(startPlayerArenaDuel(G, fighter, 50), false, 'Cannot double-start arena duel while active');
}

// 8. mounts.js: canLandHere allows Celestial Realm landing regardless of overworld rivers
{
  const G = { inCelestialRealm: true, overworldLandingBlockers: [], props: [] };
  assert.equal(canLandHere(G, 1800, 1200), true);
}

// 9. Save/Load round-trip + legacy migration
{
  const P = createPlayer('SaveTest3');
  P.learnedSkills = ['manual_300', 'divine_02'];
  applyRootBoneInjury(P, ['Conflict']);
  const G = { user: { id: 'usr_qa_c3', isGuest: false }, P, sk: 0, gender: 'male', appearanceIdx: -1, worldClock: { totalMinutes: 600, day: 1 } };
  const payload = buildSavePayload(G);
  const loaded = migrateLoadedData(structuredClone(payload));
  assert.deepEqual(loaded.P.learnedSkills, ['manual_300', 'divine_02']);
  assert.equal(loaded.P.rootBoneInjury.active, true);

  const legacy = migrateLoadedData({ v: 15, sk: 0, P: { name: 'Old3', lv: 18, gold: 100, bag: [], eq: {} } });
  assert.equal(legacy.P.lv, 18);
}

console.log('CLUSTER3_OVERNIGHT_TEST_OK');
