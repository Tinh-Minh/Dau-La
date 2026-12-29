import { findDivineFurnaceHolder, findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { learnPillRecipe } from '../config/pillRecipes100.js';
import { FURNACES_32_BY_ID } from '../config/furnaces.js';
import {
  MAX_BAG, addItemToBag, canAddItemToBag,
  EQUIP_SLOTS, SLOTS, SLOT_ICONS, ITEM_COLORS, RARITY_NAMES, WEAPON_TYPES, WEAPON_TYPE_META,
  getCampItems, makeItem, makeConsumable, makeMaterial, rollMobItemDrop, checkItemRequirements,
  itemPowerScore, formatItemStats,
} from '../config/items.js';
import { getWeaponAuraProfile } from './forging.js';
import { useCraftedPill, canAlchemyAnywhere } from './alchemy.js';
import { applyPillToxicityOnConsume } from '../config/cultivationTalents.js';
import { equipFishingRodById } from './lifeSkills.js';
import { getTotalSeedCount } from './farming.js';
import { isItemQuickAssignable, pinBagItemToQuickSlot, syncQuickUseBar } from './quickUse.js';
import { MAX_LV, realmLabel, xpNeed } from '../config/constants.js';
import { APPEARANCES } from '../config/souls.js';
import { recalcStats, computeDaoHanh, clearHeavyWound } from '../entities/player.js';
import { getCanonicalLocalPlayerAppearance } from '../render/characterAppearanceRegistry.js';
import { getEquipmentItemIconSrc } from '../render/equipmentSetIcons.js';
import { getPlayerOutfitSprite, getPlayerWeaponSprite } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab, getCommerceNavTabs, handleCommerceNavTab, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { canAffordSpiritStones, spendSpiritStones, addCanonicalGold, spendCanonicalKnb, getCanonicalCurrencies, formatSpiritStones, normalizeSingleStoneHaPham } from './currencyStore.js';
import { isRighteousNpcBlocked, getRighteousNpcPriceMultiplier, useTinhTamDan } from './pkKarmaSystem.js';
import { THUONG, DIAMOND_SHOP_PRICES, calcSellPrice, getBreakthroughItemForLevel } from '../config/balanceConstants.js';
import { openSectClaimPreview } from './openWorldSect.js';
import { openVisualInventory } from './inventoryUI.js';

export { MAX_BAG, addItemToBag, canAddItemToBag };
const PAGE_SIZE = 25;
const MOB_PAGE_SIZE = 20;

let bagPage = 0;
let whPage = 0;
let bagViewTab = 'bag'; // 'bag' | 'warehouse'
let bagFilter = 'all'; // 'all' | 'gear' | 'pill' | 'manual' | 'material' | 'equipped'
let mobWhSource = 'warehouse'; // 'warehouse' | 'bag' on mobile Warehouse view
let selectedRef = null; // { source: 'bag' | 'eq' | 'warehouse', key: index | slot }
let subModal = null; // null | 'stronger'
let equipFlashFlag = false;

export function maybeDropLoot(G, enemy) {
  if (!G || !G.P || !enemy) return null;
  // STRICT ANTI-DOUBLE-DROP LAW: Inside ANY Dungeon, loot is rolled 100% on PostgreSQL Server!
  if (G.dungeon) return null;

  // STRICT DIAMOND LAW: 0% free Kim Cương from overworld mobs/elites/bosses!
  // NORMAL MOBS: STRICT 20% TOTAL DROP GATE (90% stackable low-grade raw materials / 10% low-grade gear, weapon, or beginner manual; ZERO finished pills!)
  if (!enemy.boss && !enemy.elite) {
    const dropped = rollMobItemDrop(enemy.lv || G.P?.lv || 1);
    if (!dropped) return null;
    if (addItemToBag(G.P, dropped)) {
      if (dropped.dropCategory !== 'raw_material') {
        G.say(`Nhặt được ${dropped.n} (${RARITY_NAMES[dropped.t] || 'Phàm Phẩm'}) — Bấm Túi (I) để xem.`, 3.5);
        audio.playPickup();
      }
      // Batched dirty mark only — NEVER trigger per-kill DB RPC!
      if (typeof G.scheduleDebouncedSave === 'function') {
        G.scheduleDebouncedSave('mob_loot', 4000);
      }
    }
    return dropped;
  }

  // WORLD BOSS & ELITE MOBS (Outside Dungeon — distinct high-value sources for alchemy/forging & set gear):
  if (Math.random() < (enemy.boss ? 0.90 : 0.45)) {
    addItemToBag(G.P, makeMaterial('enhance_stone', enemy.boss ? 3 : 1));
  }
  if ((enemy.boss && Math.random() < 0.40) || (enemy.elite && Math.random() < 0.10)) {
    addItemToBag(G.P, makeMaterial('protect_charm', 1));
  }
  if (Math.random() < (enemy.boss ? 0.85 : 0.35)) {
    const lv = enemy.lv || 1;
    const herbKind = lv >= 22 && Math.random() < 0.25 ? 'herb_10000' : lv >= 10 && Math.random() < 0.45 ? 'herb_1000' : 'herb_100';
    addItemToBag(G.P, makeMaterial(herbKind, enemy.boss ? 2 : 1));
  }
  if ((enemy.t === 'wolf' || enemy.t === 'b') && Math.random() < (enemy.boss ? 0.85 : 0.35)) {
    addItemToBag(G.P, makeMaterial('beast_core', 1));
  }
  // Stage 1: World Boss / Elite chance to drop realm-matched Bottleneck Breakthrough Item!
  if ((enemy.boss && Math.random() < 0.35) || (enemy.elite && Math.random() < 0.08)) {
    const eLv = Math.max(7, Math.floor((enemy.lv || G.P?.lv || 7) / 7) * 7);
    const btDef = getBreakthroughItemForLevel(Math.min(105, Math.max(7, eLv)));
    if (btDef) {
      const btMat = makeMaterial(btDef.id, 1);
      if (addItemToBag(G.P, btMat)) {
        G.say(`✨ Rơi vật phẩm đột phá quý hiếm: [${btMat.n}]!`, 4.2);
      }
    }
  }
  const rate = enemy.boss ? 0.90 : 0.32;
  if (Math.random() < rate && G.P.bag.length < MAX_BAG) {
    const tier = Math.min(5, Math.floor((enemy.lv || 1) / 18) + (enemy.boss ? 1 : 0));
    const it = makeItem(tier, null, null, { lv: enemy.lv || G.P?.lv || 10, setChance: enemy.boss ? 0.65 : 0.20 });
    addItemToBag(G.P, it);
    G.say(`Nhặt được ${it.n}${it.setName ? ` [${it.setName}]` : ''} (${RARITY_NAMES[it.t]}) — Bấm Túi (I) để xem.`, 4);
    audio.playPickup();
    return it;
  }
  return null;
}

export function usePotion(G) {
  const { P } = G;
  if (!P || G.pause || G.D || P.pot < 1) return;
  const curedWound = clearHeavyWound(P);
  if (P.hp >= P.mhp && !curedWound) return;
  P.pot--;
  if (curedWound) recalcStats(P);
  const heal = Math.round(P.mhp * 0.42);
  P.hp = Math.min(P.mhp, P.hp + heal);
  audio.playHeal();
  G.FX.push({ k: 'r', x: P.x, y: P.y, r: 54, c: '#69f0ae', life: 0.5, m: 0.5 });
  G.FX.push({ k: 't', x: P.x, y: P.y - 24, txt: curedWound ? `+${heal} · Hết Trọng Thương` : `+${heal}`, c: '#69f0ae', life: 0.85, m: 0.85 });
}

export function openBag(G, initialTab = 'bag') {
  if (!G.P || G.D) return;
  openVisualInventory(G, initialTab);
}

function matchesBagFilter(it) {
  if (!it) return false;
  if (bagFilter === 'all') return true;
  if (bagFilter === 'gear') return EQUIP_SLOTS.includes(it.s);
  if (bagFilter === 'pill') return it.s === 'consumable' || it.isCraftedPill || it.kind === 'crafted_pill' || it.kind === 'furnace';
  if (bagFilter === 'manual') return it.kind === 'pill_recipe' || it.kind === 'manual' || it.kind === 'xp_scroll' || it.s === 'manual';
  if (bagFilter === 'material') return it.s === 'material' || it.kind === 'seed' || it.kind === 'fishing_rod' || it.kind === 'sect_claim_flag';
  return true;
}

function renderEquipSlotCell(P, slot, extraClass = '') {
  const it = P.eq ? P.eq[slot] : null;
  const col = it ? ITEM_COLORS[it.t] : '#a9936d';
  const iconSrc = it ? getEquipmentItemIconSrc(it) : `assets/sprites/${SLOT_ICONS[slot]}.png`;
  const isSel = selectedRef && selectedRef.source === 'eq' && selectedRef.key === slot;
  return `<button type="button" class="ui-slot-btn ${extraClass} ${it ? 'filled' : 'empty'} ${isSel ? 'selected' : ''}" data-eqslot="${slot}" style="--rcol:${col}" title="${SLOTS[slot]}">
    <img src="${iconSrc}" alt="${SLOTS[slot]}" class="${it ? '' : 'ghost-ico'}" style="object-fit:contain">
    ${it && it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
    <span class="ui-slot-lbl">${SLOTS[slot]}</span>
  </button>`;
}

function renderInspectorHtml(G) {
  const { P } = G;
  if (!selectedRef) {
    return `<div class="ui-inspector-empty">
      <div style="font-size:28px;margin-bottom:6px">🎒</div>
      <b>Chọn một vật phẩm</b>
      <div style="margin-top:4px;font-size:12px">Nhấp vào trang bị đang mặc, ô trong Túi Đồ hoặc Kho Đồ để xem thông số, so sánh lực chiến và thao tác.</div>
    </div>`;
  }
  let it = null;
  if (selectedRef.source === 'bag') it = P.bag[selectedRef.key];
  else if (selectedRef.source === 'eq') it = P.eq[selectedRef.key];
  else if (selectedRef.source === 'warehouse') it = (P.warehouse || [])[selectedRef.key];
  if (!it) {
    return `<div class="ui-inspector-empty">Vật phẩm không còn tồn tại.</div>`;
  }

  const col = ITEM_COLORS[it.t] || '#3B3328';
  const isGear = EQUIP_SLOTS.includes(it.s);
  const req = isGear ? checkItemRequirements(P, it) : { ok: true, reasons: [] };
  const curEq = isGear && P.eq ? P.eq[it.s] : null;
  const statLines = formatItemStats(it);

  let diffHtml = '';
  if (isGear && selectedRef.source !== 'eq') {
    const delta = itemPowerScore(it) - (curEq ? itemPowerScore(curEq) : 0);
    if (delta > 0) diffHtml = `<div class="tt-diff up">▲ Lực chiến +${delta * 5} so với đồ đang mặc</div>`;
    else if (delta < 0) diffHtml = `<div class="tt-diff down">▼ Lực chiến ${delta * 5} so với đồ đang mặc</div>`;
    else diffHtml = `<div class="tt-diff eq">= Lực chiến tương đương đồ đang mặc</div>`;
  }

  const reqHtml = req.reasons.length > 0
    ? `<div class="tt-reqs">
        <div class="tt-sec-lbl">Yêu cầu trang bị:</div>
        ${req.reasons.map((r) => `<div class="tt-req ${r.met ? 'met' : 'unmet'}">${r.met ? '✓' : '✕'} ${r.label} (Hiện có: ${r.cur})</div>`).join('')}
      </div>`
    : (isGear ? `<div class="tt-reqs"><div class="tt-req met">✓ Không yêu cầu chỉ số</div></div>` : '');

  const missingMsg = !req.ok
    ? `<div class="tt-lock-warn">Chưa đủ điều kiện: ${req.reasons.filter((r) => !r.met).map((r) => `${r.label} (hiện ${r.cur})`).join(', ')}</div>`
    : '';

  let actions = '';
  if (selectedRef.source === 'eq') {
    actions = `<button type="button" class="ui-btn ui-btn-gold" data-act="unequip:${selectedRef.key}">Tháo về túi</button>`;
  } else if (selectedRef.source === 'warehouse') {
    actions = `<button type="button" class="ui-btn ui-btn-gold" data-act="take_wh:${selectedRef.key}">⬅ Lấy ra túi</button>`;
  } else {
    const primaryLabel = isGear ? 'Trang bị' : it.kind === 'sect_claim_flag' ? '🚩 Cắm Cờ' : it.kind === 'pill_recipe' ? 'Học Công Thức' : it.kind === 'furnace' ? 'Trang Bị Đan Lô' : it.kind === 'fishing_rod' ? 'Trang Bị Cần' : it.kind === 'seed' ? 'Xem Hạt Giống' : 'Sử dụng';
    const canPin = isItemQuickAssignable(it);
    actions = `
      <button type="button" class="ui-btn ui-btn-gold" data-act="use_bag:${selectedRef.key}"${!req.ok ? ' disabled' : ''}>${primaryLabel}</button>
      ${canPin ? `<button type="button" class="ui-btn ui-btn-jade" data-act="pin_quick:${selectedRef.key}">📌 Ô Nhanh</button>` : ''}
      <button type="button" class="ui-btn ui-btn-sec" data-act="store_wh:${selectedRef.key}">Cất Kho</button>
      <button type="button" class="ui-btn ui-btn-danger" data-act="sell_bag:${selectedRef.key}">Bán (${formatSpiritStones(it.price || 18)})</button>
    `;
  }

  return `<div class="ui-inspector">
    <div class="ui-inspector-head" style="--rcol:${col}">
      <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
      <div style="min-width:0;flex:1">
        <div style="font-size:14.5px;font-weight:800;color:${col}">${it.n}</div>
        <div style="font-size:11.5px;color:#6e4e2e;margin-top:2px">${RARITY_NAMES[it.t] || 'Phàm Phẩm'} · ${SLOTS[it.s] || 'Vật phẩm'}${it.stack > 1 ? ` · SL: ${it.stack}` : ''}</div>
      </div>
      <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="close_tt" title="Bỏ chọn" style="width:32px;height:32px;min-width:32px;min-height:32px;border-radius:50%;padding:0">✕</button>
    </div>
    <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px;font-size:12.5px">
      <div class="tt-stats">${statLines.map((l) => `<div>• ${l}</div>`).join('')}</div>
      ${diffHtml}
      ${reqHtml}
      ${missingMsg}
    </div>
    <div class="ui-inspector-actions">${actions}</div>
  </div>`;
}

function renderStrongerOverlay(G) {
  if (subModal !== 'stronger') return '';
  const { P } = G;
  const tips = [];
  if ((P.statPts || 0) > 0) {
    tips.push({
      t: `Còn ${P.statPts} Điểm Tiềm Năng chưa cộng!`,
      d: 'Mở tab Thuộc Tính để cộng vào Sức Mạnh / Linh Lực / Thể Chất giúp tăng ngay Đạo Hạnh.',
      act: 'go_profile', btn: 'Cộng điểm ngay',
    });
  }
  const betterIdx = P.bag.findIndex((it) => {
    if (!EQUIP_SLOTS.includes(it.s)) return false;
    if (!checkItemRequirements(P, it).ok) return false;
    const cur = P.eq[it.s];
    return itemPowerScore(it) > (cur ? itemPowerScore(cur) : 0);
  });
  if (betterIdx >= 0) {
    const bit = P.bag[betterIdx];
    tips.push({
      t: `Có trang bị mạnh hơn trong túi: ${bit.n}`,
      d: `Ô ${SLOTS[bit.s]} có thể nâng cấp ngay để tăng Đạo Hạnh.`,
      act: `use_bag:${betterIdx}`, btn: 'Mặc ngay',
    });
  }
  const need = xpNeed(P.lv, P);
  if (P.xp >= need && P.lv < MAX_LV) {
    tips.push({
      t: `Đã đủ Tu Vi đột phá lên ${realmLabel(P.lv + 1)}!`,
      d: 'Bấm nút Đột Phá (phím B) để tăng Cảnh Giới & nhận +5 Điểm Tiềm Năng.',
      act: 'close_sub', btn: 'Đã hiểu',
    });
  }
  const emptyRings = (P.rings || []).slice(0, P.lv >= 19 ? 4 : 3).filter((r) => r == null).length;
  if (emptyRings > 0) {
    tips.push({
      t: `Còn ${emptyRings} ô Hồn Hoàn trống`,
      d: 'Hãy săn Hồn Thú dã ngoại và hấp thụ Hồn Hoàn phát sáng để mở khóa Hồn Kỹ mới.',
      act: 'close_sub', btn: 'Đã hiểu',
    });
  }
  if (tips.length === 0) {
    tips.push({
      t: 'Tu vi đang ở trạng thái tối ưu!',
      d: 'Hãy khám phá 10 khu vực, chiếm Địa Mạch (+200% Tu Vi) và săn Boss săn trang bị Thiên/Thần Phẩm.',
      act: 'close_sub', btn: 'Tiếp tục tu luyện',
    });
  }
  return `<div class="ui-suboverlay">
    <div class="ui-suboverlay-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <strong style="color:#9A6300;font-size:15px">⚡ Gợi Ý Tăng Đạo Hạnh (Mạnh Hơn)</strong>
        <button type="button" class="ui-close-btn" data-act="close_sub" style="width:32px;height:32px;min-width:32px;min-height:32px">✕</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${tips.map((tp) => `
          <div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name">${tp.t}</div>
              <div class="ui-city-sub">${tp.d}</div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="${tp.act}">${tp.btn}</button>
          </div>`).join('')}
      </div>
    </div>
  </div>`;
}

function buildBagGridCells(P) {
  const filteredEntries = [];
  for (let i = 0; i < P.bag.length; i++) {
    if (matchesBagFilter(P.bag[i])) filteredEntries.push({ idx: i, it: P.bag[i] });
  }
  const start = bagPage * PAGE_SIZE;
  let html = '';
  for (let i = 0; i < PAGE_SIZE; i++) {
    const entry = bagFilter === 'all' ? (P.bag[start + i] ? { idx: start + i, it: P.bag[start + i] } : null) : (filteredEntries[start + i] || null);
    if (!entry) {
      html += `<div class="ui-bag-cell empty"></div>`;
      continue;
    }
    const { idx, it } = entry;
    const col = ITEM_COLORS[it.t] || '#3B3328';
    const isGear = EQUIP_SLOTS.includes(it.s);
    const req = isGear ? checkItemRequirements(P, it) : { ok: true };
    const cur = isGear && P.eq ? P.eq[it.s] : null;
    const isBetter = isGear && req.ok && itemPowerScore(it) > (cur ? itemPowerScore(cur) : 0);
    const isSel = selectedRef && selectedRef.source === 'bag' && selectedRef.key === idx;
    html += `<button type="button" class="ui-bag-cell filled ${isSel ? 'selected' : ''}" data-bagidx="${idx}" style="--rcol:${col}" title="${it.n}">
      <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
      ${it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
      ${it.stack > 1 ? `<span class="xx-stack">${it.stack}</span>` : ''}
      ${!req.ok ? `<span class="xx-badge-lock" title="Chưa đủ điều kiện">🔒</span>` : isBetter ? `<span class="xx-badge-up" title="Mạnh hơn đồ đang mặc">▲</span>` : ''}
    </button>`;
  }
  return html;
}

function renderMobileInspectorHtml(G) {
  const { P } = G;
  let it = null;
  if (selectedRef?.source === 'bag') it = P.bag[selectedRef.key];
  else if (selectedRef?.source === 'eq') it = P.eq?.[selectedRef.key];
  else if (selectedRef?.source === 'warehouse') it = (P.warehouse || [])[selectedRef.key];
  if (!it) {
    return `<div class="mob-inspector" style="justify-content:center;align-items:center;text-align:center;color:#4D391F;font-size:11.5px;padding:8px">
      Chạm vào một vật phẩm bên trái để xem chỉ số &amp; thao tác.
    </div>`;
  }
  const col = ITEM_COLORS[it.t] || '#3B3328';
  const isGear = EQUIP_SLOTS.includes(it.s);
  const req = isGear ? checkItemRequirements(P, it) : { ok: true, reasons: [] };
  const curEq = isGear && P.eq ? P.eq[it.s] : null;
  const statLines = formatItemStats(it).slice(0, 4);
  let diffHtml = '';
  if (isGear && selectedRef.source !== 'eq') {
    const delta = itemPowerScore(it) - (curEq ? itemPowerScore(curEq) : 0);
    if (delta > 0) diffHtml = `<span style="color:#146630;font-weight:800">▲ +${delta * 5} LC</span>`;
    else if (delta < 0) diffHtml = `<span style="color:#A31616;font-weight:800">▼ ${delta * 5} LC</span>`;
  }
  const unmet = !req.ok ? req.reasons.filter((r) => !r.met).map((r) => r.label).join(', ') : '';

  let actions = '';
  if (selectedRef.source === 'eq') {
    actions = `<button type="button" class="ui-btn ui-btn-gold" data-act="unequip:${selectedRef.key}">Tháo về túi</button>`;
  } else if (selectedRef.source === 'warehouse') {
    actions = `<button type="button" class="ui-btn ui-btn-gold" data-act="take_wh:${selectedRef.key}">⬅ Lấy ra túi</button>`;
  } else {
    const primaryLabel = isGear ? 'Mặc' : it.kind === 'sect_claim_flag' ? 'Cắm Cờ' : it.kind === 'pill_recipe' ? 'Học' : it.kind === 'furnace' ? 'Dùng Lô' : it.kind === 'fishing_rod' ? 'Cầm Cần' : 'Dùng';
    const canPin = isItemQuickAssignable(it);
    actions = `
      <button type="button" class="ui-btn ui-btn-gold" data-act="use_bag:${selectedRef.key}"${!req.ok ? ' disabled' : ''}>${primaryLabel}</button>
      ${canPin ? `<button type="button" class="ui-btn ui-btn-jade" data-act="pin_quick:${selectedRef.key}">📌 Nhanh</button>` : ''}
      <button type="button" class="ui-btn ui-btn-sec" data-act="store_wh:${selectedRef.key}">Cất Kho</button>
      <button type="button" class="ui-btn ui-btn-danger" data-act="sell_bag:${selectedRef.key}">Bán (${it.price || 18})</button>
    `;
  }

  return `<div class="mob-inspector">
    <div class="ui-inspector-head" style="--rcol:${col}">
      <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
      <div style="min-width:0;flex:1">
        <div style="font-size:12.5px;font-weight:800;color:${col};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.n}${it.enh > 0 ? ` +${it.enh}` : ''}</div>
        <div style="font-size:10.5px;color:#4D391F;display:flex;gap:6px;align-items:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          <span>${RARITY_NAMES[it.t] || 'Phàm'} · ${SLOTS[it.s] || 'Vật phẩm'}${it.stack > 1 ? ` ×${it.stack}` : ''}</span>
          ${diffHtml}
        </div>
      </div>
    </div>
    <div class="mob-inspector-stats">
      ${statLines.map((l) => `<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">• ${l}</div>`).join('')}
      ${unmet ? `<div style="color:#A31616;font-weight:700;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🔒 Thiếu: ${unmet}</div>` : ''}
    </div>
    <div class="mob-inspector-actions">${actions}</div>
  </div>`;
}

function renderBag(G) {
  const { P, sp } = G;
  const isMob = isMobilePopupViewport();
  const daoHanh = computeDaoHanh(P);
  const canonicalApp = getCanonicalLocalPlayerAppearance(G);
  const heroShowcasePath = canonicalApp.showcasePath;
  const pantsCol = P.eq && P.eq.pants ? (P.eq.pants.auraColor || ITEM_COLORS[P.eq.pants.t] || '#69f0ae') : null;
  const outfitNames = [];
  if (P.eq && P.eq.armor) outfitNames.push(P.eq.armor.n);
  if (P.eq && P.eq.pants) outfitNames.push(P.eq.pants.n);
  const outfitLabel = outfitNames.length ? outfitNames.join(' + ') : 'Thanh Vân Đạo Bào (Mặc định)';
  const flashCls = equipFlashFlag ? ' equip-flash' : '';
  equipFlashFlag = false;

  let bodyHtml = '';
  if (isMob) {
    // MOBILE 0-SCROLL MASTER-DETAIL 5x4 PAGINATED LAYOUT
    const wh = P.warehouse || [];
    const showingWh = bagViewTab === 'warehouse' && mobWhSource === 'warehouse';
    const showingEq = bagViewTab !== 'warehouse' && bagFilter === 'equipped';

    let leftGridHtml = '';
    let pagerHtml = '';
    if (showingEq) {
      if (!selectedRef || selectedRef.source !== 'eq') {
        const firstSlot = EQUIP_SLOTS.find((s) => P.eq && P.eq[s]);
        if (firstSlot) selectedRef = { source: 'eq', key: firstSlot };
      }
      leftGridHtml = `<div class="mob-bag-grid-4x3">${EQUIP_SLOTS.map((s) => renderEquipSlotCell(P, s)).join('')}</div>`;
      pagerHtml = `<div class="mob-pager">
        <span style="font-size:11px;font-weight:700;color:#3B1E06">Đạo Hạnh: ${daoHanh.toLocaleString('vi-VN')}</span>
        <div style="display:flex;gap:4px">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_stronger">⚡ Mạnh hơn</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="open_appearance">✨ Ngoại hình</button>
        </div>
      </div>`;
    } else if (showingWh) {
      const totalPages = Math.max(1, Math.ceil(Math.max(1, wh.length) / MOB_PAGE_SIZE));
      whPage = Math.max(0, Math.min(whPage, totalPages - 1));
      if (!selectedRef || selectedRef.source !== 'warehouse') {
        if (wh.length > 0) selectedRef = { source: 'warehouse', key: whPage * MOB_PAGE_SIZE < wh.length ? whPage * MOB_PAGE_SIZE : 0 };
      }
      const start = whPage * MOB_PAGE_SIZE;
      const cells = [];
      for (let i = 0; i < MOB_PAGE_SIZE; i++) {
        const idx = start + i;
        const it = wh[idx];
        if (!it) {
          cells.push(`<div class="ui-bag-cell empty"></div>`);
        } else {
          const col = ITEM_COLORS[it.t] || '#3B3328';
          const isSel = selectedRef && selectedRef.source === 'warehouse' && selectedRef.key === idx;
          cells.push(`<button type="button" class="ui-bag-cell filled ${isSel ? 'selected' : ''}" data-whidx="${idx}" style="--rcol:${col}" title="${it.n}">
            <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
            ${it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
            ${it.stack > 1 ? `<span class="xx-stack">${it.stack}</span>` : ''}
          </button>`);
        }
      }
      leftGridHtml = `<div class="mob-bag-grid-5x4">${cells.join('')}</div>`;
      pagerHtml = `<div class="mob-pager">
        <div class="mob-pager-nav">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-whprev="1" ${whPage <= 0 ? 'disabled' : ''}>◀</button>
          <span class="mob-pager-lbl">${whPage + 1}/${totalPages}</span>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-whnext="1" ${whPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
        </div>
        <span style="font-size:11px;font-weight:700;color:#4D391F">Kho: ${wh.length}/25</span>
      </div>`;
    } else {
      const entries = [];
      for (let i = 0; i < P.bag.length; i++) {
        if (bagViewTab === 'warehouse' || matchesBagFilter(P.bag[i])) entries.push({ idx: i, it: P.bag[i] });
      }
      const totalPages = Math.max(1, Math.ceil(Math.max(1, entries.length) / MOB_PAGE_SIZE));
      bagPage = Math.max(0, Math.min(bagPage, totalPages - 1));
      if (!selectedRef || selectedRef.source !== 'bag' || !P.bag[selectedRef.key]) {
        const firstEntry = entries[bagPage * MOB_PAGE_SIZE] || entries[0];
        selectedRef = firstEntry ? { source: 'bag', key: firstEntry.idx } : null;
      }
      const start = bagPage * MOB_PAGE_SIZE;
      const cells = [];
      for (let i = 0; i < MOB_PAGE_SIZE; i++) {
        const entry = entries[start + i] || null;
        if (!entry) {
          cells.push(`<div class="ui-bag-cell empty"></div>`);
          continue;
        }
        const { idx, it } = entry;
        const col = ITEM_COLORS[it.t] || '#3B3328';
        const isGear = EQUIP_SLOTS.includes(it.s);
        const req = isGear ? checkItemRequirements(P, it) : { ok: true };
        const cur = isGear && P.eq ? P.eq[it.s] : null;
        const isBetter = isGear && req.ok && itemPowerScore(it) > (cur ? itemPowerScore(cur) : 0);
        const isSel = selectedRef && selectedRef.source === 'bag' && selectedRef.key === idx;
        cells.push(`<button type="button" class="ui-bag-cell filled ${isSel ? 'selected' : ''}" data-bagidx="${idx}" style="--rcol:${col}" title="${it.n}">
          <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
          ${it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
          ${it.stack > 1 ? `<span class="xx-stack">${it.stack}</span>` : ''}
          ${!req.ok ? `<span class="xx-badge-lock">🔒</span>` : isBetter ? `<span class="xx-badge-up">▲</span>` : ''}
        </button>`);
      }
      leftGridHtml = `<div class="mob-bag-grid-5x4">${cells.join('')}</div>`;
      pagerHtml = `<div class="mob-pager">
        <div class="mob-pager-nav">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-bagprev="1" ${bagPage <= 0 ? 'disabled' : ''}>◀</button>
          <span class="mob-pager-lbl">${bagPage + 1}/${totalPages}</span>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-bagnext="1" ${bagPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
        </div>
        <div style="display:flex;gap:4px">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="sort_bag">Xếp</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="sell_weak">Bán yếu</button>
          ${G.isSafe && G.isSafe() ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_forge">Rèn</button>` : ''}
          ${(G.isSafe && G.isSafe()) || canAlchemyAnywhere(P) ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_alchemy">Đan</button>` : ''}
        </div>
      </div>`;
    }

    const leftTopBar = bagViewTab === 'warehouse'
      ? `<div class="ui-subtabs">
           <button type="button" class="ui-subtab ${mobWhSource === 'warehouse' ? 'active' : ''}" data-mobwhsrc="warehouse">📦 Kho (${wh.length}/25)</button>
           <button type="button" class="ui-subtab ${mobWhSource === 'bag' ? 'active' : ''}" data-mobwhsrc="bag">🎒 Túi (${P.bag.length}/${MAX_BAG})</button>
         </div>`
      : `<div class="ui-subtabs">
           <button type="button" class="ui-subtab ${bagFilter === 'all' ? 'active' : ''}" data-bfilter="all">Tất cả (${P.bag.length})</button>
           <button type="button" class="ui-subtab ${bagFilter === 'gear' ? 'active' : ''}" data-bfilter="gear">Trang bị</button>
           <button type="button" class="ui-subtab ${bagFilter === 'pill' ? 'active' : ''}" data-bfilter="pill">Đan</button>
           <button type="button" class="ui-subtab ${bagFilter === 'manual' ? 'active' : ''}" data-bfilter="manual">Bí Kíp</button>
           <button type="button" class="ui-subtab ${bagFilter === 'material' ? 'active' : ''}" data-bfilter="material">Khác</button>
           <button type="button" class="ui-subtab ${bagFilter === 'equipped' ? 'active' : ''}" data-bfilter="equipped">Đang mặc</button>
         </div>`;

    bodyHtml = `
      <div class="mob-bag-split">
        <section class="ui-panel mob-no-scroll">
          ${leftTopBar}
          ${leftGridHtml}
          ${pagerHtml}
        </section>
        <aside class="ui-panel mob-no-scroll">
          <div id="bagInspectorBody" style="height:100%;min-height:0">${renderMobileInspectorHtml(G)}</div>
        </aside>
      </div>
      ${renderStrongerOverlay(G)}
    `;
  } else {
  const gridHtml = buildBagGridCells(P);
  const pageTabsHtml = [0, 1, 2, 3, 4].map((pg) =>
    `<button type="button" class="ui-page-pill ${pg === bagPage ? 'active' : ''}" data-page="${pg}">${pg + 1}</button>`
  ).join('');

  if (bagViewTab === 'warehouse') {
    const wh = P.warehouse || [];
    const whCells = [];
    for (let i = 0; i < 25; i++) {
      const it = wh[i];
      if (!it) {
        whCells.push(`<div class="ui-bag-cell empty"></div>`);
      } else {
        const col = ITEM_COLORS[it.t] || '#3B3328';
        const isSel = selectedRef && selectedRef.source === 'warehouse' && selectedRef.key === i;
        whCells.push(`<button type="button" class="ui-bag-cell filled ${isSel ? 'selected' : ''}" data-whidx="${i}" style="--rcol:${col}" title="${it.n}">
          <img src="${getEquipmentItemIconSrc(it)}" alt="${it.n}" style="object-fit:contain">
          ${it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
          ${it.stack > 1 ? `<span class="xx-stack">${it.stack}</span>` : ''}
        </button>`);
      }
    }

    bodyHtml = `
      <div class="ui-cols-3-bag">
        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>🎒 Túi Đồ (${P.bag.length}/${MAX_BAG})</span>
            <div class="ui-bag-pages">${pageTabsHtml}</div>
          </div>
          <div class="ui-scroll">
            <div class="ui-grid-5x5">${gridHtml}</div>
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>📦 Kho Đồ Cá Nhân (${wh.length}/25)</span>
            <span style="font-size:11.5px;color:#6e4e2e">An toàn — không bị bán nhầm</span>
          </div>
          <div class="ui-scroll">
            <div class="ui-grid-5x5">${whCells.join('')}</div>
          </div>
        </section>

        <aside class="ui-panel">
          <div class="ui-panel-title">🔍 Chi Tiết &amp; Chuyển Đồ 2 Chiều</div>
          <div id="bagInspectorBody">${renderInspectorHtml(G)}</div>
        </aside>
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="ui-cols-3-bag">
        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>${P.name || 'Tu Sĩ'} · ${realmLabel(P.lv)}</span>
            <span style="font-size:12px;color:#9a540c">Đạo Hạnh <b>${daoHanh.toLocaleString('vi-VN')}</b></span>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            <div class="ui-bag-paperdoll-grid">
              <div class="ui-eq-col">
                ${renderEquipSlotCell(P, 'talisman')}
                ${renderEquipSlotCell(P, 'weapon')}
                ${renderEquipSlotCell(P, 'bracer')}
                ${renderEquipSlotCell(P, 'boots')}
              </div>

              <div class="xx-preview-stage${flashCls}" style="min-height:220px;margin:0">
                <div class="xx-aura-ring"></div>
                <div class="xx-paperdoll">
                  ${pantsCol ? `<div class="xx-pants-aura" style="--pcol:${pantsCol}"></div>` : ''}
                  <img class="xx-hero-img" src="${heroShowcasePath}" data-appearance-key="${canonicalApp.appearanceKey}" alt="Nhân vật">
                </div>
                <div class="xx-outfit-lbl" title="${outfitLabel}">${outfitLabel}</div>
                <div class="xx-soul-tag">${sp.n}</div>
              </div>

              <div class="ui-eq-col">
                ${renderEquipSlotCell(P, 'helm')}
                ${renderEquipSlotCell(P, 'armor')}
                ${renderEquipSlotCell(P, 'pants')}
                ${renderEquipSlotCell(P, 'belt')}
              </div>
            </div>

            <div class="ui-eq-bottom">
              ${renderEquipSlotCell(P, 'ring')}
              ${renderEquipSlotCell(P, 'necklace')}
              ${renderEquipSlotCell(P, 'pendant')}
              ${renderEquipSlotCell(P, 'soulbone')}
            </div>

            <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:4px">
              <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_stronger">⚡ Mạnh hơn</button>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="open_appearance">✨ Ngoại hình</button>
            </div>
          </div>
        </section>

        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>🎒 Ô Túi (${P.bag.length}/${MAX_BAG})</span>
            <div class="ui-subtabs">
              <button type="button" class="ui-subtab ${bagFilter === 'all' ? 'active' : ''}" data-bfilter="all">Tất cả</button>
              <button type="button" class="ui-subtab ${bagFilter === 'gear' ? 'active' : ''}" data-bfilter="gear">Trang bị</button>
              <button type="button" class="ui-subtab ${bagFilter === 'pill' ? 'active' : ''}" data-bfilter="pill">Đan &amp; Lô</button>
              <button type="button" class="ui-subtab ${bagFilter === 'material' ? 'active' : ''}" data-bfilter="material">Nguyên liệu</button>
            </div>
          </div>
          <div class="ui-scroll">
            <div class="ui-grid-5x5">${gridHtml}</div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px solid #d7be8f">
            <div class="ui-bag-pages">${pageTabsHtml}</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${G.isSafe && G.isSafe() ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_forge">🔨 Rèn</button>` : ''}
              ${(G.isSafe && G.isSafe()) || canAlchemyAnywhere(P) ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-act="open_alchemy">🔥 Đan</button>` : ''}
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="sort_bag">Xếp</button>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="open_wh">Kho</button>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-act="sell_weak">Bán yếu</button>
            </div>
          </div>
        </section>

        <aside class="ui-panel">
          <div class="ui-panel-title">🔍 Chi Tiết Vật Phẩm</div>
          <div id="bagInspectorBody">${renderInspectorHtml(G)}</div>
        </aside>
      </div>
      ${renderStrongerOverlay(G)}
    `;
  }
  }

  openPage(G, {
    id: bagViewTab === 'warehouse' ? 'warehouse' : 'bag',
    icon: bagViewTab === 'warehouse' ? '📦' : '🎒',
    title: bagViewTab === 'warehouse' ? 'Kho Đồ Cá Nhân & Chuyển Đồ' : 'Túi Đồ & Trang Bị Tiên Hiệp',
    mobileTitle: bagViewTab === 'warehouse' ? 'Kho Đồ' : 'Túi Đồ',
    subtitle: `Ô túi ${P.bag.length}/${MAX_BAG} · Kho ${(P.warehouse || []).length}/25`,
    theme: 'parchment',
    tabs: getCharacterNavTabs(P),
    activeTab: bagViewTab === 'warehouse' ? 'warehouse' : 'bag',
    onTab: (tabId) => {
      if (tabId === 'bag') { bagViewTab = 'bag'; selectedRef = null; renderBag(G); return; }
      if (tabId === 'warehouse') { bagViewTab = 'warehouse'; selectedRef = null; renderBag(G); return; }
      handleCharacterNavTab(G, tabId);
    },
    bodyHtml,
    footerLeftHtml: `<span class="ui-hk-hint"><b>I</b> Túi Đồ · <b>C</b> Thuộc Tính · <b>K</b> Võ Học · <b>R</b> Cưỡi Thú · <b>ESC</b> Đóng</span>`,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    reopen: () => renderBag(G),
    onEsc: () => {
      if (subModal) { subModal = null; renderBag(G); return true; }
      return false;
    },
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
        audio.playUI();

        if (b.dataset.mobwhsrc) {
          mobWhSource = b.dataset.mobwhsrc;
          selectedRef = null;
          renderBag(G);
          return;
        }
        if (b.dataset.bagprev) { bagPage = Math.max(0, bagPage - 1); selectedRef = null; renderBag(G); return; }
        if (b.dataset.bagnext) { bagPage += 1; selectedRef = null; renderBag(G); return; }
        if (b.dataset.whprev) { whPage = Math.max(0, whPage - 1); selectedRef = null; renderBag(G); return; }
        if (b.dataset.whnext) { whPage += 1; selectedRef = null; renderBag(G); return; }

        if (b.dataset.bfilter) {
          bagFilter = b.dataset.bfilter;
          bagPage = 0;
          selectedRef = null;
          renderBag(G);
          return;
        }
        if (b.dataset.page != null) {
          bagPage = +b.dataset.page;
          selectedRef = null;
          renderBag(G);
          return;
        }
        const updateSelectionInPlace = () => {
          pageEl.querySelectorAll('.ui-bag-cell.selected, .ui-bag-cell.is-selected, .ui-slot-btn.selected, .ui-slot-btn.is-selected').forEach((el) => {
            el.classList.remove('selected', 'is-selected');
          });
          if (selectedRef) {
            let selSelector = '';
            if (selectedRef.source === 'bag') selSelector = `button[data-bagidx="${selectedRef.key}"]`;
            else if (selectedRef.source === 'eq') selSelector = `button[data-eqslot="${selectedRef.key}"]`;
            else if (selectedRef.source === 'warehouse') selSelector = `button[data-whidx="${selectedRef.key}"]`;
            const targetBtn = selSelector ? pageEl.querySelector(selSelector) : null;
            if (targetBtn) targetBtn.classList.add('selected', 'is-selected');
          }
          const inspEl = pageEl.querySelector('#bagInspectorBody');
          if (inspEl) inspEl.innerHTML = isMobilePopupViewport() ? renderMobileInspectorHtml(G) : renderInspectorHtml(G);
        };

        if (b.dataset.bagidx != null) {
          selectedRef = { source: 'bag', key: +b.dataset.bagidx };
          updateSelectionInPlace();
          return;
        }
        if (b.dataset.eqslot) {
          if (P.eq && P.eq[b.dataset.eqslot]) {
            selectedRef = { source: 'eq', key: b.dataset.eqslot };
            updateSelectionInPlace();
          }
          return;
        }
        if (b.dataset.whidx != null) {
          selectedRef = { source: 'warehouse', key: +b.dataset.whidx };
          updateSelectionInPlace();
          return;
        }

        const act = b.dataset.act || '';
        if (act === 'close_tt') { selectedRef = null; updateSelectionInPlace(); return; }
        if (act === 'close_sub') { subModal = null; renderBag(G); return; }
        if (act === 'open_stronger') { subModal = 'stronger'; renderBag(G); return; }
        if (act === 'open_appearance') { openAppearancePicker(G, false); return; }
        if (act === 'open_wh') { bagViewTab = 'warehouse'; selectedRef = null; renderBag(G); return; }
        if (act === 'go_profile') { G.openProfile(); return; }
        if (act === 'open_forge') { G.openForge(); return; }
        if (act === 'open_alchemy') { G.openAlchemy(); return; }

        if (act === 'sort_bag') {
          const merged = [];
          for (const it of P.bag) {
            if (it.s === 'consumable' || it.s === 'material') {
              const ex = merged.find((m) => m.s === it.s && m.kind === it.kind && m.n === it.n);
              if (ex) { ex.stack = (ex.stack || 1) + (it.stack || 1); continue; }
            }
            merged.push(it);
          }
          merged.sort((a, b2) => ((b2.t || 0) - (a.t || 0)) || String(a.s || a.slot || '').localeCompare(String(b2.s || b2.slot || '')) || (itemPowerScore(b2) - itemPowerScore(a)));
          P.bag = merged;
          selectedRef = null;
          G.say('Đã sắp xếp & gộp vật phẩm trong túi!', 2);
          renderBag(G);
          return;
        }

        if (act === 'sell_weak') {
          let gained = 0;
          let count = 0;
          P.bag = P.bag.filter((x) => {
            if (!EQUIP_SLOTS.includes(x.s)) return true;
            const cur = P.eq[x.s];
            if (cur && itemPowerScore(x) <= itemPowerScore(cur)) {
              gained += x.price || 18;
              count++;
              return false;
            }
            return true;
          });
          P.gold += gained;
          selectedRef = null;
          G.say(count > 0 ? `Đã bán ${count} trang bị yếu hơn (+${gained} Linh Thạch).` : 'Không có trang bị yếu hơn đồ đang mặc.', 2.5);
          G.autoSave();
          renderBag(G);
          return;
        }

        if (act.startsWith('unequip:')) {
          const slot = act.slice(8);
          if (P.bag.length >= MAX_BAG) { G.say('Túi đồ đã đầy!', 2.5); return; }
          const it = P.eq[slot];
          if (it) {
            P.eq[slot] = null;
            P.bag.push(it);
            equipFlashFlag = true;
            recalcStats(P);
            G.refreshSkillButtons?.();
            selectedRef = null;
            G.autoSave();
          }
          renderBag(G);
          return;
        }

        if (act.startsWith('pin_quick:')) {
          const idx = +act.slice(10);
          const res = pinBagItemToQuickSlot(P, idx);
          if (res.ok) {
            G.say(`📌 Đã gắn [${res.slot.fullName}] vào Ô Sử Dụng Nhanh #${res.slotIdx + 1}!`, 3);
            audio.playPickup();
            syncQuickUseBar(G, true);
            G.scheduleDebouncedSave?.('quickslot_pin', 1500) || G.autoSave();
          } else {
            G.say(res.error, 2.8);
          }
          renderBag(G);
          return;
        }

        if (act.startsWith('use_bag:')) {
          const idx = +act.slice(8);
          const it = P.bag[idx];
          if (!it) return;
          if (EQUIP_SLOTS.includes(it.s)) {
            const chk = checkItemRequirements(P, it);
            if (!chk.ok) { G.say(`Chưa đủ điều kiện mang ${it.n}!`, 3); return; }
            P.bag.splice(idx, 1);
            if (P.eq[it.s]) P.bag.push(P.eq[it.s]);
            P.eq[it.s] = it;
            equipFlashFlag = true;
            recalcStats(P);
            G.refreshSkillButtons?.();
            audio.playPickup();
            selectedRef = null;
            subModal = null;
            G.autoSave();
            renderBag(G);
          } else if (it.kind === 'sect_claim_flag') {
            closeAllPages(G);
            openSectClaimPreview(G);
            return;
          } else if (it.kind === 'pill_recipe') {
            const res = learnPillRecipe(P, it.recipeId);
            if (!res.ok) {
              G.say(`📜 ${res.error} (Bạn có thể mang bán bản dư này trên Chợ/Sạp!)`, 3.5);
              return;
            }
            G.say(`✨ Đã lĩnh ngộ Công Thức Đan [${res.recipe.name}]! Mở Đan Đường hoặc giao cho Đệ Tử luyện ngay.`, 4);
            audio.playLevelUp?.();
            it.stack = (it.stack || 1) - 1;
            if (it.stack <= 0) { P.bag.splice(idx, 1); selectedRef = null; }
            G.autoSave();
            renderBag(G);
          } else if (it.kind === 'fishing_rod') {
            const res = equipFishingRodById(P, it.rodId);
            if (!res.ok) { G.say(res.error, 2.8); return; }
            G.say(`🎣 Đã trang bị [${res.rod.name}]! Ra bờ sông / ao Gia Viên để câu cá ngay.`, 3.2);
            audio.playPickup();
            syncQuickUseBar(G, true);
            G.autoSave();
            renderBag(G);
          } else if (it.kind === 'seed') {
            const cnt = getTotalSeedCount(P, it.cropId);
            G.say(`🌱 Đang có ${cnt}× ${it.n}. Hãy gắn vào Ô Nhanh hoặc về Gia Viên lại gần ô đất để gieo!`, 3.5);
            renderBag(G);
          } else if (it.kind === 'furnace') {
            const f = FURNACES_32_BY_ID[it.furnaceId];
            if (!f) { G.say('Đan Lô không hợp lệ.', 2.5); return; }
            if (!Array.isArray(P.ownedFurnaces)) P.ownedFurnaces = ['furnace_bronze'];
            if (!P.ownedFurnaces.includes(f.id)) P.ownedFurnaces.push(f.id);
            const holder = findDivineFurnaceHolder(P, f.id, 'player');
            if (holder) {
              G.say(`🔒 Đan Lô Cấp Thần [${f.name}] đang được ${holder.name} trang bị! Hãy đổi lò cho ${holder.name} trước.`, 3.8);
              return;
            }
            P.furnaceId = f.id;
            G.say(`🔥 Đã trang bị Đan Lô [${f.name}] (${f.tierLabel})!`, 3.5);
            audio.playPickup();
            G.autoSave();
            renderBag(G);
          } else if (it.s === 'consumable' || it.isCraftedPill || it.kind === 'crafted_pill') {
            if (it.isCraftedPill || it.kind === 'crafted_pill') {
              const ok = useCraftedPill(G, it);
              if (!ok) return;
            } else if (it.kind === 'hp_pill') {
              const curedWound = clearHeavyWound(P);
              if (curedWound) recalcStats(P);
              const h = Math.round(P.mhp * 0.30);
              P.hp = Math.min(P.mhp, P.hp + h);
              G.say(`Đã dùng ${it.n} (+${h} Sinh Mệnh — Đan Chợ Hạ Phẩm)${curedWound ? ' · Đã hóa giải Trọng Thương!' : ''}.`, 2.8);
              audio.playHeal();
            } else if (it.kind === 'mp_pill') {
              const m = Math.round(P.mmp * 0.35);
              P.mp = Math.min(P.mmp, P.mp + m);
              G.say(`Đã dùng ${it.n} (+${m} Nội Năng — Đan Chợ Hạ Phẩm).`, 2.5);
              audio.playHeal();
            } else if (it.kind === 'tuvi_pill') {
              const toxRes = applyPillToxicityOnConsume(P, 40, 12);
              G.gainXP(toxRes.effectiveGain);
              G.say(`Đã dùng ${it.n} (+${toxRes.effectiveGain} Tu Vi · Hiệu suất ${Math.round(toxRes.efficiency * 100)}% · Đan Độc ${Math.round(toxRes.pillToxicity)}%).`, 2.8);
              audio.playHeal();
            } else if (it.kind === 'xp_scroll') {
              G.gainXP(120);
              G.say(`Lĩnh ngộ ${it.n} (+120 Tu Vi)!`, 3);
              audio.playHeal();
            }
            it.stack = (it.stack || 1) - 1;
            if (it.stack <= 0) { P.bag.splice(idx, 1); selectedRef = null; }
            G.autoSave();
            renderBag(G);
          }
          return;
        }

        if (act.startsWith('store_wh:')) {
          const idx = +act.slice(9);
          if (!P.warehouse) P.warehouse = [];
          if (P.warehouse.length >= 25) { G.say('Kho đồ đã đầy (25/25)!', 2.5); return; }
          const preview = P.bag[idx];
          if (preview && preview.kind === 'furnace' && preview.furnaceId) {
            const holder = findAnyFurnaceHolder(P, preview.furnaceId);
            if (holder) {
              G.say(`🔒 Đan Lô [${preview.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi cất kho.`, 3.8);
              return;
            }
          }
          const it = P.bag.splice(idx, 1)[0];
          if (it) {
            P.warehouse.push(it);
            selectedRef = null;
            G.say(`Đã cất ${it.n} vào Kho Đồ.`, 2);
            G.autoSave();
          }
          renderBag(G);
          return;
        }

        if (act.startsWith('take_wh:')) {
          const idx = +act.slice(8);
          if (P.bag.length >= MAX_BAG) { G.say('Túi đồ đã đầy!', 2.5); return; }
          const it = (P.warehouse || []).splice(idx, 1)[0];
          if (it) {
            P.bag.push(it);
            selectedRef = null;
            G.autoSave();
          }
          renderBag(G);
          return;
        }

        if (act.startsWith('sell_bag:')) {
          const idx = +act.slice(9);
          const preview = P.bag[idx];
          if (!preview) return;
          if (preview.kind === 'furnace' && preview.isDivineUnique) {
            G.say(`🔒 Không thể bán Đan Lô Cấp Thần [${preview.n}] cho tiệm tạp hóa! Hãy bày Sạp hoặc đăng Chợ.`, 4);
            return;
          }
          if (preview.kind === 'furnace' && preview.furnaceId) {
            const holder = findAnyFurnaceHolder(P, preview.furnaceId);
            if (holder) {
              G.say(`🔒 Đan Lô [${preview.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi bán.`, 3.8);
              return;
            }
          }
          const it = P.bag.splice(idx, 1)[0];
          if (it) {
            if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(P, it.furnaceId);
            const unitSell = Math.max(1, Math.floor(Number(it.sellPrice ?? it.price) || 5));
            const gain = unitSell * (it.stack || 1);
            addCanonicalGold(P, gain, 'sell_bag_item');
            selectedRef = null;
            G.say(`Đã bán ${it.n} (+${formatSpiritStones(gain)}).`, 2);
            G.autoSave();
          }
          renderBag(G);
        }
      };
    },
  });
}

export function openAppearancePicker(G, returnToInn = false) {
  const render = () => {
    const maleApp = getCanonicalLocalPlayerAppearance({ ...G, gender: 'male', P: { ...(G.P || {}), gender: 'male' } });
    const femaleApp = getCanonicalLocalPlayerAppearance({ ...G, gender: 'female', P: { ...(G.P || {}), gender: 'female' } });
    const bodyHtml = `
      <div class="ui-panel" style="height:100%">
        <div class="ui-panel-title">✨ Đổi Giới Tính & Tạo Hình Bản Môn ${G.sp?.n || ''} (Miễn Phí)</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <button type="button" class="ui-btn ${G.gender !== 'female' ? 'ui-btn-gold' : 'ui-btn-sec'}" data-gen="male">♂ Tạo Hình Nam (${G.sp?.n || 'Bản Môn'})</button>
          <button type="button" class="ui-btn ${G.gender === 'female' ? 'ui-btn-gold' : 'ui-btn-sec'}" data-gen="female">♀ Tạo Hình Nữ (${G.sp?.n || 'Bản Môn'})</button>
        </div>
        <div style="display:flex;gap:14px;justify-content:center;align-items:center;padding:8px">
          <img src="${maleApp.showcasePath}" data-appearance-key="${maleApp.appearanceKey}" alt="Nam" style="height:128px;object-fit:contain;opacity:${G.gender !== 'female' ? '1' : '0.55'}">
          <img src="${femaleApp.showcasePath}" data-appearance-key="${femaleApp.appearanceKey}" alt="Nữ" style="height:128px;object-fit:contain;opacity:${G.gender === 'female' ? '1' : '0.55'}">
        </div>
      </div>
    `;

    openPage(G, {
      id: 'appearancePicker',
      icon: '✨',
      title: 'Đổi Giới Tính Tạo Hình Bản Môn',
      subtitle: `Giới tính hiện tại: ${G.gender === 'female' ? 'Nữ' : 'Nam'}`,
      theme: 'parchment',
      isSubPage: true,
      onBack: returnToInn ? () => { openShop(G, 'inn'); } : null,
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onMount: (pageEl) => {
        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
          audio.playUI();
          if (b.dataset.gen) {
            G.gender = b.dataset.gen;
            if (G.P) G.P.gender = b.dataset.gen;
            G.appearanceIdx = -1;
            G.appearance = null;
            G.autoSave();
            G.broadcastAppearanceUpdate?.();
            G.say(`Đã đổi sang tạo hình ${G.sp.n} (${G.gender === 'female' ? 'Nữ' : 'Nam'})!`, 3);
            render();
          }
        };
      },
    });
  };
  render();
}

export function openShop(G, type = 'shop') {
  const { P } = G;
  if (!P || G.D) return;
  const inn = type === 'inn';
  const isCamp = typeof type === 'string' && type.startsWith('camp');
  const isMainShop = !inn && !isCamp;
  if (!isCamp && isRighteousNpcBlocked(P)) {
    const msg = '☠️ NPC Chính Đạo từ chối giao dịch với Ma Đầu Đỏ Thẫm! Hãy tới Chợ Đen Huyết Ma Trấn hoặc rửa bớt Sát Khí.';
    G.say?.(msg, 4.5);
    showToast(msg, 'error');
    return;
  }
  const righteousPriceMult = isCamp ? 1.0 : getRighteousNpcPriceMultiplier(P);
  if (isMainShop) {
    if (typeof G.openTradeHub === 'function') return G.openTradeHub('shop');
    import('./tradeHubShell.js').then((m) => m.openTradeHub(G, 'shop')).catch(() => {});
    return;
  }

  let items = [];
  if (isCamp) {
    items = getCampItems(type).map((c) => ({
      label: c.label,
      desc: c.item ? formatItemStats(c.item).join(' · ') : 'Trang bị dã ngoại quý hiếm',
      cat: 'gear',
      icon: c.item ? getEquipmentItemIconSrc(c.item) : 'assets/sprites/items/normal/t1/weapon.png',
      color: ITEM_COLORS[(c.item && c.item.t) || 1] || '#875000',
      cost: c.cost,
      sold: c.sold,
      buy: () => {
        if (P.bag.length >= MAX_BAG) return false;
        P.bag.push(c.item);
        c.item.sold = 1;
        return true;
      },
    }));
    items.push({ label: 'Hồi Huyết Đan x3 (vào Túi)', desc: 'Hồi 30% Sinh Mệnh tức thì khi chiến đấu', cat: 'supply', icon: 'ico_hp_pill', color: '#4caf50', cost: 36, sold: false, buy: () => addItemToBag(P, makeConsumable('hp_pill', 3)) });
    items.push({ label: 'Tụ Khí Đan x3 (vào Túi)', desc: 'Hồi phục Nội Năng nhanh chóng', cat: 'supply', icon: 'ico_mp_pill', color: '#42a5f5', cost: 45, sold: false, buy: () => addItemToBag(P, makeConsumable('mp_pill', 3)) });
  } else if (inn) {
    items = [
      { label: 'Nghỉ ngơi tại phòng thượng hạng', desc: 'Hồi phục 100% Sinh Lực, Nội Năng & hóa giải Trọng Thương tức thì', cat: 'inn', icon: 'ico_hp_pill', color: '#69f0ae', cost: 10, sold: false, buy: () => { const cured = clearHeavyWound(P); if (cured) recalcStats(P); P.hp = P.mhp; P.mp = P.mmp; return true; } },
      { label: 'Nhập định qua đêm (+85 Tu Vi)', desc: 'Tĩnh tâm hấp thu linh khí trong đêm thanh vắng & xóa Trọng Thương', cat: 'inn', icon: 'ico_soul_crystal', color: '#ce93d8', cost: 35, sold: false, buy: () => { const cured = clearHeavyWound(P); if (cured) recalcStats(P); G.gainXP(85); return true; } },
      { label: 'Đổi Giới Tính / Ngoại Hình', desc: 'Chọn tạo hình Bản Môn Nam/Nữ (Miễn phí)', cat: 'inn', icon: 'ico_armor', color: '#ffd97d', cost: 0, sold: false, isAppearance: true, buy: () => true },
    ];
  } else {
    const tShop = Math.min(4, Math.floor(P.lv / 20));
    const starterGear = [
      makeItem(0, 'weapon', 'sword', { allowSet: false }),
      makeItem(0, 'armor', null, { allowSet: false }),
    ];
    const realmGear = [
      ...WEAPON_TYPES.slice(0, 4).map((wt) => makeItem(Math.max(1, tShop), 'weapon', wt)),
      makeItem(Math.max(1, tShop), 'armor'),
      makeItem(Math.max(1, tShop), 'talisman'),
    ];
    const supremeGear = makeItem(5, 'weapon', 'sword', { setId: 'SET_24' });
    supremeGear.buyPrice = 15000 * THUONG; // 15.000 Thượng Phẩm (Siêu Tuyệt Phẩm đại gia!)
    supremeGear.sellPrice = calcSellPrice(supremeGear.buyPrice, 0.30);
    supremeGear.price = supremeGear.sellPrice;

    items = [
      // TẦNG HẠ PHẨM (5 – 90 Hạ Phẩm — Tân Thủ & Dân Cày Hàng Ngày)
      { label: 'Đan Hồi Huyết nhanh (+1 phím H)', desc: 'Bổ sung trực tiếp vào bình thuốc phím H', cat: 'supply', icon: 'ico_hp_pill', color: '#ef9a9a', cost: 10, sold: false, buy: () => { P.pot++; return true; } },
      { label: 'Hồi Huyết Đan (Sơ Cấp · 30% Sinh Mệnh) x1', desc: 'Vào Túi Đồ · Dùng khi giao tranh', cat: 'supply', icon: 'ico_hp_pill', color: '#69f0ae', cost: 12, sold: false, buy: () => addItemToBag(P, makeConsumable('hp_pill', 1)) },
      { label: 'Tụ Khí Đan (Sơ Cấp · 35% Nội Năng) x1', desc: 'Vào Túi Đồ · Hồi nhanh Nội Năng', cat: 'supply', icon: 'ico_mp_pill', color: '#42a5f5', cost: 15, sold: false, buy: () => addItemToBag(P, makeConsumable('mp_pill', 1)) },
      { label: 'Linh Thảo Trăm Năm x2', desc: 'Dược liệu cơ bản cho Luyện Đan', cat: 'supply', icon: 'ico_herb_100', color: '#81c784', cost: 30, sold: false, buy: () => addItemToBag(P, makeMaterial('herb_100', 2)) },
      { label: 'Tụ Linh Đan (+40 Tu Vi)', desc: 'Vào Túi Đồ · Tăng nhanh Tu Vi', cat: 'supply', icon: 'assets/sprites/items/misc/cons_tuvi_pill.png', color: '#ce93d8', cost: 45, sold: false, buy: () => addItemToBag(P, makeConsumable('tuvi_pill', 1)) },
      { label: 'Đá Cường Hóa x5', desc: 'Nguyên liệu rèn & đập đồ +1..+15 tại Lò Rèn (15 Hạ/viên)', cat: 'supply', icon: 'ico_enhance_stone', color: '#90caf9', cost: 75, sold: false, buy: () => addItemToBag(P, makeMaterial('enhance_stone', 5)) },
      // TẦNG THƯỢNG PHẨM (1 – 15.000 Thượng Phẩm)
      { label: 'Ngộ Đạo Cổ Quyển (+120 Tu Vi)', desc: 'Vào Túi Đồ · Đọc để lĩnh ngộ Tu Vi', cat: 'supply', icon: 'assets/sprites/items/misc/cons_xp_scroll.png', color: '#ffab91', cost: 2 * THUONG, sold: false, buy: () => addItemToBag(P, makeConsumable('xp_scroll', 1)) },
      { label: 'Bùa Bảo Hộ x1', desc: 'Chống tụt cấp khi cường hóa +7..+15', cat: 'supply', icon: 'ico_protect_charm', color: '#ffd54f', cost: 4 * THUONG, sold: false, buy: () => addItemToBag(P, makeMaterial('protect_charm', 1)) },
      { label: '🚩 Lá Cờ Chiếm Đất (Lập Sơn Môn)', desc: 'Cắm cờ khoanh vùng địa phận Sơn Môn ngoài Đại Lục', cat: 'supply', icon: 'sect_claim_flag', color: '#A31616', cost: 15 * THUONG, sold: false, buy: () => addItemToBag(P, makeMaterial('sect_claim_flag', 1)) },
      { label: `Cường hóa Giáp nền tảng cấp ${P.ar + 1}`, desc: 'Tăng vĩnh viễn chỉ số phòng thủ nền tảng', cat: 'supply', icon: 'ico_armor', color: '#80cbc4', cost: (3 + P.ar * 6) * THUONG, sold: P.ar >= 6, buy: () => { P.ar++; recalcStats(P); return true; } },
      { label: `Cường hóa Pháp Khí nền tảng cấp ${P.wp + 1}`, desc: 'Tăng vĩnh viễn sức mạnh Pháp Khí nền tảng', cat: 'supply', icon: 'visual_wpn_1', color: '#ffcc80', cost: (4 + P.wp * 8) * THUONG, sold: P.wp >= 6, buy: () => { P.wp++; recalcStats(P); return true; } },
      // TẦNG KIM CƯƠNG (10 – 1.200 KC)
      { label: '⚡ Phù Bảo Hộ Lôi Kiếp (Kim Cương)', desc: 'Giảm 35% sát thương Lôi Kiếp trong 180s khi Độ Kiếp', cat: 'supply', icon: 'assets/sprites/items/misc/cons_trib_charm.png', color: '#0288D1', cost: 0, diamondCost: DIAMOND_SHOP_PRICES.tribulationCharm, sold: false, buy: () => {
        if (!P.pillBuffs) P.pillBuffs = {};
        P.pillBuffs.tribResist = { pct: 35, t: 180 };
        return true;
      } },
      // TRANG BỊ TÂN THỦ (HẠ PHẨM) + TRANG BỊ THEO CẢNH GIỚI + SIÊU TUYỆT PHẨM (THƯỢNG PHẨM)
      ...starterGear.map((it) => ({
        label: `${it.n} (Tân Thủ)`,
        desc: `${RARITY_NAMES[it.t]} · ${SLOTS[it.s]} · ${formatItemStats(it).slice(0, 3).join(', ')}`,
        cat: 'gear',
        icon: getEquipmentItemIconSrc(it),
        color: ITEM_COLORS[it.t] || '#3B3328',
        cost: it.buyPrice || 60,
        sold: false,
        buy: () => addItemToBag(P, it),
      })),
      ...realmGear.map((it) => ({
        label: `${it.n}`,
        desc: `${RARITY_NAMES[it.t]} · ${SLOTS[it.s]} · ${formatItemStats(it).slice(0, 3).join(', ')}`,
        cat: 'gear',
        icon: getEquipmentItemIconSrc(it),
        color: ITEM_COLORS[it.t] || '#875000',
        cost: it.buyPrice || 400,
        sold: false,
        buy: () => addItemToBag(P, it),
      })),
      {
        label: `👑 ${supremeGear.n} (Siêu Tuyệt Phẩm)`,
        desc: `${RARITY_NAMES[5]} · ${supremeGear.setName} · ${formatItemStats(supremeGear).slice(0, 3).join(', ')}`,
        cat: 'gear',
        icon: getEquipmentItemIconSrc(supremeGear),
        color: ITEM_COLORS[5],
        cost: supremeGear.buyPrice,
        sold: false,
        buy: () => addItemToBag(P, supremeGear),
      },
    ];
  }

  const renderCard = (x, idx) => {
    if (righteousPriceMult > 1 && x.cost > 0 && !x._karmaPriced) {
      x.cost = normalizeSingleStoneHaPham(Math.round(x.cost * righteousPriceMult));
      x._karmaPriced = true;
    }
    const priceLabel = x.sold
      ? 'Đã mua / Tối đa'
      : x.diamondCost > 0
        ? `💎 ${x.diamondCost.toLocaleString('vi-VN')} Kim Cương`
        : x.cost === 0
          ? 'Miễn phí'
          : formatSpiritStones(x.cost);
    return `
    <div class="ui-city-item" style="border-left:3px solid ${x.color || '#d4af37'}">
      <div class="ui-city-info">
        <div class="ui-city-name" style="color:${x.color || '#f4ece0'}">${x.label}</div>
        <div class="ui-city-sub">${x.desc || ''}</div>
      </div>
      <button type="button" class="ui-btn ui-btn-xs ${x.sold ? 'ui-btn-sec' : x.diamondCost > 0 ? 'ui-btn-jade' : x.cost === 0 ? 'ui-btn-jade' : 'ui-btn-gold'}" data-shop-idx="${idx}" ${x.sold ? 'disabled' : ''}>
        ${priceLabel}
      </button>
    </div>
  `;
  };

  let bodyHtml = '';
  if (isMainShop) {
    const supplies = items.map((x, i) => ({ x, i })).filter((o) => o.x.cat !== 'gear');
    const gears = items.map((x, i) => ({ x, i })).filter((o) => o.x.cat === 'gear');
    bodyHtml = `
      <div class="ui-grid-2-eq">
        <section class="ui-panel">
          <div class="ui-panel-title">🧪 Đan Dược, Nguyên Liệu & Cường Hóa (${supplies.length})</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${supplies.map(({ x, i }) => renderCard(x, i)).join('')}
          </div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">⚔️ Trang Bị Tụ Bảo Các — Phẩm Theo Cảnh Giới (${gears.length})</div>
          <div style="font-size:12px;color:#524331;margin-bottom:4px">
            Trang bị được tuyển chọn tương xứng cảnh giới <b>${realmLabel(P.lv)}</b>. Túi hiện tại: <b>${P.bag.length}/${MAX_BAG}</b> ô.
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${gears.map(({ x, i }) => renderCard(x, i)).join('')}
          </div>
        </section>
      </div>
    `;
  } else {
    bodyHtml = `
      <section class="ui-panel" style="height:100%">
        <div class="ui-panel-title">${inn ? '🛏️ Dịch Vụ Quán Trọ Thanh Vân' : '⛺ Hàng Hóa Lều Thương Nhân'}</div>
        <div style="font-size:12.5px;color:#524331;margin-bottom:6px">
          ${inn ? 'Hồi phục sinh lực, nhập định qua đêm hoặc đổi diện mạo Võ Hồn miễn phí.' : `Vật phẩm đặc sản dã ngoại · Túi đồ: ${P.bag.length}/${MAX_BAG} ô.`}
        </div>
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
          ${items.map((x, i) => renderCard(x, i)).join('')}
        </div>
      </section>
    `;
  }

  openPage(G, {
    id: isMainShop ? 'commerce_shop' : `shop_${type}`,
    icon: inn ? '🏮' : isMainShop ? '⚖️' : '⛺',
    title: inn ? 'Quán Trọ Thanh Vân' : isMainShop ? 'Thương Hội — Tụ Bảo Các' : 'Lều Thương Nhân Dã Ngoại',
    subtitle: `Đan hồi nhanh (H): ${P.pot} · Túi: ${P.bag.length}/${MAX_BAG}`,
    theme: 'ink',
    tabs: isMainShop ? getCommerceNavTabs(G) : [],
    activeTab: isMainShop ? 'shop' : '',
    onTab: isMainShop ? (tabId) => handleCommerceNavTab(G, tabId) : null,
    bodyHtml,
    footerLeftHtml: `<span class="ui-hk-hint">Mua bán tức thì · Tự động lưu sau mỗi giao dịch</span>`,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button[data-shop-idx]');
        if (!b) return;
        audio.playUI();
        const x = items[+b.dataset.shopIdx];
        if (!x || x.sold) return;
        if (x.isAppearance) {
          openAppearancePicker(G, true);
          return;
        }
        if (x.diamondCost > 0) {
          if (getCanonicalCurrencies(P).knb < x.diamondCost) {
            showToast(`⚠ Không đủ ${x.diamondCost} Kim Cương!`, 'error');
            return;
          }
          const ok = x.buy();
          if (ok === false) {
            showToast(`⚠ Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error');
            return;
          }
          spendCanonicalKnb(P, x.diamondCost, 'shop_buy_diamond');
        } else {
          if (!canAffordSpiritStones(P, x.cost)) {
            showToast(`⚠ Cần ${formatSpiritStones(x.cost)}!`, 'error');
            return;
          }
          const ok = x.buy();
          if (ok === false) {
            showToast(`⚠ Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`, 'error');
            return;
          }
          if (x.cost > 0) spendSpiritStones(P, x.cost, 'shop_buy_spirit_stones');
        }
        audio.playPickup();
        showToast(`✅ Đã mua ${x.label}!`, 'success');
        G.autoSave();
        openShop(G, type);
      };
    },
  });
}
