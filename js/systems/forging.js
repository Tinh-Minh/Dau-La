import { chatService } from '../services/chatService.js';
// v11: Equipment Enhancement (+1 to +15) & 5-Tier Weapon Aura System
// Transparent success/fail table, Protection Charm, Pity (Chúc Phúc) for +13..+15,
// live animated Forge Anvil Canvas + Web Audio API feedback.

import {
  MAX_BAG, EQUIP_SLOTS, SLOTS, SLOT_ICONS, ITEM_COLORS, RARITY_NAMES,
  getEnhancedItemStats, getEnhanceMultiplier, countMaterialInBag, consumeMaterialFromBag,
  makeItem, makeSetItem, makeMaterial, addItemToBag, canAddItemToBag,
} from '../config/items.js';
import { getFullStatLabel, formatSignedStatValue, getMaterialFullName } from '../config/statLabels.js';
import { EQUIPMENT_SETS_40, getSetsByTierOrLevel } from '../data/equipmentSets40.js';
import { getEquipmentItemIconSrc } from '../render/equipmentSetIcons.js';
import { getCanonicalCurrencies, spendCanonicalGold, canAffordSpiritStones, formatSpiritStones, normalizeSingleStoneHaPham } from './currencyStore.js';
import { getFeatureFlag } from '../services/liveOpsService.js';
import { redeemCrippledItem, calcRedeemCrippledCostHa } from './pkKarmaSystem.js';
import { ENHANCE_GOLD_COSTS_HA_PHAM, THUONG } from '../config/balanceConstants.js';
import { ensureEconomyState } from './economyEngine.js';
import { spreadRumor } from './rumorEngine.js';
import { recalcStats, computeDaoHanh } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';

// Target level 1..15 table (costs in totalHaPham: +1 50 Hạ -> +4 3 Thượng -> +7 25 Thượng -> +10 120 Thượng -> +12..14 1.200–4.500 Thượng -> +15 15.000 Thượng)
export const ENHANCE_TABLE = [
  null, // index 0 unused
  { lv: 1,  rate: 100,  stones: 1,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[1],  onFail: 'keep',    pityStep: 0 },
  { lv: 2,  rate: 90,   stones: 2,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[2],  onFail: 'keep',    pityStep: 0 },
  { lv: 3,  rate: 80,   stones: 2,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[3],  onFail: 'keep',    pityStep: 0 },
  { lv: 4,  rate: 70,   stones: 3,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[4],  onFail: 'keep',    pityStep: 0 },
  { lv: 5,  rate: 60,   stones: 4,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[5],  onFail: 'keep',    pityStep: 0 },
  { lv: 6,  rate: 50,   stones: 5,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[6],  onFail: 'keep',    pityStep: 0 },
  { lv: 7,  rate: 40,   stones: 6,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[7],  onFail: 'drop1',   pityStep: 0 },
  { lv: 8,  rate: 32,   stones: 8,  gold: ENHANCE_GOLD_COSTS_HA_PHAM[8],  onFail: 'drop1',   pityStep: 0 },
  { lv: 9,  rate: 25,   stones: 10, gold: ENHANCE_GOLD_COSTS_HA_PHAM[9],  onFail: 'drop1',   pityStep: 0 },
  { lv: 10, rate: 18,   stones: 12, gold: ENHANCE_GOLD_COSTS_HA_PHAM[10], onFail: 'drop1_2', pityStep: 0 },
  { lv: 11, rate: 13,   stones: 15, gold: ENHANCE_GOLD_COSTS_HA_PHAM[11], onFail: 'drop1_2', pityStep: 0 },
  { lv: 12, rate: 9,    stones: 18, gold: ENHANCE_GOLD_COSTS_HA_PHAM[12], onFail: 'drop1_2', pityStep: 0 },
  { lv: 13, rate: 6,    stones: 22, gold: ENHANCE_GOLD_COSTS_HA_PHAM[13], onFail: 'drop1_2', pityStep: 1 },
  { lv: 14, rate: 4,    stones: 28, gold: ENHANCE_GOLD_COSTS_HA_PHAM[14], onFail: 'drop1_2', pityStep: 1 },
  { lv: 15, rate: 2.5,  stones: 35, gold: ENHANCE_GOLD_COSTS_HA_PHAM[15], onFail: 'drop1_2', pityStep: 1 },
];

export const MAX_ENHANCE = 15;

