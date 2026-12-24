// ============================================================================
// 300 NEW WORLD MARTIAL ARTS MANUALS (Công Pháp Giang Hồ Mới — Upgrade 3 v1.8.6)
//
// Exact Rarity Distribution (Total = 300):
//   - common (Cấp Thường — 59%):  177 manuals
//   - rare   (Cấp Hiếm   — 15%):   45 manuals
//   - high   (Cấp Cao    — 13%):   39 manuals
//   - epic   (Cấp Sử Thi —  8%):   24 manuals
//   - divine (Cấp Thần   —  5%):   15 manuals
//
// Weighted Random Weapon Allocation (Deterministic from WORLD_SEED, non-uniform):
//   Every manual binds to 1 exact canonical weaponType (`sword`, `blade`, `spear`,
//   `fist`, `bow_dart`, `fan_music`, `staff_orb`). Any class can learn them,
//   but their specialSkill can ONLY be cast while equipping a matching weaponType!
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';
import { WEAPON_TYPES, WEAPON_TYPE_META } from '../config/items.js';
import { MANUALS_300 } from '../config/manuals300.js';
import { DIVINE_MANUALS_50 } from '../config/divineManuals50.js';

export const WORLD_MANUAL_RARITIES = {
  common: { key: 'common', label: 'Cấp Thường', short: 'Thường', rate: 0.59, targetCount: 177, color: '#3B3328', bg: '#F3ECD8', tierRank: 1 },
  rare:   { key: 'rare',   label: 'Cấp Hiếm',   short: 'Hiếm',   rate: 0.15, targetCount: 45,  color: '#104B8C', bg: '#E3EFFC', tierRank: 2 },
  high:   { key: 'high',   label: 'Cấp Cao',    short: 'Cao',    rate: 0.13, targetCount: 39,  color: '#146630', bg: '#E3F6EA', tierRank: 3 },
  epic:   { key: 'epic',   label: 'Cấp Sử Thi', short: 'Sử Thi', rate: 0.08, targetCount: 24,  color: '#6A1E9C', bg: '#F2E6FA', tierRank: 4 },
  divine: { key: 'divine', label: 'Cấp Thần',   short: 'Thần',   rate: 0.05, targetCount: 15,  color: '#A31616', bg: '#FDE8E8', tierRank: 5 },
};

// Non-uniform weighted random distribution across the 7 canonical weapon types
export const WEAPON_DROP_WEIGHTS = {
  sword: 23,
  blade: 18,
  spear: 15,
  staff_orb: 15,
  fist: 11,
  bow_dart: 10,
  fan_music: 8,
};

const ELEMENTS = ['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ', 'Băng', 'Lôi', 'Phong', 'Ám', 'Quang', 'Huyết', 'Hỗn Nguyên'];
const ELEMENT_COLORS = {
  Kim: '#d4a017', Mộc: '#22c55e', Thủy: '#0284c7', Hỏa: '#ea580c',
  Thổ: '#a16207', Băng: '#06b6d4', Lôi: '#7c3aed', Phong: '#10b981',
  Ám: '#6d28d9', Quang: '#eab308', Huyết: '#dc2626', 'Hỗn Nguyên': '#b91c1c',
};

