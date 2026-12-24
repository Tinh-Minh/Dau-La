// Session-Only Public World/Trade/System Chat Service (v1.8.11)
// Architectural Guarantee:
//   - Public / Trade / System / Dungeon Notice / Log channels are STRICTLY RAM-only per login session!
//   - ZERO localStorage / sessionStorage / IndexedDB persistence for public channels (legacy keys purged).
//   - On every login / F5 / re-login, `resetPublicChatSession(serverNowMs)` resets `sessionLoginAt` and
//     clears all old public/system messages so the player starts 100% clean (never deleting DB rows for others).
//   - Only messages created AT OR AFTER `sessionLoginAt` (`ts >= sessionLoginAt`) are accepted & displayed!

import { moderateChatMessage } from './chatModeration.js';
import { getSyncedWorldNowMs } from '../core/worldClock.js';

const LEGACY_CHAT_KEYS = ['dtdl_chat_v1', 'dautu_chat_cache', 'dtdl_world_chat'];
const MAX_MSGS = 80;

const seenIds = new Set();
const realtimeCache = [];
const chatListeners = new Set();
let _sessionLoginAtMs = getSyncedWorldNowMs();

export function purgeLegacyPublicChatStorage() {
  try {
    if (typeof localStorage !== 'undefined') {
      for (const k of LEGACY_CHAT_KEYS) localStorage.removeItem(k);
    }
    if (typeof sessionStorage !== 'undefined') {
      for (const k of LEGACY_CHAT_KEYS) sessionStorage.removeItem(k);
    }
  } catch { /* ignore */ }
}

export function getChatSessionLoginAt() {
  return _sessionLoginAtMs;
}

/**
 * Call on every login, logout, or fresh session start:
 * Wipes 100% of old public/trade/system messages from RAM & purges any legacy browser storage!
 */
export function resetPublicChatSession(loginAtMs = getSyncedWorldNowMs()) {
  purgeLegacyPublicChatStorage();
  seenIds.clear();
  realtimeCache.length = 0;
  _sessionLoginAtMs = Number.isFinite(Number(loginAtMs)) ? Number(loginAtMs) : getSyncedWorldNowMs();
  notifyChatListeners({ type: 'session_reset', sessionLoginAt: _sessionLoginAtMs });
  return _sessionLoginAtMs;
}

// Purge any legacy localStorage chat cache immediately on module load
purgeLegacyPublicChatStorage();

export function subscribeChatUpdates(listener) {
  if (typeof listener !== 'function') return () => {};
  chatListeners.add(listener);
  return () => chatListeners.delete(listener);
}

function notifyChatListeners(msg) {
  for (const fn of chatListeners) {
    try { fn(msg); } catch { /* isolate UI listener errors */ }
  }
}

export function ingestIncomingChatMessage(rawMsg, opts = {}) {
  if (!rawMsg || typeof rawMsg !== 'object') return false;
  const id = String(rawMsg.id || '').trim();
  if (!id || seenIds.has(id)) return false;

  const ts = Number(rawMsg.ts) || (rawMsg.created_at ? new Date(rawMsg.created_at).getTime() : getSyncedWorldNowMs());
  // STRICT SESSION RETENTION RULE: Reject any public/system message older than this session's login timestamp!
  if (!opts.bypassSessionCutoff && ts < _sessionLoginAtMs) {
    return false;
  }

  const channel = ['world', 'trade', 'system', 'rumor'].includes(rawMsg.channel) ? rawMsg.channel : 'world';
  const msg = {
    id,
    channel,
    senderId: String(rawMsg.senderId || rawMsg.sender_user_id || 'guest'),
    sender: String(rawMsg.sender || rawMsg.sender_name || 'Tu Sĩ').slice(0, 32),
    text: String(rawMsg.text ?? rawMsg.body ?? '').slice(0, 200),
    itemCard: rawMsg.itemCard || rawMsg.item_card || null,
    ts,
  };
  if (!msg.text && !msg.itemCard) return false;

  seenIds.add(id);
  if (seenIds.size > 400) {
    const first = seenIds.values().next().value;
    if (first) seenIds.delete(first);
  }

  realtimeCache.push(msg);
  realtimeCache.sort((a, b) => (a.ts || 0) - (b.ts || 0));
  if (realtimeCache.length > MAX_MSGS) realtimeCache.splice(0, realtimeCache.length - MAX_MSGS);

  notifyChatListeners(msg);
  return true;
}

export function getRealtimeChatSnapshot(channel = 'all') {
  const filtered = realtimeCache.filter((m) => m && m.id && (m.ts || 0) >= _sessionLoginAtMs);
  if (channel === 'all') return filtered;
  if (channel === 'world') return filtered.filter((m) => m.channel === 'world' || m.channel === 'system');
  return filtered.filter((m) => m.channel === channel);
}

export const LocalStorageChatAdapter = {
  async getMessages(channel = 'all') {
    return getRealtimeChatSnapshot(channel);
  },

  async postMessage({ channel = 'world', senderId, sender, text, itemCard = null }) {
    const mod = moderateChatMessage({
      senderId: senderId || 'guest',
      senderName: sender || 'Tu Sĩ',
      channel,
      text,
      hasItemCard: !!itemCard,
    });
    if (!mod.ok) return mod;

    const nowMs = Math.max(_sessionLoginAtMs, getSyncedWorldNowMs());
    const msg = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      channel: mod.channel,
      senderId: senderId || 'guest',
      sender: mod.sender,
      text: mod.text,
      itemCard,
      ts: nowMs,
    };
    seenIds.add(msg.id);
    realtimeCache.push(msg);
    if (realtimeCache.length > MAX_MSGS) realtimeCache.shift();
    notifyChatListeners(msg);
    return { ok: true, message: msg };
  },

  async postSystemNotice(text) {
    return this.postMessage({ channel: 'system', senderId: 'system', sender: 'Hệ Thống', text });
  },
};

let activeAdapter = LocalStorageChatAdapter;
export function setChatAdapter(adapter) { activeAdapter = adapter; }

export const chatService = {
  getMessages: (channel) => activeAdapter.getMessages(channel),
  postMessage: (payload) => activeAdapter.postMessage(payload),
  postSystemNotice: (text) => activeAdapter.postSystemNotice(text),
  ingestIncoming: ingestIncomingChatMessage,
  subscribe: subscribeChatUpdates,
  getSnapshot: getRealtimeChatSnapshot,
  resetSession: resetPublicChatSession,
  getSessionLoginAt: getChatSessionLoginAt,
};
