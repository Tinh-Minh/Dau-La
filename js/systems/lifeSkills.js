import { openPage, showToast } from '../core/uiManager.js';
import { getShopStockEntry, consumeShopStock, formatRestockCountdown } from './shopStock.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { grantRandomWorldManualDrop } from './manualDropPool.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { MAX_BAG, makeMaterial, addItemToBag, canAddItemToBag, countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { REGIONS, isPointInWater, getRegionAt } from '../config/worldData.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import {
  addCanonicalGold,
  spendSpiritStones,
  canAffordSpiritStones,
  formatSpiritStones,
  rollOreLinhThachHaPhamDrop,
} from './currencyStore.js';
import { calcSellPrice } from '../config/balanceConstants.js';

export const LIFE_SKILL_NAMES = {
  fishing: 'Câu Cá',
  cooking: 'Nấu Ăn',
  gathering: 'Khai Khoáng & Đốn Củi',
  trading: 'Thương Nhân Chạy Hàng',
};

export function ensureLifeSkills(P) {
  if (!P.lifeSkills || typeof P.lifeSkills !== 'object') {
    P.lifeSkills = {
      fishing: { lv: 1, xp: 0 },
      cooking: { lv: 1, xp: 0 },
      gathering: { lv: 1, xp: 0 },
      trading: { lv: 1, xp: 0, tripsUsed: 0, cycleTs: Date.now() },
    };
  }
  for (const k of ['fishing', 'cooking', 'gathering', 'trading']) {
    if (!P.lifeSkills[k]) P.lifeSkills[k] = { lv: 1, xp: 0 };
  }
  if (Date.now() - (P.lifeSkills.trading.cycleTs || 0) >= 10 * 60 * 1000) {
    P.lifeSkills.trading.tripsUsed = 0;
    P.lifeSkills.trading.cycleTs = Date.now();
  }
  return P.lifeSkills;
}

export function gainLifeSkillXp(P, skillKey, amount = 25) {
  const ls = ensureLifeSkills(P)[skillKey];
  if (!ls) return { leveledUp: false, lv: 1 };
  ls.xp = (ls.xp || 0) + amount;
  let leveledUp = false;
  while (ls.lv < 10 && ls.xp >= ls.lv * 100) {
    ls.xp -= ls.lv * 100;
    ls.lv += 1;
    leveledUp = true;
  }
  return { leveledUp, lv: ls.lv, xp: ls.xp };
}

// =========================================================
// 1. FISHING (Câu Cá Trực Tiếp Trên Màn Hình Game + 4 Loại Cá + 4 Cần Câu)
// =========================================================
export const FISHING_RODS = [
  {
    id: 'rod_bamboo',
    name: 'Cần Trúc Sơ Cấp',
    tier: 0,
    price: 0,
    speedMult: 1.0,
    zoneMult: 1.0,
    rareBonus: 0,
    escapeReduce: 0,
    color: '#3B3328',
    desc: 'Cần trúc mộc mạc mặc định. Tốc độ & vùng xanh chuẩn.',
  },
  {
    id: 'rod_spirit',
    name: 'Cần Linh Mộc',
    tier: 1,
    price: 150,
    maxStock: 3,
    restockSec: 180,
    speedMult: 0.86,
    zoneMult: 1.22,
    rareBonus: 0.06,
    escapeReduce: 0.30,
    color: '#146630',
    desc: 'Giảm -14% tốc độ thanh câu, +22% độ rộng vùng xanh, -30% tuột cá.',
  },
  {
    id: 'rod_ice_jade',
    name: 'Cần Băng Ngọc',
    tier: 2,
    price: 480,
    maxStock: 2,
    restockSec: 300,
    speedMult: 0.76,
    zoneMult: 1.38,
    rareBonus: 0.14,
    escapeReduce: 0.55,
    color: '#104B8C',
    desc: 'Giảm -24% tốc độ thanh câu, +38% vùng xanh, +14% gặp cá hiếm & -55% tuột cá.',
  },
  {
    id: 'rod_dragon_king',
    name: 'Cần Thần Ngư Long Vương',
    tier: 3,
    price: 1200,
    maxStock: 1,
    restockSec: 480,
    speedMult: 0.66,
    zoneMult: 1.55,
    rareBonus: 0.24,
    escapeReduce: 0.75,
    color: '#B34700',
    desc: 'Thần cần: -34% tốc độ, +55% vùng xanh, +24% cá quý/rương báu & -75% tuột cá!',
  },
];

export const FISH_SPECIES = [
  {
    id: 'fish_gold_carp',
    name: 'Cá Chép Vàng',
    rarityLabel: 'Thường',
    color: '#875000',
    weight: 46,
    speed: 0.72,
    zoneWidth: 0.34,
    perfectWidth: 0.10,
    escapeChance: 0.05,
    bonusGold: 0,
    xp: 22,
  },
  {
    id: 'fish_ice_trout',
    name: 'Cá Hồi Băng',
    rarityLabel: 'Khá',
    color: '#104B8C',
    weight: 30,
    speed: 1.12,
    zoneWidth: 0.25,
    perfectWidth: 0.075,
    escapeChance: 0.12,
    bonusGold: 8,
    xp: 32,
  },
  {
    id: 'fish_spirit_koi',
    name: 'Cá Koi Linh Thủy',
    rarityLabel: 'Quý Hiếm',
    color: '#A31616',
    weight: 17,
    speed: 1.54,
    zoneWidth: 0.18,
    perfectWidth: 0.055,
    escapeChance: 0.22,
    bonusGold: 22,
    xp: 48,
  },
  {
    id: 'treasure_chest',
    name: 'Rương Báu Đáy Hồ',
    rarityLabel: 'Kỳ Ngộ',
    color: '#B34700',
    weight: 7,
    speed: 1.92,
    zoneWidth: 0.13,
    perfectWidth: 0.04,
    escapeChance: 0.30,
    bonusGold: 180,
    xp: 75,
  },
];

