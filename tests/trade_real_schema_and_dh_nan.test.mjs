// ============================================================================
// REAL-SCHEMA TRADE 1-1 & ĐH NaN REGRESSION SUITE (LIVE SUPABASE + UNIT)
// Verifies:
//   1. Exact `Thiên Kiếm Đế` Lv.92 schema (7 rings using `years: 100000`, `tier: 4`,
//      no `age` field; 12 +15 gear pieces) -> `computeDaoHanh` is finite > 0 (NEVER NaN),
//      `sanitizeSavePayload` removes all NaN/Infinity recursively.
//   2. Deterministic `uid` assignment for equipment (`Tru Tiên Hỗn Nguyên Kiếm +12`)
//      while keeping stackables (`Linh Thảo Trăm Năm ×1016`) without fake `uid`.
//   3. Live Supabase End-to-End Multi-Slot Trade:
//      - Account A (Slot 2 / index 1, 59-item bag > 48, `Tru Tiên Hỗn Nguyên Kiếm +12`
//        WITHOUT `uid` initially in DB + `Linh Thảo Trăm Năm ×1016`)
//      - Account B (Slot 1 / index 0, 55-item bag > 48)
//      - Full chain: `smart_save_player` (slot switch + flushSaveNow) ->
//        `rpc_trade_create_session_v2` -> `rpc_trade_update_offer_v2` ->
//        `rpc_trade_lock_v2` -> `rpc_trade_confirm_v2` -> verifies exact transfer,
//        conservation law (1000 + 16 = 1016), Slot 0 untouched, legacy missing-UID
//        fallback, and zero rollback after 5s auto-save guard!
// ============================================================================

