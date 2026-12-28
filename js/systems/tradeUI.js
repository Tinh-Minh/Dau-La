import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { transferDivineFurnaceOwnership } from '../config/furnaces.js';
// Unified Trade Broker UI: Cross-Account Market (5% fee + Payouts) & Atomic 2-Sided Direct Trade
import { marketService, MARKET_FEE_RATE } from '../services/marketService.js';
import { chatService } from '../services/chatService.js';
import { MAX_BAG, getMarketPrice, ITEM_COLORS, SLOTS, addItemToBag, canAddItemToBag, syncFurnaceOwnershipOnReceive, makeItem, makeMaterial } from '../config/items.js';
import { getRegionalPriceBreakdown, getHotRegionSummary } from './economyEngine.js';
import { getRegionAt } from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, getCommerceNavTabs, handleCommerceNavTab, showToast, getPageNavToken, bumpPageNavToken } from '../core/uiManager.js';
import { getCanonicalCurrencies, addCanonicalGold, setCanonicalGold, spendCanonicalGold, formatSpiritStones, toHaPham } from './currencyStore.js';
import { escapeHtml } from '../core/sanitize.js';

export async function claimPendingMarketPayouts(G, silent = false) {
  if (!G.P || !G.user || G.user.isGuest || !G.user.id) return 0;
  const uid = G.user.id;
  const res = await marketService.claimPayouts(uid);
  if (res.ok && res.totalGold > 0) {
    addCanonicalGold(G.P, res.totalGold, 'market_payout');
    const summary = res.records.map((r) => `[${r.itemName}] (${r.buyerName} mua)`).join(', ');
    G.say(`💰 Nhận ${formatSpiritStones(res.totalGold)} tiền bán hàng từ Chợ: ${summary}!`, 5.5);
    audio.playPickup();
    if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('market_trade');
    else G.autoSave();
    return res.totalGold;
  }
  if (!silent) G.say('Hiện không có khoản tiền bán hàng nào chờ nhận.', 2.5);
  return 0;
}

export function openMarketAndTradeUI(G, initialTab = 'market') {
  if (!G || !G.P || G.D) return;
  const tab = initialTab === 'direct' ? 'market' : (initialTab || 'market');
  if (typeof G.openTradeHub === 'function') return G.openTradeHub(tab);
  import('./tradeHubShell.js').then((m) => m.openTradeHub(G, tab)).catch(() => {});
}

