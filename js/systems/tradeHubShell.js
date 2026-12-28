// ============================================================================
// UNIFIED TRADE HUB SHELL (`js/systems/tradeHubShell.js` — v2.16.15)
// Strictly 5 Isolated Exchange Tabs (NO 6th "Giao Dịch" tab! 1-1 Direct Trade
// remains strictly on-map via `playerInteractionUI.js` -> `directTradeUI.js`):
//   1. shop        — 🏮 Tụ Bảo Các (System Mall only)
//   2. market      — ⚖️ Chợ Tự Do (Buy fixed-price listings from OTHER players only)
//   3. stall       — 🏪 Sạp Hàng (My listings, list unbound items, cancel, claim payouts)
//   4. commissions — 📋 Đơn Hàng (Orders to fulfill + own escrowed buy orders)
//   5. auction     — 🏛️ Đấu Giá (Competitive rare-only auctions + create rare auction)
//
// ANTI-TAB-JUMP & ZERO-FLASH ARCHITECTURE:
//   - Single persistent `.ui-page.dtdl-trade-hub` shell with `.dtdl-nav-rail` (left PC / top Mobile)
//   - Monotonic `_activeRenderToken` + `_activeTabId` + `_activeCleanups`
//   - Every async call checks `ctx.isStale()` before mutating DOM -> 0 late-response tab hijacks!
//   - ZERO hidden `switchTab(...)` after actions; preserves scrollTop on same-tab refresh!
// ============================================================================

import {
  TRADE_HUB_TAB_IDS,
  TRADE_HUB_TABS_META,
  canBuyFromSystemMall,
  canListOnStall,
  canCreateAuction,
  canFulfillOrder,
} from './tradePermissionMatrix.js';
import {
  openPage,
  closeAllPages,
  showToast,
  replaceChildrenAtomic,
  captureScrollPositions,
  restoreScrollPositions,
  bumpPageNavToken,
} from '../core/uiManager.js';
import { audio } from '../core/audio.js';
import { escapeHtml } from '../core/sanitize.js';
import {
  getCanonicalCurrencies,
  formatCanonicalCurrency,
  formatSpiritStones,
  formatPriceOrReward,
  normalizeSingleStoneHaPham,
  normalizeSingleStonePrice,
  validateSingleStoneDenomination,
  canAffordSpiritStones,
  spendSpiritStones,
  spendCanonicalGold,
  spendCanonicalKnb,
  addCanonicalGold,
  setCanonicalGold,
  toHaPham,
  SPIRIT_STONE_TOOLTIP,
} from './currencyStore.js';
import {
  MAX_BAG,
  ITEM_COLORS,
  SLOTS,
  RARITY_NAMES,
  WEAPON_TYPES,
  makeItem,
  makeMaterial,
  makeConsumable,
  addItemToBag,
  canAddItemToBag,
  formatItemStats,
  getMarketPrice,
  syncFurnaceOwnershipOnReceive,
} from '../config/items.js';
import { getEquipmentItemIconSrc } from '../render/equipmentSetIcons.js';
import { realmLabel } from '../config/constants.js';
import { DIAMOND_SHOP_PRICES, calcSellPrice } from '../config/balanceConstants.js';
import { recalcStats } from '../entities/player.js';
import { marketService, MARKET_FEE_RATE } from '../services/marketService.js';
import { chatService } from '../services/chatService.js';
import { getRegionalPriceBreakdown, getHotRegionSummary } from './economyEngine.js';
import { getRegionAt } from '../config/worldData.js';
import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import {
  ensureCommissions,
  acceptCommission,
  turnInCommission,
} from './commissionBoard.js';
import {
  ensureAuctionState,
  placeAuctionBid,
  computeAuctionBidStep,
  createPlayerAuctionLot,
  collectExpiredPlayerAuction,
} from './auctionHouse.js';
import { getWorldClockInfo } from './worldClock.js';
import { createStallState, closePlayerStall, isInMarketZone } from './stallSystem.js';

const MAX_STALL_LISTINGS = 12;

// Monotonic anti-race-condition state
let _activeTabId = 'shop';
let _activeRenderToken = 0;
let _activeCleanups = [];

// Per-tab isolated local UI state (never leaks across tabs!)
const _tabState = {
  shop: { filter: 'all', selectedIdx: 0 },
  market: { search: '', slot: 'all', rarity: 'all', setOnly: false, sort: 'default', selectedId: null },
  stall: { selectedBagIdx: -1, priceUnit: 'ha', priceVal: '' },
  commissions: { selectedOrderId: null, newOrderMat: 'enhance_stone', newOrderQty: 5, newOrderReward: 90 },
  auction: { subTab: 'active', selectedLotId: null, selectedBagIdx: -1, startBidVal: '', startBidUnit: 'thuong' },
};

export function normalizeTradeHubTab(rawTabId) {
  const s = String(rawTabId || '').trim().toLowerCase();
  if (TRADE_HUB_TAB_IDS.includes(s)) return s;
  // Legacy callers passing 'direct' / 'direct_trade' / 'giao_dich' redirect cleanly to 'market' (Chợ Tự Do)
  if (s === 'direct' || s === 'direct_trade' || s === 'giao_dich') return 'market';
  return 'market';
}

export function getActiveTradeHubState() {
  return { activeTabId: _activeTabId, activeRenderToken: _activeRenderToken };
}

function runAndClearCleanups() {
  for (const fn of _activeCleanups) {
    try { fn(); } catch { /* ignore */ }
  }
  _activeCleanups = [];
}

