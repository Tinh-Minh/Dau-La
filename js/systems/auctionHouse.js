// Auction House (Đấu Giá Hội) & Pawnshop / Loan System (Tiệm Cầm Đồ & Vay Nợ) — Batch 5
// Periodic rare lots with live NPC bidders, equipment pawning with buyback, loans with due dates & debt penalties.

import { makeItem, makeMaterial, getMarketPrice, addItemToBag, canAddItemToBag, syncFurnaceOwnershipOnReceive, ITEM_COLORS } from '../config/items.js';
import { grantRandomWorldManualDrop } from './manualDropPool.js';
import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { getWorldClockInfo } from './worldClock.js';
import { ensureEconomyState } from './economyEngine.js';
import { spreadRumor } from './rumorEngine.js';
import { audio } from '../core/audio.js';
import { openPage, getCommerceNavTabs, handleCommerceNavTab, showToast } from '../core/uiManager.js';
import { canCreateAuction } from './tradePermissionMatrix.js';
import { addCanonicalGold, formatPriceOrReward, normalizeSingleStoneHaPham, normalizeSingleStonePrice } from './currencyStore.js';

const NPC_BIDDERS = [
  { name: 'Thiếu Gia Diệp Phong', trait: 'Hào Phóng', maxMult: 1.55 },
  { name: 'Lão Thương Gia Chu Hổ', trait: 'Tham Lam', maxMult: 1.32 },
  { name: 'Kiếm Khách Lãnh Nguyệt', trait: 'Kiêu Ngạo', maxMult: 1.48 },
  { name: 'Trưởng Lão Thanh Sơn', trait: 'Điềm Đạm', maxMult: 1.38 },
];

export function ensureAuctionState(P, clock = null) {
  if (!P) return null;
  const ci = getWorldClockInfo(clock);
  if (!P.auctionState || typeof P.auctionState !== 'object') {
    P.auctionState = { day: 0, lots: [] };
  }
  if (!Array.isArray(P.loans)) P.loans = [];
  if (!Array.isArray(P.pawnedItems)) P.pawnedItems = [];

  // Process overdue loans
  for (const loan of P.loans) {
    if (loan.status === 'active' && ci.day > loan.dueDay) {
      loan.status = 'overdue';
      ensureEconomyState(P);
      spreadRumor(
        P,
        `${P.name || 'Tu Sĩ'} quỵt nợ Tụ Bảo Các (${loan.totalDue} Linh Thạch Hạ Phẩm quá hạn ngày ${loan.dueDay}), bị ghi danh truy nã!`,
        'warning',
        { merchant: -25, infamy: 30, wanted: 20 },
        clock
      );
    }
  }

  // Expire unredeemed pawned items
  for (const p of P.pawnedItems) {
    if (p.status === 'pawned' && ci.day > p.dueDay) {
      p.status = 'forfeited';
    }
  }

  // Rotate auction lots once per game day (STRICTLY RARE / PRECIOUS ITEMS ONLY!)
  if (P.auctionState.day !== ci.day || !P.auctionState.lots.length) {
    const t = Math.min(5, Math.max(2, Math.floor((P.lv || 1) / 14) + 2));
    const lot1 = makeItem(t, 'weapon');
    const lot2 = makeItem(Math.min(5, t), 'armor');
    const lot3 = makeItem(Math.min(5, t), 'talisman');
    const now = Date.now();
    const makeLot = (id, item, base, offsetMin = 20) => {
      const norm = normalizeSingleStonePrice(base);
      return {
        id,
        item,
        currency: norm.currency,
        startBid: norm.totalHaPham,
        currentBid: norm.totalHaPham,
        highestBidder: 'Chưa có ai trả giá',
        sellerName: 'Đấu Giá Hội Tụ Bảo Các',
        isPlayerLot: false,
        isPlayerLeading: false,
        roundsLeft: 3,
        endsAtMs: now + offsetMin * 60 * 1000,
        settled: false,
      };
    };
    const playerActiveLots = (P.auctionState.lots || []).filter((l) => l && l.isPlayerLot && !l.settled);
    P.auctionState.day = ci.day;
    P.auctionState.lots = [
      ...playerActiveLots,
      makeLot(`auc_d${ci.day}_1`, lot1, Math.max(120, Math.round(getMarketPrice(lot1) * 0.75)), 25),
      makeLot(`auc_d${ci.day}_2`, lot2, Math.max(100, Math.round(getMarketPrice(lot2) * 0.75)), 20),
      makeLot(`auc_d${ci.day}_3`, lot3, Math.max(110, Math.round(getMarketPrice(lot3) * 0.80)), 18),
    ];
  } else {
    // Backfill endsAtMs & replace any legacy common material lot on existing saves
    const now = Date.now();
    for (const l of P.auctionState.lots) {
      if (!l) continue;
      if (!l.endsAtMs) l.endsAtMs = now + 15 * 60 * 1000;
      if (!l.sellerName) l.sellerName = l.isPlayerLot ? (P.name || 'Tu Sĩ') : 'Đấu Giá Hội Tụ Bảo Các';
      // Snap any legacy mixed auction bid to strict single denomination
      l.startBid = normalizeSingleStoneHaPham(l.startBid);
      l.currentBid = normalizeSingleStoneHaPham(l.currentBid);
      if (!l.currency) l.currency = normalizeSingleStonePrice(l.startBid).currency;
    }
  }
  return P.auctionState;
}

