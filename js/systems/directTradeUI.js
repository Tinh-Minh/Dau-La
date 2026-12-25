// ============================================================================
// 1-1 ATOMIC PLAYER-TO-PLAYER TRADE SYSTEM & COMPACT 2-COLUMN UI (`tradeUI.js`)
// (v2.9.0 — 2-Signature Lock/Confirm Anti-Scam + Zero Dupe Conservation Law!)
//
// Protocol:
//   1. A clicks "⚖️ Giao Dịch" -> `trade_invite` (validates distance <= 520px).
//   2. B accepts -> creates server `trade_sessions` row (`rpc_trade_create_session`),
//      broadcasts `trade_start` so BOTH screens open the 2-column Trade Window.
//   3. Either side adds/removes tradable items or Linh Thạch -> calls `rpc_trade_update_offer`
//      which AUTO-UNLOCKS BOTH SIDES (`lockedA=false, lockedB=false, confirmedA=false, confirmedB=false`)
//      and broadcasts `trade_state_sync`!
//   4. Both click "🔒 Khóa Giao Dịch" -> ONLY when BOTH are locked does "✅ Xác Nhận Trao Đổi" enable!
//   5. Both click "✅ Xác Nhận Trao Đổi" -> `rpc_trade_confirm` locks both `game_saves` rows in
//      `ORDER BY user_id ASC FOR UPDATE`, swaps items & gold atomically (100% conservation, 0 dupe),
//      writes `trade_logs`, and syncs updated `P.bag` & `P.gold` to both players!
// ============================================================================

import { MAX_BAG, ITEM_COLORS } from '../config/items.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { syncKnownServerRevision } from '../core/smartSaveManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { getActorId, getSocialInteractionTransport, DUEL_INVITE_TIMEOUT_MS } from './playerInteractionSystem.js';

let _tradeBroadcaster = null;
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

export function isItemTradable(it) {
  if (!it) return false;
  if (it.isDivineUnique || it.bound || it.locked || it.equipped) return false;
  return true;
}

export function getTradableBagItems(P) {
  if (!P || !Array.isArray(P.bag)) return [];
  return P.bag.map((it, idx) => ({ it, idx })).filter(({ it }) => isItemTradable(it));
}

function getMySide(session, selfId) {
  if (!session || !selfId) return null;
  if (normId(session.user_a) === normId(selfId)) return 'a';
  if (normId(session.user_b) === normId(selfId)) return 'b';
  return null;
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
    toId: rp.id,
    expiresAt: nowMs + DUEL_INVITE_TIMEOUT_MS,
  });
  G.say?.(`⚖️ Đã gửi lời mời Giao Dịch 1-1 tới ${rp.name} (chờ 15s)...`, 3.5);
  return { ok: true };
}

