import { openPage, showToast } from '../core/uiManager.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { makeMaterial, addItemToBag, countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { REGIONS, isPointInWater, getRegionAt } from '../config/worldData.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';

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
// 1. FISHING (Câu Cá bên bất kỳ bờ sông/hồ hoặc ao Gia Viên)
// =========================================================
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

export function resolveFishingCatch(P, accuracy = 0.8, rng = Math.random) {
  const ls = ensureLifeSkills(P).fishing;
  const roll = rng() + (ls.lv - 1) * 0.035 + (accuracy >= 0.85 ? 0.14 : 0);

  if (accuracy < 0.35) {
    return { ok: false, msg: 'Cá đã giật đứt mồi chạy mất! Hãy canh thanh vào vùng xanh/vàng.' };
  }

  let rewardMsg = '';
  let item = null;
  let bonusGold = 0;

  if (roll >= 1.02) {
    // Sunken Treasure Chest!
    bonusGold = 180 + ls.lv * 35;
    P.gold = (P.gold || 0) + bonusGold;
    item = makeMaterial('spirit_pearl', 1);
    addItemToBag(P, item);
    rewardMsg = `🎁 Rương Báu Đáy Hồ! +${bonusGold} Linh Thạch & 1× Ngọc Trai Linh Thủy!`;
  } else if (roll >= 0.78) {
    item = makeMaterial('fish_spirit_koi', 1);
    addItemToBag(P, item);
    rewardMsg = `✨ Câu được ${item.n} (bán giá rất cao)!`;
  } else if (roll >= 0.48) {
    item = makeMaterial('fish_ice_trout', 1);
    addItemToBag(P, item);
    rewardMsg = `🐟 Câu được ${item.n}!`;
  } else {
    item = makeMaterial('fish_gold_carp', 1);
    addItemToBag(P, item);
    rewardMsg = `🐟 Câu được ${item.n}!`;
  }

  const prog = gainLifeSkillXp(P, 'fishing', accuracy >= 0.85 ? 36 : 24);
  audio.playPickup?.();
  return { ok: true, item, bonusGold, msg: rewardMsg, leveledUp: prog.leveledUp, lv: prog.lv };
}