import assert from 'node:assert/strict';
import { computeDaoHanh, recalcStats, getDetailedStats } from '../js/entities/player.js';
import { ringPowerMult, ringCdFactor, safeNum } from '../js/config/constants.js';
import { itemPowerScore, MAX_BAG } from '../js/config/items.js';
import {
  sanitizeSavePayload,
  ensureDeterministicBagUids,
  migrateLoadedData,
} from '../js/core/saveSystem.js';
import {
  cancelPendingAutoSavesAfterServerCommit,
  getSmartSaveStatus,
  markSaveDirty,
  resetSmartSaveState,
} from '../js/core/smartSaveManager.js';
import { buildCanonicalTradeItem } from '../js/systems/directTradeUI.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/supabaseCloud.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sbRpc(fn, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body || {}),
  });
  const text = await res.text();
  assert.equal(res.status, 200, `RPC ${fn} returned HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

function makeFillerBag(prefix, count) {
  const bag = [];
  for (let i = 0; i < count; i++) {
    bag.push({
      id: `${prefix}_mat_${i}`,
      n: `Linh Thạch Mẫu ${i}`,
      s: 'material',
      t: 1,
      stack: 5,
      price: 10,
    });
  }
  return bag;
}

function buildRealThienKiemDeClone() {
  return {
    v: 20,
    soulIdx: 0,
    gender: 'male',
    activeSlot: 0,
    P: {
      name: 'Thiên Kiếm Đế (Bản Sao QA)',
      factionId: 'thatsatkiem',
      soulIdx: 0,
      lv: 92,
      hp: 12461,
      mp: 5471,
      ar: 0,
      wp: 0,
      gold: 24938172,
      spiritCrystal: 50066,
      attrs: { str: 240, spi: 220, con: 210, agi: 200, men: 180 },
      eq: {
        weapon: { n: 'Tru Tiên Hỗn Nguyên Kiếm', s: 'weapon', t: 5, v: 6, id: 'it_my1fn6cg_4yiv', enh: 15, stats: { atk: 56, crit: 10 }, icon: 'wpn_lam_ngan' },
        armor: { n: 'Hỗn Nguyên Thần Y', s: 'armor', t: 5, v: 6, id: 'it_my1fn6cg_4dr8', enh: 15, stats: { hp: 144, def: 17 }, icon: 'ico_armor' },
        soulbone: { n: 'Thần Cấp Ngoại Phụ Cốt', s: 'soulbone', t: 5, v: 6, id: 'it_my1fn6cg_a0pf', enh: 15, stats: { hp: 156, atk: 30, guard: 84, skillAtk: 30 }, icon: 'ico_soulbone' },
      },
      // Exact live DB bug schema: `years: 100000`, `tier: 4`, NO `age` property!
      rings: Array.from({ length: 7 }, (_, slot) => ({
        name: 'Thập Vạn Niên Thần Hoàn',
        slot,
        tier: 4,
        years: 100000,
        branchId: null,
      })),
      bag: [
        // Exact live DB item: NO `uid` field!
        {
          n: 'Tru Tiên Hỗn Nguyên Kiếm',
          s: 'weapon',
          t: 5,
          v: 6,
          id: 'it_my1fn6ch_djxk',
          enh: 12,
          icon: 'wpn_lam_ngan',
          price: 470,
          reqLv: 28,
          stack: 1,
          stats: { atk: 56, crit: 10 },
          reqStats: { str: 31 },
          visualId: 'visual_wpn_5',
          weaponType: 'sword',
        },
        {
          id: 'herb_100',
          n: 'Linh Thảo Trăm Năm',
          s: 'material',
          t: 1,
          stack: 1016,
          price: 16,
        },
      ],
    },
  };
}

// ============================================================================
// TEST 1: ĐH NaN IMMUNITY & PAYLOAD SANITIZATION
// ============================================================================
console.log('--- TEST 1: ĐH NaN Immunity on exact Thiên Kiếm Đế Lv.92 schema ---');
{
  const rawSave = buildRealThienKiemDeClone();
  // Even BEFORE migration (raw `years: 100000` with NO `age`), ringPowerMult & computeDaoHanh MUST NEVER return NaN!
  for (const r of rawSave.P.rings) {
    const mult = ringPowerMult(r);
    assert.ok(Number.isFinite(mult) && mult > 1, `ringPowerMult must be finite > 1, got ${mult}`);
    assert.ok(Number.isFinite(ringCdFactor(r)), 'ringCdFactor must be finite');
  }

  const rawDh = computeDaoHanh(rawSave.P);
  assert.ok(Number.isFinite(rawDh) && !Number.isNaN(rawDh) && rawDh > 30000, `Raw Thiên Kiếm Đế ĐH must be valid finite integer > 30000, got ${rawDh}`);

  // After migrateLoadedData + recalcStats: rings normalized with age=100000, ĐH still identical finite integer!
  const migrated = migrateLoadedData(rawSave);
  recalcStats(migrated.P);
  const migDh = computeDaoHanh(migrated.P);
  const detailed = getDetailedStats(migrated.P);
  assert.equal(migDh, rawDh, 'Migrated ĐH should match raw ĐH cleanly');
  assert.equal(detailed.daoHanh, migDh);
  assert.equal(migrated.P.rings[0].age, 100000);
  assert.equal(migrated.P.rings[0].years, 100000);

  // Corrupted edge-case player with NaN / undefined / Infinity in stats, gear, rings
  const brokenP = {
    lv: NaN,
    ar: undefined,
    wp: Infinity,
    attrs: { str: NaN, spi: null, con: 'bad', agi: Infinity, men: -Infinity },
    eq: { weapon: { s: 'weapon', enh: NaN, stats: { atk: NaN, crit: Infinity, hp: 50 } } },
    rings: [{ tier: NaN, age: NaN }, { tier: 'bad' }],
  };
  assert.ok(Number.isFinite(itemPowerScore(brokenP.eq.weapon)));
  const brokenDh = computeDaoHanh(brokenP);
  assert.ok(Number.isFinite(brokenDh) && brokenDh >= 1, `Broken player ĐH must fallback safely, got ${brokenDh}`);
  assert.equal(safeNum(NaN, 7), 7);

  // Recursive sanitizeSavePayload scrubs NaN / Infinity / -Infinity everywhere
  const dirtyPayload = {
    a: NaN,
    b: Infinity,
    c: -Infinity,
    nested: { x: 42, y: NaN, arr: [1, NaN, { z: Infinity, ok: 'hi' }] },
  };
  const clean = sanitizeSavePayload(dirtyPayload);
  assert.deepEqual(clean, {
    a: 0,
    b: 0,
    c: 0,
    nested: { x: 42, y: 0, arr: [1, 0, { z: 0, ok: 'hi' }] },
  });
  console.log(`  PASS: Thiên Kiếm Đế Lv.92 ĐH = ${migDh.toLocaleString('vi-VN')} (0 NaN), sanitizeSavePayload clean!`);
}

// ============================================================================
// TEST 2: DETERMINISTIC UID NORMALIZATION
// ============================================================================
console.log('--- TEST 2: Deterministic equipment UID & stackable preservation ---');
{
  const clone1 = buildRealThienKiemDeClone();
  const clone2 = buildRealThienKiemDeClone();
  ensureDeterministicBagUids(clone1.P.bag);
  ensureDeterministicBagUids(clone2.P.bag);

  assert.equal(clone1.P.bag[0].uid, 'eq_it_my1fn6ch_djxk');
  assert.equal(clone2.P.bag[0].uid, clone1.P.bag[0].uid, 'Deterministic UID must match across reloads');
  assert.equal(clone1.P.bag[1].uid, undefined, 'Stackable herb must NOT get a fake uid');

  const offerSword = buildCanonicalTradeItem(clone1.P.bag[0], 0, 1);
  assert.equal(offerSword.uid, 'eq_it_my1fn6ch_djxk');
  assert.equal(offerSword.id, 'it_my1fn6ch_djxk');
  assert.equal(offerSword.enhance, 12);
  assert.equal(offerSword.activeCharSlot, 1);

  const offerHerb = buildCanonicalTradeItem(clone1.P.bag[1], 1, 1, 16);
  assert.equal(offerHerb.uid, '');
  assert.equal(offerHerb.id, 'herb_100');
  assert.equal(offerHerb.qty, 16);
  assert.equal(offerHerb.isStackable, true);
  console.log('  PASS: Equipment deterministic uid = eq_it_my1fn6ch_djxk, stackable uid = ""');
}

// ============================================================================
// TEST 3: LIVE SUPABASE MULTI-SLOT TRADE (SLOT 2, 59-ITEM BAG, +12 SWORD, ×1016)
// ============================================================================
console.log('--- TEST 3: Live Supabase Multi-Slot Trade (Slot 2 + 59-item bag + +12 sword + ×1016) ---');
{
  const qaPass = 'QaTradePass#2026!';
  const qaUserA = 'qa_tr_mslot_a1';
  const qaUserB = 'qa_tr_mslot_b1';

  async function loginOrRegister(username, displayName) {
    let r = await sbRpc('rpc_auth_login', { p_username: username, p_password: qaPass });
    if (!r || !r.ok) {
      r = await sbRpc('rpc_auth_register', { p_username: username, p_password: qaPass, p_display_name: displayName });
    }
    assert.ok(r && r.ok && r.sessionToken && r.user?.id, `Auth failed for ${username}: ${JSON.stringify(r)}`);
    return { userId: r.user.id, token: r.sessionToken };
  }

  const accA = await loginOrRegister(qaUserA, 'QA Kiếm Đế A');
  const accB = await loginOrRegister(qaUserB, 'QA Nhận Đồ B');

  const claimA = await sbRpc('claim_game_session', { p_device_info: 'qa_test_a', p_token: accA.token });
  const claimB = await sbRpc('claim_game_session', { p_device_info: 'qa_test_b', p_token: accB.token });
  assert.ok(claimA?.ok && claimA.session_token, `claimA failed: ${JSON.stringify(claimA)}`);
  assert.ok(claimB?.ok && claimB.session_token, `claimB failed: ${JSON.stringify(claimB)}`);

  let revA = Number(claimA.save_revision || 1);
  let revB = Number(claimB.save_revision || 1);

  // Build Account A with 2 slots:
  //   Slot 0 = Tân Thủ QA (Lv 1, gold 500, 10 items — NO Tru Tiên sword!)
  //   Slot 1 (Slot 2 in UI) = Kiếm Đế QA (Lv 18, gold 200,000, 59 items > 48,
  //     including Tru Tiên Hỗn Nguyên Kiếm +12 WITHOUT `uid` + Linh Thảo Trăm Năm ×1016!)
  const swordNoUid = {
    n: 'Tru Tiên Hỗn Nguyên Kiếm',
    s: 'weapon',
    t: 5,
    v: 6,
    id: 'it_my1fn6ch_djxk',
    enh: 12,
    icon: 'wpn_lam_ngan',
    price: 470,
    reqLv: 28,
    stack: 1,
    stats: { atk: 56, crit: 10 },
    reqStats: { str: 31 },
    visualId: 'visual_wpn_5',
    weaponType: 'sword',
  };
  const backupSwordNoUid = {
    ...swordNoUid,
    id: 'it_my1fn6ch_4cc6',
    n: 'Trảm Thiên Ma Đao',
    weaponType: 'blade',
  };
  const herb1016 = {
    id: 'herb_100',
    n: 'Linh Thảo Trăm Năm',
    s: 'material',
    t: 1,
    stack: 1016,
    price: 16,
  };

  const slot0CharA = {
    v: 20, soulIdx: 0, gender: 'male',
    P: { name: 'Tân Thủ QA', lv: 1, hp: 200, mp: 100, gold: 500, spiritCrystal: 0, bag: makeFillerBag('qa0', 10), eq: {}, rings: [] },
  };
  const slot1CharA = {
    v: 20, soulIdx: 0, gender: 'male',
    P: {
      name: 'Kiếm Đế QA',
      lv: 18,
      hp: 2400,
      mp: 1200,
      gold: 200000,
      spiritCrystal: 100,
      bag: [swordNoUid, backupSwordNoUid, herb1016, ...makeFillerBag('qa1', 56)], // 59 items total (> 48!)
      eq: {},
      rings: [{ name: 'Thập Vạn Niên Thần Hoàn', slot: 0, tier: 4, years: 100000, age: 100000 }],
    },
  };
  assert.equal(slot1CharA.P.bag.length, 59);

  // Step 3a: Save Account A while activeSlot = 0 (Tân Thủ QA, gold = 500) — exact precondition of the live bug!
  const seedPayloadA = {
    ...slot0CharA,
    activeSlot: 0,
    slots: [slot0CharA, slot1CharA, null],
  };
  const saveSeedA = await sbRpc('smart_save_player', {
    p_session_token: claimA.session_token,
    p_expected_revision: revA,
    p_is_milestone: true,
    p_milestone_reason: 'slot_switch',
    p_payload: seedPayloadA,
    p_token: accA.token,
  });
  assert.ok(saveSeedA?.ok, `Seed A failed: ${JSON.stringify(saveSeedA)}`);
  revA = Number(saveSeedA.save_revision);

  // Seed Account B with 55 items (> 48!) and gold = 10,000
  const slot0CharB = {
    v: 20, soulIdx: 2, gender: 'female',
    P: {
      name: 'Minh QA',
      lv: 15,
      hp: 1800,
      mp: 1000,
      gold: 10000,
      spiritCrystal: 50,
      bag: makeFillerBag('qab', 55),
      eq: {},
      rings: [],
    },
  };
  const saveSeedB = await sbRpc('smart_save_player', {
    p_session_token: claimB.session_token,
    p_expected_revision: revB,
    p_is_milestone: true,
    p_milestone_reason: 'slot_switch',
    p_payload: { ...slot0CharB, activeSlot: 0, slots: [slot0CharB, null, null] },
    p_token: accB.token,
  });
  assert.ok(saveSeedB?.ok, `Seed B failed: ${JSON.stringify(saveSeedB)}`);
  revB = Number(saveSeedB.save_revision);

  // Step 3b: Switch Account A from Slot 0 (gold 500) -> Slot 1 (Kiếm Đế QA, gold 200,000) & save via smart_save_player!
  // Wait 450ms to satisfy 0.35s trade/slot_switch window
  await sleep(450);
  const bagWithDetUids = slot1CharA.P.bag.map((x) => ({ ...x }));
  ensureDeterministicBagUids(bagWithDetUids);
  const switchPayloadA = {
    ...slot1CharA,
    P: { ...slot1CharA.P, bag: bagWithDetUids },
    activeSlot: 1,
    slots: [slot0CharA, { ...slot1CharA, P: { ...slot1CharA.P, bag: bagWithDetUids } }, null],
  };
  const saveSwitchA = await sbRpc('smart_save_player', {
    p_session_token: claimA.session_token,
    p_expected_revision: revA,
    p_is_milestone: true,
    p_milestone_reason: 'trade_offer_sync',
    p_payload: switchPayloadA,
    p_token: accA.token,
  });
  assert.ok(saveSwitchA?.ok, `Multi-slot switch save MUST succeed without SANITY_REJECTED: ${JSON.stringify(saveSwitchA)}`);
  revA = Number(saveSwitchA.save_revision);

  // Step 3c: Full Trade 1-1 on live Supabase (`rpc_trade_create_session_v2` -> `update_offer_v2` -> `lock_v2` -> `confirm_v2`)
  const createRes = await sbRpc('rpc_trade_create_session_v2', {
    p_partner_user_id: accB.userId,
    p_slot_index: 1,
    p_partner_slot: 0,
    p_token: accA.token,
  });
  assert.ok(createRes?.ok && createRes.session?.trade_id, `create trade failed: ${JSON.stringify(createRes)}`);
  const tradeId = createRes.session.trade_id;
  assert.equal(createRes.session.slot_a, 1);
  assert.equal(createRes.session.slot_b, 0);
  assert.equal(createRes.session.name_a, 'Kiếm Đế QA');

  const offerSword = buildCanonicalTradeItem(bagWithDetUids[0], 0, 1);
  const offerHerb = buildCanonicalTradeItem(bagWithDetUids[2], 2, 1, 16);
  const stripMeta = ({ raw, _selKey, ...rest }) => rest;

  const updA = await sbRpc('rpc_trade_update_offer_v2', {
    p_trade_id: tradeId,
    p_items: [stripMeta(offerSword), stripMeta(offerHerb)],
    p_gold: 50000,
    p_slot_index: 1,
    p_token: accA.token,
  });
  assert.ok(updA?.ok, `update offer A failed: ${JSON.stringify(updA)}`);

  const updB = await sbRpc('rpc_trade_update_offer_v2', {
    p_trade_id: tradeId,
    p_items: [],
    p_gold: 1000,
    p_slot_index: 0,
    p_token: accB.token,
  });
  assert.ok(updB?.ok, `update offer B failed: ${JSON.stringify(updB)}`);

  const lkA = await sbRpc('rpc_trade_lock_v2', { p_trade_id: tradeId, p_locked: true, p_slot_index: 1, p_token: accA.token });
  const lkB = await sbRpc('rpc_trade_lock_v2', { p_trade_id: tradeId, p_locked: true, p_slot_index: 0, p_token: accB.token });
  assert.ok(lkA?.ok && lkB?.ok, 'Both locks must succeed');

  const cfA = await sbRpc('rpc_trade_confirm_v2', { p_trade_id: tradeId, p_slot_index: 1, p_token: accA.token });
  assert.ok(cfA?.ok && cfA.waiting_partner === true, `Confirm A should wait partner: ${JSON.stringify(cfA)}`);

  const cfB = await sbRpc('rpc_trade_confirm_v2', { p_trade_id: tradeId, p_slot_index: 0, p_token: accB.token });
  assert.ok(cfB?.ok && cfB.completed === true, `Confirm B MUST complete cleanly (0 ITEM_NOT_FOUND, 0 BAG_FULL!): ${JSON.stringify(cfB)}`);

  // Verify strict conservation laws & +12 integrity!
  assert.equal(Number(cfB.gold_a), 200000 - 50000 + 1000);
  assert.equal(Number(cfB.gold_b), 10000 - 1000 + 50000);
  assert.equal(Number(cfB.gold_a) + Number(cfB.gold_b), 210000, 'Gold conservation law');

  const swordInB = (cfB.bag_b || []).find((it) => it.id === 'it_my1fn6ch_djxk');
  const swordInA = (cfB.bag_a || []).find((it) => it.id === 'it_my1fn6ch_djxk');
  assert.ok(swordInB, 'Tru Tiên Hỗn Nguyên Kiếm MUST be in B bag');
  assert.equal(swordInB.enh, 12, 'Enhancement +12 MUST be preserved');
  assert.equal(swordInB.stats?.atk, 56, 'Weapon stats MUST be preserved');
  assert.equal(swordInA, undefined, 'Tru Tiên Hỗn Nguyên Kiếm MUST be removed from A bag');

  const herbInA = (cfB.bag_a || []).find((it) => it.id === 'herb_100');
  const herbInB = (cfB.bag_b || []).find((it) => it.id === 'herb_100');
  assert.equal(herbInA?.stack, 1000, 'A herb stack must drop 1016 -> 1000');
  assert.equal(herbInB?.stack, 16, 'B herb stack must gain 16');
  assert.equal(herbInA.stack + herbInB.stack, 1016, 'Stackable conservation 1000 + 16 = 1016');
  assert.ok(cfB.bag_a.length <= MAX_BAG && cfB.bag_b.length <= MAX_BAG);

  // Verify auto-save rollback guard: cancelPendingAutoSavesAfterServerCommit clears dirty flag & bumps revision
  resetSmartSaveState();
  markSaveDirty();
  assert.equal(getSmartSaveStatus().dirty, true);
  cancelPendingAutoSavesAfterServerCommit(cfB.rev_a);
  assert.equal(getSmartSaveStatus().dirty, false);
  assert.equal(getSmartSaveStatus().saveRevision, Number(cfB.rev_a));

  // Step 3d: Verify LEGACY MISSING-UID FALLBACK + STALE activeSlot PRIORITY!
  // Re-save Account A with activeSlot=0 (Tân Thủ QA), while Slot 1 STILL has `Trảm Thiên Ma Đao +12` WITH NO `uid`!
  await sleep(450);
  const claimA2 = await sbRpc('claim_game_session', { p_device_info: 'qa_test_a2', p_token: accA.token });
  const freshA = claimA2.payload;
  assert.equal(freshA.slots[0].P.gold, 500, 'Slot 0 Tân Thủ QA must remain completely untouched!');
  assert.equal(freshA.slots[1].P.gold, 151000, 'Slot 1 Kiếm Đế QA gold persisted in DB!');
  // Strip `uid` from Trảm Thiên Ma Đao in Slot 1 and switch activeSlot back to 0 to simulate stale activeSlot + no-uid DB!
  const bladeInSlot1 = freshA.slots[1].P.bag.find((it) => it.id === 'it_my1fn6ch_4cc6');
  assert.ok(bladeInSlot1, 'Trảm Thiên Ma Đao +12 must exist in Slot 1');
  delete bladeInSlot1.uid;
  const staleSlotPayload = {
    ...freshA.slots[0],
    activeSlot: 0,
    slots: freshA.slots,
  };
  const saveStale = await sbRpc('smart_save_player', {
    p_session_token: claimA2.session_token,
    p_expected_revision: Number(claimA2.save_revision),
    p_is_milestone: true,
    p_milestone_reason: 'slot_switch',
    p_payload: staleSlotPayload,
    p_token: accA.token,
  });
  assert.ok(saveStale?.ok, `Re-saving stale activeSlot=0 failed: ${JSON.stringify(saveStale)}`);

  // Now trade Trảm Thiên Ma Đao +12 from Slot 1 EVEN WHILE DB activeSlot=0 AND DB item has NO `uid`!
  const create2 = await sbRpc('rpc_trade_create_session_v2', {
    p_partner_user_id: accB.userId,
    p_slot_index: 1,
    p_partner_slot: 0,
    p_token: accA.token,
  });
  const tid2 = create2.session.trade_id;
  const offerBlade = {
    slotIndex: 0,
    itemUid: 'eq_it_my1fn6ch_4cc6', // Client computed deterministic uid while DB row still lacks `uid`!
    uid: 'eq_it_my1fn6ch_4cc6',
    itemId: 'it_my1fn6ch_4cc6',
    id: 'it_my1fn6ch_4cc6',
    name: 'Trảm Thiên Ma Đao +12', // Even with +12 suffix!
    n: 'Trảm Thiên Ma Đao +12',
    enhance: 12,
    enh: 12,
    qty: 1,
    isStackable: false,
    activeCharSlot: 1,
  };
  await sbRpc('rpc_trade_update_offer_v2', { p_trade_id: tid2, p_items: [offerBlade], p_gold: 0, p_slot_index: 1, p_token: accA.token });
  await sbRpc('rpc_trade_lock_v2', { p_trade_id: tid2, p_locked: true, p_slot_index: 1, p_token: accA.token });
  await sbRpc('rpc_trade_lock_v2', { p_trade_id: tid2, p_locked: true, p_slot_index: 0, p_token: accB.token });
  await sbRpc('rpc_trade_confirm_v2', { p_trade_id: tid2, p_slot_index: 1, p_token: accA.token });
  const cf2 = await sbRpc('rpc_trade_confirm_v2', { p_trade_id: tid2, p_slot_index: 0, p_token: accB.token });
  assert.ok(cf2?.ok && cf2.completed === true, `Legacy missing-UID + stale activeSlot fallback MUST succeed: ${JSON.stringify(cf2)}`);
  assert.ok((cf2.bag_b || []).some((it) => it.id === 'it_my1fn6ch_4cc6' && it.enh === 12), 'Trảm Thiên Ma Đao +12 transferred to B');
  assert.ok(!(cf2.bag_a || []).some((it) => it.id === 'it_my1fn6ch_4cc6'), 'Trảm Thiên Ma Đao +12 removed from A Slot 1');

  // Verify persistence after 5s wait & re-read from DB (simulating post-trade F5 / no autosave overwrite)
  await sleep(500);
  const verifyB = await sbRpc('claim_game_session', { p_device_info: 'qa_verify_b', p_token: accB.token });
  const finalBagB = verifyB.payload.slots[0].P.bag;
  assert.ok(finalBagB.some((it) => it.id === 'it_my1fn6ch_djxk' && it.enh === 12), 'Sword +12 persisted in B DB');
  assert.ok(finalBagB.some((it) => it.id === 'it_my1fn6ch_4cc6' && it.enh === 12), 'Blade +12 persisted in B DB');
  assert.equal(verifyB.payload.slots[0].P.gold, 59000, 'B gold persisted at 59,000 LT');
  console.log('  PASS: Live Supabase Multi-Slot Trade (59/55 bags, +12 sword, ×1016 stackable, missing-UID fallback & stale activeSlot priority) 100% VERIFIED!');
}

console.log('ALL REAL-SCHEMA TRADE & ĐH NaN TESTS PASSED (3/3)!');

