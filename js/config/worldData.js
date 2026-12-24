import { COLS, ROWS, ZONE_W, ZONE_H, SEA_CHANNEL_W, CHASM_W, BRIDGE_W, CW } from './constants.js';

export const ML = 'Mộc Lão';
export const TN = 'Tiểu Nguyệt';
export const HD = 'Hắc Đao Phủ';
export const HMT = 'Huyền Minh Tử';

export const regionOrigin = (col, row) => ({
  x: col * (ZONE_W + CHASM_W),
  y: row * (ZONE_H + CHASM_W),
});

// 10 Regions — EVERY region is strictly 4200×2800 px with seamless Nano Banana ground tiles & 12-realm scaling (lv 1 -> 81)!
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

// Smooth organic Genshin-style coastline displacement per region edge (net positive bulge -> land area >= 100%)
export function getCoastOutOffset(r, side, t) {
  const s = Math.max(0, Math.min(1, t));
  const seed = (r.id + 1) * 1.73 + (side === 'east' ? 0.4 : side === 'west' ? 1.9 : side === 'south' ? 3.1 : 4.7);
  // Keep Thiên Thành & all city borders 100% dry land!
  const nearCityNorthWest = (side === 'west' && s < 0.22) || (side === 'north' && s < 0.18);
  if (nearCityNorthWest) return 0;
  // Outer world borders stay gentle & flush; inter-continent ocean coasts have lively capes, peninsulas & coves!
  const isOuterEdge =
    (side === 'west' && r.col === 0) ||
    (side === 'east' && r.col === COLS - 1) ||
    (side === 'north' && r.row === 0) ||
    (side === 'south' && r.row === ROWS - 1);
  if (isOuterEdge) {
    return 0;
  }
  const wave =
    Math.sin(s * Math.PI * 5 + seed) * 125 +
    Math.cos(s * Math.PI * 9 - seed * 1.4) * 62 +
    Math.sin(s * Math.PI * 15 + seed * 0.7) * 28 +
    42; // +42px net outward bias so playable land area is strictly >= original rectangle!
  // Taper cleanly near corners so polygons join seamlessly
  const cornerFade = Math.sin(s * Math.PI);
  return wave * (0.35 + 0.65 * Math.pow(cornerFade, 0.55));
}

function buildRegionLandPolygon(r) {
  const pts = [];
  const segs = 24;
  // North edge (left -> right)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = r.x + t * r.w;
    const y = r.y - getCoastOutOffset(r, 'north', t);
    pts.push([Math.round(x), Math.round(y)]);
  }
  // East edge (top -> bottom)
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const x = r.x + r.w + getCoastOutOffset(r, 'east', t);
    const y = r.y + t * r.h;
    pts.push([Math.round(x), Math.round(y)]);
  }
  // South edge (right -> left)
  for (let i = 1; i <= segs; i++) {
    const t = 1 - i / segs;
    const x = r.x + t * r.w;
    const y = r.y + r.h + getCoastOutOffset(r, 'south', t);
    pts.push([Math.round(x), Math.round(y)]);
  }
  // West edge (bottom -> top)
  for (let i = 1; i < segs; i++) {
    const t = 1 - i / segs;
    const x = r.x - getCoastOutOffset(r, 'west', t);
    const y = r.y + t * r.h;
    pts.push([Math.round(x), Math.round(y)]);
  }
  return pts;
}

export const REGIONS = REGION_DEFS.map((d) => {
  const o = regionOrigin(d.col, d.row);
  const isStarter = d.id === 0;
  const cityRect = isStarter
    ? { x: 0, y: 0, w: CW, h: CW }
    : { x: o.x + 240, y: o.y + 220, w: 720, h: 580 };
  const tpX = isStarter ? 560 : cityRect.x + 230;
  const tpY = isStarter ? 560 : cityRect.y + 270;
  const veinX = isStarter ? 450 : cityRect.x + 480;
  const veinY = isStarter ? 820 : cityRect.y + 270;
  const reg = {
    ...d,
    x: o.x, y: o.y, w: ZONE_W, h: ZONE_H,
    cityRect,
    tp: { x: tpX, y: tpY, r: 54 },
    cityVein: { x: veinX, y: veinY, r: 72 },
  };
  reg.landPoly = buildRegionLandPolygon(reg);
  return reg;
});

