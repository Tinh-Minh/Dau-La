import { COLS, ROWS, ZONE_W, ZONE_H, MIN_CONTINENT_LAND_AREA, SEA_CHANNEL_W, WORLD_W, WORLD_H, CW } from './constants.js';
import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';
import { buildWorldRoadAndBridgeNetwork } from '../world/roadAndBridgeSystem.js';
import { buildMountainsAndWaterfalls, smoothRiverPolyline } from '../world/mountainAndWaterSystem.js';
import { buildDioramaClusters, minDistToRoads } from '../world/dioramaClusters.js';

export const ML = 'Mộc Lão';
export const TN = 'Tiểu Nguyệt';
export const HD = 'Hắc Đao Phủ';
export const HMT = 'Huyền Minh Tử';

// Deterministic organic world-scale layout (NO rectangular 5x2 grid!)
// Each continent has its own tectonic center, unique aspect ratio, rotation, & jagged silhouette.
const CONTINENT_LAYOUTS = [
  // Row 0 (Northern Hemisphere — staggered organically across the Great Ocean)
  {
    id: 0, col: 0, row: 0,
    anchorX: 13800, anchorY: 11800,
    aspectX: 1.28, aspectY: 0.86, rot: 0.08,
    archetype: 'delta_bays', // Broad delta continent covering Thiên Thành (0..1600) cleanly on NW dry heartland
    bendX: 0.06, bendY: 0.08,
  },
  {
    id: 1, col: 1, row: 0,
    anchorX: 64200, anchorY: 22600,
    aspectX: 0.78, aspectY: 1.32, rot: -0.24,
    archetype: 'fjord_claws', // Tall vertical emerald landmass with western fjord & jagged forest claws
    bendX: 0.14, bendY: -0.05,
  },
  {
    id: 2, col: 2, row: 0,
    anchorX: 116800, anchorY: 17400,
    aspectX: 1.38, aspectY: 0.80, rot: 0.15,
    archetype: 'crescent_arc', // Sweeping curved sea-arc / parabolic lagoon continent
    bendX: 0.04, bendY: 0.22,
  },
  {
    id: 3, col: 3, row: 0,
    anchorX: 169200, anchorY: 25400,
    aspectX: 0.92, aspectY: 1.12, rot: 0.42,
    archetype: 'branched_hcmc', // Complex 4-pronged branched silhouette (like Ho Chi Minh City map)
    bendX: -0.10, bendY: 0.08,
  },
  {
    id: 4, col: 4, row: 0,
    anchorX: 221800, anchorY: 20400,
    aspectX: 1.18, aspectY: 0.92, rot: -0.32,
    archetype: 'winged_lotus', // Asymmetric celestial highland with northern spire cape & eastern harbor bay
    bendX: 0.08, bendY: -0.12,
  },
  // Row 1 (Southern Hemisphere — separated by vast 20,000–35,000 px open Great Ocean!)
  {
    id: 5, col: 0, row: 1,
    anchorX: 24800, anchorY: 80400,
    aspectX: 1.44, aspectY: 0.76, rot: 0.14,
    archetype: 'dune_horn', // Sweeping wide horizontal desert massif tapering into curved dune horn
    bendX: -0.06, bendY: -0.18,
  },
  {
    id: 6, col: 1, row: 1,
    anchorX: 74800, anchorY: 82200,
    aspectX: 0.76, aspectY: 1.36, rot: 0.26,
    archetype: 'dragon_fangs', // Tall serrated obsidian peninsula with deep crimson lava-bay
    bendX: -0.16, bendY: 0.06,
  },
  {
    id: 7, col: 2, row: 1,
    anchorX: 124600, anchorY: 76800,
    aspectX: 1.10, aspectY: 0.96, rot: -0.38,
    archetype: 'serpent_s', // Twisted S-shaped abyssal continent with opposing deep coves
    bendX: 0.18, bendY: -0.14,
  },
  {
    id: 8, col: 3, row: 1,
    anchorX: 175800, anchorY: 83600,
    aspectX: 1.36, aspectY: 0.80, rot: -0.20,
    archetype: 'camau_cape', // Broad glacial massif tapering into long dramatic peninsula (Cà Mau style)
    bendX: 0.10, bendY: 0.16,
  },
  {
    id: 9, col: 4, row: 1,
    anchorX: 224400, anchorY: 78200,
    aspectX: 0.90, aspectY: 1.14, rot: 0.34,
    archetype: 'divine_crown', // Majestic asymmetric 5-cape star continent in the far cosmic ocean
    bendX: -0.08, bendY: 0.10,
  },
];

// Backward-compatible helper returning organic continent origin
export const regionOrigin = (col, row) => {
  const idx = row * COLS + col;
  const lay = CONTINENT_LAYOUTS[idx] || CONTINENT_LAYOUTS[0];
  return { x: Math.max(0, Math.round(lay.anchorX - ZONE_W / 2)), y: Math.max(0, Math.round(lay.anchorY - ZONE_H / 2)) };
};

// 10 Biomes — 12-realm scaling (lv 1 -> 81+), EVERY organic continent strictly >= 588,060,000 px² playable area!
const REGION_DEFS = [
  {
    id: 0, col: 0, row: 0, name: 'Thảo Nguyên', city: 'Thiên Thành', rec: 'Luyện Khí (1–9)', minLv: 1, maxLv: 8,
    bg: '#5a7d4a', accent: '#c9bfa5', road: '#b8a98a', bridge: 'bridge_wood',
    tiles: ['tile_grass_1', 'tile_grass_2'], cityTile: 'tile_city_stone',
    trees: ['prop_tree_green', 'prop_tree_ancient', 'prop_tree_pine', 'prop_tree_bamboo'],
    clutter: ['prop_grass_tuft', 'prop_bush_green', 'prop_flowers', 'prop_rock_cluster', 'prop_fallen_log'],
    mountains: ['prop_mountain_peak', 'prop_mountain_ridge', 'prop_cliff_rock'],
    waterColor: '#2498ba', deepWater: '#135b7a', shallowWater: '#5cd3d6', weather: 'firefly',
    beasts: [
      ['beast_green_wolf', 'Sói Hồn Thú Xanh', 0],
      ['beast_spirit_deer', 'Hươu Linh Giác', 0],
      ['beast_silver_wolf_king', 'Sói Chúa Bạch Ngân', 1],
    ],
  },
  {
    id: 1, col: 1, row: 0, name: 'Rừng Tai Ương', city: 'Mộc Trấn', rec: 'Trúc Cơ (10–18)', minLv: 10, maxLv: 18,
    bg: '#2c4434', accent: '#423a52', road: '#6d6253', bridge: 'bridge_wood',
    tiles: ['tile_forest'], cityTile: 'tile_city_stone',
    trees: ['prop_tree_ancient', 'prop_tree_pine', 'prop_tree_green', 'prop_moss_rock'],
    clutter: ['prop_grass_tuft', 'prop_bush_green', 'prop_fallen_log', 'prop_rock_cluster'],
    mountains: ['prop_mountain_ridge', 'prop_cliff_rock'],
    waterColor: '#2f5f68', deepWater: '#1a3840', shallowWater: '#58979c', weather: 'mist',
    beasts: [
      ['beast_poison_spider', 'Nhện Độc Ngàn Năm', 0],
      ['beast_python', 'Mãng Xà Rừng Sâu', 1],
      ['beast_treant', 'Cổ Thụ Yêu', 1],
    ],
  },
  {
    id: 2, col: 2, row: 0, name: 'Thủy Động', city: 'Linh Thủy Thành', rec: 'Kim Đan (19–27)', minLv: 19, maxLv: 27,
    bg: '#225964', accent: '#2d7584', road: '#7db4bd', bridge: 'bridge_jade',
    tiles: ['tile_water_cave'], cityTile: 'tile_city_stone',
    trees: ['prop_moss_rock', 'prop_abyss_crystal', 'prop_tree_bamboo'],
    clutter: ['prop_rock_cluster', 'prop_grass_tuft', 'prop_reeds'],
    mountains: ['prop_cliff_rock', 'prop_mountain_peak'],
    waterColor: '#1ab8cf', deepWater: '#0d6f8c', shallowWater: '#75edf2', weather: 'spark',
    beasts: [
      ['beast_water_dragon', 'Giao Long Nhỏ', 1],
      ['beast_jade_tortoise', 'Rùa Huyền Vũ Đá', 1],
      ['beast_crystal_fish', 'Thủy Tinh Cự Ngư', 2],
      ['beast_jade_leviathan', 'Bích Ngọc Thủy Long', 2],
    ],
  },
  {
    id: 3, col: 3, row: 0, name: 'Lôi Vực', city: 'Lôi Âm Trấn', rec: 'Hóa Thần (37–45)', minLv: 37, maxLv: 45,
    bg: '#2c293d', accent: '#3d3659', road: '#5d576e', bridge: 'bridge_iron',
    tiles: ['tile_lightning'], cityTile: 'tile_city_stone',
    trees: ['prop_lightning', 'prop_rock_volcano'],
    clutter: ['prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_cliff_rock'],
    waterColor: '#3668e6', deepWater: '#1b3482', shallowWater: '#8ab4ff', weather: 'thunder',
    beasts: [
      ['beast_thunder_eagle', 'Lôi Ưng', 2],
      ['beast_thunder_panther', 'Báo Tia Chớp', 2],
      ['beast_thunder_elephant', 'Lôi Đình Cự Tượng', 2],
      ['beast_thunder_sovereign', 'Lôi Đế Thần Thú', 3],
    ],
  },
  {
    id: 4, col: 4, row: 0, name: 'Thiên Nguyên Vực', city: 'Tiên Sơn Thành', rec: 'Hợp Thể (55–63)', minLv: 55, maxLv: 63,
    bg: '#678c73', accent: '#8cb096', road: '#e6dcc8', bridge: 'bridge_jade',
    tiles: ['tile_immortal', 'tile_grass_2'], cityTile: 'tile_city_stone',
    trees: ['prop_peach', 'prop_tree_bamboo', 'prop_tree_pine'],
    clutter: ['prop_flowers', 'prop_grass_tuft', 'prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_mountain_ridge'],
    waterColor: '#3bb8d4', deepWater: '#1c7794', shallowWater: '#94edf5', weather: 'petal',
    beasts: [
      ['beast_white_tiger', 'Bạch Hổ Linh Thú', 2],
      ['beast_spirit_crane', 'Linh Hạc Tiên', 2],
      ['beast_qilin', 'Kỳ Lân Non', 3],
      ['beast_void_kirin', 'Hư Không Kỳ Lân', 3],
      ['beast_celestial_ape', 'Thiên Viên Kim Cang', 3],
    ],
  },
  {
    id: 5, col: 0, row: 1, name: 'Sa Mạc', city: 'Hoàng Sa Trấn', rec: 'Nguyên Anh (28–36)', minLv: 28, maxLv: 36,
    bg: '#c4a45e', accent: '#d9ba73', road: '#e0c994', bridge: 'bridge_desert',
    tiles: ['tile_desert'], cityTile: 'tile_city_stone',
    trees: ['prop_cactus', 'prop_palm'],
    clutter: ['prop_rock_cluster'],
    mountains: ['prop_cliff_rock', 'prop_mountain_ridge'],
    waterColor: '#259eb0', deepWater: '#156275', shallowWater: '#6ee0de', weather: 'sand',
    beasts: [
      ['beast_scorpion', 'Bọ Cạp Hỏa Diễm', 1],
      ['beast_sand_worm', 'Giun Cát Khổng Lồ', 2],
      ['beast_sphinx', 'Nhân Sư Cát Vàng', 2],
      ['beast_sand_colossus', 'Hoàng Sa Cự Nhân', 3],
    ],
  },
  {
    id: 6, col: 1, row: 1, name: 'Ma Vực', city: 'Huyết Ma Trấn', rec: 'Luyện Hư (46–54)', minLv: 46, maxLv: 54,
    bg: '#3e2636', accent: '#543040', road: '#69404b', bridge: 'bridge_iron',
    tiles: ['tile_demon'], cityTile: 'tile_city_stone',
    trees: ['prop_bone_totem', 'prop_lava_rock'],
    clutter: ['prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_cliff_rock'],
    waterColor: '#d93829', deepWater: '#80130c', shallowWater: '#ff8a3d', weather: 'ember',
    beasts: [
      ['beast_demon_imp', 'Ác Quỷ Sừng Đỏ', 2],
      ['beast_hellhound', 'Chó Địa Ngục Ba Đầu', 2],
      ['beast_lava_general', 'Ma Tướng Dung Nham', 3],
      ['beast_blood_fiend', 'Huyết Hải Ma Tôn', 3],
      ['beast_bone_emperor', 'Cốt Hoàng Bất Diệt', 3],
    ],
  },
  {
    id: 7, col: 2, row: 1, name: 'Địa Thâm Uyên', city: 'U Minh Thành', rec: 'Hợp Thể (55–63)', minLv: 55, maxLv: 63,
    bg: '#1b2036', accent: '#283052', road: '#465070', bridge: 'bridge_iron',
    tiles: ['tile_abyss'], cityTile: 'tile_city_stone',
    trees: ['prop_abyss_crystal', 'prop_rock_volcano'],
    clutter: ['prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_cliff_rock'],
    waterColor: '#1f4f9e', deepWater: '#0f2859', shallowWater: '#5a8ef0', weather: 'mist',
    beasts: [
      ['beast_shadow_wraith', 'U Minh Ảnh Ma', 2],
      ['beast_skeleton', 'Khô Lâu Chiến Sĩ', 2],
      ['beast_abyss_dragon', 'Hắc Long Địa Ngục', 3],
      ['beast_abyss_hydra', 'Thâm Uyên Cửu Đầu Xà', 3],
      ['beast_nether_reaper', 'U Minh Tử Thần', 3],
    ],
  },
  {
    id: 8, col: 3, row: 1, name: 'Băng Vực', city: 'Hàn Băng Thành', rec: 'Đại Thừa (64–72)', minLv: 64, maxLv: 72,
    bg: '#a4cce0', accent: '#c4e3f2', road: '#e1f2fa', bridge: 'bridge_ice',
    tiles: ['tile_snow'], cityTile: 'tile_city_stone',
    trees: ['prop_tree_snow', 'prop_tree_pine'],
    clutter: ['prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_cliff_rock'],
    waterColor: '#48a9d6', deepWater: '#226b96', shallowWater: '#a8e3fa', weather: 'snow',
    beasts: [
      ['beast_snowwolf', 'Tuyết Lang', 2],
      ['beast_frost_bear', 'Gấu Băng Khổng Lồ', 2],
      ['beast_ice_phoenix', 'Băng Phượng Tinh Anh', 3],
      ['beast_frost_titan', 'Hàn Băng Cự Thần', 3],
    ],
  },
  {
    id: 9, col: 4, row: 1, name: 'Thần Vực Hỗn Nguyên', city: 'Hỗn Nguyên Thần Điện', rec: 'Độ Kiếp Kỳ (73–81)', minLv: 73, maxLv: 81,
    bg: '#382557', accent: '#543878', road: '#9b7fd1', bridge: 'bridge_jade',
    tiles: ['tile_divine'], cityTile: 'tile_city_stone',
    trees: ['prop_divine_pillar', 'prop_peach', 'prop_tree_bamboo'],
    clutter: ['prop_flowers', 'prop_rock_cluster'],
    mountains: ['prop_mountain_peak', 'prop_mountain_ridge'],
    waterColor: '#9b4df0', deepWater: '#4e1c8c', shallowWater: '#d6a6ff', weather: 'divine',
    beasts: [
      ['beast_chaos_beast', 'Thần Thú Hỗn Độn', 3],
      ['beast_stone_angel', 'Thiên Sứ Cổ Đá', 3],
      ['beast_ancient_dragon', 'Cổ Long Vạn Năm', 3],
      ['beast_chaos_phoenix', 'Hỗn Độn Thần Phượng', 3],
      ['beast_star_dragon', 'Tinh Thần Thái Cổ Long', 3],
    ],
  },
];

