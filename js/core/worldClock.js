// Global Server-Synced World Clock & Unified Deterministic World State Engine
// Architectural Invariant:
//   - ONLY individual player data/actions are independent per account.
//   - ALL unified world states (Day/Night, Sky/Sun/Moon/Lanterns, Regional Weather,
//     Ocean Waves/Tides, World Event Countdowns, Herb/Ore/Vein Cycles, Overworld Patrols,
//     Continent Shape) are 100% deterministic from getSyncedWorldNowMs() + WORLD_SEED.
//   - Personal save files NEVER overwrite global world time or weather!

export const WORLD_SEED = 20260418;
export const WORLD_EPOCH_MS = 1735689600000; // 2025-01-01T00:00:00.000Z universal anchor
export const GAME_MINUTES_PER_REAL_SEC = 1.0; // 1 real sec = 1 game min -> 24 real min = 1 full day
export const CLOCK_RECALIBRATE_INTERVAL_MS = 60 * 1000; // 60 seconds (keeps dungeon countdowns <= 1s drift)
export const WEATHER_BLOCK_MS = 3 * 60 * 1000; // 3 real min (3 in-game hours) per deterministic weather window

let _serverClockOffsetMs = 0;
let _activeWorldSeed = WORLD_SEED;
let _activeWorldEpochMs = WORLD_EPOCH_MS;
let _lastCalibratedAt = 0;
let _lastRttMs = 0;
let _clockSyncedFromServer = false;
let _recalibrateTimer = null;
let _clockFetcher = null;

