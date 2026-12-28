// ============================================================================
// HAND-CRAFTED WORLD SCENERY LAYOUTS & 3-TIER BIOME CLUSTERING
// (`js/world/worldSceneryLayouts.js` — World Scenery Paradise Art Pass)
//
// Composes every continent, city plaza, riverbank, coastline, and dungeon floor
// according to `WORLD_ART_BIBLE.md`:
//   1. 3-Tier Natural Clusters (`Hero + Support + Ground Clutter`)
//   2. Leading Lines (lantern rows, prayer banners, riverbank reeds & bridges)
//   3. Framing & Negative Combat Space (ZERO blocking of NPCs, Spawn, Portals,
//      Arena, Bridges, Roads, or Dungeon Boss Chest <-> Next Gate!)
//   4. Environmental Storytelling (tea tables, ancient sword in stone, bronze
//      incense burners, wooden piers & boats, coastal campfires, guardian lions)
//   5. 100% Deterministic Seeded Placement (`WORLD_SEED` — zero reload drift!)
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';
import {
  REGIONS,
  ROADS,
  RIVERS,
  NPCS,
  PORTALS,
  BUILDINGS,
  isPointInWater,
} from '../config/worldData.js';
import { ARENA_STAGE } from '../systems/arena.js';
import { HIDDEN_NPCS } from '../config/hiddenQuests.js';
import { minDistToRoads } from './dioramaClusters.js';
import { canPlaceProp, resolveSafePropPlacement } from './sceneryPlacementRules.js';
import { applyLayoutOverridesToItems } from '../data/mapLayoutOverrides.js';

// Strict Lot 1A Surface Whitelist for Thiên Thành (0..1600, 0..1600):
// ZERO water-edge willows, wild grass, mossy forest rocks, or trees piercing city flagstones!
export const THIEN_THANH_SURFACE_WHITELIST = new Set([
  'tt_city_wall_gate_ew',
  'tt_city_wall_gate_side',
  'tt_arena_stage_grand',
  'tt_market_street_cluster',
  'tt_blacksmith_yard_cluster',
  'tt_spirit_vein_fountain',
  'env_stone_lantern_warm',
  'env_bronze_incense_burner',
  'env_guardian_lion_statue',
]);

export const NO_PROP_EXCLUSION_ZONES = {
  spawn: { x: 460, y: 460, r: 105 },
  teleport: { x: 560, y: 560, r: 105 },
  arena: { x: ARENA_STAGE.x, y: ARENA_STAGE.y, r: ARENA_STAGE.r + 58 }, // 206px
  minNpcDist: 90,
};

const CELL_SZ = 1024;
let _cachedBundle = null;

function hash01(a, b, c = 0) {
  return deterministicWorldHash(a, b, WORLD_SEED + c * 977);
}

function buildSpatialIndex(list) {
  const map = new Map();
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    const key = `${Math.floor(it.x / CELL_SZ)},${Math.floor(it.y / CELL_SZ)}`;
    let arr = map.get(key);
    if (!arr) { arr = []; map.set(key, arr); }
    arr.push(it);
  }
  return map;
}

export function querySceneryIndex(index, vLeft, vRight, vTop, vBottom, pad = 220) {
  if (!index) return [];
  const x0 = Math.floor((vLeft - pad) / CELL_SZ);
  const x1 = Math.floor((vRight + pad) / CELL_SZ);
  const y0 = Math.floor((vTop - pad) / CELL_SZ);
  const y1 = Math.floor((vBottom + pad) / CELL_SZ);
  const out = [];
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const bucket = index.get(`${gx},${gy}`);
      if (bucket) {
        for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
  }
  return out;
}

// Biome-curated tree & prop palettes (uses ALL 36 new environment PNGs!)
const BIOME_PALETTES = {
  0: { // Thảo Nguyên
    heroes: ['env_tree_peach_blossom', 'env_tree_ginkgo_gold', 'env_tree_ancient_pine', 'env_tree_weeping_willow'],
    supports: ['env_tree_bamboo_grove', 'env_rock_taihu_moss', 'env_wisteria_trellis'],
    clutter: ['env_wildflower_patch', 'env_bush_ferns', 'env_petal_carpet_pink', 'env_moss_mushrooms'],
    stories: ['env_ancient_sword_stone', 'env_tea_table_stone', 'env_octagonal_pavilion', 'env_prayer_banners'],
  },
  1: { // Rừng Tai Ương
    heroes: ['env_tree_ancient_pine', 'env_tree_spirit_luminous', 'env_tree_weeping_willow'],
    supports: ['env_tree_bamboo_grove', 'env_rock_taihu_moss'],
    clutter: ['env_bush_ferns', 'env_moss_mushrooms', 'env_reeds_tall'],
    stories: ['env_ancient_sword_stone', 'env_dungeon_ruin_pillar', 'env_stone_lantern_warm'],
  },
  2: { // Thủy Động
    heroes: ['env_tree_weeping_willow', 'env_tree_bamboo_grove', 'env_tree_spirit_luminous'],
    supports: ['env_rock_taihu_moss', 'env_spirit_crystal_glow'],
    clutter: ['env_reeds_tall', 'env_lotus_cluster', 'env_bush_ferns'],
    stories: ['env_meditation_flat_stone', 'env_waterfall_mist_rock', 'env_bridge_stone_arch'],
  },
  3: { // Lôi Vực
    heroes: ['env_tree_ancient_pine', 'env_tree_spirit_luminous'],
    supports: ['env_spirit_crystal_glow', 'env_dungeon_ruin_pillar', 'env_rock_taihu_moss'],
    clutter: ['env_moss_mushrooms', 'env_bush_ferns'],
    stories: ['env_ancient_sword_stone', 'env_guardian_lion_statue', 'env_prayer_banners'],
  },
  4: { // Thiên Nguyên Vực
    heroes: ['env_tree_peach_blossom', 'env_tree_ginkgo_gold', 'env_tree_spirit_luminous', 'env_tree_bamboo_grove'],
    supports: ['env_wisteria_trellis', 'env_rock_taihu_moss'],
    clutter: ['env_petal_carpet_pink', 'env_wildflower_patch', 'env_lotus_cluster'],
    stories: ['env_octagonal_pavilion', 'env_tea_table_stone', 'env_bronze_incense_burner'],
  },
  5: { // Sa Mạc
    heroes: ['env_tree_ancient_pine', 'env_tree_ginkgo_gold'],
    supports: ['env_rock_taihu_moss', 'env_dungeon_ruin_pillar'],
    clutter: ['env_coastal_shells_fire', 'env_meditation_flat_stone'],
    stories: ['env_ancient_sword_stone', 'env_prayer_banners', 'env_silk_market_canopy'],
  },
  6: { // Ma Vực
    heroes: ['env_tree_maple_crimson', 'env_tree_ancient_pine'],
    supports: ['env_dungeon_ruin_pillar', 'env_rock_taihu_moss'],
    clutter: ['env_moss_mushrooms', 'env_bush_ferns'],
    stories: ['env_ancient_sword_stone', 'env_bronze_incense_burner', 'env_prayer_banners'],
  },
  7: { // Địa Thâm Uyên
    heroes: ['env_tree_spirit_luminous', 'env_tree_maple_crimson'],
    supports: ['env_spirit_crystal_glow', 'env_dungeon_ruin_pillar'],
    clutter: ['env_moss_mushrooms', 'env_bush_ferns'],
    stories: ['env_guardian_lion_statue', 'env_ancient_sword_stone', 'env_stone_lantern_warm'],
  },
  8: { // Băng Vực
    heroes: ['env_tree_ancient_pine', 'env_tree_spirit_luminous'],
    supports: ['env_spirit_crystal_glow', 'env_rock_taihu_moss'],
    clutter: ['env_meditation_flat_stone', 'env_bush_ferns'],
    stories: ['env_octagonal_pavilion', 'env_stone_lantern_warm', 'env_ancient_sword_stone'],
  },
  9: { // Thần Vực Hỗn Nguyên
    heroes: ['env_tree_peach_blossom', 'env_tree_spirit_luminous', 'env_tree_ginkgo_gold', 'env_tree_maple_crimson'],
    supports: ['env_wisteria_trellis', 'env_spirit_crystal_glow', 'env_rock_taihu_moss'],
    clutter: ['env_petal_carpet_pink', 'env_wildflower_patch', 'env_lotus_cluster'],
    stories: ['env_octagonal_pavilion', 'env_bronze_incense_burner', 'env_guardian_lion_statue'],
  },
};

