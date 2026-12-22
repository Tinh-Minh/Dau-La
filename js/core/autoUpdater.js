// In-Game Auto-Updater & Mobile App Manager (Level 1: Remote Check + 1-Tap APK/EXE Download)
// - Reads bundled ./version.json as the installed app version (works offline inside APK & EXE).
// - Polls remote GitHub version.json (no-store) on startup, every 2 min, and when returning to app.
// - When a newer version is available, displays an unobtrusive update banner in-game.
// - Auto-saves game progress and triggers direct APK (Android) / EXE (Windows) download from Releases.

import { saveGameState } from './saveSystem.js';

const LOCAL_VERSION_KEY = 'dtdl_installed_version_v1';
const CHECK_INTERVAL_MS = 2 * 60 * 1000;
const REMOTE_VERSION_URLS = [
  'https://tinh-minh.github.io/Dau-La/version.json',
  'https://raw.githubusercontent.com/Tinh-Minh/Dau-La/main/version.json',
];
export const APK_DOWNLOAD_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-mobile.apk';
export const EXE_DOWNLOAD_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-windows.exe';

let currentVersion = { version: '1.3.0', build: '202612221515', notes: '' };
let pendingUpdate = null;
let desktopUpdateDownloaded = false;
let desktopUnsubscribe = null;
let apkProgressListener = null;
let deferredInstallPrompt = null;
let swRegistration = null;
let checkTimer = null;
let dismissedBuild = null;
let boundG = null;

