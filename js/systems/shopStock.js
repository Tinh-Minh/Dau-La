// Limited Shop Stock & Real-Time Restock Timer Manager
// Every purchasable item (rods, seeds, general items) has stock + countdown restock timer.

export function ensureShopStockState(P) {
  if (!P) return {};
  if (!P.shopStockState || typeof P.shopStockState !== 'object') {
    P.shopStockState = {};
  }
  return P.shopStockState;
}

export function getShopStockEntry(P, shopId, itemId, maxStock = 5, restockSec = 120, nowMs = Date.now()) {
  const store = ensureShopStockState(P);
  const key = `${shopId}:${itemId}`;
  let entry = store[key];
  if (!entry || typeof entry.stock !== 'number') {
    entry = {
      stock: Math.max(0, maxStock),
      maxStock: Math.max(1, maxStock),
      restockSec: Math.max(15, restockSec),
      restockAtMs: 0,
    };
    store[key] = entry;
  }
  entry.maxStock = Math.max(1, maxStock);
  entry.restockSec = Math.max(15, restockSec);

  if (entry.restockAtMs > 0 && nowMs >= entry.restockAtMs) {
    entry.stock = entry.maxStock;
    entry.restockAtMs = 0;
  }

  const remSec = entry.restockAtMs > nowMs ? Math.ceil((entry.restockAtMs - nowMs) / 1000) : 0;
  return {
    key,
    stock: entry.stock,
    maxStock: entry.maxStock,
    restockSec: entry.restockSec,
    remSec,
    outOfStock: entry.stock <= 0,
  };
}

export function consumeShopStock(P, shopId, itemId, qty = 1, maxStock = 5, restockSec = 120, nowMs = Date.now()) {
  const info = getShopStockEntry(P, shopId, itemId, maxStock, restockSec, nowMs);
  if (info.stock < qty) {
    return {
      ok: false,
      error: info.stock <= 0
        ? `Hết hàng! Đang nhập mới — làm mới sau ${formatRestockCountdown(info.remSec || restockSec)}.`
        : `Chỉ còn ${info.stock}/${info.maxStock} món (làm mới sau ${formatRestockCountdown(info.remSec || restockSec)}).`,
      info,
    };
  }
  const store = ensureShopStockState(P);
  const entry = store[info.key];
  entry.stock = Math.max(0, entry.stock - qty);
  if (entry.stock <= 0 || !entry.restockAtMs) {
    entry.restockAtMs = nowMs + entry.restockSec * 1000;
  }
  return {
    ok: true,
    info: getShopStockEntry(P, shopId, itemId, maxStock, restockSec, nowMs),
  };
}

export function formatRestockCountdown(sec = 0) {
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r > 0 ? `${m}p${r}s` : `${m}p`;
  }
  return `${s}s`;
}

