// Dynamic Supply/Demand Economy Engine & NPC Needs (Batch 3)
// Per-region scarcity multipliers, oversupply damping (up to -40% with gradual recovery),
// rotating world-clock market events, and dynamic NPC buyer needs.

import { getMarketPrice } from '../config/items.js';
import { getWorldClockInfo, deterministicWorldHash } from './worldClock.js';

export const ITEM_CATEGORIES = {
  pill_heal:   'Đan Hồi Phục',
  pill_buff:   'Đan Tăng Lực',
  pill_cult:   'Đan Tu Luyện',
  pill_waste:  'Phế Đan',
  weapon:      'Vũ Khí',
  armor:       'Giáp & Phòng Cụ',
  accessory:   'Trang Sức / Pháp Bảo',
  herb:        'Linh Thảo',
  stone:       'Đá Cường Hóa / Bùa',
  beast_core:  'Yêu Đan / Vật Liệu',
  furnace:     'Đan Lô',
  other:       'Vật Phẩm Khác',
};

// Base scarcity multiplier per region (aligned 1:1 with js/config/worldData.js REGIONS id 0..9)
export const REGION_PRICE_PROFILES = {
  0: { name: 'Thảo Nguyên / Thiên Thành',           pill_heal: 1.00, pill_buff: 1.00, pill_cult: 1.00, weapon: 1.00, armor: 1.00, accessory: 1.05, herb: 0.95, stone: 1.00, beast_core: 1.00, furnace: 1.00 },
  1: { name: 'Rừng Tai Ương / Mộc Trấn',             pill_heal: 1.15, pill_buff: 1.18, pill_cult: 1.12, weapon: 1.15, armor: 1.10, accessory: 1.05, herb: 0.78, stone: 1.15, beast_core: 0.86, furnace: 1.05 },
  2: { name: 'Thủy Động / Linh Thủy Thành',          pill_heal: 1.05, pill_buff: 1.08, pill_cult: 1.18, weapon: 1.22, armor: 1.12, accessory: 1.15, herb: 0.84, stone: 1.32, beast_core: 1.05, furnace: 1.20 },
  3: { name: 'Lôi Vực / Lôi Âm Trấn',                pill_heal: 1.50, pill_buff: 1.42, pill_cult: 1.35, weapon: 1.45, armor: 1.38, accessory: 1.20, herb: 1.22, stone: 1.40, beast_core: 1.18, furnace: 1.25 },
  4: { name: 'Thiên Nguyên Vực / Tiên Sơn Thành',    pill_heal: 1.15, pill_buff: 1.25, pill_cult: 1.42, weapon: 1.28, armor: 1.22, accessory: 1.32, herb: 1.08, stone: 1.25, beast_core: 1.30, furnace: 1.40 },
  5: { name: 'Sa Mạc / Hoàng Sa Trấn',               pill_heal: 1.45, pill_buff: 1.18, pill_cult: 1.12, weapon: 1.15, armor: 1.10, accessory: 1.25, herb: 1.35, stone: 1.05, beast_core: 1.15, furnace: 1.10 },
  6: { name: 'Ma Vực / Huyết Ma Trấn',               pill_heal: 1.60, pill_buff: 1.55, pill_cult: 1.40, weapon: 1.52, armor: 1.40, accessory: 1.25, herb: 1.38, stone: 1.45, beast_core: 0.90, furnace: 1.30 },
  7: { name: 'Địa Thâm Uyên / U Minh Thành',         pill_heal: 1.48, pill_buff: 1.40, pill_cult: 1.34, weapon: 1.38, armor: 1.32, accessory: 1.42, herb: 1.28, stone: 1.25, beast_core: 1.15, furnace: 1.38 },
  8: { name: 'Băng Vực / Hàn Băng Thành',            pill_heal: 1.28, pill_buff: 1.38, pill_cult: 1.25, weapon: 1.30, armor: 1.36, accessory: 1.12, herb: 1.30, stone: 1.18, beast_core: 1.22, furnace: 1.35 },
  9: { name: 'Thần Vực Hỗn Nguyên / Hỗn Nguyên Điện', pill_heal: 1.25, pill_buff: 1.35, pill_cult: 1.55, weapon: 1.40, armor: 1.35, accessory: 1.45, herb: 1.20, stone: 1.38, beast_core: 1.42, furnace: 1.50 },
};

