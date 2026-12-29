const { contextBridge, ipcRenderer } = require('electron');

const IS_DEV = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const SHELL_VERSION = 2;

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

// Strict, minimal thin-shell + in-app OTA bridge (sandboxed, contextIsolation=true, nodeIntegration=false)
contextBridge.exposeInMainWorld('__DTDL_SHELL__', Object.freeze({
  platform: 'desktop',
  shellVersion: SHELL_VERSION,
  mode: 'thin-shell',
  otaCapable: true,
  toggleFullscreen: () => ipcRenderer.invoke('shell:toggleFullscreen'),
  isFullscreen: () => ipcRenderer.invoke('shell:isFullscreen'),
  openExternalSafe: (url) => ipcRenderer.invoke('shell:openExternalSafe', String(url || '')),
  retryLaunch: () => ipcRenderer.invoke('shell:retryLaunch'),
  startOtaSync: () => ipcRenderer.invoke('shell:startOtaSync'),
  launchCurrentVersion: () => ipcRenderer.invoke('shell:launchCurrentVersion'),
  onOtaProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const listener = (_evt, payload) => cb(payload);
    ipcRenderer.on('ota:progress', listener);
    return () => ipcRenderer.removeListener('ota:progress', listener);
  },
}));
