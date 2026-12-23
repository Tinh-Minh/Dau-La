// Smart Hybrid Save Manager — Tiered Local + Cloud Sync, Single-Device Session Lock,
// Optimistic Revision Control, 3-Slot Rotating Backups (Cloud & Local), Offline Auto-Sync & Rate-Limit Queue.

import { buildSavePayload, migrateLoadedData } from './saveSystem.js';
import { LocalStorageSaveAdapter } from '../services/saveRepository.js';
import { escapeHtml } from './sanitize.js';

export const PERIODIC_CLOUD_SAVE_MS = 60_000;   // 60s periodic cloud sync (only when dirty)
export const LOCAL_BACKUP_INTERVAL_MS = 15 * 60_000; // 15 min rotating local backup
export const MAX_BACKUP_SLOTS = 3;

const LOCAL_BACKUP_PREFIX = 'dtdl_save_backups_v1_';
const MILESTONE_BACKUP_REASONS = new Set(['breakthrough', 'divine_drop', 'pre_restore']);

const state = {
  userId: null,
  isCloudUser: false,
  sessionToken: null,
  saveRevision: 1,
  dirty: false,
  sessionLocked: false,      // true when SESSION_REPLACED -> blocks ALL cloud writes immediately!
  conflictState: null,       // { serverRevision, serverPayload } on REVISION_CONFLICT
  syncStatus: 'guest_local', // 'cloud_synced' | 'pending_sync' | 'offline_pending' | 'guest_local' | 'session_replaced' | 'revision_conflict' | 'sanity_rejected' | 'rate_limited'
  lastCloudSaveAt: 0,
  lastCloudAttemptAt: 0,
  lastLocalSaveAt: 0,
  lastLocalBackupAt: 0,
  retryAfterUntil: 0,
  inFlight: false,
  pendingMilestoneReason: null,
  lastError: null,
};

let rpcTransport = null; // Injected by supabaseCloud.js (or unit tests)
let uiHandlers = {
  onSessionReplaced: null,
  onRevisionConflict: null,
  onApplyPayload: null,
};

export function setSmartSaveRpcTransport(transport) {
  rpcTransport = transport;
}

export function setSmartSaveUiHandlers(handlers = {}) {
  uiHandlers = { ...uiHandlers, ...handlers };
}

export function resetSmartSaveState() {
  state.userId = null;
  state.isCloudUser = false;
  state.sessionToken = null;
  state.saveRevision = 1;
  state.dirty = false;
  state.sessionLocked = false;
  state.conflictState = null;
  state.syncStatus = 'guest_local';
  state.lastCloudSaveAt = 0;
  state.lastCloudAttemptAt = 0;
  state.lastLocalSaveAt = 0;
  state.lastLocalBackupAt = 0;
  state.retryAfterUntil = 0;
  state.inFlight = false;
  state.pendingMilestoneReason = null;
  state.lastError = null;
}

export function getSmartSaveStatus() {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  let effectiveStatus = state.syncStatus;
  if (state.isCloudUser && !state.sessionLocked && !state.conflictState) {
    if (!isOnline && state.dirty) effectiveStatus = 'offline_pending';
  }
  return {
    ...state,
    online: isOnline,
    syncStatus: effectiveStatus,
    label: formatSyncStatusLabel(effectiveStatus),
  };
}

export function formatSyncStatusLabel(code) {
  switch (code) {
    case 'cloud_synced': return 'Đã lưu Cloud';
    case 'pending_sync': return 'Chờ đồng bộ Cloud';
    case 'offline_pending': return 'Chờ đồng bộ (Offline)';
    case 'rate_limited': return 'Đang xếp hàng lưu Cloud';
    case 'session_replaced': return 'Phiên bị thay thế';
    case 'revision_conflict': return 'Xung đột bản lưu Cloud';
    case 'sanity_rejected': return 'Cloud tạm từ chối bản lưu';
    case 'guest_local':
    default:
      return 'Lưu cục bộ (Khách)';
  }
}

export function markSaveDirty() {
  state.dirty = true;
  if (state.isCloudUser && !state.sessionLocked && !state.conflictState) {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    state.syncStatus = isOnline ? 'pending_sync' : 'offline_pending';
  }
}