// ============================================================================
// ORGANIC TECTONIC CONTINENT GENERATOR (100% deterministic from WORLD_SEED)
// ============================================================================
function angleWrapDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function angularGaussian(theta, center, width) {
  const d = angleWrapDiff(theta, center) / width;
  return Math.exp(-d * d);
}

export function polygonArea(pts) {
  let sum = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    sum += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  }
  return Math.abs(sum) * 0.5;
}

export function pointInPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function minDistToPolyEdges(x, y, pts) {
  let minD2 = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0], ay = pts[j][1];
    const bx = pts[i][0], by = pts[i][1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 1e-9 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d2 = (x - px) * (x - px) + (y - py) * (y - py);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

function exactPolygonSignedMargin(x, y, pts) {
  const d = minDistToPolyEdges(x, y, pts);
  return pointInPolygon(x, y, pts) ? d : -d;
}

function archetypeRadiusMod(archetype, theta, id) {
  const s1 = deterministicWorldHash(id, 11, 1, WORLD_SEED) * Math.PI * 2;
  const s2 = deterministicWorldHash(id, 23, 2, WORLD_SEED) * Math.PI * 2;
  const s3 = deterministicWorldHash(id, 37, 3, WORLD_SEED) * Math.PI * 2;
  const s4 = deterministicWorldHash(id, 53, 4, WORLD_SEED) * Math.PI * 2;

  // Multi-octave fractal coastline roughness (capes, coves, headlands)
  const fractal =
    0.11 * Math.sin(theta * 3 + s1) +
    0.085 * Math.cos(theta * 5 - s2) +
    0.062 * Math.sin(theta * 8 + s3) +
    0.042 * Math.cos(theta * 13 - s4) +
    0.026 * Math.sin(theta * 19 + s1 * 1.7);

  let macro = 1.0;
  switch (archetype) {
    case 'delta_bays':
      // Starter continent: wide NW heartland (for Thiên Thành), protruding east cape & deep south-east bay
      macro += 0.34 * angularGaussian(theta, -2.42, 0.56); // NW Thiên Thành heartland
      macro += 0.28 * angularGaussian(theta, 0.12, 0.38);  // Eastern headland
      macro += 0.24 * angularGaussian(theta, 2.05, 0.44);  // Southern emerald peninsula
      macro -= 0.32 * angularGaussian(theta, 1.08, 0.36);  // Deep SE bay
      macro -= 0.20 * angularGaussian(theta, -0.95, 0.34); // Northern cove
      break;
    case 'fjord_claws':
      // Tall twisted vertical continent with deep western fjord & 3 protruding forest claws
      macro += 0.34 * angularGaussian(theta, -1.45, 0.42);
      macro += 0.30 * angularGaussian(theta, 1.52, 0.40);
      macro += 0.26 * angularGaussian(theta, 0.25, 0.32);
      macro -= 0.38 * angularGaussian(theta, 2.85, 0.38);  // Deep western fjord
      macro -= 0.25 * angularGaussian(theta, -0.55, 0.30);
      break;
    case 'crescent_arc':
      // Sweeping parabolic crescent wrapping a turquoise southern lagoon
      macro += 0.36 * angularGaussian(theta, -0.18, 0.45);
      macro += 0.36 * angularGaussian(theta, -2.96, 0.45);
      macro += 0.16 * angularGaussian(theta, -1.55, 0.55);
      macro -= 0.44 * angularGaussian(theta, 1.55, 0.48);  // Deep southern crescent lagoon!
      break;
    case 'branched_hcmc':
      // Complex 4-branch angular silhouette (like Ho Chi Minh City map)
      macro += 0.38 * angularGaussian(theta, -2.1, 0.28);
      macro += 0.36 * angularGaussian(theta, -0.45, 0.26);
      macro += 0.40 * angularGaussian(theta, 1.15, 0.28);
      macro += 0.30 * angularGaussian(theta, 2.55, 0.30);
      macro -= 0.32 * angularGaussian(theta, -1.25, 0.24);
      macro -= 0.30 * angularGaussian(theta, 0.38, 0.24);
      macro -= 0.30 * angularGaussian(theta, 1.88, 0.24);
      break;
    case 'winged_lotus':
      // Winged highland with northern cloud-spire cape & serene eastern harbor
      macro += 0.38 * angularGaussian(theta, -1.62, 0.34);
      macro += 0.30 * angularGaussian(theta, 2.58, 0.42);
      macro += 0.28 * angularGaussian(theta, 0.72, 0.38);
      macro -= 0.34 * angularGaussian(theta, -0.25, 0.34); // Eastern celestial bay
      macro -= 0.24 * angularGaussian(theta, 1.65, 0.34);
      break;
    case 'dune_horn':
      // Wide desert massif tapering into a dramatic curved southwestern horn
      macro += 0.44 * angularGaussian(theta, 2.95, 0.36);  // Long sweeping western horn
      macro += 0.26 * angularGaussian(theta, -0.22, 0.46);
      macro -= 0.36 * angularGaussian(theta, -1.42, 0.42); // Northern desert gulf
      macro -= 0.24 * angularGaussian(theta, 1.38, 0.36);
      break;
    case 'dragon_fangs':
      // Tall volcanic obsidian peninsula with twin jagged southern fangs & eastern lava gulf
      macro += 0.36 * angularGaussian(theta, 1.18, 0.26);  // SE fang
      macro += 0.36 * angularGaussian(theta, 2.02, 0.26);  // SW fang
      macro += 0.28 * angularGaussian(theta, -1.55, 0.44);
      macro -= 0.40 * angularGaussian(theta, 1.60, 0.20);  // Deep notch between twin fangs
      macro -= 0.34 * angularGaussian(theta, -0.10, 0.36); // Eastern lava gulf
      break;
    case 'serpent_s':
      // Twisted S-shaped continent with deep opposing NW & SE coves
      macro += 0.36 * angularGaussian(theta, -0.75, 0.38);
      macro += 0.36 * angularGaussian(theta, 2.38, 0.38);
      macro -= 0.38 * angularGaussian(theta, -2.25, 0.34); // Deep NW cove
      macro -= 0.38 * angularGaussian(theta, 0.88, 0.34);  // Deep SE cove
      break;
    case 'camau_cape':
      // Broad glacial massif tapering into a dramatic narrow cape (Cà Mau style!)
      macro += 0.50 * angularGaussian(theta, 2.65, 0.28);  // Long tapering SW glacial cape
      macro += 0.24 * angularGaussian(theta, -0.55, 0.52);
      macro -= 0.34 * angularGaussian(theta, 1.42, 0.36);
      macro -= 0.28 * angularGaussian(theta, -2.18, 0.34);
      break;
    case 'divine_crown':
    default:
      // Asymmetric 5-cape star landmass
      macro += 0.34 * angularGaussian(theta, -1.57, 0.26);
      macro += 0.32 * angularGaussian(theta, -0.32, 0.26);
      macro += 0.35 * angularGaussian(theta, 0.92, 0.26);
      macro += 0.30 * angularGaussian(theta, 2.15, 0.26);
      macro += 0.26 * angularGaussian(theta, -2.75, 0.28);
      macro -= 0.26 * angularGaussian(theta, 0.30, 0.22);
      macro -= 0.28 * angularGaussian(theta, 1.54, 0.22);
      macro -= 0.24 * angularGaussian(theta, -0.95, 0.22);
      break;
  }

  return Math.max(0.42, macro + fractal);
}

// Kept as compatibility export
export function getCoastOutOffset(r, side, t) {
  const s = Math.max(0, Math.min(1, t));
  const seed = (r.id + 1) * 1.73 + (side === 'east' ? 0.4 : side === 'west' ? 1.9 : side === 'south' ? 3.1 : 4.7);
  return Math.sin(s * Math.PI * 5 + seed) * 110 + Math.cos(s * Math.PI * 9 - seed) * 55;
}

function buildOrganicContinentPolygon(layout) {
  const N = 120;
  const baseR = 14200; // Initial mean radius -> area ~630M px² before exact normalization
  const cosR = Math.cos(layout.rot);
  const sinR = Math.sin(layout.rot);

  // Subtle deterministic WORLD_SEED aspect jitter (±5%) so proportions are genuinely seeded
  const jx = 1 + (deterministicWorldHash(layout.id, 71, 5, WORLD_SEED) - 0.5) * 0.10;
  const jy = 1 + (deterministicWorldHash(layout.id, 89, 6, WORLD_SEED) - 0.5) * 0.10;
  const sx = layout.aspectX * jx;
  const sy = layout.aspectY * jy;

  let pts = [];
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2 - Math.PI;
    const rMod = archetypeRadiusMod(layout.archetype, theta, layout.id);
    let lx = Math.cos(theta) * baseR * sx * rMod;
    let ly = Math.sin(theta) * baseR * sy * rMod;

    // Gentle non-self-intersecting tectonic curvature (gives authentic crescent/S-curve arc feel)
    const nx = lx / (baseR * 1.4);
    const ny = ly / (baseR * 1.4);
    lx += (layout.bendX || 0) * baseR * (ny * ny - 0.35);
    ly += (layout.bendY || 0) * baseR * (nx * nx - 0.35);

    // Apply unique continent tectonic rotation
    const rx = lx * cosR - ly * sinR;
    const ry = lx * sinR + ly * cosR;
    pts.push([layout.anchorX + rx, layout.anchorY + ry]);
  }

  // Exact Shoelace area normalization: mathematically guarantee playable land area >= 104% of ZONE_W * ZONE_H!
  const targetMinArea = MIN_CONTINENT_LAND_AREA * 1.04;
  const curArea = polygonArea(pts);
  if (curArea < targetMinArea) {
    const scale = Math.sqrt(targetMinArea / Math.max(1, curArea));
    pts = pts.map(([px, py]) => [
      layout.anchorX + (px - layout.anchorX) * scale,
      layout.anchorY + (py - layout.anchorY) * scale,
    ]);
  }

  // Starter Continent (Region 0 — Thảo Nguyên): guarantee Thiên Thành (0..1600, 0..1600),
  // Homestead/Sect gates (1620..1740), Gather Nodes & Tribulation Ground (2450, 1120) lie 100% deep inside dry land!
  if (layout.id === 0) {
    const guardPoints = [
      [-420, -420], [3200, -420], [-420, 2750], [3150, 2550],
    ];
    for (let pass = 0; pass < 2; pass++) {
      for (const [gx, gy] of guardPoints) {
        if (exactPolygonSignedMargin(gx, gy, pts) < 380) {
          const gAng = Math.atan2(gy - layout.anchorY, gx - layout.anchorX);
          const gDist = Math.hypot(gx - layout.anchorX, gy - layout.anchorY) + 650;
          for (let i = 0; i < pts.length; i++) {
            const pAng = Math.atan2(pts[i][1] - layout.anchorY, pts[i][0] - layout.anchorX);
            const w = angularGaussian(pAng, gAng, 0.34);
            if (w > 0.08) {
              const curD = Math.hypot(pts[i][0] - layout.anchorX, pts[i][1] - layout.anchorY);
              const wantD = Math.max(curD, curD + (gDist - curD) * w);
              pts[i][0] = layout.anchorX + Math.cos(pAng) * wantD;
              pts[i][1] = layout.anchorY + Math.sin(pAng) * wantD;
            }
          }
        }
      }
    }
  } else {
    // Clamp non-starter continents comfortably inside the Great Ocean borders so sea wraps every coast
    const margin = 2200;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    let shiftX = 0, shiftY = 0;
    if (minX < margin) shiftX = margin - minX;
    else if (maxX > WORLD_W - margin) shiftX = (WORLD_W - margin) - maxX;
    if (minY < margin) shiftY = margin - minY;
    else if (maxY > WORLD_H - margin) shiftY = (WORLD_H - margin) - maxY;
    if (shiftX || shiftY) {
      pts = pts.map(([px, py]) => [px + shiftX, py + shiftY]);
    }
  }

  return pts.map(([px, py]) => [Math.round(px), Math.round(py)]);
}

// Build fast 28×28 coarse SDF lookup grid per continent so 95%+ of getLandSignedMargin() queries run in O(1)!
function buildCoarseSdfGrid(poly, minX, minY, maxX, maxY, gridN = 28) {
  const pad = 750;
  const gx0 = minX - pad;
  const gy0 = minY - pad;
  const gw = (maxX - minX) + pad * 2;
  const gh = (maxY - minY) + pad * 2;
  const stepX = gw / gridN;
  const stepY = gh / gridN;
  const cellDiag = Math.hypot(stepX, stepY) * 0.72 + 120;
  const data = new Float32Array(gridN * gridN);

  for (let iy = 0; iy < gridN; iy++) {
    const cy = gy0 + (iy + 0.5) * stepY;
    for (let ix = 0; ix < gridN; ix++) {
      const cx = gx0 + (ix + 0.5) * stepX;
      data[iy * gridN + ix] = exactPolygonSignedMargin(cx, cy, poly);
    }
  }

  // Also locate the deepest interior point (Pole of Inaccessibility) for rock-solid city & label placement!
  let bestX = (minX + maxX) * 0.5;
  let bestY = (minY + maxY) * 0.5;
  let bestM = -Infinity;
  for (let iy = 0; iy < gridN; iy++) {
    const cy = gy0 + (iy + 0.5) * stepY;
    for (let ix = 0; ix < gridN; ix++) {
      const m = data[iy * gridN + ix];
      if (m > bestM) {
        bestM = m;
        bestX = gx0 + (ix + 0.5) * stepX;
        bestY = cy;
      }
    }
  }

  return {
    gridN, gx0, gy0, gw, gh, stepX, stepY, cellDiag, data,
    safeCenterX: Math.round(bestX),
    safeCenterY: Math.round(bestY),
    maxInteriorMargin: bestM,
  };
}

function evalContinentSignedMargin(r, x, y) {
  const s = r._sdf;
  if (x < s.gx0 || x > s.gx0 + s.gw || y < s.gy0 || y > s.gy0 + s.gh) return -1e9;
  const ix = Math.max(0, Math.min(s.gridN - 1, Math.floor((x - s.gx0) / s.stepX)));
  const iy = Math.max(0, Math.min(s.gridN - 1, Math.floor((y - s.gy0) / s.stepY)));
  const approx = s.data[iy * s.gridN + ix];
  if (Math.abs(approx) > s.cellDiag) return approx;
  return exactPolygonSignedMargin(x, y, r.landPoly);
}

