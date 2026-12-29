import { saveRepository } from '../services/saveRepository.js';
import { EQUIP_SLOTS, migrateEquipment, migrateItem, migrateEquipmentSetNamesAndIconsV1 } from '../config/items.js';
import { ringTierFromAge, safeNum } from '../config/constants.js';
import { getFactionByIndex } from '../config/factions.js';
import { normalizeLegacyPlayerDualStats, migrateDualCurrencyAndRebalanceV1, migrateRealmsAndTalentsV3 } from '../entities/player.js';
import { getKhinhCongMaxByRealm } from '../config/balanceConstants.js';
import { sanitizeCrossFactionSkills } from '../systems/skillLoadout.js';
import { isPointInDeepSea, isPointInWater, findNearestSafeShore, getRegionAt } from '../config/worldData.js';
import { getActiveSectId, ensureSectIdentityAndDisciples } from '../systems/discipleMastery.js';
import { sanitizeEntityName } from './sanitize.js';
import {
  MAX_CHARACTER_SLOTS,
  clampSlotIndex,
  deepCloneSlotData,
  ensureSlotIdentity,
  extractAccountSlots,
  mergeActiveSlotIntoPayload,
  stripNestedSlots,
} from './characterSlots.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { assertExpectedAccountForSave } from '../services/sessionGuard.js';

/**
 * Recursively sanitizes any save payload before sending to Supabase Cloud:
 * converts every NaN / Infinity / -Infinity numeric value to 0 so invalid
 * floats can NEVER silently break JSON serialization or cloud save validation.
 */
export function sanitizeSavePayload(value, ancestors = new WeakSet()) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  // Track ONLY active ancestor chain (true circular refs -> null; shared non-cyclic refs are cleanly cloned!)
  if (ancestors.has(value)) return null;
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeSavePayload(item, ancestors));
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      out[k] = sanitizeSavePayload(v, ancestors);
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Ensures every non-stackable equipment item in bag has a deterministic `uid`
 * derived cleanly from its existing `id` (never random!). Stackable consumables
 * and materials intentionally remain without fake `uid` so SQL stack-matching works.
 */
export function ensureDeterministicBagUids(bag) {
  if (!Array.isArray(bag)) return [];
  const used = new Set();
  for (const it of bag) {
    if (it && typeof it.uid === 'string' && it.uid.trim()) {
      used.add(it.uid.trim());
    }
  }
  for (let i = 0; i < bag.length; i++) {
    const it = bag[i];
    if (!it || typeof it !== 'object') continue;
    if (typeof it.uid === 'string' && it.uid.trim()) continue;
    const isEquip = EQUIP_SLOTS.includes(it.s) || EQUIP_SLOTS.includes(it.slot) || Number(it.enh ?? it.enhance ?? 0) > 0;
    if (!isEquip) continue;
    const rawId = String(it.id || it.itemId || '').trim();
    const enh = Math.max(0, Math.floor(safeNum(it.enh ?? it.enhance, 0)));
    const base = rawId
      ? `eq_${rawId}`
      : `eq_${String(it.s || 'gear')}_${enh}_${i}`;
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    it.uid = candidate;
    used.add(candidate);
  }
  return bag;
}

