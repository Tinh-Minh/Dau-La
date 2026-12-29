import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { openFamilyModal } from './familySystem.js';
import { HOMESTEAD_W, HOMESTEAD_H, HS_LOCS, getHomesteadColliders, renderHomesteadWorldRich } from '../render/privateMaps.js';
export { HOMESTEAD_W, HOMESTEAD_H, HS_LOCS, getHomesteadColliders };
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { HOMESTEAD_TIER4_VEIN_MULT, HOMESTEAD_TIER4_PASSIVE_MULT } from '../config/balanceConstants.js';
import { clearHeavyWound, recalcStats } from '../entities/player.js';
import { checkEscapeBlocked } from './pkKarmaSystem.js';
import {
  ensureFarmState, syncFarmPlots, getPlotProgress, getPlotSpriteKey,
  openPlotActionModal, openSeedShopUI, buyLivestock, harvestLivestock, CROP_DEFS
} from './farming.js';
import { openCookingUI, startFishingMiniGame } from './lifeSkills.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';

// HOMESTEAD_W (2200) & HOMESTEAD_H (1600) re-exported from ../render/privateMaps.js

// Peaceful riverside outskirts gate near Thiên Thành
export const HOMESTEAD_OVERWORLD_GATE = { x: 1620, y: 820, r: 78, name: 'Cổng Khu Gia Viên Ven Sông' };

export const LAND_TIERS = [
  { tier: 1, name: 'Lô Đất Nhỏ Ven Sông', cost: 350, maxHouse: 2, desc: 'Mở quyền vào Gia Viên riêng an toàn 100%, xây tới Nhà Cấp 2.' },
  { tier: 2, name: 'Lô Đất Trung Bình Phủ Viện', cost: 1200, maxHouse: 3, desc: 'Mở rộng sân vườn, cho phép xây Cẩm Tú Đình Viện (Cấp 3).' },
  { tier: 3, name: 'Lô Đất Rộng Tiên Cảnh', cost: 3200, maxHouse: 4, desc: 'Phong thủy tụ linh cực phẩm — mở khóa Tụ Linh Tiên Phủ (Cấp 4)!' },
];

export const HOUSE_TIERS = [
  {
    tier: 1, name: 'Thảo Lư (Nhà Tranh Ven Suối)', sprite: 'house_tier_1',
    gold: 200, wood: 4, ore: 0, minLand: 1, plots: 6,
    perks: 'Giường nghỉ hồi đầy HP/MP miễn phí · 6 ô đất trồng trọt · 1 rương đồ.',
  },
  {
    tier: 2, name: 'Thanh Trúc Mộc Ốc (Nhà Gỗ Cổ Trang)', sprite: 'house_tier_2',
    gold: 750, wood: 10, ore: 4, minLand: 1, plots: 12,
    perks: '12 ô đất trồng trọt · Mở Bếp Nấu Ăn tại gia & Chuồng Nuôi Gà Linh / Ao Cá Koi.',
  },
  {
    tier: 3, name: 'Cẩm Tú Đình Viện (Phủ Đệ Sân Vườn)', sprite: 'house_tier_3',
    gold: 2200, wood: 18, ore: 10, minLand: 2, plots: 18,
    perks: '18 ô đất · Lò Luyện Đan riêng & Lò Rèn riêng (+5% tỷ lệ thành công tại gia!).',
  },
  {
    tier: 4, name: 'Tụ Linh Tiên Phủ (Biệt Phủ Tiên Gia)', sprite: 'house_tier_4',
    gold: 5500, wood: 30, ore: 18, minLand: 3, plots: 24,
    perks: '24 ô đất · Tiểu Linh Mạch an toàn (+65% Tu Vi, hồi Sinh Mệnh/Nội Năng ×2, hóa giải Trọng Thương ngay lập tức).',
  },
];

export const DECOR_CATALOG = [
  { kind: 'tea_table', name: 'Bàn Trà Đá Hoa Đào', price: 120, sprite: 'prop_tea_table' },
  { kind: 'peach_tree', name: 'Cây Đào Tiên Sân Vườn', price: 150, sprite: 'prop_peach' },
  { kind: 'rockery', name: 'Hòn Non Bộ Thạch Sơn', price: 180, sprite: 'prop_rockery_bonsai' },
  { kind: 'lantern', name: 'Đèn Đá Cổ Trang', price: 90, sprite: 'prop_stone_lantern' },
];

