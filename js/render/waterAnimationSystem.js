// ============================================================================
// CONTINUOUS SEAMLESS WATERFALL & CURVED RIVER FLOW ANIMATION SYSTEM (v2.4.0)
//
// Zero stutter, zero loop-reset seams, 60 FPS mobile-safe with strict Viewport Culling:
//   1. Seamless vertically-tileable Waterfall offscreen textures (`tileH = 128`),
//      scrolled endlessly with dual phase-shifted layers:
//        - Base sheet @ 1.0x  (`offsetA = (nowSec * 110) % tileH`)
//        - Foam sheet @ 1.45x (`offsetB = (nowSec * 160) % tileH`, alpha 0.55)
//      clipped strictly to each tapered cliff cascade + multi-phase plunge foam,
//      rising mist particles, and expanding concentric ripples!
//   2. Arc-length parameterized River/Stream flow from upstream -> downstream:
//      Flow ribbons, specular sun glints & bankside rhythmic foam gliding smoothly
//      at `t = (baseT + nowSec * flowSpeed) % 1` along exact curved Spline bends!
// ============================================================================

export const WATERFALL_TILE_W = 64;
export const WATERFALL_TILE_H = 128;
export const WATERFALL_SPEED_A = 110; // px/sec (1.0x base sheet)
export const WATERFALL_SPEED_B = 160; // px/sec (~1.45x bright foam sheet)

let _wfBaseTile = null;
let _wfFoamTile = null;
const _riverCurveCache = new WeakMap();

/**
 * Pure deterministic scroll offset calculator (0 <= offset < tileH, never NaN, seamless wrap).
 */
export function computeWaterfallScrollOffsets(timeSec, tileH = WATERFALL_TILE_H) {
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const h = Math.max(16, Number(tileH) || WATERFALL_TILE_H);
  const rawA = (t * WATERFALL_SPEED_A) % h;
  const rawB = (t * WATERFALL_SPEED_B) % h;
  return {
    offsetA: rawA < 0 ? rawA + h : rawA,
    offsetB: rawB < 0 ? rawB + h : rawB,
    tileH: h,
  };
}

/**
 * Pure deterministic river flow parameter `t in [0, 1)` along upstream -> downstream spline.
 */
export function sampleRiverFlowPhase(baseT, timeSec, flowSpeed = 0.085) {
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const b = Number.isFinite(baseT) ? baseT : 0;
  const sp = Number.isFinite(flowSpeed) ? flowSpeed : 0.085;
  const raw = (b + t * sp) % 1;
  return raw < 0 ? raw + 1 : raw;
}

/**
 * Check if an axis-aligned bbox intersects the active camera viewport (strict culling).
 */
export function isBoxInViewport(minX, maxX, minY, maxY, vLeft, vRight, vTop, vBottom, pad = 120) {
  return !(maxX < vLeft - pad || minX > vRight + pad || maxY < vTop - pad || minY > vBottom + pad);
}

/**
 * Build two 100% seamlessly vertically-tileable offscreen canvases (`y=0` === `y=tileH`)
 * using periodic trigonometric harmonics so vertical scrolling NEVER shows a horizontal seam.
 */
