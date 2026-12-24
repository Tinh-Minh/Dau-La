// ============================================================================
// 15-MINUTE TIMED PORTAL SCHEDULER, GLOBAL SERVER ANNOUNCEMENTS & ANTI-CHEAT SETTLEMENT (v1.8.8)
//
// Synced 100% via getSyncedWorldNowMs() so every online player sees the EXACT
// same 15-minute gate countdown, capacity (30/15/20/25/40) and server broadcasts.
// Connects seamlessly to Supabase RPCs (Migration 007) when ready, with a
// strictly identical deterministic local-verification engine for unit tests & fallback.
// ============================================================================

import { getSyncedWorldNowMs } from '../core/worldClock.js';
import { DUNGEONS_100, DUNGEONS_100_BY_ID, DUNGEON_TIER_SPECS, DUNGEON_GATE_DURATION_MS } from '../data/dungeons100.js';

let _transport = null;
const _liveInstances = new Map(); // dungeonId -> active instance object
const _notifiedInstanceIds = new Set(); // Per-session RAM dedup lock
let _announcedOpenWaveKey = null;       // Single consolidated banner wave key
let _bannerTriggerCount = 0;
let _activeBanner = null;
let _lastPollTs = 0;

export function setDungeon100Transport(transport) {
  _transport = transport || null;
}

export function resetDungeonBannerSession() {
  _notifiedInstanceIds.clear();
  _announcedOpenWaveKey = null;
  _bannerTriggerCount = 0;
  _activeBanner = null;
  _lastPollTs = 0;
}

export function getDungeonBannerStats() {
  return {
    announcedOpenWaveKey: _announcedOpenWaveKey,
    notifiedCount: _notifiedInstanceIds.size,
    bannerTriggerCount: _bannerTriggerCount,
    activeBanner: _activeBanner,
  };
}

export function getActiveGlobalPortalBanner(nowMs = getSyncedWorldNowMs()) {
  if (!_activeBanner) return null;
  if (nowMs >= _activeBanner.expiresAt) return null;
  return _activeBanner;
}

export function dismissGlobalPortalBanner() {
  _activeBanner = null;
}

/**
 * Consolidates ALL currently open Dungeons into ONE concise summary banner string.
 */
export function buildConsolidatedOpenBannerText(openList) {
  if (!Array.isArray(openList) || openList.length === 0) return '';
  const sorted = [...openList].sort((a, b) => (b.dungeon.tier - a.dungeon.tier) || (a.dungeon.seq - b.dungeon.seq));
  const top2 = sorted.slice(0, 2).map((x) => `[${x.dungeon.name} (Bậc ${x.dungeon.tier})]`);
  const rest = sorted.length - top2.length;
  const moreStr = rest > 0 ? ` (+${rest} bí cảnh khác)` : '';
  return `🌀 Bí Cảnh Đang Mở: ${top2.join(', ')}${moreStr} — Bấm để xem chi tiết`;
}

/**
 * Deterministic global schedule for any of the 100 Dungeons based on server epoch time.
 * Guarantees several dungeons across ALL 5 tiers (including High-Tier T4/T5) are always
 * open on an exact 15-minute countdown cycle synced identically across all players!
 */
export function getDungeonScheduleWindow(dungeonDef, nowMs = getSyncedWorldNowMs()) {
  const intervalMs = Math.max(20, dungeonDef.openIntervalMin || 30) * 60 * 1000;
  const offsetMs = (dungeonDef.scheduleOffsetMin || 0) * 60 * 1000;
  const shifted = Math.max(0, nowMs + offsetMs);
  const cycleIdx = Math.floor(shifted / intervalMs);
  const cycleStartMs = cycleIdx * intervalMs - offsetMs;
  const gateClosesMs = cycleStartMs + DUNGEON_GATE_DURATION_MS;
  const nextOpenMs = cycleStartMs + intervalMs;
  const isWithinWindow = nowMs >= cycleStartMs && nowMs < gateClosesMs;
  return {
    cycleIdx,
    openedAtMs: cycleStartMs,
    gateClosesAtMs: gateClosesMs,
    nextOpenAtMs: nextOpenMs,
    isWithinWindow,
    remainingOpenMs: isWithinWindow ? Math.max(0, gateClosesMs - nowMs) : 0,
    untilNextOpenMs: isWithinWindow ? 0 : Math.max(0, nextOpenMs - nowMs),
  };
}

