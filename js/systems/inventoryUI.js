// ============================================================================
// VISUAL PAPER-DOLL + 5-COLUMN INVENTORY UI (`Bối Bao · Nhân Vật` — v2.5.0)
//
// Layout Architecture:
//   - Top Header Bar (1 row): Title, Realm, Live Currencies, Large Close [✕]
//   - Left Half (~48%): 6+6 Paper-Doll Equipment Slots + Full-Body 1:7 Hero
//     Portrait (`hero_showcase_<arch>.png`) on glowing Xianxia array + Live
//     `LỰC CHIẾN` Badge + Compact Bottom Utilities (Pháp Bảo / Hồn Hoàn / Chỉ Số)
//   - Right Half (~45%): 1-Row Filter Tabs (`Tất cả | Thường Dùng | Trang Bị |
//     Tạp Mục`) + Strict 5-Column Icon Grid + Bottom Toolbar (`Sắp Xếp`,
//     `Luyện Kim` with strict Epic/Divine/Locked/Furnace protection!)
//   - Far-Right Vertical Rail (~7%): `Bối Bao | Kho | Nhân Vật | Võ Học | Cài Đặt`
//   - Floating Interactive Item Popover on opposite side of clicked slot with
//     direct green/red stat diffs & 1-tap actions (Mặc Ngay / Tháo Ra / Sử Dụng /
//     Mở Rương / Cất Kho / Khóa Đồ / Bán).
// ============================================================================

import {
  MAX_BAG,
  EQUIP_SLOTS,
  SLOTS,
  SLOT_ICONS,
  ITEM_COLORS,
  RARITY_NAMES,
  WEAPON_TYPE_META,
  checkItemRequirements,
  itemPowerScore,
  formatItemStats,
  getEnhancedItemStats,
} from '../config/items.js';
import { realmLabel } from '../config/constants.js';
import { recalcStats, computeDaoHanh, getDetailedStats, clearHeavyWound } from '../entities/player.js';
import { useTinhTamDan } from './pkKarmaSystem.js';
import { getCanonicalLocalPlayerAppearance } from '../render/characterAppearanceRegistry.js';
import { getEquipmentItemIconSrc, getSetBadgeInfo } from '../render/equipmentSetIcons.js';
import { normalizeVisibilityPrefs, getCultivationAuraProfile } from '../render/cultivationAuraSystem.js';
import { findDivineFurnaceHolder, findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { learnPillRecipe } from '../config/pillRecipes100.js';
import { FURNACES_32_BY_ID } from '../config/furnaces.js';
import { useCraftedPill } from './alchemy.js';
import { applyPillToxicityOnConsume } from '../config/cultivationTalents.js';
import { equipFishingRodById } from './lifeSkills.js';
import { getTotalSeedCount } from './farming.js';
import { isItemQuickAssignable, pinBagItemToQuickSlot, syncQuickUseBar } from './quickUse.js';
import { openSectClaimPreview } from './openWorldSect.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast, isMobilePopupViewport, replaceChildrenAtomic } from '../core/uiManager.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';
import { getSetDefinition, computeEquippedSetBonuses } from '../data/equipmentSets40.js';
import { addCanonicalGold, formatSpiritStones } from './currencyStore.js';

export const PAPERDOLL_LEFT_SLOTS = ['talisman', 'weapon', 'bracer', 'helm', 'armor', 'belt'];
export const PAPERDOLL_RIGHT_SLOTS = ['ring', 'necklace', 'pendant', 'pants', 'boots', 'soulbone'];
export const WAREHOUSE_CAPACITY = 25;

let _mode = 'bag'; // 'bag' | 'warehouse'
let _filter = 'all'; // 'all' | 'usable' | 'gear' | 'misc'
let _whSubMode = 'warehouse'; // 'warehouse' | 'bag_to_wh'
let _mobPage = 0; // Mobile zero-scroll 5x3 (15-slot) pagination
let _selected = null; // { source: 'bag'|'eq'|'warehouse', key: number|string, side: 'left'|'right' }
let _confirmSalvage = false;
let _showQuickStats = false;
let _equipFlash = false;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  return v.toLocaleString('vi-VN');
}

export function computeCombatPower(P) {
  if (!P) return 0;
  // Direct unified combat power tied to player stats + Dao Hanh so every equip/unequip delta is immediate & accurate
  const dh = computeDaoHanh(P);
  return Math.max(0, Math.round(dh));
}

export function isItemOpenableChest(it) {
  if (!it) return false;
  return Boolean(
    it.kind === 'chest'
    || it.kind === 'gift_box'
    || it.kind === 'reward_chest'
    || it.icon === 'ico_chest'
    || /rương|hộp quà/i.test(String(it.n || ''))
  );
}

export function isItemUsableType(it) {
  if (!it) return false;
  return Boolean(
    it.s === 'consumable'
    || it.isCraftedPill
    || it.kind === 'crafted_pill'
    || it.kind === 'hp_pill'
    || it.kind === 'mp_pill'
    || it.kind === 'tuvi_pill'
    || it.kind === 'xp_scroll'
    || it.kind === 'pill_recipe'
    || it.kind === 'rare_skill_book'
    || it.kind === 'sect_claim_flag'
    || it.kind === 'furnace'
    || it.kind === 'fishing_rod'
    || isItemOpenableChest(it)
  );
}

export function matchesVisualBagFilter(it, filter = 'all') {
  if (!it) return false;
  if (filter === 'all') return true;
  if (filter === 'gear') return EQUIP_SLOTS.includes(it.s);
  if (filter === 'usable') return isItemUsableType(it);
  if (filter === 'misc') return !EQUIP_SLOTS.includes(it.s) && !isItemUsableType(it);
  return true;
}

/**
 * Check if a bag item is eligible for 1-tap `Luyện Kim / Phân Giải`:
 * STRICTLY PROTECTS:
 *  - Locked items (`it.locked === true`)
 *  - Epic / Legend / Divine (`t >= 3` or `isDivineUnique`)
 *  - Furnaces, Sect Claim Flags, Pill Recipes, Fishing Rods, Chests, Consumables, Seeds
 *  - Non-equipment materials
 * Only salvages common/uncommon (`t <= 1`) surplus equipment (`EQUIP_SLOTS`).
 */
export function isSalvageableByLuyenKim(P, it) {
  if (!it || !EQUIP_SLOTS.includes(it.s)) return false;
  if (it.locked || it.isDivineUnique || it.isDivine) return false;
  if ((it.t || 0) >= 2) return false; // Protect Rare (2), Epic (3), Legend (4), Divine (5)!
  if (it.kind === 'furnace' || it.kind === 'sect_claim_flag' || it.kind === 'fishing_rod' || it.kind === 'pill_recipe') return false;
  if ((it.enh || 0) > 0) return false; // Never auto-salvage enhanced gear!
  return true;
}

