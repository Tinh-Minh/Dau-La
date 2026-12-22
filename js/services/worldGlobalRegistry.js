// World Global Registry (Shared across ALL accounts via localStorage, DB-ready for world_global_registry)
// - Divine-tier item global cooldown locks: strictly random 22h to 44h (hidden exact time from players)
// - Unique 1-time NPC rare manual grants: permanently locked once bestowed to any player
// - Global Divine Pools (ready for Stage 3: 50 Divine Manuals & Stage 4: 5 Divine Alchemy Furnaces)

import { syncRegistryEntryToCloud } from './supabaseCloud.js';

const STORAGE_KEY = 'dautu_world_global_registry_v1';

export const MIN_DIVINE_LOCK_HOURS = 22;
export const MAX_DIVINE_LOCK_HOURS = 44;
export const MIN_DIVINE_LOCK_SEC = MIN_DIVINE_LOCK_HOURS * 3600; // 79,200s
export const MAX_DIVINE_LOCK_SEC = MAX_DIVINE_LOCK_HOURS * 3600; // 158,400s

export const DIVINE_GLOBAL_CAPS = {
  divine_manuals: 50,
  divine_furnaces: 5,
};

let memoryFallbackStore = null;

function randomIntInclusive(min, max, rng = Math.random) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function defaultState() {
  return {
    version: 1,
    updatedAt: Date.now(),
    divineLocks: {},          // itemId -> { itemId, winnerAccountId, lastClaimedAt, unlockAt }
    npcUniqueManualGiven: {}, // npcId  -> { given: true, manualId, manualName, recipientAccountId, recipientName, claimedAt }
    divinePools: {
      divine_manuals: {},     // itemId -> { ownerAccountId, ownerName, claimedAt }
      divine_furnaces: {},    // itemId -> { ownerAccountId, ownerName, claimedAt }
    },
  };
}

function readRegistry() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (!parsed.divineLocks) parsed.divineLocks = {};
          if (!parsed.npcUniqueManualGiven) parsed.npcUniqueManualGiven = {};
          if (!parsed.divinePools) parsed.divinePools = { divine_manuals: {}, divine_furnaces: {} };
          if (!parsed.divinePools.divine_manuals) parsed.divinePools.divine_manuals = {};
          if (!parsed.divinePools.divine_furnaces) parsed.divinePools.divine_furnaces = {};
          return parsed;
        }
      }
    }
  } catch (_) {}
  if (!memoryFallbackStore) memoryFallbackStore = defaultState();
  return memoryFallbackStore;
}

function writeRegistry(state) {
  state.updatedAt = Date.now();
  memoryFallbackStore = state;
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (_) {}
  return state;
}

/**
 * Lock a Divine-tier item globally for a random duration between 22h and 44h.
 * Exact unlock timestamp is stored internally and hidden from players.
 */
export function lockDivineItem(itemId, winnerAccountId = 'unknown', nowMs = Date.now(), rng = Math.random) {
  if (!itemId) return null;
  const reg = readRegistry();
  const lockSeconds = randomIntInclusive(MIN_DIVINE_LOCK_SEC, MAX_DIVINE_LOCK_SEC, rng);
  const unlockAt = nowMs + lockSeconds * 1000;
  const entry = {
    itemId,
    winnerAccountId,
    lastClaimedAt: nowMs,
    unlockAt,
  };
  reg.divineLocks[itemId] = entry;
  writeRegistry(reg);
  syncRegistryEntryToCloud({
    key: `divine_lock:${itemId}`,
    category: 'divine_lock',
    itemId,
    ownerId: winnerAccountId,
    ownerName: winnerAccountId,
    unlockAtMs: unlockAt,
    permanent: false,
  });
  return { ...entry, lockSeconds };
}

/**
 * Returns true ONLY if the Divine-tier item has never been locked or its hidden 22h-44h lock has expired.
 */
export function canDropDivineItem(itemId, nowMs = Date.now()) {
  if (!itemId) return false;
  const reg = readRegistry();
  const entry = reg.divineLocks[itemId];
  if (!entry) return true;
  return nowMs >= entry.unlockAt;
}

/**
 * Public-safe status (deliberately omits exact unlockAt timestamp so players cannot predict reset time).
 */
export function getDivineItemPublicStatus(itemId, nowMs = Date.now()) {
  const available = canDropDivineItem(itemId, nowMs);
  return {
    itemId,
    available,
    hint: available
      ? 'Thiên cơ đã mở — vật phẩm Phẩm Cấp Thần có thể xuất hiện trở lại.'
      : 'Thiên cơ đang phong ấn — chưa rõ thời điểm tái xuất.',
  };
}

/**
 * Check if a Hermit/Master NPC has permanently given away their 1-time unique rare manual.
 */
export function hasNpcGivenUniqueManual(npcId) {
  if (!npcId) return false;
  const reg = readRegistry();
  return !!(reg.npcUniqueManualGiven[npcId] && reg.npcUniqueManualGiven[npcId].given);
}

export function getNpcUniqueManualRecord(npcId) {
  if (!npcId) return null;
  const reg = readRegistry();
  return reg.npcUniqueManualGiven[npcId] || null;
}

/**
 * Permanently lock an NPC's unique rare manual once bestowed to any account.
 * Never allows a second grant to any player or account.
 */
