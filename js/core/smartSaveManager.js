// NRO-Style 100% Online Silent 3-Beat Autosave & Single-Flight Mutex Engine
// Architectural Invariants:
//   1. 100% Online Server-Authoritative: ZERO localStorage/IndexedDB character saves, ZERO Guest/Offline mode.
//   2. Single-Flight Mutex Queue: NEVER allows 2 parallel smart_save_player RPCs -> eliminates self-inflicted REVISION_CONFLICT.
//   3. Silent 3-Beat Autosave:
//      - Beat 1: Periodic silent sync every 50s (when dirty).
//      - Beat 2: Instant milestone saves (breakthrough, market, forge, epic/divine drop, quest, map transition)
//                + 2s debounced burst save (stat allocation, skill changes).
//      - Beat 3: Keepalive flush on tab hide/pagehide/beforeunload + silent session/revision resync on tab return.
//   4. Zero REVISION_CONFLICT popup: rare server-side revision bumps (e.g. background market payout) silently resync while session_token is valid.
//   5. NRO Hard Freeze & Kick: SESSION_REPLACED or network disconnect IMMEDIATELY freezes gameplay & forces return to Login (no local play).

import { buildSavePayload, migrateLoadedData } from './saveSystem.js';
import { escapeHtml } from './sanitize.js';

export const PERIODIC_CLOUD_SAVE_MS = 50_000; // Beat 1: 50s periodic silent sync (45–60s NRO spec)
export const STAT_DEBOUNCE_MS = 2_000;        // Beat 2: 2s burst debounce for stat/skill changes
export const SESSION_HEARTBEAT_MS = 5_000;    // Layer 2: 5s backup single-device session verification
export const MAX_BACKUP_SLOTS = 3;            // Server-side admin rotating backup slots (hidden from player UI)
export const MAX_RECONNECT_ATTEMPTS = 5;

let _kickKeyBlocker = null;
let _verifyInFlight = false;

const state = {
  userId: null,
  isCloudUser: false,
  sessionToken: null,
  saveRevision: 1,
  dirty: false,
  sessionLocked: false,      // true on SESSION_REPLACED -> hard-freezes gameplay & blocks ALL saves
  disconnected: false,       // true on offline / consecutive server errors -> hard-freezes gameplay
  syncStatus: 'connecting',  // 'cloud_synced' | 'syncing' | 'session_replaced' | 'disconnected' | 'rate_limited'
  lastCloudSaveAt: 0,
  lastCloudAttemptAt: 0,
  retryAfterUntil: 0,
  consecutiveErrors: 0,

  // Single-Flight Mutex Queue (guarantees strictly 1 in-flight smart_save_player at a time!)
  inFlight: false,
  inFlightPromise: null,
  pendingSave: false,
  pendingIsMilestone: false,
  pendingReason: null,
  pendingGameRef: null,

  // Beat 2 debounce & Beat 3 keepalive tracking
  debounceTimer: null,
  debounceReason: null,
  keepalivePendingResync: false,
  reconnectTimer: null,
  reconnectAttempt: 0,
  lastError: null,
};

let rpcTransport = null; // Injected by supabaseCloud.js (or unit tests)
let uiHandlers = {
  onSessionReplaced: null,
  onSessionClaimedSuccess: null,
  onDisconnected: null,
  onReconnected: null,
  onFreezeGameplay: null,
  onUnfreezeGameplay: null,
  onApplyPayload: null,
  onReturnToLogin: null,
};

export function getActiveSessionToken() {
  return state.sessionToken || '';
}

export function setSmartSaveRpcTransport(transport) {
  rpcTransport = transport;
}

export function setSmartSaveUiHandlers(handlers = {}) {
  uiHandlers = { ...uiHandlers, ...handlers };
}

export function syncKnownServerRevision(rev) {
  const n = Number(rev);
  if (Number.isFinite(n) && n > state.saveRevision) {
    state.saveRevision = n;
  }
}

export function clearDisconnectOverlays() {
  if (typeof window !== 'undefined' && _kickKeyBlocker) {
    window.removeEventListener('keydown', _kickKeyBlocker, true);
    window.removeEventListener('keyup', _kickKeyBlocker, true);
    window.removeEventListener('keypress', _kickKeyBlocker, true);
    _kickKeyBlocker = null;
  }
  if (typeof document === 'undefined') return;
  const d1 = document.getElementById('nroDisconnectOverlay');
  if (d1) d1.remove();
  const d2 = document.getElementById('nroOfflineOverlay');
  if (d2) d2.remove();
}

