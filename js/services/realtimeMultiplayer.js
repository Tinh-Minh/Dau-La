// Supabase Realtime Multiplayer Client (Zero-Dependency Phoenix Channels WebSocket)
// Connects directly to the live Supabase Realtime server so APK, EXE & Web players
// see each other, move, chat, duel, PK, party, trade & emote in real time!

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, setChatRealtimeBroadcaster } from './supabaseCloud.js';
import { activeSessionStore } from './sessionGuard.js';
import { ingestIncomingChatMessage } from './chatService.js';
import { setPrivateDmBroadcaster, ingestIncomingPrivateDm } from './privateChatService.js';
import { realmLabel } from '../config/constants.js';
import { getRegionAt, inCity } from '../config/worldData.js';
import { assets, getPlayerOutfitSprite, getPlayerWeaponSprite } from '../core/assetLoader.js';
import { getCanonicalCharacterAppearance, getCanonicalLocalPlayerAppearance, getCharacterVisualBundle } from '../render/characterAppearanceRegistry.js';
import { getEquippedWeaponType } from '../config/items.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { playSkillVfx, buildSkillCastEvent, playBasicAttackVfx, buildBasicAttackEvent } from '../render/skillVfxEngine.js';
import { setSupportRealtimeHooks, handleIncomingAllyBuffSync, getActiveBuffModifiers } from '../systems/supportBuffSystem.js';
import { isTabHidden } from '../core/tabLifecycleManager.js';
import { openRemotePlayerMenu, openIncomingDuelPrompt, openIncomingPartyPrompt, openIncomingTradePrompt } from '../systems/playerInteractionUI.js';
import {
  setInteractionRealtimeHooks,
  notifyRemoteAppearanceChanged,
  startActiveDuel,
  finishActiveDuel,
  isDuelCombatLive,
  isPartyMember,
  handleIncomingPartyInvite,
  handleIncomingPartyInviteRejectedAlreadyInParty,
  handleIncomingPartyDisbanded,
  addMemberToPartyOnAccept,
  applyIncomingPartySync,
  handleIncomingPartyExpShare,
  handleIncomingFriendRequest,
  handleIncomingFriendReply,
  handleIncomingFriendRemoved,
  handleIncomingWaveEmote,
} from '../systems/playerInteractionSystem.js';
import { setPartyChatTransport, ingestIncomingPartyChatMessage } from '../systems/partyChatSystem.js';
import { setTradeBroadcaster, handleIncomingTradeEvent } from '../systems/directTradeUI.js';
import {
  evaluatePvpLegality,
  applyLocalCombatLock,
  recordPkAggressionServer,
  markDisconnectGhostServer,
  isCombatLocked,
  getPkTier,
  onPvpKillConfirmed,
  applyVictimPvpDeathPenalty,
} from '../systems/pkKarmaSystem.js';
import { computeDaoHanh, playerAtk, playerPhysicalDef, playerMagicDef } from '../entities/player.js';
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
import {
  ingestRealtimeDungeonInstanceChange,
  setDungeonOccupancyBroadcaster,
  handleIncomingDungeonOccupancyEvent,
  ingestRealtimeDungeonOccupancyRow,
} from '../systems/dungeonPortalScheduler.js';
import {
  setServerDungeonRoomTransport,
  applyServerDungeonDelta,
  applyServerDungeonAiDelta,
  handleIncomingDungeonChestClaimed,
  ingestServerDungeonPgChange,
} from '../systems/serverDungeonSync.js';

function getRealtimeWsUrl() {
  return `${SUPABASE_URL.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_PUBLISHABLE_KEY)}&vsn=1.0.0`;
}
const CHANNEL_TOPIC = 'realtime:dtdl_world';
const DUNGEON_LOBBY_TOPIC = 'realtime:dungeon_lobby_global';
const REGION_CHANNEL_PREFIX = 'dtdl:world:region:';
const SYNC_INTERVAL_MS = 100; // 10 Hz smooth real-time broadcast
const IDLE_HEARTBEAT_POS_MS = 2500; // 2.5s periodic presence/position heartbeat even while standing still
const PRESENCE_RETRACK_MS = 9000; // Refresh Phoenix Presence metadata periodically for latecomers
const STALE_PLAYER_MS = 15000; // 15s timeout to evict silent/ghost remote players
const HELLO_REPLY_COOLDOWN_MS = 1200;
const PHX_HEARTBEAT_MS = 20000;
const BG_WORKER_TICK_MS = 2000;
const SESSION_WORKER_VERIFY_MS = 9000; // 9-second backup single-device verification heartbeat inside Web Worker (Layer 1 Realtime handles <1s kick)

const REGION_SCOPED_EVENTS = new Set([
  'pos',
  'player_hello',
  'player_hello_ack',
  'force_pos_sync',
  'player_appearance_update',
  'skill_vfx_broadcast',
  'player_basic_attack',
  'pvp_damage_event',
  'pvp_damage_confirmed',
  'pk_hit',
  'pk_defeat',
  'pvp_kill_penalty',
  'hp_sync',
  'emote',
  'emote_wave',
  'ally_buff_sync',
  'companions_sync',
]);

