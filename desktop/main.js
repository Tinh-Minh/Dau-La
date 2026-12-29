const { app, BrowserWindow, Menu, globalShortcut, ipcMain, powerSaveBlocker, protocol, session, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  readLocalManifest,
  hasValidLocalRuntime,
  runTransactionalOtaUpdate,
} = require('./otaEngine.js');

// Mandatory Chromium Anti-Background-Throttling Switches (MUST run BEFORE app.whenReady!)
// Prevents Windows/Chromium from freezing timers, WebSockets, or game rendering on Alt+Tab / window switch.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

const IS_DEV = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const DEFAULT_LIVE_URL = 'https://dau-tu-dai-luc.pages.dev/game.html';
const OTA_PROTOCOL = 'dtdl-ota';
const OTA_RUNTIME_ENTRY_URL = `${OTA_PROTOCOL}://app/game.html`;
let powerSaveBlockerId = null;

// Strict Per-Process App Isolation: every launched PC App gets a unique INSTANCE_ID and its own
// ephemeral Chromium memory partition (NO "persist:" prefix!) -> ZERO shared localStorage,
// sessionStorage, Cookies, IndexedDB, CacheStorage, ServiceWorker, or WebSocket state across windows!
const INSTANCE_ID = `pc_${process.pid}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
const INSTANCE_PARTITION = `dtdl-app-${INSTANCE_ID}`;

protocol.registerSchemesAsPrivileged([
  {
    scheme: OTA_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow = null;

function isSafeHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function loadReleaseConfig() {
  const defaults = {
    mode: 'remote-url-only',
    liveGameUrl: DEFAULT_LIVE_URL,
    allowedOrigins: [
      'https://dau-tu-dai-luc.pages.dev',
      'https://tinh-minh.github.io',
      'https://challenges.cloudflare.com',
    ],
    fallbackLocal: false,
    shellVersion: 2,
  };
  const candidates = [
    path.join(__dirname, 'live-release.json'),
    path.join(__dirname, '..', 'config', 'live-release.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        const liveGameUrl = isSafeHttpsUrl(parsed.liveGameUrl) ? parsed.liveGameUrl : defaults.liveGameUrl;
        const allowedOrigins = Array.isArray(parsed.allowedOrigins)
          ? parsed.allowedOrigins.filter((o) => isSafeHttpsUrl(o))
          : defaults.allowedOrigins;
        return {
          mode: 'remote-url-only',
          liveGameUrl,
          allowedOrigins: allowedOrigins.length > 0 ? allowedOrigins : defaults.allowedOrigins,
          fallbackLocal: false,
          shellVersion: Math.max(2, Number(parsed.shellVersion) || 2),
        };
      }
    } catch { /* fallback to safe remote-only defaults */ }
  }
  return defaults;
}

function loadOtaConfig() {
  const defaults = {
    otaEnabled: true,
    appOnlyMode: false,
    minShellVersion: 2,
    manifestUrl: 'https://tinh-minh.github.io/Dau-La/ota-manifest.json',
    fallbackManifestUrl: 'https://dau-tu-dai-luc.pages.dev/ota-manifest.json',
    baseUrl: 'https://tinh-minh.github.io/Dau-La/',
    fallbackBaseUrl: 'https://dau-tu-dai-luc.pages.dev/',
  };
  const candidates = [
    path.join(__dirname, 'ota-config.json'),
    path.join(__dirname, '..', 'config', 'ota-config.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        return {
          ...defaults,
          ...parsed,
          manifestUrl: isSafeHttpsUrl(parsed.manifestUrl) ? parsed.manifestUrl : defaults.manifestUrl,
          fallbackManifestUrl: isSafeHttpsUrl(parsed.fallbackManifestUrl) ? parsed.fallbackManifestUrl : defaults.fallbackManifestUrl,
          baseUrl: isSafeHttpsUrl(parsed.baseUrl) ? parsed.baseUrl : defaults.baseUrl,
          fallbackBaseUrl: isSafeHttpsUrl(parsed.fallbackBaseUrl) ? parsed.fallbackBaseUrl : defaults.fallbackBaseUrl,
        };
      }
    } catch { /* ignore */ }
  }
  return defaults;
}

const RELEASE_CONFIG = loadReleaseConfig();
const OTA_CONFIG = loadOtaConfig();
const OFFLINE_PAGE = path.join(__dirname, 'offline.html');
const OTA_SPLASH_PAGE = path.join(__dirname, 'ota-splash.html');

function getOtaPaths() {
  const root = path.join(app.getPath('userData'), 'ota');
  return {
    root,
    runtimeDir: path.join(root, 'current'),
    stagingDir: path.join(root, `.ota_staging_${INSTANCE_ID}`),
    backupDir: path.join(root, `.ota_backup_${INSTANCE_ID}`),
    lockPath: path.join(root, '.ota.lock'),
  };
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const table = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
  };
  return table[ext] || 'application/octet-stream';
}

function getIsolatedSession() {
  return session.fromPartition(INSTANCE_PARTITION);
}

function registerOtaProtocol() {
  const ses = getIsolatedSession();
  const targetProto = (ses && ses.protocol) ? ses.protocol : protocol;
  targetProto.handle(OTA_PROTOCOL, (request) => {
    try {
      const parsed = new URL(request.url);
      const rel = decodeURIComponent(parsed.pathname || '/game.html').replace(/^\/+/, '') || 'game.html';
      if (rel.includes('..') || rel.includes('\0')) {
        return new Response('Forbidden', { status: 403 });
      }
      const { runtimeDir } = getOtaPaths();
      const abs = path.resolve(runtimeDir, rel);
      const rootAbs = path.resolve(runtimeDir);
      if (!abs.startsWith(rootAbs + path.sep) && abs !== rootAbs) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        return new Response('Not Found', { status: 404 });
      }
      const data = fs.readFileSync(abs);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': getMimeType(abs),
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Internal Error', { status: 500 });
    }
  });
}

function isAllowedNavigationUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol === `${OTA_PROTOCOL}:`) {
      return parsed.hostname === 'app';
    }
    if (parsed.protocol === 'file:') {
      const resolved = path.resolve(decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, '$1')).toLowerCase();
      return resolved === path.resolve(OFFLINE_PAGE).toLowerCase()
        || resolved === path.resolve(OTA_SPLASH_PAGE).toLowerCase();
    }
    if (parsed.protocol !== 'https:') return false;
    const origin = parsed.origin.toLowerCase();
    return RELEASE_CONFIG.allowedOrigins.some((o) => String(o || '').toLowerCase() === origin);
  } catch {
    return false;
  }
}

/**
 * Ensures HTML/JS/CSS/JSON always revalidate fresh against Cloudflare Pages on launch & reload,
 * while preserving the immutable disk cache for /assets/sprites/* so sprites load instantaneously.
 */
function configureFreshCodeCaching() {
  const ses = getIsolatedSession();
  if (!ses || !ses.webRequest) return;
  let liveOrigin = 'https://dau-tu-dai-luc.pages.dev';
  try {
    liveOrigin = new URL(RELEASE_CONFIG.liveGameUrl).origin;
  } catch { /* default */ }

  ses.webRequest.onBeforeSendHeaders({ urls: [`${liveOrigin}/*`] }, (details, callback) => {
    const headers = { ...(details.requestHeaders || {}) };
    if (!String(details.url || '').includes('/assets/sprites/')) {
      headers['Cache-Control'] = 'no-cache';
      headers['Pragma'] = 'no-cache';
    }
    callback({ requestHeaders: headers });
  });
}

async function fetchJsonWithFallback(urls) {
  let lastErr = null;
  for (const raw of urls) {
    if (!isSafeHttpsUrl(raw)) continue;
    try {
      const sep = raw.includes('?') ? '&' : '?';
      const res = await fetch(`${raw}${sep}t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        lastErr = err;
        continue;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Không thể tải ota-manifest.json từ máy chủ cập nhật.');
}

async function fetchOtaAssetBuffer(relPath, remoteManifest) {
  const bases = [remoteManifest.baseUrl, remoteManifest.fallbackBaseUrl, OTA_CONFIG.baseUrl, OTA_CONFIG.fallbackBaseUrl]
    .filter((u, idx, arr) => isSafeHttpsUrl(u) && arr.indexOf(u) === idx);
  let lastErr = null;
  for (const base of bases) {
    const targetUrl = new URL(String(relPath).replace(/^\/+/, ''), base).toString();
    try {
      const res = await fetch(targetUrl, { cache: 'no-store' });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        lastErr = err;
        continue;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Không thể tải tệp ${relPath}`);
}

async function launchGameEntry() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { runtimeDir } = getOtaPaths();
  if (OTA_CONFIG.otaEnabled && hasValidLocalRuntime(runtimeDir)) {
    await mainWindow.loadURL(OTA_RUNTIME_ENTRY_URL);
    return;
  }
  await loadLiveUrl();
}

async function loadLiveUrl() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    await mainWindow.loadURL(RELEASE_CONFIG.liveGameUrl, {
      extraHeaders: 'pragma: no-cache\ncache-control: no-cache\n',
    });
  } catch {
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadFile(OFFLINE_PAGE).catch(() => {});
    }
  }
}

function sendOtaProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('ota:progress', payload);
  }
}

function setupShellIpc() {
  ipcMain.handle('shell:toggleFullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('shell:isFullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    return mainWindow.isFullScreen();
  });

  ipcMain.handle('shell:openExternalSafe', async (_event, urlStr) => {
    if (!isSafeHttpsUrl(urlStr)) {
      return { ok: false, error: 'Chỉ chấp nhận liên kết https:// hợp lệ.' };
    }
    await shell.openExternal(urlStr);
    return { ok: true };
  });

  ipcMain.handle('shell:retryLaunch', async () => {
    await loadLiveUrl();
    return { ok: true };
  });

  ipcMain.handle('shell:launchCurrentVersion', async () => {
    await launchGameEntry();
    return { ok: true };
  });

  ipcMain.handle('shell:startOtaSync', async () => {
    const { runtimeDir, stagingDir, backupDir, lockPath } = getOtaPaths();
    if (!OTA_CONFIG.otaEnabled) {
      await loadLiveUrl();
      return { ok: true, skipped: true };
    }
    try {
      sendOtaProgress({
        phase: 'checking',
        percent: 8,
        downloadedBytes: 0,
        totalBytes: 0,
        message: 'Đang kiểm tra ota-manifest.json trên GitHub...',
      });
      const remoteManifest = await fetchJsonWithFallback([
        OTA_CONFIG.manifestUrl,
        OTA_CONFIG.fallbackManifestUrl,
      ]);
      const localManifest = readLocalManifest(runtimeDir);
      const res = await runTransactionalOtaUpdate({
        remoteManifest,
        localManifest,
        runtimeDir,
        stagingDir,
        backupDir,
        lockPath,
        instanceId: INSTANCE_ID,
        shellVersion: RELEASE_CONFIG.shellVersion,
        fetchFileBuffer: fetchOtaAssetBuffer,
        onProgress: sendOtaProgress,
      });
      if (res.ok) {
        await launchGameEntry();
      }
      return res;
    } catch (err) {
      const hasPrev = hasValidLocalRuntime(runtimeDir);
      return {
        ok: false,
        rolledBack: true,
        code: 'NETWORK_ERROR',
        hasPreviousVersion: hasPrev,
        mandatory: false,
        error: `Không thể kết nối máy chủ cập nhật OTA (${String(err?.message || err)}). ${hasPrev ? 'Bạn có thể vào bản hiện tại hoặc bấm Thử Tải Lại.' : 'Vui lòng kiểm tra Internet rồi bấm Thử Tải Lại.'}`,
      };
    }
  });
}

function hardenWindow(win) {
  const wc = win.webContents;

  // 1. Lock window zoom permanently at 1.0 (only in-game camera zoom 0.10x..3.0x is allowed)
  const lockZoom = () => {
    wc.setZoomFactor(1);
    wc.setVisualZoomLevelLimits(1, 1).catch(() => {});
  };
  lockZoom();
  wc.on('did-finish-load', lockZoom);
  wc.on('zoom-changed', () => wc.setZoomFactor(1));

  // 2. Intercept browser zoom shortcuts & production DevTools shortcuts
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    const ctrlOrCmd = Boolean(input.control || input.meta);

    if (ctrlOrCmd && (key === '+' || key === '=' || key === '-' || key === '_' || key === '0')) {
      event.preventDefault();
      wc.setZoomFactor(1);
      return;
    }

    // F5 / Ctrl+R always reloads cleanly
    if (key === 'f5' || (ctrlOrCmd && key === 'r')) {
      event.preventDefault();
      launchGameEntry().catch(() => {});
      return;
    }

    if (!IS_DEV) {
      const isF12 = key === 'f12';
      const isDevCombo = ctrlOrCmd && input.shift && (key === 'i' || key === 'j' || key === 'c');
      const isViewSource = ctrlOrCmd && key === 'u';
      if (isF12 || isDevCombo || isViewSource) {
        event.preventDefault();
      }
    }
  });

  // 3. Block right-click Inspect & DevTools in production builds
  if (!IS_DEV) {
    wc.on('context-menu', (event) => event.preventDefault());
    wc.on('devtools-opened', () => wc.closeDevTools());
  }

  // 4. Strictly control external links & in-window navigation
  wc.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpsUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url)) {
      event.preventDefault();
      if (isSafeHttpsUrl(url)) shell.openExternal(url);
    }
  });

  // 5. On load error, show offline.html with Retry button (ZERO local game bundle shipped in installer!)
  wc.on('did-fail-load', (_event, errorCode, _errDesc, validatedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (/^https?:\/\//i.test(String(validatedUrl || ''))) {
      win.loadFile(OFFLINE_PAGE).catch(() => {});
    }
  });
}

function createWindow() {
  if (!IS_DEV) {
    Menu.setApplicationMenu(null);
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    title: 'Đấu Tu Đại Lục',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#0b0806',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      partition: INSTANCE_PARTITION,
      additionalArguments: [`--dtdl-instance-id=${INSTANCE_ID}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: IS_DEV,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  hardenWindow(mainWindow);

  // Prevent Windows from suspending this App process while player Alt+Tabs to other windows
  if (powerSaveBlocker && (powerSaveBlockerId === null || !powerSaveBlocker.isStarted(powerSaveBlockerId))) {
    try {
      powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    } catch { /* ignore */ }
  }

  // Forward OS-level focus/blur cleanly to renderer so game can verify session & keep Realtime alive without timer freeze
  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('shell:windowFocusChanged', { focused: true, ts: Date.now() });
    }
  });
  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('shell:windowFocusChanged', { focused: false, ts: Date.now() });
    }
  });

  if (OTA_CONFIG.otaEnabled && fs.existsSync(OTA_SPLASH_PAGE)) {
    mainWindow.loadFile(OTA_SPLASH_PAGE).catch(() => loadLiveUrl().catch(() => {}));
  } else {
    loadLiveUrl().catch(() => {});
  }

  mainWindow.on('closed', () => {
    if (powerSaveBlocker && powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      try { powerSaveBlocker.stop(powerSaveBlockerId); } catch { /* ignore */ }
      powerSaveBlockerId = null;
    }
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerOtaProtocol();
  configureFreshCodeCaching();
  setupShellIpc();
  createWindow();

  // F11 toggles true fullscreen on PC
  globalShortcut.register('F11', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  if (powerSaveBlocker && powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
    try { powerSaveBlocker.stop(powerSaveBlockerId); } catch { /* ignore */ }
    powerSaveBlockerId = null;
  }
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
