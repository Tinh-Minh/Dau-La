// ============================================================================
// LOT 2 BESPOKE SKILL VFX ENGINE — 36 UNIQUE RECIPES FOR THE NEXT 6 CLASSES
//   1. thaicuc    (Thái Cực Đạo Môn)       — #f1f5f9, #0f172a, #0ea5e9
//   2. hanbang    (Hàn Băng Tuyết Cung)    — #bae6fd, #0284c7, #ffffff
//   3. cuutieuloi (Cửu Tiêu Lôi Điện)      — #7c3aed, #38bdf8, #fefce8
//   4. vandoc     (Vạn Độc Giáo)           — #84cc16, #7e22ce, #1e293b (ZERO 毒 box!)
//   5. huyetsat   (Huyết Sát Ma Tông)      — #991b1b, #ef4444, #111827
//   6. thanhphong (Thanh Phong Tiêu Dao)   — #2dd4bf, #e2e8f0, #99f6e4
//
// Strict Guarantees:
//   - 36/36 unique `vfxRecipeId` with 0 duplicate `geometry|motionCurve|impactType`
//     (and 0 overlap with Lot 1 -> 72/72 unique across Lots 1 + 2!)
//   - 4-beat visual arc on every recipe: anticipation (0..0.16) -> body (0.16..0.68)
//     -> impact (0.68..0.88) -> afterglow (0.88..1.00)
//   - ZERO expensive canvas shadow blur, ZERO Hanzi rune boxes / diamonds, ZERO canvas text labels
//   - Self-contained PNG cache for `assets/sprites/vfx/lot2/*.png` with error-lock,
//     early class preload, Canvas 2D fallback, and horizontal left-aim flip
//     (`ctx.scale(1, -1)` after `ctx.rotate(angle)` when |angle| > PI/2) for all 4 right-facing PNGs!
// ============================================================================

import { drawFastGlowPath, stampFastGlow, acquireFxObject } from './vfxPool.js';

export const LOT2_CLASS_IDS = Object.freeze([
  'thaicuc',
  'hanbang',
  'cuutieuloi',
  'vandoc',
  'huyetsat',
  'thanhphong',
]);

export const LOT2_PNG_KEYS = Object.freeze([
  'thai_cuc_ca_am_duong',
  'han_bang_thuong_tien',
  'cuu_tieu_may_set',
  'van_doc_xa_anh',
  'van_doc_thien_co',
  'huyet_sat_trang_khuyet',
  'thanh_phong_quat_la',
]);

export const LOT2_RIGHT_FACING_PNG_KEYS = Object.freeze([
  'han_bang_thuong_tien',
  'van_doc_xa_anh',
  'van_doc_thien_co',
  'thanh_phong_quat_la',
]);

const RIGHT_FACING_SET = new Set(LOT2_RIGHT_FACING_PNG_KEYS);

const CLASS_PNG_MAP = Object.freeze({
  thaicuc: ['thai_cuc_ca_am_duong'],
  hanbang: ['han_bang_thuong_tien'],
  cuutieuloi: ['cuu_tieu_may_set'],
  vandoc: ['van_doc_xa_anh', 'van_doc_thien_co'],
  huyetsat: ['huyet_sat_trang_khuyet'],
  thanhphong: ['thanh_phong_quat_la'],
});

// Self-contained PNG cache with permanent error lock (ZERO per-frame 404 retry spam!)
const _spriteCache = new Map();
const _preloadedClasses = new Set();

export function getLot2SpritePath(key) {
  return `assets/sprites/vfx/lot2/${key}.png`;
}

export function loadLot2VfxSprite(key) {
  if (!key || !LOT2_PNG_KEYS.includes(key)) return null;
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
  img.src = getLot2SpritePath(key);
  return null;
}

export function preloadLot2VfxForClass(classId) {
  if (!classId || _preloadedClasses.has(classId)) return;
  const list = CLASS_PNG_MAP[classId];
  if (!list) return;
  _preloadedClasses.add(classId);
  for (const key of list) loadLot2VfxSprite(key);
}

export function preloadAllLot2VfxSprites() {
  for (const key of LOT2_PNG_KEYS) loadLot2VfxSprite(key);
}

export function getLot2SpriteCacheStatus() {
  const out = {};
  for (const key of LOT2_PNG_KEYS) {
    const e = _spriteCache.get(key);
    out[key] = e ? e.status : 'unloaded';
  }
  return out;
}