export function getActiveFishingRod(P) {
  const ls = ensureLifeSkills(P);
  if (!Array.isArray(ls.ownedRods) || !ls.ownedRods.length) ls.ownedRods = ['rod_bamboo'];
  if (!ls.activeRodId) ls.activeRodId = 'rod_bamboo';
  return FISHING_RODS.find((r) => r.id === ls.activeRodId) || FISHING_RODS[0];
}

export function equipFishingRodById(P, rodId) {
  const ls = ensureLifeSkills(P);
  if (!Array.isArray(ls.ownedRods)) ls.ownedRods = ['rod_bamboo'];
  const def = FISHING_RODS.find((r) => r.id === rodId);
  if (!def) return { ok: false, error: 'Cần câu không tồn tại.' };
  const inBag = Array.isArray(P.bag) && P.bag.some((x) => x && x.kind === 'fishing_rod' && x.rodId === rodId);
  if (!ls.ownedRods.includes(rodId) && !inBag && rodId !== 'rod_bamboo') {
    return { ok: false, error: `Bạn chưa sở hữu ${def.name} trong Túi Đồ!` };
  }
  if (!ls.ownedRods.includes(rodId)) ls.ownedRods.push(rodId);
  ls.activeRodId = rodId;
  return { ok: true, equipped: true, rod: def };
}

export function buyFishingRod(P, rodId, discount = 1.0, nowMs = Date.now()) {
  const ls = ensureLifeSkills(P);
  if (!Array.isArray(ls.ownedRods)) ls.ownedRods = ['rod_bamboo'];
  const def = FISHING_RODS.find((r) => r.id === rodId);
  if (!def) return { ok: false, error: 'Cần câu không tồn tại.' };

  // Default bamboo rod can be re-equipped free anytime
  if (def.price <= 0) {
    ls.activeRodId = def.id;
    return { ok: true, equipped: true, rod: def };
  }

  // Transaction safety: check stock & bag capacity BEFORE deducting gold!
  const stockCheck = getShopStockEntry(P, 'rod_shop', rodId, def.maxStock || 2, def.restockSec || 240, nowMs);
  if (stockCheck.outOfStock) {
    return { ok: false, error: `Hết hàng! ${def.name} làm mới sau ${formatRestockCountdown(stockCheck.remSec)}.` };
  }
  if (Array.isArray(P.bag) && P.bag.length >= MAX_BAG) {
    return { ok: false, error: `Túi đồ đã đầy (${MAX_BAG}/${MAX_BAG})! Hãy bán hoặc vứt bớt đồ cũ trước khi mua cần mới.` };
  }
  const cost = Math.max(1, Math.round(def.price * discount));
  if (!canAffordSpiritStones(P, cost)) return { ok: false, error: `Cần ${formatSpiritStones(cost)} mua ${def.name}.` };

  const cRes = consumeShopStock(P, 'rod_shop', rodId, 1, def.maxStock || 2, def.restockSec || 240, nowMs);
  if (!cRes.ok) return { ok: false, error: cRes.error };

  spendSpiritStones(P, cost, 'buy_fishing_rod');
  if (!Array.isArray(P.bag)) P.bag = [];
  const rodItem = {
    uid: `rod_${rodId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    n: def.name,
    s: 'consumable',
    kind: 'fishing_rod',
    rodId: def.id,
    t: def.tier,
    price: calcSellPrice(def.price, 0.30),
    icon: 'ico_fishing_rod',
    iconPath: 'assets/sprites/items/misc/cons_fishing_rod.png',
    stack: 1,
    desc: `${def.desc} · Mở Túi Đồ bấm "Trang bị" hoặc gắn vào Ô Sử Dụng Nhanh!`,
  };
  P.bag.push(rodItem);
  audio.playPickup?.();
  return { ok: true, bought: true, cost, rod: def, item: rodItem, stockInfo: cRes.info };
}

export function openRodShopUI(G, discount = 1.0) {
  const render = () => {
    const ls = ensureLifeSkills(G.P);
    if (!Array.isArray(ls.ownedRods)) ls.ownedRods = ['rod_bamboo'];
    const active = getActiveFishingRod(G.P);
    const rows = FISHING_RODS.map((rod) => {
      const isEq = active.id === rod.id;
      const inBag = (G.P.bag || []).some((x) => x && x.kind === 'fishing_rod' && x.rodId === rod.id);
      const price = Math.max(1, Math.round(rod.price * discount));
      const st = rod.price > 0 ? getShopStockEntry(G.P, 'rod_shop', rod.id, rod.maxStock || 2, rod.restockSec || 240) : null;
      const stockTxt = st
        ? (st.outOfStock
            ? `<span style="color:#A31616;font-weight:700">Hết hàng · Làm mới sau ${formatRestockCountdown(st.remSec)}</span>`
            : `Kho: <b>${st.stock}/${st.maxStock}</b>${st.remSec > 0 ? ` · Làm mới: ${formatRestockCountdown(st.remSec)}` : ''}`)
        : 'Cần mặc định (vô hạn)';
      return `<div class="ui-city-item" style="border-left:3px solid ${rod.color}">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:${rod.color}">${rod.name} ${isEq ? '· <span style="color:#146630;font-size:11.5px;font-weight:700">(Đang dùng)</span>' : inBag ? '· <span style="color:#875000;font-size:11.5px;font-weight:700">(Có trong túi)</span>' : ''}</div>
          <div class="ui-city-sub">${rod.desc}</div>
          <div class="ui-city-sub" style="margin-top:2px">${stockTxt}</div>
        </div>
        <div style="flex-shrink:0">
          ${rod.price <= 0
            ? (isEq ? '<span class="ui-page-pill active" style="padding:4px 10px;font-size:11.5px">✓ Đang dùng</span>' : `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade rod-eq-btn" data-id="${rod.id}">Dùng lại</button>`)
            : `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold rod-act-btn" data-id="${rod.id}"${st?.outOfStock ? ' disabled' : ''}>${st?.outOfStock ? 'Hết hàng' : `Mua (${price} Linh Thạch Hạ Phẩm)`}</button>`}
        </div>
      </div>`;
    }).join('');
    openPage(G, {
      id: 'fishing_rod_shop',
      icon: '🎣',
      title: 'Cửa Hàng Cần Câu — Thương Nhân Cần Câu',
      subtitle: `Đồ mua vào nằm trong Túi Đồ (I) · Tự trang bị hoặc gắn vào Ô Nhanh!`,
      theme: 'ink',
      bodyHtml: `<section class="ui-panel" style="max-width:720px;margin:0 auto"><div class="ui-panel-title">🎣 4 Bậc Cần Câu Linh Bảo (Số lượng có hạn · Có thời gian làm mới)</div><div style="display:flex;flex-direction:column;gap:8px">${rows}</div></section>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.rod-eq-btn').forEach((b) => {
          b.onclick = () => {
            equipFishingRodById(G.P, b.dataset.id);
            showToast('✓ Đã chuyển về Cần Trúc Sơ Cấp!', 'success');
            G.autoSave?.();
            render();
          };
        });
        pageEl.querySelectorAll('.rod-act-btn').forEach((b) => {
          b.onclick = () => {
            const res = buyFishingRod(G.P, b.dataset.id, discount);
            if (!res.ok) showToast(res.error, 'error');
            else {
              showToast(`🎒 Đã mua [${res.rod.name}] (-${res.cost} Linh Thạch Hạ Phẩm) → đã cất vào Túi Đồ! Bấm "Sử dụng" trong túi hoặc gắn Ô Nhanh.`, 'success', 4200);
              G.autoSave?.();
            }
            render();
          };
        });
      },
    });
  };
  render();
}