export function resetSmartSaveState() {
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
  _verifyInFlight = false;
  if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
  state.userId = null;
  state.isCloudUser = false;
  state.sessionToken = null;
  state.saveRevision = 1;
  state.dirty = false;
  state.sessionLocked = false;
  state.disconnected = false;
  state.syncStatus = 'connecting';
  state.lastCloudSaveAt = 0;
  state.lastCloudAttemptAt = 0;
  state.retryAfterUntil = 0;
  state.consecutiveErrors = 0;
  state.inFlight = false;
  state.inFlightPromise = null;
  state.pendingSave = false;
  state.pendingIsMilestone = false;
  state.pendingReason = null;
  state.pendingGameRef = null;
  state.debounceReason = null;
  state.keepalivePendingResync = false;
  state.reconnectAttempt = 0;
  state.lastError = null;
  clearDisconnectOverlays();
}

export function getSmartSaveStatus() {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  let effectiveStatus = state.syncStatus;
  if (state.sessionLocked) effectiveStatus = 'session_replaced';
  else if (state.disconnected || !isOnline) effectiveStatus = 'disconnected';
  return {
    ...state,
    online: isOnline,
    syncStatus: effectiveStatus,
    label: formatSyncStatusLabel(effectiveStatus),
  };
}

export function formatSyncStatusLabel(code) {
  switch (code) {
    case 'cloud_synced': return 'Trực tuyến · Tự lưu';
    case 'syncing':
    case 'pending_sync':
    case 'rate_limited': return 'Đang đồng bộ...';
    case 'session_replaced': return 'Đã ngắt kết nối';
    case 'disconnected': return 'Mất kết nối máy chủ';
    default: return 'Đang kết nối...';
  }
}

export function markSaveDirty() {
  if (state.sessionLocked || state.disconnected) return;
  state.dirty = true;
}

// ============================================================================
// SESSION CLAIM (1 Active Device per Online Account — Strictly Required!)
// ============================================================================
export async function claimCloudSessionForUser(user, deviceInfo = '') {
  if (!user || user.isGuest || !user.id || user.id === 'guest_offline') {
    return { ok: false, code: 'AUTH_REQUIRED', error: 'Yêu cầu đăng nhập tài khoản trực tuyến hợp lệ.' };
  }
  if (!rpcTransport || !rpcTransport.hasCloudAuth || !rpcTransport.hasCloudAuth()) {
    return { ok: false, code: 'NO_CLOUD_AUTH', error: 'Không có phiên xác thực máy chủ.' };
  }

  state.userId = user.id;
  state.isCloudUser = true;
  state.sessionLocked = false;
  state.disconnected = false;
  state.retryAfterUntil = 0;
  state.consecutiveErrors = 0;
  state.lastError = null;
  if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
  clearDisconnectOverlays();

  const dev = deviceInfo || (typeof navigator !== 'undefined' ? (navigator.userAgent || '').slice(0, 96) : 'node');
  try {
    const res = await rpcTransport.claimSession(dev);
    if (res && res.ok && res.session_token) {
      state.sessionToken = res.session_token;
      state.saveRevision = Number(res.save_revision ?? 1);
      state.lastCloudSaveAt = res.last_cloud_save_at ? new Date(res.last_cloud_save_at).getTime() : 0;
      state.syncStatus = 'cloud_synced';
      if (uiHandlers.onSessionClaimedSuccess) {
        try { uiHandlers.onSessionClaimedSuccess(user.id, state.sessionToken); } catch { /* ignore */ }
      }
      return {
        ok: true,
        mode: 'cloud',
        userId: user.id,
        sessionToken: state.sessionToken,
        saveRevision: state.saveRevision,
        payload: res.payload || null,
      };
    }
    state.syncStatus = 'disconnected';
    return { ok: false, code: res?.code || 'CLAIM_FAILED', error: res?.error || 'Không khởi tạo được phiên trên máy chủ.' };
  } catch (err) {
    state.lastError = String(err?.message || err);
    state.syncStatus = 'disconnected';
    return { ok: false, code: 'NETWORK_ERROR', error: 'Không thể kết nối máy chủ Đấu Tu Đại Lục.' };
  }
}

// ============================================================================
// BEAT 1 & BEAT 2 ENTRYPOINTS (NEVER writes to localStorage!)
// ============================================================================

// Routine state change hook (replaces old G.autoSave() -> marks dirty for Beat 1 50s sync; ZERO localStorage writes!)
export function saveLocalSmart(G, reason = 'auto', _nowMs = Date.now()) {
  if (!G || !G.P || !G.user || G.user.isGuest || state.sessionLocked || state.disconnected) {
    return { ok: false, blocked: true };
  }
  state.dirty = true;
  return { ok: true, queued: true, reason };
}

