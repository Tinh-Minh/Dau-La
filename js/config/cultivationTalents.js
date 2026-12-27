// ============================================================================
// CULTIVATION TALENTS: 17 INNATE PHYSIQUES (90/10) + SPIRIT ROOTS + DAN TIAN
// (`js/config/cultivationTalents.js`)
//
// Strictly decouples:
//   1. Thể Chất Tiên Thiên (Innate Physique — 17 physiques across 6 tiers, 90% Common / 10% Rare)
//      with REAL buffs AND REAL gameplay downsides (expCostMultiplier, tribulationDmgMultiplier, chaosInstability).
//   2. Linh Căn (Spirit Root — 8 Elements × 5 Grades): controls XP absorption rate & elemental resonance.
//   3. Đan Điền (Dan Tian — 6 auto-evolving stages by Major Realm): controls Max MP, MP regen,
//      Spirit Purity (+0%..+25% skill effectiveness), and real-time Pill Toxicity cleansing!
// ============================================================================

export const PHYSIQUE_TIERS = Object.freeze({
  common:   { id: 'common',   label: 'Phổ Thông',     color: '#5C4B37', bg: '#F4ECD8', border: '#A89474', isRare: false },
  spirit:   { id: 'spirit',   label: 'Linh Bậc',      color: '#146630', bg: '#E6F5EA', border: '#2E7D32', isRare: true },
  innate:   { id: 'innate',   label: 'Tiên Thiên',    color: '#104B8C', bg: '#E3F0FB', border: '#1976D2', isRare: true },
  special:  { id: 'special',  label: 'Đặc Thù',       color: '#6A1E9C', bg: '#F3E5F5', border: '#8E24AA', isRare: true },
  saint:    { id: 'saint',    label: 'Thánh / Đạo',   color: '#B34700', bg: '#FFF3E0', border: '#E65100', isRare: true },
  supreme:  { id: 'supreme',  label: 'Tối Cao',       color: '#991B1B', bg: '#FEE2E2', border: '#DC2626', isRare: true },
});

