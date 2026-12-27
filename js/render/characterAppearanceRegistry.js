// ============================================================================
// SINGLE SOURCE OF TRUTH FOR ALL 46 UNIQUE CHARACTER VISUALS (23 Factions × Male & Female)
// AND ALL 10 MOUNTS — ZERO HARDCODED PATHS, ZERO LEGACY GENERIC SPRITE OVERRIDES!
//
// Guarantees 100% visual consistency across EVERY state & EVERY UI surface:
//   1. Class Creator (23-card grid + center preview, switching Male <-> Female live)
//   2. Character Slot Selector (3 slots)
//   3. Top-Left HUD Avatar Portrait (PC & Mobile — head-and-shoulders crop from canonical art)
//   4. Inventory / Bag / Paper-Doll / Equipment (`inventoryUI.js`, `shopBag.js`)
//   5. Character Profile / Attributes / Breakthrough (`profileUI.js`, `cultivation.js`)
//   6. Overworld & 100 Dungeons (Idle / 8-Dir Walk / Attack / Khinh Công / Mount / Spectator)
//   7. Meditation Mode (`<gender>_meditate.png` of the EXACT same character)
//   8. Party HUD, Direct Trade 1-1, Remote Player Inspect Popup & Realtime Multiplayer Sync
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

/**
 * Human-verified per-pack `nativeFacing` & per-frame left-facing overrides across all 46 sheets.
 * Any frame listed in `flipFrames` was authored facing LEFT (`-1`) in the raw PNG and is
 * horizontally un-mirrored ONCE during OffscreenCanvas normalization so 100% (184/184) of
 * normalized frames across all 23 classes (Male & Female) face RIGHT (`+1`)!
 */
export const CHARACTER_FACING_AUDIT = Object.freeze({
  vandoc_male: Object.freeze({ nativeFacing: 'left', flipFrames: Object.freeze([0, 1]), showcaseFacing: 'right' }),
  hoaphuonghoang_female: Object.freeze({ nativeFacing: 'left', flipFrames: Object.freeze([0, 1]), showcaseFacing: 'left' }),
  cuubaoluuly_male: Object.freeze({ nativeFacing: 'left', flipFrames: Object.freeze([0, 2]), showcaseFacing: 'left' }),
  cuubaoluuly_female: Object.freeze({ nativeFacing: 'right', flipFrames: Object.freeze([1]), showcaseFacing: 'right' }),
  haothienchuy_male: Object.freeze({ nativeFacing: 'right', flipFrames: Object.freeze([1]), showcaseFacing: 'right' }),
  hoaphuonghoang_male: Object.freeze({ nativeFacing: 'right', flipFrames: Object.freeze([1]), showcaseFacing: 'right' }),
  lamnganthao_male: Object.freeze({ nativeFacing: 'left', flipFrames: Object.freeze([0]), showcaseFacing: 'left' }),
  thanhphong_female: Object.freeze({ nativeFacing: 'right', flipFrames: Object.freeze([1]), showcaseFacing: 'right' }),
  tinhthan_female: Object.freeze({ nativeFacing: 'right', flipFrames: Object.freeze([2]), showcaseFacing: 'left' }),
});

/**
 * Human-verified native facing for ALL 10 mounts & 8 animated mount sheets.
 * Verified visually via `mounts_facing_audit.png`: 100% face RIGHT (`'right'` / `+1`).
 */
export const MOUNT_NATIVE_FACING = Object.freeze({
  mount_wind_wolf: 'right',
  anim_mount_wind_wolf: 'right',
  mount_jade_deer: 'right',
  anim_mount_jade_deer: 'right',
  mount_flame_lion: 'right',
  anim_mount_flame_lion: 'right',
  mount_thunder_tiger: 'right',
  anim_mount_thunder_tiger: 'right',
  mount_chaos_qilin: 'right',
  anim_mount_chaos_qilin: 'right',
  mount_spirit_crane: 'right',
  anim_mount_spirit_crane: 'right',
  mount_sky_sword: 'right',
  mount_ice_phoenix: 'right',
  anim_mount_ice_phoenix: 'right',
  mount_flame_phoenix: 'right',
  anim_mount_flame_phoenix: 'right',
  mount_celestial_dragon: 'right',
});