/**
 * Pure deterministic Portal Instance factory (exact mirror of PostgreSQL dungeon_instances).
 */
export function createPortalInstance(dungeonId, nowMs = getSyncedWorldNowMs(), idOverride = null) {
  const def = DUNGEONS_100_BY_ID[dungeonId];
  if (!def) return null;
  const inst = {
    id: idOverride || `inst_${dungeonId}_${Math.floor(nowMs / 1000)}`,
    dungeon_id: def.id,
    dungeon_name: def.name,
    tier: def.tier,
    max_players: def.maxPlayers,
    player_count: 0,
    status: 'open_recruiting',
    opened_at_ms: nowMs,
    gate_closes_at_ms: nowMs + DUNGEON_GATE_DURATION_MS,
    closed_reason: null,
    started_at_ms: null,
    cleared_at_ms: null,
    current_floor: 1,
    max_floors: def.floors,
    floor_started_at_ms: nowMs,
    participants: new Map(), // user_id -> participant record
    claimedUserIds: new Set(),
    cheatFlags: [],
  };
  return inst;
}

/**
 * Sweep gate status strictly against server clock nowMs & max_players capacity.
 */
export function syncPortalInstanceState(inst, nowMs = getSyncedWorldNowMs()) {
  if (!inst || inst.status !== 'open_recruiting') return inst;
  if (inst.player_count >= inst.max_players) {
    inst.status = 'closed_running';
    inst.closed_reason = 'full';
    inst.started_at_ms = inst.started_at_ms || nowMs;
  } else if (nowMs >= inst.gate_closes_at_ms) {
    inst.status = inst.player_count > 0 ? 'closed_running' : 'failed';
    inst.closed_reason = 'timeout_15m';
    if (inst.player_count > 0) inst.started_at_ms = inst.started_at_ms || nowMs;
  }
  return inst;
}

/**
 * Build the exact Global Server Broadcast text when a Dungeon portal opens!
 */
export function formatPortalOpenAnnouncement(dungeonDef) {
  if (!dungeonDef) return '';
  if (dungeonDef.tier >= 4) {
    return `🔥 [Thông Báo Toàn Server] Bí Cảnh Cấp Cao [${dungeonDef.name}] (Bậc ${dungeonDef.tier}) đã mở cửa! Thời gian vào cổng: 15 phút (Tối đa ${dungeonDef.maxPlayers} người) — Đủ người hoặc hết 15 phút cổng sẽ lập tức đóng!`;
  }
  return `🌀 [Thông Báo Bí Cảnh] [${dungeonDef.name}] (Bậc ${dungeonDef.tier}) đã mở cửa trong 15 phút (Tối đa ${dungeonDef.maxPlayers} người)! Nhanh chóng báo danh trước khi cổng đóng!`;
}

/**
 * Atomic Portal Entry with strict 15-minute expiration + IMMEDIATE closure on reaching max_players!
 */
