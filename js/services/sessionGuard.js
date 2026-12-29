// HSO-Style Session Guard & Anti-"Ghost Offline" Isolation Engine for Đấu Tu Đại Lục
// Architectural Invariants:
//   1. Per-Tab / Per-Window Token Isolation (`activeSessionStore`):
//      active_auth_token, active_account_id, active_session_id live strictly in RAM + sessionStorage
//      (NEVER read from shared localStorage on API calls). localStorage holds ONLY a non-auth username hint
//      and cross-tab login sentinel so another tab can NEVER hijack or overwrite the running tab's token.
//   2. Mandatory `expected_account_id` Cross-Save Guard:
//      Every save path verifies currentLoadedAccountId === activeSession.accountId before sending any payload.
//      Even a 1-character mismatch IMMEDIATELY aborts the save, logs a warning, and locks auto-save.
//   3. Continuous HSO Monitor (3 simultaneous signals):
//      - window offline / online
//      - document visibilitychange ('visible') -> immediate check_game_session + Realtime reconnect in 1-2s if needed
//      - periodic session heartbeat
//   4. Zero "Ghost Offline" Play:
//      On SESSION_DISPLACED or NETWORK_LOST -> IMMEDIATELY sets G.pause = true, locks all movement/combat inputs,
//      locks all auto-save timers, and shows a full-screen Vietnamese blocking overlay over blurred hero cover art.

import { DEFAULT_HERO_COVER_PATH } from '../config/promoMedia.js';
import { escapeHtml } from '../core/sanitize.js';

export const SESSION_STORAGE_KEYS = Object.freeze({
  AUTH_TOKEN: 'dtdl_active_auth_token',
  ACCOUNT_ID: 'dtdl_active_account_id',
  SESSION_ID: 'dtdl_active_session_id',
  USERNAME: 'dtdl_active_username',
  TAB_ID: 'dtdl_active_tab_id',
});

export const LOCAL_HINT_KEYS = Object.freeze({
  LAST_USERNAME: 'dtdl_last_username_hint_v1',
  CROSS_TAB_NOTICE: 'dtdl_cross_tab_login_notice_v1',
});

const FORBIDDEN_SHARED_AUTH_KEYS = new Set([
  'dtdl_session_v1',
  'dtdl_cloud_token_v1',
  'dtdl_cloud_token_owner_v1',
  'dtdl_active_auth_token',
  'dtdl_active_account_id',
]);

