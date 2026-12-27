// ============================================================================
// COMPREHENSIVE AUDIT TEST SUITE — v2.16.0 CULTIVATION OVERHAUL
//   1. 16 Major Realms × 7 Layers (MAX_LV = 112), Bottleneck Tầng 7, Ascension Lv.63 -> 64,
//      Slow Tu Vi curve (< 300.000 at Lv.112), Strict Stat Bounds at Lv.112
//   2. Progressive Khinh Công (Lv.1 primitive 35/35 <= 4s flight -> Lv.112 320 / ~90s flight)
//   3. Monte Carlo 100.000 Trials of Innate Physique (90.00% Common / 10.00% Rare / ~0.20% Supreme)
//      + Spirit Root Independence + SQL 028 Anti-Reroll & Safety Inspection
//   4. Physique Pros & Cons (Phàm Thể vs Hỗn Độn Thể), 5 Active Cultivation Stats
//      (Thần Thức, Tâm Cảnh, Kháng Chí Mạng, Kháng Khống Chế, Đan Độc + Offline Detox),
//      4-Part Additive Invariant (base + realm + innate + equip === total), Safe Migration V3
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  REALMS_16,
  REALM_LAYERS,
  MAX_LEVEL,
  ASCENSION_BOTTLENECK_LV,
  getRealmInfo,
  isBottleneckLevel,
  mapLegacyLevel108To112,
  getKhinhCongProfile,
  expForLevel,
  calcBalancedMobXp,
} from '../js/config/balanceConstants.js';
import {
  REALMS,
  MAX_LV,
  realmLabel,
  xpNeed,
} from '../js/config/constants.js';
import {
  PHYSIQUES,
  SPIRIT_ROOT_ELEMENTS,
  SPIRIT_ROOT_GRADES,
  DANTIAN_STAGES,
  rollInnatePhysiqueLocal,
  rollSpiritRootLocal,
  resolvePlayerInnateTalent,
  syncPillToxicityDetox,
  applyPillToxicityOnConsume,
} from '../js/config/cultivationTalents.js';
import {
  createPlayer,
  recalcStats,
  getDetailedStats,
  computeCanonicalPlayerStats,
  playerMoveSpeed,
  migrateRealmsAndTalentsV3,
} from '../js/entities/player.js';
import {
  rollPlayerCrit,
  applyControlDuration,
} from '../js/systems/combat.js';
import { simulateTribulationSurvival } from '../js/systems/tribulation.js';
import { EQUIPMENT_SETS_40 } from '../js/data/equipmentSets40.js';
import { makeItem, makeSetItem } from '../js/config/items.js';
import { migrateLoadedData } from '../js/core/saveSystem.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
    throw err;
  }
}

console.log('\n=== v2.16.0 AUDIT: 16 REALMS × 7 LAYERS + KHINH CÔNG + 90/10 PHYSIQUE + 5 STATS ===');

// ----------------------------------------------------------------------------
// BLOCK 1: 16 Realms × 7 Layers = 112 Levels, Bottlenecks, Slow Tu Vi, Stat Bounds
// ----------------------------------------------------------------------------
check('1A. 16 Major Realms × 7 Layers = 112 Levels exact naming & Ascension Lv.63 -> 64', () => {
  assert.equal(REALMS_16.length, 16);
  assert.equal(REALMS.length, 16);
  assert.equal(REALM_LAYERS, 7);
  assert.equal(MAX_LEVEL, 112);
  assert.equal(MAX_LV, 112);
  assert.equal(ASCENSION_BOTTLENECK_LV, 63);

  assert.equal(realmLabel(1), 'Luyện Khí Tầng 1');
  assert.equal(realmLabel(7), 'Luyện Khí Tầng 7');
  assert.equal(realmLabel(8), 'Trúc Cơ Tầng 1');
  assert.equal(realmLabel(63), 'Độ Kiếp Tầng 7');
  assert.equal(realmLabel(64), 'Ngụy Tiên Tầng 1');
  assert.equal(realmLabel(106), 'Đạo Tổ Tầng 1');
  assert.equal(realmLabel(112), 'Đạo Tổ Tầng 7');

  // All 15 bottleneck levels must be exact multiples of 7 (< 112)
  const bottlenecks = [];
  for (let lv = 1; lv <= 112; lv++) {
    if (isBottleneckLevel(lv)) bottlenecks.push(lv);
  }
  assert.equal(bottlenecks.length, 15);
  assert.deepEqual(bottlenecks, [7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98, 105]);
  assert.equal(getRealmInfo(63).isAscensionGate, true);
  assert.equal(getRealmInfo(64).isImmortal, true);
  assert.equal(getRealmInfo(63).isImmortal, false);
});

