// ============================================================================
// 100 UNIQUE TIMED-PORTAL DUNGEONS & 100 UNIQUE FINAL BOSSES (v1.8.8)
//
// Exact Tier Structure (20 dungeons per tier × 5 tiers = 100 dungeons):
//   - Tier 1 — Phàm Vực  (dg_001..dg_020): max 30 players, 15m gate,  8–10 floors, Lv 10–35,   Main Chest 75/25/0/0/0
//   - Tier 2 — Linh Vực  (dg_021..dg_040): max 15 players, 15m gate, 10–12 floors, Lv 36–65,   Main Chest 45/40/15/0/0
//   - Tier 3 — Huyền Vực (dg_041..dg_060): max 20 players, 15m gate, 12–14 floors, Lv 66–95,   Main Chest 15/45/30/10/0
//   - Tier 4 — Địa Vực   (dg_061..dg_080): max 25 players, 15m gate, 15–17 floors, Lv 96–130,  Main Chest 0/25/45/25/5
//   - Tier 5 — Thần Vực  (dg_081..dg_100): max 40 players, 15m gate, 18–20 floors, Lv 131–180, Main Chest 0/0/35/60/5
//
// Zero duplicate dungeon IDs, zero duplicate dungeon names, zero duplicate
// Final Boss IDs/names, plus unique Floor Bosses on EVERY floor 1..(N-1)!
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';

export const DUNGEON_GATE_DURATION_MS = 15 * 60 * 1000; // Strictly 15 minutes (900,000 ms)

export const DUNGEON_TIER_SPECS = {
  1: {
    tier: 1,
    key: 'pham_vuc',
    name: 'Phàm Vực',
    badge: 'Bậc 1 · Phàm Vực',
    color: '#3B3328',
    bg: '#F3ECD8',
    maxPlayers: 30,
    minFloors: 8,
    maxFloors: 10,
    minLv: 10,
    maxLv: 35,
    dailyLimit: 6,
    mapW: 3200,
    mapH: 1800,
    mobCountMin: 40,
    mobCountMax: 55,
    eliteCount: 6,
    bossSpecialSkillCount: 0,
    openIntervalMin: 30,
    mainChestRates: { common: 75, rare: 25, high: 0, epic: 0, divine: 0 },
    top4to10Rates:  { common: 75, rare: 25, high: 0, epic: 0, divine: 0 },
    top11to40Rates: { common: 75, rare: 25, high: 0, epic: 0, divine: 0 },
  },
  2: {
    tier: 2,
    key: 'linh_vuc',
    name: 'Linh Vực',
    badge: 'Bậc 2 · Linh Vực',
    color: '#104B8C',
    bg: '#E3EFFC',
    maxPlayers: 15,
    minFloors: 10,
    maxFloors: 12,
    minLv: 36,
    maxLv: 65,
    dailyLimit: 6,
    mapW: 3600,
    mapH: 1950,
    mobCountMin: 52,
    mobCountMax: 68,
    eliteCount: 8,
    bossSpecialSkillCount: 1,
    openIntervalMin: 40,
    mainChestRates: { common: 45, rare: 40, high: 15, epic: 0, divine: 0 },
    top4to10Rates:  { common: 50, rare: 38, high: 12, epic: 0, divine: 0 },
    top11to40Rates: { common: 70, rare: 30, high: 0, epic: 0, divine: 0 },
  },
  3: {
    tier: 3,
    key: 'huyen_vuc',
    name: 'Huyền Vực',
    badge: 'Bậc 3 · Huyền Vực',
    color: '#146630',
    bg: '#E3F6EA',
    maxPlayers: 20,
    minFloors: 12,
    maxFloors: 14,
    minLv: 66,
    maxLv: 95,
    dailyLimit: 6,
    mapW: 4100,
    mapH: 2150,
    mobCountMin: 68,
    mobCountMax: 84,
    eliteCount: 10,
    bossSpecialSkillCount: 1,
    openIntervalMin: 50,
    mainChestRates: { common: 15, rare: 45, high: 30, epic: 10, divine: 0 },
    top4to10Rates:  { common: 25, rare: 45, high: 30, epic: 0, divine: 0 },
    top11to40Rates: { common: 70, rare: 30, high: 0, epic: 0, divine: 0 },
  },
  4: {
    tier: 4,
    key: 'dia_vuc',
    name: 'Địa Vực',
    badge: 'Bậc 4 · Địa Vực',
    color: '#6A1E9C',
    bg: '#F2E6FA',
    maxPlayers: 25,
    minFloors: 15,
    maxFloors: 17,
    minLv: 96,
    maxLv: 130,
    dailyLimit: 4,
    mapW: 4600,
    mapH: 2350,
    mobCountMin: 84,
    mobCountMax: 102,
    eliteCount: 12,
    bossSpecialSkillCount: 2,
    openIntervalMin: 60,
    mainChestRates: { common: 0, rare: 25, high: 45, epic: 25, divine: 5 },
    top4to10Rates:  { common: 25, rare: 45, high: 30, epic: 0, divine: 0 },
    top11to40Rates: { common: 70, rare: 30, high: 0, epic: 0, divine: 0 },
  },
  5: {
    tier: 5,
    key: 'than_vuc',
    name: 'Thần Vực',
    badge: 'Bậc 5 · Thần Vực (Max)',
    color: '#A31616',
    bg: '#FDE8E8',
    maxPlayers: 40,
    minFloors: 18,
    maxFloors: 20,
    minLv: 131,
    maxLv: 180,
    dailyLimit: 4,
    mapW: 5200,
    mapH: 2600,
    mobCountMin: 100,
    mobCountMax: 120,
    eliteCount: 15,
    bossSpecialSkillCount: 2, // Strictly 2 strongest special skills of the game!
    openIntervalMin: 90,
    mainChestRates: { common: 0, rare: 0, high: 35, epic: 60, divine: 5 },
    top4to10Rates:  { common: 20, rare: 45, high: 35, epic: 0, divine: 0 },
    top11to40Rates: { common: 70, rare: 30, high: 0, epic: 0, divine: 0 },
  },
};

