// ============================================================================
// 7-LAYER WORLD PARADISE ART ENGINE (`js/render/worldParadiseArtPass.js`)
//
// Delivers Studio Ghibli × Xianxia ink-wash visual depth at rock-solid 60 FPS:
//   Layer 1 — Organic Anti-Tiling Ground Blending (baked into 512×512 chunks)
//   Layer 2 — Animated 4-Band Ocean Surf, Specular Glints & Giant Drifting Cloud Shadows
//   Layer 3 — Ground Decals (Petals, Wildflowers, Shells) & Player Footprints / Water Ripples
//   Layer 4 — Soft Atmospheric Southeast Contact Shadows
//   Layer 5 — Y-Sorted World Scenery Props with Wind Sway & Smart Canopy Auto-Fade
//   Layer 6 — Ambient Lantern/Crystal Glows, Dappled Canopy Sunlight & Incense Smoke
//   Layer 7 — Pooled Biome Atmosphere Particles (Petals, Butterflies, Dandelions,
//             High Bird Shadows, Slanted Rain + Puddle Ripples, Sea Gulls, Dungeon Mist)
//             — Auto-scales particle budget by 0.6× on Mobile!
// ============================================================================

import { assets } from '../core/assetLoader.js';
import { REGIONS, getRegionAt, isPointInWater } from '../config/worldData.js';
import { getWorldClockInfo, getSyncedWeatherAt } from '../core/worldClock.js';
import { getWorldParadiseScenery, querySceneryIndex, buildDungeonFloorParadiseProps } from '../world/worldSceneryLayouts.js';