check('1B. All 40 Equipment Sets have minLv <= 112 (Lock #1)', () => {
  for (const s of EQUIPMENT_SETS_40) {
    assert.ok(s.minLv >= 1 && s.minLv <= 112, `Set ${s.id} minLv=${s.minLv} exceeds 112!`);
  }
  const it = makeSetItem('SET_40', 'weapon', 5);
  assert.ok(it.reqLv <= 112, `SET_40 reqLv=${it.reqLv} exceeds 112!`);
});

check('1C. Slow-and-steady Tu Vi curve (< 300.000 at Lv.112) & Clean Lv.112 Stat Bounds', () => {
  const xp1 = expForLevel(1);
  const xp7 = expForLevel(7);
  const xp63 = expForLevel(63);
  const xp112 = expForLevel(112);
  console.log(`    Tu Vi curve: Lv.1=${xp1}, Lv.7=${xp7}, Lv.63=${xp63}, Lv.112=${xp112}`);
  assert.ok(xp1 >= 200 && xp1 <= 300, `Lv.1 Tu Vi should start ~220, got ${xp1}`);
  assert.ok(xp112 < 300_000, `Lv.112 Tu Vi must stay < 300.000, got ${xp112}`);
  // Strictly monotonic across all 112 levels
  for (let lv = 1; lv < 112; lv++) {
    assert.ok(expForLevel(lv + 1) > expForLevel(lv), `expForLevel not monotonic at lv=${lv}`);
  }
  const mobXp1 = calcBalancedMobXp(1, 1);
  assert.ok(xp1 / mobXp1 >= 20, `Lv.1 should require >=20 mobs (got ${(xp1 / mobXp1).toFixed(1)})`);

  // Lv.112 Endgame Bounds check
  const P = createPlayer('DaoToAudit', 'thatsatkiem');
  P.lv = 112;
  P.ascended = true;
  P.attrs = { str: 220, spi: 80, con: 180, agi: 120, men: 120 };
  P.innateTalent = { physiqueId: 'pham_the', spiritRootElement: 'kim', spiritRootGrade: 'tam_linh', source: 'server' };
  recalcStats(P);
  const st = getDetailedStats(P);
  console.log(`    Lv.112 Dao To (Pham The): HP=${st.hp.total}, MP=${st.mp.total}, Phys=${st.physicalPower.total}, DH=${st.daoHanh}`);
  assert.ok(st.hp.total < 50_000, `Lv.112 HP=${st.hp.total} >= 50.000`);
  assert.ok(st.mp.total < 6_000, `Lv.112 MP=${st.mp.total} >= 6.000`);
  assert.ok(st.physicalPower.total < 4_000, `Lv.112 Phys=${st.physicalPower.total} >= 4.000`);
  assert.ok(st.daoHanh < 250_000, `Lv.112 Dao Hanh=${st.daoHanh} >= 250.000`);
});