export function enterPortalInstance(inst, { userId, playerName = 'Tu Sĩ', combatPower = 250, lv = 1 }, nowMs = getSyncedWorldNowMs()) {
  if (!inst) return { ok: false, code: 'NOT_FOUND', error: 'Không tìm thấy phiên Bí Cảnh.' };
  syncPortalInstanceState(inst, nowMs);

  if (inst.participants.has(userId)) {
    return { ok: true, rejoined: true, instance: inst };
  }
  if (inst.status !== 'open_recruiting') {
    const code = inst.closed_reason === 'full' ? 'PORTAL_FULL' : 'PORTAL_CLOSED';
    const error = inst.closed_reason === 'full'
      ? `Bí Cảnh đã đủ ${inst.max_players}/${inst.max_players} người và lập tức đóng cổng!`
      : 'Đã hết 15 phút mở cổng! Cổng Bí Cảnh đã đóng.';
    return { ok: false, code, error };
  }
  if (inst.player_count >= inst.max_players) {
    syncPortalInstanceState(inst, nowMs);
    return { ok: false, code: 'PORTAL_FULL', error: `Bí Cảnh đã đủ ${inst.max_players}/${inst.max_players} người!` };
  }

  inst.participants.set(userId, {
    user_id: userId,
    player_name: playerName,
    combat_power_snapshot: Math.max(100, Math.round(combatPower || (lv * 185))),
    damage_dealt: 0,
    damage_tanked: 0,
    healing_done: 0,
    contribution_score: 0,
    revives_used: 0,
    is_killer: false,
    joined_at_ms: nowMs,
  });
  inst.player_count = inst.participants.size;
  if (!inst.started_at_ms) inst.started_at_ms = nowMs;

  // HARD RULE: Close portal IMMEDIATELY once player_count reaches max_players (even before 15m ends)!
  let closedOnFull = false;
  if (inst.player_count >= inst.max_players) {
    inst.status = 'closed_running';
    inst.closed_reason = 'full';
    inst.started_at_ms = nowMs;
    closedOnFull = true;
  }
  return { ok: true, closedOnFull, instance: inst };
}

/**
 * Strict sequential floor progression (prevents skipping floors OR going backward to re-farm bosses!).
 */
export function advancePortalFloor(inst, userId, floorCleared, nowMs = getSyncedWorldNowMs()) {
  if (!inst) return { ok: false, code: 'NOT_FOUND', error: 'Không tìm thấy phiên.' };
  if (!inst.participants.has(userId)) return { ok: false, code: 'NOT_PARTICIPANT', error: 'Bạn không thuộc phiên này.' };
  if (inst.status !== 'open_recruiting' && inst.status !== 'closed_running') {
    return { ok: false, code: 'INVALID_STATE', error: 'Phiên Bí Cảnh đã kết thúc.' };
  }
  if (floorCleared !== inst.current_floor) {
    return {
      ok: false,
      code: 'INVALID_FLOOR_SEQUENCE',
      error: `Chỉ được vượt tuần tự Tầng ${inst.current_floor} (cấm nhảy cóc hoặc quay lại tầng cũ farm Boss).`,
    };
  }
  if (inst.current_floor >= inst.max_floors) {
    return { ok: false, code: 'AT_FINAL_FLOOR', error: 'Đã ở tầng cuối cùng.' };
  }
  inst.current_floor += 1;
  inst.floor_started_at_ms = nowMs;
  return { ok: true, current_floor: inst.current_floor, max_floors: inst.max_floors };
}

/**
 * Exact probability roller mirroring PostgreSQL app_private.dungeon_roll_chest_rarity().
 */
export function rollDungeonRewardRarity(tier, rewardTier, rng = Math.random) {
  const spec = DUNGEON_TIER_SPECS[tier] || DUNGEON_TIER_SPECS[1];
  const table = rewardTier === 'main_chest'
    ? spec.mainChestRates
    : rewardTier === 'top_4_10'
      ? spec.top4to10Rates
      : rewardTier === 'top_11_40'
        ? spec.top11to40Rates
        : null;
  if (!table) return 'none';

  const r = rng() * 100;
  let acc = 0;
  for (const key of ['common', 'rare', 'high', 'epic', 'divine']) {
    acc += table[key] || 0;
    if (r < acc) return key;
  }
  return 'common';
}

