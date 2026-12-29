// ============================================================================
// STAGE 1B — PK ĐỎ · SÁT KHÍ 4 CẤP · TRUY NÃ · THIÊN LAO · TÀN PHẾ · CHỢ ĐEN
// (`js/systems/pkKarmaSystem.js` — v2.18.1)
//
// Strictly Server-Authoritative via Supabase RPCs (`migration_036`):
//   - 4 PK Tiers: White (0), Yellow (Aggressor 90s), Red (100..299), Crimson (>=300)
//   - Anti-Griefing (<Lv.15 protected; >15 lv gap = 3x Karma straight to Crimson, 0 loot/buff)
//   - Anti-PK-Baiting (Peace mode NEVER hits White targets, AoE included; self-defense = +0 Karma)
//   - Anti-Combat-Logging (45s escape lock on Teleport/Homestead/Dungeon + 30s Disconnect Ghost)
//   - Anti-Clone-Farm (IP/Device/Sect/Party/Friend 48h + max 2 kills/24h -> 0 bounty/pearls/buff)
//   - Drop Protection (NEVER drops bound, questBound, Diamonds, unique manuals, divine furnaces)
//   - Crippled Gear (Crimson death locks 1 equipped item's stats; NEVER deletes; redeem at Forge)
//   - Karma NEVER decays offline/idle in safe city (only Monster Kill, Prison Work, Tịnh Tâm Đan)
// ============================================================================

import { getFeatureFlag, countFreeBagSlots } from '../services/liveOpsService.js';
import {
  EQUIP_SLOTS,
  makeMaterial,
  addItemToBag,
  countMaterialInBag,
  consumeMaterialFromBag,
} from '../config/items.js';
import {
  normalizeSingleStoneHaPham,
  canAffordSpiritStones,
  spendCanonicalGold,
  addCanonicalGold,
  formatSpiritStones,
} from './currencyStore.js';
import { recalcStats, applyHeavyWound } from '../entities/player.js';
import { chatService } from '../services/chatService.js';
import { audio } from '../core/audio.js';
import { inCity, getRegionAt } from '../config/worldData.js';
import { realmLabel } from '../config/constants.js';

export const PK_NEWBIE_PROTECTED_MAX_LV = 14; // < Lv.15 strictly protected!
export const PK_KARMA_RED_THRESHOLD = 100;
export const PK_KARMA_CRIMSON_THRESHOLD = 300;
export const PK_KARMA_LIGHTNING_THRESHOLD = 400;
export const PK_COMBAT_LOCK_SEC = 45;
export const PK_GHOST_VULNERABLE_SEC = 30;
export const PK_YELLOW_DURATION_SEC = 90;

export const BLOODLUST_MAX_STACKS = 3;
export const BLOODLUST_DURATION_SEC = 180; // 3 minutes
export const BLOODLUST_ATK_PER_STACK = 0.12;      // +12% Phys/Magic Power per stack
export const BLOODLUST_LIFESTEAL_PER_STACK = 8.0; // +8% LifeSteal per stack
export const BLOODLUST_DEF_PENALTY_PER_STACK = 0.10; // -10% Phys/Magic Def per stack

export const PK_TIER_STYLES = Object.freeze({
  white:   { id: 'white',   label: 'Lương Thiện',     color: '#ffffff', bg: 'rgba(15,23,42,0.72)', prefix: '' },
  yellow:  { id: 'yellow',  label: 'Gây Hấn',         color: '#facc15', bg: 'rgba(66,32,6,0.85)',  prefix: '⚠️ ' },
  red:     { id: 'red',     label: 'Sát Nhân',        color: '#ef4444', bg: 'rgba(69,10,10,0.88)', prefix: '⚔️ ' },
  crimson: { id: 'crimson', label: 'Ma Đầu Truy Nã',  color: '#b91c1c', bg: 'rgba(69,10,10,0.95)', prefix: '☠️ ' },
});

export const BLACK_MARKET_OFFERS = Object.freeze([
  {
    id: 'bm_poison_pill',
    name: 'Huyết Sát Độc Đan ×2',
    costBloodPearls: 4,
    itemId: 'bm_blood_poison_pill',
    qty: 2,
    icon: 'ico_hp_pill',
    desc: 'Đan dược Tà Đạo phủ độc huyết lên đòn đánh và hồi nhanh sinh lực trong giao tranh.',
  },
  {
    id: 'bm_tinh_tam_dan',
    name: 'Tịnh Tâm Đan ×1',
    costBloodPearls: 6,
    itemId: 'tinh_tam_dan',
    qty: 1,
    icon: 'ico_herb_1000',
    desc: 'Linh đan thanh tâm trừ ngay 60 điểm Sát Khí khi sử dụng (vật phẩm khóa).',
  },
  {
    id: 'bm_enhance_pack',
    name: 'Đá Cường Hóa ×5 (Khóa)',
    costBloodPearls: 8,
    itemId: 'enhance_stone',
    qty: 5,
    icon: 'ico_enhance_stone',
    desc: 'Túi 5 Đá Cường Hóa khóa dùng để rèn trang bị tại Lò Rèn.',
  },
  {
    id: 'bm_demon_manual',
    name: 'Bí Kíp Ma Đạo · Huyết Ảnh Chưởng',
    costBloodPearls: 12,
    itemId: 'bm_blood_shadow_manual',
    qty: 1,
    icon: 'ico_talisman',
    desc: 'Bí kíp Ma Đạo trân quý tại Chợ Đen Huyết Ma Trấn (vật phẩm khóa).',
  },
  {
    id: 'bm_title_ma_dau',
    name: 'Danh Hiệu: Huyết Sát Ma Đầu',
    costBloodPearls: 18,
    itemId: null,
    qty: 0,
    title: 'Huyết Sát Ma Đầu',
    icon: 'ico_pill_divine',
    desc: 'Danh hiệu độc quyền nhánh Ma Đạo tôn vinh kẻ thống trị Huyết Ma Trấn (0 Kim Cương).',
  },
]);

let _pkTransport = null;
let _cachedBountyBoard = [];
let _lastWantedPushAt = 0;
let _lastLightningCheckAt = 0;
let _lastMonsterCleanseAt = 0;
let _pkRedConfirmedThisSession = false;
const _resolvedKillerKillIds = new Set();
const _appliedVictimKillRecords = new Map();

export function resetPkKillTrackingForTest() {
  _resolvedKillerKillIds.clear();
  _appliedVictimKillRecords.clear();
}

export function setPkTransport(t) {
  _pkTransport = t && typeof t === 'object' ? t : null;
}

export function isPkSystemEnabled() {
  return getFeatureFlag('pk_karma_bounty_prison', true);
}

export function hasConfirmedRedPkThisSession() {
  return _pkRedConfirmedThisSession;
}

export function markRedPkConfirmedThisSession(val = true) {
  _pkRedConfirmedThisSession = Boolean(val);
}

export function getCachedBountyBoard() {
  return _cachedBountyBoard;
}

export function setCachedBountyBoard(entries) {
  _cachedBountyBoard = Array.isArray(entries) ? entries : [];
}

/**
 * Backward-compatible state initializer for Stage 1 / legacy saves (ZERO NaN!).
 */