const MARKET_EVENTS = [
  { id: 'calm',       title: 'Thương Lộ Bình Yên',       desc: 'Giá cả thị trường ổn định theo đặc thù từng vùng.', mods: {} },
  { id: 'border_war', title: 'Chiến Sự Biên Cảnh',       desc: 'Đan hồi phục (+30%), Vũ khí (+28%) & Đá cường hóa (+25%) tăng vọt!', mods: { pill_heal: 1.30, weapon: 1.28, stone: 1.25, armor: 1.18 } },
  { id: 'herb_boom',  title: 'Mùa Thu Hoạch Linh Thảo',  desc: 'Linh thảo dư thừa (-25%), Đan Lô tăng nhẹ (+20%).', mods: { herb: 0.75, furnace: 1.20 } },
  { id: 'pill_craze', title: 'Làn Sóng Đột Phá',         desc: 'Tu sĩ khắp nơi săn Đan Tu Luyện (+35%) & Đan Tăng Lực (+25%).', mods: { pill_cult: 1.35, pill_buff: 1.25 } },
  { id: 'forge_fest', title: 'Đại Hội Rèn Binh',         desc: 'Vũ khí (+22%), Giáp (+20%) & Đá cường hóa (+30%) hút khách.', mods: { weapon: 1.22, armor: 1.20, stone: 1.30 } },
];

export const NPC_NEED_TYPES = [
  { id: 'injured',      label: 'Đang trọng thương',     cats: ['pill_heal'],           bonusMin: 1.22, bonusMax: 1.45, line: 'Ta đang trọng thương, giá này hợp lý ta mua ngay!' },
  { id: 'poisoned',     label: 'Trúng đan độc',         cats: ['pill_heal', 'herb'],   bonusMin: 1.18, bonusMax: 1.40, line: 'Độc tính đang phát tác, có thuốc này thật may quá!' },
  { id: 'breakthrough', label: 'Kẹt bình cảnh',         cats: ['pill_cult', 'pill_buff'], bonusMin: 1.25, bonusMax: 1.45, line: 'Đang chuẩn bị đột phá, thứ này đúng là tuyết trung tống thán!' },
  { id: 'weapon_hunt',  label: 'Săn binh khí tốt',      cats: ['weapon', 'stone'],     bonusMin: 1.15, bonusMax: 1.35, line: 'Ta đang tìm đồ rèn sắc bén, chốt đơn luôn!' },
  { id: 'armor_hunt',   label: 'Cần hộ thân giáp',      cats: ['armor', 'accessory'],  bonusMin: 1.15, bonusMax: 1.32, line: 'Sắp ra ngoài lịch luyện, cần phòng cụ chắc chắn!' },
  { id: 'alchemy_prep', label: 'Chuẩn bị khai lô',      cats: ['herb', 'beast_core', 'furnace'], bonusMin: 1.18, bonusMax: 1.38, line: 'Đang thiếu nguyên liệu luyện đan, mua ngay không cần nghĩ!' },
];

export function classifyItemCategory(item) {
  if (!item) return 'other';
  if (item.quality === 'waste' || item.pillQuality === 'waste' || item.isWaste) return 'pill_waste';
  if (item.kind === 'furnace' || item.furnaceId) return 'furnace';
  const k = String(item.kind || '');
  if (k.startsWith('herb_') || k.startsWith('crop_')) return 'herb';
  if (k === 'enhance_stone' || k === 'protect_charm') return 'stone';
  if (
    k === 'beast_core' || k === 'beast_hide' || k === 'beast_bone' ||
    k === 'copper_ore' || k === 'black_iron' || k === 'spirit_crystal_ore' ||
    k === 'spirit_wood' || k === 'bamboo_wood' ||
    k.startsWith('fish_') || k === 'ore' || k === 'fish' || k === 'wood'
  ) return 'beast_core';
  if (k.startsWith('dish_')) return 'pill_heal';
  if (item.s === 'weapon' || item.s === 'w') return 'weapon';
  if (['armor', 'helm', 'pants', 'boots', 'bracer', 'belt', 'a'].includes(item.s)) return 'armor';
  if (['ring', 'necklace', 'pendant', 'talisman', 'soulbone', 'r'].includes(item.s)) return 'accessory';
  if (item.s === 'consumable') {
    const n = String(item.n || '').toLowerCase();
    if (k === 'tuvi_pill' || k === 'xp_scroll' || n.includes('tụ linh') || n.includes('tu vi') || n.includes('đột phá') || n.includes('trúc cơ') || n.includes('ngộ đạo')) return 'pill_cult';
    if (n.includes('cường lực') || n.includes('thiết bích') || n.includes('tật phong') || n.includes('chiến')) return 'pill_buff';
    return 'pill_heal';
  }
  return 'other';
}

