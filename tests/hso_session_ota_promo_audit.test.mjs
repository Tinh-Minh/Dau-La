// Comprehensive Audit Suite for App Infrastructure Package (v2.18.2):
//   1. HSO Session Guard & Cross-Account / Multi-Tab Protection (>= 50% Unhappy-Cases)
//   2. GitHub In-App Delta OTA Bundle, SHA-256 Verification, Atomic Swap & Rollback Unhappy-Cases
//   3. APP_ONLY_MODE Web Gate vs Native Shell Pass-Through
//   4. 7/7 Promo Media Integrity + index.html / game.html / manifest.json / README.md Wiring
//   5. Strict Isolation Gate (0 locked files touched vs main)

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  PROMO_MEDIA_LIST,
  DEFAULT_HERO_COVER_PATH,
  getHeroCoverMedia,
} from '../js/config/promoMedia.js';
import {
  activeSessionStore,
  assertExpectedAccountForSave,
  configureSessionGuardHooks,
  enforceHsoDisconnectLock,
  getSessionGuardState,
  handleCrossTabStorageEvent,
  LOCAL_HINT_KEYS,
  resetSessionGuardState,
  unlockHsoDisconnectLock,
  verifySessionOnVisibilityReturn,
} from '../js/services/sessionGuard.js';
import {
  resetSmartSaveState,
  setSmartSaveRpcTransport,
  claimCloudSessionForUser,
  saveNowMilestone,
} from '../js/core/smartSaveManager.js';
import { buildSavePayload } from '../js/core/saveSystem.js';
import { createPlayer } from '../js/entities/player.js';
import { evaluateAppOnlyGate } from '../js/core/appOnlyGate.js';
import {
  clampFrameDt,
  clampFrameDtMs,
  createLoopTimingState,
  stepMainLoopTiming,
} from '../js/core/tabLifecycleManager.js';
import { buildOtaManifest, computeOtaDelta, shouldExcludeFromOta } from '../scripts/build_ota_bundle.mjs';

const require = createRequire(import.meta.url);
const otaEngine = require('../desktop/otaEngine.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function makeMemStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => { m.clear(); },
    dump: () => Object.fromEntries(m.entries()),
  };
}

function sha256(strOrBuf) {
  return crypto.createHash('sha256').update(strOrBuf).digest('hex');
}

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
    console.error(`  [FAIL]${unhappy ? ' [UNHAPPY]' : ''} ${name}:`, err?.message || err);
  }
}

console.log('\n=== HSO SESSION GUARD · OTA DELTA · 7 PROMO ART AUDIT (v2.18.2) ===\n');

