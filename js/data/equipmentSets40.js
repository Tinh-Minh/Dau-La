// ============================================================================
// 40 UNIQUE XIANXIA EQUIPMENT SETS (`SET_01` -> `SET_40`) + MIX-AND-MATCH ENGINE
//
// 10 distinct build archetypes × 4 progressive sets each (Lv.10 -> Lv.112, B1 -> B5).
// ZERO duplicate names, ZERO duplicate stat recipes, ZERO forced full-set lock!
// Canonical Naming Law:
//   EVERY piece of set `setId` follows STRICTLY:
//     `${SET_SLOT_PREFIXES[slot]} ${setDef.name}`
//   e.g. `Áo Giáp Huyết Lang`, `Quần Huyết Lang`, `Vũ Khí Huyết Lang`, `Nhẫn Huyết Lang`.
// Mix-and-Match Rules:
//   - Equip ANY 2 pieces of a set  -> activates its `(2/2)` bonus immediately!
//   - Equip ANY 4 pieces of a set  -> activates its `(4/4)` bonus in addition!
//   - Multiple sets stack simultaneously (2+2+2, 4+2, etc.).
// ============================================================================

export const SET_ARCHETYPE_GROUPS = Object.freeze([
  { id: 'blood_phys', name: 'Huyết Sát · Hút Sinh Mệnh Vật Lý', color: '#B3261E' },
  { id: 'mana_spring', name: 'Pháp Tuyền · Hút Nội Năng & Ma Pháp', color: '#1565C0' },
  { id: 'blood_magic', name: 'Huyết Pháp · Hút Sinh Mệnh Ma Pháp & Hồi Phục', color: '#8E24AA' },
  { id: 'diamond_armor', name: 'Kim Cương · Thuần Giáp & Phản Đòn', color: '#8D5B00' },
  { id: 'turtle_mres', name: 'Huyền Vũ · Kháng Phép & Hộ Thể Khiên', color: '#00695C' },
  { id: 'godslayer_crit', name: 'Thần Sát · Chí Mạng Vật Lý & Xuyên Giáp', color: '#C62828' },
  { id: 'thunder_mcrit', name: 'Thiên Lôi · Chí Mạng Ma Pháp & Xuyên Kháng', color: '#5E35B1' },
  { id: 'wind_dragon', name: 'Du Long · Tốc Đánh, Thân Pháp & Né Tránh', color: '#0277BD' },
  { id: 'longevity_vital', name: 'Trường Sinh · Siêu Sinh Mệnh, Nội Năng & Hồi Chiêu', color: '#2E7D32' },
  { id: 'chaos_hybrid', name: 'Hỗn Độn · Chiến Pháp Đa Dụng & Khắc Chế', color: '#6A1B9A' },
]);

export const SET_SLOT_PREFIXES = Object.freeze({
  weapon: 'Vũ Khí',
  helm: 'Mũ',
  armor: 'Áo Giáp',
  pants: 'Quần',
  boots: 'Giày',
  bracer: 'Hộ Uyển',
  belt: 'Thắt Lưng',
  necklace: 'Dây Chuyền',
  ring: 'Nhẫn',
  pendant: 'Ngọc Bội',
  talisman: 'Pháp Bảo',
  soulbone: 'Hồn Cốt',
});

const DEFAULT_SET_SLOTS = [
  'weapon', 'helm', 'armor', 'pants',
  'boots', 'bracer', 'belt', 'necklace',
  'ring', 'pendant', 'talisman', 'soulbone',
];

