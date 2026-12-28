// ============================================================================
// NON-CLASS BESPOKE SKILL VFX ENGINE — 60 STUDIO-UNMIXED PNG SPRITES COVERING
// 100% OF ALL 590 ACTIVE NON-CLASS SKILLS OUTSIDE THE 23 BASE CLASSES:
//   - 5  SECRET_MANUALS (Bí Kíp Truyền Công)
//   - 35 Hidden-NPC Unique Manuals (`um_*`)
//   - 40 Active DIVINE_MANUALS_50 (`divine_*`)
//   - 300 Active WORLD_MANUALS_300 (`wm300_*` — 15 Divine + 285 across 7 weapons)
//   - 210 Active MANUALS_300 (`manual_*` — across 14 canonical elements)
//
// Strict Guarantees:
//   - Self-contained PNG cache (`assets/sprites/vfx/nonclass/*.png`) with permanent error-lock (0 404 spam)
//   - Directional right-facing sprites auto-flip vertically (`scale(1, -1)`) when `|angle| > PI/2`
//   - 4 distinct animated motion archetypes (`flight_strike`, `sky_drop`, `ground_formation`, `erupt_burst`)
//   - ZERO `ctx.shadowBlur` (uses `stampFastGlow` / `drawFastGlowPath`), ZERO Hanzi boxes, 100% Local & Remote sync
// ============================================================================

import { drawFastGlowPath, stampFastGlow, acquireFxObject } from './vfxPool.js';

export const NONCLASS_PNG_KEYS = Object.freeze([
  // Sheet 1 — Secret Manuals & Hidden NPCs 1
  'man_sword_qi', 'man_jade_heal', 'man_immortal_slash',
  'um_tai_cong_hook', 'um_bamboo_axe', 'um_ink_landscape',
  // Sheet 2 — Secret Manuals & Hidden NPCs 2
  'man_flame_palm', 'man_thunder_drop', 'um_drunken_gourd',
  'um_fox_charm', 'um_molten_hammer', 'um_phoenix_nirvana',
  // Sheet 3 — Hidden NPCs 3
  'um_water_dragon', 'um_jade_flute', 'um_emerald_venom',
  'um_desert_lance', 'um_glacial_arrows', 'um_white_crane',
  // Sheet 4 — Hidden NPCs 4
  'um_solitary_nine_swords', 'um_dragon_palm', 'um_golden_bell',
  'um_bagua_go', 'um_nether_bone', 'um_big_dipper',
  // Sheet 5 — Divine Manuals 1
  'div_chaos_origin', 'div_tru_tien_4swords', 'div_spacetime_clock',
  'div_pangu_axe', 'div_six_paths_wheel', 'div_thunder_emperor',
  // Sheet 6 — Divine Manuals 2
  'div_ice_phoenix', 'div_azure_dragon', 'div_white_tiger',
  'div_ocean_dragon', 'div_space_warp', 'div_sword_rain',
  // Sheet 7 — Divine Manuals 3
  'div_vermilion_bird', 'div_buddha_palm', 'div_solar_sun',
  'div_blood_dragon', 'div_nether_emperor', 'div_taiji_cosmos',
  // Sheet 8 — 6 Weapon Archetypes (WORLD_MANUALS_300)
  'wep_sword_arc', 'wep_blade_cleave', 'wep_spear_thrust',
  'wep_fist_impact', 'wep_bow_volley', 'wep_fan_zither',
  // Sheet 9 — 6 Hot/Dark Elements (MANUALS_300)
  'elem_metal', 'elem_fire', 'elem_earth',
  'elem_thunder', 'elem_blood', 'elem_dark',
  // Sheet 10 — 5 Cool/Nature Elements + Staff/Talisman/Holy
  'elem_wood', 'elem_water', 'elem_ice',
  'elem_wind', 'elem_poison', 'wep_staff_talisman',
]);

const PNG_KEY_SET = new Set(NONCLASS_PNG_KEYS);

// Right-facing directional sprites -> MUST flip `scale(1, -1)` when `|angle| > Math.PI / 2`!
const RIGHT_FACING_KEYS = new Set([
  'man_sword_qi', 'man_immortal_slash', 'um_bamboo_axe', 'um_drunken_gourd',
  'um_water_dragon', 'um_desert_lance', 'um_glacial_arrows', 'um_white_crane',
  'um_solitary_nine_swords', 'um_dragon_palm', 'div_pangu_axe',
  'div_ice_phoenix', 'div_azure_dragon', 'div_white_tiger', 'div_sword_rain',
  'div_vermilion_bird', 'div_blood_dragon',
  'wep_sword_arc', 'wep_blade_cleave', 'wep_spear_thrust', 'wep_fist_impact',
  'wep_bow_volley', 'wep_fan_zither', 'elem_metal', 'elem_blood',
]);