export function isNearWaterForFishing(G) {
  if (!G || !G.P) return false;
  if (G.inHomestead) return true; // Pond is right inside homestead
  const P = G.P;
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    for (const r of [24, 52, 85, 115]) {
      if (isPointInWater(P.x + Math.cos(ang) * r, P.y + Math.sin(ang) * r, 4)) return true;
    }
  }
  return false;
}

function findWaterCastTarget(G) {
  const P = G.P;
  if (G.inHomestead) {
    return { x: P.x + (P.facingX < 0 ? -74 : 74), y: P.y + 18 };
  }
  for (const r of [56, 78, 102, 128]) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const wx = P.x + Math.cos(ang) * r;
      const wy = P.y + Math.sin(ang) * r;
      if (isPointInWater(wx, wy, 4)) return { x: wx, y: wy };
    }
  }
  return { x: P.x + (P.facingX < 0 ? -68 : 68), y: P.y + 14 };
}

export function rollFishingSpecies(P, rng = Math.random) {
  const ls = ensureLifeSkills(P).fishing;
  const rod = getActiveFishingRod(P);
  const luckShift = (ls.lv - 1) * 0.015 + (rod.rareBonus || 0);
  const r = Math.min(0.999, rng() + luckShift);
  if (r >= 0.93) return FISH_SPECIES[3]; // treasure_chest
  if (r >= 0.76) return FISH_SPECIES[2]; // fish_spirit_koi
  if (r >= 0.46) return FISH_SPECIES[1]; // fish_ice_trout
  return FISH_SPECIES[0]; // fish_gold_carp
}

export function resolveFishingCatch(P, accuracy = 0.8, rng = Math.random, forcedSpecies = null) {
  const ls = ensureLifeSkills(P).fishing;
  const rod = getActiveFishingRod(P);
  const sp = forcedSpecies || rollFishingSpecies(P, rng);

  if (accuracy < 0.35) {
    return { ok: false, missed: true, species: sp, msg: `💨 Hụt rồi! ${sp.name} giật đứt mồi chạy mất!` };
  }

  // Real fish escape chance even inside green zone (much lower on perfect zone or better rod!)
  const perfFactor = accuracy >= 0.90 ? 0.35 : 1.0;
  const finalEscape = Math.max(0.01, sp.escapeChance * (1 - (rod.escapeReduce || 0)) * perfFactor);
  if (rng() < finalEscape) {
    return { ok: false, escaped: true, species: sp, msg: `💦 ${sp.name} vùng vẫy quá mạnh, tuột khỏi lưỡi câu!` };
  }

  let bonusGold = sp.bonusGold || 0;
  const item = sp.id === 'treasure_chest' ? makeMaterial('spirit_pearl', 1) : makeMaterial(sp.id, 1);
  if (!canAddItemToBag(P, item)) {
    return {
      ok: false,
      bagFull: true,
      species: sp,
      msg: `🎒 Túi đồ đã đầy (${(P.bag || []).length}/${MAX_BAG})! Không thể chứa ${item.n}, hãy dọn bớt ô rồi câu tiếp.`,
    };
  }

  let rewardMsg = '';
  if (sp.id === 'treasure_chest') {
    bonusGold += ls.lv * 35;
    P.gold = (P.gold || 0) + bonusGold;
    addItemToBag(P, item);
    rewardMsg = `🎁 Rương Báu Đáy Hồ! +${bonusGold} Linh Thạch Hạ Phẩm & 1× Ngọc Trai Linh Thủy!`;
  } else {
    if (bonusGold > 0) P.gold = (P.gold || 0) + bonusGold;
    addItemToBag(P, item);
    rewardMsg = `🐟 Câu trúng [${sp.rarityLabel}] ${item.n}${bonusGold ? ` (+${bonusGold} Linh Thạch Hạ Phẩm)` : ''}!`;
  }

  if (accuracy >= 0.90) {
    P.gold = (P.gold || 0) + 12;
    rewardMsg += ' · ⭐ Hoàn Hảo (+12 Linh Thạch Hạ Phẩm)!';
  }
  const prog = gainLifeSkillXp(P, 'fishing', Math.round((sp.xp || 24) * (accuracy >= 0.90 ? 1.35 : 1.0)));
  audio.playPickup?.();
  return { ok: true, species: sp, item, bonusGold, msg: rewardMsg, leveledUp: prog.leveledUp, lv: prog.lv };
}