export function ensurePlayerPkState(P) {
  if (!P || typeof P !== 'object') return P;
  if (!Number.isFinite(Number(P.pkKarma))) P.pkKarma = 0;
  P.pkKarma = Math.max(0, Math.floor(Number(P.pkKarma)));
  if (!Number.isFinite(Number(P.righteousPoints))) P.righteousPoints = 0;
  if (!Number.isFinite(Number(P.bloodPearls))) P.bloodPearls = 0;
  if (!Number.isFinite(Number(P.bountyPoolHa))) P.bountyPoolHa = 0;
  if (!Number.isFinite(Number(P.yellowUntilMs))) P.yellowUntilMs = 0;
  if (!Number.isFinite(Number(P.combatLockUntilMs))) P.combatLockUntilMs = 0;
  if (!Number.isFinite(Number(P.ghostVulnerableUntilMs))) P.ghostVulnerableUntilMs = 0;
  if (!Number.isFinite(Number(P.prisonUntilMs))) P.prisonUntilMs = 0;
  if (!Number.isFinite(Number(P.prisonTasksRequired))) P.prisonTasksRequired = 0;
  if (!Number.isFinite(Number(P.prisonTasksDone))) P.prisonTasksDone = 0;
  if (!Number.isFinite(Number(P.bloodlustStacks))) P.bloodlustStacks = 0;
  if (!Number.isFinite(Number(P.bloodlustUntilMs))) P.bloodlustUntilMs = 0;
  if (!Array.isArray(P.titles)) P.titles = [];
  if (P.eq && typeof P.eq === 'object') {
    for (const s of EQUIP_SLOTS) {
      const it = P.eq[s];
      if (it && it.crippled == null) it.crippled = false;
    }
  }
  return P;
}

export function getPkTier(entity, nowMs = Date.now()) {
  if (!entity || !isPkSystemEnabled()) return 'white';
  const karma = Math.max(0, Math.floor(Number(entity.pkKarma) || 0));
  if (karma >= PK_KARMA_CRIMSON_THRESHOLD) return 'crimson';
  if (karma >= PK_KARMA_RED_THRESHOLD) return 'red';
  const yellowUntil = Number(entity.yellowUntilMs || 0);
  if (Number.isFinite(yellowUntil) && yellowUntil > nowMs) return 'yellow';
  return 'white';
}

export function getPkNameStyle(entity, nowMs = Date.now()) {
  const tier = getPkTier(entity, nowMs);
  return PK_TIER_STYLES[tier] || PK_TIER_STYLES.white;
}

export function isInPrison(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) return false;
  const until = Number(P.prisonUntilMs || 0);
  return Number.isFinite(until) && until > nowMs;
}

export function getPrisonRemainingSec(P, nowMs = Date.now()) {
  if (!isInPrison(P, nowMs)) return 0;
  return Math.max(0, Math.ceil((Number(P.prisonUntilMs) - nowMs) / 1000));
}

export function isCombatLocked(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) return false;
  const until = Number(P.combatLockUntilMs || 0);
  return Number.isFinite(until) && until > nowMs;
}

export function getCombatLockRemainingSec(P, nowMs = Date.now()) {
  if (!isCombatLocked(P, nowMs)) return 0;
  return Math.max(0, Math.ceil((Number(P.combatLockUntilMs) - nowMs) / 1000));
}

export function applyLocalCombatLock(P, sec = PK_COMBAT_LOCK_SEC, nowMs = Date.now()) {
  if (!P) return 0;
  ensurePlayerPkState(P);
  const until = nowMs + Math.max(5, Number(sec) || PK_COMBAT_LOCK_SEC) * 1000;
  P.combatLockUntilMs = Math.max(P.combatLockUntilMs || 0, until);
  return P.combatLockUntilMs;
}

// ---------------- BUFF HUYẾT SÁT CUỒNG BẠO ----------------
export function getBloodlustModifiers(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) {
    return { stacks: 0, atkPct: 0, lifeStealPct: 0, defPenaltyPct: 0, remainingSec: 0 };
  }
  const until = Number(P.bloodlustUntilMs || 0);
  const rawStacks = Math.max(0, Math.min(BLOODLUST_MAX_STACKS, Math.floor(Number(P.bloodlustStacks) || 0)));
  if (!Number.isFinite(until) || until <= nowMs || rawStacks <= 0) {
    return { stacks: 0, atkPct: 0, lifeStealPct: 0, defPenaltyPct: 0, remainingSec: 0 };
  }
  return {
    stacks: rawStacks,
    atkPct: rawStacks * BLOODLUST_ATK_PER_STACK,
    lifeStealPct: rawStacks * BLOODLUST_LIFESTEAL_PER_STACK,
    defPenaltyPct: rawStacks * BLOODLUST_DEF_PENALTY_PER_STACK,
    remainingSec: Math.max(0, Math.ceil((until - nowMs) / 1000)),
  };
}

export function grantBloodlustStack(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) return 0;
  ensurePlayerPkState(P);
  const active = Number(P.bloodlustUntilMs || 0) > nowMs;
  const cur = active ? Math.max(0, Math.floor(Number(P.bloodlustStacks) || 0)) : 0;
  P.bloodlustStacks = Math.min(BLOODLUST_MAX_STACKS, cur + 1);
  P.bloodlustUntilMs = nowMs + BLOODLUST_DURATION_SEC * 1000;
  recalcStats(P);
  return P.bloodlustStacks;
}

// ---------------- CITY GUARDS & RIGHTEOUS NPC REACTION ----------------
export function shouldCityGuardAttackPlayer(G, nowMs = Date.now()) {
  const P = G?.P;
  if (!P || !isPkSystemEnabled()) return false;
  const tier = getPkTier(P, nowMs);
  return tier === 'red' || tier === 'crimson';
}

export function getRighteousNpcPriceMultiplier(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) return 1.0;
  const tier = getPkTier(P, nowMs);
  if (tier === 'red') return 1.40; // +40% markup for Red PK!
  return 1.0;
}

export function isRighteousNpcBlocked(P, nowMs = Date.now()) {
  if (!P || !isPkSystemEnabled()) return false;
  return getPkTier(P, nowMs) === 'crimson'; // Crimson refused service by Righteous City NPCs!
}

// ---------------- ANTI-ESCAPE LOCK (TELEPORT / HOMESTEAD / DUNGEON) ----------------
export function checkEscapeBlocked(G, actionLabel = 'di chuyển', nowMs = Date.now()) {
  const P = G?.P;
  if (!P || !isPkSystemEnabled()) return { blocked: false };
  if (isInPrison(P, nowMs)) {
    const rem = getPrisonRemainingSec(P, nowMs);
    return {
      blocked: true,
      code: 'IN_PRISON',
      error: `🔒 Bạn đang thụ án Thiên Lao (còn ${Math.ceil(rem / 60)} phút) — không thể ${actionLabel}!`,
    };
  }
  if (isCombatLocked(P, nowMs)) {
    const rem = getCombatLockRemainingSec(P, nowMs);
    return {
      blocked: true,
      code: 'COMBAT_LOCKED',
      remainingSec: rem,
      error: `⚔️ Đang khóa giao tranh PK (còn ${rem} giây) — không thể ${actionLabel} để trốn chạy!`,
    };
  }
  const tier = getPkTier(P, nowMs);
  if ((tier === 'red' || tier === 'crimson') && G?.remotePlayers) {
    for (const rp of G.remotePlayers.values()) {
      if (!rp || rp.hp <= 0) continue;
      if (Math.hypot((rp.x || 0) - (P.x || 0), (rp.y || 0) - (P.y || 0)) <= 520) {
        return {
          blocked: true,
          code: 'RED_PK_PURSUED',
          error: `☠️ Đang bị truy đuổi trong trạng thái ${PK_TIER_STYLES[tier].label} — không thể ${actionLabel}!`,
        };
      }
    }
  }
  return { blocked: false };
}

