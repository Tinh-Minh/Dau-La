// ============================================================================
// PERSONAL BOUNTY (5/DAY FROM 50 POOL) + DAILY ROUTINE QUESTS (4/DAY) +
// SECT / ACHIEVEMENT BALANCED REWARDS (`js/systems/dailyAndBountySystem.js` — v2.16.16)
//
// STRICT RULES:
//   - Bounty Board: 5 personal quests/day from `BOUNTY_QUESTS_50`, 1★->5★, 4★ <= 30 Hạ Phẩm,
//     5★ === 1 Thượng Phẩm, complete once/day, HARD RESET at 00:00:00 UTC+7.
//   - Daily Quests: 4 personal quests/day from `DAILY_QUESTS_POOL` (14 cultivation/routine
//     activities — ZERO overlap with Bounty hunting contracts!), reward strictly 10–20 Hạ Phẩm,
//     complete once/day, HARD RESET at 00:00:00 UTC+7 regardless of completion status.
//   - Sect & Achievements: Easy = 10–20 Hạ Phẩm, Hard = 5–10 Thượng Phẩm (100% single-denomination!).
// ============================================================================

import { BOUNTY_QUESTS_50, BOUNTY_BY_ID, rollDailyBountiesForPlayer } from '../data/bountyQuests50.js';
import { getCurrentDayKey } from './dailyResetClock.js';
import {
  grantSingleStoneReward,
  formatPriceOrReward,
  assertSingleStoneDenomination,
} from './currencyStore.js';
import { audio } from '../core/audio.js';

// ============================================================================
// 14 DAILY ROUTINE & CULTIVATION QUESTS (ZERO OVERLAP WITH BOUNTY HUNTING!)
// Every reward strictly 10–20 Linh Thạch Hạ Phẩm (single denomination!).
// ============================================================================
export const DAILY_QUESTS_POOL = Object.freeze([
  Object.freeze({ id: 'dq_meditate', title: 'Đả Tọa Tụ Khí', desc: 'Ngồi thiền đả tọa hấp thu Linh Mạch hoặc tĩnh tâm (1 lần).', activity: 'meditate', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 12 }), xp: 60 }),
  Object.freeze({ id: 'dq_forge', title: 'Rèn Luyện Tại Lò Rèn', desc: 'Cường hóa hoặc rèn trang bị tại Lò Rèn (1 lần).', activity: 'forge', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 15 }), xp: 75 }),
  Object.freeze({ id: 'dq_alchemy', title: 'Luyện Đan Dược Tại Đan Đường', desc: 'Khai lò luyện đan thành công hoặc thử lửa (1 lần).', activity: 'alchemy', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 16 }), xp: 80 }),
  Object.freeze({ id: 'dq_arena', title: 'Thử Sức Trên Lôi Đài', desc: 'Tham gia 1 trận giao đấu tại Lôi Đài Thiên Thành.', activity: 'arena', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 18 }), xp: 90 }),
  Object.freeze({ id: 'dq_dungeon_enter', title: 'Thám Hiểm Bí Cảnh', desc: 'Bước vào 1 Bí Cảnh bất kỳ trên Đại Lục.', activity: 'dungeon_enter', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 20 }), xp: 100 }),
  Object.freeze({ id: 'dq_dungeon_chest', title: 'Tìm Rương Cổ Bí Cảnh', desc: 'Mở 1 Rương Kho Báu bên trong Bí Cảnh.', activity: 'dungeon_chest', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 18 }), xp: 90 }),
  Object.freeze({ id: 'dq_trade_hub', title: 'Dạo Bước Trung Tâm Giao Thương', desc: 'Ghé thăm Trung Tâm Giao Thương hoặc mua/đăng vật phẩm (1 lần).', activity: 'trade_visit', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 10 }), xp: 50 }),
  Object.freeze({ id: 'dq_khinh_cong', title: 'Tu Luyện Khinh Công', desc: 'Thi triển Khinh Công phi hành hoặc lướt nhanh (1 lần).', activity: 'khinh_cong', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 10 }), xp: 50 }),
  Object.freeze({ id: 'dq_sect_care', title: 'Chăm Lo Sơn Môn', desc: 'Mở bảng quản lý Sơn Môn hoặc ghé địa phận Tông Môn (1 lần).', activity: 'sect_visit', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 14 }), xp: 70 }),
  Object.freeze({ id: 'dq_homestead', title: 'Chăm Sóc Gia Viên', desc: 'Ghé thăm Gia Viên hoặc kiểm tra nông trại linh thảo (1 lần).', activity: 'homestead_visit', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 12 }), xp: 60 }),
  Object.freeze({ id: 'dq_companion', title: 'Bồi Dưỡng Đệ Tử & Thú Cưỡi', desc: 'Huấn luyện Đệ Tử, Đồng Hành hoặc cưỡi Thú Cưỡi (1 lần).', activity: 'companion_care', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 15 }), xp: 75 }),
  Object.freeze({ id: 'dq_gather', title: 'Thu Hoạch Linh Thảo & Khoáng', desc: 'Hái Linh Thảo hoặc khai thác mỏ đá dã ngoại (2 lần).', activity: 'gather', count: 2, reward: Object.freeze({ currency: 'ha_pham', amount: 14 }), xp: 70 }),
  Object.freeze({ id: 'dq_absorb_ring', title: 'Hấp Thụ Hồn Hoàn', desc: 'Hấp thụ thành công 1 Hồn Hoàn để củng cố đạo cơ.', activity: 'absorb_ring', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 18 }), xp: 90 }),
  Object.freeze({ id: 'dq_social', title: 'Kết Giao Đạo Hữu', desc: 'Nhắn tin giao lưu, kết bạn hoặc vẫy chào đạo hữu (1 lần).', activity: 'social', count: 1, reward: Object.freeze({ currency: 'ha_pham', amount: 10 }), xp: 50 }),
]);

