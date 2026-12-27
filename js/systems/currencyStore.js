// ============================================================================
// CANONICAL SINGLE-SOURCE CURRENCY STORE (`js/systems/currencyStore.js`)
//
// Eliminates ALL currency drift (e.g. `4.718` vs `4.318` 400 LT mismatch)
// across Top-Left HUD, Bối Bao, Kho Đồ, Võ Học, Lò Rèn, Sơn Môn, Nhật Ký
// Nhiệm Vụ, Lôi Đài and every other UI surface.
//
// Rules:
//   - `P.gold` is the ONLY canonical Linh Thạch balance in runtime memory
//     (`P.linhThach` is kept strictly synchronized as a non-divergent mirror).
//   - `P.spiritCrystal` is the ONLY canonical Tiên Ngọc / KNB balance.
//   - Every balance change emits `currency:changed` (DOM CustomEvent + JS listeners)
//     and immediately patches every `[data-res-gold]`, `[data-ui-gold]`,
//     `[data-canonical-gold]`, `[data-res-crys]`, `[data-hub-crystal]` node!
// ============================================================================

const _listeners = new Set();

function safeCurrencyInt(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
}

export function getCanonicalCurrencies(P) {
  if (!P || typeof P !== 'object') {
    return { linhThach: 0, gold: 0, knb: 0, spiritCrystal: 0 };
  }
  const linhThach = safeCurrencyInt(P.gold ?? P.linhThach, 0);
  const knb = safeCurrencyInt(P.spiritCrystal ?? P.knb, 0);
  // Keep mirrors tightly bound so legacy field readers can NEVER drift
  if (P.gold !== linhThach) P.gold = linhThach;
  if (P.linhThach !== linhThach) P.linhThach = linhThach;
  if (P.spiritCrystal !== knb) P.spiritCrystal = knb;
  return {
    linhThach,
    gold: linhThach,
    knb,
    spiritCrystal: knb,
  };
}

export function formatCanonicalCurrency(val, compact = false) {
  const v = safeCurrencyInt(val, 0);
  if (compact && v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  return v.toLocaleString('vi-VN');
}

export function syncAllCurrencyDomNodes(P) {
  if (typeof document === 'undefined' || !P) return;
  const cur = getCanonicalCurrencies(P);
  const fullGold = formatCanonicalCurrency(cur.linhThach, false);
  const fullKnb = formatCanonicalCurrency(cur.knb, false);

  document.querySelectorAll('[data-res-gold], [data-ui-gold], [data-canonical-gold]').forEach((el) => {
    const isCompact = el.dataset.currencyCompact === '1';
    const nextTxt = isCompact ? formatCanonicalCurrency(cur.linhThach, true) : fullGold;
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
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
  const cur = getCanonicalCurrencies(P).linhThach;
  const d = Number(delta);
  if (!Number.isFinite(d) || d === 0) return cur;
  return setCanonicalGold(P, Math.max(0, Math.round(cur + d)), reason);
}

export function spendCanonicalGold(P, amount, reason = 'spend_gold') {
  if (!P) return { ok: false, gold: 0 };
  const cost = safeCurrencyInt(amount, 0);
  const cur = getCanonicalCurrencies(P).linhThach;
  if (cur < cost) return { ok: false, gold: cur };
  const next = setCanonicalGold(P, cur - cost, reason);
  return { ok: true, gold: next };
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
  return setCanonicalKnb(P, Math.max(0, Math.round(cur + d)), reason);
}

export function subscribeCurrencyChanged(fn) {
  if (typeof fn !== 'function') return () => {};
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

