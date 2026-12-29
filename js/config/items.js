import { realmLabel } from './constants.js';
import { THUONG, calcSellPrice } from './balanceConstants.js';
import { MANUALS_300 } from './manuals300.js';
import {
  EQUIPMENT_SETS_40,
  EQUIPMENT_SET_BY_ID,
  getSetDefinition,
  getSetsByTierOrLevel,
  buildSetPieceStats,
  buildSetPieceName,
  buildSetItemName,
} from '../data/equipmentSets40.js';
import { getSetIconPath, getNormalEquipIconPath, getMiscItemIconPath } from '../render/equipmentSetIcons.js';

// Canonical buy prices by tier (in totalHaPham: 100 = 1 Thượng Phẩm)
// T0 Phàm: 60 Hạ | T1 Linh: 4 Thượng | T2 Huyền: 18 Thượng | T3 Địa: 120 Thượng | T4 Thiên: 420 Thượng | T5 Thần: 2.800 Thượng
export const TIER_BASE_BUY_PRICES = Object.freeze([60, 4 * THUONG, 18 * THUONG, 120 * THUONG, 420 * THUONG, 2800 * THUONG]);

// 11 RPG Equipment Slots (matching Xianxia Bag layout) + Consumable / Material
export const EQUIP_SLOTS = [
  'talisman', 'weapon', 'bracer', 'boots',
  'helm', 'armor', 'pants', 'belt',
  'ring', 'necklace', 'pendant', 'soulbone',
];

export const SLOTS = {
  talisman: 'Pháp Bảo',
  weapon: 'Vũ Khí',
  bracer: 'Hộ Uyển',
  boots: 'Giày',
  helm: 'Mũ',
  armor: 'Áo Giáp',
  pants: 'Quần',
  belt: 'Thắt Lưng',
  ring: 'Nhẫn Trái',
  necklace: 'Dây Chuyền',
  pendant: 'Ngọc Bội',
  soulbone: 'Hồn Cốt',
  consumable: 'Đan Dược',
  material: 'Nguyên Liệu',
  // Legacy aliases for backward compatibility
  w: 'Vũ Khí',
  a: 'Giáp Thân',
  r: 'Ngọc Bội',
};

export const SLOT_ICONS = {
  talisman: 'ico_talisman',
  weapon: 'visual_wpn_0',
  bracer: 'ico_bracer',
  boots: 'ico_boots',
  helm: 'ico_helm',
  armor: 'ico_armor',
  pants: 'ico_boots',
  belt: 'ico_belt',
  ring: 'ico_ring',
  necklace: 'ico_necklace',
  pendant: 'ico_pendant',
  soulbone: 'ico_soulbone',
  consumable: 'ico_hp_pill',
  material: 'ico_spirit_stone',
  special: 'ico_chest',
};

// 6 Rarity Tiers: Phàm / Linh / Huyền / Địa / Thiên / Thần (WCAG AAA on Cream-Gold)
export const ITEM_COLORS = ['#3B3328', '#146630', '#104B8C', '#6A1E9C', '#B34700', '#A31616'];
export const RARITY_NAMES = ['Phàm Phẩm', 'Linh Phẩm', 'Huyền Phẩm', 'Địa Phẩm', 'Thiên Phẩm', 'Thần Phẩm'];

// Canonical 7 Weapon Types (100% matching js/config/basicAttackProfiles.js groups!)
export const WEAPON_TYPES = ['sword', 'blade', 'spear', 'fist', 'bow_dart', 'fan_music', 'staff_orb'];
export const WEAPON_TYPE_META = {
  sword: { key: 'sword', label: 'Kiếm', icon: 'wpn_lam_ngan', visualId: 'visual_wpn_1' },
  blade: { key: 'blade', label: 'Đao / Chùy', icon: 'wpn_hao_thien', visualId: 'visual_wpn_3' },
  spear: { key: 'spear', label: 'Thương / Kích', icon: 'weapon_longtoc', visualId: 'visual_wpn_4' },
  fist: { key: 'fist', label: 'Quyền / Trảo', icon: 'weapon_kimcuong', visualId: 'visual_wpn_0' },
  bow_dart: { key: 'bow_dart', label: 'Cung / Ám Khí', icon: 'weapon_vandoc', visualId: 'visual_wpn_2' },
  fan_music: { key: 'fan_music', label: 'Quạt / Cầm', icon: 'weapon_thanhphong', visualId: 'visual_wpn_2' },
  staff_orb: { key: 'staff_orb', label: 'Pháp Trượng', icon: 'wpn_phuong_hoang', visualId: 'visual_wpn_5' },
};

const WEAPON_NAMES_BY_TYPE = {
  sword: ['Thanh Thiết Kiếm', 'Hàn Băng Linh Kiếm', 'Lưu Quang Cổ Kiếm', 'Long Văn Thần Kiếm', 'Thái Cực Tiên Kiếm', 'Tru Tiên Hỗn Nguyên Kiếm'],
  blade: ['Thiết Huyết Đao', 'Hàn Thiết Chiến Đao', 'Liệt Diễm Đại Chùy', 'Phá Quân Huyết Đao', 'Hạo Thiên Trọng Chùy', 'Trảm Thiên Ma Đao'],
  spear: ['Hồng Anh Trường Thương', 'Huyền Thiết Chiến Kích', 'Bạch Long Thương', 'Phượng Hỏa Chiến Kích', 'Lôi Đình Long Thương', 'Hỗn Nguyên Thần Kích'],
  fist: ['Thiết Bì Thủ Sáo', 'Huyền Thiết Quyền Sáo', 'Kim Cương Hộ Thủ', 'Long Trảo Chiến Thủ', 'Phá Thiên Thần Quyền', 'Bất Diệt Thánh Thủ'],
  bow_dart: ['Liệp Ưng Mộc Cung', 'Hàn Thiết Nỏ Liên Châu', 'Độc Long Phi Châm', 'Lạc Nhật Thần Cung', 'Thiên Cơ Cơ Quan Nỏ', 'Xạ Nhật Hỗn Nguyên Cung'],
  fan_music: ['Thanh Trúc Phiến', 'Lưu Phong Linh Phiến', 'Ngọc Tiêu Cổ Cầm', 'Bạch Vũ Tiên Phiến', 'Thiên Âm Phượng Cầm', 'Càn Khôn Thần Phiến'],
  staff_orb: ['Thanh Mộc Pháp Trượng', 'Tụ Linh Bảo Châu', 'Huyền Băng Pháp Trượng', 'Cửu Tiêu Lôi Trượng', 'Phượng Hoàng Thần Trượng', 'Hỗn Nguyên Đạo Trượng'],
};

export function inferWeaponTypeFromItem(it) {
  if (!it) return null;
  if (it.weaponType && WEAPON_TYPE_META[it.weaponType]) return it.weaponType;
  const nm = String(it.n || it.name || '').toLowerCase();
  if (/quạt|quat|phiến|phien|cầm|cam|sáo|sao|tiêu|tieu|bút|but|đàn|dan/.test(nm)) return 'fan_music';
  if (/trượng|truong|châu|chau|phù|phu|đỉnh|dinh|tháp|thap|chuông|chuong|pháp khí|phap khi/.test(nm)) return 'staff_orb';
  if (/kiếm|kiem/.test(nm)) return 'sword';
  if (/đao|dao|chùy|chuy|búa|bua/.test(nm)) return 'blade';
  if (/thương|thuong|kích|kich|giáo|giao/.test(nm)) return 'spear';
  if (/quyền|quyen|trảo|trao|thủ sáo|thu sao|hộ thủ|chưởng|chuong/.test(nm)) return 'fist';
  if (/cung|nỏ|no\b|châm|cham|tiễn|tien|ám khí|am khi/.test(nm)) return 'bow_dart';
  return 'sword';
}

export function isMagicWeaponType(weaponType) {
  return weaponType === 'staff_orb' || weaponType === 'fan_music';
}

export function isMagicWeaponItem(it) {
  if (!it) return false;
  const slot = normalizeSlot(it.s);
  if (slot !== 'weapon') return false;
  if (isMagicWeaponType(it.weaponType)) return true;
  const nm = String(it.n || it.name || '').toLowerCase();
  return /trượng|truong|quạt|quat|phiến|phien|bút|but|đàn|dan|cầm|cam|sáo|sao|tiêu|tieu|tháp|thap|chuông|chuong|bảo châu|pháp châu|phù|phu|pháp khí/.test(nm);
}

/**
 * Safe 1-time idempotent migration converting legacy magic weapons (Staves, Fans, Brushes,
 * Instruments, Pagodas, Orbs, Talismans — including Hỗn Nguyên Đạo Trượng, Càn Khôn Thiên Phiến,
 * Lưu Phong Linh Phiến) cleanly to `magicPower` + `reqStats.spi` with ZERO `physicalPower` leak,
 * preserving tier, rarity, level requirements, and `+enh` enhancement level!
 */
