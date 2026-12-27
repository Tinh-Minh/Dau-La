import { getCompanionAutoTrainSummary } from '../systems/companionTrain.js';
import { hasRootBoneInjury } from '../systems/rootBoneSystem.js';
import { getBuffBadgesForEntity } from '../systems/supportBuffSystem.js';
import { getEquippedSkill, checkSkillWeaponRequirement } from '../systems/skillLoadout.js';
import { WW, WH, MAX_LV, realmLabel, xpNeed } from '../config/constants.js';
import { SECT_W, SECT_H, SECT_LOCS, SECT_POND, SECT_BRIDGES, HOMESTEAD_W, HOMESTEAD_H, HS_LOCS } from './privateMaps.js';
import { CELESTIAL_W, CELESTIAL_H, CELESTIAL_ISLANDS } from '../systems/celestialRealm.js';
import { MAIN_QUESTS } from '../config/quests.js';
import { NPCS, REGIONS, SEA_ISLETS, WATERS, RIVERS, RIVER_BRIDGES, ROADS, PORTALS } from '../config/worldData.js';
import { getActiveEnvState } from '../systems/biomeWeather.js';
import { getAllOpenWorldSects, isSectShieldActive, getSectBounds } from '../systems/openWorldSect.js';
import { getVisibleRemotePlayers } from '../services/realtimeMultiplayer.js';
import { guardMax, computeDaoHanh } from '../entities/player.js';
import { getQuestObjective } from '../systems/story.js';
import { getPlayerWildVein, WILD_CAPTURE_TIME, WILD_MAX_SLOTS } from '../systems/spiritVein.js';
import { assets, getPlayerOutfitSprite } from '../core/assetLoader.js';
import { getCanonicalLocalPlayerAppearance, getCanonicalAvatarCropRect, CHARACTER_SHEET_META } from './characterAppearanceRegistry.js';
import { getNormalizedSpriteSheet } from './spriteNormalizer.js';
import { getWorldClockInfo, getSyncedWeatherAt } from '../core/worldClock.js';
import { getRegionAt } from '../config/worldData.js';
import { getSmartSaveStatus } from '../core/smartSaveManager.js';
import { audio } from '../core/audio.js';
import { syncPcRightHudDock } from '../systems/pcRightHudDock.js';
import { formatSpiritStonesHud } from '../systems/currencyStore.js';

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
  const isMob = !!(
    (G && G.controlMode === 'mobile') ||
    (typeof document !== 'undefined' && (document.body?.classList.contains('mode-mobile') || document.documentElement?.classList.contains('is-mobile')))
  );
  if (isMob) {
    const sa = getSafeInsets();
    const compact = (VH || 390) <= 380 || VW <= 700;
    const mmSize = compact
      ? Math.round(Math.max(72, Math.min(78, (VH || 360) * 0.19)))
      : Math.round(Math.max(72, Math.min(88, (VH || 390) * 0.195)));
    const mx = Math.round(VW - Math.max(10, sa.right + 8) - mmSize);
    const my = Math.round(Math.max(8, sa.top + 6));
    return { x: mx, y: my, w: mmSize, h: mmSize, circular: true, r: mmSize / 2 };
  }
  if (VW >= 1024) {
    // Classic PC MMORPG Top-Right Minimap anchored cleanly at top: 10px, right: 10px (196x156)
    const mw = 196;
    const mh = 156;
    const mx = Math.max(10, VW - mw - 10);
    const my = 10;
    return { x: mx, y: my, w: mw, h: mh, circular: false };
  }
  const mw = 184;
  const mh = 112;
  const mx = Math.max(10, VW - mw - 12);
  const my = 52;
  return { x: mx, y: my, w: mw, h: mh, circular: false };
}

let _lastSyncedHudCssKey = '';

/**
 * Computes exact non-overlapping top safe zone between Top-Left Player HUD and Top-Right Cluster (`< ⚙️` + Minimap),
 * syncing `--mob-hud-left-w` / `--mob-hud-right-w` CSS custom properties & `G._hudLayoutRects` for DOM/Canvas HUDs.
 */
export function getMobileHudSafeZone(VW, VH, G = null) {
  const sa = getSafeInsets();
  const isMob = !!(
    (G && G.controlMode === 'mobile') ||
    (typeof document !== 'undefined' && (document.body?.classList.contains('mode-mobile') || document.documentElement?.classList.contains('is-mobile'))) ||
    VW <= 960 ||
    VH <= 520
  );

  // 1. Exact Top-Left Player Status Plate bounds
  let playerHudRect;
  if (isMob) {
    const left = Math.max(10, sa.left + 8);
    const top = Math.max(8, sa.top + 6);
    const plateScale = VW <= 720 ? 0.76 : 0.84;
    const w = Math.ceil(328 * plateScale);
    const h = Math.ceil(116 * plateScale);
    playerHudRect = { left, top, right: left + w, bottom: top + h, width: w, height: h };
  } else {
    playerHudRect = { left: 10, top: 8, right: 346, bottom: 126, width: 336, height: 118 };
  }

  // 2. Exact Top-Right Cluster (`#topTools` always-visible top-row buttons + Minimap)
  const mm = getMinimapRect(VW, VH, G);
  let rightLeft = mm.x;
  let rightTop = Math.min(mm.y, 8);
  let rightBottom = mm.y + mm.h;

  if (typeof document !== 'undefined') {
    if (isMob) {
      // Measure ONLY the always-visible top-row buttons (`<`, `⚙️`, and visible Breakthrough pill)
      // — intentionally ignore `#mobileToolsGrid` dropdown so expanding tools doesn't crush the bar!
      const selectors = '#topTools > button.mobile-only:not([hidden])';
      const btns = document.querySelectorAll(selectors);
      let measuredAny = false;
      for (const b of btns) {
        const r = b.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          measuredAny = true;
          if (r.left < rightLeft) rightLeft = r.left;
          if (r.top < rightTop) rightTop = r.top;
          if (r.bottom > rightBottom) rightBottom = r.bottom;
        }
      }
      if (!measuredAny) {
        // Fallback exact geometry when DOM hasn't laid out yet: 8px gap + 28px arrow + 4px gap + 30px gear = 70px
        rightLeft = Math.min(rightLeft, mm.x - 72);
      }
    } else if (VW >= 1024) {
      // Reserve 42px to the left of Minimap for #pcMinimapRail vertical utility bar
      rightLeft = Math.min(rightLeft, mm.x - 42);
    }
  } else if (isMob) {
    rightLeft = Math.min(rightLeft, mm.x - 72);
  }

  const rightClusterRect = {
    left: Math.floor(rightLeft),
    top: Math.floor(rightTop),
    right: VW,
    bottom: Math.ceil(rightBottom),
    width: Math.max(0, VW - Math.floor(rightLeft)),
    height: Math.max(0, Math.ceil(rightBottom) - Math.floor(rightTop)),
  };

  const margin = isMob ? 6 : 12;
  const safeLeft = Math.ceil(playerHudRect.right + margin);
  const safeRight = Math.floor(rightClusterRect.left - margin);
  const safeWidth = Math.max(120, safeRight - safeLeft);
  const rightInset = Math.max(8, VW - safeRight);

  if (typeof document !== 'undefined' && document.documentElement) {
    const key = `${safeLeft}:${rightInset}`;
    if (key !== _lastSyncedHudCssKey) {
      _lastSyncedHudCssKey = key;
      document.documentElement.style.setProperty('--mob-hud-left-w', `${safeLeft}px`);
      document.documentElement.style.setProperty('--mob-hud-right-w', `${rightInset}px`);
    }
  }

  const result = { isMob, playerHudRect, rightClusterRect, minimapRect: mm, safeLeft, safeRight, safeWidth, rightInset };
  if (G) G._hudLayoutRects = result;
  return result;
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