// ============================================================================
// 36 UNIQUE LOT 2 VFX RECIPES (0 DUPLICATE `geometry|motionCurve|impactType` vs Lot 1 & Lot 2!)
// ============================================================================
export const LOT2_VFX_RECIPES = Object.freeze({
  // --- 1. THÁI CỰC ĐẠO MÔN (#f1f5f9, #0f172a, #0ea5e9) ---
  tc_s1_ink_dot_parry_tap: {
    id: 'tc_s1_ink_dot_parry_tap', classId: 'thaicuc', slot: 0,
    geometry: 'twin_brushstroke_yin_yang_dots', motionCurve: 'counter_spin_chest_tap', impactType: 'ink_stagger_ripple',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: null, durationSec: 0.56,
  },
  tc_s2_dual_yin_yang_helix: {
    id: 'tc_s2_dual_yin_yang_helix', classId: 'thaicuc', slot: 1,
    geometry: 'white_mist_black_ink_braid', motionCurve: 'chasing_rope_double_helix', impactType: 'balance_weaken_splash',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: null, durationSec: 0.68,
  },
  tc_s3_mirror_water_counter: {
    id: 'tc_s3_mirror_water_counter', classId: 'thaicuc', slot: 2,
    geometry: 'half_ink_water_mirror_disc', motionCurve: 'palm_ward_ripple_rebound', impactType: 'inverted_arrow_counter',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: null, durationSec: 0.78,
  },
  tc_s4_8_jade_needles_converge: {
    id: 'tc_s4_8_jade_needles_converge', classId: 'thaicuc', slot: 3,
    geometry: 'eight_jade_needles_fan_pairs', motionCurve: 'staggered_opposite_pair_pinch', impactType: 'foot_pin_jade_glint',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: null, durationSec: 0.74,
  },
  tc_s5_s_curve_ink_gather: {
    id: 'tc_s5_s_curve_ink_gather', classId: 'thaicuc', slot: 4,
    geometry: 'sumi_ink_s_curve_current', motionCurve: 'smooth_s_orbit_pull_split', impactType: 'taiji_center_snap',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: null, durationSec: 0.84,
  },
  tc_s6_ink_pond_twin_fish: {
    id: 'tc_s6_ink_pond_twin_fish', classId: 'thaicuc', slot: 5,
    geometry: 'ink_wash_pond_twin_koi', motionCurve: 'taiji_pond_flood_swirl', impactType: 'rising_ink_wave_reflect',
    palette: ['#f1f5f9', '#0f172a', '#0ea5e9'], pngKey: 'thai_cuc_ca_am_duong', durationSec: 1.25,
  },

  // --- 2. HÀN BĂNG TUYẾT CUNG (#bae6fd, #0284c7, #ffffff) ---
  hb_s1_frost_arrow_shatter_fan: {
    id: 'hb_s1_frost_arrow_shatter_fan', classId: 'hanbang', slot: 0,
    geometry: 'frost_arrow_five_rear_splinters', motionCurve: 'bowstring_snap_shatter_cone', impactType: 'rear_crystal_fan_chill',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: null, durationSec: 0.60,
  },
  hb_s2_backstep_snowflake_trap: {
    id: 'hb_s2_backstep_snowflake_trap', classId: 'hanbang', slot: 1,
    geometry: 'six_petal_ground_snowflake_mine', motionCurve: 'ground_shot_recoil_slide', impactType: 'frost_mine_shatter_slow',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: null, durationSec: 0.72,
  },
  hb_s3_ground_ice_spike_root: {
    id: 'hb_s3_ground_ice_spike_root', classId: 'hanbang', slot: 2,
    geometry: 'grass_skimming_jagged_ice_trail', motionCurve: 'low_glide_erupt_cuff', impactType: 'serrated_ankle_freeze',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: null, durationSec: 0.72,
  },
  hb_s4_ice_prism_3way_split: {
    id: 'hb_s4_ice_prism_3way_split', classId: 'hanbang', slot: 3,
    geometry: 'flat_ice_mirror_three_refractions', motionCurve: 'prism_pierce_trident_spread', impactType: 'tri_ray_frost_burst',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: null, durationSec: 0.66,
  },
  hb_s5_snow_funnel_frost_zone: {
    id: 'hb_s5_snow_funnel_frost_zone', classId: 'hanbang', slot: 4,
    geometry: 'low_blizzard_funnel_flat_flakes', motionCurve: 'vortex_inward_frost_drift', impactType: 'rime_ankle_pull_chill',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: null, durationSec: 0.88,
  },
  hb_s6_glacial_lance_diamond_burst: {
    id: 'hb_s6_glacial_lance_diamond_burst', classId: 'hanbang', slot: 5,
    geometry: 'crystal_glacial_lance_orbit_gems', motionCurve: 'charge_flash_hyper_pierce', impactType: 'diamond_snowdust_detonation',
    palette: ['#bae6fd', '#0284c7', '#ffffff'], pngKey: 'han_bang_thuong_tien', durationSec: 1.15,
  },

  // --- 3. CỬU TIÊU LÔI ĐIỆN (#7c3aed, #38bdf8, #fefce8) ---
  ct_s1_spark_bolt_arc_jump: {
    id: 'ct_s1_spark_bolt_arc_jump', classId: 'cuutieuloi', slot: 0,
    geometry: 'forked_static_bolt_dual_jumps', motionCurve: 'crackle_dart_split_arc', impactType: 'side_arc_zap_spark',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: null, durationSec: 0.56,
  },
  ct_s2_zigzag_lightning_blink: {
    id: 'ct_s2_zigzag_lightning_blink', classId: 'cuutieuloi', slot: 1,
    geometry: 'thin_zigzag_volt_afterimage', motionCurve: 'instant_jagged_dash_jitter', impactType: 'static_echo_shock_025s',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: null, durationSec: 0.58,
  },
  ct_s3_jitter_chain_lightning: {
    id: 'ct_s3_jitter_chain_lightning', classId: 'cuutieuloi', slot: 2,
    geometry: 'live_jitter_four_node_volt_chain', motionCurve: 'per_frame_random_kink_arc', impactType: 'chain_convulse_stagger',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: null, durationSec: 0.72,
  },
  ct_s4_4_tesla_orb_retaliate: {
    id: 'ct_s4_4_tesla_orb_retaliate', classId: 'cuutieuloi', slot: 3,
    geometry: 'four_offset_axis_tesla_spheres', motionCurve: 'shoulder_tilted_gyro_orbit', impactType: 'reactive_arc_counter_zap',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: null, durationSec: 0.76,
  },
  ct_s5_storm_cloud_3_bolts: {
    id: 'ct_s5_storm_cloud_3_bolts', classId: 'cuutieuloi', slot: 4,
    geometry: 'storm_cloud_three_irregular_bolts', motionCurve: 'overhead_hover_stagger_drop', impactType: 'tri_scorch_resist_shred',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: 'cuu_tieu_may_set', durationSec: 1.08,
  },
  ct_s6_heaven_spear_lightning_grid: {
    id: 'ct_s6_heaven_spear_lightning_grid', classId: 'cuutieuloi', slot: 5,
    geometry: 'violet_rift_cloud_root_spear_grid', motionCurve: 'cloud_split_vertical_impale', impactType: 'seared_blue_arc_mesh_stun',
    palette: ['#7c3aed', '#38bdf8', '#fefce8'], pngKey: 'cuu_tieu_may_set', durationSec: 1.25,
  },

  // --- 4. VẠN ĐỘC GIÁO (#84cc16, #7e22ce, #1e293b — 0 毒 box!) ---
  vd_s1_acid_droplet_stream: {
    id: 'vd_s1_acid_droplet_stream', classId: 'vandoc', slot: 0,
    geometry: 'erratic_acid_droplet_bubbles', motionCurve: 'wavy_staff_spray_stream', impactType: 'clinging_bubble_pop_dot',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: null, durationSec: 0.62,
  },
  vd_s2_organic_swamp_miasma: {
    id: 'vd_s2_organic_swamp_miasma', classId: 'vandoc', slot: 1,
    geometry: 'shattered_vial_layered_bog_clouds', motionCurve: 'roll_break_billow_seep', impactType: 'swelling_lime_bubble_bog',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: null, durationSec: 0.86,
  },
  vd_s3_serpent_s_wave_bite: {
    id: 'vd_s3_serpent_s_wave_bite', classId: 'vandoc', slot: 2,
    geometry: 'spectral_serpent_s_wave_fangs', motionCurve: 'grass_slither_bite_coil', impactType: 'violet_fang_mist_dissolve',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: 'van_doc_xa_anh', durationSec: 0.92,
  },
  vd_s4_3_venom_bugs_orbit: {
    id: 'vd_s4_3_venom_bugs_orbit', classId: 'vandoc', slot: 3,
    geometry: 'three_venom_centipedes_spiral', motionCurve: 'chest_orbit_stagger_puff', impactType: 'violet_smoke_siphon_tick',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: 'van_doc_thien_co', durationSec: 0.96,
  },
  vd_s5_corrosive_sludge_melt: {
    id: 'vd_s5_corrosive_sludge_melt', classId: 'vandoc', slot: 4,
    geometry: 'deep_purple_sludge_drip_sheets', motionCurve: 'splash_coat_downward_ooze', impactType: 'armor_aura_corrode_dim',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: null, durationSec: 0.74,
  },
  vd_s6_3_swamp_pits_serpent_vortex: {
    id: 'vd_s6_3_swamp_pits_serpent_vortex', classId: 'vandoc', slot: 5,
    geometry: 'three_asym_bog_pits_serpent_cyclone', motionCurve: 'staff_plant_tentacle_coiling_rise', impactType: 'toxic_stack_vortex_rupture',
    palette: ['#84cc16', '#7e22ce', '#1e293b'], pngKey: 'van_doc_xa_anh', durationSec: 1.28,
  },

  // --- 5. HUYẾT SÁT MA TÔNG (#991b1b, #ef4444, #111827) ---
  hs_s1_viscous_blood_arc: {
    id: 'hs_s1_viscous_blood_arc', classId: 'huyetsat', slot: 0,
    geometry: 'jagged_viscous_crimson_ribbon', motionCurve: 'blade_whip_backspray_drops', impactType: 'crimson_bleed_splatter',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: null, durationSec: 0.56,
  },
  hs_s2_crimson_mist_dash_recall: {
    id: 'hs_s2_crimson_mist_dash_recall', classId: 'huyetsat', slot: 1,
    geometry: 'dissolved_scarlet_mist_streak', motionCurve: 'surge_then_drop_recall_blade', impactType: 'blood_siphon_snapback',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: null, durationSec: 0.68,
  },
  hs_s3_2_barbed_drain_chains: {
    id: 'hs_s3_2_barbed_drain_chains', classId: 'huyetsat', slot: 2,
    geometry: 'twin_barbed_crimson_chains', motionCurve: 'impale_pin_beads_return_heart', impactType: 'arterial_drain_pulse',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: null, durationSec: 0.86,
  },
  hs_s4_blood_flame_pulse_aura: {
    id: 'hs_s4_blood_flame_pulse_aura', classId: 'huyetsat', slot: 3,
    geometry: 'rising_blood_vapor_arm_coil', motionCurve: 'foot_to_weapon_heartbeat_flash', impactType: 'frenzy_crimson_throb',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: null, durationSec: 0.80,
  },
  hs_s5_5_asym_blood_spikes: {
    id: 'hs_s5_5_asym_blood_spikes', classId: 'huyetsat', slot: 4,
    geometry: 'five_skewed_crimson_ground_spikes', motionCurve: 'earth_tear_skew_erupt_recall', impactType: 'rain_drop_homing_heal',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: null, durationSec: 0.88,
  },
  hs_s6_blood_moon_twin_crescent: {
    id: 'hs_s6_blood_moon_twin_crescent', classId: 'huyetsat', slot: 5,
    geometry: 'tilted_blood_moon_twin_crescents', motionCurve: 'lunar_spin_double_vortex_draw', impactType: 'essence_stream_inward_burst',
    palette: ['#991b1b', '#ef4444', '#111827'], pngKey: 'huyet_sat_trang_khuyet', durationSec: 1.25,
  },

  // --- 6. THANH PHONG TIÊU DAO PHÁI (#2dd4bf, #e2e8f0, #99f6e4) ---
  tp_s1_twin_wind_crescents: {
    id: 'tp_s1_twin_wind_crescents', classId: 'thanhphong', slot: 0,
    geometry: 'interwoven_asymmetric_wind_arcs', motionCurve: 'braid_flight_pierce_veering', impactType: 'dual_gust_cut_eddy',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: null, durationSec: 0.62,
  },
  tp_s2_pinwheel_bamboo_slide: {
    id: 'tp_s2_pinwheel_bamboo_slide', classId: 'thanhphong', slot: 1,
    geometry: 'foot_pinwheel_vortex_bamboo_ring', motionCurve: 'tilted_through_target_glide', impactType: 'leaf_swirl_evade_gust',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: null, durationSec: 0.64,
  },
  tp_s3_jade_wind_ribbon_haste: {
    id: 'tp_s3_jade_wind_ribbon_haste', classId: 'thanhphong', slot: 2,
    geometry: 'jade_silk_back_heel_ribbons', motionCurve: 'ribbon_weave_forward_boost', impactType: 'gale_aegis_flutter',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: null, durationSec: 0.76,
  },
  tp_s4_bamboo_fan_boomerang: {
    id: 'tp_s4_bamboo_fan_boomerang', classId: 'thanhphong', slot: 3,
    geometry: 'bamboo_leaf_fan_peanut_arc', motionCurve: 'outbound_push_return_pull_loop', impactType: 'two_way_wind_tug',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: 'thanh_phong_quat_la', durationSec: 0.96,
  },
  tp_s5_3d_bamboo_leaf_cone: {
    id: 'tp_s5_3d_bamboo_leaf_cone', classId: 'thanhphong', slot: 4,
    geometry: 'flat_cyclone_3d_tumbling_leaves', motionCurve: 'wide_cone_sweep_leaf_flip', impactType: 'breeze_knockback_scatter',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: null, durationSec: 0.76,
  },
  tp_s6_3_petal_tornado_trio: {
    id: 'tp_s6_3_petal_tornado_trio', classId: 'thanhphong', slot: 5,
    geometry: 'three_curved_tall_funnel_tornadoes', motionCurve: 'hover_spin_three_petal_lotus_orbit', impactType: 'triple_updraft_projectile_deflect',
    palette: ['#2dd4bf', '#e2e8f0', '#99f6e4'], pngKey: null, durationSec: 1.25,
  },
});

export function isLot2VfxRecipe(recipeId) {
  return Boolean(recipeId && Object.prototype.hasOwnProperty.call(LOT2_VFX_RECIPES, recipeId));
}

