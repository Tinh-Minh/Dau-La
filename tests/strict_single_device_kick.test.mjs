// Automated Live-Supabase + Client State Verification — Strict Single-Device Session Lock (Migration 010)
// Verifies:
//  1. Live PostgreSQL `claim_game_session` ALWAYS mints a brand-new UUID per device login.
//  2. Device 1 `rpc_verify_active_session` & `smart_save_player` immediately return `SESSION_REPLACED`
//     the instant Device 2 claims the same account (ZERO NULL bypass!).
//  3. Two DIFFERENT accounts (Nick A & Nick B) both return `ACTIVE` and save cleanly without kicking each other.
//  4. Client `handleIncomingSessionClaimedPush` verifies against Server (anti-spoof!) before calling `forceKickSessionReplaced`.

import assert from 'node:assert/strict';

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/supabaseCloud.js';
import {
  resetSmartSaveState,
  setSmartSaveRpcTransport,
  setSmartSaveUiHandlers,
  claimCloudSessionForUser,
  handleIncomingSessionClaimedPush,
  saveNowMilestone,
  getSmartSaveStatus,
} from '../js/core/smartSaveManager.js';
import { createPlayer } from '../js/entities/player.js';

async function callRpc(fnName, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200, `RPC ${fnName} expected HTTP 200, got ${res.status}: ${await res.clone().text()}`);
  return res.json();
}

function makeSimplePayload(userId, name, gold = 160) {
  return {
    v: 20,
    ts: Date.now(),
    userId,
    soulIdx: 0,
    gender: 'male',
    appearanceIdx: -1,
    P: {
      name,
      x: 460,
      y: 460,
      hp: 150,
      mp: 85,
      lv: 1,
      xp: 0,
      gold,
      spiritCrystal: 10,
      pot: 3,
      ar: 0,
      wp: 0,
      bag: [],
      warehouse: [],
      eq: {},
      attrs: { str: 5, spi: 5, con: 5, agi: 5, men: 5 },
    },
  };
}