// Scenic Genshin-style Archipelago Satellite Islets dotted inside the Great Ocean straits
export const SEA_ISLETS = [];
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS - 1; col++) {
    const rA = REGIONS[row * COLS + col];
    const seaCx = rA.x + ZONE_W + SEA_CHANNEL_W / 2;
    const spots = [0.22, 0.50, 0.78];
    spots.forEach((f, idx) => {
      const cy = rA.y + ZONE_H * f + ((col + idx) % 2 === 0 ? -180 : 180);
      const rx = 115 + ((col * 37 + idx * 53) % 55);
      const ry = 145 + ((row * 41 + idx * 67) % 70);
      const seed = (row * 11 + col * 5 + idx * 3 + 1) * 1.37;
      const pts = [];
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        const wob = 1 + 0.16 * Math.sin(a * 2 + seed) + 0.1 * Math.cos(a * 3 - seed);
        pts.push([Math.round(seaCx + Math.cos(a) * rx * wob), Math.round(cy + Math.sin(a) * ry * wob)]);
      }
      SEA_ISLETS.push({
        id: `islet_v_${row}_${col}_${idx}`,
        cx: seaCx, cy, rx, ry, seed, pts,
        bg: rA.bg,
        regionId: rA.id,
      });
    });
  }
}
for (let col = 0; col < COLS; col++) {
  const rTop = REGIONS[col];
  const seaCy = rTop.y + ZONE_H + SEA_CHANNEL_W / 2;
  [0.28, 0.68].forEach((f, idx) => {
    const cx = rTop.x + ZONE_W * f + (idx === 0 ? 120 : -140);
    const rx = 155 + ((col * 29 + idx * 47) % 60);
    const ry = 110 + ((col * 31 + idx * 43) % 48);
    const seed = (col * 7 + idx * 5 + 2) * 1.91;
    const pts = [];
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const wob = 1 + 0.15 * Math.sin(a * 2 + seed) + 0.09 * Math.cos(a * 3 - seed);
      pts.push([Math.round(cx + Math.cos(a) * rx * wob), Math.round(seaCy + Math.sin(a) * ry * wob)]);
    }
    SEA_ISLETS.push({
      id: `islet_h_${col}_${idx}`,
      cx, cy: seaCy, rx, ry, seed, pts,
      bg: rTop.bg,
      regionId: rTop.id,
    });
  });
}

// Signed distance inside continent/islet land (>0: land/beach, 0..-95: walkable turquoise surf, <-95: deep sea)
export function getLandSignedMargin(x, y) {
  let best = -1e9;
  for (let i = 0; i < REGIONS.length; i++) {
    const r = REGIONS[i];
    if (x < r.x - 420 || x > r.x + r.w + 420 || y < r.y - 420 || y > r.y + r.h + 420) continue;
    const tX = Math.max(0, Math.min(1, (x - r.x) / r.w));
    const tY = Math.max(0, Math.min(1, (y - r.y) / r.h));
    const west = r.x - getCoastOutOffset(r, 'west', tY);
    const east = r.x + r.w + getCoastOutOffset(r, 'east', tY);
    const north = r.y - getCoastOutOffset(r, 'north', tX);
    const south = r.y + r.h + getCoastOutOffset(r, 'south', tX);
    const margin = Math.min(x - west, east - x, y - north, south - y);
    if (margin > best) best = margin;
  }
  for (let i = 0; i < SEA_ISLETS.length; i++) {
    const isl = SEA_ISLETS[i];
    const dx = x - isl.cx;
    const dy = y - isl.cy;
    if (Math.abs(dx) > isl.rx * 1.45 + 140 || Math.abs(dy) > isl.ry * 1.45 + 140) continue;
    const a = Math.atan2(dy, dx);
    const wob = 1 + 0.16 * Math.sin(a * 2 + isl.seed) + 0.1 * Math.cos(a * 3 - isl.seed);
    const ex = isl.rx * wob;
    const ey = isl.ry * wob;
    const norm = Math.sqrt((dx * dx) / (ex * ex) + (dy * dy) / (ey * ey));
    const avgR = (ex + ey) * 0.5;
    const margin = (1 - norm) * avgR;
    if (margin > best) best = margin;
  }
  return best;
}

