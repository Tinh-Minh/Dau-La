// ============================================================================
// GLOBAL WORLD MANUAL DROP POOL (Upgrade 3 — v1.8.6)
//
// Exact Rarity Probability Table (Sum === 1.00):
//   - common (Cấp Thường): 59% (0.59)
//   - rare   (Cấp Hiếm):   15% (0.15)
//   - high   (Cấp Cao):    13% (0.13)
//   - epic   (Cấp Sử Thi):  8% (0.08)
//   - divine (Cấp Thần):    5% (0.05)
//
// Weighted random weapon selection within each rarity bucket, integrated across
// ALL map activities: Elite Beasts, World Bosses, Dungeons, Treasure Chests,
// NPC/Main Quests, World Events, Exploration & Auction House!
// ============================================================================

import {
  WORLD_MANUALS_300,
  getAllWorldManuals,
  WORLD_MANUAL_RARITIES,
  WEAPON_DROP_WEIGHTS,
} from '../data/worldManuals300.js';
import { WEAPON_TYPES } from '../config/items.js';
import { audio } from '../core/audio.js';

export const MANUAL_DROP_RATES = [
  { rarity: 'common', weight: 0.59 },
  { rarity: 'rare',   weight: 0.15 },
  { rarity: 'high',   weight: 0.13 },
  { rarity: 'epic',   weight: 0.08 },
  { rarity: 'divine', weight: 0.05 },
];

// Normalize legacy rarity tags (from manuals300.js & divineManuals50.js) onto the 5-tier scale
export function normalizeManualRarity(manual) {
  if (!manual) return 'common';
  const r = String(manual.rarity || '').toLowerCase();
  if (r === 'common' || r === 'pham' || r === 'linh') return 'common';
  if (r === 'rare' || r === 'huyen') return 'rare';
  if (r === 'high' || r === 'dia' || r === 'epic_low') return 'high';
  if (r === 'epic' || r === 'thien') return 'epic';
  if (r === 'divine' || r === 'than_thanh' || manual.isDivineManual || manual.isDivine) return 'divine';
  return 'common';
}

// Pre-index pools by rarity & weaponType for O(1) drop rolling
function buildIndexedBuckets(list) {
  const byRarity = { common: [], rare: [], high: [], epic: [], divine: [] };
  const byRarityWeapon = { common: {}, rare: {}, high: {}, epic: {}, divine: {} };
  for (const m of list) {
    const rk = normalizeManualRarity(m);
    byRarity[rk].push(m);
    const wt = m.weaponType || 'sword';
    if (!byRarityWeapon[rk][wt]) byRarityWeapon[rk][wt] = [];
    byRarityWeapon[rk][wt].push(m);
  }
  return { byRarity, byRarityWeapon };
}

let _bucketsNew300 = null;
let _bucketsAllWorld = null;
function getBuckets(pool) {
  if (pool === 'new300') {
    if (!_bucketsNew300) _bucketsNew300 = buildIndexedBuckets(WORLD_MANUALS_300);
    return _bucketsNew300;
  }
  if (!_bucketsAllWorld) _bucketsAllWorld = buildIndexedBuckets(getAllWorldManuals());
  return _bucketsAllWorld;
}

export function rollManualRarity(rng = Math.random) {
  const r = rng();
  let acc = 0;
  for (let i = 0; i < MANUAL_DROP_RATES.length; i++) {
    acc += MANUAL_DROP_RATES[i].weight;
    if (r < acc) return MANUAL_DROP_RATES[i].rarity;
  }
  return 'divine';
}

function pickWeightedWeaponKey(availableKeys, rng = Math.random) {
  let total = 0;
  for (const k of availableKeys) total += (WEAPON_DROP_WEIGHTS[k] || 10);
  if (total <= 0) return availableKeys[0] || WEAPON_TYPES[0];
  let roll = rng() * total;
  for (const k of availableKeys) {
    roll -= (WEAPON_DROP_WEIGHTS[k] || 10);
    if (roll <= 0) return k;
  }
  return availableKeys[availableKeys.length - 1];
}

