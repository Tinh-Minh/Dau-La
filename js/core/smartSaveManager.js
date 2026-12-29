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
import {
  activeSessionStore,
  assertExpectedAccountForSave,
  clearHsoOverlay,
  enforceHsoDisconnectLock,
  mountHsoBlockingOverlay,
  resetSessionGuardState,
  unlockHsoDisconnectLock,
} from '../services/sessionGuard.js';

export const PERIODIC_CLOUD_SAVE_MS = 50_000; // Beat 1: 50s periodic silent sync (45–60s NRO spec)
export const STAT_DEBOUNCE_MS = 2_000;        // Beat 2: 2s burst debounce for stat/skill changes
export const SESSION_HEARTBEAT_MS = 9_000;    // Layer 2: 9s backup single-device verification (Layer 1 Realtime handles <1s kick)
export const RECENT_RPC_SKIP_MS = 8_000;      // Skip redundant heartbeat if any cloud RPC succeeded within last 8s
export const RETRY_BACKOFF_MS = [2_000, 4_000, 6_000]; // 3 silent retries before hard-locking on sustained outage
export const MIN_OUTAGE_DURATION_MS = 15_000; // Require >= 15s sustained failure span before freezing screen
export const OFFLINE_GRACE_MS = 6_000;        // Ignore brief < 6s Android WebView / Wi-Fi<->4G offline blips
export const MAX_BACKUP_SLOTS = 3;            // Server-side admin rotating backup slots (hidden from player UI)
export const MAX_RECONNECT_ATTEMPTS = 5;

let _kickKeyBlocker = null;
let _verifyInFlight = false;
let _returnResyncAt = 0;

// Runtime timing overrides (used only by automated unit tests to run deterministic fast simulations)
let _timings = {
  heartbeatMs: SESSION_HEARTBEAT_MS,
  recentRpcSkipMs: RECENT_RPC_SKIP_MS,
  retryBackoffMs: [...RETRY_BACKOFF_MS],
  minOutageMs: MIN_OUTAGE_DURATION_MS,
  offlineGraceMs: OFFLINE_GRACE_MS,
  reconnectRetryMs: 3_000,
};

export function setNetworkTimingsForTest(overrides = null) {
  if (!overrides) {
    _timings = {
      heartbeatMs: SESSION_HEARTBEAT_MS,
      recentRpcSkipMs: RECENT_RPC_SKIP_MS,
      retryBackoffMs: [...RETRY_BACKOFF_MS],
      minOutageMs: MIN_OUTAGE_DURATION_MS,
      offlineGraceMs: OFFLINE_GRACE_MS,
      reconnectRetryMs: 3_000,
    };
    return;
  }
  _timings = { ..._timings, ...overrides };
}

const state = {
  userId: null,
  isCloudUser: false,
  sessionToken: null,
  saveRevision: 1,
  dirty: false,
  sessionLocked: false,      // true on SESSION_REPLACED -> hard-freezes gameplay & blocks ALL saves
  authExpired: false,        // true on HTTP 401 / expired auth token -> accurate Auth Expired modal (NEVER misreported as network loss)
  disconnected: false,       // true ONLY on sustained real network loss -> hard-freezes gameplay until network returns
  stabilizing: false,        // true during silent background retries (>=2 fails) -> subtle non-blocking pill ONLY
  syncStatus: 'connecting',  // 'cloud_synced' | 'syncing' | 'stabilizing' | 'session_replaced' | 'auth_expired' | 'disconnected' | 'rate_limited'
  lastCloudSaveAt: 0,
  lastCloudAttemptAt: 0,
  lastCloudSuccessAt: 0,
  lastHeartbeatAt: 0,
  firstFailureAt: 0,
  retryAfterUntil: 0,
  consecutiveErrors: 0,
  backoffStep: 0,
  backoffTimer: null,
  offlineGraceTimer: null,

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

/**
 * Cancels any queued debounced/pending auto-saves right after an authoritative
 * server mutation (such as atomic 1-1 Trade Confirm) has already committed the
 * latest bag & gold directly to PostgreSQL, preventing stale auto-save rollbacks!
 */
export function cancelPendingAutoSavesAfterServerCommit(newRevision = null) {
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
    state.debounceReason = null;
  }
  state.pendingSave = false;
  state.pendingIsMilestone = false;
  state.pendingReason = null;
  state.pendingGameRef = null;
  state.dirty = false;
  if (newRevision != null) syncKnownServerRevision(newRevision);
  state.lastCloudSaveAt = Date.now();
  state.syncStatus = 'cloud_synced';
}

function syncStabilizePillUi() {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('netStabilizePill');
  if (!pill) return;
  const shouldShow = Boolean(state.stabilizing && !state.disconnected && !state.sessionLocked && !state.authExpired);
  pill.hidden = !shouldShow;
}