// ---------------- ANTI-PK-BAITING & NEWBIE PROTECTION ----------------
export function evaluatePvpLegality(G, targetRp, { inWarZone = false, isAoE = false, nowMs = Date.now() } = {}) {
  const P = G?.P;
  if (!P || !targetRp) return { allowed: false, code: 'INVALID_TARGET', isSelfDefense: false };
  if (!isPkSystemEnabled()) {
    return { allowed: false, code: 'FEATURE_DISABLED', isSelfDefense: false };
  }
  const targetLv = Math.max(1, Math.floor(Number(targetRp.lv) || 1));
  if (targetLv <= PK_NEWBIE_PROTECTED_MAX_LV && !inWarZone) {
    return {
      allowed: false,
      code: 'NEWBIE_PROTECTED',
      isSelfDefense: false,
      error: 'Tân thủ dưới cấp 15 được Thiên Đạo bảo hộ — không thể tấn công Đồ Sát!',
    };
  }
  const targetTier = getPkTier(targetRp, nowMs);
  const selfDefUntil = Number(G._selfDefenseAttackers?.get(String(targetRp.id || '').toLowerCase()) || 0);
  const targetHostile = targetTier === 'yellow' || targetTier === 'red' || targetTier === 'crimson' || nowMs < selfDefUntil;

  // PEACE MODE STRICT SAFETY: NEVER damages White players (even AoE skills!), ONLY allows self-defense against Yellow/Red/Crimson!
  if (G.pkMode !== 'pk' && !inWarZone) {
    if (!targetHostile) {
      return {
        allowed: false,
        code: isAoE ? 'PEACE_AOE_PROTECTED' : 'PEACE_MODE_SAFE',
        isSelfDefense: false,
      };
    }
    return { allowed: true, code: 'SELF_DEFENSE', isSelfDefense: true, targetTier };
  }

  // PK MODE: Can attack; hitting Yellow/Red/Crimson is STILL Self-Defense (+0 Karma)!
  return {
    allowed: true,
    code: targetHostile ? 'SELF_DEFENSE' : 'RED_PK_ATTACK',
    isSelfDefense: targetHostile,
    targetTier,
  };
}

// ---------------- DROP PROTECTION (STRICT !bound && !questBound && !diamond) ----------------
export function isItemDroppableOnPkDeath(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.bound === true || item.questBound === true || item.locked === true) return false;
  if (item.type === 'diamond' || item.kind === 'diamond' || item.s === 'diamond' || item.currency === 'diamond') return false;
  if (item.uniqueManual === true || item.kind === 'rare_skill_book' || item.kind === 'furnace' || item.kind === 'sect_claim_flag') return false;
  return true;
}

/**
 * Extracts a safe percentage of UNLOCKED items from `P.bag` on PK death.
 * 100% protects bound items, questBound items, Diamonds, unique manuals, and divine furnaces!
 */
export function extractUnlockedBagDrops(P, dropPct = 0.25, rng = Math.random) {
  if (!P || !Array.isArray(P.bag) || dropPct <= 0) return [];
  const pct = Math.max(0, Math.min(0.60, Number(dropPct) || 0));
  const candidates = [];
  for (let i = 0; i < P.bag.length; i++) {
    if (isItemDroppableOnPkDeath(P.bag[i])) candidates.push(i);
  }
  if (!candidates.length) return [];
  const dropCount = Math.max(1, Math.floor(candidates.length * pct));
  const pickedIndices = [];
  const pool = [...candidates];
  while (pickedIndices.length < dropCount && pool.length > 0) {
    const rIdx = Math.floor(rng() * pool.length);
    pickedIndices.push(pool.splice(rIdx, 1)[0]);
  }
  pickedIndices.sort((a, b) => b - a);
  const dropped = [];
  for (const idx of pickedIndices) {
    const it = P.bag[idx];
    if (!it) continue;
    if ((it.stack || 1) > 1) {
      const dropQty = Math.max(1, Math.ceil((it.stack || 1) * pct));
      it.stack -= dropQty;
      dropped.push({ ...it, stack: dropQty });
      if (it.stack <= 0) P.bag.splice(idx, 1);
    } else {
      dropped.push(P.bag.splice(idx, 1)[0]);
    }
  }
  return dropped;
}

// ---------------- END-TO-END PVP KILL PENALTY & CONFIRMATION ENGINE ----------------
export function applyEquippedDurabilityLoss(P, amount = 10) {
  if (!P || !P.eq || amount <= 0 || !getFeatureFlag('gear_durability', true)) {
    return { wornCount: 0, lowItems: [], crossedLow: false };
  }
  let wornCount = 0;
  let crossedLow = false;
  const lowItems = [];
  for (const s of EQUIP_SLOTS) {
    const it = P.eq[s];
    if (!it) continue;
    if (it.maxDurability == null) it.maxDurability = 100;
    if (it.durability == null) it.durability = it.maxDurability;
    const prev = it.durability;
    it.durability = Math.max(0, Math.floor(it.durability - amount));
    if (it.durability < prev) wornCount++;
    if (prev >= 20 && it.durability < 20) crossedLow = true;
    if (it.durability < 20) lowItems.push(it);
  }
  if (crossedLow) recalcStats(P);
  return { wornCount, lowItems, crossedLow };
}

function isRawMaterialItem(it) {
  if (!isItemDroppableOnPkDeath(it)) return false;
  return Boolean(it.type === 'material' || it.kind === 'material' || it.s === 'mat' || it.s === 'material' || (!EQUIP_SLOTS.includes(it.s) && (it.stack || 1) >= 1));
}

export function extractUnlockedMaterialsOnPkDeath(P, { mode = 'raw_materials', pct = 0.12, rng = Math.random } = {}) {
  if (!P || !Array.isArray(P.bag) || mode === 'none') return [];
  if (mode === 'unlocked_bag') {
    return extractUnlockedBagDrops(P, pct, rng);
  }
  const matIndices = [];
  for (let i = 0; i < P.bag.length; i++) {
    if (isRawMaterialItem(P.bag[i])) matIndices.push(i);
  }
  if (!matIndices.length) return [];

  if (mode === 'one_material') {
    const idx = matIndices[Math.floor(rng() * matIndices.length)];
    const it = P.bag[idx];
    if (!it) return [];
    if ((it.stack || 1) > 1) {
      it.stack -= 1;
      return [{ ...it, stack: 1 }];
    }
    return [P.bag.splice(idx, 1)[0]];
  }

  // White victim (Lv.8+): drop 10-15% unlocked raw materials
  const clampedPct = Math.max(0.10, Math.min(0.15, Number(pct) || 0.12));
  const dropped = [];
  for (let i = matIndices.length - 1; i >= 0; i--) {
    const idx = matIndices[i];
    const it = P.bag[idx];
    if (!it) continue;
    const curStack = Math.max(1, Math.floor(Number(it.stack) || 1));
    const dropQty = curStack > 1 ? Math.max(1, Math.round(curStack * clampedPct)) : (rng() <= clampedPct ? 1 : 0);
    if (dropQty <= 0) continue;
    if (curStack > dropQty) {
      it.stack = curStack - dropQty;
      dropped.push({ ...it, stack: dropQty });
    } else {
      dropped.push(P.bag.splice(idx, 1)[0]);
    }
  }
  return dropped;
}

