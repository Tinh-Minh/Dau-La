import { assets } from '../core/assetLoader.js';
import { getPlotProgress, getPlotSpriteKey, CROP_DEFS } from '../systems/farming.js';
import { getChildSprite } from '../systems/familySystem.js';
import { drawPointLightHalo, enqueueCustomMapItems } from './worldParadiseArtPass.js';
import { applyLayoutOverridesToItems, drawGroundedTransformedSprite, inferDefaultRenderLayer } from '../data/mapLayoutOverrides.js';

// =============================================================================
// SHARED CONSTANTS & LAYOUTS FOR SƠN MÔN (2800x2000) & GIA VIÊN (2200x1600)
// =============================================================================

export const SECT_W = 2800;
export const SECT_H = 2000;

export const SECT_LOCS = {
  gate: { x: 1400, y: 1730, r: 115, sprite: 'sect_gate', label: 'Sơn Môn Đại Môn' },
  mainHall: { x: 1400, y: 420, r: 155, sprite: 'sect_main_hall', label: 'Tông Chủ Đại Điện' },
  library: { x: 520, y: 740, r: 125, sprite: 'sect_library', label: 'Tàng Kinh Các' },
  training: { x: 1400, y: 1130, r: 155, sprite: 'sect_training_ground', label: 'Luyện Võ Trường' },
  garden: { x: 2260, y: 720, r: 135, sprite: 'sect_herb_garden', label: 'Dược Viên & Đan Phòng' },
  teleport: { x: 2260, y: 1650, r: 82, sprite: 'array_teleport', label: 'Trận Truyền Tống' },
};

// Curved spirit stream polyline + lotus pond + 2 walkable bridges in Sơn Môn
export const SECT_STREAM_POINTS = [
  [360, 120], [520, 320], [740, 520], [880, 740], [900, 1020],
  [980, 1280], [1180, 1410], [1540, 1410], [1880, 1340], [2180, 1340], [2680, 1380],
];
export const SECT_POND = { x: 2200, y: 1340, rx: 220, ry: 128 };
export const SECT_BRIDGES = [
  { x: 900, y: 980, w: 156, h: 108, sprite: 'bridge_jade', label: 'Cầu Ngọc Tây', legacyOnly: true },
  { x: 1400, y: 1410, w: 248, h: 186, sprite: 'sect_jade_arch_bridge_grand', label: 'Cầu Ngọc Trung Tâm', primaryGrand: true },
  { x: 1890, y: 1340, w: 146, h: 104, sprite: 'bridge_wood', label: 'Cầu Gỗ Hồ Sen', legacyOnly: true },
];

export const HOMESTEAD_W = 2200;
export const HOMESTEAD_H = 1600;

export const HS_LOCS = {
  gate: { x: 1100, y: 1435, r: 88, sprite: 'prop_homestead_gate', label: 'Cổng Gia Viên' },
  house: { x: 1100, y: 380, r: 155, label: 'Chính Điện Gia Viên' },
  pond: { x: 1680, y: 1020, rx: 245, ry: 160, label: 'Ao Cá Koi Linh Thủy' },
  pier: { x: 1455, y: 1020, r: 78, sprite: 'prop_fishing_pier', label: 'Cầu Câu Cá' },
  stove: { x: 740, y: 495, r: 74, sprite: 'prop_cooking_stove', label: 'Bếp Nấu Ăn' },
  coop: { x: 1560, y: 485, r: 84, sprite: 'prop_spirit_coop', label: 'Chuồng Gà Linh' },
  forge: { x: 350, y: 505, r: 76, sprite: 'bldg_forge', label: 'Lò Rèn Gia Viên' },
  alchemy: { x: 350, y: 695, r: 76, sprite: 'prop_pill_cauldron_outdoor', label: 'Lò Luyện Đan' },
  vein: { x: 1100, y: 685, r: 84, sprite: 'prop_spirit_vein_lotus', label: 'Tiểu Linh Mạch' },
  farmOrigin: { x: 300, y: 920, cols: 6, cellW: 108, cellH: 86 },
};

// =============================================================================
// DETERMINISTIC HASH & HELPERS
// =============================================================================

function hash2d(x, y, seed = 1) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function drawSoftShadow(ctx, x, y, rx, ry) {
  ctx.save();
  ctx.fillStyle = 'rgba(12, 18, 16, 0.34)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function canUseOffscreenCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function pushProp(renderQueue, vLeft, vRight, vTop, vBottom, {
  x, y, w, h, sprite, sway = 0, now = 0, phase = 0, flipX = false, flipY = false, rotation = 0, renderLayer = null, footOffsetY = 0, shadowRx = 0, shadowRy = 0, fallbackFn = null,
}) {
  if (x + w < vLeft - 80 || x - w > vRight + 80 || y + 60 < vTop - 80 || y - h > vBottom + 80) return;
  const layer = renderLayer || inferDefaultRenderLayer({ sprite });
  const footY = y + (Number(footOffsetY) || 0);
  renderQueue.push({
    y: layer === 'ground' ? (-1e8 + y * 0.0001) : footY,
    draw: () => {
      if (shadowRx > 0 && layer !== 'ground') drawSoftShadow(ctxRef.current, x, y - 2, shadowRx, shadowRy || shadowRx * 0.38);
      const img = assets.getImage(sprite);
      if (img) {
        const shear = (sway > 0 && !(rotation % 360)) ? Math.sin(now * 1.45 + phase) * sway : 0;
        drawGroundedTransformedSprite(ctxRef.current, img, x, y, w, h, {
          rotation,
          flipX,
          flipY,
          sway: shear,
        });
      } else if (fallbackFn) {
        fallbackFn(ctxRef.current);
      }
    },
  });
}

// Lightweight context reference for queued draw closures
const ctxRef = { current: null };

// =============================================================================
// CHUNK CACHING (512x512 OFFSCREEN CANVAS TILES)
// =============================================================================

const CHUNK_SZ = 512;
const sectChunkCache = new Map();
let sectCacheTileVer = -1;

const hsChunkCache = new Map();
let hsCacheTileVer = -1;

