// ============================================================================
// LOT 1 BESPOKE SKILL VFX ENGINE — 36 UNIQUE RECIPES FOR THE 6 ORIGINAL CLASSES
//   1. lamnganthao   (Lam Ngân Thảo)       — #22c55e, #06b6d4, #fde047
//   2. haothienchuy  (Hạo Thiên Chùy)      — #334155, #ea580c, #facc15
//   3. hoaphuonghoang(Hỏa Phượng Hoàng)    — #f97316, #dc2626, #fef08a
//   4. thatsatkiem   (Thất Sát Kiếm)       — #f8fafc, #38bdf8, #64748b
//   5. uminhlinhmieu (U Minh Linh Miêu)    — #581c87, #c084fc, #2dd4bf
//   6. cuubaoluuly   (Cửu Bảo Lưu Ly Tháp) — #eab308, #34d399, #60a5fa
//
// Strict Guarantees:
//   - 36/36 unique `vfxRecipeId` with 0 duplicate `geometry|motionCurve|impactType` signatures
//   - 4-beat visual arc on every recipe: anticipation (0..0.16) -> body -> impact -> afterglow
//   - ZERO `ctx.shadowBlur`, ZERO Hanzi rune boxes, ZERO brown sticks, ZERO red triangles
//   - Self-contained PNG cache for `assets/sprites/vfx/lot1/*.png` with error-lock (no 404 retry spam),
//     early class preload, Canvas 2D fallback, and horizontal left-aim flip (`scale(1, -1)` when |angle| > PI/2)
// ============================================================================

import { drawFastGlowPath, stampFastGlow, acquireFxObject } from './vfxPool.js';

export const LOT1_CLASS_IDS = Object.freeze([
  'lamnganthao',
  'haothienchuy',
  'hoaphuonghoang',
  'thatsatkiem',
  'uminhlinhmieu',
  'cuubaoluuly',
]);

export const LOT1_PNG_KEYS = Object.freeze([
  'lam_ngan_co_thu',
  'hao_thien_trong_chuy',
  'hoa_phuong_hoang',
  'phuong_hoang_canh',
  'tieu_kiem_bac',
  'u_minh_linh_mieu',
  'cuu_bao_luu_ly_thap',
]);

const RIGHT_FACING_PNG_KEYS = new Set([
  'hoa_phuong_hoang',
  'tieu_kiem_bac',
  'u_minh_linh_mieu',
]);

const CLASS_PNG_MAP = Object.freeze({
  lamnganthao: ['lam_ngan_co_thu'],
  haothienchuy: ['hao_thien_trong_chuy'],
  hoaphuonghoang: ['hoa_phuong_hoang', 'phuong_hoang_canh'],
  thatsatkiem: ['tieu_kiem_bac'],
  uminhlinhmieu: ['u_minh_linh_mieu'],
  cuubaoluuly: ['cuu_bao_luu_ly_thap'],
});

// Self-contained PNG sprite cache (marks failed loads permanently -> ZERO per-frame 404 retries!)
const _spriteCache = new Map(); // key -> { status: 'loading'|'ready'|'error', img: HTMLImageElement|null }
const _preloadedClasses = new Set();

export function getLot1SpritePath(key) {
  return `assets/sprites/vfx/lot1/${key}.png`;
}

export function loadLot1VfxSprite(key) {
  if (!key || !LOT1_PNG_KEYS.includes(key)) return null;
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
    // Permanently mark error so we NEVER spam 404 network retries every frame!
    entry.status = 'error';
    entry.img = null;
  };
  img.src = getLot1SpritePath(key);
  return null;
}

export function preloadLot1VfxForClass(classId) {
  if (!classId || _preloadedClasses.has(classId)) return;
  const list = CLASS_PNG_MAP[classId];
  if (!list) return;
  _preloadedClasses.add(classId);
  for (const key of list) loadLot1VfxSprite(key);
}

export function preloadAllLot1VfxSprites() {
  for (const key of LOT1_PNG_KEYS) loadLot1VfxSprite(key);
}

export function getLot1SpriteCacheStatus() {
  const out = {};
  for (const key of LOT1_PNG_KEYS) {
    const e = _spriteCache.get(key);
    out[key] = e ? e.status : 'unloaded';
  }
  return out;
}

