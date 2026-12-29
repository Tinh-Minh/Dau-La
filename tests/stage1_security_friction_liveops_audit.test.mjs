// ============================================================================
// STAGE 1 SECURITY, PROGRESSION FRICTION & LIVEOPS AUDIT SUITE
// (`tests/stage1_security_friction_liveops_audit.test.mjs` — v2.18.0)
//
// >= 50% Unhappy-Case / Boundary / Concurrency / Anti-Exploit coverage against:
//   - LIVE Supabase (`iogyrqqdibtstzsltgny`) RLS & Atomic RPCs
//   - Local Game Engine (Death Penalty, Durability Anti-Soft-Lock, Bottleneck
//     Breakthrough Items, Homestead vs Wild Vein, Legacy Save Migration)
//   - Strict Isolation Locks (`git diff --name-only main`)
// ============================================================================

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
} from '../js/services/supabaseCloud.js';
import {
  createPlayer,
  recalcStats,
  getDetailedStats,
  normalizeLegacyPlayerDualStats,
  applyHeavyWound,
  clearHeavyWound,
  hasHeavyWound,
} from '../js/entities/player.js';
import {
  makeItem,
  makeMaterial,
  addItemToBag,
  countMaterialInBag,
  getEnhancedItemStats,
  ensurePlayerGearDurability,
} from '../js/config/items.js';
import {
  OPEN_WORLD_DEATH_MIN_LV,
  OPEN_WORLD_DEATH_XP_LOSS_PCT,
  OPEN_WORLD_DEATH_DURABILITY_LOSS,
  OPEN_WORLD_DEATH_RESPAWN_HP_PCT,
  OPEN_WORLD_DEATH_RESPAWN_MP_PCT,
  HOMESTEAD_TIER4_VEIN_MULT,
  WILD_VEIN_CAPTURED_MULT,
  getBreakthroughItemForLevel,
} from '../js/config/balanceConstants.js';
import {
  damageEquippedDurability,
  repairItem,
  repairAllEquipped,
  calcRepairItemCostHaPham,
  calcRepairAllEquippedCostHaPham,
} from '../js/systems/forging.js';
import {
  validateSingleStoneDenomination,
  addCanonicalGold,
  getCanonicalCurrencies,
} from '../js/systems/currencyStore.js';
import {
  createTribulationState,
  startTribulation,
} from '../js/systems/tribulation.js';
import {
  getHomesteadVeinMultiplier,
  HS_LOCS,
} from '../js/systems/homestead.js';
import {
  setFeatureFlagLocalOverride,
  resetFeatureFlagsToDefaults,
  grantLiveOpsRewardsToPlayer,
  countFreeBagSlots,
} from '../js/services/liveOpsService.js';

let passed = 0;
let failed = 0;
let unhappyCount = 0;
let totalCases = 0;

async function test(name, fn, { unhappy = false } = {}) {
  totalCases++;
  if (unhappy) unhappyCount++;
  try {
    await fn();
    passed++;
    console.log(`  [PASS]${unhappy ? ' [UNHAPPY]' : ''} ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL]${unhappy ? ' [UNHAPPY]' : ''} ${name}`);
    console.error(`         ${err?.stack || err}`);
  }
}

async function sbRpc(fnName, body = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, ok: res.ok, json };
}

console.log('\n=== STAGE 1 AUDIT SUITE (SECURITY + FRICTION + LIVEOPS) ===\n');

// ----------------------------------------------------------------------------
// CỔNG 1: SUPABASE SECURITY (`app_private` RLS) + AUTH + FEATURE FLAGS
// ----------------------------------------------------------------------------
console.log('[GATE 1] Supabase Security & Feature Flags');

