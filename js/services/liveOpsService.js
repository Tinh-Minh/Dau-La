// ============================================================================
// STAGE 1 LIVEOPS, FEATURE FLAGS & TRIBULATION SESSION CLIENT SERVICE
// (`js/services/liveOpsService.js` — v2.18.0)
//
// Strictly Server-Authoritative via Supabase RPCs (`supabaseCloud.js` transport):
//   - Feature Flags kill-switches (`rpc_get_feature_flags`)
//   - System Mailbox (`rpc_mail_list`, `rpc_mail_claim`)
//   - 7-Day Daily Check-In (`rpc_daily_checkin_status`, `rpc_daily_checkin_claim`)
//   - Giftcodes (`rpc_redeem_gift_code`)
//   - Global Leaderboard 4 Boards (`rpc_get_global_leaderboard`)
//   - Anti-Combat-Logging Tribulation Sessions (`rpc_tribulation_begin/resolve/check_pending`)
//
// Zero Diamonds ever granted from LiveOps; Single-Denomination Spirit Stones only.
// ============================================================================

import { MAX_BAG, makeMaterial, addItemToBag, setGearDurabilityFlagEnabled } from '../config/items.js';
import { addCanonicalGold, validateSingleStoneDenomination, formatSpiritStones, LT_EXCHANGE_RATE } from '../systems/currencyStore.js';

export const DEFAULT_FEATURE_FLAGS = Object.freeze({
  open_world_death_penalty: true,
  gear_durability: true,
  tribulation_bottleneck_item: true,
  system_mailbox: true,
  daily_checkin: true,
  gift_codes: true,
  global_leaderboard: true,
  pk_karma_bounty_prison: true,
});

let _transport = null;
let _featureFlags = { ...DEFAULT_FEATURE_FLAGS };
let _featureFlagsSyncedAt = 0;
let _unreadMailCount = 0;
let _checkinCanClaimToday = false;
const _badgeListeners = new Set();

export function setLiveOpsTransport(t) {
  _transport = t && typeof t === 'object' ? t : null;
}

export function onLiveOpsBadgeChange(fn) {
  if (typeof fn !== 'function') return () => {};
  _badgeListeners.add(fn);
  return () => _badgeListeners.delete(fn);
}

function emitBadgeUpdate() {
  const payload = {
    unreadMailCount: _unreadMailCount,
    checkinCanClaimToday: _checkinCanClaimToday,
  };
  for (const fn of _badgeListeners) {
    try { fn(payload); } catch { /* ignore */ }
  }
}

export function getFeatureFlag(key, fallback = true) {
  if (!key) return fallback;
  if (Object.prototype.hasOwnProperty.call(_featureFlags, key)) {
    return Boolean(_featureFlags[key]);
  }
  return Boolean(fallback);
}

export function getAllFeatureFlags() {
  return { ..._featureFlags };
}

export function setFeatureFlagLocalOverride(key, value) {
  if (!key) return;
  _featureFlags[String(key)] = Boolean(value);
  if (key === 'gear_durability') setGearDurabilityFlagEnabled(Boolean(value));
}

export function resetFeatureFlagsToDefaults() {
  _featureFlags = { ...DEFAULT_FEATURE_FLAGS };
  setGearDurabilityFlagEnabled(Boolean(_featureFlags.gear_durability));
}

export async function syncFeatureFlags() {
  if (!_transport || typeof _transport.getFeatureFlags !== 'function') {
    setGearDurabilityFlagEnabled(Boolean(_featureFlags.gear_durability));
    return { ok: true, flags: getAllFeatureFlags(), source: 'default' };
  }
  try {
    const res = await _transport.getFeatureFlags();
    if (res && res.ok && res.flags && typeof res.flags === 'object') {
      _featureFlags = { ...DEFAULT_FEATURE_FLAGS };
      for (const [k, v] of Object.entries(res.flags)) {
        _featureFlags[k] = Boolean(v);
      }
      setGearDurabilityFlagEnabled(Boolean(_featureFlags.gear_durability));
      _featureFlagsSyncedAt = Date.now();
      return { ok: true, flags: getAllFeatureFlags(), serverNowMs: res.serverNowMs || Date.now(), source: 'server' };
    }
    return { ok: false, flags: getAllFeatureFlags(), error: res?.error || 'Không thể tải cấu hình tính năng.' };
  } catch (err) {
    return { ok: false, flags: getAllFeatureFlags(), error: String(err?.message || err) };
  }
}

export function getCachedLiveOpsBadges() {
  return {
    unreadMailCount: _unreadMailCount,
    checkinCanClaimToday: _checkinCanClaimToday,
    featureFlagsSyncedAt: _featureFlagsSyncedAt,
  };
}

export function countFreeBagSlots(P) {
  if (!P || !Array.isArray(P.bag)) return 0;
  return Math.max(0, MAX_BAG - P.bag.length);
}

/**
 * Counts how many NEW bag slots are needed for a LiveOps rewards bundle
 * (already existing stacks with the same `kind` and `bound` state need 0 extra slots).
 */
