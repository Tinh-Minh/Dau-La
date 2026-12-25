// Synced Dynamic Climate & Biome Environmental Effects Engine (Upgrade 1 — Pha 2)
// 100% deterministic from getSyncedWorldNowMs() + WORLD_SEED so every player standing
// in the same region/sub-biome experiences the exact same weather, lightning telegraphs,
// heat shimmer, frost chill, swamp miasma, and spiritual aura!

import {
  getSyncedWorldNowMs,
  getWorldClockInfo,
  getSyncedWeatherAt,
  getSyncedOceanCycle,
  deterministicWorldHash,
  WORLD_SEED,
} from '../core/worldClock.js';
import {
  getRegionAt,
  getSubBiomeAt,
  inCity,
  WATERS,
  RIVERS,
  BUILDINGS,
  isPointInWater,
} from '../config/worldData.js';
import { audio } from '../core/audio.js';
import { isTabHidden } from '../core/tabLifecycleManager.js';

export const LIGHTNING_TELEGRAPH_SEC = 1.5;
export const LIGHTNING_RADIUS = 78;
export const LIGHTNING_SHOCK_SEC = 0.8;
const LIGHTNING_CYCLE_MS = 7500; // Deterministic synced strike window every 7.5s during storms/thunder plains

const SHELTER_SPRITES = new Set([
  'bldg_village_cottage', 'bldg_inn', 'bldg_tavern', 'bldg_teahouse',
  'bldg_palace', 'bldg_bandit_camp', 'bldg_tent', 'bldg_ancient_shrine',
]);

// Runtime visual/telegraph state (per-client lightweight cache driven by synced world clock)
const envRuntime = {
  activeStrikes: new Map(), // key: strikeId -> { id, x, y, spawnMs, impactMs, impacted, flashLife }
  lastMirageId: -1,
  mirage: null, // { x, y, alpha, label, untilMs }
  coldExposure: 0, // 0..1 ramps smoothly outdoors in cold zones
  poisonTickAcc: 0,
  lastState: null,
};

export function resetBiomeWeatherRuntime() {
  envRuntime.activeStrikes.clear();
  envRuntime.lastMirageId = -1;
  envRuntime.mirage = null;
  envRuntime.coldExposure = 0;
  envRuntime.poisonTickAcc = 0;
  envRuntime.lastState = null;
}

export function clearBiomeWeatherTransient() {
  envRuntime.activeStrikes.clear();
  envRuntime.mirage = null;
  envRuntime.poisonTickAcc = 0;
}

export function isNearFreshWater(x, y, radius = 340) {
  if (isPointInWater(x, y, 20)) return true;
  for (let i = 0; i < WATERS.length; i++) {
    const w = WATERS[i];
    if (w.kind === 'lava') continue;
    const d = Math.hypot(x - w.cx, y - w.cy) - Math.max(w.rx, w.ry);
    if (d <= radius) return true;
  }
  for (let i = 0; i < (RIVERS || []).length; i++) {
    const riv = RIVERS[i];
    if (x < riv.minX - radius || x > riv.maxX + radius || y < riv.minY - radius || y > riv.maxY + radius) continue;
    const pts = riv.pts;
    for (let j = 0; j < pts.length; j++) {
      if (Math.hypot(x - pts[j][0], y - pts[j][1]) <= radius + riv.width) return true;
    }
  }
  return false;
}

export function isNearWarmShelter(x, y, radius = 250) {
  if (inCity(x, y)) return true;
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    if (!b || !SHELTER_SPRITES.has(b.sprite)) continue;
    const cx = b.x + (b.w || 120) * 0.5;
    const cy = b.y + (b.h || 90) * 0.5;
    if (Math.hypot(x - cx, y - cy) <= radius) return true;
  }
  return false;
}

function hasWarmOrCoolingPillBuff(P) {
  if (!P || !P.pillBuffs) return false;
  return Object.values(P.pillBuffs).some((b) => b && (b.left > 0 || b.dur > 0));
}

/**
 * Pure deterministic climate & environmental modifier evaluator for ANY world coordinate (x, y) & timestamp.
 * Guaranteed 100% identical across all clients at the same (x, y, nowMs)!
 */