// Sprite visual metadata: motion archetype, base size, palette, spin speed, divine flag
const SPRITE_SPECS = Object.freeze({
  // Sheet 1
  man_sword_qi:            { motion: 'flight_strike',    size: 132, c1: '#38bdf8', c2: '#a7f3d0', dur: 0.56 },
  man_jade_heal:           { motion: 'ground_formation', size: 172, c1: '#34d399', c2: '#d1fae5', dur: 0.85, spin: 0.65, self: true },
  man_immortal_slash:      { motion: 'flight_strike',    size: 158, c1: '#facc15', c2: '#fef9c3', dur: 0.58 },
  um_tai_cong_hook:        { motion: 'flight_strike',    size: 146, c1: '#38bdf8', c2: '#fde047', dur: 0.64 },
  um_bamboo_axe:           { motion: 'flight_strike',    size: 156, c1: '#22c55e', c2: '#a7f3d0', dur: 0.56 },
  um_ink_landscape:        { motion: 'ground_formation', size: 190, c1: '#eab308', c2: '#e2e8f0', dur: 0.88, spin: 0.35 },
  // Sheet 2
  man_flame_palm:          { motion: 'erupt_burst',      size: 176, c1: '#f97316', c2: '#fef08a', dur: 0.72 },
  man_thunder_drop:        { motion: 'sky_drop',         size: 186, c1: '#a855f7', c2: '#f3e8ff', dur: 0.68 },
  um_drunken_gourd:        { motion: 'flight_strike',    size: 154, c1: '#f97316', c2: '#fde047', dur: 0.64 },
  um_fox_charm:            { motion: 'ground_formation', size: 182, c1: '#d946ef', c2: '#fae8ff', dur: 0.86, spin: 1.1 },
  um_molten_hammer:        { motion: 'sky_drop',         size: 184, c1: '#ea580c', c2: '#fef08a', dur: 0.74 },
  um_phoenix_nirvana:      { motion: 'erupt_burst',      size: 198, c1: '#f97316', c2: '#fef08a', dur: 0.84, divine: true },
  // Sheet 3
  um_water_dragon:         { motion: 'flight_strike',    size: 168, c1: '#0ea5e9', c2: '#e0f2fe', dur: 0.68 },
  um_jade_flute:           { motion: 'ground_formation', size: 174, c1: '#14b8a6', c2: '#ccfbf1', dur: 0.80, spin: 0.45 },
  um_emerald_venom:        { motion: 'erupt_burst',      size: 168, c1: '#4ade80', c2: '#dcfce7', dur: 0.74 },
  um_desert_lance:         { motion: 'flight_strike',    size: 164, c1: '#eab308', c2: '#fef3c7', dur: 0.58 },
  um_glacial_arrows:       { motion: 'flight_strike',    size: 162, c1: '#38bdf8', c2: '#e0f2fe', dur: 0.56 },
  um_white_crane:          { motion: 'flight_strike',    size: 172, c1: '#f8fafc', c2: '#fde68a', dur: 0.70 },
  // Sheet 4
  um_solitary_nine_swords: { motion: 'flight_strike',    size: 176, c1: '#facc15', c2: '#fef9c3', dur: 0.64 },
  um_dragon_palm:          { motion: 'flight_strike',    size: 182, c1: '#f59e0b', c2: '#fef08a', dur: 0.68 },
  um_golden_bell:          { motion: 'ground_formation', size: 184, c1: '#eab308', c2: '#fef9c3', dur: 0.88, spin: 0.0, self: true },
  um_bagua_go:             { motion: 'ground_formation', size: 196, c1: '#facc15', c2: '#f8fafc', dur: 0.92, spin: 0.5 },
  um_nether_bone:          { motion: 'erupt_burst',      size: 174, c1: '#a855f7', c2: '#e9d5ff', dur: 0.76 },
  um_big_dipper:           { motion: 'ground_formation', size: 196, c1: '#818cf8', c2: '#e0e7ff', dur: 0.90, spin: 0.25 },
  // Sheet 5 — Divine 1
  div_chaos_origin:        { motion: 'ground_formation', size: 224, c1: '#a855f7', c2: '#fde047', dur: 0.98, spin: 1.35, divine: true },
  div_tru_tien_4swords:    { motion: 'ground_formation', size: 228, c1: '#facc15', c2: '#ff2e63', dur: 1.02, spin: 0.25, divine: true },
  div_spacetime_clock:     { motion: 'ground_formation', size: 220, c1: '#38bdf8', c2: '#fde047', dur: 1.00, spin: 0.60, divine: true },
  div_pangu_axe:           { motion: 'sky_drop',         size: 222, c1: '#f59e0b', c2: '#fef9c3', dur: 0.84, divine: true },
  div_six_paths_wheel:     { motion: 'ground_formation', size: 224, c1: '#c084fc', c2: '#fde047', dur: 1.00, spin: 0.90, divine: true },
  div_thunder_emperor:     { motion: 'sky_drop',         size: 224, c1: '#a855f7', c2: '#fde047', dur: 0.86, divine: true },
  // Sheet 6 — Divine 2
  div_ice_phoenix:         { motion: 'flight_strike',    size: 210, c1: '#38bdf8', c2: '#f0f9ff', dur: 0.78, divine: true },
  div_azure_dragon:        { motion: 'flight_strike',    size: 214, c1: '#10b981', c2: '#d1fae5', dur: 0.80, divine: true },
  div_white_tiger:         { motion: 'flight_strike',    size: 206, c1: '#f8fafc', c2: '#fde047', dur: 0.74, divine: true },
  div_ocean_dragon:        { motion: 'erupt_burst',      size: 214, c1: '#0284c7', c2: '#bae6fd', dur: 0.86, divine: true },
  div_space_warp:          { motion: 'erupt_burst',      size: 206, c1: '#818cf8', c2: '#e0f2fe', dur: 0.80, divine: true },
  div_sword_rain:          { motion: 'sky_drop',         size: 224, c1: '#38bdf8', c2: '#fde047', dur: 0.84, divine: true },
  // Sheet 7 — Divine 3
  div_vermilion_bird:      { motion: 'flight_strike',    size: 214, c1: '#f97316', c2: '#fef08a', dur: 0.80, divine: true },
  div_buddha_palm:         { motion: 'sky_drop',         size: 228, c1: '#facc15', c2: '#fef9c3', dur: 0.90, divine: true },
  div_solar_sun:           { motion: 'erupt_burst',      size: 218, c1: '#f97316', c2: '#fef08a', dur: 0.90, divine: true },
  div_blood_dragon:        { motion: 'flight_strike',    size: 212, c1: '#dc2626', c2: '#fde047', dur: 0.76, divine: true },
  div_nether_emperor:      { motion: 'erupt_burst',      size: 214, c1: '#7c3aed', c2: '#e9d5ff', dur: 0.86, divine: true },
  div_taiji_cosmos:        { motion: 'ground_formation', size: 224, c1: '#fde047', c2: '#f8fafc', dur: 0.98, spin: 0.75, divine: true },
  // Sheet 8 — 6 Weapon Archetypes (WORLD_MANUALS_300)
  wep_sword_arc:           { motion: 'flight_strike',    size: 142, c1: '#38bdf8', c2: '#f8fafc', dur: 0.54 },
  wep_blade_cleave:        { motion: 'flight_strike',    size: 152, c1: '#f97316', c2: '#fef08a', dur: 0.56 },
  wep_spear_thrust:        { motion: 'flight_strike',    size: 156, c1: '#f59e0b', c2: '#fef3c7', dur: 0.54 },
  wep_fist_impact:         { motion: 'flight_strike',    size: 146, c1: '#ea580c', c2: '#fde047', dur: 0.54 },
  wep_bow_volley:          { motion: 'flight_strike',    size: 154, c1: '#38bdf8', c2: '#e0f2fe', dur: 0.52 },
  wep_fan_zither:          { motion: 'flight_strike',    size: 154, c1: '#14b8a6', c2: '#d1fae5', dur: 0.58 },
  // Sheet 9 — 6 Elements (MANUALS_300 part 1)
  elem_metal:              { motion: 'flight_strike',    size: 152, c1: '#facc15', c2: '#f8fafc', dur: 0.56 },
  elem_fire:               { motion: 'erupt_burst',      size: 164, c1: '#f97316', c2: '#fef08a', dur: 0.68 },
  elem_earth:              { motion: 'erupt_burst',      size: 168, c1: '#d97706', c2: '#fde68a', dur: 0.72 },
  elem_thunder:            { motion: 'erupt_burst',      size: 164, c1: '#a855f7', c2: '#f3e8ff', dur: 0.66 },
  elem_blood:              { motion: 'flight_strike',    size: 156, c1: '#dc2626', c2: '#fecaca', dur: 0.58 },
  elem_dark:               { motion: 'ground_formation', size: 174, c1: '#6d28d9', c2: '#ddd6fe', dur: 0.80, spin: 0.85 },
  // Sheet 10 — 5 Elements (MANUALS_300 part 2) + Staff/Talisman/Holy
  elem_wood:               { motion: 'ground_formation', size: 174, c1: '#22c55e', c2: '#dcfce7', dur: 0.80, spin: 0.60 },
  elem_water:              { motion: 'erupt_burst',      size: 168, c1: '#0ea5e9', c2: '#e0f2fe', dur: 0.68 },
  elem_ice:                { motion: 'erupt_burst',      size: 166, c1: '#38bdf8', c2: '#f0f9ff', dur: 0.70 },
  elem_wind:               { motion: 'erupt_burst',      size: 166, c1: '#10b981', c2: '#d1fae5', dur: 0.68 },
  elem_poison:             { motion: 'ground_formation', size: 176, c1: '#4ade80', c2: '#bef264', dur: 0.84, spin: 0.40 },
  wep_staff_talisman:      { motion: 'ground_formation', size: 176, c1: '#facc15', c2: '#fef9c3', dur: 0.82, spin: 0.55 },
});

