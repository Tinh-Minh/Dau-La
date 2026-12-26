// Supabase Realtime Multiplayer Client (Zero-Dependency Phoenix Channels WebSocket)
// Connects directly to the live Supabase Realtime server so APK, EXE & Web players
// see each other, move, chat, duel, PK, party, trade & emote in real time!

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, setChatRealtimeBroadcaster } from './supabaseCloud.js';
import { ingestIncomingChatMessage } from './chatService.js';
import { setPrivateDmBroadcaster, ingestIncomingPrivateDm } from './privateChatService.js';
import { realmLabel } from '../config/constants.js';
import { getRegionAt, inCity } from '../config/worldData.js';
import { getPlayerOutfitSprite, getPlayerWeaponSprite } from '../core/assetLoader.js';
import { getEquippedWeaponType } from '../config/items.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { spawnRemoteMobaVfx } from '../render/skillVfxEngine.js';
import { setSupportRealtimeHooks, handleIncomingAllyBuffSync } from '../systems/supportBuffSystem.js';
import { isTabHidden } from '../core/tabLifecycleManager.js';
import { openRemotePlayerMenu, openIncomingDuelPrompt, openIncomingPartyPrompt, openIncomingTradePrompt } from '../systems/playerInteractionUI.js';
import {
  setInteractionRealtimeHooks,
  notifyRemoteAppearanceChanged,
  startActiveDuel,
  finishActiveDuel,
  isDuelCombatLive,
  isPartyMember,
  addMemberToPartyOnAccept,
  applyIncomingPartySync,
  handleIncomingPartyExpShare,
  handleIncomingFriendRequest,
  handleIncomingFriendReply,
  handleIncomingFriendRemoved,
  handleIncomingWaveEmote,
} from '../systems/playerInteractionSystem.js';
import { setTradeBroadcaster, handleIncomingTradeEvent } from '../systems/directTradeUI.js';
import { computeDaoHanh, playerAtk } from '../entities/player.js';
import {
  computeEnvelopeDigest,
  validateEnvelope,
  validateMovementSample,
  validateIncomingPkHit,
  checkRateLimit,
  recordViolation,
  grantTeleportGrace,
} from './antiCheat.js';
import { moderateChatMessage } from './chatModeration.js';
import {
  setSectRealtimeHooks,
  ingestRealtimeSectChange,
  handleIncomingSectSiegeAlert,
  isInsideHostileSiegeTerritory,
  onRemotePlayerKilledInSiege,
  getAllOpenWorldSects,
} from '../systems/openWorldSect.js';
import { checkAnySectBarrierBlock, emitBarrierBlockedFx } from '../systems/sectLivingAI.js';
import { ingestRealtimeDungeonInstanceChange } from '../systems/dungeonPortalScheduler.js';

function getRealtimeWsUrl() {
  return `${SUPABASE_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_PUBLISHABLE_KEY)}&vsn=1.0.0`;
}
const CHANNEL_TOPIC = 'realtime:dtdl_world';
const SYNC_INTERVAL_MS = 100; // 10 Hz smooth real-time broadcast
const IDLE_HEARTBEAT_POS_MS = 2200;
const STALE_PLAYER_MS = 22000;
const PHX_HEARTBEAT_MS = 20000;
const BG_WORKER_TICK_MS = 2000;
const SESSION_WORKER_VERIFY_MS = 9000; // 9-second backup single-device verification heartbeat inside Web Worker (Layer 1 Realtime handles <1s kick)

let ws = null;
let joinRef = 1;
let msgRef = 1;
let joined = false;
let sessionLockTopic = null;
let sessionLockJoined = false;
let sessionLockJoinRef = 0;
let _pendingSessionClaim = null; // { userId, newSessionToken }
let _onSessionClaimedHandler = null;
let _onSessionHeartbeatHandler = null;
let lastSessionVerifyAt = 0;
let hbTimer = null;
let bgWorker = null;
let bgWorkerUrl = null;
let bgTickCount = 0;
let visHandlerBound = false;
let reconnectTimer = null;
let reconnectDelay = 2000;
let lastBroadcastAt = 0;
let lastSentSig = '';
let localSeq = 0;
let activeG = null;
let manuallyClosed = false;
const _pendingDmBroadcasts = [];

export const realtimeState = {
  connected: false,
  joined: false,
  sessionLockJoined: false,
  sessionLockChannel: null,
  onlineCount: 1,
  lastError: null,
  channel: CHANNEL_TOPIC,
  workerHeartbeatActive: false,
};

export function setSessionLockHandlers({ onSessionClaimed, onSessionHeartbeat } = {}) {
  if (typeof onSessionClaimed === 'function') _onSessionClaimedHandler = onSessionClaimed;
  if (typeof onSessionHeartbeat === 'function') _onSessionHeartbeatHandler = onSessionHeartbeat;
}

function getSessionLockTopicForUser(userId) {
  if (!userId) return null;
  const clean = String(userId).trim();
  if (!clean || clean === 'guest_offline' || clean.startsWith('guest_')) return null;
  return `realtime:session_lock:${clean}`;
}

function flushPendingSessionClaim() {
  if (!_pendingSessionClaim || !ws || ws.readyState !== 1) return false;
  const targetTopic = getSessionLockTopicForUser(_pendingSessionClaim.userId);
  if (!targetTopic || sessionLockTopic !== targetTopic || !sessionLockJoined) return false;
  const payload = _pendingSessionClaim;
  _pendingSessionClaim = null;
  return sendFrame(sessionLockTopic, 'broadcast', {
    type: 'broadcast',
    event: 'SESSION_CLAIMED',
    payload: {
      user_id: String(payload.userId),
      new_session_token: String(payload.newSessionToken),
      ts: Date.now(),
    },
  });
}

function joinSessionLockChannel(userId) {
  const topic = getSessionLockTopicForUser(userId);
  if (!topic || !ws || ws.readyState !== 1) return false;
  if (sessionLockTopic === topic && sessionLockJoined) {
    flushPendingSessionClaim();
    return true;
  }
  sessionLockTopic = topic;
  sessionLockJoined = false;
  realtimeState.sessionLockJoined = false;
  realtimeState.sessionLockChannel = topic;
  sessionLockJoinRef = ++joinRef;
  return sendFrame(topic, 'phx_join', {
    config: {
      broadcast: { ack: false, self: false },
    },
  }, nextRef(), sessionLockJoinRef);
}

export function announceSessionClaimed(userId, newSessionToken) {
  if (!userId || !newSessionToken) return false;
  _pendingSessionClaim = { userId: String(userId), newSessionToken: String(newSessionToken) };
  if (ws && ws.readyState === 1) {
    const targetTopic = getSessionLockTopicForUser(userId);
    if (sessionLockTopic === targetTopic && sessionLockJoined) {
      return flushPendingSessionClaim();
    }
    return joinSessionLockChannel(userId);
  }
  if (activeG && !manuallyClosed) {
    connectSocket(activeG);
  }
  return true;
}