function drawStonePathSegment(ctx, x, y, w, h, tileKey, borderColor = 'rgba(72, 62, 46, 0.48)') {
  const tile = assets.getImage(tileKey);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.clip();
  if (tile) {
    const step = 64;
    for (let ty = Math.floor(y / step) * step; ty < y + h; ty += step) {
      for (let tx = Math.floor(x / step) * step; tx < x + w; tx += step) {
        ctx.drawImage(tile, tx, ty, step, step);
      }
    }
  } else {
    ctx.fillStyle = '#c4b698';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.stroke();
}

function drawCurvedStreamBase(ctx, points, width) {
  if (!points.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      ctx.quadraticCurveTo(points[i][0], points[i][1], mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last[0], last[1]);
  };

  // Sandy/mossy riverbank
  trace();
  ctx.strokeStyle = '#6f7c62';
  ctx.lineWidth = width + 22;
  ctx.stroke();

  // Shallow turquoise rim
  trace();
  ctx.strokeStyle = '#2e8b9c';
  ctx.lineWidth = width + 6;
  ctx.stroke();

  // Deep jade stream water
  trace();
  ctx.strokeStyle = '#18637a';
  ctx.lineWidth = Math.max(18, width - 14);
  ctx.stroke();

  ctx.restore();
}

function paintOrganicSanctuaryGrass(ctx, ox, oy, w, h, mapW, mapH, seed) {
  const meadowImg = assets.getImage('env_ground_meadow_rich');
  if (meadowImg) {
    const tileSz = 256;
    const minX = Math.max(0, Math.floor(ox / tileSz) * tileSz);
    const maxX = Math.min(mapW, ox + w + tileSz);
    const minY = Math.max(0, Math.floor(oy / tileSz) * tileSz);
    const maxY = Math.min(mapH, oy + h + tileSz);
    ctx.save();
    ctx.globalAlpha = 0.88;
    for (let ty = minY; ty < maxY; ty += tileSz) {
      for (let tx = minX; tx < maxX; tx += tileSz) {
        const hv = hash2d(tx / tileSz, ty / tileSz, seed);
        ctx.save();
        ctx.translate(tx + tileSz * 0.5, ty + tileSz * 0.5);
        if (hv > 0.5) ctx.scale(-1, 1);
        if (Math.floor(hv * 10) % 2 === 1) ctx.scale(1, -1);
        ctx.drawImage(meadowImg, -tileSz * 0.5, -tileSz * 0.5, tileSz, tileSz);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  // Soft sunlit dappled mottling to erase any rectangular seam
  ctx.save();
  const patch = 190;
  for (let py = Math.floor(oy / patch) * patch; py <= oy + h + patch; py += patch) {
    for (let px = Math.floor(ox / patch) * patch; px <= ox + w + patch; px += patch) {
      const hv = hash2d(px, py, seed + 5);
      ctx.fillStyle = hv > 0.5 ? 'rgba(195, 212, 118, 0.12)' : 'rgba(24, 58, 40, 0.11)';
      ctx.beginPath();
      ctx.ellipse(px + (hv - 0.5) * 60, py + (hash2d(py, px, seed) - 0.5) * 60, 82 + hv * 58, 56 + hv * 40, hv * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintSectTerrain(ctx, ox, oy, w, h) {
  ctx.save();
  ctx.translate(-ox, -oy);

  // Lot 2B — Sơn Môn Bản Môn (2800×2000): Render hand-painted 256×256 CHUNKED_MAP ground (11×8 = 88 chunks)!
  const chunkSz = 256;
  const minTx = Math.max(0, Math.floor(ox / chunkSz));
  const maxTx = Math.min(10, Math.floor((ox + w - 1) / chunkSz));
  const minTy = Math.max(0, Math.floor(oy / chunkSz));
  const maxTy = Math.min(7, Math.floor((oy + h - 1) / chunkSz));

  let loadedChunks = 0;
  let totalChunks = 0;
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      totalChunks++;
      if (assets.getImage(`sm_chunk_${tx}_${ty}`)) loadedChunks++;
    }
  }

  // Only paint procedural fallback underneath while chunks are still streaming in
  if (loadedChunks < totalChunks) {
    const t1 = assets.getImage('tile_grass_1');
    const t2 = assets.getImage('tile_grass_2');
    const tf = assets.getImage('tile_forest');
    const step = 64;
    const minX = Math.max(0, Math.floor(ox / step) * step);
    const maxX = Math.min(SECT_W, ox + w + step);
    const minY = Math.max(0, Math.floor(oy / step) * step);
    const maxY = Math.min(SECT_H, oy + h + step);

    for (let ty = minY; ty < maxY; ty += step) {
      for (let tx = minX; tx < maxX; tx += step) {
        const edgeDist = Math.min(tx, SECT_W - tx, ty, SECT_H - ty);
        const hv = hash2d(tx / step, ty / step, 17);
        const tile = edgeDist < 192 && tf ? tf : (hv < 0.56 ? t1 : t2);
        if (tile) {
          ctx.drawImage(tile, tx, ty, step, step);
        } else {
          ctx.fillStyle = edgeDist < 192 ? '#234237' : (hv < 0.5 ? '#355f47' : '#3d694f');
          ctx.fillRect(tx, ty, step, step);
        }
      }
    }
    paintOrganicSanctuaryGrass(ctx, ox, oy, w, h, SECT_W, SECT_H, 107);
    const stoneKey = assets.getImage('env_ground_city_flagstone') ? 'env_ground_city_flagstone' : 'tile_city_stone';
    drawStonePathSegment(ctx, 1320, 500, 160, 1270, stoneKey);
    drawStonePathSegment(ctx, 1080, 250, 640, 355, stoneKey, 'rgba(218, 188, 118, 0.55)');
    drawStonePathSegment(ctx, 1110, 955, 580, 350, stoneKey, 'rgba(218, 188, 118, 0.48)');
    drawCurvedStreamBase(ctx, SECT_STREAM_POINTS, 76);
  }

  // Draw crisp 256×256 hand-painted Sơn Môn ground chunks seamlessly across 0..2800, 0..2000
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cImg = assets.getImage(`sm_chunk_${tx}_${ty}`);
      if (!cImg) continue;
      const drawW = Math.min(chunkSz, SECT_W - tx * chunkSz);
      const drawH = Math.min(chunkSz, SECT_H - ty * chunkSz);
      ctx.drawImage(cImg, tx * chunkSz, ty * chunkSz, drawW, drawH);
    }
  }

  ctx.restore();
}

function getSectChunk(cx, cy) {
  if (sectCacheTileVer !== assets.tileVersion) {
    sectChunkCache.clear();
    sectCacheTileVer = assets.tileVersion;
  }
  const key = `${cx}_${cy}`;
  let c = sectChunkCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = CHUNK_SZ;
    c.height = CHUNK_SZ;
    const cctx = c.getContext('2d');
    paintSectTerrain(cctx, cx * CHUNK_SZ, cy * CHUNK_SZ, CHUNK_SZ, CHUNK_SZ);
    sectChunkCache.set(key, c);
  }
  return c;
}

function paintHomesteadTerrain(ctx, ox, oy, w, h) {
  ctx.save();
  ctx.translate(-ox, -oy);

  // Lot 2A — Gia Viên Cá Nhân (2200×1600): Render hand-painted 256×256 CHUNKED_MAP ground (9×7 chunks)!
  const chunkSz = 256;
  const minTx = Math.max(0, Math.floor(ox / chunkSz));
  const maxTx = Math.min(8, Math.floor((ox + w - 1) / chunkSz));
  const minTy = Math.max(0, Math.floor(oy / chunkSz));
  const maxTy = Math.min(6, Math.floor((oy + h - 1) / chunkSz));

  let loadedChunks = 0;
  let totalChunks = 0;
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      totalChunks++;
      if (assets.getImage(`hs_chunk_${tx}_${ty}`)) loadedChunks++;
    }
  }

  // Only paint procedural fallback underneath if chunks are still streaming in
  if (loadedChunks < totalChunks) {
    const t1 = assets.getImage('tile_grass_1');
    const t2 = assets.getImage('tile_grass_2');
    const step = 64;
    const minX = Math.max(0, Math.floor(ox / step) * step);
    const maxX = Math.min(HOMESTEAD_W, ox + w + step);
    const minY = Math.max(0, Math.floor(oy / step) * step);
    const maxY = Math.min(HOMESTEAD_H, oy + h + step);
    for (let ty = minY; ty < maxY; ty += step) {
      for (let tx = minX; tx < maxX; tx += step) {
        const hv = hash2d(tx / step, ty / step, 42);
        const tile = hv < 0.62 ? t1 : t2;
        if (tile) ctx.drawImage(tile, tx, ty, step, step);
        else { ctx.fillStyle = hv < 0.5 ? '#5c8c4c' : '#659654'; ctx.fillRect(tx, ty, step, step); }
      }
    }
  }

  // Draw crisp 256×256 hand-painted Gia Viên ground chunks seamlessly across 0..2200, 0..1600
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cImg = assets.getImage(`hs_chunk_${tx}_${ty}`);
      if (!cImg) continue;
      const drawW = Math.min(chunkSz, HOMESTEAD_W - tx * chunkSz);
      const drawH = Math.min(chunkSz, HOMESTEAD_H - ty * chunkSz);
      ctx.drawImage(cImg, tx * chunkSz, ty * chunkSz, drawW, drawH);
    }
  }

  ctx.restore();
}

