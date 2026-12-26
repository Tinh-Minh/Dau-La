// ============================================================================
// REAL PLAYER INTERACTION ENGINE: PRIVACY MASKING + 7 LIVE MULTIPLAYER ACTIONS
// (v2.9.0 — 100% Real Realtime + Supabase DB wiring, ZERO stubbed handlers!)
//
// Features:
//   1. `maskRemotePlayerInfo(rp)`: Masks Level, Realm, Dao Hanh, Class & HP to
//      `******` whenever target enables Hide toggles in Settings (`visibilityPrefs`).
//   2. 1v1 Duel (`duel_invite`, 15s prompt, 3-2-1 countdown, ring boundary, 1 HP safe finish, 0 PK penalty).
//   3. PK Red Toggle (`10s` anti-flicker cooldown, safe-zone warning, instant appearance sync).
//   4. Party System (max 5 members, 15s prompt, live HUD widget, 100% friendly-fire block, EXP share).
//   5. 1-1 Atomic Trade (delegated to `tradeUI.js` with 2-signature lock/confirm anti-scam).
//   6. Friends System (Supabase `rpc_friend_*` + Realtime invite prompt + live status sync).
//   7. Wave Emote (`3s` cooldown, wave bubble + floating 👋 VFX synced to everyone nearby).
//   8. Private Whisper (persists to `public.private_messages` via `privateChatService` + Realtime `private_dm`).
// ============================================================================

import { realmLabel } from '../config/constants.js';
import { inCity } from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { isTabHidden } from '../core/tabLifecycleManager.js';
import { showToast } from '../core/uiManager.js';
import { escapeHtml, sanitizeEntityName } from '../core/sanitize.js';
import { normalizeVisibilityPrefs, areAllVisibilityHidden } from '../render/cultivationAuraSystem.js';
import { privateChatService } from '../services/privateChatService.js';
import { pushLocalSystemMessage } from '../services/chatService.js';
import { syncPartyChatMembership, clearAndHidePartyChat } from './partyChatSystem.js';

export const DUEL_INVITE_TIMEOUT_MS = 15_000;
export const DUEL_COUNTDOWN_MS = 3_000;
export const DUEL_RING_RADIUS = 420;
export const DUEL_RING_OUT_GRACE_MS = 5_000;
export const PARTY_MAX_MEMBERS = 5;
export const PK_TOGGLE_COOLDOWN_MS = 10_000;
export const WAVE_COOLDOWN_MS = 3_000;

let _socialTransport = null;
let _rtHooks = {
  broadcast: null,
  getSelfId: null,
  broadcastAppearance: null,
};
let _uiHooks = {
  refreshOpenMenu: null,
  openDuelPrompt: null,
  openPartyPrompt: null,
  openFriendPrompt: null,
  openTradePrompt: null,
  openTradeWindow: null,
};

function safeToast(msg, type = 'info', dur = 3000) {
  if (typeof document !== 'undefined') showToast(msg, type, dur);
}

function normId(id) {
  return String(id || '').trim().toLowerCase();
}

export function setSocialInteractionTransport(transport) {
  _socialTransport = transport || null;
}

export function getSocialInteractionTransport() {
  return _socialTransport;
}

export function setInteractionRealtimeHooks({ broadcast, getSelfId, broadcastAppearance } = {}) {
  if (typeof broadcast === 'function') _rtHooks.broadcast = broadcast;
  if (typeof getSelfId === 'function') _rtHooks.getSelfId = getSelfId;
  if (typeof broadcastAppearance === 'function') _rtHooks.broadcastAppearance = broadcastAppearance;
}

export function setInteractionUiHooks(hooks = {}) {
  Object.assign(_uiHooks, hooks);
}

export function getActorId(G) {
  if (G?.user?.id) return String(G.user.id).trim();
  if (_rtHooks.getSelfId) return String(_rtHooks.getSelfId(G) || '').trim();
  return G?._guestRtId ? String(G._guestRtId).trim() : '';
}

function emitRt(evt, payload) {
  return _rtHooks.broadcast ? _rtHooks.broadcast(evt, payload) : false;
}

// ============================================================================
// 1. STRICT PRIVACY MASKING (`******` WHEN TARGET ENABLES HIDE IN SETTINGS)
// ============================================================================
export function maskRemotePlayerInfo(rp) {
  if (!rp) return null;
  const rawVis = rp.visibilityPrefs || null;
  const vis = normalizeVisibilityPrefs(rawVis);
  const hideAll = Boolean(rawVis?.hideAll) || areAllVisibilityHidden(vis);

  const hideLevel = hideAll || !vis.showLevel;
  const hideRealm = hideAll || !vis.showRealm;
  const hideClass = hideAll;
  const hidePowerAndHp = hideAll || !vis.showRealm;

  const rawHp = Math.max(0, Math.round(Number(rp.hp) || 0));
  const rawMhp = Math.max(1, Math.round(Number(rp.mhp) || 100));
  const hpPct = hidePowerAndHp ? 100 : Math.max(0, Math.min(100, Math.round((rawHp / rawMhp) * 100)));

  return {
    id: String(rp.id || ''),
    name: String(rp.name || 'Tu Sĩ'),
    sectName: rp.sectName ? String(rp.sectName) : '',
    pkMode: rp.pkMode === 'pk' ? 'pk' : 'peace',
    hideAll,
    hideLevel,
    hideRealm,
    hideClass,
    hidePowerAndHp,
    levelText: hideLevel ? 'Lv.******' : `Lv.${rp.lv || 1}`,
    realmText: hideRealm ? '******' : String(rp.realm || realmLabel(rp.lv || 1)),
    classText: hideClass ? '******' : String(rp.soulName || 'Tán Tu'),
    daoHanhText: hidePowerAndHp ? 'ĐH: ******' : `ĐH: ${Math.max(0, Math.round(Number(rp.daoHanh) || 0)).toLocaleString('vi-VN')}`,
    combatPowerText: hidePowerAndHp ? '******' : String(Math.max(0, Math.round(Number(rp.combatPower) || 0)).toLocaleString('vi-VN')),
    hpText: hidePowerAndHp ? 'HP: ****** / ******' : `HP: ${rawHp} / ${rawMhp}`,
    hpPct,
    hpBarStyle: hidePowerAndHp
      ? 'background:linear-gradient(90deg,#64748B,#94A3B8)'
      : 'background:linear-gradient(90deg,#B32424,#1B7A3B)',
  };
}