export function previewLuyenKimSalvage(P) {
  const bag = Array.isArray(P?.bag) ? P.bag : [];
  let count = 0;
  let goldGain = 0;
  for (let i = 0; i < bag.length; i++) {
    if (isSalvageableByLuyenKim(P, bag[i])) {
      count += 1;
      goldGain += Math.max(12, Math.round((bag[i].price || 18) * 0.85));
    }
  }
  return { count, goldGain };
}

export function executeLuyenKimSalvage(G) {
  const P = G?.P;
  if (!P || !Array.isArray(P.bag)) return { count: 0, goldGain: 0 };
  let count = 0;
  let goldGain = 0;
  P.bag = P.bag.filter((it) => {
    if (isSalvageableByLuyenKim(P, it)) {
      count += 1;
      goldGain += Math.max(12, Math.round((it.price || 18) * 0.85));
      return false;
    }
    return true;
  });
  if (count > 0) {
    addCanonicalGold(P, goldGain, 'luyen_kim_salvage');
    G.scheduleDebouncedSave?.('luyen_kim_salvage', 1200) || G.autoSave?.();
  }
  return { count, goldGain };
}

function slotHasStrongerInBag(P, slot) {
  if (!P || !Array.isArray(P.bag)) return false;
  const cur = P.eq?.[slot] || null;
  const curScore = cur ? itemPowerScore(cur) : 0;
  return P.bag.some((it) => it && it.s === slot && checkItemRequirements(P, it).ok && itemPowerScore(it) > curScore);
}

