// Khinh Công (Ngự Phong Phi Hành) & Ocean Crossing System
// - Only 2 valid ways to cross Deep Sea between continents:
//   (1) Khinh Công flight (requires >= 22% Khinh Công energy, drains over sea, wind-rescues safely to nearest beach if exhausted)
//   (2) Flying Mount (canFly === true in mounts.js — free sea flight, cannot dismount mid-sea)
// - Walking and Ground Mounts (canFly !== true) are strictly blocked at the shallow surf shoreline.

import { isPointInDeepSea, isPointInWater, isPointInAnyWater, findNearestSafeShore } from '../config/worldData.js';
import { isPointInUnwadeableDeepSea } from './locomotion8Dir.js';
import { isFlyingMounted, getActiveMount } from './mounts.js';
import { audio } from '../core/audio.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
import { getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import {
  getKhinhCongMaxByRealm,
  getKhinhCongProfile,
  KHINH_CONG_FLY_DRAIN_PER_SEC,
  KHINH_CONG_REGEN_GROUND_MOVE,
  KHINH_CONG_REGEN_GROUND_IDLE,
} from '../config/balanceConstants.js';

export const KHINH_CONG_MAX = 100;
export const KHINH_CONG_MIN_ACTIVATE = 16;
export const KHINH_CONG_DRAIN_SEA = KHINH_CONG_FLY_DRAIN_PER_SEC;   // fallback drain
export const KHINH_CONG_DRAIN_LAND = KHINH_CONG_FLY_DRAIN_PER_SEC;  // fallback drain
export const KHINH_CONG_REGEN_LAND = KHINH_CONG_REGEN_GROUND_MOVE;  // fallback move regen
export const KHINH_CONG_REGEN_MED = KHINH_CONG_REGEN_GROUND_IDLE;   // fallback idle regen
export const KHINH_CONG_SPEED_MULT = 1.62;
export const KHINH_CONG_ALTITUDE = 32;
export const KHINH_CONG_LIFT_DURATION_SEC = 0.18; // Smooth 0 -> 32px lift over 180ms!

export function getKhinhCongMinActivate(P) {
  const prof = getKhinhCongProfile(P?.lv || 1);
  return Math.min(22, Math.max(12, Math.round(prof.max * 0.45)));
}

export function ensureKhinhCongState(P) {
  if (!P) return;
  const prof = getKhinhCongProfile(P.lv || 1);
  P.khinhCongMax = prof.max;
  if (P.khinhCong == null || !Number.isFinite(P.khinhCong)) P.khinhCong = prof.max;
  P.khinhCong = Math.max(0, Math.min(P.khinhCongMax, P.khinhCong));
  if (typeof P.khinhCongActive !== 'boolean') P.khinhCongActive = false;
  if (P.khinhCongAlt == null || !Number.isFinite(P.khinhCongAlt)) P.khinhCongAlt = 0;
  if (P.khinhCongLiftT == null || !Number.isFinite(P.khinhCongLiftT)) P.khinhCongLiftT = P.khinhCongActive ? 1 : 0;
}

export function isKhinhCongFlying(P) {
  return !!(P && P.khinhCongActive);
}

export function canCrossDeepSea(P) {
  return isFlyingMounted(P) || isKhinhCongFlying(P);
}

export function toggleKhinhCong(G, forceOff = false) {
  const P = G && G.P;
  if (!P) return false;
  ensureKhinhCongState(P);

  const onOverworld = !G.dungeon && !G.inCelestialRealm && !G.inHomestead && !G.inSect;

  if (P.khinhCongActive) {
    if (!forceOff && onOverworld && isPointInAnyWater(P.x, P.y, 12)) {
      G.say('🌊 Không thể thu Khinh Công giữa Biển Sâu / Mặt Nước! Hãy bay vào bãi biển hoặc đất liền trước.', 2.8);
      audio.playUI?.();
      return false;
    }
    P.khinhCongActive = false;
    if (!forceOff) {
      G.say('💨 Đã thu Khinh Công, đáp xuống mặt đất.', 1.8);
      audio.playUI?.();
      G.scheduleDebouncedSave?.('khinhcong_toggle', 1500);
    }
    return true;
  }

  if (forceOff) return false;

  if (G.dungeon) {
    G.say('Không thể vận Khinh Công bay trong Bí Cảnh chật hẹp!', 2.2);
    return false;
  }

  if (isFlyingMounted(P)) {
    G.say('Bạn đang cưỡi Linh Thú Bay — có thể tự do băng qua Biển Lớn không tốn Khinh Công!', 2.5);
    return false;
  }

  const minActivate = getKhinhCongMinActivate(P);
  if (P.khinhCong < minActivate) {
    G.say(`💨 Năng lượng Khinh Công chưa đủ (${Math.floor(P.khinhCong)}/${minActivate})! Hãy đứng trên bờ hoặc thiền để hồi phục.`, 2.8);
    audio.playUI?.();
    return false;
  }

  // Auto-dismount ground mount smoothly when launching Khinh Công
  if (P.mounted) P.mounted = false;
  P.med = false;
  P.absorbing = null;
  P.khinhCongActive = true;
  audio.playDash?.();

  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: P.x, y: P.y + 8, r: 54, c: '#4dd0e1', life: 0.42, m: 0.42 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      G.FX.push({
        k: 'p',
        x: P.x + Math.cos(ang) * 14,
        y: P.y + 10 + Math.sin(ang) * 8,
        vx: Math.cos(ang) * 85,
        vy: Math.sin(ang) * 45 - 24,
        c: i % 2 === 0 ? '#80deea' : '#e0f7fa',
        r: 3.4,
        life: 0.36,
        m: 0.36,
      });
    }
  }
  G.say('🌪️ Vận chuyển Khinh Công — Ngự Phong Vượt Biển!', 2.2);
  G.scheduleDebouncedSave?.('khinhcong_toggle', 1500);
  return true;
}