// Exact 100.00% cumulative probability distribution (90.00% common / 10.00% rare!)
export const PHYSIQUES = Object.freeze([
  // === 90.00% PHỔ THÔNG ===
  {
    id: 'pham_the', name: 'Phàm Thể', tier: 'common', prob: 0.6000, cumProb: 0.6000,
    hpPct: 0, mpPct: 0, physPct: 0, magicPct: 0, defPct: 0,
    spiritSense: 0, daoHeart: 2, critResist: 0, tenacity: 0,
    expCostMultiplier: 1.00, tribulationDmgMultiplier: 1.00, chaosInstability: false, detoxBonus: 0,
    pros: 'Căn cơ bình ổn, tu luyện nhẹ nhàng, Lôi Kiếp chuẩn mực không tăng nặng.',
    cons: 'Không có gia thành chỉ số bẩm sinh.',
  },
  {
    id: 'hau_thien_the', name: 'Hậu Thiên Thể', tier: 'common', prob: 0.3000, cumProb: 0.9000,
    hpPct: 0.04, mpPct: 0.03, physPct: 0.03, magicPct: 0.03, defPct: 0.03,
    spiritSense: 4, daoHeart: 4, critResist: 2, tenacity: 3,
    expCostMultiplier: 1.02, tribulationDmgMultiplier: 1.00, chaosInstability: false, detoxBonus: 0.5,
    pros: '+4% HP, +3% Công/Phòng/MP, +4 Thần Thức, +4 Tâm Cảnh.',
    cons: '+2% Tu Vi cần để đột phá tầng.',
  },

  // === 5.00% LINH BẬC ===
  {
    id: 'linh_the', name: 'Linh Thể', tier: 'spirit', prob: 0.0300, cumProb: 0.9300,
    hpPct: 0.07, mpPct: 0.10, physPct: 0.05, magicPct: 0.08, defPct: 0.05,
    spiritSense: 10, daoHeart: 6, critResist: 4, tenacity: 5,
    expCostMultiplier: 1.06, tribulationDmgMultiplier: 1.04, chaosInstability: false, detoxBonus: 1.0,
    pros: '+10% MP, +8% SM Ma Pháp, +7% HP, +10 Thần Thức.',
    cons: '+6% Tu Vi cần, +4% sát thương Lôi Kiếp.',
  },
  {
    id: 'dia_linh_the', name: 'Địa Linh Thể', tier: 'spirit', prob: 0.0200, cumProb: 0.9500,
    hpPct: 0.12, mpPct: 0.06, physPct: 0.07, magicPct: 0.05, defPct: 0.10,
    spiritSense: 8, daoHeart: 8, critResist: 7, tenacity: 8,
    expCostMultiplier: 1.08, tribulationDmgMultiplier: 1.05, chaosInstability: false, detoxBonus: 1.2,
    pros: '+12% HP, +10% Giáp/Kháng, +7% Kháng Crit, +8% Kháng Khống Chế.',
    cons: '+8% Tu Vi cần, +5% sát thương Lôi Kiếp.',
  },

  // === 2.50% TIÊN THIÊN BẬC ===
  {
    id: 'tien_thien_the', name: 'Tiên Thiên Thể', tier: 'innate', prob: 0.0150, cumProb: 0.9650,
    hpPct: 0.10, mpPct: 0.12, physPct: 0.09, magicPct: 0.09, defPct: 0.08,
    spiritSense: 14, daoHeart: 14, critResist: 8, tenacity: 10,
    expCostMultiplier: 1.12, tribulationDmgMultiplier: 0.90, chaosInstability: false, detoxBonus: 2.0,
    pros: '+10–12% Toàn chỉ số, +14 Tâm Cảnh & GIẢM -10% sát thương Lôi Kiếp!',
    cons: '+12% Tu Vi cần để lên tầng.',
  },
  {
    id: 'hoang_the', name: 'Hoang Thể', tier: 'innate', prob: 0.0100, cumProb: 0.9750,
    hpPct: 0.16, mpPct: 0.04, physPct: 0.14, magicPct: 0.05, defPct: 0.12,
    spiritSense: 8, daoHeart: 8, critResist: 9, tenacity: 12,
    expCostMultiplier: 1.14, tribulationDmgMultiplier: 1.10, chaosInstability: false, detoxBonus: 1.5,
    pros: '+16% HP, +14% SM Vật Lý, +12% Giáp & Kháng Khống Chế.',
    cons: '+14% Tu Vi cần, +10% sát thương Lôi Kiếp.',
  },

  // === 1.80% ĐẶC THÙ ===
  {
    id: 'thuan_duong_the', name: 'Thuần Dương Thể', tier: 'special', prob: 0.0020, cumProb: 0.9770,
    hpPct: 0.12, mpPct: 0.14, physPct: 0.12, magicPct: 0.14, defPct: 0.08,
    spiritSense: 16, daoHeart: 12, critResist: 6, tenacity: 10,
    expCostMultiplier: 1.16, tribulationDmgMultiplier: 1.12, chaosInstability: false, detoxBonus: 2.5,
    pros: '+14% SM Ma Pháp & MP, +12% SM Vật Lý & HP, thanh lọc Đan Độc nhanh.',
    cons: '+16% Tu Vi cần, +12% sát thương Lôi Kiếp.',
  },
  {
    id: 'bang_phach_the', name: 'Băng Phách Thể', tier: 'special', prob: 0.0020, cumProb: 0.9790,
    hpPct: 0.10, mpPct: 0.18, physPct: 0.06, magicPct: 0.16, defPct: 0.11,
    spiritSense: 20, daoHeart: 16, critResist: 10, tenacity: 10,
    expCostMultiplier: 1.16, tribulationDmgMultiplier: 1.12, chaosInstability: false, detoxBonus: 2.0,
    pros: '+18% MP, +16% SM Ma Pháp, +20 Thần Thức, +16 Tâm Cảnh.',
    cons: '+16% Tu Vi cần, +12% sát thương Lôi Kiếp.',
  },
  {
    id: 'loi_trach_the', name: 'Lôi Trạch Thể', tier: 'special', prob: 0.0020, cumProb: 0.9810,
    hpPct: 0.11, mpPct: 0.14, physPct: 0.13, magicPct: 0.15, defPct: 0.09,
    spiritSense: 18, daoHeart: 10, critResist: 7, tenacity: 12,
    expCostMultiplier: 1.18, tribulationDmgMultiplier: 1.06, chaosInstability: false, detoxBonus: 1.8,
    pros: '+15% SM Ma Pháp, +13% SM Vật Lý, +18 Thần Thức, bộc phát lôi điện.',
    cons: '+18% Tu Vi cần, +6% sát thương Lôi Kiếp.',
  },
  {
    id: 'than_hon_hu_khong_the', name: 'Thần Hồn Hư Không Thể', tier: 'special', prob: 0.0045, cumProb: 0.9855,
    hpPct: 0.08, mpPct: 0.18, physPct: 0.08, magicPct: 0.16, defPct: 0.07,
    spiritSense: 28, daoHeart: 18, critResist: 8, tenacity: 14,
    expCostMultiplier: 1.18, tribulationDmgMultiplier: 1.14, chaosInstability: false, detoxBonus: 2.2,
    pros: '+28 Thần Thức (xuyên né tránh mạnh), +18% MP, +18 Tâm Cảnh.',
    cons: '+18% Tu Vi cần, +14% sát thương Lôi Kiếp.',
  },
  {
    id: 'de_ba_chien_the', name: 'Đế Bá Chiến Thể', tier: 'special', prob: 0.0045, cumProb: 0.9900,
    hpPct: 0.17, mpPct: 0.06, physPct: 0.18, magicPct: 0.06, defPct: 0.14,
    spiritSense: 12, daoHeart: 12, critResist: 12, tenacity: 16,
    expCostMultiplier: 1.20, tribulationDmgMultiplier: 1.15, chaosInstability: false, detoxBonus: 1.5,
    pros: '+18% SM Vật Lý, +17% HP, +16% Kháng Khống Chế, +12% Kháng Crit.',
    cons: '+20% Tu Vi cần, +15% sát thương Lôi Kiếp.',
  },
  {
    id: 'bat_tu_sinh_co_the', name: 'Bất Tử Sinh Cơ Thể', tier: 'special', prob: 0.0030, cumProb: 0.9930,
    hpPct: 0.24, mpPct: 0.12, physPct: 0.09, magicPct: 0.09, defPct: 0.15,
    spiritSense: 14, daoHeart: 14, critResist: 14, tenacity: 15,
    expCostMultiplier: 1.22, tribulationDmgMultiplier: 1.15, chaosInstability: false, detoxBonus: 4.0,
    pros: '+24% HP, +15% Giáp/Kháng & Kháng CC, giải Đan Độc siêu nhanh.',
    cons: '+22% Tu Vi cần để lên tầng, +15% sát thương Lôi Kiếp.',
  },

  // === 0.50% THÁNH / ĐẠO BẬC ===
  {
    id: 'hoang_co_thanh_the', name: 'Hoang Cổ Thánh Thể', tier: 'saint', prob: 0.0030, cumProb: 0.9960,
    hpPct: 0.25, mpPct: 0.14, physPct: 0.22, magicPct: 0.14, defPct: 0.18,
    spiritSense: 20, daoHeart: 18, critResist: 16, tenacity: 20,
    expCostMultiplier: 1.25, tribulationDmgMultiplier: 1.20, chaosInstability: false, detoxBonus: 3.5,
    pros: '+25% HP, +22% SM Vật Lý, +18% Giáp/Kháng, +20% Kháng Khống Chế.',
    cons: '+25% Tu Vi cần để đột phá, +20% sát thương Lôi Kiếp!',
  },
  {
    id: 'tien_thien_dao_the', name: 'Tiên Thiên Đạo Thể', tier: 'saint', prob: 0.0020, cumProb: 0.9980,
    hpPct: 0.16, mpPct: 0.24, physPct: 0.14, magicPct: 0.22, defPct: 0.14,
    spiritSense: 28, daoHeart: 24, critResist: 14, tenacity: 18,
    expCostMultiplier: 1.25, tribulationDmgMultiplier: 1.20, chaosInstability: false, detoxBonus: 3.5,
    pros: '+24% MP, +22% SM Ma Pháp, +28 Thần Thức, +24 Tâm Cảnh.',
    cons: '+25% Tu Vi cần để đột phá, +20% sát thương Lôi Kiếp!',
  },

  // === 0.20% TỐI CAO ===
  {
    id: 'am_duong_dung_hop_the', name: 'Âm Dương Dung Hợp Thể', tier: 'supreme', prob: 0.0010, cumProb: 0.9990,
    hpPct: 0.22, mpPct: 0.22, physPct: 0.22, magicPct: 0.22, defPct: 0.16,
    spiritSense: 28, daoHeart: 20, critResist: 16, tenacity: 20,
    expCostMultiplier: 1.30, tribulationDmgMultiplier: 1.25, chaosInstability: true, detoxBonus: 3.0,
    pros: '+22% HP/MP/SM Vật Lý & Ma Pháp đồng đều, +28 Thần Thức.',
    cons: '+30% Tu Vi cần, +25% Lôi Kiếp; khi MP < 10% & Tâm Cảnh < 60 tiêu hao MP +25%!',
  },
  {
    id: 'hon_don_the', name: 'Hỗn Độn Thể', tier: 'supreme', prob: 0.0005, cumProb: 0.9995,
    hpPct: 0.28, mpPct: 0.26, physPct: 0.25, magicPct: 0.25, defPct: 0.20,
    spiritSense: 32, daoHeart: 24, critResist: 18, tenacity: 24,
    expCostMultiplier: 1.35, tribulationDmgMultiplier: 1.30, chaosInstability: false, detoxBonus: 4.5,
    pros: '+28% HP, +26% MP, +25% SM Vật Lý & Ma Pháp, +20% Giáp/Kháng, +32 Thần Thức.',
    cons: '+35% Tu Vi cần để lên tầng, Lôi Kiếp nặng thêm +30%!',
  },
  {
    id: 'hong_mong_tien_the', name: 'Hồng Mông Tiên Thể', tier: 'supreme', prob: 0.0005, cumProb: 1.0000,
    hpPct: 0.26, mpPct: 0.28, physPct: 0.24, magicPct: 0.27, defPct: 0.20,
    spiritSense: 35, daoHeart: 26, critResist: 18, tenacity: 24,
    expCostMultiplier: 1.35, tribulationDmgMultiplier: 1.30, chaosInstability: false, detoxBonus: 5.0,
    pros: '+28% MP, +27% SM Ma Pháp, +26% HP, +35 Thần Thức, +26 Tâm Cảnh.',
    cons: '+35% Tu Vi cần để lên tầng, Lôi Kiếp nặng thêm +30%!',
  },
]);