// Beat 2 Debounced Burst Save (e.g. clicking +1/+5 attribute points or swapping multiple skills -> 1 clean packet after 2s)
export function scheduleDebouncedSave(G, reason = 'stat_allocate', delayMs = STAT_DEBOUNCE_MS) {
  if (!G || !G.P || !G.user || G.user.isGuest || state.sessionLocked || state.disconnected) return;
  state.dirty = true;
  state.debounceReason = reason;
  if (state.debounceTimer) clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    state.debounceTimer = null;
    const r = state.debounceReason || reason;
    state.debounceReason = null;
    if (G && G.P && !state.sessionLocked && !state.disconnected) {
      saveNowMilestone(G, r);
    }
  }, Math.max(250, delayMs));
}

// ============================================================================
// SINGLE-FLIGHT MUTEX QUEUE (Eliminates 100% of parallel save_revision races!)
// ============================================================================
async function executeSingleCloudSave(G, { isMilestone = false, reason = 'periodic', keepalive = false, nowMs = Date.now(), _retriedConflict = false } = {}) {
  if (!state.isCloudUser || !rpcTransport || !G || !G.P || !G.user || G.user.isGuest) {
    return { ok: false, code: 'AUTH_REQUIRED', blocked: true };
  }
  if (state.sessionLocked) {
    return { ok: false, code: 'SESSION_REPLACED', blocked: true };
  }
  if (state.disconnected) {
    return { ok: false, code: 'DISCONNECTED', blocked: true };
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    return { ok: false, code: 'DISCONNECTED', blocked: true };
  }

  if (!keepalive && nowMs < state.retryAfterUntil) {
    state.pendingSave = true;
    state.pendingIsMilestone = state.pendingIsMilestone || !!isMilestone;
    state.pendingReason = isMilestone ? reason : (state.pendingReason || reason);
    state.pendingGameRef = G;
    state.syncStatus = 'rate_limited';
    return { ok: false, code: 'RATE_LIMITED', queued: true, retryAfterMs: state.retryAfterUntil - nowMs };
  }

  if (!state.sessionToken) {
    const claim = await claimCloudSessionForUser(G.user);
    if (!claim.ok || !state.sessionToken) {
      triggerOfflineDisconnectFreeze(G, claim.error || 'Không thể xác thực phiên máy chủ.');
      return { ok: false, code: 'NO_SESSION' };
    }
  }

  const payload = buildSavePayload(G);
  if (!payload) return { ok: false, code: 'INVALID_PAYLOAD' };
  payload.saveRevision = state.saveRevision;

  state.lastCloudAttemptAt = nowMs;
  state.syncStatus = 'syncing';

  try {
    const res = await rpcTransport.smartSave({
      sessionToken: state.sessionToken,
      expectedRevision: state.saveRevision,
      isMilestone: !!isMilestone,
      milestoneReason: reason || 'periodic',
      payload,
      keepalive: !!keepalive,
    });

    if (res && res.ok) {
      state.saveRevision = Number(res.save_revision ?? (state.saveRevision + 1));
      state.dirty = false;
      state.retryAfterUntil = 0;
      state.consecutiveErrors = 0;
      state.lastCloudSaveAt = nowMs;
      state.syncStatus = 'cloud_synced';
      state.lastError = null;
      return { ok: true, saveRevision: state.saveRevision, backedUp: !!res.backed_up };
    }

    const code = res?.code || res?.error || 'CLOUD_ERROR';

    // PHA 3: Instant NRO Kick on SESSION_REPLACED / UNAUTHORIZED (Hard-freeze + force Login!)
    if (code === 'SESSION_REPLACED' || res?.error === 'SESSION_REPLACED' || code === 'UNAUTHORIZED') {
      forceKickSessionReplaced(G, res?.message || res?.error);
      return { ok: false, code: 'SESSION_REPLACED' };
    }

    // PHA 2: Silent Server-Revision Resync (NEVER show REVISION_CONFLICT popup!)
    if (code === 'REVISION_CONFLICT' && !_retriedConflict) {
      const srvRev = Number(res.server_revision ?? state.saveRevision);
      if (Number.isFinite(srvRev) && srvRev >= state.saveRevision) {
        state.saveRevision = srvRev;
      }
      // If background market payout increased gold on server, silently merge the extra gold before retrying
      const srvGold = Number(res?.server_payload?.P?.gold);
      const localGold = Number(G?.P?.gold);
      if (Number.isFinite(srvGold) && Number.isFinite(localGold) && srvGold > localGold && reason !== 'market_trade') {
        G.P.gold = srvGold;
      }
      return executeSingleCloudSave(G, { isMilestone, reason, keepalive, nowMs: Date.now(), _retriedConflict: true });
    }

    if (code === 'RATE_LIMITED') {
      const waitSec = Math.max(1, Number(res.retry_after_sec ?? 3));
      state.retryAfterUntil = nowMs + waitSec * 1000;
      state.pendingSave = true;
      state.pendingIsMilestone = state.pendingIsMilestone || !!isMilestone;
      state.pendingReason = isMilestone ? reason : (state.pendingReason || reason);
      state.pendingGameRef = G;
      state.syncStatus = 'rate_limited';
      return { ok: false, code: 'RATE_LIMITED', retryAfterSec: waitSec };
    }

    if (code === 'SANITY_REJECTED') {
      state.lastError = res?.error || 'Dữ liệu không hợp lệ với máy chủ.';
      state.syncStatus = 'cloud_synced';
      return { ok: false, code: 'SANITY_REJECTED' };
    }

    state.consecutiveErrors += 1;
    state.lastError = res?.error || code;
    if (state.consecutiveErrors >= 2) {
      triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    }
    return { ok: false, code };
  } catch (err) {
    state.consecutiveErrors += 1;
    state.lastError = String(err?.message || err);
    if (!keepalive && state.consecutiveErrors >= 2) {
      triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    }
    return { ok: false, code: 'NETWORK_ERROR', error: state.lastError };
  }
}