export function triggerExhaustedSeaRescue(G) {
  const P = G && G.P;
  if (!P) return null;
  const oldX = P.x;
  const oldY = P.y;
  const shore = findNearestSafeShore(oldX, oldY);

  P.khinhCongActive = false;
  P.khinhCong = 0;
  P.khinhCongAlt = 0;
  P.dt = 0;

  // Light exhaustion penalty (never kills or traps player!)
  const hpLoss = Math.max(1, Math.round((P.mhp || 100) * 0.08));
  const mpLoss = Math.round((P.mmp || 50) * 0.10);
  P.hp = Math.max(1, (P.hp || 10) - hpLoss);
  P.mp = Math.max(0, (P.mp || 0) - mpLoss);
  P.inv = Math.max(P.inv || 0, 1.4);

  P.x = shore.x;
  P.y = shore.y;
  grantTeleportGrace(getSelfPlayerId(G), 2500);

  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: oldX, y: oldY, r: 72, c: '#80deea', life: 0.55, m: 0.55 });
    G.FX.push({ k: 'r', x: shore.x, y: shore.y, r: 82, c: '#4dd0e1', life: 0.65, m: 0.65 });
    G.FX.push({ k: 't', x: shore.x, y: shore.y - 34, txt: `💨 Gió Cứu Hộ (-${hpLoss} HP)`, c: '#80deea', life: 1.6, m: 1.6 });
  }
  audio.playDash?.();
  G.say('💨 Hụt hơi giữa Biển Sâu! Luồng gió tiên khí đã đưa bạn an toàn trở lại bãi biển gần nhất!', 4.2);
  return shore;
}