// ============================================================================
// EXACT SKILL-ID -> SPRITE-KEY TABLES (5 SECRET + 35 UNIQUE + 40 DIVINE + 15 WM DIVINE)
// ============================================================================
const SECRET_MANUAL_MAP = Object.freeze({
  man_sword_qi:       'man_sword_qi',
  man_flame_palm:     'man_flame_palm',
  man_thunder_drop:   'man_thunder_drop',
  man_jade_heal:      'man_jade_heal',
  man_immortal_slash: 'man_immortal_slash',
});

const UNIQUE_MANUAL_MAP = Object.freeze({
  um_tai_cong_fishing:        'um_tai_cong_hook',
  um_broken_void_slash:       'man_immortal_slash',
  um_drunken_nine_turns:      'um_drunken_gourd',
  um_azure_axe_cleave:        'um_bamboo_axe',
  um_spirit_fox_charm:        'um_fox_charm',
  um_ink_landscape_seal:      'um_ink_landscape',
  um_dragon_oar_wave:         'um_water_dragon',
  um_jade_flute_sonata:       'um_jade_flute',
  um_emerald_venom_mist:      'um_emerald_venom',
  um_molten_hammer_smash:     'um_molten_hammer',
  um_crimson_cloud_palm:      'man_flame_palm',
  um_sacred_life_sutra:       'man_jade_heal',
  um_seven_string_soul:       'wep_fan_zither',
  um_iron_legion_halberd:     'wep_spear_thrust',
  um_desert_dragon_lance:     'um_desert_lance',
  um_shadow_phantom_blade:    'wep_sword_arc',
  um_nether_bone_nova:        'um_nether_bone',
  um_tyrant_iron_fist:        'wep_fist_impact',
  um_nine_heavens_halberd:    'man_thunder_drop',
  um_azure_lightning_sword:   'man_sword_qi',
  um_dragon_subduing_palm:    'um_dragon_palm',
  um_frost_soul_sword:        'elem_ice',
  um_glacial_arrow_rain:      'um_glacial_arrows',
  um_vajra_autumn_staff:      'um_golden_bell',
  um_bagua_heaven_seal:       'um_bagua_go',
  um_arhat_golden_bell:       'um_golden_bell',
  um_heaven_go_array:         'um_bagua_go',
  um_solitary_nine_swords:    'um_solitary_nine_swords',
  um_white_crane_ascension:   'um_white_crane',
  um_big_dipper_starfall:     'um_big_dipper',
  um_golden_lotus_bloom:      'man_jade_heal',
  um_heavenly_gold_spear:     'wep_spear_thrust',
  um_jade_slip_scripture:     'wep_staff_talisman',
  um_phoenix_nirvana_flame:   'um_phoenix_nirvana',
  um_primordial_sword_emperor:'div_sword_rain',
});