let ws = null;
let joinRef = 1;
let msgRef = 1;
let joined = false;
let currentRegionId = 0;
let regionChannelName = `${REGION_CHANNEL_PREFIX}0`;
let regionTopic = `realtime:${REGION_CHANNEL_PREFIX}0`;
let regionJoined = false;
let regionJoinRef = 0;
let regionJoinMsgRef = '';
let worldJoinMsgRef = '';
let regionPresenceState = {};
let lastPresenceTrackAt = 0;
let _lastDropWarnAt = 0;
const _prefetchedRemoteBundles = new Set();
let clientConnId = `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const _helloReplySentAt = new Map();
let _lastMissingIdentityWarnAt = 0;
let sessionLockTopic = null;
let sessionLockJoined = false;
let sessionLockJoinRef = 0;
let partyChatTopic = null;
let partyChatJoined = false;
let partyChatJoinRef = 0;
let dungeonLobbyJoined = false;
let dungeonLobbyJoinRef = 0;
let dungeonRoomTopic = null;
let dungeonRoomInstanceId = null;
let dungeonRoomJoined = false;
let dungeonRoomJoinRef = 0;
const _pendingPartyChatMsgs = [];
const _pendingDungeonLobbyMsgs = [];
const _pendingDungeonRoomMsgs = [];
let _testBroadcastInterceptor = null;
const _seenPvpHitIds = new Set();
let _localHpSyncSeq = 0;
let _localForcePosSeq = 0;
let _pvpHitCounter = 0;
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

export function getCanonicalRegionChannelName(regionId = 0) {
  const num = Math.max(0, Math.floor(Number(regionId) || 0));
  return `${REGION_CHANNEL_PREFIX}${num}`;
}

export function getCanonicalRegionTopic(regionId = 0) {
  return `realtime:${getCanonicalRegionChannelName(regionId)}`;
}

function resolveRegionIdFromGame(G) {
  if (!G || !G.P) return 0;
  const px = Number(G.P.x);
  const py = Number(G.P.y);
  let resolved = 0;
  if (Number.isFinite(px) && Number.isFinite(py)) {
    const r = getRegionAt(px, py);
    resolved = Math.max(0, Math.floor(Number(r?.id) || 0));
  } else if (G.P.regionId != null && Number.isFinite(Number(G.P.regionId))) {
    resolved = Math.max(0, Math.floor(Number(G.P.regionId)));
  } else if (G.regionId != null && Number.isFinite(Number(G.regionId))) {
    resolved = Math.max(0, Math.floor(Number(G.regionId)));
  }
  G.regionId = resolved;
  return resolved;
}

function recordRealtimeDrop(reason, detail = '') {
  realtimeState.lastDropReason = detail ? `${reason}:${detail}` : String(reason || 'unknown');
  const now = Date.now();
  if (now - _lastDropWarnAt > 1500) {
    _lastDropWarnAt = now;
    console.warn('[RT-DROP]', realtimeState.lastDropReason);
  }
}

export function isAccountInPresenceState(presenceMap, accountId) {
  if (!presenceMap || typeof presenceMap !== 'object') return false;
  const target = normalizeIdentityToken(accountId).toLowerCase();
  if (!target) return false;
  for (const [key, entry] of Object.entries(presenceMap)) {
    const metas = extractPresenceMetas(entry);
    if (!metas.length) continue;
    if (normalizeIdentityToken(key).toLowerCase() === target) return true;
    for (let i = 0; i < metas.length; i++) {
      const m = metas[i];
      if (!m) continue;
      const mid = normalizeIdentityToken(m.accountId || m.id).toLowerCase();
      if (mid && mid === target) return true;
    }
  }
  return false;
}

export const realtimeState = {
  connected: false,
  joined: false,
  regionJoined: false,
  channelStatus: 'CLOSED', // 'SUBSCRIBED' | 'JOINED' | 'CONNECTING' | 'CLOSED' | 'TIMED_OUT' | 'CHANNEL_ERROR'
  lastFrameAt: 0,
  sessionLockJoined: false,
  sessionLockChannel: null,
  onlineCount: 1,
  sameRegionCount: 1,
  regionId: 0,
  regionChannel: `${REGION_CHANNEL_PREFIX}0`,
  lastError: null,
  lastDropReason: 'none',
  lastRenderedCount: 0,
  channel: CHANNEL_TOPIC,
  workerHeartbeatActive: false,
};

export function getRealtimeDebugSummary(G = activeG) {
  const myId = G ? (getSelfId(G) || 'EMPTY') : 'NO_GAME';
  const presenceKeys = Object.keys(regionPresenceState || {}).filter((k) => extractPresenceMetas(regionPresenceState[k]).length > 0);
  const remoteCount = G?.remotePlayers ? G.remotePlayers.size : 0;
  const visibleCount = G ? getVisibleRemotePlayers(G).length : 0;
  const renderedCount = Number.isFinite(Number(G?._lastRenderedRemoteCount)) ? Number(G._lastRenderedRemoteCount) : visibleCount;
  const lastDropReason = realtimeState.lastDropReason || 'none';
  const line = `[RT-DEBUG] myId=${myId} topic=${regionTopic} presenceKeys=[${presenceKeys.join(',')}] remoteCount=${remoteCount} renderedCount=${renderedCount} lastDropReason=${lastDropReason}`;
  return { myId, topic: regionTopic, presenceKeys, remoteCount, visibleCount, renderedCount, lastDropReason, line };
}

export function logRealtimeDebug(G = activeG) {
  const info = getRealtimeDebugSummary(G);
  console.log(info.line);
  return info;
}

export function getRealtimeChannelStatus() {
  if (manuallyClosed) return 'CLOSED';
  if (realtimeState.channelStatus === 'CHANNEL_ERROR') return 'CHANNEL_ERROR';
  if (!ws || ws.readyState === 3 || ws.readyState === 2) return 'CLOSED';
  if (realtimeState.connected && realtimeState.lastFrameAt > 0 && (Date.now() - realtimeState.lastFrameAt) > 45_000) {
    realtimeState.channelStatus = 'TIMED_OUT';
    return 'TIMED_OUT';
  }
  if (realtimeState.connected && (realtimeState.regionJoined || realtimeState.joined) && ws.readyState === 1) return 'JOINED';
  return realtimeState.channelStatus || 'CONNECTING';
}

export function getRealtimePresenceSummary(G = activeG) {
  const curReg = resolveRegionIdFromGame(G);
  const chName = getCanonicalRegionChannelName(curReg);
  let sameRegionRemotes = 0;
  let totalRemotes = 0;
  if (G && G.remotePlayers) {
    totalRemotes = G.remotePlayers.size;
    for (const rp of G.remotePlayers.values()) {
      if (!rp || !isSameLayer(G, rp)) continue;
      if (G.dungeon || G.inHomestead || G.inSect || G.inCelestialRealm) {
        sameRegionRemotes += 1;
      } else {
        const rpReg = Number.isFinite(Number(rp.regionId))
          ? Math.max(0, Math.floor(Number(rp.regionId)))
          : Math.max(0, Math.floor(Number(getRegionAt(Number(rp.x) || 0, Number(rp.y) || 0)?.id) || 0));
        if (rpReg === curReg) sameRegionRemotes += 1;
      }
    }
  }
  const sameRegionCount = 1 + sameRegionRemotes;
  const totalOnlineCount = 1 + totalRemotes;
  realtimeState.sameRegionCount = sameRegionCount;
  realtimeState.onlineCount = totalOnlineCount;
  realtimeState.regionId = curReg;
  realtimeState.regionChannel = chName;

  const rawStatus = getRealtimeChannelStatus();
  if (rawStatus === 'JOINED') {
    return {
      status: 'SUBSCRIBED',
      dot: 'green',
      label: `Online • ${sameRegionCount} người cùng vùng`,
      regionId: curReg,
      channelName: chName,
      sameRegionCount,
      totalOnlineCount,
    };
  }
  if (rawStatus === 'CONNECTING') {
    return {
      status: 'RECONNECTING',
      dot: 'yellow',
      label: 'Đang kết nối lại...',
      regionId: curReg,
      channelName: chName,
      sameRegionCount,
      totalOnlineCount,
    };
  }
  return {
    status: rawStatus === 'TIMED_OUT' ? 'TIMED_OUT' : 'CHANNEL_ERROR',
    dot: 'red',
    label: 'Mất kết nối kênh',
    regionId: curReg,
    channelName: chName,
    sameRegionCount,
    totalOnlineCount,
  };
}

export function reconnectRealtimeIfNeeded(G = activeG) {
  if (manuallyClosed || !G || !G.P) return false;
  const st = getRealtimeChannelStatus();
  if (st === 'CLOSED' || st === 'TIMED_OUT' || st === 'CHANNEL_ERROR') {
    reconnectDelay = 1000;
    if (ws) {
      try { ws.close(); } catch { /* ignore */ }
      ws = null;
    }
    connectSocket(G);
    return true;
  }
  return false;
}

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

function normalizeIdentityToken(val) {
  if (val == null) return '';
  const s = String(val).trim();
  if (!s || s === 'undefined' || s === 'null') return '';
  return s;
}

/**
 * Resolves authoritative player identity strictly from activeSessionStore (RAM / sessionStorage)
 * and live game state `G.user` — NEVER depends on shared `localStorage` (safe in isolated v2.18.3+ App!).
 */
export function resolveSelfIdentity(G, { sessionStorageImpl, sessionStore = activeSessionStore } = {}) {
  const sess = (sessionStore && typeof sessionStore.getActiveSession === 'function')
    ? (sessionStore.getActiveSession(sessionStorageImpl !== undefined ? { sessionStorageImpl } : undefined) || {})
    : {};
  const fromUser = normalizeIdentityToken(G?.user?.id);
  const fromLoaded = normalizeIdentityToken(G?.loadedAccountId);
  const fromSession = normalizeIdentityToken(sess.accountId);
  const fromPlayer = normalizeIdentityToken(G?.P?.accountId);
  const accountId = fromUser || fromSession || fromLoaded || fromPlayer;
  const sessionId = normalizeIdentityToken(sess.sessionId);
  const authToken = normalizeIdentityToken(sess.authToken);

  if (accountId) {
    return { accountId, playerId: accountId, sessionId, authToken, isGuest: Boolean(G?.user?.isGuest), isMissing: false };
  }

  // Guest fallback strictly in RAM / per-window sessionStorage (NEVER localStorage!)
  if (G?.user?.isGuest) {
    if (!G._guestRtId) {
      try {
        const ss = sessionStorageImpl !== undefined ? sessionStorageImpl : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
        const saved = ss ? normalizeIdentityToken(ss.getItem('dtdl_rt_guest_id')) : '';
        if (saved) G._guestRtId = saved;
        else {
          G._guestRtId = `guest_${Math.random().toString(36).slice(2, 10)}`;
          if (ss) ss.setItem('dtdl_rt_guest_id', G._guestRtId);
        }
      } catch {
        G._guestRtId = `guest_${Math.random().toString(36).slice(2, 10)}`;
      }
    }
    return { accountId: G._guestRtId, playerId: G._guestRtId, sessionId, authToken, isGuest: true, isMissing: false };
  }

  const now = Date.now();
  if (now - _lastMissingIdentityWarnAt > 5000) {
    _lastMissingIdentityWarnAt = now;
    console.warn('[Realtime] Thiếu accountId trong activeSessionStore (RAM/sessionStorage) và G.user — không dùng localStorage và không tự lọc nhầm người chơi khác!');
  }
  return { accountId: '', playerId: '', sessionId, authToken, isGuest: false, isMissing: true };
}

/**
 * Guards against the fatal `undefined === undefined` self-filtering bug:
 * If either `myId` or `remoteId` is missing/empty, logs a clear warning and returns `false`
 * so remote players are NEVER mistakenly hidden!
 */
export function isSameAccountOrPlayer(myId, remoteId, context = 'realtime') {
  const cleanMy = normalizeIdentityToken(myId);
  const cleanRemote = normalizeIdentityToken(remoteId);
  if (!cleanMy || !cleanRemote) {
    console.warn(`[Realtime] Cảnh báo thiếu định danh khi so sánh (${context}): myId="${cleanMy || 'EMPTY'}", remoteId="${cleanRemote || 'EMPTY'}" — KHÔNG tự lọc ẩn người chơi!`);
    return false;
  }
  return cleanMy.toLowerCase() === cleanRemote.toLowerCase();
}

function getSelfId(G, opts) {
  const ident = resolveSelfIdentity(G, opts);
  return ident.playerId || '';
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

export function setRealtimeBroadcastInterceptorForTest(fn) {
  _testBroadcastInterceptor = typeof fn === 'function' ? fn : null;
}

function getPartyChatTopic(partyId) {
  const clean = String(partyId || '').trim();
  if (!clean) return null;
  return `realtime:party_chat:${clean}`;
}

export function subscribePartyChatChannel(partyId) {
  const topic = getPartyChatTopic(partyId);
  if (!topic) return false;
  if (partyChatTopic && partyChatTopic !== topic) {
    unsubscribePartyChatChannel();
  }
  partyChatTopic = topic;
  if (ws && ws.readyState === 1) {
    partyChatJoined = false;
    partyChatJoinRef = ++joinRef;
    sendFrame(topic, 'phx_join', {
      config: {
        broadcast: { ack: false, self: false },
      },
    }, nextRef(), partyChatJoinRef);
  }
  return true;
}

export function unsubscribePartyChatChannel() {
  if (partyChatTopic && ws && ws.readyState === 1) {
    sendFrame(partyChatTopic, 'phx_leave', {}, nextRef(), partyChatJoinRef || null);
  }
  partyChatTopic = null;
  partyChatJoined = false;
  partyChatJoinRef = 0;
  _pendingPartyChatMsgs.length = 0;
}

export function broadcastPartyChatMessage(partyId, msg) {
  const topic = getPartyChatTopic(partyId);
  if (!topic || !msg) return false;
  if (_testBroadcastInterceptor) {
    _testBroadcastInterceptor('party_chat_msg', { ...msg, _topic: topic });
    return true;
  }
  if (!ws || ws.readyState !== 1) return false;
  if (partyChatTopic !== topic) {
    subscribePartyChatChannel(partyId);
  }
  if (!partyChatJoined) {
    _pendingPartyChatMsgs.push({ topic, msg });
    if (_pendingPartyChatMsgs.length > 20) _pendingPartyChatMsgs.shift();
    return true;
  }
  return sendFrame(topic, 'broadcast', {
    type: 'broadcast',
    event: 'party_chat_msg',
    payload: msg,
  });
}

export function subscribeDungeonRoomChannel(instanceId) {
  if (!instanceId) return false;
  const nextTopic = `realtime:dungeon_room:${String(instanceId)}`;
  if (dungeonRoomTopic === nextTopic && dungeonRoomJoined) return true;
  if (dungeonRoomTopic && dungeonRoomTopic !== nextTopic) {
    unsubscribeDungeonRoomChannel();
  }
  dungeonRoomTopic = nextTopic;
  dungeonRoomInstanceId = String(instanceId);
  dungeonRoomJoined = false;
  if (!ws || ws.readyState !== 1) return false;
  dungeonRoomJoinRef = ++joinRef;
  return sendFrame(nextTopic, 'phx_join', {
    config: {
      broadcast: { ack: false, self: false },
      // Performance: rely on fast direct `dungeon_room_delta` & `dungeon_ai_delta` broadcasts for entities
      // and keep ONLY lightweight `dungeon_instances` postgres_changes for floor-advance safety convergence!
      postgres_changes: [
        { event: 'UPDATE', schema: 'public', table: 'dungeon_instances', filter: `id=eq.${dungeonRoomInstanceId}` },
      ],
    },
  }, nextRef(), dungeonRoomJoinRef);
}

export function unsubscribeDungeonRoomChannel() {
  const prevTopic = dungeonRoomTopic;
  const prevJoinRef = dungeonRoomJoinRef;
  dungeonRoomTopic = null;
  dungeonRoomInstanceId = null;
  dungeonRoomJoined = false;
  dungeonRoomJoinRef = 0;
  _pendingDungeonRoomMsgs.length = 0;
  if (prevTopic && ws && ws.readyState === 1) {
    sendFrame(prevTopic, 'phx_leave', {}, nextRef(), prevJoinRef);
  }
}

export function broadcastDungeonRoomDelta(instanceId, delta, eventName = 'dungeon_room_delta') {
  if (!instanceId || !delta) return false;
  const topic = `realtime:dungeon_room:${String(instanceId)}`;
  if (_testBroadcastInterceptor) {
    _testBroadcastInterceptor(eventName, { ...delta, _topic: topic });
    return true;
  }
  if (!ws || ws.readyState !== 1 || !dungeonRoomJoined || dungeonRoomTopic !== topic) {
    if (_pendingDungeonRoomMsgs.length < 24) _pendingDungeonRoomMsgs.push({ topic, delta, eventName });
    return false;
  }
  return sendFrame(topic, 'broadcast', {
    type: 'broadcast',
    event: eventName,
    payload: delta,
  });
}

export function broadcastPlayerHpSync(G = activeG) {
  const P = G?.P;
  if (!P) return false;
  const selfId = getSelfId(G);
  const payload = {
    fromId: selfId,
    playerId: selfId,
    hp: (P.isSpectating || G.dungeon?.ghostMode) ? 0 : Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
    isSpectating: Boolean(P.isSpectating || G.dungeon?.ghostMode),
    isSpectator: Boolean(P.isSpectating || G.dungeon?.ghostMode),
    shieldHp: Math.max(0, Math.round(P.shieldHp || 0)),
    ts: Date.now(),
  };
  if (dungeonRoomInstanceId) {
    broadcastDungeonRoomDelta(dungeonRoomInstanceId, payload, 'hp_sync');
  }
  return broadcastGameEvent('hp_sync', payload);
}

export function broadcastForcePosSync(G = activeG, reason = 'sync') {
  const P = G?.P;
  if (!P) return false;
  const selfId = getSelfId(G);
  _localForcePosSeq += 1;
  const isSpec = Boolean(P.isSpectating || G.dungeon?.ghostMode);
  const app = buildAppearanceSnapshot(G) || {};
  const payload = {
    ...app,
    id: selfId,
    fromId: selfId,
    playerId: selfId,
    name: P.name || G.user?.displayName || 'Tu Sĩ',
    x: Math.round(P.x),
    y: Math.round(P.y),
    face: +(P.face || 0).toFixed(2),
    dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
    hp: isSpec ? 0 : Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
    isSpectating: isSpec,
    isSpectator: isSpec,
    revivesLeft: G.dungeon ? Math.max(0, 3 - (G.dungeon.revivesUsed || 0)) : 3,
    inDungeon: G.dungeon ? G.dungeon.id : null,
    instanceId: dungeonRoomInstanceId || G.dungeon?.serverInstanceId || null,
    posSeq: _localForcePosSeq,
    reason: String(reason || 'sync').slice(0, 24),
    ts: Date.now(),
  };
  if (dungeonRoomInstanceId) {
    broadcastDungeonRoomDelta(dungeonRoomInstanceId, payload, 'force_pos_sync');
  }
  lastSentSig = '';
  lastBroadcastAt = Date.now();
  return broadcastGameEvent('force_pos_sync', payload);
}

setServerDungeonRoomTransport({
  subscribeRoom: (instanceId) => subscribeDungeonRoomChannel(instanceId),
  unsubscribeRoom: () => unsubscribeDungeonRoomChannel(),
  broadcastRoom: (instanceId, delta) => broadcastDungeonRoomDelta(instanceId, delta, 'dungeon_room_delta'),
  broadcastAiDelta: (instanceId, delta) => broadcastDungeonRoomDelta(instanceId, delta, 'dungeon_ai_delta'),
  broadcastChestClaimed: (instanceId, payload) => broadcastDungeonRoomDelta(instanceId, payload, 'dungeon_chest_claimed'),
  broadcastHpSync: (G) => broadcastPlayerHpSync(G),
  broadcastForcePosSync: (G, reason) => broadcastForcePosSync(G, reason),
});

export function broadcastDungeonLobbyEvent(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (_testBroadcastInterceptor) {
    _testBroadcastInterceptor('dungeon_occupancy_event', { ...payload, _topic: DUNGEON_LOBBY_TOPIC });
    return true;
  }
  if (!ws || ws.readyState !== 1 || !dungeonLobbyJoined) {
    if (_pendingDungeonLobbyMsgs.length < 20) _pendingDungeonLobbyMsgs.push(payload);
    // Also mirror onto world topic if world is already joined
    if (ws && ws.readyState === 1 && joined) {
      return sendFrame(CHANNEL_TOPIC, 'broadcast', {
        type: 'broadcast',
        event: 'dungeon_occupancy_event',
        payload,
      });
    }
    return false;
  }
  return sendFrame(DUNGEON_LOBBY_TOPIC, 'broadcast', {
    type: 'broadcast',
    event: 'dungeon_occupancy_event',
    payload,
  });
}

setDungeonOccupancyBroadcaster((payload) => broadcastDungeonLobbyEvent(payload));

export function broadcastGameEvent(eventName, payload, opts = {}) {
  const senderId = normalizeIdentityToken(payload?.fromId || payload?.id || getSelfPlayerId(activeG));
  if (!senderId) {
    console.warn(`[Realtime] Không thể phát sự kiện "${eventName}" vì thiếu định danh senderId!`);
    return false;
  }
  localSeq += 1;
  const ts = Date.now();
  const sig = computeEnvelopeDigest(senderId, eventName, localSeq, ts);
  const fullPayload = {
    ...payload,
    fromId: normalizeIdentityToken(payload?.fromId) || senderId,
    connId: clientConnId,
    seq: localSeq,
    ts,
    sig,
  };
  if (_testBroadcastInterceptor) {
    _testBroadcastInterceptor(eventName, fullPayload);
    return true;
  }
  if (!ws || ws.readyState !== 1) return false;
  if (opts.topic) {
    return sendFrame(opts.topic, 'broadcast', {
      type: 'broadcast',
      event: eventName,
      payload: fullPayload,
    });
  }
  if (REGION_SCOPED_EVENTS.has(eventName)) {
    // Strictly send spatial / region presence events on the canonical region topic (NEVER diverge onto CHANNEL_TOPIC!)
    if (!regionJoined || !regionTopic) return false;
    return sendFrame(regionTopic, 'broadcast', {
      type: 'broadcast',
      event: eventName,
      payload: fullPayload,
    });
  }
  if (!joined) return false;
  return sendFrame(CHANNEL_TOPIC, 'broadcast', {
    type: 'broadcast',
    event: eventName,
    payload: fullPayload,
  });
}

function buildCompactCompanions(G) {
  const out = [];
  const ownerId = getSelfId(G);
  const ownerName = G?.P?.name || 'Tu Sĩ';
  const pushEnt = (c, kindFallback) => {
    if (!c || c.downTimer > 0 || out.length >= 6) return;
    const spr = String(c.spriteKey || c.sprite || (c.id === 'tn' ? 'npc_tieunguyet' : c.id === 'hd' ? 'npc_lucuyen' : 'disciple_mortal')).slice(0, 48);
    out.push({
      id: String(c.id || `${kindFallback}_${out.length}`),
      ownerId,
      ownerName: String(ownerName).slice(0, 24),
      role: c.kind || kindFallback,
      kind: c.kind || kindFallback,
      templateId: c.templateId || null,
      spriteKey: spr,
      sprite: spr,
      name: String(c.nm || c.name || 'Đồng Hành').slice(0, 28),
      lv: Math.max(1, Math.min(120, Number(c.lv) || 1)),
      x: Math.round(Number(c.x) || 0),
      y: Math.round(Number(c.y) || 0),
      facingDir: (c.facingX || 1) < 0 ? -1 : 1,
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
    ? P.rings.slice(0, 7).map((r) => (r ? { tier: Number(r.tier) || 0, age: Number(r.age ?? r.years) || 0 } : null))
    : [];
  return {
    id: getSelfId(G),
    classId,
    soulIdx: G.soulIdx || 0,
    soulName: G.sp?.n || 'Tán Tu',
    gender: G.gender === 'female' ? 'female' : 'male',
    outfitKey: getCanonicalLocalPlayerAppearance(G).showcaseKey,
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
    level: P.lv || 1,
    accountId: getSelfId(G),
    realm: realmLabel(P.lv || 1),
    realmLayer: (((P.lv || 1) - 1) % 9) + 1,
    ascended: !!P.ascended,
    rings,
    visibilityPrefs: normalizeVisibilityPrefs(P.visibilityPrefs),
    sectName: P.sect?.name || '',
    pkMode: G.pkMode === 'pk' ? 'pk' : 'peace',
    pkKarma: Math.max(0, Math.floor(Number(P.pkKarma) || 0)),
    pkColor: getPkTier(P),
    yellowUntilMs: Math.max(0, Number(P.yellowUntilMs) || 0),
    partyId: G.partyId || null,
    partyLeaderId: G.partyLeaderId || null,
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
  const selfId = getSelfId(G);
  const inDg = G.dungeon ? G.dungeon.id : null;
  const instId = dungeonRoomInstanceId || G.dungeon?.serverInstanceId || null;
  const isComp = vfx && vfx.casterType === 'companion';
  const packet = (vfx && vfx.castId && vfx.mechanicType && Number.isFinite(Number(vfx.aimAngle)))
    ? {
        ...vfx,
        fromId: selfId,
        casterId: isComp ? (vfx.casterId || selfId) : selfId,
        casterUserId: isComp ? (vfx.casterUserId || selfId) : selfId,
        casterType: isComp ? 'companion' : 'player',
        inDungeon: inDg,
        instanceId: instId,
      }
    : buildSkillCastEvent(G, { ...vfx, fromId: selfId, casterId: isComp ? (vfx.casterId || selfId) : selfId, casterUserId: isComp ? (vfx.casterUserId || selfId) : selfId, inDungeon: inDg, instanceId: instId });
  if (dungeonRoomInstanceId) {
    broadcastDungeonRoomDelta(dungeonRoomInstanceId, packet, 'player_skill_cast');
  }
  return broadcastGameEvent('skill_vfx_broadcast', packet);
}

export function broadcastBasicAttackVfx(G = activeG, atk = {}) {
  const P = G?.P;
  if (!P) return false;
  const selfId = getSelfId(G);
  const inDg = G.dungeon ? G.dungeon.id : null;
  const instId = dungeonRoomInstanceId || G.dungeon?.serverInstanceId || null;
  const packet = (atk && atk.attackId && atk.attackStyle && Number.isFinite(Number(atk.trueRange)))
    ? { ...atk, fromId: selfId, casterId: selfId, casterUserId: selfId, inDungeon: inDg, instanceId: instId }
    : buildBasicAttackEvent(G, { ...atk, fromId: selfId, casterId: selfId, casterUserId: selfId, inDungeon: inDg, instanceId: instId });
  if (dungeonRoomInstanceId) {
    broadcastDungeonRoomDelta(dungeonRoomInstanceId, packet, 'player_basic_attack');
  }
  return broadcastGameEvent('player_basic_attack', packet);
}

function applyAppearanceToRemote(target, snap) {
  if (!target || !snap) return;
  if (snap.classId) target.classId = String(snap.classId).slice(0, 32);
  if (snap.soulIdx != null) target.soulIdx = Number(snap.soulIdx) || 0;
  if (snap.soulName) target.soulName = sanitizePlayerDisplay(snap.soulName, 28);
  if (snap.gender) target.gender = snap.gender === 'female' ? 'female' : 'male';
  if (snap.outfitKey) target.outfitKey = String(snap.outfitKey).slice(0, 64);
  if (snap.weaponSprite) target.weaponSprite = String(snap.weaponSprite).slice(0, 48);
  if (snap.weaponType !== undefined) target.weaponType = snap.weaponType ? String(snap.weaponType).slice(0, 20) : null;
  if (snap.weaponRarity != null) target.weaponRarity = Math.max(0, Math.min(5, Number(snap.weaponRarity) || 0));
  if (snap.weaponEnh != null) target.weaponEnh = Math.max(0, Math.min(15, Number(snap.weaponEnh) || 0));
  if (snap.mountId) target.mountId = String(snap.mountId).slice(0, 32);
  if (snap.isMounted != null) { target.isMounted = !!snap.isMounted; target.mounted = !!snap.isMounted; }
  if (snap.khinhCongActive != null) target.khinhCongActive = !!snap.khinhCongActive;
  if (snap.khinhCongAlt != null) target.khinhCongAlt = Number(snap.khinhCongAlt) || 0;
  if (snap.med != null) target.med = !!snap.med;
  if (snap.accountId) target.accountId = String(snap.accountId).slice(0, 64);
  if (snap.lv != null || snap.level != null) {
    const resolvedLv = Math.max(1, Math.min(120, Number(snap.lv ?? snap.level) || 1));
    target.lv = resolvedLv;
    target.level = resolvedLv;
  }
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
  if (snap.pkKarma != null) target.pkKarma = Math.max(0, Math.floor(Number(snap.pkKarma) || 0));
  if (snap.pkColor) target.pkColor = String(snap.pkColor).slice(0, 16);
  if (snap.yellowUntilMs != null) target.yellowUntilMs = Math.max(0, Number(snap.yellowUntilMs) || 0);
  if (snap.partyId !== undefined) target.partyId = snap.partyId ? String(snap.partyId).slice(0, 64) : null;
  if (snap.partyLeaderId !== undefined) target.partyLeaderId = snap.partyLeaderId ? String(snap.partyLeaderId).slice(0, 64) : null;
}

export function spawnRemoteSkillVfx(G, payload) {
  if (!G || !Array.isArray(G.FX) || !payload || isTabHidden()) return false;
  const played = playSkillVfx(G, payload, { isRemote: true });
  if (played) G._remoteVfxCount = (G._remoteVfxCount || 0) + 1;
  return played;
}

export function spawnRemoteBasicAttackVfx(G, payload) {
  if (!G || !Array.isArray(G.FX) || !payload || isTabHidden()) return false;
  const played = playBasicAttackVfx(G, payload, { isRemote: true });
  if (played) {
    G._remoteBasicAttackCount = (G._remoteBasicAttackCount || 0) + 1;
    G._remoteVfxCount = (G._remoteVfxCount || 0) + 1;
  }
  return played;
}

function applyIncomingForcePosSync(G, senderId, payload) {
  if (!G || !payload || !senderId) return false;
  if (!G.remotePlayers) G.remotePlayers = new Map();
  const px = Number(payload.x);
  const py = Number(payload.y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
  const posSeq = Number(payload.posSeq) || 0;
  const isSpec = Boolean(payload.isSpectating || payload.isSpectator);
  const snapHard = payload.reason === 'respawn' || payload.reason === 'dash' || payload.reason === 'enter_dungeon' || isTabHidden();
  let rp = G.remotePlayers.get(senderId);
  if (rp) {
    if (posSeq > 0 && rp._forcePosSeq && posSeq < rp._forcePosSeq) return false;
    rp._forcePosSeq = Math.max(rp._forcePosSeq || 0, posSeq);
    const dist = Math.hypot(px - rp.x, py - rp.y);
    rp.tx = px;
    rp.ty = py;
    if (snapHard || dist > 180) {
      rp.x = px;
      rp.y = py;
    }
    if (Number.isFinite(Number(payload.face))) rp.face = Number(payload.face);
    if (Number.isInteger(payload.dir8)) rp.dir8 = ((payload.dir8 % 8) + 8) % 8;
    rp.isSpectating = isSpec;
    rp.isSpectator = isSpec;
    if (isSpec) rp.hp = 0;
    else if (Number.isFinite(Number(payload.hp))) rp.hp = Math.max(0, Math.round(Number(payload.hp)));
    if (Number.isFinite(Number(payload.mhp)) && Number(payload.mhp) > 0) rp.mhp = Math.round(Number(payload.mhp));
    if (payload.inDungeon !== undefined) rp.inDungeon = payload.inDungeon ? String(payload.inDungeon) : null;
    if (payload.classId || payload.outfitKey || payload.lv) applyAppearanceToRemote(rp, payload);
    rp._lastForcePosAt = Date.now();
    rp.lastSeen = Date.now();
  } else {
    const rec = {
      id: senderId,
      name: sanitizePlayerDisplay(payload.name || 'Tu Sĩ', 28),
      x: px,
      y: py,
      tx: px,
      ty: py,
      face: Number(payload.face) || 0,
      dir8: Number.isInteger(payload.dir8) ? payload.dir8 : 0,
      hp: isSpec ? 0 : Math.max(0, Math.round(Number(payload.hp) || 1000)),
      mhp: Math.max(1, Math.round(Number(payload.mhp) || 1000)),
      isSpectating: isSpec,
      isSpectator: isSpec,
      _forcePosSeq: posSeq,
      _lastForcePosAt: Date.now(),
      lv: Math.max(1, Math.min(120, Number(payload.lv) || 1)),
      realm: sanitizePlayerDisplay(payload.realm || 'Phàm Nhân', 32),
      inDungeon: payload.inDungeon ? String(payload.inDungeon) : null,
      companions: [],
      lastSeen: Date.now(),
    };
    applyAppearanceToRemote(rec, payload);
    G.remotePlayers.set(senderId, rec);
  }
  return true;
}

export function buildPresencePayload(G, opts = {}) {
  const snap = buildSelfSnapshot(G, opts);
  if (!snap) return null;
  const ident = resolveSelfIdentity(G, opts);
  return {
    accountId: ident.accountId || snap.accountId || snap.id,
    id: ident.playerId || snap.id,
    name: snap.name,
    x: snap.x,
    y: snap.y,
    face: snap.face,
    dir8: snap.dir8,
    regionId: Number(snap.regionId) || 0,
    faction: snap.classId || 'lamnganthao',
    classId: snap.classId || 'lamnganthao',
    soulIdx: snap.soulIdx || 0,
    soulName: snap.soulName || 'Tán Tu',
    gender: snap.gender || 'male',
    level: snap.level || snap.lv || 1,
    lv: snap.lv || snap.level || 1,
    realm: snap.realm || 'Phàm Nhân',
    pkColor: snap.pkColor || 'white',
    pkKarma: snap.pkKarma || 0,
    pkMode: snap.pkMode || 'peace',
    hp: snap.hp,
    mhp: snap.mhp,
    outfitKey: snap.outfitKey || '',
    weaponSprite: snap.weaponSprite || '',
    mountId: snap.mountId || 'wind_wolf',
    isMounted: Boolean(snap.isMounted),
    mounted: Boolean(snap.mounted),
    inDungeon: snap.inDungeon || null,
    inCelestial: Boolean(snap.inCelestial),
    inHomestead: Boolean(snap.inHomestead),
    inSect: Boolean(snap.inSect),
    safe: Boolean(snap.safe),
    ts: Date.now(),
  };
}

/**
 * Unified, null-safe remote player upserter used by Presence (`presence_state` / `presence_diff`),
 * `player_hello`, `player_hello_ack`, and `pos` broadcasts.
 * NEVER drops a player because of `undefined === undefined`!
 */
export function upsertRemotePlayerFromState(G, rawState, { fallbackKey = '', source = 'presence', nowMs = Date.now(), sessionOpts = undefined } = {}) {
  if (!G || !rawState || typeof rawState !== 'object') return null;
  if (!G.remotePlayers) G.remotePlayers = new Map();
  const selfId = getSelfId(G, sessionOpts);
  const remoteId = normalizeIdentityToken(rawState.accountId || rawState.id || rawState.fromId || fallbackKey);
  if (!remoteId) {
    console.warn(`[Realtime] Nhận gói ${source} thiếu accountId/id — bỏ qua không thể gán khóa bản đồ.`);
    return null;
  }
  if (isSameAccountOrPlayer(selfId, remoteId, source)) return null;

  const px = Number(rawState.x);
  const py = Number(rawState.y);
  const existing = G.remotePlayers.get(remoteId);
  // Preserve genuine world coordinates; NEVER collapse to (0, 0) or NaN if an update omits x/y
  const hasValidCoords = Number.isFinite(px) && Number.isFinite(py) && !(px === 0 && py === 0 && existing && (existing.x !== 0 || existing.y !== 0));
  const safeX = hasValidCoords ? px : (Number.isFinite(existing?.x) ? existing.x : 460);
  const safeY = hasValidCoords ? py : (Number.isFinite(existing?.y) ? existing.y : 460);
  const safeLv = Math.max(1, Math.min(120, Number(rawState.level ?? rawState.lv) || existing?.lv || 1));
  const safeMhp = Math.max(50, Math.min(5000000, Number(rawState.maxHp ?? rawState.mhp) || existing?.mhp || 100));
  const safeHp = Math.max(0, Math.min(safeMhp, Number(rawState.hp ?? existing?.hp ?? safeMhp) || 0));
  const safeName = sanitizePlayerDisplay(rawState.name || existing?.name || 'Tu Sĩ', 28);
  const safeFaction = String(rawState.classId || rawState.faction || existing?.classId || 'lamnganthao').slice(0, 32);
  const safeGender = (rawState.gender || existing?.gender) === 'female' ? 'female' : 'male';
  const safeDir8 = Number.isInteger(Number(rawState.dir8 ?? rawState.dir))
    ? (((Number(rawState.dir8 ?? rawState.dir)) % 8) + 8) % 8
    : (existing?.dir8 || 0);
  const safeRegion = (rawState.regionId != null && rawState.regionId !== '' && Number.isFinite(Number(rawState.regionId)))
    ? Math.max(0, Math.floor(Number(rawState.regionId)))
    : Math.max(0, Math.floor(Number(getRegionAt(safeX, safeY)?.id) || 0));
  const bundleKey = `${safeFaction}:${safeGender}`;
  if (!_prefetchedRemoteBundles.has(bundleKey)) {
    _prefetchedRemoteBundles.add(bundleKey);
    try {
      const b = getCharacterVisualBundle(safeFaction, safeGender);
      if (b && assets && typeof assets.prefetchKeys === 'function') {
        assets.prefetchKeys([b.showcaseKey, b.sheetKey, b.meditateKey].filter(Boolean));
      }
    } catch { /* ignore */ }
  }

  const tabHiddenNow = isTabHidden();
  if (existing) {
    existing.tx = safeX;
    existing.ty = safeY;
    if (tabHiddenNow || source === 'presence_state' || source === 'presence_diff' || source === 'player_hello' || source === 'player_hello_ack') {
      if (Math.hypot(safeX - existing.x, safeY - existing.y) > 160 || tabHiddenNow) {
        existing.x = safeX;
        existing.y = safeY;
      }
    }
    if (Number.isFinite(Number(rawState.face))) existing.face = Number(rawState.face);
    existing.dir8 = safeDir8;
    existing.dir = safeDir8;
    if (typeof rawState.animState === 'string') existing.animState = rawState.animState;
    if (rawState.isMounted != null || rawState.mounted != null) {
      existing.isMounted = Boolean(rawState.isMounted ?? rawState.mounted);
      existing.mounted = existing.isMounted;
    }
    const hpRecentlyConfirmed = existing._lastHpSyncAt && (nowMs - existing._lastHpSyncAt) < 1200;
    existing.hp = (rawState.isSpectating || rawState.isSpectator) ? 0 : ((!hpRecentlyConfirmed || safeHp <= existing.hp) ? safeHp : existing.hp);
    existing.isSpectating = Boolean(rawState.isSpectating || rawState.isSpectator);
    existing.isSpectator = existing.isSpectating;
    existing.mhp = safeMhp;
    existing.maxHp = safeMhp;
    existing.lv = safeLv;
    existing.level = safeLv;
    existing.faction = safeFaction;
    existing.classId = safeFaction;
    existing.gender = safeGender;
    existing.accountId = normalizeIdentityToken(rawState.accountId) || remoteId;
    existing.name = safeName;
    existing.regionId = Number(safeRegion);
    if (rawState.realm) existing.realm = sanitizePlayerDisplay(rawState.realm, 32);
    applyAppearanceToRemote(existing, { ...rawState, classId: safeFaction, gender: safeGender });
    existing.inDungeon = rawState.inDungeon ? String(rawState.inDungeon) : null;
    existing.inCelestial = Boolean(rawState.inCelestial);
    existing.inHomestead = Boolean(rawState.inHomestead);
    existing.inSect = Boolean(rawState.inSect);
    existing.safe = Boolean(rawState.safe);
    existing.lastSeen = nowMs;
    G.otherPlayers = G.remotePlayers;
    return existing;
  }

  const rec = {
    ...rawState,
    id: remoteId,
    accountId: normalizeIdentityToken(rawState.accountId) || remoteId,
    name: safeName,
    faction: safeFaction,
    classId: safeFaction,
    gender: safeGender,
    lv: safeLv,
    level: safeLv,
    hp: safeHp,
    mhp: safeMhp,
    maxHp: safeMhp,
    x: safeX,
    y: safeY,
    tx: safeX,
    ty: safeY,
    face: Number(rawState.face) || 0,
    dir: safeDir8,
    dir8: safeDir8,
    animState: typeof rawState.animState === 'string' ? rawState.animState : (rawState.mounted ? 'mounted' : 'idle'),
    isMounted: Boolean(rawState.isMounted ?? rawState.mounted),
    mounted: Boolean(rawState.isMounted ?? rawState.mounted),
    regionId: Number(safeRegion),
    inDungeon: rawState.inDungeon ? String(rawState.inDungeon) : null,
    inCelestial: Boolean(rawState.inCelestial),
    inHomestead: Boolean(rawState.inHomestead),
    inSect: Boolean(rawState.inSect),
    safe: Boolean(rawState.safe),
    pkMode: rawState.pkMode === 'pk' ? 'pk' : 'peace',
    pkColor: String(rawState.pkColor || 'white').slice(0, 16),
    pkKarma: Math.max(0, Math.floor(Number(rawState.pkKarma) || 0)),
    companions: Array.isArray(rawState.companions)
      ? rawState.companions.slice(0, 6).map((c) => ({ ...c, tx: Number(c.x) || safeX, ty: Number(c.y) || safeY }))
      : [],
    lastSeen: nowMs,
  };
  applyAppearanceToRemote(rec, { ...rawState, classId: safeFaction, gender: safeGender });
  G.remotePlayers.set(remoteId, rec);
  G.otherPlayers = G.remotePlayers;
  realtimeState.onlineCount = 1 + G.remotePlayers.size;
  return rec;
}

function extractPresenceMetas(entry) {
  if (!entry) return [];
  if (Array.isArray(entry)) return entry;
  if (Array.isArray(entry.metas)) return entry.metas;
  if (typeof entry === 'object') return [entry];
  return [];
}

/**
 * Hydrates `G.remotePlayers` IMMEDIATELY from a Phoenix/Supabase `presenceState()` map
 * so a late-joining player sees everyone already standing still on the map with zero wait!
 */
export function hydrateRemotePlayersFromPresenceState(G, presenceMap, { nowMs = Date.now(), sessionOpts = undefined } = {}) {
  if (!G || !presenceMap || typeof presenceMap !== 'object') return 0;
  let hydrated = 0;
  for (const [key, entry] of Object.entries(presenceMap)) {
    const metas = extractPresenceMetas(entry);
    if (!metas.length) continue;
    // Prefer the latest meta in the list
    const latest = metas[metas.length - 1];
    const rec = upsertRemotePlayerFromState(G, latest, { fallbackKey: key, source: 'presence_state', nowMs, sessionOpts });
    if (rec) hydrated += 1;
  }
  return hydrated;
}

export function applyPresenceDiffToGame(G, presenceStoreObj, diffPayload, { nowMs = Date.now(), sessionOpts = undefined } = {}) {
  if (!presenceStoreObj || typeof presenceStoreObj !== 'object' || !diffPayload || typeof diffPayload !== 'object') {
    return { joined: 0, left: 0 };
  }
  let joinedCount = 0;
  let leftCount = 0;
  const joins = diffPayload.joins && typeof diffPayload.joins === 'object' ? diffPayload.joins : {};
  const leaves = diffPayload.leaves && typeof diffPayload.leaves === 'object' ? diffPayload.leaves : {};

  for (const [key, entry] of Object.entries(joins)) {
    const incomingMetas = extractPresenceMetas(entry);
    const existingMetas = extractPresenceMetas(presenceStoreObj[key]);
    const merged = [...existingMetas];
    for (const m of incomingMetas) {
      if (!m) continue;
      const phxRef = m.phx_ref || m.phx_ref_prev || null;
      if (phxRef) {
        const idx = merged.findIndex((x) => x && x.phx_ref === phxRef);
        if (idx >= 0) merged[idx] = m;
        else merged.push(m);
      } else {
        merged.push(m);
      }
    }
    presenceStoreObj[key] = merged;
    if (merged.length > 0 && G) {
      const rec = upsertRemotePlayerFromState(G, merged[merged.length - 1], { fallbackKey: key, source: 'presence_diff', nowMs, sessionOpts });
      if (rec) joinedCount += 1;
    }
  }

  for (const [key, entry] of Object.entries(leaves)) {
    const leavingMetas = extractPresenceMetas(entry);
    const leavingRefs = new Set(leavingMetas.map((m) => m?.phx_ref).filter(Boolean));
    const existingMetas = extractPresenceMetas(presenceStoreObj[key]);
    const remaining = leavingRefs.size > 0
      ? existingMetas.filter((m) => !m?.phx_ref || !leavingRefs.has(m.phx_ref))
      : [];
    if (remaining.length > 0) {
      presenceStoreObj[key] = remaining;
    } else {
      delete presenceStoreObj[key];
      const selfId = G ? getSelfId(G, sessionOpts) : '';
      if (G && G.remotePlayers && !isSameAccountOrPlayer(selfId, key, 'presence_leave')) {
        if (G.remotePlayers.delete(key)) leftCount += 1;
      }
    }
  }
  if (G && G.remotePlayers) realtimeState.onlineCount = 1 + G.remotePlayers.size;
  return { joined: joinedCount, left: leftCount };
}

export function buildSelfSnapshot(G, opts = undefined) {
  const P = G?.P;
  if (!P) return null;
  const r = getRegionAt(P.x, P.y);
  const app = buildAppearanceSnapshot(G);
  const ident = resolveSelfIdentity(G, opts);
  const resolvedId = ident.playerId || '';
  const resolvedRegionId = Number.isFinite(Number(P.regionId)) ? Math.max(0, Math.floor(Number(P.regionId))) : (r ? r.id : 0);
  return {
    ...app,
    id: resolvedId,
    accountId: ident.accountId || resolvedId,
    name: P.name || G.user?.displayName || 'Tu Sĩ',
    lv: Math.max(1, Math.floor(Number(P.lv) || 1)),
    level: Math.max(1, Math.floor(Number(P.lv) || 1)),
    x: Math.round(P.x),
    y: Math.round(P.y),
    face: +(P.face || 0).toFixed(2),
    dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
    animState: P.locomotion?.animState || (P.mounted ? 'mounted' : 'idle'),
    isMounted: !!P.mounted,
    hp: (P.isSpectating || G.dungeon?.ghostMode) ? 0 : Math.max(0, Math.round(P.hp || 0)),
    mhp: Math.max(1, Math.round(P.mhp || 100)),
    isSpectating: Boolean(P.isSpectating || G.dungeon?.ghostMode),
    isSpectator: Boolean(P.isSpectating || G.dungeon?.ghostMode),
    shieldHp: Math.max(0, Math.round(P.shieldHp || 0)),
    sectId: P.sect?.id || P.sect?.sectId || null,
    atk: Math.round(playerAtk(P)),
    daoHanh: computeDaoHanh(P),
    mounted: !!P.mounted,
    pkMode: G.pkMode || 'peace', // 'peace' | 'pk'
    pkKarma: Math.max(0, Math.floor(Number(P.pkKarma) || 0)),
    pkColor: getPkTier(P),
    yellowUntilMs: Math.max(0, Number(P.yellowUntilMs) || 0),
    duelTargetId: G.activeDuel?.targetId || null,
    partyId: G.partyId || null,
    partyLeaderId: G.partyLeaderId || null,
    regionId: resolvedRegionId,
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
setPartyChatTransport({
  subscribe: subscribePartyChatChannel,
  unsubscribe: unsubscribePartyChatChannel,
  broadcast: broadcastPartyChatMessage,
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
  if (!G || !G.P || !payload) return;
  const selfId = getSelfId(G);
  if (evt === 'dungeon_room_delta' || evt === 'dungeon_damage_delta') {
    applyServerDungeonDelta(G, payload, { fromBroadcast: true });
    return;
  }
  if (evt === 'dungeon_ai_delta') {
    applyServerDungeonAiDelta(G, payload, { fromBroadcast: true });
    return;
  }
  if (evt === 'dungeon_chest_claimed') {
    handleIncomingDungeonChestClaimed(G, payload);
    return;
  }
  if (evt === 'player_skill_cast') {
    const casterId = String(payload.casterUserId || payload.casterId || payload.fromId || '');
    if (casterId && casterId !== selfId && !isTabHidden()) {
      const rp = G.remotePlayers?.get(casterId);
      if (rp) {
        const ang = Number.isFinite(Number(payload.aimAngle ?? payload.angle)) ? Number(payload.aimAngle ?? payload.angle) : (rp.face || 0);
        rp._atkAnimTimer = 0.28;
        rp._atkAngle = ang;
        if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
        rp._comboStep = Number(payload.step) || 0;
        rp.lastSeen = Date.now();
      }
      if (!G.compactAllyFx) spawnRemoteSkillVfx(G, payload);
    }
    return;
  }
  if (evt === 'player_basic_attack') {
    const casterId = String(payload.casterUserId || payload.casterId || payload.fromId || '');
    if (casterId && casterId !== selfId && !isTabHidden()) {
      const rp = G.remotePlayers?.get(casterId);
      if (rp) {
        const ang = Number.isFinite(Number(payload.aimAngle ?? payload.angle)) ? Number(payload.aimAngle ?? payload.angle) : (rp.face || 0);
        rp._atkAnimTimer = 0.28;
        rp._atkAngle = ang;
        if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
        rp._comboStep = Number(payload.step) || 0;
        rp.lastSeen = Date.now();
      }
      spawnRemoteBasicAttackVfx(G, payload);
    }
    return;
  }
  if (evt === 'force_pos_sync') {
    const uid = String(payload.playerId || payload.id || payload.fromId || '');
    if (uid && uid !== selfId) applyIncomingForcePosSync(G, uid, payload);
    return;
  }
  return handleIncomingBroadcast(G, evt, payload);
}

function handleIncomingBroadcast(G, evt, payload, opts = {}) {
  if (!G || !G.P || !payload) return;
  const selfId = getSelfId(G, opts.sessionOpts);
  const incomingId = normalizeIdentityToken(
    (evt === 'pos' || evt === 'player_hello' || evt === 'player_hello_ack')
      ? (payload.accountId || payload.fromId || payload.id)
      : (payload.fromId || payload.accountId || payload.id),
  );
  if (isSameAccountOrPlayer(selfId, incomingId, `broadcast:${evt}`)) return;

  // 1. Verify envelope integrity, monotonic seq & anti-replay
  const envCheck = validateEnvelope(payload, evt);
  if (!envCheck.ok) {
    recordRealtimeDrop(envCheck.reason, evt);
    return;
  }
  const senderId = envCheck.senderId;

  // 2. Per-sender rate limit
  if (evt === 'pos' || evt === 'force_pos_sync' || evt === 'player_hello' || evt === 'player_hello_ack') {
    if (!checkRateLimit(`rt_pos:${senderId}`, 28, 1000)) {
      recordRealtimeDrop('rate_limit_pos', `${evt}:${senderId}`);
      return;
    }
  } else if (evt === 'pk_hit' || evt === 'pvp_damage_event' || evt === 'pvp_damage_confirmed' || evt === 'hp_sync' || evt === 'skill_vfx_broadcast' || evt === 'player_basic_attack' || evt === 'ally_buff_sync') {
    if (!checkRateLimit(`rt_vfx:${senderId}`, 36, 1000)) return;
  } else if (evt === 'player_appearance_update' || evt === 'companions_sync') {
    if (!checkRateLimit(`rt_app:${senderId}`, 10, 1000)) return;
  } else if (evt.startsWith('trade_') || evt.startsWith('party_') || evt.startsWith('pk_duel') || evt === 'duel_finish' || evt === 'duel_invite') {
    if (!checkRateLimit(`rt_social:${senderId}`, 36, 2000)) {
      recordViolation(senderId, 'broadcast_spam', evt);
      return;
    }
  } else {
    if (!checkRateLimit(`rt_evt:${senderId}`, 20, 2000)) {
      recordViolation(senderId, 'broadcast_spam', evt);
      return;
    }
  }

  if (!G.remotePlayers) G.remotePlayers = new Map();

  switch (evt) {
    case 'player_hello': {
      upsertRemotePlayerFromState(G, { ...payload, id: senderId, accountId: payload.accountId || senderId }, {
        fallbackKey: senderId,
        source: 'player_hello',
        sessionOpts: opts.sessionOpts,
      });
      const now = Date.now();
      const lastReplied = Number(_helloReplySentAt.get(senderId) || 0);
      if (now - lastReplied >= HELLO_REPLY_COOLDOWN_MS) {
        _helloReplySentAt.set(senderId, now);
        const snap = buildSelfSnapshot(G, opts.sessionOpts);
        if (snap) {
          if (typeof opts.sendReply === 'function') {
            opts.sendReply('player_hello_ack', snap);
          } else {
            broadcastGameEvent('player_hello_ack', snap);
          }
        }
      }
      break;
    }

    case 'player_hello_ack': {
      upsertRemotePlayerFromState(G, { ...payload, id: senderId, accountId: payload.accountId || senderId }, {
        fallbackKey: senderId,
        source: 'player_hello_ack',
        sessionOpts: opts.sessionOpts,
      });
      break;
    }
    case 'sect_sync': {
      ingestRealtimeSectChange(G, payload);
      break;
    }

    case 'dungeon_portal_opened': {
      ingestRealtimeDungeonInstanceChange(G, { eventType: 'INSERT', new: payload });
      break;
    }

    case 'dungeon_occupancy_event': {
      handleIncomingDungeonOccupancyEvent(G, payload);
      break;
    }

    case 'dungeon_room_delta': {
      applyServerDungeonDelta(G, payload, { fromBroadcast: true });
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

    case 'force_pos_sync': {
      applyIncomingForcePosSync(G, senderId, payload);
      break;
    }

    case 'player_basic_attack': {
      if (isTabHidden()) return;
      const myDg = G.dungeon ? G.dungeon.id : null;
      const myInst = G.dungeon?.serverInstanceId || null;
      const sameRoom = Boolean(myInst && payload.instanceId && String(payload.instanceId) === String(myInst));
      const rp = G.remotePlayers.get(senderId);
      if (!sameRoom && payload.inDungeon !== undefined && (payload.inDungeon || null) !== myDg) return;
      if (!sameRoom && rp && payload.inDungeon === undefined && !isSameLayer(G, rp)) return;
      if (rp) {
        const ang = Number.isFinite(Number(payload.aimAngle ?? payload.angle)) ? Number(payload.aimAngle ?? payload.angle) : (rp.face || 0);
        rp._atkAnimTimer = 0.28;
        rp._atkAngle = ang;
        if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
        rp._comboStep = Number(payload.step) || 0;
        rp.lastSeen = Date.now();
      }
      spawnRemoteBasicAttackVfx(G, payload);
      break;
    }

    case 'hit_spark':
    case 'ripple':
    case 'player_skill_cast':
    case 'skill_vfx_broadcast': {
      if (isTabHidden()) return;
      const myDg = G.dungeon ? G.dungeon.id : null;
      const myInst = G.dungeon?.serverInstanceId || null;
      const sameRoom = Boolean(myInst && payload.instanceId && String(payload.instanceId) === String(myInst));
      const rp = G.remotePlayers.get(senderId);
      if (!sameRoom && payload.inDungeon !== undefined && (payload.inDungeon || null) !== myDg) return;
      if (!sameRoom && rp && payload.inDungeon === undefined && !isSameLayer(G, rp)) return;
      if (rp) {
        const ang = Number.isFinite(Number(payload.aimAngle ?? payload.angle)) ? Number(payload.aimAngle ?? payload.angle) : (rp.face || 0);
        rp._atkAnimTimer = 0.28;
        rp._atkAngle = ang;
        if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
        rp._comboStep = Number(payload.step) || 0;
        rp.lastSeen = Date.now();
      }
      if (!G.compactAllyFx && (evt === 'skill_vfx_broadcast' || evt === 'player_skill_cast')) {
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
      if (!moveCheck.ok) {
        recordRealtimeDrop(moveCheck.reason, `pos:${senderId}`);
        return;
      }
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
        existing.dir = existing.dir8;
        existing.maxHp = safeMhp;
        existing.animState = typeof payload.animState === 'string' ? payload.animState : (payload.mounted ? 'mounted' : 'idle');
        existing.isMounted = Boolean(payload.isMounted ?? payload.mounted);
        // Protect authoritative HP synced by `pvp_damage_confirmed` / `hp_sync` from stale `pos` overwrite!
        const hpRecentlyConfirmed = existing._lastHpSyncAt && (Date.now() - existing._lastHpSyncAt) < 1200;
        existing.hp = (payload.isSpectating || payload.isSpectator) ? 0 : ((!hpRecentlyConfirmed || safeHp <= existing.hp) ? safeHp : existing.hp);
        existing.isSpectating = Boolean(payload.isSpectating || payload.isSpectator);
        existing.isSpectator = Boolean(payload.isSpectating || payload.isSpectator);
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
        existing.shieldHp = hpRecentlyConfirmed
          ? Math.min(existing.shieldHp || 0, Math.max(0, Math.round(Number(payload.shieldHp) || 0)))
          : Math.max(0, Math.round(Number(payload.shieldHp) || 0));
        existing.partyId = payload.partyId ? String(payload.partyId).slice(0, 64) : null;
        existing.partyLeaderId = payload.partyLeaderId ? String(payload.partyLeaderId).slice(0, 64) : null;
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
          duelId: payload.duelId || null,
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

    case 'pvp_damage_event':
    case 'pk_hit': {
      handleIncomingPvpHit(G, senderId, payload);
      break;
    }

    case 'pvp_damage_confirmed':
    case 'hp_sync': {
      const targetId = String(payload.targetUserId || payload.targetId || senderId || '');
      const rp = G.remotePlayers.get(targetId);
      const newHp = Math.max(0, Math.round(Number(payload.newHp ?? payload.hp ?? 0)));
      const maxHp = Math.max(1, Math.round(Number(payload.maxHp ?? payload.mhp ?? rp?.mhp ?? 100)));
      const newShield = Math.max(0, Math.round(Number(payload.newShieldHp ?? payload.shieldHp ?? 0)));
      const hpSeq = Number(payload.hpSeq || payload.seq || 0);
      if (rp) {
        const prevHp = Number.isFinite(Number(rp.hp)) ? Number(rp.hp) : maxHp;
        const clampedHp = Math.min(maxHp, newHp);
        if (!rp._lastHpSyncSeq || hpSeq >= rp._lastHpSyncSeq || (Date.now() - (rp._lastHpSyncAt || 0)) > 1500) {
          rp.hp = clampedHp;
          rp.mhp = maxHp;
          rp.shieldHp = newShield;
          rp._lastHpSyncAt = Date.now();
          rp._lastHpSyncSeq = hpSeq;
        }
        rp.lastSeen = Date.now();
        if (evt === 'hp_sync' && clampedHp < prevHp && !isTabHidden() && Array.isArray(G.FX)) {
          rp._hurtFlash = 0.24;
          G.FX.push({ k: 't', x: rp.x, y: rp.y - 34, txt: `-${prevHp - clampedHp}`, c: '#ff5252', life: 0.9, m: 0.9 });
        }
        if (evt === 'pvp_damage_confirmed' && !isTabHidden() && Array.isArray(G.FX)) {
          const finalDmg = Math.max(0, Math.round(Number(payload.finalDamage) || 0));
          if (payload.dodged === 'untargetable') {
            G.FX.push({ k: 't', x: rp.x, y: rp.y - 34, txt: '✨ Miễn Chọn', c: '#bae6fd', life: 0.85, m: 0.85 });
          } else if (finalDmg > 0) {
            const dType = payload.damageType || 'physical';
            const col = dType === 'true' ? '#ffffff' : (dType === 'magic' ? '#a78bfa' : '#ff7043');
            const critPrefix = payload.isCrit ? '💥 ' : '';
            G.FX.push({ k: 't', x: rp.x, y: rp.y - 32, txt: `${critPrefix}-${finalDmg}`, c: col, life: 0.9, m: 0.9 });
          }
        }
      }
      // If real Red PK / Self-Defense kill occurred & we are the attacker -> trigger authoritative onPvpKillConfirmed!
      if (payload.pkKilled && !payload.duelEnded && String(payload.attackerUserId || '').toLowerCase() === String(selfId).toLowerCase()) {
        const victimRp = G.remotePlayers.get(targetId);
        onPvpKillConfirmed(G, {
          killId: payload.killId || `pkkill_${payload.hitId || targetId}`,
          victimAccountId: payload.victimAccountId || victimRp?.accountId || targetId,
          victimPlayerId: targetId,
          victimName: sanitizePlayerDisplay(payload.targetName || victimRp?.name || 'Tu Sĩ'),
          victimLv: Number(payload.victimLv ?? victimRp?.lv ?? victimRp?.level ?? 15),
          victimRealm: payload.victimRealm || victimRp?.realm || null,
          victimTier: payload.victimTierBefore || victimRp?.pkColor || getPkTier(victimRp),
          sameIpOrDevice: Boolean(payload.sameIpOrDevice || G._simulateSameIpForTest),
          sameSectOrPartyOrFriend48h: Boolean(
            isPartyMember(G, targetId)
            || (G.P?.sect?.id && victimRp?.sectId && G.P.sect.id === victimRp.sectId)
          ),
          broadcastKillPenalty: (pen) => broadcastGameEvent('pvp_kill_penalty', { fromId: selfId, ...pen }),
          broadcastAppearanceOrPos: (gRef) => {
            broadcastAppearanceUpdate(gRef);
            const s = buildSelfSnapshot(gRef);
            if (s) broadcastGameEvent('pos', s);
          },
        }).catch((err) => console.error('[PK][ERROR] onPvpKillConfirmed (pvp_damage_confirmed):', err));
      }
      // If duel ended on target & we are the attacker -> finish duel cleanly as Winner!
      if (payload.duelEnded && String(payload.attackerUserId || '').toLowerCase() === String(selfId).toLowerCase()) {
        const isActiveDuel = Boolean(G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === targetId.toLowerCase());
        if (isActiveDuel) {
          finishActiveDuel(G, {
            won: true,
            reason: 'ko',
            opponentName: sanitizePlayerDisplay(payload.targetName || rp?.name || 'Đối thủ'),
          });
        }
      }
      break;
    }

    case 'duel_finish': {
      const winnerId = String(payload.winnerId || '');
      const loserId = String(payload.loserId || '');
      const isMeWinner = winnerId && winnerId.toLowerCase() === String(selfId).toLowerCase();
      const isMeLoser = loserId && loserId.toLowerCase() === String(selfId).toLowerCase();
      if (!isMeWinner && !isMeLoser) break;
      const expectedTarget = isMeWinner ? loserId : winnerId;
      if (G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === expectedTarget.toLowerCase()) {
        finishActiveDuel(G, {
          won: isMeWinner,
          reason: payload.reason || 'ko',
          opponentName: sanitizePlayerDisplay(isMeWinner ? payload.loserName : payload.winnerName),
        });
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
        onPvpKillConfirmed(G, {
          killId: payload.killId || `pkkill_${senderId}_${Date.now()}`,
          victimAccountId: payload.accountId || loserRp?.accountId || senderId,
          victimPlayerId: senderId,
          victimName: sanitizePlayerDisplay(payload.fromName || loserRp?.name || 'Tu Sĩ'),
          victimLv: Number(payload.fromLv ?? loserRp?.lv ?? loserRp?.level ?? 15),
          victimRealm: payload.fromRealm || loserRp?.realm || null,
          victimTier: payload.victimTier || loserRp?.pkColor || getPkTier(loserRp),
          sameIpOrDevice: Boolean(payload.sameIpOrDevice || G._simulateSameIpForTest),
          sameSectOrPartyOrFriend48h: Boolean(
            isPartyMember(G, senderId)
            || (G.P?.sect?.id && loserRp?.sectId && G.P.sect.id === loserRp.sectId)
          ),
          broadcastKillPenalty: (pen) => broadcastGameEvent('pvp_kill_penalty', { fromId: selfId, ...pen }),
          broadcastAppearanceOrPos: (gRef) => {
            broadcastAppearanceUpdate(gRef);
            const s = buildSelfSnapshot(gRef);
            if (s) broadcastGameEvent('pos', s);
          },
        }).catch((err) => console.error('[PK][ERROR] onPvpKillConfirmed (pk_defeat):', err));
      }
      break;
    }

    case 'pvp_kill_penalty': {
      const targetId = String(payload.victimId || payload.toId || '').toLowerCase();
      const targetAcc = String(payload.victimAccountId || '').toLowerCase();
      const myAcc = String(G.P?.accountId || G.accountId || '').toLowerCase();
      const matchesSelf = (targetId && targetId === String(selfId).toLowerCase()) || (targetAcc && myAcc && targetAcc === myAcc);
      if (!matchesSelf) break;
      applyVictimPvpDeathPenalty(G, {
        killId: payload.killId || null,
        killerId: payload.killerId || senderId,
        killerName: sanitizePlayerDisplay(payload.killerName || 'Đối thủ'),
        victimTierBefore: payload.victimTierBefore || null,
        serverPenalty: payload.victimPenalty || null,
        serverNowMs: payload.serverNowMs || null,
        isDuel: false,
      });
      const snapAfter = buildSelfSnapshot(G);
      if (snapAfter) broadcastGameEvent('pos', snapAfter);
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
      handleIncomingPartyInvite(G, { ...payload, fromId: senderId }, openIncomingPartyPrompt);
      break;
    }

    case 'party_invite_rejected_already_in_party': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      handleIncomingPartyInviteRejectedAlreadyInParty(G, { ...payload, fromId: senderId });
      break;
    }

    case 'party_reply': {
      if (String(payload.toId || '').toLowerCase() !== String(selfId).toLowerCase()) return;
      if (payload.accepted) {
        addMemberToPartyOnAccept(G, senderId, payload.fromName, payload.partyId || null);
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

    case 'party_disbanded': {
      handleIncomingPartyDisbanded(G, { ...payload, fromId: senderId });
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

export function canDealPvpDamageTo(G, rp, nowMs = Date.now(), { isAoE = false } = {}) {
  if (!G || !G.P || !rp) return { allowed: false, isDuel: false, duelId: null };
  const isDuelTarget = Boolean(G.activeDuel && String(G.activeDuel.targetId).toLowerCase() === String(rp.id).toLowerCase());
  if (isDuelTarget) {
    if (!isDuelCombatLive(G, nowMs)) return { allowed: false, isDuel: true, reason: 'countdown', duelId: G.activeDuel.duelId || null };
    return { allowed: true, isDuel: true, duelId: G.activeDuel.duelId || null };
  }
  if (isPartyMember(G, rp.id)) return { allowed: false, isDuel: false, reason: 'party_member', duelId: null };
  const inSectSiege = isInsideHostileSiegeTerritory(G, rp.x, rp.y);
  const mySafe = Boolean(G.isSafe?.() || inCity(G.P.x, G.P.y));
  if (!inSectSiege && (mySafe || rp.safe)) return { allowed: false, isDuel: false, reason: 'safe_zone', duelId: null };

  // Stage 1B: Strict Newbie (< Lv.15) protection + Anti-PK-Baiting (Peace mode NEVER hits White targets, AoE included!)
  const legality = evaluatePvpLegality(G, rp, { inWarZone: inSectSiege, isAoE, nowMs });
  if (!legality.allowed) {
    return { allowed: false, isDuel: false, reason: legality.code || 'peace_mode', duelId: null };
  }
  return { allowed: true, isDuel: false, duelId: null, isSelfDefense: Boolean(legality.isSelfDefense) };
}

/**
 * Authoritative PvP Hit Dispatcher (`dispatchPvpDamage`) — ZERO fake local damage numbers!
 * Emits `pvp_damage_event` ONLY when PvP rules pass; Machine A renders damage numbers & HP drop
 * when Machine B confirms real HP deduction via `pvp_damage_confirmed`!
 */
export function dispatchPvpDamage(G, {
  hitId = null,
  attackerUserId = null,
  targetUserId,
  rawDamage,
  damageType = 'physical',
  armorPen = 0,
  magicPen = 0,
  skillId = 'basic',
  ccEffect = null,
  duelId = null,
  isCrit = false,
  isSkill = false,
  isReflect = false,
} = {}) {
  if (!G || !G.P || !targetUserId) return false;
  const rp = G.remotePlayers?.get(targetUserId)
    || [...(G.remotePlayers?.values() || [])].find((r) => String(r.id).toLowerCase() === String(targetUserId).toLowerCase());
  if (!rp || !isSameLayer(G, rp)) return false;

  const selfId = attackerUserId || getSelfId(G);
  const blockedSect = checkAnySectBarrierBlock(G.P, rp, getAllOpenWorldSects(), selfId);
  if (blockedSect) {
    emitBarrierBlockedFx(G, rp.x, rp.y, blockedSect.id);
    return false;
  }

  const rule = canDealPvpDamageTo(G, rp);
  if (!rule.allowed) return false;

  if (!rule.isDuel) {
    applyLocalCombatLock(G.P);
    if (!rule.isSelfDefense) {
      const targetAccId = rp.accountId || rp.id;
      const aggKey = String(targetAccId || '').toLowerCase();
      if (!G._pkAggressionSentAt) G._pkAggressionSentAt = new Map();
      const lastSent = Number(G._pkAggressionSentAt.get(aggKey) || 0);
      if (Date.now() - lastSent >= 8000) {
        G._pkAggressionSentAt.set(aggKey, Date.now());
        recordPkAggressionServer(G, targetAccId, rp.lv || rp.level || 15, isInsideHostileSiegeTerritory(G, rp.x, rp.y)).catch(() => {});
      }
    }
  }

  const dmgVal = Math.max(1, Math.round(Number(rawDamage) || 0));
  if (!Number.isFinite(dmgVal) || dmgVal <= 0) return false;

  _pvpHitCounter += 1;
  const resolvedHitId = hitId || `pvp_${selfId.slice(0, 8)}_${Date.now().toString(36)}_${_pvpHitCounter}`;
  return broadcastGameEvent('pvp_damage_event', {
    hitId: resolvedHitId,
    fromId: selfId,
    attackerUserId: selfId,
    fromName: G.P.name,
    toId: rp.id,
    targetUserId: rp.id,
    rawDamage: dmgVal,
    dmg: dmgVal, // Backward compatibility with legacy anti-cheat/tests
    damageType: ['physical', 'magic', 'true'].includes(damageType) ? damageType : 'physical',
    armorPen: Math.max(0, Math.min(0.85, Number(armorPen) || 0)),
    magicPen: Math.max(0, Math.min(0.85, Number(magicPen) || 0)),
    skillId: String(skillId || 'basic').slice(0, 48),
    ccEffect: ccEffect || null,
    duelId: duelId || rule.duelId || null,
    isCrit: !!isCrit,
    isSkill: !!isSkill,
    isReflect: !!isReflect,
  });
}

/**
 * Authoritative Defender-side PvP Damage Handler (`handleIncomingPvpHit`):
 * Deduplicates `hitId`, validates Duel / Red PK / Self-Defense, applies untargetable /
 * Defense + Penetration / Support mitigation & damage share / Shield / Immortal / CC / Reflect,
 * mutates `G.P.hp` directly, and immediately broadcasts `pvp_damage_confirmed`!
 */
export function handleIncomingPvpHit(G, senderId, payload) {
  if (!G || !G.P || !payload) return { ok: false, reason: 'invalid' };
  const selfId = getSelfId(G);
  const toId = String(payload.targetUserId || payload.toId || '');
  if (toId.toLowerCase() !== String(selfId).toLowerCase()) return { ok: false, reason: 'wrong_target' };

  // 1. Deduplicate `hitId` so every hit deducts HP strictly ONCE
  const hitId = String(payload.hitId || `legacy_${senderId}_${payload.seq || Date.now()}`);
  if (_seenPvpHitIds.has(hitId)) return { ok: false, reason: 'duplicate_hit' };
  _seenPvpHitIds.add(hitId);
  if (_seenPvpHitIds.size > 400) {
    const first = _seenPvpHitIds.values().next().value;
    if (first) _seenPvpHitIds.delete(first);
  }

  // 2. Validate Duel OR Red PK / Self-Defense legality
  // Note: 3-2-1 countdown is enforced strictly on Attacker (`canDealPvpDamageTo`); Defender accepts valid
  // duel hits immediately to avoid clock-skew drops between two devices right as countdown finishes!
  const inDuelWithAttacker = Boolean(
    G.activeDuel
    && String(G.activeDuel.targetId).toLowerCase() === String(senderId).toLowerCase()
    && (!payload.duelId || !G.activeDuel.duelId || String(payload.duelId) === String(G.activeDuel.duelId)),
  );
  if (!inDuelWithAttacker && isPartyMember(G, senderId)) return { ok: false, reason: 'party_member' };

  const inSectSiege = isInsideHostileSiegeTerritory(G, G.P.x, G.P.y);
  if (!inDuelWithAttacker && !inSectSiege && (G.isSafe?.() || inCity(G.P.x, G.P.y))) {
    return { ok: false, reason: 'safe_zone' };
  }

  const attackerRp = G.remotePlayers?.get(senderId);
  const defenderTier = getPkTier(G.P);
  const allowSelfDefense = G.pkMode === 'pk' || defenderTier !== 'white' || Boolean(payload.isReflect);
  const hitCheck = validateIncomingPkHit({
    payload,
    attackerRp,
    defenderP: G.P,
    inDuelWithAttacker: inDuelWithAttacker || inSectSiege,
    allowSelfDefense,
  });
  if (!hitCheck.ok) return { ok: false, reason: hitCheck.reason };

  // Record attacker for 20s self-defense window if Red PK
  if (!inDuelWithAttacker) {
    if (!G._selfDefenseAttackers) G._selfDefenseAttackers = new Map();
    G._selfDefenseAttackers.set(String(senderId).toLowerCase(), Date.now() + 20_000);
  }

  const P = G.P;
  const dType = ['physical', 'magic', 'true'].includes(payload.damageType) ? payload.damageType : 'physical';
  const emitConfirmed = (details) => {
    _localHpSyncSeq += 1;
    broadcastGameEvent('pvp_damage_confirmed', {
      fromId: selfId,
      hitId,
      attackerUserId: senderId,
      targetUserId: selfId,
      targetName: P.name || 'Tu Sĩ',
      newHp: Math.max(0, Math.round(P.hp || 0)),
      maxHp: Math.max(1, Math.round(P.mhp || 100)),
      newShieldHp: Math.max(0, Math.round(P.shieldHp || 0)),
      damageType: dType,
      isCrit: !!payload.isCrit,
      skillId: payload.skillId || 'basic',
      duelId: G.activeDuel?.duelId || payload.duelId || null,
      hpSeq: _localHpSyncSeq,
      ...details,
    });
  };

  // 3. Check Untargetable immunity
  if ((P.untargetableTimer || 0) > 0) {
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 34, txt: '✨ Miễn Chọn Mục Tiêu', c: '#bae6fd', life: 0.9, m: 0.9 });
    }
    emitConfirmed({ finalDamage: 0, hpDamage: 0, shieldAbsorbed: 0, dodged: 'untargetable', duelEnded: false });
    return { ok: true, finalDamage: 0, dodged: 'untargetable' };
  }

  // 4. Compute real damage with Physical/Magic Defense, Penetration, Support Reduction & Damage Share
  // Modern `pvp_damage_event` passes `rawDamage` + `damageType`; legacy `pk_hit` passed post-mitigation `dmg`.
  let dmg = Math.max(1, Number(hitCheck.dmg) || 1);
  const isModernRawEvent = payload.rawDamage != null || payload.damageType != null;
  if (isModernRawEvent) {
    if (dType === 'magic') {
      const pen = Math.max(0, Math.min(0.85, Number(payload.magicPen) || 0));
      const effDef = Math.max(0, playerMagicDef(P) * (1 - pen));
      dmg *= 100 / (100 + effDef);
    } else if (dType === 'physical') {
      const pen = Math.max(0, Math.min(0.85, Number(payload.armorPen) || 0));
      const effDef = Math.max(0, playerPhysicalDef(P) * (1 - pen));
      dmg *= 100 / (100 + effDef);
    }
  }
  const buffMods = getActiveBuffModifiers(P);
  if (buffMods.dmgReductionPct > 0) {
    dmg *= Math.max(0.2, 1 - Math.min(0.75, buffMods.dmgReductionPct));
  }
  if (buffMods.dmgSharePct > 0) {
    dmg *= Math.max(0.4, 1 - Math.min(0.5, buffMods.dmgSharePct));
  }
  const finalDamage = Math.max(1, Math.round(dmg));

  // 5. Absorb with Shield FIRST, then deduct real `P.hp`
  let remaining = finalDamage;
  let shieldAbsorbed = 0;
  if ((P.shieldHp || 0) > 0) {
    shieldAbsorbed = Math.min(P.shieldHp, remaining);
    P.shieldHp = Math.max(0, Math.round(P.shieldHp - shieldAbsorbed));
    remaining -= shieldAbsorbed;
  }

  const isImmortal = Boolean((P.undyingTimer || 0) > 0 || buffMods.immortal);
  const minHp = (inDuelWithAttacker || isImmortal) ? 1 : 0;
  const prevHp = Math.max(0, Math.round(Number(P.hp) || 0));
  const nextHp = Math.max(minHp, Math.round(prevHp - remaining));
  const hpDamage = Math.max(0, prevHp - nextHp);
  P.hp = nextHp;

  // 6. Apply incoming CC effects (`stun`, `root`, `slow`, `silence`, `knockback`, `pull`, `dot`)
  const cc = payload.ccEffect;
  if (cc && typeof cc === 'object') {
    if (cc.stun > 0) P.stunned = Math.max(P.stunned || 0, Math.min(2.5, Number(cc.stun)));
    if (cc.root > 0) P.rooted = Math.max(P.rooted || 0, Math.min(3.0, Number(cc.root)));
    if (cc.slow > 0) P.slow = Math.max(P.slow || 0, Math.min(4.0, Number(cc.slow)));
    if (cc.silence > 0) P.silenced = Math.max(P.silenced || 0, Math.min(3.0, Number(cc.silence)));
    if ((cc.knockback > 0 || cc.pull > 0) && attackerRp) {
      const ang = Math.atan2(P.y - attackerRp.y, P.x - attackerRp.x);
      const shift = cc.pull > 0 ? -Math.min(180, Number(cc.pull)) : Math.min(180, Number(cc.knockback));
      P.x = Math.max(40, P.x + Math.cos(ang) * shift);
      P.y = Math.max(40, P.y + Math.sin(ang) * shift);
    }
    if (cc.dotDmg > 0 && cc.dotDur > 0) {
      if (!P.pillBuffs) P.pillBuffs = {};
      P.pillBuffs.poison = Math.max(P.pillBuffs.poison || 0, Math.min(6, Number(cc.dotDur)));
    }
  }

  // 7. Damage Reflect back to attacker if active (non-recursive)
  if (!payload.isReflect && (P.reflectPct || 0) > 0 && (P.reflectTimer || 0) > 0) {
    const reflDmg = Math.max(1, Math.round(finalDamage * Math.min(0.6, Number(P.reflectPct))));
    dispatchPvpDamage(G, {
      targetUserId: senderId,
      rawDamage: reflDmg,
      damageType: 'true',
      skillId: 'reflect',
      isReflect: true,
    });
  }

  // 8. Visual feedback on Defender
  if (Array.isArray(G.FX)) {
    const col = dType === 'true' ? '#ffffff' : (dType === 'magic' ? '#a78bfa' : '#ff5252');
    G.FX.push({ k: 't', x: P.x, y: P.y - 28, txt: `${payload.isCrit ? '💥 ' : ''}-${finalDamage}`, c: col, life: 0.9, m: 0.9 });
  }

  const duelEnded = Boolean(inDuelWithAttacker && P.hp <= 1);
  const pkKilled = Boolean(!inDuelWithAttacker && !isImmortal && P.hp <= 0);
  const killId = pkKilled ? `pkkill_${hitId}` : null;
  const victimTierBefore = pkKilled ? getPkTier(P) : null;

  // 9. Broadcast authoritative confirmation IMMEDIATELY back to Machine A & bystanders!
  emitConfirmed({
    finalDamage,
    hpDamage,
    shieldAbsorbed,
    duelEnded,
    pkKilled,
    killId,
    victimAccountId: selfId,
    victimLv: Math.max(1, Math.floor(Number(P.lv) || 1)),
    victimRealm: realmLabel(P.lv || 1),
    victimTierBefore,
  });

  // 10. Handle Duel Finish or Red PK Defeat
  if (duelEnded) {
    const winnerName = sanitizePlayerDisplay(attackerRp?.name || payload.fromName || 'Đối thủ');
    broadcastGameEvent('duel_finish', {
      fromId: selfId,
      duelId: G.activeDuel?.duelId || null,
      winnerId: senderId,
      winnerName,
      loserId: selfId,
      loserName: P.name || 'Tu Sĩ',
      reason: 'ko',
    });
    finishActiveDuel(G, { won: false, reason: 'ko', opponentName: winnerName });
  } else if (pkKilled) {
    const winnerName = sanitizePlayerDisplay(attackerRp?.name || payload.fromName || 'Đối thủ');
    grantTeleportGrace(selfId, 3000);
    // Apply exact tier PvP death penalty immediately & force cloud save (reconciled idempotently by killId on pvp_kill_penalty)
    applyVictimPvpDeathPenalty(G, {
      killId,
      killerId: senderId,
      killerName: winnerName,
      victimTierBefore,
      isDuel: false,
    });
    broadcastGameEvent('pk_defeat', {
      killId,
      fromId: selfId,
      accountId: selfId,
      fromName: P.name,
      fromLv: Math.max(1, Math.floor(Number(P.lv) || 1)),
      fromRealm: realmLabel(P.lv || 1),
      victimTier: victimTierBefore,
      toId: senderId,
      isDuel: false,
    });
    const respawnSnap = buildSelfSnapshot(G);
    if (respawnSnap) broadcastGameEvent('pos', respawnSnap);
  }

  return { ok: true, finalDamage, hpDamage, shieldAbsorbed, newHp: P.hp, duelEnded, pkKilled, killId };
}

export function ingestBroadcastEventForTest(G, evt, payload) {
  return handleIncomingBroadcast(G, evt, payload);
}

export function tryDamageRemotePlayers(G, originX, originY, radius, rawDmg, isSkillOrOpts = false) {
  if (!G || !G.P || !G.remotePlayers || G.remotePlayers.size === 0) return 0;
  const opts = typeof isSkillOrOpts === 'object' && isSkillOrOpts !== null
    ? isSkillOrOpts
    : { isSkill: !!isSkillOrOpts };
  const isSkill = Boolean(opts.isSkill);
  const damageType = opts.damageType || (G.sp?.damageType === 'magic' ? 'magic' : 'physical');
  let hits = 0;

  for (const rp of G.remotePlayers.values()) {
    if (!isSameLayer(G, rp)) continue;
    if (Math.hypot(rp.x - originX, rp.y - originY) > radius + 22) continue;
    const scaledDmg = Math.max(1, Math.round((Number(rawDmg) || 10) * (opts.noScale ? 1 : (isSkill ? 0.9 : 0.75))));
    const sent = dispatchPvpDamage(G, {
      targetUserId: rp.id,
      rawDamage: scaledDmg,
      damageType,
      armorPen: opts.armorPen || 0,
      magicPen: opts.magicPen || 0,
      skillId: opts.skillId || (isSkill ? 'skill' : 'basic'),
      ccEffect: opts.ccEffect || null,
      isCrit: !!opts.isCrit,
      isSkill,
    });
    if (sent) hits++;
  }
  return hits;
}

export function tryDamageRemotePlayersOnSegment(G, x1, y1, x2, y2, halfW, rawDmg, opts = {}) {
  if (!G || !G.P || !G.remotePlayers || G.remotePlayers.size === 0) return 0;
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  const damageType = opts.damageType || (G.sp?.damageType === 'magic' ? 'magic' : 'physical');
  let hits = 0;

  for (const rp of G.remotePlayers.values()) {
    if (!isSameLayer(G, rp)) continue;
    const t = Math.max(0, Math.min(1, ((rp.x - x1) * vx + (rp.y - y1) * vy) / len2));
    const dist = Math.hypot(rp.x - (x1 + t * vx), rp.y - (y1 + t * vy));
    if (dist > halfW + 22) continue;
    const sent = dispatchPvpDamage(G, {
      targetUserId: rp.id,
      rawDamage: Math.max(1, Math.round((Number(rawDmg) || 10) * 0.9)),
      damageType,
      armorPen: opts.armorPen || 0,
      magicPen: opts.magicPen || 0,
      skillId: opts.skillId || 'line_skill',
      ccEffect: opts.ccEffect || null,
      isCrit: !!opts.isCrit,
      isSkill: true,
    });
    if (sent) hits++;
  }
  return hits;
}

export function getVisibleRemotePlayers(G) {
  if (!G || !G.remotePlayers) return [];
  const curReg = resolveRegionIdFromGame(G);
  const inSubMap = Boolean(G.dungeon || G.inHomestead || G.inSect || G.inCelestialRealm);
  const out = [];
  for (const rp of G.remotePlayers.values()) {
    if (!rp || !isSameLayer(G, rp)) continue;
    if (!Number.isFinite(Number(rp.x)) || !Number.isFinite(Number(rp.y))) continue;
    if (!inSubMap) {
      const rpReg = (rp.regionId != null && rp.regionId !== '' && Number.isFinite(Number(rp.regionId)))
        ? Math.max(0, Math.floor(Number(rp.regionId)))
        : Math.max(0, Math.floor(Number(getRegionAt(Number(rp.x), Number(rp.y))?.id) || 0));
      if (Number(rpReg) !== Number(curReg)) continue;
    }
    out.push(rp);
  }
  realtimeState.lastRenderedCount = out.length;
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
  // 3) Send player position presence heartbeat every 2.5s EVEN WHEN STANDING STILL OR TAB IS HIDDEN (defeats rAF freeze!)
  if ((regionJoined || joined) && activeG && activeG.P) {
    if (now - lastBroadcastAt >= IDLE_HEARTBEAT_POS_MS - 250) {
      const snap = buildSelfSnapshot(activeG);
      if (snap) {
        lastBroadcastAt = now;
        broadcastGameEvent('pos', snap);
      }
    }
    if (regionJoined && now - lastPresenceTrackAt >= PRESENCE_RETRACK_MS) {
      trackRegionPresence(activeG);
    }
  }
}

function trackRegionPresence(G) {
  if (!G || !G.P || !ws || ws.readyState !== 1 || !regionJoined || !regionTopic) return false;
  const payload = buildPresencePayload(G);
  if (!payload) return false;
  lastPresenceTrackAt = Date.now();
  return sendFrame(regionTopic, 'presence', {
    type: 'presence',
    event: 'track',
    payload,
  }, nextRef(), regionJoinRef);
}

function joinRegionChannel(G, targetRegionId) {
  if (!G || !ws || ws.readyState !== 1) return false;
  const nextReg = Math.max(0, Math.floor(Number(targetRegionId) || 0));
  const nextChName = getCanonicalRegionChannelName(nextReg);
  const nextTopic = getCanonicalRegionTopic(nextReg);
  if (regionTopic && regionTopic !== nextTopic && regionJoined) {
    sendFrame(regionTopic, 'phx_leave', {}, nextRef(), regionJoinRef || null);
  }
  currentRegionId = nextReg;
  regionChannelName = nextChName;
  regionTopic = nextTopic;
  regionJoined = false;
  regionPresenceState = {};
  realtimeState.regionJoined = false;
  realtimeState.regionId = nextReg;
  realtimeState.regionChannel = nextChName;
  regionJoinRef = ++joinRef;
  const myAccountId = resolveSelfIdentity(G).accountId || getSelfId(G);
  const presenceKey = myAccountId ? String(myAccountId) : `anon_${clientConnId}`;
  const joinMsgRef = nextRef();
  regionJoinMsgRef = joinMsgRef;
  return sendFrame(nextTopic, 'phx_join', {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: presenceKey },
    },
  }, joinMsgRef, regionJoinRef);
}

function switchRegionChannelIfNeeded(G) {
  if (!G || !G.P || !ws || ws.readyState !== 1) return false;
  const nextReg = resolveRegionIdFromGame(G);
  const nextTopic = getCanonicalRegionTopic(nextReg);
  if (nextTopic === regionTopic && (regionJoined || regionJoinRef > 0)) return false;
  return joinRegionChannel(G, nextReg);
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

  realtimeState.channelStatus = 'CONNECTING';
  try {
    ws = new WebSocket(getRealtimeWsUrl());
  } catch (err) {
    realtimeState.channelStatus = 'CHANNEL_ERROR';
    realtimeState.lastError = String(err);
    scheduleReconnect(G);
    return;
  }

  ws.onopen = () => {
    clientConnId = `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    realtimeState.connected = true;
    realtimeState.lastFrameAt = Date.now();
    realtimeState.lastError = null;
    reconnectDelay = 2000;
    const myKey = resolveSelfIdentity(activeG || G).accountId || getSelfId(activeG || G) || `anon_${clientConnId}`;
    joinRef += 1;
    worldJoinMsgRef = nextRef();
    sendFrame(CHANNEL_TOPIC, 'phx_join', {
      config: {
        broadcast: { ack: false, self: false },
        presence: { key: String(myKey) },
        postgres_changes: [
          { event: 'INSERT', schema: 'public', table: 'world_chat_messages' },
          { event: '*', schema: 'public', table: 'open_world_sects' },
          { event: '*', schema: 'public', table: 'dungeon_instances' },
        ],
      },
    }, worldJoinMsgRef, joinRef);

    // Canonical per-region visibility channel (EXACT name: dtdl:world:region:<regionId>, NEVER instanceId/partition!)
    const targetG = activeG || G;
    joinRegionChannel(targetG, resolveRegionIdFromGame(targetG));

    // Dedicated global channel for 100-Dungeon Lobby occupancy & join/leave events (<200ms sync)
    dungeonLobbyJoined = false;
    dungeonLobbyJoinRef = ++joinRef;
    sendFrame(DUNGEON_LOBBY_TOPIC, 'phx_join', {
      config: {
        broadcast: { ack: false, self: false },
        postgres_changes: [
          { event: '*', schema: 'public', table: 'dungeon_portal_occupancy' },
        ],
      },
    }, nextRef(), dungeonLobbyJoinRef);

    // LAYER 1 — Subscribe to private per-account session lock channel: realtime:session_lock:<user_id>
    const lockUid = _pendingSessionClaim?.userId || resolveSelfIdentity(targetG).accountId;
    if (lockUid) {
      joinSessionLockChannel(lockUid);
    }
    // Re-join active server-authoritative Dungeon Room channel if currently inside a dungeon
    if (dungeonRoomTopic && dungeonRoomInstanceId) {
      dungeonRoomJoined = false;
      dungeonRoomJoinRef = ++joinRef;
      sendFrame(dungeonRoomTopic, 'phx_join', {
        config: {
          broadcast: { ack: false, self: false },
          postgres_changes: [
            { event: 'UPDATE', schema: 'public', table: 'dungeon_instances', filter: `id=eq.${dungeonRoomInstanceId}` },
          ],
        },
      }, nextRef(), dungeonRoomJoinRef);
    }

    // Re-join ephemeral Party Chat channel if currently in a party
    if (partyChatTopic) {
      partyChatJoined = false;
      partyChatJoinRef = ++joinRef;
      sendFrame(partyChatTopic, 'phx_join', {
        config: { broadcast: { ack: false, self: false } },
      }, nextRef(), partyChatJoinRef);
    }

    startBackgroundHeartbeatWorker();
  };

  ws.onmessage = (ev) => {
    realtimeState.lastFrameAt = Date.now();
    try {
      const msg = JSON.parse(ev.data);
      const targetG = activeG || G;
      if (msg.event === 'phx_error' || (msg.event === 'phx_reply' && msg.payload?.status === 'error' && (msg.topic === regionTopic || msg.topic === CHANNEL_TOPIC))) {
        realtimeState.channelStatus = 'CHANNEL_ERROR';
        realtimeState.lastError = String(msg.payload?.response?.reason || 'channel_error');
        if (!manuallyClosed) scheduleReconnect(targetG);
        return;
      }
      if (msg.event === 'presence_state' && msg.topic === regionTopic && msg.payload) {
        regionPresenceState = { ...(msg.payload || {}) };
        hydrateRemotePlayersFromPresenceState(targetG, regionPresenceState);
        getRealtimePresenceSummary(targetG);
        return;
      }
      if (msg.event === 'presence_diff' && msg.topic === regionTopic && msg.payload) {
        applyPresenceDiffToGame(targetG, regionPresenceState, msg.payload);
        getRealtimePresenceSummary(targetG);
        return;
      }
      if (msg.event === 'phx_reply' && msg.topic === regionTopic && msg.payload?.status === 'ok') {
        // CRITICAL: Only run SUBSCRIBED handshake for the exact phx_join ref!
        // Replies to `presence track` ALSO return phx_reply ok on regionTopic — ignoring non-join refs prevents an infinite storm!
        if (String(msg.ref || '') !== String(regionJoinMsgRef)) {
          return;
        }
        regionJoined = true;
        realtimeState.regionJoined = true;
        realtimeState.joined = true;
        realtimeState.channelStatus = 'SUBSCRIBED';
        lastSentSig = '';
        // 1. Immediately track full Presence metadata on canonical region channel
        trackRegionPresence(targetG);
        // 2. Immediately hydrate anyone already in presenceState (even if standing still!)
        hydrateRemotePlayersFromPresenceState(targetG, regionPresenceState);
        // 3. Immediately broadcast `player_hello` so existing players see us & reply instantly!
        const snap = buildSelfSnapshot(targetG);
        if (snap) {
          lastBroadcastAt = Date.now();
          broadcastGameEvent('player_hello', snap, { topic: regionTopic });
        }
        getRealtimePresenceSummary(targetG);
        return;
      }
      if (msg.event === 'phx_reply' && partyChatTopic && msg.topic === partyChatTopic && msg.payload?.status === 'ok') {
        partyChatJoined = true;
        while (_pendingPartyChatMsgs.length > 0) {
          const item = _pendingPartyChatMsgs.shift();
          if (item && item.topic === partyChatTopic) {
            sendFrame(item.topic, 'broadcast', { type: 'broadcast', event: 'party_chat_msg', payload: item.msg });
          }
        }
        return;
      }
      if (msg.event === 'broadcast' && partyChatTopic && msg.topic === partyChatTopic && msg.payload) {
        if (msg.payload.event === 'party_chat_msg' && msg.payload.payload) {
          ingestIncomingPartyChatMessage(targetG, msg.payload.payload);
        }
        return;
      }
      if (msg.event === 'phx_reply' && sessionLockTopic && msg.topic === sessionLockTopic && msg.payload?.status === 'ok') {
        sessionLockJoined = true;
        realtimeState.sessionLockJoined = true;
        flushPendingSessionClaim();
        return;
      }
      if (msg.event === 'phx_reply' && msg.topic === CHANNEL_TOPIC && msg.payload?.status === 'ok') {
        if (worldJoinMsgRef && String(msg.ref || '') !== String(worldJoinMsgRef)) {
          return;
        }
        joined = true;
        realtimeState.joined = true;
        if (realtimeState.channelStatus !== 'SUBSCRIBED') realtimeState.channelStatus = 'SUBSCRIBED';
        lastSentSig = '';
        while (_pendingDmBroadcasts.length > 0) {
          const pending = _pendingDmBroadcasts.shift();
          broadcastGameEvent('private_dm', pending, { topic: CHANNEL_TOPIC });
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
      if (msg.event === 'phx_reply' && msg.topic === DUNGEON_LOBBY_TOPIC && msg.payload?.status === 'ok') {
        dungeonLobbyJoined = true;
        while (_pendingDungeonLobbyMsgs.length > 0) {
          const item = _pendingDungeonLobbyMsgs.shift();
          if (item) {
            sendFrame(DUNGEON_LOBBY_TOPIC, 'broadcast', {
              type: 'broadcast',
              event: 'dungeon_occupancy_event',
              payload: item,
            });
          }
        }
        return;
      }
      if (msg.event === 'broadcast' && msg.topic === DUNGEON_LOBBY_TOPIC && msg.payload) {
        if (msg.payload.event === 'dungeon_occupancy_event' && msg.payload.payload) {
          handleIncomingDungeonOccupancyEvent(activeG || G, msg.payload.payload);
        }
        return;
      }
      if (msg.event === 'phx_reply' && dungeonRoomTopic && msg.topic === dungeonRoomTopic && msg.payload?.status === 'ok') {
        dungeonRoomJoined = true;
        while (_pendingDungeonRoomMsgs.length > 0) {
          const item = _pendingDungeonRoomMsgs.shift();
          if (item && item.topic === dungeonRoomTopic) {
            sendFrame(item.topic, 'broadcast', {
              type: 'broadcast',
              event: item.eventName || 'dungeon_room_delta',
              payload: item.delta,
            });
          }
        }
        return;
      }
      if (msg.event === 'broadcast' && dungeonRoomTopic && msg.topic === dungeonRoomTopic && msg.payload) {
        const roomEvt = msg.payload.event;
        const roomData = msg.payload.payload;
        const targetG = activeG || G;
        const myUid = getSelfId(targetG);
        if ((roomEvt === 'dungeon_room_delta' || roomEvt === 'dungeon_damage_delta') && roomData) {
          applyServerDungeonDelta(targetG, roomData, { fromBroadcast: true });
        } else if (roomEvt === 'dungeon_ai_delta' && roomData) {
          applyServerDungeonAiDelta(targetG, roomData, { fromBroadcast: true });
        } else if (roomEvt === 'dungeon_chest_claimed' && roomData) {
          handleIncomingDungeonChestClaimed(targetG, roomData);
        } else if ((roomEvt === 'player_skill_cast' || roomEvt === 'skill_vfx_broadcast') && roomData) {
          const casterId = String(roomData.casterUserId || roomData.casterId || roomData.fromId || '');
          if (casterId && casterId !== myUid && !isTabHidden()) {
            const rp = targetG?.remotePlayers?.get(casterId);
            if (rp) {
              const ang = Number.isFinite(Number(roomData.aimAngle ?? roomData.angle)) ? Number(roomData.aimAngle ?? roomData.angle) : (rp.face || 0);
              rp._atkAnimTimer = 0.28;
              rp._atkAngle = ang;
              if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
              rp._comboStep = Number(roomData.step) || 0;
              rp.lastSeen = Date.now();
            }
            if (!targetG?.compactAllyFx) spawnRemoteSkillVfx(targetG, roomData);
          }
        } else if (roomEvt === 'player_basic_attack' && roomData) {
          const casterId = String(roomData.casterUserId || roomData.casterId || roomData.fromId || '');
          if (casterId && casterId !== myUid && !isTabHidden()) {
            const rp = targetG?.remotePlayers?.get(casterId);
            if (rp) {
              const ang = Number.isFinite(Number(roomData.aimAngle ?? roomData.angle)) ? Number(roomData.aimAngle ?? roomData.angle) : (rp.face || 0);
              rp._atkAnimTimer = 0.28;
              rp._atkAngle = ang;
              if (Math.abs(Math.cos(ang)) > 0.05) rp._facingX = Math.cos(ang) < 0 ? -1 : 1;
              rp._comboStep = Number(roomData.step) || 0;
              rp.lastSeen = Date.now();
            }
            spawnRemoteBasicAttackVfx(targetG, roomData);
          }
        } else if (roomEvt === 'force_pos_sync' && roomData) {
          const uid = String(roomData.playerId || roomData.id || roomData.fromId || '');
          if (uid && uid !== myUid) {
            applyIncomingForcePosSync(targetG, uid, roomData);
          }
        } else if (roomEvt === 'hp_sync' && roomData) {
          const uid = String(roomData.targetUserId || roomData.playerId || roomData.fromId || '');
          if (uid && uid !== myUid && targetG?.remotePlayers) {
            const rp = targetG.remotePlayers.get(uid);
            if (rp) {
              const prevHp = Number.isFinite(Number(rp.hp)) ? Number(rp.hp) : Number(rp.mhp || 100);
              const maxHp = Math.max(1, Math.round(Number(roomData.mhp ?? roomData.maxHp ?? rp.mhp) || 100));
              const nextHp = Math.max(0, Math.min(maxHp, Math.round(Number(roomData.hp ?? roomData.newHp) || 0)));
              rp.hp = nextHp;
              rp.mhp = maxHp;
              rp.shieldHp = Math.max(0, Math.round(Number(roomData.shieldHp ?? roomData.newShieldHp) || 0));
              rp._lastHpSyncAt = Date.now();
              rp.lastSeen = Date.now();
              if (nextHp < prevHp && !isTabHidden() && Array.isArray(targetG.FX)) {
                rp._hurtFlash = 0.24;
                targetG.FX.push({ k: 't', x: rp.x, y: rp.y - 34, txt: `-${prevHp - nextHp}`, c: '#ff5252', life: 0.9, m: 0.9 });
              }
            }
          }
        }
        return;
      }
      if (msg.event === 'postgres_changes' && msg.payload) {
        const tbl = msg.payload?.data?.table || msg.payload?.table || '';
        if (tbl === 'open_world_sects') {
          ingestRealtimeSectChange(activeG || G, msg.payload);
        } else if (tbl === 'dungeon_portal_occupancy') {
          ingestRealtimeDungeonOccupancyRow(activeG || G, msg.payload);
        } else if (tbl === 'dungeon_entities') {
          ingestServerDungeonPgChange(activeG || G, msg.payload);
        } else if (tbl === 'dungeon_instances') {
          ingestServerDungeonPgChange(activeG || G, msg.payload);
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
    realtimeState.channelStatus = 'CHANNEL_ERROR';
    realtimeState.lastError = 'ws_error';
  };

  ws.onclose = () => {
    realtimeState.connected = false;
    realtimeState.joined = false;
    realtimeState.regionJoined = false;
    realtimeState.channelStatus = 'CLOSED';
    dungeonLobbyJoined = false;
    dungeonRoomJoined = false;
    realtimeState.sessionLockJoined = false;
    joined = false;
    regionJoined = false;
    regionPresenceState = {};
    sessionLockJoined = false;
    if (!manuallyClosed) scheduleReconnect(G);
  };
}

function scheduleReconnect(G) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  realtimeState.channelStatus = 'CONNECTING';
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
      } else if (regionJoined || joined) {
        trackRegionPresence(activeG);
        const snap = buildSelfSnapshot(activeG);
        if (snap) {
          lastBroadcastAt = Date.now();
          broadcastGameEvent('player_hello', snap);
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
  regionJoined = false;
  regionPresenceState = {};
  sessionLockJoined = false;
  sessionLockTopic = null;
  partyChatJoined = false;
  partyChatTopic = null;
  _pendingPartyChatMsgs.length = 0;
  _pendingSessionClaim = null;
  realtimeState.connected = false;
  realtimeState.joined = false;
  realtimeState.regionJoined = false;
  realtimeState.channelStatus = 'CLOSED';
  realtimeState.sessionLockJoined = false;
  realtimeState.sessionLockChannel = null;
}

export function updateRealtimeMultiplayer(G, dt) {
  if (!G || !G.P) return;
  if (!G.remotePlayers) G.remotePlayers = new Map();

  // 0. Switch canonical region channel if player crossed into a new region
  if (ws && ws.readyState === 1) {
    switchRegionChannelIfNeeded(G);
  }

  // 1. Interpolate remote players & their companions smoothly, tick remote attack anims & prune stale ones (15s)
  // NEVER delete a player who is STILL present in `regionPresenceState`!
  const now = Date.now();
  const lerp = Math.min(1, dt * 12);
  let removed = false;
  for (const [id, rp] of G.remotePlayers.entries()) {
    const stale = (now - (rp.lastSeen || 0)) > STALE_PLAYER_MS;
    if (stale) {
      if (isAccountInPresenceState(regionPresenceState, id) || isAccountInPresenceState(regionPresenceState, rp.accountId)) {
        rp.lastSeen = now;
      } else {
        G.remotePlayers.delete(id);
        removed = true;
        continue;
      }
    }
    if (Number.isFinite(rp.tx)) rp.x += (rp.tx - rp.x) * lerp;
    if (Number.isFinite(rp.ty)) rp.y += (rp.ty - rp.y) * lerp;
    if ((rp._atkAnimTimer || 0) > 0) rp._atkAnimTimer = Math.max(0, rp._atkAnimTimer - dt);
    if ((rp._hurtFlash || 0) > 0) rp._hurtFlash = Math.max(0, rp._hurtFlash - dt);
    if (Array.isArray(rp.companions)) {
      for (let ci = 0; ci < rp.companions.length; ci++) {
        const c = rp.companions[ci];
        if (!c) continue;
        if (c.tx != null) c.x += (c.tx - c.x) * lerp;
        if (c.ty != null) c.y += (c.ty - c.y) * lerp;
        // Clamp remote companions cleanly near owner inside dungeons so they NEVER get stuck in a far corner!
        if (G.dungeon && Number.isFinite(rp.x) && Number.isFinite(rp.y)) {
          const cd = Math.hypot((c.x || 0) - rp.x, (c.y || 0) - rp.y);
          if (cd > 260) {
            c.x = rp.x + (ci % 2 === 0 ? -42 : 42);
            c.y = rp.y + 30;
            c.tx = c.x;
            c.ty = c.y;
          }
        }
      }
    }
  }
  if (removed) getRealtimePresenceSummary(G);

  // 2. Broadcast local player position & full visual presence (throttled 10 Hz + 2.5s idle heartbeat)
  if (!regionJoined && !joined) return;
  if (now - lastBroadcastAt < SYNC_INTERVAL_MS) return;
  const snap = buildSelfSnapshot(G);
  if (!snap) return;
  const vis = snap.visibilityPrefs || {};
  const sig = `${snap.x}|${snap.y}|${snap.hp}|${snap.mounted ? 1 : 0}|${snap.outfitKey}|${snap.weaponSprite}|${snap.mountId}|${snap.lv}|${snap.companions?.length || 0}|${vis.showRealm ? 1 : 0}${vis.showSpiritRings ? 1 : 0}${vis.showAura ? 1 : 0}${vis.showLevel ? 1 : 0}|${snap.pkMode}|${snap.pkColor}|${snap.duelTargetId || ''}|${snap.partyId || ''}|${snap.regionId}|${snap.inDungeon || ''}|${snap.inCelestial ? 1 : 0}|${snap.inHomestead ? 1 : 0}|${snap.inSect ? 1 : 0}`;
  if (sig === lastSentSig && (now - lastBroadcastAt) < IDLE_HEARTBEAT_POS_MS) return;

  lastSentSig = sig;
  lastBroadcastAt = now;
  broadcastGameEvent('pos', snap);
  if (regionJoined && (now - lastPresenceTrackAt) >= PRESENCE_RETRACK_MS) {
    trackRegionPresence(G);
  }
}

/**
 * Isolated Multi-Client Channel Session (used for 2-client E2E verification & strict per-instance testing).
 * Executes the EXACT same identity, canonical region channel naming, Phoenix Presence `track` / `presence_state` /
 * `presence_diff`, `player_hello` / `player_hello_ack`, 2.5s heartbeat & 15s prune logic as the live singleton!
 */
export function createIsolatedRealtimeChannelClient(G, { WebSocketImpl, sessionStorageImpl, sessionStore = activeSessionStore } = {}) {
  if (!G.remotePlayers) G.remotePlayers = new Map();
  let sock = null;
  let seq = 0;
  let ref = 1;
  let jRef = 1;
  let curRegionId = resolveRegionIdFromGame(G);
  let chName = getCanonicalRegionChannelName(curRegionId);
  let topic = getCanonicalRegionTopic(curRegionId);
  let isJoined = false;
  let status = 'CLOSED';
  let presenceState = {};
  let lastSendAt = 0;
  let joinMsgRef = '';
  let trackCount = 0;
  const connId = `iso_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const sessionOpts = { sessionStorageImpl, sessionStore };

  const sendRaw = (t, event, payload, joinRefVal = null, explicitRef = null) => {
    if (!sock || sock.readyState !== 1) return '';
    const sentRef = explicitRef != null ? String(explicitRef) : String(++ref);
    sock.send(JSON.stringify({
      topic: t,
      event,
      payload,
      ref: sentRef,
      ...(joinRefVal ? { join_ref: String(joinRefVal) } : {}),
    }));
    return sentRef;
  };

  const broadcast = (eventName, payload) => {
    const senderId = normalizeIdentityToken(payload?.fromId || payload?.id || getSelfId(G, sessionOpts));
    if (!senderId || !isJoined) return false;
    seq += 1;
    const ts = Date.now();
    const sig = computeEnvelopeDigest(senderId, eventName, seq, ts);
    return Boolean(sendRaw(topic, 'broadcast', {
      type: 'broadcast',
      event: eventName,
      payload: { ...payload, fromId: senderId, connId, seq, ts, sig },
    }));
  };

  const trackPresence = () => {
    const p = buildPresencePayload(G, sessionOpts);
    if (!p || !isJoined) return false;
    trackCount += 1;
    return Boolean(sendRaw(topic, 'presence', { type: 'presence', event: 'track', payload: p }, jRef));
  };

  const connect = () => {
    status = 'CONNECTING';
    const WS = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
    if (!WS) throw new Error('WebSocket implementation required');
    sock = new WS(getRealtimeWsUrl());
    sock.onopen = () => {
      curRegionId = resolveRegionIdFromGame(G);
      chName = getCanonicalRegionChannelName(curRegionId);
      topic = getCanonicalRegionTopic(curRegionId);
      jRef += 1;
      const myKey = resolveSelfIdentity(G, sessionOpts).accountId || getSelfId(G, sessionOpts) || `anon_${connId}`;
      joinMsgRef = String(++ref);
      sendRaw(topic, 'phx_join', {
        config: { broadcast: { self: false, ack: false }, presence: { key: String(myKey) } },
      }, jRef, joinMsgRef);
    };
    sock.onmessage = (ev) => {
      const msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      if (msg.event === 'phx_error' || (msg.event === 'phx_reply' && msg.payload?.status === 'error')) {
        status = 'CHANNEL_ERROR';
        isJoined = false;
        return;
      }
      if (msg.event === 'presence_state' && msg.topic === topic) {
        presenceState = { ...(msg.payload || {}) };
        hydrateRemotePlayersFromPresenceState(G, presenceState, { sessionOpts });
        return;
      }
      if (msg.event === 'presence_diff' && msg.topic === topic) {
        applyPresenceDiffToGame(G, presenceState, msg.payload || {}, { sessionOpts });
        return;
      }
      if (msg.event === 'phx_reply' && msg.topic === topic && msg.payload?.status === 'ok') {
        // Strict join ref check prevents infinite track -> phx_reply -> track storm!
        if (String(msg.ref || '') !== String(joinMsgRef)) return;
        isJoined = true;
        status = 'SUBSCRIBED';
        trackPresence();
        hydrateRemotePlayersFromPresenceState(G, presenceState, { sessionOpts });
        const snap = buildSelfSnapshot(G, sessionOpts);
        if (snap) {
          lastSendAt = Date.now();
          broadcast('player_hello', snap);
        }
        return;
      }
      if (msg.event === 'broadcast' && msg.topic === topic && msg.payload) {
        handleIncomingBroadcast(G, msg.payload.event, msg.payload.payload, {
          sessionOpts,
          sendReply: (replyEvt, replySnap) => broadcast(replyEvt, replySnap),
        });
      }
    };
    sock.onerror = () => { status = 'CHANNEL_ERROR'; };
    sock.onclose = () => { status = 'CLOSED'; isJoined = false; };
  };

  const tick = (nowMs = Date.now()) => {
    let pruned = 0;
    for (const [id, rp] of G.remotePlayers.entries()) {
      if (nowMs - (rp.lastSeen || 0) > STALE_PLAYER_MS) {
        // NEVER prune a remote player who is STILL alive in `presenceState`!
        if (isAccountInPresenceState(presenceState, id) || isAccountInPresenceState(presenceState, rp.accountId)) {
          rp.lastSeen = nowMs;
        } else {
          G.remotePlayers.delete(id);
          pruned += 1;
        }
      }
    }
    let heartbeatSent = false;
    if (isJoined && (nowMs - lastSendAt) >= IDLE_HEARTBEAT_POS_MS) {
      const snap = buildSelfSnapshot(G, sessionOpts);
      if (snap) {
        lastSendAt = nowMs;
        heartbeatSent = broadcast('pos', snap);
      }
    }
    return { pruned, heartbeatSent };
  };

  const close = () => {
    if (sock) { try { sock.close(); } catch { /* ignore */ } }
    isJoined = false;
    status = 'CLOSED';
  };

  return {
    connect,
    close,
    tick,
    broadcast,
    trackPresence,
    getStatus: () => status,
    getChannelName: () => chName,
    getTopic: () => topic,
    getTrackCount: () => trackCount,
    getPresenceState: () => ({ ...presenceState }),
    getIdentity: () => resolveSelfIdentity(G, sessionOpts),
  };
}