export function ensureEconomyState(P) {
  if (!P) return null;
  if (!P.economyState || typeof P.economyState !== 'object') {
    P.economyState = {
      supplyPressure: {}, // key: `${regionId}:${category}` -> 0..0.40 (discount fraction)
      totalSales: 0,
      lastDecayDay: 1,
      eventDay: 0,
      eventId: 'calm',
    };
  }
  if (!P.economyState.supplyPressure) P.economyState.supplyPressure = {};
  if (!P.reputation || typeof P.reputation !== 'object') {
    P.reputation = { merchant: 0, alchemy: 0, forging: 0, righteous: 0, infamy: 0, wanted: 0 };
  } else {
    for (const key of ['merchant', 'alchemy', 'forging', 'righteous', 'infamy', 'wanted']) {
      if (P.reputation[key] == null) P.reputation[key] = 0;
    }
  }
  return P.economyState;
}

export function getActiveMarketEvent(P, clock = null) {
  const eco = ensureEconomyState(P);
  const ci = getWorldClockInfo(clock);
  if (eco && (clock != null || eco.eventDay === 0) && eco.eventDay !== ci.day) {
    eco.eventDay = ci.day;
    // Unified global market event: 100% deterministic from world Day + WORLD_SEED (identical for all players!)
    const evIdx = Math.floor(deterministicWorldHash(ci.day, 313, 88) * MARKET_EVENTS.length) % MARKET_EVENTS.length;
    const ev = MARKET_EVENTS[evIdx] || MARKET_EVENTS[0];
    eco.eventId = ev.id;
    // Daily recovery of oversupply pressure
    for (const k of Object.keys(eco.supplyPressure)) {
      const next = Math.max(0, eco.supplyPressure[k] - 0.12);
      if (next <= 0.005) delete eco.supplyPressure[k];
      else eco.supplyPressure[k] = Number(next.toFixed(3));
    }
    eco.lastDecayDay = ci.day;
  }
  const id = eco ? eco.eventId : 'calm';
  return MARKET_EVENTS.find((e) => e.id === id) || MARKET_EVENTS[0];
}

export function updateEconomy(G, dt) {
  if (!G || !G.P || !Number.isFinite(dt) || dt <= 0) return;
  const eco = ensureEconomyState(G.P);
  // Slowly recover oversupply pressure in real-time (~0.004/sec => recovers -40% in ~100s)
  const decay = dt * 0.004;
  for (const k of Object.keys(eco.supplyPressure)) {
    const next = eco.supplyPressure[k] - decay;
    if (next <= 0.005) delete eco.supplyPressure[k];
    else eco.supplyPressure[k] = next;
  }
  getActiveMarketEvent(G.P, G.worldClock);
}

export function getRegionalPriceBreakdown(item, regionId = 0, P = null, clock = null) {
  const base = getMarketPrice(item);
  const cat = classifyItemCategory(item);
  const rid = Number.isFinite(regionId) ? Math.max(0, Math.min(9, regionId | 0)) : 0;
  const profile = REGION_PRICE_PROFILES[rid] || REGION_PRICE_PROFILES[0];
  const regionMult = profile[cat] || 1.0;

  let supplyPenalty = 0;
  let eventMult = 1.0;
  if (P) {
    const eco = ensureEconomyState(P);
    supplyPenalty = Math.min(0.40, Math.max(0, eco.supplyPressure[`${rid}:${cat}`] || 0));
    const ev = getActiveMarketEvent(P, clock);
    eventMult = (ev.mods && ev.mods[cat]) ? ev.mods[cat] : 1.0;
  }

  const totalMult = Math.max(0.50, Math.min(2.20, regionMult * eventMult * (1 - supplyPenalty)));
  const finalUnit = Math.max(3, Math.round(base * totalMult));
  return {
    base,
    unit: finalUnit,
    category: cat,
    categoryLabel: ITEM_CATEGORIES[cat] || 'Khác',
    regionId: rid,
    regionName: profile.name,
    regionMult,
    eventMult,
    supplyPenalty,
    totalMult: Number(totalMult.toFixed(2)),
    pctDiff: Math.round((totalMult - 1) * 100),
  };
}