/**
 * Server-authoritative Reward Settlement & Anti-Cheat Validator (exact mirror of RPC 4):
 *  - Anti-double-claim per (instance_id, user_id)
 *  - Anti-Fake-DPS & Anti-1-Hit (elapsed < minClearSec OR dmg > power * elapsed * 18 -> cheat_revoked + cheatFlags)
 *  - Fair Score: damage_dealt + floor(damage_tanked * 0.25) + floor(healing_done * 0.35)
 *  - Anti-AFK: score < ceil(bossMaxHp * 0.01) -> afk_zero (0 reward)
 *  - Anti-KS: killer needs damage_dealt >= ceil(bossMaxHp * 0.03) for Main Chest
 *  - Anti-Double-Chest: Top 1-3 killer gets 1 Main Chest + Trảm Thủ Gold Bonus (NEVER 2 chests!)
 */
export function settlePortalRewards(inst, {
  claimerUserId,
  contributions = [],
  killerUserId = null,
  bossMaxHp = 100000,
  nowMs = getSyncedWorldNowMs(),
  rng = Math.random,
}) {
  if (!inst) return { ok: false, code: 'NOT_FOUND', error: 'Không tìm thấy phiên.' };
  if (claimerUserId && inst.claimedUserIds.has(claimerUserId)) {
    return { ok: false, code: 'ALREADY_CLAIMED', error: 'Bạn đã nhận thưởng phiên Bí Cảnh này rồi!' };
  }

  const safeBossHp = Math.max(1000, Math.round(bossMaxHp || 100000));
  const afkMin = Math.ceil(safeBossHp * 0.01);
  const ksMin = Math.ceil(safeBossHp * 0.03);
  const elapsedSec = Math.max(0.5, (nowMs - (inst.started_at_ms || inst.opened_at_ms)) / 1000);
  const minClearSec = Math.max(20, inst.max_floors * 3.5);

  for (const c of contributions) {
    const part = inst.participants.get(c.user_id);
    if (!part) continue;
    part.damage_dealt = Math.max(0, Math.round(c.damage_dealt || 0));
    part.damage_tanked = Math.max(0, Math.round(c.damage_tanked || 0));
    part.healing_done = Math.max(0, Math.round(c.healing_done || 0));
    part.contribution_score = part.damage_dealt + Math.floor(part.damage_tanked * 0.25) + Math.floor(part.healing_done * 0.35);
    part.is_killer = part.user_id === killerUserId;
  }

  const ranked = [...inst.participants.values()].sort(
    (a, b) => (b.contribution_score - a.contribution_score) || (b.damage_dealt - a.damage_dealt) || (a.joined_at_ms - b.joined_at_ms)
  );

  const leaderboard = [];
  let myClaim = null;

  for (let i = 0; i < ranked.length; i++) {
    const part = ranked[i];
    const rank = i + 1;
    const maxAllowedDmg = Math.max(50000, Math.floor(part.combat_power_snapshot * elapsedSec * 18));

    let rewardTier = 'top_11_40';
    let itemRarity = 'none';
    let gold = 0;
    let pills = 0;
    let killerBonusGold = 0;
    const killerQualified = Boolean(part.is_killer && part.damage_dealt >= ksMin);

    if (elapsedSec < minClearSec || part.damage_dealt > maxAllowedDmg) {
      rewardTier = 'cheat_revoked';
      inst.cheatFlags.push({
        user_id: part.user_id,
        flag_code: 'DUNGEON_FAKE_DPS_OR_ONEHIT',
        elapsedSec,
        minClearSec,
        damage_dealt: part.damage_dealt,
        maxAllowedDmg,
      });
    } else if (part.contribution_score < afkMin) {
      rewardTier = 'afk_zero';
    } else if (rank <= 3) {
      rewardTier = 'main_chest';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'main_chest', rng);
      killerBonusGold = killerQualified ? 300 * inst.tier : 0;
      gold = 400 * inst.tier + killerBonusGold;
      pills = 3 + inst.tier;
    } else if (killerQualified) {
      rewardTier = 'main_chest';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'main_chest', rng);
      gold = 350 * inst.tier;
      pills = 2 + inst.tier;
    } else if (rank <= 10) {
      rewardTier = 'top_4_10';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'top_4_10', rng);
      gold = 260 * inst.tier;
      pills = 2 + inst.tier;
    } else {
      rewardTier = 'top_11_40';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'top_11_40', rng);
      gold = 140 * inst.tier;
      pills = 1 + inst.tier;
    }

    const row = {
      rank,
      user_id: part.user_id,
      player_name: part.player_name,
      damage_dealt: part.damage_dealt,
      damage_tanked: part.damage_tanked,
      healing_done: part.healing_done,
      contribution_score: part.contribution_score,
      is_killer: part.is_killer,
      killer_qualified: killerQualified,
      reward_tier: rewardTier,
      chest_count: rewardTier === 'main_chest' ? 1 : 0, // HARD LOCK: NEVER > 1 main chest!
      item_rarity: itemRarity,
      gold,
      killer_bonus_gold: killerBonusGold,
      pills,
    };
    leaderboard.push(row);
    inst.claimedUserIds.add(part.user_id);
    if (part.user_id === claimerUserId) myClaim = row;
  }

  inst.status = 'cleared';
  inst.cleared_at_ms = nowMs;
  return { ok: true, instance_id: inst.id, my_claim: myClaim, leaderboard, cheatFlags: inst.cheatFlags };
}

