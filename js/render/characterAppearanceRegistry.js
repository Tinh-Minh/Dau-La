// ============================================================================
// SINGLE SOURCE OF TRUTH FOR ALL 46 UNIQUE CHARACTER VISUALS (23 Factions × Male & Female)
//
// Guarantees 100% visual consistency across ALL 9 locations in Đấu Tu Đại Lục:
//   1. Class Creator (23-card grid + center preview, switching Male <-> Female live)
//   2. Character Slot Selector
//   3. Top-Left HUD Avatar Portrait (PC & Mobile)
//   4. PersonalHubShell (Profile, Paper-Doll Bag, Stats)
//   5. Overworld & 100 Dungeons (Idle / 8-Dir Walk / Attack via `<gender>_sheet.png`)
//   6. Meditation Mode (`<gender>_meditate.png` of the EXACT same character)
//   7. Khinh Công Flying Mode (EXACT same character elevated on spirit-wind aura)
//   8. Mounted Riding Mode (EXACT same character seated on mount saddle)
//   9. Realtime Multiplayer Sync & Remote Player Interaction Popup
//
// ZERO weapon-sticker pasting, ZERO shared body templates across classes, ZERO stick figures!
// ============================================================================

import { FACTIONS, FACTION_BY_ID } from '../config/factions.js';

export const ALL_23_CLASS_IDS = FACTIONS.map((f) => f.id);

export const CHARACTER_SHEET_META = Object.freeze({
  frameCount: 4,
  idleFrame: 0,
  walkSeq: Object.freeze([1, 0, 2, 0]),
  walkFrames: Object.freeze([0, 1, 2]),
  attackFrame: 3,
});

export function normalizeClassId(classIdOrIdx) {
  if (typeof classIdOrIdx === 'string' && FACTION_BY_ID[classIdOrIdx]) return classIdOrIdx;
  if (typeof classIdOrIdx === 'number' && FACTIONS[classIdOrIdx]) return FACTIONS[classIdOrIdx].id;
  if (classIdOrIdx && typeof classIdOrIdx === 'object') {
    if (classIdOrIdx.factionId && FACTION_BY_ID[classIdOrIdx.factionId]) return classIdOrIdx.factionId;
    if (classIdOrIdx.classId && FACTION_BY_ID[classIdOrIdx.classId]) return classIdOrIdx.classId;
    if (classIdOrIdx.id && FACTION_BY_ID[classIdOrIdx.id]) return classIdOrIdx.id;
    if (classIdOrIdx.soulIdx != null && FACTIONS[classIdOrIdx.soulIdx]) return FACTIONS[classIdOrIdx.soulIdx].id;
  }
  return 'lamnganthao';
}

export function normalizeGender(gender) {
  return String(gender || '').toLowerCase() === 'female' ? 'female' : 'male';
}

/**
 * Canonical lookup returning the EXACT 3 unique asset keys & paths for any `(classId, gender)`.
 * Every pair `(classId, gender)` maps to its own isolated folder `assets/sprites/characters/<classId>/`:
 *   - `showcaseKey`  -> `characters/<classId>/<gender>_showcase`
 *   - `sheetKey`     -> `characters/<classId>/<gender>_sheet`
 *   - `meditateKey`  -> `characters/<classId>/<gender>_meditate`
 */
export function getCharacterVisualBundle(classIdOrEntity, genderOverride = null) {
  const classId = normalizeClassId(classIdOrEntity);
  const rawGender = genderOverride != null
    ? genderOverride
    : (classIdOrEntity && typeof classIdOrEntity === 'object' ? classIdOrEntity.gender : 'male');
  const gender = normalizeGender(rawGender);
  const baseKey = `characters/${classId}/${gender}`;
  const showcaseKey = `${baseKey}_showcase`;
  const sheetKey = `${baseKey}_sheet`;
  const meditateKey = `${baseKey}_meditate`;
  return {
    classId,
    gender,
    bundleId: `${classId}_${gender}`,
    showcaseKey,
    sheetKey,
    meditateKey,
    avatarKey: showcaseKey,
    showcasePath: `assets/sprites/${showcaseKey}.png`,
    sheetPath: `assets/sprites/${sheetKey}.png`,
    meditatePath: `assets/sprites/${meditateKey}.png`,
    avatarPath: `assets/sprites/${showcaseKey}.png`,
  };
}

/**
 * Resolve visual bundle for the local player `G.P` (or any game state `G`).
 */
export function getLocalPlayerVisualBundle(G) {
  const P = G?.P;
  const classId = normalizeClassId(P?.factionId || G?.sp?.id || G?.soulIdx || 0);
  const gender = normalizeGender(P?.gender || G?.gender || 'male');
  return getCharacterVisualBundle(classId, gender);
}

/**
 * All 138 character sprite keys (`23 × 2 × 3`) for registration inside `SPRITE_KEYS`.
 */
export const ALL_CHARACTER_SPRITE_KEYS = ALL_23_CLASS_IDS.flatMap((classId) => [
  `characters/${classId}/male_showcase`,
  `characters/${classId}/male_sheet`,
  `characters/${classId}/male_meditate`,
  `characters/${classId}/female_showcase`,
  `characters/${classId}/female_sheet`,
  `characters/${classId}/female_meditate`,
]);
