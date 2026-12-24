// 3-Slot Character Manager for Đấu Tu Đại Lục
// - Enforces hard limit MAX_CHARACTER_SLOTS = 3 per account (client + server validated).
// - 100% backward-compatible with legacy single-character v20 saves (auto-mapped into Slot 0).
// - Strict RAM-only per-tab active slot tracking (zero sessionStorage/localStorage persistence).

export const MAX_CHARACTER_SLOTS = 3;
let _ramActiveSlot = null;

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
  const safe = clampSlotIndex(slotIdx);
  _ramActiveSlot = safe;
  return safe;
}

export function stripNestedSlots(charPayload) {
  if (!charPayload || typeof charPayload !== 'object' || !charPayload.P) return null;
  const copy = { ...charPayload };
  delete copy.slots;
  delete copy.activeSlot;
  return copy;
}

/**
 * Extracts normalized { activeSlot, slots: [s0, s1, s2] } from ANY save payload (legacy v20 or multi-slot).
 * Legacy single-character saves automatically appear in Slot 1 (index 0) with Slots 2 & 3 empty.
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
      if (s && typeof s === 'object' && s.P) {
        slots[i] = stripNestedSlots(s);
      }
    }
    const activeSlot = clampSlotIndex(rawSave.activeSlot ?? 0);
    // Ensure top-level P is not lost if activeSlot pointed to empty slot
    if (!slots[activeSlot] && rawSave.P) {
      slots[activeSlot] = stripNestedSlots(rawSave);
    }
    return { activeSlot, slots };
  }

  // Backward compatibility: legacy single-character save -> Slot 0 (Slot 1 in UI)
  if (rawSave.P) {
    return {
      activeSlot: 0,
      slots: [stripNestedSlots(rawSave), null, null],
    };
  }

  return { activeSlot: 0, slots: empty };
}

export function countUsedSlots(slots) {
  if (!Array.isArray(slots)) return 0;
  let cnt = 0;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (slots[i] && slots[i].P) cnt++;
  }
  return cnt;
}

export function canCreateCharacter(slots) {
  return countUsedSlots(slots) < MAX_CHARACTER_SLOTS;
}

export function firstEmptySlotIndex(slots) {
  if (!Array.isArray(slots)) return 0;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (!slots[i] || !slots[i].P) return i;
  }
  return -1;
}

/**
 * Merges the currently active character's single-save payload into the account's 3-slot envelope.
 * Preserves top-level P/soulIdx/gender for 100% compatibility with smart_save_player & legacy readers.
 */
export function mergeActiveSlotIntoPayload(singlePayload, existingSlots, activeSlot = 0) {
  if (!singlePayload || !singlePayload.P) return singlePayload;
  const idx = clampSlotIndex(activeSlot);
  const slots = [null, null, null];
  if (Array.isArray(existingSlots)) {
    for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
      const s = existingSlots[i];
      if (s && typeof s === 'object' && s.P) slots[i] = stripNestedSlots(s);
    }
  }
  slots[idx] = stripNestedSlots(singlePayload);
  return {
    ...singlePayload,
    activeSlot: idx,
    slots,
  };
}

/**
 * Deletes character at slotIdx (0..2). Returns updated account save payload, or null if all 3 slots are now empty.
 */
export function removeSlotFromAccountSave(rawSave, slotIdx) {
  const idx = clampSlotIndex(slotIdx);
  const { slots } = extractAccountSlots(rawSave);
  slots[idx] = null;

  let nextActive = -1;
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    if (slots[i] && slots[i].P) {
      nextActive = i;
      break;
    }
  }
  if (nextActive === -1) return null;

  const activeChar = stripNestedSlots(slots[nextActive]);
  return {
    ...activeChar,
    ts: Date.now(),
    activeSlot: nextActive,
    slots,
  };
}