// Raw compact definition of all 40 unique sets (10 groups × 4 tiers: B1..B5, Lv.10..112)
const RAW_40_SETS = [
  // === GROUP 1 (4 sets) — Huyết Sát / Hút Sinh Mệnh Vật Lý ===
  {
    id: 'SET_01', group: 'blood_phys', name: 'Huyết Lang', tier: 1, bracket: 'B1', minLv: 10, powerAlign: 'physical', weaponType: 'blade',
    pieceStats: { physicalPower: 14, hp: 55, lifeSteal: 1.5, attackSpeed: 0.03 },
    bonus2: { label: '+4% Hút Sinh Mệnh · +24 Sức Mạnh Vật Lý', stats: { lifeSteal: 4, physicalPower: 24 } },
    bonus4: { label: '+5% Hút Sinh Mệnh · +8% Tốc Đánh · +160 Sinh Mệnh', stats: { lifeSteal: 5, attackSpeed: 0.08, hp: 160 } },
  },
  {
    id: 'SET_02', group: 'blood_phys', name: 'Sát Huyết Ma', tier: 2, bracket: 'B2', minLv: 30, powerAlign: 'physical', weaponType: 'blade',
    pieceStats: { physicalPower: 28, hp: 115, lifeSteal: 2.0, attackSpeed: 0.04 },
    bonus2: { label: '+6% Hút Sinh Mệnh · +48 Sức Mạnh Vật Lý', stats: { lifeSteal: 6, physicalPower: 48 } },
    bonus4: { label: '+7% Hút Sinh Mệnh · +12% Tốc Đánh · +340 Sinh Mệnh', stats: { lifeSteal: 7, attackSpeed: 0.12, hp: 340 } },
  },
  {
    id: 'SET_03', group: 'blood_phys', name: 'Huyết Hải Tu La', tier: 3, bracket: 'B3', minLv: 55, powerAlign: 'physical', weaponType: 'sword',
    pieceStats: { physicalPower: 48, hp: 210, lifeSteal: 2.8, attackSpeed: 0.05 },
    bonus2: { label: '+8% Hút Sinh Mệnh · +86 Sức Mạnh Vật Lý', stats: { lifeSteal: 8, physicalPower: 86 } },
    bonus4: { label: '+9% Hút Sinh Mệnh · +15% Tốc Đánh · +620 Sinh Mệnh', stats: { lifeSteal: 9, attackSpeed: 0.15, hp: 620 } },
  },
  {
    id: 'SET_04', group: 'blood_phys', name: 'Thái Cổ Huyết Đế', tier: 5, bracket: 'B5', minLv: 95, powerAlign: 'physical', weaponType: 'blade',
    pieceStats: { physicalPower: 82, hp: 380, lifeSteal: 3.5, attackSpeed: 0.07 },
    bonus2: { label: '+12% Hút Sinh Mệnh · +150 Sức Mạnh Vật Lý', stats: { lifeSteal: 12, physicalPower: 150 } },
    bonus4: { label: '+12% Hút Sinh Mệnh · +20% Tốc Đánh · +1150 Sinh Mệnh', stats: { lifeSteal: 12, attackSpeed: 0.20, hp: 1150 } },
  },

  // === GROUP 2 (4 sets) — Pháp Tuyền / Hút Nội Năng & Ma Pháp ===
  {
    id: 'SET_05', group: 'mana_spring', name: 'Thanh Tuyền', tier: 1, bracket: 'B1', minLv: 12, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 15, mp: 45, manaSteal: 1.2, cdr: 2 },
    bonus2: { label: '+3% Hút Nội Năng · +26 Sức Mạnh Ma Pháp', stats: { manaSteal: 3, magicPower: 26 } },
    bonus4: { label: '+4% Hút Nội Năng · +8% Giảm Hồi Chiêu · +150 Nội Năng', stats: { manaSteal: 4, cdr: 8, mp: 150 } },
  },
  {
    id: 'SET_06', group: 'mana_spring', name: 'Linh Hải Pháp', tier: 2, bracket: 'B2', minLv: 34, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 30, mp: 95, manaSteal: 1.8, cdr: 3 },
    bonus2: { label: '+5% Hút Nội Năng · +54 Sức Mạnh Ma Pháp', stats: { manaSteal: 5, magicPower: 54 } },
    bonus4: { label: '+6% Hút Nội Năng · +11% Giảm Hồi Chiêu · +320 Nội Năng', stats: { manaSteal: 6, cdr: 11, mp: 320 } },
  },
  {
    id: 'SET_07', group: 'mana_spring', name: 'Thái Hư Linh Tuyền', tier: 4, bracket: 'B4', minLv: 68, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 56, mp: 185, manaSteal: 2.5, cdr: 4 },
    bonus2: { label: '+7% Hút Nội Năng · +102 Sức Mạnh Ma Pháp', stats: { manaSteal: 7, magicPower: 102 } },
    bonus4: { label: '+8% Hút Nội Năng · +14% Giảm Hồi Chiêu · +580 Nội Năng', stats: { manaSteal: 8, cdr: 14, mp: 580 } },
  },
  {
    id: 'SET_08', group: 'mana_spring', name: 'Hồng Mông Pháp Nguyên', tier: 5, bracket: 'B5', minLv: 102, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 86, mp: 310, manaSteal: 3.2, cdr: 5 },
    bonus2: { label: '+10% Hút Nội Năng · +162 Sức Mạnh Ma Pháp', stats: { manaSteal: 10, magicPower: 162 } },
    bonus4: { label: '+10% Hút Nội Năng · +18% Giảm Hồi Chiêu · +980 Nội Năng', stats: { manaSteal: 10, cdr: 18, mp: 980 } },
  },

  // === GROUP 3 (4 sets) — Huyết Pháp / Hút Sinh Mệnh Ma Pháp + Hồi Phục ===
  {
    id: 'SET_09', group: 'blood_magic', name: 'Huyết Liên', tier: 1, bracket: 'B1', minLv: 14, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 14, magicDef: 6, lifeSteal: 1.5, hpRegen: 4 },
    bonus2: { label: '+4% Hút Sinh Mệnh · +25 Sức Mạnh Ma Pháp', stats: { lifeSteal: 4, magicPower: 25 } },
    bonus4: { label: '+5% Hút Sinh Mệnh · +14 Hồi Sinh Mệnh/giây · +24 Kháng Phép', stats: { lifeSteal: 5, hpRegen: 14, magicDef: 24 } },
  },
  {
    id: 'SET_10', group: 'blood_magic', name: 'Phệ Hồn Huyết Pháp', tier: 2, bracket: 'B2', minLv: 38, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 31, magicDef: 13, lifeSteal: 2.0, hpRegen: 9 },
    bonus2: { label: '+6% Hút Sinh Mệnh · +56 Sức Mạnh Ma Pháp', stats: { lifeSteal: 6, magicPower: 56 } },
    bonus4: { label: '+6% Hút Sinh Mệnh · +26 Hồi Sinh Mệnh/giây · +52 Kháng Phép', stats: { lifeSteal: 6, hpRegen: 26, magicDef: 52 } },
  },
  {
    id: 'SET_11', group: 'blood_magic', name: 'U Minh Huyết Chú', tier: 3, bracket: 'B3', minLv: 64, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 52, magicDef: 22, lifeSteal: 2.5, hpRegen: 16 },
    bonus2: { label: '+8% Hút Sinh Mệnh · +94 Sức Mạnh Ma Pháp', stats: { lifeSteal: 8, magicPower: 94 } },
    bonus4: { label: '+8% Hút Sinh Mệnh · +44 Hồi Sinh Mệnh/giây · +88 Kháng Phép', stats: { lifeSteal: 8, hpRegen: 44, magicDef: 88 } },
  },
  {
    id: 'SET_12', group: 'blood_magic', name: 'Cửu U Huyết Thánh', tier: 5, bracket: 'B5', minLv: 105, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 84, magicDef: 36, lifeSteal: 3.2, hpRegen: 28 },
    bonus2: { label: '+10% Hút Sinh Mệnh · +158 Sức Mạnh Ma Pháp', stats: { lifeSteal: 10, magicPower: 158 } },
    bonus4: { label: '+10% Hút Sinh Mệnh · +72 Hồi Sinh Mệnh/giây · +145 Kháng Phép', stats: { lifeSteal: 10, hpRegen: 72, magicDef: 145 } },
  },

  // === GROUP 4 (4 sets) — Kim Cương / Thuần Giáp & Phản Đòn ===
  {
    id: 'SET_13', group: 'diamond_armor', name: 'Huyền Thiết Hộ Thân', tier: 1, bracket: 'B1', minLv: 10, powerAlign: 'physical', weaponType: 'fist',
    pieceStats: { physicalDef: 10, hp: 75, reflectPct: 2, dmgReduction: 1.5 },
    bonus2: { label: '+28 Giáp Vật Lý · +180 Sinh Mệnh', stats: { physicalDef: 28, hp: 180 } },
    bonus4: { label: '+8% Phản Sát Thương · +6% Giảm Sát Thương Nhận · +42 Giáp Vật Lý', stats: { reflectPct: 8, dmgReduction: 6, physicalDef: 42 } },
  },
  {
    id: 'SET_14', group: 'diamond_armor', name: 'Kim Cương Bất Hoại', tier: 2, bracket: 'B2', minLv: 36, powerAlign: 'physical', weaponType: 'fist',
    pieceStats: { physicalDef: 22, hp: 160, reflectPct: 3, dmgReduction: 2.5 },
    bonus2: { label: '+62 Giáp Vật Lý · +390 Sinh Mệnh', stats: { physicalDef: 62, hp: 390 } },
    bonus4: { label: '+12% Phản Sát Thương · +9% Giảm Sát Thương Nhận · +90 Giáp Vật Lý', stats: { reflectPct: 12, dmgReduction: 9, physicalDef: 90 } },
  },
  {
    id: 'SET_15', group: 'diamond_armor', name: 'Bàn Cổ Chiến Giáp', tier: 4, bracket: 'B4', minLv: 72, powerAlign: 'physical', weaponType: 'spear',
    pieceStats: { physicalDef: 42, hp: 310, reflectPct: 4.5, dmgReduction: 3.5 },
    bonus2: { label: '+118 Giáp Vật Lý · +760 Sinh Mệnh', stats: { physicalDef: 118, hp: 760 } },
    bonus4: { label: '+16% Phản Sát Thương · +12% Giảm Sát Thương Nhận · +165 Giáp Vật Lý', stats: { reflectPct: 16, dmgReduction: 12, physicalDef: 165 } },
  },
  {
    id: 'SET_16', group: 'diamond_armor', name: 'Thiên Cương Thần Khải', tier: 5, bracket: 'B5', minLv: 110, powerAlign: 'physical', weaponType: 'blade',
    pieceStats: { physicalDef: 68, hp: 520, reflectPct: 6, dmgReduction: 4.5 },
    bonus2: { label: '+190 Giáp Vật Lý · +1300 Sinh Mệnh', stats: { physicalDef: 190, hp: 1300 } },
    bonus4: { label: '+22% Phản Sát Thương · +16% Giảm Sát Thương Nhận · +260 Giáp Vật Lý', stats: { reflectPct: 22, dmgReduction: 16, physicalDef: 260 } },
  },

  // === GROUP 5 (4 sets) — Huyền Vũ / Kháng Phép & Hộ Thể Khiên ===
  {
    id: 'SET_17', group: 'turtle_mres', name: 'Băng Tâm Hộ Pháp', tier: 1, bracket: 'B1', minLv: 15, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicDef: 11, physicalDef: 5, hp: 65, guard: 35 },
    bonus2: { label: '+30 Kháng Phép · +160 Sinh Mệnh', stats: { magicDef: 30, hp: 160 } },
    bonus4: { label: '+160 Khiên Cương Khí · +48 Kháng Phép · +24 Giáp Vật Lý', stats: { guard: 160, magicDef: 48, physicalDef: 24 } },
  },
  {
    id: 'SET_18', group: 'turtle_mres', name: 'Huyền Vũ Trấn Pháp', tier: 2, bracket: 'B2', minLv: 40, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicDef: 24, physicalDef: 12, hp: 155, guard: 80 },
    bonus2: { label: '+68 Kháng Phép · +360 Sinh Mệnh', stats: { magicDef: 68, hp: 360 } },
    bonus4: { label: '+360 Khiên Cương Khí · +105 Kháng Phép · +54 Giáp Vật Lý', stats: { guard: 360, magicDef: 105, physicalDef: 54 } },
  },
  {
    id: 'SET_19', group: 'turtle_mres', name: 'Cửu Thiên Pháp Thuẫn', tier: 4, bracket: 'B4', minLv: 76, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicDef: 45, physicalDef: 24, hp: 295, guard: 150 },
    bonus2: { label: '+125 Kháng Phép · +720 Sinh Mệnh', stats: { magicDef: 125, hp: 720 } },
    bonus4: { label: '+680 Khiên Cương Khí · +185 Kháng Phép · +96 Giáp Vật Lý', stats: { guard: 680, magicDef: 185, physicalDef: 96 } },
  },
  {
    id: 'SET_20', group: 'turtle_mres', name: 'Thái Âm Bất Diệt', tier: 5, bracket: 'B5', minLv: 112, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicDef: 72, physicalDef: 38, hp: 480, guard: 240 },
    bonus2: { label: '+205 Kháng Phép · +1220 Sinh Mệnh', stats: { magicDef: 205, hp: 1220 } },
    bonus4: { label: '+1120 Khiên Cương Khí · +290 Kháng Phép · +155 Giáp Vật Lý', stats: { guard: 1120, magicDef: 290, physicalDef: 155 } },
  },

  // === GROUP 6 (4 sets) — Thần Sát / Chí Mạng Vật Lý & Xuyên Giáp ===
  {
    id: 'SET_21', group: 'godslayer_crit', name: 'Liệt Phong Trảm Ảnh', tier: 1, bracket: 'B1', minLv: 16, powerAlign: 'physical', weaponType: 'sword',
    pieceStats: { physicalPower: 16, crit: 2.5, critDmg: 8, armorPen: 3 },
    bonus2: { label: '+6% Tỉ Lệ Chí Mạng · +20% Sát Thương Chí Mạng · +22 Sức Mạnh Vật Lý', stats: { crit: 6, critDmg: 20, physicalPower: 22 } },
    bonus4: { label: '+8% Tỉ Lệ Chí Mạng · +25% Sát Thương Chí Mạng · +12% Xuyên Giáp', stats: { crit: 8, critDmg: 25, armorPen: 12 } },
  },
  {
    id: 'SET_22', group: 'godslayer_crit', name: 'Phá Quân Thần Sát', tier: 2, bracket: 'B2', minLv: 42, powerAlign: 'physical', weaponType: 'spear',
    pieceStats: { physicalPower: 34, crit: 3.5, critDmg: 12, armorPen: 5 },
    bonus2: { label: '+10% Tỉ Lệ Chí Mạng · +30% Sát Thương Chí Mạng · +50 Sức Mạnh Vật Lý', stats: { crit: 10, critDmg: 30, physicalPower: 50 } },
    bonus4: { label: '+11% Tỉ Lệ Chí Mạng · +38% Sát Thương Chí Mạng · +18% Xuyên Giáp', stats: { crit: 11, critDmg: 38, armorPen: 18 } },
  },
  {
    id: 'SET_23', group: 'godslayer_crit', name: 'Tru Tiên Kiếm Ý', tier: 4, bracket: 'B4', minLv: 78, powerAlign: 'physical', weaponType: 'sword',
    pieceStats: { physicalPower: 62, crit: 4.8, critDmg: 18, armorPen: 7 },
    bonus2: { label: '+14% Tỉ Lệ Chí Mạng · +42% Sát Thương Chí Mạng · +98 Sức Mạnh Vật Lý', stats: { crit: 14, critDmg: 42, physicalPower: 98 } },
    bonus4: { label: '+15% Tỉ Lệ Chí Mạng · +52% Sát Thương Chí Mạng · +24% Xuyên Giáp', stats: { crit: 15, critDmg: 52, armorPen: 24 } },
  },
  {
    id: 'SET_24', group: 'godslayer_crit', name: 'Vô Thượng Sát Thần', tier: 5, bracket: 'B5', minLv: 104, powerAlign: 'physical', weaponType: 'bow_dart',
    pieceStats: { physicalPower: 94, crit: 6.0, critDmg: 24, armorPen: 9 },
    bonus2: { label: '+18% Tỉ Lệ Chí Mạng · +55% Sát Thương Chí Mạng · +168 Sức Mạnh Vật Lý', stats: { crit: 18, critDmg: 55, physicalPower: 168 } },
    bonus4: { label: '+18% Tỉ Lệ Chí Mạng · +65% Sát Thương Chí Mạng · +30% Xuyên Giáp', stats: { crit: 18, critDmg: 65, armorPen: 30 } },
  },

  // === GROUP 7 (4 sets) — Thiên Lôi / Chí Mạng Ma Pháp & Xuyên Kháng ===
  {
    id: 'SET_25', group: 'thunder_mcrit', name: 'Tử Điện Pháp Ấn', tier: 1, bracket: 'B1', minLv: 18, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 17, crit: 2.5, critDmg: 8, magicPen: 3 },
    bonus2: { label: '+6% Tỉ Lệ Chí Mạng · +20% Sát Thương Chí Mạng · +24 Sức Mạnh Ma Pháp', stats: { crit: 6, critDmg: 20, magicPower: 24 } },
    bonus4: { label: '+8% Tỉ Lệ Chí Mạng · +26% Sát Thương Chí Mạng · +12% Xuyên Kháng', stats: { crit: 8, critDmg: 26, magicPen: 12 } },
  },
  {
    id: 'SET_26', group: 'thunder_mcrit', name: 'Cửu Tiêu Lôi Phạt', tier: 2, bracket: 'B2', minLv: 44, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 35, crit: 3.5, critDmg: 12, magicPen: 5 },
    bonus2: { label: '+10% Tỉ Lệ Chí Mạng · +32% Sát Thương Chí Mạng · +54 Sức Mạnh Ma Pháp', stats: { crit: 10, critDmg: 32, magicPower: 54 } },
    bonus4: { label: '+11% Tỉ Lệ Chí Mạng · +40% Sát Thương Chí Mạng · +18% Xuyên Kháng', stats: { crit: 11, critDmg: 40, magicPen: 18 } },
  },
  {
    id: 'SET_27', group: 'thunder_mcrit', name: 'Thiên Kiếp Thần Lôi', tier: 4, bracket: 'B4', minLv: 82, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 64, crit: 4.8, critDmg: 18, magicPen: 7 },
    bonus2: { label: '+14% Tỉ Lệ Chí Mạng · +44% Sát Thương Chí Mạng · +104 Sức Mạnh Ma Pháp', stats: { crit: 14, critDmg: 44, magicPower: 104 } },
    bonus4: { label: '+15% Tỉ Lệ Chí Mạng · +54% Sát Thương Chí Mạng · +25% Xuyên Kháng', stats: { crit: 15, critDmg: 54, magicPen: 25 } },
  },
  {
    id: 'SET_28', group: 'thunder_mcrit', name: 'Hỗn Nguyên Lôi Đế', tier: 5, bracket: 'B5', minLv: 108, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 96, crit: 6.0, critDmg: 24, magicPen: 9 },
    bonus2: { label: '+18% Tỉ Lệ Chí Mạng · +55% Sát Thương Chí Mạng · +172 Sức Mạnh Ma Pháp', stats: { crit: 18, critDmg: 55, magicPower: 172 } },
    bonus4: { label: '+18% Tỉ Lệ Chí Mạng · +68% Sát Thương Chí Mạng · +32% Xuyên Kháng', stats: { crit: 18, critDmg: 68, magicPen: 32 } },
  },

  // === GROUP 8 (4 sets) — Du Long / Tốc Đánh, Thân Pháp & Né Tránh ===
  {
    id: 'SET_29', group: 'wind_dragon', name: 'Khinh Phong Vũ Y', tier: 1, bracket: 'B1', minLv: 14, powerAlign: 'physical', weaponType: 'bow_dart',
    pieceStats: { physicalPower: 12, spd: 8, dodge: 2.0, attackSpeed: 0.05 },
    bonus2: { label: '+10% Tốc Đánh · +18 Tốc Chạy · +4% Né Tránh', stats: { attackSpeed: 0.10, spd: 18, dodge: 4 } },
    bonus4: { label: '+14% Tốc Đánh · +7% Né Tránh · +42 Sức Mạnh Vật Lý', stats: { attackSpeed: 0.14, dodge: 7, physicalPower: 42 } },
  },
  {
    id: 'SET_30', group: 'wind_dragon', name: 'Du Long Thân Ảnh', tier: 2, bracket: 'B2', minLv: 38, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 26, spd: 12, dodge: 3.0, attackSpeed: 0.06 },
    bonus2: { label: '+13% Tốc Đánh · +24 Tốc Chạy · +6% Né Tránh', stats: { attackSpeed: 0.13, spd: 24, dodge: 6 } },
    bonus4: { label: '+18% Tốc Đánh · +9% Né Tránh · +76 Sức Mạnh Ma Pháp', stats: { attackSpeed: 0.18, dodge: 9, magicPower: 76 } },
  },
  {
    id: 'SET_31', group: 'wind_dragon', name: 'Lăng Ba Tiên Đạo', tier: 3, bracket: 'B3', minLv: 66, powerAlign: 'physical', weaponType: 'sword',
    pieceStats: { physicalPower: 46, spd: 16, dodge: 4.0, attackSpeed: 0.08 },
    bonus2: { label: '+16% Tốc Đánh · +32 Tốc Chạy · +8% Né Tránh', stats: { attackSpeed: 0.16, spd: 32, dodge: 8 } },
    bonus4: { label: '+22% Tốc Đánh · +12% Né Tránh · +128 Sức Mạnh Vật Lý', stats: { attackSpeed: 0.22, dodge: 12, physicalPower: 128 } },
  },
  {
    id: 'SET_32', group: 'wind_dragon', name: 'Tiêu Dao Cửu Thiên', tier: 5, bracket: 'B5', minLv: 108, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 78, spd: 22, dodge: 5.0, attackSpeed: 0.10 },
    bonus2: { label: '+20% Tốc Đánh · +42 Tốc Chạy · +10% Né Tránh', stats: { attackSpeed: 0.20, spd: 42, dodge: 10 } },
    bonus4: { label: '+26% Tốc Đánh · +14% Né Tránh · +210 Sức Mạnh Ma Pháp', stats: { attackSpeed: 0.26, dodge: 14, magicPower: 210 } },
  },

  // === GROUP 9 (4 sets) — Trường Sinh / Siêu Sinh Mệnh, Nội Năng & Hồi Chiêu ===
  {
    id: 'SET_33', group: 'longevity_vital', name: 'Thanh Mộc Trường Sinh', tier: 1, bracket: 'B1', minLv: 12, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { hp: 95, mp: 55, hpRegen: 5, mpRegen: 2.5, cdr: 2 },
    bonus2: { label: '+240 Sinh Mệnh · +140 Nội Năng · +5% Giảm Hồi Chiêu', stats: { hp: 240, mp: 140, cdr: 5 } },
    bonus4: { label: '+420 Sinh Mệnh · +16 Hồi Sinh Mệnh/giây · +6 Hồi Nội Năng/giây', stats: { hp: 420, hpRegen: 16, mpRegen: 6 } },
  },
  {
    id: 'SET_34', group: 'longevity_vital', name: 'Trường Sinh Đạo Quả', tier: 2, bracket: 'B2', minLv: 40, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { hp: 210, mp: 120, hpRegen: 11, mpRegen: 5, cdr: 3 },
    bonus2: { label: '+540 Sinh Mệnh · +320 Nội Năng · +8% Giảm Hồi Chiêu', stats: { hp: 540, mp: 320, cdr: 8 } },
    bonus4: { label: '+920 Sinh Mệnh · +34 Hồi Sinh Mệnh/giây · +12 Hồi Nội Năng/giây', stats: { hp: 920, hpRegen: 34, mpRegen: 12 } },
  },
  {
    id: 'SET_35', group: 'longevity_vital', name: 'Vạn Cổ Bất Lão', tier: 4, bracket: 'B4', minLv: 75, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { hp: 410, mp: 230, hpRegen: 22, mpRegen: 9, cdr: 4.5 },
    bonus2: { label: '+1050 Sinh Mệnh · +620 Nội Năng · +12% Giảm Hồi Chiêu', stats: { hp: 1050, mp: 620, cdr: 12 } },
    bonus4: { label: '+1800 Sinh Mệnh · +64 Hồi Sinh Mệnh/giây · +20 Hồi Nội Năng/giây', stats: { hp: 1800, hpRegen: 64, mpRegen: 20 } },
  },
  {
    id: 'SET_36', group: 'longevity_vital', name: 'Hồng Mông Tạo Hóa', tier: 5, bracket: 'B5', minLv: 106, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { hp: 680, mp: 390, hpRegen: 38, mpRegen: 14, cdr: 6 },
    bonus2: { label: '+1850 Sinh Mệnh · +1080 Nội Năng · +16% Giảm Hồi Chiêu', stats: { hp: 1850, mp: 1080, cdr: 16 } },
    bonus4: { label: '+3100 Sinh Mệnh · +105 Hồi Sinh Mệnh/giây · +32 Hồi Nội Năng/giây', stats: { hp: 3100, hpRegen: 105, mpRegen: 32 } },
  },

  // === GROUP 10 (4 sets) — Hỗn Độn / Chiến Pháp Đa Dụng & Khắc Chế ===
  {
    id: 'SET_37', group: 'chaos_hybrid', name: 'Song Hút Huyền Ma', tier: 2, bracket: 'B2', minLv: 32, powerAlign: 'magic', weaponType: 'fan_music',
    pieceStats: { magicPower: 25, lifeSteal: 1.8, manaSteal: 1.8, hp: 105 },
    bonus2: { label: '+5% Hút Sinh Mệnh · +5% Hút Nội Năng', stats: { lifeSteal: 5, manaSteal: 5 } },
    bonus4: { label: '+7% Hút Sinh Mệnh · +7% Hút Nội Năng · +70 Sức Mạnh Ma Pháp', stats: { lifeSteal: 7, manaSteal: 7, magicPower: 70 } },
  },
  {
    id: 'SET_38', group: 'chaos_hybrid', name: 'Vạn Pháp Quy Tông', tier: 3, bracket: 'B3', minLv: 58, powerAlign: 'physical', weaponType: 'sword',
    pieceStats: { physicalDef: 24, magicDef: 24, crit: 3.5, critDmg: 12 },
    bonus2: { label: '+65 Giáp Vật Lý · +65 Kháng Phép · +7% Tỉ Lệ Chí Mạng', stats: { physicalDef: 65, magicDef: 65, crit: 7 } },
    bonus4: { label: '+110 Giáp Vật Lý · +110 Kháng Phép · +12% Tỉ Lệ Chí Mạng · +32% Sát Thương Chí Mạng', stats: { physicalDef: 110, magicDef: 110, crit: 12, critDmg: 32 } },
  },
  {
    id: 'SET_39', group: 'chaos_hybrid', name: 'Chiến Thần Phá Giới', tier: 4, bracket: 'B4', minLv: 86, powerAlign: 'physical', weaponType: 'spear',
    pieceStats: { physicalPower: 58, physicalDef: 32, lifeSteal: 2.8, hp: 260 },
    bonus2: { label: '+96 Sức Mạnh Vật Lý · +88 Giáp Vật Lý · +6% Hút Sinh Mệnh', stats: { physicalPower: 96, physicalDef: 88, lifeSteal: 6 } },
    bonus4: { label: '+148 Sức Mạnh Vật Lý · +140 Giáp Vật Lý · +9% Hút Sinh Mệnh · +10% Giảm Sát Thương Nhận', stats: { physicalPower: 148, physicalDef: 140, lifeSteal: 9, dmgReduction: 10 } },
  },
  {
    id: 'SET_40', group: 'chaos_hybrid', name: 'Thiên Đạo Pháp Thân', tier: 5, bracket: 'B5', minLv: 110, powerAlign: 'magic', weaponType: 'staff_orb',
    pieceStats: { magicPower: 92, hp: 460, manaSteal: 3.5, crit: 4.5 },
    bonus2: { label: '+165 Sức Mạnh Ma Pháp · +1150 Sinh Mệnh · +8% Hút Nội Năng', stats: { magicPower: 165, hp: 1150, manaSteal: 8 } },
    bonus4: { label: '+240 Sức Mạnh Ma Pháp · +1650 Sinh Mệnh · +10% Hút Nội Năng · +14% Tỉ Lệ Chí Mạng', stats: { magicPower: 240, hp: 1650, manaSteal: 10, crit: 14 } },
  },
];

