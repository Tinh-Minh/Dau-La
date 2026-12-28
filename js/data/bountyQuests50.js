// ============================================================================
// 50 PERSONAL BOUNTY CONTRACTS (`js/data/bountyQuests50.js` — v2.16.16)
//
// STRICT DESIGN & ECONOMY RULES:
//   - Exactly 50 unique hunting / trophy / boss / elite contracts (0 duplicates!).
//   - 100% bound to REAL regionId (0..9), REAL beastSprite / enemyType / materialId
//     from `js/config/worldData.js` and `js/config/items.js` (ZERO phantom IDs!).
//   - Exact Star & Single-Denomination Reward Tiers:
//       * 10 × 1★ :  5 –  8 Linh Thạch Hạ Phẩm
//       * 12 × 2★ : 10 – 14 Linh Thạch Hạ Phẩm
//       * 12 × 3★ : 16 – 22 Linh Thạch Hạ Phẩm
//       * 10 × 4★ : 25 – 30 Linh Thạch Hạ Phẩm (HARD CAP <= 30 Hạ Phẩm!)
//       *  6 × 5★ :  1 Linh Thạch Thượng Phẩm  (0 Hạ Phẩm mixed!)
//   - Each player receives their OWN private 5 contracts/day (deterministic per
//     `(playerId, dayKey)`), spread 1★->5★ (max 1 quest of 5★/day). No shared board!
// ============================================================================

export const BOUNTY_STAR_RULES = Object.freeze({
  1: { count: 10, currency: 'ha_pham', min: 5, max: 8, label: '1 Sao' },
  2: { count: 12, currency: 'ha_pham', min: 10, max: 14, label: '2 Sao' },
  3: { count: 12, currency: 'ha_pham', min: 16, max: 22, label: '3 Sao' },
  4: { count: 10, currency: 'ha_pham', min: 25, max: 30, label: '4 Sao' },
  5: { count: 6, currency: 'thuong_pham', min: 1, max: 1, label: '5 Sao' },
});

function mkBounty(id, stars, title, desc, target, amount, xp) {
  const currency = stars >= 5 ? 'thuong_pham' : 'ha_pham';
  return Object.freeze({
    id,
    stars,
    title,
    desc,
    category: 'bounty_hunt',
    target: Object.freeze({ ...target }),
    reward: Object.freeze({ currency, amount }),
    xp,
  });
}

