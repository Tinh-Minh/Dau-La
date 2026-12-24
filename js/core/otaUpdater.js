// 2-Tier OTA Hot-Updater + Shell Detector + UI Scale Manager for Đấu Tu Đại Lục
// - Tier 1 (99% updates): fetches version.json?t=<ts> (no-store), clears ONLY dtdl-shell-* caches
//   while PRESERVING dtdl-runtime-* (911 sprites) when runtimeCache is unchanged, sends SKIP_WAITING
//   to sw.js, and reloads once (protected by 60s sessionStorage anti-loop guard).
// - Tier 2 (rare native shell upgrades): when shellVersion < remote.minShellVersion, shows a
//   Cream-Gold WCAG modal with direct APK/EXE download links.
// - Also manages UI Scale (85%–115%) via CSS variable --ui-scale & safe Fullscreen toggle.

import { saveGameState } from './saveSystem.js';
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
    return { platform: 'web', shellVersion: 1, label: 'Web', isNativeShell: false };
  }
  const bridge = win.__DTDL_SHELL__;
  if (bridge && typeof bridge === 'object') {
    const platform = bridge.platform === 'android' || bridge.platform === 'desktop' ? bridge.platform : 'web';
    const shellVersion = Math.max(1, Number(bridge.shellVersion) || 1);
    const label = platform === 'android' ? `APK v${shellVersion}` : (platform === 'desktop' ? `EXE v${shellVersion}` : 'Web');
    return { platform, shellVersion, label, isNativeShell: platform !== 'web' };
  }

  const ua = String(win.navigator?.userAgent || '');
  const androidMatch = ua.match(/DTDL-AndroidShell\/(\d+)/i);
  if (androidMatch || win.Capacitor?.getPlatform?.() === 'android') {
    const v = androidMatch ? Math.max(1, parseInt(androidMatch[1], 10) || 1) : 1;
    return { platform: 'android', shellVersion: v, label: `APK v${v}`, isNativeShell: true };
  }
  if (/Electron/i.test(ua) || win.desktopUpdater) {
    return { platform: 'desktop', shellVersion: 1, label: 'EXE v1', isNativeShell: true };
  }
  return { platform: 'web', shellVersion: 1, label: 'Web', isNativeShell: false };
}

export function clampUiScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  // Accept either percentage (85..115) or ratio (0.85..1.15)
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
      minShellVersion: Number(meta.minShellVersion || 1),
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