// Build all 10 Organic Continents first
export const REGIONS = REGION_DEFS.map((d) => {
  const layout = CONTINENT_LAYOUTS[d.id] || CONTINENT_LAYOUTS[0];
  const landPoly = buildOrganicContinentPolygon(layout);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, py] of landPoly) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const bx = Math.max(0, minX);
  const by = Math.max(0, minY);
  const bw = Math.max(1000, maxX - bx);
  const bh = Math.max(1000, maxY - by);
  const sdf = buildCoarseSdfGrid(landPoly, minX, minY, maxX, maxY, 28);
  const landArea = Math.round(polygonArea(landPoly));

  const isStarter = d.id === 0;
  const cityRect = isStarter
    ? { x: 0, y: 0, w: CW, h: CW }
    : { x: Math.round(sdf.safeCenterX - 360), y: Math.round(sdf.safeCenterY - 290), w: 720, h: 580 };
  const tpX = isStarter ? 560 : cityRect.x + 230;
  const tpY = isStarter ? 560 : cityRect.y + 270;
  const veinX = isStarter ? 450 : cityRect.x + 480;
  const veinY = isStarter ? 820 : cityRect.y + 270;

  return {
    ...d,
    archetype: layout.archetype,
    x: bx,
    y: by,
    w: bw,
    h: bh,
    bounds: { minX, maxX, minY, maxY },
    aspectRatio: Number((bw / Math.max(1, bh)).toFixed(3)),
    landArea,
    safeCenterX: sdf.safeCenterX,
    safeCenterY: sdf.safeCenterY,
    labelX: sdf.safeCenterX,
    labelY: sdf.safeCenterY,
    cityRect,
    tp: { x: tpX, y: tpY, r: 54 },
    cityVein: { x: veinX, y: veinY, r: 72 },
    landPoly,
    _sdf: sdf,
  };
});

// ============================================================================
// VAST GREAT OCEAN STEPPING-STONE ISLETS & SEA-LANE ROUTES (For Khinh Công Hopping)
// ============================================================================
export const OCEAN_ROUTES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [5, 6], [6, 7], [7, 8], [8, 9],
  [0, 5], [1, 6], [2, 7], [3, 8], [4, 9],
];

function makeOrganicIslet(id, cx, cy, rx, ry, seed, bg, regionId, isSteppingStone = true, routeId = null) {
  const pts = [];
  const N = 22;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    const wob = 1 + 0.18 * Math.sin(a * 2 + seed) + 0.11 * Math.cos(a * 3 - seed * 1.4) + 0.06 * Math.sin(a * 5 + seed);
    pts.push([Math.round(cx + Math.cos(a) * rx * wob), Math.round(cy + Math.sin(a) * ry * wob)]);
  }
  return {
    id, cx: Math.round(cx), cy: Math.round(cy), rx, ry, seed, pts, bg, regionId,
    isSteppingStone, routeId,
  };
}

export const SEA_ISLETS = [];
export const SEA_LANE_PATHS = [];

// Generate curved stepping-stone transfer islet chains along every inter-continent ocean route
// Spaced ~1,650 px apart so Khinh Công (range ~3,300 px/bar) can island-hop & recharge safely across the vast ocean!
for (let rIdx = 0; rIdx < OCEAN_ROUTES.length; rIdx++) {
  const [idA, idB] = OCEAN_ROUTES[rIdx];
  const rA = REGIONS[idA];
  const rB = REGIONS[idB];
  let bestA = rA.landPoly[0];
  let bestB = rB.landPoly[0];
  let bestD = Infinity;
  // Subsample stride 2 on 120-vertex polygons -> 3,600 checks/route = instant!
  for (let i = 0; i < rA.landPoly.length; i += 2) {
    const pa = rA.landPoly[i];
    for (let j = 0; j < rB.landPoly.length; j += 2) {
      const pb = rB.landPoly[j];
      const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
      if (d < bestD) { bestD = d; bestA = pa; bestB = pb; }
    }
  }

  const hopTarget = 1750; // Comfortably below Khinh Công single-bar range (~3,300 px)
  const steps = Math.max(2, Math.ceil(bestD / hopTarget));
  const dx = bestB[0] - bestA[0];
  const dy = bestB[1] - bestA[1];
  const len = Math.max(1, bestD);
  const perpX = -dy / len;
  const perpY = dx / len;
  const curveAmp = Math.min(1800, bestD * 0.10) * ((rIdx % 2 === 0) ? 1 : -1);

  const lanePts = [[bestA[0], bestA[1]]];
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const arc = Math.sin(t * Math.PI) * curveAmp;
    const jx = (deterministicWorldHash(rIdx, s, 901, WORLD_SEED) - 0.5) * 280;
    const jy = (deterministicWorldHash(rIdx, s, 902, WORLD_SEED) - 0.5) * 280;
    const cx = bestA[0] + dx * t + perpX * arc + jx;
    const cy = bestA[1] + dy * t + perpY * arc + jy;

    // Only place stepping-stone islet where there is open sea (never colliding with a continent)
    let nearContinent = false;
    for (const rr of REGIONS) {
      if (evalContinentSignedMargin(rr, cx, cy) > -480) { nearContinent = true; break; }
    }
    if (nearContinent) continue;

    const rx = 250 + Math.round(deterministicWorldHash(rIdx, s, 903, WORLD_SEED) * 140);
    const ry = 220 + Math.round(deterministicWorldHash(rIdx, s, 904, WORLD_SEED) * 130);
    const seed = (rIdx * 13 + s * 7 + 1) * 1.43;
    SEA_ISLETS.push(makeOrganicIslet(
      `islet_route_${idA}_${idB}_${s}`,
      cx, cy, rx, ry, seed,
      t < 0.5 ? rA.bg : rB.bg,
      t < 0.5 ? rA.id : rB.id,
      true,
      `${idA}_${idB}`,
    ));
    lanePts.push([Math.round(cx), Math.round(cy)]);
  }
  lanePts.push([bestB[0], bestB[1]]);
  SEA_LANE_PATHS.push({ from: idA, to: idB, distance: Math.round(bestD), points: lanePts });
}

// Sprinkle additional scenic coastal coral atolls & decorative islets near continent coves
for (const r of REGIONS) {
  for (let k = 0; k < 3; k++) {
    const vIdx = Math.floor(deterministicWorldHash(r.id, k, 950, WORLD_SEED) * r.landPoly.length);
    const pt = r.landPoly[vIdx];
    const dirX = pt[0] - r.safeCenterX;
    const dirY = pt[1] - r.safeCenterY;
    const dLen = Math.max(1, Math.hypot(dirX, dirY));
    const offset = 950 + deterministicWorldHash(r.id, k, 951, WORLD_SEED) * 1100;
    const cx = pt[0] + (dirX / dLen) * offset;
    const cy = pt[1] + (dirY / dLen) * offset;
    if (cx < 900 || cx > WORLD_W - 900 || cy < 900 || cy > WORLD_H - 900) continue;
    let clear = true;
    for (const rr of REGIONS) {
      if (evalContinentSignedMargin(rr, cx, cy) > -420) { clear = false; break; }
    }
    if (!clear) continue;
    if (SEA_ISLETS.some((isl) => Math.hypot(isl.cx - cx, isl.cy - cy) < 900)) continue;
    SEA_ISLETS.push(makeOrganicIslet(
      `islet_coast_${r.id}_${k}`,
      cx, cy,
      195 + Math.round(deterministicWorldHash(r.id, k, 952, WORLD_SEED) * 115),
      175 + Math.round(deterministicWorldHash(r.id, k, 953, WORLD_SEED) * 110),
      (r.id * 9 + k * 5 + 3) * 1.19,
      r.bg,
      r.id,
      false,
      null,
    ));
  }
}

// ============================================================================
// EXACT LAND / BEACH / SHALLOW / DEEP SEA QUERIES (100% MATCHING landPoly!)
// ============================================================================
export const SHALLOW_SEA_DEPTH = 95;
export const BEACH_WIDTH = 175;

export function getLandSignedMargin(x, y) {
  let best = -1e9;
  for (let i = 0; i < REGIONS.length; i++) {
    const r = REGIONS[i];
    const m = evalContinentSignedMargin(r, x, y);
    if (m > best) best = m;
  }
  for (let i = 0; i < SEA_ISLETS.length; i++) {
    const isl = SEA_ISLETS[i];
    const dx = x - isl.cx;
    const dy = y - isl.cy;
    if (Math.abs(dx) > isl.rx * 1.48 + 140 || Math.abs(dy) > isl.ry * 1.48 + 140) continue;
    const a = Math.atan2(dy, dx);
    const wob = 1 + 0.18 * Math.sin(a * 2 + isl.seed) + 0.11 * Math.cos(a * 3 - isl.seed * 1.4) + 0.06 * Math.sin(a * 5 + isl.seed);
    const ex = isl.rx * wob;
    const ey = isl.ry * wob;
    const norm = Math.sqrt((dx * dx) / (ex * ex) + (dy * dy) / (ey * ey));
    const avgR = (ex + ey) * 0.5;
    const margin = (1 - norm) * avgR;
    if (margin > best) best = margin;
  }
  return best;
}

export function getSeaZoneAt(x, y) {
  const m = getLandSignedMargin(x, y);
  if (m >= BEACH_WIDTH) return 'land';
  if (m >= 0) return 'beach';
  if (m >= -SHALLOW_SEA_DEPTH) return 'shallow';
  return 'deep_sea';
}

export function isPointInDeepSea(x, y, pad = 0) {
  return getLandSignedMargin(x, y) < -(SHALLOW_SEA_DEPTH - pad);
}

// Snap any preferred coordinate strictly onto dry interior land of a given continent (0% sea spawns!)
export function snapToSafeInteriorLand(regionId, prefX, prefY, minInset = 420, avoidCityPad = 0, avoidWaterPad = 85) {
  const r = REGIONS[Math.max(0, Math.min(REGIONS.length - 1, regionId | 0))] || REGIONS[0];
  const isOk = (cx, cy) => {
    if (evalContinentSignedMargin(r, cx, cy) < minInset) return false;
    if (avoidCityPad > 0) {
      const c = r.cityRect;
      if (cx >= c.x - avoidCityPad && cx <= c.x + c.w + avoidCityPad &&
          cy >= c.y - avoidCityPad && cy <= c.y + c.h + avoidCityPad) return false;
    }
    if (avoidWaterPad > 0 && (WATERS.length > 0 || RIVERS.length > 0) && isPointInWater(cx, cy, avoidWaterPad)) return false;
    return true;
  };
  if (isOk(prefX, prefY)) return { x: Math.round(prefX), y: Math.round(prefY) };

  // Pull smoothly toward continent's verified interior heartland along the vector
  const vx = r.safeCenterX - prefX;
  const vy = r.safeCenterY - prefY;
  for (let step = 1; step <= 24; step++) {
    const t = step / 24;
    const cx = prefX + vx * t;
    const cy = prefY + vy * t;
    if (isOk(cx, cy)) return { x: Math.round(cx), y: Math.round(cy) };
  }
  // Golden-angle spiral around safeCenterX/Y if direct ray crosses city/lake
  for (let k = 1; k <= 64; k++) {
    const rad = 520 + k * 210;
    const ang = k * 2.399963;
    const cx = r.safeCenterX + Math.cos(ang) * rad;
    const cy = r.safeCenterY + Math.sin(ang) * rad;
    if (isOk(cx, cy)) return { x: Math.round(cx), y: Math.round(cy) };
  }
  return { x: r.safeCenterX, y: r.safeCenterY };
}

export function getRegionAt(x, y) {
  let best = null;
  let bestM = -Infinity;
  for (const r of REGIONS) {
    const m = evalContinentSignedMargin(r, x, y);
    if (m >= -SHALLOW_SEA_DEPTH && m > bestM) {
      bestM = m;
      best = r;
    }
  }
  if (best) return best;
  let nearest = REGIONS[0], bd = Infinity;
  for (const r of REGIONS) {
    const d = Math.hypot(x - r.safeCenterX, y - r.safeCenterY);
    if (d < bd) { bd = d; nearest = r; }
  }
  return nearest;
}

export const inCity = (x, y) => REGIONS.some((r) => x >= r.cityRect.x && x <= r.cityRect.x + r.cityRect.w && y >= r.cityRect.y && y <= r.cityRect.y + r.cityRect.h);

export function getBlockingCityRect(x, y, pad = 28) {
  for (const r of REGIONS) {
    const c = r.cityRect;
    if (x >= c.x - pad && x <= c.x + c.w + pad && y >= c.y - pad && y <= c.y + c.h + pad) {
      return { region: r, rect: c };
    }
  }
  return null;
}

export const zoneName = (x, y) => {
  if (isPointInDeepSea(x, y, 0)) return 'Biển Lớn Vô Tận';
  for (const r of REGIONS) {
    if (x >= r.cityRect.x && x <= r.cityRect.x + r.cityRect.w && y >= r.cityRect.y && y <= r.cityRect.y + r.cityRect.h) return r.city;
  }
  // Check if standing on a Great Ocean Stepping-Stone Islet
  for (const isl of SEA_ISLETS) {
    if (Math.hypot(x - isl.cx, y - isl.cy) <= Math.max(isl.rx, isl.ry) * 1.25) {
      return isl.isSteppingStone ? 'Đảo Trạm Trung Chuyển' : 'Đảo San Hô Biển Lớn';
    }
  }
  const r = getRegionAt(x, y);
  if (getSeaZoneAt(x, y) === 'beach' || getSeaZoneAt(x, y) === 'shallow') return `Bãi Biển ${r.name}`;
  const sb = getSubBiomeAt(x, y);
  if (sb && sb.name) return `${sb.name} (${r.name})`;
  return r.name;
};

// Legacy empty compatibility exports (dark chasms & static bridges fully replaced by Great Ocean & Stepping-Stone Islets)
export const BRIDGES = [];
export const CHASM_RECTS = [];
export const BRIDGE_RAILS = [];

// ============================================================================
// UPGRADE 1: NESTED SUB-BIOMES (32 Deterministic Micro-Ecosystems across 10 Continents)
// ============================================================================
const SUB_BIOME_PALETTES = {
  village_terrace: { tint: 'rgba(182, 168, 92, 0.24)', mapTint: '#8da456', pattern: 'terrace' },
  flower_hill: { tint: 'rgba(244, 152, 186, 0.22)', mapTint: '#7db86c', pattern: 'flower' },
  river_valley: { tint: 'rgba(64, 166, 138, 0.20)', mapTint: '#4d9676', pattern: 'lush' },
  dark_forest: { tint: 'rgba(18, 42, 34, 0.42)', mapTint: '#1f3a2c', pattern: 'canopy' },
  bamboo_grove: { tint: 'rgba(72, 148, 84, 0.24)', mapTint: '#4f8c56', pattern: 'bamboo' },
  toxic_swamp: { tint: 'rgba(84, 54, 108, 0.38)', mapTint: '#443554', pattern: 'swamp' },
  spirit_spring: { tint: 'rgba(68, 212, 224, 0.22)', mapTint: '#369ca8', pattern: 'spirit' },
  crystal_forest: { tint: 'rgba(116, 86, 224, 0.26)', mapTint: '#4e428c', pattern: 'crystal' },
  thunder_plains: { tint: 'rgba(66, 72, 142, 0.30)', mapTint: '#3a3b6e', pattern: 'thunder' },
  scorching_dunes: { tint: 'rgba(232, 148, 56, 0.26)', mapTint: '#d69c4a', pattern: 'dunes' },
  desert_oasis: { tint: 'rgba(72, 168, 102, 0.34)', mapTint: '#529c68', pattern: 'lush' },
  lava_rift: { tint: 'rgba(196, 46, 28, 0.34)', mapTint: '#7a2420', pattern: 'lava' },
  frozen_tundra: { tint: 'rgba(198, 232, 250, 0.28)', mapTint: '#9ac6de', pattern: 'snow' },
  frozen_lake: { tint: 'rgba(136, 212, 246, 0.34)', mapTint: '#79bcdb', pattern: 'ice' },
  snow_village: { tint: 'rgba(232, 222, 198, 0.26)', mapTint: '#b9cad4', pattern: 'terrace' },
  ancient_battlefield: { tint: 'rgba(92, 68, 64, 0.34)', mapTint: '#523e3a', pattern: 'ruin' },
  supernatural_sanctuary: { tint: 'rgba(164, 114, 248, 0.26)', mapTint: '#6b47a8', pattern: 'spirit' },
};

