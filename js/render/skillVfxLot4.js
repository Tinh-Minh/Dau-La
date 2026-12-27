// ============================================================================
// LOT 4 BESPOKE SKILL VFX RENDERER — 5 FINAL CLASSES × 6 SKILLS = 30 RECIPES
// Classes: longtoc, thienco, cothuvien, hondon, duocvuong
// Performance & Quality Rules:
//  - ZERO GPU blur calls (uses cached radial glows + crisp layered paths)
//  - ZERO fillText / Hanzi glyphs / boxed banners
//  - Self-managed PNG cache & early preload for assets/sprites/vfx/lot4/*.png
//  - Mandatory horizontal-left vertical flip (ctx.scale(1, -1) after rotate)
//    for right-facing PNGs: long_toc_chan_long, thien_co_la_ban, duoc_vuong_ho_lo
//  - Full 4-beat progression: anticipation (0..0.16) -> body (0.16..0.68)
//    -> impact (0.68..0.88) -> afterglow (0.88..1.00)
// ============================================================================

import { stampFastGlow, acquireFxObject } from './vfxPool.js';

export const LOT4_CLASS_IDS = ['longtoc', 'thienco', 'cothuvien', 'hondon', 'duocvuong'];

export const LOT4_SPRITE_PATHS = {
  long_toc_chan_long: 'assets/sprites/vfx/lot4/long_toc_chan_long.png',
  thien_co_la_ban: 'assets/sprites/vfx/lot4/thien_co_la_ban.png',
  thien_co_ban_co: 'assets/sprites/vfx/lot4/thien_co_ban_co.png',
  co_thu_cuon_sach: 'assets/sprites/vfx/lot4/co_thu_cuon_sach.png',
  hon_don_dong_ho_cat: 'assets/sprites/vfx/lot4/hon_don_dong_ho_cat.png',
  duoc_vuong_ho_lo: 'assets/sprites/vfx/lot4/duoc_vuong_ho_lo.png',
  duoc_vuong_dan_lu: 'assets/sprites/vfx/lot4/duoc_vuong_dan_lu.png',
};

// Right-facing PNGs (+X default) that MUST flip vertically when aiming left (|angle| > PI/2)
export const LOT4_RIGHT_FACING_PNGS = new Set([
  'long_toc_chan_long',
  'thien_co_la_ban',
  'duoc_vuong_ho_lo',
]);

const _imgCache = new Map(); // key -> { status: 'loading'|'ready'|'failed', img }
let _preloadedLot4 = false;

export function getLot4Sprite(key) {
  const path = LOT4_SPRITE_PATHS[key];
  if (!path) return null;
  let entry = _imgCache.get(key);
  if (entry) return entry.status === 'ready' ? entry.img : null;
  if (typeof Image === 'undefined') {
    _imgCache.set(key, { status: 'failed', img: null });
    return null;
  }
  const img = new Image();
  entry = { status: 'loading', img };
  _imgCache.set(key, entry);
  img.onload = () => { entry.status = (img.naturalWidth > 0) ? 'ready' : 'failed'; };
  img.onerror = () => { entry.status = 'failed'; };
  img.src = path;
  return null;
}

export function preloadLot4VfxForClass(classId) {
  if (_preloadedLot4 || !LOT4_CLASS_IDS.includes(classId)) return;
  _preloadedLot4 = true;
  for (const key of Object.keys(LOT4_SPRITE_PATHS)) getLot4Sprite(key);
}

export function getLot4SpriteStatus() {
  const out = {};
  for (const key of Object.keys(LOT4_SPRITE_PATHS)) {
    const e = _imgCache.get(key);
    out[key] = e ? e.status : 'idle';
  }
  return out;
}

// ============================================================================
// 30 UNIQUE LOT 4 RECIPES (ZERO duplicate geometry|motionCurve|impactType across all 138 skills!)
// ============================================================================
export const LOT4_VFX_RECIPES = {
  // 18. LONG TỘC HUYẾT MẠCH
  lt_s1_4claw_gold_scales: { classId: 'longtoc', slot: 1, geometry: 'four_parallel_gold_dragon_claws', motionCurve: 'diagonal_rake_scale_shower', impactType: 'gold_scale_shatter', duration: 0.44 },
  lt_s2_hex_dragon_scale_armor: { classId: 'longtoc', slot: 2, geometry: 'interlocking_hex_gold_scale_plates', motionCurve: 'shoulder_to_chest_tile_lock', impactType: 'golden_aegis_shimmer', duration: 0.62 },
  lt_s3_220deg_tail_sweep: { classId: 'longtoc', slot: 3, geometry: 'scaled_dragon_tail_220deg_whip', motionCurve: 'low_ground_360_spin_sweep', impactType: 'dust_cyclone_knockback', duration: 0.50 },
  lt_s4_cone_dragon_breath: { classId: 'longtoc', slot: 4, geometry: 'white_core_fire_bolt_breath_cone', motionCurve: 'pulsing_volcanic_cone_stream', impactType: 'ember_arc_scorch', duration: 0.66 },
  lt_s5_subsurface_dragon_breach: { classId: 'longtoc', slot: 5, geometry: 'water_ripple_subsurface_dragon_jaw', motionCurve: 'ground_crack_surge_vertical_breach', impactType: 'hydro_stone_eruption', duration: 0.72, sprite: 'long_toc_chan_long' },
  lt_s6_oriental_dragon_spiral_dive: { classId: 'longtoc', slot: 6, geometry: 'three_bend_oriental_dragon_plunge', motionCurve: 'caster_ascent_spiral_dive_lane', impactType: 'golden_scale_tempest', duration: 0.92, sprite: 'long_toc_chan_long' },

  // 19. THIÊN CƠ CÁC
  tcc_s1_compass_needle_rebound: { classId: 'thienco', slot: 1, geometry: 'bronze_compass_crimson_needle_line', motionCurve: 'outbound_pierce_snap_rebound', impactType: 'jade_bearing_ricochet', duration: 0.56, sprite: 'thien_co_la_ban' },
  tcc_s2_3flag_tactical_prism: { classId: 'thienco', slot: 2, geometry: 'three_tilted_flags_prism_triangle', motionCurve: 'triangular_stake_membrane_tension', impactType: 'emerald_haste_field', duration: 0.60 },
  tcc_s3_aperture_shutter_seal: { classId: 'thienco', slot: 3, geometry: 'bronze_camera_aperture_iris_blades', motionCurve: 'expand_rotate_shutter_snap_close', impactType: 'shield_crackle_debuff', duration: 0.54 },
  tcc_s4_2bounce_brass_mine: { classId: 'thienco', slot: 4, geometry: 'grooved_brass_orb_six_star_shards', motionCurve: 'double_grass_hop_hex_detonate', impactType: 'six_ray_emerald_burst', duration: 0.66 },
  tcc_s5_twin_stake_wire_clamp: { classId: 'thienco', slot: 5, geometry: 'twin_glowing_stakes_jade_shear_wire', motionCurve: 'inward_pincer_cord_scissoring', impactType: 'center_clamp_spark', duration: 0.58 },
  tcc_s6_chessboard_chariot_cannon: { classId: 'thienco', slot: 6, geometry: 'luminous_chessboard_three_sliding_discs', motionCurve: 'orthogonal_grid_chariot_cannon_rush', impactType: 'tactical_checkmate_nova', duration: 0.96, sprite: 'thien_co_ban_co' },

  // 20. CỔ THƯ VIỆN
  ctv_s1_brush_stroke_ink_dot: { classId: 'cothuvien', slot: 1, geometry: 'horizontal_sumi_brushstroke_ink_drop', motionCurve: 'air_calligraphy_flick_period_splat', impactType: 'ink_droplet_mark', duration: 0.46 },
  ctv_s2_bamboo_scroll_pages_block: { classId: 'cothuvien', slot: 2, geometry: 'curved_bamboo_scroll_flipping_pages', motionCurve: 'chest_arc_unfurl_page_deflect', impactType: 'parchment_mp_glint', duration: 0.64, sprite: 'co_thu_cuon_sach' },
  ctv_s3_vermilion_square_seal: { classId: 'cothuvien', slot: 3, geometry: 'vermilion_geometric_chop_stamp', motionCurve: 'overhead_stamp_press_recoil', impactType: 'crimson_silence_imprint', duration: 0.56 },
  ctv_s4_fan_6_razor_pages: { classId: 'cothuvien', slot: 4, geometry: 'seven_spinning_razor_parchment_sheets', motionCurve: 'horizontal_fan_slice_curl_drift', impactType: 'paper_edge_shear', duration: 0.56 },
  ctv_s5_calligraphy_ribbon_regen: { classId: 'cothuvien', slot: 5, geometry: 'cursive_ink_gold_ribbon_eddies', motionCurve: 'underfoot_figure_loop_meditation', impactType: 'scholar_mana_ripple', duration: 0.62 },
  ctv_s6_4scroll_waterfall_stamp: { classId: 'cothuvien', slot: 6, geometry: 'four_tall_scroll_ink_crimson_waterfall', motionCurve: 'screen_unfurl_cascade_final_chop', impactType: 'grand_vermilion_silence_slam', duration: 0.94, sprite: 'co_thu_cuon_sach' },

  // 21. HỖN ĐỘN CỔ PHÁI
  hd_s1_glass_shard_space_snap: { classId: 'hondon', slot: 1, geometry: 'cracked_triangle_space_glass_shard', motionCurve: 'midair_cleave_fracture_implosion', impactType: 'purple_gold_shard_snap', duration: 0.46 },
  hd_s2_vertical_void_rift_absorb: { classId: 'hondon', slot: 2, geometry: 'vertical_obsidian_void_tear_lens', motionCurve: 'inward_light_warp_counter_exhale', impactType: 'grey_violet_dust_rebound', duration: 0.60 },
  hd_s3_offcenter_void_pulse_punch: { classId: 'hondon', slot: 3, geometry: 'eccentric_dual_air_distortion_rings', motionCurve: 'compressed_fist_offaxis_shockwave', impactType: 'gold_black_crack_jolt', duration: 0.50 },
  hd_s4_reverse_hourglass_field: { classId: 'hondon', slot: 4, geometry: 'levitating_spatial_hourglass_upward_sand', motionCurve: 'anti_gravity_violet_sand_ascent', impactType: 'temporal_dilation_drift', duration: 0.68, sprite: 'hon_don_dong_ho_cat' },
  hd_s5_3_shadow_gold_tendrils: { classId: 'hondon', slot: 5, geometry: 'three_gold_rimmed_shadow_whip_tendrils', motionCurve: 'rear_shadow_erupt_tri_angle_lash', impactType: 'triple_void_snare', duration: 0.58 },
  hd_s6_singularity_compress_double_nova: { classId: 'hondon', slot: 6, geometry: 'black_singularity_dual_opposite_shells', motionCurve: 'compress_inward_04s_shatter_twin_wave', impactType: 'chaos_genesis_double_nova', duration: 0.96 },

  // 22. DƯỢC VƯƠNG CỐC
  dv_s1_herb_mist_dual_fan: { classId: 'duocvuong', slot: 1, geometry: 'emerald_herb_leaf_pollen_mist_fan', motionCurve: 'gentle_breeze_dual_cone_scatter', impactType: 'soothing_dew_haze', duration: 0.50 },
  dv_s2_jade_gourd_stream_heal: { classId: 'duocvuong', slot: 2, geometry: 'tilted_porcelain_gourd_sinuous_spring', motionCurve: 'gourd_tilt_arc_stream_to_ally', impactType: 'jade_bubble_vitality_bloom', duration: 0.68, sprite: 'duoc_vuong_ho_lo' },
  dv_s3_8petal_lotus_cleanse: { classId: 'duocvuong', slot: 3, geometry: 'eight_petal_pink_lotus_white_spiral', motionCurve: 'underfoot_bloom_upward_mist_purge', impactType: 'purity_mote_dissolve', duration: 0.64 },
  dv_s4_tripod_furnace_warmth: { classId: 'duocvuong', slot: 4, geometry: 'three_legged_jade_furnace_warm_clouds', motionCurve: 'hearth_plume_soft_gold_emerald_glow', impactType: 'restorative_hearth_pulse', duration: 0.72, sprite: 'duoc_vuong_dan_lu' },
  dv_s5_drifting_lotus_petals: { classId: 'duocvuong', slot: 5, geometry: 'pink_white_lotus_petal_wind_flock', motionCurve: 'sinusoidal_breeze_lateral_twirl', impactType: 'blossom_soothe_gust', duration: 0.58 },
  dv_s6_immortal_pill_3halo_rain: { classId: 'duocvuong', slot: 6, geometry: 'jade_elixir_pill_three_petal_halos', motionCurve: 'aloft_triple_halo_spin_dewdrop_rain', impactType: 'immortal_emerald_downpour', duration: 0.96 },
};

