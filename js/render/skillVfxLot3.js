// ============================================================================
// LOT 3 BESPOKE SKILL VFX ENGINE — 36 UNIQUE RECIPES FOR THE NEXT 6 CLASSES
//   1. kimcuong  (Kim Cương Tự)        — #d97706, #f59e0b, #78350f
//   2. tinhthan  (Tinh Thần Các)       — #1e1b4b, #fef08a, #818cf8
//   3. khoiloi   (Khôi Lỗi Môn)        — #b45309, #22d3ee, #475569
//   4. nguthu    (Ngự Thú Tông)        — #92400e, #f59e0b, #4ade80
//   5. amluat    (Âm Luật Cung)        — #f472b6, #fde047, #fdf2f8
//   6. quycoc    (U Minh Quỷ Cốc)      — #14b8a6, #1e293b, #a3e635
//
// Strict Guarantees:
//   - 36/36 unique `vfxRecipeId` with 0 duplicate `geometry|motionCurve|impactType`
//     (and 0 overlap with Lot 1 & Lot 2 -> 108/108 unique across Lots 1 + 2 + 3!)
//   - 4-beat visual arc on every recipe: anticipation (0..0.16) -> body (0.16..0.68)
//     -> impact (0.68..0.88) -> afterglow (0.88..1.00)
//   - ZERO expensive canvas shadow blur, ZERO Hanzi rune boxes, ZERO canvas text labels
//   - Self-contained PNG cache for `assets/sprites/vfx/lot3/*.png` with error-lock,
//     early class preload, Canvas 2D fallback, and horizontal left-aim flip
//     (`ctx.scale(1, -1)` after `ctx.rotate(angle)` when |angle| > PI/2) for all 3 right-facing PNGs!
// ============================================================================

import { drawFastGlowPath, stampFastGlow, acquireFxObject } from './vfxPool.js';

export const LOT3_CLASS_IDS = Object.freeze([
  'kimcuong',
  'tinhthan',
  'khoiloi',
  'nguthu',
  'amluat',
  'quycoc',
]);

export const LOT3_PNG_KEYS = Object.freeze([
  'kim_cuong_phat_tuong',
  'tinh_than_thien_van_ban',
  'khoi_loi_phao_dai',
  'khoi_loi_cu_nhan',
  'ngu_thu_manh_ho',
  'ngu_thu_linh_lang',
  'am_luat_co_cam',
  'u_minh_cua_am_phu',
]);

export const LOT3_RIGHT_FACING_PNG_KEYS = Object.freeze([
  'khoi_loi_phao_dai',
  'ngu_thu_manh_ho',
  'ngu_thu_linh_lang',
]);

const RIGHT_FACING_SET = new Set(LOT3_RIGHT_FACING_PNG_KEYS);

const CLASS_PNG_MAP = Object.freeze({
  kimcuong: ['kim_cuong_phat_tuong'],
  tinhthan: ['tinh_than_thien_van_ban'],
  khoiloi: ['khoi_loi_phao_dai', 'khoi_loi_cu_nhan'],
  nguthu: ['ngu_thu_manh_ho', 'ngu_thu_linh_lang'],
  amluat: ['am_luat_co_cam'],
  quycoc: ['u_minh_cua_am_phu'],
});

// Self-contained PNG cache with permanent error lock (ZERO per-frame 404 retries!)
const _spriteCache = new Map();
const _preloadedClasses = new Set();

export function getLot3SpritePath(key) {
  return `assets/sprites/vfx/lot3/${key}.png`;
}

export function loadLot3VfxSprite(key) {
  if (!key || !LOT3_PNG_KEYS.includes(key)) return null;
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
  img.src = getLot3SpritePath(key);
  return null;
}

export function preloadLot3VfxForClass(classId) {
  if (!classId || _preloadedClasses.has(classId)) return;
  const list = CLASS_PNG_MAP[classId];
  if (!list) return;
  _preloadedClasses.add(classId);
  for (const key of list) loadLot3VfxSprite(key);
}

export function preloadAllLot3VfxSprites() {
  for (const key of LOT3_PNG_KEYS) loadLot3VfxSprite(key);
}

export function getLot3SpriteCacheStatus() {
  const out = {};
  for (const key of LOT3_PNG_KEYS) {
    const e = _spriteCache.get(key);
    out[key] = e ? e.status : 'unloaded';
  }
  return out;
}

