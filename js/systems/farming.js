import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { getShopStockEntry, consumeShopStock, formatRestockCountdown } from './shopStock.js';
import { MAX_BAG, makeMaterial, addItemToBag, canAddItemToBag } from '../config/items.js';
import { audio } from '../core/audio.js';

export const CROP_DEFS = {
  // Branch 1: Everyday Produce (fast, steady profit, cooking & NPC gifts)
  jade_rice: {
    id: 'jade_rice', name: 'Lúa Ngọc', branch: 'produce', seedPrice: 12,
    growSec: 45, yieldKind: 'crop_jade_rice', yieldQty: 2, bonusHerb: null,
    desc: 'Lớn nhanh (45s), thu hoạch Lúa Ngọc dùng nấu Mì Trường Thọ hoặc bán chợ.',
  },
  spirit_cabbage: {
    id: 'spirit_cabbage', name: 'Cải Tiên', branch: 'produce', seedPrice: 15,
    growSec: 60, yieldKind: 'crop_spirit_cabbage', yieldQty: 2, bonusHerb: null,
    desc: 'Rau linh tươi mát (60s), bán rất chạy tại sạp Chợ Trời.',
  },
  spirit_melon: {
    id: 'spirit_melon', name: 'Dưa Hấu Linh', branch: 'produce', seedPrice: 28,
    growSec: 90, yieldKind: 'crop_spirit_melon', yieldQty: 2, bonusHerb: null,
    desc: 'Quả ngọt giải nhiệt (90s), lời ổn định và tặng NPC rất thích.',
  },
  longjing_tea: {
    id: 'longjing_tea', name: 'Trà Long Tỉnh', branch: 'produce', seedPrice: 36,
    growSec: 120, yieldKind: 'crop_longjing_tea', yieldQty: 2, bonusHerb: null,
    desc: 'Lá trà quý (120s), nguyên liệu pha Trà Hoa Đào.',
  },
  sweet_peach: {
    id: 'sweet_peach', name: 'Đào Ngọt Tiên', branch: 'produce', seedPrice: 48,
    growSec: 150, yieldKind: 'crop_sweet_peach', yieldQty: 2, bonusHerb: null,
    desc: 'Đào chín mọng (150s), món khoái khẩu của Tiểu Nguyệt!',
  },
  // Branch 2: Rare Alchemy Herbs (connects directly to Stage 1 Alchemy!)
  white_herb: {
    id: 'white_herb', name: 'Bạch Linh Thảo', branch: 'herb', seedPrice: 30,
    growSec: 90, yieldKind: 'crop_white_herb', yieldQty: 1, bonusHerb: 'herb_100',
    desc: 'Dược liệu sơ cấp (90s) — thu hoạch kèm Linh Thảo Trăm Năm cho Luyện Đan!',
  },
  blood_ginseng: {
    id: 'blood_ginseng', name: 'Huyết Sâm Trăm Năm', branch: 'herb', seedPrice: 68,
    growSec: 160, yieldKind: 'crop_blood_ginseng', yieldQty: 1, bonusHerb: 'herb_1000',
    desc: 'Dược liệu trung cấp (160s) — thu hoạch kèm Linh Thảo Ngàn Năm!',
  },
  ice_lotus: {
    id: 'ice_lotus', name: 'Băng Tâm Liên', branch: 'herb', seedPrice: 110,
    growSec: 220, yieldKind: 'crop_ice_lotus', yieldQty: 1, bonusHerb: 'herb_1000',
    desc: 'Sen băng quý hiếm (220s) — dùng Luyện Đan hoặc tặng NPC tăng mạnh Hảo Cảm.',
  },
  phoenix_grass: {
    id: 'phoenix_grass', name: 'Phượng Vĩ Thảo Ngàn Năm', branch: 'herb', seedPrice: 185,
    growSec: 300, yieldKind: 'crop_phoenix_grass', yieldQty: 1, bonusHerb: 'herb_10000',
    desc: 'Tiên thảo cực phẩm (300s) — thu hoạch kèm Tiên Thảo Vạn Năm luyện Thần Đan!',
  },
};

export const CROP_LIST = Object.values(CROP_DEFS);

