// Hybrid Cloud + Offline-First Supabase Adapter for Đấu Tu Đại Lục
// Uses ONLY the public Supabase URL & modern publishable key (sb_publishable_...).
// Never stores or exposes database passwords or secret keys.

import { LocalStorageAuthAdapter, setAuthAdapter, purgeLegacyAuthStorage, setRamSessionUser } from './authService.js';
import { LocalStorageSaveAdapter, setSaveAdapter, purgeLegacyLocalSaves } from './saveRepository.js';
import { LocalStorageMarketAdapter, setMarketAdapter } from './marketService.js';
import { LocalStorageChatAdapter, setChatAdapter, ingestIncomingChatMessage, getChatSessionLoginAt } from './chatService.js';
import { setPrivateChatTransport } from './privateChatService.js';
import { setSocialInteractionTransport } from '../systems/playerInteractionSystem.js';
import { LocalStorageArenaAdapter, NPC_ARENA_MASTERS, setArenaAdapter, isClonedPlaceholderBot, normalizeArenaHistoryEntry } from './arenaService.js';
import { setAntiCheatReporter } from './antiCheat.js';
import { setSmartSaveRpcTransport, recordSuccessfulCloudRpc } from '../core/smartSaveManager.js';
import { initServerWorldClockSync } from '../core/worldClock.js';
import { setOpenWorldSectTransport } from '../systems/openWorldSect.js';
import { setDungeon100Transport } from '../systems/dungeonPortalScheduler.js';
import { setServerDungeonTransport } from '../systems/serverDungeonSync.js';
import { setLiveOpsTransport } from './liveOpsService.js';
import { setPkTransport } from '../systems/pkKarmaSystem.js';
import { activeSessionStore, assertExpectedAccountForSave } from './sessionGuard.js';

export const SUPABASE_URL = 'https://iogyrqqdibtstzsltgny.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_hu6lZzwXiOQ8IFvlGyB84g_DrvtFnDy';

// STRICT RAM-ONLY AUTH & SESSION TOKEN STORAGE (Per-tab JS heap only — NEVER persisted to localStorage/sessionStorage/cookies)
let _ramCloudToken = '';
let _ramCloudTokenOwner = null;
let _ramActiveSessionToken = '';
let _globalSessionReplacedHandler = null;

var _chatBroadcastHook = null;
let _openWorldSectsSchemaReady = true; // Migration 006/008/011/012 is live on Supabase; always allow public sect listing on join!
let _dungeons100SchemaReady = false;
let _privateMessagesSchemaReady = true; // Migration 009/013 live on Supabase
let _worldClockSchemaReady = false;
let _sessionCheckSchemaReady = true; // Migration 010 live on Supabase
export function setChatRealtimeBroadcaster(fn) {
  _chatBroadcastHook = typeof fn === 'function' ? fn : null;
}
export function setGlobalSessionReplacedHandler(fn) {
  _globalSessionReplacedHandler = typeof fn === 'function' ? fn : null;
}
export function getActiveSessionToken() {
  return _ramActiveSessionToken || activeSessionStore.getActiveSession().sessionId || '';
}
export function setActiveSessionToken(token) {
  _ramActiveSessionToken = token ? String(token) : '';
  activeSessionStore.updateSessionId(_ramActiveSessionToken);
}

const cloudState = {
  connected: false,
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  lastSyncAt: 0,
  lastError: null,
  mode: 'initializing', // 'cloud' | 'local_fallback' | 'guest'
};

function getCloudToken() {
  return _ramCloudToken || activeSessionStore.getActiveSession().authToken || '';
}

function setCloudToken(token, _ignoredRemember = false, ownerUserId = null, username = '') {
  if (!token) {
    _ramCloudToken = '';
    _ramCloudTokenOwner = null;
    _ramActiveSessionToken = '';
    activeSessionStore.clearActiveSession();
  } else {
    _ramCloudToken = String(token);
    _ramCloudTokenOwner = ownerUserId ? String(ownerUserId) : null;
    activeSessionStore.setActiveSession({
      authToken: _ramCloudToken,
      accountId: _ramCloudTokenOwner || '',
      sessionId: _ramActiveSessionToken || '',
      username: username || '',
    });
  }
  purgeLegacyAuthStorage();
}

const DEFAULT_FETCH_TIMEOUT_MS = 14_000; // Mobile 4G/Wi-Fi resilient request timeout (14s)
const HEARTBEAT_TIMEOUT_MS = 12_000;     // Resilient heartbeat timeout (12s)