const RAW_SUB_BIOMES = [
  // Region 0 — Thảo Nguyên (4 distinct ecosystems: Terraced Village, Flower Hill, River Valley, Dangerous Dark Forest!)
  { id: 'r0_village_terrace', regionId: 0, kind: 'village_terrace', name: 'Làng Thanh Khê & Ruộng Bậc Thang', dangerTier: 1, abs: true, ox: 2650, oy: 2950, rx: 2450, ry: 2150 },
  { id: 'r0_flower_hill', regionId: 0, kind: 'flower_hill', name: 'Đồi Hoa Linh Điệp', dangerTier: 1, abs: true, ox: 6400, oy: 2700, rx: 3100, ry: 2550 },
  { id: 'r0_river_valley', regionId: 0, kind: 'river_valley', name: 'Thung Lũng Bích Khê', dangerTier: 1, abs: true, ox: 8200, oy: 8400, rx: 3300, ry: 2700 },
  { id: 'r0_dark_forest', regionId: 0, kind: 'dark_forest', name: 'Rừng Rậm Hắc Lâm', dangerTier: 3, ox: 4200, oy: 2600, rx: 4700, ry: 3900 },

  // Region 1 — Rừng Tai Ương
  { id: 'r1_toxic_swamp', regionId: 1, kind: 'toxic_swamp', name: 'Đầm Lầy Độc Chướng', dangerTier: 3, ox: -3400, oy: 4200, rx: 4200, ry: 3600 },
  { id: 'r1_dark_forest', regionId: 1, kind: 'dark_forest', name: 'Rừng Cổ Thụ U Tịch', dangerTier: 3, ox: 3200, oy: -3800, rx: 4300, ry: 3700 },
  { id: 'r1_bamboo_grove', regionId: 1, kind: 'bamboo_grove', name: 'Rừng Trúc Thanh U', dangerTier: 1, ox: 2600, oy: 3600, rx: 3400, ry: 3100 },

  // Region 2 — Thủy Động
  { id: 'r2_spirit_spring', regionId: 2, kind: 'spirit_spring', name: 'Hồ Linh Tuyền Bích Ngọc', dangerTier: 1, ox: -4200, oy: -2200, rx: 3600, ry: 2900 },
  { id: 'r2_lotus_marsh', regionId: 2, kind: 'river_valley', name: 'Đầm Sen Cổ Thủy', dangerTier: 2, ox: 3900, oy: -2400, rx: 3700, ry: 2900 },
  { id: 'r2_crystal_grotto', regionId: 2, kind: 'crystal_forest', name: 'Động Tinh Thể Thủy Lam', dangerTier: 3, ox: 3200, oy: 3100, rx: 3500, ry: 2800 },

  // Region 3 — Lôi Vực
  { id: 'r3_thunder_plains', regionId: 3, kind: 'thunder_plains', name: 'Bình Nguyên Lôi Tích Điện', dangerTier: 3, ox: -3600, oy: -3200, rx: 4300, ry: 3800 },
  { id: 'r3_crystal_forest', regionId: 3, kind: 'crystal_forest', name: 'Rừng Tinh Thể Lôi Quang', dangerTier: 3, ox: 3800, oy: -2800, rx: 3800, ry: 3400 },
  { id: 'r3_ancient_battlefield', regionId: 3, kind: 'ancient_battlefield', name: 'Cổ Chiến Trường Lôi Phạt', dangerTier: 3, ox: 2400, oy: 4100, rx: 3900, ry: 3500 },

  // Region 4 — Thiên Nguyên Vực
  { id: 'r4_flower_hill', regionId: 4, kind: 'flower_hill', name: 'Đồi Hoa Đào Tiên Cảnh', dangerTier: 1, ox: -4100, oy: -2800, rx: 3900, ry: 3200 },
  { id: 'r4_bamboo_grove', regionId: 4, kind: 'bamboo_grove', name: 'Rừng Trúc Tụ Linh', dangerTier: 2, ox: 3800, oy: -2600, rx: 3600, ry: 3100 },
  { id: 'r4_spirit_spring', regionId: 4, kind: 'spirit_spring', name: 'Suối Tiên Thiên Nguyên', dangerTier: 2, ox: -3200, oy: 3600, rx: 3600, ry: 3100 },
  { id: 'r4_supernatural', regionId: 4, kind: 'supernatural_sanctuary', name: 'Thánh Địa Linh Khí', dangerTier: 3, ox: 3400, oy: 3500, rx: 3900, ry: 3300 },

  // Region 5 — Sa Mạc
  { id: 'r5_scorching_dunes', regionId: 5, kind: 'scorching_dunes', name: 'Cồn Cát Cháy Rực', dangerTier: 2, ox: -4800, oy: 1800, rx: 4800, ry: 3400 },
  { id: 'r5_desert_oasis', regionId: 5, kind: 'desert_oasis', name: 'Ốc Đảo Bích Thủy', dangerTier: 1, ox: 2600, oy: 1850, rx: 2800, ry: 2300 },
  { id: 'r5_ancient_battlefield', regionId: 5, kind: 'ancient_battlefield', name: 'Nghĩa Địa Cổ Long Cát', dangerTier: 3, ox: 4600, oy: -2500, rx: 4100, ry: 3200 },

  // Region 6 — Ma Vực
  { id: 'r6_lava_rift', regionId: 6, kind: 'lava_rift', name: 'Khe Dung Nham Hỏa Ngục', dangerTier: 3, ox: -2800, oy: -4200, rx: 3900, ry: 3800 },
  { id: 'r6_toxic_swamp', regionId: 6, kind: 'toxic_swamp', name: 'Đầm Huyết Chướng', dangerTier: 3, ox: 3100, oy: 3600, rx: 3700, ry: 3500 },
  { id: 'r6_ancient_battlefield', regionId: 6, kind: 'ancient_battlefield', name: 'Cổ Chiến Trường Ma Sát', dangerTier: 3, ox: -2900, oy: 4100, rx: 3900, ry: 3600 },

  // Region 7 — Địa Thâm Uyên
  { id: 'r7_toxic_swamp', regionId: 7, kind: 'toxic_swamp', name: 'U Cốc Độc Vụ', dangerTier: 3, ox: -3800, oy: 3100, rx: 3900, ry: 3400 },
  { id: 'r7_crystal_forest', regionId: 7, kind: 'crystal_forest', name: 'Rừng Tinh Thể Hắc Diệu', dangerTier: 3, ox: 3900, oy: -2900, rx: 4100, ry: 3500 },
  { id: 'r7_ancient_battlefield', regionId: 7, kind: 'ancient_battlefield', name: 'Vực Xương Bất Diệt', dangerTier: 3, ox: 2800, oy: 3700, rx: 3800, ry: 3400 },

  // Region 8 — Băng Vực
  { id: 'r8_frozen_tundra', regionId: 8, kind: 'frozen_tundra', name: 'Tuyết Sơn Băng Nguyên', dangerTier: 2, ox: -4600, oy: 2200, rx: 4600, ry: 3500 },
  { id: 'r8_frozen_lake', regionId: 8, kind: 'frozen_lake', name: 'Hồ Băng Ngàn Năm', dangerTier: 3, ox: 3800, oy: 2400, rx: 3800, ry: 3100 },
  { id: 'r8_snow_village', regionId: 8, kind: 'snow_village', name: 'Làng Tuyết Hộ Lửa', dangerTier: 1, ox: -2800, oy: -2600, rx: 3200, ry: 2700 },

  // Region 9 — Thần Vực Hỗn Nguyên
  { id: 'r9_supernatural', regionId: 9, kind: 'supernatural_sanctuary', name: 'Thần Lâm Hỗn Nguyên', dangerTier: 3, ox: -3400, oy: -3400, rx: 4100, ry: 3600 },
  { id: 'r9_crystal_forest', regionId: 9, kind: 'crystal_forest', name: 'Rừng Tinh Thể Huyền Quang', dangerTier: 3, ox: 3600, oy: -3100, rx: 3900, ry: 3500 },
  { id: 'r9_ancient_battlefield', regionId: 9, kind: 'ancient_battlefield', name: 'Cổ Chiến Trường Thần Ma', dangerTier: 3, ox: 2800, oy: 3800, rx: 4100, ry: 3500 },
];

export const SUB_BIOMES = [];
const SUB_BIOMES_BY_REGION = new Map();
for (const raw of RAW_SUB_BIOMES) {
  const r = REGIONS[raw.regionId];
  if (!r) continue;
  const prefX = raw.abs ? raw.ox : (r.safeCenterX + raw.ox);
  const prefY = raw.abs ? raw.oy : (r.safeCenterY + raw.oy);
  // Snap sub-biome center cleanly onto dry interior land without colliding with cities
  let sx = prefX, sy = prefY;
  if (evalContinentSignedMargin(r, sx, sy) < 620) {
    const vx = r.safeCenterX - sx, vy = r.safeCenterY - sy;
    for (let k = 1; k <= 18; k++) {
      const tx = sx + vx * (k / 18), ty = sy + vy * (k / 18);
      if (evalContinentSignedMargin(r, tx, ty) >= 620) { sx = tx; sy = ty; break; }
    }
  }
  const pal = SUB_BIOME_PALETTES[raw.kind] || SUB_BIOME_PALETTES.river_valley;
  const seed = deterministicWorldHash(raw.regionId, SUB_BIOMES.length + 1, 707, WORLD_SEED) * Math.PI * 2;
  const sb = {
    id: raw.id,
    regionId: raw.regionId,
    kind: raw.kind,
    name: raw.name,
    dangerTier: raw.dangerTier || 1,
    cx: Math.round(sx),
    cy: Math.round(sy),
    rx: raw.rx,
    ry: raw.ry,
    seed,
    tint: pal.tint,
    mapTint: pal.mapTint,
    pattern: pal.pattern,
  };
  SUB_BIOMES.push(sb);
  if (!SUB_BIOMES_BY_REGION.has(r.id)) SUB_BIOMES_BY_REGION.set(r.id, []);
  SUB_BIOMES_BY_REGION.get(r.id).push(sb);
}

export function getRegionSubBiomes(regionId) {
  return SUB_BIOMES_BY_REGION.get(regionId) || [];
}

export function getSubBiomeAt(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (isPointInDeepSea(x, y, 0)) return null;
  const r = getRegionAt(x, y);
  if (!r) return null;
  const list = SUB_BIOMES_BY_REGION.get(r.id);
  if (!list || !list.length) return null;
  let best = null;
  let bestScore = 1.0; // <= 1.0 means inside organic sub-biome boundary
  for (let i = 0; i < list.length; i++) {
    const sb = list[i];
    const dx = x - sb.cx;
    const dy = y - sb.cy;
    if (Math.abs(dx) > sb.rx * 1.28 || Math.abs(dy) > sb.ry * 1.28) continue;
    const ang = Math.atan2(dy, dx);
    const wob = 1 + 0.14 * Math.sin(ang * 2 + sb.seed) + 0.08 * Math.cos(ang * 3 - sb.seed * 1.3);
    const ex = sb.rx * wob;
    const ey = sb.ry * wob;
    const norm = Math.sqrt((dx * dx) / (ex * ex) + (dy * dy) / (ey * ey));
    if (norm <= bestScore) {
      bestScore = norm;
      best = sb;
    }
  }
  return best;
}

// ============================================================================
// UPGRADE 1: INLAND CURVED FRESHWATER RIVERS & WALKABLE WOODEN/JADE BRIDGES
// ============================================================================
export const RIVERS = [];
export const RIVER_BRIDGES = [];

function distPointToSegSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 1e-6 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = ax + t * dx, qy = ay + t * dy;
  const ex = px - qx, ey = py - qy;
  return ex * ex + ey * ey;
}