export function getBiomeClimateState(x, y, nowMs = getSyncedWorldNowMs(), P = null) {
  const region = getRegionAt(x, y);
  const regionId = region ? region.id : 0;
  const sub = typeof getSubBiomeAt === 'function' ? getSubBiomeAt(x, y) : null;
  const clock = getWorldClockInfo(null, nowMs);
  const weather = getSyncedWeatherAt(regionId, nowMs);
  const safeCity = inCity(x, y);

  const subKind = sub ? sub.kind : null;
  const shelteredWarm = safeCity || isNearWarmShelter(x, y, 250) || hasWarmOrCoolingPillBuff(P);
  const shelteredCool = safeCity || isNearFreshWater(x, y, 360) || hasWarmOrCoolingPillBuff(P);
  const hasPoisonResist = safeCity || hasWarmOrCoolingPillBuff(P) || ((P?.attrs?.con || 5) >= 35);

  // 1. Storm & Lightning Strikes
  const lightningActive = !safeCity && (weather.id === 'storm' || subKind === 'thunder_plains');

  // 2. Scorching Heat / Mirage (Desert, Lava Rift, or fierce midday clear sun in Desert/Demon realm)
  const isHotBiome = regionId === 5 || regionId === 6 || subKind === 'scorching_dunes' || subKind === 'lava_rift';
  const isMiddayHeat = clock.hour >= 11 && clock.hour < 15 && weather.id === 'clear' && (regionId === 5 || regionId === 6);
  const rawHeat = isHotBiome && subKind !== 'desert_oasis' && (weather.id === 'sandstorm' || weather.id === 'ember_ash' || isMiddayHeat || subKind === 'scorching_dunes' || subKind === 'lava_rift');
  const heatActive = rawHeat && !shelteredCool;

  // 3. Freezing Cold / Blizzard (Ice Realm, Frozen Tundra/Lake, or Snow weather)
  const isColdBiome = regionId === 8 || subKind === 'frozen_tundra' || subKind === 'frozen_lake' || weather.id === 'snow';
  const isBlizzard = isColdBiome && (weather.id === 'snow' || weather.id === 'storm');
  const coldActive = isColdBiome && subKind !== 'snow_village' && !shelteredWarm;

  // 4. Toxic Swamp Miasma
  const toxicActive = !safeCity && subKind === 'toxic_swamp' && !hasPoisonResist;

  // 5. Spiritual Sanctuary / Flower Hill / Sacred Spring Bonus
  const spiritBonusActive =
    subKind === 'flower_hill' ||
    subKind === 'spirit_spring' ||
    subKind === 'crystal_forest' ||
    subKind === 'supernatural_sanctuary' ||
    weather.id === 'spirit_surge';

  // Aggregate real gameplay multipliers (strictly bounded, zero NaN)
  let moveSpeedMult = 1.0;
  let khinhCongDrainMult = 1.0;
  let mpRegenMult = 1.0;
  let meditationXpMult = 1.0;
  let poisonDpsPct = 0;

  const activeEffects = [];

  if (lightningActive) {
    activeEffects.push({
      id: 'lightning_storm',
      icon: '⚡',
      short: 'Sét Đánh',
      detail: 'Bão sấm sét: vòng cảnh báo tích điện 1.5s trên đất — né kịp tránh sát thương Lôi & tê liệt 0.8s!',
      tone: 'danger',
    });
  }

  if (heatActive) {
    khinhCongDrainMult *= 1.35;
    mpRegenMult *= 0.72;
    activeEffects.push({
      id: 'heat_wave',
      icon: '🔥',
      short: 'Oi Bức',
      detail: 'Nắng nóng oi bức & ảo giác: +35% hao Khinh Công, -28% hồi Nội Lực (lại gần Ốc Đảo/Hồ hoặc dùng đan để hóa giải).',
      tone: 'warn',
    });
  } else if (rawHeat && shelteredCool) {
    activeEffects.push({
      id: 'oasis_cool',
      icon: '💧',
      short: 'Mát Dịu',
      detail: 'Gần nguồn nước / Thành trì / Đan dược — đã hóa giải oi bức nắng nóng.',
      tone: 'buff',
    });
  }

  if (coldActive) {
    moveSpeedMult *= isBlizzard ? 0.76 : 0.83; // -17% to -24% movement speed
    activeEffects.push({
      id: 'frost_chill',
      icon: '❄️',
      short: isBlizzard ? 'Bão Tuyết -24% Tốc' : 'Băng Giá -17% Tốc',
      detail: 'Lạnh buốt làm chậm tốc độ di chuyển (-17% đến -24%). Đứng gần nhà cửa/lửa trại hoặc dùng đan để giữ ấm.',
      tone: 'cold',
    });
  } else if (isColdBiome && shelteredWarm) {
    activeEffects.push({
      id: 'warm_shelter',
      icon: '🔥',
      short: 'Ấm Áp',
      detail: 'Đang trú gần Thành trì / Làng mạc / Đan dược — miễn nhiễm làm chậm do băng giá.',
      tone: 'buff',
    });
  }

  if (toxicActive) {
    poisonDpsPct = 0.014; // -1.4% maxHP/s (non-lethal floor at 1 HP)
    activeEffects.push({
      id: 'toxic_miasma',
      icon: '☠️',
      short: 'Độc Chướng',
      detail: 'Sương độc đầm lầy rút nhẹ khí huyết theo giây (tăng Thể Chất ≥ 35 hoặc uống đan để kháng độc).',
      tone: 'danger',
    });
  }

  if (spiritBonusActive) {
    const bonus = subKind === 'supernatural_sanctuary' ? 0.35 : (subKind === 'spirit_spring' ? 0.30 : 0.22);
    mpRegenMult *= (1 + bonus);
    meditationXpMult *= (1 + bonus);
    activeEffects.push({
      id: 'spirit_aura',
      icon: subKind === 'flower_hill' ? '🌸' : '✨',
      short: `Linh Khí +${Math.round(bonus * 100)}%`,
      detail: `Vùng giàu linh khí: +${Math.round(bonus * 100)}% hồi Nội Lực & tốc độ Tu Luyện khi ngồi thiền.`,
      tone: 'buff',
    });
  }

  const zoneTitle = sub ? sub.name : (region ? region.name : 'Đại Lục');
  const primaryEffect = activeEffects[0] || null;
  const hudPillText = primaryEffect
    ? `${weather.icon} ${zoneTitle} · ${weather.label} · ${primaryEffect.icon} ${primaryEffect.short}`
    : `${weather.icon} ${zoneTitle} · ${weather.label}`;

  return {
    regionId,
    regionName: region ? region.name : 'Đại Lục',
    subBiome: sub,
    zoneTitle,
    clock,
    weather,
    safeCity,
    lightningActive,
    heatActive,
    coldActive,
    isBlizzard,
    toxicActive,
    spiritBonusActive,
    moveSpeedMult,
    khinhCongDrainMult,
    mpRegenMult,
    meditationXpMult,
    poisonDpsPct,
    activeEffects,
    hudPillText,
  };
}