/**
 * Cancels ALL queued debounced, pending, and backoff saves immediately during any
 * slot transition (open character select, create new character, delete slot, enter slot)
 * so a delayed timer from Slot A can NEVER fire and overwrite Slot B!
 */
export function cancelAllQueuedSavesForSlotTransition() {
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
    state.debounceReason = null;
  }
  if (state.backoffTimer) {
    clearTimeout(state.backoffTimer);
    state.backoffTimer = null;
  }
  state.pendingSave = false;
  state.pendingIsMilestone = false;
  state.pendingReason = null;
  state.pendingGameRef = null;
  state.dirty = false;
}

/**
 * Persists a pre-built, deeply-cloned account envelope (e.g. from `removeSlotFromAccountSave`)
 * directly via the single-flight mutex WITHOUT reading `G.P`, `G.soulIdx`, or any runtime global!
 */
export async function saveExplicitAccountPayload(user, explicitPayload, reason = 'delete_slot') {
  if (!user || user.isGuest || !user.id || user.id === 'guest_offline') {
    return { ok: false, code: 'AUTH_REQUIRED', error: 'Chưa đăng nhập tài khoản trực tuyến.' };
  }
  if (!explicitPayload || typeof explicitPayload !== 'object' || !explicitPayload.P) {
    return { ok: false, code: 'INVALID_PAYLOAD', error: 'Dữ liệu tài khoản không hợp lệ.' };
  }
  const guard = assertExpectedAccountForSave({
    currentLoadedAccountId: user.id,
    expectedAccountId: user.id,
    payloadUserId: explicitPayload.userId || user.id,
    source: 'smartSaveManager.saveExplicitAccountPayload',
  });
  if (!guard.ok) {
    return { ok: false, aborted: true, blocked: true, code: guard.code, error: guard.error };
  }
  if (!rpcTransport || !rpcTransport.smartSave) {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ lưu trữ.' };
  }
  cancelAllQueuedSavesForSlotTransition();
  if (state.inFlight && state.inFlightPromise) {
    try { await state.inFlightPromise; } catch { /* ignore */ }
  }
  if (!state.sessionToken || state.userId !== user.id) {
    const claim = await claimCloudSessionForUser(user);
    if (!claim || !claim.ok || !state.sessionToken) {
      return { ok: false, code: claim?.code || 'NO_SESSION', error: claim?.error || 'Không thể xác thực phiên máy chủ.' };
    }
  }

  const sendOnce = async (retried = false) => {
    const payload = { ...explicitPayload, saveRevision: state.saveRevision };
    const res = await rpcTransport.smartSave({
      sessionToken: state.sessionToken,
      expectedRevision: state.saveRevision,
      expectedAccountId: user.id,
      isMilestone: true,
      milestoneReason: reason || 'delete_slot',
      payload,
      keepalive: false,
    });
    if (res && res.ok) {
      state.saveRevision = Number(res.save_revision ?? (state.saveRevision + 1));
      state.dirty = false;
      state.retryAfterUntil = 0;
      state.lastCloudSaveAt = Date.now();
      state.syncStatus = 'cloud_synced';
      recordSuccessfulCloudRpc(Date.now());
      return { ok: true, saveRevision: state.saveRevision, activeSlot: res.active_slot };
    }
    const code = res?.code || res?.error || 'CLOUD_ERROR';
    if (code === 'REVISION_CONFLICT' && !retried) {
      const srvRev = Number(res.server_revision ?? state.saveRevision);
      if (Number.isFinite(srvRev) && srvRev >= state.saveRevision) state.saveRevision = srvRev;
      return sendOnce(true);
    }
    if (code === 'RATE_LIMITED' && !retried) {
      const waitMs = Math.min(2400, Math.max(400, Number(res.retry_after_sec || 1) * 1000 + 120));
      await new Promise((r) => setTimeout(r, waitMs));
      return sendOnce(true);
    }
    return { ok: false, code, error: res?.error || code };
  };

  state.inFlight = true;
  try {
    return await sendOnce(false);
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
  } finally {
    state.inFlight = false;
    state.inFlightPromise = null;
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
  for (const id of ['nroDisconnectOverlay', 'nroOfflineOverlay', 'nroAuthExpiredOverlay', 'hsoSessionGuardOverlay']) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }
  clearHsoOverlay();
  syncStabilizePillUi();
}