async function enqueueCloudSave(G, opts = {}) {
  if (!state.isCloudUser || !rpcTransport || !G || !G.P || !G.user || G.user.isGuest) {
    return { ok: false, code: 'AUTH_REQUIRED', blocked: true };
  }
  if (state.sessionLocked) return { ok: false, code: 'SESSION_REPLACED', blocked: true };
  if (state.disconnected) return { ok: false, code: 'DISCONNECTED', blocked: true };

  // Keepalive pagehide/visibility-hidden flush runs directly (browser may terminate tab before awaiting promises)
  if (opts.keepalive) {
    state.keepalivePendingResync = true;
    return executeSingleCloudSave(G, opts);
  }

  // SINGLE-FLIGHT MUTEX: if a request is already in-flight, NEVER send a 2nd parallel RPC!
  // Coalesce into pending slot and await sequential drain after active request updates save_revision.
  if (state.inFlight && state.inFlightPromise) {
    state.pendingSave = true;
    state.pendingIsMilestone = state.pendingIsMilestone || !!opts.isMilestone;
    state.pendingReason = opts.isMilestone ? (opts.reason || 'milestone') : (state.pendingReason || opts.reason || 'periodic');
    state.pendingGameRef = G;
    await state.inFlightPromise;
    return { ok: true, coalesced: true, saveRevision: state.saveRevision };
  }

  const runLoop = async () => {
    state.inFlight = true;
    let lastResult = null;
    try {
      lastResult = await executeSingleCloudSave(G, opts);
      // Drain coalesced pending saves strictly sequentially (max 6 passes guard)
      let guard = 0;
      while (
        state.pendingSave &&
        !state.sessionLocked &&
        !state.disconnected &&
        lastResult?.code !== 'RATE_LIMITED' &&
        (opts.nowMs ?? Date.now()) >= state.retryAfterUntil &&
        guard++ < 6
      ) {
        const nextG = state.pendingGameRef || G;
        const nextMilestone = state.pendingIsMilestone;
        const nextReason = state.pendingReason || 'coalesced';
        state.pendingSave = false;
        state.pendingIsMilestone = false;
        state.pendingReason = null;
        state.pendingGameRef = null;
        lastResult = await executeSingleCloudSave(nextG, {
          isMilestone: nextMilestone,
          reason: nextReason,
          nowMs: Date.now(),
        });
      }
      return lastResult;
    } finally {
      state.inFlight = false;
      state.inFlightPromise = null;
    }
  };

  state.inFlightPromise = runLoop();
  return state.inFlightPromise;
}

// Beat 2: Instant Golden Milestone Save (Breakthrough, Market Trade, Forge, Epic/Divine Drop, Quest, Map Transition)
export async function saveNowMilestone(G, reason = 'milestone', opts = {}) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { ok: false, code: 'AUTH_REQUIRED' };
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
    state.debounceReason = null;
  }
  state.dirty = true;
  return enqueueCloudSave(G, {
    isMilestone: true,
    reason,
    keepalive: !!opts.keepalive,
    nowMs: opts.nowMs ?? Date.now(),
  });
}