export function notifyRemoteAppearanceChanged(G, targetId) {
  if (_uiHooks.refreshOpenMenu) {
    _uiHooks.refreshOpenMenu(G, targetId);
  }
}

// ============================================================================
// 2. PK RED MODE TOGGLE (10s ANTI-FLICKER COOLDOWN + SAFE ZONE CHECK + LIVE SYNC)
// ============================================================================
export function togglePkRedMode(G, nowMs = Date.now()) {
  if (!G || !G.P) return { ok: false, error: 'Chưa vào game.' };
  const inSafeZone = Boolean(G.isSafe?.() || inCity(G.P.x, G.P.y));
  const nextMode = G.pkMode === 'pk' ? 'peace' : 'pk';

  if (nextMode === 'pk' && inSafeZone) {
    G.say?.('🕊️ Đang trong Vùng An Toàn (Thành Trì) — không thể bật PK Đỏ tấn công ở đây!', 3.6);
    safeToast('🕊️ Vùng An Toàn: ra ngoài dã ngoại mới có thể bật PK Đỏ!', 'info', 3000);
    return { ok: false, code: 'IN_SAFE_ZONE', pkMode: G.pkMode || 'peace' };
  }

  const cdUntil = Number(G._pkToggleCooldownUntil || 0);
  if (nowMs < cdUntil) {
    const rem = Math.ceil((cdUntil - nowMs) / 1000);
    G.say?.(`⏳ Vui lòng chờ ${rem}s trước khi đổi trạng thái PK!`, 2.4);
    return { ok: false, code: 'COOLDOWN', remainingSec: rem, pkMode: G.pkMode || 'peace' };
  }

  G.pkMode = nextMode;
  G._pkToggleCooldownUntil = nowMs + PK_TOGGLE_COOLDOWN_MS;
  _rtHooks.broadcastAppearance?.(G);
  audio.playUI?.();
  G.say?.(
    nextMode === 'pk'
      ? '💀 Đã BẬT chế độ PK Đỏ! Có thể giao chiến ngoài Vùng An Toàn (không đánh nhầm đồng đội).'
      : '🕊️ Đã TẮT PK Đỏ — trở về chế độ Hòa Bình.',
    3.8,
  );
  return { ok: true, pkMode: nextMode };
}

// ============================================================================
// 3. 1v1 DUEL SYSTEM (15s INVITE -> 3-2-1 COUNTDOWN -> RING -> 1 HP SAFE END)
// ============================================================================
export function sendDuelInvite(G, rp, nowMs = Date.now()) {
  if (!G || !G.P || !rp) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
  const selfId = getActorId(G);
  if (!selfId || normId(selfId) === normId(rp.id)) return { ok: false, code: 'SELF_TARGET', error: 'Không thể tự tỉ thí với mình.' };
  if (G.activeDuel) return { ok: false, code: 'ALREADY_IN_DUEL', error: 'Bạn đang trong một trận Tỉ Thí khác!' };
  if (G.dungeon || G.inHomestead || G.inSect) {
    return { ok: false, code: 'WRONG_MAP', error: 'Hãy ra ngoài Đại Lục để mời Tỉ Thí 1v1!' };
  }
  const dist = Math.hypot((rp.x || 0) - G.P.x, (rp.y || 0) - G.P.y);
  if (dist > 950) {
    G.say?.(`⚔️ ${rp.name} ở quá xa (${Math.round(dist)}px) — hãy lại gần hơn để mời Tỉ Thí!`, 3.0);
    return { ok: false, code: 'TOO_FAR', error: 'Đối phương ở quá xa.' };
  }
  G._pendingDuelOut = { toId: rp.id, toName: rp.name, sentAt: nowMs, expiresAt: nowMs + DUEL_INVITE_TIMEOUT_MS };
  emitRt('pk_duel_req', {
    fromId: selfId,
    fromName: G.P.name,
    fromLv: G.P.lv || 1,
    fromX: Math.round(G.P.x),
    fromY: Math.round(G.P.y),
    toId: rp.id,
    expiresAt: nowMs + DUEL_INVITE_TIMEOUT_MS,
  });
  G.say?.(`⚔️ Đã gửi lời mời Tỉ Thí (1v1) tới ${rp.name} — đang chờ phản hồi (15s)...`, 3.8);
  return { ok: true };
}

export function startActiveDuel(G, { duelId = null, targetId, targetName, centerX, centerY, startedAt = Date.now() }) {
  const selfId = getActorId(G);
  const tid = String(targetId);
  const pairKey = [normId(selfId), normId(tid)].sort().join('_');
  const resolvedDuelId = duelId ? String(duelId) : `duel_${pairKey}_${startedAt}`;
  G.activeDuel = {
    duelId: resolvedDuelId,
    targetId: tid,
    targetName: sanitizeEntityName(targetName || 'Đối thủ', 'Đối thủ', 32),
    centerX: Number.isFinite(Number(centerX)) ? Number(centerX) : G.P.x,
    centerY: Number.isFinite(Number(centerY)) ? Number(centerY) : G.P.y,
    radius: DUEL_RING_RADIUS,
    startedAt,
    countdownEndsAt: startedAt + DUEL_COUNTDOWN_MS,
    outOfRingSince: null,
    lastCountdownNum: 4,
    active: false,
  };
  G._pendingDuelOut = null;
  _rtHooks.broadcastAppearance?.(G);
  audio.playSkill?.();
  G.say?.(`⚔️ Trận Tỉ Thí 1v1 với ${G.activeDuel.targetName} bắt đầu sau 3 giây!`, 3.5);
  return G.activeDuel;
}

