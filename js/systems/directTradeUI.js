// ============================================================================
// 1-1 ATOMIC PLAYER-TO-PLAYER TRADE SYSTEM & COMPACT 2-COLUMN UI (`directTradeUI.js`)
// (v2.14.0 — Cloud Flush Pre-Sync, True Stackable + UID Matching, Anti-Spam Lock!)
//
// Protocol:
//   1. A clicks "⚖️ Giao Dịch" -> `trade_invite` (validates distance <= 560px).
//   2. B accepts -> creates server `trade_sessions` row (`rpc_trade_create_session`),
//      broadcasts `trade_start` so BOTH screens open the 2-column Trade Window.
//   3. Either side adds/removes tradable items or Linh Thạch -> calls `rpc_trade_update_offer`
//      sending full canonical identifiers `{ slotIndex, itemUid, itemId, name, qty, enhance, isStackable, activeCharSlot }`
//      (NEVER fabricating fake `uid` for stackables!). Auto-unlocks BOTH sides!
//   4. Before `rpc_trade_lock` & `rpc_trade_confirm`, client awaits `flushSaveNow(G)` so freshly
//      looted/crafted/bought items in `activeSlot` are guaranteed persisted in `public.game_saves`.
//   5. Submit mutex (`isSubmitting`) prevents double-click spam; on genuine server error, server
//      auto-unlocks BOTH sides and client renders 1 clear toast with the item name.
// ============================================================================

import { MAX_BAG, ITEM_COLORS } from '../config/items.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { saveNowMilestone, cancelPendingAutoSavesAfterServerCommit } from '../core/smartSaveManager.js';
import { ensureDeterministicBagUids } from '../core/saveSystem.js';
import { escapeHtml } from '../core/sanitize.js';
import { formatSpiritStones, formatPriceOrReward, validateSingleStoneDenomination, normalizeSingleStoneHaPham, toHaPham } from './currencyStore.js';
import { getActorId, getSocialInteractionTransport, DUEL_INVITE_TIMEOUT_MS } from './playerInteractionSystem.js';
import { canTradeDirectly1v1 } from './tradePermissionMatrix.js';

let _tradeBroadcaster = null;
let _tradeSubmitting = false;

export function setTradeBroadcaster(fn) {
  _tradeBroadcaster = typeof fn === 'function' ? fn : null;
}
function emitTrade(evt, payload) {
  return _tradeBroadcaster ? _tradeBroadcaster(evt, payload) : false;
}
function safeToast(msg, type = 'info', dur = 3000) {
  if (typeof document !== 'undefined') showToast(msg, type, dur);
}
function normId(id) {
  return String(id || '').trim().toLowerCase();
}
function getItemQty(it) {
  return Math.max(1, Math.floor(Number(it?.qty ?? it?.stack ?? it?.count ?? 1) || 1));
}
function isItemStackable(it) {
  if (!it) return false;
  if (typeof it.isStackable === 'boolean') return it.isStackable;
  if (it.uid) return false;
  if (it.slot) return false;
  if (Number(it.enh || it.enhance || 0) > 0) return false;
  return (
    it.stack != null || it.qty != null || it.count != null
    || ['pill', 'herb', 'recipe', 'pill_recipe', 'material', 'stone', 'consumable', 'mat', 'seed', 'fish', 'dish', 'manual'].includes(String(it.k || it.type || ''))
  );
}
function getActiveCharSlot(G) {
  const s = Number(G?.activeSlot ?? G?.activeSlotIndex ?? 0);
  return Number.isInteger(s) && s >= 0 && s <= 2 ? s : 0;
}

export async function flushSaveNow(G, reason = 'trade_pre_sync', opts = {}) {
  if (!G || !G.P) return { ok: true, skipped: true };
  if (Array.isArray(G.P.bag)) ensureDeterministicBagUids(G.P.bag);
  if (!G.user || G.user.isGuest) return { ok: true, skipped: true };
  const flushOpts = { force: true, forceImmediate: true, ...(opts || {}) };
  if (typeof G.flushSaveNow === 'function') {
    try {
      const r = await G.flushSaveNow(reason, flushOpts);
      if (r && typeof r === 'object') return r;
      return r ? { ok: true } : { ok: false, code: 'SAVE_FAILED', error: 'Không thể đồng bộ Bối Bao lên máy chủ.' };
    } catch (err) {
      return { ok: false, code: 'SAVE_ERROR', error: String(err?.message || err || 'Lỗi lưu dữ liệu.') };
    }
  }
  try {
    const res = await saveNowMilestone(G, reason, flushOpts);
    if (res && res.ok) return res;
    if (res && res.code === 'AUTH_REQUIRED' && !G.user?.id) return { ok: true, skipped: true };
    return {
      ok: false,
      code: res?.code || 'SAVE_FAILED',
      error: res?.error || 'Không thể đồng bộ Bối Bao lên máy chủ trước khi giao dịch. Vui lòng thử lại!',
    };
  } catch (err) {
    return { ok: false, code: 'SAVE_ERROR', error: String(err?.message || err || 'Lỗi kết nối khi lưu Bối Bao.') };
  }
}

export function isItemTradable(it) {
  return canTradeDirectly1v1(it).ok;
}

export function getTradableBagItems(P) {
  if (!P || !Array.isArray(P.bag)) return [];
  ensureDeterministicBagUids(P.bag);
  return P.bag.map((it, idx) => ({ it, idx })).filter(({ it }) => isItemTradable(it));
}

function getMySide(session, selfId) {
  if (!session || !selfId) return null;
  if (normId(session.user_a) === normId(selfId)) return 'a';
  if (normId(session.user_b) === normId(selfId)) return 'b';
  return null;
}