export function getWeaponAuraProfile(enh = 0) {
  const lv = Math.max(0, Math.min(MAX_ENHANCE, enh | 0));
  if (lv <= 0) return { tier: 0, label: 'Chưa cường hóa', color1: null, color2: null, blur: 0, cssClass: '' };
  if (lv <= 3) {
    return {
      tier: 1, label: 'Sơ Quang (+1~+3)',
      color1: '#e0f7fa', color2: '#80deea',
      blur: 8 + lv * 2, cssClass: 'wpn-aura-t1',
    };
  }
  if (lv <= 6) {
    return {
      tier: 2, label: 'Linh Quang (+4~+6)',
      color1: '#69f0ae', color2: '#26c6da',
      blur: 14 + (lv - 3) * 2, cssClass: 'wpn-aura-t2',
    };
  }
  if (lv <= 9) {
    return {
      tier: 3, label: 'Tử Kim Quang (+7~+9)',
      color1: '#ce93d8', color2: '#ffd54a',
      blur: 20 + (lv - 6) * 2.5, cssClass: 'wpn-aura-t3',
    };
  }
  if (lv <= 12) {
    return {
      tier: 4, label: 'Lôi Hỏa Quang (+10~+12)',
      color1: '#ff6d00', color2: '#40c4ff',
      blur: 26 + (lv - 9) * 3, cssClass: 'wpn-aura-t4',
    };
  }
  return {
    tier: 5, label: 'Thần Quang Ngũ Sắc (+13~+15)',
    color1: '#ff1744', color2: '#ffd740',
    blur: 34 + (lv - 12) * 4, cssClass: 'wpn-aura-t5',
  };
}

export function getEnhanceInfo(item, homesteadBonusPct = 0) {
  if (!item || !EQUIP_SLOTS.includes(item.s)) return null;
  const curEnh = Math.max(0, Math.min(MAX_ENHANCE, item.enh || 0));
  if (curEnh >= MAX_ENHANCE) {
    return {
      curEnh, nextEnh: MAX_ENHANCE, isMax: true,
      baseRate: 0, pityBonus: 0, finalRate: 0,
      stonesCost: 0, goldCost: 0, onFail: 'keep',
      failLabel: 'Đã đạt cấp Thần Binh tối đa (+15)',
      canUseCharm: false,
      curMult: getEnhanceMultiplier(curEnh),
      nextMult: getEnhanceMultiplier(curEnh),
    };
  }
  const nextEnh = curEnh + 1;
  const cfg = ENHANCE_TABLE[nextEnh];
  const pityCount = (item.pityLv === nextEnh) ? (item.pity || 0) : 0;
  const pityBonus = cfg.pityStep > 0 ? Math.min(20, pityCount * cfg.pityStep) : 0;
  const finalRate = Math.min(100, Math.round((cfg.rate + pityBonus + homesteadBonusPct) * 10) / 10);
  const failLabel = cfg.onFail === 'keep'
    ? 'Giữ nguyên cấp (chỉ mất nguyên liệu)'
    : cfg.onFail === 'drop1'
      ? 'Tụt 1 cấp (dùng Bùa Bảo Hộ để giữ cấp)'
      : 'Tụt 1–2 cấp (dùng Bùa Bảo Hộ để giữ cấp)';

  return {
    curEnh,
    nextEnh,
    isMax: false,
    baseRate: cfg.rate,
    pityCount,
    pityBonus,
    finalRate,
    stonesCost: cfg.stones,
    goldCost: cfg.gold,
    onFail: cfg.onFail,
    failLabel,
    canUseCharm: cfg.onFail !== 'keep',
    curMult: getEnhanceMultiplier(curEnh),
    nextMult: getEnhanceMultiplier(nextEnh),
  };
}

/**
 * Pure enhancement execution (unit-testable with custom rng).
 */
export function attemptEnhance(P, item, useProtectCharm = false, rng = Math.random, homesteadBonusPct = 0) {
  const info = getEnhanceInfo(item, homesteadBonusPct);
  if (!info || info.isMax) {
    return { ok: false, msg: 'Trang bị đã đạt cường hóa tối đa (+15)!' };
  }

  const haveStones = countMaterialInBag(P, 'enhance_stone');
  if (haveStones < info.stonesCost) {
    return { ok: false, msg: `Cần ${info.stonesCost} Đá Cường Hóa (hiện có ${haveStones}).` };
  }
  if (!canAffordSpiritStones(P, info.goldCost)) {
    return { ok: false, msg: `Cần ${formatSpiritStones(info.goldCost)}.` };
  }

  let usedCharm = false;
  if (useProtectCharm && info.canUseCharm) {
    if (countMaterialInBag(P, 'protect_charm') < 1) {
      return { ok: false, msg: 'Không có Bùa Bảo Hộ trong túi!' };
    }
    consumeMaterialFromBag(P, 'protect_charm', 1);
    usedCharm = true;
  }

  consumeMaterialFromBag(P, 'enhance_stone', info.stonesCost);
  spendCanonicalGold(P, info.goldCost, 'forge_enhance');

  const roll = rng() * 100;
  const prevEnh = info.curEnh;

  if (roll < info.finalRate) {
    item.enh = info.nextEnh;
    item.pity = 0;
    item.pityLv = 0;
    if (item.durability == null) { item.durability = 100; item.maxDurability = 100; }
    ensureEconomyState(P);
    P.reputation.forging = Math.min(1000, (P.reputation.forging || 0) + (item.enh >= 7 ? 20 : 6));
    if (item.enh >= 7) {
      spreadRumor(P, `${P.name || 'Tu Sĩ'} đã rèn thành công [${item.n} +${item.enh}] tại Lò Rèn Thần Binh!`, 'legend', { forging: 15 });
    }
    recalcStats(P);
    return {
      ok: true,
      success: true,
      prevEnh,
      newEnh: item.enh,
      dropped: 0,
      usedCharm,
      rateUsed: info.finalRate,
      msg: `✨ THÀNH CÔNG! ${item.n} đã tăng lên +${item.enh}!`,
    };
  }

  // Failed! Apply pity for +13..+15
  if (ENHANCE_TABLE[info.nextEnh].pityStep > 0) {
    item.pity = (item.pityLv === info.nextEnh ? (item.pity || 0) : 0) + 1;
    item.pityLv = info.nextEnh;
  }

  let dropped = 0;
  if (!usedCharm) {
    if (info.onFail === 'drop1') dropped = 1;
    else if (info.onFail === 'drop1_2') dropped = rng() < 0.45 ? 2 : 1;
    item.enh = Math.max(0, prevEnh - dropped);
  }
  recalcStats(P);

  return {
    ok: true,
    success: false,
    prevEnh,
    newEnh: item.enh || 0,
    dropped,
    usedCharm,
    pityAfter: item.pity || 0,
    rateUsed: info.finalRate,
    msg: dropped > 0
      ? `💥 Thất bại! ${item.n} bị tụt ${dropped} cấp xuống +${item.enh}.`
      : usedCharm
        ? `🛡 Thất bại nhưng Bùa Bảo Hộ đã giữ nguyên +${prevEnh}!`
        : `💨 Thất bại! ${item.n} giữ nguyên +${prevEnh}.`,
  };
}