function getSelfId(G) {
  if (G?.user?.id) return String(G.user.id);
  if (!G._guestRtId) {
    try {
      const saved = sessionStorage.getItem('dtdl_rt_guest_id');
      if (saved) G._guestRtId = saved;
      else {
        G._guestRtId = `guest_${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('dtdl_rt_guest_id', G._guestRtId);
      }
    } catch {
      G._guestRtId = `guest_${Math.random().toString(36).slice(2, 10)}`;
    }
  }
  return G._guestRtId;
}

export function getSelfPlayerId(G = activeG) {
  return G ? getSelfId(G) : '';
}

function nextRef() {
  msgRef += 1;
  return String(msgRef);
}

function sendFrame(topic, event, payload, ref = nextRef(), jRef = null) {
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify({
      topic,
      event,
      payload,
      ref,
      ...(jRef ? { join_ref: String(jRef) } : {}),
    }));
    return true;
  } catch {
    return false;
  }
}

export function broadcastGameEvent(eventName, payload) {
  if (!joined || !ws || ws.readyState !== 1) return false;
  const senderId = String(payload?.fromId || payload?.id || getSelfPlayerId(activeG) || '');
  if (!senderId) return false;
  localSeq += 1;
  const ts = Date.now();
  const sig = computeEnvelopeDigest(senderId, eventName, localSeq, ts);
  return sendFrame(CHANNEL_TOPIC, 'broadcast', {
    type: 'broadcast',
    event: eventName,
    payload: {
      ...payload,
      fromId: payload?.fromId || senderId,
      seq: localSeq,
      ts,
      sig,
    },
  });
}

function buildCompactCompanions(G) {
  const out = [];
  const ownerId = getSelfId(G);
  const ownerName = G?.P?.name || 'Tu Sĩ';
  const pushEnt = (c, kindFallback) => {
    if (!c || c.downTimer > 0 || out.length >= 6) return;
    out.push({
      id: String(c.id || `${kindFallback}_${out.length}`),
      ownerId,
      ownerName: String(ownerName).slice(0, 24),
      kind: c.kind || kindFallback,
      templateId: c.templateId || null,
      sprite: String(c.sprite || 'disciple_mortal').slice(0, 48),
      name: String(c.nm || c.name || 'Đồng Hành').slice(0, 28),
      lv: Math.max(1, Math.min(120, Number(c.lv) || 1)),
      x: Math.round(Number(c.x) || 0),
      y: Math.round(Number(c.y) || 0),
      dir8: Number.isInteger(c.dir8) ? c.dir8 : 0,
      animState: c.animState || 'idle',
      isAttacking: Boolean((c.atkAnim || 0) > 0 || (c.animTimer || 0) > 0),
    });
  };
  if (Array.isArray(G?.retinue)) {
    for (let i = 0; i < G.retinue.length; i++) pushEnt(G.retinue[i], G.retinue[i]?.kind || 'disciple');
  }
  if (Array.isArray(G?.companions)) {
    for (let i = 0; i < G.companions.length; i++) pushEnt(G.companions[i], 'companion');
  }
  if (Array.isArray(G?.skeletonSummons)) {
    for (let i = 0; i < G.skeletonSummons.length && out.length < 8; i++) {
      const sk = G.skeletonSummons[i];
      if (!sk || (sk.remainingMs || 0) <= 0) continue;
      out.push({
        id: String(sk.id || `skel_${i}`).slice(0, 32),
        kind: 'skeleton',
        sprite: 'summon_skeleton_sheet',
        name: String(sk.nm || `Khô Lâu (${G.P?.name || 'Tu Sĩ'})`).slice(0, 36),
        lv: Math.max(1, Math.min(120, Number(sk.lv) || 1)),
        x: Math.round(Number(sk.x) || 0),
        y: Math.round(Number(sk.y) || 0),
        facingX: (sk.facingX || 1) < 0 ? -1 : 1,
        dir8: Number.isInteger(sk.dir8) ? sk.dir8 : 0,
        animState: sk.animState || 'idle',
        isAttacking: Boolean((sk.attackAnimTimer || 0) > 0 || sk.animState === 'attack'),
        hp: Math.max(0, Math.round(sk.hp || 0)),
        maxHP: Math.max(1, Math.round(sk.maxHP || sk.mhp || 100)),
        remainingMs: Math.max(0, Math.round(sk.remainingMs || 0)),
      });
    }
  }
  return out;
}

export function buildAppearanceSnapshot(G) {
  const P = G?.P;
  if (!P) return null;
  const classId = G.sp?.id || 'lamnganthao';
  const eqW = P.eq?.weapon || P.eq?.w || null;
  const rings = Array.isArray(P.rings)
    ? P.rings.slice(0, 7).map((r) => (r ? { tier: Number(r.tier) || 0, age: Number(r.age) || 0 } : null))
    : [];
  return {
    id: getSelfId(G),
    classId,
    soulIdx: G.soulIdx || 0,
    soulName: G.sp?.n || 'Tán Tu',
    gender: G.gender === 'female' ? 'female' : 'male',
    outfitKey: getPlayerOutfitSprite(P, G.gender || 'male', G.appearance || null),
    armorTier: P.eq?.armor ? Number(P.eq.armor.t || 0) : -1,
    weaponId: eqW ? String(eqW.id || eqW.n || '') : null,
    weaponSprite: getPlayerWeaponSprite(P, classId),
    weaponType: getEquippedWeaponType(P) || null,
    weaponRarity: eqW ? Number(eqW.t || 0) : 0,
    weaponEnh: eqW ? Number(eqW.enh || 0) : 0,
    mountId: P.activeMountId || 'wind_wolf',
    isMounted: !!P.mounted,
    khinhCongActive: !!P.khinhCongActive,
    khinhCongAlt: Math.round(P.khinhCongAlt || 0),
    med: !!(P.med || P.absorbing),
    lv: P.lv || 1,
    realm: realmLabel(P.lv || 1),
    realmLayer: (((P.lv || 1) - 1) % 9) + 1,
    ascended: !!P.ascended,
    rings,
    visibilityPrefs: normalizeVisibilityPrefs(P.visibilityPrefs),
    sectName: P.sect?.name || '',
    pkMode: G.pkMode === 'pk' ? 'pk' : 'peace',
  };
}

export function broadcastAppearanceUpdate(G = activeG) {
  const snap = buildAppearanceSnapshot(G);
  if (!snap) return false;
  lastSentSig = '';
  return broadcastGameEvent('player_appearance_update', snap);
}

export function broadcastSkillVfx(G = activeG, vfx = {}) {
  const P = G?.P;
  if (!P) return false;
  return broadcastGameEvent('skill_vfx_broadcast', {
    casterId: getSelfId(G),
    skillId: String(vfx.skillId || 'basic').slice(0, 48),
    kind: String(vfx.kind || 'slash').slice(0, 32),
    weaponType: vfx.weaponType ? String(vfx.weaponType).slice(0, 20) : null,
    elemColor: String(vfx.elemColor || '#80deea').slice(0, 24),
    elemColor2: String(vfx.elemColor2 || '#ffffff').slice(0, 24),
    originX: Math.round(Number(vfx.originX ?? P.x) || 0),
    originY: Math.round(Number(vfx.originY ?? P.y) || 0),
    targetX: Math.round(Number(vfx.targetX ?? P.x) || 0),
    targetY: Math.round(Number(vfx.targetY ?? P.y) || 0),
    angle: Number.isFinite(Number(vfx.angle)) ? +Number(vfx.angle).toFixed(3) : +(P.face || 0).toFixed(3),
    dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
    range: Math.max(20, Math.min(800, Math.round(Number(vfx.range) || 110))),
    radius: Math.max(16, Math.min(400, Math.round(Number(vfx.radius) || 90))),
    step: Number(vfx.step) || 0,
    rarity: Number(vfx.rarity) || 0,
    castAt: Date.now(),
  });
}

function applyAppearanceToRemote(target, snap) {
  if (!target || !snap) return;
  if (snap.classId) target.classId = String(snap.classId).slice(0, 32);
  if (snap.soulIdx != null) target.soulIdx = Number(snap.soulIdx) || 0;
  if (snap.soulName) target.soulName = sanitizePlayerDisplay(snap.soulName, 28);
  if (snap.gender) target.gender = snap.gender === 'female' ? 'female' : 'male';
  if (snap.outfitKey) target.outfitKey = String(snap.outfitKey).slice(0, 48);
  if (snap.weaponSprite) target.weaponSprite = String(snap.weaponSprite).slice(0, 48);
  if (snap.weaponType !== undefined) target.weaponType = snap.weaponType ? String(snap.weaponType).slice(0, 20) : null;
  if (snap.weaponRarity != null) target.weaponRarity = Math.max(0, Math.min(5, Number(snap.weaponRarity) || 0));
  if (snap.weaponEnh != null) target.weaponEnh = Math.max(0, Math.min(15, Number(snap.weaponEnh) || 0));
  if (snap.mountId) target.mountId = String(snap.mountId).slice(0, 32);
  if (snap.isMounted != null) { target.isMounted = !!snap.isMounted; target.mounted = !!snap.isMounted; }
  if (snap.khinhCongActive != null) target.khinhCongActive = !!snap.khinhCongActive;
  if (snap.khinhCongAlt != null) target.khinhCongAlt = Number(snap.khinhCongAlt) || 0;
  if (snap.med != null) target.med = !!snap.med;
  if (snap.lv != null) target.lv = Math.max(1, Math.min(120, Number(snap.lv) || 1));
  if (snap.realm) target.realm = sanitizePlayerDisplay(snap.realm, 32);
  if (snap.ascended != null) target.ascended = !!snap.ascended;
  if (Array.isArray(snap.rings)) {
    target.rings = snap.rings.slice(0, 7).map((r) => (r ? { tier: Math.max(0, Math.min(5, Number(r.tier) || 0)), age: Number(r.age) || 0 } : null));
  }
  if (snap.visibilityPrefs && typeof snap.visibilityPrefs === 'object') {
    target.visibilityPrefs = normalizeVisibilityPrefs(snap.visibilityPrefs);
  }
  if (snap.sectName !== undefined) target.sectName = sanitizePlayerDisplay(snap.sectName || '', 32);
  if (snap.pkMode) target.pkMode = snap.pkMode === 'pk' ? 'pk' : 'peace';
}

function spawnRemoteSkillVfx(G, payload) {
  if (!G || !Array.isArray(G.FX) || !payload || isTabHidden()) return;
  if (spawnRemoteMobaVfx(G, payload)) return;
  const ox = Number(payload.originX) || 0;
  const oy = Number(payload.originY) || 0;
  const tx = Number(payload.targetX ?? ox) || ox;
  const ty = Number(payload.targetY ?? oy) || oy;
  const ang = Number.isFinite(Number(payload.angle)) ? Number(payload.angle) : Math.atan2(ty - oy, tx - ox);
  const c1 = String(payload.elemColor || '#80deea');
  const c2 = String(payload.elemColor2 || '#ffffff');
  const kind = String(payload.kind || 'slash');
  const rad = Math.max(24, Math.min(360, Number(payload.radius) || 95));

  if (kind === 'aoe' || kind === 'circle' || kind === 'self_aoe') {
    G.FX.push({ k: 'r', x: tx, y: ty, r: rad, c: c1, life: 0.48, m: 0.48 });
    G.FX.push({ k: 'cast_sigil', x: tx, y: ty, r: rad * 0.45, a: ang, c: c1, c2, life: 0.42, m: 0.42 });
  } else if (kind === 'dash') {
    G.FX.push({ k: 'r', x: ox, y: oy, r: 42, c: c1, life: 0.28, m: 0.28 });
    G.FX.push({ k: 'p', x: ox, y: oy, vx: Math.cos(ang) * 90, vy: Math.sin(ang) * 90, c: c2, r: 4, life: 0.30, m: 0.30 });
  } else if (kind === 'heal' || kind === 'buff') {
    G.FX.push({ k: 'r', x: ox, y: oy, r: 70, c: '#69f0ae', life: 0.55, m: 0.55 });
  } else if (kind === 'blade_cleave' || kind === 'hammer_smash' || kind === 'spear_thrust' || kind === 'fan_sweep' || kind === 'claw_slash' || kind === 'vine_whip') {
    G.FX.push({ k: kind, x: ox, y: oy, a: ang, step: payload.step || 0, range: payload.range || 100, c: c1, c2, life: 0.28, m: 0.28 });
  } else {
    // Ranged projectile / sword wave burst
    G.FX.push({ k: 'slash', x: ox, y: oy, a: ang, c: c1, life: 0.28, m: 0.28 });
    G.FX.push({ k: 'cast_sigil', x: ox + Math.cos(ang) * 26, y: oy + Math.sin(ang) * 26, r: 20, a: ang, c: c1, c2, life: 0.30, m: 0.30 });
    if (Math.hypot(tx - ox, ty - oy) > 36) {
      G.FX.push({ k: 'r', x: tx, y: ty, r: Math.min(110, rad * 0.7), c: c1, life: 0.34, m: 0.34 });
    }
  }
}

function buildSelfSnapshot(G) {
  const P = G.P;
  if (!P) return null;
  const r = getRegionAt(P.x, P.y);
  const app = buildAppearanceSnapshot(G);
  return {
    ...app,
    id: getSelfId(G),
    name: P.name || G.user?.displayName || 'Tu Sĩ',
    x: Math.round(P.x),
    y: Math.round(P.y),
    face: +(P.face || 0).toFixed(2),
    dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
    animState: P.locomotion?.animState || (P.mounted ? 'mounted' : 'idle'),
    isMounted: !!P.mounted,
    hp: Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
    shieldHp: Math.max(0, Math.round(P.shieldHp || 0)),
    sectId: P.sect?.id || P.sect?.sectId || null,
    atk: Math.round(playerAtk(P)),
    daoHanh: computeDaoHanh(P),
    mounted: !!P.mounted,
    pkMode: G.pkMode || 'peace', // 'peace' | 'pk'
    duelTargetId: G.activeDuel?.targetId || null,
    regionId: r ? r.id : 0,
    inDungeon: G.dungeon ? G.dungeon.id : null,
    inCelestial: !!G.inCelestialRealm,
    inHomestead: !!G.inHomestead,
    inSect: !!G.inSect,
    safe: !!G.isSafe?.(),
    companions: buildCompactCompanions(G),
  };
}

function isSameLayer(G, rp) {
  if (!G || !rp) return false;
  if (Boolean(G.inCelestialRealm) !== Boolean(rp.inCelestial)) return false;
  if (Boolean(G.inHomestead) !== Boolean(rp.inHomestead)) return false;
  if (Boolean(G.inSect) !== Boolean(rp.inSect)) return false;
  const myDg = G.dungeon ? G.dungeon.id : null;
  if (myDg !== (rp.inDungeon || null)) return false;
  return true;
}

function sanitizePlayerDisplay(text, maxLen = 28) {
  return String(text || 'Tu Sĩ')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, maxLen) || 'Tu Sĩ';
}

export function broadcastChatMessage(msg) {
  if (!msg || !msg.id) return false;
  return broadcastGameEvent('chat_msg', {
    msgId: String(msg.id),
    channel: msg.channel || 'world',
    fromId: String(msg.senderId || getSelfPlayerId(activeG) || 'guest'),
    senderId: String(msg.senderId || getSelfPlayerId(activeG) || 'guest'),
    sender: String(msg.sender || 'Tu Sĩ').slice(0, 32),
    text: String(msg.text || '').slice(0, 200),
    itemCard: msg.itemCard || null,
    ts: Number(msg.ts) || Date.now(),
  });
}

export function broadcastPrivateDm(msg) {
  if (!msg || !msg.id || !msg.receiverId) return false;
  const payload = {
    msgId: String(msg.id),
    fromId: String(msg.senderId || getSelfPlayerId(activeG) || ''),
    senderId: String(msg.senderId || getSelfPlayerId(activeG) || ''),
    senderName: String(msg.senderName || 'Tu Sĩ').slice(0, 32),
    toId: String(msg.receiverId),
    receiverId: String(msg.receiverId),
    receiverName: String(msg.receiverName || 'Tu Sĩ').slice(0, 32),
    content: String(msg.content || '').slice(0, 260),
    ts: Number(msg.ts) || Date.now(),
  };
  const sent = broadcastGameEvent('private_dm', payload);
  if (!sent) {
    _pendingDmBroadcasts.push(payload);
    if (_pendingDmBroadcasts.length > 10) _pendingDmBroadcasts.shift();
  }
  return sent;
}

setChatRealtimeBroadcaster(broadcastChatMessage);
setPrivateDmBroadcaster(broadcastPrivateDm);
setSectRealtimeHooks({
  broadcast: broadcastGameEvent,
  getSelfId: getSelfPlayerId,
});
setInteractionRealtimeHooks({
  broadcast: broadcastGameEvent,
  getSelfId: getSelfPlayerId,
  broadcastAppearance: broadcastAppearanceUpdate,
});
setSupportRealtimeHooks({
  broadcastAllyBuff: (_G, payload) => broadcastGameEvent('ally_buff_sync', payload),
  isPartyMember: (G, id) => isPartyMember(G, id),
  isDuelEnemy: (G, id) => Boolean(G?.activeDuel && String(G.activeDuel.targetId).toLowerCase() === String(id).toLowerCase() && isDuelCombatLive(G)),
});
setTradeBroadcaster(broadcastGameEvent);

function handleIncomingPostgresChat(G, payload) {
  const rec = payload?.data?.record || payload?.record || null;
  if (!rec || !rec.id) return false;
  const added = ingestIncomingChatMessage({
    id: rec.id,
    channel: rec.channel || 'world',
    senderId: rec.sender_user_id || 'guest',
    sender: rec.sender_name || 'Tu Sĩ',
    text: rec.body || '',
    itemCard: rec.item_card || null,
    ts: rec.created_at ? new Date(rec.created_at).getTime() : Date.now(),
  });
  if (added && G && typeof G.refreshChat === 'function') {
    G.refreshChat(true);
  }
  return added;
}

export function processRealtimeBroadcast(G, evt, payload) {
  return handleIncomingBroadcast(G, evt, payload);
}

function handleIncomingBroadcast(G, evt, payload) {
  if (!G || !G.P || !payload) return;
  const selfId = getSelfId(G);
  if (payload.fromId === selfId || (evt === 'pos' && payload.id === selfId)) return;

  // 1. Verify envelope integrity, monotonic seq & anti-replay
  const envCheck = validateEnvelope(payload, evt);
  if (!envCheck.ok) return;
  const senderId = envCheck.senderId;

  // 2. Per-sender rate limit
  if (evt === 'pos') {
    if (!checkRateLimit(`rt_pos:${senderId}`, 18, 1000)) return;
  } else if (evt === 'pk_hit' || evt === 'skill_vfx_broadcast' || evt === 'ally_buff_sync') {
    if (!checkRateLimit(`rt_vfx:${senderId}`, 16, 1000)) return;
  } else if (evt === 'player_appearance_update' || evt === 'companions_sync') {
    if (!checkRateLimit(`rt_app:${senderId}`, 10, 1000)) return;
  } else {
    if (!checkRateLimit(`rt_evt:${senderId}`, 14, 2000)) {
      recordViolation(senderId, 'broadcast_spam', evt);
      return;
    }
  }

  if (!G.remotePlayers) G.remotePlayers = new Map();

  switch (evt) {
    case 'sect_sync': {
      ingestRealtimeSectChange(G, payload);
      break;
    }

    case 'dungeon_portal_opened': {
      ingestRealtimeDungeonInstanceChange(G, { eventType: 'INSERT', new: payload });
      break;
    }

    case 'player_appearance_update': {
      const existing = G.remotePlayers.get(senderId);
      if (existing) {
        applyAppearanceToRemote(existing, payload);
        if (payload.pkMode) existing.pkMode = payload.pkMode === 'pk' ? 'pk' : 'peace';
        existing.lastSeen = Date.now();
        notifyRemoteAppearanceChanged(G, senderId);
      }
      break;
    }

    case 'hit_spark':
    case 'ripple':
    case 'skill_vfx_broadcast': {
      if (isTabHidden()) return;
      const rp = G.remotePlayers.get(senderId);
      if (rp && !isSameLayer(G, rp)) return;
      if (rp) {
        rp._atkAnimTimer = 0.28;
        rp._atkAngle = Number.isFinite(Number(payload.angle)) ? Number(payload.angle) : (rp.face || 0);
        rp._comboStep = Number(payload.step) || 0;
        rp.lastSeen = Date.now();
      }
      if (!G.compactAllyFx && evt === 'skill_vfx_broadcast') {
        spawnRemoteSkillVfx(G, payload);
      }
      break;
    }

    case 'ally_buff_sync': {
      handleIncomingAllyBuffSync(G, payload);
      break;
    }

    case 'companions_sync': {
      const existing = G.remotePlayers.get(senderId);
      if (existing && Array.isArray(payload.companions)) {
        existing.companions = payload.companions.slice(0, 6);
        existing.lastSeen = Date.now();
      }
      break;
    }

    case 'pos': {
      const moveCheck = validateMovementSample(payload);
      if (!moveCheck.ok) return;
      const safeLv = Math.max(1, Math.min(120, Number(payload.lv) || 1));
      const safeMhp = Math.max(50, Math.min(5000000, Number(payload.mhp) || 100));
      const safeHp = Math.max(0, Math.min(safeMhp, Number(payload.hp) || 0));
      const safeName = sanitizePlayerDisplay(payload.name, 28);
      const existing = G.remotePlayers.get(senderId);
      const tabHiddenNow = isTabHidden();
      if (existing) {
        // Latest-State Overwrite when tab is hidden: snap x/y directly so ZERO interpolation backlog plays on resume!
        existing.tx = moveCheck.x;
        existing.ty = moveCheck.y;
        if (tabHiddenNow) {
          existing.x = moveCheck.x;
          existing.y = moveCheck.y;
          existing._atkAnimTimer = 0;
          existing._waveTimer = 0;
        }
        existing.face = Number(payload.face) || 0;
        existing.dir8 = Number.isInteger(payload.dir8) ? ((payload.dir8 % 8) + 8) % 8 : (existing.dir8 || 0);
        existing.animState = typeof payload.animState === 'string' ? payload.animState : (payload.mounted ? 'mounted' : 'idle');
        existing.isMounted = Boolean(payload.isMounted ?? payload.mounted);
        existing.hp = safeHp;
        existing.mhp = safeMhp;
        existing.lv = safeLv;
        existing.realm = sanitizePlayerDisplay(payload.realm || 'Phàm Nhân', 32);
        existing.name = safeName;
        applyAppearanceToRemote(existing, payload);
        if (Array.isArray(payload.companions)) {
          const prevMap = new Map((existing.companions || []).map((c) => [c.id, c]));
          existing.companions = payload.companions.slice(0, 6).map((c) => {
            const old = prevMap.get(c.id);
            const cx = Number(c.x) || moveCheck.x;
            const cy = Number(c.y) || moveCheck.y;
            return {
              ...c,
              x: (tabHiddenNow || !old) ? cx : old.x,
              y: (tabHiddenNow || !old) ? cy : old.y,
              tx: cx,
              ty: cy,
            };
          });
        }
        existing.pkMode = payload.pkMode === 'pk' ? 'pk' : 'peace';
        existing.duelTargetId = payload.duelTargetId ? String(payload.duelTargetId) : null;
        existing.regionId = Number(payload.regionId) || 0;
        existing.inDungeon = payload.inDungeon ? String(payload.inDungeon) : null;
        existing.inCelestial = !!payload.inCelestial;
        existing.inHomestead = !!payload.inHomestead;
        existing.inSect = !!payload.inSect;
        existing.sectId = payload.sectId ? String(payload.sectId) : null;
        existing.shieldHp = Math.max(0, Math.round(Number(payload.shieldHp) || 0));
        existing.daoHanh = Math.max(0, Number(payload.daoHanh) || 0);
        existing.atk = Math.max(5, Math.min(50000, Number(payload.atk) || 20));
        existing.safe = !!payload.safe;
        existing.lastSeen = Date.now();
      } else {
        const rec = {
          ...payload,
          id: senderId,
          name: safeName,
          lv: safeLv,
          hp: safeHp,
          mhp: safeMhp,
          x: moveCheck.x,
          y: moveCheck.y,
          tx: moveCheck.x,
          ty: moveCheck.y,
          dir8: Number.isInteger(payload.dir8) ? ((payload.dir8 % 8) + 8) % 8 : 0,
          animState: typeof payload.animState === 'string' ? payload.animState : (payload.mounted ? 'mounted' : 'idle'),
          isMounted: Boolean(payload.isMounted ?? payload.mounted),
          companions: Array.isArray(payload.companions)
            ? payload.companions.slice(0, 6).map((c) => ({ ...c, tx: Number(c.x) || moveCheck.x, ty: Number(c.y) || moveCheck.y }))
            : [],
          lastSeen: Date.now(),
        };
        applyAppearanceToRemote(rec, payload);
        G.remotePlayers.set(senderId, rec);
      }
      realtimeState.onlineCount = 1 + G.remotePlayers.size;
      break;
    }

    case 'chat_msg': {
      const mod = moderateChatMessage({
        senderId,
        senderName: payload.sender || payload.fromName || 'Tu Sĩ',
        channel: payload.channel || 'world',
        text: payload.text || '',
        hasItemCard: !!payload.itemCard,
        skipRateLimit: true,
      });
      if (!mod.ok) return;
      const added = ingestIncomingChatMessage({
        id: payload.msgId || `rt_${senderId}_${payload.ts || Date.now()}`,
        channel: mod.channel,
        senderId,
        sender: mod.sender,
        text: mod.text,
        itemCard: payload.itemCard || null,
        ts: Number(payload.ts) || Date.now(),
      });
      if (added && G && typeof G.refreshChat === 'function') {
        G.refreshChat(true);
      }
      break;
    }

    case 'emote': {
      if (isTabHidden()) return;
      const rp = G.remotePlayers.get(senderId);
      const mod = moderateChatMessage({ senderId, senderName: payload.fromName, channel: 'world', text: payload.text || '👋', skipRateLimit: true });
      if (mod.ok && rp && G.FX) {
        G.FX.push({ k: 't', x: rp.x, y: rp.y - 46, txt: mod.text || '👋', c: '#fde68a', life: 2.0, m: 2.0 });
      }
      break;
    }

    case 'emote_wave': {
      if (isTabHidden() && String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      handleIncomingWaveEmote(G, { ...payload, fromId: senderId });
      break;
    }

    case 'whisper': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      const added = ingestIncomingPrivateDm(G, {
        id: payload.msgId || `wh_${senderId}_${payload.ts || Date.now()}`,
        senderId,
        receiverId: selfId,
        senderName: payload.fromName || 'Tu Sĩ',
        receiverName: G.P?.name || 'Tu Sĩ',
        content: payload.text || '',
        ts: payload.ts || Date.now(),
      });
      if (added && typeof G.refreshChat === 'function') G.refreshChat(true);
      G.say?.(`💬 [Mật] ${sanitizePlayerDisplay(payload.fromName || 'Tu Sĩ')}: ${sanitizePlayerDisplay(payload.text || '', 120)}`, 5);
      break;
    }

    case 'pk_duel_req':
    case 'duel_invite': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.ts && Date.now() - Number(payload.ts) > 15000) return;
      openIncomingDuelPrompt(G, { ...payload, fromId: senderId });
      break;
    }

    case 'pk_duel_reply': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.accepted) {
        startActiveDuel(G, {
          targetId: senderId,
          targetName: payload.fromName,
          centerX: payload.centerX,
          centerY: payload.centerY,
          startedAt: Number(payload.startedAt) || Date.now(),
        });
      } else {
        G._pendingDuelOut = null;
        G.say(`${sanitizePlayerDisplay(payload.fromName)} đã từ chối lời mời Tỉ Thí.`, 3.5);
      }
      break;
    }

    case 'pk_hit': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      const inDuelWithAttacker = Boolean(G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === String(senderId).toLowerCase());
      if (!inDuelWithAttacker && isPartyMember(G, senderId)) return; // Hard friendly-fire guard!
      const inSectSiege = isInsideHostileSiegeTerritory(G, G.P.x, G.P.y);
      if (!inDuelWithAttacker && !inSectSiege && (G.isSafe?.() || inCity(G.P.x, G.P.y))) return;

      const attackerRp = G.remotePlayers.get(senderId);
      const hitCheck = validateIncomingPkHit({
        payload,
        attackerRp,
        defenderP: G.P,
        inDuelWithAttacker: inDuelWithAttacker || inSectSiege,
      });
      if (!hitCheck.ok) return;

      const dmg = Math.max(1, Math.round(Number(hitCheck.dmg) || 1));
      if (inDuelWithAttacker) {
        G.P.hp = Math.max(1, Math.round((Number(G.P.hp) || 1) - dmg));
      } else {
        G.P.hp = Math.max(0, Math.round((Number(G.P.hp) || 0) - dmg));
      }
      if (G.FX) {
        G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 28, txt: `-${dmg}`, c: '#ff5252', life: 0.9, m: 0.9 });
      }
      if ((inDuelWithAttacker && G.P.hp <= 1) || (!inDuelWithAttacker && G.P.hp <= 0)) {
        const winnerName = sanitizePlayerDisplay(attackerRp?.name || payload.fromName || 'Đối thủ');
        const isDuel = !!inDuelWithAttacker;
        broadcastGameEvent('pk_defeat', {
          fromId: selfId,
          fromName: G.P.name,
          toId: senderId,
          isDuel,
        });
        if (isDuel) {
          finishActiveDuel(G, { won: false, reason: 'ko', opponentName: winnerName });
        } else {
          grantTeleportGrace(selfId, 3000);
          G.say(`💀 Bạn bị ${winnerName} đánh bại! Hồi sinh tại Thiên Thành.`, 5);
          G.P.hp = G.P.mhp;
          G.P.x = 460;
          G.P.y = 460;
        }
      }
      break;
    }

    case 'pk_defeat': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      const loserRp = G.remotePlayers.get(senderId);
      const isActiveDuel = Boolean(G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === String(senderId).toLowerCase());
      if (payload.isDuel && !isActiveDuel) {
        recordViolation(senderId, 'spoofed_duel_defeat', 'No active duel');
        return;
      }
      if (!payload.reason && loserRp && (loserRp.hp || 0) > Math.max(50, (loserRp.mhp || 100) * 0.6)) {
        recordViolation(senderId, 'suspicious_pk_defeat', `hp=${loserRp.hp}/${loserRp.mhp}`);
        return;
      }
      if (payload.isDuel && isActiveDuel) {
        finishActiveDuel(G, { won: true, reason: payload.reason || 'ko', opponentName: sanitizePlayerDisplay(payload.fromName) });
      } else {
        onRemotePlayerKilledInSiege(G, senderId);
        G.say(`⚔️ Bạn đã đánh bại ${sanitizePlayerDisplay(payload.fromName)}!`, 4.5);
      }
      break;
    }

    case 'sect_state_sync': {
      ingestRealtimeSectChange(G, payload);
      break;
    }

    case 'sect_siege_alert': {
      handleIncomingSectSiegeAlert(G, payload);
      break;
    }

    case 'private_dm': {
      if (String(payload.toId || payload.receiverId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      const added = ingestIncomingPrivateDm(G, payload);
      if (added) {
        if (typeof G.refreshChat === 'function') G.refreshChat(true);
        G.say?.(`💌 Tin nhắn riêng mới từ ${sanitizePlayerDisplay(payload.senderName || 'Tu Sĩ')}`, 3.2);
      }
      break;
    }

    case 'party_req':
    case 'party_invite': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.ts && Date.now() - Number(payload.ts) > 15000) return;
      openIncomingPartyPrompt(G, { ...payload, fromId: senderId });
      break;
    }

    case 'party_reply': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.accepted) {
        addMemberToPartyOnAccept(G, senderId, payload.fromName);
        G.say(`👥 ${sanitizePlayerDisplay(payload.fromName)} đã gia nhập Tổ Đội!`, 4);
      } else {
        G.say(`${sanitizePlayerDisplay(payload.fromName)} đã từ chối lời mời tổ đội.`, 3);
      }
      break;
    }

    case 'party_sync': {
      applyIncomingPartySync(G, { ...payload, fromId: senderId });
      break;
    }

    case 'party_exp_share': {
      handleIncomingPartyExpShare(G, { ...payload, fromId: senderId });
      break;
    }

    case 'trade_req':
    case 'trade_invite':
    case 'trade_start':
    case 'trade_state_sync':
    case 'trade_completed':
    case 'trade_cancel': {
      const normalizedEvt = evt === 'trade_req' ? 'trade_invite' : evt;
      if (normalizedEvt === 'trade_invite' && payload.ts && Date.now() - Number(payload.ts) > 15000) return;
      handleIncomingTradeEvent(G, normalizedEvt, { ...payload, fromId: senderId }, openIncomingTradePrompt);
      break;
    }

    case 'friend_req':
    case 'friend_request': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.ts && Date.now() - Number(payload.ts) > 60000) return;
      handleIncomingFriendRequest(G, { ...payload, fromId: senderId });
      break;
    }

    case 'friend_reply': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      handleIncomingFriendReply(G, { ...payload, fromId: senderId });
      break;
    }

    case 'friend_removed': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      handleIncomingFriendRemoved(G, { ...payload, fromId: senderId });
      break;
    }

    default:
      break;
  }
}

export function tryDamageRemotePlayers(G, originX, originY, radius, rawDmg, isSkill = false) {
  if (!G || !G.P || !G.remotePlayers || G.remotePlayers.size === 0) return 0;
  const selfId = getSelfId(G);
  let hits = 0;

  for (const rp of G.remotePlayers.values()) {
    if (!isSameLayer(G, rp)) continue;
    if (Math.hypot(rp.x - originX, rp.y - originY) > radius) continue;

    // HARD LAW: Hộ Sơn Trận & Locked Tier-4 Master Gate block 100% ranged/AoE attacks across sealed gates!
    const blockedSect = checkAnySectBarrierBlock(G.P, rp, getAllOpenWorldSects(), selfId);
    if (blockedSect) {
      emitBarrierBlockedFx(G, rp.x, rp.y, blockedSect.id);
      continue;
    }

    const isDuelTarget = Boolean(G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === String(rp.id).toLowerCase());
    if (isDuelTarget && !isDuelCombatLive(G)) continue; // Wait for 3-2-1 countdown to finish!
    if (!isDuelTarget && isPartyMember(G, rp.id)) continue; // HARD LAW: NEVER damage teammates even when PK Red is ON!

    const inSectSiege = isInsideHostileSiegeTerritory(G, rp.x, rp.y);
    const isRedPkAllowed = (G.pkMode === 'pk' || inSectSiege) && !G.isSafe?.() && !rp.safe;
    if (!isDuelTarget && !isRedPkAllowed) continue;

    const finalDmg = Math.max(5, Math.round((Number(rawDmg) || 10) * (isSkill ? 0.9 : 0.7)));
    broadcastGameEvent('pk_hit', {
      fromId: selfId,
      fromName: G.P.name,
      toId: rp.id,
      dmg: finalDmg,
      isSkill,
    });
    if (G.FX) {
      G.FX.push({ k: 't', x: rp.x, y: rp.y - 30, txt: `-${finalDmg}`, c: '#ff9800', life: 0.8, m: 0.8 });
    }
    hits++;
  }
  return hits;
}

export function getVisibleRemotePlayers(G) {
  if (!G || !G.remotePlayers) return [];
  const out = [];
  for (const rp of G.remotePlayers.values()) {
    if (isSameLayer(G, rp)) out.push(rp);
  }
  return out;
}

export function getVisibleRemoteCompanions(G) {
  if (!G || !G.remotePlayers) return [];
  const out = [];
  for (const rp of G.remotePlayers.values()) {
    if (!isSameLayer(G, rp) || !Array.isArray(rp.companions)) continue;
    for (let i = 0; i < rp.companions.length; i++) {
      const c = rp.companions[i];
      if (c) out.push({ ...c, ownerName: rp.name || c.ownerName || 'Tu Sĩ' });
    }
  }
  return out;
}

export function findRemotePlayerAt(G, wx, wy, hitR = 32) {
  if (!G || !G.remotePlayers) return null;
  let best = null;
  let bestD = hitR;
  for (const rp of G.remotePlayers.values()) {
    if (!isSameLayer(G, rp)) continue;
    const d = Math.hypot(rp.x - wx, rp.y - wy);
    if (d <= bestD) {
      bestD = d;
      best = rp;
    }
  }
  return best;
}

function runBackgroundHeartbeatTick() {
  if (manuallyClosed) return;
  if (typeof window !== 'undefined' && window.__DTDL_SESSION_KICKED__) {
    stopBackgroundHeartbeatWorker();
    return;
  }
  bgTickCount += 1;
  const now = Date.now();
  // 0) LAYER 2 — Guaranteed 5-second Single-Device Session Verification inside Web Worker (immune to tab throttling!)
  if (activeG && activeG.P && !activeG.networkFrozen && _onSessionHeartbeatHandler) {
    if (now - lastSessionVerifyAt >= SESSION_WORKER_VERIFY_MS) {
      lastSessionVerifyAt = now;
      try { _onSessionHeartbeatHandler(activeG); } catch { /* ignore */ }
    }
  }
  // 1) Reconnect automatically if WebSocket dropped while backgrounded
  if (!manuallyClosed && (!ws || ws.readyState === 3)) {
    if (activeG) connectSocket(activeG);
    return;
  }
  // 2) Send Phoenix keepalive every ~20s (10 ticks x 2s)
  if (ws && ws.readyState === 1 && bgTickCount % 10 === 0) {
    sendFrame('phoenix', 'heartbeat', {});
  }
  // 3) Send player position presence heartbeat every 2s EVEN WHEN TAB IS HIDDEN (defeats rAF freeze!)
  if (joined && activeG && activeG.P) {
    if (now - lastBroadcastAt >= IDLE_HEARTBEAT_POS_MS - 250) {
      const snap = buildSelfSnapshot(activeG);
      if (snap) {
        lastBroadcastAt = now;
        broadcastGameEvent('pos', snap);
      }
    }
  }
}

export function startBackgroundHeartbeatWorker() {
  stopBackgroundHeartbeatWorker();
  bgTickCount = 0;

  // Prefer Blob Web Worker: browsers throttle main-thread rAF & setInterval on hidden tabs,
  // but dedicated Web Workers keep firing cleanly so 2 tabs with 2 different accounts stay online!
  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const code = `setInterval(function(){ postMessage('tick'); }, ${BG_WORKER_TICK_MS});`;
      const blob = new Blob([code], { type: 'application/javascript' });
      bgWorkerUrl = URL.createObjectURL(blob);
      bgWorker = new Worker(bgWorkerUrl);
      bgWorker.onmessage = () => runBackgroundHeartbeatTick();
      realtimeState.workerHeartbeatActive = true;
      return true;
    } catch {
      stopBackgroundHeartbeatWorker();
    }
  }

  // Fallback timer (e.g. Node tests or restricted CSP environments)
  hbTimer = setInterval(() => runBackgroundHeartbeatTick(), BG_WORKER_TICK_MS);
  realtimeState.workerHeartbeatActive = false;
  return false;
}

export function stopBackgroundHeartbeatWorker() {
  if (bgWorker) {
    try { bgWorker.terminate(); } catch { /* ignore */ }
    bgWorker = null;
  }
  if (bgWorkerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try { URL.revokeObjectURL(bgWorkerUrl); } catch { /* ignore */ }
    bgWorkerUrl = null;
  }
  if (hbTimer) {
    clearInterval(hbTimer);
    hbTimer = null;
  }
  realtimeState.workerHeartbeatActive = false;
}

function connectSocket(G) {
  if (manuallyClosed || typeof WebSocket === 'undefined') return;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;

  try {
    ws = new WebSocket(getRealtimeWsUrl());
  } catch (err) {
    realtimeState.lastError = String(err);
    scheduleReconnect(G);
    return;
  }

  ws.onopen = () => {
    realtimeState.connected = true;
    realtimeState.lastError = null;
    reconnectDelay = 2000;
    joinRef += 1;
    sendFrame(CHANNEL_TOPIC, 'phx_join', {
      config: {
        broadcast: { ack: false, self: false },
        presence: { key: getSelfId(G) },
        postgres_changes: [
          { event: 'INSERT', schema: 'public', table: 'world_chat_messages' },
          { event: '*', schema: 'public', table: 'open_world_sects' },
          { event: '*', schema: 'public', table: 'dungeon_instances' },
        ],
      },
    }, nextRef(), joinRef);

    // LAYER 1 — Subscribe to private per-account session lock channel: realtime:session_lock:<user_id>
    const lockUid = _pendingSessionClaim?.userId || (activeG?.user?.id || G?.user?.id);
    if (lockUid) {
      joinSessionLockChannel(lockUid);
    }

    startBackgroundHeartbeatWorker();
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.event === 'phx_reply' && sessionLockTopic && msg.topic === sessionLockTopic && msg.payload?.status === 'ok') {
        sessionLockJoined = true;
        realtimeState.sessionLockJoined = true;
        flushPendingSessionClaim();
        return;
      }
      if (msg.event === 'phx_reply' && msg.topic === CHANNEL_TOPIC && msg.payload?.status === 'ok') {
        joined = true;
        realtimeState.joined = true;
        lastSentSig = '';
        // Immediately announce presence so other tabs see us in <300ms
        const snap = buildSelfSnapshot(activeG || G);
        if (snap) {
          lastBroadcastAt = Date.now();
          broadcastGameEvent('pos', snap);
        }
        while (_pendingDmBroadcasts.length > 0) {
          const pending = _pendingDmBroadcasts.shift();
          broadcastGameEvent('private_dm', pending);
        }
        return;
      }
      if (msg.event === 'broadcast' && sessionLockTopic && msg.topic === sessionLockTopic && msg.payload) {
        const subEvt = msg.payload.event;
        const subData = msg.payload.payload || {};
        if (subEvt === 'SESSION_CLAIMED' && subData.new_session_token && _onSessionClaimedHandler) {
          try {
            _onSessionClaimedHandler(subData.new_session_token, subData);
          } catch { /* ignore */ }
        }
        return;
      }
      if (msg.event === 'postgres_changes' && msg.payload) {
        const tbl = msg.payload?.data?.table || msg.payload?.table || '';
        if (tbl === 'open_world_sects') {
          ingestRealtimeSectChange(activeG || G, msg.payload);
        } else if (tbl === 'dungeon_instances') {
          ingestRealtimeDungeonInstanceChange(activeG || G, msg.payload);
        } else {
          handleIncomingPostgresChat(activeG || G, msg.payload);
        }
        return;
      }
      if (msg.event === 'broadcast' && msg.payload) {
        const subEvt = msg.payload.event;
        const subData = msg.payload.payload;
        handleIncomingBroadcast(activeG || G, subEvt, subData);
      }
    } catch { /* ignore malformed frame */ }
  };

  ws.onerror = () => {
    realtimeState.lastError = 'ws_error';
  };

  ws.onclose = () => {
    realtimeState.connected = false;
    realtimeState.joined = false;
    realtimeState.sessionLockJoined = false;
    joined = false;
    sessionLockJoined = false;
    if (!manuallyClosed) scheduleReconnect(G);
  };
}

function scheduleReconnect(G) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSocket(G);
  }, reconnectDelay);
  reconnectDelay = Math.min(15000, reconnectDelay * 1.5);
}

export function initRealtimeMultiplayer(G) {
  activeG = G;
  if (!G.remotePlayers) G.remotePlayers = new Map();
  if (!G.pkMode) G.pkMode = 'peace';
  if (!G.partyMembers) G.partyMembers = [];
  if (!G.activeDuel) G.activeDuel = null;
  G.openRemotePlayerMenu = (rp) => openRemotePlayerMenu(G, rp);
  manuallyClosed = false;
  connectSocket(G);

  // When returning to tab, NEVER disconnect on hidden; gently resync position & reconnect if needed on visible
  if (!visHandlerBound && typeof document !== 'undefined') {
    visHandlerBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || manuallyClosed || !activeG || !activeG.P) return;
      if (!ws || ws.readyState === 3) {
        connectSocket(activeG);
      } else if (joined) {
        const snap = buildSelfSnapshot(activeG);
        if (snap) {
          lastBroadcastAt = Date.now();
          broadcastGameEvent('pos', snap);
        }
      }
    });
  }
}

export function stopRealtimeMultiplayer() {
  manuallyClosed = true;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  stopBackgroundHeartbeatWorker();
  if (ws) {
    try { ws.close(); } catch { /* ignore */ }
    ws = null;
  }
  joined = false;
  sessionLockJoined = false;
  sessionLockTopic = null;
  _pendingSessionClaim = null;
  realtimeState.connected = false;
  realtimeState.joined = false;
  realtimeState.sessionLockJoined = false;
  realtimeState.sessionLockChannel = null;
}

export function updateRealtimeMultiplayer(G, dt) {
  if (!G || !G.P) return;
  if (!G.remotePlayers) G.remotePlayers = new Map();

  // 1. Interpolate remote players & their companions smoothly, tick remote attack anims & prune stale ones
  const now = Date.now();
  const lerp = Math.min(1, dt * 12);
  let removed = false;
  for (const [id, rp] of G.remotePlayers.entries()) {
    if (now - (rp.lastSeen || 0) > STALE_PLAYER_MS) {
      G.remotePlayers.delete(id);
      removed = true;
      continue;
    }
    rp.x += (rp.tx - rp.x) * lerp;
    rp.y += (rp.ty - rp.y) * lerp;
    if ((rp._atkAnimTimer || 0) > 0) rp._atkAnimTimer = Math.max(0, rp._atkAnimTimer - dt);
    if (Array.isArray(rp.companions)) {
      for (let ci = 0; ci < rp.companions.length; ci++) {
        const c = rp.companions[ci];
        if (!c) continue;
        if (c.tx != null) c.x += (c.tx - c.x) * lerp;
        if (c.ty != null) c.y += (c.ty - c.y) * lerp;
      }
    }
  }
  if (removed) realtimeState.onlineCount = 1 + G.remotePlayers.size;

  // 2. Broadcast local player position & full visual presence (throttled 10 Hz + idle keepalive)
  if (!joined) return;
  if (now - lastBroadcastAt < SYNC_INTERVAL_MS) return;
  const snap = buildSelfSnapshot(G);
  if (!snap) return;
  const vis = snap.visibilityPrefs || {};
  const sig = `${snap.x}|${snap.y}|${snap.hp}|${snap.mounted ? 1 : 0}|${snap.outfitKey}|${snap.weaponSprite}|${snap.mountId}|${snap.lv}|${snap.companions?.length || 0}|${vis.showRealm ? 1 : 0}${vis.showSpiritRings ? 1 : 0}${vis.showAura ? 1 : 0}${vis.showLevel ? 1 : 0}|${snap.pkMode}|${snap.duelTargetId || ''}|${snap.inDungeon || ''}|${snap.inCelestial ? 1 : 0}|${snap.inHomestead ? 1 : 0}|${snap.inSect ? 1 : 0}`;
  if (sig === lastSentSig && (now - lastBroadcastAt) < IDLE_HEARTBEAT_POS_MS) return;

  lastSentSig = sig;
  lastBroadcastAt = now;
  broadcastGameEvent('pos', snap);
}