export function cancelInWorldFishing(G, msg = '') {
  if (G && G.fishing && G.fishing.active) {
    G.fishing.active = false;
    if (msg && G.say) G.say(msg, 2.2);
  }
}

// Start fishing directly in-world (NO modal popup — rod line + bobber on water + bar above player's head!)
export function startFishingMiniGame(G, rng = Math.random) {
  if (!G || !G.P) return false;
  if (G.fishing && G.fishing.active) {
    return pullInWorldFishing(G);
  }
  if (!isNearWaterForFishing(G)) {
    G.say('🎣 Hãy đứng gần bờ sông, hồ nước hoặc Ao Gia Viên để quăng cần câu!', 3);
    return false;
  }
  if ((G.P.bag || []).length >= MAX_BAG) {
    G.say(`🎒 Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi thả câu.`, 3.5);
    return false;
  }
  const ls = ensureLifeSkills(G.P).fishing;
  const rod = getActiveFishingRod(G.P);
  const sp = rollFishingSpecies(G.P, rng);
  const cast = findWaterCastTarget(G);
  const zoneW = Math.min(0.48, sp.zoneWidth * (rod.zoneMult || 1.0));
  const perfW = Math.min(zoneW * 0.45, sp.perfectWidth * (rod.zoneMult || 1.0));
  const center = 0.25 + rng() * 0.50; // varied target spot each cast!
  const speed = Math.max(0.45, sp.speed * (rod.speedMult || 1.0) * (1 - (ls.lv - 1) * 0.02));

  G.fishing = {
    active: true,
    species: sp,
    rod,
    bobberX: cast.x,
    bobberY: cast.y,
    pos: 0.05,
    dir: 1,
    speed,
    zoneCenter: center,
    zoneMin: Math.max(0.05, center - zoneW / 2),
    zoneMax: Math.min(0.95, center + zoneW / 2),
    perfMin: Math.max(0.06, center - perfW / 2),
    perfMax: Math.min(0.94, center + perfW / 2),
    elapsed: 0,
    maxTime: 18,
    startX: G.P.x,
    startY: G.P.y,
  };
  G.P.med = false;
  audio.playSwing?.();
  G.say(`🎣 Đã quăng [${rod.name}]! Cá đang cắn câu — nhấn [E / Space / Click] khi kim vào vùng XANH/VÀNG!`, 3.5);
  return true;
}

export function updateInWorldFishing(G, dt) {
  const f = G && G.fishing;
  if (!f || !f.active || !G.P) return;
  if (Math.hypot(G.P.x - f.startX, G.P.y - f.startY) > 26) {
    cancelInWorldFishing(G, 'Đã thu cần câu.');
    return;
  }
  f.elapsed += dt;
  if (f.elapsed >= f.maxTime) {
    f.active = false;
    G.say(`💨 Chậm tay quá! ${f.species.name} đã nhả mồi bơi đi.`, 3);
    return;
  }
  // Subtle tug speed wobble on rarer fish
  const wobble = f.species.id === 'fish_spirit_koi' || f.species.id === 'treasure_chest'
    ? 1 + Math.sin(f.elapsed * 9) * 0.22
    : 1.0;
  f.pos += f.dir * f.speed * wobble * dt;
  if (f.pos >= 0.98) { f.pos = 0.98; f.dir = -1; }
  if (f.pos <= 0.02) { f.pos = 0.02; f.dir = 1; }
}

export function pullInWorldFishing(G, rng = Math.random) {
  const f = G && G.fishing;
  if (!f || !f.active || !G.P) return false;
  f.active = false;

  let accuracy = 0.15;
  if (f.pos >= f.perfMin && f.pos <= f.perfMax) accuracy = 0.98;
  else if (f.pos >= f.zoneMin && f.pos <= f.zoneMax) accuracy = 0.72;

  const res = resolveFishingCatch(G.P, accuracy, rng, f.species);
  if (res.ok) rollLifeSkillRareDrops(G, 'Câu Cá');
  if (Array.isArray(G.FX)) {
    G.FX.push({
      k: 't',
      x: G.P.x,
      y: G.P.y - 48,
      txt: res.ok ? (accuracy >= 0.90 ? `⭐ ${res.species.name}!` : `🐟 ${res.species.name}!`) : '💨 Tuột cá!',
      c: res.ok ? (accuracy >= 0.90 ? '#ffd54f' : '#69f0ae') : '#ff8a80',
      life: 1.5,
      m: 1.5,
    });
  }
  G.say(res.msg + (res.leveledUp ? ` (⬆ Câu Cá Cấp ${res.lv}!)` : ''), 4);
  G.autoSave?.();
  return res;
}