async function sbFetch(path, { method = 'GET', body = null, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS, keepalive = false } = {}) {
  const ctrl = !keepalive && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${SUPABASE_URL}${path}`, {
      method,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: body != null ? JSON.stringify(body) : undefined,
      keepalive: !!keepalive,
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err = new Error(`HTTP ${res.status}: ${txt.slice(0, 140)}`);
      err.status = res.status;
      if (res.status === 401) {
        err.isAuthExpired = true;
        err.code = 'AUTH_EXPIRED';
      } else if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
        err.isTransient = true;
        err.code = `HTTP_${res.status}`;
      }
      throw err;
    }
    const text = await res.text();
    cloudState.connected = true;
    cloudState.lastSyncAt = Date.now();
    cloudState.lastError = null;
    // Notify network monitor that cloud connectivity is live (resets any transient retry counter!)
    try { recordSuccessfulCloudRpc(cloudState.lastSyncAt); } catch { /* ignore */ }
    const parsed = text ? JSON.parse(text) : null;
    // LAYER 3 — Global API Session Interceptor: ANY RPC returning SESSION_REPLACED immediately triggers hard kick!
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      (parsed.error === 'SESSION_REPLACED' || parsed.code === 'SESSION_REPLACED') &&
      _globalSessionReplacedHandler
    ) {
      try {
        _globalSessionReplacedHandler(parsed.message || 'Tài khoản đã được đăng nhập ở thiết bị khác');
      } catch { /* ignore */ }
    }
    return parsed;
  } catch (err) {
    if (err && (err.name === 'AbortError' || err.name === 'TypeError')) {
      err.isTransient = true;
      err.code = err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_TRANSIENT';
    }
    cloudState.lastError = String(err?.message || err);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getCloudStatus() {
  const token = getCloudToken();
  return {
    ...cloudState,
    hasToken: !!token,
    projectRef: 'iogyrqqdibtstzsltgny',
  };
}

// ============================================================================
// 1. 100% ONLINE SUPABASE AUTH ADAPTER (RAM-Only Session — ZERO Guest/Offline!)
// ============================================================================
function persistLocalSessionMirror(user) {
  setRamSessionUser(user);
  purgeLegacyAuthStorage();
}

export const HybridSupabaseAuthAdapter = {
  async register({ username, password, confirmPassword, displayName }) {
    const u = (username || '').trim();
    const dn = (displayName || '').trim() || u;
    if (!/^[a-zA-Z0-9_]{4,20}$/.test(u)) {
      return { ok: false, field: 'username', error: 'Tên đăng nhập gồm 4–20 ký tự không dấu (a-z, 0-9, _).' };
    }
    if (!password || password.length < 6) {
      return { ok: false, field: 'password', error: 'Mật khẩu tối thiểu 6 ký tự.' };
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return { ok: false, field: 'confirm', error: 'Mật khẩu xác nhận không khớp.' };
    }

    try {
      const res = await sbFetch('/rest/v1/rpc/rpc_auth_register', {
        method: 'POST',
        body: { p_username: u, p_password: password, p_display_name: dn },
      });
      if (!res || !res.ok) {
        return res || { ok: false, error: 'Không thể đăng ký tài khoản trên máy chủ.' };
      }
      const user = { ...res.user, isCloud: true, isGuest: false };
      setCloudToken(res.sessionToken, false, user.id, user.username || u);
      persistLocalSessionMirror(user);
      cloudState.mode = 'cloud';
      cloudState.lastSyncAt = Date.now();
      return { ok: true, user };
    } catch {
      cloudState.mode = 'disconnected';
      return { ok: false, field: 'username', error: 'Không thể kết nối máy chủ Đấu Tu Đại Lục. Vui lòng kiểm tra đường truyền mạng.' };
    }
  },

  async login({ username, password }) {
    const u = (username || '').trim();
    if (!u) return { ok: false, field: 'username', error: 'Vui lòng nhập tên đăng nhập.' };
    if (!password) return { ok: false, field: 'password', error: 'Vui lòng nhập mật khẩu.' };

    try {
      const res = await sbFetch('/rest/v1/rpc/rpc_auth_login', {
        method: 'POST',
        body: { p_username: u, p_password: password },
      });
      if (!res || !res.ok) return res || { ok: false, error: 'Tài khoản hoặc mật khẩu không chính xác.' };
      const user = { ...res.user, isCloud: true, isGuest: false };
      setCloudToken(res.sessionToken, false, user.id, user.username || u);
      persistLocalSessionMirror(user);
      cloudState.mode = 'cloud';
      cloudState.lastSyncAt = Date.now();
      return { ok: true, user };
    } catch {
      cloudState.mode = 'disconnected';
      return { ok: false, field: 'username', error: 'Không thể kết nối máy chủ Đấu Tu Đại Lục. Vui lòng kiểm tra đường truyền mạng.' };
    }
  },

  async loginGuest() {
    setCloudToken('');
    return { ok: false, error: 'Chế độ Khách / Offline đã bị tắt. Vui lòng Đăng Nhập hoặc Tạo Tài Khoản.' };
  },

  async logout() {
    const token = getCloudToken();
    setCloudToken('');
    if (token) {
      sbFetch('/rest/v1/rpc/rpc_auth_logout', { method: 'POST', body: { p_token: token } }).catch(() => {});
    }
    return LocalStorageAuthAdapter.logout();
  },

  async changePassword({ currentPassword, newPassword, confirmPassword } = {}) {
    const cur = String(currentPassword || '');
    const next = String(newPassword || '');
    const conf = confirmPassword !== undefined ? String(confirmPassword) : next;

    if (!cur) {
      return { ok: false, field: 'currentPassword', error: 'MISSING_CURRENT_PASSWORD', message: 'Vui lòng nhập mật khẩu hiện tại.' };
    }
    if (next.length < 6) {
      return { ok: false, field: 'newPassword', error: 'WEAK_NEW_PASSWORD', message: 'Mật khẩu mới cần tối thiểu 6 ký tự.' };
    }
    if (next.length > 128) {
      return { ok: false, field: 'newPassword', error: 'PASSWORD_TOO_LONG', message: 'Mật khẩu mới tối đa 128 ký tự.' };
    }
    if (next !== conf) {
      return { ok: false, field: 'confirmPassword', error: 'PASSWORD_MISMATCH', message: 'Xác nhận mật khẩu mới không khớp.' };
    }
    if (next === cur) {
      return { ok: false, field: 'newPassword', error: 'SAME_PASSWORD', message: 'Mật khẩu mới không được trùng mật khẩu hiện tại.' };
    }

    const token = getCloudToken();
    if (!token) {
      return { ok: false, error: 'AUTH_REQUIRED', message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
    }

    try {
      const res = await sbFetch('/rest/v1/rpc/rpc_change_password', {
        method: 'POST',
        body: {
          p_current_password: cur,
          p_new_password: next,
          p_token: token,
        },
      });
      if (!res || !res.ok) {
        return {
          ok: false,
          field: res?.field || null,
          error: res?.error || 'CHANGE_PASSWORD_FAILED',
          message: res?.message || res?.error || 'Không thể đổi mật khẩu lúc này.',
        };
      }
      return { ok: true, message: res.message || 'Đổi mật khẩu thành công.' };
    } catch {
      return { ok: false, error: 'NETWORK_ERROR', message: 'Mất kết nối mạng. Vui lòng thử lại.' };
    }
  },

  async getCurrentUser() {
    const u = await LocalStorageAuthAdapter.getCurrentUser();
    if (!u || u.isGuest || !getCloudToken()) return null;
    cloudState.mode = 'cloud';
    return u;
  },
};

// ============================================================================
// 2. 100% SERVER-AUTHORITATIVE SAVE ADAPTER (ZERO localStorage save!)
// ============================================================================
async function flushPendingCloudSave() {
  return true;
}

export const HybridSupabaseSaveAdapter = {
  async saveGameState(_userId, _payload) {
    // Character progress is strictly persisted to Supabase DB via smartSaveManager (smart_save_player RPC).
    // NEVER write player save data to localStorage!
    return true;
  },

  async loadGameState(userId) {
    const token = getCloudToken();
    if (!token || !userId || userId === 'guest_offline') return null;

    const res = await sbFetch('/rest/v1/rpc/rpc_load_game', {
      method: 'POST',
      body: { p_token: token },
    });
    if (res && res.ok) {
      cloudState.lastSyncAt = Date.now();
      return res.payload || null;
    }
    return null;
  },

  async hasSave(userId) {
    const token = getCloudToken();
    if (!token || !userId || userId === 'guest_offline') return false;
    try {
      const res = await sbFetch('/rest/v1/rpc/rpc_load_game', {
        method: 'POST',
        body: { p_token: token },
      });
      return !!(res && res.ok && res.hasSave);
    } catch {
      return false;
    }
  },

  async clearSave(userId) {
    const token = getCloudToken();
    if (!token || !userId || userId === 'guest_offline') return false;
    try {
      await sbFetch('/rest/v1/rpc/rpc_clear_save', { method: 'POST', body: { p_token: token } });
      return true;
    } catch {
      return false;
    }
  },
};

// ============================================================================
// 3. HYBRID CROSS-PLAYER MARKET ADAPTER
// ============================================================================
export const HybridSupabaseMarketAdapter = {
  async listListings({ slot = 'all', minTier = 0, maxPrice = Infinity, search = '' } = {}) {
    const localAI = (await LocalStorageMarketAdapter.listListings({ slot, minTier, maxPrice, search }))
      .filter((x) => x.isAI);
    try {
      const rows = await sbFetch('/rest/v1/market_listings?status=eq.active&order=created_at.desc&limit=80');
      if (Array.isArray(rows)) {
        const q = (search || '').trim().toLowerCase();
        const cloudMapped = rows.map((r) => ({
          id: r.id,
          sellerId: r.seller_user_id,
          sellerName: r.seller_name,
          item: r.item_json,
          price: Number(r.price_gold),
          marketRef: Number(r.market_ref_gold),
          createdAt: new Date(r.created_at).getTime(),
          status: r.status,
          isAI: !!r.is_ai,
          isCloud: true,
        }))
          .filter((l) => slot === 'all' || (l.item && l.item.s === slot))
          .filter((l) => (l.item ? (l.item.t || 0) : 0) >= minTier)
          .filter((l) => l.price <= maxPrice)
          .filter((l) => !q || (l.item && l.item.n.toLowerCase().includes(q)) || (l.sellerName || '').toLowerCase().includes(q));
        return [...cloudMapped, ...localAI];
      }
    } catch { /* fallback */ }
    return LocalStorageMarketAdapter.listListings({ slot, minTier, maxPrice, search });
  },

  async getListingById(listingId) {
    try {
      const rows = await sbFetch(`/rest/v1/market_listings?id=eq.${encodeURIComponent(listingId)}&limit=1`);
      if (Array.isArray(rows) && rows[0]) {
        const r = rows[0];
        return {
          id: r.id,
          sellerId: r.seller_user_id,
          sellerName: r.seller_name,
          item: r.item_json,
          price: Number(r.price_gold),
          marketRef: Number(r.market_ref_gold),
          status: r.status,
          isCloud: true,
        };
      }
    } catch { /* fallback */ }
    return LocalStorageMarketAdapter.getListingById(listingId);
  },

  async createListing(payload) {
    const token = getCloudToken();
    if (token) {
      try {
        await flushPendingCloudSave();
        const id = `lst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const marketRef = Math.max(1, Math.round(payload.price));
        const res = await sbFetch('/rest/v1/rpc/rpc_market_create_listing', {
          method: 'POST',
          body: {
            p_token: token,
            p_id: id,
            p_seller_name: payload.sellerName || 'Tu Sĩ',
            p_item: payload.item,
            p_price: Math.round(payload.price),
            p_market_ref: marketRef,
          },
        });
        if (res && res.ok) {
          return {
            ok: true,
            listing: {
              id,
              sellerId: payload.sellerId,
              sellerName: payload.sellerName || 'Tu Sĩ',
              item: JSON.parse(JSON.stringify(payload.item)),
              price: Math.round(payload.price),
              marketRef,
              status: 'active',
              isCloud: true,
            },
          };
        }
        if (res && res.error) return res;
      } catch { /* fallback */ }
    }
    return LocalStorageMarketAdapter.createListing(payload);
  },

  async buyListing(payload) {
    const token = getCloudToken();
    if (token && payload.listingId && !String(payload.listingId).startsWith('lst_ai_')) {
      try {
        await flushPendingCloudSave();
        // Prefer hardened atomic RPC (derives gold & buyer strictly on server; ASC lock order)
        try {
          const safeRes = await sbFetch('/rest/v1/rpc/rpc_market_buy_listing_safe', {
            method: 'POST',
            body: {
              p_token: token,
              p_listing_id: payload.listingId,
              p_session_token: getActiveSessionToken() || null,
            },
          });
          if (safeRes) return safeRes;
        } catch (safeErr) {
          // Only fall back to legacy RPC if Migration 002 has not yet been applied (HTTP 404)
          if (!String(safeErr?.message || '').includes('404')) throw safeErr;
        }
        const res = await sbFetch('/rest/v1/rpc/rpc_market_buy_listing', {
          method: 'POST',
          body: {
            p_token: token,
            p_listing_id: payload.listingId,
            p_buyer_name: payload.buyerName || 'Tu Sĩ',
            p_buyer_gold: Math.round(payload.buyerGold || 0),
          },
        });
        if (res) return res;
      } catch { /* fallback only on network error */ }
    }
    return LocalStorageMarketAdapter.buyListing(payload);
  },

  async cancelListing(payload) {
    const token = getCloudToken();
    if (token) {
      try {
        await flushPendingCloudSave();
        const res = await sbFetch('/rest/v1/rpc/rpc_market_cancel_listing', {
          method: 'POST',
          body: { p_token: token, p_listing_id: payload.listingId },
        });
        if (res) return res;
      } catch { /* fallback */ }
    }
    return LocalStorageMarketAdapter.cancelListing(payload);
  },

  async claimPayouts(sellerId) {
    const localRes = await LocalStorageMarketAdapter.claimPayouts(sellerId);
    const token = getCloudToken();
    if (!token) return localRes;
    try {
      const cloudRes = await sbFetch('/rest/v1/rpc/rpc_market_claim_payouts', {
        method: 'POST',
        body: { p_token: token },
      });
      if (cloudRes && cloudRes.ok) {
        return {
          ok: true,
          totalGold: (localRes.totalGold || 0) + Number(cloudRes.totalGold || 0),
          records: [...(cloudRes.records || []), ...(localRes.records || [])],
        };
      }
    } catch { /* fallback */ }
    return localRes;
  },

  async getPendingPayoutCount(sellerId) {
    const localCnt = await LocalStorageMarketAdapter.getPendingPayoutCount(sellerId);
    const token = getCloudToken();
    if (!token) return localCnt;
    try {
      const cloudCnt = await sbFetch('/rest/v1/rpc/rpc_market_pending_count', {
        method: 'POST',
        body: { p_token: token },
      });
      return localCnt + (Number(cloudCnt) || 0);
    } catch {
      return localCnt;
    }
  },

  executeAtomicDirectTrade: (p) => LocalStorageMarketAdapter.executeAtomicDirectTrade(p),
  getTradeHistory: () => LocalStorageMarketAdapter.getTradeHistory(),
};