// ============================================================================
// 36 UNIQUE LOT 3 VFX RECIPES (108/108 UNIQUE SIGNATURES ACROSS LOTS 1 + 2 + 3!)
// ============================================================================
export const LOT3_VFX_RECIPES = Object.freeze({
  // --- 1. KIM CƯƠNG TỰ (#d97706, #f59e0b, #78350f) ---
  kc_s1_bronze_palm_shock: {
    id: 'kc_s1_bronze_palm_shock', classId: 'kimcuong', slot: 0,
    geometry: 'bronze_palm_rounded_square_wave', motionCurve: 'short_fade_in_palm_glide', impactType: 'rounded_box_push_rebound',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: null, durationSec: 0.58,
  },
  kc_s2_bell_wave_daze: {
    id: 'kc_s2_bell_wave_daze', classId: 'kimcuong', slot: 1,
    geometry: 'shoulder_bronze_bell_wobble_stars', motionCurve: 'toll_bounce_thick_sonic_ring', impactType: 'daze_star_scatter_push',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: null, durationSec: 0.68,
  },
  kc_s3_golden_bell_dome: {
    id: 'kc_s3_golden_bell_dome', classId: 'kimcuong', slot: 2,
    geometry: 'translucent_engraved_temple_bell', motionCurve: 'overhead_drop_bronze_shimmer', impactType: 'resonant_bell_aegis_hum',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: null, durationSec: 0.96,
  },
  kc_s4_6ring_staff_quake: {
    id: 'kc_s4_6ring_staff_quake', classId: 'kimcuong', slot: 3,
    geometry: 'six_iron_rings_zen_staff_quake', motionCurve: 'vertical_stomp_concentric_tremor', impactType: 'radial_earth_knockdown_wave',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: null, durationSec: 0.74,
  },
  kc_s5_prayer_beads_transfer: {
    id: 'kc_s5_prayer_beads_transfer', classId: 'kimcuong', slot: 4,
    geometry: 'floating_golden_prayer_bead_rosary', motionCurve: 'ally_to_tank_bead_flow_orbit', impactType: 'compassion_ward_transfer_glow',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: null, durationSec: 0.86,
  },
  kc_s6_buddha_twin_palms: {
    id: 'kc_s6_buddha_twin_palms', classId: 'kimcuong', slot: 5,
    geometry: 'colossal_buddha_bust_clapping_palms', motionCurve: 'towering_rise_bilateral_clap', impactType: 'golden_clap_crush_stun',
    palette: ['#d97706', '#f59e0b', '#78350f'], pngKey: 'kim_cuong_phat_tuong', durationSec: 1.25,
  },

  // --- 2. TINH THẦN CÁC (#1e1b4b, #fef08a, #818cf8) ---
  tt_s1_4point_star_chain: {
    id: 'tt_s1_4point_star_chain', classId: 'tinhthan', slot: 0,
    geometry: 'four_point_star_constellation_ray', motionCurve: 'overhead_mark_neighbor_hop', impactType: 'astral_chain_twinkle',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: null, durationSec: 0.60,
  },
  tt_s2_tri_star_reveal_zone: {
    id: 'tt_s2_tri_star_reveal_zone', classId: 'tinhthan', slot: 1,
    geometry: 'asymmetric_three_star_triangle_rim', motionCurve: 'vertex_connect_reveal_pulse', impactType: 'true_sight_crit_shimmer',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: null, durationSec: 0.86,
  },
  tt_s3_60deg_comet_crash: {
    id: 'tt_s3_60deg_comet_crash', classId: 'tinhthan', slot: 2,
    geometry: 'diagonal_60deg_gold_blue_comet', motionCurve: 'high_sky_steep_plunge', impactType: 'stardust_crater_chill',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: null, durationSec: 0.78,
  },
  tt_s4_astrolabe_slow_turret: {
    id: 'tt_s4_astrolabe_slow_turret', classId: 'tinhthan', slot: 3,
    geometry: 'tilted_celestial_astrolabe_dial', motionCurve: 'eccentric_spin_beam_lock', impactType: 'lunar_mirror_tether_slow',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: 'tinh_than_thien_van_ban', durationSec: 1.05,
  },
  tt_s5_milkyway_haste_bridge: {
    id: 'tt_s5_milkyway_haste_bridge', classId: 'tinhthan', slot: 4,
    geometry: 'curved_translucent_milkyway_ribbon', motionCurve: 'dual_point_nebula_unfurl', impactType: 'starlight_haste_mana_stream',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: null, durationSec: 0.92,
  },
  tt_s6_big_dipper_7star_drop: {
    id: 'tt_s6_big_dipper_7star_drop', classId: 'tinhthan', slot: 5,
    geometry: 'big_dipper_seven_star_canopy', motionCurve: 'sequential_lightup_mass_collapse', impactType: 'cosmic_stardust_shred_nova',
    palette: ['#1e1b4b', '#fef08a', '#818cf8'], pngKey: null, durationSec: 1.28,
  },

  // --- 3. KHÔI LỖI MÔN (#b45309, #22d3ee, #475569) ---
  kl_s1_3_gear_ricochet: {
    id: 'kl_s1_3_gear_ricochet', classId: 'khoiloi', slot: 0,
    geometry: 'three_spinning_iron_saw_gears', motionCurve: 'tube_fire_ground_ricochet_skip', impactType: 'grey_metal_spark_burst',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: null, durationSec: 0.62,
  },
  kl_s2_wood_ox_shield_wall: {
    id: 'kl_s2_wood_ox_shield_wall', classId: 'khoiloi', slot: 1,
    geometry: 'folding_wooden_ox_scarecrow_wall', motionCurve: 'tumble_unfold_spring_lock', impactType: 'sawdust_coil_push_guard',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: null, durationSec: 0.84,
  },
  kl_s3_5_copper_puppet_strings: {
    id: 'kl_s3_5_copper_puppet_strings', classId: 'khoiloi', slot: 2,
    geometry: 'five_fine_copper_shoulder_wires', motionCurve: 'taut_harpoon_pin_jerk', impactType: 'marionette_stiff_bind',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: null, durationSec: 0.72,
  },
  kl_s4_steam_twin_turret: {
    id: 'kl_s4_steam_twin_turret', classId: 'khoiloi', slot: 3,
    geometry: 'bronze_twin_barrel_steam_turret', motionCurve: 'deploy_swivel_hot_shot_vent', impactType: 'steam_puff_cannon_salvo',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: 'khoi_loi_phao_dai', durationSec: 1.05,
  },
  kl_s5_2_crawler_gear_mines: {
    id: 'kl_s5_2_crawler_gear_mines', classId: 'khoiloi', slot: 4,
    geometry: 'twin_legged_clockwork_crawler_mines', motionCurve: 'skitter_chase_spring_detonate', impactType: 'flying_coil_cog_blast',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: null, durationSec: 0.84,
  },
  kl_s6_mech_colossus_piston: {
    id: 'kl_s6_mech_colossus_piston', classId: 'khoiloi', slot: 5,
    geometry: 'assembling_bronze_mech_colossus', motionCurve: 'spiral_assemble_dual_piston_slam', impactType: 'pressurized_steam_disassemble',
    palette: ['#b45309', '#22d3ee', '#475569'], pngKey: 'khoi_loi_cu_nhan', durationSec: 1.28,
  },

  // --- 4. NGỰ THÚ TÔNG (#92400e, #f59e0b, #4ade80) ---
  nt_s1_tiger_phantom_lunge: {
    id: 'nt_s1_tiger_phantom_lunge', classId: 'nguthu', slot: 0,
    geometry: 'amber_spirit_tiger_shoulder_lunge', motionCurve: 'compress_mist_pounce_rend', impactType: 'golden_sand_armor_tear',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: 'ngu_thu_manh_ho', durationSec: 0.78,
  },
  nt_s2_hawk_circle_dive: {
    id: 'nt_s2_hawk_circle_dive', classId: 'nguthu', slot: 1,
    geometry: 'circling_phantom_hawk_wind_beak', motionCurve: 'overhead_loop_angled_swoop', impactType: 'feather_gale_mark_peck',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: null, durationSec: 0.84,
  },
  nt_s3_wolf_howl_v_wave: {
    id: 'nt_s3_wolf_howl_v_wave', classId: 'nguthu', slot: 2,
    geometry: 'v_shaped_howl_wave_wolf_visage', motionCurve: 'directional_roar_cone_echo', impactType: 'feral_frenzy_knockback_roar',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: null, durationSec: 0.70,
  },
  nt_s4_twin_spirit_wolves_orbit: {
    id: 'nt_s4_twin_spirit_wolves_orbit', classId: 'nguthu', slot: 3,
    geometry: 'counter_orbit_twin_steppe_wolves', motionCurve: 'low_foot_circle_dart_bite', impactType: 'emerald_fang_leech_snap',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: 'ngu_thu_linh_lang', durationSec: 0.96,
  },
  nt_s5_rhino_charge_plow: {
    id: 'nt_s5_rhino_charge_plow', classId: 'nguthu', slot: 4,
    geometry: 'bronze_rhino_head_dust_plumes', motionCurve: 'linear_ram_billow_flanks', impactType: 'horned_plow_toss_armor',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: null, durationSec: 0.74,
  },
  nt_s6_3wave_beast_stampede: {
    id: 'nt_s6_3wave_beast_stampede', classId: 'nguthu', slot: 5,
    geometry: 'three_wave_tiger_wolf_hawk_herd', motionCurve: 'staggered_stampede_cross_sweep', impactType: 'steppe_dust_trample_wave',
    palette: ['#92400e', '#f59e0b', '#4ade80'], pngKey: 'ngu_thu_manh_ho', durationSec: 1.32,
  },

  // --- 5. ÂM LUẬT CUNG (#f472b6, #fde047, #fdf2f8) ---
  al_s1_sine_string_snap: {
    id: 'al_s1_sine_string_snap', classId: 'amluat', slot: 0,
    geometry: 'taut_zither_string_high_sine', motionCurve: 'pluck_oscillate_snap_shard', impactType: 'razor_note_twang_cut',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: null, durationSec: 0.58,
  },
  al_s2_5note_wave_heal: {
    id: 'al_s2_5note_wave_heal', classId: 'amluat', slot: 1,
    geometry: 'five_floating_antique_music_notes', motionCurve: 'bobbing_melody_wave_perch', impactType: 'rose_halo_gentle_heal',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: null, durationSec: 0.80,
  },
  al_s3_twin_horn_silence: {
    id: 'al_s3_twin_horn_silence', classId: 'amluat', slot: 2,
    geometry: 'opposing_trumpet_flare_sonic_fans', motionCurve: 'bilateral_skull_clamp_shatter', impactType: 'broken_note_silence_ring',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: null, durationSec: 0.72,
  },
  al_s4_infinity_ribbon_disrupt: {
    id: 'al_s4_infinity_ribbon_disrupt', classId: 'amluat', slot: 3,
    geometry: 'horizontal_figure8_infinity_silk', motionCurve: 'lemniscate_dual_target_weave', impactType: 'harmonic_tempo_sap',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: null, durationSec: 0.84,
  },
  al_s5_5staff_bounce_ring: {
    id: 'al_s5_5staff_bounce_ring', classId: 'amluat', slot: 4,
    geometry: 'five_concentric_curved_music_staves', motionCurve: 'seesaw_bouncing_note_beats', impactType: 'rhythmic_stave_jolt_slow',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: null, durationSec: 0.90,
  },
  al_s6_guqin_web_pluck_burst: {
    id: 'al_s6_guqin_web_pluck_burst', classId: 'amluat', slot: 5,
    geometry: 'center_guqin_crisscross_string_web', motionCurve: 'web_tension_unison_twang_pop', impactType: 'symphonic_repel_ally_bloom',
    palette: ['#f472b6', '#fde047', '#fdf2f8'], pngKey: 'am_luat_co_cam', durationSec: 1.26,
  },

  // --- 6. U MINH QUỶ CỐC (#14b8a6, #1e293b, #a3e635) ---
  qc_s1_bone_hand_ankle_grab: {
    id: 'qc_s1_bone_hand_ankle_grab', classId: 'quycoc', slot: 0,
    geometry: 'pale_skeletal_hand_shadow_erupt', motionCurve: 'underfoot_clutch_ash_crumble', impactType: 'chilling_bone_grip_slow',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: null, durationSec: 0.60,
  },
  qc_s2_3_wisp_curve_dart: {
    id: 'qc_s2_3_wisp_curve_dart', classId: 'quycoc', slot: 1,
    geometry: 'three_curved_tail_willow_wisps', motionCurve: 'hop_orbit_sudden_skew_dart', impactType: 'ghost_fire_curse_shred',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: null, durationSec: 0.78,
  },
  qc_s3_soul_extract_drain: {
    id: 'qc_s3_soul_extract_drain', classId: 'quycoc', slot: 2,
    geometry: 'ghost_smoke_cord_pale_soul_figure', motionCurve: 'tether_rip_soul_pull_inward', impactType: 'dual_hp_mp_soul_absorb',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: null, durationSec: 0.88,
  },
  qc_s4_burnt_talisman_blind: {
    id: 'qc_s4_burnt_talisman_blind', classId: 'quycoc', slot: 3,
    geometry: 'charred_yellow_paper_talisman_scroll', motionCurve: 'tumbling_spin_slap_vibrate', impactType: 'nether_smoke_hex_blind',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: null, durationSec: 0.78,
  },
  qc_s5_ghost_parade_fissure: {
    id: 'qc_s5_ghost_parade_fissure', classId: 'quycoc', slot: 4,
    geometry: 'grey_rift_six_faceless_cloaked_wraiths', motionCurve: 'sinuous_parade_line_pierce', impactType: 'stacked_curse_chill_pass',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: null, durationSec: 0.96,
  },
  qc_s6_underworld_gate_chains: {
    id: 'qc_s6_underworld_gate_chains', classId: 'quycoc', slot: 5,
    geometry: 'cracked_stone_underworld_gate_chains', motionCurve: 'door_creak_mist_spew_chain_whip', impactType: 'nether_fear_reap_restore',
    palette: ['#14b8a6', '#1e293b', '#a3e635'], pngKey: 'u_minh_cua_am_phu', durationSec: 1.28,
  },
});