export function acceptDuelInvite(G, payload, nowMs = Date.now()) {
  if (!G || !G.P || !payload) return { ok: false };
  const selfId = getActorId(G);
  const cx = Math.round(((Number(payload.fromX) || G.P.x) + G.P.x) / 2);
  const cy = Math.round(((Number(payload.fromY) || G.P.y) + G.P.y) / 2);
  const duel = startActiveDuel(G, {
    duelId: payload.duelId || null,
    targetId: payload.fromId,
    targetName: payload.fromName,
    centerX: cx,
    centerY: cy,
    startedAt: nowMs,
  });
  emitRt('pk_duel_reply', {
    fromId: selfId,
    fromName: G.P.name,
    toId: payload.fromId,
    accepted: true,
    duelId: duel.duelId,
    centerX: cx,
    centerY: cy,
    startedAt: nowMs,
  });
  return { ok: true, duel };
}

export function declineDuelInvite(G, payload) {
  if (!G || !payload) return;
  const selfId = getActorId(G);
  emitRt('pk_duel_reply', {
    fromId: selfId,
    fromName: G.P?.name || 'Tu Sĩ',
    toId: payload.fromId,
    accepted: false,
  });
}

export function isDuelCombatLive(G, nowMs = Date.now()) {
  if (!G?.activeDuel) return false;
  return nowMs >= Number(G.activeDuel.countdownEndsAt || 0);
}

export function finishActiveDuel(G, { won = false, reason = 'ko', opponentName = null } = {}) {
  if (!G || !G.P || !G.activeDuel) return false;
  const opp = opponentName || G.activeDuel.targetName || 'Đối thủ';
  G.activeDuel = null;
  // Safe recovery: never lose items/EXP or die from a 1v1 duel!
  if ((G.P.hp || 0) <= 1) {
    G.P.hp = Math.max(1, Math.round((G.P.mhp || 100) * 0.45));
  }
  _rtHooks.broadcastAppearance?.(G);
  const msg = won
    ? `🏆 CHIẾN THẮNG! Bạn đã thắng trận Tỉ Thí 1v1 với ${opp}${reason === 'ring_out' ? ' (đối thủ rời vòng đấu)' : ''}!`
    : `⚔️ THẤT BẠI! Bạn đã thua trận Tỉ Thí 1v1 trước ${opp}${reason === 'ring_out' ? ' (rời vòng đấu quá 5s)' : ''} — giữ nguyên đồ & tu vi!`;
  G.say?.(msg, 5.5);
  safeToast(msg, won ? 'success' : 'info', 4500);
  if (won) audio.playLevelUp?.();
  return true;
}

export function updateActiveDuelState(G, nowMs = Date.now()) {
  if (!G || !G.P || !G.activeDuel) return;
  const d = G.activeDuel;
  const selfId = getActorId(G);

  // 3 - 2 - 1 - BẮT ĐẦU! countdown
  const remMs = d.countdownEndsAt - nowMs;
  if (remMs > 0) {
    const n = Math.ceil(remMs / 1000);
    if (n !== d.lastCountdownNum && n >= 1 && n <= 3) {
      d.lastCountdownNum = n;
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 54, txt: `⚔️ ${n}...`, c: '#FDE047', life: 0.9, m: 0.9 });
      }
      audio.playUI?.();
    }
    return;
  }
  if (!d.active) {
    d.active = true;
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 58, txt: '⚔️ BẮT ĐẦU!', c: '#EF4444', life: 1.2, m: 1.2 });
    }
    audio.playSkill?.();
  }

  // Ring boundary check (5s grace outside duel ring -> forfeit)
  const dist = Math.hypot(G.P.x - d.centerX, G.P.y - d.centerY);
  if (dist > d.radius) {
    if (!d.outOfRingSince) {
      d.outOfRingSince = nowMs;
      G.say?.('⚠️ Bạn đã rời vòng Tỉ Thí! Quay lại trong 5 giây kẻo bị xử thua!', 2.6);
    } else if (nowMs - d.outOfRingSince >= DUEL_RING_OUT_GRACE_MS) {
      const tid = d.targetId;
      const tname = d.targetName;
      emitRt('pk_defeat', { fromId: selfId, fromName: G.P.name, toId: tid, isDuel: true, reason: 'ring_out' });
      finishActiveDuel(G, { won: false, reason: 'ring_out', opponentName: tname });
    }
  } else {
    d.outOfRingSince = null;
  }
}

// ============================================================================
// 4. PARTY STATE MACHINE (MAX 5 MEMBERS, ZERO SELF-KICK, LIVE HUD & ISOLATED CHAT)
//
// Invariant: A player leaves a Party ONLY via:
//   (a) Explicit self click "Rời Đội" (`leaveParty`),
//   (b) Leader kicking them (`kickPartyMember`), or
//   (c) Leader disbanding the party (`disbandParty`).
// Inviting an existing member, inviting someone in another party, or receiving
// an invite while already in a party NEVER kicks or resets the current party!
// ============================================================================
export function hasActiveParty(G) {
  return Boolean(G && G.partyId && Array.isArray(G.partyMembers) && G.partyMembers.length >= 2);
}

export function isPartyLeader(G, userId = null) {
  if (!hasActiveParty(G)) return false;
  const uid = userId != null ? userId : getActorId(G);
  return Boolean(uid && normId(G.partyLeaderId) === normId(uid));
}

export function isPartyMember(G, userId) {
  if (!G || !Array.isArray(G.partyMembers) || !userId) return false;
  const uid = normId(userId);
  return G.partyMembers.some((m) => m && normId(m.id) === uid);
}

export function isTargetInAnotherParty(G, rp) {
  if (!rp || !rp.partyId) return false;
  if (hasActiveParty(G) && String(rp.partyId) === String(G.partyId)) return false;
  return true;
}