export function buildSavePayload(G) {
  if (!G || !G.P) return null;
  if (G.user && G.user.isGuest) return null;
  const uid = (G.user && G.user.id) || null;
  if (!uid || uid === 'guest_offline') return null;
  if (G.activeSlot === null) return null;
  const accountGuard = assertExpectedAccountForSave({
    currentLoadedAccountId: G.loadedAccountId || uid,
    expectedAccountId: uid,
    payloadUserId: uid,
    source: 'saveSystem.buildSavePayload',
    enforceLock: false,
    G,
  });
  if (!accountGuard.ok) return null;
  const P = G.P;
  if (P._classIntegrityMismatch) return null;
  const activeSlot = clampSlotIndex(G.activeSlot ?? 0);
  // Hard cross-slot identity check: NEVER allow Player of Slot A to serialize into Slot B!
  if (P.slotIndex != null && clampSlotIndex(P.slotIndex) !== activeSlot) return null;
  const existingTargetSlot = Array.isArray(G.accountSlots) ? G.accountSlots[activeSlot] : null;
  if (existingTargetSlot && existingTargetSlot.characterUid && P.characterUid && existingTargetSlot.characterUid !== P.characterUid) {
    return null;
  }
  const facObj = G.sp || getFactionByIndex(G.soulIdx || 0);
  const canonicalClassId = (facObj && facObj.id) || P.originalClassId || P.classId || P.factionId || 'lamnganthao';
  const expectedClassId = String(P.originalClassId || canonicalClassId).trim();
  if (expectedClassId && canonicalClassId !== expectedClassId) return null;
  if (existingTargetSlot && existingTargetSlot.originalClassId && existingTargetSlot.originalClassId !== expectedClassId) {
    return null;
  }
  if (P.sect && P.sect.founded) ensureSectIdentityAndDisciples(P);
  const saveX = (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) ? 460 : Math.round(Number.isFinite(P.x) ? P.x : 460);
  const saveY = (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) ? 460 : Math.round(Number.isFinite(P.y) ? P.y : 460);
  const activeFollowingIds = Array.isArray(G.retinue) && G.retinue.length > 0
    ? G.retinue.map((r) => r && r.id).filter(Boolean)
    : (Array.isArray(P.activeFollowingIds) ? P.activeFollowingIds.filter(Boolean) : []);
  const curRegion = getRegionAt(saveX, saveY);
  const savedZoomRaw = Number(G.cam?.targetZoom ?? G.cam?.zoom ?? 1.0);
  const savedZoom = Number.isFinite(savedZoomRaw) ? Math.max(0.10, Math.min(3.0, Math.round(savedZoomRaw * 100) / 100)) : 1.0;
  const savedUiScaleRaw = typeof G.getUiScale === 'function' ? Number(G.getUiScale()) : Number(P.uiScale ?? 1.0);
  const savedUiScale = Number.isFinite(savedUiScaleRaw) ? Math.max(0.85, Math.min(1.15, Math.round(savedUiScaleRaw * 100) / 100)) : 1.0;
  const pillBuffsRemaining = {};
  if (P.pillBuffs && typeof P.pillBuffs === 'object') {
    for (const [bk, bv] of Object.entries(P.pillBuffs)) {
      if (bv && typeof bv === 'object' && Number.isFinite(Number(bv.t)) && Number(bv.t) > 0) {
        pillBuffsRemaining[bk] = { ...bv, remainingMs: Math.round(Number(bv.t) * 1000) };
      } else if (typeof bv === 'number' && Number.isFinite(bv) && bv > 0) {
        pillBuffsRemaining[bk] = { remainingMs: Math.round(bv * 1000) };
      }
    }
  }
  const activeMode = P.companionMode || G.compMode || 'follow';
  const playerRuntimeState = {
    companionMode: activeMode,
    activeFollowingIds,
    isMounted: !!P.mounted,
    activeMountId: P.activeMountId || 'wind_wolf',
    khinhCongActive: !!P.khinhCongActive,
    khinhCong: Number.isFinite(Number(P.khinhCong)) ? Math.round(Number(P.khinhCong) * 10) / 10 : 100,
    meditating: !!P.med,
    autoCombat: !!P.autoCombat,
    quickSlots: Array.isArray(P.quickSlots) ? P.quickSlots.slice(0, 4) : [null, null, null, null],
    equippedSkills: Array.isArray(P.equippedSkills) ? P.equippedSkills.slice(0, 7) : [null, null, null, null, null, null, null],
    pot: Number.isFinite(Number(P.pot)) ? Math.max(0, Math.round(Number(P.pot))) : 0,
    x: saveX,
    y: saveY,
    zoneId: curRegion ? curRegion.id : 0,
    hp: Math.round(Number.isFinite(P.hp) ? P.hp : (P.mhp || 100)),
    mp: Math.round(Number.isFinite(P.mp) ? P.mp : (P.mmp || 50)),
    tuVi: Math.round(Number.isFinite(P.xp) ? P.xp : 0),
    pillBuffsRemaining,
    cameraZoom: savedZoom,
    uiScale: savedUiScale,
    hudFlags: {
      compactAllyFx: !!G.compactAllyFx,
      pkMode: G.pkMode || 'peace',
    },
    visibilityPrefs: normalizeVisibilityPrefs(P.visibilityPrefs),
    sectId: getActiveSectId(P),
    sectName: P.sect?.founded ? (P.sect.name || null) : null,
    sectRole: P.sect?.founded ? (P.sect.role || 'leader') : null,
  };
  const singlePayload = {
    v: 20,
    ts: Date.now(),
    userId: uid,
    slotIndex: activeSlot,
    characterUid: P.characterUid || null,
    classId: canonicalClassId,
    originalClassId: expectedClassId,
    expectedClassId,
    soulIdx: G.soulIdx,
    gender: G.gender || 'male',
    appearanceIdx: G.appearanceIdx == null ? -1 : G.appearanceIdx,
    playerRuntimeState,
    P: {
      name: sanitizeEntityName(P.name || (G.user ? G.user.displayName : 'Tu Sĩ'), 'Tu Sĩ', 36),
      slotIndex: activeSlot,
      characterUid: P.characterUid || null,
      classId: canonicalClassId,
      originalClassId: expectedClassId,
      factionId: canonicalClassId,
      soulIdx: G.soulIdx,
      migratedCrossClassSkillsV1: P.migratedCrossClassSkillsV1 === true,
      x: saveX,
      y: saveY,
      hp: Math.round(Number.isFinite(P.hp) ? P.hp : (P.mhp || 100)),
      mp: Math.round(Number.isFinite(P.mp) ? P.mp : (P.mmp || 50)),
      lv: P.lv,
      xp: Math.round(Number.isFinite(P.xp) ? P.xp : 0),
      ascended: !!P.ascended,
      rings: P.rings,
      gold: P.gold,
      spiritCrystal: P.spiritCrystal || 0,
      balanceRebalanceVersion: P.balanceRebalanceVersion || 0,
      realmSystemVersion: P.realmSystemVersion || 0,
      innateTalent: P.innateTalent || null,
      daoHeartBonus: Number(P.daoHeartBonus) || 0,
      pillToxicity: Number(P.pillToxicity) || 0,
      pillToxicityUpdatedAt: Number(P.pillToxicityUpdatedAt) || Date.now(),
      pot: P.pot,
      ar: P.ar,
      wp: P.wp,
      bag: P.bag || [],
      warehouse: P.warehouse || [],
      eq: P.eq || {},
      attrs: P.attrs || { str: 5, spi: 5, con: 5, agi: 5, men: 5 },
      statPts: P.statPts || 0,
      spentPts: P.spentPts || 0,
      relicHD: !!P.relicHD,
      med: !!P.med,
      autoCombat: !!P.autoCombat,
      ownedMounts: Array.isArray(P.ownedMounts) && P.ownedMounts.length ? P.ownedMounts : ['wind_wolf'],
      activeMountId: P.activeMountId || 'wind_wolf',
      mounted: !!P.mounted,
      mountExp: P.mountExp || 0,
      khinhCong: P.khinhCong ?? 100,
      khinhCongMax: P.khinhCongMax ?? 100,
      khinhCongActive: !!P.khinhCongActive,
      ownedFurnaces: Array.isArray(P.ownedFurnaces) && P.ownedFurnaces.length ? P.ownedFurnaces : ['furnace_bronze'],
      furnaceId: P.furnaceId || 'furnace_bronze',
      alchemyTalent: P.alchemyTalent || null,
      alchemyTalentChecked: !!P.alchemyTalentChecked,
      marrowUsed: P.marrowUsed || 0,
      divineStatBonusCount: P.divineStatBonusCount || 0,
      pillBuffs: P.pillBuffs || {},
      relationships: P.relationships || {},
      npcMemories: P.npcMemories || {},
      economyState: P.economyState || null,
      commissions: P.commissions || null,
      reputation: P.reputation || { merchant: 0, alchemy: 0, forging: 0, righteous: 0, infamy: 0, wanted: 0 },
      rumors: Array.isArray(P.rumors) ? P.rumors : [],
      auctionState: P.auctionState || null,
      loans: Array.isArray(P.loans) ? P.loans : [],
      pawnedItems: Array.isArray(P.pawnedItems) ? P.pawnedItems : [],
      homestead: P.homestead || null,
      lifeSkills: P.lifeSkills || null,
      sect: P.sect || null,
      family: P.family || null,
      hiddenQuests: P.hiddenQuests || {},
      uniqueManuals: P.uniqueManuals || [],
      titles: P.titles || [],
      revealedPersonalities: P.revealedPersonalities || {},
      learnedSkills: Array.isArray(P.learnedSkills) ? P.learnedSkills : [],
      learnedRareSkills: Array.isArray(P.learnedRareSkills) ? P.learnedRareSkills : [],
      equippedSkills: Array.isArray(P.equippedSkills) ? P.equippedSkills : [null, null, null, null, null, null, null],
      ownedManuals: Array.isArray(P.ownedManuals) ? P.ownedManuals : [],
      rootBoneInjury: P.rootBoneInjury || null,
      learnedPillRecipes: Array.isArray(P.learnedPillRecipes) ? P.learnedPillRecipes : ['pillrec_001', 'pillrec_002', 'pillrec_003'],
      companionMode: activeMode,
      activeFollowingIds,
      companionPillStorage: Array.isArray(P.companionPillStorage) ? P.companionPillStorage : [],
      companionAlchemyJobs: Array.isArray(P.companionAlchemyJobs) ? P.companionAlchemyJobs : [],
      quickSlots: Array.isArray(P.quickSlots) ? P.quickSlots : [null, null, null, null],
      shopStockState: P.shopStockState || {},
      visibilityPrefs: normalizeVisibilityPrefs(P.visibilityPrefs),
      friends: Array.isArray(P.friends) ? P.friends : [],
      privateMessages: Array.isArray(P.privateMessages) ? P.privateMessages.slice(-300) : [],
    },
    qi: G.qi, qs: G.qs, pr: G.pr, done: G.done,
    spared: G.spared, hdDead: G.hdDead, hdn: G.hdn,
    compTNUnlocked: !!G.compTNUnlocked,
    compHDUnlocked: !!G.compHDUnlocked,
    compMode: activeMode,
    sideActive: G.sideActive || [],
    sideDone: G.sideDone || [],
    dungeonsCleared: G.dungeonsCleared || {},
    hiddenDungeonsCleared: G.hiddenDungeonsCleared || {},
    thunderPillarsLit: Array.isArray(G.thunderPillarsLit) ? G.thunderPillarsLit : [],
    portalStates: (G.portalStates && typeof G.portalStates === 'object') ? G.portalStates : {},
    unlockedCities: Array.isArray(G.unlockedCities) ? G.unlockedCities : [0],
    // Unified World Clock is server-synced globally; personal saves MUST NOT store/override world time
    worldClock: null,
  };

  if (Array.isArray(P.bag)) ensureDeterministicBagUids(P.bag);
  const merged = mergeActiveSlotIntoPayload(singlePayload, G.accountSlots, activeSlot);
  if (!merged) return null;
  const clean = sanitizeSavePayload(merged);
  // Keep in-memory accountSlots synchronized with deeply cloned copies (zero shared references)
  G.accountSlots = deepCloneSlotData(clean.slots);
  G.activeSlot = clean.activeSlot;
  return clean;
}