function fmtMMSS(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function getTabMeta(tabId) {
  return TRADE_HUB_TABS_META.find((t) => t.id === tabId) || TRADE_HUB_TABS_META[0];
}

// ============================================================================
// SYSTEM MALL CATALOG BUILDER (TAB 1: TỤ BẢO CÁC)
// ============================================================================
function buildSystemMallItems(P) {
  const THUONG = 100;
  const tShop = Math.min(5, Math.max(0, Math.floor(((P.lv || 1) - 1) / 14)));
  // Deterministic session-stable catalog cached by player level/ar/wp so selecting item never reshuffles prices
  const cacheKey = `${P.lv || 1}|${P.ar || 0}|${P.wp || 0}`;
  if (P._mallCatalogCacheKey === cacheKey && Array.isArray(P._mallCatalogCache)) {
    return P._mallCatalogCache;
  }

  const starterGear = [
    makeItem(0, 'weapon', 'sword'),
    makeItem(0, 'armor'),
    makeItem(0, 'helm'),
    makeItem(0, 'boots'),
  ];
  const realmGear = [
    ...WEAPON_TYPES.slice(0, 4).map((wt) => makeItem(Math.max(1, tShop), 'weapon', wt)),
    makeItem(Math.max(1, tShop), 'armor'),
    makeItem(Math.max(1, tShop), 'talisman'),
  ];
  const supremeGear = makeItem(5, 'weapon', 'sword', { setId: 'SET_24' });
  supremeGear.buyPrice = 15000 * THUONG;
  supremeGear.sellPrice = calcSellPrice(supremeGear.buyPrice, 0.30);
  supremeGear.price = supremeGear.sellPrice;

  const list = [
    {
      id: 'mall_pot_quick',
      label: 'Đan Hồi Huyết nhanh (+1 phím H)',
      desc: 'Bổ sung trực tiếp vào bình thuốc hồi nhanh phím H.',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_hp_pill.png',
      color: '#B91C1C',
      cost: 10,
      diamondCost: 0,
      sold: false,
      buy: () => { P.pot = (P.pot || 0) + 1; return true; },
    },
    {
      id: 'mall_hp_pill',
      label: 'Hồi Huyết Đan (Sơ Cấp · 30% Sinh Mệnh) ×1',
      desc: 'Nhận vào Bối Bao · Hồi phục nhanh Sinh Mệnh khi giao tranh.',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_hp_pill.png',
      color: '#146630',
      cost: 12,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeConsumable('hp_pill', 1)),
    },
    {
      id: 'mall_mp_pill',
      label: 'Tụ Khí Đan (Sơ Cấp · 35% Nội Năng) ×1',
      desc: 'Nhận vào Bối Bao · Phục hồi Nội Năng tức thì.',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_mp_pill.png',
      color: '#104B8C',
      cost: 15,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeConsumable('mp_pill', 1)),
    },
    {
      id: 'mall_herb_100',
      label: 'Linh Thảo Trăm Năm ×2',
      desc: 'Dược liệu cơ bản dùng cho Luyện Đan tại Đan Đường.',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_herb_100.png',
      color: '#146630',
      cost: 30,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeMaterial('herb_100', 2)),
    },
    {
      id: 'mall_tuvi_pill',
      label: 'Tụ Linh Đan (+40 Tu Vi)',
      desc: 'Nhận vào Bối Bao · Sử dụng để tăng trực tiếp Tu Vi.',
      cat: 'linh_thach',
      icon: 'assets/sprites/items/misc/cons_tuvi_pill.png',
      color: '#6A1E9C',
      cost: 45,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeConsumable('tuvi_pill', 1)),
    },
    {
      id: 'mall_enhance_stone',
      label: 'Đá Cường Hóa ×5',
      desc: 'Nguyên liệu rèn và cường hóa trang bị +1..+15 tại Lò Rèn (15 Linh Thạch Hạ Phẩm mỗi viên).',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_enhance_stone.png',
      color: '#104B8C',
      cost: 75,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeMaterial('enhance_stone', 5)),
    },
    {
      id: 'mall_xp_scroll',
      label: 'Ngộ Đạo Cổ Quyển (+120 Tu Vi)',
      desc: 'Nhận vào Bối Bao · Lĩnh ngộ cổ điển tăng Tu Vi nhanh.',
      cat: 'linh_thach',
      icon: 'assets/sprites/items/misc/cons_xp_scroll.png',
      color: '#B34700',
      cost: 2 * THUONG,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeConsumable('xp_scroll', 1)),
    },
    {
      id: 'mall_protect_charm',
      label: 'Bùa Bảo Hộ ×1',
      desc: 'Chống tụt cấp khi cường hóa trang bị từ +7 đến +15.',
      cat: 'linh_thach',
      icon: 'assets/sprites/ico_protect_charm.png',
      color: '#875000',
      cost: 4 * THUONG,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeMaterial('protect_charm', 1)),
    },
    {
      id: 'mall_sect_flag',
      label: '🚩 Lá Cờ Chiếm Đất (Lập Sơn Môn)',
      desc: 'Cắm cờ khoanh vùng địa phận Sơn Môn lộ thiên ngoài Đại Lục.',
      cat: 'linh_thach',
      icon: 'assets/sprites/sect_claim_flag.png',
      color: '#A31616',
      cost: 15 * THUONG,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, makeMaterial('sect_claim_flag', 1)),
    },
    {
      id: 'mall_ar_upgrade',
      label: `Cường Hóa Giáp Nền Tảng Cấp ${(P.ar || 0) + 1}`,
      desc: 'Tăng vĩnh viễn chỉ số phòng thủ nền tảng cho nhân vật (Giới hạn cấp 6).',
      cat: 'daily_limit',
      icon: 'assets/sprites/ico_armor.png',
      color: '#146630',
      cost: (3 + (P.ar || 0) * 6) * THUONG,
      diamondCost: 0,
      sold: (P.ar || 0) >= 6,
      buy: () => { P.ar = (P.ar || 0) + 1; recalcStats(P); P._mallCatalogCacheKey = ''; return true; },
    },
    {
      id: 'mall_wp_upgrade',
      label: `Cường Hóa Pháp Khí Nền Tảng Cấp ${(P.wp || 0) + 1}`,
      desc: 'Tăng vĩnh viễn sức mạnh Pháp Khí nền tảng cho nhân vật (Giới hạn cấp 6).',
      cat: 'daily_limit',
      icon: 'assets/sprites/visual_wpn_1.png',
      color: '#B34700',
      cost: (4 + (P.wp || 0) * 8) * THUONG,
      diamondCost: 0,
      sold: (P.wp || 0) >= 6,
      buy: () => { P.wp = (P.wp || 0) + 1; recalcStats(P); P._mallCatalogCacheKey = ''; return true; },
    },
    {
      id: 'mall_trib_charm',
      label: '⚡ Phù Bảo Hộ Lôi Kiếp (Kim Cương)',
      desc: 'Giảm 35% sát thương Lôi Kiếp trong 180 giây khi Độ Thiên Kiếp.',
      cat: 'kim_cuong',
      icon: 'assets/sprites/items/misc/cons_trib_charm.png',
      color: '#0288D1',
      cost: 0,
      diamondCost: DIAMOND_SHOP_PRICES.tribulationCharm,
      sold: false,
      buy: () => {
        if (!P.pillBuffs) P.pillBuffs = {};
        P.pillBuffs.tribResist = { pct: 35, t: 180 };
        return true;
      },
    },
    ...starterGear.map((it, idx) => ({
      id: `mall_starter_${idx}`,
      label: `${it.n} (Tân Thủ)`,
      desc: `${RARITY_NAMES[it.t]} · ${SLOTS[it.s]}`,
      stats: formatItemStats(it),
      cat: 'linh_thach',
      icon: getEquipmentItemIconSrc(it),
      color: ITEM_COLORS[it.t] || '#3B3328',
      cost: normalizeSingleStoneHaPham(it.buyPrice || 60),
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, { ...it, id: `${it.id}_${Date.now().toString(36)}` }),
    })),
    ...realmGear.map((it, idx) => ({
      id: `mall_realm_${idx}`,
      label: it.n,
      desc: `${RARITY_NAMES[it.t]} · ${SLOTS[it.s]} · Tương xứng ${realmLabel(P.lv)}`,
      stats: formatItemStats(it),
      cat: 'daily_limit',
      icon: getEquipmentItemIconSrc(it),
      color: ITEM_COLORS[it.t] || '#875000',
      cost: normalizeSingleStoneHaPham(it.buyPrice || 400),
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, { ...it, id: `${it.id}_${Date.now().toString(36)}` }),
    })),
    {
      id: 'mall_supreme_24',
      label: `👑 ${supremeGear.n} (Siêu Tuyệt Phẩm)`,
      desc: `${RARITY_NAMES[5]} · ${supremeGear.setName}`,
      stats: formatItemStats(supremeGear),
      cat: 'daily_limit',
      icon: getEquipmentItemIconSrc(supremeGear),
      color: ITEM_COLORS[5],
      cost: supremeGear.buyPrice,
      diamondCost: 0,
      sold: false,
      buy: () => addItemToBag(P, { ...supremeGear, id: `${supremeGear.id}_${Date.now().toString(36)}` }),
    },
  ];

  P._mallCatalogCacheKey = cacheKey;
  P._mallCatalogCache = list;
  return list;
}