export function getVictimPvpPenaltySpec(tier = 'white', lv = 15, serverPenalty = null) {
  const normTier = ['white', 'yellow', 'red', 'crimson'].includes(String(tier || '').toLowerCase())
    ? String(tier).toLowerCase()
    : 'white';
  const safeLv = Math.max(1, Math.floor(Number(lv) || 1));

  let base;
  if (normTier === 'crimson') {
    base = {
      tier: 'crimson',
      xpLossPct: 0.25,
      durabilityLoss: 35,
      dropMode: 'unlocked_bag',
      dropPct: 0.40,
      prisonMinutes: 25,
      prisonTasks: 15,
      crippleEquipped: true,
    };
  } else if (normTier === 'red') {
    base = {
      tier: 'red',
      xpLossPct: 0.15,
      durabilityLoss: 25,
      dropMode: 'unlocked_bag',
      dropPct: 0.25,
      prisonMinutes: 10,
      prisonTasks: 6,
      crippleEquipped: false,
    };
  } else if (normTier === 'yellow') {
    base = {
      tier: 'yellow',
      xpLossPct: 0.08,
      durabilityLoss: 15,
      dropMode: 'one_material',
      dropPct: 0.10,
      prisonMinutes: 0,
      prisonTasks: 0,
      crippleEquipped: false,
    };
  } else if (safeLv >= 8) {
    base = {
      tier: 'white',
      xpLossPct: 0.05,
      durabilityLoss: 10,
      dropMode: 'raw_materials',
      dropPct: 0.12,
      prisonMinutes: 0,
      prisonTasks: 0,
      crippleEquipped: false,
    };
  } else {
    base = {
      tier: 'white',
      xpLossPct: 0,
      durabilityLoss: 0,
      dropMode: 'none',
      dropPct: 0,
      prisonMinutes: 0,
      prisonTasks: 0,
      crippleEquipped: false,
    };
  }

  if (serverPenalty && typeof serverPenalty === 'object') {
    // Server penalty may elevate or confirm values, NEVER exempting XP/Durability/Prison/Cripple due to anti-clone!
    const srvXp = Number(serverPenalty.xpLossPct);
    const srvDur = Number(serverPenalty.durabilityLoss);
    const srvDrop = Number(serverPenalty.dropUnlockedBagPct);
    const srvPrison = Number(serverPenalty.prisonMinutes);
    const srvTasks = Number(serverPenalty.prisonTasks);
    return {
      ...base,
      xpLossPct: Number.isFinite(srvXp) ? Math.max(base.xpLossPct, srvXp) : base.xpLossPct,
      durabilityLoss: Number.isFinite(srvDur) ? Math.max(base.durabilityLoss, srvDur) : base.durabilityLoss,
      dropPct: Number.isFinite(srvDrop) && srvDrop > 0 ? srvDrop : base.dropPct,
      prisonMinutes: Number.isFinite(srvPrison) ? Math.max(base.prisonMinutes, srvPrison) : base.prisonMinutes,
      prisonTasks: Number.isFinite(srvTasks) ? Math.max(base.prisonTasks, srvTasks) : base.prisonTasks,
      crippleEquipped: Boolean(base.crippleEquipped || serverPenalty.crippleEquipped),
    };
  }
  return base;
}

/**
 * Victim-side authoritative PvP Death Penalty applicator (NEVER fires for friendly Duels!).
 * Idempotent by `killId` so immediate local death + incoming `pvp_kill_penalty` NEVER double-deduct XP/durability.
 * Forces immediate cloud save (`G.saveNowMilestone`) and posts both Toast + System Chat notices.
 */
