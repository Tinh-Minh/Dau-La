// ============================================================================
// SINGLE SOURCE OF TRUTH — FULL VIETNAMESE STAT & MATERIAL LABELS
// (`js/config/statLabels.js`)
//
// Zero raw English keys (`magicPen`, `manaSteal`, `armorPen`, `lifeSteal`...)
// Zero abbreviations (`SM`, `ST`, `VL`, `CDR`, `HP`, `MP`, `Đá CH`, `LT`, `KC`)
// Shared across Forge, Bag, Warehouse, Profile, Shop, Market, Trade & Tooltips!
// ============================================================================

export const STAT_LABEL_MAP = Object.freeze({
  hp: 'Sinh Mệnh',
  maxHp: 'Sinh Mệnh Tối Đa',
  mhp: 'Sinh Mệnh Tối Đa',
  mp: 'Nội Năng',
  maxMp: 'Nội Năng Tối Đa',
  mmp: 'Nội Năng Tối Đa',
  atk: 'Sức Mạnh Vật Lý',
  physPower: 'Sức Mạnh Vật Lý',
  physicalPower: 'Sức Mạnh Vật Lý',
  matk: 'Sức Mạnh Ma Pháp',
  skillAtk: 'Sức Mạnh Ma Pháp',
  magicPower: 'Sức Mạnh Ma Pháp',
  def: 'Giáp Vật Lý',
  defense: 'Giáp Vật Lý',
  physicalDef: 'Giáp Vật Lý',
  mdef: 'Kháng Phép',
  magicDef: 'Kháng Phép',
  guard: 'Cương Khí',
  crit: 'Tỉ Lệ Chí Mạng',
  critRate: 'Tỉ Lệ Chí Mạng',
  critChance: 'Tỉ Lệ Chí Mạng',
  critDmg: 'Sát Thương Chí Mạng',
  critDamage: 'Sát Thương Chí Mạng',
  critResist: 'Kháng Chí Mạng',
  physPen: 'Xuyên Giáp Vật Lý',
  armorPen: 'Xuyên Giáp Vật Lý',
  magicPen: 'Xuyên Kháng Ma Pháp',
  lifeSteal: 'Hút Sinh Mệnh',
  lifesteal: 'Hút Sinh Mệnh',
  manaSteal: 'Hút Nội Năng',
  manasteal: 'Hút Nội Năng',
  dodge: 'Né Tránh',
  cdr: 'Giảm Hồi Chiêu',
  spd: 'Tốc Độ Di Chuyển',
  moveSpd: 'Tốc Độ Di Chuyển',
  moveSpeed: 'Tốc Độ Di Chuyển',
  attackSpeed: 'Tốc Độ Đánh',
  atkSpeed: 'Tốc Độ Đánh',
  reflectPct: 'Phản Sát Thương',
  dmgReduction: 'Giảm Sát Thương Nhận',
  hpRegen: 'Hồi Sinh Mệnh',
  mpRegen: 'Hồi Nội Năng',
  tenacity: 'Kháng Khống Chế',
  str: 'Lực Đạo',
  spi: 'Linh Lực',
  vit: 'Thể Phách',
  con: 'Thể Phách',
  agi: 'Thân Pháp',
  men: 'Tinh Thần',
  spiritSense: 'Thần Thức',
  daoHeart: 'Đạo Tâm',
  spiritPurity: 'Độ Tinh Khiết Linh Khí',
  pillToxicity: 'Đan Độc',
  khinhCong: 'Khinh Công',
  elementalBonus: 'Tăng Sát Thương Nguyên Tố',
  healBonus: 'Hiệu Quả Hồi Phục',
  shieldBonus: 'Hiệu Quả Khiên Hộ Thể',
});

export const PERCENT_STAT_KEYS = new Set([
  'crit', 'critRate', 'critChance',
  'critDmg', 'critDamage', 'critResist',
  'physPen', 'armorPen', 'magicPen',
  'lifeSteal', 'lifesteal', 'manaSteal', 'manasteal',
  'dodge', 'cdr', 'attackSpeed', 'atkSpeed',
  'reflectPct', 'dmgReduction', 'tenacity',
  'elementalBonus', 'healBonus', 'shieldBonus',
]);

export const REGEN_STAT_KEYS = new Set(['hpRegen', 'mpRegen']);

