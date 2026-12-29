import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OTA_META_KEY,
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
  // 1. STARTUP SYNC: Never blocks or pops up update modal on cold launch; clears stale shell cache only
  {
    const localStore = makeMemoryStorage();
    localStore.setItem(OTA_META_KEY, JSON.stringify({
      version: '1.8.11',
      shellCache: 'dtdl-shell-v20',
      runtimeCache: 'dtdl-runtime-v12',
    }));
    const cachesMock = makeMockCaches(['dtdl-shell-v20', 'dtdl-runtime-v12']);

    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      startup: true,
      silent: true,
      nowMs: 100_000,
      localStorageImpl: localStore,
      cachesImpl: cachesMock,
      shellInfo: getShellInfo({ __DTDL_SHELL__: { platform: 'android', shellVersion: 2, mode: 'thin-shell' } }),
      fetchImpl: makeJsonFetch({
        version: '2.0.0',
        shellCache: 'dtdl-shell-v21',
        runtimeCache: 'dtdl-runtime-v12',
        minShellVersion: 2,
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'synced_live');
    assert.ok(!cachesMock.remaining().includes('dtdl-shell-v20'), 'Stale shell cache must be cleaned');
    assert.ok(cachesMock.remaining().includes('dtdl-runtime-v12'), 'Sprite runtime cache must remain preserved');
  }

  // 2. MID-SESSION DEPLOY: Cleans shell cache silently, preserves sprites, NEVER forces reload or APK/EXE upgrade!
  {
    const localStore = makeMemoryStorage();
    localStore.setItem(OTA_META_KEY, JSON.stringify({
      version: '2.0.0',
      build: '202612250210',
      shellCache: 'dtdl-shell-v21',
      runtimeCache: 'dtdl-runtime-v12',
    }));
    const cachesMock = makeMockCaches(['dtdl-shell-v21', 'dtdl-runtime-v12']);
    const swMessages = [];
    let swUpdated = false;
    let reloadCount = 0;

    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      nowMs: 200_000,
      localStorageImpl: localStore,
      cachesImpl: cachesMock,
      swRegistration: {
        update: async () => { swUpdated = true; },
        active: { postMessage: (msg) => swMessages.push(msg) },
      },
      shellInfo: getShellInfo({ __DTDL_SHELL__: { platform: 'desktop', shellVersion: 2, mode: 'thin-shell' } }),
      reloadFn: () => { reloadCount++; },
      fetchImpl: makeJsonFetch({
        version: '2.0.1',
        build: '202612250900',
        shellCache: 'dtdl-shell-v22',
        runtimeCache: 'dtdl-runtime-v12',
        minShellVersion: 2,
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'update_ready_nonblocking');
    assert.equal(res.clearRuntime, false, 'Must preserve 955-sprite runtime cache when runtimeCache unchanged');
    assert.equal(res.reloaded, false, 'Mid-session check must NOT force-reload player mid-combat');
    assert.equal(reloadCount, 0);
    assert.equal(swUpdated, true);
    assert.ok(swMessages.some((m) => m.type === 'CLEAR_SHELL_ONLY'), 'Must post CLEAR_SHELL_ONLY to SW');
    assert.ok(cachesMock.remaining().includes('dtdl-runtime-v12'), 'Sprite cache preserved');
  }

  // 3. OFFLINE GRACEFUL HANDLING (never throws)
  {
    const res = await checkAndApplyOtaUpdate(null, {
      force: true,
      silent: true,
      fetchImpl: async () => { throw new Error('Network offline'); },
    });
    assert.equal(res.ok, false);
    assert.equal(res.offline, true);
  }

  // 4. THIN SHELL v2 IDENTITY DETECTION + UI SCALE (85% - 115%)
  {
    const andInfo = getShellInfo({ __DTDL_SHELL__: { platform: 'android', shellVersion: 2, mode: 'thin-shell' } });
    assert.equal(andInfo.platform, 'android');
    assert.equal(andInfo.shellVersion, 2);
    assert.equal(andInfo.mode, 'thin-shell');

    const deskInfo = getShellInfo({ __DTDL_SHELL__: { platform: 'desktop', shellVersion: 2, mode: 'thin-shell' } });
    assert.equal(deskInfo.platform, 'desktop');
    assert.equal(deskInfo.shellVersion, 2);
    assert.equal(deskInfo.mode, 'thin-shell');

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

    const c = makeMockCaches(['dtdl-shell-v1', 'dtdl-runtime-v12']);
    const r = await clearOtaCaches({ cachesApi: c, clearRuntime: false });
    assert.deepEqual(r.deleted, ['dtdl-shell-v1']);
    assert.deepEqual(r.preserved, ['dtdl-runtime-v12']);
  }

  // 5. SQL MIGRATION 002 HARDENING CHECK
  {
    const sql = fs.readFileSync(path.join(ROOT, 'database/migration_002_smart_save_security.sql'), 'utf8');
    assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION'));
    assert.ok(sql.includes("'rpc_save_game'"));
    assert.ok(sql.includes("'rpc_market_buy_listing'"));
    assert.ok(sql.includes('v_backup_lv_ok') && sql.includes('v_backup_div_ok'));
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.game_saves FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.player_save_backups FROM PUBLIC, anon, authenticated'));
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.cheat_flags FROM PUBLIC, anon, authenticated'));
  }

  // 6. PURE REMOTE-URL THIN SHELL v2 CONTRACT (Config + Android APK + Windows EXE + _headers + sw.js)
  {
    // 6A. config/live-release.json
    const liveCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/live-release.json'), 'utf8'));
    assert.equal(liveCfg.mode, 'remote-url-only', 'mode must be remote-url-only');
    assert.equal(liveCfg.fallbackLocal, false, 'fallbackLocal MUST be false');
    assert.equal(liveCfg.liveGameUrl, 'https://dau-tu-dai-luc.pages.dev/game.html');
    assert.equal(liveCfg.shellVersion, 2);
    assert.ok(liveCfg.allowedOrigins.includes('https://dau-tu-dai-luc.pages.dev'));

    // 6B. version.json
    const verJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    for (const k of ['version', 'shellVersion', 'shellCache', 'runtimeCache', 'minShellVersion', 'changelog', 'updatedAt', 'downloadUrls']) {
      assert.ok(verJson[k] !== undefined, `version.json missing key: ${k}`);
    }
    assert.equal(verJson.shellVersion, 2);
    assert.equal(verJson.minShellVersion, 2);

    // 6C. Android APK workflow & ShellHardeningHelper.java (ZERO local game bundle, ZERO local fallback!)
    const apkYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    assert.ok(!/cp\s+.*game\.html\s+www/i.test(apkYml), 'build-apk.yml MUST NOT copy game.html into www/');
    assert.ok(!/cp\s+-r.*\b(css|js|assets|dist)\b.*www/i.test(apkYml), 'build-apk.yml MUST NOT copy css/js/assets/dist into www/');
    assert.ok(apkYml.includes('dau-tu-dai-luc.pages.dev/game.html'), 'build-apk.yml must configure Capacitor server.url to liveGameUrl');
    assert.ok(apkYml.includes('cleartext: false'), 'Capacitor server.cleartext must be false');
    assert.ok(apkYml.includes('*.supabase.co') && apkYml.includes('challenges.cloudflare.com'), 'Capacitor allowNavigation must include supabase & turnstile');

    const androidHelper = fs.readFileSync(path.join(ROOT, 'mobile/android-plugins/ShellHardeningHelper.java'), 'utf8');
    assert.ok(androidHelper.includes('setSupportZoom(false)'));
    assert.ok(androidHelper.includes('setBuiltInZoomControls(false)'));
    assert.ok(androidHelper.includes('setTextZoom(100)'));
    assert.ok(androidHelper.includes("platform:'android'"));
    assert.ok(androidHelper.includes("mode:'thin-shell'"));
    assert.ok(androidHelper.includes('offline-error.html'));
    assert.ok(androidHelper.includes('onReceivedError') && androidHelper.includes('onReceivedHttpError'));
    assert.ok(!androidHelper.includes('https://localhost/index.html'), 'Android shell MUST NOT fall back to local localhost/index.html');
    assert.ok(!androidHelper.includes('fallbackLocal'), 'Android shell MUST NOT have fallbackLocal branch');

    const mobOffline = fs.readFileSync(path.join(ROOT, 'mobile/offline-error.html'), 'utf8');
    assert.ok(mobOffline.includes('https://dau-tu-dai-luc.pages.dev/game.html'));
    assert.ok(!mobOffline.includes('localhost/index.html'), 'mobile/offline-error.html MUST NOT have local play button');

    // 6D. Windows EXE workflow, desktop/package.json, desktop/main.js, desktop/preload.js, desktop/offline.html
    const exeYml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-exe.yml'), 'utf8');
    assert.ok(!/Copy-Item.*game\.html/i.test(exeYml), 'build-exe.yml MUST NOT copy game.html into desktop/');
    assert.ok(!/Copy-Item.*"css","js","assets"/i.test(exeYml), 'build-exe.yml MUST NOT copy css/js/assets into desktop/');

    const deskPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop/package.json'), 'utf8'));
    const files = deskPkg.build?.files || [];
    assert.deepEqual(
      files.sort(),
      ['icon.png', 'live-release.json', 'main.js', 'offline.html', 'ota-config.json', 'ota-splash.html', 'otaEngine.js', 'preload.js'],
      'desktop/package.json build.files must ONLY bundle thin-shell & OTA files (zero game code)'
    );
    assert.ok(!fs.existsSync(path.join(ROOT, 'desktop/www')), 'desktop/www MUST NOT exist');

    const deskMain = fs.readFileSync(path.join(ROOT, 'desktop/main.js'), 'utf8');
    assert.ok(deskMain.includes('mainWindow.loadURL(RELEASE_CONFIG.liveGameUrl'));
    assert.ok(deskMain.includes('setVisualZoomLevelLimits(1, 1)'));
    assert.ok(deskMain.includes('setZoomFactor(1)'));
    assert.ok(deskMain.includes('contextIsolation: true'));
    assert.ok(deskMain.includes('nodeIntegration: false'));
    assert.ok(deskMain.includes('sandbox: true'));
    assert.ok(deskMain.includes('shell:openExternalSafe'));
    assert.ok(deskMain.includes('onBeforeSendHeaders'), 'desktop/main.js must enforce fresh non-sprite code caching');
    assert.ok(!deskMain.includes('resolveLocalGameFile'), 'desktop/main.js MUST NOT have local game fallback');
    assert.ok(!/loadFile\([^)]*game\.html/i.test(deskMain), 'desktop/main.js MUST NOT loadFile game.html');

    const deskPreload = fs.readFileSync(path.join(ROOT, 'desktop/preload.js'), 'utf8');
    assert.ok(deskPreload.includes('__DTDL_SHELL__'));
    assert.ok(deskPreload.includes("mode: 'thin-shell'"));
    assert.ok(deskPreload.includes('SHELL_VERSION = 2'));

    const deskOffline = fs.readFileSync(path.join(ROOT, 'desktop/offline.html'), 'utf8');
    assert.ok(!deskOffline.includes('localBtn'), 'desktop/offline.html MUST NOT have local play button');

    // 6E. _headers (Network-First no-store/must-revalidate for HTML/JS/CSS + immutable sprites)
    const headersTxt = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').replace(/\r\n/g, '\n');
    for (const route of ['/', '/index.html', '/game.html', '/version.json', '/sw.js', '/config/live-release.json']) {
      assert.ok(headersTxt.includes(`\n${route}\n  Cache-Control: no-cache, no-store, must-revalidate`), `_headers must set no-cache, no-store, must-revalidate for ${route}`);
    }
    for (const codeRoute of ['/js/*', '/css/*']) {
      assert.ok(headersTxt.includes(`\n${codeRoute}\n  Cache-Control: public, max-age=0, must-revalidate`), `_headers must set public, max-age=0, must-revalidate for ${codeRoute}`);
    }
    assert.ok(headersTxt.includes('/assets/sprites/*') && headersTxt.includes('Cache-Control: public, max-age=31536000, immutable'));
    assert.ok(headersTxt.includes('X-Content-Type-Options: nosniff'));
    assert.ok(headersTxt.includes('X-Frame-Options: DENY'));
    assert.ok(headersTxt.includes('https://iogyrqqdibtstzsltgny.supabase.co'));
    assert.ok(headersTxt.includes('wss://iogyrqqdibtstzsltgny.supabase.co'));

    // 6F. sw.js (Pure Network-First for HTML/JS/CSS, Cache-First ONLY for /assets/sprites/*)
    const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swTxt.includes("fetch(req, { cache: 'no-cache' })"), 'sw.js must use Network-First with cache: no-cache for HTML/JS/CSS');
    assert.ok(swTxt.includes("fetch(req, { cache: 'no-store' })"), 'sw.js must use no-store for version.json/live-release.json/sw.js');
    assert.ok(swTxt.includes("url.pathname.includes('/assets/sprites/')"), 'sw.js must keep Cache-First only for /assets/sprites/*');
    assert.ok(!swTxt.includes('SHELL_FILES'), 'sw.js must NOT pre-cache stale HTML/CSS in SHELL_FILES');

    // 6G. Zero secret leaks
    const secretHits = scanForSecrets(ROOT);
    assert.deepEqual(secretHits, [], `Secret scan must return 0 hits, got: ${JSON.stringify(secretHits)}`);
  }

  console.log('OTA_SHELL_SECURITY_TEST_OK');
}

run().catch((err) => {
  console.error('OTA_SHELL_SECURITY_TEST_FAILED:', err);
  process.exit(1);
});