// ============================================================================
// LOCAL 3-SLOT ROTATING BACKUPS (Works for Guest + Offline Fallback!)
// ============================================================================
function localBackupKey(userId) {
  return `${LOCAL_BACKUP_PREFIX}${userId || 'guest_offline'}`;
}

function readLocalBackupStore(userId) {
  try {
    if (typeof localStorage === 'undefined') return { nextSlot: 1, slots: [] };
    const raw = localStorage.getItem(localBackupKey(userId));
    if (!raw) return { nextSlot: 1, slots: [] };
    const parsed = JSON.parse(raw);
    return {
      nextSlot: parsed.nextSlot >= 1 && parsed.nextSlot <= MAX_BACKUP_SLOTS ? parsed.nextSlot : 1,
      slots: Array.isArray(parsed.slots) ? parsed.slots : [],
    };
  } catch {
    return { nextSlot: 1, slots: [] };
  }
}

function writeLocalBackupStore(userId, store) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(localBackupKey(userId), JSON.stringify(store));
  } catch { /* ignore quota */ }
}

export function maybeSnapshotLocalBackup(userId, payload, reason = 'periodic', nowMs = Date.now(), force = false) {
  if (!payload || !payload.P) return false;
  const shouldSnap = force
    || state.lastLocalBackupAt === 0
    || (nowMs - state.lastLocalBackupAt) >= LOCAL_BACKUP_INTERVAL_MS
    || MILESTONE_BACKUP_REASONS.has(reason);
  if (!shouldSnap) return false;

  const store = readLocalBackupStore(userId);
  const slotIndex = store.nextSlot;
  const entry = {
    slot_index: slotIndex,
    save_revision: state.saveRevision,
    schema_version: payload.v || 20,
    reason: reason || 'periodic',
    created_at: new Date(nowMs).toISOString(),
    char_name: payload.P.name || 'Tu Sĩ',
    lv: payload.P.lv || 1,
    gold: payload.P.gold || 0,
    payload: JSON.parse(JSON.stringify(payload)),
  };

  store.slots = store.slots.filter((s) => s.slot_index !== slotIndex);
  store.slots.push(entry);
  store.slots.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  store.nextSlot = (slotIndex % MAX_BACKUP_SLOTS) + 1;
  writeLocalBackupStore(userId, store);
  state.lastLocalBackupAt = nowMs;
  return true;
}

// ============================================================================
// SESSION CLAIM (1 Active Device per Cloud Account)
// ============================================================================
export async function claimCloudSessionForUser(user, deviceInfo = '') {
  const uid = user && user.id ? user.id : 'guest_offline';
  const isCloud = !!(user && !user.isGuest && rpcTransport && rpcTransport.hasCloudAuth && rpcTransport.hasCloudAuth());

  state.userId = uid;
  state.isCloudUser = isCloud;
  state.sessionLocked = false;
  state.conflictState = null;
  state.retryAfterUntil = 0;
  state.lastError = null;

  if (!isCloud) {
    state.sessionToken = null;
    state.saveRevision = 1;
    state.syncStatus = 'guest_local';
    return { ok: true, mode: 'guest_local', payload: null };
  }

  const dev = deviceInfo || (typeof navigator !== 'undefined' ? (navigator.userAgent || '').slice(0, 96) : 'node');
  try {
    const res = await rpcTransport.claimSession(dev);
    if (res && res.ok) {
      state.sessionToken = res.session_token;
      state.saveRevision = Number(res.save_revision ?? 1);
      state.lastCloudSaveAt = res.last_cloud_save_at ? new Date(res.last_cloud_save_at).getTime() : 0;
      state.syncStatus = 'cloud_synced';
      return {
        ok: true,
        mode: 'cloud',
        sessionToken: state.sessionToken,
        saveRevision: state.saveRevision,
        payload: res.payload || null,
      };
    }
    state.syncStatus = 'offline_pending';
    return { ok: false, mode: 'fallback', error: res?.error || 'Không khởi tạo được phiên Cloud.' };
  } catch (err) {
    state.lastError = String(err?.message || err);
    state.syncStatus = 'offline_pending';
    return { ok: false, mode: 'offline', error: state.lastError };
  }
}