/**
 * Roll 1 random World Manual strictly following 59% / 15% / 13% / 8% / 5% rarity table,
 * then weighted random weapon type inside that rarity bucket.
 */
export function rollRandomWorldManual(opts = {}) {
  const { rng = Math.random, pool = 'all', ownedSet = null } = typeof opts === 'function' ? { rng: opts } : (opts || {});
  const buckets = getBuckets(pool);
  const rarity = rollManualRarity(rng);
  const wMap = buckets.byRarityWeapon[rarity] || {};
  const availableWeapons = Object.keys(wMap).filter((k) => wMap[k] && wMap[k].length > 0);

  let candidates = [];
  if (availableWeapons.length > 0) {
    const chosenWeapon = pickWeightedWeaponKey(availableWeapons, rng);
    candidates = wMap[chosenWeapon] || [];
  }
  if (!candidates.length) candidates = buckets.byRarity[rarity] || WORLD_MANUALS_300;

  // Slightly favor unowned manuals when player already owns part of the bucket
  if (ownedSet && ownedSet.size > 0) {
    const unowned = candidates.filter((m) => !ownedSet.has(m.id));
    if (unowned.length > 0) candidates = unowned;
  }

  const chosen = candidates[Math.floor(rng() * candidates.length)] || candidates[0];
  return {
    rarity,
    rarityMeta: WORLD_MANUAL_RARITIES[rarity],
    manual: chosen,
  };
}

/**
 * Grant a random World Manual drop from any map activity (Boss, Elite, Dungeon, Chest, Quest, Event, Explore).
 */
export function grantRandomWorldManualDrop(G, activityLabel = 'Thám Hiểm', dropChance = 0.25, rng = Math.random) {
  if (!G || !G.P) return null;
  if (rng() >= dropChance) return null;
  if (!Array.isArray(G.P.ownedManuals)) G.P.ownedManuals = [];
  const ownedSet = new Set([...G.P.ownedManuals, ...(G.P.learnedSkills || [])]);

  const roll = rollRandomWorldManual({ rng, pool: 'all', ownedSet });
  const m = roll && roll.manual;
  if (!m) return null;

  const isDuplicate = G.P.ownedManuals.includes(m.id) || (G.P.learnedSkills || []).includes(m.id);
  if (!isDuplicate) {
    G.P.ownedManuals.push(m.id);
  } else {
    // Convert duplicate manual cleanly into Linh Thạch compensation
    const refund = roll.rarity === 'divine' ? 450 : roll.rarity === 'epic' ? 220 : roll.rarity === 'high' ? 120 : roll.rarity === 'rare' ? 75 : 35;
    G.P.gold = (G.P.gold || 0) + refund;
    G.say?.(`📜 [${activityLabel}] Rơi trùng bí kíp [${m.n}] → chuyển hóa +${refund} Linh Thạch!`, 3.5);
    return { ...roll, duplicateRefund: refund };
  }

  const badge = roll.rarity === 'divine' ? '🌟 CẤP THẦN' : roll.rarityMeta.label;
  G.say?.(`📜 [${activityLabel}] Nhặt được Công Pháp Giang Hồ [${badge}]: ${m.n} (Yêu cầu: ${m.weaponLabel})! Bấm [K] Võ Học để lĩnh ngộ.`, roll.rarity === 'divine' ? 6 : 4.5);
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: roll.rarity === 'divine' ? 130 : 75, c: roll.rarityMeta.color, life: 0.7, m: 0.7 });
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 44, txt: `📜 +${m.n} (${m.weaponLabel})`, c: roll.rarity === 'divine' ? '#ffd740' : '#a7f3d0', life: 2.0, m: 2.0 });
  }
  audio.playLevelUp?.();
  if (roll.rarity === 'divine') {
    G.broadcastSystem?.(`🌟 [CƠ DUYÊN THIÊN HẠ] ${G.P.name || 'Tu Sĩ'} thông qua ${activityLabel} đã thu được Cấp Thần Công Pháp [${m.n}] (${m.weaponLabel})!`);
  }
  if (roll.rarity === 'divine' || roll.rarity === 'epic') {
    G.autoSave?.('manual_drop');
  }
  return roll;
}
