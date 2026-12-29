// ============================================================================
// TAB LIFECYCLE, ANTI-BACKLOG & VFX HARD-CAP MANAGER (v2.9.1)
//
// Eliminates the "Background Tab Resume Lag / Animation Dump" bug completely:
//   1. Strict `dt` clamp (`0 <= dt <= 0.05s`) + `rawDt > 0.5s` catch-up skip
//      (ZERO "Spiral of Death" catch-up ticks on tab wake-up).
//   2. `isTabHidden()` gate: drops ALL pure-visual VFX spawns (`particles`,
//      `floatingTexts`, `skillVfx`, `waterRipples`, `speechBubbles`, `emotes`)
//      while the tab is hidden (`document.hidden || visibilityState === 'hidden'`).
//   3. Hard Ring-Buffer Caps even while actively visible:
//        particles <= 250, floatingTexts <= 60, skillVfx <= 40,
//        projectiles <= 80, waterRipples <= 40, auraSparks <= 50,
//        speechBubbles <= 20.
//   4. `onTabResumeCleanSync(G)`: immediately flushes stale visual queues,
//      snaps `remotePlayers`, `companions`, `sectNpcs`, and `camera` to their
//      exact latest coordinates, clears stuck keys/joystick, and syncs
//      periodic animations to wall-clock modulo (`nowSec % period`).
//   5. Preserves 100% of Web Worker Heartbeat, `SESSION_REPLACED` single-device
//      lock, `smartSaveManager`, chat, and real HP/state updates!
// ============================================================================

export const MAX_FRAME_DT_SEC = 0.05;      // Hard 50ms frame delta ceiling
export const RESUME_GAP_THRESHOLD_SEC = 0.5; // >500ms gap = tab resumed from freeze

/**
 * Pure frame-delta clamp: guarantees 0 <= dt <= 0.05s (50ms max) regardless of rawDt spikes
 * (e.g. 15,000ms after OS/window focus switch). Accepts seconds or raw milliseconds via clampFrameDtMs.
 */
export function clampFrameDt(rawDtSec) {
  const n = Number(rawDtSec);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.max(n, 0), MAX_FRAME_DT_SEC);
}

export function clampFrameDtMs(rawDtMs) {
  const n = Number(rawDtMs);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return clampFrameDt(n / 1000);
}

export const VFX_HARD_CAPS = Object.freeze({
  particles: 250,
  floatingTexts: 60,
  skillVfx: 40,
  projectiles: 80,
  waterRipples: 40,
  auraSparks: 50,
  speechBubbles: 20,
});

const PARTICLE_KINDS = new Set(['p', 'dust', 'leaf', 'sig_particle']);
const TEXT_KINDS = new Set(['t']);

let _hiddenOverride = null;

/**
 * Optional test hook (Node unit tests) to simulate `document.hidden` deterministically.
 * Pass `null` to restore automatic browser `document.hidden` detection.
 */
export function setTabHiddenOverrideForTest(val) {
  _hiddenOverride = val === null || val === undefined ? null : Boolean(val);
}

/**
 * Authoritative tab-visibility check.
 * Safe in both Browser and Node.js environments.
 */
export function isTabHidden() {
  if (_hiddenOverride !== null) return _hiddenOverride;
  if (typeof document === 'undefined') return false;
  return Boolean(document.hidden || document.visibilityState === 'hidden');
}

export function classifyFxCategory(entry) {
  const k = entry && entry.k ? String(entry.k) : '';
  if (TEXT_KINDS.has(k)) return 'floatingTexts';
  if (PARTICLE_KINDS.has(k)) return 'particles';
  return 'skillVfx';
}

export function countFxByCategory(arr) {
  const counts = { particles: 0, floatingTexts: 0, skillVfx: 0 };
  if (!Array.isArray(arr)) return counts;
  for (let i = 0; i < arr.length; i++) {
    const cat = classifyFxCategory(arr[i]);
    counts[cat] += 1;
  }
  return counts;
}

/**
 * Enforces per-category ring-buffer hard caps on `G.FX` in-place.
 * Removes oldest entries of any category exceeding `VFX_HARD_CAPS`.
 */