const WEAPON_NAMING = {
  sword: {
    roots: ['Kiếm Quyết', 'Kiếm Kinh', 'Kiếm Pháp', 'Kiếm Đạo', 'Kiếm Ý', 'Kiếm Trận', 'Kiếm Ca'],
    skills: ['Nhất Kiếm Phá Không', 'Lưu Quang Kiếm Vũ', 'Hàn Tinh Trảm Nguyệt', 'Vạn Kiếm Quy Tông', 'Thái Hư Kiếm Ảnh', 'Tru Tiên Kiếm Khí', 'Thanh Liên Trảm'],
    combatTypes: ['bolt', 'aoe', 'dash'],
    aimTypes: ['line', 'cone', 'circle'],
    baseRange: 250,
  },
  blade: {
    roots: ['Đao Pháp', 'Đao Kinh', 'Trọng Chùy Quyết', 'Huyết Đao Phổ', 'Phá Quân Đao', 'Bá Đao Lục'],
    skills: ['Hoành Đao Đoạn Thủy', 'Liệt Địa Trảm', 'Huyết Sát Cuồng Đao', 'Phá Thiên Trọng Kích', 'Nộ Long Khai Sơn', 'Thất Sát Trảm Hồn'],
    combatTypes: ['aoe', 'dash', 'bolt'],
    aimTypes: ['cone', 'circle', 'line'],
    baseRange: 200,
  },
  spear: {
    roots: ['Thương Pháp', 'Thương Kinh', 'Chiến Kích Quyết', 'Long Thương Phổ', 'Phá Trận Thương'],
    skills: ['Hồi Mã Thương', 'Xuyên Vân Phá Giáp', 'Bách Điểu Triều Phượng', 'Thương Long Xuất Hải', 'Kinh Lôi Đột Kích', 'Huyết Chiến Bát Phương'],
    combatTypes: ['dash', 'bolt', 'aoe'],
    aimTypes: ['line', 'cone', 'circle'],
    baseRange: 235,
  },
  fist: {
    roots: ['Quyền Kinh', 'Chưởng Pháp', 'Thần Trảo Quyết', 'Cương Quyền Phổ', 'Liệt Không Chưởng'],
    skills: ['Phá Bi Chưởng', 'Khai Sơn Thần Quyền', 'Hàng Long Chấn Địa', 'U Minh Liệt Trảo', 'Kim Cương Phục Ma Ấn', 'Bát Cực Chấn Không'],
    combatTypes: ['aoe', 'dash', 'bolt'],
    aimTypes: ['self_aoe', 'cone', 'line'],
    baseRange: 175,
  },
  bow_dart: {
    roots: ['Thần Tiễn Quyết', 'Cung Pháp', 'Ám Khí Phổ', 'Phi Châm Kinh', 'Xuyên Vân Tiễn Lục'],
    skills: ['Liên Châu Phá Tiễn', 'Bạo Vũ Lê Hoa Châm', 'Lạc Nhật Xuyên Tâm', 'Hàn Tinh Truy Hồn Tiễn', 'Thiên La Địa Võng', 'Đoạt Mệnh Ám Tiễn'],
    combatTypes: ['bolt', 'aoe', 'dash'],
    aimTypes: ['line', 'circle', 'cone'],
    baseRange: 340,
  },
  fan_music: {
    roots: ['Phiến Pháp', 'Cầm Âm Kinh', 'Thanh Phong Phổ', 'Mặc Vũ Bút Quyết', 'Thiên Âm Lục'],
    skills: ['Lưu Phong Tán Hoa', 'Thập Diện Mai Phục Khúc', 'Cuồng Phong Bạo Vũ Phiến', 'Phượng Cầu Hoàng Âm Ba', 'Mặc Ảnh Phong Hồn', 'Cửu Tiêu Tiên Nhạc'],
    combatTypes: ['aoe', 'bolt', 'heal'],
    aimTypes: ['cone', 'circle', 'line'],
    baseRange: 270,
  },
  staff_orb: {
    roots: ['Trượng Pháp', 'Linh Đạo Kinh', 'Huyền Pháp Quyết', 'Thần Phù Lục', 'Thiên Cơ Bảo Điển'],
    skills: ['Cửu Thiên Lôi Phạt', 'Băng Phong Vạn Lý', 'Phần Thiên Hỏa Hải', 'Thái Cực Tru Tà Trận', 'Tinh Hà Vẫn Lạc', 'Hỗn Nguyên Tịch Diệt'],
    combatTypes: ['aoe', 'bolt', 'heal'],
    aimTypes: ['circle', 'line', 'self_aoe'],
    baseRange: 295,
  },
};