export function getLot2VfxRecipe(recipeId) {
  return isLot2VfxRecipe(recipeId) ? LOT2_VFX_RECIPES[recipeId] : null;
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
 * Draw a Lot 2 PNG VFX sprite with MANDATORY directional flip:
 * For the 4 right-facing PNGs (`han_bang_thuong_tien`, `van_doc_xa_anh`,
 * `van_doc_thien_co`, `thanh_phong_quat_la`), whenever `Math.abs(angle) > Math.PI / 2`
 * (aiming left), ALWAYS apply `ctx.scale(1, -1)` AFTER `ctx.rotate(angle)` so it NEVER flies upside down!
 */
export function drawLot2Sprite(ctx, key, x, y, w, h, angle = 0, { alpha = 1, upright = false, fallbackFn = null } = {}) {
  const img = loadLot2VfxSprite(key);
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
function fallbackTwinKoi(ctx, w, h, pal) {
  const r = Math.min(w, h) * 0.36;
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.rotate(k * Math.PI);
    ctx.fillStyle = k === 0 ? pal[0] : pal[1];
    ctx.strokeStyle = pal[2];
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -r * 0.35, r * 0.52, -0.5, Math.PI * 1.15);
    ctx.quadraticCurveTo(-r * 0.15, r * 0.25, 0, r * 0.58);
    ctx.quadraticCurveTo(r * 0.25, r * 0.12, 0, -r * 0.35);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function fallbackIceLance(ctx, w, h, pal) {
  ctx.fillStyle = pal[0];
  ctx.strokeStyle = pal[1];
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.48, 0);
  ctx.lineTo(w * 0.12, -h * 0.26);
  ctx.lineTo(-w * 0.42, -h * 0.08);
  ctx.lineTo(-w * 0.48, 0);
  ctx.lineTo(-w * 0.42, h * 0.08);
  ctx.lineTo(w * 0.12, h * 0.26);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
}

function fallbackStormCloud(ctx, w, h, pal) {
  ctx.fillStyle = pal[0];
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 2.5;
  for (const [ox, oy, rr] of [[0, 0, 0.28], [-0.24, 0.06, 0.22], [0.24, 0.04, 0.22], [-0.12, -0.14, 0.2], [0.14, -0.12, 0.18]]) {
    ctx.beginPath(); ctx.arc(ox * w, oy * h, rr * Math.min(w, h), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = pal[1];
  ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(-w * 0.18, -h * 0.04); ctx.lineTo(0, h * 0.08); ctx.lineTo(w * 0.18, -h * 0.06); ctx.stroke();
}

function fallbackSerpent(ctx, w, h, pal) {
  ctx.strokeStyle = pal[0];
  ctx.lineWidth = Math.max(6, h * 0.18);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, h * 0.12);
  ctx.bezierCurveTo(-w * 0.14, -h * 0.34, w * 0.12, h * 0.34, w * 0.36, -h * 0.04);
  ctx.stroke();
  ctx.fillStyle = pal[1];
  ctx.beginPath(); ctx.ellipse(w * 0.38, -h * 0.04, w * 0.12, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
}

function fallbackVenomBug(ctx, w, h, pal) {
  for (let i = -2; i <= 2; i++) {
    ctx.fillStyle = i % 2 === 0 ? pal[0] : pal[1];
    ctx.beginPath(); ctx.ellipse(i * w * 0.15, 0, w * 0.11, h * 0.20, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function fallbackBloodMoon(ctx, w, h, pal) {
  const r = Math.min(w, h) * 0.40;
  ctx.fillStyle = pal[1];
  ctx.strokeStyle = pal[2];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0.55, Math.PI * 2 - 0.55, false);
  ctx.arc(r * 0.36, 0, r * 0.80, -0.68, 0.68, true);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
}

function fallbackWindFan(ctx, w, h, pal) {
  const r = Math.min(w, h) * 0.44;
  ctx.fillStyle = pal[0];
  ctx.strokeStyle = pal[1];
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, 0);
  ctx.arc(-r * 0.5, 0, r * 1.2, -0.65, 0.65);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
}

// ============================================================================
// SPAWN UNIFIED LOT 2 VFX (CALLED IDENTICALLY FOR LOCAL CASTER & REMOTE VIEWER!)
// ============================================================================
export function spawnLot2SkillVfx(G, ev, { isRemote = false } = {}) {
  if (!G || !Array.isArray(G.FX) || !ev || !ev.vfxRecipeId) return false;
  const recipe = getLot2VfxRecipe(ev.vfxRecipeId);
  if (!recipe) return false;
  if (recipe.pngKey) loadLot2VfxSprite(recipe.pngKey);
  preloadLot2VfxForClass(recipe.classId);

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
    mobaKind: 'lot2_recipe',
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

  // Compact pooled accent burst (<= 6 particles, matching class palette)
  const useTarget = recipe.id.includes('pond') || recipe.id.includes('cloud') || recipe.id.includes('miasma')
    || recipe.id.includes('pit') || recipe.id.includes('spike') || recipe.id.includes('funnel')
    || recipe.id.includes('gather') || recipe.id.includes('moon') || recipe.id.includes('tornado');
  const bx = useTarget ? tx : ox;
  const by = useTarget ? ty : oy;
  for (let i = 0; i < 6; i++) {
    const pa = ang + ((i / 6) - 0.5) * Math.PI * 1.5;
    const spd = 65 + (i % 3) * 42;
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
    if (recipe.id === 'tc_s6_ink_pond_twin_fish' || recipe.id === 'hb_s5_snow_funnel_frost_zone'
      || recipe.id === 'vd_s2_organic_swamp_miasma' || recipe.id === 'vd_s6_3_swamp_pits_serpent_vortex') {
      if (!Array.isArray(G.groundZones)) G.groundZones = [];
      G.groundZones.push({
        x: tx, y: ty, r: rad, color: c1, color2: c2, color3: c3,
        life: 3.6, maxLife: 3.6, vfxRecipeId: recipe.id, visualOnly: true,
      });
    } else if (recipe.id === 'hb_s2_backstep_snowflake_trap') {
      if (!Array.isArray(G.traps)) G.traps = [];
      G.traps.push({
        x: ox, y: oy, angle: ang, triggerR: 75, aoeR: 120,
        life: 6.0, maxLife: 6.0, color: c1, color2: c2, color3: c3,
        vfxRecipeId: recipe.id, visualOnly: true,
      });
    }
  }
  return true;
}

// ============================================================================
// HELPER: Organic jittery lightning polyline (re-randomized deterministically per frame bucket)
// ============================================================================
function drawJitterLightningSegment(ctx, x1, y1, x2, y2, seed, jitterAmp, segs = 6) {
  ctx.moveTo(x1, y1);
  const dx = x2 - x1, dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist, ny = dx / dist;
  for (let s = 1; s < segs; s++) {
    const t = s / segs;
    const hash = Math.sin(seed * 12.9898 + s * 78.233) * 43758.5453;
    const j = ((hash - Math.floor(hash)) * 2 - 1) * jitterAmp * Math.sin(t * Math.PI);
    ctx.lineTo(x1 + dx * t + nx * j, y1 + dy * t + ny * j);
  }
  ctx.lineTo(x2, y2);
}

// Helper: crisp 6-petal crystalline snowflake (no Hanzi!)
function drawSnowflakeCrystal(ctx, x, y, r, rot, col1, col2) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = col1;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ca * r, sa * r);
    // Side crystal barbs
    const mx = ca * r * 0.62, my = sa * r * 0.62;
    ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a + 0.65) * r * 0.30, my + Math.sin(a + 0.65) * r * 0.30);
    ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a - 0.65) * r * 0.30, my + Math.sin(a - 0.65) * r * 0.30);
    ctx.stroke();
  }
  ctx.fillStyle = col2;
  ctx.beginPath(); ctx.arc(0, 0, Math.max(3, r * 0.18), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Helper: curved jagged barbed chain between (x1,y1) and (x2,y2) with flowing arterial blood beads
function drawBarbedDrainChains(ctx, x1, y1, x2, y2, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  const dx = x2 - x1, dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist, ny = dx / dist;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  for (const sgn of [-1, 1]) {
    const bend = sgn * Math.min(34, dist * 0.16);
    // Dark outline + crimson barbed chain arc
    drawFastGlowPath(ctx, c1, c2, 5.2, 2.0, () => {
      ctx.moveTo(x1, y1);
      for (let s = 1; s <= 12; s++) {
        const t = s / 12;
        const arch = Math.sin(t * Math.PI) * bend + Math.sin(t * Math.PI * 3 + now * 6 * sgn) * 4;
        ctx.lineTo(x1 + dx * t + nx * arch, y1 + dy * t + ny * arch);
      }
    });
    // Sharp iron barbs along chain
    ctx.strokeStyle = c3;
    ctx.lineWidth = 2.2;
    for (let b = 2; b <= 10; b += 2) {
      const t = b / 12;
      const arch = Math.sin(t * Math.PI) * bend;
      const px = x1 + dx * t + nx * arch;
      const py = y1 + dy * t + ny * arch;
      ctx.beginPath();
      ctx.moveTo(px - nx * 6, py - ny * 6);
      ctx.lineTo(px + nx * 7, py + ny * 7);
      ctx.stroke();
    }
    // Glowing blood droplets streaming BACKWARD from enemy (t=1) to caster's heart (t=0)!
    for (let bead = 0; bead < 3; bead++) {
      const bt = 1 - ((now * 1.45 + bead * 0.33 + (sgn > 0 ? 0.16 : 0)) % 1);
      const arch = Math.sin(bt * Math.PI) * bend;
      const bx = x1 + dx * bt + nx * arch;
      const by = y1 + dy * bt + ny * arch;
      stampFastGlow(ctx, bx, by, 13, c2, 0.72);
      ctx.fillStyle = '#fecaca';
      ctx.beginPath(); ctx.arc(bx, by, 4.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// ============================================================================
// DRAW ANY OF THE 36 BESPOKE LOT 2 SKILL RECIPES (4-BEAT, ZERO SHADOW BLUR!)
// ============================================================================
export function drawLot2SkillFx(ctx, f, prog, a) {
  const recipe = getLot2VfxRecipe(f.vfxRecipeId);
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
  // 1. THÁI CỰC ĐẠO MÔN (6 recipes)
  // --------------------------------------------------------------------------
  if (recipe.id === 'tc_s1_ink_dot_parry_tap') {
    // Black & white calligraphy brushstrokes sweeping short into counter-rotating twin dots on target chest
    const reach = Math.min(range, 165) * easeOutCubic(beats.body);
    const ix = ox + Math.cos(ang) * reach;
    const iy = oy + Math.sin(ang) * reach;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    for (let k = 0; k < 2; k++) {
      const sgn = k === 0 ? -1 : 1;
      drawFastGlowPath(ctx, k === 0 ? c1 : c2, c3, 7.5, 2.6, () => {
        ctx.moveTo(12, sgn * 18);
        ctx.quadraticCurveTo(reach * 0.55, sgn * 34 * (1 - beats.body * 0.5), reach, sgn * 6);
      });
    }
    ctx.restore();
    // Counter-rotating Yin-Yang ink dots at impact point
    const spin = beats.p * Math.PI * 5;
    const dotR = 16 + beats.impact * 10;
    for (let k = 0; k < 2; k++) {
      const da = spin + k * Math.PI;
      const dx = ix + Math.cos(da) * dotR;
      const dy = iy + Math.sin(da) * dotR;
      ctx.fillStyle = k === 0 ? c1 : c2;
      ctx.strokeStyle = c3;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(dx, dy, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (beats.impact > 0) {
      drawFastGlowPath(ctx, c3, c1, 3.6, 1.4, () => {
        ctx.arc(ix, iy, 22 + beats.impact * 28, 0, Math.PI * 2);
      });
    }
  } else if (recipe.id === 'tc_s2_dual_yin_yang_helix') {
    // 1 white mist ribbon + 1 black ink ribbon braiding forward in a chasing double helix
    const dist = Math.max(120, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const maxT = easeOutCubic(Math.min(1, beats.body * 1.25));
    for (let strand = 0; strand < 2; strand++) {
      const phase = strand * Math.PI;
      drawFastGlowPath(ctx, strand === 0 ? c1 : c2, c3, 7.2, 2.4, () => {
        for (let s = 0; s <= 20; s++) {
          const t = (s / 20) * maxT;
          const amp = 18 * Math.sin(t * Math.PI * 0.9 + 0.2);
          const off = Math.sin(t * Math.PI * 5 - beats.p * 12 + phase) * amp;
          const px = ox + dx * t + nx * off;
          const py = oy + dy * t + ny * off;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
    const tipX = ox + dx * maxT, tipY = oy + dy * maxT;
    stampFastGlow(ctx, tipX, tipY, 26, c3, 0.55);
  } else if (recipe.id === 'tc_s3_mirror_water_counter') {
    // Half-black half-white circular water mirror before hand + rebounding ink counter-arrow!
    const mx = ox + Math.cos(ang) * 44;
    const my = oy + Math.sin(ang) * 44;
    const mr = 38 * (0.5 + easeOutCubic(beats.body) * 0.65);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    ctx.scale(0.42, 1); // Perspective disc facing aim
    ctx.fillStyle = `${c1}dd`;
    ctx.beginPath(); ctx.arc(0, 0, mr, -Math.PI * 0.5, Math.PI * 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `${c2}ee`;
    ctx.beginPath(); ctx.arc(0, 0, mr, Math.PI * 0.5, Math.PI * 1.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = c3; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(0, 0, mr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // Rippling counter-arrow rebounding outward from mirror
    if (beats.body > 0.25) {
      const rLen = 115 * easeOutCubic((beats.body - 0.25) / 0.75);
      const ax = mx + Math.cos(ang) * rLen;
      const ay = my + Math.sin(ang) * rLen;
      drawFastGlowPath(ctx, c3, c1, 5.2, 2.0, () => {
        ctx.moveTo(mx, my); ctx.lineTo(ax, ay);
        ctx.moveTo(ax, ay); ctx.lineTo(ax - Math.cos(ang - 0.5) * 18, ay - Math.sin(ang - 0.5) * 18);
        ctx.moveTo(ax, ay); ctx.lineTo(ax - Math.cos(ang + 0.5) * 18, ay - Math.sin(ang + 0.5) * 18);
      });
    }
  } else if (recipe.id === 'tc_s4_8_jade_needles_converge') {
    // 8 jade needles fan out first, then fire in staggered opposite pairs converging at target feet!
    const spreadR = 54;
    for (let k = 0; k < 8; k++) {
      const pairIdx = k % 4;
      const side = k < 4 ? 1 : -1;
      const fanAng = ang + side * (0.28 + pairIdx * 0.26);
      const startX = ox + Math.cos(fanAng) * spreadR;
      const startY = oy + Math.sin(fanAng) * spreadR;
      const delay = pairIdx * 0.11;
      const flyT = easeOutCubic(Math.max(0, Math.min(1, (beats.body - delay) / 0.55)));
      const nx = startX + (tx - startX) * flyT;
      const ny = startY + (ty - startY) * flyT;
      const nAng = Math.atan2(ty - startY, tx - startX);
      drawFastGlowPath(ctx, k % 2 === 0 ? c3 : c1, '#ffffff', 4.5, 1.8, () => {
        ctx.moveTo(nx - Math.cos(nAng) * 24, ny - Math.sin(nAng) * 24);
        ctx.lineTo(nx + Math.cos(nAng) * 12, ny + Math.sin(nAng) * 12);
      });
    }
    if (beats.impact > 0) {
      stampFastGlow(ctx, tx, ty, 38 * beats.impact, c3, 0.55);
    }
  } else if (recipe.id === 'tc_s5_s_curve_ink_gather') {
    // Sumi ink current sweeping in an S-curve around enemies gathering them smoothly to center then light split
    ctx.translate(tx, ty);
    const curR = rad * (1.05 - easeOutCubic(beats.body) * 0.42 + beats.impact * 0.28);
    for (let k = 0; k < 2; k++) {
      const baseA = beats.p * Math.PI * 2.6 + k * Math.PI;
      drawFastGlowPath(ctx, k === 0 ? c2 : c1, c3, 7.5, 2.4, () => {
        for (let s = 0; s <= 18; s++) {
          const t = s / 18;
          const a0 = baseA + t * Math.PI * 1.4;
          const rr = curR * (1 - t * 0.72);
          const px = Math.cos(a0) * rr;
          const py = Math.sin(a0) * rr * 0.72;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
    stampFastGlow(ctx, 0, 0, 32 + beats.impact * 24, c3, 0.48);
  } else if (recipe.id === 'tc_s6_ink_pond_twin_fish') {
    // Ink-wash pond spreading on ground + rotating `thai_cuc_ca_am_duong.png` + rising sumi ink waves!
    const open = easeOutCubic(Math.min(1, beats.p * 2.2));
    const pondR = rad * (0.45 + open * 0.58);
    ctx.save();
    ctx.translate(tx, ty);
    // Soft ink-wash pond pool on ground (elliptical 3/4 top-down)
    ctx.save();
    ctx.scale(1, 0.76);
    const pg = ctx.createRadialGradient(0, 0, pondR * 0.12, 0, 0, pondR);
    pg.addColorStop(0, 'rgba(14,165,233,0.34)');
    pg.addColorStop(0.58, 'rgba(15,23,42,0.52)');
    pg.addColorStop(0.88, 'rgba(241,245,249,0.28)');
    pg.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(0, 0, pondR, 0, Math.PI * 2); ctx.fill();
    // Rising ink brush crest waves along rim
    for (let k = 0; k < 4; k++) {
      const wa = beats.p * 3.4 + (k / 4) * Math.PI * 2;
      drawFastGlowPath(ctx, k % 2 === 0 ? c2 : c1, c3, 5.5, 2.0, () => {
        ctx.arc(0, 0, pondR * 0.88, wa, wa + 0.9);
      });
    }
    ctx.restore();
    ctx.restore();
    // Crisp rotating Twin Yin-Yang Koi PNG centerpiece!
    const koiSize = Math.min(240, pondR * 1.18) * (0.72 + open * 0.30);
    drawLot2Sprite(ctx, 'thai_cuc_ca_am_duong', tx, ty - 6, koiSize, koiSize, beats.p * Math.PI * 2.1, {
      alpha: Math.min(1, open * 1.25) * (1 - beats.afterglow * 0.55),
      fallbackFn: (cCtx, w, h) => fallbackTwinKoi(cCtx, w, h, recipe.palette),
    });

  // --------------------------------------------------------------------------
  // 2. HÀN BĂNG TUYẾT CUNG (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'hb_s1_frost_arrow_shatter_fan') {
    // Frost bowstring pull -> crystal arrow -> shatters into 5 diamond splinters behind target!
    const flyT = easeOutCubic(Math.min(1, beats.body * 1.5));
    const ax = ox + (tx - ox) * flyT;
    const ay = oy + (ty - oy) * flyT;
    // Frost bowstring arc at caster during anticipation
    if (beats.p < 0.35) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(ang);
      drawFastGlowPath(ctx, c1, c3, 3.8, 1.5, () => {
        ctx.arc(10, 0, 26, -1.05, 1.05);
      });
      ctx.restore();
    }
    drawFastGlowPath(ctx, c2, c3, 5.5, 2.2, () => {
      ctx.moveTo(ax - Math.cos(ang) * 42, ay - Math.sin(ang) * 42);
      ctx.lineTo(ax + Math.cos(ang) * 16, ay + Math.sin(ang) * 16);
    });
    // 5 rear crystal splinters fanning out behind target on impact
    if (beats.body > 0.45) {
      const shT = easeOutCubic((beats.body - 0.45) / 0.55);
      for (let k = -2; k <= 2; k++) {
        const sa = ang + k * 0.24;
        const sl = 18 + shT * 96;
        const sx = tx + Math.cos(sa) * sl;
        const sy = ty + Math.sin(sa) * sl;
        ctx.fillStyle = k % 2 === 0 ? c3 : c1;
        ctx.strokeStyle = c2;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(sa) * 14, sy + Math.sin(sa) * 14);
        ctx.lineTo(sx - Math.sin(sa) * 4.5, sy + Math.cos(sa) * 4.5);
        ctx.lineTo(sx - Math.cos(sa) * 10, sy - Math.sin(sa) * 10);
        ctx.lineTo(sx + Math.sin(sa) * 4.5, sy - Math.cos(sa) * 4.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  } else if (recipe.id === 'hb_s2_backstep_snowflake_trap') {
    // Frost recoil streak from old spot (ox, oy) to new spot (tx, ty) + blooming 6-petal snowflake trap at (ox, oy)!
    drawFastGlowPath(ctx, c1, c3, 6.0, 2.2, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(tx, ty);
    });
    const rNow = 16 + easeOutCubic(beats.body) * 32;
    stampFastGlow(ctx, ox, oy, rNow * 1.2, c2, 0.45);
    drawSnowflakeCrystal(ctx, ox, oy, rNow, beats.p * 1.4, c3, c1);
  } else if (recipe.id === 'hb_s3_ground_ice_spike_root') {
    // Low grass-skimming frost arrow sprouting jagged ice spikes along path -> serrated ice ankle cuff!
    const reach = easeOutCubic(Math.min(1, beats.body * 1.35));
    const curX = ox + (tx - ox) * reach;
    const curY = oy + (ty - oy) * reach;
    drawFastGlowPath(ctx, c2, c3, 5.5, 2.0, () => {
      ctx.moveTo(ox, oy + 6); ctx.lineTo(curX, curY + 6);
    });
    for (let s = 1; s <= 5; s++) {
      const t = s / 5;
      if (t > reach) break;
      const sx = ox + (tx - ox) * t;
      const sy = oy + (ty - oy) * t + 6;
      const sh = 18 + s * 4;
      ctx.fillStyle = s % 2 === 0 ? c1 : c3;
      ctx.strokeStyle = c2;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx - 7, sy); ctx.lineTo(sx + Math.cos(ang) * 5, sy - sh); ctx.lineTo(sx + 7, sy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // Serrated frost ankle block at target
    if (beats.impact > 0 || reach > 0.85) {
      const kScale = Math.min(1, (reach - 0.5) * 2);
      ctx.fillStyle = `${c1}cc`;
      ctx.strokeStyle = c2;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(tx - 24 * kScale, ty + 10);
      ctx.lineTo(tx - 16 * kScale, ty - 24 * kScale);
      ctx.lineTo(tx, ty - 12 * kScale);
      ctx.lineTo(tx + 18 * kScale, ty - 28 * kScale);
      ctx.lineTo(tx + 24 * kScale, ty + 10);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (recipe.id === 'hb_s4_ice_prism_3way_split') {
    // Flat reflective ice mirror raised in front -> arrow pierces & refracts into 3 wide frost rays!
    const mx = ox + Math.cos(ang) * 78;
    const my = oy + Math.sin(ang) * 78;
    const perp = ang + Math.PI / 2;
    // Flat ice prism mirror panel
    drawFastGlowPath(ctx, c2, c3, 8.0, 3.0, () => {
      ctx.moveTo(mx - Math.cos(perp) * 34, my - Math.sin(perp) * 34);
      ctx.lineTo(mx + Math.cos(perp) * 34, my + Math.sin(perp) * 34);
    });
    // Incident frost ray -> mirror
    drawFastGlowPath(ctx, c1, c3, 6.0, 2.2, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(mx, my);
    });
    // 3 refracted wide beams fanning out past mirror
    const rayLen = Math.max(160, range - 78) * easeOutCubic(beats.body);
    for (const off of [-0.34, 0, 0.34]) {
      const ra = ang + off;
      drawFastGlowPath(ctx, off === 0 ? c3 : c1, c2, off === 0 ? 7.2 : 5.4, 2.2, () => {
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(ra) * rayLen, my + Math.sin(ra) * rayLen);
      });
    }
    stampFastGlow(ctx, mx, my, 24, c3, 0.72);
  } else if (recipe.id === 'hb_s5_snow_funnel_frost_zone') {
    // Low blizzard funnel vortex + flat spinning snowflakes + rimed frost mist
    ctx.translate(tx, ty);
    const curR = rad * (0.45 + easeOutCubic(beats.body) * 0.55);
    for (let ring = 0; ring < 3; ring++) {
      const rr = curR * (0.35 + ring * 0.30);
      const yy = -ring * 14;
      ctx.save();
      ctx.translate(0, yy);
      ctx.scale(1, 0.48);
      drawFastGlowPath(ctx, ring === 1 ? c3 : c1, c2, 5.2, 1.8, () => {
        ctx.arc(0, 0, rr, beats.p * 6 + ring * 2, beats.p * 6 + ring * 2 + Math.PI * 1.35);
      });
      ctx.restore();
    }
    for (let k = 0; k < 4; k++) {
      const fa = (k / 4) * Math.PI * 2 + beats.p * 2.4;
      drawSnowflakeCrystal(ctx, Math.cos(fa) * curR * 0.62, Math.sin(fa) * curR * 0.42 - 14, 14, fa, c3, c1);
    }
  } else if (recipe.id === 'hb_s6_glacial_lance_diamond_burst') {
    // Charge & fire `han_bang_thuong_tien.png` (auto-flipped left/right!) carving blazing ice lane + diamond dust burst!
    const dist = Math.max(240, range);
    const travelT = 0.25 + 0.75 * easeOutCubic(beats.body);
    const curDist = dist * Math.min(1, travelT);
    const lx = ox + Math.cos(ang) * curDist;
    const ly = oy + Math.sin(ang) * curDist;
    // Blazing glacial corridor trail behind the lance
    drawFastGlowPath(ctx, c2, c3, 18 * (1 - beats.afterglow * 0.6), 6.0, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(lx, ly);
    });
    // Crystalline Frost Lance PNG oriented cleanly along `ang` (auto ctx.scale(1,-1) when |ang|>PI/2!)
    drawLot2Sprite(ctx, 'han_bang_thuong_tien', lx - Math.cos(ang) * 44, ly - Math.sin(ang) * 44, 195, 64, ang, {
      alpha: 0.98 * (1 - beats.afterglow * 0.4),
      fallbackFn: (cCtx, w, h) => fallbackIceLance(cCtx, w, h, recipe.palette),
    });
    // Diamond snowdust burst along lance tip & impact
    if (beats.body > 0.3) {
      stampFastGlow(ctx, lx, ly, 46, c3, 0.7);
      for (let k = 0; k < 6; k++) {
        const da = (k / 6) * Math.PI * 2 + beats.p * 3;
        const dr = 16 + beats.impact * 44;
        const dx = lx + Math.cos(da) * dr;
        const dy = ly + Math.sin(da) * dr;
        ctx.fillStyle = k % 2 === 0 ? c3 : c1;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 7); ctx.lineTo(dx + 5, dy); ctx.lineTo(dx, dy + 7); ctx.lineTo(dx - 5, dy);
        ctx.closePath(); ctx.fill();
      }
    }

  // --------------------------------------------------------------------------
  // 3. CỬU TIÊU LÔI ĐIỆN (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'ct_s1_spark_bolt_arc_jump') {
    // Crackling thin static bolt splitting side sparks -> jumps arcs to 2 nearby foes on hit!
    const seed = Math.floor(nowSec * 28);
    drawFastGlowPath(ctx, c1, c3, 6.0, 2.2, () => {
      drawJitterLightningSegment(ctx, ox, oy, tx, ty, seed, 14, 7);
    });
    // 2 arcing side jumps from target
    if (beats.body > 0.35) {
      for (const side of [-1, 1]) {
        const ja = ang + side * 1.15;
        const jx = tx + Math.cos(ja) * 95;
        const jy = ty + Math.sin(ja) * 95;
        drawFastGlowPath(ctx, c2, c3, 4.2, 1.5, () => {
          drawJitterLightningSegment(ctx, tx, ty, jx, jy, seed + side * 7, 12, 5);
        });
      }
    }
  } else if (recipe.id === 'ct_s2_zigzag_lightning_blink') {
    // Whole body becomes a thin razor zigzag bolt slicing to target + jittering static silhouette 0.25s!
    const seed = Math.floor(nowSec * 36);
    drawFastGlowPath(ctx, c1, c3, 9.5, 3.2, () => {
      drawJitterLightningSegment(ctx, ox, oy, tx, ty, seed, 22, 8);
    });
    // Jittering violet-cyan static afterimage silhouette left at origin
    if (beats.p < 0.65) {
      const jx = ox + Math.sin(nowSec * 90) * 4;
      const jy = oy + Math.cos(nowSec * 82) * 3;
      stampFastGlow(ctx, jx, jy - 10, 34, c2, 0.55);
      drawFastGlowPath(ctx, c2, c3, 3.6, 1.4, () => {
        ctx.ellipse(jx, jy - 12, 13, 24, 0, 0, Math.PI * 2);
      });
    }
  } else if (recipe.id === 'ct_s3_jitter_chain_lightning') {
    // Live chain lightning connecting 3-4 targets with per-frame random jagged kinks!
    const seed = Math.floor(nowSec * 30);
    const pts = (Array.isArray(f.points) && f.points.length >= 2)
      ? f.points
      : [
          { x: ox, y: oy },
          { x: tx, y: ty },
          { x: tx + Math.cos(ang + 0.9) * 110, y: ty + Math.sin(ang + 0.9) * 110 },
          { x: tx + Math.cos(ang - 0.7) * 135, y: ty + Math.sin(ang - 0.7) * 135 },
        ];
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i], p2 = pts[i + 1];
      drawFastGlowPath(ctx, i % 2 === 0 ? c1 : c2, c3, 7.6, 2.6, () => {
        drawJitterLightningSegment(ctx, p1.x, p1.y, p2.x, p2.y, seed + i * 19, 18, 7);
      });
      stampFastGlow(ctx, p2.x, p2.y, 26, c2, 0.62);
    }
  } else if (recipe.id === 'ct_s4_4_tesla_orb_retaliate') {
    // 4 small tesla orbs spinning on offset axes around shoulders + reactive spark arcs
    drawFourTeslaOrbs(ctx, ox, oy - 12, 46, nowSec * 5.2, alphaFade, recipe.palette);
  } else if (recipe.id === 'ct_s5_storm_cloud_3_bolts') {
    // Hovering `cuu_tieu_may_set.png` overhead dropping 3 staggered irregular lightning bolts!
    const cloudY = ty - 115;
    const appear = easeOutCubic(Math.min(1, beats.p * 2.8));
    drawLot2Sprite(ctx, 'cuu_tieu_may_set', tx, cloudY, 178 * (0.7 + appear * 0.34), 156 * (0.7 + appear * 0.34), 0, {
      upright: true,
      alpha: Math.min(1, appear * 1.2) * (1 - beats.afterglow * 0.4),
      fallbackFn: (cCtx, w, h) => fallbackStormCloud(cCtx, w, h, recipe.palette),
    });
    const seed = Math.floor(nowSec * 28);
    const offsets = [[-52, 8], [10, 22], [58, -6]];
    offsets.forEach(([dx, dy], idx) => {
      const boltStart = 0.14 + idx * 0.18;
      if (beats.p >= boltStart && beats.p <= boltStart + 0.45) {
        const bx = tx + dx, by = ty + dy;
        drawFastGlowPath(ctx, idx === 1 ? c1 : c2, c3, 8.0, 2.8, () => {
          drawJitterLightningSegment(ctx, tx + dx * 0.45, cloudY + 26, bx, by, seed + idx * 31, 16, 7);
        });
        stampFastGlow(ctx, bx, by, 30, c2, 0.65);
      }
    });
  } else if (recipe.id === 'ct_s6_heaven_spear_lightning_grid') {
    // `cuu_tieu_may_set.png` splits a violet sky rift -> root-branched thunder spear plunges down -> glowing blue arc grid!
    const cloudY = ty - 142;
    const appear = easeOutCubic(Math.min(1, beats.p * 3.0));
    const seed = Math.floor(nowSec * 30);
    // Violet sky rift behind storm cloud
    stampFastGlow(ctx, tx, cloudY, 108 * appear, c1, 0.58);
    drawLot2Sprite(ctx, 'cuu_tieu_may_set', tx, cloudY, 225 * (0.74 + appear * 0.30), 196 * (0.74 + appear * 0.30), 0, {
      upright: true,
      alpha: Math.min(1, appear * 1.25) * (1 - beats.afterglow * 0.4),
      fallbackFn: (cCtx, w, h) => fallbackStormCloud(cCtx, w, h, recipe.palette),
    });
    // Plunging root-branched heaven lightning spear
    const spearDrop = easeOutCubic(Math.min(1, beats.body * 1.6));
    const tipY = cloudY + 28 + (ty - (cloudY + 28)) * spearDrop;
    drawFastGlowPath(ctx, c1, c3, 14.5, 5.2, () => {
      drawJitterLightningSegment(ctx, tx, cloudY + 22, tx, tipY, seed, 14, 8);
    });
    // Root-like side lightning branches spreading mid-air
    for (const sgn of [-1, 1]) {
      drawFastGlowPath(ctx, c2, c3, 5.4, 1.8, () => {
        drawJitterLightningSegment(ctx, tx, cloudY + 70, tx + sgn * 72, tipY - 12, seed + sgn * 13, 12, 5);
      });
    }
    // Seared blue-violet arc mesh on the ground upon impact!
    if (spearDrop > 0.72) {
      const gridR = Math.min(185, rad * 0.92) * Math.min(1, (spearDrop - 0.5) * 2);
      stampFastGlow(ctx, tx, ty, gridR * 0.7, c2, 0.55);
      for (let k = 0; k < 6; k++) {
        const ga = (k / 6) * Math.PI * 2 + 0.2;
        const gx = tx + Math.cos(ga) * gridR;
        const gy = ty + Math.sin(ga) * gridR * 0.72;
        drawFastGlowPath(ctx, c2, c3, 4.4, 1.5, () => {
          drawJitterLightningSegment(ctx, tx, ty, gx, gy, seed + k * 23, 10, 4);
        });
      }
    }

  // --------------------------------------------------------------------------
  // 4. VẠN ĐỘC GIÁO (6 recipes — ZERO rectangles, ZERO diamond `毒` boxes!)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'vd_s1_acid_droplet_stream') {
    // Irregular stream of lime-purple acid droplets weaving unevenly + clinging venom bubbles popping!
    const dist = Math.max(120, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (let k = 0; k < 9; k++) {
      const t = Math.max(0, Math.min(1, beats.body * 1.25 - k * 0.08));
      if (t <= 0) continue;
      const wobble = Math.sin(t * 9 + k * 2.1) * (14 + (k % 3) * 6);
      const px = ox + dx * t + nx * wobble;
      const py = oy + dy * t + ny * wobble;
      const dr = 5.5 + (k % 3) * 2.5;
      ctx.fillStyle = k % 2 === 0 ? c1 : c2;
      ctx.strokeStyle = c3;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(px, py, dr * 1.25, dr * 0.85, ang, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (beats.impact > 0) {
      for (let b = 0; b < 5; b++) {
        const ba = (b / 5) * Math.PI * 2 + beats.p * 2;
        const bx = tx + Math.cos(ba) * (14 + beats.impact * 24);
        const by = ty + Math.sin(ba) * (10 + beats.impact * 18);
        ctx.strokeStyle = b % 2 === 0 ? c1 : c2;
        ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.arc(bx, by, 5 + beats.impact * 6, 0, Math.PI * 2); ctx.stroke();
      }
    }
  } else if (recipe.id === 'vd_s2_organic_swamp_miasma') {
    // Shattered vial spilling organic layered green-purple bog smoke clouds + swelling venom bubbles!
    drawOrganicSwampMiasma(ctx, tx, ty, rad * (0.52 + easeOutCubic(beats.body) * 0.48), nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'vd_s3_serpent_s_wave_bite') {
    // `van_doc_xa_anh.png` slithering in an S-wave low across grass, biting with violet fangs & dissolving into lime mist!
    const slitherT = easeOutCubic(Math.min(1, beats.body * 1.2));
    const dx = tx - ox, dy = ty - oy;
    const dist = Math.max(90, Math.hypot(dx, dy));
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    // S-wave lime/purple slither wake trail
    drawFastGlowPath(ctx, c1, c2, 8.5, 3.0, () => {
      for (let s = 0; s <= 18; s++) {
        const t = (s / 18) * slitherT;
        const sway = Math.sin(t * Math.PI * 3 - beats.p * 8) * 20;
        const px = ox + Math.cos(ang) * dist * t + nx * sway;
        const py = oy + Math.sin(ang) * dist * t + ny * sway;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    const headSway = Math.sin(slitherT * Math.PI * 3 - beats.p * 8) * 18;
    const sx = ox + Math.cos(ang) * dist * slitherT + nx * headSway;
    const sy = oy + Math.sin(ang) * dist * slitherT + ny * headSway;
    drawLot2Sprite(ctx, 'van_doc_xa_anh', sx, sy, 152, 74, ang + Math.cos(slitherT * 9) * 0.16, {
      alpha: 0.96 * (1 - beats.afterglow * 0.55),
      fallbackFn: (cCtx, w, h) => fallbackSerpent(cCtx, w, h, recipe.palette),
    });
    // Coiling lime-purple bite puff at impact
    if (beats.impact > 0) {
      stampFastGlow(ctx, tx, ty, 44 * beats.impact, c2, 0.52);
      drawFastGlowPath(ctx, c1, c2, 4.5, 1.8, () => {
        ctx.arc(tx, ty, 24 + beats.impact * 16, beats.impact * 3, beats.impact * 3 + Math.PI * 1.5);
      });
    }
  } else if (recipe.id === 'vd_s4_3_venom_bugs_orbit') {
    // 3 copies of `van_doc_thien_co.png` spiralling around target chest, puffing purple smoke on each tick!
    const orbitR = 44 + Math.sin(beats.p * Math.PI) * 16;
    for (let k = 0; k < 3; k++) {
      const ba = beats.p * Math.PI * 4.4 + (k / 3) * Math.PI * 2;
      const bx = tx + Math.cos(ba) * orbitR;
      const by = ty - 8 + Math.sin(ba) * orbitR * 0.65;
      const tangent = Math.atan2(Math.cos(ba) * 0.65, -Math.sin(ba));
      stampFastGlow(ctx, bx, by, 18, c2, 0.45);
      drawLot2Sprite(ctx, 'van_doc_thien_co', bx, by, 68, 34, tangent, {
        alpha: 0.96 * (1 - beats.afterglow * 0.5),
        fallbackFn: (cCtx, w, h) => fallbackVenomBug(cCtx, w, h, recipe.palette),
      });
    }
  } else if (recipe.id === 'vd_s5_corrosive_sludge_melt') {
    // Deep purple corrosive sludge arcs splashing onto target and dripping down legs to dim armor!
    const splashT = easeOutCubic(Math.min(1, beats.body * 1.35));
    drawFastGlowPath(ctx, c2, c1, 9.0, 3.0, () => {
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo((ox + tx) * 0.5, (oy + ty) * 0.5 - 32, ox + (tx - ox) * splashT, oy + (ty - oy) * splashT);
    });
    if (splashT > 0.55) {
      const drip = (splashT - 0.55) / 0.45;
      for (let k = -2; k <= 2; k++) {
        const dx = tx + k * 12;
        const dyTop = ty - 20 + drip * 16;
        const dyBot = dyTop + 18 + drip * 22;
        ctx.strokeStyle = k % 2 === 0 ? c2 : c1;
        ctx.lineWidth = 4.6;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(dx, dyTop); ctx.lineTo(dx, dyBot); ctx.stroke();
      }
      stampFastGlow(ctx, tx, ty + 14, 34, c2, 0.45);
    }
  } else if (recipe.id === 'vd_s6_3_swamp_pits_serpent_vortex') {
    // 3 asymmetric boiling swamp pits + dark toxic tentacles + swirling `van_doc_xa_anh.png` vortex!
    drawThreeSwampPitsVortex(ctx, tx, ty, rad * (0.58 + easeOutCubic(beats.body) * 0.44), nowSec, alphaFade, recipe.palette);

  // --------------------------------------------------------------------------
  // 5. HUYẾT SÁT MA TÔNG (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'hs_s1_viscous_blood_arc') {
    // Jagged thick viscous crimson slash ribbon + backward-spraying blood droplets
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const rNow = Math.min(160, rad * 0.92) * (0.65 + easeOutCubic(beats.body) * 0.35);
    drawFastGlowPath(ctx, c1, c2, 13.5, 4.6, () => {
      for (let s = 0; s <= 12; s++) {
        const a0 = -1.05 + (s / 12) * 2.1;
        const jag = (s % 2 === 0 ? 1 : -1) * 7;
        const px = Math.cos(a0) * (rNow + jag);
        const py = Math.sin(a0) * (rNow + jag);
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    for (let k = 0; k < 6; k++) {
      const ba = -0.8 + k * 0.32;
      const dist = rNow * (0.75 + beats.impact * 0.35);
      ctx.fillStyle = k % 2 === 0 ? c2 : c1;
      ctx.beginPath(); ctx.ellipse(Math.cos(ba) * dist, Math.sin(ba) * dist, 6, 3.2, ba - 0.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (recipe.id === 'hs_s2_crimson_mist_dash_recall') {
    // Body dissolves into crimson mist streak rushing forward + floating blood orbs snapping back to blade!
    drawFastGlowPath(ctx, c1, c2, 16 * (1 - beats.afterglow * 0.5), 5.0, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(tx, ty);
    });
    for (let k = 0; k < 5; k++) {
      const t = (k + 1) / 6;
      const recall = beats.impact;
      const bx = ox + (tx - ox) * (t + (1 - t) * recall);
      const by = oy + (ty - oy) * (t + (1 - t) * recall) - Math.sin(t * Math.PI) * 22 * (1 - recall);
      stampFastGlow(ctx, bx, by, 16, c2, 0.65);
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.arc(bx, by, 5.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (recipe.id === 'hs_s3_2_barbed_drain_chains') {
    // 2 barbed crimson chains impaling target with glowing blood beads running back to caster!
    drawBarbedDrainChains(ctx, ox, oy - 6, tx, ty - 6, nowSec, alphaFade, recipe.palette);
  } else if (recipe.id === 'hs_s4_blood_flame_pulse_aura') {
    // Dark-red vapor column rising from feet coiling around arm & weapon + rhythmic crimson heartbeat ring!
    ctx.translate(ox, oy);
    const beat = 1 + Math.sin(beats.p * Math.PI * 6) * 0.16;
    stampFastGlow(ctx, 0, -14, 52 * beat, c1, 0.55);
    for (let h = 0; h < 2; h++) {
      const phase = h * Math.PI + beats.p * 7;
      drawFastGlowPath(ctx, h === 0 ? c1 : c2, '#fecaca', 6.5, 2.2, () => {
        for (let s = 0; s <= 14; s++) {
          const t = s / 14;
          const a0 = phase + t * Math.PI * 2.5;
          const px = Math.cos(a0) * (24 - t * 8) * beat;
          const py = 18 - t * 64;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
  } else if (recipe.id === 'hs_s5_5_asym_blood_spikes') {
    // Glowing red ground fissure tearing open -> 5 asymmetric skewed crimson spikes erupting & bursting back!
    const erupt = easeOutCubic(Math.min(1, beats.body * 1.4));
    // Glowing crimson ground tear
    drawFastGlowPath(ctx, c3, c2, 9.0, 3.4, () => {
      ctx.moveTo(tx - 82, ty + 14);
      ctx.lineTo(tx - 24, ty - 6);
      ctx.lineTo(tx + 34, ty + 10);
      ctx.lineTo(tx + 86, ty - 10);
    });
    const spikes = [[-64, 10, -0.32, 62], [-28, -4, -0.14, 84], [4, 12, 0.08, 96], [38, -8, 0.22, 78], [70, 6, 0.36, 58]];
    for (const [sx, sy, tilt, maxH] of spikes) {
      const sh = maxH * erupt;
      ctx.save();
      ctx.translate(tx + sx, ty + sy);
      ctx.rotate(tilt);
      ctx.fillStyle = c1;
      ctx.strokeStyle = c3;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(0, -sh); ctx.lineTo(10, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = c2;
      ctx.beginPath();
      ctx.moveTo(-4, -4); ctx.lineTo(0, -sh * 0.85); ctx.lineTo(4, -4); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Homing blood rain droplets flying back toward caster on impact
    if (beats.impact > 0) {
      for (let k = 0; k < 5; k++) {
        const dx = tx + (ox - tx) * beats.impact + (k - 2) * 18 * (1 - beats.impact);
        const dy = ty + (oy - ty) * beats.impact - Math.sin(beats.impact * Math.PI) * 34;
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(dx, dy, 4.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (recipe.id === 'hs_s6_blood_moon_twin_crescent') {
    // Rotating tilted `huyet_sat_trang_khuyet.png` overhead + twin swirling crimson crescents drawing blood essence inward!
    const rise = easeOutCubic(Math.min(1, beats.p * 2.5));
    const moonY = ty - 68 - rise * 14;
    stampFastGlow(ctx, tx, moonY, 108 * rise, c1, 0.52);
    drawLot2Sprite(ctx, 'huyet_sat_trang_khuyet', tx, moonY, 198 * (0.7 + rise * 0.34), 198 * (0.7 + rise * 0.34), -0.35 + beats.p * 1.8, {
      alpha: Math.min(1, rise * 1.25) * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackBloodMoon(cCtx, w, h, recipe.palette),
    });
    // Twin swirling crimson crescent slashes on ground
    const slashR = Math.min(175, rad * 0.94) * (0.55 + easeOutCubic(beats.body) * 0.45);
    for (let k = 0; k < 2; k++) {
      const sa = beats.p * Math.PI * 3.4 + k * Math.PI;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(1, 0.72);
      drawFastGlowPath(ctx, k === 0 ? c1 : c2, '#fecaca', 12.5, 4.2, () => {
        ctx.arc(0, 0, slashR, sa, sa + 2.1);
      });
      ctx.restore();
    }
    // Crimson blood essence streams spiralling inward toward caster
    if (beats.body > 0.35) {
      const pull = Math.min(1, (beats.body - 0.35) / 0.65);
      for (let k = 0; k < 4; k++) {
        const ea = (k / 4) * Math.PI * 2 + pull * 3;
        const ex = tx + Math.cos(ea) * slashR * (1 - pull) + (ox - tx) * pull;
        const ey = ty + Math.sin(ea) * slashR * 0.7 * (1 - pull) + (oy - ty) * pull;
        stampFastGlow(ctx, ex, ey, 16, c2, 0.65);
      }
    }

  // --------------------------------------------------------------------------
  // 6. THANH PHONG TIÊU DAO PHÁI (6 recipes)
  // --------------------------------------------------------------------------
  } else if (recipe.id === 'tp_s1_twin_wind_crescents') {
    // Pair of asymmetric wind crescents braiding forward along path & veering slightly after piercing!
    const dist = Math.max(140, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const flyT = easeOutCubic(Math.min(1, beats.body * 1.3));
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (let k = 0; k < 2; k++) {
      const sgn = k === 0 ? -1 : 1;
      const sway = Math.sin(flyT * Math.PI * 2.4 + k * Math.PI) * 18 + (flyT > 0.65 ? sgn * (flyT - 0.65) * 44 : 0);
      const cx = ox + Math.cos(ang) * dist * flyT + nx * sway;
      const cy = oy + Math.sin(ang) * dist * flyT + ny * sway;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang + sgn * 0.25);
      drawFastGlowPath(ctx, k === 0 ? c1 : c3, c2, 7.5, 2.6, () => {
        ctx.arc(-8, 0, 26 + k * 5, -1.05, 1.05);
      });
      ctx.restore();
    }
  } else if (recipe.id === 'tp_s2_pinwheel_bamboo_slide') {
    // Wind pinwheel spinning under feet + tilted glide streak + swirling bamboo leaves!
    drawFastGlowPath(ctx, c1, c2, 10.5, 3.2, () => {
      ctx.moveTo(ox, oy); ctx.lineTo(tx, ty);
    });
    // 4-blade pinwheel vortex at origin
    ctx.save();
    ctx.translate(ox, oy + 8);
    ctx.scale(1, 0.56);
    for (let k = 0; k < 4; k++) {
      const pa = beats.p * 9 + (k / 4) * Math.PI * 2;
      drawFastGlowPath(ctx, c1, c2, 5.2, 1.8, () => {
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(pa + 0.5) * 24, Math.sin(pa + 0.5) * 24, Math.cos(pa) * 42, Math.sin(pa) * 42);
      });
    }
    ctx.restore();
    // Swirling bamboo leaves along dash wake
    for (let l = 0; l < 6; l++) {
      const t = (l + 0.5) / 6;
      const lx = ox + (tx - ox) * t + Math.cos(beats.p * 8 + l) * 18;
      const ly = oy + (ty - oy) * t + Math.sin(beats.p * 8 + l) * 12;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + l * 0.9 + beats.p * 5);
      ctx.fillStyle = l % 2 === 0 ? c1 : c3;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 3.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (recipe.id === 'tp_s3_jade_wind_ribbon_haste') {
    // Jade silk wind ribbons weaving around caster's/allies' back & heels!
    const dist = Math.min(200, Math.hypot(tx - ox, ty - oy));
    const cx = dist > 20 ? tx : ox;
    const cy = dist > 20 ? ty : oy;
    for (let r = 0; r < 3; r++) {
      const phase = r * 2.1 + beats.p * 7.5;
      drawFastGlowPath(ctx, r === 1 ? c2 : c1, c3, 5.5, 2.0, () => {
        for (let s = 0; s <= 16; s++) {
          const t = s / 16;
          const a0 = phase + t * Math.PI * 2.2;
          const rr = 34 + r * 14;
          const px = cx + Math.cos(a0) * rr;
          const py = cy + 12 - t * 34 + Math.sin(a0) * rr * 0.44;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      });
    }
    stampFastGlow(ctx, cx, cy, 42, c3, 0.42);
  } else if (recipe.id === 'tp_s4_bamboo_fan_boomerang') {
    // `thanh_phong_quat_la.png` flying a smooth peanut-shaped boomerang loop (out push -> return pull)!
    const t = beats.p;
    const dist = Math.max(180, Math.min(range, Math.hypot(tx - ox, ty - oy) || range));
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    // Peanut figure curve: outbound curves slightly +normal, return curves slightly -normal
    const progLoop = t <= 0.5 ? (t * 2) : ((1 - t) * 2);
    const sideBend = Math.sin(t * Math.PI * 2) * 44;
    const fx = ox + Math.cos(ang) * dist * easeOutCubic(progLoop) + nx * sideBend;
    const fy = oy + Math.sin(ang) * dist * easeOutCubic(progLoop) + ny * sideBend;
    // Jade wind boomerang ribbon path
    drawFastGlowPath(ctx, c1, c2, 7.2, 2.4, () => {
      for (let s = 0; s <= 18; s++) {
        const st = Math.max(0, t - (1 - s / 18) * 0.32);
        const sp = st <= 0.5 ? (st * 2) : ((1 - st) * 2);
        const sb = Math.sin(st * Math.PI * 2) * 44;
        const px = ox + Math.cos(ang) * dist * easeOutCubic(sp) + nx * sb;
        const py = oy + Math.sin(ang) * dist * easeOutCubic(sp) + ny * sb;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    });
    // Spinning bamboo leaf fan PNG (respects directional orientation & left-flip!)
    const flyDir = t <= 0.5 ? ang : (ang + Math.PI);
    drawLot2Sprite(ctx, 'thanh_phong_quat_la', fx, fy, 118, 112, flyDir + Math.sin(t * Math.PI * 8) * 0.35, {
      alpha: 0.98 * (1 - beats.afterglow * 0.45),
      fallbackFn: (cCtx, w, h) => fallbackWindFan(cCtx, w, h, recipe.palette),
    });
  } else if (recipe.id === 'tp_s5_3d_bamboo_leaf_cone') {
    // Flat wind cyclone sweeping a wide cone carrying dozens of 3D-tumbling bamboo leaves!
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const rNow = Math.min(240, rad) * (0.45 + easeOutCubic(beats.body) * 0.55);
    const half = ((f.coneDeg || 110) * Math.PI / 180) * 0.5;
    for (let arc = 0; arc < 3; arc++) {
      const ar = rNow * (0.45 + arc * 0.26);
      drawFastGlowPath(ctx, arc === 1 ? c2 : c1, c3, 6.2 - arc, 2.0, () => {
        ctx.arc(0, 0, ar, -half * 0.92, half * 0.92);
      });
    }
    // 16 pseudo-3D flipping bamboo leaves tumbling across cone
    for (let k = 0; k < 16; k++) {
      const la = -half * 0.9 + ((k * 37 + 11) % 100) / 100 * (half * 1.8);
      const lr = rNow * (0.22 + ((k * 23 + beats.body * 78) % 82) / 100);
      const flipScaleY = 0.25 + Math.abs(Math.cos(beats.p * 12 + k * 1.3)) * 0.75;
      ctx.save();
      ctx.translate(Math.cos(la) * lr, Math.sin(la) * lr);
      ctx.rotate(la + beats.p * 5 + k);
      ctx.scale(1, flipScaleY);
      ctx.fillStyle = k % 3 === 0 ? c2 : (k % 2 === 0 ? c1 : c3);
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 4.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  } else if (recipe.id === 'tp_s6_3_petal_tornado_trio') {
    // 3 tall curved funnel tornadoes gliding along a 3-petal lotus rose curve around the battlefield!
    const maxR = Math.min(185, rad * 0.85);
    const theta = beats.p * Math.PI * 2.2;
    const funnels = [];
    for (let k = 0; k < 3; k++) {
      const a0 = theta + (k / 3) * Math.PI * 2;
      // 3-petal lotus curve: r(a) = maxR * (0.42 + 0.58 * |cos(1.5 * a)|)
      const petalR = maxR * (0.38 + 0.62 * Math.abs(Math.cos(1.5 * a0)));
      funnels.push({
        x: tx + Math.cos(a0) * petalR,
        y: ty + Math.sin(a0) * petalR * 0.74,
        idx: k,
      });
    }
    // Y-sort the 3 funnels for clean 3/4 depth stacking!
    funnels.sort((u, v) => u.y - v.y);
    for (const fn of funnels) {
      drawCurvedWindFunnel(ctx, fn.x, fn.y, 88 + (fn.idx === 0 ? 14 : 0), nowSec + fn.idx * 1.4, alphaFade, recipe.palette);
    }
  }

  ctx.restore();
  return true;
}

// ============================================================================
// PERSISTENT ENTITY RENDERERS FOR LOT 2 (ZONES, TRAPS, ORBITS, BOOMERANGS, TETHERS)
// ============================================================================
function drawFourTeslaOrbs(ctx, cx, cy, rad, spin, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const seed = Math.floor(spin * 6);
  const pts = [];
  for (let k = 0; k < 4; k++) {
    const tilt = (k % 2 === 0 ? 0.32 : -0.32);
    const a0 = spin + (k / 4) * Math.PI * 2;
    const lx = Math.cos(a0) * rad;
    const ly = Math.sin(a0) * rad * 0.48;
    const ox = cx + lx * Math.cos(tilt) - ly * Math.sin(tilt);
    const oy = cy + lx * Math.sin(tilt) + ly * Math.cos(tilt);
    pts.push([ox, oy]);
    stampFastGlow(ctx, ox, oy, 18, k % 2 === 0 ? c1 : c2, 0.72);
    ctx.fillStyle = c2;
    ctx.beginPath(); ctx.arc(ox, oy, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c3;
    ctx.beginPath(); ctx.arc(ox, oy, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  // Crackling static arcs linking adjacent shoulder orbs
  for (let k = 0; k < 4; k++) {
    const [x1, y1] = pts[k];
    const [x2, y2] = pts[(k + 1) % 4];
    drawFastGlowPath(ctx, c1, c3, 3.2, 1.2, () => {
      drawJitterLightningSegment(ctx, x1, y1, x2, y2, seed + k * 11, 7, 4);
    });
  }
  ctx.restore();
}

function drawOrganicSwampMiasma(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  // Layered organic billowing swamp mist puffs (ZERO rectangles, ZERO diamonds, ZERO Hanzi!)
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + now * (k % 2 === 0 ? 0.28 : -0.22);
    const dist = rad * (k === 0 ? 0.08 : (0.34 + (k % 3) * 0.16));
    const px = Math.cos(a) * dist;
    const py = Math.sin(a) * dist * 0.68;
    const pr = rad * (0.28 + (k % 3) * 0.08) * (0.92 + Math.sin(now * 3.5 + k) * 0.08);
    const g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    g.addColorStop(0, k % 2 === 0 ? `${c1}66` : `${c2}66`);
    g.addColorStop(0.65, k % 2 === 0 ? `${c2}38` : `${c3}44`);
    g.addColorStop(1, 'rgba(30,41,59,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.72, a * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  // Natural swelling & popping green swamp bubbles
  for (let b = 0; b < 6; b++) {
    const cycle = (now * 0.9 + b * 0.31) % 1;
    const ba = b * 1.15 + 0.4;
    const bx = Math.cos(ba) * rad * (0.25 + (b % 3) * 0.18);
    const by = Math.sin(ba) * rad * 0.56 * (0.25 + (b % 3) * 0.18) - cycle * 18;
    const br = 4 + cycle * 9;
    ctx.fillStyle = `${c1}55`;
    ctx.strokeStyle = b % 2 === 0 ? c1 : c2;
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ecfccb';
    ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, Math.max(1.5, br * 0.25), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawThreeSwampPitsVortex(ctx, cx, cy, rad, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  // 3 asymmetric boiling swamp pits
  const pits = [
    { x: cx - rad * 0.42, y: cy + rad * 0.18, rx: rad * 0.38, ry: rad * 0.24 },
    { x: cx + rad * 0.40, y: cy + rad * 0.12, rx: rad * 0.34, ry: rad * 0.22 },
    { x: cx + rad * 0.04, y: cy - rad * 0.28, rx: rad * 0.42, ry: rad * 0.26 },
  ];
  for (let i = 0; i < pits.length; i++) {
    const pt = pits[i];
    const pg = ctx.createRadialGradient(pt.x, pt.y, 6, pt.x, pt.y, pt.rx);
    pg.addColorStop(0, `${c1}aa`);
    pg.addColorStop(0.55, `${c2}aa`);
    pg.addColorStop(0.88, `${c3}cc`);
    pg.addColorStop(1, 'rgba(30,41,59,0)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.ellipse(pt.x, pt.y, pt.rx, pt.ry, (i - 1) * 0.22, 0, Math.PI * 2); ctx.fill();
    // Rising toxic smoke tentacle coiling up from each pit
    const sway = Math.sin(now * 5.5 + i * 2.1) * 18;
    drawFastGlowPath(ctx, i % 2 === 0 ? c2 : c1, c1, 7.0, 2.4, () => {
      ctx.moveTo(pt.x, pt.y);
      ctx.quadraticCurveTo(pt.x + sway, pt.y - 48, cx + Math.cos(now * 3.5 + i * 2.1) * rad * 0.36, cy - 84);
    });
  }
  // 3 swirling `van_doc_xa_anh.png` venomous serpents coiling high in the toxic vortex!
  for (let s = 0; s < 3; s++) {
    const sa = now * 3.2 + (s / 3) * Math.PI * 2;
    const sx = cx + Math.cos(sa) * rad * 0.56;
    const sy = cy - 26 + Math.sin(sa) * rad * 0.36;
    const tangent = Math.atan2(Math.cos(sa) * 0.64, -Math.sin(sa));
    drawLot2Sprite(ctx, 'van_doc_xa_anh', sx, sy, 128, 60, tangent, {
      alpha: 0.94,
      fallbackFn: (cCtx, w, h) => fallbackSerpent(cCtx, w, h, pal),
    });
  }
  ctx.restore();
}

function drawCurvedWindFunnel(ctx, x, y, height, now, alpha, pal) {
  const [c1, c2, c3] = pal;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const sway = Math.sin(now * 6) * 14;
  // Soft emerald-white core column
  stampFastGlow(ctx, x, y - height * 0.35, 36, c1, 0.38);
  // 6 stacked swirling elliptical funnel rings narrowing toward base (true tall curved tornado!)
  for (let r = 0; r < 6; r++) {
    const t = r / 5;
    const rx = 12 + t * 34;
    const ry = 5 + t * 12;
    const fx = x + Math.sin(t * Math.PI + now * 5) * (8 + t * 10) + sway * t;
    const fy = y - t * height;
    const spin = now * 10 + r * 1.1;
    drawFastGlowPath(ctx, r % 2 === 0 ? c1 : c3, c2, 5.2 - t * 1.2, 1.8, () => {
      ctx.ellipse(fx, fy, rx, ry, 0, spin, spin + Math.PI * 1.45);
    });
  }
  // Orbiting bamboo leaves whipped around funnel top
  for (let l = 0; l < 3; l++) {
    const la = now * 7 + (l / 3) * Math.PI * 2;
    const lx = x + sway * 0.7 + Math.cos(la) * 38;
    const ly = y - height * (0.45 + l * 0.22) + Math.sin(la) * 12;
    ctx.fillStyle = l % 2 === 0 ? c2 : c1;
    ctx.beginPath(); ctx.ellipse(lx, ly, 7, 2.8, la, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawLot2PersistentEntity(ctx, entity, kind, now) {
  if (!entity || !entity.vfxRecipeId) return false;
  const recipe = getLot2VfxRecipe(entity.vfxRecipeId);
  if (!recipe) return false;
  const fade = Math.min(1, (entity.life || 1) / Math.min(0.6, entity.maxLife || 1));

  if (kind === 'zone') {
    if (recipe.id === 'tc_s6_ink_pond_twin_fish') {
      const r = entity.r || 190;
      ctx.save();
      ctx.translate(entity.x, entity.y);
      ctx.globalAlpha = 0.88 * fade;
      ctx.save();
      ctx.scale(1, 0.76);
      const pg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      pg.addColorStop(0, 'rgba(14,165,233,0.30)');
      pg.addColorStop(0.55, 'rgba(15,23,42,0.52)');
      pg.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.restore();
      drawLot2Sprite(ctx, 'thai_cuc_ca_am_duong', entity.x, entity.y - 6, Math.min(220, r * 1.15), Math.min(220, r * 1.15), now * 1.4, {
        alpha: 0.92 * fade,
        fallbackFn: (cCtx, w, h) => fallbackTwinKoi(cCtx, w, h, recipe.palette),
      });
      return true;
    }
    if (recipe.id === 'hb_s5_snow_funnel_frost_zone') {
      const [c1, c2, c3] = recipe.palette;
      const r = entity.r || 175;
      ctx.save();
      ctx.translate(entity.x, entity.y);
      ctx.globalAlpha = 0.88 * fade;
      for (let ring = 0; ring < 3; ring++) {
        ctx.save();
        ctx.translate(0, -ring * 12);
        ctx.scale(1, 0.48);
        drawFastGlowPath(ctx, ring === 1 ? c3 : c1, c2, 4.8, 1.8, () => {
          ctx.arc(0, 0, r * (0.35 + ring * 0.28), now * 4.5 + ring * 2, now * 4.5 + ring * 2 + Math.PI * 1.4);
        });
        ctx.restore();
      }
      for (let k = 0; k < 5; k++) {
        const fa = (k / 5) * Math.PI * 2 + now * 1.2;
        drawSnowflakeCrystal(ctx, Math.cos(fa) * r * 0.58, Math.sin(fa) * r * 0.38 - 10, 13, fa, c3, c1);
      }
      ctx.restore();
      return true;
    }
    if (recipe.id === 'vd_s2_organic_swamp_miasma') {
      drawOrganicSwampMiasma(ctx, entity.x, entity.y, entity.r || 165, now, 0.90 * fade, recipe.palette);
      return true;
    }
    if (recipe.id === 'vd_s6_3_swamp_pits_serpent_vortex') {
      drawThreeSwampPitsVortex(ctx, entity.x, entity.y, entity.r || 195, now, 0.92 * fade, recipe.palette);
      return true;
    }
  }

  if (kind === 'trap' && recipe.id === 'hb_s2_backstep_snowflake_trap') {
    const r = Math.min(44, (entity.triggerR || 75) * 0.55) * (0.92 + Math.sin(now * 6) * 0.08);
    stampFastGlow(ctx, entity.x, entity.y, r * 1.25, recipe.palette[1], 0.42 * fade);
    drawSnowflakeCrystal(ctx, entity.x, entity.y, r, now * 0.8, recipe.palette[2], recipe.palette[0]);
    return true;
  }

  if (kind === 'orbit' && recipe.id === 'ct_s4_4_tesla_orb_retaliate') {
    drawFourTeslaOrbs(ctx, entity.x, entity.y - 10, entity.r || 48, now * 5.2, 0.96, recipe.palette);
    return true;
  }

  if (kind === 'boomerang' && recipe.id === 'tp_s4_bamboo_fan_boomerang') {
    const [c1, c2] = recipe.palette;
    if (Array.isArray(entity.trail) && entity.trail.length >= 2) {
      drawFastGlowPath(ctx, c1, c2, 8, 2.8, () => {
        ctx.moveTo(entity.trail[0].x, entity.trail[0].y);
        for (let k = 1; k < entity.trail.length; k++) ctx.lineTo(entity.trail[k].x, entity.trail[k].y);
      });
    }
    const flyAngle = entity.returning ? (entity.angle + Math.PI) : (entity.angle || 0);
    drawLot2Sprite(ctx, 'thanh_phong_quat_la', entity.x, entity.y, 96, 92, flyAngle, {
      alpha: 0.96,
      fallbackFn: (cCtx, w, h) => fallbackWindFan(cCtx, w, h, recipe.palette),
    });
    return true;
  }

  if (kind === 'tether' && recipe.id === 'hs_s3_2_barbed_drain_chains') {
    const tx = entity.target ? entity.target.x : entity.tx;
    const ty = entity.target ? entity.target.y : entity.ty;
    drawBarbedDrainChains(ctx, entity.originX ?? entity.x ?? 0, (entity.originY ?? entity.y ?? 0) - 6, tx, ty - 6, now, 0.96 * fade, recipe.palette);
    return true;
  }

  return false;
}