export function detectAppPlatform() {
  if (typeof window === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (window.Capacitor?.getPlatform?.() === 'android' || (/Android/i.test(ua) && (window.Capacitor || /wv/i.test(ua)))) {
    return 'android';
  }
  if (/Electron/i.test(ua) || location.protocol === 'file:') {
    return 'windows';
  }
  return 'web';
}

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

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
  if (!remote || !remote.version) return false;
  if (!local || !local.version) return true;
  const cmp = compareSemver(remote.version, local.version);
  if (cmp > 0) return true;
  if (cmp < 0) return false;
  if (remote.build && local.build) {
    return String(remote.build) > String(local.build);
  }
  return false;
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

  const platform = detectAppPlatform();
  const hasDesktopBridge = typeof window !== 'undefined' && !!window.desktopUpdater;
  const hasAndroidBridge = typeof window !== 'undefined' && !!window.Capacitor?.Plugins?.ApkUpdater;
  const actionLabel = hasDesktopBridge
    ? (desktopUpdateDownloaded ? '🔄 Khởi động lại & Cài đặt' : '⬇ Đang tải tự động...')
    : (hasAndroidBridge
      ? '⬇ Tải & Cài trong app'
      : (platform === 'android' ? '⬇ Tải APK mới' : (platform === 'windows' ? '⬇ Tải EXE mới' : 'Cập nhật ngay')));

  const safeNotes = remote.notes ? ` — ${String(remote.notes).slice(0, 90)}` : '';
  bar.innerHTML = `
    <span id="updText" style="flex:1;min-width:190px">✨ <b>Phiên bản mới v${remote.version}</b>${remote.build ? ` (${remote.build})` : ''}${safeNotes}</span>
    <div style="display:flex;gap:6px;flex-shrink:0">
      <button type="button" id="updNowBtn" style="border:1px solid #ffe082;background:linear-gradient(180deg,#f59e0b,#b45309);color:#fff;font-weight:700;padding:5px 11px;border-radius:6px;cursor:pointer">${actionLabel}</button>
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

function updateBannerText(txt, btnLabel = null) {
  const el = document.getElementById('updText');
  if (el) el.innerHTML = txt;
  if (btnLabel) {
    const btn = document.getElementById('updNowBtn');
    if (btn) btn.textContent = btnLabel;
  }
}

export async function applyGameUpdate(G = boundG) {
  const platform = detectAppPlatform();
  const desktopBridge = typeof window !== 'undefined' ? window.desktopUpdater : null;
  const apkPlugin = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.ApkUpdater : null;

  if (G && G.say) G.say('Đang lưu tiến trình trước khi cập nhật...', 4);
  try {
    if (G && G.P) await saveGameState(G);
  } catch { /* ignore save error during emergency update */ }

  // LEVEL 2 (PC Windows): electron-updater silent download + restart & install
  if (desktopBridge) {
    if (desktopUpdateDownloaded) {
      await desktopBridge.install();
      return;
    }
    updateBannerText('⏳ Đang tự động tải bản cập nhật Windows...', 'Đang tải...');
    await desktopBridge.download().catch(() => {});
    return;
  }

  // LEVEL 2 (Android APK): native Capacitor plugin downloads inside app + launches OS installer
  if (apkPlugin) {
    try {
      if (!apkProgressListener) {
        apkProgressListener = await apkPlugin.addListener('downloadProgress', (ev) => {
          const pct = Math.max(0, Math.min(100, Number(ev?.percent || 0)));
          updateBannerText(`⬇ Đang tải bản cập nhật APK trong app: <b>${pct}%</b>`, `${pct}%`);
        });
      }
      updateBannerText('⏳ Đang kết nối máy chủ tải APK mới...', 'Đang tải...');
      const res = await apkPlugin.downloadAndInstall({ url: APK_DOWNLOAD_URL });
      if (res && res.needsPermission) {
        G?.say?.('Hãy bật "Cho phép cài đặt ứng dụng không rõ nguồn gốc" rồi bấm Cập nhật lại.', 5);
        updateBannerText('⚠️ Cần cấp quyền cài đặt bản cập nhật trong Cài đặt Android', 'Thử lại');
        return;
      }
      removeUpdateBanner();
      G?.say?.('Đã tải xong! Xác nhận Cài đặt trên hộp thoại Android để cập nhật giữ nguyên dữ liệu.', 5);
      return;
    } catch (err) {
      G?.say?.(`Tải trong app thất bại, mở link tải dự phòng...`, 4);
      window.open(APK_DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
      removeUpdateBanner();
      return;
    }
  }

  removeUpdateBanner();
  if (platform === 'android') {
    window.open(APK_DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
    G?.say?.('Đã mở tải file APK mới. Tải xong hãy nhấn mở để cài đè giữ nguyên dữ liệu!', 5);
    return;
  }

  if (platform === 'windows') {
    window.open(EXE_DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
    G?.say?.('Đã mở tải file EXE mới. Tải xong mở bản mới để tiếp tục chơi!', 5);
    return;
  }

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

async function fetchJsonNoStore(url) {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadLocalBundledVersion() {
  try {
    const local = await fetchJsonNoStore('./version.json');
    if (local && local.version) {
      currentVersion = local;
      storeVersion(local);
      return local;
    }
  } catch { /* ignore */ }
  return readStoredVersion() || currentVersion;
}

async function fetchRemoteVersion() {
  for (const url of REMOTE_VERSION_URLS) {
    try {
      const data = await fetchJsonNoStore(url);
      if (data && data.version) return data;
    } catch { /* try next mirror */ }
  }
  return null;
}

export async function checkForGameUpdate(G = boundG, { manual = false } = {}) {
  try {
    const local = await loadLocalBundledVersion();
    const remote = await fetchRemoteVersion();

    if (!remote) {
      if (manual && G?.say) G.say('Không kết nối được máy chủ cập nhật (kiểm tra mạng).', 3);
      return { ok: false, reason: 'remote_unreachable' };
    }

    currentVersion = local;
    if (isNewerBuild(remote, local)) {
      pendingUpdate = remote;
      dismissedBuild = manual ? null : dismissedBuild;
      showUpdateBanner(G, remote);
      return { ok: true, hasUpdate: true, version: remote, local };
    }

    if (manual && G?.say) {
      G.say(`✓ Game đang ở bản mới nhất v${local.version} (${local.build}).`, 3);
    }
    return { ok: true, hasUpdate: false, version: local };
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

  // Bind Electron native auto-updater events (Level 2 PC Windows)
  if (window.desktopUpdater && !desktopUnsubscribe) {
    desktopUnsubscribe = window.desktopUpdater.onStatus((ev) => {
      if (!ev) return;
      if (ev.state === 'available') {
        pendingUpdate = { version: ev.version || 'mới', build: '', notes: ev.notes || '' };
        desktopUpdateDownloaded = false;
        showUpdateBanner(boundG, pendingUpdate);
      } else if (ev.state === 'downloading') {
        const pct = Math.max(0, Math.min(100, Number(ev.percent || 0)));
        if (!document.getElementById('gameUpdateBanner') && pendingUpdate) {
          showUpdateBanner(boundG, pendingUpdate);
        }
        updateBannerText(`⬇ Đang tự tải bản cập nhật Windows: <b>${pct}%</b>`, `${pct}%`);
      } else if (ev.state === 'downloaded') {
        desktopUpdateDownloaded = true;
        pendingUpdate = pendingUpdate || { version: ev.version || 'mới', build: '', notes: '' };
        showUpdateBanner(boundG, pendingUpdate);
        updateBannerText(`✅ Đã tải xong <b>v${ev.version || pendingUpdate.version}</b>! Sẵn sàng cài đặt.`, '🔄 Khởi động lại & Cài đặt');
      }
    });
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

