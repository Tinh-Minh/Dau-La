// ============================================================================
// REALISTIC GEOGRAPHY: TERRACED MOUNTAIN RANGES, WATERFALLS & 4-LAYER RIVERS (v1.8.7)
//
// Builds deterministic gravity-driven geography per continent:
//   High Terraced Mountains (foothills + cliff tiers + mist + cliffside pavilion)
//     -> Roaring Mountain Waterfalls pouring off cliff ledges
//       -> Curved Catmull-Rom Streams & Rivers with mossy stone banks, animated foam & swimming fish
//         -> Wide Scenic Lakes & Great Ocean!
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';
import { sampleCatmullRomSpline } from './roadAndBridgeSystem.js';

/**
 * Build terraced mountain ranges & waterfall sources across all 10 continents.
 * Returns { mountainRanges, waterfalls, mountainProps, mountainDetails, cliffColliders }.
 */
export function buildMountainsAndWaterfalls({ regions, rivers, lakes = [], evalMargin, snapLand }) {
  const mountainRanges = [];
  const waterfalls = [];
  const mountainProps = [];
  const mountainDetails = [];
  const cliffColliders = [];

  // Handcrafted iconic real-world highland ranges on Starter Continent (Region 0 — Thảo Nguyên):
  // Thác Bản Giốc (Cao Bằng) + Dãy Fansipan/Hoàng Sơn sit directly above the northern source of Sông Thanh Khê (4450, 1450)
  // so multi-tiered continuous waterfalls pour straight off the limestone ledges into Sông Thanh Khê!
  const specs = [
    {
      id: 'mtn_r0_bichvan',
      regionId: 0,
      name: 'Thác Bản Giốc · Bích Vân Sơn',
      cx: 4450,
      cy: 1120,
      rx: 680,
      ry: 380,
      cliffRadius: 270,
      hasWaterfall: true,
      waterfallKind: 'bangioc',
      waterfallTarget: [4450, 1450],
      pavilionOffset: [-295, -95],
      primaryPeakSprite: 'landmark_fansipan_ridge',
      flankPeakSprite: 'landmark_huangshan_peak',
      treeSprite: 'prop_peach_giant',
    },
    {
      id: 'mtn_r0_haclam',
      regionId: 0,
      name: 'Đỉnh Hoàng Sơn · Hắc Phong',
      cx: 11600,
      cy: 6400,
      rx: 760,
      ry: 440,
      cliffRadius: 310,
      hasWaterfall: false,
      pavilionOffset: [240, -110],
      primaryPeakSprite: 'landmark_huangshan_peak',
      flankPeakSprite: 'landmark_fansipan_ridge',
      treeSprite: 'prop_tree_pine',
    },
  ];

  // Add 1–2 signature terraced mountain massifs per continent for Regions 1..9
  const regionRangeNames = [
    null,
    ['Dãy Cổ Mộc Sơn', 'Đỉnh Độc Chướng'],
    ['Dãy Bích Thủy Nham', 'Thác Linh Tuyền'],
    ['Dãy Lôi Công Lĩnh', 'Đỉnh Cửu Tiêu'],
    ['Dãy Thiên Nguyên Tiên Sơn', 'Đỉnh Đào Hoa'],
    ['Dãy Hỏa Diệm Nham', 'Hẻm Hoàng Sa'],
    ['Dãy Hắc Diệu Ma Lĩnh', 'Đỉnh Huyết Sơn'],
    ['Dãy U Minh Tuyệt Bích', 'Đỉnh Thâm Uyên'],
    ['Dãy Hàn Băng Tuyết Sơn', 'Đỉnh Bạch Tuyết'],
    ['Dãy Hỗn Nguyên Thần Lĩnh', 'Đỉnh Thái Cổ'],
  ];

  for (let ri = 1; ri < regions.length; ri++) {
    const r = regions[ri];
    const rRiv = rivers.find((rv) => rv.regionId === ri);
    const names = regionRangeNames[ri] || [`Dãy Núi ${r.name}`, `Đỉnh Cao ${r.name}`];
    // Primary massif anchored right above the continent's river source (if present) or northern highland!
    const pref1 = rRiv
      ? { x: rRiv.pts[0][0], y: rRiv.pts[0][1] - 320 }
      : snapLand(ri, r.safeCenterX - 1600, r.safeCenterY - 3400, 620, 480, 140);
    const pos1 = evalMargin(ri, pref1.x, pref1.y) >= 480
      ? pref1
      : snapLand(ri, pref1.x, pref1.y, 560, 480, 140);

    // Select authentic real-world geological landmark sprites per continent biome:
    //   - Regions 3, 4, 9 (Lôi Vực, Tiên Nguyên, Thần Vực): Zhangjiajie towering sandstone pillars + Huangshan peaks
    //   - Regions 2, 0 (Thủy Động, Thảo Nguyên): Ban Gioc tiered falls + Fansipan / Huangshan
    //   - Regions 1, 5, 6, 7, 8: Fansipan granite ridges + Huangshan pine-crested cliffs
    const useZhangjiajie = (ri === 3 || ri === 4 || ri === 9);
    specs.push({
      id: `mtn_r${ri}_primary`,
      regionId: ri,
      name: names[0],
      cx: Math.round(pos1.x),
      cy: Math.round(pos1.y),
      rx: 720,
      ry: 410,
      cliffRadius: 290,
      hasWaterfall: Boolean(rRiv),
      waterfallKind: (ri === 2 || ri === 4) ? 'bangioc' : 'cliff',
      waterfallTarget: rRiv ? [rRiv.pts[0][0], rRiv.pts[0][1]] : null,
      pavilionOffset: [-270, -100],
      primaryPeakSprite: useZhangjiajie ? 'landmark_zhangjiajie_pillars' : (ri % 2 === 0 ? 'landmark_fansipan_ridge' : 'landmark_huangshan_peak'),
      flankPeakSprite: useZhangjiajie ? 'landmark_huangshan_peak' : 'landmark_fansipan_ridge',
      treeSprite: ri === 8 ? 'prop_snow_pine_giant' : ri === 4 ? 'prop_peach_giant' : (r.trees[0] || 'prop_tree_pine'),
    });

    // Secondary scenic ridge on opposite flank
    const pos2 = snapLand(ri, r.safeCenterX + 3200, r.safeCenterY + 2600, 640, 520, 180);
    specs.push({
      id: `mtn_r${ri}_secondary`,
      regionId: ri,
      name: names[1],
      cx: Math.round(pos2.x),
      cy: Math.round(pos2.y),
      rx: 620,
      ry: 360,
      cliffRadius: 250,
      hasWaterfall: false,
      pavilionOffset: [215, -105],
      primaryPeakSprite: useZhangjiajie ? 'landmark_huangshan_peak' : 'landmark_zhangjiajie_pillars',
      flankPeakSprite: 'landmark_fansipan_ridge',
      treeSprite: ri === 8 ? 'prop_snow_pine_giant' : (r.trees[0] || 'prop_tree_pine'),
    });
  }

  for (let si = 0; si < specs.length; si++) {
    const sp = specs[si];
    const r = regions[sp.regionId];
    if (!r) continue;
    mountainRanges.push(sp);

    // Core steep cliff colliders (blocks walking/ground mounts, allows Khinh Công & Flying Mounts to soar over!)
    cliffColliders.push(
      { x: sp.cx, y: sp.cy - 20, r: Math.round(sp.cliffRadius * 0.62), regionId: sp.regionId, rangeId: sp.id },
      { x: sp.cx - Math.round(sp.rx * 0.34), y: sp.cy + 10, r: Math.round(sp.cliffRadius * 0.48), regionId: sp.regionId, rangeId: sp.id },
      { x: sp.cx + Math.round(sp.rx * 0.34), y: sp.cy + 15, r: Math.round(sp.cliffRadius * 0.48), regionId: sp.regionId, rangeId: sp.id },
    );

    // TIER 3 (Summit): Real-World Geological Massifs (Fansipan Granite Ridge, Huangshan Pine Peak, Zhangjiajie Pillars)
    const primSpr = sp.primaryPeakSprite || 'landmark_fansipan_ridge';
    const flankSpr = sp.flankPeakSprite || 'landmark_huangshan_peak';
    const peakLayout = [
      { ox: 0, oy: -105, w: 380, h: 355, sprite: primSpr, r: 96 },
      { ox: -275, oy: -48, w: 325, h: 300, sprite: flankSpr, r: 82 },
      { ox: 275, oy: -42, w: 325, h: 300, sprite: flankSpr, r: 82 },
      { ox: -445, oy: 24, w: 265, h: 245, sprite: 'landmark_fansipan_ridge', r: 66 },
      { ox: 445, oy: 28, w: 265, h: 245, sprite: 'landmark_huangshan_peak', r: 66 },
    ];
    // For non-waterfall ranges, also flank the lower face with real-world limestone/granite ridges
    if (!sp.hasWaterfall) {
      peakLayout.push(
        { ox: -140, oy: 44, w: 255, h: 230, sprite: flankSpr, r: 64 },
        { ox: 140, oy: 46, w: 255, h: 230, sprite: primSpr, r: 64 },
      );
    }
    for (let k = 0; k < peakLayout.length; k++) {
      const pk = peakLayout[k];
      mountainProps.push({
        x: Math.round(sp.cx + pk.ox),
        y: Math.round(sp.cy + pk.oy),
        r: pk.r,
        drawW: pk.w,
        drawH: pk.h,
        sprite: pk.sprite,
        flipX: k % 2 === 1,
        kind: 'mountain',
        sway: false,
        regionId: sp.regionId,
        isTerracedCliff: true,
      });
    }

    // Scenic Cliffside Pavilion perched dramatically on mountain ledge overlooking the valley!
    if (sp.pavilionOffset) {
      const px = Math.round(sp.cx + sp.pavilionOffset[0]);
      const py = Math.round(sp.cy + sp.pavilionOffset[1]);
      mountainProps.push({
        x: px,
        y: py,
        r: 28,
        drawW: 122,
        drawH: 118,
        sprite: (si % 2 === 0) ? 'prop_mountain_pavilion' : 'bldg_ancient_shrine',
        flipX: false,
        kind: 'pavilion',
        sway: false,
        regionId: sp.regionId,
        label: (si % 2 === 0) ? `Đình Vọng Vân (${sp.name})` : `Cổ Miếu ${sp.name}`,
      });
    }

    // TIER 2 (Mid-Cliff Clinging Pines / Wild Peach Trees)
    const clingOffsets = [
      [-310, 88], [-175, 118], [180, 116], [315, 90], [-470, 82], [470, 86],
    ];
    for (let k = 0; k < clingOffsets.length; k++) {
      const tx = Math.round(sp.cx + clingOffsets[k][0]);
      const ty = Math.round(sp.cy + clingOffsets[k][1]);
      mountainProps.push({
        x: tx, y: ty, r: 22, drawW: 118, drawH: 128,
        sprite: k % 3 === 0 ? sp.treeSprite : (sp.regionId === 8 ? 'prop_tree_snow' : 'prop_tree_pine'),
        flipX: k % 2 === 1, kind: 'tree', sway: true, regionId: sp.regionId,
      });
    }

    // TIER 1 (Foothills): Mossy boulders, ferns, wildflowers & mountain grass framing the skirt
    for (let f = 0; f < 16; f++) {
      const ang = (f / 16) * Math.PI * 2;
      const radX = sp.rx * (0.72 + deterministicWorldHash(si, f, 411, WORLD_SEED) * 0.28);
      const radY = sp.ry * (0.72 + deterministicWorldHash(si, f, 412, WORLD_SEED) * 0.28);
      const fx = Math.round(sp.cx + Math.cos(ang) * radX);
      const fy = Math.round(sp.cy + 40 + Math.sin(ang) * radY);
      if (evalMargin(sp.regionId, fx, fy) < 220) continue;
      // Leave clean opening around waterfall basin
      if (sp.hasWaterfall && sp.waterfallTarget && Math.hypot(fx - sp.waterfallTarget[0], fy - sp.waterfallTarget[1]) < 120) continue;
      const h = deterministicWorldHash(si, f, 413, WORLD_SEED);
      const spr = h < 0.42 ? 'prop_mossy_bank_rock' : h < 0.72 ? 'prop_bush_green' : 'prop_flowers';
      mountainDetails.push({
        x: fx, y: fy,
        drawW: Math.round(48 + h * 24),
        drawH: Math.round(44 + h * 20),
        sprite: spr,
        flipX: f % 2 === 1,
        sway: spr !== 'prop_mossy_bank_rock',
        regionId: sp.regionId,
      });
    }

    // WATERFALL pouring from the real-world Ban Gioc tiered limestone cliff directly into river headwaters!
    if (sp.hasWaterfall && sp.waterfallTarget) {
      const wx = Math.round(sp.waterfallTarget[0]);
      const wy = Math.round(sp.waterfallTarget[1]);
      const isBanGioc = sp.waterfallKind === 'bangioc';

      // Place the authentic Ban Gioc multi-tiered limestone cliff sprite right into the plunge basin (ZERO floating gap!)
      mountainProps.push({
        x: wx,
        y: Math.round(wy - 18),
        r: 72,
        drawW: isBanGioc ? 360 : 300,
        drawH: isBanGioc ? 340 : 280,
        sprite: 'landmark_bangioc_cliff',
        flipX: false,
        kind: 'landmark_waterfall',
        sway: false,
        regionId: sp.regionId,
        isTerracedCliff: true,
      });

      // Multi-chute continuous animated waterfall streams aligned right onto the Ban Gioc limestone drops!
      const chutes = isBanGioc ? [
        { topX: wx - 76, topY: wy - 102, botX: wx - 84, botY: wy - 4,  topHalfW: 13, botHalfW: 20 },
        { topX: wx - 4,  topY: wy - 134, botX: wx - 2,  botY: wy + 12, topHalfW: 19, botHalfW: 28 },
        { topX: wx + 72, topY: wy - 96,  botX: wx + 78, botY: wy + 2,  topHalfW: 14, botHalfW: 21 },
      ] : [
        { topX: wx, topY: Math.round(sp.cy + 20), botX: wx, botY: wy, topHalfW: 26, botHalfW: 42 },
      ];

      waterfalls.push({
        id: `wf_${sp.id}`,
        regionId: sp.regionId,
        rangeId: sp.id,
        name: isBanGioc ? `Thác Bản Giốc · ${sp.name.replace(/^Thác Bản Giốc · /, '')}` : `Thác ${sp.name.replace(/^Dãy\s+/, '')}`,
        topX: wx,
        topY: Math.round(wy - 155),
        x: wx,
        y: wy,
        width: isBanGioc ? 148 : 82,
        height: Math.max(150, wy - (sp.cy + 20)),
        poolRx: isBanGioc ? 156 : 116,
        poolRy: isBanGioc ? 84 : 68,
        chutes,
      });

      // Frame plunge pool with Jiuzhaigou travertine terraces & Guilin Li River cobble banks!
      mountainProps.push(
        { x: wx - 165, y: wy + 34, r: 30, drawW: 168, drawH: 152, sprite: 'landmark_guilin_bank', flipX: false, kind: 'landmark_bank', sway: false, regionId: sp.regionId },
        { x: wx + 170, y: wy + 40, r: 34, drawW: 192, drawH: 170, sprite: 'landmark_jiuzhaigou_terrace', flipX: false, kind: 'landmark_terrace', sway: false, regionId: sp.regionId },
      );
      mountainDetails.push(
        { x: wx - 120, y: wy + 52, drawW: 54, drawH: 56, sprite: 'prop_reeds', flipX: false, sway: true, regionId: sp.regionId },
        { x: wx + 122, y: wy + 56, drawW: 54, drawH: 56, sprite: 'prop_reeds', flipX: true, sway: true, regionId: sp.regionId },
      );
    }
  }

  // REAL-WORLD WATERFRONT LANDMARKS: Ha Long Bay Karst Islands, Trang An Arched Cave, Jiuzhaigou Pools & Guilin Banks!
  // Placed authentically in scenic lakes, coastal bays, and river bends (NEVER floating in flat plains or blocking roads!)
  for (let li = 0; li < (lakes || []).length; li++) {
    const lk = lakes[li];
    if (!lk || lk.rx < 170) continue;
    // Keep Hồ Thanh Vân (Thảo Nguyên starter lake) & Thảo Nguyên lakes 100% clean open jade water (ZERO floating karst/terrace clutter!)
    if (lk.regionId === 0 || lk.label === 'Hồ Thanh Vân') continue;
    const isMajor = lk.rx >= 280;
    // Dramatic Ha Long karst monolith or Trang An cave arch rising directly from the emerald lake water!
    const spr = (li % 3 === 0) ? 'landmark_trangan_arch' : (li % 3 === 1 ? 'landmark_halong_karst_1' : 'landmark_halong_karst_2');
    mountainProps.push({
      x: Math.round(lk.cx + (li % 2 === 0 ? lk.rx * 0.34 : -lk.rx * 0.34)),
      y: Math.round(lk.cy - lk.ry * 0.24),
      r: isMajor ? 58 : 42,
      drawW: isMajor ? 248 : 196,
      drawH: isMajor ? 248 : 196,
      sprite: spr,
      flipX: li % 2 === 1,
      kind: 'landmark_karst',
      sway: false,
      regionId: lk.regionId,
    });
    if (isMajor) {
      // Companion twin karst peak on opposite side of the wide bay + Jiuzhaigou terraced shore!
      mountainProps.push(
        {
          x: Math.round(lk.cx - (li % 2 === 0 ? lk.rx * 0.42 : -lk.rx * 0.42)),
          y: Math.round(lk.cy + lk.ry * 0.16),
          r: 44,
          drawW: 205,
          drawH: 205,
          sprite: li % 2 === 0 ? 'landmark_halong_karst_1' : 'landmark_halong_karst_2',
          flipX: li % 2 === 0,
          kind: 'landmark_karst',
          sway: false,
          regionId: lk.regionId,
        },
        {
          x: Math.round(lk.cx + lk.rx * 0.72),
          y: Math.round(lk.cy + lk.ry * 0.44),
          r: 26,
          drawW: 172,
          drawH: 158,
          sprite: li % 2 === 0 ? 'landmark_jiuzhaigou_terrace' : 'landmark_guilin_bank',
          flipX: false,
          kind: 'landmark_bank',
          sway: false,
          regionId: lk.regionId,
        },
      );
    }
  }

  // Coastal Headland Ha Long Bay & Trang An Karst Archipelagos perched right along emerald coastal bays (safely inside shoreline!)
  for (let ri = 0; ri < regions.length; ri++) {
    const r = regions[ri];
    if (!r || !Array.isArray(r.landPoly) || r.landPoly.length < 6) continue;
    for (const [frac, spr, flip] of [
      [0.28, ri % 2 === 0 ? 'landmark_halong_karst_1' : 'landmark_trangan_arch', false],
      [0.68, ri % 2 === 0 ? 'landmark_halong_karst_2' : 'landmark_halong_karst_1', true],
    ]) {
      const coastPt = r.landPoly[Math.floor(r.landPoly.length * frac)];
      const dx = r.safeCenterX - coastPt[0];
      const dy = r.safeCenterY - coastPt[1];
      const d = Math.max(1, Math.hypot(dx, dy));
      // Step slightly inward from outer coastline onto the coastal headland bay rim (evalMargin > 120, never deep sea!)
      const bx = Math.round(coastPt[0] + (dx / d) * 190);
      const by = Math.round(coastPt[1] + (dy / d) * 190);
      if (evalMargin(ri, bx, by) < 95) continue;
      mountainProps.push({
        x: bx, y: by, r: 54, drawW: 256, drawH: 256,
        sprite: spr, flipX: flip, kind: 'landmark_karst', sway: false, regionId: ri,
      });
    }
  }

  // Scenic Guilin Li River cobble banks perched cleanly along major river bends (every river gets 2 natural banks)
  for (let rvi = 0; rvi < (rivers || []).length; rvi++) {
    const riv = rivers[rvi];
    const pts = riv.sampledPts || riv.pts;
    if (!pts || pts.length < 6) continue;
    for (const frac of [0.35, 0.70]) {
      const idx = Math.floor(pts.length * frac);
      const pt = pts[idx];
      const next = pts[Math.min(pts.length - 1, idx + 1)];
      const dx = next[0] - pt[0], dy = next[1] - pt[1];
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len, ny = dx / len;
      const side = frac < 0.5 ? 1 : -1;
      const bx = Math.round(pt[0] + nx * side * (riv.width * 0.62 + 54));
      const by = Math.round(pt[1] + ny * side * (riv.width * 0.62 + 54));
      if (evalMargin(riv.regionId, bx, by) < 220) continue;
      mountainProps.push({
        x: bx, y: by, r: 22, drawW: 162, drawH: 146,
        sprite: frac < 0.5 ? 'landmark_guilin_bank' : 'landmark_jiuzhaigou_terrace',
        flipX: side < 0, kind: 'landmark_bank', sway: false, regionId: riv.regionId,
      });
    }
  }

  return { mountainRanges, waterfalls, mountainProps, mountainDetails, cliffColliders };
}