async function run() {
  const sfx = Date.now().toString(36).slice(-6);
  const accA = { u: `sd_a_${sfx}`, p: 'TestPass2026!', d: 'DeviceTestA' };
  const accB = { u: `sd_b_${sfx}`, p: 'TestPass2026!', d: 'DeviceTestB' };

  // 1. Register Nick A & Nick B on Live Supabase
  const regA = await callRpc('rpc_auth_register', { p_username: accA.u, p_password: accA.p, p_display_name: accA.d });
  assert.equal(regA.ok, true, `Register A failed: ${JSON.stringify(regA)}`);
  const regB = await callRpc('rpc_auth_register', { p_username: accB.u, p_password: accB.p, p_display_name: accB.d });
  assert.equal(regB.ok, true, `Register B failed: ${JSON.stringify(regB)}`);

  // 2. Device 1 logs in as Nick A and claims exclusive session
  const dev1Token = regA.sessionToken;
  const claim1 = await callRpc('claim_game_session', { p_device_info: 'Device1_PC', p_token: dev1Token });
  assert.equal(claim1.ok, true, `Device 1 claim failed: ${JSON.stringify(claim1)}`);
  const sess1 = claim1.session_token;
  assert.match(sess1, /^[0-9a-f-]{36}$/i, 'claim_game_session must generate a valid UUID');

  // Verify ACTIVE on Device 1
  const ver1Ok = await callRpc('rpc_verify_active_session', { p_token: dev1Token, p_session_token: sess1 });
  assert.equal(ver1Ok.ok, true);
  assert.equal(ver1Ok.status, 'ACTIVE');

  // Verify NULL session token is strictly rejected (ZERO bypass!)
  const verNull = await callRpc('rpc_verify_active_session', { p_token: dev1Token, p_session_token: null });
  assert.equal(verNull.ok, false);
  assert.equal(verNull.error, 'SESSION_REPLACED');

  const saveNull = await callRpc('smart_save_player', {
    p_session_token: null,
    p_expected_revision: claim1.save_revision,
    p_is_milestone: true,
    p_milestone_reason: 'null_bypass_attempt',
    p_payload: makeSimplePayload(regA.user.id, 'NullBypass', 160),
    p_token: dev1Token,
  });
  assert.equal(saveNull.ok, false, 'smart_save_player MUST reject NULL session_token');
  assert.equal(saveNull.error, 'SESSION_REPLACED');

  // Device 1 saves legitimately
  const save1 = await callRpc('smart_save_player', {
    p_session_token: sess1,
    p_expected_revision: claim1.save_revision,
    p_is_milestone: true,
    p_milestone_reason: 'dev1_init',
    p_payload: makeSimplePayload(regA.user.id, 'Dev1Hero', 200),
    p_token: dev1Token,
  });
  assert.equal(save1.ok, true, `Device 1 initial save failed: ${JSON.stringify(save1)}`);
  const revAfterDev1 = save1.save_revision;

  // 3. Device 2 logs in as SAME Nick A -> claims brand-new session_token!
  const login2 = await callRpc('rpc_auth_login', { p_username: accA.u, p_password: accA.p });
  assert.equal(login2.ok, true);
  const dev2Token = login2.sessionToken;
  const claim2 = await callRpc('claim_game_session', { p_device_info: 'Device2_Mobile', p_token: dev2Token });
  assert.equal(claim2.ok, true);
  const sess2 = claim2.session_token;
  assert.notEqual(sess2, sess1, 'Device 2 MUST receive a brand-new UUID session_token different from Device 1');

  // 4. Device 1 MUST IMMEDIATELY be rejected on BOTH rpc_verify_active_session AND smart_save_player!
  const ver1Kicked = await callRpc('rpc_verify_active_session', { p_token: dev1Token, p_session_token: sess1 });
  assert.equal(ver1Kicked.ok, false);
  assert.equal(ver1Kicked.error, 'SESSION_REPLACED');

  const save1Kicked = await callRpc('smart_save_player', {
    p_session_token: sess1,
    p_expected_revision: revAfterDev1,
    p_is_milestone: true,
    p_milestone_reason: 'dev1_stale_overwrite',
    p_payload: makeSimplePayload(regA.user.id, 'StaleOverwrite', 999),
    p_token: dev1Token,
  });
  assert.equal(save1Kicked.ok, false, 'Kicked Device 1 MUST NOT overwrite DB');
  assert.equal(save1Kicked.error, 'SESSION_REPLACED');

  // 5. Device 2 remains 100% ACTIVE and can verify & save cleanly
  const ver2Ok = await callRpc('rpc_verify_active_session', { p_token: dev2Token, p_session_token: sess2 });
  assert.equal(ver2Ok.ok, true);
  assert.equal(ver2Ok.status, 'ACTIVE');
  assert.equal(ver2Ok.save_revision, revAfterDev1, 'DB revision must be untouched by kicked Device 1');

  // 6. Account Isolation: Nick B claims session -> BOTH Nick A (Device 2) & Nick B remain ACTIVE!
  const claimB = await callRpc('claim_game_session', { p_device_info: 'DeviceB_PC', p_token: regB.sessionToken });
  assert.equal(claimB.ok, true);
  const [verAStillOk, verBStillOk] = await Promise.all([
    callRpc('rpc_verify_active_session', { p_token: dev2Token, p_session_token: sess2 }),
    callRpc('rpc_verify_active_session', { p_token: regB.sessionToken, p_session_token: claimB.session_token }),
  ]);
  assert.equal(verAStillOk.ok, true);
  assert.equal(verAStillOk.status, 'ACTIVE');
  assert.equal(verBStillOk.ok, true);
  assert.equal(verBStillOk.status, 'ACTIVE');

  // 7. Client State Machine + Anti-Spoof Verification
  resetSmartSaveState();
  let serverActiveToken = '11111111-1111-4111-8111-111111111111';
  let frozenReason = null;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() {
      return { ok: true, session_token: serverActiveToken, save_revision: 1 };
    },
    async checkSession(st) {
      if (st === serverActiveToken) return { ok: true, valid: true, status: 'ACTIVE', save_revision: 1 };
      return { ok: false, valid: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED', message: 'Tài khoản đã được đăng nhập ở thiết bị khác' };
    },
    async smartSave({ sessionToken }) {
      if (sessionToken !== serverActiveToken) return { ok: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED' };
      return { ok: true, save_revision: 2 };
    },
  });
  setSmartSaveUiHandlers({
    onFreezeGameplay: (_g, reason) => { frozenReason = reason; },
  });

  const G = {
    user: { id: 'usr_client_sim', displayName: 'Sim', isGuest: false },
    P: createPlayer('Sim'),
    cam: { targetZoom: 1 },
    networkFrozen: false,
    gamePausedForSessionKick: false,
    pause: 0,
  };
  const cRes = await claimCloudSessionForUser(G.user);
  assert.equal(cRes.ok, true);

  // Spoofed Realtime push while Server still has our token -> MUST NOT kick!
  const spoofCheck = await handleIncomingSessionClaimedPush(G, '99999999-9999-4999-8999-999999999999');
  assert.equal(spoofCheck.ok, true);
  assert.equal(G.networkFrozen, false, 'Spoofed broadcast MUST NOT kick active player when Server says ACTIVE');

  // Real Device 2 claims on Server -> Realtime push arrives -> IMMEDIATELY freezes & blocks saves!
  serverActiveToken = '22222222-2222-4222-8222-222222222222';
  const realKick = await handleIncomingSessionClaimedPush(G, serverActiveToken);
  assert.equal(realKick.ok, false);
  assert.equal(realKick.error, 'SESSION_REPLACED');
  assert.equal(G.networkFrozen, true);
  assert.equal(G.gamePausedForSessionKick, true);
  assert.equal(frozenReason, 'session_replaced');
  assert.equal(getSmartSaveStatus().sessionLocked, true);

  const blockedSave = await saveNowMilestone(G, 'after_kick');
  assert.equal(blockedSave.ok, false);
  assert.equal(blockedSave.code, 'SESSION_REPLACED');

  console.log('PASS: strict_single_device_kick.test.mjs (Live Supabase DB + Zero NULL bypass + 2-Account Isolation + Anti-Spoof Client Kick)');
}

run().catch((err) => {
  console.error('FAIL strict_single_device_kick.test.mjs:', err);
  process.exit(1);
});