// ============================================================================
// SMART HYBRID SAVE (Instant Local + 60s Periodic Cloud / Instant Milestone Cloud)
// ============================================================================
export async function saveLocalSmart(G, reason = 'auto', nowMs = Date.now()) {
  const payload = buildSavePayload(G);
  if (!payload) return { ok: false, payload: null };
  const uid = payload.userId || 'guest_offline';

  // Snapshot previous local save before overwriting when due
  const prevLocal = await LocalStorageSaveAdapter.loadGameState(uid);
  if (prevLocal) {
    maybeSnapshotLocalBackup(uid, prevLocal, reason, nowMs, false);
  }

  payload.saveRevision = state.saveRevision;
  const localOk = await LocalStorageSaveAdapter.saveGameState(uid, payload);
  state.lastLocalSaveAt = nowMs;
  state.dirty = true;
  if (!state.isCloudUser) {
    state.syncStatus = 'guest_local';
  } else if (!state.sessionLocked && !state.conflictState) {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    state.syncStatus = isOnline ? 'pending_sync' : 'offline_pending';
  }
  return { ok: localOk, payload };
}

async function pushCloudSmart(G, payload, { isMilestone = false, reason = 'periodic', keepalive = false, nowMs = Date.now() } = {}) {
  if (!state.isCloudUser || !rpcTransport) {
    return { ok: true, localOnly: true };
  }
  if (state.sessionLocked) {
    return { ok: false, code: 'SESSION_REPLACED', blocked: true };
  }
  if (state.conflictState) {
    return { ok: false, code: 'REVISION_CONFLICT', blocked: true };
  }
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    state.syncStatus = 'offline_pending';
    return { ok: false, code: 'OFFLINE', queued: true };
  }
  if (nowMs < state.retryAfterUntil) {
    state.syncStatus = 'rate_limited';
    if (isMilestone) state.pendingMilestoneReason = reason;
    return { ok: false, code: 'RATE_LIMITED', retryAfterMs: state.retryAfterUntil - nowMs };
  }
  if (state.inFlight && !keepalive) {
    if (isMilestone) state.pendingMilestoneReason = reason;
    return { ok: false, code: 'IN_FLIGHT', queued: true };
  }

  // Ensure session token exists before calling smart_save_player
  if (!state.sessionToken && G && G.user && !G.user.isGuest) {
    await claimCloudSessionForUser(G.user);
    if (!state.sessionToken) {
      state.syncStatus = 'offline_pending';
      return { ok: false, code: 'NO_SESSION' };
    }
  }

  state.inFlight = !keepalive;
  state.lastCloudAttemptAt = nowMs;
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
      state.pendingMilestoneReason = null;
      state.retryAfterUntil = 0;
      state.lastCloudSaveAt = nowMs;
      state.syncStatus = 'cloud_synced';
      state.lastError = null;
      return { ok: true, saveRevision: state.saveRevision, backedUp: !!res.backed_up };
    }

    const code = res?.code || 'CLOUD_ERROR';
    if (code === 'SESSION_REPLACED') {
      state.sessionLocked = true;
      state.syncStatus = 'session_replaced';
      state.lastError = res?.error || 'Tài khoản vừa đăng nhập ở thiết bị khác.';
      if (uiHandlers.onSessionReplaced) uiHandlers.onSessionReplaced(G, state.lastError);
      else showSessionReplacedOverlay(G);
      return { ok: false, code: 'SESSION_REPLACED' };
    }

    if (code === 'REVISION_CONFLICT') {
      state.conflictState = {
        serverRevision: Number(res.server_revision ?? state.saveRevision),
        serverPayload: res.server_payload || null,
        lastCloudSaveAt: res.last_cloud_save_at || null,
      };
      state.syncStatus = 'revision_conflict';
      state.lastError = 'Phát hiện bản lưu Cloud mới hơn bản hiện tại.';
      if (uiHandlers.onRevisionConflict) uiHandlers.onRevisionConflict(G, state.conflictState);
      else showRevisionConflictOverlay(G, state.conflictState);
      return { ok: false, code: 'REVISION_CONFLICT', serverRevision: state.conflictState.serverRevision };
    }

    if (code === 'RATE_LIMITED') {
      const waitSec = Math.max(1, Number(res.retry_after_sec ?? 5));
      state.retryAfterUntil = nowMs + waitSec * 1000;
      state.syncStatus = 'rate_limited';
      if (isMilestone) state.pendingMilestoneReason = reason;
      return { ok: false, code: 'RATE_LIMITED', retryAfterSec: waitSec };
    }

    if (code === 'SANITY_REJECTED') {
      state.syncStatus = 'sanity_rejected';
      state.lastError = res?.error || 'Bản lưu không qua kiểm định máy chủ.';
      state.retryAfterUntil = nowMs + 60_000; // stop rapid retries
      if (G && typeof G.say === 'function') {
        G.say('⚠️ Máy chủ tạm từ chối đồng bộ bản lưu bất thường — dữ liệu cục bộ vẫn được giữ nguyên.', 4.5);
      }
      return { ok: false, code: 'SANITY_REJECTED' };
    }

    state.syncStatus = 'offline_pending';
    state.lastError = res?.error || code;
    return { ok: false, code };
  } catch (err) {
    state.lastError = String(err?.message || err);
    state.syncStatus = 'offline_pending';
    return { ok: false, code: 'NETWORK_ERROR', error: state.lastError };
  } finally {
    if (!keepalive) state.inFlight = false;
  }
}

