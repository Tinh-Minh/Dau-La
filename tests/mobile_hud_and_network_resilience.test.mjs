// Specialized Automated Verification Suite — Mobile Dungeon HUD Safe-Zone & Resilient Network Monitor (v2.3.1)
// Verifies:
//  1. 2 consecutive timeout/HTTP 503 errors -> 0 freeze, subtle 'stabilizing' state, auto-recovers & resets consecutiveErrors = 0
//  2. Brief transient 'offline' event (Wi-Fi <-> 4G switch) -> 0 freeze when 'online' returns before grace expires
//  3. Sustained genuine network loss (all 3 backoff retries fail / sustained offline + failed probe) -> NRO hard-freeze,
//     then auto-unlocks smoothly when network recovers & rpc_verify_active_session returns ACTIVE
//  4. SESSION_REPLACED -> instant hard-kick with 0 delay
//  5. HTTP 401 / AUTH_EXPIRED -> separated cleanly (NEVER misreported as network disconnect)
//  6. Single-Flight inFlight guard + recent-RPC skip + sw.js explicit *.supabase.co bypass + 12-14s mobile timeouts
//  7. Mobile HUD Safe Zone math across 667x375, 800x360, 844x390 -> >= 4px margin on both Left & Right

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createPlayer } from '../js/entities/player.js';
import {
  SESSION_HEARTBEAT_MS,
  RECENT_RPC_SKIP_MS,
  RETRY_BACKOFF_MS,
  OFFLINE_GRACE_MS,
  MIN_OUTAGE_DURATION_MS,
  resetSmartSaveState,
  setNetworkTimingsForTest,
  setSmartSaveRpcTransport,
  setSmartSaveUiHandlers,
  claimCloudSessionForUser,
  verifyAndResyncSession,
  recordSuccessfulCloudRpc,
  handleBrowserOfflineEvent,
  handleBrowserOnlineEvent,
  handleIncomingSessionClaimedPush,
  getSmartSaveStatus,
} from '../js/core/smartSaveManager.js';
import { getMobileHudSafeZone } from '../js/render/hud.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeMockGame(name = 'NetResilienceQA') {
  return {
    user: { id: 'usr_net_res_qa', username: 'netres', displayName: name, isGuest: false },
    P: createPlayer(name),
    controlMode: 'mobile',
    soulIdx: 0,
    gender: 'male',
    appearanceIdx: -1,
    unlockedCities: [0],
    networkFrozen: false,
    networkFreezeReason: null,
    gamePausedForSessionKick: false,
    pause: 0,
    say: () => {},
  };
}

function setNavOnline(val) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: !!val, userAgent: 'MobileQA' },
    configurable: true,
  });
}

async function testStaticContractsAndSwBypass() {
  // Check default production constants
  assert(SESSION_HEARTBEAT_MS >= 8000 && SESSION_HEARTBEAT_MS <= 10000, `Expected 8-10s heartbeat, got ${SESSION_HEARTBEAT_MS}`);
  assert.equal(RECENT_RPC_SKIP_MS, 8000);
  assert.deepEqual(RETRY_BACKOFF_MS, [2000, 4000, 6000]);
  assert(OFFLINE_GRACE_MS >= 6000);
  assert(MIN_OUTAGE_DURATION_MS >= 15000);

  // Check sw.js explicitly bypasses *.supabase.co
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(swSrc.includes("url.hostname.endsWith('.supabase.co')"), 'sw.js MUST explicitly bypass *.supabase.co');

  // Check supabaseCloud.js timeouts >= 12s & 14s
  const sbSrc = fs.readFileSync(path.join(ROOT, 'js/services/supabaseCloud.js'), 'utf8');
  assert(sbSrc.includes('DEFAULT_FETCH_TIMEOUT_MS = 14_000'), 'sbFetch default timeout must be 14s for mobile');
  assert(sbSrc.includes('HEARTBEAT_TIMEOUT_MS = 12_000'), 'checkSession heartbeat timeout must be 12s for mobile');
  assert(sbSrc.includes('recordSuccessfulCloudRpc'), 'sbFetch must reset failure counters on any successful cloud RPC');

  // Check realtimeMultiplayer.js worker interval is 9s (not 5s spam)
  const rtSrc = fs.readFileSync(path.join(ROOT, 'js/services/realtimeMultiplayer.js'), 'utf8');
  assert(rtSrc.includes('SESSION_WORKER_VERIFY_MS = 9000'), 'Web Worker verify interval must be 9000ms');

  // Check Mobile HUD safe-zone math on all 3 phone sizes
  for (const [vw, vh] of [[667, 375], [800, 360], [844, 390]]) {
    const safe = getMobileHudSafeZone(vw, vh, { controlMode: 'mobile' });
    assert.equal(safe.isMob, true);
    assert(safe.safeLeft >= safe.playerHudRect.right + 4, `${vw}x${vh}: safeLeft ${safe.safeLeft} < leftHud ${safe.playerHudRect.right}+4`);
    assert(safe.safeRight <= safe.rightClusterRect.left - 4, `${vw}x${vh}: safeRight ${safe.safeRight} > rightCluster ${safe.rightClusterRect.left}-4`);
    assert(safe.safeWidth >= 200, `${vw}x${vh}: safeWidth too narrow (${safe.safeWidth})`);
  }
}

