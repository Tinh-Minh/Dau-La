import { findDivineFurnaceHolder } from './companionAlchemy.js';
import { FURNACES_32, FURNACES_32_BY_ID } from '../config/furnaces.js';
import { PILL_RECIPES_108, PILL_RECIPES_108_BY_ID } from '../config/pillRecipes100.js';
import { hasRootBoneInjury, tryCureRootBoneWithPill } from './rootBoneSystem.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
// v11: Deep Alchemy System, 4 Furnace Tiers, 10 Pill Recipes, Flame-Control Mini-Game,
// Warrior Penalty (Phế Đan + Đan Độc), and Account-Bound Rare Alchemy Talent (15% Thiên Phú Đan Đế).

import {
  MAX_BAG, countMaterialInBag, consumeMaterialFromBag, addItemToBag, canAddItemToBag, makeMaterial,
} from '../config/items.js';
import { ensureEconomyState } from './economyEngine.js';
import { spreadRumor } from './rumorEngine.js';
import { recalcStats, guardMax, clearHeavyWound } from '../entities/player.js';
import { applyPillToxicityOnConsume } from '../config/cultivationTalents.js';
import { audio } from '../core/audio.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';
import { formatSpiritStones, formatPriceOrReward } from './currencyStore.js';

export const FURNACES = [
  {
    id: 'furnace_bronze',
    name: 'Lò Đồng Cổ',
    tier: 1,
    qualityBonus: 0,
    explodeReduce: 0,
    portable: false,
    price: 0,
    sprite: 'furnace_bronze',
    desc: 'Lò luyện cơ bản tại Đan Đường. Không cộng điểm phẩm chất nền.',
  },
  {
    id: 'furnace_iron',
    name: 'Lò Huyền Thiết',
    tier: 2,
    qualityBonus: 10,
    explodeReduce: 0.12,
    portable: true,
    price: 300, // 3 Linh Thạch Thượng Phẩm (Single-Denomination)
    sprite: 'furnace_iron',
    desc: '+10 điểm phẩm chất, -12% nổ lò. Có thể mang theo luyện đan mọi nơi!',
  },
  {
    id: 'furnace_purple',
    name: 'Lò Tử Kim Phượng Hoàng',
    tier: 3,
    qualityBonus: 20,
    explodeReduce: 0.25,
    portable: true,
    price: 1000, // 10 Linh Thạch Thượng Phẩm (Single-Denomination)
    sprite: 'furnace_purple',
    desc: '+20 điểm phẩm chất, -25% nổ lò, giữ lửa cực ổn định.',
  },
  {
    id: 'furnace_dragon',
    name: 'Đan Đỉnh Cửu Long',
    tier: 4,
    qualityBonus: 32,
    explodeReduce: 0.40,
    portable: true,
    price: 2200,
    sprite: 'furnace_dragon',
    desc: 'Thần đỉnh truyền thuyết: +32 điểm phẩm chất, -40% nổ lò, tăng mạnh tỷ lệ Thần Đan.',
  },
];

export const PILL_QUALITIES = {
  waste:   { id: 'waste',   label: 'Phế Đan (Tạp Chất)', tier: 0, color: '#78909c', mult: 0.35, priceMult: 0.20, icon: 'ico_pill_waste' },
  low:     { id: 'low',     label: 'Hạ Phẩm',            tier: 1, color: '#b0bec5', mult: 0.85, priceMult: 0.80, icon: null },
  mid:     { id: 'mid',     label: 'Trung Phẩm',         tier: 2, color: '#43a047', mult: 1.35, priceMult: 1.50, icon: null },
  high:    { id: 'high',    label: 'Thượng Phẩm',        tier: 3, color: '#1e88e5', mult: 1.85, priceMult: 2.60, icon: null },
  supreme: { id: 'supreme', label: 'Cực Phẩm',           tier: 4, color: '#ab47bc', mult: 2.35, priceMult: 4.20, icon: null },
  divine:  { id: 'divine',  label: 'Thần Đan (Đan Văn)', tier: 5, color: '#ffd740', mult: 2.85, priceMult: 7.50, icon: 'ico_pill_divine' },
};