export function buildCanonicalTradeItem(it, slotIndex, activeCharSlot = 0, qtyOverride = null) {
  const realUid = it?.uid ? String(it.uid).trim() : '';
  const itemId = String(it?.itemId || it?.id || '').trim();
  const name = String(it?.name || it?.n || itemId || 'Vật phẩm');
  const enh = Math.max(0, Math.floor(Number(it?.enhance ?? it?.enh ?? 0) || 0));
  const stackable = isItemStackable(it);
  const availQty = getItemQty(it);
  const qty = qtyOverride != null
    ? Math.max(1, Math.min(availQty, Math.floor(Number(qtyOverride) || 1)))
    : availQty;
  return {
    slotIndex: Number.isInteger(slotIndex) ? slotIndex : -1,
    itemUid: realUid,
    uid: realUid, // Keep empty string for stackables — NEVER synthesize fake uid!
    itemId,
    id: itemId,
    name,
    n: name,
    t: Number(it?.t) || 0,
    enhance: enh,
    enh,
    qty,
    isStackable: stackable,
    activeCharSlot,
    _selKey: realUid ? `u:${realUid}` : `s:${slotIndex}:${itemId}:${enh}`,
    raw: it,
  };
}

export function sendTradeInvite(G, rp, nowMs = Date.now()) {
  if (!G || !G.P || !rp) return { ok: false, error: 'Mục tiêu không hợp lệ.' };
  const selfId = getActorId(G);
  if (normId(selfId) === normId(rp.id)) return { ok: false, code: 'SELF_TARGET', error: 'Không thể tự giao dịch với mình.' };
  if (G.activeDuel) return { ok: false, code: 'IN_DUEL', error: 'Không thể giao dịch khi đang Tỉ Thí!' };
  if (G.activeTrade && G.activeTrade.status === 'open') {
    return { ok: false, code: 'IN_TRADE', error: 'Bạn đang trong một phiên Giao Dịch khác!' };
  }
  const dist = Math.hypot((rp.x || 0) - G.P.x, (rp.y || 0) - G.P.y);
  if (dist > 560) {
    G.say?.(`⚖️ Hãy đứng gần ${rp.name} hơn (≤ 560px) để Giao Dịch!`, 3.0);
    return { ok: false, code: 'TOO_FAR', error: 'Quá xa để giao dịch.' };
  }
  emitTrade('trade_invite', {
    fromId: selfId,
    fromName: G.P.name,
    fromSlot: getActiveCharSlot(G),
    toId: rp.id,
    expiresAt: nowMs + DUEL_INVITE_TIMEOUT_MS,
  });
  G.say?.(`⚖️ Đã gửi lời mời Giao Dịch 1-1 tới ${rp.name} (chờ 15s)...`, 3.5);
  return { ok: true };
}