export const PHYSIQUE_BY_ID = Object.freeze(
  Object.fromEntries(PHYSIQUES.map((p) => [p.id, p]))
);

// ============================================================================
// SPIRIT ROOTS (LINH CĂN — Tách biệt 100% khỏi Thể Chất & Đan Điền!)
// ============================================================================
export const SPIRIT_ROOT_ELEMENTS = Object.freeze([
  { id: 'kim',   name: 'Kim Linh Căn',        label: 'Kim Linh Căn',        icon: '⚔️', isMutant: false, color: '#B8860B', cumProb: 0.152 },
  { id: 'moc',   name: 'Mộc Linh Căn',        label: 'Mộc Linh Căn',        icon: '🌿', isMutant: false, color: '#2E7D32', cumProb: 0.304 },
  { id: 'thuy',  name: 'Thủy Linh Căn',       label: 'Thủy Linh Căn',       icon: '💧', isMutant: false, color: '#0277BD', cumProb: 0.456 },
  { id: 'hoa',   name: 'Hỏa Linh Căn',        label: 'Hỏa Linh Căn',        icon: '🔥', isMutant: false, color: '#C62828', cumProb: 0.608 },
  { id: 'tho',   name: 'Thổ Linh Căn',        label: 'Thổ Linh Căn',        icon: '🪨', isMutant: false, color: '#795548', cumProb: 0.760 },
  { id: 'loi',   name: 'Dị Linh Căn · Lôi',   label: 'Dị Linh Căn · Lôi',   icon: '⚡', isMutant: true,  color: '#6A1B9A', cumProb: 0.840 },
  { id: 'bang',  name: 'Dị Linh Căn · Băng',  label: 'Dị Linh Căn · Băng',  icon: '❄️', isMutant: true,  color: '#00838F', cumProb: 0.920 },
  { id: 'phong', name: 'Dị Linh Căn · Phong', label: 'Dị Linh Căn · Phong', icon: '🌪️', isMutant: true,  color: '#00695C', cumProb: 1.000 },
]);

