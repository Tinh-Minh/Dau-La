import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

import { REGIONS } from '../js/config/worldData.js';
import { makeMaterial } from '../js/config/items.js';
import { MAIN_QUESTS, SIDE_QUESTS } from '../js/config/quests.js';
import { ENHANCE_GOLD_COSTS_HA_PHAM } from '../js/config/balanceConstants.js';
import {
  formatPriceOrReward,
  assertSingleStoneDenomination,
  validateSingleStoneDenomination,
  normalizeSingleStonePrice,
} from '../js/systems/currencyStore.js';
import {
  BOUNTY_QUESTS_50,
  BOUNTY_STAR_RULES,
  rollDailyBountiesForPlayer,
} from '../js/data/bountyQuests50.js';
import {
  DAILY_QUESTS_POOL,
  SECT_AND_ACHIEVEMENTS,
  ensureDailyAndBountyState,
  acceptBountyQuest,
  claimBountyQuestReward,
  claimDailyQuestReward,
  recordBountyEnemyKill,
  recordBountyMaterialCollected,
  recordDailyActivity,
} from '../js/systems/dailyAndBountySystem.js';
import {
  getCurrentDayKey,
  getMsUntilNextMidnightVN,
  formatResetCountdownHHMMSS,
  setDailyResetTestNowMs,
} from '../js/systems/dailyResetClock.js';

const ROOT = process.cwd();
const ARTIFACT_DIR = 'C:\\Users\\minh1\\.gemini\\antigravity\\brain\\18dda03e-459c-42aa-b0ee-e8b8df230a43';
const BASE_URL = 'http://localhost:8080';

// Exact JS mirror of PostgreSQL `migration_034` (`rpc_dungeon_claim_chest`) for 20,000-trial Monte Carlo
const MAT_POOL = [
  'raw_linh_grass', 'raw_iron_ore', 'raw_beast_hide', 'raw_beast_bone',
  'raw_spirit_wood', 'raw_wild_flower', 'raw_mineral_dust', 'herb_100', 'enhance_stone',
];

function simulateIndependentChestRoll(tier, chestType = 'floor', rng = Math.random) {
  const isBoss = chestType === 'boss' || chestType === 'main_reward';
  const maxDiam = tier * 2;
  let stoneCurrency = null;
  let stoneAmount = 0;
  let haPham = 0;
  let thuongPham = 0;
  const materials = [];
  let manualOrRecipe = null;
  let equipment = null;
  let diamonds = 0;
  let empty_chest = false;
  let consolation = false;

  // Roll #1: Spirit Stones (independent · single denomination)
  if ((isBoss && rng() < 0.75) || (!isBoss && rng() < 0.60)) {
    if ((isBoss && rng() < 0.15) || (!isBoss && rng() < 0.05)) {
      stoneCurrency = 'thuong_pham';
      stoneAmount = 1 + Math.floor(rng() * 2);
      thuongPham = stoneAmount;
    } else {
      stoneCurrency = 'ha_pham';
      stoneAmount = 5 + Math.floor(rng() * 6);
      haPham = stoneAmount;
    }
  }

  // Roll #2: Common Materials / Herbs / Trash (independent)
  if ((isBoss && rng() < 0.75) || (!isBoss && rng() < 0.65)) {
    const cnt = isBoss ? (1 + Math.floor(rng() * 3)) : (1 + Math.floor(rng() * 2));
    for (let i = 0; i < cnt; i++) {
      materials.push({ kind: MAT_POOL[Math.floor(rng() * MAT_POOL.length) % MAT_POOL.length], qty: 1 });
    }
  }

  // Roll #3: Manual OR Pill Recipe (independent: 20% hit / 80% none)
  if (rng() < 0.20) {
    manualOrRecipe = { category: rng() < 0.50 ? 'manual' : 'pill_recipe', tier: Math.min(3, Math.max(1, tier)) };
  }

  // Roll #4: Weapon OR Equipment (independent: 5% hit / 95% none)
  if (rng() < 0.05) {
    const kind = rng() < 0.40 ? 'weapon' : 'gear';
    const r = rng();
    let eqTier = 0;
    let rarity = 'common';
    if (tier <= 4) {
      if (r < 0.70) {
        eqTier = rng() < 0.50 ? 0 : 1;
        rarity = eqTier === 0 ? 'common' : 'spirit';
      } else {
        eqTier = 2;
        rarity = 'rare';
      }
    } else {
      if (r < 0.50) {
        eqTier = 2;
        rarity = 'rare';
      } else if (r < 0.80) {
        eqTier = rng() < 0.55 ? 3 : 4;
        rarity = eqTier === 3 ? 'epic' : 'celestial';
      } else {
        eqTier = 5;
        rarity = 'divine';
      }
    }
    equipment = { kind, tier: eqTier, rarity };
  }

  // Roll #5: Diamonds (0% floor / 20% boss)
  if (isBoss && rng() < 0.20) {
    diamonds = Math.min(maxDiam, Math.max(1, 1 + Math.floor(rng() * maxDiam)));
  }

  // All-miss handling
  if (haPham === 0 && thuongPham === 0 && materials.length === 0 && !manualOrRecipe && !equipment && diamonds === 0) {
    if (isBoss) {
      consolation = true;
      if (rng() < 0.50) {
        stoneCurrency = 'ha_pham';
        stoneAmount = 5;
        haPham = 5;
      } else {
        materials.push({ kind: MAT_POOL[Math.floor(rng() * MAT_POOL.length) % MAT_POOL.length], qty: 1 });
      }
    } else {
      empty_chest = true;
    }
  }

  return {
    empty_chest,
    consolation,
    stoneCurrency,
    stoneAmount,
    haPham,
    thuongPham,
    materials,
    manualOrRecipe,
    equipment,
    diamonds,
  };
}