export function countNeededBagSlots(P, rewards) {
  if (!rewards || typeof rewards !== 'object') return 0;
  const items = Array.isArray(rewards.items) ? rewards.items : [];
  if (!items.length) return 0;
  const bag = Array.isArray(P?.bag) ? P.bag : [];
  let needed = 0;
  const seenNew = new Set();
  for (const entry of items) {
    const kind = String(entry?.id || entry?.kind || '').trim();
    const qty = Math.max(1, Math.floor(Number(entry?.qty) || 1));
    if (!kind || qty <= 0) continue;
    const isBound = entry?.bound !== false;
    const existing = bag.find((x) => x && x.s === 'material' && x.kind === kind && Boolean(x.bound) === isBound);
    const key = `${kind}:${isBound ? 1 : 0}`;
    if (!existing && !seenNew.has(key)) {
      seenNew.add(key);
      needed += 1;
    }
  }
  return needed;
}

/**
 * Safely applies Server-validated LiveOps rewards into player state:
 *   - Strictly 0 Diamonds (never grants spiritCrystal/knb!)
 *   - Strictly Single-Denomination Spirit Stones via currencyStore
 *   - Stackable materials marked `bound: true` by default (anti-clone economy protection)
 */
export function grantLiveOpsRewardsToPlayer(G, rewards, reason = 'liveops_reward') {
  const P = G?.P;
  if (!P || !rewards || typeof rewards !== 'object') {
    return { ok: false, stoneAddedHaPham: 0, itemsAdded: [], summary: '' };
  }
  let stoneAddedHaPham = 0;
  const parts = [];

  // Supports BOTH DB canonical shape (`linhThachHa` / `linhThachThuong`) and `{ stoneCurrency, stoneAmount }`
  let stoneSpec = null;
  const tpRaw = Math.max(0, Math.floor(Number(rewards.linhThachThuong) || 0));
  const hpRaw = Math.max(0, Math.floor(Number(rewards.linhThachHa) || 0));
  if (tpRaw > 0) {
    stoneSpec = validateSingleStoneDenomination({ currency: 'thuong_pham', amount: tpRaw });
  } else if (hpRaw > 0) {
    stoneSpec = validateSingleStoneDenomination({ currency: 'ha_pham', amount: hpRaw });
  } else {
    const curRaw = String(rewards.stoneCurrency || '').trim().toLowerCase();
    const amtRaw = Math.max(0, Math.floor(Number(rewards.stoneAmount) || 0));
    if (amtRaw > 0 && (curRaw === 'ha_pham' || curRaw === 'thuong_pham')) {
      stoneSpec = validateSingleStoneDenomination({ currency: curRaw, amount: amtRaw });
    }
  }
  if (stoneSpec && stoneSpec.ok && stoneSpec.totalHaPham > 0) {
    addCanonicalGold(P, stoneSpec.totalHaPham, reason);
    stoneAddedHaPham = stoneSpec.totalHaPham;
    parts.push(formatSpiritStones(stoneSpec.totalHaPham));
  }

  const itemsAdded = [];
  const items = Array.isArray(rewards.items) ? rewards.items : [];
  for (const entry of items) {
    const kind = String(entry?.id || entry?.kind || '').trim();
    const qty = Math.max(1, Math.floor(Number(entry?.qty) || 1));
    if (!kind || qty <= 0) continue;
    const mat = makeMaterial(kind, qty);
    if (!mat) continue;
    mat.bound = entry?.bound !== false;
    if (addItemToBag(P, mat)) {
      itemsAdded.push({ id: kind, name: mat.n, qty });
      parts.push(`${mat.n} ×${qty}`);
    }
  }

  return {
    ok: true,
    stoneAddedHaPham,
    itemsAdded,
    summary: parts.join(' · '),
  };
}

export function formatLiveOpsRewardsPreview(rewards) {
  if (!rewards || typeof rewards !== 'object') return 'Không có vật phẩm đính kèm';
  const parts = [];
  const tpRaw = Math.max(0, Math.floor(Number(rewards.linhThachThuong) || 0));
  const hpRaw = Math.max(0, Math.floor(Number(rewards.linhThachHa) || 0));
  if (tpRaw > 0) {
    parts.push(`💰 ${formatSpiritStones(tpRaw * LT_EXCHANGE_RATE)}`);
  } else if (hpRaw > 0) {
    parts.push(`💰 ${formatSpiritStones(hpRaw)}`);
  } else {
    const curRaw = String(rewards.stoneCurrency || '').trim().toLowerCase();
    const amtRaw = Math.max(0, Math.floor(Number(rewards.stoneAmount) || 0));
    if (amtRaw > 0 && (curRaw === 'ha_pham' || curRaw === 'thuong_pham')) {
      const totalHa = curRaw === 'thuong_pham' ? amtRaw * LT_EXCHANGE_RATE : amtRaw;
      parts.push(`💰 ${formatSpiritStones(totalHa)}`);
    }
  }
  const items = Array.isArray(rewards.items) ? rewards.items : [];
  for (const entry of items) {
    const kind = String(entry?.id || entry?.kind || '').trim();
    const qty = Math.max(1, Math.floor(Number(entry?.qty) || 1));
    if (!kind) continue;
    const sample = makeMaterial(kind, 1);
    parts.push(`📦 ${entry?.name || sample?.n || kind} ×${qty}${entry?.bound !== false ? ' (Khóa)' : ''}`);
  }
  return parts.length ? parts.join(' · ') : 'Không có vật phẩm đính kèm';
}