function ensureWaterfallTiles() {
  if (_wfBaseTile && _wfFoamTile) return { base: _wfBaseTile, foam: _wfFoamTile };
  if (typeof document === 'undefined') return null;

  const W = WATERFALL_TILE_W;
  const H = WATERFALL_TILE_H;

  // 1) Base cascade sheet: translucent turquoise-blue vertical curtains & soft aqua streaks
  const base = document.createElement('canvas');
  base.width = W;
  base.height = H;
  const bg = base.getContext('2d');
  bg.fillStyle = 'rgba(44, 176, 208, 0.78)';
  bg.fillRect(0, 0, W, H);

  const streams = [
    { x: 8, w: 6, freq: 1, ph: 0.2, col: 'rgba(132, 232, 248, 0.65)' },
    { x: 18, w: 9, freq: 2, ph: 1.4, col: 'rgba(196, 248, 255, 0.68)' },
    { x: 31, w: 7, freq: 1, ph: 2.7, col: 'rgba(116, 224, 244, 0.62)' },
    { x: 42, w: 10, freq: 2, ph: 0.9, col: 'rgba(210, 250, 255, 0.72)' },
    { x: 54, w: 6, freq: 1, ph: 3.8, col: 'rgba(148, 236, 250, 0.58)' },
  ];
  for (const s of streams) {
    bg.fillStyle = s.col;
    for (let y = 0; y < H; y += 2) {
      const ang = (y / H) * Math.PI * 2 * s.freq + s.ph;
      const sway = Math.sin(ang) * 2.2;
      const wMod = s.w * (0.72 + 0.28 * Math.cos(ang * 2));
      bg.fillRect(s.x + sway - wMod * 0.5, y, wMod, 3);
    }
  }
  // Periodic soft vertical droplets (wrapped across y=0/H!)
  for (let i = 0; i < 18; i++) {
    const sx = ((i * 23 + 7) % (W - 8)) + 4;
    const sy = (i * 37) % H;
    const len = 14 + (i % 4) * 6;
    bg.fillStyle = 'rgba(232, 253, 255, 0.55)';
    bg.fillRect(sx, sy, 2.2, len);
    if (sy + len > H) {
      bg.fillRect(sx, 0, 2.2, (sy + len) - H);
    }
  }

  // 2) Fast bright foam sheet: sparkling white streaks & aerated spray ribbons (1.45x speed)
  const foam = document.createElement('canvas');
  foam.width = W;
  foam.height = H;
  const fg = foam.getContext('2d');
  for (let i = 0; i < 24; i++) {
    const fx = ((i * 19 + 5) % (W - 6)) + 3;
    const fy = (i * 29) % H;
    const fLen = 10 + (i % 5) * 7;
    const fW = 1.6 + (i % 3) * 1.1;
    fg.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(220, 252, 255, 0.80)';
    fg.fillRect(fx, fy, fW, fLen);
    if (fy + fLen > H) {
      fg.fillRect(fx, 0, fW, (fy + fLen) - H);
    }
  }
  // Periodic frothy foam clusters (wrapped cleanly across y=0/H)
  for (let i = 0; i < 12; i++) {
    const cx = ((i * 31 + 11) % (W - 10)) + 5;
    const cy = (i * 43) % H;
    const r = 3.2 + (i % 3) * 1.4;
    fg.fillStyle = 'rgba(255, 255, 255, 0.78)';
    fg.beginPath(); fg.arc(cx, cy, r, 0, Math.PI * 2); fg.fill();
    if (cy < r + 2) { fg.beginPath(); fg.arc(cx, cy + H, r, 0, Math.PI * 2); fg.fill(); }
    if (cy > H - r - 2) { fg.beginPath(); fg.arc(cx, cy - H, r, 0, Math.PI * 2); fg.fill(); }
  }

  _wfBaseTile = base;
  _wfFoamTile = foam;
  return { base, foam };
}

/**
 * Build and cache arc-length parameterized river curve data (upstream -> downstream).
 */
function getParameterizedRiver(riv) {
  let cached = _riverCurveCache.get(riv);
  if (cached) return cached;
  const rawPts = riv.sampledPts || riv.pts || [];
  if (rawPts.length < 2) return null;

  const pts = [];
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const x = rawPts[i][0];
    const y = rawPts[i][1];
    if (i > 0) {
      totalLen += Math.hypot(x - rawPts[i - 1][0], y - rawPts[i - 1][1]);
      cumLen.push(totalLen);
    }
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const segLen = Math.max(1e-5, Math.hypot(dx, dy));
    const tx = dx / segLen;
    const ty = dy / segLen;
    pts.push({ x, y, tx, ty, nx: -ty, ny: tx, angle: Math.atan2(ty, tx), s: totalLen });
  }
  cached = { pts, cumLen, totalLen: Math.max(1, totalLen) };
  _riverCurveCache.set(riv, cached);
  return cached;
}

