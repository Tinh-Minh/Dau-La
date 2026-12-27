// ============================================================================
// CANONICAL DUAL-TIER CURRENCY STORE (`js/systems/currencyStore.js`)
//
// Single Source of Truth for ALL Spirit Stones & Diamonds (Kim Cương / KNB):
//   - Exchange Rate: 1 Linh Thạch Thượng Phẩm (LTTP) = 100 Linh Thạch Hạ Phẩm (LTHP)
//   - Stored as ONE safe non-negative integer `totalHaPham` (`P.gold` / `P.linhThach`),
//     100% backward-compatible with PostgreSQL `gold` integer column (ZERO float drift!).
//   - Cross-denomination spending: `canAffordSpiritStones` / `spendSpiritStones`
//     always evaluates strictly on `totalHaPham` (100:1 rate, NEVER 1:1!), auto-breaking
//     Thượng Phẩm into Hạ Phẩm change and auto-combining Hạ Phẩm up to Thượng Phẩm!
//   - `P.spiritCrystal` is the ONLY canonical Kim Cương (KNB) balance.
// ============================================================================

import {
  LT_EXCHANGE_RATE,
  rollMobLinhThachHaPhamDrop,
  rollOreLinhThachHaPhamDrop,
  rollBossChestDiamondDrop,
} from '../config/balanceConstants.js';

export {
  LT_EXCHANGE_RATE,
  rollMobLinhThachHaPhamDrop,
  rollOreLinhThachHaPhamDrop,
  rollBossChestDiamondDrop,
};

export const SPIRIT_STONE_TOOLTIP = '1 Linh Thạch Thượng Phẩm = 100 Linh Thạch Hạ Phẩm';

const _listeners = new Set();

function safeCurrencyInt(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;
}

export function splitSpiritStones(totalHaPham) {
  const total = safeCurrencyInt(totalHaPham, 0);
  const thuongPham = Math.floor(total / LT_EXCHANGE_RATE);
  const haPham = total % LT_EXCHANGE_RATE;
  return { totalHaPham: total, thuongPham, haPham };
}

export function toHaPham(thuongPham = 0, haPham = 0) {
  const tp = Math.max(0, Math.floor(Number(thuongPham) || 0));
  const hp = Math.max(0, Math.floor(Number(haPham) || 0));
  return Math.max(0, Math.floor(tp * LT_EXCHANGE_RATE + hp));
}

/**
 * Full dual-tier Spirit Stone formatter for Popups, Shops, Forges, Market, Trades:
 *   - `< 100`: `XX Hạ Phẩm` (short: `XX Hạ`)
 *   - `>= 100` exact multiple: `X Thượng Phẩm` (short: `X Thượng`)
 *   - `>= 100` with remainder: `X Thượng · Y Hạ`
 */
export function formatSpiritStones(totalHaPham, { short = false } = {}) {
  const { thuongPham, haPham } = splitSpiritStones(totalHaPham);
  if (thuongPham === 0) {
    return `${haPham.toLocaleString('vi-VN')} ${short ? 'Hạ' : 'Hạ Phẩm'}`;
  }
  const tpStr = thuongPham.toLocaleString('vi-VN');
  if (haPham === 0) {
    return `${tpStr} ${short ? 'Thượng' : 'Thượng Phẩm'}`;
  }
  return `${tpStr} Thượng · ${haPham} Hạ`;
}

/**
 * Ultra-compact formatter strictly for the 336×118 Top-Left HUD strip so it NEVER
 * overflows into Kim Cương or the World Clock:
 *   - `< 100`:             `45H`
 *   - `100..99.999` exact: `43Th`
 *   - `100..99.999` rem:   `43Th·18H`
 *   - `>= 100.000` (>= 1.000 Thượng): `1.250Th`
 */
export function formatSpiritStonesHud(totalHaPham) {
  const { thuongPham, haPham } = splitSpiritStones(totalHaPham);
  if (thuongPham === 0) return `${haPham}H`;
  if (thuongPham >= 1000 || haPham === 0) {
    return `${thuongPham.toLocaleString('vi-VN')}Th`;
  }
  return `${thuongPham.toLocaleString('vi-VN')}Th·${haPham}H`;
}

export function getCanonicalCurrencies(P) {
  if (!P || typeof P !== 'object') {
    return {
      totalHaPham: 0,
      thuongPham: 0,
      haPham: 0,
      linhThach: 0,
      gold: 0,
      knb: 0,
      spiritCrystal: 0,
    };
  }
  const totalHaPham = safeCurrencyInt(P.gold ?? P.linhThach, 0);
  const knb = safeCurrencyInt(P.spiritCrystal ?? P.knb, 0);
  const { thuongPham, haPham } = splitSpiritStones(totalHaPham);
  // Keep mirrors tightly bound so legacy field readers can NEVER drift
  if (P.gold !== totalHaPham) P.gold = totalHaPham;
  if (P.linhThach !== totalHaPham) P.linhThach = totalHaPham;
  if (P.spiritCrystal !== knb) P.spiritCrystal = knb;
  return {
    totalHaPham,
    thuongPham,
    haPham,
    linhThach: totalHaPham,
    gold: totalHaPham,
    knb,
    spiritCrystal: knb,
  };
}

