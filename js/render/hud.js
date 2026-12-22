import { getCompanionAutoTrainSummary } from '../systems/companionTrain.js';
import { hasRootBoneInjury } from '../systems/rootBoneSystem.js';
import { getEquippedSkill } from '../systems/skillLoadout.js';
import { WW, WH, MAX_LV, realmLabel, xpNeed } from '../config/constants.js';
import { SECT_W, SECT_H, SECT_LOCS, SECT_POND, SECT_BRIDGES, HOMESTEAD_W, HOMESTEAD_H, HS_LOCS } from './privateMaps.js';
import { CELESTIAL_W, CELESTIAL_H, CELESTIAL_ISLANDS } from '../systems/celestialRealm.js';
import { MAIN_QUESTS } from '../config/quests.js';
import { NPCS, REGIONS } from '../config/worldData.js';
import { guardMax, computeDaoHanh } from '../entities/player.js';
import { getQuestObjective } from '../systems/story.js';
import { getPlayerWildVein, WILD_CAPTURE_TIME, WILD_MAX_SLOTS } from '../systems/spiritVein.js';
import { assets, getPlayerOutfitSprite } from '../core/assetLoader.js';
import { getWorldClockInfo } from '../systems/worldClock.js';

// Shared Top-Right VLTK 2.0 Minimap geometry (also used by game.js tap detection!)
export function getMinimapRect(VW) {
  const mw = 184;
  const mh = 112;
  const mx = Math.max(10, VW - mw - 12);
  const my = 52;
  return { x: mx, y: my, w: mw, h: mh };
}

function drawJxPanel(ctx, x, y, w, h, radius = 8) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(28, 20, 15, 0.90)');
  g.addColorStop(1, 'rgba(12, 9, 7, 0.94)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = '#d9b061';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Subtle inner gold highlight
  ctx.strokeStyle = 'rgba(255, 227, 156, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(2, radius - 2));
  ctx.stroke();
}

function drawJxBar(ctx, x, y, w, h, v, m, cTop, cBot, text = null) {
  const ratio = Math.max(0, Math.min(1, v / Math.max(1, m)));
  ctx.fillStyle = 'rgba(6, 4, 4, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3);
  ctx.fill();
  if (ratio > 0.002) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, cTop);
    g.addColorStop(1, cBot);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, Math.max(2, (w - 2) * ratio), h - 2, 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(217, 176, 97, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3);
  ctx.stroke();

  if (text) {
    ctx.fillStyle = '#fff9eb';
    ctx.font = '700 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 2.2;
    ctx.strokeText(text, x + w / 2, y + h / 2 + 0.5);
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
  }
}

function wrapTextBox(ctx, t, x, y, w) {
  const ws = t.split(' ');
  let l = '';
  const ls = [];
  for (const k of ws) {
    if (ctx.measureText(l + k).width > w && l) { ls.push(l); l = ''; }
    l += k + ' ';
  }
  ls.push(l);
  const bx = x - w / 2 - 12;
  const by = y - 18;
  const bw = w + 24;
  const bh = ls.length * 18 + 14;
  drawJxPanel(ctx, bx, by, bw, bh, 8);
  ctx.fillStyle = '#fff6df';
  ctx.textAlign = 'center';
  ls.forEach((s, i) => ctx.fillText(s, x, y + i * 18));
}

function getActiveBuffPills(P) {
  const pills = [];
  const nowMs = Date.now();
  if (hasRootBoneInjury(P)) {
    pills.push({ text: '💔 Căn Cốt Tổn Thương', bg: 'rgba(153, 27, 27, 0.92)', bd: '#ff5252', fg: '#ffebee' });
  }
  const pb = P.pillBuffs || {};
  const map = [
    ['atk', '⚔️ Công', '#ffd54f', 'rgba(92, 54, 14, 0.90)'],
    ['def', '🛡️ Thủ', '#80deea', 'rgba(18, 62, 74, 0.90)'],
    ['spd', '💨 Tốc', '#a5d6a7', 'rgba(22, 68, 36, 0.90)'],
    ['crit', '💥 Bạo', '#ffab91', 'rgba(96, 32, 22, 0.90)'],
  ];
  for (const [k, lbl, bd, bg] of map) {
    const b = pb[k];
    if (b && b.val > 0 && (b.until || 0) > nowMs) {
      const sec = Math.max(1, Math.ceil((b.until - nowMs) / 1000));
      const pct = b.val <= 1 ? `+${Math.round(b.val * 100)}%` : `+${Math.round(b.val)}`;
      pills.push({ text: `${lbl} ${pct} (${sec}s)`, bg, bd, fg: '#fff8e1' });
    }
  }
  if (P.med) {
    pills.push({ text: '🧘 Đang Thiền Định', bg: 'rgba(20, 66, 54, 0.92)', bd: '#69f0ae', fg: '#e8f5e9' });
  }
  return pills;
}