export const SHALLOW_SEA_DEPTH = 95;
export const BEACH_WIDTH = 175;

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

export function isPointInAnyWater(x, y, pad = 0) {
  return Boolean(isPointInWater(x, y, pad) || isPointInDeepSea(x, y, pad));
}

export function isSafeInteriorLand(x, y, minInset = 220) {
  return getLandSignedMargin(x, y) >= minInset && !isPointInWater(x, y, 40);
}

// Find nearest safe beach / dry land coordinate (used for Save Migration & Khinh Công rescue)
export function findNearestSafeShore(x, y) {
  const px = Number.isFinite(x) ? x : 560;
  const py = Number.isFinite(y) ? y : 600;
  if (!isPointInDeepSea(px, py, 20) && !isPointInWater(px, py, 16)) {
    return { x: px, y: py };
  }
  // Project onto nearest continent interior with safe beach inset (260px inside coastline)
  let best = null;
  let bestDist = Infinity;
  for (const r of REGIONS) {
    const cx = Math.max(r.x + 280, Math.min(r.x + r.w - 280, px));
    const cy = Math.max(r.y + 280, Math.min(r.y + r.h - 280, py));
    const d = Math.hypot(cx - px, cy - py);
    if (d < bestDist && !isPointInDeepSea(cx, cy, 40) && !isPointInWater(cx, cy, 32)) {
      bestDist = d;
      best = { x: Math.round(cx), y: Math.round(cy) };
    }
  }
  return best || { x: 560, y: 600 };
}

export function getRegionAt(x, y) {
  for (const r of REGIONS) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
  }
  let best = REGIONS[0], bd = 1e12;
  for (const r of REGIONS) {
    const d = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2));
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

export const inCity = (x, y) => REGIONS.some((r) => x >= r.cityRect.x && x <= r.cityRect.x + r.cityRect.w && y >= r.cityRect.y && y <= r.cityRect.y + r.cityRect.h);

// Used by City Monster Barrier (Hộ Thành Đại Trận) to detect & repel any beast approaching a city safe zone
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
  const r = getRegionAt(x, y);
  if (getSeaZoneAt(x, y) === 'beach' || getSeaZoneAt(x, y) === 'shallow') return `Bãi Biển ${r.name}`;
  return r.name;
};

// Dark chasms & static inter-continent bridges removed — continents are separated by Genshin-style Great Ocean & Beaches!
// Kept as empty exports for backward compatibility with existing module imports.
export const BRIDGES = [];
export const CHASM_RECTS = [];
export const BRIDGE_RAILS = [];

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
  WATERS.push(buildOrganicLake(r.x + 2580, r.y + 1980, 300, 185, r.id * 2.3 + 1.1, r, mainLabel, kind, r.id === 0 || r.id === 2 || r.id === 4));
  WATERS.push(buildOrganicLake(r.x + 3320, r.y + 680, 215, 145, r.id * 3.7 + 4.2, r, '', kind, false));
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
  return null;
}

export const WATER_RECTS = WATERS.map((w) => ({
  x: w.cx - w.rx * 0.92,
  y: w.cy - w.ry * 0.92,
  w: w.rx * 1.84,
  h: w.ry * 1.84,
  kind: 'water',
  waterRef: w,
}));

export const ROADS = [];
for (const r of REGIONS) {
  const cx = r.tp.x, cy = r.tp.y;
  const midY = r.y + ZONE_H / 2;
  const midX = r.x + ZONE_W / 2;
  // Scenic roads leading out of cities toward coastal harbors & beaches
  if (r.col < COLS - 1) ROADS.push({ x1: cx, y1: cy, x2: r.x + ZONE_W - 220, y2: midY, c: r.road });
  if (r.col > 0) ROADS.push({ x1: r.x + 220, y1: midY, x2: cx, y2: cy, c: r.road });
  if (r.row === 0) ROADS.push({ x1: cx, y1: cy, x2: midX, y2: r.y + ZONE_H - 220, c: r.road });
  if (r.row === 1) ROADS.push({ x1: midX, y1: r.y + 220, x2: cx, y2: cy, c: r.road });
}

// Fixed NPCs across Thiên Thành & Regional Cities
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