function drawJxBar(ctx, x, y, w, h, v, m, cTop, cBot, text = null, shieldVal = 0) {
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
  // Luminous White/Gold Support Shield Bar Overlay right on HP bar!
  if (shieldVal > 0) {
    const shRatio = Math.max(0.04, Math.min(1, shieldVal / Math.max(1, m)));
    const shW = Math.max(4, (w - 2) * shRatio);
    const sg = ctx.createLinearGradient(x, y, x, y + h);
    sg.addColorStop(0, 'rgba(255, 253, 240, 0.92)');
    sg.addColorStop(0.55, 'rgba(255, 224, 130, 0.85)');
    sg.addColorStop(1, 'rgba(224, 247, 250, 0.88)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, shW, h - 2, 2);
    ctx.fill();
    // Glowing right cap of shield bar
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 1 + shW - 2, y + 1, 2, h - 2);
  }
  ctx.strokeStyle = shieldVal > 0 ? 'rgba(255, 245, 180, 0.92)' : 'rgba(217, 176, 97, 0.45)';
  ctx.lineWidth = shieldVal > 0 ? 1.4 : 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3);
  ctx.stroke();

  if (text) {
    ctx.save();
    ctx.fillStyle = '#fff9eb';
    ctx.font = '700 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 2.2;
    ctx.strokeText(text, x + w / 2, y + h / 2 + 0.5);
    ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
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
  const supBadges = getBuffBadgesForEntity(P);
  for (const sb of supBadges) {
    const lbl = sb.text || sb.label || '';
    if (!lbl) continue;
    pills.push({
      text: `${sb.icon} ${lbl}`,
      bg: sb.bg || 'rgba(18, 52, 42, 0.92)',
      bd: sb.col || sb.color || '#69f0ae',
      fg: '#fffdf4',
    });
  }
  return pills;
}