// Beat 1: Periodic Silent Background Sync (every 50s when dirty, or draining rate-limited pending save)
export async function tickSmartSave(G, nowMs = Date.now()) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { skipped: true };
  if (!state.isCloudUser || state.sessionLocked || state.disconnected || state.inFlight) {
    return { skipped: true };
  }
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    return { skipped: true, disconnected: true };
  }
  if (nowMs < state.retryAfterUntil) return { skipped: true, rateLimited: true };

  if (!state.dirty && !state.pendingSave) return { skipped: true };

  const hasQueuedMilestone = state.pendingIsMilestone;
  const elapsed = nowMs - state.lastCloudAttemptAt;
  if (!state.pendingSave && state.lastCloudAttemptAt > 0 && elapsed < PERIODIC_CLOUD_SAVE_MS) {
    return { skipped: true };
  }

  const reason = state.pendingReason || 'periodic';
  state.pendingSave = false;
  state.pendingIsMilestone = false;
  state.pendingReason = null;
  return enqueueCloudSave(G, {
    isMilestone: hasQueuedMilestone,
    reason,
    nowMs,
  });
}

// Beat 3: Flush on tab hide / pagehide / beforeunload
export function flushOnLeaveSave(G) {
  if (!G || !G.P || !G.user || G.user.isGuest) return;
  if (state.sessionLocked || state.disconnected) return;
  if (!state.dirty && !state.pendingSave) return;
  return saveNowMilestone(G, 'tab_hide', { keepalive: true });
}

// Layer 1 Instant Push Verification: when Realtime channel `session_lock:<user_id>` receives
// a different `new_session_token`, verify immediately against PostgreSQL `rpc_verify_active_session`
// (anti-spoof!) so Device 1 is kicked in < 1 second without ever trusting an unverified broadcast.
export async function handleIncomingSessionClaimedPush(G, incomingSessionToken) {
  if (!G || !G.P || state.sessionLocked || !state.sessionToken || !incomingSessionToken) return { skipped: true };
  if (String(incomingSessionToken) === String(state.sessionToken)) return { skipped: true, self: true };
  return verifyAndResyncSession(G, { bypassInFlight: true });
}

// Beat 3 Return + 5s Web Worker Heartbeat + Realtime Push Server Check
export async function verifyAndResyncSession(G, opts = {}) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { skipped: true };
  if (!state.isCloudUser || !rpcTransport || !state.sessionToken || state.sessionLocked) return { skipped: true };
  if (_verifyInFlight && !opts.bypassInFlight) return { skipped: true, inFlight: true };

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    return { ok: false, code: 'DISCONNECTED' };
  }

  if (typeof rpcTransport.checkSession !== 'function') {
    state.keepalivePendingResync = false;
    return { ok: true, skipped: true };
  }

  _verifyInFlight = true;
  try {
    const res = await rpcTransport.checkSession(state.sessionToken);
    if (res && (res.error === 'SESSION_REPLACED' || res.code === 'SESSION_REPLACED' || res.code === 'UNAUTHORIZED')) {
      forceKickSessionReplaced(G, res.message || res.error);
      return { ok: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED' };
    }
    if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
      state.consecutiveErrors = 0;
      if (Number.isFinite(Number(res.save_revision))) {
        state.saveRevision = Math.max(state.saveRevision, Number(res.save_revision));
      }
      state.keepalivePendingResync = false;
      return { ok: true, valid: true, status: 'ACTIVE', saveRevision: state.saveRevision, payload: res.payload || null };
    }
    return { ok: false, code: res?.code || 'CHECK_FAILED' };
  } catch {
    state.consecutiveErrors += 1;
    if (state.consecutiveErrors >= 2) {
      triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    }
    return { ok: false, code: 'NETWORK_ERROR' };
  } finally {
    _verifyInFlight = false;
  }
}

export async function resyncSessionRevisionOnReturn(G) {
  if (!G || !G.P || state.sessionLocked) return { skipped: true };
  // Always check session validity when tab regains focus so kicked tabs detect SESSION_REPLACED immediately
  return verifyAndResyncSession(G);
}

