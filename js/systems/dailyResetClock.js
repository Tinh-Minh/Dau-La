// ============================================================================
// SERVER-SYNCED MIDNIGHT RESET CLOCK (`js/systems/dailyResetClock.js` — v2.16.16)
// Timezone: UTC+7 (Asia/Ho_Chi_Minh), synced with Supabase `server_now`.
// Hard reset at exact 00:00:00 every day regardless of quest completion state!
// ============================================================================

import { getSyncedServerNow } from '../core/worldClock.js';

export const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
export const ONE_DAY_MS = 24 * 60 * 60 * 1000;

let _testNowOverrideMs = null;

/**
 * Optional deterministic clock override for automated midnight-crossing tests.
 * Pass `null` to restore live server-synced clock.
 */
export function setDailyResetTestNowMs(msOrNull) {
  _testNowOverrideMs = (msOrNull != null && Number.isFinite(Number(msOrNull)))
    ? Math.floor(Number(msOrNull))
    : null;
}

export function getAuthoritativeNowMs(explicitNowMs = null) {
  if (explicitNowMs != null && Number.isFinite(Number(explicitNowMs))) {
    return Math.floor(Number(explicitNowMs));
  }
  if (_testNowOverrideMs != null) return _testNowOverrideMs;
  try {
    const s = getSyncedServerNow();
    if (Number.isFinite(s) && s > 0) return Math.floor(s);
  } catch { /* fallback */ }
  return Date.now();
}

/**
 * Returns `YYYY-MM-DD` strictly in UTC+7 (Asia/Ho_Chi_Minh).
 */
export function getCurrentDayKey(explicitNowMs = null) {
  const nowMs = getAuthoritativeNowMs(explicitNowMs);
  const shifted = new Date(nowMs + VN_UTC_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Exact milliseconds remaining until the next 00:00:00 UTC+7.
 */
export function getMsUntilNextMidnightVN(explicitNowMs = null) {
  const nowMs = getAuthoritativeNowMs(explicitNowMs);
  const vnMs = nowMs + VN_UTC_OFFSET_MS;
  const elapsedToday = ((vnMs % ONE_DAY_MS) + ONE_DAY_MS) % ONE_DAY_MS;
  const rem = ONE_DAY_MS - elapsedToday;
  return rem <= 0 ? ONE_DAY_MS : rem;
}

export function formatResetCountdownHHMMSS(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function getResetCountdownLabel(explicitNowMs = null) {
  return `Reset sau: ${formatResetCountdownHHMMSS(getMsUntilNextMidnightVN(explicitNowMs))}`;
}

/**
 * Zero-Flash Live Countdown Mount:
 * Mutates ONLY `el.textContent` every 1 second (NEVER redraws parent modal!).
 * Fires `onMidnightCross(newDayKey)` immediately when `currentDayKey` rolls over 00:00:00.
 */
export function mountLiveResetCountdown(el, onMidnightCross = null) {
  if (!el || typeof setInterval !== 'function') return () => {};
  let lastDayKey = getCurrentDayKey();
  const tick = () => {
    if (!el.isConnected) {
      clearInterval(timer);
      return;
    }
    const curKey = getCurrentDayKey();
    const nextTxt = getResetCountdownLabel();
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
    if (curKey !== lastDayKey) {
      lastDayKey = curKey;
      if (typeof onMidnightCross === 'function') {
        try { onMidnightCross(curKey); } catch { /* ignore */ }
      }
    }
  };
  tick();
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}