export const EQUIPMENT_SETS_40 = Object.freeze(
  RAW_40_SETS.map((s) => Object.freeze({
    ...s,
    slots: Object.freeze(DEFAULT_SET_SLOTS.slice()),
  }))
);

export const EQUIPMENT_SET_BY_ID = Object.freeze(
  Object.fromEntries(EQUIPMENT_SETS_40.map((s) => [s.id, s]))
);

export function getSetDefinition(setId) {
  return (setId && EQUIPMENT_SET_BY_ID[setId]) || null;
}

export function getSetsByTierOrLevel(lv = 1, tier = null) {
  const safeLv = Math.max(1, Number(lv) || 1);
  let pool = EQUIPMENT_SETS_40.filter((s) => s.minLv <= safeLv + 18);
  if (tier != null) {
    const tPool = pool.filter((s) => Math.abs(s.tier - tier) <= 1);
    if (tPool.length > 0) pool = tPool;
  }
  return pool.length > 0 ? pool : EQUIPMENT_SETS_40.slice(0, 8);
}

/**
 * Pure Mix-and-Match Set Bonus Aggregator.
 * Scans ALL equipped slots (`P.eq`), counts distinct pieces per `setId`,
 * activates `(2/2)` when count >= 2 and `(4/4)` when count >= 4, and stacks
 * ALL active sets simultaneously with ZERO restriction!
 */