export function migrateSingleMagicWeapon(it) {
  if (!it || !isMagicWeaponItem(it)) return false;
  const inferred = inferWeaponTypeFromItem(it);
  const nextWType = isMagicWeaponType(inferred) ? inferred : 'staff_orb';
  let changed = false;
  if (it.weaponType !== nextWType) { it.weaponType = nextWType; changed = true; }
  if (!it.stats || typeof it.stats !== 'object') it.stats = {};
  const st = it.stats;
  const legacyPhys = Math.max(0, Number(st.physicalPower) || 0, Number(st.atk) || 0);
  const curMag = Math.max(0, Number(st.magicPower) || 0, Number(st.skillAtk) || 0);
  const t = Math.max(0, Math.min(5, Number(it.t) || 0));
  const fallbackVal = 6 * (t + 1) + t * 4;
  const nextMag = Math.max(curMag, legacyPhys, fallbackVal);
  if (st.magicPower !== nextMag || st.skillAtk !== nextMag || st.physicalPower != null || st.atk != null) {
    st.magicPower = nextMag;
    st.skillAtk = nextMag;
    delete st.physicalPower;
    delete st.atk;
    changed = true;
  }
  if (t >= 1 && !(Number(st.manaSteal) > 0)) {
    st.manaSteal = Math.round((1.5 + t * 0.8) * 10) / 10;
    changed = true;
  }
  if (t >= 3 && !(Number(st.magicPen) > 0)) {
    st.magicPen = t * 2;
    changed = true;
  }
  if (it.reqStats && typeof it.reqStats === 'object' && it.reqStats.str != null) {
    const reqVal = Math.max(Number(it.reqStats.spi) || 0, Number(it.reqStats.str) || 0);
    it.reqStats.spi = reqVal;
    delete it.reqStats.str;
    changed = true;
  }
  return changed;
}

export function migrateWeaponMagicStats(P, force = false) {
  if (!P || typeof P !== 'object') return 0;
  if (!force && P._weaponMagicMigratedV2) return 0;
  let migratedCount = 0;
  if (P.eq && typeof P.eq === 'object') {
    for (const s of Object.keys(P.eq)) {
      if (migrateSingleMagicWeapon(P.eq[s])) migratedCount++;
    }
  }
  if (Array.isArray(P.bag)) {
    for (const it of P.bag) {
      if (migrateSingleMagicWeapon(it)) migratedCount++;
    }
  }
  if (Array.isArray(P.warehouse)) {
    for (const it of P.warehouse) {
      if (migrateSingleMagicWeapon(it)) migratedCount++;
    }
  }
  P._weaponMagicMigratedV2 = true;
  return migratedCount;
}

export function getEquippedWeaponType(P) {
  const w = P && P.eq ? (P.eq.weapon || P.eq.w) : null;
  if (!w) return null;
  return inferWeaponTypeFromItem(w);
}

export const ATTR_LABELS = {
  str: 'Sức Mạnh',
  spi: 'Linh Lực',
  con: 'Thể Chất',
  agi: 'Thân Pháp',
  men: 'Tinh Thần',
};

const SLOT_NAMES = {
  talisman: ['Thanh Mộc Ấn', 'Tụ Linh Châu', 'Huyền Quang Kính', 'Thái Cực Đồ', 'Hỗn Độn Thần Châu', 'Cửu Thiên Pháp Bảo'],
  weapon: ['Thiết Kiếm Cổ', 'Hàn Thiết Đao', 'Huyền Băng Pháp Trượng', 'Long Văn Thần Kiếm', 'Phượng Hỏa Chiến Kích', 'Hỗn Nguyên Thần Binh'],
  bracer: ['Vải Hộ Uyển', 'Linh Da Hộ Uyển', 'Huyền Thiết Hộ Thủ', 'Long Lân Hộ Uyển', 'Thiên Tinh Hộ Uyển', 'Thần Long Chiến Uyển'],
  boots: ['Giày Vải Mềm', 'Khinh Phong Hài', 'Vân Bộ Ngoa', 'Lưu Quang Chiến Hài', 'Đằng Vân Thần Hài', 'Súc Địa Thành Thốn'],
  helm: ['Bố Cân', 'Thanh Đồng Quán', 'Huyền Thiết Khôi', 'Tử Kim Phượng Quán', 'Thiên Hoàng Kim Quán', 'Đế Tôn Thần Quán'],
  armor: ['Vải Bố Thanh Vân', 'Đạo Bào Lục Ngọc', 'Lam Linh Chiến Y', 'Tử Vân Pháp Bào', 'Kim Long Chiến Giáp', 'Hỗn Nguyên Thần Y'],
  pants: ['Quần Vải Thô', 'Hộ Thối Thanh Trúc', 'Chiến Khố Hàn Thiết', 'Tử Ảnh Trường Khố', 'Kim Lân Chiến Khố', 'Hỗn Nguyên Thần Khố'],
  belt: ['Đai Vải Thô', 'Linh Ty Yêu Đái', 'Ngọc Lộ Yêu Đái', 'Tử Vân Ngọc Đái', 'Hoàng Kim Phượng Đái', 'Hỗn Nguyên Thần Đái'],
  ring: ['Thiết Giới', 'Thanh Ngọc Giới', 'Lam Tinh Giới', 'Tử Vi Hồn Giới', 'Xích Diễm Thần Giới', 'Càn Khôn Đế Giới'],
  necklace: ['Chuỗi Mộc Châu', 'Bạch Ngọc Liên', 'Kim Liên Hạng Liên', 'Thiên Tinh Hạng Liên', 'Phượng Hoàng Hồn Liên', 'Thần Minh Thánh Liên'],
  pendant: ['Ngọc Bội Cỏ', 'Ngọc Bội Bạc', 'Linh Tê Ngọc Bội', 'Thiên Thanh Ngọc Bội', 'Hồn Vương Ngọc Bội', 'Hỗn Độn Thần Ngọc'],
  soulbone: ['Tàn Cốt Thập Niên', 'Bách Niên Hồn Cốt', 'Thiên Niên Linh Cốt', 'Vạn Niên Hồn Cốt', 'Thập Vạn Niên Thánh Cốt', 'Thần Cấp Ngoại Phụ Cốt'],
};

const WEAPON_ICONS = ['wpn_lam_ngan', 'wpn_hao_thien', 'wpn_phuong_hoang'];
const rI = (n) => (Math.random() * n) | 0;

export function normalizeSlot(s) {
  if (s === 'w') return 'weapon';
  if (s === 'a') return 'armor';
  if (s === 'r') return 'pendant';
  return s || 'weapon';
}

export function createEmptyEquip() {
  const eq = {};
  for (const s of EQUIP_SLOTS) eq[s] = null;
  return eq;
}

function buildStatsAndReqs(slot, tier, weaponType = null) {
  const t = Math.max(0, Math.min(5, tier | 0));
  const v = t + 1;
  const stats = {};
  const reqStats = {};
  // Tier 0 (Trắng): lv 1, no stat req. Tier 1..5: scaled reqLv & reqStats
  const reqLv = t === 0 ? 1 : [1, 4, 10, 16, 22, 28][t];
  const isMagicWeapon = weaponType === 'staff_orb' || weaponType === 'fan_music';

  if (slot === 'weapon') {
    const mainVal = 6 * v + t * 4;
    if (isMagicWeapon) {
      // Magic weapons STRICTLY scale Magic Power + Linh Lực (ZERO accidental Physical Power!)
      stats.magicPower = mainVal;
      stats.skillAtk = mainVal;
      if (t >= 1) stats.manaSteal = Math.round((1.5 + t * 0.8) * 10) / 10;
      if (t >= 2) stats.crit = t * 2;
      if (t >= 3) stats.cdr = t;
      if (t >= 3) stats.magicPen = t * 2;
      if (t >= 1) reqStats.spi = 6 + t * 5;
    } else {
      // Physical weapons STRICTLY scale Physical Power + Sức Mạnh (ZERO accidental Magic Power!)
      stats.physicalPower = mainVal;
      stats.atk = mainVal;
      if (t >= 2) stats.crit = t * 2;
      if (t >= 3) stats.armorPen = t * 2;
      if (t >= 1) reqStats.str = 6 + t * 5;
    }
  } else if (slot === 'talisman') {
    stats.magicPower = 7 * v + t * 4;
    stats.skillAtk = stats.magicPower;
    stats.mp = 15 * v;
    stats.magicDef = v + Math.floor(t * 0.8);
    if (t >= 1) reqStats.spi = 6 + t * 5;
  } else if (slot === 'armor') {
    stats.physicalDef = 2 * v + t + 1;
    stats.magicDef = Math.max(1, Math.round(1.6 * v + t * 0.7));
    stats.def = stats.physicalDef;
    stats.hp = 24 * v;
    if (t >= 1) reqStats.con = 6 + t * 5;
  } else if (slot === 'pants') {
    stats.physicalDef = Math.round(1.6 * v + t * 0.8);
    stats.magicDef = Math.round(1.4 * v + t * 0.6);
    stats.def = stats.physicalDef;
    stats.hp = 18 * v;
    stats.spd = 3 * v;
    if (t >= 1) reqStats.con = 5 + t * 4;
  } else if (slot === 'helm') {
    stats.physicalDef = v + Math.floor(t * 0.8);
    stats.magicDef = v + Math.floor(t * 0.9) + 1;
    stats.def = stats.physicalDef;
    stats.hp = 18 * v;
    stats.mp = 10 * v;
    if (t >= 1) reqStats.con = 5 + t * 4;
  } else if (slot === 'bracer') {
    stats.physicalPower = 3 * v + t * 2;
    stats.atk = stats.physicalPower;
    stats.crit = 1 + t * 1.5;
    if (t >= 1) reqStats.str = 5 + t * 4;
  } else if (slot === 'boots') {
    stats.spd = 5 * v;
    stats.physicalDef = v;
    stats.magicDef = v;
    stats.def = v;
    if (t >= 1) reqStats.agi = 6 + t * 4;
  } else if (slot === 'belt') {
    stats.hp = 22 * v;
    stats.guard = 12 * v;
    stats.physicalDef = Math.max(1, Math.floor(v * 0.8));
    stats.magicDef = Math.max(1, Math.floor(v * 0.8));
    if (t >= 1) reqStats.con = 5 + t * 4;
  } else if (slot === 'ring') {
    stats.physicalPower = 4 * v + t * 2;
    stats.atk = stats.physicalPower;
    stats.magicPower = 2 * v + t;
    stats.crit = 2 + t * 2;
    if (t >= 1) reqStats.men = 5 + t * 4;
  } else if (slot === 'necklace') {
    stats.magicPower = 4 * v + t * 2;
    stats.skillAtk = stats.magicPower;
    stats.magicDef = v + Math.floor(t * 0.7);
    stats.mp = 14 * v;
    if (t >= 1) reqStats.spi = 5 + t * 4;
  } else if (slot === 'pendant') {
    stats.guard = 16 * v + t * 8;
    stats.hp = 12 * v;
    stats.magicDef = v + Math.floor(t * 0.8);
    if (t >= 1) reqStats.men = 6 + t * 5;
  } else if (slot === 'soulbone') {
    stats.physicalPower = 5 * v;
    stats.magicPower = 5 * v;
    stats.atk = 5 * v;
    stats.skillAtk = 5 * v;
    stats.hp = 26 * v;
    stats.guard = 14 * v;
    if (t >= 1) {
      reqStats.men = 6 + t * 4;
      reqStats.con = 5 + t * 3;
    }
  }

  return { stats, reqLv, reqStats };
}