function generatePartyId(leaderId) {
  return `party_${String(leaderId || 'p').slice(0, 8)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ensureSelfInParty(G) {
  const selfId = getActorId(G);
  if (!Array.isArray(G.partyMembers)) G.partyMembers = [];
  if (selfId && !G.partyMembers.some((m) => normId(m.id) === normId(selfId))) {
    G.partyMembers.unshift({ id: selfId, name: G.P?.name || 'Tu Sĩ', isLeader: true });
  }
  if (!G.partyLeaderId && selfId) G.partyLeaderId = selfId;
  if (!G.partyId) G.partyId = generatePartyId(G.partyLeaderId || selfId);
  if (!G.myJoinedPartyAt) G.myJoinedPartyAt = Date.now();
}

export function sendPartyInvite(G, rp, nowMs = Date.now()) {
  if (!G || !G.P || !rp) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
  const selfId = getActorId(G);
  if (normId(selfId) === normId(rp.id)) {
    return { ok: false, code: 'SELF_TARGET', error: 'Không thể tự mời mình.' };
  }

  // Case 1: Target is ALREADY in our own party -> DO NOT invite, DO NOT kick or touch party!
  if (isPartyMember(G, rp.id) || (hasActiveParty(G) && rp.partyId && String(rp.partyId) === String(G.partyId))) {
    const msg = 'Người chơi này đã ở trong Tổ Đội của bạn.';
    G.say?.(`👥 ${msg}`, 3.0);
    safeToast(`👥 ${msg}`, 'info', 2800);
    return { ok: false, code: 'ALREADY_IN_MY_PARTY', error: msg };
  }

  // Case 2: Target is ALREADY in another party -> DO NOT invite, DO NOT affect our party!
  if (isTargetInAnotherParty(G, rp)) {
    const msg = 'Đối phương đã có Tổ Đội, không thể mời vào.';
    G.say?.(`👥 ${msg}`, 3.2);
    safeToast(`👥 ${msg}`, 'info', 3000);
    return { ok: false, code: 'TARGET_ALREADY_IN_PARTY', error: msg };
  }

  // Case 3: Caller is ALREADY in a party, but is NOT the Party Leader -> DO NOT leave/reset party!
  if (hasActiveParty(G) && !isPartyLeader(G, selfId)) {
    const msg = 'Bản thân đã có Tổ Đội (chỉ Đội Trưởng mới có thể mời thêm thành viên).';
    G.say?.(`👥 ${msg}`, 3.4);
    safeToast(`👥 ${msg}`, 'info', 3200);
    return { ok: false, code: 'NOT_PARTY_LEADER', error: msg };
  }

  // Case 4: Party already at max capacity (5 members)
  const curSize = Array.isArray(G.partyMembers) ? G.partyMembers.length : 1;
  if (curSize >= PARTY_MAX_MEMBERS) {
    const msg = `Tổ Đội đã đủ ${PARTY_MAX_MEMBERS} thành viên.`;
    G.say?.(`👥 ${msg}`, 3.0);
    safeToast(`👥 ${msg}`, 'info', 2800);
    return { ok: false, code: 'PARTY_FULL', error: msg };
  }

  const invitePartyId = hasActiveParty(G) ? String(G.partyId) : generatePartyId(selfId);
  G._pendingInvitePartyId = invitePartyId;

  emitRt('party_req', {
    fromId: selfId,
    fromName: G.P.name,
    fromLv: G.P.lv || 1,
    toId: rp.id,
    partyId: invitePartyId,
    expiresAt: nowMs + DUEL_INVITE_TIMEOUT_MS,
  });
  G.say?.(`👥 Đã gửi lời mời Tổ Đội tới ${rp.name} (chờ 15s)...`, 3.5);
  return { ok: true, partyId: invitePartyId };
}

export function handleIncomingPartyInvite(G, payload, openPromptFn) {
  if (!G || !G.P || !payload) return { ok: false };
  const selfId = getActorId(G);
  // Strict receiver check: if already in a party, soft-reject automatically WITHOUT affecting current party!
  if (hasActiveParty(G)) {
    const sameParty = Boolean(payload.partyId && String(payload.partyId) === String(G.partyId))
      || isPartyMember(G, payload.fromId);
    emitRt('party_invite_rejected_already_in_party', {
      fromId: selfId,
      fromName: G.P.name,
      toId: payload.fromId,
      sameParty,
      myPartyId: G.partyId,
    });
    return { ok: false, code: sameParty ? 'ALREADY_IN_MY_PARTY' : 'ALREADY_IN_PARTY', autoRejected: true };
  }
  if (typeof openPromptFn === 'function') openPromptFn(G, payload);
  return { ok: true };
}

export function handleIncomingPartyInviteRejectedAlreadyInParty(G, payload) {
  if (!G || !payload) return;
  const msg = payload.sameParty
    ? 'Người chơi này đã ở trong Tổ Đội của bạn.'
    : 'Đối phương đã có Tổ Đội, không thể vào.';
  G.say?.(`👥 ${msg}`, 3.2);
  safeToast(`👥 ${msg}`, 'info', 3000);
}

export function acceptPartyInvite(G, payload, nowMs = Date.now()) {
  if (!G || !G.P || !payload) return { ok: false };
  const selfId = getActorId(G);

  // HARD GUARD: If player is ALREADY in a party, NEVER overwrite or kick them out!
  if (hasActiveParty(G)) {
    const msg = 'Bản thân đã có Tổ Đội, hãy rời đội hiện tại trước!';
    G.say?.(`👥 ${msg}`, 3.4);
    safeToast(`👥 ${msg}`, 'error', 3200);
    emitRt('party_invite_rejected_already_in_party', {
      fromId: selfId,
      fromName: G.P.name,
      toId: payload.fromId,
      sameParty: isPartyMember(G, payload.fromId),
      myPartyId: G.partyId,
    });
    return { ok: false, code: 'SELF_ALREADY_IN_PARTY', error: msg };
  }

  const pid = String(payload.partyId || generatePartyId(payload.fromId));
  G.partyId = pid;
  G.partyLeaderId = String(payload.fromId);
  G.myJoinedPartyAt = Number(nowMs) || Date.now();
  G.partyMembers = [
    { id: String(payload.fromId), name: sanitizeEntityName(payload.fromName, 'Đội Trưởng', 32), isLeader: true },
    { id: selfId, name: G.P.name || 'Tu Sĩ', isLeader: false },
  ];
  emitRt('party_reply', {
    fromId: selfId,
    fromName: G.P.name,
    toId: payload.fromId,
    partyId: pid,
    accepted: true,
  });
  _rtHooks.broadcastAppearance?.(G);
  syncPartyChatMembership(G);
  renderPartyHud(G);
  G.say?.(`👥 Đã gia nhập Tổ Đội của ${payload.fromName}!`, 3.8);
  return { ok: true, partyId: pid, members: G.partyMembers };
}

export function declinePartyInvite(G, payload) {
  if (!G || !payload) return;
  emitRt('party_reply', {
    fromId: getActorId(G),
    fromName: G.P?.name || 'Tu Sĩ',
    toId: payload.fromId,
    accepted: false,
  });
}

export function addMemberToPartyOnAccept(G, memberId, memberName, incomingPartyId = null, nowMs = Date.now()) {
  const wasInParty = hasActiveParty(G);
  if (!wasInParty) {
    G.partyId = String(incomingPartyId || G._pendingInvitePartyId || generatePartyId(getActorId(G)));
    G.myJoinedPartyAt = Number(nowMs) || Date.now();
  }
  ensureSelfInParty(G);
  if (G.partyMembers.length >= PARTY_MAX_MEMBERS) return false;
  if (!isPartyMember(G, memberId)) {
    G.partyMembers.push({ id: String(memberId), name: sanitizeEntityName(memberName, 'Đồng Đội', 32), isLeader: false });
  }
  G._pendingInvitePartyId = null;
  broadcastPartySync(G);
  _rtHooks.broadcastAppearance?.(G);
  syncPartyChatMembership(G);
  renderPartyHud(G);
  return true;
}

export function broadcastPartySync(G) {
  if (!G || !Array.isArray(G.partyMembers) || G.partyMembers.length === 0) return;
  emitRt('party_sync', {
    fromId: getActorId(G),
    partyId: G.partyId || null,
    leaderId: G.partyLeaderId || getActorId(G),
    members: G.partyMembers.map((m) => ({ id: m.id, name: m.name, isLeader: normId(m.id) === normId(G.partyLeaderId) })),
  });
}

function resetLocalPartyState(G, reasonMsg = null) {
  G.partyId = null;
  G.partyMembers = [];
  G.partyLeaderId = null;
  G.myJoinedPartyAt = 0;
  clearAndHidePartyChat(G);
  renderPartyHud(G);
  _rtHooks.broadcastAppearance?.(G);
  if (reasonMsg) G.say?.(reasonMsg, 3.4);
}

export function applyIncomingPartySync(G, payload) {
  if (!G || !payload || !Array.isArray(payload.members)) return;
  const selfId = getActorId(G);
  const includesMe = payload.members.some((m) => normId(m.id) === normId(selfId));
  const matchesMyParty = Boolean(
    (payload.partyId && G.partyId && String(payload.partyId) === String(G.partyId))
    || isPartyMember(G, payload.fromId),
  );
  if (!includesMe) {
    // Only reset if this sync came from OUR current party (never let another party's sync kick us!)
    if (matchesMyParty) {
      resetLocalPartyState(G, '👥 Bạn đã rời khỏi Tổ Đội.');
    }
    return;
  }
  // If we were already in a DIFFERENT party, ignore foreign syncs!
  if (hasActiveParty(G) && payload.partyId && String(payload.partyId) !== String(G.partyId)) {
    return;
  }
  if (payload.partyId) G.partyId = String(payload.partyId);
  if (!G.myJoinedPartyAt) G.myJoinedPartyAt = Date.now();
  G.partyLeaderId = String(payload.leaderId || payload.members[0]?.id || '');
  G.partyMembers = payload.members.slice(0, PARTY_MAX_MEMBERS).map((m) => ({
    id: String(m.id),
    name: sanitizeEntityName(m.name, 'Đồng Đội', 32),
    isLeader: normId(m.id) === normId(G.partyLeaderId),
  }));
  if (G.partyMembers.length < 2) {
    resetLocalPartyState(G, '👥 Tổ Đội đã giải tán.');
    return;
  }
  _rtHooks.broadcastAppearance?.(G);
  syncPartyChatMembership(G);
  renderPartyHud(G);
}

export function leaveParty(G) {
  if (!G || !Array.isArray(G.partyMembers) || G.partyMembers.length === 0) return false;
  const selfId = getActorId(G);
  const oldPartyId = G.partyId;
  const remaining = G.partyMembers.filter((m) => normId(m.id) !== normId(selfId));
  const nextLeader = remaining[0]?.id || null;
  if (remaining.length >= 2) {
    emitRt('party_sync', {
      fromId: selfId,
      partyId: oldPartyId,
      leaderId: nextLeader,
      members: remaining,
    });
  } else {
    emitRt('party_disbanded', {
      fromId: selfId,
      fromName: G.P?.name || 'Tu Sĩ',
      partyId: oldPartyId,
      reason: 'too_few_members',
    });
  }
  resetLocalPartyState(G, '👥 Bạn đã rời khỏi Tổ Đội.');
  return true;
}

export function disbandParty(G) {
  const selfId = getActorId(G);
  if (!G || !hasActiveParty(G) || !isPartyLeader(G, selfId)) return false;
  const oldPartyId = G.partyId;
  emitRt('party_disbanded', {
    fromId: selfId,
    fromName: G.P?.name || 'Đội Trưởng',
    partyId: oldPartyId,
    reason: 'leader_disband',
  });
  resetLocalPartyState(G, '👥 Đã giải tán Tổ Đội và xóa sạch lịch sử Chat Nhóm.');
  return true;
}

export function handleIncomingPartyDisbanded(G, payload) {
  if (!G || !payload) return false;
  if (!hasActiveParty(G)) return false;
  const samePid = payload.partyId && String(payload.partyId) === String(G.partyId);
  const fromTeammate = isPartyMember(G, payload.fromId);
  if (!samePid && !fromTeammate) return false;
  resetLocalPartyState(G, `👥 Tổ Đội đã được giải tán bởi ${sanitizeEntityName(payload.fromName || 'Đội Trưởng', 'Đội Trưởng', 28)}.`);
  return true;
}

export function kickPartyMember(G, targetId) {
  const selfId = getActorId(G);
  if (!G || !isPartyLeader(G, selfId)) return false;
  const oldPartyId = G.partyId;
  G.partyMembers = (G.partyMembers || []).filter((m) => normId(m.id) !== normId(targetId));
  if (G.partyMembers.length <= 1) {
    emitRt('party_disbanded', {
      fromId: selfId,
      fromName: G.P?.name || 'Đội Trưởng',
      partyId: oldPartyId,
      reason: 'too_few_members',
    });
    resetLocalPartyState(G, '👥 Tổ Đội đã giải tán vì không đủ thành viên.');
    return true;
  }
  broadcastPartySync(G);
  renderPartyHud(G);
  return true;
}

export function transferPartyLeader(G, targetId) {
  const selfId = getActorId(G);
  if (!G || !isPartyLeader(G, selfId) || !isPartyMember(G, targetId)) return false;
  G.partyLeaderId = String(targetId);
  G.partyMembers.forEach((m) => { m.isLeader = normId(m.id) === normId(targetId); });
  broadcastPartySync(G);
  _rtHooks.broadcastAppearance?.(G);
  renderPartyHud(G);
  return true;
}

export function sharePartyKillReward(G, expGain, monsterKind = '') {
  if (!G || !G.P || !Array.isArray(G.partyMembers) || G.partyMembers.length < 2) return;
  const selfId = getActorId(G);
  const shareExp = Math.max(1, Math.round((Number(expGain) || 0) * 0.3));
  emitRt('party_exp_share', {
    fromId: selfId,
    fromName: G.P.name,
    x: Math.round(G.P.x),
    y: Math.round(G.P.y),
    exp: shareExp,
    monsterKind: String(monsterKind || ''),
  });
}

export function handleIncomingPartyExpShare(G, payload) {
  if (!G || !G.P || !payload || !isPartyMember(G, payload.fromId)) return;
  const dist = Math.hypot((Number(payload.x) || 0) - G.P.x, (Number(payload.y) || 0) - G.P.y);
  if (dist > 1450) return;
  const exp = Math.max(1, Math.min(5000, Math.round(Number(payload.exp) || 0)));
  G.gainXP?.(exp);
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 42, txt: `+${exp} Tu Vi (Tổ Đội)`, c: '#6EE7B7', life: 1.1, m: 1.1 });
  }
}

export function renderPartyHud(G) {
  if (typeof document === 'undefined' || !G) return;
  let el = document.getElementById('partyHudBox');
  const members = Array.isArray(G.partyMembers) ? G.partyMembers : [];
  if (members.length < 2) {
    if (el) el.hidden = true;
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'partyHudBox';
    el.style.cssText = 'position:fixed;left:12px;top:156px;z-index:20;width:186px;background:rgba(20,14,8,0.86);border:1.5px solid #C29F52;border-radius:8px;padding:6px 8px;color:#FFFBE2;font-family:Tahoma,sans-serif;font-size:11px;box-shadow:0 4px 14px rgba(0,0,0,0.45);pointer-events:auto';
    document.body.appendChild(el);
  }
  el.hidden = false;
  const selfId = getActorId(G);
  const amLeader = normId(G.partyLeaderId) === normId(selfId);

  const rows = members.map((m) => {
    const isMe = normId(m.id) === normId(selfId);
    const rp = isMe ? G.P : G.remotePlayers?.get(m.id);
    const hp = Math.max(0, Math.round(Number(rp?.hp ?? 100)));
    const mhp = Math.max(1, Math.round(Number(rp?.mhp ?? 100)));
    const pct = Math.max(0, Math.min(100, Math.round((hp / mhp) * 100)));
    const crown = normId(m.id) === normId(G.partyLeaderId) ? '👑 ' : '';
    const actBtns = (amLeader && !isMe)
      ? `<span style="display:inline-flex;gap:3px"><button type="button" data-p-lead="${escapeHtml(m.id)}" title="Chuyển Đội Trưởng" style="background:#8A4B0E;color:#fff;border:none;border-radius:3px;padding:0 4px;font-size:9px;cursor:pointer">👑</button><button type="button" data-p-kick="${escapeHtml(m.id)}" title="Đuổi" style="background:#94291A;color:#fff;border:none;border-radius:3px;padding:0 4px;font-size:9px;cursor:pointer">✕</button></span>`
      : '';
    return `<div style="margin-top:4px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
        <span style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:118px">${crown}${escapeHtml(m.name)}</span>
        ${actBtns}
      </div>
      <div style="height:5px;background:#3B2D1E;border-radius:3px;overflow:hidden;margin-top:2px">
        <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#16A34A,#4ADE80)"></div>
      </div>
    </div>`;
  }).join('');

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(194,159,82,0.45);padding-bottom:3px;gap:4px">
      <b style="color:#FDE047;white-space:nowrap">👥 Tổ Đội (${members.length}/${PARTY_MAX_MEMBERS})</b>
      <span style="display:inline-flex;gap:3px">
        ${amLeader ? '<button type="button" id="partyHudDisbandBtn" title="Giải tán Tổ Đội" style="background:#7C1D12;color:#FFF;border:none;border-radius:4px;padding:1px 5px;font-size:9.5px;font-weight:700;cursor:pointer">Giải Tán</button>' : ''}
        <button type="button" id="partyHudLeaveBtn" style="background:#94291A;color:#FFF;border:none;border-radius:4px;padding:1px 5px;font-size:9.5px;font-weight:700;cursor:pointer">Rời</button>
      </span>
    </div>
    ${rows}
  `;
  el.querySelector('#partyHudLeaveBtn')?.addEventListener('click', () => leaveParty(G));
  el.querySelector('#partyHudDisbandBtn')?.addEventListener('click', () => disbandParty(G));
  el.querySelectorAll('[data-p-kick]').forEach((b) => b.addEventListener('click', () => kickPartyMember(G, b.dataset.pKick)));
  el.querySelectorAll('[data-p-lead]').forEach((b) => b.addEventListener('click', () => transferPartyLeader(G, b.dataset.pLead)));
  syncPartyChatMembership(G);
}

