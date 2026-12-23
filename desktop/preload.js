const { contextBridge, ipcRenderer } = require('electron');

const IS_DEV = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const SHELL_VERSION = 1;

// Prevent browser-level Ctrl/Cmd + wheel pinch-zoom outside the game canvas
window.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
  }
}, { passive: false, capture: true });

// Disable right-click Inspect menu in production builds
if (!IS_DEV) {
  window.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  }, { capture: true });
}

// Strict, minimal shell bridge (sandboxed, contextIsolation=true, nodeIntegration=false)
contextBridge.exposeInMainWorld('__DTDL_SHELL__', Object.freeze({
  platform: 'desktop',
  shellVersion: SHELL_VERSION,
  toggleFullscreen: () => ipcRenderer.invoke('shell:toggleFullscreen'),
  isFullscreen: () => ipcRenderer.invoke('shell:isFullscreen'),
  openExternalSafe: (url) => ipcRenderer.invoke('shell:openExternalSafe', String(url || '')),
  retryLaunch: (preferLocal = false) => ipcRenderer.invoke('shell:retryLaunch', Boolean(preferLocal)),
}));

// Keep backwards compatibility with existing electron-updater integration
contextBridge.exposeInMainWorld('desktopUpdater', Object.freeze({
  check: () => ipcRenderer.invoke('updater:check'),
  download: () => ipcRenderer.invoke('updater:download'),
  install: () => ipcRenderer.invoke('updater:install'),
  getVersion: () => ipcRenderer.invoke('updater:version'),
  onStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:status', listener);
    return () => ipcRenderer.removeListener('updater:status', listener);
  },
}));