// Legacy 2 story portals + 8 Hidden Dungeons (Phó Bản Ẩn) across the 10 regions!
export const HIDDEN_DUNGEONS = [
  {
    id: 'wolf_cave', name: 'Huyệt Động Cổ Lang', regionId: 0,
    x: REGIONS[0].x + 2160, y: REGIONS[0].y + 1880,
    rec: 'Trúc Cơ (cấp 10+)', minLv: 10, color: '#69f0ae', sprite: 'portal_wolf_cave',
    clue: 'Ẩn sau thác nước ven Hồ Thanh Vân (Thảo Nguyên)',
  },
  {
    id: 'poison_maze', name: 'Độc Chướng Mê Cung', regionId: 1,
    x: REGIONS[1].x + 2920, y: REGIONS[1].y + 1240,
    rec: 'Kim Đan (cấp 19+)', minLv: 19, color: '#ab47bc', sprite: 'portal_poison_maze',
    clue: 'Hốc cổ thụ nghìn năm sâu trong Rừng Tai Ương',
  },
  {
    id: 'dragon_palace', name: 'Long Cung Thủy Đáy', regionId: 2,
    x: REGIONS[2].x + 2260, y: REGIONS[2].y + 1960,
    rec: 'Nguyên Anh (cấp 28+)', minLv: 28, color: '#26c6da', sprite: 'portal_dragon_palace',
    clue: 'Đình đá cổ ven Hồ Linh Thủy (Thủy Động)',
  },
  {
    id: 'thunder_hall', name: 'Lôi Đế Cổ Điện', regionId: 3,
    x: REGIONS[3].x + 2420, y: REGIONS[3].y + 1320,
    rec: 'Hóa Thần (cấp 37+)', minLv: 37, color: '#7c4dff', sprite: 'portal_thunder_hall',
    requiresPillars: true,
    clue: 'Kích hoạt đủ 3 Trụ Lôi Cổ trong Lôi Vực để mở khóa',
  },
  {
    id: 'pyramid', name: 'Hoàng Sa Kim Tự Tháp', regionId: 5,
    x: REGIONS[5].x + 2120, y: REGIONS[5].y + 1260,
    rec: 'Hóa Thần (cấp 37+)', minLv: 37, color: '#ffb300', sprite: 'portal_pyramid',
    clue: 'Phế tích cổ giữa trung tâm Sa Mạc',
  },
  {
    id: 'blood_cavern', name: 'Huyết Hải Ma Quật', regionId: 6,
    x: REGIONS[6].x + 2180, y: REGIONS[6].y + 1920,
    rec: 'Luyện Hư (cấp 46+)', minLv: 46, color: '#ff1744', sprite: 'portal_blood_cavern',
    clue: 'Ven dòng Huyết Hà sôi sục tại Ma Vực',
  },
  {
    id: 'nether_valley', name: 'U Minh Hoàng Tuyền Cốc', regionId: 7,
    x: REGIONS[7].x + 2980, y: REGIONS[7].y + 1520,
    rec: 'Hợp Thể (cấp 55+)', minLv: 55, color: '#651fff', sprite: 'portal_nether_valley',
    clue: 'Khối Hắc Diệu Thạch khổng lồ ở Địa Thâm Uyên',
  },
  {
    id: 'ice_palace', name: 'Hàn Băng Tuyệt Cung', regionId: 8,
    x: REGIONS[8].x + 2860, y: REGIONS[8].y + 1220,
    rec: 'Đại Thừa (cấp 64+)', minLv: 64, color: '#40c4ff', sprite: 'portal_ice_palace',
    clue: 'Vách băng cổ vĩnh cửu tại Băng Vực',
  },
];

// 3 Ancient Thunder Pillars in Lôi Vực (region 3) that unlock Lôi Đế Cổ Điện
export const THUNDER_PILLARS = [
  { id: 0, name: 'Trụ Lôi Đông', x: REGIONS[3].x + 2760, y: REGIONS[3].y + 1320 },
  { id: 1, name: 'Trụ Lôi Tây', x: REGIONS[3].x + 2080, y: REGIONS[3].y + 1320 },
  { id: 2, name: 'Trụ Lôi Bắc', x: REGIONS[3].x + 2420, y: REGIONS[3].y + 980 },
];

