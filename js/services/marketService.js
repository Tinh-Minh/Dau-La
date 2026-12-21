import { transferDivineFurnaceOwnership } from '../config/furnaces.js';
// Async Market & P2P Trade Service with LocalStorageAdapter (shared across all accounts on same device; ready for REST/DB swap)
import { makeItem, makeMaterial, getMarketPrice } from '../config/items.js';

const MARKET_KEY = 'dtdl_market_v1';
const PAYOUTS_KEY = 'dtdl_payouts_v1';
const TRADES_KEY = 'dtdl_trades_v1';
export const MARKET_FEE_RATE = 0.05; // 5% listing sale fee (anti-inflation)

// Safe storage fallback for headless Node tests
const memStore = new Map();
function sGet(k) {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(k);
  } catch { /* ignore */ }
  return memStore.has(k) ? memStore.get(k) : null;
}
function sSet(k, v) {
  try {
    if (typeof localStorage !== 'undefined') { localStorage.setItem(k, v); return; }
  } catch { /* ignore */ }
  memStore.set(k, v);
}

function readJson(k, def) {
  try {
    const raw = sGet(k);
    return raw ? JSON.parse(raw) : def;
  } catch {
    return def;
  }
}
function writeJson(k, val) {
  sSet(k, JSON.stringify(val));
}

function seedAIListingsIfEmpty(list) {
  if (list.length > 0) return list;
  const now = Date.now();
  const seedItems = [
    { sellerId: 'ai_dan_su', sellerName: 'Đan Sư Lăng Vân (AI)', item: { ...makeMaterial('herb_1000', 2), stack: 2 }, price: 118 },
    { sellerId: 'ai_tho_ren', sellerName: 'Thợ Rèn Thiết Thủ (AI)', item: { ...makeItem(2, 'weapon'), enh: 5 }, price: 320 },
    { sellerId: 'ai_kiem_tu', sellerName: 'Kiếm Tu Diệp Phàm (AI)', item: { ...makeMaterial('enhance_stone', 5), stack: 5 }, price: 92 },
    { sellerId: 'ai_tien_nu', sellerName: 'Tiên Nữ Bạch Sương (AI)', item: { ...makeMaterial('protect_charm', 1), stack: 1 }, price: 88 },
  ];
  const seeded = seedItems.map((s, idx) => ({
    id: `lst_ai_${idx}_${now}`,
    sellerId: s.sellerId,
    sellerName: s.sellerName,
    item: s.item,
    price: s.price,
    marketRef: getMarketPrice(s.item) * (s.item.stack || 1),
    createdAt: now - (4 - idx) * 60000,
    status: 'active',
    isAI: true,
  }));
  writeJson(MARKET_KEY, seeded);
  return seeded;
}