export function getMountNativeFacing(mountKey) {
  return MOUNT_NATIVE_FACING[mountKey] || 'right';
}

export function normalizeClassId(classIdOrIdx) {
  if (typeof classIdOrIdx === 'string' && FACTION_BY_ID[classIdOrIdx]) return classIdOrIdx;
  if (typeof classIdOrIdx === 'number' && FACTIONS[classIdOrIdx]) return FACTIONS[classIdOrIdx].id;
  if (classIdOrIdx && typeof classIdOrIdx === 'object') {
    if (classIdOrIdx.factionId && FACTION_BY_ID[classIdOrIdx.factionId]) return classIdOrIdx.factionId;
    if (classIdOrIdx.classId && FACTION_BY_ID[classIdOrIdx.classId]) return classIdOrIdx.classId;
    if (classIdOrIdx.originalClassId && FACTION_BY_ID[classIdOrIdx.originalClassId]) return classIdOrIdx.originalClassId;
    if (classIdOrIdx.id && FACTION_BY_ID[classIdOrIdx.id]) return classIdOrIdx.id;
    if (classIdOrIdx.soulIdx != null && FACTIONS[classIdOrIdx.soulIdx]) return FACTIONS[classIdOrIdx.soulIdx].id;
  }
  return 'lamnganthao';
}

export function normalizeGender(gender) {
  return String(gender || '').toLowerCase() === 'female' ? 'female' : 'male';
}

export function getCharacterFacingMeta(classIdOrEntity, genderOverride = null) {
  const classId = normalizeClassId(classIdOrEntity);
  const rawGender = genderOverride != null
    ? genderOverride
    : (classIdOrEntity && typeof classIdOrEntity === 'object' ? classIdOrEntity.gender : 'male');
  const gender = normalizeGender(rawGender);
  const audit = CHARACTER_FACING_AUDIT[`${classId}_${gender}`];
  return audit || { nativeFacing: 'right', flipFrames: [], showcaseFacing: 'right' };
}

/**
 * Single Source of Truth API for ANY `(classId, gender)` across the ENTIRE game!
 * Returns canonical keys, paths, `appearanceKey`, `nativeFacing`, and `flipFrames`.
 */
export function getCanonicalCharacterAppearance(classIdOrEntity, genderOverride = null) {
  const classId = normalizeClassId(classIdOrEntity);
  const rawGender = genderOverride != null
    ? genderOverride
    : (classIdOrEntity && typeof classIdOrEntity === 'object' ? classIdOrEntity.gender : 'male');
  const gender = normalizeGender(rawGender);
  const baseKey = `characters/${classId}/${gender}`;
  const showcaseKey = `${baseKey}_showcase`;
  const sheetKey = `${baseKey}_sheet`;
  const meditateKey = `${baseKey}_meditate`;
  const facingMeta = getCharacterFacingMeta(classId, gender);

  return {
    appearanceKey: `${classId}:${gender}`,
    classId,
    gender,
    bundleId: `${classId}_${gender}`,
    nativeFacing: facingMeta.nativeFacing,
    flipFrames: facingMeta.flipFrames,
    showcaseFacing: facingMeta.showcaseFacing,
    normalizedFacing: 'right',
    showcaseKey,
    sheetKey,
    meditateKey,
    avatarKey: showcaseKey,
    showcasePath: `assets/sprites/${showcaseKey}.png`,
    showcaseSrc: `assets/sprites/${showcaseKey}.png`,
    sheetPath: `assets/sprites/${sheetKey}.png`,
    sheetSrc: `assets/sprites/${sheetKey}.png`,
    meditatePath: `assets/sprites/${meditateKey}.png`,
    meditateSrc: `assets/sprites/${meditateKey}.png`,
    avatarPath: `assets/sprites/${showcaseKey}.png`,
    avatarSrc: `assets/sprites/${showcaseKey}.png`,
  };
}

/**
 * Backward-compatible alias pointing strictly to `getCanonicalCharacterAppearance`.
 */