export const SPIRIT_ROOT_ELEMENT_BY_ID = Object.freeze(
  Object.fromEntries(SPIRIT_ROOT_ELEMENTS.map((e) => [e.id, e]))
);

export const SPIRIT_ROOT_GRADES = Object.freeze([
  { id: 'ngu_hanh_tap',   name: 'Ngũ Hành Tạp Linh Căn', label: 'Ngũ Hành Tạp Linh Căn', prob: 0.45, cumProb: 0.45, xpGainMult: 0.85, xpMult: 0.85, resonancePct: 5,  color: '#6D5B47' },
  { id: 'tu_linh',        name: 'Tứ Linh Căn',           label: 'Tứ Linh Căn',           prob: 0.28, cumProb: 0.73, xpGainMult: 0.95, xpMult: 0.95, resonancePct: 7,  color: '#2E7D32' },
  { id: 'tam_linh',       name: 'Tam Linh Căn',          label: 'Tam Linh Căn',          prob: 0.16, cumProb: 0.89, xpGainMult: 1.08, xpMult: 1.08, resonancePct: 10, color: '#1565C0' },
  { id: 'song_linh',      name: 'Song Linh Căn',         label: 'Song Linh Căn',         prob: 0.08, cumProb: 0.97, xpGainMult: 1.20, xpMult: 1.20, resonancePct: 12, color: '#6A1B9A' },
  { id: 'thien_linh_can', name: 'Thiên Linh Căn',        label: 'Thiên Linh Căn',        prob: 0.03, cumProb: 1.00, xpGainMult: 1.35, xpMult: 1.35, resonancePct: 15, color: '#B34700' },
]);