export const DUNGEON_THEMES = [
  { key: 'ancient_tomb',    label: 'Cổ Mộ',            element: 'Ám',       bg: '#231b2e', floor: '#342845', trap: 'spike',   mobSprites: ['beast_skeleton', 'beast_shadow_wraith', 'beast_bone_emperor'],      bossSprites: ['boss_como', 'beast_bone_emperor', 'beast_nether_reaper'] },
  { key: 'fire_cavern',     label: 'Hỏa Quật',         element: 'Hỏa',      bg: '#2d1410', floor: '#472018', trap: 'fire',    mobSprites: ['beast_demon_imp', 'beast_hellhound', 'beast_lava_general'],         bossSprites: ['beast_lava_general', 'beast_chaos_phoenix', 'beast_blood_fiend'] },
  { key: 'ice_palace',      label: 'Băng Cung',        element: 'Băng',     bg: '#102436', floor: '#1a3a54', trap: 'ice',     mobSprites: ['beast_snowwolf', 'beast_frost_bear', 'beast_ice_phoenix'],          bossSprites: ['beast_frost_titan', 'beast_ice_phoenix', 'beast_jade_leviathan'] },
  { key: 'thunder_pool',    label: 'Lôi Trì',          element: 'Lôi',      bg: '#1a1633', floor: '#2a2452', trap: 'thunder', mobSprites: ['beast_thunder_eagle', 'beast_thunder_panther', 'beast_thunder_elephant'], bossSprites: ['beast_thunder_sovereign', 'beast_thunder_elephant', 'beast_void_kirin'] },
  { key: 'poison_valley',   label: 'Độc Cốc',          element: 'Độc',      bg: '#19261f', floor: '#263b2f', trap: 'poison',  mobSprites: ['beast_poison_spider', 'beast_python', 'beast_treant'],              bossSprites: ['beast_abyss_hydra', 'beast_python', 'beast_treant'] },
  { key: 'sword_grave',     label: 'Kiếm Trủng',       element: 'Kim',      bg: '#242228', floor: '#38343e', trap: 'spike',   mobSprites: ['beast_white_tiger', 'beast_celestial_ape', 'beast_stone_angel'],    bossSprites: ['beast_stone_angel', 'beast_celestial_ape', 'beast_white_tiger'] },
  { key: 'dragon_abyss',    label: 'Hải Đế Long Cung', element: 'Thủy',     bg: '#0c2432', floor: '#133a50', trap: 'ice',     mobSprites: ['beast_water_dragon', 'beast_jade_tortoise', 'beast_crystal_fish'],  bossSprites: ['beast_jade_leviathan', 'beast_water_dragon', 'beast_ancient_dragon'] },
  { key: 'sky_ruins',       label: 'Thiên Không Phế Tích', element: 'Quang', bg: '#21263a', floor: '#323a57', trap: 'thunder', mobSprites: ['beast_spirit_crane', 'beast_qilin', 'beast_void_kirin'],            bossSprites: ['beast_star_dragon', 'beast_void_kirin', 'beast_qilin'] },
  { key: 'beast_forest',    label: 'Rừng Yêu Thú',     element: 'Mộc',      bg: '#182b1e', floor: '#25422e', trap: 'poison',  mobSprites: ['beast_green_wolf', 'beast_spirit_deer', 'beast_silver_wolf_king'],  bossSprites: ['beast_silver_wolf_king', 'beast_treant', 'beast_qilin'] },
  { key: 'demon_rift',      label: 'Ma Giới Khe Nứt',  element: 'Hỗn Nguyên', bg: '#26101c', floor: '#3d192c', trap: 'fire',  mobSprites: ['beast_blood_fiend', 'beast_abyss_dragon', 'beast_nether_reaper'],   bossSprites: ['beast_chaos_beast', 'beast_abyss_dragon', 'beast_blood_fiend'] },
];