// =========================================================================
// FORGE MODAL UI + LIVE ANVIL HAMMER ANIMATION
// =========================================================================
let forgeSelectedId = null;
let forgeUseCharm = false;
let forgeLastBanner = '';
let forgeLastOutcome = ''; // 'success' | 'fail' | ''
let forgeRafId = 0;
let forgeAnimState = { active: false, t: 0, outcome: '', particles: [] };

export function stopForgeAnim() {
  if (forgeRafId) {
    cancelAnimationFrame(forgeRafId);
    forgeRafId = 0;
  }
}

function getForgeableItems(P) {
  const list = [];
  if (P.eq) {
    // Prioritize Weapon first!
    const order = ['weapon', ...EQUIP_SLOTS.filter((s) => s !== 'weapon')];
    for (const s of order) {
      if (P.eq[s]) list.push({ item: P.eq[s], equipped: true, slot: s });
    }
  }
  for (const it of (P.bag || [])) {
    if (EQUIP_SLOTS.includes(it.s)) list.push({ item: it, equipped: false, slot: it.s });
  }
  return list;
}

function startForgeCanvasLoop(canvas, item) {
  stopForgeAnim();
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let lastTs = performance.now();

  const tick = (ts) => {
    if (!canvas.isConnected) {
      forgeRafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.008, (ts - lastTs) / 1000));
    lastTs = ts;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h * 0.52;
    const enh = item ? (item.enh || 0) : 0;
    const aura = getWeaponAuraProfile(enh);
    const now = ts * 0.001;

    // Warm forge glow backdrop
    const bgGrad = ctx.createRadialGradient(cx, cy + 10, 8, cx, cy, 96);
    bgGrad.addColorStop(0, aura.color1 ? `${aura.color1}44` : 'rgba(255, 160, 64, 0.25)');
    bgGrad.addColorStop(1, 'rgba(30, 18, 10, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Draw Aura Ring matching current enhancement tier
    if (enh > 0 && aura.color1) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(now * (1.2 + aura.tier * 0.45));
      ctx.strokeStyle = aura.color1;
      ctx.lineWidth = 2 + aura.tier * 0.6;
      ctx.setLineDash(aura.tier >= 4 ? [14, 5, 4, 5] : [10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 44 + aura.tier * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (aura.tier >= 5) {
        // 5-color divine outer halo
        ctx.rotate(-now * 2.4);
        ctx.strokeStyle = '#ffd740';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 62 + Math.sin(now * 6) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Hammer strike animation
    if (forgeAnimState.active) {
      forgeAnimState.t += dt;
      const p = Math.min(1, forgeAnimState.t / 0.55);
      // Draw swinging hammer silhouette
      const ang = p < 0.35 ? -0.9 + (p / 0.35) * 1.1 : 0.2 - ((p - 0.35) / 0.65) * 0.5;
      ctx.save();
      ctx.translate(cx + 42, cy - 28);
      ctx.rotate(ang);
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(-4, -2, 8, 42);
      ctx.fillStyle = '#ff8f00';
      ctx.fillRect(-16, -14, 32, 16);
      ctx.restore();
      if (p >= 1) forgeAnimState.active = false;
    }

    // Update & draw sparks/smoke particles
    const pts = forgeAnimState.particles;
    for (let i = pts.length - 1; i >= 0; i--) {
      const f = pts[i];
      f.life -= dt;
      if (f.life <= 0) { pts.splice(i, 1); continue; }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += f.g * dt;
      const a = Math.max(0, f.life / f.m);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = f.c;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (0.4 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ambient orbiting energy motes for +4..+15
    if (enh >= 4 && aura.color1) {
      const cnt = enh >= 13 ? 10 : enh >= 10 ? 7 : enh >= 7 ? 5 : 3;
      const pal = enh >= 13 ? ['#ff1744', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb'] : [aura.color1, aura.color2];
      for (let i = 0; i < cnt; i++) {
        const a = now * (2.2 + aura.tier * 0.5) + (i / cnt) * Math.PI * 2;
        const rad = 36 + Math.sin(now * 3 + i) * 7;
        ctx.fillStyle = pal[i % pal.length];
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * (rad * 0.68), 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    forgeRafId = requestAnimationFrame(tick);
  };
  forgeRafId = requestAnimationFrame(tick);
}

function triggerForgeBurst(success) {
  forgeAnimState.active = true;
  forgeAnimState.t = 0;
  forgeAnimState.outcome = success ? 'success' : 'fail';
  const cx = 180;
  const cy = 102;
  if (success) {
    const pal = ['#ffd740', '#fff59d', '#ff9100', '#69f0ae'];
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      forgeAnimState.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 35, g: 160,
        r: 3 + Math.random() * 2.8, c: pal[i % pal.length], life: 0.65, m: 0.65,
      });
    }
  } else {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 75;
      forgeAnimState.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * spd, vy: -25 - Math.random() * 55, g: -15,
        r: 4 + Math.random() * 4, c: i % 3 === 0 ? '#ff5252' : '#546e7a', life: 0.72, m: 0.72,
      });
    }
  }
}

export function openForgeUI(G, preselectId = null) {
  const { P } = G;
  if (!P) return;
  stopForgeAnim();

  const list = getForgeableItems(P);
  if (preselectId) forgeSelectedId = preselectId;
  let selEntry = list.find((e) => e.item.id === forgeSelectedId) || list[0] || null;
  if (selEntry) forgeSelectedId = selEntry.item.id;
  const selItem = selEntry ? selEntry.item : null;

  const stones = countMaterialInBag(P, 'enhance_stone');
  const charms = countMaterialInBag(P, 'protect_charm');
  const info = selItem ? getEnhanceInfo(selItem) : null;
  const aura = selItem ? getWeaponAuraProfile(selItem.enh || 0) : null;
  const curStats = selItem ? getEnhancedItemStats(selItem) : null;
  const nextStats = selItem && info && !info.isMax
    ? getEnhancedItemStats({ ...selItem, enh: info.nextEnh })
    : null;

  // Preserve EVERY stat row on the item (do NOT merge/deduplicate keys) while translating 100% keys to full Vietnamese!
  const statCompareHtml = curStats
    ? Object.entries(curStats).map(([k, v]) => {
      const lbl = getFullStatLabel(k);
      const nv = nextStats ? nextStats[k] : v;
      const curFmt = formatSignedStatValue(k, v);
      const nextFmt = formatSignedStatValue(k, nv);
      return `<div class="ui-combat-cell fg-stat-row dtdl-stat-row"><span class="fg-stat-lbl dtdl-stat-lbl">${lbl}</span><span class="fg-stat-val dtdl-stat-val"><b>${curFmt}</b>${nv > v ? ` → <strong style="color:#146630">${nextFmt}</strong>` : ''}</span></div>`;
    }).join('')
    : '';

  const listHtml = list.length === 0
    ? '<div style="font-size:12.5px;color:#7c5e3c;padding:12px">Chưa có trang bị nào để cường hóa.</div>'
    : list.map(({ item, equipped }) => {
      const col = ITEM_COLORS[item.t] || '#3B3328';
      const enh = item.enh || 0;
      const active = selItem && item.id === selItem.id;
      const dur = getItemDurability(item);
      const crippleBadge = item.crippled
        ? ` · <span style="color:#b91c1c;font-weight:800">[TÀN PHẾ — Vô Hiệu Chỉ Số]</span>`
        : '';
      const durBadge = dur.cur < 20
        ? ` · <span style="color:#c62828;font-weight:700">Độ bền ${dur.cur}/${dur.max} (-30%)</span>`
        : ` · Độ bền ${dur.cur}/${dur.max}`;
      return `<button type="button" class="ui-mount-card fg-item-card ${active ? 'selected' : ''}" data-fgsel="${item.id}" style="${item.crippled ? 'border:1.5px solid #dc2626;background:rgba(254,226,226,0.55)' : ''}">
        <img src="${getEquipmentItemIconSrc(item)}" alt="${item.n}" class="fg-item-ico">
        <div class="fg-item-meta">
          <div class="fg-item-name" style="color:${col}">${item.n}${enh > 0 ? ` <span style="color:#b45309">+${enh}</span>` : ''}</div>
          <div class="fg-item-sub">${SLOTS[item.s]} · ${RARITY_NAMES[item.t]}${equipped ? ' · <b>Đang mặc</b>' : ''}${durBadge}${crippleBadge}</div>
        </div>
      </button>`;
    }).join('');

  const bodyHtml = `
    <div class="ui-cols-3 fg-layout-3">
      <section class="ui-panel fg-col-left">
        <div class="ui-panel-title">
          <span>⚔️ Chọn Trang Bị (${list.length})</span>
        </div>
        <div class="ui-scroll fg-equip-list" data-scroll-key="fg_equip_list">${listHtml}</div>
        <div class="fg-mat-footer">
          <div class="fg-mat-counts">
            <span>Đá Cường Hóa: <b>${stones}</b></span>
            <span>Bùa Bảo Hộ: <b>${charms}</b></span>
          </div>
          <div class="fg-buy-row">
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec fg-cost-btn dtdl-btn-2tier" data-fgact="buy_stone">
              <span class="fg-btn-main dtdl-btn-title">+5 Đá Cường Hóa</span>
              <span class="fg-btn-cost dtdl-btn-cost">75 Linh Thạch Hạ Phẩm</span>
            </button>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec fg-cost-btn dtdl-btn-2tier" data-fgact="buy_charm">
              <span class="fg-btn-main dtdl-btn-title">+1 Bùa Bảo Hộ</span>
              <span class="fg-btn-cost dtdl-btn-cost">4 Linh Thạch Thượng Phẩm</span>
            </button>
          </div>
        </div>
      </section>

      <section class="ui-panel fg-col-center">
        <div class="ui-panel-title">
          <span>🔥 Đe Rèn &amp; Hào Quang Thần Binh</span>
          <span style="font-size:12px;color:#9a540c">Đạo Hạnh: <b>${computeDaoHanh(P).toLocaleString('vi-VN')}</b></span>
        </div>
        ${!selItem ? '<div style="font-size:13px;color:#7c5e3c;padding:24px;text-align:center">Hãy chọn 1 trang bị ở cột trái để cường hóa.</div>' : `
          <div class="ui-scroll fg-center-scroll">
            <div class="fg-stage-box">
              <canvas id="forgeCanvas" width="360" height="205"></canvas>
              <img class="fg-center-icon ${aura.cssClass}" src="${getEquipmentItemIconSrc(selItem)}" alt="${selItem.n}" style="object-fit:contain">
              <div class="fg-enh-badge">+${info.curEnh}</div>
              ${selItem.s === 'weapon' ? `<div class="fg-aura-tag">${aura.label}</div>` : ''}
            </div>
            <div class="fg-sel-title" style="color:${ITEM_COLORS[selItem.t]}">${selItem.n} +${info.curEnh}</div>
            <div class="ui-combat-grid fg-stat-grid dtdl-stat-list">${statCompareHtml}</div>
            ${forgeLastBanner ? `<div class="fg-result-banner ${forgeLastOutcome}">${forgeLastBanner}</div>` : ''}
          </div>
        `}
      </section>

      <aside class="ui-panel fg-col-right">
        <div class="ui-panel-title">📊 Tỷ Lệ &amp; Bùa Bảo Hộ</div>
        ${!selItem ? '<div style="font-size:12.5px;color:#7c5e3c">Chưa chọn trang bị.</div>' : info.isMax ? `
          <div class="ui-status-banner ui-status-ok">✨ Trang bị đã đạt cảnh giới <b>Thần Binh +15</b> tối đa!</div>
        ` : `
          <div class="ui-scroll fg-rate-scroll">
            <div class="ui-combat-cell"><span>Mục tiêu</span><b>+${info.curEnh} → +${info.nextEnh}</b></div>
            <div class="ui-combat-cell"><span>Tỷ lệ thành công</span><b style="color:#b45309">${info.finalRate}%${info.pityBonus > 0 ? ` (+${info.pityBonus}% Chúc Phúc)` : ''}</b></div>
            <div class="ui-combat-cell"><span>Đá Cường Hóa</span><b>${info.stonesCost} Đá Cường Hóa (có ${stones})</b></div>
            <div class="ui-combat-cell"><span>Phí Linh Thạch</span><b>${formatSpiritStones(info.goldCost)}</b></div>
            <div class="ui-status-banner ${info.canUseCharm ? 'ui-status-warn' : 'ui-status-ok'}">
              <b>Nếu thất bại:</b> ${info.failLabel}
            </div>

            ${info.canUseCharm ? `
              <label class="fg-charm-toggle">
                <input type="checkbox" id="fgCharmToggle" ${forgeUseCharm ? 'checked' : ''} ${charms < 1 ? 'disabled' : ''}>
                <span>Dùng <b>1 Bùa Bảo Hộ</b> chống tụt cấp nếu thất bại (đang có <b>${charms}</b>)</span>
              </label>
            ` : ''}
          </div>
          <button type="button" class="ui-btn ui-btn-gold fg-enhance-cta" data-fgact="enhance">🔨 ĐẬP CƯỜNG HÓA (+${info.nextEnh})</button>
        `}
        <div class="fg-craft-footer">
          ${selItem && selItem.crippled ? `
            <button type="button" class="ui-btn ui-btn-gold fg-redeem-crippled-btn" data-fgact="redeem_crippled" style="width:100%;margin-bottom:6px;background:linear-gradient(135deg,#b91c1c,#dc2626);color:#fff;border-color:#991b1b">
              🔓 Giải Phong / Chuộc Đồ Tàn Phế (${formatSpiritStones(Number(selItem.redeemCostHa) || calcRedeemCrippledCostHa(selItem))})
            </button>
          ` : ''}
          <div class="fg-craft-grid" style="margin-bottom:6px">
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec fg-repair-one-btn" data-fgact="repair_one" ${!selItem || getItemDurability(selItem).cur >= getItemDurability(selItem).max ? 'disabled' : ''}>🔧 Sửa Món Này${selItem && getItemDurability(selItem).cur < getItemDurability(selItem).max ? ` (${formatSpiritStones(calcRepairItemCostHaPham(selItem))})` : ''}</button>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec fg-repair-btn" data-fgact="repair_all">🛠️ Sửa Toàn Bộ${calcRepairAllEquippedCostHaPham(P) > 0 ? ` (${formatSpiritStones(calcRepairAllEquippedCostHaPham(P))})` : ''}</button>
          </div>
          <div class="fg-craft-grid">
            <button type="button" class="ui-btn ui-btn-xs ui-btn-jade fg-cost-btn dtdl-btn-2tier" data-fgact="craft_wpn">
              <span class="fg-btn-main dtdl-btn-title">⚔️ Đúc Vũ Khí</span>
              <span class="fg-btn-cost dtdl-btn-cost">2 Đá Cường Hóa · 1 Yêu Đan · 80 Linh Thạch Hạ Phẩm</span>
            </button>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-jade fg-cost-btn dtdl-btn-2tier" data-fgact="craft_arm">
              <span class="fg-btn-main dtdl-btn-title">🛡️ Đúc Giáp</span>
              <span class="fg-btn-cost dtdl-btn-cost">2 Đá Cường Hóa · 1 Yêu Đan · 70 Linh Thạch Hạ Phẩm</span>
            </button>
          </div>
          ${selItem ? `<div class="fg-durability-line" style="${getItemDurability(selItem).cur < 20 ? 'color:#c62828;font-weight:700' : ''}">Độ bền món chọn: <b>${getItemDurability(selItem).cur}/${getItemDurability(selItem).max}</b>${getItemDurability(selItem).cur < 20 ? ' (⚠️ Dưới 20 — giảm 30% chỉ số, không bao giờ mất đồ)' : ''}${selItem.craftedBy ? ` · Chú tạo: <b>${selItem.craftedBy}</b>` : ''}</div>` : ''}
        </div>
      </aside>
    </div>
  `;

  openPersonalHubPage(G, {
    id: 'forging',
    activeTab: 'forging',
    pageClass: 'jx-forge-hub-page',
    contentClass: 'jx-hub-forge-pane',
    icon: '🔨',
    title: 'Rèn Pháp Bảo · Thần Binh',
    mobileTitle: 'Rèn Pháp Bảo',
    bodyHtml,
    footerLeftHtml: '',
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>`,
    reopen: () => openForgeUI(G, forgeSelectedId),
    onClose: () => stopForgeAnim(),
    onMount: (pageEl) => {
      const canvas = pageEl.querySelector('#forgeCanvas');
      startForgeCanvasLoop(canvas, selItem, null);

      const chk = pageEl.querySelector('#fgCharmToggle');
      if (chk) chk.onchange = () => { forgeUseCharm = chk.checked; };

      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.hubTab || b.dataset.hubClose || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
        audio.playUI();

        if (b.dataset.fgsel) {
          forgeSelectedId = b.dataset.fgsel;
          forgeLastBanner = '';
          forgeLastOutcome = '';
          openForgeUI(G, forgeSelectedId);
          return;
        }
        const act = b.dataset.fgact;
        if (act === 'buy_stone') {
          if (!canAffordSpiritStones(P, 75)) { forgeLastBanner = 'Không đủ 75 Linh Thạch Hạ Phẩm!'; forgeLastOutcome = 'fail'; openForgeUI(G, forgeSelectedId); return; }
          const mat = makeMaterial('enhance_stone', 5);
          if (!canAddItemToBag(P, mat)) { forgeLastBanner = `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`; forgeLastOutcome = 'fail'; openForgeUI(G, forgeSelectedId); return; }
          spendCanonicalGold(P, 75, 'forge_buy_stone');
          addItemToBag(P, mat);
          audio.playPickup();
          G.autoSave();
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'buy_charm') {
          if (!canAffordSpiritStones(P, 4 * THUONG)) { forgeLastBanner = 'Không đủ 4 Linh Thạch Thượng Phẩm!'; forgeLastOutcome = 'fail'; openForgeUI(G, forgeSelectedId); return; }
          const mat = makeMaterial('protect_charm', 1);
          if (!canAddItemToBag(P, mat)) { forgeLastBanner = `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`; forgeLastOutcome = 'fail'; openForgeUI(G, forgeSelectedId); return; }
          spendCanonicalGold(P, 4 * THUONG, 'forge_buy_charm');
          addItemToBag(P, mat);
          audio.playPickup();
          G.autoSave();
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'redeem_crippled' && selItem) {
          const rdRes = redeemCrippledItem(P, selItem);
          forgeLastBanner = rdRes.msg;
          forgeLastOutcome = rdRes.ok ? 'success' : 'fail';
          if (rdRes.ok) { audio.playForgeSuccess?.(); triggerForgeBurst(true); G.saveNowMilestone?.('redeem_crippled'); }
          else audio.playForgeFail?.();
          G.say(rdRes.msg, 3.8);
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'repair_one' && selItem) {
          const repRes = repairItem(P, selItem);
          forgeLastBanner = repRes.msg;
          forgeLastOutcome = repRes.ok ? 'success' : 'fail';
          if (repRes.ok) { audio.playPickup(); G.autoSave(); }
          G.say(repRes.msg, 3);
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'repair_all') {
          const repRes = repairAllEquipped(P);
          forgeLastBanner = repRes.msg;
          forgeLastOutcome = repRes.ok ? 'success' : 'fail';
          if (repRes.ok) { audio.playPickup(); G.autoSave(); }
          G.say(repRes.msg, 3);
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'craft_wpn' || act === 'craft_arm') {
          const bpId = act === 'craft_wpn' ? 'bp_weapon_linh' : 'bp_armor_linh';
          const cr = craftEquipmentFromBlueprint(P, bpId, G.worldClock);
          forgeLastBanner = cr.msg;
          forgeLastOutcome = cr.ok ? 'success' : 'fail';
          if (cr.ok) { audio.playForgeSuccess(); triggerForgeBurst(true); if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('forge_enhance'); else G.autoSave(); }
          else audio.playForgeFail();
          G.say(cr.msg, 3.5);
          openForgeUI(G, forgeSelectedId);
          return;
        }
        if (act === 'enhance' && selItem) {
          audio.playForgeStrike();
          const res = attemptEnhance(P, selItem, forgeUseCharm && charms > 0);
          forgeLastBanner = res.msg;
          if (!res.ok) {
            forgeLastOutcome = 'fail';
            openForgeUI(G, forgeSelectedId);
            return;
          }
          forgeLastOutcome = res.success ? 'success' : 'fail';
          if (res.success) audio.playForgeSuccess();
          else audio.playForgeFail();
          triggerForgeBurst(res.success);
          G.say(res.msg, 3);
          if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('forge_enhance');
          else G.autoSave();
          openForgeUI(G, forgeSelectedId);
        }
      };
    },
  });
}


// === Batch 4: Equipment Blueprint Crafting (craftedBy), Durability & Repair ===

export const FORGE_BLUEPRINTS = [
  {
    id: 'bp_weapon_linh',
    name: 'Phôi Vũ Khí Linh Văn',
    slot: 'weapon',
    gold: 80,
    mats: [{ kind: 'enhance_stone', qty: 2 }, { kind: 'beast_core', qty: 1 }],
    baseTier: 1,
    repGain: 14,
  },
  {
    id: 'bp_armor_linh',
    name: 'Phôi Chiến Giáp Huyền Thiết',
    slot: 'armor',
    gold: 70,
    mats: [{ kind: 'enhance_stone', qty: 2 }, { kind: 'beast_core', qty: 1 }],
    baseTier: 1,
    repGain: 12,
  },
];

export function getItemDurability(item) {
  if (!item) return { cur: 100, max: 100, broken: false, low: false };
  const max = Math.max(20, Math.floor(Number(item.maxDurability) || 100));
  const cur = Math.max(0, Math.min(max, item.durability == null ? max : Math.floor(Number(item.durability) || 0)));
  return { cur, max, broken: cur <= 0, low: cur < 20 };
}

export function calcRepairItemCostHaPham(item) {
  if (!item) return 0;
  const d = getItemDurability(item);
  if (d.cur >= d.max) return 0;
  const tierMult = 1 + Math.max(0, Number(item.t) || 0) * 0.25;
  const raw = Math.max(5, Math.round((d.max - d.cur) * 0.30 * tierMult));
  return normalizeSingleStoneHaPham(raw);
}

export function calcRepairAllEquippedCostHaPham(P) {
  if (!P || !P.eq) return 0;
  let sum = 0;
  for (const slot of EQUIP_SLOTS) {
    const it = P.eq[slot];
    if (!it) continue;
    const d = getItemDurability(it);
    if (d.cur < d.max) sum += calcRepairItemCostHaPham(it);
  }
  return sum > 0 ? normalizeSingleStoneHaPham(sum) : 0;
}

export function damageEquippedDurability(P, amount = 1) {
  if (!P || !P.eq || amount <= 0 || !getFeatureFlag('gear_durability', true)) return { wornCount: 0, lowItems: [] };
  let wornCount = 0;
  let crossedLow = false;
  const lowItems = [];
  for (const s of EQUIP_SLOTS) {
    const it = P.eq[s];
    if (!it) continue;
    if (it.maxDurability == null) it.maxDurability = 100;
    if (it.durability == null) it.durability = it.maxDurability;
    const prev = it.durability;
    it.durability = Math.max(0, Math.floor(it.durability - amount));
    if (it.durability < prev) wornCount++;
    if (prev >= 20 && it.durability < 20) crossedLow = true;
    if (it.durability < 20) lowItems.push(it);
  }
  if (crossedLow) recalcStats(P);
  return { wornCount, lowItems, crossedLow };
}

export function repairItem(P, item) {
  if (!P || !item) return { ok: false, msg: 'Vật phẩm không hợp lệ.' };
  const d = getItemDurability(item);
  if (d.cur >= d.max) return { ok: false, msg: `[${item.n}] vẫn còn nguyên vẹn (${d.cur}/${d.max}).` };
  const cost = calcRepairItemCostHaPham(item);
  if (!canAffordSpiritStones(P, cost)) return { ok: false, msg: `Cần ${formatSpiritStones(cost)} để sửa [${item.n}].` };
  spendCanonicalGold(P, cost, 'forge_repair_one');
  item.maxDurability = d.max;
  item.durability = d.max;
  recalcStats(P);
  return { ok: true, cost, msg: `🛠️ Đã sửa [${item.n}] về ${d.max}/${d.max} độ bền (-${formatSpiritStones(cost)}).` };
}

export function repairAllEquipped(P) {
  if (!P || !P.eq) return { ok: false, msg: 'Chưa có trang bị.' };
  let repairedCount = 0;
  for (const slot of EQUIP_SLOTS) {
    const it = P.eq[slot];
    if (!it) continue;
    const d = getItemDurability(it);
    if (d.cur < d.max) repairedCount++;
  }
  if (!repairedCount) return { ok: true, cost: 0, count: 0, msg: 'Mọi trang bị đang mặc đều nguyên vẹn (100%).' };
  const totalCost = calcRepairAllEquippedCostHaPham(P);
  if (!canAffordSpiritStones(P, totalCost)) return { ok: false, msg: `Cần ${formatSpiritStones(totalCost)} để sửa ${repairedCount} món đang mặc.` };
  spendCanonicalGold(P, totalCost, 'forge_repair_all');
  for (const slot of EQUIP_SLOTS) {
    const it = P.eq[slot];
    if (!it) continue;
    const d = getItemDurability(it);
    it.maxDurability = d.max;
    it.durability = d.max;
  }
  recalcStats(P);
  return { ok: true, cost: totalCost, count: repairedCount, msg: `🛠️ Đã sửa ${repairedCount} trang bị đang mặc (-${formatSpiritStones(totalCost)}).` };
}

export function craftEquipmentFromBlueprint(P, bpId, clock = null, rng = Math.random) {
  if (!P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const bp = FORGE_BLUEPRINTS.find((b) => b.id === bpId);
  if (!bp) return { ok: false, msg: 'Không tìm thấy bản vẽ rèn.' };
  if (getCanonicalCurrencies(P).linhThach < bp.gold) return { ok: false, msg: `Cần ${formatSpiritStones(bp.gold)} để khai lô đúc phôi.` };
  for (const m of bp.mats) {
    const have = countMaterialInBag(P, m.kind);
    if (have < m.qty) return { ok: false, msg: `Thiếu nguyên liệu ${getMaterialFullName(m.kind)} (${have}/${m.qty}).` };
  }
  if ((P.bag || []).length >= MAX_BAG) return { ok: false, msg: `Túi đồ đã đầy (${MAX_BAG}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi đúc trang bị.` };
  spendCanonicalGold(P, bp.gold, 'forge_craft');
  for (const m of bp.mats) consumeMaterialFromBag(P, m.kind, m.qty);

  ensureEconomyState(P);
  const forgeRep = P.reputation.forging || 0;
  const roll = rng();
  let tier = bp.baseTier;
  if (roll > 0.90 - Math.min(0.20, forgeRep / 1000)) tier = Math.min(5, bp.baseTier + 2);
  else if (roll > 0.55 - Math.min(0.20, forgeRep / 1200)) tier = Math.min(5, bp.baseTier + 1);

  const setPool = getSetsByTierOrLevel(P.lv || 10, tier);
  const pickedSet = setPool[Math.floor(rng() * setPool.length)] || EQUIPMENT_SETS_40[0];
  const crafted = makeSetItem(pickedSet.id, bp.slot, tier);
  const maker = P.name || 'Tu Sĩ';
  crafted.craftedBy = maker;
  crafted.durability = 100;
  crafted.maxDurability = 100;
  crafted.n = `${crafted.n} (${maker} chú tạo)`;
  addItemToBag(P, crafted);

  P.reputation.forging = Math.min(1000, forgeRep + bp.repGain);
  if (tier >= 3) {
    spreadRumor(P, `${maker} vừa tự tay đúc ra [${crafted.n}] phẩm chất cao!`, 'legend', { forging: 18 }, clock);
  }
  return { ok: true, item: crafted, tier, msg: `⚔️ Đúc thành công [${crafted.n}]! Uy tín Thợ Rèn +${bp.repGain}.` };
}