/**
 * Smooth any river polyline into a high-resolution Catmull-Rom curve for silky natural bends.
 */
export function smoothRiverPolyline(rawPts) {
  if (!Array.isArray(rawPts) || rawPts.length < 2) return rawPts || [];
  const res = sampleCatmullRomSpline(rawPts, 10);
  return res.points.map((p) => [Math.round(p.x), Math.round(p.y)]);
}

/**
 * Bake 4-Layer Natural Riverbed & Mossy Stone Embankments into offscreen terrain chunk:
 *   Layer 1: Lush emerald bank grass & wildflower edge
 *   Layer 2: Rough mossy stone embankments (`kè đá phủ rêu xanh gồ ghề`)
 *   Layer 3: Shallow sunlit water shelf + riverbed pebbles
 *   Layer 4: Rich deeper water center channel
 */
export function drawNaturalRiverInChunk(g, riv, wx, wy, chunkSize) {
  if (!riv) return;
  const pts = riv.sampledPts || riv.pts;
  if (!pts || pts.length < 2) return;
  if (riv.maxX + 110 < wx || riv.minX - 110 > wx + chunkSize || riv.maxY + 110 < wy || riv.minY - 110 > wy + chunkSize) return;

  const traceRiver = () => {
    g.beginPath();
    for (let k = 0; k < pts.length; k++) {
      const rx = pts[k][0] - wx;
      const ry = pts[k][1] - wy;
      if (k === 0) g.moveTo(rx, ry);
      else g.lineTo(rx, ry);
    }
  };

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Layer 1: Soft lush bank grass halo
  traceRiver();
  g.strokeStyle = riv.kind === 'ice' ? 'rgba(202, 234, 248, 0.65)' : 'rgba(56, 98, 46, 0.44)';
  g.lineWidth = riv.width + 44;
  g.stroke();

  // Layer 2: Organic earthy & mossy stone embankment rim
  traceRiver();
  g.strokeStyle = riv.kind === 'ice' ? 'rgba(176, 218, 242, 0.85)' : 'rgba(96, 86, 62, 0.82)';
  g.lineWidth = riv.width + 22;
  g.stroke();

  // Hand-placed mossy stone bank rocks & grassy overhangs clinging irregularly along BOTH edges!
  for (let i = 1; i < pts.length - 1; i++) {
    const ax = pts[i][0] - wx, ay = pts[i][1] - wy;
    if (ax < -90 || ax > chunkSize + 90 || ay < -90 || ay > chunkSize + 90) continue;
    const dx = pts[i + 1][0] - pts[i - 1][0];
    const dy = pts[i + 1][1] - pts[i - 1][1];
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len, ny = dx / len;
    for (const side of [-1, 1]) {
      const h = deterministicWorldHash(Math.round(pts[i][0] / 8), Math.round(pts[i][1] / 8), side > 0 ? 71 : 73, WORLD_SEED);
      const off = riv.width * 0.50 + 5 + (h - 0.45) * 12;
      const rx = ax + nx * side * off;
      const ry = ay + ny * side * off;
      // Soft mossy bank earth cluster
      g.fillStyle = riv.kind === 'ice' ? 'rgba(212, 238, 252, 0.85)' : 'rgba(66, 108, 48, 0.62)';
      g.beginPath();
      g.ellipse(rx + nx * side * 6, ry + ny * side * 6, 15 + h * 10, 10 + h * 6, h * 3, 0, Math.PI * 2);
      g.fill();
      if (h > 0.22) {
        // Rough cobblestone boulder along waterline
        g.fillStyle = riv.kind === 'ice' ? 'rgba(185, 224, 246, 0.92)' : (h > 0.58 ? 'rgba(124, 120, 106, 0.94)' : 'rgba(92, 90, 78, 0.92)');
        g.beginPath();
        g.ellipse(rx, ry, 11 + h * 8, 7.5 + h * 4.5, h * 3, 0, Math.PI * 2);
        g.fill();
        if (riv.kind !== 'ice') {
          g.fillStyle = 'rgba(78, 138, 58, 0.78)';
          g.beginPath();
          g.ellipse(rx - 1, ry - 2, 7.5 + h * 4.5, 4.5 + h * 2.5, h * 2, 0, Math.PI * 2);
          g.fill();
        }
      }
      // Subtle white foam rim kissing the inner edge of the stones
      g.fillStyle = 'rgba(235, 252, 255, 0.42)';
      g.beginPath();
      g.ellipse(rx - nx * side * 7, ry - ny * side * 7, 8 + h * 5, 3.5, Math.atan2(dy, dx), 0, Math.PI * 2);
      g.fill();
    }
  }

  // Layer 3: Shallow luminous water shelf
  traceRiver();
  g.strokeStyle = riv.shallowColor || '#5cd3d6';
  g.lineWidth = riv.width + 2;
  g.stroke();

  // Mid-water rich turquoise/teal body
  traceRiver();
  g.strokeStyle = riv.color || '#2498ba';
  g.lineWidth = Math.max(24, riv.width * 0.78);
  g.stroke();

  // Layer 4: Deep flowing center channel
  traceRiver();
  g.strokeStyle = riv.deepColor || '#135b7a';
  g.lineWidth = Math.max(16, riv.width * 0.44);
  g.stroke();

  // Submerged smooth riverbed pebbles visible through shallow edges
  for (let i = 1; i < pts.length - 1; i += 2) {
    const ax = pts[i][0] - wx, ay = pts[i][1] - wy;
    if (ax < -60 || ax > chunkSize + 60 || ay < -60 || ay > chunkSize + 60) continue;
    const h = deterministicWorldHash(i * 7, riv.regionId, 83, WORLD_SEED);
    g.fillStyle = 'rgba(20, 68, 84, 0.35)';
    g.beginPath();
    g.ellipse(ax + (h - 0.5) * riv.width * 0.45, ay + (h - 0.5) * riv.width * 0.35, 6 + h * 4, 4 + h * 2.5, h * 2, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

/**
 * Draw live animated River surface details (shimmering currents, gentle shoreline foam & swimming fish)
 * and roaring animated Mountain Waterfalls + drifting summit mist!
 */
export function drawLiveWaterfallsAndRiverLife(ctx, { rivers, waterfalls, mountainRanges }, vLeft, vRight, vTop, vBottom, now) {
  ctx.save();

  // 1. Live River Flow Streaks, Bank Foam & Swimming Fish Silhouettes (culled strictly to viewport!)
  for (let ri = 0; ri < (rivers || []).length; ri++) {
    const riv = rivers[ri];
    if (riv.maxX < vLeft - 100 || riv.minX > vRight + 100 || riv.maxY < vTop - 100 || riv.minY > vBottom + 100) continue;
    const pts = riv.sampledPts || riv.pts;
    if (!pts || pts.length < 2) continue;

    // Animated flowing current ribbons
    ctx.strokeStyle = riv.kind === 'ice' ? 'rgba(255, 255, 255, 0.32)' : 'rgba(224, 250, 255, 0.34)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.setLineDash([18, 26]);
    ctx.lineDashOffset = -(now * 34);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0], py = pts[i][1];
      if (px < vLeft - 300 || px > vRight + 300 || py < vTop - 300 || py > vBottom + 300) {
        started = false;
        continue;
      }
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Gentle swimming fish silhouettes gliding lazily beneath the river surface!
    if (riv.kind !== 'ice') {
      for (let i = 2; i < pts.length - 2; i += 6) {
        const base = pts[i];
        if (base[0] < vLeft - 80 || base[0] > vRight + 80 || base[1] < vTop - 80 || base[1] > vBottom + 80) continue;
        const phase = now * 0.9 + i * 1.7 + ri * 3.1;
        const fx = base[0] + Math.sin(phase) * 18;
        const fy = base[1] + Math.cos(phase * 0.7) * 14;
        const heading = Math.atan2(Math.cos(phase * 0.7) * 0.7 * 14, Math.cos(phase) * 18);
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(heading);
        ctx.fillStyle = 'rgba(12, 46, 62, 0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-11, -3.2 + Math.sin(now * 9 + i) * 1.4);
        ctx.lineTo(-11, 3.2 + Math.sin(now * 9 + i) * 1.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // 2. Animated Roaring Mountain Waterfalls pouring off terraced cliff faces into foaming plunge pools!
  for (let wi = 0; wi < (waterfalls || []).length; wi++) {
    const wf = waterfalls[wi];
    if (wf.x + 220 < vLeft || wf.x - 220 > vRight || wf.y + 220 < vTop || wf.topY - 120 > vBottom) continue;

    // Plunge pool (4-layer: mossy rock rim -> shallow turquoise -> deep teal -> animated spray foam)
    const pGrad = ctx.createRadialGradient(wf.x, wf.y + 8, 12, wf.x, wf.y + 8, wf.poolRx);
    pGrad.addColorStop(0, '#0f5c78');
    pGrad.addColorStop(0.55, '#269fc0');
    pGrad.addColorStop(0.85, '#68e1e6');
    pGrad.addColorStop(1, 'rgba(104, 225, 230, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.ellipse(wf.x, wf.y + 8, wf.poolRx, wf.poolRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Organic tapered rock-cleft waterfall cascade (NO straight box edges!)
    const wfH = Math.max(80, wf.y - wf.topY + 14);
    const topHalfW = wf.width * 0.34;
    const botHalfW = wf.width * 0.58;

    // Dark wet rock cleft walls framing the rushing cascade on left & right
    for (const side of [-1, 1]) {
      ctx.fillStyle = 'rgba(54, 58, 52, 0.82)';
      for (let step = 0; step < 5; step++) {
        const u = step / 4;
        const ry = wf.topY + u * (wfH - 18);
        const rw = topHalfW + (botHalfW - topHalfW) * u;
        ctx.beginPath();
        ctx.ellipse(wf.x + side * (rw + 10), ry + 6, 18 + (step % 2) * 5, 14, side * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(72, 120, 58, 0.65)';
        ctx.beginPath();
        ctx.ellipse(wf.x + side * (rw + 12), ry + 2, 11, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(54, 58, 52, 0.82)';
      }
    }

    // Tapered water body pouring out of cliff cleft & fanning into pool
    const wGrad = ctx.createLinearGradient(wf.topX, wf.topY, wf.x, wf.y + 12);
    wGrad.addColorStop(0, 'rgba(210, 248, 255, 0.94)');
    wGrad.addColorStop(0.45, 'rgba(76, 198, 232, 0.90)');
    wGrad.addColorStop(0.85, 'rgba(132, 234, 248, 0.92)');
    wGrad.addColorStop(1, 'rgba(242, 253, 255, 0.96)');
    ctx.fillStyle = wGrad;
    ctx.beginPath();
    ctx.moveTo(wf.x - topHalfW, wf.topY);
    ctx.quadraticCurveTo(wf.x - topHalfW * 1.15, wf.topY + wfH * 0.5, wf.x - botHalfW, wf.y + 12);
    ctx.quadraticCurveTo(wf.x, wf.y + 24, wf.x + botHalfW, wf.y + 12);
    ctx.quadraticCurveTo(wf.x + topHalfW * 1.15, wf.topY + wfH * 0.5, wf.x + topHalfW, wf.topY);
    ctx.closePath();
    ctx.fill();

    // Flowing curved waterfall foam ribbons (organic wavy lines instead of straight dashes!)
    for (let s = -2; s <= 2; s++) {
      const ratio = s * 0.36;
      ctx.strokeStyle = s === 0 ? 'rgba(255, 255, 255, 0.86)' : 'rgba(225, 250, 255, 0.66)';
      ctx.lineWidth = s === 0 ? 4.2 : 2.6;
      ctx.lineCap = 'round';
      ctx.setLineDash([22, 16]);
      ctx.lineDashOffset = -(now * (110 + Math.abs(s) * 14));
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        const hw = topHalfW + (botHalfW - topHalfW) * u;
        const sx = wf.x + ratio * hw + Math.sin(now * 5.2 + u * 6 + s) * 3.2;
        const sy = wf.topY + u * wfH;
        if (k === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Expanding concentric water ripple rings in the plunge pool!
    for (let r = 0; r < 2; r++) {
      const rp = ((now * 0.75 + r * 0.5) % 1);
      ctx.strokeStyle = `rgba(232, 252, 255, ${(0.58 * (1 - rp)).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(wf.x, wf.y + 10, 28 + rp * (wf.poolRx * 0.78), 16 + rp * (wf.poolRy * 0.75), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Churning white spray foam & rising mist puffs at waterfall base!
    for (let m = 0; m < 10; m++) {
      const ang = now * 2.1 + m * 0.66;
      const mx = wf.x + Math.cos(ang) * (20 + (m % 4) * 12);
      const my = wf.y + 6 + Math.sin(ang * 1.4) * 9 - ((now * 26 + m * 9) % 24);
      const mr = 11 + (m % 3) * 6 + Math.sin(now * 5 + m) * 2.5;
      ctx.fillStyle = 'rgba(246, 253, 255, 0.62)';
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Slow-drifting white cloud/mist ribbons hugging high mountain summits
  for (let mi = 0; mi < (mountainRanges || []).length; mi++) {
    const m = mountainRanges[mi];
    if (m.cx + m.rx + 180 < vLeft || m.cx - m.rx - 180 > vRight || m.cy + m.ry + 180 < vTop || m.cy - m.ry - 180 > vBottom) continue;
    for (let k = 0; k < 3; k++) {
      const drift = Math.sin(now * 0.25 + k * 2.1 + mi) * 85;
      const mx = m.cx + (k - 1) * 230 + drift;
      const my = m.cy - 115 + (k % 2) * 34;
      const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 150);
      mg.addColorStop(0, 'rgba(248, 252, 255, 0.24)');
      mg.addColorStop(0.6, 'rgba(235, 245, 255, 0.11)');
      mg.addColorStop(1, 'rgba(235, 245, 255, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(mx, my, 170, 56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
