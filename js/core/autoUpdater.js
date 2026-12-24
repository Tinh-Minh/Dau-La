// Pure Live-URL Service Worker Registration & PWA Helper (Thin Shell v2)
// - NEVER pops up blocking "update APK / update EXE" banners on launch!
// - All code updates arrive instantaneously via Network-First from Cloudflare Pages.

const LOCAL_VERSION_KEY = 'dtdl_installed_version_v1';
export const APK_DOWNLOAD_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-mobile.apk';
export const EXE_DOWNLOAD_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-windows.exe';

let currentVersion = { version: '2.0.0', build: '202612250210', notes: '' };
let deferredInstallPrompt = null;
let swRegistration = null;
let boundG = null;

export function detectAppPlatform() {
  if (typeof window === 'undefined') return 'web';
  const bridge = window.__DTDL_SHELL__;
  if (bridge?.platform === 'android') return 'android';
  if (bridge?.platform === 'desktop') return 'windows';
  const ua = navigator.userAgent || '';
  if (window.Capacitor?.getPlatform?.() === 'android' || (/Android/i.test(ua) && (window.Capacitor || /wv/i.test(ua)))) {
    return 'android';
  }
  if (/Electron/i.test(ua)) return 'windows';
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

function storeVersion(info) {
  try {
    localStorage.setItem(LOCAL_VERSION_KEY, JSON.stringify({
      version: String(info.version || '2.0.0'),
      build: String(info.build || ''),
      notes: String(info.notes || ''),
      updatedAt: Date.now(),
    }));
  } catch { /* ignore */ }
}

export function getAppVersionInfo() {
  return {
    ...currentVersion,
    hasUpdate: false,
    pendingVersion: null,
    pendingBuild: null,
    canInstallPwa: !!deferredInstallPrompt,
    isStandalone: typeof window !== 'undefined' && (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true
    ),
  };
}

async function fetchLocalLiveVersion() {
  const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function applyGameUpdate() {
  if (typeof window === 'undefined') return;
  try {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('dtdl-shell-')).map((k) => caches.delete(k)));
    }
  } catch { /* ignore */ }
  window.location.reload();
}

export async function checkForGameUpdate(G = boundG, { manual = false } = {}) {
  try {
    const live = await fetchLocalLiveVersion();
    if (live && live.version) {
      currentVersion = live;
      storeVersion(live);
      if (manual && G?.say) {
        G.say(`✓ Đang chạy bản mới nhất trực tiếp từ máy chủ: v${live.version} (${live.build || ''}).`, 3);
      }
      return { ok: true, hasUpdate: false, version: live };
    }
    return { ok: false, reason: 'invalid_version' };
  } catch (err) {
    if (manual && G?.say) G.say('Không thể kiểm tra máy chủ lúc này (kiểm tra mạng).', 3);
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

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    G?.say?.('🎉 Đã cài đặt Đấu Tu Đại Lục về màn hình chính!', 4);
  });

  // Register pure Network-First Service Worker (preserves sprite cache, never caches stale HTML/JS)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => { swRegistration = reg; })
      .catch(() => {});
  }

  // Silently sync live version metadata (ZERO popup banner on startup!)
  fetchLocalLiveVersion()
    .then((live) => {
      if (live && live.version) {
        currentVersion = live;
        storeVersion(live);
      }
    })
    .catch(() => {});
}