export function makeSetItem(setId, forcedSlot = null, tierOverride = null) {
  const setDef = getSetDefinition(setId) || EQUIPMENT_SETS_40[0];
  const slotPool = setDef.slots && setDef.slots.length ? setDef.slots : EQUIP_SLOTS;
  const s = normalizeSlot(forcedSlot || slotPool[rI(slotPool.length)]);
  const t = tierOverride != null ? Math.max(0, Math.min(5, tierOverride | 0)) : Math.max(0, Math.min(5, setDef.tier | 0));
  const weaponType = s === 'weapon' ? (setDef.weaponType || (setDef.powerAlign === 'magic' ? 'staff_orb' : 'sword')) : null;
  const stats = buildSetPieceStats(setDef, s);
  const reqLv = Math.max(1, Math.min(112, Number(setDef.minLv) || [1, 4, 10, 16, 22, 28][t]));
  const reqStats = {};
  if (t >= 1) {
    if (setDef.powerAlign === 'magic') reqStats.spi = 6 + t * 4;
    else reqStats.str = 6 + t * 4;
  }
  let visualId = null;
  let icon = SLOT_ICONS[s] || 'ico_talisman';
  let outfitTier = null;
  let auraColor = null;
  if (s === 'armor') { outfitTier = t + 1; icon = 'ico_armor'; }
  else if (s === 'pants') { auraColor = ITEM_COLORS[t]; icon = 'ico_boots'; }
  else if (s === 'weapon') {
    visualId = `visual_wpn_${t}`;
    icon = (WEAPON_TYPE_META[weaponType] && WEAPON_TYPE_META[weaponType].icon) || visualId;
  }
  const buyPrice = Math.round((TIER_BASE_BUY_PRICES[t] || 60) * 1.45);
  const sellPrice = calcSellPrice(buyPrice, 0.30);
  const canonicalName = buildSetItemName(setDef.id, s, weaponType);
  const iconPath = getSetIconPath(setDef.id, s);
  return {
    id: `setit_${setDef.id}_${s}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    n: canonicalName,
    name: canonicalName,
    s,
    t,
    v: t + 1,
    icon,
    iconPath,
    visualId,
    weaponType,
    outfitTier,
    auraColor,
    stack: 1,
    stats,
    reqLv,
    reqStats,
    setId: setDef.id,
    setName: setDef.name,
    setGroup: setDef.group,
    setBracket: setDef.bracket,
    buyPrice,
    sellPrice,
    price: sellPrice,
  };
}

export function makeItem(tier, forcedSlot = null, forcedWeaponType = null, opts = null) {
  const t = Math.max(0, Math.min(5, tier | 0));
  if (opts && opts.setId && EQUIPMENT_SET_BY_ID[opts.setId]) {
    return makeSetItem(opts.setId, forcedSlot, t);
  }
  const s = normalizeSlot(forcedSlot || EQUIP_SLOTS[rI(EQUIP_SLOTS.length)]);
  const allowSet = opts ? opts.allowSet !== false : true;
  const setChance = opts && Number.isFinite(Number(opts.setChance)) ? Number(opts.setChance) : (t >= 1 ? 0.36 : 0);
  if (allowSet && setChance > 0 && Math.random() < setChance) {
    let candidates = getSetsByTierOrLevel(opts?.lv || (t * 20 + 10), t);
    if (s === 'weapon' && forcedWeaponType) {
      const wantMagic = isMagicWeaponType(forcedWeaponType);
      const aligned = candidates.filter((sd) => (sd.powerAlign === 'magic') === wantMagic);
      if (aligned.length > 0) candidates = aligned;
    }
    if (candidates.length > 0) {
      const picked = candidates[rI(candidates.length)];
      return makeSetItem(picked.id, s, t);
    }
  }
  let weaponType = null;
  let n;
  if (s === 'weapon') {
    weaponType = (forcedWeaponType && WEAPON_TYPE_META[forcedWeaponType])
      ? forcedWeaponType
      : WEAPON_TYPES[rI(WEAPON_TYPES.length)];
    const typeNames = WEAPON_NAMES_BY_TYPE[weaponType] || SLOT_NAMES.weapon;
    n = typeNames[Math.min(typeNames.length - 1, t)];
  } else {
    const names = SLOT_NAMES[s] || SLOT_NAMES.weapon;
    n = names[Math.min(names.length - 1, t)];
  }
  const { stats, reqLv, reqStats } = buildStatsAndReqs(s, t, weaponType);
  let visualId = null;
  let icon = SLOT_ICONS[s] || 'ico_talisman';
  let outfitTier = null;
  let auraColor = null;
  if (s === 'armor') { outfitTier = t + 1; icon = 'ico_armor'; }
  else if (s === 'pants') { auraColor = ITEM_COLORS[t]; icon = 'ico_boots'; }
  else if (s === 'weapon') {
    visualId = `visual_wpn_${t}`;
    icon = (WEAPON_TYPE_META[weaponType] && WEAPON_TYPE_META[weaponType].icon) || visualId;
  }
  const buyPrice = TIER_BASE_BUY_PRICES[t] || 60;
  const sellPrice = calcSellPrice(buyPrice, 0.30);
  const iconPath = getNormalEquipIconPath(s, t, weaponType);
  return {
    id: `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    n,
    s,
    t,
    v: t + 1,
    icon,
    iconPath,
    visualId,
    weaponType,
    outfitTier,
    auraColor,
    stack: 1,
    stats,
    reqLv,
    reqStats,
    buyPrice,
    sellPrice,
    price: sellPrice,
    durability: 100,
    maxDurability: 100,
  };
}

let _gearDurabilityFlagEnabled = true;
export function setGearDurabilityFlagEnabled(enabled) {
  _gearDurabilityFlagEnabled = Boolean(enabled);
}
export function isGearDurabilityFlagEnabled() {
  return _gearDurabilityFlagEnabled;
}

export function ensureItemDurability(it) {
  if (!it || typeof it !== 'object') return it;
  if (!EQUIP_SLOTS.includes(it.s)) return it;
  const maxD = Math.max(20, Math.floor(Number(it.maxDurability) || 100));
  const curRaw = it.durability == null ? maxD : Number(it.durability);
  it.maxDurability = maxD;
  it.durability = Number.isFinite(curRaw) ? Math.max(0, Math.min(maxD, Math.floor(curRaw))) : maxD;
  return it;
}

export function ensurePlayerGearDurability(P) {
  if (!P || typeof P !== 'object') return P;
  if (P.eq && typeof P.eq === 'object') {
    for (const s of EQUIP_SLOTS) {
      if (P.eq[s]) ensureItemDurability(P.eq[s]);
    }
  }
  if (Array.isArray(P.bag)) {
    for (const it of P.bag) {
      if (it && EQUIP_SLOTS.includes(it.s)) ensureItemDurability(it);
    }
  }
  if (Array.isArray(P.warehouse)) {
    for (const it of P.warehouse) {
      if (it && EQUIP_SLOTS.includes(it.s)) ensureItemDurability(it);
    }
  }
  return P;
}

export function getItemDurabilityStatMultiplier(it) {
  if (!_gearDurabilityFlagEnabled || !it || !EQUIP_SLOTS.includes(it.s)) return 1.0;
  if (it.durability == null) return 1.0;
  const cur = Number(it.durability);
  if (!Number.isFinite(cur)) return 1.0;
  // Anti-soft-lock: even at durability 0, item STILL keeps 70% stats and is NEVER deleted!
  return cur < 20 ? 0.70 : 1.0;
}

export function getEnhanceMultiplier(enh = 0) {
  const lv = Math.max(0, Math.min(15, enh | 0));
  if (lv <= 9) return 1 + lv * 0.10;
  return 1.90 + (lv - 9) * 0.18;
}

export function getEnhancedItemStats(it) {
  if (!it || !it.stats || typeof it.stats !== 'object') return {};
  // Stage 1B: Crippled item (Crimson PK death) disables all stats until redeemed at Forge (NEVER deleted!)
  if (it.crippled === true) return {};
  const enhRaw = Number(it.enh ?? it.enhance ?? 0);
  const enh = Math.max(0, Math.min(15, Number.isFinite(enhRaw) ? Math.floor(enhRaw) : 0));
  const mult = enh === 0 ? 1 : getEnhanceMultiplier(enh);
  const durMult = getItemDurabilityStatMultiplier(it);
  const pctKeys = new Set(['crit', 'lifeSteal', 'manaSteal', 'dodge', 'cdr', 'reflectPct', 'dmgReduction', 'armorPen', 'magicPen', 'mpRegen']);
  const out = {};
  for (const [k, rawV] of Object.entries(it.stats)) {
    const v = Number(rawV);
    if (!Number.isFinite(v)) continue;
    let val = v;
    if (enh === 0) {
      val = v;
    } else if (k === 'attackSpeed') {
      val = Math.round(v * (1 + (mult - 1) * 0.45) * 100) / 100;
    } else if (pctKeys.has(k)) {
      val = Math.round(v * (1 + (mult - 1) * 0.5) * 10) / 10;
    } else {
      val = Math.round(v * mult);
    }
    if (durMult < 1) {
      if (k === 'attackSpeed') val = Math.round(val * durMult * 100) / 100;
      else if (pctKeys.has(k)) val = Math.round(val * durMult * 10) / 10;
      else val = Math.round(val * durMult);
    }
    out[k] = val;
  }
  return out;
}

