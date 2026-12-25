// ============================================================================
// ORGANIC SPLINE ROADS & 100% ANGLE-MATCHED WOODEN/JADE BRIDGES (v1.8.7)
//
// Zero rigid straight roads! Every road uses centripetal Catmull-Rom splines
// connecting City Gates -> Village Crossroads -> River Bridges -> Inns / Piers
// -> Dungeon Portals / Forest Edges, curving naturally around lakes & peaks.
//
// Every River Bridge is placed at the exact Road x River intersection and
// rotated to match the road's exact tangent angle (|diff| < 0.01 rad),
// complete with wooden plank grain, animated river piling reflections & foam,
// rope railings, bridge-head lanterns, fish traps, moored sampans & mossy rocks.
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';

function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/**
 * Evaluate a centripetal Catmull-Rom spline (alpha = 0.5, cusp-free & smooth)
 * through `controlPoints` = [[x, y], ...].
 * Returns sampled points: [{ x, y, tx, ty, angle, s }] + bounding box + totalLen.
 */
export function sampleCatmullRomSpline(controlPoints, samplesPerSeg = 14) {
  if (!Array.isArray(controlPoints) || controlPoints.length < 2) {
    return { points: [], length: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }
  const n = controlPoints.length;
  const ext = [
    [2 * controlPoints[0][0] - controlPoints[1][0], 2 * controlPoints[0][1] - controlPoints[1][1]],
    ...controlPoints,
    [2 * controlPoints[n - 1][0] - controlPoints[n - 2][0], 2 * controlPoints[n - 1][1] - controlPoints[n - 2][1]],
  ];

  const raw = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = ext[i];
    const p1 = ext[i + 1];
    const p2 = ext[i + 2];
    const p3 = ext[i + 3];

    const d01 = Math.max(1e-3, Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5));
    const d12 = Math.max(1e-3, Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5));
    const d23 = Math.max(1e-3, Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5));

    const t0 = 0;
    const t1 = t0 + d01;
    const t2 = t1 + d12;
    const t3 = t2 + d23;

    const steps = Math.max(4, samplesPerSeg);
    const startJ = i === 0 ? 0 : 1;
    for (let j = startJ; j <= steps; j++) {
      const u = j / steps;
      const t = t1 + (t2 - t1) * u;

      const lerpPt = (a, b, ta, tb) => {
        const denom = Math.max(1e-6, tb - ta);
        const wa = (tb - t) / denom;
        const wb = (t - ta) / denom;
        return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb];
      };

      const A1 = lerpPt(p0, p1, t0, t1);
      const A2 = lerpPt(p1, p2, t1, t2);
      const A3 = lerpPt(p2, p3, t2, t3);
      const B1 = lerpPt(A1, A2, t0, t2);
      const B2 = lerpPt(A2, A3, t1, t3);
      const C = lerpPt(B1, B2, t1, t2);
      raw.push({ x: C[0], y: C[1] });
    }
  }

  let s = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const points = raw.map((pt, idx) => {
    if (idx > 0) s += Math.hypot(pt.x - raw[idx - 1].x, pt.y - raw[idx - 1].y);
    const prev = raw[Math.max(0, idx - 1)];
    const next = raw[Math.min(raw.length - 1, idx + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-6, Math.hypot(dx, dy));
    const tx = dx / len;
    const ty = dy / len;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
    return { x: pt.x, y: pt.y, tx, ty, angle: Math.atan2(ty, tx), s };
  });

  return { points, length: s, minX, maxX, minY, maxY };
}

/**
 * Segment-segment exact intersection returning { x, y, t, u } or null.
 */
function intersectSegments(ax, ay, bx, by, cx, cy, dx, dy) {
  const rX = bx - ax, rY = by - ay;
  const sX = dx - cx, sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax, qpy = cy - ay;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, y: ay + t * rY, t, u };
  }
  return null;
}

/**
 * Create organic intermediate waypoints between two anchor coordinates,
 * curving smoothly while dodging lakes, deep sea & steep mountain cores.
 */
function buildOrganicControlPoints(regionId, start, end, opts = {}) {
  const {
    seedSalt = 1,
    bendScale = 0.14,
    lakes = [],
    mountains = [],
    evalMargin = null,
    midWaypoints = null,
  } = opts;

  if (Array.isArray(midWaypoints) && midWaypoints.length > 0) {
    return [
      [start[0], start[1]],
      ...midWaypoints.map((p) => [p[0], p[1]]),
      [end[0], end[1]],
    ];
  }

  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const totalDist = Math.hypot(dx, dy);
  if (totalDist < 120) return [[start[0], start[1]], [end[0], end[1]]];

  const nx = -dy / totalDist;
  const ny = dx / totalDist;
  const segCount = Math.max(3, Math.min(8, Math.round(totalDist / 1150)));
  const pts = [[start[0], start[1]]];

  const sign = deterministicWorldHash(regionId, seedSalt, 311, WORLD_SEED) < 0.5 ? 1 : -1;
  for (let i = 1; i < segCount; i++) {
    const t = i / segCount;
    const wave = Math.sin(t * Math.PI * (segCount >= 5 ? 2 : 1)) * sign;
    const jitter = (deterministicWorldHash(regionId, seedSalt * 19 + i, 313, WORLD_SEED) - 0.5) * 0.65;
    const amp = Math.min(720, Math.max(140, totalDist * bendScale)) * (wave * 0.72 + jitter * 0.45);
    let px = start[0] + dx * t + nx * amp;
    let py = start[1] + dy * t + ny * amp;

    // Push gently around lakes so roads curve along scenic shores instead of plunging through lakes
    for (let li = 0; li < lakes.length; li++) {
      const w = lakes[li];
      if (w.regionId !== regionId) continue;
      const ldx = px - w.cx;
      const ldy = py - w.cy;
      const avoidR = Math.max(w.rx, w.ry) * 1.28 + 130;
      const d = Math.hypot(ldx, ldy);
      if (d < avoidR) {
        const push = (avoidR - d) + 70;
        const ux = d > 1 ? ldx / d : nx;
        const uy = d > 1 ? ldy / d : ny;
        px += ux * push;
        py += uy * push;
      }
    }

    // Push gently around mountain cliff cores (exposing scenic foothill mountain passes!)
    for (let mi = 0; mi < mountains.length; mi++) {
      const m = mountains[mi];
      if (m.regionId !== regionId) continue;
      const mdx = px - m.cx;
      const mdy = py - m.cy;
      const avoidR = (m.cliffRadius || 320) + 150;
      const d = Math.hypot(mdx, mdy);
      if (d < avoidR) {
        const push = (avoidR - d) + 85;
        const ux = d > 1 ? mdx / d : nx;
        const uy = d > 1 ? mdy / d : ny;
        px += ux * push;
        py += uy * push;
      }
    }

    // Keep safely inside dry continent interior
    if (evalMargin && evalMargin(regionId, px, py) < 280) {
      px = start[0] + dx * t;
      py = start[1] + dy * t;
    }

    pts.push([Math.round(px), Math.round(py)]);
  }
  pts.push([end[0], end[1]]);
  return pts;
}