export function applyVictimPvpDeathPenalty(G, {
  killId = null,
  killerId = null,
  killerName = 'Đối thủ',
  victimTierBefore = null,
  serverPenalty = null,
  serverNowMs = null,
  isDuel = false,
  nowMs = Date.now(),
  rng = Math.random,
} = {}) {
  if (isDuel || !G || !G.P) return { ok: false, skipped: true, reason: isDuel ? 'duel' : 'no_player' };
  const P = G.P;
  ensurePlayerPkState(P);

  const resolvedKillId = String(killId || `pkkill_${killerId || 'unk'}_${Math.floor(nowMs / 1000)}`);
  const existing = _appliedVictimKillRecords.get(resolvedKillId);
  const parsedServerNow = (serverNowMs != null && serverNowMs !== '') ? Number(serverNowMs) : NaN;
  const effectiveNow = (Number.isFinite(parsedServerNow) && parsedServerNow > 1_000_000_000_000) ? parsedServerNow : nowMs;
  const tier = victimTierBefore || existing?.tier || getPkTier(P, effectiveNow);
  const spec = getVictimPvpPenaltySpec(tier, P.lv || 1, serverPenalty);

  // If already applied locally for this killId, ONLY reconcile server-authoritative Prison/Cripple without double-deducting XP/durability!
  if (existing) {
    let reconciled = false;
    if (spec.prisonMinutes > 0 && !existing.imprisoned) {
      P.prisonUntilMs = effectiveNow + spec.prisonMinutes * 60_000;
      P.prisonTasksRequired = spec.prisonTasks || (spec.prisonMinutes >= 25 ? 15 : 6);
      P.prisonTasksDone = 0;
      existing.imprisoned = true;
      reconciled = true;
    }
    if (spec.crippleEquipped && !existing.crippledItemName) {
      const crippled = crippleOneEquippedItem(P);
      if (crippled?.item) {
        existing.crippledItemName = crippled.item.n || crippled.slot;
        reconciled = true;
      }
    }
    if (reconciled) {
      G.saveNowMilestone?.('pk_death_penalty_reconcile', { force: true });
    }
    return { ok: true, deduped: true, reconciled, summary: existing };
  }

  // 1. Deduct exact % of current tier XP
  const prevXp = Math.max(0, Math.floor(Number(P.xp) || 0));
  const xpLost = spec.xpLossPct > 0 ? Math.floor(prevXp * spec.xpLossPct) : 0;
  P.xp = Math.max(0, prevXp - xpLost);

  // 2. Deduct equipped gear durability
  const durRes = spec.durabilityLoss > 0
    ? applyEquippedDurabilityLoss(P, spec.durabilityLoss)
    : { wornCount: 0, lowItems: [], crossedLow: false };

  // 3. Extract unlocked drops (100% protects bound, questBound, Diamonds, uniqueManual, furnaces!)
  const droppedItems = extractUnlockedMaterialsOnPkDeath(P, {
    mode: spec.dropMode,
    pct: spec.dropPct,
    rng,
  });

  // 4. Apply Heavy Wound (120s), clear combat lock & Yellow flag on death
  applyHeavyWound(P, 120, effectiveNow);
  P.combatLockUntilMs = 0;
  P.yellowUntilMs = 0;

  // 5. Cripple 1 equipped item if Crimson (NEVER deletes item!)
  let crippledItemName = null;
  if (spec.crippleEquipped) {
    const crippled = crippleOneEquippedItem(P);
    if (crippled?.item) crippledItemName = crippled.item.n || crippled.slot;
  }

  // 6. Imprison immediately if Red (10 min) or Crimson (25 min)
  let imprisoned = false;
  if (spec.prisonMinutes > 0) {
    P.prisonUntilMs = effectiveNow + spec.prisonMinutes * 60_000;
    P.prisonTasksRequired = spec.prisonTasks || (spec.prisonMinutes >= 25 ? 15 : 6);
    P.prisonTasksDone = 0;
    P.bountyPoolHa = 0;
    imprisoned = true;
  }

  // 7. Teleport to Thiên Thành, recalculate final stats (including Heavy Wound / Crippled), then set exact 35% HP & MP!
  P.x = 460;
  P.y = 460;
  recalcStats(P);
  P.hp = Math.max(1, Math.round((P.mhp || 100) * 0.35));
  P.mp = Math.max(0, Math.round((P.mmp || 50) * 0.35));

  // 8. Build crystal-clear Vietnamese Toast + System Chat notice
  const tierLabel = (PK_TIER_STYLES[tier] || PK_TIER_STYLES.white).label;
  const parts = [];
  if (xpLost > 0) parts.push(`-${xpLost.toLocaleString('vi-VN')} Tu Vi (${Math.round(spec.xpLossPct * 100)}%)`);
  if (spec.durabilityLoss > 0) parts.push(`-${spec.durabilityLoss}% độ bền trang bị`);
  if (droppedItems.length > 0) parts.push(`rơi ${droppedItems.length} vật phẩm không khóa`);
  parts.push('Trọng Thương 120s (hồi sinh 35% Sinh/Linh Lực)');
  if (crippledItemName) parts.push(`Tàn Phế [${crippledItemName}]`);
  if (imprisoned) parts.push(`giam Thiên Lao ${spec.prisonMinutes} phút`);

  const notice = `💀 Bạn (${tierLabel}) bị ${killerName} hạ gục! Hình phạt: ${parts.join(' · ')}.`;
  G.say?.(notice, 6.5);
  try {
    chatService.postSystemNotice?.(notice);
  } catch { /* ignore */ }

  const summary = {
    killId: resolvedKillId,
    tier,
    killerId,
    killerName,
    xpLost,
    xpLossPct: spec.xpLossPct,
    durabilityLoss: spec.durabilityLoss,
    wornCount: durRes.wornCount,
    droppedCount: droppedItems.length,
    droppedItems,
    heavyWoundSec: 120,
    crippledItemName,
    imprisoned,
    prisonMinutes: spec.prisonMinutes,
    notice,
  };
  _appliedVictimKillRecords.set(resolvedKillId, summary);
  if (_appliedVictimKillRecords.size > 100) {
    const firstKey = _appliedVictimKillRecords.keys().next().value;
    if (firstKey) _appliedVictimKillRecords.delete(firstKey);
  }

  // 9. Force immediate authoritative cloud save so victim cannot Alt+F4 to dodge penalty!
  try {
    if (typeof G.saveNowMilestone === 'function') {
      G.saveNowMilestone('pk_death_penalty', { force: true });
    } else if (typeof G.autoSave === 'function') {
      G.autoSave();
    }
  } catch (err) {
    console.error('[PK][ERROR] Lưu hình phạt tử vong PvP thất bại:', err);
  }

  return { ok: true, deduped: false, summary };
}

/**
 * Killer-side authoritative PvP Kill Confirmation (`onPvpKillConfirmed`):
 * Calls `rpc_pk_resolve_kill`, logs loudly on missing params or RPC error (NEVER swallows silently!),
 * enforces that `isAntiFarmBlocked` NEVER exempts Killer's Karma gain or Victim's death penalty,
 * updates Killer's `pkKarma` & `pkColor` immediately, broadcasts updated snapshot + `pvp_kill_penalty` to Victim!
 */