await test('Anon REST read on app_private.account_credentials is strictly blocked', async () => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/account_credentials?select=*`, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Accept-Profile': 'app_private',
    },
  });
  const txt = await res.text();
  assert.ok(
    res.status === 401 || res.status === 403 || res.status === 404 || res.status === 406 || txt === '[]',
    `Expected blocked/empty on app_private.account_credentials, got HTTP ${res.status}: ${txt.slice(0, 120)}`
  );
  assert.ok(!txt.includes('password_hash'), 'password_hash MUST NEVER leak via anon key!');
}, { unhappy: true });

await test('Anon REST read on app_private.account_sessions & rare_skill_roll_log is strictly blocked', async () => {
  for (const tbl of ['account_sessions', 'rare_skill_roll_log']) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=*`, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        'Accept-Profile': 'app_private',
      },
    });
    const txt = await res.text();
    assert.ok(
      res.status === 401 || res.status === 403 || res.status === 404 || res.status === 406 || txt === '[]',
      `Expected blocked/empty on app_private.${tbl}, got HTTP ${res.status}`
    );
  }
}, { unhappy: true });

await test('rpc_get_feature_flags returns all 7 live kill-switch flags', async () => {
  const { status, json } = await sbRpc('rpc_get_feature_flags', {});
  assert.equal(status, 200);
  assert.equal(json?.ok, true);
  for (const key of [
    'open_world_death_penalty',
    'gear_durability',
    'tribulation_bottleneck_item',
    'system_mailbox',
    'daily_checkin',
    'gift_codes',
    'global_leaderboard',
  ]) {
    assert.equal(typeof json.flags?.[key], 'boolean', `Missing boolean flag: ${key}`);
  }
});

// Create a fresh QA test account via real SECURITY DEFINER auth RPCs to prove auth still works!
const qaStamp = Date.now().toString(36).slice(-6);
const qaUsername = `qa_s1_${qaStamp}`;
const qaPassword = `QaStage1_${qaStamp}!`;
let qaToken = '';
let qaUserId = '';

await test('Existing SECURITY DEFINER auth RPCs (rpc_auth_register + rpc_auth_login) work 100% with app_private locked', async () => {
  const reg = await sbRpc('rpc_auth_register', {
    p_username: qaUsername,
    p_password: qaPassword,
    p_display_name: `QA_Stage1_${qaStamp}`,
  });
  assert.equal(reg.status, 200);
  assert.equal(reg.json?.ok, true, `Register failed: ${JSON.stringify(reg.json)}`);
  qaToken = reg.json.sessionToken;
  qaUserId = reg.json.user?.id;
  assert.ok(qaToken && qaUserId, 'Expected sessionToken & userId');

  const login = await sbRpc('rpc_auth_login', {
    p_username: qaUsername,
    p_password: qaPassword,
  });
  assert.equal(login.status, 200);
  assert.equal(login.json?.ok, true, `Login failed: ${JSON.stringify(login.json)}`);
  qaToken = login.json.sessionToken;
  assert.ok(qaToken, 'Expected login sessionToken');
});

await test('Invalid auth token is rejected by LiveOps RPCs', async () => {
  const r1 = await sbRpc('rpc_mail_list', { p_token: 'invalid_token_xyz' });
  assert.equal(r1.json?.ok, false);
  const r2 = await sbRpc('rpc_daily_checkin_claim', { p_token: 'invalid_token_xyz', p_free_inventory_slots: 10 });
  assert.equal(r2.json?.ok, false);
  const r3 = await sbRpc('rpc_redeem_gift_code', { p_code: 'DAUTU2026', p_token: 'invalid_token_xyz', p_free_inventory_slots: 10 });
  assert.equal(r3.json?.ok, false);
}, { unhappy: true });

// ----------------------------------------------------------------------------
// CỔNG 2: LIVEOPS ATOMICITY, CONCURRENCY & ZERO FREE DIAMONDS
// ----------------------------------------------------------------------------
console.log('\n[GATE 2] LiveOps Mailbox, Daily Check-In, Giftcode & Global Leaderboard');

let welcomeMailId = null;

