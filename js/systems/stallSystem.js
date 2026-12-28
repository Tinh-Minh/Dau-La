import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { transferDivineFurnaceOwnership } from '../config/furnaces.js';
import { rollRandomPersonality, decideStallAction } from './npcPersonality.js';
// Market Stall System (Bày Sạp Chợ Trời) + Smart NPC Visitor AI (Buy / Haggle / Reject)
import { getMarketPrice, ITEM_COLORS, addItemToBag, syncFurnaceOwnershipOnReceive } from '../config/items.js';
import { getRegionalMarketPrice, getRegionalPriceBreakdown, recordMarketSale, rollNpcNeed, doesItemMatchNpcNeed, getHotRegionSummary } from './economyEngine.js';
import { spreadRumor } from './rumorEngine.js';
import { adjustNpcSentiment } from './npcMemory.js';
import { getRegionAt } from '../config/worldData.js';
import { REGIONS, WANDER_RIGHTEOUS, NPC_SURNAMES, NPC_NAMES } from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, getCommerceNavTabs, handleCommerceNavTab, showToast } from '../core/uiManager.js';

export const MARKET_ZONE_THIEN_THANH = { x: 900, y: 120, w: 580, h: 460, name: 'Khu Chợ Trời Thiên Thành' };

export function isInMarketZone(x, y) {
  const m = MARKET_ZONE_THIEN_THANH;
  if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) return true;
  // Also allow setting up stalls inside any regional city safe zone
  return REGIONS.some((r) => r.id > 0 && x >= r.cityRect.x && x <= r.cityRect.x + r.cityRect.w && y >= r.cityRect.y && y <= r.cityRect.y + r.cityRect.h);
}

export function createStallState() {
  return {
    active: false,
    x: 0,
    y: 0,
    name: '',
    items: [], // { id, item, price, marketRef }
    history: [], // { kind: 'buy'|'haggle_ok'|'haggle_no'|'reject', buyer, itemName, price, askPrice?, ts }
    visitors: [], // { id, name, sprite, x, y, state, timer, targetSlotId, bubble, offerPrice }
    pendingHaggle: null, // { visitorId, buyerName, slotId, itemName, askPrice, offerPrice }
    spawnTimer: 1.5,
  };
}

function pushStallHistory(st, entry) {
  st.history.unshift({ ...entry, ts: Date.now() });
  if (st.history.length > 40) st.history.length = 40;
}

function restoreItemToPlayerBag(P, item) {
  if (!item) return;
  if (!addItemToBag(P, item)) P.bag.push(item);
  syncFurnaceOwnershipOnReceive(P, item);
}

// Pure evaluation logic for NPC visitor inspecting a stall item
export function evaluateStallOffer(entry, visitor = null, sellerPlayer = null) {
  const base = decideStallAction(visitor || { name: 'Khách', personality: rollRandomPersonality() }, entry, sellerPlayer);
  if (visitor && visitor.need && entry && entry.item) {
    const match = doesItemMatchNpcNeed(entry.item, visitor.need);
    if (match.match) {
      const willingMax = Math.round((entry.marketRef || 10) * match.bonusMult);
      if (entry.price <= willingMax) {
        return {
          ...base,
          decision: 'buy',
          offerPrice: entry.price,
          line: `${match.reason} (+${visitor.need.bonusPct}% nhu cầu: ${visitor.need.label})`,
          matchedNeed: true,
        };
      }
      if (entry.price <= Math.round(willingMax * 1.25)) {
        return {
          ...base,
          decision: 'haggle',
          offerPrice: willingMax,
          line: `Ta đang ${visitor.need.label.toLowerCase()}, bớt còn ${willingMax} Linh Thạch Hạ Phẩm nhé!`,
          matchedNeed: true,
        };
      }
    }
  }
  return base;
}