export async function onPvpKillConfirmed(G, {
  killId = null,
  victimAccountId,
  victimPlayerId = null,
  victimName = 'Tu Sĩ',
  victimLv = 15,
  victimRealm = null,
  victimTier = 'white',
  sameIpOrDevice = false,
  sameSectOrPartyOrFriend48h = false,
  broadcastKillPenalty = null,
  broadcastAppearanceOrPos = null,
  nowMs = Date.now(),
} = {}) {
  if (!G || !G.P) {
    console.error('[PK][ERROR] onPvpKillConfirmed thiếu trạng thái nhân vật G.P.');
    return { ok: false, code: 'NO_PLAYER' };
  }
  const cleanVictimId = String(victimAccountId || '').trim();
  const cleanVictimRealtimeId = String(victimPlayerId || cleanVictimId || '').trim();
  if (!cleanVictimId) {
    console.error('[PK][ERROR] onPvpKillConfirmed thiếu victimAccountId — không thể gọi rpc_pk_resolve_kill.');
    return { ok: false, code: 'MISSING_VICTIM_ID' };
  }
  const resolvedKillId = String(killId || `pkkill_${cleanVictimId}_${Math.floor(nowMs / 1000)}`);
  if (_resolvedKillerKillIds.has(resolvedKillId)) {
    return { ok: true, deduped: true, killId: resolvedKillId };
  }
  _resolvedKillerKillIds.add(resolvedKillId);
  if (_resolvedKillerKillIds.size > 150) {
    const first = _resolvedKillerKillIds.values().next().value;
    if (first) _resolvedKillerKillIds.delete(first);
  }

  const P = G.P;
  ensurePlayerPkState(P);
  const killerLv = Math.max(1, Math.floor(Number(P.lv) || 1));
  const safeVictimLv = Math.max(1, Math.floor(Number(victimLv) || 15));
  const reg = getRegionAt(P.x || 0, P.y || 0);
  const killerTierBefore = getPkTier(P, nowMs);

  let res;
  try {
    res = await resolvePkKillServer(G, {
      victimAccountId: cleanVictimId,
      killerLv,
      victimLv: safeVictimLv,
      sameIpOrDevice: Boolean(sameIpOrDevice),
      sameSectOrPartyOrFriend48h: Boolean(sameSectOrPartyOrFriend48h),
      victimPenaltyHa: 0,
      victimName: String(victimName || 'Tu Sĩ'),
      victimRealm: victimRealm || realmLabel(safeVictimLv),
      regionId: reg ? reg.id : 0,
      posX: Math.round(P.x || 0),
      posY: Math.round(P.y || 0),
    });
  } catch (err) {
    console.error('[PK][ERROR] Lỗi ngoại lệ khi gọi rpc_pk_resolve_kill:', err);
    return { ok: false, code: 'RPC_EXCEPTION', error: String(err?.message || err) };
  }

  if (!res || !res.ok) {
    if (res?.code === 'NO_TRANSPORT') {
      console.warn('[PK][WARN] Không có _pkTransport (môi trường cục bộ/test) — tính toán fallback chuẩn cho onPvpKillConfirmed.');
      const vTierNorm = ['white', 'yellow', 'red', 'crimson'].includes(String(victimTier || '').toLowerCase())
        ? String(victimTier).toLowerCase()
        : 'white';
      const isSelfDefense = vTierNorm !== 'white';
      const lvGap = Math.max(0, killerLv - safeVictimLv);
      const isAntiFarm = Boolean(sameIpOrDevice || sameSectOrPartyOrFriend48h);
      // Anti-Clone NEVER exempts Killer Karma gain or Victim Penalty!
      const karmaDelta = isSelfDefense ? 0 : (lvGap > 15 ? 300 : 100);
      const killerKarmaAfter = Math.max(0, (P.pkKarma || 0) + karmaDelta);
      P.pkKarma = killerKarmaAfter;
      P.yellowUntilMs = 0;
      const killerTierAfter = getPkTier(P, nowMs);
      const rewardAllowed = !isAntiFarm && lvGap <= 15;
      const bloodlustAllowed = !isSelfDefense && rewardAllowed;
      const bloodPearlsAwarded = (!isSelfDefense && rewardAllowed) ? 2 : 0;
      if (bloodPearlsAwarded > 0) P.bloodPearls = (P.bloodPearls || 0) + bloodPearlsAwarded;
      if (bloodlustAllowed) grantBloodlustStack(P, nowMs);
      const vSpec = getVictimPvpPenaltySpec(vTierNorm, safeVictimLv);
      res = {
        ok: true,
        fallbackLocal: true,
        isSelfDefense,
        isAntiFarmBlocked: isAntiFarm,
        karmaDelta,
        killerKarmaAfter,
        killerTierBefore,
        killerTierAfter,
        victimTierBefore: vTierNorm,
        bloodlustAllowed,
        bloodPearlsAwarded,
        bountyClaimedHa: 0,
        victimPenalty: {
          xpLossPct: vSpec.xpLossPct,
          durabilityLoss: vSpec.durabilityLoss,
          dropUnlockedBagPct: vSpec.dropPct,
          prisonMinutes: vSpec.prisonMinutes,
          prisonTasks: vSpec.prisonTasks,
          crippleEquipped: vSpec.crippleEquipped,
        },
        serverNowMs: nowMs,
      };
    } else {
      console.error(`[PK][ERROR] rpc_pk_resolve_kill thất bại (victim=${cleanVictimId}):`, res);
      G.say?.(`⚠️ Máy chủ chưa xác nhận kết quả Đồ Sát (${res?.code || 'ERROR'}): ${res?.error || 'Lỗi không xác định'}`, 4.5);
      return res || { ok: false, code: 'RPC_FAILED' };
    }
  } else {
    // Hard client-side assertion: ensure anti-clone NEVER stripped Killer's Karma when murdering a White player!
    const vTierFromSrv = String(res.victimTierBefore || victimTier || 'white').toLowerCase();
    if (!res.isSelfDefense && vTierFromSrv === 'white') {
      const minDelta = (killerLv - safeVictimLv) > 15 ? 300 : 100;
      const expectedMinKarma = Math.max(Number(res.killerKarmaAfter) || 0, minDelta);
      if ((P.pkKarma || 0) < expectedMinKarma) {
        P.pkKarma = expectedMinKarma;
      }
      P.yellowUntilMs = 0;
    }
  }

  const newColor = getPkTier(P, nowMs);
  if (!res.isSelfDefense && (res.karmaDelta || 0) > 0) {
    const colorLabel = (PK_TIER_STYLES[newColor] || PK_TIER_STYLES.red).label;
    const msg = `⚔️ Bạn đã Đồ Sát ${victimName}: +${res.karmaDelta} Sát Khí (Tổng ${P.pkKarma} · ${colorLabel})${res.isAntiFarmBlocked ? ' · Chặn thưởng chống cày clone' : ''}!`;
    G.say?.(msg, 5.0);
    try { chatService.postSystemNotice?.(msg); } catch { /* ignore */ }
  } else if (res.isSelfDefense) {
    const msg = `🛡️ Tự Vệ / Trừ Ma thành công trước ${victimName} (+0 Sát Khí)!`;
    G.say?.(msg, 4.5);
  }

  // Immediately sync Killer's updated pkKarma + pkColor to all nearby players via Realtime!
  if (typeof broadcastAppearanceOrPos === 'function') {
    try { broadcastAppearanceOrPos(G); } catch { /* ignore */ }
  }

  // Immediately push authoritative `pvp_kill_penalty` directly to Victim B via Realtime!
  if (typeof broadcastKillPenalty === 'function') {
    try {
      broadcastKillPenalty({
        fromId: G.user?.id || null,
        killId: resolvedKillId,
        killerId: G.user?.id || null,
        killerName: P.name || 'Tu Sĩ',
        victimId: cleanVictimRealtimeId,
        victimAccountId: cleanVictimId,
        toId: cleanVictimRealtimeId,
        victimTierBefore: res.victimTierBefore || victimTier || 'white',
        victimPenalty: res.victimPenalty || null,
        isSelfDefense: Boolean(res.isSelfDefense),
        isAntiFarmBlocked: Boolean(res.isAntiFarmBlocked),
        karmaDelta: Number(res.karmaDelta || 0),
        killerKarmaAfter: Number(P.pkKarma || 0),
        killerPkColor: newColor,
        serverNowMs: res.serverNowMs || nowMs,
      });
    } catch (err) {
      console.error('[PK][ERROR] Gửi sự kiện pvp_kill_penalty thất bại:', err);
    }
  }

  // Force immediate save on Killer so new pkKarma & Red/Crimson status persist right away!
  try {
    G.saveNowMilestone?.('pk_kill_resolved', { force: true });
  } catch { /* ignore */ }

  return {
    ok: true,
    killId: resolvedKillId,
    killerKarmaAfter: P.pkKarma,
    killerPkColor: newColor,
    serverResult: res,
  };
}

// ---------------- CRIPPLED EQUIPPED ITEM (CRIMSON DEATH — NEVER DELETES!) ----------------
export function calcRedeemCrippledCostHa(item) {
  if (!item) return 200;
  const tier = Math.max(0, Math.floor(Number(item.t) || 0));
  const enh = Math.max(0, Math.floor(Number(item.enh) || 0));
  const raw = 200 + tier * 100 + Math.floor(enh / 3) * 100; // 2..10 Thượng Phẩm (strictly Single-Denomination!)
  return normalizeSingleStoneHaPham(Math.max(200, Math.min(1500, raw)));
}

export function crippleOneEquippedItem(P) {
  if (!P || !P.eq || typeof P.eq !== 'object') return null;
  const priorityOrder = ['weapon', 'armor', ...EQUIP_SLOTS.filter((s) => s !== 'weapon' && s !== 'armor')];
  for (const slot of priorityOrder) {
    const it = P.eq[slot];
    if (it && !it.crippled) {
      it.crippled = true;
      it.redeemCostHa = calcRedeemCrippledCostHa(it);
      recalcStats(P);
      return { slot, item: it, redeemCostHa: it.redeemCostHa };
    }
  }
  return null;
}

export function redeemCrippledItem(P, item) {
  if (!P || !item) return { ok: false, msg: 'Trang bị không hợp lệ.' };
  if (!item.crippled) return { ok: false, msg: `[${item.n}] không ở trạng thái Tàn Phế.` };
  const cost = normalizeSingleStoneHaPham(Number(item.redeemCostHa) || calcRedeemCrippledCostHa(item));
  if (!canAffordSpiritStones(P, cost)) {
    return { ok: false, cost, msg: `Cần ${formatSpiritStones(cost)} để giải phong & chuộc lại [${item.n}].` };
  }
  spendCanonicalGold(P, cost, 'redeem_crippled_item');
  item.crippled = false;
  item.redeemCostHa = 0;
  recalcStats(P);
  return {
    ok: true,
    cost,
    msg: `✨ Đã giải phong & phục hồi hoàn toàn trang bị Tàn Phế [${item.n}] (-${formatSpiritStones(cost)})!`,
  };
}