export async function acceptTradeInvite(G, payload) {
  if (!G || !G.P || !payload) return { ok: false };
  const selfId = getActorId(G);
  const mySlot = getActiveCharSlot(G);
  const partnerSlot = Number.isInteger(Number(payload.fromSlot)) ? Number(payload.fromSlot) : null;
  const transport = getSocialInteractionTransport();
  let session = null;

  if (transport && typeof transport.tradeCreateSession === 'function') {
    try {
      const res = await transport.tradeCreateSession(payload.fromId, mySlot, partnerSlot);
      if (res && res.ok && res.session) session = res.session;
    } catch { /* fallback local session */ }
  }
  if (!session) {
    session = {
      trade_id: `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      user_a: String(payload.fromId),
      user_b: selfId,
      name_a: String(payload.fromName || 'Tu Sĩ'),
      name_b: String(G.P.name || 'Tu Sĩ'),
      slot_a: partnerSlot ?? 0,
      slot_b: mySlot,
      offer_a_items: [],
      offer_a_gold: 0,
      offer_b_items: [],
      offer_b_gold: 0,
      locked_a: false,
      locked_b: false,
      confirmed_a: false,
      confirmed_b: false,
      status: 'open',
    };
  }
  G.activeTrade = session;
  _tradeSubmitting = false;
  emitTrade('trade_start', {
    fromId: selfId,
    fromName: G.P.name,
    toId: payload.fromId,
    session,
  });
  openTradeWindow(G);
  return { ok: true, session };
}

export function declineTradeInvite(G, payload) {
  if (!G || !payload) return;
  emitTrade('trade_cancel', {
    fromId: getActorId(G),
    fromName: G.P?.name || 'Tu Sĩ',
    toId: payload.fromId,
    reason: 'declined',
  });
}

export async function updateMyTradeOffer(G, items, gold) {
  const s = G?.activeTrade;
  if (!s || s.status !== 'open') return { ok: false, error: 'Phiên giao dịch đã đóng.' };
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return { ok: false, code: 'FORBIDDEN', error: 'Không thuộc phiên giao dịch.' };

  const activeCharSlot = getActiveCharSlot(G);
  const normGold = normalizeSingleStoneHaPham(Math.max(0, Math.min(Number(G.P?.gold || 0), Math.floor(Number(gold) || 0))));
  const chkSingle = validateSingleStoneDenomination(normGold);
  if (!chkSingle.ok) {
    safeToast(`⚠ ${chkSingle.error}`, 'error');
    return { ok: false, error: chkSingle.error };
  }
  const safeGold = normGold;
  const safeItems = (Array.isArray(items) ? items : []).slice(0, 8).map((it) => {
    const realUid = String(it.itemUid ?? it.uid ?? '').trim();
    const itemId = String(it.itemId ?? it.id ?? '').trim();
    const name = String(it.name || it.n || itemId || 'Vật phẩm');
    const enh = Math.max(0, Math.floor(Number(it.enhance ?? it.enh ?? 0) || 0));
    const stackable = typeof it.isStackable === 'boolean' ? it.isStackable : isItemStackable(it.raw || it);
    return {
      slotIndex: Number.isInteger(it.slotIndex) ? it.slotIndex : -1,
      itemUid: realUid,
      uid: realUid,
      itemId,
      id: itemId,
      name,
      n: name,
      t: Number(it.t) || 0,
      enhance: enh,
      enh,
      qty: Math.max(1, Math.floor(Number(it.qty ?? it.stack ?? it.count ?? 1))),
      isStackable: stackable,
      activeCharSlot,
      _selKey: it._selKey || (realUid ? `u:${realUid}` : `s:${it.slotIndex ?? -1}:${itemId}:${enh}`),
      raw: it.raw || it,
    };
  });

  const rpcPayload = safeItems.map(({ raw, _selKey, ...rest }) => rest);
  const transport = getSocialInteractionTransport();
  const isUuidSession = /^[0-9a-f-]{36}$/i.test(String(s.trade_id));
  if (isUuidSession && transport && typeof transport.tradeUpdateOffer === 'function') {
    const saved = await flushSaveNow(G, 'trade_offer_sync', { force: true });
    if (saved && !saved.ok && !saved.skipped) {
      return { ok: false, code: saved.code || 'SAVE_FAILED', error: saved.error || 'Chưa đồng bộ được Bối Bao lên máy chủ. Vui lòng thử lại!' };
    }
  }
  let updated = null;
  if (transport && typeof transport.tradeUpdateOffer === 'function' && isUuidSession) {
    try {
      const res = await transport.tradeUpdateOffer(s.trade_id, rpcPayload, safeGold, activeCharSlot);
      if (res && res.ok === false) return res;
      if (res && res.ok && res.session) updated = res.session;
    } catch { /* fallback local mirror */ }
  }

  if (!updated) {
    updated = {
      ...s,
      [side === 'a' ? 'offer_a_items' : 'offer_b_items']: safeItems,
      [side === 'a' ? 'offer_a_gold' : 'offer_b_gold']: safeGold,
      // ANTI-SCAM HARD LAW: ANY offer edit immediately UNLOCKS & UNCONFIRMS BOTH sides!
      locked_a: false,
      locked_b: false,
      confirmed_a: false,
      confirmed_b: false,
    };
  } else {
    // Preserve local raw/selKey metadata for UI rendering if RPC stripped unknown keys
    const sideKey = side === 'a' ? 'offer_a_items' : 'offer_b_items';
    if (Array.isArray(updated[sideKey])) {
      updated[sideKey] = updated[sideKey].map((srvItem, idx) => ({
        ...srvItem,
        _selKey: safeItems[idx]?._selKey || srvItem._selKey,
        raw: safeItems[idx]?.raw || srvItem.raw,
      }));
    }
  }
  G.activeTrade = updated;
  const partnerId = side === 'a' ? updated.user_b : updated.user_a;
  emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: updated });
  if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
    openTradeWindow(G);
  }
  return { ok: true, session: updated };
}

export async function toggleMyTradeLock(G, locked) {
  const s = G?.activeTrade;
  if (!s || s.status !== 'open') return { ok: false, error: 'Phiên giao dịch đã đóng.' };
  if (_tradeSubmitting) return { ok: false, code: 'IN_FLIGHT', error: 'Đang xử lý, vui lòng chờ...' };
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return { ok: false, code: 'FORBIDDEN' };

  _tradeSubmitting = true;
  try {
    const activeCharSlot = getActiveCharSlot(G);
    const isUuidSession = /^[0-9a-f-]{36}$/i.test(String(s.trade_id));
    // Flush latest activeSlot bag & Linh Thạch to Supabase BEFORE locking — NEVER ignore save failure!
    if (locked && isUuidSession) {
      const saved = await flushSaveNow(G, 'trade_lock_sync', { force: true });
      if (saved && !saved.ok && !saved.skipped) {
        return { ok: false, code: saved.code || 'SAVE_FAILED', error: saved.error || 'Chưa lưu được Bối Bao lên máy chủ, không thể Khóa Giao Dịch!' };
      }
    }

    const transport = getSocialInteractionTransport();
    let updated = null;
    if (transport && typeof transport.tradeLock === 'function' && isUuidSession) {
      try {
        const res = await transport.tradeLock(s.trade_id, !!locked, activeCharSlot);
        if (res && res.ok === false) return res;
        if (res && res.ok && res.session) updated = res.session;
      } catch { /* local fallback */ }
    }

    if (!updated) {
      updated = {
        ...s,
        [side === 'a' ? 'locked_a' : 'locked_b']: !!locked,
        confirmed_a: locked ? s.confirmed_a : false,
        confirmed_b: locked ? s.confirmed_b : false,
      };
    }
    G.activeTrade = updated;
    const partnerId = side === 'a' ? updated.user_b : updated.user_a;
    emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: updated });
    if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
      openTradeWindow(G);
    }
    return { ok: true, session: updated };
  } finally {
    _tradeSubmitting = false;
  }
}

/**
 * Pure local atomic swap verifier (100% parity with SQL `migration_017` `rpc_trade_confirm`!):
 * - Matches equipment by real `uid`, and stackable/non-uid items by `itemId`/`id` + `enh`/`slotIndex`.
 * - Deducts exact `qty`, merges stackables cleanly on receiver side, guarantees `sumBefore === sumAfter`.
 */
export function applyAtomicTradeSwapToPair(playerA, playerB, session) {
  const goldA = Math.max(0, Math.floor(Number(playerA.gold) || 0));
  const goldB = Math.max(0, Math.floor(Number(playerB.gold) || 0));
  const offerGoldA = Math.max(0, Math.floor(Number(session.offer_a_gold) || 0));
  const offerGoldB = Math.max(0, Math.floor(Number(session.offer_b_gold) || 0));
  if (goldA < offerGoldA) return { ok: false, code: 'INSUFFICIENT_GOLD_A', error: 'Bên A không đủ Linh Thạch!' };
  if (goldB < offerGoldB) return { ok: false, code: 'INSUFFICIENT_GOLD_B', error: 'Bên B không đủ Linh Thạch!' };

  const extract = (bag, offers) => {
    const rem = (bag || []).map((x) => (x ? { ...x } : null)).filter(Boolean);
    const taken = [];
    for (const req of (offers || [])) {
      const reqUid = String(req.itemUid ?? req.uid ?? '').trim();
      const reqItemId = String(req.itemId ?? req.id ?? '').trim();
      const reqName = String(req.name || req.n || reqItemId || 'Vật phẩm');
      const reqEnh = req.enhance != null ? Number(req.enhance) : (req.enh != null ? Number(req.enh) : -1);
      const reqQty = Math.max(1, Math.floor(Number(req.qty ?? req.stack ?? req.count ?? 1)));
      const hasExactUid = reqUid !== '' && rem.some((it) => String(it.uid || '') === reqUid);

      let need = reqQty;
      let matchedAny = false;
      for (let i = 0; i < rem.length && need > 0;) {
        const it = rem[i];
        const itUid = String(it.uid || '').trim();
        const itId = String(it.id || it.itemId || '').trim();
        const itEnh = Number(it.enh ?? it.enhance ?? 0);
        const matches = hasExactUid
          ? (itUid === reqUid)
          : (itId === reqItemId && (reqEnh < 0 || itEnh === reqEnh));
        if (!matches) { i++; continue; }
        if (!isItemTradable(it)) {
          return { ok: false, code: 'ITEM_BOUND', itemName: reqName, error: `Vật phẩm [${reqName}] không thể giao dịch!` };
        }
        matchedAny = true;
        const st = getItemQty(it);
        const take = Math.min(st, need);
        need -= take;
        const piece = { ...it };
        if (st > take) {
          it.stack = st - take;
          if (it.qty != null) it.qty = st - take;
          if (it.count != null) it.count = st - take;
          piece.stack = take;
          if (piece.qty != null) piece.qty = take;
          if (piece.count != null) piece.count = take;
          i++;
        } else {
          rem.splice(i, 1);
        }
        taken.push(piece);
      }

      if (!matchedAny) {
        return { ok: false, code: 'ITEM_NOT_FOUND', itemName: reqName, error: `Vật phẩm [${reqName}] không còn tồn tại trong Bối Bao!` };
      }
      if (need > 0) {
        return { ok: false, code: 'INSUFFICIENT_ITEM_QTY', itemName: reqName, error: `Vật phẩm [${reqName}] không đủ số lượng trong Bối Bao!` };
      }
    }
    return { ok: true, rem, taken };
  };

  const mergeInto = (bag, incoming) => {
    const out = bag.map((x) => ({ ...x }));
    for (const inc of incoming) {
      const canStack = isItemStackable(inc);
      const incQty = getItemQty(inc);
      if (canStack) {
        const idx = out.findIndex((c) =>
          isItemStackable(c)
          && String(c.id || c.itemId || '') === String(inc.id || inc.itemId || '')
          && String(c.n || c.name || '') === String(inc.n || inc.name || '')
          && Number(c.t || 0) === Number(inc.t || 0));
        if (idx >= 0) {
          const curQty = getItemQty(out[idx]);
          out[idx].stack = curQty + incQty;
          if (out[idx].qty != null) out[idx].qty = curQty + incQty;
          if (out[idx].count != null) out[idx].count = curQty + incQty;
          continue;
        }
      }
      out.push({ ...inc });
    }
    return out;
  };

  const exA = extract(playerA.bag, session.offer_a_items);
  if (!exA.ok) return exA;
  const exB = extract(playerB.bag, session.offer_b_items);
  if (!exB.ok) return exB;

  const newBagA = mergeInto(exA.rem, exB.taken);
  const newBagB = mergeInto(exB.rem, exA.taken);
  if (newBagA.length > MAX_BAG) return { ok: false, code: 'BAG_FULL_A', error: 'Bối Bao bên A đã đầy!' };
  if (newBagB.length > MAX_BAG) return { ok: false, code: 'BAG_FULL_B', error: 'Bối Bao bên B đã đầy!' };

  playerA.gold = goldA - offerGoldA + offerGoldB;
  playerB.gold = goldB - offerGoldB + offerGoldA;
  playerA.bag = newBagA;
  playerB.bag = newBagB;
  return { ok: true, goldA: playerA.gold, goldB: playerB.gold, bagA: newBagA, bagB: newBagB };
}

export async function confirmMyTrade(G) {
  const s = G?.activeTrade;
  if (!s || s.status !== 'open') return { ok: false, error: 'Phiên giao dịch đã đóng.' };
  if (_tradeSubmitting) return { ok: false, code: 'IN_FLIGHT', error: 'Đang xác nhận giao dịch, vui lòng chờ...' };
  if (!s.locked_a || !s.locked_b) {
    return { ok: false, code: 'BOTH_MUST_LOCK', error: 'Cả hai bên phải bấm Khóa Giao Dịch trước khi Xác Nhận!' };
  }
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return { ok: false, code: 'FORBIDDEN' };
  const partnerId = side === 'a' ? s.user_b : s.user_a;

  _tradeSubmitting = true;
  if (typeof document !== 'undefined') {
    const btn = document.getElementById('tradeConfirmBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang xác nhận...'; }
  }

  try {
    const activeCharSlot = getActiveCharSlot(G);
    const isUuidSession = /^[0-9a-f-]{36}$/i.test(String(s.trade_id));
    if (isUuidSession) {
      // Mandatory flush BEFORE rpc_trade_confirm — abort cleanly if DB save failed!
      const saved = await flushSaveNow(G, 'trade_confirm_sync', { force: true });
      if (saved && !saved.ok && !saved.skipped) {
        return { ok: false, code: saved.code || 'SAVE_FAILED', error: saved.error || 'Đồng bộ Bối Bao lên máy chủ thất bại. Vui lòng thử lại!' };
      }
    }

    const transport = getSocialInteractionTransport();
    if (transport && typeof transport.tradeConfirm === 'function' && isUuidSession) {
      try {
        const res = await transport.tradeConfirm(s.trade_id, activeCharSlot);
        if (res && res.ok === false) {
          // Server auto-unlocked both sides on validation failure -> sync immediately & stop cleanly!
          if (res.session) {
            G.activeTrade = res.session;
            emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: res.session });
          } else {
            G.activeTrade = { ...s, locked_a: false, locked_b: false, confirmed_a: false, confirmed_b: false };
            emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: G.activeTrade });
          }
          if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
            openTradeWindow(G);
          }
          return res;
        }
        if (res && res.ok) {
          G.activeTrade = res.session;
          if (res.completed) {
            applyCompletedTradeToLocalPlayer(G, side, res);
            emitTrade('trade_completed', { fromId: selfId, toId: partnerId, result: res });
            return { ok: true, completed: true, session: res.session };
          }
          emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: res.session });
          if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
            openTradeWindow(G);
          }
          return { ok: true, completed: false, waiting_partner: true, session: res.session };
        }
      } catch (err) {
        if (err?.status !== 404) return { ok: false, error: `Lỗi giao dịch: ${err?.message || err}` };
      }
    }

    // Deterministic local mirror when testing without live DB session
    const updated = {
      ...s,
      [side === 'a' ? 'confirmed_a' : 'confirmed_b']: true,
    };
    if (updated.confirmed_a && updated.confirmed_b) {
      updated.status = 'completed';
      applyLocalSingleSideDelta(G, side, updated);
      G.activeTrade = null;
      emitTrade('trade_completed', { fromId: selfId, toId: partnerId, session: updated });
      if (typeof document !== 'undefined') closeAllPages(G);
      audio.playLevelUp?.();
      safeToast('✅ Giao dịch 1-1 hoàn tất thành công!', 'success', 4000);
      G.say?.('✅ Giao dịch 1-1 thành công! Bối Bao và Linh Thạch đã được cập nhật.', 4.0);
      return { ok: true, completed: true, session: updated };
    }
    G.activeTrade = updated;
    emitTrade('trade_state_sync', { fromId: selfId, toId: partnerId, session: updated });
    if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
      openTradeWindow(G);
    }
    return { ok: true, completed: false, waiting_partner: true, session: updated };
  } finally {
    _tradeSubmitting = false;
  }
}

function applyLocalSingleSideDelta(G, side, session) {
  if (!G?.P || !session) return;
  const myOfferGold = Number(side === 'a' ? session.offer_a_gold : session.offer_b_gold) || 0;
  const recvGold = Number(side === 'a' ? session.offer_b_gold : session.offer_a_gold) || 0;
  const myOfferItems = (side === 'a' ? session.offer_a_items : session.offer_b_items) || [];
  const recvItems = (side === 'a' ? session.offer_b_items : session.offer_a_items) || [];

  G.P.gold = Math.max(0, (Number(G.P.gold) || 0) - myOfferGold + recvGold);
  if (Array.isArray(G.P.bag)) {
    for (const req of myOfferItems) {
      const reqUid = String(req.itemUid ?? req.uid ?? '').trim();
      const reqItemId = String(req.itemId ?? req.id ?? '').trim();
      let need = Math.max(1, Number(req.qty ?? req.stack ?? 1));
      for (let i = 0; i < G.P.bag.length && need > 0;) {
        const it = G.P.bag[i];
        const match = reqUid ? String(it?.uid || '') === reqUid : String(it?.id || '') === reqItemId;
        if (!match) { i++; continue; }
        const st = getItemQty(it);
        const take = Math.min(st, need);
        need -= take;
        if (st > take) {
          it.stack = st - take;
          if (it.qty != null) it.qty = st - take;
          i++;
        } else {
          G.P.bag.splice(i, 1);
        }
      }
    }
    for (const rcv of recvItems) {
      const piece = rcv.raw
        ? { ...rcv.raw, stack: rcv.qty || rcv.raw.stack || 1 }
        : { id: rcv.itemId || rcv.id, n: rcv.name || rcv.n, t: rcv.t || 0, enh: rcv.enhance || rcv.enh || 0, stack: rcv.qty || 1 };
      if (isItemStackable(piece)) {
        const exist = G.P.bag.find((b) => isItemStackable(b) && String(b.id) === String(piece.id) && String(b.n) === String(piece.n));
        if (exist) {
          exist.stack = getItemQty(exist) + getItemQty(piece);
          continue;
        }
      }
      if (G.P.bag.length < MAX_BAG) G.P.bag.push(piece);
    }
  }
}

function applyCompletedTradeToLocalPlayer(G, side, res) {
  if (!G?.P || !res) return;
  const newGold = side === 'a' ? (res.gold_a ?? res.myGold) : (res.gold_b ?? res.myGold);
  const newBag = side === 'a' ? (res.bag_a ?? res.myInventory) : (res.bag_b ?? res.myInventory);
  const newRev = side === 'a' ? res.rev_a : res.rev_b;
  if (Number.isFinite(Number(newGold))) G.P.gold = Number(newGold);
  if (Array.isArray(newBag)) G.P.bag = ensureDeterministicBagUids(newBag);

  // Sync active slot in G.accountSlots immediately & cancel any queued pre-trade autosave!
  const activeSlot = getActiveCharSlot(G);
  if (Array.isArray(G.accountSlots) && G.accountSlots[activeSlot]?.P) {
    G.accountSlots[activeSlot].P.gold = G.P.gold;
    G.accountSlots[activeSlot].P.bag = G.P.bag;
  }
  cancelPendingAutoSavesAfterServerCommit(Number.isFinite(Number(newRev)) ? Number(newRev) : null);

  G.activeTrade = null;
  _tradeSubmitting = false;
  if (typeof document !== 'undefined') closeAllPages(G);
  audio.playLevelUp?.();
  safeToast('✅ Giao dịch 1-1 thành công! Đã cập nhật Bối Bao & Linh Thạch.', 'success', 4200);
  G.say?.('✅ Giao dịch 1-1 hoàn tất an toàn trên máy chủ!', 4.2);
}

export async function cancelActiveTrade(G, silent = false) {
  const s = G?.activeTrade;
  if (!s) return;
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  const partnerId = side === 'a' ? s.user_b : s.user_a;
  const transport = getSocialInteractionTransport();
  if (transport && typeof transport.tradeCancel === 'function' && /^[0-9a-f-]{36}$/i.test(String(s.trade_id))) {
    transport.tradeCancel(s.trade_id).catch(() => {});
  }
  G.activeTrade = null;
  _tradeSubmitting = false;
  if (!silent && partnerId) {
    emitTrade('trade_cancel', { fromId: selfId, fromName: G.P?.name || 'Tu Sĩ', toId: partnerId, tradeId: s.trade_id });
  }
  if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
    closeAllPages(G);
  }
  if (!silent) G.say?.('⚖️ Đã hủy phiên Giao Dịch.', 2.8);
}

export function handleIncomingTradeEvent(G, evt, payload, openInvitePromptFn) {
  if (!G || !payload) return;
  const selfId = getActorId(G);
  if (payload.toId && normId(payload.toId) !== normId(selfId)) return;

  if (evt === 'trade_invite') {
    if (typeof openInvitePromptFn === 'function') openInvitePromptFn(G, payload);
  } else if (evt === 'trade_start' && payload.session) {
    G.activeTrade = payload.session;
    _tradeSubmitting = false;
    openTradeWindow(G);
  } else if (evt === 'trade_state_sync' && payload.session) {
    if (G.activeTrade && String(G.activeTrade.trade_id) === String(payload.session.trade_id)) {
      const incoming = payload.session;
      const mySide = getMySide(G.activeTrade, selfId);
      const isUuid = /^[0-9a-f-]{36}$/i.test(String(incoming.trade_id));
      if (!isUuid && mySide) {
        // Merge partner's side cleanly so simultaneous offer edits NEVER wipe out local player's offer!
        const pSide = mySide === 'a' ? 'b' : 'a';
        const pOfferChanged = JSON.stringify(G.activeTrade[`offer_${pSide}_items`]) !== JSON.stringify(incoming[`offer_${pSide}_items`])
          || Number(G.activeTrade[`offer_${pSide}_gold`]) !== Number(incoming[`offer_${pSide}_gold`]);
        G.activeTrade = {
          ...G.activeTrade,
          [`offer_${pSide}_items`]: incoming[`offer_${pSide}_items`] || [],
          [`offer_${pSide}_gold`]: Number(incoming[`offer_${pSide}_gold`]) || 0,
          [`locked_${pSide}`]: Boolean(incoming[`locked_${pSide}`]),
          [`confirmed_${pSide}`]: Boolean(incoming[`confirmed_${pSide}`]),
          ...(pOfferChanged ? { locked_a: false, locked_b: false, confirmed_a: false, confirmed_b: false } : {}),
        };
      } else {
        G.activeTrade = incoming;
      }
      if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
        openTradeWindow(G);
      }
    }
  } else if (evt === 'trade_completed') {
    const s = payload.result?.session || payload.session;
    if (!s) return;
    const side = getMySide(s, selfId);
    if (!side) return;
    if (payload.result && (payload.result.bag_a || payload.result.bag_b)) {
      applyCompletedTradeToLocalPlayer(G, side, payload.result);
    } else if (G.activeTrade && String(G.activeTrade.trade_id) === String(s.trade_id)) {
      applyLocalSingleSideDelta(G, side, s);
      G.activeTrade = null;
      _tradeSubmitting = false;
      if (typeof document !== 'undefined') closeAllPages(G);
      audio.playLevelUp?.();
      safeToast('✅ Giao dịch 1-1 hoàn tất!', 'success', 4000);
      G.say?.('✅ Giao dịch 1-1 hoàn tất thành công!', 4.0);
    }
  } else if (evt === 'trade_cancel') {
    if (G.activeTrade) {
      G.activeTrade = null;
      _tradeSubmitting = false;
      if (typeof document !== 'undefined' && document.querySelector('[data-page-id="tradeWindow"]')) {
        closeAllPages(G);
      }
      G.say?.(`⚖️ ${payload.fromName || 'Đối phương'} đã hủy phiên Giao Dịch.`, 3.5);
    } else if (payload.reason === 'declined') {
      G.say?.(`⚖️ ${payload.fromName || 'Đối phương'} đã từ chối lời mời Giao Dịch.`, 3.2);
    }
  }
}

// ============================================================================
// 2-COLUMN COMPACT TRADE WINDOW (PC 1280x720 & MOBILE 800x360 ZERO OVERFLOW)
// ============================================================================
export function openTradeWindow(G) {
  const s = G?.activeTrade;
  if (!G || !G.P || !s || typeof document === 'undefined') return;
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return;

  const isMob = isMobilePopupViewport();
  const activeCharSlot = getActiveCharSlot(G);
  const myItems = (side === 'a' ? s.offer_a_items : s.offer_b_items) || [];
  const myGold = Number(side === 'a' ? s.offer_a_gold : s.offer_b_gold) || 0;
  const myLocked = Boolean(side === 'a' ? s.locked_a : s.locked_b);
  const myConfirmed = Boolean(side === 'a' ? s.confirmed_a : s.confirmed_b);

  const partnerName = side === 'a' ? s.name_b : s.name_a;
  const partnerItems = (side === 'a' ? s.offer_b_items : s.offer_a_items) || [];
  const partnerGold = Number(side === 'a' ? s.offer_b_gold : s.offer_a_gold) || 0;
  const partnerLocked = Boolean(side === 'a' ? s.locked_b : s.locked_a);
  const partnerConfirmed = Boolean(side === 'a' ? s.confirmed_b : s.confirmed_a);

  const bothLocked = myLocked && partnerLocked;
  const tradable = getTradableBagItems(G.P);

  const renderOfferChips = (arr, removable) => arr.length
    ? arr.map((it, idx) => {
        const col = ITEM_COLORS[it.t || 0] || '#3B1E06';
        const enh = Number(it.enhance ?? it.enh ?? 0);
        const qty = Number(it.qty ?? it.stack ?? 1);
        return `<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:4px;background:#FFFDF4;border:1px solid ${col};font-size:10.5px;font-weight:700;color:${col}">
          ${escapeHtml(it.name || it.n || 'Đồ')}${enh ? ` +${enh}` : ''}${qty > 1 ? ` ×${qty}` : ''}
          ${removable ? `<button type="button" data-tr-rm="${idx}" style="background:none;border:none;color:#991B1B;font-weight:900;cursor:pointer;padding:0 2px">✕</button>` : ''}
        </span>`;
      }).join('')
    : '<span style="font-size:10.5px;color:#5C4626">Chưa đặt vật phẩm nào</span>';

  const bagPickerHtml = tradable.slice(0, isMob ? 6 : 12).map(({ it, idx }) => {
    const selKey = it.uid ? `u:${it.uid}` : `s:${idx}:${it.id}:${Number(it.enh || 0)}`;
    const already = myItems.some((m) =>
      (m._selKey && m._selKey === selKey)
      || (it.uid && String(m.itemUid || m.uid || '') === String(it.uid))
      || (!it.uid && Number(m.slotIndex) === idx && String(m.itemId || m.id || '') === String(it.id)));
    const col = ITEM_COLORS[it.t || 0] || '#3B1E06';
    const qty = getItemQty(it);
    return `<button type="button" data-tr-add="${idx}" ${already || myItems.length >= 8 ? 'disabled' : ''} style="padding:2px 6px;border-radius:4px;border:1px solid ${col};background:${already ? '#E7D9B4' : '#FFFDF4'};color:${col};font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap">
      +${escapeHtml(it.n || it.name || 'Đồ')}${it.enh ? `+${it.enh}` : ''}${qty > 1 ? ` ×${qty}` : ''}
    </button>`;
  }).join('') || '<span style="font-size:10px;color:#5C4626">Không có đồ có thể giao dịch</span>';

  const bodyHtml = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;height:100%;min-height:0">
      <section class="ui-panel mob-no-scroll" style="display:flex;flex-direction:column;gap:5px;padding:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#3B1E06">
          <span>🎒 Của bạn (${escapeHtml(G.P.name)})</span>
          <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${myLocked ? '#146630' : '#786140'};color:#fff">${myLocked ? '🔒 Đã Khóa' : 'Chưa Khóa'}</span>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:11px;color:#3B1E06">
          <b>Linh Thạch:</b>
          <input id="tradeGoldInput" type="number" min="0" value="${myGold >= 100 && myGold % 100 === 0 ? Math.floor(myGold / 100) : myGold}" class="ui-input" style="width:70px;padding:3px 5px;font-size:11px;font-weight:700">
          <select id="tradeGoldUnit" class="ui-select" style="padding:2px 4px;font-size:10.5px">
            <option value="ha" ${!(myGold >= 100 && myGold % 100 === 0) ? 'selected' : ''}>Linh Thạch Hạ Phẩm</option>
            <option value="thuong" ${myGold >= 100 && myGold % 100 === 0 ? 'selected' : ''}>Linh Thạch Thượng Phẩm</option>
          </select>
          <button type="button" id="tradeSetGoldBtn" class="ui-btn ui-btn-xs ui-btn-sec">Đặt</button>
          <span id="tradeGoldPreview" style="font-size:10.5px;font-weight:700;color:#875000">= ${formatPriceOrReward(myGold)}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;min-height:28px;padding:4px;background:#F7ECC5;border:1px solid #C29F52;border-radius:5px">
          ${renderOfferChips(myItems, true)}
        </div>
        <div style="font-size:10px;font-weight:700;color:#4D391F">Thêm từ Bối Bao (có ${formatSpiritStones(G.P.gold || 0)}):</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;overflow:hidden">${bagPickerHtml}</div>
      </section>

      <aside class="ui-panel mob-no-scroll" style="display:flex;flex-direction:column;gap:5px;padding:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#3B1E06">
          <span>⚖️ ${escapeHtml(partnerName)}</span>
          <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${partnerLocked ? '#146630' : '#786140'};color:#fff">${partnerConfirmed ? '✅ Đã Xác Nhận' : partnerLocked ? '🔒 Đã Khóa' : 'Đang chọn...'}</span>
        </div>
        <div style="font-size:11.5px;color:#875000;font-weight:800;background:#FFFDF4;border:1px solid #C29F52;border-radius:5px;padding:4px 7px">
          💎 Linh Thạch nhận: ${formatPriceOrReward(partnerGold)}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;flex:1;align-content:flex-start;padding:5px;background:#F7ECC5;border:1px solid #C29F52;border-radius:5px">
          ${renderOfferChips(partnerItems, false)}
        </div>
        <div style="font-size:10px;color:#7C1D12;font-weight:700;background:#FEF3C7;border:1px solid #B45309;border-radius:4px;padding:3px 6px">
          🛡️ Chống tráo đồ: Đổi đồ/tiền sẽ tự mở khóa cả 2 bên!
        </div>
      </aside>
    </div>
  `;

  const footerBtns = `
    <button type="button" id="tradeLockBtn" class="ui-btn ui-btn-sm ${myLocked ? 'ui-btn-sec' : 'ui-btn-gold'}" ${_tradeSubmitting ? 'disabled' : ''}>${myLocked ? '🔓 Mở Khóa' : '🔒 Khóa Giao Dịch'}</button>
    <button type="button" id="tradeConfirmBtn" class="ui-btn ui-btn-sm ui-btn-jade" ${bothLocked && !myConfirmed && !_tradeSubmitting ? '' : 'disabled'}>${myConfirmed ? '⏳ Chờ Đối Phương...' : '✅ Xác Nhận Trao Đổi'}</button>
    <button type="button" id="tradeCancelBtn" class="ui-btn ui-btn-sm ui-btn-danger">Hủy</button>
  `;

  openPage(G, {
    id: 'tradeWindow',
    icon: '⚖️',
    title: `Giao Dịch 1-1: ${partnerName}`,
    mobileTitle: `Giao Dịch: ${partnerName}`,
    theme: 'parchment',
    pageClass: 'ui-page-compact-trade',
    bodyHtml,
    footerLeftHtml: '',
    footerRightHtml: footerBtns,
    mobileFooterHtml: footerBtns,
    onMount: (pageEl) => {
      const computeTradeInputHaPham = () => {
        const raw = Math.max(0, Math.floor(Number(pageEl.querySelector('#tradeGoldInput')?.value) || 0));
        const unit = pageEl.querySelector('#tradeGoldUnit')?.value || 'ha';
        return Math.max(0, Math.floor(unit === 'thuong' ? toHaPham(raw, 0) : raw));
      };
      const refreshTradePreview = () => {
        const prev = pageEl.querySelector('#tradeGoldPreview');
        if (prev) prev.textContent = `= ${formatPriceOrReward(computeTradeInputHaPham())}`;
      };
      pageEl.querySelector('#tradeGoldInput')?.addEventListener('input', refreshTradePreview);
      pageEl.querySelector('#tradeGoldUnit')?.addEventListener('change', refreshTradePreview);
      pageEl.querySelector('#tradeSetGoldBtn')?.addEventListener('click', async () => {
        const valHaPham = computeTradeInputHaPham();
        const r = await updateMyTradeOffer(G, myItems, valHaPham);
        if (r && !r.ok) showToast(`⚠ ${r.error || 'Không thể đặt Linh Thạch'}`, 'error');
      });
      pageEl.querySelectorAll('[data-tr-add]').forEach((b) => {
        b.addEventListener('click', async () => {
          const bagIdx = Number(b.dataset.trAdd);
          const it = G.P.bag[bagIdx];
          if (!it || !isItemTradable(it)) return;
          const entry = buildCanonicalTradeItem(it, bagIdx, activeCharSlot);
          if (myItems.some((m) => m._selKey === entry._selKey)) return;
          const r = await updateMyTradeOffer(G, [...myItems, entry], myGold);
          if (r && !r.ok) showToast(`⚠ ${r.error || 'Không thể thêm vật phẩm'}`, 'error');
        });
      });
      pageEl.querySelectorAll('[data-tr-rm]').forEach((b) => {
        b.addEventListener('click', async () => {
          const rmIdx = Number(b.dataset.trRm);
          const next = myItems.filter((_, i) => i !== rmIdx);
          const r = await updateMyTradeOffer(G, next, myGold);
          if (r && !r.ok) showToast(`⚠ ${r.error || 'Không thể gỡ vật phẩm'}`, 'error');
        });
      });
      pageEl.querySelector('#tradeLockBtn')?.addEventListener('click', async () => {
        const r = await toggleMyTradeLock(G, !myLocked);
        if (r && !r.ok && r.code !== 'IN_FLIGHT') showToast(`⚠ ${r.error || 'Không thể khóa giao dịch'}`, 'error');
      });
      pageEl.querySelector('#tradeConfirmBtn')?.addEventListener('click', async () => {
        const r = await confirmMyTrade(G);
        if (r && !r.ok && r.code !== 'IN_FLIGHT') showToast(`⚠ ${r.error || 'Giao dịch thất bại'}`, 'error');
      });
      pageEl.querySelector('#tradeCancelBtn')?.addEventListener('click', () => cancelActiveTrade(G, false));
    },
  });
}