export const BOUNTY_QUESTS_50 = Object.freeze([
  // ==================== 10 × 1★ (5 – 8 Linh Thạch Hạ Phẩm) ====================
  mkBounty('bq_01', 1, 'Dọn Bầy Sói Xanh Thảo Nguyên', 'Hạ 4 Sói Hồn Thú Xanh tại Thảo Nguyên.', { kind: 'kill_beast', regionId: 0, beastSprite: 'beast_green_wolf', count: 4 }, 5, 45),
  mkBounty('bq_02', 1, 'Săn Hươu Linh Giác', 'Hạ 4 Hươu Linh Giác tại Thảo Nguyên.', { kind: 'kill_beast', regionId: 0, beastSprite: 'beast_spirit_deer', count: 4 }, 6, 50),
  mkBounty('bq_03', 1, 'Thu Thập Cỏ Linh Khí', 'Thu thập 3 Cỏ Linh Khí Hạ Phẩm từ quái vật.', { kind: 'collect_mat', regionId: 0, materialId: 'raw_linh_grass', count: 3 }, 5, 45),
  mkBounty('bq_04', 1, 'Trừ Nhện Độc Bìa Rừng', 'Hạ 4 Nhện Độc Ngàn Năm tại Rừng Tai Ương.', { kind: 'kill_beast', regionId: 1, beastSprite: 'beast_poison_spider', count: 4 }, 7, 60),
  mkBounty('bq_05', 1, 'Gom Da Thú Rừng Sâu', 'Thu thập 3 Da Thú Thô từ yêu thú dã ngoại.', { kind: 'collect_mat', regionId: 0, materialId: 'raw_beast_hide', count: 3 }, 6, 50),
  mkBounty('bq_06', 1, 'Tuần Tra Ngoại Ô Thiên Thành', 'Hạ 5 Yêu Thú bất kỳ tại Thảo Nguyên.', { kind: 'kill_region', regionId: 0, count: 5 }, 6, 55),
  mkBounty('bq_07', 1, 'Thu Gom Quặng Sắt Thô', 'Thu thập 3 Quặng Sắt Thô từ quái hoặc mỏ đá.', { kind: 'collect_mat', regionId: 1, materialId: 'raw_iron_ore', count: 3 }, 7, 55),
  mkBounty('bq_08', 1, 'Săn Mãng Xà Rừng Sâu', 'Hạ 4 Mãng Xà Rừng Sâu tại Rừng Tai Ương.', { kind: 'kill_beast', regionId: 1, beastSprite: 'beast_python', count: 4 }, 8, 65),
  mkBounty('bq_09', 1, 'Gom Xương Thú Rừng Hoang', 'Thu thập 3 Xương Thú Thô từ yêu thú.', { kind: 'collect_mat', regionId: 1, materialId: 'raw_beast_bone', count: 3 }, 7, 60),
  mkBounty('bq_10', 1, 'Chặt Dẹp Cổ Thụ Yêu', 'Hạ 4 Cổ Thụ Yêu tại Rừng Tai Ương.', { kind: 'kill_beast', regionId: 1, beastSprite: 'beast_treant', count: 4 }, 8, 70),

  // ==================== 12 × 2★ (10 – 14 Linh Thạch Hạ Phẩm) ====================
  mkBounty('bq_11', 2, 'Săn Sói Chúa Bạch Ngân', 'Hạ 3 Sói Chúa Bạch Ngân tại Thảo Nguyên.', { kind: 'kill_beast', regionId: 0, beastSprite: 'beast_silver_wolf_king', count: 3 }, 10, 85),
  mkBounty('bq_12', 2, 'Dẹp Loạn Giao Long Nhỏ', 'Hạ 5 Giao Long Nhỏ tại Thủy Động.', { kind: 'kill_beast', regionId: 2, beastSprite: 'beast_water_dragon', count: 5 }, 11, 95),
  mkBounty('bq_13', 2, 'Phá Giáp Rùa Huyền Vũ Đá', 'Hạ 5 Rùa Huyền Vũ Đá tại Thủy Động.', { kind: 'kill_beast', regionId: 2, beastSprite: 'beast_jade_tortoise', count: 5 }, 11, 95),
  mkBounty('bq_14', 2, 'Săn Thủy Tinh Cự Ngư', 'Hạ 4 Thủy Tinh Cự Ngư tại Thủy Động.', { kind: 'kill_beast', regionId: 2, beastSprite: 'beast_crystal_fish', count: 4 }, 12, 105),
  mkBounty('bq_15', 2, 'Diệt Bọ Cạp Hỏa Diễm', 'Hạ 5 Bọ Cạp Hỏa Diễm tại Sa Mạc.', { kind: 'kill_beast', regionId: 5, beastSprite: 'beast_scorpion', count: 5 }, 12, 110),
  mkBounty('bq_16', 2, 'Truy Săn Giun Cát Khổng Lồ', 'Hạ 4 Giun Cát Khổng Lồ tại Sa Mạc.', { kind: 'kill_beast', regionId: 5, beastSprite: 'beast_sand_worm', count: 4 }, 13, 115),
  mkBounty('bq_17', 2, 'Tiêu Diệt Tà Hồn Sư Lưu Lạc', 'Hạ 3 Tà Hồn Sư ngoài thành.', { kind: 'kill_rival', regionId: 1, count: 3 }, 13, 120),
  mkBounty('bq_18', 2, 'Săn Yêu Đan Bách Niên', 'Thu thập 2 Yêu Đan từ yêu thú.', { kind: 'collect_mat', regionId: 2, materialId: 'beast_core', count: 2 }, 12, 110),
  mkBounty('bq_19', 2, 'Hợp Đồng Bách Niên Hồn Thú', 'Hạ 4 Hồn Thú từ 100 năm tuổi trở lên.', { kind: 'kill_age', regionId: 1, minAge: 100, count: 4 }, 14, 125),
  mkBounty('bq_20', 2, 'Càn Quét Bìa Rừng Tai Ương', 'Hạ 7 Yêu Thú bất kỳ tại Rừng Tai Ương.', { kind: 'kill_region', regionId: 1, count: 7 }, 11, 100),
  mkBounty('bq_21', 2, 'Thu Thập Gỗ Linh Mộc Thô', 'Thu thập 4 Gỗ Linh Mộc Thô từ yêu thú hoặc rừng.', { kind: 'collect_mat', regionId: 1, materialId: 'raw_spirit_wood', count: 4 }, 10, 90),
  mkBounty('bq_22', 2, 'Săn Nhân Sư Cát Vàng', 'Hạ 4 Nhân Sư Cát Vàng tại Sa Mạc.', { kind: 'kill_beast', regionId: 5, beastSprite: 'beast_sphinx', count: 4 }, 14, 130),

  // ==================== 12 × 3★ (16 – 22 Linh Thạch Hạ Phẩm) ====================
  mkBounty('bq_23', 3, 'Hạ Bích Ngọc Thủy Long', 'Hạ 4 Bích Ngọc Thủy Long tại Thủy Động.', { kind: 'kill_beast', regionId: 2, beastSprite: 'beast_jade_leviathan', count: 4 }, 16, 155),
  mkBounty('bq_24', 3, 'Bắn Hạ Lôi Ưng Lôi Vực', 'Hạ 5 Lôi Ưng tại Lôi Vực.', { kind: 'kill_beast', regionId: 3, beastSprite: 'beast_thunder_eagle', count: 5 }, 17, 165),
  mkBounty('bq_25', 3, 'Săn Báo Tia Chớp', 'Hạ 5 Báo Tia Chớp tại Lôi Vực.', { kind: 'kill_beast', regionId: 3, beastSprite: 'beast_thunder_panther', count: 5 }, 17, 165),
  mkBounty('bq_26', 3, 'Chấn Áp Lôi Đình Cự Tượng', 'Hạ 4 Lôi Đình Cự Tượng tại Lôi Vực.', { kind: 'kill_beast', regionId: 3, beastSprite: 'beast_thunder_elephant', count: 4 }, 18, 175),
  mkBounty('bq_27', 3, 'Trảm Ác Quỷ Sừng Đỏ', 'Hạ 6 Ác Quỷ Sừng Đỏ tại Ma Vực.', { kind: 'kill_beast', regionId: 6, beastSprite: 'beast_demon_imp', count: 6 }, 18, 180),
  mkBounty('bq_28', 3, 'Tiêu Diệt Chó Địa Ngục Ba Đầu', 'Hạ 5 Chó Địa Ngục Ba Đầu tại Ma Vực.', { kind: 'kill_beast', regionId: 6, beastSprite: 'beast_hellhound', count: 5 }, 19, 190),
  mkBounty('bq_29', 3, 'Thanh Tẩy U Minh Ảnh Ma', 'Hạ 5 U Minh Ảnh Ma tại Địa Thâm Uyên.', { kind: 'kill_beast', regionId: 7, beastSprite: 'beast_shadow_wraith', count: 5 }, 20, 200),
  mkBounty('bq_30', 3, 'Phá Đội Khô Lâu Chiến Sĩ', 'Hạ 6 Khô Lâu Chiến Sĩ tại Địa Thâm Uyên.', { kind: 'kill_beast', regionId: 7, beastSprite: 'beast_skeleton', count: 6 }, 20, 200),
  mkBounty('bq_31', 3, 'Săn Tuyết Lang Băng Vực', 'Hạ 5 Tuyết Lang tại Băng Vực.', { kind: 'kill_beast', regionId: 8, beastSprite: 'beast_snowwolf', count: 5 }, 21, 210),
  mkBounty('bq_32', 3, 'Hạ Gấu Băng Khổng Lồ', 'Hạ 4 Gấu Băng Khổng Lồ tại Băng Vực.', { kind: 'kill_beast', regionId: 8, beastSprite: 'beast_frost_bear', count: 4 }, 21, 215),
  mkBounty('bq_33', 3, 'Săn Bạch Hổ Linh Thú', 'Hạ 5 Bạch Hổ Linh Thú tại Thiên Nguyên Vực.', { kind: 'kill_beast', regionId: 4, beastSprite: 'beast_white_tiger', count: 5 }, 22, 220),
  mkBounty('bq_34', 3, 'Hợp Đồng Thiên Niên Hồn Thú', 'Hạ 3 Hồn Thú từ 1.000 năm tuổi trở lên.', { kind: 'kill_age', regionId: 3, minAge: 1000, count: 3 }, 22, 225),

  // ==================== 10 × 4★ (25 – 30 Linh Thạch Hạ Phẩm — HARD CAP <= 30!) ====================
  mkBounty('bq_35', 4, 'Săn Hoàng Sa Cự Nhân', 'Hạ 3 Hoàng Sa Cự Nhân tại Sa Mạc.', { kind: 'kill_beast', regionId: 5, beastSprite: 'beast_sand_colossus', count: 3 }, 25, 260),
  mkBounty('bq_36', 4, 'Trảm Ma Tướng Dung Nham', 'Hạ 3 Ma Tướng Dung Nham tại Ma Vực.', { kind: 'kill_beast', regionId: 6, beastSprite: 'beast_lava_general', count: 3 }, 26, 275),
  mkBounty('bq_37', 4, 'Diệt Huyết Hải Ma Tôn', 'Hạ 2 Huyết Hải Ma Tôn tại Ma Vực.', { kind: 'kill_beast', regionId: 6, beastSprite: 'beast_blood_fiend', count: 2 }, 27, 290),
  mkBounty('bq_38', 4, 'Đồ Long Địa Thâm Uyên', 'Hạ 3 Hắc Long Địa Ngục tại Địa Thâm Uyên.', { kind: 'kill_beast', regionId: 7, beastSprite: 'beast_abyss_dragon', count: 3 }, 27, 295),
  mkBounty('bq_39', 4, 'Chém Thâm Uyên Cửu Đầu Xà', 'Hạ 2 Thâm Uyên Cửu Đầu Xà tại Địa Thâm Uyên.', { kind: 'kill_beast', regionId: 7, beastSprite: 'beast_abyss_hydra', count: 2 }, 28, 310),
  mkBounty('bq_40', 4, 'Săn Băng Phượng Tinh Anh', 'Hạ 3 Băng Phượng Tinh Anh tại Băng Vực.', { kind: 'kill_beast', regionId: 8, beastSprite: 'beast_ice_phoenix', count: 3 }, 28, 315),
  mkBounty('bq_41', 4, 'Hạ Hàn Băng Cự Thần', 'Hạ 2 Hàn Băng Cự Thần tại Băng Vực.', { kind: 'kill_beast', regionId: 8, beastSprite: 'beast_frost_titan', count: 2 }, 29, 325),
  mkBounty('bq_42', 4, 'Khiêu Chiến Thiên Viên Kim Cang', 'Hạ 3 Thiên Viên Kim Cang tại Thiên Nguyên Vực.', { kind: 'kill_beast', regionId: 4, beastSprite: 'beast_celestial_ape', count: 3 }, 29, 330),
  mkBounty('bq_43', 4, 'Thợ Săn Tinh Anh Đại Lục', 'Hạ 3 Yêu Thú Tinh Anh bất kỳ trên Đại Lục hoặc Bí Cảnh.', { kind: 'kill_elite', regionId: 4, count: 3 }, 30, 340),
  mkBounty('bq_44', 4, 'Săn Linh Hạc & Kỳ Lân Non', 'Hạ 4 Kỳ Lân Non tại Thiên Nguyên Vực.', { kind: 'kill_beast', regionId: 4, beastSprite: 'beast_qilin', count: 4 }, 30, 340),

  // ==================== 6 × 5★ (1 Linh Thạch Thượng Phẩm — 0 Hạ Phẩm!) ====================
  mkBounty('bq_45', 5, 'Truy Sát Lôi Đế Thần Thú', 'Hạ 2 Lôi Đế Thần Thú tại Lôi Vực.', { kind: 'kill_beast', regionId: 3, beastSprite: 'beast_thunder_sovereign', count: 2 }, 1, 450),
  mkBounty('bq_46', 5, 'Diệt Cốt Hoàng Bất Diệt', 'Hạ 2 Cốt Hoàng Bất Diệt tại Ma Vực.', { kind: 'kill_beast', regionId: 6, beastSprite: 'beast_bone_emperor', count: 2 }, 1, 480),
  mkBounty('bq_47', 5, 'Trảm U Minh Tử Thần', 'Hạ 2 U Minh Tử Thần tại Địa Thâm Uyên.', { kind: 'kill_beast', regionId: 7, beastSprite: 'beast_nether_reaper', count: 2 }, 1, 500),
  mkBounty('bq_48', 5, 'Chinh Phạt Cổ Long Vạn Năm', 'Hạ 2 Cổ Long Vạn Năm tại Thần Vực Hỗn Nguyên.', { kind: 'kill_beast', regionId: 9, beastSprite: 'beast_ancient_dragon', count: 2 }, 1, 540),
  mkBounty('bq_49', 5, 'Truy Lùng Hỗn Độn Thần Phượng', 'Hạ 2 Hỗn Độn Thần Phượng tại Thần Vực Hỗn Nguyên.', { kind: 'kill_beast', regionId: 9, beastSprite: 'beast_chaos_phoenix', count: 2 }, 1, 560),
  mkBounty('bq_50', 5, 'Hợp Đồng Sát Boss Tầng / Boss Thế Giới', 'Hạ gục 1 Boss Thế Giới hoặc Boss Tầng Bí Cảnh.', { kind: 'kill_boss', regionId: 9, count: 1 }, 1, 600),
]);