// ============================================================================
// 36 UNIQUE LOT 1 VFX RECIPES (0 DUPLICATE `geometry|motionCurve|impactType`)
// ============================================================================
export const LOT1_VFX_RECIPES = Object.freeze({
  // --- 1. LAM NGÂN THẢO (#22c55e, #06b6d4, #fde047) ---
  lnt_s1_vine_cone_spike: {
    id: 'lnt_s1_vine_cone_spike', classId: 'lamnganthao', slot: 0,
    geometry: 'zigzag_vine_cone_spikes', motionCurve: 'erupt_diagonal_fan', impactType: 'pollen_thorn_burst',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: null, durationSec: 0.62,
  },
  lnt_s2_helix_leaf_shield: {
    id: 'lnt_s2_helix_leaf_shield', classId: 'lamnganthao', slot: 1,
    geometry: 'double_helix_bark_scales', motionCurve: 'spiral_wrap_orbit', impactType: 'leaf_shard_shatter',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: null, durationSec: 0.78,
  },
  lnt_s3_lasso_root_bind: {
    id: 'lnt_s3_lasso_root_bind', classId: 'lamnganthao', slot: 2,
    geometry: 'whip_lasso_loop', motionCurve: 'cinch_tighten_coil', impactType: 'inverted_blossom_bind',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: null, durationSec: 0.74,
  },
  lnt_s4_sine_leaf_heal: {
    id: 'lnt_s4_sine_leaf_heal', classId: 'lamnganthao', slot: 3,
    geometry: 'luminous_leaf_stream', motionCurve: 'homing_sine_ribbon', impactType: 'spring_dew_bloom',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: null, durationSec: 0.76,
  },
  lnt_s5_root_pulse_zone: {
    id: 'lnt_s5_root_pulse_zone', classId: 'lamnganthao', slot: 4,
    geometry: 'five_root_vein_web', motionCurve: 'heartbeat_radial_pulse', impactType: 'vital_pollen_updraft',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: null, durationSec: 0.85,
  },
  lnt_s6_ancient_tree_lash: {
    id: 'lnt_s6_ancient_tree_lash', classId: 'lamnganthao', slot: 5,
    geometry: 'ancient_tree_eight_vines', motionCurve: 'canopy_rise_cross_slam', impactType: 'emerald_quake_bind',
    palette: ['#22c55e', '#06b6d4', '#fde047'], pngKey: 'lam_ngan_co_thu', durationSec: 1.35,
  },

  // --- 2. HẠO THIÊN CHÙY (#334155, #ea580c, #facc15) ---
  htc_s1_crack_slam: {
    id: 'htc_s1_crack_slam', classId: 'haothienchuy', slot: 0,
    geometry: 'overhead_hammer_arc_120', motionCurve: 'vertical_cleave_drop', impactType: 'trident_fissure_pebbles',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: null, durationSec: 0.60,
  },
  htc_s2_spin_flail_dust: {
    id: 'htc_s2_spin_flail_dust', classId: 'haothienchuy', slot: 1,
    geometry: 'tilted_flail_dual_rings', motionCurve: 'double_360_whirl', impactType: 'friction_spark_dust',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: null, durationSec: 0.82,
  },
  htc_s3_dash_u_shockwave: {
    id: 'htc_s3_dash_u_shockwave', classId: 'haothienchuy', slot: 2,
    geometry: 'trench_u_shock_wave', motionCurve: 'bull_rush_skid', impactType: 'armor_shatter_push',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: null, durationSec: 0.64,
  },
  htc_s4_anvil_barrier: {
    id: 'htc_s4_anvil_barrier', classId: 'haothienchuy', slot: 3,
    geometry: 'forged_iron_bulwark_plates', motionCurve: 'anvil_plant_lock', impactType: 'welding_spark_rebound',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: null, durationSec: 0.76,
  },
  htc_s5_triple_diag_hammers: {
    id: 'htc_s5_triple_diag_hammers', classId: 'haothienchuy', slot: 4,
    geometry: 'triple_45deg_hammer_silhouettes', motionCurve: 'staggered_diagonal_fall', impactType: 'tiered_dust_stun',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: null, durationSec: 0.88,
  },
  htc_s6_molten_giant_hammer: {
    id: 'htc_s6_molten_giant_hammer', classId: 'haothienchuy', slot: 5,
    geometry: 'giant_molten_warhammer', motionCurve: 'parabolic_leap_crater', impactType: 'magma_crater_launch',
    palette: ['#334155', '#ea580c', '#facc15'], pngKey: 'hao_thien_trong_chuy', durationSec: 1.08,
  },

  // --- 3. HỎA PHƯỢNG HOÀNG (#f97316, #dc2626, #fef08a) ---
  hph_s1_feather_converge: {
    id: 'hph_s1_feather_converge', classId: 'hoaphuonghoang', slot: 0,
    geometry: 'triple_flame_feathers', motionCurve: 'fan_converge_arc', impactType: 'spiral_cinder_scorch',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: null, durationSec: 0.58,
  },
  hph_s2_wing_dash_ember: {
    id: 'hph_s2_wing_dash_ember', classId: 'hoaphuonghoang', slot: 1,
    geometry: 'spread_phoenix_wings_ribbon', motionCurve: 'forward_wave_dash', impactType: 'ember_wake_ignite',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: 'phuong_hoang_canh', durationSec: 0.68,
  },
  hph_s3_living_7_flame_wall: {
    id: 'hph_s3_living_7_flame_wall', classId: 'hoaphuonghoang', slot: 2,
    geometry: 'semicircle_seven_living_flames', motionCurve: 'undulating_plume_curtain', impactType: 'searing_push_embers',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: null, durationSec: 0.80,
  },
  hph_s4_ember_rain_scorch: {
    id: 'hph_s4_ember_rain_scorch', classId: 'hoaphuonghoang', slot: 3,
    geometry: 'overhead_vortex_teardrops', motionCurve: 'gravity_drip_cascade', impactType: 'cracked_charcoal_pool',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: null, durationSec: 0.88,
  },
  hph_s5_phoenix_v_flyby: {
    id: 'hph_s5_phoenix_v_flyby', classId: 'hoaphuonghoang', slot: 4,
    geometry: 'v_formation_three_phoenixes', motionCurve: 'staggered_wingbeat_pass', impactType: 'comet_spark_corridor',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: 'hoa_phuong_hoang', durationSec: 1.25,
  },
  hph_s6_rebirth_egg_nova: {
    id: 'hph_s6_rebirth_egg_nova', classId: 'hoaphuonghoang', slot: 5,
    geometry: 'cracking_magma_egg_phoenix', motionCurve: 'implode_then_dual_nova', impactType: 'golden_feather_rain_heal',
    palette: ['#f97316', '#dc2626', '#fef08a'], pngKey: 'hoa_phuong_hoang', durationSec: 1.12,
  },

  // --- 4. THẤT SÁT KIẾM (#f8fafc, #38bdf8, #64748b) ---
  tsk_s1_double_x_crescent: {
    id: 'tsk_s1_double_x_crescent', classId: 'thatsatkiem', slot: 0,
    geometry: 'twin_x_crescent_blades', motionCurve: 'cross_snap_shears', impactType: 'steel_lightning_wound',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: null, durationSec: 0.52,
  },
  tsk_s2_needle_sword_beam: {
    id: 'tsk_s2_needle_sword_beam', classId: 'thatsatkiem', slot: 1,
    geometry: 'tapered_needle_sword_lance', motionCurve: 'coaxial_wind_spiral', impactType: 'piercing_sonic_ring',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: null, durationSec: 0.56,
  },
  tsk_s3_zigzag_triple_mark: {
    id: 'tsk_s3_zigzag_triple_mark', classId: 'thatsatkiem', slot: 2,
    geometry: 'z_path_silver_threads', motionCurve: 'three_node_blink_zig', impactType: 'synchronized_tri_flash',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: null, durationSec: 0.78,
  },
  tsk_s4_orbit_ellipse_blades: {
    id: 'tsk_s4_orbit_ellipse_blades', classId: 'thatsatkiem', slot: 3,
    geometry: 'four_tilted_orbit_swords', motionCurve: 'inclined_ellipse_guard', impactType: 'counter_blade_flick',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: 'tieu_kiem_bac', durationSec: 0.72,
  },
  tsk_s5_hexagram_sword_tether: {
    id: 'tsk_s5_hexagram_sword_tether', classId: 'thatsatkiem', slot: 4,
    geometry: 'six_planted_hexagram_swords', motionCurve: 'silk_wire_pulse_slice', impactType: 'silver_lattice_bleed',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: 'tieu_kiem_bac', durationSec: 0.90,
  },
  tsk_s6_rift_vertical_cleave: {
    id: 'tsk_s6_rift_vertical_cleave', classId: 'thatsatkiem', slot: 5,
    geometry: 'sky_cleave_space_rift', motionCurve: 'inhale_charge_035_split', impactType: 'white_cyan_chasm_tear',
    palette: ['#f8fafc', '#38bdf8', '#64748b'], pngKey: null, durationSec: 1.05,
  },

  // --- 5. U MINH LINH MIÊU (#581c87, #c084fc, #2dd4bf) ---
  umlm_s1_triple_claw_slash: {
    id: 'umlm_s1_triple_claw_slash', classId: 'uminhlinhmieu', slot: 0,
    geometry: 'three_curved_shadow_claws', motionCurve: 'rake_arc_snap', impactType: 'jade_tip_crit_glint',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: null, durationSec: 0.52,
  },
  umlm_s2_scatter_backstab: {
    id: 'umlm_s2_scatter_backstab', classId: 'uminhlinhmieu', slot: 1,
    geometry: 'scattered_shadow_motes_eyes', motionCurve: 'disperse_reappear_rear', impactType: 'jade_pupil_backstab_flash',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: null, durationSec: 0.62,
  },
  umlm_s3_decoy_cat_pounce: {
    id: 'umlm_s3_decoy_cat_pounce', classId: 'uminhlinhmieu', slot: 2,
    geometry: 'backflip_phantom_cat_decoy', motionCurve: 'vault_leave_06s_pounce', impactType: 'ink_smoke_slow_burst',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: 'u_minh_linh_mieu', durationSec: 0.78,
  },
  umlm_s4_pawprint_stride: {
    id: 'umlm_s4_pawprint_stride', classId: 'uminhlinhmieu', slot: 3,
    geometry: 'curling_tail_mist_pawprints', motionCurve: 'prowl_glide_stride', impactType: 'jade_evasion_shimmer',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: null, durationSec: 0.74,
  },
  umlm_s5_scissor_shadow_claws: {
    id: 'umlm_s5_scissor_shadow_claws', classId: 'uminhlinhmieu', slot: 4,
    geometry: 'twin_cat_eyes_scissor_claws', motionCurve: 'pincer_cross_clamp', impactType: 'execute_shadow_crunch',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: null, durationSec: 0.68,
  },
  umlm_s6_pentagram_5_dash: {
    id: 'umlm_s6_pentagram_5_dash', classId: 'uminhlinhmieu', slot: 5,
    geometry: 'violet_mist_pentagram_phantoms', motionCurve: 'five_point_dash_dive', impactType: 'brief_stealth_shroud_drop',
    palette: ['#581c87', '#c084fc', '#2dd4bf'], pngKey: null, durationSec: 1.05,
  },

  // --- 6. CỬU BẢO LƯU LY THÁP (#eab308, #34d399, #60a5fa) ---
  cbllt_s1_prism_beam_tether: {
    id: 'cbllt_s1_prism_beam_tether', classId: 'cuubaoluuly', slot: 0,
    geometry: 'tricolor_prism_ribbon_ray', motionCurve: 'harmonic_beam_lock', impactType: 'crystalline_empower_chime',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: null, durationSec: 0.66,
  },
  cbllt_s2_hex_purify_wave: {
    id: 'cbllt_s2_hex_purify_wave', classId: 'cuubaoluuly', slot: 1,
    geometry: 'flat_hex_prism_ankle_ribbons', motionCurve: 'outward_cleanse_sweep', impactType: 'miasma_dispel_sparkle',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: null, durationSec: 0.74,
  },
  cbllt_s3_crystal_pillars_guard: {
    id: 'cbllt_s3_crystal_pillars_guard', classId: 'cuubaoluuly', slot: 2,
    geometry: 'three_curved_glass_pillars', motionCurve: 'arc_rise_facet_flash', impactType: 'triangle_refract_aegis',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: null, durationSec: 0.78,
  },
  cbllt_s4_mirror_refract_split: {
    id: 'cbllt_s4_mirror_refract_split', classId: 'cuubaoluuly', slot: 3,
    geometry: 'tilted_crystal_mirror_y_rays', motionCurve: 'incident_split_fork', impactType: 'dual_prism_ricochet',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: null, durationSec: 0.64,
  },
  cbllt_s5_chandelier_heal_rain: {
    id: 'cbllt_s5_chandelier_heal_rain', classId: 'cuubaoluuly', slot: 4,
    geometry: 'chandelier_crystal_beads_mosaic', motionCurve: 'cascading_drop_shatter', impactType: 'stained_glass_heal_bloom',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: null, durationSec: 0.88,
  },
  cbllt_s6_tower_octagram_shield: {
    id: 'cbllt_s6_tower_octagram_shield', classId: 'cuubaoluuly', slot: 5,
    geometry: 'nine_tier_pagoda_octagram_wave', motionCurve: 'tier_bottom_to_top_ascend', impactType: 'rainbow_barrier_knockback',
    palette: ['#eab308', '#34d399', '#60a5fa'], pngKey: 'cuu_bao_luu_ly_thap', durationSec: 1.15,
  },
});

export function isLot1VfxRecipe(recipeId) {
  return Boolean(recipeId && Object.prototype.hasOwnProperty.call(LOT1_VFX_RECIPES, recipeId));
}

export function getLot1VfxRecipe(recipeId) {
  return isLot1VfxRecipe(recipeId) ? LOT1_VFX_RECIPES[recipeId] : null;
}

// ============================================================================
// 4-BEAT TIMING CURVE HELPER (`anticipation -> body -> impact -> afterglow`)
// ============================================================================
function getVfxBeats(prog) {
  const p = Math.max(0, Math.min(1, Number(prog) || 0));
  const anticipation = p < 0.16 ? (p / 0.16) : 1;
  const body = p < 0.16 ? 0 : Math.min(1, (p - 0.16) / 0.54);
  const impact = p < 0.62 ? 0 : Math.min(1, (p - 0.62) / 0.24);
  const afterglow = p < 0.78 ? 0 : Math.min(1, (p - 0.78) / 0.22);
  return { p, anticipation, body, impact, afterglow, isAntic: p < 0.16 };
}

function easeOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * Draw a Lot 1 PNG VFX sprite cleanly with Lock #1 directional flip:
 * When a right-facing sprite (`hoa_phuong_hoang`, `tieu_kiem_bac`, `u_minh_linh_mieu`)
 * is rotated past ±PI/2 (aimed left), apply `ctx.scale(1, -1)` so it NEVER flies upside down!
 */