/**
 * Evaluate exact position, tangent, and normal at normalized river distance `t in [0, 1]`.
 */
function evalRiverAtT(curve, t) {
  const targetS = Math.max(0, Math.min(1, t)) * curve.totalLen;
  const cum = curve.cumLen;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= targetS) lo = mid;
    else hi = mid;
  }
  const a = curve.pts[lo];
  const b = curve.pts[hi];
  const span = Math.max(1e-5, cum[hi] - cum[lo]);
  const u = (targetS - cum[lo]) / span;
  const x = a.x + (b.x - a.x) * u;
  const y = a.y + (b.y - a.y) * u;
  const tx = a.tx + (b.tx - a.tx) * u;
  const ty = a.ty + (b.ty - a.ty) * u;
  const tl = Math.max(1e-5, Math.hypot(tx, ty));
  const ux = tx / tl;
  const uy = ty / tl;
  return { x, y, tx: ux, ty: uy, nx: -uy, ny: ux, angle: Math.atan2(uy, ux) };
}

/**
 * Render a single continuous dual-layer scrolling waterfall curtain clipped cleanly to a tapered chute,
 * complete with billowing plunge foam, rising mist puffs, and concentric water ripples!
 */
export function drawContinuousWaterfall(ctx, wf, nowSec) {
  if (!wf) return;
  const tiles = ensureWaterfallTiles();
  const { offsetA, offsetB, tileH } = computeWaterfallScrollOffsets(nowSec, WATERFALL_TILE_H);

  // Support multi-chute waterfalls (e.g., Bản Giốc 3-tier broad limestone falls) or single mountain chute
  const chutes = Array.isArray(wf.chutes) && wf.chutes.length > 0
    ? wf.chutes
    : [{
      topX: wf.topX ?? wf.x,
      topY: wf.topY,
      botX: wf.x,
      botY: wf.y,
      topHalfW: (wf.width || 78) * 0.36,
      botHalfW: (wf.width || 78) * 0.56,
    }];

  ctx.save();

  // 1. Plunge pool base + concentric ripples expanding outward endlessly
  const poolX = wf.x;
  const poolY = wf.y + 8;
  const poolRx = wf.poolRx || 118;
  const poolRy = wf.poolRy || 68;
  const pGrad = ctx.createRadialGradient(poolX, poolY, 10, poolX, poolY, poolRx);
  pGrad.addColorStop(0, 'rgba(14, 96, 126, 0.88)');
  pGrad.addColorStop(0.55, 'rgba(34, 168, 198, 0.78)');
  pGrad.addColorStop(0.86, 'rgba(116, 232, 238, 0.45)');
  pGrad.addColorStop(1, 'rgba(116, 232, 238, 0)');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.ellipse(poolX, poolY, poolRx, poolRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3 phase-shifted concentric ripples rolling out across plunge pool (0 reset stutter!)
  for (let rIdx = 0; rIdx < 3; rIdx++) {
    const p = ((nowSec * 0.52 + rIdx / 3) % 1 + 1) % 1;
    const rx = poolRx * (0.28 + p * 0.70);
    const ry = poolRy * (0.28 + p * 0.70);
    const alpha = Math.sin(p * Math.PI) * 0.52;
    ctx.strokeStyle = `rgba(225, 252, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2.2 - p * 1.1;
    ctx.beginPath();
    ctx.ellipse(poolX, poolY + 4, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Render each chute with seamless dual-layer vertical scroll clipped strictly inside rock-cleft silhouette
  for (let ci = 0; ci < chutes.length; ci++) {
    const c = chutes[ci];
    const chuteH = Math.max(46, c.botY - c.topY + 8);
    const leftTop = c.topX - c.topHalfW;
    const rightTop = c.topX + c.topHalfW;
    const leftBot = c.botX - c.botHalfW;
    const rightBot = c.botX + c.botHalfW;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(leftTop, c.topY);
    ctx.quadraticCurveTo((leftTop + leftBot) * 0.5 - 4, (c.topY + c.botY) * 0.5, leftBot, c.botY + 6);
    ctx.quadraticCurveTo(c.botX, c.botY + 14, rightBot, c.botY + 6);
    ctx.quadraticCurveTo((rightTop + rightBot) * 0.5 + 4, (c.topY + c.botY) * 0.5, rightTop, c.topY);
    ctx.closePath();
    ctx.clip();

    const drawX = Math.min(leftTop, leftBot) - 4;
    const drawW = Math.max(rightTop, rightBot) - drawX + 8;

    if (tiles) {
      // Layer A: Base cascade texture scrolling continuously @ 1.0x speed
      const startYA = c.topY - tileH + offsetA;
      for (let y = startYA; y < c.botY + 18; y += tileH) {
        ctx.drawImage(tiles.base, drawX, y, drawW, tileH);
      }
      // Layer B: Bright sparkling foam sheet scrolling continuously @ 1.45x speed (alpha 0.55)
      ctx.globalAlpha = 0.55;
      const startYB = c.topY - tileH + ((offsetB + ci * 31) % tileH);
      for (let y = startYB; y < c.botY + 18; y += tileH) {
        ctx.drawImage(tiles.foam, drawX, y, drawW, tileH);
      }
      ctx.globalAlpha = 1;
    } else {
      // Headless fallback gradient
      const g = ctx.createLinearGradient(0, c.topY, 0, c.botY);
      g.addColorStop(0, '#88e8f8');
      g.addColorStop(1, '#e8fcff');
      ctx.fillStyle = g;
      ctx.fillRect(drawX, c.topY, drawW, chuteH);
    }

    // Crest lip whitewater sheen at top ledge where water pitches over cliff edge
    const crest = ctx.createLinearGradient(0, c.topY, 0, c.topY + 16);
    crest.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    crest.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = crest;
    ctx.fillRect(drawX, c.topY, drawW, 16);
    ctx.restore();

    // Billowing multi-phase plunge foam cushions at the foot of each chute
    const puffCount = Math.max(4, Math.round((c.botHalfW * 2) / 14));
    for (let pi = 0; pi < puffCount; pi++) {
      const frac = puffCount === 1 ? 0.5 : pi / (puffCount - 1);
      const px = leftBot + frac * (rightBot - leftBot);
      const phase = ((nowSec * 2.4 + pi * 0.37 + ci * 0.5) % 1 + 1) % 1;
      const rad = (7 + (pi % 3) * 2.5) * (0.72 + Math.sin(phase * Math.PI) * 0.45);
      const py = c.botY + 5 - Math.sin(phase * Math.PI) * 4;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 + Math.sin(phase * Math.PI) * 0.38).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, rad * 1.25, rad * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting cool mist particles rising softly from the plunge basin
    for (let mi = 0; mi < 5; mi++) {
      const mp = ((nowSec * 0.65 + mi * 0.2 + ci * 0.13) % 1 + 1) % 1;
      const mx = c.botX + Math.sin(nowSec * 1.4 + mi * 2.1 + ci) * (c.botHalfW * 1.15);
      const my = c.botY + 6 - mp * 34;
      const mr = 10 + mp * 14;
      const mAlpha = Math.sin(mp * Math.PI) * 0.30;
      const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
      mg.addColorStop(0, `rgba(240, 252, 255, ${mAlpha.toFixed(3)})`);
      mg.addColorStop(1, 'rgba(240, 252, 255, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draw continuous upstream -> downstream curved river flow ribbons, specular sunlight glints,
 * rhythmic shoreline foam along both banks, and gliding fish silhouettes (strict Viewport Culling!).
 */
export function drawContinuousRiverFlow(ctx, rivers, vLeft, vRight, vTop, vBottom, nowSec) {
  if (!Array.isArray(rivers) || rivers.length === 0) return;
  ctx.save();

  for (let ri = 0; ri < rivers.length; ri++) {
    const riv = rivers[ri];
    if (!isBoxInViewport(riv.minX, riv.maxX, riv.minY, riv.maxY, vLeft, vRight, vTop, vBottom, 130)) continue;
    const curve = getParameterizedRiver(riv);
    if (!curve) continue;

    const isIce = riv.kind === 'ice';
    const halfW = (riv.width || 110) * 0.5;
    // Scale normalized speed inversely with river length so world flow velocity stays natural (~95 px/s)
    const worldFlowPxPerSec = isIce ? 26 : 96;
    const flowSpeedT = worldFlowPxPerSec / curve.totalLen;

    // 1. Curved Flow Ribbons sliding seamlessly along 3 parallel lanes (center + left/right mid-channels)
    const ribbonCount = Math.max(10, Math.min(48, Math.round(curve.totalLen / 170)));
    const lanes = [-0.42, 0, 0.42];
    ctx.lineCap = 'round';
    for (let li = 0; li < lanes.length; li++) {
      const laneFrac = lanes[li];
      const laneSpeed = flowSpeedT * (li === 1 ? 1.15 : 0.88);
      for (let k = 0; k < ribbonCount; k++) {
        const baseT = (k + li * 0.33) / ribbonCount;
        const tHead = sampleRiverFlowPhase(baseT, nowSec, laneSpeed);
        const head = evalRiverAtT(curve, tHead);
        const ox = head.nx * (halfW * laneFrac);
        const oy = head.ny * (halfW * laneFrac);
        const hx = head.x + ox;
        const hy = head.y + oy;
        if (hx < vLeft - 90 || hx > vRight + 90 || hy < vTop - 90 || hy > vBottom + 90) continue;

        // Sample 3 closely spaced points backward along exact river curve so ribbons hug tight bends!
        const dtSeg = Math.min(0.012, 34 / curve.totalLen);
        const pMid = evalRiverAtT(curve, Math.max(0, tHead - dtSeg * 0.5));
        const pTail = evalRiverAtT(curve, Math.max(0, tHead - dtSeg));

        // Smooth fade-in at source (t < 0.04) and fade-out at mouth (t > 0.96) so loop wrap is 100% invisible!
        const edgeFade = Math.min(1, Math.min(tHead / 0.04, (1 - tHead) / 0.04));
        const alpha = (li === 1 ? 0.40 : 0.28) * edgeFade;
        ctx.strokeStyle = isIce
          ? `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`
          : `rgba(222, 250, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = li === 1 ? 2.8 : 2.0;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.quadraticCurveTo(pMid.x + pMid.nx * (halfW * laneFrac), pMid.y + pMid.ny * (halfW * laneFrac),
          pTail.x + pTail.nx * (halfW * laneFrac), pTail.y + pTail.ny * (halfW * laneFrac));
        ctx.stroke();
      }
    }

    // 2. Specular sunlight glints sparkling along the moving water surface
    const glintCount = Math.max(8, Math.min(36, Math.round(curve.totalLen / 220)));
    for (let gi = 0; gi < glintCount; gi++) {
      const tG = sampleRiverFlowPhase((gi * 0.6180339) % 1, nowSec, flowSpeedT * 0.72);
      const pt = evalRiverAtT(curve, tG);
      const lat = ((gi % 5) - 2) * 0.22 * halfW;
      const gx = pt.x + pt.nx * lat;
      const gy = pt.y + pt.ny * lat;
      if (gx < vLeft - 50 || gx > vRight + 50 || gy < vTop - 50 || gy > vBottom + 50) continue;
      const shimmer = 0.25 + 0.55 * Math.pow(Math.max(0, Math.sin(nowSec * 3.6 + gi * 2.3)), 2);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(pt.angle);
      ctx.fillStyle = `rgba(255, 255, 245, ${shimmer.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Rhythmic thin white shoreline foam pulsing gently along BOTH riverbanks!
    const bankCount = Math.max(10, Math.min(44, Math.round(curve.totalLen / 185)));
    for (let bi = 0; bi < bankCount; bi++) {
      const tB = (bi + 0.5) / bankCount;
      const pt = evalRiverAtT(curve, tB);
      if (pt.x < vLeft - 110 || pt.x > vRight + 110 || pt.y < vTop - 110 || pt.y > vBottom + 110) continue;
      for (const side of [-1, 1]) {
        const pulse = Math.sin(nowSec * 2.8 + bi * 1.3 + side * 1.6);
        const edgeOff = halfW * 0.90 + pulse * 2.5;
        const bx = pt.x + pt.nx * side * edgeOff;
        const by = pt.y + pt.ny * side * edgeOff;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(pt.angle);
        ctx.fillStyle = `rgba(236, 253, 255, ${(0.22 + (pulse + 1) * 0.14).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12 + pulse * 2.5, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. Gentle swimming fish gliding beneath clear water (non-ice rivers)
    if (!isIce) {
      const pts = curve.pts;
      for (let i = 2; i < pts.length - 2; i += 6) {
        const base = pts[i];
        if (base.x < vLeft - 80 || base.x > vRight + 80 || base.y < vTop - 80 || base.y > vBottom + 80) continue;
        const phase = nowSec * 0.95 + i * 1.7 + ri * 3.1;
        const fx = base.x + Math.sin(phase) * 16;
        const fy = base.y + Math.cos(phase * 0.7) * 12;
        const heading = Math.atan2(Math.cos(phase * 0.7) * 0.7 * 12, Math.cos(phase) * 16);
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(heading);
        ctx.fillStyle = 'rgba(12, 46, 62, 0.40)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.2, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-5.5, 0);
        ctx.lineTo(-10.5, -3 + Math.sin(nowSec * 9 + i) * 1.3);
        ctx.lineTo(-10.5, 3 + Math.sin(nowSec * 9 + i) * 1.3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

/**
 * Unified viewport-culled live water renderer called each frame for all rivers & waterfalls.
 */
export function renderContinuousWaterSystems(ctx, { rivers, waterfalls, mountainRanges }, vLeft, vRight, vTop, vBottom, nowSec) {
  drawContinuousRiverFlow(ctx, rivers, vLeft, vRight, vTop, vBottom, nowSec);

  if (Array.isArray(waterfalls)) {
    for (let i = 0; i < waterfalls.length; i++) {
      const wf = waterfalls[i];
      if (!isBoxInViewport(wf.x - 220, wf.x + 220, (wf.topY || wf.y) - 140, wf.y + 220, vLeft, vRight, vTop, vBottom, 80)) continue;
      drawContinuousWaterfall(ctx, wf, nowSec);
    }
  }

  // Soft atmospheric summit mist drifting around high real-world mountain ranges
  if (Array.isArray(mountainRanges)) {
    ctx.save();
    for (let i = 0; i < mountainRanges.length; i++) {
      const sp = mountainRanges[i];
      if (!isBoxInViewport(sp.cx - sp.rx, sp.cx + sp.rx, sp.cy - sp.ry, sp.cy + sp.ry, vLeft, vRight, vTop, vBottom, 80)) continue;
      for (let m = 0; m < 3; m++) {
        const mx = sp.cx + Math.sin(nowSec * 0.22 + m * 2.1 + i) * (sp.rx * 0.42);
        const my = sp.cy - 40 + (m - 1) * 44;
        const mg = ctx.createRadialGradient(mx, my, 12, mx, my, 150);
        mg.addColorStop(0, 'rgba(246, 250, 255, 0.22)');
        mg.addColorStop(1, 'rgba(246, 250, 255, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.ellipse(mx, my, 160, 44, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