export function ensureFarmState(P) {
  if (!P.homestead) {
    P.homestead = {
      landTier: 0,
      houseTier: 0,
      plots: [],
      seeds: { jade_rice: 3, white_herb: 2 },
      livestock: { chickens: 0, chickenFedAt: 0, koi: 0, koiFedAt: 0 },
      decor: [
        { id: 'dec_1', kind: 'tea_table', x: 520, y: 470, label: 'Bàn Trà Đá' },
      ],
    };
  }
  if (!P.homestead.seeds || typeof P.homestead.seeds !== 'object') {
    P.homestead.seeds = { jade_rice: 3, white_herb: 2 };
  }
  if (!Array.isArray(P.homestead.plots)) P.homestead.plots = [];
  if (!P.homestead.livestock) {
    P.homestead.livestock = { chickens: 0, chickenFedAt: 0, koi: 0, koiFedAt: 0 };
  }
  return P.homestead;
}

export function getUnlockedPlotCount(houseTier = 0) {
  if (houseTier >= 4) return 24;
  if (houseTier >= 3) return 18;
  if (houseTier >= 2) return 12;
  if (houseTier >= 1) return 6;
  return 0;
}

export const CROP_DISEASES = {
  pest: { id: 'pest', label: '🐛 Sâu Ăn Lá', cureCost: 15, slowMult: 0.65, desc: 'Làm chậm sinh trưởng 35% và giảm tỷ lệ ra cây hiếm. Dùng thuốc trừ sâu (15 Linh Thạch Hạ Phẩm) để chữa!' },
  blight: { id: 'blight', label: '🥀 Nấm Mốc Héo Rũ', cureCost: 22, slowMult: 0.50, desc: 'Làm chậm sinh trưởng 50% và có thể làm giảm sản lượng nếu không chữa kịp!' },
  drought: { id: 'drought', label: '🏜️ Khô Hạn Nứt Đất', cureCost: 0, slowMult: 0.60, desc: 'Đất quá khô! Hãy Tưới Nước ngay để cây hồi phục!' },
};

export function syncFarmPlots(P) {
  const hs = ensureFarmState(P);
  const count = getUnlockedPlotCount(hs.houseTier || 0);
  while (hs.plots.length < count) {
    hs.plots.push({
      state: 'empty', // empty | tilled | planted
      cropId: null,
      plantedAt: 0,
      growSec: 60,
      watered: false,
      weedy: false,
      fertilized: false,
      disease: null, // null | 'pest' | 'blight' | 'drought'
      health: 100, // 0..100
      lastCheckAt: 0,
    });
  }
  return hs.plots;
}

export function rollPlotRandomEvents(plot, nowMs = Date.now(), rng = Math.random) {
  if (!plot || plot.state !== 'planted' || !plot.cropId) return plot;
  if (plot.health == null) plot.health = 100;
  const elapsedSinceCheck = (nowMs - (plot.lastCheckAt || plot.plantedAt || nowMs)) / 1000;
  if (elapsedSinceCheck < 18) return plot; // check at most once every 18 real seconds
  plot.lastCheckAt = nowMs;

  // Higher disease risk if dry / unwatered; fertilizer + water protect health
  if (!plot.disease) {
    const baseRisk = plot.watered ? 0.14 : 0.30;
    if (rng() < baseRisk) {
      if (!plot.watered && rng() < 0.45) plot.disease = 'drought';
      else plot.disease = rng() < 0.62 ? 'pest' : 'blight';
      plot.health = Math.max(25, plot.health - (plot.disease === 'blight' ? 18 : 12));
    }
  } else {
    plot.health = Math.max(20, plot.health - 6);
  }

  if (!plot.weedy && rng() < 0.22) {
    plot.weedy = true;
  }
  return plot;
}

export function getPlotProgress(plot, nowMs = Date.now()) {
  if (!plot || plot.state !== 'planted' || !plot.cropId) {
    return { stage: -1, progress: 0, ready: false, remSec: 0, health: 100, disease: null, weedy: false, fertilized: false };
  }
  let speedMult = 1.0;
  if (plot.watered) speedMult /= 0.70; // -30% grow time
  if (plot.fertilized) speedMult *= 1.20; // +20% speed
  if (plot.weedy) speedMult *= 0.85; // -15% speed
  if (plot.disease && CROP_DISEASES[plot.disease]) {
    speedMult *= CROP_DISEASES[plot.disease].slowMult;
  }
  const effectiveSec = Math.max(10, (plot.growSec || 60) / Math.max(0.25, speedMult));
  const elapsed = Math.max(0, (nowMs - (plot.plantedAt || nowMs)) / 1000);
  const progress = Math.min(1, elapsed / effectiveSec);
  let stage = 0;
  if (progress >= 1) stage = 3;
  else if (progress >= 0.60) stage = 2;
  else if (progress >= 0.25) stage = 1;
  else stage = 0;
  return {
    stage,
    progress,
    ready: progress >= 1,
    remSec: Math.max(0, Math.ceil(effectiveSec - elapsed)),
    health: plot.health ?? 100,
    disease: plot.disease || null,
    weedy: !!plot.weedy,
    fertilized: !!plot.fertilized,
  };
}