export function renderInWorldFishing(ctx, G, now) {
  const f = G && G.fishing;
  if (!f || !f.active || !G.P) return;
  const P = G.P;

  // 1. Animated water ripple + bobber + curving fishing rod & line
  ctx.save();
  const handX = P.x + (P.facingX < 0 ? -12 : 12);
  const handY = P.y - 18;
  const rodTipX = handX + (f.bobberX > P.x ? 26 : -26);
  const rodTipY = handY - 28 + Math.sin(now * 6) * 2;
  const bobberY = f.bobberY + Math.sin(now * 8) * 3;

  // Water ripples
  const r1 = 8 + ((now * 22) % 24);
  ctx.strokeStyle = 'rgba(180, 240, 255, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(f.bobberX, f.bobberY + 2, r1, r1 * 0.45, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rod shaft
  ctx.strokeStyle = f.rod?.color || '#d7ccc8';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(rodTipX, rodTipY);
  ctx.stroke();

  // Fishing line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(rodTipX, rodTipY);
  ctx.quadraticCurveTo((rodTipX + f.bobberX) / 2, (rodTipY + bobberY) / 2 + 12, f.bobberX, bobberY);
  ctx.stroke();

  // Bobber (red-white float)
  ctx.fillStyle = '#ff5252';
  ctx.beginPath();
  ctx.arc(f.bobberX, bobberY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(f.bobberX, bobberY + 2.5, 4, 0, Math.PI);
  ctx.fill();

  // 2. Crisp Fishing Timing Bar RIGHT ABOVE PLAYER'S HEAD (clearly colored HIT / PERFECT / MISS zones!)
  const bw = 156;
  const bh = 16;
  const bx = P.x - bw / 2;
  const by = P.y - 78;

  // Label pill above bar
  const title = `${f.species.name} (${f.species.rarityLabel})`;
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const tw = Math.ceil(ctx.measureText(title).width);
  ctx.fillStyle = 'rgba(12, 22, 40, 0.88)';
  ctx.beginPath();
  ctx.roundRect(P.x - tw / 2 - 7, by - 20, tw + 14, 16, 4);
  ctx.fill();
  ctx.fillStyle = f.species.color || '#ffe082';
  ctx.fillText(title, P.x, by - 8);

  // Outer bar (dark crimson miss background!)
  ctx.fillStyle = '#3b151a';
  ctx.strokeStyle = '#ffd54f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 5);
  ctx.fill();
  ctx.stroke();

  // Green HIT zone (clearly visible!)
  const gx = bx + 2 + f.zoneMin * (bw - 4);
  const gw = Math.max(8, (f.zoneMax - f.zoneMin) * (bw - 4));
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(gx, by + 2, gw, bh - 4);

  // Gold PERFECT zone inside green zone!
  const px = bx + 2 + f.perfMin * (bw - 4);
  const pw = Math.max(4, (f.perfMax - f.perfMin) * (bw - 4));
  ctx.fillStyle = '#ffd54f';
  ctx.fillRect(px, by + 2, pw, bh - 4);

  // Crisp sliding white needle
  const nx = bx + 2 + f.pos * (bw - 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(nx - 2.5, by - 2, 5, bh + 4);
  ctx.strokeStyle = '#091526';
  ctx.lineWidth = 1;
  ctx.strokeRect(nx - 2.5, by - 2, 5, bh + 4);

  // Hint below bar
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.lineWidth = 2.5;
  ctx.strokeText('[E / Space / Click] Giật cần!', P.x, by + bh + 12);
  ctx.fillText('[E / Space / Click] Giật cần!', P.x, by + bh + 12);
  ctx.restore();
}

// =========================================================
// 2. COOKING (Nấu Ăn tại Bếp Gia Viên hoặc Quán Trọ)
// =========================================================
export const COOKING_RECIPES = [
  {
    id: 'noodle', outKind: 'dish_longevity_noodle', name: 'Mì Trường Thọ',
    ingredients: [{ kind: 'crop_jade_rice', qty: 1 }, { kind: 'crop_spirit_cabbage', qty: 1 }],
    innSellPrice: 135, desc: 'Hồi 45% HP & 35% MP · Tặng NPC hoặc bán Chủ Quán Trọ lấy 135💎.',
  },
  {
    id: 'steamed_fish', outKind: 'dish_steamed_fish', name: 'Cá Hấp Linh Thảo',
    ingredients: [{ kind: 'fish_gold_carp', qty: 1 }, { kind: 'crop_white_herb', qty: 1 }],
    innSellPrice: 225, desc: 'Hồi 65% HP & 45% MP · Bán Chủ Quán Trọ lấy 225💎.',
  },
  {
    id: 'peach_tea', outKind: 'dish_peach_tea', name: 'Trà Hoa Đào',
    ingredients: [{ kind: 'crop_longjing_tea', qty: 1 }, { kind: 'crop_sweet_peach', qty: 1 }],
    innSellPrice: 210, desc: 'Hồi 70% MP · Quà yêu thích của Tiểu Nguyệt & tao nhân.',
  },
  {
    id: 'mooncake', outKind: 'dish_mooncake', name: 'Bánh Trung Thu Tiên',
    ingredients: [{ kind: 'crop_jade_rice', qty: 1 }, { kind: 'spirit_egg', qty: 1 }],
    innSellPrice: 295, desc: 'Hồi 80% HP & 80% MP · Đặc sản siêu lợi nhuận (295💎)!',
  },
];

export function cookDish(P, recipeId) {
  const rec = COOKING_RECIPES.find((r) => r.id === recipeId);
  if (!rec) return { ok: false, error: 'Công thức không tồn tại.' };
  for (const ing of rec.ingredients) {
    if (countMaterialInBag(P, ing.kind) < ing.qty) {
      const sample = makeMaterial(ing.kind, 1);
      return { ok: false, error: `Thiếu ${ing.qty}× ${sample.n}.` };
    }
  }
  const previewDish = makeMaterial(rec.outKind, 1);
  if (!canAddItemToBag(P, previewDish)) {
    return { ok: false, error: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi nấu ăn.` };
  }
  for (const ing of rec.ingredients) consumeMaterialFromBag(P, ing.kind, ing.qty);

  const ls = ensureLifeSkills(P).cooking;
  const bonusQty = Math.random() < (ls.lv - 1) * 0.08 ? 2 : 1;
  const dish = makeMaterial(rec.outKind, bonusQty);
  addItemToBag(P, dish);
  const prog = gainLifeSkillXp(P, 'cooking', 35);
  audio.playLevelUp?.();
  return { ok: true, dish, qty: bonusQty, leveledUp: prog.leveledUp, lv: prog.lv };
}

export function sellAllDishesToInn(P) {
  const ls = ensureLifeSkills(P).cooking;
  const mult = 1 + (ls.lv - 1) * 0.05;
  let totalGold = 0;
  let count = 0;
  for (let i = P.bag.length - 1; i >= 0; i--) {
    const it = P.bag[i];
    const rec = COOKING_RECIPES.find((r) => r.outKind === it.kind);
    if (rec) {
      const qty = it.stack || 1;
      totalGold += Math.round(rec.innSellPrice * mult * qty);
      count += qty;
      P.bag.splice(i, 1);
    }
  }
  if (count > 0) {
    P.gold = (P.gold || 0) + totalGold;
    audio.playPickup?.();
  }
  return { count, totalGold };
}

export function openCookingUI(G, atInn = false) {
  const render = () => {
    const P = G.P;
    const ls = ensureLifeSkills(P).cooking;
    const rows = COOKING_RECIPES.map((r) => {
      const ingText = r.ingredients.map((i) => {
        const s = makeMaterial(i.kind, 1);
        const have = countMaterialInBag(P, i.kind);
        const col = have >= i.qty ? '#69f0ae' : '#ef9a9a';
        return `<span style="color:${col}">${s.n} (${have}/${i.qty})</span>`;
      }).join(' + ');
      return `<div class="ui-city-item" style="border-left:3px solid #ffb74d">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:#9A6300">🍜 ${r.name}</div>
          <div class="ui-city-sub">${ingText}</div>
          <div class="ui-city-sub">${r.desc}</div>
        </div>
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold cook-btn" data-id="${r.id}">Nấu</button>
      </div>`;
    }).join('');

    openPage(G, {
      id: 'lifeskill_cooking',
      icon: '🍳',
      title: atInn ? 'Bếp Quán Trọ & Thu Mua Món Ngon' : 'Bếp Nấu Ăn Gia Viên',
      subtitle: `Đầu Bếp Cấp ${ls.lv}/10 · Xác suất nhân đôi món: ${Math.round((ls.lv - 1) * 8)}%`,
      theme: 'ink',
      bodyHtml: `
        <section class="ui-panel" style="height:100%">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <div class="ui-panel-title" style="margin:0;border:none;padding:0">📖 Thực Đơn Tiên Gia (${COOKING_RECIPES.length} món)</div>
            ${atInn ? '<button type="button" id="sellInnDishesBtn" class="ui-btn ui-btn-jade">💰 Bán Toàn Bộ Món Cho Quán Trọ</button>' : ''}
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${rows}</div>
        </section>
      `,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.cook-btn').forEach((b) => {
          b.onclick = () => {
            const res = cookDish(P, b.dataset.id);
            if (res.ok) rollLifeSkillRareDrops(G, 'Nấu Ăn');
            showToast(res.ok ? `🍳 Nấu thành công ${res.qty}× ${res.dish.n}!` : res.error, res.ok ? 'success' : 'error');
            G.autoSave();
            render();
          };
        });
        const sellBtn = pageEl.querySelector('#sellInnDishesBtn');
        if (sellBtn) {
          sellBtn.onclick = () => {
            const s = sellAllDishesToInn(P);
            showToast(s.count ? `💰 Chủ Quán Trọ đã mua ${s.count} món ăn — thu về +${s.totalGold} Linh Thạch Hạ Phẩm!` : 'Bạn chưa có món ăn nào trong túi.', s.count ? 'success' : 'info');
            G.autoSave();
            render();
          };
        }
      },
    });
  };
  render();
}

// =========================================================
// 3. GATHERING (Khai Khoáng & Đốn Củi ở khu vực an toàn ven thành)
// =========================================================
export const GATHER_NODES = [
  // Peaceful outskirts around Thiên Thành (Region 0) — clear of walls, gates, NPCs & buildings
  { id: 'ore_1', kind: 'ore', name: 'Mỏ Quặng Đồng Ven Thành', x: 1620, y: 380, sprite: 'node_ore_vein', cooldownMs: 0 },
  { id: 'ore_2', kind: 'ore', name: 'Mỏ Huyền Thiết Cổ', x: 1640, y: 1150, sprite: 'node_ore_vein', cooldownMs: 0 },
  { id: 'ore_3', kind: 'ore', name: 'Mỏ Tinh Thạch Ven Sông', x: 1790, y: 780, sprite: 'node_ore_vein', cooldownMs: 0 },
  { id: 'wood_1', kind: 'wood', name: 'Bụi Trúc Thanh', x: 1585, y: 695, sprite: 'node_spirit_timber', cooldownMs: 0 },
  { id: 'wood_2', kind: 'wood', name: 'Cây Gỗ Linh Sam', x: 1605, y: 945, sprite: 'node_spirit_timber', cooldownMs: 0 },
  { id: 'wood_3', kind: 'wood', name: 'Cổ Mộc Ngoại Ô', x: 1785, y: 320, sprite: 'node_spirit_timber', cooldownMs: 0 },
  // Regional city outskirts (Region 1, 2, 4)
  { id: 'wood_r1', kind: 'wood', name: 'Gỗ Linh Sam Rừng Cổ', x: REGIONS[1].cityRect.x + 860, y: REGIONS[1].cityRect.y + 380, sprite: 'node_spirit_timber', cooldownMs: 0 },
  { id: 'ore_r2', kind: 'ore', name: 'Mỏ Tinh Thạch Thủy Động', x: REGIONS[2].cityRect.x + 860, y: REGIONS[2].cityRect.y + 380, sprite: 'node_ore_vein', cooldownMs: 0 },
  { id: 'ore_r4', kind: 'ore', name: 'Mỏ Huyền Thiết Thiên Nguyên', x: REGIONS[4].cityRect.x + 860, y: REGIONS[4].cityRect.y + 420, sprite: 'node_ore_vein', cooldownMs: 0 },
];

export function findNearestGatherNode(P, radius = 84) {
  let best = null, bestD = radius;
  for (const n of GATHER_NODES) {
    const d = Math.hypot(P.x - n.x, P.y - n.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export function gatherFromNode(P, node, nowMs = Date.now(), rng = Math.random) {
  if (!node) return { ok: false, error: 'Không có mỏ khoáng/cây gỗ ở gần.' };
  if (nowMs < (node.cooldownMs || 0)) {
    const rem = Math.ceil((node.cooldownMs - nowMs) / 1000);
    return { ok: false, error: `${node.name} đang tái sinh (còn ${rem}s).` };
  }
  const ls = ensureLifeSkills(P).gathering;
  const r = rng() + (ls.lv - 1) * 0.04;
  let matKind = 'copper_ore';
  let qty = 1 + (rng() < 0.35 + ls.lv * 0.05 ? 1 : 0);

  if (node.kind === 'ore') {
    if (r >= 0.92) matKind = 'spirit_crystal_ore';
    else if (r >= 0.68) matKind = 'enhance_stone';
    else if (r >= 0.38) matKind = 'black_iron';
    else matKind = 'copper_ore';
  } else {
    matKind = r >= 0.45 ? 'spirit_wood' : 'bamboo_wood';
  }

  const item = makeMaterial(matKind, qty);
  if (!canAddItemToBag(P, item)) {
    return { ok: false, error: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi thu thập.` };
  }
  const cdSec = Math.max(8, 22 - (ls.lv - 1) * 1.4);
  node.cooldownMs = nowMs + cdSec * 1000;
  addItemToBag(P, item);
  let spiritStonesHaPham = 0;
  let luckyOre = false;
  if (node.kind === 'ore') {
    // STRICT ORE MINING LAW: 90% -> 2..3 Hạ Phẩm | 10% (nhân phẩm) -> 3..10 Hạ Phẩm!
    spiritStonesHaPham = rollOreLinhThachHaPhamDrop(rng);
    luckyOre = spiritStonesHaPham >= 4;
    addCanonicalGold(P, spiritStonesHaPham, 'mine_ore_ha_pham');
  }
  const prog = gainLifeSkillXp(P, 'gathering', 28);
  audio.playSwing?.();
  return { ok: true, item, qty, haPham: spiritStonesHaPham, luckyOre, leveledUp: prog.leveledUp, lv: prog.lv };
}

export function renderGatherNodes(ctx, vLeft, vRight, vTop, vBottom, now) {
  const nowMs = Date.now();
  for (const n of GATHER_NODES) {
    if (n.x < vLeft - 100 || n.x > vRight + 100 || n.y < vTop - 100 || n.y > vBottom + 100) continue;
    const ready = nowMs >= (n.cooldownMs || 0);
    const img = assets.get(n.sprite);
    ctx.save();
    if (!ready) ctx.globalAlpha = 0.42;
    if (img) ctx.drawImage(img, n.x - 36, n.y - 34, 72, 64);
    const label = ready ? `${n.kind === 'ore' ? '⛏️' : '🪓'} ${n.name} [E]` : 'Đang hồi phục...';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tw = Math.ceil(ctx.measureText(label).width);
    const ly = n.y + 42;
    ctx.fillStyle = 'rgba(16, 11, 8, 0.78)';
    ctx.beginPath();
    ctx.roundRect(n.x - tw / 2 - 6, ly - 11, tw + 12, 16, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = ready ? '#ffe082' : '#cfd8dc';
    ctx.fillText(label, n.x, ly + 1);
    ctx.restore();
  }
}

// =========================================================
// 4. TRADING CARAVAN (Thương Nhân Chạy Hàng Giữa 10 Thành)
// =========================================================
export const CARAVAN_GOODS = [
  { kind: 'cargo_silk', name: 'Lụa Thảo Nguyên', originRegion: 0, baseBuy: 80, hotRegions: [5, 8, 3] },
  { kind: 'cargo_wood_carving', name: 'Mộc Điêu Cổ Lâm', originRegion: 1, baseBuy: 95, hotRegions: [4, 5, 8] },
  { kind: 'cargo_crystal', name: 'Thủy Tinh Thủy Động', originRegion: 2, baseBuy: 120, hotRegions: [3, 5, 6] },
  { kind: 'cargo_volcanic_gem', name: 'Hỏa Tinh Nham', originRegion: 3, baseBuy: 140, hotRegions: [8, 2, 0] },
  { kind: 'cargo_celestial_tea', name: 'Tiên Trà Thiên Nguyên', originRegion: 4, baseBuy: 150, hotRegions: [0, 6, 8] },
  { kind: 'cargo_spice', name: 'Hương Liệu Sa Mạc', originRegion: 5, baseBuy: 130, hotRegions: [0, 1, 2] },
  { kind: 'cargo_demon_ink', name: 'Mực Huyền Ma Vực', originRegion: 6, baseBuy: 180, hotRegions: [4, 0, 1] },
  { kind: 'cargo_ice_amber', name: 'Băng Phách Băng Vực', originRegion: 8, baseBuy: 195, hotRegions: [3, 5, 4] },
];

export function getCaravanSellPrice(goodKind, targetRegionId, skillLv = 1, rodeMount = false) {
  const g = CARAVAN_GOODS.find((c) => c.kind === goodKind);
  if (!g) return 50;
  if (g.originRegion === targetRegionId) return Math.round(g.baseBuy * 0.85);
  const isHot = g.hotRegions.includes(targetRegionId);
  const distFactor = Math.min(0.65, Math.abs(targetRegionId - g.originRegion) * 0.11);
  const baseMult = (isHot ? 1.85 : 1.35) + distFactor + (skillLv - 1) * 0.04;
  const mountBonus = rodeMount ? 1.25 : 1.0; // +25% bonus for riding mount manually!
  return Math.round(g.baseBuy * baseMult * mountBonus);
}

export function buyCaravanGood(P, goodKind, qty = 1, currentRegionId = 0) {
  const g = CARAVAN_GOODS.find((c) => c.kind === goodKind);
  if (!g) return { ok: false, error: 'Đặc sản không tồn tại.' };
  const cost = g.baseBuy * qty;
  if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost} Linh Thạch.` };
  const item = makeMaterial(goodKind, qty);
  if (!canAddItemToBag(P, item)) {
    return { ok: false, error: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi mua hàng.` };
  }
  P.gold -= cost;
  item.boughtRegion = currentRegionId;
  item.usedTeleport = false;
  addItemToBag(P, item);
  audio.playPickup?.();
  return { ok: true, cost, item };
}