// Phi Thăng Đài in Thần Vực Hỗn Nguyên (region 9) — Gateway to Thánh Thiên Giới
export const ASCENSION_ALTAR = {
  x: REGIONS[9].x + 2150,
  y: REGIONS[9].y + 1340,
  r: 86,
  name: 'Phi Thăng Đài (Cổng Thánh Thiên Giới)',
  sprite: 'prop_ascension_altar',
};

export const PORTALS = [
  { id: 'tomb', name: 'Cổ Mộ Hồn Thú', regionId: 5, x: REGIONS[5].x + 3400, y: REGIONS[5].y + 1100, rec: 'Đề nghị: Trúc Cơ (cấp 10+)', color: '#a855f7', sprite: 'prop_portal' },
  { id: 'hall', name: 'Hồn Điện Tổng Đàn', regionId: 6, x: REGIONS[6].x + 3400, y: REGIONS[6].y + 980, rec: 'Đề nghị: Kim Đan (cấp 19+)', color: '#ef4444', sprite: 'prop_portal' },
  ...HIDDEN_DUNGEONS,
];

export const LINH_MACH = REGIONS[0].cityVein;
// Kept as legacy export for story objective fallback (tribulation can now trigger ANYWHERE outside safe cities!)
export const TRIBULATION_GROUND = { x: 2450, y: 1120, r: 130 };

export const GUARD_WAYPOINTS = [
  [220, 220], [1380, 220], [1380, 1380], [220, 1380], [820, 820],
];

// Bustling Thiên Thành Architecture (12 distinct Nano Banana buildings) + Regional City Camps
export const BUILDINGS = [
  // Core Thiên Thành landmarks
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
  if (Math.abs(y - (r.y + ZONE_H / 2)) < 195 && (x < r.x + 320 || x > r.x + ZONE_W - 320)) return true;
  if (Math.abs(x - (r.x + ZONE_W / 2)) < 195 && (y < r.y + 320 || y > r.y + ZONE_H - 320)) return true;
  if (isPointInWater(x, y, 52) || isPointInDeepSea(x, y, 220)) return true;
  if (PORTALS.some((p) => Math.hypot(x - p.x, y - p.y) < 170)) return true;
  if (Math.hypot(x - ASCENSION_ALTAR.x, y - ASCENSION_ALTAR.y) < 190) return true;
  return false;
}