// ---------------- APPLY SERVER STATE INTO PLAYER ----------------
export function hydratePkStateFromServerRes(G, res) {
  const P = G?.P;
  if (!P || !res || !res.ok) return P;
  ensurePlayerPkState(P);
  if (res.enabled === false) {
    P.pkKarma = 0;
    P.yellowUntilMs = 0;
    P.combatLockUntilMs = 0;
    P.prisonUntilMs = 0;
    return P;
  }
  if (res.pkKarma != null) P.pkKarma = Math.max(0, Math.floor(Number(res.pkKarma) || 0));
  if (res.righteousPoints != null) P.righteousPoints = Math.max(0, Math.floor(Number(res.righteousPoints) || 0));
  if (res.bloodPearls != null) P.bloodPearls = Math.max(0, Math.floor(Number(res.bloodPearls) || 0));
  if (res.bountyPoolHa != null) P.bountyPoolHa = Math.max(0, Math.floor(Number(res.bountyPoolHa) || 0));
  if (res.yellowUntilMs != null) P.yellowUntilMs = Math.max(0, Number(res.yellowUntilMs) || 0);
  if (res.combatLockUntilMs != null) P.combatLockUntilMs = Math.max(0, Number(res.combatLockUntilMs) || 0);
  if (res.ghostVulnerableUntilMs != null) P.ghostVulnerableUntilMs = Math.max(0, Number(res.ghostVulnerableUntilMs) || 0);
  if (res.prisonUntilMs != null) P.prisonUntilMs = Math.max(0, Number(res.prisonUntilMs) || 0);
  if (res.prisonTasksRequired != null) P.prisonTasksRequired = Math.max(0, Math.floor(Number(res.prisonTasksRequired) || 0));
  if (res.prisonTasksDone != null) P.prisonTasksDone = Math.max(0, Math.floor(Number(res.prisonTasksDone) || 0));
  return P;
}

// ---------------- SERVER RPC CALLS ----------------
export async function syncPkStateFromServer(G) {
  if (!_pkTransport || typeof _pkTransport.getState !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT' };
  }
  try {
    const res = await _pkTransport.getState();
    if (res && res.ok) hydratePkStateFromServerRes(G, res);
    return res || { ok: false };
  } catch (err) {
    return { ok: false, code: 'NETWORK_ERROR', error: String(err?.message || err) };
  }
}

export async function recordPkAggressionServer(G, targetAccountId, targetLv = 15, inWarZone = false) {
  if (!_pkTransport || typeof _pkTransport.recordAggression !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT' };
  }
  const res = await _pkTransport.recordAggression({ targetAccountId, targetLv, inWarZone });
  if (res && res.ok && G?.P) {
    ensurePlayerPkState(G.P);
    if (res.combatLockUntilMs) G.P.combatLockUntilMs = Math.max(G.P.combatLockUntilMs || 0, Number(res.combatLockUntilMs));
    if (res.yellowUntilMs) G.P.yellowUntilMs = Math.max(G.P.yellowUntilMs || 0, Number(res.yellowUntilMs));
  }
  return res || { ok: false };
}

export async function resolvePkKillServer(G, payload) {
  if (!_pkTransport || typeof _pkTransport.resolveKill !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT' };
  }
  const res = await _pkTransport.resolveKill(payload);
  if (res && res.ok && G?.P) {
    ensurePlayerPkState(G.P);
    if (res.killerKarmaAfter != null) G.P.pkKarma = Math.max(0, Number(res.killerKarmaAfter) || 0);
    if (res.righteousDelta > 0) G.P.righteousPoints = (G.P.righteousPoints || 0) + res.righteousDelta;
    if (res.bloodPearlsAwarded > 0) G.P.bloodPearls = (G.P.bloodPearls || 0) + res.bloodPearlsAwarded;
    if (res.bountyClaimedHa > 0) {
      addCanonicalGold(G.P, res.bountyClaimedHa, 'pk_bounty_reward');
      G.say?.(`⚖️ Trảm trừ Ma Đầu thành công! Nhận ${formatSpiritStones(res.bountyClaimedHa)} tiền Truy Nã & +${res.righteousDelta || 0} Chính Khí!`, 5.5);
    }
    if (res.bloodlustAllowed) {
      const stacks = grantBloodlustStack(G.P);
      G.say?.(`🩸 Huyết Sát Cuồng Bạo (Tầng ${stacks}/${BLOODLUST_MAX_STACKS}): +${stacks * 12}% Sức Mạnh, +${stacks * 8}% Hút Máu, -${stacks * 10}% Phòng Thủ (3 phút)!`, 4.5);
    }
    if (res.killerTierAfter === 'crimson' && res.killerTierBefore !== 'crimson') {
      G.say?.(`☠️ LỆNH TRUY NÃ TOÀN MÁY CHỦ! Sát Khí đạt ${G.P.pkKarma} — bạn đã thành Ma Đầu Đỏ Thẫm, vị trí lộ trên Bản Đồ Thế Giới!`, 6.0);
    }
    G.saveNowMilestone?.('pk_kill_resolved');
  }
  return res || { ok: false };
}

export async function markDisconnectGhostServer() {
  if (!_pkTransport || typeof _pkTransport.markDisconnectGhost !== 'function') return { ok: false };
  try {
    return await _pkTransport.markDisconnectGhost();
  } catch {
    return { ok: false };
  }
}

export async function fetchBountyBoardServer() {
  if (!_pkTransport || typeof _pkTransport.getBountyBoard !== 'function') {
    return { ok: false, entries: _cachedBountyBoard };
  }
  try {
    const res = await _pkTransport.getBountyBoard();
    if (res && res.ok && Array.isArray(res.entries)) {
      _cachedBountyBoard = res.entries;
    }
    return res || { ok: false, entries: _cachedBountyBoard };
  } catch (err) {
    return { ok: false, entries: _cachedBountyBoard, error: String(err?.message || err) };
  }
}

export async function doPrisonWorkServer(G) {
  if (!_pkTransport || typeof _pkTransport.prisonWork !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Thiên Lao.' };
  }
  const res = await _pkTransport.prisonWork();
  if (res && res.ok) {
    hydratePkStateFromServerRes(G, res);
    G.autoSave?.();
  }
  return res || { ok: false, error: 'Không thể thực hiện khổ sai lúc này.' };
}