// 10 Diverse Alchemy Recipes
export const PILL_RECIPES = [
  {
    id: 'rec_hp',
    name: 'Hồi Huyết Linh Đan',
    effect: 'hp_pct',
    baseVal: 32, // Market pill is fixed 30%; Mid=43%, High=59%, Divine=91%
    minMen: 8,
    herbScore: 10,
    gold: 18,
    basePrice: 24,
    icon: 'ico_hp_pill',
    mats: [{ kind: 'herb_100', qty: 2 }],
    desc: 'Hồi phục tỷ lệ % Sinh Lực tối đa ngay lập tức.',
  },
  {
    id: 'rec_mp',
    name: 'Tụ Khí Linh Đan',
    effect: 'mp_pct',
    baseVal: 36,
    minMen: 8,
    herbScore: 10,
    gold: 18,
    basePrice: 24,
    icon: 'ico_mp_pill',
    mats: [{ kind: 'herb_100', qty: 2 }],
    desc: 'Hồi phục tỷ lệ % Nội Năng tối đa ngay lập tức.',
  },
  {
    id: 'rec_tuvi',
    name: 'Tụ Linh Đan',
    effect: 'xp_flat',
    baseVal: 48, // Market pill is fixed +40; High=+89; Divine=+137 Tu Vi!
    minMen: 10,
    herbScore: 15,
    gold: 35,
    basePrice: 45,
    icon: 'ico_soul_crystal',
    mats: [{ kind: 'herb_100', qty: 2 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Ngưng tụ linh khí thiên địa, tăng trực tiếp điểm Tu Vi.',
  },
  {
    id: 'rec_antidote',
    name: 'Giải Độc Thanh Tâm Đan',
    effect: 'antidote',
    baseVal: 20,
    minMen: 8,
    herbScore: 10,
    gold: 15,
    basePrice: 22,
    icon: 'ico_herb_100',
    mats: [{ kind: 'herb_100', qty: 1 }],
    desc: 'Hóa giải ngay trạng thái Đan Độc và hồi nhẹ Sinh Lực + Nội Năng.',
  },
  {
    id: 'rec_atk_buff',
    name: 'Cường Lực Chiến Đan',
    effect: 'buff_atk',
    baseVal: 22, // % atk buff for 60s
    dur: 60,
    minMen: 12,
    herbScore: 16,
    gold: 45,
    basePrice: 55,
    icon: 'ico_beast_core',
    mats: [{ kind: 'herb_100', qty: 1 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Kích phát chân nguyên, tăng mạnh Công Kích trong 60 giây.',
  },
  {
    id: 'rec_def_buff',
    name: 'Thiết Bích Hộ Thân Đan',
    effect: 'buff_def',
    baseVal: 22,
    dur: 60,
    minMen: 12,
    herbScore: 16,
    gold: 45,
    basePrice: 55,
    icon: 'ico_talisman',
    mats: [{ kind: 'herb_100', qty: 1 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Củng cố hộ thể cương khí, giảm sát thương nhận vào trong 60 giây.',
  },
  {
    id: 'rec_spd_buff',
    name: 'Tật Phong Linh Đan',
    effect: 'buff_spd',
    baseVal: 18,
    dur: 60,
    minMen: 12,
    herbScore: 22,
    gold: 55,
    basePrice: 68,
    icon: 'ico_herb_1000',
    mats: [{ kind: 'herb_1000', qty: 1 }],
    desc: 'Thân nhẹ như yến, tăng Tốc Độ di chuyển trong 60 giây.',
  },
  {
    id: 'rec_heart_guard',
    name: 'Hộ Tâm Đan',
    effect: 'buff_trib',
    baseVal: 20, // % extra tribulation lightning resistance for 180s
    dur: 180,
    minMen: 15,
    herbScore: 26,
    gold: 95,
    basePrice: 120,
    icon: 'ico_protect_charm',
    mats: [{ kind: 'herb_1000', qty: 1 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Bảo vệ tâm mạch khi Độ Kiếp, tăng mạnh Kháng Sét trong 3 phút.',
  },
  {
    id: 'rec_breakthrough',
    name: 'Phá Cảnh Đan',
    effect: 'buff_break',
    baseVal: 26, // % damage reduction + healing surge during Tribulation
    dur: 180,
    minMen: 18,
    herbScore: 30,
    gold: 160,
    basePrice: 210,
    icon: 'ico_pill_divine',
    mats: [{ kind: 'herb_1000', qty: 2 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Dược lực hộ mệnh khi đột phá đại cảnh giới: giảm mạnh sét Lôi Kiếp & hồi sinh lực.',
  },
  {
    id: 'rec_marrow',
    name: 'Tẩy Tủy Tiên Đan',
    effect: 'perm_stat_pt',
    baseVal: 1, // +1..+3 permanent stat points (capped at 15 uses per character)
    minMen: 22,
    herbScore: 40,
    gold: 360,
    basePrice: 480,
    icon: 'ico_herb_10000',
    mats: [{ kind: 'herb_10000', qty: 1 }, { kind: 'beast_core', qty: 2 }],
    desc: 'Tẩy kinh phạt tủy: tăng vĩnh viễn Điểm Tiềm Năng (tối đa 15 lần/nhân vật).',
  },
  // Stage 1: Breakthrough Bottleneck Item Recipes (Alchemist craftable & tradable on Market!)
  {
    id: 'rec_bt_truc_co_dan',
    name: 'Trúc Cơ Đan',
    effect: 'breakthrough_material',
    yieldMaterialKind: 'bt_truc_co_dan',
    baseVal: 1,
    minMen: 10,
    herbScore: 18,
    gold: 60,
    basePrice: 200,
    icon: 'ico_hp_pill',
    mats: [{ kind: 'herb_100', qty: 3 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Linh đan bắt buộc để vượt bình cảnh Luyện Khí Tầng 7 → Trúc Cơ. Có thể giao dịch tại Chợ Tự Do!',
  },
  {
    id: 'rec_bt_ket_dan_linh_qua',
    name: 'Kết Đan Linh Quả',
    effect: 'breakthrough_material',
    yieldMaterialKind: 'bt_ket_dan_linh_qua',
    baseVal: 1,
    minMen: 14,
    herbScore: 24,
    gold: 100,
    basePrice: 400,
    icon: 'ico_herb_1000',
    mats: [{ kind: 'herb_1000', qty: 2 }, { kind: 'beast_core', qty: 2 }],
    desc: 'Linh quả bắt buộc để đột phá Trúc Cơ Tầng 7 → Kết Đan. Có thể giao dịch tại Chợ Tự Do!',
  },
  {
    id: 'rec_bt_nguyen_anh_dan',
    name: 'Nguyên Anh Tụ Hồn Đan',
    effect: 'breakthrough_material',
    yieldMaterialKind: 'bt_nguyen_anh_dan',
    baseVal: 1,
    minMen: 18,
    herbScore: 30,
    gold: 200,
    basePrice: 800,
    icon: 'ico_soul_crystal',
    mats: [{ kind: 'herb_1000', qty: 3 }, { kind: 'beast_core', qty: 3 }],
    desc: 'Đan tụ hồn bắt buộc để đột phá Kết Đan Tầng 7 → Nguyên Anh. Có thể giao dịch tại Chợ Tự Do!',
  },
  {
    id: 'rec_bt_hoa_than_chau',
    name: 'Hóa Thần Linh Châu',
    effect: 'breakthrough_material',
    yieldMaterialKind: 'bt_hoa_than_chau',
    baseVal: 1,
    minMen: 22,
    herbScore: 36,
    gold: 400,
    basePrice: 1500,
    icon: 'ico_pill_divine',
    mats: [{ kind: 'herb_10000', qty: 1 }, { kind: 'beast_core', qty: 3 }],
    desc: 'Linh châu hóa thần bắt buộc để đột phá Nguyên Anh Tầng 7 → Hóa Thần.',
  },
  // Stage 1B: Tịnh Tâm Đan (Karma Cleanse Pill crafted by Alchemists & tradable on Market!)
  {
    id: 'rec_tinh_tam_dan',
    name: 'Tịnh Tâm Đan',
    effect: 'karma_cleanse',
    yieldMaterialKind: 'tinh_tam_dan',
    baseVal: 60,
    minMen: 14,
    herbScore: 22,
    gold: 100,
    basePrice: 300,
    icon: 'ico_herb_1000',
    mats: [{ kind: 'herb_1000', qty: 2 }, { kind: 'beast_core', qty: 1 }],
    desc: 'Linh đan thanh tâm giải trừ ngay 60 điểm Sát Khí cho tu sĩ Tên Đỏ / Đỏ Thẫm. Có thể bán trên Chợ Tự Do!',
  },
];

// =========================================================================
// ACCOUNT-BOUND RARE ALCHEMY TALENT (Deterministic 15% Hash)
// =========================================================================

/**
 * Deterministic 32-bit FNV-1a hash of accountId/username.
 * Cannot be reset by reloading or clearing stats!
 */
export function deterministicAccountHash(accountKey) {
  const str = String(accountKey || 'guest_offline').trim().toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function isAccountAlchemyGifted(accountKey) {
  return (deterministicAccountHash(accountKey) % 100) < 15;
}

/**
 * Checks whether player has consciously chosen the Alchemy path:
 * Tinh Thần (men) is highest among all 5 attributes, >= 25, and exceeds str & con by at least 35%.
 */
export function checkAlchemyAwakenEligibility(P) {
  const a = P && P.attrs ? P.attrs : { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  const men = a.men || 5;
  const maxOther = Math.max(a.str || 5, a.spi || 5, a.con || 5, a.agi || 5);
  const maxPhys = Math.max(a.str || 5, a.con || 5);
  const reasons = [];
  if (men < 25) reasons.push(`Tinh Thần cần đạt tối thiểu 25 (hiện ${men})`);
  if (men <= maxOther) reasons.push(`Tinh Thần (${men}) phải là chỉ số cao nhất trong 5 thuộc tính`);
  if (men < Math.ceil(maxPhys * 1.35)) {
    reasons.push(`Tinh Thần cần vượt ít nhất 35% so với Sức Mạnh/Thể Chất (cần ≥ ${Math.ceil(maxPhys * 1.35)})`);
  }
  return { eligible: reasons.length === 0, reasons, men, maxPhys };
}

export function attemptAlchemyAwaken(G) {
  const { P } = G;
  if (!P) return { ok: false, msg: 'Chưa có nhân vật.' };
  if (P.alchemyTalentChecked) {
    if (P.alchemyTalent === 'dan_de') {
      return { ok: true, gifted: true, already: true, msg: '🔥 Ngươi đã thức tỉnh Thiên Phú Đan Đế (Vĩnh viễn)!' };
    }
    return {
      ok: true,
      gifted: false,
      already: true,
      msg: 'Ngươi chưa có duyên với Thiên Sinh Đan Tâm, nhưng chăm chỉ rèn luyện vẫn có thể thành Đan Sư thực thụ.',
    };
  }

  const chk = checkAlchemyAwakenEligibility(P);
  if (!chk.eligible) {
    return { ok: false, msg: `Chưa đủ điều kiện Khảo Nghiệm Đan Đạo: ${chk.reasons[0]}.` };
  }

  const accountKey = G.user ? (G.user.id || G.user.username) : 'guest_offline';
  const gifted = isAccountAlchemyGifted(accountKey);
  P.alchemyTalentChecked = true;
  P.alchemyTalent = gifted ? 'dan_de' : 'normal';

  if (gifted) {
    audio.playBreakthrough();
    G.say('🔥 THIÊN SINH ĐAN TÂM THỨC TỈNH! Tài khoản nhận vĩnh viễn Buff "Thiên Phú Đan Đế"!', 5);
    return {
      ok: true,
      gifted: true,
      msg: '🔥 CHÚC MỪNG! Ngươi mang ẩn mệnh Thiên Sinh Đan Tâm — vĩnh viễn kích hoạt Buff "Thiên Phú Đan Đế"!',
    };
  }
  audio.playUI();
  const msg = 'Ngươi chưa có duyên với Thiên Sinh Đan Tâm, nhưng chăm chỉ rèn luyện vẫn có thể thành Đan Sư thực thụ.';
  G.say(msg, 4.5);
  return { ok: true, gifted: false, msg };
}

// =========================================================================
// WARRIOR PENALTY & QUALITY SCORING ENGINE
// =========================================================================

export function isWarriorBuildForAlchemy(P, recipe) {
  const a = P && P.attrs ? P.attrs : { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  const phys = (a.str || 5) + (a.con || 5);
  const mind = (a.men || 5) + (a.spi || 5);
  return phys > mind || (a.men || 5) < (recipe ? recipe.minMen : 8);
}

function normalizeFurnace32(f32) {
  return {
    id: f32.id,
    name: f32.name,
    sprite: f32.icon,
    price: f32.basePrice || 300,
    explodeReduce: f32.failReduce || 0.05,
    qualityBonus: Math.round((f32.statBonus || 0.08) * 60),
    statBonus: f32.statBonus || 0.08,
    tempBuffChance: f32.tempBuffChance || 0.10,
    tempBuffDur: f32.tempBuffDur || 30,
    tempBuffVal: f32.tempBuffVal || 0.05,
    tempBuffType: f32.tempBuffType || 'atk',
    doubleYieldChance: f32.doubleYieldChance || 0,
    isDivineUnique: !!f32.isDivineUnique,
    tier: f32.tier,
    tierLabel: f32.tierLabel,
    portable: f32.tier === 'su_thi' || f32.tier === 'cap_than',
    desc: f32.desc,
  };
}

export function getAllFurnacesUnified() {
  return [...FURNACES, ...FURNACES_32.map(normalizeFurnace32)];
}

export function getActiveFurnace(P) {
  const id = (P && P.furnaceId) || 'furnace_bronze';
  if (FURNACES_32_BY_ID[id]) return normalizeFurnace32(FURNACES_32_BY_ID[id]);
  return FURNACES.find((f) => f.id === id) || FURNACES[0];
}

export function canAlchemyAnywhere(P) {
  const f = getActiveFurnace(P);
  return !!(f && f.portable);
}

/**
 * Pure brewing resolver (unit-testable with custom flameAccuracy 0..1 & rng).
 */
export function resolveAlchemyBrew(P, recipe, flameAccuracy = 0.75, rng = Math.random, homesteadBonus = 0) {
  if (!P || !recipe) return { ok: false, msg: 'Công thức không hợp lệ.' };
  for (const m of recipe.mats) {
    if (countMaterialInBag(P, m.kind) < m.qty) {
      return { ok: false, msg: 'Không đủ dược liệu / Yêu Đan để luyện!' };
    }
  }
  const goldCost = recipe.gold != null ? recipe.gold : (recipe.matCostGold || 40);
  if ((P.gold || 0) < goldCost) {
    return { ok: false, msg: `Cần ${goldCost} Linh Thạch phí hỏa lò.` };
  }
  if ((P.bag || []).length >= MAX_BAG) {
    return { ok: false, msg: `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})! Hãy dọn bớt ô trước khi khai lô luyện đan.` };
  }

  // Consume ingredients & gold
  for (const m of (recipe.mats || [])) consumeMaterialFromBag(P, m.kind, m.qty);
  P.gold -= goldCost;

  const a = P.attrs || { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  const furnace = getActiveFurnace(P);
  const warrior = isWarriorBuildForAlchemy(P, recipe);
  const isDanDe = P.alchemyTalent === 'dan_de';

  // Factor 1: Tinh Thần (60%) + Linh Lực (40%)
  const mindPower = (a.men || 5) * 0.60 + (a.spi || 5) * 0.40;
  // Factor 2: Herb score + Factor 3: Furnace + Factor 4: Flame control (0..1)
  const acc = Math.max(0, Math.min(1, flameAccuracy));

  let qualityKey = 'mid';
  let exploded = false;

  if (warrior) {
    // Warrior penalty: 60%–85% chance to explode / output Waste Pill!
    const menGap = Math.max(0, (recipe.minMen || 10) - (a.men || 5));
    const wasteChance = Math.min(0.85, Math.max(0.60, 0.72 + menGap * 0.02 - acc * 0.14 - furnace.explodeReduce * 0.25));
    if (rng() < wasteChance) {
      qualityKey = 'waste';
      exploded = rng() < 0.35;
    } else {
      qualityKey = 'low';
    }
  } else {
    // Base explode risk reduced by furnace & flame control
    const baseFail = Math.max(0.02, 0.22 - acc * 0.16 - furnace.explodeReduce * 0.5);
    if (rng() < baseFail) {
      qualityKey = 'waste';
      exploded = true;
    } else {
      const score = mindPower * 1.45 + (recipe.herbScore || 12) + furnace.qualityBonus + acc * 42 + (isDanDe ? 26 : 0) + (homesteadBonus * 120) + (rng() * 14 - 5);
      // Roll high/supreme/divine with Thiên Phú Đan Đế advantage (+35% Thượng/Cực & unlocks Thần Đan!)
      if (isDanDe && score >= 112 && rng() < 0.36) {
        qualityKey = 'divine';
      } else if (score >= 128 && rng() < 0.04) {
        // Non-gifted Grandmaster with Dragon Cauldron & extreme Spirit still has tiny 4% miracle chance
        qualityKey = 'divine';
      } else if ((isDanDe && score >= 90) || (score >= 106 && rng() < 0.30)) {
        qualityKey = 'supreme';
      } else if (score >= 76 || (isDanDe && score >= 62 && rng() < 0.65)) {
        qualityKey = 'high';
      } else if (score >= 48) {
        qualityKey = 'mid';
      } else {
        qualityKey = 'low';
      }
    }
  }

  const q = PILL_QUALITIES[qualityKey];
  const fStatBonus = furnace.statBonus || 0;
  const powerVal = qualityKey === 'waste'
    ? (recipe.effect === 'xp_flat' ? 10 : recipe.effect === 'perm_stat_pt' ? 0 : Math.max(8, Math.round((recipe.baseVal || 20) * 0.35)))
    : Math.max(1, Math.round((recipe.baseVal || 20) * q.mult * (1 + fStatBonus)));

  // Furnace temporary attribute buff roll (from 32 Furnaces)
  let tempBuff = null;
  if (qualityKey !== 'waste' && (furnace.tempBuffChance || 0) > 0 && rng() < furnace.tempBuffChance) {
    tempBuff = {
      type: furnace.tempBuffType || 'atk',
      val: furnace.tempBuffVal || 0.05,
      dur: furnace.tempBuffDur || 30,
      furnaceId: furnace.id,
      furnaceName: furnace.name,
    };
  }
  const yieldCount = (qualityKey !== 'waste' && (furnace.doubleYieldChance || 0) > 0 && rng() < furnace.doubleYieldChance) ? 2 : 1;
  const basePriceVal = recipe.basePrice != null ? recipe.basePrice : Math.round((recipe.matCostGold || 40) * 1.6);
  const buffNote = tempBuff ? ` · Buff Lò +${Math.round(tempBuff.val * 100)}% ${tempBuff.type.toUpperCase()} (${tempBuff.dur}s)` : '';

  const pillItem = (recipe.yieldMaterialKind && qualityKey !== 'waste')
    ? (() => {
      const m = makeMaterial(recipe.yieldMaterialKind, yieldCount);
      m.craftedBy = P.name || 'Tu Sĩ';
      return m;
    })()
    : {
      id: `pill_${recipe.id}_${qualityKey}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      n: qualityKey === 'waste' ? `Phế Đan (${recipe.name})` : `${recipe.name} · ${q.label}${tempBuff ? ' ✦' : ''}`,
      s: 'consumable',
      kind: `crafted_${recipe.id}_${qualityKey}`,
      isCraftedPill: true,
      recipeId: recipe.id,
      pillEffect: recipe.effect,
      pillQuality: qualityKey,
      quality: qualityKey,
      craftedBy: P.name || 'Tu Sĩ',
      purity: qualityKey === 'waste' ? Math.round(12 + rng() * 20) : qualityKey === 'low' ? Math.round(45 + rng() * 15) : qualityKey === 'mid' ? Math.round(62 + rng() * 15) : qualityKey === 'high' ? Math.round(78 + rng() * 12) : qualityKey === 'supreme' ? Math.round(90 + rng() * 7) : 100,
      hasDefect: qualityKey === 'waste',
      isWaste: qualityKey === 'waste',
      pillVal: powerVal,
      pillDur: recipe.dur || 60,
      tempBuff,
      furnaceId: furnace.id,
      furnaceName: furnace.name,
      t: q.tier,
      v: q.tier + 1,
      icon: recipe.icon || q.icon,
      stack: yieldCount,
      price: qualityKey === 'waste' ? 4 : Math.max(8, Math.round(basePriceVal * q.priceMult)),
      desc: buildPillDesc(recipe, q, powerVal) + buffNote,
    };

  addItemToBag(P, pillItem);
  ensureEconomyState(P);
  if (qualityKey === 'waste') {
    P.reputation.alchemy = Math.max(-500, (P.reputation.alchemy || 0) - 2);
  } else {
    const repGain = qualityKey === 'divine' ? 40 : qualityKey === 'supreme' ? 22 : qualityKey === 'high' ? 12 : 6;
    P.reputation.alchemy = Math.min(1000, (P.reputation.alchemy || 0) + repGain);
    if (qualityKey === 'divine' || qualityKey === 'supreme') {
      spreadRumor(P, `${P.name || 'Tu Sĩ'} đã khai lô luyện thành [${pillItem.n}] thuần khiết ${pillItem.purity}%!`, 'legend', { alchemy: 10 });
    }
  }

  return {
    ok: true,
    exploded,
    warrior,
    qualityKey,
    quality: q,
    pill: pillItem,
    msg: qualityKey === 'waste'
      ? `💨 ${exploded ? 'Nổ lò! ' : ''}Luyện ra ${pillItem.n} — dược lực tạp chất, kém hơn đan chợ!`
      : qualityKey === 'divine'
        ? `🌟 ĐAN VĂN GIÁNG THẾ! Luyện thành THẦN ĐAN: ${pillItem.n}!`
        : `✨ Luyện thành công ${pillItem.n}!`,
  };
}

function buildPillDesc(recipe, q, val) {
  if (q.id === 'waste') {
    if (recipe.effect === 'xp_flat') return 'Phế Đan tạp chất: chỉ +10 Tu Vi. 25% nguy cơ nhiễm Đan Độc (-10% tốc độ 5s).';
    if (recipe.effect === 'perm_stat_pt') return 'Phế Đan mất dược tính: chỉ hồi nhẹ 8% Sinh Mệnh, 25% nguy cơ nhiễm Đan Độc.';
    return `Phế Đan tạp chất: hiệu quả yếu (${val}%), kém hơn đan chợ. 25% nguy cơ nhiễm Đan Độc (-10% tốc độ 5s).`;
  }
  const divineNote = q.id === 'divine' ? ' · Thần Đan có cơ hội tăng vĩnh viễn +1 Tinh Thần/Linh Lực!' : '';
  if (recipe.effect === 'hp_pct') return `Hồi ngay ${Math.min(100, val)}% Sinh Lực tối đa (${q.label}).${divineNote}`;
  if (recipe.effect === 'mp_pct') return `Hồi ngay ${Math.min(100, val)}% Nội Năng tối đa (${q.label}).${divineNote}`;
  if (recipe.effect === 'xp_flat') return `Nhận ngay +${val} Tu Vi (${q.label}).${divineNote}`;
  if (recipe.effect === 'antidote') return `Hóa giải ngay Đan Độc và hồi ${Math.min(60, val)}% Sinh Mệnh/Nội Năng (${q.label}).${divineNote}`;
  if (recipe.effect === 'buff_atk') return `Tăng +${val}% Công Kích trong ${recipe.dur}s (${q.label}).${divineNote}`;
  if (recipe.effect === 'buff_def') return `Tăng +${val}% Phòng Thủ & hồi Cương Khí trong ${recipe.dur}s (${q.label}).${divineNote}`;
  if (recipe.effect === 'buff_spd') return `Tăng +${val}% Tốc Độ chạy trong ${recipe.dur}s (${q.label}).${divineNote}`;
  if (recipe.effect === 'buff_trib') return `Tăng +${val}% Kháng Sét Độ Kiếp trong ${recipe.dur}s (${q.label}).${divineNote}`;
  if (recipe.effect === 'buff_break') return `Giảm ${Math.min(65, val)}% sát thương Thiên Lôi & hồi 30% Sinh Mệnh khi Độ Kiếp (${recipe.dur} giây).${divineNote}`;
  if (recipe.effect === 'perm_stat_pt') return `Tăng vĩnh viễn +${Math.min(3, val)} Điểm Tiềm Năng (tối đa 15 viên/nhân vật).${divineNote}`;
  return recipe.desc;
}

/**
 * Applies a crafted pill's effect when consumed from Bag.
 */
export function useCraftedPill(G, pill, rng = Math.random) {
  const { P } = G;
  if (!P || !pill) return false;
  if (!P.pillBuffs) P.pillBuffs = {};
  const tierMap = { thuong: 'mid', cap_cao: 'high', su_thi: 'supreme', cap_than: 'divine' };
  const q = pill.pillQuality || tierMap[pill.tier] || 'mid';
  const val = pill.pillVal != null ? pill.pillVal : (pill.val != null ? pill.val : 20);
  const eff = pill.pillEffect || pill.effect;

  if (eff === 'hp_pct') {
    const curedWound = clearHeavyWound(P);
    if (curedWound) recalcStats(P);
    const gain = Math.round(P.mhp * Math.min(1, val / 100));
    P.hp = Math.min(P.mhp, P.hp + gain);
    if (hasRootBoneInjury(P)) {
      const cure = tryCureRootBoneWithPill(P, q);
      if (cure.cured) { recalcStats(P); P.hp = Math.min(P.mhp, P.hp + gain); G.say(cure.message, 4.5); }
      else { G.say(`Dùng ${pill.n} (+${gain} Sinh Mệnh). ⚠ ${cure.error}`, 4.0); }
    } else {
      G.say(`Dùng ${pill.n} (+${gain} Sinh Mệnh)${curedWound ? ' · Đã hóa giải Trọng Thương!' : ''}.`, 2.8);
    }
  } else if (eff === 'mp_pct') {
    const gain = Math.round(P.mmp * Math.min(1, val / 100));
    P.mp = Math.min(P.mmp, P.mp + gain);
    G.say(`Dùng ${pill.n} (+${gain} Nội Năng).`, 2.6);
  } else if (eff === 'xp_flat') {
    const toxRes = applyPillToxicityOnConsume(P, val, q === 'divine' ? 4 : q === 'supreme' ? 6 : 9);
    G.gainXP(toxRes.effectiveGain);
    G.say(`Hấp thụ ${pill.n} (+${toxRes.effectiveGain} Tu Vi · Hiệu suất ${Math.round(toxRes.efficiency * 100)}% · Đan Độc ${Math.round(toxRes.pillToxicity)}%)!`, 3.0);
  } else if (eff === 'antidote') {
    const curedWound = clearHeavyWound(P);
    if (curedWound) recalcStats(P);
    P.pillBuffs.poison = 0;
    P.pillToxicity = 0;
    P.pillToxicityUpdatedAt = Date.now();
    const h = Math.round(P.mhp * Math.min(0.6, val / 100));
    const m = Math.round(P.mmp * Math.min(0.6, val / 100));
    P.hp = Math.min(P.mhp, P.hp + h);
    P.mp = Math.min(P.mmp, P.mp + m);
    if (hasRootBoneInjury(P)) {
      const cure = tryCureRootBoneWithPill(P, q);
      if (cure.cured) { recalcStats(P); G.say(cure.message, 4.5); }
      else { G.say(`Đã hóa giải Đan Độc, nhưng ${cure.error}`, 4.0); }
    } else {
      G.say(`Đã hóa giải Đan Độc${curedWound ? ' & Trọng Thương' : ''} (+${h} Sinh Mệnh, +${m} Nội Năng)!`, 2.8);
    }
  } else if (eff === 'buff_atk') {
    P.pillBuffs.atk = { mult: 1 + val / 100, t: pill.pillDur || 60 };
    G.say(`Dùng ${pill.n}: +${val}% Công Kích (${pill.pillDur || 60}s)!`, 3);
  } else if (eff === 'buff_def') {
    P.pillBuffs.def = { pct: Math.min(0.55, val / 100), t: pill.pillDur || 60 };
    G.say(`Dùng ${pill.n}: -${Math.min(55, val)}% sát thương nhận vào (${pill.pillDur || 60}s)!`, 3);
  } else if (eff === 'buff_spd') {
    P.pillBuffs.spd = { mult: 1 + Math.min(0.45, val / 100), t: pill.pillDur || 60 };
    G.say(`Dùng ${pill.n}: +${Math.min(45, val)}% Tốc Độ (${pill.pillDur || 60}s)!`, 3);
  } else if (eff === 'buff_trib') {
    P.pillBuffs.tribResist = { pct: Math.min(55, val), t: pill.pillDur || 180 };
    G.say(`Dùng ${pill.n}: +${Math.min(55, val)}% Kháng Sét Độ Kiếp (3 phút)!`, 3.2);
  } else if (eff === 'buff_break' || eff === 'breakthrough') {
    P.pillBuffs.breakthrough = { pct: Math.min(65, val), t: pill.pillDur || 180 };
    P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * 0.30));
    G.say(`Dùng ${pill.n}: Hộ thân Phá Cảnh (-${Math.min(65, val)}% sét Độ Kiếp)!`, 3.2);
  } else if (eff === 'stamina') {
    const gainHp = Math.round(P.mhp * 0.25);
    const gainMp = Math.round(P.mmp * 0.25);
    P.hp = Math.min(P.mhp, P.hp + gainHp);
    P.mp = Math.min(P.mmp, P.mp + gainMp);
    G.say(`Dùng ${pill.n}: Hồi thể lực (+${gainHp} Sinh Mệnh, +${gainMp} Nội Năng)!`, 2.6);
  } else if (eff === 'buff_crit') {
    P.pillBuffs.crit = { pct: Math.min(35, val), t: pill.pillDur || 60 };
    G.say(`Dùng ${pill.n}: +${Math.min(35, val)}% Tỷ Lệ Chí Mạng (${pill.pillDur || 60}s)!`, 3);
  } else if (eff === 'full_guard') {
    P.gq = guardMax(P);
    P.guardFlash = 1.2;
    const defPct = Math.min(0.45, Math.max(0.12, val / 150));
    P.pillBuffs.def = { pct: Math.max(P.pillBuffs.def?.pct || 0, defPct), t: Math.max(P.pillBuffs.def?.t || 0, pill.pillDur || 60) };
    G.say(`Dùng ${pill.n}: Hồi đầy 100% Hộ Thể Cương Khí & giảm ${Math.round(defPct * 100)}% sát thương!`, 3);
  } else if (eff === 'revive_full') {
    P.hp = P.mhp;
    P.mp = P.mmp;
    P.gq = guardMax(P);
    if (hasRootBoneInjury(P)) {
      const cure = tryCureRootBoneWithPill(P, q);
      if (cure.cured) { recalcStats(P); P.hp = P.mhp; P.mp = P.mmp; G.say(`✨ ${pill.n}: Hồi đầy 100% Sinh Mệnh/Nội Năng/Cương Khí & ${cure.message}`, 4.5); }
      else { G.say(`Dùng ${pill.n}: Hồi đầy 100% Sinh Mệnh/Nội Năng/Cương Khí!`, 3.2); }
    } else {
      G.say(`✨ Dùng ${pill.n}: Tái sinh hoàn mỹ — hồi đầy 100% Sinh Mệnh, Nội Năng & Cương Khí!`, 3.5);
    }
  } else if (eff === 'mount_exp') {
    const spdPct = Math.min(45, Math.max(12, Math.round(val * 0.4)));
    P.pillBuffs.spd = { mult: Math.max(P.pillBuffs.spd?.mult || 1, 1 + spdPct / 100), t: Math.max(P.pillBuffs.spd?.t || 0, pill.pillDur || 90) };
    P.mountExp = (P.mountExp || 0) + val;
    G.say(`🐎 Dùng ${pill.n}: Linh Thú tăng +${val} kinh nghiệm & +${spdPct}% Tốc Độ (${pill.pillDur || 90}s)!`, 3.2);
  } else if (eff === 'disciple_xp') {
    const list = [...(P.companions || []), ...(P.children || [])];
    if (list.length > 0) {
      for (const c of list) c.xp = (c.xp || 0) + val;
      G.say(`🎓 Dùng ${pill.n}: Toàn bộ ${list.length} Đệ Tử/Con Cái nhận +${val} Tu Vi!`, 3.4);
    } else {
      const selfXp = Math.max(20, Math.round(val * 0.5));
      G.gainXP?.(selfXp);
      G.say(`Dùng ${pill.n}: Chưa có đệ tử nên tự hấp thụ +${selfXp} Tu Vi!`, 3.2);
    }
  } else if (eff === 'root_bone_cure' || eff === 'cure_root_bone' || eff === 'rootbone_cure' || eff === 'rootbone_divine') {
    if (hasRootBoneInjury(P)) {
      const cure = tryCureRootBoneWithPill(P, q);
      if (cure.cured) { recalcStats(P); G.say(cure.message, 4.5); }
      else { G.say(`Dùng ${pill.n}, nhưng ⚠ ${cure.error}`, 4.0); }
    } else {
      const h = Math.round(P.mhp * 0.45);
      P.hp = Math.min(P.mhp, P.hp + h);
      G.say(`Dùng ${pill.n}: Căn cốt đang lành mạnh, hồi +${h} Sinh Mệnh.`, 2.8);
    }
  } else if (eff === 'perm_stat_pt' || eff === 'marrow') {
    if (q === 'waste') {
      const h = Math.round(P.mhp * 0.08);
      P.hp = Math.min(P.mhp, P.hp + h);
      G.say(`Phế Đan mất dược tính! Chỉ hồi nhẹ +${h} Sinh Mệnh.`, 2.8);
    } else {
      const used = P.marrowUsed || 0;
      if (used >= 15) {
        G.say('Cơ thể đã đạt giới hạn Tẩy Tủy (15/15 viên), không thể tăng thêm!', 3);
        return false;
      }
      const addPts = Math.min(3, Math.max(1, val));
      P.statPts = (P.statPts || 0) + addPts;
      P.marrowUsed = used + 1;
      G.say(`✨ Tẩy Tủy thành công! +${addPts} Điểm Tiềm Năng vĩnh viễn (${P.marrowUsed}/15)!`, 3.5);
    }
  }

  // Waste Pill 25% side effect: Đan Độc (-10% speed for 5s)
  if (q === 'waste' && rng() < 0.25) {
    P.pillBuffs.poison = 5.0;
    G.say('☠ Nhiễm Đan Độc từ Phế Đan: giảm 10% tốc độ trong 5 giây!', 3.2);
  }

  // Divine Pill rare permanent stat bonus (capped at 10 times total for balance)
  if (q === 'divine' && (P.divineStatBonusCount || 0) < 10 && rng() < 0.35) {
    const statKey = rng() < 0.5 ? 'men' : 'spi';
    P.attrs[statKey] = (P.attrs[statKey] || 5) + 1;
    P.divineStatBonusCount = (P.divineStatBonusCount || 0) + 1;
    recalcStats(P);
    G.say(`🌟 Đan Văn Thần Đan cộng hưởng: Vĩnh viễn +1 ${statKey === 'men' ? 'Tinh Thần' : 'Linh Lực'} (${P.divineStatBonusCount}/10)!`, 4);
  }

  // Apply Furnace Temporary Attribute Buff (from 32 Furnaces) for real!
  if (pill.tempBuff && pill.tempBuff.type && pill.tempBuff.dur > 0) {
    const tb = pill.tempBuff;
    const dur = tb.dur;
    const v = tb.val || 0.05;
    if (tb.type === 'atk') {
      P.pillBuffs.atk = { mult: Math.max(P.pillBuffs.atk?.mult || 1, 1 + v), t: Math.max(P.pillBuffs.atk?.t || 0, dur) };
    } else if (tb.type === 'def') {
      P.pillBuffs.def = { pct: Math.max(P.pillBuffs.def?.pct || 0, Math.min(0.65, v)), t: Math.max(P.pillBuffs.def?.t || 0, dur) };
    } else if (tb.type === 'spd') {
      P.pillBuffs.spd = { mult: Math.max(P.pillBuffs.spd?.mult || 1, 1 + Math.min(0.50, v)), t: Math.max(P.pillBuffs.spd?.t || 0, dur) };
    } else if (tb.type === 'crit') {
      P.pillBuffs.crit = { pct: Math.max(P.pillBuffs.crit?.pct || 0, Math.round(v * 100)), t: Math.max(P.pillBuffs.crit?.t || 0, dur) };
    } else if (tb.type === 'trib') {
      P.pillBuffs.tribResist = { pct: Math.max(P.pillBuffs.tribResist?.pct || 0, Math.min(55, Math.round(v * 100))), t: Math.max(P.pillBuffs.tribResist?.t || 0, dur) };
    } else if (tb.type === 'immortal_regen') {
      P.hp = Math.min(P.mhp, P.hp + Math.round(P.mhp * Math.min(0.50, v)));
      P.pillBuffs.def = { pct: Math.max(P.pillBuffs.def?.pct || 0, Math.min(0.45, v * 0.6)), t: Math.max(P.pillBuffs.def?.t || 0, dur) };
    } else if (tb.type === 'qi_speed_40') {
      P.mp = Math.min(P.mmp, P.mp + Math.round(P.mmp * 0.35));
      P.pillBuffs.spd = { mult: Math.max(P.pillBuffs.spd?.mult || 1, 1 + Math.min(0.45, v)), t: Math.max(P.pillBuffs.spd?.t || 0, dur) };
    } else if (tb.type === 'crit_atk_35') {
      P.pillBuffs.atk = { mult: Math.max(P.pillBuffs.atk?.mult || 1, 1 + v), t: Math.max(P.pillBuffs.atk?.t || 0, dur) };
      P.pillBuffs.crit = { pct: Math.max(P.pillBuffs.crit?.pct || 0, Math.round(v * 100)), t: Math.max(P.pillBuffs.crit?.t || 0, dur) };
    } else if (tb.type === 'guard_50') {
      P.gq = guardMax(P);
      P.pillBuffs.def = { pct: Math.max(P.pillBuffs.def?.pct || 0, Math.min(0.55, v * 0.7)), t: Math.max(P.pillBuffs.def?.t || 0, dur) };
    } else if (tb.type === 'double_yield') {
      P.pillBuffs.atk = { mult: Math.max(P.pillBuffs.atk?.mult || 1, 1 + Math.min(0.25, v * 0.5)), t: Math.max(P.pillBuffs.atk?.t || 0, dur) };
      P.pillBuffs.def = { pct: Math.max(P.pillBuffs.def?.pct || 0, Math.min(0.25, v * 0.5)), t: Math.max(P.pillBuffs.def?.t || 0, dur) };
    }
    G.say(`🔥 Linh Vận Đan Lô (${tb.furnaceName || 'Đan Lô'}): +${Math.round(v * 100)}% ${tb.type.toUpperCase()} trong ${dur}s!`, 3.6);
  }

  audio.playHeal();
  return true;
}

export function tickPillBuffs(P, dt) {
  if (!P || !P.pillBuffs) return;
  const b = P.pillBuffs;
  if (b.poison > 0) b.poison = Math.max(0, b.poison - dt);
  for (const k of ['atk', 'def', 'spd', 'crit', 'tribResist', 'breakthrough']) {
    if (b[k] && b[k].t > 0) {
      b[k].t -= dt;
      if (b[k].t <= 0) delete b[k];
    }
  }
}

// =========================================================================
// ALCHEMY MODAL UI + 4.5s FLAME-CONTROL MINI-GAME (KHỐNG HỎA)
// =========================================================================
let selectedRecipeId = PILL_RECIPES[0].id;
let alchemyLastResult = '';
let alchemyLastClass = '';
let alchemyRafId = 0;
let miniGame = null; // { active, recipe, t, dur, heat, holding, targetLow, targetHigh, inZoneTime, warrior }

export function stopAlchemyLoop() {
  if (alchemyRafId) {
    cancelAnimationFrame(alchemyRafId);
    alchemyRafId = 0;
  }
  miniGame = null;
}

function matName(kind) {
  return {
    herb_100: 'Linh Thảo Trăm Năm',
    herb_1000: 'Linh Thảo Ngàn Năm',
    herb_10000: 'Tiên Thảo Vạn Năm',
    beast_core: 'Yêu Đan',
  }[kind] || kind;
}

let alchemyTierFilter = 'all'; // 'all' | 'base' | 'thuong' | 'cao' | 'su_thi' | 'cap_than'
let alchemyLearnFilter = 'learned'; // 'learned' | 'unlearned' | 'all'

export function openAlchemyUI(G) {
  const { P } = G;
  if (!P) return;
  stopAlchemyLoop();

  const furnace = getActiveFurnace(P);
  const learnedSet = new Set(P.learnedPillRecipes || []);

  const catalog108 = PILL_RECIPES_108.map((r) => ({
    ...r,
    isBase: false,
    learned: learnedSet.has(r.id),
    gold: r.matCostGold || 40,
    minMen: (r.minCertLevel || 1) * 8,
    herbScore: 10 + (r.minCertLevel || 1) * 8,
    dur: 60,
    basePrice: Math.round((r.matCostGold || 40) * 1.6),
    mats: r.mats || [{ kind: 'herb_100', qty: Math.max(1, r.minCertLevel || 1) }],
  }));
  const baseRecipes = PILL_RECIPES.map((r) => ({ ...r, isBase: true, learned: true, tier: 'base', tierLabel: 'Cơ Bản' }));
  const fullCatalog = [...baseRecipes, ...catalog108];

  const filteredRecipes = fullCatalog.filter((r) => {
    if (alchemyLearnFilter === 'learned' && !r.learned) return false;
    if (alchemyLearnFilter === 'unlearned' && r.learned) return false;
    if (alchemyTierFilter !== 'all' && r.tier !== alchemyTierFilter) return false;
    return true;
  });

  const playableRecipes = fullCatalog.filter((r) => r.learned);
  const recipe = playableRecipes.find((r) => r.id === selectedRecipeId) || playableRecipes[0];
  selectedRecipeId = recipe.id;

  const warrior = isWarriorBuildForAlchemy(P, recipe);
  const isDanDe = P.alchemyTalent === 'dan_de';
  const awaken = checkAlchemyAwakenEligibility(P);
  const canBrew = (recipe.mats || []).every((m) => countMaterialInBag(P, m.kind) >= m.qty) && (P.gold || 0) >= (recipe.gold || 0);

  const recipeHtml = filteredRecipes.length === 0
    ? '<div style="font-size:12px;color:#7c5e3c;padding:12px;text-align:center">Không có công thức phù hợp bộ lọc.</div>'
    : filteredRecipes.map((r) => {
        const active = r.id === recipe.id;
        const enough = r.learned && (r.mats || []).every((m) => countMaterialInBag(P, m.kind) >= m.qty) && (P.gold || 0) >= (r.gold || 0);
        return `<button type="button" class="ui-mount-card ${active ? 'selected' : ''}" data-alrec="${r.id}" style="padding:7px 9px;margin-bottom:5px;${r.learned ? '' : 'background:#EDE0B0 !important;'}" ${r.learned ? '' : 'data-unlearned="1"'}>
          <img src="assets/sprites/${r.icon}.png" alt="${r.name}" style="width:36px;height:36px;image-rendering:pixelated">
          <div style="min-width:0;flex:1">
            <div style="font-size:12.5px;font-weight:800;color:${r.tier === 'cap_than' ? '#A31616' : r.tier === 'su_thi' ? '#6A1E9C' : '#3B1E06'}">${r.name}</div>
            <div style="font-size:11px;color:#4D391F">
              [${r.tierLabel || 'Cơ Bản'}] · Tinh Thần ≥ ${r.minMen} · ${formatSpiritStones(r.gold)}
            </div>
            <div style="font-size:10.5px;font-weight:700;color:${!r.learned ? '#A31616' : enough ? '#146630' : '#875000'}">
              ${!r.learned ? '🔒 Chưa học (Rơi Boss/Phó Bản/Nhiệm Vụ)' : enough ? '✓ Đủ nguyên liệu' : 'Thiếu nguyên liệu / Linh Thạch'}
            </div>
          </div>
        </button>`;
      }).join('');

  const allFurnaces = getAllFurnacesUnified();
  const furnaceHtml = allFurnaces.map((f) => {
    const owned = f.price === 0 || (P.ownedFurnaces || []).includes(f.id);
    const active = furnace.id === f.id;
    const holder = f.isDivineUnique ? findDivineFurnaceHolder(P, f.id, 'player') : null;
    const holderLbl = active
      ? '★ Bạn đang dùng'
      : holder
        ? `🔒 Đang giữ: ${holder.name}`
        : owned
          ? '✓ Đã sở hữu (Chọn)'
          : f.isDivineUnique
            ? '🌟 Cấp Thần · Kỳ Ngộ / Chợ'
            : `Mua: ${formatSpiritStones(f.price)}`;
    return `<button type="button" class="ui-mount-card ${active ? 'selected' : ''} ${f.isDivineUnique ? 'ui-divine-card' : ''}" data-alfurn="${f.id}" title="${f.desc}" style="padding:7px 9px;margin-bottom:6px">
      <img src="assets/sprites/${f.sprite}.png" alt="${f.name}" style="width:40px;height:40px;image-rendering:pixelated">
      <div style="min-width:0;flex:1">
        <div style="font-size:12.5px;font-weight:800;color:${f.isDivineUnique ? '#b45309' : '#2b1d11'}">${f.isDivineUnique ? '🌟 ' : ''}${f.name}</div>
        <div style="font-size:10.5px;color:#6e4e2e">${f.tierLabel || `Bậc ${f.tier}`} · +${Math.round((f.qualityBonus || 0))} phẩm chất</div>
        <div style="font-size:11px;font-weight:700;color:${active ? '#b45309' : holder ? '#b91c1c' : owned ? '#1b873f' : '#7c5e3c'}">${holderLbl}</div>
      </div>
    </button>`;
  }).join('');

  const matsHtml = (recipe.mats || []).map((m) => {
    const have = countMaterialInBag(P, m.kind);
    return `<span class="al-mat-pill ${have >= m.qty ? 'ok' : 'low'}">${matName(m.kind)}: <b>${have}/${m.qty}</b></span>`;
  }).join('');

  const talentHtml = isDanDe
    ? `<div class="ui-status-banner ui-status-ok">🔥 <b>Thiên Phú Đan Đế</b> (Thiên Sinh Đan Tâm) · Vùng lửa ×2 · +35% Thượng/Cực Phẩm · Mở khóa Thần Đan!</div>`
    : P.alchemyTalentChecked
      ? `<div class="ui-status-banner" style="background:var(--popup-card,#FFFDF4);border:1px solid var(--popup-border,#C29F52);color:var(--popup-sub,#4D391F)">☯ <b>Đan Sư Cần Cù</b> · Chưa có duyên Thiên Sinh Đan Tâm (vẫn luyện được Trung/Thượng Phẩm khi Tinh Thần &amp; Lò cao).</div>`
      : `<div class="ui-status-banner" style="background:var(--popup-card,#FFFDF4);border:1.5px solid var(--popup-header-border,#A88032);color:var(--popup-text,#1D1409);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span>☯ <b>Khảo Nghiệm Đan Đạo</b> (15% tài khoản mang ẩn mệnh Thiên Sinh Đan Tâm)</span>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-alact="awaken" title="${awaken.reasons.join(' | ')}">🔥 Khảo Nghiệm</button>
        </div>`;

  const bodyHtml = `
    <div class="ui-cols-3">
      <section class="ui-panel">
        <div class="ui-panel-title">
          <span>📜 Công Thức Đan (${learnedSet.size + PILL_RECIPES.length}/${fullCatalog.length})</span>
        </div>
        <div class="ui-subtabs">
          <button type="button" class="ui-subtab ${alchemyLearnFilter === 'learned' ? 'active' : ''}" data-allearn="learned">Đã học</button>
          <button type="button" class="ui-subtab ${alchemyLearnFilter === 'unlearned' ? 'active' : ''}" data-allearn="unlearned">Chưa học</button>
          <button type="button" class="ui-subtab ${alchemyLearnFilter === 'all' ? 'active' : ''}" data-allearn="all">Tất cả</button>
        </div>
        <div class="ui-subtabs">
          <button type="button" class="ui-subtab ${alchemyTierFilter === 'all' ? 'active' : ''}" data-altier="all">Mọi bậc</button>
          <button type="button" class="ui-subtab ${alchemyTierFilter === 'thuong' ? 'active' : ''}" data-altier="thuong">Thường</button>
          <button type="button" class="ui-subtab ${alchemyTierFilter === 'cap_cao' ? 'active' : ''}" data-altier="cap_cao">Cao</button>
          <button type="button" class="ui-subtab ${alchemyTierFilter === 'su_thi' ? 'active' : ''}" data-altier="su_thi">Sử Thi</button>
          <button type="button" class="ui-subtab ${alchemyTierFilter === 'cap_than' ? 'active' : ''}" data-altier="cap_than">Cấp Thần</button>
        </div>
        <div class="ui-scroll" data-scroll-key="al_recipe_list">${recipeHtml}</div>
        <div style="display:flex;flex-direction:column;gap:5px;padding-top:6px;border-top:1px solid #d7be8f">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec dtdl-btn-2tier" data-alact="buy_h100">
            <span class="dtdl-btn-title">+3 Linh Thảo 100 Năm</span>
            <span class="dtdl-btn-cost">${formatPriceOrReward(50)}</span>
          </button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec dtdl-btn-2tier" data-alact="buy_h1000">
            <span class="dtdl-btn-title">+2 Linh Thảo 1000 Năm</span>
            <span class="dtdl-btn-cost">${formatPriceOrReward(100)}</span>
          </button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec dtdl-btn-2tier" data-alact="buy_core">
            <span class="dtdl-btn-title">+2 Yêu Đan</span>
            <span class="dtdl-btn-cost">${formatPriceOrReward(90)}</span>
          </button>
        </div>
      </section>

      <section class="ui-panel">
        <div class="ui-panel-title">
          <span>🔥 Khai Lò &amp; Khống Hỏa · ${furnace.name}</span>
          <span style="font-size:12px;color:#6e4e2e">Tinh Thần: <b>${P.attrs.men}</b> · Linh Lực: <b>${P.attrs.spi}</b></span>
        </div>
        ${talentHtml}
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:4px;background:var(--popup-card,#FFFDF4);border:1.5px solid var(--popup-border,#C29F52);color:var(--popup-text,#1D1409)">
            <img src="assets/sprites/${furnace.sprite}.png" alt="${furnace.name}" style="width:58px;height:58px;object-fit:contain;image-rendering:pixelated;flex-shrink:0;padding:3px;border-radius:4px;background:var(--popup-slot-bg,#EBD99E);border:1.5px solid var(--popup-slot-border,#9E7B34);filter:drop-shadow(0 1px 1px rgba(30,18,5,0.55))">
            <div style="min-width:0;flex:1">
              <div style="font-size:15px;font-weight:800;color:var(--popup-title,#3B1E06)">${recipe.name}</div>
              <div style="font-size:12px;color:var(--popup-sub,#4D391F);margin-top:3px">${recipe.desc || ''}</div>
              <div style="font-size:12px;color:var(--popup-text,#1D1409);margin-top:5px"><b>Phí lửa:</b> <b style="color:var(--popup-gold,#875000)">${formatSpiritStones(recipe.gold)}</b> · <b>Tinh Thần yêu cầu:</b> ${recipe.minMen}</div>
            </div>
          </div>

          <div class="al-mats-row">${matsHtml}</div>

          ${warrior ? `<div class="ui-status-banner ui-status-warn">⚠ <b>Cảnh báo Chiến Sĩ cố luyện đan:</b> Sức Mạnh + Thể Chất (${P.attrs.str + P.attrs.con}) &gt; Tinh Thần + Linh Lực (${P.attrs.men + P.attrs.spi}) hoặc Tinh Thần &lt; ${recipe.minMen}! Lửa rung lắc mạnh, tỷ lệ ra <b>Phế Đan</b> rất cao (60%–85%).</div>` : ''}

          <div style="padding:10px;border-radius:4px;background:var(--popup-stage-bg,#3A2D1D);border:2px solid var(--popup-stage-border,#B0883B);text-align:center">
            <canvas id="alFlameCanvas" width="420" height="84" style="position:relative;width:100%;max-width:420px;height:auto;display:block;margin:0 auto"></canvas>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
            <button type="button" class="ui-btn ui-btn-gold" id="alBrewBtn" data-alact="start_brew" ${canBrew ? '' : 'disabled'}>🔥 Khai Lò Luyện Đan (4.5s)</button>
            <button type="button" class="ui-btn ui-btn-danger" id="alHeatBtn" style="white-space:normal;line-height:1.25" hidden>🔥 GIỮ TĂNG LỬA (Space)</button>
          </div>

          ${alchemyLastResult ? `<div class="fg-result-banner ${alchemyLastClass}">${alchemyLastResult}</div>` : ''}
        </div>
      </section>

      <aside class="ui-panel">
        <div class="ui-panel-title">
          <span>🏺 Kho 32 Đan Lô (5 Cấp Thần)</span>
        </div>
        <div class="ui-scroll" data-scroll-key="al_furnace_list">${furnaceHtml}</div>
      </aside>
    </div>
  `;

  openPersonalHubPage(G, {
    id: 'alchemy',
    activeTab: 'alchemy',
    pageClass: 'jx-alchemy-hub-page',
    contentClass: 'jx-hub-alchemy-pane',
    icon: '🔥',
    title: 'Đan Lô · Luyện Đan',
    mobileTitle: 'Đan Lô',
    bodyHtml,
    footerLeftHtml: `<span class="ui-hk-hint">Giữ <b>Space</b> hoặc nút <b>Tăng Lửa</b> để giữ kim trong vùng Hỏa Hầu Hoàn Hảo</span>`,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec ui-btn-xs" data-page-close="1">Đóng</button>`,
    reopen: () => openAlchemyUI(G),
    onClose: () => stopAlchemyLoop(),
    onMount: (pageEl) => {
      const flameCanvas = pageEl.querySelector('#alFlameCanvas');
      const heatBtn = pageEl.querySelector('#alHeatBtn');
      const brewBtn = pageEl.querySelector('#alBrewBtn');

      function drawIdleFlameBar() {
        if (!flameCanvas) return;
        const ctx = flameCanvas.getContext('2d');
        const w = flameCanvas.width;
        const h = flameCanvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#1b110b';
        ctx.fillRect(10, 26, w - 20, 30);
        const zoneW = isDanDe ? 0.34 : 0.18;
        const z0 = 0.50 - zoneW / 2;
        ctx.fillStyle = 'rgba(105, 240, 174, 0.38)';
        ctx.fillRect(10 + z0 * (w - 20), 26, zoneW * (w - 20), 30);
        ctx.strokeStyle = '#ffd54a';
        ctx.lineWidth = 2;
        ctx.strokeRect(10 + z0 * (w - 20), 26, zoneW * (w - 20), 30);
        ctx.fillStyle = '#3e2723';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isDanDe ? 'Vùng Hỏa Hầu Hoàn Hảo (×2 Thiên Phú Đan Đế)' : 'Vùng Hỏa Hầu Hoàn Hảo — Bấm Khai Lò để giữ lửa', w / 2, 16);
      }
      drawIdleFlameBar();

      function startFlameMiniGame() {
        if (!canBrew) return;
        audio.playAlchemyFlame();
        const zoneHalf = isDanDe ? 0.17 : 0.09;
        miniGame = {
          active: true,
          recipe,
          t: 0,
          dur: 4.5,
          heat: 0.48,
          holding: false,
          targetLow: 0.50 - zoneHalf,
          targetHigh: 0.50 + zoneHalf,
          inZoneTime: 0,
          warrior,
        };
        if (brewBtn) brewBtn.hidden = true;
        if (heatBtn) heatBtn.hidden = false;

        const setHold = (v) => { if (miniGame) miniGame.holding = v; };
        if (heatBtn) {
          heatBtn.onmousedown = () => setHold(true);
          heatBtn.onmouseup = () => setHold(false);
          heatBtn.onmouseleave = () => setHold(false);
          heatBtn.ontouchstart = (e) => { e.preventDefault(); setHold(true); };
          heatBtn.ontouchend = () => setHold(false);
        }

        const onKeyDown = (e) => { if (e.code === 'Space' && miniGame) { e.preventDefault(); miniGame.holding = true; } };
        const onKeyUp = (e) => { if (e.code === 'Space' && miniGame) { miniGame.holding = false; } };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        let lastTs = performance.now();
        const ctx = flameCanvas.getContext('2d');

        const tick = (ts) => {
          if (!miniGame || !flameCanvas.isConnected) {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            alchemyRafId = 0;
            return;
          }
          const dt = Math.min(0.05, Math.max(0.008, (ts - lastTs) / 1000));
          lastTs = ts;
          miniGame.t += dt;

          const jitter = miniGame.warrior
            ? (Math.sin(miniGame.t * 19) * 0.55 + (Math.random() - 0.5) * 1.45)
            : (Math.sin(miniGame.t * 5.2) * 0.14 + (Math.random() - 0.5) * 0.22);
          const drive = miniGame.holding ? 0.58 : -0.44;
          miniGame.heat = Math.max(0.02, Math.min(0.98, miniGame.heat + (drive + jitter) * dt));

          const inZone = miniGame.heat >= miniGame.targetLow && miniGame.heat <= miniGame.targetHigh;
          if (inZone) miniGame.inZoneTime += dt;

          const w = flameCanvas.width;
          const h = flameCanvas.height;
          ctx.clearRect(0, 0, w, h);

          const prog = Math.min(1, miniGame.t / miniGame.dur);
          ctx.fillStyle = '#3e2723';
          ctx.fillRect(10, 6, w - 20, 9);
          ctx.fillStyle = '#ffab40';
          ctx.fillRect(10, 6, (w - 20) * prog, 9);

          const barX = 10, barY = 26, barW = w - 20, barH = 30;
          const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
          grad.addColorStop(0, '#1e88e5');
          grad.addColorStop(0.5, '#ff9800');
          grad.addColorStop(1, '#e53935');
          ctx.fillStyle = grad;
          ctx.fillRect(barX, barY, barW, barH);

          const zx = barX + miniGame.targetLow * barW;
          const zw = (miniGame.targetHigh - miniGame.targetLow) * barW;
          ctx.fillStyle = inZone ? 'rgba(105, 240, 174, 0.55)' : 'rgba(255, 245, 157, 0.28)';
          ctx.fillRect(zx, barY, zw, barH);
          ctx.strokeStyle = inZone ? '#69f0ae' : '#ffd54a';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(zx, barY, zw, barH);

          const nx = barX + miniGame.heat * barW;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(nx - 3, barY - 4, 6, barH + 8);
          ctx.strokeStyle = '#261408';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(nx - 3, barY - 4, 6, barH + 8);

          const accPct = Math.round((miniGame.inZoneTime / Math.max(0.01, miniGame.t)) * 100);
          ctx.fillStyle = '#ffe9a8';
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`Độ chuẩn Hỏa Hầu: ${accPct}% · Còn ${(miniGame.dur - miniGame.t).toFixed(1)}s`, w / 2, 74);

          if (miniGame.t >= miniGame.dur) {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            const finalAcc = miniGame.inZoneTime / miniGame.dur;
            miniGame = null;
            alchemyRafId = 0;

            const hsBonus = (G.inHomestead && (P.homestead?.houseTier || 0) >= 3) ? 0.05 : 0;
            const res = resolveAlchemyBrew(P, recipe, finalAcc, Math.random, hsBonus);
            alchemyLastResult = res.msg;
            alchemyLastClass = res.qualityKey === 'waste' ? 'fail' : 'success';
            if (res.qualityKey === 'waste') audio.playForgeFail();
            else if (res.qualityKey === 'divine' || res.qualityKey === 'supreme') audio.playBreakthrough();
            else audio.playForgeSuccess();
            G.say(res.msg, 3.5);
            if (res.ok && res.qualityKey !== 'waste') {
              rollDivineManualDrop(G, 'Luyện Đan');
              rollPillRecipeDrop(G, 'Luyện Đan');
              rollDivineFurnaceDiscovery(G, 'Luyện Đan');
            }
            G.autoSave();
            openAlchemyUI(G);
            return;
          }

          alchemyRafId = requestAnimationFrame(tick);
        };
        alchemyRafId = requestAnimationFrame(tick);
      }

      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.id === 'alHeatBtn' || b.dataset.hubTab || b.dataset.hubClose || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
        audio.playUI();

        if (b.dataset.allearn) {
          alchemyLearnFilter = b.dataset.allearn;
          openAlchemyUI(G);
          return;
        }
        if (b.dataset.altier) {
          alchemyTierFilter = b.dataset.altier;
          openAlchemyUI(G);
          return;
        }
        if (b.dataset.alrec) {
          if (b.dataset.unlearned) {
            alchemyLastResult = '🔒 Bạn chưa lĩnh ngộ công thức này — hãy săn Boss, Phó Bản, Nhiệm Vụ hoặc mua trên Chợ rồi dùng trong Túi!';
            alchemyLastClass = 'fail';
            openAlchemyUI(G);
            return;
          }
          selectedRecipeId = b.dataset.alrec;
          alchemyLastResult = '';
          openAlchemyUI(G);
          return;
        }
        if (b.dataset.alfurn) {
          const f = getAllFurnacesUnified().find((x) => x.id === b.dataset.alfurn);
          if (!f) return;
          if (f.isDivineUnique && !(P.ownedFurnaces || []).includes(f.id)) {
            alchemyLastResult = '5 Đan Lô Cấp Thần là bảo vật duy nhất toàn game — chỉ có thể săn Kỳ Ngộ hoặc mua từ Chợ!';
            alchemyLastClass = 'fail';
            openAlchemyUI(G);
            return;
          }
          if (!P.ownedFurnaces) P.ownedFurnaces = ['furnace_bronze'];
          if (P.ownedFurnaces.includes(f.id) || f.price === 0) {
            const holder = findDivineFurnaceHolder(P, f.id, 'player');
            if (holder) {
              alchemyLastResult = `Đan Lô Cấp Thần [${f.name}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò cho ${holder.name} trước.`;
              alchemyLastClass = 'fail';
              openAlchemyUI(G);
              return;
            }
            P.furnaceId = f.id;
            G.say(`Đã chọn ${f.name}!`, 2.2);
            G.autoSave();
            openAlchemyUI(G);
            return;
          }
          if (P.gold < f.price) {
            alchemyLastResult = `Không đủ ${f.price.toLocaleString('vi-VN')} Linh Thạch để mua ${f.name}!`;
            alchemyLastClass = 'fail';
            openAlchemyUI(G);
            return;
          }
          P.gold -= f.price;
          P.ownedFurnaces.push(f.id);
          P.furnaceId = f.id;
          audio.playBreakthrough();
          alchemyLastResult = `✨ Đã sở hữu & trang bị ${f.name}!`;
          alchemyLastClass = 'success';
          G.autoSave();
          openAlchemyUI(G);
          return;
        }

        const act = b.dataset.alact;
        if (act === 'awaken') {
          const res = attemptAlchemyAwaken(G);
          alchemyLastResult = res.msg;
          alchemyLastClass = res.ok && res.gifted ? 'success' : res.ok ? '' : 'fail';
          G.autoSave();
          openAlchemyUI(G);
          return;
        }
        if (act === 'start_brew') {
          startFlameMiniGame();
          return;
        }
        if (act === 'buy_h100') {
          if (P.gold < 50) { alchemyLastResult = `Không đủ ${formatSpiritStones(50)}!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          const mat = makeMaterial('herb_100', 3);
          if (!canAddItemToBag(P, mat)) { alchemyLastResult = `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          P.gold -= 50;
          addItemToBag(P, mat);
          audio.playPickup();
          G.autoSave();
          openAlchemyUI(G);
          return;
        }
        if (act === 'buy_h1000') {
          if (P.gold < 100) { alchemyLastResult = `Không đủ ${formatPriceOrReward(100)}!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          const mat = makeMaterial('herb_1000', 2);
          if (!canAddItemToBag(P, mat)) { alchemyLastResult = `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          P.gold -= 100;
          addItemToBag(P, mat);
          audio.playPickup();
          G.autoSave();
          openAlchemyUI(G);
          return;
        }
        if (act === 'buy_core') {
          if (P.gold < 90) { alchemyLastResult = `Không đủ ${formatSpiritStones(90)}!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          const mat = makeMaterial('beast_core', 2);
          if (!canAddItemToBag(P, mat)) { alchemyLastResult = `Túi đồ đã đầy (${P.bag.length}/${MAX_BAG})!`; alchemyLastClass = 'fail'; openAlchemyUI(G); return; }
          P.gold -= 90;
          addItemToBag(P, mat);
          audio.playPickup();
          G.autoSave();
          openAlchemyUI(G);
        }
      };
    },
  });
}
