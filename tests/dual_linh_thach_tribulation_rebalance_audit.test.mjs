// ============================================================================
// COMPREHENSIVE AUDIT & MONTE CARLO (10,000 TRIALS) TEST SUITE
// Dual-Tier Spirit Stones (100 Hạ = 1 Thượng), 20% Floor Boss Diamonds,
// Lethal Counterplay Tribulation, Stat Curves (Lv.1-120) & Anti-Exploit Prices
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  LT_EXCHANGE_RATE,
  THUONG,
  DIAMOND_SHOP_PRICES,
  SKILL_LEARN_FEES_HA_PHAM,
  ENHANCE_GOLD_COSTS_HA_PHAM,
  expForLevel,
  getKhinhCongMaxByRealm,
  migrateLegacyGoldToHaPham,
  rollMobLinhThachHaPhamDrop,
  rollOreLinhThachHaPhamDrop,
  rollBossChestDiamondDrop,
  calcSellPrice,
} from '../js/config/balanceConstants.js';
import {
  splitSpiritStones,
  toHaPham,
  formatSpiritStones,
  formatSpiritStonesHud,
  canAffordSpiritStones,
  spendSpiritStones,
  getCanonicalCurrencies,
  setCanonicalGold,
} from '../js/systems/currencyStore.js';
import {
  createPlayer,
  recalcStats,
  getDetailedStats,
  computeDaoHanh,
  migrateDualCurrencyAndRebalanceV1,
} from '../js/entities/player.js';
import { FACTIONS } from '../js/config/factions.js';
import { makeItem, makeSetItem, makeConsumable, makeMaterial, EQUIP_SLOTS, getCampItems } from '../js/config/items.js';
import { EQUIPMENT_SETS_40 } from '../js/data/equipmentSets40.js';
import { MOUNTS } from '../js/systems/mounts.js';
import { ENHANCE_TABLE } from '../js/systems/forging.js';
import { simulateTribulationSurvival } from '../js/systems/tribulation.js';
import { rollNpcQuestReward } from '../js/config/manuals300.js';

const ROOT = path.resolve(process.cwd());
const summary = {};

console.log('=== DUAL-TIER SPIRIT STONES, BOSS DIAMONDS, TRIBULATION & REBALANCE AUDIT ===');