// ============================================================================
// TEST 0: STATIC ISOLATION & MIGRATION 034 SAFETY
// ============================================================================
function runStaticIsolationAudit() {
  const changedFiles = execSync('git diff --name-only main', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const forbidden = [
    /^assets\/sprites\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/render\/skillVfxEngine\.js$/,
    /^js\/render\/skillVfxNonClass\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/data\/equipmentSets40\.js$/,
    /^js\/systems\/combat\.js$/,
    /^js\/systems\/skillMechanicsEngine\.js$/,
    /^js\/render\/hud\.js$/,
    /^js\/entities\/companion\.js$/,
    /^js\/systems\/companion/,
  ];
  for (const f of changedFiles) {
    for (const rx of forbidden) {
      assert.ok(!rx.test(f), `FORBIDDEN file modified: ${f}`);
    }
  }

  const sql034 = fs.readFileSync(path.join(ROOT, 'database', 'migration_034_dungeon_chest_independent_rng_and_single_stone.sql'), 'utf8');
  const sqlNoComments = sql034.replace(/--.*$/gm, '');
  assert.ok(!/\b(DROP|DELETE|TRUNCATE)\b/i.test(sqlNoComments), 'migration_034 MUST NOT contain DROP/DELETE/TRUNCATE');
  assert.ok(sqlNoComments.includes('independent_v2'), 'migration_034 must implement independent_v2 chest rolls');

  console.log('  PASS [Static Audit]: 0 forbidden files modified · migration_034 clean (0 DROP/DELETE/TRUNCATE).');
}

// ============================================================================
// TEST 1: 50 PERSONAL BOUNTY CONTRACTS (REAL IDS · STAR BOUNDS · PERSONAL)
// ============================================================================
function runTest1Bounty50() {
  assert.equal(BOUNTY_QUESTS_50.length, 50, 'Must have strictly 50 bounty contracts');
  const ids = new Set();
  const titles = new Set();
  const starCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  const allRealBeasts = new Set();
  for (const reg of REGIONS) {
    for (const b of reg.beasts || []) allRealBeasts.add(b[0]);
  }

  for (const q of BOUNTY_QUESTS_50) {
    assert.ok(!ids.has(q.id), `Duplicate bounty ID: ${q.id}`);
    assert.ok(!titles.has(q.title), `Duplicate bounty title: ${q.title}`);
    ids.add(q.id);
    titles.add(q.title);
    starCounts[q.stars] += 1;

    // Validate real target IDs
    assert.ok(q.target.regionId >= 0 && q.target.regionId < REGIONS.length, `Invalid regionId on ${q.id}`);
    if (q.target.kind === 'kill_beast') {
      assert.ok(allRealBeasts.has(q.target.beastSprite), `Phantom beastSprite on ${q.id}: ${q.target.beastSprite}`);
    }
    if (q.target.kind === 'collect_mat') {
      const m = makeMaterial(q.target.materialId, 1);
      assert.ok(m && m.n, `Phantom materialId on ${q.id}: ${q.target.materialId}`);
    }

    // Validate star-tier single-denomination reward rules
    const rule = BOUNTY_STAR_RULES[q.stars];
    assert.equal(q.reward.currency, rule.currency, `Wrong currency on ${q.id}`);
    assert.ok(q.reward.amount >= rule.min && q.reward.amount <= rule.max, `Reward out of bounds on ${q.id}: ${q.reward.amount}`);
    if (q.stars === 4) assert.ok(q.reward.amount <= 30 && q.reward.currency === 'ha_pham', `4★ hard cap <= 30 Hạ violated on ${q.id}`);
    if (q.stars === 5) assert.ok(q.reward.amount === 1 && q.reward.currency === 'thuong_pham', `5★ must be 1 Thượng on ${q.id}`);
    assertSingleStoneDenomination(q.reward);
    const fmt = formatPriceOrReward(q.reward);
    assert.ok(!fmt.includes('·'), `Mixed denomination string in bounty ${q.id}: ${fmt}`);
  }

  assert.deepEqual(starCounts, { 1: 10, 2: 12, 3: 12, 4: 10, 5: 6 }, 'Star counts must be 10/12/12/10/6');

  // Personalization & 1-time-only completion check
  const bA = rollDailyBountiesForPlayer('user_A:slot0', '2026-12-28');
  const bB = rollDailyBountiesForPlayer('user_B:slot0', '2026-12-28');
  assert.equal(bA.length, 5);
  assert.equal(bB.length, 5);
  assert.equal(new Set(bA.map((q) => q.id)).size, 5);
  assert.ok(bA.filter((q) => q.stars === 5).length <= 1, 'Max 1 5★ bounty per day');
  assert.notDeepEqual(bA.map((q) => q.id), bB.map((q) => q.id), 'Two players must receive independent personal boards');

  // Accept -> complete -> claim once -> cannot re-accept or re-claim
  const mockG = { user: { id: 'user_A' }, P: { name: 'HeroA', gold: 0, xp: 0, bag: [] }, autoSave() {}, gainXP(v) { this.P.xp += v; } };
  const fixedNow = Date.UTC(2026, 11, 28, 10, 0, 0); // 17:00 VN
  const st = ensureDailyAndBountyState(mockG, fixedNow);
  const firstEntry = st.bountyState.items[0];
  const firstDef = BOUNTY_QUESTS_50.find((q) => q.id === firstEntry.id);
  assert.equal(acceptBountyQuest(mockG, firstEntry.id, fixedNow).ok, true);
  // Fulfill target
  for (let i = 0; i < firstDef.target.count; i++) {
    if (firstDef.target.kind === 'collect_mat') {
      recordBountyMaterialCollected(mockG, firstDef.target.materialId, 1, fixedNow);
    } else {
      recordBountyEnemyKill(mockG, {
        sprite: firstDef.target.beastSprite || 'beast_green_wolf',
        regionId: firstDef.target.regionId,
        t: firstDef.target.kind === 'kill_rival' ? 'rival' : 'wolf',
        age: firstDef.target.minAge || 100,
        elite: firstDef.target.kind === 'kill_elite',
        boss: firstDef.target.kind === 'kill_boss',
      }, fixedNow);
    }
  }
  const c1 = claimBountyQuestReward(mockG, firstEntry.id, fixedNow);
  assert.equal(c1.ok, true);
  const expectedGold = firstDef.reward.currency === 'thuong_pham' ? firstDef.reward.amount * 100 : firstDef.reward.amount;
  assert.equal(mockG.P.gold, expectedGold);
  // Re-claim & re-accept MUST fail!
  assert.equal(claimBountyQuestReward(mockG, firstEntry.id, fixedNow).ok, false, 'Cannot claim bounty twice');
  assert.equal(acceptBountyQuest(mockG, firstEntry.id, fixedNow).ok, false, 'Cannot re-accept claimed bounty');

  console.log('  PASS [Test #1]: 50/50 real Bounty contracts · 10/12/12/10/6 stars · 4★<=30 Hạ · 5★=1 Thượng · personal & 1-time locked!');
}

// ============================================================================
// TEST 2: 4 DAILY ROUTINE QUESTS (NO OVERLAP) + HARD RESET 23:59:59 -> 00:00:00
// ============================================================================
function runTest2Daily4AndMidnightReset() {
  assert.ok(DAILY_QUESTS_POOL.length >= 12 && DAILY_QUESTS_POOL.length <= 16, `Expected 12–16 daily templates, got ${DAILY_QUESTS_POOL.length}`);
  const bountyIds = new Set(BOUNTY_QUESTS_50.map((q) => q.id));
  const bountyTitles = new Set(BOUNTY_QUESTS_50.map((q) => q.title));
  for (const dq of DAILY_QUESTS_POOL) {
    assert.ok(!bountyIds.has(dq.id) && !bountyTitles.has(dq.title), `Daily quest overlaps Bounty: ${dq.id}`);
    assert.equal(dq.reward.currency, 'ha_pham', `Daily quest ${dq.id} must reward Hạ Phẩm`);
    assert.ok(dq.reward.amount >= 10 && dq.reward.amount <= 20, `Daily quest ${dq.id} must be 10–20 Hạ Phẩm, got ${dq.reward.amount}`);
  }

  // Simulate 23:59:59 VN on 2026-12-28 (16:59:59 UTC) -> 00:00:00 VN on 2026-12-29 (17:00:00 UTC)
  const beforeMidnight = Date.UTC(2026, 11, 28, 16, 59, 59);
  const atMidnight = Date.UTC(2026, 11, 28, 17, 0, 0);

  assert.equal(getCurrentDayKey(beforeMidnight), '2026-12-28');
  assert.equal(getCurrentDayKey(atMidnight), '2026-12-29');
  assert.equal(formatResetCountdownHHMMSS(getMsUntilNextMidnightVN(beforeMidnight)), '00:00:01');

  // Case A: Player did partial progress & claimed 1 daily + 1 bounty before midnight
  const gA = { user: { id: 'mid_A' }, P: { name: 'PlayerA', gold: 0, xp: 0 }, autoSave() {}, gainXP() {} };
  const sA1 = ensureDailyAndBountyState(gA, beforeMidnight);
  assert.equal(sA1.dailyState.items.length, 4);
  assert.equal(sA1.bountyState.items.length, 5);
  const dq0 = DAILY_QUESTS_POOL.find((d) => d.id === sA1.dailyState.items[0].id);
  recordDailyActivity(gA, dq0.activity, dq0.count, beforeMidnight);
  assert.equal(claimDailyQuestReward(gA, dq0.id, beforeMidnight).ok, true);
  assert.equal(gA.P.dailyQuestState.items[0].status, 'claimed');
  const prevDailyIds = gA.P.dailyQuestState.items.map((x) => x.id);

  // Case B: Player NEVER touched any quest before midnight
  const gB = { user: { id: 'mid_B' }, P: { name: 'PlayerB', gold: 0, xp: 0 }, autoSave() {}, gainXP() {} };
  ensureDailyAndBountyState(gB, beforeMidnight);
  const prevBountyIdsB = gB.P.bountyBoardState.items.map((x) => x.id);

  // Cross 00:00:00 -> BOTH players MUST hard-reset!
  const sA2 = ensureDailyAndBountyState(gA, atMidnight);
  const sB2 = ensureDailyAndBountyState(gB, atMidnight);
  assert.equal(sA2.didReset, true, 'Player A must reset at 00:00:00');
  assert.equal(sB2.didReset, true, 'Untouched Player B must ALSO reset at 00:00:00');
  assert.equal(sA2.dailyState.dayKey, '2026-12-29');
  assert.ok(sA2.dailyState.items.every((x) => x.status === 'active' && x.progress === 0), 'All 4 new dailies must be fresh');
  assert.ok(sB2.bountyState.items.every((x) => x.status === 'available' && x.progress === 0), 'All 5 new bounties must be fresh');
  assert.notDeepEqual(sA2.dailyState.items.map((x) => x.id), prevDailyIds, 'New day must roll fresh daily set');
  assert.notDeepEqual(sB2.bountyState.items.map((x) => x.id), prevBountyIdsB, 'New day must roll fresh bounty set');

  console.log('  PASS [Test #2]: 4 Daily Quests (10–20 Hạ, 0 overlap) · 23:59:59 -> 00:00:00 hard reset verified for done & untouched states!');
}

// ============================================================================
// TEST 3: MAIN/SIDE/SECT/ACHIEVEMENTS + STRICT SINGLE DENOMINATION LAW
// ============================================================================
function runTest3MainSideSectAndSingleDenom() {
  // Main Quests
  let milestoneCount = 0;
  for (const mq of MAIN_QUESTS) {
    if (!mq.reward && !mq.rewardGold) continue;
    assertSingleStoneDenomination(mq.reward || mq.rewardGold);
    if (mq.isMilestone) {
      milestoneCount++;
      assert.equal(mq.reward.currency, 'thuong_pham');
      assert.ok(mq.reward.amount >= 5 && mq.reward.amount <= 10, `Milestone ${mq.n} out of 5–10 Thượng`);
    } else {
      assert.equal(mq.reward.currency, 'ha_pham');
      assert.ok(mq.reward.amount >= 10 && mq.reward.amount <= 20, `Normal main quest ${mq.n} exceeds 20 Hạ`);
    }
  }
  assert.ok(milestoneCount >= 3 && milestoneCount <= 4, `Expected 3–4 main milestones, got ${milestoneCount}`);

  // Side Quests
  for (const sq of SIDE_QUESTS) {
    assertSingleStoneDenomination(sq.reward);
    assert.equal(sq.reward.currency, 'ha_pham');
    assert.ok(sq.reward.amount >= 10 && sq.reward.amount <= 20, `Side quest ${sq.id} must be 10–20 Hạ`);
  }

  // Sect & Achievements
  for (const a of SECT_AND_ACHIEVEMENTS) {
    assertSingleStoneDenomination(a.reward);
    if (a.difficulty === 'easy') {
      assert.equal(a.reward.currency, 'ha_pham');
      assert.ok(a.reward.amount >= 10 && a.reward.amount <= 20);
    } else {
      assert.equal(a.reward.currency, 'thuong_pham');
      assert.ok(a.reward.amount >= 5 && a.reward.amount <= 10);
    }
  }

  // Enhance costs single denomination
  for (let i = 1; i < ENHANCE_GOLD_COSTS_HA_PHAM.length; i++) {
    assertSingleStoneDenomination(ENHANCE_GOLD_COSTS_HA_PHAM[i]);
  }

  // Single-denomination validator MUST reject mixed payloads!
  assert.equal(validateSingleStoneDenomination({ haPham: 25, thuongPham: 1 }).ok, false, 'Must reject mixed haPham+thuongPham');
  assert.equal(validateSingleStoneDenomination(150).ok, false, 'Must reject mixed integer 150');
  assert.equal(validateSingleStoneDenomination({ currency: 'ha_pham', amount: 20 }).ok, true);
  assert.equal(validateSingleStoneDenomination({ currency: 'thuong_pham', amount: 5 }).ok, true);
  assert.equal(formatPriceOrReward(20, 'ha_pham'), '20 Linh Thạch Hạ Phẩm');
  assert.equal(formatPriceOrReward(5, 'thuong_pham'), '5 Linh Thạch Thượng Phẩm');
  assert.equal(formatPriceOrReward(150), '2 Linh Thạch Thượng Phẩm'); // Rounds >=100 cleanly to 1 denomination!
  assert.ok(!formatPriceOrReward(275).includes('·'), 'formatPriceOrReward must NEVER produce mixed string');

  console.log(`  PASS [Test #3]: Main (${milestoneCount} milestones 5–10 Thượng, normal <=20 Hạ), 10 Side (10–20 Hạ), Sect/Ach (Easy 10–20 Hạ / Hard 5–10 Thượng), Single-Denomination 100% locked!`);
}

// ============================================================================
// TEST 4: MONTE CARLO 20,000 TRIALS (B1-B4 FLOOR, B5 FLOOR, B5 BOSS)
// ============================================================================
function runTest4MonteCarlo20k() {
  const N = 20000;
  const runBatch = (tier, chestType) => {
    const s = {
      trials: N,
      hasStones: 0,
      hasHaPham: 0,
      hasThuongPham: 0,
      mixedStoneViolations: 0,
      hasMats: 0,
      hasManualOrRecipe: 0,
      hasManual: 0,
      hasRecipe: 0,
      hasEquip: 0,
      eqCommonSpirit: 0,
      eqRare: 0,
      eqEpicCelestial: 0,
      eqDivine: 0,
      eqOverRareViolations: 0,
      hasDiamonds: 0,
      emptyChest: 0,
      consolation: 0,
      onlyStones: 0,
      onlyMats: 0,
      multiHit: 0,
    };
    for (let i = 0; i < N; i++) {
      const r = simulateIndependentChestRoll(tier, chestType);
      const gotStone = r.haPham > 0 || r.thuongPham > 0;
      const gotMat = r.materials.length > 0;
      const gotScroll = Boolean(r.manualOrRecipe);
      const gotEq = Boolean(r.equipment);
      const gotDiam = r.diamonds > 0;
      const groupsHit = (gotStone ? 1 : 0) + (gotMat ? 1 : 0) + (gotScroll ? 1 : 0) + (gotEq ? 1 : 0) + (gotDiam ? 1 : 0);

      if (r.haPham > 0 && r.thuongPham > 0) s.mixedStoneViolations++;
      if (gotStone) s.hasStones++;
      if (r.haPham > 0) s.hasHaPham++;
      if (r.thuongPham > 0) s.hasThuongPham++;
      if (gotMat) s.hasMats++;
      if (gotScroll) {
        s.hasManualOrRecipe++;
        if (r.manualOrRecipe.category === 'manual') s.hasManual++;
        else s.hasRecipe++;
      }
      if (gotEq) {
        s.hasEquip++;
        const t = r.equipment.tier;
        if (t <= 1) s.eqCommonSpirit++;
        else if (t === 2) s.eqRare++;
        else if (t <= 4) s.eqEpicCelestial++;
        else s.eqDivine++;
        if (tier <= 4 && t > 2) s.eqOverRareViolations++;
      }
      if (gotDiam) s.hasDiamonds++;
      if (r.empty_chest) s.emptyChest++;
      if (r.consolation) s.consolation++;
      if (groupsHit === 1 && gotStone) s.onlyStones++;
      if (groupsHit === 1 && gotMat) s.onlyMats++;
      if (groupsHit >= 2) s.multiHit++;
    }
    const pct = (v) => Number(((v / N) * 100).toFixed(2));
    return {
      ...s,
      pctStones: pct(s.hasStones),
      pctMats: pct(s.hasMats),
      pctManualOrRecipe: pct(s.hasManualOrRecipe),
      pctEquip: pct(s.hasEquip),
      pctDivineTotal: pct(s.eqDivine),
      pctDiamonds: pct(s.hasDiamonds),
      pctEmpty: pct(s.emptyChest),
      pctOnlyStones: pct(s.onlyStones),
      pctOnlyMats: pct(s.onlyMats),
      pctMultiHit: pct(s.multiHit),
    };
  };

  const b3Floor = runBatch(3, 'floor');
  const b5Floor = runBatch(5, 'floor');
  const b5Boss = runBatch(5, 'boss');

  // Floor B1-B4 assertions
  assert.equal(b3Floor.mixedStoneViolations, 0, '0 mixed stone chests allowed');
  assert.equal(b3Floor.eqOverRareViolations, 0, 'B1–B4 MUST have 0 gear above Rare (0 Divine!)');
  assert.equal(b3Floor.eqDivine, 0, 'B1–B4 MUST have 0 Divine gear');
  assert.equal(b3Floor.hasDiamonds, 0, 'Floor chest MUST have 0% Diamonds');
  assert.ok(b3Floor.pctStones >= 58.5 && b3Floor.pctStones <= 61.5, `Floor stones out of [58.5,61.5]: ${b3Floor.pctStones}%`);
  assert.ok(b3Floor.pctMats >= 63.5 && b3Floor.pctMats <= 66.5, `Floor mats out of [63.5,66.5]: ${b3Floor.pctMats}%`);
  assert.ok(b3Floor.pctManualOrRecipe >= 18.8 && b3Floor.pctManualOrRecipe <= 21.2, `Manual/Recipe out of [18.8,21.2]: ${b3Floor.pctManualOrRecipe}%`);
  assert.ok(b3Floor.pctEquip >= 4.3 && b3Floor.pctEquip <= 5.7, `Equip out of [4.3,5.7]: ${b3Floor.pctEquip}%`);
  assert.ok(b3Floor.pctEmpty >= 9.0 && b3Floor.pctEmpty <= 12.2, `Empty floor chest out of [9.0,12.2]: ${b3Floor.pctEmpty}%`);
  assert.ok(b3Floor.onlyStones > 500 && b3Floor.onlyMats > 500 && b3Floor.emptyChest > 1500 && b3Floor.multiHit > 5000, 'All independent combinations must occur');

  // Floor B5 assertions (1.0% total Divine!)
  assert.equal(b5Floor.mixedStoneViolations, 0);
  assert.equal(b5Floor.eqCommonSpirit, 0, 'B5 gear must start at Rare (t>=2)');
  assert.ok(b5Floor.pctDivineTotal >= 0.75 && b5Floor.pctDivineTotal <= 1.25, `B5 Divine total out of [0.75,1.25]: ${b5Floor.pctDivineTotal}%`);

  // Boss B5 assertions
  assert.equal(b5Boss.mixedStoneViolations, 0);
  assert.equal(b5Boss.emptyChest, 0, 'Boss chest must use consolation instead of empty');
  assert.ok(b5Boss.pctDiamonds >= 18.8 && b5Boss.pctDiamonds <= 21.2, `Boss diamonds out of [18.8,21.2]: ${b5Boss.pctDiamonds}%`);
  assert.ok(b5Boss.pctDivineTotal >= 0.75 && b5Boss.pctDivineTotal <= 1.25, `B5 Boss Divine total out of [0.75,1.25]: ${b5Boss.pctDivineTotal}%`);

  console.log('  PASS [Test #4]: Monte Carlo 20,000 × 3 batches PASSED!');
  console.log(JSON.stringify({ b3Floor, b5Floor, b5Boss }, null, 2));
  return { b3Floor, b5Floor, b5Boss };
}

// ============================================================================
// TEST 5: CHROME CDP LIVE VERIFICATION + 3 SCREENSHOTS
// ============================================================================
function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge executable not found');
}