export const SPIRIT_ROOT_GRADE_BY_ID = Object.freeze(
  Object.fromEntries(SPIRIT_ROOT_GRADES.map((g) => [g.id, g]))
);

// ============================================================================
// DAN TIAN STAGES (ĐAN ĐIỀN — Tiến hóa tự động theo Đại Cảnh Giới 16×7)
// ============================================================================
export const DANTIAN_STAGES = Object.freeze([
  { id: 'so_khai_khi_hai',    name: 'Sơ Khai Khí Hải',     color: '#5C4B37', desc: 'Bể khí sơ mở ở Luyện Khí, chứa linh lực căn bản.',       minRealmIdx: 0,  maxRealmIdx: 0,  mpBonus: 0,   mpRegenBonus: 0.4, spiritPurity: 0,  detoxPerMin: 3.0 },
  { id: 'linh_hai',           name: 'Linh Hải',            color: '#0277BD', desc: 'Linh khí hóa dịch ở Trúc Cơ, tăng Nội Năng & độ tinh thuần.', minRealmIdx: 1,  maxRealmIdx: 1,  mpBonus: 45,  mpRegenBonus: 1.2, spiritPurity: 4,  detoxPerMin: 4.5 },
  { id: 'kim_dan_phu',        name: 'Kim Đan Phủ',         color: '#B8860B', desc: 'Ngưng tụ Kim Đan ở Kết Đan, thanh lọc Đan Độc mạnh.',     minRealmIdx: 2,  maxRealmIdx: 2,  mpBonus: 115, mpRegenBonus: 2.4, spiritPurity: 8,  detoxPerMin: 6.5 },
  { id: 'nguyen_anh_dai',     name: 'Nguyên Anh Đài',      color: '#6A1B9A', desc: 'Nguyên Anh tọa trấn Đan Điền, tăng mạnh uy lực pháp thuật.', minRealmIdx: 3,  maxRealmIdx: 4,  mpBonus: 220, mpRegenBonus: 4.0, spiritPurity: 13, detoxPerMin: 9.0 },
  { id: 'tu_phu_dong_thien',  name: 'Tử Phủ Động Thiên',   color: '#B34700', desc: 'Mở Động Thiên tự sinh linh khí, thanh lọc tạp chất nhanh.', minRealmIdx: 5,  maxRealmIdx: 8,  mpBonus: 360, mpRegenBonus: 6.2, spiritPurity: 19, detoxPerMin: 12.5 },
  { id: 'hon_nguyen_tien_hai',name: 'Hỗn Nguyên Tiên Hải', color: '#991B1B', desc: 'Tiên Hải vô biên từ Ngụy Tiên đến Đạo Tổ (+25% tinh thuần).', minRealmIdx: 9,  maxRealmIdx: 15, mpBonus: 520, mpRegenBonus: 9.5, spiritPurity: 25, detoxPerMin: 18.0 },
]);