function getHomesteadChunk(cx, cy) {
  if (hsCacheTileVer !== assets.tileVersion) {
    hsChunkCache.clear();
    hsCacheTileVer = assets.tileVersion;
  }
  const key = `${cx}_${cy}`;
  let c = hsChunkCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = CHUNK_SZ;
    c.height = CHUNK_SZ;
    const cctx = c.getContext('2d');
    paintHomesteadTerrain(cctx, cx * CHUNK_SZ, cy * CHUNK_SZ, CHUNK_SZ, CHUNK_SZ);
    hsChunkCache.set(key, c);
  }
  return c;
}

// =============================================================================
// STATIC SCENERY LISTS (GENERATED DETERMINISTICALLY ONCE)
// =============================================================================

function buildSectScenery() {
  const props = [];

  // Lot 2B — Bespoke Hand-Painted Sơn Môn Artist Props (Clean open sanctuary, ZERO clutter over terraces/Bagua/stream!)
  // 1) Ảnh 2: Cloud Cliff Rim & Ancient Bonsai Pines framing outer cloud cliffs beyond walkable paths & buildings
  props.push({ x: 315, y: 315, w: 450, h: 225, sprite: 'sect_cloud_cliff_rim' });
  props.push({ x: 2485, y: 315, w: 450, h: 225, sprite: 'sect_cloud_cliff_rim', flipX: true });
  props.push({ x: 325, y: 1795, w: 430, h: 215, sprite: 'sect_cloud_cliff_rim' });

  // 2) Ảnh 3: Martial Weapon Rack, Wooden Dummies & Crimson Banners on pure flat green lawns flanking Bagua Arena (100% clear of stream & arena!)
  props.push({ x: 1125, y: 1015, w: 224, h: 150, sprite: 'sect_martial_weapon_rack_banner', shadowRx: 72, shadowRy: 22 });
  props.push({ x: 1795, y: 1055, w: 224, h: 150, sprite: 'sect_martial_weapon_rack_banner', flipX: true, shadowRx: 72, shadowRy: 22 });

  // Tasteful Outer-Corner Framing Trees ONLY (preserving 100% of the hand-painted terraces, waterfall, stream & lotus pond!)
  const perimeterTrees = [
    [880, 265, 'env_tree_peach_blossom'], [1920, 265, 'env_tree_peach_blossom'],
    [255, 1120, 'env_tree_ancient_pine'], [2545, 1100, 'env_tree_ginkgo_gold'],
    [965, 1795, 'env_tree_ancient_pine'], [1835, 1795, 'env_tree_ancient_pine'],
  ];
  perimeterTrees.forEach(([x, y, sp], idx) => {
    props.push({
      x, y, w: 196, h: 200,
      sprite: sp, sway: 0.032, phase: idx * 0.9, shadowRx: 52, shadowRy: 18, flipX: idx % 2 === 1,
    });
  });

  // Minimal Ceremonial Focal Accents: Gate Guardian Lions & Đại Điện Bronze Incense Burner (ground art already has carved avenue lanterns!)
  props.push({ x: 1235, y: 1735, w: 104, h: 110, sprite: 'env_guardian_lion_statue', shadowRx: 34, shadowRy: 13 });
  props.push({ x: 1565, y: 1735, w: 104, h: 110, sprite: 'env_guardian_lion_statue', flipX: true, shadowRx: 34, shadowRy: 13 });
  props.push({ x: 1400, y: 568, w: 104, h: 118, sprite: 'env_bronze_incense_burner', shadowRx: 34, shadowRy: 13 });

  return props;
}

function buildHomesteadScenery() {
  const props = [];

  // Lot 2A — 3 Bespoke Hand-Painted Gia Viên Y-Sort Focal Props (clean, open sightlines, zero clutter over paths/plots!)
  // 1) Ảnh 7: Curved Bamboo Courtyard Fence & White-Flower Wooden Arch Gate at South Entrance (open center archway for free passage!)
  props.push({ x: HS_LOCS.gate.x, y: 1515, w: 460, h: 230, sprite: 'hs_bamboo_courtyard_fence' });

  // 2) Ảnh 8: Taihu Koi Pond Rockery with Mini Waterfall cascading into the North Rim of Koi Pond (1680, 860..900)
  props.push({ x: 1685, y: 920, w: 300, h: 188, sprite: 'hs_koi_pond_rockery' });

  // 3) Ảnh 9: Purple-Pink Wisteria Tea Arbor on the open East/NE meadow lawn (220px clear of Coop, 635px from House, 240px North of Rockery!)
  props.push({ x: 1650, y: 695, w: 248, h: 248, sprite: 'hs_tea_wisteria_arbor', shadowRx: 74, shadowRy: 24 });

  // Tasteful Outer-Perimeter Framing Trees ONLY (preserving 100% of the hand-painted courtyard, paths, farm & Koi pond!)
  const perimeterTrees = [
    [155, 205, 'env_tree_peach_blossom'], [615, 165, 'env_tree_ginkgo_gold'],
    [1595, 165, 'env_tree_peach_blossom'], [2025, 225, 'env_tree_bamboo_grove'],
    [140, 800, 'env_tree_bamboo_grove'], [140, 1420, 'env_tree_bamboo_grove'],
    [2065, 520, 'env_tree_peach_blossom'], [2055, 1420, 'env_tree_ginkgo_gold'],
  ];
  perimeterTrees.forEach(([x, y, sp], idx) => {
    props.push({
      x, y, w: 196, h: 198,
      sprite: sp, sway: 0.032, phase: idx * 0.85, shadowRx: 54, shadowRy: 18, flipX: idx % 2 === 1,
    });
  });

  // Symmetrical Warm Stone Lanterns lining the entrance, house stairs & Koi pond approach
  const lanterns = [
    [945, 1460], [1255, 1460], [925, 525], [1275, 525], [1425, 920],
  ];
  lanterns.forEach(([x, y], idx) => {
    props.push({ x, y, w: 68, h: 88, sprite: 'env_stone_lantern_warm', shadowRx: 20, shadowRy: 7, flipX: idx % 2 === 1 });
  });

  return props;
}