// ============================================================================
// PHA 3: HARD FREEZE & NRO KICK / OFFLINE DISCONNECT OVERLAYS (ZERO LOCAL PLAY!)
// ============================================================================
function mountBlockingNroModal(id, title, bodyHtml, actionsHtml, onBind) {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById(id);
  if (el) el.remove();
  el = document.createElement('div');
  el.id = id;
  el.className = 'ui-page-backdrop';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(20,14,6,0.78);display:flex;align-items:center;justify-content:center;padding:16px;';
  el.innerHTML = `
    <div class="ui-suboverlay-card" style="max-width:460px;width:94%;padding:22px 24px;border:2px solid #A88032;border-radius:10px;background:linear-gradient(135deg,#FFFCE0 0%,#FFF7BC 50%,#FFFDF4 100%);box-shadow:0 16px 40px rgba(20,12,4,0.55);color:#1D1409;">
      <div style="font-family:'Times New Roman',Georgia,serif;font-size:19px;font-weight:800;color:#7C1D12;margin-bottom:10px">${title}</div>
      <div id="${id}_body" style="font-size:14px;line-height:1.55;color:#1D1409;margin-bottom:18px;font-weight:500">${bodyHtml}</div>
      <div id="${id}_actions" style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">${actionsHtml}</div>
    </div>
  `;
  // Block ALL click/pointer/touch events from reaching canvas or game HUD (non-dismissible!)
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('pointerup', (e) => e.stopPropagation());
  el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  el.addEventListener('click', (e) => e.stopPropagation());
  document.body.appendChild(el);
  if (onBind) onBind(el, el.querySelector(`#${id}_actions`), el.querySelector(`#${id}_body`));
  return el;
}

export function forceKickSessionReplaced(G, customMsg = null) {
  const alreadyMounted = state.sessionLocked && typeof document !== 'undefined' && !!document.getElementById('nroDisconnectOverlay');
  state.sessionLocked = true;
  state.disconnected = false;
  state.pendingSave = false;
  state.dirty = false;
  state.sessionToken = null;
  state.syncStatus = 'session_replaced';
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }

  if (typeof window !== 'undefined') {
    window.__DTDL_SESSION_KICKED__ = true;
    // Capture-phase keyboard lockdown: blocks ESC, WASD, attacks, skills & all hotkeys!
    if (!_kickKeyBlocker) {
      _kickKeyBlocker = (ev) => {
        if (!window.__DTDL_SESSION_KICKED__) return;
        const target = ev.target;
        const isLoginBtn = target && target.id === 'nroKickToLoginBtn';
        if (isLoginBtn && (ev.key === 'Enter' || ev.key === ' ')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
      };
      window.addEventListener('keydown', _kickKeyBlocker, true);
      window.addEventListener('keyup', _kickKeyBlocker, true);
      window.addEventListener('keypress', _kickKeyBlocker, true);
    }
  }

  // Freeze gameplay immediately, clear live input keys & wipe RAM auth/session
  if (G) {
    G.gamePausedForSessionKick = true;
    G.networkFrozen = true;
    G.networkFreezeReason = 'session_replaced';
    G.pause = 1;
    if (G.input) {
      for (const k of Object.keys(G.input.keys || {})) G.input.keys[k] = 0;
      for (const k of Object.keys(G.input.btn || {})) G.input.btn[k] = 0;
    }
  }
  if (uiHandlers.onFreezeGameplay) uiHandlers.onFreezeGameplay(G, 'session_replaced');
  if (uiHandlers.onSessionReplaced) {
    uiHandlers.onSessionReplaced(G, customMsg);
  }

  // Remove offline overlay if present before showing kick dialog
  if (typeof document !== 'undefined') {
    const off = document.getElementById('nroOfflineOverlay');
    if (off) off.remove();
  }

  if (alreadyMounted) return;

  const defaultBody = 'Tài khoản này vừa được đăng nhập trên một thiết bị khác. Phiên hiện tại đã bị ngắt kết nối ngay lập tức để bảo vệ dữ liệu nhân vật.';
  const bodyText = (customMsg && customMsg !== 'SESSION_REPLACED' && customMsg.length >= 70) ? customMsg : defaultBody;
  mountBlockingNroModal(
    'nroDisconnectOverlay',
    '⚠️ Tài Khoản Đã Đăng Nhập Ở Thiết Bị Khác',
    escapeHtml(bodyText),
    `<button type="button" id="nroKickToLoginBtn" class="ui-btn ui-btn-gold" style="font-weight:800">Về Màn Hình Đăng Nhập</button>`,
    (el, actions) => {
      const btn = actions.querySelector('#nroKickToLoginBtn');
      if (btn) {
        btn.onclick = () => {
          el.remove();
          clearDisconnectOverlays();
          if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
          if (uiHandlers.onReturnToLogin) uiHandlers.onReturnToLogin(G);
          else if (G?.forceReturnToLogin) G.forceReturnToLogin();
          else if (typeof location !== 'undefined') location.reload();
        };
      }
    }
  );
}

