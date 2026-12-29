// Optional APP_ONLY_MODE Web Gate for Đấu Tu Đại Lục
// When `appOnlyMode: true` in config/ota-config.json:
//   - Native Desktop (.exe) and Mobile (.apk) shells pass straight into game.html.
//   - Regular web browsers are redirected/gated to the Official App Download Page (index.html).
// When `appOnlyMode: false` (default), both Web and Native Shells can launch game.html normally.

import { getShellInfo } from './otaUpdater.js';

export function evaluateAppOnlyGate({
  otaConfig = null,
  win = typeof window !== 'undefined' ? window : null,
  isLocalhostBypass = true,
} = {}) {
  const appOnlyMode = Boolean(otaConfig && (otaConfig.appOnlyMode === true || otaConfig.APP_ONLY_MODE === true));
  const shell = getShellInfo(win);
  const host = String(win?.location?.hostname || '').toLowerCase();
  const isLocal = isLocalhostBypass && (host === 'localhost' || host === '127.0.0.1' || host === '::1');
  const downloadPageUrl = String(otaConfig?.downloadPageUrl || './index.html');

  if (!appOnlyMode) {
    return { allowed: true, reason: 'app_only_disabled', shell, downloadPageUrl };
  }
  if (shell.isNativeShell) {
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
  };
}

export async function enforceAppOnlyGateIfConfigured({
  configUrl = './config/ota-config.json',
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  win = typeof window !== 'undefined' ? window : null,
} = {}) {
  if (!fetchImpl || !win) return { allowed: true, reason: 'no_browser_env' };
  try {
    const res = await fetchImpl(`${configUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res || !res.ok) return { allowed: true, reason: 'config_unavailable' };
    const cfg = await res.json();
    const verdict = evaluateAppOnlyGate({ otaConfig: cfg, win });
    if (!verdict.allowed && win.location) {
      win.location.replace(verdict.downloadPageUrl);
    }
    return verdict;
  } catch {
    return { allowed: true, reason: 'config_fetch_error' };
  }
}
