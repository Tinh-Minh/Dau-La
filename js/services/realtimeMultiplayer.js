// Supabase Realtime Multiplayer Client (Zero-Dependency Phoenix Channels WebSocket)
// Connects directly to the live Supabase Realtime server so APK, EXE & Web players
// see each other, move, chat, duel, PK, party, trade & emote in real time!

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabaseCloud.js';
import { realmLabel } from '../config/constants.js';
import { getRegionAt, inCity } from '../config/worldData.js';
import { openRemotePlayerMenu, openIncomingDuelPrompt, openIncomingPartyPrompt } from '../systems/playerInteractionUI.js';
import { computeDaoHanh } from '../entities/player.js';

const REALTIME_WS_URL = `${SUPABASE_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_PUBLISHABLE_KEY)}&vsn=1.0.0`;
const CHANNEL_TOPIC = 'realtime:dtdl_world';
const SYNC_INTERVAL_MS = 100; // 10 Hz smooth real-time broadcast
const IDLE_HEARTBEAT_POS_MS = 2200;
const STALE_PLAYER_MS = 12000;
const PHX_HEARTBEAT_MS = 25000;

let ws = null;
let joinRef = 1;
let msgRef = 1;
let joined = false;
let hbTimer = null;
let reconnectTimer = null;
let reconnectDelay = 2000;
let lastBroadcastAt = 0;
let lastSentSig = '';
let activeG = null;
let manuallyClosed = false;

export const realtimeState = {
  connected: false,
  joined: false,
  onlineCount: 1,
  lastError: null,
  channel: CHANNEL_TOPIC,
};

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
  return sendFrame(CHANNEL_TOPIC, 'broadcast', {
    type: 'broadcast',
    event: eventName,
    payload: {
      ...payload,
      ts: Date.now(),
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
    hp: Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
    atk: Math.round(P.atk || 20),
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

function handleIncomingBroadcast(G, evt, payload) {
  if (!G || !G.P || !payload) return;
  const selfId = getSelfId(G);
  if (payload.fromId === selfId || (evt === 'pos' && payload.id === selfId)) return;

  if (!G.remotePlayers) G.remotePlayers = new Map();

  switch (evt) {
    case 'pos': {
      const existing = G.remotePlayers.get(payload.id);
      if (existing) {
        existing.tx = payload.x;
        existing.ty = payload.y;
        existing.face = payload.face;
        existing.hp = payload.hp;
        existing.mhp = payload.mhp;
        existing.lv = payload.lv;
        existing.realm = payload.realm;
        existing.name = payload.name;
        existing.soulIdx = payload.soulIdx;
        existing.soulName = payload.soulName;
        existing.gender = payload.gender;
        existing.mounted = payload.mounted;
        existing.pkMode = payload.pkMode;
        existing.duelTargetId = payload.duelTargetId;
        existing.regionId = payload.regionId;
        existing.inDungeon = payload.inDungeon;
        existing.inCelestial = payload.inCelestial;
        existing.inHomestead = payload.inHomestead;
        existing.inSect = payload.inSect;
        existing.sectName = payload.sectName;
        existing.daoHanh = payload.daoHanh;
        existing.atk = payload.atk;
        existing.safe = payload.safe;
        existing.lastSeen = Date.now();
      } else {
        G.remotePlayers.set(payload.id, {
          ...payload,
          tx: payload.x,
          ty: payload.y,
          lastSeen: Date.now(),
        });
      }
      realtimeState.onlineCount = 1 + G.remotePlayers.size;
      break;
    }

    case 'emote': {
      const rp = G.remotePlayers.get(payload.fromId);
      if (rp && G.FX) {
        G.FX.push({ k: 't', x: rp.x, y: rp.y - 46, txt: payload.text || '👋', c: '#fde68a', life: 2.0, m: 2.0 });
      }
      break;
    }

    case 'whisper': {
      if (payload.toId !== selfId) return;
      G.say(`💬 [Mật] ${payload.fromName}: ${payload.text}`, 5);
      if (G.broadcastSystem) G.broadcastSystem(`💬 [Mật từ ${payload.fromName}]: ${payload.text}`);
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
      const inDuelWithAttacker = G.activeDuel && G.activeDuel.targetId === payload.fromId;
      if (!inDuelWithAttacker && (G.isSafe?.() || inCity(G.P.x, G.P.y))) return;

      const dmg = Math.max(1, Math.round(Number(payload.dmg) || 10));
      G.P.hp = Math.max(0, G.P.hp - dmg);
      if (G.FX) {
        G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 28, txt: `-${dmg}`, c: '#ff5252', life: 0.9, m: 0.9 });
      }
      if (G.P.hp <= 0) {
        const winnerName = payload.fromName || 'Đối thủ';
        const isDuel = !!inDuelWithAttacker;
        broadcastGameEvent('pk_defeat', {
          fromId: selfId,
          fromName: G.P.name,
          toId: payload.fromId,
          isDuel,
        });
        if (isDuel) {
          G.activeDuel = null;
          G.P.hp = Math.max(1, Math.round(G.P.mhp * 0.35));
          G.say(`⚔️ Bạn đã bại trong trận Tỉ Thí với ${winnerName}! (Giữ nguyên đồ & tu vi)`, 5);
        } else {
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
      if (payload.isDuel && G.activeDuel?.targetId === payload.fromId) {
        G.activeDuel = null;
        G.say(`🏆 Bạn đã CHIẾN THẮNG trận Tỉ Thí với ${payload.fromName}!`, 5);
      } else {
        G.say(`⚔️ Bạn đã đánh bại ${payload.fromName}!`, 4.5);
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

    const isDuelTarget = G.activeDuel && G.activeDuel.targetId === rp.id;
    const isRedPkAllowed = G.pkMode === 'pk' && !G.isSafe?.() && !rp.safe;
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

function connectSocket(G) {
  if (manuallyClosed || typeof WebSocket === 'undefined') return;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;

  try {
    ws = new WebSocket(REALTIME_WS_URL);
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
      },
    }, nextRef(), joinRef);

    if (hbTimer) clearInterval(hbTimer);
    hbTimer = setInterval(() => {
      sendFrame('phoenix', 'heartbeat', {});
    }, PHX_HEARTBEAT_MS);
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.event === 'phx_reply' && msg.topic === CHANNEL_TOPIC && msg.payload?.status === 'ok') {
        joined = true;
        realtimeState.joined = true;
        lastSentSig = '';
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
    joined = false;
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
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
}

export function stopRealtimeMultiplayer() {
  manuallyClosed = true;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
  if (ws) {
    try { ws.close(); } catch { /* ignore */ }
    ws = null;
  }
  joined = false;
  realtimeState.connected = false;
  realtimeState.joined = false;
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