const DIVINE_MANUAL_MAP = Object.freeze({
  divine_01: 'div_chaos_origin',
  divine_03: 'div_tru_tien_4swords',
  divine_04: 'um_phoenix_nirvana',
  divine_05: 'div_spacetime_clock',
  divine_07: 'div_pangu_axe',
  divine_08: 'div_six_paths_wheel',
  divine_09: 'div_thunder_emperor',
  divine_10: 'div_sword_rain',
  divine_11: 'div_ice_phoenix',
  divine_12: 'div_solar_sun',
  divine_13: 'div_blood_dragon',
  divine_14: 'div_buddha_palm',
  divine_16: 'div_spacetime_clock',
  divine_17: 'div_nether_emperor',
  divine_18: 'elem_poison',
  divine_20: 'um_big_dipper',
  divine_21: 'um_jade_flute',
  divine_22: 'um_ink_landscape',
  divine_23: 'man_immortal_slash',
  divine_25: 'div_space_warp',
  divine_26: 'div_ocean_dragon',
  divine_27: 'div_vermilion_bird',
  divine_29: 'div_white_tiger',
  divine_30: 'div_azure_dragon',
  divine_31: 'div_taiji_cosmos',
  divine_32: 'div_space_warp',
  divine_33: 'div_thunder_emperor',
  divine_34: 'div_ice_phoenix',
  divine_36: 'div_white_tiger',
  divine_37: 'wep_bow_volley',
  divine_38: 'man_jade_heal',
  divine_39: 'div_nether_emperor',
  divine_40: 'wep_staff_talisman',
  divine_41: 'um_molten_hammer',
  divine_42: 'elem_wood',
  divine_43: 'div_tru_tien_4swords',
  divine_44: 'div_nether_emperor',
  divine_47: 'div_taiji_cosmos',
  divine_48: 'div_vermilion_bird',
  divine_50: 'div_pangu_axe',
});

// 15 Cấp Thần manuals inside WORLD_MANUALS_300 (`wm300_286` .. `wm300_300`)
const WORLD_DIVINE_MAP = Object.freeze({
  wm300_286: 'div_tru_tien_4swords',
  wm300_287: 'div_pangu_axe',
  wm300_288: 'div_ocean_dragon',
  wm300_289: 'div_buddha_palm',
  wm300_290: 'um_glacial_arrows',
  wm300_291: 'um_jade_flute',
  wm300_292: 'div_spacetime_clock',
  wm300_293: 'div_chaos_origin',
  wm300_294: 'div_nether_emperor',
  wm300_295: 'div_vermilion_bird',
  wm300_296: 'div_sword_rain',
  wm300_297: 'div_blood_dragon',
  wm300_298: 'div_pangu_axe',
  wm300_299: 'div_taiji_cosmos',
  wm300_300: 'um_solitary_nine_swords',
});