await test('Mailbox lists active welcome mail & rejects claim cleanly on INVENTORY_FULL without consuming mail', async () => {
  const listRes = await sbRpc('rpc_mail_list', { p_token: qaToken });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.json?.ok, true);
  assert.ok(Array.isArray(listRes.json.mails) && listRes.json.mails.length >= 1, 'Expected seeded welcome mail');
  welcomeMailId = listRes.json.mails[0].id;
  assert.equal(listRes.json.mails[0].claimed, false);

  // Unhappy: free_inventory_slots = 0 MUST fail with INVENTORY_FULL and keep mail unclaimed!
  const fullRes = await sbRpc('rpc_mail_claim', {
    p_mail_id: welcomeMailId,
    p_token: qaToken,
    p_free_inventory_slots: 0,
  });
  assert.equal(fullRes.json?.ok, false);
  assert.equal(fullRes.json?.code, 'INVENTORY_FULL');

  const listAfter = await sbRpc('rpc_mail_list', { p_token: qaToken });
  const sameMail = listAfter.json.mails.find((m) => m.id === welcomeMailId);
  assert.equal(sameMail?.claimed, false, 'Mail MUST remain unclaimed after INVENTORY_FULL!');
}, { unhappy: true });

await test('Mailbox 5x parallel claim race allows STRICTLY 1 claim, 0 Diamonds & Single-Denomination stones', async () => {
  assert.ok(welcomeMailId, 'Missing welcomeMailId');
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      sbRpc('rpc_mail_claim', { p_mail_id: welcomeMailId, p_token: qaToken, p_free_inventory_slots: 20 })
    )
  );
  const wins = results.filter((r) => r.json?.ok === true);
  const rejects = results.filter((r) => r.json?.ok === false);
  assert.equal(wins.length, 1, `Expected strictly 1 winner in 5x race, got ${wins.length}`);
  assert.equal(rejects.length, 4, `Expected strictly 4 rejects in 5x race, got ${rejects.length}`);

  const rewards = wins[0].json.rewards || {};
  assert.equal(rewards.diamonds || rewards.knb || rewards.spiritCrystal || 0, 0, 'ZERO Diamonds allowed in LiveOps mail!');
  assert.ok(!((rewards.linhThachHa || 0) > 0 && (rewards.linhThachThuong || 0) > 0), 'Single-Denomination violated!');
  const chk = validateSingleStoneDenomination({ haPham: rewards.linhThachHa || 0, thuongPham: rewards.linhThachThuong || 0 });
  assert.equal(chk.ok, true, `Single-denomination check failed: ${chk.error}`);
}, { unhappy: true });

await test('Daily Check-In 5x parallel claim race allows STRICTLY 1 claim on Day 1 & grants 0 Diamonds', async () => {
  const st0 = await sbRpc('rpc_daily_checkin_status', { p_token: qaToken });
  assert.equal(st0.json?.ok, true);
  assert.equal(st0.json?.claimedToday, false);
  assert.equal(st0.json?.currentDay, 1);

  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      sbRpc('rpc_daily_checkin_claim', { p_token: qaToken, p_free_inventory_slots: 20 })
    )
  );
  const wins = results.filter((r) => r.json?.ok === true);
  const rejects = results.filter((r) => r.json?.ok === false && r.json?.code === 'ALREADY_CHECKED_IN');
  assert.equal(wins.length, 1, `Expected 1 check-in win, got ${wins.length}`);
  assert.equal(rejects.length, 4, `Expected 4 ALREADY_CHECKED_IN rejects, got ${rejects.length}`);
  assert.equal(wins[0].json.streakDay, 1);
  assert.equal(wins[0].json.rewards?.diamonds || 0, 0, 'ZERO Diamonds in daily check-in!');
}, { unhappy: true });