const PREFIXES_BY_RARITY = {
  common: [
    'Thanh Phong', 'Thiết Mộc', 'Bạch Thạch', 'Hàn Khê', 'Lâm Hải', 'Thảo Dã', 'Sơn Cốc', 'Minh Nguyệt',
    'Hoàng Sa', 'Trúc Ảnh', 'Lưu Thủy', 'Hồng Diệp', 'Thanh Vân', 'Tùng Bách', 'Thạch Cương', 'Bình Nguyên',
    'Khinh Hồng', 'Mộc Linh', 'Sương Hàn', 'Thổ Hậu', 'Xích Thổ', 'Thanh Tuyền', 'Vân Khê', 'Lục Trúc',
    'Hàn Phong', 'Thương Sơn', 'Linh Hồ', 'Bích Thủy', 'Dã Hỏa', 'Cổ Mộc', 'Lôi Động', 'Tuyết Lĩnh',
    'Mặc Ảnh', 'Ngọc Lộ', 'Thúy Vi', 'Hồng Trần', 'Vân Tụ', 'Phá Thạch', 'Cương Thiết', 'Linh Phong',
  ],
  rare: [
    'Huyền Băng', 'Tử Lôi', 'Xích Viêm', 'Bích Ngọc', 'Thương Long', 'Bạch Hổ', 'U Minh', 'Tinh Quang',
    'Liệt Phong', 'Huyết Sát', 'Kim Cương', 'Lưu Ly', 'Hàn Tinh', 'Vân Long', 'Thiên Ưng', 'Huyền Vũ',
  ],
  high: [
    'Cửu Tiêu', 'Thái Cực', 'Vô Cực', 'Thiên Cang', 'Địa Sát', 'Lăng Tiêu', 'Phá Quân', 'Tham Lang',
    'Thất Sát', 'Cửu U', 'Tử Vi', 'Bắc Đẩu', 'Nam Minh', 'Đông Hoàng', 'Tây Hoa',
  ],
  epic: [
    'Thái Cổ', 'Hồng Hoang', 'Cửu Chuyển', 'Bất Diệt', 'Vạn Cổ', 'Thiên Phạt', 'Đế Hoàng', 'Huyền Hoàng',
    'Phượng Hoàng', 'Chân Long', 'Kỳ Lân', 'Côn Bằng',
  ],
  divine: [
    'Hỗn Độn Đế Tôn', 'Khai Thiên Tịch Địa', 'Thái Sơ Thần Đạo', 'Vạn Kiếp Bất Hủ', 'Cửu Thiên Thần Phạt',
    'Tru Tiên Diệt Thần', 'Hồng Mông Chí Tôn', 'Vĩnh Hằng Tinh Thần', 'Bất Tử Niết Bàn', 'Thái Hư Tạo Hóa',
    'Vô Thượng Đạo Tổ', 'Huyền Thiên Thần Hoàng', 'Thần Ma Phá Giới', 'Càn Khôn Đảo Nghịch', 'Thiên Đạo Luân Hồi',
  ],
};

const SPECIAL_EFFECTS = [
  { key: 'stun', label: 'Choáng 1.2s', dur: 1.2 },
  { key: 'bleed', label: 'Chảy Máu 3s', dur: 3.0 },
  { key: 'armor_break', label: 'Phá Giáp -30%', dur: 4.0 },
  { key: 'lifesteal', label: 'Hút Máu 18%', pct: 0.18 },
  { key: 'slow', label: 'Làm Chậm 2.5s', dur: 2.5 },
  { key: 'aoe_burst', label: 'Bùng Nổ Diện Rộng', radiusBonus: 45 },
];

const DROP_SOURCES_BY_RARITY = {
  common: ['elite', 'dungeon', 'chest', 'quest', 'explore'],
  rare: ['elite', 'boss', 'dungeon', 'chest', 'quest', 'explore'],
  high: ['boss', 'dungeon', 'chest', 'world_event', 'auction'],
  epic: ['boss', 'dungeon', 'world_event', 'auction'],
  divine: ['boss', 'world_event', 'dungeon', 'auction'],
};