async function testTransient2FailsNeverFreezeAndAutoRecover() {
  resetSmartSaveState();
  setNavOnline(true);
  setNetworkTimingsForTest({
    recentRpcSkipMs: 500,
    retryBackoffMs: [35, 45, 55],
    minOutageMs: 140,
    offlineGraceMs: 90,
    reconnectRetryMs: 40,
  });

  let callCount = 0;
  let freezeCalls = 0;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: 'sess-t1', save_revision: 1 }; },
    async checkSession() {
      callCount += 1;
      if (callCount <= 2) {
        const err = new Error(callCount === 1 ? 'AbortError' : 'HTTP 503');
        err.status = callCount === 2 ? 503 : 0;
        err.isTransient = true;
        throw err;
      }
      return { ok: true, valid: true, status: 'ACTIVE', save_revision: 1 };
    },
    async smartSave() { return { ok: true, save_revision: 2 }; },
  });
  setSmartSaveUiHandlers({
    onFreezeGameplay: () => { freezeCalls += 1; },
    onUnfreezeGameplay: () => {},
  });

  const G = makeMockGame();
  await claimCloudSessionForUser(G.user);

  // Trigger fail #1 (timeout) -> schedules retry #1 (HTTP 503 -> stabilizing pill) -> retry #2 succeeds!
  const r1 = await verifyAndResyncSession(G, { bypassRecentSkip: true });
  assert.equal(r1.ok, false);
  assert.equal(G.networkFrozen, false, 'Fail #1 MUST NOT freeze gameplay');
  assert.equal(getSmartSaveStatus().stabilizing, false, 'Fail #1 should remain completely silent');

  await sleep(60); // Retry #1 fires (fail #2 -> HTTP 503) -> stabilizing pill ON, STILL 0 freeze!
  assert.equal(G.networkFrozen, false, 'Fail #2 (503) MUST NOT freeze gameplay');
  assert.equal(getSmartSaveStatus().syncStatus, 'stabilizing', 'Fail #2 should only show subtle stabilizing status');

  await sleep(90); // Retry #2 fires -> ACTIVE!
  assert.equal(callCount, 3, 'Should have auto-retried and succeeded on 3rd attempt');
  assert.equal(freezeCalls, 0, 'ZERO disconnect modal freezes during 2 transient failures');
  assert.equal(G.networkFrozen, false);
  assert.equal(getSmartSaveStatus().consecutiveErrors, 0, 'consecutiveErrors MUST reset to 0 on recovery');
  assert.equal(getSmartSaveStatus().stabilizing, false);
  assert.equal(getSmartSaveStatus().syncStatus, 'cloud_synced');
}