const SECT_SCENERY = applyLayoutOverridesToItems('private_sect', buildSectScenery(), 'PROP');
const HS_SCENERY = applyLayoutOverridesToItems('private_homestead', buildHomesteadScenery(), 'PROP');

export function getSectScenery() { return SECT_SCENERY; }
export function getHomesteadScenery() { return HS_SCENERY; }

// =============================================================================
// COLLIDERS FOR SMOOTH SLIDING & WALKABLE BRIDGES / FISHING PIER
// =============================================================================

export function getSectColliders() {
  const rects = [
    // Outer cliff perimeter
    { x: 0, y: 0, w: SECT_W, h: 120 },
    { x: 0, y: SECT_H - 95, w: SECT_W, h: 95 },
    { x: 0, y: 0, w: 120, h: SECT_H },
    { x: SECT_W - 120, y: 0, w: 120, h: SECT_H },
    // Building solid cores (back/center footprint only so front entrances & [E] remain accessible!)
    { x: SECT_LOCS.mainHall.x - 135, y: SECT_LOCS.mainHall.y - 110, w: 270, h: 145 },
    { x: SECT_LOCS.library.x - 85, y: SECT_LOCS.library.y - 105, w: 170, h: 140 },
    { x: SECT_LOCS.garden.x - 105, y: SECT_LOCS.garden.y - 95, w: 210, h: 125 },
    // Gate pillars (leave wide center archway x=1340..1460 completely walkable!)
    { x: SECT_LOCS.gate.x - 135, y: SECT_LOCS.gate.y - 65, w: 75, h: 90 },
    { x: SECT_LOCS.gate.x + 60, y: SECT_LOCS.gate.y - 65, w: 75, h: 90 },
    // Lotus Pond solid water core (east of wooden bridge x=1890)
    { x: 2010, y: 1245, w: 380, h: 190 },
    // Non-bridge stream segments (leaving wide gaps at x=900,y=980, x=1400,y=1410, x=1890,y=1340)
    { x: 855, y: 690, w: 68, h: 190 },
    { x: 915, y: 1105, w: 68, h: 190 },
    { x: 1080, y: 1375, w: 215, h: 64 },
    { x: 1510, y: 1375, w: 265, h: 64 },
  ];
  return rects;
}

export function getHomesteadColliders(G) {
  const hs = G && G.P && G.P.homestead;
  const tier = (hs && hs.houseTier) || 1;
  const rects = [
    // Bamboo fence perimeter (south wall leaves gate archway x=1040..1160 open)
    { x: 0, y: 0, w: HOMESTEAD_W, h: 135 },
    { x: 0, y: 0, w: 125, h: HOMESTEAD_H },
    { x: HOMESTEAD_W - 125, y: 0, w: 125, h: HOMESTEAD_H },
    { x: 0, y: HOMESTEAD_H - 130, w: 1020, h: 130 },
    { x: 1180, y: HOMESTEAD_H - 130, w: HOMESTEAD_W - 1180, h: 130 },
    // Main house solid back/core (front porch open for [E])
    { x: HS_LOCS.house.x - 130, y: HS_LOCS.house.y - 115, w: 260, h: 145 },
    // Spirit Koi Pond deep water (leaves fishing pier x=1380..1535, y=975..1065 completely walkable!)
    { x: 1545, y: 905, w: 345, h: 235 },
  ];
  if (tier >= 2) {
    rects.push({ x: HS_LOCS.coop.x - 56, y: HS_LOCS.coop.y - 52, w: 112, h: 66 });
  }
  if (tier >= 3) {
    rects.push({ x: HS_LOCS.forge.x - 54, y: HS_LOCS.forge.y - 56, w: 108, h: 70 });
  }
  return rects;
}

// =============================================================================
// AMBIENT PARTICLES (PETALS, BAMBOO LEAVES, MIST CLOUDS)
// =============================================================================