function makeTabId() {
  try {
    if (typeof window !== 'undefined' && window.__DTDL_SHELL__?.instanceId) {
      return String(window.__DTDL_SHELL__.instanceId);
    }
  } catch { /* ignore */ }
  return `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isIsolatedNativeAppInstance() {
  try {
    if (typeof window !== 'undefined' && window.__DTDL_SHELL__) {
      const s = window.__DTDL_SHELL__;
      if (s.isolatedPartition === true || s.isolatedApp === true || s.platform === 'desktop' || s.platform === 'android') {
        return true;
      }
    }
  } catch { /* ignore */ }
  return false;
}

function getDefaultSessionStorage() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function getDefaultLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

// Authoritative per-window RAM snapshot (source of truth; mirrored to per-tab sessionStorage)
const _ramSession = {
  authToken: '',
  accountId: '',
  sessionId: '',
  username: '',
  tabId: makeTabId(),
  boundAt: 0,
};

const _guardState = {
  locked: false,
  autoSaveLocked: false,
  lockReason: null, // 'SESSION_DISPLACED' | 'NETWORK_LOST' | 'ACCOUNT_MISMATCH' | null
  lockMessage: '',
  monitoring: false,
  heartbeatTimer: null,
  realtimeReconnectTimer: null,
  reconnectDeadlineTimer: null,
  windowFocused: true,
  lastVerifyAt: 0,
  lastMismatchLog: null,
  boundGameRef: null,
  keyBlocker: null,
  listenersAttached: false,
  boundListeners: null,
  shellFocusUnsub: null,
};

export const RECONNECT_DEADLINE_MS = 5000;
const UNHEALTHY_REALTIME_STATES = new Set(['CLOSED', 'TIMED_OUT', 'CHANNEL_ERROR']);

let _hooks = {
  checkSession: null,           // async (sessionId) => { ok, valid, status, code, error, message }
  getRealtimeStatus: null,      // () => 'JOINED' | 'CONNECTING' | 'CLOSED' | 'TIMED_OUT' | 'CHANNEL_ERROR'
  isRealtimeConnected: null,    // () => boolean
  reconnectRealtime: null,      // (G) => void
  stopRealtime: null,           // () => void
  lockAutoSave: null,           // (reason) => void
  onReturnToLogin: null,        // (G) => void
  onReconnected: null,          // (G) => void
  onSessionDisplaced: null,     // (G, msg) => void
};

export function configureSessionGuardHooks(hooks = {}) {
  _hooks = { ..._hooks, ...hooks };
}

// ============================================================================
// 1. PER-TAB / PER-WINDOW ISOLATED SESSION STORE (`activeSessionStore`)
// ============================================================================
export const activeSessionStore = {
  getTabId() {
    return _ramSession.tabId;
  },

  setActiveSession({
    authToken = '',
    accountId = '',
    sessionId = '',
    username = '',
    sessionStorageImpl = getDefaultSessionStorage(),
    localStorageImpl = getDefaultLocalStorage(),
    broadcastNotice = true,
  } = {}) {
    const cleanToken = String(authToken || '').trim();
    const cleanAccountId = String(accountId || '').trim();
    const cleanSessionId = String(sessionId || '').trim();
    const cleanUsername = String(username || '').trim();

    _ramSession.authToken = cleanToken;
    _ramSession.accountId = cleanAccountId;
    _ramSession.sessionId = cleanSessionId;
    _ramSession.username = cleanUsername;
    _ramSession.boundAt = Date.now();

    // Persist strictly into per-tab/per-window sessionStorage (NEVER shared localStorage!)
    try {
      if (sessionStorageImpl) {
        if (cleanToken) sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.AUTH_TOKEN, cleanToken);
        else sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.AUTH_TOKEN);

        if (cleanAccountId) sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.ACCOUNT_ID, cleanAccountId);
        else sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.ACCOUNT_ID);

        if (cleanSessionId) sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.SESSION_ID, cleanSessionId);
        else sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.SESSION_ID);

        if (cleanUsername) sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.USERNAME, cleanUsername);
        else sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.USERNAME);

        sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.TAB_ID, _ramSession.tabId);
      }
    } catch { /* ignore storage quota/privacy errors; RAM snapshot remains authoritative */ }

    // In isolated native App instances (each App has its own partition & process), NEVER write
    // cross-window notices or username hints into shared localStorage!
    if (!isIsolatedNativeAppInstance()) {
      try {
        if (localStorageImpl && cleanUsername) {
          localStorageImpl.setItem(LOCAL_HINT_KEYS.LAST_USERNAME, cleanUsername);
        }
        if (localStorageImpl && broadcastNotice && cleanAccountId) {
          localStorageImpl.setItem(LOCAL_HINT_KEYS.CROSS_TAB_NOTICE, JSON.stringify({
            accountId: cleanAccountId,
            tabId: _ramSession.tabId,
            ts: Date.now(),
          }));
        }
      } catch { /* ignore */ }
    }

    return this.getActiveSession({ sessionStorageImpl });
  },

  updateSessionId(sessionId, { sessionStorageImpl = getDefaultSessionStorage() } = {}) {
    const clean = String(sessionId || '').trim();
    _ramSession.sessionId = clean;
    try {
      if (sessionStorageImpl) {
        if (clean) sessionStorageImpl.setItem(SESSION_STORAGE_KEYS.SESSION_ID, clean);
        else sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.SESSION_ID);
      }
    } catch { /* ignore */ }
    return clean;
  },

  /**
   * Returns active session strictly from RAM (or per-tab sessionStorage fallback).
   * NEVER reads auth token or accountId from shared localStorage!
   */
  getActiveSession({ sessionStorageImpl = getDefaultSessionStorage() } = {}) {
    let authToken = _ramSession.authToken;
    let accountId = _ramSession.accountId;
    let sessionId = _ramSession.sessionId;
    let username = _ramSession.username;

    if (!authToken && sessionStorageImpl) {
      try {
        authToken = String(sessionStorageImpl.getItem(SESSION_STORAGE_KEYS.AUTH_TOKEN) || '').trim();
        accountId = accountId || String(sessionStorageImpl.getItem(SESSION_STORAGE_KEYS.ACCOUNT_ID) || '').trim();
        sessionId = sessionId || String(sessionStorageImpl.getItem(SESSION_STORAGE_KEYS.SESSION_ID) || '').trim();
        username = username || String(sessionStorageImpl.getItem(SESSION_STORAGE_KEYS.USERNAME) || '').trim();
        if (authToken) {
          _ramSession.authToken = authToken;
          _ramSession.accountId = accountId;
          _ramSession.sessionId = sessionId;
          _ramSession.username = username;
        }
      } catch { /* ignore */ }
    }

    return {
      authToken,
      accountId,
      sessionId,
      username,
      tabId: _ramSession.tabId,
      boundAt: _ramSession.boundAt,
    };
  },

  clearActiveSession({ sessionStorageImpl = getDefaultSessionStorage() } = {}) {
    _ramSession.authToken = '';
    _ramSession.accountId = '';
    _ramSession.sessionId = '';
    _ramSession.username = '';
    _ramSession.boundAt = 0;
    try {
      if (sessionStorageImpl) {
        sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.AUTH_TOKEN);
        sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.ACCOUNT_ID);
        sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.SESSION_ID);
        sessionStorageImpl.removeItem(SESSION_STORAGE_KEYS.USERNAME);
      }
    } catch { /* ignore */ }
  },

  getLastUsernameHint({ localStorageImpl = getDefaultLocalStorage() } = {}) {
    try {
      return String(localStorageImpl?.getItem?.(LOCAL_HINT_KEYS.LAST_USERNAME) || '').trim();
    } catch {
      return '';
    }
  },
};

// ============================================================================
// 2. MANDATORY `expected_account_id` CROSS-SAVE GUARD
// ============================================================================
export function assertExpectedAccountForSave({
  currentLoadedAccountId,
  expectedAccountId = null,
  activeAccountId = null,
  payloadUserId = null,
  source = 'save',
  enforceLock = true,
  G = _guardState.boundGameRef,
} = {}) {
  const active = activeAccountId != null
    ? String(activeAccountId || '').trim()
    : activeSessionStore.getActiveSession().accountId;
  const loaded = String(currentLoadedAccountId || '').trim();
  const expected = String(expectedAccountId || loaded || '').trim();
  const payloadUid = String(payloadUserId || '').trim();

  if (_guardState.autoSaveLocked) {
    return {
      ok: false,
      aborted: true,
      code: 'AUTOSAVE_LOCKED',
      source,
      error: 'Tự động lưu đã bị khóa do phiên không hợp lệ hoặc mất kết nối.',
    };
  }

  // If no active cloud session is bound (e.g. isolated unit test with mock transport), validate loaded vs expected vs payloadUid
  if (!active) {
    if (loaded && expected && loaded !== expected) {
      return abortCrossAccountSave({ loaded, expected, active, payloadUid, source, enforceLock, G });
    }
    if (loaded && payloadUid && loaded !== payloadUid) {
      return abortCrossAccountSave({ loaded, expected, active, payloadUid, source, enforceLock, G });
    }
    return { ok: true, accountId: loaded || expected || payloadUid || '' };
  }

  if (
    !loaded ||
    loaded !== active ||
    (expected && expected !== active) ||
    (payloadUid && payloadUid !== active)
  ) {
    return abortCrossAccountSave({ loaded, expected, active, payloadUid, source, enforceLock, G });
  }

  return { ok: true, accountId: active };
}

function abortCrossAccountSave({ loaded, expected, active, payloadUid, source, enforceLock, G }) {
  const detail = `[SessionGuard] CHẶN LƯU CHÉO TÀI KHOẢN (${source}): loaded="${loaded}", expected="${expected}", active="${active}", payload="${payloadUid}"`;
  _guardState.lastMismatchLog = {
    ts: Date.now(),
    source,
    loaded,
    expected,
    active,
    payloadUid,
    detail,
  };
  try { console.warn(detail); } catch { /* ignore */ }

  if (enforceLock) {
    _guardState.autoSaveLocked = true;
    try { _hooks.lockAutoSave?.('ACCOUNT_MISMATCH'); } catch { /* ignore */ }
    if (G && G.P) {
      enforceHsoDisconnectLock(
        G,
        'SESSION_DISPLACED',
        'Phát hiện xung đột tài khoản giữa các cửa sổ. Hệ thống đã hủy lệnh lưu và khóa phiên để bảo vệ dữ liệu nhân vật.',
      );
    }
  }

  return {
    ok: false,
    aborted: true,
    code: 'ACCOUNT_MISMATCH_SAVE_ABORTED',
    source,
    loadedAccountId: loaded,
    expectedAccountId: expected,
    activeAccountId: active,
    error: 'Phát hiện lệch tài khoản khi lưu dữ liệu. Lệnh lưu đã bị hủy để bảo vệ nhân vật.',
  };
}

// ============================================================================
// 3. CROSS-TAB `storage` EVENT GUARD (Protects Running Tab from Foreign Logins)
// ============================================================================
export function handleCrossTabStorageEvent(ev, { G = _guardState.boundGameRef, sessionStorageImpl = getDefaultSessionStorage() } = {}) {
  if (!ev || !ev.key) return { ignored: true };
  const active = activeSessionStore.getActiveSession({ sessionStorageImpl });
  if (!active.accountId && !active.authToken) return { ignored: true, noActiveSession: true };

  // Never allow any localStorage mutation to alter this tab's active_auth_token!
  if (ev.key === LOCAL_HINT_KEYS.CROSS_TAB_NOTICE && ev.newValue) {
    try {
      const parsed = JSON.parse(ev.newValue);
      if (parsed && parsed.tabId && parsed.tabId !== active.tabId) {
        const otherAccountId = String(parsed.accountId || '').trim();
        if (otherAccountId && otherAccountId === active.accountId) {
          // Same account logged in from another tab/window -> instant HSO SESSION_DISPLACED lock!
          enforceHsoDisconnectLock(
            G,
            'SESSION_DISPLACED',
            'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.',
          );
          return { action: 'locked_same_account_other_tab', preservedAccountId: active.accountId };
        }
        // Different account logged in on another tab -> warn & verify without altering this tab's token
        try {
          console.warn(`[SessionGuard] Phát hiện tab khác (${parsed.tabId}) đăng nhập tài khoản "${otherAccountId}". Giữ nguyên phiên độc lập "${active.accountId}" của tab này.`);
        } catch { /* ignore */ }
        return {
          action: 'isolated_different_account',
          preservedAccountId: active.accountId,
          preservedAuthToken: active.authToken,
          otherAccountId,
        };
      }
    } catch { /* ignore malformed notice */ }
  }

  if (FORBIDDEN_SHARED_AUTH_KEYS.has(ev.key)) {
    try {
      console.warn(`[SessionGuard] Chặn ghi đè chéo từ localStorage.${ev.key}; phiên tab hiện tại giữ nguyên token độc lập.`);
    } catch { /* ignore */ }
    return {
      action: 'blocked_shared_localstorage_hijack',
      preservedAccountId: active.accountId,
      preservedAuthToken: active.authToken,
    };
  }

  return { ignored: true };
}

// ============================================================================
// 4. HSO INSTANT FREEZE, INPUT LOCKDOWN & BLOCKING OVERLAY (ZERO GHOST OFFLINE!)
// ============================================================================
export function clearHsoOverlay(doc = typeof document !== 'undefined' ? document : null) {
  if (typeof window !== 'undefined' && _guardState.keyBlocker) {
    window.removeEventListener('keydown', _guardState.keyBlocker, true);
    window.removeEventListener('keyup', _guardState.keyBlocker, true);
    window.removeEventListener('keypress', _guardState.keyBlocker, true);
    _guardState.keyBlocker = null;
  }
  const el = doc?.getElementById?.('hsoSessionGuardOverlay');
  if (el) el.remove();
}

export function mountHsoBlockingOverlay({
  reason = 'NETWORK_LOST',
  message = '',
  statusText = '',
  G = _guardState.boundGameRef,
  doc = typeof document !== 'undefined' ? document : null,
  onRetry = null,
  onRelogin = null,
} = {}) {
  if (!doc || !doc.body) return null;
  const existing = doc.getElementById('hsoSessionGuardOverlay');
  if (existing) existing.remove();

  const isDisplaced = reason === 'SESSION_DISPLACED' || reason === 'ACCOUNT_MISMATCH';
  const title = isDisplaced
    ? '⚠️ Tài Khoản Đã Đăng Nhập Ở Thiết Bị Khác'
    : '📡 Mất Kết Nối Máy Chủ';
  const defaultBody = isDisplaced
    ? 'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.'
    : 'Mất kết nối máy chủ. Đang thử kết nối lại...';
  const bodyMsg = message || defaultBody;

  const overlay = doc.createElement('div');
  overlay.id = 'hsoSessionGuardOverlay';
  overlay.dataset.reason = String(reason);
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:18px',
    'background:#0c0907',
    'overflow:hidden',
  ].join(';');

  const coverUrl = `./${DEFAULT_HERO_COVER_PATH}`;
  overlay.innerHTML = `
    <div style="position:absolute;inset:-24px;background:url('${coverUrl}') center/cover no-repeat;filter:blur(10px) brightness(0.42);transform:scale(1.06);pointer-events:none;"></div>
    <div style="position:absolute;inset:0;background:radial-gradient(circle at center, rgba(16,12,8,0.45) 0%, rgba(10,7,4,0.88) 100%);pointer-events:none;"></div>
    <div style="position:relative;z-index:2;max-width:480px;width:94%;padding:26px 26px 22px;border-radius:14px;border:2px solid #d4a64a;background:rgba(20,15,10,0.88);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 22px 60px rgba(0,0,0,0.72);color:#fdf6e3;text-align:center;">
      <div style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;border:1px solid rgba(212,166,74,0.45);background:rgba(212,166,74,0.12);color:#f7d788;font-size:12px;font-weight:700;letter-spacing:0.4px;margin-bottom:12px;">
        BẢO VỆ PHIÊN TRỰC TUYẾN · ĐẤU TU ĐẠI LỤC
      </div>
      <h2 style="margin:0 0 12px;font-family:'Times New Roman',Georgia,serif;font-size:22px;font-weight:800;color:#ffd875;line-height:1.3;">${escapeHtml(title)}</h2>
      <p id="hsoGuardMessage" style="margin:0 0 12px;font-size:14.5px;line-height:1.6;color:#f5ebd4;font-weight:500;">${escapeHtml(bodyMsg)}</p>
      ${statusText ? `<div id="hsoGuardStatus" style="margin:0 0 16px;font-size:12.5px;color:#e5c882;font-weight:600;">${escapeHtml(statusText)}</div>` : '<div id="hsoGuardStatus" style="margin:0 0 16px;font-size:12.5px;color:#e5c882;font-weight:600;"></div>'}
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${isDisplaced
          ? `<button type="button" id="hsoReloginBtn" style="padding:11px 22px;border-radius:8px;border:1.5px solid #f6d57a;background:linear-gradient(180deg,#d89b2b 0%,#9b6210 100%);color:#1b1104;font-size:14px;font-weight:800;cursor:pointer;min-width:170px;">Đăng Nhập Lại</button>`
          : `<button type="button" id="hsoRetryBtn" style="padding:11px 18px;border-radius:8px;border:1.5px solid #67e8f9;background:linear-gradient(180deg,#0e7490 0%,#155e75 100%);color:#f0fdfa;font-size:14px;font-weight:800;cursor:pointer;">Thử Kết Nối Lại</button>
             <button type="button" id="hsoReloginBtn" style="padding:11px 18px;border-radius:8px;border:1.5px solid #d4a64a;background:rgba(44,32,16,0.92);color:#fde68a;font-size:14px;font-weight:700;cursor:pointer;">Về Màn Hình Đăng Nhập</button>`}
      </div>
    </div>
  `;

  overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
  overlay.addEventListener('pointerup', (e) => e.stopPropagation());
  overlay.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  overlay.addEventListener('click', (e) => e.stopPropagation());

  doc.body.appendChild(overlay);

  const reloginBtn = overlay.querySelector('#hsoReloginBtn');
  if (reloginBtn) {
    reloginBtn.onclick = () => {
      clearHsoOverlay(doc);
      if (typeof onRelogin === 'function') onRelogin(G);
      else if (typeof _hooks.onReturnToLogin === 'function') _hooks.onReturnToLogin(G);
      else if (G && typeof G.forceReturnToLogin === 'function') G.forceReturnToLogin();
      else if (typeof location !== 'undefined') location.reload();
    };
  }
  const retryBtn = overlay.querySelector('#hsoRetryBtn');
  if (retryBtn) {
    retryBtn.onclick = () => {
      if (typeof onRetry === 'function') onRetry(G);
      else attemptHsoReconnect(G);
    };
  }

  return overlay;
}

export function enforceHsoDisconnectLock(
  G,
  reason = 'NETWORK_LOST',
  message = '',
  { doc = typeof document !== 'undefined' ? document : null, mountOverlay = true } = {},
) {
  const normalizedReason = reason === 'SESSION_REPLACED' ? 'SESSION_DISPLACED' : String(reason || 'NETWORK_LOST');
  // SESSION_DISPLACED always takes absolute priority over NETWORK_LOST
  if (_guardState.locked && _guardState.lockReason === 'SESSION_DISPLACED' && normalizedReason !== 'SESSION_DISPLACED') {
    return getSessionGuardState();
  }

  _guardState.locked = true;
  _guardState.autoSaveLocked = true;
  _guardState.lockReason = normalizedReason;
  _guardState.lockMessage = message || (
    normalizedReason === 'SESSION_DISPLACED'
      ? 'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.'
      : 'Mất kết nối máy chủ. Đang thử kết nối lại...'
  );

  if (_guardState.realtimeReconnectTimer) {
    clearTimeout(_guardState.realtimeReconnectTimer);
    _guardState.realtimeReconnectTimer = null;
  }
  if (_guardState.reconnectDeadlineTimer) {
    clearTimeout(_guardState.reconnectDeadlineTimer);
    _guardState.reconnectDeadlineTimer = null;
  }

  // Hard-freeze gameplay state: G.pause = true, wipe live inputs, block movement & combat!
  if (G) {
    G.pause = true;
    G.networkFrozen = true;
    G.networkFreezeReason = normalizedReason === 'SESSION_DISPLACED' ? 'session_replaced' : 'offline';
    G.sessionGuardLocked = true;
    if (normalizedReason === 'SESSION_DISPLACED') {
      G.gamePausedForSessionKick = true;
    }
    if (G.input) {
      if (G.input.keys) {
        for (const k of Object.keys(G.input.keys)) G.input.keys[k] = 0;
      }
      if (G.input.btn) {
        for (const k of Object.keys(G.input.btn)) G.input.btn[k] = 0;
      }
      G.input.mx = 0;
      G.input.my = 0;
      G.input.down = false;
    }
    if (G.P) {
      G.P.vx = 0;
      G.P.vy = 0;
      G.P.autoCombat = false;
    }
  }

  try { _hooks.lockAutoSave?.(normalizedReason); } catch { /* ignore */ }
  try { _hooks.stopRealtime?.(); } catch { /* ignore */ }

  if (normalizedReason === 'SESSION_DISPLACED') {
    activeSessionStore.clearActiveSession();
    try { _hooks.onSessionDisplaced?.(G, _guardState.lockMessage); } catch { /* ignore */ }
  }

  if (typeof window !== 'undefined') {
    window.__DTDL_SESSION_KICKED__ = normalizedReason === 'SESSION_DISPLACED';
    if (!_guardState.keyBlocker) {
      _guardState.keyBlocker = (ev) => {
        if (!_guardState.locked) return;
        const id = ev.target && ev.target.id;
        if ((id === 'hsoReloginBtn' || id === 'hsoRetryBtn') && (ev.key === 'Enter' || ev.key === ' ')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
      };
      window.addEventListener('keydown', _guardState.keyBlocker, true);
      window.addEventListener('keyup', _guardState.keyBlocker, true);
      window.addEventListener('keypress', _guardState.keyBlocker, true);
    }
  }

  if (mountOverlay && doc) {
    mountHsoBlockingOverlay({
      reason: normalizedReason,
      message: _guardState.lockMessage,
      G,
      doc,
    });
  }

  return getSessionGuardState();
}

export function unlockHsoDisconnectLock(G, { doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (_guardState.lockReason === 'SESSION_DISPLACED') {
    return false; // Displaced session can NEVER resume without a fresh login!
  }
  _guardState.locked = false;
  _guardState.autoSaveLocked = false;
  _guardState.lockReason = null;
  _guardState.lockMessage = '';
  clearHsoOverlay(doc);
  if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
  if (G) {
    G.pause = false;
    G.networkFrozen = false;
    G.networkFreezeReason = null;
    G.sessionGuardLocked = false;
  }
  try { _hooks.onReconnected?.(G); } catch { /* ignore */ }
  return true;
}

export async function attemptHsoReconnect(G = _guardState.boundGameRef, { doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (_guardState.lockReason === 'SESSION_DISPLACED') {
    return { ok: false, code: 'SESSION_DISPLACED' };
  }
  const statusEl = doc?.getElementById?.('hsoGuardStatus');
  if (statusEl) statusEl.textContent = 'Đang xác thực lại phiên máy chủ...';

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    if (statusEl) statusEl.textContent = 'Thiết bị chưa có kết nối Internet. Vui lòng bật mạng rồi thử lại.';
    return { ok: false, code: 'NETWORK_LOST' };
  }

  const active = activeSessionStore.getActiveSession();
  if (!active.sessionId || typeof _hooks.checkSession !== 'function') {
    if (statusEl) statusEl.textContent = 'Không tìm thấy phiên hợp lệ. Vui lòng đăng nhập lại.';
    return { ok: false, code: 'NO_SESSION' };
  }

  try {
    const res = await _hooks.checkSession(active.sessionId);
    if (res && (res.code === 'SESSION_REPLACED' || res.error === 'SESSION_REPLACED' || res.code === 'SESSION_DISPLACED')) {
      enforceHsoDisconnectLock(
        G,
        'SESSION_DISPLACED',
        'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.',
        { doc },
      );
      return { ok: false, code: 'SESSION_DISPLACED' };
    }
    if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
      unlockHsoDisconnectLock(G, { doc });
      if (typeof _hooks.reconnectRealtime === 'function') {
        try { _hooks.reconnectRealtime(G); } catch { /* ignore */ }
      }
      return { ok: true, reconnected: true };
    }
    if (statusEl) statusEl.textContent = 'Máy chủ chưa phản hồi. Hãy bấm "Thử Kết Nối Lại" sau vài giây.';
    return { ok: false, code: res?.code || 'RECONNECT_FAILED' };
  } catch {
    if (statusEl) statusEl.textContent = 'Mất kết nối máy chủ. Kiểm tra đường truyền rồi bấm "Thử Kết Nối Lại".';
    return { ok: false, code: 'NETWORK_LOST' };
  }
}

// ============================================================================
// 5. CONTINUOUS HSO MONITOR (offline/online + visibilitychange + heartbeat)
// ============================================================================
function isRealtimeCurrentlyHealthy() {
  if (typeof _hooks.getRealtimeStatus === 'function') {
    const st = String(_hooks.getRealtimeStatus() || '').toUpperCase();
    if (UNHEALTHY_REALTIME_STATES.has(st)) return false;
    if (st === 'JOINED' || st === 'SUBSCRIBED') return true;
  }
  if (typeof _hooks.isRealtimeConnected === 'function') {
    return Boolean(_hooks.isRealtimeConnected());
  }
  return true;
}

export async function verifySessionOnVisibilityReturn(
  G = _guardState.boundGameRef,
  {
    realtimeReconnectDelayMs = 1200,
    reconnectDeadlineMs = RECONNECT_DEADLINE_MS,
    doc = typeof document !== 'undefined' ? document : null,
  } = {},
) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { skipped: true };
  if (_guardState.lockReason === 'SESSION_DISPLACED') return { ok: false, code: 'SESSION_DISPLACED' };

  const active = activeSessionStore.getActiveSession();
  if (!active.sessionId) return { skipped: true, noSession: true };

  // Check loaded character account vs active session account first (allow NETWORK_LOST recovery when accounts match!)
  const loadedId = String(G.loadedAccountId || G.user.id || '').trim();
  if (active.accountId && loadedId !== active.accountId) {
    return abortCrossAccountSave({
      loaded: loadedId,
      expected: loadedId,
      active: active.accountId,
      payloadUid: loadedId,
      source: 'visibility_return',
      enforceLock: true,
      G,
    });
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    enforceHsoDisconnectLock(G, 'NETWORK_LOST', 'Mất kết nối máy chủ. Đang thử kết nối lại...', { doc });
    return { ok: false, code: 'NETWORK_LOST' };
  }

  // 1. Immediately check Realtime channel health (CLOSED / TIMED_OUT / CHANNEL_ERROR) and trigger reconnect in 1-2s
  const rtHealthyBefore = isRealtimeCurrentlyHealthy();
  let realtimeScheduled = false;
  if (!rtHealthyBefore && typeof _hooks.reconnectRealtime === 'function') {
    realtimeScheduled = true;
    if (_guardState.realtimeReconnectTimer) clearTimeout(_guardState.realtimeReconnectTimer);
    if (realtimeReconnectDelayMs <= 0) {
      try { _hooks.reconnectRealtime(G); } catch { /* ignore */ }
    } else {
      _guardState.realtimeReconnectTimer = setTimeout(() => {
        _guardState.realtimeReconnectTimer = null;
        if (!_guardState.locked && G && G.P) {
          try { _hooks.reconnectRealtime(G); } catch { /* ignore */ }
        }
      }, Math.min(2000, Math.max(500, realtimeReconnectDelayMs)));
    }
  }

  // 2. Verify active session with Supabase (`check_game_session` / `rpc_verify_active_session`)
  if (typeof _hooks.checkSession !== 'function') return { ok: true, skipped: true, realtimeReconnecting: realtimeScheduled };
  _guardState.lastVerifyAt = Date.now();
  try {
    const res = await _hooks.checkSession(active.sessionId);
    if (res && (res.code === 'SESSION_REPLACED' || res.error === 'SESSION_REPLACED' || res.code === 'SESSION_DISPLACED')) {
      enforceHsoDisconnectLock(
        G,
        'SESSION_DISPLACED',
        'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.',
        { doc },
      );
      return { ok: false, code: 'SESSION_DISPLACED' };
    }
    if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
      if (_guardState.locked && _guardState.lockReason === 'NETWORK_LOST') {
        unlockHsoDisconnectLock(G, { doc });
      }

      // 3. Anti-"Ghost Game" 5-second hard deadline: if Realtime STILL isn't healthy after 5s, lock & pause immediately!
      if (!isRealtimeCurrentlyHealthy()) {
        if (_guardState.reconnectDeadlineTimer) clearTimeout(_guardState.reconnectDeadlineTimer);
        if (reconnectDeadlineMs <= 0) {
          if (!isRealtimeCurrentlyHealthy()) {
            enforceHsoDisconnectLock(
              G,
              'NETWORK_LOST',
              'Mất kết nối máy chủ. Không thể khôi phục kênh trực tuyến sau 5 giây — vui lòng kết nối lại.',
              { doc },
            );
            return { ok: false, code: 'REALTIME_RECONNECT_TIMEOUT' };
          }
        } else {
          _guardState.reconnectDeadlineTimer = setTimeout(() => {
            _guardState.reconnectDeadlineTimer = null;
            if (_guardState.locked || !G || !G.P) return;
            if (!isRealtimeCurrentlyHealthy()) {
              enforceHsoDisconnectLock(
                G,
                'NETWORK_LOST',
                'Mất kết nối máy chủ. Không thể khôi phục kênh trực tuyến sau 5 giây — vui lòng kết nối lại.',
                { doc },
              );
            }
          }, reconnectDeadlineMs);
        }
      } else if (_guardState.reconnectDeadlineTimer) {
        clearTimeout(_guardState.reconnectDeadlineTimer);
        _guardState.reconnectDeadlineTimer = null;
      }

      return { ok: true, status: 'ACTIVE', realtimeReconnecting: realtimeScheduled };
    }
    enforceHsoDisconnectLock(G, 'NETWORK_LOST', 'Mất kết nối máy chủ. Đang thử kết nối lại...', { doc });
    return { ok: false, code: 'NETWORK_LOST' };
  } catch {
    enforceHsoDisconnectLock(G, 'NETWORK_LOST', 'Mất kết nối máy chủ. Đang thử kết nối lại...', { doc });
    return { ok: false, code: 'NETWORK_LOST' };
  }
}

export function startHsoSessionMonitor(G, { heartbeatMs = 9000 } = {}) {
  _guardState.boundGameRef = G;
  _guardState.monitoring = true;

  if (typeof window !== 'undefined' && !_guardState.listenersAttached) {
    const onOffline = () => {
      const gRef = _guardState.boundGameRef;
      if (gRef && gRef.P && gRef.user && !gRef.user.isGuest) {
        enforceHsoDisconnectLock(gRef, 'NETWORK_LOST', 'Mất kết nối máy chủ. Đang thử kết nối lại...');
      }
    };
    const onOnline = () => {
      const gRef = _guardState.boundGameRef;
      if (gRef && gRef.P && _guardState.locked && _guardState.lockReason === 'NETWORK_LOST') {
        attemptHsoReconnect(gRef);
      }
    };
    const handleFocusReturn = () => {
      _guardState.windowFocused = true;
      const gRef = _guardState.boundGameRef;
      if (gRef && gRef.P) {
        verifySessionOnVisibilityReturn(gRef, {
          realtimeReconnectDelayMs: 1200,
          reconnectDeadlineMs: RECONNECT_DEADLINE_MS,
        }).catch(() => {});
      }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handleFocusReturn();
      } else {
        _guardState.windowFocused = false;
      }
    };
    const onWindowFocus = () => handleFocusReturn();
    const onWindowBlur = () => {
      _guardState.windowFocused = false;
      // Clear held keys on Alt+Tab without stopping heartbeat so connection stays alive in background!
      const gRef = _guardState.boundGameRef;
      if (gRef && gRef.input && gRef.input.keys) {
        for (const k of Object.keys(gRef.input.keys)) gRef.input.keys[k] = 0;
      }
    };
    const onStorage = (ev) => {
      handleCrossTabStorageEvent(ev, { G: _guardState.boundGameRef });
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('storage', onStorage);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (window.__DTDL_SHELL__ && typeof window.__DTDL_SHELL__.onWindowFocusChange === 'function') {
      _guardState.shellFocusUnsub = window.__DTDL_SHELL__.onWindowFocusChange((ev) => {
        if (ev && ev.focused) handleFocusReturn();
        else onWindowBlur();
      });
    }
    _guardState.listenersAttached = true;
    _guardState.boundListeners = { onOffline, onOnline, onVisibility, onWindowFocus, onWindowBlur, onStorage };
  }

  if (_guardState.heartbeatTimer) clearInterval(_guardState.heartbeatTimer);
  if (heartbeatMs > 0) {
    // Lightweight heartbeat runs continuously even while window is blurred (non-throttled on Electron PC App)
    _guardState.heartbeatTimer = setInterval(() => {
      const gRef = _guardState.boundGameRef;
      if (!gRef || !gRef.P || !gRef.user || gRef.user.isGuest || _guardState.locked) return;
      verifySessionOnVisibilityReturn(gRef, {
        realtimeReconnectDelayMs: 1200,
        reconnectDeadlineMs: RECONNECT_DEADLINE_MS,
      }).catch(() => {});
    }, heartbeatMs);
  }
}

export function stopHsoSessionMonitor() {
  _guardState.monitoring = false;
  if (_guardState.heartbeatTimer) {
    clearInterval(_guardState.heartbeatTimer);
    _guardState.heartbeatTimer = null;
  }
  if (_guardState.realtimeReconnectTimer) {
    clearTimeout(_guardState.realtimeReconnectTimer);
    _guardState.realtimeReconnectTimer = null;
  }
  if (_guardState.reconnectDeadlineTimer) {
    clearTimeout(_guardState.reconnectDeadlineTimer);
    _guardState.reconnectDeadlineTimer = null;
  }
}

export function resetSessionGuardState({ clearSession = true, doc = typeof document !== 'undefined' ? document : null } = {}) {
  stopHsoSessionMonitor();
  _guardState.locked = false;
  _guardState.autoSaveLocked = false;
  _guardState.lockReason = null;
  _guardState.lockMessage = '';
  _guardState.lastVerifyAt = 0;
  _guardState.lastMismatchLog = null;
  clearHsoOverlay(doc);
  if (clearSession) activeSessionStore.clearActiveSession();
}

export function getSessionGuardState() {
  return {
    locked: _guardState.locked,
    autoSaveLocked: _guardState.autoSaveLocked,
    lockReason: _guardState.lockReason,
    lockMessage: _guardState.lockMessage,
    monitoring: _guardState.monitoring,
    lastVerifyAt: _guardState.lastVerifyAt,
    lastMismatchLog: _guardState.lastMismatchLog,
    activeSession: activeSessionStore.getActiveSession(),
  };
}