export function isLot4VfxRecipe(id) {
  return Boolean(id && Object.prototype.hasOwnProperty.call(LOT4_VFX_RECIPES, id));
}

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function easeOut(t) { const x = clamp01(t); return 1 - (1 - x) * (1 - x); }
function easeInOut(t) { const x = clamp01(t); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }

// Draw sprite with MANDATORY left-facing vertical flip for right-facing PNGs!
function drawLot4OrientedPng(ctx, key, x, y, w, h, angle, alpha = 1) {
  const img = getLot4Sprite(key);
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(x, y);
  if (angle) {
    ctx.rotate(angle);
    if (LOT4_RIGHT_FACING_PNGS.has(key) && Math.abs(angle) > Math.PI / 2) {
      ctx.scale(1, -1);
    }
  }
  if (img) {
    ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
    return true;
  }
  // Crisp Canvas 2D fallback of matching silhouette when PNG hasn't finished loading
  if (key === 'long_toc_chan_long') {
    ctx.strokeStyle = '#eab308'; ctx.lineWidth = Math.max(8, h * 0.24); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w * 0.42, 0); ctx.bezierCurveTo(-w * 0.14, -h * 0.4, w * 0.14, h * 0.4, w * 0.36, 0); ctx.stroke();
    ctx.fillStyle = '#ea580c'; ctx.beginPath(); ctx.arc(w * 0.38, 0, h * 0.24, 0, Math.PI * 2); ctx.fill();
  } else if (key === 'thien_co_la_ban') {
    ctx.fillStyle = '#d97706'; ctx.strokeStyle = '#10b981'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, w * 0.44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(w * 0.48, 0); ctx.lineTo(0, -h * 0.12); ctx.lineTo(0, h * 0.12); ctx.closePath(); ctx.fill();
  } else if (key === 'thien_co_ban_co') {
    ctx.fillStyle = 'rgba(15,23,42,0.72)'; ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3;
    ctx.fillRect(-w * 0.45, -h * 0.45, w * 0.9, h * 0.9); ctx.strokeRect(-w * 0.45, -h * 0.45, w * 0.9, h * 0.9);
  } else if (key === 'co_thu_cuon_sach') {
    ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 3;
    ctx.fillRect(-w * 0.34, -h * 0.42, w * 0.68, h * 0.84); ctx.strokeRect(-w * 0.34, -h * 0.42, w * 0.68, h * 0.84);
  } else if (key === 'hon_don_dong_ho_cat') {
    ctx.fillStyle = '#9333ea'; ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-w * 0.3, -h * 0.42); ctx.lineTo(w * 0.3, -h * 0.42); ctx.lineTo(-w * 0.3, h * 0.42); ctx.lineTo(w * 0.3, h * 0.42); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (key === 'duoc_vuong_ho_lo') {
    ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(-w * 0.16, 0, h * 0.36, 0, Math.PI * 2); ctx.arc(w * 0.14, 0, h * 0.24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (key === 'duoc_vuong_dan_lu') {
    ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, 4, w * 0.36, h * 0.28, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fb7185'; ctx.beginPath(); ctx.arc(0, 4, w * 0.12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  return false;
}

// ============================================================================
// SPAWN ENTRYPOINT (Identical on Local Caster & Remote Viewer — ZERO damage!)
// ============================================================================
export function spawnLot4SkillVfx(G, ev, { isRemote = false } = {}) {
  const recipeId = ev?.vfxRecipeId;
  const rec = LOT4_VFX_RECIPES[recipeId];
  if (!rec || !G || !Array.isArray(G.FX)) return false;
  preloadLot4VfxForClass(rec.classId);

  const ox = Number(ev.originX) || 0;
  const oy = Number(ev.originY) || 0;
  const tx = Number(ev.targetX) || ox;
  const ty = Number(ev.targetY) || oy;
  const ang = Number(ev.aimAngle ?? ev.angle) || 0;
  const range = Math.max(90, Number(ev.range) || 240);
  const rad = Math.max(48, Number(ev.radius) || 150);
  const dur = rec.duration || 0.6;

  G.FX.push(acquireFxObject({
    k: 'moba_vfx',
    mobaKind: 'lot4_recipe',
    vfxRecipeId: recipeId,
    x: ox,
    y: oy,
    x2: tx,
    y2: ty,
    angle: ang,
    range,
    r: rad,
    w: Number(ev.width) || 64,
    coneDeg: Number(ev.coneAngle ?? ev.coneDeg) || 120,
    c: ev.elemColor || '#eab308',
    c2: ev.elemColor2 || '#ffffff',
    life: dur,
    m: dur,
    _pooled: true,
  }));

  // Spawn visual-only persistent entities on Remote viewer so zones/traps/chessboard match 100%
  if (isRemote) {
    if (recipeId === 'tcc_s2_3flag_tactical_prism' || recipeId === 'ctv_s5_calligraphy_ribbon_regen' || recipeId === 'hd_s4_reverse_hourglass_field' || recipeId === 'dv_s4_tripod_furnace_warmth' || recipeId === 'tcc_s6_chessboard_chariot_cannon') {
      if (!Array.isArray(G.groundZones)) G.groundZones = [];
      if (G.groundZones.length >= 6) G.groundZones.shift();
      const lifeSec = Math.max(3.5, Math.min(8, (Number(ev.durationMs) || 5000) / 1000));
      G.groundZones.push({
        castId: ev.castId, x: tx, y: ty, originX: ox, originY: oy, angle: ang, r: rad,
        vfxRecipeId: recipeId, color: ev.elemColor, color2: ev.elemColor2,
        life: lifeSec, maxLife: lifeSec, visualOnly: true,
      });
    } else if (recipeId === 'tcc_s4_2bounce_brass_mine') {
      if (!Array.isArray(G.traps)) G.traps = [];
      if (G.traps.length >= 8) G.traps.shift();
      G.traps.push({
        castId: ev.castId, x: tx, y: ty, vfxRecipeId: recipeId,
        triggerR: 70, aoeR: 130, life: 6, maxLife: 6, visualOnly: true,
      });
    }
  }
  return true;
}

// ============================================================================
// MAIN 30-RECIPE 4-BEAT DRAW DISPATCHER (ZERO blur, ZERO fillText!)
// ============================================================================
export function drawLot4SkillFx(ctx, f, prog, a) {
  const id = f?.vfxRecipeId;
  if (!id || !LOT4_VFX_RECIPES[id]) return false;

  const p = clamp01(prog);
  const fade = p < 0.14 ? (p / 0.14) : (p > 0.84 ? Math.max(0, (1 - p) / 0.16) : 1);
  const alpha = clamp01(a) * fade;
  const ox = f.x || 0, oy = f.y || 0;
  const tx = f.x2 ?? ox, ty = f.y2 ?? oy;
  const ang = f.angle || 0;
  const range = f.range || 240;
  const rad = f.r || 150;

  ctx.save();
  ctx.globalAlpha = alpha;

  // ==========================================================================
  // 18. LONG TỘC HUYẾT MẠCH (#eab308 / #ea580c / #0284c7)
  // ==========================================================================
  if (id === 'lt_s1_4claw_gold_scales') {
    // 4 parallel curved golden dragon claw slashes + sparkling falling dragon scales
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const reach = Math.min(200, Math.max(120, range));
    const slashT = easeOut(clamp01((p - 0.10) / 0.56));
    stampFastGlow(ctx, reach * 0.55, 0, reach * 0.65, '#eab308', 0.42 * alpha);
    for (let c = 0; c < 4; c++) {
      const offY = (c - 1.5) * 26;
      const startA = -0.82 + c * 0.05;
      const curA = startA + 1.64 * slashT;
      const rArc = reach * (0.76 + (c % 2) * 0.12);
      ctx.strokeStyle = '#ea580c'; ctx.lineWidth = (9.5 - Math.abs(c - 1.5) * 1.4) * (1 - p * 0.35); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(-reach * 0.12, offY, rArc, startA, curA); ctx.stroke();
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = (4.2 - Math.abs(c - 1.5) * 0.6) * (1 - p * 0.35);
      ctx.beginPath(); ctx.arc(-reach * 0.12, offY, rArc, startA, curA); ctx.stroke();
    }
    // Falling glittering hexagonal golden dragon scales
    for (let s = 0; s < 10; s++) {
      const sp = clamp01((p - 0.16 - s * 0.03) / 0.72);
      if (sp <= 0) continue;
      const sx = reach * (0.28 + (s % 5) * 0.15) + sp * 22;
      const sy = ((s % 4) - 1.5) * 34 + sp * sp * 38;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(sp * 3.2 + s);
      ctx.fillStyle = s % 3 === 0 ? '#fef9c3' : '#eab308';
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 0); ctx.lineTo(0, 7); ctx.lineTo(-6, 0); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
    }
  } else if (id === 'lt_s2_hex_dragon_scale_armor') {
    // Interlocking hexagonal gold dragon scales closing like metallic roof tiles shoulder -> chest
    ctx.translate(ox, oy - 6);
    const lockT = easeOut(clamp01((p - 0.08) / 0.50));
    stampFastGlow(ctx, 0, 0, 68, '#eab308', 0.45 * alpha);
    const rows = [
      { y: -28, xs: [-22, 0, 22] },
      { y: -12, xs: [-30, -10, 10, 30] },
      { y: 5, xs: [-22, 0, 22] },
      { y: 20, xs: [-11, 11] },
    ];
    let idx = 0;
    for (const row of rows) {
      for (const rx of row.xs) {
        const delay = idx * 0.035;
        idx++;
        const st = easeOut(clamp01((lockT - delay) / 0.48));
        const px = rx * (1.45 - st * 0.45);
        const py = row.y - (1 - st) * 16;
        ctx.save(); ctx.translate(px, py);
        ctx.fillStyle = (idx % 2 === 0) ? '#facc15' : '#ea580c';
        ctx.strokeStyle = '#451a03'; ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ka = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const kx = Math.cos(ka) * 11.5, ky = Math.sin(ka) * 10;
          if (k === 0) ctx.moveTo(kx, ky); else ctx.lineTo(kx, ky);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(0, -6); ctx.lineTo(6, -3); ctx.stroke();
        ctx.restore();
      }
    }
    // Outer azure-gold tenacity ring glint on impact beat
    if (p > 0.55) {
      const rt = (p - 0.55) / 0.45;
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3 * (1 - rt);
      ctx.beginPath(); ctx.arc(0, 0, 36 + rt * 26, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (id === 'lt_s3_220deg_tail_sweep') {
    // 220° low-sweeping scaly dragon tail whipping around caster + ground dust cyclone
    ctx.translate(ox, oy + 6);
    const sweepRad = (220 * Math.PI) / 180;
    const startA = ang - sweepRad * 0.5;
    const headA = startA + sweepRad * easeOut(clamp01((p - 0.10) / 0.62));
    const tailLen = Math.max(125, rad);
    // Low swirling dust ribbon band
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.34)'; ctx.lineWidth = 34 * (1 - p * 0.4);
    ctx.beginPath(); ctx.arc(0, 0, tailLen * 0.78, startA, headA); ctx.stroke();
    // Segmented scaly golden-orange dragon tail sweeping at headA
    for (let seg = 0; seg < 10; seg++) {
      const fSeg = seg / 9;
      const sa = headA - fSeg * 0.85;
      const sr = tailLen * (0.35 + fSeg * 0.62);
      const sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr * 0.82;
      const sw = (1 - fSeg * 0.55) * 16;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(sa + Math.PI * 0.5);
      ctx.fillStyle = seg % 2 === 0 ? '#eab308' : '#ea580c';
      ctx.strokeStyle = '#451a03'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(0, 0, sw, sw * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Dust puffs kicked up along outer sweep edge
    for (let d = 0; d < 7; d++) {
      const da = startA + (headA - startA) * (d / 6);
      const dr = tailLen * (0.86 + p * 0.18);
      ctx.fillStyle = d % 2 === 0 ? '#fef3c7' : '#fb923c';
      ctx.globalAlpha = alpha * 0.62;
      ctx.beginPath(); ctx.arc(Math.cos(da) * dr, Math.sin(da) * dr * 0.82, 8 + (d % 3) * 4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (id === 'lt_s4_cone_dragon_breath') {
    // Dense fire-azure-gold cone dragon breath with bright white core pulsing outward
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const len = Math.max(190, range) * easeOut(clamp01((p - 0.08) / 0.45));
    const halfCone = 0.52;
    const pulse = 0.92 + Math.sin(p * 26) * 0.09;
    // Outer orange-gold breath cone
    const bg = ctx.createRadialGradient(14, 0, 12, 14, 0, len);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(0.28, '#fef08a');
    bg.addColorStop(0.62, '#ea580c');
    bg.addColorStop(0.88, '#0284c7');
    bg.addColorStop(1, 'rgba(2, 132, 199, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.arc(14, 0, len * pulse, -halfCone, halfCone); ctx.closePath(); ctx.fill();
    // Inner white-hot plasma flame tongue
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.arc(18, 0, len * 0.64 * pulse, -halfCone * 0.42, halfCone * 0.42); ctx.closePath(); ctx.fill();
    // Crackling azure dragon lightning arcs inside breath stream
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3.2;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath(); ctx.moveTo(22, 0);
      for (let s = 1; s <= 5; s++) {
        const frac = s / 5;
        const bx = 22 + len * frac * 0.92;
        const by = k * len * frac * 0.32 + Math.sin(p * 30 + s * 4 + k) * 10;
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  } else if (id === 'lt_s5_subsurface_dragon_breach') {
    // Water ripples + cracked earth racing toward (tx,ty), then long_toc_chan_long.png breaching upward & diving!
    const surgeT = easeOut(clamp01(p / 0.36));
    const curX = ox + (tx - ox) * surgeT;
    const curY = oy + (ty - oy) * surgeT;
    // Subsurface hydro-crack trail from caster to target
    ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(curX, curY); ctx.stroke();
    ctx.strokeStyle = '#eab308'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(curX, curY); ctx.stroke();
    for (let w = 0; w < 3; w++) {
      const wf = clamp01(surgeT - w * 0.22);
      const wx = ox + (tx - ox) * wf, wy = oy + (ty - oy) * wf;
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.ellipse(wx, wy, 28 + w * 12, 13 + w * 5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // Dragon head breaching vertically upward at (tx, ty) then submerging!
    if (p >= 0.26) {
      const bp = clamp01((p - 0.26) / 0.68);
      const arch = Math.sin(bp * Math.PI);
      stampFastGlow(ctx, tx, ty, rad * 0.85, '#0284c7', 0.46 * alpha);
      // Ground water splash ring
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(tx, ty + 8, 42 + bp * 54, 18 + bp * 22, 0, 0, Math.PI * 2); ctx.stroke();
      // Draw Oriental Dragon breaching upward-arc toward aim direction
      const breachAng = -Math.PI * 0.42 + bp * 0.84;
      drawLot4OrientedPng(ctx, 'long_toc_chan_long', tx, ty - arch * 88, 190, 98, breachAng, alpha);
    }
  } else if (id === 'lt_s6_oriental_dragon_spiral_dive') {
    // long_toc_chan_long.png spiraling upward from caster then plunging along aim line raining gold scales!
    const endX = ox + Math.cos(ang) * range;
    const endY = oy + Math.sin(ang) * range;
    const travelT = easeInOut(clamp01((p - 0.12) / 0.72));
    const spiralOff = Math.sin(travelT * Math.PI * 3.0) * (36 * (1 - travelT * 0.4));
    const liftY = -Math.sin(travelT * Math.PI) * 54;
    const perpX = -Math.sin(ang), perpY = Math.cos(ang);
    const dx = ox + (endX - ox) * travelT + perpX * spiralOff;
    const dy = oy + (endY - oy) * travelT + perpY * spiralOff + liftY;
    // Golden-azure wake corridor along dive path
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.45)'; ctx.lineWidth = 34 * (1 - p * 0.35); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(dx, dy); ctx.stroke();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(dx, dy); ctx.stroke();
    stampFastGlow(ctx, dx, dy, 105, '#ea580c', 0.55 * alpha);
    // Draw Oriental Dragon PNG strictly oriented along `ang` (flips cleanly on LEFT!)
    drawLot4OrientedPng(ctx, 'long_toc_chan_long', dx, dy, 250, 128, ang, alpha);
    // Raining golden scales along wake
    for (let s = 0; s < 14; s++) {
      const sf = (s / 13) * travelT;
      const sx = ox + (endX - ox) * sf + Math.sin(s * 2.1 + p * 8) * 34;
      const sy = oy + (endY - oy) * sf + Math.cos(s * 1.9) * 24 + p * 22;
      ctx.fillStyle = s % 3 === 0 ? '#38bdf8' : '#fde047';
      ctx.beginPath(); ctx.moveTo(sx, sy - 6); ctx.lineTo(sx + 5, sy); ctx.lineTo(sx, sy + 6); ctx.lineTo(sx - 5, sy); ctx.closePath(); ctx.fill();
    }

  // ==========================================================================
  // 19. THIÊN CƠ CÁC (#d97706 / #10b981 / #e2e8f0)
  // ==========================================================================
  } else if (id === 'tcc_s1_compass_needle_rebound') {
    // Open thien_co_la_ban.png at caster, shoot crimson needle outbound then snap rebound back to hand!
    const endX = ox + Math.cos(ang) * range;
    const endY = oy + Math.sin(ang) * range;
    const outBack = p < 0.52 ? easeOut(p / 0.52) : (1 - easeInOut((p - 0.52) / 0.48));
    const nx = ox + (endX - ox) * outBack;
    const ny = oy + (endY - oy) * outBack;
    // Calibrated emerald sightline ticks
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.setLineDash([]);
    // Rotating mechanical compass PNG at caster hand oriented along `ang` (flips cleanly on LEFT!)
    drawLot4OrientedPng(ctx, 'thien_co_la_ban', ox + Math.cos(ang) * 26, oy + Math.sin(ang) * 26, 86, 86, ang, alpha);
    // Razor crimson-gold needle flying out & rebounding back
    ctx.save(); ctx.translate(nx, ny); ctx.rotate(p < 0.52 ? ang : ang + Math.PI);
    stampFastGlow(ctx, 0, 0, 34, '#10b981', 0.52 * alpha);
    ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(36, 0); ctx.lineTo(-18, -10); ctx.lineTo(-10, 0); ctx.lineTo(-18, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // Rebound diamond ping at max range
    if (p > 0.42 && p < 0.72) {
      const rp = (p - 0.42) / 0.30;
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3.2 * (1 - rp);
      ctx.beginPath(); ctx.arc(endX, endY, 16 + rp * 34, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (id === 'tcc_s2_3flag_tactical_prism') {
    // 3 tilted tactical flags planted in a triangle stretching glowing emerald prism membranes
    drawTacticalFlagPrism(ctx, tx, ty, rad * 0.78, p, alpha, 1);
  } else if (id === 'tcc_s3_aperture_shutter_seal') {
    // Mechanical bronze camera-aperture shutter iris blades opening over target then snapping shut
    ctx.translate(tx, ty);
    const openFrac = p < 0.45 ? easeOut(p / 0.45) : (1 - easeInOut((p - 0.45) / 0.45));
    const irR = Math.max(58, rad * 0.65);
    const rot = p * 2.1;
    stampFastGlow(ctx, 0, 0, irR * 1.15, '#10b981', 0.42 * alpha);
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, irR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, irR * 0.88, 0, Math.PI * 2); ctx.stroke();
    // 6 overlapping curved bronze shutter blades closing inward
    for (let k = 0; k < 6; k++) {
      const a0 = rot + (k / 6) * Math.PI * 2;
      const innerR = irR * (0.14 + openFrac * 0.56);
      ctx.fillStyle = k % 2 === 0 ? 'rgba(217, 119, 6, 0.72)' : 'rgba(16, 185, 129, 0.56)';
      ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * irR * 0.94, Math.sin(a0) * irR * 0.94);
      ctx.lineTo(Math.cos(a0 + 0.95) * irR * 0.94, Math.sin(a0 + 0.95) * irR * 0.94);
      ctx.lineTo(Math.cos(a0 + 0.55) * innerR, Math.sin(a0 + 0.55) * innerR);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (id === 'tcc_s4_2bounce_brass_mine') {
    // Grooved brass mine hopping 2 bounces across grass, then cracking into 6 emerald-bronze star rays
    if (p < 0.64) {
      const bt = p / 0.64;
      const mx = ox + (tx - ox) * bt;
      const my = oy + (ty - oy) * bt;
      const hop = bt < 0.5 ? Math.sin(bt * 2 * Math.PI) * 58 : Math.sin((bt - 0.5) * 2 * Math.PI) * 32;
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath(); ctx.ellipse(mx, my + 8, 14, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(mx, my - hop); ctx.rotate(bt * 11);
      ctx.fillStyle = '#d97706'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.moveTo(0, -14); ctx.lineTo(0, 14); ctx.stroke();
      ctx.restore();
    } else {
      const ep = (p - 0.64) / 0.36;
      ctx.translate(tx, ty);
      stampFastGlow(ctx, 0, 0, rad * 0.95, '#10b981', 0.58 * alpha);
      for (let k = 0; k < 6; k++) {
        const ka = (k / 6) * Math.PI * 2 + 0.2;
        const rLen = rad * (0.28 + easeOut(ep) * 0.78);
        ctx.fillStyle = k % 2 === 0 ? '#10b981' : '#f59e0b';
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ka - 0.12) * 14, Math.sin(ka - 0.12) * 14);
        ctx.lineTo(Math.cos(ka) * rLen, Math.sin(ka) * rLen);
        ctx.lineTo(Math.cos(ka + 0.12) * 14, Math.sin(ka + 0.12) * 14);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  } else if (id === 'tcc_s5_twin_stake_wire_clamp') {
    // 2 glowing stakes left/right connected by taut jade wire clamping inward to shear targets
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    const clampT = p < 0.25 ? 0 : easeInOut(clamp01((p - 0.25) / 0.55));
    const halfSpan = Math.max(85, rad * 0.85) * (1 - clampT * 0.82);
    // Glowing taut emerald wire snapping across
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 7 * (1 - p * 0.3);
    ctx.beginPath(); ctx.moveTo(0, -halfSpan); ctx.lineTo(0, halfSpan); ctx.stroke();
    ctx.strokeStyle = '#ecfdf5'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(0, -halfSpan); ctx.lineTo(0, halfSpan); ctx.stroke();
    // Twin wooden-bronze glowing stakes clamping inward
    for (const sgn of [-1, 1]) {
      ctx.fillStyle = '#b45309'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(-8, sgn * halfSpan - 18, 16, 36, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(0, sgn * halfSpan, 6, 0, Math.PI * 2); ctx.fill();
    }
    if (clampT > 0.72) {
      stampFastGlow(ctx, 0, 0, 56, '#e2e8f0', 0.65 * alpha);
    }
  } else if (id === 'tcc_s6_chessboard_chariot_cannon') {
    // Giant thien_co_ban_co.png deployed on ground + 3 glowing Chariot/Cannon discs sliding along grid lines!
    drawChessboardRush(ctx, tx, ty, rad, p, alpha);

  // ==========================================================================
  // 20. CỔ THƯ VIỆN (#fef3c7 / #1e293b / #b91c1c)
  // ==========================================================================
  } else if (id === 'ctv_s1_brush_stroke_ink_dot') {
    // Horizontal floating ink brushstroke ending in a heavy splattering ink drop
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const len = Math.max(150, Math.min(340, range));
    const strokeT = easeOut(clamp01((p - 0.08) / 0.56));
    const curX = 24 + (len - 24) * strokeT;
    // Tapered painterly black sumi-e ink ribbon
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 18 * (1 - p * 0.35); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(22, -6); ctx.quadraticCurveTo(curX * 0.55, 16, curX, -2); ctx.stroke();
    ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(26, -6); ctx.quadraticCurveTo(curX * 0.55, 14, curX, -2); ctx.stroke();
    // Heavy ink period dot + splatter droplets at end
    if (p > 0.45) {
      const dt = (p - 0.45) / 0.55;
      ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(len, -2, 13 + dt * 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const ka = (k / 6) * Math.PI * 2 + 0.3;
        const dr = 14 + dt * 34;
        ctx.fillStyle = k % 2 === 0 ? '#1e293b' : '#b91c1c';
        ctx.beginPath(); ctx.arc(len + Math.cos(ka) * dr, -2 + Math.sin(ka) * dr, 4.2 * (1 - dt * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (id === 'ctv_s2_bamboo_scroll_pages_block') {
    // Curved co_thu_cuon_sach.png unfurling in front of chest + white parchment pages flipping out to block!
    ctx.translate(ox, oy - 6);
    const sx = Math.cos(ang) * 34, sy = Math.sin(ang) * 34;
    const unfurl = easeOut(clamp01((p - 0.06) / 0.42));
    stampFastGlow(ctx, sx, sy, 62, '#fef3c7', 0.42 * alpha);
    drawLot4OrientedPng(ctx, 'co_thu_cuon_sach', sx, sy, 68 * unfurl, 92, 0, alpha);
    // Flipping parchment shield pages fanning outward
    for (let k = -2; k <= 2; k++) {
      const pa = ang + k * 0.42;
      const dist = 36 + easeOut(clamp01((p - 0.16) / 0.65)) * 46;
      const px = Math.cos(pa) * dist, py = Math.sin(pa) * dist;
      ctx.save(); ctx.translate(px, py); ctx.rotate(pa + p * 2.4);
      ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2;
      ctx.fillRect(-10, -14, 20, 28); ctx.strokeRect(-10, -14, 20, 28);
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(6, -8); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke();
      ctx.restore();
    }
  } else if (id === 'ctv_s3_vermilion_square_seal') {
    // Giant vermilion geometric square chop stamp descending from sky & pulsing red imprint (ZERO text!)
    ctx.translate(tx, ty);
    const dropT = easeOut(clamp01(p / 0.34));
    const lift = (1 - dropT) * 145;
    const sz = Math.max(54, rad * 0.56);
    // Ground pulsing crimson seal imprint once stamped
    if (p > 0.30) {
      const pulse = 0.88 + Math.sin(p * 24) * 0.12;
      stampFastGlow(ctx, 0, 0, sz * 1.45, '#b91c1c', 0.52 * alpha);
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 6;
      ctx.strokeRect(-sz * pulse, -sz * pulse, sz * 2 * pulse, sz * 2 * pulse);
      ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2.5;
      ctx.strokeRect(-sz * 0.72 * pulse, -sz * 0.72 * pulse, sz * 1.44 * pulse, sz * 1.44 * pulse);
      // Pure geometric antique chop maze lines
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -sz * 0.72); ctx.lineTo(0, sz * 0.72);
      ctx.moveTo(-sz * 0.72, 0); ctx.lineTo(sz * 0.72, 0);
      ctx.stroke();
    }
    // Descending jade-vermilion seal block
    if (p < 0.72) {
      ctx.save(); ctx.translate(0, -lift);
      ctx.fillStyle = '#b91c1c'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(-30, -34, 60, 44, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(0, -44, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  } else if (id === 'ctv_s4_fan_6_razor_pages') {
    // 7 razor parchment sheets fanning horizontally, slicing sharp arcs then curling downward
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const fanDeg = (68 * Math.PI) / 180;
    const reach = Math.max(190, range);
    for (let k = 0; k < 7; k++) {
      const aOff = ((k / 6) - 0.5) * fanDeg;
      const ft = easeOut(clamp01((p - k * 0.025) / 0.78));
      const dist = 28 + reach * ft;
      const px = Math.cos(aOff) * dist;
      const py = Math.sin(aOff) * dist + (p > 0.65 ? (p - 0.65) * 44 : 0);
      ctx.save(); ctx.translate(px, py); ctx.rotate(aOff + ft * 8.5);
      // Razor ink slipstream behind sheet
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(0, 0); ctx.stroke();
      ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-14, -9); ctx.lineTo(14, -6); ctx.lineTo(12, 9); ctx.lineTo(-12, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
      ctx.restore();
    }
  } else if (id === 'ctv_s5_calligraphy_ribbon_regen') {
    // Flowing cursive ink-gold calligraphy ribbon ripples beneath caster/allies
    drawCalligraphyRegenEddies(ctx, tx, ty, rad * 0.85, p * 4, alpha);
  } else if (id === 'ctv_s6_4scroll_waterfall_stamp') {
    // 4 tall co_thu_cuon_sach.png scrolls unfurling as a towering screen pouring ink-crimson waterfall + final stamp!
    ctx.translate(tx, ty);
    const openT = easeOut(clamp01(p / 0.30));
    const scrollPositions = [[-110, -42], [-38, -56], [38, -56], [110, -42]];
    stampFastGlow(ctx, 0, 12, rad * 0.95, '#b91c1c', 0.42 * alpha);
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = scrollPositions[i];
      drawLot4OrientedPng(ctx, 'co_thu_cuon_sach', sx, sy, 76, 108 * openT, 0, alpha);
      // Ink & vermilion calligraphy waterfall cascading down from each scroll
      const fallLen = 96 * easeOut(clamp01((p - 0.18) / 0.52));
      ctx.strokeStyle = i % 2 === 0 ? '#1e293b' : '#b91c1c';
      ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy + 44); ctx.quadraticCurveTo(sx + Math.sin(p * 16 + i) * 14, sy + 44 + fallLen * 0.5, sx, sy + 44 + fallLen); ctx.stroke();
    }
    // Final crimson chop seal slam in center on impact beat
    if (p > 0.62) {
      const st = easeOut((p - 0.62) / 0.34);
      const sr = 42 + st * 26;
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 6 * (1 - st * 0.35);
      ctx.strokeRect(-sr, -sr * 0.72 + 24, sr * 2, sr * 1.44);
      ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2.4;
      ctx.strokeRect(-sr * 0.75, -sr * 0.52 + 24, sr * 1.5, sr * 1.04);
    }

  // ==========================================================================
  // 21. HỖN ĐỘN CỔ PHÁI (#09090b / #9333ea / #f59e0b)
  // ==========================================================================
  } else if (id === 'hd_s1_glass_shard_space_snap') {
    // Triangular fractured spatial glass shard in midair with gold-purple rim then crisp implosion snap
    const mx = ox + Math.cos(ang) * Math.min(180, range * 0.58);
    const my = oy + Math.sin(ang) * Math.min(180, range * 0.58);
    ctx.translate(mx, my);
    ctx.rotate(ang);
    const scale = p < 0.64 ? easeOut(p / 0.34) : Math.max(0.08, 1 - ((p - 0.64) / 0.36) * 0.92);
    stampFastGlow(ctx, 0, 0, 74 * scale, '#9333ea', 0.52 * alpha);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.82)';
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(64 * scale, 0); ctx.lineTo(-42 * scale, -44 * scale); ctx.lineTo(-26 * scale, 48 * scale); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(64 * scale, 0); ctx.moveTo(0, 0); ctx.lineTo(-42 * scale, -44 * scale); ctx.moveTo(0, 0); ctx.lineTo(-26 * scale, 48 * scale); ctx.stroke();
    if (p > 0.62) {
      const sp = (p - 0.62) / 0.38;
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3.5 * (1 - sp);
      ctx.beginPath(); ctx.arc(0, 0, 14 + sp * 54, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (id === 'hd_s2_vertical_void_rift_absorb') {
    // Vertical pitch-black void tear warping light inward then bursting grey-violet dust back out
    const rx = ox + Math.cos(ang) * 42, ry = oy + Math.sin(ang) * 42;
    ctx.translate(rx, ry);
    const w = p < 0.62 ? (18 + Math.sin(p * 14) * 4) : (22 * (1 - (p - 0.62) / 0.38));
    stampFastGlow(ctx, 0, 0, 62, '#9333ea', 0.48 * alpha);
    ctx.fillStyle = '#09090b'; ctx.strokeStyle = '#9333ea'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -58); ctx.quadraticCurveTo(w, 0, 0, 58); ctx.quadraticCurveTo(-w, 0, 0, -58); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -48); ctx.quadraticCurveTo(w * 0.55, 0, 0, 48); ctx.stroke();
    // Inward light absorption streaks -> outward counter-burst dust
    for (let k = 0; k < 8; k++) {
      const ka = (k / 8) * Math.PI * 2;
      const dist = p < 0.62 ? (54 * (1 - (p / 0.62))) : (14 + ((p - 0.62) / 0.38) * 62);
      ctx.fillStyle = p < 0.62 ? '#f59e0b' : '#cbd5e1';
      ctx.beginPath(); ctx.arc(Math.cos(ka) * dist, Math.sin(ka) * dist, 3.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (id === 'hd_s3_offcenter_void_pulse_punch') {
    // Compressed punch launching eccentric dual distorted air-wave rings + jagged gold-black rifts
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const travel = easeOut(clamp01((p - 0.08) / 0.68)) * Math.min(220, range);
    stampFastGlow(ctx, travel, 0, 76, '#9333ea', 0.48 * alpha);
    for (const [offX, rx, ry, col] of [[travel * 0.72, 22, 46, '#9333ea'], [travel, 28, 62, '#f59e0b']]) {
      ctx.strokeStyle = '#09090b'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.ellipse(offX, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(offX, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // Jagged gold-black space cracks radiating forward from punch
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.8;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(travel * 0.55, 0);
      ctx.lineTo(travel * 0.86, k * 16);
      ctx.lineTo(travel + 32, k * 28); ctx.stroke();
    }
  } else if (id === 'hd_s4_reverse_hourglass_field') {
    // Levitating hon_don_dong_ho_cat.png radiating reverse-flowing upward purple time sand
    drawReverseHourglassField(ctx, tx, ty, rad * 0.85, p * 4, alpha);
  } else if (id === 'hd_s5_3_shadow_gold_tendrils') {
    // 3 sinuous black smoke tendrils with gold rims erupting from behind target & lashing inward from 3 angles
    ctx.translate(tx, ty);
    const lashT = easeOut(clamp01((p - 0.10) / 0.62));
    stampFastGlow(ctx, 0, 0, rad * 0.7, '#9333ea', 0.42 * alpha);
    for (let k = 0; k < 3; k++) {
      const a0 = ang + Math.PI + (k - 1) * 1.15;
      const sx = Math.cos(a0) * rad * 0.92, sy = Math.sin(a0) * rad * 0.92;
      const cx = Math.cos(a0 + 0.55) * rad * 0.48, cy = Math.sin(a0 + 0.55) * rad * 0.48;
      const ex = sx + (0 - sx) * lashT, ey = sy + (0 - sy) * lashT;
      ctx.strokeStyle = '#09090b'; ctx.lineWidth = 14 * (1 - p * 0.35); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
    }
  } else if (id === 'hd_s6_singularity_compress_double_nova') {
    // 0.4s dense black singularity pulling bright dust inward -> shattering into 2 opposing gold/purple waves!
    ctx.translate(tx, ty);
    if (p < 0.44) {
      const ct = p / 0.44;
      const coreR = 16 + ct * 28;
      stampFastGlow(ctx, 0, 0, rad * (1.0 - ct * 0.5), '#9333ea', 0.55 * alpha);
      // Dust streaks pulled sharply into black singularity
      for (let k = 0; k < 14; k++) {
        const ka = (k / 14) * Math.PI * 2 + ct * 2.4;
        const d1 = rad * (1.02 - ct * 0.82);
        ctx.strokeStyle = k % 2 === 0 ? '#f59e0b' : '#c084fc'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(Math.cos(ka) * d1, Math.sin(ka) * d1); ctx.lineTo(Math.cos(ka) * (d1 * 0.65), Math.sin(ka) * (d1 * 0.65)); ctx.stroke();
      }
      ctx.fillStyle = '#09090b'; ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(0, 0, coreR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      const nt = easeOut((p - 0.44) / 0.56);
      stampFastGlow(ctx, 0, 0, rad * 1.15, '#9333ea', 0.62 * alpha);
      // Wave 1 (Gold-amber expanding outward) + Wave 2 (Void-purple counter-tilted shell)
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 9 * (1 - nt * 0.6);
      ctx.beginPath(); ctx.arc(0, 0, rad * (0.18 + nt * 0.92), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#9333ea'; ctx.lineWidth = 7 * (1 - nt * 0.5);
      ctx.beginPath(); ctx.ellipse(0, 0, rad * (0.14 + nt * 0.84), rad * (0.14 + nt * 0.58), nt * 1.6, 0, Math.PI * 2); ctx.stroke();
      // Shattered dark-gold shell shards flying out
      for (let s = 0; s < 10; s++) {
        const sa = (s / 10) * Math.PI * 2;
        const sr = rad * (0.24 + nt * 0.82);
        ctx.fillStyle = s % 2 === 0 ? '#09090b' : '#f59e0b';
        ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
        ctx.lineTo(Math.cos(sa + 0.14) * (sr - 20), Math.sin(sa + 0.14) * (sr - 20));
        ctx.lineTo(Math.cos(sa - 0.14) * (sr - 14), Math.sin(sa - 0.14) * (sr - 14));
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }

  // ==========================================================================
  // 22. DƯỢC VƯƠNG CỐC (#10b981 / #f8fafc / #fb7185)
  // ==========================================================================
  } else if (id === 'dv_s1_herb_mist_dual_fan') {
    // Emerald herbal leaf-dust & cool restorative mist fanning gently outward
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const reach = Math.max(155, range) * easeOut(clamp01((p - 0.06) / 0.64));
    const halfCone = 0.62;
    const mg = ctx.createRadialGradient(10, 0, 12, 10, 0, reach);
    mg.addColorStop(0, 'rgba(248, 250, 252, 0.72)');
    mg.addColorStop(0.55, 'rgba(16, 185, 129, 0.45)');
    mg.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.arc(10, 0, reach, -halfCone, halfCone); ctx.closePath(); ctx.fill();
    // Floating medicinal emerald leaves & luminous pollen motes
    for (let k = 0; k < 12; k++) {
      const ka = -halfCone * 0.88 + (k / 11) * halfCone * 1.76;
      const kd = reach * (0.28 + ((k * 37) % 68) / 100);
      ctx.save(); ctx.translate(Math.cos(ka) * kd, Math.sin(ka) * kd); ctx.rotate(ka + p * 3.2);
      ctx.fillStyle = k % 3 === 0 ? '#f8fafc' : '#10b981';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 4.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (id === 'dv_s2_jade_gourd_stream_heal') {
    // duoc_vuong_ho_lo.png tilted pouring luminous sinuous spring stream onto ally/self (flips cleanly on LEFT!)
    const gx = ox + Math.cos(ang) * 28, gy = oy - 24 + Math.sin(ang) * 16;
    const dstX = (Math.hypot(tx - ox, ty - oy) > 25) ? tx : ox;
    const dstY = (Math.hypot(tx - ox, ty - oy) > 25) ? ty : oy;
    const streamT = easeOut(clamp01((p - 0.12) / 0.56));
    // Luminous sinuous spring stream arching from gourd spout to target head
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 14 * (1 - p * 0.35); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    for (let s = 1; s <= 10; s++) {
      const tf = (s / 10) * streamT;
      const sx = gx + (dstX - gx) * tf;
      const sy = gy + (dstY - 12 - gy) * tf - Math.sin(tf * Math.PI) * 34 + Math.sin(tf * 10 - p * 12) * 6;
      ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 5;
    ctx.stroke();
    // Draw tilted Porcelain-Jade Gourd PNG oriented along `ang` (flips cleanly on LEFT!)
    drawLot4OrientedPng(ctx, 'duoc_vuong_ho_lo', gx, gy, 118, 58, ang, alpha);
    // Sparkling healing bubbles rising around target
    stampFastGlow(ctx, dstX, dstY, 64, '#10b981', 0.48 * alpha);
    for (let b = 0; b < 7; b++) {
      const ba = (b / 7) * Math.PI * 2 + p * 3;
      ctx.fillStyle = b % 2 === 0 ? '#f8fafc' : '#6ee7b7';
      ctx.beginPath(); ctx.arc(dstX + Math.cos(ba) * 28, dstY - p * 48 + Math.sin(ba) * 12, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (id === 'dv_s3_8petal_lotus_cleanse') {
    // 8-petal pink lotus blooming beneath heels lifting pure white mist spirals dissolving dark debuff motes!
    ctx.translate(ox, oy + 6);
    const bloom = easeOut(clamp01(p / 0.45));
    const petalR = 54 * bloom;
    stampFastGlow(ctx, 0, 0, 78, '#fb7185', 0.42 * alpha);
    for (let k = 0; k < 8; k++) {
      const ka = (k / 8) * Math.PI * 2 + p * 0.6;
      ctx.save(); ctx.rotate(ka);
      ctx.fillStyle = k % 2 === 0 ? '#fb7185' : '#fce7f3';
      ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(petalR * 0.55, -16 * bloom, petalR, 0); ctx.quadraticCurveTo(petalR * 0.55, 16 * bloom, 0, 0); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Upward white purifying mist helix + dissolving dark poison dots rising away
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 4;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const f = s / 12;
      const sx = Math.cos(f * Math.PI * 3 + p * 8) * (36 * (1 - f * 0.5));
      const sy = -f * 96 * p;
      if (s === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    for (let m = 0; m < 5; m++) {
      ctx.fillStyle = 'rgba(88, 28, 135, 0.55)';
      ctx.globalAlpha = alpha * (1 - p);
      ctx.beginPath(); ctx.arc((m - 2) * 18, -16 - p * 86, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (id === 'dv_s4_tripod_furnace_warmth') {
    // duoc_vuong_dan_lu.png venting warm soft herbal clouds radiating golden-emerald HP/MP glow
    drawAlchemyFurnaceZone(ctx, tx, ty, rad * 0.85, p * 4, alpha);
  } else if (id === 'dv_s5_drifting_lotus_petals') {
    // Flock of pink-white lotus petals swirling laterally along a gentle sinusoidal wind path
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    const len = Math.max(190, range);
    // Soft mint-pink wind ribbon
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.42)'; ctx.lineWidth = 14 * (1 - p * 0.4); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let s = 0; s <= 14; s++) {
      const f = s / 14;
      const wx = 18 + f * len * easeOut(clamp01(p / 0.72));
      const wy = Math.sin(f * Math.PI * 2.4 - p * 7) * 26;
      if (s === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
    for (let k = 0; k < 14; k++) {
      const f = clamp01((p * 1.15 - k * 0.03));
      const px = 22 + len * f * (0.35 + (k % 5) * 0.16);
      const py = Math.sin(f * 7 + k) * 32;
      ctx.save(); ctx.translate(px, py); ctx.rotate(f * 6 + k);
      ctx.fillStyle = k % 2 === 0 ? '#fb7185' : '#f8fafc';
      ctx.strokeStyle = '#10b981'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 5.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  } else if (id === 'dv_s6_immortal_pill_3halo_rain') {
    // Jade-gold immortal elixir pill rotating aloft inside 3 petal-halo rings showering emerald dewdrop rain!
    ctx.translate(tx, ty);
    const aloftY = -92;
    stampFastGlow(ctx, 0, aloftY, 82, '#10b981', 0.58 * alpha);
    stampFastGlow(ctx, 0, 10, rad * 0.9, '#10b981', 0.36 * alpha);
    // 3 concentric rotating petal-halo rings around the elixir pill
    for (let ring = 0; ring < 3; ring++) {
      ctx.save(); ctx.translate(0, aloftY);
      ctx.rotate(p * (ring % 2 === 0 ? 3.5 : -2.8) + ring * 0.8);
      const rr = 30 + ring * 16;
      ctx.strokeStyle = ring === 1 ? '#fde047' : (ring === 2 ? '#fb7185' : '#10b981');
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, rr, rr * 0.46, ring * 0.65, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Radiant jade-gold immortal pill core
    ctx.fillStyle = '#fef08a'; ctx.strokeStyle = '#10b981'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, aloftY, 17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-4, aloftY - 4, 6, 0, Math.PI * 2); ctx.fill();
    // Shimmering emerald dewdrop rain pouring onto ground & splashing soft lotus ripples
    for (let d = 0; d < 16; d++) {
      const df = (p * 1.8 + d * 0.13) % 1;
      const dx = Math.cos(d * 2.3) * rad * 0.78;
      const dy = aloftY + 20 + df * (110 + (d % 4) * 14);
      ctx.fillStyle = d % 3 === 0 ? '#f8fafc' : (d % 3 === 1 ? '#34d399' : '#fda4af');
      ctx.beginPath(); ctx.moveTo(dx, dy - 10); ctx.lineTo(dx + 4, dy + 3); ctx.arc(dx, dy + 3, 4, 0, Math.PI); ctx.closePath(); ctx.fill();
    }
  }

  ctx.restore();
  return true;
}

// ============================================================================
// SHARED PERSISTENT ENTITY HELPERS (Ground Zones / Traps / Chessboard / Furnace)
// ============================================================================
function drawTacticalFlagPrism(ctx, x, y, r, t, alpha, scalePulse = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  const rad = Math.max(68, r) * scalePulse;
  const verts = [0, 1, 2].map((k) => {
    const a = -Math.PI * 0.5 + (k * Math.PI * 2) / 3 + Math.sin(t * 1.4) * 0.04;
    return [Math.cos(a) * rad, Math.sin(a) * rad * 0.74];
  });
  // Thin luminous emerald-bronze prism membrane stretched between 3 flag poles
  ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(verts[0][0], verts[0][1]); ctx.lineTo(verts[1][0], verts[1][1]); ctx.lineTo(verts[2][0], verts[2][1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [vx, vy] of verts) { ctx.moveTo(0, 0); ctx.lineTo(vx, vy); }
  ctx.stroke();
  // 3 tilted tactical pennants on bronze poles
  for (let k = 0; k < 3; k++) {
    const [vx, vy] = verts[k];
    const tilt = k === 0 ? 0.14 : (k === 1 ? 0.28 : -0.28);
    ctx.save(); ctx.translate(vx, vy); ctx.rotate(tilt);
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -44); ctx.stroke();
    ctx.fillStyle = '#10b981'; ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(26, -34 + Math.sin(t * 7 + k) * 4); ctx.lineTo(0, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawChessboardRush(ctx, x, y, r, prog, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  const sz = Math.max(180, Math.min(290, r * 1.35));
  stampFastGlow(ctx, 0, 0, sz * 0.72, '#10b981', 0.42 * alpha);
  drawLot4OrientedPng(ctx, 'thien_co_ban_co', 0, 0, sz, sz, 0, alpha * 0.92);
  // 3 luminous Chariot & Cannon discs sliding strictly orthogonally along grid lanes!
  const slide = easeInOut(clamp01(prog));
  const lanes = [
    { x1: -sz * 0.36, y1: -sz * 0.18, x2: sz * 0.36, y2: -sz * 0.18, col: '#34d399' },
    { x1: sz * 0.36, y1: sz * 0.18, x2: -sz * 0.36, y2: sz * 0.18, col: '#f59e0b' },
    { x1: 0, y1: -sz * 0.36, x2: 0, y2: sz * 0.36, col: '#e2e8f0' },
  ];
  for (const ln of lanes) {
    const px = ln.x1 + (ln.x2 - ln.x1) * slide;
    const py = ln.y1 + (ln.y2 - ln.y1) * slide;
    ctx.strokeStyle = ln.col; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ln.x1, ln.y1); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = ln.col; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCalligraphyRegenEddies(ctx, x, y, r, now, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  const rad = Math.max(72, r);
  stampFastGlow(ctx, 0, 0, rad * 0.95, '#fef3c7', 0.34 * alpha);
  // 3 concentric flowing cursive brush-ribbon loops
  for (let loop = 0; loop < 3; loop++) {
    ctx.save();
    ctx.rotate(now * (loop % 2 === 0 ? 0.9 : -0.7) + loop * 1.0);
    ctx.strokeStyle = loop === 0 ? '#1e293b' : (loop === 1 ? '#fef3c7' : '#b91c1c');
    ctx.lineWidth = 4.5 - loop * 0.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, rad * (0.45 + loop * 0.24), rad * (0.28 + loop * 0.16), 0, 0, Math.PI * 1.58);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawReverseHourglassField(ctx, x, y, r, now, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  const rad = Math.max(84, r);
  stampFastGlow(ctx, 0, 0, rad * 1.05, '#9333ea', 0.44 * alpha);
  // Warped slow-field rings
  ctx.strokeStyle = '#9333ea'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(0, 8, rad * 0.92, rad * 0.56, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.ellipse(0, 8, rad * 0.64, rad * 0.38, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // Levitating spatial hourglass PNG bobbing softly above center
  const bob = Math.sin(now * 3.6) * 8;
  drawLot4OrientedPng(ctx, 'hon_don_dong_ho_cat', 0, -28 + bob, 94, 122, 0, alpha);
  // Reverse-flowing upward purple & gold sand motes floating from ground to sky!
  for (let k = 0; k < 12; k++) {
    const f = ((now * 0.65 + k * 0.19) % 1);
    const sx = Math.cos(k * 2.1 + now) * rad * 0.62;
    const sy = 36 - f * 124;
    ctx.fillStyle = k % 3 === 0 ? '#f59e0b' : '#c084fc';
    ctx.beginPath(); ctx.arc(sx, sy, 3.8 * (1 - f * 0.4), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawAlchemyFurnaceZone(ctx, x, y, r, now, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  const rad = Math.max(82, r);
  stampFastGlow(ctx, 0, 0, rad * 1.02, '#10b981', 0.38 * alpha);
  // Warm golden-emerald restorative ground halo
  ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.ellipse(0, 10, rad * 0.88, rad * 0.54, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 10, rad * 0.56, rad * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
  // Upright Porcelain-Jade-Pink Tripod Furnace PNG
  drawLot4OrientedPng(ctx, 'duoc_vuong_dan_lu', 0, -14, 96, 118, 0, alpha);
  // Soft rising warm herbal mist clouds + golden-emerald healing motes
  for (let k = 0; k < 8; k++) {
    const f = ((now * 0.55 + k * 0.23) % 1);
    const cx = Math.sin(k * 1.8 + now * 1.6) * (24 + f * 36);
    const cy = -48 - f * 66;
    ctx.fillStyle = k % 2 === 0 ? 'rgba(248, 250, 252, 0.55)' : 'rgba(251, 113, 133, 0.42)';
    ctx.beginPath(); ctx.arc(cx, cy, 10 + f * 10, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawLot4PersistentEntity(ctx, ent, kind, now) {
  const id = ent?.vfxRecipeId;
  if (!id || !LOT4_VFX_RECIPES[id]) return false;
  const fade = Math.min(1, (ent.life || 1) / Math.min(0.6, ent.maxLife || 1));

  if (kind === 'zone') {
    if (id === 'tcc_s2_3flag_tactical_prism') { drawTacticalFlagPrism(ctx, ent.x, ent.y, ent.r || 160, now, 0.92 * fade); return true; }
    if (id === 'tcc_s6_chessboard_chariot_cannon') { drawChessboardRush(ctx, ent.x, ent.y, ent.r || 200, (now * 0.45) % 1, 0.88 * fade); return true; }
    if (id === 'ctv_s5_calligraphy_ribbon_regen') { drawCalligraphyRegenEddies(ctx, ent.x, ent.y, ent.r || 150, now, 0.88 * fade); return true; }
    if (id === 'hd_s4_reverse_hourglass_field') { drawReverseHourglassField(ctx, ent.x, ent.y, ent.r || 170, now, 0.92 * fade); return true; }
    if (id === 'dv_s4_tripod_furnace_warmth') { drawAlchemyFurnaceZone(ctx, ent.x, ent.y, ent.r || 175, now, 0.94 * fade); return true; }
  }
  if (kind === 'trap' && id === 'tcc_s4_2bounce_brass_mine') {
    ctx.save(); ctx.translate(ent.x, ent.y); ctx.globalAlpha = 0.92 * fade;
    const pulse = 0.92 + Math.sin(now * 6) * 0.08;
    ctx.fillStyle = '#d97706'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 15 * pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.moveTo(0, -12); ctx.lineTo(0, 12); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (kind === 'boomerang' && id === 'tcc_s1_compass_needle_rebound') {
    ctx.save(); ctx.translate(ent.x, ent.y); ctx.rotate((ent.returning ? ent.angle + Math.PI : ent.angle) || 0);
    stampFastGlow(ctx, 0, 0, 28, '#10b981', 0.55);
    ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-14, -9); ctx.lineTo(-8, 0); ctx.lineTo(-14, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (kind === 'tether' && id === 'dv_s2_jade_gourd_stream_heal') {
    const ox = ent.originX ?? ent.x ?? 0, oy = (ent.originY ?? ent.y ?? 0) - 10;
    const tx = ent.target ? ent.target.x : (ent.tx ?? ox);
    const ty = ent.target ? ent.target.y : (ent.ty ?? oy);
    ctx.save(); ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ox, oy);
    for (let s = 1; s <= 10; s++) {
      const tf = s / 10;
      ctx.lineTo(ox + (tx - ox) * tf, oy + (ty - oy) * tf - Math.sin(tf * Math.PI) * 26 + Math.sin(tf * 9 - now * 10) * 5);
    }
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.restore();
    return true;
  }
  return false;
}