// ============================================================================
// 4. HYBRID WORLD CHAT ADAPTER
// ============================================================================
export const HybridSupabaseChatAdapter = {
  async getMessages(channel = 'all') {
    const localMsgs = await LocalStorageChatAdapter.getMessages(channel);
    const cutoffMs = getChatSessionLoginAt();
    try {
      const sinceIso = new Date(Math.max(0, cutoffMs)).toISOString();
      const filter = channel === 'world'
        ? '&channel=in.(world,system)'
        : (channel !== 'all' ? `&channel=eq.${encodeURIComponent(channel)}` : '');
      const rows = await sbFetch(`/rest/v1/world_chat_messages?select=id,channel,sender_user_id,sender_name,body,item_card,created_at${filter}&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.desc&limit=60`);
      if (Array.isArray(rows) && rows.length > 0) {
        const cloudMsgs = rows.reverse().map((r) => ({
          id: r.id,
          channel: r.channel,
          senderId: r.sender_user_id || 'guest',
          sender: r.sender_name,
          text: r.body,
          itemCard: r.item_card || null,
          ts: new Date(r.created_at).getTime(),
        })).filter((m) => (m.ts || 0) >= cutoffMs);
        const byId = new Map();
        for (const m of cloudMsgs) {
          byId.set(m.id, m);
          ingestIncomingChatMessage(m);
        }
        for (const m of (localMsgs || [])) {
          if (m && m.id && !byId.has(m.id) && (m.ts || 0) >= cutoffMs) byId.set(m.id, m);
        }
        return [...byId.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-80);
      }
    } catch { /* fallback */ }
    return (localMsgs || []).filter((m) => (m.ts || 0) >= cutoffMs);
  },

  async postMessage({ channel = 'world', senderId, sender, text, itemCard = null }) {
    const localRes = await LocalStorageChatAdapter.postMessage({ channel, senderId, sender, text, itemCard });
    if (!localRes.ok) return localRes;
    const msg = localRes.message;
    const token = getCloudToken();
    if (token && senderId !== 'system') {
      try {
        const res = await sbFetch('/rest/v1/rpc/rpc_chat_post_message', {
          method: 'POST',
          body: {
            p_token: token,
            p_id: msg.id,
            p_channel: msg.channel,
            p_sender_name: msg.sender,
            p_body: msg.text,
            p_item_card: msg.itemCard,
          },
        });
        if (res && res.ok === false && res.error) return res;
      } catch { /* offline fallback keeps local post */ }
    }
    // Push immediately over Realtime WebSocket Broadcast so other players see it in <200ms without typing!
    if (_chatBroadcastHook && senderId !== 'system') {
      try { _chatBroadcastHook(msg); } catch { /* non-blocking */ }
    }
    return localRes;
  },

  async postSystemNotice(text) {
    return this.postMessage({ channel: 'system', senderId: 'system', sender: 'Thiên Đạo', text });
  },
};

