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
import { audio } from '../core/audio.js';

let _cachedSafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
function refreshSafeInsets() {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return;
  const cs = getComputedStyle(document.documentElement);
  _cachedSafeInsets = {
    top: parseFloat(cs.getPropertyValue('--sa-top')) || 0,
    right: parseFloat(cs.getPropertyValue('--sa-right')) || 0,
    bottom: parseFloat(cs.getPropertyValue('--sa-bottom')) || 0,
    left: parseFloat(cs.getPropertyValue('--sa-left')) || 0,
  };
}
if (typeof window !== 'undefined') {
  window.addEventListener('resize', refreshSafeInsets, { passive: true });
  window.addEventListener('orientationchange', refreshSafeInsets, { passive: true });
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', refreshSafeInsets, { once: true });
    } else {
      refreshSafeInsets();
    }
  }
}
function getSafeInsets() {
  return _cachedSafeInsets;
}

function ellipsizeText(ctx, text, maxW) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

// Shared Top-Right Minimap geometry (PC: VLTK 2.0 rect; Mobile: 16:9 circular minimap)
export function getMinimapRect(VW, VH = 390, G = null) {
  if (G && G.controlMode === 'mobile') {
    const sa = getSafeInsets();
    const mmSize = Math.round(Math.max(76, Math.min(96, (VH || 390) * 0.21)));
    const mx = Math.round(VW - Math.max(10, sa.right + 8) - mmSize);
    const my = Math.round(Math.max(8, sa.top + 6));
    return { x: mx, y: my, w: mmSize, h: mmSize, circular: true, r: mmSize / 2 };
  }
  const mw = 184;
  const mh = 112;
  const mx = Math.max(10, VW - mw - 12);
  const my = 52;
  return { x: mx, y: my, w: mw, h: mh, circular: false };
}