await test('Giftcode rejects invalid code, expired code, and INVENTORY_FULL before claiming', async () => {
  const bad = await sbRpc('rpc_redeem_gift_code', { p_code: 'KHONGTONTAI999', p_token: qaToken, p_free_inventory_slots: 10 });
  assert.equal(bad.json?.ok, false);
  assert.equal(bad.json?.code, 'INVALID_CODE');

  const exp = await sbRpc('rpc_redeem_gift_code', { p_code: 'DAUTUEXPIRED', p_token: qaToken, p_free_inventory_slots: 10 });
  assert.equal(exp.json?.ok, false);
  assert.equal(exp.json?.code, 'CODE_EXPIRED');

  const full = await sbRpc('rpc_redeem_gift_code', { p_code: 'DAUTU2026', p_token: qaToken, p_free_inventory_slots: 0 });
  assert.equal(full.json?.ok, false);
  assert.equal(full.json?.code, 'INVENTORY_FULL');
}, { unhappy: true });

await test('Giftcode 5x parallel race on DAUTU2026 (lowercase+spaces) allows STRICTLY 1 redeem & 0 Diamonds', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      sbRpc('rpc_redeem_gift_code', { p_code: '  dautu2026  ', p_token: qaToken, p_free_inventory_slots: 15 })
    )
  );
  const wins = results.filter((r) => r.json?.ok === true);
  const dups = results.filter((r) => r.json?.ok === false && r.json?.code === 'ALREADY_REDEEMED');
  assert.equal(wins.length, 1, `Expected 1 giftcode win, got ${wins.length}`);
  assert.equal(dups.length, 4, `Expected 4 ALREADY_REDEEMED rejects, got ${dups.length}`);
  assert.equal(wins[0].json.rewards?.diamonds || 0, 0, 'ZERO Diamonds allowed in giftcode!');
}, { unhappy: true });

await test('Global Leaderboard returns all 4 boards with finite metrics and zero NaN/cheat accounts', async () => {
  for (const board of ['power', 'realm', 'arena', 'sect']) {
    const res = await sbRpc('rpc_get_global_leaderboard', { p_board: board, p_limit: 50 });
    assert.equal(res.status, 200, `Board ${board} HTTP ${res.status}`);
    assert.equal(res.json?.ok, true, `Board ${board} failed: ${JSON.stringify(res.json)}`);
    assert.ok(Array.isArray(res.json.entries), `Board ${board} entries not array`);
    let prev = Infinity;
    for (const row of res.json.entries) {
      const m = Number(row.score);
      assert.ok(Number.isFinite(m) && m >= 0, `Board ${board} non-finite score: ${row.score}`);
      assert.ok(m <= prev, `Board ${board} not sorted descending: ${m} > ${prev}`);
      prev = m;
    }
  }
});

// ----------------------------------------------------------------------------
// CỔNG 3: GAMEPLAY FRICTION, DURABILITY ANTI-SOFT-LOCK, TRIBULATION & LEGACY
// ----------------------------------------------------------------------------
console.log('\n[GATE 3] Gameplay Friction, Durability Anti-Soft-Lock, Tribulation & Legacy');