export function computeEquippedSetBonuses(eq) {
  const counts = {};
  if (eq && typeof eq === 'object') {
    for (const slot of Object.keys(eq)) {
      const it = eq[slot];
      if (!it || !it.setId || !EQUIPMENT_SET_BY_ID[it.setId]) continue;
      counts[it.setId] = (counts[it.setId] || 0) + 1;
    }
  }

  const totalStats = {
    physicalPower: 0,
    magicPower: 0,
    physicalDef: 0,
    magicDef: 0,
    hp: 0,
    mp: 0,
    guard: 0,
    crit: 0,
    critDmg: 0,
    lifeSteal: 0,
    manaSteal: 0,
    armorPen: 0,
    magicPen: 0,
    cdr: 0,
    attackSpeed: 0,
    spd: 0,
    dodge: 0,
    hpRegen: 0,
    mpRegen: 0,
    reflectPct: 0,
    dmgReduction: 0,
  };
  const activeSets = [];

  for (const [setId, count] of Object.entries(counts)) {
    const def = EQUIPMENT_SET_BY_ID[setId];
    if (!def) continue;
    const active2 = count >= 2;
    const active4 = count >= 4;
    const addStats = (src) => {
      if (!src) return;
      for (const [k, v] of Object.entries(src)) {
        const n = Number(v);
        if (!Number.isFinite(n)) continue;
        totalStats[k] = (totalStats[k] || 0) + n;
      }
    };
    if (active2) addStats(def.bonus2?.stats);
    if (active4) addStats(def.bonus4?.stats);
    activeSets.push({
      setId: def.id,
      name: def.name,
      group: def.group,
      bracket: def.bracket,
      count,
      active2,
      active4,
      bonus2Label: def.bonus2?.label || '',
      bonus4Label: def.bonus4?.label || '',
    });
  }

  activeSets.sort((a, b) => (b.count - a.count) || a.setId.localeCompare(b.setId));
  return { counts, activeSets, totalStats };
}