export function _legacyOpenMarketAndTradeUI(G, initialTab = 'market') {
  if (!G.P || G.D) return;

  let viewMode = initialTab === 'direct' ? 'direct' : 'market'; // 'market' (2-col Buy+Sell) | 'direct' (2-col Atomic)
  let filterSlot = 'all';
  let searchQ = '';

  // Direct Trade 2-sided state
  const partnerPool = [
    { id: 'ai_broker', name: 'Thương Nhân Ngọc Long (AI)', gold: 450, items: [makeMaterial('enhance_stone', 3), makeMaterial('herb_1000', 1), makeItem(2, 'ring')] },
    { id: 'ai_alch', name: 'Đan Sư Vân Hạc (AI)', gold: 620, items: [makeMaterial('herb_10000', 1), makeMaterial('protect_charm', 1)] },
  ];
  let partnerIdx = 0;
  let myOfferIndices = new Set();
  let myOfferGold = 0;
  let partnerOfferIndices = new Set([0]);
  let partnerOfferGold = 40;
  let myLocked = false;
  let partnerLocked = false;

  const uid = G.user && G.user.id ? G.user.id : '';
  const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');

  const render = async () => {
    const navTok = bumpPageNavToken();
    const pendingCount = await marketService.getPendingPayoutCount(uid);
    if (getPageNavToken() !== navTok) return;
    let currentListings = [];
    let bodyHtml = '';
    let footerLeftHtml = `<span class="ui-hk-hint">Phí sàn Chợ: <b>${Math.round(MARKET_FEE_RATE * 100)}%</b> · Giao dịch thật giữa mọi tài khoản trên máy</span>`;
    let footerRightHtml = `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`;

    if (viewMode === 'market') {
      const listings = await marketService.listListings({ slot: filterSlot, search: searchQ });
      currentListings = listings;

      const marketListHtml = !listings.length
        ? `<div class="ui-inspector-empty">Không có tin đăng nào phù hợp.</div>`
        : listings.map((l) => {
            const col = ITEM_COLORS[l.item.t || 0] || '#3B3328';
            const isMine = l.sellerId === uid;
            return `<div class="ui-city-item" style="border-left:3px solid ${col}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${col}">${escapeHtml(l.item.n)}${l.item.enh ? ` +${l.item.enh}` : ''}${(l.item.stack || 1) > 1 ? ` ×${l.item.stack}` : ''}</div>
                <div class="ui-city-sub">Người bán: <b>${escapeHtml(l.sellerName)}</b> · Giá Thị Trường: ${formatSpiritStones(l.marketRef)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                <b style="color:#9A6300;font-size:12.5px">${formatSpiritStones(l.price)}</b>
                ${isMine
                  ? `<button type="button" data-cancel="${l.id}" class="ui-btn ui-btn-xs ui-btn-danger">Gỡ xuống</button>`
                  : `<button type="button" data-buy="${l.id}" class="ui-btn ui-btn-xs ui-btn-gold">Mua ngay</button>`}
              </div>
            </div>`;
          }).join('');

      const curReg = getRegionAt(G.P.x, G.P.y);
      const curRegionId = curReg ? (curReg.id || 0) : 0;
      const hotInfo = getHotRegionSummary(curRegionId, G.P, G.worldClock);
      const sellListHtml = !G.P.bag.length
        ? `<div class="ui-inspector-empty">Túi đồ đang trống.</div>`
        : G.P.bag.map((it, i) => {
            const brk = getRegionalPriceBreakdown(it, curRegionId, G.P, G.worldClock);
            const ref = brk.unit * (it.stack || 1);
            const col = ITEM_COLORS[it.t || 0] || '#3B3328';
            const pctStr = brk.pctDiff !== 0 ? ` (${brk.pctDiff > 0 ? '+' : ''}${brk.pctDiff}%)` : '';
            return `<div class="ui-city-item" style="border-left:3px solid ${col}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${col}">${it.n}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}${it.craftedBy ? ` <small style="color:#8d6e63">[${it.craftedBy}]</small>` : ''}</div>
                <div class="ui-city-sub">${SLOTS[it.s] || it.s} · Giá vùng: <b>${formatSpiritStones(ref)}</b><span style="color:${brk.pctDiff >= 0 ? '#1b873f' : '#b71c1c'}">${pctStr}</span> · <span id="sellprev_${i}" style="color:#875000;font-weight:700">= ${formatSpiritStones(ref)}</span></div>
              </div>
              <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
                <input type="number" min="1" value="${ref >= 100 ? Math.max(1, Math.round(ref / 100)) : ref}" id="sellp_${i}" data-mkt-inp="${i}" class="ui-input" style="width:62px;padding:4px 5px;font-size:11.5px;text-align:right">
                <select id="sellu_${i}" data-mkt-unit="${i}" class="ui-select" style="padding:3px 4px;font-size:11px">
                  <option value="ha" ${ref < 100 ? 'selected' : ''}>Linh Thạch Hạ Phẩm</option>
                  <option value="thuong" ${ref >= 100 ? 'selected' : ''}>Linh Thạch Thượng Phẩm</option>
                </select>
                <button type="button" data-list="${i}" class="ui-btn ui-btn-xs ui-btn-jade">Đăng</button>
              </div>
            </div>`;
          }).join('');

      bodyHtml = `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div class="ui-panel-title" style="margin:0;border:none;padding:0">🛒 Sàn Mua Bán (${listings.length} tin)</div>
              <button type="button" data-act="claim" class="ui-btn ui-btn-xs ${pendingCount > 0 ? 'ui-btn-gold' : 'ui-btn-sec'}">💰 Nhận Tiền (${pendingCount})</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">
              <input id="mktSearch" class="ui-input" placeholder="Tìm tên vật phẩm / người bán..." value="${searchQ.replace(/"/g, '&quot;')}" style="flex:1;min-width:140px">
              <select id="mktSlot" class="ui-select">
                <option value="all" ${filterSlot === 'all' ? 'selected' : ''}>Tất cả loại</option>
                <option value="weapon" ${filterSlot === 'weapon' ? 'selected' : ''}>Vũ Khí</option>
                <option value="armor" ${filterSlot === 'armor' ? 'selected' : ''}>Áo Giáp</option>
                <option value="consumable" ${filterSlot === 'consumable' ? 'selected' : ''}>Đan Dược</option>
                <option value="material" ${filterSlot === 'material' ? 'selected' : ''}>Nguyên Liệu</option>
              </select>
              <button type="button" data-act="filter" class="ui-btn ui-btn-xs ui-btn-gold">Lọc</button>
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
              ${marketListHtml}
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">📤 Đăng Bán Từ Túi (${G.P.bag.length})</div>
            <div style="font-size:11.5px;color:#524331;margin-bottom:4px">
              <b>${hotInfo.regionName}</b> · <b style="color:#9A6300">${hotInfo.event.title}</b> · Hot: ${hotInfo.topHigh.slice(0, 2).map((x) => `${x.label} ${x.pct >= 0 ? '+' : ''}${x.pct}%`).join(', ')}
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
              ${sellListHtml}
            </div>
          </section>
        </div>
      `;
    } else {
      const partner = partnerPool[partnerIdx];
      let myVal = myOfferGold;
      for (const idx of myOfferIndices) {
        const it = G.P.bag[idx];
        if (it) myVal += getMarketPrice(it) * (it.stack || 1);
      }
      let pVal = partnerOfferGold;
      for (const idx of partnerOfferIndices) {
        const it = partner.items[idx];
        if (it) pVal += getMarketPrice(it) * (it.stack || 1);
      }
      const fair = myVal >= pVal * 0.85;

      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:10px;height:100%;min-height:0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:3px;background:#F3E7C9;border:1px solid rgba(212,175,55,0.28)">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <label for="partnerSel" style="font-size:12.5px;color:#9A6300;font-weight:700">🤝 Đối tác giao dịch:</label>
              <select id="partnerSel" class="ui-select">
                ${partnerPool.map((p, i) => `<option value="${i}" ${i === partnerIdx ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
              </select>
            </div>
            <div style="font-size:12.5px;font-weight:700;color:${fair ? '#146630' : '#A31616'}">
              ${fair ? '🟢 Kèo cân bằng — Đối phương sẵn sàng khóa' : '🔴 Đối phương thấy lỗ — hãy thêm đồ hoặc Linh Thạch'}
            </div>
          </div>

          <div class="ui-grid-2-eq" style="flex:1;min-height:0">
            <section class="ui-panel" style="border-color:${myLocked ? 'rgba(105,240,174,0.65)' : 'rgba(212,175,55,0.28)'}">
              <div class="ui-panel-title" style="display:flex;justify-content:space-between">
                <span>👤 Phía Bạn (${myLocked ? '🔒 Đã Khóa' : 'Chưa khóa'})</span>
                <span style="color:#9A6300">~${formatSpiritStones(myVal)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
                <label for="myGoldInp" style="font-size:12px;color:#524331">Góp Linh Thạch:</label>
                <input type="number" id="myGoldInp" min="0" max="${G.P.gold}" value="${myOfferGold}" class="ui-input" style="width:100px" ${myLocked ? 'disabled' : ''}>
                <span style="font-size:11.5px;color:#524331">/ ${formatSpiritStones(G.P.gold)}</span>
              </div>
              <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">
                ${G.P.bag.slice(0, 16).map((it, i) => {
                  const col = ITEM_COLORS[it.t || 0] || '#3B3328';
                  const v = getMarketPrice(it) * (it.stack || 1);
                  return `<label class="ui-city-item" style="cursor:pointer;border-left:3px solid ${col}">
                    <span style="display:flex;align-items:center;gap:8px;color:${col};font-size:12.5px">
                      <input type="checkbox" data-mychk="${i}" ${myOfferIndices.has(i) ? 'checked' : ''} ${myLocked ? 'disabled' : ''}>
                      <span><b>${it.n}</b>${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</span>
                    </span>
                    <span style="font-size:12px;color:#9A6300">${formatSpiritStones(v)}</span>
                  </label>`;
                }).join('') || '<div class="ui-inspector-empty">Túi đồ trống.</div>'}
              </div>
            </section>

            <section class="ui-panel" style="border-color:${partnerLocked ? 'rgba(105,240,174,0.65)' : 'rgba(212,175,55,0.28)'}">
              <div class="ui-panel-title" style="display:flex;justify-content:space-between">
                <span>🧙 ${partner.name} (${partnerLocked ? '🔒 Đã Khóa' : 'Chờ bạn khóa'})</span>
                <span style="color:#9A6300">~${formatSpiritStones(pVal)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
                <label for="pGoldInp" style="font-size:12px;color:#524331">Yêu cầu Linh Thạch:</label>
                <input type="number" id="pGoldInp" min="0" max="${partner.gold}" value="${partnerOfferGold}" class="ui-input" style="width:100px" ${myLocked ? 'disabled' : ''}>
                <span style="font-size:11.5px;color:#524331">/ ${formatSpiritStones(partner.gold)}</span>
              </div>
              <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">
                ${partner.items.map((it, i) => {
                  const col = ITEM_COLORS[it.t || 0] || '#3B3328';
                  const v = getMarketPrice(it) * (it.stack || 1);
                  return `<label class="ui-city-item" style="cursor:pointer;border-left:3px solid ${col}">
                    <span style="display:flex;align-items:center;gap:8px;color:${col};font-size:12.5px">
                      <input type="checkbox" data-pchk="${i}" ${partnerOfferIndices.has(i) ? 'checked' : ''} ${myLocked ? 'disabled' : ''}>
                      <span><b>${it.n}</b>${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</span>
                    </span>
                    <span style="font-size:12px;color:#9A6300">${formatSpiritStones(v)}</span>
                  </label>`;
                }).join('')}
              </div>
            </section>
          </div>
        </div>
      `;

      footerLeftHtml = `<span class="ui-hk-hint">Hoán đổi nguyên tử (Atomic): cả hai khóa xong mới chuyển vật phẩm & Linh Thạch</span>`;
      footerRightHtml = `${!myLocked
        ? `<button type="button" data-act="lock" class="ui-btn ui-btn-gold">🔒 Khóa Giao Dịch</button>`
        : `<button type="button" data-act="unlock" class="ui-btn ui-btn-sec">🔓 Mở Khóa</button>
           <button type="button" data-act="confirm" class="ui-btn ui-btn-jade" ${partnerLocked ? '' : 'disabled'}>✅ Xác Nhận Hoán Đổi</button>`}
        <button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`;
    }

    // Guard against stale async Supabase fetches hijacking a newly opened page (Settings, Chat, etc.)
    if (getPageNavToken() !== navTok) return;
    openPage(G, {
      id: viewMode === 'direct' ? 'commerce_direct' : 'commerce_market',
      icon: viewMode === 'direct' ? '🤝' : '⚖️',
      title: viewMode === 'direct' ? 'Thương Hội — Giao Dịch Trực Tiếp' : 'Thương Hội — Chợ Liên Tài Khoản',
      mobileTitle: viewMode === 'direct' ? 'Giao Dịch' : 'Chợ',
      subtitle: viewMode === 'direct'
        ? 'Hoán đổi 2 bên an toàn (Atomic Swap) với thương nhân'
        : `Phí sàn ${Math.round(MARKET_FEE_RATE * 100)}% · Khoản chờ nhận: ${pendingCount}`,
      theme: 'ink',
      tabs: getCommerceNavTabs(G),
      activeTab: viewMode === 'direct' ? 'direct' : 'market',
      onTab: (tabId) => {
        if (tabId === 'market') { viewMode = 'market'; render(); return; }
        if (tabId === 'direct') { viewMode = 'direct'; render(); return; }
        handleCommerceNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml,
      footerRightHtml,
      mobileFooterHtml: viewMode === 'direct'
        ? (!myLocked
            ? `<button type="button" data-act="lock" class="ui-btn ui-btn-gold">🔒 Khóa Giao Dịch</button>`
            : `<button type="button" data-act="unlock" class="ui-btn ui-btn-sec">🔓 Mở Khóa</button><button type="button" data-act="confirm" class="ui-btn ui-btn-jade" ${partnerLocked ? '' : 'disabled'}>✅ Xác Nhận</button>`)
        : '',
      onMount: (pageEl) => {
        const pSel = pageEl.querySelector('#partnerSel');
        if (pSel) {
          pSel.onchange = () => {
            partnerIdx = +pSel.value;
            partnerOfferIndices = new Set([0]);
            myLocked = false;
            partnerLocked = false;
            render();
          };
        }
        pageEl.querySelectorAll('[data-mychk]').forEach((cb) => {
          cb.onchange = () => {
            const idx = +cb.dataset.mychk;
            if (cb.checked) myOfferIndices.add(idx); else myOfferIndices.delete(idx);
            render();
          };
        });
        pageEl.querySelectorAll('[data-pchk]').forEach((cb) => {
          cb.onchange = () => {
            const idx = +cb.dataset.pchk;
            if (cb.checked) partnerOfferIndices.add(idx); else partnerOfferIndices.delete(idx);
            render();
          };
        });

        const syncSellPreview = (idx) => {
          const inp = pageEl.querySelector(`#sellp_${idx}`);
          const unit = pageEl.querySelector(`#sellu_${idx}`)?.value || 'ha';
          const prevEl = pageEl.querySelector(`#sellprev_${idx}`);
          const raw = Math.max(0, Math.floor(Number(inp?.value) || 0));
          const totalHa = unit === 'thuong' ? toHaPham(raw, 0) : raw;
          if (prevEl) prevEl.textContent = `= ${formatSpiritStones(totalHa)}`;
        };
        pageEl.querySelectorAll('[data-mkt-inp]').forEach((inp) => {
          inp.addEventListener('input', () => syncSellPreview(inp.dataset.mktInp));
        });
        pageEl.querySelectorAll('[data-mkt-unit]').forEach((sel) => {
          sel.addEventListener('change', () => syncSellPreview(sel.dataset.mktUnit));
        });

        pageEl.onclick = async (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.uitab || b.dataset.pageClose) return;
          audio.playUI();

          if (b.dataset.act === 'claim') {
            await claimPendingMarketPayouts(G, false);
            render();
            return;
          }
          if (b.dataset.act === 'filter') {
            searchQ = (pageEl.querySelector('#mktSearch')?.value || '').trim();
            filterSlot = pageEl.querySelector('#mktSlot')?.value || 'all';
            render();
            return;
          }
          if (b.dataset.buy) {
            const targetListing = currentListings.find((l) => l.id === b.dataset.buy);
            if (targetListing ? !canAddItemToBag(G.P, targetListing.item) : G.P.bag.length >= MAX_BAG) {
              showToast(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi mua.`, 'error', 3500);
              return;
            }
            const res = await marketService.buyListing({ listingId: b.dataset.buy, buyerId: uid, buyerName: myName, buyerGold: getCanonicalCurrencies(G.P).linhThach });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3500); return; }
            if (res.serverGold != null) setCanonicalGold(G.P, Number(res.serverGold), 'market_buy_server');
            else spendCanonicalGold(G.P, res.price, 'market_buy');
            if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
            syncFurnaceOwnershipOnReceive(G.P, res.item);
            showToast(`✅ Mua thành công [${res.item.n}] giá ${formatSpiritStones(res.price)}!`, 'success', 3800);
            G.say(`✅ Mua thành công [${res.item.n}] từ ${res.sellerName} giá ${formatSpiritStones(res.price)}!`, 4.5);
            audio.playPickup();
            if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('market_trade');
            else G.autoSave();
            if (G.refreshChat) G.refreshChat();
            render();
            return;
          }
          if (b.dataset.cancel) {
            const targetMine = currentListings.find((l) => l.id === b.dataset.cancel);
            if (targetMine ? !canAddItemToBag(G.P, targetMine.item) : G.P.bag.length >= MAX_BAG) {
              showToast(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi gỡ hàng.`, 'error', 3500);
              return;
            }
            const res = await marketService.cancelListing({ listingId: b.dataset.cancel, sellerId: uid });
            if (res.ok) {
              if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
              syncFurnaceOwnershipOnReceive(G.P, res.item);
              showToast(`Đã gỡ [${res.item.n}] về Túi.`, 'info');
              G.autoSave();
            }
            render();
            return;
          }
          if (b.dataset.list != null) {
            const idx = +b.dataset.list;
            const it = G.P.bag[idx];
            if (!it) return;
            if (it.kind === 'furnace' && it.furnaceId) {
              const holder = findAnyFurnaceHolder(G.P, it.furnaceId);
              if (holder) {
                showToast(`🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi đăng Chợ.`, 'error', 3800);
                return;
              }
            }
            const rawVal = Math.max(1, Math.floor(Number(pageEl.querySelector(`#sellp_${idx}`)?.value) || 0));
            const unit = pageEl.querySelector(`#sellu_${idx}`)?.value || 'ha';
            const price = Math.max(1, Math.floor(unit === 'thuong' ? toHaPham(rawVal, 0) : rawVal));
            const res = await marketService.createListing({ sellerId: uid, sellerName: myName, item: it, price });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3200); return; }
            G.P.bag.splice(idx, 1);
            if (it.kind === 'furnace' && it.furnaceId) {
              detachFurnaceOwnership(G.P, it.furnaceId);
            }
            const priceStr = formatSpiritStones(price);
            await chatService.postMessage({
              channel: 'trade',
              senderId: uid,
              sender: myName,
              text: `Đang bán [${it.n}] giá ${priceStr} — ai cần bấm mua ngay!`,
              itemCard: { listingId: res.listing.id, itemName: it.n, tier: it.t || 0, enh: it.enh || 0, price, slot: it.s },
            });
            showToast(`📤 Đã đăng bán [${it.n}] (${priceStr}) lên Chợ & Chat Mua Bán!`, 'success', 3800);
            if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('market_trade');
            else G.autoSave();
            if (G.refreshChat) G.refreshChat();
            render();
            return;
          }
          if (b.dataset.act === 'lock') {
            myOfferGold = Math.max(0, Math.min(G.P.gold, parseInt(pageEl.querySelector('#myGoldInp')?.value, 10) || 0));
            partnerOfferGold = Math.max(0, Math.min(partnerPool[partnerIdx].gold, parseInt(pageEl.querySelector('#pGoldInp')?.value, 10) || 0));
            myLocked = true;
            let myVal = myOfferGold;
            for (const i of myOfferIndices) if (G.P.bag[i]) myVal += getMarketPrice(G.P.bag[i]) * (G.P.bag[i].stack || 1);
            let pVal = partnerOfferGold;
            for (const i of partnerOfferIndices) if (partnerPool[partnerIdx].items[i]) pVal += getMarketPrice(partnerPool[partnerIdx].items[i]) * (partnerPool[partnerIdx].items[i].stack || 1);
            partnerLocked = myVal >= pVal * 0.85 && (myOfferIndices.size > 0 || myOfferGold > 0);
            if (!partnerLocked) showToast('Đối phương chưa đồng ý khóa vì kèo chênh lệch giá trị!', 'error', 3200);
            render();
            return;
          }
          if (b.dataset.act === 'unlock') {
            myLocked = false;
            partnerLocked = false;
            render();
            return;
          }
          if (b.dataset.act === 'confirm' && myLocked && partnerLocked) {
            const partner = partnerPool[partnerIdx];
            const sortedMy = [...myOfferIndices].sort((a, b2) => b2 - a);
            const myItems = sortedMy.map((i) => G.P.bag[i]).filter(Boolean);
            for (const it of myItems) {
              if (it.kind === 'furnace' && it.furnaceId) {
                const holder = findAnyFurnaceHolder(G.P, it.furnaceId);
                if (holder) {
                  showToast(`🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi giao dịch.`, 'error', 3800);
                  return;
                }
              }
            }
            const pItems = [...partnerOfferIndices].map((i) => partner.items[i]).filter(Boolean);
            const projectedBagLen = G.P.bag.length - myItems.length + pItems.length;
            if (projectedBagLen > MAX_BAG) {
              showToast(`⚠ Túi đồ không đủ chỗ nhận ${pItems.length} vật phẩm (cần tối đa ${MAX_BAG} ô)!`, 'error', 3500);
              return;
            }
            const res = await marketService.executeAtomicDirectTrade({
              myItems, myGold: myOfferGold, partnerItems: pItems, partnerGold: partnerOfferGold, partnerName: partner.name,
            });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3200); return; }
            for (const i of sortedMy) G.P.bag.splice(i, 1);
            for (const it of myItems) {
              if (it.kind === 'furnace' && it.furnaceId) {
                if (it.isDivineUnique) transferDivineFurnaceOwnership(it.furnaceId, `trade_${partner.name}`);
                detachFurnaceOwnership(G.P, it.furnaceId);
              }
            }
            G.P.gold = G.P.gold - res.givenGold + res.receivedGold;
            for (const it of res.receivedItems) {
              if (!addItemToBag(G.P, it)) G.P.bag.push(it);
              syncFurnaceOwnershipOnReceive(G.P, it);
            }
            myOfferIndices.clear();
            myOfferGold = 0;
            myLocked = false;
            partnerLocked = false;
            showToast(`🤝 Giao dịch trực tiếp với ${partner.name} thành công!`, 'success', 3800);
            G.say(`🤝 Giao dịch trực tiếp với ${partner.name} thành công!`, 4);
            audio.playPickup();
            if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('market_trade');
            else G.autoSave();
            render();
          }
        };
      },
    });
  };

  render();
}