// Curated Boss Special Skills with mandatory Telegraph (1.5s–2.0s) & Raid Mechanics
export const BOSS_SPECIAL_SKILLS = {
  low: [
    { id: 'bs_quake_ring',   name: 'Địa Chấn Vòng Sóng',  telegraphSec: 1.6, hpPct: 0.36, radius: 220, effect: 'stun',        effectLabel: 'Choáng 1.2s',    mechanic: 'dodge_ring',  color: '#f59e0b' },
    { id: 'bs_flame_nova',   name: 'Hỏa Hoàn Thiêu Đốt',  telegraphSec: 1.7, hpPct: 0.38, radius: 240, effect: 'burn',        effectLabel: 'Thiêu Đốt 3s',   mechanic: 'dodge_ring',  color: '#ef4444' },
    { id: 'bs_frost_bind',   name: 'Hàn Băng Trói Hồn',   telegraphSec: 1.6, hpPct: 0.35, radius: 230, effect: 'freeze',      effectLabel: 'Đóng Băng 1.5s', mechanic: 'dodge_ring',  color: '#38bdf8' },
    { id: 'bs_venom_mist',   name: 'Độc Vụ Phá Giáp',     telegraphSec: 1.8, hpPct: 0.37, radius: 250, effect: 'armor_break', effectLabel: 'Giảm Giáp 4s',   mechanic: 'dodge_ring',  color: '#a855f7' },
    { id: 'bs_thunder_line', name: 'Lôi Tiễn Xuyên Tâm',  telegraphSec: 1.5, hpPct: 0.40, radius: 210, effect: 'stun',        effectLabel: 'Tê Liệt 1.2s',   mechanic: 'dodge_line',  color: '#818cf8' },
  ],
  high: [
    { id: 'bs_sword_rain',   name: 'Vạn Kiếm Trấn Ma',    telegraphSec: 1.8, hpPct: 0.44, radius: 280, effect: 'armor_break', effectLabel: 'Phá Giáp 5s',    mechanic: 'soak_circle', color: '#eab308' },
    { id: 'bs_blood_vortex', name: 'Huyết Hải Thôn Phệ',  telegraphSec: 1.9, hpPct: 0.46, radius: 300, effect: 'burn',        effectLabel: 'Chảy Máu 4s',    mechanic: 'soak_circle', color: '#dc2626' },
    { id: 'bs_glacial_tomb', name: 'Vĩnh Đông Tuyệt Sát', telegraphSec: 1.8, hpPct: 0.43, radius: 290, effect: 'freeze',      effectLabel: 'Đóng Băng 2s',   mechanic: 'break_shield',color: '#0ea5e9' },
    { id: 'bs_storm_call',   name: 'Cửu Tiêu Thần Lôi',   telegraphSec: 1.7, hpPct: 0.45, radius: 270, effect: 'stun',        effectLabel: 'Choáng 1.8s',    mechanic: 'soak_circle', color: '#6366f1' },
    { id: 'bs_abyss_rift',   name: 'Thâm Uyên Liệt Không',telegraphSec: 1.9, hpPct: 0.47, radius: 310, effect: 'armor_break', effectLabel: 'Hư Nhược 5s',    mechanic: 'break_shield',color: '#7c3aed' },
  ],
  divine: [
    { id: 'bs_chaos_annihilate', name: 'Hỗn Nguyên Diệt Thế Trận', telegraphSec: 2.0, hpPct: 0.54, radius: 360, effect: 'armor_break', effectLabel: 'Phá Giáp 6s · Chia ST', mechanic: 'soak_circle',  color: '#b91c1c' },
    { id: 'bs_heaven_punish',    name: 'Thiên Phạt Cửu Trọng Kiếp',telegraphSec: 2.0, hpPct: 0.52, radius: 340, effect: 'stun',        effectLabel: 'Choáng 2s · Phá Khiên', mechanic: 'break_shield', color: '#7c3aed' },
    { id: 'bs_phoenix_inferno',  name: 'Phần Thiên Phượng Viêm',   telegraphSec: 1.9, hpPct: 0.50, radius: 350, effect: 'burn',        effectLabel: 'Thiêu Đốt 5s',          mechanic: 'soak_circle',  color: '#ea580c' },
    { id: 'bs_zero_domain',      name: 'Tuyệt Đối Băng Phong Giới',telegraphSec: 1.9, hpPct: 0.51, radius: 340, effect: 'freeze',      effectLabel: 'Đóng Băng 2.2s',        mechanic: 'break_shield', color: '#0284c7' },
    { id: 'bs_void_collapse',    name: 'Hư Không Sụp Đổ',          telegraphSec: 2.0, hpPct: 0.55, radius: 370, effect: 'armor_break', effectLabel: 'Hư Nhược 6s',           mechanic: 'soak_circle',  color: '#9333ea' },
    { id: 'bs_dragon_cataclysm', name: 'Thái Cổ Long Hoàng Nộ',    telegraphSec: 2.0, hpPct: 0.53, radius: 360, effect: 'stun',        effectLabel: 'Chấn Động 2s',          mechanic: 'break_shield', color: '#ca8a04' },
  ],
};

