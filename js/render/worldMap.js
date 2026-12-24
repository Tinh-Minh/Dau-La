import { WW, WH } from '../config/constants.js';
import { REGIONS, BRIDGES, SEA_ISLETS, SEA_LANE_PATHS, WATERS, RIVERS, RIVER_BRIDGES, SUB_BIOMES, PORTALS } from '../config/worldData.js';
import { isPortalClosed, getPortalCoords, getPortalRemainingSec } from '../systems/portalManager.js';
import { getRegionMonsterCamps } from '../systems/monsterCamps.js';
import {
  CELESTIAL_W, CELESTIAL_H, CELESTIAL_ISLANDS, CELESTIAL_BRIDGES,
  CELESTIAL_VEIN, CELESTIAL_RETURN_PORTAL, CELESTIAL_PALACE, CELESTIAL_DEITIES,
} from '../systems/celestialRealm.js';
import { getQuestObjective } from '../systems/story.js';
import { teleportToRegion } from '../systems/teleport.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab } from '../core/uiManager.js';
import { SECT_W, SECT_H, SECT_LOCS, SECT_STREAM_POINTS, SECT_POND, SECT_BRIDGES, HOMESTEAD_W, HOMESTEAD_H, HS_LOCS } from './privateMaps.js';
import { enterSectMap, exitSectMap } from '../systems/sectSystem.js';
import { getAllOpenWorldSects, isSectShieldActive, getSectBounds } from '../systems/openWorldSect.js';
import { enterHomestead, exitHomestead } from '../systems/homestead.js';

function drawLabelPill(ctx, text, cx, cy, bg = 'rgba(8, 12, 24, 0.82)', fg = '#ffffff', font = '700 13px system-ui, sans-serif', maxW = 178) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metrics = ctx.measureText(text);
  const w = Math.min(maxW, Math.ceil(metrics.width) + 14);
  const h = 20;
  const rx = cx - w / 2;
  const ry = cy - h / 2;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(text, cx, cy + 0.5, maxW - 8);
  ctx.restore();
}

function drawContinentMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width;
  const H = wcv.height;
  const pad = 16;
  const mapW = W - pad * 2;
  const mapH = H - pad * 2;
  const sx = mapW / WW;
  const sy = mapH / WH;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  // Vast Real-Scale Great Ocean backdrop with subtle nautical cartography lines (NO rectangular grid!)
  const seaGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, 40, W * 0.5, H * 0.5, W * 0.68);
  seaGrad.addColorStop(0, '#0f5584');
  seaGrad.addColorStop(0.55, '#0b3f69');
  seaGrad.addColorStop(1, '#072a49');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle nautical rhumb lines & ocean latitude waves
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 214, 240, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 52; y < H; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // Faint Khinh Công Stepping-Stone Sea-Lane Guides across the Great Ocean
  ctx.strokeStyle = 'rgba(148, 232, 248, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 5]);
  for (const lane of (SEA_LANE_PATHS || [])) {
    if (!lane.points || lane.points.length < 2) continue;
    ctx.beginPath();
    lane.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  const streamedSet = new Set((G.getStreamStats && G.getStreamStats().loadedRegions) || []);

  // 10 Unique Organic Continents surrounded by turquoise shallows & golden sandy beaches
  for (const r of REGIONS) {
    const rx = tx(r.x);
    const ry = ty(r.y);
    const rw = r.w * sx;
    const rh = r.h * sy;

    const grad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    grad.addColorStop(0, r.bg);
    grad.addColorStop(1, '#121824');

    if (Array.isArray(r.landPoly) && r.landPoly.length >= 3) {
      ctx.save();
      ctx.beginPath();
      r.landPoly.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(54, 198, 224, 0.48)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#ecd495';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);
    }

    // Subtle procedural mountain peaks centered near continent interior heartland
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    const lcx = tx(r.safeCenterX || (r.x + r.w * 0.5));
    const lcy = ty(r.safeCenterY || (r.y + r.h * 0.5));
    for (let m = -1; m <= 1; m++) {
      const mx = lcx + m * 18;
      const my = lcy + (m === 0 ? -8 : 6);
      ctx.beginPath();
      ctx.moveTo(mx - 11, my + 7);
      ctx.lineTo(mx, my - 8);
      ctx.lineTo(mx + 11, my + 7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const isStreamed = streamedSet.has(r.id);
    if (isStreamed && Array.isArray(r.landPoly)) {
      ctx.save();
      ctx.beginPath();
      r.landPoly.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
      ctx.closePath();
      ctx.strokeStyle = 'rgba(105, 240, 174, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // City badge inside dry interior heartland
    const c = r.cityRect;
    const unlocked = (G.unlockedCities || [0]).includes(r.id);
    const cx = tx(c.x);
    const cy = ty(c.y);
    const cw = Math.max(8, c.w * sx);
    const ch = Math.max(8, c.h * sy);

    ctx.fillStyle = unlocked ? 'rgba(77, 208, 225, 0.58)' : 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.strokeStyle = unlocked ? '#4dd0e1' : '#e5d4a0';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(cx, cy, cw, ch);
  }

  // Stepping-Stone Transfer Islets & Coastal Reefs across the Great Ocean
  for (const isl of (SEA_ISLETS || [])) {
    ctx.fillStyle = isl.isSteppingStone ? '#f2dc9b' : '#d8c48a';
    ctx.strokeStyle = isl.isSteppingStone ? 'rgba(92, 224, 242, 0.72)' : 'rgba(72, 206, 228, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(tx(isl.cx), ty(isl.cy), Math.max(2.1, isl.rx * sx), Math.max(2.1, isl.ry * sy), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Sub-Biomes organic patches inside continents (Flower Hills, Dark Forests, Swamps, Oases, Sanctuaries)
  for (const sb of (SUB_BIOMES || [])) {
    ctx.save();
    ctx.fillStyle = sb.mapTint || 'rgba(255,255,255,0.12)';
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.ellipse(tx(sb.cx), ty(sb.cy), Math.max(4, sb.rx * sx), Math.max(4, sb.ry * sy), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Inland Freshwater Rivers & Walkable Bridges
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const riv of (RIVERS || [])) {
    if (!riv.pts || riv.pts.length < 2) continue;
    ctx.strokeStyle = riv.color || '#28a6c7';
    ctx.lineWidth = Math.max(1.8, riv.width * sx * 1.4);
    ctx.beginPath();
    riv.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(tx(pt[0]), ty(pt[1])) : ctx.lineTo(tx(pt[0]), ty(pt[1]))));
    ctx.stroke();
  }
  for (const br of (RIVER_BRIDGES || [])) {
    ctx.fillStyle = '#fde047';
    ctx.fillRect(tx(br.x) - 2, ty(br.y) - 2, 4, 4);
  }
  ctx.restore();

  // Waters
  for (const w of WATERS) {
    ctx.fillStyle = w.color;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(tx(w.x), ty(w.y), w.w * sx, w.h * sy);
    ctx.globalAlpha = 1;
  }

  // Bridges
  for (const b of BRIDGES) {
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(tx(b.x), ty(b.y), Math.max(6, b.w * sx), Math.max(6, b.h * sy));
  }

  // Monster Camps (48 per region = 480 total across 50x continent!)
  for (const r of REGIONS) {
    const camps = getRegionMonsterCamps(r.id);
    for (let i = 0; i < camps.length; i++) {
      const c = camps[i];
      ctx.fillStyle = c.isEliteCamp ? 'rgba(255, 82, 82, 0.72)' : 'rgba(255, 167, 38, 0.45)';
      ctx.beginPath();
      ctx.arc(tx(c.x), ty(c.y), c.isEliteCamp ? 2.2 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Open Dungeon Portals (hidden when cleared until respawn!)
  for (const p of PORTALS) {
    if (isPortalClosed(G, p.id)) continue;
    const pos = getPortalCoords(G, p);
    const px = tx(pos.x);
    const py = ty(pos.y);
    ctx.fillStyle = p.color || '#ce93d8';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Wild Spirit Veins
  for (const v of (G.wildVeins || [])) {
    const vx = tx(v.x);
    const vy = ty(v.y);
    ctx.fillStyle = v.owner === 'player' ? '#69f0ae' : '#ff9100';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(vx, vy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 4-Tier Open-World Sect Compound Footprints on Full World Map (with tier bands & siege indicator!)
  for (const s of getAllOpenWorldSects()) {
    const b = getSectBounds(s);
    const rx = tx(b.left);
    const ry = ty(b.top);
    const rw = Math.max(14, b.w * sx);
    const rh = Math.max(16, b.h * sy);
    const sxP = tx(s.center_x);
    const underSiege = !!(s.capturer_user_id || s.gate_hp < s.gate_max_hp || s.siege_vulnerable);
    const shielded = isSectShieldActive(s);
    ctx.save();
    ctx.fillStyle = underSiege ? 'rgba(239, 68, 68, 0.36)' : shielded ? 'rgba(56, 189, 248, 0.30)' : 'rgba(245, 196, 81, 0.36)';
    ctx.strokeStyle = underSiege ? '#ef4444' : shielded ? '#38bdf8' : '#fde047';
    ctx.lineWidth = 2;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    // 4-tier terraced horizontal divider lines inside the compound footprint
    ctx.strokeStyle = 'rgba(255, 245, 200, 0.65)';
    ctx.lineWidth = 0.9;
    for (const frac of [0.18, 0.38, 0.80]) {
      ctx.beginPath();
      ctx.moveTo(rx, ry + rh * frac);
      ctx.lineTo(rx + rw, ry + rh * frac);
      ctx.stroke();
    }
    drawLabelPill(
      ctx,
      `${underSiege ? '⚔️ ' : '🏯 '}${s.sect_name}`,
      sxP,
      ry - 10,
      underSiege ? 'rgba(124, 29, 18, 0.94)' : 'rgba(18, 12, 8, 0.90)',
      underSiege ? '#fef08a' : '#ffe39c',
      '700 10.5px system-ui, sans-serif',
      165,
    );
    ctx.restore();
  }

  // Labels anchored directly at each organic continent's interior heartland (never overlapping!)
  for (const r of REGIONS) {
    const lcx = tx(r.labelX || (r.x + r.w / 2));
    const lcy = ty(r.labelY || (r.y + r.h / 2));
    const unlocked = (G.unlockedCities || [0]).includes(r.id);
    const maxPillW = Math.max(108, Math.min(168, r.w * sx + 22));

    drawLabelPill(
      ctx,
      r.name,
      lcx,
      lcy - 22,
      'rgba(10, 14, 28, 0.88)',
      '#fff4d2',
      '700 11.5px system-ui, sans-serif',
      maxPillW,
    );
    drawLabelPill(
      ctx,
      `${unlocked ? '✦ ' : '🔒 '}${r.city}`,
      lcx,
      lcy + 22,
      unlocked ? 'rgba(12, 46, 58, 0.90)' : 'rgba(26, 22, 36, 0.86)',
      unlocked ? '#80f0ff' : '#fde68a',
      '700 10.5px system-ui, sans-serif',
      maxPillW,
    );
  }

  // Quest Objective diamond
  const o = getQuestObjective(G);
  if (o && !G.dungeon && !G.inCelestialRealm) {
    const ox = tx(o.x);
    const oy = ty(o.y);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffd54a';
    ctx.strokeStyle = '#1b1407';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();
  }

  // Player dot (if on overworld)
  if (!G.inCelestialRealm && !G.dungeon) {
    const px = tx(G.P.x);
    const py = ty(G.P.y);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090d1a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 11, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawCelestialMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width;
  const H = wcv.height;
  const pad = 24;
  const sx = (W - pad * 2) / CELESTIAL_W;
  const sy = (H - pad * 2) / CELESTIAL_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  const grad = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.65);
  grad.addColorStop(0, '#1e2c54');
  grad.addColorStop(1, '#090f24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Bridges
  for (const b of CELESTIAL_BRIDGES) {
    ctx.fillStyle = 'rgba(255, 217, 125, 0.72)';
    ctx.fillRect(tx(b.x), ty(b.y), Math.max(6, b.w * sx), Math.max(6, b.h * sy));
  }

  // Floating Islands
  for (const isl of CELESTIAL_ISLANDS) {
    const ix = tx(isl.x);
    const iy = ty(isl.y);
    const iw = isl.w * sx;
    const ih = isl.h * sy;
    ctx.fillStyle = 'rgba(220, 238, 255, 0.16)';
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ix, iy, iw, ih, 18);
    ctx.fill();
    ctx.stroke();
    drawLabelPill(ctx, isl.name || 'Tiên Đảo', ix + iw / 2, iy + 20, 'rgba(12, 22, 46, 0.85)', '#ffe8a3', '700 12px system-ui, sans-serif', iw - 12);
  }

  // Palace
  if (CELESTIAL_PALACE) {
    const px = tx(CELESTIAL_PALACE.x);
    const py = ty(CELESTIAL_PALACE.y);
    ctx.fillStyle = '#ffd740';
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fill();
    drawLabelPill(ctx, '🏛️ Hỗn Nguyên Thần Điện', px, py - 20, 'rgba(30, 18, 5, 0.88)', '#ffd740');
  }

  // Celestial Spirit Vein
  if (CELESTIAL_VEIN) {
    const vx = tx(CELESTIAL_VEIN.x);
    const vy = ty(CELESTIAL_VEIN.y);
    ctx.fillStyle = '#69f0ae';
    ctx.beginPath();
    ctx.arc(vx, vy, 8, 0, Math.PI * 2);
    ctx.fill();
    drawLabelPill(ctx, '✦ Tiên Mạch Thượng Cổ', vx, vy + 20, 'rgba(8, 36, 26, 0.88)', '#69f0ae');
  }

  // Return Portal
  if (CELESTIAL_RETURN_PORTAL) {
    const rx = tx(CELESTIAL_RETURN_PORTAL.x);
    const ry = ty(CELESTIAL_RETURN_PORTAL.y);
    ctx.fillStyle = '#4dd0e1';
    ctx.beginPath();
    ctx.arc(rx, ry, 8, 0, Math.PI * 2);
    ctx.fill();
    drawLabelPill(ctx, '🌀 Hạ Giới Truyền Tống', rx, ry + 20, 'rgba(10, 32, 48, 0.88)', '#80f0ff');
  }

  // Deities
  for (const d of CELESTIAL_DEITIES) {
    const dx = tx(d.x);
    const dy = ty(d.y);
    ctx.fillStyle = '#f48fb1';
    ctx.beginPath();
    ctx.arc(dx, dy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player dot if currently in Celestial Realm
  if (G.inCelestialRealm) {
    const px = tx(G.P.x);
    const py = ty(G.P.y);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090d1a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawSectFullMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width, H = wcv.height, pad = 20;
  const sx = (W - pad * 2) / SECT_W;
  const sy = (H - pad * 2) / SECT_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  ctx.fillStyle = '#142a24';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2d5744';
  ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);
  ctx.strokeStyle = 'rgba(210, 245, 250, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  ctx.fillStyle = '#b9aa8c';
  ctx.fillRect(tx(1320), ty(500), 160 * sx, 1270 * sy);
  ctx.fillRect(tx(1080), ty(250), 640 * sx, 355 * sy);
  ctx.fillRect(tx(1110), ty(955), 580 * sx, 350 * sy);
  ctx.fillRect(tx(470), ty(935), 680 * sx, 92 * sy);
  ctx.fillRect(tx(1660), ty(935), 650 * sx, 92 * sy);

  ctx.strokeStyle = '#24879d';
  ctx.lineWidth = Math.max(8, 76 * sx);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  SECT_STREAM_POINTS.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(tx(x), ty(y));
    else ctx.lineTo(tx(x), ty(y));
  });
  ctx.stroke();

  ctx.fillStyle = '#1f7a91';
  ctx.beginPath();
  ctx.ellipse(tx(SECT_POND.x), ty(SECT_POND.y), SECT_POND.rx * sx, SECT_POND.ry * sy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffe082';
  for (const br of SECT_BRIDGES) {
    ctx.fillRect(tx(br.x - br.w / 2), ty(br.y - br.h / 2), br.w * sx, br.h * sy);
  }

  const zones = [
    { loc: SECT_LOCS.mainHall, label: '🏯 Tông Chủ Đại Điện', col: '#ffd54f' },
    { loc: SECT_LOCS.library, label: '📜 Tàng Kinh Các', col: '#80deea' },
    { loc: SECT_LOCS.training, label: '⚔️ Luyện Võ Trường', col: '#ffe082' },
    { loc: SECT_LOCS.garden, label: '🌿 Dược Viên & Đan Phòng', col: '#a5d6a7' },
    { loc: SECT_LOCS.gate, label: '🚪 Sơn Môn Đại Môn', col: '#ffd54f' },
    { loc: SECT_LOCS.teleport, label: '🌀 Trận Truyền Tống', col: '#4dd0e1' },
  ];
  for (const z of zones) {
    ctx.fillStyle = z.col;
    ctx.beginPath(); ctx.arc(tx(z.loc.x), ty(z.loc.y), 7, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, z.label, tx(z.loc.x), ty(z.loc.y) - 18, 'rgba(10,16,20,0.86)', z.col, '700 12px system-ui, sans-serif', 190);
  }

  if (G.inSect && G.P) {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#ff5252';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx(G.P.x), ty(G.P.y), 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawHomesteadFullMap(wcv, G) {
  const ctx = wcv.getContext('2d');
  const W = wcv.width, H = wcv.height, pad = 20;
  const sx = (W - pad * 2) / HOMESTEAD_W;
  const sy = (H - pad * 2) / HOMESTEAD_H;
  const tx = (x) => pad + x * sx;
  const ty = (y) => pad + y * sy;

  ctx.fillStyle = '#1f3b22';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#477a42';
  ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);
  ctx.strokeStyle = '#c5a06b';
  ctx.lineWidth = 4;
  ctx.strokeRect(tx(115), ty(115), (HOMESTEAD_W - 230) * sx, (HOMESTEAD_H - 230) * sy);

  ctx.fillStyle = '#c5b493';
  ctx.fillRect(tx(1044), ty(445), 112 * sx, 995 * sy);
  ctx.fillRect(tx(900), ty(560), 400 * sx, 250 * sy);
  ctx.fillRect(tx(320), ty(650), 1280 * sx, 74 * sy);

  ctx.fillStyle = '#6d4c41';
  ctx.fillRect(tx(236), ty(868), 676 * sx, 366 * sy);
  drawLabelPill(ctx, '🌾 Ruộng Linh Thảo (24 Ô)', tx(574), ty(1050), 'rgba(30,20,12,0.85)', '#ffe082', '700 12px system-ui, sans-serif', 190);

  ctx.fillStyle = '#2594a6';
  ctx.beginPath();
  ctx.ellipse(tx(HS_LOCS.pond.x), ty(HS_LOCS.pond.y), HS_LOCS.pond.rx * sx, HS_LOCS.pond.ry * sy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a1887f';
  ctx.fillRect(tx(HS_LOCS.pier.x - 65), ty(HS_LOCS.pier.y - 32), 130 * sx, 64 * sy);

  const tier = G.P?.homestead?.houseTier || 1;
  const spots = [
    { loc: HS_LOCS.house, label: `🏡 Nhà Cấp ${tier}`, col: '#ffd54f' },
    { loc: HS_LOCS.gate, label: '🚪 Cổng Gia Viên', col: '#a5d6a7' },
    { loc: HS_LOCS.pier, label: '🎣 Cầu Câu Cá & Ao Koi', col: '#80deea' },
  ];
  if (tier >= 2) {
    spots.push({ loc: HS_LOCS.stove, label: '🍲 Bếp Gia Đình', col: '#ffcc80' });
    spots.push({ loc: HS_LOCS.coop, label: '🐓 Chuồng Gà Linh', col: '#ffe082' });
  }
  if (tier >= 3) {
    spots.push({ loc: HS_LOCS.forge, label: '🔨 Lò Rèn', col: '#ffab91' });
    spots.push({ loc: HS_LOCS.alchemy, label: '⚗️ Lò Luyện Đan', col: '#80deea' });
  }
  if (tier >= 4) {
    spots.push({ loc: HS_LOCS.vein, label: '💎 Tiểu Linh Mạch', col: '#69f0ae' });
  }
  for (const z of spots) {
    ctx.fillStyle = z.col;
    ctx.beginPath(); ctx.arc(tx(z.loc.x), ty(z.loc.y), 6.5, 0, Math.PI * 2); ctx.fill();
    drawLabelPill(ctx, z.label, tx(z.loc.x), ty(z.loc.y) - 18, 'rgba(10,16,20,0.86)', z.col, '700 12px system-ui, sans-serif', 180);
  }

  if (G.inHomestead && G.P) {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#ff5252';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx(G.P.x), ty(G.P.y), 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

export function openWorldMapModal(G, initialRealmTab = null) {
  if (!G || !G.P || G.D) return;
  let realmTab = initialRealmTab || (G.inSect ? 'sect' : G.inHomestead ? 'homestead' : G.inCelestialRealm ? 'celestial' : 'continent');
  let statusMsg = 'Nhấp vào Thành đã mở trên bản đồ hoặc chọn bên phải để dịch chuyển tức thì.';

  const render = () => {
    const unlocked = G.unlockedCities || [0];
    const curRegion = REGIONS.find((r) => G.P.x >= r.x && G.P.x <= r.x + r.w && G.P.y >= r.y && G.P.y <= r.y + r.h);

    const cityListHtml = REGIONS.map((r) => {
      const isUnl = unlocked.includes(r.id);
      const isHere = !G.inCelestialRealm && !G.dungeon && curRegion && curRegion.id === r.id;
      return `<div class="ui-city-item ${isHere ? 'current' : ''}">
        <div class="ui-city-info">
          <div class="ui-city-name">${isUnl ? '✦' : '🔒'} ${r.city} ${isHere ? '<span style="color:#9A6300;font-size:11px">(Đang ở đây)</span>' : ''}</div>
          <div class="ui-city-sub">${r.name} · Khu #${r.id + 1}</div>
        </div>
        ${isUnl
          ? `<button type="button" class="ui-btn ui-btn-sm ui-btn-gold" data-tp-id="${r.id}">Dịch chuyển</button>`
          : `<button type="button" class="ui-btn ui-btn-sm ui-btn-sec" data-tp-unlock="${r.id}" title="Mở khóa nhanh bằng Truyền Tống Trận (30 LT)">Mở (30 LT)</button>`}
      </div>`;
    }).join('');

    const dungeonsHtml = PORTALS.map((p, idx) => {
      const closed = isPortalClosed(G, p.id);
      const rem = closed ? getPortalRemainingSec(G, p.id) : 0;
      const pos = getPortalCoords(G, p);
      const reg = REGIONS.find((r) => pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h);
      return `<div class="ui-city-item" style="${closed ? 'opacity:0.65' : ''}">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:${closed ? '#94a3b8' : (p.color || '#ce93d8')}">${closed ? '⏳' : '●'} ${p.name || `Bí Cảnh #${idx + 1}`}</div>
          <div class="ui-city-sub">${closed ? `Đã vượt · Tái xuất sau ${rem}s tại vị trí ngẫu nhiên` : `${reg ? reg.name : 'Đại Lục'} · (${Math.round(pos.x / 10)}, ${Math.round(pos.y / 10)}) · ${p.rec || 'Tự do'}`}</div>
        </div>
      </div>`;
    }).join('');

    const veinsHtml = (G.wildVeins || []).length > 0
      ? G.wildVeins.map((v, idx) => `
          <div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name" style="color:${v.owner === 'player' ? '#69f0ae' : '#ff9100'}">● Địa Mạch #${idx + 1} (${v.owner === 'player' ? 'Đang chiếm' : 'Hoang dã'})</div>
              <div class="ui-city-sub">Tọa độ (${Math.round(v.x)}, ${Math.round(v.y)}) · Tu vi +200%</div>
            </div>
          </div>`).join('')
      : '<div style="font-size:12px;color:#1B5599;padding:6px">Hiện chưa có Địa Mạch Hoang Dã nào hoạt động.</div>';

    const celestialSideHtml = `
      <div class="ui-panel-title">☁️ Thánh Thiên Giới</div>
      <div style="font-size:12.5px;color:#1F1912;line-height:1.5;margin-bottom:8px">
        Cảnh giới tối thượng phía trên Cửu Châu Đại Lục. Nơi tọa lạc <b>Hỗn Nguyên Thần Điện</b>, <b>Tiên Mạch Thượng Cổ</b> và các Cổ Thần.
      </div>
      <div class="ui-city-item">
        <div class="ui-city-info">
          <div class="ui-city-name">Trạng thái phi thăng</div>
          <div class="ui-city-sub">${G.P.ascended ? '✦ Đã mở thông đạo Thánh Thiên Giới' : '🔒 Cần đạt Hóa Thần & vượt Thiên Kiếp Phi Thăng'}</div>
        </div>
      </div>
      ${G.inCelestialRealm
        ? `<button type="button" class="ui-btn ui-btn-gold" data-celest-act="exit" style="margin-top:8px">🌀 Hạ Giới về Đại Lục</button>`
        : (G.P.ascended
          ? `<button type="button" class="ui-btn ui-btn-jade" data-celest-act="enter" style="margin-top:8px">☁️ Tiến vào Thánh Thiên Giới</button>`
          : `<div style="font-size:12px;color:#9A6300;margin-top:6px">Hãy tiếp tục tu luyện để kích hoạt Thiên Môn Phi Thăng.</div>`)}
    `;

    const bodyHtml = `
      <div class="ui-cols-2">
        <section class="ui-panel">
          <div class="ui-panel-title">
            <span>${realmTab === 'continent' ? '🗺️ Cửu Châu Đại Lục (10 Khu Vực)' : realmTab === 'sect' ? `⛩️ Bản Đồ Sơn Môn (${G.P?.sect?.name || 'Đỉnh Linh Sơn'})` : realmTab === 'homestead' ? '🏡 Bản Đồ Gia Viên Riêng' : '☁️ Bản Đồ Thánh Thiên Giới'}</span>
            <div class="ui-subtabs">
              <button type="button" class="ui-subtab ${realmTab === 'continent' ? 'active' : ''}" data-rtab="continent">🗺️ Đại Lục</button>
              ${G.P?.sect?.founded ? `<button type="button" class="ui-subtab ${realmTab === 'sect' ? 'active' : ''}" data-rtab="sect">⛩️ Sơn Môn</button>` : ''}
              ${(G.P?.homestead?.landTier || 0) >= 1 ? `<button type="button" class="ui-subtab ${realmTab === 'homestead' ? 'active' : ''}" data-rtab="homestead">🏡 Gia Viên</button>` : ''}
              <button type="button" class="ui-subtab ${realmTab === 'celestial' ? 'active' : ''}" data-rtab="celestial">☁️ Thiên Giới</button>
            </div>
          </div>
          <div class="ui-wmap-stage">
            <div class="ui-wmap-canvas-box">
              <canvas id="wmapCanvas" class="ui-wmap-canvas" width="1000" height="520"></canvas>
            </div>
            <div class="ui-wmap-legend">
              <span><i class="ui-dot" style="background:#fff;border:1px solid #000"></i> Bạn</span>
              <span><i class="ui-dot" style="background:#ffd54a"></i> Nhiệm vụ</span>
              <span><i class="ui-dot" style="background:#ff9100"></i> Địa Mạch Hoang Dã</span>
              <span><i class="ui-dot" style="background:#ce93d8"></i> 8 Bí Cảnh Ẩn</span>
              <span><i class="ui-dot" style="background:#4dd0e1"></i> Thành đã mở</span>
            </div>
            <div id="wmapStatusMsg" style="font-size:12px;color:#9A6300;min-height:18px">${statusMsg}</div>
          </div>
        </section>

        <aside class="ui-panel">
          ${realmTab === 'continent' ? `
            <div class="ui-panel-title">🏯 Thành Trì & Điểm Dịch Chuyển (${unlocked.length}/${REGIONS.length})</div>
            <div class="ui-scroll">
              ${cityListHtml}
              <div class="ui-panel-title" style="margin-top:12px">🌀 8 Phó Bản Ẩn</div>
              ${dungeonsHtml}
              <div class="ui-panel-title" style="margin-top:12px">🔥 Địa Mạch Hoang Dã</div>
              ${veinsHtml}
            </div>
          ` : realmTab === 'sect' ? `
            <div class="ui-panel-title">⛩️ Sơn Môn ${G.P?.sect?.name || ''}</div>
            <div style="font-size:12.5px;color:#1F1912;line-height:1.5;margin-bottom:8px">
              Bản đồ Sơn Môn rộng 2800×2000 với 6 khu chức năng: <b>Tông Chủ Đại Điện</b>, <b>Tàng Kinh Các</b>, <b>Luyện Võ Trường</b>, <b>Dược Viên & Đan Phòng</b>, <b>Sơn Môn Đại Môn</b> và <b>Trận Truyền Tống</b>.
            </div>
            ${G.inSect
              ? `<button type="button" class="ui-btn ui-btn-gold" data-priv-act="exitSect">🌀 Hạ Sơn về Đại Lục</button>`
              : `<button type="button" class="ui-btn ui-btn-jade" data-priv-act="enterSect">⛩️ Hồi Sơn về Sơn Môn</button>`}
          ` : realmTab === 'homestead' ? `
            <div class="ui-panel-title">🏡 Gia Viên Tiên Gia</div>
            <div style="font-size:12.5px;color:#1F1912;line-height:1.5;margin-bottom:8px">
              Khu điền viên an toàn tuyệt đối (2200×1600): Nhà chính, 24 ô ruộng linh thảo, Ao Cá Koi & Cầu Câu Cá, Chuồng Gà Linh, Bếp Gia Đình, Lò Rèn/Đan riêng và Tiểu Linh Mạch.
            </div>
            ${G.inHomestead
              ? `<button type="button" class="ui-btn ui-btn-gold" data-priv-act="exitHs">🚪 Rời Gia Viên về Đại Lục</button>`
              : `<button type="button" class="ui-btn ui-btn-jade" data-priv-act="enterHs">🏡 Về Gia Viên</button>`}
          ` : celestialSideHtml}
        </aside>
      </div>
    `;

    openPage(G, {
      id: 'worldMap',
      icon: '🗺️',
      title: 'Bản Đồ Đại Lục & Thánh Thiên Giới',
      subtitle: 'Dịch chuyển nhanh giữa 10 Thành Trì, 8 Phó Bản Ẩn & Địa Mạch',
      theme: 'ink',
      tabs: getCharacterNavTabs(G.P),
      activeTab: 'worldMap',
      onTab: (tabId) => {
        if (tabId === 'worldMap') return;
        handleCharacterNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint"><b>Tab</b> Mở/Đóng Bản Đồ · <b>1–6 &amp; 7/Q</b> Kỹ năng · <b>I</b> Túi · <b>C</b> Thuộc Tính · <b>K</b> Võ Học</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng Bản Đồ (ESC)</button>`,
      reopen: () => openWorldMapModal(G, realmTab),
      onMount: (pageEl) => {
        const wcv = pageEl.querySelector('#wmapCanvas');
        if (wcv) {
          if (realmTab === 'continent') drawContinentMap(wcv, G);
          else if (realmTab === 'sect') drawSectFullMap(wcv, G);
          else if (realmTab === 'homestead') drawHomesteadFullMap(wcv, G);
          else drawCelestialMap(wcv, G);

          if (realmTab === 'continent') {
            wcv.onclick = (ev) => {
              const rect = wcv.getBoundingClientRect();
              const pad = 16;
              const cx = ((ev.clientX - rect.left) / rect.width) * wcv.width;
              const cy = ((ev.clientY - rect.top) / rect.height) * wcv.height;
              const wx = ((cx - pad) / (wcv.width - pad * 2)) * WW;
              const wy = ((cy - pad) / (wcv.height - pad * 2)) * WH;
              for (const r of REGIONS) {
                const c = r.cityRect;
                const nearCity = wx >= c.x - 1200 && wx <= c.x + c.w + 1200 && wy >= c.y - 1200 && wy <= c.y + c.h + 1200;
                const nearLabel = Math.hypot(wx - (r.labelX || c.x), wy - (r.labelY || c.y)) < 4500;
                if (nearCity || nearLabel) {
                  if ((G.unlockedCities || [0]).includes(r.id)) {
                    audio.playUI();
                    closeAllPages(G);
                    teleportToRegion(G, r.id);
                  } else {
                    statusMsg = `🔒 ${r.city} chưa mở khóa — bấm "Mở (30 LT)" ở danh sách bên phải để mở nhanh!`;
                    const msgEl = pageEl.querySelector('#wmapStatusMsg');
                    if (msgEl) msgEl.textContent = statusMsg;
                  }
                  return;
                }
              }
            };
          }
        }

        pageEl.querySelectorAll('[data-rtab]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            realmTab = btn.dataset.rtab;
            render();
          };
        });

        pageEl.querySelectorAll('[data-tp-id]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const rid = +btn.dataset.tpId;
            closeAllPages(G);
            teleportToRegion(G, rid);
          };
        });

        pageEl.querySelectorAll('[data-tp-unlock]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const rid = +btn.dataset.tpUnlock;
            const r = REGIONS.find((x) => x.id === rid);
            if (!r) return;
            if ((G.P.gold || 0) < 30) {
              statusMsg = `⚠️ Cần 30 Linh Thạch để kích hoạt Truyền Tống Trận tới ${r.city}!`;
              const msgEl = pageEl.querySelector('#wmapStatusMsg');
              if (msgEl) msgEl.textContent = statusMsg;
              return;
            }
            G.P.gold -= 30;
            if (!G.unlockedCities) G.unlockedCities = [0];
            if (!G.unlockedCities.includes(rid)) G.unlockedCities.push(rid);
            G.autoSave?.();
            closeAllPages(G);
            teleportToRegion(G, rid);
          };
        });

        pageEl.querySelectorAll('[data-priv-act]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const act = btn.dataset.privAct;
            closeAllPages(G);
            if (act === 'enterSect') enterSectMap(G);
            else if (act === 'exitSect') exitSectMap(G);
            else if (act === 'enterHs') enterHomestead(G);
            else if (act === 'exitHs') exitHomestead(G);
          };
        });

        pageEl.querySelectorAll('[data-celest-act]').forEach((btn) => {
          btn.onclick = () => {
            audio.playUI();
            const act = btn.dataset.celestAct;
            closeAllPages(G);
            if (act === 'enter') G.enterCelestialRealm?.();
            else if (act === 'exit') G.exitCelestialRealm?.(true);
          };
        });
      },
    });
  };

  render();
}
