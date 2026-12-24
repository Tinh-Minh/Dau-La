// Silent Live-URL Sync + Shell Detector + UI Scale Manager for Đấu Tu Đại Lục (Thin Shell v2)
// - Because _headers & sw.js enforce Network-First for HTML/JS/CSS, opening the Web / APK / EXE
//   already loads the latest code straight from Cloudflare Pages — ZERO blocking update popups on launch!
// - If a new release deploys mid-session while the game is already open, silently cleans legacy
//   dtdl-shell-* caches (preserving dtdl-runtime-* sprite cache) and optionally shows a tiny
//   non-blocking notice ("Đã có bản cập nhật mới — tải lại trang để áp dụng").

import { escapeHtml } from './sanitize.js';

export const OTA_META_KEY = 'dtdl_ota_meta_v1';
export const OTA_RELOAD_GUARD_KEY = 'dtdl_ota_last_reload_at';
export const OTA_RELOAD_COOLDOWN_MS = 60 * 1000;
export const OTA_CHECK_INTERVAL_MS = 10 * 60 * 1000;
export const UI_SCALE_STORAGE_KEY = 'dtdl_ui_scale_v1';

const DEFAULT_FALLBACK_DOWNLOADS = {
  web: 'https://dau-tu-dai-luc.pages.dev/',
  apk: 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-mobile.apk',
  exe: 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-windows.exe',
};

let _otaTimer = null;
let _swRegistration = null;
let _boundG = null;
let _checking = false;
let _lastCheckedAt = 0;
let _latestRemote = null;

export function getShellInfo(win = typeof window !== 'undefined' ? window : null) {
  if (!win) {
    return { platform: 'web', shellVersion: 2, mode: 'web', label: 'Web', isNativeShell: false };
  }
  const bridge = win.__DTDL_SHELL__;
  if (bridge && typeof bridge === 'object') {
    const platform = bridge.platform === 'android' || bridge.platform === 'desktop' ? bridge.platform : 'web';
    const shellVersion = Math.max(1, Number(bridge.shellVersion) || 2);
    const mode = String(bridge.mode || (platform === 'web' ? 'web' : 'thin-shell'));
    const label = platform === 'android'
      ? `APK Thin Shell v${shellVersion}`
      : (platform === 'desktop' ? `EXE Thin Shell v${shellVersion}` : 'Web');
    return { platform, shellVersion, mode, label, isNativeShell: platform !== 'web' };
  }

  const ua = String(win.navigator?.userAgent || '');
  const androidMatch = ua.match(/DTDL-AndroidShell\/(\d+)/i);
  if (androidMatch || win.Capacitor?.getPlatform?.() === 'android') {
    const v = androidMatch ? Math.max(1, parseInt(androidMatch[1], 10) || 2) : 1;
    return { platform: 'android', shellVersion: v, mode: 'thin-shell', label: `APK Thin Shell v${v}`, isNativeShell: true };
  }
  if (/Electron/i.test(ua) || win.desktopUpdater) {
    return { platform: 'desktop', shellVersion: 2, mode: 'thin-shell', label: 'EXE Thin Shell v2', isNativeShell: true };
  }
  return { platform: 'web', shellVersion: 2, mode: 'web', label: 'Web', isNativeShell: false };
}

export function clampUiScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  const ratio = n > 2 ? n / 100 : n;
  return Math.round(Math.min(1.15, Math.max(0.85, ratio)) * 100) / 100;
}

export function getUiScale(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage?.getItem?.(UI_SCALE_STORAGE_KEY);
    if (raw != null && raw !== '') return clampUiScale(raw);
  } catch { /* ignore */ }
  return 1;
}

export function applyUiScale(scale, {
  doc = typeof document !== 'undefined' ? document : null,
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
} = {}) {
  const clamped = clampUiScale(scale);
  try {
    storage?.setItem?.(UI_SCALE_STORAGE_KEY, String(clamped));
  } catch { /* ignore */ }
  if (doc?.documentElement) {
    doc.documentElement.style.setProperty('--ui-scale', String(clamped));
  }
  return clamped;
}

export async function toggleAppFullscreen() {
  if (typeof window !== 'undefined' && typeof window.__DTDL_SHELL__?.toggleFullscreen === 'function') {
    const active = await window.__DTDL_SHELL__.toggleFullscreen();
    return { ok: true, fullscreen: Boolean(active) };
  }
  if (typeof document === 'undefined') return { ok: false, fullscreen: false };
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      return { ok: true, fullscreen: true };
    } else {
      await document.exitFullscreen?.();
      return { ok: true, fullscreen: false };
    }
  } catch (err) {
    return { ok: false, fullscreen: Boolean(document.fullscreenElement), error: String(err?.message || err) };
  }
}

export function readOtaMeta(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage?.getItem?.(OTA_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.version === 'string') return parsed;
  } catch { /* ignore */ }
  return null;
}