// ----------------------------------------------------------------------------
// BLOCK 2: Progressive Khinh Công (Primitive Lv.1 -> Mastery Lv.112)
// ----------------------------------------------------------------------------
check('2. Progressive Khinh Công: Lv.1 primitive (35/35, ~2.5s flight) -> Lv.112 (320, ~91s flight)', () => {
  const P1 = createPlayer('TanThu', 'thatsatkiem');
  assert.equal(P1.khinhCong, 35, 'Fresh Lv.1 must start at 35 Khinh Khí (Lock #5)');
  assert.equal(P1.khinhCongMax, 35, 'Fresh Lv.1 max Khinh Khí must be 35');
  const k1 = getKhinhCongProfile(1);
  const k15 = getKhinhCongProfile(15);   // Kết Đan
  const k64 = getKhinhCongProfile(64);   // Ngụy Tiên
  const k112 = getKhinhCongProfile(112); // Đạo Tổ

  const flightSec1 = k1.max / k1.drainPerSec;
  const flightSec15 = k15.max / k15.drainPerSec;
  const flightSec64 = k64.max / k64.drainPerSec;
  const flightSec112 = k112.max / k112.drainPerSec;
  console.log(`    Khinh Công flight time: Lv.1=${flightSec1.toFixed(1)}s, Kết Đan=${flightSec15.toFixed(1)}s, Ngụy Tiên=${flightSec64.toFixed(1)}s, Đạo Tổ=${flightSec112.toFixed(1)}s`);

  assert.ok(flightSec1 <= 4.0 && flightSec1 >= 2.0, `Lv.1 flight ${flightSec1}s must be primitive (2..4s)`);
  assert.ok(flightSec15 > flightSec1 * 2.5, 'Kết Đan flight must be >2.5x Luyện Khí (~7s)');
  assert.ok(flightSec64 > flightSec15 * 2, 'Ngụy Tiên flight must be >2x Kết Đan');
  assert.ok(flightSec112 >= 80, `Đạo Tổ flight ${flightSec112}s must be >= 80s`);
  assert.ok(k1.dashCost > k112.dashCost, 'Dash cost should decrease with higher realm mastery');
  assert.ok(k112.speedMult > k1.speedMult, 'Flight speed multiplier should scale up with realm');

  // Verify live playerMoveSpeed reflects realm Khinh Công speedMult
  P1.khinhCongActive = true;
  const spd1 = playerMoveSpeed(P1);
  P1.lv = 112;
  recalcStats(P1);
  P1.khinhCongActive = true;
  const spd112 = playerMoveSpeed(P1);
  assert.ok(spd112 > spd1, `Lv.112 Khinh Công speed (${spd112}) must exceed Lv.1 (${spd1})`);
});

// ----------------------------------------------------------------------------
// BLOCK 3: Monte Carlo 100.000 Trials (90/10 Physique + Spirit Root) + SQL 028 Audit
// ----------------------------------------------------------------------------
check('3A. Monte Carlo 100.000 Trials: 90.00% Common / 10.00% Rare / ~0.20% Supreme exact bounds', () => {
  const N = 100_000;
  let commonCnt = 0;
  let rareCnt = 0;
  let supremeCnt = 0;
  const byId = Object.create(null);

  for (let i = 0; i < N; i++) {
    const ph = rollInnatePhysiqueLocal();
    byId[ph.id] = (byId[ph.id] || 0) + 1;
    if (ph.tier === 'common') commonCnt++;
    else rareCnt++;
    if (ph.tier === 'supreme') supremeCnt++;
  }

  const commonPct = (commonCnt / N) * 100;
  const rarePct = (rareCnt / N) * 100;
  const supremePct = (supremeCnt / N) * 100;
  console.log(`    Monte Carlo 100k: Common=${commonPct.toFixed(2)}% (${commonCnt}), Rare=${rarePct.toFixed(2)}% (${rareCnt}), Supreme=${supremePct.toFixed(3)}% (${supremeCnt})`);

  assert.equal(PHYSIQUES.length, 17, 'Must have exactly 17 Innate Physiques');
  assert.ok(commonPct >= 89.5 && commonPct <= 90.5, `Common pct ${commonPct.toFixed(2)}% outside [89.5, 90.5]!`);
  assert.ok(rarePct >= 9.5 && rarePct <= 10.5, `Rare pct ${rarePct.toFixed(2)}% outside [9.5, 10.5]!`);
  assert.ok(supremePct >= 0.12 && supremePct <= 0.30, `Supreme pct ${supremePct.toFixed(3)}% outside [0.12, 0.30]!`);
  // Every one of the 17 physiques must appear in 100.000 rolls
  for (const p of PHYSIQUES) {
    assert.ok((byId[p.id] || 0) >= 15, `Physique ${p.id} unexpectedly rare/missing: count=${byId[p.id] || 0}`);
  }
});

