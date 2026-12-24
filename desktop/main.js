const { app, BrowserWindow, Menu, globalShortcut, ipcMain, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const IS_DEV = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const DEFAULT_LIVE_URL = 'https://dau-tu-dai-luc.pages.dev/game.html';

let mainWindow = null;

function loadReleaseConfig() {
  const defaults = {
    mode: 'remote-url-only',
    liveGameUrl: DEFAULT_LIVE_URL,
    allowedOrigins: [
      'https://dau-tu-dai-luc.pages.dev',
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

const RELEASE_CONFIG = loadReleaseConfig();
const OFFLINE_PAGE = path.join(__dirname, 'offline.html');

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
    if (parsed.protocol === 'file:') {
      return path.resolve(decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, '$1')).toLowerCase()
        === path.resolve(OFFLINE_PAGE).toLowerCase();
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
 * while preserving the immutable disk cache for /assets/sprites/* so 955+ sprites load instantaneously.
 */
function configureFreshCodeCaching() {
  const ses = session.defaultSession;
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

    // F5 / Ctrl+R always reloads fresh from live URL
    if (key === 'f5' || (ctrlOrCmd && key === 'r')) {
      event.preventDefault();
      loadLiveUrl().catch(() => {});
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

  // 5. Pure remote-URL shell: on load error, show ONLY offline.html with Retry button (ZERO local game fallback!)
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
  loadLiveUrl().catch(() => {});

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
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
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