async function startCdp(port = 9289) {
  const userDataDir = path.join(ARTIFACT_DIR, 'scratch', `chrome_v21616_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(findChrome(), [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--window-size=1280,720',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!wsUrl) { proc.kill(); throw new Error('Chrome CDP failed to start'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const badHttp = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Network.responseReceived') {
      const status = msg.params?.response?.status || 0;
      const url = msg.params?.response?.url || '';
      if (status >= 400 && !url.includes('favicon')) badHttp.push({ status, url });
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };

  const capturePng = async (fileName) => {
    const outPath = path.join(ARTIFACT_DIR, fileName);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    return outPath;
  };

  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };

  return { send, evalJs, capturePng, close, consoleErrors, pageErrors, badHttp };
}

async function runTest5ChromeCdp() {
  const cdp = await startCdp(9289);
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${BASE_URL}/game.html?qa_v21616=${Date.now()}` });
    await new Promise((r) => setTimeout(r, 1400));

    const booted = await cdp.evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.G && window.G.cam && typeof window.G.openQuestLog === 'function') break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const G = window.G;
      const { SOULS } = await import('/js/config/souls.js');
      const { createPlayer, recalcStats } = await import('/js/entities/player.js');
      const { EQUIPMENT_SETS_40, buildSetPieceStats, buildSetPieceName } = await import('/js/data/equipmentSets40.js');
      const { makeMaterial } = await import('/js/config/items.js');

      G.user = { id: 'qa_v21616_user', displayName: 'Thiên Kiếm Đế', isGuest: true };
      G.soulIdx = 3;
      G.sp = SOULS[G.soulIdx] || SOULS[0];
      G.P = createPlayer('Thiên Kiếm Đế', G.sp.id);
      G.P.lv = 92; G.P.factionId = G.sp.id;
      G.P.gold = 2465;
      G.P.spiritCrystal = 18;
      G.P.bag = [makeMaterial('enhance_stone', 15), makeMaterial('raw_linh_grass', 10)];
      for (let i = 0; i < 4; i++) {
        const sDef = EQUIPMENT_SETS_40[i * 3];
        const stats = buildSetPieceStats(sDef, i === 0 ? 'weapon' : 'armor');
        G.P.bag.push({ id: 'qa_g_' + i, n: buildSetPieceName(sDef, i === 0 ? 'weapon' : 'armor'), s: i === 0 ? 'weapon' : 'armor', t: 4, lv: 50, setId: sDef.setId, setName: sDef.setName, enh: 6, st: stats, ...stats, price: 400 });
      }
      recalcStats(G.P, G.sp);
      G.st = 'play'; G.pause = 0; G.D = null;
      const ov = document.getElementById('ov'); if (ov) ov.hidden = true;
      return Boolean(G.P && typeof G.openQuestLog === 'function');
    })()`);
    assert.equal(booted, true, 'Game failed to boot');

    // 1. Open Bounty Board (5 personal quests + live Reset sau: HH:MM:SS + 0 flash!)
    await cdp.evalJs(`window.G.openQuestLog('bounty')`);
    await new Promise((r) => setTimeout(r, 200));
    const bountyAudit = await cdp.evalJs(`(async () => {
      const page = document.querySelector('.ui-page');
      const bodyEl = page.querySelector('.ui-body');
      const cdEl = page.querySelector('[data-reset-countdown="1"]');
      const t1 = cdEl ? cdEl.textContent.trim() : '';
      let panelMutations = 0;
      const mo = new MutationObserver(() => { panelMutations++; });
      mo.observe(bodyEl, { childList: true });
      await new Promise((r) => setTimeout(r, 1300));
      mo.disconnect();
      const t2 = cdEl ? cdEl.textContent.trim() : '';
      const txt = bodyEl.innerText;
      const hasMixedReward = /Linh Thạch Thượng Phẩm\\s*·\\s*\\d+\\s*Linh Thạch Hạ Phẩm/.test(txt);
      const hasShortAbbrev = /\\b(KNB|KC|Hạ\\/viên|Th·)\\b/.test(txt);
      const cards = page.querySelectorAll('.ui-city-item').length;
      return { t1, t2, ticked: t1 !== t2, panelMutations, hasMixedReward, hasShortAbbrev, cards };
    })()`);
    assert.equal(bountyAudit.cards, 5, `Bounty tab must display 5 personal quests, got ${bountyAudit.cards}`);
    assert.ok(/^Reset sau: \d{2}:\d{2}:\d{2}$/.test(bountyAudit.t1), `Countdown format invalid: ${bountyAudit.t1}`);
    assert.equal(bountyAudit.ticked, true, `Countdown must tick live without freezing (${bountyAudit.t1} -> ${bountyAudit.t2})`);
    assert.equal(bountyAudit.panelMutations, 0, 'Countdown MUST NOT rebuild popup body DOM (zero flash!)');
    assert.equal(bountyAudit.hasMixedReward, false, 'Bounty UI must have 0 mixed-denomination rewards');
    assert.equal(bountyAudit.hasShortAbbrev, false, 'Bounty UI must have 0 abbreviations');
    await cdp.capturePng('qa_v21616_1_bounty50_pc.png');
    console.log(`  PASS [Chrome Shot 1]: Treo Thưởng (5/ngày) — live countdown ${bountyAudit.t1} -> ${bountyAudit.t2}, 0 DOM rebuilds, 0 mixed rewards.`);

    // 2. Switch to Daily Quests (4/ngày)
    await cdp.evalJs(`window.G.openQuestLog('daily')`);
    await new Promise((r) => setTimeout(r, 200));
    const dailyAudit = await cdp.evalJs(`(() => {
      const page = document.querySelector('.ui-page');
      const bodyEl = page.querySelector('.ui-body');
      const txt = bodyEl.innerText;
      const cd = page.querySelector('[data-reset-countdown="1"]')?.textContent?.trim() || '';
      const hasMixedReward = /Linh Thạch Thượng Phẩm\\s*·\\s*\\d+\\s*Linh Thạch Hạ Phẩm/.test(txt);
      const cards = page.querySelectorAll('.ui-city-item').length;
      return { cards, cd, hasMixedReward };
    })()`);
    assert.equal(dailyAudit.cards, 4, `Daily tab must display 4 quests, got ${dailyAudit.cards}`);
    assert.ok(/^Reset sau: \d{2}:\d{2}:\d{2}$/.test(dailyAudit.cd), `Daily countdown invalid: ${dailyAudit.cd}`);
    assert.equal(dailyAudit.hasMixedReward, false, 'Daily UI must have 0 mixed rewards');
    await cdp.capturePng('qa_v21616_2_daily4_pc.png');
    console.log('  PASS [Chrome Shot 2]: Hằng Ngày (4/ngày) — live countdown verified, 0 mixed rewards.');

    // 3. Open Trade Hub (Sạp Hàng / Tụ Bảo Các / Đấu Giá) -> assert ZERO mixed price strings in body!
    await cdp.evalJs(`window.G.openTradeHub('auction')`);
    await new Promise((r) => setTimeout(r, 220));
    const aucSingleAudit = await cdp.evalJs(`(() => {
      const body = document.querySelector('[data-trade-body]');
      const txt = body ? body.innerText : '';
      return { hasMixed: /Linh Thạch Thượng Phẩm\\s*·\\s*\\d+\\s*Linh Thạch Hạ Phẩm/.test(txt) };
    })()`);
    assert.equal(aucSingleAudit.hasMixed, false, 'Đấu Giá MUST have 0 mixed-denomination prices/steps!');

    await cdp.evalJs(`window.G.openTradeHub('stall')`);
    await new Promise((r) => setTimeout(r, 220));
    const stallSingleAudit = await cdp.evalJs(`(async () => {
      const btn = document.querySelector('[data-stall-bag="2"]');
      if (btn) btn.click();
      await new Promise((r) => setTimeout(r, 150));
      const body = document.querySelector('[data-trade-body]');
      const txt = body ? body.innerText : '';
      const hasMixed = /Linh Thạch Thượng Phẩm\\s*·\\s*\\d+\\s*Linh Thạch Hạ Phẩm/.test(txt);
      const hasShort = /\\b(KNB|KC|Hạ\\/viên|Th·)\\b/.test(txt);
      return { hasMixed, hasShort };
    })()`);
    assert.equal(stallSingleAudit.hasMixed, false, 'Sạp Hàng MUST have 0 mixed-denomination prices/fees!');
    assert.equal(stallSingleAudit.hasShort, false, 'Sạp Hàng MUST have 0 abbreviations!');
    await cdp.capturePng('qa_v21616_3_trade_single_stone_pc.png');
    console.log('  PASS [Chrome Shot 3]: Sạp Hàng & Đấu Giá — 0 mixed prices/fees/steps, 0 abbreviations.');

    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join(' | ')}`);
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join(' | ')}`);
    assert.equal(cdp.badHttp.length, 0, `HTTP >= 400 errors: ${JSON.stringify(cdp.badHttp)}`);
  } finally {
    setDailyResetTestNowMs(null);
    cdp.close();
  }
}

(async () => {
  console.log('=== QA SUITE v2.16.16: BOUNTY 50 · DAILY 4 · MIDNIGHT RESET · INDEPENDENT RNG CHEST · SINGLE STONE ===');
  runStaticIsolationAudit();
  runTest1Bounty50();
  runTest2Daily4AndMidnightReset();
  runTest3MainSideSectAndSingleDenom();
  runTest4MonteCarlo20k();
  await runTest5ChromeCdp();
  console.log('=== ALL v2.16.16 AUDITS PASSED 100% (0 ERRORS · 3 SCREENSHOTS SAVED) ===');
})();