let fishRaf = null;
export function startFishingMiniGame(G) {
  if (!G || !G.P) return;
  if (!isNearWaterForFishing(G)) {
    G.say('🎣 Hãy đứng gần bờ sông, hồ nước hoặc Ao Gia Viên để thả cần câu!', 3);
    return;
  }
  if (fishRaf) { cancelAnimationFrame(fishRaf); fishRaf = null; }
  const ls = ensureLifeSkills(G.P).fishing;
  let pos = 0.1, dir = 1;
  const speed = Math.max(0.55, 1.05 - (ls.lv - 1) * 0.045);
  const sweetMin = Math.max(0.30, 0.38 - (ls.lv - 1) * 0.012);
  const sweetMax = Math.min(0.70, 0.62 + (ls.lv - 1) * 0.012);
  let lastT = performance.now();
  let stopped = false;

  const bodyHtml = `
    <section class="ui-panel" style="max-width:620px;margin:0 auto;text-align:center">
      <div class="ui-panel-title">🎣 Câu Cá An Nhàn — Nghề Cấp ${ls.lv}/10</div>
      <div style="font-size:13px;color:#1B5599;margin-bottom:14px">Bấm <b>Giật Cần</b> đúng lúc phao trượt vào vùng sáng lục-vàng để câu cá quý & cơ hội rớt kỳ ngộ!</div>
      <div style="position:relative;height:34px;background:#F3E7C9;border:2px solid #29b6f6;border-radius:3px;overflow:hidden;margin:14px 0">
        <div style="position:absolute;top:0;bottom:0;left:${Math.round(sweetMin * 100)}%;width:${Math.round((sweetMax - sweetMin) * 100)}%;background:#F3E7C9;opacity:.88"></div>
        <div id="fishCursor" style="position:absolute;top:2px;bottom:2px;width:14px;border-radius:3px;background:#fff;box-shadow:0 0 10px #fff;left:10%"></div>
      </div>
      <div id="fishResult" style="min-height:26px;font-size:13.5px;color:#9A6300;margin:12px 0">Cá đang rỉa mồi...</div>
      <div style="display:flex;gap:10px;justify-content:center">
        <button type="button" id="fishPullBtn" class="ui-btn ui-btn-gold" style="min-width:180px">🎣 Giật Cần!</button>
        <button type="button" id="fishAgainBtn" class="ui-btn ui-btn-jade" style="display:none;min-width:180px">🔄 Thả Cần Tiếp</button>
      </div>
    </section>
  `;

  const stopLoop = () => {
    stopped = true;
    if (fishRaf) { cancelAnimationFrame(fishRaf); fishRaf = null; }
  };

  openPage(G, {
    id: 'lifeskill_fishing',
    icon: '🎣',
    title: 'Câu Cá An Nhàn',
    subtitle: `Nghề Câu Cá Cấp ${ls.lv}/10`,
    theme: 'ink',
    bodyHtml,
    onClose: stopLoop,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    onMount: (pageEl) => {
      const step = (now) => {
        if (stopped) return;
        const cur = pageEl.querySelector('#fishCursor');
        if (!cur || !cur.isConnected) { stopLoop(); return; }
        const dt = Math.min(0.05, (now - lastT) / 1000);
        lastT = now;
        pos += dir * speed * dt;
        if (pos >= 0.96) { pos = 0.96; dir = -1; }
        if (pos <= 0.02) { pos = 0.02; dir = 1; }
        cur.style.left = `${Math.round(pos * 100)}%`;
        fishRaf = requestAnimationFrame(step);
      };
      fishRaf = requestAnimationFrame(step);

      const pullBtn = pageEl.querySelector('#fishPullBtn');
      const againBtn = pageEl.querySelector('#fishAgainBtn');
      if (pullBtn) {
        pullBtn.onclick = () => {
          stopLoop();
          const distFromCenter = Math.abs(pos - 0.5);
          const halfSweet = (sweetMax - sweetMin) / 2;
          const accuracy = distFromCenter <= halfSweet ? (1 - (distFromCenter / halfSweet) * 0.35) : 0.2;
          const res = resolveFishingCatch(G.P, accuracy);
          if (res.ok) rollLifeSkillRareDrops(G, 'Câu Cá');
          const out = pageEl.querySelector('#fishResult');
          if (out) out.innerHTML = res.ok
            ? `<b style="color:#1E6B3A">${res.msg}</b>${res.leveledUp ? ` <span style="color:#9A6300">(⬆ Câu Cá Cấp ${res.lv}!)</span>` : ''}`
            : `<span style="color:#A8201A">${res.msg}</span>`;
          G.autoSave();
          pullBtn.style.display = 'none';
          if (againBtn) {
            againBtn.style.display = 'inline-flex';
            againBtn.onclick = () => startFishingMiniGame(G);
          }
        };
      }
    },
  });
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
            showToast(s.count ? `💰 Chủ Quán Trọ đã mua ${s.count} món ăn — thu về +${s.totalGold} LT!` : 'Bạn chưa có món ăn nào trong túi.', s.count ? 'success' : 'info');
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
  const cdSec = Math.max(8, 22 - (ls.lv - 1) * 1.4);
  node.cooldownMs = nowMs + cdSec * 1000;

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
  addItemToBag(P, item);
  const prog = gainLifeSkillXp(P, 'gathering', 28);
  audio.playSwing?.();
  return { ok: true, item, qty, leveledUp: prog.leveledUp, lv: prog.lv };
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
  P.gold -= cost;
  const item = makeMaterial(goodKind, qty);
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
          <div class="ui-city-name" style="color:#9A6300">📦 ${g.name} <span style="color:#1E6B3A">(${g.baseBuy} LT/kiện)</span></div>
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
              <div class="ui-city-sub">Bán tại <b>${reg.city}</b>: <b style="color:#9A6300">${sellUnit * (it.stack || 1)} LT</b>${rodeMount ? ' <span style="color:#1E6B3A">(+25% Tự Cưỡi Thú!)</span>' : ''}</div>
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
            showToast(res.ok ? `📦 Đã nhập 1 kiện ${res.item.n} (-${res.cost} LT)!` : res.error, res.ok ? 'success' : 'error');
            G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.car-sell-btn').forEach((b) => {
          b.onclick = () => {
            const res = sellCaravanGood(P, +b.dataset.idx, reg.id);
            if (res.ok) rollLifeSkillRareDrops(G, 'Thương Nhân');
            showToast(res.ok ? `💰 Giao hàng thành công! Thu về +${res.total} LT${res.rodeMount ? ' (+25% cưỡi thú!)' : ''}!` : res.error, res.ok ? 'success' : 'error', 3500);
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
    pillRecipe: rollPillRecipeDrop(G, activityLabel, rng),
    divineFurnace: rollDivineFurnaceDiscovery(G, activityLabel, rng),
  };
}