export function isLot3VfxRecipe(recipeId) {
  return Boolean(recipeId && Object.prototype.hasOwnProperty.call(LOT3_VFX_RECIPES, recipeId));
}

export function getLot3VfxRecipe(recipeId) {
  return isLot3VfxRecipe(recipeId) ? LOT3_VFX_RECIPES[recipeId] : null;
}

// ============================================================================
// 4-BEAT TIMING CURVE HELPER (`anticipation -> body -> impact -> afterglow`)
// ============================================================================
function getVfxBeats(prog) {
  const p = Math.max(0, Math.min(1, Number(prog) || 0));
  const anticipation = p < 0.16 ? (p / 0.16) : 1;
  const body = p < 0.16 ? 0 : Math.min(1, (p - 0.16) / 0.52);
  const impact = p < 0.68 ? 0 : Math.min(1, (p - 0.68) / 0.20);
  const afterglow = p < 0.88 ? 0 : Math.min(1, (p - 0.88) / 0.12);
  return { p, anticipation, body, impact, afterglow, isAntic: p < 0.16 };
}

function easeOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * Draw a Lot 3 PNG VFX sprite with MANDATORY directional flip:
 * For the 3 right-facing PNGs (`khoi_loi_phao_dai`, `ngu_thu_manh_ho`, `ngu_thu_linh_lang`),
 * whenever `Math.abs(angle) > Math.PI / 2` (aiming left), ALWAYS apply `ctx.scale(1, -1)`
 * AFTER `ctx.rotate(angle)` so it NEVER flies or aims upside down!
 */
export function drawLot3Sprite(ctx, key, x, y, w, h, angle = 0, { alpha = 1, upright = false, fallbackFn = null } = {}) {
  const img = loadLot3VfxSprite(key);
  ctx.save();
  ctx.translate(x, y);
  if (!upright && angle) {
    ctx.rotate(angle);
    if (RIGHT_FACING_SET.has(key) && Math.abs(angle) > Math.PI / 2) {
      ctx.scale(1, -1);
    }
  }
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  if (img && img.naturalWidth > 0) {
    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    let dw = w;
    let dh = h;
    if (dw / Math.max(1, dh) > aspect) dw = dh * aspect;
    else dh = dw / Math.max(0.1, aspect);
    ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
  } else if (typeof fallbackFn === 'function') {
    fallbackFn(ctx, w, h);
  }
  ctx.restore();
}

// ============================================================================
// CRISP CANVAS 2D FALLBACKS (used ONLY while PNG is still loading)
// ============================================================================
function fallbackBuddha(ctx, w, h, pal) {
  ctx.fillStyle = pal[1]; ctx.strokeStyle = pal[2]; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, -h * 0.22, w * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillRect(-w * 0.24, -h * 0.04, w * 0.48, h * 0.40);
  ctx.fillRect(-w * 0.44, -h * 0.10, w * 0.14, h * 0.34);
  ctx.fillRect(w * 0.30, -h * 0.10, w * 0.14, h * 0.34);
}
function fallbackAstrolabe(ctx, w, h, pal) {
  const r = Math.min(w, h) * 0.42;
  ctx.fillStyle = pal[0]; ctx.strokeStyle = pal[1]; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = pal[2]; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.85, r * 0.42, 0.5, 0, Math.PI * 2); ctx.stroke();
}
function fallbackTurret(ctx, w, h, pal) {
  ctx.fillStyle = pal[0]; ctx.strokeStyle = pal[2]; ctx.lineWidth = 2.5;
  ctx.fillRect(-w * 0.32, -h * 0.22, w * 0.48, h * 0.44);
  ctx.fillRect(w * 0.12, -h * 0.16, w * 0.34, h * 0.12);
  ctx.fillRect(w * 0.12, h * 0.04, w * 0.34, h * 0.12);
  ctx.fillStyle = pal[1]; ctx.beginPath(); ctx.arc(-w * 0.08, 0, w * 0.10, 0, Math.PI * 2); ctx.fill();
}
function fallbackColossus(ctx, w, h, pal) {
  ctx.fillStyle = pal[0]; ctx.strokeStyle = pal[2]; ctx.lineWidth = 3;
  ctx.fillRect(-w * 0.28, -h * 0.14, w * 0.56, h * 0.48);
  ctx.fillRect(-w * 0.16, -h * 0.38, w * 0.32, h * 0.22);
  ctx.fillStyle = pal[1]; ctx.beginPath(); ctx.arc(0, h * 0.06, w * 0.12, 0, Math.PI * 2); ctx.fill();
}
function fallbackBeast(ctx, w, h, pal) {
  ctx.fillStyle = pal[1]; ctx.strokeStyle = pal[0]; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, 0, w * 0.36, h * 0.24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(w * 0.30, -h * 0.06, w * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}
function fallbackGuqin(ctx, w, h, pal) {
  ctx.fillStyle = pal[2]; ctx.strokeStyle = pal[0]; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-w * 0.46, -h * 0.28, w * 0.92, h * 0.56, 12); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = pal[1]; ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-w * 0.40, i * h * 0.09); ctx.lineTo(w * 0.40, i * h * 0.09); ctx.stroke(); }
}
function fallbackGate(ctx, w, h, pal) {
  ctx.fillStyle = pal[1]; ctx.strokeStyle = pal[0]; ctx.lineWidth = 3;
  ctx.fillRect(-w * 0.38, -h * 0.34, w * 0.32, h * 0.72);
  ctx.fillRect(w * 0.06, -h * 0.34, w * 0.32, h * 0.72);
  ctx.fillStyle = pal[0]; ctx.fillRect(-w * 0.06, -h * 0.34, w * 0.12, h * 0.72);
}