function drawAmbientParticles(ctx, vLeft, vRight, vTop, vBottom, now, mode = 'sect') {
  ctx.save();
  // Slow drifting mountain clouds on Sơn Môn
  if (mode === 'sect') {
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 410 + now * (12 + (i % 3) * 5)) % (SECT_W + 400)) - 200;
      const cy = i < 4 ? 100 + (i % 2) * 85 : SECT_H - 150 + (i % 2) * 70;
      if (cx + 220 < vLeft || cx - 220 > vRight || cy + 90 < vTop || cy - 90 > vBottom) continue;
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 175);
      grad.addColorStop(0, 'rgba(235, 250, 255, 0.24)');
      grad.addColorStop(1, 'rgba(235, 250, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 175, 58, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Drifting peach blossoms / bamboo leaves
  const count = 26;
  const maxW = mode === 'sect' ? SECT_W : HOMESTEAD_W;
  const maxH = mode === 'sect' ? SECT_H : HOMESTEAD_H;
  for (let i = 0; i < count; i++) {
    const px = ((hash2d(i, 1, 51) * maxW + now * (18 + (i % 5) * 4)) % maxW);
    const py = ((hash2d(i, 2, 51) * maxH + now * (11 + (i % 3) * 3) + Math.sin(now * 1.6 + i) * 14) % maxH);
    if (px < vLeft - 20 || px > vRight + 20 || py < vTop - 20 || py > vBottom + 20) continue;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(now * 1.4 + i);
    ctx.fillStyle = mode === 'sect'
      ? (i % 2 === 0 ? 'rgba(180, 245, 200, 0.72)' : 'rgba(255, 210, 225, 0.72)')
      : (i % 3 === 0 ? 'rgba(255, 192, 215, 0.78)' : 'rgba(255, 236, 170, 0.70)');
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// =============================================================================
// RENDER SƠN MÔN WORLD (CHUNK CACHED + Y-SORTED + VIEWPORT CULLED)
// =============================================================================

export function renderSectWorldRich(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, getQualityDef) {
  const sect = G && G.P && G.P.sect;
  if (!sect) return;
  ctxRef.current = ctx;

  // Backward-compatible fallback if called without renderQueue
  const localQueue = Array.isArray(renderQueue) ? renderQueue : [];
  const localLabels = Array.isArray(labels) ? labels : [];
  const useLocalFlush = !Array.isArray(renderQueue);
  const vl = typeof vLeft === 'number' ? vLeft : 0;
  const vr = typeof vRight === 'number' ? vRight : SECT_W;
  const vt = typeof vTop === 'number' ? vTop : 0;
  const vb = typeof vBottom === 'number' ? vBottom : SECT_H;

  // 1. Draw offscreen-cached terrain chunks
  if (canUseOffscreenCanvas()) {
    const cMinX = Math.max(0, Math.floor(vl / CHUNK_SZ));
    const cMaxX = Math.min(Math.ceil(SECT_W / CHUNK_SZ) - 1, Math.floor(vr / CHUNK_SZ));
    const cMinY = Math.max(0, Math.floor(vt / CHUNK_SZ));
    const cMaxY = Math.min(Math.ceil(SECT_H / CHUNK_SZ) - 1, Math.floor(vb / CHUNK_SZ));
    ctx.imageSmoothingEnabled = false;
    for (let cy = cMinY; cy <= cMaxY; cy++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        ctx.drawImage(getSectChunk(cx, cy), cx * CHUNK_SZ, cy * CHUNK_SZ);
      }
    }
    ctx.imageSmoothingEnabled = true;
  } else {
    paintSectTerrain(ctx, 0, 0, SECT_W, SECT_H);
  }

  // 2. Animated water ripples on the hand-painted Lotus Pond
  const pd = SECT_POND;
  const hasPaintedSectGround = !!assets.getImage('sm_chunk_5_5');
  if (pd.x + pd.rx >= vl && pd.x - pd.rx <= vr && pd.y + pd.ry >= vt && pd.y - pd.ry <= vb) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const rx = pd.x - 130 + i * 52 + Math.sin(now * 0.9 + i) * 10;
      const ry = pd.y - 45 + (i % 3) * 42;
      const r = 10 + ((now * 14 + i * 9) % 24);
      ctx.strokeStyle = `rgba(190, 245, 255, ${Math.max(0, 0.34 - r / 72)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rx, ry, r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (!hasPaintedSectGround) {
      const lotusImg = assets.getImage('env_lotus_cluster') || assets.getImage('prop_lotus');
      const lotusSpots = [[pd.x - 110, pd.y - 35], [pd.x + 85, pd.y - 40], [pd.x + 30, pd.y + 42], [pd.x - 45, pd.y + 52]];
      for (const [lx, ly] of lotusSpots) {
        if (lotusImg) ctx.drawImage(lotusImg, lx - 44, ly - 34, 88, 68);
      }
    }
    ctx.restore();
  }

  // 3. Walkable Grand Jade Arch Bridge at (1400, 1410) (drawn on ground layer so player walks OVER it with ZERO snag!)
  for (const br of SECT_BRIDGES) {
    if (hasPaintedSectGround && br.legacyOnly) continue;
    if (br.x + br.w < vl || br.x - br.w > vr || br.y + br.h < vt || br.y - br.h > vb) continue;
    const bImg = assets.getImage(br.sprite) || (br.primaryGrand ? assets.getImage('bridge_jade') : null);
    if (bImg) {
      ctx.drawImage(bImg, br.x - br.w / 2, br.y - br.h / 2, br.w, br.h);
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(215, 195, 150, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(br.x - br.w / 2, br.y - br.h / 2, br.w, br.h);
      ctx.restore();
    }
  }

  // 4. Teleport Array ground rune circle (walkable, glowing over hand-carved teleport stone!)
  const tp = SECT_LOCS.teleport;
  if (tp.x + 110 >= vl && tp.x - 110 <= vr && tp.y + 110 >= vt && tp.y - 110 <= vb) {
    ctx.save();
    ctx.translate(tp.x, tp.y);
    if (!hasPaintedSectGround) {
      const tpImg = assets.getImage('array_teleport');
      if (tpImg) ctx.drawImage(tpImg, -68, -54, 136, 108);
    }
    ctx.rotate(now * 0.7);
    ctx.strokeStyle = 'rgba(128, 222, 234, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(0, 0, 52 + Math.sin(now * 3) * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    localLabels.push({ x: tp.x, y: tp.y - 60, text: '🌀 Trận Truyền Tống [E: Hạ Sơn]', color: '#80deea' });
  }

  // 5. Push Scenic Props + Custom Editor Items into Y-Sorted renderQueue + warm lantern ambient halos!
  for (const p of SECT_SCENERY) {
    if (p.hidden) continue;
    pushProp(localQueue, vl, vr, vt, vb, { ...p, now });
    if (p.sprite === 'env_stone_lantern_warm' || p.sprite === 'env_bronze_incense_burner') {
      if (p.x >= vl - 140 && p.x <= vr + 140 && p.y >= vt - 140 && p.y <= vb + 140) {
        drawPointLightHalo(ctx, p.x, p.y - 52, 98, '#ffca6b', 0.24);
      }
    }
  }
  enqueueCustomMapItems(ctx, ['private_sect'], localQueue, vl, vr, vt, vb);

  // 6. Push 5 Major Sect Buildings into Y-Sorted renderQueue
  const buildings = [
    { loc: SECT_LOCS.mainHall, w: 340, h: 312, footOff: 80, label: `🏯 Tông Chủ Đại Điện (Cấp ${sect.level}) [E]`, color: '#ffd54f' },
    { loc: SECT_LOCS.library, w: 225, h: 310, footOff: 78, label: '📜 Tàng Kinh Các (Truyền Võ Công) [E]', color: '#80deea' },
    { loc: SECT_LOCS.training, w: 300, h: 248, footOff: 56, label: '⚔️ Luyện Võ Trường', color: '#ffe082' },
    { loc: SECT_LOCS.garden, w: 280, h: 262, footOff: 68, label: `🌿 Dược Viên & Đan Phòng (Quỹ: ${Math.floor(sect.treasury || 0)}💎) [E]`, color: '#a5d6a7' },
    { loc: SECT_LOCS.gate, w: 310, h: 276, footOff: 74, label: '🚪 Sơn Môn Đại Môn [E: Hạ Sơn]', color: '#ffd54f', isGate: true },
  ];

  for (const b of buildings) {
    const { loc, w, h, footOff } = b;
    if (loc.x + w < vl || loc.x - w > vr || loc.y + h < vt || loc.y - h > vb) continue;
    const feetY = loc.y + footOff;
    if (loc === SECT_LOCS.training) {
      // Hand-painted map_sect_ground_2800x2000 already features a carved octagonal Bagua Martial Arena at (1400, 1130)!
      if (!hasPaintedSectGround) {
        ctx.save();
        ctx.translate(loc.x, loc.y);
        ctx.strokeStyle = 'rgba(148, 114, 62, 0.58)';
        ctx.fillStyle = 'rgba(226, 206, 166, 0.22)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(0, 0, 142, 92, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      localLabels.push({ x: loc.x, y: loc.y - 112, text: b.label, color: b.color });
      continue;
    }
    localQueue.push({
      y: feetY,
      draw: () => {
        drawSoftShadow(ctx, loc.x, feetY - 8, w * 0.42, 22);
        const img = assets.getImage(loc.sprite);
        if (img) {
          ctx.drawImage(img, loc.x - w / 2, feetY - h, w, h);
        } else {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 213, 79, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.ellipse(loc.x, feetY - 16, w * 0.36, 20, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        // Dynamic Golden Signboard on Sơn Môn Gate
        if (b.isGate) {
          ctx.save();
          ctx.fillStyle = '#4a200a';
          ctx.fillRect(loc.x - 84, feetY - h + 72, 168, 26);
          ctx.strokeStyle = '#ffd54f';
          ctx.lineWidth = 2;
          ctx.strokeRect(loc.x - 84, feetY - h + 72, 168, 26);
          ctx.fillStyle = '#ffe082';
          ctx.font = '800 13px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(sect.name || 'Thanh Vân Môn', loc.x, feetY - h + 90);
          ctx.restore();
        }
      },
    });
    localLabels.push({ x: loc.x, y: feetY - h - 10, text: b.label, color: b.color });
  }

  // 7. Waiting Applicants at Sơn Môn Gate (Y-sorted!)
  const applicants = sect.applicants || [];
  for (let i = 0; i < applicants.length; i++) {
    const app = applicants[i];
    // Re-anchor old-save coordinates cleanly near new 2800x2000 gate if needed
    const ax = (app.x && app.x > 1100 && app.x < 1700) ? app.x : (SECT_LOCS.gate.x - 110 + i * 74);
    const ay = (app.y && app.y > 1650 && app.y < 1940) ? app.y : (SECT_LOCS.gate.y + 92);
    if (ax < vl - 60 || ax > vr + 60 || ay < vt - 60 || ay > vb + 60) continue;
    const q = getQualityDef(app.quality);
    localQueue.push({
      y: ay,
      draw: () => {
        if (app.quality === 'saint' || app.quality === 'heaven') {
          ctx.save();
          ctx.fillStyle = app.quality === 'saint' ? 'rgba(255,112,67,0.32)' : 'rgba(206,147,216,0.28)';
          ctx.beginPath();
          ctx.ellipse(ax, ay - 6, 30 + Math.sin(now * 4 + i) * 4, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        drawSoftShadow(ctx, ax, ay - 2, 16, 6);
        assets.drawAnimatedEntity(ctx, app.sprite, ax, ay, 52, 60, {
          moving: false, now, phase: i * 1.1,
          fallbackFn: () => { ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(ax, ay - 20, 14, 0, Math.PI * 2); ctx.fill(); },
        });
      },
    });
    localLabels.push({ x: ax, y: ay - 64, text: `🙋 ${app.name} [${q.label}]`, color: q.color });
  }

  // 8. Living Sect Disciples (Y-sorted!)
  const disciples = sect.disciples || [];
  for (let i = 0; i < disciples.length; i++) {
    const d = disciples[i];
    const dx = d.x || (SECT_LOCS.training.x - 110 + (i % 4) * 72);
    const dy = d.y || (SECT_LOCS.training.y - 40 + Math.floor(i / 4) * 58);
    if (dx < vl - 60 || dx > vr + 60 || dy < vt - 60 || dy > vb + 60) continue;
    const q = getQualityDef(d.quality);
    localQueue.push({
      y: dy,
      draw: () => {
        drawSoftShadow(ctx, dx, dy - 2, 16, 6);
        assets.drawAnimatedEntity(ctx, d.sprite, dx, dy, 52, 60, {
          moving: d.task === 'train', now, phase: i * 0.7 + (d.lv || 1),
          fallbackFn: () => { ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(dx, dy - 20, 14, 0, Math.PI * 2); ctx.fill(); },
        });
      },
    });
    localLabels.push({ x: dx, y: dy - 64, text: `${d.name} (Lv.${d.lv})`, color: q.color });
  }

  // Ambient mountain clouds & drifting petals
  drawAmbientParticles(ctx, vl, vr, vt, vb, now, 'sect');

  if (useLocalFlush) {
    localQueue.sort((a, b) => a.y - b.y);
    for (const item of localQueue) item.draw();
  }
}

// =============================================================================
// RENDER GIA VIÊN WORLD (CHUNK CACHED + Y-SORTED + VIEWPORT CULLED)
// =============================================================================

export function renderHomesteadWorldRich(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, HOUSE_TIERS, getPlotCoords) {
  const hs = G && G.P && G.P.homestead;
  if (!hs) return;
  ctxRef.current = ctx;

  const localQueue = Array.isArray(renderQueue) ? renderQueue : [];
  const localLabels = Array.isArray(labels) ? labels : [];
  const useLocalFlush = !Array.isArray(renderQueue);
  const vl = typeof vLeft === 'number' ? vLeft : 0;
  const vr = typeof vRight === 'number' ? vRight : HOMESTEAD_W;
  const vt = typeof vTop === 'number' ? vTop : 0;
  const vb = typeof vBottom === 'number' ? vBottom : HOMESTEAD_H;
  const nowMs = Date.now();
  const tier = hs.houseTier || 1;

  // 1. Draw offscreen-cached terrain chunks
  if (canUseOffscreenCanvas()) {
    const cMinX = Math.max(0, Math.floor(vl / CHUNK_SZ));
    const cMaxX = Math.min(Math.ceil(HOMESTEAD_W / CHUNK_SZ) - 1, Math.floor(vr / CHUNK_SZ));
    const cMinY = Math.max(0, Math.floor(vt / CHUNK_SZ));
    const cMaxY = Math.min(Math.ceil(HOMESTEAD_H / CHUNK_SZ) - 1, Math.floor(vb / CHUNK_SZ));
    ctx.imageSmoothingEnabled = false;
    for (let cy = cMinY; cy <= cMaxY; cy++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        ctx.drawImage(getHomesteadChunk(cx, cy), cx * CHUNK_SZ, cy * CHUNK_SZ);
      }
    }
    ctx.imageSmoothingEnabled = true;
  } else {
    paintHomesteadTerrain(ctx, 0, 0, HOMESTEAD_W, HOMESTEAD_H);
  }

  // 2. Spirit Koi Pond: animated ripples, lotus pads, reeds, swimming Koi & walkable Fishing Pier
  const pd = HS_LOCS.pond;
  if (pd.x + pd.rx + 80 >= vl && pd.x - pd.rx - 80 <= vr && pd.y + pd.ry + 80 >= vt && pd.y - pd.ry - 80 <= vb) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const rx = pd.x - 135 + i * 54 + Math.sin(now * 0.8 + i) * 12;
      const ry = pd.y - 50 + (i % 3) * 48;
      const r = 10 + ((now * 14 + i * 11) % 26);
      ctx.strokeStyle = `rgba(200, 250, 255, ${Math.max(0, 0.36 - r / 74)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(rx, ry, r, r * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const lotusImg = assets.getImage('env_lotus_cluster') || assets.getImage('prop_lotus');
    const lotusSpots = [[pd.x + 80, pd.y - 52], [pd.x + 125, pd.y + 42], [pd.x - 25, pd.y + 68], [pd.x - 50, pd.y - 70]];
    for (const [lx, ly] of lotusSpots) {
      if (lotusImg) ctx.drawImage(lotusImg, lx - 46, ly - 35, 92, 70);
    }
    const koiCount = Math.max(2, Math.min(8, (hs.livestock?.koi || 0) + 2));
    const koiImg = assets.getImage('pet_spirit_koi');
    for (let i = 0; i < koiCount; i++) {
      const ang = now * 0.48 + i * (Math.PI * 2 / koiCount);
      const kx = pd.x + 24 + Math.cos(ang) * (pd.rx * 0.56);
      const ky = pd.y + Math.sin(ang * 1.15) * (pd.ry * 0.54);
      if (koiImg) {
        ctx.save();
        ctx.translate(kx, ky);
        ctx.scale(Math.sin(ang) > 0 ? -1 : 1, 1);
        ctx.drawImage(koiImg, -19, -15, 38, 30);
        ctx.restore();
      } else {
        ctx.fillStyle = '#ff8a65';
        ctx.beginPath(); ctx.ellipse(kx, ky, 10, 5, ang, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Walkable Wooden Fishing Pier extending onto the west rim of the Koi Pond
    const pier = HS_LOCS.pier;
    const pierImg = assets.getImage('prop_fishing_pier');
    if (pierImg) {
      ctx.drawImage(pierImg, pier.x - 74, pier.y - 54, 148, 108);
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(215, 185, 140, 0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(pier.x - 68, pier.y - 36, 136, 72);
      ctx.restore();
    }
    ctx.restore();
    localLabels.push({ x: pier.x, y: pier.y - 62, text: '🎣 Cầu Câu Cá & Ao Koi [E]', color: '#80deea' });
  }

  // 3. Farm Plots Grid (6/12/18/24 plots — ground layer with soil tile + Y-sorted crops)
  const plots = hs.plots || [];
  const soilEmpty = assets.getImage('prop_farm_soil_empty');
  const soilWatered = assets.getImage('prop_farm_soil_watered');
  for (let i = 0; i < plots.length; i++) {
    const c = getPlotCoords(i);
    if (c.x + 70 < vl || c.x - 70 > vr || c.y + 60 < vt || c.y - 60 > vb) continue;
    const pl = plots[i];
    const soilImg = (pl.state === 'planted' && pl.watered) ? soilWatered : soilEmpty;
    if (soilImg) {
      ctx.save();
      ctx.globalAlpha = 0.68;
      ctx.drawImage(soilImg, c.x - 50, c.y - 34, 100, 68);
      ctx.restore();
    } else {
      ctx.fillStyle = pl.state === 'empty' ? 'rgba(109, 76, 65, 0.5)' : pl.watered ? 'rgba(62, 39, 35, 0.65)' : 'rgba(93, 64, 55, 0.55)';
      ctx.fillRect(c.x - 42, c.y - 30, 84, 60);
    }

    if (pl.state === 'planted' && pl.cropId) {
      const prog = getPlotProgress(pl, nowMs);
      const spKey = getPlotSpriteKey(pl, nowMs);
      localQueue.push({
        y: c.y + 8,
        draw: () => {
          const spImg = assets.getImage(spKey);
          if (spImg) {
            ctx.drawImage(spImg, c.x - 28, c.y - 44, 56, 56);
          }
          if (prog.ready) {
            ctx.save();
            ctx.strokeStyle = '#ffd54f';
            ctx.lineWidth = 2.4;
            ctx.globalAlpha = 0.65 + Math.sin(now * 5 + i) * 0.3;
            ctx.beginPath(); ctx.ellipse(c.x, c.y - 2, 36, 18, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
          } else {
            // Compact growth progress bar
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.fillRect(c.x - 26, c.y + 18, 52, 5);
            ctx.fillStyle = pl.watered ? '#4fc3f7' : '#81c784';
            ctx.fillRect(c.x - 26, c.y + 18, 52 * prog.progress, 5);
          }
        },
      });
      if (prog.ready) {
        const cropNm = CROP_DEFS[pl.cropId]?.name || 'Thu Hoạch';
        localLabels.push({ x: c.x, y: c.y - 48, text: `✨ ${cropNm} [E]`, color: '#ffd54f' });
      }
    }
  }

  // 4. Tier 4 Tiểu Linh Mạch (+120% Tu Vi) — pulsing crystal lotus formation
  if (tier >= 4) {
    const vn = HS_LOCS.vein;
    if (vn.x + 120 >= vl && vn.x - 120 <= vr && vn.y + 120 >= vt && vn.y - 120 <= vb) {
      ctx.save();
      const pulse = 58 + Math.sin(now * 3.2) * 8;
      const g = ctx.createRadialGradient(vn.x, vn.y, 8, vn.x, vn.y, pulse);
      g.addColorStop(0, 'rgba(105, 240, 174, 0.55)');
      g.addColorStop(1, 'rgba(105, 240, 174, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(vn.x, vn.y, pulse, pulse * 0.65, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      pushProp(localQueue, vl, vr, vt, vb, {
        x: vn.x, y: vn.y + 22, w: 92, h: 96, sprite: 'prop_spirit_vein_lotus', shadowRx: 32, shadowRy: 12,
      });
      localLabels.push({ x: vn.x, y: vn.y - 78, text: '💎 Tiểu Linh Mạch (+120% Tu Vi)', color: '#69f0ae' });
    }
  }

  // 5. Push Static Homestead Scenery + Custom Editor Items
  for (const p of HS_SCENERY) {
    if (p.hidden) continue;
    pushProp(localQueue, vl, vr, vt, vb, { ...p, now });
  }
  enqueueCustomMapItems(ctx, ['private_homestead'], localQueue, vl, vr, vt, vb);

  // 6. Main House (4 tiers), Exit Gate, Kitchen, Coop, Forge, Alchemy — ALL Y-sorted!
  const hDef = HOUSE_TIERS[Math.max(0, Math.min(3, tier - 1))];
  const houseW = 285 + tier * 24;
  const houseH = 260 + tier * 20;
  const houseFeetY = HS_LOCS.house.y + 92;
  if (HS_LOCS.house.x + houseW >= vl && HS_LOCS.house.x - houseW <= vr) {
    localQueue.push({
      y: houseFeetY,
      draw: () => {
        drawSoftShadow(ctx, HS_LOCS.house.x, houseFeetY - 10, houseW * 0.44, 24);
        const hImg = assets.getImage(hDef.sprite);
        if (hImg) ctx.drawImage(hImg, HS_LOCS.house.x - houseW / 2, houseFeetY - houseH, houseW, houseH);
      },
    });
    localLabels.push({ x: HS_LOCS.house.x, y: houseFeetY - houseH - 10, text: `🏡 ${hDef.name} [E: Nghỉ & Quản Lý]`, color: '#ffd54f' });
  }

  // Exit Gate (Lot 2A uses `hs_bamboo_courtyard_fence` arched bamboo gate at HS_LOCS.gate with open walkthrough!)
  if (!assets.getImage('hs_bamboo_courtyard_fence')) {
    pushProp(localQueue, vl, vr, vt, vb, {
      x: HS_LOCS.gate.x, y: HS_LOCS.gate.y + 42, w: 148, h: 162, sprite: 'prop_homestead_gate', shadowRx: 46, shadowRy: 16,
    });
  }
  localLabels.push({ x: HS_LOCS.gate.x, y: HS_LOCS.gate.y - 118, text: '🚪 Cổng Rời Gia Viên [E]', color: '#a5d6a7' });

  // Tier 2+: Outdoor Kitchen Stove & Spirit Chicken Coop + Roaming Spirit Chickens
  if (tier >= 2) {
    pushProp(localQueue, vl, vr, vt, vb, {
      x: HS_LOCS.stove.x, y: HS_LOCS.stove.y + 34, w: 94, h: 88, sprite: 'prop_cooking_stove', shadowRx: 32, shadowRy: 12,
    });
    localLabels.push({ x: HS_LOCS.stove.x, y: HS_LOCS.stove.y - 62, text: '🍲 Bếp Gia Đình [E]', color: '#ffcc80' });

    pushProp(localQueue, vl, vr, vt, vb, {
      x: HS_LOCS.coop.x, y: HS_LOCS.coop.y + 42, w: 124, h: 108, sprite: 'prop_spirit_coop', shadowRx: 42, shadowRy: 15,
    });
    localLabels.push({ x: HS_LOCS.coop.x, y: HS_LOCS.coop.y - 74, text: `🐓 Chuồng Gà Linh (${hs.livestock?.chickens || 0}/6) [E]`, color: '#ffe082' });

    const chickCount = Math.max(1, Math.min(6, hs.livestock?.chickens || 0));
    if ((hs.livestock?.chickens || 0) > 0) {
      for (let i = 0; i < chickCount; i++) {
        const cx = HS_LOCS.coop.x - 68 + i * 28 + Math.sin(now * 1.4 + i * 2.1) * 26;
        const cy = HS_LOCS.coop.y + 64 + Math.cos(now * 1.1 + i * 1.7) * 16;
        pushProp(localQueue, vl, vr, vt, vb, {
          x: cx, y: cy, w: 34, h: 34, sprite: 'pet_spirit_chicken',
          flipX: Math.cos(now * 1.4 + i * 2.1) < 0, shadowRx: 10, shadowRy: 4,
        });
      }
    }
  }

  // Tier 3+: Private Forge & Private Alchemy Furnace (+5%)
  if (tier >= 3) {
    pushProp(localQueue, vl, vr, vt, vb, {
      x: HS_LOCS.forge.x, y: HS_LOCS.forge.y + 44, w: 118, h: 118, sprite: 'bldg_forge', shadowRx: 40, shadowRy: 14,
    });
    localLabels.push({ x: HS_LOCS.forge.x, y: HS_LOCS.forge.y - 82, text: '🔨 Lò Rèn Tại Gia (+5%) [E]', color: '#ffab91' });

    pushProp(localQueue, vl, vr, vt, vb, {
      x: HS_LOCS.alchemy.x, y: HS_LOCS.alchemy.y + 42, w: 94, h: 102, sprite: 'prop_pill_cauldron_outdoor', shadowRx: 32, shadowRy: 12,
    });
    localLabels.push({ x: HS_LOCS.alchemy.x, y: HS_LOCS.alchemy.y - 68, text: '⚗️ Lò Luyện Đan (+5%) [E]', color: '#80deea' });
  }

  // 7. Player-placed Garden Decor (hs.decor)
  const decorMap = {
    tea_table: 'prop_tea_table',
    peach_tree: 'prop_peach',
    rockery: 'prop_rockery_bonsai',
    lantern: 'prop_stone_lantern',
  };
  for (const dec of (hs.decor || [])) {
    const sp = decorMap[dec.kind] || 'prop_garden_decor';
    const dx = Math.max(200, Math.min(HOMESTEAD_W - 200, dec.x || 920));
    const dy = Math.max(220, Math.min(HOMESTEAD_H - 220, dec.y || 740));
    pushProp(localQueue, vl, vr, vt, vb, { x: dx, y: dy, w: 72, h: 72, sprite: sp, shadowRx: 24, shadowRy: 9 });
  }

  // 8. Roaming Spouse & Children from P.family (Y-sorted!)
  const fam = G.P && G.P.family;
  if (fam) {
    if (fam.spouse) {
      const sx = 975 + Math.sin(now * 0.55) * 32;
      const sy = 605 + Math.cos(now * 0.45) * 14;
      localQueue.push({
        y: sy,
        draw: () => {
          drawSoftShadow(ctx, sx, sy - 2, 16, 6);
          assets.drawAnimatedEntity(ctx, fam.spouse.sprite || 'npc_tieu_nguyet', sx, sy, 52, 62, {
            flipX: Math.cos(now * 0.55) < 0, moving: true, now, phase: 0.4,
          });
        },
      });
      localLabels.push({ x: sx, y: sy - 66, text: `💖 Đạo Lữ: ${fam.spouse.name} [E]`, color: '#ff80ab' });
    }
    (fam.children || []).forEach((ch, idx) => {
      const sp = getChildSprite(ch);
      const cx = 1210 + idx * 74 + Math.sin(now * 0.85 + idx * 1.4) * 24;
      const cy = 620 + Math.cos(now * 0.72 + idx * 1.2) * 16;
      const sz = ch.stage === 'infant' ? 42 : ch.stage === 'youth' ? 50 : 58;
      localQueue.push({
        y: cy,
        draw: () => {
          drawSoftShadow(ctx, cx, cy - 2, sz * 0.28, 6);
          assets.drawAnimatedEntity(ctx, sp, cx, cy, sz, sz, {
            flipX: Math.cos(now * 0.85 + idx * 1.4) < 0, moving: true, now, phase: idx * 1.3,
          });
        },
      });
      const stLbl = ch.stage === 'infant' ? 'Ấu Thơ' : ch.stage === 'youth' ? 'Thiếu Niên' : 'Trưởng Thành';
      localLabels.push({ x: cx, y: cy - sz - 6, text: `👶 ${ch.name} (${stLbl}) [E]`, color: '#ffe082' });
    });
  }

  // Ambient drifting petals
  drawAmbientParticles(ctx, vl, vr, vt, vb, now, 'homestead');

  if (useLocalFlush) {
    localQueue.sort((a, b) => a.y - b.y);
    for (const item of localQueue) item.draw();
  }
}