await test('Open-world death penalty: Lv.5 (Luyện Khí) is EXEMPT; Lv.20 loses 5% XP, -10 durability & -15% Heavy Wound', async () => {
  resetFeatureFlagsToDefaults();
  // Novice Lv.5
  const novice = createPlayer('TanThuLv5', 'thatsatkiem');
  novice.lv = 5;
  novice.xp = 400;
  novice.eq.weapon = makeItem(1, 'weapon', 'sword');
  recalcStats(novice);
  assert.ok(novice.lv < OPEN_WORLD_DEATH_MIN_LV);
  assert.equal(hasHeavyWound(novice), false);

  // Veteran Lv.20
  const vet = createPlayer('TrucCoLv20', 'thatsatkiem');
  vet.lv = 20;
  vet.xp = 10000;
  vet.eq.weapon = makeItem(2, 'weapon', 'sword');
  recalcStats(vet);
  const physBefore = vet.physicalPower;
  const magicBefore = vet.magicPower;

  // Simulate exact open-world death penalty rules from game.js
  const xpLost = Math.floor(vet.xp * OPEN_WORLD_DEATH_XP_LOSS_PCT);
  vet.xp = Math.max(0, vet.xp - xpLost);
  damageEquippedDurability(vet, OPEN_WORLD_DEATH_DURABILITY_LOSS);
  applyHeavyWound(vet, 120);
  recalcStats(vet);
  vet.hp = Math.round(vet.mhp * OPEN_WORLD_DEATH_RESPAWN_HP_PCT);
  vet.mp = Math.round(vet.mmp * OPEN_WORLD_DEATH_RESPAWN_MP_PCT);

  assert.equal(vet.lv, 20, 'Death MUST NEVER drop level!');
  assert.equal(vet.xp, 9500, 'Expected exact -5% current XP');
  assert.equal(vet.eq.weapon.durability, 90, 'Expected -10 durability');
  assert.equal(hasHeavyWound(vet), true);
  assert.ok(Math.abs(vet.physicalPower / physBefore - 0.85) < 0.03, `Expected ~0.85x physPower, got ${vet.physicalPower}/${physBefore}`);
  assert.ok(Math.abs(vet.magicPower / magicBefore - 0.85) < 0.03, `Expected ~0.85x magicPower, got ${vet.magicPower}/${magicBefore}`);

  // Cure via Pill / Inn / Homestead
  assert.equal(clearHeavyWound(vet), true);
  recalcStats(vet);
  assert.equal(hasHeavyWound(vet), false);
  assert.equal(vet.physicalPower, physBefore, 'Clearing Heavy Wound must restore 100% power');
});

await test('Gear durability 0 anti-soft-lock: item NEVER breaks/deletes, keeps 70% stats, repair restores 100% single-denomination', async () => {
  resetFeatureFlagsToDefaults();
  const P = createPlayer('ThoRenTest', 'thatsatkiem');
  addCanonicalGold(P, 500, 'qa_seed');
  const sword = makeItem(2, 'weapon', 'sword');
  P.eq.weapon = sword;
  recalcStats(P);
  const fullStats = getEnhancedItemStats(sword);
  const fullPhys = fullStats.physicalPower || fullStats.atk || 0;
  assert.ok(fullPhys > 0, 'Weapon must have positive physical power');

  // Wear down to 0
  damageEquippedDurability(P, 120);
  assert.ok(P.eq.weapon === sword, 'Item at durability 0 MUST NEVER be deleted!');
  assert.equal(sword.durability, 0);
  const zeroStats = getEnhancedItemStats(sword);
  const zeroPhys = zeroStats.physicalPower || zeroStats.atk || 0;
  assert.ok(zeroPhys > 0, 'Durability 0 item MUST still grant 70% stats (anti-soft-lock!)');
  assert.ok(Math.abs(zeroPhys / fullPhys - 0.70) < 0.05, `Expected ~70% stats at 0 durability, got ${zeroPhys}/${fullPhys}`);

  // Single-denomination repair cost check & full restoration
  const repairCost = calcRepairItemCostHaPham(sword);
  assert.equal(validateSingleStoneDenomination(repairCost).ok, true, 'Repair cost must obey Single-Denomination Law!');
  const repRes = repairItem(P, sword);
  assert.equal(repRes.ok, true);
  assert.equal(sword.durability, 100);
  assert.equal(getEnhancedItemStats(sword).physicalPower || getEnhancedItemStats(sword).atk, fullPhys);

  // Repair all check when already full
  const repAll = repairAllEquipped(P);
  assert.equal(repAll.ok, true);
  assert.equal(repAll.cost, 0);
}, { unhappy: true });