function buildInlandRiver(id, regionId, name, rawPts, width, bridgeSprite = 'bridge_wood', kind = 'fresh') {
  const r = REGIONS[regionId];
  if (!r || rawPts.length < 2) return null;
  const pts = [];
  for (let i = 0; i < rawPts.length; i++) {
    let [px, py] = rawPts[i];
    if (evalContinentSignedMargin(r, px, py) < 520) {
      const vx = r.safeCenterX - px, vy = r.safeCenterY - py;
      for (let s = 1; s <= 20; s++) {
        const tx = px + vx * (s / 20), ty = py + vy * (s / 20);
        if (evalContinentSignedMargin(r, tx, ty) >= 520) { px = tx; py = ty; break; }
      }
    }
    // Keep safely clear of cityRect & starter gates (1620..1820)
    const c = r.cityRect;
    if (px >= c.x - 320 && px <= c.x + c.w + 320 && py >= c.y - 320 && py <= c.y + c.h + 320) {
      px = c.x + c.w + 460;
      py = Math.max(py, c.y + c.h + 420);
    }
    pts.push([Math.round(px), Math.round(py)]);
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const sampledPts = smoothRiverPolyline(pts);
  for (const [px, py] of sampledPts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const riv = {
    id, regionId, name, pts, sampledPts, width, kind,
    color: kind === 'ice' ? '#6ac4e8' : (r.waterColor || '#2498ba'),
    deepColor: kind === 'ice' ? '#3689b8' : (r.deepWater || '#135b7a'),
    shallowColor: kind === 'ice' ? '#b8ebff' : (r.shallowWater || '#5cd3d6'),
    minX: minX - width - 60, maxX: maxX + width + 60,
    minY: minY - width - 60, maxY: maxY + width + 60,
  };
  RIVERS.push(riv);
  return riv;
}

// Build winding inland freshwater rivers across lush continents!
// Region 0 (Thảo Nguyên): Sông Thanh Khê flowing from NE Flower Hill through Village & River Valley toward SE bay!
buildInlandRiver('riv_r0_thanhkhe', 0, 'Sông Thanh Khê', [
  [4450, 1450], [4950, 2750], [4150, 4150], [5650, 5650], [7450, 7250], [8850, 9150], [10200, 11400],
], 86, 'bridge_wood', 'fresh');
// Region 1 (Rừng Tai Ương): Suối Độc Lâm
buildInlandRiver('riv_r1_doclam', 1, 'Suối U Lâm', [
  [REGIONS[1].safeCenterX - 2400, REGIONS[1].safeCenterY - 4800],
  [REGIONS[1].safeCenterX - 1800, REGIONS[1].safeCenterY - 2200],
  [REGIONS[1].safeCenterX - 2800, REGIONS[1].safeCenterY + 1200],
  [REGIONS[1].safeCenterX - 1900, REGIONS[1].safeCenterY + 4200],
], 82, 'bridge_wood', 'fresh');
// Region 2 (Thủy Động): Sông Linh Thủy
buildInlandRiver('riv_r2_linhthuy', 2, 'Sông Linh Thủy', [
  [REGIONS[2].safeCenterX - 5200, REGIONS[2].safeCenterY - 1200],
  [REGIONS[2].safeCenterX - 2400, REGIONS[2].safeCenterY - 2100],
  [REGIONS[2].safeCenterX + 1800, REGIONS[2].safeCenterY - 1900],
  [REGIONS[2].safeCenterX + 4900, REGIONS[2].safeCenterY - 1100],
], 94, 'bridge_jade', 'fresh');
// Region 4 (Thiên Nguyên Vực): Suối Đào Tiên
buildInlandRiver('riv_r4_daotien', 4, 'Suối Đào Tiên', [
  [REGIONS[4].safeCenterX - 4200, REGIONS[4].safeCenterY - 3100],
  [REGIONS[4].safeCenterX - 1900, REGIONS[4].safeCenterY - 1400],
  [REGIONS[4].safeCenterX + 1600, REGIONS[4].safeCenterY + 1800],
  [REGIONS[4].safeCenterX + 4200, REGIONS[4].safeCenterY + 3200],
], 84, 'bridge_jade', 'fresh');
// Region 8 (Băng Vực): Sông Băng Tuyết
buildInlandRiver('riv_r8_bangha', 8, 'Hàn Băng Hà', [
  [REGIONS[8].safeCenterX - 4400, REGIONS[8].safeCenterY - 1800],
  [REGIONS[8].safeCenterX - 1800, REGIONS[8].safeCenterY + 1400],
  [REGIONS[8].safeCenterX + 2200, REGIONS[8].safeCenterY + 2100],
  [REGIONS[8].safeCenterX + 4800, REGIONS[8].safeCenterY + 1200],
], 82, 'bridge_ice', 'ice');

export function isPointOnRiverBridge(x, y, pad = 16) {
  for (let i = 0; i < RIVER_BRIDGES.length; i++) {
    const br = RIVER_BRIDGES[i];
    const dx = x - br.x;
    const dy = y - br.y;
    const maxR = br.length * 0.6 + br.deckWidth * 0.6 + pad;
    if (Math.abs(dx) > maxR || Math.abs(dy) > maxR) continue;
    const c = Math.cos(-br.angle);
    const s = Math.sin(-br.angle);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    if (Math.abs(lx) <= br.length * 0.5 + pad && Math.abs(ly) <= br.deckWidth * 0.5 + pad) {
      return br;
    }
  }
  return null;
}

export function isPointInRiver(x, y, pad = 0) {
  if (isPointOnRiverBridge(x, y, 14)) return null;
  for (let i = 0; i < RIVERS.length; i++) {
    const riv = RIVERS[i];
    if (x < riv.minX - pad || x > riv.maxX + pad || y < riv.minY - pad || y > riv.maxY + pad) continue;
    const halfW = riv.width * 0.5 + pad;
    const halfW2 = halfW * halfW;
    const pts = riv.sampledPts || riv.pts;
    for (let j = 0; j < pts.length - 1; j++) {
      if (distPointToSegSq(x, y, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]) <= halfW2) {
        return riv;
      }
    }
  }
  return null;
}

function buildOrganicLake(cx, cy, rx, ry, seed, r, label, kind, hasDock = false) {
  const pts = [];
  const N = 28;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const wobble =
      1 +
      0.13 * Math.sin(a * 2 + seed) +
      0.09 * Math.cos(a * 3 - seed * 1.7) +
      0.05 * Math.sin(a * 5 + seed * 0.8);
    pts.push({
      x: cx + Math.cos(a) * rx * wobble,
      y: cy + Math.sin(a) * ry * wobble,
      a,
      wobble,
    });
  }
  return {
    cx, cy, rx, ry, seed,
    x: cx - rx * 1.25, y: cy - ry * 1.25, w: rx * 2.5, h: ry * 2.5,
    color: r.waterColor, deepColor: r.deepWater, shallowColor: r.shallowWater,
    label, kind, pts, hasDock, regionId: r.id,
  };
}

export const WATERS = [];
for (const r of REGIONS) {
  const kind = r.id === 6 ? 'lava' : r.id === 8 ? 'ice' : r.id === 9 ? 'divine' : 'lake';
  const mainLabel = r.id === 0 ? 'Hồ Thanh Vân' : r.id === 2 ? 'Hồ Linh Thủy' : r.id === 5 ? 'Ốc Đảo Xanh' : r.id === 6 ? 'Huyết Hà' : r.id === 8 ? 'Hồ Băng' : r.id === 9 ? 'Linh Hà Hỗn Nguyên' : '';
  const p1 = r.id === 0
    ? snapToSafeInteriorLand(0, 2580, 1980, 520, 420, 0)
    : snapToSafeInteriorLand(r.id, r.safeCenterX + 2400, r.safeCenterY + 1700, 720, 620, 0);
  const p2 = r.id === 0
    ? snapToSafeInteriorLand(0, 5400, 3200, 520, 420, 0)
    : snapToSafeInteriorLand(r.id, r.safeCenterX - 2700, r.safeCenterY - 1900, 720, 620, 0);
  WATERS.push(buildOrganicLake(p1.x, p1.y, 300, 185, r.id * 2.3 + 1.1, r, mainLabel, kind, r.id === 0 || r.id === 2 || r.id === 4));
  WATERS.push(buildOrganicLake(p2.x, p2.y, 215, 145, r.id * 3.7 + 4.2, r, '', kind, false));
}

export function isPointInWater(x, y, pad = 0) {
  for (const w of WATERS) {
    const dx = x - w.cx;
    const dy = y - w.cy;
    if (Math.abs(dx) > w.rx * 1.35 + pad || Math.abs(dy) > w.ry * 1.35 + pad) continue;
    const a = Math.atan2(dy, dx);
    const wobble =
      1 +
      0.13 * Math.sin(a * 2 + w.seed) +
      0.09 * Math.cos(a * 3 - w.seed * 1.7) +
      0.05 * Math.sin(a * 5 + w.seed * 0.8);
    const ex = w.rx * wobble + pad;
    const ey = w.ry * wobble + pad;
    if ((dx * dx) / (ex * ex) + (dy * dy) / (ey * ey) <= 1) return w;
  }
  return isPointInRiver(x, y, pad);
}

export function isPointInAnyWater(x, y, pad = 0) {
  return Boolean(isPointInWater(x, y, pad) || isPointInDeepSea(x, y, pad));
}

export function isSafeInteriorLand(x, y, minInset = 220) {
  return getLandSignedMargin(x, y) >= minInset && !isPointInWater(x, y, 40);
}

// Find nearest safe beach / dry land coordinate — checks BOTH all 10 continents AND all Stepping-Stone Islets!
export function findNearestSafeShore(x, y) {
  const px = Number.isFinite(x) ? x : 560;
  const py = Number.isFinite(y) ? y : 600;
  if (!isPointInDeepSea(px, py, 20) && !isPointInWater(px, py, 16)) {
    return { x: px, y: py };
  }

  let best = null;
  let bestDist = Infinity;

  // 1. Check all Stepping-Stone & Coastal Islets (ideal rescue target during Khinh Công island-hopping!)
  for (const isl of SEA_ISLETS) {
    const d = Math.hypot(isl.cx - px, isl.cy - py);
    if (d < bestDist) {
      bestDist = d;
      best = { x: isl.cx, y: isl.cy };
    }
  }

  // 2. Check nearest interior coastal beach point on every continent
  for (const r of REGIONS) {
    for (let i = 0; i < r.landPoly.length; i += 2) {
      const vx = r.landPoly[i][0];
      const vy = r.landPoly[i][1];
      const roughD = Math.hypot(vx - px, vy - py);
      if (roughD >= bestDist) continue;
      // Step 260px inward from coast vertex toward continent interior
      const ix = r.safeCenterX - vx;
      const iy = r.safeCenterY - vy;
      const ilen = Math.max(1, Math.hypot(ix, iy));
      const sx = Math.round(vx + (ix / ilen) * 260);
      const sy = Math.round(vy + (iy / ilen) * 260);
      if (!isPointInDeepSea(sx, sy, 40) && !isPointInWater(sx, sy, 32)) {
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestDist) {
          bestDist = d;
          best = { x: sx, y: sy };
        }
      }
    }
  }
  return best || { x: 560, y: 600 };
}

export const WATER_RECTS = WATERS.map((w) => ({
  x: w.cx - w.rx * 0.92,
  y: w.cy - w.ry * 0.92,
  w: w.rx * 1.84,
  h: w.ry * 1.84,
  kind: 'water',
  waterRef: w,
}));

// Organic Spline Roads & 100% Angle-Matched Bridges (populated right after landmarks & mountains are initialized)
export const ROADS = [];

