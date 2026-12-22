// Async World Chat Service (Thế Giới / Mua Bán / Hệ Thống) shared across all local accounts; ready for WebSocket swap
import { moderateChatMessage } from './chatModeration.js';
const CHAT_KEY = 'dtdl_chat_v1';
const MAX_MSGS = 80;

const memStore = new Map();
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

export const LocalStorageChatAdapter = {
  async getMessages(channel = 'all') {
    const all = readMsgs();
    if (channel === 'all') return all;
    return all.filter((m) => m.channel === channel);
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
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      channel: mod.channel,
      senderId: senderId || 'guest',
      sender: mod.sender,
      text: mod.text,
      itemCard, // { listingId, itemName, tier, enh, price, slot }
      ts: Date.now(),
    };
    list.push(msg);
    writeMsgs(list);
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
};