function openDownloadUrlSafe(url) {
  if (typeof window === 'undefined' || !/^https:\/\//i.test(String(url || ''))) return;
  if (typeof window.__DTDL_SHELL__?.openExternalSafe === 'function') {
    window.__DTDL_SHELL__.openExternalSafe(url).catch(() => {});
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function removeOtaToast() {
  if (typeof document === 'undefined') return;
  document.getElementById('otaUpdateToast')?.remove();
}

export function showOtaCreamNotice({ title, body, actionLabel = null, onAction = null, dismissible = false } = {}) {
  if (typeof document === 'undefined') return null;
  removeOtaToast();

  const box = document.createElement('div');
  box.id = 'otaUpdateToast';
  box.setAttribute('role', 'status');
  box.style.cssText = [
    'position:fixed',
    'top:14px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2600',
    'max-width:min(92vw, 520px)',
    'padding:12px 16px',
    'border-radius:4px',
    'background:var(--popup-bg, linear-gradient(135deg, #FFFCE0 0%, #FFF7BC 42%, #FEF1A0 74%, #FFFBE2 100%))',
    'border:2px solid var(--popup-header-border, #A88032)',
    'box-shadow:0 10px 28px rgba(40, 22, 4, 0.42)',
    'color:var(--popup-text, #1D1409)',
    'font:600 13px/1.45 Tahoma, "Segoe UI", Arial, sans-serif',
    'display:flex',
    'flex-direction:column',
    'gap:8px',
  ].join(';');

  box.innerHTML = `
    <div style="font-family:'Times New Roman',Georgia,serif;font-size:15.5px;font-weight:700;color:var(--popup-title-accent, #7C1D12)">${escapeHtml(title || 'Cập nhật Đấu Tu Đại Lục')}</div>
    <div style="color:var(--popup-text, #1D1409);font-weight:500">${escapeHtml(body || '')}</div>
    ${(actionLabel || dismissible) ? `
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        ${actionLabel ? `<button type="button" id="otaActionBtn" style="padding:6px 14px;border-radius:4px;border:1.5px solid #5C2E06;background:#8A4B0E;color:#FFFFFF;font-weight:700;cursor:pointer">${escapeHtml(actionLabel)}</button>` : ''}
        ${dismissible ? `<button type="button" id="otaDismissBtn" style="padding:6px 12px;border-radius:4px;border:1.5px solid #8F6B29;background:#FFF9DC;color:#1D1409;font-weight:700;cursor:pointer">Đóng</button>` : ''}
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
  const sessionStore = opts.sessionStorageImpl || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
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

    const minShell = Math.max(1, Number(remote.minShellVersion || 1));
    // TIER 2: Native APK/EXE shell version is too old -> prompt shell upgrade
    if (shellInfo.isNativeShell && shellInfo.shellVersion < minShell) {
      const urls = { ...DEFAULT_FALLBACK_DOWNLOADS, ...(remote.downloadUrls || {}) };
      const dlUrl = shellInfo.platform === 'android' ? urls.apk : urls.exe;
      if (!opts.silent) {
        showOtaCreamNotice({
          title: `⚠️ Cần nâng cấp ứng dụng (${shellInfo.label} → v${minShell})`,
          body: `Phiên bản mới v${remote.version} yêu cầu vỏ ứng dụng tối thiểu v${minShell}. Dữ liệu nhân vật của bạn sẽ được giữ nguyên sau khi cài đè.`,
          actionLabel: shellInfo.platform === 'android' ? '⬇ Tải bản APK mới' : '⬇ Tải bản EXE mới',
          onAction: () => openDownloadUrlSafe(dlUrl),
          dismissible: true,
        });
      }
      return {
        ok: true,
        tier: 2,
        status: 'shell_upgrade_required',
        shellVersion: shellInfo.shellVersion,
        minShellVersion: minShell,
        downloadUrl: dlUrl,
        remote,
      };
    }

    const localMeta = readOtaMeta(localStore);
    // First visit on this device/browser -> baseline current version without unnecessary reload
    if (!localMeta) {
      writeOtaMeta(remote, localStore);
      return { ok: true, tier: 0, status: 'initialized', remote };
    }

    const versionChanged =
      String(remote.version) !== String(localMeta.version) ||
      Boolean(remote.build && localMeta.build && String(remote.build) !== String(localMeta.build));
    if (!versionChanged) {
      // Keep metadata fresh (e.g. if runtimeCache/build label updated cleanly)
      writeOtaMeta(remote, localStore);
      return { ok: true, tier: 0, status: 'up_to_date', remote };
    }

    // TIER 1: Hot-update game code while preserving 911-sprite runtime cache unless runtimeCache changed
    const clearRuntime = Boolean(
      remote.runtimeCache &&
      localMeta.runtimeCache &&
      String(remote.runtimeCache) !== String(localMeta.runtimeCache)
    );

    if (!opts.silent) {
      showOtaCreamNotice({
        title: `✨ Phát hiện phiên bản mới v${remote.version}`,
        body: clearRuntime
          ? 'Đang tải cập nhật mới (bao gồm tài nguyên đồ họa)...'
          : 'Đang tải cập nhật mới (giữ nguyên bộ đệm ảnh để tiết kiệm 4G)...',
      });
    }

    try {
      if (G && G.P && !opts.skipSave) await saveGameState(G);
    } catch { /* non-blocking save before reload */ }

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
    } catch { /* ignore SW errors on file:// or private browsing */ }

    writeOtaMeta(remote, localStore);

    const canReload = canTriggerAutoReload(sessionStore, nowMs);
    if (canReload) {
      markAutoReloadTriggered(sessionStore, nowMs);
      if (opts.immediateReload) {
        reloadFn();
      } else if (typeof setTimeout === 'function') {
        setTimeout(() => reloadFn(), 900);
      }
      return {
        ok: true,
        tier: 1,
        status: 'updating_and_reloading',
        clearRuntime,
        deletedCaches: cacheResult.deleted,
        preservedCaches: cacheResult.preserved,
        reloaded: true,
        remote,
      };
    }

    // Protected against reload loop within 60 seconds
    if (!opts.silent) {
      showOtaCreamNotice({
        title: `✨ Đã tải sẵn phiên bản v${remote.version}`,
        body: 'Bản cập nhật đã sẵn sàng. Nhấn Tải lại để áp dụng (đã bật chống tải lại liên tục).',
        actionLabel: '🔄 Tải lại ngay',
        onAction: () => reloadFn(),
        dismissible: true,
      });
    }
    return {
      ok: true,
      tier: 1,
      status: 'reload_guarded',
      clearRuntime,
      deletedCaches: cacheResult.deleted,
      preservedCaches: cacheResult.preserved,
      reloaded: false,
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
    version: _latestRemote?.version || meta?.version || '1.7.0',
    build: _latestRemote?.build || meta?.build || '',
    shellCache: _latestRemote?.shellCache || meta?.shellCache || 'dtdl-shell-v9',
    runtimeCache: _latestRemote?.runtimeCache || meta?.runtimeCache || 'dtdl-runtime-v7',
    minShellVersion: _latestRemote?.minShellVersion || meta?.minShellVersion || 1,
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

  // Initial check shortly after startup (silent if up-to-date or offline)
  setTimeout(() => {
    checkAndApplyOtaUpdate(_boundG, { manual: false }).catch(() => {});
  }, 1800);

  // Periodic background check every 10 minutes
  if (_otaTimer) clearInterval(_otaTimer);
  _otaTimer = setInterval(() => {
    checkAndApplyOtaUpdate(_boundG, { manual: false }).catch(() => {});
  }, OTA_CHECK_INTERVAL_MS);
}