// Helper: crisp musical note icon (zero text!)
function drawMusicNote(ctx, x, y, sz, col1, col2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = col1; ctx.strokeStyle = col2; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.ellipse(-sz * 0.22, sz * 0.34, sz * 0.36, sz * 0.24, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = col1; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(sz * 0.08, sz * 0.26); ctx.lineTo(sz * 0.08, -sz * 0.56);
  ctx.quadraticCurveTo(sz * 0.52, -sz * 0.42, sz * 0.40, -sz * 0.06); ctx.stroke();
  ctx.restore();
}

// Helper: 4-point star polygon
function draw4PointStar(ctx, x, y, r, rot, fill, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const rr = k % 2 === 0 ? r : r * 0.30;
    if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// ============================================================================
// SPAWN UNIFIED LOT 3 VFX (IDENTICAL FOR LOCAL CASTER & REMOTE VIEWER!)
// ============================================================================
export function spawnLot3SkillVfx(G, ev, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !ev || !ev.vfxRecipeId) return false;
  const recipe = getLot3VfxRecipe(ev.vfxRecipeId);
  if (!recipe) return false;
  if (recipe.pngKey) loadLot3VfxSprite(recipe.pngKey);
  if (recipe.id === 'nt_s6_3wave_beast_stampede') loadLot3VfxSprite('ngu_thu_linh_lang');
  preloadLot3VfxForClass(recipe.classId);

  const ox = Number(ev.originX) || 0;
  const oy = Number(ev.originY) || 0;
  const tx = Number(ev.targetX) || ox;
  const ty = Number(ev.targetY) || oy;
  const ang = Number(ev.aimAngle) || 0;
  const range = Math.max(60, Number(ev.range) || 240);
  const rad = Math.max(40, Number(ev.radius) || 150);
  const width = Math.max(24, Number(ev.width) || 60);
  const coneDeg = Math.max(30, Number(ev.coneAngle ?? ev.coneDeg) || 105);
  const dur = Math.max(0.45, Math.min(2.2, recipe.durationSec || (Number(ev.durationMs) || 680) / 1000));
  const [c1, c2, c3] = recipe.palette;

  G.FX.push(acquireFxObject({
    k: 'moba_vfx',
    mobaKind: 'lot3_recipe',
    vfxRecipeId: recipe.id,
    x: ox,
    y: oy,
    x2: tx,
    y2: ty,
    angle: ang,
    range,
    r: rad,
    w: width,
    coneDeg,
    points: Array.isArray(ev.chainPoints) ? ev.chainPoints : null,
    c: c1,
    c2,
    c3,
    life: dur,
    m: dur,
    isRemote: Boolean(isRemote),
    _pooled: true,
  }));

  const useTarget = recipe.id.includes('comet') || recipe.id.includes('dipper') || recipe.id.includes('zone')
    || recipe.id.includes('turret') || recipe.id.includes('gate') || recipe.id.includes('guqin')
    || recipe.id.includes('staff') || recipe.id.includes('buddha') || recipe.id.includes('colossus');
  const bx = useTarget ? tx : ox;
  const by = useTarget ? ty : oy;
  for (let i = 0; i < 6; i++) {
    const pa = ang + ((i / 6) - 0.5) * Math.PI * 1.5;
    const spd = 62 + (i % 3) * 40;
    G.FX.push(acquireFxObject({
      k: 'p',
      x: bx + Math.cos(pa) * 14,
      y: by + Math.sin(pa) * 14,
      vx: Math.cos(pa) * spd,
      vy: Math.sin(pa) * spd - 10,
      c: i % 3 === 0 ? c1 : (i % 3 === 1 ? c2 : c3),
      r: 3.0 + (i % 2) * 1.2,
      life: 0.34 + (i % 3) * 0.08,
      m: 0.50,
      _pooled: true,
    }));
  }

  // Remote-only visual persistent mirrors (ZERO damage/buff duplication!)
  if (isRemote) {
    if (recipe.id === 'tt_s2_tri_star_reveal_zone' || recipe.id === 'tt_s5_milkyway_haste_bridge' || recipe.id === 'al_s5_5staff_bounce_ring') {
      if (!Array.isArray(G.groundZones)) G.groundZones = [];
      G.groundZones.push({
        x: tx, y: ty, originX: ox, originY: oy, angle: ang, r: rad,
        color: c1, color2: c2, color3: c3, life: 3.6, maxLife: 3.6,
        vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'kl_s2_wood_ox_shield_wall') {
      if (!Array.isArray(G.wallsActive)) G.wallsActive = [];
      G.wallsActive.push({
        x: tx, y: ty, angle: ang + Math.PI / 2, length: 190, thickness: 26,
        life: 3.6, maxLife: 3.6, color: c1, color2: c2, vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'kl_s4_steam_twin_turret' || recipe.id === 'tt_s4_astrolabe_slow_turret') {
      if (!Array.isArray(G.summons)) G.summons = [];
      G.summons.push({
        x: tx, y: ty, aimAngle: ang, life: 4.5, maxLife: 4.5,
        color: c1, color2: c2, vfxRecipeId: recipe.id, visualOnly: true,
      });
    }
  }
  return true;
}

// ============================================================================
// DRAW ANY OF THE 36 BESPOKE LOT 3 SKILL RECIPES (4-BEAT, ZERO SHADOW BLUR!)
// ============================================================================
export function drawLot3SkillFx(ctx, f, prog, a) {
  const recipe = getLot3VfxRecipe(f.vfxRecipeId);
  if (!recipe) return false;
  const beats = getVfxBeats(prog);
  const [c1, c2, c3] = recipe.palette;
  const ox = f.x || 0, oy = f.y || 0;
  const tx = f.x2 ?? ox, ty = f.y2 ?? oy;
  const ang = f.angle || 0;
  const range = f.range || 240;
  const rad = f.r || 150;
  const alphaFade = Math.max(0, Math.min(1, a * (1 - beats.afterglow * 0.5)));
  const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

  ctx.save();
  ctx.globalAlpha = alphaFade;

  // --------------------------------------------------------------------------
  // 1. KIM CƯƠNG TỰ (6 recipes)
  // --------------------------------------------------------------------------
  if (recipe.id === 'kc_s1_bronze_palm_shock') {
    const reach = Math.min(155, range) * easeOutCubic(beats.body);
    const px = ox + Math.cos(ang) * reach;
    const py = oy + Math.sin(ang) * reach;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    // Bronze palm imprint fading in
    ctx.fillStyle = `${c2}aa`; ctx.strokeStyle = c3; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.roundRect(-16, -20, 32, 40, 10); ctx.fill(); ctx.stroke();
    // Rounded-square shockwave ripple on impact
    const sq = 22 + beats.impact * 44;
    drawFastGlowPath(ctx, c1, '#fef3c7', 5.2, 2.0, () => {
      ctx.roundRect(-sq * 0.5, -sq * 0.72, sq, sq * 1.44, 14);
    });
    ctx.restore();
  } else if (recipe.id === 'kc_s2_bell_wave_daze') {
    // Small shoulder bronze bell tolling + thick circular soundwave + wobbling daze stars!
    const bellX = ox + 22, bellY = oy - 36 - Math.sin(beats.p * Math.PI * 3) * 8;
    ctx.fillStyle = c2; ctx.strokeStyle = c3; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(bellX, bellY, 12, Math.PI, Math.PI * 2); ctx.lineTo(bellX + 15, bellY + 12); ctx.lineTo(bellX - 15, bellY + 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    const rNow = rad * (0.28 + easeOutCubic(beats.body) * 0.72);
    drawFastGlowPath(ctx, c1, '#fef08a', 9.5, 3.2, () => { ctx.arc(ox, oy, rNow, 0, Math.PI * 2); });
    for (let k = 0; k < 5; k++) {
      const sa = (k / 5) * Math.PI * 2 + beats.p * 4;
      draw4PointStar(ctx, ox + Math.cos(sa) * rNow * 0.86, oy + Math.sin(sa) * rNow * 0.65 - 12, 9, sa, '#fef08a', c3);
    }
  } else if (recipe.id === 'kc_s3_golden_bell_dome') {
    // Translucent ornate golden temple bell descending overhead + resonant bronze shimmer ripples!
    const drop = easeOutCubic(Math.min(1, beats.p * 2.6));
    const by = oy - 68 * (1 - drop);
    const vib = Math.sin(nowSec * 36) * 2.5;
    ctx.save();
    ctx.translate(ox + vib, by);
    // Translucent engraved temple bell dome
    const bg = ctx.createRadialGradient(-12, -26, 8, 0, 0, 74);
    bg.addColorStop(0, 'rgba(254,243,199,0.58)');
    bg.addColorStop(0.55, 'rgba(245,158,11,0.36)');
    bg.addColorStop(1, 'rgba(120,53,15,0.52)');
    ctx.fillStyle = bg; ctx.strokeStyle = c2; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-54, 34);
    ctx.quadraticCurveTo(-52, -52, 0, -68);
    ctx.quadraticCurveTo(52, -52, 54, 34);
    ctx.quadraticCurveTo(0, 48, -54, 34);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Carved ancient horizontal relief bands & lotus ribs
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(0, 12, 50, 12, 0, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -18, 42, 10, 0, 0, Math.PI); ctx.stroke();
    // Expanding bronze shockwave ring at feet
    drawFastGlowPath(ctx, c1, '#fef08a', 4.8, 1.8, () => {
      ctx.ellipse(0, 34, 58 + beats.body * 42, 26 + beats.body * 18, 0, 0, Math.PI * 2);
    });
    ctx.restore();
  } else if (recipe.id === 'kc_s4_6ring_staff_quake') {
    // Zen staff stomp lighting 6 iron rings + even concentric earth tremor waves!
    ctx.save();
    ctx.translate(ox, oy);
    const rNow = rad * (0.22 + easeOutCubic(beats.body) * 0.78);
    for (let ring = 0; ring < 2; ring++) {
      const rr = rNow * (0.65 + ring * 0.35);
      drawFastGlowPath(ctx, ring === 0 ? c2 : c1, '#fef3c7', 7.0 - ring * 2, 2.2, () => {
        ctx.ellipse(0, 8, rr, rr * 0.66, 0, 0, Math.PI * 2);
      });
    }
    // 6 gleaming iron staff rings floating above staff head
    for (let k = 0; k < 6; k++) {
      const ra = (k / 6) * Math.PI * 2 + beats.p * 3;
      const rx = Math.cos(ra) * 26;
      const ry = -46 + Math.sin(ra) * 14;
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(rx, ry, 7, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  } else if (recipe.id === 'kc_s5_prayer_beads_transfer') {
    drawPrayerBeadsChain(ctx, ox, oy - 8, tx, ty - 8, nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'kc_s6_buddha_twin_palms') {
    // Colossal golden Buddha bust (`kim_cuong_phat_tuong.png`) rising 3x behind caster + twin bronze palms clapping inward!
    const rise = easeOutCubic(Math.min(1, beats.p * 2.4));
    const clap = easeOutCubic(Math.max(0, Math.min(1, (beats.p - 0.24) / 0.48)));
    const statueY = oy - 84 - rise * 14;
    stampFastGlow(ctx, ox, statueY, 132 * rise, c2, 0.52);
    drawLot3Sprite(ctx, 'kim_cuong_phat_tuong', ox, statueY, 245 * (0.72 + rise * 0.30), 245 * (0.72 + rise * 0.30), 0, {
      upright: true,
      alpha: Math.min(1, rise * 1.25) * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackBuddha(cCtx, w, h, recipe.palette),
    });
    // Twin huge bronze palms clapping horizontally from left & right onto (tx, ty)!
    const spread = Math.max(12, (1 - clap) * 145);
    for (const sgn of [-1, 1]) {
      const px = tx + sgn * spread;
      const py = ty;
      drawFastGlowPath(ctx, c1, '#fef08a', 9.0, 3.2, () => {
        ctx.roundRect(px - 22, py - 44, 44, 88, 16);
      });
    }
    if (clap > 0.72) {
      const shockR = rad * Math.min(1, (clap - 0.5) * 2.0);
      drawFastGlowPath(ctx, c2, '#fef9c3', 10.0, 3.4, () => {
        ctx.ellipse(tx, ty, shockR, shockR * 0.68, 0, 0, Math.PI * 2);
      });
    }

  // --------------------------------------------------------------------------
  // 2. TINH THẦN CÁC (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'tt_s1_4point_star_chain') {
    const pts = (Array.isArray(f.points) && f.points.length >= 2) ? f.points : [{ x: ox, y: oy }, { x: tx, y: ty }];
    for (let i = 0; i < pts.length - 1; i++) {
      drawFastGlowPath(ctx, c3, c2, 4.4, 1.8, () => { ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 1].x, pts[i + 1].y); });
      draw4PointStar(ctx, pts[i + 1].x, pts[i + 1].y - 26, 15, beats.p * 2.5, c2, c3);
    }
  } else if (recipe.id === 'tt_s2_tri_star_reveal_zone') {
    drawTriStarRevealZone(ctx, tx, ty, rad * (0.55 + easeOutCubic(beats.body) * 0.45), nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'tt_s3_60deg_comet_crash') {
    // Steep 60-degree comet plunging from upper-right sky leaving long gold-blue dust tail!
    const fall = easeOutCubic(Math.min(1, beats.body * 1.45));
    const startX = tx + 210, startY = ty - 340;
    const cx = startX + (tx - startX) * fall;
    const cy = startY + (ty - startY) * fall;
    drawFastGlowPath(ctx, c3, c2, 13.5, 4.8, () => { ctx.moveTo(startX, startY); ctx.lineTo(cx, cy); });
    draw4PointStar(ctx, cx, cy, 22, beats.p * 8, '#ffffff', c2);
    if (fall > 0.72) {
      stampFastGlow(ctx, tx, ty, rad * 0.72, c2, 0.65);
      drawFastGlowPath(ctx, c3, c2, 5.5, 2.0, () => { ctx.ellipse(tx, ty, rad * 0.78 * beats.impact, rad * 0.52 * beats.impact, 0, 0, Math.PI * 2); });
    }
  } else if (recipe.id === 'tt_s4_astrolabe_slow_turret') {
    // Tilted celestial astrolabe PNG spinning on ground & locking slow rays onto targets!
    const open = easeOutCubic(Math.min(1, beats.p * 2.4));
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(1, 0.72);
    drawLot3Sprite(ctx, 'tinh_than_thien_van_ban', 0, 0, 175 * (0.65 + open * 0.35), 175 * (0.65 + open * 0.35), beats.p * Math.PI * 2.0, {
      alpha: 0.96 * (1 - beats.afterglow * 0.4),
      fallbackFn: (cCtx, w, h) => fallbackAstrolabe(cCtx, w, h, recipe.palette),
    });
    ctx.restore();
    // Locking star rays radiating out
    for (let k = 0; k < 3; k++) {
      const ra = beats.p * 2.4 + (k / 3) * Math.PI * 2;
      drawFastGlowPath(ctx, c3, c2, 3.6, 1.4, () => {
        ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.cos(ra) * rad * 0.78, ty + Math.sin(ra) * rad * 0.56);
      });
    }
  } else if (recipe.id === 'tt_s5_milkyway_haste_bridge') {
    drawMilkyWayBridge(ctx, ox, oy, tx, ty, nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'tt_s6_big_dipper_7star_drop') {
    // Deep indigo sky shroud -> 7 Big Dipper stars light sequentially & connect -> crash down in stardust nova!
    const darkA = 0.42 * Math.sin(beats.p * Math.PI);
    ctx.save();
    ctx.fillStyle = `rgba(30,27,75,${darkA.toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(tx, ty, rad * 1.15, rad * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Classic 7-star Big Dipper shape centered around (tx, ty - 75)
    const dipper = [[-115, -62], [-68, -48], [-22, -32], [22, -10], [82, -18], [94, 34], [28, 38]];
    const collapse = easeOutCubic(Math.max(0, Math.min(1, (beats.p - 0.48) / 0.36)));
    const curPts = dipper.map(([dx, dy]) => ({
      x: tx + dx * (1 - collapse * 0.45),
      y: ty - 88 * (1 - collapse) + dy * (1 - collapse * 0.35),
    }));
    // Constellation lines connecting the 7 stars
    drawFastGlowPath(ctx, c3, c2, 4.2, 1.8, () => {
      for (let i = 0; i < curPts.length; i++) {
        if (i === 0) ctx.moveTo(curPts[i].x, curPts[i].y);
        else ctx.lineTo(curPts[i].x, curPts[i].y);
      }
      ctx.lineTo(curPts[3].x, curPts[3].y);
    });
    // Sequential 7 glowing stars + stardust bursts when crashing down
    curPts.forEach((pt, idx) => {
      const lit = Math.max(0, Math.min(1, (beats.p - idx * 0.05) * 6));
      if (lit <= 0) return;
      stampFastGlow(ctx, pt.x, pt.y, 26 * lit, idx % 2 === 0 ? c2 : c3, 0.72);
      draw4PointStar(ctx, pt.x, pt.y, 18 * lit, beats.p * 3 + idx, '#ffffff', c2);
    });
    if (collapse > 0.65) {
      drawFastGlowPath(ctx, c2, '#ffffff', 9.0, 3.0, () => {
        ctx.ellipse(tx, ty, rad * 0.92 * collapse, rad * 0.66 * collapse, 0, 0, Math.PI * 2);
      });
    }

  // --------------------------------------------------------------------------
  // 3. KHÔI LỖI MÔN (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'kl_s1_3_gear_ricochet') {
    const fly = easeOutCubic(Math.min(1, beats.body * 1.3));
    for (let k = -1; k <= 1; k++) {
      const ga = ang + k * 0.22;
      const gx = ox + Math.cos(ga) * range * fly;
      const gy = oy + Math.sin(ga) * range * fly;
      ctx.save(); ctx.translate(gx, gy); ctx.rotate(beats.p * 18 + k);
      ctx.fillStyle = c3; ctx.strokeStyle = c1; ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let t = 0; t < 12; t++) {
        const ta = (t / 12) * Math.PI * 2;
        const rr = t % 2 === 0 ? 14 : 9;
        if (t === 0) ctx.moveTo(Math.cos(ta) * rr, Math.sin(ta) * rr);
        else ctx.lineTo(Math.cos(ta) * rr, Math.sin(ta) * rr);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  } else if (recipe.id === 'kl_s2_wood_ox_shield_wall') {
    drawWoodOxWall(ctx, tx, ty, ang + Math.PI / 2, 190, nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'kl_s3_5_copper_puppet_strings') {
    for (let k = -2; k <= 2; k++) {
      const sy = ty - 28 + k * 9;
      drawFastGlowPath(ctx, c1, '#fef08a', 3.4, 1.4, () => {
        ctx.moveTo(ox, oy - 12);
        ctx.quadraticCurveTo((ox + tx) * 0.5, (oy + sy) * 0.5 - 18 + k * 6, tx + k * 5, sy);
      });
    }
    stampFastGlow(ctx, tx, ty - 14, 24, c2, 0.52);
  } else if (recipe.id === 'kl_s4_steam_twin_turret') {
    // Deploy `khoi_loi_phao_dai.png` aimed along `ang` (auto left-flip!) + hot shot + white steam puffs!
    drawLot3Sprite(ctx, 'khoi_loi_phao_dai', tx, ty, 118, 102, ang, {
      alpha: 0.98 * (1 - beats.afterglow * 0.4),
      fallbackFn: (cCtx, w, h) => fallbackTurret(cCtx, w, h, recipe.palette),
    });
    const muzzleX = tx + Math.cos(ang) * 52, muzzleY = ty + Math.sin(ang) * 52;
    drawFastGlowPath(ctx, c2, '#ffffff', 6.5, 2.4, () => {
      ctx.moveTo(muzzleX, muzzleY);
      ctx.lineTo(muzzleX + Math.cos(ang) * 140 * easeOutCubic(beats.body), muzzleY + Math.sin(ang) * 140 * easeOutCubic(beats.body));
    });
  } else if (recipe.id === 'kl_s5_2_crawler_gear_mines') {
    for (const sgn of [-1, 1]) {
      const mx = ox + (tx - ox) * easeOutCubic(beats.body) - Math.sin(ang) * sgn * 28;
      const my = oy + (ty - oy) * easeOutCubic(beats.body) + Math.cos(ang) * sgn * 28;
      drawCrawlerGearBug(ctx, mx, my, nowSec + sgn, recipe.palette);
    }
    if (beats.impact > 0) {
      drawFastGlowPath(ctx, c1, c2, 7.0, 2.4, () => { ctx.arc(tx, ty, 24 + beats.impact * 65, 0, Math.PI * 2); });
    }
  } else if (recipe.id === 'kl_s6_mech_colossus_piston') {
    // Armor pieces spiral-assemble into `khoi_loi_cu_nhan.png` -> 2 heavy piston slams venting cyan steam!
    const assemble = easeOutCubic(Math.min(1, beats.p * 2.5));
    const slamBounce = Math.sin(beats.body * Math.PI * 2) * 16;
    const colY = ty - 68 - (1 - assemble) * 32 + Math.abs(slamBounce);
    stampFastGlow(ctx, tx, colY, 108 * assemble, c2, 0.52);
    drawLot3Sprite(ctx, 'khoi_loi_cu_nhan', tx, colY, 224 * (0.68 + assemble * 0.34), 205 * (0.68 + assemble * 0.34), 0, {
      upright: true,
      alpha: Math.min(1, assemble * 1.25) * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackColossus(cCtx, w, h, recipe.palette),
    });
    // Pressurized steam burst rings from twin piston fists
    const ringR = rad * (0.32 + easeOutCubic(beats.body) * 0.66);
    drawFastGlowPath(ctx, c2, '#e0f2fe', 9.0, 3.0, () => {
      ctx.ellipse(tx, ty + 8, ringR, ringR * 0.62, 0, 0, Math.PI * 2);
    });

  // --------------------------------------------------------------------------
  // 4. NGỰ THÚ TÔNG (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'nt_s1_tiger_phantom_lunge') {
    // Compressed golden mist -> `ngu_thu_manh_ho.png` lunges from shoulder along `ang` (auto left-flip!) + golden sand burst!
    const lunge = easeOutCubic(Math.min(1, beats.body * 1.3));
    const lx = ox + Math.cos(ang) * Math.min(165, range) * lunge;
    const ly = oy + Math.sin(ang) * Math.min(165, range) * lunge;
    drawFastGlowPath(ctx, c2, '#fef08a', 11, 3.6, () => { ctx.moveTo(ox, oy); ctx.lineTo(lx, ly); });
    drawLot3Sprite(ctx, 'ngu_thu_manh_ho', lx, ly - 6, 158, 102, ang, {
      alpha: 0.96 * (1 - beats.afterglow * 0.5),
      fallbackFn: (cCtx, w, h) => fallbackBeast(cCtx, w, h, recipe.palette),
    });
    if (beats.impact > 0) stampFastGlow(ctx, lx, ly, 42 * beats.impact, c2, 0.55);
  } else if (recipe.id === 'nt_s2_hawk_circle_dive') {
    // Circling phantom hawk overhead swooping diagonally down with a wind beak streak!
    const ha = beats.p * Math.PI * 3.4;
    const hx = tx + Math.cos(ha) * 72 * (1 - beats.impact * 0.7);
    const hy = ty - 78 * (1 - beats.impact * 0.85) + Math.sin(ha) * 28;
    drawFastGlowPath(ctx, c3, c2, 5.2, 2.0, () => {
      ctx.moveTo(hx - 24, hy - 12); ctx.quadraticCurveTo(hx, hy - 28, hx + 24, hy - 12);
      ctx.lineTo(tx, ty);
    });
    stampFastGlow(ctx, hx, hy, 22, c2, 0.62);
  } else if (recipe.id === 'nt_s3_wolf_howl_v_wave') {
    // V-shaped acoustic howl waves projecting along `ang`!
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(ang);
    for (let w = 0; w < 3; w++) {
      const dist = 34 + easeOutCubic(beats.body) * (rad * (0.48 + w * 0.24));
      const spread = 32 + w * 22;
      drawFastGlowPath(ctx, w === 1 ? c3 : c2, '#fef9c3', 7.5 - w * 1.5, 2.4, () => {
        ctx.moveTo(dist - 28, -spread); ctx.lineTo(dist + 18, 0); ctx.lineTo(dist - 28, spread);
      });
    }
    ctx.restore();
  } else if (recipe.id === 'nt_s4_twin_spirit_wolves_orbit') {
    drawTwinSpiritWolvesOrbit(ctx, ox, oy, 72, nowSec * 4.4, alphaFade, recipe.palette);
  } else if (recipe.id === 'nt_s5_rhino_charge_plow') {
    // Bronze rhino ramming wedge + billowing dust plumes flanking the dash line!
    drawFastGlowPath(ctx, c1, c2, 16, 5.2, () => { ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); });
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang);
    ctx.fillStyle = c2; ctx.strokeStyle = c1; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(38, 0); ctx.lineTo(-16, -28); ctx.lineTo(-8, 0); ctx.lineTo(-16, 28); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  } else if (recipe.id === 'nt_s6_3wave_beast_stampede') {
    // 3 staggered stampede waves of `ngu_thu_manh_ho.png` & `ngu_thu_linh_lang.png` charging across battlefield along `ang`!
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const spanDist = Math.max(260, range * 0.85);
    const stampedeUnits = [
      { key: 'ngu_thu_manh_ho', delay: 0.00, lane: 0, w: 158, h: 102 },
      { key: 'ngu_thu_linh_lang', delay: 0.12, lane: -62, w: 136, h: 80 },
      { key: 'ngu_thu_linh_lang', delay: 0.14, lane: 62, w: 136, h: 80 },
      { key: 'ngu_thu_manh_ho', delay: 0.24, lane: -34, w: 142, h: 92 },
      { key: 'ngu_thu_linh_lang', delay: 0.28, lane: 38, w: 132, h: 78 },
    ];
    for (const u of stampedeUnits) {
      const localT = Math.max(0, Math.min(1, (beats.p - u.delay) / 0.72));
      if (localT <= 0) continue;
      const moveT = 0.22 + 0.78 * (0.65 * localT + 0.35 * easeOutCubic(localT));
      const ux = ox + Math.cos(ang) * spanDist * moveT + nx * u.lane;
      const uy = oy + Math.sin(ang) * spanDist * moveT + ny * u.lane;
      // Golden steppe dust wake behind each beast
      drawFastGlowPath(ctx, u.key === 'ngu_thu_manh_ho' ? c2 : c3, '#fef3c7', 10, 3.0, () => {
        ctx.moveTo(ux - Math.cos(ang) * 90, uy - Math.sin(ang) * 90);
        ctx.lineTo(ux, uy);
      });
      drawLot3Sprite(ctx, u.key, ux, uy, u.w, u.h, ang, {
        alpha: 0.96 * (1 - beats.afterglow * 0.45),
        fallbackFn: (cCtx, w, h) => fallbackBeast(cCtx, w, h, recipe.palette),
      });
    }

  // --------------------------------------------------------------------------
  // 5. ÂM LUẬT CUNG (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'al_s1_sine_string_snap') {
    // High-amplitude plucked zither string vibrating along `ang` then snapping musical shards!
    const dist = Math.max(140, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const amp = 26 * (1 - beats.impact * 0.7) * Math.cos(beats.p * Math.PI * 9);
    drawFastGlowPath(ctx, c1, c2, 5.8, 2.2, () => {
      for (let s = 0; s <= 18; s++) {
        const t = s / 18;
        const off = Math.sin(t * Math.PI * 3) * amp;
        const px = ox + dx * t + nx * off;
        const py = oy + dy * t + ny * off;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    drawMusicNote(ctx, ox + dx * 0.88, oy + dy * 0.88 - 10, 14, c2, c1);
  } else if (recipe.id === 'al_s2_5note_wave_heal') {
    // 5 antique notes bobbing along a gentle melody wave blooming into a soft rose halo!
    for (let k = 0; k < 5; k++) {
      const t = Math.max(0, Math.min(1, beats.body * 1.25 - k * 0.10));
      const nx = ox + (tx - ox) * t;
      const ny = oy + (ty - oy) * t + Math.sin(t * Math.PI * 4 + k) * 20 - 12;
      drawMusicNote(ctx, nx, ny, 14, k % 2 === 0 ? c1 : c2, '#831843');
    }
    stampFastGlow(ctx, tx, ty, 44 * beats.body, c1, 0.45);
  } else if (recipe.id === 'al_s3_twin_horn_silence') {
    // 2 opposing flared horn soundwave cones clamping onto target head + shattering musical notes!
    const gap = Math.max(14, 96 * (1 - easeOutCubic(beats.body)));
    for (const sgn of [-1, 1]) {
      ctx.save();
      ctx.translate(tx + sgn * gap, ty - 10);
      ctx.scale(sgn, 1);
      for (let arc = 0; arc < 3; arc++) {
        drawFastGlowPath(ctx, arc === 1 ? c2 : c1, c3, 6.2 - arc, 2.0, () => {
          ctx.arc(28, 0, 22 + arc * 16, Math.PI - 0.85, Math.PI + 0.85);
        });
      }
      ctx.restore();
    }
    if (beats.impact > 0) {
      for (let k = 0; k < 4; k++) {
        const na = (k / 4) * Math.PI * 2 + beats.impact * 2;
        drawMusicNote(ctx, tx + Math.cos(na) * 32, ty - 14 + Math.sin(na) * 24, 12, c2, c1);
      }
    }
  } else if (recipe.id === 'al_s4_infinity_ribbon_disrupt') {
    // Horizontal infinity (∞) silk sound ribbon weaving across target area!
    ctx.save();
    ctx.translate((ox + tx) * 0.5, (oy + ty) * 0.5);
    ctx.rotate(ang);
    const aScale = Math.min(130, Math.max(70, Math.hypot(tx - ox, ty - oy) * 0.55));
    drawFastGlowPath(ctx, c1, c2, 6.4, 2.2, () => {
      for (let s = 0; s <= 32; s++) {
        const t = (s / 32) * Math.PI * 2 + beats.p * 4;
        const denom = 1 + Math.sin(t) * Math.sin(t);
        const px = (aScale * Math.cos(t)) / denom;
        const py = (aScale * Math.sin(t) * Math.cos(t)) / denom;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    ctx.restore();
  } else if (recipe.id === 'al_s5_5staff_bounce_ring') {
    drawFiveStaffMusicZone(ctx, tx, ty, rad * (0.52 + easeOutCubic(beats.body) * 0.48), nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'al_s6_guqin_web_pluck_burst') {
    // Center `am_luat_co_cam.png` launching a crisscrossing luminous string web -> unison pluck shock burst!
    const open = easeOutCubic(Math.min(1, beats.p * 2.4));
    const webR = Math.min(205, rad * 0.96) * open;
    // Crisscrossing luminous golden-pink harp web vibrating violently on pluck!
    const twang = Math.sin(nowSec * 44) * 8 * (beats.body > 0.4 ? 1 : 0.3);
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI + 0.18;
      const x1 = tx + Math.cos(a0) * webR, y1 = ty + Math.sin(a0) * webR * 0.72;
      const x2 = tx - Math.cos(a0) * webR, y2 = ty - Math.sin(a0) * webR * 0.72;
      drawFastGlowPath(ctx, k % 2 === 0 ? c1 : c2, c3, 4.4, 1.6, () => {
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(tx + twang * Math.sin(a0), ty - twang * Math.cos(a0), x2, y2);
      });
    }
    stampFastGlow(ctx, tx, ty, 72 * open, c1, 0.45);
    // Symmetrical Horizontal Guqin PNG hovering crisply at center!
    drawLot3Sprite(ctx, 'am_luat_co_cam', tx, ty - 14, 198 * (0.72 + open * 0.30), 68 * (0.72 + open * 0.30), 0, {
      upright: true,
      alpha: 0.98 * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackGuqin(cCtx, w, h, recipe.palette),
    });
    for (let n = 0; n < 5; n++) {
      const na = (n / 5) * Math.PI * 2 + beats.p * 3.5;
      drawMusicNote(ctx, tx + Math.cos(na) * webR * 0.68, ty + Math.sin(na) * webR * 0.48 - 10, 14, n % 2 === 0 ? c2 : c1, '#831843');
    }

  // --------------------------------------------------------------------------
  // 6. U MINH QUỶ CỐC (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'qc_s1_bone_hand_ankle_grab') {
    // Pale skeletal teal-white hand erupting from shadow puddle beneath target feet!
    const rise = easeOutCubic(Math.min(1, beats.body * 1.5));
    ctx.fillStyle = `${c2}cc`;
    ctx.beginPath(); ctx.ellipse(tx, ty + 10, 34 * rise, 16 * rise, 0, 0, Math.PI * 2); ctx.fill();
    for (let f = -2; f <= 2; f++) {
      drawFastGlowPath(ctx, c1, '#e2e8f0', 4.6, 1.8, () => {
        ctx.moveTo(tx + f * 6, ty + 10);
        ctx.quadraticCurveTo(tx + f * 12, ty - 18 * rise, tx + f * 7, ty - 34 * rise);
      });
    }
  } else if (recipe.id === 'qc_s2_3_wisp_curve_dart') {
    // 3 willow-o-wisps hopping around caster then darting on skewed curved arcs to target!
    for (let k = 0; k < 3; k++) {
      const t = easeOutCubic(Math.min(1, beats.body * 1.25));
      const curveSign = k - 1;
      const mx = (ox + tx) * 0.5 - Math.sin(ang) * curveSign * 78;
      const my = (oy + ty) * 0.5 + Math.cos(ang) * curveSign * 78;
      const wx = (1 - t) * (1 - t) * ox + 2 * (1 - t) * t * mx + t * t * tx;
      const wy = (1 - t) * (1 - t) * oy + 2 * (1 - t) * t * my + t * t * ty;
      stampFastGlow(ctx, wx, wy, 20, k === 1 ? c3 : c1, 0.72);
      ctx.fillStyle = k === 1 ? c3 : '#ccfbf1';
      ctx.beginPath(); ctx.arc(wx, wy, 6.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (recipe.id === 'qc_s3_soul_extract_drain') {
    drawSoulExtractTether(ctx, ox, oy - 8, tx, ty - 8, nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'qc_s4_burnt_talisman_blind') {
    // Charred yellow-black paper talisman spinning & slapping onto target emitting dark green hex smoke!
    const fly = easeOutCubic(Math.min(1, beats.body * 1.5));
    const sx = ox + (tx - ox) * fly;
    const sy = oy + (ty - oy) * fly - Math.sin(fly * Math.PI) * 32;
    const vib = fly >= 0.95 ? Math.sin(nowSec * 60) * 3 : 0;
    ctx.save();
    ctx.translate(sx + vib, sy - 14);
    ctx.rotate(fly < 0.95 ? beats.p * 14 : 0.12);
    ctx.fillStyle = '#fef08a'; ctx.strokeStyle = c2; ctx.lineWidth = 3;
    ctx.fillRect(-10, -22, 20, 44); ctx.strokeRect(-10, -22, 20, 44);
    // Abstract charred zigzag seal squiggle (NO text!)
    ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-4, -14); ctx.lineTo(4, -6); ctx.lineTo(-4, 2); ctx.lineTo(4, 12); ctx.stroke();
    ctx.restore();
    if (fly > 0.8) stampFastGlow(ctx, tx, ty - 12, 34, c1, 0.52);
  } else if (recipe.id === 'qc_s5_ghost_parade_fissure') {
    // Cold grey ground fissure -> 6 faceless cloaked specters gliding sinuously through formation!
    const dist = Math.max(160, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    drawFastGlowPath(ctx, c2, c1, 9.0, 2.8, () => { ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.cos(ang) * dist, oy + Math.sin(ang) * dist); });
    for (let g = 0; g < 6; g++) {
      const t = Math.max(0, Math.min(1, beats.body * 1.25 - g * 0.10));
      if (t <= 0) continue;
      const sway = Math.sin(t * Math.PI * 3 + g * 1.3) * 26;
      const gx = ox + Math.cos(ang) * dist * t + nx * sway;
      const gy = oy + Math.sin(ang) * dist * t + ny * sway;
      ctx.fillStyle = `${c2}dd`; ctx.strokeStyle = c1; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(gx, gy - 22); ctx.lineTo(gx + 12, gy + 10); ctx.lineTo(gx - 12, gy + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (recipe.id === 'qc_s6_underworld_gate_chains') {
    // Cracked ash-stone Underworld Gate (`u_minh_cua_am_phu.png`) spewing teal mist + lashing black iron chains!
    const rise = easeOutCubic(Math.min(1, beats.p * 2.5));
    const gateY = ty - 62 - rise * 14;
    stampFastGlow(ctx, tx, gateY + 12, 118 * rise, c1, 0.55);
    drawLot3Sprite(ctx, 'u_minh_cua_am_phu', tx, gateY, 215 * (0.72 + rise * 0.30), 220 * (0.72 + rise * 0.30), 0, {
      upright: true,
      alpha: Math.min(1, rise * 1.25) * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackGate(cCtx, w, h, recipe.palette),
    });
    // 4 lashing dark iron chains erupting outward from the cracked stone gate!
    const chainR = Math.min(190, rad * 0.92) * easeOutCubic(beats.body);
    for (let k = 0; k < 4; k++) {
      const ca = -0.65 + (k / 3) * 1.3 + (k % 2 === 0 ? 0 : Math.PI);
      const ex = tx + Math.cos(ca) * chainR;
      const ey = ty + Math.sin(ca) * chainR * 0.68;
      drawFastGlowPath(ctx, c2, c1, 6.2, 2.2, () => {
        ctx.moveTo(tx, ty - 10);
        ctx.quadraticCurveTo((tx + ex) * 0.5, (ty + ey) * 0.5 + Math.sin(nowSec * 14 + k) * 18, ex, ey);
      });
      stampFastGlow(ctx, ex, ey, 20, c3, 0.55);
    }
  }

  ctx.restore();
  return true;
}

// ============================================================================
// PERSISTENT ENTITY RENDERERS FOR LOT 3 (SUMMONS, WALLS, ZONES, TRAPS, ORBITS, TETHERS)
// ============================================================================
function drawPrayerBeadsChain(ctx, x1, y1, x2, y2, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 24) {
    // Solo mode: golden prayer beads orbiting caster peacefully!
    for (let k = 0; k < 8; k++) {
      const a = now * 3.4 + (k / 8) * Math.PI * 2;
      const bx = x1 + Math.cos(a) * 44, by = y1 + Math.sin(a) * 28;
      ctx.fillStyle = c2; ctx.strokeStyle = c3; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.arc(bx, by, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else {
    for (let k = 0; k <= 7; k++) {
      const t = ((k / 7) + now * 0.5) % 1;
      const bx = x1 + (x2 - x1) * t;
      const by = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 18;
      stampFastGlow(ctx, bx, by, 12, c2, 0.55);
      ctx.fillStyle = c2; ctx.strokeStyle = c3; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(bx, by, 5.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTriStarRevealZone(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const pts = [
    [cx - rad * 0.62, cy + rad * 0.34],
    [cx + rad * 0.68, cy + rad * 0.22],
    [cx - rad * 0.08, cy - rad * 0.58],
  ];
  ctx.fillStyle = 'rgba(129,140,248,0.16)';
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath(); ctx.fill();
  drawFastGlowPath(ctx, c3, c2, 4.2, 1.8, () => {
    ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath();
  });
  for (let k = 0; k < 3; k++) draw4PointStar(ctx, pts[k][0], pts[k][1], 14, now * 2 + k, c2, c3);
  ctx.restore();
}

function drawMilkyWayBridge(ctx, x1, y1, x2, y2, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const mx = (x1 + x2) * 0.5, my = (y1 + y2) * 0.5 - 32;
  drawFastGlowPath(ctx, c3, c2, 24, 6.0, () => {
    ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2);
  });
  for (let s = 0; s < 6; s++) {
    const t = ((s / 6) + now * 0.4) % 1;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
    const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
    draw4PointStar(ctx, px, py, 8, now * 3 + s, '#ffffff', c2);
  }
  ctx.restore();
}

function drawWoodOxWall(ctx, cx, cy, angle, length, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const half = length * 0.5;
  ctx.fillStyle = c1; ctx.strokeStyle = c3; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(-half, -14, length, 28, 8); ctx.fill(); ctx.stroke();
  // Bronze mechanical ox shield rivets & glowing cyan core
  ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
  for (const px of [-half * 0.65, half * 0.65]) {
    ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(px, 0, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCrawlerGearBug(ctx, x, y, now, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = c1; ctx.strokeStyle = c3; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = c3; ctx.lineWidth = 2;
  for (let l = -1; l <= 1; l++) {
    const wiggle = Math.sin(now * 18 + l * 2) * 4;
    ctx.beginPath(); ctx.moveTo(-10, l * 5); ctx.lineTo(-18, l * 7 + wiggle); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, l * 5); ctx.lineTo(18, l * 7 - wiggle); ctx.stroke();
  }
  ctx.restore();
}

function drawTwinSpiritWolvesOrbit(ctx, cx, cy, rad, spin, alpha, pal) {
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  for (let k = 0; k < 2; k++) {
    const dir = k === 0 ? 1 : -1;
    const a0 = spin * dir + k * Math.PI;
    const wx = cx + Math.cos(a0) * rad;
    const wy = cy + Math.sin(a0) * rad * 0.62;
    const tangent = Math.atan2(Math.cos(a0) * 0.62 * dir, -Math.sin(a0) * dir);
    stampFastGlow(ctx, wx, wy, 24, pal[2], 0.42);
    drawLot3Sprite(ctx, 'ngu_thu_linh_lang', wx, wy, 92, 54, tangent, {
      alpha: 0.96,
      fallbackFn: (cCtx, w, h) => fallbackBeast(cCtx, w, h, pal),
    });
  }
  ctx.restore();
}

function drawFiveStaffMusicZone(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  for (let ring = 0; ring < 5; ring++) {
    const rr = rad * (0.46 + ring * 0.13);
    ctx.strokeStyle = ring % 2 === 0 ? `${c1}bb` : `${c2}aa`;
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.68, 0, 0, Math.PI * 2); ctx.stroke();
  }
  for (let n = 0; n < 5; n++) {
    const na = now * 2.2 + (n / 5) * Math.PI * 2;
    const bounce = Math.abs(Math.sin(now * 8 + n * 1.4)) * 18;
    drawMusicNote(ctx, cx + Math.cos(na) * rad * 0.72, cy + Math.sin(na) * rad * 0.48 - bounce, 13, n % 2 === 0 ? c2 : c1, '#831843');
  }
  ctx.restore();
}

function drawSoulExtractTether(ctx, x1, y1, x2, y2, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const dx = x1 - x2, dy = y1 - y2;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist, ny = dx / dist;
  drawFastGlowPath(ctx, c1, c3, 6.0, 2.2, () => {
    ctx.moveTo(x2, y2);
    for (let s = 1; s <= 12; s++) {
      const t = s / 12;
      const wave = Math.sin(t * Math.PI * 3 - now * 9) * 12 * Math.sin(t * Math.PI);
      ctx.lineTo(x2 + dx * t + nx * wave, y2 + dy * t + ny * wave);
    }
  });
  // Translucent pale human soul wisp being pulled from enemy (t=0) back toward caster (t=1)!
  const st = (now * 1.15) % 1;
  const sx = x2 + dx * st;
  const sy = y2 + dy * st - Math.sin(st * Math.PI) * 16;
  stampFastGlow(ctx, sx, sy, 22, c1, 0.72);
  ctx.fillStyle = 'rgba(226,232,240,0.88)';
  ctx.beginPath(); ctx.arc(sx, sy - 8, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(sx - 7, sy - 1); ctx.lineTo(sx + 7, sy - 1); ctx.lineTo(sx, sy + 14); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawLot3PersistentEntity(ctx, entity, kind, now) {
  if (!entity || !entity.vfxRecipeId) return false;
  const recipe = getLot3VfxRecipe(entity.vfxRecipeId);
  if (!recipe) return false;
  const fade = Math.min(1, (entity.life || 1) / Math.min(0.6, entity.maxLife || 1));

  if (kind === 'summon') {
    if (recipe.id === 'kl_s4_steam_twin_turret') {
      const ang = Number(entity.aimAngle) || 0;
      stampFastGlow(ctx, entity.x, entity.y, 34, recipe.palette[1], 0.35 * fade);
      drawLot3Sprite(ctx, 'khoi_loi_phao_dai', entity.x, entity.y - 4, 108, 94, ang, {
        alpha: 0.96 * fade,
        fallbackFn: (cCtx, w, h) => fallbackTurret(cCtx, w, h, recipe.palette),
      });
      return true;
    }
    if (recipe.id === 'tt_s4_astrolabe_slow_turret') {
      ctx.save();
      ctx.translate(entity.x, entity.y);
      ctx.scale(1, 0.72);
      drawLot3Sprite(ctx, 'tinh_than_thien_van_ban', 0, 0, 148, 148, now * 1.6, {
        alpha: 0.94 * fade,
        fallbackFn: (cCtx, w, h) => fallbackAstrolabe(cCtx, w, h, recipe.palette),
      });
      ctx.restore();
      return true;
    }
  }

  if (kind === 'wall' && recipe.id === 'kl_s2_wood_ox_shield_wall') {
    drawWoodOxWall(ctx, entity.x, entity.y, entity.angle || 0, entity.length || 190, now, 0.95 * fade, recipe.palette);
    return true;
  }

  if (kind === 'zone') {
    if (recipe.id === 'tt_s2_tri_star_reveal_zone') {
      drawTriStarRevealZone(ctx, entity.x, entity.y, entity.r || 175, now, 0.90 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'tt_s5_milkyway_haste_bridge') {
      drawMilkyWayBridge(ctx, entity.originX ?? entity.x - 120, entity.originY ?? entity.y, entity.x, entity.y, now, 0.90 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'al_s5_5staff_bounce_ring') {
      drawFiveStaffMusicZone(ctx, entity.x, entity.y, entity.r || 180, now, 0.90 * fade, recipe.palette);
      return true;
    }
  }

  if (kind === 'trap' && recipe.id === 'kl_s5_2_crawler_gear_mines') {
    drawCrawlerGearBug(ctx, entity.x, entity.y, now, recipe.palette);
    return true;
  }

  if (kind === 'orbit' && recipe.id === 'nt_s4_twin_spirit_wolves_orbit') {
    drawTwinSpiritWolvesOrbit(ctx, entity.x, entity.y, entity.r || 68, now * 4.4, 0.96, recipe.palette);
    return true;
  }

  if (kind === 'tether') {
    const ox = entity.originX ?? entity.x ?? 0;
    const oy = (entity.originY ?? entity.y ?? 0) - 8;
    const tx = entity.target ? entity.target.x : entity.tx;
    const ty = (entity.target ? entity.target.y : entity.ty) - 8;
    if (recipe.id === 'kc_s5_prayer_beads_transfer') {
      drawPrayerBeadsChain(ctx, ox, oy, tx, ty, now, 0.95 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'qc_s3_soul_extract_drain') {
      drawSoulExtractTether(ctx, ox, oy, tx, ty, now, 0.96 * fade, recipe.palette);
      return true;
    }
  }

  return false;
}