// Deterministic 32-bit hash (Avalanche / Murmur-style) for zero-drift shared RNG across all machines
export function deterministicWorldHash(a = 0, b = 0, c = 0, seed = _activeWorldSeed) {
  let h = (seed ^ 0x9e3779b9) | 0;
  h = Math.imul(h ^ (a | 0), 0x85ebca6b);
  h = Math.imul(h ^ (b | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (c | 0), 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

export function getWorldSeed() {
  return _activeWorldSeed;
}

export function getWorldEpochMs() {
  return _activeWorldEpochMs;
}

export function getSyncedWorldNowMs() {
  return Date.now() + _serverClockOffsetMs;
}

export function getSyncedServerNow() {
  return Date.now() + _serverClockOffsetMs;
}

/**
 * Pure single-source countdown formula (ZERO local `remaining--` counters!):
 * `remainingSec = Math.max(0, Math.ceil((expiresAtMs - (nowMs + serverTimeOffsetMs)) / 1000))`
 */
export function computeAuthoritativeRemainingSec(expiresAtMs, nowMs = Date.now()) {
  const exp = Number(expiresAtMs);
  if (!Number.isFinite(exp) || exp <= 0) return 0;
  const syncedNow = Number(nowMs) + _serverClockOffsetMs;
  return Math.max(0, Math.ceil((exp - syncedNow) / 1000));
}

/**
 * Calibrates `serverTimeOffsetMs` directly from any authoritative RPC returning `serverNowMs`,
 * using midpoint RTT compensation: `offset = Math.round(serverNowMs - (t0 + t1) / 2)`.
 */
export function applyServerNowSample(serverNowMs, t0Ms = Date.now(), t1Ms = Date.now()) {
  const srv = Number(serverNowMs);
  if (!Number.isFinite(srv) || srv <= 0) return { ok: false, offsetMs: _serverClockOffsetMs };
  const t0 = Number.isFinite(Number(t0Ms)) ? Number(t0Ms) : Date.now();
  const t1 = Number.isFinite(Number(t1Ms)) ? Number(t1Ms) : t0;
  const rtt = Math.max(0, t1 - t0);
  const midpoint = (t0 + t1) / 2;
  _serverClockOffsetMs = Math.round(srv - midpoint);
  _lastRttMs = rtt;
  _lastCalibratedAt = t1;
  _clockSyncedFromServer = true;
  return { ok: true, offsetMs: _serverClockOffsetMs, rttMs: rtt, serverNowMs: srv };
}

export function getWorldClockSyncStatus() {
  return {
    syncedFromServer: _clockSyncedFromServer,
    serverClockOffsetMs: _serverClockOffsetMs,
    lastCalibratedAt: _lastCalibratedAt,
    lastRttMs: _lastRttMs,
    worldSeed: _activeWorldSeed,
    worldEpochMs: _activeWorldEpochMs,
    syncedNowMs: getSyncedWorldNowMs(),
  };
}

/**
 * NTP-Style 3-Ping Server Clock Synchronization (`syncServerClock`):
 * Executes 3 lightweight RTT probes to the Server and locks `serverTimeOffsetMs`
 * using the sample with the MINIMUM RTT (`offset = Math.round(serverNowMs - (t0 + rtt / 2))`),
 * guaranteeing <= 1s countdown parity even if two devices' OS clocks differ by ±30s!
 */
export async function syncServerClock(fetcher = _clockFetcher, samples = 3) {
  if (typeof fetcher !== 'function') return { ok: false, fallbackUtc: true };
  const count = Math.max(1, Math.min(5, Math.floor(Number(samples) || 3)));
  let best = null;
  for (let i = 0; i < count; i++) {
    const t0 = Date.now();
    try {
      const res = await fetcher();
      const t1 = Date.now();
      const rawSrv = res && Number.isFinite(Number(res.server_epoch_ms ?? res.serverNowMs))
        ? Number(res.server_epoch_ms ?? res.serverNowMs)
        : NaN;
      if (!Number.isFinite(rawSrv) || rawSrv <= 0 || res?.fallback) continue;
      const rtt = Math.max(0, t1 - t0);
      if (!best || rtt < best.rtt) {
        best = { rawSrv, t0, t1, rtt, res };
      }
    } catch { /* ignore individual ping jitter */ }
  }
  if (!best) return { ok: false, fallbackUtc: true };
  const applied = applyServerNowSample(best.rawSrv, best.t0, best.t1);
  if (typeof best.res?.world_seed === 'number' && Number.isFinite(best.res.world_seed)) {
    _activeWorldSeed = Math.trunc(best.res.world_seed);
  }
  if (typeof best.res?.world_epoch_ms === 'number' && Number.isFinite(best.res.world_epoch_ms)) {
    _activeWorldEpochMs = Math.trunc(best.res.world_epoch_ms);
  }
  return {
    ok: true,
    offsetMs: applied.offsetMs,
    rttMs: best.rtt,
    samplesTried: count,
    worldSeed: _activeWorldSeed,
  };
}

// Calibrate client offset against server_epoch_ms with RTT/2 compensation
export async function calibrateWorldClockOnce(fetcher = _clockFetcher) {
  return syncServerClock(fetcher, 3);
}

export function initServerWorldClockSync(fetcher) {
  _clockFetcher = typeof fetcher === 'function' ? fetcher : null;
  if (_recalibrateTimer) {
    clearInterval(_recalibrateTimer);
    _recalibrateTimer = null;
  }
  if (_clockFetcher) {
    syncServerClock(_clockFetcher, 3);
    if (typeof setInterval === 'function') {
      _recalibrateTimer = setInterval(() => {
        syncServerClock(_clockFetcher, 3);
      }, CLOCK_RECALIBRATE_INTERVAL_MS);
      if (_recalibrateTimer && typeof _recalibrateTimer.unref === 'function') {
        _recalibrateTimer.unref();
      }
    }
  }
}

// Helper for unit testing clock offset / RTT math cleanly
export function _setWorldClockOffsetForTest(offsetMs = 0, synced = false) {
  _serverClockOffsetMs = Number.isFinite(offsetMs) ? offsetMs : 0;
  _clockSyncedFromServer = !!synced;
}

export function getSyncedTotalGameMinutes(nowMs = getSyncedWorldNowMs()) {
  const elapsedSec = Math.max(0, (nowMs - _activeWorldEpochMs) / 1000);
  return elapsedSec * GAME_MINUTES_PER_REAL_SEC;
}

// ALWAYS ignores legacy saved personal worldClock — global time cannot be overwritten by personal save files!
export function createWorldClockState(_ignoredSaved = null) {
  return {
    synced: true,
    totalMinutes: getSyncedTotalGameMinutes(),
  };
}

// Refreshes the cached totalMinutes directly from global synced server clock (zero local dt drift!)
export function updateWorldClock(clock, _dt = 0) {
  if (!clock || typeof clock !== 'object') return;
  clock.synced = true;
  clock.totalMinutes = getSyncedTotalGameMinutes();
}

export function getWorldClockInfo(clock = null, explicitNowMs = null) {
  let total;
  if (explicitNowMs != null && Number.isFinite(explicitNowMs)) {
    total = getSyncedTotalGameMinutes(explicitNowMs);
  } else if (clock && clock.synced === false && typeof clock.totalMinutes === 'number' && Number.isFinite(clock.totalMinutes)) {
    total = Math.max(0, clock.totalMinutes);
  } else if (clock && clock.synced === undefined && typeof clock.totalMinutes === 'number' && Number.isFinite(clock.totalMinutes)) {
    // Preserve compatibility for isolated unit tests passing plain mock `{ totalMinutes: 600 }`
    total = Math.max(0, clock.totalMinutes);
  } else {
    total = getSyncedTotalGameMinutes();
  }

  const day = Math.floor(total / 1440) + 1;
  const minInDay = ((total % 1440) + 1440) % 1440;
  const hour = Math.floor(minInDay / 60);
  const minute = Math.floor(minInDay % 60);
  const pad = (n) => String(n).padStart(2, '0');
  const timeText = `${pad(hour)}:${pad(minute)}`;
  const hourFloat = hour + minute / 60;

  let phase = 'day';
  let label = 'Ban Ngày';
  let icon = '☀️';
  let tintColor = null;
  let tintAlpha = 0;
  let lanternAlpha = 0;

  if (hour >= 5 && hour < 8) {
    phase = 'dawn';
    label = 'Bình Minh';
    icon = '🌅';
    const progress = (hourFloat - 5) / 3; // 0 -> 1
    tintColor = '255, 183, 108';
    tintAlpha = 0.09 * (1 - progress);
    lanternAlpha = Math.max(0, (1 - progress * 1.4) * 0.7);
  } else if (hour >= 8 && hour < 17) {
    phase = 'day';
    label = 'Ban Ngày';
    icon = '☀️';
    tintAlpha = 0;
    lanternAlpha = 0;
  } else if (hour >= 17 && hour < 20) {
    phase = 'dusk';
    label = 'Hoàng Hôn';
    icon = '🌇';
    const progress = (hourFloat - 17) / 3;
    tintColor = '235, 120, 62';
    tintAlpha = 0.12 * Math.sin(progress * Math.PI);
    lanternAlpha = Math.max(0, (progress - 0.35) * 1.3);
  } else {
    phase = 'night';
    label = 'Đêm Khuya';
    icon = '🌙';
    tintColor = '14, 22, 52';
    tintAlpha = 0.21;
    lanternAlpha = 1.0;
  }

  // Deterministic Sun/Moon orbital angle (0..2π per in-game day)
  const sunAngle = ((minInDay - 360) / 1440) * Math.PI * 2;
  const shadowDirX = Math.cos(sunAngle) * 0.65;
  const shadowDirY = 0.35 + Math.abs(Math.sin(sunAngle)) * 0.25;

  return {
    day,
    hour,
    minute,
    totalMinutes: total,
    timeText,
    phase,
    label,
    icon,
    tintColor,
    tintAlpha,
    lanternAlpha: Math.max(0, Math.min(1, lanternAlpha)),
    sunAngle,
    shadowDirX,
    shadowDirY,
    synced: true,
  };
}

// ============================================================================
// UNIFIED DETERMINISTIC WEATHER (100% identical for all players in same region)
// ============================================================================
const WEATHER_CATALOG = {
  clear: {
    id: 'clear',
    label: 'Nắng Quang',
    icon: '☀️',
    particleMode: null,
    overlayColor: null,
    overlayAlpha: 0,
    spiritBonus: 0,
  },
  rain: {
    id: 'rain',
    label: 'Mưa Rào',
    icon: '🌧️',
    particleMode: 'rain',
    overlayColor: '40, 74, 118',
    overlayAlpha: 0.08,
    spiritBonus: 0.05,
  },
  mist: {
    id: 'mist',
    label: 'Sương Mù',
    icon: '🌫️',
    particleMode: 'mist',
    overlayColor: '180, 198, 214',
    overlayAlpha: 0.09,
    spiritBonus: 0.05,
  },
  storm: {
    id: 'storm',
    label: 'Giông Gió',
    icon: '⛈️',
    particleMode: 'storm',
    overlayColor: '24, 34, 62',
    overlayAlpha: 0.13,
    spiritBonus: 0.10,
  },
  spirit_surge: {
    id: 'spirit_surge',
    label: 'Linh Khí Dâng',
    icon: '✨',
    particleMode: 'spirit_surge',
    overlayColor: '77, 208, 225',
    overlayAlpha: 0.06,
    spiritBonus: 0.25,
  },
  snow: {
    id: 'snow',
    label: 'Tuyết Rơi',
    icon: '❄️',
    particleMode: 'snow',
    overlayColor: '190, 225, 250',
    overlayAlpha: 0.06,
    spiritBonus: 0.05,
  },
  sandstorm: {
    id: 'sandstorm',
    label: 'Bão Cát',
    icon: '🌪️',
    particleMode: 'sand',
    overlayColor: '215, 174, 102',
    overlayAlpha: 0.10,
    spiritBonus: 0,
  },
  ember_ash: {
    id: 'ember_ash',
    label: 'Tro Hỏa Ma',
    icon: '🔥',
    particleMode: 'ember',
    overlayColor: '160, 42, 24',
    overlayAlpha: 0.07,
    spiritBonus: 0.08,
  },
};

const REGION_WEATHER_POOLS = {
  0: ['clear', 'clear', 'rain', 'mist', 'spirit_surge'], // Thảo Nguyên
  1: ['mist', 'rain', 'storm', 'clear', 'spirit_surge'], // Rừng Tai Ương
  2: ['rain', 'mist', 'spirit_surge', 'clear', 'storm'], // Thủy Động
  3: ['storm', 'storm', 'rain', 'mist', 'spirit_surge'], // Lôi Vực
  4: ['clear', 'spirit_surge', 'spirit_surge', 'mist', 'rain'], // Thiên Nguyên Vực
  5: ['clear', 'clear', 'sandstorm', 'sandstorm', 'spirit_surge'], // Sa Mạc
  6: ['ember_ash', 'ember_ash', 'storm', 'mist', 'spirit_surge'], // Ma Vực
  7: ['mist', 'mist', 'storm', 'rain', 'spirit_surge'], // Địa Thâm Uyên
  8: ['snow', 'snow', 'mist', 'clear', 'spirit_surge'], // Băng Vực
  9: ['spirit_surge', 'spirit_surge', 'clear', 'storm', 'mist'], // Thần Vực Hỗn Nguyên
};

export function getSyncedWeatherAt(regionId = 0, nowMs = getSyncedWorldNowMs()) {
  const rid = Number.isFinite(regionId) ? Math.max(0, Math.min(9, regionId | 0)) : 0;
  const blockIdx = Math.floor(Math.max(0, nowMs - _activeWorldEpochMs) / WEATHER_BLOCK_MS);
  const nextBlockAtMs = _activeWorldEpochMs + (blockIdx + 1) * WEATHER_BLOCK_MS;
  const nextChangeSec = Math.max(1, Math.ceil((nextBlockAtMs - nowMs) / 1000));

  const pool = REGION_WEATHER_POOLS[rid] || REGION_WEATHER_POOLS[0];
  const r = deterministicWorldHash(blockIdx, rid + 17, 404, _activeWorldSeed);
  const key = pool[Math.floor(r * pool.length) % pool.length] || 'clear';
  const def = WEATHER_CATALOG[key] || WEATHER_CATALOG.clear;

  return {
    ...def,
    regionId: rid,
    blockIdx,
    nextChangeSec,
  };
}

// ============================================================================
// UNIFIED OCEAN WAVE, TIDE, WORLD EVENTS, RESOURCE & PATROL CYCLES
// ============================================================================
export function getSyncedOceanCycle(nowMs = getSyncedWorldNowMs()) {
  const waveTimeSec = Math.max(0, (nowMs - _activeWorldEpochMs) / 1000);
  const tideCycleSec = 180; // 3-minute harmonic tide
  const tidePhase = Math.sin((waveTimeSec / tideCycleSec) * Math.PI * 2);
  return {
    waveTimeSec,
    tidePhase, // -1 (low tide) .. +1 (high tide)
    tideLabel: tidePhase >= 0 ? 'Thủy Triều Lên' : 'Thủy Triều Rút',
  };
}

export function getSyncedWorldEvents(nowMs = getSyncedWorldNowMs()) {
  const ci = getWorldClockInfo(null, nowMs);
  const elapsedSec = Math.max(0, (nowMs - _activeWorldEpochMs) / 1000);

  // World Boss spawns every 15 real minutes (900s), stays active for 5 min (300s)
  const bossPeriod = 900;
  const bossInCycle = elapsedSec % bossPeriod;
  const worldBossActive = bossInCycle < 300;
  const nextBossSec = worldBossActive ? Math.ceil(300 - bossInCycle) : Math.ceil(bossPeriod - bossInCycle);
  const bossCycleIdx = Math.floor(elapsedSec / bossPeriod);
  const bossRegionId = Math.floor(deterministicWorldHash(bossCycleIdx, 91, 7, _activeWorldSeed) * 10) % 10;

  // Blood Moon triggers deterministically on every 3rd in-game night (21:00..04:00)
  const isNightWindow = ci.hour >= 21 || ci.hour < 4;
  const bloodMoonActive = isNightWindow && (ci.day % 3 === 0);

  // Spirit Vein surge every 9 minutes (540s)
  const veinPeriod = 540;
  const nextVeinCycleSec = Math.ceil(veinPeriod - (elapsedSec % veinPeriod));

  // Auction daily reset countdown (1440 real sec = 1 in-game day)
  const secInDay = (ci.hour * 60 + ci.minute) * 60 + Math.floor(elapsedSec % 60);
  const nextAuctionSec = Math.max(1, Math.ceil(1440 - (elapsedSec % 1440)));

  // Global Market Event index (identical across all players on Day N)
  const marketEventSeed = Math.floor(deterministicWorldHash(ci.day, 313, 88, _activeWorldSeed) * 10000);

  return {
    day: ci.day,
    worldBossActive,
    bossRegionId,
    nextBossSec,
    bloodMoonActive,
    nextVeinCycleSec,
    nextAuctionSec,
    secInDay,
    marketEventSeed,
  };
}

export function getSyncedPatrolSlot(waypointCount, periodSec = 40, salt = 0, nowMs = getSyncedWorldNowMs()) {
  const count = Math.max(1, waypointCount | 0);
  const elapsedSec = Math.max(0, (nowMs - _activeWorldEpochMs) / 1000);
  const stepDur = Math.max(2, periodSec / count);
  const idx = Math.floor((elapsedSec + salt * 7) / stepDur) % count;
  const progress = (((elapsedSec + salt * 7) % stepDur) / stepDur);
  return { index: idx, nextIndex: (idx + 1) % count, progress };
}

export function getSyncedResourceCycle(nodeSalt = 1, cycleSec = 60, nowMs = getSyncedWorldNowMs()) {
  const elapsedSec = Math.max(0, (nowMs - _activeWorldEpochMs) / 1000);
  const period = Math.max(10, cycleSec);
  const cycleIndex = Math.floor((elapsedSec + nodeSalt * 11) / period);
  const remSec = Math.max(1, Math.ceil(period - ((elapsedSec + nodeSalt * 11) % period)));
  return { cycleIndex, remSec };
}

// ============================================================================
// DAY/NIGHT + WEATHER SKY LIGHTING OVERLAY (Purely derived from synced clock)
// ============================================================================
export function drawDayNightTint(ctx, VW, VH, clock = null, weather = null) {
  const info = getWorldClockInfo(clock);
  const events = getSyncedWorldEvents();

  ctx.save();
  // 1. Primary Day/Night sky veil
  if (info.tintColor && info.tintAlpha > 0.002) {
    ctx.fillStyle = `rgba(${info.tintColor}, ${info.tintAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  // 2. Subtle Blood Moon crimson horizon sheen on synced Blood Moon nights
  if (events.bloodMoonActive) {
    ctx.fillStyle = 'rgba(130, 18, 38, 0.11)';
    ctx.fillRect(0, 0, VW, VH);
  }
  // 3. Regional synced weather atmosphere tint
  if (weather && weather.overlayColor && weather.overlayAlpha > 0.002) {
    ctx.fillStyle = `rgba(${weather.overlayColor}, ${weather.overlayAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  // 4. Dawn/Dusk warm directional sun horizon glow
  if (info.phase === 'dawn' || info.phase === 'dusk') {
    const gx = info.phase === 'dawn' ? VW * 0.85 : VW * 0.15;
    const gy = VH * 0.14;
    const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, Math.max(VW, VH) * 0.55);
    grad.addColorStop(0, info.phase === 'dawn' ? 'rgba(255, 224, 150, 0.14)' : 'rgba(255, 138, 76, 0.15)');
    grad.addColorStop(1, 'rgba(255, 180, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VW, VH);
  }
  ctx.restore();
}

export function getNpcScheduleActivity(npcName = '', clock = null) {
  const info = getWorldClockInfo(clock);
  const h = info.hour;
  const lower = String(npcName).toLowerCase();

  if (h >= 22 || h < 5) {
    if (lower.includes('đan') || lower.includes('bói') || lower.includes('lão')) {
      return { text: 'Tĩnh tọa thiền định đêm khuya', icon: '🧘' };
    }
    return { text: 'Nghỉ ngơi tại quán trọ / tư gia', icon: '😴' };
  }
  if (h >= 5 && h < 8) {
    return { text: 'Chuẩn bị mở sạp / luyện khí buổi sớm', icon: '🌅' };
  }
  if (h >= 12 && h < 13) {
    return { text: 'Dùng bữa trưa tại Quán Thanh Vân', icon: '🍜' };
  }
  if (h >= 19 && h < 22) {
    if (lower.includes('thương') || lower.includes('đấu giá') || lower.includes('giao dịch') || lower.includes('tụ bảo')) {
      return { text: 'Đang trông phiên Chợ Đêm Thiên Thành', icon: '🏮' };
    }
    return { text: 'Đàm đạo uống trà tối cùng bằng hữu', icon: '🍵' };
  }
  if (lower.includes('rèn')) return { text: 'Đang quai búa giữ lửa lò rèn', icon: '⚒️' };
  if (lower.includes('đan')) return { text: 'Đang khống hỏa luyện đan dược', icon: '🔥' };
  if (lower.includes('nông')) return { text: 'Đang tưới nước chăm vườn linh thảo', icon: '🌱' };
  if (lower.includes('lôi đài')) return { text: 'Đang quan sát tỷ thí trên Lôi Đài', icon: '⚔️' };
  return { text: 'Đang sinh hoạt & giao thương ban ngày', icon: '🏮' };
}