// ============================================================================
// 5. HYBRID ARENA ADAPTER
// ============================================================================
export const HybridSupabaseArenaAdapter = {
  async registerPlayerSnapshot(payload) {
    const localRes = await LocalStorageArenaAdapter.registerPlayerSnapshot(payload);
    const token = getCloudToken();
    if (token && localRes.ok && localRes.snapshot) {
      const s = localRes.snapshot;
      sbFetch('/rest/v1/rpc/rpc_arena_upsert_fighter', {
        method: 'POST',
        body: {
          p_token: token,
          p_name: s.name,
          p_lv: s.lv,
          p_realm: s.realm,
          p_soul_idx: s.soulIdx,
          p_soul_name: s.soulName,
          p_sprite: s.sprite,
          p_dao_hanh: s.daoHanh,
          p_hp: s.hp,
          p_atk: s.atk,
        },
      }).catch(() => {});
    }
    return localRes;
  },

  async listFighters(excludeUserId = null) {
    try {
      const rows = await sbFetch('/rest/v1/arena_fighters?select=*&order=dao_hanh.desc&limit=40');
      if (Array.isArray(rows) && rows.length > 0) {
        const seen = new Set();
        const cloudSnaps = rows
          .filter((r) => r && r.user_id !== excludeUserId)
          .map((r) => ({
            id: `snap_${r.user_id}`,
            userId: r.user_id,
            name: String(r.name || 'Tu Sĩ').trim(),
            lv: Math.max(1, Number(r.lv) || 1),
            realm: r.realm || '',
            soulIdx: Number(r.soul_idx) || 0,
            soulName: r.soul_name || 'Tu Sĩ',
            sprite: r.sprite || 'wander_sword_m',
            daoHanh: Math.max(100, Number(r.dao_hanh) || 0),
            hp: Math.max(120, Number(r.hp) || 0),
            atk: Math.max(15, Number(r.atk) || 0),
            wins: Number(r.wins) || 0,
            isPlayerSnapshot: true,
          }))
          .filter((f) => {
            if (isClonedPlaceholderBot(f)) return false;
            const sig = `${f.userId}`;
            if (seen.has(sig)) return false;
            seen.add(sig);
            return true;
          });
        const npcs = NPC_ARENA_MASTERS.slice().sort((a, b) => (a.lv || 1) - (b.lv || 1));
        return [...cloudSnaps, ...npcs];
      }
    } catch { /* fallback */ }
    return LocalStorageArenaAdapter.listFighters(excludeUserId);
  },

  async recordMatchResult(entry) {
    const clean = normalizeArenaHistoryEntry(entry) || entry;
    const res = await LocalStorageArenaAdapter.recordMatchResult(clean);
    const token = getCloudToken();
    if (token && clean) {
      sbFetch('/rest/v1/rpc/rpc_arena_record_match', {
        method: 'POST',
        body: {
          p_token: token,
          p_mode: clean.mode || 'duel',
          p_fighter_a: clean.fighterA || clean.player || 'Tu Sĩ',
          p_fighter_b: clean.fighterB || clean.opponent || 'Chủ Lôi Đài Thiên Thành',
          p_winner: clean.winner || clean.fighterA || 'Tu Sĩ',
          p_wager: clean.wager || 0,
          p_payout: clean.payout || 0,
        },
      }).catch(() => {});
    }
    return res;
  },

  async getMatchHistory() {
    try {
      const rows = await sbFetch('/rest/v1/arena_matches?select=*&order=played_at.desc&limit=25');
      if (Array.isArray(rows) && rows.length > 0) {
        return rows
          .map((r) => normalizeArenaHistoryEntry({
            type: r.mode === 'bet' ? 'bet' : 'duel',
            mode: r.mode || 'duel',
            player: r.fighter_a_name,
            opponent: r.fighter_b_name,
            fighterA: r.fighter_a_name,
            fighterB: r.fighter_b_name,
            winner: r.winner_name,
            wager: Number(r.wager_gold) || 0,
            payout: Number(r.payout_gold) || 0,
            ts: new Date(r.played_at).getTime(),
          }))
          .filter(Boolean);
      }
    } catch { /* fallback */ }
    return LocalStorageArenaAdapter.getMatchHistory();
  },
};

// ============================================================================
// 6. WORLD GLOBAL REGISTRY CLOUD SYNC (5 Divine Furnaces, 50 Manuals, Locks)
// ============================================================================
export async function syncRegistryEntryToCloud({
  key, category, itemId, ownerId = '', ownerName = 'Tu Sĩ', unlockAtMs = null, permanent = false, metadata = {},
}) {
  const token = getCloudToken();
  if (!token) return null;
  try {
    return await sbFetch('/rest/v1/rpc/rpc_registry_sync_entry', {
      method: 'POST',
      body: {
        p_token: token,
        p_key: key,
        p_category: category,
        p_item_id: itemId,
        p_owner_id: ownerId || null,
        p_owner_name: ownerName,
        p_unlock_at: unlockAtMs ? new Date(unlockAtMs).toISOString() : null,
        p_permanent: !!permanent,
        p_metadata: metadata,
      },
    });
  } catch {
    return null;
  }
}