// Strict tiered stat ranges: common < rare < high < epic < divine
const STAT_BANDS = {
  common: { dmgMin: 1.55, dmgMax: 1.95, cd: 5.5, mp: 18, atk: 8,  skillAtk: 9,  def: 4,  hp: 45,  mpB: 25, crit: 1.5, spd: 3 },
  rare:   { dmgMin: 2.15, dmgMax: 2.65, cd: 6.5, mp: 24, atk: 16, skillAtk: 18, def: 8,  hp: 95,  mpB: 48, crit: 3.0, spd: 6 },
  high:   { dmgMin: 2.80, dmgMax: 3.35, cd: 7.5, mp: 30, atk: 26, skillAtk: 28, def: 13, hp: 160, mpB: 75, crit: 5.0, spd: 9 },
  epic:   { dmgMin: 3.55, dmgMax: 4.20, cd: 8.8, mp: 38, atk: 38, skillAtk: 42, def: 19, hp: 255, mpB: 115, crit: 7.5, spd: 13 },
  divine: { dmgMin: 4.55, dmgMax: 5.40, cd: 10.2, mp: 48, atk: 56, skillAtk: 62, def: 28, hp: 410, mpB: 185, crit: 11.5, spd: 19 },
};

function pickWeightedWeapon(seedIdx, salt) {
  const total = Object.values(WEAPON_DROP_WEIGHTS).reduce((a, b) => a + b, 0);
  let roll = deterministicWorldHash(seedIdx, salt, 977, WORLD_SEED) * total;
  for (const wt of WEAPON_TYPES) {
    roll -= WEAPON_DROP_WEIGHTS[wt];
    if (roll <= 0) return wt;
  }
  return WEAPON_TYPES[0];
}

// ============================================================================
// RETRO-TAG EXISTING WORLD MANUALS (MANUALS_300 + DIVINE_MANUALS_50) WITH weaponType
// ============================================================================
export function inferManualWeaponType(manual, idx = 0) {
  if (!manual) return 'sword';
  if (manual.weaponType && WEAPON_TYPE_META[manual.weaponType]) return manual.weaponType;
  const nm = String(manual.n || manual.name || '').toLowerCase();
  if (/kiếm|kiem/.test(nm)) return 'sword';
  if (/đao|dao|chùy|chuy/.test(nm)) return 'blade';
  if (/thương|thuong|kích|kich|đằng|dang/.test(nm)) return 'spear';
  if (/quyền|quyen|chưởng|chuong|trảo|trao|thân pháp|than phap|kim cương|kim cuong/.test(nm)) return 'fist';
  if (/cung|tiễn|tien|châm|cham|độc|doc|ám|am/.test(nm)) return 'bow_dart';
  if (/quạt|quat|phiến|phien|cầm|cam|âm|am\b|phong|bút|but/.test(nm)) return 'fan_music';
  if (/trượng|truong|lôi|loi|hỏa|hoa|băng|bang|đan|dan|phù|phu|thời không|hỗn độn|niết bàn|kinh/.test(nm)) return 'staff_orb';
  return pickWeightedWeapon(idx + 501, 41);
}

// Lazy, idempotent retro-tagging of existing world manuals (avoids ESM circular TDZ with divineManuals50.js!)
let _legacyTagged = false;
export function ensureLegacyWorldManualsTagged() {
  if (_legacyTagged) return;
  _legacyTagged = true;
  for (let i = 0; i < MANUALS_300.length; i++) {
    const m = MANUALS_300[i];
    if (!m.weaponType) m.weaponType = inferManualWeaponType(m, i);
    m.weaponLabel = WEAPON_TYPE_META[m.weaponType]?.label || 'Kiếm';
    m.manualCategory = 'world';
    m.isWorldManual = true;
  }
  for (let i = 0; i < DIVINE_MANUALS_50.length; i++) {
    const m = DIVINE_MANUALS_50[i];
    if (!m.weaponType) m.weaponType = inferManualWeaponType(m, i + 400);
    m.weaponLabel = WEAPON_TYPE_META[m.weaponType]?.label || 'Kiếm';
    m.manualCategory = 'world';
    m.isWorldManual = true;
  }
}