export function createPlayerAuctionLot(G, bagIdx, startBidHaPham = 200) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  if (!Array.isArray(P.bag) || bagIdx < 0 || bagIdx >= P.bag.length) {
    return { ok: false, msg: 'Vật phẩm không còn tồn tại trong Bối Bao.' };
  }
  const it = P.bag[bagIdx];
  const chk = canCreateAuction(it, P);
  if (!chk.ok) {
    return { ok: false, code: chk.code, msg: chk.reason };
  }
  if (it.kind === 'furnace' && it.furnaceId) {
    const holder = findAnyFurnaceHolder(P, it.furnaceId);
    if (holder) {
      return { ok: false, msg: `Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo ra trước khi tạo phiên Đấu Giá.` };
    }
  }
  const st = ensureAuctionState(P, G.worldClock);
  const activePlayerLots = st.lots.filter((l) => l && l.isPlayerLot && !l.settled);
  if (activePlayerLots.length >= 4) {
    return { ok: false, msg: 'Bạn đã tạo tối đa 4 phiên Đấu Giá cùng lúc!' };
  }
  const normBid = normalizeSingleStonePrice(Math.max(50, Math.min(5000000, Math.floor(Number(startBidHaPham) || 200))));
  const baseBid = normBid.totalHaPham;
  P.bag.splice(bagIdx, 1);
  if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(P, it.furnaceId);
  const lot = {
    id: `pauc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    item: it,
    currency: normBid.currency,
    startBid: baseBid,
    currentBid: baseBid,
    highestBidder: 'Chưa có ai trả giá',
    sellerName: P.name || 'Tu Sĩ',
    isPlayerLot: true,
    isPlayerLeading: false,
    roundsLeft: 3,
    endsAtMs: Date.now() + 15 * 60 * 1000,
    settled: false,
  };
  st.lots.unshift(lot);
  audio.playPickup();
  G.autoSave?.();
  return {
    ok: true,
    lot,
    msg: `🏛️ Đã mở phiên Đấu Giá cho [${it.n}] với giá khởi điểm ${formatPriceOrReward(baseBid)}!`,
  };
}

export function collectExpiredPlayerAuction(G, lotId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  const st = ensureAuctionState(P, G.worldClock);
  const lot = st.lots.find((l) => l && l.id === lotId && l.isPlayerLot);
  if (!lot) return { ok: false, msg: 'Không tìm thấy phiên Đấu Giá của bạn.' };
  if (lot.settled) return { ok: false, msg: 'Phiên Đấu Giá này đã tất toán xong.' };

  const expired = Date.now() >= (lot.endsAtMs || 0);
  if (!expired && lot.highestBidder === 'Chưa có ai trả giá') {
    if (!canAddItemToBag(P, lot.item)) {
      return { ok: false, msg: 'Bối Bao đã đầy! Hãy dọn 1 ô trống trước khi hủy phiên Đấu Giá.' };
    }
    addItemToBag(P, lot.item);
    syncFurnaceOwnershipOnReceive(P, lot.item);
    lot.settled = true;
    G.autoSave?.();
    return { ok: true, returned: true, msg: `📦 Đã hủy phiên và hoàn trả [${lot.item.n}] về Bối Bao.` };
  }

  const finalBid = lot.highestBidder === 'Chưa có ai trả giá'
    ? normalizeSingleStoneHaPham(Math.round(lot.startBid * 1.15))
    : normalizeSingleStoneHaPham(lot.currentBid);
  const netPay = normalizeSingleStoneHaPham(Math.max(1, Math.round(finalBid * 0.95)));
  addCanonicalGold(P, netPay, 'auction_player_payout');
  lot.settled = true;
  audio.playPickup();
  G.autoSave?.();
  return {
    ok: true,
    settledGold: netPay,
    msg: `💰 Đã tất toán phiên Đấu Giá [${lot.item.n}], thực nhận ${formatPriceOrReward(netPay)} (đã trừ 5% phí sàn)!`,
  };
}

export function computeAuctionBidStep(lot) {
  const start = normalizeSingleStonePrice(lot?.startBid || 100);
  if (start.currency === 'thuong_pham') {
    const stepTp = Math.max(1, Math.round(start.amount * 0.15));
    return stepTp * 100;
  }
  return Math.max(5, Math.min(20, Math.round(start.amount * 0.15)));
}

export function placeAuctionBid(G, lotId, rng = Math.random) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  const st = ensureAuctionState(P, G.worldClock);
  const lot = st.lots.find((l) => l.id === lotId);
  if (!lot || lot.settled) return { ok: false, msg: 'Vật phẩm đã chốt đấu giá.' };

  const step = computeAuctionBidStep(lot);
  const myBid = normalizeSingleStoneHaPham(lot.currentBid + step);
  if ((P.gold || 0) < myBid) {
    return { ok: false, msg: `Cần ít nhất ${formatPriceOrReward(myBid)} để trả giá!` };
  }
  if (lot.roundsLeft <= 1 && !canAddItemToBag(P, lot.item)) {
    return { ok: false, msg: 'Túi đồ đã đầy (125/125)! Hãy dọn bớt chỗ trước khi chốt đấu giá.' };
  }

  lot.currentBid = myBid;
  lot.highestBidder = P.name || 'Tu Sĩ';
  lot.isPlayerLeading = true;
  lot.roundsLeft = Math.max(0, lot.roundsLeft - 1);

  // NPC counter-bid simulation
  const npc = NPC_BIDDERS[Math.floor(rng() * NPC_BIDDERS.length) % NPC_BIDDERS.length];
  const npcMax = Math.round(lot.startBid * npc.maxMult);
  let npcCountered = false;
  if (lot.roundsLeft > 0 && myBid + step <= npcMax && rng() < 0.60) {
    lot.currentBid = myBid + step;
    lot.highestBidder = `${npc.name} (${npc.trait})`;
    lot.isPlayerLeading = false;
    npcCountered = true;
  }

  if (lot.roundsLeft <= 0 && lot.isPlayerLeading) {
    if (!addItemToBag(P, lot.item)) {
      return { ok: false, msg: 'Túi đồ đã đầy (125/125)! Hãy dọn bớt chỗ trước khi chốt đấu giá.' };
    }
    P.gold -= lot.currentBid;
    lot.settled = true;
    grantRandomWorldManualDrop(G, 'Đấu Giá Tụ Bảo Các', 0.35, rng);
    spreadRumor(P, `${P.name || 'Tu Sĩ'} đã vung ${lot.currentBid} Linh Thạch Hạ Phẩm thắng đấu giá [${lot.item.n}] tại Tụ Bảo Các!`, 'legend', { merchant: 12 }, G.worldClock);
    audio.playPickup();
    G.autoSave();
    return { ok: true, won: true, msg: `🎉 Chúc mừng! Bạn đã thắng đấu giá [${lot.item.n}] với giá ${lot.currentBid} Linh Thạch Hạ Phẩm!` };
  }

  G.autoSave();
  return {
    ok: true,
    won: false,
    npcCountered,
    msg: npcCountered
      ? `⚔️ ${lot.highestBidder} đã tranh giá lên ${lot.currentBid} Linh Thạch Hạ Phẩm! (Còn ${lot.roundsLeft} lượt)`
      : `✓ Bạn đang dẫn đầu với ${lot.currentBid} Linh Thạch Hạ Phẩm! (Bấm tiếp để chốt phiên, còn ${lot.roundsLeft} lượt)`,
  };
}

export function takeLoan(G, principal = 300) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  ensureAuctionState(P, G.worldClock);
  const activeCount = P.loans.filter((l) => l.status === 'active' || l.status === 'overdue').length;
  if (activeCount >= 2) return { ok: false, msg: 'Bạn đang có quá 2 khoản vay chưa trả!' };
  const amt = Math.max(100, Math.min(2000, Math.round(principal)));
  const totalDue = Math.round(amt * 1.15);
  const ci = getWorldClockInfo(G.worldClock);
  const loan = {
    id: `loan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    principal: amt,
    totalDue,
    takenDay: ci.day,
    dueDay: ci.day + 3,
    status: 'active',
  };
  P.loans.unshift(loan);
  P.gold = (P.gold || 0) + amt;
  audio.playPickup();
  G.autoSave();
  return { ok: true, loan, msg: `💰 Đã vay ${amt} Linh Thạch Hạ Phẩm từ Tụ Bảo Các (trả ${totalDue} Linh Thạch Hạ Phẩm trước ngày ${loan.dueDay}).` };
}