export async function pullCloudWorldRegistryIntoLocal() {
  try {
    const rows = await sbFetch('/rest/v1/world_global_registry?select=*&limit=250');
    if (!Array.isArray(rows) || rows.length === 0) return false;
    const raw = localStorage.getItem('dautu_world_global_registry_v1');
    const local = raw ? JSON.parse(raw) : {
      version: 1,
      updatedAt: Date.now(),
      divineLocks: {},
      npcUniqueManualGiven: {},
      divinePools: { divine_manuals: {}, divine_furnaces: {} },
    };
    for (const r of rows) {
      if (r.category === 'system_schema' && r.item_id === 'open_world_sects') {
        _openWorldSectsSchemaReady = true;
        continue;
      }
      if (r.category === 'system_schema' && r.item_id === 'dungeons_100') {
        _dungeons100SchemaReady = true;
        continue;
      }
      if (r.category === 'system_schema' && r.item_id === 'private_messages') {
        _privateMessagesSchemaReady = true;
        continue;
      }
      if (r.category === 'system_schema' && r.item_id === 'world_clock') {
        _worldClockSchemaReady = true;
        continue;
      }
      if (r.category === 'system_schema' && (r.item_id === 'nro_session_check' || r.item_id === 'strict_single_device')) {
        _sessionCheckSchemaReady = true;
        continue;
      }
      if (r.category === 'divine_lock' && r.unlock_at) {
        local.divineLocks[r.item_id] = {
          itemId: r.item_id,
          winnerAccountId: r.owner_account_id || 'cloud',
          lastClaimedAt: new Date(r.last_claimed_at).getTime(),
          unlockAt: new Date(r.unlock_at).getTime(),
        };
      } else if (r.category === 'npc_unique_manual' && r.permanently_locked) {
        local.npcUniqueManualGiven[r.item_id] = {
          given: true,
          npcId: r.item_id,
          manualId: r.metadata?.manualId || r.item_id,
          manualName: r.metadata?.manualName || '',
          recipientAccountId: r.owner_account_id || 'cloud',
          recipientName: r.owner_name || 'Tu Sĩ',
          claimedAt: new Date(r.last_claimed_at).getTime(),
        };
      } else if (r.category === 'divine_pool_furnaces') {
        local.divinePools.divine_furnaces[r.item_id] = {
          itemId: r.item_id,
          ownerAccountId: r.owner_account_id || 'cloud',
          ownerName: r.owner_name || 'Tu Sĩ',
          claimedAt: new Date(r.last_claimed_at).getTime(),
        };
      } else if (r.category === 'divine_pool_manuals') {
        local.divinePools.divine_manuals[r.item_id] = {
          itemId: r.item_id,
          ownerAccountId: r.owner_account_id || 'cloud',
          ownerName: r.owner_name || 'Tu Sĩ',
          claimedAt: new Date(r.last_claimed_at).getTime(),
        };
      }
    }
    local.updatedAt = Date.now();
    localStorage.setItem('dautu_world_global_registry_v1', JSON.stringify(local));
    return true;
  } catch {
    return false;
  }
}

export async function fetchServerWorldClock() {
  try {
    const snap = await sbFetch('/rest/v1/rpc/rpc_dungeon_lobby_snapshot', {
      method: 'POST',
      body: { p_cycle_key: null },
      timeoutMs: 4500,
    });
    if (snap && snap.ok && Number.isFinite(Number(snap.serverNowMs))) {
      return {
        ok: true,
        server_epoch_ms: Number(snap.serverNowMs),
        serverNowMs: Number(snap.serverNowMs),
        countsByDungeon: snap.countsByDungeon || {},
        world_seed: 20260418,
      };
    }
  } catch { /* fallback below */ }
  if (_worldClockSchemaReady) {
    return sbFetch('/rest/v1/rpc/get_world_clock', {
      method: 'POST',
      body: {},
      timeoutMs: 4500,
    });
  }
  return { ok: false, server_epoch_ms: Date.now(), world_seed: 20260418, fallback: true };
}