// Golden Milestone Immediate Save (Breakthrough, Market Trade, Forge Enhance, Divine Drop, Tab Hide)
export async function saveNowMilestone(G, reason = 'milestone', opts = {}) {
  const nowMs = opts.nowMs ?? Date.now();
  const local = await saveLocalSmart(G, reason, nowMs);
  if (!local.ok || !local.payload) return { ok: false, code: 'LOCAL_SAVE_FAILED' };
  if (!state.isCloudUser) return { ok: true, localOnly: true };
  return pushCloudSmart(G, local.payload, {
    isMilestone: true,
    reason,
    keepalive: !!opts.keepalive,
    nowMs,
  });
}

// Called from main loop / periodic timer — syncs Cloud ONLY every 60s when dirty (or after rate-limit cooldown)
export async function tickSmartSave(G, nowMs = Date.now()) {
  if (!G || !G.P) return { skipped: true };
  if (!state.isCloudUser || !state.dirty || state.sessionLocked || state.conflictState || state.inFlight) {
    return { skipped: true };
  }
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    state.syncStatus = 'offline_pending';
    return { skipped: true, offline: true };
  }
  if (nowMs < state.retryAfterUntil) return { skipped: true, rateLimited: true };

  const hasQueuedMilestone = !!state.pendingMilestoneReason;
  const elapsed = nowMs - state.lastCloudAttemptAt;
  if (!hasQueuedMilestone && state.lastCloudAttemptAt > 0 && elapsed < PERIODIC_CLOUD_SAVE_MS) {
    return { skipped: true };
  }

  const payload = buildSavePayload(G);
  if (!payload) return { skipped: true };
  const reason = state.pendingMilestoneReason || 'periodic';
  return pushCloudSmart(G, payload, {
    isMilestone: hasQueuedMilestone,
    reason,
    nowMs,
  });
}

// Online reconnect handler: safely syncs pending dirty state (still honoring save_revision!)
export async function syncOnReconnect(G, nowMs = Date.now()) {
  if (!G || !G.P || !state.isCloudUser || state.sessionLocked || state.conflictState) return { skipped: true };
  if (!state.dirty) {
    state.syncStatus = 'cloud_synced';
    return { skipped: true, alreadyClean: true };
  }
  const payload = buildSavePayload(G);
  if (!payload) return { skipped: true };
  return pushCloudSmart(G, payload, {
    isMilestone: !!state.pendingMilestoneReason,
    reason: state.pendingMilestoneReason || 'reconnect_sync',
    nowMs,
  });
}