// Fixed NPCs across Thiên Thành & Regional Cities (100% inside city dry zones!)
export const NPCS = [
  { x: 300, y: 300, nm: ML, c: '#e8d9a8', sprite: 'npc_moc_lao' },
  { x: 380, y: 360, nm: TN, c: '#f8bbd0', sprite: 'npc_tieu_nguyet' },
  { x: 640, y: 240, nm: 'Thành Chủ Tiên Nhân', c: '#b39ddb', sprite: 'npc_thanh_chu', s: 'Hộ Thành Đại Trận đã kích hoạt toàn diện! Yêu thú không bao giờ xâm phạm được nội thành. Hãy khám phá 8 Phó Bản Ẩn và chinh phục Thánh Thiên Giới!' },
  { x: 820, y: 540, nm: 'Tiên Nhân Hộ Pháp', c: '#80cbc4', sprite: 'npc_ho_phap', board: true, s: 'Ta phụ trách Bảng Treo Thưởng Thiên Thành. Mở Bản Đồ Đại Lục (Tab) để xem vị trí Địa Mạch Hoang Dã!' },
  { x: 1080, y: 420, nm: 'Chưởng Quầy Tụ Bảo Các', c: '#ffcc80', sprite: 'npc_tu_bao_cac', sh: 'shop', s: 'Khách quan cần gì? Giáp, pháp khí, đan dược độ kiếp đều có đủ.' },
  { x: 740, y: 1120, nm: 'Chủ Quán Thanh Vân', c: '#a5d6a7', sprite: 'npc_quan_tro', sh: 'inn', s: 'Chào khách quan, nghỉ ngơi hồi phục hoặc đổi ngoại hình nhân vật tại quán ta nhé!' },
  { x: 340, y: 740, nm: 'Thợ Rèn Huyền Thiết', c: '#ffab40', sprite: 'npc_blacksmith', sh: 'forge', s: 'Lò Rèn Thần Binh luôn đỏ lửa! Mang Đá Cường Hóa tới đây ta đập vũ khí phát sáng rực rỡ cho ngươi!' },
  { x: 1180, y: 940, nm: 'Đan Sư Thanh Hư', c: '#80cbc4', sprite: 'npc_alchemist', sh: 'alchemy', s: 'Đan Đường Thiên Thành chào đón đạo hữu! Muốn đan Thượng Phẩm hay Thần Đan có Đan Văn phải tự tay khống hỏa luyện chế.' },
  { x: 1310, y: 240, nm: 'Tiên Sứ Phi Thăng', c: '#ffd740', sprite: 'npc_immortal_envoy', ascension: true, s: 'Phi Thăng Đài nằm tại Thần Vực Hỗn Nguyên, hoặc đạo hữu có thể mở Cổng Phi Thăng ngay từ chỗ ta!' },
  { x: 945, y: 740, nm: 'Chủ Lôi Đài Thiên Thành', c: '#ff7043', sprite: 'npc_arena_master', arena: true, s: 'Lôi Đài Tỉ Thí luôn rộng mở! Ngươi muốn tự lên đài thách đấu hay đặt cược xem các cao thủ tỉ thí?' },
  { x: 1180, y: 265, nm: 'Chưởng Quầy Giao Dịch', c: '#69f0ae', sprite: 'npc_trade_broker', tradeBroker: true, s: 'Chào mừng đến Chợ Trời Thiên Thành! Mở Chợ Liên Tài Khoản, Giao Dịch 2 Bên hoặc tự Bày Sạp bán hàng ngay tại đây.' },
  { x: 1320, y: 590, nm: 'Chưởng Quầy Đấu Giá', c: '#ffe082', sprite: 'npc_scholar', sh: 'shop', s: 'Thương Hội Đấu Giá Thiên Thành quy tụ kỳ trân dị bảo từ 8 Phó Bản Ẩn!' },
  { x: 250, y: 1120, nm: 'Thầy Bói Thiên Cơ', c: '#ce93d8', sprite: 'npc_fortuneteller', s: 'Thiên cơ bất khả lộ... Nhưng ta mách nhỏ: Độ Kiếp ở bất cứ đâu ngoài thành, nhớ đừng để người thứ 2 bước vào vòng Lôi Vực 340px kẻo Thiên Lôi tăng 500% sát thương!' },
  // Stage 4: Homestead, Farming & Peaceful Life Skills NPCs
  { x: 560, y: 1120, nm: 'Quan Địa Chính', c: '#90caf9', sprite: 'npc_land_official', landOfficial: true, s: 'Phủ Địa Chính Thiên Thành mở bán 3 cỡ đất Gia Viên ven sông an toàn tuyệt đối! Mua đất xây Tụ Linh Tiên Phủ ngay hôm nay.' },
  { x: 920, y: 1120, nm: 'Bác Nông Dân', c: '#a5d6a7', sprite: 'npc_seed_farmer', seedShop: true, s: 'Hạt giống Lúa Ngọc, Đào Ngọt tới Phượng Vĩ Thảo Ngàn Năm đều có đủ! Nhớ tưới nước giảm 30% thời gian lớn nhé cháu.' },
  { x: 680, y: 1160, nm: 'Đầu Bếp Quán Trọ', c: '#ffcc80', sprite: 'npc_inn_chef', innChef: true, s: 'Có cá tươi hay nông sản mang tới bếp ta nấu Mì Trường Thọ, Cá Hấp Linh Thảo — ta thu mua lại món ngon giá cao!' },
  { x: 1260, y: 360, nm: 'Thương Nhân Lữ Hành', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Thương Hội Chạy Hàng xuyên 10 thành! Mua Lụa Thảo Nguyên mang sang Sa Mạc hay Băng Vực bán lời gấp đôi, tự cưỡi thú thưởng thêm +25%!' },
  { x: 1015, y: 1120, nm: 'Thương Nhân Cần Câu', c: '#4dd0e1', sprite: 'npc_rod_merchant', rodMerchant: true, s: 'Lão có đủ 4 bậc Cần Câu Linh Bảo! Cần càng xịn, thanh câu càng chậm, vùng xanh càng rộng và dễ gặp Cá Koi Linh Thủy / Rương Báu!' },
  { x: REGIONS[1].cityRect.x + 280, y: REGIONS[1].cityRect.y + 420, nm: 'Thương Hội Cổ Lâm', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Đặc sản Mộc Điêu Cổ Lâm đang bán giá gốc! Giao hàng sang Thiên Nguyên hoặc Sa Mạc lời lớn!' },
  { x: REGIONS[2].cityRect.x + 280, y: REGIONS[2].cityRect.y + 420, nm: 'Thương Hội Thủy Động', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Thủy Tinh Thủy Động thuần khiết, mang sang Hỏa Nham bán giá cực hời!' },
  { x: REGIONS[3].cityRect.x + 280, y: REGIONS[3].cityRect.y + 420, nm: 'Thương Hội Hỏa Nham', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Hỏa Tinh Nham đang rẻ, mang sang Băng Vực bán gấp đôi!' },
  { x: REGIONS[4].cityRect.x + 280, y: REGIONS[4].cityRect.y + 420, nm: 'Thương Hội Thiên Nguyên', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Tiên Trà Thiên Nguyên thơm nức tiếng, mọi thành lớn đều săn mua!' },
  { x: REGIONS[5].cityRect.x + 280, y: REGIONS[5].cityRect.y + 420, nm: 'Thương Hội Sa Mạc', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Hương Liệu Sa Mạc bán giá mềm tại đây, mang về Thanh Vân lời cực đậm!' },
  { x: REGIONS[6].cityRect.x + 280, y: REGIONS[6].cityRect.y + 420, nm: 'Thương Hội Ma Vực', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Mực Huyền Ma Vực cực hiếm, bán tại Thiên Nguyên và Thanh Vân giá rất cao!' },
  { x: REGIONS[8].cityRect.x + 280, y: REGIONS[8].cityRect.y + 420, nm: 'Thương Hội Băng Vực', c: '#ffd54f', sprite: 'npc_caravan_master', caravan: true, s: 'Băng Phách Băng Vực quý giá, mang về Hỏa Nham hay Sa Mạc lời khủng!' },
  // Regional city Blacksmith & Alchemist branches
  { x: REGIONS[4].cityRect.x + 360, y: REGIONS[4].cityRect.y + 420, nm: 'Thợ Rèn Thiên Nguyên', c: '#ffab40', sprite: 'npc_blacksmith', sh: 'forge', s: 'Lò rèn Thiên Nguyên Thành sẵn sàng cường hóa Thần Binh +15!' },
  { x: REGIONS[4].cityRect.x + 520, y: REGIONS[4].cityRect.y + 420, nm: 'Đan Sư Thiên Nguyên', c: '#80cbc4', sprite: 'npc_alchemist', sh: 'alchemy', s: 'Đan Đường Thiên Nguyên mở lò luyện đan & Khảo Nghiệm Đan Đạo!' },
  // 6 UNIQUE regional merchants
  { x: REGIONS[1].cityRect.x + 150, y: REGIONS[1].cityRect.y + 420, nm: 'Lão Dược Sư Rừng', c: '#a5d6a7', sprite: 'npc_merchant_forest', sh: 'camp1', s: 'Thảo dược & trang bị rừng sâu đây!' },
  { x: REGIONS[2].cityRect.x + 150, y: REGIONS[2].cityRect.y + 420, nm: 'Thương Nhân Thủy Động', c: '#80deea', sprite: 'npc_merchant_water', sh: 'camp1', s: 'Ngọc bội và linh thủy tinh khiết nhất đại lục!' },
  { x: REGIONS[4].cityRect.x + 150, y: REGIONS[4].cityRect.y + 420, nm: 'Tiên Thương Thiên Nguyên', c: '#fff59d', sprite: 'npc_merchant_immortal', sh: 'camp3', s: 'Tiên bảo hiếm có từ Thiên Nguyên Vực!' },
  { x: REGIONS[5].cityRect.x + 150, y: REGIONS[5].cityRect.y + 420, nm: 'Thương Nhân Sa Mạc', c: '#ffcc80', sprite: 'npc_merchant_desert', sh: 'camp2', s: 'Sa mạc khắc nghiệt lắm, mua đồ tốt rồi hãy đi tiếp.' },
  { x: REGIONS[6].cityRect.x + 150, y: REGIONS[6].cityRect.y + 420, nm: 'Hắc Thương Ma Vực', c: '#ef9a9a', sprite: 'npc_merchant_demon', sh: 'camp2', s: 'Đồ tà bảo từ đáy Ma Vực, kẻ gan lớn mới dám dùng!' },
  { x: REGIONS[8].cityRect.x + 150, y: REGIONS[8].cityRect.y + 420, nm: 'Hành Thương Băng Vực', c: '#b3e5fc', sprite: 'npc_merchant_ice', sh: 'camp3', s: 'Băng Vực chỉ có kẻ mạnh mới sống sót.' },
];

// 8 Hidden Dungeons — EVERY portal guaranteed strictly on dry interior land via snapToSafeInteriorLand!
const RAW_HIDDEN_DUNGEONS = [
  { id: 'wolf_cave', name: 'Huyệt Động Cổ Lang', regionId: 0, dx: 2160, dy: 1880, abs: true, rec: 'Trúc Cơ (cấp 10+)', minLv: 10, color: '#69f0ae', sprite: 'portal_wolf_cave', clue: 'Ẩn sau thác nước ven Hồ Thanh Vân (Thảo Nguyên)' },
  { id: 'poison_maze', name: 'Độc Chướng Mê Cung', regionId: 1, dx: 2200, dy: -1600, rec: 'Kim Đan (cấp 19+)', minLv: 19, color: '#ab47bc', sprite: 'portal_poison_maze', clue: 'Hốc cổ thụ nghìn năm sâu trong Rừng Tai Ương' },
  { id: 'dragon_palace', name: 'Long Cung Thủy Đáy', regionId: 2, dx: 1900, dy: 1850, rec: 'Nguyên Anh (cấp 28+)', minLv: 28, color: '#26c6da', sprite: 'portal_dragon_palace', clue: 'Đình đá cổ ven Hồ Linh Thủy (Thủy Động)' },
  { id: 'thunder_hall', name: 'Lôi Đế Cổ Điện', regionId: 3, dx: 2100, dy: -1400, rec: 'Hóa Thần (cấp 37+)', minLv: 37, color: '#7c4dff', sprite: 'portal_thunder_hall', requiresPillars: true, clue: 'Kích hoạt đủ 3 Trụ Lôi Cổ trong Lôi Vực để mở khóa' },
  { id: 'pyramid', name: 'Hoàng Sa Kim Tự Tháp', regionId: 5, dx: -2100, dy: 1650, rec: 'Hóa Thần (cấp 37+)', minLv: 37, color: '#ffb300', sprite: 'portal_pyramid', clue: 'Phế tích cổ giữa trung tâm Sa Mạc' },
  { id: 'blood_cavern', name: 'Huyết Hải Ma Quật', regionId: 6, dx: 1950, dy: 2050, rec: 'Luyện Hư (cấp 46+)', minLv: 46, color: '#ff1744', sprite: 'portal_blood_cavern', clue: 'Ven dòng Huyết Hà sôi sục tại Ma Vực' },
  { id: 'nether_valley', name: 'U Minh Hoàng Tuyền Cốc', regionId: 7, dx: 2450, dy: -1550, rec: 'Hợp Thể (cấp 55+)', minLv: 55, color: '#651fff', sprite: 'portal_nether_valley', clue: 'Khối Hắc Diệu Thạch khổng lồ ở Địa Thâm Uyên' },
  { id: 'ice_palace', name: 'Hàn Băng Tuyệt Cung', regionId: 8, dx: -2300, dy: 1750, rec: 'Đại Thừa (cấp 64+)', minLv: 64, color: '#40c4ff', sprite: 'portal_ice_palace', clue: 'Vách băng cổ vĩnh cửu tại Băng Vực' },
];

export const HIDDEN_DUNGEONS = RAW_HIDDEN_DUNGEONS.map((d) => {
  const r = REGIONS[d.regionId];
  const prefX = d.abs ? d.dx : r.safeCenterX + d.dx;
  const prefY = d.abs ? d.dy : r.safeCenterY + d.dy;
  const pos = snapToSafeInteriorLand(d.regionId, prefX, prefY, 520, 420, 120);
  const { dx: _dx, dy: _dy, abs: _abs, ...rest } = d;
  return { ...rest, x: pos.x, y: pos.y };
});

// 3 Ancient Thunder Pillars around Lôi Đế Cổ Điện in Lôi Vực (region 3)
const thunderHall = HIDDEN_DUNGEONS.find((d) => d.id === 'thunder_hall');
export const THUNDER_PILLARS = [
  { id: 0, name: 'Trụ Lôi Đông', ...snapToSafeInteriorLand(3, thunderHall.x + 360, thunderHall.y, 460, 320, 90) },
  { id: 1, name: 'Trụ Lôi Tây', ...snapToSafeInteriorLand(3, thunderHall.x - 360, thunderHall.y, 460, 320, 90) },
  { id: 2, name: 'Trụ Lôi Bắc', ...snapToSafeInteriorLand(3, thunderHall.x, thunderHall.y - 360, 460, 320, 90) },
];

// Phi Thăng Đài in Thần Vực Hỗn Nguyên (region 9) — Gateway to Thánh Thiên Giới
const altarPos = snapToSafeInteriorLand(9, REGIONS[9].safeCenterX + 1850, REGIONS[9].safeCenterY - 1450, 560, 480, 120);
export const ASCENSION_ALTAR = {
  x: altarPos.x,
  y: altarPos.y,
  r: 86,
  name: 'Phi Thăng Đài (Cổng Thánh Thiên Giới)',
  sprite: 'prop_ascension_altar',
};

const tombPos = snapToSafeInteriorLand(5, REGIONS[5].safeCenterX + 2600, REGIONS[5].safeCenterY - 1400, 520, 420, 120);
const hallPos = snapToSafeInteriorLand(6, REGIONS[6].safeCenterX - 2400, REGIONS[6].safeCenterY - 1650, 520, 420, 120);
export const PORTALS = [
  { id: 'tomb', name: 'Cổ Mộ Hồn Thú', regionId: 5, x: tombPos.x, y: tombPos.y, rec: 'Đề nghị: Trúc Cơ (cấp 10+)', color: '#a855f7', sprite: 'prop_portal' },
  { id: 'hall', name: 'Hồn Điện Tổng Đàn', regionId: 6, x: hallPos.x, y: hallPos.y, rec: 'Đề nghị: Kim Đan (cấp 19+)', color: '#ef4444', sprite: 'prop_portal' },
  ...HIDDEN_DUNGEONS,
];

export const LINH_MACH = REGIONS[0].cityVein;
export const TRIBULATION_GROUND = { x: 2450, y: 1120, r: 130 };

export const GUARD_WAYPOINTS = [
  [220, 220], [1380, 220], [1380, 1380], [220, 1380], [820, 820],
];

// Bustling Thiên Thành Architecture (12 distinct Nano Banana buildings) + Regional City Camps
export const BUILDINGS = [
  { id: 'palace', name: 'Phủ Thành Chủ', x: 560, y: 76, w: 185, h: 110, sprite: 'bldg_palace' },
  { id: 'library', name: 'Tàng Kinh Lầu', x: 800, y: 92, w: 150, h: 100, sprite: 'bldg_library' },
  { id: 'shop', name: 'Tụ Bảo Các', x: 1010, y: 295, w: 145, h: 92, sprite: 'bldg_shop' },
  { id: 'auction', name: 'Thương Hội Đấu Giá', x: 1245, y: 455, w: 165, h: 100, sprite: 'bldg_auction' },
  { id: 'forge', name: 'Lò Rèn Thần Binh', x: 255, y: 605, w: 150, h: 95, sprite: 'bldg_forge' },
  { id: 'alchemy', name: 'Đan Đường Thiên Thành', x: 1105, y: 805, w: 150, h: 95, sprite: 'bldg_alchemy' },
  { id: 'inn', name: 'Quán Trọ Thanh Vân', x: 670, y: 995, w: 145, h: 92, sprite: 'bldg_inn' },
  { id: 'tavern', name: 'Tửu Lầu Túy Tiên', x: 180, y: 955, w: 150, h: 96, sprite: 'bldg_tavern' },
  { id: 'teahouse', name: 'Trà Quán Thanh Phong', x: 965, y: 1185, w: 140, h: 88, sprite: 'bldg_teahouse' },
  { id: 'bell_tower', name: 'Tháp Chuông Cổ', x: 1320, y: 1120, w: 120, h: 110, sprite: 'bldg_bell_tower' },
  { id: 'pavilion', name: 'Đình Hóng Gió', x: 430, y: 1240, w: 130, h: 90, sprite: 'bldg_pavilion' },
  { id: 'market_gate', name: 'Cổng Chợ Trời', x: 1235, y: 92, w: 150, h: 95, sprite: 'bldg_market_gate' },
  // Regional city landmarks
  { id: 'camp1', name: 'Lều Dược Sư', x: REGIONS[1].cityRect.x + 90, y: REGIONS[1].cityRect.y + 310, w: 120, h: 75, sprite: 'bldg_tent', safeX: REGIONS[1].cityRect.x + 150, safeY: REGIONS[1].cityRect.y + 420, safeR: 150 },
  { id: 'camp2', name: 'Lều Sa Mạc', x: REGIONS[5].cityRect.x + 90, y: REGIONS[5].cityRect.y + 310, w: 120, h: 75, sprite: 'bldg_tent', safeX: REGIONS[5].cityRect.x + 150, safeY: REGIONS[5].cityRect.y + 420, safeR: 150 },
  { id: 'camp3', name: 'Lều Băng Vực', x: REGIONS[8].cityRect.x + 90, y: REGIONS[8].cityRect.y + 310, w: 120, h: 75, sprite: 'bldg_tent', safeX: REGIONS[8].cityRect.x + 150, safeY: REGIONS[8].cityRect.y + 420, safeR: 150 },
  { id: 'tny_palace', name: 'Tiên Sơn Các', x: REGIONS[4].cityRect.x + 310, y: REGIONS[4].cityRect.y + 80, w: 165, h: 100, sprite: 'bldg_palace' },
  { id: 'divine_bell', name: 'Hỗn Nguyên Lâu', x: REGIONS[9].cityRect.x + 310, y: REGIONS[9].cityRect.y + 80, w: 165, h: 100, sprite: 'bldg_bell_tower' },
];

// ============================================================================
// UPGRADE 1: WORLD LANDMARKS (Villages, Roadside Inns, Shrines, Watchtowers, Ruins, Bandit Camps, Coastal Piers)
// Every single landmark strictly validated inside dry land with zero overlap against cities, NPCs, portals, rivers!
// ============================================================================
export const WORLD_LANDMARKS = [];
export const COASTAL_PIERS = [];

const LANDMARK_ARCHETYPES = {
  village_cottage: { sprite: 'bldg_village_cottage', w: 126, h: 90, label: 'Nhà Dân Thôn Quê' },
  roadside_inn: { sprite: 'bldg_inn', w: 140, h: 92, label: 'Quán Trọ Ven Đường' },
  roadside_tea: { sprite: 'bldg_teahouse', w: 132, h: 86, label: 'Trà Quán Lữ Khách' },
  ancient_shrine: { sprite: 'bldg_ancient_shrine', w: 118, h: 92, label: 'Miếu Cổ Linh Ứng' },
  watchtower: { sprite: 'bldg_watchtower', w: 104, h: 118, label: 'Tháp Canh Biên Ải' },
  ancient_ruins: { sprite: 'bldg_ancient_ruins', w: 132, h: 94, label: 'Di Tích Cổ Đổ Nát' },
  bandit_camp: { sprite: 'bldg_bandit_camp', w: 136, h: 94, label: 'Doanh Trại Sơn Tặc' },
  pavilion: { sprite: 'bldg_pavilion', w: 124, h: 88, label: 'Đình Nghỉ Ven Sông' },
};

function canPlaceWorldLandmark(r, cx, cy, w, h) {
  if (evalContinentSignedMargin(r, cx, cy) < 460) return false;
  const c = r.cityRect;
  if (cx >= c.x - 240 && cx <= c.x + c.w + 240 && cy >= c.y - 240 && cy <= c.y + c.h + 240) return false;
  if (isPointInWater(cx, cy, 130)) return false;
  if (isPointOnRiverBridge(cx, cy, 150)) return false;
  if (PORTALS.some((p) => Math.hypot(cx - p.x, cy - p.y) < 250)) return false;
  if (THUNDER_PILLARS.some((p) => Math.hypot(cx - p.x, cy - p.y) < 220)) return false;
  if (Math.hypot(cx - ASCENSION_ALTAR.x, cy - ASCENSION_ALTAR.y) < 260) return false;
  if (Math.hypot(cx - TRIBULATION_GROUND.x, cy - TRIBULATION_GROUND.y) < 260) return false;
  // Clear of Homestead & Sect overworld entrance gates near Thiên Thành east gate
  if (r.id === 0 && cx > 1520 && cx < 1920 && cy > 340 && cy < 1040) return false;
  if (NPCS.some((n) => Math.hypot(cx - n.x, cy - n.y) < 210)) return false;
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    const bcx = b.x + b.w * 0.5;
    const bcy = b.y + b.h * 0.5;
    if (Math.hypot(cx - bcx, cy - bcy) < Math.max(260, (w + b.w) * 0.7)) return false;
  }
  return true;
}

function tryAddWorldLandmark(id, regionId, archKey, prefX, prefY, customName = null) {
  const r = REGIONS[regionId];
  const arch = LANDMARK_ARCHETYPES[archKey];
  if (!r || !arch) return null;
  let cx = prefX, cy = prefY;
  if (!canPlaceWorldLandmark(r, cx, cy, arch.w, arch.h)) {
    let placed = false;
    for (let k = 1; k <= 24; k++) {
      const ang = k * 2.399963 + regionId;
      const rad = 180 + k * 95;
      const tx = prefX + Math.cos(ang) * rad;
      const ty = prefY + Math.sin(ang) * rad;
      if (canPlaceWorldLandmark(r, tx, ty, arch.w, arch.h)) {
        cx = tx; cy = ty; placed = true; break;
      }
    }
    if (!placed) return null;
  }
  const bldg = {
    id,
    name: customName || arch.label,
    x: Math.round(cx - arch.w * 0.5),
    y: Math.round(cy - arch.h * 0.5),
    w: arch.w,
    h: arch.h,
    sprite: arch.sprite,
    regionId,
    isLandmark: true,
    landmarkKind: archKey,
  };
  WORLD_LANDMARKS.push(bldg);
  BUILDINGS.push(bldg);
  return bldg;
}

// 1. Handcrafted starter village cluster & roadside landmarks near Thiên Thành (immediately visible on exploration!)
tryAddWorldLandmark('lm_r0_vill_1', 0, 'village_cottage', 2380, 2680, 'Nhà Dân Làng Thanh Khê');
tryAddWorldLandmark('lm_r0_vill_2', 0, 'village_cottage', 2740, 2740, 'Nhà Nông Phú Quý');
tryAddWorldLandmark('lm_r0_vill_3', 0, 'village_cottage', 2560, 3060, 'Nhà Thợ Mộc Thanh Khê');
tryAddWorldLandmark('lm_r0_tea_1', 0, 'roadside_tea', 3180, 2480, 'Trà Quán Ven Đường');
tryAddWorldLandmark('lm_r0_shrine_1', 0, 'ancient_shrine', 5620, 2120, 'Miếu Thổ Địa Đồi Hoa');
tryAddWorldLandmark('lm_r0_pav_1', 0, 'pavilion', 4620, 3380, 'Đình Vọng Giang Thanh Khê');
tryAddWorldLandmark('lm_r0_inn_1', 0, 'roadside_inn', 6920, 6820, 'Quán Trọ Bích Khê');
tryAddWorldLandmark('lm_r0_tower_1', 0, 'watchtower', 10850, 9650, 'Tháp Canh Rìa Hắc Lâm');
tryAddWorldLandmark('lm_r0_bandit_1', 0, 'bandit_camp', 13200, 11800, 'Trại Sơn Tặc Hắc Lâm');
tryAddWorldLandmark('lm_r0_ruins_1', 0, 'ancient_ruins', 15100, 13400, 'Phế Tích Cổ Đàn Hắc Lâm');

// 2. Deterministic themed landmark clusters across ALL 10 continents (Villages, Inns, Shrines, Watchtowers, Ruins, Bandit Camps)
for (const r of REGIONS) {
  const subs = getRegionSubBiomes(r.id);
  for (let sIdx = 0; sIdx < subs.length; sIdx++) {
    const sb = subs[sIdx];
    const kind = sb.kind;
    const plan =
      kind === 'village_terrace' || kind === 'snow_village'
        ? [['village_cottage', 'Nhà Dân Làng Cổ'], ['village_cottage', 'Nhà Dân Ven Đồi'], ['roadside_inn', 'Quán Trọ Thôn Quê'], ['ancient_shrine', 'Miếu Làng Bình An']]
        : kind === 'flower_hill' || kind === 'bamboo_grove' || kind === 'spirit_spring' || kind === 'desert_oasis'
          ? [['pavilion', 'Đình Thưởng Cảnh'], ['ancient_shrine', 'Miếu Cổ Linh Khí'], ['roadside_tea', 'Trà Quán Tiên Đạo']]
          : kind === 'dark_forest' || kind === 'toxic_swamp'
            ? [['bandit_camp', 'Trại Sơn Tặc Rừng Sâu'], ['ancient_ruins', 'Di Tích Cổ Đổ Nát'], ['watchtower', 'Tháp Canh Tuần Tra']]
            : kind === 'ancient_battlefield' || kind === 'lava_rift' || kind === 'thunder_plains'
              ? [['ancient_ruins', 'Phế Tích Cổ Chiến Trường'], ['watchtower', 'Tháp Canh Chiến Địa'], ['bandit_camp', 'Doanh Trại Tà Tu']]
              : [['ancient_shrine', 'Miếu Cổ Huyền Quang'], ['ancient_ruins', 'Di Tích Thượng Cổ'], ['watchtower', 'Tháp Canh Biên Ải']];

    for (let k = 0; k < plan.length; k++) {
      const h1 = deterministicWorldHash(r.id, sIdx * 17 + k, 811, WORLD_SEED);
      const h2 = deterministicWorldHash(r.id, sIdx * 23 + k, 812, WORLD_SEED);
      const ang = h1 * Math.PI * 2;
      const rad = 380 + h2 * Math.min(sb.rx, sb.ry) * 0.56;
      const px = sb.cx + Math.cos(ang) * rad;
      const py = sb.cy + Math.sin(ang) * rad;
      tryAddWorldLandmark(`lm_r${r.id}_s${sIdx}_${k}`, r.id, plan[k][0], px, py, plan[k][1]);
    }
  }

  // 3. Coastal Boat Piers (Bến Thuyền Ven Biển) right on sandy beaches (2-3 per continent!)
  for (let p = 0; p < 3; p++) {
    const vIdx = Math.floor(deterministicWorldHash(r.id, p, 860, WORLD_SEED) * r.landPoly.length);
    const vPt = r.landPoly[vIdx];
    const ix = r.safeCenterX - vPt[0];
    const iy = r.safeCenterY - vPt[1];
    const ilen = Math.max(1, Math.hypot(ix, iy));
    // Place pier right on the warm sandy beach edge (margin ~45px inside shoreline)
    const px = Math.round(vPt[0] + (ix / ilen) * 48);
    const py = Math.round(vPt[1] + (iy / ilen) * 48);
    const m = evalContinentSignedMargin(r, px, py);
    if (m >= 10 && m <= 165 && !isPointInWater(px, py, 30)) {
      COASTAL_PIERS.push({
        id: `pier_r${r.id}_${p}`,
        regionId: r.id,
        name: `Bến Thuyền ${r.name}`,
        x: px,
        y: py,
        flipX: ix < 0,
      });
    }
  }
}

// ============================================================================
// WORLD CRAFT OVERHAUL (v1.8.7): TERRACED MOUNTAINS, WATERFALLS, ORGANIC SPLINE ROADS,
// 100% ANGLE-MATCHED BRIDGES & HAND-CRAFTED LIVING DIORAMA CLUSTERS!
// ============================================================================
const _evalRegionMargin = (rid, x, y) => {
  const reg = REGIONS[rid];
  return reg ? evalContinentSignedMargin(reg, x, y) : -1e9;
};

const _mountainBundle = buildMountainsAndWaterfalls({
  regions: REGIONS,
  rivers: RIVERS,
  lakes: WATERS,
  evalMargin: _evalRegionMargin,
  snapLand: snapToSafeInteriorLand,
});
export const MOUNTAIN_RANGES = _mountainBundle.mountainRanges;
export const WATERFALLS = _mountainBundle.waterfalls;
export const CLIFF_COLLIDERS = _mountainBundle.cliffColliders;

export function isPointBlockedByMountain(x, y, pad = 12) {
  for (let i = 0; i < CLIFF_COLLIDERS.length; i++) {
    const c = CLIFF_COLLIDERS[i];
    const rr = c.r + pad;
    const dx = x - c.x, dy = y - c.y;
    if (dx * dx + dy * dy <= rr * rr) return c;
  }
  return null;
}

const _roadBridgeBundle = buildWorldRoadAndBridgeNetwork({
  regions: REGIONS,
  rivers: RIVERS,
  lakes: WATERS,
  portals: PORTALS,
  landmarks: WORLD_LANDMARKS,
  coastalPiers: COASTAL_PIERS,
  subBiomes: SUB_BIOMES,
  mountains: MOUNTAIN_RANGES,
  evalMargin: _evalRegionMargin,
});
ROADS.push(..._roadBridgeBundle.roads);
RIVER_BRIDGES.push(..._roadBridgeBundle.bridges);
export const VALID_ROAD_POIS = _roadBridgeBundle.validPois || [];
export const ROAD_PRUNED_COUNT = _roadBridgeBundle.prunedCount || 0;
const _ROADSIDE_PROPS = _roadBridgeBundle.roadsideProps;

const _dioramaBundle = buildDioramaClusters({
  regions: REGIONS,
  roads: ROADS,
  rivers: RIVERS,
  bridges: RIVER_BRIDGES,
  subBiomes: SUB_BIOMES,
  landmarks: WORLD_LANDMARKS,
  buildings: BUILDINGS,
  npcs: NPCS,
  coastalPiers: COASTAL_PIERS,
  portals: PORTALS,
  evalMargin: _evalRegionMargin,
  isInWater: isPointInWater,
  isOnBridge: isPointOnRiverBridge,
  cliffColliders: CLIFF_COLLIDERS,
});
export const DIORAMA_CLUSTERS = _dioramaBundle.clusters;
export const AMBIENT_CREATURES = _dioramaBundle.ambientCreatures;
export const SMOKE_EMITTERS = _dioramaBundle.smokeEmitters;
export const CAMPFIRES = _dioramaBundle.campfires;

export const CITY_WALLS = [
  { x: 0, y: 0, w: CW, h: 28 },
  { x: 0, y: 0, w: 28, h: CW },
  { x: CW - 28, y: 0, w: 28, h: 680 },
  { x: CW - 28, y: 920, w: 28, h: CW - 920 },
  { x: 0, y: CW - 28, w: 680, h: 28 },
  { x: 920, y: CW - 28, w: CW - 920, h: 28 },
];

function isBlockedForScenery(x, y, r, padCity = 90) {
  const c = r.cityRect;
  if (x > c.x - padCity && x < c.x + c.w + padCity && y > c.y - padCity && y < c.y + c.h + padCity) return true;
  if (evalContinentSignedMargin(r, x, y) < 320) return true;
  if (isPointInWater(x, y, 56)) return true;
  if (isPointOnRiverBridge(x, y, 110)) return true;
  if (isPointBlockedByMountain(x, y, 95)) return true;
  if (minDistToRoads(x, y, ROADS, r.id) < 86) return true;
  if (PORTALS.some((p) => Math.hypot(x - p.x, y - p.y) < 170)) return true;
  if (Math.hypot(x - ASCENSION_ALTAR.x, y - ASCENSION_ALTAR.y) < 190) return true;
  for (let i = 0; i < WORLD_LANDMARKS.length; i++) {
    const b = WORLD_LANDMARKS[i];
    if (b.regionId !== r.id) continue;
    if (x > b.x - 155 && x < b.x + b.w + 155 && y > b.y - 140 && y < b.y + b.h + 165) return true;
  }
  for (let i = 0; i < NPCS.length; i++) {
    const n = NPCS[i];
    if (n && Math.hypot(x - n.x, y - n.y) < 95) return true;
  }
  return false;
}

function pickSubBiomeTreeSprite(r, sb, rnd) {
  if (sb) {
    switch (sb.kind) {
      case 'dark_forest': return rnd() < 0.65 ? 'prop_tree_ancient' : 'prop_tree_pine';
      case 'flower_hill': return rnd() < 0.68 ? 'prop_peach' : 'prop_tree_green';
      case 'bamboo_grove': return 'prop_tree_bamboo';
      case 'toxic_swamp': return rnd() < 0.72 ? 'prop_swamp_tree' : 'prop_tree_ancient';
      case 'crystal_forest': return rnd() < 0.74 ? 'prop_spirit_crystal' : 'prop_abyss_crystal';
      case 'supernatural_sanctuary': return rnd() < 0.48 ? 'prop_spirit_crystal' : (rnd() < 0.5 ? 'prop_peach' : 'prop_divine_pillar');
      case 'scorching_dunes': return rnd() < 0.45 ? 'prop_ancient_bones' : 'prop_cactus';
      case 'desert_oasis': return 'prop_palm';
      case 'ancient_battlefield': return rnd() < 0.58 ? 'prop_ancient_bones' : 'prop_bone_totem';
      case 'frozen_tundra':
      case 'frozen_lake':
      case 'snow_village': return rnd() < 0.75 ? 'prop_tree_snow' : 'prop_tree_pine';
      case 'river_valley':
      case 'spirit_spring': return rnd() < 0.55 ? 'prop_willow' : 'prop_tree_bamboo';
      default: break;
    }
  }
  return r.trees[Math.floor(rnd() * r.trees.length)];
}

function pickSubBiomeClutterSprite(r, sb, rnd) {
  if (sb) {
    switch (sb.kind) {
      case 'flower_hill': return rnd() < 0.76 ? 'prop_flower_meadow' : 'prop_flowers';
      case 'dark_forest': return rnd() < 0.45 ? 'prop_fallen_log' : (rnd() < 0.5 ? 'prop_bush_green' : 'prop_moss_rock');
      case 'toxic_swamp': return rnd() < 0.62 ? 'prop_reeds' : 'prop_moss_rock';
      case 'crystal_forest':
      case 'supernatural_sanctuary': return rnd() < 0.52 ? 'prop_spirit_crystal' : 'prop_flowers';
      case 'ancient_battlefield':
      case 'scorching_dunes': return rnd() < 0.55 ? 'prop_ancient_bones' : 'prop_rock_cluster';
      case 'village_terrace': return rnd() < 0.5 ? 'prop_flower_meadow' : 'prop_grass_tuft';
      default: break;
    }
  }
  return r.clutter[Math.floor(rnd() * r.clutter.length)];
}

export function generateOverworldProps() {
  let sd = 41;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  // Start with our handcrafted Terraced Mountain Ranges, Diorama Clusters & Roadside Landmarks!
  const solidProps = [..._mountainBundle.mountainProps, ..._dioramaBundle.dioramaProps];
  const groundDetails = [..._mountainBundle.mountainDetails, ..._ROADSIDE_PROPS, ..._dioramaBundle.dioramaDetails];

  // Lot 1A Thiên Thành cleanup: ZERO wild trees, water/waterfall, or mismatched props inside cityRect (0..1600, 0..1600).
  // Only keep the exterior waterfall outside Thiên Thành (2220, 1850).
  const exteriorOrnaments = [
    { x: 2220, y: 1850, w: 118, h: 126, sprite: 'prop_waterfall' },
  ];
  for (const co of exteriorOrnaments) {
    groundDetails.push({
      x: co.x, y: co.y, drawW: co.w, drawH: co.h,
      sprite: co.sprite, flipX: false, sway: !!co.sway, regionId: 0,
    });
  }

  for (const r of REGIONS) {
    // 1. Majestic Mountain Ranges inside verified dry interior land
    for (let m = 0; m < 10; m++) {
      let mx = r.x + 400 + rnd() * Math.max(800, r.w - 800);
      let my = r.y + 400 + rnd() * Math.max(800, r.h - 800);
      if (isBlockedForScenery(mx, my, r, 150)) {
        const snapped = snapToSafeInteriorLand(r.id, mx, my, 420, 260, 90);
        mx = snapped.x; my = snapped.y;
      }
      if (isBlockedForScenery(mx, my, r, 130)) continue;
      const mSprite = r.mountains[Math.floor(rnd() * r.mountains.length)];
      const sc = 0.9 + rnd() * 0.35;
      solidProps.push({
        x: mx, y: my,
        r: Math.round(54 * sc),
        drawW: Math.round(190 * sc),
        drawH: Math.round(180 * sc),
        sprite: mSprite,
        flipX: rnd() < 0.5,
        kind: 'mountain',
        sway: false,
        regionId: r.id,
      });
      for (let k = 0; k < 3; k++) {
        const ang = rnd() * Math.PI * 2;
        const dist = 70 + rnd() * 55;
        const rx = mx + Math.cos(ang) * dist;
        const ry = my + 24 + Math.sin(ang) * (dist * 0.55);
        if (evalContinentSignedMargin(r, rx, ry) < 220) continue;
        groundDetails.push({
          x: rx, y: ry,
          drawW: 48 + rnd() * 22,
          drawH: 44 + rnd() * 18,
          sprite: k === 0 ? 'prop_rock_cluster' : r.clutter[Math.floor(rnd() * r.clutter.length)],
          flipX: rnd() < 0.5,
          sway: k > 0,
          regionId: r.id,
        });
      }
    }

    // 2. Natural Clustered Groves of Diverse Trees (Sub-Biome-Aware!)
    const groveCount = r.id === 0 || r.id === 1 ? 34 : 24;
    for (let g = 0; g < groveCount; g++) {
      let gx = r.x + 240 + rnd() * Math.max(600, r.w - 480);
      let gy = r.y + 240 + rnd() * Math.max(600, r.h - 480);
      if (isBlockedForScenery(gx, gy, r, 120)) continue;
      const gSub = getSubBiomeAt(gx, gy);

      const treesInGrove = (gSub && gSub.kind === 'dark_forest') ? (4 + Math.floor(rnd() * 3)) : (2 + Math.floor(rnd() * 3));
      for (let t = 0; t < treesInGrove; t++) {
        const tx = gx + (rnd() - 0.5) * 210;
        const ty = gy + (rnd() - 0.5) * 165;
        if (isBlockedForScenery(tx, ty, r, 95)) continue;
        const sc = (gSub && gSub.kind === 'dark_forest') ? (1.02 + rnd() * 0.42) : (0.85 + rnd() * 0.4);
        const tSprite = pickSubBiomeTreeSprite(r, gSub, rnd);
        solidProps.push({
          x: tx, y: ty,
          r: Math.round(20 * sc),
          drawW: Math.round(108 * sc),
          drawH: Math.round(118 * sc),
          sprite: tSprite,
          flipX: rnd() < 0.5,
          kind: 'tree',
          sway: tSprite.includes('tree') || tSprite.includes('bamboo') || tSprite.includes('peach') || tSprite.includes('palm') || tSprite.includes('willow'),
          regionId: r.id,
        });

        const clutterN = r.id === 0 ? 3 : 2;
        for (let c = 0; c < clutterN; c++) {
          const cx = tx + (rnd() - 0.5) * 95;
          const cy = ty + 8 + (rnd() - 0.5) * 58;
          if (isPointInWater(cx, cy, 24) || evalContinentSignedMargin(r, cx, cy) < 220) continue;
          const cs = pickSubBiomeClutterSprite(r, gSub, rnd);
          const cScale = 0.8 + rnd() * 0.4;
          groundDetails.push({
            x: cx, y: cy,
            drawW: Math.round(48 * cScale),
            drawH: Math.round(44 * cScale),
            sprite: cs,
            flipX: rnd() < 0.5,
            sway: cs === 'prop_grass_tuft' || cs === 'prop_flowers' || cs === 'prop_flower_meadow' || cs === 'prop_bush_green',
            regionId: r.id,
          });
        }
      }
    }

    // 2B. Dedicated Sub-Biome Signature Flora Clusters (Guaranteed lush Flower Hills, Dark Forests, Swamps, Crystal Groves & Bonefields!)
    const regionSubs = getRegionSubBiomes(r.id);
    for (const sb of regionSubs) {
      const clusterN = sb.kind === 'dark_forest' ? 20 : sb.kind === 'flower_hill' ? 22 : 12;
      for (let k = 0; k < clusterN; k++) {
        const ang = rnd() * Math.PI * 2;
        const rad = Math.sqrt(rnd()) * Math.min(sb.rx, sb.ry) * 0.82;
        const sx = sb.cx + Math.cos(ang) * rad;
        const sy = sb.cy + Math.sin(ang) * rad;
        if (isBlockedForScenery(sx, sy, r, 95)) continue;
        if (sb.kind === 'flower_hill') {
          for (let f = 0; f < 3; f++) {
            groundDetails.push({
              x: sx + (rnd() - 0.5) * 85,
              y: sy + (rnd() - 0.5) * 65,
              drawW: Math.round(52 + rnd() * 24),
              drawH: Math.round(44 + rnd() * 20),
              sprite: f === 0 ? 'prop_flower_meadow' : 'prop_flowers',
              flipX: rnd() < 0.5,
              sway: true,
              regionId: r.id,
            });
          }
          if (rnd() < 0.42) {
            solidProps.push({
              x: sx, y: sy, r: 22, drawW: 118, drawH: 126,
              sprite: 'prop_peach', flipX: rnd() < 0.5, kind: 'tree', sway: true, regionId: r.id,
            });
          }
        } else {
          const spKey = pickSubBiomeTreeSprite(r, sb, rnd);
          const sc = sb.kind === 'dark_forest' ? (1.1 + rnd() * 0.35) : (0.9 + rnd() * 0.35);
          solidProps.push({
            x: sx, y: sy, r: Math.round(21 * sc), drawW: Math.round(112 * sc), drawH: Math.round(122 * sc),
            sprite: spKey, flipX: rnd() < 0.5, kind: 'tree',
            sway: spKey.includes('tree') || spKey.includes('bamboo') || spKey.includes('peach') || spKey.includes('willow'),
            regionId: r.id,
          });
          const clKey = pickSubBiomeClutterSprite(r, sb, rnd);
          groundDetails.push({
            x: sx + (rnd() - 0.5) * 70, y: sy + 18 + (rnd() - 0.5) * 40,
            drawW: 52, drawH: 46, sprite: clKey, flipX: rnd() < 0.5,
            sway: clKey.includes('flower') || clKey.includes('reeds') || clKey.includes('grass'),
            regionId: r.id,
          });
        }
      }
    }

    // 3. Meadow Grass & Flower Patches
    const patchCount = r.id === 0 || r.id === 4 ? 42 : 22;
    for (let p = 0; p < patchCount; p++) {
      const px = r.x + 180 + rnd() * Math.max(400, r.w - 360);
      const py = r.y + 180 + rnd() * Math.max(400, r.h - 360);
      if (isBlockedForScenery(px, py, r, 60)) continue;
      const pSub = getSubBiomeAt(px, py);
      for (let k = 0; k < 3; k++) {
        const cs = pickSubBiomeClutterSprite(r, pSub, rnd);
        const sc = 0.75 + rnd() * 0.45;
        groundDetails.push({
          x: px + (rnd() - 0.5) * 76,
          y: py + (rnd() - 0.5) * 52,
          drawW: Math.round(44 * sc),
          drawH: Math.round(40 * sc),
          sprite: cs,
          flipX: rnd() < 0.5,
          sway: cs === 'prop_grass_tuft' || cs === 'prop_flowers' || cs === 'prop_flower_meadow' || cs === 'prop_bush_green',
          regionId: r.id,
        });
      }
    }
  }

  // 3B. Coastal Boat Piers on sandy beaches & Riverbank Reeds/Willows
  for (const pier of COASTAL_PIERS) {
    groundDetails.push({
      x: pier.x, y: pier.y,
      drawW: 118, drawH: 90,
      sprite: 'prop_boat_pier',
      flipX: !!pier.flipX,
      sway: false,
      regionId: pier.regionId,
    });
  }
  for (const riv of RIVERS) {
    for (let i = 0; i < riv.pts.length - 1; i++) {
      const [ax, ay] = riv.pts[i], [bx, by] = riv.pts[i + 1];
      const dx = bx - ax, dy = by - ay;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len, ny = dx / len;
      const samples = Math.max(2, Math.floor(len / 520));
      for (let s = 1; s < samples; s++) {
        const t = s / samples;
        const side = (s % 2 === 0) ? 1 : -1;
        const rx = ax + dx * t + nx * side * (riv.width * 0.72 + 26);
        const ry = ay + dy * t + ny * side * (riv.width * 0.72 + 26);
        if (isPointOnRiverBridge(rx, ry, 95) || isPointInWater(rx, ry, 18)) continue;
        groundDetails.push({
          x: rx, y: ry, drawW: 54, drawH: 52,
          sprite: riv.kind === 'ice' ? 'prop_rock_cluster' : 'prop_reeds',
          flipX: rnd() < 0.5, sway: riv.kind !== 'ice', regionId: riv.regionId,
        });
      }
    }
  }

  // 4. Lakeside Reeds, Shoreline Rocks, Floating Lotus Pads & Rustic Wooden Docks
  for (const w of WATERS) {
    const isLush = w.kind === 'lake' || w.kind === 'divine';
    for (let i = 0; i < w.pts.length; i += 2) {
      const pt = w.pts[i];
      if (rnd() < 0.65) {
        const sp = isLush && rnd() < 0.72 ? 'prop_reeds' : 'prop_rock_cluster';
        const sc = 0.85 + rnd() * 0.4;
        groundDetails.push({
          x: pt.x + Math.cos(pt.a) * 14,
          y: pt.y + Math.sin(pt.a) * 12,
          drawW: Math.round(52 * sc),
          drawH: Math.round(52 * sc),
          sprite: sp,
          flipX: rnd() < 0.5,
          sway: sp === 'prop_reeds',
          regionId: w.regionId,
        });
      }
    }
    if (isLush) {
      for (let l = 0; l < 5; l++) {
        const ang = rnd() * Math.PI * 2;
        const rad = 0.3 + rnd() * 0.45;
        groundDetails.push({
          x: w.cx + Math.cos(ang) * w.rx * rad,
          y: w.cy + Math.sin(ang) * w.ry * rad,
          drawW: 54,
          drawH: 42,
          sprite: 'prop_lotus',
          flipX: rnd() < 0.5,
          sway: false,
          onWater: true,
          regionId: w.regionId,
        });
      }
    }
    if (w.hasDock) {
      groundDetails.push({
        x: w.cx - w.rx * 0.92,
        y: w.cy + 14,
        drawW: 82,
        drawH: 62,
        sprite: 'prop_wood_dock',
        flipX: false,
        sway: false,
        onWater: true,
        regionId: w.regionId,
      });
    }
  }

  // Strict Lot 1A Surface Guard: Purge any wilderness prop/detail that falls inside Thiên Thành (0..1600, 0..1600)
  const tt = REGIONS[0].cityRect;
  const outsideThienThanh = (p) => !(p.x >= tt.x && p.x <= tt.x + tt.w && p.y >= tt.y && p.y <= tt.y + tt.h);
  return {
    solidProps: solidProps.filter(outsideThienThanh),
    groundDetails: groundDetails.filter(outsideThienThanh),
  };
}

export const WANDER_RIGHTEOUS = [
  'wander_sword_m', 'wander_sword_f', 'wander_alchemist', 'wander_monk',
  'wander_ronin', 'wander_elder', 'wander_noble_f', 'wander_villager',
  'npc_scholar', 'npc_daoist_f', 'npc_fortuneteller', 'npc_farmer',
  'npc_fisherman', 'npc_musician', 'npc_apprentice_smith', 'npc_pill_boy',
  'npc_knight', 'npc_immortal_envoy',
];
export const WANDER_EVIL = ['evil_blade', 'evil_mage', 'evil_assassin', 'evil_brute'];
export const GUARD_SPRITES = ['guard_spear', 'guard_blade', 'guard_captain'];

export const NPC_SURNAMES = ['Lý', 'Trần', 'Tô', 'Bạch', 'Hàn', 'Diệp', 'Phong', 'Lăng'];
export const NPC_NAMES = ['Thanh', 'Vân', 'Hạo', 'Phàm', 'Kiếm', 'Sương', 'Dạ', 'Minh'];
export const RUMORS = [
  'Độ Kiếp nay có thể mở ở BẤT CỨ ĐÂU ngoài thành — cẩn thận đừng để người thứ 2 bước vào vòng Lôi Vực 340px kẻo Thiên Lôi tăng 500% sát thương!',
  'Hộ Thành Đại Trận đang bảo vệ cả 10 thành thị, yêu thú chạm ranh giới sẽ lập tức bị đánh bật ra ngoài!',
  '10 Lục Địa nằm giữa Biển Lớn Vô Tận — có thể cưỡi Linh Thú Bay vượt biển thẳng hoặc dùng Khinh Công nhảy qua chuỗi Đảo Trạm Trung Chuyển!',
  'Lôi Đế Cổ Điện trong Lôi Vực cần kích hoạt đủ 3 Trụ Lôi Cổ mới mở cổng tiến vào.',
  'Đạt Độ Kiếp Kỳ tầng 9 (cấp 81) tại Phi Thăng Đài ở Thần Vực Hỗn Nguyên có thể độ Đại Thiên Kiếp bước lên Thánh Thiên Giới!',
];
export const HDL_LINES = [
  'Mùi của Thiên Hồn Bi... giao nó ra, ta cho ngươi chết nhanh.',
  'Mộc Lão giấu ngươi mười năm. Hắn nợ ta một mạng.',
  'Đao của ta chưa từng chém sai người... ngoại trừ một lần.',
  'Ngươi giống Hồn Vương quá. Cùng một ánh mắt cứng đầu.',
];
export const HDS_LINES = [
  'Ta chưa tin ngươi đủ mạnh để giết Huyền Minh. Ra tay đi!',
  'Tu vi ngươi tăng nhanh đấy. Thử thêm một đao nữa!',
  'Mạnh hơn nữa đi, vì cả hai chúng ta.',
];
