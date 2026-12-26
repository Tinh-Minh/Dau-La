// ============================================================================
// 100-DUNGEON OCCUPANCY & SERVER CLOCK SYNC TEST SUITE (LIVE SUPABASE + UNIT)
// Verifies:
//   1. Server Clock RTT midpoint sync (`applyServerNowSample`) eliminates 9-sec
//      OS clock drift between 2 machines (drift <= 1s).
//   2. Live Supabase 2-account flow (`rpc_dungeon_join` / `rpc_dungeon_heartbeat`
//      / `rpc_dungeon_leave` / `rpc_dungeon_lobby_snapshot`):
//      - A joins -> Lobby snapshot shows 1/25 for B (0/25 bug eliminated!)
//      - B joins -> 2/25; duplicate join by A stays 2/25 (unique index!)
//      - A leaves -> 1/25; B leaves -> 0/25
//   3. Strict capacity enforcement (`DUNGEON_FULL` when activeCount >= maxPlayers).
//   4. Auto-leave previous portal when switching dungeons (no double occupancy).
// ============================================================================

import assert from 'node:assert/strict';
import {
  applyServerNowSample,
  getSyncedServerNow,
  _setWorldClockOffsetForTest,
} from '../js/core/worldClock.js';
import {
  getCurrentlyOpenDungeons,
  getDungeonCycleKey,
  applyDungeonLobbySnapshot,
  getAuthoritativeDungeonCount,
  formatCountdownMMSS,
  getPortalStatusForDungeon,
  resetDungeonBannerSession,
} from '../js/systems/dungeonPortalScheduler.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/supabaseCloud.js';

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
  assert.equal(res.status, 200, `RPC ${fn} returned HTTP ${res.status}: ${text.slice(0, 220)}`);
  return text ? JSON.parse(text) : null;
}

// ============================================================================
// TEST 1: SERVER CLOCK SYNC ELIMINATES 9-SECOND DRIFT (<= 1s)
// ============================================================================
console.log('--- TEST 1: Server Clock Midpoint Compensation (9s skew -> <= 1s drift) ---');
{
  const realServerNow = 1798290000000;
  // Machine A's local clock is 5000ms BEHIND realServerNow (RTT = 80ms)
  const aT0 = realServerNow - 5040;
  const aT1 = realServerNow - 4960;
  const resA = applyServerNowSample(realServerNow, aT0, aT1);
  assert.ok(resA.ok);
  assert.equal(resA.offsetMs, 5000, 'Machine A offset should compensate +5000ms');

  // Machine B's local clock is 4000ms AHEAD of realServerNow (RTT = 120ms) — 9s skew vs A!
  const bT0 = realServerNow + 3940;
  const bT1 = realServerNow + 4060;
  const resB = applyServerNowSample(realServerNow, bT0, bT1);
  assert.ok(resB.ok);
  assert.equal(resB.offsetMs, -4000, 'Machine B offset should compensate -4000ms');

  // Reconstructed server time on both machines at the same real instant:
  const syncedA = (realServerNow - 5000) + resA.offsetMs;
  const syncedB = (realServerNow + 4000) + resB.offsetMs;
  assert.ok(Math.abs(syncedA - syncedB) <= 1000, `Drift must be <= 1s, got ${Math.abs(syncedA - syncedB)}ms`);

  // Reset offset to real server clock via live rpc_dungeon_lobby_snapshot
  _setWorldClockOffsetForTest(0, false);
  const t0 = Date.now();
  const snap = await sbRpc('rpc_dungeon_lobby_snapshot', { p_cycle_key: null });
  const t1 = Date.now();
  assert.ok(snap?.ok && Number.isFinite(Number(snap.serverNowMs)), `Snapshot invalid: ${JSON.stringify(snap)}`);
  applyDungeonLobbySnapshot(snap, t0, t1);
  assert.ok(Math.abs(getSyncedServerNow() - snap.serverNowMs) <= 2000);
  console.log(`  PASS: 9s OS skew collapsed to ${Math.abs(syncedA - syncedB)}ms (live serverNowMs=${snap.serverNowMs})`);
}