export function writeOtaMeta(meta, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    storage?.setItem?.(OTA_META_KEY, JSON.stringify({
      version: String(meta.version || ''),
      build: String(meta.build || ''),
      shellCache: String(meta.shellCache || ''),
      runtimeCache: String(meta.runtimeCache || ''),
      minShellVersion: Number(meta.minShellVersion || 2),
      updatedAt: Date.now(),
    }));
  } catch { /* ignore */ }
}

export function canTriggerAutoReload(
  sessionStore = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  nowMs = Date.now()
) {
  try {
    const last = Number(sessionStore?.getItem?.(OTA_RELOAD_GUARD_KEY) || 0);
    if (last > 0 && (nowMs - last) < OTA_RELOAD_COOLDOWN_MS) {
      return false;
    }
  } catch { /* ignore */ }
  return true;
}

export function markAutoReloadTriggered(
  sessionStore = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  nowMs = Date.now()
) {
  try {
    sessionStore?.setItem?.(OTA_RELOAD_GUARD_KEY, String(nowMs));
  } catch { /* ignore */ }
}

export async function clearOtaCaches({
  cachesApi = typeof caches !== 'undefined' ? caches : null,
  clearRuntime = false,
  shellPrefix = 'dtdl-shell-',
  runtimePrefix = 'dtdl-runtime-',
} = {}) {
  const deleted = [];
  const preserved = [];
  if (!cachesApi || typeof cachesApi.keys !== 'function') {
    return { deleted, preserved };
  }
  const keys = await cachesApi.keys();
  for (const k of keys) {
    const isShell = k.startsWith(shellPrefix);
    const isRuntime = k.startsWith(runtimePrefix);
    if (isShell || (clearRuntime && isRuntime)) {
      await cachesApi.delete(k);
      deleted.push(k);
    } else {
      preserved.push(k);
    }
  }
  return { deleted, preserved };
}

function removeOtaToast() {
  if (typeof document === 'undefined') return;
  document.getElementById('otaUpdateToast')?.remove();
}

export function showOtaCreamNotice({ title, body, actionLabel = null, onAction = null, dismissible = true } = {}) {
  if (typeof document === 'undefined') return null;
  removeOtaToast();

  const box = document.createElement('div');
  box.id = 'otaUpdateToast';
  box.setAttribute('role', 'status');
  box.style.cssText = [
    'position:fixed',
    'bottom:14px',
    'right:14px',
    'z-index:2600',
    'max-width:min(92vw, 400px)',
    'padding:10px 14px',
    'border-radius:6px',
    'background:var(--popup-bg, linear-gradient(135deg, #FFFCE0 0%, #FFF7BC 42%, #FEF1A0 74%, #FFFBE2 100%))',
    'border:1.5px solid var(--popup-header-border, #A88032)',
    'box-shadow:0 8px 22px rgba(40, 22, 4, 0.34)',
    'color:var(--popup-text, #1D1409)',
    'font:600 12.5px/1.4 Tahoma, "Segoe UI", Arial, sans-serif',
    'display:flex',
    'flex-direction:column',
    'gap:6px',
  ].join(';');

  box.innerHTML = `
    <div style="font-size:13.5px;font-weight:700;color:var(--popup-title-accent, #7C1D12)">${escapeHtml(title || 'Cập nhật Đấu Tu Đại Lục')}</div>
    <div style="color:var(--popup-text, #1D1409);font-weight:500">${escapeHtml(body || '')}</div>
    ${(actionLabel || dismissible) ? `
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        ${actionLabel ? `<button type="button" id="otaActionBtn" style="padding:5px 12px;border-radius:4px;border:1.5px solid #5C2E06;background:#8A4B0E;color:#FFFFFF;font-weight:700;cursor:pointer;font-size:12px">${escapeHtml(actionLabel)}</button>` : ''}
        ${dismissible ? `<button type="button" id="otaDismissBtn" style="padding:5px 10px;border-radius:4px;border:1.5px solid #8F6B29;background:#FFF9DC;color:#1D1409;font-weight:700;cursor:pointer;font-size:12px">Đóng</button>` : ''}
      </div>
    ` : ''}
  `;

  document.body.appendChild(box);
  if (actionLabel && typeof onAction === 'function') {
    box.querySelector('#otaActionBtn')?.addEventListener('click', () => onAction());
  }
  if (dismissible) {
    box.querySelector('#otaDismissBtn')?.addEventListener('click', () => removeOtaToast());
  }
  return box;
}