export function resetSmartSaveState() {
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
  if (state.backoffTimer) { clearTimeout(state.backoffTimer); state.backoffTimer = null; }
  if (state.offlineGraceTimer) { clearTimeout(state.offlineGraceTimer); state.offlineGraceTimer = null; }
  _verifyInFlight = false;
  _returnResyncAt = 0;
  if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
  state.userId = null;
  state.isCloudUser = false;
  state.sessionToken = null;
  state.saveRevision = 1;
  state.dirty = false;
  state.sessionLocked = false;
  state.authExpired = false;
  state.disconnected = false;
  state.stabilizing = false;
  state.syncStatus = 'connecting';
  state.lastCloudSaveAt = 0;
  state.lastCloudAttemptAt = 0;
  state.lastCloudSuccessAt = 0;
  state.lastHeartbeatAt = 0;
  state.firstFailureAt = 0;
  state.retryAfterUntil = 0;
  state.consecutiveErrors = 0;
  state.backoffStep = 0;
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
  resetSessionGuardState({ clearSession: false });
  clearDisconnectOverlays();
}

/**
 * Called automatically whenever ANY Supabase cloud RPC succeeds (save, chat, dungeon, market, clock, heartbeat).
 * Immediately clears transient failure streaks, cancels backoff timers, and hides the stabilizing pill!
 */
export function recordSuccessfulCloudRpc(nowMs = Date.now()) {
  state.lastCloudSuccessAt = nowMs;
  state.consecutiveErrors = 0;
  state.firstFailureAt = 0;
  state.backoffStep = 0;
  if (state.backoffTimer) {
    clearTimeout(state.backoffTimer);
    state.backoffTimer = null;
  }
  if (state.offlineGraceTimer) {
    clearTimeout(state.offlineGraceTimer);
    state.offlineGraceTimer = null;
  }
  if (state.stabilizing) {
    state.stabilizing = false;
    syncStabilizePillUi();
  }
  if (!state.sessionLocked && !state.authExpired && !state.disconnected) {
    if (state.syncStatus === 'stabilizing' || state.syncStatus === 'connecting') {
      state.syncStatus = 'cloud_synced';
    }
  }
}