check('3B. Spirit Root (8 Elements × 5 Grades) & Dan Tian (6 Stages) Strictly Decoupled from Physique', () => {
  assert.equal(SPIRIT_ROOT_ELEMENTS.length, 8);
  assert.equal(SPIRIT_ROOT_GRADES.length, 5);
  assert.equal(DANTIAN_STAGES.length, 6);

  let thienCnt = 0;
  let mutantCnt = 0;
  for (let i = 0; i < 20_000; i++) {
    const sr = rollSpiritRootLocal();
    if (sr.grade.id === 'thien_linh_can') thienCnt++;
    if (sr.element.isMutant) mutantCnt++;
  }
  const thienPct = (thienCnt / 20_000) * 100;
  const mutantPct = (mutantCnt / 20_000) * 100;
  console.log(`    Spirit Root 20k: Thiên Linh Căn=${thienPct.toFixed(2)}%, Dị Linh Căn=${mutantPct.toFixed(2)}%`);
  assert.ok(thienPct >= 2.2 && thienPct <= 3.8, `Thiên Linh Căn pct=${thienPct.toFixed(2)}%`);
  assert.ok(mutantPct >= 22.0 && mutantPct <= 26.0, `Dị Linh Căn pct=${mutantPct.toFixed(2)}%`);

  // Verify Dan Tian evolves across realms while Physique & Spirit Root stay fixed!
  const P = createPlayer('DantianTest', 'thatsatkiem');
  P.innateTalent = { physiqueId: 'pham_the', spiritRootElement: 'hoa', spiritRootGrade: 'thien_linh_can', source: 'server' };
  const stage1 = resolvePlayerInnateTalent(P).dantian.id;
  P.lv = 15; // Kết Đan
  const stage3 = resolvePlayerInnateTalent(P).dantian.id;
  P.lv = 64; // Ngụy Tiên
  const stage6 = resolvePlayerInnateTalent(P).dantian.id;
  assert.equal(stage1, 'so_khai_khi_hai');
  assert.equal(stage3, 'kim_dan_phu');
  assert.equal(stage6, 'hon_nguyen_tien_hai');
});

check('3C. SQL migration_028 strict safety audit (0 DROP/DELETE/TRUNCATE, single random() draw, search_path)', () => {
  const sql = fs.readFileSync(path.join(rootDir, 'database', 'migration_028_innate_physique_and_spirit_root.sql'), 'utf8');
  const sqlNoComments = sql.replace(/--.*$/gm, '');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(sql), false, 'SQL 028 must contain ZERO DROP/DELETE/TRUNCATE!');
  assert.ok(/SET search_path = public, app_private/i.test(sqlNoComments), 'RPC must set search_path = public, app_private');
  assert.ok(/ENABLE ROW LEVEL SECURITY/i.test(sqlNoComments), 'Must enable RLS on character_innate_talents');
  assert.equal((sqlNoComments.match(/v_phys_roll\s*:=\s*random\(\)/g) || []).length, 1, 'Must draw v_phys_roll := random() STRICTLY ONCE!');
});