export const MATERIAL_FULL_NAME_MAP = Object.freeze({
  enhance_stone: 'Đá Cường Hóa',
  protect_charm: 'Bùa Bảo Hộ',
  beast_core: 'Yêu Đan Hồn Thú',
  herb_10: 'Linh Thảo 10 Năm',
  herb_100: 'Linh Thảo 100 Năm',
  herb_1000: 'Linh Thảo 1.000 Năm',
  herb_10000: 'Linh Thảo 10.000 Năm',
  herb_100000: 'Linh Thảo 100.000 Năm',
  spirit_egg: 'Trứng Linh Kê',
  spirit_koi: 'Linh Ngư Cẩm Lý',
  raw_linh_grass: 'Cỏ Linh Dại',
  raw_wild_flower: 'Hoa Dại Linh Khí',
  raw_iron_ore: 'Quặng Sắt Thô',
  raw_beast_hide: 'Da Yêu Thú Thô',
  raw_beast_bone: 'Xương Yêu Thú Thô',
  raw_spirit_wood: 'Gỗ Linh Mộc Thô',
  raw_mineral_dust: 'Bụi Khoáng Thô',
  bt_truc_co_dan: 'Trúc Cơ Đan',
  bt_ket_dan_linh_qua: 'Kết Đan Linh Quả',
  bt_nguyen_anh_dan: 'Nguyên Anh Tụ Hồn Đan',
  bt_hoa_than_chau: 'Hóa Thần Linh Châu',
  bt_hu_khong_tinh_hach: 'Hư Không Tinh Hạch',
  bt_phi_thang_tien_dan: 'Phi Thăng Tiên Đan',
  bt_tien_dao_tinh_hoa: 'Tiên Đạo Tinh Hoa',
  manual_fragment: 'Mảnh Công Pháp Hoang Dã',
  tinh_tam_dan: 'Tịnh Tâm Đan',
  bm_blood_poison_pill: 'Huyết Sát Độc Đan',
  bm_blood_shadow_manual: 'Bí Kíp Ma Đạo · Huyết Ảnh Chưởng',
});

/**
 * Resolve any internal stat key to 100% full Vietnamese display label (NEVER returns raw English camelCase!).
 */
export function getFullStatLabel(statKey) {
  const k = String(statKey || '').trim();
  if (!k) return 'Thuộc Tính';
  if (Object.prototype.hasOwnProperty.call(STAT_LABEL_MAP, k)) {
    return STAT_LABEL_MAP[k];
  }
  const lower = k.toLowerCase();
  for (const [key, label] of Object.entries(STAT_LABEL_MAP)) {
    if (key.toLowerCase() === lower) return label;
  }
  return 'Thuộc Tính Đặc Biệt';
}

export function isPercentStat(statKey) {
  const k = String(statKey || '').trim();
  return PERCENT_STAT_KEYS.has(k);
}

/**
 * Format numeric stat value cleanly with `%` on percentage stats and `/giây` on regen stats.
 */
export function formatStatNumber(statKey, rawValue) {
  const k = String(statKey || '').trim();
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return '0';
  if (k === 'attackSpeed' || k === 'atkSpeed') {
    const pct = Math.abs(n) <= 2 ? Math.round(n * 100) : Math.round(n);
    return `${pct}%`;
  }
  if (PERCENT_STAT_KEYS.has(k)) {
    const formatted = Number.isInteger(n) ? `${n}` : `${+n.toFixed(1)}`;
    return `${formatted}%`;
  }
  if (REGEN_STAT_KEYS.has(k)) {
    return `${Math.round(n)}/giây`;
  }
  return Number.isInteger(n) ? `${n}` : `${+n.toFixed(1)}`;
}

/**
 * Format signed stat delta (`+147`, `+17.2%`, `+12/giây`).
 */
export function formatSignedStatValue(statKey, rawValue) {
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return '+0';
  const sign = n >= 0 ? '+' : '';
  return `${sign}${formatStatNumber(statKey, n)}`;
}

export function getMaterialFullName(kind) {
  const k = String(kind || '').trim();
  if (Object.prototype.hasOwnProperty.call(MATERIAL_FULL_NAME_MAP, k)) {
    return MATERIAL_FULL_NAME_MAP[k];
  }
  return 'Nguyên Liệu Rèn';
}