export function makeMaterial(kind = 'enhance_stone', count = 1) {
  const DEFS = {
    enhance_stone: { n: 'Đá Cường Hóa', t: 2, icon: 'ico_enhance_stone', buyPrice: 15, price: calcSellPrice(15), desc: 'Nguyên liệu cốt lõi để đập cường hóa trang bị (+1 → +15) tại Lò Rèn.' },
    protect_charm: { n: 'Bùa Bảo Hộ', t: 4, icon: 'ico_protect_charm', buyPrice: 4 * THUONG, price: calcSellPrice(4 * THUONG), desc: 'Dùng khi đập +7 trở lên để bảo vệ trang bị không bị tụt cấp khi thất bại.' },
    herb_100: { n: 'Linh Thảo Trăm Năm', t: 1, icon: 'ico_herb_100', buyPrice: 15, price: calcSellPrice(15), desc: 'Dược liệu trăm năm dùng để luyện đan cơ bản tại Đan Đường.' },
    herb_1000: { n: 'Linh Thảo Ngàn Năm', t: 3, icon: 'ico_herb_1000', buyPrice: 1 * THUONG, price: calcSellPrice(1 * THUONG), desc: 'Linh dược ngàn năm chứa dược lực thuần hậu, dùng luyện đan trung-cao cấp.' },
    herb_10000: { n: 'Tiên Thảo Vạn Năm', t: 5, icon: 'ico_herb_10000', buyPrice: 8 * THUONG, price: calcSellPrice(8 * THUONG), desc: 'Cực phẩm tiên thảo vạn năm — nguyên liệu luyện Tẩy Tủy Đan & Thần Đan.' },
    beast_core: { n: 'Yêu Đan Hồn Thú', t: 2, icon: 'ico_beast_core', buyPrice: 35, price: calcSellPrice(35), desc: 'Nội đan kết tinh từ Hồn Thú, dùng làm dẫn dược tăng phẩm chất đan.' },
    beast_hide: { n: 'Da Yêu Thú', t: 1, icon: 'ico_armor', buyPrice: 24, price: calcSellPrice(24), desc: 'Da thú linh dẻo dai săn từ Hồn Thú, rất được thợ rèn và thương nhân ưa chuộng.' },
    beast_bone: { n: 'Xương Yêu Thú', t: 2, icon: 'ico_soulbone', price: 36, desc: 'Cốt thú chứa linh khí cô đặc, bán rất được giá tại Chợ Trời.' },
    sect_claim_flag: {
      n: 'Lá Cờ Chiếm Đất (Lập Sơn Môn)',
      t: 4,
      icon: 'sect_claim_flag',
      price: 500,
      desc: 'Cờ Khai Sơn bằng gấm long văn! Bấm Sử Dụng ngoài Đại Lục (cần 1.000 LT) để khoanh vùng lãnh địa, dựng tường rào Hộ Sơn Trận & lập Sơn Môn lộ thiên.',
    },
    // Stage 4: Mining & Logging
    copper_ore: { n: 'Quặng Đồng', t: 1, icon: 'node_ore_vein', price: 22, giftTag: 'ore', desc: 'Khoáng thạch đồng thô khai thác ven thành, dùng xây dựng hoặc bán Thợ Rèn.' },
    black_iron: { n: 'Huyền Thiết', t: 2, icon: 'node_ore_vein', price: 54, giftTag: 'blade', desc: 'Huyền thiết cứng cáp dùng nâng cấp Gia Viên và rèn binh khí.' },
    spirit_crystal_ore: { n: 'Tinh Thạch Khoáng', t: 4, icon: 'node_ore_vein', price: 145, giftTag: 'antique', desc: 'Khoáng tinh lấp lánh linh khí, rất quý để xây Tiên Phủ.' },
    spirit_wood: { n: 'Gỗ Linh Sam', t: 2, icon: 'node_spirit_timber', price: 38, giftTag: 'wood', desc: 'Gỗ thơm bền chắc khai thác từ rừng linh, dùng xây dựng Gia Viên.' },
    bamboo_wood: { n: 'Trúc Thanh', t: 1, icon: 'node_spirit_timber', price: 20, giftTag: 'wood', desc: 'Trúc xanh dẻo dai dùng dựng Thanh Trúc Mộc Ốc và hàng rào.' },
    // Stage 4: Farming Crops (Everyday + Rare Herbs)
    crop_jade_rice: { n: 'Lúa Ngọc', t: 1, icon: 'crop_stage_3', price: 28, giftTag: 'sweet', desc: 'Hạt gạo trắng trong giàu linh khí, dùng nấu Mì Trường Thọ hoặc bán chợ.' },
    crop_spirit_cabbage: { n: 'Cải Tiên', t: 1, icon: 'crop_stage_2', price: 34, giftTag: 'herb', desc: 'Rau xanh mơn mởn trồng tại Gia Viên, thanh mát bổ dưỡng.' },
    crop_spirit_melon: { n: 'Dưa Hấu Linh', t: 2, icon: 'crop_stage_3', price: 58, giftTag: 'sweet', desc: 'Quả dưa mọng nước ngọt thanh, NPC rất thích ăn giải nhiệt.' },
    crop_longjing_tea: { n: 'Trà Long Tỉnh', t: 2, icon: 'crop_stage_2', price: 72, giftTag: 'flower', desc: 'Lá trà thượng hạng hái sớm, dùng pha Trà Hoa Đào hoặc tặng tao nhân.' },
    crop_sweet_peach: { n: 'Đào Ngọt Tiên', t: 3, icon: 'crop_stage_3', price: 96, giftTag: 'sweet', desc: 'Trái đào chín mọng thơm lừng, món khoái khẩu của Tiểu Nguyệt.' },
    crop_white_herb: { n: 'Bạch Linh Thảo', t: 2, icon: 'ico_herb_100', price: 52, giftTag: 'herb', desc: 'Linh thảo trồng tại gia, dùng Luyện Đan hoặc tặng Đan Sư.' },
    crop_blood_ginseng: { n: 'Huyết Sâm Trăm Năm', t: 3, icon: 'ico_herb_1000', price: 115, giftTag: 'herb', desc: 'Nhân sâm đỏ thẫm tụ linh khí trăm năm, dược liệu quý cho Đan Đường.' },
    crop_ice_lotus: { n: 'Băng Tâm Liên', t: 4, icon: 'ico_herb_1000', price: 175, giftTag: 'flower', desc: 'Sen băng trong suốt nở hoa tại Gia Viên, tăng mạnh Hảo Cảm.' },
    crop_phoenix_grass: { n: 'Phượng Vĩ Thảo Ngàn Năm', t: 5, icon: 'ico_herb_10000', price: 290, giftTag: 'herb', desc: 'Kỳ thảo cực hiếm dùng luyện Thần Đan & Tẩy Tủy Đan.' },
    // Stage 4: Livestock
    spirit_egg: { n: 'Trứng Linh Kê', t: 2, icon: 'pet_spirit_chicken', price: 48, giftTag: 'sweet', desc: 'Trứng gà linh vỏ ánh vàng, nguyên liệu làm Bánh Trung Thu Tiên.' },
    spirit_pearl: { n: 'Ngọc Trai Linh Thủy', t: 3, icon: 'pet_spirit_koi', price: 120, giftTag: 'antique', desc: 'Ngọc trai óng ánh từ ao Cá Koi Gia Viên, bán cực kỳ được giá.' },
    // Stage 4: Fishing Catch
    fish_gold_carp: { n: 'Cá Chép Vàng', t: 1, icon: 'pet_spirit_koi', price: 42, giftTag: 'dish', desc: 'Cá chép béo ngậy câu ven hồ, dùng chế biến Cá Hấp Linh Thảo.' },
    fish_ice_trout: { n: 'Cá Băng Tuyết', t: 2, icon: 'pet_spirit_koi', price: 85, giftTag: 'dish', desc: 'Loài cá hiếm thịt trong như ngọc, được Chủ Quán Trọ săn đón.' },
    fish_spirit_koi: { n: 'Linh Ngư Thượng Phẩm', t: 4, icon: 'pet_spirit_koi', price: 190, giftTag: 'antique', desc: 'Cá linh chứa thuần khiết thủy nguyên, bán giá rất cao.' },
    // Stage 4: Cooked Dishes
    dish_longevity_noodle: { n: 'Mì Trường Thọ', t: 2, icon: 'ico_dish_feast', price: 110, giftTag: 'dish', edible: true, healHp: 0.45, healMp: 0.35, desc: 'Bát mì nóng hổi hồi 45% HP & 35% MP, hoặc tặng NPC / bán Quán Trọ.' },
    dish_steamed_fish: { n: 'Cá Hấp Linh Thảo', t: 3, icon: 'ico_dish_feast', price: 185, giftTag: 'dish', edible: true, healHp: 0.65, healMp: 0.45, desc: 'Món cá hấp thơm nức mũi, tăng mạnh Hảo Cảm khi tặng NPC.' },
    dish_peach_tea: { n: 'Trà Hoa Đào', t: 3, icon: 'ico_dish_feast', price: 165, giftTag: 'flower', edible: true, healHp: 0.35, healMp: 0.70, desc: 'Trà thơm dịu nhẹ hồi 70% MP — Tiểu Nguyệt và văn nhân cực thích!' },
    dish_mooncake: { n: 'Bánh Trung Thu Tiên', t: 4, icon: 'ico_dish_feast', price: 240, giftTag: 'sweet', edible: true, healHp: 0.80, healMp: 0.80, desc: 'Bánh nướng nhân trứng linh cao cấp, hồi 80% HP/MP và cực kỳ đắt khách.' },
    // Stage 4: Specialty Gifts
    gift_spirit_flower: { n: 'Hoa Linh Tươi', t: 2, icon: 'ico_gift_box', price: 65, giftTag: 'flower', desc: 'Bó hoa linh nở rộ tỏa hương, món quà tinh tế cho nữ nhân & Đan Sư.' },
    gift_fine_wine: { n: 'Rượu Thanh Vân', t: 2, icon: 'ico_gift_box', price: 75, giftTag: 'wine', desc: 'Rượu ủ lâu năm nồng đượm — Lục Uyên và Thợ Rèn cực kỳ yêu thích.' },
    gift_whetstone: { n: 'Đá Mài Đao Cổ', t: 3, icon: 'ico_gift_box', price: 95, giftTag: 'blade', desc: 'Đá mài cổ truyền giúp lưỡi đao sắc bén, hợp tặng võ tu & thợ rèn.' },
    gift_antique_jade: { n: 'Ngọc Bội Cổ', t: 3, icon: 'ico_gift_box', price: 130, giftTag: 'antique', desc: 'Miếng ngọc bội chạm khắc tinh xảo, Thương Nhân và Quan Địa Chính mê mẩn.' },
    // Stage 4: Trading Caravan Local Specialties
    cargo_silk: { n: 'Lụa Thảo Nguyên', t: 2, icon: 'ico_caravan_crate', price: 80, cargo: true, originRegion: 0, desc: 'Đặc sản Thanh Vân Thành — mang tới Sa Mạc hoặc Băng Vực bán lời rất cao.' },
    cargo_wood_carving: { n: 'Mộc Điêu Cổ Lâm', t: 2, icon: 'ico_caravan_crate', price: 95, cargo: true, originRegion: 1, desc: 'Đặc sản Rừng Cổ Thụ — được thương hội Thiên Nguyên và Sa Mạc ưa chuộng.' },
    cargo_crystal: { n: 'Thủy Tinh Thủy Động', t: 3, icon: 'ico_caravan_crate', price: 120, cargo: true, originRegion: 2, desc: 'Đặc sản Thủy Động — bán cực chạy ở Hỏa Nham và Sa Mạc.' },
    cargo_volcanic_gem: { n: 'Hỏa Tinh Nham', t: 3, icon: 'ico_caravan_crate', price: 140, cargo: true, originRegion: 3, desc: 'Đặc sản Hỏa Nham — mang sang Băng Vực bán giá gấp đôi!' },
    cargo_celestial_tea: { n: 'Tiên Trà Thiên Nguyên', t: 3, icon: 'ico_caravan_crate', price: 150, cargo: true, originRegion: 4, desc: 'Đặc sản Thiên Nguyên Thành — giới quý tộc ở mọi thành đều săn lùng.' },
    cargo_spice: { n: 'Hương Liệu Sa Mạc', t: 3, icon: 'ico_caravan_crate', price: 130, cargo: true, originRegion: 5, desc: 'Đặc sản Sa Mạc — bán rất được giá tại Thanh Vân và Rừng Cổ Thụ.' },
    cargo_demon_ink: { n: 'Mực Huyền Ma Vực', t: 4, icon: 'ico_caravan_crate', price: 180, cargo: true, originRegion: 6, desc: 'Đặc sản Ma Vực — thư sinh và Đan Sư các thành lớn trả giá cao.' },
    cargo_ice_amber: { n: 'Băng Phách Băng Vực', t: 4, icon: 'ico_caravan_crate', price: 195, cargo: true, originRegion: 8, desc: 'Đặc sản Băng Vực — mang về Hỏa Nham và Sa Mạc lời cực khủng.' },
    // Canonical Low-Grade Raw Materials (Common/Inferior — 90% of 20% Mob Drop Pool; 100% stackable max 999)
    raw_linh_grass:  { n: 'Cỏ Linh Khí Hạ Phẩm', t: 0, icon: 'ico_herb_100', price: 3, buyPrice: 10, stackable: true, maxStack: 999, quality: 'common', desc: 'Nguyên liệu thảo dược thô hạ phẩm rơi từ yêu quái. Dùng Luyện Đan hoặc bán lấy Linh Thạch Hạ Phẩm.' },
    raw_wild_flower: { n: 'Hoa Dã Linh',          t: 0, icon: 'ico_herb_100', price: 3, buyPrice: 10, stackable: true, maxStack: 999, quality: 'common', desc: 'Nguyên liệu hoa linh thô thường phẩm. Dùng điều chế dược liệu tại Đan Đường hoặc bán Chợ.' },
    raw_iron_ore:    { n: 'Quặng Sắt Thô',        t: 0, icon: 'ico_enhance_stone', price: 4, buyPrice: 14, stackable: true, maxStack: 999, quality: 'common', desc: 'Quặng sắt thô thường phẩm chưa tinh luyện. Dùng tại Lò Rèn hoặc bán lấy Linh Thạch Hạ Phẩm.' },
    raw_beast_hide:  { n: 'Mảnh Da Yêu Thú',      t: 0, icon: 'ico_armor',    price: 5, buyPrice: 16, stackable: true, maxStack: 999, quality: 'common', desc: 'Da yêu thú thô hạ phẩm. Dùng rèn giáp sơ cấp tại Lò Rèn hoặc bán lấy Linh Thạch.' },
    raw_beast_bone:  { n: 'Xương Yêu Thú Thô',    t: 0, icon: 'ico_beast_core', price: 5, buyPrice: 16, stackable: true, maxStack: 999, quality: 'common', desc: 'Xương thú thô thường phẩm. Nguyên liệu rèn vũ khí, luyện đan sơ cấp hoặc bán Chợ.' },
    raw_spirit_wood: { n: 'Tàn Phiến Gỗ Linh',    t: 0, icon: 'ico_talisman', price: 6, buyPrice: 20, stackable: true, maxStack: 999, quality: 'common', desc: 'Mảnh gỗ chứa chút linh khí hạ phẩm. Dùng chế tác pháp khí sơ cấp hoặc bán lấy Linh Thạch.' },
    raw_mineral_dust:{ n: 'Bụi Linh Khoáng',      t: 0, icon: 'ico_spirit_stone', price: 7, buyPrice: 22, stackable: true, maxStack: 999, quality: 'common', desc: 'Bụi khoáng linh khí mịn thường phẩm. Dùng phụ trợ Lò Rèn / Đan Đường hoặc bán Chợ.' },
    // Stage 1: Mandatory Realm Breakthrough Bottleneck Items (Tầng 7 -> Đại Cảnh Giới kế tiếp) & Wild Spirit Vein Fragment
    bt_truc_co_dan:       { n: 'Trúc Cơ Đan',           t: 2, icon: 'ico_hp_pill',      buyPrice: 2 * THUONG,  price: calcSellPrice(2 * THUONG),  stackable: true, maxStack: 99, desc: 'Linh đan bắt buộc để độ Lôi Kiếp đột phá từ Luyện Khí Tầng 7 lên Trúc Cơ. Kiếm từ Đan Đường, Boss hoặc Điểm Danh Ngày 7.' },
    bt_ket_dan_linh_qua:  { n: 'Kết Đan Linh Quả',      t: 3, icon: 'ico_herb_1000',    buyPrice: 4 * THUONG,  price: calcSellPrice(4 * THUONG),  stackable: true, maxStack: 99, desc: 'Linh quả bắt buộc để độ Lôi Kiếp đột phá từ Trúc Cơ Tầng 7 lên Kết Đan.' },
    bt_nguyen_anh_dan:    { n: 'Nguyên Anh Tụ Hồn Đan', t: 3, icon: 'ico_soul_crystal', buyPrice: 8 * THUONG,  price: calcSellPrice(8 * THUONG),  stackable: true, maxStack: 99, desc: 'Đan dược tụ hồn bắt buộc để đột phá từ Kết Đan Tầng 7 lên Nguyên Anh.' },
    bt_hoa_than_chau:     { n: 'Hóa Thần Linh Châu',    t: 4, icon: 'ico_soul_crystal', buyPrice: 15 * THUONG, price: calcSellPrice(15 * THUONG), stackable: true, maxStack: 99, desc: 'Linh châu hóa thần bắt buộc để đột phá từ Nguyên Anh Tầng 7 lên Hóa Thần.' },
    bt_hu_khong_tinh_hach:{ n: 'Hư Không Tinh Hạch',    t: 4, icon: 'ico_enhance_stone',buyPrice: 25 * THUONG, price: calcSellPrice(25 * THUONG), stackable: true, maxStack: 99, desc: 'Tinh hạch hư không bắt buộc để vượt bình cảnh Trung Cảnh Giới (Hóa Thần → Độ Kiếp).' },
    bt_phi_thang_tien_dan:{ n: 'Phi Thăng Tiên Đan',    t: 5, icon: 'ico_pill_divine',  buyPrice: 50 * THUONG, price: calcSellPrice(50 * THUONG), stackable: true, maxStack: 99, desc: 'Tiên đan thượng cổ bắt buộc để vượt Cửu Trọng Phi Thăng Lôi Kiếp (Độ Kiếp Tầng 7 → Ngụy Tiên).' },
    bt_tien_dao_tinh_hoa: { n: 'Tiên Đạo Tinh Hoa',     t: 5, icon: 'ico_pill_divine',  buyPrice: 80 * THUONG, price: calcSellPrice(80 * THUONG), stackable: true, maxStack: 99, desc: 'Tinh hoa đại đạo bắt buộc để đột phá các Đại Cảnh Giới Tiên Giới (Ngụy Tiên → Đạo Tổ).' },
    manual_fragment:      { n: 'Mảnh Công Pháp Hoang Dã', t: 3, icon: 'ico_talisman',   buyPrice: 1 * THUONG,  price: calcSellPrice(1 * THUONG),  stackable: true, maxStack: 999, desc: 'Mảnh công pháp cổ kết tụ khi thiền định trọn vẹn tại Địa Mạch Hoang Dã (+220% Tu Vi). Có thể giao dịch tại Chợ Tự Do.' },
    // Stage 1B: PK Karma Cleanse & Black Market Blood Pearl Items
    tinh_tam_dan:           { n: 'Tịnh Tâm Đan',                      t: 3, icon: 'ico_herb_1000',   buyPrice: 3 * THUONG,  price: calcSellPrice(3 * THUONG),  stackable: true, maxStack: 99, desc: 'Linh đan thanh tâm do Đan Sư luyện chế — bấm Sử Dụng để rửa ngay 60 điểm Sát Khí.' },
    bm_blood_poison_pill:   { n: 'Huyết Sát Độc Đan',                 t: 4, icon: 'ico_hp_pill',     buyPrice: 2 * THUONG,  price: calcSellPrice(2 * THUONG),  stackable: true, maxStack: 99, desc: 'Đan dược Tà Đạo từ Chợ Đen Huyết Ma Trấn — hồi sinh lực và tăng sát khí chiến đấu.' },
    bm_blood_shadow_manual: { n: 'Bí Kíp Ma Đạo · Huyết Ảnh Chưởng',  t: 5, icon: 'ico_talisman',    buyPrice: 10 * THUONG, price: calcSellPrice(10 * THUONG), stackable: true, maxStack: 10, uniqueManual: true, desc: 'Bí kíp Ma Đạo đổi bằng Huyết Châu tại Chợ Đen Huyết Ma Trấn.' },
  };
  const d = DEFS[kind] || DEFS.enhance_stone;
  const buyPrice = d.buyPrice || Math.max(5, d.price || 15);
  const sellPrice = d.buyPrice ? (d.price || calcSellPrice(buyPrice)) : calcSellPrice(buyPrice);
  const isStackable = d.stackable !== false;
  const maxStack = d.maxStack || 999;
  const iconPath = getMiscItemIconPath(kind);
  return {
    id: `mat_${kind}_${Math.random().toString(36).slice(2, 6)}`,
    n: d.n,
    s: 'material',
    kind,
    t: d.t,
    v: d.t + 1,
    quality: d.quality || (d.t <= 0 ? 'common' : 'standard'),
    stackable: isStackable,
    maxStack,
    icon: d.icon,
    ...(iconPath ? { iconPath } : {}),
    stack: count,
    desc: d.desc,
    buyPrice,
    sellPrice,
    price: sellPrice,
    giftTag: d.giftTag || null,
    edible: !!d.edible,
    healHp: d.healHp || 0,
    healMp: d.healMp || 0,
    cargo: !!d.cargo,
    originRegion: d.originRegion ?? null,
  };
}

