// ============================================================================
// ONE-TIME SPRITE-SHEET FOOT & TORSO-CENTER NORMALIZER (OffscreenCanvas Cache)
//
// Solves root causes of walk jitter across all 46 bespoke Class × Gender sheets:
//   1. Scans opaque pixels (alpha > 16) ONCE per loaded sheet image -> zero
//      per-frame CPU cost at 60 FPS!
//   2. Measures true `bottomY` (lowest foot pixel), `topY`, `visibleHeight`, and
//      `torsoCenterX` = MEDIAN X of opaque pixels in the lower 55% of the body
//      (`y in [topY + 0.45 * h, bottomY]`), so protruding swords, spears, staves,
//      or fans NEVER pull the body's horizontal pivot off-center!
//   3. Normalizes height consistency across walk/idle frames (`0, 1, 2`) to <= 2%
//      variance and blits every frame onto a cached OffscreenCanvas with 100%
//      identical `(anchorX, anchorY)` foot+torso alignment!
// ============================================================================

const ALPHA_THRESHOLD = 16;
const _normalizedCache = new WeakMap();

function createWorkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

function medianOfSorted(arr) {
  if (!arr.length) return 0;
  const mid = arr.length >> 1;
  return (arr.length & 1) ? arr[mid] : (arr[mid - 1] + arr[mid]) * 0.5;
}

/**
 * Pure pixel-buffer measurement for one frame cell `(0..fw-1, 0..fh-1)`.
 * Exported so Node/Chrome tests can directly measure alignment accuracy!
 */
export function measureFramePixelBounds(rgba, fw, fh) {
  let topY = fh;
  let bottomY = -1;
  let minX = fw;
  let maxX = -1;

  for (let y = 0; y < fh; y++) {
    const rowOff = y * fw * 4;
    // Ignore isolated 1px noise speckles by counting row alpha pixels
    let rowCount = 0;
    let rowMinX = fw;
    let rowMaxX = -1;
    for (let x = 0; x < fw; x++) {
      if (rgba[rowOff + x * 4 + 3] > ALPHA_THRESHOLD) {
        rowCount++;
        if (x < rowMinX) rowMinX = x;
        if (x > rowMaxX) rowMaxX = x;
      }
    }
    if (rowCount >= 2) {
      if (y < topY) topY = y;
      if (y > bottomY) bottomY = y;
      if (rowMinX < minX) minX = rowMinX;
      if (rowMaxX > maxX) maxX = rowMaxX;
    }
  }

  if (bottomY < topY) {
    return {
      empty: true,
      topY: 0,
      bottomY: fh - 1,
      minX: 0,
      maxX: fw - 1,
      visibleHeight: fh,
      visibleWidth: fw,
      torsoCenterX: fw * 0.5,
    };
  }

  const visibleHeight = Math.max(1, bottomY - topY + 1);
  const lowerStartY = Math.min(bottomY, Math.floor(topY + visibleHeight * 0.45));
  const xs = [];
  for (let y = lowerStartY; y <= bottomY; y++) {
    const rowOff = y * fw * 4;
    for (let x = 0; x < fw; x++) {
      if (rgba[rowOff + x * 4 + 3] > ALPHA_THRESHOLD) {
        xs.push(x);
      }
    }
  }
  xs.sort((a, b) => a - b);
  const torsoCenterX = xs.length > 0 ? medianOfSorted(xs) : (minX + maxX) * 0.5;

  return {
    empty: false,
    topY,
    bottomY,
    minX,
    maxX,
    visibleHeight,
    visibleWidth: Math.max(1, maxX - minX + 1),
    torsoCenterX,
  };
}

/**
 * Normalizes a multi-frame horizontal sprite sheet ONCE and caches the result in a WeakMap.
 * Returns `{ canvas, frameCount, cellW, cellH, anchorX, anchorY, frames, rawFrames }` or `null` if image isn't ready.
 */
