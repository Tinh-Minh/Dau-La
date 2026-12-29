// Circle vs Rectangle, Organic Water Contour, and Circle vs Circle collision resolution (smooth wall sliding)

export function resolveCircleRect(ent, r, rect) {
  if (rect.waterRef) {
    const w = rect.waterRef;
    const dx = ent.x - w.cx;
    const dy = ent.y - w.cy;
    const maxBoundX = w.rx * 1.35 + r + 16;
    const maxBoundY = w.ry * 1.35 + r + 16;
    if (Math.abs(dx) > maxBoundX || Math.abs(dy) > maxBoundY) return false;
    const a = Math.atan2(dy, dx);
    const wobble =
      1 +
      0.13 * Math.sin(a * 2 + w.seed) +
      0.09 * Math.cos(a * 3 - w.seed * 1.7) +
      0.05 * Math.sin(a * 5 + w.seed * 0.8);
    const ex = w.rx * wobble + r + 10;
    const ey = w.ry * wobble + r + 10;
    const norm = (dx * dx) / (ex * ex) + (dy * dy) / (ey * ey);
    if (norm >= 1) return false;
    const dist = Math.sqrt(norm) || 0.001;
    ent.x = w.cx + (dx / dist);
    ent.y = w.cy + (dy / dist);
    return true;
  }

  const closestX = Math.max(rect.x, Math.min(ent.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(ent.y, rect.y + rect.h));
  const dx = ent.x - closestX;
  const dy = ent.y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) return false;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    ent.x += (dx / dist) * push;
    ent.y += (dy / dist) * push;
  } else {
    const left = ent.x - rect.x;
    const right = rect.x + rect.w - ent.x;
    const top = ent.y - rect.y;
    const bottom = rect.y + rect.h - ent.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) ent.x = rect.x - r;
    else if (m === right) ent.x = rect.x + rect.w + r;
    else if (m === top) ent.y = rect.y - r;
    else ent.y = rect.y + rect.h + r;
  }
  return true;
}

export function resolveCircleCircle(ent, r, ox, oy, orad) {
  const dx = ent.x - ox;
  const dy = ent.y - oy;
  const minD = r + orad;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minD * minD || distSq < 0.0001) return false;
  const dist = Math.sqrt(distSq);
  const push = minD - dist;
  ent.x += (dx / dist) * push;
  ent.y += (dy / dist) * push;
  return true;
}

export function pointInRect(x, y, r, rect) {
  const cx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const cy = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < r * r;
}

export function resolveEntityCollisions(ent, r, mapW, mapH, rects, props) {
  ent.x = Math.max(r + 2, Math.min(mapW - r - 2, ent.x));
  ent.y = Math.max(r + 2, Math.min(mapH - r - 2, ent.y));
  for (let i = 0; i < rects.length; i++) {
    const rc = rects[i];
    if (!rc || rc.hidden || rc.solid === false) continue;
    resolveCircleRect(ent, r, rc);
  }
  if (props) {
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p || p.hidden || p.solid === false || !(p.r > 0)) continue;
      if (Math.abs(ent.x - p.x) > r + p.r + 4 || Math.abs(ent.y - p.y) > r + p.r + 4) continue;
      resolveCircleCircle(ent, r, p.x, p.y, p.r * 0.72);
    }
  }
}
