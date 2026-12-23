const { app, BrowserWindow, Menu, globalShortcut, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const IS_DEV = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const PREFER_LOCAL = process.argv.includes('--local');

let mainWindow = null;

function loadReleaseConfig() {
  const defaults = {
    liveGameUrl: 'https://tinh-minh.github.io/Dau-La/game.html',
    allowedOrigins: [
      'https://tinh-minh.github.io',
      'https://dau-tu-dai-luc.pages.dev',
      'http://localhost:8080',
      'http://127.0.0.1:8080',
    ],
    fallbackLocal: true,
    shellVersion: 1,
  };
  const candidates = [
    path.join(__dirname, 'www', 'config', 'live-release.json'),
    path.join(__dirname, '..', 'config', 'live-release.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        return {
          ...defaults,
          ...parsed,
          allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins : defaults.allowedOrigins,
          shellVersion: Math.max(1, Number(parsed.shellVersion) || 1),
        };
      }
    } catch { /* fallback to next candidate */ }
  }
  return defaults;
}

const RELEASE_CONFIG = loadReleaseConfig();

function isSafeHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isAllowedNavigationUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol === 'file:') return true;
    const origin = parsed.origin.toLowerCase();
    return RELEASE_CONFIG.allowedOrigins.some((o) => String(o || '').toLowerCase() === origin);
  } catch {
    return false;
  }
}

function probeLiveUrl(urlStr, timeoutMs = 4000) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(urlStr);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.request(
        parsed,
        { method: 'HEAD', timeout: timeoutMs },
        (res) => {
          const ok = res.statusCode >= 200 && res.statusCode < 400;
          res.resume();
          resolve(ok);
        }
      );
      req.on('timeout', () => { req.destroy(); resolve(false); });
      req.on('error', () => resolve(false));
      req.end();
    } catch {
      resolve(false);
    }
  });
}

function sendUpdaterStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', payload);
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

  ipcMain.handle('shell:retryLaunch', async (_event, preferLocal) => {
    await loadGameEntry(Boolean(preferLocal));
    return { ok: true };
  });
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => sendUpdaterStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) => {
    sendUpdaterStatus({
      state: 'available',
      version: info?.version || '',
      notes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : '',
    });
  });
  autoUpdater.on('update-not-available', (info) => {
    sendUpdaterStatus({ state: 'up-to-date', version: info?.version || app.getVersion() });
  });
  autoUpdater.on('download-progress', (progress) => {
    sendUpdaterStatus({ state: 'downloading', percent: Math.round(progress?.percent || 0) });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdaterStatus({ state: 'downloaded', version: info?.version || '' });
  });
  autoUpdater.on('error', (err) => {
    sendUpdaterStatus({ state: 'error', message: err ? String(err.message || err) : 'unknown_error' });
  });

  ipcMain.handle('updater:version', () => app.getVersion());

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) return { ok: false, reason: 'dev_mode' };
    try {
      const res = await autoUpdater.checkForUpdates();
      return { ok: true, version: res?.updateInfo?.version || null };
    } catch (err) {
      return { ok: false, reason: String(err.message || err) };
    }
  });

  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) return { ok: false, reason: 'dev_mode' };
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: String(err.message || err) };
    }
  });

  ipcMain.handle('updater:install', () => {
    if (!app.isPackaged) return false;
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  });
}

function resolveLocalGameFile() {
  const candidates = [
    path.join(__dirname, 'www', 'index.html'),
    path.join(__dirname, '..', 'game.html'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function loadGameEntry(forceLocal = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const localFile = resolveLocalGameFile();

  if (!forceLocal && !PREFER_LOCAL && isSafeHttpsUrl(RELEASE_CONFIG.liveGameUrl)) {
    const liveOk = await probeLiveUrl(RELEASE_CONFIG.liveGameUrl, 4000);
    if (liveOk) {
      try {
        await mainWindow.loadURL(RELEASE_CONFIG.liveGameUrl);
        return;
      } catch { /* fall through to fallback */ }
    }
  }

  if ((forceLocal || PREFER_LOCAL || RELEASE_CONFIG.fallbackLocal) && localFile) {
    await mainWindow.loadFile(localFile);
    return;
  }

  await mainWindow.loadFile(path.join(__dirname, 'offline.html'));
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

    // Block Ctrl+/Ctrl-/Ctrl0 window zoom in ALL modes
    if (ctrlOrCmd && (key === '+' || key === '=' || key === '-' || key === '_' || key === '0')) {
      event.preventDefault();
      wc.setZoomFactor(1);
      return;
    }

    // Block DevTools & View Source shortcuts in production builds
    if (!IS_DEV) {
      const isF12 = key === 'f12';
      const isDevCombo = ctrlOrCmd && input.shift && (key === 'i' || key === 'j' || key === 'c');
      const isViewSource = ctrlOrCmd && key === 'u';
      if (isF12 || isDevCombo || isViewSource) {
        event.preventDefault();
      }
    }
  });

  // 3. Block right-click Inspect in production builds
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

  // 5. Fallback cleanly if live URL fails during runtime
  wc.on('did-fail-load', (_event, _errCode, _errDesc, validatedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    if (/^https?:\/\//i.test(String(validatedUrl || ''))) {
      const localFile = resolveLocalGameFile();
      if (RELEASE_CONFIG.fallbackLocal && localFile) {
        win.loadFile(localFile).catch(() => {});
      } else {
        win.loadFile(path.join(__dirname, 'offline.html')).catch(() => {});
      }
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
    icon: path.join(__dirname, 'www', 'assets', 'icons', 'icon-512.png'),
    backgroundColor: '#0e1d33',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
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
  loadGameEntry(false).catch(() => {});

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  setupShellIpc();
  setupAutoUpdater();
  createWindow();

  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 3500);
  }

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
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
