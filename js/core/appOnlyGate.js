// Strict APP_ONLY_MODE Web Gate for Đấu Tu Đại Lục
// Default policy: APP_ONLY_MODE = true (web browsers are strictly blocked from running game.html;
// ONLY authentic Desktop PC (.exe) and Android (.apk) App shells may launch the game!).

import { getShellInfo } from './otaUpdater.js';
import { DEFAULT_HERO_COVER_PATH } from '../config/promoMedia.js';
import { escapeHtml } from './sanitize.js';

export const DEFAULT_APP_ONLY_MODE = true;
const DEFAULT_EXE_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-windows.exe';
const DEFAULT_APK_URL = 'https://github.com/Tinh-Minh/Dau-La/releases/latest/download/dau-tu-dai-luc-mobile.apk';

export function isAuthorizedNativeAppShell(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  const proto = String(win.location?.protocol || '').toLowerCase();
  const host = String(win.location?.hostname || '').toLowerCase();
  if (proto === 'dtdl-ota:' || host === 'ota.dautudailuc.local') {
    return true;
  }
  const shell = getShellInfo(win);
  return Boolean(shell && shell.isNativeShell && (shell.platform === 'desktop' || shell.platform === 'android'));
}

export function evaluateAppOnlyGate({
  otaConfig = null,
  win = typeof window !== 'undefined' ? window : null,
  isLocalhostBypass = true,
} = {}) {
  const hasExplicitFlag = Boolean(
    otaConfig && (typeof otaConfig.appOnlyMode === 'boolean' || typeof otaConfig.APP_ONLY_MODE === 'boolean')
  );
  const appOnlyMode = hasExplicitFlag
    ? Boolean(otaConfig.appOnlyMode === true || otaConfig.APP_ONLY_MODE === true)
    : DEFAULT_APP_ONLY_MODE;

  const shell = getShellInfo(win);
  const host = String(win?.location?.hostname || '').toLowerCase();
  const search = String(win?.location?.search || '');
  const forceSimulateProdWeb = /(?:^|[?&])simulateProdWeb=1(?:&|$)/.test(search);
  const isLocal = !forceSimulateProdWeb && isLocalhostBypass && (host === 'localhost' || host === '127.0.0.1' || host === '::1');
  const downloadPageUrl = String(otaConfig?.downloadPageUrl || './index.html');

  if (!appOnlyMode) {
    return { allowed: true, reason: 'app_only_disabled', shell, downloadPageUrl };
  }
  if (isAuthorizedNativeAppShell(win)) {
    return { allowed: true, reason: 'native_shell_allowed', shell, downloadPageUrl };
  }
  if (isLocal) {
    return { allowed: true, reason: 'localhost_dev_bypass', shell, downloadPageUrl };
  }
  return {
    allowed: false,
    reason: 'web_browser_gated_to_app_download',
    shell,
    downloadPageUrl,
    downloadUrls: {
      windowsExe: otaConfig?.downloadUrls?.windowsExe || DEFAULT_EXE_URL,
      androidApk: otaConfig?.downloadUrls?.androidApk || DEFAULT_APK_URL,
    },
  };
}

export function renderAppOnlyBlockedScreen(
  verdict,
  doc = typeof document !== 'undefined' ? document : null,
) {
  if (!doc || !doc.body) return null;
  const existing = doc.getElementById('appOnlyBlockedOverlay');
  if (existing) existing.remove();

  const wrap = doc.getElementById('wrap');
  if (wrap) wrap.style.display = 'none';

  const exeUrl = escapeHtml(verdict?.downloadUrls?.windowsExe || DEFAULT_EXE_URL);
  const apkUrl = escapeHtml(verdict?.downloadUrls?.androidApk || DEFAULT_APK_URL);
  const landingUrl = escapeHtml(verdict?.downloadPageUrl || './index.html');

  const el = doc.createElement('div');
  el.id = 'appOnlyBlockedOverlay';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  el.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:20px',
    'background:#0b0806',
    'color:#fdf6e3',
    'font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
  ].join(';');

  el.innerHTML = `
    <div style="position:absolute;inset:-24px;background:url('./${DEFAULT_HERO_COVER_PATH}') center/cover no-repeat;filter:blur(8px) brightness(0.42);transform:scale(1.06);pointer-events:none;"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(circle at center, rgba(14,10,6,0.45) 0%, rgba(8,5,3,0.92) 100%);pointer-events:none;"></div>
    <div style="position:relative;z-index:2;max-width:520px;width:94%;padding:28px 26px;border-radius:16px;border:2px solid #d4a64a;background:rgba(18,13,9,0.88);backdrop-filter:blur(12px);box-shadow:0 24px 64px rgba(0,0,0,0.75);text-align:center;">
      <div style="display:inline-block;padding:4px 12px;border-radius:999px;border:1px solid rgba(212,166,74,0.5);background:rgba(212,166,74,0.14);color:#ffe293;font-size:12px;font-weight:800;margin-bottom:12px;">
        🔒 CHỈ HỖ TRỢ ỨNG DỤNG CHÍNH THỨC
      </div>
      <h1 style="margin:0 0 10px;font-family:'Times New Roman',Georgia,serif;font-size:26px;font-weight:900;color:#ffe59c;">Đấu Tu Đại Lục Không Chạy Trên Trình Duyệt Web</h1>
      <p style="margin:0 0 18px;font-size:14.5px;line-height:1.6;color:#f3e6c8;">
        Để bảo đảm hiệu năng ổn định và cô lập dữ liệu tuyệt đối cho từng ứng dụng, trò chơi chỉ cho phép khởi chạy bằng ứng dụng độc lập trên <b>PC Windows (.exe)</b> hoặc <b>Android (.apk)</b>.
      </p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:14px;">
        <a href="${exeUrl}" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:800;font-size:14px;color:#1d1204;background:linear-gradient(180deg,#ffe08a,#c98a20);border:1.5px solid #fff0b8;">💻 Tải Bản PC (.exe)</a>
        <a href="${apkUrl}" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:800;font-size:14px;color:#031f16;background:linear-gradient(180deg,#6ee7b7,#10b981);border:1.5px solid #a7f3d0;">📱 Tải Bản Android (.apk)</a>
      </div>
      <a href="${landingUrl}" style="color:#fde68a;font-size:13px;font-weight:700;text-decoration:underline;">Về Trang Giới Thiệu &amp; Tải Ứng Dụng Chính Thức →</a>
    </div>
  `;

  doc.body.appendChild(el);
  return el;
}

export async function enforceAppOnlyGateIfConfigured({
  configUrl = './config/ota-config.json',
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  autoRedirect = true,
} = {}) {
  if (!win) return { allowed: true, reason: 'no_browser_env' };
  let cfg = null;
  if (fetchImpl) {
    try {
      const res = await fetchImpl(`${configUrl}?t=${Date.now()}`, { cache: 'no-store' });
      if (res && res.ok) cfg = await res.json();
    } catch { /* fall through to DEFAULT_APP_ONLY_MODE = true! */ }
  }
  const verdict = evaluateAppOnlyGate({ otaConfig: cfg, win });
  if (!verdict.allowed) {
    renderAppOnlyBlockedScreen(verdict, doc);
    const isSimulated = /(?:^|[?&])simulateProdWeb=1(?:&|$)/.test(String(win.location?.search || ''));
    if (autoRedirect && !isSimulated && win.location && typeof win.location.replace === 'function') {
      win.location.replace(verdict.downloadPageUrl || './index.html');
    }
  }
  return verdict;
}