function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ============================================================================
// LAYER 1: ANTI-TILING ORGANIC GROUND ENHANCEMENT (BAKED IN 512×512 CHUNKS)
// ============================================================================
export function paintOrganicChunkGround(g, r, wx, wy, chunkSize) {
  const tileSz = 256;
  const tx0 = Math.floor(wx / tileSz);
  const ty0 = Math.floor(wy / tileSz);
  const tx1 = Math.ceil((wx + chunkSize) / tileSz);
  const ty1 = Math.ceil((wy + chunkSize) / tileSz);

  // Blend hand-painted organic meadow texture over Region 0 / 4 / 1 / 9 grasslands
  const meadowImg = assets.getImage('env_ground_meadow_rich');
  if (meadowImg && (r.id === 0 || r.id === 4 || r.id === 1 || r.id === 9)) {
    g.save();
    g.globalAlpha = r.id === 0 ? 0.72 : (r.id === 4 ? 0.56 : 0.34);
    for (let ty = ty0; ty < ty1; ty++) {
      for (let tx = tx0; tx < tx1; tx++) {
        const dx = tx * tileSz - wx;
        const dy = ty * tileSz - wy;
        const h = hash2(tx * 7 + r.id, ty * 13 + 3);
        g.save();
        g.translate(dx + tileSz * 0.5, dy + tileSz * 0.5);
        if (h > 0.5) g.scale(-1, 1);
        if ((Math.floor(h * 10) % 2) === 1) g.scale(1, -1);
        g.drawImage(meadowImg, -tileSz * 0.5, -tileSz * 0.5, tileSz, tileSz);
        g.restore();
      }
    }
    g.restore();
  }

  // Anti-tiling painterly color mottling (warm sunlit meadow patches & cool shaded hollows)
  g.save();
  const patchStep = 170;
  const px0 = Math.floor(wx / patchStep) * patchStep;
  const py0 = Math.floor(wy / patchStep) * patchStep;
  for (let py = py0; py <= wy + chunkSize + patchStep; py += patchStep) {
    for (let px = px0; px <= wx + chunkSize + patchStep; px += patchStep) {
      const h = hash2(px * 0.01 + r.id * 17, py * 0.01);
      const cx = px - wx + (h - 0.5) * 90;
      const cy = py - wy + (hash2(py, px) - 0.5) * 90;
      const rad = 75 + h * 78;
      if (r.id === 0 || r.id === 4) {
        g.fillStyle = h > 0.56
          ? 'rgba(182, 198, 102, 0.14)' // Warm sunlit golden-meadow patch
          : (h < 0.28 ? 'rgba(32, 66, 46, 0.13)' : 'rgba(92, 138, 76, 0.09)');
      } else if (r.id === 5) {
        g.fillStyle = h > 0.5 ? 'rgba(244, 212, 146, 0.14)' : 'rgba(148, 106, 54, 0.12)';
      } else if (r.id === 8) {
        g.fillStyle = h > 0.5 ? 'rgba(230, 248, 255, 0.16)' : 'rgba(72, 114, 152, 0.12)';
      } else {
        g.fillStyle = h > 0.55 ? 'rgba(255, 240, 200, 0.07)' : 'rgba(10, 18, 28, 0.12)';
      }
      g.beginPath();
      g.ellipse(cx, cy, rad, rad * 0.72, h * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

export function paintOrganicBeachRim(g, r, wx, wy, chunkSize, tracePoly) {
  const sandImg = assets.getImage('env_ground_beach_sand');
  if (!sandImg || r.id === 8 || r.id === 6) return;
  g.save();
  g.lineJoin = 'round';
  tracePoly(r.landPoly);
  const pat = g.createPattern(sandImg, 'repeat');
  if (pat) {
    g.strokeStyle = pat;
    g.lineWidth = 148;
    g.globalAlpha = 0.86;
    g.stroke();
  }
  g.restore();
}

export function paintOrganicCityFlagstone(g, r, wx, wy, cx0, cy0, cx1, cy1) {
  // Lot 1A — Thiên Thành (Region 0, 0..1600 × 0..1600): Render hand-painted 256×256 CHUNKED_MAP ground!
  if (r.id === 0) {
    const chunkSz = 256;
    const minTx = Math.max(0, Math.floor((wx + cx0) / chunkSz));
    const maxTx = Math.min(6, Math.floor((wx + cx1 - 1) / chunkSz));
    const minTy = Math.max(0, Math.floor((wy + cy0) / chunkSz));
    const maxTy = Math.min(6, Math.floor((wy + cy1 - 1) / chunkSz));
    let anyChunk = false;
    g.save();
    g.beginPath();
    g.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
    g.clip();
    // Base warm stone fill under chunks while streaming
    const fallbackFlag = assets.getImage('env_ground_city_flagstone');
    if (fallbackFlag) {
      const fSz = 192;
      for (let fy = Math.floor((wy + cy0) / fSz); fy < Math.ceil((wy + cy1) / fSz); fy++) {
        for (let fx = Math.floor((wx + cx0) / fSz); fx < Math.ceil((wx + cx1) / fSz); fx++) {
          g.drawImage(fallbackFlag, fx * fSz - wx, fy * fSz - wy, fSz, fSz);
        }
      }
    }
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const cImg = assets.getImage(`tt_chunk_${tx}_${ty}`);
        if (cImg) {
          anyChunk = true;
          const drawW = Math.min(chunkSz, 1600 - tx * chunkSz);
          const drawH = Math.min(chunkSz, 1600 - ty * chunkSz);
          g.drawImage(cImg, tx * chunkSz - wx, ty * chunkSz - wy, drawW, drawH);
        }
      }
    }
    g.restore();
    if (anyChunk || fallbackFlag) return true;
  }

  const flagImg = assets.getImage('env_ground_city_flagstone');
  if (!flagImg) return false;
  const tileSz = 192;
  g.save();
  g.beginPath();
  g.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
  g.clip();
  for (let ty = Math.floor((wy + cy0) / tileSz); ty < Math.ceil((wy + cy1) / tileSz); ty++) {
    for (let tx = Math.floor((wx + cx0) / tileSz); tx < Math.ceil((wx + cx1) / tileSz); tx++) {
      const h = hash2(tx * 11, ty * 19 + r.id);
      const dx = tx * tileSz - wx;
      const dy = ty * tileSz - wy;
      g.save();
      g.translate(dx + tileSz * 0.5, dy + tileSz * 0.5);
      if (h > 0.5) g.scale(-1, 1);
      g.drawImage(flagImg, -tileSz * 0.5, -tileSz * 0.5, tileSz, tileSz);
      g.restore();
    }
  }
  g.fillStyle = r.accent;
  g.globalAlpha = 0.22;
  g.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
  g.restore();
  return true;
}

// ============================================================================
// LAYER 2: ANIMATED COASTAL SURF FOAM, SEA GLINTS & DRIFTING CLOUD SHADOWS
// ============================================================================
export function drawCoastalSurfAndCloudShadows(ctx, vLeft, vRight, vTop, vBottom, now, isMobile = false) {
  // 2A. Animated Shoreline Surf Waves & Ocean Specular Glints
  for (let ri = 0; ri < (REGIONS || []).length; ri++) {
    const r = REGIONS[ri];
    if (r.x + r.w + 380 < vLeft || r.x - 380 > vRight || r.y + r.h + 380 < vTop || r.y - 380 > vBottom) continue;
    const poly = r.landPoly;
    if (!poly || poly.length < 4) continue;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const wavePulse = Math.sin(now * 2.1 + ri) * 8;
    const wavePulse2 = Math.sin(now * 2.1 + ri + 2.2) * 10;

    // Collect only segments intersecting viewport for O(visible) perf
    const visSegs = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (Math.max(a[0], b[0]) < vLeft - 240 || Math.min(a[0], b[0]) > vRight + 240 ||
          Math.max(a[1], b[1]) < vTop - 240 || Math.min(a[1], b[1]) > vBottom + 240) continue;
      visSegs.push([a, b, i]);
    }

    if (visSegs.length > 0) {
      // Rhythmic double white foam surf bands gently washing up and receding on the beach!
      for (let pass = 0; pass < 2; pass++) {
        const off = pass === 0 ? (18 + wavePulse) : (56 + wavePulse2);
        ctx.strokeStyle = pass === 0
          ? `rgba(242, 253, 255, ${(0.56 + 0.22 * Math.sin(now * 2.1)).toFixed(2)})`
          : `rgba(182, 244, 252, ${(0.34 + 0.16 * Math.cos(now * 1.9)).toFixed(2)})`;
        ctx.lineWidth = pass === 0 ? 5.5 : 3.2;
        ctx.beginPath();
        for (let s = 0; s < visSegs.length; s++) {
          const [a, b] = visSegs[s];
          const mx = (a[0] + b[0]) * 0.5;
          const my = (a[1] + b[1]) * 0.5;
          const dLen = Math.max(1, Math.hypot(mx - cx, my - cy));
          const ox = ((mx - cx) / dLen) * off;
          const oy = ((my - cy) / dLen) * off;
          ctx.moveTo(a[0] + ox, a[1] + oy);
          ctx.lineTo(b[0] + ox, b[1] + oy);
        }
        ctx.stroke();
      }

      // Sparkling sun glints dancing on the turquoise & deep ocean water!
      const glintCount = isMobile ? 14 : 26;
      for (let gIdx = 0; gIdx < glintCount; gIdx++) {
        const seg = visSegs[gIdx % visSegs.length];
        const [a, b, si] = seg;
        const h = hash2(si * 13 + gIdx, ri + 7);
        const gxBase = a[0] + (b[0] - a[0]) * h;
        const gyBase = a[1] + (b[1] - a[1]) * h;
        const dLen = Math.max(1, Math.hypot(gxBase - cx, gyBase - cy));
        const seaOut = 85 + hash2(gIdx, si) * 260;
        const gx = gxBase + ((gxBase - cx) / dLen) * seaOut;
        const gy = gyBase + ((gyBase - cy) / dLen) * seaOut;
        const twinkle = Math.max(0, Math.sin(now * 3.4 + gIdx * 1.9 + si));
        if (twinkle < 0.25) continue;
        ctx.fillStyle = `rgba(255, 252, 232, ${(twinkle * 0.65).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, 7 * twinkle, 2.0, -0.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2B. Giant Soft Drifting Cloud Shadows gliding gently NW -> SE across the world!
  ctx.save();
  const cloudSpacing = 980;
  const driftX = (now * 16) % cloudSpacing;
  const driftY = (now * 8) % cloudSpacing;
  const cX0 = Math.floor((vLeft - cloudSpacing) / cloudSpacing) * cloudSpacing;
  const cY0 = Math.floor((vTop - cloudSpacing) / cloudSpacing) * cloudSpacing;
  for (let cy = cY0; cy <= vBottom + cloudSpacing; cy += cloudSpacing) {
    for (let cx = cX0; cx <= vRight + cloudSpacing; cx += cloudSpacing) {
      const h = hash2(Math.round(cx / cloudSpacing), Math.round(cy / cloudSpacing));
      if (h < 0.36) continue;
      const sx = cx + driftX + (h - 0.5) * 260;
      const sy = cy + driftY + (hash2(cy, cx) - 0.5) * 220;
      const rx = 240 + h * 190;
      const ry = 115 + h * 85;
      if (sx + rx < vLeft || sx - rx > vRight || sy + ry < vTop || sy - ry > vBottom) continue;
      const grad = ctx.createRadialGradient(sx, sy, rx * 0.12, sx, sy, rx);
      grad.addColorStop(0, 'rgba(14, 28, 44, 0.085)');
      grad.addColorStop(0.65, 'rgba(14, 28, 44, 0.045)');
      grad.addColorStop(1, 'rgba(14, 28, 44, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ============================================================================
// LAYER 3: GROUND DECALS + POOLED PLAYER FOOTSTEP PUFFS & WATER RIPPLES
// ============================================================================
const _footPool = [];
const MAX_FOOT_FX = 28;
let _lastFootX = 0;
let _lastFootY = 0;
let _footAccum = 0;

export function drawGroundDecalsAndFootprints(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  // 3A. Ground-hugging paradise decals (petals, wildflowers, coastal shells/campfires)
  const bundle = getWorldParadiseScenery();
  const visDecals = querySceneryIndex(bundle.decalsIndex, vLeft, vRight, vTop, vBottom, 140);
  for (let i = 0; i < visDecals.length; i++) {
    const d = visDecals[i];
    if (d.x < vLeft - 120 || d.x > vRight + 120 || d.y < vTop - 120 || d.y > vBottom + 120) continue;
    const img = assets.getImage(d.sprite);
    if (!img) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    if (d.flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, -d.w * 0.5, -d.h * 0.5, d.w, d.h);
    ctx.restore();
    if (d.light) {
      const pulse = 0.88 + 0.12 * Math.sin(now * 5.2 + d.x);
      drawPointLightHalo(ctx, d.x, d.y + (d.light.yOff || 0), d.light.rad * pulse, d.light.col, d.light.baseAlpha * 0.85);
    }
  }

  // 3B. Player tactile footsteps (grass dust / beach sand puffs / shallow water ripples)
  const P = G && G.P;
  if (P && !P.khinhCongActive && !P.med) {
    const stepD = Math.hypot(P.x - _lastFootX, P.y - _lastFootY);
    if (stepD > 1 && stepD < 180) {
      _footAccum += stepD;
      if (_footAccum >= 38) {
        _footAccum = 0;
        const inW = !G.inHomestead && !G.inSect && !G.dungeon && isPointInWater(P.x, P.y, 6);
        if (_footPool.length >= MAX_FOOT_FX) _footPool.shift();
        _footPool.push({
          x: P.x + (Math.random() - 0.5) * 10,
          y: P.y + 18,
          born: now,
          dur: inW ? 0.85 : 0.55,
          kind: inW ? 'water' : 'grass',
        });
      }
    }
    _lastFootX = P.x;
    _lastFootY = P.y;
  }

  for (let i = _footPool.length - 1; i >= 0; i--) {
    const f = _footPool[i];
    const age = (now - f.born) / f.dur;
    if (age >= 1) { _footPool.splice(i, 1); continue; }
    if (f.x < vLeft - 40 || f.x > vRight + 40 || f.y < vTop - 40 || f.y > vBottom + 40) continue;
    ctx.save();
    if (f.kind === 'water') {
      ctx.strokeStyle = `rgba(215, 250, 255, ${(0.55 * (1 - age)).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, 7 + age * 22, 3.5 + age * 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(222, 206, 172, ${(0.34 * (1 - age)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y - age * 7, 3.5 + age * 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ============================================================================
// LAYER 4 & 6 HELPERS: SOFT SOUTHEAST CONTACT SHADOWS & AMBIENT POINT LIGHTS
// ============================================================================
export function drawSoftAtmosphericShadow(ctx, x, y, rx, ry, sunShiftX = 8, isNight = false) {
  if (rx <= 0 || ry <= 0) return;
  ctx.save();
  ctx.fillStyle = isNight ? 'rgba(10, 14, 28, 0.34)' : 'rgba(22, 34, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(x + sunShiftX * 0.65, y + 3, rx, ry, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawPointLightHalo(ctx, x, y, radius, hexColor, alpha) {
  if (alpha <= 0.015 || radius <= 4) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createRadialGradient(x, y, 2, x, y, radius);
  grad.addColorStop(0, hexToRgba(hexColor, alpha));
  grad.addColorStop(0.55, hexToRgba(hexColor, alpha * 0.42));
  grad.addColorStop(1, hexToRgba(hexColor, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function hexToRgba(hex, a) {
  const c = String(hex || '#ffd580').replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16) || 0xffd580;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

// ============================================================================
// LAYER 5: ENQUEUE PARADISE Y-SORTED WORLD PROPS (SWAY + CANOPY FADE + LIGHTS)
// ============================================================================
export function enqueueParadiseSceneryProps(ctx, G, renderQueue, lightQueue, vLeft, vRight, vTop, vBottom, now) {
  const bundle = getWorldParadiseScenery();
  const visProps = querySceneryIndex(bundle.propsIndex, vLeft, vRight, vTop, vBottom, 420);
  const P = G && G.P;
  const clockInfo = getWorldClockInfo(G?.worldClock);
  const lanternBoost = 0.55 + (clockInfo.lanternAlpha || 0) * 1.15;
  const sunShiftX = Math.max(4, Math.min(14, 7 + ((clockInfo.hour || 12) - 10) * 0.9));
  const isNight = (clockInfo.lanternAlpha || 0) > 0.35;

  for (let i = 0; i < visProps.length; i++) {
    const p = visProps[i];
    if (p.x < vLeft - 420 || p.x > vRight + 420 || p.y < vTop - 420 || p.y > vBottom + 420) continue;
    const baseY = p.y;
    const sortY = baseY + (p.ySortOffset || 0);
    const behind = Boolean(
      P && p.fadeCanopy &&
      P.y < sortY - 4 && P.y > baseY - p.h * 0.92 &&
      Math.abs(P.x - p.x) < p.w * 0.44
    );

    if (p.light) {
      lightQueue.push({
        x: p.x,
        y: baseY + (p.light.yOff || -45),
        rad: p.light.rad,
        col: p.light.col,
        alpha: Math.min(0.65, p.light.baseAlpha * lanternBoost),
        phase: p.x * 0.03,
      });
    }

    renderQueue.push({
      y: p.onWater ? baseY - 12000 : sortY, // Water islets/piers/waterfall pools stay cleanly below walking heroes!
      draw: () => {
        if (p.shadowRx > 0) {
          drawSoftAtmosphericShadow(ctx, p.x, baseY - 2, p.shadowRx, p.shadowRy, sunShiftX, isNight);
        }
        // Subtle sunlit dappled light spots under big trees during daytime
        if (p.fadeCanopy && !isNight) {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 242, 184, 0.11)';
          ctx.beginPath();
          ctx.ellipse(p.x - 16, baseY + 6, p.w * 0.14, 9, -0.2, 0, Math.PI * 2);
          ctx.ellipse(p.x + 22, baseY + 11, p.w * 0.11, 7, 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const sway = p.sway > 0 ? Math.sin(now * 1.7 + p.x * 0.013 + p.y * 0.009) * p.sway : 0;
        ctx.save();
        if (behind) ctx.globalAlpha = 0.65;
        assets.drawSwayingSprite(ctx, p.sprite, p.x, baseY + 4, p.w, p.h, p.flipX, sway);
        ctx.restore();

        // Live animated plunge-pool foam & rising mist for Bản Giốc Waterfall diorama
        if (p.waterfallFoam) {
          ctx.save();
          const poolY = baseY - p.h * 0.24;
          for (let k = 0; k < 4; k++) {
            const ph = (now * 0.9 + k * 0.25) % 1;
            const rx = 28 + ph * 64;
            const ry = 10 + ph * 22;
            ctx.strokeStyle = `rgba(225, 252, 255, ${(0.52 * (1 - ph)).toFixed(2)})`;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.ellipse(p.x - 18 + (k % 2) * 38, poolY + (k % 2) * 14, rx, ry, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          // Soft translucent waterfall mist puff
          const mistPulse = 0.22 + 0.08 * Math.sin(now * 2.1);
          const mg = ctx.createRadialGradient(p.x, poolY - 18, 12, p.x, poolY - 18, 118);
          mg.addColorStop(0, `rgba(235, 252, 255, ${mistPulse.toFixed(2)})`);
          mg.addColorStop(1, 'rgba(235, 252, 255, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.ellipse(p.x, poolY - 18, 118, 52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Falling petals / autumn leaves under hero blossom/ginkgo/maple trees
        if (p.petalDrop || p.goldenLeafDrop || p.crimsonLeafDrop) {
          const col = p.petalDrop ? 'rgba(255, 182, 208, 0.82)'
            : (p.goldenLeafDrop ? 'rgba(248, 206, 72, 0.80)' : 'rgba(226, 78, 52, 0.78)');
          ctx.save();
          ctx.fillStyle = col;
          for (let k = 0; k < 4; k++) {
            const ph = ((now * 0.28 + k * 0.25 + (p.x % 97) * 0.01) % 1);
            const px = p.x + Math.sin(now * 1.6 + k * 2.1 + p.x) * (p.w * 0.34);
            const py = (baseY - p.h * 0.72) + ph * (p.h * 0.76);
            ctx.beginPath();
            ctx.ellipse(px, py, 3.4, 2.0, ph * 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Rising gentle white incense smoke from Bronze Incense Burners
        if (p.incenseSmoke) {
          ctx.save();
          for (let k = 0; k < 4; k++) {
            const ph = ((now * 0.32 + k * 0.25) % 1);
            const sx = p.x + Math.sin(now * 1.5 + k * 1.7) * (6 + ph * 14);
            const sy = (baseY - p.h * 0.76) - ph * 54;
            ctx.fillStyle = `rgba(242, 240, 234, ${(0.34 * (1 - ph)).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sx, sy, 5 + ph * 11, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      },
    });
  }
}

// ============================================================================
// LAYER 6: AMBIENT LIGHT PASS (CALLED RIGHT AFTER Y-SORTED ENTITIES)
// ============================================================================
export function drawQueuedAmbientLights(ctx, lightQueue, now) {
  if (!lightQueue || lightQueue.length === 0) return;
  for (let i = 0; i < lightQueue.length; i++) {
    const l = lightQueue[i];
    const pulse = 0.90 + 0.10 * Math.sin(now * 3.6 + (l.phase || 0));
    drawPointLightHalo(ctx, l.x, l.y, l.rad * pulse, l.col, l.alpha);
  }
}

// ============================================================================
// DUNGEON MYSTICAL ART OVERLAY (ZERO EDITS TO `dungeonEngine.js`!)
// ============================================================================
export function renderDungeonParadiseArtOverlay(ctx, G, now, vLeft, vRight, vTop, vBottom) {
  const dg = G && G.dungeon;
  if (!dg) return;
  const { props, floorRunes } = buildDungeonFloorParadiseProps(dg);

  // 1. Floor carved glowing rune medallions (drawn softly blended onto room floor)
  const runeImg = assets.getImage('env_ground_dungeon_rune');
  if (runeImg && floorRunes.length) {
    ctx.save();
    for (let i = 0; i < floorRunes.length; i++) {
      const fr = floorRunes[i];
      if (fr.x + fr.size < vLeft || fr.x - fr.size > vRight || fr.y + fr.size < vTop || fr.y - fr.size > vBottom) continue;
      ctx.globalAlpha = fr.isBoss ? 0.34 : 0.22;
      ctx.drawImage(runeImg, fr.x - fr.size * 0.5, fr.y - fr.size * 0.5, fr.size, fr.size);
    }
    ctx.restore();
  }

  // 2. Room-corner ruin pillars, glowing guide crystals & ancient sword in stone
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.x < vLeft - 160 || p.x > vRight + 160 || p.y < vTop - 160 || p.y > vBottom + 160) continue;
    drawSoftAtmosphericShadow(ctx, p.x, p.y - 2, p.shadowRx, p.shadowRy, 6, true);
    const img = assets.getImage(p.sprite);
    if (img) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -p.w * 0.5, -p.h, p.w, p.h);
      ctx.restore();
    }
    if (p.light) {
      const pulse = 0.86 + 0.14 * Math.sin(now * 2.8 + i * 1.3);
      drawPointLightHalo(ctx, p.x, p.y + (p.light.yOff || -44), p.light.rad * pulse, p.light.col, p.light.baseAlpha);
    }
  }
}

// ============================================================================
// LAYER 7: POOLED BIOME ATMOSPHERE PARTICLES (SCREEN-SPACE ZERO-ALLOC)
// ============================================================================
const ATMO_COUNT = 54;
const _atmoSeeds = Array.from({ length: ATMO_COUNT }, (_, i) => ({
  u: hash2(i * 17, 3),
  v: hash2(i * 31, 9),
  spd: 0.55 + hash2(i * 43, 19) * 0.9,
  sz: 0.75 + hash2(i * 59, 29) * 0.65,
  ph: hash2(i * 71, 41) * Math.PI * 2,
}));

export function drawBiomeAtmosphereParticles(ctx, G, VW, VH, now, isMobile = false) {
  if (!G || !G.P) return;
  const count = isMobile ? Math.floor(ATMO_COUNT * 0.58) : ATMO_COUNT;
  const P = G.P;

  // Determine active biome atmosphere preset
  let preset = 'meadow';
  if (G.dungeon) {
    preset = 'dungeon';
  } else if (G.inHomestead || G.inSect) {
    preset = 'sanctuary';
  } else {
    const reg = getRegionAt(P.x, P.y);
    const rId = reg ? reg.id : 0;
    const inThienThanh = rId === 0 && P.x <= 1650 && P.y <= 1350;
    if (inThienThanh || rId === 4 || rId === 9) preset = 'blossom';
    else if (rId === 6) preset = 'ember';
    else if (rId === 8) preset = 'snow';
    else if (rId === 1 || rId === 7) preset = 'firefly_mist';
    else {
      // Check if near ocean shoreline
      const nearSea = reg && reg.landPoly && reg.landPoly.some((pt) => Math.hypot(pt[0] - P.x, pt[1] - P.y) < 520);
      preset = nearSea ? 'coastal' : 'meadow';
    }
  }

  const weather = !G.dungeon ? getSyncedWeatherAt(getRegionAt(P.x, P.y)?.id || 0) : null;
  const isRaining = weather && (weather.id === 'rain' || weather.id === 'storm');

  ctx.save();
  for (let i = 0; i < count; i++) {
    const s = _atmoSeeds[i];

    if (preset === 'blossom' || preset === 'sanctuary') {
      // Floating pink peach petals & warm sunlit gold motes
      const px = ((s.u * VW + now * (24 * s.spd) + Math.sin(now * 1.4 + s.ph) * 28) % (VW + 40)) - 20;
      const py = ((s.v * VH + now * (18 * s.spd)) % (VH + 40)) - 20;
      if (i % 3 === 0) {
        ctx.fillStyle = `rgba(255, 232, 150, ${(0.35 + 0.25 * Math.sin(now * 3 + s.ph)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.0 * s.sz, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255, 186, 212, 0.78)';
        ctx.beginPath();
        ctx.ellipse(px, py, 4.2 * s.sz, 2.2 * s.sz, now * 1.5 + s.ph, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === 'meadow') {
      // Dandelion fluff + fluttering white/yellow butterflies + occasional high bird shadows
      const px = ((s.u * VW + now * (20 * s.spd) + Math.sin(now * 1.1 + s.ph) * 32) % (VW + 40)) - 20;
      const py = ((s.v * VH + Math.cos(now * 0.9 + s.ph) * 22) % (VH + 40) + VH + 40) % (VH + 40) - 20;
      if (i < 6) {
        // Delicate fluttering butterfly
        const wing = 2.5 + Math.abs(Math.sin(now * 11 + s.ph)) * 3.8;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 248, 214, 0.85)' : 'rgba(255, 224, 118, 0.82)';
        ctx.beginPath();
        ctx.ellipse(px - wing * 0.5, py, wing * 0.65, 2.2, -0.3, 0, Math.PI * 2);
        ctx.ellipse(px + wing * 0.5, py, wing * 0.65, 2.2, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Sunlit dandelion fluff
        ctx.fillStyle = 'rgba(255, 252, 236, 0.62)';
        ctx.beginPath();
        ctx.arc(px, py, 1.8 * s.sz, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === 'coastal') {
      // Sea spray sparkles + distant gliding sea gulls
      const px = ((s.u * VW + now * (30 * s.spd)) % (VW + 60)) - 30;
      const py = ((s.v * VH + Math.sin(now * 1.3 + s.ph) * 18) % (VH + 40) + VH + 40) % (VH + 40) - 20;
      if (i < 4) {
        // Gliding coastal gull silhouette
        const flap = Math.sin(now * 5.2 + s.ph) * 4;
        ctx.strokeStyle = 'rgba(240, 248, 255, 0.52)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px - 10, py + flap);
        ctx.quadraticCurveTo(px - 4, py - 4, px, py);
        ctx.quadraticCurveTo(px + 4, py - 4, px + 10, py + flap);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(225, 250, 255, ${(0.28 + 0.25 * Math.sin(now * 3.2 + s.ph)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 * s.sz, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === 'dungeon') {
      // Abyssal low-edge mist + floating aquamarine & violet spirit wisps
      const px = ((s.u * VW + Math.sin(now * 0.6 + s.ph) * 42) % VW + VW) % VW;
      const py = ((s.v * VH - now * (12 * s.spd)) % VH + VH) % VH;
      if (i < 8) {
        // Soft drifting abyssal floor mist near viewport bottom/edges
        const mx = ((s.u * VW + now * 14 * s.spd) % (VW + 360)) - 180;
        const my = VH - 60 - (i % 3) * 42;
        const mg = ctx.createRadialGradient(mx, my, 12, mx, my, 150);
        mg.addColorStop(0, 'rgba(92, 154, 210, 0.085)');
        mg.addColorStop(1, 'rgba(92, 154, 210, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.ellipse(mx, my, 150, 48, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const pulse = 0.42 + 0.35 * Math.sin(now * 3.2 + s.ph);
        ctx.fillStyle = i % 2 === 0
          ? `rgba(110, 236, 255, ${pulse.toFixed(2)})`
          : `rgba(186, 148, 255, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.2 * s.sz, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (preset === 'ember') {
      const px = ((s.u * VW + Math.sin(now * 1.4 + s.ph) * 26) % VW + VW) % VW;
      const py = ((s.v * VH - now * (28 * s.spd)) % VH + VH) % VH;
      ctx.fillStyle = 'rgba(255, 142, 64, 0.72)';
      ctx.beginPath();
      ctx.arc(px, py, 2.0 * s.sz, 0, Math.PI * 2);
      ctx.fill();
    } else if (preset === 'snow') {
      const px = ((s.u * VW + now * 14 * s.spd + Math.sin(now + s.ph) * 18) % VW + VW) % VW;
      const py = ((s.v * VH + now * 32 * s.spd) % VH);
      ctx.fillStyle = 'rgba(242, 250, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(px, py, 2.2 * s.sz, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Firefly mist (Forest / Abyss)
      const px = ((s.u * VW + Math.sin(now * 0.9 + s.ph) * 35) % VW + VW) % VW;
      const py = ((s.v * VH + Math.cos(now * 0.8 + s.ph) * 25) % VH + VH) % VH;
      const glow = 0.32 + 0.45 * Math.sin(now * 3.5 + s.ph);
      ctx.fillStyle = `rgba(182, 255, 142, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, 2.4 * s.sz, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Occasional gliding high bird shadow across Meadow / Blossom skies
  if ((preset === 'meadow' || preset === 'blossom') && !isRaining) {
    const cycle = (now * 0.065) % 1;
    if (cycle < 0.45) {
      const t = cycle / 0.45;
      const bx = -80 + t * (VW + 160);
      const by = VH * 0.28 + Math.sin(t * 4) * 38;
      ctx.fillStyle = 'rgba(18, 30, 38, 0.14)';
      for (let b = 0; b < 3; b++) {
        const ox = bx - b * 28;
        const oy = by + (b === 1 ? -16 : b === 2 ? 14 : 0);
        const wing = 8 + Math.sin(now * 7 + b) * 3;
        ctx.beginPath();
        ctx.moveTo(ox - wing, oy - 3);
        ctx.quadraticCurveTo(ox, oy + 4, ox + wing, oy - 3);
        ctx.quadraticCurveTo(ox, oy - 1, ox - wing, oy - 3);
        ctx.fill();
      }
    }
  }

  // Slanted rain ripples on ground when raining!
  if (isRaining) {
    const ripCount = isMobile ? 7 : 14;
    for (let r = 0; r < ripCount; r++) {
      const s = _atmoSeeds[r];
      const phase = ((now * 1.6 + s.ph) % 1);
      const rx = s.u * VW;
      const ry = s.v * VH;
      ctx.strokeStyle = `rgba(215, 240, 255, ${(0.32 * (1 - phase)).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 3 + phase * 14, 1.5 + phase * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