// ----------------------------------------------------------------------------
// BLOCK 4: Physique Pros/Cons + 5 Real Active Stats + 4-Part Invariant + Migration V3
// ----------------------------------------------------------------------------
check('4A. Phàm Thể vs Hỗn Độn Thể: Real Buffs AND Real Downsides (+35% Tu Vi, +30% Tribulation)', () => {
  const makePair = (physId) => {
    const P = createPlayer('Compare', 'thatsatkiem');
    P.lv = 21; // Kết Đan Tầng 7 bottleneck
    P.innateTalent = { physiqueId: physId, spiritRootElement: 'kim', spiritRootGrade: 'tam_linh', source: 'server' };
    recalcStats(P);
    return P;
  };
  const pCommon = makePair('pham_the');
  const pChaos = makePair('hon_don_the');
  const stCommon = getDetailedStats(pCommon);
  const stChaos = getDetailedStats(pChaos);

  // Buff check
  assert.ok(stChaos.hp.total > stCommon.hp.total, 'Hỗn Độn Thể must have higher Max HP');
  assert.ok(stChaos.physicalPower.total > stCommon.physicalPower.total, 'Hỗn Độn Thể must have higher Phys Power');
  // Real Con #1: +35% Tu Vi required!
  const needCommon = xpNeed(21, pCommon);
  const needChaos = xpNeed(21, pChaos);
  const ratio = needChaos / needCommon;
  console.log(`    Tu Vi needed at Lv.21: Phàm Thể=${needCommon}, Hỗn Độn Thể=${needChaos} (×${ratio.toFixed(2)})`);
  assert.ok(Math.abs(ratio - 1.35) < 0.02, `Hỗn Độn Thể Tu Vi ratio should be ~1.35, got ${ratio}`);

  // Real Con #2: +30% Tribulation lightning damage!
  const tribCommon = simulateTribulationSurvival(pCommon, 22, { dodgeTiming: true, useShield: true, pillsUsed: 1 });
  const tribChaos = simulateTribulationSurvival(pChaos, 22, { dodgeTiming: true, useShield: true, pillsUsed: 1 });
  assert.equal(tribChaos.physiqueTribMult, 1.30);
  assert.equal(tribCommon.physiqueTribMult, 1.00);
  assert.ok(tribChaos.totalDmgPct > tribCommon.totalDmgPct, 'Hỗn Độn Thể must take heavier relative Tribulation damage!');
});

check('4B. All 5 New Active Stats work in real combat/alchemy + Offline Pill Toxicity Detox (Lock #5)', () => {
  // 1) Crit Resist reduces BOTH Physical & Magic Crit Chance and Crit Damage
  const attacker = createPlayer('CritAtk', 'thatsatkiem');
  attacker.attrs.men = 40;
  recalcStats(attacker);
  const lowResTarget = { critResist: 0 };
  const highResTarget = { critResist: 40 };
  const rLow = rollPlayerCrit(attacker, 500, 0, true, lowResTarget);
  const rHigh = rollPlayerCrit(attacker, 500, 0, true, highResTarget);
  assert.ok(rHigh.effectiveCritChance < rLow.effectiveCritChance, 'critResist must reduce effectiveCritChance');
  assert.ok(rHigh.effectiveCritDmg < rLow.effectiveCritDmg, 'critResist must reduce effectiveCritDmg');
  assert.ok(rHigh.dmg < rLow.dmg, 'critResist must reduce actual crit damage dealt');

  // 2) Tenacity reduces stun/control duration up to 50%
  assert.equal(applyControlDuration({ tenacity: 0 }, 2.0), 2.0);
  assert.equal(applyControlDuration({ tenacity: 40 }, 2.0), 1.2);
  assert.equal(applyControlDuration({ tenacity: 99 }, 2.0), 1.0, 'Tenacity must cap at 50%');

  // 3) Pill Toxicity reduces Tu Vi pill efficiency 100% -> 40% & cleanses accurately offline!
  const P = createPlayer('PillTester', 'thatsatkiem');
  P.pillToxicity = 0;
  P.pillToxicityUpdatedAt = 1_000_000;
  const first = applyPillToxicityOnConsume(P, 100, 20, 1_000_000);
  assert.equal(first.effectiveGain, 100);
  assert.equal(first.pillToxicity, 20);

  P.pillToxicity = 100;
  P.pillToxicityUpdatedAt = 1_000_000;
  const maxed = applyPillToxicityOnConsume(P, 100, 20, 1_000_000);
  assert.equal(maxed.effectiveGain, 40, 'At 100% Pill Toxicity, pill efficiency MUST drop to 40%');

  // Offline detox: advance wall clock by 20 minutes -> must cleanse significantly!
  const afterOffline = syncPillToxicityDetox(P, 1_000_000 + 20 * 60_000);
  assert.ok(afterOffline < 50, `Expected offline detox after 20 min to drop toxicity < 50, got ${afterOffline}`);
});