export const DAILY_BY_ID = Object.freeze(
  Object.fromEntries(DAILY_QUESTS_POOL.map((q) => [q.id, q]))
);

// ============================================================================
// SECT & ACHIEVEMENT MILESTONES (EASY: 10–20 HẠ PHẨM · HARD: 5–10 THƯỢNG PHẨM)
// Strictly single denomination (0 mixed rewards!)
// ============================================================================
export const SECT_AND_ACHIEVEMENTS = Object.freeze([
  // Easy milestones (10–20 Linh Thạch Hạ Phẩm)
  Object.freeze({ id: 'ach_lv_10', group: 'achievement', difficulty: 'easy', title: 'Bước Chân Trúc Cơ', desc: 'Đạt cấp độ 10 (Trúc Cơ Kỳ).', reward: Object.freeze({ currency: 'ha_pham', amount: 15 }), check: (G) => (G.P?.lv || 1) >= 10 }),
  Object.freeze({ id: 'ach_first_enh', group: 'achievement', difficulty: 'easy', title: 'Sơ Nhập Lò Rèn', desc: 'Sở hữu ít nhất 1 trang bị cường hóa +3 trở lên.', reward: Object.freeze({ currency: 'ha_pham', amount: 12 }), check: (G) => hasEquipEnhAtLeast(G.P, 3) }),
  Object.freeze({ id: 'ach_sect_join', group: 'sect', difficulty: 'easy', title: 'Khởi Dựng Tông Môn', desc: 'Sáng lập hoặc quản lý Sơn Môn của riêng bạn.', reward: Object.freeze({ currency: 'ha_pham', amount: 20 }), check: (G) => Boolean(G.P?.sect?.founded || G.myOpenWorldSect) }),
  Object.freeze({ id: 'ach_bounty_5', group: 'achievement', difficulty: 'easy', title: 'Thợ Săn Hợp Đồng', desc: 'Hoàn thành tổng cộng 5 Nhiệm Vụ Treo Thưởng.', reward: Object.freeze({ currency: 'ha_pham', amount: 20 }), check: (G) => (G.P?.bountyTotalClaimed || 0) >= 5 }),
  Object.freeze({ id: 'ach_daily_4', group: 'achievement', difficulty: 'easy', title: 'Tu Hành Chuyên Cần', desc: 'Hoàn thành đủ 4 Nhiệm Vụ Hằng Ngày trong 1 ngày.', reward: Object.freeze({ currency: 'ha_pham', amount: 18 }), check: (G) => (G.P?.dailyQuestState?.items || []).filter((i) => i.status === 'claimed').length >= 4 }),
  Object.freeze({ id: 'ach_sect_disciples_3', group: 'sect', difficulty: 'easy', title: 'Chiêu Mộ Môn Đồ', desc: 'Sơn Môn có ít nhất 3 Đệ Tử đang sinh hoạt.', reward: Object.freeze({ currency: 'ha_pham', amount: 16 }), check: (G) => ((G.P?.sect?.disciples?.length || 0) >= 3) || ((G.myOpenWorldSect?.disciple_count || 0) >= 3) }),

  // Hard long-term milestones (5–10 Linh Thạch Thượng Phẩm — 0 Hạ Phẩm!)
  Object.freeze({ id: 'ach_lv_63_ascend', group: 'achievement', difficulty: 'hard', title: 'Phi Thăng Thành Tiên', desc: 'Vượt Cửu Trọng Phi Thăng Lôi Kiếp đạt cấp độ 64+.', reward: Object.freeze({ currency: 'thuong_pham', amount: 8 }), check: (G) => (G.P?.lv || 1) >= 64 || Boolean(G.P?.ascended) }),
  Object.freeze({ id: 'ach_enh_12', group: 'achievement', difficulty: 'hard', title: 'Thần Binh Lôi Hỏa (+12)', desc: 'Cường hóa thành công 1 trang bị đạt mốc +12 trở lên.', reward: Object.freeze({ currency: 'thuong_pham', amount: 7 }), check: (G) => hasEquipEnhAtLeast(G.P, 12) }),
  Object.freeze({ id: 'ach_hidden_8', group: 'achievement', difficulty: 'hard', title: 'Chinh Phục 8 Phó Bản Ẩn', desc: 'Hoàn thành toàn bộ 8 Phó Bản Ẩn trên Đại Lục.', reward: Object.freeze({ currency: 'thuong_pham', amount: 10 }), check: (G) => Object.keys(G.hiddenDungeonsCleared || {}).length >= 8 }),
  Object.freeze({ id: 'ach_sect_tier_4', group: 'sect', difficulty: 'hard', title: 'Thiên Hạ Đệ Nhất Tông', desc: 'Nâng cấp Sơn Môn đạt cấp độ 4 trở lên.', reward: Object.freeze({ currency: 'thuong_pham', amount: 6 }), check: (G) => (G.P?.sect?.lv || G.myOpenWorldSect?.tier || 0) >= 4 }),
  Object.freeze({ id: 'ach_bounty_50', group: 'achievement', difficulty: 'hard', title: 'Đại Tông Sư Treo Thưởng', desc: 'Hoàn thành tổng cộng 50 Nhiệm Vụ Treo Thưởng.', reward: Object.freeze({ currency: 'thuong_pham', amount: 5 }), check: (G) => (G.P?.bountyTotalClaimed || 0) >= 50 }),
]);

