// Async World Chat Service (Thế Giới / Mua Bán / Hệ Thống) with Realtime Push + ID Deduplication
import { moderateChatMessage } from './chatModeration.js';

const CHAT_KEY = 'dtdl_chat_v1';
const MAX_MSGS = 80;

const memStore = new Map();
const seenIds = new Set();
const realtimeCache = [];
const chatListeners = new Set();

function sGet(k) {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(k);
  } catch { /* ignore */ }
  return memStore.has(k) ? memStore.get(k) : null;
}
function sSet(k, v) {
  try {
    if (typeof localStorage !== 'undefined') { localStorage.setItem(k, v); return; }
  } catch { /* ignore */ }
  memStore.set(k, v);
}

function readMsgs() {
  try {
    const raw = sGet(CHAT_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  const now = Date.now();
  const seed = [
    { id: 'c_seed_1', channel: 'system', sender: 'Thiên Đạo', text: 'Chào mừng các Đạo Hữu đến với Chợ Trời & Lôi Đài Tỉ Thí Thiên Thành!', ts: now - 180000 },
    { id: 'c_seed_2', channel: 'world', sender: 'Kiếm Tu Lăng Thanh', text: 'Ai vừa lập sạp ở Chợ Thiên Thành nhớ để giá hợp lý kẻo cư dân mặc cả đấy nhé!', ts: now - 120000 },
    { id: 'c_seed_3', channel: 'trade', sender: 'Đan Sư Lăng Vân (AI)', text: 'Đang cần thu mua Tiên Thảo Vạn Năm & Đá Cường Hóa số lượng lớn tại Chợ Trời!', ts: now - 60000 },
  ];
  sSet(CHAT_KEY, JSON.stringify(seed));
  return seed;
}

function writeMsgs(list) {
  sSet(CHAT_KEY, JSON.stringify(list.slice(-MAX_MSGS)));
}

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

export function ingestIncomingChatMessage(rawMsg) {
  if (!rawMsg || typeof rawMsg !== 'object') return false;
  const id = String(rawMsg.id || '').trim();
  if (!id || seenIds.has(id)) return false;

  const channel = ['world', 'trade', 'system', 'rumor'].includes(rawMsg.channel) ? rawMsg.channel : 'world';
  const msg = {
    id,
    channel,
    senderId: String(rawMsg.senderId || rawMsg.sender_user_id || 'guest'),
    sender: String(rawMsg.sender || rawMsg.sender_name || 'Tu Sĩ').slice(0, 32),
    text: String(rawMsg.text ?? rawMsg.body ?? '').slice(0, 200),
    itemCard: rawMsg.itemCard || rawMsg.item_card || null,
    ts: Number(rawMsg.ts) || (rawMsg.created_at ? new Date(rawMsg.created_at).getTime() : Date.now()),
  };
  if (!msg.text && !msg.itemCard) return false;

  seenIds.add(id);
  if (seenIds.size > 400) {
    const first = seenIds.values().next().value;
    if (first) seenIds.delete(first);
  }

  realtimeCache.push(msg);
  if (realtimeCache.length > MAX_MSGS) realtimeCache.shift();

  // Merge cleanly into local storage without duplicating IDs
  const list = readMsgs();
  if (!list.some((x) => x && x.id === id)) {
    list.push(msg);
    list.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    writeMsgs(list);
  }

  notifyChatListeners(msg);
  return true;
}

export function getRealtimeChatSnapshot(channel = 'all') {
  const list = readMsgs();
  const byId = new Map();
  for (const m of list) if (m && m.id) byId.set(m.id, m);
  for (const m of realtimeCache) if (m && m.id) byId.set(m.id, m);
  const merged = [...byId.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-MAX_MSGS);
  if (channel === 'all') return merged;
  if (channel === 'world') return merged.filter((m) => m.channel === 'world' || m.channel === 'system');
  return merged.filter((m) => m.channel === channel);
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

    const list = readMsgs();
    const msg = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      channel: mod.channel,
      senderId: senderId || 'guest',
      sender: mod.sender,
      text: mod.text,
      itemCard,
      ts: Date.now(),
    };
    seenIds.add(msg.id);
    realtimeCache.push(msg);
    if (realtimeCache.length > MAX_MSGS) realtimeCache.shift();
    list.push(msg);
    writeMsgs(list);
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
};