export function countMaterialInBag(P, kind) {
  if (!P || !Array.isArray(P.bag)) return 0;
  let total = 0;
  for (const it of P.bag) {
    if (it && it.s === 'material' && it.kind === kind) total += (it.stack || 1);
  }
  return total;
}

export function consumeMaterialFromBag(P, kind, qty) {
  let rem = qty;
  for (let i = P.bag.length - 1; i >= 0 && rem > 0; i--) {
    const it = P.bag[i];
    if (it && it.s === 'material' && it.kind === kind) {
      const take = Math.min(rem, it.stack || 1);
      it.stack = (it.stack || 1) - take;
      rem -= take;
      if (it.stack <= 0) P.bag.splice(i, 1);
    }
  }
  return rem === 0;
}

export const MAX_BAG = 125; // 5 pages × 25 slots

export function canAddItemToBag(P, item, maxBag = MAX_BAG) {
  if (!P || !item) return false;
  const bag = Array.isArray(P.bag) ? P.bag : [];
  if (item.stackable || item.s === 'consumable' || item.s === 'material') {
    const maxStk = item.maxStack || 999;
    const existing = bag.find((b) => b && b.s === item.s && b.kind === item.kind && b.n === item.n && (b.stack || 1) < maxStk);
    if (existing) return true;
  }
  return bag.length < maxBag;
}