export function migrateLoadedData(data) {
  if (!data || !data.P) return null;
  // Normalize 3-slot account envelope while preserving 100% backward compatibility with legacy v20 saves
  const slotInfo = extractAccountSlots(data);
  const normalizedSlots = [null, null, null];
  for (let i = 0; i < MAX_CHARACTER_SLOTS; i++) {
    const rawSlot = slotInfo.slots[i];
    if (rawSlot && rawSlot.P) {
      normalizedSlots[i] = ensureSlotIdentity(stripNestedSlots(migrateSingleSaveData(deepCloneSlotData(rawSlot), i)), i);
    }
  }
  const activeSlot = clampSlotIndex(slotInfo.activeSlot);
  const activeChar = normalizedSlots[activeSlot]
    || normalizedSlots.find(Boolean)
    || ensureSlotIdentity(migrateSingleSaveData(stripNestedSlots(deepCloneSlotData(data)), activeSlot), activeSlot);
  if (!activeChar) return null;
  normalizedSlots[activeSlot] = deepCloneSlotData(activeChar);
  const rootCopy = deepCloneSlotData(activeChar);
  return {
    ...rootCopy,
    activeSlot,
    slotIndex: activeSlot,
    expectedClassId: rootCopy.originalClassId || rootCopy.classId,
    slots: deepCloneSlotData(normalizedSlots),
  };
}