function buildDirectStatDiffRows(it, curEq) {
  const stNew = it?.stats ? getEnhancedItemStats(it) : (it || {});
  const stOld = curEq ? (curEq.stats ? getEnhancedItemStats(curEq) : curEq) : null;
  const pick = (st, key) => {
    if (!st) return 0;
    if (key === 'physicalPower') return Number(st.physicalPower != null ? st.physicalPower : (st.atk || 0));
    if (key === 'magicPower') return Number(st.magicPower != null ? st.magicPower : (st.skillAtk || 0));
    if (key === 'physicalDef') return Number(st.physicalDef != null ? st.physicalDef : (st.def || 0));
    if (key === 'magicDef') return Number(st.magicDef != null ? st.magicDef : (st.def ? Math.round(st.def * 0.85) : 0));
    return Number(st[key] || 0);
  };
  const STAT_KEYS = [
    ['physicalPower', 'Sức Mạnh Vật Lý', ''],
    ['magicPower', 'Sức Mạnh Ma Pháp', ''],
    ['physicalDef', 'Giáp Vật Lý', ''],
    ['magicDef', 'Kháng Phép', ''],
    ['hp', 'Sinh Mệnh', ''],
    ['mp', 'Nội Năng', ''],
    ['guard', 'Cương Khí', ''],
    ['crit', 'Tỉ Lệ Chí Mạng', '%'],
    ['critDmg', 'Sát Thương Chí Mạng', '%'],
    ['lifeSteal', 'Hút Sinh Mệnh', '%'],
    ['manaSteal', 'Hút Nội Năng', '%'],
    ['armorPen', 'Xuyên Giáp', '%'],
    ['magicPen', 'Xuyên Kháng', '%'],
    ['cdr', 'Giảm Hồi Chiêu', '%'],
    ['attackSpeed', 'Tốc Đánh', 'pct100'],
    ['dodge', 'Né Tránh', '%'],
    ['hpRegen', 'Hồi Sinh Mệnh/giây', ''],
    ['mpRegen', 'Hồi Nội Năng/giây', ''],
    ['reflectPct', 'Phản Sát Thương', '%'],
    ['dmgReduction', 'Giảm Sát Thương Nhận', '%'],
    ['spd', 'Tốc Độ', ''],
  ];
  const rows = [];
  for (let i = 0; i < STAT_KEYS.length; i++) {
    const [k, label, unit] = STAT_KEYS[i];
    const vNew = pick(stNew, k);
    const vOld = stOld ? pick(stOld, k) : 0;
    if (vNew === 0 && vOld === 0) continue;
    const diff = vNew - vOld;
    const fmtVal = (v) => {
      if (unit === 'pct100') return `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
      if (unit === '%') return `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}%`;
      return `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}`;
    };
    let diffHtml = '';
    if (curEq) {
      if (diff > 0) diffHtml = `<span class="jx-diff-up">${fmtVal(diff)} ▲</span>`;
      else if (diff < 0) diffHtml = `<span class="jx-diff-down">${fmtVal(diff)} ▼</span>`;
    }
    rows.push(`<div class="jx-stat-row"><span>${label}: <b>${fmtVal(vNew)}</b></span>${diffHtml}</div>`);
  }
  if (rows.length === 0) {
    const fallback = formatItemStats(it);
    for (let i = 0; i < fallback.length; i++) {
      rows.push(`<div class="jx-stat-row"><span>${esc(fallback[i])}</span></div>`);
    }
  }
  return rows.join('');
}

function renderPaperDollSlot(P, slot) {
  const it = P.eq ? P.eq[slot] : null;
  const col = it ? (ITEM_COLORS[it.t] || '#C89B4B') : '#B79862';
  const iconSrc = it ? getEquipmentItemIconSrc(it) : `assets/sprites/${SLOT_ICONS[slot]}.png`;
  const setBadge = it ? getSetBadgeInfo(it) : null;
  const isSel = _selected && _selected.source === 'eq' && _selected.key === slot;
  const hasUp = slotHasStrongerInBag(P, slot);
  const isCrippled = Boolean(it && it.crippled);
  const badgeTxt = isCrippled
    ? 'TÀN PHẾ'
    : it
      ? (it.enh > 0 ? `+${it.enh}` : (it.t >= 5 ? 'Thần' : `Bậc ${(it.t || 0) + 1}`))
      : '';

  return `<button type="button" class="jx-eq-slot ${it ? 'filled' : 'empty'} ${isSel ? 'selected' : ''}${setBadge ? ' is-set-piece' : ''}" data-eqslot="${slot}" style="--rcol:${isCrippled ? '#dc2626' : col}${setBadge ? `;--setcol:${setBadge.color}` : ''}${isCrippled ? ';border:2px solid #dc2626;box-shadow:inset 0 0 12px rgba(220,38,38,0.45)' : ''}" title="${SLOTS[slot]}${it ? `: ${it.n}${isCrippled ? ' [TÀN PHẾ — Vô Hiệu Chỉ Số, chuộc tại Lò Rèn]' : ''}` : ' (Trống)'}">
    <img src="${iconSrc}" alt="${SLOTS[slot]}" style="object-fit:contain${isCrippled ? ';filter:grayscale(0.75) opacity(0.7)' : ''}">
    ${badgeTxt ? `<span class="jx-slot-enh" style="${isCrippled ? 'background:#b91c1c;color:#fff' : ''}">${badgeTxt}</span>` : ''}
    ${hasUp ? `<span class="jx-slot-updot" title="Có trang bị mạnh hơn trong túi"></span>` : ''}
    <span class="jx-slot-lbl">${SLOTS[slot]}</span>
  </button>`;
}

function renderVisualBagCells(P) {
  const isWhMode = _mode === 'warehouse';
  const isMob = isMobilePopupViewport();
  const fullList = isWhMode && _whSubMode === 'warehouse'
    ? (P.warehouse || []).map((it, idx) => ({ it, idx, src: 'warehouse' }))
    : (P.bag || [])
        .map((it, idx) => ({ it, idx, src: 'bag' }))
        .filter((e) => (isWhMode ? true : matchesVisualBagFilter(e.it, _filter)));

  const perPage = isMob ? 15 : Math.max(25, Math.ceil(Math.max(fullList.length, 25) / 5) * 5);
  const totalPages = isMob ? Math.max(1, Math.ceil(Math.max(fullList.length, 15) / 15)) : 1;
  if (_mobPage >= totalPages) _mobPage = totalPages - 1;
  if (_mobPage < 0) _mobPage = 0;
  const startIdx = isMob ? _mobPage * 15 : 0;
  const list = isMob ? fullList.slice(startIdx, startIdx + 15) : fullList;
  const minSlots = isMob ? 15 : (isWhMode ? WAREHOUSE_CAPACITY : perPage);
  const cells = [];

  for (let i = 0; i < minSlots; i++) {
    const entry = list[i];
    if (!entry || !entry.it) {
      cells.push(`<div class="jx-bag-cell empty" aria-hidden="true"></div>`);
      continue;
    }
    const { it, idx, src } = entry;
    const col = ITEM_COLORS[it.t] || '#C89B4B';
    const isGear = EQUIP_SLOTS.includes(it.s);
    const curEq = isGear && P.eq ? P.eq[it.s] : null;
    const isStronger = isGear && checkItemRequirements(P, it).ok && itemPowerScore(it) > (curEq ? itemPowerScore(curEq) : 0);
    const isSel = _selected && _selected.source === src && _selected.key === idx;
    const isOpenable = isItemOpenableChest(it);
    const isUsable = !isGear && !isOpenable && isItemUsableType(it);

    let tlBadge = '';
    if (it.t >= 5 || it.isDivineUnique) tlBadge = `<span class="jx-b-tl divine">Thần</span>`;
    else if (it.enh > 0) tlBadge = `<span class="jx-b-tl">+${it.enh}</span>`;
    else if (isGear) tlBadge = `<span class="jx-b-tl">Bậc ${(it.t || 0) + 1}</span>`;

    let trBadge = '';
    if (it.locked) trBadge = `<span class="jx-b-tr lock" title="Đã khóa">🔒</span>`;
    else if (isStronger) trBadge = `<span class="jx-b-tr up" title="Mạnh hơn trang bị đang mặc">▲</span>`;

    let blBadge = '';
    if (isOpenable) blBadge = `<span class="jx-b-bl openable">Mở</span>`;
    else if (isUsable) blBadge = `<span class="jx-b-bl">Dùng</span>`;

    const stackBadge = (it.stack || 1) > 1 ? `<span class="jx-b-br">×${it.stack}</span>` : '';
    const dataAttr = src === 'warehouse' ? `data-whidx="${idx}"` : `data-bagidx="${idx}"`;

    cells.push(`<button type="button" class="jx-bag-cell filled ${isSel ? 'selected' : ''}${it.setId ? ' is-set-piece' : ''}" ${dataAttr} style="--rcol:${col}" title="${esc(it.n)}">
      <img src="${getEquipmentItemIconSrc(it)}" alt="${esc(it.n)}" style="object-fit:contain">
      ${tlBadge}${trBadge}${blBadge}${stackBadge}
    </button>`);
  }
  return { html: cells.join(''), totalPages, curPage: _mobPage + 1, isMob };
}

function renderFloatingPopover(G) {
  if (!_selected) return '';
  const { P } = G;
  let it = null;
  if (_selected.source === 'bag') it = P.bag?.[_selected.key];
  else if (_selected.source === 'eq') it = P.eq?.[_selected.key];
  else if (_selected.source === 'warehouse') it = P.warehouse?.[_selected.key];
  if (!it) return '';

  const col = ITEM_COLORS[it.t] || '#C89B4B';
  const isGear = EQUIP_SLOTS.includes(it.s);
  const curEq = isGear && P.eq ? P.eq[it.s] : null;
  const req = isGear ? checkItemRequirements(P, it) : { ok: true, reasons: [] };
  const sideClass = _selected.source === 'eq' ? 'side-right' : 'side-left';

  let deltaBanner = '';
  if (isGear && _selected.source !== 'eq') {
    const delta = (itemPowerScore(it) - (curEq ? itemPowerScore(curEq) : 0)) * 5;
    if (delta > 0) deltaBanner = `<div class="jx-pop-delta-banner up">▲ Lực Chiến +${fmtNum(delta)} so với đồ đang mặc</div>`;
    else if (delta < 0) deltaBanner = `<div class="jx-pop-delta-banner down">▼ Lực Chiến ${fmtNum(delta)} so với đồ đang mặc</div>`;
    else deltaBanner = `<div class="jx-pop-delta-banner eq">= Lực Chiến tương đương đồ đang mặc</div>`;
  }

  const wpnMeta = (it.weaponType || it.wtype) && WEAPON_TYPE_META?.[it.weaponType || it.wtype] ? ` · ${WEAPON_TYPE_META[it.weaponType || it.wtype].label || WEAPON_TYPE_META[it.weaponType || it.wtype].name}` : '';
  const statsHtml = isGear && _selected.source !== 'eq'
    ? buildDirectStatDiffRows(it, curEq)
    : buildDirectStatDiffRows(it, null);

  let setBonusHtml = '';
  if (it.setId) {
    const setDef = getSetDefinition(it.setId);
    if (setDef) {
      const eqSetInfo = computeEquippedSetBonuses(P.eq);
      const wornCount = eqSetInfo.counts[setDef.id] || 0;
      const act2 = wornCount >= 2;
      const act4 = wornCount >= 4;
      setBonusHtml = `<div class="jx-pop-setbox" style="margin-top:6px;padding:6px 8px;border-radius:6px;background:#FFF7DF;border:1px solid #C89B4B;font-size:11px;line-height:1.45">
        <div style="font-weight:800;color:#7C1D12">✦ ${esc(setDef.name)} (${wornCount}/4 món)</div>
        <div style="color:${act2 ? '#146630' : '#6e5c45'};font-weight:${act2 ? '800' : '500'}">${act2 ? '✓' : '○'} (2/2): ${esc(setDef.bonus2?.label || '')}</div>
        <div style="color:${act4 ? '#104B8C' : '#6e5c45'};font-weight:${act4 ? '800' : '500'}">${act4 ? '✓' : '○'} (4/4): ${esc(setDef.bonus4?.label || '')}</div>
      </div>`;
    }
  }

  const reqHtml = req.reasons.length > 0
    ? `<div class="jx-pop-reqs">${req.reasons.map((r) => `<div class="${r.met ? 'met' : 'unmet'}">${r.met ? '✓' : '✕'} ${esc(r.label)} (Hiện: ${r.cur})</div>`).join('')}</div>`
    : '';

  let actionsHtml = '';
  if (_selected.source === 'eq') {
    actionsHtml = `
      <button type="button" class="jx-btn jx-btn-gold jx-btn-wide" data-act="unequip:${_selected.key}">Tháo Ra Về Túi</button>
    `;
  } else if (_selected.source === 'warehouse') {
    actionsHtml = `
      <button type="button" class="jx-btn jx-btn-gold jx-btn-wide" data-act="take_wh:${_selected.key}">⬅ Lấy Ra Túi</button>
    `;
  } else {
    const primaryLbl = isGear
      ? '⚔️ Mặc Ngay'
      : isItemOpenableChest(it)
        ? '🎁 Mở Rương'
        : it.kind === 'sect_claim_flag'
          ? '🚩 Cắm Cờ'
          : it.kind === 'pill_recipe'
            ? '📜 Học Công Thức'
            : it.kind === 'rare_skill_book'
              ? '☠️ Lĩnh Ngộ Bí Kíp'
              : it.kind === 'furnace'
              ? '🔥 Trang Bị Đan Lô'
              : it.kind === 'fishing_rod'
                ? '🎣 Trang Bị Cần'
                : '✨ Sử Dụng';
    const canPin = isItemQuickAssignable(it);
    actionsHtml = `
      <button type="button" class="jx-btn jx-btn-gold jx-btn-wide" data-act="use_bag:${_selected.key}"${!req.ok ? ' disabled' : ''}>${primaryLbl}</button>
      ${canPin ? `<button type="button" class="jx-btn jx-btn-jade" data-act="pin_quick:${_selected.key}">📌 Ô Nhanh</button>` : ''}
      <button type="button" class="jx-btn jx-btn-sec" data-act="store_wh:${_selected.key}">📦 Cất Kho</button>
      <button type="button" class="jx-btn jx-btn-sec" data-act="toggle_lock:${_selected.key}">${it.locked ? '🔓 Mở Khóa' : '🔒 Khóa Đồ'}</button>
      <button type="button" class="jx-btn jx-btn-danger jx-btn-wide" style="white-space:normal;line-height:1.25;padding:6px 8px" data-act="sell_bag:${_selected.key}"${it.locked ? ' disabled title="Đồ đã khóa"' : ''}>Bán (${formatSpiritStones(it.price || 18)})</button>
    `;
  }

  return `<div class="jx-popover-backdrop" data-act="close_pop"></div>
  <div class="jx-item-popover ${sideClass}" style="--rcol:${col}" role="dialog" aria-label="Chi tiết vật phẩm">
    <div class="jx-pop-head">
      <div class="jx-pop-ico"><img src="${getEquipmentItemIconSrc(it)}" alt="${esc(it.n)}" style="object-fit:contain"></div>
      <div style="min-width:0;flex:1">
        <div class="jx-pop-name" style="color:${col}">${esc(it.n)}${it.locked ? ' 🔒' : ''}</div>
        <div class="jx-pop-sub">${RARITY_NAMES[it.t] || 'Phàm Phẩm'} · ${SLOTS[it.s] || 'Vật phẩm'}${wpnMeta}${(it.stack || 1) > 1 ? ` · ×${it.stack}` : ''}</div>
      </div>
      <button type="button" class="jx-pop-close" data-act="close_pop" aria-label="Đóng">✕</button>
    </div>
    <div class="jx-pop-body">
      ${deltaBanner}
      <div class="jx-pop-stats">${statsHtml}</div>
      ${setBonusHtml}
      ${reqHtml}
    </div>
    <div class="jx-pop-actions">${actionsHtml}</div>
  </div>`;
}

function renderQuickStatsOverlay(G) {
  if (!_showQuickStats) return '';
  const { P } = G;
  const st = getDetailedStats(P);
  return `<div class="jx-quick-stats-overlay">
    <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #DFC48D;padding-bottom:4px">
      <b>📊 Chỉ Số Nhân Vật (${esc(P.name || 'Tu Sĩ')})</b>
      <button type="button" class="jx-pop-close" data-act="close_qs">✕</button>
    </div>
    <div class="jx-qs-grid">
      <div class="jx-qs-item"><span>Sức Mạnh Vật Lý</span><b style="color:#8A3A00">${fmtNum(st.physicalPower?.total ?? st.atk?.total)}</b></div>
      <div class="jx-qs-item"><span>Sức Mạnh Ma Pháp</span><b style="color:#521B8A">${fmtNum(st.magicPower?.total ?? st.skillAtk?.total)}</b></div>
      <div class="jx-qs-item"><span>Giáp Vật Lý</span><b>${fmtNum(st.physicalDef?.total ?? st.def?.total)}</b></div>
      <div class="jx-qs-item"><span>Kháng Phép</span><b>${fmtNum(st.magicDef?.total ?? st.def?.total)}</b></div>
      <div class="jx-qs-item"><span>Sinh Mệnh</span><b>${fmtNum(P.mhp)}</b></div>
      <div class="jx-qs-item"><span>Nội Năng</span><b>${fmtNum(P.mmp)}</b></div>
      <div class="jx-qs-item"><span>Tỉ Lệ Chí Mạng</span><b>${st.critChance}% (×${st.critDmg}%)</b></div>
      <div class="jx-qs-item"><span>Hút Sinh Mệnh / Nội Năng</span><b>${st.lifeStealPct}% / ${st.manaStealPct}%</b></div>
      <div class="jx-qs-item"><span>Tốc Độ</span><b>${Math.round(st.moveSpd || 180)}</b></div>
      <div class="jx-qs-item"><span>Sức Mạnh</span><b>${P.attrs?.str ?? P.stats?.str ?? 0}</b></div>
      <div class="jx-qs-item"><span>Linh Lực</span><b>${P.attrs?.spi ?? P.stats?.int ?? 0}</b></div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:auto">
      <button type="button" class="jx-btn jx-btn-gold" data-vrail="profile">Mở Bảng Cộng Điểm</button>
    </div>
  </div>`;
}

function saveInventoryChange(G, reason = 'inventory_action') {
  recalcStats(G.P);
  syncQuickUseBar(G, true);
  G.refreshSkillButtons?.();
  G.broadcastAppearanceUpdate?.();
  if (typeof G.scheduleDebouncedSave === 'function') {
    G.scheduleDebouncedSave(reason, 1200);
  } else if (typeof G.autoSave === 'function') {
    G.autoSave();
  }
}

function handleBagUseAction(G, idx) {
  const { P } = G;
  const it = P.bag[idx];
  if (!it) return;

  if (EQUIP_SLOTS.includes(it.s)) {
    const chk = checkItemRequirements(P, it);
    if (!chk.ok) {
      showToast(`Chưa đủ điều kiện mang ${it.n}!`);
      return;
    }
    P.bag.splice(idx, 1);
    if (P.eq[it.s]) P.bag.push(P.eq[it.s]);
    P.eq[it.s] = it;
    _equipFlash = true;
    _selected = null;
    audio.playPickup();
    saveInventoryChange(G, 'equip_item');
    renderVisualInventory(G);
    return;
  }

  if (isItemOpenableChest(it)) {
    const bonusGold = Math.min(45, 8 + ((it.t || 0) + 1) * 7);
    addCanonicalGold(P, bonusGold, 'open_chest');
    it.stack = (it.stack || 1) - 1;
    if (it.stack <= 0) { P.bag.splice(idx, 1); _selected = null; }
    audio.playLevelUp?.();
    G.say(`🎁 Mở ${it.n} nhận +${formatSpiritStones(bonusGold)}!`, 3.2);
    saveInventoryChange(G, 'open_chest');
    renderVisualInventory(G);
    return;
  }

  if (it.kind === 'sect_claim_flag') {
    closeAllPages(G);
    openSectClaimPreview(G);
    return;
  }

  if (it.kind === 'pill_recipe') {
    const res = learnPillRecipe(P, it.recipeId);
    if (!res.ok) { G.say(`📜 ${res.error}`, 3.2); return; }
    G.say(`✨ Đã lĩnh ngộ Công Thức Đan [${res.recipe.name}]!`, 3.5);
    audio.playLevelUp?.();
    it.stack = (it.stack || 1) - 1;
    if (it.stack <= 0) { P.bag.splice(idx, 1); _selected = null; }
    saveInventoryChange(G, 'learn_recipe');
    renderVisualInventory(G);
    return;
  }

  if (it.kind === 'fishing_rod') {
    const res = equipFishingRodById(P, it.rodId);
    if (!res.ok) { G.say(res.error, 2.8); return; }
    G.say(`🎣 Đã trang bị [${res.rod.name}]!`, 3.0);
    audio.playPickup();
    saveInventoryChange(G, 'equip_rod');
    renderVisualInventory(G);
    return;
  }

  if (it.kind === 'tinh_tam_dan') {
    useTinhTamDan(G).then(() => renderVisualInventory(G));
    return;
  }

  if (it.kind === 'seed') {
    const cnt = getTotalSeedCount(P, it.cropId);
    G.say(`🌱 Đang có ${cnt}× ${it.n}. Về Gia Viên lại gần ô đất để gieo trồng!`, 3.2);
    return;
  }

  if (it.kind === 'furnace') {
    const f = FURNACES_32_BY_ID[it.furnaceId];
    if (!f) return;
    if (!Array.isArray(P.ownedFurnaces)) P.ownedFurnaces = ['furnace_bronze'];
    if (!P.ownedFurnaces.includes(f.id)) P.ownedFurnaces.push(f.id);
    const holder = findDivineFurnaceHolder(P, f.id, 'player');
    if (holder) { G.say(`🔒 Đan Lô Cấp Thần đang được ${holder.name} trang bị!`, 3.5); return; }
    P.furnaceId = f.id;
    G.say(`🔥 Đã trang bị Đan Lô [${f.name}]!`, 3.2);
    audio.playPickup();
    saveInventoryChange(G, 'equip_furnace');
    renderVisualInventory(G);
    return;
  }

  if (it.kind === 'manual' || it.s === 'manual') {
    const mid = it.manualId || it.id;
    if (!Array.isArray(P.ownedManuals)) P.ownedManuals = [];
    if (mid && P.ownedManuals.includes(mid)) {
      showToast('Bạn đã lĩnh ngộ công pháp sơ cấp này rồi! Có thể bán hoặc cất kho.', 'info');
      return;
    }
    if (mid) P.ownedManuals.push(mid);
    it.stack = (it.stack || 1) - 1;
    if (it.stack <= 0) { P.bag.splice(idx, 1); _selected = null; }
    G.say?.(`📜 Đã lĩnh ngộ [${it.n}]! Mở Võ Học (K) để xem.`, 3.5);
    audio.playLevelUp?.();
    saveInventoryChange(G, 'learn_low_manual');
    renderVisualInventory(G);
    return;
  }

  if (it.s === 'consumable' || it.isCraftedPill || it.kind === 'crafted_pill') {
    if (it.isCraftedPill || it.kind === 'crafted_pill') {
      const ok = useCraftedPill(G, it);
      if (!ok) return;
    } else if (it.kind === 'hp_pill') {
      const curedWound = clearHeavyWound(P);
      if (curedWound) recalcStats(P);
      const h = Math.round(P.mhp * 0.30);
      P.hp = Math.min(P.mhp, P.hp + h);
      G.say(`Đã dùng ${it.n} (+${h} Sinh Mệnh)${curedWound ? ' · Đã hóa giải Trọng Thương!' : ''}.`, 2.6);
      audio.playHeal();
    } else if (it.kind === 'mp_pill') {
      const m = Math.round(P.mmp * 0.35);
      P.mp = Math.min(P.mmp, P.mp + m);
      G.say(`Đã dùng ${it.n} (+${m} Nội Năng).`, 2.4);
      audio.playHeal();
    } else if (it.kind === 'tuvi_pill') {
      const toxRes = applyPillToxicityOnConsume(P, 40, 12);
      G.gainXP?.(toxRes.effectiveGain);
      G.say(`Đã dùng ${it.n} (+${toxRes.effectiveGain} Tu Vi · Hiệu suất ${Math.round(toxRes.efficiency * 100)}% · Đan Độc ${Math.round(toxRes.pillToxicity)}%).`, 2.8);
      audio.playHeal();
    } else if (it.kind === 'rare_skill_book') {
      const skId = it.skillId || 'summon_skeleton';
      if (!Array.isArray(P.learnedRareSkills)) P.learnedRareSkills = [];
      if (P.learnedRareSkills.includes(skId)) {
        showToast('Bạn đã lĩnh ngộ kỹ năng cực hiếm này rồi!', 'info');
        return;
      }
      P.learnedRareSkills.push(skId);
      if (!Array.isArray(P.learnedSkills)) P.learnedSkills = [];
      if (!P.learnedSkills.includes(skId)) P.learnedSkills.push(skId);
      if (Array.isArray(P.equippedSkills) && !P.equippedSkills[6]) {
        P.equippedSkills[6] = skId;
      }
      it.stack = (it.stack || 1) - 1;
      if (it.stack <= 0) { P.bag.splice(idx, 1); _selected = null; }
      G.refreshSkillButtons?.();
      showToast('☠️ Đã lĩnh ngộ vĩnh viễn kỹ năng cực hiếm [Triệu Hồi Khô Lâu]! (Ô nhanh 7 / Q)', 'success');
      G.say?.('☠️ Đã mở khóa vĩnh viễn kỹ năng [Triệu Hồi Khô Lâu]! Bấm phím 7 / Q để triệu hồi Chiến Binh Khô Lâu!', 4.5);
      audio.playLevelUp?.();
      saveInventoryChange(G, 'learn_rare_skill');
      renderVisualInventory(G);
      return;
    } else if (it.kind === 'xp_scroll') {
      G.gainXP?.(120);
      G.say(`Đã dùng ${it.n} (+120 Tu Vi).`, 2.4);
      audio.playHeal();
    }
    it.stack = (it.stack || 1) - 1;
    if (it.stack <= 0) { P.bag.splice(idx, 1); _selected = null; }
    saveInventoryChange(G, 'use_consumable');
    renderVisualInventory(G);
  }
}

function selectInventoryItemInPlace(G, pageEl, nextSelected) {
  _selected = nextSelected;
  const root = pageEl || (typeof document !== 'undefined' ? document.querySelector('#uiPageBackdrop .ui-page') : null);
  if (!root) {
    renderVisualInventory(G);
    return;
  }
  root.querySelectorAll('.jx-bag-cell.selected, .jx-eq-slot.selected').forEach((n) => n.classList.remove('selected'));
  if (_selected) {
    const selAttr = _selected.source === 'eq'
      ? `[data-eqslot="${_selected.key}"]`
      : _selected.source === 'warehouse'
        ? `[data-whidx="${_selected.key}"]`
        : `[data-bagidx="${_selected.key}"]`;
    const activeBtn = root.querySelector(selAttr);
    if (activeBtn) activeBtn.classList.add('selected');
  }
  const overlaySlot = root.querySelector('.jx-hub-overlay-slot');
  if (overlaySlot) {
    const nextOverlayHtml = renderFloatingPopover(G);
    replaceChildrenAtomic(overlaySlot, nextOverlayHtml);
    overlaySlot._lastOverlayHtml = nextOverlayHtml;
  }
}

export function openVisualInventory(G, initialTab = 'bag') {
  if (!G || !G.P || G.D) return;
  _mode = initialTab === 'warehouse' ? 'warehouse' : 'bag';
  _whSubMode = 'warehouse';
  _mobPage = 0;
  _selected = null;
  _confirmSalvage = false;
  _showQuickStats = false;
  renderVisualInventory(G);
}

export function renderVisualInventory(G) {
  const { P, sp } = G;
  if (!P) return;
  if (!Array.isArray(P.bag)) P.bag = [];
  if (!Array.isArray(P.warehouse)) P.warehouse = [];
  if (!P.eq) P.eq = {};

  const canonicalApp = getCanonicalLocalPlayerAppearance(G);
  const showcasePath = canonicalApp.showcasePath;
  const combatPower = computeCombatPower(P);
  const flashCls = _equipFlash ? ' flash' : '';
  _equipFlash = false;

  const activeFollower = (G.retinue && G.retinue[0]) || (G.companions && G.companions[0]) || null;
  const followerMiniHtml = activeFollower && activeFollower.sprite
    ? `<div class="jx-hero-companion-mini" title="Đồng hành: ${esc(activeFollower.nm || activeFollower.name || 'Đệ Tử')}">
        <img src="assets/sprites/${activeFollower.sprite}.png" alt="Đồng hành">
      </div>`
    : '';

  const salvagePreview = _confirmSalvage ? previewLuyenKimSalvage(P) : null;
  const salvageBannerHtml = _confirmSalvage
    ? `<div class="jx-salvage-bar">
        <span>🔥 Luyện Kim ${salvagePreview.count} đồ thường/tinh (+${formatSpiritStones(salvagePreview.goldGain)} · Giữ nguyên Sử Thi/Thần/Khóa)?</span>
        <div style="display:flex;gap:4px">
          <button type="button" class="jx-btn jx-btn-gold" data-act="confirm_salvage"${salvagePreview.count === 0 ? ' disabled' : ''}>Xác Nhận</button>
          <button type="button" class="jx-btn jx-btn-sec" data-act="cancel_salvage">Hủy</button>
        </div>
      </div>`
    : '';

  const rightHeaderHtml = _mode === 'warehouse'
    ? `<div class="jx-filter-bar">
        <button type="button" class="jx-filter-tab ${_whSubMode === 'warehouse' ? 'active' : ''}" data-whsub="warehouse">📦 Kho (${P.warehouse.length}/${WAREHOUSE_CAPACITY})</button>
        <button type="button" class="jx-filter-tab ${_whSubMode === 'bag_to_wh' ? 'active' : ''}" data-whsub="bag_to_wh">🎒 Chọn Cất Từ Túi (${P.bag.length}/${MAX_BAG})</button>
      </div>`
    : `<div class="jx-filter-bar">
        <button type="button" class="jx-filter-tab ${_filter === 'all' ? 'active' : ''}" data-bfilter="all">Tất cả</button>
        <button type="button" class="jx-filter-tab ${_filter === 'usable' ? 'active' : ''}" data-bfilter="usable">Thường Dùng</button>
        <button type="button" class="jx-filter-tab ${_filter === 'gear' ? 'active' : ''}" data-bfilter="gear">Trang Bị</button>
        <button type="button" class="jx-filter-tab ${_filter === 'misc' ? 'active' : ''}" data-bfilter="misc">Tạp Mục</button>
      </div>`;

  const gridResult = renderVisualBagCells(P);
  const pagerHtml = gridResult.isMob
    ? `<div class="jx-mob-pager">
        <button type="button" class="jx-btn jx-btn-sec jx-pg-btn" data-act="mob_prev"${gridResult.curPage <= 1 ? ' disabled' : ''}>‹</button>
        <span class="jx-pg-txt">${gridResult.curPage}/${gridResult.totalPages}</span>
        <button type="button" class="jx-btn jx-btn-sec jx-pg-btn" data-act="mob_next"${gridResult.curPage >= gridResult.totalPages ? ' disabled' : ''}>›</button>
      </div>`
    : '';

  const vis = normalizeVisibilityPrefs(P.visibilityPrefs);
  const classLine = vis.showRealm ? `${esc(sp?.n || 'Tán Tu')} · ${esc(realmLabel(P.lv || 1))}` : `${esc(sp?.n || 'Tán Tu')}`;
  const auraProf = vis.showAura ? getCultivationAuraProfile(P.lv || 1, !!P.ascended) : null;
  const pedestalStreaksHtml = auraProf
    ? `<div class="jx-pedestal-streaks" aria-hidden="true" style="position:absolute;inset:4px 8px 14px;pointer-events:none;overflow:hidden;z-index:2">${Array.from({ length: Math.min(8, auraProf.wispCount) }, (_, idx) => {
        const leftPct = idx % 2 === 0 ? (8 + idx * 4) : (92 - idx * 4);
        const topPct = 14 + ((idx * 19) % 52);
        const col = idx % 2 === 0 ? auraProf.wispColor : auraProf.accentColor;
        const hPx = 18 + (idx % 3) * 8;
        return `<span style="position:absolute;left:${leftPct}%;top:${topPct}%;width:1.6px;height:${hPx}px;border-radius:2px;opacity:0.68;background:linear-gradient(to top,transparent,${col},transparent)"></span>`;
      }).join('')}</div>`
    : '';

  const bodyHtml = `
        <!-- LEFT HALF (~48%): PAPER-DOLL HERO STAGE -->
        <section class="jx-paperdoll-panel" style="position:relative">
          <div class="jx-paperdoll-grid">
            <div class="jx-eq-col jx-eq-left">
              ${PAPERDOLL_LEFT_SLOTS.map((s) => renderPaperDollSlot(P, s)).join('')}
            </div>

            <div class="jx-hero-stage">
              <div class="jx-hero-nameplate">
                <div class="jx-hero-name">${esc(P.name || 'Tu Sĩ')}</div>
                <div class="jx-hero-class">${classLine}</div>
              </div>

              <div class="jx-hero-figure-wrap">
                <div class="jx-hero-array"></div>
                ${pedestalStreaksHtml}
                <img class="jx-hero-portrait${flashCls}" src="${showcasePath}" data-appearance-key="${canonicalApp.appearanceKey}" alt="${esc(sp?.n || 'Nhân vật')}">
                ${followerMiniHtml}
              </div>

              <div class="jx-cp-badge" id="jxCombatPowerBadge">
                <span>LỰC CHIẾN:</span>
                <span class="cp-val">${fmtNum(combatPower)}</span>
              </div>
            </div>

            <div class="jx-eq-col jx-eq-right">
              ${PAPERDOLL_RIGHT_SLOTS.map((s) => renderPaperDollSlot(P, s)).join('')}
            </div>
          </div>

          <div class="jx-paperdoll-utils" style="justify-content:center">
            <button type="button" class="jx-util-btn" data-act="toggle_qs">📊 Chỉ Số</button>
          </div>

          ${renderQuickStatsOverlay(G)}
        </section>

        <!-- RIGHT HALF (~45%): 5-COLUMN VISUAL BAG GRID -->
        <section class="jx-bag-panel">
          ${rightHeaderHtml}

          <div class="jx-grid-scroll ui-scroll">
            <div class="jx-bag-grid-5" id="jxBagGrid5">
              ${gridResult.html}
            </div>
          </div>

          ${salvageBannerHtml}

          <div class="jx-bag-toolbar">
            <span class="jx-cap-pill">${_mode === 'warehouse' ? `Kho ${P.warehouse.length}/${WAREHOUSE_CAPACITY}` : `Túi ${P.bag.length}/${MAX_BAG}`}</span>
            ${pagerHtml}
            <div class="jx-tb-actions">
              <button type="button" class="jx-btn jx-btn-sec" data-act="sort_bag">⇅ Sắp Xếp</button>
              <button type="button" class="jx-btn jx-btn-gold" data-act="ask_salvage">🔥 Luyện Kim</button>
            </div>
          </div>
        </section>
  `;

  openPersonalHubPage(G, {
    id: _mode === 'warehouse' ? 'warehouse' : 'bag',
    activeTab: _mode === 'warehouse' ? 'warehouse' : 'bag',
    contentClass: 'jx-inv-split',
    icon: _mode === 'warehouse' ? '📦' : '🎒',
    title: _mode === 'warehouse' ? 'Kho Đồ · Nhân Vật' : 'Bối Bao · Nhân Vật',
    mobileTitle: _mode === 'warehouse' ? 'Kho Đồ' : 'Bối Bao',
    bodyHtml,
    overlayHtml: renderFloatingPopover(G),
    onHubTab: (target) => {
      if (target === 'bag') { _mode = 'bag'; _mobPage = 0; _selected = null; _confirmSalvage = false; renderVisualInventory(G); return true; }
      if (target === 'warehouse') { _mode = 'warehouse'; _whSubMode = 'warehouse'; _mobPage = 0; _selected = null; _confirmSalvage = false; renderVisualInventory(G); return true; }
      return false;
    },
    reopen: () => renderVisualInventory(G),
    onEsc: () => {
      if (_selected) { selectInventoryItemInPlace(G, null, null); return true; }
      if (_showQuickStats) { _showQuickStats = false; renderVisualInventory(G); return true; }
      if (_confirmSalvage) { _confirmSalvage = false; renderVisualInventory(G); return true; }
      return false;
    },
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const el = ev.target.closest('button, [data-act="close_pop"]');
        if (!el || el.dataset.hubTab || el.dataset.hubClose) return;
        audio.playUI();

        if (el.dataset.vrail) {
          const target = el.dataset.vrail;
          if (target === 'bag') { _mode = 'bag'; _mobPage = 0; _selected = null; _confirmSalvage = false; renderVisualInventory(G); return; }
          if (target === 'warehouse') { _mode = 'warehouse'; _whSubMode = 'warehouse'; _mobPage = 0; _selected = null; _confirmSalvage = false; renderVisualInventory(G); return; }
          if (target === 'profile') G.openProfile?.();
          else if (target === 'martialArts') G.openMartialArts?.();
          else if (target === 'settings') G.openSettings?.();
          return;
        }

        if (el.dataset.bfilter) {
          _filter = el.dataset.bfilter;
          _mobPage = 0;
          _selected = null;
          renderVisualInventory(G);
          return;
        }
        if (el.dataset.whsub) {
          _whSubMode = el.dataset.whsub;
          _mobPage = 0;
          _selected = null;
          renderVisualInventory(G);
          return;
        }

        if (el.dataset.eqslot) {
          const slot = el.dataset.eqslot;
          if (P.eq && P.eq[slot]) {
            selectInventoryItemInPlace(G, pageEl, { source: 'eq', key: slot, side: 'left' });
          } else {
            showToast(`Ô ${SLOTS[slot]} đang trống — chọn trang bị bên túi để mặc.`);
          }
          return;
        }
        if (el.dataset.bagidx != null) {
          selectInventoryItemInPlace(G, pageEl, { source: 'bag', key: +el.dataset.bagidx, side: 'right' });
          return;
        }
        if (el.dataset.whidx != null) {
          selectInventoryItemInPlace(G, pageEl, { source: 'warehouse', key: +el.dataset.whidx, side: 'right' });
          return;
        }

        const act = el.dataset.act || '';
        if (act === 'mob_prev') { _mobPage = Math.max(0, _mobPage - 1); _selected = null; renderVisualInventory(G); return; }
        if (act === 'mob_next') { _mobPage += 1; _selected = null; renderVisualInventory(G); return; }
        if (act === 'close_inv') { closeAllPages(G); return; }
        if (act === 'close_pop') { selectInventoryItemInPlace(G, pageEl, null); return; }
        if (act === 'toggle_qs') { _showQuickStats = !_showQuickStats; _selected = null; renderVisualInventory(G); return; }
        if (act === 'close_qs') { _showQuickStats = false; renderVisualInventory(G); return; }
        if (act === 'open_forge') { G.openForge?.(); return; }
        if (act === 'open_alchemy') { G.openAlchemy?.(); return; }

        if (act === 'ask_salvage') {
          _confirmSalvage = !_confirmSalvage;
          _selected = null;
          renderVisualInventory(G);
          return;
        }
        if (act === 'cancel_salvage') { _confirmSalvage = false; renderVisualInventory(G); return; }
        if (act === 'confirm_salvage') {
          const res = executeLuyenKimSalvage(G);
          _confirmSalvage = false;
          _selected = null;
          G.say(res.count > 0 ? `🔥 Luyện Kim thành công ${res.count} vật phẩm (+${fmtNum(res.goldGain)} Linh Thạch)!` : 'Không có đồ thường/tinh dư để Luyện Kim.', 2.8);
          renderVisualInventory(G);
          return;
        }

        if (act === 'sort_bag') {
          const merged = [];
          for (const it of P.bag) {
            if (it && (it.s === 'consumable' || it.s === 'material')) {
              const ex = merged.find((m) => m.s === it.s && m.kind === it.kind && m.n === it.n);
              if (ex) { ex.stack = (ex.stack || 1) + (it.stack || 1); continue; }
            }
            if (it) merged.push(it);
          }
          merged.sort((a, b2) => ((b2.t || 0) - (a.t || 0)) || String(a.s || '').localeCompare(String(b2.s || '')) || (itemPowerScore(b2) - itemPowerScore(a)));
          P.bag = merged;
          _selected = null;
          G.say('⇅ Đã sắp xếp & gộp vật phẩm trong Bối Bao!', 2.0);
          saveInventoryChange(G, 'sort_bag');
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('unequip:')) {
          const slot = act.slice(8);
          if (P.bag.length >= MAX_BAG) { showToast('Bối Bao đã đầy!'); return; }
          const it = P.eq[slot];
          if (it) {
            P.eq[slot] = null;
            P.bag.push(it);
            _equipFlash = true;
            _selected = null;
            saveInventoryChange(G, 'unequip_item');
          }
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('use_bag:')) {
          handleBagUseAction(G, +act.slice(8));
          return;
        }

        if (act.startsWith('pin_quick:')) {
          const idx = +act.slice(10);
          const res = pinBagItemToQuickSlot(P, idx);
          if (res.ok) {
            G.say(`📌 Đã gắn [${res.slot.fullName}] vào Ô Nhanh #${res.slotIdx + 1}!`, 2.6);
            audio.playPickup();
            saveInventoryChange(G, 'quickslot_pin');
          } else {
            showToast(res.error);
          }
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('toggle_lock:')) {
          const idx = +act.slice(12);
          const it = P.bag[idx];
          if (it) {
            it.locked = !it.locked;
            showToast(it.locked ? `🔒 Đã khóa ${it.n}` : `🔓 Đã mở khóa ${it.n}`);
            saveInventoryChange(G, 'toggle_lock');
          }
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('store_wh:')) {
          const idx = +act.slice(9);
          if (P.warehouse.length >= WAREHOUSE_CAPACITY) { showToast('Kho Đồ đã đầy (25/25)!'); return; }
          const it = P.bag[idx];
          if (it) {
            P.bag.splice(idx, 1);
            P.warehouse.push(it);
            _selected = null;
            showToast(`📦 Đã cất ${it.n} vào Kho Đồ.`);
            saveInventoryChange(G, 'store_warehouse');
          }
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('take_wh:')) {
          const idx = +act.slice(8);
          if (P.bag.length >= MAX_BAG) { showToast('Bối Bao đã đầy!'); return; }
          const it = P.warehouse[idx];
          if (it) {
            P.warehouse.splice(idx, 1);
            P.bag.push(it);
            _selected = null;
            showToast(`🎒 Đã lấy ${it.n} ra Bối Bao.`);
            saveInventoryChange(G, 'take_warehouse');
          }
          renderVisualInventory(G);
          return;
        }

        if (act.startsWith('sell_bag:')) {
          const idx = +act.slice(9);
          const it = P.bag[idx];
          if (!it) return;
          if (it.locked) { showToast('🔒 Vật phẩm đang khóa, không thể bán!'); return; }
          if (it.kind === 'furnace') {
            const holder = findAnyFurnaceHolder(P, it.furnaceId);
            if (holder) detachFurnaceOwnership(P, it.furnaceId);
          }
          const pr = Math.max(1, Math.floor(Number(it.sellPrice ?? it.price) || 5));
          P.bag.splice(idx, 1);
          addCanonicalGold(P, pr, 'sell_bag_item');
          _selected = null;
          G.say(`🪙 Đã bán ${it.n} (+${formatSpiritStones(pr)}).`, 2.2);
          saveInventoryChange(G, 'sell_item');
          renderVisualInventory(G);
          return;
        }
      };
    },
  });
}