// ---------------- RPC WRAPPERS ----------------

export async function fetchSystemMailbox() {
  if (!_transport || typeof _transport.mailList !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Hộp Thư.' };
  }
  const res = await _transport.mailList();
  if (res && res.ok) {
    _unreadMailCount = Math.max(0, Number(res.unclaimedCount ?? res.unreadCount ?? 0) || 0);
    emitBadgeUpdate();
  }
  return res || { ok: false, code: 'EMPTY_RESPONSE', error: 'Không nhận được dữ liệu Hộp Thư.' };
}

export async function claimSystemMail(mailId, freeSlots) {
  if (!_transport || typeof _transport.mailClaim !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Hộp Thư.' };
  }
  const res = await _transport.mailClaim(mailId, freeSlots);
  if (res && res.ok) {
    _unreadMailCount = Math.max(0, _unreadMailCount - 1);
    emitBadgeUpdate();
  }
  return res || { ok: false, code: 'EMPTY_RESPONSE', error: 'Không nhận được phản hồi nhận thư.' };
}

export async function fetchDailyCheckinStatus() {
  if (!_transport || typeof _transport.checkinStatus !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Điểm Danh.' };
  }
  const res = await _transport.checkinStatus();
  if (res && res.ok) {
    _checkinCanClaimToday = res.claimedToday != null ? !Boolean(res.claimedToday) : Boolean(res.canClaimToday);
    emitBadgeUpdate();
  }
  return res || { ok: false, code: 'EMPTY_RESPONSE', error: 'Không nhận được dữ liệu Điểm Danh.' };
}

export async function claimDailyCheckin(freeSlots) {
  if (!_transport || typeof _transport.checkinClaim !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Điểm Danh.' };
  }
  const res = await _transport.checkinClaim(freeSlots);
  if (res && res.ok) {
    _checkinCanClaimToday = false;
    emitBadgeUpdate();
  }
  return res || { ok: false, code: 'EMPTY_RESPONSE', error: 'Không nhận được phản hồi Điểm Danh.' };
}

export async function redeemGiftCode(code, freeSlots) {
  if (!_transport || typeof _transport.redeemGiftCode !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Mã Quà Tặng.' };
  }
  return (await _transport.redeemGiftCode(code, freeSlots)) || {
    ok: false,
    code: 'EMPTY_RESPONSE',
    error: 'Không nhận được phản hồi đổi mã quà tặng.',
  };
}

export async function fetchGlobalLeaderboard(board = 'power', limit = 50) {
  if (!_transport || typeof _transport.getLeaderboard !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Bảng Xếp Hạng.' };
  }
  return (await _transport.getLeaderboard(board, limit)) || {
    ok: false,
    code: 'EMPTY_RESPONSE',
    error: 'Không nhận được dữ liệu Bảng Xếp Hạng.',
  };
}

export async function beginTribulationSessionServer({ characterUid, fromLv, toLv, itemId, isAscension = false }) {
  if (!_transport || typeof _transport.tribulationBegin !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Độ Kiếp.' };
  }
  try {
    return (await _transport.tribulationBegin({ characterUid, fromLv, toLv, itemId, isAscension })) || {
      ok: false,
      code: 'EMPTY_RESPONSE',
    };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
  }
}

export async function resolveTribulationSessionServer({ sessionId, survived }) {
  if (!_transport || typeof _transport.tribulationResolve !== 'function' || !sessionId) {
    return { ok: false, code: 'NO_TRANSPORT' };
  }
  try {
    return (await _transport.tribulationResolve({ sessionId, survived })) || { ok: false, code: 'EMPTY_RESPONSE' };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
  }
}

export async function checkPendingTribulationServer(characterUid) {
  if (!_transport || typeof _transport.tribulationCheckPending !== 'function' || !characterUid) {
    return { ok: false, code: 'NO_TRANSPORT', hasPendingFailure: false };
  }
  try {
    return (await _transport.tribulationCheckPending(characterUid)) || { ok: false, hasPendingFailure: false };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', hasPendingFailure: false, error: String(err?.message || err) };
  }
}

export async function refreshLiveOpsBadges() {
  try {
    await Promise.allSettled([
      syncFeatureFlags(),
      fetchSystemMailbox(),
      fetchDailyCheckinStatus(),
    ]);
  } catch { /* ignore */ }
  return getCachedLiveOpsBadges();
}
