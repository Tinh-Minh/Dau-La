// ============================================================================
// 15-MINUTE TIMED PORTAL SCHEDULER, GLOBAL SERVER ANNOUNCEMENTS & ANTI-CHEAT SETTLEMENT (v1.8.8)
//
// Synced 100% via getSyncedWorldNowMs() so every online player sees the EXACT
// same 15-minute gate countdown, capacity (30/15/20/25/40) and server broadcasts.
// Connects seamlessly to Supabase RPCs (Migration 007) when ready, with a
// strictly identical deterministic local-verification engine for unit tests & fallback.
// ============================================================================

import { getSyncedWorldNowMs, getSyncedServerNow, applyServerNowSample } from '../core/worldClock.js';
import { DUNGEONS_100, DUNGEONS_100_BY_ID, DUNGEON_TIER_SPECS, DUNGEON_GATE_DURATION_MS } from '../data/dungeons100.js';
import { addItemToBag, makeRareSkillBook } from '../config/items.js';
import { pushLocalSystemMessage } from '../services/chatService.js';
import { showToast } from '../core/uiManager.js';

export { getSyncedServerNow };

const DUNGEON_BY_SEQ = Object.fromEntries(DUNGEONS_100.map((d) => [d.seq, d]));

let _transport = null;
let _occupancyBroadcaster = null;
let _lobbyRefreshCb = null;
const _liveInstances = new Map(); // dungeonId -> active instance object
const _dungeonOccupancyStore = new Map(); // dungeonSeq (1..100) -> { activeCount, cycleKey, members, updatedAt }
let _activeJoinedOccupancy = null; // { dungeonSeq, dungeonKey, dungeonName, cycleKey, maxPlayers }
let _heartbeatTimer = null;
let _lastSnapshotSyncAt = 0;
let _snapshotInFlight = null;
let _pgResyncTimer = null;

const _notifiedInstanceIds = new Set(); // Per-session RAM dedup lock (banner)
const announcedDungeonInstanceIds = new Set(); // Per-session RAM dedup lock (System Chat 2-Beat)
let _loginSnapshotEmitted = false;
let _loginSnapshotInFlight = false;
let _announcedOpenWaveKey = null;       // Single consolidated banner wave key
let _bannerTriggerCount = 0;
let _activeBanner = null;
let _lastPollTs = 0;

export function setDungeon100Transport(transport) {
  _transport = transport || null;
}

export function setDungeonOccupancyBroadcaster(fn) {
  _occupancyBroadcaster = typeof fn === 'function' ? fn : null;
}

export function registerDungeonLobbyUiRefresh(fn) {
  _lobbyRefreshCb = typeof fn === 'function' ? fn : null;
}

function notifyLobbyUiRefresh() {
  if (typeof _lobbyRefreshCb === 'function') {
    try { _lobbyRefreshCb(); } catch { /* ignore */ }
  }
}

export function getDungeonCycleKey(dungeonDef, nowMs = getSyncedServerNow()) {
  if (!dungeonDef) return '';
  const win = getDungeonScheduleWindow(dungeonDef, nowMs);
  return `sched_${dungeonDef.id}_${win.cycleIdx}`;
}

export function getDungeonOccupancySnapshot() {
  const out = {};
  for (const [seq, rec] of _dungeonOccupancyStore.entries()) {
    out[seq] = { ...rec };
  }
  return out;
}

export function getAuthoritativeDungeonCount(dungeonDef, nowMs = getSyncedServerNow()) {
  if (!dungeonDef) return 0;
  const seq = Number(dungeonDef.seq);
  const expectedCycle = getDungeonCycleKey(dungeonDef, nowMs);
  const rec = _dungeonOccupancyStore.get(seq);
  if (rec && (!rec.cycleKey || rec.cycleKey === expectedCycle)) {
    return Math.max(0, Math.floor(Number(rec.activeCount) || 0));
  }
  return 0;
}

function setOccupancyRecord(dungeonSeq, { activeCount, cycleKey = '', members = null }, G = null) {
  const seq = Number(dungeonSeq);
  if (!Number.isInteger(seq) || seq < 1 || seq > 100) return;
  const safeCount = Math.max(0, Math.floor(Number(activeCount) || 0));
  const prev = _dungeonOccupancyStore.get(seq);
  const next = {
    activeCount: safeCount,
    cycleKey: cycleKey || prev?.cycleKey || '',
    members: Array.isArray(members) ? members : (prev?.members || []),
    updatedAt: Date.now(),
  };
  _dungeonOccupancyStore.set(seq, next);

  const def = DUNGEON_BY_SEQ[seq];
  if (def) {
    const inst = _liveInstances.get(def.id);
    if (inst) {
      inst.player_count = safeCount;
      if (safeCount >= inst.max_players && inst.status === 'open_recruiting') {
        inst.status = 'closed_running';
        inst.closed_reason = 'full';
      } else if (safeCount < inst.max_players && inst.status === 'closed_running' && inst.closed_reason === 'full' && getSyncedServerNow() < inst.gate_closes_at_ms) {
        inst.status = 'open_recruiting';
        inst.closed_reason = null;
      }
    }
    if (G?.dungeon?.isDungeon100 && Number(G.dungeon.dungeonDef?.seq) === seq && G.dungeon.instance) {
      G.dungeon.instance.player_count = safeCount;
    }
  }
  notifyLobbyUiRefresh();
}

