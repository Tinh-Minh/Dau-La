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
 * STRICT SINGLE-DENOMINATION LAW (v2.16.16):
 * Every price, reward, gift, stall listing, order, auction bid, or 1-1 trade offer
 * MUST use STRICTLY ONE denomination (`ha_pham` OR `thuong_pham`) — NEVER mixed!
 * Fixed prices `< 100` stay integer Hạ Phẩm; `>= 100` round cleanly to integer Thượng Phẩm.
 */
export function normalizeSingleStonePrice(rawTotalHaPham) {
  const total = safeCurrencyInt(rawTotalHaPham, 0);
  if (total < LT_EXCHANGE_RATE) {
    return { currency: 'ha_pham', amount: total, totalHaPham: total };
  }
  const tp = Math.max(1, Math.round(total / LT_EXCHANGE_RATE));
  return { currency: 'thuong_pham', amount: tp, totalHaPham: tp * LT_EXCHANGE_RATE };
}

export function normalizeSingleStoneHaPham(rawTotalHaPham) {
  return normalizeSingleStonePrice(rawTotalHaPham).totalHaPham;
}

export function validateSingleStoneDenomination(payload) {
  if (payload == null) {
    return { ok: false, error: 'Dữ liệu Linh Thạch không hợp lệ.' };
  }
  if (typeof payload === 'number') {
    if (!Number.isFinite(payload) || payload < 0 || !Number.isInteger(payload)) {
      return { ok: false, error: 'Số lượng Linh Thạch phải là số nguyên không âm.' };
    }
    if (payload >= LT_EXCHANGE_RATE && payload % LT_EXCHANGE_RATE !== 0) {
      return { ok: false, error: 'Không được trộn lẫn Linh Thạch Thượng Phẩm và Linh Thạch Hạ Phẩm trong cùng một giá/phần thưởng!' };
    }
    const spec = normalizeSingleStonePrice(payload);
    return { ok: true, ...spec };
  }
  if (typeof payload !== 'object') {
    return { ok: false, error: 'Định dạng Linh Thạch không hợp lệ.' };
  }
  const hasMixed = Number(payload.haPham || 0) > 0 && Number(payload.thuongPham || 0) > 0;
  if (hasMixed) {
    return { ok: false, error: 'Vi phạm luật đơn mệnh giá: không được trộn đồng thời Linh Thạch Hạ Phẩm và Linh Thạch Thượng Phẩm!' };
  }
  if (payload.currency != null) {
    const c = String(payload.currency).trim().toLowerCase();
    const normUnit = (c === 'ha' || c === 'ha_pham') ? 'ha_pham' : (c === 'thuong' || c === 'thuong_pham') ? 'thuong_pham' : null;
    if (!normUnit) {
      return { ok: false, error: `Đơn vị Linh Thạch không hợp lệ: ${payload.currency}` };
    }
    const amt = Number(payload.amount);
    if (!Number.isFinite(amt) || amt < 0 || !Number.isInteger(amt)) {
      return { ok: false, error: 'Số lượng Linh Thạch phải là số nguyên không âm.' };
    }
    const totalHaPham = normUnit === 'thuong_pham' ? amt * LT_EXCHANGE_RATE : amt;
    return { ok: true, currency: normUnit, amount: amt, totalHaPham };
  }
  const hp = Number(payload.haPham || 0);
  const tp = Number(payload.thuongPham || 0);
  if (tp > 0) {
    if (!Number.isInteger(tp)) return { ok: false, error: 'Số Linh Thạch Thượng Phẩm phải là số nguyên.' };
    return { ok: true, currency: 'thuong_pham', amount: tp, totalHaPham: tp * LT_EXCHANGE_RATE };
  }
  if (hp >= 0) {
    if (!Number.isInteger(hp)) return { ok: false, error: 'Số Linh Thạch Hạ Phẩm phải là số nguyên.' };
    return { ok: true, currency: 'ha_pham', amount: hp, totalHaPham: hp };
  }
  return { ok: false, error: 'Số lượng Linh Thạch không hợp lệ.' };
}