export function getDantianStageForLevel(lv = 1) {
  const safeLv = Math.max(1, Math.min(112, Math.floor(Number(lv) || 1)));
  const rIdx = Math.floor((safeLv - 1) / 7);
  for (const st of DANTIAN_STAGES) {
    if (rIdx >= st.minRealmIdx && rIdx <= st.maxRealmIdx) return st;
  }
  return DANTIAN_STAGES[DANTIAN_STAGES.length - 1];
}

export function getPhysiqueDef(id) {
  return (id && PHYSIQUE_BY_ID[id]) || PHYSIQUE_BY_ID.pham_the;
}

export function getSpiritRootElementDef(id) {
  return (id && SPIRIT_ROOT_ELEMENT_BY_ID[id]) || SPIRIT_ROOT_ELEMENT_BY_ID.kim;
}

export function getSpiritRootGradeDef(id) {
  return (id && SPIRIT_ROOT_GRADE_BY_ID[id]) || SPIRIT_ROOT_GRADE_BY_ID.ngu_hanh_tap;
}

/**
 * Single-draw cumulative probability roll for Innate Physique (EXACT 90.00% / 10.00% table).
 * Matches PostgreSQL `rpc_roll_or_get_innate_talent` byte-for-byte!
 */
export function rollInnatePhysiqueLocal(rng = Math.random) {
  const r = rng();
  for (let i = 0; i < PHYSIQUES.length; i++) {
    if (r < PHYSIQUES[i].cumProb) return PHYSIQUES[i];
  }
  return PHYSIQUES[PHYSIQUES.length - 1];
}

export function rollSpiritRootLocal(rng = Math.random) {
  const gRoll = rng();
  let grade = SPIRIT_ROOT_GRADES[SPIRIT_ROOT_GRADES.length - 1];
  for (let i = 0; i < SPIRIT_ROOT_GRADES.length; i++) {
    if (gRoll < SPIRIT_ROOT_GRADES[i].cumProb) { grade = SPIRIT_ROOT_GRADES[i]; break; }
  }
  const eRoll = rng();
  let element = SPIRIT_ROOT_ELEMENTS[SPIRIT_ROOT_ELEMENTS.length - 1];
  for (let i = 0; i < SPIRIT_ROOT_ELEMENTS.length; i++) {
    if (eRoll < SPIRIT_ROOT_ELEMENTS[i].cumProb) { element = SPIRIT_ROOT_ELEMENTS[i]; break; }
  }
  return { element, grade };
}

export function rollInnateTalentLocal(rng = Math.random) {
  const ph = rollInnatePhysiqueLocal(rng);
  const sr = rollSpiritRootLocal(rng);
  return {
    physiqueId: ph.id,
    physiqueTier: ph.tier,
    spiritRootElement: sr.element.id,
    spiritRootGrade: sr.grade.id,
    source: 'local_guest',
    rolledAt: new Date().toISOString(),
  };
}