export const LocalStorageMarketAdapter = {
  async listListings({ slot = 'all', minTier = 0, maxPrice = Infinity, search = '' } = {}) {
    let list = readJson(MARKET_KEY, []);
    list = seedAIListingsIfEmpty(list);
    const q = (search || '').trim().toLowerCase();
    return list
      .filter((l) => l.status === 'active')
      .filter((l) => slot === 'all' || (l.item && l.item.s === slot))
      .filter((l) => (l.item ? (l.item.t || 0) : 0) >= minTier)
      .filter((l) => l.price <= maxPrice)
      .filter((l) => !q || (l.item && l.item.n.toLowerCase().includes(q)) || (l.sellerName || '').toLowerCase().includes(q))
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  async getListingById(listingId) {
    const list = readJson(MARKET_KEY, []);
    return list.find((l) => l.id === listingId) || null;
  },

  async createListing({ sellerId, sellerName, item, price }) {
    if (!item || !price || price < 1) return { ok: false, error: 'Vật phẩm hoặc giá bán không hợp lệ.' };
    const list = seedAIListingsIfEmpty(readJson(MARKET_KEY, []));
    const dup = list.find((l) => l.status === 'active' && l.item && (
      (item.uid && l.item.uid === item.uid) ||
      (item.kind === 'furnace' && item.isDivineUnique && item.furnaceId && l.item.furnaceId === item.furnaceId)
    ));
    if (dup) {
      return { ok: false, error: 'Vật phẩm / Đan Lô này đang được treo bán trên Chợ, không thể đăng trùng!' };
    }
    const listing = {
      id: `lst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      sellerId,
      sellerName: sellerName || 'Tu Sĩ',
      item: JSON.parse(JSON.stringify(item)),
      price: Math.round(price),
      marketRef: getMarketPrice(item) * (item.stack || 1),
      createdAt: Date.now(),
      status: 'active',
      isAI: false,
    };
    list.unshift(listing);
    writeJson(MARKET_KEY, list);
    return { ok: true, listing };
  },

  // Atomic purchase: prevents duplicate buys, deducts 5% market fee, queues payout to sellerId!
  async buyListing({ listingId, buyerId, buyerName, buyerGold }) {
    const list = readJson(MARKET_KEY, []);
    const idx = list.findIndex((l) => l.id === listingId && l.status === 'active');
    if (idx < 0) return { ok: false, error: 'Vật phẩm đã có người mua hoặc bị gỡ khỏi Chợ.' };
    const listing = list[idx];
    if (listing.sellerId === buyerId) return { ok: false, error: 'Không thể tự mua vật phẩm do chính mình đăng bán.' };
    if (buyerGold < listing.price) return { ok: false, error: `Không đủ ${listing.price} Linh Thạch.` };

    // Mark sold atomically before returning item copy
    listing.status = 'sold';
    listing.buyerId = buyerId;
    listing.buyerName = buyerName || 'Tu Sĩ';
    listing.soldAt = Date.now();
    writeJson(MARKET_KEY, list);
    if (listing.item && listing.item.kind === 'furnace' && listing.item.isDivineUnique && listing.item.furnaceId) {
      transferDivineFurnaceOwnership(listing.item.furnaceId, buyerId || buyerName);
      listing.item.ownerId = buyerId || buyerName;
    }

    const fee = Math.max(1, Math.round(listing.price * MARKET_FEE_RATE));
    const netGold = Math.max(1, listing.price - fee);

    // Queue payout for seller (so when Account A logs back in, they claim their Linh Thạch!)
    if (!listing.isAI) {
      const payouts = readJson(PAYOUTS_KEY, []);
      payouts.push({
        id: `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        sellerId: listing.sellerId,
        buyerName: listing.buyerName,
        itemName: listing.item.n,
        gross: listing.price,
        fee,
        netGold,
        ts: Date.now(),
      });
      writeJson(PAYOUTS_KEY, payouts);
    }

    return {
      ok: true,
      item: JSON.parse(JSON.stringify(listing.item)),
      price: listing.price,
      fee,
      netGold,
      sellerName: listing.sellerName,
    };
  },

  async cancelListing({ listingId, sellerId }) {
    const list = readJson(MARKET_KEY, []);
    const idx = list.findIndex((l) => l.id === listingId && l.status === 'active' && l.sellerId === sellerId);
    if (idx < 0) return { ok: false, error: 'Không tìm thấy tin đăng đang hoạt động của bạn.' };
    const listing = list[idx];
    listing.status = 'cancelled';
    writeJson(MARKET_KEY, list);
    return { ok: true, item: JSON.parse(JSON.stringify(listing.item)) };
  },

  async claimPayouts(sellerId) {
    const payouts = readJson(PAYOUTS_KEY, []);
    const mine = payouts.filter((p) => p.sellerId === sellerId);
    if (!mine.length) return { ok: true, totalGold: 0, records: [] };
    const rest = payouts.filter((p) => p.sellerId !== sellerId);
    writeJson(PAYOUTS_KEY, rest);
    const totalGold = mine.reduce((s, p) => s + (p.netGold || 0), 0);
    return { ok: true, totalGold, records: mine };
  },

  async getPendingPayoutCount(sellerId) {
    const payouts = readJson(PAYOUTS_KEY, []);
    return payouts.filter((p) => p.sellerId === sellerId).length;
  },

  // --- Atomic 2-Sided Direct Trade (Giao Dịch Trực Tiếp) ---
  async executeAtomicDirectTrade({ myItems, myGold, partnerItems, partnerGold, partnerName }) {
    // Validates non-negative values and returns deep-cloned swapped payloads atomically
    if (myGold < 0 || partnerGold < 0) return { ok: false, error: 'Số Linh Thạch giao dịch không hợp lệ.' };
    const record = {
      id: `trd_${Date.now().toString(36)}`,
      partnerName: partnerName || 'Đạo Hữu',
      myGold: Math.round(myGold),
      partnerGold: Math.round(partnerGold),
      myCount: (myItems || []).length,
      partnerCount: (partnerItems || []).length,
      ts: Date.now(),
    };
    const log = readJson(TRADES_KEY, []);
    log.unshift(record);
    writeJson(TRADES_KEY, log.slice(0, 40));
    for (const it of (myItems || [])) {
      if (it && it.kind === 'furnace' && it.isDivineUnique && it.furnaceId) {
        transferDivineFurnaceOwnership(it.furnaceId, partnerName || 'partner');
      }
    }
    return {
      ok: true,
      receivedItems: JSON.parse(JSON.stringify(partnerItems || [])),
      receivedGold: Math.round(partnerGold),
      givenGold: Math.round(myGold),
      record,
    };
  },

  async getTradeHistory() {
    return readJson(TRADES_KEY, []);
  },
};

let activeAdapter = LocalStorageMarketAdapter;
export function setMarketAdapter(adapter) { activeAdapter = adapter; }

export const marketService = {
  listListings: (opts) => activeAdapter.listListings(opts),
  getListingById: (id) => activeAdapter.getListingById(id),
  createListing: (payload) => activeAdapter.createListing(payload),
  buyListing: (payload) => activeAdapter.buyListing(payload),
  cancelListing: (payload) => activeAdapter.cancelListing(payload),
  claimPayouts: (sellerId) => activeAdapter.claimPayouts(sellerId),
  getPendingPayoutCount: (sellerId) => activeAdapter.getPendingPayoutCount(sellerId),
  executeAtomicDirectTrade: (payload) => activeAdapter.executeAtomicDirectTrade(payload),
  getTradeHistory: () => activeAdapter.getTradeHistory(),
};