async function testBriefOfflineBlipNeverFreezes() {
  resetSmartSaveState();
  setNavOnline(true);
  setNetworkTimingsForTest({
    recentRpcSkipMs: 500,
    retryBackoffMs: [35, 45, 55],
    minOutageMs: 140,
    offlineGraceMs: 120,
    reconnectRetryMs: 40,
  });

  let freezeCalls = 0;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: 'sess-blip', save_revision: 1 }; },
    async checkSession() { return { ok: true, valid: true, status: 'ACTIVE', save_revision: 1 }; },
    async smartSave() { return { ok: true, save_revision: 2 }; },
  });
  setSmartSaveUiHandlers({
    onFreezeGameplay: () => { freezeCalls += 1; },
  });

  const G = makeMockGame();
  await claimCloudSessionForUser(G.user);

  // Brief offline blip (50ms < 120ms grace, equivalent to 2s < 6s in production)
  setNavOnline(false);
  handleBrowserOfflineEvent(G);
  await sleep(50);
  assert.equal(G.networkFrozen, false, 'Brief offline blip MUST NOT freeze screen');

  // Network returns (Wi-Fi -> 4G switch complete)
  setNavOnline(true);
  await handleBrowserOnlineEvent(G);
  await sleep(110); // Past original grace window
  assert.equal(freezeCalls, 0, 'Cancelled offline grace timer must produce ZERO freezes');
  assert.equal(G.networkFrozen, false);
}

async function testSustainedOutageFreezesThenAutoUnlocks() {
  resetSmartSaveState();
  setNavOnline(true);
  setNetworkTimingsForTest({
    recentRpcSkipMs: 500,
    retryBackoffMs: [30, 40, 50],
    minOutageMs: 110,
    offlineGraceMs: 70,
    reconnectRetryMs: 40,
  });

  let serverUp = false;
  let freezeCalls = 0;
  let unfreezeCalls = 0;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: 'sess-outage', save_revision: 3 }; },
    async checkSession() {
      if (!serverUp) {
        const err = new Error('Network unreachable');
        err.isTransient = true;
        throw err;
      }
      return { ok: true, valid: true, status: 'ACTIVE', save_revision: 3 };
    },
    async smartSave() { return { ok: true, save_revision: 4 }; },
  });
  setSmartSaveUiHandlers({
    onFreezeGameplay: () => { freezeCalls += 1; },
    onUnfreezeGameplay: () => { unfreezeCalls += 1; },
  });

  const G = makeMockGame();
  await claimCloudSessionForUser(G.user);

  // Start sustained outage -> exhaust all 3 retries (30 + 40 + 50 = 120ms >= 110ms)
  await verifyAndResyncSession(G, { bypassRecentSkip: true });
  await sleep(220);

  assert.equal(G.networkFrozen, true, 'Sustained outage after 3 failed retries MUST hard-freeze NRO style');
  assert.equal(getSmartSaveStatus().syncStatus, 'disconnected');
  assert.equal(freezeCalls, 1);

  // Now network recovers & server confirms session ACTIVE -> MUST auto-unlock cleanly!
  serverUp = true;
  const rec = await handleBrowserOnlineEvent(G);
  assert.equal(rec.ok, true);
  assert.equal(G.networkFrozen, false, 'Recovering network + ACTIVE session MUST auto-unlock gameplay');
  assert.equal(unfreezeCalls, 1);
  assert.equal(getSmartSaveStatus().syncStatus, 'cloud_synced');
}

async function testSessionReplacedInstantKickAndAuth401Separation() {
  // A) SESSION_REPLACED -> instant hard kick (0 delay!)
  resetSmartSaveState();
  setNavOnline(true);
  setNetworkTimingsForTest(null);
  let activeTok = 'tok-device-1';
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: activeTok, save_revision: 1 }; },
    async checkSession(st) {
      if (st === activeTok) return { ok: true, valid: true, status: 'ACTIVE', save_revision: 1 };
      return { ok: false, valid: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED', message: 'Tài khoản đã đăng nhập ở thiết bị khác' };
    },
    async smartSave() { return { ok: true, save_revision: 2 }; },
  });
  setSmartSaveUiHandlers({ onFreezeGameplay: () => {} });

  const G = makeMockGame();
  await claimCloudSessionForUser(G.user);
  activeTok = 'tok-device-2';
  const t0 = Date.now();
  const kickRes = await handleIncomingSessionClaimedPush(G, activeTok);
  const elapsed = Date.now() - t0;
  assert.equal(kickRes.code, 'SESSION_REPLACED');
  assert.equal(G.networkFrozen, true);
  assert.equal(G.gamePausedForSessionKick, true);
  assert.equal(getSmartSaveStatus().sessionLocked, true);
  assert(elapsed < 500, `SESSION_REPLACED kick must be instant, took ${elapsed}ms`);

  // B) HTTP 401 Auth Expired -> strictly separated from network disconnect!
  resetSmartSaveState();
  let freezeReason = null;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: 'tok-401', save_revision: 1 }; },
    async checkSession() {
      const err = new Error('HTTP 401');
      err.status = 401;
      err.isAuthExpired = true;
      throw err;
    },
    async smartSave() { return { ok: true, save_revision: 2 }; },
  });
  setSmartSaveUiHandlers({
    onFreezeGameplay: (_g, r) => { freezeReason = r; },
  });
  const G2 = makeMockGame('Auth401QA');
  await claimCloudSessionForUser(G2.user);
  const res401 = await verifyAndResyncSession(G2, { bypassRecentSkip: true });
  assert.equal(res401.code, 'AUTH_EXPIRED');
  assert.equal(freezeReason, 'auth_expired', 'HTTP 401 must trigger auth_expired, NEVER offline/disconnected');
  assert.equal(getSmartSaveStatus().syncStatus, 'auth_expired');
  assert.equal(getSmartSaveStatus().disconnected, false);
}

