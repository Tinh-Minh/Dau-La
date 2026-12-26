// 3-Slot Character Manager for Đấu Tu Đại Lục (v2.14.2 Strict Cross-Slot Isolation)
// - Enforces hard limit MAX_CHARACTER_SLOTS = 3 per account (client + server validated).
// - 100% deep-cloned slot envelopes (ZERO shared mutable JS object references between slots or root!).
// - Immutable per-slot identity (`characterUid`, `slotIndex`, `classId`, `originalClassId`).
// - Strict RAM-only per-tab active slot tracking (zero sessionStorage/localStorage persistence).

import { getFactionByIndex } from '../config/factions.js';

export const MAX_CHARACTER_SLOTS = 3;
let _ramActiveSlot = null;

export function deepCloneSlotData(val) {
  if (val == null || typeof val !== 'object') return val;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch { /* fallback below */ }
  }
  return JSON.parse(JSON.stringify(val));
}

export function clampSlotIndex(idx) {
  const n = Number(idx);
  if (!Number.isInteger(n) || n < 0) return 0;
  return Math.min(MAX_CHARACTER_SLOTS - 1, n);
}

export function getTabActiveSlot(fallback = 0) {
  if (_ramActiveSlot != null) return clampSlotIndex(_ramActiveSlot);
  return clampSlotIndex(fallback);
}

export function setTabActiveSlot(slotIdx) {
  if (slotIdx == null) {
    _ramActiveSlot = null;
    return null;
  }
  const safe = clampSlotIndex(slotIdx);
  _ramActiveSlot = safe;
  return safe;
}

export function clearTabActiveSlot() {
  _ramActiveSlot = null;
  return null;
}

export function buildSlotCacheKey(userId, slotIdx, suffix = '') {
  const uid = String(userId || 'anon').trim() || 'anon';
  const s = clampSlotIndex(slotIdx);
  return suffix ? `${uid}::slot_${s}::${String(suffix).trim()}` : `${uid}::slot_${s}`;
}

export function generateCharacterUid(slotIdx = 0) {
  const s = clampSlotIndex(slotIdx);
  const rand = Math.random().toString(36).slice(2, 10);
  return `chr_s${s}_${Date.now().toString(36)}_${rand}`;
}

function stableHashText(str) {
  const s = String(str || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function resolveCanonicalClassId(slotObj) {
  if (!slotObj || typeof slotObj !== 'object') return null;
  const rawIdx = slotObj.soulIdx ?? slotObj.P?.soulIdx;
  if (rawIdx != null && Number.isFinite(Number(rawIdx))) {
    const fac = getFactionByIndex(Number(rawIdx));
    if (fac && fac.id) return fac.id;
  }
  const strId = slotObj.originalClassId || slotObj.classId || slotObj.P?.originalClassId || slotObj.P?.classId || slotObj.P?.factionId;
  return strId ? String(strId).trim() : null;
}

/**
 * Guarantees every occupied slot carries stable, immutable identity metadata:
 * `slotIndex`, `characterUid`, `classId`, `originalClassId`, and `soulIdx` mirrored on `P`.
 */
export function ensureSlotIdentity(slotObj, slotIdx = 0) {
  if (!slotObj || typeof slotObj !== 'object' || !slotObj.P || typeof slotObj.P !== 'object') {
    return null;
  }
  const idx = clampSlotIndex(slotIdx);
  const soulIdx = Number.isFinite(Number(slotObj.soulIdx ?? slotObj.P.soulIdx))
    ? Math.max(0, Math.floor(Number(slotObj.soulIdx ?? slotObj.P.soulIdx)))
    : 0;
  const fac = getFactionByIndex(soulIdx);
  const canonicalClassId = (fac && fac.id) || resolveCanonicalClassId(slotObj) || 'lamnganthao';
  const existingUid = String(slotObj.characterUid || slotObj.P.characterUid || '').trim();
  const characterUid = existingUid || `chr_legacy_s${idx}_${canonicalClassId}_${stableHashText(slotObj.P.name || 'tusi')}`;
  const originalClassId = String(
    slotObj.originalClassId || slotObj.P.originalClassId || canonicalClassId
  ).trim() || canonicalClassId;

  slotObj.slotIndex = idx;
  slotObj.characterUid = characterUid;
  slotObj.soulIdx = soulIdx;
  slotObj.classId = canonicalClassId;
  slotObj.originalClassId = originalClassId;

  slotObj.P.slotIndex = idx;
  slotObj.P.characterUid = characterUid;
  slotObj.P.soulIdx = soulIdx;
  slotObj.P.classId = canonicalClassId;
  slotObj.P.originalClassId = originalClassId;
  slotObj.P.factionId = canonicalClassId;
  return slotObj;
}

export function stripNestedSlots(charPayload) {
  if (!charPayload || typeof charPayload !== 'object' || !charPayload.P || typeof charPayload.P !== 'object') {
    return null;
  }
  const shallow = { ...charPayload };
  delete shallow.slots;
  delete shallow.activeSlot;
  return deepCloneSlotData(shallow);
}

/**
 * Extracts normalized, deeply-cloned `{ activeSlot, slots: [s0, s1, s2] }` from ANY save payload
 * (legacy v20 or multi-slot). Also repairs legacy rows where `slots[activeSlot].P` was nullified.
 */
export function extractAccountSlots(rawSave) {
  const empty = [null, null, null];
  if (!rawSave || typeof rawSave !== 'object') {
    return { activeSlot: 0, slots: empty };
  }

  if (Array.isArray(rawSave.slots)) {
    const slots = [null, null, null];
    for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
      const s = rawSave.slots[i];
      if (s && typeof s === 'object' && s.P && typeof s.P === 'object') {
        slots[i] = ensureSlotIdentity(stripNestedSlots(s), i);
      }
    }
    const activeSlot = clampSlotIndex(rawSave.activeSlot ?? 0);
    // Repair legacy envelope where top-level P existed but slots[activeSlot].P was stripped to null
    if (!slots[activeSlot] && rawSave.P && typeof rawSave.P === 'object') {
      slots[activeSlot] = ensureSlotIdentity(stripNestedSlots(rawSave), activeSlot);
    }
    return { activeSlot, slots };
  }

  // Backward compatibility: legacy single-character save -> Slot 0 (Slot 1 in UI)
  if (rawSave.P && typeof rawSave.P === 'object') {
    return {
      activeSlot: 0,
      slots: [ensureSlotIdentity(stripNestedSlots(rawSave), 0), null, null],
    };
  }

  return { activeSlot: 0, slots: empty };
}

export function countUsedSlots(slots) {
  if (!Array.isArray(slots)) return 0;
  let cnt = 0;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (slots[i] && slots[i].P && typeof slots[i].P === 'object') cnt++;
  }
  return cnt;
}