/**
 * Compute deterministic synced lightning strike position for a given cell & time slot
 * so nearby players see the SAME warning circle and bolt impact!
 */
export function computeSyncedLightningStrike(regionId, anchorX, anchorY, nowMs = getSyncedWorldNowMs()) {
  const slotIdx = Math.floor(nowMs / LIGHTNING_CYCLE_MS);
  const slotStartMs = slotIdx * LIGHTNING_CYCLE_MS;
  const cellX = Math.floor(anchorX / 700);
  const cellY = Math.floor(anchorY / 700);
  const h1 = deterministicWorldHash(slotIdx, cellX * 31 + regionId, cellY * 17 + 1, WORLD_SEED);
  const h2 = deterministicWorldHash(slotIdx, cellX * 19 + regionId, cellY * 29 + 2, WORLD_SEED);
  // Strike lands near the active cell (within ~260px of cell center, guaranteed fair dodge window of 1.5s)
  const strikeX = Math.round(cellX * 700 + 180 + h1 * 340);
  const strikeY = Math.round(cellY * 700 + 180 + h2 * 340);
  return {
    id: `${regionId}_${cellX}_${cellY}_${slotIdx}`,
    slotIdx,
    x: strikeX,
    y: strikeY,
    spawnMs: slotStartMs,
    impactMs: slotStartMs + LIGHTNING_TELEGRAPH_SEC * 1000,
    endMs: slotStartMs + (LIGHTNING_TELEGRAPH_SEC + 0.45) * 1000,
  };
}

export function getActiveEnvState(G) {
  if (!G || !G.P) return null;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return null;
  return G.envState || envRuntime.lastState || getBiomeClimateState(G.P.x, G.P.y, getSyncedWorldNowMs(), G.P);
}