// Compatibility aliases
export function triggerSessionReplacedKick(G, customMsg = null) {
  return forceKickSessionReplaced(G, customMsg);
}
export function showSessionReplacedOverlay(G, msg = null) {
  return forceKickSessionReplaced(G, msg);
}

export function triggerOfflineDisconnectFreeze(G, detail = 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng') {
  if (state.sessionLocked) return; // Kick dialog takes absolute priority!
  const alreadyFrozen = state.disconnected;
  state.disconnected = true;
  state.syncStatus = 'disconnected';
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }

  if (G) {
    G.networkFrozen = true;
    G.networkFreezeReason = 'offline';
    G.pause = 1;
  }
  if (uiHandlers.onFreezeGameplay) uiHandlers.onFreezeGameplay(G, 'offline');
  if (uiHandlers.onDisconnected && !alreadyFrozen) uiHandlers.onDisconnected(G, detail);

  const renderStatus = (statusLine) => {
    const el = typeof document !== 'undefined' ? document.getElementById('nroOfflineStatus') : null;
    if (el) el.textContent = statusLine;
  };

  const scheduleRetry = () => {
    if (state.sessionLocked || !state.disconnected) return;
    if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
    if (state.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      renderStatus('Không thể tự nối lại máy chủ. Hãy kiểm tra mạng rồi bấm "Thử kết nối lại" hoặc quay về Đăng Nhập.');
      return;
    }
    state.reconnectAttempt += 1;
    renderStatus(`Đang tự động thử kết nối lại với máy chủ (lần ${state.reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS})...`);
    state.reconnectTimer = setTimeout(() => {
      attemptReconnectNow(G);
    }, 3000);
  };

  if (!alreadyFrozen || (typeof document !== 'undefined' && !document.getElementById('nroOfflineOverlay'))) {
    state.reconnectAttempt = 0;
    mountBlockingNroModal(
      'nroOfflineOverlay',
      '📡 Mất Kết Nối Tới Máy Chủ',
      `<div>${escapeHtml(detail)}</div><div id="nroOfflineStatus" style="margin-top:8px;font-size:12.5px;color:#4D391F;font-weight:600">Đang kiểm tra lại đường truyền mạng...</div>`,
      `<button type="button" id="nroRetryConnBtn" class="ui-btn ui-btn-jade">🔄 Thử kết nối lại</button>
       <button type="button" id="nroOffToLoginBtn" class="ui-btn ui-btn-gold">🚪 Về Màn Hình Đăng Nhập</button>`,
      (el, actions) => {
        const retryBtn = actions.querySelector('#nroRetryConnBtn');
        const loginBtn = actions.querySelector('#nroOffToLoginBtn');
        if (retryBtn) {
          retryBtn.onclick = () => {
            state.reconnectAttempt = 0;
            attemptReconnectNow(G);
          };
        }
        if (loginBtn) {
          loginBtn.onclick = () => {
            el.remove();
            if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
            if (uiHandlers.onReturnToLogin) uiHandlers.onReturnToLogin(G);
            else if (G?.forceReturnToLogin) G.forceReturnToLogin();
          };
        }
      }
    );
    scheduleRetry();
  }
}