export function generateOverworldProps() {
  let sd = 41;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const solidProps = [];
  const groundDetails = [];

  // Scenic Thiên Thành plaza ornaments: stone lanterns, stele, weeping willows, peach trees & waterfall feature
  const cityOrnaments = [
    { x: 520, y: 220, w: 40, h: 56, sprite: 'prop_stone_lantern' },
    { x: 760, y: 220, w: 40, h: 56, sprite: 'prop_stone_lantern' },
    { x: 480, y: 500, w: 40, h: 56, sprite: 'prop_stone_lantern' },
    { x: 640, y: 500, w: 40, h: 56, sprite: 'prop_stone_lantern' },
    { x: 960, y: 610, w: 48, h: 66, sprite: 'prop_stele' },
    { x: 145, y: 420, w: 108, h: 118, sprite: 'prop_willow', sway: true },
    { x: 145, y: 780, w: 104, h: 114, sprite: 'prop_peach', sway: true },
    { x: 1420, y: 340, w: 106, h: 116, sprite: 'prop_peach', sway: true },
    { x: 1420, y: 980, w: 108, h: 118, sprite: 'prop_willow', sway: true },
    { x: 130, y: 1380, w: 106, h: 116, sprite: 'prop_waterfall' },
    { x: 2220, y: 1850, w: 118, h: 126, sprite: 'prop_waterfall' }, // Waterfall next to Huyệt Động Cổ Lang!
  ];
  for (const co of cityOrnaments) {
    groundDetails.push({
      x: co.x, y: co.y, drawW: co.w, drawH: co.h,
      sprite: co.sprite, flipX: false, sway: !!co.sway, regionId: 0,
    });
  }

  for (const r of REGIONS) {
    // 1. Majestic Mountain Ranges
    const mtnSpots = [
      [r.x + 2100, r.y + 190], [r.x + 2420, r.y + 220], [r.x + 3820, r.y + 260],
      [r.x + 3890, r.y + 2350], [r.x + 1920, r.y + 2460], [r.x + 620, r.y + 2440],
      [r.x + 2950, r.y + 1180], [r.x + 1780, r.y + 1780],
    ];
    for (const [mx, my] of mtnSpots) {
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
        groundDetails.push({
          x: mx + Math.cos(ang) * dist,
          y: my + 24 + Math.sin(ang) * (dist * 0.55),
          drawW: 48 + rnd() * 22,
          drawH: 44 + rnd() * 18,
          sprite: k === 0 ? 'prop_rock_cluster' : r.clutter[Math.floor(rnd() * r.clutter.length)],
          flipX: rnd() < 0.5,
          sway: k > 0,
          regionId: r.id,
        });
      }
    }

    // 2. Natural Clustered Groves of Diverse Trees
    const groveCount = r.id === 0 || r.id === 1 ? 22 : 16;
    for (let g = 0; g < groveCount; g++) {
      const gx = r.x + 180 + rnd() * (r.w - 360);
      const gy = r.y + 180 + rnd() * (r.h - 360);
      if (isBlockedForScenery(gx, gy, r, 100)) continue;

      const treesInGrove = 2 + Math.floor(rnd() * 3);
      for (let t = 0; t < treesInGrove; t++) {
        const tx = gx + (rnd() - 0.5) * 190;
        const ty = gy + (rnd() - 0.5) * 150;
        if (tx < r.x + 100 || tx > r.x + r.w - 100 || ty < r.y + 100 || ty > r.y + r.h - 100) continue;
        if (isBlockedForScenery(tx, ty, r, 90)) continue;
        const sc = 0.85 + rnd() * 0.4;
        const tSprite = r.trees[Math.floor(rnd() * r.trees.length)];
        solidProps.push({
          x: tx, y: ty,
          r: Math.round(20 * sc),
          drawW: Math.round(108 * sc),
          drawH: Math.round(118 * sc),
          sprite: tSprite,
          flipX: rnd() < 0.5,
          kind: 'tree',
          sway: tSprite.includes('tree') || tSprite.includes('bamboo') || tSprite.includes('peach') || tSprite.includes('palm'),
          regionId: r.id,
        });

        const clutterN = r.id === 0 ? 3 : 2;
        for (let c = 0; c < clutterN; c++) {
          const cx = tx + (rnd() - 0.5) * 95;
          const cy = ty + 8 + (rnd() - 0.5) * 58;
          if (isPointInWater(cx, cy, 24) || isPointInDeepSea(cx, cy, 180)) continue;
          const cs = r.clutter[Math.floor(rnd() * r.clutter.length)];
          const cScale = 0.8 + rnd() * 0.4;
          groundDetails.push({
            x: cx, y: cy,
            drawW: Math.round(46 * cScale),
            drawH: Math.round(42 * cScale),
            sprite: cs,
            flipX: rnd() < 0.5,
            sway: cs === 'prop_grass_tuft' || cs === 'prop_flowers' || cs === 'prop_bush_green',
            regionId: r.id,
          });
        }
      }
    }

    // 3. Meadow Grass & Flower Patches
    const patchCount = r.id === 0 || r.id === 4 ? 32 : 16;
    for (let p = 0; p < patchCount; p++) {
      const px = r.x + 140 + rnd() * (r.w - 280);
      const py = r.y + 140 + rnd() * (r.h - 280);
      if (isBlockedForScenery(px, py, r, 60)) continue;
      for (let k = 0; k < 3; k++) {
        const cs = r.clutter[Math.floor(rnd() * r.clutter.length)];
        const sc = 0.75 + rnd() * 0.45;
        groundDetails.push({
          x: px + (rnd() - 0.5) * 76,
          y: py + (rnd() - 0.5) * 52,
          drawW: Math.round(44 * sc),
          drawH: Math.round(40 * sc),
          sprite: cs,
          flipX: rnd() < 0.5,
          sway: cs === 'prop_grass_tuft' || cs === 'prop_flowers' || cs === 'prop_bush_green',
          regionId: r.id,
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

  return { solidProps, groundDetails };
}

// 8 original + 10 new v12 Townfolk NPCs strolling & chatting in cities!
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
  'Có tới 8 Phó Bản Ẩn rải khắp đại lục — sau thác nước Hồ Thanh Vân ở Thảo Nguyên nghe nói có Huyệt Động Cổ Lang!',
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