function drawLot1Sprite(ctx, key, x, y, w, h, angle = 0, { alpha = 1, upright = false, fallbackFn = null } = {}) {
  const img = loadLot1VfxSprite(key);
  ctx.save();
  ctx.translate(x, y);
  if (!upright && angle) {
    ctx.rotate(angle);
    if (RIGHT_FACING_PNG_KEYS.has(key) && Math.abs(angle) > Math.PI / 2) {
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

// Crisp Canvas 2D fallbacks matching exact PNG silhouettes (used ONLY while PNG is still loading)
function fallbackTree(ctx, w, h, pal) {
  ctx.strokeStyle = pal[0];
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(0, h * 0.42); ctx.lineTo(0, -h * 0.08); ctx.stroke();
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(0, h * 0.34);
    ctx.quadraticCurveTo(i * w * 0.14, h * 0.44, i * w * 0.28, h * 0.48);
    ctx.stroke();
  }
  ctx.fillStyle = `${pal[0]}cc`;
  ctx.beginPath(); ctx.arc(0, -h * 0.14, w * 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `${pal[1]}aa`;
  ctx.beginPath(); ctx.arc(-w * 0.16, -h * 0.04, w * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(w * 0.16, -h * 0.04, w * 0.18, 0, Math.PI * 2); ctx.fill();
}

function fallbackHammer(ctx, w, h, pal) {
  ctx.fillStyle = pal[0];
  ctx.strokeStyle = pal[1];
  ctx.lineWidth = 3;
  ctx.fillRect(-w * 0.36, -h * 0.26, w * 0.72, h * 0.42);
  ctx.strokeRect(-w * 0.36, -h * 0.26, w * 0.72, h * 0.42);
  ctx.fillStyle = pal[2];
  ctx.fillRect(-w * 0.08, h * 0.16, w * 0.16, h * 0.28);
}

function fallbackPhoenix(ctx, w, h, pal) {
  // Right-facing phoenix silhouette (+X head, wide wings, trailing tail feathers)
  ctx.fillStyle = pal[0];
  ctx.beginPath();
  ctx.moveTo(w * 0.46, 0);
  ctx.quadraticCurveTo(w * 0.12, -h * 0.16, -w * 0.10, -h * 0.46);
  ctx.quadraticCurveTo(-w * 0.18, -h * 0.14, -w * 0.46, -h * 0.12);
  ctx.lineTo(-w * 0.30, 0);
  ctx.lineTo(-w * 0.46, h * 0.12);
  ctx.quadraticCurveTo(-w * 0.18, h * 0.14, -w * 0.10, h * 0.46);
  ctx.quadraticCurveTo(w * 0.12, h * 0.16, w * 0.46, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal[2];
  ctx.beginPath();
  ctx.ellipse(w * 0.16, 0, w * 0.18, h * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
}

function fallbackWings(ctx, w, h, pal) {
  for (const sgn of [-1, 1]) {
    ctx.fillStyle = pal[0];
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(sgn * w * 0.26, -h * 0.45, sgn * w * 0.48, -h * 0.12);
    ctx.quadraticCurveTo(sgn * w * 0.30, h * 0.25, 0, h * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal[2];
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function fallbackSword(ctx, w, h, pal) {
  ctx.fillStyle = pal[0];
  ctx.beginPath();
  ctx.moveTo(w * 0.48, 0);
  ctx.lineTo(-w * 0.22, -h * 0.18);
  ctx.lineTo(-w * 0.18, 0);
  ctx.lineTo(-w * 0.22, h * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal[1];
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = pal[2];
  ctx.fillRect(-w * 0.30, -h * 0.34, w * 0.09, h * 0.68);
  ctx.fillRect(-w * 0.46, -h * 0.08, w * 0.18, h * 0.16);
}

function fallbackCat(ctx, w, h, pal) {
  ctx.fillStyle = pal[0];
  ctx.beginPath();
  ctx.ellipse(0, h * 0.08, w * 0.26, h * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(w * 0.22, -h * 0.10, w * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal[2];
  ctx.beginPath();
  ctx.arc(w * 0.27, -h * 0.12, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

function fallbackPagoda(ctx, w, h, pal) {
  for (let tier = 0; tier < 9; tier++) {
    const t = tier / 8;
    const tw = w * (0.72 - t * 0.48);
    const ty = h * 0.44 - t * h * 0.82;
    ctx.fillStyle = pal[tier % 3];
    ctx.fillRect(-tw * 0.5, ty - 7, tw, 9);
    ctx.strokeStyle = '#ffffffaa';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-tw * 0.5, ty - 7, tw, 9);
  }
}

// ============================================================================
// SPAWN UNIFIED LOT 1 VFX (CALLED IDENTICALLY FOR LOCAL CASTER & REMOTE VIEWER!)
// ============================================================================
export function spawnLot1SkillVfx(G, ev, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !ev || !ev.vfxRecipeId) return false;
  const recipe = getLot1VfxRecipe(ev.vfxRecipeId);
  if (!recipe) return false;
  if (recipe.pngKey) loadLot1VfxSprite(recipe.pngKey);
  preloadLot1VfxForClass(recipe.classId);

  const ox = Number(ev.originX) || 0;
  const oy = Number(ev.originY) || 0;
  const tx = Number(ev.targetX) || ox;
  const ty = Number(ev.targetY) || oy;
  const ang = Number(ev.aimAngle) || 0;
  const range = Math.max(60, Number(ev.range) || 220);
  const rad = Math.max(40, Number(ev.radius) || 150);
  const width = Math.max(24, Number(ev.width) || 60);
  const coneDeg = Math.max(30, Number(ev.coneAngle ?? ev.coneDeg) || 105);
  const dur = Math.max(0.45, Math.min(2.2, recipe.durationSec || (Number(ev.durationMs) || 650) / 1000));
  const [c1, c2, c3] = recipe.palette;

  // Main 4-beat bespoke recipe entry in G.FX (pooled cleanly)
  G.FX.push(acquireFxObject({
    k: 'moba_vfx',
    mobaKind: 'lot1_recipe',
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
    c: c1,
    c2,
    c3,
    life: dur,
    m: dur,
    isRemote: Boolean(isRemote),
    _pooled: true,
  }));

  // Light pooled burst particles matching each class palette (strictly <= 8 particles!)
  const burstX = (recipe.id.includes('slam') || recipe.id.includes('hammer') || recipe.id.includes('rain') || recipe.id.includes('zone') || recipe.id.includes('tether') || recipe.id.includes('bind') || recipe.id.includes('nova') || recipe.id.includes('cleave')) ? tx : ox;
  const burstY = (burstX === tx) ? ty : oy;
  for (let i = 0; i < 6; i++) {
    const pa = ang + ((i / 6) - 0.5) * Math.PI * 1.4;
    const spd = 70 + (i % 3) * 45;
    G.FX.push(acquireFxObject({
      k: 'p',
      x: burstX + Math.cos(pa) * 14,
      y: burstY + Math.sin(pa) * 14,
      vx: Math.cos(pa) * spd,
      vy: Math.sin(pa) * spd - 12,
      c: i % 3 === 0 ? c1 : (i % 3 === 1 ? c2 : c3),
      r: 3.2 + (i % 2) * 1.2,
      life: 0.36 + (i % 3) * 0.08,
      m: 0.52,
      _pooled: true,
    }));
  }

  // Remote-only visual persistent mirrors for walls / zones / decoys (ZERO damage on remote!)
  if (isRemote) {
    if (recipe.id === 'hph_s3_living_7_flame_wall') {
      if (!Array.isArray(G.wallsActive)) G.wallsActive = [];
      G.wallsActive.push({
        x: tx, y: ty, angle: ang + Math.PI / 2, length: 210, thickness: 28,
        life: 3.8, maxLife: 3.8, color: c1, color2: c3, vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'cbllt_s3_crystal_pillars_guard') {
      if (!Array.isArray(G.wallsActive)) G.wallsActive = [];
      G.wallsActive.push({
        x: tx, y: ty, angle: ang + Math.PI / 2, length: 190, thickness: 26,
        life: 4.0, maxLife: 4.0, color: c1, color2: c3, vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'lnt_s5_root_pulse_zone' || recipe.id === 'tsk_s5_hexagram_sword_tether' || recipe.id === 'cbllt_s5_chandelier_heal_rain') {
      if (!Array.isArray(G.groundZones)) G.groundZones = [];
      G.groundZones.push({
        x: tx, y: ty, r: rad, color: c1, color2: c2, color3: c3,
        life: 3.8, maxLife: 3.8, vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'umlm_s3_decoy_cat_pounce') {
      if (!Array.isArray(G.traps)) G.traps = [];
      G.traps.push({
        x: ox, y: oy, angle: ang, triggerR: 75, aoeR: 120,
        life: 0.65, maxLife: 0.65, color: c1, color2: c2, color3: c3,
        vfxRecipeId: recipe.id, visualOnly: true,
      });
    }
  }
  return true;
}

// ============================================================================
// DRAW ANY OF THE 36 BESPOKE LOT 1 SKILL RECIPES (4-BEAT, ZERO shadowBlur!)
// ============================================================================
export function drawLot1SkillFx(ctx, f, prog, a) {
  const recipe = getLot1VfxRecipe(f.vfxRecipeId);
  if (!recipe) return false;
  const beats = getVfxBeats(prog);
  const [c1, c2, c3] = recipe.palette;
  const ox = f.x || 0, oy = f.y || 0;
  const tx = f.x2 ?? ox, ty = f.y2 ?? oy;
  const ang = f.angle || 0;
  const range = f.range || 240;
  const rad = f.r || 150;
  const alphaFade = Math.max(0, Math.min(1, a * (1 - beats.afterglow * 0.45)));

  ctx.save();
  ctx.globalAlpha = alphaFade;

  // --------------------------------------------------------------------------
  // 1. LAM NGÂN THẢO (6 recipes)
  // --------------------------------------------------------------------------
  if (recipe.id === 'lnt_s1_vine_cone_spike') {
    // Zigzag vines erupting diagonally into a spike cone + glowing cyan pollen
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const reach = range * easeOutCubic(beats.body);
    if (beats.isAntic) {
      stampFastGlow(ctx, 18, 0, 26 * beats.anticipation, c1, 0.55);
    }
    const vineCount = 5;
    for (let k = 0; k < vineCount; k++) {
      const va = ((k / (vineCount - 1)) - 0.5) * 0.95;
      const vLen = Math.max(24, reach * (0.82 + (k % 2) * 0.18));
      drawFastGlowPath(ctx, c1, c2, 5.5, 2.0, () => {
        ctx.moveTo(10, 0);
        for (let s = 1; s <= 5; s++) {
          const t = s / 5;
          const zig = (s % 2 === 0 ? 1 : -1) * 10 * (1 - t * 0.5);
          ctx.lineTo(Math.cos(va) * vLen * t - Math.sin(va) * zig, Math.sin(va) * vLen * t + Math.cos(va) * zig);
        }
      });
      // Thorn spike tip + cyan pollen burst at impact
      const ex = Math.cos(va) * vLen;
      const ey = Math.sin(va) * vLen;
      ctx.fillStyle = c3;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(va) * 14, ey + Math.sin(va) * 14);
      ctx.lineTo(ex - Math.sin(va) * 6, ey + Math.cos(va) * 6);
      ctx.lineTo(ex + Math.sin(va) * 6, ey - Math.cos(va) * 6);
      ctx.closePath(); ctx.fill();
      if (beats.impact > 0) {
        stampFastGlow(ctx, ex, ey, 16 * beats.impact, c2, 0.45 * (1 - beats.afterglow));
      }
    }
  } else if (recipe.id === 'lnt_s2_helix_leaf_shield') {
    // Twin root helix weaving wooden bark scales around caster, shattering leaves outward
    ctx.translate(ox, oy - 6);
    const rNow = 34 + easeOutCubic(beats.body) * 14;
    for (let h = 0; h < 2; h++) {
      const phase = h * Math.PI + beats.p * Math.PI * 3.5;
      drawFastGlowPath(ctx, h === 0 ? c1 : c2, c3, 5, 1.8, () => {
        for (let s = 0; s <= 16; s++) {
          const t = s / 16;
          const a0 = phase + t * Math.PI * 2;
          const px = Math.cos(a0) * rNow;
          const py = Math.sin(a0) * rNow * 0.62 - 22 + t * 44;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
    // Interlocking emerald bark scales
    for (let k = 0; k < 6; k++) {
      const sa = (k / 6) * Math.PI * 2 + beats.p * 2.2;
      const dist = rNow * (1 + beats.impact * 0.25);
      ctx.save();
      ctx.translate(Math.cos(sa) * dist, Math.sin(sa) * dist * 0.72);
      ctx.rotate(sa + Math.PI / 2);
      ctx.fillStyle = k % 2 === 0 ? `${c1}cc` : `${c2}bb`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = c3; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    }
  } else if (recipe.id === 'lnt_s3_lasso_root_bind') {
    // Vine whip lasso flying to target then cinching tight with inverted blossom
    const curX = ox + (tx - ox) * easeOutCubic(Math.min(1, beats.body * 1.4));
    const curY = oy + (ty - oy) * easeOutCubic(Math.min(1, beats.body * 1.4));
    drawFastGlowPath(ctx, c1, c2, 5.5, 2.0, () => {
      ctx.moveTo(ox, oy);
      const mx = (ox + curX) * 0.5 - Math.sin(ang) * 26 * (1 - beats.impact);
      const my = (oy + curY) * 0.5 + Math.cos(ang) * 26 * (1 - beats.impact);
      ctx.quadraticCurveTo(mx, my, curX, curY);
    });
    const loopR = 46 - easeOutCubic(beats.impact) * 24;
    drawFastGlowPath(ctx, c2, c3, 4.5, 1.8, () => {
      ctx.ellipse(curX, curY, Math.max(14, loopR), Math.max(9, loopR * 0.58), beats.p * 2.4, 0, Math.PI * 2);
    });
    if (beats.impact > 0) {
      // Inverted flower petals blooming around bound target
      for (let k = 0; k < 5; k++) {
        const fa = (k / 5) * Math.PI * 2 - beats.impact * 1.2;
        const pr = 12 + beats.impact * 18;
        ctx.fillStyle = k % 2 === 0 ? c3 : c1;
        ctx.beginPath();
        ctx.ellipse(curX + Math.cos(fa) * pr, curY + Math.sin(fa) * pr * 0.7, 7, 3.5, fa, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (recipe.id === 'lnt_s4_sine_leaf_heal') {
    // Luminous spring leaves riding a smooth sine wave from caster to lowest-HP ally (or self)
    const dist = Math.hypot(tx - ox, ty - oy);
    const dx = dist > 8 ? (tx - ox) : Math.cos(ang) * 140;
    const dy = dist > 8 ? (ty - oy) : Math.sin(ang) * 140;
    const perpX = -dy / Math.max(1, Math.hypot(dx, dy));
    const perpY = dx / Math.max(1, Math.hypot(dx, dy));
    drawFastGlowPath(ctx, c1, c3, 4.5, 1.8, () => {
      for (let s = 0; s <= 18; s++) {
        const t = (s / 18) * easeOutCubic(beats.body);
        const wave = Math.sin(t * Math.PI * 4 - beats.p * 10) * 18;
        const px = ox + dx * t + perpX * wave;
        const py = oy + dy * t + perpY * wave;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    for (let k = 0; k < 5; k++) {
      const t = Math.max(0, Math.min(1, beats.body * 1.15 - k * 0.14));
      const wave = Math.sin(t * Math.PI * 4 - beats.p * 10) * 18;
      const lx = ox + dx * t + perpX * wave;
      const ly = oy + dy * t + perpY * wave;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(Math.atan2(dy, dx) + Math.sin(t * 9) * 0.4);
      ctx.fillStyle = k % 2 === 0 ? c3 : c1;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (beats.impact > 0) {
      stampFastGlow(ctx, ox + dx, oy + dy, 38 * beats.impact, c1, 0.55);
    }
  } else if (recipe.id === 'lnt_s5_root_pulse_zone') {
    // 5 root branches forming a pulsing leaf-vein vitality web
    ctx.translate(tx, ty);
    const curR = rad * (0.28 + easeOutCubic(beats.body) * 0.72);
    const pulse = 1 + Math.sin(beats.p * Math.PI * 6) * 0.08;
    for (let k = 0; k < 5; k++) {
      const ra = (k / 5) * Math.PI * 2 + beats.p * 0.4;
      drawFastGlowPath(ctx, c1, c2, 5.2, 2.0, () => {
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(ra + 0.25) * curR * 0.52, Math.sin(ra + 0.25) * curR * 0.44, Math.cos(ra) * curR * pulse, Math.sin(ra) * curR * 0.82 * pulse);
      });
    }
    stampFastGlow(ctx, 0, 0, curR * 0.42, c3, 0.35);
  } else if (recipe.id === 'lnt_s6_ancient_tree_lash') {
    // Ancient Blue-Silver Tree PNG rising behind caster + 8 crossing ground-slamming vines!
    const rise = easeOutCubic(Math.min(1, beats.p * 2.4));
    const treeY = oy - 62 - rise * 14;
    stampFastGlow(ctx, ox, treeY, 110 * rise, c2, 0.45);
    drawLot1Sprite(ctx, 'lam_ngan_co_thu', ox, treeY, 210 * (0.72 + rise * 0.34), 210 * (0.72 + rise * 0.34), 0, {
      upright: true,
      alpha: Math.min(1, rise * 1.35) * (1 - beats.afterglow * 0.50),
      fallbackFn: (cCtx, w, h) => fallbackTree(cCtx, w, h, recipe.palette),
    });
    // 8 radiant vines lashing across target ground
    const reach = rad * Math.max(0.28, easeOutCubic(beats.body));
    for (let k = 0; k < 8; k++) {
      const va = (k / 8) * Math.PI * 2 + 0.2;
      const sx = ox + Math.cos(va) * 18;
      const sy = oy + Math.sin(va) * 12;
      const ex = tx + Math.cos(va + (k % 2 === 0 ? 0.55 : -0.55)) * reach;
      const ey = ty + Math.sin(va + (k % 2 === 0 ? 0.55 : -0.55)) * reach * 0.78;
      drawFastGlowPath(ctx, k % 2 === 0 ? c1 : c2, c3, 6.8, 2.4, () => {
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo((sx + ex) * 0.5, (sy + ey) * 0.5 - 28 * (1 - beats.impact), ex, ey);
      });
      if (beats.impact > 0) {
        stampFastGlow(ctx, ex, ey, 24 * beats.impact, c3, 0.48);
      }
    }

  // --------------------------------------------------------------------------
  // 2. HẠO THIÊN CHÙY (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'htc_s1_crack_slam') {
    // 120-deg overhead swing -> 3 branching bird-foot earth cracks + parabolic rock shards
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const swingA = -1.05 + easeOutCubic(Math.min(1, beats.p * 2.2)) * 2.1;
    drawFastGlowPath(ctx, c2, c3, 9, 3.2, () => {
      ctx.arc(0, 0, Math.min(130, rad * 0.85), Math.max(-1.05, swingA - 1.1), swingA);
    });
    if (beats.body > 0.25) {
      const impX = Math.min(120, range * 0.62);
      const crLen = rad * 0.72 * easeOutCubic((beats.body - 0.25) / 0.75);
      for (const ca of [-0.45, 0, 0.45]) {
        drawFastGlowPath(ctx, c1, c2, 6, 2.2, () => {
          ctx.moveTo(impX, 0);
          ctx.lineTo(impX + Math.cos(ca) * crLen * 0.5, Math.sin(ca) * crLen * 0.5 + 8 * Math.sign(ca || 1));
          ctx.lineTo(impX + Math.cos(ca) * crLen, Math.sin(ca) * crLen);
        });
      }
      // Parabolic flying rock shards
      for (let k = 0; k < 5; k++) {
        const t = beats.impact || beats.body;
        const rx = impX + (k - 2) * 24 * t;
        const ry = -Math.sin(t * Math.PI) * (32 + (k % 3) * 14) + (k - 2) * 8;
        ctx.fillStyle = k % 2 === 0 ? c1 : c2;
        ctx.fillRect(rx - 4, ry - 4, 8, 7);
      }
    }
  } else if (recipe.id === 'htc_s2_spin_flail_dust') {
    // Tilted 2-revolution hammer whirl whipping low dust + hot friction sparks
    ctx.translate(ox, oy + 6);
    const spin = beats.p * Math.PI * 4.5;
    for (let ring = 0; ring < 2; ring++) {
      const rr = rad * (0.68 + ring * 0.28);
      ctx.save();
      ctx.scale(1, 0.58);
      drawFastGlowPath(ctx, ring === 0 ? c2 : c1, c3, 8.5 - ring * 2, 2.8, () => {
        ctx.arc(0, 0, rr, spin + ring * 1.4, spin + ring * 1.4 + Math.PI * 1.35);
      });
      ctx.restore();
    }
    for (let k = 0; k < 6; k++) {
      const sa = spin + (k / 6) * Math.PI * 2;
      const sx = Math.cos(sa) * rad * 0.85;
      const sy = Math.sin(sa) * rad * 0.48;
      ctx.fillStyle = k % 2 === 0 ? c3 : c2;
      ctx.beginPath(); ctx.arc(sx, sy, 3.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (recipe.id === 'htc_s3_dash_u_shockwave') {
    // Bull-rush trench skid leaving soil ruts + broad U-shaped shockwave forward
    const dx = tx - ox, dy = ty - oy;
    drawFastGlowPath(ctx, c1, c2, 11, 3.5, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(tx, ty);
    });
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    const uR = 76 * (0.4 + easeOutCubic(beats.body) * 0.7);
    drawFastGlowPath(ctx, c2, c3, 9.5, 3.6, () => {
      ctx.moveTo(-uR * 0.35, -uR * 0.88);
      ctx.quadraticCurveTo(uR * 0.95, -uR * 0.62, uR, 0);
      ctx.quadraticCurveTo(uR * 0.95, uR * 0.62, -uR * 0.35, uR * 0.88);
    });
  } else if (recipe.id === 'htc_s4_anvil_barrier') {
    // Planted dark-iron anvil shield plates bursting welding sparks
    ctx.translate(ox, oy - 6);
    const rShield = 40 + easeOutCubic(beats.body) * 12;
    for (let k = 0; k < 6; k++) {
      const pa = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const x0 = Math.cos(pa) * rShield, y0 = Math.sin(pa) * rShield * 0.78;
      const x1 = Math.cos(pa + Math.PI / 3) * rShield, y1 = Math.sin(pa + Math.PI / 3) * rShield * 0.78;
      drawFastGlowPath(ctx, c1, c2, 7.5, 2.4, () => {
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      });
    }
    // Welding sparks radiating on impact
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2 + beats.p * 1.6;
      const d0 = rShield * 0.85;
      const d1 = rShield * (1.1 + beats.impact * 0.55);
      ctx.strokeStyle = s % 2 === 0 ? c3 : c2;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa) * d0, Math.sin(sa) * d0 * 0.78);
      ctx.lineTo(Math.cos(sa) * d1, Math.sin(sa) * d1 * 0.78);
      ctx.stroke();
    }
  } else if (recipe.id === 'htc_s5_triple_diag_hammers') {
    // 3 staggered shadow hammers dropping at 45° with layered dust shockwaves
    for (let k = 0; k < 3; k++) {
      const sub = Math.max(0, Math.min(1, (beats.p - k * 0.16) / 0.52));
      if (sub <= 0) continue;
      const hx = tx + (k - 1) * 58 * Math.cos(ang + Math.PI / 2) + (k - 1) * 28 * Math.cos(ang);
      const hy = ty + (k - 1) * 58 * Math.sin(ang + Math.PI / 2) + (k - 1) * 28 * Math.sin(ang);
      const fall = 1 - easeOutCubic(Math.min(1, sub * 1.5));
      const drawX = hx - fall * 95;
      const drawY = hy - fall * 115;
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = `${c1}dd`;
      ctx.strokeStyle = c2;
      ctx.lineWidth = 2.8;
      ctx.fillRect(-26, -16, 52, 32);
      ctx.strokeRect(-26, -16, 52, 32);
      ctx.fillStyle = c3;
      ctx.fillRect(-5, 16, 10, 32);
      ctx.restore();
      if (sub > 0.55) {
        const dustR = (sub - 0.55) / 0.45 * 64;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.scale(1, 0.56);
        drawFastGlowPath(ctx, c2, c3, 5.5, 2.0, () => { ctx.arc(0, 0, dustR, 0, Math.PI * 2); });
        ctx.restore();
      }
    }
  } else if (recipe.id === 'htc_s6_molten_giant_hammer') {
    // Giant Molten Warhammer PNG swelling on parabolic leap then crashing into magma crater!
    const leap = easeOutCubic(Math.min(1, beats.p * 1.55));
    const arcH = Math.sin(leap * Math.PI) * 145;
    const hx = ox + (tx - ox) * leap;
    const hy = oy + (ty - oy) * leap - arcH;
    const scale = 0.72 + Math.sin(Math.min(1, beats.p * 1.4) * Math.PI * 0.5) * 0.65;
    const slamRot = -0.9 + leap * 1.15;
    if (beats.impact > 0) {
      // Glowing magma crater cracks on impact!
      const crR = rad * (0.35 + easeOutCubic(beats.impact) * 0.65);
      stampFastGlow(ctx, tx, ty, crR * 0.9, c2, 0.62 * (1 - beats.afterglow * 0.6));
      for (let k = 0; k < 7; k++) {
        const ca = (k / 7) * Math.PI * 2 + 0.18;
        drawFastGlowPath(ctx, c2, c3, 6.5, 2.6, () => {
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx + Math.cos(ca) * crR * 0.54, ty + Math.sin(ca) * crR * 0.4);
          ctx.lineTo(tx + Math.cos(ca + 0.14) * crR, ty + Math.sin(ca + 0.14) * crR * 0.72);
        });
      }
    }
    drawLot1Sprite(ctx, 'hao_thien_trong_chuy', hx, hy - 18, 160 * scale, 160 * scale, slamRot, {
      alpha: 1 - beats.afterglow * 0.5,
      fallbackFn: (cCtx, w, h) => fallbackHammer(cCtx, w, h, recipe.palette),
    });

  // --------------------------------------------------------------------------
  // 3. HỎA PHƯỢNG HOÀNG (6 recipes — ZERO brown sticks, ZERO red triangles!)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'hph_s1_feather_converge') {
    // 3 fiery feathers fanning out then converging onto target with spiral ash
    const dist = Math.max(120, Math.hypot(tx - ox, ty - oy) || range * 0.75);
    const tNow = easeOutCubic(beats.body);
    for (const side of [-1, 0, 1]) {
      const bend = side * 58 * Math.sin(tNow * Math.PI);
      const cx = ox + Math.cos(ang) * dist * tNow - Math.sin(ang) * bend;
      const cy = oy + Math.sin(ang) * dist * tNow + Math.cos(ang) * bend;
      drawFastGlowPath(ctx, side === 0 ? c3 : c1, c3, 6, 2.2, () => {
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(ox + Math.cos(ang) * dist * 0.5 - Math.sin(ang) * side * 72, oy + Math.sin(ang) * dist * 0.5 + Math.cos(ang) * side * 72, cx, cy);
      });
      // Luminous fire feather silhouette
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang - side * 0.35 * (1 - tNow));
      ctx.fillStyle = c3;
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (beats.impact > 0) stampFastGlow(ctx, tx, ty, 42 * beats.impact, c1, 0.58);
  } else if (recipe.id === 'hph_s2_wing_dash_ember') {
    // Spread Phoenix Wings PNG pushing forward with undulating fire-feather ribbon!
    const t = easeOutCubic(beats.body);
    const wx = ox + (tx - ox) * t;
    const wy = oy + (ty - oy) * t;
    // Undulating feather trail behind wings
    for (let s = -1; s <= 1; s += 2) {
      drawFastGlowPath(ctx, c1, c3, 7, 2.5, () => {
        for (let k = 0; k <= 10; k++) {
          const kt = (k / 10) * t;
          const wave = Math.sin(kt * 14 + s) * 14 + s * 22;
          const px = ox + (tx - ox) * kt - Math.sin(ang) * wave;
          const py = oy + (ty - oy) * kt + Math.cos(ang) * wave;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
    drawLot1Sprite(ctx, 'phuong_hoang_canh', wx, wy - 8, 128, 86, ang - Math.PI / 2, {
      alpha: 0.96 * (1 - beats.afterglow * 0.5),
      fallbackFn: (cCtx, w, h) => fallbackWings(cCtx, w, h, recipe.palette),
    });
  } else if (recipe.id === 'hph_s3_living_7_flame_wall') {
    // Immediate 4-beat burst of 7 undulating living flame plumes in a semicircle (NO brown stick!)
    drawLiving7FlameWall(ctx, tx, ty, ang + Math.PI / 2, 210, beats.p * 4, Math.min(1, beats.body * 1.4) * alphaFade, recipe.palette);
  } else if (recipe.id === 'hph_s4_ember_rain_scorch') {
    // Overhead fire vortex dripping teardrop embers onto a cracked glowing charcoal pool
    const poolR = rad * (0.4 + easeOutCubic(beats.body) * 0.6);
    stampFastGlow(ctx, tx, ty, poolR * 0.85, c2, 0.36);
    // Cracked charcoal embers on ground
    for (let k = 0; k < 6; k++) {
      const ca = (k / 6) * Math.PI * 2;
      drawFastGlowPath(ctx, c2, c1, 3.8, 1.5, () => {
        ctx.moveTo(tx + Math.cos(ca) * poolR * 0.2, ty + Math.sin(ca) * poolR * 0.14);
        ctx.lineTo(tx + Math.cos(ca + 0.15) * poolR * 0.88, ty + Math.sin(ca + 0.15) * poolR * 0.64);
      });
    }
    // Swirling sky vortex + falling teardrop embers
    const vx = tx, vy = ty - 140;
    ctx.save();
    ctx.translate(vx, vy);
    ctx.scale(1, 0.45);
    drawFastGlowPath(ctx, c1, c3, 7, 2.5, () => {
      ctx.arc(0, 0, 56, beats.p * 8, beats.p * 8 + Math.PI * 1.5);
    });
    ctx.restore();
    for (let d = 0; d < 6; d++) {
      const dt = (beats.p * 1.8 + d * 0.17) % 1;
      const dx = tx + Math.cos(d * 2.1) * poolR * 0.68;
      const dy = vy + dt * 145;
      ctx.fillStyle = d % 2 === 0 ? c3 : c1;
      ctx.beginPath();
      ctx.moveTo(dx, dy - 12);
      ctx.quadraticCurveTo(dx + 6, dy, dx, dy + 6);
      ctx.quadraticCurveTo(dx - 6, dy, dx, dy - 12);
      ctx.fill();
    }
  } else if (recipe.id === 'hph_s5_phoenix_v_flyby') {
    // 3 waves of Fire Phoenix PNG flying in V-formation pulling blazing spark tails (ZERO red triangle!)
    const flyDist = Math.max(280, Math.min(440, range));
    const vOffsets = [
      { lag: 0.00, lateral: 0, scale: 1.12 },
      { lag: 0.14, lateral: -64, scale: 0.88 },
      { lag: 0.14, lateral: 64, scale: 0.88 },
    ];
    for (const v of vOffsets) {
      const t = Math.max(0, Math.min(1, (beats.p - v.lag) / 0.82));
      if (t <= 0) continue;
      const travel = 0.65 * t + 0.35 * easeOutCubic(t);
      const distNow = 36 + flyDist * travel;
      const px = ox + Math.cos(ang) * distNow - Math.sin(ang) * v.lateral;
      const py = oy + Math.sin(ang) * distNow + Math.cos(ang) * v.lateral;
      const tailX = ox + Math.cos(ang) * Math.max(0, distNow - 135) - Math.sin(ang) * v.lateral;
      const tailY = oy + Math.sin(ang) * Math.max(0, distNow - 135) + Math.cos(ang) * v.lateral;
      drawFastGlowPath(ctx, c1, c3, 11 * v.scale, 3.8 * v.scale, () => {
        ctx.moveTo(tailX, tailY); ctx.lineTo(px, py);
      });
      stampFastGlow(ctx, px, py, 36 * v.scale, c1, 0.48);
      // Flap subtle wing scale pulse + automatic left-facing flip via drawLot1Sprite!
      const flap = 1 + Math.sin(beats.p * 26 + v.lateral) * 0.08;
      drawLot1Sprite(ctx, 'hoa_phuong_hoang', px, py, 116 * v.scale, 102 * v.scale * flap, ang, {
        alpha: Math.min(1, 1.15 - t * 0.35),
        fallbackFn: (cCtx, w, h) => fallbackPhoenix(cCtx, w, h, recipe.palette),
      });
    }
  } else if (recipe.id === 'hph_s6_rebirth_egg_nova') {
    // Cracking magma rebirth egg -> bursting giant Fire Phoenix PNG + dual heatwaves + golden feather rain!
    ctx.translate(ox, oy);
    if (beats.p < 0.34) {
      const ep = beats.p / 0.34;
      const er = 32 + ep * 12;
      stampFastGlow(ctx, 0, -10, er * 1.5, c1, 0.55);
      ctx.fillStyle = `${c2}cc`;
      ctx.beginPath(); ctx.ellipse(0, -10, er * 0.78, er, 0, 0, Math.PI * 2); ctx.fill();
      // Glowing magma fissures cracking egg shell
      drawFastGlowPath(ctx, c1, c3, 4.5, 2.0, () => {
        ctx.moveTo(-er * 0.4, -22); ctx.lineTo(4, -8); ctx.lineTo(-8, 12);
        ctx.moveTo(er * 0.35, -18); ctx.lineTo(4, -8); ctx.lineTo(14, 10);
      });
    } else {
      const bp = (beats.p - 0.34) / 0.66;
      const r1 = rad * easeOutCubic(Math.min(1, bp * 1.25));
      const r2 = rad * 0.74 * easeOutCubic(Math.min(1, bp * 1.45));
      drawFastGlowPath(ctx, c2, c1, 10, 3.2, () => { ctx.arc(0, 0, r1, 0, Math.PI * 2); });
      drawFastGlowPath(ctx, c1, c3, 7, 2.4, () => { ctx.arc(0, 0, r2, 0, Math.PI * 2); });
      stampFastGlow(ctx, 0, -12, r2 * 0.75, c1, 0.42 * (1 - bp * 0.6));
      drawLot1Sprite(ctx, 'hoa_phuong_hoang', 0, -24 - bp * 26, 170 * (0.8 + bp * 0.35), 146 * (0.8 + bp * 0.35), ang, {
        alpha: 1 - bp * 0.55,
        fallbackFn: (cCtx, w, h) => fallbackPhoenix(cCtx, w, h, recipe.palette),
      });
      // Golden rebirth feather rain
      for (let k = 0; k < 8; k++) {
        const fa = (k / 8) * Math.PI * 2 + bp * 1.1;
        const fr = r1 * (0.45 + (k % 3) * 0.22);
        ctx.fillStyle = c3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(fa) * fr, Math.sin(fa) * fr * 0.76 - (1 - bp) * 24, 7, 3, fa, 0, Math.PI * 2);
        ctx.fill();
      }
    }

  // --------------------------------------------------------------------------
  // 4. THẤT SÁT KIẾM (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'tsk_s1_double_x_crescent') {
    // Twin silver-cyan crescents slashing an X + steel lightning sparks
    ctx.translate(ox + Math.cos(ang) * 46, oy + Math.sin(ang) * 46);
    ctx.rotate(ang);
    const sz = Math.min(115, rad * 0.72) * (0.65 + easeOutCubic(beats.body) * 0.4);
    for (const sgn of [-1, 1]) {
      ctx.save();
      ctx.rotate(sgn * 0.62);
      drawFastGlowPath(ctx, c2, c1, 9, 3.2, () => {
        ctx.arc(-sz * 0.35, 0, sz * 0.85, -0.95, 0.95);
      });
      ctx.restore();
    }
    if (beats.impact > 0) stampFastGlow(ctx, 18, 0, 32 * beats.impact, c2, 0.55);
  } else if (recipe.id === 'tsk_s2_needle_sword_beam') {
    // Razor-tapered sword-qi needle parting coaxial spiral wind rings
    const len = Math.max(240, range) * easeOutCubic(Math.min(1, beats.body * 1.45));
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    drawFastGlowPath(ctx, c2, c1, 8.5, 3.4, () => {
      ctx.moveTo(14, 0);
      ctx.lineTo(len, 0);
    });
    // Coaxial wind spirals wrapping the needle beam
    drawFastGlowPath(ctx, c3, c1, 3.2, 1.4, () => {
      for (let s = 0; s <= 18; s++) {
        const t = s / 18;
        const x = 18 + t * (len - 18);
        const y = Math.sin(t * Math.PI * 6 - beats.p * 18) * (16 * (1 - t * 0.55));
        if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    });
    // Needle tip glint
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.moveTo(len + 24, 0); ctx.lineTo(len - 12, -7); ctx.lineTo(len - 4, 0); ctx.lineTo(len - 12, 7);
    ctx.closePath(); ctx.fill();
  } else if (recipe.id === 'tsk_s3_zigzag_triple_mark') {
    // Z-shaped blink through 3 points leaving 3 silver threads that flash-detonate together!
    const mid1X = ox + (tx - ox) * 0.34 - Math.sin(ang) * 58;
    const mid1Y = oy + (ty - oy) * 0.34 + Math.cos(ang) * 58;
    const mid2X = ox + (tx - ox) * 0.68 + Math.sin(ang) * 58;
    const mid2Y = oy + (ty - oy) * 0.68 - Math.cos(ang) * 58;
    const pts = [[ox, oy], [mid1X, mid1Y], [mid2X, mid2Y], [tx, ty]];
    const visSegs = Math.max(1, Math.min(3, Math.ceil(beats.body * 3.4)));
    for (let k = 0; k < visSegs; k++) {
      drawFastGlowPath(ctx, c2, c1, 6.5, 2.4, () => {
        ctx.moveTo(pts[k][0], pts[k][1]);
        ctx.lineTo(pts[k + 1][0], pts[k + 1][1]);
      });
    }
    if (beats.impact > 0) {
      for (let k = 1; k <= 3; k++) {
        const [mx, my] = pts[k];
        stampFastGlow(ctx, mx, my, 36 * beats.impact, c2, 0.65);
        drawFastGlowPath(ctx, c2, c1, 4.5, 2.0, () => {
          ctx.moveTo(mx - 22, my - 22); ctx.lineTo(mx + 22, my + 22);
          ctx.moveTo(mx + 22, my - 22); ctx.lineTo(mx - 22, my + 22);
        });
      }
    }
  } else if (recipe.id === 'tsk_s4_orbit_ellipse_blades') {
    // 4 Silver Flying Sword PNGs orbiting on a tilted 3D ellipse around caster waist!
    drawOrbitSilverBlades(ctx, ox, oy - 6, 62, beats.p * Math.PI * 3.5, alphaFade, recipe.palette);
  } else if (recipe.id === 'tsk_s5_hexagram_sword_tether') {
    // 6 Silver Sword PNGs planted in a 6-point hexagram connected by pulsing cutting threads!
    drawHexagramSwordFormation(ctx, tx, ty, rad * (0.45 + easeOutCubic(beats.body) * 0.55), beats.p * 6, alphaFade, recipe.palette);
  } else if (recipe.id === 'tsk_s6_rift_vertical_cleave') {
    // 0.35s light-dust inhale onto blade -> towering white-cyan spatial rift cleaving the field!
    if (beats.p < 0.35) {
      const ip = beats.p / 0.35;
      stampFastGlow(ctx, ox, oy - 16, 48 * (1 - ip * 0.4), c2, 0.55);
      for (let k = 0; k < 8; k++) {
        const ka = (k / 8) * Math.PI * 2 + ip * 1.4;
        const d = (1 - ip) * 95 + 14;
        ctx.strokeStyle = k % 2 === 0 ? c1 : c2;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(ka) * d, oy - 12 + Math.sin(ka) * d * 0.72);
        ctx.lineTo(ox + Math.cos(ka) * (d * 0.55), oy - 12 + Math.sin(ka) * (d * 0.4));
        ctx.stroke();
      }
    } else {
      const cp = (beats.p - 0.35) / 0.65;
      const len = Math.max(280, range);
      const ex = ox + Math.cos(ang) * len;
      const ey = oy + Math.sin(ang) * len;
      const halfW = 28 * Math.sin(Math.min(1, cp * 1.2) * Math.PI);
      // Dark void rift core with blazing white-cyan edge
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(ang);
      ctx.fillStyle = '#0f172aee';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.quadraticCurveTo(len * 0.5, -Math.max(5, halfW * 0.65), len, 0);
      ctx.quadraticCurveTo(len * 0.5, Math.max(5, halfW * 0.65), 8, 0);
      ctx.closePath();
      ctx.fill();
      drawFastGlowPath(ctx, c2, c1, 11, 4.2, () => {
        ctx.moveTo(8, 0);
        ctx.quadraticCurveTo(len * 0.5, -Math.max(6, halfW), len + 18, 0);
        ctx.quadraticCurveTo(len * 0.5, Math.max(6, halfW), 8, 0);
      });
      ctx.restore();
      stampFastGlow(ctx, (ox + ex) * 0.5, (oy + ey) * 0.5, 72, c2, 0.35 * (1 - cp));
    }

  // --------------------------------------------------------------------------
  // 5. U MINH LINH MIÊU (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'umlm_s1_triple_claw_slash') {
    // 3 curved dark-violet claw rakes tipped with jade-teal glint
    ctx.translate(ox + Math.cos(ang) * 32, oy + Math.sin(ang) * 32);
    ctx.rotate(ang);
    const rNow = Math.min(110, rad * 0.85) * (0.65 + easeOutCubic(beats.body) * 0.38);
    for (let k = -1; k <= 1; k++) {
      drawFastGlowPath(ctx, k === 0 ? c2 : c1, c3, k === 0 ? 7.5 : 5.5, 2.2, () => {
        ctx.arc(-18, k * 14, rNow * 0.84, -0.78, 0.78 * easeOutCubic(Math.min(1, beats.body * 1.4)));
      });
    }
    if (beats.impact > 0) stampFastGlow(ctx, rNow * 0.55, 0, 26 * beats.impact, c3, 0.6);
  } else if (recipe.id === 'umlm_s2_scatter_backstab') {
    // Dispersing shadow motes from start -> jade feline pupil flash behind target!
    for (let k = 0; k < 7; k++) {
      const a0 = (k / 7) * Math.PI * 2 + beats.p * 2;
      const dist = 12 + beats.body * 42;
      ctx.fillStyle = k % 2 === 0 ? c1 : c2;
      ctx.beginPath();
      ctx.ellipse(ox + Math.cos(a0) * dist, oy + Math.sin(a0) * dist * 0.7, 9, 4.5, a0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFastGlowPath(ctx, c1, c2, 5.5, 1.8, () => { ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); });
    // Jade pupil flash + backstab cross at arrival
    if (beats.body > 0.25) {
      for (const ex of [-10, 10]) {
        ctx.fillStyle = c3;
        ctx.beginPath();
        ctx.ellipse(tx + ex, ty - 28, 7, 3.2, ex < 0 ? 0.25 : -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      drawFastGlowPath(ctx, c2, c3, 7, 2.4, () => {
        ctx.moveTo(tx - 24, ty - 20); ctx.lineTo(tx + 24, ty + 20);
        ctx.moveTo(tx + 24, ty - 20); ctx.lineTo(tx - 24, ty + 20);
      });
    }
  } else if (recipe.id === 'umlm_s3_decoy_cat_pounce') {
    // Backflip arc leaving Phantom Cat PNG wagging tail -> ink-smoke explosion after 0.6s
    drawFastGlowPath(ctx, c1, c2, 5, 1.8, () => {
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo((ox + tx) * 0.5, (oy + ty) * 0.5 - 38, tx, ty);
    });
    const wag = Math.sin(beats.p * 22) * 0.08;
    const lunge = beats.impact * 24;
    drawLot1Sprite(ctx, 'u_minh_linh_mieu', ox + Math.cos(ang) * lunge, oy + Math.sin(ang) * lunge - 8, 86, 86, ang + wag, {
      alpha: 0.95 * (1 - beats.afterglow * 0.6),
      fallbackFn: (cCtx, w, h) => fallbackCat(cCtx, w, h, recipe.palette),
    });
    if (beats.impact > 0) {
      stampFastGlow(ctx, ox + Math.cos(ang) * 20, oy + Math.sin(ang) * 20, 62 * beats.impact, c1, 0.65);
    }
  } else if (recipe.id === 'umlm_s4_pawprint_stride') {
    // Curling cat-tail shadow mist around feet + luminous jade pawprints behind
    for (let k = 0; k < 4; k++) {
      const px = ox - Math.cos(ang) * (k * 24 + 12) + ((k % 2 === 0 ? 1 : -1) * 9 * -Math.sin(ang));
      const py = oy - Math.sin(ang) * (k * 24 + 12) + ((k % 2 === 0 ? 1 : -1) * 9 * Math.cos(ang));
      ctx.fillStyle = c3;
      ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill();
      for (let toe = -1; toe <= 1; toe++) {
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang + toe * 0.55) * 7.5, py + Math.sin(ang + toe * 0.55) * 7.5, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawFastGlowPath(ctx, c1, c2, 7, 2.2, () => {
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const sa = beats.p * 6 + t * Math.PI * 2;
        const px = ox + Math.cos(sa) * 32;
        const py = oy + 8 + Math.sin(sa) * 16;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
  } else if (recipe.id === 'umlm_s5_scissor_shadow_claws') {
    // Glowing jade feline eyes flash -> twin shadow claws snapping shut like scissors!
    ctx.translate(tx, ty);
    if (beats.p < 0.35) {
      for (const ex of [-14, 14]) {
        ctx.fillStyle = c3;
        ctx.beginPath();
        ctx.ellipse(ex, -30, 9, 3.8, ex < 0 ? 0.25 : -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const clamp = easeOutCubic(beats.body);
    const spread = (1 - clamp) * 0.85 + 0.08;
    for (const sgn of [-1, 1]) {
      ctx.save();
      ctx.rotate(ang + sgn * spread);
      drawFastGlowPath(ctx, c1, c2, 9, 3.2, () => {
        ctx.moveTo(-58, sgn * 24);
        ctx.quadraticCurveTo(0, sgn * 8, 56, 0);
      });
      ctx.restore();
    }
    if (beats.impact > 0) stampFastGlow(ctx, 0, 0, 44 * beats.impact, c3, 0.55);
  } else if (recipe.id === 'umlm_s6_pentagram_5_dash') {
    // Local violet mist + 5 phantom star-dash cuts + converging dive kick + 0.5s brief stealth shroud!
    ctx.translate(tx, ty);
    stampFastGlow(ctx, 0, 0, rad * 0.78, c1, 0.38 * (1 - beats.afterglow * 0.5));
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a0 = (k * 4 * Math.PI) / 5 + ang;
      pts.push([Math.cos(a0) * rad * 0.84, Math.sin(a0) * rad * 0.76]);
    }
    const cuts = Math.max(1, Math.min(5, Math.ceil(beats.body * 5.8)));
    for (let k = 0; k < cuts; k++) {
      const [ax, ay] = pts[k];
      const [bx, by] = pts[k + 1];
      drawFastGlowPath(ctx, k % 2 === 0 ? c2 : c1, c3, 8.5, 3.0, () => {
        ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
      });
    }
    // Brief 0.5s purple stealth-mist shroud at impact/afterglow (Lock #4: NO character renderer edits!)
    if (beats.impact > 0) {
      for (let m = 0; m < 6; m++) {
        const ma = (m / 6) * Math.PI * 2 + beats.p * 5;
        ctx.fillStyle = m % 2 === 0 ? `${c1}aa` : `${c2}88`;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ma) * 26, Math.sin(ma) * 18, 22, 11, ma, 0, Math.PI * 2);
        ctx.fill();
      }
    }

  // --------------------------------------------------------------------------
  // 6. CỬU BẢO LƯU LY THÁP (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'cbllt_s1_prism_beam_tether') {
    // Tri-color prism beam (gold / emerald / sapphire) linking ally (or firing solo ray)
    const ex = Math.hypot(tx - ox, ty - oy) > 10 ? tx : (ox + Math.cos(ang) * range * 0.72);
    const ey = Math.hypot(tx - ox, ty - oy) > 10 ? ty : (oy + Math.sin(ang) * range * 0.72);
    const perpX = -(ey - oy) / Math.max(1, Math.hypot(ex - ox, ey - oy));
    const perpY = (ex - ox) / Math.max(1, Math.hypot(ex - ox, ey - oy));
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * 5.5;
      drawFastGlowPath(ctx, recipe.palette[k], '#ffffff', 4.5, 1.5, () => {
        ctx.moveTo(ox + perpX * off, oy + perpY * off);
        ctx.lineTo(ex + perpX * off, ey + perpY * off);
      });
    }
    stampFastGlow(ctx, ex, ey, 34 * easeOutCubic(beats.body), c1, 0.55);
  } else if (recipe.id === 'cbllt_s2_hex_purify_wave') {
    // Flat luminous hexagonal cleansing wave sweeping miasma + ankle light ribbons
    ctx.translate(ox, oy + 4);
    const hr = rad * (0.25 + easeOutCubic(beats.body) * 0.75);
    ctx.save();
    ctx.scale(1, 0.62);
    drawFastGlowPath(ctx, c2, c1, 7.5, 2.6, () => {
      for (let k = 0; k <= 6; k++) {
        const a0 = (k / 6) * Math.PI * 2 + beats.p * 0.9;
        const px = Math.cos(a0) * hr, py = Math.sin(a0) * hr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    });
    ctx.restore();
    // Ankle purifying ribbons
    for (let r = 0; r < 2; r++) {
      drawFastGlowPath(ctx, r === 0 ? c1 : c3, '#ffffff', 4, 1.5, () => {
        ctx.ellipse(0, 8 - r * 12, 26 + beats.body * 14, 10, r * 0.4, 0, Math.PI * 1.4);
      });
    }
  } else if (recipe.id === 'cbllt_s3_crystal_pillars_guard') {
    // 3 faceted glass crystal pillars sprouting in an arc flashing triangle facets
    drawCrystal3Pillars(ctx, tx, ty, ang + Math.PI / 2, 190, beats.p * 5, alphaFade, recipe.palette);
  } else if (recipe.id === 'cbllt_s4_mirror_refract_split') {
    // Tilted crystal mirror splitting an incoming golden ray into 2 angled refractive beams!
    const mx = ox + Math.cos(ang) * 95;
    const my = oy + Math.sin(ang) * 95;
    drawFastGlowPath(ctx, c1, '#ffffff', 6.5, 2.4, () => { ctx.moveTo(ox, oy); ctx.lineTo(mx, my); });
    // Tilted mirror plane
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = `${c3}cc`;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(0, -10); ctx.lineTo(26, 0); ctx.lineTo(0, 10); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    // Split 2 forked rays at ±24°
    const remLen = Math.max(140, range - 95) * easeOutCubic(beats.body);
    for (const sgn of [-1, 1]) {
      const ra = ang + sgn * 0.42;
      drawFastGlowPath(ctx, sgn < 0 ? c2 : c3, '#ffffff', 6, 2.2, () => {
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(ra) * remLen, my + Math.sin(ra) * remLen);
      });
    }
  } else if (recipe.id === 'cbllt_s5_chandelier_heal_rain') {
    // Crystal chandelier bead strands pouring down into stained-glass heal mosaic!
    drawChandelierHealZone(ctx, tx, ty, rad * (0.45 + easeOutCubic(beats.body) * 0.55), beats.p * 5, alphaFade, recipe.palette);
  } else if (recipe.id === 'cbllt_s6_tower_octagram_shield') {
    // 9-Tier Glazed Crystal Pagoda PNG rising behind team lighting bottom->top + rainbow octagram wave!
    const rise = easeOutCubic(Math.min(1, beats.p * 2.0));
    const towerY = oy - 56 - rise * 18;
    const octR = rad * (0.28 + easeOutCubic(beats.body) * 0.72);
    // Rainbow octagram protective shockwave
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(1, 0.74);
    for (let layer = 0; layer < 3; layer++) {
      const rr = octR * (1 - layer * 0.16);
      drawFastGlowPath(ctx, recipe.palette[layer], '#ffffff', 7.5 - layer * 1.5, 2.2, () => {
        for (let k = 0; k <= 8; k++) {
          const a0 = (k / 8) * Math.PI * 2 + (layer % 2 === 0 ? beats.p : -beats.p) * 0.7;
          const px = Math.cos(a0) * rr, py = Math.sin(a0) * rr;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      });
    }
    ctx.restore();
    // Bottom-to-top lighting sweep on Pagoda PNG
    stampFastGlow(ctx, ox, towerY + 40 - rise * 80, 74, c1, 0.55);
    drawLot1Sprite(ctx, 'cuu_bao_luu_ly_thap', ox, towerY, 148 * (0.76 + rise * 0.28), 184 * (0.76 + rise * 0.28), 0, {
      upright: true,
      alpha: Math.min(1, rise * 1.25) * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackPagoda(cCtx, w, h, recipe.palette),
    });
  }

  ctx.restore();
  return true;
}

// ============================================================================
// SHARED BESPOKE RENDERERS FOR PERSISTENT LOT 1 WORLD ENTITIES
// (Eliminates brown stick walls, plain circles, and Hanzi diamond traps!)
// ============================================================================
function drawLiving7FlameWall(ctx, cx, cy, angle, length, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const cosA = Math.cos(angle), sinA = Math.sin(angle);
  const normX = -sinA, normY = cosA;

  // Compute 7 semicircle anchor points in WORLD SPACE, then draw every living flame rising SKYWARD (-Y)!
  const anchors = [];
  for (let i = 0; i < 7; i++) {
    const frac = (i / 6) - 0.5; // -0.5 .. +0.5
    const along = frac * length * 0.94;
    const bulge = Math.cos(frac * Math.PI) * 26;
    const wx = cx + cosA * along + normX * bulge;
    const wy = cy + sinA * along + normY * bulge;
    anchors.push({ x: wx, y: wy, frac, i });
  }

  // Glowing ember fissure arc connecting the 7 flame bases on the ground (NO brown stick!)
  drawFastGlowPath(ctx, c2, c1, 8, 2.8, () => {
    ctx.moveTo(anchors[0].x, anchors[0].y + 4);
    for (let i = 1; i < anchors.length; i++) ctx.lineTo(anchors[i].x, anchors[i].y + 4);
  });

  // Sort back-to-front by world Y so lower flames naturally overlap upper flames in 3/4 top-down perspective!
  anchors.sort((a, b) => a.y - b.y);
  for (const pt of anchors) {
    const { x, y, frac, i } = pt;
    const sway = Math.sin(now * 8.5 + i * 1.35) * 8;
    const plumeH = (52 + (1 - Math.abs(frac) * 1.35) * 28) * (0.9 + Math.sin(now * 11 + i * 2.1) * 0.14);

    stampFastGlow(ctx, x, y - plumeH * 0.35, 26, c1, 0.45);
    // Outer crimson-red living flame rising UPWARD (-Y)
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.moveTo(x - 14, y + 6);
    ctx.quadraticCurveTo(x - 16 + sway * 0.4, y - plumeH * 0.55, x + sway, y - plumeH);
    ctx.quadraticCurveTo(x + 16 + sway * 0.4, y - plumeH * 0.55, x + 14, y + 6);
    ctx.closePath();
    ctx.fill();

    // Mid blazing orange flame tongue
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.moveTo(x - 9, y + 3);
    ctx.quadraticCurveTo(x - 10 + sway * 0.5, y - plumeH * 0.48, x + sway * 0.85, y - plumeH * 0.86);
    ctx.quadraticCurveTo(x + 10 + sway * 0.5, y - plumeH * 0.48, x + 9, y + 3);
    ctx.closePath();
    ctx.fill();

    // Inner luminous pale-gold phoenix feather-tip core
    ctx.fillStyle = c3;
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y + 1);
    ctx.quadraticCurveTo(x + sway * 0.6, y - plumeH * 0.42, x + sway * 0.9, y - plumeH * 0.72);
    ctx.quadraticCurveTo(x + 4.5 + sway * 0.4, y - plumeH * 0.32, x + 4.5, y + 1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawCrystal3Pillars(ctx, cx, cy, angle, length, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  for (let i = -1; i <= 1; i++) {
    const px = i * (length * 0.34);
    const py = i === 0 ? -12 : 4;
    const h = i === 0 ? 64 : 50;
    const pulse = 0.88 + Math.sin(now * 6 + i * 1.7) * 0.12;
    stampFastGlow(ctx, px, py - h * 0.4, 28, pal[(i + 2) % 3], 0.42);
    // Faceted crystal prism pillar
    ctx.fillStyle = `${c3}cc`;
    ctx.beginPath();
    ctx.moveTo(px - 13, py + 8);
    ctx.lineTo(px - 10, py - h * 0.78 * pulse);
    ctx.lineTo(px, py - h * pulse);
    ctx.lineTo(px + 10, py - h * 0.78 * pulse);
    ctx.lineTo(px + 13, py + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Glowing inner triangle facet
    ctx.fillStyle = i === 0 ? c1 : c2;
    ctx.beginPath();
    ctx.moveTo(px, py - h * 0.85 * pulse);
    ctx.lineTo(px - 6, py - h * 0.25);
    ctx.lineTo(px + 6, py - h * 0.25);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawOrbitSilverBlades(ctx, cx, cy, rad, spinAngle, alpha, pal) {
  const [c1, c2] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  // Faint inclined orbital ellipse guide
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22);
  ctx.scale(1, 0.46);
  ctx.strokeStyle = `${c2}66`;
  ctx.lineWidth = 2.0;
  ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  for (let k = 0; k < 4; k++) {
    const a0 = spinAngle + (k / 4) * Math.PI * 2;
    const lx = Math.cos(a0) * rad;
    const ly = Math.sin(a0) * rad * 0.46;
    const bx = cx + lx * Math.cos(-0.22) - ly * Math.sin(-0.22);
    const by = cy + lx * Math.sin(-0.22) + ly * Math.cos(-0.22);
    const tangent = Math.atan2(Math.cos(a0) * 0.46, -Math.sin(a0)) - 0.22;
    drawLot1Sprite(ctx, 'tieu_kiem_bac', bx, by, 54, 24, tangent, {
      alpha: 0.96,
      fallbackFn: (cCtx, w, h) => fallbackSword(cCtx, w, h, pal),
    });
  }
  ctx.restore();
}

function drawHexagramSwordFormation(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * Math.PI * 2 + Math.PI / 6;
    pts.push([cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad * 0.78]);
  }
  // Pulsing silver silk tethers forming a 6-point hexagram star
  const pulse = 0.65 + Math.sin(now * 10) * 0.35;
  for (const tri of [[0, 2, 4, 0], [1, 3, 5, 1]]) {
    drawFastGlowPath(ctx, c2, c1, 3.8 * pulse, 1.5, () => {
      ctx.moveTo(pts[tri[0]][0], pts[tri[0]][1]);
      ctx.lineTo(pts[tri[1]][0], pts[tri[1]][1]);
      ctx.lineTo(pts[tri[2]][0], pts[tri[2]][1]);
      ctx.lineTo(pts[tri[3]][0], pts[tri[3]][1]);
    });
  }
  // 6 planted Silver Sword PNGs pointing downward into the vertices!
  for (let k = 0; k < 6; k++) {
    const [sx, sy] = pts[k];
    stampFastGlow(ctx, sx, sy, 16, c2, 0.4);
    drawLot1Sprite(ctx, 'tieu_kiem_bac', sx, sy - 16, 48, 22, Math.PI / 2, {
      alpha: 0.95,
      fallbackFn: (cCtx, w, h) => fallbackSword(cCtx, w, h, pal),
    });
  }
  ctx.restore();
}

function drawChandelierHealZone(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  // Stained-glass mosaic glow on ground
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.74);
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * Math.PI * 2 + now * 0.3;
    const a1 = a0 + Math.PI / 3;
    ctx.fillStyle = `${pal[k % 3]}2c`;
    ctx.strokeStyle = `${pal[(k + 1) % 3]}aa`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rad * 0.94, a0, a1);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  // Cascading chandelier crystal bead strands
  for (let s = 0; s < 6; s++) {
    const sa = (s / 6) * Math.PI * 2 + 0.3;
    const bx = cx + Math.cos(sa) * rad * 0.56;
    const by = cy + Math.sin(sa) * rad * 0.42;
    const dropT = (now * 0.9 + s * 0.23) % 1;
    for (let bead = 0; bead < 3; bead++) {
      const yy = by - 92 + ((dropT + bead * 0.28) % 1) * 98;
      ctx.fillStyle = pal[(s + bead) % 3];
      ctx.beginPath();
      ctx.moveTo(bx, yy - 5); ctx.lineTo(bx + 3.5, yy); ctx.lineTo(bx, yy + 5); ctx.lineTo(bx - 3.5, yy);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawLot1PersistentEntity(ctx, entity, kind, now) {
  if (!entity || !entity.vfxRecipeId) return false;
  const recipe = getLot1VfxRecipe(entity.vfxRecipeId);
  if (!recipe) return false;
  const fade = Math.min(1, (entity.life || 1) / Math.min(0.6, entity.maxLife || 1));

  if (kind === 'wall') {
    if (recipe.id === 'hph_s3_living_7_flame_wall') {
      drawLiving7FlameWall(ctx, entity.x, entity.y, entity.angle || 0, entity.length || 210, now, 0.95 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'cbllt_s3_crystal_pillars_guard') {
      drawCrystal3Pillars(ctx, entity.x, entity.y, entity.angle || 0, entity.length || 190, now, 0.95 * fade, recipe.palette);
      return true;
    }
  }

  if (kind === 'zone') {
    if (recipe.id === 'lnt_s5_root_pulse_zone') {
      const [c1, c2, c3] = recipe.palette;
      const pulse = 1 + Math.sin(now * 5.2) * 0.06;
      ctx.save();
      ctx.translate(entity.x, entity.y);
      ctx.globalAlpha = 0.82 * fade;
      stampFastGlow(ctx, 0, 0, (entity.r || 170) * 0.72, c1, 0.28 * fade);
      for (let k = 0; k < 5; k++) {
        const ra = (k / 5) * Math.PI * 2 + now * 0.25;
        const rr = (entity.r || 170) * pulse;
        drawFastGlowPath(ctx, c1, c2, 4.6, 1.8, () => {
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(Math.cos(ra + 0.3) * rr * 0.55, Math.sin(ra + 0.3) * rr * 0.45, Math.cos(ra) * rr, Math.sin(ra) * rr * 0.78);
        });
      }
      ctx.restore();
      return true;
    }
    if (recipe.id === 'tsk_s5_hexagram_sword_tether') {
      drawHexagramSwordFormation(ctx, entity.x, entity.y, entity.r || 165, now, 0.92 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'cbllt_s5_chandelier_heal_rain') {
      drawChandelierHealZone(ctx, entity.x, entity.y, entity.r || 180, now, 0.90 * fade, recipe.palette);
      return true;
    }
  }

  if (kind === 'trap' && recipe.id === 'umlm_s3_decoy_cat_pounce') {
    const wag = Math.sin(now * 16) * 0.10;
    stampFastGlow(ctx, entity.x, entity.y, 34, recipe.palette[1], 0.42 * fade);
    drawLot1Sprite(ctx, 'u_minh_linh_mieu', entity.x, entity.y - 6, 84, 84, (entity.angle || 0) + wag, {
      alpha: 0.95 * fade,
      fallbackFn: (cCtx, w, h) => fallbackCat(cCtx, w, h, recipe.palette),
    });
    return true;
  }

  if (kind === 'orbit' && recipe.id === 'tsk_s4_orbit_ellipse_blades') {
    drawOrbitSilverBlades(ctx, entity.x, entity.y - 6, entity.r || 62, now * 5.2, 0.95, recipe.palette);
    return true;
  }

  if (kind === 'stealth_shroud' && recipe.id === 'umlm_s6_pentagram_5_dash') {
    const [c1, c2, c3] = recipe.palette;
    ctx.save();
    ctx.translate(entity.x, entity.y - 4);
    ctx.globalAlpha = 0.75 * fade;
    stampFastGlow(ctx, 0, 0, 44, c1, 0.55);
    for (let k = 0; k < 5; k++) {
      const a0 = now * 6 + (k / 5) * Math.PI * 2;
      ctx.fillStyle = k % 2 === 0 ? `${c1}cc` : `${c2}aa`;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a0) * 20, Math.sin(a0) * 14, 18, 9, a0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return true;
  }

  return false;
}