function hasEquipEnhAtLeast(P, minEnh) {
  if (!P) return false;
  const all = [
    ...Object.values(P.eq || {}),
    ...(Array.isArray(P.bag) ? P.bag : []),
  ];
  return all.some((it) => it && Number(it.enh || 0) >= minEnh);
}

function hashStr(str) {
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

export function getPlayerQuestIdentity(G) {
  const uid = G?.user?.id || 'guest';
  const charUid = G?.P?.characterUid || G?.P?.uid || G?.P?.name || 'slot0';
  return `${uid}:${charUid}`;
}

/**
 * Generates strictly 4 unique Daily Routine Quests for `(playerId, dayKey)`.
 */
export function rollDailyQuestsForPlayer(playerId, dayKey) {
  const rng = mulberry32(hashStr(`daily4|${String(playerId || 'guest')}|${String(dayKey || '2026-01-01')}`));
  const pool = [...DAILY_QUESTS_POOL];
  const out = [];
  while (out.length < 4 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length) % pool.length;
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

/**
 * Ensures both Personal Bounty Board (5 quests) and Daily Routine Quests (4 quests)
 * are initialized and HARD-RESET the instant `currentDayKey` crosses 00:00:00 UTC+7!
 */
export function ensureDailyAndBountyState(G, explicitNowMs = null) {
  if (!G || !G.P) return { bountyState: null, dailyState: null, didReset: false };
  const P = G.P;
  const dayKey = getCurrentDayKey(explicitNowMs);
  const pid = getPlayerQuestIdentity(G);
  let didReset = false;

  // 1. Personal Bounty Board (5/day from 50-quest pool)
  if (!P.bountyBoardState || P.bountyBoardState.dayKey !== dayKey || !Array.isArray(P.bountyBoardState.items) || P.bountyBoardState.items.length !== 5) {
    const rolled = rollDailyBountiesForPlayer(pid, dayKey);
    P.bountyBoardState = {
      dayKey,
      playerId: pid,
      items: rolled.map((q) => ({
        id: q.id,
        progress: 0,
        targetCount: q.target.count,
        status: 'available', // available -> active -> ready -> claimed (1 time only!)
      })),
    };
    didReset = true;
  }

  // 2. Daily Routine Quests (4/day, auto-active so activities count right away!)
  if (!P.dailyQuestState || P.dailyQuestState.dayKey !== dayKey || !Array.isArray(P.dailyQuestState.items) || P.dailyQuestState.items.length !== 4) {
    const rolled = rollDailyQuestsForPlayer(pid, dayKey);
    P.dailyQuestState = {
      dayKey,
      playerId: pid,
      items: rolled.map((q) => ({
        id: q.id,
        progress: 0,
        targetCount: q.count,
        status: 'active', // active -> ready -> claimed (1 time only!)
      })),
    };
    didReset = true;
  }

  if (!Array.isArray(P.claimedAchievements)) P.claimedAchievements = [];

  return {
    bountyState: P.bountyBoardState,
    dailyState: P.dailyQuestState,
    dayKey,
    didReset,
  };
}

export function acceptBountyQuest(G, questId, explicitNowMs = null) {
  const { bountyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!bountyState) return { ok: false, msg: 'Chưa có nhân vật.' };
  const entry = bountyState.items.find((x) => x.id === questId);
  if (!entry) return { ok: false, msg: 'Nhiệm vụ không thuộc bảng hôm nay.' };
  if (entry.status === 'claimed') return { ok: false, msg: 'Nhiệm vụ Treo Thưởng này chỉ làm 1 lần mỗi ngày!' };
  if (entry.status === 'active' || entry.status === 'ready') return { ok: true, alreadyActive: true, entry };
  entry.status = 'active';
  G.autoSave?.();
  return { ok: true, entry, msg: `📜 Đã nhận hợp đồng [${BOUNTY_BY_ID[questId]?.title || questId}]!` };
}

export function claimBountyQuestReward(G, questId, explicitNowMs = null) {
  const { bountyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!bountyState) return { ok: false, msg: 'Chưa có nhân vật.' };
  const entry = bountyState.items.find((x) => x.id === questId);
  const def = BOUNTY_BY_ID[questId];
  if (!entry || !def) return { ok: false, msg: 'Không tìm thấy nhiệm vụ Treo Thưởng.' };
  if (entry.status === 'claimed') return { ok: false, msg: 'Bạn đã nhận thưởng nhiệm vụ này rồi (chỉ làm 1 lần/ngày).' };
  if (entry.progress < def.target.count) {
    return { ok: false, msg: `Chưa hoàn thành (${entry.progress}/${def.target.count}).` };
  }
  assertSingleStoneDenomination(def.reward);
  entry.status = 'claimed';
  G.P.bountyTotalClaimed = (G.P.bountyTotalClaimed || 0) + 1;
  grantSingleStoneReward(G.P, def.reward, `bounty_claim_${def.id}`);
  if (G.gainXP) G.gainXP(def.xp || 50);
  audio.playPickup?.();
  G.autoSave?.();
  const rewardTxt = formatPriceOrReward(def.reward);
  return {
    ok: true,
    reward: def.reward,
    xp: def.xp,
    msg: `✅ Hoàn thành Treo Thưởng [${def.title}]! Nhận ${rewardTxt} và +${def.xp} Tu Vi.`,
  };
}

export function claimDailyQuestReward(G, questId, explicitNowMs = null) {
  const { dailyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!dailyState) return { ok: false, msg: 'Chưa có nhân vật.' };
  const entry = dailyState.items.find((x) => x.id === questId);
  const def = DAILY_BY_ID[questId];
  if (!entry || !def) return { ok: false, msg: 'Không tìm thấy Nhiệm Vụ Hằng Ngày.' };
  if (entry.status === 'claimed') return { ok: false, msg: 'Bạn đã nhận thưởng Nhiệm Vụ Hằng Ngày này rồi.' };
  if (entry.progress < def.count) {
    return { ok: false, msg: `Chưa hoàn thành (${entry.progress}/${def.count}).` };
  }
  assertSingleStoneDenomination(def.reward);
  entry.status = 'claimed';
  grantSingleStoneReward(G.P, def.reward, `daily_claim_${def.id}`);
  if (G.gainXP) G.gainXP(def.xp || 50);
  audio.playPickup?.();
  G.autoSave?.();
  const rewardTxt = formatPriceOrReward(def.reward);
  return {
    ok: true,
    reward: def.reward,
    xp: def.xp,
    msg: `☀️ Hoàn thành Nhiệm Vụ Hằng Ngày [${def.title}]! Nhận ${rewardTxt} và +${def.xp} Tu Vi.`,
  };
}

export function claimAchievementReward(G, achId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  ensureDailyAndBountyState(G);
  const def = SECT_AND_ACHIEVEMENTS.find((a) => a.id === achId);
  if (!def) return { ok: false, msg: 'Không tìm thấy mốc thành tựu / Sơn Môn.' };
  if (G.P.claimedAchievements.includes(achId)) {
    return { ok: false, msg: 'Mốc thưởng này đã nhận rồi!' };
  }
  if (!def.check(G)) {
    return { ok: false, msg: `Chưa đạt điều kiện: ${def.desc}` };
  }
  assertSingleStoneDenomination(def.reward);
  G.P.claimedAchievements.push(achId);
  grantSingleStoneReward(G.P, def.reward, `achievement_${achId}`);
  audio.playPickup?.();
  G.autoSave?.();
  const rewardTxt = formatPriceOrReward(def.reward);
  return {
    ok: true,
    reward: def.reward,
    msg: `🏆 Nhận thưởng [${def.title}]: +${rewardTxt}!`,
  };
}

// ============================================================================
// REAL GAMEPLAY PROGRESS HOOKS (BOUNTY HUNTS & DAILY ROUTINES)
// ============================================================================
export function recordBountyEnemyKill(G, enemy, explicitNowMs = null) {
  if (!G || !G.P || !enemy) return 0;
  const { bountyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!bountyState) return 0;
  let updated = 0;
  const eSprite = String(enemy.sprite || '');
  const eRegion = Number(enemy.regionId);
  const eAge = Number(enemy.age || 0);

  for (const entry of bountyState.items) {
    if (entry.status !== 'active') continue;
    const def = BOUNTY_BY_ID[entry.id];
    if (!def) continue;
    const tg = def.target;
    let hit = false;
    if (tg.kind === 'kill_beast' && eSprite === tg.beastSprite) hit = true;
    else if (tg.kind === 'kill_region' && eRegion === tg.regionId) hit = true;
    else if (tg.kind === 'kill_rival' && enemy.t === 'rival') hit = true;
    else if (tg.kind === 'kill_age' && eAge >= (tg.minAge || 100)) hit = true;
    else if (tg.kind === 'kill_elite' && Boolean(enemy.elite)) hit = true;
    else if (tg.kind === 'kill_boss' && Boolean(enemy.boss)) hit = true;

    if (hit && entry.progress < tg.count) {
      entry.progress += 1;
      updated += 1;
      if (entry.progress >= tg.count) {
        entry.status = 'ready';
        G.say?.(`📜 Hợp đồng Treo Thưởng "${def.title}" hoàn thành! Mở Nhật Ký Nhiệm Vụ để nhận ${formatPriceOrReward(def.reward)}.`, 4.5);
        audio.playPickup?.();
      }
    }
  }
  return updated;
}

export function recordBountyMaterialCollected(G, materialId, qty = 1, explicitNowMs = null) {
  if (!G || !G.P || !materialId) return 0;
  const { bountyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!bountyState) return 0;
  let updated = 0;
  const addQty = Math.max(1, Math.floor(Number(qty) || 1));
  for (const entry of bountyState.items) {
    if (entry.status !== 'active') continue;
    const def = BOUNTY_BY_ID[entry.id];
    if (!def || def.target.kind !== 'collect_mat') continue;
    if (def.target.materialId === materialId && entry.progress < def.target.count) {
      entry.progress = Math.min(def.target.count, entry.progress + addQty);
      updated += 1;
      if (entry.progress >= def.target.count) {
        entry.status = 'ready';
        G.say?.(`📜 Hợp đồng Treo Thưởng "${def.title}" hoàn thành! Nhận ${formatPriceOrReward(def.reward)}.`, 4.5);
        audio.playPickup?.();
      }
    }
  }
  return updated;
}

export function recordDailyActivity(G, activityKey, amount = 1, explicitNowMs = null) {
  if (!G || !G.P || !activityKey) return 0;
  const { dailyState } = ensureDailyAndBountyState(G, explicitNowMs);
  if (!dailyState) return 0;
  let updated = 0;
  const add = Math.max(1, Math.floor(Number(amount) || 1));
  for (const entry of dailyState.items) {
    if (entry.status !== 'active') continue;
    const def = DAILY_BY_ID[entry.id];
    if (!def || def.activity !== activityKey) continue;
    if (entry.progress < def.count) {
      entry.progress = Math.min(def.count, entry.progress + add);
      updated += 1;
      if (entry.progress >= def.count) {
        entry.status = 'ready';
        G.say?.(`☀️ Nhiệm Vụ Hằng Ngày "${def.title}" hoàn thành! Nhận ngay ${formatPriceOrReward(def.reward)}.`, 4.0);
        audio.playPickup?.();
      }
    }
  }
  return updated;
}

export { BOUNTY_QUESTS_50, BOUNTY_BY_ID, rollDailyBountiesForPlayer };