// Shared Player-Centered Radar Minimap for BOTH PC & Mobile (0 NaN, uniform aspect ratio)
function drawPlayerRadarMinimap(ctx, G, innerX, innerY, innerW, innerH, now, objective, circular = false) {
  const { P, dungeon } = G;
  if (!P) return;
  const pxW = Number.isFinite(P.x) ? P.x : 0;
  const pyW = Number.isFinite(P.y) ? P.y : 0;
  const cx = innerX + innerW / 2;
  const cy = innerY + innerH / 2;

  const mapW = G.inSect ? SECT_W : G.inHomestead ? HOMESTEAD_W : G.inCelestialRealm ? CELESTIAL_W : (dungeon ? (dungeon.w || 1600) : WW);
  const mapH = G.inSect ? SECT_H : G.inHomestead ? HOMESTEAD_H : G.inCelestialRealm ? CELESTIAL_H : (dungeon ? (dungeon.h || 1200) : WH);

  // Uniform radar scale — zoomed right around the player so nearby terrain/coast/NPCs/monsters/portals are crystal clear
  const viewRadius = G.inHomestead
    ? 860
    : G.inSect
      ? 1050
      : dungeon
        ? Math.max(1550, Math.round((dungeon.w || 3600) * 0.42))
        : G.inCelestialRealm
          ? 1450
          : (circular ? 1850 : 2150);
  const scale = Math.max(0.012, Math.min(innerW, innerH) / (viewRadius * 2));

  const halfViewW = (innerW / 2) / scale;
  const halfViewH = (innerH / 2) / scale;
  const camX = mapW <= halfViewW * 2 ? mapW / 2 : pxW;
  const camY = mapH <= halfViewH * 2 ? mapH / 2 : pyW;

  const toX = (wx) => cx + (wx - camX) * scale;
  const toY = (wy) => cy + (wy - camY) * scale;
  const vLeft = camX - halfViewW - 160;
  const vRight = camX + halfViewW + 160;
  const vTop = camY - halfViewH - 160;
  const vBottom = camY + halfViewH + 160;

  ctx.save();
  ctx.beginPath();
  if (circular) ctx.arc(cx, cy, Math.min(innerW, innerH) / 2, 0, Math.PI * 2);
  else ctx.roundRect(innerX, innerY, innerW, innerH, 4);
  ctx.clip();

  if (G.inSect) {
    ctx.fillStyle = '#1b382c';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#264b3b';
    ctx.fillRect(toX(0), toY(0), SECT_W * scale, SECT_H * scale);
    ctx.fillStyle = '#a89a7e';
    ctx.fillRect(toX(1320), toY(400), 160 * scale, 1360 * scale);
    ctx.fillRect(toX(1110), toY(955), 580 * scale, 350 * scale);
    ctx.fillStyle = '#25879c';
    ctx.beginPath();
    ctx.ellipse(toX(SECT_POND.x), toY(SECT_POND.y), SECT_POND.rx * scale, SECT_POND.ry * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe082';
    for (const br of SECT_BRIDGES) ctx.fillRect(toX(br.x) - 2.5, toY(br.y) - 2, 5, 4);
    for (const [loc, col] of [[SECT_LOCS.mainHall, '#ffd54f'], [SECT_LOCS.library, '#80deea'], [SECT_LOCS.training, '#ffb74d'], [SECT_LOCS.garden, '#81c784'], [SECT_LOCS.gate, '#ffd54f'], [SECT_LOCS.teleport, '#4dd0e1']]) {
      ctx.fillStyle = col;
      ctx.fillRect(toX(loc.x) - 3, toY(loc.y) - 3, 6, 6);
    }
  } else if (G.inHomestead) {
    ctx.fillStyle = '#244223';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#386336';
    ctx.fillRect(toX(0), toY(0), HOMESTEAD_W * scale, HOMESTEAD_H * scale);
    ctx.fillStyle = '#795548';
    ctx.fillRect(toX(236), toY(868), 676 * scale, 366 * scale);
    ctx.fillStyle = '#26a69a';
    ctx.beginPath();
    ctx.ellipse(toX(HS_LOCS.pond.x), toY(HS_LOCS.pond.y), HS_LOCS.pond.rx * scale, HS_LOCS.pond.ry * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(toX(HS_LOCS.house.x) - 4, toY(HS_LOCS.house.y) - 3.5, 8, 7);
    ctx.fillStyle = '#a5d6a7';
    ctx.fillRect(toX(HS_LOCS.gate.x) - 3, toY(HS_LOCS.gate.y) - 2.5, 6, 5);
  } else if (G.inCelestialRealm) {
    ctx.fillStyle = '#14112e';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    for (const isl of (CELESTIAL_ISLANDS || [])) {
      ctx.fillStyle = isl.main ? '#8672c9' : '#65579e';
      ctx.beginPath();
      ctx.roundRect(toX(isl.x), toY(isl.y), Math.max(4, isl.w * scale), Math.max(4, isl.h * scale), 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 224, 130, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  } else if (dungeon) {
    ctx.fillStyle = '#120e1b';
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#241c33';
    ctx.fillRect(toX(0), toY(0), mapW * scale, mapH * scale);

    // Draw carved rooms & connecting corridors clearly on minimap!
    for (const c of (dungeon.corridors || [])) {
      ctx.fillStyle = '#3c3152';
      ctx.fillRect(toX(c.x), toY(c.y), Math.max(2, c.w * scale), Math.max(2, c.h * scale));
    }
    for (const rm of (dungeon.rooms || [])) {
      ctx.fillStyle = rm.kind === 'boss' ? '#4a2a38' : '#43365c';
      ctx.fillRect(toX(rm.x), toY(rm.y), Math.max(3, rm.w * scale), Math.max(3, rm.h * scale));
      ctx.strokeStyle = rm.kind === 'boss' ? '#f59e0b' : 'rgba(218, 192, 132, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(toX(rm.x), toY(rm.y), Math.max(3, rm.w * scale), Math.max(3, rm.h * scale));
    }
    // Solid stone divider walls
    ctx.fillStyle = '#140f1d';
    for (const wl of (dungeon.walls || [])) {
      ctx.fillRect(toX(wl.x), toY(wl.y), Math.max(1, wl.w * scale), Math.max(1, wl.h * scale));
    }
    // Cyan Exit-to-City portal on West Start Sanctuary
    if (dungeon.exit) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(toX(dungeon.exit.x), toY(dungeon.exit.y), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Golden Next-Floor Teleport Gate on Boss Arena once Boss dies!
    if (dungeon.nextFloorGate && dungeon.nextFloorGate.open) {
      const gx = toX(dungeon.nextFloorGate.x), gy = toY(dungeon.nextFloorGate.y);
      ctx.fillStyle = Math.sin(now * 7) > 0 ? '#fde047' : '#f59e0b';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(gx, gy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Unopened Treasure Chests
    if (Array.isArray(dungeon.chests)) {
      for (const ch of dungeon.chests) {
        if (ch.opened) continue;
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(toX(ch.x) - 2, toY(ch.y) - 2, 4, 4);
      }
    }
    // Monsters (red dots) & Floor/Final Boss (bright skull/crimson beacon!)
    for (const e of (G.E || [])) {
      if (!e || e.dead) continue;
      if (e.boss) {
        const bx = toX(e.x), by = toY(e.y);
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = e.elite ? '#fb923c' : '#ef5350';
        ctx.beginPath();
        ctx.arc(toX(e.x), toY(e.y), e.elite ? 2.2 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // OVERWORLD: Deep Ocean + Genshin Coastlines/Beaches + Continents + Rivers + Roads + Cities + Portals + Entities
    ctx.fillStyle = '#0e4c73';
    ctx.fillRect(innerX, innerY, innerW, innerH);

    for (const r of REGIONS) {
      if (r.x + r.w < vLeft || r.x > vRight || r.y + r.h < vTop || r.y > vBottom) continue;
      if (Array.isArray(r.landPoly) && r.landPoly.length >= 3) {
        ctx.save();
        ctx.beginPath();
        r.landPoly.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(toX(pt[0]), toY(pt[1])) : ctx.lineTo(toX(pt[0]), toY(pt[1]))));
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(72, 202, 228, 0.65)';
        ctx.lineWidth = Math.max(4, 180 * scale);
        ctx.stroke();
        ctx.strokeStyle = '#e9d399';
        ctx.lineWidth = Math.max(2.2, 85 * scale);
        ctx.stroke();
        ctx.fillStyle = r.bg;
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = r.bg;
        ctx.fillRect(toX(r.x), toY(r.y), r.w * scale, r.h * scale);
      }
    }

    // Stepping-Stone & Coastal Islets on Radar Minimap
    for (const isl of (SEA_ISLETS || [])) {
      if (isl.cx + isl.rx < vLeft || isl.cx - isl.rx > vRight || isl.cy + isl.ry < vTop || isl.cy - isl.ry > vBottom) continue;
      ctx.fillStyle = '#ead496';
      ctx.strokeStyle = 'rgba(72, 206, 228, 0.72)';
      ctx.lineWidth = Math.max(1.5, 45 * scale);
      ctx.beginPath();
      ctx.ellipse(toX(isl.cx), toY(isl.cy), Math.max(2.6, isl.rx * scale), Math.max(2.6, isl.ry * scale), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#1b8ab3';
    for (const w of (WATERS || [])) {
      if (w.x + w.w < vLeft || w.x > vRight || w.y + w.h < vTop || w.y > vBottom) continue;
      ctx.fillRect(toX(w.x), toY(w.y), Math.max(1.5, w.w * scale), Math.max(1.5, w.h * scale));
    }

    // Inland Rivers & Walkable Bridges on Radar Minimap
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const riv of (RIVERS || [])) {
      if (riv.maxX < vLeft || riv.minX > vRight || riv.maxY < vTop || riv.minY > vBottom) continue;
      ctx.strokeStyle = riv.color || '#2498ba';
      ctx.lineWidth = Math.max(2, riv.width * scale);
      ctx.beginPath();
      riv.pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(toX(pt[0]), toY(pt[1])) : ctx.lineTo(toX(pt[0]), toY(pt[1]))));
      ctx.stroke();
    }
    ctx.fillStyle = '#fde047';
    for (const br of (RIVER_BRIDGES || [])) {
      if (br.x < vLeft || br.x > vRight || br.y < vTop || br.y > vBottom) continue;
      ctx.fillRect(toX(br.x) - 2.5, toY(br.y) - 2.5, 5, 5);
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(214, 188, 138, 0.72)';
    ctx.lineWidth = Math.max(1.4, 54 * scale);
    ctx.lineCap = 'round';
    for (const rd of (ROADS || [])) {
      if (Math.max(rd.x1, rd.x2) < vLeft || Math.min(rd.x1, rd.x2) > vRight || Math.max(rd.y1, rd.y2) < vTop || Math.min(rd.y1, rd.y2) > vBottom) continue;
      ctx.beginPath();
      ctx.moveTo(toX(rd.x1), toY(rd.y1));
      ctx.lineTo(toX(rd.x2), toY(rd.y2));
      ctx.stroke();
    }

    for (const r of REGIONS) {
      const c = r.cityRect;
      if (!c || c.x + c.w < vLeft || c.x > vRight || c.y + c.h < vTop || c.y > vBottom) continue;
      ctx.fillStyle = 'rgba(227, 211, 173, 0.45)';
      ctx.strokeStyle = '#f5c451';
      ctx.lineWidth = 1.1;
      ctx.fillRect(toX(c.x), toY(c.y), Math.max(4, c.w * scale), Math.max(4, c.h * scale));
      ctx.strokeRect(toX(c.x), toY(c.y), Math.max(4, c.w * scale), Math.max(4, c.h * scale));
    }

    for (const p of (PORTALS || [])) {
      if (p.x < vLeft || p.x > vRight || p.y < vTop || p.y > vBottom) continue;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      const px = toX(p.x), py = toY(p.y);
      ctx.moveTo(px, py - 3.2);
      ctx.lineTo(px + 3.2, py);
      ctx.lineTo(px, py + 3.2);
      ctx.lineTo(px - 3.2, py);
      ctx.closePath();
      ctx.fill();
    }

    // 4-Tier Open-World Sect Compound on Radar Minimap (rectangular terraced footprint + flashing swords if under siege!)
    for (const s of getAllOpenWorldSects()) {
      const b = getSectBounds(s);
      if (b.right < vLeft || b.left > vRight || b.bottom < vTop || b.top > vBottom) continue;
      const rx = toX(b.left), ry = toY(b.top);
      const rw = Math.max(8, b.w * scale), rh = Math.max(10, b.h * scale);
      const sx = toX(s.center_x), sy = toY(s.center_y);
      const underSiege = !!(s.capturer_user_id || s.gate_hp < s.gate_max_hp || s.siege_vulnerable);
      ctx.save();
      ctx.fillStyle = underSiege ? 'rgba(239, 68, 68, 0.30)' : 'rgba(245, 196, 81, 0.28)';
      ctx.strokeStyle = underSiege && Math.sin(now * 8) > 0 ? '#ef4444' : '#f5c451';
      ctx.lineWidth = 1.4;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = underSiege ? '#ff5252' : '#fde047';
      ctx.font = '800 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(underSiege ? '⚔' : '🏯', sx, sy + 3);
      ctx.restore();
    }

    for (const v of (G.wildVeins || [])) {
      if (v.x < vLeft || v.x > vRight || v.y < vTop || v.y > vBottom) continue;
      ctx.fillStyle = v.owner === 'player' ? '#4ADE80' : (Math.sin(now * 6) > 0 ? '#FB923C' : '#F5C451');
      ctx.beginPath();
      ctx.arc(toX(v.x), toY(v.y), 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#a7f3d0';
    for (const n of (NPCS || [])) {
      if (n.x < vLeft || n.x > vRight || n.y < vTop || n.y > vBottom) continue;
      ctx.beginPath();
      ctx.arc(toX(n.x), toY(n.y), 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const e of (G.E || [])) {
      if (!e || e.dead) continue;
      if (e.x < vLeft || e.x > vRight || e.y < vTop || e.y > vBottom) continue;
      if (e.t === 'guard') {
        ctx.fillStyle = '#93c5fd';
        ctx.fillRect(toX(e.x) - 1.2, toY(e.y) - 1.2, 2.4, 2.4);
      } else if (e.t === 'npc' && !e.hostile) {
        continue;
      } else {
        ctx.fillStyle = e.boss ? '#ff6e40' : (e.elite ? '#ffb74d' : '#ef5350');
        ctx.beginPath();
        ctx.arc(toX(e.x), toY(e.y), e.boss ? 3.2 : (e.elite ? 2.4 : 1.7), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const remotes = getVisibleRemotePlayers ? getVisibleRemotePlayers(G) : [];
    for (const rp of (remotes || [])) {
      if (!Number.isFinite(rp.x) || !Number.isFinite(rp.y)) continue;
      if (rp.x < vLeft || rp.x > vRight || rp.y < vTop || rp.y > vBottom) continue;
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(toX(rp.x), toY(rp.y), 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Subtle radar ring around player
  const pScreenX = toX(pxW);
  const pScreenY = toY(pyW);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(pScreenX, pScreenY, Math.min(innerW, innerH) * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  // Quest Objective Marker (inside radar OR pinned directional pointer on edge)
  if (objective && !G.inSect && !G.inHomestead && !G.inCelestialRealm && Number.isFinite(objective.x) && Number.isFinite(objective.y)) {
    const ox = toX(objective.x);
    const oy = toY(objective.y);
    const dx = ox - cx;
    const dy = oy - cy;
    const maxRx = innerW / 2 - 6;
    const maxRy = innerH / 2 - 6;
    const inView = circular
      ? Math.hypot(dx, dy) <= Math.min(maxRx, maxRy)
      : (Math.abs(dx) <= maxRx && Math.abs(dy) <= maxRy);
    if (inView) {
      ctx.fillStyle = '#F5C451';
      ctx.strokeStyle = '#1b1208';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ox, oy, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const ang = Math.atan2(dy, dx);
      const rad = circular
        ? Math.min(maxRx, maxRy)
        : Math.min(maxRx / Math.max(0.01, Math.abs(Math.cos(ang))), maxRy / Math.max(0.01, Math.abs(Math.sin(ang))));
      const ex = cx + Math.cos(ang) * Math.max(8, rad - 2);
      const ey = cy + Math.sin(ang) * Math.max(8, rad - 2);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = '#F5C451';
      ctx.strokeStyle = '#1b1208';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(4.5, 0);
      ctx.lineTo(-3.5, -3.2);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-3.5, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Active GTA World Map Waypoint on Minimap Radar (pulsing pin in view OR golden rim arrow!)
  if (G.mapWaypoint && !G.inSect && !G.inHomestead && !G.inCelestialRealm && !dungeon && Number.isFinite(G.mapWaypoint.x) && Number.isFinite(G.mapWaypoint.y)) {
    const wx = toX(G.mapWaypoint.x);
    const wy = toY(G.mapWaypoint.y);
    const dx = wx - cx;
    const dy = wy - cy;
    const maxRx = innerW / 2 - 6;
    const maxRy = innerH / 2 - 6;
    const inView = circular
      ? Math.hypot(dx, dy) <= Math.min(maxRx, maxRy)
      : (Math.abs(dx) <= maxRx && Math.abs(dy) <= maxRy);
    if (inView) {
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(pScreenX, pScreenY);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#7C1D12';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(wx, wy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      const ang = Math.atan2(dy, dx);
      const rad = circular
        ? Math.min(maxRx, maxRy)
        : Math.min(maxRx / Math.max(0.01, Math.abs(Math.cos(ang))), maxRy / Math.max(0.01, Math.abs(Math.sin(ang))));
      const ex = cx + Math.cos(ang) * Math.max(8, rad - 2);
      const ey = cy + Math.sin(ang) * Math.max(8, rad - 2);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#7C1D12';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(5.6, 0);
      ctx.lineTo(-4.0, -4.0);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-4.0, 4.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // Player directional beacon (always dead-center!)
  const faceAng = Number.isFinite(P.face) ? P.face : 0;
  ctx.save();
  ctx.translate(pScreenX, pScreenY);
  ctx.rotate(faceAng);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(5.6, 0);
  ctx.lineTo(-4.0, -3.6);
  ctx.lineTo(-2.0, 0);
  ctx.lineTo(-4.0, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawMapWaypointEdgeArrow(ctx, G, VW, VH, now) {
  const wp = G.mapWaypoint;
  if (!wp || !G.P || G.dungeon || G.inSect || G.inHomestead || G.inCelestialRealm) return;
  const d = Math.hypot(wp.x - G.P.x, wp.y - G.P.y);
  const sx = wp.x - G.cam.x;
  const sy = wp.y - G.cam.y - 26 + Math.sin(now * 5) * 4;
  ctx.save();
  if (sx > 28 && sx < VW - 28 && sy > 28 && sy < VH - 28) {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#7C1D12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy - 8, 7, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(sx, sy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 2.6;
    const lbl = `📍 ${wp.label} · ${Math.floor(d / 10)}m`;
    ctx.strokeText(lbl, sx, sy - 20);
    ctx.fillText(lbl, sx, sy - 20);
  } else {
    const a = Math.atan2(sy - VH / 2, sx - VW / 2);
    const k = Math.min((VW / 2 - 36) / Math.abs(Math.cos(a) || 1e-6), (VH / 2 - 36) / Math.abs(Math.sin(a) || 1e-6));
    const ex = VW / 2 + Math.cos(a) * k;
    const ey = VH / 2 + Math.sin(a) * k;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(a);
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#7C1D12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-9, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-9, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const lx = ex - Math.cos(a) * 34;
    const ly = ey - Math.sin(a) * 28 + 4;
    const txt = `📍 ${Math.floor(d / 10)}m`;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(20, 12, 4, 0.9)';
    ctx.lineWidth = 3;
    ctx.strokeText(txt, lx, ly);
    ctx.fillStyle = '#FEF08A';
    ctx.fillText(txt, lx, ly);
  }
  ctx.restore();
}

function drawMobileHUD(ctx, G, VW, VH, now) {
  const { P, sp, cam, dungeon } = G;
  if (!P) return;
  const sa = getSafeInsets();
  const left = Math.max(10, sa.left + 8);
  const top = Math.max(8, sa.top + 6);

  // 1. Objective compass arrow + GTA Waypoint arrow
  drawMapWaypointEdgeArrow(ctx, G, VW, VH, now);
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
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 2.6;
      ctx.strokeText(`${Math.floor(d / 10)}m`, ex - Math.cos(a) * 24, ey - Math.sin(a) * 24 + 4);
      ctx.fillStyle = '#F4F8FF';
      ctx.fillText(`${Math.floor(d / 10)}m`, ex - Math.cos(a) * 24, ey - Math.sin(a) * 24 + 4);
      ctx.restore();
    }
  }

  // 2. REGION 1: TOP-LEFT PC-STYLE VLTK 2.0 PORTRAIT & HP/MP/XP/KHINH CÔNG STATUS PLATE (Scaled cleanly for 16:9 mobile)
  const plateScale = VW <= 720 ? 0.76 : 0.84;
  const pwRaw = 328;
  const phRaw = 116;
  const need = xpNeed(P.lv, P);

  ctx.save();
  ctx.translate(left, top);
  ctx.scale(plateScale, plateScale);

  drawJxPanel(ctx, 0, 0, pwRaw, phRaw, 9);

  // Portrait Medallion
  const avX = 36, avY = 44, avR = 26;
  const avGrad = ctx.createRadialGradient(avX, avY - 4, 4, avX, avY, avR);
  avGrad.addColorStop(0, '#3a2a1e');
  avGrad.addColorStop(1, '#120c08');
  ctx.fillStyle = avGrad;
  ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.beginPath(); ctx.arc(avX, avY, avR - 2, 0, Math.PI * 2); ctx.clip();
  const hudApp = getCanonicalLocalPlayerAppearance(G);
  const pShowImg = assets.getImage(hudApp.showcaseKey);
  const pSheetImg = !pShowImg ? assets.getImage(hudApp.sheetKey) : null;
  if (pShowImg) {
    const r = getCanonicalAvatarCropRect(pShowImg);
    ctx.drawImage(pShowImg, r.sx, r.sy, r.sw, r.sh, avX - 25, avY - 24, 50, 50);
  } else if (pSheetImg) {
    const norm = getNormalizedSpriteSheet(pSheetImg, { ...CHARACTER_SHEET_META, nativeFacing: hudApp.nativeFacing, flipFrames: hudApp.flipFrames });
    if (norm && norm.canvas) {
      ctx.drawImage(norm.canvas, norm.cellW * 0.14, norm.cellH * 0.04, norm.cellW * 0.72, norm.cellH * 0.60, avX - 25, avY - 24, 50, 50);
    }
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
  ctx.font = '800 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Cấp ${P.lv}`, avX, avY + 28, 42);

  // Status Bars (right of portrait — exact PC style)
  const bx = 70;
  const bw = pwRaw - 80;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe39c';
  const titleStr = `${realmLabel(P.lv)} · ${sp.n}`;
  let titleFont = 12;
  ctx.font = `800 ${titleFont}px system-ui, sans-serif`;
  while (titleFont > 9.5 && ctx.measureText(titleStr).width > bw) {
    titleFont -= 0.5;
    ctx.font = `800 ${titleFont}px system-ui, sans-serif`;
  }
  ctx.fillText(titleStr, bx, 18, bw);

  const mobShield = Math.max(0, Math.round(P.shieldHp || 0));
  drawJxBar(ctx, bx, 24, bw, 13, P.hp, P.mhp, '#ef5350', '#991b1b', `${Math.ceil(P.hp)} / ${P.mhp}${mobShield > 0 ? ` 🛡️${mobShield}` : ''}`, mobShield);
  drawJxBar(ctx, bx, 40, bw, 13, P.mp, P.mmp, '#42a5f5', '#0d47a1', `${Math.floor(P.mp)} / ${P.mmp}`);
  drawJxBar(ctx, bx, 56, bw, 11, P.xp, need, '#ffd54f', '#b45309', `Tu Vi ${Math.floor(P.xp)} / ${need}`);

  const halfB = Math.floor((bw - 4) / 2);
  drawJxBar(ctx, bx, 71, halfB, 6, P.st, 100, '#66bb6a', '#1b5e20');
  drawJxBar(ctx, bx + halfB + 4, 71, halfB, 6, P.gq == null ? guardMax(P) : P.gq, guardMax(P), '#4dd0e1', '#006064');
  // Khinh Công Energy Bar (sky-cyan, glows brighter when active!)
  const kcVal = P.khinhCong == null ? 100 : P.khinhCong;
  const kcMax = P.khinhCongMax || 100;
  drawJxBar(
    ctx, bx, 80, bw, 10, kcVal, kcMax,
    P.khinhCongActive ? '#67e8f9' : '#26c6da',
    P.khinhCongActive ? '#0891b2' : '#006064',
    P.khinhCongActive ? `🌪️ Khinh Công ${Math.floor(kcVal)}%` : `Khinh Công ${Math.floor(kcVal)}%`
  );

  const ringsArr = Array.isArray(P.rings) ? P.rings : [];
  const ringsCount = ringsArr.filter(Boolean).length;
  const maxRings = ringsArr.length || 7;
  const ci = getWorldClockInfo(G.worldClock);
  const wxRegM = getRegionAt(P.x, P.y);
  const wxInfoM = getSyncedWeatherAt(wxRegM ? wxRegM.id : 0);
  const ssHudM = getSmartSaveStatus();
  const syncIcoM = ssHudM.syncStatus === 'cloud_synced' ? '☁️' : ssHudM.syncStatus === 'stabilizing' ? '🟡' : (ssHudM.syncStatus === 'session_replaced' || ssHudM.syncStatus === 'auth_expired' || ssHudM.syncStatus === 'disconnected') ? '🔴' : '⏳';
  getMobileHudSafeZone(VW, VH, G);
  ctx.fillStyle = '#e9dcc4';
  ctx.textAlign = 'left';
  const mobLine1 = `Đạo Hạnh ${computeDaoHanh(P).toLocaleString('vi-VN')} · ${ci.icon}${ci.timeText}${wxInfoM.icon} ${syncIcoM}`;
  const mobLine2 = `💎 ${formatSpiritStonesHud(P.gold)} · 🔮 ${P.spiritCrystal || 0} Kim Cương`;
  let mf1 = 8.5;
  ctx.font = `700 ${mf1}px system-ui, sans-serif`;
  while (mf1 > 7 && ctx.measureText(mobLine1).width > bw) { mf1 -= 0.5; ctx.font = `700 ${mf1}px system-ui, sans-serif`; }
  ctx.fillText(mobLine1, bx, 100, bw);
  let mf2 = 8.5;
  ctx.font = `700 ${mf2}px system-ui, sans-serif`;
  while (mf2 > 6.5 && ctx.measureText(mobLine2).width > bw) { mf2 -= 0.5; ctx.font = `700 ${mf2}px system-ui, sans-serif`; }
  ctx.fillText(mobLine2, bx, 111, bw);
  ctx.restore();

  // Active buff pill row + Translucent Quest Card below PC-style Status Plate
  let nextTopY = top + Math.round(phRaw * plateScale) + 4;
  const buffPills = getActiveBuffPills(P);
  if (buffPills.length) {
    ctx.save();
    ctx.font = '700 9px system-ui, sans-serif';
    const maxBw = Math.round(pwRaw * plateScale) + 28;
    let curX = left;
    const shown = buffPills.slice(0, 4);
    for (const bp of shown) {
      const clipped = ellipsizeText(ctx, bp.text, 92);
      const pwPill = Math.ceil(ctx.measureText(clipped).width) + 10;
      if (curX + pwPill > left + maxBw && curX > left) break;
      ctx.fillStyle = bp.bg || 'rgba(13, 22, 36, 0.78)';
      ctx.strokeStyle = bp.bd || 'rgba(255, 217, 125, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(curX, nextTopY, pwPill, 15, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = bp.fg || '#fde68a';
      ctx.textAlign = 'left';
      ctx.fillText(clipped, curX + 5, nextTopY + 10.5);
      curX += pwPill + 4;
    }
    ctx.restore();
    nextTopY += 18;
  }

  // Translucent Quest Card below
  const qx = left;
  const qy = nextTopY;
  const qw = Math.round(pwRaw * plateScale * 0.84);
  const qh = 34;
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

  // Cream-Gold WCAG AAA Environmental Indicator Pill on Mobile (below Quest Card, zero overlap!)
  const envM = getActiveEnvState(G);
  if (envM) {
    const epx = left;
    const epy = qy + qh + 4;
    const epw = qw;
    const eph = 20;
    const isDanger = envM.lightningActive || envM.toxicActive;
    const isCold = envM.coldActive;
    const isHeat = envM.heatActive;
    ctx.save();
    ctx.fillStyle = '#FFFBE2';
    ctx.strokeStyle = isDanger ? '#A31616' : isCold ? '#104B8C' : isHeat ? '#B34700' : '#A88032';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(epx, epy, epw, eph, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1D1409';
    ctx.font = '800 9.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(ellipsizeText(ctx, envM.hudPillText, epw - 12), epx + 6, epy + 13.5);
    ctx.restore();
    G._envPillRect = { x: epx, y: epy, w: epw, h: eph };
  } else {
    G._envPillRect = null;
  }

  // 3. REGION 2: TOP-RIGHT CIRCULAR RADAR MINIMAP (Player-Centered)
  const mm = getMinimapRect(VW, VH, G);
  const cx = mm.x + mm.r;
  const cy = mm.y + mm.r;
  const r = mm.r;

  ctx.save();
  ctx.fillStyle = 'rgba(13, 22, 36, 0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

  drawPlayerRadarMinimap(ctx, G, mm.x + 2, mm.y + 2, mm.w - 4, mm.h - 4, now, o, true);

  // Crisp silver-white circular rim + cardinal N indicator
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffe39c';
  ctx.font = '800 8px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('B', cx, mm.y + 9);
  ctx.restore();

  // Region 4 bottom-center HP bar intentionally removed on Mobile:
  // Status bars are now in Top-Left PC-style plate; #worldChat occupies Bottom-Center cleanly!

  // 5. Safe Banners (Red Sect Siege Emergency Alert, Wild Spirit Vein & Auto-Train)
  if (G._sectEmergencyAlert && G._sectEmergencyAlert.untilMs > Date.now()) {
    const abw = Math.min(VW - 120, 380);
    const abx = Math.round((VW - abw) / 2);
    const aby = 8;
    ctx.save();
    ctx.fillStyle = 'rgba(153, 27, 27, 0.94)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(abx, aby, abw, 28, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '800 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ellipsizeText(ctx, G._sectEmergencyAlert.text, abw - 16), VW / 2, aby + 18);
    ctx.restore();
  }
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
      ctx.fillText(ellipsizeText(ctx, `Địa Mạch (+200% Tu Vi) · ${wv.occupants}/${WILD_MAX_SLOTS}`, vbw - 12), VW / 2, vby + 16);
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
    const byT = (G.dungeon && G.dungeon.isDungeon100) ? 104 : (wv ? 92 : 46);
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

  // 7. Fixed Stationary Virtual Joystick (drawn on Canvas only if dedicated DOM #mobileJoystickZone is absent/hidden)
  const domJoyEl = typeof document !== 'undefined' ? document.getElementById('mobileJoystickZone') : null;
  const domJoyVisible = Boolean(domJoyEl && getComputedStyle(domJoyEl).display !== 'none');
  if (!domJoyVisible) {
    const ps = G.input ? G.input.getJoyAnchor() : null;
    const fixedJoy = G.input && G.input.getFixedJoyCenter
      ? G.input.getFixedJoyCenter()
      : { ox: Math.max(74, Math.min(110, Math.round(VW * 0.11))), oy: Math.round(VH - Math.max(66, Math.min(92, VH * 0.18))) };
    const jOx = ps ? ps.ox : fixedJoy.ox;
    const jOy = ps ? ps.oy : fixedJoy.oy;
    const jKx = ps ? ps.x : fixedJoy.ox;
    const jKy = ps ? ps.y : fixedJoy.oy;
    const joyActive = !!ps;
    ctx.save();
    ctx.fillStyle = joyActive ? 'rgba(13, 22, 36, 0.42)' : 'rgba(13, 22, 36, 0.28)';
    ctx.strokeStyle = joyActive ? 'rgba(245, 196, 81, 0.72)' : 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = joyActive ? 2.2 : 1.6;
    ctx.beginPath(); ctx.arc(jOx, jOy, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = joyActive ? 'rgba(245, 196, 81, 0.78)' : 'rgba(255, 255, 255, 0.42)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(jKx, jKy, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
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
    const by = VH - 118 - bh;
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

  // 1. Objective compass arrow + GTA Waypoint arrow
  drawMapWaypointEdgeArrow(ctx, G, VW, VH, now);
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
  const px = 10, py = 8, pw = 336, ph = 118;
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
  const hudApp = getCanonicalLocalPlayerAppearance(G);
  const pShowImg = assets.getImage(hudApp.showcaseKey);
  const pSheetImg = !pShowImg ? assets.getImage(hudApp.sheetKey) : null;
  if (pShowImg) {
    const r = getCanonicalAvatarCropRect(pShowImg);
    ctx.drawImage(pShowImg, r.sx, r.sy, r.sw, r.sh, avX - 25, avY - 24, 50, 50);
  } else if (pSheetImg) {
    const norm = getNormalizedSpriteSheet(pSheetImg, { ...CHARACTER_SHEET_META, nativeFacing: hudApp.nativeFacing, flipFrames: hudApp.flipFrames });
    if (norm && norm.canvas) {
      ctx.drawImage(norm.canvas, norm.cellW * 0.14, norm.cellH * 0.04, norm.cellW * 0.72, norm.cellH * 0.60, avX - 25, avY - 24, 50, 50);
    }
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
  ctx.font = '800 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Cấp ${P.lv}`, avX, avY + 28, 42);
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

  const need = xpNeed(P.lv, P);
  const pcShield = Math.max(0, Math.round(P.shieldHp || 0));
  drawJxBar(ctx, bx, py + 25, bw, 13, P.hp, P.mhp, '#ef5350', '#991b1b', `${Math.ceil(P.hp)} / ${P.mhp}${pcShield > 0 ? ` 🛡️${pcShield}` : ''}`, pcShield);
  drawJxBar(ctx, bx, py + 41, bw, 13, P.mp, P.mmp, '#42a5f5', '#0d47a1', `${Math.floor(P.mp)} / ${P.mmp}`);
  drawJxBar(ctx, bx, py + 57, bw, 11, P.xp, need, '#ffd54f', '#b45309', `Tu Vi ${Math.floor(P.xp)} / ${need}`);
  // Split Stamina (left) & Guard Qi (right)
  const halfB = Math.floor((bw - 4) / 2);
  drawJxBar(ctx, bx, py + 72, halfB, 6, P.st, 100, '#66bb6a', '#1b5e20');
  drawJxBar(ctx, bx + halfB + 4, py + 72, halfB, 6, P.gq == null ? guardMax(P) : P.gq, guardMax(P), '#4dd0e1', '#006064');
  // Khinh Công Energy Bar (PC HUD)
  const kcVal = P.khinhCong == null ? 100 : P.khinhCong;
  const kcMax = P.khinhCongMax || 100;
  drawJxBar(
    ctx, bx, py + 81, bw, 10, kcVal, kcMax,
    P.khinhCongActive ? '#67e8f9' : '#26c6da',
    P.khinhCongActive ? '#0891b2' : '#006064',
    P.khinhCongActive ? `🌪️ Khinh Công ${Math.floor(kcVal)}/${kcMax} [V]` : `Khinh Công ${Math.floor(kcVal)}/${kcMax} [V]`
  );

  // Currency & Dao Hanh Strip + compact Day/Night Clock pill
  ctx.fillStyle = '#e9dcc4';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const ci = getWorldClockInfo(G.worldClock);
  const wxReg = getRegionAt(P.x, P.y);
  const wxInfo = getSyncedWeatherAt(wxReg ? wxReg.id : 0);
  const ssHud = getSmartSaveStatus();
  const syncTag = ssHud.syncStatus === 'cloud_synced' ? '☁️' : ssHud.syncStatus === 'stabilizing' ? '🟡' : (ssHud.syncStatus === 'session_replaced' || ssHud.syncStatus === 'auth_expired' || ssHud.syncStatus === 'disconnected') ? '🔴' : '⏳';
  getMobileHudSafeZone(VW, VH, G);
  const ltHudStr = formatSpiritStonesHud(P.gold);
  const hudLine1 = `Đạo Hạnh ${computeDaoHanh(P).toLocaleString('vi-VN')} · 🔮 ${P.spiritCrystal || 0} Kim Cương · ${ci.icon}${ci.timeText} ${wxInfo.icon} ${syncTag}`;
  const hudLine2 = `💎 ${ltHudStr}`;
  let stripFont1 = 9;
  ctx.font = `700 ${stripFont1}px system-ui, sans-serif`;
  while (stripFont1 > 7 && ctx.measureText(hudLine1).width > bw) {
    stripFont1 -= 0.5;
    ctx.font = `700 ${stripFont1}px system-ui, sans-serif`;
  }
  ctx.fillText(hudLine1, bx, py + 101, bw);
  let stripFont2 = 9;
  ctx.font = `700 ${stripFont2}px system-ui, sans-serif`;
  while (stripFont2 > 7 && ctx.measureText(hudLine2).width > bw) {
    stripFont2 -= 0.5;
    ctx.font = `700 ${stripFont2}px system-ui, sans-serif`;
  }
  ctx.fillText(hudLine2, bx, py + 112, bw);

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

  // 4. COMPACT QUEST TRACKER SCROLL (Only when PC Right Dock is NOT active — avoids duplicate quest box on PC >= 1024px!)
  // NOTE: Top-Left Character Portrait & Blood/Status Plate above is 100% UNTOUCHED!
  const pcWideRightDock = G.controlMode === 'pc' && VW >= 1024;
  if (!pcWideRightDock) {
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
    nextTopY += 29;
  }

  // 4B. CREAM-GOLD WCAG AAA ENVIRONMENTAL & CLIMATE INDICATOR PILL (PC HUD — hover for full modifiers!)
  const envPC = getActiveEnvState(G);
  if (envPC) {
    const epx = px;
    const epy = nextTopY;
    const epw = pw;
    const eph = 24;
    const isDanger = envPC.lightningActive || envPC.toxicActive;
    const isCold = envPC.coldActive;
    const isHeat = envPC.heatActive;
    ctx.save();
    const eg = ctx.createLinearGradient(epx, epy, epx, epy + eph);
    eg.addColorStop(0, '#FFFCE0');
    eg.addColorStop(1, '#F5E5A4');
    ctx.fillStyle = eg;
    ctx.strokeStyle = isDanger ? '#A31616' : isCold ? '#104B8C' : isHeat ? '#B34700' : '#A88032';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(epx, epy, epw, eph, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1D1409';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(ellipsizeText(ctx, envPC.hudPillText, epw - 16), epx + 8, epy + 16);
    ctx.restore();
    G._envPillRect = { x: epx, y: epy, w: epw, h: eph };

    // Hover Tooltip Detail Card (WCAG AAA Cream-Gold #FFFDF4 + #1D1409 ink)
    const ms = G.input && G.input.mouse;
    const hovering = ms && ms.x >= epx && ms.x <= epx + epw && ms.y >= epy && ms.y <= epy + eph;
    if (hovering && envPC.activeEffects && envPC.activeEffects.length > 0) {
      const tipW = Math.max(epw, 310);
      const lines = [];
      for (const eff of envPC.activeEffects) {
        lines.push(`${eff.icon} ${eff.short}: ${eff.detail}`);
      }
      const tipH = 26 + lines.length * 20;
      const ty = epy + eph + 4;
      ctx.save();
      ctx.fillStyle = '#FFFDF4';
      ctx.strokeStyle = '#A88032';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(epx, ty, tipW, tipH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3B1E06';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`🌍 Môi Trường: ${envPC.zoneTitle} (${envPC.weather.label})`, epx + 10, ty + 17);
      ctx.fillStyle = '#1D1409';
      ctx.font = '600 10.5px system-ui, sans-serif';
      lines.forEach((ln, idx) => {
        ctx.fillText(ellipsizeText(ctx, ln, tipW - 18), epx + 10, ty + 35 + idx * 18);
      });
      ctx.restore();
    }
  } else {
    G._envPillRect = null;
  }

  // 5. Red Sect Siege Emergency Alert & Wild Spirit Vein contest HUD banner
  if (G._sectEmergencyAlert && G._sectEmergencyAlert.untilMs > Date.now()) {
    const abw = Math.min(VW - 180, 520);
    const abx = Math.round((VW - abw) / 2);
    const aby = 64;
    ctx.save();
    ctx.fillStyle = 'rgba(153, 27, 27, 0.94)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(abx, aby, abw, 32, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ellipsizeText(ctx, G._sectEmergencyAlert.text, abw - 20), VW / 2, aby + 20);
    ctx.restore();
  }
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
      ctx.fillText(`Địa Mạch Hoang Dã (+200% Tu Vi) · ${wv.occupants}/${WILD_MAX_SLOTS} người`, VW / 2, vby + 19);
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
  const mm = getMinimapRect(VW, VH, G);
  const mx = mm.x, my = mm.y, mw = mm.w, mh = mm.h;
  const headerH = VW >= 1024 ? 22 : 20;
  const mapY = my + headerH;
  const mapHpx = mh - headerH;
  drawJxPanel(ctx, mx, my, mw, mh, 8);

  // Header Strip: Map Name + Live Coordinates
  ctx.fillStyle = 'rgba(26, 20, 14, 0.94)';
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
          ? `${dungeon.baseName || dungeon.name} (T${dungeon.floor || 1}/${dungeon.maxFloors || 8})`
          : (G.zn || 'Đại Lục');
  ctx.fillStyle = '#ffe8b3';
  ctx.font = dungeon ? '700 9.5px system-ui, sans-serif' : '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const maxTitleW = dungeon ? (mw - 14) : (mw - 68);
  ctx.fillText(ellipsizeText(ctx, zoneTitle, maxTitleW), mx + 7, my + 15);
  if (!dungeon) {
    ctx.fillStyle = '#e2cfa8';
    ctx.font = '700 9.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`(${Math.round(P.x / 10)},${Math.round(P.y / 10)})`, mx + mw - 6, my + 15);
  }

  // Minimap Body (Player-Centered Radar — click minimap or press Tab/M for Full World Map!)
  const innerX = mx + 4, innerY = mapY + 2, innerW = mw - 8, innerH = mapHpx - 6;
  drawPlayerRadarMinimap(ctx, G, innerX, innerY, innerW, innerH, now, o, false);
  syncPcRightHudDock(G);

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
    const byT = (G.dungeon && G.dungeon.isDungeon100) ? 124 : 62;
    drawJxPanel(ctx, bxT, byT, tw, 24, 7);
    ctx.fillStyle = '#a5d6a7';
    ctx.textAlign = 'center';
    ctx.fillText(trainSummary, VW / 2, byT + 16);
    ctx.restore();
  }
}

let _lastSyncSkillSig = '';

export function syncSkillButtons(G, force = false) {
  const { P, sp, ui } = G;
  if (!P || !ui) return;
  // Dirty-Flag DOM Guard: skips ~600 querySelectorAll + style writes/sec when nothing changed!
  const cdSig = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const sk = getEquippedSkill(P, sp, i);
    const cd = Math.ceil((P.cd && P.cd[i]) || 0);
    const noMp = sk && P.mp < (sk.c || 0) ? 1 : 0;
    return `${sk ? sk.id : '_'}:${cd}:${noMp}`;
  }).join(',');
  const wpnSig = P.eq?.weapon?.id || P.eq?.weapon?.weaponType || '';
  const stateSig = `${cdSig}|${wpnSig}|${P.xp >= xpNeed(P.lv, P) && P.lv < MAX_LV ? 1 : 0}|${P.mounted ? 1 : 0}|${P.khinhCongActive ? 1 : 0}|${P.med ? 1 : 0}|${P.pot || 0}|${audio.muted ? 1 : 0}|${P.statPts || 0}|${G.controlMode}|${G.companions?.length || 0}|${G.compMode}`;
  if (!force && stateSig === _lastSyncSkillSig) return;
  _lastSyncSkillSig = stateSig;

  for (let i = 0; i < 7; i++) {
    const sk = getEquippedSkill(P, sp, i);
    const cdVal = (P.cd && P.cd[i]) || 0;
    const empty = !sk;
    const noMp = sk ? P.mp < (sk.c || 0) : false;
    const wChk = sk ? checkSkillWeaponRequirement(P, sk) : { ok: true };
    const wLocked = !!(sk && !wChk.ok);
    const op = empty || cdVal > 0 || noMp || wLocked ? '0.42' : '1';
    const b = ui.sb && ui.sb[i];
    if (b) {
      b.hidden = false;
      b.classList.toggle('sk-weapon-locked', wLocked);
      const label = empty ? '·' : wLocked ? '🔒' : cdVal > 0 ? `${Math.ceil(cdVal)}` : (i === 6 ? 'Q' : `${i + 1}`);
      const shortName = empty ? 'Trống' : wLocked ? `${wChk.requiredLabel}` : sk.n.split(' ').slice(0, 2).join(' ');
      const iconKey = (sk && sk.icon) ? sk.icon : '';
      if (b.dataset.lbl !== label || b.dataset.skname !== shortName || b.dataset.skico !== iconKey) {
        b.dataset.lbl = label;
        b.dataset.skname = shortName;
        b.dataset.skico = iconKey;
        const iconHtml = iconKey ? `<img class="sk-mini-ico" src="assets/sprites/${iconKey}.png" alt="">` : '';
        b.innerHTML = `${iconHtml}<span class="sk-cd">${label}</span><span class="sk-name">${shortName}</span>`;
      }
      b.style.opacity = op;
      b.title = sk
        ? (wLocked ? `🔒 ${wChk.reason}` : `${sk.n} (${sk.c || 0} Nội Năng · Hồi ${sk.cd || 4} giây)`)
        : 'Ô trống — Bấm K (Võ Học) để gắn chiêu';
    }
    const pcb = ui.pcSb && ui.pcSb[i];
    if (pcb) {
      pcb.hidden = false;
      pcb.classList.toggle('sk-weapon-locked', wLocked);
      const lbl = pcb.querySelector('b');
      const shortNm = empty ? 'Trống' : wLocked ? `🔒${wChk.requiredLabel}` : cdVal > 0 ? `${Math.ceil(cdVal)}s` : sk.n.split(' ').slice(0, 2).join(' ');
      const pcIconKey = (sk && sk.icon) ? sk.icon : '';
      if (pcb.dataset.skico !== pcIconKey) {
        pcb.dataset.skico = pcIconKey;
        let imgEl = pcb.querySelector('img.pc-sk-ico');
        if (pcIconKey) {
          if (!imgEl) {
            imgEl = document.createElement('img');
            imgEl.className = 'pc-sk-ico';
            imgEl.alt = '';
            pcb.insertBefore(imgEl, pcb.firstChild);
          }
          imgEl.src = `assets/sprites/${pcIconKey}.png`;
        } else if (imgEl) {
          imgEl.remove();
        }
      }
      if (lbl && lbl.textContent !== shortNm) lbl.textContent = shortNm;
      pcb.style.opacity = op;
      pcb.title = sk
        ? (wLocked ? `🔒 ${wChk.reason}` : `${sk.n} — ${sk.shapeLabel || sk.rangeLabel || ''} (${sk.c || 0} NL · Hồi ${sk.cd || 4}s)`)
        : 'Ô trống — Bấm K (Võ Học) để gắn chiêu';
    }
  }
  const hideBreak = P.xp < xpNeed(P.lv, P) || P.lv >= MAX_LV;
  document.querySelectorAll('[data-k="u"]').forEach((el) => { el.hidden = hideBreak; });
  document.querySelectorAll('[data-k="mount"]').forEach((el) => {
    el.classList.toggle('mounted-on', !!P.mounted);
    const lblEl = el.querySelector('.btn-lbl') || el.querySelector('b');
    if (lblEl) lblEl.textContent = P.mounted ? 'Xuống' : 'Cưỡi';
    else if (el.closest('#L')) el.textContent = P.mounted ? 'Xuống thú' : 'Cưỡi';
  });
  document.querySelectorAll('[data-k="khinhcong"]').forEach((el) => {
    el.classList.toggle('kc-on', !!P.khinhCongActive);
    const lblEl = el.querySelector('.btn-lbl') || el.querySelector('b');
    if (lblEl) lblEl.textContent = P.khinhCongActive ? 'Hạ' : 'Khinh';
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
  syncPcRightHudDock(G, force);
}