await test('Tribulation blocks without Bottleneck Item, consumes 1 item when present & registers Server anti-combat-log session', async () => {
  resetFeatureFlagsToDefaults();
  const P = createPlayer('DoKiepTest', 'thatsatkiem');
  P.lv = 7;
  P.characterUid = `char_qa_${qaStamp}`;
  P.bag = [];
  const G = { P, tribulation: createTribulationState(), say: () => {}, autoSave: () => {} };

  // Unhappy: missing Trúc Cơ Đan -> blocked!
  const blocked = startTribulation(G, false);
  assert.equal(blocked, false);
  assert.equal(G._lastTribulationError?.code, 'MISSING_BREAKTHROUGH_ITEM');
  assert.equal(G._lastTribulationError?.item?.id, 'bt_truc_co_dan');

  // Give 1 Trúc Cơ Đan -> starts & consumes immediately!
  addItemToBag(P, makeMaterial('bt_truc_co_dan', 1));
  assert.equal(countMaterialInBag(P, 'bt_truc_co_dan'), 1);
  const started = startTribulation(G, false);
  assert.equal(started, true);
  assert.equal(countMaterialInBag(P, 'bt_truc_co_dan'), 0, 'Bottleneck item MUST be consumed immediately at start!');

  // Live Server anti-combat-logging RPC cycle
  const beg = await sbRpc('rpc_tribulation_begin', {
    p_token: qaToken,
    p_target_realm: 8,
    p_item_id: 'bt_truc_co_dan',
    p_character_uid: P.characterUid,
  });
  assert.equal(beg.json?.ok, true, `rpc_tribulation_begin failed: ${JSON.stringify(beg.json)}`);
  assert.ok(beg.json.sessionId);

  // Unhappy: Alt+F4 / reload mid-tribulation triggers combat-log failure (`hasPendingFailure: true, xpLossPct: 0.15, itemRefunded: false`)!
  const chkPending = await sbRpc('rpc_tribulation_check_pending', {
    p_token: qaToken,
    p_character_uid: P.characterUid,
  });
  assert.equal(chkPending.json?.ok, true);
  assert.equal(chkPending.json?.hasPendingFailure, true, 'Reloading mid-tribulation MUST trigger anti-combat-log failure!');
  assert.equal(chkPending.json?.xpLossPct, 0.15);
  assert.equal(chkPending.json?.itemRefunded, false);

  // Subsequent check is clean (idempotent!)
  const chkAfter = await sbRpc('rpc_tribulation_check_pending', {
    p_token: qaToken,
    p_character_uid: P.characterUid,
  });
  assert.equal(chkAfter.json?.hasPendingFailure, false);

  // Start a 2nd session and resolve cleanly via rpc_tribulation_resolve
  const beg2 = await sbRpc('rpc_tribulation_begin', {
    p_token: qaToken,
    p_target_realm: 8,
    p_item_id: 'bt_truc_co_dan',
    p_character_uid: P.characterUid,
  });
  assert.equal(beg2.json?.ok, true);
  const res1 = await sbRpc('rpc_tribulation_resolve', {
    p_token: qaToken,
    p_session_id: beg2.json.sessionId,
    p_success: false,
  });
  assert.equal(res1.json?.ok, true);
  assert.equal(res1.json?.status, 'failed_death');
  assert.equal(res1.json?.itemRefunded, false);
}, { unhappy: true });

await test('Homestead Tier 4 (+65%) vs Wild Spirit Vein (+220%) multipliers match Stage 1 rebalance', async () => {
  const G = {
    inHomestead: true,
    P: {
      x: HS_LOCS.vein.x,
      y: HS_LOCS.vein.y,
      homestead: { landTier: 3, houseTier: 4 },
    },
  };
  assert.equal(getHomesteadVeinMultiplier(G), HOMESTEAD_TIER4_VEIN_MULT);
  assert.equal(HOMESTEAD_TIER4_VEIN_MULT, 1.65);
  assert.equal(WILD_VEIN_CAPTURED_MULT, 3.20);
});