export function getActiveLightningStrikes() {
  return [...envRuntime.activeStrikes.values()];
}

export function getActiveMirage() {
  return envRuntime.mirage;
}

/**
 * Main per-frame update for Biome Weather & Environmental Gameplay Effects (Overworld only).
 */
export function updateBiomeWeather(G, dt, explicitNowMs = null) {
  if (!G || !G.P || !Number.isFinite(dt) || dt <= 0) return null;
  if (isTabHidden()) return envRuntime.lastState || null;
  const safeDt = Math.min(0.05, Math.max(0, dt));
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) {
    G.envState = null;
    envRuntime.activeStrikes.clear();
    envRuntime.mirage = null;
    if (G.P.shockTimer > 0) G.P.shockTimer = Math.max(0, G.P.shockTimer - safeDt);
    return null;
  }

  const P = G.P;
  const nowMs = explicitNowMs != null ? explicitNowMs : getSyncedWorldNowMs();
  const st = getBiomeClimateState(P.x, P.y, nowMs, P);
  G.envState = st;
  envRuntime.lastState = st;

  if (P.shockTimer > 0) {
    P.shockTimer = Math.max(0, P.shockTimer - safeDt);
  }

  // Smooth frost exposure ramp
  if (st.coldActive) {
    envRuntime.coldExposure = Math.min(1, envRuntime.coldExposure + safeDt * 0.35);
  } else {
    envRuntime.coldExposure = Math.max(0, envRuntime.coldExposure - safeDt * 0.7);
  }

  // 1. Toxic Swamp Miasma gentle DoT (non-lethal floor at 1 HP)
  if (st.toxicActive && st.poisonDpsPct > 0 && P.hp > 1) {
    envRuntime.poisonTickAcc += safeDt;
    if (envRuntime.poisonTickAcc >= 1.2) {
      envRuntime.poisonTickAcc = 0;
      const dmg = Math.max(1, Math.round((P.mhp || 100) * st.poisonDpsPct * 1.2));
      P.hp = Math.max(1, P.hp - dmg);
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: P.x, y: P.y - 30, txt: `☠️ -${dmg} Độc Chướng`, c: '#a5d6a7', life: 1.0, m: 1.0 });
      }
    }
  } else {
    envRuntime.poisonTickAcc = 0;
  }

  // 2. Desert / Lava Mirage visual spawn (deterministic from synced clock)
  if (st.heatActive) {
    const mirageSlot = Math.floor(nowMs / 11000);
    if (mirageSlot !== envRuntime.lastMirageId) {
      envRuntime.lastMirageId = mirageSlot;
      const mh = deterministicWorldHash(mirageSlot, st.regionId, 612, WORLD_SEED);
      if (mh < 0.65) {
        const ang = mh * Math.PI * 2;
        envRuntime.mirage = {
          x: P.x + Math.cos(ang) * 320,
          y: P.y + Math.sin(ang) * 210,
          label: mh < 0.33 ? '🌴 Ảo Ảnh Ốc Đảo' : '🏛️ Ảo Ảnh Cổ Tháp',
          spawnMs: nowMs,
          untilMs: nowMs + 4200,
        };
      }
    }
    if (envRuntime.mirage && nowMs > envRuntime.mirage.untilMs) {
      envRuntime.mirage = null;
    }
  } else {
    envRuntime.mirage = null;
  }

  // 3. Storm & Thunder Plains Real Lightning Strikes (1.5s warning ring -> bolt + damage + 0.8s shock!)
  if (st.lightningActive) {
    const cur = computeSyncedLightningStrike(st.regionId, P.x, P.y, nowMs);
    if (!inCity(cur.x, cur.y) && nowMs <= cur.endMs && !envRuntime.activeStrikes.has(cur.id)) {
      envRuntime.activeStrikes.set(cur.id, {
        ...cur,
        impacted: nowMs > cur.impactMs + 150, // Don't retroactively zap if player just walked into expired slot
      });
    }
  }

  for (const [id, strike] of envRuntime.activeStrikes.entries()) {
    if (!strike.impacted && nowMs >= strike.impactMs) {
      strike.impacted = true;
      // Trigger visual bolt & thunder burst
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: strike.x, y: strike.y, r: LIGHTNING_RADIUS * 1.15, c: '#80d8ff', life: 0.45, m: 0.45 });
        G.FX.push({ k: 'r', x: strike.x, y: strike.y, r: LIGHTNING_RADIUS * 0.65, c: '#ffffff', life: 0.30, m: 0.30 });
      }
      const distP = Math.hypot(P.x - strike.x, P.y - strike.y);
      if (distP <= LIGHTNING_RADIUS && !inCity(P.x, P.y)) {
        const dmg = Math.max(12, Math.round((P.mhp || 100) * 0.09));
        P.hp = Math.max(1, P.hp - dmg);
        P.shockTimer = Math.max(P.shockTimer || 0, LIGHTNING_SHOCK_SEC);
        G.shake = Math.max(G.shake || 0, 0.25);
        audio.playHit?.();
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 't', x: P.x, y: P.y - 36, txt: `⚡ Sét Đánh -${dmg} (Tê Liệt)`, c: '#80d8ff', life: 1.5, m: 1.5 });
        }
        G.say?.('⚡ Trúng Thiên Lôi Bão! Hãy né vòng cảnh báo tích điện trên mặt đất!', 2.8);
      }
      // Also zap any wild enemies standing in the lightning blast!
      if (Array.isArray(G.E)) {
        for (const e of G.E) {
          if (!e || e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
          if (Math.hypot(e.x - strike.x, e.y - strike.y) <= LIGHTNING_RADIUS) {
            const eDmg = Math.max(15, Math.round((e.mhp || 100) * 0.14));
            e.hp = Math.max(1, e.hp - eDmg);
            e.slow = Math.max(e.slow || 0, 1.0);
            if (Array.isArray(G.FX)) {
              G.FX.push({ k: 't', x: e.x, y: e.y - 28, txt: `⚡ -${eDmg}`, c: '#80d8ff', life: 0.9, m: 0.9 });
            }
          }
        }
      }
    }
    if (nowMs > strike.endMs) {
      envRuntime.activeStrikes.delete(id);
    }
  }

  return st;
}

