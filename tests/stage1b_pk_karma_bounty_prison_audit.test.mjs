// ============================================================================
// STAGE 1B AUDIT SUITE: PK ĐỎ · SÁT KHÍ 4 CẤP · TRUY NÃ · THIÊN LAO · TÀN PHẾ · CHỢ ĐEN
// (`tests/stage1b_pk_karma_bounty_prison_audit.test.mjs` — v2.18.1)
//
// >= 50% Unhappy-Case / Anti-Exploit / Concurrency / Boundary tests against:
//   - LIVE Supabase (`iogyrqqdibtstzsltgny`) migration_036 RLS & Atomic RPCs
//   - Local Client Engine (`pkKarmaSystem.js`, `items.js`, `player.js`, `forging.js`,
//     `teleport.js`, `homestead.js`, `dungeonPortalScheduler.js`)
//   - Strict Isolation Locks (`git diff --name-only main`)
// ============================================================================

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/supabaseCloud.js';
import {
  createPlayer,
  recalcStats,
  getDetailedStats,
} from '../js/entities/player.js';
import {
  makeItem,
  makeMaterial,
  getEnhancedItemStats,
} from '../js/config/items.js';
import {
  addCanonicalGold,
  validateSingleStoneDenomination,
} from '../js/systems/currencyStore.js';
import {
  setFeatureFlagLocalOverride,
  resetFeatureFlagsToDefaults,
} from '../js/services/liveOpsService.js';
import {
  ensurePlayerPkState,
  getPkTier,
  isInPrison,
  evaluatePvpLegality,
  checkEscapeBlocked,
  applyLocalCombatLock,
  extractUnlockedBagDrops,
  crippleOneEquippedItem,
  redeemCrippledItem,
  grantBloodlustStack,
  getBloodlustModifiers,
  shouldCityGuardAttackPlayer,
  getRighteousNpcPriceMultiplier,
  isRighteousNpcBlocked,
  setPkTransport,
  applyVictimPvpDeathPenalty,
  resetPkKillTrackingForTest,
} from '../js/systems/pkKarmaSystem.js';
import {
  buildSelfSnapshot,
  dispatchPvpDamage,
  handleIncomingPvpHit,
  ingestBroadcastEventForTest,
  setRealtimeBroadcastInterceptorForTest,
} from '../js/services/realtimeMultiplayer.js';
import { teleportToRegion } from '../js/systems/teleport.js';
import { enterHomestead } from '../js/systems/homestead.js';
import { requestEnterDungeon100Portal } from '../js/systems/dungeonPortalScheduler.js';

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

async function createQaAccount(prefix) {
  const stamp = `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 5)}`;
  const u = `${prefix}_${stamp}`.slice(0, 20);
  const pw = `Qa1b_${stamp}!`;
  const r = await sbRpc('rpc_auth_register', {
    p_username: u,
    p_password: pw,
    p_display_name: `QA_${prefix}_${stamp}`,
  });
  assert.equal(r.json?.ok, true, `Failed creating QA account ${u}: ${JSON.stringify(r.json)}`);
  return { username: u, userId: r.json.user.id, token: r.json.sessionToken };
}

console.log('\n=== STAGE 1B AUDIT SUITE (PK ĐỎ · SÁT KHÍ · TRUY NÃ · THIÊN LAO · CHỢ ĐEN) ===\n');

// Create 4 live QA accounts: Killer (Ma Đầu), Victim (Nạn Nhân), Hunter (Thợ Săn), AltVictim (Clone/Farm Test)
const accKiller = await createQaAccount('pk_k');
const accVictim = await createQaAccount('pk_v');
const accHunter = await createQaAccount('pk_h');
const accVictim2 = await createQaAccount('pk_x');

// ----------------------------------------------------------------------------
// 1. RLS SECURITY & FEATURE FLAG CHECK
// ----------------------------------------------------------------------------
console.log('[GATE 1] RLS Security & Feature Flag');