// ============================================================================
// GENERATE EXACTLY 300 NEW UNIQUE WORLD MANUALS (177 / 45 / 39 / 24 / 15)
// ============================================================================
function buildWorldManuals300() {
  const usedNames = new Set();

  const out = [];
  const rarityPlan = [
    ['common', 177],
    ['rare', 45],
    ['high', 39],
    ['epic', 24],
    ['divine', 15],
  ];

  let seq = 1;
  for (const [rarKey, count] of rarityPlan) {
    const rarMeta = WORLD_MANUAL_RARITIES[rarKey];
    const band = STAT_BANDS[rarKey];
    const prefixes = PREFIXES_BY_RARITY[rarKey];

    for (let i = 0; i < count; i++) {
      // Guarantee every single weapon type receives >= 1 manual in EVERY rarity tier first,
      // then use deterministic weighted random for natural varied distribution!
      const weaponType = i < WEAPON_TYPES.length
        ? WEAPON_TYPES[i]
        : pickWeightedWeapon(seq, rarMeta.tierRank * 37 + i);
      const wMeta = WEAPON_TYPE_META[weaponType];
      const wName = WEAPON_NAMING[weaponType];

      const h1 = deterministicWorldHash(seq, 11, rarMeta.tierRank, WORLD_SEED);
      const h2 = deterministicWorldHash(seq, 29, rarMeta.tierRank, WORLD_SEED);
      const h3 = deterministicWorldHash(seq, 47, rarMeta.tierRank, WORLD_SEED);

      const element = ELEMENTS[Math.floor(h1 * ELEMENTS.length)];
      const elColor = rarKey === 'divine' ? '#ff2e63' : (ELEMENT_COLORS[element] || rarMeta.color);
      const root = wName.roots[Math.floor(h2 * wName.roots.length)];
      const pref = prefixes[i % prefixes.length];

      // Build 100% unique Xianxia manual title
      const tierTag = ['', 'Sơ Quyển', 'Nhị Trọng', 'Tam Chuyển', 'Tứ Tuyệt', 'Ngũ Hành', 'Lục Hợp', 'Thất Tinh', 'Bát Quái', 'Cửu Trọng', 'Thập Phương'];
      let candidate = rarKey === 'divine' ? `${pref} ${root}` : `${pref} ${root}`;
      let suffixTry = 0;
      while (usedNames.has(candidate.toLowerCase())) {
        suffixTry++;
        const tag = tierTag[suffixTry % tierTag.length] || `Quyển ${suffixTry}`;
        candidate = `${pref} ${element} ${root}${suffixTry > 1 ? ` · ${tag}` : ''}`;
      }
      usedNames.add(candidate.toLowerCase());

      const dmgMult = Number((band.dmgMin + h3 * (band.dmgMax - band.dmgMin)).toFixed(2));
      const combatType = wName.combatTypes[Math.floor(h1 * wName.combatTypes.length)];
      const aimType = wName.aimTypes[Math.floor(h2 * wName.aimTypes.length)];
      const range = Math.round(wName.baseRange + (rarMeta.tierRank - 1) * 24 + (h3 - 0.5) * 30);
      const eff = SPECIAL_EFFECTS[Math.floor(((h1 + h2) * 0.5) * SPECIAL_EFFECTS.length)];
      const skillBase = wName.skills[Math.floor(h3 * wName.skills.length)];
      const specialSkillName = `${pref.split(' ')[0]} · ${skillBase}`;

      const passiveBonus = {
        atk: Math.round(band.atk * (0.9 + h1 * 0.25)),
        skillAtk: Math.round(band.skillAtk * (0.9 + h2 * 0.25)),
        def: Math.round(band.def * (0.85 + h3 * 0.3)),
        hp: Math.round(band.hp * (0.9 + h1 * 0.22)),
        mp: Math.round(band.mpB * (0.9 + h2 * 0.22)),
        crit: Number((band.crit * (0.9 + h3 * 0.2)).toFixed(1)),
        spd: Math.round(band.spd * (0.9 + h1 * 0.2)),
      };

      const iconNum = rarKey === 'divine'
        ? String(301 + (i % 50)).padStart(3, '0')
        : String(1 + ((seq - 1) % 300)).padStart(3, '0');
      const id = `wm300_${String(seq).padStart(3, '0')}`;

      const specialSkill = {
        name: specialSkillName,
        element,
        dmgMult,
        cd: Number((band.cd + (h2 - 0.5) * 1.2).toFixed(1)),
        mpCost: Math.round(band.mp + (h1 - 0.5) * 6),
        range,
        aimType,
        combatType,
        effect: eff.key,
        effectLabel: eff.label,
        color: elColor,
        vfxStyle: rarKey === 'divine' ? 'divine_world_burst' : (rarKey === 'epic' ? 'epic_world_wave' : 'standard_world'),
      };

      out.push({
        id,
        n: candidate,
        name: candidate,
        icon: `manual_${iconNum}`,
        kind: 'active',
        manualCategory: 'world',
        isWorldManual: true,
        isNewWorldManual300: true,
        isDivineManual: rarKey === 'divine',
        isDivine: rarKey === 'divine',
        factionId: null,
        compatibleFactions: ['all'],
        rarity: rarKey,
        rarityLabel: rarMeta.label,
        rarityColor: rarMeta.color,
        rarityRank: rarMeta.tierRank,
        weaponType,
        weaponLabel: wMeta.label,
        element,
        color: elColor,
        glowColor: rarKey === 'divine' ? '#ffd700' : elColor,
        specialSkill,
        passiveBonus,
        stats: passiveBonus,
        // Direct combat.js compatible fields
        t: combatType,
        role: rarKey === 'divine' ? 'ultimate' : (combatType === 'dash' ? 'dash' : 'burst'),
        aimType,
        range,
        r: combatType === 'aoe' ? Math.round(range * 0.68) : range,
        aoeRadius: Math.round(range * 0.68 + (eff.radiusBonus || 0)),
        c: specialSkill.mpCost,
        cd: specialSkill.cd,
        d: dmgMult,
        effect: eff.key,
        effectLabel: eff.label,
        rangeLabel: `${rarMeta.short} · ${wMeta.label} · ${range}px`,
        dropSources: DROP_SOURCES_BY_RARITY[rarKey],
        description: `Công Pháp Giang Hồ [${rarMeta.label}] hệ ${element}, yêu cầu trang bị [${wMeta.label}]. Tuyệt chiêu "${specialSkillName}" gây ×${dmgMult} sát thương (${eff.label}); thụ động +${passiveBonus.atk} Công, +${passiveBonus.hp} HP.`,
        desc: `Công Pháp Giang Hồ [${rarMeta.label}] yêu cầu [${wMeta.label}]. Chiêu "${specialSkillName}" (×${dmgMult}, ${eff.label}); +${passiveBonus.atk} Công, +${passiveBonus.skillAtk} Nội, +${passiveBonus.hp} HP.`,
      });
      seq++;
    }
  }
  return out;
}

export const WORLD_MANUALS_300 = buildWorldManuals300();
export const WORLD_MANUALS_300_BY_ID = Object.fromEntries(WORLD_MANUALS_300.map((m) => [m.id, m]));

// Lazy unified catalog of ALL World Manuals (300 Legacy + 50 Legacy Divine + 300 New Upgrade-3 Manuals = 650 total!)
let _allWorldManualsCache = null;
export function getAllWorldManuals() {
  ensureLegacyWorldManualsTagged();
  if (!_allWorldManualsCache) {
    _allWorldManualsCache = [...WORLD_MANUALS_300, ...MANUALS_300, ...DIVINE_MANUALS_50];
  }
  return _allWorldManualsCache;
}

export function getWorldManuals300Stats() {
  const byRarity = { common: 0, rare: 0, high: 0, epic: 0, divine: 0 };
  const byWeapon = {};
  for (const wt of WEAPON_TYPES) byWeapon[wt] = 0;
  for (const m of WORLD_MANUALS_300) {
    byRarity[m.rarity] = (byRarity[m.rarity] || 0) + 1;
    byWeapon[m.weaponType] = (byWeapon[m.weaponType] || 0) + 1;
  }
  return { total: WORLD_MANUALS_300.length, byRarity, byWeapon };
}