export function repayLoan(G, loanId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  ensureAuctionState(P, G.worldClock);
  const loan = P.loans.find((l) => l.id === loanId);
  if (!loan || loan.status === 'paid') return { ok: false, msg: 'Khoản vay không hợp lệ.' };
  if ((P.gold || 0) < loan.totalDue) return { ok: false, msg: `Cần ${loan.totalDue} Linh Thạch Hạ Phẩm để tất toán khoản vay.` };
  P.gold -= loan.totalDue;
  loan.status = 'paid';
  ensureEconomyState(P);
  P.reputation.merchant = Math.min(1000, (P.reputation.merchant || 0) + 10);
  if (P.reputation.wanted > 0) P.reputation.wanted = Math.max(0, P.reputation.wanted - 10);
  audio.playPickup();
  G.autoSave();
  return { ok: true, msg: `✅ Đã trả xong nợ ${loan.totalDue} Linh Thạch Hạ Phẩm! Uy tín Thương Nhân +10.` };
}

export function pawnBagItem(G, bagIdx) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  ensureAuctionState(P, G.worldClock);
  const it = P.bag[bagIdx];
  if (!it) return { ok: false, msg: 'Không tìm thấy vật phẩm.' };
  if (it.kind === 'furnace' && it.isDivineUnique) return { ok: false, msg: 'Không thể cầm cố Đan Lô Cấp Thần!' };
  if (it.kind === 'furnace' && it.furnaceId) {
    const holder = findAnyFurnaceHolder(P, it.furnaceId);
    if (holder) {
      return { ok: false, msg: `🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi cầm cố.` };
    }
  }
  const mRef = getMarketPrice(it) * (it.stack || 1);
  const payout = Math.max(10, Math.round(mRef * 0.60));
  const redeemPrice = Math.max(15, Math.round(mRef * 0.75));
  const ci = getWorldClockInfo(G.worldClock);
  P.bag.splice(bagIdx, 1);
  if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(P, it.furnaceId);
  P.gold = (P.gold || 0) + payout;
  P.pawnedItems.unshift({
    id: `pawn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    item: it,
    payout,
    redeemPrice,
    dueDay: ci.day + 3,
    status: 'pawned',
  });
  audio.playPickup();
  G.autoSave();
  return { ok: true, msg: `🏷️ Đã cầm [${it.n}] nhận ${payout} Linh Thạch Hạ Phẩm (chuộc lại ${redeemPrice} Linh Thạch Hạ Phẩm trước ngày ${ci.day + 3}).` };
}

export function redeemPawnedItem(G, pawnId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  ensureAuctionState(P, G.worldClock);
  const rec = P.pawnedItems.find((p) => p.id === pawnId);
  if (!rec || rec.status !== 'pawned') return { ok: false, msg: 'Vật phẩm đã chuộc hoặc quá hạn.' };
  if ((P.gold || 0) < rec.redeemPrice) return { ok: false, msg: `Cần ${rec.redeemPrice} Linh Thạch Hạ Phẩm để chuộc lại.` };
  if (!addItemToBag(P, rec.item)) return { ok: false, msg: 'Túi đồ đã đầy (125/125)! Hãy dọn bớt chỗ trước khi chuộc đồ.' };
  syncFurnaceOwnershipOnReceive(P, rec.item);
  P.gold -= rec.redeemPrice;
  rec.status = 'redeemed';
  audio.playPickup();
  G.autoSave();
  return { ok: true, msg: `✓ Đã chuộc lại [${rec.item.n}] về Túi đồ!` };
}

export function openAuctionHouseUI(G) {
  if (!G || !G.P || G.D) return;
  if (typeof G.openTradeHub === 'function') return G.openTradeHub('auction');
  import('./tradeHubShell.js').then((m) => m.openTradeHub(G, 'auction')).catch(() => {});
}

export function _legacyOpenAuctionHouseUI(G) {
  if (!G.P || G.D) return;
  const render = () => {
    const P = G.P;
    const st = ensureAuctionState(P, G.worldClock);
    const ci = getWorldClockInfo(G.worldClock);

    const lotsHtml = st.lots.map((l) => {
      const col = ITEM_COLORS[l.item.t || 0] || '#3B3328';
      const step = Math.max(15, Math.round(l.startBid * 0.15));
      const nextBid = l.currentBid + step;
      return `<div class="ui-city-item" style="border-left:3px solid ${col};flex-direction:column;align-items:stretch;gap:5px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div class="ui-city-name" style="color:${col}">${l.item.n}${(l.item.stack || 1) > 1 ? ` ×${l.item.stack}` : ''}</div>
          <b style="color:#9A6300">${l.currentBid.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm</b>
        </div>
        <div class="ui-city-sub">Dẫn đầu: <b>${l.highestBidder}</b> · ${l.settled ? '✅ Đã chốt' : `Còn ${l.roundsLeft} lượt trả giá`}</div>
        <div style="display:flex;justify-content:flex-end">
          <button type="button" data-bid="${l.id}" class="ui-btn ui-btn-xs ${l.settled ? 'ui-btn-sec' : 'ui-btn-gold'}" ${l.settled ? 'disabled' : ''}>🔨 Trả giá ${nextBid.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm</button>
        </div>
      </div>`;
    }).join('');

    const activeLoans = P.loans.filter((l) => l.status !== 'paid');
    const loansHtml = activeLoans.length
      ? activeLoans.map((l) => `<div class="ui-city-item" style="border-left:3px solid ${l.status === 'overdue' ? '#b71c1c' : '#ef6c00'}">
          <div class="ui-city-info">
            <div class="ui-city-name">${l.status === 'overdue' ? '🚨 QUÁ HẠN' : '📜 Khoản vay'} ${l.principal} Linh Thạch Hạ Phẩm → Trả <b>${l.totalDue} Linh Thạch Hạ Phẩm</b></div>
            <div class="ui-city-sub">Hạn trả: Ngày ${l.dueDay} (hiện ngày ${ci.day})</div>
          </div>
          <button type="button" data-repay="${l.id}" class="ui-btn ui-btn-xs ui-btn-jade">Tất toán</button>
        </div>`).join('')
      : '<div class="ui-inspector-empty">Không có khoản nợ nào.</div>';

    const activePawns = P.pawnedItems.filter((p) => p.status === 'pawned');
    const pawnListHtml = activePawns.map((p) => `<div class="ui-city-item" style="border-left:3px solid #78909c">
        <div class="ui-city-info">
          <div class="ui-city-name">${p.item.n}</div>
          <div class="ui-city-sub">Chuộc: <b>${p.redeemPrice} Linh Thạch Hạ Phẩm</b> · Hạn ngày ${p.dueDay}</div>
        </div>
        <button type="button" data-redeem="${p.id}" class="ui-btn ui-btn-xs ui-btn-gold">Chuộc lại</button>
      </div>`).join('');

    const bagPawnHtml = P.bag.map((it, i) => {
      const blocked = it.kind === 'furnace' && it.isDivineUnique;
      return `<div class="ui-city-item">
        <div class="ui-city-info">
          <div class="ui-city-name">${it.n}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
          <div class="ui-city-sub">${blocked ? 'Không thể cầm cố Đan Lô Cấp Thần' : `Cầm nhận ${Math.max(10, Math.round(getMarketPrice(it) * (it.stack || 1) * 0.6))} Linh Thạch Hạ Phẩm`}</div>
        </div>
        <button type="button" data-pawn="${i}" class="ui-btn ui-btn-xs ui-btn-sec" ${blocked ? 'disabled' : ''}>${blocked ? 'Bị khóa' : 'Cầm cố'}</button>
      </div>`;
    }).join('');

    const bodyHtml = `
      <div class="ui-grid-2-eq">
        <section class="ui-panel">
          <div class="ui-panel-title">🏛️ Phiên Đấu Giá Ngày ${ci.day} (${st.lots.length} lô)</div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:6px">
            Các phú gia NPC (<i>Hào Phóng, Tham Lam, Kiêu Ngạo</i>) sẽ tranh giá trực tiếp theo từng lượt!
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${lotsHtml}</div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">🏦 Vay Nợ & Tiệm Cầm Đồ</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">
            <button type="button" data-loan="200" class="ui-btn ui-btn-xs ui-btn-gold">Vay 200 Linh Thạch Hạ Phẩm</button>
            <button type="button" data-loan="500" class="ui-btn ui-btn-xs ui-btn-gold">Vay 500 Linh Thạch Hạ Phẩm</button>
            <button type="button" data-loan="1000" class="ui-btn ui-btn-xs ui-btn-gold">Vay 1000 Linh Thạch Hạ Phẩm</button>
          </div>
          <div style="font-size:11px;color:#524331;margin-bottom:6px">Lãi suất 15%, hạn 3 ngày game. Quá hạn bị trừ Uy Tín & ghi danh Truy Nã!</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">
            ${loansHtml}
            ${pawnListHtml}
            <div style="font-size:12px;font-weight:700;color:#524331;margin-top:6px">Cầm cố nhanh đồ trong túi:</div>
            ${bagPawnHtml || '<div class="ui-inspector-empty">Túi trống.</div>'}
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'commerce_auction',
      icon: '🏛️',
      title: 'Tụ Bảo Các — Đấu Giá Hội & Cầm Đồ',
      subtitle: `Đấu giá tranh vật phẩm hiếm với NPC · Vay nóng & cầm cố trang bị (Linh Thạch: ${(P.gold || 0).toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm)`,
      theme: 'ink',
      tabs: getCommerceNavTabs(G),
      activeTab: 'auction',
      onTab: (tabId) => {
        if (tabId === 'auction') return;
        handleCommerceNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Lô đấu giá làm mới mỗi ngày mới · Cầm đồ giữ 3 ngày game</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.uitab) return;
          audio.playUI();
          let res = null;
          if (b.dataset.bid) res = placeAuctionBid(G, b.dataset.bid);
          else if (b.dataset.loan) res = takeLoan(G, +b.dataset.loan);
          else if (b.dataset.repay) res = repayLoan(G, b.dataset.repay);
          else if (b.dataset.pawn != null) res = pawnBagItem(G, +b.dataset.pawn);
          else if (b.dataset.redeem) res = redeemPawnedItem(G, b.dataset.redeem);
          if (res) {
            showToast(res.msg, res.ok ? 'success' : 'error', 3600);
            G.say(res.msg, 4);
          }
          render();
        };
      },
    });
  };
  render();
}