export function resolvePlayerInnateTalent(P) {
  const raw = P && P.innateTalent && typeof P.innateTalent === 'object' ? P.innateTalent : null;
  const basePhys = getPhysiqueDef(raw?.physiqueId || raw?.physique_id || 'pham_the');
  const physique = {
    ...basePhys,
    category: basePhys.tier === 'common' ? 'common' : 'rare',
    probabilityPct: +(basePhys.prob * 100).toFixed(2),
    lore: basePhys.pros,
  };
  const rootElement = getSpiritRootElementDef(raw?.spiritRootElement || raw?.spirit_root_element || 'kim');
  const rootGrade = getSpiritRootGradeDef(raw?.spiritRootGrade || raw?.spirit_root_grade || 'ngu_hanh_tap');
  const tierMeta = PHYSIQUE_TIERS[physique.tier] || PHYSIQUE_TIERS.common;
  const dantian = getDantianStageForLevel(P?.lv || 1);
  return {
    physique,
    tierMeta,
    physiqueTier: tierMeta,
    rootElement,
    rootGrade,
    spiritRoot: { element: rootElement, grade: rootGrade },
    dantian,
    dantianStage: dantian,
    synced: Boolean(raw && (raw.source === 'server' || raw.rolledAt || raw.rolled_at)),
    pendingSync: Boolean(P?.innateTalentPendingSync),
  };
}

/**
 * Real-time Pill Toxicity (Đan Độc 0..100%) cleansing using persisted timestamp `pillToxicityUpdatedAt`
 * (Lock #5: works accurately even across offline sessions!).
 */
export function syncPillToxicityDetox(P, nowMs = Date.now()) {
  if (!P || typeof P !== 'object') return 0;
  const cur = Math.max(0, Math.min(100, Number(P.pillToxicity) || 0));
  const lastTs = Number(P.pillToxicityUpdatedAt);
  if (!Number.isFinite(lastTs) || lastTs <= 0 || lastTs >= nowMs) {
    P.pillToxicity = cur;
    P.pillToxicityUpdatedAt = nowMs;
    return cur;
  }
  const elapsedMin = Math.max(0, (nowMs - lastTs) / 60_000);
  const { physique, dantian } = resolvePlayerInnateTalent(P);
  const detoxPerMin = (dantian.detoxPerMin || 3.0) + (physique.detoxBonus || 0);
  const next = Math.max(0, Math.round((cur - elapsedMin * detoxPerMin) * 10) / 10);
  P.pillToxicity = next;
  P.pillToxicityUpdatedAt = nowMs;
  return next;
}

/**
 * Applies Pill Toxicity when consuming a Tu Vi pill:
 *   - Effectiveness smoothly drops from 100% (at 0% toxicity) down to 40% (at 100% toxicity)!
 *   - Prevents spamming Tu Vi pills to skip realms.
 */
export function applyPillToxicityOnConsume(P, baseGainOrAdd = 16, addAmount = undefined, nowMs = Date.now()) {
  const hasBaseGain = typeof addAmount === 'number' && Number.isFinite(addAmount);
  const baseGain = hasBaseGain ? Math.max(1, Number(baseGainOrAdd) || 40) : 100;
  const addTox = hasBaseGain ? Math.max(1, Number(addAmount) || 12) : Math.max(1, Number(baseGainOrAdd) || 16);
  if (!P || typeof P !== 'object') {
    return { effectiveGain: baseGain, efficiency: 1.0, efficiencyMult: 1.0, pillToxicity: 0, toxicityBefore: 0, toxicityAfter: 0 };
  }
  const before = syncPillToxicityDetox(P, nowMs);
  const efficiencyMult = Math.max(0.40, Math.min(1.0, 1.0 - (before / 100) * 0.60));
  const after = Math.min(100, Math.round((before + addTox) * 10) / 10);
  P.pillToxicity = after;
  P.pillToxicityUpdatedAt = nowMs;
  const effectiveGain = Math.max(1, Math.round(baseGain * efficiencyMult));
  return {
    effectiveGain,
    efficiency: efficiencyMult,
    efficiencyMult,
    pillToxicity: after,
    toxicityBefore: before,
    toxicityAfter: after,
  };
}