// 100 Unique Dungeon Name Fragments (20 distinct prefixes per tier × 10 themes -> 0 collisions guaranteed!)
const TIER_PREFIXES = {
  1: ['Thanh Khê', 'Bạch Thạch', 'Hồng Diệp', 'Lục Trúc', 'Hoàng Thổ', 'Mộc Linh', 'Thanh Phong', 'Thạch Cốc', 'Thúy Vi', 'Bình Nguyên', 'Vân Sơn', 'Khê Thủy', 'Ngọc Lộ', 'Sương Mù', 'Tùng Lâm', 'Dã Hạc', 'Đào Khê', 'Bích Thảo', 'Cổ Độ', 'An Lạc'],
  2: ['Linh Tuyền', 'Nguyệt Ảnh', 'Huyền Thủy', 'Thanh Liên', 'Bích Lạc', 'Lam Ngọc', 'Phong Lôi', 'Tử Trúc', 'Hàn Đàm', 'Xích Viêm', 'Tinh Hà', 'Ngân Sương', 'Linh Khí', 'Đan Hà', 'Vân Hải', 'Bạch Hạc', 'Thanh Loan', 'Minh Nguyệt', 'Linh Sơn', 'Ngọc Tiêu'],
  3: ['Huyền Minh', 'Thất Sát', 'Cửu U', 'Thiên Sát', 'Phá Quân', 'Huyết Sát', 'Lôi Đình', 'Băng Phách', 'Vạn Độc', 'Tử Vi', 'Huyền Thiết', 'Long Uyên', 'Phi Tiên', 'Kiếm Tâm', 'Huyền Hoàng', 'Thiên Cương', 'Bát Quái', 'Kỳ Môn', 'Âm Dương', 'Ngũ Hành'],
  4: ['Địa Sát', 'Hoàng Tuyền', 'Cổ Long', 'Vạn Ma', 'Thái Ất', 'Huyền Thiên', 'Cửu Châu', 'Trấn Nhạc', 'Vô Tận', 'Bất Hủ', 'Luyện Ngục', 'Huyết Hải', 'Tuyệt Bích', 'Hàn Băng', 'Lôi Đế', 'Thiên Phạt', 'Cổ Thần', 'Nghịch Thiên', 'Vĩnh Hằng', 'Vạn Kiếp'],
  5: ['Thái Cổ', 'Hỗn Độn', 'Hồng Mông', 'Vô Cực', 'Thiên Đạo', 'Cửu Thiên', 'Thần Hoàng', 'Thái Sơ', 'Sáng Thế', 'Diệt Thế', 'Chí Tôn', 'Bất Diệt', 'Nguyên Thủy', 'Vạn Giới', 'Hư Vô', 'Tinh Thần', 'Chân Long', 'Phượng Hoàng', 'Thiên Khung', 'Vĩnh Sinh'],
};