export function getRegionalMarketPrice(item, regionId = 0, P = null, clock = null) {
  return getRegionalPriceBreakdown(item, regionId, P, clock).unit;
}

export function recordMarketSale(P, item, regionId = 0, qty = 1) {
  if (!P || !item) return;
  const eco = ensureEconomyState(P);
  const cat = classifyItemCategory(item);
  const rid = Number.isFinite(regionId) ? Math.max(0, Math.min(9, regionId | 0)) : 0;
  const key = `${rid}:${cat}`;
  const add = Math.min(0.12, 0.03 * Math.max(1, qty | 0));
  eco.supplyPressure[key] = Math.min(0.40, (eco.supplyPressure[key] || 0) + add);
  eco.totalSales = (eco.totalSales || 0) + Math.max(1, qty | 0);
  // Selling legit goods boosts merchant reputation; waste pills hurt it!
  if (cat === 'pill_waste') {
    P.reputation.merchant = Math.max(-500, (P.reputation.merchant || 0) - 8 * Math.max(1, qty | 0));
    P.reputation.infamy = Math.min(1000, (P.reputation.infamy || 0) + 12 * Math.max(1, qty | 0));
  } else {
    P.reputation.merchant = Math.min(1000, (P.reputation.merchant || 0) + 2 * Math.max(1, qty | 0));
  }
}

export function getHotRegionSummary(regionId = 0, P = null, clock = null) {
  const rid = Number.isFinite(regionId) ? Math.max(0, Math.min(9, regionId | 0)) : 0;
  const profile = REGION_PRICE_PROFILES[rid] || REGION_PRICE_PROFILES[0];
  const ev = getActiveMarketEvent(P, clock);
  const eco = P ? ensureEconomyState(P) : null;
  const rows = [];
  for (const cat of ['pill_heal', 'pill_cult', 'pill_buff', 'weapon', 'armor', 'herb', 'stone', 'beast_core']) {
    const rm = profile[cat] || 1;
    const em = (ev.mods && ev.mods[cat]) ? ev.mods[cat] : 1;
    const sp = eco ? (eco.supplyPressure[`${rid}:${cat}`] || 0) : 0;
    const pct = Math.round((rm * em * (1 - sp) - 1) * 100);
    rows.push({ cat, label: ITEM_CATEGORIES[cat], pct });
  }
  rows.sort((a, b) => b.pct - a.pct);
  return { regionName: profile.name, event: ev, topHigh: rows.slice(0, 3), topLow: rows.slice(-2) };
}

export function rollNpcNeed(regionId = 0, rng = Math.random) {
  // 70% chance an NPC visitor has a specific urgent need
  if (rng() > 0.70) return null;
  const pool = [...NPC_NEED_TYPES];
  // In thunder / desert / demon / abyss regions (3, 5, 6, 7), injured & breakthrough needs occur more often
  if ([3, 5, 6, 7].includes(regionId | 0)) {
    pool.push(NPC_NEED_TYPES[0], NPC_NEED_TYPES[2]);
  }
  const chosen = pool[Math.floor(rng() * pool.length) % pool.length];
  const bonusMult = Number((chosen.bonusMin + rng() * (chosen.bonusMax - chosen.bonusMin)).toFixed(2));
  return {
    id: chosen.id,
    label: chosen.label,
    cats: [...chosen.cats],
    bonusMult,
    bonusPct: Math.round((bonusMult - 1) * 100),
    line: chosen.line,
  };
}

export function doesItemMatchNpcNeed(item, need) {
  if (!item || !need || !Array.isArray(need.cats)) return { match: false, bonusMult: 1, reason: '' };
  const cat = classifyItemCategory(item);
  if (cat === 'pill_waste') return { match: false, bonusMult: 1, reason: '' };
  if (need.cats.includes(cat)) {
    return { match: true, bonusMult: need.bonusMult || 1.25, reason: need.line };
  }
  return { match: false, bonusMult: 1, reason: '' };
}