export function applyDungeonLobbySnapshot(snapshot, t0Ms = Date.now(), t1Ms = Date.now(), G = null) {
  if (!snapshot || snapshot.ok === false) return { ok: false };
  if (Number.isFinite(Number(snapshot.serverNowMs))) {
    applyServerNowSample(Number(snapshot.serverNowMs), t0Ms, t1Ms);
  }
  const counts = snapshot.countsByDungeon && typeof snapshot.countsByDungeon === 'object'
    ? snapshot.countsByDungeon
    : {};
  const seenSeqs = new Set();
  for (const [k, info] of Object.entries(counts)) {
    const seq = Number(k);
    if (!Number.isInteger(seq) || seq < 1 || seq > 100) continue;
    seenSeqs.add(seq);
    const activeCount = typeof info === 'number' ? info : Number(info?.activeCount ?? 0);
    const cycleKey = typeof info === 'object' && info ? String(info.cycleKey || '') : '';
    const members = typeof info === 'object' && info && Array.isArray(info.members) ? info.members : [];
    setOccupancyRecord(seq, { activeCount, cycleKey, members }, G);
  }
  // Reset any dungeon not present in authoritative snapshot back to 0!
  for (const [seq, rec] of _dungeonOccupancyStore.entries()) {
    if (!seenSeqs.has(seq) && rec.activeCount !== 0) {
      setOccupancyRecord(seq, { activeCount: 0, cycleKey: rec.cycleKey, members: [] }, G);
    }
  }
  _lastSnapshotSyncAt = Date.now();
  notifyLobbyUiRefresh();
  return { ok: true, serverNowMs: Number(snapshot.serverNowMs) || getSyncedServerNow() };
}

export async function syncDungeonLobbySnapshot(G = null, { force = false, cycleKey = null } = {}) {
  if (!_transport || typeof _transport.fetchLobbySnapshot !== 'function') {
    return { ok: false, skipped: true };
  }
  const now = Date.now();
  if (!force && _snapshotInFlight) return _snapshotInFlight;
  if (!force && now - _lastSnapshotSyncAt < 1200) {
    return { ok: true, cached: true, serverNowMs: getSyncedServerNow() };
  }
  const run = (async () => {
    const t0 = Date.now();
    try {
      const snap = await _transport.fetchLobbySnapshot(cycleKey);
      const t1 = Date.now();
      return applyDungeonLobbySnapshot(snap, t0, t1, G);
    } catch {
      return { ok: false };
    } finally {
      _snapshotInFlight = null;
    }
  })();
  _snapshotInFlight = run;
  return run;
}

function stopDungeonOccupancyHeartbeat() {
  if (_heartbeatTimer) {
    clearInterval(_heartbeatTimer);
    _heartbeatTimer = null;
  }
}

function startDungeonOccupancyHeartbeat(G, dungeonSeq, cycleKey) {
  stopDungeonOccupancyHeartbeat();
  if (!_transport || typeof _transport.heartbeatOccupancy !== 'function') return;
  if (typeof setInterval !== 'function') return;
  _heartbeatTimer = setInterval(async () => {
    if (!G?.dungeon?.isDungeon100 || !_activeJoinedOccupancy) {
      stopDungeonOccupancyHeartbeat();
      return;
    }
    const t0 = Date.now();
    try {
      const res = await _transport.heartbeatOccupancy({ dungeonSeq, cycleKey });
      const t1 = Date.now();
      if (res && res.ok) {
        if (Number.isFinite(Number(res.serverNowMs))) {
          applyServerNowSample(Number(res.serverNowMs), t0, t1);
        }
        setOccupancyRecord(dungeonSeq, { activeCount: res.activeCount, cycleKey }, G);
      }
    } catch { /* retry next 15s tick */ }
  }, 15_000);
  if (_heartbeatTimer && typeof _heartbeatTimer.unref === 'function') {
    _heartbeatTimer.unref();
  }
}

export function resetDungeonBannerSession() {
  stopDungeonOccupancyHeartbeat();
  if (_pgResyncTimer) { clearTimeout(_pgResyncTimer); _pgResyncTimer = null; }
  _activeJoinedOccupancy = null;
  _dungeonOccupancyStore.clear();
  _notifiedInstanceIds.clear();
  announcedDungeonInstanceIds.clear();
  _loginSnapshotEmitted = false;
  _loginSnapshotInFlight = false;
  _announcedOpenWaveKey = null;
  _bannerTriggerCount = 0;
  _activeBanner = null;
  _lastPollTs = 0;
  _lastSnapshotSyncAt = 0;
}