export function claimNpcUniqueManual(npcId, manualId, recipientAccountId = 'guest_offline', recipientName = 'Tu Sĩ', manualName = '') {
  if (!npcId || !manualId) return { ok: false, reason: 'invalid_args' };
  const reg = readRegistry();
  if (reg.npcUniqueManualGiven[npcId] && reg.npcUniqueManualGiven[npcId].given) {
    return {
      ok: false,
      alreadyClaimed: true,
      record: reg.npcUniqueManualGiven[npcId],
    };
  }
  const record = {
    given: true,
    npcId,
    manualId,
    manualName: manualName || manualId,
    recipientAccountId,
    recipientName,
    claimedAt: Date.now(),
  };
  reg.npcUniqueManualGiven[npcId] = record;
  writeRegistry(reg);
  syncRegistryEntryToCloud({
    key: `npc_manual:${npcId}`,
    category: 'npc_unique_manual',
    itemId: npcId,
    ownerId: recipientAccountId,
    ownerName: recipientName,
    permanent: true,
    metadata: { manualId, manualName: record.manualName },
  });
  return { ok: true, record };
}

/**
 * Global Divine Pool cap management (for 50 Divine Manuals in Stage 3 & 5 Divine Furnaces in Stage 4).
 */
export function getGlobalDivinePoolSummary(poolId) {
  const reg = readRegistry();
  const cap = DIVINE_GLOBAL_CAPS[poolId] || 0;
  const pool = (reg.divinePools && reg.divinePools[poolId]) || {};
  const claimedCount = Object.keys(pool).length;
  return {
    poolId,
    cap,
    claimedCount,
    remaining: Math.max(0, cap - claimedCount),
    items: { ...pool },
  };
}

export function canClaimFromDivinePool(poolId, itemId, nowMs = Date.now()) {
  const summary = getGlobalDivinePoolSummary(poolId);
  if (summary.cap <= 0) return false;
  if (summary.items[itemId]) return false;
  if (summary.claimedCount >= summary.cap) return false;
  return canDropDivineItem(itemId, nowMs);
}

export function claimGlobalDivinePoolItem(poolId, itemId, winnerAccountId = 'guest_offline', winnerName = 'Tu Sĩ', nowMs = Date.now()) {
  if (!canClaimFromDivinePool(poolId, itemId, nowMs)) {
    return { ok: false, reason: 'unavailable_or_capped' };
  }
  const reg = readRegistry();
  if (!reg.divinePools[poolId]) reg.divinePools[poolId] = {};
  reg.divinePools[poolId][itemId] = {
    itemId,
    ownerAccountId: winnerAccountId,
    ownerName: winnerName,
    claimedAt: nowMs,
  };
  writeRegistry(reg);
  const lock = lockDivineItem(itemId, winnerAccountId, nowMs);
  return { ok: true, lock, summary: getGlobalDivinePoolSummary(poolId) };
}

export function syncGlobalDivinePoolOwner(poolId, itemId, ownerAccountId = 'guest_offline', ownerName = 'Tu Sĩ', nowMs = Date.now()) {
  if (!poolId || !itemId) return { ok: false };
  const reg = readRegistry();
  if (!reg.divinePools[poolId]) reg.divinePools[poolId] = {};
  const prev = reg.divinePools[poolId][itemId];
  reg.divinePools[poolId][itemId] = {
    itemId,
    ownerAccountId,
    ownerName: ownerName || ownerAccountId,
    claimedAt: prev ? prev.claimedAt : nowMs,
    lastTransferredAt: nowMs,
  };
  writeRegistry(reg);
  syncRegistryEntryToCloud({
    key: `pool:${poolId}:${itemId}`,
    category: `divine_pool_${poolId === 'divine_furnaces' ? 'furnaces' : 'manuals'}`,
    itemId,
    ownerId: ownerAccountId,
    ownerName: ownerName || ownerAccountId,
    permanent: false,
  });
  return { ok: true, entry: reg.divinePools[poolId][itemId] };
}

export function transferGlobalDivinePoolOwner(poolId, itemId, newOwnerAccountId, newOwnerName = '', nowMs = Date.now()) {
  return syncGlobalDivinePoolOwner(poolId, itemId, newOwnerAccountId, newOwnerName || newOwnerAccountId, nowMs);
}

export function getWorldRegistrySnapshot() {
  const reg = readRegistry();
  return {
    version: reg.version,
    updatedAt: reg.updatedAt,
    divineLockCount: Object.keys(reg.divineLocks).length,
    npcUniqueManualsClaimed: Object.keys(reg.npcUniqueManualGiven).length,
    divineManualsClaimed: Object.keys(reg.divinePools.divine_manuals || {}).length,
    divineFurnacesClaimed: Object.keys(reg.divinePools.divine_furnaces || {}).length,
  };
}

export function resetWorldGlobalRegistry() {
  const fresh = defaultState();
  writeRegistry(fresh);
  return fresh;
}

export const worldGlobalRegistry = {
  MIN_DIVINE_LOCK_HOURS,
  MAX_DIVINE_LOCK_HOURS,
  DIVINE_GLOBAL_CAPS,
  lockDivineItem,
  canDropDivineItem,
  getDivineItemPublicStatus,
  hasNpcGivenUniqueManual,
  getNpcUniqueManualRecord,
  claimNpcUniqueManual,
  getGlobalDivinePoolSummary,
  canClaimFromDivinePool,
  claimGlobalDivinePoolItem,
  syncGlobalDivinePoolOwner,
  transferGlobalDivinePoolOwner,
  getWorldRegistrySnapshot,
  resetWorldGlobalRegistry,
};