export function formatCanonicalCurrency(val, compact = false) {
  const v = safeCurrencyInt(val, 0);
  if (compact && v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  return v.toLocaleString('vi-VN');
}

export function canAffordSpiritStones(P, costInHaPham) {
  if (!P) return false;
  const cost = safeCurrencyInt(costInHaPham, 0);
  return getCanonicalCurrencies(P).totalHaPham >= cost;
}

export function spendSpiritStones(P, costInHaPham, reason = 'spend_spirit_stones') {
  if (!P) return { ok: false, gold: 0, totalHaPham: 0, thuongPham: 0, haPham: 0 };
  const cost = safeCurrencyInt(costInHaPham, 0);
  const cur = getCanonicalCurrencies(P).totalHaPham;
  if (cur < cost) {
    const sp = splitSpiritStones(cur);
    return { ok: false, gold: cur, ...sp };
  }
  const next = setCanonicalGold(P, cur - cost, reason);
  const sp = splitSpiritStones(next);
  return { ok: true, gold: next, ...sp };
}

export function syncAllCurrencyDomNodes(P) {
  if (typeof document === 'undefined' || !P) return;
  const cur = getCanonicalCurrencies(P);
  const fullGold = formatSpiritStones(cur.totalHaPham, { short: true });
  const hudGold = formatSpiritStonesHud(cur.totalHaPham);
  const fullKnb = formatCanonicalCurrency(cur.knb, false);

  document.querySelectorAll('[data-res-gold], [data-ui-gold], [data-canonical-gold]').forEach((el) => {
    const isCompact = el.dataset.currencyCompact === '1';
    const nextTxt = isCompact ? hudGold : fullGold;
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
    const pill = el.closest('.ui-res-pill, .jx-curr-pill') || el;
    if (pill && pill.getAttribute('title') !== SPIRIT_STONE_TOOLTIP) {
      pill.setAttribute('title', SPIRIT_STONE_TOOLTIP);
    }
  });
  document.querySelectorAll('[data-res-crys], [data-hub-crystal], [data-canonical-knb]').forEach((el) => {
    const isCompact = el.dataset.currencyCompact === '1';
    const nextTxt = isCompact ? formatCanonicalCurrency(cur.knb, true) : fullKnb;
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
  });
}

export function emitCurrencyChanged(P, reason = 'update') {
  const snapshot = getCanonicalCurrencies(P);
  syncAllCurrencyDomNodes(P);
  for (const fn of _listeners) {
    try { fn(snapshot, reason, P); } catch { /* ignore */ }
  }
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('currency:changed', { detail: { ...snapshot, reason } }));
    } catch { /* ignore */ }
  }
  return snapshot;
}

export function setCanonicalGold(P, nextVal, reason = 'set_gold') {
  if (!P) return 0;
  const clean = safeCurrencyInt(nextVal, 0);
  P.gold = clean;
  P.linhThach = clean;
  emitCurrencyChanged(P, reason);
  return clean;
}

export function addCanonicalGold(P, delta, reason = 'add_gold') {
  if (!P) return 0;
  const cur = getCanonicalCurrencies(P).totalHaPham;
  const d = Number(delta);
  if (!Number.isFinite(d) || d === 0) return cur;
  return setCanonicalGold(P, Math.max(0, Math.floor(cur + d)), reason);
}

export function spendCanonicalGold(P, amount, reason = 'spend_gold') {
  return spendSpiritStones(P, amount, reason);
}

export function setCanonicalKnb(P, nextVal, reason = 'set_knb') {
  if (!P) return 0;
  const clean = safeCurrencyInt(nextVal, 0);
  P.spiritCrystal = clean;
  emitCurrencyChanged(P, reason);
  return clean;
}

export function addCanonicalKnb(P, delta, reason = 'add_knb') {
  if (!P) return 0;
  const cur = getCanonicalCurrencies(P).knb;
  const d = Number(delta);
  if (!Number.isFinite(d) || d === 0) return cur;
  return setCanonicalKnb(P, Math.max(0, Math.floor(cur + d)), reason);
}

export function spendCanonicalKnb(P, amount, reason = 'spend_knb') {
  if (!P) return { ok: false, knb: 0 };
  const cost = safeCurrencyInt(amount, 0);
  const cur = getCanonicalCurrencies(P).knb;
  if (cur < cost) return { ok: false, knb: cur };
  const next = setCanonicalKnb(P, cur - cost, reason);
  return { ok: true, knb: next };
}

export function subscribeCurrencyChanged(fn) {
  if (typeof fn !== 'function') return () => {};
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}