function migrateSingleSaveData(data, slotIdx = 0) {
  if (!data || !data.P) return null;
  ensureSlotIdentity(data, slotIdx);
  if (!Array.isArray(data.unlockedCities) || data.unlockedCities.length === 0) {
    data.unlockedCities = [0];
  }
  if (!data.gender) data.gender = 'male';
  if (data.appearanceIdx == null) data.appearanceIdx = -1;
  if ((data.v || 2) < 4) {
    data.P.x = 460;
    data.P.y = 460;
  }

  data.P.eq = migrateEquipment(data.P.eq);
  data.P.bag = (data.P.bag || []).map((it) => migrateItem(it)).filter(Boolean);
  data.P.warehouse = (data.P.warehouse || []).map((it) => migrateItem(it)).filter(Boolean);
  migrateEquipmentSetNamesAndIconsV1(data.P);
  if (!data.P.attrs) {
    const lv = data.P.lv || 1;
    const majorCount = Math.floor((lv - 1) / 7);
    data.P.attrs = { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
    data.P.statPts = 5 + Math.max(0, lv - 1) * 5 + majorCount * 15;
    data.P.spentPts = 0;
  }
  if (data.P.spiritCrystal == null) data.P.spiritCrystal = 0;
  migrateDualCurrencyAndRebalanceV1(data.P);
  migrateRealmsAndTalentsV3(data.P);
  if (!data.P.name) data.P.name = 'Tu Sĩ';
  if (!Array.isArray(data.P.ownedMounts) || data.P.ownedMounts.length === 0) {
    data.P.ownedMounts = ['wind_wolf'];
  }
  if (!data.P.activeMountId) data.P.activeMountId = data.P.ownedMounts[0];
  if (data.P.mounted == null) data.P.mounted = false;
  if (data.P.mountExp == null) data.P.mountExp = 0;
  if (!Array.isArray(data.P.ownedFurnaces) || data.P.ownedFurnaces.length === 0) data.P.ownedFurnaces = ['furnace_bronze'];
  if (!data.P.furnaceId) data.P.furnaceId = 'furnace_bronze';
  if (data.P.alchemyTalent === undefined) data.P.alchemyTalent = null;
  if (data.P.alchemyTalentChecked == null) data.P.alchemyTalentChecked = false;
  if (data.P.marrowUsed == null) data.P.marrowUsed = 0;
  if (data.P.divineStatBonusCount == null) data.P.divineStatBonusCount = 0;
  if (!data.P.pillBuffs) data.P.pillBuffs = {};
  if (data.P.ascended == null) data.P.ascended = (data.P.lv || 1) >= 64;
  if (!data.hiddenDungeonsCleared) data.hiddenDungeonsCleared = {};
  if (!Array.isArray(data.thunderPillarsLit)) data.thunderPillarsLit = [];
  if (!data.portalStates || typeof data.portalStates !== 'object') data.portalStates = {};
  if (!data.P.relationships) data.P.relationships = {};
  if (!data.P.npcMemories) data.P.npcMemories = {};
  if (!data.P.reputation) data.P.reputation = { merchant: 0, alchemy: 0, forging: 0, righteous: 0, infamy: 0, wanted: 0 };
  if (!Array.isArray(data.P.rumors)) data.P.rumors = [];
  if (!Array.isArray(data.P.loans)) data.P.loans = [];
  if (!Array.isArray(data.P.pawnedItems)) data.P.pawnedItems = [];
  // Global World Clock is strictly server-synced; strip legacy personal worldClock from saves
  delete data.worldClock;
  if (!data.P.homestead) data.P.homestead = null;
  if (!data.P.lifeSkills) data.P.lifeSkills = null;
  if (!data.P.sect) data.P.sect = null;
  if (!data.P.family) data.P.family = null;
  if (!data.P.hiddenQuests) data.P.hiddenQuests = {};
  if (!Array.isArray(data.P.uniqueManuals)) data.P.uniqueManuals = [];
  if (!Array.isArray(data.P.titles)) data.P.titles = [];
  if (!data.P.revealedPersonalities) data.P.revealedPersonalities = {};
  if (!Array.isArray(data.P.learnedSkills)) data.P.learnedSkills = [];
  if (!Array.isArray(data.P.learnedRareSkills)) data.P.learnedRareSkills = [];
  if (!Array.isArray(data.P.ownedManuals)) data.P.ownedManuals = [];
  if (data.P.rootBoneInjury === undefined) data.P.rootBoneInjury = null;
  if (!Array.isArray(data.P.learnedPillRecipes)) data.P.learnedPillRecipes = ['pillrec_001', 'pillrec_002', 'pillrec_003'];
  if (!data.P.companionMode) data.P.companionMode = 'follow';
  if (!Array.isArray(data.P.companionPillStorage)) data.P.companionPillStorage = [];
  const normalizeLegacyCraftedPill = (it) => {
    if (it && it.kind === 'crafted_pill' && !it.isCraftedPill) {
      const tm = { thuong: 'mid', cap_cao: 'high', su_thi: 'supreme', cap_than: 'divine' };
      it.s = it.s || 'consumable';
      it.isCraftedPill = true;
      it.pillEffect = it.pillEffect || it.effect;
      it.pillVal = it.pillVal != null ? it.pillVal : it.val;
      it.pillQuality = it.pillQuality || tm[it.tier] || 'mid';
      it.stack = it.stack || it.qty || 1;
    }
    return it;
  };
  data.P.bag = ensureDeterministicBagUids((data.P.bag || []).map(normalizeLegacyCraftedPill));
  data.P.companionPillStorage = data.P.companionPillStorage.map(normalizeLegacyCraftedPill);
  if (!Array.isArray(data.P.companionAlchemyJobs)) data.P.companionAlchemyJobs = [];
  if (!Array.isArray(data.P.quickSlots) || data.P.quickSlots.length !== 4) data.P.quickSlots = [null, null, null, null];
  if (!data.P.shopStockState || typeof data.P.shopStockState !== 'object') data.P.shopStockState = {};
  if (!Array.isArray(data.P.friends)) data.P.friends = [];
  if (!Array.isArray(data.P.privateMessages)) data.P.privateMessages = [];
  if (!Array.isArray(data.P.equippedSkills) || data.P.equippedSkills.length < 7) {
    data.P.equippedSkills = [...(data.P.equippedSkills || []), null, null, null, null, null, null, null].slice(0, 7);
  }
  // Safe migration: strip any legacy cross-faction exclusive skills & refund Linh Thạch cleanly
  const charFac = getFactionByIndex(data.soulIdx || 0);
  normalizeLegacyPlayerDualStats(data.P, charFac);
  if (charFac && Array.isArray(data.P.learnedSkills) && data.P.learnedSkills.length > 0) {
    sanitizeCrossFactionSkills(data.P, charFac);
  }
  if (!Array.isArray(data.P.rings) || data.P.rings.length < 7) {
    data.P.rings = [...(data.P.rings || []), null, null, null, null, null, null, null].slice(0, 7);
  }
  data.P.rings = data.P.rings.map((r) => {
    if (!r || typeof r !== 'object') return null;
    const age = Math.max(10, Math.round(safeNum(r.age ?? r.years, 100)));
    const tier = Math.max(0, Math.min(4, Math.floor(safeNum(r.tier, ringTierFromAge(age)))));
    return { ...r, age, years: age, tier };
  });
  // Safe shore auto-recovery: if an old save lands inside the new Great Ocean / deep water, nudge cleanly onto nearest beach!
  if (Number.isFinite(data.P.x) && Number.isFinite(data.P.y)) {
    if (isPointInDeepSea(data.P.x, data.P.y, 18) || isPointInWater(data.P.x, data.P.y, 12)) {
      const safeShore = findNearestSafeShore(data.P.x, data.P.y);
      data.P.x = safeShore.x;
      data.P.y = safeShore.y;
    }
  }
  const kcMax = getKhinhCongMaxByRealm(data.P.lv || 1);
  if (data.P.khinhCongMax == null || !Number.isFinite(data.P.khinhCongMax)) data.P.khinhCongMax = kcMax;
  else data.P.khinhCongMax = kcMax;
  if (data.P.khinhCong == null || !Number.isFinite(data.P.khinhCong)) data.P.khinhCong = kcMax;
  else data.P.khinhCong = Math.max(0, Math.min(kcMax, data.P.khinhCong));
  data.P.khinhCongActive = !!(data.playerRuntimeState ? data.playerRuntimeState.khinhCongActive : data.P.khinhCongActive);
  data.P.khinhCongAlt = data.P.khinhCongActive ? 28 : 0;
  data.P.med = !!(data.playerRuntimeState ? data.playerRuntimeState.meditating : data.P.med);
  data.P.autoCombat = !!(data.playerRuntimeState ? data.playerRuntimeState.autoCombat : data.P.autoCombat);
  if (!Array.isArray(data.P.activeFollowingIds)) {
    data.P.activeFollowingIds = Array.isArray(data.playerRuntimeState?.activeFollowingIds)
      ? data.playerRuntimeState.activeFollowingIds.filter(Boolean)
      : [];
  }
  if (data.playerRuntimeState && typeof data.playerRuntimeState === 'object') {
    if (data.playerRuntimeState.companionMode) data.P.companionMode = data.playerRuntimeState.companionMode;
    if (typeof data.playerRuntimeState.isMounted === 'boolean') data.P.mounted = data.playerRuntimeState.isMounted;
    if (data.playerRuntimeState.activeMountId) data.P.activeMountId = data.playerRuntimeState.activeMountId;
    if (Array.isArray(data.playerRuntimeState.quickSlots) && data.playerRuntimeState.quickSlots.length === 4) {
      data.P.quickSlots = data.playerRuntimeState.quickSlots;
    }
    if (Array.isArray(data.playerRuntimeState.equippedSkills) && data.playerRuntimeState.equippedSkills.length === 7) {
      data.P.equippedSkills = data.playerRuntimeState.equippedSkills;
    }
  }
  data.P.name = sanitizeEntityName(data.P.name, 'Tu Sĩ', 36);
  if (data.P.sect && data.P.sect.name) {
    data.P.sect.name = sanitizeEntityName(data.P.sect.name, 'Thanh Vân Tông', 48);
  }
  if (data.P.sect && data.P.sect.founded) {
    ensureSectIdentityAndDisciples(data.P);
  }
  data.v = 20;
  return data;
}

export async function hasSave(userId) {
  if (!userId || userId === 'guest_offline') return false;
  return saveRepository.hasSave(userId);
}

export async function saveGameState(G) {
  const payload = buildSavePayload(G);
  if (!payload || !payload.userId || payload.userId === 'guest_offline') return false;
  return saveRepository.saveGameState(payload.userId, payload);
}

export async function loadGameState(userId) {
  if (!userId || userId === 'guest_offline') return null;
  const raw = await saveRepository.loadGameState(userId);
  return migrateLoadedData(raw);
}

export async function saveRawAccountPayload(userId, payload) {
  if (!userId || userId === 'guest_offline') return false;
  if (!payload) return saveRepository.clearSave(userId);
  return saveRepository.saveGameState(userId, payload);
}

export async function clearSave(userId) {
  if (!userId || userId === 'guest_offline') return false;
  return saveRepository.clearSave(userId);
}