export async function payPrisonBailServer(G) {
  const P = G?.P;
  if (!P) return { ok: false, error: 'Chưa có nhân vật.' };
  if (!_pkTransport || typeof _pkTransport.prisonBail !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ Thiên Lao.' };
  }
  const previewCost = (P.pkKarma || 0) >= PK_KARMA_CRIMSON_THRESHOLD ? 900 : 300;
  if (!canAffordSpiritStones(P, previewCost)) {
    return { ok: false, code: 'INSUFFICIENT_FUNDS', error: `Cần ${formatSpiritStones(previewCost)} để nộp tiền chuộc ra tù sớm!` };
  }
  const res = await _pkTransport.prisonBail();
  if (res && res.ok) {
    const actualCost = normalizeSingleStoneHaPham(Number(res.bailCostHa) || previewCost);
    if (actualCost > 0 && canAffordSpiritStones(P, actualCost)) {
      spendCanonicalGold(P, actualCost, 'pk_prison_bail');
    }
    hydratePkStateFromServerRes(G, res);
    G.saveNowMilestone?.('pk_prison_bail');
  }
  return res || { ok: false, error: 'Không thể nộp tiền chuộc lúc này.' };
}

export async function cleanseKarmaServer(G, source, amount = 1) {
  if (!_pkTransport || typeof _pkTransport.cleanseKarma !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối máy chủ.' };
  }
  const res = await _pkTransport.cleanseKarma({ source, amount });
  if (res && res.ok) {
    hydratePkStateFromServerRes(G, res);
    G.autoSave?.();
  }
  return res || { ok: false };
}

export async function useTinhTamDan(G) {
  const P = G?.P;
  if (!P) return { ok: false, error: 'Chưa có nhân vật.' };
  ensurePlayerPkState(P);
  if ((P.pkKarma || 0) <= 0) {
    G.say?.('Tâm cảnh thanh tịnh (0 Sát Khí), chưa cần dùng Tịnh Tâm Đan.', 2.5);
    return { ok: false, code: 'ZERO_KARMA' };
  }
  if (countMaterialInBag(P, 'tinh_tam_dan') < 1) {
    G.say?.('Không có Tịnh Tâm Đan trong túi!', 2.5);
    return { ok: false, code: 'NO_ITEM' };
  }
  const res = await cleanseKarmaServer(G, 'tinh_tam_dan', 1);
  if (res && res.ok) {
    consumeMaterialFromBag(P, 'tinh_tam_dan', 1);
    audio.playHeal?.();
    G.say?.(`🪷 Uống Tịnh Tâm Đan: Giảm -${res.karmaReduced || 60} Sát Khí (còn ${P.pkKarma} Sát Khí)!`, 3.5);
    return { ok: true, res };
  }
  // Fallback local cleanse if offline unit test without transport
  if (res?.code === 'NO_TRANSPORT') {
    consumeMaterialFromBag(P, 'tinh_tam_dan', 1);
    const reduced = Math.min(P.pkKarma, 60);
    P.pkKarma = Math.max(0, P.pkKarma - 60);
    return { ok: true, karmaReduced: reduced, pkKarma: P.pkKarma };
  }
  return res;
}

export async function buyBlackMarketOfferServer(G, offerId) {
  const P = G?.P;
  if (!P) return { ok: false, error: 'Chưa có nhân vật.' };
  if (!_pkTransport || typeof _pkTransport.buyBlackMarket !== 'function') {
    return { ok: false, code: 'NO_TRANSPORT', error: 'Chưa kết nối Chợ Đen Ma Vực.' };
  }
  const res = await _pkTransport.buyBlackMarket({ offerId, freeSlots: countFreeBagSlots(P) });
  if (res && res.ok) {
    ensurePlayerPkState(P);
    if (res.bloodPearlsLeft != null) P.bloodPearls = Math.max(0, Number(res.bloodPearlsLeft) || 0);
    const rew = res.reward || {};
    if (rew.itemId && (rew.qty || 0) > 0) {
      const mat = makeMaterial(rew.itemId, rew.qty);
      if (mat) {
        mat.bound = true;
        addItemToBag(P, mat);
      }
    }
    if (rew.title) {
      if (!Array.isArray(P.titles)) P.titles = [];
      if (!P.titles.includes(rew.title)) P.titles.push(rew.title);
      P.activeTitle = rew.title;
    }
    audio.playPickup?.();
    G.saveNowMilestone?.('black_market_buy');
  }
  return res || { ok: false, error: 'Không thể giao dịch Chợ Đen.' };
}

// ---------------- OVERWORLD PER-TICK PK EFFECTS ----------------
export function onOverworldMonsterKilledForKarma(G, enemy) {
  const P = G?.P;
  if (!P || !enemy || G.dungeon || G.inHomestead || G.inSect || !isPkSystemEnabled()) return;
  if ((P.pkKarma || 0) <= 0) return;
  if (inCity(P.x, P.y)) return; // NEVER cleanse karma inside safe city!
  const mobLv = Math.max(1, Number(enemy.lv) || 1);
  if (mobLv < Math.max(1, (P.lv || 1) - 10)) return; // Must be near-level overworld mob!
  const now = Date.now();
  if (now - _lastMonsterCleanseAt < 3500) return;
  _lastMonsterCleanseAt = now;
  cleanseKarmaServer(G, 'monster_kill', 1).catch(() => {});
}

export function tickPkKarmaOverworldEffects(G, _dt) {
  const P = G?.P;
  if (!P || !isPkSystemEnabled()) return;
  ensurePlayerPkState(P);
  const now = Date.now();

  // Expire Bloodlust cleanly
  if (P.bloodlustStacks > 0 && (P.bloodlustUntilMs || 0) <= now) {
    P.bloodlustStacks = 0;
    P.bloodlustUntilMs = 0;
    recalcStats(P);
  }

  // Push Crimson Wanted position every 5s when outside prison/dungeon/homestead
  if (
    P.pkKarma >= PK_KARMA_CRIMSON_THRESHOLD
    && !isInPrison(P, now)
    && !G.dungeon && !G.inHomestead && !G.inSect
    && _pkTransport?.updateWantedPosition
    && (now - _lastWantedPushAt >= 5000)
  ) {
    _lastWantedPushAt = now;
    const reg = getRegionAt(P.x, P.y);
    _pkTransport.updateWantedPosition({
      regionId: reg ? reg.id : 0,
      x: Math.round(P.x || 0),
      y: Math.round(P.y || 0),
      targetName: P.name || 'Ma Đầu',
      targetLv: P.lv || 15,
      targetRealm: realmLabel(P.lv || 15),
    }).catch(() => {});
  }

  // Heavenly Punishment Lightning when pkKarma >= 400 in open world outside safe zones!
  if (
    P.pkKarma >= PK_KARMA_LIGHTNING_THRESHOLD
    && !isInPrison(P, now)
    && !G.dungeon && !G.inHomestead && !G.inSect && !G.inCelestialRealm
    && !inCity(P.x, P.y)
    && (now - _lastLightningCheckAt >= 12000)
  ) {
    _lastLightningCheckAt = now;
    if (Math.random() < 0.25 && P.hp > 1) {
      const dmg = Math.max(1, Math.round((P.mhp || 200) * 0.12));
      P.hp = Math.max(1, P.hp - dmg);
      audio.playThunder?.();
      G.FX?.push({ k: 'bolt', x: P.x, y: P.y, r: 78, life: 0.45, m: 0.45, boosted: true });
      G.FX?.push({ k: 't', x: P.x, y: P.y - 36, txt: `⚡ THIÊN PHẠT -${dmg}`, c: '#ef4444', life: 1.2, m: 1.2 });
      G.say?.(`⚡ Sát Khí quá nặng (${P.pkKarma}) — Thiên Lôi Trừng Phạt giáng xuống (-${dmg} Sinh Mệnh)!`, 4.0);
    }
  }
}