await test('Anon REST read on pk_profiles, pk_kill_logs & bounty_board is strictly blocked by RLS', async () => {
  for (const tbl of ['pk_profiles', 'pk_kill_logs', 'bounty_board']) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=*`, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      },
    });
    const txt = await res.text();
    assert.ok(
      res.status === 401 || res.status === 403 || txt === '[]',
      `Expected RLS block on ${tbl}, got HTTP ${res.status}: ${txt.slice(0, 100)}`
    );
  }
}, { unhappy: true });

await test('Feature flag pk_karma_bounty_prison is registered & enabled on live Supabase', async () => {
  const { status, json } = await sbRpc('rpc_get_feature_flags', {});
  assert.equal(status, 200);
  assert.equal(json?.flags?.pk_karma_bounty_prison, true);
});

// ----------------------------------------------------------------------------
// 2. NEWBIE PROTECTION & GRIEFING (>15 LEVEL GAP = x3 KARMA, 0 LOOT/PEARLS/BUFF)
// ----------------------------------------------------------------------------
console.log('\n[GATE 2] Newbie Protection & Anti-Griefing');

await test('Attacking Lv.10 newbie outside war zone is strictly blocked (NEWBIE_PROTECTED) on BOTH Client & Server', async () => {
  const mockG = { pkMode: 'pk', P: createPlayer('CaoThu', 'thatsatkiem') };
  const newbieRp = { id: accVictim.userId, lv: 10, pkKarma: 0 };
  const clientChk = evaluatePvpLegality(mockG, newbieRp, { inWarZone: false });
  assert.equal(clientChk.allowed, false);
  assert.equal(clientChk.code, 'NEWBIE_PROTECTED');

  const srvChk = await sbRpc('rpc_pk_record_aggression', {
    p_token: accKiller.token,
    p_target_account_id: accVictim.userId,
    p_target_lv: 10,
    p_in_war_zone: false,
  });
  assert.equal(srvChk.json?.ok, false);
  assert.equal(srvChk.json?.code, 'NEWBIE_PROTECTED');
}, { unhappy: true });

await test('Lv.70 killing Lv.25 (gap > 15) triggers 3x Karma (+300 straight to Crimson), 0 Blood Pearls, 0 Loot, 0 Bloodlust', async () => {
  const res = await sbRpc('rpc_pk_resolve_kill', {
    p_token: accKiller.token,
    p_victim_account_id: accVictim.userId,
    p_killer_lv: 70,
    p_victim_lv: 25,
    p_same_ip_or_device: false,
    p_same_sect_or_party_or_friend_48h: false,
    p_victim_penalty_ha: 200,
    p_region_id: 2,
    p_pos_x: 3400,
    p_pos_y: 1800,
  });
  assert.equal(res.json?.ok, true, `Kill resolve failed: ${JSON.stringify(res.json)}`);
  assert.equal(res.json.karmaDelta, 300, 'Expected exact 3x Karma (+300)');
  assert.ok(res.json.killerKarmaAfter >= 300, 'Must go straight to Crimson (>= 300)');
  assert.equal(res.json.killerTierAfter, 'crimson');
  assert.equal(res.json.rewardEligible, false);
  assert.equal(res.json.bloodlustAllowed, false);
  assert.equal(res.json.bloodPearlsAwarded, 0);
  assert.equal(res.json.diamondsAwarded, 0);
  assert.equal(Number(res.json.victimPenalty?.dropUnlockedBagPct), 0);

  // Confirm killer now appears on Global Bounty Board!
  const bb = await sbRpc('rpc_pk_get_bounty_board', { p_token: accHunter.token });
  assert.equal(bb.json?.ok, true);
  const found = bb.json.entries.find((e) => e.targetAccountId === accKiller.userId);
  assert.ok(found, 'Crimson killer MUST appear on Global Bounty Board!');
  assert.ok(Number(found.bountyHa) >= 200);
}, { unhappy: true });

// ----------------------------------------------------------------------------
// 3. PK BAITING (PEACE MODE AoE) + SELF-DEFENSE + 5x PARALLEL RACE CONDITION
// ----------------------------------------------------------------------------
console.log('\n[GATE 3] Anti-PK-Baiting, Combat-Log Ghost & 5x Parallel Bounty Race');

await test('Peace Mode AoE near White player deals 0 damage; Self-Defense against Yellow/Red/Crimson gives +0 Karma', async () => {
  const G = { pkMode: 'peace', P: createPlayer('LuongThien', 'thatsatkiem') };
  const whiteRp = { id: 'usr_white_1', lv: 30, pkKarma: 0, yellowUntilMs: 0 };
  const aoeWhite = evaluatePvpLegality(G, whiteRp, { isAoE: true });
  assert.equal(aoeWhite.allowed, false);
  assert.equal(aoeWhite.code, 'PEACE_AOE_PROTECTED');

  const crimsonRp = { id: accKiller.userId, lv: 70, pkKarma: 350, yellowUntilMs: 0 };
  const selfDef = evaluatePvpLegality(G, crimsonRp, { isAoE: false });
  assert.equal(selfDef.allowed, true);
  assert.equal(selfDef.isSelfDefense, true);
}, { unhappy: true });

await test('Combat Lock (45s) blocks Teleport, Homestead & Dungeon; Disconnect marks 30s vulnerable Ghost', async () => {
  const P = createPlayer('ChayTron', 'thatsatkiem');
  P.lv = 35;
  P.homestead = { landTier: 2, houseTier: 2 };
  applyLocalCombatLock(P, 45);
  const G = { P, say: () => {}, unlockedCities: [0, 1] };

  assert.equal(checkEscapeBlocked(G, 'truyền tống').blocked, true);
  assert.equal(teleportToRegion(G, 1), false, 'Teleport MUST be blocked during 45s combat lock');
  assert.equal(enterHomestead(G), false, 'Homestead MUST be blocked during 45s combat lock');
  const dgRes = await requestEnterDungeon100Portal(G, 'dg_001');
  assert.equal(dgRes.ok, false, 'Dungeon MUST be blocked during 45s combat lock');
  assert.equal(dgRes.code, 'COMBAT_LOCKED');

  // Server 30s Disconnect Ghost window
  const ghostRes = await sbRpc('rpc_pk_mark_disconnect_ghost', { p_token: accKiller.token });
  assert.equal(ghostRes.json?.ok, true);
  assert.equal(ghostRes.json?.ghostActive, true);
  assert.ok(Number(ghostRes.json.ghostVulnerableUntilMs) > Date.now());
}, { unhappy: true });

await test('5x Parallel rpc_pk_resolve_kill on Crimson target pays Bounty STRICTLY ONCE (+0 Karma, 0 Diamonds) & imprisons Crimson', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      sbRpc('rpc_pk_resolve_kill', {
        p_token: accHunter.token,
        p_victim_account_id: accKiller.userId,
        p_killer_lv: 65,
        p_victim_lv: 70,
        p_same_ip_or_device: false,
        p_same_sect_or_party_or_friend_48h: false,
      })
    )
  );
  const wins = results.filter((r) => r.json?.ok === true);
  const rejects = results.filter((r) => r.json?.ok === false && r.json?.code === 'ALREADY_RESOLVED');
  assert.equal(wins.length, 1, `Expected STRICTLY 1 bounty winner in 5x race, got ${wins.length}`);
  assert.equal(rejects.length, 4, `Expected STRICTLY 4 ALREADY_RESOLVED rejects, got ${rejects.length}`);

  const win = wins[0].json;
  assert.equal(win.isSelfDefense, true);
  assert.equal(win.karmaDelta, 0, 'Killing Crimson MUST grant +0 Karma!');
  assert.equal(win.righteousDelta, 80);
  assert.ok(Number(win.bountyClaimedHa) >= 200, `Expected bounty >= 200 Hạ, got ${win.bountyClaimedHa}`);
  assert.equal(validateSingleStoneDenomination(Number(win.bountyClaimedHa)).ok, true);
  assert.equal(win.diamondsAwarded, 0, 'ZERO Diamonds from PK/Bounty!');
  assert.equal(win.victimPenalty?.prisonMinutes, 25);
  assert.equal(win.victimPenalty?.prisonTasks, 15);
  assert.equal(win.victimPenalty?.crippleEquipped, true);
}, { unhappy: true });

// ----------------------------------------------------------------------------
// 4. CLONE FARM BLOCK (SAME IP / SAME SECT-PARTY-FRIEND / 3rd KILL IN 24h)
// ----------------------------------------------------------------------------
console.log('\n[GATE 4] Anti-Clone-Farm (IP, Sect/Party/Friend 48h & 24h Repeat Limit)');

await test('Clone Farm blocked for same IP/device & same Sect/Party/Friend 48h -> 0 Pearls, 0 Bounty, 0 Bloodlust', async () => {
  const rIp = await sbRpc('rpc_pk_resolve_kill', {
    p_token: accHunter.token,
    p_victim_account_id: accVictim2.userId,
    p_killer_lv: 30,
    p_victim_lv: 30,
    p_same_ip_or_device: true,
    p_same_sect_or_party_or_friend_48h: false,
  });
  assert.equal(rIp.json?.ok, true);
  assert.equal(rIp.json?.isAntiFarmBlocked, true);
  assert.equal(rIp.json?.blockReason, 'SAME_IP_OR_DEVICE');
  assert.equal(rIp.json?.bloodPearlsAwarded, 0);
  assert.equal(rIp.json?.bloodlustAllowed, false);

  // Fresh victim for same-sect/party/friend 48h test
  const accV3 = await createQaAccount('pk_s');
  const rSect = await sbRpc('rpc_pk_resolve_kill', {
    p_token: accHunter.token,
    p_victim_account_id: accV3.userId,
    p_killer_lv: 30,
    p_victim_lv: 30,
    p_same_ip_or_device: false,
    p_same_sect_or_party_or_friend_48h: true,
  });
  assert.equal(rSect.json?.ok, true);
  assert.equal(rSect.json?.isAntiFarmBlocked, true);
  assert.equal(rSect.json?.blockReason, 'SAME_SECT_PARTY_OR_FRIEND_48H');
  assert.equal(rSect.json?.bloodPearlsAwarded, 0);
  assert.equal(rSect.json?.bloodlustAllowed, false);
}, { unhappy: true });

await test('Fair kill earns Blood Pearls & Bloodlust (+12% Atk, +8% LS, -10% Def); Black Market rejects insufficient & full bag then sells cleanly', async () => {
  const accFairK = await createQaAccount('pk_fk');
  const accFairV1 = await createQaAccount('pk_v1');
  const accFairV2 = await createQaAccount('pk_v2');

  // Unhappy: 0 Blood Pearls cannot buy bm_poison_pill (4 pearls)
  const noPearls = await sbRpc('rpc_pk_buy_black_market', {
    p_token: accFairK.token,
    p_offer_id: 'bm_poison_pill',
    p_free_slots: 10,
  });
  assert.equal(noPearls.json?.ok, false);
  assert.equal(noPearls.json?.code, 'INSUFFICIENT_BLOOD_PEARLS');

  // 2 valid fair kills (same level 35 vs 35) -> 2 + 2 = 4 Blood Pearls!
  const k1 = await sbRpc('rpc_pk_resolve_kill', {
    p_token: accFairK.token,
    p_victim_account_id: accFairV1.userId,
    p_killer_lv: 35,
    p_victim_lv: 35,
  });
  assert.equal(k1.json?.ok, true);
  assert.equal(k1.json?.bloodPearlsAwarded, 2);
  assert.equal(k1.json?.bloodlustAllowed, true);

  const k2 = await sbRpc('rpc_pk_resolve_kill', {
    p_token: accFairK.token,
    p_victim_account_id: accFairV2.userId,
    p_killer_lv: 35,
    p_victim_lv: 35,
  });
  assert.equal(k2.json?.ok, true);
  assert.equal(k2.json?.bloodPearlsAwarded, 2);

  // Unhappy: INVENTORY_FULL blocks Black Market purchase without spending pearls
  const fullBag = await sbRpc('rpc_pk_buy_black_market', {
    p_token: accFairK.token,
    p_offer_id: 'bm_poison_pill',
    p_free_slots: 0,
  });
  assert.equal(fullBag.json?.ok, false);
  assert.equal(fullBag.json?.code, 'INVENTORY_FULL');

  // Happy: valid buy with 4 pearls -> succeeds with 0 Diamonds!
  const buyOk = await sbRpc('rpc_pk_buy_black_market', {
    p_token: accFairK.token,
    p_offer_id: 'bm_poison_pill',
    p_free_slots: 10,
  });
  assert.equal(buyOk.json?.ok, true);
  assert.equal(buyOk.json?.bloodPearlsLeft, 0);
  assert.equal(buyOk.json?.diamondsAwarded, 0);

  // Local Bloodlust stat math check (+12% Power, +8% LS, -10% Def)
  const P = createPlayer('MaTu', 'thatsatkiem');
  P.lv = 35;
  recalcStats(P);
  const pBefore = P.physicalPower;
  const dBefore = P.physicalDef;
  const lsBefore = P.lifeSteal;
  grantBloodlustStack(P);
  assert.equal(getBloodlustModifiers(P).stacks, 1);
  assert.ok(P.physicalPower > pBefore, 'Bloodlust must increase Power');
  assert.ok(P.physicalDef < dBefore, 'Bloodlust must reduce Defense by 10%');
  assert.ok(P.lifeSteal >= lsBefore + 7.5, 'Bloodlust must add +8% LifeSteal');
}, { unhappy: true });

// ----------------------------------------------------------------------------
// 5. DROP PROTECTION & CRIPPLED EQUIPPED ITEM + REDEEM AT FORGE
// ----------------------------------------------------------------------------
console.log('\n[GATE 5] Drop Protection & Crippled Item Anti-Deletion');

await test('Drop protection: bound, questBound, Diamond, uniqueManual & furnace NEVER drop; unlocked materials drop safely', async () => {
  const P = createPlayer('DropSafe', 'thatsatkiem');
  const boundMat = { ...makeMaterial('enhance_stone', 10), bound: true };
  const questMat = { ...makeMaterial('herb_100', 5), questBound: true };
  const diamondDummy = { id: 'dia_1', n: 'Kim Cương', type: 'diamond', stack: 5 };
  const uniqueMan = { ...makeMaterial('bm_blood_shadow_manual', 1), uniqueManual: true };
  const divFurnace = { id: 'fur_1', n: 'Thần Đỉnh', kind: 'furnace', stack: 1 };
  const unlocked1 = makeMaterial('raw_linh_grass', 10);
  const unlocked2 = makeMaterial('raw_iron_ore', 8);
  P.bag = [boundMat, questMat, diamondDummy, uniqueMan, divFurnace, unlocked1, unlocked2];

  const dropped = extractUnlockedBagDrops(P, 0.40, () => 0.1);
  assert.ok(dropped.length >= 1, 'Unlocked material should drop');
  for (const d of dropped) {
    assert.ok(!d.bound && !d.questBound && d.type !== 'diamond' && !d.uniqueManual && d.kind !== 'furnace', 'Protected item leaked into drop!');
  }
  assert.ok(P.bag.includes(boundMat), 'bound item MUST stay in bag');
  assert.ok(P.bag.includes(questMat), 'questBound item MUST stay in bag');
  assert.ok(P.bag.includes(diamondDummy), 'Diamond MUST stay in bag');
  assert.ok(P.bag.includes(uniqueMan), 'uniqueManual MUST stay in bag');
  assert.ok(P.bag.includes(divFurnace), 'furnace MUST stay in bag');
}, { unhappy: true });

await test('Crippled equipped item disables stats WITHOUT deleting gear, and Forge redeem restores 100% stats (Single-Denomination)', async () => {
  const P = createPlayer('CrimsonHero', 'thatsatkiem');
  P.lv = 40;
  addCanonicalGold(P, 1500, 'qa_seed');
  const sword = makeItem(3, 'weapon', 'sword');
  P.eq.weapon = sword;
  recalcStats(P);
  const physFull = P.physicalPower;
  const statsFull = getEnhancedItemStats(sword);
  assert.ok((statsFull.physicalPower || statsFull.atk || 0) > 0);

  const crip = crippleOneEquippedItem(P);
  assert.ok(crip && crip.item === sword);
  assert.equal(P.eq.weapon, sword, 'Crippled weapon MUST NOT be deleted!');
  assert.equal(sword.crippled, true);
  assert.deepEqual(getEnhancedItemStats(sword), {}, 'Crippled item must yield 0 stats');
  assert.ok(P.physicalPower < physFull, 'Player power must drop while weapon is crippled');
  assert.equal(validateSingleStoneDenomination(crip.redeemCostHa).ok, true);

  const rd = redeemCrippledItem(P, sword);
  assert.equal(rd.ok, true);
  assert.equal(sword.crippled, false);
  assert.equal(P.physicalPower, physFull, 'Redeeming crippled item must restore 100% power');
}, { unhappy: true });

// ----------------------------------------------------------------------------
// 6. PRISON WORK (5s ANTI-MACRO COOLDOWN), BAIL & KARMA CLEANSE (NO IDLE/OFFLINE DECAY)
// ----------------------------------------------------------------------------
console.log('\n[GATE 6] Prison Work Cooldown, Bail & Karma Cleanse Rules');

await test('Karma NEVER decays via idle/offline/safe_city; Prison Work enforces 5s cooldown; Bail keeps 70% Karma', async () => {
  // Unhappy: offline / safe_city / idle cleanse MUST fail!
  for (const badSrc of ['offline', 'safe_city', 'idle']) {
    const badRes = await sbRpc('rpc_pk_cleanse_karma', {
      p_token: accKiller.token,
      p_source: badSrc,
      p_amount: 1,
    });
    assert.equal(badRes.json?.ok, false);
    assert.equal(badRes.json?.code, 'INVALID_CLEANSE_SOURCE');
  }

  // accKiller is currently in Prison from Gate 3!
  const st0 = await sbRpc('rpc_pk_get_state', { p_token: accKiller.token });
  assert.equal(st0.json?.inPrison, true);
  const karmaBeforeWork = st0.json.pkKarma;

  // 1st Prison Work succeeds (-20 Karma, -90s)
  const w1 = await sbRpc('rpc_pk_prison_work', { p_token: accKiller.token });
  assert.equal(w1.json?.ok, true, `Prison work 1 failed: ${JSON.stringify(w1.json)}`);
  assert.equal(w1.json?.pkKarma, karmaBeforeWork - 20);

  // Unhappy: immediate 2nd spam click < 5s MUST be blocked (WORK_COOLDOWN)!
  const wSpam = await sbRpc('rpc_pk_prison_work', { p_token: accKiller.token });
  assert.equal(wSpam.json?.ok, false);
  assert.equal(wSpam.json?.code, 'WORK_COOLDOWN');

  // Bail releases prisoner early at 3x single-denomination cost, but does NOT wipe karma to 0!
  const bail = await sbRpc('rpc_pk_prison_bail', { p_token: accKiller.token });
  assert.equal(bail.json?.ok, true);
  assert.equal(bail.json?.released, true);
  assert.equal(validateSingleStoneDenomination(Number(bail.json.bailCostHa)).ok, true);
  assert.ok(bail.json.pkKarma > 0, 'Prison bail MUST NOT wipe all Karma cleanly!');

  // Legitimate cleanse via Tịnh Tâm Đan (-60) & Monster Kill (-5)
  const kBeforePill = bail.json.pkKarma;
  const cPill = await sbRpc('rpc_pk_cleanse_karma', { p_token: accKiller.token, p_source: 'tinh_tam_dan', p_amount: 1 });
  assert.equal(cPill.json?.ok, true);
  assert.equal(cPill.json?.pkKarma, Math.max(0, kBeforePill - 60));

  const cMob = await sbRpc('rpc_pk_cleanse_karma', { p_token: accKiller.token, p_source: 'monster_kill', p_amount: 1 });
  assert.equal(cMob.json?.ok, true);
  assert.equal(cMob.json?.pkKarma, Math.max(0, cPill.json.pkKarma - 5));
}, { unhappy: true });

// ----------------------------------------------------------------------------
// 7. BACKWARD COMPATIBILITY, GUARD/NPC REACTION, KILL SWITCH & ISOLATION LOCK
// ----------------------------------------------------------------------------
console.log('\n[GATE 7] Legacy Save Compatibility, Guards/NPC, Kill Switch & Isolation Lock');

await test('Legacy Stage 1 saves (Lv.1, Lv.15, Lv.72) hydrate PK state cleanly with 0 NaN & Kill Switch toggles safely', async () => {
  resetFeatureFlagsToDefaults();
  for (const lv of [1, 15, 72]) {
    const P = createPlayer(`Legacy_${lv}`, 'thatsatkiem');
    P.lv = lv;
    delete P.pkKarma;
    delete P.bloodPearls;
    ensurePlayerPkState(P);
    recalcStats(P);
    const det = getDetailedStats(P);
    assert.equal(P.pkKarma, 0);
    assert.equal(getPkTier(P), 'white');
    assert.ok(Number.isFinite(det.daoHanh) && det.daoHanh > 0);
  }

  // Guard & Righteous NPC reaction on Red (150) & Crimson (350)
  const P = createPlayer('GuardTest', 'thatsatkiem');
  P.pkKarma = 150;
  assert.equal(shouldCityGuardAttackPlayer({ P }), true);
  assert.equal(getRighteousNpcPriceMultiplier(P), 1.40);
  assert.equal(isRighteousNpcBlocked(P), false);
  P.pkKarma = 350;
  assert.equal(isRighteousNpcBlocked(P), true);

  // Kill Switch OFF pauses PK system safely
  setFeatureFlagLocalOverride('pk_karma_bounty_prison', false);
  assert.equal(getPkTier(P), 'white');
  assert.equal(shouldCityGuardAttackPlayer({ P }), false);
  assert.equal(isRighteousNpcBlocked(P), false);
  resetFeatureFlagsToDefaults();
}, { unhappy: true });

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

// ============================================================================
// GATE 8: END-TO-END 2-CLIENT REAL PK SIMULATION (A kills White B with same_ip=true -> B self-defense kills Red A)
// ============================================================================
console.log('\n[GATE 8] End-to-End 2-Client Real PK Kill Wiring (Snapshots, Karma, Penalties, Prison & Self-Defense)');

await test('E2E 2-Client PK: A (Lv.20 Red PK, same_ip=true) kills White B (Lv.20) -> B loses 5% XP, -10% dur, Heavy Wound; A +100 Karma & Red; then B self-defense kills Red A -> A loses 15% XP & 10m Prison, B +0 Karma', async () => {
  resetPkKillTrackingForTest();
  resetFeatureFlagsToDefaults();

  const makeClient = (id, name, lv, x, y, pkMode) => {
    const P = createPlayer(name, 'thatsatkiem');
    P.lv = lv;
    P.x = x;
    P.y = y;
    recalcStats(P);
    P.hp = 120;
    P.mhp = 600;
    P.mp = 200;
    P.mmp = 200;
    P.xp = 10000;
    const weapon = makeItem('weapon', 1, 0, 'thatsatkiem');
    weapon.durability = 100;
    weapon.maxDurability = 100;
    P.eq.weapon = weapon;
    const rawMat = makeMaterial('herb_10', 10);
    rawMat.bound = false;
    P.bag.push(rawMat);
    const savedReasons = [];
    const notices = [];
    return {
      user: { id, username: id, displayName: name, isGuest: false },
      P,
      sp: { id: 'thatsatkiem', n: 'Thất Sát Kiếm', damageType: 'physical' },
      soulIdx: 3,
      gender: 'male',
      pkMode,
      remotePlayers: new Map(),
      FX: [],
      isSafe: () => false,
      say: (m) => notices.push(m),
      saveNowMilestone: (reason) => savedReasons.push(reason),
      autoSave: () => savedReasons.push('auto'),
      _savedReasons: savedReasons,
      _notices: notices,
      _simulateSameIpForTest: true,
    };
  };

  // Both players stand outside safe city in open world (x=1800, y=1400)
  const G_A = makeClient('acc_e2e_killer_A', 'Huyết Kiếm A', 20, 1800, 1400, 'pk');
  const G_B = makeClient('acc_e2e_victim_B', 'Lương Thiện B', 20, 1840, 1400, 'peace');

  // Verify snapshots carry full accountId, level, pkKarma, pkColor
  const snapA = buildSelfSnapshot(G_A);
  const snapB = buildSelfSnapshot(G_B);
  assert.equal(snapA.accountId, 'acc_e2e_killer_A');
  assert.equal(snapA.level, 20);
  assert.equal(snapA.pkKarma, 0);
  assert.equal(snapA.pkColor, 'white');
  assert.equal(snapB.accountId, 'acc_e2e_victim_B');
  assert.equal(snapB.level, 20);
  assert.equal(snapB.pkKarma, 0);
  assert.equal(snapB.pkColor, 'white');

  // Seed mutual remotePlayers maps from real snapshots
  G_A.remotePlayers.set(snapB.id, { ...snapB, tx: snapB.x, ty: snapB.y });
  G_B.remotePlayers.set(snapA.id, { ...snapA, tx: snapA.x, ty: snapA.y });

  // Stateful server mock matching migration_036 rpc_pk_resolve_kill contract
  const serverProfiles = new Map([
    ['acc_e2e_killer_A', { pkKarma: 0, yellowUntilMs: 0, prisonUntilMs: 0 }],
    ['acc_e2e_victim_B', { pkKarma: 0, yellowUntilMs: 0, prisonUntilMs: 0 }],
  ]);
  const rpcCalls = [];
  let activeCallerId = 'acc_e2e_killer_A';

  setPkTransport({
    async recordAggression() {
      return { ok: true, combatLockUntilMs: Date.now() + 45_000, yellowUntilMs: Date.now() + 90_000 };
    },
    async resolveKill(payload) {
      rpcCalls.push({ caller: activeCallerId, ...payload });
      const kProf = serverProfiles.get(activeCallerId);
      const vProf = serverProfiles.get(payload.victimAccountId);
      const vTier = vProf.pkKarma >= 300 ? 'crimson' : (vProf.pkKarma >= 100 ? 'red' : 'white');
      const kTierBefore = kProf.pkKarma >= 300 ? 'crimson' : (kProf.pkKarma >= 100 ? 'red' : 'white');
      const isAntiFarm = Boolean(payload.sameIpOrDevice || payload.sameSectOrPartyOrFriend48h);

      if (vTier === 'white') {
        // Anti-clone blocks ONLY rewards (pearls/bloodlust/bounty), NEVER Karma gain or Victim penalty!
        const karmaDelta = (payload.killerLv - payload.victimLv) > 15 ? 300 : 100;
        kProf.pkKarma += karmaDelta;
        const kTierAfter = kProf.pkKarma >= 300 ? 'crimson' : 'red';
        return {
          ok: true,
          isSelfDefense: false,
          isAntiFarmBlocked: isAntiFarm,
          karmaDelta,
          killerKarmaAfter: kProf.pkKarma,
          killerTierBefore: kTierBefore,
          killerTierAfter: kTierAfter,
          victimTierBefore: 'white',
          bloodPearlsAwarded: isAntiFarm ? 0 : 2,
          bloodlustAllowed: !isAntiFarm,
          bountyClaimedHa: 0,
          victimPenalty: { xpLossPct: 0.05, durabilityLoss: 10, dropUnlockedBagPct: 0.12, prisonMinutes: 0, prisonTasks: 0, crippleEquipped: false },
          serverNowMs: Date.now(),
        };
      } else {
        // Self-Defense kill of Red / Crimson player -> +0 Karma for killer, 15%/25% XP loss + Prison for Red/Crimson victim!
        const isCrim = vTier === 'crimson';
        const pMins = isCrim ? 25 : 10;
        vProf.prisonUntilMs = Date.now() + pMins * 60_000;
        return {
          ok: true,
          isSelfDefense: true,
          isAntiFarmBlocked: isAntiFarm,
          karmaDelta: 0,
          killerKarmaAfter: kProf.pkKarma,
          killerTierBefore: kTierBefore,
          killerTierAfter: kTierBefore,
          victimTierBefore: vTier,
          righteousDelta: isAntiFarm ? 0 : (isCrim ? 80 : 30),
          bloodPearlsAwarded: 0,
          bloodlustAllowed: false,
          bountyClaimedHa: 0,
          victimPenalty: {
            xpLossPct: isCrim ? 0.25 : 0.15,
            durabilityLoss: isCrim ? 35 : 25,
            dropUnlockedBagPct: isCrim ? 0.40 : 0.25,
            prisonMinutes: pMins,
            prisonTasks: isCrim ? 15 : 6,
            crippleEquipped: isCrim,
          },
          serverNowMs: Date.now(),
        };
      }
    },
  });

  // Wire bidirectional Realtime bus between Client A and Client B!
  const routedEvents = [];
  setRealtimeBroadcastInterceptorForTest((evtName, payload) => {
    routedEvents.push({ evtName, payload });
    const sender = String(payload.fromId || payload.attackerUserId || payload.killerId || '');
    const targetG = sender === G_A.user.id ? G_B : G_A;
    if (evtName === 'pvp_damage_event') {
      handleIncomingPvpHit(targetG, sender, payload);
    } else if (evtName === 'pos' || evtName === 'player_appearance_update') {
      const existing = targetG.remotePlayers.get(sender) || { id: sender };
      targetG.remotePlayers.set(sender, { ...existing, ...payload });
    } else {
      ingestBroadcastEventForTest(targetG, evtName, payload);
    }
  });

  try {
    // PHASE 1: A (Lv.20, pkMode='pk', same_ip=true) lands lethal PvP hit on White B (Lv.20, xp=10000, dur=100)
    activeCallerId = 'acc_e2e_killer_A';
    const sent1 = dispatchPvpDamage(G_A, {
      attackerUserId: G_A.user.id,
      targetUserId: G_B.user.id,
      rawDamage: 900,
      damageType: 'true',
      skillId: 'basic',
    });
    assert.equal(sent1, true, 'Red PK lethal hit from A to B must dispatch cleanly');
    await new Promise((r) => setTimeout(r, 40));

    // Verify Victim B penalties (White Lv.20: -5% XP, -10% durability, 35% HP/MP respawn, Heavy Wound 120s, forced save)
    assert.equal(G_B.P.xp, 9500, `Victim B must lose exact 5% XP (10000 -> 9500), got ${G_B.P.xp}`);
    assert.equal(G_B.P.eq.weapon.durability, 90, `Victim B weapon durability must drop -10% (100 -> 90), got ${G_B.P.eq.weapon.durability}`);
    assert.equal(G_B.P.hp, Math.round(G_B.P.mhp * 0.35), 'Victim B must respawn at 35% HP');
    assert.equal(G_B.P.mp, Math.round(G_B.P.mmp * 0.35), 'Victim B must respawn at 35% MP');
    assert.ok((G_B.P.heavyWoundUntil || 0) > Date.now() + 60_000, 'Victim B must suffer Heavy Wound (120s)');
    assert.ok(G_B._savedReasons.includes('pk_death_penalty'), 'Victim B must force immediate save on PK death');
    assert.ok(G_B._notices.some((n) => n.includes('500') && n.includes('10%') && n.includes('Trọng Thương')), 'Victim B toast must explain exact penalties');

    // Verify Killer A karma & color EVEN WITH same_ip=true (anti-clone ONLY blocks rewards!)
    assert.equal(rpcCalls.length, 1, 'rpc_pk_resolve_kill must be called STRICTLY ONCE');
    assert.equal(rpcCalls[0].sameIpOrDevice, true);
    assert.equal(G_A.P.pkKarma, 100, 'Killer A must receive +100 Karma even when same_ip=true');
    assert.equal(getPkTier(G_A.P), 'red', 'Killer A must immediately flip to Red name');
    assert.equal(G_A.P.bloodPearls || 0, 0, 'Anti-clone must block Blood Pearls when same_ip=true');
    assert.equal(getBloodlustModifiers(G_A.P).stacks, 0, 'Anti-clone must block Bloodlust when same_ip=true');
    assert.equal(G_B.remotePlayers.get(G_A.user.id)?.pkColor, 'red', 'Nearby players (B) must immediately see A turn Red via Realtime');
    assert.ok(routedEvents.some((e) => e.evtName === 'pvp_kill_penalty' && e.payload.victimId === G_B.user.id), 'Must send pvp_kill_penalty Realtime event directly to Victim B');

    // PHASE 2: B (Peace Mode, White) comes back to open world and retaliates in Self-Defense to kill Red A!
    G_B.P.x = 1830;
    G_B.P.y = 1400;
    G_A.P.x = 1800;
    G_A.P.y = 1400;
    G_A.P.hp = 100;
    G_A.P.xp = 20000;
    G_A.P.eq.weapon.durability = 100;
    G_A.pkMode = 'peace'; // Even if Red A toggles off PK mode, Self-Defense MUST still kill Red A!
    G_A.remotePlayers.set(G_B.user.id, { ...buildSelfSnapshot(G_B), x: 1830, y: 1400 });
    G_B.remotePlayers.set(G_A.user.id, { ...buildSelfSnapshot(G_A), x: 1800, y: 1400 });

    activeCallerId = 'acc_e2e_victim_B';
    const sent2 = dispatchPvpDamage(G_B, {
      attackerUserId: G_B.user.id,
      targetUserId: G_A.user.id,
      rawDamage: 900,
      damageType: 'true',
      skillId: 'basic',
    });
    assert.equal(sent2, true, 'Self-defense hit from Peace B against Red A must be allowed');
    await new Promise((r) => setTimeout(r, 40));

    // Verify Red A penalties (-15% XP = 3000 -> 17000, -25% durability -> 75, Prison 10m) & B +0 Karma (Self-Defense)
    assert.equal(G_A.P.xp, 17000, `Red A must lose exact 15% XP (20000 -> 17000), got ${G_A.P.xp}`);
    assert.equal(G_A.P.eq.weapon.durability, 75, `Red A durability must drop -25% (100 -> 75), got ${G_A.P.eq.weapon.durability}`);
    assert.equal(isInPrison(G_A.P), true, 'Red A must be imprisoned in Thiên Lao (10 minutes) upon PvP death');
    assert.ok(G_A.P.prisonUntilMs >= Date.now() + 9 * 60_000, 'Red A prison duration must be ~10 minutes');
    assert.equal(G_B.P.pkKarma, 0, 'Self-defense killer B must receive +0 Karma');
    assert.equal(getPkTier(G_B.P), 'white', 'Self-defense killer B must remain White');

    // PHASE 3: Crimson death penalty check (-25% XP, -35% durability, Crippled 1 equipped item, 25m Prison)
    const G_C = makeClient('acc_e2e_crimson_C', 'Ma Đầu C', 40, 2000, 1500, 'pk');
    G_C.P.pkKarma = 350;
    G_C.P.xp = 40000;
    const penC = applyVictimPvpDeathPenalty(G_C, {
      killId: 'pkkill_crimson_verify',
      killerId: 'acc_hero_D',
      killerName: 'Chính Đạo D',
      victimTierBefore: 'crimson',
      isDuel: false,
    });
    assert.equal(penC.ok, true);
    assert.equal(G_C.P.xp, 30000, 'Crimson must lose exact 25% XP (40000 -> 30000)');
    assert.equal(G_C.P.eq.weapon.durability, 65, 'Crimson weapon durability must drop -35% (100 -> 65)');
    assert.equal(G_C.P.eq.weapon.crippled, true, 'Crimson death must cripple 1 equipped item without deleting it');
    assert.equal(isInPrison(G_C.P), true, 'Crimson must be imprisoned in Thiên Lao');
    assert.ok(G_C.P.prisonUntilMs >= Date.now() + 24 * 60_000, 'Crimson prison duration must be ~25 minutes');
  } finally {
    setRealtimeBroadcastInterceptorForTest(null);
    setPkTransport(null);
  }
}, { unhappy: true });

console.log(`\n=== SUMMARY: ${passed}/${totalCases} PASSED, ${failed} FAILED (Unhappy-Cases: ${unhappyCount}/${totalCases} = ${Math.round((unhappyCount / Math.max(1, totalCases)) * 100)}%) ===\n`);
if (failed > 0) process.exit(1);