export function getPlotSpriteKey(plot, nowMs = Date.now()) {
  const p = getPlotProgress(plot, nowMs);
  if (p.stage < 0) return null;
  return `crop_stage_${p.stage}`;
}

export function tillPlot(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot) return { ok: false, error: 'Ô đất chưa mở khóa.' };
  if (plot.state !== 'empty') return { ok: false, error: 'Ô đất này đã được cuốc hoặc đang có cây.' };
  plot.state = 'tilled';
  plot.watered = false;
  audio.playSwing?.();
  return { ok: true, plot };
}

export function getTotalSeedCount(P, cropId) {
  if (!P || !cropId) return 0;
  const hs = ensureFarmState(P);
  const bagCnt = Array.isArray(P.bag)
    ? P.bag.filter((x) => x && x.kind === 'seed' && x.cropId === cropId).reduce((s, x) => s + (x.stack || 1), 0)
    : 0;
  return bagCnt + (hs.seeds[cropId] || 0);
}

export function consumeOneSeed(P, cropId) {
  if (Array.isArray(P.bag)) {
    const idx = P.bag.findIndex((x) => x && x.kind === 'seed' && x.cropId === cropId && (x.stack || 1) > 0);
    if (idx >= 0) {
      P.bag[idx].stack = (P.bag[idx].stack || 1) - 1;
      if (P.bag[idx].stack <= 0) P.bag.splice(idx, 1);
      return true;
    }
  }
  const hs = ensureFarmState(P);
  if ((hs.seeds[cropId] || 0) > 0) {
    hs.seeds[cropId] -= 1;
    return true;
  }
  return false;
}

export function plantSeedOnPlot(P, plotIdx, cropId, nowMs = Date.now()) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  const def = CROP_DEFS[cropId];
  if (!plot || !def) return { ok: false, error: 'Ô đất hoặc hạt giống không hợp lệ.' };
  if (plot.state === 'empty') plot.state = 'tilled';
  if (plot.state !== 'tilled') return { ok: false, error: 'Ô đất này đang trồng cây khác.' };
  if (getTotalSeedCount(P, cropId) <= 0) return { ok: false, error: `Bạn đã hết hạt giống ${def.name}.` };

  consumeOneSeed(P, cropId);
  plot.state = 'planted';
  plot.cropId = cropId;
  plot.plantedAt = nowMs;
  plot.growSec = def.growSec;
  plot.watered = false;
  plot.weedy = false;
  plot.fertilized = false;
  plot.disease = null;
  plot.health = 100;
  plot.lastCheckAt = nowMs;
  audio.playPickup?.();
  return { ok: true, plot, def };
}

export function waterPlot(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Hãy gieo hạt trước khi tưới nước.' };
  if (plot.watered && plot.disease !== 'drought') return { ok: false, error: 'Ô đất này đã được tưới ẩm rồi.' };
  plot.watered = true;
  if (plot.disease === 'drought') {
    plot.disease = null;
    plot.health = Math.min(100, (plot.health ?? 80) + 18);
  }
  audio.playSkill?.();
  return { ok: true, plot };
}

export function weedPlot(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Ô đất chưa có cây trồng.' };
  if (!plot.weedy) return { ok: false, error: 'Ô đất đang sạch cỏ.' };
  plot.weedy = false;
  plot.health = Math.min(100, (plot.health ?? 80) + 8);
  audio.playSwing?.();
  return { ok: true, plot };
}

export function fertilizePlot(P, plotIdx, goldCost = 25) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Ô đất chưa có cây trồng.' };
  if (plot.fertilized) return { ok: false, error: 'Ô đất này đã bón phân linh rồi.' };
  if ((P.gold || 0) < goldCost) return { ok: false, error: `Cần ${goldCost} Linh Thạch mua phân linh.` };
  P.gold -= goldCost;
  plot.fertilized = true;
  plot.health = Math.min(100, (plot.health ?? 80) + 15);
  audio.playPickup?.();
  return { ok: true, plot, cost: goldCost };
}