export function getDungeonBannerStats() {
  return {
    announcedOpenWaveKey: _announcedOpenWaveKey,
    notifiedCount: _notifiedInstanceIds.size,
    announcedSystemChatIds: [...announcedDungeonInstanceIds],
    loginSnapshotEmitted: _loginSnapshotEmitted,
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
      killerBonusGold = 0;
      gold = 0; // Spirit Stones strictly capped & delivered via authoritative Server Boss Chests (`rpc_dungeon_claim_chest`)
      pills = 1 + Math.min(3, inst.tier);
    } else if (killerQualified) {
      rewardTier = 'main_chest';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'main_chest', rng);
      gold = 0;
      pills = 1 + Math.min(2, inst.tier);
    } else if (rank <= 10) {
      rewardTier = 'top_4_10';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'top_4_10', rng);
      gold = 0;
      pills = 1;
    } else {
      rewardTier = 'top_11_40';
      itemRarity = rollDungeonRewardRarity(inst.tier, 'top_11_40', rng);
      gold = 0;
      pills = 1;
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
export function getPortalStatusForDungeon(dungeonDef, nowMs = getSyncedServerNow()) {
  const win = getDungeonScheduleWindow(dungeonDef, nowMs);
  const cycleKey = `sched_${dungeonDef.id}_${win.cycleIdx}`;
  const hasAuthRecord = _dungeonOccupancyStore.has(dungeonDef.seq) && (
    !_dungeonOccupancyStore.get(dungeonDef.seq).cycleKey
    || _dungeonOccupancyStore.get(dungeonDef.seq).cycleKey === cycleKey
  );
  const authCount = hasAuthRecord ? getAuthoritativeDungeonCount(dungeonDef, nowMs) : null;

  const existing = _liveInstances.get(dungeonDef.id);
  if (existing && existing.id === cycleKey) {
    if (authCount != null) existing.player_count = authCount;
    syncPortalInstanceState(existing, nowMs);
    if (existing.status === 'open_recruiting') {
      return {
        isOpen: true,
        instance: existing,
        cycleKey,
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
        cycleKey,
        playerCount: existing.player_count,
        maxPlayers: existing.max_players,
        remainingMs: 0,
        untilNextOpenMs: win.untilNextOpenMs,
        status: 'closed_running',
        closedReason: existing.closed_reason,
      };
    }
  }

  if (win.isWithinWindow) {
    const inst = createPortalInstance(dungeonDef.id, win.openedAtMs, cycleKey);
    if (authCount != null) inst.player_count = authCount;
    syncPortalInstanceState(inst, nowMs);
    _liveInstances.set(dungeonDef.id, inst);
    return {
      isOpen: inst.status === 'open_recruiting',
      instance: inst,
      cycleKey,
      playerCount: inst.player_count,
      maxPlayers: inst.max_players,
      remainingMs: inst.status === 'open_recruiting' ? Math.max(0, inst.gate_closes_at_ms - nowMs) : 0,
      untilNextOpenMs: inst.status === 'open_recruiting' ? 0 : win.untilNextOpenMs,
      status: inst.status,
      closedReason: inst.closed_reason,
    };
  }

  return {
    isOpen: false,
    instance: null,
    cycleKey,
    playerCount: authCount != null ? authCount : 0,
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

function isValidOpenInstance(inst, nowMs = getSyncedWorldNowMs()) {
  if (!inst) return false;
  const status = inst.status || 'open_recruiting';
  if (status !== 'open_recruiting') return false;
  const closesAt = Number(inst.gate_closes_at_ms ?? (inst.gate_closes_at ? Date.parse(inst.gate_closes_at) : 0));
  if (!Number.isFinite(closesAt) || closesAt <= nowMs) return false;
  const curPlayers = Number(inst.player_count ?? 0);
  const maxPlayers = Math.max(1, Number(inst.max_players ?? 15));
  return curPlayers < maxPlayers;
}

function mapRemoteDungeonRow(row, nowMs = getSyncedWorldNowMs()) {
  if (!row || !row.dungeon_id) return null;
  const cur = _liveInstances.get(row.dungeon_id);
  const def = DUNGEONS_100_BY_ID[row.dungeon_id];
  return {
    id: String(row.id || `remote_${row.dungeon_id}_${Math.floor(nowMs / 1000)}`),
    dungeon_id: row.dungeon_id,
    dungeon_name: row.dungeon_name || (def ? def.name : row.dungeon_id),
    tier: Number(row.tier || (def ? def.tier : 1)),
    max_players: Number(row.max_players || (def ? def.maxPlayers : 15)),
    player_count: Number(row.player_count || 0),
    status: row.status || 'open_recruiting',
    opened_at_ms: Number(row.opened_at_ms || (row.opened_at ? Date.parse(row.opened_at) : nowMs)),
    gate_closes_at_ms: Number(row.gate_closes_at_ms || (row.gate_closes_at ? Date.parse(row.gate_closes_at) : (nowMs + DUNGEON_GATE_DURATION_MS))),
    closed_reason: row.closed_reason || null,
    started_at_ms: row.started_at ? Date.parse(row.started_at) : (cur ? cur.started_at_ms : null),
    current_floor: Number(row.current_floor || 1),
    max_floors: Number(row.max_floors || (def ? def.floors : 8)),
    participants: cur ? cur.participants : new Map(),
    claimedUserIds: cur ? cur.claimedUserIds : new Set(),
    cheatFlags: [],
    isRemote: true,
  };
}

function normalizeOpenEntries(rawList, nowMs = getSyncedWorldNowMs()) {
  const seen = new Set();
  const out = [];
  for (const x of (rawList || [])) {
    const def = x?.dungeon || (x?.dungeon_id ? DUNGEONS_100_BY_ID[x.dungeon_id] : null);
    const inst = x?.status?.instance || x?.instance || (x?.dungeon_id ? x : null);
    if (!def || !inst || !inst.id) continue;
    if (seen.has(inst.id)) continue;
    if (!isValidOpenInstance(inst, nowMs)) continue;
    seen.add(inst.id);
    out.push({ dungeon: def, instance: inst });
  }
  out.sort((a, b) => (b.dungeon.tier - a.dungeon.tier) || (a.dungeon.seq - b.dungeon.seq));
  return out;
}

/**
 * BEAT 1 (LOCAL LOGIN SNAPSHOT ONLY — NEVER writes to DB, NEVER broadcasts to other players!):
 * Immediately populates the newly logged-in player's System Chat tab with all currently open
 * Dungeons (sorted Tier 5 -> Tier 1), records every instance.id into `announcedDungeonInstanceIds`,
 * and NEVER repeats them on subsequent polls, UPDATEs, or map changes.
 */
export function emitLoginOpenDungeonsSnapshot(G, nowMs = getSyncedWorldNowMs(), opts = {}) {
  if (!G || !G.P) return { emitted: false, count: 0 };
  if (_loginSnapshotEmitted && !opts.force) return { emitted: false, count: 0 };
  _loginSnapshotEmitted = true;

  const rawList = Array.isArray(opts.openListOverride) ? opts.openListOverride : getCurrentlyOpenDungeons(nowMs);
  const validOpen = normalizeOpenEntries(rawList, nowMs);

  if (validOpen.length === 0) {
    pushLocalSystemMessage({
      id: `sys_dg_empty_${Math.floor(nowMs / 1000)}_${Math.random().toString(36).slice(2, 5)}`,
      sender: 'Thiên Đạo',
      text: '📢 Hiện chưa có Bí Cảnh nào đang mở cổng, hệ thống sẽ báo ngay khi có cổng mới.',
      kind: 'dungeon_snapshot_empty',
      dungeonNotice: true,
      markUnread: false,
      ts: nowMs,
    });
    G.refreshChat?.(true);
    return { emitted: true, count: 0 };
  }

  pushLocalSystemMessage({
    id: `sys_dg_hdr_${Math.floor(nowMs / 1000)}_${Math.random().toString(36).slice(2, 5)}`,
    sender: 'Thiên Đạo',
    text: `📢 Hiện có ${validOpen.length} Bí Cảnh đang mở cổng trên Đại Lục:`,
    kind: 'dungeon_snapshot_header',
    dungeonNotice: true,
    markUnread: false,
    ts: nowMs,
  });

  for (let idx = 0; idx < validOpen.length; idx++) {
    const { dungeon: d, instance: inst } = validOpen[idx];
    announcedDungeonInstanceIds.add(String(inst.id));
    _notifiedInstanceIds.add(String(inst.id));
    const remMs = Math.max(0, inst.gate_closes_at_ms - nowMs);
    const curP = Math.max(0, Number(inst.player_count || 0));
    const maxP = Math.max(1, Number(inst.max_players || d.maxPlayers));
    pushLocalSystemMessage({
      id: `sys_dg_snap_${inst.id}`,
      sender: 'Bí Cảnh',
      text: `🌀 [Đang Mở] ${d.name} (Bậc ${d.tier}) — Còn ${formatCountdownMMSS(remMs)} · Sĩ số ${curP}/${maxP} · Bấm để xem/vào ngay`,
      dungeonId: d.id,
      instanceId: String(inst.id),
      kind: 'dungeon_snapshot_item',
      dungeonNotice: true,
      markUnread: false,
      ts: nowMs + idx + 1,
    });
  }

  G.refreshChat?.(true);
  return { emitted: true, count: validOpen.length };
}

/**
 * BEAT 2 (LIVE NEW PORTAL EVENT — LOCAL PUSH ONLY FROM AUTHORITATIVE dungeon_instances):
 * Fires strictly ONCE per brand-new open instance whose id is NOT yet in `announcedDungeonInstanceIds`.
 * Marks System tab unread red dot if player is viewing another chat tab!
 */
export function announceNewlyOpenedDungeon(G, dungeonDef, inst, nowMs = getSyncedWorldNowMs()) {
  if (!G || !G.P || !dungeonDef || !inst || !inst.id) return false;
  if (!_loginSnapshotEmitted) return false;
  const iid = String(inst.id);
  if (announcedDungeonInstanceIds.has(iid)) return false;
  if (!isValidOpenInstance(inst, nowMs)) return false;

  announcedDungeonInstanceIds.add(iid);
  _notifiedInstanceIds.add(iid);
  const maxP = Math.max(1, Number(inst.max_players || dungeonDef.maxPlayers));
  pushLocalSystemMessage({
    id: `sys_dg_new_${iid}`,
    sender: 'Thiên Đạo',
    text: `🔥 [Mới Mở] Bí Cảnh ${dungeonDef.name} (Bậc ${dungeonDef.tier}) vừa mở cổng trong 15 phút (Tối đa ${maxP} người)! Bấm để vào ngay.`,
    dungeonId: dungeonDef.id,
    instanceId: iid,
    kind: 'dungeon_new_open',
    dungeonNotice: true,
    markUnread: true,
    ts: nowMs,
  });
  G.refreshChat?.(true);
  return true;
}

/**
 * Called immediately on login / re-login AFTER `resetPublicChatSession()` & `resetDungeonBannerSession()`:
 * Syncs live Supabase `dungeon_instances` first (when available), then emits Beat 1 snapshot locally!
 */
export async function initLoginDungeonSystemNotices(G, nowMs = getSyncedWorldNowMs(), opts = {}) {
  if (!G || !G.P) return { emitted: false, count: 0 };
  if (_loginSnapshotEmitted && !opts.force) return { emitted: false, count: 0 };
  if (_loginSnapshotInFlight && !opts.force) return { emitted: false, count: 0 };
  _loginSnapshotInFlight = true;
  try {
    if (!opts.openListOverride && _transport && typeof _transport.fetchOpenInstances === 'function') {
      try {
        const rows = await _transport.fetchOpenInstances();
        if (Array.isArray(rows)) {
          for (const row of rows) {
            const mapped = mapRemoteDungeonRow(row, nowMs);
            if (mapped) _liveInstances.set(mapped.dungeon_id, mapped);
          }
        }
      } catch { /* keep deterministic schedule fallback */ }
    }
    return emitLoginOpenDungeonsSnapshot(G, nowMs, opts);
  } finally {
    _loginSnapshotInFlight = false;
  }
}

/**
 * Ingests Realtime `postgres_changes` (`INSERT` / `UPDATE`) or broadcast events on `public.dungeon_instances`.
 * - INSERT of a valid open portal -> Beat 2 pushes 1 `[Mới Mở]` notice (deduped by `announcedDungeonInstanceIds`).
 * - UPDATE (e.g. player_count increasing or closing) -> updates `_liveInstances` silently, ZERO duplicate messages!
 */
export function ingestRealtimeDungeonInstanceChange(G, payload, nowMs = getSyncedWorldNowMs()) {
  if (!payload) return false;
  const evType = String(payload.eventType || payload.data?.type || payload.type || '').toUpperCase();
  const row = payload.new || payload.record || payload.data?.record || payload;
  if (!row || !row.dungeon_id) return false;

  const mapped = mapRemoteDungeonRow(row, nowMs);
  if (!mapped) return false;
  _liveInstances.set(mapped.dungeon_id, mapped);

  const def = DUNGEONS_100_BY_ID[mapped.dungeon_id];
  if (!def) return false;

  // UPDATE events (player_count changing, closing) MUST NEVER trigger duplicate chat or banner spam!
  if (evType === 'UPDATE' || evType === 'DELETE') {
    if (mapped.id) announcedDungeonInstanceIds.add(String(mapped.id));
    return false;
  }

  // INSERT (or newly opened instance) -> trigger Beat 2 once if not yet announced!
  if (isValidOpenInstance(mapped, nowMs)) {
    return announceNewlyOpenedDungeon(G, def, mapped, nowMs);
  }
  return false;
}

/**
 * Tick scheduler in game loop:
 *  - Emits STRICTLY ONE consolidated summary banner per wave (anti-spam).
 *  - Beat 1: If login snapshot hasn't run yet, runs `initLoginDungeonSystemNotices(G)` ONCE.
 *  - Beat 2: Detects any brand-new open dungeon instance whose ID is not in `announcedDungeonInstanceIds`
 *    and pushes EXACTLY 1 `[Mới Mở]` local notice to System Chat.
 */
export function tickDungeonPortalScheduler(G, nowMs = getSyncedWorldNowMs(), opts = {}) {
  if (!G || !G.P) return false;
  if (!opts.force && nowMs - _lastPollTs < 4000) return false;
  _lastPollTs = nowMs;

  const openList = Array.isArray(opts.openListOverride) ? opts.openListOverride : getCurrentlyOpenDungeons(nowMs);

  // Beat 1 vs Beat 2 System Chat sync (STRICTLY local push — ZERO DB writes!)
  if (!_loginSnapshotEmitted) {
    if (opts.openListOverride || !_transport || typeof _transport.fetchOpenInstances !== 'function') {
      emitLoginOpenDungeonsSnapshot(G, nowMs, opts);
    } else if (!_loginSnapshotInFlight) {
      initLoginDungeonSystemNotices(G, nowMs);
    }
  } else {
    const validOpen = normalizeOpenEntries(openList, nowMs);
    for (const { dungeon: d, instance: inst } of validOpen) {
      if (!announcedDungeonInstanceIds.has(String(inst.id))) {
        announceNewlyOpenedDungeon(G, d, inst, nowMs);
      }
    }
  }

  if (openList.length > 0) {
    // Stable wave key locked to 15-minute server wave window & unnotified open instances
    const waveBucket = Math.floor(nowMs / (15 * 60 * 1000));
    const waveKey = `wave_${waveBucket}`;
    const hasUnnotified = openList.some((x) => {
      const iid = x?.status?.instance?.id || x?.dungeon?.id;
      return iid && !_notifiedInstanceIds.has(iid);
    });

    // HARD ANTI-SPAM LOCK: Fire STRICTLY ONCE per wave! Never re-fire on poll, UPDATE, or map change!
    if ((hasUnnotified || _bannerTriggerCount === 0) && _announcedOpenWaveKey !== waveKey) {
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

  // Periodic 60s Server Clock + Occupancy Snapshot calibration
  if (Date.now() - _lastSnapshotSyncAt >= 60_000 && _transport && typeof _transport.fetchLobbySnapshot === 'function') {
    syncDungeonLobbySnapshot(G).catch(() => {});
  }

  // Optionally sync with live Supabase dungeon_instances when Migration 007 schema marker is active
  if (_transport && typeof _transport.fetchOpenInstances === 'function') {
    _transport.fetchOpenInstances().then((rows) => {
      if (!Array.isArray(rows)) return;
      for (const row of rows) {
        const mapped = mapRemoteDungeonRow(row, nowMs);
        if (!mapped) continue;
        _liveInstances.set(mapped.dungeon_id, mapped);
        if (_loginSnapshotEmitted && isValidOpenInstance(mapped, nowMs)) {
          const def = DUNGEONS_100_BY_ID[mapped.dungeon_id];
          if (def && !announcedDungeonInstanceIds.has(String(mapped.id))) {
            announceNewlyOpenedDungeon(G, def, mapped, nowMs);
          }
        }
        // Never re-trigger banner on UPDATEs (e.g. player_count changing)
        if (_announcedOpenWaveKey) _notifiedInstanceIds.add(mapped.id);
      }
    }).catch(() => {});
  }
  return _bannerTriggerCount > 0;
}

/**
 * Handles incoming Realtime broadcast (`dungeon_occupancy_event`) from `dungeon_lobby_global`.
 * Keeps BOTH inside-dungeon players and outside lobby viewers 100% synchronized on count & notices!
 */
export function handleIncomingDungeonOccupancyEvent(G, payload) {
  if (!payload || typeof payload !== 'object') return false;
  const dungeonSeq = Number(payload.dungeonId);
  if (!Number.isInteger(dungeonSeq) || dungeonSeq < 1 || dungeonSeq > 100) return false;
  const def = DUNGEON_BY_SEQ[dungeonSeq];
  const action = payload.action === 'leave' ? 'leave' : 'join';
  const activeCount = Math.max(0, Math.floor(Number(payload.activeCount) || 0));
  const maxPlayers = Math.max(1, Math.floor(Number(payload.maxPlayers || def?.maxPlayers || 25)));
  const dungeonName = String(payload.dungeonName || def?.name || `Bí Cảnh #${dungeonSeq}`);
  const actorName = String(payload.actorName || 'Tu Sĩ');
  const actorUserId = String(payload.actorUserId || '');
  const cycleKey = String(payload.cycleKey || (def ? getDungeonCycleKey(def) : ''));

  setOccupancyRecord(dungeonSeq, { activeCount, cycleKey }, G);

  const selfId = String(G?.user?.id || '');
  const isSelf = selfId && actorUserId && selfId.toLowerCase() === actorUserId.toLowerCase();
  const inSameDungeon = Boolean(G?.dungeon?.isDungeon100 && Number(G.dungeon.dungeonDef?.seq) === dungeonSeq);
  const viewingLobby = typeof document !== 'undefined' && Boolean(document.querySelector('[data-page-id="dungeons100"]'));

  const msg = action === 'leave'
    ? `🚪 ${actorName} đã rời #${dungeonSeq} ${dungeonName} (${activeCount}/${maxPlayers} người)`
    : `🚪 ${actorName} đã vào #${dungeonSeq} ${dungeonName} (${activeCount}/${maxPlayers} người)`;

  if (!isSelf && (inSameDungeon || viewingLobby)) {
    if (typeof document !== 'undefined') showToast(msg, 'info', 3000);
    if (inSameDungeon) G?.say?.(msg, 3.2);
  }
  return true;
}

/**
 * Redundant safety net: when Supabase Realtime `postgres_changes` notifies any change on
 * `public.dungeon_portal_occupancy`, debounce-pull authoritative snapshot so dropped broadcasts
 * or 45s heartbeats expiring still converge to exact PostgreSQL counts across all clients.
 */
export function ingestRealtimeDungeonOccupancyRow(G, _pgPayload = null) {
  if (_pgResyncTimer) return;
  _pgResyncTimer = setTimeout(() => {
    _pgResyncTimer = null;
    syncDungeonLobbySnapshot(G, { force: true }).catch(() => {});
  }, 220);
}

export async function requestEnterDungeon100Portal(G, dungeonId) {
  const def = DUNGEONS_100_BY_ID[dungeonId];
  if (!def || !G || !G.P) return { ok: false, error: 'Bí Cảnh không hợp lệ.' };
  const nowCheckMs = Date.now();
  if ((Number(G.P.prisonUntilMs) || 0) > nowCheckMs) {
    return { ok: false, code: 'IN_PRISON', error: '🔒 Bạn đang thụ án Thiên Lao — không thể vào Bí Cảnh!' };
  }
  if ((Number(G.P.combatLockUntilMs) || 0) > nowCheckMs) {
    const rem = Math.max(1, Math.ceil((Number(G.P.combatLockUntilMs) - nowCheckMs) / 1000));
    return { ok: false, code: 'COMBAT_LOCKED', error: `⚔️ Đang khóa giao tranh PK (còn ${rem} giây) — không thể vào Bí Cảnh để trốn chạy!` };
  }
  const nowMs = getSyncedServerNow();
  const st = getPortalStatusForDungeon(def, nowMs);
  if (!st.isOpen || !st.instance) {
    return { ok: false, code: 'PORTAL_CLOSED', error: `Cổng [${def.name}] hiện đã đóng! Vui lòng chờ đợt mở cổng tiếp theo.` };
  }
  const cycleKey = st.cycleKey || getDungeonCycleKey(def, nowMs);

  // Authoritative Server Occupancy Join (Migration 019 — NEVER fabricate local playerCount++!)
  const hasCloudOccupancy = Boolean(_transport && typeof _transport.joinOccupancy === 'function' && G.user && !G.user.isGuest && G.user.id);
  if (hasCloudOccupancy) {
    const t0 = Date.now();
    try {
      const res = await _transport.joinOccupancy({
        dungeonSeq: def.seq,
        cycleKey,
        characterName: G.P.name || 'Tu Sĩ',
        maxPlayers: def.maxPlayers,
      });
      const t1 = Date.now();
      if (res && Number.isFinite(Number(res.serverNowMs))) {
        applyServerNowSample(Number(res.serverNowMs), t0, t1);
      }
      if (res && res.ok) {
        setOccupancyRecord(def.seq, { activeCount: res.activeCount, cycleKey, members: res.members || [] }, G);
        if (res.prevDungeonId && Number(res.prevDungeonId) !== def.seq) {
          setOccupancyRecord(res.prevDungeonId, { activeCount: res.prevActiveCount || 0, cycleKey: res.prevCycleKey || '' }, G);
          const prevDef = DUNGEON_BY_SEQ[Number(res.prevDungeonId)];
          _occupancyBroadcaster?.({
            type: 'dungeon_occupancy_event',
            action: 'leave',
            dungeonId: Number(res.prevDungeonId),
            dungeonKey: prevDef?.id || '',
            dungeonName: prevDef?.name || `Bí Cảnh #${res.prevDungeonId}`,
            cycleKey: res.prevCycleKey || '',
            actorUserId: G.user.id,
            actorName: G.P.name || 'Tu Sĩ',
            activeCount: Number(res.prevActiveCount) || 0,
            maxPlayers: prevDef?.maxPlayers || 25,
            serverNowMs: res.serverNowMs || getSyncedServerNow(),
          });
        }
        st.instance.player_count = Number(res.activeCount) || 1;
        st.instance.isRemote = true;
        st.instance.cycleKey = cycleKey;
        _activeJoinedOccupancy = {
          dungeonSeq: def.seq,
          dungeonKey: def.id,
          dungeonName: def.name,
          cycleKey,
          maxPlayers: def.maxPlayers,
        };
        startDungeonOccupancyHeartbeat(G, def.seq, cycleKey);
        _occupancyBroadcaster?.({
          type: 'dungeon_occupancy_event',
          action: 'join',
          dungeonId: def.seq,
          dungeonKey: def.id,
          dungeonName: def.name,
          cycleKey,
          actorUserId: G.user.id,
          actorName: G.P.name || 'Tu Sĩ',
          activeCount: Number(res.activeCount) || 1,
          maxPlayers: def.maxPlayers,
          serverNowMs: res.serverNowMs || getSyncedServerNow(),
        });
        const joinMsg = `🚪 ${G.P.name || 'Tu Sĩ'} đã vào #${def.seq} ${def.name} (${res.activeCount}/${def.maxPlayers} người)`;
        if (typeof document !== 'undefined') showToast(joinMsg, 'info', 3000);
        return { ok: true, instance: st.instance, dungeonDef: def, activeCount: res.activeCount, cycleKey };
      }
      if (res && res.ok === false && res.code !== 'NO_TOKEN') {
        if (res.activeCount != null) {
          setOccupancyRecord(def.seq, { activeCount: res.activeCount, cycleKey }, G);
        }
        return {
          ok: false,
          code: res.code || 'DUNGEON_JOIN_FAILED',
          error: res.error || 'Không thể vào cổng Bí Cảnh lúc này.',
          activeCount: res.activeCount,
          maxPlayers: res.maxPlayers || def.maxPlayers,
        };
      }
    } catch (err) {
      return { ok: false, code: 'NETWORK_ERROR', error: `Lỗi đồng bộ cổng Bí Cảnh: ${err?.message || err}` };
    }
  }

  // Fallback for isolated offline unit tests (no cloud transport wired)
  const res = enterPortalInstance(st.instance, {
    userId: G.user?.id || 'local_self',
    playerName: G.P.name,
    combatPower: (G.P.lv || 1) * 185 + (G.P.atk || 25) * 6,
    lv: G.P.lv || 1,
  }, nowMs);
  if (!res.ok) return res;
  setOccupancyRecord(def.seq, { activeCount: st.instance.player_count, cycleKey }, G);
  _activeJoinedOccupancy = {
    dungeonSeq: def.seq,
    dungeonKey: def.id,
    dungeonName: def.name,
    cycleKey,
    maxPlayers: def.maxPlayers,
  };
  return { ok: true, instance: st.instance, dungeonDef: def, activeCount: st.instance.player_count, cycleKey };
}

export async function requestLeaveDungeon100Portal(G, { keepalive = false } = {}) {
  stopDungeonOccupancyHeartbeat();
  const active = _activeJoinedOccupancy || (G?.dungeon?.isDungeon100 && G.dungeon.dungeonDef
    ? {
        dungeonSeq: G.dungeon.dungeonDef.seq,
        dungeonKey: G.dungeon.dungeonDef.id,
        dungeonName: G.dungeon.dungeonDef.name,
        cycleKey: G.dungeon.instance?.cycleKey || getDungeonCycleKey(G.dungeon.dungeonDef),
        maxPlayers: G.dungeon.dungeonDef.maxPlayers,
      }
    : null);
  _activeJoinedOccupancy = null;
  if (!active) return { ok: true, skipped: true };

  let nextCount = Math.max(0, getAuthoritativeDungeonCount(DUNGEON_BY_SEQ[active.dungeonSeq]) - 1);
  let serverNowMs = getSyncedServerNow();

  if (_transport && typeof _transport.leaveOccupancy === 'function' && G?.user && !G.user.isGuest && G.user.id) {
    const t0 = Date.now();
    try {
      const res = await _transport.leaveOccupancy({
        dungeonSeq: active.dungeonSeq,
        cycleKey: active.cycleKey,
        keepalive: !!keepalive,
      });
      const t1 = Date.now();
      if (res && res.ok) {
        if (Number.isFinite(Number(res.serverNowMs))) {
          serverNowMs = Number(res.serverNowMs);
          if (!keepalive) applyServerNowSample(serverNowMs, t0, t1);
        }
        nextCount = Math.max(0, Math.floor(Number(res.activeCount) || 0));
      }
    } catch { /* best-effort during tab close */ }
  }

  setOccupancyRecord(active.dungeonSeq, { activeCount: nextCount, cycleKey: active.cycleKey }, G);
  _occupancyBroadcaster?.({
    type: 'dungeon_occupancy_event',
    action: 'leave',
    dungeonId: active.dungeonSeq,
    dungeonKey: active.dungeonKey,
    dungeonName: active.dungeonName,
    cycleKey: active.cycleKey,
    actorUserId: G?.user?.id || '',
    actorName: G?.P?.name || 'Tu Sĩ',
    activeCount: nextCount,
    maxPlayers: active.maxPlayers,
    serverNowMs,
  });
  if (!keepalive) {
    const leaveMsg = `🚪 ${G?.P?.name || 'Tu Sĩ'} đã rời #${active.dungeonSeq} ${active.dungeonName} (${nextCount}/${active.maxPlayers} người)`;
    if (typeof document !== 'undefined') showToast(leaveMsg, 'info', 2800);
  }
  return { ok: true, dungeonId: active.dungeonSeq, activeCount: nextCount, serverNowMs };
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
  let settlement = null;
  if (_transport && inst?.isRemote && typeof _transport.submitAndClaim === 'function') {
    try {
      const r = await _transport.submitAndClaim(inst.id, contributions, killerUserId, bossMaxHp);
      if (r && (r.ok || r.code === 'ALREADY_CLAIMED')) settlement = r;
    } catch { /* fallback */ }
  }
  if (!settlement) {
    settlement = settlePortalRewards(inst, {
      claimerUserId: userId,
      contributions,
      killerUserId,
      bossMaxHp,
      nowMs,
    });
  }

  // Authoritative 0.1% B4-B5 Dungeon Rare Skill Roll (`Triệu Hồi Khô Lâu`) on Server!
  const tier = Number(inst?.tier || DUNGEONS_100_BY_ID[inst?.dungeon_id]?.tier || 0);
  if (settlement && settlement.ok !== false && (tier === 4 || tier === 5) && _transport && typeof _transport.rollRareSkill === 'function') {
    try {
      const rareRes = await _transport.rollRareSkill(tier, inst?.id || inst?.dungeon_id || `dg_t${tier}`);
      if (rareRes && rareRes.ok && rareRes.dropped && rareRes.skillId === 'summon_skeleton' && G?.P) {
        const book = makeRareSkillBook('summon_skeleton');
        if (book) addItemToBag(G.P, book);
        settlement.rareSkillDrop = rareRes;
        const pName = rareRes.characterName || G.P.name || 'Tu Sĩ';
        const announceTxt = `☠️ ${pName} đã kỳ ngộ nhận được Bí Kíp Cực Hiếm [Triệu Hồi Khô Lâu] tại Bí Cảnh Bậc ${tier}!`;
        G.say?.(announceTxt, 6.0);
        pushLocalSystemMessage({
          id: `rare_drop_${Date.now().toString(36)}`,
          sender: 'Thiên Đạo',
          text: announceTxt,
          kind: 'rare_skill_drop',
          markUnread: true,
          ts: Date.now(),
        });
        G.refreshChat?.(true);
        G.scheduleDebouncedSave?.('rare_skill_drop', 300) || G.autoSave?.();
      }
    } catch { /* non-fatal */ }
  }
  return settlement;
}

export function formatCountdownMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