export function initSupabaseCloud() {
  purgeLegacyAuthStorage();
  purgeLegacyLocalSaves();
  setAuthAdapter(HybridSupabaseAuthAdapter);
  setSaveAdapter(HybridSupabaseSaveAdapter);
  setMarketAdapter(HybridSupabaseMarketAdapter);
  setChatAdapter(HybridSupabaseChatAdapter);
  setArenaAdapter(HybridSupabaseArenaAdapter);
  setSmartSaveRpcTransport({
    hasCloudAuth: () => !!getCloudToken(),
    async claimSession(deviceInfo = '') {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const res = await sbFetch('/rest/v1/rpc/claim_game_session', {
        method: 'POST',
        body: { p_device_info: deviceInfo, p_token: token },
      });
      if (res && res.ok && res.session_token) {
        setActiveSessionToken(res.session_token);
      }
      return res;
    },
    async checkSession(sessionToken) {
      const token = getCloudToken();
      if (!token) return { ok: false, valid: false, code: 'AUTH_EXPIRED', error: 'AUTH_EXPIRED', message: 'Phiên đăng nhập đã hết hạn' };
      if (!sessionToken) return { ok: false, valid: false, code: 'SESSION_REPLACED', error: 'SESSION_REPLACED', message: 'Tài khoản đã được đăng nhập ở thiết bị khác' };
      const res = await sbFetch('/rest/v1/rpc/rpc_verify_active_session', {
        method: 'POST',
        timeoutMs: HEARTBEAT_TIMEOUT_MS,
        body: { p_token: token, p_session_token: sessionToken },
      });
      if (res && res.ok && (res.status === 'ACTIVE' || res.valid === true)) {
        return {
          ok: true,
          valid: true,
          status: 'ACTIVE',
          save_revision: res.save_revision,
        };
      }
      if (res && (res.error === 'SESSION_REPLACED' || res.code === 'SESSION_REPLACED')) {
        return res;
      }
      if (res && (res.code === 'UNAUTHORIZED' || res.code === 'AUTH_EXPIRED')) {
        return { ok: false, valid: false, code: 'AUTH_EXPIRED', error: 'AUTH_EXPIRED', message: res.message || 'Phiên đăng nhập đã hết hạn' };
      }
      return res || { ok: false, valid: false, code: 'CHECK_FAILED' };
    },
    async smartSave({ sessionToken, expectedRevision, expectedAccountId = null, isMilestone, milestoneReason, payload, keepalive = false }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const activeAccountId = _ramCloudTokenOwner || activeSessionStore.getActiveSession().accountId || '';
      const loadedId = expectedAccountId || payload?.userId || '';
      const guard = assertExpectedAccountForSave({
        currentLoadedAccountId: loadedId,
        expectedAccountId: loadedId,
        activeAccountId,
        payloadUserId: payload?.userId || loadedId,
        source: 'supabaseCloud.smart_save_player',
      });
      if (!guard.ok) {
        return { ok: false, aborted: true, code: guard.code, error: guard.error };
      }
      return sbFetch('/rest/v1/rpc/smart_save_player', {
        method: 'POST',
        keepalive,
        body: {
          p_session_token: sessionToken,
          p_expected_revision: expectedRevision,
          p_is_milestone: !!isMilestone,
          p_milestone_reason: milestoneReason || 'periodic',
          p_payload: payload,
          p_token: token,
        },
      });
    },
    async listBackups() {
      const token = getCloudToken();
      if (!token) return { ok: false, backups: [] };
      return sbFetch('/rest/v1/rpc/list_save_backups', {
        method: 'POST',
        body: { p_token: token },
      });
    },
    async restoreBackup(slotIndex, sessionToken) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/restore_save_backup', {
        method: 'POST',
        body: { p_slot_index: slotIndex, p_session_token: sessionToken, p_token: token },
      });
    },
  });
  setAntiCheatReporter((entry) => {
    const token = getCloudToken();
    if (!token || !entry) return;
    sbFetch('/rest/v1/rpc/rpc_report_anti_cheat', {
      method: 'POST',
      body: { p_token: token, p_violation_type: entry.type, p_detail: entry.detail },
    }).catch(() => {});
  });
  setOpenWorldSectTransport({
    isSchemaReady: () => _openWorldSectsSchemaReady,
    async fetchAllSects() {
      // CRITICAL ANTI-VANISH FIX: return null (NOT []) when schema marker is not yet ready so client NEVER wipes local/cached sects!
      if (!_openWorldSectsSchemaReady) return null;
      return sbFetch('/rest/v1/open_world_sects?select=*&status=in.(active,under_siege)&land_status=eq.active&flag_alive=eq.true&order=created_at.asc&limit=100', { timeoutMs: 5500 });
    },
    async getMySectStatus() {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return null;
      return sbFetch('/rest/v1/rpc/rpc_sect_get_my_status', {
        method: 'POST',
        timeoutMs: 5500,
        body: { p_token: token },
      });
    },
    async claimLand({ sectName, zoneId, centerX, centerY, radius, founderClassId = 'thanhvankiem' }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_claim_land', {
        method: 'POST',
        body: {
          p_sect_name: sectName,
          p_zone_id: zoneId,
          p_center_x: centerX,
          p_center_y: centerY,
          p_radius: radius,
          p_token: token,
          p_founder_class_id: founderClassId || 'thanhvankiem',
        },
      });
    },
    async recruitOrPromoteDisciple({ sectId, action, payload }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_recruit_or_promote_disciple', {
        method: 'POST',
        body: { p_sect_id: sectId, p_action: action, p_payload: payload || {}, p_token: token },
      });
    },
    async upgradeOrHarvestFacility({ sectId, facilityKey, mode }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_upgrade_and_harvest_facility', {
        method: 'POST',
        body: { p_sect_id: sectId, p_facility_key: facilityKey, p_mode: mode, p_token: token },
      });
    },
    async assignRole({ sectId, targetUserId, role }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_assign_role', {
        method: 'POST',
        body: { p_sect_id: sectId, p_target_user_id: targetUserId, p_role: role, p_token: token },
      });
    },
    async setAssembly({ sectId, open }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_set_assembly', {
        method: 'POST',
        body: { p_sect_id: sectId, p_open: !!open, p_token: token },
      });
    },
    async upgradeTerritory({ sectId, upgradeType }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_upgrade_territory', {
        method: 'POST',
        body: { p_sect_id: sectId, p_upgrade_type: upgradeType, p_token: token },
      });
    },
    async damageGate({ sectId, damage }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_damage_gate', {
        method: 'POST',
        body: { p_sect_id: sectId, p_damage: damage, p_token: token },
      });
    },
    async damageInnerGate({ sectId, damage }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_damage_inner_gate', {
        method: 'POST',
        body: { p_sect_id: sectId, p_damage: damage, p_token: token },
      });
    },
    async setGatePolicy({ sectId, policy }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_set_gate_policy', {
        method: 'POST',
        body: { p_sect_id: sectId, p_policy: policy, p_token: token },
      });
    },
    async repairGates({ sectId, target }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_repair_gates', {
        method: 'POST',
        body: { p_sect_id: sectId, p_target: target, p_token: token },
      });
    },
    async flagCircleTick({ sectId, playerX, playerY }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_flag_circle_tick', {
        method: 'POST',
        body: { p_sect_id: sectId, p_player_x: playerX, p_player_y: playerY, p_token: token },
      });
    },
    async flagDecayCheck({ sectId }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_flag_decay_check', {
        method: 'POST',
        body: { p_sect_id: sectId, p_token: token },
      });
    },
    async reportDefenderWiped({ sectId, reason }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_report_defender_wiped', {
        method: 'POST',
        body: { p_sect_id: sectId, p_reason: reason, p_token: token },
      });
    },
    async startCapture({ sectId }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_start_capture', {
        method: 'POST',
        body: { p_sect_id: sectId, p_token: token },
      });
    },
    async cancelCapture({ sectId }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_cancel_capture', {
        method: 'POST',
        body: { p_sect_id: sectId, p_token: token },
      });
    },
    async resolveCapture({ sectId, choice }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_sect_resolve_capture', {
        method: 'POST',
        body: { p_sect_id: sectId, p_choice: choice, p_token: token },
      });
    },
    async disbandSect({ sectId }) {
      if (!_openWorldSectsSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_sect_disband', {
        method: 'POST',
        body: { p_sect_id: sectId, p_token: token },
      });
    },
  });
  setDungeon100Transport({
    async fetchLobbySnapshot(cycleKey = null) {
      return sbFetch('/rest/v1/rpc/rpc_dungeon_lobby_snapshot', {
        method: 'POST',
        body: { p_cycle_key: cycleKey || null },
        timeoutMs: 5500,
      });
    },
    async joinOccupancy({ dungeonSeq, cycleKey, characterName, maxPlayers }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập tài khoản trực tuyến.' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_join', {
        method: 'POST',
        body: {
          p_dungeon_id: Number(dungeonSeq),
          p_cycle_key: String(cycleKey || ''),
          p_character_name: String(characterName || 'Tu Sĩ'),
          p_max_players: Number(maxPlayers) || 25,
          p_token: token,
        },
        timeoutMs: 6500,
      });
    },
    async leaveOccupancy({ dungeonSeq = null, cycleKey = null, keepalive = false } = {}) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_leave', {
        method: 'POST',
        body: {
          p_dungeon_id: dungeonSeq != null ? Number(dungeonSeq) : null,
          p_cycle_key: cycleKey || null,
          p_token: token,
        },
        timeoutMs: 5500,
        keepalive: !!keepalive,
      });
    },
    async heartbeatOccupancy({ dungeonSeq, cycleKey }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_heartbeat', {
        method: 'POST',
        body: {
          p_dungeon_id: Number(dungeonSeq),
          p_cycle_key: String(cycleKey || ''),
          p_token: token,
        },
        timeoutMs: 5500,
      });
    },
    async fetchOpenInstances() {
      if (!_dungeons100SchemaReady) return [];
      return sbFetch('/rest/v1/dungeon_instances?select=*&status=in.(open_recruiting,closed_running)&order=opened_at.desc&limit=100', { timeoutMs: 5500 });
    },
    async syncOrOpenAndEnter(def) {
      if (!_dungeons100SchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      const opened = await sbFetch('/rest/v1/rpc/rpc_dungeon_sync_or_open_portal', {
        method: 'POST',
        body: { p_dungeon_id: def.id, p_tier: def.tier, p_max_floors: def.floors, p_dungeon_name: def.name, p_token: token },
      });
      if (!opened || !opened.ok || !opened.instance?.id) return opened;
      return sbFetch('/rest/v1/rpc/rpc_dungeon_enter_portal', {
        method: 'POST',
        body: { p_instance_id: opened.instance.id, p_token: token },
      });
    },
    async advanceFloor(instanceId, floorCleared) {
      if (!_dungeons100SchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_advance_floor', {
        method: 'POST',
        body: { p_instance_id: instanceId, p_floor_cleared: floorCleared, p_token: token },
      });
    },
    async submitAndClaim(instanceId, contributions, killerUserId, bossMaxHp) {
      if (!_dungeons100SchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_submit_and_claim_reward', {
        method: 'POST',
        body: {
          p_instance_id: instanceId,
          p_contributions: contributions,
          p_killer_user_id: killerUserId,
          p_boss_max_hp: bossMaxHp,
          p_token: token,
        },
      });
    },
    async rollRareSkill(dungeonTier, dungeonId) {
      const token = getCloudToken();
      if (!token) return { ok: false, dropped: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_roll_dungeon_rare_skill', {
        method: 'POST',
        body: {
          p_dungeon_tier: Number(dungeonTier) || 0,
          p_dungeon_id: String(dungeonId || ''),
          p_token: token,
        },
      });
    },
  });

  setServerDungeonTransport({
    async enterAndSync({ dungeonSeq, cycleKey, tier, maxFloors, floorConfig, characterName }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập tài khoản trực tuyến.' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_enter_and_sync', {
        method: 'POST',
        body: {
          p_dungeon_id: Number(dungeonSeq),
          p_cycle_key: String(cycleKey || ''),
          p_tier: Number(tier) || 1,
          p_max_floors: Number(maxFloors) || 15,
          p_floor_config: floorConfig || {},
          p_character_name: String(characterName || 'Tu Sĩ'),
          p_token: token,
        },
        timeoutMs: 9000,
      });
    },
    async applyAction({ instanceId, floor, hits, supportScore = 0 }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_apply_action', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_floor: Number(floor) || 1,
          p_hits: Array.isArray(hits) ? hits : [],
          p_support_score: Math.max(0, Math.round(Number(supportScore) || 0)),
          p_token: token,
        },
        timeoutMs: 7000,
      });
    },
    async stepDungeonAi({ instanceId, floor, playerX, playerY, playerHp, playerMaxHp, isAlive, characterName }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_step_ai', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_floor: Number(floor) || 1,
          p_player_x: Math.round(Number(playerX) || 0),
          p_player_y: Math.round(Number(playerY) || 0),
          p_player_hp: Math.max(0, Math.round(Number(playerHp) || 0)),
          p_player_max_hp: Math.max(1, Math.round(Number(playerMaxHp) || 100)),
          p_is_alive: isAlive !== false,
          p_character_name: String(characterName || 'Tu Sĩ'),
          p_token: token,
        },
        timeoutMs: 5500,
      });
    },
    async getRoomSnapshot({ instanceId, sinceSeq = 0 }) {
      return sbFetch('/rest/v1/rpc/rpc_dungeon_room_snapshot', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_since_seq: Math.max(0, Math.round(Number(sinceSeq) || 0)),
        },
        timeoutMs: 5000,
      });
    },
    async syncPlayerCompanions({ instanceId, companions }) {
      const token = getCloudToken();
      if (!token || !instanceId) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_sync_player_companions', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_companions: Array.isArray(companions) ? companions : [],
          p_token: token,
        },
        timeoutMs: 4500,
      });
    },
    async claimDungeonChest({ instanceId, chestId, characterName }) {
      const token = getCloudToken();
      if (!token || !instanceId || !chestId) return { ok: false, error: 'UNAUTHORIZED' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_claim_chest', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_chest_id: String(chestId),
          p_character_name: String(characterName || 'Tu Sĩ'),
          p_token: token,
        },
        timeoutMs: 6500,
      });
    },
    async reportDungeonDeath({ instanceId, floor }) {
      const token = getCloudToken();
      if (!token || !instanceId) return { ok: false, error: 'UNAUTHORIZED' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_report_death', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_floor: floor != null ? Number(floor) : null,
          p_token: token,
        },
        timeoutMs: 6500,
      });
    },
    async changeFloor({ instanceId, targetFloor, floorConfig = null }) {
      const token = getCloudToken();
      if (!token || !instanceId) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập tài khoản trực tuyến.' };
      return sbFetch('/rest/v1/rpc/rpc_dungeon_change_floor', {
        method: 'POST',
        body: {
          p_instance_id: String(instanceId),
          p_target_floor: Number(targetFloor),
          p_floor_config: floorConfig || null,
          p_token: token,
        },
        timeoutMs: 9000,
      });
    },
    async syncWorldZone(zoneId, zoneSpawns = []) {
      return sbFetch('/rest/v1/rpc/rpc_world_sync_zone', {
        method: 'POST',
        body: {
          p_zone_id: String(zoneId ?? '0'),
          p_zone_spawns: Array.isArray(zoneSpawns) ? zoneSpawns : [],
        },
        timeoutMs: 6500,
      });
    },
    async applyWorldHit(entityId, damage) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_world_apply_hit', {
        method: 'POST',
        body: {
          p_entity_id: String(entityId),
          p_damage: Math.max(1, Math.round(Number(damage) || 1)),
          p_token: token,
        },
        timeoutMs: 6500,
      });
    },
  });

  setSocialInteractionTransport({
    async friendRequest(targetUserId) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_friend_request', { method: 'POST', body: { p_target_user_id: targetUserId, p_token: token } });
    },
    async friendRespond(requesterUserId, accept) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_friend_respond', { method: 'POST', body: { p_requester_user_id: requesterUserId, p_accept: !!accept, p_token: token } });
    },
    async friendRemove(targetUserId) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_friend_remove', { method: 'POST', body: { p_target_user_id: targetUserId, p_token: token } });
    },
    async friendList() {
      const token = getCloudToken();
      if (!token) return { ok: false, friends: [], pending: [] };
      return sbFetch('/rest/v1/rpc/rpc_friend_list', { method: 'POST', body: { p_token: token } });
    },
    async tradeCreateSession(partnerUserId, mySlotIndex = null, partnerSlotIndex = null) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const body = { p_partner_user_id: partnerUserId, p_token: token };
      if (Number.isInteger(mySlotIndex)) body.p_slot_index = mySlotIndex;
      if (Number.isInteger(partnerSlotIndex)) body.p_partner_slot = partnerSlotIndex;
      return sbFetch('/rest/v1/rpc/rpc_trade_create_session_v2', { method: 'POST', body });
    },
    async tradeUpdateOffer(tradeId, items, gold, slotIndex = null) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const body = {
        p_trade_id: tradeId,
        p_items: items || [],
        p_gold: Math.max(0, Math.floor(Number(gold) || 0)),
        p_token: token,
      };
      if (Number.isInteger(slotIndex)) body.p_slot_index = slotIndex;
      return sbFetch('/rest/v1/rpc/rpc_trade_update_offer_v2', { method: 'POST', body });
    },
    async tradeLock(tradeId, locked, slotIndex = null) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const body = { p_trade_id: tradeId, p_locked: !!locked, p_token: token };
      if (Number.isInteger(slotIndex)) body.p_slot_index = slotIndex;
      return sbFetch('/rest/v1/rpc/rpc_trade_lock_v2', { method: 'POST', body });
    },
    async tradeConfirm(tradeId, slotIndex = null) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      const body = { p_trade_id: tradeId, p_token: token };
      if (Number.isInteger(slotIndex)) body.p_slot_index = slotIndex;
      return sbFetch('/rest/v1/rpc/rpc_trade_confirm_v2', { method: 'POST', body });
    },
    async tradeCancel(tradeId) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN' };
      return sbFetch('/rest/v1/rpc/rpc_trade_cancel', { method: 'POST', body: { p_trade_id: tradeId, p_token: token } });
    },
  });

  setPrivateChatTransport({
    isSchemaReady: () => _privateMessagesSchemaReady,
    async send({ receiverUserId, receiverName, content }) {
      if (!_privateMessagesSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'NO_TOKEN', error: 'Chưa đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_private_chat_send', {
        method: 'POST',
        body: { p_receiver_user_id: receiverUserId, p_content: content, p_token: token, p_receiver_name: receiverName || null },
      });
    },
    async listThreads() {
      if (!_privateMessagesSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return null;
      return sbFetch('/rest/v1/rpc/rpc_private_chat_list_threads', {
        method: 'POST',
        body: { p_token: token },
      });
    },
    async getHistory(partnerUserId, limit = 120) {
      if (!_privateMessagesSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return null;
      return sbFetch('/rest/v1/rpc/rpc_private_chat_get_history', {
        method: 'POST',
        body: { p_partner_user_id: partnerUserId, p_limit: limit, p_token: token },
      });
    },
    async markRead(partnerUserId) {
      if (!_privateMessagesSchemaReady) return null;
      const token = getCloudToken();
      if (!token) return null;
      return sbFetch('/rest/v1/rpc/rpc_private_chat_mark_read', {
        method: 'POST',
        body: { p_partner_user_id: partnerUserId, p_token: token },
      });
    },
  });

  // Stage 1 LiveOps, Feature Flags, Mailbox, Check-In, Giftcodes, Global Leaderboard & Tribulation Sessions
  setLiveOpsTransport({
    async getFeatureFlags() {
      return sbFetch('/rest/v1/rpc/rpc_get_feature_flags', { method: 'POST', body: {} });
    },
    async mailList() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_mail_list', { method: 'POST', body: { p_token: token } });
    },
    async mailClaim(mailId, freeSlots) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_mail_claim', {
        method: 'POST',
        body: { p_mail_id: mailId, p_token: token, p_free_inventory_slots: Number(freeSlots ?? 99) },
      });
    },
    async checkinStatus() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_daily_checkin_status', { method: 'POST', body: { p_token: token } });
    },
    async checkinClaim(freeSlots) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_daily_checkin_claim', {
        method: 'POST',
        body: { p_token: token, p_free_inventory_slots: Number(freeSlots ?? 99) },
      });
    },
    async redeemGiftCode(code, freeSlots) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_redeem_gift_code', {
        method: 'POST',
        body: { p_code: String(code || ''), p_token: token, p_free_inventory_slots: Number(freeSlots ?? 99) },
      });
    },
    async getLeaderboard(board = 'power', limit = 50) {
      return sbFetch('/rest/v1/rpc/rpc_get_global_leaderboard', {
        method: 'POST',
        body: { p_board: String(board || 'power'), p_limit: Math.max(1, Math.min(50, Number(limit) || 50)) },
      });
    },
    async tribulationBegin({ characterUid, toLv, itemId }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_tribulation_begin', {
        method: 'POST',
        body: {
          p_token: token,
          p_target_realm: Number(toLv || 8),
          p_item_id: String(itemId || ''),
          p_character_uid: String(characterUid || 'default'),
        },
      });
    },
    async tribulationResolve({ sessionId, survived }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', error: 'Vui lòng đăng nhập.' };
      return sbFetch('/rest/v1/rpc/rpc_tribulation_resolve', {
        method: 'POST',
        body: {
          p_token: token,
          p_session_id: String(sessionId || ''),
          p_success: Boolean(survived),
        },
      });
    },
    async tribulationCheckPending(characterUid) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED', hasPendingFailure: false };
      return sbFetch('/rest/v1/rpc/rpc_tribulation_check_pending', {
        method: 'POST',
        body: {
          p_token: token,
          p_character_uid: String(characterUid || 'default'),
        },
      });
    },
  });

  // Stage 1B PK Karma, Bounty Board, Prison & Black Market Server-Authoritative RPCs
  setPkTransport({
    async getState() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_get_state', { method: 'POST', body: { p_token: token } });
    },
    async recordAggression({ targetAccountId, targetLv = 15, inWarZone = false }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_record_aggression', {
        method: 'POST',
        body: {
          p_token: token,
          p_target_account_id: String(targetAccountId || ''),
          p_target_lv: Number(targetLv || 15),
          p_in_war_zone: Boolean(inWarZone),
        },
      });
    },
    async resolveKill({
      victimAccountId,
      killerLv = 15,
      victimLv = 15,
      sameIpOrDevice = false,
      sameSectOrPartyOrFriend48h = false,
      victimPenaltyHa = 0,
      victimName = null,
      victimRealm = null,
      regionId = 0,
      posX = 0,
      posY = 0,
    }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_resolve_kill', {
        method: 'POST',
        body: {
          p_token: token,
          p_victim_account_id: String(victimAccountId || ''),
          p_killer_lv: Number(killerLv || 15),
          p_victim_lv: Number(victimLv || 15),
          p_same_ip_or_device: Boolean(sameIpOrDevice),
          p_same_sect_or_party_or_friend_48h: Boolean(sameSectOrPartyOrFriend48h),
          p_victim_penalty_ha: Number(victimPenaltyHa || 0),
          p_victim_name: victimName,
          p_victim_realm: victimRealm,
          p_region_id: Number(regionId || 0),
          p_pos_x: Number(posX || 0),
          p_pos_y: Number(posY || 0),
        },
      });
    },
    async markDisconnectGhost() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_mark_disconnect_ghost', {
        method: 'POST',
        body: { p_token: token },
        keepalive: true,
      });
    },
    async getBountyBoard() {
      const token = getCloudToken();
      return sbFetch('/rest/v1/rpc/rpc_pk_get_bounty_board', {
        method: 'POST',
        body: { p_token: token || null },
      });
    },
    async updateWantedPosition({ regionId = 0, x = 0, y = 0, targetName = null, targetLv = null, targetRealm = null }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_update_wanted_position', {
        method: 'POST',
        body: {
          p_token: token,
          p_region_id: Number(regionId || 0),
          p_x: Number(x || 0),
          p_y: Number(y || 0),
          p_target_name: targetName,
          p_target_lv: targetLv,
          p_target_realm: targetRealm,
        },
      });
    },
    async prisonWork() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_prison_work', { method: 'POST', body: { p_token: token } });
    },
    async prisonBail() {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_prison_bail', { method: 'POST', body: { p_token: token } });
    },
    async cleanseKarma({ source, amount = 1 }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_cleanse_karma', {
        method: 'POST',
        body: { p_token: token, p_source: String(source || ''), p_amount: Number(amount || 1) },
      });
    },
    async buyBlackMarket({ offerId, freeSlots = 0 }) {
      const token = getCloudToken();
      if (!token) return { ok: false, code: 'AUTH_REQUIRED' };
      return sbFetch('/rest/v1/rpc/rpc_pk_buy_black_market', {
        method: 'POST',
        body: { p_token: token, p_offer_id: String(offerId || ''), p_free_slots: Number(freeSlots || 0) },
      });
    },
  });

  // Pull global registry markers first (zero-404 auto-discovery), then calibrate global world clock
  pullCloudWorldRegistryIntoLocal()
    .then((ok) => {
      if (ok) cloudState.connected = true;
    })
    .finally(() => {
      initServerWorldClockSync(fetchServerWorldClock);
    });

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      cloudState.online = true;
      pullCloudWorldRegistryIntoLocal().finally(() => {
        initServerWorldClockSync(fetchServerWorldClock);
      });
    });
    window.addEventListener('offline', () => { cloudState.online = false; });
  }
}

export async function rollOrGetInnateTalentCloud(characterUid) {
  const token = getCloudToken();
  if (!token || !characterUid) {
    return { ok: false, code: 'AUTH_REQUIRED', error: 'Chưa có phiên đăng nhập hợp lệ.' };
  }
  try {
    const res = await sbFetch('/rest/v1/rpc/rpc_roll_or_get_innate_talent', {
      method: 'POST',
      body: {
        p_character_uid: String(characterUid),
        p_token: token,
      },
    });
    if (res && res.ok) return res;
    return { ok: false, code: res?.code || 'RPC_FAILED', error: res?.error || 'Không thể quay Thiên Phú từ máy chủ.' };
  } catch (err) {
    return { ok: false, code: err?.code || 'NETWORK_ERROR', isTransient: !!err?.isTransient || !err?.status, error: err?.message || 'Lỗi mạng khi gọi máy chủ Thiên Phú.' };
  }
}