export function sellCaravanGood(P, bagIdx, currentRegionId) {
  const ls = ensureLifeSkills(P).trading;
  const maxTrips = 6 + Math.floor((ls.lv - 1) / 2);
  if ((ls.tripsUsed || 0) >= maxTrips) {
    return { ok: false, error: `Đã hết ${maxTrips} lượt giao thương trong chu kỳ 10 phút này!` };
  }
  const it = P.bag[bagIdx];
  if (!it || !it.cargo) return { ok: false, error: 'Vật phẩm không phải đặc sản thương hội.' };
  const rodeMount = !it.usedTeleport && it.boughtRegion !== currentRegionId;
  const unitPrice = getCaravanSellPrice(it.kind, currentRegionId, ls.lv, rodeMount);
  const qty = it.stack || 1;
  const total = unitPrice * qty;
  P.gold = (P.gold || 0) + total;
  P.bag.splice(bagIdx, 1);
  ls.tripsUsed = (ls.tripsUsed || 0) + 1;
  const prog = gainLifeSkillXp(P, 'trading', 45);
  audio.playLevelUp?.();
  return { ok: true, total, qty, rodeMount, leveledUp: prog.leveledUp, lv: prog.lv };
}

export function markCaravanTeleported(P) {
  if (!P || !Array.isArray(P.bag)) return;
  for (const it of P.bag) {
    if (it && it.cargo) it.usedTeleport = true;
  }
}