// Standard Art Bible proportions (`Hero Height ≈ 64px`)
export const ENV_SPRITE_SPECS = {
  env_tree_ancient_pine:     { w: 230, h: 228, r: 22, sway: 0.028, fadeCanopy: true, shadowRx: 72, shadowRy: 24, light: null },
  env_tree_weeping_willow:   { w: 224, h: 238, r: 20, sway: 0.044, fadeCanopy: true, shadowRx: 70, shadowRy: 22, light: null },
  env_tree_bamboo_grove:     { w: 186, h: 214, r: 20, sway: 0.048, fadeCanopy: true, shadowRx: 58, shadowRy: 20, light: null },
  env_tree_spirit_luminous:  { w: 244, h: 238, r: 24, sway: 0.030, fadeCanopy: true, shadowRx: 76, shadowRy: 25, light: { col: '#64ffda', rad: 120, yOff: -120, baseAlpha: 0.22 } },
  env_tree_peach_blossom:    { w: 236, h: 220, r: 22, sway: 0.032, fadeCanopy: true, shadowRx: 74, shadowRy: 24, petalDrop: true, light: null },
  env_tree_ginkgo_gold:      { w: 234, h: 232, r: 22, sway: 0.030, fadeCanopy: true, shadowRx: 74, shadowRy: 24, goldenLeafDrop: true, light: null },
  env_tree_maple_crimson:    { w: 232, h: 222, r: 22, sway: 0.032, fadeCanopy: true, shadowRx: 72, shadowRy: 24, crimsonLeafDrop: true, light: null },
  env_wisteria_trellis:      { w: 196, h: 192, r: 28, sway: 0.012, fadeCanopy: true, shadowRx: 68, shadowRy: 24, light: null },
  env_bush_ferns:            { w: 84,  h: 68,  r: 0,  sway: 0.042, fadeCanopy: false, shadowRx: 28, shadowRy: 10, decal: false },
  env_reeds_tall:            { w: 94,  h: 88,  r: 0,  sway: 0.072, fadeCanopy: false, shadowRx: 26, shadowRy: 9,  decal: false },
  env_lotus_cluster:         { w: 92,  h: 70,  r: 0,  sway: 0.022, fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
  env_wildflower_patch:      { w: 88,  h: 60,  r: 0,  sway: 0.025, fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  decal: true },
  env_petal_carpet_pink:     { w: 94,  h: 58,  r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  decal: true },
  env_moss_mushrooms:        { w: 72,  h: 56,  r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 22, shadowRy: 8,  decal: false },
  env_rock_taihu_moss:       { w: 118, h: 110, r: 24, sway: 0,     fadeCanopy: false, shadowRx: 44, shadowRy: 16 },
  env_rock_coastal_coral:    { w: 138, h: 92,  r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
  env_sea_islet_rock:        { w: 184, h: 158, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
  env_meditation_flat_stone: { w: 112, h: 72,  r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 36, shadowRy: 12, decal: true },
  env_bridge_stone_arch:     { w: 188, h: 128, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
  env_waterfall_mist_rock:   { w: 186, h: 186, r: 30, sway: 0,     fadeCanopy: false, shadowRx: 58, shadowRy: 20 },
  env_octagonal_pavilion:    { w: 228, h: 242, r: 36, sway: 0,     fadeCanopy: true,  shadowRx: 84, shadowRy: 28, light: { col: '#ffca6b', rad: 130, yOff: -90, baseAlpha: 0.26 } },
  env_silk_market_canopy:    { w: 182, h: 164, r: 30, sway: 0,     fadeCanopy: true,  shadowRx: 64, shadowRy: 22, light: { col: '#ffb74d', rad: 105, yOff: -75, baseAlpha: 0.30 } },
  env_wooden_pier_boat:      { w: 196, h: 184, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
  env_bronze_incense_burner: { w: 104, h: 122, r: 18, sway: 0,     fadeCanopy: false, shadowRx: 36, shadowRy: 14, incenseSmoke: true, light: { col: '#ffd580', rad: 95, yOff: -66, baseAlpha: 0.24 } },
  env_stone_lantern_warm:    { w: 82,  h: 106, r: 12, sway: 0,     fadeCanopy: false, shadowRx: 24, shadowRy: 9,  light: { col: '#ffbe55', rad: 112, yOff: -58, baseAlpha: 0.42 } },
  env_tea_table_stone:       { w: 96,  h: 68,  r: 14, sway: 0,     fadeCanopy: false, shadowRx: 34, shadowRy: 12 },
  env_ancient_sword_stone:   { w: 94,  h: 98,  r: 14, sway: 0,     fadeCanopy: false, shadowRx: 30, shadowRy: 11, light: { col: '#ffe082', rad: 76, yOff: -48, baseAlpha: 0.16 } },
  env_guardian_lion_statue:  { w: 106, h: 112, r: 20, sway: 0,     fadeCanopy: false, shadowRx: 38, shadowRy: 14 },
  env_prayer_banners:        { w: 86,  h: 118, r: 10, sway: 0.056, fadeCanopy: false, shadowRx: 24, shadowRy: 9 },
  env_dungeon_ruin_pillar:   { w: 114, h: 112, r: 20, sway: 0,     fadeCanopy: false, shadowRx: 38, shadowRy: 14 },
  env_spirit_crystal_glow:   { w: 94,  h: 106, r: 16, sway: 0,     fadeCanopy: false, shadowRx: 32, shadowRy: 12, light: { col: '#7c9eff', rad: 125, yOff: -46, baseAlpha: 0.36 } },
  env_coastal_shells_fire:   { w: 116, h: 62,  r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  decal: true, light: { col: '#ff9442', rad: 92, yOff: -18, baseAlpha: 0.34 } },
  // Lot 1A — Thiên Thành Bespoke Architectural & Urban Ecosystem Assets
  tt_city_wall_gate_ew:       { w: 304, h: 190, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  light: { col: '#ffb74d', rad: 120, yOff: -115, baseAlpha: 0.24 } },
  tt_city_wall_gate_side:     { w: 236, h: 282, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  light: { col: '#ffb74d', rad: 124, yOff: -165, baseAlpha: 0.26 } },
  tt_arena_stage_grand:       { w: 344, h: 344, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0 },
  tt_market_street_cluster:   { w: 232, h: 174, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  light: { col: '#ffb74d', rad: 115, yOff: -86, baseAlpha: 0.28 } },
  tt_blacksmith_yard_cluster: { w: 196, h: 164, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  light: { col: '#ff8a3d', rad: 108, yOff: -72, baseAlpha: 0.32 } },
  tt_spirit_vein_fountain:    { w: 162, h: 162, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  light: { col: '#64f0ff', rad: 125, yOff: -80, baseAlpha: 0.34 } },
  // Lot 1B — Thảo Nguyên Macro Dioramas (5 Artist Ecosystem Clusters)
  macro_r0_terrace_village:    { w: 580, h: 435, r: 62, sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  ySortOffset: -130 },
  macro_r0_flower_meadow_hill: { w: 450, h: 300, r: 40, sway: 0,     fadeCanopy: true,  shadowRx: 0,  shadowRy: 0,  ySortOffset: -72, petalDrop: true, light: { col: '#ffd28a', rad: 95, yOff: -110, baseAlpha: 0.24 } },
  macro_r0_bangioc_waterfall:  { w: 540, h: 405, r: 54, sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true, waterfallFoam: true },
  macro_r0_dark_forest_grove:  { w: 480, h: 480, r: 42, sway: 0,     fadeCanopy: true,  shadowRx: 0,  shadowRy: 0,  ySortOffset: -115, light: { col: '#7affc2', rad: 115, yOff: -115, baseAlpha: 0.20 } },
  macro_r0_fishing_cove:       { w: 490, h: 326, r: 0,  sway: 0,     fadeCanopy: false, shadowRx: 0,  shadowRy: 0,  onWater: true },
};

export const THAO_NGUYEN_MACRO_PLACEMENTS = [
  // 1. Làng Ruộng Bậc Thang (r0_village_terrace, 384px from roads, 707px from buildings, outside Thiên Thành)
  { sprite: 'macro_r0_terrace_village', x: 3480, y: 3260, opts: { regionId: 0, scale: 1.0 } },
  // 2. Đồi Hoa Linh Điệp (r0_flower_hill, 2120px from roads, 617px from shrines)
  { sprite: 'macro_r0_flower_meadow_hill', x: 6320, y: 2780, opts: { regionId: 0, scale: 1.0 } },
  // 3. Thác Bản Giốc (exact headwaters of Sông Thanh Khê wf_mtn_r0_bichvan = 4450,1450)
  { sprite: 'macro_r0_bangioc_waterfall', x: 4450, y: 1660, opts: { regionId: 0, scale: 1.0, onWater: true } },
  // 4. Rừng Rậm Hắc Lâm (r0_dark_forest near Bandit Camp, compact root collider + canopy auto-fade)
  { sprite: 'macro_r0_dark_forest_grove', x: 12460, y: 11420, opts: { regionId: 0, scale: 1.0 } },
  // 5. Bến Chài Ven Biển (SE shoreline idx 74: 23536,19149 — NW half on beach, SE half on shallow ocean!)
  { sprite: 'macro_r0_fishing_cove', x: 23536, y: 19300, opts: { regionId: 0, scale: 1.0, onWater: true, solid: false } },
];

function makePlacement(sprite, x, y, opts = {}) {
  const spec = ENV_SPRITE_SPECS[sprite] || { w: 96, h: 96, r: 0, sway: 0, fadeCanopy: false, shadowRx: 24, shadowRy: 9 };
  const sc = opts.scale || 1.0;
  return {
    id: opts.id || null,
    _editorType: opts.type || (sprite.startsWith('macro_') ? 'DIORAMA' : sprite.includes('gate') ? 'GATE' : 'PROP'),
    sprite,
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(spec.w * sc),
    h: Math.round(spec.h * sc),
    scale: sc,
    r: opts.solid === false ? 0 : Math.round((spec.r || 0) * sc),
    sway: opts.sway != null ? opts.sway : (spec.sway || 0),
    fadeCanopy: Boolean(spec.fadeCanopy),
    shadowRx: Math.round((spec.shadowRx || 0) * sc),
    shadowRy: Math.round((spec.shadowRy || 0) * sc),
    flipX: Boolean(opts.flipX),
    hidden: false,
    decal: opts.decal != null ? Boolean(opts.decal) : Boolean(spec.decal),
    onWater: opts.onWater != null ? Boolean(opts.onWater) : Boolean(spec.onWater),
    petalDrop: Boolean(spec.petalDrop),
    goldenLeafDrop: Boolean(spec.goldenLeafDrop),
    crimsonLeafDrop: Boolean(spec.crimsonLeafDrop),
    incenseSmoke: Boolean(spec.incenseSmoke),
    waterfallFoam: Boolean(spec.waterfallFoam),
    ySortOffset: opts.ySortOffset != null ? opts.ySortOffset : (spec.ySortOffset || 0),
    light: spec.light || null,
    regionId: opts.regionId ?? 0,
  };
}

function addIfSafe(list, decals, item, placedSolid, safetyOpts = {}) {
  const mapId = safetyOpts.allowCity ? 'thien_thanh' : `region_${item.regionId ?? 0}`;
  const isWaterProp = Boolean(item.onWater || safetyOpts.allowWater);
  const category = isWaterProp ? 'water_prop' : (safetyOpts.allowCity ? 'urban_clean' : 'wild_nature');
  // Include visual canopy clearance for tall trees so NO tree crown overlaps house roofs!
  const visualRadius = item.decal
    ? 10
    : isWaterProp
      ? (item.r || 12)
      : Math.max(item.r || 18, item.fadeCanopy ? Math.round((item.w || 180) * 0.30) : Math.round((item.w || 96) * 0.20));

  const checkOpts = {
    regionId: item.regionId ?? 0,
    allowWater: isWaterProp,
    allowUrbanAvenue: Boolean(safetyOpts.allowCity),
    allowCityWall: Boolean(safetyOpts.allowCity && safetyOpts.minBldgPad === 0),
    minNpcDist: item.decal ? 48 : (safetyOpts.minNpcDist ?? 95),
    buildingSidePadPx: safetyOpts.allowCity ? (safetyOpts.minBldgPad ?? 18) : (item.decal ? 14 : 30),
    buildingFrontDoorPadPx: safetyOpts.allowCity ? (safetyOpts.minBldgPad ?? 20) : (item.decal ? 20 : 70),
    roadExtraPadPx: item.decal ? 10 : Math.max(25, (safetyOpts.minRoadDist || 60) - 35),
    ignoreRoads: Boolean(safetyOpts.allowCity || safetyOpts.minRoadDist === 0),
    ignoreBuildings: Boolean(safetyOpts.allowCity && safetyOpts.minBldgPad === 0),
  };

  if (!safetyOpts.allowCity && !isWaterProp && !item.decal) {
    // Smart spiral relocation up to 16 candidates within 320px; skips cleanly if none is clear!
    const safe = resolveSafePropPlacement(mapId, item.x, item.y, visualRadius, category, checkOpts);
    if (!safe.ok) return false;
    item.x = safe.x;
    item.y = safe.y;
  } else {
    const check = canPlaceProp(mapId, item.x, item.y, visualRadius, category, checkOpts);
    if (!check.ok) return false;
  }

  if (!item.decal && !item.onWater) {
    const minGap = Math.max(46, (item.r || 18) * 2.1);
    for (let i = 0; i < placedSolid.length; i++) {
      const p = placedSolid[i];
      if (Math.hypot(p.x - item.x, p.y - item.y) < minGap + (p.r || 16)) return false;
    }
    placedSolid.push(item);
  }
  if (item.decal) decals.push(item);
  else list.push(item);
  return true;
}

export function rebuildWorldParadiseSpatialIndex() {
  if (!_cachedBundle) return;
  _cachedBundle.propsIndex = buildSpatialIndex(_cachedBundle.props);
  _cachedBundle.decalsIndex = buildSpatialIndex(_cachedBundle.decals);
}

/**
 * Build the complete Paradise World Scenery bundle once (cached & spatially indexed).
 */
export function getWorldParadiseScenery() {
  if (_cachedBundle) return _cachedBundle;

  const props = [];
  const decals = [];
  const placedSolid = [];

  const pushCity = (sprite, x, y, opts = {}) => {
    if (!THIEN_THANH_SURFACE_WHITELIST.has(sprite)) return false;
    return addIfSafe(props, decals, makePlacement(sprite, x, y, { regionId: 0, ...opts }), placedSolid, {
      allowCity: true,
      minNpcDist: opts.minNpcDist ?? NO_PROP_EXCLUSION_ZONES.minNpcDist,
      minBldgPad: opts.minBldgPad ?? 20,
      minRoadDist: 0,
      allowWater: Boolean(opts.onWater),
    });
  };

  // =========================================================================
  // 1. THIÊN THÀNH (LOT 1A — CLEAN IMPERIAL CAPITAL, STRICT SURFACE_WHITELIST)
  //    - Ground: 1600×1600 chunked plaza (49 × 256×256 chunks)
  //    - Arena Stage (780,740): tt_arena_stage_grand (rendered in arena.js elevated layer)
  //    - Spirit Vein (450,820): tt_spirit_vein_fountain (Y-Sorted in renderer.js)
  //    - ZERO nature/water/grass/tree clutter inside 0..1600, 0..1600!
  //    - All 12 BUILDINGS, 18 NPCS + 2 HIDDEN_NPCS, spawn (460,460), TP (560,560) untouched!
  // =========================================================================
  const thienThanhLandmarks = [
    // Lot 1A Asset #5 — Blacksmith Forge Yard right beside Lò Rèn Thần Binh (255,605), 208px clear of Thợ Rèn (340,740)
    ['tt_blacksmith_yard_cluster', 138, 690, { scale: 1.0, solid: false, minBldgPad: 12 }],

    // Lot 1A Asset #4 — East Market Street Stalls (x: 980..1520, y: 160..760), clear of Tụ Bảo Các, Đấu Giá & all NPCs
    ['tt_market_street_cluster', 1110, 680, { scale: 1.0, solid: false, minBldgPad: 16 }],
    ['tt_market_street_cluster', 1455, 385, { scale: 0.92, flipX: true, solid: false, minBldgPad: 14 }],

    // Lot 1A Asset #2 & #2B — Side-Angled East Gate (`tt_city_wall_gate_side`) & Horizontal South Gate (`tt_city_wall_gate_ew`), solid:false for 100% free passage!
    ['tt_city_wall_gate_side', 1572, 912, { scale: 0.96, solid: false, minBldgPad: 0, id: 'gate_tt_east', type: 'GATE' }],
    ['tt_city_wall_gate_ew', 800, 1592, { scale: 1.02, solid: false, minBldgPad: 0, id: 'gate_tt_south', type: 'GATE' }],

    // Symmetrical Imperial Urban Props ONLY (SURFACE_WHITELIST: incense burner, guardian lions, warm lanterns)
    ['env_bronze_incense_burner', 780, 440, { scale: 0.96 }],
    ['env_guardian_lion_statue', 695, 365, { scale: 0.92 }],
    ['env_guardian_lion_statue', 865, 365, { scale: 0.92, flipX: true }],
    ['env_guardian_lion_statue', 690, 1465, { scale: 0.92 }],
    ['env_guardian_lion_statue', 910, 1465, { scale: 0.92, flipX: true }],

    // Symmetrical Warm Stone Lantern rows lining the Grand Crossroad Avenues
    ['env_stone_lantern_warm', 680, 455, { scale: 0.90 }],
    ['env_stone_lantern_warm', 880, 455, { scale: 0.90, flipX: true }],
    ['env_stone_lantern_warm', 260, 485, { scale: 0.90 }],
    ['env_stone_lantern_warm', 260, 880, { scale: 0.90 }],
    ['env_stone_lantern_warm', 1325, 720, { scale: 0.90, flipX: true }],
    ['env_stone_lantern_warm', 1325, 920, { scale: 0.90, flipX: true }],
    ['env_stone_lantern_warm', 690, 1310, { scale: 0.90 }],
    ['env_stone_lantern_warm', 910, 1310, { scale: 0.90, flipX: true }],
  ];

  for (let i = 0; i < thienThanhLandmarks.length; i++) {
    const [sp, x, y, opts] = thienThanhLandmarks[i];
    pushCity(sp, x, y, opts);
  }

  // =========================================================================
  // 1B. THẢO NGUYÊN MACRO DIORAMAS (5 HAND-PAINTED ECOSYSTEM LANDMARKS)
  //     Strictly outside Thiên Thành (0..1600, 0..1600), verified by `canPlaceProp`!
  // =========================================================================
  for (let i = 0; i < THAO_NGUYEN_MACRO_PLACEMENTS.length; i++) {
    const m = THAO_NGUYEN_MACRO_PLACEMENTS[i];
    const item = makePlacement(m.sprite, m.x, m.y, {
      id: `diorama_${m.sprite}`,
      type: 'DIORAMA',
      ...m.opts,
    });
    if (!item.onWater) {
      const safe = resolveSafePropPlacement('region_0', item.x, item.y, Math.max(48, item.r || 48), 'village', {
        regionId: 0,
        footprintRx: Math.round(item.w * 0.42),
        footprintRy: Math.round(item.h * 0.42),
      });
      if (!safe.ok) continue;
      item.x = safe.x;
      item.y = safe.y;
    }
    // Register in props & placedSolid so nearby random river/road clutter won't overlap these hero dioramas!
    props.push(item);
    if (item.r > 0) placedSolid.push({ x: item.x, y: item.y + (item.ySortOffset || 0), r: Math.max(120, item.r) });
  }

  // =========================================================================
  // 2. INLAND RIVERS & STREAMS (ALL 10 CONTINENTS)
  //    Lush riverbank reeds, weeping willows, lotus clusters, mossy Taihu rocks & meditation stones!
  // =========================================================================
  for (let ri = 0; ri < (RIVERS || []).length; ri++) {
    const riv = RIVERS[ri];
    const pts = riv.pts || [];
    const rw = riv.width || 68;
    const regId = riv.regionId ?? 0;
    const pal = BIOME_PALETTES[regId] || BIOME_PALETTES[0];

    for (let pi = 2; pi < pts.length - 2; pi += 2) {
      const [rx, ry] = pts[pi];
      const [nx, ny] = pts[pi + 1] || pts[pi];
      const ang = Math.atan2(ny - ry, nx - rx);
      const perpX = -Math.sin(ang);
      const perpY = Math.cos(ang);
      const h = hash01(ri * 37 + pi, regId, 11);

      // Both riverbanks dressed organically with alternating reeds, willows, wildflowers & rocks!
      const side = h > 0.5 ? 1 : -1;

      // Water-edge reeds on BOTH banks (always lush along streams!)
      addIfSafe(props, decals, makePlacement('env_reeds_tall', rx + perpX * side * (rw * 0.54 + 10), ry + perpY * side * (rw * 0.54 + 10), {
        regionId: regId, scale: 0.88 + (h * 0.24), flipX: h > 0.5, solid: false,
      }), placedSolid, { allowWater: true, minRoadDist: 62 });
      if (pi % 4 === 0) {
        addIfSafe(props, decals, makePlacement('env_reeds_tall', rx - perpX * side * (rw * 0.54 + 12), ry - perpY * side * (rw * 0.54 + 12), {
          regionId: regId, scale: 0.84 + (h * 0.2), flipX: h < 0.5, solid: false,
        }), placedSolid, { allowWater: true, minRoadDist: 62 });
      }

      // Floating lotus cluster right inside calm water curves
      if (pi % 2 === 0 && regId !== 5 && regId !== 6 && regId !== 8) {
        addIfSafe(props, decals, makePlacement('env_lotus_cluster', rx + perpX * (-side) * (rw * 0.22), ry + perpY * (-side) * (rw * 0.22), {
          regionId: regId, scale: 0.86 + h * 0.22, flipX: pi % 4 === 0, onWater: true,
        }), placedSolid, { allowWater: true, minRoadDist: 64 });
      }

      // Meadow flower patches & ferns softening BOTH banks of Thảo Nguyên
      if (regId === 0 || regId === 4) {
        const flSp = (pi % 4 === 0) ? 'env_wildflower_patch' : 'env_petal_carpet_pink';
        addIfSafe(props, decals, makePlacement(flSp, rx - perpX * side * (rw * 0.65 + 72), ry - perpY * side * (rw * 0.65 + 72), {
          regionId: regId, scale: 0.96, flipX: h > 0.5, decal: true,
        }), placedSolid, { minRoadDist: 44 });
      }

      // Every 3rd river step: 3-tier Hero Riverbank Clusters on BOTH banks!
      if (pi % 3 === 0) {
        for (const bankSign of [side, -side]) {
          const hBank = hash01(ri * 41 + pi, bankSign + 3, 29);
          const heroSp = regId === 0 || regId === 2 || regId === 4
            ? (bankSign === side ? 'env_tree_weeping_willow' : pal.heroes[Math.floor(hBank * 17) % pal.heroes.length])
            : pal.heroes[Math.floor(hBank * 17) % pal.heroes.length];
          const treeDist = rw * 0.68 + (bankSign === side ? 88 : 148);
          const treeX = rx + perpX * bankSign * treeDist;
          const treeY = ry + perpY * bankSign * treeDist;
          if (addIfSafe(props, decals, makePlacement(heroSp, treeX, treeY, {
            regionId: regId, scale: 0.92 + (hBank * 0.22), flipX: hBank > 0.5,
          }), placedSolid, { minRoadDist: 78 })) {
            addIfSafe(props, decals, makePlacement('env_bush_ferns', treeX - 42 * bankSign, treeY + 18, {
              regionId: regId, scale: 0.88, solid: false,
            }), placedSolid, { minRoadDist: 52 });
            const clutterSp = pal.clutter[(pi + (bankSign > 0 ? 0 : 2)) % pal.clutter.length];
            addIfSafe(props, decals, makePlacement(clutterSp, treeX + 36 * bankSign, treeY + 24, {
              regionId: regId, scale: 0.98, flipX: hBank < 0.5,
            }), placedSolid, { minRoadDist: 44 });
          }
        }

        // Storytelling landmark beside stream: Meditation stone / Taihu rock / Pavilion / Ancient Sword
        const oppX = rx - perpX * side * (rw * 0.62 + 64);
        const oppY = ry - perpY * side * (rw * 0.62 + 64);
        const oppSp = (pi % 12 === 0) ? 'env_octagonal_pavilion'
          : (pi % 9 === 0) ? 'env_meditation_flat_stone'
          : (pi % 6 === 0) ? 'env_ancient_sword_stone'
          : 'env_rock_taihu_moss';
        addIfSafe(props, decals, makePlacement(oppSp, oppX, oppY, {
          regionId: regId, scale: oppSp === 'env_octagonal_pavilion' ? 0.92 : 0.90, flipX: h > 0.5,
        }), placedSolid, { minRoadDist: 82 });
      }
    }
  }

  // =========================================================================
  // 3. ROADSIDE 3-TIER CLUSTERS & STORYTELLING VIGNETTES (ALL 10 CONTINENTS)
  //    Frames every winding road with natural 3-tier groves while leaving open
  //    hunting grounds and clear travel lanes!
  // =========================================================================
  for (let rdi = 0; rdi < (ROADS || []).length; rdi++) {
    const rd = ROADS[rdi];
    const pts = rd.points || [];
    const regId = rd.regionId ?? 0;
    const pal = BIOME_PALETTES[regId] || BIOME_PALETTES[0];
    const step = regId === 0 ? 5 : 8; // Extra rich in Thảo Nguyên, rich across all other 9 biomes!

    for (let j = 3; j < pts.length - 3; j += step) {
      const p0 = pts[j];
      const p1 = pts[j + 1] || p0;
      const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const perpX = -Math.sin(ang);
      const perpY = Math.cos(ang);
      const h1 = hash01(rdi * 53 + j, regId, 31);
      const h2 = hash01(rdi * 71 + j, regId, 47);
      const side = (j % 2 === 0) ? 1 : -1;
      const dist = 115 + h1 * 85;
      const cx = p0.x + perpX * side * dist;
      const cy = p0.y + perpY * side * dist;

      // Skip inside city rectangles (cities have bespoke layouts)
      const reg = REGIONS[regId];
      if (reg && reg.cityRect &&
          cx >= reg.cityRect.x - 140 && cx <= reg.cityRect.x + reg.cityRect.w + 140 &&
          cy >= reg.cityRect.y - 140 && cy <= reg.cityRect.y + reg.cityRect.h + 140) {
        continue;
      }

      // Tier 1: Hero Tree
      const heroSp = pal.heroes[Math.floor(h1 * 97) % pal.heroes.length];
      if (!addIfSafe(props, decals, makePlacement(heroSp, cx, cy, {
        regionId: regId, scale: 0.90 + h2 * 0.25, flipX: h2 > 0.5,
      }), placedSolid, { minRoadDist: 86 })) {
        continue;
      }

      // Tier 2: Offset Support Tree / Taihu Rock / Wisteria
      const supSp = pal.supports[Math.floor(h2 * 83) % pal.supports.length];
      addIfSafe(props, decals, makePlacement(supSp, cx + perpX * side * 68 + (h1 - 0.5) * 40, cy + perpY * side * 42 + 24, {
        regionId: regId, scale: 0.78 + h1 * 0.16, flipX: h1 > 0.5,
      }), placedSolid, { minRoadDist: 82 });

      // Tier 3: Ground Clutter (Ferns + Wildflowers + Petal Carpet / Moss Mushrooms)
      const cl1 = pal.clutter[Math.floor((h1 + h2) * 31) % pal.clutter.length];
      const cl2 = pal.clutter[(Math.floor((h1 + h2) * 31) + 1) % pal.clutter.length];
      addIfSafe(props, decals, makePlacement(cl1, cx - perpX * side * 34, cy + 20, {
        regionId: regId, scale: 0.92, flipX: h1 > 0.5,
      }), placedSolid, { minRoadDist: 56 });
      addIfSafe(props, decals, makePlacement(cl2, cx + 32, cy + 26, {
        regionId: regId, scale: 0.90, flipX: h2 < 0.5,
      }), placedSolid, { minRoadDist: 56 });

      // Periodic Environmental Storytelling Vignette on opposite side of road!
      if (j % (step * 3) === 3) {
        const stSp = pal.stories[Math.floor(h2 * 59) % pal.stories.length];
        const sx = p0.x - perpX * side * (112 + h2 * 45);
        const sy = p0.y - perpY * side * (112 + h2 * 45);
        addIfSafe(props, decals, makePlacement(stSp, sx, sy, {
          regionId: regId, scale: stSp === 'env_octagonal_pavilion' ? 0.94 : 0.92, flipX: h1 > 0.5,
        }), placedSolid, { minRoadDist: 92 });
        // Warm roadside lantern near scenic landmark
        addIfSafe(props, decals, makePlacement('env_stone_lantern_warm', p0.x - perpX * side * 66, p0.y - perpY * side * 66, {
          regionId: regId, scale: 0.85,
        }), placedSolid, { minRoadDist: 56 });
      }
    }
  }

  // =========================================================================
  // 4. COASTLINES & OCEAN BEAUTY (4-ZONE SHORELINE ON ALL 10 CONTINENTS!)
  //    Inland pine/wildflowers -> Beach pier/boat/shells/campfire -> Surf coral rocks -> Offshore sea islets!
  // =========================================================================
  for (let ri = 0; ri < (REGIONS || []).length; ri++) {
    const r = REGIONS[ri];
    const poly = r.landPoly;
    if (!poly || poly.length < 8) continue;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;

    for (let i = 0; i < poly.length; i++) {
      const [px, py] = poly[i];
      const [nx, ny] = poly[(i + 1) % poly.length];
      const segLen = Math.hypot(nx - px, ny - py);
      // Sample every ~260px along coastline so Bờ Biển NEVER feels bare!
      const subSteps = Math.max(1, Math.min(8, Math.floor(segLen / 280)));
      for (let s = 0; s < subSteps; s++) {
        const t = s / subSteps;
        const bx = px + (nx - px) * t;
        const by = py + (ny - py) * t;
        const h = hash01(i * 19 + s, ri, 73);

        // Outward normal pointing toward ocean (away from continent centroid)
        const dx = bx - cx;
        const dy = by - cy;
        const dLen = Math.max(1, Math.hypot(dx, dy));
        const outX = dx / dLen;
        const outY = dy / dLen;

        // Zone A (Inland Grass/Pine Verge, -110..-175px inward + secondary coastal bluff accents)
        if (h < 0.68) {
          const inDist = 118 + h * 72;
          const treeSp = ri === 8 ? 'env_tree_ancient_pine'
            : (h < 0.35 ? 'env_tree_ancient_pine' : (h < 0.55 ? 'env_tree_bamboo_grove' : 'env_tree_peach_blossom'));
          addIfSafe(props, decals, makePlacement(treeSp, bx - outX * inDist, by - outY * inDist, {
            regionId: ri, scale: 0.88 + h * 0.22, flipX: (i + s) % 2 === 0,
          }), placedSolid, { minRoadDist: 75 });
          addIfSafe(props, decals, makePlacement('env_wildflower_patch', bx - outX * (inDist - 24), by - outY * (inDist - 24), {
            regionId: ri, scale: 0.90,
          }), placedSolid, { minRoadDist: 50 });
        }
        if ((i + s) % 2 === 1) {
          const bluffDist = 240 + h * 90;
          const bluffSp = (i % 3 === 0) ? 'env_tree_ancient_pine' : ((i % 3 === 1) ? 'env_rock_taihu_moss' : 'env_bush_ferns');
          addIfSafe(props, decals, makePlacement(bluffSp, bx - outX * bluffDist, by - outY * bluffDist, {
            regionId: ri, scale: 0.86 + h * 0.18, flipX: h > 0.5, solid: bluffSp !== 'env_bush_ferns',
          }), placedSolid, { minRoadDist: 80 });
          addIfSafe(props, decals, makePlacement('env_wildflower_patch', bx - outX * (bluffDist - 28), by - outY * (bluffDist - 28), {
            regionId: ri, scale: 0.88, decal: true,
          }), placedSolid, { minRoadDist: 50 });
        }

        // Zone B (Golden Sand Beach, -30..+12px): Wooden Pier & Boat / Shells & Campfire / Mossy Coastal Rock
        const beachSlot = (i * 7 + s) % 5;
        if (beachSlot === 0) {
          addIfSafe(props, decals, makePlacement('env_wooden_pier_boat', bx + outX * 26, by + outY * 26, {
            regionId: ri, scale: 0.94, flipX: outX < 0, onWater: true,
          }), placedSolid, { allowWater: true, minRoadDist: 80 });
        } else if (beachSlot === 2) {
          addIfSafe(props, decals, makePlacement('env_coastal_shells_fire', bx - outX * 26, by - outY * 26, {
            regionId: ri, scale: 0.92, flipX: h > 0.5, decal: true,
          }), placedSolid, { allowWater: true, minRoadDist: 54 });
        } else if (beachSlot === 4) {
          addIfSafe(props, decals, makePlacement('env_rock_taihu_moss', bx - outX * 18, by - outY * 18, {
            regionId: ri, scale: 0.78, flipX: h > 0.5,
          }), placedSolid, { allowWater: true, minRoadDist: 60 });
        }

        // Zone C (Shallow Turquoise Surf, +68..+115px outward): Coastal Coral Reef Rocks with white foam
        if ((i + s) % 2 === 0) {
          const reefDist = 72 + h * 48;
          addIfSafe(props, decals, makePlacement('env_rock_coastal_coral', bx + outX * reefDist, by + outY * reefDist, {
            regionId: ri, scale: 0.86 + h * 0.24, flipX: h > 0.5, onWater: true,
          }), placedSolid, { allowWater: true, minRoadDist: 0 });
        }

        // Zone D (Offshore Deep Sea, +210..+320px outward): Scenic Sea Islet with wind-bent pine!
        if ((i * 5 + s) % 6 === 1) {
          const islDist = 215 + h * 110;
          addIfSafe(props, decals, makePlacement('env_sea_islet_rock', bx + outX * islDist, by + outY * islDist, {
            regionId: ri, scale: 0.92 + h * 0.26, flipX: h > 0.5, onWater: true,
          }), placedSolid, { allowWater: true, minRoadDist: 0 });
        }
      }
    }
  }

  // Final Lot 1A Surface Whitelist Enforcement for Thiên Thành (0..1600, 0..1600):
  const ttRect = REGIONS[0].cityRect;
  const isInTT = (it) => it.x >= ttRect.x && it.x <= ttRect.x + ttRect.w && it.y >= ttRect.y && it.y <= ttRect.y + ttRect.h;
  const allowInTT = (it) => !isInTT(it) || THIEN_THANH_SURFACE_WHITELIST.has(it.sprite);
  const cleanProps = props.filter(allowInTT);
  const cleanDecals = decals.filter((it) => !isInTT(it));

  // Assign deterministic IDs & apply hard-locked MAP_LAYOUT_OVERRIDES (+ localhost draft if on localhost)
  // Partition BEFORE applying overrides so moving a gate across the 1600px city border NEVER shifts region_0 indices!
  const ttOnlyProps = cleanProps.filter(isInTT);
  const regPropBuckets = Array.from({ length: 10 }, (_, rid) =>
    cleanProps.filter((it) => !isInTT(it) && (it.regionId ?? 0) === rid)
  );
  applyLayoutOverridesToItems('thien_thanh', ttOnlyProps, 'PROP');
  for (let rid = 0; rid < 10; rid++) {
    if (regPropBuckets[rid].length) applyLayoutOverridesToItems(`region_${rid}`, regPropBuckets[rid], 'PROP');
  }

  _cachedBundle = {
    props: cleanProps,
    decals: cleanDecals,
    propsIndex: buildSpatialIndex(cleanProps),
    decalsIndex: buildSpatialIndex(cleanDecals),
    usedSprites: [...new Set([...cleanProps, ...cleanDecals].map((p) => p.sprite))],
  };
  return _cachedBundle;
}

/**
 * Deterministic mystical ruin & glowing crystal scenery for ANY Dungeon floor (B1..B5).
 * Strictly avoids room combat centers, spawn points, portals, and Boss Chest!
 */
export function buildDungeonFloorParadiseProps(dg) {
  if (!dg) return { props: [], crystals: [], floorRunes: [] };
  if (dg._paradisePropsCache) return dg._paradisePropsCache;

  const seedBase = (dg.dungeonSeq || 1) * 131 + (dg.floor || 1) * 37;
  const props = [];
  const crystals = [];
  const floorRunes = [];
  const rooms = Array.isArray(dg.rooms) && dg.rooms.length > 0
    ? dg.rooms
    : [{ x: 180, y: 180, w: (dg.mapW || 2400) - 360, h: (dg.mapH || 1400) - 360 }];

  const avoidPts = [];
  if (dg.spawn) avoidPts.push({ x: dg.spawn.x, y: dg.spawn.y, r: 160 });
  if (dg.exit) avoidPts.push({ x: dg.exit.x, y: dg.exit.y, r: 165 });
  if (dg.nextPortal) avoidPts.push({ x: dg.nextPortal.x, y: dg.nextPortal.y, r: 165 });
  if (dg.prevPortal) avoidPts.push({ x: dg.prevPortal.x, y: dg.prevPortal.y, r: 165 });
  if (dg.bossRoom && dg.bossRoom.chestX != null) {
    avoidPts.push({ x: dg.bossRoom.chestX, y: dg.bossRoom.chestY, r: 155 });
  }

  const isSafeDgPt = (x, y) => {
    for (let i = 0; i < avoidPts.length; i++) {
      if (Math.hypot(x - avoidPts[i].x, y - avoidPts[i].y) < avoidPts[i].r) return false;
    }
    return true;
  };

  for (let i = 0; i < rooms.length; i++) {
    const rm = rooms[i];
    if (!rm || rm.w < 220 || rm.h < 180) continue;
    const isBoss = Boolean(dg.bossRoom && rm.x === dg.bossRoom.x && rm.y === dg.bossRoom.y);

    // Subtle floor rune medallion in room center
    floorRunes.push({
      x: rm.x + rm.w * 0.5,
      y: rm.y + rm.h * 0.5,
      size: isBoss ? 260 : 180,
      isBoss,
    });

    // Framing pillars & glowing spirit crystals along visible room perimeter + Boss Room circle!
    const rcx = rm.x + rm.w * 0.5;
    const rcy = rm.y + rm.h * 0.5;
    const ringPts = isBoss
      ? [
          [rcx - 285, rcy - 175, 'env_spirit_crystal_glow'],
          [rcx + 285, rcy - 175, 'env_dungeon_ruin_pillar'],
          [rcx - 285, rcy + 185, 'env_dungeon_ruin_pillar'],
          [rcx + 285, rcy + 185, 'env_spirit_crystal_glow'],
          [rcx - 360, rcy + 15, 'env_rock_taihu_moss'],
          [rcx + 360, rcy + 15, 'env_moss_mushrooms'],
        ]
      : [
          [rm.x + 68, rm.y + 68, 'env_dungeon_ruin_pillar'],
          [rm.x + rm.w - 68, rm.y + 68, 'env_spirit_crystal_glow'],
          [rm.x + 68, rm.y + rm.h - 68, 'env_moss_mushrooms'],
          [rm.x + rm.w - 68, rm.y + rm.h - 68, 'env_rock_taihu_moss'],
        ];
    for (let c = 0; c < ringPts.length; c++) {
      const [cx, cy, sp] = ringPts[c];
      if (!isSafeDgPt(cx, cy)) continue;
      const h = hash01(seedBase + i * 13 + c, c, 91);
      const item = makePlacement(sp, cx, cy, {
        scale: isBoss ? 1.06 : (0.86 + h * 0.16),
        flipX: c % 2 === 1,
        solid: false,
      });
      props.push(item);
      if (sp === 'env_spirit_crystal_glow') crystals.push(item);
    }

    // Storytelling ancient sword in stone on the upper perimeter of boss room
    if (isBoss && isSafeDgPt(rcx, rcy - 210)) {
      props.push(makePlacement('env_ancient_sword_stone', rcx, rcy - 210, { scale: 0.98, solid: false }));
    }
  }

  dg._paradisePropsCache = { props, crystals, floorRunes };
  return dg._paradisePropsCache;
}
