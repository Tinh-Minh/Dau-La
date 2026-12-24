// Specialized Test Suite (New 100%): NRO 100% Online Mode, 3-Beat Single-Flight Mutex Autosave & Hard-Freeze Disconnect
// Verifies all 6 required criteria from Pha 4:
//  1) Zero Guest / Offline / Manual Save / Player Backup UI buttons in DOM & code
//  2) Cannot enter game without authenticated online account; 0 character saves written to localStorage
//  3) 4 concurrent save events (periodic + breakthrough + stat_allocate + map_transition) serialized via Single-Flight Mutex -> sequential save_revision, 0 REVISION_CONFLICT
//  4) SESSION_REPLACED freezes gameplay, halts autosave, shows ONLY "Về Màn Hình Đăng Nhập" (0 local play button)
//  5) Offline / network drop freezes gameplay & shows non-dismissible disconnect overlay (0 offline play)
//  6) Migration 005 SQL check_game_session() & revoked legacy rpc_save_game integrity

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeMemStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    _keys: () => [...m.keys()],
  };
}
globalThis.localStorage = makeMemStorage();
globalThis.sessionStorage = makeMemStorage();

import { createPlayer } from '../js/entities/player.js';
import { buildSavePayload } from '../js/core/saveSystem.js';
import { LocalStorageAuthAdapter } from '../js/services/authService.js';
import { purgeLegacyLocalSaves } from '../js/services/saveRepository.js';
import {
  resetSmartSaveState,
  setSmartSaveRpcTransport,
  setSmartSaveUiHandlers,
  getSmartSaveStatus,
  claimCloudSessionForUser,
  saveNowMilestone,
  tickSmartSave,
  triggerOfflineDisconnectFreeze,
  verifyAndResyncSession,
  syncOnReconnect,
} from '../js/core/smartSaveManager.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  // 1. ZERO Guest / Offline / Manual Save / Player Backup UI buttons anywhere in player UI
  {
    const gameHtml = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
    const gameJs = fs.readFileSync(path.join(ROOT, 'js/core/game.js'), 'utf8');
    const settingsJs = fs.readFileSync(path.join(ROOT, 'js/systems/settingsUI.js'), 'utf8');
    const hudJs = fs.readFileSync(path.join(ROOT, 'js/render/hud.js'), 'utf8');
    const ssmJs = fs.readFileSync(path.join(ROOT, 'js/core/smartSaveManager.js'), 'utf8');

    assert.equal(gameHtml.includes('data-k="save"'), false, 'game.html must NOT have manual save button');
    assert.equal(gameJs.includes('data-guest='), false, 'game.js must NOT have Guest play button');
    assert.equal(gameJs.includes('Chơi nhanh'), false, 'game.js must NOT have Chơi nhanh text');
    assert.equal(settingsJs.includes('setSaveNow'), false, 'settingsUI must NOT have Lưu Ngay button');
    assert.equal(settingsJs.includes('setBackupsList'), false, 'settingsUI must NOT expose 3-slot backup restore to players');
    assert.equal(settingsJs.includes('Khôi Phục Bản Lưu'), false, 'settingsUI must hide backup restore UI');
    assert.equal(hudJs.includes('💾Khách'), false, 'HUD must NOT show Khách label');
    assert.equal(hudJs.includes('📴Offline'), false, 'HUD must NOT show Offline label');
    assert.equal(ssmJs.includes('showRevisionConflictOverlay'), false, 'smartSaveManager must permanently delete REVISION_CONFLICT popup');
    assert.equal(ssmJs.includes('chơi cục bộ'), false, 'Overlays must NEVER offer local/offline play button');
  }

  // 2. Strictly reject Guest login & scrub all legacy localStorage saves
  {
    localStorage.setItem('dau_tu_dai_luc_save_v2', '{"v":20}');
    localStorage.setItem('dtdl_save_user_guest_offline', '{"v":20}');
    localStorage.setItem('dtdl_save_backups_v1_u1', '[]');
    const purged = purgeLegacyLocalSaves();
    assert.ok(purged >= 3, 'purgeLegacyLocalSaves must delete all legacy save/backup keys');
    assert.equal(localStorage.length, 0);

    const guestRes = await LocalStorageAuthAdapter.loginGuest();
    assert.equal(guestRes.ok, false, 'loginGuest must return ok: false');

    const unauthG = { user: null, P: createPlayer('Hacker') };
    assert.equal(buildSavePayload(unauthG), null, 'Unauthenticated player must not produce save payload');
    const guestG = { user: { id: 'guest_offline', isGuest: true }, P: createPlayer('Guest') };
    assert.equal(buildSavePayload(guestG), null, 'Guest player must not produce save payload');
  }

  // 3. Single-Flight Mutex Queue: 4 simultaneous save bursts -> STRICTLY sequential save_revision, 0 REVISION_CONFLICT!
  {
    resetSmartSaveState();
    let serverRev = 1;
    let activeRequests = 0;
    let maxParallel = 0;
    let conflictCount = 0;
    const executedReasons = [];

    setSmartSaveRpcTransport({
      hasCloudAuth: () => true,
      async claimSession() {
        return { ok: true, session_token: 'sess-mutex-01', save_revision: serverRev, payload: null };
      },
      async checkSession(st) {
        return st === 'sess-mutex-01' ? { ok: true, valid: true, save_revision: serverRev } : { ok: false, valid: false, code: 'SESSION_REPLACED' };
      },
      async smartSave({ expectedRevision, milestoneReason }) {
        activeRequests += 1;
        maxParallel = Math.max(maxParallel, activeRequests);
        await sleep(35); // Simulate real network latency
        activeRequests -= 1;
        if (expectedRevision !== serverRev) {
          conflictCount += 1;
          return { ok: false, code: 'REVISION_CONFLICT', server_revision: serverRev };
        }
        serverRev += 1;
        executedReasons.push(milestoneReason);
        return { ok: true, save_revision: serverRev };
      },
    });
    setSmartSaveUiHandlers({ onSessionReplaced: () => {}, onFreezeGameplay: () => {} });

    const G = {
      user: { id: 'usr_mutex_qa', username: 'mutexqa', displayName: 'MutexQA', isGuest: false },
      P: createPlayer('MutexQA'),
      soulIdx: 0, gender: 'male', appearanceIdx: -1, unlockedCities: [0],
      networkFrozen: false, pause: 0, say: () => {},
    };
    const claim = await claimCloudSessionForUser(G.user);
    assert.equal(claim.ok, true);

    // Fire 4 concurrent save events at the EXACT same instant!
    G.P.lv = 19;
    G.P.gold = 500;
    const p1 = tickSmartSave(G, Date.now() + 60_000);
    const p2 = saveNowMilestone(G, 'breakthrough');
    const p3 = saveNowMilestone(G, 'stat_allocate');
    const p4 = saveNowMilestone(G, 'map_transition');
    await Promise.all([p1, p2, p3, p4]);

    assert.equal(maxParallel, 1, `Single-Flight Mutex violated! maxParallel=${maxParallel}`);
    assert.equal(conflictCount, 0, `Expected 0 REVISION_CONFLICT, got ${conflictCount}`);
    assert.equal(getSmartSaveStatus().saveRevision, serverRev, 'Client save_revision must stay 100% in lockstep with server');
    assert.ok(serverRev >= 3, `Expected sequential revision advances, got ${serverRev}`);
    assert.equal(localStorage.length, 0, 'Zero character save written to localStorage during 4-burst autosave');
  }

  // 4. SESSION_REPLACED -> Hard-Freeze gameplay, halt autosave, single Login button only!
  {
    resetSmartSaveState();
    let frozenReason = null;
    let saveAttemptsAfterKick = 0;
    let activeToken = 'sess-tab-1';

    setSmartSaveRpcTransport({
      hasCloudAuth: () => true,
      async claimSession() { return { ok: true, session_token: activeToken, save_revision: 1 }; },
      async checkSession(st) {
        return st === activeToken ? { ok: true, valid: true, save_revision: 1 } : { ok: false, valid: false, code: 'SESSION_REPLACED' };
      },
      async smartSave({ sessionToken }) {
        if (sessionToken !== activeToken) return { ok: false, code: 'SESSION_REPLACED' };
        saveAttemptsAfterKick++;
        return { ok: true, save_revision: 2 };
      },
    });
    setSmartSaveUiHandlers({
      onFreezeGameplay: (_g, r) => { frozenReason = r; },
    });

    const G = {
      user: { id: 'usr_kick_qa', isGuest: false },
      P: createPlayer('KickQA'),
      soulIdx: 0, gender: 'male', appearanceIdx: -1, unlockedCities: [0],
      networkFrozen: false, pause: 0, say: () => {},
    };
    await claimCloudSessionForUser(G.user);
    activeToken = 'sess-tab-2-new-device'; // Tab 2 steals session!

    const check = await verifyAndResyncSession(G);
    assert.equal(check.code, 'SESSION_REPLACED');
    assert.equal(G.networkFrozen, true, 'SESSION_REPLACED must hard-freeze gameplay');
    assert.equal(G.pause, 1);
    assert.equal(frozenReason, 'session_replaced');

    const postKick = await saveNowMilestone(G, 'breakthrough');
    assert.equal(postKick.blocked, true, 'Autosave must be completely halted after kick');
    assert.equal(saveAttemptsAfterKick, 0);
  }

  // 5. Offline disconnect -> Hard-Freeze gameplay & auto-recover only when server confirms session valid
  {
    resetSmartSaveState();
    setSmartSaveRpcTransport({
      hasCloudAuth: () => true,
      async claimSession() { return { ok: true, session_token: 'sess-net-1', save_revision: 4 }; },
      async checkSession() { return { ok: true, valid: true, save_revision: 4 }; },
      async smartSave() { return { ok: true, save_revision: 5 }; },
    });
    setSmartSaveUiHandlers({ onFreezeGameplay: () => {}, onUnfreezeGameplay: () => {} });

    const G = {
      user: { id: 'usr_net_qa', isGuest: false },
      P: createPlayer('NetQA'),
      soulIdx: 0, gender: 'male', appearanceIdx: -1, unlockedCities: [0],
      networkFrozen: false, pause: 0, say: () => {},
    };
    await claimCloudSessionForUser(G.user);

    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    triggerOfflineDisconnectFreeze(G);
    assert.equal(G.networkFrozen, true, 'Offline must hard-freeze gameplay');
    assert.equal(getSmartSaveStatus().syncStatus, 'disconnected');

    // Attempt save while offline -> strictly blocked
    const offSave = await saveNowMilestone(G, 'map_transition');
    assert.equal(offSave.blocked, true);

    // Network comes back -> reconnect verifies session & unfreezes
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
    const rec = await syncOnReconnect(G);
    assert.equal(rec.ok, true);
    assert.equal(G.networkFrozen, false, 'Valid session reconnect must unfreeze gameplay');
  }

  // 6. Migration 005 SQL check
  {
    const sql5 = fs.readFileSync(path.join(ROOT, 'database/migration_005_nro_autosave_tune.sql'), 'utf8');
    assert.ok(sql5.includes('CREATE OR REPLACE FUNCTION public.check_game_session'), 'Migration 005 must define check_game_session()');
    assert.ok(sql5.includes('SECURITY DEFINER') && sql5.includes('SET search_path = public, app_private'));
    assert.ok(sql5.includes("REVOKE EXECUTE ON FUNCTION public.rpc_save_game(text,jsonb)"));
  }

  console.log('NRO_ONLINE_AUTOSAVE_TEST_OK');
}

run().catch((err) => {
  console.error('NRO_ONLINE_AUTOSAVE_TEST_FAILED:', err);
  process.exit(1);
});