// ============================================================================
// WORLD-SPACE & SCREEN-SPACE VISUAL RENDERERS (Smooth 60 FPS, Eye-Friendly!)
// ============================================================================

// Draw lightning ground warning rings, vertical lightning bolts & desert mirage in world space
export function drawWorldClimateEffects(ctx, vLeft, vRight, vTop, vBottom, nowMs = getSyncedWorldNowMs()) {
  // 1. Lightning telegraph rings (1.5s countdown) & strike bolts
  for (const strike of envRuntime.activeStrikes.values()) {
    if (strike.x < vLeft - 140 || strike.x > vRight + 140 || strike.y < vTop - 220 || strike.y > vBottom + 140) continue;
    ctx.save();
    if (nowMs < strike.impactMs) {
      const prog = Math.max(0, Math.min(1, (nowMs - strike.spawnMs) / (LIGHTNING_TELEGRAPH_SEC * 1000)));
      const pulse = 0.72 + 0.28 * Math.sin(nowMs * 0.025);
      // Outer danger ring
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.12 + 0.18 * prog).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(strike.x, strike.y, LIGHTNING_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.65 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Expanding inner charge circle showing exact 1.5s countdown
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(strike.x, strike.y, Math.max(6, LIGHTNING_RADIUS * prog), 0, Math.PI * 2);
      ctx.stroke();
      // Warning icon
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('⚡ NÉ SÉT!', strike.x, strike.y - LIGHTNING_RADIUS - 8);
    } else if (nowMs <= strike.endMs) {
      const fade = 1 - (nowMs - strike.impactMs) / Math.max(1, strike.endMs - strike.impactMs);
      // Jagged bolt descending from sky
      ctx.strokeStyle = `rgba(224, 242, 254, ${fade.toFixed(2)})`;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(strike.x - 18, strike.y - 320);
      ctx.lineTo(strike.x + 14, strike.y - 210);
      ctx.lineTo(strike.x - 10, strike.y - 110);
      ctx.lineTo(strike.x + 6, strike.y - 40);
      ctx.lineTo(strike.x, strike.y);
      ctx.stroke();
      ctx.strokeStyle = `rgba(56, 189, 248, ${(fade * 0.8).toFixed(2)})`;
      ctx.lineWidth = 11;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Desert / Lava translucent Mirage silhouette at peripheral vision
  const m = envRuntime.mirage;
  if (m && m.x >= vLeft - 140 && m.x <= vRight + 140 && m.y >= vTop - 140 && m.y <= vBottom + 140) {
    const lifeProg = Math.max(0, Math.min(1, (nowMs - m.spawnMs) / Math.max(1, m.untilMs - m.spawnMs)));
    const alpha = Math.sin(lifeProg * Math.PI) * 0.42;
    if (alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const wobbleX = Math.sin(nowMs * 0.008) * 6;
      const grad = ctx.createRadialGradient(m.x + wobbleX, m.y, 12, m.x + wobbleX, m.y, 76);
      grad.addColorStop(0, 'rgba(125, 211, 252, 0.72)');
      grad.addColorStop(0.6, 'rgba(253, 224, 71, 0.35)');
      grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(m.x + wobbleX, m.y, 82, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'italic 700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff8dc';
      ctx.fillText(m.label, m.x + wobbleX, m.y - 36);
      ctx.restore();
    }
  }
}

// Draw screen-space atmosphere overlays: heat shimmer, soft frost border, toxic haze, wind leaves & blossom petals
export function drawScreenClimateOverlay(ctx, VW, VH, envState, nowSec = getSyncedOceanCycle().waveTimeSec) {
  if (!envState) return;
  ctx.save();

  // 1. Heat Shimmer horizontal distortion waves (Desert / Lava Rift)
  if (envState.heatActive) {
    ctx.fillStyle = 'rgba(255, 196, 102, 0.065)';
    ctx.fillRect(0, 0, VW, VH);
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.14)';
    ctx.lineWidth = 2;
    for (let row = 0; row < 5; row++) {
      const yBase = VH * (0.18 + row * 0.17);
      ctx.beginPath();
      for (let x = 0; x <= VW; x += 64) {
        const y = yBase + Math.sin(x * 0.012 + nowSec * 4.2 + row * 1.4) * 5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // 2. Soft Icy Frost Vignette (Snow / Blizzard)
  if (envState.coldActive || envRuntime.coldExposure > 0.05) {
    const frostA = Math.min(0.32, (envState.isBlizzard ? 0.28 : 0.18) * Math.max(0.45, envRuntime.coldExposure));
    const grad = ctx.createRadialGradient(VW * 0.5, VH * 0.5, Math.min(VW, VH) * 0.32, VW * 0.5, VH * 0.5, Math.max(VW, VH) * 0.68);
    grad.addColorStop(0, 'rgba(200, 238, 255, 0)');
    grad.addColorStop(1, `rgba(186, 232, 255, ${frostA.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VW, VH);
  }

  // 3. Toxic Swamp Miasma rising clouds
  if (envState.toxicActive) {
    ctx.fillStyle = 'rgba(82, 138, 68, 0.09)';
    ctx.fillRect(0, 0, VW, VH);
    for (let i = 0; i < 10; i++) {
      const x = ((i * 173 + nowSec * 14) % (VW + 120)) - 60;
      const y = VH - ((i * 97 + nowSec * 18) % (VH * 0.65));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(139, 92, 246, 0.09)' : 'rgba(74, 222, 128, 0.09)';
      ctx.beginPath();
      ctx.arc(x, y, 44 + (i % 3) * 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4. Flower Hill drifting petals & Spiritual Aura motes
  if (envState.subBiome?.kind === 'flower_hill') {
    for (let i = 0; i < 18; i++) {
      const x = ((i * 131 + nowSec * 34) % (VW + 40)) - 20;
      const y = ((i * 89 + nowSec * 22 + Math.sin(nowSec * 2 + i) * 14) % (VH + 40)) - 20;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 182, 193, 0.78)' : i % 3 === 1 ? 'rgba(253, 224, 71, 0.68)' : 'rgba(216, 180, 254, 0.72)';
      ctx.beginPath();
      ctx.ellipse(x, y, 4.5, 2.5, nowSec + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 5. Wind-blown leaves during storm
  if (envState.lightningActive) {
    for (let i = 0; i < 14; i++) {
      const x = ((i * 157 - nowSec * 160) % (VW + 60) + (VW + 60)) % (VW + 60) - 30;
      const y = ((i * 93 + nowSec * 75 + Math.sin(nowSec * 4 + i) * 18) % (VH + 40)) - 20;
      ctx.fillStyle = 'rgba(134, 200, 120, 0.62)';
      ctx.beginPath();
      ctx.ellipse(x, y, 5, 2.2, nowSec * 3 + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