const BOSS_SURNAMES = [
  'Hắc', 'Xích', 'Băng', 'Lôi', 'Độc', 'Kim', 'Huyết', 'U', 'Thiên', 'Thái',
  'Cửu', 'Vạn', 'Vô', 'Huyền', 'Thanh', 'Bạch', 'Tử', 'Thần', 'Ma', 'Cổ',
];
const BOSS_EPITHETS = [
  'Lang Vương', 'Ma Tôn', 'Long Đế', 'Phượng Hoàng', 'Kiếm Thánh',
  'Lôi Quân', 'Băng Hoàng', 'Độc Mẫu', 'Cự Thần', 'Ảnh Ma',
  'Hổ Vương', 'Kỳ Lân', 'Huyền Vũ', 'Tử Thần', 'Hỏa Thần',
  'Cốt Hoàng', 'Viên Vương', 'Xà Đế', 'Ưng Tôn', 'Thần Vương',
];
const BOSS_TITLES = [
  'Hủy Diệt', 'Trấn Vực', 'Vô Song', 'Nghịch Thiên', 'Bất Bại',
  'Chí Tôn', 'Thái Cổ', 'Huyết Nguyệt', 'Phá Không', 'Diệt Thế',
  'Vĩnh Hằng', 'Hỗn Nguyên', 'Cửu Tiêu', 'Thâm Uyên', 'Linh Tiêu',
  'Đoạt Mệnh', 'Khai Thiên', 'Tịch Diệt', 'Thần Phạt', 'Bất Diệt',
];