export function openCaravanUI(G) {
  const render = () => {
    const P = G.P;
    const reg = getRegionAt(P.x, P.y) || REGIONS[0];
    const ls = ensureLifeSkills(P).trading;
    const maxTrips = 6 + Math.floor((ls.lv - 1) / 2);

    const localGoods = CARAVAN_GOODS.filter((c) => c.originRegion === reg.id);
    const localToShow = localGoods.length ? localGoods : [CARAVAN_GOODS[0]];

    const buyRows = localToShow.map((g) => {
      const hotNames = g.hotRegions.map((id) => REGIONS[id]?.city || `Vùng ${id + 1}`).join(', ');
      return `<div class="ui-city-item" style="border-left:3px solid #42a5f5">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:#9A6300">📦 ${g.name} <span style="color:#1E6B3A">(${g.baseBuy} Linh Thạch Hạ Phẩm/kiện)</span></div>
          <div class="ui-city-sub" style="color:#1B5599">Thành khan hiếm (giá cao): ${hotNames}</div>
        </div>
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold car-buy-btn" data-k="${g.kind}">Mua 1 kiện</button>
      </div>`;
    }).join('');

    const cargoInBag = P.bag
      .map((it, idx) => ({ it, idx }))
      .filter(({ it }) => it && it.cargo);
    const sellRows = cargoInBag.length
      ? cargoInBag.map(({ it, idx }) => {
          const rodeMount = !it.usedTeleport && it.boughtRegion !== reg.id;
          const sellUnit = getCaravanSellPrice(it.kind, reg.id, ls.lv, rodeMount);
          return `<div class="ui-city-item" style="border-left:3px solid #69f0ae">
            <div class="ui-city-info">
              <div class="ui-city-name">${it.n} ×${it.stack || 1}</div>
              <div class="ui-city-sub">Bán tại <b>${reg.city}</b>: <b style="color:#9A6300">${sellUnit * (it.stack || 1)} Linh Thạch Hạ Phẩm</b>${rodeMount ? ' <span style="color:#1E6B3A">(+25% Tự Cưỡi Thú!)</span>' : ''}</div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-jade car-sell-btn" data-idx="${idx}">Bán ngay</button>
          </div>`;
        }).join('')
      : '<div class="ui-inspector-empty">Bạn chưa mang theo đặc sản nào. Mua đặc sản địa phương rồi cưỡi thú sang thành khác bán kiếm lời lớn!</div>';

    openPage(G, {
      id: 'lifeskill_caravan',
      icon: '🐪',
      title: `Thương Hội Chạy Hàng — ${reg.city}`,
      subtitle: `Thương Nhân Cấp ${ls.lv}/10 · Lượt giao thương: ${ls.tripsUsed}/${maxTrips}`,
      theme: 'ink',
      bodyHtml: `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div class="ui-panel-title">📥 Mua Đặc Sản Địa Phương (${reg.city})</div>
            <div style="font-size:12px;color:#1B5599;margin-bottom:6px">Mẹo: Tự cưỡi thú chạy hàng giữa các thành (không dùng Truyền Tống) nhận thêm <b>+25% lợi nhuận</b>!</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${buyRows}</div>
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">📤 Bán Đặc Sản Đang Chở (${cargoInBag.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${sellRows}</div>
          </section>
        </div>
      `,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.car-buy-btn').forEach((b) => {
          b.onclick = () => {
            const res = buyCaravanGood(P, b.dataset.k, 1, reg.id);
            showToast(res.ok ? `📦 Đã nhập 1 kiện ${res.item.n} (-${res.cost} Linh Thạch Hạ Phẩm)!` : res.error, res.ok ? 'success' : 'error');
            G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.car-sell-btn').forEach((b) => {
          b.onclick = () => {
            const res = sellCaravanGood(P, +b.dataset.idx, reg.id);
            if (res.ok) rollLifeSkillRareDrops(G, 'Thương Nhân');
            showToast(res.ok ? `💰 Giao hàng thành công! Thu về +${res.total} Linh Thạch Hạ Phẩm${res.rodeMount ? ' (+25% cưỡi thú!)' : ''}!` : res.error, res.ok ? 'success' : 'error', 3500);
            G.autoSave();
            render();
          };
        });
      },
    });
  };
  render();
}

export function rollLifeSkillRareDrops(G, activityLabel = 'Nghề An Nhàn', rng = Math.random) {
  if (!G || !G.P) return { divineManual: null, pillRecipe: null, divineFurnace: null };
  return {
    divineManual: rollDivineManualDrop(G, activityLabel, rng),
    worldManual: grantRandomWorldManualDrop(G, activityLabel, 0.14, rng),
    pillRecipe: rollPillRecipeDrop(G, activityLabel, rng),
    divineFurnace: rollDivineFurnaceDiscovery(G, activityLabel, rng),
  };
}