export function addItemToBag(P, item, maxBag = MAX_BAG) {
  if (!P || !item) return false;
  if (!P.bag) P.bag = [];
  if (item.stackable || item.s === 'consumable' || item.s === 'material') {
    const maxStk = item.maxStack || 999;
    const addQty = Math.max(1, Math.floor(Number(item.stack) || 1));
    const existing = P.bag.find((b) => b && b.s === item.s && b.kind === item.kind && b.n === item.n && (b.stack || 1) < maxStk);
    if (existing) {
      const nextStack = (existing.stack || 1) + addQty;
      if (nextStack <= maxStk) {
        existing.stack = nextStack;
        return true;
      }
      const overflow = nextStack - maxStk;
      existing.stack = maxStk;
      if (P.bag.length >= maxBag) return true;
      P.bag.push({ ...item, stack: overflow });
      return true;
    }
  }
  if (P.bag.length >= maxBag) return false;
  P.bag.push(item);
  return true;
}

// ============================================================================
// CANONICAL 20% NORMAL MOB ITEM DROP SYSTEM (OVERWORLD + DUNGEON IDENTICAL)
//   - 80% (r1 >= 0.20): returns null (ZERO item drop -> protects DB & bag!)
//   - 20% (r1 < 0.20):
//       * 90% (r2 < 0.90 -> 18.0% total): Low-grade raw material (stackable 999, common, 0 finished pills!)
//       *  5% (r2 < 0.95 ->  1.0% total): Low-grade Common/Inferior non-weapon gear (t <= 1, NO set!)
//       *  3% (r2 < 0.98 ->  0.6% total): Low-grade Common/Inferior weapon (t <= 1, NO set, magic 0 phys!)
//       *  2% (r2 >= 0.98 -> 0.4% total): Low-tier beginner manual (tier 1, common, NO rare/high manuals!)
// ============================================================================
export const RAW_MOB_MATERIAL_KINDS = Object.freeze([
  'raw_linh_grass',
  'raw_wild_flower',
  'raw_iron_ore',
  'raw_beast_hide',
  'raw_beast_bone',
  'raw_spirit_wood',
  'raw_mineral_dust',
]);

const LOW_GRADE_NON_WEAPON_SLOTS = Object.freeze([
  'armor', 'helm', 'boots', 'belt', 'bracer', 'pants', 'ring', 'necklace',
]);

const LOW_TIER_MOB_MANUALS = Object.freeze(
  (Array.isArray(MANUALS_300) ? MANUALS_300 : []).filter(
    (m) => m && m.id && m.rarity === 'linh' && Number(m.minLv || 1) <= 10
  )
);

export function makeLowTierManualItem(rng = Math.random) {
  const pool = LOW_TIER_MOB_MANUALS.length > 0
    ? LOW_TIER_MOB_MANUALS
    : [{ id: 'manual_001', n: 'Tàn Quyển Dẫn Khí Quyết', icon: 'ico_scroll', desc: 'Công pháp sơ cấp hạ phẩm rơi từ yêu quái.' }];
  const picked = pool[Math.floor(rng() * pool.length) % pool.length];
  return {
    id: `manual_drop_${picked.id}_${Math.random().toString(36).slice(2, 6)}`,
    manualId: picked.id,
    n: `${picked.n} (Sơ Cấp)`,
    s: 'manual',
    kind: 'manual',
    t: 0,
    v: 1,
    tier: 1,
    quality: 'common',
    dropCategory: 'low_manual',
    stackable: false,
    icon: picked.icon || 'ico_scroll',
    stack: 1,
    buyPrice: 28,
    sellPrice: 8,
    price: 8,
    desc: picked.desc || 'Công pháp sơ cấp hạ phẩm (tầng 1). Bấm Sử Dụng để lĩnh ngộ hoặc bán lấy Linh Thạch.',
  };
}

export function materializeServerMobItemDrop(spec, lv = 1, rng = Math.random) {
  if (!spec || typeof spec !== 'object') return null;
  const cat = String(spec.category || '');
  if (cat === 'raw_material') {
    const kind = RAW_MOB_MATERIAL_KINDS.includes(spec.kind)
      ? spec.kind
      : RAW_MOB_MATERIAL_KINDS[Math.floor(rng() * RAW_MOB_MATERIAL_KINDS.length) % RAW_MOB_MATERIAL_KINDS.length];
    const mat = makeMaterial(kind, Math.max(1, Math.min(3, Math.floor(Number(spec.qty) || 1))));
    mat.dropCategory = 'raw_material';
    mat.quality = 'common';
    mat.stackable = true;
    mat.maxStack = 999;
    return mat;
  }
  if (cat === 'low_gear') {
    const tier = Math.max(0, Math.min(1, Number(spec.tier) || 0));
    const slot = LOW_GRADE_NON_WEAPON_SLOTS[Math.floor(rng() * LOW_GRADE_NON_WEAPON_SLOTS.length) % LOW_GRADE_NON_WEAPON_SLOTS.length];
    const it = makeItem(tier, slot, null, { lv: Math.max(1, Math.min(20, Number(lv) || 1)), allowSet: false, setChance: 0 });
    it.t = tier;
    it.setId = null;
    it.setName = null;
    it.quality = 'common';
    it.dropCategory = 'low_gear';
    return it;
  }
  if (cat === 'low_weapon') {
    const tier = Math.max(0, Math.min(1, Number(spec.tier) || 0));
    const wType = WEAPON_TYPES[Math.floor(rng() * WEAPON_TYPES.length) % WEAPON_TYPES.length];
    const it = makeItem(tier, 'weapon', wType, { lv: Math.max(1, Math.min(20, Number(lv) || 1)), allowSet: false, setChance: 0 });
    it.t = tier;
    it.setId = null;
    it.setName = null;
    it.quality = 'common';
    it.dropCategory = 'low_weapon';
    if (isMagicWeaponItem(it) && it.stats) {
      it.stats.physicalPower = 0;
      it.stats.atk = 0;
    }
    return it;
  }
  if (cat === 'low_manual') {
    return makeLowTierManualItem(rng);
  }
  return null;
}