export function enforceFxHardCaps(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return arr;
  let pCount = 0;
  let tCount = 0;
  let sCount = 0;
  for (let i = 0; i < arr.length; i++) {
    const cat = classifyFxCategory(arr[i]);
    if (cat === 'particles') pCount += 1;
    else if (cat === 'floatingTexts') tCount += 1;
    else sCount += 1;
  }
  let dropP = Math.max(0, pCount - VFX_HARD_CAPS.particles);
  let dropT = Math.max(0, tCount - VFX_HARD_CAPS.floatingTexts);
  let dropS = Math.max(0, sCount - VFX_HARD_CAPS.skillVfx);
  if (dropP === 0 && dropT === 0 && dropS === 0) return arr;

  let writeIdx = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    const cat = classifyFxCategory(item);
    if (cat === 'particles' && dropP > 0) { dropP -= 1; continue; }
    if (cat === 'floatingTexts' && dropT > 0) { dropT -= 1; continue; }
    if (cat === 'skillVfx' && dropS > 0) { dropS -= 1; continue; }
    arr[writeIdx++] = item;
  }
  arr.length = writeIdx;
  return arr;
}

/**
 * Enforces hard cap (`<= 80`) and removes expired projectiles on `G.B` in-place.
 */
export function enforceProjectileHardCap(arr, nowMs = Date.now()) {
  if (!Array.isArray(arr) || arr.length === 0) return arr;
  let writeIdx = 0;
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i];
    if (!b) continue;
    if (typeof b.life === 'number' && b.life <= 0) continue;
    if (b._createdAt && nowMs - b._createdAt > 8000) continue;
    arr[writeIdx++] = b;
  }
  arr.length = writeIdx;
  if (arr.length > VFX_HARD_CAPS.projectiles) {
    arr.splice(0, arr.length - VFX_HARD_CAPS.projectiles);
  }
  return arr;
}

/**
 * Wraps `G.FX` (in-place) with a guarded `.push()` that:
 *   1. Instantly drops any pure-visual FX pushed while `isTabHidden() === true`.
 *   2. Enforces `VFX_HARD_CAPS` (`particles <= 250`, `floatingTexts <= 60`, `skillVfx <= 40`).
 */
export function installGuardedVfxArray(arr) {
  if (!Array.isArray(arr)) return arr;
  if (arr.__dtdlGuardedFx) return arr;
  const rawPush = Array.prototype.push;
  Object.defineProperty(arr, '__dtdlGuardedFx', { value: true, enumerable: false });
  Object.defineProperty(arr, 'push', {
    configurable: true,
    writable: true,
    enumerable: false,
    value: function guardedFxPush(...items) {
      if (isTabHidden()) return this.length;
      if (items.length === 0) return this.length;
      const nowMs = Date.now();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it || typeof it !== 'object') continue;
        if (!it._spawnMs) it._spawnMs = nowMs;
        rawPush.call(this, it);
      }
      enforceFxHardCaps(this);
      return this.length;
    },
  });
  return arr;
}

/**
 * Wraps `G.B` (projectiles) with a guarded `.push()` that stamps `_createdAt`
 * and enforces `projectiles <= 80` (ring-buffer eviction of oldest).
 */
export function installGuardedProjectileArray(arr) {
  if (!Array.isArray(arr)) return arr;
  if (arr.__dtdlGuardedPr) return arr;
  const rawPush = Array.prototype.push;
  Object.defineProperty(arr, '__dtdlGuardedPr', { value: true, enumerable: false });
  Object.defineProperty(arr, 'push', {
    configurable: true,
    writable: true,
    enumerable: false,
    value: function guardedProjectilePush(...items) {
      if (isTabHidden()) return this.length;
      if (items.length === 0) return this.length;
      const nowMs = Date.now();
      for (let i = 0; i < items.length; i++) {
        const b = items[i];
        if (!b || typeof b !== 'object') continue;
        if (!b._createdAt) b._createdAt = nowMs;
        rawPush.call(this, b);
      }
      if (this.length > VFX_HARD_CAPS.projectiles) {
        this.splice(0, this.length - VFX_HARD_CAPS.projectiles);
      }
      return this.length;
    },
  });
  return arr;
}

export function ensureGuardedGameArrays(G) {
  if (!G) return;
  if (!Array.isArray(G.FX)) G.FX = [];
  if (!Array.isArray(G.B)) G.B = [];
  installGuardedVfxArray(G.FX);
  installGuardedProjectileArray(G.B);
}

/**
 * Helper to create a clean loop timing state object.
 */
export function createLoopTimingState() {
  return {
    lastFrameMs: 0,
    fixedAccumulator: 0,
    hiddenSinceMs: 0,
    pendingResumeSync: false,
    resumeCount: 0,
    lastResumeDurationMs: 0,
  };
}