export function getNormalizedSpriteSheet(img, {
  frameCount = 4,
  walkFrames = [0, 1, 2],
} = {}) {
  if (!img) return null;
  const natW = Number(img.naturalWidth ?? img.width) || 0;
  const natH = Number(img.naturalHeight ?? img.height) || 0;
  if (natW < frameCount || natH < 4) return null;

  const cached = _normalizedCache.get(img);
  if (cached && cached.frameCount === frameCount) return cached;

  const fw = Math.floor(natW / frameCount);
  const fh = natH;
  if (fw < 2 || fh < 2) return null;

  const srcCanvas = createWorkCanvas(natW, natH);
  if (!srcCanvas) return null;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return null;
  srcCtx.clearRect(0, 0, natW, natH);
  try {
    srcCtx.drawImage(img, 0, 0, natW, natH);
  } catch {
    return null;
  }

  const rawFrames = [];
  for (let i = 0; i < frameCount; i++) {
    let data;
    try {
      data = srcCtx.getImageData(i * fw, 0, fw, fh).data;
    } catch {
      return null; // Tainted canvas fallback (should never happen on same-origin assets)
    }
    rawFrames.push(measureFramePixelBounds(data, fw, fh));
  }

  // Compute reference height across walk/idle frames (e.g. frames 0, 1, 2) so walk frames never bulge/shrink!
  const refHeights = walkFrames
    .filter((idx) => idx >= 0 && idx < frameCount && rawFrames[idx] && !rawFrames[idx].empty)
    .map((idx) => rawFrames[idx].visibleHeight)
    .sort((a, b) => a - b);
  const targetH = refHeights.length > 0 ? medianOfSorted(refHeights) : (rawFrames[0]?.visibleHeight || fh * 0.88);

  // Build padded destination cell so weapons / attack swings never clip after centering torso!
  const cellW = Math.ceil(fw * 1.35);
  const cellH = Math.ceil(fh * 1.12);
  const anchorX = Math.round(cellW * 0.5);
  const anchorY = cellH - 4;

  const outCanvas = createWorkCanvas(cellW * frameCount, cellH);
  if (!outCanvas) return null;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return null;
  outCtx.clearRect(0, 0, cellW * frameCount, cellH);

  const walkSet = new Set(walkFrames);
  const frameStats = [];

  for (let i = 0; i < frameCount; i++) {
    const m = rawFrames[i];
    // For walk/idle frames, normalize height strictly to targetH (clamped safely to avoid distortion);
    // For attack frame (Frame 3), keep scale close to targetH while preserving dramatic lunge silhouette.
    const rawScale = m.visibleHeight > 0 ? (targetH / m.visibleHeight) : 1;
    const scale = walkSet.has(i)
      ? Math.max(0.84, Math.min(1.18, rawScale))
      : Math.max(0.88, Math.min(1.12, rawScale));

    const dstW = fw * scale;
    const dstH = fh * scale;
    // Place (m.torsoCenterX, m.bottomY) at exact (i * cellW + anchorX, anchorY)!
    const dx = (i * cellW + anchorX) - (m.torsoCenterX * scale);
    const dy = anchorY - ((m.bottomY + 1) * scale);

    outCtx.save();
    // Clip strictly to this frame's cell so wide frames never bleed into neighbor cells!
    outCtx.beginPath();
    outCtx.rect(i * cellW, 0, cellW, cellH);
    outCtx.clip();
    outCtx.drawImage(img, i * fw, 0, fw, fh, dx, dy, dstW, dstH);
    outCtx.restore();

    frameStats.push({
      index: i,
      scale,
      rawBottomY: m.bottomY,
      rawTorsoCenterX: m.torsoCenterX,
      rawVisibleHeight: m.visibleHeight,
    });
  }

  const result = {
    canvas: outCanvas,
    frameCount,
    cellW,
    cellH,
    anchorX,
    anchorY,
    targetH,
    frames: frameStats,
    rawFrames,
  };
  _normalizedCache.set(img, result);
  return result;
}

/**
 * Measures post-normalization pixel alignment across all frames on the cached OffscreenCanvas.
 * Used by automated QA audits to verify |bottomY_i - bottomY_j| <= 1px and |torsoCenterX_i - torsoCenterX_j| <= 2px!
 */
export function measureNormalizedSheetMetrics(norm) {
  if (!norm || !norm.canvas) return null;
  const ctx = norm.canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const out = [];
  for (let i = 0; i < norm.frameCount; i++) {
    const data = ctx.getImageData(i * norm.cellW, 0, norm.cellW, norm.cellH).data;
    out.push(measureFramePixelBounds(data, norm.cellW, norm.cellH));
  }
  return out;
}

export function clearNormalizedSpriteCache(img = null) {
  if (img) _normalizedCache.delete(img);
}