// HS_LOCS re-exported from ../render/privateMaps.js

export function getPlotCoords(idx) {
  const { x, y, cols, cellW, cellH } = HS_LOCS.farmOrigin;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  return { x: x + col * cellW, y: y + row * cellH };
}

export function getHomesteadCraftBonus(G) {
  if (!G || !G.inHomestead || !G.P || !G.P.homestead) return 0;
  return (G.P.homestead.houseTier || 0) >= 3 ? 0.05 : 0;
}

export function getHomesteadVeinMultiplier(G) {
  if (!G || !G.inHomestead || !G.P || !G.P.homestead) return 1.0;
  if ((G.P.homestead.houseTier || 0) < 4) return 1.0;
  const d = Math.hypot(G.P.x - HS_LOCS.vein.x, G.P.y - HS_LOCS.vein.y);
  return d <= 150 ? HOMESTEAD_TIER4_VEIN_MULT : HOMESTEAD_TIER4_PASSIVE_MULT; // +65% safe Tu Vi at Tier 4 vein!
}

export function purchaseLandTier(P, tier, discount = 1.0) {
  const hs = ensureFarmState(P);
  const def = LAND_TIERS.find((l) => l.tier === tier);
  if (!def) return { ok: false, error: 'Gói đất không hợp lệ.' };
  if ((hs.landTier || 0) >= tier) return { ok: false, error: 'Bạn đã sở hữu lô đất này rồi.' };
  if (tier > (hs.landTier || 0) + 1) return { ok: false, error: 'Hãy mua theo thứ tự từ nhỏ đến lớn.' };
  const cost = Math.max(1, Math.round(def.cost * discount));
  if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost} Linh Thạch để mua ${def.name}.` };

  P.gold -= cost;
  hs.landTier = tier;
  if (hs.houseTier < 1) {
    // Automatically grant starter Tier 1 Thảo Lư plot access if player wants, or let them build Tier 1!
    // We build Tier 1 Thảo Lư immediately upon buying land OR allow upgrading smoothly:
    hs.houseTier = 1;
    syncFarmPlots(P);
  }
  audio.playLevelUp?.();
  return { ok: true, cost, def };
}

export function upgradeHouseTier(P, targetTier, discount = 1.0) {
  const hs = ensureFarmState(P);
  const def = HOUSE_TIERS.find((h) => h.tier === targetTier);
  if (!def) return { ok: false, error: 'Cấp nhà không hợp lệ.' };
  if ((hs.landTier || 0) < def.minLand) {
    return { ok: false, error: `Cần sở hữu Lô Đất Cấp ${def.minLand} trước khi xây ${def.name}.` };
  }
  if ((hs.houseTier || 0) >= targetTier) return { ok: false, error: 'Nhà của bạn đã đạt hoặc vượt cấp này.' };
  if (targetTier > (hs.houseTier || 0) + 1) return { ok: false, error: 'Hãy nâng cấp nhà theo từng cấp.' };

  const goldCost = Math.max(1, Math.round(def.gold * discount));
  if ((P.gold || 0) < goldCost) return { ok: false, error: `Cần ${goldCost} Linh Thạch.` };

  const totalWood = countMaterialInBag(P, 'spirit_wood') + countMaterialInBag(P, 'bamboo_wood');
  const totalOre = countMaterialInBag(P, 'black_iron') + countMaterialInBag(P, 'copper_ore') + countMaterialInBag(P, 'spirit_crystal_ore');
  if (def.wood > 0 && totalWood < def.wood) {
    return { ok: false, error: `Cần ${def.wood} gỗ (Gỗ Linh Sam / Trúc Thanh — hiện có ${totalWood}). Hãy đốn củi ven thành!` };
  }
  if (def.ore > 0 && totalOre < def.ore) {
    return { ok: false, error: `Cần ${def.ore} khoáng thạch (Quặng Đồng / Huyền Thiết — hiện có ${totalOre}). Hãy đào mỏ ven thành!` };
  }

  P.gold -= goldCost;
  // Consume wood
  let needW = def.wood;
  if (needW > 0) {
    const takeB = Math.min(needW, countMaterialInBag(P, 'bamboo_wood'));
    if (takeB > 0) { consumeMaterialFromBag(P, 'bamboo_wood', takeB); needW -= takeB; }
    if (needW > 0) consumeMaterialFromBag(P, 'spirit_wood', needW);
  }
  // Consume ore
  let needO = def.ore;
  if (needO > 0) {
    const takeC = Math.min(needO, countMaterialInBag(P, 'copper_ore'));
    if (takeC > 0) { consumeMaterialFromBag(P, 'copper_ore', takeC); needO -= takeC; }
    const takeI = Math.min(needO, countMaterialInBag(P, 'black_iron'));
    if (takeI > 0) { consumeMaterialFromBag(P, 'black_iron', takeI); needO -= takeI; }
    if (needO > 0) consumeMaterialFromBag(P, 'spirit_crystal_ore', needO);
  }

  hs.houseTier = targetTier;
  syncFarmPlots(P);
  audio.playLevelUp?.();
  return { ok: true, goldCost, def };
}

export function enterHomestead(G) {
  if (!G || !G.P) return false;
  const esc = checkEscapeBlocked(G, 'vào Gia Viên');
  if (esc.blocked) {
    G.say?.(esc.error, 4.0);
    showToast?.(esc.error, 'error');
    return false;
  }
  const hs = ensureFarmState(G.P);
  if ((hs.landTier || 0) < 1) {
    G.say('Bạn chưa có đất Gia Viên! Hãy gặp Quan Địa Chính trong Thiên Thành để mua đất.', 3.5);
    return false;
  }
  if (G.dungeon || G.inCelestialRealm) {
    G.say('Hãy rời Phó Bản / Thánh Thiên Giới trước khi về Gia Viên.', 2.5);
    return false;
  }
  if (G.inHomestead) return true;
  if (G.inSect) {
    G.inSect = false;
    G._homesteadReturnPos = G._sectReturnPos || { x: HOMESTEAD_OVERWORLD_GATE.x, y: HOMESTEAD_OVERWORLD_GATE.y + 70 };
  } else {
    G._homesteadReturnPos = { x: G.P.x, y: G.P.y };
  }
  G.clearCrimeAndAggro?.();
  G.inHomestead = true;
  assets.prefetchHomesteadAssets?.();
  G.P.x = HS_LOCS.gate.x;
  G.P.y = HS_LOCS.gate.y - 95;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  if (Array.isArray(G.retinue)) {
    G.retinue.forEach((f, idx) => { f.x = G.P.x + (idx % 2 === 0 ? -48 : 48); f.y = G.P.y + 24 + idx * 14; });
  }
  syncFarmPlots(G.P);
  const curedWound = clearHeavyWound(G.P);
  if (curedWound) recalcStats(G.P);
  audio.playLevelUp?.();
  G.say(`🏡 Chào mừng về Gia Viên — ${HOUSE_TIERS[(hs.houseTier || 1) - 1].name}!${curedWound ? ' Đã hóa giải Trọng Thương!' : ' An toàn tuyệt đối.'}`, 3.5);
  G.saveNowMilestone?.('map_transition');
  return true;
}

export function exitHomestead(G) {
  if (!G || !G.inHomestead) return;
  G.inHomestead = false;
  G.clearCrimeAndAggro?.();
  const ret = G._homesteadReturnPos || { x: HOMESTEAD_OVERWORLD_GATE.x, y: HOMESTEAD_OVERWORLD_GATE.y + 70 };
  G.P.x = ret.x;
  G.P.y = ret.y;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  if (Array.isArray(G.retinue)) {
    G.retinue.forEach((f, idx) => { f.x = G.P.x + (idx % 2 === 0 ? -48 : 48); f.y = G.P.y + 24 + idx * 14; });
  }
  G.say('Đã rời Gia Viên trở lại Đại Lục.', 2.2);
  G.saveNowMilestone?.('map_transition');
}

export function interactHomestead(G) {
  if (!G || !G.inHomestead || !G.P) return false;
  const P = G.P;
  const hs = ensureFarmState(P);
  const plots = syncFarmPlots(P);

  // 1. Exit gate
  if (Math.hypot(P.x - HS_LOCS.gate.x, P.y - HS_LOCS.gate.y) < 82) {
    exitHomestead(G);
    return true;
  }
  // 2. Nearest Farm Plot
  let bestPlot = -1, bestD = 72;
  for (let i = 0; i < plots.length; i++) {
    const c = getPlotCoords(i);
    const d = Math.hypot(P.x - c.x, P.y - c.y);
    if (d < bestD) { bestD = d; bestPlot = i; }
  }
  if (bestPlot >= 0) {
    openPlotActionModal(G, bestPlot);
    return true;
  }
  // 3. House (Bed full heal + cure heavy wound + Manage/Upgrade/Decor)
  if (Math.hypot(P.x - HS_LOCS.house.x, P.y - HS_LOCS.house.y) < 135) {
    const curedWound = clearHeavyWound(P);
    if (curedWound) recalcStats(P);
    P.hp = P.mhp;
    P.mp = P.mmp;
    if (curedWound) G.say?.('🛏️ Nghỉ ngơi tại Gia Viên đã hóa giải Trọng Thương & hồi đầy Sinh Mệnh/Nội Năng!', 3.2);
    audio.playLevelUp?.();
    openHomesteadManageModal(G);
    return true;
  }
  // 4. Cooking Stove (Tier 2+)
  if ((hs.houseTier || 0) >= 2 && Math.hypot(P.x - HS_LOCS.stove.x, P.y - HS_LOCS.stove.y) < 78) {
    openCookingUI(G, false);
    return true;
  }
  // 5. Spirit Coop (Tier 2+)
  if ((hs.houseTier || 0) >= 2 && Math.hypot(P.x - HS_LOCS.coop.x, P.y - HS_LOCS.coop.y) < 86) {
    openLivestockModal(G);
    return true;
  }
  // 6. Private Forge (Tier 3+)
  if ((hs.houseTier || 0) >= 3 && Math.hypot(P.x - HS_LOCS.forge.x, P.y - HS_LOCS.forge.y) < 76) {
    G.say('🔥 Lò Rèn Gia Viên (+5% tỷ lệ cường hóa)!', 2.5);
    G.openForge();
    return true;
  }
  // 7. Private Alchemy Furnace (Tier 3+)
  if ((hs.houseTier || 0) >= 3 && Math.hypot(P.x - HS_LOCS.alchemy.x, P.y - HS_LOCS.alchemy.y) < 76) {
    G.say('⚗️ Lò Luyện Đan Gia Viên (+5% tỷ lệ ra Thượng Phẩm/Thần Đan)!', 2.5);
    G.openAlchemy();
    return true;
  }
  // 8. Fishing Pier or Koi Pond
  const nearPier = HS_LOCS.pier && Math.hypot(P.x - HS_LOCS.pier.x, P.y - HS_LOCS.pier.y) < 105;
  const pdx = (P.x - HS_LOCS.pond.x) / (HS_LOCS.pond.rx + 65);
  const pdy = (P.y - HS_LOCS.pond.y) / (HS_LOCS.pond.ry + 65);
  if (nearPier || pdx * pdx + pdy * pdy <= 1) {
    startFishingMiniGame(G);
    return true;
  }
  // 9. Spouse & Children roaming in courtyard
  const fam = P.family;
  if (fam && (fam.spouse || (fam.children && fam.children.length))) {
    if (Math.hypot(P.x - 1090, P.y - 610) < 230) {
      openFamilyModal(G);
      return true;
    }
  }
  return false;
}

export function openLivestockModal(G) {
  const render = () => {
    const hs = ensureFarmState(G.P);
    const lv = hs.livestock;
    const bodyHtml = `
      <div class="ui-grid-2-eq">
        <section class="ui-panel">
          <div class="ui-panel-title">🐔 Chuồng Gà Linh (${lv.chickens || 0}/4 con)</div>
          <div style="font-size:13px;color:#524331;line-height:1.5;margin-bottom:12px">
            Mỗi 90 giây cho thu hoạch <b>Trứng Linh Kê</b> — nguyên liệu nấu Bánh Trung Thu Tiên hoặc bán kiếm Linh Thạch ổn định.
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" id="buyChickBtn" class="ui-btn ui-btn-gold" style="flex:1">Mua Gà Linh (120 Linh Thạch Hạ Phẩm)</button>
            <button type="button" id="harvChickBtn" class="ui-btn ui-btn-jade" style="flex:1">🥚 Thu Hoạch Trứng</button>
          </div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">🐟 Ao Cá Koi Linh Thủy (${lv.koi || 0}/4 con)</div>
          <div style="font-size:13px;color:#524331;line-height:1.5;margin-bottom:12px">
            Mỗi 120 giây kết <b>Ngọc Trai Linh Thủy</b> bán cực kỳ được giá và là món quà tặng NPC rất yêu thích!
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" id="buyKoiBtn" class="ui-btn ui-btn-gold" style="flex:1">Thả Cá Koi (180 Linh Thạch Hạ Phẩm)</button>
            <button type="button" id="harvKoiBtn" class="ui-btn ui-btn-jade" style="flex:1">🦪 Thu Ngọc Trai</button>
          </div>
        </section>
      </div>
    `;
    openPage(G, {
      id: 'homestead_livestock',
      icon: '🐾',
      title: 'Chăn Nuôi Linh Thú Gia Viên',
      subtitle: `Gà Linh: ${lv.chickens || 0}/4 · Cá Koi: ${lv.koi || 0}/4`,
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelector('#buyChickBtn').onclick = () => {
          const r = buyLivestock(G.P, 'chicken'); showToast(r.ok ? r.msg : r.error, r.ok ? 'success' : 'error'); G.autoSave(); render();
        };
        pageEl.querySelector('#harvChickBtn').onclick = () => {
          const r = harvestLivestock(G.P, 'chicken'); showToast(r.ok ? r.msg : r.error, r.ok ? 'success' : 'error'); G.autoSave(); render();
        };
        pageEl.querySelector('#buyKoiBtn').onclick = () => {
          const r = buyLivestock(G.P, 'koi'); showToast(r.ok ? r.msg : r.error, r.ok ? 'success' : 'error'); G.autoSave(); render();
        };
        pageEl.querySelector('#harvKoiBtn').onclick = () => {
          const r = harvestLivestock(G.P, 'koi'); showToast(r.ok ? r.msg : r.error, r.ok ? 'success' : 'error'); G.autoSave(); render();
        };
      },
    });
  };
  render();
}

export function openHomesteadManageModal(G, discount = 1.0) {
  const render = () => {
    const P = G.P;
    const hs = ensureFarmState(P);
    const totalWood = countMaterialInBag(P, 'spirit_wood') + countMaterialInBag(P, 'bamboo_wood');
    const totalOre = countMaterialInBag(P, 'black_iron') + countMaterialInBag(P, 'copper_ore') + countMaterialInBag(P, 'spirit_crystal_ore');

    const landRows = LAND_TIERS.map((l) => {
      const owned = (hs.landTier || 0) >= l.tier;
      const cost = Math.max(1, Math.round(l.cost * discount));
      return `<div class="ui-city-item" style="border-left:3px solid ${owned ? '#69f0ae' : '#42a5f5'}">
        <div class="ui-city-info">
          <div class="ui-city-name">Cấp ${l.tier}: ${l.name}</div>
          <div class="ui-city-sub">${l.desc}</div>
        </div>
        ${owned
          ? '<span style="color:#1E6B3A;font-size:12px;font-weight:700">✓ Đã mua</span>'
          : `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold hs-buy-land" data-t="${l.tier}">Mua (${cost} Linh Thạch Hạ Phẩm)</button>`}
      </div>`;
    }).join('');

    const houseRows = HOUSE_TIERS.map((h) => {
      const owned = (hs.houseTier || 0) >= h.tier;
      const cost = Math.max(1, Math.round(h.gold * discount));
      return `<div class="ui-city-item" style="border-left:3px solid ${owned ? '#ffd54f' : '#ff8a65'}">
        <div class="ui-city-info">
          <div class="ui-city-name">Cấp ${h.tier}: ${h.name}</div>
          <div class="ui-city-sub">${h.perks}</div>
          <div class="ui-city-sub" style="color:#1B5599">Cần: ${cost} Linh Thạch Hạ Phẩm${h.wood ? ` · ${h.wood} Gỗ` : ''}${h.ore ? ` · ${h.ore} Khoáng` : ''}</div>
        </div>
        ${owned
          ? '<span style="color:#9A6300;font-size:12px;font-weight:700">✓ Đã xây</span>'
          : `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold hs-upg-house" data-t="${h.tier}">Nâng cấp</button>`}
      </div>`;
    }).join('');

    const decorRows = DECOR_CATALOG.map((d) => `
      <button type="button" class="ui-btn ui-btn-xs ui-btn-sec hs-place-decor" data-k="${d.kind}">
        + Đặt ${d.name} (${d.price} Linh Thạch Hạ Phẩm)
      </button>
    `).join('');

    const bodyHtml = `
      <div class="ui-grid-2-eq">
        <section class="ui-panel">
          <div class="ui-panel-title">📜 1. Mua Đất Gia Viên (Quan Địa Chính)</div>
          <div style="font-size:12px;color:#524331;margin-bottom:6px">🪵 Gỗ trong túi: <b>${totalWood}</b> · ⛏️ Khoáng: <b>${totalOre}</b></div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${landRows}</div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">🏯 2. Xây Dựng & Nâng Cấp 4 Cấp Nhà</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${houseRows}
            ${G.inHomestead ? `
              <div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(212,175,55,0.22)">
                <div style="font-size:12.5px;font-weight:700;color:#6B2FA0;margin-bottom:6px">🌸 3. Trang Trí Sân Vườn (Đặt tại vị trí nhân vật)</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px">${decorRows}</div>
              </div>` : ''}
          </div>
        </section>
      </div>
    `;

    const footerRightHtml = `
      ${hs.landTier > 0 && !G.inHomestead ? '<button type="button" id="hsEnterBtn" class="ui-btn ui-btn-jade">🏡 Về Gia Viên</button>' : ''}
      ${G.inHomestead ? '<button type="button" id="hsShopSeedBtn" class="ui-btn ui-btn-gold">🌱 Mua Hạt Giống</button><button type="button" id="hsExitBtn" class="ui-btn ui-btn-sec">🚪 Ra Đại Lục</button>' : ''}
      <button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>
    `;

    openPage(G, {
      id: 'homestead_manage',
      icon: '🏡',
      title: 'Quản Lý Đất Đai & Gia Viên',
      subtitle: `Đất Cấp ${hs.landTier || 0} · Nhà Cấp ${hs.houseTier || 0} · Gỗ: ${totalWood} · Khoáng: ${totalOre}`,
      theme: 'ink',
      bodyHtml,
      footerRightHtml,
      onMount: (pageEl) => {
        const enterBtn = pageEl.querySelector('#hsEnterBtn');
        if (enterBtn) enterBtn.onclick = () => { closeAllPages(G); enterHomestead(G); };
        const exitBtn = pageEl.querySelector('#hsExitBtn');
        if (exitBtn) exitBtn.onclick = () => { closeAllPages(G); exitHomestead(G); };
        const seedBtn = pageEl.querySelector('#hsShopSeedBtn');
        if (seedBtn) seedBtn.onclick = () => openSeedShopUI(G, discount, () => openHomesteadManageModal(G, discount));

        pageEl.querySelectorAll('.hs-buy-land').forEach((b) => {
          b.onclick = () => {
            const res = purchaseLandTier(P, +b.dataset.t, discount);
            showToast(res.ok ? `🎉 Đã mua ${res.def.name}! Bấm nút 🏡 Về Gia Viên ngay!` : res.error, res.ok ? 'success' : 'error', 3500);
            G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.hs-upg-house').forEach((b) => {
          b.onclick = () => {
            const res = upgradeHouseTier(P, +b.dataset.t, discount);
            showToast(res.ok ? `🏯 Nâng cấp thành công: ${res.def.name}!` : res.error, res.ok ? 'success' : 'error', 3500);
            G.autoSave();
            render();
          };
        });
        pageEl.querySelectorAll('.hs-place-decor').forEach((b) => {
          b.onclick = () => {
            const def = DECOR_CATALOG.find((d) => d.kind === b.dataset.k);
            if (!def) return;
            if (P.gold < def.price) { showToast(`Cần ${def.price} Linh Thạch.`, 'error'); return; }
            P.gold -= def.price;
            if (!Array.isArray(hs.decor)) hs.decor = [];
            hs.decor.push({ id: `dec_${Date.now()}`, kind: def.kind, x: Math.round(P.x), y: Math.round(P.y - 12), label: def.name });
            showToast(`🌸 Đã đặt ${def.name} tại sân vườn!`, 'success');
            G.autoSave();
            render();
          };
        });
      },
    });
  };
  render();
}

export function renderHomesteadWorld(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels) {
  if (typeof vRight === 'undefined') {
    const legacyNow = vLeft || 0;
    return renderHomesteadWorldRich(ctx, G, 0, HOMESTEAD_W, 0, HOMESTEAD_H, legacyNow, null, null, HOUSE_TIERS, getPlotCoords);
  }
  return renderHomesteadWorldRich(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, HOUSE_TIERS, getPlotCoords);
}