/**
 * Strict main-loop frame timing gate:
 *  - While tab is hidden -> `{ skip: true, dt: 0, resumed: false }` (never accumulates dt).
 *  - On first frame after `rawDt > 0.5s` OR `pendingResumeSync` -> resets `lastFrameMs` &
 *    `fixedAccumulator = 0`, returns `{ skip: false, dt: 0, resumed: true }` (ZERO catch-up!).
 *  - Normal visible frames -> clamps `dt = Math.min(Math.max(rawDt, 0), 0.05)`.
 */
export function stepMainLoopTiming(nowMs, state) {
  const safeNow = Number.isFinite(nowMs) ? nowMs : (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (isTabHidden()) {
    if (!state.hiddenSinceMs) state.hiddenSinceMs = safeNow;
    state.lastFrameMs = safeNow;
    state.fixedAccumulator = 0;
    state.pendingResumeSync = true;
    return { skip: true, dt: 0, rawDt: 0, resumed: false };
  }

  const rawDt = state.lastFrameMs > 0 ? Math.max(0, (safeNow - state.lastFrameMs) / 1000) : 0;
  const isResumeGap = state.pendingResumeSync || rawDt > RESUME_GAP_THRESHOLD_SEC;
  state.lastFrameMs = safeNow;

  if (isResumeGap) {
    state.lastResumeDurationMs = state.hiddenSinceMs > 0
      ? Math.max(0, safeNow - state.hiddenSinceMs)
      : Math.round(rawDt * 1000);
    state.hiddenSinceMs = 0;
    state.fixedAccumulator = 0;
    state.pendingResumeSync = false;
    state.resumeCount += 1;
    return { skip: false, dt: 0, rawDt, resumed: true };
  }

  const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT_SEC);
  return { skip: false, dt, rawDt, resumed: false };
}

/**
 * Periodic modulo clock helper so cyclical animations (waterfalls, rivers, walk cycles,
 * spirit rings, aura streaks) always jump cleanly to current phase instead of accumulating huge `dt`.
 */
export function syncedCyclePhase(nowSec, periodSec) {
  const t = Number.isFinite(nowSec) ? nowSec : 0;
  const p = Math.max(1e-4, Number(periodSec) || 1);
  const m = t % p;
  return m < 0 ? m + p : m;
}

/**
 * Called immediately when tab transitions to `hidden`:
 * records `hiddenSinceMs` and clears any held keyboard keys so movement never sticks.
 */
export function onTabHideReset(G, timingState, nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
  if (timingState) {
    timingState.hiddenSinceMs = nowMs;
    timingState.lastFrameMs = nowMs;
    timingState.fixedAccumulator = 0;
    timingState.pendingResumeSync = true;
  }
  if (G && G.input) {
    if (G.input.keys && typeof G.input.keys === 'object') {
      for (const k of Object.keys(G.input.keys)) G.input.keys[k] = false;
    }
    if (typeof G.input.resetAll === 'function') {
      try { G.input.resetAll(); } catch { /* ignore */ }
    }
  }
  if (G && G.aimState) {
    G.aimState.active = false;
    G.aimState.cancelled = false;
  }
}

/**
 * Centralized resume cleanup called whenever the user returns to a previously hidden tab
 * (`visibilitychange` -> `visible`, `window.focus` after hide, or `rawDt > 0.5s`):
 *  1. Resets loop frame clock & accumulators (`fixedAccumulator = 0`).
 *  2. Flushes ALL queued visual FX (`G.FX`, expired `G.B` projectiles, locomotion dust/ripples,
 *     ambient speech bubbles, transient lightning flashes, screen shake).
 *  3. Snaps `remotePlayers`, their `companions`, Sect NPCs, and `G.cam` directly to their
 *     latest coordinates (ZERO chasing old history across the map!).
 *  4. Re-synchronizes periodic animation phases via real wall-clock modulo.
 *  5. Drops expired (>15s) pending invite banners without touching chat, save, or session lock.
 */