export function curePlotDisease(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Ô đất chưa có cây trồng.' };
  if (!plot.disease) return { ok: false, error: 'Cây đang khỏe mạnh, không mắc bệnh!' };
  const dInfo = CROP_DISEASES[plot.disease];
  if (plot.disease === 'drought') return waterPlot(P, plotIdx);
  const cost = dInfo ? dInfo.cureCost : 15;
  if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost} Linh Thạch mua thuốc chữa ${dInfo?.label || 'bệnh cây'}.` };
  P.gold -= cost;
  const curedLabel = dInfo ? dInfo.label : plot.disease;
  plot.disease = null;
  plot.health = Math.min(100, (plot.health ?? 70) + 25);
  audio.playLevelUp?.();
  return { ok: true, plot, curedLabel, cost };
}

export function rollHarvestRarity(plot, rng = Math.random) {
  const health = plot.health ?? 100;
  let careScore = 0;
  if (plot.watered) careScore += 0.14;
  if (plot.fertilized) careScore += 0.18;
  if (!plot.weedy) careScore += 0.06;
  if (!plot.disease && health >= 85) careScore += 0.10;
  if (plot.disease) careScore -= 0.25;

  const r = rng() + careScore;
  if (plot.disease && health < 55 && r < 0.35) {
    return { id: 'poor', label: 'Kém Chất Lượng (Bị Bệnh)', bonusQty: -1, bonusRareKind: null, bonusGold: 0, color: '#ef9a9a' };
  }
  if (r >= 1.18) {
    return { id: 'mutated', label: '🌟 Đột Biến Tiên Phẩm', bonusQty: 2, bonusRareKind: 'herb_10000', bonusGold: 55, color: '#ffd54f' };
  }
  if (r >= 0.88) {
    return { id: 'rare', label: '💎 Quý Hiếm', bonusQty: 1, bonusRareKind: 'herb_1000', bonusGold: 20, color: '#80deea' };
  }
  if (r >= 0.56) {
    return { id: 'fine', label: '✨ Tinh Phẩm', bonusQty: 1, bonusRareKind: null, bonusGold: 0, color: '#a5d6a7' };
  }
  return { id: 'normal', label: 'Thường', bonusQty: 0, bonusRareKind: null, bonusGold: 0, color: '#e0f0ff' };
}

export function harvestPlot(P, plotIdx, nowMs = Date.now(), rng = Math.random) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Ô đất chưa có cây trồng.' };
  const prog = getPlotProgress(plot, nowMs);
  if (!prog.ready) return { ok: false, error: `Cây chưa chín (còn ${prog.remSec}s).` };

  const def = CROP_DEFS[plot.cropId];
  const rarity = rollHarvestRarity(plot, rng);
  // Transaction safety: check bag capacity BEFORE clearing the plot!
  if (Array.isArray(P.bag) && P.bag.length >= MAX_BAG - 2) {
    return { ok: false, error: `Túi đồ gần đầy (≥${MAX_BAG - 2}/${MAX_BAG})! Hãy dọn túi trước khi thu hoạch.` };
  }

  const harvested = [];
  if (def) {
    const qty = Math.max(1, (def.yieldQty || 1) + rarity.bonusQty);
    const mainItem = makeMaterial(def.yieldKind, qty);
    addItemToBag(P, mainItem);
    harvested.push(`${qty}× ${mainItem.n}`);
    if (def.bonusHerb) {
      const herb = makeMaterial(def.bonusHerb, 1);
      addItemToBag(P, herb);
      harvested.push(`1× ${herb.n}`);
    }
    if (rarity.bonusRareKind) {
      const rItem = makeMaterial(rarity.bonusRareKind, 1);
      addItemToBag(P, rItem);
      harvested.push(`1× ${rItem.n} (Hiếm!)`);
    }
    if (rarity.bonusGold > 0) {
      P.gold = (P.gold || 0) + rarity.bonusGold;
      harvested.push(`+${rarity.bonusGold} Linh Thạch Hạ Phẩm`);
    }
  }
  plot.state = 'empty';
  plot.cropId = null;
  plot.plantedAt = 0;
  plot.watered = false;
  plot.weedy = false;
  plot.fertilized = false;
  plot.disease = null;
  plot.health = 100;
  audio.playLevelUp?.();
  return { ok: true, harvested, rarity };
}

export function buySeed(P, cropId, qty = 1, discount = 1.0, nowMs = Date.now()) {
  const def = CROP_DEFS[cropId];
  if (!def || qty < 1) return { ok: false, error: 'Hạt giống không hợp lệ.' };

  const maxStock = def.branch === 'herb' ? (def.seedPrice >= 110 ? 4 : 6) : 10;
  const restockSec = def.branch === 'herb' ? (def.seedPrice >= 110 ? 240 : 150) : 90;
  const cost = Math.max(1, Math.round(def.seedPrice * qty * discount));

  // Check stock & bag space BEFORE charging gold!
  const stockCheck = getShopStockEntry(P, 'seed_shop', cropId, maxStock, restockSec, nowMs);
  if (stockCheck.stock < qty) {
    return {
      ok: false,
      error: stockCheck.outOfStock
        ? `Hết hàng! Làm mới sau ${formatRestockCountdown(stockCheck.remSec)}.`
        : `Chỉ còn ${stockCheck.stock}/${stockCheck.maxStock} hạt (làm mới sau ${formatRestockCountdown(stockCheck.remSec)}).`,
    };
  }
  if (!Array.isArray(P.bag)) P.bag = [];
  const existing = P.bag.find((x) => x && x.kind === 'seed' && x.cropId === cropId);
  if (!existing && P.bag.length >= MAX_BAG) {
    return { ok: false, error: `Túi đồ đã đầy (${MAX_BAG}/${MAX_BAG})! Hãy bán hoặc cất bớt đồ trước khi mua hạt giống.` };
  }
  if ((P.gold || 0) < cost) return { ok: false, error: `Không đủ ${cost} Linh Thạch.` };

  const cRes = consumeShopStock(P, 'seed_shop', cropId, qty, maxStock, restockSec, nowMs);
  if (!cRes.ok) return { ok: false, error: cRes.error };

  P.gold -= cost;
  if (existing) {
    existing.stack = (existing.stack || 1) + qty;
  } else {
    P.bag.push({
      uid: `seed_${cropId}_${Date.now().toString(36)}`,
      n: `Hạt Giống ${def.name}`,
      s: 'consumable',
      kind: 'seed',
      cropId,
      t: def.branch === 'herb' ? 2 : 1,
      price: Math.max(4, Math.round(def.seedPrice * 0.5)),
      icon: 'crop_stage_0',
      stack: qty,
      desc: `${def.desc} · Gắn vào Ô Nhanh hoặc lại gần ô đất Gia Viên để gieo!`,
    });
  }
  audio.playPickup?.();
  return { ok: true, cost, count: getTotalSeedCount(P, cropId), stockInfo: cRes.info };
}

// Livestock: Spirit Chicken (eggs every 90s) & Spirit Koi (pearls every 120s)
export function buyLivestock(P, type) {
  const hs = ensureFarmState(P);
  if ((hs.houseTier || 0) < 2) return { ok: false, error: 'Cần nâng cấp lên Thanh Trúc Mộc Ốc (Cấp 2) để mở chuồng linh thú!' };
  if (type === 'chicken') {
    if ((hs.livestock.chickens || 0) >= 4) return { ok: false, error: 'Chuồng Gà Linh đã đủ tối đa 4 con.' };
    if (P.gold < 120) return { ok: false, error: 'Cần 120 Linh Thạch để mua 1 Gà Linh.' };
    P.gold -= 120;
    hs.livestock.chickens = (hs.livestock.chickens || 0) + 1;
    if (!hs.livestock.chickenFedAt) hs.livestock.chickenFedAt = Date.now();
    return { ok: true, msg: `Đã nuôi thêm 1 Gà Linh (${hs.livestock.chickens}/4)!` };
  }
  if (type === 'koi') {
    if ((hs.livestock.koi || 0) >= 4) return { ok: false, error: 'Ao Cá Koi đã đủ tối đa 4 con.' };
    if (P.gold < 180) return { ok: false, error: 'Cần 180 Linh Thạch để thả 1 Cá Koi Linh Thủy.' };
    P.gold -= 180;
    hs.livestock.koi = (hs.livestock.koi || 0) + 1;
    if (!hs.livestock.koiFedAt) hs.livestock.koiFedAt = Date.now();
    return { ok: true, msg: `Đã thả thêm 1 Cá Koi Linh Thủy (${hs.livestock.koi}/4)!` };
  }
  return { ok: false, error: 'Loại vật nuôi không hợp lệ.' };
}

export function harvestLivestock(P, type, nowMs = Date.now()) {
  const hs = ensureFarmState(P);
  const lv = hs.livestock;
  if (type === 'chicken') {
    if (!lv.chickens) return { ok: false, error: 'Chưa có Gà Linh trong chuồng.' };
    const elapsed = (nowMs - (lv.chickenFedAt || 0)) / 1000;
    if (elapsed < 90) return { ok: false, error: `Gà Linh đang ấp trứng (còn ${Math.ceil(90 - elapsed)}s).` };
    const item = makeMaterial('spirit_egg', lv.chickens);
    if (!canAddItemToBag(P, item)) return { ok: false, error: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi thu hoạch.` };
    lv.chickenFedAt = nowMs;
    addItemToBag(P, item);
    audio.playPickup?.();
    return { ok: true, msg: `Thu hoạch ${lv.chickens}× Trứng Linh Kê!` };
  }
  if (type === 'koi') {
    if (!lv.koi) return { ok: false, error: 'Chưa thả Cá Koi trong ao nhà.' };
    const elapsed = (nowMs - (lv.koiFedAt || 0)) / 1000;
    if (elapsed < 120) return { ok: false, error: `Cá Koi đang kết ngọc (còn ${Math.ceil(120 - elapsed)}s).` };
    const item = makeMaterial('spirit_pearl', lv.koi);
    if (!canAddItemToBag(P, item)) return { ok: false, error: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi thu hoạch.` };
    lv.koiFedAt = nowMs;
    addItemToBag(P, item);
    audio.playPickup?.();
    return { ok: true, msg: `Thu hoạch ${lv.koi}× Ngọc Trai Linh Thủy!` };
  }
  return { ok: false, error: 'Không hợp lệ.' };
}

export function openSeedShopUI(G, discount = 1.0, onBack = null) {
  const render = () => {
    const hs = ensureFarmState(G.P);
    const herbs = CROP_LIST.filter((c) => c.branch === 'herb');
    const foods = CROP_LIST.filter((c) => c.branch !== 'herb');

    const renderRow = (c) => {
      const price = Math.max(1, Math.round(c.seedPrice * discount));
      const owned = getTotalSeedCount(G.P, c.id);
      const maxStock = c.branch === 'herb' ? (c.seedPrice >= 110 ? 4 : 6) : 10;
      const restockSec = c.branch === 'herb' ? (c.seedPrice >= 110 ? 240 : 150) : 90;
      const st = getShopStockEntry(G.P, 'seed_shop', c.id, maxStock, restockSec);
      const stockTxt = st.outOfStock
        ? `<span style="color:#A31616;font-weight:700">Hết hàng · Làm mới: ${formatRestockCountdown(st.remSec)}</span>`
        : `Kho: <b>${st.stock}/${st.maxStock}</b>${st.remSec > 0 ? ` · Làm mới: ${formatRestockCountdown(st.remSec)}` : ''}`;
      return `<div class="ui-city-item" style="border-left:3px solid ${c.branch === 'herb' ? '#146630' : '#875000'}">
        <div class="ui-city-info">
          <div class="ui-city-name">${c.name} <span style="font-size:11.5px;color:#104B8C;font-weight:700">(Có: ${owned})</span></div>
          <div class="ui-city-sub">${c.desc}</div>
          <div class="ui-city-sub">${stockTxt}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-jade buy-seed-btn" data-id="${c.id}" data-qty="1"${st.stock < 1 ? ' disabled' : ''}>Mua 1 (${price} Linh Thạch Hạ Phẩm)</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold buy-seed-btn" data-id="${c.id}" data-qty="5"${st.stock < 5 ? ' disabled' : ''}>×5 (${price * 5} Linh Thạch Hạ Phẩm)</button>
        </div>
      </div>`;
    };

    openPage(G, {
      id: 'farming_seed_shop',
      icon: '🌱',
      title: 'Cửa Hàng Hạt Giống — Bác Nông Dân',
      subtitle: discount < 1 ? 'Ưu đãi Hảo Cảm: Giảm 10% toàn bộ hạt giống!' : 'Dược liệu Luyện Đan & Nông sản Nấu Ăn',
      theme: 'ink',
      isSubPage: !!onBack,
      onBack: onBack || null,
      bodyHtml: `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div class="ui-panel-title">🌿 Hạt Giống Dược Liệu (${herbs.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${herbs.map(renderRow).join('')}</div>
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">🌾 Hạt Giống Nông Sản (${foods.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${foods.map(renderRow).join('')}</div>
          </section>
        </div>
      `,
      footerRightHtml: `${onBack ? '<button type="button" id="seedBackBtn" class="ui-btn ui-btn-sec">← Quay lại</button>' : ''}<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.buy-seed-btn').forEach((b) => {
          b.onclick = () => {
            const res = buySeed(G.P, b.dataset.id, +b.dataset.qty, discount);
            if (!res.ok) showToast(res.error, 'error');
            else {
              showToast(`Đã mua ${b.dataset.qty}× hạt ${CROP_DEFS[b.dataset.id].name} (-${res.cost} Linh Thạch Hạ Phẩm).`, 'success');
              G.autoSave();
            }
            render();
          };
        });
        const bk = pageEl.querySelector('#seedBackBtn');
        if (bk && onBack) bk.onclick = () => onBack();
      },
    });
  };
  render();
}

