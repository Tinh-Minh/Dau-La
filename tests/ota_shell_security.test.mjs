import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OTA_META_KEY,
  OTA_RELOAD_GUARD_KEY,
  checkAndApplyOtaUpdate,
  clearOtaCaches,
  getShellInfo,
  applyUiScale,
  getUiScale,
  clampUiScale,
} from '../js/core/otaUpdater.js';
import { scanForSecrets } from '../scripts/build_prod.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
}

function makeMockCaches(initialKeys) {
  const keys = new Set(initialKeys);
  return {
    keys: async () => [...keys],
    delete: async (k) => keys.delete(k),
    remaining: () => [...keys],
  };
}

function makeJsonFetch(obj) {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => obj,
  });
}

async function run() {
  // 1. OTA TIER 1: version changes, runtimeCache UNCHANGED -> delete dtdl-shell-*, PRESERVE dtdl-runtime-*
  {
    const localStore = makeMemoryStorage();
    const sessionStore = makeMemoryStorage();
    localStore.setItem(OTA_META_KEY, JSON.stringify({
      version: '1.7.0',
      shellCache: 'dtdl-shell-v8',
      runtimeCache: 'dtdl-runtime-v7',
    }));

    const cachesMock = makeMockCaches(['dtdl-shell-v8', 'dtdl-runtime-v7', 'other-cache']);
    const swMessages = [];
    let swUpdated = false;
    const mockSwReg = {
      update: async () => { swUpdated = true; },
      waiting: { postMessage: (msg) => swMessages.push(msg) },
    };
    let reloadCount = 0;

    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      skipSave: true,
      immediateReload: true,
      nowMs: 100_000,
      localStorageImpl: localStore,
      sessionStorageImpl: sessionStore,
      cachesImpl: cachesMock,
      swRegistration: mockSwReg,
      shellInfo: { platform: 'web', shellVersion: 1, label: 'Web', isNativeShell: false },
      reloadFn: () => { reloadCount++; },
      fetchImpl: makeJsonFetch({
        version: '1.7.1',
        shellCache: 'dtdl-shell-v9',
        runtimeCache: 'dtdl-runtime-v7',
        minShellVersion: 1,
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.tier, 1);
    assert.equal(res.status, 'updating_and_reloading');
    assert.equal(res.clearRuntime, false, 'Must NOT clear 911-sprite runtime cache when runtimeCache unchanged');
    assert.deepEqual(res.deletedCaches, ['dtdl-shell-v8']);
    assert.ok(cachesMock.remaining().includes('dtdl-runtime-v7'), 'dtdl-runtime-v7 must remain preserved');
    assert.equal(swUpdated, true, 'SW registration.update() must be called');
    assert.ok(swMessages.some((m) => m.type === 'SKIP_WAITING'), 'SKIP_WAITING must be posted to SW');
    assert.equal(reloadCount, 1, 'Must trigger exactly 1 reload');
  }

  // 2. OTA TIER 1 (runtimeCache CHANGED) + ANTI-LOOP RELOAD GUARD (60s sessionStorage cooldown)
  {
    const localStore = makeMemoryStorage();
    const sessionStore = makeMemoryStorage();
    localStore.setItem(OTA_META_KEY, JSON.stringify({
      version: '1.7.1',
      shellCache: 'dtdl-shell-v9',
      runtimeCache: 'dtdl-runtime-v7',
    }));
    // Simulate a reload happened just 10s ago -> MUST NOT auto-reload again!
    sessionStore.setItem(OTA_RELOAD_GUARD_KEY, String(200_000));

    const cachesMock = makeMockCaches(['dtdl-shell-v9', 'dtdl-runtime-v7']);
    let reloadCount = 0;

    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      skipSave: true,
      immediateReload: true,
      nowMs: 210_000, // only 10s after 200_000 (< 60s guard)
      localStorageImpl: localStore,
      sessionStorageImpl: sessionStore,
      cachesImpl: cachesMock,
      shellInfo: { platform: 'web', shellVersion: 1, label: 'Web', isNativeShell: false },
      reloadFn: () => { reloadCount++; },
      fetchImpl: makeJsonFetch({
        version: '1.8.0',
        shellCache: 'dtdl-shell-v10',
        runtimeCache: 'dtdl-runtime-v8',
        minShellVersion: 1,
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.tier, 1);
    assert.equal(res.clearRuntime, true, 'Must clear runtime cache when runtimeCache changes');
    assert.deepEqual(cachesMock.remaining(), [], 'Both shell & runtime caches should be cleared');
    assert.equal(res.status, 'reload_guarded', 'Reload loop guard must prevent auto-reload within 60s');
    assert.equal(res.reloaded, false);
    assert.equal(reloadCount, 0);
  }

  // 3. OFFLINE GRACEFUL HANDLING (never crashes or throws)
  {
    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      fetchImpl: async () => { throw new Error('Network offline'); },
    });
    assert.equal(res.ok, false);
    assert.equal(res.offline, true);
  }

  // 4. OTA TIER 2: Native APK & Desktop EXE shell upgrade detection when shellVersion < minShellVersion
  {
    const remote = {
      version: '2.0.0',
      minShellVersion: 2,
      downloadUrls: {
        apk: 'https://example.com/app-v2.apk',
        exe: 'https://example.com/app-v2.exe',
      },
    };
    const androidRes = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      shellInfo: getShellInfo({ __DTDL_SHELL__: { platform: 'android', shellVersion: 1 } }),
      fetchImpl: makeJsonFetch(remote),
    });
    assert.equal(androidRes.tier, 2);
    assert.equal(androidRes.status, 'shell_upgrade_required');
    assert.equal(androidRes.downloadUrl, 'https://example.com/app-v2.apk');

    const desktopRes = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      shellInfo: getShellInfo({ __DTDL_SHELL__: { platform: 'desktop', shellVersion: 1 } }),
      fetchImpl: makeJsonFetch(remote),
    });
    assert.equal(desktopRes.tier, 2);
    assert.equal(desktopRes.status, 'shell_upgrade_required');
    assert.equal(desktopRes.downloadUrl, 'https://example.com/app-v2.exe');
  }

  // 5. UI SCALE CLAMPING & PERSISTENCE (85% - 115%)
  {
    const localStore = makeMemoryStorage();
    let cssVar = '';
    const mockDoc = {
      documentElement: {
        style: { setProperty: (k, v) => { if (k === '--ui-scale') cssVar = v; } },
      },
    };
    assert.equal(clampUiScale(50), 0.85);
    assert.equal(clampUiScale(150), 1.15);
    assert.equal(applyUiScale(110, { doc: mockDoc, storage: localStore }), 1.1);
    assert.equal(cssVar, '1.1');
    assert.equal(getUiScale(localStore), 1.1);

    // Direct helper check on clearOtaCaches
    const c = makeMockCaches(['dtdl-shell-v1', 'dtdl-runtime-v7']);
    const r = await clearOtaCaches({ cachesApi: c, clearRuntime: false });
    assert.deepEqual(r.deleted, ['dtdl-shell-v1']);
    assert.deepEqual(r.preserved, ['dtdl-runtime-v7']);
  }

  // 6. SQL MIGRATION 002 HARDENING CHECK (3 Phase-1 security fixes)
  {
    const sql = fs.readFileSync(path.join(ROOT, 'database/migration_002_smart_save_security.sql'), 'utf8');
    // 6A. Legacy RPC backdoors revoked
    assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION'), 'Must revoke legacy RPC execute privileges');
    assert.ok(sql.includes("'rpc_save_game'"), 'Must close rpc_save_game backdoor');
    assert.ok(sql.includes("'rpc_market_buy_listing'"), 'Must close rpc_market_buy_listing backdoor');

    // 6B. Server-verified 3-slot backup (does NOT trust client p_milestone_reason)
    assert.ok(sql.includes('v_backup_lv_ok') && sql.includes('v_backup_div_ok'), 'Must verify progression on server');
    assert.ok(!sql.includes("v_reason IN ('breakthrough', 'divine_drop', 'pre_restore')"), 'Must NOT trust client v_reason for backup rotation');

    // 6C. Strict direct SELECT lockdown on private tables + public read-only feeds preserved
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.game_saves FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.player_save_backups FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.cheat_flags FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('market_listings_public_read'));
    assert.ok(sql.includes('world_chat_public_read'));
    assert.ok(sql.includes('arena_fighters_public_read'));
    assert.ok(sql.includes('player_profiles_public_read'));
    assert.ok(sql.includes('world_registry_public_read'));
  }

  // 7. MOBILE SHELL, DESKTOP SHELL, _headers, version.json & ZERO SECRET LEAKS
  {
    const liveCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/live-release.json'), 'utf8'));
    assert.ok(typeof liveCfg.liveGameUrl === 'string' && liveCfg.liveGameUrl.startsWith('https://'));
    assert.equal(liveCfg.shellVersion, 1);

    const verJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    for (const k of ['version', 'shellCache', 'runtimeCache', 'minShellVersion', 'changelog', 'updatedAt', 'downloadUrls']) {
      assert.ok(verJson[k] !== undefined, `version.json missing key: ${k}`);
    }

    const androidHelper = fs.readFileSync(path.join(ROOT, 'mobile/android-plugins/ShellHardeningHelper.java'), 'utf8');
    assert.ok(androidHelper.includes('setSupportZoom(false)'));
    assert.ok(androidHelper.includes('setBuiltInZoomControls(false)'));
    assert.ok(androidHelper.includes('setDisplayZoomControls(false)'));
    assert.ok(androidHelper.includes('__DTDL_SHELL__'));

    const gameHtml = fs.readFileSync(path.join(ROOT, 'game.html'), 'utf8');
    assert.ok(gameHtml.includes('user-scalable=no') && gameHtml.includes('maximum-scale=1'));

    const deskMain = fs.readFileSync(path.join(ROOT, 'desktop/main.js'), 'utf8');
    assert.ok(deskMain.includes('setVisualZoomLevelLimits(1, 1)'));
    assert.ok(deskMain.includes('setZoomFactor(1)'));
    assert.ok(deskMain.includes('contextIsolation: true'));
    assert.ok(deskMain.includes('nodeIntegration: false'));
    assert.ok(deskMain.includes('sandbox: true'));
    assert.ok(deskMain.includes('shell:openExternalSafe'));

    const deskPreload = fs.readFileSync(path.join(ROOT, 'desktop/preload.js'), 'utf8');
    assert.ok(deskPreload.includes('__DTDL_SHELL__'));
    assert.ok(deskPreload.includes('toggleFullscreen'));
    assert.ok(deskPreload.includes('openExternalSafe'));

    const headersTxt = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
    assert.ok(headersTxt.includes('/version.json') && headersTxt.includes('Cache-Control: no-store, no-cache, must-revalidate'));
    assert.ok(headersTxt.includes('/sw.js'));
    assert.ok(headersTxt.includes('/assets/sprites/*') && headersTxt.includes('max-age=31536000, immutable'));
    assert.ok(headersTxt.includes('X-Content-Type-Options: nosniff'));
    assert.ok(headersTxt.includes('X-Frame-Options: DENY'));
    assert.ok(headersTxt.includes('https://iogyrqqdibtstzsltgny.supabase.co'));
    assert.ok(headersTxt.includes('wss://iogyrqqdibtstzsltgny.supabase.co'));

    const secretHits = scanForSecrets(ROOT);
    assert.deepEqual(secretHits, [], `Secret scan must return 0 hits, got: ${JSON.stringify(secretHits)}`);
  }

  console.log('OTA_SHELL_SECURITY_TEST_OK');
}

run().catch((err) => {
  console.error('OTA_SHELL_SECURITY_TEST_FAILED:', err);
  process.exit(1);
});