export async function acceptTradeInvite(G, payload) {
  if (!G || !G.P || !payload) return { ok: false };
  const selfId = getActorId(G);
  const transport = getSocialInteractionTransport();
  let session = null;

  if (transport && typeof transport.tradeCreateSession === 'function') {
    try {
      const res = await transport.tradeCreateSession(payload.fromId);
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

  const safeGold = Math.max(0, Math.min(Number(G.P?.gold || 0), Math.floor(Number(gold) || 0)));
  const safeItems = (Array.isArray(items) ? items : []).slice(0, 8).map((it) => ({
    uid: String(it.uid || it.id),
    id: String(it.id || it.uid),
    n: String(it.n || it.name || 'Vật phẩm'),
    t: Number(it.t) || 0,
    enh: Number(it.enh) || 0,
    qty: Math.max(1, Math.floor(Number(it.qty || it.stack || 1))),
    raw: it.raw || it,
  }));

  const transport = getSocialInteractionTransport();
  let updated = null;
  if (transport && typeof transport.tradeUpdateOffer === 'function' && /^[0-9a-f-]{36}$/i.test(String(s.trade_id))) {
    try {
      const res = await transport.tradeUpdateOffer(s.trade_id, safeItems.map(({ raw, ...rest }) => rest), safeGold);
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
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return { ok: false, code: 'FORBIDDEN' };

  const transport = getSocialInteractionTransport();
  let updated = null;
  if (transport && typeof transport.tradeLock === 'function' && /^[0-9a-f-]{36}$/i.test(String(s.trade_id))) {
    try {
      const res = await transport.tradeLock(s.trade_id, !!locked);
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
}

/**
 * Pure local atomic swap verifier (100% parity with SQL `rpc_trade_confirm` for offline unit tests
 * & client-side inventory apply right after both players confirm!).
 */
export function applyAtomicTradeSwapToPair(playerA, playerB, session) {
  const goldA = Math.max(0, Math.floor(Number(playerA.gold) || 0));
  const goldB = Math.max(0, Math.floor(Number(playerB.gold) || 0));
  const offerGoldA = Math.max(0, Math.floor(Number(session.offer_a_gold) || 0));
  const offerGoldB = Math.max(0, Math.floor(Number(session.offer_b_gold) || 0));
  if (goldA < offerGoldA) return { ok: false, code: 'INSUFFICIENT_GOLD_A', error: 'Bên A không đủ Linh Thạch!' };
  if (goldB < offerGoldB) return { ok: false, code: 'INSUFFICIENT_GOLD_B', error: 'Bên B không đủ Linh Thạch!' };

  const extract = (bag, offers) => {
    const rem = (bag || []).map((x) => ({ ...x }));
    const taken = [];
    for (const req of (offers || [])) {
      const reqId = String(req.uid || req.id || '');
      const reqQty = Math.max(1, Math.floor(Number(req.qty || req.stack || 1)));
      const idx = rem.findIndex((it) => it && (String(it.uid || '') === reqId || String(it.id || '') === reqId));
      if (idx < 0) return { ok: false, code: 'ITEM_NOT_FOUND', error: 'Vật phẩm không còn trong Bối Bao!' };
      const it = rem[idx];
      if (!isItemTradable(it)) return { ok: false, code: 'ITEM_BOUND', error: 'Vật phẩm không thể giao dịch!' };
      const st = Math.max(1, Math.floor(Number(it.stack) || 1));
      if (st < reqQty) return { ok: false, code: 'INSUFFICIENT_ITEM_QTY', error: 'Không đủ số lượng vật phẩm!' };
      if (st > reqQty) {
        it.stack = st - reqQty;
        taken.push({ ...it, stack: reqQty });
      } else {
        rem.splice(idx, 1);
        taken.push(it);
      }
    }
    return { ok: true, rem, taken };
  };

  const exA = extract(playerA.bag, session.offer_a_items);
  if (!exA.ok) return exA;
  const exB = extract(playerB.bag, session.offer_b_items);
  if (!exB.ok) return exB;

  const newBagA = [...exA.rem, ...exB.taken];
  const newBagB = [...exB.rem, ...exA.taken];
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
  if (!s.locked_a || !s.locked_b) {
    return { ok: false, code: 'BOTH_MUST_LOCK', error: 'Cả hai bên phải bấm Khóa Giao Dịch trước khi Xác Nhận!' };
  }
  const selfId = getActorId(G);
  const side = getMySide(s, selfId);
  if (!side) return { ok: false, code: 'FORBIDDEN' };
  const partnerId = side === 'a' ? s.user_b : s.user_a;

  const transport = getSocialInteractionTransport();
  if (transport && typeof transport.tradeConfirm === 'function' && /^[0-9a-f-]{36}$/i.test(String(s.trade_id))) {
    try {
      const res = await transport.tradeConfirm(s.trade_id);
      if (res && res.ok === false) return res;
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
      const reqId = String(req.uid || req.id || '');
      const idx = G.P.bag.findIndex((it) => it && (String(it.uid || '') === reqId || String(it.id || '') === reqId));
      if (idx >= 0) {
        const st = Math.max(1, Number(G.P.bag[idx].stack) || 1);
        const qty = Math.max(1, Number(req.qty || req.stack || 1));
        if (st > qty) G.P.bag[idx].stack = st - qty;
        else G.P.bag.splice(idx, 1);
      }
    }
    for (const rcv of recvItems) {
      if (G.P.bag.length < MAX_BAG) {
        G.P.bag.push(rcv.raw ? { ...rcv.raw, stack: rcv.qty || rcv.raw.stack || 1 } : { id: rcv.id, n: rcv.n, t: rcv.t || 0, stack: rcv.qty || 1 });
      }
    }
  }
}

function applyCompletedTradeToLocalPlayer(G, side, res) {
  if (!G?.P || !res) return;
  const newGold = side === 'a' ? res.gold_a : res.gold_b;
  const newBag = side === 'a' ? res.bag_a : res.bag_b;
  const newRev = side === 'a' ? res.rev_a : res.rev_b;
  if (Number.isFinite(Number(newGold))) G.P.gold = Number(newGold);
  if (Array.isArray(newBag)) G.P.bag = newBag;
  if (Number.isFinite(Number(newRev))) syncKnownServerRevision(Number(newRev));
  G.activeTrade = null;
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
    openTradeWindow(G);
  } else if (evt === 'trade_state_sync' && payload.session) {
    if (G.activeTrade && String(G.activeTrade.trade_id) === String(payload.session.trade_id)) {
      G.activeTrade = payload.session;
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
      if (typeof document !== 'undefined') closeAllPages(G);
      audio.playLevelUp?.();
      safeToast('✅ Giao dịch 1-1 hoàn tất!', 'success', 4000);
      G.say?.('✅ Giao dịch 1-1 hoàn tất thành công!', 4.0);
    }
  } else if (evt === 'trade_cancel') {
    if (G.activeTrade) {
      G.activeTrade = null;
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
        return `<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:4px;background:#FFFDF4;border:1px solid ${col};font-size:10.5px;font-weight:700;color:${col}">
          ${escapeHtml(it.n || it.name || 'Đồ')}${it.enh ? ` +${it.enh}` : ''}${it.qty > 1 ? ` ×${it.qty}` : ''}
          ${removable ? `<button type="button" data-tr-rm="${idx}" style="background:none;border:none;color:#991B1B;font-weight:900;cursor:pointer;padding:0 2px">✕</button>` : ''}
        </span>`;
      }).join('')
    : '<span style="font-size:10.5px;color:#5C4626">Chưa đặt vật phẩm nào</span>';

  const bagPickerHtml = tradable.slice(0, isMob ? 6 : 12).map(({ it, idx }) => {
    const uid = String(it.uid || `${it.id}_${idx}`);
    const already = myItems.some((m) => String(m.uid || m.id) === uid);
    const col = ITEM_COLORS[it.t || 0] || '#3B1E06';
    return `<button type="button" data-tr-add="${idx}" ${already || myItems.length >= 8 ? 'disabled' : ''} style="padding:2px 6px;border-radius:4px;border:1px solid ${col};background:${already ? '#E7D9B4' : '#FFFDF4'};color:${col};font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap">
      +${escapeHtml(it.n || 'Đồ')}${it.enh ? `+${it.enh}` : ''}
    </button>`;
  }).join('') || '<span style="font-size:10px;color:#5C4626">Không có đồ có thể giao dịch</span>';

  const bodyHtml = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;height:100%;min-height:0">
      <section class="ui-panel mob-no-scroll" style="display:flex;flex-direction:column;gap:5px;padding:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#3B1E06">
          <span>🎒 Của bạn (${escapeHtml(G.P.name)})</span>
          <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${myLocked ? '#146630' : '#786140'};color:#fff">${myLocked ? '🔒 Đã Khóa' : 'Chưa Khóa'}</span>
        </div>
        <div style="display:flex;align-items:center;gap:5px;font-size:11px;color:#3B1E06">
          <b>Linh Thạch:</b>
          <input id="tradeGoldInput" type="number" min="0" max="${Math.floor(G.P.gold || 0)}" value="${myGold}" class="ui-input" style="width:96px;padding:3px 6px;font-size:11px;font-weight:700">
          <button type="button" id="tradeSetGoldBtn" class="ui-btn ui-btn-xs ui-btn-sec">Đặt</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;min-height:28px;padding:4px;background:#F7ECC5;border:1px solid #C29F52;border-radius:5px">
          ${renderOfferChips(myItems, true)}
        </div>
        <div style="font-size:10px;font-weight:700;color:#4D391F">Thêm từ Bối Bao (có ${(G.P.gold || 0).toLocaleString('vi-VN')} LT):</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;overflow:hidden">${bagPickerHtml}</div>
      </section>

      <aside class="ui-panel mob-no-scroll" style="display:flex;flex-direction:column;gap:5px;padding:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#3B1E06">
          <span>⚖️ ${escapeHtml(partnerName)}</span>
          <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${partnerLocked ? '#146630' : '#786140'};color:#fff">${partnerConfirmed ? '✅ Đã Xác Nhận' : partnerLocked ? '🔒 Đã Khóa' : 'Đang chọn...'}</span>
        </div>
        <div style="font-size:11.5px;color:#875000;font-weight:800;background:#FFFDF4;border:1px solid #C29F52;border-radius:5px;padding:4px 7px">
          💎 Linh Thạch nhận: ${partnerGold.toLocaleString('vi-VN')} LT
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
    <button type="button" id="tradeLockBtn" class="ui-btn ui-btn-sm ${myLocked ? 'ui-btn-sec' : 'ui-btn-gold'}">${myLocked ? '🔓 Mở Khóa' : '🔒 Khóa Giao Dịch'}</button>
    <button type="button" id="tradeConfirmBtn" class="ui-btn ui-btn-sm ui-btn-jade" ${bothLocked && !myConfirmed ? '' : 'disabled'}>${myConfirmed ? '⏳ Chờ Đối Phương...' : '✅ Xác Nhận Trao Đổi'}</button>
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
    footerRightHtml: footerBtns,
    mobileFooterHtml: footerBtns,
    onMount: (pageEl) => {
      pageEl.querySelector('#tradeSetGoldBtn')?.addEventListener('click', () => {
        const val = Number(pageEl.querySelector('#tradeGoldInput')?.value || 0);
        updateMyTradeOffer(G, myItems, val);
      });
      pageEl.querySelectorAll('[data-tr-add]').forEach((b) => {
        b.addEventListener('click', () => {
          const bagIdx = Number(b.dataset.trAdd);
          const it = G.P.bag[bagIdx];
          if (!it || !isItemTradable(it)) return;
          const uid = String(it.uid || `${it.id}_${bagIdx}`);
          if (myItems.some((m) => String(m.uid || m.id) === uid)) return;
          updateMyTradeOffer(G, [...myItems, { uid, id: it.id, n: it.n, t: it.t || 0, enh: it.enh || 0, qty: it.stack || 1, raw: it }], myGold);
        });
      });
      pageEl.querySelectorAll('[data-tr-rm]').forEach((b) => {
        b.addEventListener('click', () => {
          const rmIdx = Number(b.dataset.trRm);
          const next = myItems.filter((_, i) => i !== rmIdx);
          updateMyTradeOffer(G, next, myGold);
        });
      });
      pageEl.querySelector('#tradeLockBtn')?.addEventListener('click', () => toggleMyTradeLock(G, !myLocked));
      pageEl.querySelector('#tradeConfirmBtn')?.addEventListener('click', async () => {
        const r = await confirmMyTrade(G);
        if (r && !r.ok) showToast(`⚠ ${r.error || 'Giao dịch thất bại'}`, 'error');
      });
      pageEl.querySelector('#tradeCancelBtn')?.addEventListener('click', () => cancelActiveTrade(G, false));
    },
  });
}