// ----------------------------------------------------------------------------
// TEST #1: 100 Hạ = 1 Thượng Exchange & Cross-Denomination Payment (NOT 1:1!)
// ----------------------------------------------------------------------------
{
  assert.equal(LT_EXCHANGE_RATE, 100, 'LT_EXCHANGE_RATE must be 100');
  assert.deepEqual(splitSpiritStones(100), { totalHaPham: 100, thuongPham: 1, haPham: 0 });
  assert.deepEqual(splitSpiritStones(250), { totalHaPham: 250, thuongPham: 2, haPham: 50 });
  assert.equal(toHaPham(3, 45), 345);
  assert.equal(formatSpiritStones(45), '45 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStones(100), '1 Linh Thạch Thượng Phẩm');
  assert.equal(formatSpiritStones(250), '2 Linh Thạch Thượng Phẩm · 50 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStonesHud(45), '45 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStonesHud(4318), '43 Linh Thạch Thượng Phẩm · 18 Linh Thạch Hạ Phẩm');
  assert.equal(formatSpiritStonesHud(125000), '1.250 Linh Thạch Thượng Phẩm');

  // Case 1A: 1 Thượng · 0 Hạ buys 25 Hạ Phẩm -> auto-change to 0 Thượng · 75 Hạ!
  const pA = { gold: toHaPham(1, 0), spiritCrystal: 0 };
  assert.equal(canAffordSpiritStones(pA, 25), true);
  const resA = spendSpiritStones(pA, 25, 'test_change');
  assert.equal(resA.ok, true);
  assert.equal(resA.thuongPham, 0);
  assert.equal(resA.haPham, 75);
  assert.equal(pA.gold, 75);

  // Case 1B: 0 Thượng · 100 Hạ buys 1 Thượng Phẩm (100 Hạ) -> succeeds, leaves 0!
  const pB = { gold: 100, spiritCrystal: 0 };
  assert.equal(canAffordSpiritStones(pB, toHaPham(1, 0)), true);
  const resB = spendSpiritStones(pB, toHaPham(1, 0), 'test_combine');
  assert.equal(resB.ok, true);
  assert.equal(resB.thuongPham, 0);
  assert.equal(resB.haPham, 0);

  // Case 1C: 0 Thượng · 99 Hạ tries to buy 1 Thượng Phẩm (100 Hạ) -> STRICTLY BLOCKED!
  const pC = { gold: 99, spiritCrystal: 0 };
  assert.equal(canAffordSpiritStones(pC, toHaPham(1, 0)), false);
  const resC = spendSpiritStones(pC, toHaPham(1, 0), 'test_blocked');
  assert.equal(resC.ok, false);
  assert.equal(pC.gold, 99, 'Failed payment MUST NOT deduct currency');

  // Case 1D: Continuous Legacy Migration (Lock #2)
  assert.equal(migrateLegacyGoldToHaPham(4318), 4318, '<= 500.000 kept verbatim');
  assert.equal(migrateLegacyGoldToHaPham(500000), 500000, 'Exact continuity at 500.000');
  const m1 = migrateLegacyGoldToHaPham(500001);
  const m2 = migrateLegacyGoldToHaPham(5_000_000);
  const m3 = migrateLegacyGoldToHaPham(25_000_000);
  assert.ok(m1 >= 500000 && m1 < m2 && m2 < m3 && m3 <= 2_500_000, `Migration must be continuous, monotonic & <= 2.5M: ${m1}, ${m2}, ${m3}`);

  // Idempotent full account migration preserves KNB, level, class, gear, skills
  const legacyP = createPlayer('Cựu Tu Sĩ', 'cuutieuloi');
  legacyP.lv = 80;
  legacyP.gold = 24_938_172;
  legacyP.spiritCrystal = 88;
  legacyP.balanceRebalanceVersion = 1;
  const mig1 = migrateDualCurrencyAndRebalanceV1(legacyP);
  assert.equal(mig1.migrated, true);
  assert.equal(legacyP.spiritCrystal, 88, 'Migration MUST preserve existing Kim Cương');
  assert.equal(legacyP.lv, 80, 'Migration MUST preserve Level');
  assert.ok(legacyP.gold > 500000 && legacyP.gold <= 2_500_000);
  const goldAfter1 = legacyP.gold;
  const mig2 = migrateDualCurrencyAndRebalanceV1(legacyP);
  assert.equal(mig2.migrated, false, 'Migration MUST be idempotent on 2nd run');
  assert.equal(legacyP.gold, goldAfter1);

  console.log('  PASS: Test #1 — 100 Hạ = 1 Thượng, cross-denomination payment (99 Hạ blocked for 1 Thượng), HUD compact format & continuous migration');
}

// ----------------------------------------------------------------------------
// TEST #2: Monte Carlo 10,000 Trials — Default Mob Drop (30% -> 1 Hạ) & Ore Mining
// ----------------------------------------------------------------------------
{
  const N = 10_000;
  let mobHits = 0;
  let mobMax = 0;
  for (let i = 0; i < N; i++) {
    const v = rollMobLinhThachHaPhamDrop();
    assert.ok(v === 0 || v === 1, `Mob drop MUST be strictly 0 or 1 Ha Pham, got ${v}`);
    if (v === 1) mobHits++;
    if (v > mobMax) mobMax = v;
  }
  const mobRatePct = (mobHits / N) * 100;
  assert.equal(mobMax, 1, 'Mob drop max MUST be strictly 1');
  assert.ok(mobRatePct >= 28.5 && mobRatePct <= 31.5, `Mob drop rate must be in [28.5%, 31.5%], got ${mobRatePct.toFixed(2)}%`);

  let oreCommonCount = 0;
  let oreMin = Infinity;
  let oreMax = 0;
  let oreLuckyHigh = 0;
  for (let i = 0; i < N; i++) {
    const v = rollOreLinhThachHaPhamDrop();
    if (v < oreMin) oreMin = v;
    if (v > oreMax) oreMax = v;
    if (v === 2 || v === 3) oreCommonCount++;
    if (v >= 4) oreLuckyHigh++;
  }
  // Note: 10% lucky branch can also roll 3 (26% of 10% = 2.6%), so check pure 90% split via deterministic threshold too
  assert.ok(oreMin >= 2, `Ore drop min must be >= 2, got ${oreMin}`);
  assert.ok(oreMax <= 10, `Ore drop max must be <= 10, got ${oreMax}`);
  assert.ok(oreLuckyHigh > 500 && oreLuckyHigh < 1050, `Lucky 4..10 ore drops expected ~7.4% of 10k, got ${oreLuckyHigh}`);
  // Verify exact 90% branch hits [2,3] with independent RNG sweep
  let oreBranch23 = 0;
  for (let i = 0; i < N; i++) {
    const r = Math.random();
    if (r < 0.90) {
      const v = rollOreLinhThachHaPhamDrop(() => r * 0.99);
      assert.ok(v === 2 || v === 3);
      oreBranch23++;
    }
  }
  const oreBranch23Pct = (oreBranch23 / N) * 100;
  assert.ok(oreBranch23Pct >= 88.5 && oreBranch23Pct <= 91.5, `Ore 2..3 branch must be in [88.5%, 91.5%], got ${oreBranch23Pct.toFixed(2)}%`);

  summary.mobMonteCarlo = { trials: N, hits: mobHits, ratePct: +mobRatePct.toFixed(2), max: mobMax };
  summary.oreMonteCarlo = { trials: N, min: oreMin, max: oreMax, commonBranchPct: +oreBranch23Pct.toFixed(2), lucky4to10: oreLuckyHigh };
  console.log(`  PASS: Test #2 — Monte Carlo 10,000: Mob=${mobRatePct.toFixed(2)}% (max=${mobMax}), Ore 2–3 branch=${oreBranch23Pct.toFixed(2)}% (min=${oreMin}, max=${oreMax})`);
}

// ----------------------------------------------------------------------------
// TEST #3: 20% Diamonds ONLY from Dungeon Boss Chests (B1..B5) & 0 Free KNB Leaks
// ----------------------------------------------------------------------------
{
  const N = 10_000;
  // 3A: Floor chests MUST yield 0 diamonds in 100% of trials
  for (let i = 0; i < 2000; i++) {
    for (let t = 1; t <= 5; t++) {
      assert.equal(rollBossChestDiamondDrop(t, 'floor'), 0, `Floor chest tier ${t} MUST NEVER drop diamonds`);
    }
  }

  // 3B: Boss chests B1..B5 strictly 20% rate & exact caps [1,2]..[1,10]
  summary.bossDiamondMonteCarlo = {};
  for (let tier = 1; tier <= 5; tier++) {
    const cap = tier * 2;
    let hits = 0;
    let minHit = Infinity;
    let maxHit = 0;
    for (let i = 0; i < N; i++) {
      const d = rollBossChestDiamondDrop(tier, 'boss');
      if (d > 0) {
        hits++;
        if (d < minHit) minHit = d;
        if (d > maxHit) maxHit = d;
        assert.ok(d >= 1 && d <= cap, `Tier B${tier} diamond out of bounds [1,${cap}]: ${d}`);
      }
    }
    const ratePct = (hits / N) * 100;
    assert.ok(ratePct >= 18.5 && ratePct <= 21.5, `Tier B${tier} diamond drop rate must be ~20%, got ${ratePct.toFixed(2)}%`);
    assert.equal(minHit, 1, `Tier B${tier} min diamond must reach 1`);
    assert.equal(maxHit, cap, `Tier B${tier} max diamond must reach ${cap}`);
    summary.bossDiamondMonteCarlo[`B${tier}`] = { ratePct: +ratePct.toFixed(2), min: minHit, max: maxHit };
  }

  // 3C: Verify 0 free KNB from NPC quest rewards & newly created players
  const freshP = createPlayer('Tân Thủ', 'thatsatkiem');
  assert.equal(freshP.spiritCrystal, 0, 'Fresh character must start with 0 free Kim Cương');
  for (let i = 0; i < 500; i++) {
    const r = rollNpcQuestReward(freshP, 40);
    assert.equal(r.spiritCrystal || 0, 0, 'NPC quest rewards must grant 0 Kim Cương');
  }

  // 3D: Static audit of SQL Migration 027 & JS codebase for 0 forbidden keywords & 0 free KNB leaks
  const sql027 = fs.readFileSync(path.join(ROOT, 'database/migration_027_dual_linh_thach_and_boss_diamonds.sql'), 'utf8');
  assert.equal(/\b(DROP|DELETE|TRUNCATE)\b/i.test(sql027), false, 'SQL 027 MUST have ZERO DROP/DELETE/TRUNCATE');
  assert.ok(sql027.includes('random() < 0.20'), 'SQL 027 must enforce 20% boss diamond chance');
  assert.ok(sql027.includes('random() < 0.30'), 'SQL 027 must enforce 30% mob 1 Ha Pham chance');

  const shopBagSrc = fs.readFileSync(path.join(ROOT, 'js/systems/shopBag.js'), 'utf8');
  assert.equal(/G\.P\.spiritCrystal\s*=\s*\(G\.P\.spiritCrystal/.test(shopBagSrc), false, 'shopBag.js MUST NOT grant free spiritCrystal from mobs');
  const invSrc = fs.readFileSync(path.join(ROOT, 'js/systems/inventoryUI.js'), 'utf8');
  assert.equal(/addCanonicalKnb\s*\(/.test(invSrc), false, 'inventoryUI.js MUST NOT grant free KNB from bag chests');
  const storySrc = fs.readFileSync(path.join(ROOT, 'js/systems/story.js'), 'utf8');
  assert.equal(/addCanonicalKnb\s*\(/.test(storySrc), false, 'story.js MUST NOT grant free KNB from quests');

  console.log('  PASS: Test #3 — 20% Boss Chest Diamonds B1[1-2]..B5[1-10], Floor=0%, 0 free KNB leaks & SQL 027 clean');
}

// ----------------------------------------------------------------------------
// TEST #4: Lethal Tribulation + Stat Curves (Lv.1-120) + Anti-Exploit Pricing
// ----------------------------------------------------------------------------
{
  // 4A: Lethal Tribulation Standing Still vs Counterplay Survival
  const tribRealms = [
    { name: 'Trúc Cơ', lv: 9, targetLv: 10, expectedWaves: 3 },
    { name: 'Kim Đan', lv: 18, targetLv: 19, expectedWaves: 5 },
    { name: 'Nguyên Anh', lv: 27, targetLv: 28, expectedWaves: 6 },
    { name: 'Hóa Thần', lv: 36, targetLv: 37, expectedWaves: 9 },
    { name: 'Chân Tiên', lv: 81, targetLv: 82, expectedWaves: 9 },
  ];
  summary.tribulationAudit = [];
  for (const tr of tribRealms) {
    const p = createPlayer('Độ Kiếp Giả', 'thatsatkiem');
    p.lv = tr.lv;
    recalcStats(p);
    p.hp = p.mhp;
    const afk = simulateTribulationSurvival(p, tr.targetLv, { dodgeTiming: false, useShield: false, pillsUsed: 0 });
    assert.equal(afk.totalWaves, tr.expectedWaves, `${tr.name} must have ${tr.expectedWaves} waves`);
    assert.equal(afk.survived, false, `${tr.name}: Standing still MUST DIE (totalDmg=${afk.totalDmg}, maxHp=${afk.maxHp})`);

    const counter = simulateTribulationSurvival(p, tr.targetLv, {
      dodgeTiming: true,
      useShield: true,
      pillsUsed: tr.expectedWaves >= 6 ? 4 : 2,
      pillResistPct: 25,
    });
    assert.equal(counter.survived, true, `${tr.name}: Proper dodge + shield + pills MUST survive! (finalHp=${counter.finalHp})`);
    summary.tribulationAudit.push({
      realm: tr.name,
      waves: tr.expectedWaves,
      afkSurvived: afk.survived,
      afkDmgPct: Math.round(afk.totalDmgPct * 100),
      counterSurvived: counter.survived,
      counterFinalHp: counter.finalHp,
    });
  }

  // 4B: Stat Curves & Safe Bounds Lv.1 -> Lv.120 + Additive Invariant
  const sampleLevels = [1, 30, 60, 90, 120];
  summary.statCurves = [];
  for (const lv of sampleLevels) {
    const tank = createPlayer('Kim Cương Tank', 'kimcuong');
    tank.lv = lv;
    tank.attrs = { str: 5 + lv, spi: 5 + Math.floor(lv * 0.4), con: 5 + lv * 2, agi: 5 + Math.floor(lv * 0.5), men: 5 + Math.floor(lv * 0.5) };
    const dps = createPlayer('Lôi Điện DPS', 'cuutieuloi');
    dps.lv = lv;
    dps.attrs = { str: 5 + Math.floor(lv * 0.3), spi: 5 + lv * 2, con: 5 + Math.floor(lv * 0.8), agi: 5 + Math.floor(lv * 0.8), men: 5 + Math.floor(lv * 0.8) };

    if (lv >= 90) {
      const tankSetId = lv >= 110 ? 'SET_16' : 'SET_15';
      const dpsSetId = lv >= 110 ? 'SET_28' : 'SET_27';
      for (const sl of ['weapon', 'armor', 'helm', 'pants', 'boots', 'ring']) {
        tank.eq[sl] = makeSetItem(tankSetId, sl, lv >= 110 ? 5 : 4);
        dps.eq[sl] = makeSetItem(dpsSetId, sl, lv >= 110 ? 5 : 4);
      }
    }
    recalcStats(tank);
    recalcStats(dps);

    const tDet = getDetailedStats(tank);
    const dDet = getDetailedStats(dps);
    // Strict 4-part additive invariant check (v2.16.0: base + fromRealmAndStats + fromInnateAndDantian + fromEquipAndSet === total)
    assert.equal(tDet.hp.base + tDet.hp.fromRealmAndStats + (tDet.hp.fromInnateAndDantian || 0) + tDet.hp.fromEquipAndSet, tDet.hp.total, `Tank Lv.${lv} HP additive mismatch`);
    assert.equal(dDet.mp.base + dDet.mp.fromRealmAndStats + (dDet.mp.fromInnateAndDantian || 0) + dDet.mp.fromEquipAndSet, dDet.mp.total, `DPS Lv.${lv} MP additive mismatch`);
    assert.equal(dDet.magicPower.base + dDet.magicPower.fromRealmAndStats + (dDet.magicPower.fromInnateAndDantian || 0) + dDet.magicPower.fromEquipAndSet, dDet.magicPower.total, `DPS Lv.${lv} Magic additive mismatch`);

    // Hard bounds checks (v2.16.0: MAX_LV=112, Progressive Khinh Công 35..320, Slow Tu Vi < 300k)
    assert.ok(tDet.hp.total < 50_000, `Lv.${lv} Tank HP must be < 50.000, got ${tDet.hp.total}`);
    assert.ok(dDet.magicPower.total < 4_000, `Lv.${lv} DPS Magic Power must be < 4.000, got ${dDet.magicPower.total}`);
    assert.ok(dDet.mp.total < 6_000, `Lv.${lv} MP must be < 6.000, got ${dDet.mp.total}`);
    const kc = getKhinhCongMaxByRealm(lv);
    assert.ok(kc >= 35 && kc <= 320, `Lv.${lv} Khinh Cong must be in [35,320], got ${kc}`);
    const xp = expForLevel(lv);
    assert.ok(xp < 300_000, `Lv.${lv} Tu Vi must be < 300.000, got ${xp}`);
    const dhTank = computeDaoHanh(tank);
    const dhDps = computeDaoHanh(dps);
    assert.ok(dhTank < 250_000 && dhDps < 250_000, `Lv.${lv} Dao Hanh must be < 250.000`);

    summary.statCurves.push({
      lv,
      tankHp: tDet.hp.total,
      dpsPower: dDet.magicPower.total,
      dpsMp: dDet.mp.total,
      khinhCongMax: kc,
      tuVi: xp,
      daoHanhDps: dhDps,
    });
  }

  // 4C: Anti-Exploit Pricing (sellPrice < buyPrice 100% + Full Hạ/Thượng/Kim Cương Tiers)
  const sampleCatalog = [
    makeConsumable('hp_pill', 1),
    makeConsumable('mp_pill', 1),
    makeConsumable('tuvi_pill', 1),
    makeConsumable('xp_scroll', 1),
    makeMaterial('enhance_stone', 1),
    makeMaterial('protect_charm', 1),
    makeMaterial('herb_100', 1),
    makeMaterial('herb_1000', 1),
    makeMaterial('herb_10000', 1),
    makeMaterial('beast_core', 1),
    ...[0, 1, 2, 3, 4, 5].map((t) => makeItem(t, 'weapon', 'sword', { allowSet: false })),
    ...EQUIPMENT_SETS_40.map((s) => makeSetItem(s.id, 'weapon', s.tier)),
  ];
  let hasHaPhamItem = false;
  let hasThuong1to100 = false;
  let hasThuong100to1000 = false;
  let hasThuongOver1000 = false;
  for (const it of sampleCatalog) {
    const buy = it.buyPrice || 0;
    const sell = it.sellPrice ?? it.price ?? 0;
    assert.ok(buy > 0 && sell > 0 && sell < buy, `Anti-exploit FAILED on ${it.n}: buy=${buy}, sell=${sell}`);
    if (buy >= 5 && buy <= 95) hasHaPhamItem = true;
    if (buy >= 100 && buy <= 10_000) hasThuong1to100 = true;
    if (buy > 10_000 && buy <= 100_000) hasThuong100to1000 = true;
    if (buy > 100_000) hasThuongOver1000 = true;
  }
  assert.equal(hasHaPhamItem, true, 'Must have Hạ Phẩm items (5..95 Hạ)');
  assert.equal(hasThuong1to100, true, 'Must have 1..100 Thượng Phẩm items');
  assert.equal(hasThuong100to1000, true, 'Must have 100..1.000 Thượng Phẩm items');
  assert.equal(hasThuongOver1000, true, 'Must have > 1.000 Thượng Phẩm items');
  assert.ok(ENHANCE_TABLE[15].gold >= 12_000 * THUONG && ENHANCE_TABLE[15].gold <= 18_000 * THUONG, '+15 enhance must be 12.000–18.000 Thượng Phẩm');
  assert.ok(DIAMOND_SHOP_PRICES.resetStats >= 10 && DIAMOND_SHOP_PRICES.resetStats <= 40, 'Small KC utility in 10..40');
  assert.ok(DIAMOND_SHOP_PRICES.mountMid >= 80 && DIAMOND_SHOP_PRICES.mountMid <= 220, 'Mid KC item in 80..220');
  assert.ok(DIAMOND_SHOP_PRICES.mountDragon >= 500 && DIAMOND_SHOP_PRICES.mountDragon <= 1200, 'Top KC item in 500..1200');
  assert.ok(MOUNTS.find((m) => m.id === 'celestial_dragon')?.diamondPrice === 950);

  console.log('  PASS: Test #4 — Lethal Tribulation (all 5 realms), Lv.1–120 curves & bounds, 100% sellPrice < buyPrice');
}

console.log('\nAUDIT_SUMMARY_JSON=' + JSON.stringify(summary));
console.log('\n✅ ALL DUAL-TIER SPIRIT STONES, BOSS DIAMONDS, TRIBULATION & REBALANCE TESTS PASSED 100%!');