async function testSingleFlightAndRecentRpcSkip() {
  resetSmartSaveState();
  setNavOnline(true);
  setNetworkTimingsForTest(null);

  let activeCalls = 0;
  let maxParallel = 0;
  let totalCalls = 0;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() { return { ok: true, session_token: 'tok-sf', save_revision: 1 }; },
    async checkSession() {
      totalCalls += 1;
      activeCalls += 1;
      maxParallel = Math.max(maxParallel, activeCalls);
      await sleep(50);
      activeCalls -= 1;
      return { ok: true, valid: true, status: 'ACTIVE', save_revision: 1 };
    },
    async smartSave() { return { ok: true, save_revision: 2 }; },
  });
  const G = makeMockGame('SingleFlightQA');
  await claimCloudSessionForUser(G.user);

  // Immediately after claimSession (which sets lastCloudSuccessAt = now), periodic heartbeat within 8s is SKIPPED!
  const skipped = await verifyAndResyncSession(G, { fromHeartbeat: true });
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.recentRpc, true);
  assert.equal(totalCalls, 0);

  // Fire 2 simultaneous calls -> Single-Flight guard allows strictly 1!
  const [a, b] = await Promise.all([
    verifyAndResyncSession(G, { bypassRecentSkip: true }),
    verifyAndResyncSession(G, { bypassRecentSkip: true }),
  ]);
  assert.equal(maxParallel, 1, 'Heartbeat must enforce strict Single-Flight inFlight guard');
  assert.equal(totalCalls, 1, 'Second overlapping heartbeat must be skipped');
  assert.equal(a.ok, true);
  assert.equal(b.inFlight, true);

  // Any other RPC succeeding calls recordSuccessfulCloudRpc() -> resets consecutive errors & skips next 8s periodic heartbeat
  recordSuccessfulCloudRpc(Date.now());
  const skipped2 = await verifyAndResyncSession(G, { fromHeartbeat: true });
  assert.equal(skipped2.recentRpc, true);
}

async function main() {
  try {
    await testStaticContractsAndSwBypass();
    await testTransient2FailsNeverFreezeAndAutoRecover();
    await testBriefOfflineBlipNeverFreezes();
    await testSustainedOutageFreezesThenAutoUnlocks();
    await testSessionReplacedInstantKickAndAuth401Separation();
    await testSingleFlightAndRecentRpcSkip();
    console.log(JSON.stringify({
      ok: true,
      transient2FailsZeroFreeze: true,
      briefOfflineBlipZeroFreeze: true,
      sustainedOutageLocksAndAutoUnlocks: true,
      sessionReplacedInstantKick: true,
      auth401Separated: true,
      singleFlightAndRecentRpcSkip: true,
      swSupabaseBypassVerified: true,
      mobileHudSafeZoneVerified: ['667x375', '800x360', '844x390'],
    }));
  } finally {
    setNetworkTimingsForTest(null);
    resetSmartSaveState();
  }
}

main().catch((err) => {
  console.error('MOBILE_HUD_NETWORK_RESILIENCE_FAILED:', err);
  process.exit(1);
});