/**
 * Sync active portals for UI & trigger Global Server Announcements when High-Tier (Bậc 4/5) or scheduled portals open!
 */
export function getPortalStatusForDungeon(dungeonDef, nowMs = getSyncedWorldNowMs()) {
  const existing = _liveInstances.get(dungeonDef.id);
  if (existing) {
    syncPortalInstanceState(existing, nowMs);
    if (existing.status === 'open_recruiting') {
      return {
        isOpen: true,
        instance: existing,
        playerCount: existing.player_count,
        maxPlayers: existing.max_players,
        remainingMs: Math.max(0, existing.gate_closes_at_ms - nowMs),
        untilNextOpenMs: 0,
        status: 'open_recruiting',
      };
    }
    if (existing.status === 'closed_running' && nowMs < existing.gate_closes_at_ms + 5 * 60 * 1000) {
      return {
        isOpen: false,
        instance: existing,
        playerCount: existing.player_count,
        maxPlayers: existing.max_players,
        remainingMs: 0,
        untilNextOpenMs: getDungeonScheduleWindow(dungeonDef, nowMs).untilNextOpenMs,
        status: 'closed_running',
        closedReason: existing.closed_reason,
      };
    }
  }

  const win = getDungeonScheduleWindow(dungeonDef, nowMs);
  if (win.isWithinWindow) {
    const inst = createPortalInstance(dungeonDef.id, win.openedAtMs, `sched_${dungeonDef.id}_${win.cycleIdx}`);
    _liveInstances.set(dungeonDef.id, inst);
    return {
      isOpen: true,
      instance: inst,
      playerCount: inst.player_count,
      maxPlayers: inst.max_players,
      remainingMs: Math.max(0, inst.gate_closes_at_ms - nowMs),
      untilNextOpenMs: 0,
      status: 'open_recruiting',
    };
  }

  return {
    isOpen: false,
    instance: null,
    playerCount: 0,
    maxPlayers: dungeonDef.maxPlayers,
    remainingMs: 0,
    untilNextOpenMs: win.untilNextOpenMs,
    status: 'scheduled',
  };
}

export function getCurrentlyOpenDungeons(nowMs = getSyncedWorldNowMs()) {
  const open = [];
  for (let i = 0; i < DUNGEONS_100.length; i++) {
    const d = DUNGEONS_100[i];
    const st = getPortalStatusForDungeon(d, nowMs);
    if (st.isOpen) open.push({ dungeon: d, status: st });
  }
  return open;
}