const WEAPON_TYPE_MAP = Object.freeze({
  sword:     'wep_sword_arc',
  blade:     'wep_blade_cleave',
  spear:     'wep_spear_thrust',
  fist:      'wep_fist_impact',
  bow_dart:  'wep_bow_volley',
  fan_music: 'wep_fan_zither',
  staff_orb: 'wep_staff_talisman',
});

const ELEMENT_MAP = Object.freeze({
  'Kim':        'elem_metal',
  'Mộc':        'elem_wood',
  'Thủy':       'elem_water',
  'Hỏa':        'elem_fire',
  'Thổ':        'elem_earth',
  'Băng':       'elem_ice',
  'Lôi':        'elem_thunder',
  'Phong':      'elem_wind',
  'Huyết':      'elem_blood',
  'Độc':        'elem_poison',
  'Ám':         'elem_dark',
  'Quang':      'wep_staff_talisman',
  'Hồn':        'um_nether_bone',
  'Hỗn Nguyên': 'div_chaos_origin',
});

// Self-contained PNG cache (marks failed loads permanently -> ZERO per-frame 404 spam!)
const _spriteCache = new Map();

export function getNonClassVfxSpritePath(key) {
  return `assets/sprites/vfx/nonclass/${key}.png`;
}

export function loadNonClassVfxSprite(key) {
  if (!key || !PNG_KEY_SET.has(key)) return null;
  const existing = _spriteCache.get(key);
  if (existing) return existing.status === 'ready' ? existing.img : null;
  if (typeof Image === 'undefined') {
    _spriteCache.set(key, { status: 'error', img: null });
    return null;
  }
  const entry = { status: 'loading', img: null };
  _spriteCache.set(key, entry);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      entry.status = 'ready';
      entry.img = img;
    } else {
      entry.status = 'error';
      entry.img = null;
    }
  };
  img.onerror = () => {
    entry.status = 'error';
    entry.img = null;
  };
  img.src = getNonClassVfxSpritePath(key);
  return null;
}

export function preloadAllNonClassVfxSprites() {
  for (const key of NONCLASS_PNG_KEYS) loadNonClassVfxSprite(key);
}

export function getNonClassSpriteCacheStatus() {
  const out = {};
  for (const key of NONCLASS_PNG_KEYS) {
    const e = _spriteCache.get(key);
    out[key] = e ? e.status : 'unloaded';
  }
  return out;
}

/**
 * Resolve any non-class skill (SECRET_MANUALS, uniqueManual, DIVINE_MANUALS_50,
 * WORLD_MANUALS_300, MANUALS_300) into a canonical `nc_<pngKey>` vfxRecipeId.
 * Returns null for base 23-class skills (so Lot 1–4 handle those untouched!).
 */
export function resolveNonClassVfxRecipe(skill) {
  if (!skill || typeof skill !== 'object') return null;
  // Never override existing Lot 1–4 base class recipes!
  if (skill.vfxRecipeId && !String(skill.vfxRecipeId).startsWith('nc_')) return null;

  const id = String(skill.id || skill.skillId || skill.manualId || '').trim();

  // 1. Direct exact maps
  if (SECRET_MANUAL_MAP[id]) return `nc_${SECRET_MANUAL_MAP[id]}`;
  if (UNIQUE_MANUAL_MAP[id]) return `nc_${UNIQUE_MANUAL_MAP[id]}`;
  if (DIVINE_MANUAL_MAP[id]) return `nc_${DIVINE_MANUAL_MAP[id]}`;
  if (WORLD_DIVINE_MAP[id]) return `nc_${WORLD_DIVINE_MAP[id]}`;

  // 2. Any other Divine manual fallback by element / weapon
  if (skill.isDivineManual || id.startsWith('divine_')) {
    const elKey = ELEMENT_MAP[skill.element] || 'div_chaos_origin';
    return `nc_${elKey}`;
  }

  // 3. WORLD_MANUALS_300 (active skill mapped by weaponType, upgraded for divine rarity)
  if (skill.isWorldManual || id.startsWith('wm300_')) {
    if (skill.rarity === 'divine') {
      const divFallback = {
        sword: 'div_sword_rain',
        blade: 'div_pangu_axe',
        spear: 'div_ocean_dragon',
        fist: 'div_buddha_palm',
        bow_dart: 'um_glacial_arrows',
        fan_music: 'um_jade_flute',
        staff_orb: 'div_spacetime_clock',
      };
      return `nc_${divFallback[skill.weaponType] || 'div_chaos_origin'}`;
    }
    const wepKey = WEAPON_TYPE_MAP[skill.weaponType] || ELEMENT_MAP[skill.element] || 'wep_sword_arc';
    return `nc_${wepKey}`;
  }

  // 4. MANUALS_300 (active skill mapped across all 14 elements)
  if (id.startsWith('manual_') || skill.isManual300) {
    if (skill.t === 'heal' && skill.element === 'Mộc') return 'nc_man_jade_heal';
    const elKey = ELEMENT_MAP[skill.element] || 'wep_staff_talisman';
    return `nc_${elKey}`;
  }

  // 5. Unique manual prefix fallback (if future um_* is added)
  if (id.startsWith('um_')) {
    const elKey = ELEMENT_MAP[skill.element] || WEAPON_TYPE_MAP[skill.weaponType] || 'man_immortal_slash';
    return `nc_${elKey}`;
  }

  return null;
}