/**
 * Generates a real playable equipment piece belonging to one of the 40 Xianxia Sets (`SET_01`..`SET_40`),
 * scaled cleanly by slot multiplier so weapons carry strong offensive power, armors carry defense/HP, etc.
 */
export function buildSetPieceStats(setDef, slot) {
  const base = setDef?.pieceStats || {};
  const slotMult = {
    weapon: 1.45,
    armor: 1.25,
    helm: 1.0,
    pants: 1.05,
    boots: 0.95,
    ring: 1.10,
    pendant: 1.0,
    bracer: 1.05,
    belt: 1.0,
    necklace: 1.05,
    talisman: 1.15,
    soulbone: 1.20,
  }[slot] || 1.0;

  const stats = {};
  for (const [k, raw] of Object.entries(base)) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n === 0) continue;
    if (k === 'attackSpeed') {
      stats[k] = Math.round(n * slotMult * 100) / 100;
    } else if (k === 'crit' || k === 'lifeSteal' || k === 'manaSteal' || k === 'dodge' || k === 'dmgReduction' || k === 'reflectPct' || k === 'cdr' || k === 'mpRegen') {
      stats[k] = Math.round(n * slotMult * 10) / 10;
    } else {
      stats[k] = Math.max(1, Math.round(n * slotMult));
    }
  }

  // Ensure weapons ALWAYS carry their aligned primary attack stat & ZERO cross-channel accidental leak!
  if (slot === 'weapon') {
    if (setDef.powerAlign === 'magic') {
      if (!stats.magicPower) stats.magicPower = Math.max(14, (setDef.tier + 1) * 14);
      delete stats.physicalPower;
      delete stats.atk;
      stats.skillAtk = stats.magicPower;
    } else {
      if (!stats.physicalPower) stats.physicalPower = Math.max(14, (setDef.tier + 1) * 14);
      delete stats.magicPower;
      delete stats.skillAtk;
      stats.atk = stats.physicalPower;
    }
  }

  // Ensure armor/helm/pants/boots always have defensive presence
  if ((slot === 'armor' || slot === 'helm' || slot === 'pants') && !stats.physicalDef && !stats.magicDef) {
    const dVal = Math.max(4, (setDef.tier + 1) * 5);
    stats.physicalDef = dVal;
    stats.magicDef = Math.round(dVal * 0.9);
  }
  if (slot === 'boots' && !stats.spd) {
    stats.spd = Math.max(6, (setDef.tier + 1) * 5);
  }

  return stats;
}

/**
 * Canonical naming rule for ALL 40 Equipment Sets (`SET_01` -> `SET_40`):
 *   STRICTLY `${SET_SLOT_PREFIXES[slot]} ${setDef.name}`
 *   e.g. `Áo Giáp Huyết Lang`, `Quần Huyết Lang`, `Vũ Khí Huyết Lang`, `Dây Chuyền Thanh Tuyền`.
 */
export function buildSetItemName(setIdOrDef, slot, _weaponSubtype = null) {
  const def = typeof setIdOrDef === 'string' ? getSetDefinition(setIdOrDef) : setIdOrDef;
  const setName = String(def?.name || 'Tiên Đạo').replace(/\s+Bộ$/i, '').trim();
  const prefix = SET_SLOT_PREFIXES[slot] || 'Trang Bị';
  return `${prefix} ${setName}`;
}

export function buildSetPieceName(setDef, slot) {
  return buildSetItemName(setDef, slot);
}