/**
 * Tick scheduler in game loop: emits STRICTLY ONE consolidated summary banner per wave
 * (NEVER spams per dungeon, NEVER repeats on polling, Realtime UPDATEs, or map transitions!).
 */
export function tickDungeonPortalScheduler(G, nowMs = getSyncedWorldNowMs(), opts = {}) {
  if (!G || !G.P) return false;
  if (!opts.force && nowMs - _lastPollTs < 4000) return false;
  _lastPollTs = nowMs;

  const openList = Array.isArray(opts.openListOverride) ? opts.openListOverride : getCurrentlyOpenDungeons(nowMs);
  if (openList.length > 0) {
    // Stable wave key locked to 15-minute server wave window & unnotified open instances
    const waveBucket = Math.floor(nowMs / (15 * 60 * 1000));
    const waveKey = `wave_${waveBucket}`;
    const hasUnnotified = openList.some((x) => {
      const iid = x?.status?.instance?.id || x?.dungeon?.id;
      return iid && !_notifiedInstanceIds.has(iid);
    });

    // HARD ANTI-SPAM LOCK: Fire STRICTLY ONCE per wave! Never re-fire on poll, UPDATE, or map change!
    if (hasUnnotified && _announcedOpenWaveKey !== waveKey) {
      _announcedOpenWaveKey = waveKey;
      for (const x of openList) {
        const iid = x?.status?.instance?.id || x?.dungeon?.id;
        if (iid) _notifiedInstanceIds.add(iid);
      }
      const sorted = [...openList].sort((a, b) => (b.dungeon.tier - a.dungeon.tier));
      const lead = sorted[0];
      const summaryText = buildConsolidatedOpenBannerText(openList);
      _bannerTriggerCount += 1;
      _activeBanner = {
        waveKey,
        dungeonId: lead.dungeon.id,
        dungeonName: lead.dungeon.name,
        tier: lead.dungeon.tier,
        openCount: openList.length,
        maxPlayers: lead.dungeon.maxPlayers,
        gateClosesAtMs: lead.status?.instance?.gate_closes_at_ms || (nowMs + DUNGEON_GATE_DURATION_MS),
        text: summaryText,
        expiresAt: nowMs + 6000, // Auto-hide smoothly after 6s!
      };
      // Note: Do NOT spam world_chat_messages DB rows per client or per dungeon!
    } else if (_announcedOpenWaveKey === waveKey) {
      // Silently absorb any new instances in the same wave without re-popping banner
      for (const x of openList) {
        const iid = x?.status?.instance?.id || x?.dungeon?.id;
        if (iid) _notifiedInstanceIds.add(iid);
      }
    }
  }

  // Optionally sync with live Supabase dungeon_instances when Migration 007 schema marker is active
  if (_transport && typeof _transport.fetchOpenInstances === 'function') {
    _transport.fetchOpenInstances().then((rows) => {
      if (!Array.isArray(rows)) return;
      for (const row of rows) {
        if (!row || !row.dungeon_id) continue;
        const cur = _liveInstances.get(row.dungeon_id);
        const mapped = {
          id: row.id,
          dungeon_id: row.dungeon_id,
          dungeon_name: row.dungeon_name,
          tier: row.tier,
          max_players: row.max_players,
          player_count: row.player_count,
          status: row.status,
          opened_at_ms: Date.parse(row.opened_at) || nowMs,
          gate_closes_at_ms: Date.parse(row.gate_closes_at) || (nowMs + DUNGEON_GATE_DURATION_MS),
          closed_reason: row.closed_reason || null,
          started_at_ms: row.started_at ? Date.parse(row.started_at) : null,
          current_floor: row.current_floor || 1,
          max_floors: row.max_floors || 8,
          participants: cur ? cur.participants : new Map(),
          claimedUserIds: cur ? cur.claimedUserIds : new Set(),
          cheatFlags: [],
          isRemote: true,
        };
        _liveInstances.set(row.dungeon_id, mapped);
        // Never re-trigger banner on UPDATEs (e.g. player_count changing)
        if (_announcedOpenWaveKey) _notifiedInstanceIds.add(mapped.id);
      }
    }).catch(() => {});
  }
  return _bannerTriggerCount > 0;
}