// ============================================================================
// 5. FRIENDS SYSTEM (SUPABASE RPCs + REALTIME INVITE + PENDING STORE)
// ============================================================================
export function getFriendRelationStatus(G, targetId) {
  const tid = normId(targetId);
  if (!G || !tid) return 'none';
  const friends = Array.isArray(G.P?.friends) ? G.P.friends : [];
  if (friends.some((f) => normId(f.id) === tid)) return 'accepted';
  const pending = Array.isArray(G._pendingFriends) ? G._pendingFriends : [];
  const p = pending.find((x) => normId(x.id) === tid);
  if (!p) return 'none';
  return p.direction === 'incoming' ? 'incoming_pending' : 'outgoing_pending';
}

export async function refreshFriendList(G) {
  if (!G || !G.P) return { friends: [], pending: [] };
  if (_socialTransport && typeof _socialTransport.friendList === 'function') {
    try {
      const res = await _socialTransport.friendList();
      if (res && res.ok) {
        G.P.friends = (res.friends || []).map((f) => ({ id: f.id, name: f.name, addedAt: f.since || Date.now() }));
        G._pendingFriends = (res.pending || []).map((p) => ({
          id: p.id, name: p.name, requesterId: p.requester_id, direction: p.direction, createdAt: p.created_at,
        }));
        return { friends: G.P.friends, pending: G._pendingFriends };
      }
    } catch { /* fallback local list */ }
  }
  return { friends: G.P.friends || [], pending: G._pendingFriends || [] };
}