export function preloadNonClassVfxForSkill(skill) {
  const rec = typeof skill === 'string'
    ? (skill.startsWith('nc_') ? skill : null)
    : resolveNonClassVfxRecipe(skill);
  if (!rec) return;
  const key = rec.slice(3);
  if (PNG_KEY_SET.has(key)) loadNonClassVfxSprite(key);
}

export function isNonClassVfxRecipe(recipeId) {
  if (!recipeId || typeof recipeId !== 'string' || !recipeId.startsWith('nc_')) return false;
  return PNG_KEY_SET.has(recipeId.slice(3));
}

function getSpecForRecipe(recipeId) {
  const key = String(recipeId || '').slice(3);
  return { key, spec: SPRITE_SPECS[key] || SPRITE_SPECS.wep_sword_arc };
}

/**
 * Spawn a non-class bespoke VFX object into `G.FX` (works identically for Local, Companion & Remote!).
 */
export function spawnNonClassSkillVfx(G, ev, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !ev || !isNonClassVfxRecipe(ev.vfxRecipeId)) return false;
  const { key, spec } = getSpecForRecipe(ev.vfxRecipeId);
  // Trigger async load if not cached yet
  loadNonClassVfxSprite(key);

  const ox = Number(ev.originX) || 0;
  const oy = Number(ev.originY) || 0;
  const tx = Number.isFinite(Number(ev.targetX)) ? Number(ev.targetX) : ox;
  const ty = Number.isFinite(Number(ev.targetY)) ? Number(ev.targetY) : oy;
  const ang = Number.isFinite(Number(ev.aimAngle)) ? Number(ev.aimAngle) : Math.atan2(ty - oy, tx - ox);
  const range = Math.max(90, Math.min(540, Number(ev.range) || 240));
  const rad = Math.max(70, Math.min(280, Number(ev.radius) || Math.round(spec.size * 0.72)));
  const dur = spec.dur || 0.68;

  // Determine exact placement coordinates by motion archetype
  let drawX = ox;
  let drawY = oy;
  let endX = tx;
  let endY = ty;
  const dAim = Math.hypot(tx - ox, ty - oy);

  if (spec.motion === 'flight_strike') {
    const travel = Math.max(130, Math.min(range, dAim > 40 ? dAim : range * 0.85));
    endX = ox + Math.cos(ang) * travel;
    endY = oy + Math.sin(ang) * travel;
  } else if (spec.self) {
    drawX = ox;
    drawY = oy;
    endX = ox;
    endY = oy;
  } else {
    // sky_drop / ground_formation / erupt_burst at aimed target (or centered on caster if self-aoe)
    const maxDist = Math.min(range, 340);
    if (dAim > 16) {
      const clamped = Math.min(dAim, maxDist);
      drawX = ox + Math.cos(ang) * clamped;
      drawY = oy + Math.sin(ang) * clamped;
    } else {
      drawX = ox;
      drawY = oy;
    }
    endX = drawX;
    endY = drawY;
  }

  const c1 = ev.elemColor && ev.elemColor !== '#80deea' ? ev.elemColor : spec.c1;
  const c2 = spec.c2 || ev.elemColor2 || '#ffffff';

  G.FX.push(acquireFxObject({
    k: 'moba_vfx',
    vfxRecipeId: ev.vfxRecipeId,
    mobaKind: ev.mechanicType || 'aoe_detonate_burst',
    x: Math.round(drawX),
    y: Math.round(drawY),
    x2: Math.round(endX),
    y2: Math.round(endY),
    angle: ang,
    r: rad,
    range,
    c: c1,
    c2,
    life: dur,
    m: dur,
    _pooled: true,
  }));

  // Emit crisp elemental/divine burst particles around origin/target (fast, pooled, 0 shadowBlur!)
  const pCount = spec.divine ? 12 : 7;
  const px0 = spec.motion === 'flight_strike' ? ox : drawX;
  const py0 = spec.motion === 'flight_strike' ? oy : drawY;
  for (let i = 0; i < pCount; i++) {
    const pa = spec.motion === 'flight_strike'
      ? ang + (Math.random() - 0.5) * 1.05
      : (Math.PI * 2 * i) / pCount + (Math.random() - 0.5) * 0.35;
    const spd = (spec.divine ? 135 : 95) + Math.random() * 95;
    G.FX.push(acquireFxObject({
      k: 'p',
      x: px0 + (Math.random() - 0.5) * 16,
      y: py0 + (Math.random() - 0.5) * 16,
      vx: Math.cos(pa) * spd,
      vy: Math.sin(pa) * spd,
      c: i % 2 === 0 ? c2 : c1,
      r: spec.divine ? 4.4 : 3.4,
      life: 0.34 + Math.random() * 0.24,
      m: 0.58,
      _pooled: true,
    }));
  }

  if (!isRemote && spec.divine) {
    G.shake = Math.max(G.shake || 0, 0.28);
  }
  return true;
}