export function getCharacterVisualBundle(classIdOrEntity, genderOverride = null) {
  return getCanonicalCharacterAppearance(classIdOrEntity, genderOverride);
}

/**
 * Resolve canonical appearance for the local player `G.P` (NEVER overridden by legacy generic `G.appearance`!).
 */
export function getCanonicalLocalPlayerAppearance(G) {
  const P = G?.P;
  // Prioritize live active faction `G.sp.id` so Bối Bao / Kho Đồ / Hồ Sơ / Avatar HUD NEVER drift from map hero!
  const classId = normalizeClassId(G?.sp?.id || P?.factionId || P?.classId || P?.originalClassId || P?.soulIdx || G?.soulIdx || 0);
  const gender = normalizeGender(P?.gender || G?.gender || 'male');
  return getCanonicalCharacterAppearance(classId, gender);
}

export function getLocalPlayerVisualBundle(G) {
  return getCanonicalLocalPlayerAppearance(G);
}

/**
 * Resolve canonical appearance for any remote online player object.
 */
export function getCanonicalRemotePlayerAppearance(rp) {
  const classId = normalizeClassId(rp?.classId || rp?.factionId || rp?.soulIdx || 0);
  const gender = normalizeGender(rp?.gender || 'male');
  return getCanonicalCharacterAppearance(classId, gender);
}

/**
 * Head-and-shoulders crop rectangle on a canonical `showcase` or normalized Frame 0 portrait.
 */
export function getCanonicalAvatarCropRect(img) {
  const sw = Number(img?.naturalWidth ?? img?.width) || 0;
  const sh = Number(img?.naturalHeight ?? img?.height) || 0;
  if (sw <= 0 || sh <= 0) return { sx: 0, sy: 0, sw: 0, sh: 0 };
  return {
    sx: Math.round(sw * 0.14),
    sy: 0,
    sw: Math.max(1, Math.round(sw * 0.72)),
    sh: Math.max(1, Math.round(sh * 0.62)),
  };
}

const _avatarDataUrlCache = new Map();

/**
 * Builds & caches a crisp cropped head-and-shoulders `data:image/png` avatar directly from the
 * canonical character's showcase image (or Frame 0 of its normalized sheet if showcase is absent).
 */
export function getCanonicalAvatarDataUrl(appearanceKey, showcaseImg, normalizedSheet = null) {
  if (!appearanceKey) return null;
  if (_avatarDataUrlCache.has(appearanceKey)) return _avatarDataUrlCache.get(appearanceKey);
  if (typeof document === 'undefined') return null;

  const hasShow = showcaseImg && (showcaseImg.naturalWidth || showcaseImg.width) > 0;
  const hasNorm = normalizedSheet && normalizedSheet.canvas && normalizedSheet.cellW > 0;
  if (!hasShow && !hasNorm) return null;

  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 64, 64);

  try {
    if (hasShow) {
      const r = getCanonicalAvatarCropRect(showcaseImg);
      ctx.drawImage(showcaseImg, r.sx, r.sy, r.sw, r.sh, 0, 0, 64, 64);
    } else {
      const cw = normalizedSheet.cellW;
      const ch = normalizedSheet.cellH;
      ctx.drawImage(normalizedSheet.canvas, cw * 0.14, ch * 0.04, cw * 0.72, ch * 0.60, 0, 0, 64, 64);
    }
    const url = cv.toDataURL('image/png');
    _avatarDataUrlCache.set(appearanceKey, url);
    return url;
  } catch {
    return null;
  }
}

/**
 * Extracts Frame 0 (Idle) directly from a normalized sheet as a fallback `showcaseSrc`
 * if a dedicated showcase image is unavailable — NEVER falls back to an unrelated class!
 */
export function extractShowcaseFromNormalizedSheet(normalizedSheet) {
  if (!normalizedSheet || !normalizedSheet.canvas || typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = normalizedSheet.cellW;
  cv.height = normalizedSheet.cellH;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(normalizedSheet.canvas, 0, 0, normalizedSheet.cellW, normalizedSheet.cellH, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  } catch {
    return null;
  }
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