export async function checkAndApplyOtaUpdate(G = _boundG, opts = {}) {
  if (_checking && !opts.force) {
    return { ok: true, status: 'busy' };
  }
  _checking = true;
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const localStore = opts.localStorageImpl || (typeof localStorage !== 'undefined' ? localStorage : null);
  const cachesApi = opts.cachesImpl || (typeof caches !== 'undefined' ? caches : null);
  const swReg = opts.swRegistration !== undefined ? opts.swRegistration : _swRegistration;
  const shellInfo = opts.shellInfo || getShellInfo();
  const nowMs = opts.nowMs ?? Date.now();
  const reloadFn = opts.reloadFn || (() => {
    if (typeof window !== 'undefined' && window.location) window.location.reload();
  });

  try {
    if (!fetchImpl) return { ok: false, offline: true, reason: 'no_fetch' };
    const versionUrl = opts.versionUrl || `./version.json?t=${nowMs}`;
    let res;
    try {
      res = await fetchImpl(versionUrl, { cache: 'no-store' });
    } catch {
      return { ok: false, offline: true, status: 'offline' };
    }
    if (!res || !res.ok) {
      return { ok: false, offline: true, status: 'http_error', httpStatus: res?.status || 0 };
    }

    const remote = await res.json();
    if (!remote || !remote.version) {
      return { ok: false, status: 'invalid_manifest' };
    }
    _lastCheckedAt = nowMs;
    _latestRemote = remote;

    const localMeta = readOtaMeta(localStore);
    // On cold startup (or first visit): Network-First ALREADY loaded the newest HTML/JS from Cloudflare Pages!
    // Record version silently and NEVER pop up a version update modal on launch!
    if (opts.startup || !localMeta) {
      await clearOtaCaches({ cachesApi, clearRuntime: false });
      writeOtaMeta(remote, localStore);
      return { ok: true, tier: 0, status: 'synced_live', remote };
    }

    const versionChanged =
      String(remote.version) !== String(localMeta.version) ||
      Boolean(remote.build && localMeta.build && String(remote.build) !== String(localMeta.build));
    if (!versionChanged) {
      writeOtaMeta(remote, localStore);
      return { ok: true, tier: 0, status: 'up_to_date', remote };
    }

    // Mid-session deploy detected: silently clean shell cache (preserving 955-sprite runtime cache unless changed)
    const clearRuntime = Boolean(
      remote.runtimeCache &&
      localMeta.runtimeCache &&
      String(remote.runtimeCache) !== String(localMeta.runtimeCache)
    );

    const cacheResult = await clearOtaCaches({ cachesApi, clearRuntime });

    try {
      if (swReg) {
        if (typeof swReg.update === 'function') await swReg.update().catch(() => {});
        const targetWorker = swReg.waiting || swReg.installing || swReg.active;
        if (targetWorker && typeof targetWorker.postMessage === 'function') {
          targetWorker.postMessage({ type: clearRuntime ? 'CLEAR_ALL_CACHES' : 'CLEAR_SHELL_ONLY', clearRuntime });
          targetWorker.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    } catch { /* ignore SW errors */ }

    writeOtaMeta(remote, localStore);

    // Non-blocking lightweight notice ONLY — NEVER blocks gameplay, NEVER forces APK/EXE re-download!
    if (!opts.silent) {
      showOtaCreamNotice({
        title: `✨ Đã có bản cập nhật mới v${remote.version}`,
        body: 'Đã có bản cập nhật mới — tải lại trang để áp dụng (không cần cài lại app).',
        actionLabel: '🔄 Tải lại ngay',
        onAction: () => reloadFn(),
        dismissible: true,
      });
    }

    return {
      ok: true,
      tier: 1,
      status: 'update_ready_nonblocking',
      clearRuntime,
      deletedCaches: cacheResult.deleted,
      preservedCaches: cacheResult.preserved,
      reloaded: false,
      shellVersion: shellInfo.shellVersion,
      downloadUrl: DEFAULT_FALLBACK_DOWNLOADS.web,
      remote,
    };
  } finally {
    _checking = false;
  }
}

export function getOtaStatus() {
  const meta = readOtaMeta();
  const shell = getShellInfo();
  return {
    version: _latestRemote?.version || meta?.version || '2.0.0',
    build: _latestRemote?.build || meta?.build || '',
    shellCache: _latestRemote?.shellCache || meta?.shellCache || 'dtdl-shell-v21',
    runtimeCache: _latestRemote?.runtimeCache || meta?.runtimeCache || 'dtdl-runtime-v12',
    minShellVersion: _latestRemote?.minShellVersion || meta?.minShellVersion || 2,
    shell,
    uiScale: getUiScale(),
    lastCheckedAt: _lastCheckedAt,
  };
}

export function initOtaUpdater(G) {
  _boundG = G;
  applyUiScale(getUiScale());

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof location !== 'undefined' && location.protocol.startsWith('http')) {
    navigator.serviceWorker.getRegistration('./sw.js')
      .then((reg) => { if (reg) _swRegistration = reg; })
      .catch(() => {});
  }

  // Silent startup sync: records freshly loaded live version with ZERO blocking popup
  setTimeout(() => {
    checkAndApplyOtaUpdate(_boundG, { startup: true, silent: true }).catch(() => {});
  }, 1200);

  // Mid-session background check every 10 minutes (cleans stale shell cache + gentle non-blocking toast)
  if (_otaTimer) clearInterval(_otaTimer);
  _otaTimer = setInterval(() => {
    checkAndApplyOtaUpdate(_boundG, { manual: false }).catch(() => {});
  }, OTA_CHECK_INTERVAL_MS);
}