// ============================================================================
// TAB 1 RENDERER: 🏮 TỤ BẢO CÁC (SYSTEM MALL ONLY)
// ============================================================================
function renderTabShop(G, ctx) {
  const P = G.P;
  const st = _tabState.shop;
  const allItems = buildSystemMallItems(P);
  const filtered = allItems.filter((it) => st.filter === 'all' || it.cat === st.filter);
  if (st.selectedIdx >= filtered.length) st.selectedIdx = 0;
  const sel = filtered[st.selectedIdx] || filtered[0] || null;

  const filtersHtml = [
    ['all', `Tất Cả (${allItems.length})`],
    ['linh_thach', 'Linh Thạch'],
    ['kim_cuong', 'Kim Cương'],
    ['daily_limit', 'Giới Hạn & Cảnh Giới'],
  ].map(([k, lbl]) => `<button type="button" class="ui-subtab ${st.filter === k ? 'active' : ''}" data-shop-filter="${k}">${lbl}</button>`).join('');

  const listHtml = filtered.map((x, idx) => {
    const active = idx === st.selectedIdx;
    const priceTxt = x.sold
      ? 'Đã đạt giới hạn'
      : x.diamondCost > 0
        ? `💎 ${x.diamondCost.toLocaleString('vi-VN')} Kim Cương`
        : formatPriceOrReward(x.cost);
    return `<button type="button" class="ui-mount-card ${active ? 'selected' : ''}" data-shop-sel="${idx}" style="width:100%;text-align:left">
      <img src="${x.icon}" alt="${escapeHtml(x.label)}" style="width:38px;height:38px;object-fit:contain;border-radius:6px;background:#F4E6B5;border:1px solid #B9934C;padding:2px;flex-shrink:0">
      <div style="flex:1;min-width:0">
        <div style="font-size:12.5px;font-weight:800;color:${x.color};line-height:1.25">${escapeHtml(x.label)}</div>
        <div style="font-size:11px;color:#553E24;margin-top:2px">${priceTxt}</div>
      </div>
    </button>`;
  }).join('');

  const selCostTxt = !sel ? '' : (sel.sold
    ? 'Đã đạt giới hạn'
    : sel.diamondCost > 0
      ? `💎 ${sel.diamondCost.toLocaleString('vi-VN')} Kim Cương`
      : formatPriceOrReward(sel.cost));

  const detailHtml = !sel
    ? '<div class="ui-inspector-empty">Chọn một vật phẩm Hệ Thống ở danh sách bên trái để xem chi tiết.</div>'
    : `
      <div class="dtdl-detail-body" style="display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;background:#FFFDF7;border:1.5px solid #C59A46">
          <img src="${sel.icon}" alt="${escapeHtml(sel.label)}" style="width:54px;height:54px;object-fit:contain;border-radius:8px;background:#F4E6B5;border:1px solid #9E7B34;padding:3px;flex-shrink:0">
          <div style="min-width:0;flex:1">
            <div style="font-size:14px;font-weight:900;color:${sel.color};line-height:1.25">${escapeHtml(sel.label)}</div>
            <div style="font-size:11.5px;color:#553E24;margin-top:2px">Nguồn: <b>Gian Hàng Hệ Thống (Tụ Bảo Các)</b></div>
          </div>
        </div>
        <div style="font-size:12px;color:#1D1409;line-height:1.45;padding:7px 9px;background:#FFFDF7;border:1px solid #DFC68E;border-radius:6px">${escapeHtml(sel.desc)}</div>
        ${Array.isArray(sel.stats) && sel.stats.length ? `
          <div class="dtdl-stat-list">
            ${sel.stats.map((line) => `<div class="dtdl-stat-row"><span class="dtdl-stat-lbl">${escapeHtml(line)}</span></div>`).join('')}
          </div>
        ` : ''}
        <div class="dtdl-stat-list">
          <div class="dtdl-stat-row"><span class="dtdl-stat-lbl">Giá niêm yết Hệ Thống</span><span class="dtdl-stat-val" style="color:#875000">${selCostTxt}</span></div>
          <div class="dtdl-stat-row"><span class="dtdl-stat-lbl">Sức chứa Bối Bao</span><span class="dtdl-stat-val">${P.bag.length}/${MAX_BAG} ô</span></div>
        </div>
      </div>
      <div class="dtdl-sticky-footer">
        <button type="button" class="ui-btn ui-btn-gold dtdl-btn-2tier" data-shop-buy="${st.selectedIdx}" style="width:100%" ${sel.sold ? 'disabled' : ''}>
          <span class="dtdl-btn-title">🏮 Mua Ngay Vào Bối Bao</span>
          <span class="dtdl-btn-cost">${selCostTxt}</span>
        </button>
      </div>
    `;

  const html = `
    <div class="dtdl-master-detail">
      <section class="ui-panel dtdl-master-pane">
        <div class="ui-panel-title">
          <span>🏮 Gian Hàng Hệ Thống (${filtered.length})</span>
          <div class="ui-subtabs">${filtersHtml}</div>
        </div>
        <div class="ui-scroll" data-scroll-key="trade_shop_list" style="display:flex;flex-direction:column;gap:6px">${listHtml}</div>
      </section>
      <aside class="ui-panel dtdl-detail-pane">
        <div class="ui-panel-title">🔍 Chi Tiết Mặt Hàng</div>
        ${detailHtml}
      </aside>
    </div>
  `;

  ctx.setContentHtml(html, (contentEl) => {
    contentEl.onclick = (ev) => {
      if (ctx.isStale()) return;
      const b = ev.target.closest('button');
      if (!b) return;
      audio.playUI();
      if (b.dataset.shopFilter) {
        st.filter = b.dataset.shopFilter;
        st.selectedIdx = 0;
        renderTabShop(G, ctx);
        return;
      }
      if (b.dataset.shopSel != null) {
        st.selectedIdx = +b.dataset.shopSel;
        renderTabShop(G, ctx);
        return;
      }
      if (b.dataset.shopBuy != null) {
        const target = filtered[+b.dataset.shopBuy];
        const chk = canBuyFromSystemMall(target);
        if (!chk.ok) { showToast(`⚠ ${chk.reason}`, 'error'); return; }
        if (target.diamondCost > 0) {
          if (getCanonicalCurrencies(P).knb < target.diamondCost) {
            showToast(`⚠ Không đủ ${target.diamondCost.toLocaleString('vi-VN')} Kim Cương!`, 'error');
            return;
          }
          const ok = target.buy();
          if (ok === false) { showToast(`⚠ Bối Bao đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error'); return; }
          spendCanonicalKnb(P, target.diamondCost, 'shop_buy_diamond');
        } else {
          if (!canAffordSpiritStones(P, target.cost)) {
            showToast(`⚠ Cần ${formatPriceOrReward(target.cost)}!`, 'error');
            return;
          }
          const ok = target.buy();
          if (ok === false) { showToast(`⚠ Bối Bao đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error'); return; }
          if (target.cost > 0) spendSpiritStones(P, target.cost, 'shop_buy_spirit_stones');
        }
        audio.playPickup();
        showToast(`✅ Đã mua [${target.label}] vào Bối Bao!`, 'success');
        G.autoSave?.();
        ctx.refreshHeader();
        renderTabShop(G, ctx);
      }
    };
  });
}

// ============================================================================
// TAB 2 RENDERER: ⚖️ CHỢ TỰ DO (OTHER PLAYERS' FIXED-PRICE LISTINGS ONLY!)
// ============================================================================
async function renderTabMarket(G, ctx) {
  const P = G.P;
  const st = _tabState.market;
  const uid = G.user && G.user.id ? G.user.id : '';
  const myName = P.name || (G.user ? G.user.displayName : 'Tu Sĩ');

  const rawListings = await marketService.listListings({ slot: st.slot, search: st.search });
  // STRICT ANTI-RACE GUARD: If user switched tab during async fetch, abort immediately!
  if (ctx.isStale()) return;

  // Strictly show OTHER players' listings (own listings belong exclusively in Tab 3: Sạp Hàng!)
  let listings = (Array.isArray(rawListings) ? rawListings : []).filter((l) => l && (!uid || l.sellerId !== uid));
  if (st.rarity === 'rare_plus') listings = listings.filter((l) => (Number(l.item?.t) || 0) >= 2);
  else if (st.rarity === 'epic_plus') listings = listings.filter((l) => (Number(l.item?.t) || 0) >= 3);
  if (st.setOnly) listings = listings.filter((l) => Boolean(l.item?.setId));
  if (st.sort === 'price_asc') listings = [...listings].sort((a, b) => (a.price || 0) - (b.price || 0));
  else if (st.sort === 'price_desc') listings = [...listings].sort((a, b) => (b.price || 0) - (a.price || 0));

  let sel = listings.find((l) => l.id === st.selectedId) || listings[0] || null;
  st.selectedId = sel ? sel.id : null;

  const listHtml = !listings.length
    ? '<div class="ui-inspector-empty">Chưa có vật phẩm nào của người chơi khác phù hợp bộ lọc hiện tại.<br><span style="font-size:11.5px">Muốn treo bán đồ của bạn? Hãy chuyển sang tab <b>🏪 Sạp Hàng</b>.</span></div>'
    : listings.map((l) => {
        const it = l.item || {};
        const col = ITEM_COLORS[it.t || 0] || '#3B3328';
        const isSel = sel && sel.id === l.id;
        return `<button type="button" class="ui-mount-card ${isSel ? 'selected' : ''}" data-mkt-sel="${escapeHtml(l.id)}" style="width:100%;text-align:left">
          <img src="${getEquipmentItemIconSrc(it)}" alt="${escapeHtml(it.n || 'Vật phẩm')}" style="width:38px;height:38px;object-fit:contain;border-radius:6px;background:#F4E6B5;border:1px solid ${col};padding:2px;flex-shrink:0">
          <div style="flex:1;min-width:0">
            <div style="font-size:12.5px;font-weight:800;color:${col};line-height:1.25">${escapeHtml(it.n || 'Vật phẩm')}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
            <div style="font-size:11px;color:#553E24">Người bán: <b>${escapeHtml(l.sellerName || 'Tu Sĩ')}</b>${it.setName ? ` · Bộ ${escapeHtml(it.setName)}` : ''}</div>
            <div style="font-size:11.5px;font-weight:800;color:#875000;margin-top:2px;font-variant-numeric:tabular-nums">${formatPriceOrReward(l.price)}</div>
          </div>
        </button>`;
      }).join('');

  const detailHtml = !sel
    ? '<div class="ui-inspector-empty">Chọn một tin đăng của người chơi khác ở bên trái để xem chỉ số và mua ngay.</div>'
    : (() => {
        const it = sel.item || {};
        const col = ITEM_COLORS[it.t || 0] || '#3B3328';
        const stats = formatItemStats(it);
        return `
          <div class="dtdl-detail-body" style="display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;background:#FFFDF7;border:1.5px solid ${col}">
              <img src="${getEquipmentItemIconSrc(it)}" alt="${escapeHtml(it.n || '')}" style="width:54px;height:54px;object-fit:contain;border-radius:8px;background:#F4E6B5;border:1px solid ${col};padding:3px;flex-shrink:0">
              <div style="min-width:0;flex:1">
                <div style="font-size:14px;font-weight:900;color:${col}">${escapeHtml(it.n || 'Vật phẩm')}${it.enh ? ` +${it.enh}` : ''}</div>
                <div style="font-size:11.5px;color:#553E24">${RARITY_NAMES[it.t || 0] || 'Phàm Phẩm'} · ${SLOTS[it.s] || 'Vật phẩm'} · Người bán: <b>${escapeHtml(sel.sellerName || 'Tu Sĩ')}</b></div>
              </div>
            </div>
            ${stats.length ? `<div class="dtdl-stat-list">${stats.map((ln) => `<div class="dtdl-stat-row"><span class="dtdl-stat-lbl">${escapeHtml(ln)}</span></div>`).join('')}</div>` : ''}
            <div class="dtdl-stat-list">
              <div class="dtdl-stat-row"><span class="dtdl-stat-lbl">Giá mua ngay cố định</span><span class="dtdl-stat-val" style="color:#875000">${formatPriceOrReward(sel.price)}</span></div>
              <div class="dtdl-stat-row"><span class="dtdl-stat-lbl">Giá tham khảo thị trường</span><span class="dtdl-stat-val">${formatPriceOrReward(sel.marketRef || sel.price)}</span></div>
            </div>
          </div>
          <div class="dtdl-sticky-footer">
            <button type="button" class="ui-btn ui-btn-gold dtdl-btn-2tier" data-mkt-buy="${escapeHtml(sel.id)}" style="width:100%">
              <span class="dtdl-btn-title">⚖️ Mua Ngay Vào Bối Bao</span>
              <span class="dtdl-btn-cost">${formatPriceOrReward(sel.price)}</span>
            </button>
          </div>
        `;
      })();

  const html = `
    <div class="dtdl-master-detail">
      <section class="ui-panel dtdl-master-pane">
        <div class="ui-panel-title">
          <span>⚖️ Hàng Người Chơi Khác (${listings.length} tin)</span>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px">
          <input id="thMktSearch" class="ui-input" placeholder="Tìm tên vật phẩm / người bán..." value="${escapeHtml(st.search)}" style="flex:1;min-width:130px">
          <select id="thMktSlot" class="ui-select">
            <option value="all" ${st.slot === 'all' ? 'selected' : ''}>Tất cả loại</option>
            <option value="weapon" ${st.slot === 'weapon' ? 'selected' : ''}>Vũ Khí</option>
            <option value="armor" ${st.slot === 'armor' ? 'selected' : ''}>Áo Giáp</option>
            <option value="consumable" ${st.slot === 'consumable' ? 'selected' : ''}>Đan Dược</option>
            <option value="material" ${st.slot === 'material' ? 'selected' : ''}>Nguyên Liệu</option>
          </select>
          <select id="thMktRarity" class="ui-select">
            <option value="all" ${st.rarity === 'all' ? 'selected' : ''}>Mọi phẩm chất</option>
            <option value="rare_plus" ${st.rarity === 'rare_plus' ? 'selected' : ''}>Huyền Phẩm trở lên</option>
            <option value="epic_plus" ${st.rarity === 'epic_plus' ? 'selected' : ''}>Địa / Thiên / Thần Phẩm</option>
          </select>
          <select id="thMktSort" class="ui-select">
            <option value="default" ${st.sort === 'default' ? 'selected' : ''}>Mới đăng</option>
            <option value="price_asc" ${st.sort === 'price_asc' ? 'selected' : ''}>Giá tăng dần</option>
            <option value="price_desc" ${st.sort === 'price_desc' ? 'selected' : ''}>Giá giảm dần</option>
          </select>
          <button type="button" data-mkt-settoggle="1" class="ui-btn ui-btn-xs ${st.setOnly ? 'ui-btn-gold' : 'ui-btn-sec'}">40 Bộ Trang Bị</button>
          <button type="button" data-mkt-apply="1" class="ui-btn ui-btn-xs ui-btn-gold">Lọc</button>
        </div>
        <div class="ui-scroll" data-scroll-key="trade_market_list" style="display:flex;flex-direction:column;gap:6px">${listHtml}</div>
      </section>
      <aside class="ui-panel dtdl-detail-pane">
        <div class="ui-panel-title">🔍 Chi Tiết &amp; Mua Ngay</div>
        ${detailHtml}
      </aside>
    </div>
  `;

  ctx.setContentHtml(html, (contentEl) => {
    const applyFilters = () => {
      st.search = (contentEl.querySelector('#thMktSearch')?.value || '').trim();
      st.slot = contentEl.querySelector('#thMktSlot')?.value || 'all';
      st.rarity = contentEl.querySelector('#thMktRarity')?.value || 'all';
      st.sort = contentEl.querySelector('#thMktSort')?.value || 'default';
      renderTabMarket(G, ctx);
    };
    contentEl.querySelector('#thMktSlot')?.addEventListener('change', applyFilters);
    contentEl.querySelector('#thMktRarity')?.addEventListener('change', applyFilters);
    contentEl.querySelector('#thMktSort')?.addEventListener('change', applyFilters);
    contentEl.onclick = async (ev) => {
      if (ctx.isStale()) return;
      const b = ev.target.closest('button');
      if (!b) return;
      audio.playUI();
      if (b.dataset.mktApply) { applyFilters(); return; }
      if (b.dataset.mktSettoggle) { st.setOnly = !st.setOnly; renderTabMarket(G, ctx); return; }
      if (b.dataset.mktSel) {
        st.selectedId = b.dataset.mktSel;
        renderTabMarket(G, ctx);
        return;
      }
      if (b.dataset.mktBuy) {
        const target = listings.find((l) => l.id === b.dataset.mktBuy);
        if (!target) return;
        if (!canAddItemToBag(P, target.item)) {
          showToast(`⚠ Bối Bao đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error', 3400);
          return;
        }
        b.disabled = true;
        const res = await marketService.buyListing({
          listingId: target.id,
          buyerId: uid,
          buyerName: myName,
          buyerGold: getCanonicalCurrencies(P).linhThach,
        });
        if (ctx.isStale()) return;
        if (!res.ok) {
          showToast(`⚠ ${res.error}`, 'error', 3500);
          b.disabled = false;
          return;
        }
        if (res.serverGold != null) setCanonicalGold(P, Number(res.serverGold), 'market_buy_server');
        else spendCanonicalGold(P, res.price, 'market_buy');
        if (!addItemToBag(P, res.item)) P.bag.push(res.item);
        syncFurnaceOwnershipOnReceive(P, res.item);
        showToast(`✅ Đã mua [${res.item.n}] giá ${formatSpiritStones(res.price)}!`, 'success', 3600);
        audio.playPickup();
        G.saveNowMilestone?.('market_trade') || G.autoSave?.();
        ctx.refreshHeader();
        // STAY ON CHỢ TỰ DO — NEVER hidden switchTab!
        renderTabMarket(G, ctx);
      }
    };
  });
}

// ============================================================================
// TAB 3 RENDERER: 🏪 SẠP HÀNG (MY LISTINGS, TREO BÁN, GỠ HÀNG & NHẬN LINH THẠCH)
// ============================================================================
async function renderTabStall(G, ctx) {
  const P = G.P;
  const st = _tabState.stall;
  const uid = G.user && G.user.id ? G.user.id : '';
  const myName = P.name || (G.user ? G.user.displayName : 'Tu Sĩ');

  const [allListings, pendingCount] = await Promise.all([
    marketService.listListings({ slot: 'all', search: '' }),
    marketService.getPendingPayoutCount(uid),
  ]);
  if (ctx.isStale()) return;

  const myListings = (Array.isArray(allListings) ? allListings : []).filter((l) => l && uid && l.sellerId === uid);
  const curReg = getRegionAt(P.x, P.y);
  const curRegionId = curReg ? (curReg.id || 0) : 0;
  const hotInfo = getHotRegionSummary(curRegionId, P, G.worldClock);
  const physStall = G.stall || (G.stall = createStallState());
  const inZone = isInMarketZone(P.x, P.y);

  const bagItems = Array.isArray(P.bag) ? P.bag : [];
  if (st.selectedBagIdx >= bagItems.length) st.selectedBagIdx = -1;
  const selBagItem = st.selectedBagIdx >= 0 ? bagItems[st.selectedBagIdx] : null;
  const selBagCheck = selBagItem ? canListOnStall(selBagItem, P) : null;

  const bagGridHtml = !bagItems.length
    ? '<div class="ui-inspector-empty">Bối Bao đang trống — chưa có vật phẩm nào để treo bán.</div>'
    : bagItems.map((it, idx) => {
        const chk = canListOnStall(it, P);
        const col = ITEM_COLORS[it.t || 0] || '#3B3328';
        const brk = getRegionalPriceBreakdown(it, curRegionId, P, G.worldClock);
        const ref = brk.unit * (it.stack || 1);
        const active = idx === st.selectedBagIdx;
        return `<button type="button" class="ui-mount-card ${active ? 'selected' : ''}" data-stall-bag="${idx}" style="width:100%;text-align:left;${chk.ok ? '' : 'opacity:0.65'}">
          <img src="${getEquipmentItemIconSrc(it)}" alt="${escapeHtml(it.n || '')}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;background:#F4E6B5;border:1px solid ${col};padding:2px;flex-shrink:0">
          <div style="flex:1;min-width:0">
            <div style="font-size:12.5px;font-weight:800;color:${col}">${escapeHtml(it.n || 'Vật phẩm')}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
            <div style="font-size:11px;color:${chk.ok ? '#553E24' : '#A31616'}">${chk.ok ? `Giá vùng tham khảo: ${formatPriceOrReward(ref)}` : `🔒 ${escapeHtml(chk.reason)}`}</div>
          </div>
        </button>`;
      }).join('');

  let listFormHtml = '<div style="font-size:12px;color:#553E24;padding:8px;background:#FFFDF7;border:1px dashed #C59A46;border-radius:6px">Chọn một vật phẩm không khóa ở danh sách trên để đặt giá cố định treo lên Sạp Hàng.</div>';
  if (selBagItem) {
    const brk = getRegionalPriceBreakdown(selBagItem, curRegionId, P, G.worldClock);
    const refSpec = normalizeSingleStonePrice(Math.max(1, brk.unit * (selBagItem.stack || 1)));
    const initUnit = st.priceVal ? st.priceUnit : (refSpec.currency === 'thuong_pham' ? 'thuong' : 'ha');
    const initNum = st.priceVal ? st.priceVal : refSpec.amount;
    const rawNum = Math.max(1, Math.floor(Number(initNum) || 1));
    const unitNorm = initUnit === 'thuong' ? 'thuong_pham' : 'ha_pham';
    const feeUnit = Math.floor(rawNum * MARKET_FEE_RATE);
    const netUnit = Math.max(1, rawNum - feeUnit);
    listFormHtml = `
      <div style="display:flex;flex-direction:column;gap:6px;padding:8px;background:#FFFDF7;border:1.5px solid #C59A46;border-radius:8px">
        <div style="font-size:12.5px;font-weight:800;color:#3B1E06">Đang chọn: ${escapeHtml(selBagItem.n)}${selBagItem.enh ? ` +${selBagItem.enh}` : ''}</div>
        ${!selBagCheck.ok ? `<div class="ui-status-banner ui-status-warn">🔒 ${escapeHtml(selBagCheck.reason)}</div>` : `
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <input id="thStallPriceInp" type="number" min="1" max="5000000" value="${initNum}" class="ui-input" style="width:105px;text-align:right">
            <select id="thStallPriceUnit" class="ui-select">
              <option value="ha" ${initUnit === 'ha' ? 'selected' : ''}>Linh Thạch Hạ Phẩm</option>
              <option value="thuong" ${initUnit === 'thuong' ? 'selected' : ''}>Linh Thạch Thượng Phẩm</option>
            </select>
          </div>
          <div id="thStallFeePreview" style="font-size:11.5px;color:#553E24">
            Giá treo: <b>${formatPriceOrReward(rawNum, unitNorm)}</b> · Phí sàn ${Math.round(MARKET_FEE_RATE * 100)}%: <b>${formatPriceOrReward(feeUnit, unitNorm)}</b> · Thực nhận: <b style="color:#146630">${formatPriceOrReward(netUnit, unitNorm)}</b>
          </div>
          <button type="button" class="ui-btn ui-btn-gold dtdl-btn-2tier" data-stall-list="1" style="width:100%" ${myListings.length >= MAX_STALL_LISTINGS ? 'disabled' : ''}>
            <span class="dtdl-btn-title">🏪 Treo Bán Lên Sạp Hàng (${myListings.length}/${MAX_STALL_LISTINGS})</span>
            <span class="dtdl-btn-cost">Thực nhận sau thuế: ${formatPriceOrReward(netUnit, unitNorm)}</span>
          </button>
        `}
      </div>
    `;
  }

  const myListingsHtml = !myListings.length
    ? '<div class="ui-inspector-empty">Bạn chưa treo món nào trên Sạp Hàng trực tuyến.</div>'
    : myListings.map((l) => {
        const it = l.item || {};
        const col = ITEM_COLORS[it.t || 0] || '#3B3328';
        return `<div class="ui-city-item" style="border-left:3px solid ${col}">
          <div class="ui-city-info">
            <div class="ui-city-name" style="color:${col}">${escapeHtml(it.n || 'Vật phẩm')}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
            <div class="ui-city-sub">Đang treo: <b style="color:#875000">${formatPriceOrReward(l.price)}</b></div>
          </div>
          <button type="button" data-stall-cancel="${escapeHtml(l.id)}" class="ui-btn ui-btn-xs ui-btn-danger">Gỡ Xuống</button>
        </div>`;
      }).join('');

  const html = `
    <div class="ui-grid-2-eq" style="flex:1;min-height:0">
      <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
        <div class="ui-panel-title">
          <span>🎒 Chọn Vật Phẩm Treo Bán (${bagItems.length} món)</span>
          <span style="font-size:11px;color:#553E24">${escapeHtml(hotInfo.regionName)}</span>
        </div>
        <div class="ui-scroll" data-scroll-key="trade_stall_bag" style="display:flex;flex-direction:column;gap:5px;flex:1;min-height:0">${bagGridHtml}</div>
        ${listFormHtml}
      </section>

      <section class="ui-panel" style="display:flex;flex-direction:column;gap:8px">
        <div class="ui-panel-title">
          <span>🏪 Các Món Tôi Đang Treo (${myListings.length}/${MAX_STALL_LISTINGS} ô)</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:#FFFDF7;border:1.5px solid #C59A46">
          <div style="font-size:12px;color:#1D1409"><b>💰 Linh Thạch Đã Bán:</b> ${pendingCount > 0 ? `<b style="color:#146630">${pendingCount} đơn chờ nhận</b>` : 'Chưa có đơn mới'}</div>
          <button type="button" data-stall-claim="1" class="ui-btn ui-btn-xs ${pendingCount > 0 ? 'ui-btn-gold' : 'ui-btn-sec'}">Nhận Ngay (${pendingCount})</button>
        </div>
        <div class="ui-scroll" data-scroll-key="trade_stall_mine" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">${myListingsHtml}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid #DFC68E">
          <span style="font-size:11.5px;color:#553E24">${physStall.active ? `🟢 Sạp Chợ Trời NPC đang mở (${physStall.items.length}/8)` : (inZone ? '🟢 Đang ở Khu Chợ Trời Thiên Thành' : '🟡 Ngoài Khu Chợ Trời')}</span>
          <button type="button" data-stall-phys="1" class="ui-btn ui-btn-xs ui-btn-sec">${physStall.active ? 'Thu Dọn Sạp NPC' : 'Mở Sạp Chợ Trời NPC'}</button>
        </div>
      </section>
    </div>
  `;

  ctx.setContentHtml(html, (contentEl) => {
    const syncFee = () => {
      const inp = contentEl.querySelector('#thStallPriceInp');
      const selU = contentEl.querySelector('#thStallPriceUnit');
      const prev = contentEl.querySelector('#thStallFeePreview');
      if (!inp || !selU || !prev) return;
      st.priceVal = inp.value;
      st.priceUnit = selU.value;
      const raw = Math.max(1, Math.floor(Number(inp.value) || 1));
      const unitNorm = selU.value === 'thuong' ? 'thuong_pham' : 'ha_pham';
      const feeUnit = Math.floor(raw * MARKET_FEE_RATE);
      const netUnit = Math.max(1, raw - feeUnit);
      prev.innerHTML = `Giá treo: <b>${formatPriceOrReward(raw, unitNorm)}</b> · Phí sàn ${Math.round(MARKET_FEE_RATE * 100)}%: <b>${formatPriceOrReward(feeUnit, unitNorm)}</b> · Thực nhận: <b style="color:#146630">${formatPriceOrReward(netUnit, unitNorm)}</b>`;
      const costSpan = contentEl.querySelector('[data-stall-list] .dtdl-btn-cost');
      if (costSpan) costSpan.textContent = `Thực nhận sau thuế: ${formatPriceOrReward(netUnit, unitNorm)}`;
    };
    contentEl.querySelector('#thStallPriceInp')?.addEventListener('input', syncFee);
    contentEl.querySelector('#thStallPriceUnit')?.addEventListener('change', syncFee);

    contentEl.onclick = async (ev) => {
      if (ctx.isStale()) return;
      const b = ev.target.closest('button');
      if (!b) return;
      audio.playUI();
      if (b.dataset.stallBag != null) {
        st.selectedBagIdx = +b.dataset.stallBag;
        st.priceVal = '';
        renderTabStall(G, ctx);
        return;
      }
      if (b.dataset.stallClaim) {
        if (!uid || G.user?.isGuest) { showToast('Vui lòng đăng nhập tài khoản trực tuyến để nhận Linh Thạch từ sàn.', 'info'); return; }
        const res = await marketService.claimPayouts(uid);
        if (ctx.isStale()) return;
        if (res.ok && res.totalGold > 0) {
          addCanonicalGold(P, res.totalGold, 'market_payout');
          showToast(`💰 Đã nhận ${formatSpiritStones(res.totalGold)} từ Sạp Hàng!`, 'success', 4000);
          audio.playPickup();
          G.saveNowMilestone?.('market_trade') || G.autoSave?.();
          ctx.refreshHeader();
        } else {
          showToast('Hiện chưa có khoản Linh Thạch bán hàng nào chờ nhận.', 'info');
        }
        renderTabStall(G, ctx);
        return;
      }
      if (b.dataset.stallCancel) {
        const targetMine = myListings.find((l) => l.id === b.dataset.stallCancel);
        if (targetMine && !canAddItemToBag(P, targetMine.item)) {
          showToast(`⚠ Bối Bao đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error');
          return;
        }
        b.disabled = true;
        const res = await marketService.cancelListing({ listingId: b.dataset.stallCancel, sellerId: uid });
        if (ctx.isStale()) return;
        if (res.ok) {
          if (!addItemToBag(P, res.item)) P.bag.push(res.item);
          syncFurnaceOwnershipOnReceive(P, res.item);
          showToast(`📦 Đã gỡ [${res.item.n}] về Bối Bao.`, 'info');
          G.autoSave?.();
        } else {
          showToast(`⚠ ${res.error || 'Không thể gỡ hàng lúc này.'}`, 'error');
        }
        renderTabStall(G, ctx);
        return;
      }
      if (b.dataset.stallList) {
        if (!selBagItem) return;
        const chk = canListOnStall(selBagItem, P);
        if (!chk.ok) { showToast(`🔒 ${chk.reason}`, 'error', 3600); return; }
        if (selBagItem.kind === 'furnace' && selBagItem.furnaceId) {
          const holder = findAnyFurnaceHolder(P, selBagItem.furnaceId);
          if (holder) { showToast(`🔒 Đan Lô đang được ${holder.name} trang bị!`, 'error', 3600); return; }
        }
        const raw = Math.max(1, Math.floor(Number(contentEl.querySelector('#thStallPriceInp')?.value) || 1));
        const unit = contentEl.querySelector('#thStallPriceUnit')?.value || 'ha';
        const chkDenom = validateSingleStoneDenomination({ currency: unit === 'thuong' ? 'thuong_pham' : 'ha_pham', amount: raw });
        if (!chkDenom.ok) { showToast(`⚠ ${chkDenom.error}`, 'error'); return; }
        const price = normalizeSingleStoneHaPham(chkDenom.totalHaPham);
        b.disabled = true;
        const res = await marketService.createListing({ sellerId: uid, sellerName: myName, item: selBagItem, price });
        if (ctx.isStale()) return;
        if (!res.ok) {
          showToast(`⚠ ${res.error}`, 'error', 3500);
          b.disabled = false;
          return;
        }
        P.bag.splice(st.selectedBagIdx, 1);
        if (selBagItem.kind === 'furnace' && selBagItem.furnaceId) detachFurnaceOwnership(P, selBagItem.furnaceId);
        st.selectedBagIdx = -1;
        st.priceVal = '';
        const priceStr = formatSpiritStones(price);
        chatService.postMessage({
          channel: 'trade',
          senderId: uid,
          sender: myName,
          text: `Đang bán [${selBagItem.n}] giá ${priceStr} tại Sạp Hàng / Chợ Tự Do!`,
          itemCard: { listingId: res.listing.id, itemName: selBagItem.n, tier: selBagItem.t || 0, enh: selBagItem.enh || 0, price, slot: selBagItem.s },
        }).catch(() => {});
        showToast(`🏪 Đã treo [${selBagItem.n}] (${priceStr}) lên Sạp Hàng!`, 'success', 3600);
        G.saveNowMilestone?.('market_trade') || G.autoSave?.();
        // STAY ON SẠP HÀNG — NEVER hidden switchTab!
        renderTabStall(G, ctx);
        return;
      }
      if (b.dataset.stallPhys) {
        if (physStall.active) {
          closePlayerStall(G, true);
          renderTabStall(G, ctx);
        } else {
          if (!physStall.items.length) {
            showToast('Sạp Chợ Trời NPC cần chọn hàng bày tại Khu Chợ Thiên Thành (hoặc dùng Sạp Hàng trực tuyến ở trên).', 'info', 3400);
            return;
          }
          if (!isInMarketZone(P.x, P.y)) {
            P.x = 1140;
            P.y = 380;
          }
          physStall.active = true;
          physStall.x = P.x;
          physStall.y = P.y - 26;
          physStall.spawnTimer = 1.2;
          P.med = false;
          P.mounted = false;
          closeAllPages(G);
          G.say?.(`🏪 Đã dựng sạp "${physStall.name || P.name || 'Sạp Hàng'}" tại Chợ Trời!`, 4);
        }
      }
    };
  });
}

// ============================================================================
// TAB 4 RENDERER: 📋 ĐƠN HÀNG (ORDERS TO FULFILL + OWN ESCROWED BUY ORDERS)
// ============================================================================
function renderTabCommissions(G, ctx) {
  const P = G.P;
  const st = _tabState.commissions;
  const comState = ensureCommissions(P, G.worldClock);
  const ci = getWorldClockInfo(G.worldClock);
  if (!Array.isArray(P.myBuyOrders)) P.myBuyOrders = [];

  const openList = comState.list.filter((c) => c.status === 'open');
  const acceptedList = comState.list.filter((c) => c.status === 'accepted');

  const renderOrderCard = (c) => {
    const chk = canFulfillOrder(c, P.bag);
    const isAcc = c.status === 'accepted';
    return `<div class="ui-city-item" style="border-left:3px solid ${isAcc ? '#104B8C' : '#C59A46'};flex-direction:column;align-items:stretch;gap:5px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div class="ui-city-name">${c.icon} ${escapeHtml(c.title)}</div>
        <b style="color:#875000;font-size:12px;font-variant-numeric:tabular-nums">Thưởng: ${formatPriceOrReward(c.rewardGold)}</b>
      </div>
      <div class="ui-city-sub">${escapeHtml(c.desc)}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#553E24;flex-wrap:wrap;gap:6px">
        <span>Người đặt: <b>${escapeHtml(c.npc)}</b> · Tiền cọc: ${formatPriceOrReward(c.deposit)} · Hạn: Ngày ${c.dueDay}</span>
        <span style="color:${chk.ok ? '#146630' : '#A31616'};font-weight:800">Trong Bối Bao: ${escapeHtml(chk.progress)}</span>
      </div>
      <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">
        ${!isAcc ? `<button type="button" data-ord-acc="${escapeHtml(c.id)}" class="ui-btn ui-btn-xs ui-btn-sec">Nhận Đơn (+${formatPriceOrReward(c.deposit)})</button>` : ''}
        <button type="button" data-ord-turn="${escapeHtml(c.id)}" class="ui-btn ui-btn-xs ${chk.ok ? 'ui-btn-jade' : 'ui-btn-sec'}" ${chk.ok ? '' : 'disabled'}>✓ Giao Hàng Nhận Linh Thạch</button>
      </div>
    </div>`;
  };

  const myOrdersHtml = !P.myBuyOrders.length
    ? '<div style="font-size:11.5px;color:#553E24;padding:6px">Chưa tạo đơn thu mua cá nhân nào.</div>'
    : P.myBuyOrders.map((o) => `<div class="ui-city-item" style="border-left:3px solid #146630">
        <div class="ui-city-info">
          <div class="ui-city-name">Thu mua: ${escapeHtml(o.matLabel)} ×${o.qty}</div>
          <div class="ui-city-sub">Ký quỹ khóa sẵn: <b style="color:#875000">${formatPriceOrReward(o.escrowGold)}</b></div>
        </div>
        <button type="button" data-ord-cancel-my="${escapeHtml(o.id)}" class="ui-btn ui-btn-xs ui-btn-danger">Hủy &amp; Hoàn Tiền</button>
      </div>`).join('');

  const html = `
    <div class="ui-grid-2-eq" style="flex:1;min-height:0">
      <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
        <div class="ui-panel-title">
          <span>📋 Đơn Thu Mua Đang Mở — Ngày ${ci.day} (${openList.length})</span>
          <span style="font-size:11.5px;color:#146630">Đã giao: <b>${comState.completed || 0}</b></span>
        </div>
        <div class="ui-scroll" data-scroll-key="trade_orders_open" style="display:flex;flex-direction:column;gap:7px;flex:1;min-height:0">
          ${openList.length ? openList.map(renderOrderCard).join('') : '<div class="ui-inspector-empty">Đã nhận hết đơn mở hôm nay — sang ngày mới bảng đơn sẽ tự làm mới.</div>'}
        </div>
      </section>

      <section class="ui-panel" style="display:flex;flex-direction:column;gap:8px">
        <div class="ui-panel-title">⏳ Đơn Đang Thực Hiện (${acceptedList.length}) &amp; Đơn Thu Mua Của Tôi</div>
        <div class="ui-scroll" data-scroll-key="trade_orders_mine" style="display:flex;flex-direction:column;gap:7px;flex:1;min-height:0">
          ${acceptedList.length ? acceptedList.map(renderOrderCard).join('') : '<div style="font-size:12px;color:#553E24;padding:4px">Chưa nhận đơn đặt hàng nào ở bảng trái.</div>'}
          <div style="border-top:1.5px dashed #C59A46;padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:6px">
            <div style="font-size:12.5px;font-weight:800;color:#3B1E06">📝 Tạo Đơn Thu Mua Cá Nhân (Khóa Ký Quỹ Linh Thạch)</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
              <select id="thOrdMat" class="ui-select" style="flex:1;min-width:130px">
                <option value="enhance_stone" ${st.newOrderMat === 'enhance_stone' ? 'selected' : ''}>Đá Cường Hóa</option>
                <option value="herb_100" ${st.newOrderMat === 'herb_100' ? 'selected' : ''}>Linh Thảo Trăm Năm</option>
                <option value="herb_1000" ${st.newOrderMat === 'herb_1000' ? 'selected' : ''}>Linh Thảo Ngàn Năm</option>
                <option value="beast_core" ${st.newOrderMat === 'beast_core' ? 'selected' : ''}>Yêu Đan</option>
              </select>
              <input id="thOrdQty" type="number" min="1" max="50" value="${st.newOrderQty}" class="ui-input" style="width:58px;text-align:right" title="Số lượng">
              <input id="thOrdReward" type="number" min="10" max="500000" value="${st.newOrderReward}" class="ui-input" style="width:92px;text-align:right" title="Linh Thạch Hạ Phẩm ký quỹ">
              <button type="button" data-ord-create-my="1" class="ui-btn ui-btn-xs ui-btn-gold">Đăng Đơn</button>
            </div>
            ${myOrdersHtml}
          </div>
        </div>
      </section>
    </div>
  `;

  ctx.setContentHtml(html, (contentEl) => {
    contentEl.onclick = (ev) => {
      if (ctx.isStale()) return;
      const b = ev.target.closest('button');
      if (!b) return;
      audio.playUI();
      if (b.dataset.ordAcc) {
        const res = acceptCommission(G, b.dataset.ordAcc);
        if (!res.ok) showToast(`⚠ ${res.msg}`, 'error');
        else showToast(`📋 Đã nhận đơn [${res.com.title}]!`, 'success');
        ctx.refreshHeader();
        renderTabCommissions(G, ctx);
        return;
      }
      if (b.dataset.ordTurn) {
        const com = comState.list.find((c) => c.id === b.dataset.ordTurn);
        const chk = canFulfillOrder(com, P.bag);
        if (!chk.ok) { showToast(`⚠ ${chk.reason}`, 'error'); return; }
        const res = turnInCommission(G, b.dataset.ordTurn);
        if (!res.ok) showToast(`⚠ ${res.msg}`, 'error');
        else showToast(`✅ Giao hàng thành công! Nhận ${formatSpiritStones(res.pay)}!`, 'success');
        ctx.refreshHeader();
        renderTabCommissions(G, ctx);
        return;
      }
      if (b.dataset.ordCreateMy) {
        const matKey = contentEl.querySelector('#thOrdMat')?.value || 'enhance_stone';
        const qty = Math.max(1, Math.min(50, Math.floor(Number(contentEl.querySelector('#thOrdQty')?.value) || 5)));
        const escrow = Math.max(10, Math.floor(Number(contentEl.querySelector('#thOrdReward')?.value) || 90));
        st.newOrderMat = matKey;
        st.newOrderQty = qty;
        st.newOrderReward = escrow;
        if (!canAffordSpiritStones(P, escrow)) {
          showToast(`⚠ Không đủ ${formatSpiritStones(escrow)} để ký quỹ đơn thu mua!`, 'error');
          return;
        }
        const labels = { enhance_stone: 'Đá Cường Hóa', herb_100: 'Linh Thảo Trăm Năm', herb_1000: 'Linh Thảo Ngàn Năm', beast_core: 'Yêu Đan' };
        spendSpiritStones(P, escrow, 'create_buy_order_escrow');
        P.myBuyOrders.unshift({
          id: `buyord_${Date.now().toString(36)}`,
          matKind: matKey,
          matLabel: labels[matKey] || matKey,
          qty,
          escrowGold: escrow,
          createdAt: Date.now(),
        });
        showToast(`📝 Đã khóa ký quỹ ${formatSpiritStones(escrow)} tạo đơn thu mua ${labels[matKey]} ×${qty}!`, 'success');
        G.autoSave?.();
        ctx.refreshHeader();
        renderTabCommissions(G, ctx);
        return;
      }
      if (b.dataset.ordCancelMy) {
        const idx = P.myBuyOrders.findIndex((o) => o.id === b.dataset.ordCancelMy);
        if (idx >= 0) {
          const [removed] = P.myBuyOrders.splice(idx, 1);
          addCanonicalGold(P, removed.escrowGold, 'cancel_buy_order_refund');
          showToast(`💰 Đã hủy đơn & hoàn lại ${formatSpiritStones(removed.escrowGold)} ký quỹ!`, 'info');
          G.autoSave?.();
          ctx.refreshHeader();
          renderTabCommissions(G, ctx);
        }
      }
    };
  });
}

// ============================================================================
// TAB 5 RENDERER: 🏛️ ĐẤU GIÁ (COMPETITIVE RARE-ONLY AUCTIONS + CREATE LOT)
// ============================================================================
function renderTabAuction(G, ctx) {
  const P = G.P;
  const st = _tabState.auction;
  const aucState = ensureAuctionState(P, G.worldClock);
  const ci = getWorldClockInfo(G.worldClock);

  const subTabsHtml = `
    <div class="ui-subtabs">
      <button type="button" class="ui-subtab ${st.subTab === 'active' ? 'active' : ''}" data-auc-sub="active">🔥 Đang Đấu Giá (${aucState.lots.length})</button>
      <button type="button" class="ui-subtab ${st.subTab === 'create' ? 'active' : ''}" data-auc-sub="create">✨ Đấu Giá Của Tôi &amp; Tạo Phiên</button>
    </div>
  `;

  let innerHtml = '';
  if (st.subTab === 'active') {
    const lotsHtml = aucState.lots.map((l) => {
      const it = l.item || {};
      const col = ITEM_COLORS[it.t || 0] || '#3B3328';
      const step = computeAuctionBidStep(l);
      const nextBid = normalizeSingleStoneHaPham(l.currentBid + step);
      const remMs = Math.max(0, (l.endsAtMs || (Date.now() + 900_000)) - Date.now());
      return `<div class="ui-city-item" style="border-left:3px solid ${col};flex-direction:column;align-items:stretch;gap:6px">
        <div style="display:flex;align-items:center;gap:10px">
          <img src="${getEquipmentItemIconSrc(it)}" alt="${escapeHtml(it.n || '')}" style="width:42px;height:42px;object-fit:contain;border-radius:6px;background:#F4E6B5;border:1px solid ${col};padding:2px;flex-shrink:0">
          <div style="flex:1;min-width:0">
            <div class="ui-city-name" style="color:${col}">${escapeHtml(it.n || 'Bảo Vật Hiếm')}${it.enh ? ` +${it.enh}` : ''}${l.isPlayerLot ? ' <span style="font-size:10.5px;color:#146630">[Phiên Của Bạn]</span>' : ''}</div>
            <div class="ui-city-sub">Dẫn đầu: <b>${escapeHtml(l.highestBidder)}</b> · ${l.settled ? '✅ Đã chốt phiên' : `⏱ Còn <b data-auc-cd="${escapeHtml(l.id)}">${fmtMMSS(remMs)}</b> · ${l.roundsLeft} lượt`}</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:11px;color:#553E24">Giá hiện tại</div>
            <b style="color:#875000;font-size:13px;font-variant-numeric:tabular-nums">${formatPriceOrReward(l.currentBid)}</b>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-size:11px;color:#553E24">Bước giá kế tiếp: <b>+${formatPriceOrReward(step)}</b></span>
          ${l.isPlayerLot
            ? `<button type="button" data-auc-settle="${escapeHtml(l.id)}" class="ui-btn ui-btn-xs ui-btn-jade" ${l.settled ? 'disabled' : ''}>${l.settled ? 'Đã tất toán' : 'Chốt &amp; Nhận Linh Thạch'}</button>`
            : `<button type="button" data-auc-bid="${escapeHtml(l.id)}" class="ui-btn ui-btn-xs ${l.settled ? 'ui-btn-sec' : 'ui-btn-gold'} dtdl-btn-2tier" ${l.settled ? 'disabled' : ''}>
                 <span class="dtdl-btn-title">🔨 Trả Giá Ngay</span>
                 <span class="dtdl-btn-cost">${formatPriceOrReward(nextBid)}</span>
               </button>`}
        </div>
      </div>`;
    }).join('');

    innerHtml = `
      <section class="ui-panel" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:6px">
        <div class="ui-panel-title">
          <span>🏛️ Phiên Đấu Giá Vật Phẩm Quý Hiếm — Ngày ${ci.day}</span>
          ${subTabsHtml}
        </div>
        <div class="ui-scroll" data-scroll-key="trade_auc_active" style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">
          ${lotsHtml || '<div class="ui-inspector-empty">Chưa có phiên đấu giá nào đang diễn ra.</div>'}
        </div>
      </section>
    `;
  } else {
    const bag = Array.isArray(P.bag) ? P.bag : [];
    const bagHtml = !bag.length
      ? '<div class="ui-inspector-empty">Bối Bao đang trống.</div>'
      : bag.map((it, idx) => {
          const chk = canCreateAuction(it, P);
          const col = ITEM_COLORS[it.t || 0] || '#3B3328';
          const active = idx === st.selectedBagIdx;
          return `<button type="button" class="ui-mount-card ${active ? 'selected' : ''}" data-auc-bag="${idx}" style="width:100%;text-align:left;${chk.ok ? '' : 'opacity:0.62'}">
            <img src="${getEquipmentItemIconSrc(it)}" alt="${escapeHtml(it.n || '')}" style="width:36px;height:36px;object-fit:contain;border-radius:6px;background:#F4E6B5;border:1px solid ${col};padding:2px;flex-shrink:0">
            <div style="flex:1;min-width:0">
              <div style="font-size:12.5px;font-weight:800;color:${col}">${escapeHtml(it.n || 'Vật phẩm')}${it.enh ? ` +${it.enh}` : ''}</div>
              <div style="font-size:11px;color:${chk.ok ? '#146630' : '#A31616'}">${chk.ok ? '✓ Đủ chuẩn quý hiếm lên Đấu Giá' : `🔒 ${escapeHtml(chk.reason)}`}</div>
            </div>
          </button>`;
        }).join('');

    const selItem = st.selectedBagIdx >= 0 ? bag[st.selectedBagIdx] : null;
    const selChk = selItem ? canCreateAuction(selItem, P) : null;
    const myLots = aucState.lots.filter((l) => l.isPlayerLot);

    innerHtml = `
      <div class="ui-grid-2-eq" style="flex:1;min-height:0">
        <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
          <div class="ui-panel-title">
            <span>✨ Tạo Phiên Đấu Giá (Chỉ Vật Phẩm Quý Hiếm)</span>
            ${subTabsHtml}
          </div>
          <div class="ui-scroll" data-scroll-key="trade_auc_bag" style="display:flex;flex-direction:column;gap:5px;flex:1;min-height:0">${bagHtml}</div>
        </section>

        <section class="ui-panel" style="display:flex;flex-direction:column;gap:8px">
          <div class="ui-panel-title">🔨 Thiết Lập Giá Khởi Điểm &amp; Phiên Của Tôi (${myLots.length})</div>
          ${!selItem ? '<div style="font-size:12px;color:#553E24;padding:8px;background:#FFFDF7;border:1px dashed #C59A46;border-radius:6px">Chọn một trang bị từ Huyền Phẩm trở lên / thuộc 40 Bộ Trang Bị / Bí Kíp hiếm ở cột trái để mở phiên đấu giá.</div>' : (!selChk.ok ? `<div class="ui-status-banner ui-status-warn">🔒 ${escapeHtml(selChk.reason)}</div>` : `
            <div style="display:flex;flex-direction:column;gap:6px;padding:8px;background:#FFFDF7;border:1.5px solid #C59A46;border-radius:8px">
              <div style="font-size:13px;font-weight:800;color:${ITEM_COLORS[selItem.t || 2]}">${escapeHtml(selItem.n)}${selItem.enh ? ` +${selItem.enh}` : ''}</div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                <input id="thAucStartInp" type="number" min="1" max="5000000" value="${st.startBidVal || Math.max(2, Math.round(getMarketPrice(selItem) / 100))}" class="ui-input" style="width:105px;text-align:right">
                <select id="thAucStartUnit" class="ui-select">
                  <option value="thuong" ${st.startBidUnit === 'thuong' ? 'selected' : ''}>Linh Thạch Thượng Phẩm</option>
                  <option value="ha" ${st.startBidUnit === 'ha' ? 'selected' : ''}>Linh Thạch Hạ Phẩm</option>
                </select>
              </div>
              <button type="button" data-auc-create="1" class="ui-btn ui-btn-gold dtdl-btn-2tier" style="width:100%">
                <span class="dtdl-btn-title">🏛️ Mở Phiên Đấu Giá Ngay</span>
                <span class="dtdl-btn-cost">Thời hạn phiên: 15 phút · Cạnh tranh giá</span>
              </button>
            </div>
          `)}
          <div class="ui-scroll" data-scroll-key="trade_auc_mine" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">
            ${myLots.length ? myLots.map((l) => `<div class="ui-city-item" style="border-left:3px solid #146630">
              <div class="ui-city-info">
                <div class="ui-city-name">${escapeHtml(l.item?.n || 'Vật phẩm')}</div>
                <div class="ui-city-sub">Giá hiện tại: <b>${formatPriceOrReward(l.currentBid)}</b> · ${escapeHtml(l.highestBidder)}</div>
              </div>
              <button type="button" data-auc-settle="${escapeHtml(l.id)}" class="ui-btn ui-btn-xs ui-btn-jade" ${l.settled ? 'disabled' : ''}>${l.settled ? 'Đã xong' : 'Chốt Phiên'}</button>
            </div>`).join('') : '<div style="font-size:12px;color:#553E24">Bạn chưa mở phiên đấu giá nào.</div>'}
          </div>
        </section>
      </div>
    `;
  }

  ctx.setContentHtml(innerHtml, (contentEl) => {
    // Live countdown ticker strictly cleaned up when switching tabs!
    if (st.subTab === 'active' && typeof setInterval === 'function') {
      const iv = setInterval(() => {
        if (ctx.isStale()) { clearInterval(iv); return; }
        for (const l of aucState.lots) {
          const el = contentEl.querySelector(`[data-auc-cd="${l.id}"]`);
          if (el) el.textContent = fmtMMSS(Math.max(0, (l.endsAtMs || Date.now()) - Date.now()));
        }
      }, 1000);
      ctx.registerCleanup(() => clearInterval(iv));
    }

    contentEl.onclick = (ev) => {
      if (ctx.isStale()) return;
      const b = ev.target.closest('button');
      if (!b) return;
      audio.playUI();
      if (b.dataset.aucSub) {
        st.subTab = b.dataset.aucSub;
        renderTabAuction(G, ctx);
        return;
      }
      if (b.dataset.aucBag != null) {
        st.selectedBagIdx = +b.dataset.aucBag;
        st.startBidVal = '';
        renderTabAuction(G, ctx);
        return;
      }
      if (b.dataset.aucBid) {
        const res = placeAuctionBid(G, b.dataset.aucBid);
        showToast(res.msg, res.ok ? 'success' : 'error', 3600);
        ctx.refreshHeader();
        // STAY ON ĐẤU GIÁ — NEVER hidden switchTab!
        renderTabAuction(G, ctx);
        return;
      }
      if (b.dataset.aucCreate) {
        const raw = Math.max(1, Math.floor(Number(contentEl.querySelector('#thAucStartInp')?.value) || 2));
        const unit = contentEl.querySelector('#thAucStartUnit')?.value || 'thuong';
        const startBidHa = unit === 'thuong' ? toHaPham(raw, 0) : raw;
        const res = createPlayerAuctionLot(G, st.selectedBagIdx, startBidHa);
        showToast(res.msg, res.ok ? 'success' : 'error', 3800);
        if (res.ok) {
          st.selectedBagIdx = -1;
          st.startBidVal = '';
        }
        ctx.refreshHeader();
        renderTabAuction(G, ctx);
        return;
      }
      if (b.dataset.aucSettle) {
        const res = collectExpiredPlayerAuction(G, b.dataset.aucSettle);
        showToast(res.msg, res.ok ? 'success' : 'error', 3600);
        ctx.refreshHeader();
        renderTabAuction(G, ctx);
      }
    };
  });
}

// ============================================================================
// MAIN PERSISTENT 5-TAB TRADE HUB ENTRYPOINT (`openTradeHub`)
// ============================================================================
export function openTradeHub(G, requestedTab = 'shop') {
  if (!G || !G.P || G.D) return null;
  const P = G.P;
  const targetTab = normalizeTradeHubTab(requestedTab);

  // Increment monotonic token & kill ALL timers/listeners from previous tab!
  runAndClearCleanups();
  bumpPageNavToken();
  _activeRenderToken += 1;
  _activeTabId = targetTab;
  const myToken = _activeRenderToken;
  const myTab = _activeTabId;
  const meta = getTabMeta(myTab);

  const curMoney = getCanonicalCurrencies(P);

  const railHtml = TRADE_HUB_TABS_META.map((t) => {
    const isAct = t.id === myTab;
    return `<button type="button" class="jx-vtab dtdl-nav-item ${isAct ? 'active' : ''}" data-trade-tab="${t.id}" role="tab" aria-selected="${isAct ? 'true' : 'false'}">
      <span class="vt-ico">${t.icon}</span>
      <span class="vt-lbl">${t.label}</span>
    </button>`;
  }).join('');

  const backdrop = typeof document !== 'undefined' ? document.getElementById('uiPageBackdrop') : null;
  const existingHub = backdrop && !backdrop.hidden ? backdrop.querySelector('[data-trade-hub="1"]') : null;

  const updateHeaderAndRail = (hubEl) => {
    if (!hubEl) return;
    hubEl.dataset.tradeActive = myTab;
    const titleEl = hubEl.querySelector('.jx-inv-title');
    if (titleEl) titleEl.textContent = `⚖️ Trung Tâm Giao Thương — ${meta.label}`;
    const ruleEl = hubEl.querySelector('[data-trade-rule]');
    if (ruleEl) ruleEl.textContent = `${meta.icon} ${meta.label}: ${meta.tagline}`;
    const m = getCanonicalCurrencies(P);
    const gEl = hubEl.querySelector('[data-ui-gold]');
    if (gEl) gEl.textContent = formatSpiritStones(m.totalHaPham);
    const cEl = hubEl.querySelector('[data-hub-crystal]');
    if (cEl) cEl.textContent = `${formatCanonicalCurrency(m.knb, false)} Kim Cương`;
    hubEl.querySelectorAll('[data-trade-tab]').forEach((btn) => {
      const act = btn.dataset.tradeTab === myTab;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    });
  };

  const makeCtx = (hubEl) => ({
    token: myToken,
    tabId: myTab,
    isStale: () => myToken !== _activeRenderToken || myTab !== _activeTabId || !hubEl.isConnected,
    registerCleanup: (fn) => { if (typeof fn === 'function') _activeCleanups.push(fn); },
    refreshHeader: () => updateHeaderAndRail(hubEl),
    setContentHtml: (innerHtml, bindFn) => {
      if (myToken !== _activeRenderToken || myTab !== _activeTabId) return;
      const bodySlot = hubEl.querySelector('[data-trade-body]');
      if (!bodySlot) return;
      const sameTabRedraw = bodySlot.dataset.renderedTab === myTab;
      const savedScrolls = sameTabRedraw ? captureScrollPositions(bodySlot) : null;
      bodySlot.onclick = null;
      replaceChildrenAtomic(bodySlot, innerHtml);
      bodySlot.dataset.renderedTab = myTab;
      if (savedScrolls) restoreScrollPositions(bodySlot, savedScrolls);
      if (typeof bindFn === 'function') bindFn(bodySlot);
    },
  });

  const dispatchTabRenderer = (hubEl) => {
    const ctx = makeCtx(hubEl);
    if (myTab === 'shop') renderTabShop(G, ctx);
    else if (myTab === 'market') renderTabMarket(G, ctx);
    else if (myTab === 'stall') renderTabStall(G, ctx);
    else if (myTab === 'commissions') renderTabCommissions(G, ctx);
    else if (myTab === 'auction') renderTabAuction(G, ctx);
  };

  const bindShellEvents = (hubEl) => {
    if (!hubEl || hubEl._tradeDelegationBound) return;
    hubEl._tradeDelegationBound = true;
    hubEl.addEventListener('click', (ev) => {
      const gRef = hubEl._tradeG;
      if (!gRef) return;
      const closeBtn = ev.target.closest('[data-hub-close]');
      if (closeBtn) {
        ev.stopPropagation();
        audio.playUI();
        runAndClearCleanups();
        closeAllPages(gRef);
        return;
      }
      const tabBtn = ev.target.closest('[data-trade-tab]');
      if (tabBtn) {
        ev.stopPropagation();
        audio.playUI();
        const nextTab = tabBtn.dataset.tradeTab;
        if (nextTab === _activeTabId) return;
        openTradeHub(gRef, nextTab);
      }
    }, true);
  };

  if (existingHub) {
    existingHub._tradeG = G;
    updateHeaderAndRail(existingHub);
    bindShellEvents(existingHub);
    dispatchTabRenderer(existingHub);
    return existingHub;
  }

  const shellHtml = `
    <div class="jx-hub-root jx-inv-root dtdl-trade-hub" data-trade-hub="1" data-trade-active="${myTab}">
      <header class="jx-inv-header jx-hub-header dtdl-modal-header">
        <div class="jx-inv-title-wrap">
          <span class="jx-inv-title">⚖️ Trung Tâm Giao Thương — ${escapeHtml(meta.label)}</span>
        </div>
        <div class="jx-inv-currencies dtdl-currency-ribbon">
          <span class="jx-curr-pill dtdl-currency-pill" title="${SPIRIT_STONE_TOOLTIP}">🪙 <span data-ui-gold="1">${formatSpiritStones(curMoney.totalHaPham)}</span></span>
          <span class="jx-curr-pill dtdl-currency-pill" title="Kim Cương (Chỉ rơi 20% từ Rương Boss Bí Cảnh hoặc Nạp)">💎 <span data-hub-crystal="1">${formatCanonicalCurrency(curMoney.knb, false)} Kim Cương</span></span>
        </div>
        <button type="button" class="jx-inv-close-btn" data-hub-close="1" aria-label="Đóng">✕</button>
      </header>

      <div class="jx-hub-main dtdl-nav-rail-layout">
        <nav class="jx-vrail jx-hub-vrail dtdl-nav-rail" role="tablist" aria-label="Trung Tâm Giao Thương 5 mục">
          ${railHtml}
        </nav>
        <div class="jx-hub-content dtdl-trade-content">
          <div class="dtdl-tab-rule-bar" data-trade-rule="1">${meta.icon} ${escapeHtml(meta.label)}: ${escapeHtml(meta.tagline)}</div>
          <div class="dtdl-trade-body" data-trade-body="1"></div>
        </div>
      </div>
    </div>
  `;

  return openPage(G, {
    id: 'trade_hub',
    pageClass: 'jx-hub-page dtdl-trade-hub-page',
    icon: '⚖️',
    title: 'Trung Tâm Giao Thương',
    mobileTitle: 'Giao Thương',
    theme: 'parchment',
    bodyHtml: shellHtml,
    footerLeftHtml: '<span class="ui-hk-hint">Giao dịch 1-1 trực tiếp: bấm trực tiếp vào nhân vật người chơi ngoài bản đồ → chọn Giao Dịch</span>',
    footerRightHtml: '<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>',
    onClose: () => {
      runAndClearCleanups();
      _activeRenderToken += 1;
    },
    onMount: (pageEl) => {
      const hubEl = pageEl.querySelector('[data-trade-hub="1"]');
      if (!hubEl) return;
      hubEl._tradeG = G;
      bindShellEvents(hubEl);
      dispatchTabRenderer(hubEl);
    },
  });
}