// Resolve REVISION_CONFLICT by adopting newer server payload safely
export async function acceptServerConflictSave(G) {
  if (!state.conflictState) return false;
  const { serverRevision, serverPayload } = state.conflictState;
  state.saveRevision = Number(serverRevision ?? state.saveRevision);
  state.conflictState = null;
  state.dirty = false;
  state.syncStatus = 'cloud_synced';
  if (serverPayload && state.userId) {
    const migrated = migrateLoadedData(serverPayload);
    await LocalStorageSaveAdapter.saveGameState(state.userId, migrated);
    if (uiHandlers.onApplyPayload) uiHandlers.onApplyPayload(G, migrated);
  }
  return true;
}

// ============================================================================
// 3-SLOT BACKUP LIST & SAFE RESTORE (CLOUD + LOCAL GUEST FALLBACK)
// ============================================================================
export async function listSaveBackups(G) {
  const uid = (G && G.user && G.user.id) || state.userId || 'guest_offline';
  if (state.isCloudUser && rpcTransport && rpcTransport.listBackups && !state.sessionLocked) {
    try {
      const res = await rpcTransport.listBackups();
      if (res && res.ok && Array.isArray(res.backups)) {
        return { ok: true, source: 'cloud', backups: res.backups };
      }
    } catch { /* fallback to local */ }
  }
  const store = readLocalBackupStore(uid);
  return {
    ok: true,
    source: 'local',
    backups: store.slots.map((s) => ({
      slot_index: s.slot_index,
      save_revision: s.save_revision,
      schema_version: s.schema_version,
      reason: s.reason,
      created_at: s.created_at,
      char_name: s.char_name,
      lv: s.lv,
      gold: s.gold,
    })),
  };
}

export async function restoreSaveBackupSlot(G, slotIndex, nowMs = Date.now()) {
  const uid = (G && G.user && G.user.id) || state.userId || 'guest_offline';
  const slot = Number(slotIndex);
  if (!Number.isInteger(slot) || slot < 1 || slot > MAX_BACKUP_SLOTS) {
    return { ok: false, error: 'Mốc dự phòng không hợp lệ (1–3).' };
  }

  if (state.isCloudUser && rpcTransport && rpcTransport.restoreBackup) {
    if (state.sessionLocked) {
      return { ok: false, code: 'SESSION_REPLACED', error: 'Phiên đã bị khóa do đăng nhập ở thiết bị khác.' };
    }
    try {
      const res = await rpcTransport.restoreBackup(slot, state.sessionToken);
      if (res && res.ok && res.payload) {
        state.saveRevision = Number(res.save_revision ?? (state.saveRevision + 1));
        state.conflictState = null;
        state.dirty = false;
        state.syncStatus = 'cloud_synced';
        const migrated = migrateLoadedData(res.payload);
        await LocalStorageSaveAdapter.saveGameState(uid, migrated);
        if (uiHandlers.onApplyPayload) uiHandlers.onApplyPayload(G, migrated);
        return { ok: true, source: 'cloud', saveRevision: state.saveRevision, payload: migrated };
      }
      if (res && res.code === 'SESSION_REPLACED') {
        state.sessionLocked = true;
        state.syncStatus = 'session_replaced';
        showSessionReplacedOverlay(G);
      }
      return { ok: false, code: res?.code || 'RESTORE_FAILED', error: res?.error || 'Không thể khôi phục mốc sao lưu Cloud.' };
    } catch (err) {
      return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
    }
  }

  // Local 3-slot backup restore (Guest / Offline)
  const store = readLocalBackupStore(uid);
  const target = store.slots.find((s) => s.slot_index === slot);
  if (!target || !target.payload) {
    return { ok: false, error: 'Không tìm thấy mốc sao lưu cục bộ này.' };
  }
  // Snapshot current state into adjacent slot BEFORE restoring!
  const currentPayload = G && G.P ? buildSavePayload(G) : null;
  if (currentPayload) {
    const preSlot = (slot % MAX_BACKUP_SLOTS) + 1;
    store.slots = store.slots.filter((s) => s.slot_index !== preSlot);
    store.slots.push({
      slot_index: preSlot,
      save_revision: state.saveRevision,
      schema_version: currentPayload.v || 20,
      reason: 'pre_restore',
      created_at: new Date(nowMs).toISOString(),
      char_name: currentPayload.P?.name || 'Tu Sĩ',
      lv: currentPayload.P?.lv || 1,
      gold: currentPayload.P?.gold || 0,
      payload: JSON.parse(JSON.stringify(currentPayload)),
    });
    writeLocalBackupStore(uid, store);
  }

  const migrated = migrateLoadedData(JSON.parse(JSON.stringify(target.payload)));
  state.saveRevision += 1;
  await LocalStorageSaveAdapter.saveGameState(uid, migrated);
  if (uiHandlers.onApplyPayload) uiHandlers.onApplyPayload(G, migrated);
  return { ok: true, source: 'local', saveRevision: state.saveRevision, payload: migrated };
}