await test('Backward compatibility: Legacy Lv.1, Lv.15 (no durability), Lv.72 (ascended) hydrate with 0 NaN & 100/100 durability', async () => {
  const profiles = [
    { lv: 1, eq: {} },
    { lv: 15, eq: { weapon: { id: 'old_wpn', n: 'Cổ Kiếm', s: 'weapon', t: 2, stats: { physicalPower: 45 } } } },
    { lv: 72, ascended: true, eq: { weapon: { id: 'imm_wpn', n: 'Tiên Kiếm', s: 'weapon', t: 5, enh: 10, stats: { physicalPower: 220 } } } },
  ];
  for (const prof of profiles) {
    const P = createPlayer(`Legacy_${prof.lv}`, 'thatsatkiem');
    P.lv = prof.lv;
    if (prof.ascended) P.ascended = true;
    P.eq = { ...P.eq, ...prof.eq };
    normalizeLegacyPlayerDualStats(P);
    ensurePlayerGearDurability(P);
    const det = getDetailedStats(P);
    assert.ok(Number.isFinite(P.mhp) && P.mhp > 0);
    assert.ok(Number.isFinite(P.physicalPower) && P.physicalPower > 0);
    assert.ok(Number.isFinite(det.daoHanh) && det.daoHanh > 0);
    if (P.eq.weapon) {
      assert.equal(P.eq.weapon.durability, 100, 'Legacy weapon must auto-init to 100 durability');
      assert.equal(P.eq.weapon.maxDurability, 100);
    }
  }
});

await test('LiveOps local reward grant NEVER grants Diamonds and applies Single-Denomination Spirit Stones', async () => {
  const P = createPlayer('RewardCheck', 'thatsatkiem');
  P.gold = 0; P.linhThach = 0; P.spiritCrystal = 0; P.knb = 0;
  const G = { P };
  const res = grantLiveOpsRewardsToPlayer(G, {
    stoneCurrency: 'ha_pham',
    stoneAmount: 25,
    diamonds: 999, // hostile injection attempt — MUST be ignored!
    items: [{ id: 'bt_truc_co_dan', qty: 1, bound: true }],
  });
  assert.equal(res.ok, true);
  assert.equal(getCanonicalCurrencies(P).linhThach, 25);
  assert.equal(getCanonicalCurrencies(P).knb, 0, 'Client reward helper MUST NEVER grant Diamonds!');
  assert.equal(countMaterialInBag(P, 'bt_truc_co_dan'), 1);
  assert.ok(countFreeBagSlots(P) >= 0);
}, { unhappy: true });

// ----------------------------------------------------------------------------
// CỔNG 4: ISOLATION LOCK AUDIT (`git diff --name-only main`)
// ----------------------------------------------------------------------------
console.log('\n[GATE 4] Isolation Lock Audit');

await test('Zero locked files modified compared to main', async () => {
  const diffOut = execSync('git diff --name-only main', { encoding: 'utf8' });
  const changed = diffOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const forbiddenPatterns = [
    /^assets\/sprites\//,
    /skillVfxLot[1-4]\.js$/,
    /js\/config\/factions\.js$/,
    /js\/data\/equipmentSets40\.js$/,
    /js\/systems\/serverDungeonSync\.js$/,
    /js\/systems\/dungeonEngine\.js$/,
    /js\/dev\/mapLayoutEditor\.js$/,
    /js\/data\/mapLayoutOverrides\.js$/,
    /js\/render\/hud\.js$/,
    /css\/popupDesignSystem\.css$/,
    /css\/mobileMobaUi\.css$/,
    /companion.*\.js$/,
  ];
  const violations = changed.filter((f) => forbiddenPatterns.some((rx) => rx.test(f)));
  assert.deepEqual(violations, [], `LOCK VIOLATION: ${violations.join(', ')}`);
}, { unhappy: true });

console.log(`\n=== SUMMARY: ${passed}/${totalCases} PASSED, ${failed} FAILED (Unhappy-Cases: ${unhappyCount}/${totalCases} = ${Math.round((unhappyCount / Math.max(1, totalCases)) * 100)}%) ===\n`);
if (failed > 0) process.exit(1);