export async function requestEnterDungeon100Portal(G, dungeonId) {
  const def = DUNGEONS_100_BY_ID[dungeonId];
  if (!def || !G || !G.P) return { ok: false, error: 'Bí Cảnh không hợp lệ.' };
  const nowMs = getSyncedWorldNowMs();
  const st = getPortalStatusForDungeon(def, nowMs);
  if (!st.isOpen || !st.instance) {
    return { ok: false, code: 'PORTAL_CLOSED', error: `Cổng [${def.name}] hiện đã đóng! Vui lòng chờ đợt mở cổng tiếp theo.` };
  }

  // Try Server-Authoritative Supabase RPC first if Migration 007 is live on DB
  if (_transport && typeof _transport.syncOrOpenAndEnter === 'function') {
    try {
      const remote = await _transport.syncOrOpenAndEnter(def);
      if (remote && remote.ok && remote.instance) {
        const inst = createPortalInstance(def.id, Date.parse(remote.instance.opened_at) || nowMs, remote.instance.id);
        inst.player_count = remote.instance.player_count;
        inst.status = remote.instance.status;
        inst.closed_reason = remote.instance.closed_reason;
        inst.isRemote = true;
        _liveInstances.set(def.id, inst);
        enterPortalInstance(inst, {
          userId: G.user?.id || 'local_self',
          playerName: G.P.name,
          combatPower: (G.P.lv || 1) * 185 + (G.P.atk || 25) * 6,
          lv: G.P.lv || 1,
        }, nowMs);
        return { ok: true, instance: inst, dungeonDef: def };
      }
      if (remote && remote.ok === false && (remote.code === 'PORTAL_FULL' || remote.code === 'PORTAL_CLOSED' || remote.code === 'DAILY_LIMIT')) {
        return remote;
      }
    } catch { /* fallback to synced local instance */ }
  }

  const res = enterPortalInstance(st.instance, {
    userId: G.user?.id || 'local_self',
    playerName: G.P.name,
    combatPower: (G.P.lv || 1) * 185 + (G.P.atk || 25) * 6,
    lv: G.P.lv || 1,
  }, nowMs);
  if (!res.ok) return res;
  return { ok: true, instance: st.instance, dungeonDef: def };
}

export async function requestAdvanceDungeon100Floor(G, inst, floorCleared) {
  const nowMs = getSyncedWorldNowMs();
  const userId = G?.user?.id || 'local_self';
  if (_transport && inst?.isRemote && typeof _transport.advanceFloor === 'function') {
    try {
      const r = await _transport.advanceFloor(inst.id, floorCleared);
      if (r && r.ok) {
        inst.current_floor = r.current_floor;
        return r;
      }
    } catch { /* fallback */ }
  }
  return advancePortalFloor(inst, userId, floorCleared, nowMs);
}

export async function requestClaimDungeon100Rewards(G, inst, contributions, killerUserId, bossMaxHp) {
  const nowMs = getSyncedWorldNowMs();
  const userId = G?.user?.id || 'local_self';
  if (_transport && inst?.isRemote && typeof _transport.submitAndClaim === 'function') {
    try {
      const r = await _transport.submitAndClaim(inst.id, contributions, killerUserId, bossMaxHp);
      if (r && r.ok) return r;
      if (r && r.code === 'ALREADY_CLAIMED') return r;
    } catch { /* fallback */ }
  }
  return settlePortalRewards(inst, {
    claimerUserId: userId,
    contributions,
    killerUserId,
    bossMaxHp,
    nowMs,
  });
}

export function formatCountdownMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