// ============================================================================
// CREAM-GOLD PROTECTION DIALOGS (SESSION_REPLACED & REVISION_CONFLICT)
// ============================================================================
function mountGuardModal(id, title, bodyHtml, onBind) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById(id);
  if (el) el.remove();
  el = document.createElement('div');
  el.id = id;
  el.className = 'ui-page-backdrop';
  el.style.zIndex = '99995';
  el.innerHTML = `
    <div class="ui-suboverlay-card" style="max-width:440px;width:92%;padding:18px 20px;border:2px solid #A88032;box-shadow:0 12px 32px rgba(30,18,5,0.45)">
      <div style="font-family:'Times New Roman',Georgia,serif;font-size:18px;font-weight:800;color:#7C1D12;margin-bottom:10px">${title}</div>
      <div style="font-size:13.5px;line-height:1.5;color:#1D1409;margin-bottom:16px">${bodyHtml}</div>
      <div id="${id}_actions" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"></div>
    </div>
  `;
  document.body.appendChild(el);
  if (onBind) onBind(el, el.querySelector(`#${id}_actions`));
}

export function showSessionReplacedOverlay(G) {
  mountGuardModal(
    'smartSaveSessionReplacedModal',
    '🔒 Phiên Đăng Nhập Đã Bị Thay Thế',
    'Tài khoản vừa đăng nhập ở thiết bị khác — Phiên hiện tại đã tạm dừng mọi lệnh lưu Cloud để bảo vệ dữ liệu của bạn không bị ghi đè.',
    (el, actions) => {
      actions.innerHTML = `
        <button type="button" id="ssReloadBtn" class="ui-btn ui-btn-gold">🔄 Tải lại trang</button>
        <button type="button" id="ssReloginBtn" class="ui-btn ui-btn-sec">🚪 Đăng nhập lại</button>
      `;
      actions.querySelector('#ssReloadBtn').onclick = () => { location.reload(); };
      actions.querySelector('#ssReloginBtn').onclick = () => {
        el.remove();
        G?.logoutAccount?.();
      };
    }
  );
}

export function showRevisionConflictOverlay(G, conflict) {
  const srvLv = conflict?.serverPayload?.P?.lv || '?';
  const srvGold = conflict?.serverPayload?.P?.gold != null ? Number(conflict.serverPayload.P.gold).toLocaleString('vi-VN') : '?';
  const srvRev = escapeHtml(String(conflict?.serverRevision ?? '?'));
  mountGuardModal(
    'smartSaveConflictModal',
    '⚠️ Phát Hiện Bản Lưu Cloud Mới Hơn',
    `Máy chủ đang giữ bản lưu mới hơn (<b>Phiên bản #${srvRev}</b> · Cấp <b>${escapeHtml(String(srvLv))}</b> · <b>${escapeHtml(String(srvGold))} LT</b>). Để tránh ghi đè mất tiến trình mới, hệ thống đã tạm ngừng ghi từ bản cũ.`,
    (el, actions) => {
      actions.innerHTML = `
        <button type="button" id="ssLoadCloudBtn" class="ui-btn ui-btn-jade">☁️ Tải bản Cloud mới nhất</button>
        <button type="button" id="ssDismissConflictBtn" class="ui-btn ui-btn-sec">Đóng (chơi cục bộ)</button>
      `;
      actions.querySelector('#ssLoadCloudBtn').onclick = async () => {
        await acceptServerConflictSave(G);
        el.remove();
        G?.say?.('☁️ Đã đồng bộ & khôi phục bản lưu Cloud mới nhất!', 3.5);
      };
      actions.querySelector('#ssDismissConflictBtn').onclick = () => { el.remove(); };
    }
  );
}