// Shared Top-Left Mobile HUD hit targets (Avatar -> Profile, Quest Card -> Quest Log)
export function getMobileHudHitRects(VW, VH, G) {
  const sa = getSafeInsets();
  const left = Math.max(10, sa.left + 8);
  const top = Math.max(8, sa.top + 6);
  const avX = left + 24;
  const avY = top + 24;
  const P = G && G.P;
  const hasBuff = P ? getActiveBuffPills(P).length > 0 : false;
  const qx = left;
  const qy = top + (hasBuff ? 70 : 52);
  const qw = VW <= 720 ? 182 : 224;
  const qh = 38;
  return {
    avatarRect: { x: avX - 24, y: avY - 24, w: 48, h: 48, cx: avX, cy: avY, r: 23 },
    questRect: { x: qx, y: qy, w: qw, h: qh },
  };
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

function drawMobileHUD(ctx, G, VW, VH, now) {
  const { P, sp, cam, dungeon } = G;
  if (!P) return;
  const sa = getSafeInsets();
  const left = Math.max(10, sa.left + 8);
  const top = Math.max(8, sa.top + 6);

  // 1. Objective compass arrow
  const o = getQuestObjective(G);
  if (o && !G.inSect && !G.inHomestead) {
    const d = Math.hypot(o.x - P.x, o.y - P.y);
    const sx = o.x - cam.x;
    const sy = o.y - cam.y - 34 + Math.sin(now * 4) * 3;
    ctx.fillStyle = '#F5C451';
    ctx.strokeStyle = '#0D1624';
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
      ctx.save();
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F4F8FF';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 3;
      ctx.fillText(`${Math.floor(d / 10)}m`, ex - Math.cos(a) * 24, ey - Math.sin(a) * 24 + 4);
      ctx.restore();
    }
  }

  // 2. REGION 1: TOP-LEFT CIRCULAR AVATAR + XP ARC + COMPACT IDENTITY + QUEST CARD
  const avR = 20;
  const avX = left + 24;
  const avY = top + 24;
  const need = xpNeed(P.lv);
  const xpRatio = Math.max(0, Math.min(1, P.xp / Math.max(1, need)));

  ctx.save();
  const avGrad = ctx.createRadialGradient(avX, avY - 4, 3, avX, avY, avR);
  avGrad.addColorStop(0, '#24364d');
  avGrad.addColorStop(1, '#0d1624');
  ctx.fillStyle = avGrad;
  ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.beginPath(); ctx.arc(avX, avY, avR - 1.5, 0, Math.PI * 2); ctx.clip();
  const pSprite = getPlayerOutfitSprite(P, G.gender, G.appearance);
  const pImg = assets.getImage(pSprite);
  if (pImg) {
    ctx.drawImage(pImg, avX - 18, avY - 18, 36, 40);
  } else {
    ctx.fillStyle = sp?.c || '#F5C451';
    ctx.beginPath(); ctx.arc(avX, avY, 11, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Silver-white rim + outer XP arc
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2); ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(avX, avY, avR + 3, 0, Math.PI * 2); ctx.stroke();
  if (xpRatio > 0.005) {
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(avX, avY, avR + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * xpRatio);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // Compact identity block (no opaque rectangle, clean shadow)
  const idX = left + 50;
  const maxW = VW <= 720 ? 132 : 178;
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;

  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#F4F8FF';
  ctx.fillText(ellipsizeText(ctx, `Lv.${P.lv} · ${realmLabel(P.lv)}`, maxW), idX, top + 16);

  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillStyle = '#F5C451';
  ctx.fillText(ellipsizeText(ctx, `ĐH ${computeDaoHanh(P).toLocaleString('vi-VN')} · 💎${P.gold}`, maxW), idX, top + 31);

  const buffPills = getActiveBuffPills(P);
  const hasBuff = buffPills.length > 0;
  if (hasBuff) {
    const buffStr = buffPills.length > 1 ? `${buffPills[0].text} +${buffPills.length - 1}` : buffPills[0].text;
    ctx.font = '700 9.5px system-ui, sans-serif';
    const clippedBuff = ellipsizeText(ctx, buffStr, maxW - 12);
    const pillW = Math.min(maxW, Math.ceil(ctx.measureText(clippedBuff).width) + 12);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(13, 22, 36, 0.58)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(idX, top + 37, pillW, 16, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#E2EEFB';
    ctx.fillText(clippedBuff, idX + 6, top + 48.5);
  }
  ctx.restore();

  // Translucent Quest Card below
  const qx = left;
  const qy = top + (hasBuff ? 70 : 52);
  const qw = VW <= 720 ? 182 : 224;
  const qh = 38;
  const q = MAIN_QUESTS[G.qi];
  const qTitle = G.done ? 'Thần Vực Hỗn Nguyên' : q.n;
  const qSub = G.done
    ? 'Tự do tu luyện & khám phá'
    : G.qs === 0
      ? `Gặp ${NPCS[q.g].nm}`
      : G.qs === 2
        ? `Về gặp ${NPCS[q.g].nm}`
        : `Tiến độ: ${q.t === 'lv' ? P.lv : G.pr}/${q.k}`;

  ctx.save();
  ctx.fillStyle = 'rgba(13, 22, 36, 0.54)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(qx, qy, qw, qh, 6); ctx.fill(); ctx.stroke();

  // Golden diamond icon
  ctx.fillStyle = '#F5C451';
  ctx.beginPath();
  ctx.moveTo(qx + 12, qy + 7.5);
  ctx.lineTo(qx + 16, qy + 11.5);
  ctx.lineTo(qx + 12, qy + 15.5);
  ctx.lineTo(qx + 8, qy + 11.5);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillStyle = '#F5C451';
  ctx.fillText(ellipsizeText(ctx, qTitle, qw - 26), qx + 21, qy + 15);
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.fillStyle = '#E2EEFB';
  ctx.fillText(ellipsizeText(ctx, qSub, qw - 18), qx + 10, qy + 30);
  ctx.restore();

  // 3. REGION 2: TOP-RIGHT CIRCULAR MINIMAP
  const mm = getMinimapRect(VW, VH, G);
  const cx = mm.x + mm.r;
  const cy = mm.y + mm.r;
  const r = mm.r;

  ctx.save();
  ctx.fillStyle = 'rgba(13, 22, 36, 0.72)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  const innerX = mm.x + 2, innerY = mm.y + 2, innerW = mm.w - 4, innerH = mm.h - 4;
  const mapW = G.inSect ? SECT_W : G.inHomestead ? HOMESTEAD_W : G.inCelestialRealm ? CELESTIAL_W : (dungeon ? dungeon.w : WW);
  const mapH = G.inSect ? SECT_H : G.inHomestead ? HOMESTEAD_H : G.inCelestialRealm ? CELESTIAL_H : (dungeon ? dungeon.h : WH);
  const sxMap = innerW / mapW;
  const syMap = innerH / mapH;

  if (G.inSect) {
    ctx.fillStyle = '#264b3b';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#25879c';
    ctx.beginPath();
    ctx.ellipse(innerX + SECT_POND.x * sxMap, innerY + SECT_POND.y * syMap, SECT_POND.rx * sxMap, SECT_POND.ry * syMap, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [loc, col] of [[SECT_LOCS.mainHall, '#F5C451'], [SECT_LOCS.gate, '#F5C451'], [SECT_LOCS.teleport, '#38BDF8']]) {
      ctx.fillStyle = col;
      ctx.fillRect(innerX + loc.x * sxMap - 2, innerY + loc.y * syMap - 2, 4, 4);
    }
  } else if (G.inHomestead) {
    ctx.fillStyle = '#386336';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#26a69a';
    ctx.beginPath();
    ctx.ellipse(innerX + HS_LOCS.pond.x * sxMap, innerY + HS_LOCS.pond.y * syMap, HS_LOCS.pond.rx * sxMap, HS_LOCS.pond.ry * syMap, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F5C451';
    ctx.fillRect(innerX + HS_LOCS.house.x * sxMap - 2.5, innerY + HS_LOCS.house.y * syMap - 2.5, 5, 5);
  } else if (G.inCelestialRealm) {
    ctx.fillStyle = '#181432';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#475569';
    for (const isl of (CELESTIAL_ISLANDS || [])) {
      ctx.beginPath();
      ctx.ellipse(innerX + isl.x * sxMap, innerY + isl.y * syMap, isl.rx * sxMap, isl.ry * syMap, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (!dungeon) {
    for (const reg of REGIONS) {
      ctx.fillStyle = reg.bg;
      ctx.fillRect(innerX + reg.x * sxMap, innerY + reg.y * syMap, reg.w * sxMap, reg.h * syMap);
    }
    for (const v of (G.wildVeins || [])) {
      ctx.fillStyle = v.owner === 'player' ? '#4ADE80' : (Math.sin(now * 6) > 0 ? '#FB923C' : '#F5C451');
      ctx.beginPath();
      ctx.arc(innerX + v.x * sxMap, innerY + v.y * syMap, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = 'rgba(38, 52, 74, 0.85)';
    ctx.fillRect(innerX, innerY, innerW, innerH);
  }

  // Player dot
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(innerX + P.x * sxMap, innerY + P.y * syMap, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (o && !G.inSect && !G.inHomestead && !G.inCelestialRealm) {
    ctx.fillStyle = '#F5C451';
    ctx.fillRect(innerX + o.x * sxMap - 2, innerY + o.y * syMap - 2, 4, 4);
  }
  ctx.restore();

  // Crisp silver-white circular rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // 4. REGION 3: BOTTOM-CENTER SLIM HP / MP BAR + SPIRIT RING PILL
  const barW = Math.round(Math.max(148, Math.min(236, VW * 0.23)));
  const barX = Math.round(VW / 2 - barW / 2);
  const barY = Math.round(VH - Math.max(20, sa.bottom + 16));
  const hpRatio = Math.max(0, Math.min(1, P.hp / Math.max(1, P.mhp)));
  const mpRatio = Math.max(0, Math.min(1, P.mp / Math.max(1, P.mmp)));

  ctx.save();
  // Spirit Ring count pill on left tip
  const ringsArr = Array.isArray(P.rings) ? P.rings : [];
  const ringsCount = ringsArr.filter(Boolean).length;
  const maxRings = ringsArr.length || 7;
  const ringTxt = `${ringsCount}/${maxRings}`;
  ctx.font = '700 9.5px system-ui, sans-serif';
  const ringPillW = Math.max(26, Math.ceil(ctx.measureText(ringTxt).width) + 10);
  const ringPillX = barX - ringPillW - 6;
  ctx.fillStyle = 'rgba(13, 22, 36, 0.68)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(ringPillX, barY - 2, ringPillW, 15, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#F5C451';
  ctx.textAlign = 'center';
  ctx.fillText(ringTxt, ringPillX + ringPillW / 2, barY + 8.5);

  // Slim 8px HP bar
  ctx.fillStyle = 'rgba(13, 22, 36, 0.68)';
  ctx.beginPath(); ctx.roundRect(barX, barY, barW, 8, 4); ctx.fill();
  if (hpRatio > 0.002) {
    const hpGrad = ctx.createLinearGradient(barX, barY, barX, barY + 8);
    if (hpRatio < 0.28) {
      hpGrad.addColorStop(0, '#F87171');
      hpGrad.addColorStop(1, '#DC2626');
    } else {
      hpGrad.addColorStop(0, '#4ADE80');
      hpGrad.addColorStop(1, '#16A34A');
    }
    ctx.fillStyle = hpGrad;
    ctx.beginPath(); ctx.roundRect(barX + 1, barY + 1, Math.max(2, (barW - 2) * hpRatio), 6, 3); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(barX, barY, barW, 8, 4); ctx.stroke();

  // Ultra-slim 3px MP bar underneath
  ctx.fillStyle = 'rgba(13, 22, 36, 0.65)';
  ctx.beginPath(); ctx.roundRect(barX, barY + 10, barW, 3, 1.5); ctx.fill();
  if (mpRatio > 0.002) {
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath(); ctx.roundRect(barX, barY + 10, Math.max(2, barW * mpRatio), 3, 1.5); ctx.fill();
  }

  // Numeric HP label centered just above slim bar
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = '#F4F8FF';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fillText(`${Math.ceil(P.hp)}/${P.mhp}`, VW / 2, barY - 4);
  ctx.restore();

  // 5. Safe Banners (Wild Spirit Vein & Auto-Train)
  const wv = getPlayerWildVein(G);
  if (wv) {
    const vbw = Math.min(220, Math.max(150, VW - 380));
    const vbx = Math.round(VW / 2 - vbw / 2);
    const vby = 46;
    ctx.save();
    ctx.fillStyle = 'rgba(13, 22, 36, 0.78)';
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(vbx, vby, vbw, 40, 7); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '700 10.5px system-ui, sans-serif';
    if (wv.owner === 'player') {
      ctx.fillStyle = '#4ADE80';
      ctx.fillText(ellipsizeText(ctx, `Địa Mạch (+200% TV) · ${wv.occupants}/${WILD_MAX_SLOTS}`, vbw - 12), VW / 2, vby + 16);
      ctx.fillStyle = '#F4F8FF';
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText(wv.state === 'contested' ? '⚠ Đang bị tập kích!' : 'Thiền để tu luyện nhanh!', VW / 2, vby + 31);
    } else {
      const label = wv.state === 'contested'
        ? `⚠ Giao tranh! (${wv.captureProg.toFixed(0)}/${WILD_CAPTURE_TIME}s)`
        : `Chiếm Địa Mạch: ${wv.captureProg.toFixed(1)}/${WILD_CAPTURE_TIME}s`;
      ctx.fillStyle = wv.state === 'contested' ? '#F87171' : '#F5C451';
      ctx.fillText(ellipsizeText(ctx, label, vbw - 12), VW / 2, vby + 15);
      const rProg = Math.max(0, Math.min(1, wv.captureProg / Math.max(1, WILD_CAPTURE_TIME)));
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath(); ctx.roundRect(vbx + 10, vby + 23, vbw - 20, 8, 4); ctx.fill();
      ctx.fillStyle = wv.state === 'contested' ? '#EF4444' : '#F5C451';
      ctx.beginPath(); ctx.roundRect(vbx + 10, vby + 23, Math.max(2, (vbw - 20) * rProg), 8, 4); ctx.fill();
    }
    ctx.restore();
  }

  const trainSummary = getCompanionAutoTrainSummary(G);
  if (trainSummary) {
    ctx.save();
    ctx.font = '700 10.5px system-ui, sans-serif';
    const maxTw = Math.max(150, Math.min(240, VW - 360));
    const clippedTrain = ellipsizeText(ctx, trainSummary, maxTw - 16);
    const tw = Math.min(maxTw, Math.ceil(ctx.measureText(clippedTrain).width) + 18);
    const bxT = Math.round((VW - tw) / 2);
    const byT = wv ? 92 : 46;
    ctx.fillStyle = 'rgba(13, 22, 36, 0.78)';
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(bxT, byT, tw, 22, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#86EFAC';
    ctx.textAlign = 'center';
    ctx.fillText(clippedTrain, VW / 2, byT + 14.5);
    ctx.restore();
  }

  // 6. Absorption progress bar
  if (P.absorbing) {
    const ab = P.absorbing;
    const abw = 200;
    const abx = VW / 2 - abw / 2;
    const aby = VH / 2 - 58;
    drawJxBar(ctx, abx, aby, abw, 14, ab.timer, ab.dur, ab.risky ? '#EF4444' : '#F5C451', ab.risky ? '#991B1B' : '#B45309');
    ctx.fillStyle = '#F4F8FF';
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ab.risky ? '⚠ Đang hấp thụ (nguy hiểm)...' : 'Đang hấp thụ Hồn Hoàn...', VW / 2, aby - 6);
  }

  // 7. Virtual joystick visual indicator
  const ps = G.input ? G.input.getJoyAnchor() : null;
  if (ps) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ps.ox, ps.oy, 44, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(245, 196, 81, 0.52)';
    ctx.beginPath(); ctx.arc(ps.x, ps.y, 18, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 8. Safe Dialog Box (dynamic height) or Toast
  if (G.D) {
    const l = G.D.l[G.D.i];
    const w = VW < 520 ? VW - 28 : Math.min(VW - 256, 410);
    ctx.save();
    ctx.font = '12.5px system-ui, sans-serif';
    const lines = [];
    let s = '';
    for (const k of String(l[1] || '').split(' ')) {
      if (ctx.measureText(s + k).width > w - 28 && s) {
        lines.push(s.trimEnd());
        s = '';
      }
      s += k + ' ';
    }
    if (s.trim()) lines.push(s.trimEnd());
    const dh = Math.max(106, 46 + lines.length * 18 + 26);
    const x0 = Math.max(12, Math.min((VW - w) / 2, VW - 246 - w));
    const y0 = Math.max(104, Math.round((VH - dh) / 2));

    ctx.fillStyle = 'rgba(13, 22, 36, 0.90)';
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, dh, 10); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#F5C451';
    ctx.font = '800 13.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`✦ ${l[0]}`, x0 + 14, y0 + 23);

    ctx.fillStyle = '#F4F8FF';
    ctx.font = '12.5px system-ui, sans-serif';
    lines.forEach((ln, idx) => ctx.fillText(ln, x0 + 14, y0 + 46 + idx * 18));

    ctx.fillStyle = '#F5C451';
    ctx.textAlign = 'right';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('Chạm / E / Space để tiếp ▸', x0 + w - 14, y0 + dh - 12);
    ctx.restore();
  } else if (G.mt > 0) {
    ctx.save();
    ctx.font = '700 12px system-ui, sans-serif';
    const maxToastW = Math.min(Math.max(160, VW - 280), 320);
    const ws = String(G.msg || '').split(' ');
    let l = '';
    const ls = [];
    for (const k of ws) {
      if (ctx.measureText(l + k).width > maxToastW && l) { ls.push(l.trimEnd()); l = ''; }
      l += k + ' ';
    }
    if (l.trim()) ls.push(l.trimEnd());
    const bw = maxToastW + 24;
    const bh = ls.length * 17 + 12;
    const bx = VW / 2 - bw / 2;
    const by = VH - 62 - bh + 18;
    ctx.fillStyle = 'rgba(13, 22, 36, 0.84)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F4F8FF';
    ctx.textAlign = 'center';
    ls.forEach((txt, i) => ctx.fillText(txt, VW / 2, by + 18 + i * 17));
    ctx.restore();
  }
}

export function drawHUD(ctx, G, VW, VH, now) {
  const { P, sp, cam, dungeon } = G;
  if (!P) return;
  if (G.controlMode === 'mobile') {
    drawMobileHUD(ctx, G, VW, VH, now);
    return;
  }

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
      const shortName = empty ? 'Trống' : sk.n.split(' ').slice(0, 2).join(' ');
      if (b.dataset.lbl !== label || b.dataset.skname !== shortName) {
        b.dataset.lbl = label;
        b.dataset.skname = shortName;
        const iconHtml = sk && sk.icon ? `<img class="sk-mini-ico" src="assets/sprites/${sk.icon}.png" alt="">` : '';
        b.innerHTML = `${iconHtml}<span class="sk-cd">${label}</span><span class="sk-name">${shortName}</span>`;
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
  document.querySelectorAll('[data-k="u"]').forEach((el) => { el.hidden = hideBreak; });
  document.querySelectorAll('[data-k="mount"]').forEach((el) => {
    el.classList.toggle('mounted-on', !!P.mounted);
    const lblEl = el.querySelector('.btn-lbl') || el.querySelector('b');
    if (lblEl) lblEl.textContent = P.mounted ? 'Xuống' : 'Cưỡi';
    else if (el.closest('#L')) el.textContent = P.mounted ? 'Xuống thú' : 'Cưỡi';
  });
  document.querySelectorAll('[data-k="m"]').forEach((el) => {
    el.classList.toggle('is-active', !!P.med);
    const lblEl = el.querySelector('.btn-lbl');
    if (lblEl) lblEl.textContent = P.med ? 'Dừng thiền' : 'Thiền';
    else if (el.closest('#L')) el.textContent = P.med ? 'Dừng thiền' : 'Thiền';
  });
  document.querySelectorAll('[data-k="p"]').forEach((el) => {
    const badge = el.querySelector('.hud-badge');
    if (badge) {
      badge.textContent = P.pot > 0 ? String(P.pot) : '';
    } else {
      const bEl = el.querySelector('b');
      if (bEl) bEl.textContent = `Đan ${P.pot}`;
      else if (el.closest('#L')) el.textContent = `Đan ${P.pot}`;
    }
  });
  document.querySelectorAll('[data-k="mute"]').forEach((el) => {
    const lblEl = el.querySelector('.btn-lbl');
    if (lblEl) lblEl.textContent = audio.muted ? 'Âm: Tắt' : 'Âm: Bật';
    else if (el.classList.contains('pc-only')) el.textContent = audio.muted ? '🔇' : '🔊';
  });
  const pts = P.statPts || 0;
  document.querySelectorAll('[data-k="profile"]').forEach((el) => {
    const badge = el.querySelector('.hud-badge');
    if (badge) badge.textContent = pts > 0 ? `+${pts}` : '';
  });
  if (ui.profBtn) ui.profBtn.textContent = pts > 0 ? `👤+${pts}` : '👤';
  document.querySelectorAll('[data-k="ctrlMode"]').forEach((el) => {
    const lblEl = el.querySelector('.btn-lbl');
    if (lblEl) lblEl.textContent = G.controlMode === 'pc' ? 'Chế độ: PC' : 'Chế độ: Mobile';
  });
  if (ui.ctrlModeBtn) ui.ctrlModeBtn.textContent = G.controlMode === 'pc' ? '🖥 PC' : '📱 Mobile';
  const hideComp = !G.companions || G.companions.length === 0;
  document.querySelectorAll('[data-k="comp"]').forEach((el) => {
    el.hidden = hideComp;
    if (!hideComp) {
      const lblEl = el.querySelector('.btn-lbl');
      if (lblEl) lblEl.textContent = G.compMode === 'follow' ? 'Theo sát' : 'Đứng chờ';
      else el.textContent = G.compMode === 'follow' ? '🤝' : '✋';
    }
  });
}