/**
 * Computes additive stat bonuses from Innate Physique + Spirit Root + Dan Tian
 * to satisfy `base + fromRealmAndStats + fromInnateAndDantian + fromEquipAndSet === total`!
 */
export function computeInnateAndDantianBonuses(P, optsOrBaseHp = {}, maybeBaseMp = null) {
  const opts = (optsOrBaseHp && typeof optsOrBaseHp === 'object')
    ? optsOrBaseHp
    : { baseHp: Number(optsOrBaseHp) || 200, baseMp: Number(maybeBaseMp) || 100 };
  const baseHp = Number(opts.baseHp) || 200;
  const baseMp = Number(opts.baseMp) || 100;
  const basePhys = Number(opts.basePhys) || 20;
  const baseMagic = Number(opts.baseMagic) || 20;
  const basePDef = Number(opts.basePDef) || 12;
  const baseMDef = Number(opts.baseMDef) || 12;

  const lv = Math.max(1, Math.min(112, Math.floor(Number(P?.lv) || 1)));
  const rIdx = Math.floor((lv - 1) / 7);
  const { physique, tierMeta, rootElement, rootGrade, dantian } = resolvePlayerInnateTalent(P);
  const men = Number(P?.attrs?.men) || 5;
  const con = Number(P?.attrs?.con) || 5;

  const hp = Math.round(baseHp * (physique.hpPct || 0));
  const mp = Math.round(baseMp * (physique.mpPct || 0)) + (dantian.mpBonus || 0);
  const physicalPower = Math.round(basePhys * (physique.physPct || 0));
  const magicPower = Math.round(baseMagic * (physique.magicPct || 0));
  const physicalDef = Math.round(basePDef * (physique.defPct || 0));
  const magicDef = Math.round(baseMDef * (physique.defPct || 0));

  // 5 Additional Cultivation Stats:
  const spiritSense = Math.round(12 + lv * 1.15 + rIdx * 4 + (men - 5) * 0.8 + (physique.spiritSense || 0));
  const daoHeart = Math.min(200, Math.round(15 + rIdx * 6 + (Number(P?.daoHeartBonus) || 0) + (physique.daoHeart || 0)));
  const critResist = Math.min(55, Math.round(4 + rIdx * 1.6 + Math.floor(con * 0.12) + (physique.critResist || 0)));
  const tenacity = Math.min(50, Math.round(4 + rIdx * 1.5 + Math.floor(con * 0.10) + (physique.tenacity || 0)));
  const spiritPurity = dantian.spiritPurity || 0;
  const pillToxicity = syncPillToxicityDetox(P);

  return {
    physique,
    tierMeta,
    physiqueTier: tierMeta,
    rootElement,
    rootGrade,
    dantian,
    dantianStage: dantian,
    hp,
    mp,
    hpFlat: hp,
    mpFlat: mp,
    physPct: physique.physPct || 0,
    magicPct: physique.magicPct || 0,
    physDefPct: physique.defPct || 0,
    magicDefPct: physique.defPct || 0,
    physicalPower,
    magicPower,
    physicalDef,
    magicDef,
    mpRegenBonus: dantian.mpRegenBonus || 0,
    spiritSense,
    accuracyBonus: Math.min(35, Math.round(spiritSense * 0.22 * 10) / 10),
    daoHeart,
    daoHeartTribReduction: Math.min(0.18, daoHeart * 0.0012),
    critResist,
    tenacity,
    spiritPurity,
    pillToxicity,
    expCostMultiplier: physique.expCostMultiplier || 1.0,
    tribulationDmgMultiplier: physique.tribulationDmgMultiplier || 1.0,
    chaosInstability: Boolean(physique.chaosInstability),
    xpGainMult: rootGrade.xpGainMult || 1.0,
    elementalResonancePct: rootGrade.resonancePct || 5,
    detoxPerMin: (dantian.detoxPerMin || 3.0) + (physique.detoxBonus || 0),
  };
}