export function rollMobItemDrop(lv = 1, rng = Math.random) {
  const r1 = rng();
  if (r1 >= 0.20) return null; // STRICT 80% NO-DROP GATE!

  const r2 = rng();
  if (r2 < 0.90) {
    const kind = RAW_MOB_MATERIAL_KINDS[Math.floor(rng() * RAW_MOB_MATERIAL_KINDS.length) % RAW_MOB_MATERIAL_KINDS.length];
    return materializeServerMobItemDrop({ category: 'raw_material', kind, qty: 1 }, lv, rng);
  }
  if (r2 < 0.95) {
    return materializeServerMobItemDrop({ category: 'low_gear', tier: r2 < 0.935 ? 0 : 1 }, lv, rng);
  }
  if (r2 < 0.98) {
    return materializeServerMobItemDrop({ category: 'low_weapon', tier: r2 < 0.97 ? 0 : 1 }, lv, rng);
  }
  return materializeServerMobItemDrop({ category: 'low_manual', tier: 1 }, lv, rng);
}

export function syncFurnaceOwnershipOnReceive(P, item) {
  if (!P || !item || item.kind !== 'furnace' || !item.furnaceId) return;
  if (!Array.isArray(P.ownedFurnaces)) P.ownedFurnaces = ['furnace_bronze'];
  if (!P.ownedFurnaces.includes(item.furnaceId)) P.ownedFurnaces.push(item.furnaceId);
}

export function makeConsumable(kind = 'hp_pill', count = 1) {
  if (kind === 'mp_pill') {
    return {
      id: `cons_mp_${Math.random().toString(36).slice(2, 6)}`,
      n: 'Tụ Khí Đan (Chợ · Hạ Phẩm)',
      s: 'consumable',
      kind: 'mp_pill',
      isMarketPill: true,
      t: 0,
      v: 1,
      icon: 'ico_mp_pill',
      stack: count,
      desc: 'Đan phổ thông bán ngoài chợ: hồi cố định 35% Nội Năng tối đa.',
      buyPrice: 15,
      sellPrice: calcSellPrice(15),
      price: calcSellPrice(15),
    };
  }
  if (kind === 'tuvi_pill') {
    return {
      id: `cons_tuvi_${Math.random().toString(36).slice(2, 6)}`,
      n: 'Tụ Linh Đan (Chợ · Hạ Phẩm)',
      s: 'consumable',
      kind: 'tuvi_pill',
      isMarketPill: true,
      t: 0,
      v: 1,
      icon: 'ico_soul_crystal',
      iconPath: getMiscItemIconPath('tuvi_pill'),
      stack: count,
      desc: 'Đan phổ thông bán ngoài chợ: tăng cố định +40 Tu Vi.',
      buyPrice: 45,
      sellPrice: calcSellPrice(45),
      price: calcSellPrice(45),
    };
  }
  if (kind === 'xp_scroll') {
    return {
      id: `cons_xp_${Math.random().toString(36).slice(2, 6)}`,
      n: 'Ngộ Đạo Cổ Quyển',
      s: 'consumable',
      kind: 'xp_scroll',
      t: 3,
      v: 3,
      icon: 'ico_scroll',
      iconPath: getMiscItemIconPath('xp_scroll'),
      stack: count,
      desc: 'Nhận ngay +120 Tu Vi.',
      buyPrice: 2 * THUONG,
      sellPrice: calcSellPrice(2 * THUONG),
      price: calcSellPrice(2 * THUONG),
    };
  }
  return {
    id: `cons_hp_${Math.random().toString(36).slice(2, 6)}`,
    n: 'Hồi Huyết Đan (Chợ · Hạ Phẩm)',
    s: 'consumable',
    kind: 'hp_pill',
    isMarketPill: true,
    t: 0,
    v: 1,
    icon: 'ico_hp_pill',
    stack: count,
    desc: 'Đan phổ thông bán ngoài chợ: hồi cố định 30% Sinh Lực tối đa.',
    buyPrice: 12,
    sellPrice: calcSellPrice(12),
    price: calcSellPrice(12),
  };
}

export function makeSpecialItem(n, s, t, v) {
  const it = makeItem(t, normalizeSlot(s));
  it.n = n;
  it.v = v;
  return it;
}

export function migrateItem(raw) {
  if (!raw) return null;
  if (raw.stats && raw.icon && EQUIP_SLOTS.includes(raw.s)) {
    const t = Math.max(0, Math.min(5, raw.t || 0));
    if (raw.s === 'armor') { raw.visualId = null; raw.outfitTier = t + 1; raw.icon = 'ico_armor'; }
    if (raw.s === 'pants') { raw.visualId = null; raw.auraColor = ITEM_COLORS[t]; raw.icon = 'ico_boots'; }
    if (raw.s === 'weapon') {
      if (!raw.weaponType) raw.weaponType = inferWeaponTypeFromItem(raw);
      if (!raw.visualId) { raw.visualId = `visual_wpn_${t}`; raw.icon = raw.visualId; }
    }
    return raw;
  }
  if (raw.kind === 'crafted_pill' || raw.isCraftedPill) {
    const tm = { thuong: 'mid', cap_cao: 'high', su_thi: 'supreme', cap_than: 'divine' };
    return {
      ...raw,
      s: 'consumable',
      isCraftedPill: true,
      pillEffect: raw.pillEffect || raw.effect,
      pillVal: raw.pillVal != null ? raw.pillVal : raw.val,
      pillQuality: raw.pillQuality || tm[raw.tier] || 'mid',
      stack: raw.stack || raw.qty || 1,
      icon: raw.icon || 'ico_hp_pill',
    };
  }
  if (raw.kind === 'furnace' || raw.kind === 'pill_recipe' || raw.kind === 'manual' || raw.s === 'special') {
    return { ...raw, stack: raw.stack || raw.qty || 1, icon: raw.icon || 'ico_scroll' };
  }
  if (raw.s === 'consumable' || raw.s === 'material') {
    return { ...raw, stack: raw.stack || 1, icon: raw.icon || SLOT_ICONS[raw.s] || 'ico_hp_pill' };
  }
  const slot = normalizeSlot(raw.s);
  const t = Math.max(0, Math.min(5, raw.t != null ? raw.t : Math.max(0, (raw.v || 1) - 1)));
  const built = makeItem(t, slot);
  built.n = raw.n || built.n;
  built.v = raw.v || built.v;
  return built;
}

export function migrateEquipment(rawEq) {
  const eq = createEmptyEquip();
  if (!rawEq) return eq;
  for (const [k, val] of Object.entries(rawEq)) {
    if (!val) continue;
    const slot = normalizeSlot(k);
    if (EQUIP_SLOTS.includes(slot)) {
      eq[slot] = migrateItem(val);
    }
  }
  return eq;
}

/**
 * Idempotent save migration (`migrateEquipmentSetNamesAndIconsV1`):
 * Rewrites `n`, `name`, `setName`, and `iconPath` for ALL set pieces in `P.eq`, `P.bag`, `P.warehouse`
 * to match `[Tiền Tố Món] + [Tên Bộ]` and `assets/sprites/items/sets/set_XX/<slot>.png`,
 * while preserving 100% of `stats`, `t`, `reqLv`, `enh`, `locked`, `weaponType`.
 */
export function migrateEquipmentSetNamesAndIconsV1(P) {
  if (!P || typeof P !== 'object') return { migratedCount: 0 };
  let migratedCount = 0;
  const patchPiece = (it) => {
    if (!it || typeof it !== 'object') return;
    if (it.setId) {
      const def = getSetDefinition(it.setId);
      if (!def) return;
      const slot = normalizeSlot(it.s);
      const nextName = buildSetItemName(def.id, slot, it.weaponType);
      const nextIconPath = getSetIconPath(def.id, slot);
      let changed = false;
      if (it.n !== nextName) { it.n = nextName; changed = true; }
      if (it.name !== nextName) { it.name = nextName; changed = true; }
      if (it.setName !== def.name) { it.setName = def.name; changed = true; }
      if (nextIconPath && it.iconPath !== nextIconPath) { it.iconPath = nextIconPath; changed = true; }
      if (changed) migratedCount++;
      return;
    }
    if (it.kind) {
      const miscPath = getMiscItemIconPath(it.kind);
      if (miscPath && it.iconPath !== miscPath) {
        it.iconPath = miscPath;
        migratedCount++;
      }
      return;
    }
    const slot = normalizeSlot(it.s);
    if (EQUIP_SLOTS.includes(slot)) {
      const wType = slot === 'weapon' ? (it.weaponType || inferWeaponTypeFromItem(it)) : null;
      const nextIconPath = getNormalEquipIconPath(slot, it.t ?? Math.max(0, (it.v || 1) - 1), wType);
      if (nextIconPath && it.iconPath !== nextIconPath) {
        it.iconPath = nextIconPath;
        migratedCount++;
      }
    }
  };
  if (P.eq && typeof P.eq === 'object') {
    for (const slot of Object.keys(P.eq)) patchPiece(P.eq[slot]);
  }
  if (Array.isArray(P.bag)) P.bag.forEach(patchPiece);
  if (Array.isArray(P.warehouse)) P.warehouse.forEach(patchPiece);
  P.equipSetNamingVersion = 1;
  return { migratedCount };
}

