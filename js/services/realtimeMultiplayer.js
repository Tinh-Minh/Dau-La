// Supabase Realtime Multiplayer Client (Zero-Dependency Phoenix Channels WebSocket)
// Connects directly to the live Supabase Realtime server so APK, EXE & Web players
// see each other, move, chat, duel, PK, party, trade & emote in real time!

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, setChatRealtimeBroadcaster } from './supabaseCloud.js';
import { ingestIncomingChatMessage } from './chatService.js';
import { setPrivateDmBroadcaster, ingestIncomingPrivateDm } from './privateChatService.js';
import { realmLabel } from '../config/constants.js';
import { getRegionAt, inCity } from '../config/worldData.js';
import { openRemotePlayerMenu, openIncomingDuelPrompt, openIncomingPartyPrompt } from '../systems/playerInteractionUI.js';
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

function buildSelfSnapshot(G) {
  const P = G.P;
  if (!P) return null;
  const r = getRegionAt(P.x, P.y);
  return {
    id: getSelfId(G),
    name: P.name || G.user?.displayName || 'Tu Sĩ',
    lv: P.lv || 1,
    realm: realmLabel(P.lv || 1),
    soulIdx: G.soulIdx || 0,
    soulName: G.sp?.n || 'Tán Tu',
    gender: G.gender || 'male',
    x: Math.round(P.x),
    y: Math.round(P.y),
    face: +(P.face || 0).toFixed(2),
    dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
    animState: P.locomotion?.animState || (P.mounted ? 'mounted' : 'idle'),
    isMounted: !!P.mounted,
    hp: Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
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
    sectName: P.sect?.name || '',
    safe: !!G.isSafe?.(),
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
  } else if (evt === 'pk_hit') {
    if (!checkRateLimit(`rt_pk:${senderId}`, 8, 1000)) return;
  } else {
    if (!checkRateLimit(`rt_evt:${senderId}`, 5, 2000)) {
      recordViolation(senderId, 'broadcast_spam', evt);
      return;
    }
  }

  if (!G.remotePlayers) G.remotePlayers = new Map();

  switch (evt) {
    case 'dungeon_portal_opened': {
      ingestRealtimeDungeonInstanceChange(G, { eventType: 'INSERT', new: payload });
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
      if (existing) {
        existing.tx = moveCheck.x;
        existing.ty = moveCheck.y;
        existing.face = Number(payload.face) || 0;
        existing.dir8 = Number.isInteger(payload.dir8) ? ((payload.dir8 % 8) + 8) % 8 : (existing.dir8 || 0);
        existing.animState = typeof payload.animState === 'string' ? payload.animState : (payload.mounted ? 'mounted' : 'idle');
        existing.isMounted = Boolean(payload.isMounted ?? payload.mounted);
        existing.hp = safeHp;
        existing.mhp = safeMhp;
        existing.lv = safeLv;
        existing.realm = sanitizePlayerDisplay(payload.realm || 'Phàm Nhân', 32);
        existing.name = safeName;
        existing.soulIdx = Number(payload.soulIdx) || 0;
        existing.soulName = sanitizePlayerDisplay(payload.soulName || 'Tán Tu', 28);
        existing.gender = payload.gender === 'female' ? 'female' : 'male';
        existing.mounted = !!payload.mounted;
        existing.pkMode = payload.pkMode === 'pk' ? 'pk' : 'peace';
        existing.duelTargetId = payload.duelTargetId ? String(payload.duelTargetId) : null;
        existing.regionId = Number(payload.regionId) || 0;
        existing.inDungeon = payload.inDungeon ? String(payload.inDungeon) : null;
        existing.inCelestial = !!payload.inCelestial;
        existing.inHomestead = !!payload.inHomestead;
        existing.inSect = !!payload.inSect;
        existing.sectName = sanitizePlayerDisplay(payload.sectName || '', 32);
        existing.daoHanh = Math.max(0, Number(payload.daoHanh) || 0);
        existing.atk = Math.max(5, Math.min(50000, Number(payload.atk) || 20));
        existing.safe = !!payload.safe;
        existing.lastSeen = Date.now();
      } else {
        G.remotePlayers.set(senderId, {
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
          lastSeen: Date.now(),
        });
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
      const rp = G.remotePlayers.get(senderId);
      const mod = moderateChatMessage({ senderId, senderName: payload.fromName, channel: 'world', text: payload.text || '👋', skipRateLimit: true });
      if (mod.ok && rp && G.FX) {
        G.FX.push({ k: 't', x: rp.x, y: rp.y - 46, txt: mod.text || '👋', c: '#fde68a', life: 2.0, m: 2.0 });
      }
      break;
    }

    case 'whisper': {
      if (payload.toId !== selfId) return;
      const mod = moderateChatMessage({ senderId, senderName: payload.fromName, channel: 'world', text: payload.text, skipRateLimit: true });
      if (!mod.ok) return;
      G.say(`💬 [Mật] ${mod.sender}: ${mod.text}`, 5);
      if (G.broadcastSystem) G.broadcastSystem(`💬 [Mật từ ${mod.sender}]: ${mod.text}`);
      break;
    }

    case 'pk_duel_req': {
      if (payload.toId !== selfId) return;
      openIncomingDuelPrompt(G, payload);
      break;
    }

    case 'pk_duel_reply': {
      if (payload.toId !== selfId) return;
      if (payload.accepted) {
        G.activeDuel = {
          targetId: payload.fromId,
          targetName: payload.fromName,
          startedAt: Date.now(),
        };
        G.say(`⚔️ ${payload.fromName} đã nhận lời Tỉ Thí! Bắt đầu giao chiến!`, 4.5);
      } else {
        G.say(`${payload.fromName} đã từ chối lời mời Tỉ Thí.`, 3.5);
      }
      break;
    }

    case 'pk_hit': {
      if (payload.toId !== selfId) return;
      const inDuelWithAttacker = G.activeDuel && G.activeDuel.targetId === senderId;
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

      const dmg = hitCheck.dmg;
      G.P.hp = Math.max(0, G.P.hp - dmg);
      if (G.FX) {
        G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 28, txt: `-${dmg}`, c: '#ff5252', life: 0.9, m: 0.9 });
      }
      if (G.P.hp <= 0) {
        const winnerName = sanitizePlayerDisplay(attackerRp?.name || payload.fromName || 'Đối thủ');
        const isDuel = !!inDuelWithAttacker;
        broadcastGameEvent('pk_defeat', {
          fromId: selfId,
          fromName: G.P.name,
          toId: senderId,
          isDuel,
        });
        if (isDuel) {
          G.activeDuel = null;
          G.P.hp = Math.max(1, Math.round(G.P.mhp * 0.35));
          G.say(`⚔️ Bạn đã bại trong trận Tỉ Thí với ${winnerName}! (Giữ nguyên đồ & tu vi)`, 5);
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
      if (payload.toId !== selfId) return;
      const loserRp = G.remotePlayers.get(senderId);
      const isActiveDuel = G.activeDuel?.targetId === senderId;
      // Reject spoofed duel victory if no duel active or opponent still had high HP
      if (payload.isDuel && !isActiveDuel) {
        recordViolation(senderId, 'spoofed_duel_defeat', 'No active duel');
        return;
      }
      if (loserRp && (loserRp.hp || 0) > Math.max(50, (loserRp.mhp || 100) * 0.6)) {
        recordViolation(senderId, 'suspicious_pk_defeat', `hp=${loserRp.hp}/${loserRp.mhp}`);
        return;
      }
      if (payload.isDuel && isActiveDuel) {
        G.activeDuel = null;
        G.say(`🏆 Bạn đã CHIẾN THẮNG trận Tỉ Thí với ${sanitizePlayerDisplay(payload.fromName)}!`, 5);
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

    case 'party_req': {
      if (payload.toId !== selfId) return;
      openIncomingPartyPrompt(G, payload);
      break;
    }

    case 'party_reply': {
      if (payload.toId !== selfId) return;
      if (payload.accepted) {
        if (!Array.isArray(G.partyMembers)) G.partyMembers = [];
        if (!G.partyMembers.some((m) => m.id === payload.fromId)) {
          G.partyMembers.push({ id: payload.fromId, name: payload.fromName });
        }
        G.say(`👥 ${payload.fromName} đã gia nhập tổ đội!`, 4);
      } else {
        G.say(`${payload.fromName} đã từ chối lời mời tổ đội.`, 3);
      }
      break;
    }

    case 'trade_req': {
      if (payload.toId !== selfId) return;
      G.say(`⚖️ ${payload.fromName} muốn giao dịch với bạn! Hãy mở Chợ/Giao Dịch.`, 5);
      break;
    }

    case 'friend_req': {
      if (payload.toId !== selfId) return;
      if (!Array.isArray(G.P.friends)) G.P.friends = [];
      if (!G.P.friends.some((f) => f.id === payload.fromId)) {
        G.P.friends.push({ id: payload.fromId, name: payload.fromName, addedAt: Date.now() });
        G.autoSave?.();
      }
      G.say(`🤝 ${payload.fromName} đã kết bạn với bạn!`, 4);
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

    // HARD LAW: Hộ Sơn Trận blocks 100% attacks from outsiders targeting players inside an intact Sect!
    const blockedSect = checkAnySectBarrierBlock(G.P, rp, getAllOpenWorldSects());
    if (blockedSect) {
      emitBarrierBlockedFx(G, rp.x, rp.y, blockedSect.id);
      continue;
    }

    const isDuelTarget = G.activeDuel && G.activeDuel.targetId === rp.id;
    const inSectSiege = isInsideHostileSiegeTerritory(G, rp.x, rp.y);
    const isRedPkAllowed = (G.pkMode === 'pk' || inSectSiege) && !G.isSafe?.() && !rp.safe;
    if (!isDuelTarget && !isRedPkAllowed) continue;

    const finalDmg = Math.max(5, Math.round(rawDmg * (isSkill ? 0.9 : 0.7)));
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

  // 1. Interpolate remote players smoothly & prune stale ones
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
  }
  if (removed) realtimeState.onlineCount = 1 + G.remotePlayers.size;

  // 2. Broadcast local player position (throttled 10 Hz + idle keepalive)
  if (!joined) return;
  if (now - lastBroadcastAt < SYNC_INTERVAL_MS) return;
  const snap = buildSelfSnapshot(G);
  if (!snap) return;
  const sig = `${snap.x}|${snap.y}|${snap.hp}|${snap.mounted ? 1 : 0}|${snap.pkMode}|${snap.duelTargetId || ''}|${snap.inDungeon || ''}|${snap.inCelestial ? 1 : 0}|${snap.inHomestead ? 1 : 0}|${snap.inSect ? 1 : 0}`;
  if (sig === lastSentSig && (now - lastBroadcastAt) < IDLE_HEARTBEAT_POS_MS) return;

  lastSentSig = sig;
  lastBroadcastAt = now;
  broadcastGameEvent('pos', snap);
}