// ============================================================================
// TEST 2: LIVE SUPABASE 2-PLAYER OCCUPANCY SYNC (1/25 -> 2/25 -> 1/25 -> 0/25)
// ============================================================================
console.log('--- TEST 2: Live Supabase 2-Player Join/Heartbeat/Leave/Full/Auto-Switch ---');
{
  const qaPass = 'QaTradePass#2026!';
  async function authAcc(username, displayName) {
    let r = await sbRpc('rpc_auth_login', { p_username: username, p_password: qaPass });
    if (!r || !r.ok) {
      r = await sbRpc('rpc_auth_register', { p_username: username, p_password: qaPass, p_display_name: displayName });
    }
    assert.ok(r?.ok && r.sessionToken, `Auth failed for ${username}`);
    return { userId: r.user.id, token: r.sessionToken };
  }

  const accA = await authAcc('qa_tr_mslot_a1', 'QA Kiếm Đế A');
  const accB = await authAcc('qa_tr_mslot_b1', 'QA Minh B');

  // Ensure clean baseline for both QA accounts
  await sbRpc('rpc_dungeon_leave', { p_dungeon_id: null, p_cycle_key: null, p_token: accA.token });
  await sbRpc('rpc_dungeon_leave', { p_dungeon_id: null, p_cycle_key: null, p_token: accB.token });

  const openList = getCurrentlyOpenDungeons(getSyncedServerNow());
  const targetDef = openList.find((x) => x.dungeon.tier >= 4)?.dungeon || openList[0]?.dungeon || DUNGEONS_100[63];
  const cycleKey = `qa_cycle_${targetDef.id}_${Date.now()}`;
  const maxP = targetDef.maxPlayers || 25;

  // 2a: Nick A joins -> activeCount === 1; Lobby snapshot MUST show 1 for Nick B!
  const jA = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: cycleKey,
    p_character_name: 'Kiếm Đế QA',
    p_max_players: maxP,
    p_token: accA.token,
  });
  assert.ok(jA?.ok && jA.activeCount === 1, `Expected A join activeCount=1, got ${JSON.stringify(jA)}`);

  const snapAfterA = await sbRpc('rpc_dungeon_lobby_snapshot', { p_cycle_key: cycleKey });
  assert.equal(snapAfterA?.countsByDungeon?.[String(targetDef.seq)]?.activeCount, 1, 'Outside Lobby MUST see 1/25!');

  // 2b: Nick B joins same dungeon -> activeCount === 2!
  const jB = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: cycleKey,
    p_character_name: 'Minh QA',
    p_max_players: maxP,
    p_token: accB.token,
  });
  assert.ok(jB?.ok && jB.activeCount === 2, `Expected B join activeCount=2, got ${JSON.stringify(jB)}`);

  // 2c: Duplicate join by Nick A stays 2 (unique index prevents double-counting!)
  const jADup = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: cycleKey,
    p_character_name: 'Kiếm Đế QA',
    p_max_players: maxP,
    p_token: accA.token,
  });
  assert.ok(jADup?.ok && jADup.activeCount === 2 && jADup.rejoined === true, `Duplicate join must stay 2: ${JSON.stringify(jADup)}`);

  // 2d: Heartbeat preserves count & returns fresh serverNowMs
  const hbA = await sbRpc('rpc_dungeon_heartbeat', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: cycleKey,
    p_token: accA.token,
  });
  assert.ok(hbA?.ok && hbA.activeCount === 2 && Number.isFinite(Number(hbA.serverNowMs)));

  // 2e: Auto-leave previous portal when Nick A enters a different dungeon
  const otherSeq = targetDef.seq === 64 ? 65 : 64;
  const switchA = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: otherSeq,
    p_cycle_key: `${cycleKey}_other`,
    p_character_name: 'Kiếm Đế QA',
    p_max_players: 25,
    p_token: accA.token,
  });
  assert.ok(switchA?.ok && switchA.activeCount === 1 && switchA.prevDungeonId === targetDef.seq && switchA.prevActiveCount === 1,
    `Switching portal must auto-leave previous portal: ${JSON.stringify(switchA)}`);

  // Verify original dungeon now has only Nick B (1/25)
  const snapAfterSwitch = await sbRpc('rpc_dungeon_lobby_snapshot', { p_cycle_key: cycleKey });
  assert.equal(snapAfterSwitch?.countsByDungeon?.[String(targetDef.seq)]?.activeCount, 1);

  // 2f: Leave both -> 0/25 cleanly
  const lvA = await sbRpc('rpc_dungeon_leave', { p_dungeon_id: otherSeq, p_cycle_key: `${cycleKey}_other`, p_token: accA.token });
  const lvB = await sbRpc('rpc_dungeon_leave', { p_dungeon_id: targetDef.seq, p_cycle_key: cycleKey, p_token: accB.token });
  assert.ok(lvA?.ok && lvA.activeCount === 0);
  assert.ok(lvB?.ok && lvB.activeCount === 0);

  // 2g: Capacity enforcement (`DUNGEON_FULL` when maxPlayers = 1)
  const fullCycle = `qa_full_${Date.now()}`;
  const fullA = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: fullCycle,
    p_character_name: 'Kiếm Đế QA',
    p_max_players: 1,
    p_token: accA.token,
  });
  assert.ok(fullA?.ok && fullA.activeCount === 1);
  const fullB = await sbRpc('rpc_dungeon_join', {
    p_dungeon_id: targetDef.seq,
    p_cycle_key: fullCycle,
    p_character_name: 'Minh QA',
    p_max_players: 1,
    p_token: accB.token,
  });
  assert.equal(fullB?.ok, false, 'Second player must be rejected when maxPlayers=1');
  assert.equal(fullB?.code, 'DUNGEON_FULL');
  assert.equal(fullB?.activeCount, 1);

  // Clean up test occupancy
  await sbRpc('rpc_dungeon_leave', { p_dungeon_id: targetDef.seq, p_cycle_key: fullCycle, p_token: accA.token });

  // Verify local store reads authoritative snapshot cleanly
  resetDungeonBannerSession();
  const realCycle = getDungeonCycleKey(targetDef, getSyncedServerNow());
  applyDungeonLobbySnapshot({
    ok: true,
    serverNowMs: getSyncedServerNow(),
    countsByDungeon: { [String(targetDef.seq)]: { activeCount: 7, cycleKey: realCycle, members: [] } },
  });
  assert.equal(getAuthoritativeDungeonCount(targetDef, getSyncedServerNow()), 7);
  const st = getPortalStatusForDungeon(targetDef, getSyncedServerNow());
  assert.equal(st.playerCount, 7);
  assert.ok(/^\d{2}:\d{2}$/.test(formatCountdownMMSS(st.remainingMs || st.untilNextOpenMs)));

  console.log(`  PASS: Live Supabase 2-player sync (1/${maxP} -> 2/${maxP} -> 1/${maxP} -> 0/${maxP}), DUNGEON_FULL & auto-switch 100% VERIFIED!`);
}

console.log('ALL DUNGEON OCCUPANCY & SERVER CLOCK TESTS PASSED (2/2)!');