export function makeRareSkillBook(skillId = 'summon_skeleton') {
  if (skillId === 'summon_skeleton') {
    return {
      id: `skill_book_summon_skeleton_${Date.now().toString(36)}`,
      itemId: 'skill_book_summon_skeleton',
      n: 'Bí Kíp: Triệu Hồi Khô Lâu',
      s: 'consumable',
      kind: 'rare_skill_book',
      skillId: 'summon_skeleton',
      rarity: 'mythic',
      isDivineUnique: true,
      t: 5,
      v: 6,
      icon: 'skill_summon_skeleton',
      stack: 1,
      price: 50000,
      desc: 'Bí Kíp Thần Cấp cực hiếm (tỉ lệ rơi 0.1% Bí Cảnh Bậc 4–5). Bấm Sử Dụng để học vĩnh viễn kỹ năng [Triệu Hồi Khô Lâu]: tiêu hao 2% Mana tối đa, gọi 1 Chiến Binh Khô Lâu tồn tại 3 phút (chỉ số ngang 100% bản thân, tấn công Ma Pháp = 50% SM Ma Pháp của chủ).',
    };
  }
  return null;
}

export function itemPowerScore(it) {
  if (!it) return 0;
  const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  if (!it.stats || typeof it.stats !== 'object') return Math.max(0, Math.round(num(it.v) * 10));
  const st = getEnhancedItemStats(it);
  const pPwr = st.physicalPower != null ? num(st.physicalPower) : num(st.atk);
  const mPwr = st.magicPower != null ? num(st.magicPower) : num(st.skillAtk);
  const pDef = st.physicalDef != null ? num(st.physicalDef) : num(st.def);
  const mDef = st.magicDef != null ? num(st.magicDef) : Math.round(num(st.def) * 0.85);
  const score =
    pPwr * 3.2 +
    mPwr * 3.2 +
    pDef * 2.5 +
    mDef * 2.2 +
    num(st.hp) * 0.45 +
    num(st.mp) * 0.35 +
    num(st.guard) * 0.6 +
    num(st.crit) * 6 +
    num(st.critDmg) * 2.2 +
    num(st.lifeSteal) * 9 +
    num(st.manaSteal) * 8 +
    num(st.armorPen) * 5 +
    num(st.magicPen) * 5 +
    num(st.cdr) * 5 +
    num(st.dodge) * 6 +
    num(st.reflectPct) * 5 +
    num(st.dmgReduction) * 7 +
    num(st.attackSpeed) * 120 +
    num(st.hpRegen) * 3 +
    num(st.mpRegen) * 4 +
    num(st.spd) * 2.0;
  return Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
}

export function checkItemRequirements(P, it) {
  if (!it || !EQUIP_SLOTS.includes(it.s)) return { ok: true, reasons: [] };
  const reasons = [];
  const reqLv = it.reqLv || 1;
  const lvMet = (P.lv || 1) >= reqLv;
  if (reqLv > 1) {
    reasons.push({
      label: `Cảnh giới ${realmLabel(reqLv)}`,
      cur: realmLabel(P.lv || 1),
      req: realmLabel(reqLv),
      met: lvMet,
    });
  }
  const attrs = P.attrs || { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
  for (const [k, reqVal] of Object.entries(it.reqStats || {})) {
    const curVal = attrs[k] || 0;
    reasons.push({
      label: `${ATTR_LABELS[k] || k} ≥ ${reqVal}`,
      cur: curVal,
      req: reqVal,
      met: curVal >= reqVal,
    });
  }
  const ok = reasons.every((r) => r.met);
  return { ok, reasons };
}

export function formatItemStats(it) {
  if (!it) return [];
  if (it.desc) return [it.desc];
  const st = getEnhancedItemStats(it);
  const lines = [];
  const pPwr = st.physicalPower != null ? st.physicalPower : st.atk;
  const mPwr = st.magicPower != null ? st.magicPower : st.skillAtk;
  const pDef = st.physicalDef != null ? st.physicalDef : st.def;
  const mDef = st.magicDef != null ? st.magicDef : (st.def ? Math.round(st.def * 0.85) : 0);
  if (pPwr) lines.push(`Sức Mạnh Vật Lý +${pPwr}`);
  if (mPwr) lines.push(`Sức Mạnh Ma Pháp +${mPwr}`);
  if (pDef) lines.push(`Giáp Vật Lý +${pDef}`);
  if (mDef) lines.push(`Kháng Phép +${mDef}`);
  if (st.hp) lines.push(`Sinh Mệnh tối đa +${st.hp}`);
  if (st.mp) lines.push(`Nội Năng +${st.mp}`);
  if (st.guard) lines.push(`Cương Khí +${st.guard}`);
  if (st.crit) lines.push(`Tỉ Lệ Chí Mạng +${st.crit}%`);
  if (st.critDmg) lines.push(`Sát Thương Chí Mạng +${st.critDmg}%`);
  if (st.lifeSteal) lines.push(`Hút Sinh Mệnh +${st.lifeSteal}%`);
  if (st.manaSteal) lines.push(`Hút Nội Năng +${st.manaSteal}%`);
  if (st.armorPen) lines.push(`Xuyên Giáp Vật Lý +${st.armorPen}%`);
  if (st.magicPen) lines.push(`Xuyên Kháng Ma Pháp +${st.magicPen}%`);
  if (st.cdr) lines.push(`Giảm Hồi Chiêu +${st.cdr}%`);
  if (st.attackSpeed) lines.push(`Tốc Độ Đánh +${Math.round(st.attackSpeed * 100)}%`);
  if (st.dodge) lines.push(`Né Tránh +${st.dodge}%`);
  if (st.hpRegen) lines.push(`Hồi Sinh Mệnh +${st.hpRegen}/giây`);
  if (st.mpRegen) lines.push(`Hồi Nội Năng +${st.mpRegen}/giây`);
  if (st.reflectPct) lines.push(`Phản Sát Thương +${st.reflectPct}%`);
  if (st.dmgReduction) lines.push(`Giảm Sát Thương Nhận +${st.dmgReduction}%`);
  if (st.spd) lines.push(`Tốc Độ Di Chuyển +${st.spd}`);
  if (it.setName) lines.push(`Bộ: ${it.setName}`);
  return lines;
}

export const STOCK_CACHE = {};

export function getCampItems(shopId) {
  const k = +shopId.slice(4) || 1;
  if (!STOCK_CACHE[shopId]) {
    const tierBase = Math.min(4, Math.floor((k + 1) / 2));
    STOCK_CACHE[shopId] = [0, 1, 2, 3, 4].map((i) =>
      makeItem(Math.min(5, tierBase + (i >= 3 ? 1 : 0)), EQUIP_SLOTS[(k * 3 + i * 2) % EQUIP_SLOTS.length])
    );
  }
  return STOCK_CACHE[shopId].map((it) => {
    const cost = Math.max(25, Math.round(it.buyPrice || (TIER_BASE_BUY_PRICES[it.t || 0] || 60)));
    return {
      label: `${it.n} (${RARITY_NAMES[it.t]} · ${SLOTS[it.s]})`,
      cost,
      sellPrice: it.sellPrice || calcSellPrice(cost, 0.30),
      sold: !!it.sold,
      item: it,
    };
  });
}


// Dynamic Market Reference Price (Giá Tham Chiếu Thị Trường) — transparent & anti-inflation
export function getMarketPrice(it) {
  if (!it) return 10;
  const baseUnit = it.price || (20 * ((it.t || 0) + 1) + (it.t || 0) * (it.t || 0) * 14);
  let unit = baseUnit;

  // Enhancement bonus (+1..+15) for equipment
  const enh = Math.max(0, Math.min(15, it.enh || 0));
  if (enh > 0) {
    const enhMult = enh <= 6 ? (1 + enh * 0.22) : enh <= 10 ? (2.32 + (enh - 6) * 0.45) : (4.12 + (enh - 10) * 0.85);
    unit = Math.round(unit * enhMult);
  }

  // Pill quality multiplier (Waste Pill -70%, Top/Divine 2.5x - 5.0x)
  const q = it.quality || it.pillQuality;
  if (q === 'waste' || it.isWaste) unit = Math.max(3, Math.round(unit * 0.30));
  else if (q === 'mid') unit = Math.round(unit * 1.25);
  else if (q === 'high') unit = Math.round(unit * 1.85);
  else if (q === 'top' || q === 'supreme') unit = Math.round(unit * 2.60);
  else if (q === 'divine') unit = Math.round(unit * 5.00);

  return Math.max(5, Math.round(unit));
}

export function getGiftTag(it) {
  if (!it) return 'normal';
  if (it.quality === 'waste' || it.isWaste) return 'waste';
  if (it.giftTag) return it.giftTag;
  if (it.kind && (it.kind.startsWith('herb_') || it.kind === 'beast_core')) return 'herb';
  if (it.kind === 'enhance_stone' || it.kind === 'protect_charm') return 'blade';
  if (it.s === 'consumable' && it.pillRecipeId) return 'herb';
  if (it.s === 'weapon') return 'blade';
  if (it.s === 'ring' || it.s === 'neck') return 'antique';
  return 'normal';
}