// ---------------------------------------------------------------------------
// 1. UNHAPPY: Cross-Account / Multi-Tab localStorage Hijack Guard
// ---------------------------------------------------------------------------
await test('Nick A token isolated in sessionStorage/RAM despite localStorage overwrite by Nick B', async () => {
  resetSessionGuardState({ clearSession: true });
  const tabASessionStorage = makeMemStorage();
  const sharedLocalStorage = makeMemStorage();

  activeSessionStore.setActiveSession({
    authToken: 'token_nick_A_secret_111',
    accountId: 'acc_nick_A',
    sessionId: 'sess_A_001',
    username: 'nickA',
    sessionStorageImpl: tabASessionStorage,
    localStorageImpl: sharedLocalStorage,
  });

  // Simulate Tab B overwriting shared localStorage with Nick B credentials & cross-tab notice
  sharedLocalStorage.setItem('dtdl_cloud_token_v1', 'token_nick_B_hijack_999');
  sharedLocalStorage.setItem('dtdl_session_v1', JSON.stringify({ id: 'acc_nick_B', username: 'nickB' }));
  const tabBNotice = JSON.stringify({ accountId: 'acc_nick_B', tabId: 'tab_foreign_B', ts: Date.now() });
  sharedLocalStorage.setItem(LOCAL_HINT_KEYS.CROSS_TAB_NOTICE, tabBNotice);

  const r1 = handleCrossTabStorageEvent(
    { key: 'dtdl_cloud_token_v1', newValue: 'token_nick_B_hijack_999' },
    { sessionStorageImpl: tabASessionStorage },
  );
  assert.equal(r1.action, 'blocked_shared_localstorage_hijack');

  const r2 = handleCrossTabStorageEvent(
    { key: LOCAL_HINT_KEYS.CROSS_TAB_NOTICE, newValue: tabBNotice },
    { sessionStorageImpl: tabASessionStorage },
  );
  assert.equal(r2.action, 'isolated_different_account');

  // Verify Nick A's activeSessionStore is 100% intact & NEVER overwritten by Nick B!
  const activeA = activeSessionStore.getActiveSession({ sessionStorageImpl: tabASessionStorage });
  assert.equal(activeA.authToken, 'token_nick_A_secret_111');
  assert.equal(activeA.accountId, 'acc_nick_A');
  assert.equal(activeA.sessionId, 'sess_A_001');
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 2. UNHAPPY: Same Account Logged In From Another Tab -> Instant SESSION_DISPLACED
// ---------------------------------------------------------------------------
await test('Same account login notice from another tab triggers instant HSO SESSION_DISPLACED freeze', async () => {
  resetSessionGuardState({ clearSession: true });
  const tabASessionStorage = makeMemStorage();
  const sharedLocalStorage = makeMemStorage();
  const G = {
    user: { id: 'acc_nick_A', username: 'nickA', isGuest: false },
    P: createPlayer('NickA'),
    pause: false,
    networkFrozen: false,
    input: { keys: { w: 1, d: 1 }, btn: { a: 1 } },
  };
  activeSessionStore.setActiveSession({
    authToken: 'token_A',
    accountId: 'acc_nick_A',
    sessionId: 'sess_A',
    username: 'nickA',
    sessionStorageImpl: tabASessionStorage,
    localStorageImpl: sharedLocalStorage,
  });

  const sameAccOtherTab = JSON.stringify({ accountId: 'acc_nick_A', tabId: 'tab_other_window', ts: Date.now() });
  const res = handleCrossTabStorageEvent(
    { key: LOCAL_HINT_KEYS.CROSS_TAB_NOTICE, newValue: sameAccOtherTab },
    { G, sessionStorageImpl: tabASessionStorage },
  );
  assert.equal(res.action, 'locked_same_account_other_tab');
  assert.equal(G.pause, true);
  assert.equal(G.networkFrozen, true);
  assert.equal(G.input.keys.w, 0);
  assert.equal(G.input.btn.a, 0);
  assert.equal(getSessionGuardState().lockReason, 'SESSION_DISPLACED');
  assert.equal(getSessionGuardState().autoSaveLocked, true);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 3. UNHAPPY: expected_account_id Mismatch -> 100% Save Abort (0 RPCs Sent!)
// ---------------------------------------------------------------------------
await test('Mismatched expected_account_id aborts save in buildSavePayload & smartSaveManager (0 RPC sent)', async () => {
  resetSessionGuardState({ clearSession: true });
  resetSmartSaveState();

  const tabStore = makeMemStorage();
  activeSessionStore.setActiveSession({
    authToken: 'tok_A',
    accountId: 'acc_nick_A',
    sessionId: 'sess_A',
    username: 'nickA',
    sessionStorageImpl: tabStore,
    broadcastNotice: false,
  });

  let rpcSaveCalls = 0;
  setSmartSaveRpcTransport({
    hasCloudAuth: () => true,
    async claimSession() {
      return { ok: true, session_token: 'sess_A', save_revision: 1 };
    },
    async smartSave() {
      rpcSaveCalls++;
      return { ok: true, save_revision: 2 };
    },
  });

  // Claim session as acc_nick_A
  const claim = await claimCloudSessionForUser({ id: 'acc_nick_A', isGuest: false });
  assert.equal(claim.ok, true);

  // Now simulate cross-account corruption where G holds acc_nick_B (1 char diff!)
  const corruptedG = {
    user: { id: 'acc_nick_B', username: 'nickB', displayName: 'Nick B', isGuest: false },
    loadedAccountId: 'acc_nick_B',
    activeSlot: 0,
    P: createPlayer('NickB'),
    soulIdx: 0,
    gender: 'male',
    pause: false,
    networkFrozen: false,
    input: { keys: { a: 1 }, btn: {} },
  };
  corruptedG.P.slotIndex = 0;

  // Direct guard check
  const direct = assertExpectedAccountForSave({
    currentLoadedAccountId: 'acc_nick_B',
    expectedAccountId: 'acc_nick_B',
    activeAccountId: 'acc_nick_A',
    source: 'unit_test',
    enforceLock: false,
  });
  assert.equal(direct.ok, false);
  assert.equal(direct.aborted, true);
  assert.equal(direct.code, 'ACCOUNT_MISMATCH_SAVE_ABORTED');

  // buildSavePayload must reject mismatched account -> null
  assert.equal(buildSavePayload(corruptedG), null);

  // saveNowMilestone must abort BEFORE calling rpcTransport.smartSave!
  const saveRes = await saveNowMilestone(corruptedG, 'milestone_tamper');
  assert.equal(saveRes.ok, false);
  assert.equal(saveRes.code, 'ACCOUNT_MISMATCH_SAVE_ABORTED');
  assert.equal(rpcSaveCalls, 0, 'ZERO RPC requests may be sent on account mismatch!');
  assert.equal(getSessionGuardState().autoSaveLocked, true);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 4. UNHAPPY: SESSION_DISPLACED Hard Lock Cannot Be Bypassed by Unlock
// ---------------------------------------------------------------------------
await test('SESSION_DISPLACED enforces G.pause=true, locks auto-save & refuses silent unlock', async () => {
  resetSessionGuardState({ clearSession: true });
  let stopRtCount = 0;
  let lockAutoSaveCount = 0;
  configureSessionGuardHooks({
    stopRealtime: () => { stopRtCount++; },
    lockAutoSave: () => { lockAutoSaveCount++; },
  });

  const G = {
    user: { id: 'acc_1', isGuest: false },
    P: createPlayer('TestHero'),
    pause: false,
    networkFrozen: false,
    input: { keys: { w: 1, s: 1 }, btn: { s0: 1 }, down: true },
  };
  G.P.vx = 180;
  G.P.vy = -90;
  G.P.autoCombat = true;

  const st = enforceHsoDisconnectLock(G, 'SESSION_DISPLACED', '', { mountOverlay: false });
  assert.equal(st.locked, true);
  assert.equal(st.autoSaveLocked, true);
  assert.equal(st.lockReason, 'SESSION_DISPLACED');
  assert.equal(G.pause, true);
  assert.equal(G.networkFrozen, true);
  assert.equal(G.P.vx, 0);
  assert.equal(G.P.vy, 0);
  assert.equal(G.P.autoCombat, false);
  assert.equal(G.input.keys.w, 0);
  assert.equal(G.input.btn.s0, 0);
  assert.ok(stopRtCount >= 1);
  assert.ok(lockAutoSaveCount >= 1);

  // Attempting to unlock a displaced session without fresh login MUST fail
  assert.equal(unlockHsoDisconnectLock(G), false);
  assert.equal(G.pause, true);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 5. UNHAPPY -> RECOVERY: NETWORK_LOST Freezes Instantly & Visibility Return Reconnects Realtime
// ---------------------------------------------------------------------------
await test('NETWORK_LOST freezes gameplay & visibility return verifies session + reconnects dropped Realtime', async () => {
  resetSessionGuardState({ clearSession: true });
  const tabStore = makeMemStorage();
  activeSessionStore.setActiveSession({
    authToken: 'tok_net',
    accountId: 'acc_net',
    sessionId: 'sess_net_1',
    username: 'netuser',
    sessionStorageImpl: tabStore,
    broadcastNotice: false,
  });

  let checkCalls = 0;
  let rtReconnected = 0;
  let rtConnected = false;
  configureSessionGuardHooks({
    checkSession: async (sid) => {
      checkCalls++;
      assert.equal(sid, 'sess_net_1');
      return { ok: true, valid: true, status: 'ACTIVE' };
    },
    isRealtimeConnected: () => rtConnected,
    reconnectRealtime: () => { rtReconnected++; rtConnected = true; },
    stopRealtime: () => { rtConnected = false; },
    lockAutoSave: () => {},
  });

  const G = {
    user: { id: 'acc_net', isGuest: false },
    loadedAccountId: 'acc_net',
    P: createPlayer('NetHero'),
    pause: false,
    networkFrozen: false,
    input: { keys: { d: 1 }, btn: {} },
  };

  enforceHsoDisconnectLock(G, 'NETWORK_LOST', '', { mountOverlay: false });
  assert.equal(G.pause, true);
  assert.equal(getSessionGuardState().lockReason, 'NETWORK_LOST');

  // User returns to tab while network is back & session still ACTIVE, but Realtime dropped
  const ret = await verifySessionOnVisibilityReturn(G, { realtimeReconnectDelayMs: 0, doc: null });
  assert.equal(ret.ok, true);
  assert.equal(ret.status, 'ACTIVE');
  assert.equal(ret.realtimeReconnecting, true);
  assert.equal(checkCalls, 1);
  assert.equal(rtReconnected, 1);
  assert.equal(G.pause, false);
  assert.equal(getSessionGuardState().locked, false);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 6. HAPPY: Real build_ota_bundle.mjs Manifest + Exact Delta Diff
// ---------------------------------------------------------------------------
await test('build_ota_bundle.mjs generates valid ota-manifest.json & computeOtaDelta selects ONLY changed files', async () => {
  const tmpOut = path.join(os.tmpdir(), `dtdl_ota_manifest_${Date.now()}.json`);
  try {
    const manifest = buildOtaManifest({
      rootDir: ROOT,
      outManifestPath: tmpOut,
    });
    assert.ok(fs.existsSync(tmpOut));
    assert.ok(manifest.version && manifest.minShellVersion >= 2);
    assert.ok(manifest.publishedAt && manifest.baseUrl.startsWith('https://'));
    assert.ok(manifest.totalFiles > 50, `Expected >50 runtime files, got ${manifest.totalFiles}`);
    assert.ok(manifest.files['game.html']?.sha256?.length === 64);
    assert.ok(manifest.files['assets/promo/cover_do_kiep_phi_thang.jpg']?.sha256?.length === 64);
    assert.ok(manifest.files['js/services/sessionGuard.js']?.sha256?.length === 64);

    // Ensure dev/test/report/shell files are strictly excluded!
    for (const rel of Object.keys(manifest.files)) {
      assert.ok(!shouldExcludeFromOta(rel), `Excluded path leaked into manifest: ${rel}`);
      assert.ok(!rel.startsWith('tests/'), `tests/ leaked: ${rel}`);
      assert.ok(!rel.startsWith('desktop/'), `desktop/ leaked: ${rel}`);
      assert.ok(!rel.startsWith('mobile/'), `mobile/ leaked: ${rel}`);
      assert.ok(!rel.startsWith('database/'), `database/ leaked: ${rel}`);
      assert.ok(!rel.endsWith('_REPORT.md'), `report leaked: ${rel}`);
    }

    // Synthetic delta test: change 2 files + add 1 file -> delta MUST contain strictly those 3
    const remote = JSON.parse(JSON.stringify(manifest));
    remote.version = '2.18.99';
    remote.files['game.html'].sha256 = 'a'.repeat(64);
    remote.files['js/services/sessionGuard.js'].sha256 = 'b'.repeat(64);
    remote.files['js/newFeature.js'] = { sha256: 'c'.repeat(64), size: 1234 };

    const delta = computeOtaDelta(manifest, remote);
    assert.equal(delta.needsUpdate, true);
    assert.equal(delta.toDownload.length, 3);
    assert.deepEqual(
      delta.toDownload.map((f) => f.path).sort(),
      ['game.html', 'js/newFeature.js', 'js/services/sessionGuard.js'],
    );
    assert.equal(delta.unchangedCount, manifest.totalFiles - 2);
  } finally {
    try { fs.unlinkSync(tmpOut); } catch { /* ignore */ }
  }
});

// ---------------------------------------------------------------------------
// 7. UNHAPPY: OTA SHA-256 Mismatch -> Staging Cleaned, Old Version 100% Intact
// ---------------------------------------------------------------------------
await test('OTA SHA-256 mismatch rolls back cleanly, deletes .ota_staging & keeps v1 100% intact', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-ota-sha-'));
  const runtimeDir = path.join(sandbox, 'current');
  const stagingDir = path.join(sandbox, '.ota_staging');
  try {
    const v1Html = Buffer.from('<html>v1-stable</html>');
    const v1Js = Buffer.from('console.log("v1");');
    fs.mkdirSync(path.join(runtimeDir, 'js'), { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, 'game.html'), v1Html);
    fs.writeFileSync(path.join(runtimeDir, 'js', 'app.js'), v1Js);
    const localManifest = {
      version: '2.18.1',
      build: '1',
      minShellVersion: 2,
      files: {
        'game.html': { sha256: sha256(v1Html), size: v1Html.length },
        'js/app.js': { sha256: sha256(v1Js), size: v1Js.length },
      },
    };
    fs.writeFileSync(path.join(runtimeDir, 'ota-manifest.json'), JSON.stringify(localManifest));

    const v2Js = Buffer.from('console.log("v2-good");');
    const remoteManifest = {
      version: '2.18.2',
      build: '2',
      minShellVersion: 2,
      mandatory: false,
      files: {
        'game.html': { sha256: sha256(v1Html), size: v1Html.length },
        'js/app.js': { sha256: sha256(v2Js), size: v2Js.length },
      },
    };

    const res = await otaEngine.runTransactionalOtaUpdate({
      remoteManifest,
      localManifest,
      runtimeDir,
      stagingDir,
      fetchFileBuffer: async () => Buffer.from('CORRUPTED_TAMPERED_PAYLOAD'),
    });

    assert.equal(res.ok, false);
    assert.equal(res.rolledBack, true);
    assert.equal(res.code, 'SHA256_MISMATCH');
    assert.equal(res.hasPreviousVersion, true);
    assert.equal(fs.existsSync(stagingDir), false, '.ota_staging MUST be deleted after SHA-256 failure');
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'js', 'app.js'), 'utf8'), 'console.log("v1");');
    assert.equal(JSON.parse(fs.readFileSync(path.join(runtimeDir, 'ota-manifest.json'), 'utf8')).version, '2.18.1');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 8. UNHAPPY: OTA Mid-Download Network Drop & HTTP 500 -> Rollback Preserves v1
// ---------------------------------------------------------------------------
await test('OTA network drop & HTTP 500 mid-download clean .ota_staging & preserve v1 100%', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-ota-net-'));
  const runtimeDir = path.join(sandbox, 'current');
  const stagingDir = path.join(sandbox, '.ota_staging');
  try {
    const v1Html = Buffer.from('<html>v1-safe</html>');
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, 'game.html'), v1Html);
    const localManifest = {
      version: '2.18.1',
      build: '1',
      minShellVersion: 2,
      files: { 'game.html': { sha256: sha256(v1Html), size: v1Html.length } },
    };
    fs.writeFileSync(path.join(runtimeDir, 'ota-manifest.json'), JSON.stringify(localManifest));

    const f1 = Buffer.from('<html>v2</html>');
    const f2 = Buffer.from('export const x = 2;');
    const remoteManifest = {
      version: '2.18.2',
      build: '2',
      minShellVersion: 2,
      files: {
        'game.html': { sha256: sha256(f1), size: f1.length },
        'js/part2.js': { sha256: sha256(f2), size: f2.length },
      },
    };

    // Case A: Network drop on file #2
    const netRes = await otaEngine.runTransactionalOtaUpdate({
      remoteManifest,
      localManifest,
      runtimeDir,
      stagingDir,
      fetchFileBuffer: async (rel) => {
        if (rel === 'game.html') return f1;
        throw new Error('ECONNRESET');
      },
    });
    assert.equal(netRes.ok, false);
    assert.equal(netRes.rolledBack, true);
    assert.equal(netRes.code, 'NETWORK_ERROR');
    assert.equal(fs.existsSync(stagingDir), false);
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'game.html'), 'utf8'), '<html>v1-safe</html>');

    // Case B: GitHub HTTP 500 on file #2
    const httpRes = await otaEngine.runTransactionalOtaUpdate({
      remoteManifest,
      localManifest,
      runtimeDir,
      stagingDir,
      fetchFileBuffer: async (rel) => {
        if (rel === 'game.html') return f1;
        const e = new Error('Server Error');
        e.status = 500;
        throw e;
      },
    });
    assert.equal(httpRes.ok, false);
    assert.equal(httpRes.rolledBack, true);
    assert.equal(httpRes.code, 'HTTP_ERROR');
    assert.equal(fs.existsSync(stagingDir), false);
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'game.html'), 'utf8'), '<html>v1-safe</html>');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 9. HAPPY: OTA Delta Atomic Swap (v1 -> v2) + Fast Up-To-Date Skip (<1s)
// ---------------------------------------------------------------------------
await test('OTA transactional delta swap updates v1 -> v2 atomically & skips when already v2', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-ota-ok-'));
  const runtimeDir = path.join(sandbox, 'current');
  const stagingDir = path.join(sandbox, '.ota_staging');
  try {
    const v1Html = Buffer.from('<html>shared</html>');
    const v1Js = Buffer.from('console.log("old");');
    fs.mkdirSync(path.join(runtimeDir, 'js'), { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, 'game.html'), v1Html);
    fs.writeFileSync(path.join(runtimeDir, 'js', 'main.js'), v1Js);
    const localManifest = {
      version: '2.18.1',
      build: '1',
      minShellVersion: 2,
      files: {
        'game.html': { sha256: sha256(v1Html), size: v1Html.length },
        'js/main.js': { sha256: sha256(v1Js), size: v1Js.length },
      },
    };
    fs.writeFileSync(path.join(runtimeDir, 'ota-manifest.json'), JSON.stringify(localManifest));

    const v2Js = Buffer.from('console.log("new-v2");');
    const remoteManifest = {
      version: '2.18.2',
      build: '2',
      minShellVersion: 2,
      files: {
        'game.html': { sha256: sha256(v1Html), size: v1Html.length },
        'js/main.js': { sha256: sha256(v2Js), size: v2Js.length },
      },
    };

    const fetched = [];
    const res = await otaEngine.runTransactionalOtaUpdate({
      remoteManifest,
      localManifest,
      runtimeDir,
      stagingDir,
      fetchFileBuffer: async (rel) => {
        fetched.push(rel);
        if (rel === 'js/main.js') return v2Js;
        throw new Error(`Unexpected fetch of unchanged file: ${rel}`);
      },
    });

    assert.equal(res.ok, true);
    assert.equal(res.updated, true);
    assert.deepEqual(fetched, ['js/main.js'], 'Only modified file should be downloaded');
    assert.equal(fs.existsSync(stagingDir), false);
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'js', 'main.js'), 'utf8'), 'console.log("new-v2");');
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'game.html'), 'utf8'), '<html>shared</html>');

    // Second launch with same v2 manifest -> skips download immediately!
    const skipRes = await otaEngine.runTransactionalOtaUpdate({
      remoteManifest,
      runtimeDir,
      stagingDir,
      fetchFileBuffer: async () => { throw new Error('Should not fetch when already up to date'); },
    });
    assert.equal(skipRes.ok, true);
    assert.equal(skipRes.skipped, true);
    assert.equal(skipRes.downloadedCount, 0);
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 10. UNHAPPY + HAPPY: APP_ONLY_MODE Gate Blocks Web Browser, Allows EXE/APK
// ---------------------------------------------------------------------------
await test('APP_ONLY_MODE blocks regular web browser while allowing Desktop EXE & Android APK shells', async () => {
  const webWin = { location: { hostname: 'dau-tu-dai-luc.pages.dev' }, navigator: { userAgent: 'Mozilla/5.0 Chrome/130' } };
  const exeWin = { location: { hostname: 'dau-tu-dai-luc.pages.dev' }, __DTDL_SHELL__: { platform: 'desktop', shellVersion: 2, mode: 'thin-shell' } };
  const apkWin = { location: { hostname: 'dau-tu-dai-luc.pages.dev' }, __DTDL_SHELL__: { platform: 'android', shellVersion: 2, mode: 'thin-shell' } };

  const gated = evaluateAppOnlyGate({ otaConfig: { appOnlyMode: true, downloadPageUrl: './index.html' }, win: webWin });
  assert.equal(gated.allowed, false);
  assert.equal(gated.reason, 'web_browser_gated_to_app_download');

  assert.equal(evaluateAppOnlyGate({ otaConfig: { appOnlyMode: true }, win: exeWin }).allowed, true);
  assert.equal(evaluateAppOnlyGate({ otaConfig: { appOnlyMode: true }, win: apkWin }).allowed, true);
  assert.equal(evaluateAppOnlyGate({ otaConfig: { appOnlyMode: false }, win: webWin }).allowed, true);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 11. HAPPY: 7/7 Promo Media Files + Config + Landing Page + Metadata + README
// ---------------------------------------------------------------------------
await test('7/7 promo images exist with valid JPEG headers and match promoMedia.js, index.html, game.html & README.md', async () => {
  assert.equal(PROMO_MEDIA_LIST.length, 7);
  assert.equal(DEFAULT_HERO_COVER_PATH, 'assets/promo/cover_do_kiep_phi_thang.jpg');
  assert.equal(getHeroCoverMedia().path, DEFAULT_HERO_COVER_PATH);

  const expectedPaths = [
    'assets/promo/cover_do_kiep_phi_thang.jpg',
    'assets/promo/promo_son_mon_gia_vien.jpg',
    'assets/promo/promo_luyen_dan_ren_binh.jpg',
    'assets/promo/promo_loi_dai_ty_thi.jpg',
    'assets/promo/promo_dau_gia_thuong_hoi.jpg',
    'assets/promo/promo_pho_ban_san_boss.jpg',
    'assets/promo/promo_thanh_thien_gioi.jpg',
  ];
  assert.deepEqual(PROMO_MEDIA_LIST.map((m) => m.path), expectedPaths);

  for (const item of PROMO_MEDIA_LIST) {
    const absJpg = path.join(ROOT, item.path);
    const absWebp = path.join(ROOT, item.webpPath);
    assert.ok(fs.existsSync(absJpg), `Missing promo JPEG: ${item.path}`);
    assert.ok(fs.existsSync(absWebp), `Missing promo WebP: ${item.webpPath}`);
    const buf = fs.readFileSync(absJpg);
    assert.ok(buf.length > 50_000, `Promo image too small: ${item.path} (${buf.length} bytes)`);
    assert.equal(buf[0], 0xff, `Invalid JPEG magic byte 0 in ${item.path}`);
    assert.equal(buf[1], 0xd8, `Invalid JPEG magic byte 1 in ${item.path}`);
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('assets/promo/cover_do_kiep_phi_thang.jpg'));
  assert.ok(indexHtml.includes('og:image'));
  assert.ok(indexHtml.includes('twitter:image'));
  assert.ok(indexHtml.includes('Tải Bản PC (.exe)'));
  assert.ok(indexHtml.includes('Tải Bản Android (.apk)'));
  assert.ok(indexHtml.includes('promoLightbox'));

  const gameHtml = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
  assert.ok(gameHtml.includes('og:image') && gameHtml.includes('cover_do_kiep_phi_thang.jpg'));
  assert.ok(gameHtml.includes('twitter:image'));

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  for (const p of expectedPaths) {
    assert.ok(readme.includes(p), `README.md missing promo image: ${p}`);
  }

  const manifestJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(Array.isArray(manifestJson.screenshots) && manifestJson.screenshots.length >= 1);

  const workflowYml = fs.readFileSync(path.join(ROOT, '.github/workflows/release-app-and-ota.yml'), 'utf8');
  assert.ok(workflowYml.includes('build_ota_bundle.mjs'));
  assert.ok(workflowYml.includes('dau-tu-dai-luc-windows.exe'));
  assert.ok(workflowYml.includes('dau-tu-dai-luc-mobile.apk'));
});

// ---------------------------------------------------------------------------
// 12. UNHAPPY: Strict Isolation Lock Check (git diff --name-only main)
// ---------------------------------------------------------------------------
await test('Zero locked files modified compared to main', async () => {
  const out = execFileSync('git', ['diff', '--name-only', 'main'], { cwd: ROOT, encoding: 'utf8' });
  const changed = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const forbiddenPatterns = [
    /^assets\/sprites\//,
    /^js\/render\/skillVfxLot[1-4]\.js$/,
    /^js\/config\/factions\.js$/,
    /^js\/data\/equipmentSets40\.js$/,
    /^js\/systems\/serverDungeonSync\.js$/,
    /^js\/systems\/dungeonEngine\.js$/,
    /^js\/dev\/mapLayoutEditor\.js$/,
    /^js\/data\/mapLayoutOverrides\.js$/,
    /^js\/render\/hud\.js$/,
    /^css\/popupDesignSystem\.css$/,
    /^css\/mobileMobaUi\.css$/,
    /^js\/.*companion.*\.js$/i,
    /^database\//,
    /^js\/systems\/pkKarma.*\.js$/,
    /^js\/services\/liveOpsService\.js$/,
    /^js\/systems\/liveOpsUI\.js$/,
  ];
  const violations = [];
  for (const f of changed) {
    if (forbiddenPatterns.some((re) => re.test(f))) {
      violations.push(f);
    }
  }
  assert.deepEqual(violations, [], `Forbidden locked files modified: ${violations.join(', ')}`);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 13. UNHAPPY: Strict App-Only Lock (Default Block Web, Zero Web Play Link)
// ---------------------------------------------------------------------------
await test('APP_ONLY_MODE=true is locked on config, game.html pre-boot & index.html has zero web-play link', async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/ota-config.json'), 'utf8'));
  const deskCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop/ota-config.json'), 'utf8'));
  assert.equal(cfg.appOnlyMode, true);
  assert.equal(cfg.strictInstanceIsolation, true);
  assert.equal(deskCfg.appOnlyMode, true);
  assert.equal(deskCfg.strictInstanceIsolation, true);

  // Even when otaConfig is null (e.g. blocked/failed fetch), default APP_ONLY_MODE MUST block public web browsers!
  const publicWebWin = { location: { hostname: 'dau-tu-dai-luc.pages.dev', protocol: 'https:', search: '' }, navigator: { userAgent: 'Mozilla/5.0 Chrome/131' } };
  const blockedDefault = evaluateAppOnlyGate({ otaConfig: null, win: publicWebWin });
  assert.equal(blockedDefault.allowed, false);

  // Simulated prod web on localhost (?simulateProdWeb=1) MUST also be blocked!
  const simLocalWeb = { location: { hostname: '127.0.0.1', protocol: 'http:', search: '?simulateProdWeb=1' }, navigator: { userAgent: 'Mozilla/5.0 Chrome/131' } };
  assert.equal(evaluateAppOnlyGate({ otaConfig: cfg, win: simLocalWeb }).allowed, false);

  // Authentic dtdl-ota: protocol & ota.dautudailuc.local MUST pass!
  const pcOtaWin = { location: { hostname: 'app', protocol: 'dtdl-ota:', search: '' }, navigator: { userAgent: 'Electron' } };
  const andOtaWin = { location: { hostname: 'ota.dautudailuc.local', protocol: 'https:', search: '' }, navigator: { userAgent: 'DTDL-AndroidShell/2' } };
  assert.equal(evaluateAppOnlyGate({ otaConfig: cfg, win: pcOtaWin }).allowed, true);
  assert.equal(evaluateAppOnlyGate({ otaConfig: cfg, win: andOtaWin }).allowed, true);

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(!indexHtml.includes('webPlayLink'), 'index.html must NOT have webPlayLink');
  assert.ok(!indexHtml.includes('href="./game.html"'), 'index.html must NOT link to ./game.html');

  const gameHtml = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
  assert.ok(gameHtml.includes('__DTDL_WEB_BLOCKED__'), 'game.html must include synchronous pre-boot web blocker');
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 14. UNHAPPY: Strict Per-Instance Partition Isolation + Concurrent 2-App OTA Lock
// ---------------------------------------------------------------------------
await test('Each App instance uses isolated ephemeral partition & 2 concurrent Apps serialize OTA via .ota.lock cleanly', async () => {
  const deskMain = fs.readFileSync(path.join(ROOT, 'desktop/main.js'), 'utf8');
  assert.ok(deskMain.includes('const INSTANCE_PARTITION = `dtdl-app-${INSTANCE_ID}`'), 'Must use non-persistent per-process partition');
  assert.ok(!deskMain.includes('persist:dtdl'), 'Must NOT use shared persistent partition across App windows');
  assert.ok(!deskMain.includes('requestSingleInstanceLock'), 'Must allow multiple completely isolated App processes');
  assert.ok(deskMain.includes('session.fromPartition(INSTANCE_PARTITION)'));
  assert.ok(deskMain.includes('partition: INSTANCE_PARTITION'));
  assert.ok(deskMain.includes('--dtdl-instance-id='));

  const deskPreload = fs.readFileSync(path.join(ROOT, 'desktop/preload.js'), 'utf8');
  assert.ok(deskPreload.includes('isolatedPartition: true'));
  assert.ok(deskPreload.includes('appOnlyEnforced: true'));

  const andHelper = fs.readFileSync(path.join(ROOT, 'mobile/android-plugins/ShellHardeningHelper.java'), 'utf8');
  assert.ok(andHelper.includes('PROCESS_INSTANCE_ID'));
  assert.ok(andHelper.includes('isolatedApp:true'));
  assert.ok(andHelper.includes('removeSessionCookies'));

  // Real concurrent 2-App OTA race simulation on shared runtimeDir
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-ota-race-'));
  const runtimeDir = path.join(sandbox, 'current');
  const lockPath = path.join(sandbox, '.ota.lock');
  try {
    const v1 = Buffer.from('<html>v1</html>');
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, 'game.html'), v1);
    const m1 = { version: '2.18.2', build: '1', minShellVersion: 2, files: { 'game.html': { sha256: sha256(v1), size: v1.length } } };
    fs.writeFileSync(path.join(runtimeDir, 'ota-manifest.json'), JSON.stringify(m1));

    const v2 = Buffer.from('<html>v2-atomic</html>');
    const m2 = { version: '2.18.3', build: '2', minShellVersion: 2, files: { 'game.html': { sha256: sha256(v2), size: v2.length } } };

    let fetchCount = 0;
    const slowFetch = async () => {
      fetchCount++;
      await new Promise((r) => setTimeout(r, 120));
      return v2;
    };

    const [rA, rB] = await Promise.all([
      otaEngine.runTransactionalOtaUpdate({
        remoteManifest: m2,
        runtimeDir,
        stagingDir: path.join(sandbox, '.ota_staging_app1'),
        backupDir: path.join(sandbox, '.ota_backup_app1'),
        lockPath,
        instanceId: 'app1',
        fetchFileBuffer: slowFetch,
      }),
      otaEngine.runTransactionalOtaUpdate({
        remoteManifest: m2,
        runtimeDir,
        stagingDir: path.join(sandbox, '.ota_staging_app2'),
        backupDir: path.join(sandbox, '.ota_backup_app2'),
        lockPath,
        instanceId: 'app2',
        fetchFileBuffer: slowFetch,
      }),
    ]);

    assert.equal(rA.ok, true);
    assert.equal(rB.ok, true);
    assert.equal(fetchCount, 1, 'Second concurrent App must see v2 after lock release and skip redundant download!');
    assert.equal([rA.updated, rB.updated].filter(Boolean).length, 1);
    assert.equal([rA.skipped, rB.skipped].filter(Boolean).length, 1);
    assert.equal(fs.existsSync(lockPath), false, '.ota.lock must be cleaned after completion');
    assert.equal(fs.readFileSync(path.join(runtimeDir, 'game.html'), 'utf8'), '<html>v2-atomic</html>');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 15. UNHAPPY: Isolated Native App Writes ZERO Keys to Shared localStorage
// ---------------------------------------------------------------------------
await test('Isolated Native App sessionGuard writes ZERO keys to shared localStorage', async () => {
  const prevWin = globalThis.window;
  try {
    globalThis.window = { __DTDL_SHELL__: { platform: 'desktop', isolatedPartition: true, instanceId: 'pc_iso_99' } };
    resetSessionGuardState({ clearSession: true });
    const appSessionStorage = makeMemStorage();
    const sharedLocal = makeMemStorage();

    activeSessionStore.setActiveSession({
      authToken: 'tok_iso_1',
      accountId: 'acc_iso_1',
      sessionId: 'sess_iso_1',
      username: 'iso_hero',
      sessionStorageImpl: appSessionStorage,
      localStorageImpl: sharedLocal,
    });

    assert.deepEqual(sharedLocal.dump(), {}, 'Isolated Native App must write ZERO keys to shared localStorage!');
    assert.equal(activeSessionStore.getActiveSession({ sessionStorageImpl: appSessionStorage }).accountId, 'acc_iso_1');
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    resetSessionGuardState({ clearSession: true });
  }
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 16. HAPPY: Electron Anti-Background-Throttling Switches, powerSaveBlocker & Focus IPC
// ---------------------------------------------------------------------------
await test('desktop/main.js sets all 3 anti-background switches before whenReady, backgroundThrottling=false & powerSaveBlocker', async () => {
  const deskMain = fs.readFileSync(path.join(ROOT, 'desktop/main.js'), 'utf8');
  const readyIdx = deskMain.indexOf('app.whenReady()');
  assert.ok(readyIdx > 0, 'app.whenReady() must exist');

  for (const sw of [
    "app.commandLine.appendSwitch('disable-renderer-backgrounding')",
    "app.commandLine.appendSwitch('disable-background-timer-throttling')",
    "app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')",
  ]) {
    const idx = deskMain.indexOf(sw);
    assert.ok(idx > 0 && idx < readyIdx, `${sw} must run BEFORE app.whenReady()`);
  }
  assert.ok(deskMain.includes('backgroundThrottling: false'));
  assert.ok(deskMain.includes("powerSaveBlocker.start('prevent-app-suspension')"));
  assert.ok(deskMain.includes('powerSaveBlocker.stop(powerSaveBlockerId)'));
  assert.ok(deskMain.includes("'shell:windowFocusChanged'"));

  const deskPreload = fs.readFileSync(path.join(ROOT, 'desktop/preload.js'), 'utf8');
  assert.ok(deskPreload.includes('onWindowFocusChange'));
});

// ---------------------------------------------------------------------------
// 17. UNHAPPY: 15,000ms Background dt Spike Clamped Safely <= 0.05s (Zero Freeze)
// ---------------------------------------------------------------------------
await test('Simulating rawDt=15000ms (15s Alt+Tab background) clamps dt <= 0.05s with zero loop freeze', async () => {
  assert.equal(clampFrameDtMs(15000), 0.05);
  assert.equal(clampFrameDt(15), 0.05);
  assert.equal(clampFrameDt(-5), 0);
  assert.equal(clampFrameDt(Number.NaN), 0);
  assert.equal(clampFrameDt(0.016), 0.016);

  const timing = createLoopTimingState();
  const s1 = stepMainLoopTiming(1000, timing);
  assert.equal(s1.dt, 0);
  // Jump 15,000ms forward (Alt+Tab for 15 seconds)
  const s2 = stepMainLoopTiming(16000, timing);
  assert.equal(s2.resumed, true);
  assert.ok(s2.dt <= 0.05, `dt after 15s gap must be <= 0.05, got ${s2.dt}`);
  assert.equal(timing.fixedAccumulator, 0);
  // Next normal frame (16ms later)
  const s3 = stepMainLoopTiming(16016, timing);
  assert.equal(s3.resumed, false);
  assert.ok(s3.dt > 0 && s3.dt <= 0.05);
  // Large sub-resume spike (250ms)
  const s4 = stepMainLoopTiming(16266, timing);
  assert.equal(s4.dt, 0.05);
}, { unhappy: true });

// ---------------------------------------------------------------------------
// 18. UNHAPPY: Alt+Tab Realtime Drop -> Reconnect OK vs 5s Deadline Freeze & SESSION_DISPLACED
// ---------------------------------------------------------------------------
await test('Alt+Tab return reconnects dropped Realtime, freezes after 5s timeout & freezes immediately on SESSION_DISPLACED', async () => {
  const tabStore = makeMemStorage();

  // Case A: Channel TIMED_OUT on focus return -> auto-reconnects cleanly, gameplay stays unlocked!
  {
    resetSessionGuardState({ clearSession: true });
    activeSessionStore.setActiveSession({
      authToken: 'tok_rt_1',
      accountId: 'acc_rt_1',
      sessionId: 'sess_rt_1',
      username: 'rthero',
      sessionStorageImpl: tabStore,
      broadcastNotice: false,
    });
    let channelStatus = 'TIMED_OUT';
    let reconnectCalls = 0;
    configureSessionGuardHooks({
      checkSession: async () => ({ ok: true, valid: true, status: 'ACTIVE' }),
      getRealtimeStatus: () => channelStatus,
      isRealtimeConnected: () => channelStatus === 'JOINED',
      reconnectRealtime: () => { reconnectCalls++; channelStatus = 'JOINED'; },
      stopRealtime: () => { channelStatus = 'CLOSED'; },
      lockAutoSave: () => {},
    });
    const G = { user: { id: 'acc_rt_1', isGuest: false }, loadedAccountId: 'acc_rt_1', P: createPlayer('RtHero'), pause: false, networkFrozen: false, input: { keys: {}, btn: {} } };
    const r = await verifySessionOnVisibilityReturn(G, { realtimeReconnectDelayMs: 0, reconnectDeadlineMs: 80, doc: null });
    assert.equal(r.ok, true);
    assert.equal(r.realtimeReconnecting, true);
    assert.equal(reconnectCalls, 1);
    assert.equal(channelStatus, 'JOINED');
    assert.equal(G.pause, false);
  }

  // Case B: Channel stays CHANNEL_ERROR past deadline -> freezes game & locks auto-save (ZERO ghost game!)
  {
    resetSessionGuardState({ clearSession: true });
    activeSessionStore.setActiveSession({
      authToken: 'tok_rt_2',
      accountId: 'acc_rt_2',
      sessionId: 'sess_rt_2',
      username: 'rthero2',
      sessionStorageImpl: tabStore,
      broadcastNotice: false,
    });
    let channelStatus = 'CHANNEL_ERROR';
    configureSessionGuardHooks({
      checkSession: async () => ({ ok: true, valid: true, status: 'ACTIVE' }),
      getRealtimeStatus: () => channelStatus,
      isRealtimeConnected: () => false,
      reconnectRealtime: () => { /* simulated failed reconnect: stays CHANNEL_ERROR */ },
      stopRealtime: () => { channelStatus = 'CLOSED'; },
      lockAutoSave: () => {},
    });
    const G = { user: { id: 'acc_rt_2', isGuest: false }, loadedAccountId: 'acc_rt_2', P: createPlayer('RtHero2'), pause: false, networkFrozen: false, input: { keys: { w: 1 }, btn: {} } };
    await verifySessionOnVisibilityReturn(G, { realtimeReconnectDelayMs: 0, reconnectDeadlineMs: 40, doc: null });
    await new Promise((res) => setTimeout(res, 75));
    assert.equal(G.pause, true, 'Must freeze game if Realtime fails to reconnect within deadline');
    assert.equal(getSessionGuardState().lockReason, 'NETWORK_LOST');
    assert.equal(getSessionGuardState().autoSaveLocked, true);
  }

  // Case C: Server returns SESSION_DISPLACED on focus return -> freezes immediately!
  {
    resetSessionGuardState({ clearSession: true });
    activeSessionStore.setActiveSession({
      authToken: 'tok_rt_3',
      accountId: 'acc_rt_3',
      sessionId: 'sess_rt_3',
      username: 'rthero3',
      sessionStorageImpl: tabStore,
      broadcastNotice: false,
    });
    configureSessionGuardHooks({
      checkSession: async () => ({ ok: false, valid: false, code: 'SESSION_REPLACED' }),
      getRealtimeStatus: () => 'CLOSED',
      isRealtimeConnected: () => false,
      reconnectRealtime: () => {},
      stopRealtime: () => {},
      lockAutoSave: () => {},
    });
    const G = { user: { id: 'acc_rt_3', isGuest: false }, loadedAccountId: 'acc_rt_3', P: createPlayer('RtHero3'), pause: false, networkFrozen: false, input: { keys: { d: 1 }, btn: {} } };
    const r = await verifySessionOnVisibilityReturn(G, { realtimeReconnectDelayMs: 0, reconnectDeadlineMs: 80, doc: null });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'SESSION_DISPLACED');
    assert.equal(G.pause, true);
    assert.equal(G.input.keys.d, 0);
    assert.equal(getSessionGuardState().lockReason, 'SESSION_DISPLACED');
    assert.equal(getSessionGuardState().autoSaveLocked, true);
  }
}, { unhappy: true });

console.log(`\n=== SUMMARY: ${passed}/${totalCases} PASSED, ${failed} FAILED (Unhappy-Cases: ${unhappyCount}/${totalCases} = ${Math.round((unhappyCount / Math.max(1, totalCases)) * 100)}%) ===\n`);
if (failed > 0) process.exit(1);