export function openPlotActionModal(G, plotIdx) {
  const render = () => {
    const hs = ensureFarmState(G.P);
    const plots = syncFarmPlots(G.P);
    const plot = plots[plotIdx];
    if (!plot) return;

    let bodyHtml = '';
    if (plot.state === 'empty' || plot.state === 'tilled') {
      const avail = CROP_LIST.filter((c) => getTotalSeedCount(G.P, c.id) > 0);
      const listHtml = avail.length
        ? avail.map((c) => `<div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name">${c.name} <span style="font-size:11px;color:#104B8C;font-weight:700">(${c.branch === 'herb' ? 'Dược Liệu' : 'Nông Sản'})</span></div>
              <div class="ui-city-sub">Thời gian lớn: <b>${c.growSec}s</b> · Đang có: <b>${getTotalSeedCount(G.P, c.id)}</b> hạt</div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-jade plant-seed-btn" data-id="${c.id}">${plot.state === 'empty' ? '⛏️ Cuốc & Gieo' : '🌱 Gieo hạt'}</button>
          </div>`).join('')
        : '<div class="ui-inspector-empty">Bạn chưa có hạt giống nào! Hãy mua hạt giống ngay bên dưới.</div>';
      bodyHtml = `
        <section class="ui-panel" style="max-width:680px;margin:0 auto;height:100%">
          <div class="ui-panel-title">🌱 Chọn Hạt Giống Gieo Vào Ô #${plotIdx + 1} ${plot.state === 'empty' ? '(Tự cuốc đất)' : '(Đã cuốc sẵn)'}</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${listHtml}</div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            ${plot.state === 'empty' ? `<button type="button" id="farmTillBtn" class="ui-btn ui-btn-sec">⛏️ Chỉ Cuốc Đất</button>` : ''}
            <button type="button" id="farmOpenShopBtn" class="ui-btn ui-btn-gold" style="flex:1">🛒 Mua thêm Hạt Giống</button>
          </div>
        </section>
      `;
    } else {
      rollPlotRandomEvents(plot);
      const def = CROP_DEFS[plot.cropId];
      const prog = getPlotProgress(plot);
      const dInfo = plot.disease ? CROP_DISEASES[plot.disease] : null;
      const stageNames = ['Hạt Mầm (1/4)', 'Cây Non (2/4)', 'Ra Hoa (3/4)', 'Chín Rộ Phát Sáng (4/4)!'];
      const hCol = prog.health >= 80 ? '#146630' : (prog.health >= 50 ? '#B34700' : '#A31616');
      bodyHtml = `
        <section class="ui-panel" style="max-width:620px;margin:0 auto">
          <div class="ui-panel-title">🌿 ${def ? def.name : 'Cây Trồng'} — ${stageNames[prog.stage]}</div>
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px;flex-wrap:wrap;gap:6px">
            <span>Sức khỏe cây: <b style="color:${hCol}">${prog.health}/100</b></span>
            <span>Đất: ${plot.watered ? '<b style="color:#104B8C">💧 Đã tưới (-30% TG)</b>' : 'Khô ráo'} · ${plot.fertilized ? '<b style="color:#875000">✨ Đã bón phân (+Hiếm)</b>' : 'Chưa bón phân'}</span>
          </div>
          ${dInfo ? `<div class="ui-status-banner ui-status-warn" style="margin-bottom:8px"><b>${dInfo.label}:</b> ${dInfo.desc}</div>` : ''}
          ${plot.weedy ? `<div style="font-size:12px;color:#B34700;font-weight:700;margin-bottom:8px">🌾 Có cỏ dại mọc chen — làm giảm 15% tốc độ lớn!</div>` : ''}
          <div style="background:var(--popup-track-bg,#E2CE8A);border:1px solid var(--popup-slot-border,#9E7B34);border-radius:3px;height:16px;overflow:hidden;margin-bottom:12px">
            <div style="width:${Math.round(prog.progress * 100)}%;height:100%;background:linear-gradient(90deg,#1B7A3B,#A66300)"></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            ${(!plot.watered || plot.disease === 'drought') && !prog.ready ? '<button type="button" id="farmWaterBtn" class="ui-btn ui-btn-gold">💧 Tưới Nước (-30% TG)</button>' : ''}
            ${plot.disease && plot.disease !== 'drought' ? `<button type="button" id="farmCureBtn" class="ui-btn ui-btn-danger">🧪 Chữa ${dInfo.label} (${dInfo.cureCost} Linh Thạch Hạ Phẩm)</button>` : ''}
            ${plot.weedy ? '<button type="button" id="farmWeedBtn" class="ui-btn ui-btn-sec">🌿 Làm Cỏ (Miễn phí)</button>' : ''}
            ${!plot.fertilized && !prog.ready ? '<button type="button" id="farmFertBtn" class="ui-btn ui-btn-sec">✨ Bón Phân (25 Linh Thạch Hạ Phẩm · +Hiếm)</button>' : ''}
            ${prog.ready ? '<button type="button" id="farmHarvestBtn" class="ui-btn ui-btn-jade" style="flex:1">✨ Thu Hoạch Ngay!</button>' : `<div style="width:100%;text-align:center;font-size:13px;color:#875000;font-weight:700;padding-top:6px">⏳ Còn <b>${prog.remSec}</b> giây nữa chín</div>`}
          </div>
        </section>
      `;
    }

    openPage(G, {
      id: `farming_plot_${plotIdx}`,
      icon: '🌾',
      title: `Nông Trại Gia Viên — Ô Đất #${plotIdx + 1}`,
      subtitle: 'Cuốc đất · Gieo hạt · Tưới nước · Thu hoạch dược liệu & nông sản',
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const tillBtn = pageEl.querySelector('#farmTillBtn');
        if (tillBtn) tillBtn.onclick = () => { tillPlot(G.P, plotIdx); G.autoSave(); render(); };

        const shopBtn = pageEl.querySelector('#farmOpenShopBtn');
        if (shopBtn) shopBtn.onclick = () => openSeedShopUI(G, 1.0, () => openPlotActionModal(G, plotIdx));

        pageEl.querySelectorAll('.plant-seed-btn').forEach((b) => {
          b.onclick = () => {
            const res = plantSeedOnPlot(G.P, plotIdx, b.dataset.id);
            if (res.ok) { showToast(`Đã gieo ${res.def.name} vào ô #${plotIdx + 1}!`, 'success'); G.autoSave(); }
            render();
          };
        });

        const waterBtn = pageEl.querySelector('#farmWaterBtn');
        if (waterBtn) waterBtn.onclick = () => {
          const r = waterPlot(G.P, plotIdx);
          showToast(r.ok ? '💧 Đã tưới nước! Thời gian chín giảm 30%.' : r.error, r.ok ? 'success' : 'error');
          G.autoSave(); render();
        };

        const cureBtn = pageEl.querySelector('#farmCureBtn');
        if (cureBtn) cureBtn.onclick = () => {
          const r = curePlotDisease(G.P, plotIdx);
          showToast(r.ok ? `🧪 Đã chữa khỏi ${r.curedLabel}! (+25 sức khỏe)` : r.error, r.ok ? 'success' : 'error');
          G.autoSave(); render();
        };

        const weedBtn = pageEl.querySelector('#farmWeedBtn');
        if (weedBtn) weedBtn.onclick = () => {
          const r = weedPlot(G.P, plotIdx);
          showToast(r.ok ? '🌿 Đã nhổ sạch cỏ dại!' : r.error, r.ok ? 'success' : 'error');
          G.autoSave(); render();
        };

        const fertBtn = pageEl.querySelector('#farmFertBtn');
        if (fertBtn) fertBtn.onclick = () => {
          const r = fertilizePlot(G.P, plotIdx, 25);
          showToast(r.ok ? '✨ Đã bón phân linh! (+20% tốc độ & tăng tỷ lệ ra cây hiếm!)' : r.error, r.ok ? 'success' : 'error');
          G.autoSave(); render();
        };

        const harvBtn = pageEl.querySelector('#farmHarvestBtn');
        if (harvBtn) harvBtn.onclick = () => {
          const res = harvestPlot(G.P, plotIdx);
          if (res.ok) {
            const msg = `✨ [${res.rarity.label}] Thu hoạch: ${res.harvested.join(' + ')}!`;
            showToast(msg, 'success', 4000);
            G.say(msg, 4);
            G.autoSave();
            closeAllPages(G);
          } else {
            showToast(res.error, 'error');
          }
        };
      },
    });
  };
  render();
}