function makeVisitor(stall, regionId = 0) {
  const angle = (Math.random() * 0.8 + 0.1) * Math.PI; // Approach from below/sides
  const sx = stall.x + Math.cos(angle) * 210;
  const sy = stall.y + 70 + Math.sin(angle) * 140;
  const name = `${NPC_SURNAMES[(Math.random() * NPC_SURNAMES.length) | 0]} ${NPC_NAMES[(Math.random() * NPC_NAMES.length) | 0]}`;
  const sprite = WANDER_RIGHTEOUS[(Math.random() * WANDER_RIGHTEOUS.length) | 0];
  return {
    id: `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name,
    sprite,
    x: sx,
    y: sy,
    targetX: stall.x + (Math.random() - 0.5) * 66,
    targetY: stall.y + 62 + Math.random() * 18,
    state: 'approaching', // approaching -> inspecting -> waiting_haggle -> leaving
    timer: 0,
    bubble: '',
    facingLeft: sx > stall.x,
    moving: true,
    animPhase: Math.random() * 6.28,
    lv: 10 + Math.floor(Math.random() * 35),
    personality: rollRandomPersonality(),
    need: rollNpcNeed(regionId),
  };
}

export function closePlayerStall(G, silent = false) {
  const st = G.stall;
  if (!st || !st.active) return;
  // Return any unsold items safely back to player bag
  for (const entry of st.items) {
    restoreItemToPlayerBag(G.P, entry.item);
  }
  st.items = [];
  st.visitors = [];
  st.pendingHaggle = null;
  st.active = false;
  hideHagglePopup();
  if (!silent) {
    G.say('Đã thu dọn Sạp Hàng và cất đồ tồn về Túi.', 3);
    G.autoSave();
  }
}

export function completeStallSale(G, slotId, finalPrice, buyerName, kind = 'buy') {
  const st = G.stall;
  const idx = st.items.findIndex((x) => x.id === slotId);
  if (idx < 0) return false;
  const entry = st.items[idx];
  st.items.splice(idx, 1);
  if (entry.item && entry.item.kind === 'furnace' && entry.item.furnaceId) {
    if (entry.item.isDivineUnique) {
      transferDivineFurnaceOwnership(entry.item.furnaceId, `npc_${buyerName}`);
    }
    detachFurnaceOwnership(G.P, entry.item.furnaceId);
  }
  G.P.gold += finalPrice;
  const reg = getRegionAt ? getRegionAt(st.x, st.y) : null;
  const regionId = reg ? (reg.id || 0) : 0;
  recordMarketSale(G.P, entry.item, regionId, entry.item.stack || 1);

  // Batch 4: Consequence of selling waste/poison pills vs Divine/Supreme pills!
  const isWasteSold = !!(entry.item && (entry.item.isWaste || entry.item.quality === 'waste' || entry.item.pillQuality === 'waste'));
  const isDivineSold = !!(entry.item && (entry.item.quality === 'divine' || entry.item.pillQuality === 'divine' || entry.item.quality === 'supreme' || entry.item.pillQuality === 'supreme'));
  if (isWasteSold) {
    adjustNpcSentiment(G.P, buyerName, -120, 'sold_poison_pill', `Bán Phế Đan [${entry.item.n}] gây trúng độc`, G.worldClock);
    spreadRumor(G.P, `${G.P.name || 'Tu Sĩ'} bán Phế Đan [${entry.item.n}] khiến ${buyerName} ngộ độc ngay tại chợ!`, 'warning', { merchant: -18, alchemy: -15, infamy: 35, wanted: 18 }, G.worldClock);
    G.say(`☠️ CẢNH BÁO! ${buyerName} uống phải Phế Đan bị ngộ độc, la ó tố cáo bạn! (Uy tín giảm, Tai tiếng +35, Truy Nã +18)`, 6);
  } else if (isDivineSold) {
    adjustNpcSentiment(G.P, buyerName, 60, 'sold_divine_pill', `Bán Thần/Cực Đan [${entry.item.n}] chất lượng tuyệt hảo`, G.worldClock);
    spreadRumor(G.P, `${G.P.name || 'Tu Sĩ'} vừa bán [${entry.item.n}] cực phẩm cho ${buyerName} tại Chợ Trời!`, 'legend', { merchant: 15, alchemy: 20, righteous: 12 }, G.worldClock);
  }
  pushStallHistory(st, {
    kind,
    buyer: buyerName,
    itemName: entry.item.n,
    price: finalPrice,
    askPrice: entry.price,
  });
  if (G.FX) {
    G.FX.push({ k: 't', x: st.x, y: st.y - 42, txt: `+${finalPrice} Linh Thạch Hạ Phẩm`, c: '#ffd740', life: 1.5, m: 1.5 });
  }
  audio.playPickup();
  G.say(`💰 ${buyerName} đã mua [${entry.item.n}] với giá ${finalPrice} Linh Thạch!`, 4.5);
  G.autoSave();
  if (st.items.length === 0) {
    G.say('✦ Sạp hàng đã bán sạch trơn! Tự động thu sạp.', 4);
    closePlayerStall(G, true);
  }
  return true;
}

export function resolvePendingHaggle(G, accept) {
  const st = G.stall;
  if (!st || !st.pendingHaggle) return;
  const h = st.pendingHaggle;
  st.pendingHaggle = null;
  hideHagglePopup();

  const vis = st.visitors.find((v) => v.id === h.visitorId);
  if (accept) {
    const ok = completeStallSale(G, h.slotId, h.offerPrice, h.buyerName, 'haggle_ok');
    if (vis) {
      vis.bubble = ok ? 'Đa tạ đạo hữu đã bớt giá!' : 'Tiếc quá, món này bán mất rồi!';
      vis.state = 'leaving';
      vis.timer = 2.4;
    }
  } else {
    pushStallHistory(st, {
      kind: 'haggle_no',
      buyer: h.buyerName,
      itemName: h.itemName,
      price: h.offerPrice,
      askPrice: h.askPrice,
    });
    if (vis) {
      vis.bubble = 'Không bớt thì thôi, ta đi xem sạp khác!';
      vis.state = 'leaving';
      vis.timer = 2.4;
    }
    G.say(`Bạn đã từ chối mặc cả của ${h.buyerName}.`, 2.5);
  }
}

function showHagglePopup(G, h) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('hagglePopup');
  if (!el) return;
  el.hidden = false;
  el.innerHTML = `
    <div class="hp-title">💬 Khách Mặc Cả Tại Sạp</div>
    <div class="hp-body"><strong>${h.buyerName}</strong> muốn mua <b>[${h.itemName}]</b> với giá <span class="hp-price">${h.offerPrice} Linh Thạch Hạ Phẩm</span> <small>(bạn rao ${h.askPrice} Linh Thạch Hạ Phẩm)</small>.</div>
    <div class="hp-actions">
      <button id="hpAccept" class="btn-ok">✓ Đồng ý bán</button>
      <button id="hpReject" class="btn-sec">✕ Từ chối</button>
    </div>
  `;
  el.querySelector('#hpAccept').onclick = () => { audio.playUI(); resolvePendingHaggle(G, true); };
  el.querySelector('#hpReject').onclick = () => { audio.playUI(); resolvePendingHaggle(G, false); };
}

function hideHagglePopup() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('hagglePopup');
  if (el) el.hidden = true;
}

export function updateStallSystem(G, dt) {
  const st = G.stall;
  if (!st || !st.active || !G.P) return;

  // Auto-close stall if player walks too far away
  if (Math.hypot(G.P.x - st.x, G.P.y - st.y) > 120) {
    closePlayerStall(G);
    return;
  }

  // Spawn NPC visitors up to 2 at a time
  if (st.items.length > 0 && st.visitors.length < 2) {
    st.spawnTimer -= dt;
    if (st.spawnTimer <= 0) {
      st.spawnTimer = 3.2 + Math.random() * 2.5;
      const reg = getRegionAt ? getRegionAt(st.x, st.y) : null;
      st.visitors.push(makeVisitor(st, reg ? (reg.id || 0) : 0));
    }
  }

  for (let i = st.visitors.length - 1; i >= 0; i--) {
    const v = st.visitors[i];
    if (v.state === 'approaching') {
      const dx = v.targetX - v.x;
      const dy = v.targetY - v.y;
      const d = Math.hypot(dx, dy);
      if (d < 10) {
        v.state = 'inspecting';
        v.timer = 2.0;
        v.moving = false;
        v.bubble = 'Hừm, để ta xem món này...';
      } else {
        const sp = 74;
        v.x += (dx / d) * sp * dt;
        v.y += (dy / d) * sp * dt;
        v.facingLeft = dx < 0;
        v.moving = true;
      }
    } else if (v.state === 'inspecting') {
      v.timer -= dt;
      if (v.timer <= 0) {
        if (!st.items.length) {
          v.bubble = 'Hết hàng mất rồi!';
          v.state = 'leaving';
          v.timer = 2.0;
          continue;
        }
        const chosen = st.items[(Math.random() * st.items.length) | 0];
        const ev = evaluateStallOffer(chosen, v, G.P);
        v.bubble = ev.line;
        if (ev.decision === 'buy') {
          completeStallSale(G, chosen.id, chosen.price, v.name, 'buy');
          v.state = 'leaving';
          v.timer = 2.5;
        } else if (ev.decision === 'haggle' && !st.pendingHaggle) {
          v.state = 'waiting_haggle';
          v.timer = 14.0;
          st.pendingHaggle = {
            visitorId: v.id,
            buyerName: v.name,
            slotId: chosen.id,
            itemName: chosen.item.n,
            askPrice: chosen.price,
            offerPrice: ev.offerPrice,
          };
          showHagglePopup(G, st.pendingHaggle);
        } else {
          pushStallHistory(st, {
            kind: 'reject',
            buyer: v.name,
            itemName: chosen.item.n,
            price: chosen.price,
          });
          v.state = 'leaving';
          v.timer = 2.6;
        }
      }
    } else if (v.state === 'waiting_haggle') {
      v.timer -= dt;
      if (v.timer <= 0) {
        if (st.pendingHaggle && st.pendingHaggle.visitorId === v.id) {
          resolvePendingHaggle(G, false);
        } else {
          v.state = 'leaving';
          v.timer = 2.0;
        }
      }
    } else if (v.state === 'leaving') {
      v.timer -= dt;
      v.x += (v.facingLeft ? 1 : -1) * 68 * dt;
      v.y += 28 * dt;
      v.moving = true;
      if (v.timer <= 0) st.visitors.splice(i, 1);
    }
  }
}

export function openStallUI(G) {
  if (!G || !G.P || G.D) return;
  if (typeof G.openTradeHub === 'function') return G.openTradeHub('stall');
  import('./tradeHubShell.js').then((m) => m.openTradeHub(G, 'stall')).catch(() => {});
}

export function _legacyOpenStallUI(G) {
  if (!G.P || G.D) return;
  if (G.dungeon || G.inCelestialRealm) {
    G.say('Chỉ có thể Bày Sạp tại Khu Chợ Trời trong thành!', 3);
    return;
  }
  const st = G.stall;
  const inZone = isInMarketZone(G.P.x, G.P.y);
  let keepStagedOnSwitch = false;

  const returnStagedIfInactive = () => {
    if (!keepStagedOnSwitch && !st.active && st.items.length > 0) {
      for (const e of st.items) {
        restoreItemToPlayerBag(G.P, e.item);
      }
      st.items = [];
    }
  };

  const render = () => {
    const draftName = st.name || `Tiệm Kỳ Trân của ${G.P.name}`;

    // Column 1: Stall Settings & Staged Items
    const stagedHtml = !st.items.length
      ? `<div class="ui-inspector-empty">Chưa bày món nào.<br><span style="font-size:12px">Chọn vật phẩm từ cột giữa để đưa lên sạp (tối đa 8 món).</span></div>`
      : st.items.map((e) => {
          const col = ITEM_COLORS[e.item.t || 0] || '#3B3328';
          const ratio = Math.round((e.price / Math.max(1, e.marketRef)) * 100);
          const hint = ratio <= 105 ? '🟢 Dễ bán ngay' : ratio <= 135 ? '🟡 Khách mặc cả' : '🔴 Hét giá';
          return `<div class="ui-city-item" style="border-left:3px solid ${col}">
            <div class="ui-city-info">
              <div class="ui-city-name" style="color:${col}">${e.item.n}${e.item.enh ? ` +${e.item.enh}` : ''}${(e.item.stack || 1) > 1 ? ` ×${e.item.stack}` : ''}</div>
              <div class="ui-city-sub">Rao: <b style="color:#9A6300">${e.price} Linh Thạch Hạ Phẩm</b> · Giá Thị Trường: ${e.marketRef} Linh Thạch Hạ Phẩm · ${hint}</div>
            </div>
            <button type="button" data-remove="${e.id}" class="ui-btn ui-btn-xs ui-btn-sec">Thu lại</button>
          </div>`;
        }).join('');

    // Column 2: Bag Items to Stage
    const curReg = getRegionAt ? getRegionAt(G.P.x, G.P.y) : null;
    const curRegionId = curReg ? (curReg.id || 0) : 0;
    const hotInfo = getHotRegionSummary(curRegionId, G.P, G.worldClock);
    const bagHtml = !G.P.bag.length
      ? `<div class="ui-inspector-empty">Túi đồ đang trống.<br><span style="font-size:12px">Hãy đi săn Yêu Thú lấy Yêu Đan, trang bị hoặc luyện đan để bày bán!</span></div>`
      : G.P.bag.map((it, i) => {
          const brk = getRegionalPriceBreakdown(it, curRegionId, G.P, G.worldClock);
          const mRef = brk.unit * (it.stack || 1);
          const col = ITEM_COLORS[it.t || 0] || '#3B3328';
          const pctBadge = brk.pctDiff !== 0
            ? `<span style="color:${brk.pctDiff > 0 ? '#1b873f' : '#b71c1c'};font-weight:700"> (${brk.pctDiff > 0 ? '+' : ''}${brk.pctDiff}%)</span>`
            : '';
          return `<div class="ui-city-item" style="border-left:3px solid ${col}">
            <div class="ui-city-info">
              <div class="ui-city-name" style="color:${col}">${it.n}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}${it.craftedBy ? ` <small style="color:#8d6e63">[${it.craftedBy}]</small>` : ''}</div>
              <div class="ui-city-sub">Giá vùng: <b>${mRef} Linh Thạch Hạ Phẩm</b>${pctBadge}${brk.supplyPenalty > 0.02 ? ` · Cung dư -${Math.round(brk.supplyPenalty * 100)}%` : ''}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <input type="number" min="1" max="999999" value="${mRef}" id="sp_${i}" class="ui-input" style="width:76px;padding:4px 6px;font-size:12px;text-align:right">
              <button type="button" data-add="${i}" class="ui-btn ui-btn-xs ui-btn-gold" ${st.items.length >= 8 ? 'disabled' : ''}>+ Bày</button>
            </div>
          </div>`;
        }).join('');

    // Column 3: NPC History (Buy / Haggle / Reject)
    const histHtml = !st.history.length
      ? `<div class="ui-inspector-empty">Chưa có giao dịch NPC.<br><span style="font-size:12px">Khi mở sạp tại Chợ Trời, cư dân sẽ tới xem hàng, mua ngay, mặc cả hoặc chê đắt.</span></div>`
      : st.history.slice(0, 20).map((h) => {
          const tStr = new Date(h.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
          const kind = h.kind || 'buy';
          let badge = '💰 Mua ngay';
          let bCol = '#146630';
          let detail = `<span style="color:#875000;font-weight:700">+${h.price} Linh Thạch Hạ Phẩm</span>`;
          if (kind === 'haggle_ok') {
            badge = '🤝 Chốt mặc cả';
            bCol = '#104B8C';
            detail = `<span style="color:#875000;font-weight:700">+${h.price} Linh Thạch Hạ Phẩm</span> <small>(rao ${h.askPrice} Linh Thạch Hạ Phẩm)</small>`;
          } else if (kind === 'haggle_no') {
            badge = '✕ Từ chối mặc cả';
            bCol = '#B34700';
            detail = `Khách trả ${h.price} Linh Thạch Hạ Phẩm / rao ${h.askPrice} Linh Thạch Hạ Phẩm`;
          } else if (kind === 'reject') {
            badge = '💨 Chê đắt bỏ đi';
            bCol = '#A31616';
            detail = `Giá rao ${h.price} Linh Thạch Hạ Phẩm`;
          }
          return `<div class="ui-city-item" style="border-left:3px solid ${bCol};flex-direction:column;align-items:stretch;gap:3px">
            <div style="display:flex;justify-content:space-between;font-size:11.5px">
              <span style="color:${bCol};font-weight:700">${badge}</span>
              <span style="color:#524331">[${tStr}]</span>
            </div>
            <div style="font-size:12.5px"><b>${h.buyer}</b> · ${h.itemName}</div>
            <div style="font-size:11.5px;color:#524331">${detail}</div>
          </div>`;
        }).join('');

    const bodyHtml = `
      <div class="ui-grid-3">
        <section class="ui-panel">
          <div class="ui-panel-title">📦 Hàng Đang Bày (${st.items.length}/8)</div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
            <label for="stallNameInp" style="font-size:12px;color:#524331;white-space:nowrap">Tên sạp:</label>
            <input id="stallNameInp" class="ui-input" value="${draftName.replace(/"/g, '&quot;')}" maxlength="32" style="flex:1">
          </div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:4px">
            ${st.active
              ? '🟢 Sạp đang mở — ngồi tại chỗ chờ NPC ghé thăm.'
              : inZone
                ? '🟢 Đang ở Khu Chợ Trời — có thể dựng sạp ngay.'
                : '🟡 Ngoài Khu Chợ — bấm mở sẽ tự chạy về Chợ Thiên Thành.'}
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${stagedHtml}
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">🎒 Chọn Đồ Từ Túi (${G.P.bag.length})</div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:4px">
            <b>${hotInfo.regionName}</b> · Sự kiện: <b style="color:#9A6300">${hotInfo.event.title}</b> (${hotInfo.topHigh.slice(0, 2).map((x) => `${x.label} ${x.pct >= 0 ? '+' : ''}${x.pct}%`).join(', ')})
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${bagHtml}
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">📜 Lịch Sử NPC Mua / Mặc Cả (${st.history.length})</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${histHtml}
          </div>
        </section>
      </div>
    `;

    const footerRightHtml = st.active
      ? `<button type="button" data-act="close_stall" class="ui-btn ui-btn-danger">Thu Dọn Sạp</button>
         <button type="button" data-act="done" class="ui-btn ui-btn-gold">Quay Lại Ngồi Sạp</button>`
      : `<button type="button" data-act="open_stall" class="ui-btn ui-btn-gold" ${st.items.length === 0 ? 'disabled' : ''}>${inZone ? '🏪 Mở Sạp Ngay' : '🏃 Tới Chợ & Mở Sạp'}</button>
         <button type="button" data-act="done" class="ui-btn ui-btn-sec">Đóng</button>`;

    openPage(G, {
      id: 'commerce_stall',
      icon: '🏪',
      title: 'Thương Hội — Sạp Hàng Cá Nhân',
      subtitle: st.active
        ? `Sạp "${st.name}" đang hoạt động (${st.items.length}/8 món)`
        : 'Bày tối đa 8 vật phẩm để NPC ghé xem, mua ngay hoặc mặc cả',
      theme: 'ink',
      tabs: getCommerceNavTabs(G),
      activeTab: 'stall',
      onTab: (tabId) => {
        if (tabId === 'stall') return;
        returnStagedIfInactive();
        handleCommerceNavTab(G, tabId);
      },
      onClose: () => {
        returnStagedIfInactive();
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Đi xa quá 120px sẽ tự thu dọn sạp & hoàn đồ về Túi</span>`,
      footerRightHtml,
      onMount: (pageEl) => {
        keepStagedOnSwitch = false;
        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.uitab) return;
          audio.playUI();
          const nameInp = pageEl.querySelector('#stallNameInp');
          if (nameInp && nameInp.value.trim()) st.name = nameInp.value.trim();

          if (b.dataset.add != null) {
            if (st.items.length >= 8) return;
            const idx = +b.dataset.add;
            const it = G.P.bag[idx];
            if (!it) return;
            if (it.kind === 'furnace' && it.furnaceId) {
              const holder = findAnyFurnaceHolder(G.P, it.furnaceId);
              if (holder) {
                showToast(`🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi bày Sạp.`, 'error', 3800);
                return;
              }
              if (st.items.some((x) => x.item && x.item.furnaceId === it.furnaceId && it.isDivineUnique)) {
                showToast(`🔒 Đan Lô Cấp Thần [${it.n}] đã được bày trên Sạp rồi!`, 'error', 3500);
                return;
              }
            }
            const inp = pageEl.querySelector(`#sp_${idx}`);
            const regRef = getRegionalMarketPrice(it, curRegionId, G.P, G.worldClock);
            const price = Math.max(1, parseInt(inp ? inp.value : regRef, 10) || regRef);
            const marketRef = regRef * (it.stack || 1);
            G.P.bag.splice(idx, 1);
            if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(G.P, it.furnaceId);
            st.items.push({ id: `sl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, item: it, price, marketRef });
            keepStagedOnSwitch = true;
            render();
            return;
          }

          if (b.dataset.remove) {
            const idx = st.items.findIndex((x) => x.id === b.dataset.remove);
            if (idx >= 0) {
              const retIt = st.items[idx].item;
              restoreItemToPlayerBag(G.P, retIt);
              st.items.splice(idx, 1);
            }
            keepStagedOnSwitch = true;
            render();
            return;
          }

          if (b.dataset.act === 'open_stall') {
            if (!st.items.length) return;
            if (!isInMarketZone(G.P.x, G.P.y)) {
              G.P.x = 1140;
              G.P.y = 380;
            }
            st.active = true;
            st.x = G.P.x;
            st.y = G.P.y - 26;
            st.spawnTimer = 1.2;
            G.P.med = false;
            G.P.mounted = false;
            keepStagedOnSwitch = true;
            closeAllPages(G);
            G.say(`🏪 Đã dựng sạp "${st.name}"! Cư dân Chợ Trời đang tiến tới xem hàng...`, 4.5);
            return;
          }

          if (b.dataset.act === 'close_stall') {
            closePlayerStall(G);
            closeAllPages(G);
            return;
          }

          if (b.dataset.act === 'done') {
            closeAllPages(G);
          }
        };
      },
    });
  };

  render();
}