export function getSmartSaveStatus() {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  let effectiveStatus = state.syncStatus;
  if (state.sessionLocked) effectiveStatus = 'session_replaced';
  else if (state.authExpired) effectiveStatus = 'auth_expired';
  else if (state.disconnected) effectiveStatus = 'disconnected';
  else if (state.stabilizing) effectiveStatus = 'stabilizing';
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
    case 'stabilizing': return '🟡 Đang ổn định kết nối...';
    case 'syncing':
    case 'pending_sync':
    case 'rate_limited': return 'Đang đồng bộ...';
    case 'session_replaced': return 'Đã ngắt kết nối';
    case 'auth_expired': return 'Phiên đăng nhập hết hạn';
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
      activeSessionStore.updateSessionId(res.session_token);
      state.saveRevision = Number(res.save_revision ?? 1);
      state.lastCloudSaveAt = res.last_cloud_save_at ? new Date(res.last_cloud_save_at).getTime() : 0;
      state.lastCloudSuccessAt = Date.now();
      state.authExpired = false;
      state.stabilizing = false;
      state.syncStatus = 'cloud_synced';
      syncStabilizePillUi();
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
  if (G.activeSlot === null) {
    return { ok: false, code: 'NO_ACTIVE_SLOT', blocked: true };
  }
  if (G.P._classIntegrityMismatch) {
    return { ok: false, code: 'CLASS_INTEGRITY_MISMATCH', blocked: true };
  }
  const resolvedSlot = G.activeSlot ?? 0;
  if (G.P.slotIndex != null && Number(G.P.slotIndex) !== Number(resolvedSlot)) {
    return { ok: false, code: 'SLOT_IDENTITY_MISMATCH', blocked: true };
  }
  if (state.sessionLocked || state.authExpired) {
    return { ok: false, code: state.sessionLocked ? 'SESSION_REPLACED' : 'AUTH_EXPIRED', blocked: true };
  }
  if (state.disconnected) {
    return { ok: false, code: 'DISCONNECTED', blocked: true };
  }

  // Mandatory expected_account_id cross-save guard BEFORE building/sending payload
  const expectedAccId = String(G.loadedAccountId || G.user.id || '').trim();
  const accountGuard = assertExpectedAccountForSave({
    currentLoadedAccountId: expectedAccId,
    expectedAccountId: G.user.id,
    activeAccountId: state.userId || activeSessionStore.getActiveSession().accountId || null,
    payloadUserId: G.user.id,
    source: 'smartSaveManager.executeSingleCloudSave',
    G,
  });
  if (!accountGuard.ok) {
    state.sessionLocked = true;
    state.dirty = false;
    state.pendingSave = false;
    if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
    return { ok: false, aborted: true, blocked: true, code: accountGuard.code, error: accountGuard.error };
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    // Queue pending save & use resilient offline grace instead of instant false-freeze on brief 4G/Wi-Fi blip!
    state.pendingSave = true;
    state.pendingIsMilestone = state.pendingIsMilestone || !!isMilestone;
    state.pendingReason = isMilestone ? reason : (state.pendingReason || reason);
    state.pendingGameRef = G;
    if (!keepalive) handleBrowserOfflineEvent(G);
    return { ok: false, code: 'OFFLINE_GRACE', queued: true };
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
      expectedAccountId: expectedAccId || G.user.id,
      isMilestone: !!isMilestone,
      milestoneReason: reason || 'periodic',
      payload,
      keepalive: !!keepalive,
    });

    if (res && res.ok) {
      state.saveRevision = Number(res.save_revision ?? (state.saveRevision + 1));
      state.dirty = false;
      state.retryAfterUntil = 0;
      state.lastCloudSaveAt = nowMs;
      state.syncStatus = 'cloud_synced';
      state.lastError = null;
      recordSuccessfulCloudRpc(nowMs);
      return { ok: true, saveRevision: state.saveRevision, backedUp: !!res.backed_up };
    }

    const code = res?.code || res?.error || 'CLOUD_ERROR';

    // STATE 1: Instant NRO Kick on SESSION_REPLACED (Hard-freeze + force Login!)
    if (code === 'SESSION_REPLACED' || res?.error === 'SESSION_REPLACED') {
      forceKickSessionReplaced(G, res?.message || res?.error);
      return { ok: false, code: 'SESSION_REPLACED' };
    }

    // STATE 3: Auth / Token Expired (HTTP 401 / UNAUTHORIZED) — NEVER misreport as network disconnect!
    if (code === 'UNAUTHORIZED' || code === 'AUTH_EXPIRED') {
      return await handleAuthExpiredError(G, res?.message || res?.error);
    }

    // PHA 2: Silent Server-Revision Resync (NEVER show REVISION_CONFLICT popup!)
    if (code === 'REVISION_CONFLICT' && !_retriedConflict) {
      const srvRev = Number(res.server_revision ?? state.saveRevision);
      if (Number.isFinite(srvRev) && srvRev >= state.saveRevision) {
        state.saveRevision = srvRev;
      }
      // NEVER overwrite local Linh Thạch with stale server_payload gold on REVISION_CONFLICT!
      // Market payouts are credited explicitly via claimPendingMarketPayouts -> currencyStore.
      // Preserving local P.gold prevents spent Linh Thạch (e.g. 400 LT at Forge/Arena/Sect) from rolling back!
      return executeSingleCloudSave(G, { isMilestone, reason, keepalive, nowMs: Date.now(), _retriedConflict: true });
    }

    if (code === 'CLASS_IMMUTABLE_VIOLATION' || code === 'SLOT_PAYLOAD_MISMATCH') {
      state.lastError = res?.error || 'Máy chủ chặn ghi đè trái phép giữa các Slot.';
      state.dirty = false;
      state.syncStatus = 'cloud_synced';
      return { ok: false, code, error: state.lastError };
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
      return { ok: false, code: 'SANITY_REJECTED', error: state.lastError };
    }

    state.pendingSave = true;
    state.pendingIsMilestone = state.pendingIsMilestone || !!isMilestone;
    state.pendingReason = isMilestone ? reason : (state.pendingReason || reason);
    state.pendingGameRef = G;
    state.lastError = res?.error || code;
    if (!keepalive) handleTransientNetworkFailure(G, { code, message: state.lastError }, nowMs);
    return { ok: false, code, error: state.lastError };
  } catch (err) {
    state.lastError = String(err?.message || err);
    if (err?.isAuthExpired || err?.status === 401) {
      return await handleAuthExpiredError(G, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    state.pendingSave = true;
    state.pendingIsMilestone = state.pendingIsMilestone || !!isMilestone;
    state.pendingReason = isMilestone ? reason : (state.pendingReason || reason);
    state.pendingGameRef = G;
    if (!keepalive) handleTransientNetworkFailure(G, err, nowMs);
    return { ok: false, code: 'NETWORK_ERROR', error: state.lastError };
  }
}

async function enqueueCloudSave(G, opts = {}) {
  if (!state.isCloudUser || !rpcTransport || !G || !G.P || !G.user || G.user.isGuest) {
    return { ok: false, code: 'AUTH_REQUIRED', blocked: true };
  }
  if (G.activeSlot === null) {
    return { ok: false, code: 'NO_ACTIVE_SLOT', blocked: true };
  }
  if (G.P._classIntegrityMismatch) {
    return { ok: false, code: 'CLASS_INTEGRITY_MISMATCH', blocked: true };
  }
  const resolvedSlot = G.activeSlot ?? 0;
  if (G.P.slotIndex != null && Number(G.P.slotIndex) !== Number(resolvedSlot)) {
    return { ok: false, code: 'SLOT_IDENTITY_MISMATCH', blocked: true };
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
    const awaited = await state.inFlightPromise;
    if (awaited && awaited.ok) {
      return { ok: true, coalesced: true, saveRevision: state.saveRevision };
    }
    return awaited || { ok: false, code: 'CLOUD_ERROR', error: state.lastError || 'Đồng bộ máy chủ thất bại.' };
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
  if (!G || !G.P || !G.user || G.user.isGuest) {
    return { ok: false, code: 'AUTH_REQUIRED', error: 'Chưa đăng nhập tài khoản trực tuyến.' };
  }
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
    state.debounceReason = null;
  }
  const force = Boolean(opts.force || opts.forceImmediate);
  state.dirty = true;
  if (force && !opts.keepalive) {
    // Allow trade/critical forced flushes to bypass local rate-limit backoff if cooldown just ended
    if (state.retryAfterUntil > Date.now() && (state.retryAfterUntil - Date.now()) <= 2500) {
      const waitMs = Math.max(0, state.retryAfterUntil - Date.now()) + 60;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  let res = await enqueueCloudSave(G, {
    isMilestone: true,
    reason,
    keepalive: !!opts.keepalive,
    nowMs: opts.nowMs ?? Date.now(),
  });
  if (force && !opts.keepalive && res && !res.ok && res.code === 'RATE_LIMITED') {
    const waitMs = Math.min(2400, Math.max(300, Number(res.retryAfterMs || (res.retryAfterSec || 1) * 1000) + 120));
    await new Promise((r) => setTimeout(r, waitMs));
    state.retryAfterUntil = 0;
    state.dirty = true;
    res = await enqueueCloudSave(G, {
      isMilestone: true,
      reason,
      keepalive: false,
      nowMs: Date.now(),
    });
  }
  return res || { ok: false, code: 'CLOUD_ERROR', error: state.lastError || 'Không thể lưu dữ liệu lên máy chủ.' };
}

// Beat 1: Periodic Silent Background Sync (every 50s when dirty, or draining rate-limited pending save)
export async function tickSmartSave(G, nowMs = Date.now()) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { skipped: true };
  if (!state.isCloudUser || state.sessionLocked || state.disconnected || state.inFlight) {
    return { skipped: true };
  }
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    handleBrowserOfflineEvent(G);
    return { skipped: true, offlineGrace: true };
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
  return verifyAndResyncSession(G, { bypassInFlight: true, bypassRecentSkip: true });
}

// ============================================================================
// RESILIENT MOBILE NETWORK MONITOR (4 Strictly Separated States!)
//   1) SESSION_REPLACED -> Instant <1s hard-kick (zero delay)
//   2) Transient glitch (1–2 fails, timeout, 429/502/503/504, brief <6s offline)
//      -> Silent 3-step backoff retry (2s -> 4s -> 6s) + subtle HUD pill only (0 freeze!)
//   3) Auth/Token Expired (HTTP 401) -> Silent refresh or accurate "Phiên đăng nhập đã hết hạn"
//   4) Sustained genuine network loss (>=3 failed retries spanning >=15s OR sustained offline + probe fail)
//      -> NRO blocking overlay, auto-unlocks smoothly when network & ACTIVE session recover!
// ============================================================================
async function runLightweightReachabilityProbe() {
  if (typeof fetch !== 'function') return false;
  if (typeof location === 'undefined' || !location.origin || location.origin === 'null') return false;
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
    try {
      const res = await fetch(`${location.origin}/version.json?probe=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
      });
      return Boolean(res && res.ok);
    } finally {
      if (t) clearTimeout(t);
    }
  } catch {
    return false;
  }
}

export async function handleAuthExpiredError(G, customMsg = null) {
  if (state.sessionLocked || state.authExpired) {
    return { ok: false, code: 'AUTH_EXPIRED', blocked: true };
  }
  // Try 1 silent session refresh if transport supports refreshAuth
  if (rpcTransport && typeof rpcTransport.refreshAuth === 'function') {
    try {
      const refreshed = await rpcTransport.refreshAuth();
      if (refreshed && refreshed.ok) {
        recordSuccessfulCloudRpc();
        return { ok: true, refreshed: true };
      }
    } catch { /* fall through to accurate auth-expired modal */ }
  }
  forceKickAuthExpired(G, customMsg || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.');
  return { ok: false, code: 'AUTH_EXPIRED' };
}

export function forceKickAuthExpired(G, customMsg = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.') {
  if (state.sessionLocked) return;
  const alreadyMounted = state.authExpired && typeof document !== 'undefined' && !!document.getElementById('nroAuthExpiredOverlay');
  state.authExpired = true;
  state.stabilizing = false;
  state.disconnected = false;
  state.pendingSave = false;
  state.dirty = false;
  state.syncStatus = 'auth_expired';
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
  if (state.backoffTimer) { clearTimeout(state.backoffTimer); state.backoffTimer = null; }
  if (state.offlineGraceTimer) { clearTimeout(state.offlineGraceTimer); state.offlineGraceTimer = null; }
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
  syncStabilizePillUi();

  if (G) {
    G.networkFrozen = true;
    G.networkFreezeReason = 'auth_expired';
    G.pause = 1;
  }
  if (uiHandlers.onFreezeGameplay) uiHandlers.onFreezeGameplay(G, 'auth_expired');

  if (alreadyMounted) return;
  mountBlockingNroModal(
    'nroAuthExpiredOverlay',
    '🔑 Phiên Đăng Nhập Đã Hết Hạn',
    escapeHtml(customMsg),
    `<button type="button" id="nroAuthExpiredLoginBtn" class="ui-btn ui-btn-gold" style="font-weight:800">Về Màn Hình Đăng Nhập</button>`,
    (el, actions) => {
      const btn = actions.querySelector('#nroAuthExpiredLoginBtn');
      if (btn) {
        btn.onclick = () => {
          el.remove();
          clearDisconnectOverlays();
          if (uiHandlers.onReturnToLogin) uiHandlers.onReturnToLogin(G);
          else if (G?.forceReturnToLogin) G.forceReturnToLogin();
          else if (typeof location !== 'undefined') location.reload();
        };
      }
    }
  );
}

function handleTransientNetworkFailure(G, _err = null, nowMs = Date.now()) {
  if (state.sessionLocked || state.authExpired || state.disconnected) return;
  if (!state.firstFailureAt) state.firstFailureAt = nowMs;
  state.consecutiveErrors += 1;

  // From failure #2 onwards, show ONLY the non-blocking stabilizing pill while silently retrying!
  if (state.consecutiveErrors >= 2) {
    state.stabilizing = true;
    state.syncStatus = 'stabilizing';
    syncStabilizePillUi();
  }

  // Already scheduled a background retry step -> let single-flight backoff ladder progress cleanly
  if (state.backoffTimer) return;

  const schedule = _timings.retryBackoffMs || RETRY_BACKOFF_MS;
  const elapsed = nowMs - state.firstFailureAt;

  if (state.backoffStep < schedule.length) {
    const delayMs = schedule[state.backoffStep];
    state.backoffStep += 1;
    state.backoffTimer = setTimeout(() => {
      state.backoffTimer = null;
      if (state.sessionLocked || state.authExpired || state.disconnected) return;
      verifyAndResyncSession(G, { bypassRecentSkip: true, fromBackoff: true });
    }, delayMs);
    return;
  }

  // All 3 backoff retries exhausted! Ensure total sustained outage duration >= minOutageMs before locking.
  if (elapsed < _timings.minOutageMs) {
    const waitMore = Math.max(50, _timings.minOutageMs - elapsed);
    state.backoffTimer = setTimeout(() => {
      state.backoffTimer = null;
      if (state.sessionLocked || state.authExpired || state.disconnected) return;
      verifyAndResyncSession(G, { bypassRecentSkip: true, fromBackoff: true });
    }, waitMore);
    return;
  }

  // Genuine sustained network outage confirmed (>= 3 retries failed & >= 15s sustained)!
  state.stabilizing = false;
  syncStabilizePillUi();
  triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
}

/**
 * Resilient Browser `offline` Event Handler:
 * Ignores brief < 6s Android WebView / 4G<->Wi-Fi switching blips; only locks if offline persists
 * AND a live network probe confirms real loss of connectivity.
 */
export function handleBrowserOfflineEvent(G) {
  if (!G || !G.P || state.sessionLocked || state.authExpired || state.disconnected) return;
  if (state.offlineGraceTimer) return; // Already counting down offline grace!

  state.offlineGraceTimer = setTimeout(async () => {
    state.offlineGraceTimer = null;
    if (state.sessionLocked || state.authExpired || state.disconnected) return;

    const stillOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    // Always verify with an actual fetch probe before ever locking the player's screen!
    if (rpcTransport && typeof rpcTransport.checkSession === 'function' && state.sessionToken) {
      try {
        const res = await rpcTransport.checkSession(state.sessionToken);
        if (res && (res.error === 'SESSION_REPLACED' || res.code === 'SESSION_REPLACED')) {
          forceKickSessionReplaced(G, res.message || res.error);
          return;
        }
        if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
          recordSuccessfulCloudRpc();
          return;
        }
      } catch { /* probe failed below */ }
    } else if (!stillOffline) {
      const ok = await runLightweightReachabilityProbe();
      if (ok) {
        recordSuccessfulCloudRpc();
        return;
      }
    }

    if (stillOffline || state.consecutiveErrors >= 2) {
      state.stabilizing = false;
      syncStabilizePillUi();
      triggerOfflineDisconnectFreeze(G, 'Mất kết nối tới máy chủ — Vui lòng kiểm tra đường truyền mạng');
    } else {
      handleTransientNetworkFailure(G, { code: 'OFFLINE_PROBE_FAILED' });
    }
  }, _timings.offlineGraceMs);
}

/**
 * Resilient Browser `online` Event Handler:
 * Immediately cancels any pending offline grace timer; if frozen, verifies ACTIVE session and
 * smoothly unlocks gameplay without forcing re-login!
 */
export async function handleBrowserOnlineEvent(G) {
  if (state.offlineGraceTimer) {
    clearTimeout(state.offlineGraceTimer);
    state.offlineGraceTimer = null;
  }
  if (!G || !G.P || state.sessionLocked || state.authExpired) return { skipped: true };
  if (state.disconnected) {
    return attemptReconnectNow(G);
  }
  if (state.stabilizing || state.consecutiveErrors > 0) {
    return verifyAndResyncSession(G, { bypassRecentSkip: true });
  }
  return { ok: true, skipped: true };
}

// Beat 3 Return + 9s Web Worker Heartbeat + Realtime Push Server Check (Single-Flight!)
export async function verifyAndResyncSession(G, opts = {}) {
  if (!G || !G.P || !G.user || G.user.isGuest) return { skipped: true };
  if (!state.isCloudUser || !rpcTransport || !state.sessionToken || state.sessionLocked || state.authExpired) return { skipped: true };
  if (_verifyInFlight && !opts.bypassInFlight) return { skipped: true, inFlight: true };

  const nowMs = Date.now();
  // Skip redundant periodic heartbeat if ANY cloud RPC (save, chat, dungeon, market, clock) just succeeded < 8s ago!
  if (
    opts.fromHeartbeat &&
    !opts.bypassRecentSkip &&
    !opts.bypassInFlight &&
    !opts.fromBackoff &&
    state.consecutiveErrors === 0 &&
    state.lastCloudSuccessAt > 0 &&
    (nowMs - state.lastCloudSuccessAt) < _timings.recentRpcSkipMs
  ) {
    return { ok: true, skipped: true, recentRpc: true };
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    if (opts.fromBackoff) {
      handleTransientNetworkFailure(G, { code: 'OFFLINE' }, nowMs);
    } else {
      handleBrowserOfflineEvent(G);
    }
    return { ok: false, code: 'OFFLINE_GRACE' };
  }

  if (typeof rpcTransport.checkSession !== 'function') {
    state.keepalivePendingResync = false;
    return { ok: true, skipped: true };
  }

  _verifyInFlight = true;
  state.lastHeartbeatAt = nowMs;
  try {
    const res = await rpcTransport.checkSession(state.sessionToken);
    if (res && (res.error === 'SESSION_REPLACED' || res.code === 'SESSION_REPLACED')) {
      forceKickSessionReplaced(G, res.message || res.error);
      return { ok: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED' };
    }
    if (res && (res.code === 'AUTH_EXPIRED' || res.code === 'UNAUTHORIZED')) {
      return await handleAuthExpiredError(G, res.message || res.error);
    }
    if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
      recordSuccessfulCloudRpc(Date.now());
      if (Number.isFinite(Number(res.save_revision))) {
        state.saveRevision = Math.max(state.saveRevision, Number(res.save_revision));
      }
      state.keepalivePendingResync = false;
      return { ok: true, valid: true, status: 'ACTIVE', saveRevision: state.saveRevision, payload: res.payload || null };
    }
    handleTransientNetworkFailure(G, { code: res?.code || 'CHECK_FAILED' }, Date.now());
    return { ok: false, code: res?.code || 'CHECK_FAILED' };
  } catch (err) {
    if (err?.isAuthExpired || err?.status === 401) {
      return await handleAuthExpiredError(G, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    handleTransientNetworkFailure(G, err, Date.now());
    return { ok: false, code: 'NETWORK_ERROR', transient: true };
  } finally {
    _verifyInFlight = false;
  }
}

export async function resyncSessionRevisionOnReturn(G) {
  if (!G || !G.P || state.sessionLocked || state.authExpired) return { skipped: true };
  const now = Date.now();
  // Deduplicate simultaneous visibilitychange + focus bursts within 1500ms
  if (now - _returnResyncAt < 1500) return { skipped: true, deduped: true };
  _returnResyncAt = now;
  return verifyAndResyncSession(G, { bypassRecentSkip: true });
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
    G.pause = true;
    if (G.input) {
      for (const k of Object.keys(G.input.keys || {})) G.input.keys[k] = 0;
      for (const k of Object.keys(G.input.btn || {})) G.input.btn[k] = 0;
    }
  }
  enforceHsoDisconnectLock(
    G,
    'SESSION_DISPLACED',
    (customMsg && customMsg !== 'SESSION_REPLACED' && customMsg.length >= 40)
      ? customMsg
      : 'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.',
    { mountOverlay: false },
  );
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

  const defaultBody = 'Tài khoản đã được đăng nhập ở thiết bị khác. Phiên hiện tại đã ngắt để bảo vệ dữ liệu.';
  const bodyText = (customMsg && customMsg !== 'SESSION_REPLACED' && customMsg.length >= 40) ? customMsg : defaultBody;
  mountHsoBlockingOverlay({
    reason: 'SESSION_DISPLACED',
    message: bodyText,
    G,
    onRelogin: () => {
      clearDisconnectOverlays();
      if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
      if (uiHandlers.onReturnToLogin) uiHandlers.onReturnToLogin(G);
      else if (G?.forceReturnToLogin) G.forceReturnToLogin();
      else if (typeof location !== 'undefined') location.reload();
    },
  });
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
  state.stabilizing = false;
  state.syncStatus = 'disconnected';
  if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
  if (state.backoffTimer) { clearTimeout(state.backoffTimer); state.backoffTimer = null; }
  if (state.offlineGraceTimer) { clearTimeout(state.offlineGraceTimer); state.offlineGraceTimer = null; }
  syncStabilizePillUi();

  if (G) {
    G.networkFrozen = true;
    G.networkFreezeReason = 'offline';
    G.pause = true;
  }
  enforceHsoDisconnectLock(G, 'NETWORK_LOST', detail || 'Mất kết nối máy chủ. Đang thử kết nối lại...', { mountOverlay: false });
  if (uiHandlers.onFreezeGameplay) uiHandlers.onFreezeGameplay(G, 'offline');
  if (uiHandlers.onDisconnected && !alreadyFrozen) uiHandlers.onDisconnected(G, detail);

  const renderStatus = (statusLine) => {
    const el = typeof document !== 'undefined' ? (document.getElementById('hsoGuardStatus') || document.getElementById('nroOfflineStatus')) : null;
    if (el) el.textContent = statusLine;
  };

  const scheduleRetry = () => {
    if (state.sessionLocked || !state.disconnected) return;
    if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
    if (state.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      renderStatus('Không thể tự nối lại máy chủ. Hãy kiểm tra mạng rồi bấm "Thử Kết Nối Lại" hoặc "Về Màn Hình Đăng Nhập".');
      return;
    }
    state.reconnectAttempt += 1;
    renderStatus(`Đang tự động thử kết nối lại với máy chủ (lần ${state.reconnectAttempt}/${MAX_RECONNECT_ATTEMPTS})...`);
    state.reconnectTimer = setTimeout(() => {
      attemptReconnectNow(G);
    }, 3000);
  };

  if (!alreadyFrozen || (typeof document !== 'undefined' && !document.getElementById('hsoSessionGuardOverlay'))) {
    state.reconnectAttempt = 0;
    mountHsoBlockingOverlay({
      reason: 'NETWORK_LOST',
      message: detail || 'Mất kết nối máy chủ. Đang thử kết nối lại...',
      statusText: 'Đang kiểm tra lại đường truyền mạng...',
      G,
      onRetry: () => {
        state.reconnectAttempt = 0;
        attemptReconnectNow(G);
      },
      onRelogin: () => {
        clearDisconnectOverlays();
        if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
        if (uiHandlers.onReturnToLogin) uiHandlers.onReturnToLogin(G);
        else if (G?.forceReturnToLogin) G.forceReturnToLogin();
      },
    });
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
      state.reconnectTimer = setTimeout(() => attemptReconnectNow(G), _timings.reconnectRetryMs || 3000);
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

    if (res && (res.code === 'SESSION_REPLACED' || res.error === 'SESSION_REPLACED')) {
      triggerSessionReplacedKick(G, res.message || res.error);
      return { ok: false, code: 'SESSION_REPLACED' };
    }
    if (res && (res.code === 'AUTH_EXPIRED' || res.code === 'UNAUTHORIZED')) {
      return await handleAuthExpiredError(G, res.message || res.error);
    }

    if (res && res.ok && (res.valid || res.status === 'ACTIVE')) {
      state.disconnected = false;
      state.reconnectAttempt = 0;
      state.syncStatus = 'cloud_synced';
      recordSuccessfulCloudRpc(Date.now());
      if (Number.isFinite(Number(res.save_revision))) {
        state.saveRevision = Math.max(state.saveRevision, Number(res.save_revision));
      }
      if (typeof document !== 'undefined') {
        const off = document.getElementById('nroOfflineOverlay');
        if (off) off.remove();
      }
      unlockHsoDisconnectLock(G);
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
    state.reconnectTimer = setTimeout(() => attemptReconnectNow(G), _timings.reconnectRetryMs || 3000);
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