export async function attemptReconnectNow(G) {
  if (state.sessionLocked || !state.disconnected) return { ok: false, skipped: true };
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline || !rpcTransport || !state.sessionToken) {
    if (state.reconnectAttempt < MAX_RECONNECT_ATTEMPTS) {
      state.reconnectAttempt += 1;
      const el = typeof document !== 'undefined' ? document.getElementById('nroOfflineStatus') : null;
      if (el) el.textContent = `Chưa có mạng — thử lại lần ${state.reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS}...`;
      state.reconnectTimer = setTimeout(() => attemptReconnectNow(G), 3000);
    } else {
      const el = typeof document !== 'undefined' ? document.getElementById('nroOfflineStatus') : null;
      if (el) el.textContent = 'Không có kết nối mạng. Vui lòng bật lại mạng hoặc quay về Màn Hình Đăng Nhập.';
    }
    return { ok: false, code: 'STILL_OFFLINE' };
  }

  try {
    const res = typeof rpcTransport.checkSession === 'function'
      ? await rpcTransport.checkSession(state.sessionToken)
      : { ok: true, valid: true };

    if (res && (res.code === 'SESSION_REPLACED' || res.code === 'UNAUTHORIZED')) {
      triggerSessionReplacedKick(G, res.error);
      return { ok: false, code: 'SESSION_REPLACED' };
    }

    if (res && res.ok && res.valid) {
      state.disconnected = false;
      state.consecutiveErrors = 0;
      state.reconnectAttempt = 0;
      state.syncStatus = 'cloud_synced';
      if (Number.isFinite(Number(res.save_revision))) {
        state.saveRevision = Math.max(state.saveRevision, Number(res.save_revision));
      }
      if (typeof document !== 'undefined') {
        const off = document.getElementById('nroOfflineOverlay');
        if (off) off.remove();
      }
      if (G) {
        G.networkFrozen = false;
        G.networkFreezeReason = null;
        G.pause = 0;
      }
      if (res.payload && uiHandlers.onApplyPayload && Number(res.save_revision || 0) > state.saveRevision) {
        uiHandlers.onApplyPayload(G, migrateLoadedData(res.payload));
      }
      if (uiHandlers.onUnfreezeGameplay) uiHandlers.onUnfreezeGameplay(G);
      if (uiHandlers.onReconnected) uiHandlers.onReconnected(G);
      // Safely flush any dirty state now that session & revision are verified!
      if (state.dirty && G && G.P) {
        enqueueCloudSave(G, { isMilestone: true, reason: 'reconnect_sync' });
      }
      return { ok: true, reconnected: true, saveRevision: state.saveRevision };
    }
  } catch { /* retry below */ }

  if (state.reconnectAttempt < MAX_RECONNECT_ATTEMPTS) {
    state.reconnectAttempt += 1;
    const el = typeof document !== 'undefined' ? document.getElementById('nroOfflineStatus') : null;
    if (el) el.textContent = `Máy chủ chưa phản hồi — thử lại lần ${state.reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS}...`;
    state.reconnectTimer = setTimeout(() => attemptReconnectNow(G), 3000);
  } else {
    const el = typeof document !== 'undefined' ? document.getElementById('nroOfflineStatus') : null;
    if (el) el.textContent = 'Mất kết nối tới máy chủ. Bấm "Thử kết nối lại" hoặc "Về Màn Hình Đăng Nhập".';
  }
  return { ok: false, code: 'RECONNECT_FAILED' };
}

export async function syncOnReconnect(G) {
  if (state.disconnected) return attemptReconnectNow(G);
  return verifyAndResyncSession(G);
}

// ============================================================================
// SERVER-SIDE ADMIN BACKUP HELPERS (Kept for internal RPC/QA tests; hidden in player UI)
// ============================================================================
export async function listSaveBackups(_G) {
  if (!state.isCloudUser || !rpcTransport || !rpcTransport.listBackups || state.sessionLocked) {
    return { ok: false, backups: [] };
  }
  try {
    const res = await rpcTransport.listBackups();
    if (res && res.ok && Array.isArray(res.backups)) {
      return { ok: true, source: 'cloud', backups: res.backups };
    }
  } catch { /* ignore */ }
  return { ok: false, backups: [] };
}

export async function restoreSaveBackupSlot(G, slotIndex) {
  const slot = Number(slotIndex);
  if (!Number.isInteger(slot) || slot < 1 || slot > MAX_BACKUP_SLOTS) {
    return { ok: false, error: 'Mốc dự phòng không hợp lệ (1–3).' };
  }
  if (!state.isCloudUser || !rpcTransport || !rpcTransport.restoreBackup || state.sessionLocked) {
    return { ok: false, code: 'AUTH_REQUIRED', error: 'Yêu cầu phiên máy chủ hợp lệ.' };
  }
  try {
    const res = await rpcTransport.restoreBackup(slot, state.sessionToken);
    if (res && res.ok && res.payload) {
      state.saveRevision = Number(res.save_revision ?? (state.saveRevision + 1));
      state.dirty = false;
      state.syncStatus = 'cloud_synced';
      const migrated = migrateLoadedData(res.payload);
      if (uiHandlers.onApplyPayload) uiHandlers.onApplyPayload(G, migrated);
      return { ok: true, source: 'cloud', saveRevision: state.saveRevision, payload: migrated };
    }
    if (res && res.code === 'SESSION_REPLACED') {
      triggerSessionReplacedKick(G, res.error);
    }
    return { ok: false, code: res?.code || 'RESTORE_FAILED', error: res?.error || 'Không thể khôi phục mốc sao lưu.' };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
  }
}