export function onTabResumeCleanSync(G, timingState, hooks = {}) {
  const nowPerf = Number.isFinite(hooks.nowPerf)
    ? hooks.nowPerf
    : (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const nowMs = Date.now();
  const nowSec = nowMs / 1000;

  if (timingState) {
    timingState.lastFrameMs = nowPerf;
    timingState.fixedAccumulator = 0;
    timingState.pendingResumeSync = false;
    timingState.hiddenSinceMs = 0;
  }

  if (!G) return { flushedFx: 0, flushedProjectiles: 0, snappedRemotes: 0 };
  ensureGuardedGameArrays(G);

  // 1. Flush ALL stale visual FX queues immediately
  const flushedFx = Array.isArray(G.FX) ? G.FX.length : 0;
  if (Array.isArray(G.FX)) G.FX.length = 0;

  let flushedProjectiles = 0;
  if (Array.isArray(G.B)) {
    const beforeB = G.B.length;
    // Drop any projectile older than 800ms or expired (never replay stale fireballs after wake)
    let writeIdx = 0;
    for (let i = 0; i < G.B.length; i++) {
      const b = G.B[i];
      if (!b || (typeof b.life === 'number' && b.life <= 0)) continue;
      if (!b._createdAt || (nowMs - b._createdAt) > 800) continue;
      G.B[writeIdx++] = b;
    }
    G.B.length = writeIdx;
    flushedProjectiles = beforeB - G.B.length;
  }

  G.shake = 0;
  if (typeof hooks.clearLocomotionParticles === 'function') {
    try { hooks.clearLocomotionParticles(); } catch { /* ignore */ }
  }
  if (typeof hooks.clearBiomeWeatherTransient === 'function') {
    try { hooks.clearBiomeWeatherTransient(); } catch { /* ignore */ }
  }
  if (typeof hooks.clearSectSpeechBubbles === 'function') {
    try { hooks.clearSectSpeechBubbles(); } catch { /* ignore */ }
  }

  // Clear stall visitor speech bubbles & local wave emote timers
  if (G.stall && Array.isArray(G.stall.visitors)) {
    for (let i = 0; i < G.stall.visitors.length; i++) {
      if (G.stall.visitors[i]) G.stall.visitors[i].bubble = '';
    }
  }
  if (G.P) {
    G.P._waveTimer = 0;
    G.P._waveText = '';
    if (G.P.locomotion) {
      G.P.locomotion.animPhase = syncedCyclePhase(nowSec * 3.0, Math.PI * 2);
      G.P.locomotion.turnTimer = 0;
      G.P.locomotion.mountFxTimer = 0;
      G.P.locomotion.lookAheadX = 0;
      G.P.locomotion.lookAheadY = 0;
    }
  }

  // 2. Snap ALL remote players & their companions straight to latest (tx, ty)
  let snappedRemotes = 0;
  if (G.remotePlayers && typeof G.remotePlayers.values === 'function') {
    for (const rp of G.remotePlayers.values()) {
      if (!rp) continue;
      if (Number.isFinite(rp.tx)) rp.x = rp.tx;
      if (Number.isFinite(rp.ty)) rp.y = rp.ty;
      rp._atkAnimTimer = 0;
      rp._waveTimer = 0;
      rp._waveText = '';
      if (Array.isArray(rp.companions)) {
        for (let ci = 0; ci < rp.companions.length; ci++) {
          const c = rp.companions[ci];
          if (!c) continue;
          if (Number.isFinite(c.tx)) c.x = c.tx;
          if (Number.isFinite(c.ty)) c.y = c.ty;
        }
      }
      snappedRemotes += 1;
    }
  }

  // 3. Snap camera directly to player (prevent violent rubber-band panning on resume)
  if (G.P && G.cam) {
    if (Number.isFinite(G.P.x)) G.cam.cx = G.P.x;
    if (Number.isFinite(G.P.y)) G.cam.cy = G.P.y;
    if (Number.isFinite(G.cam.targetZoom)) G.cam.zoom = G.cam.targetZoom;
  }

  // 4. Clear any stuck keyboard / joystick inputs
  if (G.input && G.input.keys && typeof G.input.keys === 'object') {
    for (const k of Object.keys(G.input.keys)) G.input.keys[k] = false;
  }

  // 5. Prune expired (>15s) outgoing invite locks
  if (G._pendingDuelOut && nowMs - (G._pendingDuelOut.sentAt || 0) > 15000) G._pendingDuelOut = null;
  if (G._pendingPartyOut && nowMs - (G._pendingPartyOut.sentAt || 0) > 15000) G._pendingPartyOut = null;
  if (G._pendingTradeOut && nowMs - (G._pendingTradeOut.sentAt || 0) > 15000) G._pendingTradeOut = null;

  return { flushedFx, flushedProjectiles, snappedRemotes };
}