export function drawHUD(ctx, G, VW, VH, now) {
  const { P, sp, cam, dungeon } = G;
  if (!P) return;

  // 1. Objective compass arrow
  const o = getQuestObjective(G);
  if (o && !G.inSect && !G.inHomestead) {
    const d = Math.hypot(o.x - P.x, o.y - P.y);
    const sx = o.x - cam.x;
    const sy = o.y - cam.y - 34 + Math.sin(now * 4) * 3;
    ctx.fillStyle = '#ffd54a';
    ctx.strokeStyle = '#1b1108';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (sx > 20 && sx < VW - 20 && sy > 20 && sy < VH - 20) {
      ctx.moveTo(sx, sy - 9); ctx.lineTo(sx + 7, sy); ctx.lineTo(sx, sy + 9); ctx.lineTo(sx - 7, sy); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      const a = Math.atan2(sy - VH / 2, sx - VW / 2);
      const k = Math.min((VW / 2 - 28) / Math.abs(Math.cos(a) || 1e-6), (VH / 2 - 28) / Math.abs(Math.sin(a) || 1e-6));
      const ex = VW / 2 + Math.cos(a) * k;
      const ey = VH / 2 + Math.sin(a) * k;
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.moveTo(12, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff5cc';
      ctx.fillText(`${Math.floor(d / 10)}m`, ex - Math.cos(a) * 24, ey - Math.sin(a) * 24 + 4);
    }
  }

  // 2. VLTK 2.0 TOP-LEFT CHARACTER PORTRAIT & STATUS PLATE
  const px = 10, py = 8, pw = 336, ph = 106;
  drawJxPanel(ctx, px, py, pw, ph, 9);

  // Portrait Medallion (left side)
  const avX = px + 36, avY = py + 44, avR = 26;
  ctx.save();
  const avGrad = ctx.createRadialGradient(avX, avY - 4, 4, avX, avY, avR);
  avGrad.addColorStop(0, '#3a2a1e');
  avGrad.addColorStop(1, '#120c08');
  ctx.fillStyle = avGrad;
  ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(avX, avY, avR - 2, 0, Math.PI * 2); ctx.clip();
  const pSprite = getPlayerOutfitSprite(P, G.gender, G.appearance);
  const pImg = assets.getImage(pSprite);
  if (pImg) {
    ctx.drawImage(pImg, avX - 24, avY - 24, 48, 52);
  } else {
    ctx.fillStyle = sp?.c || '#ffd54f';
    ctx.beginPath(); ctx.arc(avX, avY, 14, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#e8c26e';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2); ctx.stroke();
  // Level Pill pinned at bottom of portrait
  ctx.fillStyle = '#5c1414';
  ctx.strokeStyle = '#ffd97d';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(avX - 22, avY + 17, 44, 15, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff5cc';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Lv.${P.lv}`, avX, avY + 28);
  ctx.restore();

  // Status Bars (right of portrait)
  const bx = px + 70;
  const bw = pw - 80;
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe39c';
  const titleStr = `${realmLabel(P.lv)} · ${sp.n}`;
  let titleFont = 12;
  ctx.font = `800 ${titleFont}px system-ui, sans-serif`;
  while (titleFont > 9.5 && ctx.measureText(titleStr).width > bw) {
    titleFont -= 0.5;
    ctx.font = `800 ${titleFont}px system-ui, sans-serif`;
  }
  ctx.fillText(titleStr, bx, py + 19, bw);

  const need = xpNeed(P.lv);
  drawJxBar(ctx, bx, py + 25, bw, 13, P.hp, P.mhp, '#ef5350', '#991b1b', `${Math.ceil(P.hp)} / ${P.mhp}`);
  drawJxBar(ctx, bx, py + 41, bw, 13, P.mp, P.mmp, '#42a5f5', '#0d47a1', `${Math.floor(P.mp)} / ${P.mmp}`);
  drawJxBar(ctx, bx, py + 57, bw, 11, P.xp, need, '#ffd54f', '#b45309', `TV ${Math.floor(P.xp)} / ${need}`);
  // Split Stamina (left) & Guard Qi (right)
  const halfB = Math.floor((bw - 4) / 2);
  drawJxBar(ctx, bx, py + 72, halfB, 6, P.st, 100, '#66bb6a', '#1b5e20');
  drawJxBar(ctx, bx + halfB + 4, py + 72, halfB, 6, P.gq == null ? guardMax(P) : P.gq, guardMax(P), '#4dd0e1', '#006064');

  // Currency & Dao Hanh Strip + compact Day/Night Clock pill
  ctx.fillStyle = '#e9dcc4';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const ci = getWorldClockInfo(G.worldClock);
  ctx.fillText(`ĐH ${computeDaoHanh(P).toLocaleString('vi-VN')} · 💎${P.gold} · 🔮${P.spiritCrystal || 0} · ${ci.icon}N${ci.day} ${ci.timeText}`, bx, py + 95);

  // 3. ACTIVE BUFF & STATUS PILL ROW (Directly below Portrait Plate)
  let nextTopY = py + ph + 5;
  const buffPills = getActiveBuffPills(P);
  if (buffPills.length) {
    ctx.save();
    ctx.font = '700 10px system-ui, sans-serif';
    let curX = px;
    for (const bp of buffPills) {
      const tw = Math.ceil(ctx.measureText(bp.text).width) + 14;
      if (curX + tw > px + pw + 70) { curX = px; nextTopY += 22; }
      ctx.fillStyle = bp.bg;
      ctx.strokeStyle = bp.bd;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.roundRect(curX, nextTopY, tw, 19, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = bp.fg;
      ctx.textAlign = 'left';
      ctx.fillText(bp.text, curX + 7, nextTopY + 13);
      curX += tw + 5;
    }
    ctx.restore();
    nextTopY += 23;
  }

  // 4. COMPACT QUEST TRACKER SCROLL (Top-Left under Buff Row)
  const q = MAIN_QUESTS[G.qi];
  const qt = G.done
    ? 'Endgame: Thần Vực Hỗn Nguyên'
    : G.qs === 0
      ? `Gặp ${NPCS[q.g].nm}`
      : G.qs === 2
        ? `Về gặp ${NPCS[q.g].nm}`
        : `${q.n} (${q.t === 'lv' ? P.lv : G.pr}/${q.k})`;
  drawJxPanel(ctx, px, nextTopY, pw, 24, 6);
  ctx.fillStyle = '#ffe082';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`📜 ${qt.length > 35 ? qt.slice(0, 34) + '…' : qt}`, px + 8, nextTopY + 16);

  // 5. Wild Spirit Vein contest HUD banner when standing inside one
  const wv = getPlayerWildVein(G);
  if (wv) {
    const vbw = 258;
    const vbx = VW / 2 - vbw / 2;
    const vby = 12;
    drawJxPanel(ctx, vbx, vby, vbw, 46, 8);
    ctx.textAlign = 'center';
    ctx.font = '700 12px system-ui, sans-serif';
    if (wv.owner === 'player') {
      ctx.fillStyle = '#69f0ae';
      ctx.fillText(`Địa Mạch Hoang Dã (+200% TV) · ${wv.occupants}/${WILD_MAX_SLOTS} người`, VW / 2, vby + 19);
      ctx.fillStyle = '#fff8e1';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(wv.state === 'contested' ? '⚠ Đang bị tập kích!' : 'Bấm M để ngồi thiền!', VW / 2, vby + 36);
    } else {
      const label = wv.state === 'contested'
        ? `⚠ Đang giao tranh! (${wv.captureProg.toFixed(0)}/${WILD_CAPTURE_TIME}s)`
        : `Chiếm Địa Mạch: ${wv.captureProg.toFixed(1)} / ${WILD_CAPTURE_TIME}s`;
      ctx.fillStyle = wv.state === 'contested' ? '#ff8a80' : '#ffd54a';
      ctx.fillText(label, VW / 2, vby + 18);
      drawJxBar(ctx, vbx + 12, vby + 27, vbw - 24, 10, wv.captureProg, WILD_CAPTURE_TIME, wv.state === 'contested' ? '#ff5252' : '#ffd54a', '#b45309');
    }
  }

  // 6. Absorption progress bar
  if (P.absorbing) {
    const ab = P.absorbing;
    const abw = 216;
    const abx = VW / 2 - abw / 2;
    const aby = VH / 2 - 58;
    drawJxBar(ctx, abx, aby, abw, 16, ab.timer, ab.dur, ab.risky ? '#ef5350' : '#ffd54a', ab.risky ? '#991b1b' : '#b45309');
    ctx.fillStyle = '#fff5cc';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ab.risky ? '⚠ Đang hấp thụ (nguy hiểm)...' : 'Đang hấp thụ Hồn Hoàn...', VW / 2, aby - 6);
  }

  // 7. VLTK 2.0 TOP-RIGHT MINIMAP FRAME (Tap to open Full World Map!)
  const mm = getMinimapRect(VW);
  const mx = mm.x, my = mm.y, mw = mm.w, mh = mm.h;
  const headerH = 20;
  const mapY = my + headerH;
  const mapHpx = mh - headerH;
  drawJxPanel(ctx, mx, my, mw, mh, 8);

  // Header Strip: Map Name + Live Coordinates
  ctx.fillStyle = 'rgba(42, 29, 19, 0.92)';
  ctx.beginPath();
  ctx.roundRect(mx + 2, my + 2, mw - 4, headerH - 2, [6, 6, 0, 0]);
  ctx.fill();
  const zoneTitle = G.inSect
    ? `⛩️ ${P.sect?.name || 'Sơn Môn'}`
    : G.inHomestead
      ? '🏡 Gia Viên'
      : G.inCelestialRealm
        ? '☁️ Thánh Thiên Giới'
        : dungeon
          ? `🌀 ${dungeon.name}`
          : (G.zn || 'Đại Lục');
  ctx.fillStyle = '#ffe39c';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(zoneTitle.length > 16 ? zoneTitle.slice(0, 15) + '…' : zoneTitle, mx + 7, my + 14);
  ctx.fillStyle = '#cbbba0';
  ctx.font = '600 9.5px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(P.x / 10)},${Math.round(P.y / 10)}`, mx + mw - 6, my + 14);

  // Minimap Body
  const mapW = G.inSect ? SECT_W : G.inHomestead ? HOMESTEAD_W : G.inCelestialRealm ? CELESTIAL_W : (dungeon ? dungeon.w : WW);
  const mapH = G.inSect ? SECT_H : G.inHomestead ? HOMESTEAD_H : G.inCelestialRealm ? CELESTIAL_H : (dungeon ? dungeon.h : WH);
  const innerX = mx + 4, innerY = mapY + 2, innerW = mw - 8, innerH = mapHpx - 6;
  const sx = innerW / mapW, sy = innerH / mapH;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(innerX, innerY, innerW, innerH, 4);
  ctx.clip();

  if (G.inSect) {
    ctx.fillStyle = '#264b3b';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#a89a7e';
    ctx.fillRect(innerX + 1320 * sx, innerY + 400 * sy, 160 * sx, 1360 * sy);
    ctx.fillRect(innerX + 1110 * sx, innerY + 955 * sy, 580 * sx, 350 * sy);
    ctx.fillStyle = '#25879c';
    ctx.beginPath();
    ctx.ellipse(innerX + SECT_POND.x * sx, innerY + SECT_POND.y * sy, SECT_POND.rx * sx, SECT_POND.ry * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe082';
    for (const br of SECT_BRIDGES) ctx.fillRect(innerX + br.x * sx - 2, innerY + br.y * sy - 1.5, 4, 3);
    for (const [loc, col] of [[SECT_LOCS.mainHall, '#ffd54f'], [SECT_LOCS.library, '#80deea'], [SECT_LOCS.training, '#ffb74d'], [SECT_LOCS.garden, '#81c784'], [SECT_LOCS.gate, '#ffd54f'], [SECT_LOCS.teleport, '#4dd0e1']]) {
      ctx.fillStyle = col;
      ctx.fillRect(innerX + loc.x * sx - 2.5, innerY + loc.y * sy - 2.5, 5, 5);
    }
  } else if (G.inHomestead) {
    ctx.fillStyle = '#386336';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#795548';
    ctx.fillRect(innerX + 236 * sx, innerY + 868 * sy, 676 * sx, 366 * sy);
    ctx.fillStyle = '#26a69a';
    ctx.beginPath();
    ctx.ellipse(innerX + HS_LOCS.pond.x * sx, innerY + HS_LOCS.pond.y * sy, HS_LOCS.pond.rx * sx, HS_LOCS.pond.ry * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(innerX + HS_LOCS.house.x * sx - 3.5, innerY + HS_LOCS.house.y * sy - 3, 7, 6);
    ctx.fillStyle = '#a5d6a7';
    ctx.fillRect(innerX + HS_LOCS.gate.x * sx - 2.5, innerY + HS_LOCS.gate.y * sy - 2, 5, 4);
  } else if (G.inCelestialRealm) {
    ctx.fillStyle = '#181432';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#6b5ca5';
    for (const isl of (CELESTIAL_ISLANDS || [])) {
      ctx.beginPath();
      ctx.ellipse(innerX + isl.x * sx, innerY + isl.y * sy, isl.rx * sx, isl.ry * sy, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (!dungeon) {
    for (const r of REGIONS) {
      ctx.fillStyle = r.bg;
      ctx.fillRect(innerX + r.x * sx, innerY + r.y * sy, r.w * sx, r.h * sy);
    }
    for (const v of (G.wildVeins || [])) {
      ctx.fillStyle = v.owner === 'player' ? '#69f0ae' : (Math.sin(now * 6) > 0 ? '#ff9100' : '#ffd54a');
      ctx.beginPath();
      ctx.arc(innerX + v.x * sx, innerY + v.y * sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = 'rgba(92, 62, 114, 0.72)';
    ctx.fillRect(innerX, innerY, innerW, innerH);
  }

  // Player glowing marker
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ff5252';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(innerX + P.x * sx, innerY + P.y * sy, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (o && !G.inSect && !G.inHomestead && !G.inCelestialRealm) {
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(innerX + o.x * sx - 2, innerY + o.y * sy - 2, 4, 4);
  }
  ctx.restore();

  // 8. Virtual joystick visual indicator
  const ps = G.input ? G.input.getJoyAnchor() : null;
  if (ps) {
    ctx.strokeStyle = 'rgba(217, 176, 97, 0.48)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ps.ox, ps.oy, 44, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 209, 102, 0.58)';
    ctx.beginPath(); ctx.arc(ps.x, ps.y, 18, 0, Math.PI * 2); ctx.fill();
  }

  // 9. VLTK 2.0 Dialog Box or Toast Message
  if (G.D) {
    const l = G.D.l[G.D.i];
    const w = Math.min(VW - 24, 510);
    const x0 = VW / 2 - w / 2;
    const y0 = VH - 210;
    drawJxPanel(ctx, x0, y0, w, 122, 10);
    ctx.fillStyle = '#ffe39c';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`✦ ${l[0]}`, x0 + 14, y0 + 24);
    ctx.fillStyle = '#f6eedc';
    ctx.font = '13px system-ui, sans-serif';
    let s = '';
    let ty = y0 + 46;
    for (const k of l[1].split(' ')) {
      if (ctx.measureText(s + k).width > w - 28 && s) {
        ctx.fillText(s, x0 + 14, ty);
        ty += 18;
        s = '';
      }
      s += k + ' ';
    }
    ctx.fillText(s, x0 + 14, ty);
    ctx.fillStyle = '#d9b061';
    ctx.textAlign = 'right';
    ctx.font = '700 11.5px system-ui, sans-serif';
    ctx.fillText('Chạm / E / Space để tiếp ▸', x0 + w - 14, y0 + 110);
  } else if (G.mt > 0) {
    ctx.font = '700 13px system-ui, sans-serif';
    wrapTextBox(ctx, G.msg, VW / 2, VH - 148, Math.min(VW - 40, 380));
  }

  // 10. Live Companion Auto-Train Stats Banner
  const trainSummary = getCompanionAutoTrainSummary(G);
  if (trainSummary) {
    ctx.save();
    ctx.font = '700 11.5px system-ui, sans-serif';
    const tw = Math.min(VW - 24, ctx.measureText(trainSummary).width + 26);
    const bxT = Math.round((VW - tw) / 2);
    const byT = 62;
    drawJxPanel(ctx, bxT, byT, tw, 24, 7);
    ctx.fillStyle = '#a5d6a7';
    ctx.textAlign = 'center';
    ctx.fillText(trainSummary, VW / 2, byT + 16);
    ctx.restore();
  }
}

export function syncSkillButtons(G) {
  const { P, sp, ui } = G;
  if (!P || !ui) return;
  for (let i = 0; i < 7; i++) {
    const sk = getEquippedSkill(P, sp, i);
    const cdVal = (P.cd && P.cd[i]) || 0;
    const empty = !sk;
    const noMp = sk ? P.mp < (sk.c || 0) : false;
    const op = empty || cdVal > 0 || noMp ? '0.45' : '1';
    const b = ui.sb && ui.sb[i];
    if (b) {
      b.hidden = false;
      const label = empty ? '·' : cdVal > 0 ? `${Math.ceil(cdVal)}` : (i === 6 ? 'Q' : `${i + 1}`);
      if (b.dataset.lbl !== label) {
        b.dataset.lbl = label;
        const iconHtml = sk && sk.icon ? `<img class="sk-mini-ico" src="assets/sprites/${sk.icon}.png" alt="">` : '';
        b.innerHTML = `${iconHtml}<span>${label}</span>`;
      }
      b.style.opacity = op;
      b.title = sk ? `${sk.n} (${sk.c || 0} MP · CD ${sk.cd || 4}s)` : 'Ô trống — Bấm K (Võ Học) để gắn chiêu';
    }
    const pcb = ui.pcSb && ui.pcSb[i];
    if (pcb) {
      pcb.hidden = false;
      const lbl = pcb.querySelector('b');
      const shortNm = empty ? 'Trống' : cdVal > 0 ? `${Math.ceil(cdVal)}s` : sk.n.split(' ').slice(0, 2).join(' ');
      if (lbl && lbl.textContent !== shortNm) lbl.textContent = shortNm;
      pcb.style.opacity = op;
      pcb.title = sk ? `${sk.n} — ${sk.rangeLabel || ''} (${sk.c || 0} MP)` : 'Ô trống — Bấm K (Võ Học) để gắn chiêu';
    }
  }
  const hideBreak = P.xp < xpNeed(P.lv) || P.lv >= MAX_LV;
  if (ui.upb) ui.upb.hidden = hideBreak;
  if (ui.pcUpb) ui.pcUpb.hidden = hideBreak;
  if (ui.medb) ui.medb.textContent = P.med ? 'Dừng thiền' : 'Thiền';
  if (ui.mountb) {
    ui.mountb.textContent = P.mounted ? 'Xuống thú' : 'Cưỡi';
    ui.mountb.classList.toggle('mounted-on', !!P.mounted);
  }
  if (ui.pcMountb) {
    const mb = ui.pcMountb.querySelector('b');
    if (mb) mb.textContent = P.mounted ? 'Xuống' : 'Cưỡi';
    ui.pcMountb.classList.toggle('mounted-on', !!P.mounted);
  }
  if (ui.potb) ui.potb.textContent = `Đan ${P.pot}`;
  if (ui.pcPotb) { const b = ui.pcPotb.querySelector('b'); if (b) b.textContent = `Đan ${P.pot}`; }
  if (ui.profBtn) ui.profBtn.textContent = (P.statPts || 0) > 0 ? `👤+${P.statPts}` : '👤';
  if (ui.ctrlModeBtn) ui.ctrlModeBtn.textContent = G.controlMode === 'pc' ? '🖥 PC' : '📱 Mobile';
  if (ui.compb) {
    ui.compb.hidden = !G.companions || G.companions.length === 0;
    if (!ui.compb.hidden) ui.compb.textContent = G.compMode === 'follow' ? '🤝' : '✋';
  }
}
