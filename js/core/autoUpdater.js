// In-Game Auto-Updater & Mobile PWA Install Manager
// - Periodically polls ./version.json (no-store) on startup, every 2 minutes, and on tab focus.
// - Detects new versions pushed to Git/GitHub Pages and displays an in-game update banner.
// - Auto-saves game progress before activating the new Service Worker & reloading cleanly.
// - Captures `beforeinstallprompt` for 1-tap install on Android/Mobile home screen.

import { saveGameState } from './saveSystem.js';

const LOCAL_VERSION_KEY = 'dtdl_installed_version_v1';
const CHECK_INTERVAL_MS = 2 * 60 * 1000;

let currentVersion = { version: '1.0.0', build: '202612220045', notes: '' };
let pendingUpdate = null;
let deferredInstallPrompt = null;
let swRegistration = null;
let checkTimer = null;
let dismissedBuild = null;
let boundG = null;

function readStoredVersion() {
  try {
    const raw = localStorage.getItem(LOCAL_VERSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version && parsed.build) return parsed;
    }
  } catch { /* ignore */ }
  return null;
}

function storeVersion(info) {
  try {
    localStorage.setItem(LOCAL_VERSION_KEY, JSON.stringify({
      version: String(info.version || '1.0.0'),
      build: String(info.build || ''),
      notes: String(info.notes || ''),
      updatedAt: Date.now(),
    }));
  } catch { /* ignore */ }
}

function isNewerBuild(remote, local) {
  if (!remote || !remote.build) return false;
  if (!local || !local.build) return false;
  return String(remote.build) !== String(local.build) || String(remote.version) !== String(local.version);
}

function removeUpdateBanner() {
  const el = document.getElementById('gameUpdateBanner');
  if (el) el.remove();
}

function showUpdateBanner(G, remote) {
  if (typeof document === 'undefined') return;
  if (dismissedBuild && dismissedBuild === remote.build) return;
  removeUpdateBanner();

  const bar = document.createElement('div');
  bar.id = 'gameUpdateBanner';
  bar.setAttribute('role', 'status');
  bar.style.cssText = [
    'position:fixed',
    'top:10px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2000',
    'display:flex',
    'align-items:center',
    'gap:10px',
    'flex-wrap:wrap',
    'justify-content:center',
    'max-width:min(94vw, 560px)',
    'padding:9px 14px',
    'border-radius:10px',
    'background:linear-gradient(180deg, rgba(46,32,16,0.97), rgba(22,15,9,0.98))',
    'border:1.5px solid #ffd54f',
    'box-shadow:0 8px 24px rgba(0,0,0,0.55)',
    'color:#fff5d6',
    'font:600 12.5px/1.35 system-ui, Tahoma, sans-serif',
  ].join(';');

  const safeNotes = remote.notes ? ` — ${String(remote.notes).slice(0, 90)}` : '';
  bar.innerHTML = `
    <span style="flex:1;min-width:190px">✨ <b>Phiên bản mới v${remote.version}</b> (${remote.build})${safeNotes}</span>
    <div style="display:flex;gap:6px;flex-shrink:0">
      <button type="button" id="updNowBtn" style="border:1px solid #ffe082;background:linear-gradient(180deg,#f59e0b,#b45309);color:#fff;font-weight:700;padding:5px 11px;border-radius:6px;cursor:pointer">Cập nhật ngay</button>
      <button type="button" id="updLaterBtn" style="border:1px solid rgba(255,255,255,0.28);background:rgba(255,255,255,0.08);color:#e6dcc7;font-weight:600;padding:5px 10px;border-radius:6px;cursor:pointer">Để sau</button>
    </div>
  `;

  document.body.appendChild(bar);
  bar.querySelector('#updNowBtn')?.addEventListener('click', () => applyGameUpdate(G));
  bar.querySelector('#updLaterBtn')?.addEventListener('click', () => {
    dismissedBuild = remote.build;
    removeUpdateBanner();
  });
}