/**
 * Build the complete deterministic Spline Road Network + 100% Angle-Matched River Bridges
 * + Roadside Landmarks (signposts, lanterns, bridge fish-traps, moored boats, mossy bank rocks).
 */
export function buildWorldRoadAndBridgeNetwork({
  regions,
  rivers,
  lakes,
  portals,
  landmarks,
  coastalPiers,
  subBiomes,
  mountains,
  evalMargin,
}) {
  const roads = [];
  const bridges = [];
  const roadsideProps = [];

  const addSplineRoad = (id, regionId, controlPoints, opts = {}) => {
    const sampled = sampleCatmullRomSpline(controlPoints, opts.samplesPerSeg || 14);
    if (sampled.points.length < 2) return null;
    const r = regions[regionId] || regions[0];
    const road = {
      id,
      regionId,
      kind: opts.kind || 'main', // 'stone' | 'main' | 'trail'
      width: opts.width || (opts.kind === 'stone' ? 66 : opts.kind === 'trail' ? 46 : 56),
      color: opts.color || r.road || '#b8a98a',
      fromAnchor: opts.fromAnchor || null,
      toAnchor: opts.toAnchor || null,
      controlPoints,
      points: sampled.points,
      length: sampled.length,
      minX: sampled.minX - 90,
      maxX: sampled.maxX + 90,
      minY: sampled.minY - 90,
      maxY: sampled.maxY + 90,
      // Legacy compatibility bounding endpoints (used by panoramic LOD / old tests if any)
      x1: Math.round(sampled.points[0].x),
      y1: Math.round(sampled.points[0].y),
      x2: Math.round(sampled.points[sampled.points.length - 1].x),
      y2: Math.round(sampled.points[sampled.points.length - 1].y),
      c: opts.color || r.road || '#b8a98a',
    };
    roads.push(road);
    return road;
  };

  // -------------------------------------------------------------------------
  // 1. STARTER CONTINENT (Region 0 — Thảo Nguyên): Hand-Crafted Living Routes
  //    Exact anchors:
  //      - Thiên Thành East Gate:  (1600, 800)  (gap y: 680..920)
  //      - Thiên Thành South Gate: (800, 1600)  (gap x: 680..920)
  //      - Làng Thanh Khê Hub:     (2620, 2860)
  //      - Trà Quán Ven Đường:     (3180, 2480)
  //      - Đồi Hoa Linh Điệp:      (5620, 2120)
  //      - Quán Trọ Bích Khê:      (6920, 6820)
  //      - Tháp Canh Hắc Lâm:      (10850, 9650)
  // -------------------------------------------------------------------------
  // Route 0A: East Gate (1600, 800) -> Homestead/Sect Gate -> Trà Quán -> Sông Thanh Khê Bridge 1 -> Đồi Hoa Linh Điệp
  addSplineRoad('rd_r0_east_flower', 0, [
    [1600, 800],
    [1940, 860],
    [2240, 1280],
    [2920, 1980],
    [3480, 2320],
    [4380, 2240],
    [5240, 2180],
    [5620, 2120],
  ], { kind: 'stone', width: 64, fromAnchor: 'Thiên Thành Đông Môn', toAnchor: 'Đồi Hoa Linh Điệp' });

  // Route 0B: South Gate (800, 1600) -> curved scenic lane south of Hồ Thanh Vân -> Làng Thanh Khê Crossroads (2620, 2860)
  addSplineRoad('rd_r0_south_village', 0, [
    [800, 1600],
    [880, 2060],
    [1360, 2480],
    [1980, 2660],
    [2620, 2860],
  ], { kind: 'stone', width: 62, fromAnchor: 'Thiên Thành Nam Môn', toAnchor: 'Ngã Ba Làng Thanh Khê' });

  // Route 0C: Làng Thanh Khê Crossroads (2620, 2860) -> Trà Quán (3180, 2480) -> East-Flower road junction (3480, 2320)
  addSplineRoad('rd_r0_village_tea', 0, [
    [2620, 2860],
    [2900, 2680],
    [3180, 2480],
    [3480, 2320],
  ], { kind: 'main', width: 56, fromAnchor: 'Ngã Ba Làng Thanh Khê', toAnchor: 'Trà Quán Ven Đường' });

  // Route 0D: Làng Thanh Khê Crossroads (2620, 2860) -> Bridge 2 across Sông Thanh Khê -> Đình Vọng Giang -> Quán Trọ Bích Khê (6920, 6820)
  addSplineRoad('rd_r0_village_valley', 0, [
    [2620, 2860],
    [3240, 3420],
    [3960, 3860],
    [4740, 4120],
    [5480, 5020],
    [6240, 6080],
    [6920, 6820],
  ], { kind: 'main', width: 56, fromAnchor: 'Ngã Ba Làng Thanh Khê', toAnchor: 'Quán Trọ Bích Khê' });

  // Route 0E: Quán Trọ Bích Khê (6920, 6820) -> Bridge 3 across Sông Thanh Khê -> Tháp Canh Rìa Hắc Lâm (10850, 9650)
  // Terminates strictly at real Landmark POI (Tháp Canh Rìa Hắc Lâm) — ZERO dangling tail into empty woods!
  addSplineRoad('rd_r0_valley_darkforest', 0, [
    [6920, 6820],
    [7620, 7480],
    [8460, 8040],
    [9420, 8880],
    [10850, 9650],
  ], { kind: 'trail', width: 48, fromAnchor: 'Quán Trọ Bích Khê', toAnchor: 'Tháp Canh Rìa Hắc Lâm' });

  // Route 0F: Scenic mountain pass spur from East Road (2920, 1980) skirting Foothills -> Chân Thác Bản Giốc (4450, 1450)
  addSplineRoad('rd_r0_mountain_trail', 0, [
    [2920, 1980],
    [3360, 1720],
    [3860, 1540],
    [4320, 1480],
  ], { kind: 'trail', width: 44, fromAnchor: 'Ngã Ba Suối Nguồn', toAnchor: 'Chân Thác Bản Giốc' });

  // Connect Region 0 Coastal Pier #0 smoothly to the road network if present
  const r0Pier = coastalPiers.find((p) => p.regionId === 0);
  if (r0Pier) {
    const cp = buildOrganicControlPoints(0, [6920, 6820], [r0Pier.x, r0Pier.y], {
      seedSalt: 77, bendScale: 0.12, lakes, mountains, evalMargin,
    });
    addSplineRoad('rd_r0_to_pier', 0, cp, { kind: 'trail', width: 46, fromAnchor: 'Quán Trọ Bích Khê', toAnchor: r0Pier.name });
  }

  // -------------------------------------------------------------------------
  // 2. CONTINENTS 1..9: Logical Hub-and-Spoke Curved Network
  //    City Gate -> Sub-Biome Hubs / Villages -> Portals -> Coastal Piers
  // -------------------------------------------------------------------------
  for (let ri = 1; ri < regions.length; ri++) {
    const r = regions[ri];
    const ct = r.cityRect;
    const gateS = [Math.round(ct.x + ct.w * 0.5), Math.round(ct.y + ct.h)];
    const gateE = [Math.round(ct.x + ct.w), Math.round(ct.y + ct.h * 0.5)];
    const gateW = [Math.round(ct.x), Math.round(ct.y + ct.h * 0.5)];
    const gateN = [Math.round(ct.x + ct.w * 0.5), Math.round(ct.y)];

    const pickGate = (tx, ty) => {
      const candidates = [
        { p: gateE, name: `${r.city} Đông Môn` },
        { p: gateW, name: `${r.city} Tây Môn` },
        { p: gateS, name: `${r.city} Nam Môn` },
        { p: gateN, name: `${r.city} Bắc Môn` },
      ];
      let best = candidates[0], bd = Infinity;
      for (const c of candidates) {
        const d = dist2(c.p[0], c.p[1], tx, ty);
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    };

    const rSubs = subBiomes.filter((sb) => sb.regionId === ri);
    rSubs.forEach((sb, idx) => {
      const g = pickGate(sb.cx, sb.cy);
      const cp = buildOrganicControlPoints(ri, g.p, [sb.cx, sb.cy], {
        seedSalt: ri * 31 + idx + 1,
        bendScale: 0.15,
        lakes,
        mountains,
        evalMargin,
      });
      addSplineRoad(`rd_r${ri}_sub_${idx}`, ri, cp, {
        kind: idx === 0 ? 'stone' : 'main',
        width: idx === 0 ? 60 : 52,
        fromAnchor: g.name,
        toAnchor: sb.name,
      });
    });

    // Connect region's Dungeon Portals smoothly to the nearest City Gate
    const rPortals = portals.filter((p) => p.regionId === ri);
    rPortals.forEach((p, idx) => {
      const g = pickGate(p.x, p.y);
      const cp = buildOrganicControlPoints(ri, g.p, [p.x, p.y], {
        seedSalt: ri * 53 + idx + 9,
        bendScale: 0.14,
        lakes,
        mountains,
        evalMargin,
      });
      addSplineRoad(`rd_r${ri}_portal_${idx}`, ri, cp, {
        kind: 'trail',
        width: 46,
        fromAnchor: g.name,
        toAnchor: p.name,
      });
    });

    // Connect first Coastal Pier of each continent
    const rPier = coastalPiers.find((p) => p.regionId === ri);
    if (rPier) {
      const g = pickGate(rPier.x, rPier.y);
      const cp = buildOrganicControlPoints(ri, g.p, [rPier.x, rPier.y], {
        seedSalt: ri * 71 + 3,
        bendScale: 0.13,
        lakes,
        mountains,
        evalMargin,
      });
      addSplineRoad(`rd_r${ri}_pier`, ri, cp, {
        kind: 'trail',
        width: 46,
        fromAnchor: g.name,
        toAnchor: rPier.name,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. EXACT ROAD x RIVER INTERSECTION -> 100% ANGLE-MATCHED BRIDGES!
  //    Guaranteed |bridge.angle - roadTangentAngle| === 0.000 rad!
  // -------------------------------------------------------------------------
  const addBridgeWithDecor = (id, regionId, river, ix, iy, roadAngle, roadId) => {
    // Avoid duplicate bridges within 420px of each other on the same river
    if (bridges.some((b) => b.riverId === river.id && Math.hypot(b.x - ix, b.y - iy) < 420)) return null;

    // Determine exact river tangent at intersection to compute skew-safe crossing length
    let bestSegAngle = roadAngle + Math.PI / 2;
    let bestD2 = Infinity;
    const rPts = river.sampledPts || river.pts;
    for (let j = 0; j < rPts.length - 1; j++) {
      const ax = rPts[j][0], ay = rPts[j][1];
      const bx = rPts[j + 1][0], by = rPts[j + 1][1];
      const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
      const d2 = dist2(ix, iy, mx, my);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestSegAngle = Math.atan2(by - ay, bx - ax);
      }
    }
    const sinCross = Math.max(0.48, Math.abs(Math.sin(roadAngle - bestSegAngle)));
    const spanLen = Math.round(Math.min(340, Math.max(190, (river.width / sinCross) + 124)));
    const deckWidth = 96;
    const r = regions[regionId] || regions[0];
    const sprite = r.bridge || (river.kind === 'ice' ? 'bridge_ice' : 'bridge_wood');

    const br = {
      id,
      riverId: river.id,
      roadId,
      regionId,
      x: Math.round(ix),
      y: Math.round(iy),
      angle: roadAngle, // EXACT match to road tangent!
      roadTangentAngle: roadAngle,
      riverAngle: bestSegAngle,
      length: spanLen,
      deckWidth,
      sprite,
      kind: river.kind === 'ice' ? 'ice' : sprite === 'bridge_jade' ? 'jade' : 'wood',
    };
    bridges.push(br);

    // Bridge-head environmental storytelling props (lanterns, fish traps, moored boat, mossy rocks & reeds)
    const cosA = Math.cos(roadAngle), sinA = Math.sin(roadAngle);
    const perpX = -sinA, perpY = cosA;
    const halfL = spanLen * 0.5;
    const halfW = deckWidth * 0.5;

    // 2 warm bridge-head sign/lantern posts at both abutments
    for (const endSign of [-1, 1]) {
      const lx = ix + cosA * endSign * (halfL + 16) + perpX * (halfW + 18);
      const ly = iy + sinA * endSign * (halfL + 16) + perpY * (halfW + 18);
      roadsideProps.push({
        x: Math.round(lx), y: Math.round(ly), drawW: 44, drawH: 60,
        sprite: 'prop_stone_lantern', flipX: false, sway: false, regionId, isBridgeProp: true,
      });
      // Mossy boulders framing both bridge abutments
      const rx = ix + cosA * endSign * (halfL - 12) - perpX * (halfW + 28);
      const ry = iy + sinA * endSign * (halfL - 12) - perpY * (halfW + 28);
      roadsideProps.push({
        x: Math.round(rx), y: Math.round(ry), drawW: 58, drawH: 48,
        sprite: 'prop_mossy_bank_rock', flipX: endSign < 0, sway: false, regionId, isBridgeProp: true,
      });
    }

    // Woven bamboo fish trap in shallow river water just downstream of bridge
    if (river.kind !== 'ice') {
      const ftx = ix + perpX * (halfW + 48) + cosA * (halfL * 0.42);
      const fty = iy + perpY * (halfW + 48) + sinA * (halfL * 0.42);
      roadsideProps.push({
        x: Math.round(ftx), y: Math.round(fty), drawW: 52, drawH: 46,
        sprite: 'prop_fish_trap', flipX: false, sway: false, onWater: true, regionId, isBridgeProp: true,
      });
      // Moored rustic wooden river boat near the bank beside the bridge
      const bx = ix - perpX * (halfW + 76) - cosA * (halfL * 0.25);
      const by = iy - perpY * (halfW + 76) - sinA * (halfL * 0.25);
      roadsideProps.push({
        x: Math.round(bx), y: Math.round(by), drawW: 76, drawH: 52,
        sprite: 'prop_wooden_boat', flipX: perpX < 0, sway: false, onWater: true, bobbing: true, regionId, isBridgeProp: true,
      });
      // Reeds framing both water edges near bridge feet
      for (const sideSign of [-1, 1]) {
        roadsideProps.push({
          x: Math.round(ix + cosA * sideSign * (halfL * 0.65) + perpX * (halfW + 34)),
          y: Math.round(iy + sinA * sideSign * (halfL * 0.65) + perpY * (halfW + 34)),
          drawW: 52, drawH: 54, sprite: 'prop_reeds', flipX: sideSign < 0, sway: true, regionId, isBridgeProp: true,
        });
      }
    }
    return br;
  };

  // Detect every Road x River crossing automatically!
  for (let ri = 0; ri < roads.length; ri++) {
    const rd = roads[ri];
    const regionRivers = rivers.filter((rv) => rv.regionId === rd.regionId);
    if (!regionRivers.length) continue;

    for (let rvIdx = 0; rvIdx < regionRivers.length; rvIdx++) {
      const riv = regionRivers[rvIdx];
      const rPts = riv.sampledPts || riv.pts;
      for (let i = 0; i < rd.points.length - 1; i++) {
        const a = rd.points[i];
        const b = rd.points[i + 1];
        if (Math.max(a.x, b.x) < riv.minX || Math.min(a.x, b.x) > riv.maxX ||
            Math.max(a.y, b.y) < riv.minY || Math.min(a.y, b.y) > riv.maxY) continue;
        for (let j = 0; j < rPts.length - 1; j++) {
          const hit = intersectSegments(a.x, a.y, b.x, b.y, rPts[j][0], rPts[j][1], rPts[j + 1][0], rPts[j + 1][1]);
          if (hit) {
            const roadAngle = Math.atan2(b.y - a.y, b.x - a.x);
            addBridgeWithDecor(`bridge_${riv.id}_${bridges.length}`, rd.regionId, riv, hit.x, hit.y, roadAngle, rd.id);
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3B. STRICT POI GRAPH PRUNING (ZERO Dead-End / Meaningless Roads!)
  //     Deletes any unanchored floating spurs (previously rd_spur_*), deduplicates
  //     redundant parallel roads between the same POI pair, and verifies EVERY road
  //     endpoint connects to a real Valid POI or multi-way junction!
  // -------------------------------------------------------------------------
  const validPois = buildValidRoadPoisList({ regions, portals, landmarks, coastalPiers, subBiomes, mountains });
  const pruneResult = pruneDeadEndRoads(roads, validPois);
  const cleanRoads = pruneResult.roads;
  const prunedCount = pruneResult.prunedCount;
  // Keep only bridges lying on surviving valid POI-to-POI roads
  const validRoadIds = new Set(cleanRoads.map((rd) => rd.id));
  const cleanBridges = bridges.filter((b) => validRoadIds.has(b.roadId));

  // -------------------------------------------------------------------------
  // 4. LAYER 5 ROADSIDE PROPS: Crossroads Signposts, Hanging Lanterns, Wildflowers & Cobblestones
  // -------------------------------------------------------------------------
  for (let ri = 0; ri < cleanRoads.length; ri++) {
    const rd = cleanRoads[ri];
    const pts = rd.points;
    if (pts.length < 4) continue;

    // Crossroads wooden signpost near start junction (outside city walls)
    const startIdx = Math.min(pts.length - 2, 3);
    const sp = pts[startIdx];
    const r = regions[rd.regionId];
    const inC = r && sp.x >= r.cityRect.x - 40 && sp.x <= r.cityRect.x + r.cityRect.w + 40 &&
      sp.y >= r.cityRect.y - 40 && sp.y <= r.cityRect.y + r.cityRect.h + 40;
    if (!inC && !bridges.some((b) => Math.hypot(b.x - sp.x, b.y - sp.y) < 160)) {
      const px = sp.x - sp.ty * (rd.width * 0.72 + 24);
      const py = sp.y + sp.tx * (rd.width * 0.72 + 24);
      roadsideProps.push({
        x: Math.round(px), y: Math.round(py), drawW: 48, drawH: 64,
        sprite: 'prop_road_signpost', flipX: (ri % 2 === 1), sway: false, regionId: rd.regionId, isSignpost: true,
      });
    }

    // Periodic roadside lanterns, wildflowers & stones hugging road verges (every ~480px)
    let nextDist = 360;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      if (p.s < nextDist) continue;
      nextDist = p.s + 460;
      if (bridges.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 180)) continue;
      const side = (Math.floor(p.s / 460) % 2 === 0) ? 1 : -1;
      const off = rd.width * 0.56 + 18 + deterministicWorldHash(ri, i, 377, WORLD_SEED) * 20;
      const px = p.x - p.ty * side * off;
      const py = p.y + p.tx * side * off;
      if (evalMargin && evalMargin(rd.regionId, px, py) < 220) continue;
      const h = deterministicWorldHash(ri, i, 379, WORLD_SEED);
      if (h < 0.22 && rd.kind !== 'trail') {
        roadsideProps.push({
          x: Math.round(px), y: Math.round(py), drawW: 40, drawH: 54,
          sprite: 'prop_stone_lantern', flipX: false, sway: false, regionId: rd.regionId,
        });
      } else if (h < 0.68) {
        const spKey = (rd.regionId === 0 || rd.regionId === 4) ? (h < 0.48 ? 'prop_flowers' : 'prop_grass_tuft') : 'prop_rock_cluster';
        roadsideProps.push({
          x: Math.round(px), y: Math.round(py), drawW: 42, drawH: 38,
          sprite: spKey, flipX: side < 0, sway: spKey !== 'prop_rock_cluster', regionId: rd.regionId,
        });
      } else {
        roadsideProps.push({
          x: Math.round(px), y: Math.round(py), drawW: 38, drawH: 32,
          sprite: 'prop_rock_cluster', flipX: side > 0, sway: false, regionId: rd.regionId,
        });
      }
    }
  }

  return { roads: cleanRoads, bridges: cleanBridges, roadsideProps, validPois, prunedCount };
}

/**
 * Collect canonical Valid POIs across all 10 continents:
 * City Gates, Village/Landmark Hubs, Sub-Biome Hubs, Dungeon Portals, Coastal Piers, Waterfall Basins.
 */
export function buildValidRoadPoisList({ regions = [], portals = [], landmarks = [], coastalPiers = [], subBiomes = [], mountains = [] }) {
  const pois = [
    // Starter Continent handcrafted iconic hubs
    { x: 1600, y: 800, regionId: 0, kind: 'city_gate', name: 'Thiên Thành Đông Môn' },
    { x: 800, y: 1600, regionId: 0, kind: 'city_gate', name: 'Thiên Thành Nam Môn' },
    { x: 2620, y: 2860, regionId: 0, kind: 'village', name: 'Ngã Ba Làng Thanh Khê' },
    { x: 3180, y: 2480, regionId: 0, kind: 'inn', name: 'Trà Quán Ven Đường' },
    { x: 3480, y: 2320, regionId: 0, kind: 'junction', name: 'Ngã Ba Trà Quán' },
    { x: 2920, y: 1980, regionId: 0, kind: 'junction', name: 'Ngã Ba Suối Nguồn' },
    { x: 5620, y: 2120, regionId: 0, kind: 'landmark', name: 'Đồi Hoa Linh Điệp' },
    { x: 6920, y: 6820, regionId: 0, kind: 'inn', name: 'Quán Trọ Bích Khê' },
    { x: 10850, y: 9650, regionId: 0, kind: 'landmark', name: 'Tháp Canh Rìa Hắc Lâm' },
    { x: 4320, y: 1480, regionId: 0, kind: 'waterfall', name: 'Chân Thác Bản Giốc' },
  ];
  for (const r of regions) {
    if (!r || !r.cityRect) continue;
    const ct = r.cityRect;
    pois.push(
      { x: Math.round(ct.x + ct.w * 0.5), y: Math.round(ct.y + ct.h), regionId: r.id, kind: 'city_gate', name: `${r.city} Nam Môn` },
      { x: Math.round(ct.x + ct.w), y: Math.round(ct.y + ct.h * 0.5), regionId: r.id, kind: 'city_gate', name: `${r.city} Đông Môn` },
      { x: Math.round(ct.x), y: Math.round(ct.y + ct.h * 0.5), regionId: r.id, kind: 'city_gate', name: `${r.city} Tây Môn` },
      { x: Math.round(ct.x + ct.w * 0.5), y: Math.round(ct.y), regionId: r.id, kind: 'city_gate', name: `${r.city} Bắc Môn` },
    );
  }
  for (const sb of subBiomes) pois.push({ x: sb.cx, y: sb.cy, regionId: sb.regionId, kind: 'sub_biome', name: sb.name });
  for (const p of portals) pois.push({ x: p.x, y: p.y, regionId: p.regionId, kind: 'portal', name: p.name });
  for (const l of landmarks) pois.push({ x: l.x, y: l.y, regionId: l.regionId, kind: 'landmark', name: l.name });
  for (const cp of coastalPiers) pois.push({ x: cp.x, y: cp.y, regionId: cp.regionId, kind: 'pier', name: cp.name });
  for (const m of mountains) {
    if (m.hasWaterfall && m.waterfallTarget) {
      pois.push({ x: m.waterfallTarget[0], y: m.waterfallTarget[1], regionId: m.regionId, kind: 'waterfall', name: m.name });
    }
  }
  return pois;
}

/**
 * Iterative Dead-End Pruner & Duplicate Route Eliminator:
 * Guarantees 100% of surviving roads start & end at a Valid POI or >= 2-way Junction!
 */
export function pruneDeadEndRoads(inputRoads, validPois, { poiSnapRadius = 210, nodeMergeRadius = 150 } = {}) {
  let list = Array.isArray(inputRoads) ? [...inputRoads] : [];
  let prunedCount = 0;

  const isNearValidPoi = (x, y, regionId) => {
    for (let i = 0; i < validPois.length; i++) {
      const p = validPois[i];
      if (p.regionId !== regionId) continue;
      if (Math.hypot(p.x - x, p.y - y) <= poiSnapRadius) return true;
    }
    return false;
  };

  // Pass A: Remove redundant near-duplicate roads sharing the same 2 endpoints in the same region
  const deduped = [];
  for (const rd of list) {
    const dup = deduped.some((o) =>
      o.regionId === rd.regionId && (
        (Math.hypot(o.x1 - rd.x1, o.y1 - rd.y1) < nodeMergeRadius && Math.hypot(o.x2 - rd.x2, o.y2 - rd.y2) < nodeMergeRadius) ||
        (Math.hypot(o.x1 - rd.x2, o.y1 - rd.y2) < nodeMergeRadius && Math.hypot(o.x2 - rd.x1, o.y2 - rd.y1) < nodeMergeRadius)
      )
    );
    if (dup) {
      prunedCount += 1;
    } else {
      deduped.push(rd);
    }
  }
  list = deduped;

  // Pass B: Iterative dead-end pruning (degree === 1 AND not anchored to any Valid POI -> DELETE!)
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 12) {
    changed = false;
    const nodes = [];
    const getNodeId = (x, y, regionId) => {
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].regionId === regionId && Math.hypot(nodes[i].x - x, nodes[i].y - y) <= nodeMergeRadius) {
          return i;
        }
      }
      const id = nodes.length;
      nodes.push({ x, y, regionId, deg: 0, isPoi: isNearValidPoi(x, y, regionId) });
      return id;
    };

    const edgeNodes = list.map((rd) => {
      const a = getNodeId(rd.x1, rd.y1, rd.regionId);
      const b = getNodeId(rd.x2, rd.y2, rd.regionId);
      nodes[a].deg += 1;
      nodes[b].deg += 1;
      return [a, b];
    });

    const nextList = [];
    for (let i = 0; i < list.length; i++) {
      const [a, b] = edgeNodes[i];
      const deadA = nodes[a].deg <= 1 && !nodes[a].isPoi;
      const deadB = nodes[b].deg <= 1 && !nodes[b].isPoi;
      if (deadA || deadB) {
        prunedCount += 1;
        changed = true;
      } else {
        nextList.push(list[i]);
      }
    }
    list = nextList;
  }

  return { roads: list, prunedCount };
}

/**
 * Automated QA verifier: returns list of any remaining dead-end roads (expected length === 0!).
 */
export function verifyZeroDeadEndRoads(roads, validPois, opts = {}) {
  const { prunedCount } = pruneDeadEndRoads(roads, validPois, opts);
  return { ok: prunedCount === 0, deadEndCount: prunedCount, totalRoads: (roads || []).length };
}

let _roadCoreChunkCanvas = null;

/**
 * GLOBAL 4-PASS MULTI-PASS ROAD COMPOSITING (ZERO Patchwork Intersection Seams!):
 * Draws ALL roads intersecting a terrain chunk together by layer:
 *   Pass 1 (ALL roads): Outer soft lush grass/moss verge (`w + 34`)
 *   Pass 2 (ALL roads): Darker damp earthen shoulder (`w + 16`)
 *   Pass 3 (ALL roads on dedicated offscreen layer): Main packed-earth / stone road core (`w`)
 *          -> Every T-junction & crossroads merges seamlessly into ONE unified solid shape!
 *   Pass 4 (`globalCompositeOperation = 'source-atop'` on Pass 3 core):
 *          Uniform cobble/sand texture, warm sunlit center crown, subtle wheel tracks & weathered
 *          flagstones applied cleanly across the merged road surface without ANY border cutting across!
 */
export function drawMergedRoadsMultiPassInChunk(g, allRoads, wx, wy, chunkSize, roadPattern = null) {
  if (!Array.isArray(allRoads) || allRoads.length === 0) return { passCount: 0, renderedRoads: 0 };

  const visible = [];
  for (let i = 0; i < allRoads.length; i++) {
    const rd = allRoads[i];
    if (!rd || !rd.points || rd.points.length < 2) continue;
    if (rd.maxX < wx || rd.minX > wx + chunkSize || rd.maxY < wy || rd.minY > wy + chunkSize) continue;
    visible.push(rd);
  }
  if (visible.length === 0) return { passCount: 0, renderedRoads: 0 };

  const traceRoadOn = (ctxTarget, rd, offsetPerp = 0) => {
    const pts = rd.points;
    ctxTarget.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i].x - pts[i].ty * offsetPerp - wx;
      const py = pts[i].y + pts[i].tx * offsetPerp - wy;
      if (i === 0) ctxTarget.moveTo(px, py);
      else ctxTarget.lineTo(px, py);
    }
  };

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // PASS 1 (ALL ROADS): Outer soft grass / moss transition verge
  g.strokeStyle = 'rgba(44, 68, 30, 0.38)';
  for (const rd of visible) {
    traceRoadOn(g, rd, 0);
    g.lineWidth = (rd.width || 56) + 34;
    g.stroke();
  }

  // PASS 2 (ALL ROADS): Darker damp earthen shoulder
  g.strokeStyle = 'rgba(92, 70, 44, 0.78)';
  for (const rd of visible) {
    traceRoadOn(g, rd, 0);
    g.lineWidth = (rd.width || 56) + 16;
    g.stroke();
  }

  // PASS 3 + PASS 4: Unified Offscreen Road Core + `source-atop` Natural Texture & Flagstones!
  const canUseOffscreen = typeof document !== 'undefined';
  if (canUseOffscreen) {
    if (!_roadCoreChunkCanvas || _roadCoreChunkCanvas.width !== chunkSize || _roadCoreChunkCanvas.height !== chunkSize) {
      _roadCoreChunkCanvas = document.createElement('canvas');
      _roadCoreChunkCanvas.width = chunkSize;
      _roadCoreChunkCanvas.height = chunkSize;
    }
    const rc = _roadCoreChunkCanvas.getContext('2d');
    rc.clearRect(0, 0, chunkSize, chunkSize);
    rc.save();
    rc.lineCap = 'round';
    rc.lineJoin = 'round';

    // PASS 3: Draw ALL road cores cleanly into one continuous merged silhouette (ZERO cross-seams!)
    for (const rd of visible) {
      const w = rd.width || 56;
      traceRoadOn(rc, rd, 0);
      rc.strokeStyle = rd.kind === 'stone' ? '#b8a888' : rd.kind === 'trail' ? '#a58458' : '#b29264';
      rc.lineWidth = w;
      rc.stroke();
    }

    // PASS 4: Uniform natural grain, cobble pattern, sunlit crown & pebbles clipped via `source-atop`!
    rc.globalCompositeOperation = 'source-atop';

    if (roadPattern) {
      rc.save();
      rc.translate(-wx, -wy);
      rc.globalAlpha = 0.48;
      rc.fillStyle = roadPattern;
      rc.fillRect(wx, wy, chunkSize, chunkSize);
      rc.restore();
      rc.globalAlpha = 1;
    }

    // Warm sunlit center crown across ALL merged roads
    for (const rd of visible) {
      const w = rd.width || 56;
      traceRoadOn(rc, rd, 0);
      rc.strokeStyle = rd.kind === 'stone' ? 'rgba(232, 218, 182, 0.34)' : 'rgba(218, 194, 148, 0.28)';
      rc.lineWidth = Math.max(16, w * 0.48);
      rc.stroke();
    }

    // Subtle twin cart wheel-rut tracks & scattered fine pebbles / hub flagstones
    for (const rd of visible) {
      const w = rd.width || 56;
      const rutOff = Math.round(w * 0.22);
      rc.strokeStyle = 'rgba(104, 78, 48, 0.22)';
      rc.lineWidth = 4;
      traceRoadOn(rc, rd, rutOff);
      rc.stroke();
      traceRoadOn(rc, rd, -rutOff);
      rc.stroke();

      const pts = rd.points;
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const lx = p.x - wx, ly = p.y - wy;
        if (lx < -50 || lx > chunkSize + 50 || ly < -50 || ly > chunkSize + 50) continue;
        const nearHub = rd.kind === 'stone' || p.s < 900 || (rd.length - p.s) < 750;
        const h1 = deterministicWorldHash(Math.round(p.x / 12), Math.round(p.y / 12), 51, WORLD_SEED);
        const h2 = deterministicWorldHash(Math.round(p.x / 12), Math.round(p.y / 12), 53, WORLD_SEED);
        if (nearHub && i % 2 === 0) {
          rc.save();
          rc.translate(lx + (h1 - 0.5) * (w * 0.34), ly + (h2 - 0.5) * (w * 0.24));
          rc.rotate(p.angle + (h1 - 0.5) * 0.16);
          rc.fillStyle = h2 > 0.5 ? 'rgba(186, 178, 158, 0.50)' : 'rgba(166, 156, 136, 0.46)';
          rc.strokeStyle = 'rgba(92, 82, 66, 0.38)';
          rc.lineWidth = 1.1;
          rc.beginPath();
          rc.roundRect(-11, -7, 22, 14, 3);
          rc.fill();
          rc.stroke();
          rc.restore();
        } else if (h1 > 0.38) {
          rc.fillStyle = h2 > 0.5 ? 'rgba(122, 98, 68, 0.42)' : 'rgba(224, 206, 168, 0.44)';
          rc.beginPath();
          rc.ellipse(lx + (h1 - 0.5) * (w * 0.62), ly + (h2 - 0.5) * (w * 0.62), 3 + h1 * 2.4, 2 + h2 * 1.6, h1 * 3, 0, Math.PI * 2);
          rc.fill();
        }
      }
    }

    rc.restore();
    // Composite the unified seamless road surface cleanly onto the terrain chunk!
    g.drawImage(_roadCoreChunkCanvas, 0, 0);
  } else {
    // Headless Node fallback: still executes Pass 3 globally across ALL roads after Pass 1 & 2!
    for (const rd of visible) {
      traceRoadOn(g, rd, 0);
      g.strokeStyle = '#b29264';
      g.lineWidth = rd.width || 56;
      g.stroke();
    }
  }

  g.restore();
  return { passCount: 4, renderedRoads: visible.length };
}