export function assertSingleStoneDenomination(payload) {
  const res = validateSingleStoneDenomination(payload);
  if (!res.ok) {
    throw new Error(res.error || 'Vi phạm luật đơn mệnh giá Linh Thạch!');
  }
  return res;
}

export function stoneSpecToHaPham(spec) {
  return assertSingleStoneDenomination(spec).totalHaPham;
}

/**
 * STRICT SINGLE-DENOMINATION FORMATTER for ALL Prices, Rewards, Gifts, Auctions, Orders & Trades.
 * ALWAYS returns strictly `"X Linh Thạch Hạ Phẩm"` OR `"X Linh Thạch Thượng Phẩm"` — NEVER mixed!
 */
export function formatPriceOrReward(amountOrSpec, unit = null) {
  if (unit != null) {
    const c = String(unit).trim().toLowerCase();
    const amt = safeCurrencyInt(amountOrSpec, 0);
    if (c === 'thuong' || c === 'thuong_pham') {
      return `${amt.toLocaleString('vi-VN')} Linh Thạch Thượng Phẩm`;
    }
    return `${amt.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm`;
  }
  if (amountOrSpec && typeof amountOrSpec === 'object' && amountOrSpec.currency) {
    return formatPriceOrReward(amountOrSpec.amount, amountOrSpec.currency);
  }
  const spec = normalizeSingleStonePrice(amountOrSpec);
  return formatPriceOrReward(spec.amount, spec.currency);
}

export function grantSingleStoneReward(P, spec, reason = 'single_stone_reward') {
  const valid = assertSingleStoneDenomination(spec);
  if (!P || valid.totalHaPham <= 0) return valid;
  addCanonicalGold(P, valid.totalHaPham, reason);
  return valid;
}

/**
 * Full dual-tier Spirit Stone formatter for Popups, Shops, Forges, Market, Trades & HUD:
 *   ALWAYS full Vietnamese — ZERO abbreviations (`Hạ`, `H`, `Th`, `LT`, `LTHP`, `LTTP`):
 *   - `< 100`: `XX Linh Thạch Hạ Phẩm`
 *   - `>= 100` exact multiple: `X Linh Thạch Thượng Phẩm`
 *   - `>= 100` with remainder: `X Linh Thạch Thượng Phẩm · Y Linh Thạch Hạ Phẩm`
 */
export function formatSpiritStones(totalHaPham) {
  const { thuongPham, haPham } = splitSpiritStones(totalHaPham);
  if (thuongPham === 0) {
    return `${haPham.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm`;
  }
  const tpStr = thuongPham.toLocaleString('vi-VN');
  if (haPham === 0) {
    return `${tpStr} Linh Thạch Thượng Phẩm`;
  }
  return `${tpStr} Linh Thạch Thượng Phẩm · ${haPham.toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm`;
}

/**
 * Full Vietnamese HUD formatter (never uses cryptic `Th·` or `H` abbreviations).
 */
export function formatSpiritStonesHud(totalHaPham) {
  return formatSpiritStones(totalHaPham);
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
  const fullGold = formatSpiritStones(cur.totalHaPham);
  const fullKnb = formatCanonicalCurrency(cur.knb, false);

  document.querySelectorAll('[data-res-gold], [data-ui-gold], [data-canonical-gold]').forEach((el) => {
    if (el.textContent !== fullGold) el.textContent = fullGold;
    const pill = el.closest('.ui-res-pill, .jx-curr-pill') || el;
    if (pill && pill.getAttribute('title') !== SPIRIT_STONE_TOOLTIP) {
      pill.setAttribute('title', SPIRIT_STONE_TOOLTIP);
    }
  });
  document.querySelectorAll('[data-res-crys], [data-hub-crystal], [data-canonical-knb]').forEach((el) => {
    const nextTxt = `${fullKnb} Kim Cương`;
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