/**
 * Helper to draw a non-class PNG sprite with exact aspect, optional left-aim flip, and clean fallback.
 */
function drawPngOrFallback(ctx, key, size, angle, flipWhenLeft, c1, c2, prog) {
  const img = loadNonClassVfxSprite(key);
  ctx.save();
  if (angle) ctx.rotate(angle);
  if (flipWhenLeft && Math.abs(angle) > Math.PI / 2) {
    ctx.scale(1, -1);
  }
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
  } else {
    // Clean geometric Canvas 2D fallback while PNG is still streaming on first cast
    const r = size * 0.38;
    stampFastGlow(ctx, 0, 0, r * 1.15, c1, 0.5);
    drawFastGlowPath(ctx, c1, c2, 8, 3, () => {
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.65 + prog * 0.35), -Math.PI * 0.45, Math.PI * 0.45);
    });
  }
  ctx.restore();
}

/**
 * Draw any `nc_*` VFX object inside `drawMobaSkillFx` (`js/render/skillVfxEngine.js`).
 * ZERO `ctx.shadowBlur` — uses `stampFastGlow` & `drawFastGlowPath` for 60fps!
 */
export function drawNonClassSkillFx(ctx, f, prog, a) {
  if (!f || !isNonClassVfxRecipe(f.vfxRecipeId)) return false;
  const { key, spec } = getSpecForRecipe(f.vfxRecipeId);
  const c1 = f.c || spec.c1 || '#facc15';
  const c2 = f.c2 || spec.c2 || '#ffffff';
  const baseSize = spec.size || 164;
  const isRightFacing = RIGHT_FACING_KEYS.has(key);
  const ang = Number(f.angle) || 0;

  // Smooth fade-in (0..0.12) and fade-out (0.72..1.0)
  const fadeIn = Math.min(1, prog / 0.12);
  const fadeOut = prog > 0.72 ? Math.max(0, (1 - prog) / 0.28) : 1;
  const alpha = Math.max(0, Math.min(1, a * fadeIn * fadeOut));

  ctx.save();

  if (spec.motion === 'flight_strike') {
    // Ease-out flight from (f.x, f.y) -> (f.x2, f.y2) with luminous wake & impact burst!
    const tFly = Math.min(1, prog / 0.78);
    const ease = 1 - Math.pow(1 - tFly, 2.4);
    const cx = f.x + (f.x2 - f.x) * ease;
    const cy = f.y + (f.y2 - f.y) * ease;

    // 1. Energy slipstream beam behind projectile
    if (prog < 0.85) {
      ctx.globalAlpha = alpha * 0.55;
      drawFastGlowPath(ctx, c1, c2, spec.divine ? 14 : 9, spec.divine ? 5 : 3, () => {
        ctx.beginPath();
        const tailX = f.x + (cx - f.x) * 0.28;
        const tailY = f.y + (cy - f.y) * 0.28;
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(cx, cy);
      });
    }

    // 2. Subtle afterimage trail for punchy speed feel
    if (tFly > 0.12 && tFly < 0.92) {
      const ghostEase = Math.max(0, ease - 0.14);
      const gx = f.x + (f.x2 - f.x) * ghostEase;
      const gy = f.y + (f.y2 - f.y) * ghostEase;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.globalAlpha = alpha * 0.34;
      drawPngOrFallback(ctx, key, baseSize * 0.88, ang, isRightFacing, c1, c2, prog);
      ctx.restore();
    }

    // 3. Main crisp directional sprite (auto-flips vertically when aiming left!)
    const scaleCurve = 0.76 + Math.sin(Math.min(1, tFly) * Math.PI * 0.65) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha * 0.52;
    stampFastGlow(ctx, 0, 0, baseSize * 0.42 * scaleCurve, c1, 0.55);
    ctx.globalAlpha = alpha;
    drawPngOrFallback(ctx, key, baseSize * scaleCurve, ang, isRightFacing, c1, c2, prog);
    ctx.restore();

    // 4. Endpoint impact shockwave flare (0.62..1.0)
    if (prog >= 0.60) {
      const ip = (prog - 0.60) / 0.40;
      ctx.save();
      ctx.translate(f.x2, f.y2);
      ctx.globalAlpha = Math.max(0, (1 - ip) * 0.78);
      stampFastGlow(ctx, 0, 0, (spec.divine ? 96 : 64) * (0.5 + ip * 0.7), c2, 0.65);
      drawFastGlowPath(ctx, c1, c2, spec.divine ? 8 : 5, 2.5, () => {
        ctx.beginPath();
        ctx.arc(0, 0, (spec.divine ? 78 : 52) * (0.25 + ip * 0.9), 0, Math.PI * 2);
      });
      ctx.restore();
    }
  } else if (spec.motion === 'sky_drop') {
    // 4-beat sky slam: telegraph ground rune (0..0.18) -> plunging drop (0.12..0.38) -> shockwave + linger
    const dropT = Math.min(1, Math.max(0, (prog - 0.06) / 0.28));
    const dropEase = 1 - Math.pow(1 - dropT, 3);
    const dropOffsetY = (1 - dropEase) * -175;
    const hitProg = prog > 0.30 ? Math.min(1, (prog - 0.30) / 0.70) : 0;

    // Ground target ring + fast glow
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.globalAlpha = alpha * (hitProg > 0 ? 0.68 * (1 - hitProg * 0.5) : 0.72);
    stampFastGlow(ctx, 0, 0, baseSize * (0.48 + hitProg * 0.26), c1, 0.52);
    drawFastGlowPath(ctx, c1, c2, spec.divine ? 7 : 5, 2.2, () => {
      ctx.beginPath();
      const ringR = (baseSize * 0.40) * (0.45 + Math.min(1, prog * 1.4) * 0.65);
      ctx.ellipse(0, 10, ringR, ringR * 0.52, 0, 0, Math.PI * 2);
    });
    ctx.restore();

    // Falling / slamming sprite
    const impactScale = hitProg > 0 ? (1.08 - hitProg * 0.12) : (0.82 + dropEase * 0.26);
    ctx.save();
    ctx.translate(f.x, f.y + dropOffsetY);
    ctx.globalAlpha = alpha;
    drawPngOrFallback(ctx, key, baseSize * impactScale, 0, false, c1, c2, prog);
    ctx.restore();

    // Radial impact shockwave right at touch-down (0.30..0.80)
    if (prog >= 0.28 && prog <= 0.86) {
      const sp = (prog - 0.28) / 0.58;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.globalAlpha = Math.max(0, (1 - sp) * 0.85);
      drawFastGlowPath(ctx, c1, c2, spec.divine ? 10 : 6, 3, () => {
        ctx.beginPath();
        const rExp = baseSize * (0.28 + sp * 0.58);
        ctx.ellipse(0, 12, rExp, rExp * 0.56, 0, 0, Math.PI * 2);
      });
      ctx.restore();
    }
  } else if (spec.motion === 'ground_formation') {
    // Expanding sacred formation / seal / cosmos with graceful spin & divine halo
    const popEase = prog < 0.20 ? (0.45 + 0.62 * (1 - Math.pow(1 - prog / 0.20, 2))) : (1.07 - (prog - 0.20) * 0.08);
    const spinAng = (spec.spin || 0) * prog * Math.PI * 1.4;

    ctx.save();
    ctx.translate(f.x, f.y);

    // Outer radiant aura glow
    ctx.globalAlpha = alpha * 0.55;
    stampFastGlow(ctx, 0, 0, baseSize * 0.58 * popEase, c1, 0.55);

    // Divine outer halo pulse for Divine / Cấp Thần manuals
    if (spec.divine) {
      ctx.globalAlpha = alpha * 0.75;
      drawFastGlowPath(ctx, c1, c2, 7, 2.5, () => {
        ctx.beginPath();
        ctx.arc(0, 0, baseSize * 0.52 * (0.72 + prog * 0.36), 0, Math.PI * 2);
      });
    }

    // Main rotating formation PNG
    ctx.globalAlpha = alpha;
    drawPngOrFallback(ctx, key, baseSize * popEase, spinAng, false, c1, c2, prog);

    // Rising energy sparks inside formation
    ctx.globalAlpha = alpha * 0.85;
    for (let s = 0; s < (spec.divine ? 6 : 4); s++) {
      const sa = spinAng * 1.5 + (Math.PI * 2 * s) / (spec.divine ? 6 : 4);
      const sr = baseSize * 0.36 * (0.85 + Math.sin(prog * 6 + s) * 0.15);
      const sx = Math.cos(sa) * sr;
      const sy = Math.sin(sa) * sr - prog * 18;
      ctx.fillStyle = s % 2 === 0 ? c2 : c1;
      ctx.beginPath();
      ctx.arc(sx, sy, spec.divine ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // erupt_burst: punchy explosion / elemental pillar / phoenix nirvana / solar sun / underworld claw
    const punch = prog < 0.22
      ? (0.42 + 0.72 * (1 - Math.pow(1 - prog / 0.22, 2.5)))
      : (1.14 - (prog - 0.22) * 0.18);

    ctx.save();
    ctx.translate(f.x, f.y);

    // Base glow + expanding shockwave ring
    ctx.globalAlpha = alpha * 0.58;
    stampFastGlow(ctx, 0, 0, baseSize * 0.56 * punch, c1, 0.62);
    if (prog < 0.65) {
      const rp = prog / 0.65;
      ctx.globalAlpha = Math.max(0, (1 - rp) * 0.78);
      drawFastGlowPath(ctx, c1, c2, spec.divine ? 9 : 6, 2.6, () => {
        ctx.beginPath();
        ctx.arc(0, 0, baseSize * (0.22 + rp * 0.52), 0, Math.PI * 2);
      });
    }

    // Crisp central sprite
    ctx.globalAlpha = alpha;
    drawPngOrFallback(ctx, key, baseSize * punch, 0, false, c1, c2, prog);
    ctx.restore();
  }

  ctx.restore();
  return true;
}