export function canCreateCharacter(slots) {
  return countUsedSlots(slots) < MAX_CHARACTER_SLOTS;
}

export function firstEmptySlotIndex(slots) {
  if (!Array.isArray(slots)) return 0;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (!slots[i] || !slots[i].P || typeof slots[i].P !== 'object') return i;
  }
  return -1;
}

/**
 * Merges the currently active character's single-save payload into the account's 3-slot envelope.
 * - Strictly deep-clones both the root copy and `slots[idx]` (ZERO shared references!).
 * - Enforces hard cross-slot identity & immutable `classId` guards so Slot B can NEVER overwrite Slot A.
 */
export function mergeActiveSlotIntoPayload(singlePayload, existingSlots, activeSlot = 0) {
  if (!singlePayload || !singlePayload.P || typeof singlePayload.P !== 'object') return null;
  const idx = clampSlotIndex(activeSlot);

  // Hard guard 1: payload's declared slotIndex MUST match target activeSlot
  if (singlePayload.slotIndex != null && clampSlotIndex(singlePayload.slotIndex) !== idx) {
    return null;
  }
  if (singlePayload.P.slotIndex != null && clampSlotIndex(singlePayload.P.slotIndex) !== idx) {
    return null;
  }

  const slots = [null, null, null];
  if (Array.isArray(existingSlots)) {
    for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
      const s = existingSlots[i];
      if (s && typeof s === 'object' && s.P && typeof s.P === 'object') {
        slots[i] = ensureSlotIdentity(stripNestedSlots(s), i);
      }
    }
  }

  const cleanSingle = ensureSlotIdentity(stripNestedSlots(singlePayload), idx);
  if (!cleanSingle) return null;

  // Hard guard 2: if target slot already holds an existing character, forbid UID or Class overwrite!
  const existingTarget = slots[idx];
  if (existingTarget && existingTarget.P) {
    const existingUid = String(existingTarget.characterUid || '').trim();
    const incomingUid = String(cleanSingle.characterUid || '').trim();
    if (existingUid && incomingUid && existingUid !== incomingUid) {
      return null;
    }
    const existingCls = String(existingTarget.originalClassId || existingTarget.classId || '').trim();
    const incomingCls = String(cleanSingle.classId || '').trim();
    if (existingCls && incomingCls && existingCls !== incomingCls) {
      return null;
    }
  }

  slots[idx] = deepCloneSlotData(cleanSingle);
  const rootCopy = deepCloneSlotData(cleanSingle);
  return {
    ...rootCopy,
    activeSlot: idx,
    slotIndex: idx,
    expectedClassId: rootCopy.originalClassId || rootCopy.classId,
    slots: deepCloneSlotData(slots),
  };
}

/**
 * Deletes character at slotIdx (0..2) purely from deeply-cloned slot data — NEVER touches runtime globals!
 * Returns a complete, self-consistent account save payload ready for direct persistence, or null if all 3 slots are empty.
 */
export function removeSlotFromAccountSave(rawSave, slotIdx) {
  const idx = clampSlotIndex(slotIdx);
  const { slots } = extractAccountSlots(rawSave);
  slots[idx] = null;

  let nextActive = -1;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (slots[i] && slots[i].P && typeof slots[i].P === 'object') {
      nextActive = i;
      break;
    }
  }
  if (nextActive === -1) return null;

  const activeChar = ensureSlotIdentity(stripNestedSlots(slots[nextActive]), nextActive);
  slots[nextActive] = deepCloneSlotData(activeChar);
  const rootCopy = deepCloneSlotData(activeChar);
  return {
    ...rootCopy,
    ts: Date.now(),
    activeSlot: nextActive,
    slotIndex: nextActive,
    expectedClassId: rootCopy.originalClassId || rootCopy.classId,
    slots: deepCloneSlotData(slots),
  };
}