export function updateKhinhCong(G, dt) {
  const P = G && G.P;
  if (!P) return;
  ensureKhinhCongState(P);
  if (P._seaWarnCd > 0) P._seaWarnCd = Math.max(0, P._seaWarnCd - dt);

  const onOverworld = !G.dungeon && !G.inCelestialRealm && !G.inHomestead && !G.inSect;
  // Smooth easeOutCubic altitude transition (0 -> 32px over 180ms, zero sudden pop or dive flicker!)
  const liftStep = dt / KHINH_CONG_LIFT_DURATION_SEC;
  P.khinhCongLiftT = P.khinhCongActive
    ? Math.min(1, (P.khinhCongLiftT || 0) + liftStep)
    : Math.max(0, (P.khinhCongLiftT || 0) - liftStep);
  const easedLift = 1 - Math.pow(1 - P.khinhCongLiftT, 3);
  P.khinhCongAlt = KHINH_CONG_ALTITUDE * easedLift;

  const prof = getKhinhCongProfile(P.lv || 1);
  if (P.khinhCongActive) {
    if (G.dungeon || isFlyingMounted(P)) {
      P.khinhCongActive = false;
      return;
    }
    const overWater = onOverworld && isPointInAnyWater(P.x, P.y, 6);
    const envDrainMult = (onOverworld && G.envState && Number.isFinite(G.envState.khinhCongDrainMult))
      ? G.envState.khinhCongDrainMult
      : 1.0;
    const drain = prof.drainPerSec * envDrainMult;
    P.khinhCong = Math.max(0, P.khinhCong - drain * dt);

    // Wind-mist visuals are rendered directly via soft 2-layer gradient in unifiedCharacterRenderer
    // (NO crude white circular dot particles `k: 'p'` cluttering under heels!)

    if (P.khinhCong <= 0) {
      if (overWater) {
        triggerExhaustedSeaRescue(G);
      } else {
        P.khinhCongActive = false;
        G.say('💨 Hết năng lượng Khinh Công, đã hạ cánh an toàn.', 2.2);
      }
    }
  } else {
    // Regenerate on dry land / safe maps using realm-scaled Khinh Công profile
    const overDeepSea = onOverworld && isPointInDeepSea(P.x, P.y, 0);
    if (!overDeepSea) {
      const isIdle = P.med || P.absorbing || P.animState === 'idle';
      const rate = isIdle ? prof.regenIdle : prof.regenMove;
      P.khinhCong = Math.min(P.khinhCongMax, P.khinhCong + rate * dt);
    }
  }
}

// Strict shoreline blocker for walking & ground mounts (smooth coastline slide + helpful toast)
export function enforceDeepSeaShorelineBlock(G, prevX, prevY) {
  const P = G && G.P;
  if (!P) return false;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  if (canCrossDeepSea(P)) return false;

  if (!isPointInUnwadeableDeepSea(P.x, P.y)) return false;

  // Smooth coastline slide: try keeping X-only or Y-only movement along curved beach
  const tryXOnly = !isPointInUnwadeableDeepSea(P.x, prevY);
  const tryYOnly = !isPointInUnwadeableDeepSea(prevX, P.y);
  if (tryXOnly && !tryYOnly) {
    P.y = prevY;
  } else if (tryYOnly && !tryXOnly) {
    P.x = prevX;
  } else if (!isPointInUnwadeableDeepSea(prevX, prevY)) {
    P.x = prevX;
    P.y = prevY;
  } else {
    const shore = findNearestSafeShore(P.x, P.y);
    P.x = shore.x;
    P.y = shore.y;
  }

  if ((P._seaWarnCd || 0) <= 0) {
    P._seaWarnCd = 3.2;
    const mount = getActiveMount(P);
    if (mount && !mount.canFly) {
      G.say(`🌊 ${mount.name} (Thú Dưới Đất) không thể vượt Biển Sâu! Bấm [V] dùng Khinh Công hoặc đổi sang Linh Thú Bay.`, 3.6);
    } else {
      G.say('🌊 Biển Sâu không thể đi bộ qua! Bấm [V] / nút Khinh Công (cần ≥22% năng lượng) hoặc cưỡi Linh Thú Bay.', 3.6);
    }
  }
  return true;
}