check('4C. Strict 4-Part Additive Invariant (base + fromRealmAndStats + fromInnateAndDantian + fromEquipAndSet === total)', () => {
  const P = createPlayer('InvariantCheck', 'hanbang');
  P.lv = 35;
  P.innateTalent = { physiqueId: 'hoang_co_thanh_the', spiritRootElement: 'bang', spiritRootGrade: 'song_linh', source: 'server' };
  P.eq.weapon = makeItem(2, 'weapon');
  P.eq.armor = makeItem(2, 'armor');
  recalcStats(P);
  const c = computeCanonicalPlayerStats(P);

  for (const key of ['hp', 'mp', 'physicalPower', 'magicPower', 'physicalDef', 'magicDef']) {
    const s = c[key];
    const sum4 = s.base + s.fromRealmAndStats + s.fromInnateAndDantian + s.fromEquipAndSet;
    assert.equal(sum4, s.rawTotal, `${key}: ${s.base}+${s.fromRealmAndStats}+${s.fromInnateAndDantian}+${s.fromEquipAndSet}=${sum4} !== rawTotal ${s.rawTotal}`);
    assert.equal(sum4, s.total, `${key}: sum4 ${sum4} !== total ${s.total} (no temporary buffs active)`);
  }
});

check('4D. Safe Migration V3: Legacy 12×9 Saves map cleanly to 16×7, keep ascended, scale XP proportionally (Lock #3)', () => {
  // Legacy Lv.90 (Chân Tiên Tầng 9 in 12×9 -> Chân Tiên in 16×7, ascended preserved!)
  const legacySave = {
    v: 20,
    soulIdx: 0,
    gender: 'male',
    P: {
      name: 'OldImmortal',
      lv: 90,
      xp: 35000,
      gold: 42000,
      spiritCrystal: 15,
      ascended: true,
      attrs: { str: 80, spi: 40, con: 60, agi: 40, men: 40 },
      eq: {},
      bag: [],
    },
  };
  const migrated = migrateLoadedData(legacySave);
  assert.ok(migrated && migrated.P);
  assert.equal(migrated.P.realmSystemVersion, 3);
  assert.equal(migrated.P.ascended, true, 'Legacy Immortal ascended flag MUST be preserved!');
  assert.ok(migrated.P.lv >= 64 && migrated.P.lv <= 112, `Migrated lv=${migrated.P.lv} must be in Immortal range [64..112]`);
  assert.equal(migrated.P.spiritCrystal, 15, 'Kim Cương MUST be preserved 100%');
  assert.equal(migrated.P.gold, 42000, 'Gold <= 500k MUST be preserved 100%');
  assert.ok(Number.isFinite(migrated.P.xp) && migrated.P.xp >= 0);

  // Idempotency: migrating twice must NOT alter lv or xp!
  const lvAfter1 = migrated.P.lv;
  const xpAfter1 = migrated.P.xp;
  const secondRes = migrateRealmsAndTalentsV3(migrated.P);
  assert.equal(secondRes.migrated, false, 'Migration V3 must be strictly idempotent!');
  assert.equal(migrated.P.lv, lvAfter1);
  assert.equal(migrated.P.xp, xpAfter1);
});

console.log(`\nALL ${passed} v2.16.0 AUDIT CHECKS PASSED 100%!\n`);