const FLOOR_BOSS_TITLES = [
  'Thủ Vệ Hộ Pháp', 'Tinh Anh Thống Lĩnh', 'Ám Ảnh Hộ Trận', 'Chiến Tướng Tiền Phong',
  'Cổ Thú Trấn Tầng', 'Ma Ảnh Chấp Pháp', 'Linh Vệ Trưởng Lão', 'Huyết Chiến Đại Tướng',
  'Trận Nhãn Hộ Đạo', 'Tử Sĩ Thủ Cổng', 'Huyền Giáp Đô Đốc', 'Bí Cảnh Giám Hộ',
  'Lôi Ảnh Chưởng Khống', 'Băng Phong Hộ Tầng', 'Hỏa Diệm Quỷ Tướng', 'Độc Chướng Yêu Soái',
  'Kiếm Hồn Thủ Mộ', 'Thần Vệ Thiên Binh', 'Hỗn Nguyên Hộ Pháp',
];

function buildDungeons100() {
  const list = [];
  const usedNames = new Set();
  const usedBossNames = new Set();

  let seq = 1;
  for (let tier = 1; tier <= 5; tier++) {
    const spec = DUNGEON_TIER_SPECS[tier];
    const prefixes = TIER_PREFIXES[tier];

    for (let i = 0; i < 20; i++) {
      const id = `dg_${String(seq).padStart(3, '0')}`;
      const theme = DUNGEON_THEMES[(i + tier * 2) % DUNGEON_THEMES.length];
      const prefix = prefixes[i];
      let name = `${prefix} ${theme.label}`;
      if (usedNames.has(name)) name = `${prefix} ${theme.label} ${['Đông', 'Tây', 'Nam', 'Bắc'][i % 4]}`;
      usedNames.add(name);

      const h1 = deterministicWorldHash(tier, i, 701, WORLD_SEED);
      const h2 = deterministicWorldHash(tier, i, 702, WORLD_SEED);
      const floors = spec.minFloors + (i % (spec.maxFloors - spec.minFloors + 1));
      const minLv = Math.round(spec.minLv + (i / 19) * Math.max(1, (spec.maxLv - spec.minLv) * 0.55));
      const maxLv = Math.min(spec.maxLv, minLv + Math.max(8, Math.round((spec.maxLv - spec.minLv) * 0.45)));

      // Unique Final Boss (100/100 distinct IDs & names!)
      const bId = `boss_final_${String(seq).padStart(3, '0')}`;
      const bSurname = BOSS_SURNAMES[(seq * 3 + tier) % BOSS_SURNAMES.length];
      const bEpithet = BOSS_EPITHETS[(seq * 7 + i) % BOSS_EPITHETS.length];
      const bTitle = BOSS_TITLES[(seq * 5 + tier * 3) % BOSS_TITLES.length];
      let bossName = `${bSurname} ${bTitle} ${bEpithet}`;
      if (usedBossNames.has(bossName)) bossName = `${prefix} ${bEpithet}`;
      usedBossNames.add(bossName);

      // Assign Boss Special Skills strictly matching tier rules (Tier 5 has EXACTLY 2 strongest divine skills!)
      const specialSkills = [];
      if (tier === 2) {
        specialSkills.push(BOSS_SPECIAL_SKILLS.low[seq % BOSS_SPECIAL_SKILLS.low.length]);
      } else if (tier === 3) {
        specialSkills.push(BOSS_SPECIAL_SKILLS.high[seq % BOSS_SPECIAL_SKILLS.high.length]);
      } else if (tier === 4) {
        specialSkills.push(BOSS_SPECIAL_SKILLS.high[seq % BOSS_SPECIAL_SKILLS.high.length]);
        if (i % 2 === 0) {
          specialSkills.push(BOSS_SPECIAL_SKILLS.divine[seq % BOSS_SPECIAL_SKILLS.divine.length]);
        }
      } else if (tier === 5) {
        const s1 = BOSS_SPECIAL_SKILLS.divine[seq % BOSS_SPECIAL_SKILLS.divine.length];
        const s2 = BOSS_SPECIAL_SKILLS.divine[(seq + 2) % BOSS_SPECIAL_SKILLS.divine.length];
        specialSkills.push(s1, s2);
      }

      // Generate unique Floor Boss roster for every floor 1..(floors - 1)
      const floorBosses = [];
      for (let fl = 1; fl < floors; fl++) {
        const fbTitle = FLOOR_BOSS_TITLES[(fl + seq) % FLOOR_BOSS_TITLES.length];
        floorBosses.push({
          floor: fl,
          id: `${id}_fb_${fl}`,
          name: `${prefix} ${fbTitle} (Tầng ${fl})`,
          lv: Math.round(minLv + ((fl - 1) / Math.max(1, floors - 1)) * (maxLv - minLv)),
          sprite: theme.mobSprites[(fl + i) % theme.mobSprites.length],
          specialSkill: tier >= 3 ? BOSS_SPECIAL_SKILLS.low[(fl + seq) % BOSS_SPECIAL_SKILLS.low.length] : null,
        });
      }

      // Base solo/min-floor Boss HP (scales dynamically with actual participant count when gate closes!)
      const baseBossHp = Math.round(
        (tier === 1 ? 12000 : tier === 2 ? 42000 : tier === 3 ? 125000 : tier === 4 ? 360000 : 1200000) *
        (1 + (i * 0.04) + h1 * 0.12)
      );

      list.push({
        id,
        seq,
        name,
        tier,
        tierName: spec.name,
        tierBadge: spec.badge,
        tierColor: spec.color,
        tierBg: spec.bg,
        maxPlayers: spec.maxPlayers,
        gateDurationMs: DUNGEON_GATE_DURATION_MS,
        floors,
        minLv,
        maxLv,
        dailyLimit: spec.dailyLimit,
        themeKey: theme.key,
        themeLabel: theme.label,
        element: theme.element,
        bg: theme.bg,
        floorAccent: theme.floor,
        trapType: theme.trap,
        mapW: spec.mapW,
        mapH: spec.mapH,
        mobCount: Math.round(spec.mobCountMin + h2 * (spec.mobCountMax - spec.mobCountMin)),
        eliteCount: spec.eliteCount,
        mobSprites: theme.mobSprites,
        openIntervalMin: spec.openIntervalMin,
        scheduleOffsetMin: (i * 7 + tier * 5) % spec.openIntervalMin,
        mainChestRates: spec.mainChestRates,
        top4to10Rates: spec.top4to10Rates,
        top11to40Rates: spec.top11to40Rates,
        floorBosses,
        finalBoss: {
          id: bId,
          name: bossName,
          title: `${theme.label} · ${spec.name}`,
          element: theme.element,
          lv: maxLv + tier * 2,
          baseHp: baseBossHp,
          sprite: theme.bossSprites[(i + tier) % theme.bossSprites.length],
          auraColor: spec.color,
          specialSkills,
        },
        desc: `Bí Cảnh ${spec.name} (${theme.label}) gồm ${floors} tầng, quái Lv.${minLv}–${maxLv}, mở cổng 15 phút (tối đa ${spec.maxPlayers} người). Boss cuối: ${bossName}.`,
      });
      seq++;
    }
  }
  return list;
}

export const DUNGEONS_100 = buildDungeons100();
export const DUNGEONS_100_BY_ID = Object.fromEntries(DUNGEONS_100.map((d) => [d.id, d]));

export function getDungeonsByTier(tier) {
  return DUNGEONS_100.filter((d) => d.tier === tier);
}

/**
 * Compute authoritative Boss HP locked at gate close based on tier & actual entrant count.
 * Enforces a high minimum floor for Tier 4 & Tier 5 so 1 player cannot trivially solo them!
 */
export function computeScaledDungeonBossHp(dungeonDef, participantCount = 1) {
  if (!dungeonDef) return 20000;
  const minEffectivePlayers = dungeonDef.tier === 5 ? 12 : dungeonDef.tier === 4 ? 8 : dungeonDef.tier === 3 ? 4 : 1;
  const effN = Math.max(minEffectivePlayers, Math.min(dungeonDef.maxPlayers, participantCount || 1));
  const scaleFactor = 1 + (effN - 1) * (dungeonDef.tier >= 4 ? 0.55 : 0.42);
  return Math.round(dungeonDef.finalBoss.baseHp * scaleFactor);
}