export const BOUNTY_BY_ID = Object.freeze(
  Object.fromEntries(BOUNTY_QUESTS_50.map((q) => [q.id, q]))
);

// Deterministic FNV-1a + Mulberry32 PRNG so each (playerId, dayKey) gets its own unique private board
function hashString32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates strictly 5 unique personal bounty contracts for `(playerId, dayKey)`:
 * - Spread across stars 1★ -> 5★ (guaranteed 1×1★, 1×2★, 1×3★, 1×4★, and 1×(5★ or 3★/4★), max 1×5★).
 * - Two different `playerId`s get independent boards so nobody competes!
 */
export function rollDailyBountiesForPlayer(playerId, dayKey) {
  const seed = hashString32(`bounty50|${String(playerId || 'guest')}|${String(dayKey || '2026-01-01')}`);
  const rng = mulberry32(seed);
  const byStar = {
    1: BOUNTY_QUESTS_50.filter((q) => q.stars === 1),
    2: BOUNTY_QUESTS_50.filter((q) => q.stars === 2),
    3: BOUNTY_QUESTS_50.filter((q) => q.stars === 3),
    4: BOUNTY_QUESTS_50.filter((q) => q.stars === 4),
    5: BOUNTY_QUESTS_50.filter((q) => q.stars === 5),
  };
  const picked = [];
  const usedIds = new Set();
  const pickFrom = (star) => {
    const pool = byStar[star].filter((q) => !usedIds.has(q.id));
    if (!pool.length) return null;
    const chosen = pool[Math.floor(rng() * pool.length) % pool.length];
    usedIds.add(chosen.id);
    return chosen;
  };

  // Spread 1★ -> 5★ (strictly max 1 of 5★!)
  for (const star of [1, 2, 3, 4]) {
    const q = pickFrom(star);
    if (q) picked.push(q);
  }
  const fifthStar = rng() < 0.65 ? 5 : (rng() < 0.5 ? 4 : 3);
  const q5 = pickFrom(fifthStar);
  if (q5) picked.push(q5);

  return picked.slice(0, 5);
}