export async function sendFriendRequest(G, rp) {
  if (!G || !G.P || !rp) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
  const selfId = getActorId(G);
  if (normId(selfId) === normId(rp.id)) return { ok: false, code: 'SELF_FRIEND_FORBIDDEN', error: 'Không thể tự kết bạn với mình.' };

  let serverRes = null;
  if (_socialTransport && typeof _socialTransport.friendRequest === 'function') {
    try {
      serverRes = await _socialTransport.friendRequest(rp.id);
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi kết bạn: ${err?.message || err}` };
    }
    if (serverRes && serverRes.ok === false) return serverRes;
  }

  const status = serverRes?.status || 'pending';
  if (status === 'accepted') {
    if (!Array.isArray(G.P.friends)) G.P.friends = [];
    if (!G.P.friends.some((f) => normId(f.id) === normId(rp.id))) {
      G.P.friends.push({ id: rp.id, name: rp.name, addedAt: Date.now() });
    }
    G._pendingFriends = (G._pendingFriends || []).filter((p) => normId(p.id) !== normId(rp.id));
    emitRt('friend_reply', { fromId: selfId, fromName: G.P.name, toId: rp.id, accepted: true });
    G.say?.(`🤝 Bạn và ${rp.name} đã trở thành Bạn Bè!`, 3.8);
    G.autoSave?.('friend_accepted');
    return { ok: true, status: 'accepted' };
  }

  if (!Array.isArray(G._pendingFriends)) G._pendingFriends = [];
  if (!G._pendingFriends.some((p) => normId(p.id) === normId(rp.id))) {
    G._pendingFriends.push({ id: rp.id, name: rp.name, requesterId: selfId, direction: 'outgoing', createdAt: Date.now() });
  }
  emitRt('friend_request', { fromId: selfId, fromName: G.P.name, fromLv: G.P.lv || 1, toId: rp.id });
  G.say?.(`🤝 Đã gửi lời mời kết bạn tới ${rp.name}!`, 3.5);
  return { ok: true, status: 'pending' };
}

export async function respondFriendRequest(G, requesterId, requesterName, accept) {
  if (!G || !G.P || !requesterId) return { ok: false };
  const selfId = getActorId(G);

  let serverRes = null;
  if (_socialTransport && typeof _socialTransport.friendRespond === 'function') {
    try {
      serverRes = await _socialTransport.friendRespond(requesterId, !!accept);
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: err?.message };
    }
    if (serverRes && serverRes.ok === false) return serverRes;
  }

  G._pendingFriends = (G._pendingFriends || []).filter((p) => normId(p.id) !== normId(requesterId));
  if (accept) {
    if (!Array.isArray(G.P.friends)) G.P.friends = [];
    if (!G.P.friends.some((f) => normId(f.id) === normId(requesterId))) {
      G.P.friends.push({ id: String(requesterId), name: sanitizeEntityName(requesterName, 'Bạn Bè', 32), addedAt: Date.now() });
    }
    G.autoSave?.('friend_accepted');
    G.say?.(`🤝 Bạn đã đồng ý kết bạn với ${requesterName}!`, 3.8);
  } else {
    G.say?.(`Đã từ chối lời mời kết bạn của ${requesterName}.`, 2.8);
  }
  emitRt('friend_reply', { fromId: selfId, fromName: G.P.name, toId: requesterId, accepted: !!accept });
  return { ok: true, status: accept ? 'accepted' : 'declined' };
}

export async function removeFriend(G, targetId, targetName = '') {
  if (!G || !G.P || !targetId) return { ok: false };
  const selfId = getActorId(G);
  if (_socialTransport && typeof _socialTransport.friendRemove === 'function') {
    try { await _socialTransport.friendRemove(targetId); } catch { /* local fallback */ }
  }
  G.P.friends = (G.P.friends || []).filter((f) => normId(f.id) !== normId(targetId));
  G._pendingFriends = (G._pendingFriends || []).filter((p) => normId(p.id) !== normId(targetId));
  emitRt('friend_removed', { fromId: selfId, fromName: G.P.name, toId: targetId });
  G.autoSave?.('friend_removed');
  G.say?.(`Đã hủy kết bạn${targetName ? ` với ${targetName}` : ''}.`, 3.0);
  return { ok: true, removed: true };
}

export function handleIncomingFriendRequest(G, payload) {
  if (!G || !payload) return;
  if (!Array.isArray(G._pendingFriends)) G._pendingFriends = [];
  if (!G._pendingFriends.some((p) => normId(p.id) === normId(payload.fromId))) {
    G._pendingFriends.push({
      id: String(payload.fromId),
      name: sanitizeEntityName(payload.fromName, 'Tu Sĩ', 32),
      requesterId: String(payload.fromId),
      direction: 'incoming',
      createdAt: Date.now(),
    });
  }
  if (_uiHooks.openFriendPrompt) _uiHooks.openFriendPrompt(G, payload);
  else G.say?.(`🤝 ${payload.fromName} gửi lời mời kết bạn!`, 4.5);
}

export function handleIncomingFriendReply(G, payload) {
  if (!G || !G.P || !payload) return;
  G._pendingFriends = (G._pendingFriends || []).filter((p) => normId(p.id) !== normId(payload.fromId));
  if (payload.accepted) {
    if (!Array.isArray(G.P.friends)) G.P.friends = [];
    if (!G.P.friends.some((f) => normId(f.id) === normId(payload.fromId))) {
      G.P.friends.push({ id: String(payload.fromId), name: sanitizeEntityName(payload.fromName, 'Bạn Bè', 32), addedAt: Date.now() });
    }
    G.autoSave?.('friend_accepted');
    G.say?.(`🤝 ${payload.fromName} đã đồng ý kết bạn với bạn!`, 4.0);
  } else {
    G.say?.(`${payload.fromName} đã từ chối lời mời kết bạn.`, 3.2);
  }
  notifyRemoteAppearanceChanged(G, payload.fromId);
}

export function handleIncomingFriendRemoved(G, payload) {
  if (!G || !G.P || !payload) return;
  G.P.friends = (G.P.friends || []).filter((f) => normId(f.id) !== normId(payload.fromId));
  G._pendingFriends = (G._pendingFriends || []).filter((p) => normId(p.id) !== normId(payload.fromId));
  notifyRemoteAppearanceChanged(G, payload.fromId);
}

// ============================================================================
// 6. WAVE EMOTE (3s COOLDOWN + BUBBLE + FLOATING 👋 + BROADCAST TO ALL NEARBY)
// ============================================================================
export function sendWaveEmote(G, rp, nowMs = Date.now()) {
  if (!G || !G.P || !rp) return { ok: false };
  const lastAt = Number(G._lastWaveAt || 0);
  if (nowMs - lastAt < WAVE_COOLDOWN_MS) {
    const rem = Math.ceil((WAVE_COOLDOWN_MS - (nowMs - lastAt)) / 1000);
    G.say?.(`⏳ Đợi ${rem}s trước khi vẫy chào tiếp!`, 2.0);
    return { ok: false, code: 'COOLDOWN', remainingSec: rem };
  }
  G._lastWaveAt = nowMs;
  const selfId = getActorId(G);
  const bubbleText = `👋 ${G.P.name} vẫy chào ${rp.name}!`;
  G.P._waveTimer = 1.6;
  G.P._waveText = bubbleText;
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 54, txt: bubbleText, c: '#FDE68A', life: 2.4, m: 2.4 });
    G.FX.push({ k: 't', x: G.P.x + 14, y: G.P.y - 36, txt: '👋', c: '#FFFFFF', life: 1.5, m: 1.5 });
  }
  audio.playUI?.();
  emitRt('emote_wave', {
    fromId: selfId,
    fromName: G.P.name,
    toId: rp.id,
    toName: rp.name,
    text: bubbleText,
  });
  return { ok: true, text: bubbleText };
}

export function handleIncomingWaveEmote(G, payload) {
  if (!G || !payload) return;
  const selfId = getActorId(G);
  const sender = G.remotePlayers?.get(payload.fromId);
  const txt = String(payload.text || `👋 ${payload.fromName || 'Tu Sĩ'} vẫy chào!`).slice(0, 80);
  if (sender && !isTabHidden()) {
    sender._waveTimer = 1.6;
    sender._waveText = txt;
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: sender.x, y: sender.y - 54, txt, c: '#FDE68A', life: 2.4, m: 2.4 });
      G.FX.push({ k: 't', x: sender.x + 14, y: sender.y - 36, txt: '👋', c: '#FFFFFF', life: 1.5, m: 1.5 });
    }
  }
  if (normId(payload.toId) === normId(selfId)) {
    pushLocalSystemMessage({ sender: 'Tương Tác', text: txt, kind: 'emote_wave' });
    G.say?.(txt, 3.2);
  }
}

// ============================================================================
// 7. PRIVATE WHISPER (PERSISTENT `public.private_messages` + REALTIME `private_dm`)
// ============================================================================
export async function sendInteractionWhisper(G, rp, rawText) {
  if (!G || !G.P || !rp) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
  const clean = String(rawText || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 220);
  if (!clean) return { ok: false, code: 'EMPTY_CONTENT', error: 'Vui lòng nhập nội dung tin nhắn!' };

  const res = await privateChatService.sendMessage(G, {
    receiverUserId: rp.id,
    receiverName: rp.name,
    content: clean,
  });
  if (!res || !res.ok) return res || { ok: false, error: 'Gửi tin mật thất bại.' };

  if (typeof G.refreshChat === 'function') G.refreshChat(true);
  G.say?.(`✓ Đã gửi tin mật cho ${rp.name}`, 3.0);
  safeToast(`✓ Đã gửi tin mật cho ${rp.name}`, 'success', 2600);
  return { ok: true, message: res.message };
}