export function getAppVersionInfo() {
  return {
    ...currentVersion,
    hasUpdate: !!pendingUpdate,
    pendingVersion: pendingUpdate ? pendingUpdate.version : null,
    pendingBuild: pendingUpdate ? pendingUpdate.build : null,
    canInstallPwa: !!deferredInstallPrompt,
    isStandalone: typeof window !== 'undefined' && (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true
    ),
  };
}

export async function applyGameUpdate(G = boundG) {
  removeUpdateBanner();
  if (G && G.say) G.say('Đang lưu tiến trình và cập nhật lên phiên bản mới...', 4);

  try {
    if (G && G.P) await saveGameState(G);
  } catch { /* ignore save error during emergency update */ }

  if (pendingUpdate) {
    storeVersion(pendingUpdate);
  }

  try {
    if (swRegistration) {
      if (swRegistration.waiting) {
        swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await swRegistration.update().catch(() => {});
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch { /* ignore cache clear error */ }

  const url = new URL(window.location.href);
  url.searchParams.set('v', pendingUpdate ? pendingUpdate.build : String(Date.now()));
  window.location.replace(url.toString());
}

export async function checkForGameUpdate(G = boundG, { manual = false } = {}) {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const remote = await res.json();
    if (!remote || !remote.version || !remote.build) {
      return { ok: false, reason: 'invalid_manifest' };
    }

    const stored = readStoredVersion();
    if (!stored) {
      // First visit: record baseline version cleanly
      currentVersion = remote;
      storeVersion(remote);
      if (manual && G?.say) G.say(`Bạn đang ở phiên bản mới nhất: v${remote.version} (${remote.build}).`, 3);
      return { ok: true, hasUpdate: false, version: remote };
    }

    currentVersion = stored;
    if (isNewerBuild(remote, stored)) {
      pendingUpdate = remote;
      dismissedBuild = manual ? null : dismissedBuild;
      showUpdateBanner(G, remote);
      return { ok: true, hasUpdate: true, version: remote };
    }

    if (manual && G?.say) {
      G.say(`✓ Game đang ở bản mới nhất v${remote.version} (${remote.build}).`, 3);
    }
    return { ok: true, hasUpdate: false, version: remote };
  } catch (err) {
    if (manual && G?.say) G.say('Không thể kiểm tra cập nhật lúc này (kiểm tra kết nối mạng).', 3);
    return { ok: false, reason: String(err) };
  }
}

export async function promptInstallMobileApp(G = boundG) {
  if (deferredInstallPrompt) {
    try {
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (res && res.outcome === 'accepted') {
        G?.say?.('🎉 Đã thêm Đấu Tu Đại Lục vào màn hình chính!', 4);
        return { ok: true, installed: true };
      }
      return { ok: true, installed: false };
    } catch {
      return { ok: false, reason: 'prompt_failed' };
    }
  }
  const info = getAppVersionInfo();
  if (info.isStandalone) {
    G?.say?.('✓ Bạn đang chơi bản App toàn màn hình rồi!', 3);
    return { ok: true, alreadyInstalled: true };
  }
  G?.say?.('📲 Trên điện thoại: mở menu trình duyệt (⋮ hoặc Chia sẻ) → chọn "Thêm vào màn hình chính" để cài như App!', 5.5);
  return { ok: false, reason: 'manual_install_hint' };
}

export function initAutoUpdater(G) {
  if (typeof window === 'undefined') return;
  boundG = G;

  const stored = readStoredVersion();
  if (stored) currentVersion = stored;

  // Capture Android/Chromium PWA install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    G?.say?.('🎉 Đã cài đặt Đấu Tu Đại Lục về màn hình chính!', 4);
  });

  // Register Service Worker (only over http/https, skip file://)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => {
        swRegistration = reg;
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              checkForGameUpdate(boundG, { manual: false });
            }
          });
        });
      })
      .catch(() => {});
  }

  // Initial check shortly after startup + periodic checks + check when returning to app
  setTimeout(() => checkForGameUpdate(boundG, { manual: false }), 2500);
  if (checkTimer) clearInterval(checkTimer);
  checkTimer = setInterval(() => checkForGameUpdate(boundG, { manual: false }), CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForGameUpdate(boundG, { manual: false });
    }
  });
}