/**
 * Draw a 5-Layer Hand-Crafted Organic Spline Road into an offscreen terrain chunk canvas!
 * Layer 1: Irregular grass/moss verge encroaching naturally on edges
 * Layer 2: Damp dark-earth shoulder with subtle uneven width modulation
 * Layer 3: Warm packed dirt road core + wheel ruts + fine gravel/sand pebbles
 * Layer 4: Weathered large flagstones near Cities & Crossroads fading to dirt trail in wilds
 * (Layer 5 roadside signposts/lanterns/flowers are Y-sorted in world space!)
 */
export function drawOrganicRoadInChunk(g, road, wx, wy, chunkSize, roadPattern = null) {
  if (!road || !road.points || road.points.length < 2) return;
  if (road.maxX < wx || road.minX > wx + chunkSize || road.maxY < wy || road.minY > wy + chunkSize) return;

  const pts = road.points;
  const w = road.width || 56;

  const traceRoad = (offsetPerp = 0) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i].x - pts[i].ty * offsetPerp - wx;
      const py = pts[i].y + pts[i].tx * offsetPerp - wy;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
  };

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // LAYER 1: Lush irregular grass/moss transition border encroaching softly onto both shoulders
  traceRoad(0);
  g.strokeStyle = 'rgba(44, 68, 30, 0.38)';
  g.lineWidth = w + 34;
  g.stroke();

  // LAYER 2: Darker damp earthen verge (broader uneven base earth)
  traceRoad(0);
  g.strokeStyle = 'rgba(92, 70, 44, 0.76)';
  g.lineWidth = w + 16;
  g.stroke();

  // LAYER 3: Richly textured packed earthen / weathered cobble core (NEVER a flat untextured strip!)
  if (roadPattern) {
    g.save();
    g.translate(-wx, -wy);
    g.strokeStyle = roadPattern;
    g.lineWidth = w;
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) g.moveTo(pts[i].x, pts[i].y);
      else g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke();
    g.restore();
    // Blend natural packed earth tint over cobbles on rural/trail roads so stone transitions smoothly into warm dirt!
    traceRoad(0);
    g.strokeStyle = road.kind === 'stone'
      ? 'rgba(206, 186, 144, 0.24)'
      : road.kind === 'trail'
        ? 'rgba(138, 108, 68, 0.62)'
        : 'rgba(166, 134, 90, 0.50)';
    g.lineWidth = w + 2;
    g.stroke();
    // Sunlit dusty center strip
    traceRoad(0);
    g.strokeStyle = road.kind === 'trail' ? 'rgba(196, 168, 122, 0.26)' : 'rgba(222, 202, 158, 0.24)';
    g.lineWidth = Math.max(16, w * 0.48);
    g.stroke();
  } else {
    traceRoad(0);
    g.strokeStyle = '#9c7c52';
    g.lineWidth = w;
    g.stroke();
  }

  // Organic scalloped grass & moss tongues biting naturally INTO the road edges (breaks straight ruler lines!)
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const lx = p.x - wx, ly = p.y - wy;
    if (lx < -80 || lx > chunkSize + 80 || ly < -80 || ly > chunkSize + 80) continue;
    for (const side of [-1, 1]) {
      const h = deterministicWorldHash(Math.round(p.x / 10), Math.round(p.y / 10), side > 0 ? 41 : 43, WORLD_SEED);
      const off = w * 0.47 + (h - 0.35) * 11;
      g.fillStyle = h > 0.45 ? 'rgba(72, 108, 48, 0.52)' : 'rgba(98, 82, 50, 0.44)';
      g.beginPath();
      g.ellipse(lx - p.ty * side * off, ly + p.tx * side * off, 10 + h * 8, 6 + h * 4.5, p.angle + (h - 0.5) * 0.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Twin cart wheel-rut tracks curving naturally along the road spline
  const rutOff = Math.round(w * 0.22);
  g.strokeStyle = 'rgba(104, 78, 48, 0.28)';
  g.lineWidth = 4.5;
  traceRoad(rutOff);
  g.stroke();
  traceRoad(-rutOff);
  g.stroke();

  // LAYER 4: Large weathered flagstones near City Gates/Crossroads + fine gravel pebbles along the trail
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const lx = p.x - wx, ly = p.y - wy;
    if (lx < -60 || lx > chunkSize + 60 || ly < -60 || ly > chunkSize + 60) continue;
    const nearHub = road.kind === 'stone' || p.s < 900 || (road.length - p.s) < 750;
    const h1 = deterministicWorldHash(Math.round(p.x / 12), Math.round(p.y / 12), 51, WORLD_SEED);
    const h2 = deterministicWorldHash(Math.round(p.x / 12), Math.round(p.y / 12), 53, WORLD_SEED);

    if (nearHub && i % 2 === 0) {
      // Hand-laid weathered stone paving slab aligned to road tangent
      g.save();
      g.translate(lx + (h1 - 0.5) * (w * 0.34), ly + (h2 - 0.5) * (w * 0.24));
      g.rotate(p.angle + (h1 - 0.5) * 0.16);
      g.fillStyle = h2 > 0.5 ? 'rgba(182, 174, 156, 0.55)' : 'rgba(162, 152, 134, 0.52)';
      g.strokeStyle = 'rgba(92, 82, 66, 0.45)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.roundRect(-11, -7, 22, 14, 3);
      g.fill();
      g.stroke();
      g.restore();
    } else if (h1 > 0.38) {
      // Scattered warm pebbles & sand flecks
      g.fillStyle = h2 > 0.5 ? 'rgba(122, 98, 68, 0.46)' : 'rgba(224, 206, 168, 0.48)';
      g.beginPath();
      g.ellipse(lx + (h1 - 0.5) * (w * 0.65), ly + (h2 - 0.5) * (w * 0.65), 3 + h1 * 2.5, 2 + h2 * 1.8, h1 * 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  g.restore();
}

/**
 * Draw a Handcrafted Wooden / Jade / Ice River Bridge aligned 100% with the road angle,
 * including stone/timber abutments, weathered planks with brightness variation,
 * animated underwater pilings + foam rings, rope-tied railings, and warm head lanterns!
 */
export function drawDetailedRiverBridge(ctx, br, now, lanternAlpha = 0) {
  if (!br) return;
  const hl = br.length * 0.5;
  const hw = br.deckWidth * 0.5;
  const isJade = br.kind === 'jade';
  const isIce = br.kind === 'ice';

  ctx.save();
  ctx.translate(br.x, br.y);
  ctx.rotate(br.angle);

  // 1. Submerged timber pilings + shimmering water reflections + lapping white foam rings!
  const pilingXs = [-hl * 0.58, -hl * 0.18, hl * 0.18, hl * 0.58];
  const wave = Math.sin(now * 2.8 + br.x * 0.01);
  for (let pi = 0; pi < pilingXs.length; pi++) {
    const px = pilingXs[pi];
    for (const side of [-1, 1]) {
      const py = side * (hw + 5);
      // Shimmering reflection streak below piling
      ctx.fillStyle = 'rgba(10, 26, 38, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px + wave * 1.8, py + side * 12, 8, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      // White foam ripple lapping around piling base
      ctx.strokeStyle = `rgba(235, 252, 255, ${(0.42 + 0.18 * Math.sin(now * 3.4 + pi)).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(px, py + side * 4, 10 + wave * 1.5, 6 + wave * 0.9, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Sturdy piling post
      ctx.fillStyle = isJade ? '#4f7f78' : isIce ? '#6fa8c9' : '#4a2f18';
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Soft drop shadow cast onto water surface
  ctx.fillStyle = 'rgba(0, 12, 22, 0.34)';
  ctx.beginPath();
  ctx.roundRect(-hl + 6, -hw + 9, br.length, br.deckWidth, 6);
  ctx.fill();

  // 3. Stone / Timber Abutments anchoring both bridge ends seamlessly into earthen road!
  for (const endSign of [-1, 1]) {
    const ax = endSign < 0 ? -hl - 10 : hl - 14;
    ctx.fillStyle = isJade ? '#6b9e96' : isIce ? '#9ccfe8' : '#7b6c5a';
    ctx.strokeStyle = '#3a2c20';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ax, -hw - 8, 24, br.deckWidth + 16, 5);
    ctx.fill();
    ctx.stroke();
    // Earthen approach ramp blending into the road
    ctx.fillStyle = 'rgba(164, 138, 100, 0.55)';
    ctx.fillRect(endSign < 0 ? -hl - 20 : hl + 4, -hw + 4, 16, br.deckWidth - 8);
  }

  // 4. Individual weathered wooden planks with organic tone variation & nail studs!
  const plankStep = 13;
  const plankCount = Math.floor(br.length / plankStep);
  for (let i = 0; i < plankCount; i++) {
    const px = -hl + i * plankStep;
    const pw = i === plankCount - 1 ? (hl - px) : plankStep;
    const tone = deterministicWorldHash(Math.round(br.x), i, 611, WORLD_SEED);
    if (isJade) {
      ctx.fillStyle = tone > 0.5 ? '#8fc9c2' : '#7cb8b0';
    } else if (isIce) {
      ctx.fillStyle = tone > 0.5 ? '#c6eafc' : '#b2ddf4';
    } else {
      const rCol = Math.round(154 + (tone - 0.5) * 28);
      const gCol = Math.round(110 + (tone - 0.5) * 22);
      const bCol = Math.round(68 + (tone - 0.5) * 16);
      ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
    }
    ctx.fillRect(px, -hw, pw - 0.8, br.deckWidth);
    // Plank seam line
    ctx.fillStyle = isJade ? 'rgba(42, 84, 78, 0.55)' : 'rgba(54, 32, 16, 0.58)';
    ctx.fillRect(px + pw - 1.4, -hw, 1.4, br.deckWidth);
    // Subtle wood grain & iron nail studs
    ctx.fillStyle = 'rgba(42, 24, 12, 0.45)';
    ctx.fillRect(px + 4, -hw + 8, 2.2, 2.2);
    ctx.fillRect(px + 4, hw - 10, 2.2, 2.2);
  }

  // Center wheel-wear highlight along bridge deck
  ctx.fillStyle = 'rgba(255, 242, 210, 0.14)';
  ctx.fillRect(-hl + 6, -hw * 0.46, br.length - 12, hw * 0.92);

  // 5. Rope-tied wooden railing beams & posts along both sides
  const railPostCount = Math.max(4, Math.floor(br.length / 46));
  for (const side of [-1, 1]) {
    const ry = side * (hw - 2);
    // Thick side beam
    ctx.fillStyle = isJade ? '#cceee9' : isIce ? '#e4f6ff' : '#734824';
    ctx.strokeStyle = '#3a2210';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-hl, ry - 4, br.length, 8);
    ctx.strokeRect(-hl, ry - 4, br.length, 8);

    // Rope sag between railing posts
    ctx.strokeStyle = isJade ? '#e0f7fa' : '#d2b48c';
    ctx.lineWidth = 2;
    for (let k = 0; k < railPostCount; k++) {
      const x1 = -hl + (k / railPostCount) * br.length;
      const x2 = -hl + ((k + 1) / railPostCount) * br.length;
      ctx.beginPath();
      ctx.moveTo(x1, ry);
      ctx.quadraticCurveTo((x1 + x2) * 0.5, ry + side * 4.5, x2, ry);
      ctx.stroke();
    }

    // Railing posts + end finials
    for (let k = 0; k <= railPostCount; k++) {
      const xk = -hl + (k / railPostCount) * br.length;
      const isEnd = k === 0 || k === railPostCount;
      const rad = isEnd ? 6.5 : 4.8;
      ctx.fillStyle = isJade ? '#4f857e' : isIce ? '#7ab8db' : '#573316';
      ctx.strokeStyle = '#29170a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(xk, ry, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (isEnd) {
        // Warm brass lantern cap on 4 corners of the bridge
        ctx.fillStyle = '#ffca28';
        ctx.beginPath();
        ctx.arc(xk, ry, 3, 0, Math.PI * 2);
        ctx.fill();
        if (lanternAlpha > 0.04) {
          const glow = ctx.createRadialGradient(xk, ry, 2, xk, ry, 42);
          glow.addColorStop(0, `rgba(255, 220, 120, ${(0.55 * lanternAlpha).toFixed(2)})`);
          glow.addColorStop(1, 'rgba(255, 160, 40, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(xk, ry, 42, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ctx.restore();
}
