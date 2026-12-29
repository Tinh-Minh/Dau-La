import { getRootBonePenalties } from '../systems/rootBoneSystem.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { grantRandomWorldManualDrop } from '../systems/manualDropPool.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { openDungeon100Lobby, openDungeon100RewardModal } from '../systems/dungeonUI.js';
import {
  tickDungeonPortalScheduler,
  dismissGlobalPortalBanner,
  resetDungeonBannerSession,
  initLoginDungeonSystemNotices,
  requestLeaveDungeon100Portal,
  syncDungeonLobbySnapshot,
} from '../systems/dungeonPortalScheduler.js';
import { recordDungeonContribution, handleDungeon100PlayerDown, hideDungeonHudBar } from '../systems/dungeonEngine.js';
import {
  queueServerDungeonHit,
  queueServerDungeonSupportScore,
  leaveServerDungeonRoom,
  applyWorldSharedEntityHit,
  syncWorldZoneSharedEntities,
} from '../systems/serverDungeonSync.js';
import { chatService, resetPublicChatSession } from '../services/chatService.js';
import { privateChatService } from '../services/privateChatService.js';
import { ensureSkillLoadout, getEquippedSkill, openMartialArtsModal } from '../systems/skillLoadout.js';
import { updateNpcAutonomousAI } from '../systems/npcPersonality.js';
import { notifyHiddenQuestEnemyKilled } from '../systems/hiddenQuests.js';
import {
  ensureDailyAndBountyState,
  recordBountyEnemyKill,
  recordBountyMaterialCollected,
  recordDailyActivity,
} from '../systems/dailyAndBountySystem.js';
import { getAllOverworldNpcs } from '../entities/npc.js';
import { WW, WH, realmLabel, xpNeed, isBottleneckLevel, MAX_LV } from '../config/constants.js';
import {
  rollInnateTalentLocal,
  resolvePlayerInnateTalent,
  syncPillToxicityDetox,
  PHYSIQUE_TIERS,
} from '../config/cultivationTalents.js';
import { SOULS, APPEARANCES } from '../config/souls.js';
import { REGIONS, BUILDINGS, CITY_WALLS, CHASM_RECTS, BRIDGE_RAILS, WATER_RECTS, RIVER_BRIDGES, LINH_MACH, ML, generateOverworldProps, getRegionAt, inCity, zoneName, snapToSafeInteriorLand, isPointInRiver, isPointBlockedByMountain } from '../config/worldData.js';
import { assets, getClassHeroSprite, getClassWeaponSprite, getPlayerOutfitSprite, getPlayerWeaponSprite } from './assetLoader.js';
import { getCharacterVisualBundle } from '../render/characterAppearanceRegistry.js';
import {
  MAX_CHARACTER_SLOTS,
  clampSlotIndex,
  clearTabActiveSlot,
  deepCloneSlotData,
  ensureSlotIdentity,
  extractAccountSlots,
  countUsedSlots,
  canCreateCharacter,
  firstEmptySlotIndex,
  generateCharacterUid,
  removeSlotFromAccountSave,
  setTabActiveSlot,
} from './characterSlots.js';
import { initMapStreamer, updateMapStreamer, getStreamStats } from './mapStreamer.js';
import { initAutoUpdater, checkForGameUpdate, promptInstallMobileApp, getAppVersionInfo } from './autoUpdater.js';
import { initOtaUpdater, checkAndApplyOtaUpdate, applyUiScale, getUiScale, toggleAppFullscreen, getOtaStatus } from './otaUpdater.js';
import { enforceAppOnlyGateIfConfigured } from './appOnlyGate.js';
import { mountAuthPromoBackdrop, unmountAuthPromoBackdrop } from '../ui/promoBackdrop.js';
import {
  activeSessionStore,
  configureSessionGuardHooks,
  enforceHsoDisconnectLock,
  resetSessionGuardState,
  startHsoSessionMonitor,
  stopHsoSessionMonitor,
  verifySessionOnVisibilityReturn,
} from '../services/sessionGuard.js';
import { audio } from './audio.js';
import { bindInput } from './input.js';
import { resolveEntityCollisions, pointInRect } from './collision.js';
import { hasSave, saveGameState, loadGameState, saveRawAccountPayload, clearSave } from './saveSystem.js';
import { authService, purgeLegacyAuthStorage } from '../services/authService.js';
import { initSupabaseCloud, getCloudStatus, setGlobalSessionReplacedHandler, rollOrGetInnateTalentCloud } from '../services/supabaseCloud.js';
import { initRealtimeMultiplayer, updateRealtimeMultiplayer, stopRealtimeMultiplayer, getSelfPlayerId, setSessionLockHandlers, announceSessionClaimed, broadcastAppearanceUpdate, broadcastForcePosSync, canDealPvpDamageTo, dispatchPvpDamage, realtimeState, getRealtimeChannelStatus, reconnectRealtimeIfNeeded } from '../services/realtimeMultiplayer.js';
import { updateRealtimeStatusBadge, hideRealtimeStatusBadge } from '../ui/realtimeStatusBadge.js';
import { clearAndHidePartyChat } from '../systems/partyChatSystem.js';
import { normalizeVisibilityPrefs } from '../render/cultivationAuraSystem.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
initSupabaseCloud();
import { openProfile } from '../systems/profileUI.js';
import { toggleMount, openMountsUI, updateMountTrail, isFlyingMounted, getActiveMount } from '../systems/mounts.js';
import { createMountAnimState, stepMountAnim, resetMountAnimState } from '../systems/mountAnimator.js';
import { makeItem, makeConsumable, makeMaterial, addItemToBag } from '../config/items.js';
import { openForgeUI, getWeaponAuraProfile, damageEquippedDurability } from '../systems/forging.js';
import { openAlchemyUI, tickPillBuffs } from '../systems/alchemy.js';
import { createPlayer, recalcStats, playerMoveSpeed, getDetailedStats, computeDaoHanh, resolveAdaptiveDamageChannel, applyHeavyWound } from '../entities/player.js';
import { spawnBeast, spawnBossHacY, spawnGuards, spawnWanderingNPC, spawnRival, enforceCityMonsterBarrier, resetOverworldMonstersToHome } from '../entities/enemy.js';
import { CELESTIAL_W, CELESTIAL_H, CELESTIAL_VEIN, clampToCelestialGround, enterCelestialRealm, exitCelestialRealm } from '../systems/celestialRealm.js';
import { createStallState, updateStallSystem, openStallUI } from '../systems/stallSystem.js';
import { openMarketAndTradeUI, claimPendingMarketPayouts } from '../systems/tradeUI.js';
import { openTradeHub } from '../systems/tradeHubShell.js';
import { initWorldChatUI } from '../systems/chatUI.js';
import { initPcRightHudDock } from '../systems/pcRightHudDock.js';
import { createArenaState, updateArena, openArenaModal, finishPlayerArenaDuel, ARENA_STAGE } from '../systems/arena.js';
import { HOMESTEAD_W, HOMESTEAD_H, getHomesteadColliders, enterHomestead, exitHomestead, openHomesteadManageModal, getHomesteadVeinMultiplier } from '../systems/homestead.js';
import { startFishingMiniGame, updateInWorldFishing, pullInWorldFishing, openRodShopUI } from '../systems/lifeSkills.js';
import { bindQuickUseBar, syncQuickUseBar, triggerQuickSlot } from '../systems/quickUse.js';
import { arenaService } from '../services/arenaService.js';
import { createCompanion, updateCompanions } from '../entities/companion.js';
import { updateCompanionAutoTrain, setCompanionMode, syncActiveTrainRetinue, syncCompanionCommandBarUI } from '../systems/companionTrain.js';
import { sanitizeFollowingCompanionsOnLoad } from '../systems/discipleMastery.js';
import { tickCompanionAlchemyJobs } from '../systems/companionAlchemy.js';
import { SECT_W, SECT_H, getSectColliders, openSectModal, updateSectSystem } from '../systems/sectSystem.js';
import { openFamilyModal } from '../systems/familySystem.js';
import { spawnSpiritRingDrop } from '../entities/spiritRing.js';
import { absorbGuard, mitigate, regenGuard, playerAttack, castSkill, playerDash, updateCombatEffects, applyDamageLeech } from '../systems/combat.js';
import { addCanonicalGold, getCanonicalCurrencies, rollMobLinhThachHaPhamDrop, formatSpiritStones } from '../systems/currencyStore.js';
import {
  rollEliteLinhThachHaPham,
  rollWorldBossLinhThachHaPham,
  MP_REGEN_PCT_OUT_OF_COMBAT,
  MP_REGEN_PCT_IN_COMBAT,
  COMBAT_RECENT_WINDOW_SEC,
  OPEN_WORLD_DEATH_MIN_LV,
  OPEN_WORLD_DEATH_XP_LOSS_PCT,
  OPEN_WORLD_DEATH_DURABILITY_LOSS,
  OPEN_WORLD_DEATH_RESPAWN_HP_PCT,
  OPEN_WORLD_DEATH_RESPAWN_MP_PCT,
  HEAVY_WOUND_DURATION_SEC,
  WILD_VEIN_CAPTURED_MULT,
} from '../config/balanceConstants.js';
import { interceptBulletByPlayerWalls } from '../systems/skillMechanicsEngine.js';
import { getActiveBuffModifiers, getEnemyDebuffModifiers, recordSupportContribution, setSupportRealtimeHooks } from '../systems/supportBuffSystem.js';
setSupportRealtimeHooks({ onDungeonSupportScore: queueServerDungeonSupportScore });
import { attemptBreakthrough, updateRingAbsorption, openBreakthroughHub } from '../systems/cultivation.js';
import { createTribulationState, updateTribulation, checkAndApplyPendingTribulationPenalty } from '../systems/tribulation.js';
import { getFeatureFlag, refreshLiveOpsBadges } from '../services/liveOpsService.js';
import { openSystemMailboxModal, openDailyCheckinAndGiftcodeModal, openGlobalLeaderboardModal, initLiveOpsBadgeSync } from '../systems/liveOpsUI.js';
import {
  ensurePlayerPkState,
  isInPrison,
  checkEscapeBlocked,
  shouldCityGuardAttackPlayer,
  onOverworldMonsterKilledForKarma,
  tickPkKarmaOverworldEffects,
  syncPkStateFromServer,
  markDisconnectGhostServer,
  isCombatLocked,
} from '../systems/pkKarmaSystem.js';
import {
  toggleRedPkModeWithConfirm,
  openBountyBoardModal,
  openPrisonModal,
  openBlackMarketModal,
} from '../systems/pkKarmaUI.js';
import { createWorldClockState, updateWorldClock } from '../systems/worldClock.js';
import { updateEconomy } from '../systems/economyEngine.js';
import { openCommissionBoardUI } from '../systems/commissionBoard.js';
import { openAuctionHouseUI } from '../systems/auctionHouse.js';
import { buildDungeon, updateDungeon } from '../systems/dungeon.js';
import { ensurePortalStates, closeAndSchedulePortalRespawn, updatePortalRespawns } from '../systems/portalManager.js';
import { updateMonsterCampStreamer, resetMonsterCamps } from '../systems/monsterCamps.js';
import { initWildVeins, updateWildVeins, getActiveCityVein, getPlayerWildVein } from '../systems/spiritVein.js';
import { unlockCityAt } from '../systems/teleport.js';
import { checkQuestProgress, interact, triggerDuelChoice, openQuestLogModal, findClickableNpcAt, interactWithClickableTarget } from '../systems/story.js';
import { maybeDropLoot, usePotion, openBag, openShop, openAppearancePicker } from '../systems/shopBag.js';
import { updateFX } from '../render/vfx.js';
import { recordFrameTimingForBudget } from '../render/vfxPool.js';
import { renderWorld, invalidatePropSpatialGrids } from '../render/renderer.js';
import { canPlaceProp } from '../world/sceneryPlacementRules.js';
import { getWorldParadiseScenery } from '../world/worldSceneryLayouts.js';
import { applyLayoutOverridesToItems, syncCustomItemsFromOverrides, getDynamicCollisionRectsForMaps } from '../data/mapLayoutOverrides.js';
import { getSectScenery, getHomesteadScenery } from '../render/privateMaps.js';
import { initMapLayoutEditor } from '../dev/mapLayoutEditor.js';
import { syncSkillButtons, getMinimapRect, getMobileHudHitRects } from '../render/hud.js';
import { openWorldMapModal } from '../render/worldMap.js';
import { checkWorldMapWaypointArrival } from '../render/worldMapCamera.js';
import { initUIManager, openPage, openLegacyModal, closeAllPages, syncMobileViewportClass } from './uiManager.js';
import { openPersonalHub } from './personalHubShell.js';
import { openSettingsUI } from '../systems/settingsUI.js';
import { toggleKhinhCong, updateKhinhCong, canCrossDeepSea, isKhinhCongFlying, enforceDeepSeaShorelineBlock } from '../systems/khinhCong.js';
import {
  createLocomotionState,
  stepLocomotion8Dir,
  updateFacingWithHysteresis,
  isPointInShallowWater,
  SHALLOW_WATER_SPEED_MULT,
  emitFootDust,
  emitShallowWaterRipple,
  setClickToMoveTarget,
  clearClickToMoveTarget,
  updateLocomotionParticles,
  clearLocomotionParticles,
} from '../systems/locomotion8Dir.js';
import { updateBiomeWeather, clearBiomeWeatherTransient } from '../systems/biomeWeather.js';
import { updateOpenWorldSects, enforceOpenWorldSectBarrier, tryInteractOpenWorldSect, hydratePlayerSectFromSave, getAllOpenWorldSects, flushOfflineSectDefenseReports, resetDeliveredSectDefenseLogs, refreshOpenWorldSects } from '../systems/openWorldSect.js';
import { updateActiveDuelState, renderPartyHud, refreshFriendList, sharePartyKillReward } from '../systems/playerInteractionSystem.js';
import { interceptProjectileBySectBarriers, clearAllSectSpeechBubbles } from '../systems/sectLivingAI.js';
import {
  installGuardedVfxArray,
  installGuardedProjectileArray,
  ensureGuardedGameArrays,
  createLoopTimingState,
  stepMainLoopTiming,
  clampFrameDt,
  onTabHideReset,
  onTabResumeCleanSync,
  enforceProjectileHardCap,
} from './tabLifecycleManager.js';
import {
  claimCloudSessionForUser,
  saveLocalSmart,
  saveNowMilestone,
  saveExplicitAccountPayload,
  cancelAllQueuedSavesForSlotTransition,
  scheduleDebouncedSave,
  tickSmartSave,
  flushOnLeaveSave,
  resyncSessionRevisionOnReturn,
  verifyAndResyncSession,
  triggerOfflineDisconnectFreeze,
  handleBrowserOfflineEvent,
  handleBrowserOnlineEvent,
  syncOnReconnect,
  setSmartSaveUiHandlers,
  resetSmartSaveState,
  forceKickSessionReplaced,
  handleIncomingSessionClaimedPush,
  SESSION_HEARTBEAT_MS,
} from './smartSaveManager.js';
import { purgeLegacyLocalSaves } from '../services/saveRepository.js';
import { escapeHtml, sanitizeEntityName } from './sanitize.js';

const $ = (id) => document.getElementById(id);
const cv = $('c');
const ctx = cv.getContext('2d');
const wrap = $('wrap');
const ov = $('ov');
const menu = $('menu');
const zoomLbl = $('zoomLbl');

let VW = 360, VH = 640;
function fit() {
  const r = wrap.getBoundingClientRect();
  // Smart DPR cap for 60 FPS across weak PCs, HiDPI laptops & Mobile WebViews (<= 1.5 PC / <= 1.25 Mobile / 1.0 Low-FX)
  const isMobCap = (typeof G !== 'undefined' && G?.controlMode === 'mobile') || (window.innerWidth <= 960);
  const maxDpr = (typeof G !== 'undefined' && G?.reduceFx) ? 1.0 : (isMobCap ? 1.25 : 1.5);
  const d = Math.min(maxDpr, window.devicePixelRatio || 1);
  VW = r.width; VH = r.height;
  cv.width = Math.max(1, Math.round(VW * d));
  cv.height = Math.max(1, Math.round(VH * d));
  ctx.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener('resize', fit);

const ui = {
  sb: [0, 1, 2, 3, 4, 5, 6].map((i) => document.querySelector(`#R [data-k=s${i}]`)),
  pcSb: [0, 1, 2, 3, 4, 5, 6].map((i) => document.querySelector(`#pcHotbar [data-k=s${i}]`)),
  upb: document.querySelector('#L [data-k=u]'),
  pcUpb: document.querySelector('#pcHotbar [data-k=u]'),
  medb: document.querySelector('#L [data-k=m]'),
  mountb: document.querySelector('#L [data-k=mount]'),
  pcMountb: document.querySelector('#pcHotbar [data-k=mount]'),
  potb: document.querySelector('#L [data-k=p]'),
  pcPotb: document.querySelector('#pcHotbar [data-k=p]'),
  muteb: document.querySelector('[data-k=mute]'),
  compb: document.querySelector('[data-k=comp]'),
  profBtn: document.getElementById('profBtn'),
  ctrlModeBtn: document.getElementById('ctrlModeBtn'),
};

const OVERWORLD_FLY_COLLIDERS = [...CHASM_RECTS, ...BRIDGE_RAILS, ...CITY_WALLS, ...BUILDINGS];
const OVERWORLD_COLLIDERS = [...OVERWORLD_FLY_COLLIDERS, ...WATER_RECTS];
const _rawOverworld = generateOverworldProps();
// Filter dry-land groundDetails through canPlaceProp so 0 tufts/details overlap building roofs!
const solidProps = _rawOverworld.solidProps;
const groundDetails = _rawOverworld.groundDetails.filter((d) => {
  if (!d || d.onWater || d.sprite === 'prop_boat_pier' || d.sprite === 'prop_reeds' || d.sprite === 'prop_waterfall') return true;
  return canPlaceProp(`region_${d.regionId ?? 0}`, d.x, d.y, 12, 'wild_nature', {
    regionId: d.regionId ?? 0,
    ignoreRoads: true,
    buildingSidePadPx: 14,
    buildingFrontDoorPadPx: 18,
    minNpcDist: 42,
  }).ok;
});

// Build deterministic Paradise scenery BEFORE applying BUILDING/NPC overrides so every prop ID stays 100% stable!
const _paradiseSceneryRef = getWorldParadiseScenery();
syncCustomItemsFromOverrides();
// Apply hard-locked MAP_LAYOUT_OVERRIDES (+ localhost draft if on localhost) to BUILDINGS, NPCS, ARENA, VEINS, BRIDGES, PROPS & DETAILS!
const _ttRect = REGIONS[0].cityRect;
const _isInTT = (o) => {
  const cx = o.w ? o.x + o.w * 0.5 : o.x;
  const cy = o.h ? o.y + o.h * 0.5 : o.y;
  return cx >= _ttRect.x && cx <= _ttRect.x + _ttRect.w && cy >= _ttRect.y && cy <= _ttRect.y + _ttRect.h;
};
applyLayoutOverridesToItems('thien_thanh', BUILDINGS.filter(_isInTT), 'BUILDING');
applyLayoutOverridesToItems('region_0', BUILDINGS.filter((b) => !_isInTT(b) && (b.regionId ?? 0) === 0), 'BUILDING');
const _overworldNpcs = getAllOverworldNpcs();
applyLayoutOverridesToItems('thien_thanh', _overworldNpcs.filter(_isInTT), 'NPC');
applyLayoutOverridesToItems('region_0', _overworldNpcs.filter((n) => !_isInTT(n) && (n.regionId ?? 0) === 0), 'NPC');
applyLayoutOverridesToItems('thien_thanh', [ARENA_STAGE], 'ARENA');
const _cityVeins = REGIONS.map((r) => {
  if (r.cityVein && !r.cityVein.id) {
    r.cityVein.id = `vein_city_${r.id}`;
    r.cityVein._editorType = 'VEIN';
    r.cityVein.sprite = r.id === 0 ? 'tt_spirit_vein_fountain' : 'vein_city';
  }
  return r.cityVein;
}).filter(Boolean);
applyLayoutOverridesToItems('thien_thanh', _cityVeins.slice(0, 1), 'VEIN');
if (Array.isArray(RIVER_BRIDGES)) {
  RIVER_BRIDGES.forEach((br, idx) => {
    if (br && !br.id) { br.id = `bridge_r${br.regionId ?? 0}_${idx}`; br._editorType = 'BRIDGE'; }
  });
  applyLayoutOverridesToItems('region_0', RIVER_BRIDGES.filter((b) => (b.regionId ?? 0) === 0), 'BRIDGE');
}
applyLayoutOverridesToItems('region_0', solidProps.filter((p) => (p.regionId ?? 0) === 0), 'PROP');
applyLayoutOverridesToItems('region_0', groundDetails.filter((d) => (d.regionId ?? 0) === 0), 'DECORATION');

const MIN_ZOOM = 0.1;  // 10x Zoom Out!
const MAX_ZOOM = 3.0;  // 3x Zoom In!

const G = {
  ov, menu, ui,
  soulIdx: 0, sp: SOULS[0],
  gender: 'male',
  appearanceIdx: -1, // -1 = use Class x Gender sprite; >=0 = custom Inn wardrobe skin
  appearance: null,
  P: null,
  E: [], B: installGuardedProjectileArray([]), FX: installGuardedVfxArray([]), H: [],
  groundRings: [],
  wildVeins: [],
  unlockedCities: [0],
  props: solidProps,
  overworldLandingBlockers: OVERWORLD_FLY_COLLIDERS,
  groundDetails,
  companions: [],
  compTNUnlocked: false, compHDUnlocked: false, compMode: 'follow',
  cam: { x: 0, y: 0, cx: 300, cy: 390, zoom: 1.0, targetZoom: 1.0 },
  shake: 0,
  qi: 0, qs: 0, pr: 0, done: 0,
  spared: 0, hdDead: 0, hdn: 0, hdt: 0,
  wanted: 0, wasSafe: true, zn: 'Thiên Thành',
  sideActive: [], sideDone: [], dungeonsCleared: {}, hiddenDungeonsCleared: {}, thunderPillarsLit: [], portalStates: {}, inCelestialRealm: false, inHomestead: false, inSect: false, retinue: [], lowerWorldCache: null,
  dungeon: null, overworldCache: null,
  tribulation: createTribulationState(),
  worldClock: createWorldClockState(),
  stall: createStallState(),
  arena: createArenaState(),
  D: null, pause: 0, networkFrozen: false, networkFreezeReason: null, msg: '', mt: 0,
  spw: 0, bt: 0, vt: 0, stepDustTimer: 0, mountAnim: createMountAnimState(), input: null,
  user: null,
  controlMode: 'pc',
  mouseWorld: { x: 460, y: 460, valid: false },
  aimState: { active: false, skillIdx: -1, angle: 0, targetX: 0, targetY: 0, cancelled: false },
};

function detectDefaultControlMode() {
  try {
    const saved = localStorage.getItem('dtdl_ctrl_mode');
    if (saved === 'pc' || saved === 'mobile') return saved;
  } catch { /* ignore */ }
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0 && window.innerWidth < 960);
  return isTouch ? 'mobile' : 'pc';
}

function applyControlMode(mode) {
  G.controlMode = mode === 'mobile' ? 'mobile' : 'pc';
  document.body.classList.toggle('mode-pc', G.controlMode === 'pc');
  document.body.classList.toggle('mode-mobile', G.controlMode === 'mobile');
  syncMobileViewportClass();
  if (ui.ctrlModeBtn) ui.ctrlModeBtn.textContent = G.controlMode === 'pc' ? '🖥 PC' : '📱 Mobile';

  // Live DOM reparenting (zero duplicate IDs)
  const uiRoot = document.getElementById('ui');
  const drawer = document.getElementById('mobileMoreDrawer');
  const drawerModules = document.getElementById('mobileDrawerModules');
  const haggleAnchor = document.getElementById('hagglePopup');
  const modNodes = [
    document.getElementById('companionCmdBar'),
    document.getElementById('quickUseBar'),
    document.getElementById('zoomTools'),
  ].filter(Boolean);

  if (G.controlMode === 'mobile') {
    if (drawerModules) {
      modNodes.forEach((n) => drawerModules.appendChild(n));
    }
    try { screen.orientation?.lock?.('landscape').catch?.(() => {}); } catch { /* ignore */ }
  } else {
    if (drawer) drawer.hidden = true;
    document.body.classList.remove('mobile-chat-open');
    if (uiRoot) {
      modNodes.forEach((n) => {
        if (haggleAnchor && haggleAnchor.parentNode === uiRoot) uiRoot.insertBefore(n, haggleAnchor);
        else uiRoot.appendChild(n);
      });
    }
  }

  if (G.P) syncSkillButtons(G);
  try { localStorage.setItem('dtdl_ctrl_mode', G.controlMode); } catch { /* ignore */ }
}

G.toggleControlMode = () => {
  applyControlMode(G.controlMode === 'pc' ? 'mobile' : 'pc');
  G.say(`Đã chuyển sang chế độ điều khiển: ${G.controlMode === 'pc' ? 'Máy Tính (PC — WASD + Chuột)' : 'Điện Thoại (Mobile — Joystick + Kéo chiêu)'}`, 3);
};

initUIManager(G);
G.openBag = (tab = 'bag') => openBag(G, tab);
G.openProfile = () => openProfile(G);
G.openMounts = () => openMountsUI(G);
G.openBreakthrough = () => openBreakthroughHub(G);
G.openMartialArts = () => openMartialArtsModal(G);
G.openWorldMap = (tab = null) => openWorldMapModal(G, tab);
G.openDungeons100 = (filter = 'open') => openDungeon100Lobby(G, filter);
G.openDungeon100RewardModal = (settlement, dungeonDef) => openDungeon100RewardModal(G, settlement, dungeonDef);
G.openSettings = () => openSettingsUI(G);
G.broadcastAppearanceUpdate = () => broadcastAppearanceUpdate(G);
G.showModal = (title, html, opts = {}) => openLegacyModal(G, title, html, opts);
G.closeAllPages = () => closeAllPages(G);
G.openPersonalHub = (tab = 'bag') => openPersonalHub(G, tab);
G.openForge = (id = null) => { recordDailyActivity(G, 'forge', 1); return openForgeUI(G, id); };
G.openForging = (id = null) => G.openForge(id);
G.openAlchemy = () => { recordDailyActivity(G, 'alchemy', 1); return openAlchemyUI(G); };
G.openTradeHub = (tab = 'shop') => { recordDailyActivity(G, 'trade_visit', 1); return openTradeHub(G, tab); };
G.openStall = () => G.openTradeHub('stall');
G.openCommissions = () => G.openTradeHub('commissions');
G.openAuction = () => G.openTradeHub('auction');
G.openMarket = (tab = 'market') => G.openTradeHub(tab === 'direct' ? 'market' : (tab || 'market'));
G.openArena = () => { recordDailyActivity(G, 'arena', 1); return openArenaModal(G); };
G.openMailbox = () => openSystemMailboxModal(G);
G.openCheckin = () => openDailyCheckinAndGiftcodeModal(G);
G.openLeaderboard = (board = 'power') => openGlobalLeaderboardModal(G, board);
G.openBountyBoard = () => openBountyBoardModal(G);
G.openBlackMarket = () => openBlackMarketModal(G);
G.openPrison = () => openPrisonModal(G);
G.toggleRedPk = () => toggleRedPkModeWithConfirm(G);
G.openHomestead = () => { recordDailyActivity(G, 'homestead_visit', 1); return (G.inHomestead ? openHomesteadManageModal(G) : (G.P?.homestead?.landTier ? enterHomestead(G) : openHomesteadManageModal(G))); };
G.startFishing = () => startFishingMiniGame(G);
G.openRodShop = () => openRodShopUI(G);
G.triggerQuickSlot = (i) => triggerQuickSlot(G, i);
G.openSect = () => { recordDailyActivity(G, 'sect_visit', 1); return openSectModal(G); };
G.openFamily = () => openFamilyModal(G);
G.openQuestLog = (tab = 'bounty') => openQuestLogModal(G, tab);
G.recordDailyActivity = (act, n = 1) => recordDailyActivity(G, act, n);
G.recordBountyMaterial = (matId, qty = 1) => recordBountyMaterialCollected(G, matId, qty);
G.ensureDailyAndBountyState = (nowMs = null) => ensureDailyAndBountyState(G, nowMs);
G.addMaterial = (kind, qty = 1) => addItemToBag(G.P, makeMaterial(kind, qty));
G.forceReturnToLogin = async () => {
  leaveServerDungeonRoom();
  hideDungeonHudBar();
  await requestLeaveDungeon100Portal(G).catch(() => {});
  stopRealtimeMultiplayer();
  clearAndHidePartyChat(G);
  G.partyId = null;
  G.partyMembers = [];
  G.partyLeaderId = null;
  resetSmartSaveState();
  resetSessionGuardState({ clearSession: true });
  resetPublicChatSession();
  resetDungeonBannerSession();
  privateChatService.reset('');
  await authService.logout().catch(() => {});
  G.user = null;
  G.loadedAccountId = null;
  G.P = null;
  hideRealtimeStatusBadge();
  G.pause = 0;
  G.networkFrozen = false;
  G.networkFreezeReason = null;
  G.gamePausedForSessionKick = false;
  G.sessionGuardLocked = false;
  if (typeof window !== 'undefined') window.__DTDL_SESSION_KICKED__ = false;
  resetPublicChatSession();
  resetDungeonBannerSession();
  G.D = null;
  closeAllPages(G);
  showAuthScreen('login');
};
G.logoutAccount = async () => {
  stopRealtimeMultiplayer();
  clearAndHidePartyChat(G);
  G.partyId = null;
  G.partyMembers = [];
  G.partyLeaderId = null;
  if (G.P && G.user && !G.user.isGuest && !G.networkFrozen) {
    await saveNowMilestone(G, 'logout').catch(() => {});
  }
  await G.forceReturnToLogin();
};

function setTargetZoom(z, opts = {}) {
  const safeZ = Number.isFinite(Number(z)) ? Number(z) : 1.0;
  G.cam.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, safeZ));
  if (zoomLbl) {
    zoomLbl.textContent = G.cam.targetZoom < 0.25 ? `${G.cam.targetZoom.toFixed(2)}×` : `${G.cam.targetZoom.toFixed(1)}×`;
  }
  if (!opts.skipSave && G.P && !G.networkFrozen) {
    G.scheduleDebouncedSave?.('camera_zoom', 1500);
  }
}

G.say = (t, s = 3.5) => { G.msg = t; G.mt = s; };
G.recalc = () => { if (G.P) recalcStats(G.P); };
G.gainXP = (x, opts = null) => {
  const P = G.P;
  if (!P) return 0;
  const raw = Number(x);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const st = getDetailedStats(P);
  const mult = (opts && opts.raw)
    ? 1.0
    : Math.max(0.5, Number(st.xpGainMult || 1.0) * (1 + (Number(st.spiritSense) || 0) * 0.001));
  const delta = raw * mult;
  const need = xpNeed(P.lv || 1, P);
  if (isBottleneckLevel(P.lv || 1)) {
    const prev = Number(P.xp) || 0;
    const capped = Math.min(need, prev + delta);
    P.xp = capped;
    if (capped >= need && (!G._lastBottleneckHintAt || Date.now() - G._lastBottleneckHintAt > 12000)) {
      G._lastBottleneckHintAt = Date.now();
      G.say?.(`⚡ Đã đầy Tu Vi Bình Cảnh Tầng 7 (${realmLabel(P.lv)})! Hãy ra ngoài thành bấm Đột Phá / Độ Thiên Kiếp để tiến giai!`, 4.2);
    }
    return Math.max(0, capped - prev);
  }
  P.xp = (Number(P.xp) || 0) + delta;
  return delta;
};

export function showInnateTalentAwakeningCard(GRef = G) {
  const P = GRef?.P;
  if (!P) return false;
  const resolved = resolvePlayerInnateTalent(P);
  const { physique, physiqueTier, spiritRoot, rootElement, rootGrade, dantianStage } = resolved;
  const isRare = physique.category === 'rare';
  const tierColor = physiqueTier.color || '#d4a64a';
  const prosArr = Array.isArray(physique.pros) ? physique.pros : (physique.pros ? [physique.pros] : []);
  const consArr = Array.isArray(physique.cons) ? physique.cons : (physique.cons ? [physique.cons] : []);
  const prosHtml = prosArr.map((t) => `<li style="color:#146630">✦ ${t}</li>`).join('');
  const consHtml = consArr.map((t) => `<li style="color:#a31616">⚠ ${t}</li>`).join('');

  openPage(GRef, {
    id: 'innate_talent_awakening',
    icon: isRare ? '🌟' : '🧬',
    title: isRare ? 'Thức Tỉnh Tiên Thiên Kỳ Tài!' : 'Giám Định Thiên Phú Tiên Thiên',
    mobileTitle: 'Thiên Phú Tiên Thiên',
    subtitle: `${P.name || 'Tu Sĩ'} · ${realmLabel(P.lv || 1)} · Khóa Vĩnh Viễn Trên Máy Chủ`,
    theme: 'ink',
    bodyHtml: `
      <div style="max-width:760px;margin:0 auto;display:flex;flex-direction:column;gap:10px">
        <section class="ui-panel" style="border:2px solid ${tierColor};background:${isRare ? 'linear-gradient(135deg,#fffbeb,#fef3c7)' : '#fffdf6'}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <div>
              <div style="font-size:11px;font-weight:800;letter-spacing:.06em;color:${tierColor};text-transform:uppercase">${physiqueTier.label} · ${isRare ? 'HIẾM (10%)' : 'PHỔ THÔNG (90%)'}</div>
              <div style="font-size:20px;font-weight:900;color:#2b1d11;margin-top:2px" id="awakeningPhysiqueName">${physique.name}</div>
            </div>
            <span style="padding:4px 10px;border-radius:999px;background:${tierColor};color:#fff;font-size:11.5px;font-weight:800">${physique.probabilityPct}%</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">
            <div style="background:rgba(20,102,48,0.07);border:1px solid rgba(20,102,48,0.25);border-radius:6px;padding:7px 9px">
              <div style="font-size:11px;font-weight:800;color:#146630;margin-bottom:3px">ƯU ĐIỂM THỂ CHẤT</div>
              <ul style="margin:0;padding-left:14px;font-size:11.5px;line-height:1.45">${prosHtml}</ul>
            </div>
            <div style="background:rgba(163,22,22,0.06);border:1px solid rgba(163,22,22,0.22);border-radius:6px;padding:7px 9px">
              <div style="font-size:11px;font-weight:800;color:#a31616;margin-bottom:3px">NHƯỢC ĐIỂM / ĐÁNH ĐỔI</div>
              <ul style="margin:0;padding-left:14px;font-size:11.5px;line-height:1.45">${consHtml}</ul>
            </div>
          </div>
        </section>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <section class="ui-panel" style="border-left:4px solid ${rootElement.color}">
            <div style="font-size:11px;font-weight:800;color:#6e4e2e;text-transform:uppercase">Linh Căn Tiên Thiên (Độc Lập Thể Chất)</div>
            <div style="font-size:15px;font-weight:900;color:${rootElement.color};margin-top:3px" id="awakeningRootName">${rootElement.icon} ${rootElement.label} · ${rootGrade.label}</div>
            <div style="font-size:12px;color:#3d240f;margin-top:4px">• Tốc độ hấp thu Tu Vi: <b>×${Number(rootGrade.xpMult || 1).toFixed(2)}</b></div>
            <div style="font-size:12px;color:#3d240f">• Cộng hưởng chiêu cùng hệ: <b>+${rootGrade.resonancePct}%</b></div>
          </section>
          <section class="ui-panel" style="border-left:4px solid ${dantianStage.color}">
            <div style="font-size:11px;font-weight:800;color:#6e4e2e;text-transform:uppercase">Đan Điền Khởi Nguyên</div>
            <div style="font-size:15px;font-weight:900;color:${dantianStage.color};margin-top:3px" id="awakeningDantianName">🌀 ${dantianStage.name}</div>
            <div style="font-size:12px;color:#3d240f;margin-top:4px">${dantianStage.desc}</div>
            <div style="font-size:11.5px;color:#524331;margin-top:3px">Tự tiến hóa theo 16 Đại Cảnh Giới (6 tầng Đan Điền).</div>
          </section>
        </div>
      </div>
    `,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-gold" id="awakeningStartBtn" data-page-close="1">✨ Khắc Ghi Đạo Quả — Bắt Đầu Tu Tiên</button>`,
    mobileFooterHtml: `<button type="button" class="ui-btn ui-btn-gold" id="awakeningStartBtn" data-page-close="1">✨ Bắt Đầu Tu Tiên</button>`,
  });
  return true;
}

async function ensurePlayerInnateTalent(GRef = G, { showAwakeningCard = false } = {}) {
  const P = GRef?.P;
  if (!P) return null;
  if (P.innateTalent && P.innateTalent.physiqueId && (P.innateTalent.spiritRootElement || P.innateTalent.spirit_root_element)) {
    recalcStats(P, GRef.sp);
    if (showAwakeningCard) showInnateTalentAwakeningCard(GRef);
    return P.innateTalent;
  }
  const isLoggedIn = Boolean(GRef.user && !GRef.user.isGuest && GRef.user.id && GRef.user.id !== 'guest_offline');
  if (!isLoggedIn) {
    // Offline/test-only local roll (NEVER used for logged-in accounts!)
    P.innateTalent = rollInnateTalentLocal();
    P.innateTalentPendingSync = false;
    recalcStats(P, GRef.sp);
    if (showAwakeningCard) showInnateTalentAwakeningCard(GRef);
    return P.innateTalent;
  }
  if (GRef._innateTalentSyncing) return null;
  GRef._innateTalentSyncing = true;
  const charUid = P.characterUid || generateCharacterUid(P.slotIndex || 0);
  P.characterUid = charUid;
  try {
    let lastRes = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      lastRes = await rollOrGetInnateTalentCloud(charUid);
      if (lastRes && lastRes.ok && lastRes.talent) {
        if (GRef.P && GRef.P.characterUid === charUid) {
          GRef.P.innateTalent = lastRes.talent;
          GRef.P.innateTalentPendingSync = false;
          recalcStats(GRef.P, GRef.sp);
          saveNowMilestone(GRef, 'innate_talent_locked', { force: true });
          if (showAwakeningCard || lastRes.created) {
            showInnateTalentAwakeningCard(GRef);
          }
        }
        return lastRes.talent;
      }
      if (!lastRes?.isTransient) break;
      await new Promise((r) => setTimeout(r, 650));
    }
    // Lock #4: NEVER fabricate a local physique for a logged-in account on network hiccup — mark pending for auto-retry!
    if (GRef.P && GRef.P.characterUid === charUid) {
      GRef.P.innateTalentPendingSync = true;
      GRef.P._innateTalentRetryAt = Date.now() + 8000;
    }
    return null;
  } finally {
    GRef._innateTalentSyncing = false;
  }
}

G.showInnateTalentAwakeningCard = () => showInnateTalentAwakeningCard(G);
G.ensurePlayerInnateTalent = (opts) => ensurePlayerInnateTalent(G, opts);
G.startDialog = (l, cb) => { G.D = { l, i: 0, cb }; };
G.advanceDialog = () => {
  if (!G.D) return;
  if (++G.D.i >= G.D.l.length) {
    const cb = G.D.cb; G.D = null;
    if (cb) cb();
  }
};
G.checkQuestProgress = (t) => checkQuestProgress(G, t);
G.openShop = (t) => openShop(G, t);
G.openAppearancePicker = () => openAppearancePicker(G, false);
G.autoSave = () => { saveLocalSmart(G, 'auto'); };
G.saveNowMilestone = (reason = 'milestone', opts = {}) => saveNowMilestone(G, reason, opts);
G.scheduleDebouncedSave = (reason = 'stat_allocate', delayMs = 2000) => scheduleDebouncedSave(G, reason, delayMs);

G.isSafe = () => {
  if (G.inCelestialRealm || G.inHomestead || G.inSect) return true;
  if (G.dungeon || !G.P) return false;
  if (inCity(G.P.x, G.P.y)) return true;
  return BUILDINGS.some((b) => b.safeX && Math.hypot(b.safeX - G.P.x, b.safeY - G.P.y) < b.safeR);
};
G.refreshSkillButtons = () => syncSkillButtons(G);
G.getStreamStats = () => getStreamStats(G);
G.checkUpdate = (manual = true) => checkForGameUpdate(G, { manual });
G.checkOtaUpdate = (manual = true) => checkAndApplyOtaUpdate(G, { manual });
G.setUiScale = (scale) => applyUiScale(scale);
G.getUiScale = () => getUiScale();
G.toggleFullscreen = () => toggleAppFullscreen();
G.getOtaStatus = () => getOtaStatus();
G.installMobileApp = () => promptInstallMobileApp(G);
G.getAppVersionInfo = () => getAppVersionInfo();
G.getCloudStatus = () => getCloudStatus();
G.enterCelestialRealm = () => enterCelestialRealm(G);
G.exitCelestialRealm = (toCity = false) => exitCelestialRealm(G, toCity);

G.broadcastSystem = (text) => {
  if (!text) return;
  Promise.resolve(chatService.postMessage({ channel: 'system', senderId: 'system', sender: 'Thiên Đạo', text }))
    .then(() => { if (typeof G.refreshChat === 'function') G.refreshChat(); })
    .catch(() => {});
};

G.syncCompanions = () => {
  G.companions = [];
  if (!G.P) { G.retinue = []; return; }
  if (G.compTNUnlocked) G.companions.push(createCompanion('tn', G.P.x - 40, G.P.y + 24));
  if (G.compHDUnlocked && G.spared) G.companions.push(createCompanion('hd', G.P.x + 40, G.P.y + 24));
  const retinue = syncActiveTrainRetinue(G);
  for (let i = 0; i < retinue.length; i++) {
    const f = retinue[i];
    f.x = G.P.x + (i % 2 === 0 ? -55 : 55);
    f.y = G.P.y + 42 + Math.floor(i / 2) * 26;
  }
};

G.shoot = (x, y, a, v, d, own, c, r = 6, lv = 1, slow = 0, extra = {}) => {
  const safeDmg = Number.isFinite(Number(d)) ? Math.max(1, Math.round(Number(d))) : 1;
  const safeLv = Number.isFinite(Number(lv)) ? Math.max(1, Math.round(Number(lv))) : 1;
  G.B.push({ x, y, originX: x, originY: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d: safeDmg, own, c, r, lv: safeLv, slow, life: 1.5, ...extra });
};

G.onEnemyKilled = (e) => {
  if (!e || e.dead) return;
  e.dead = 1;
  G.gainXP(e.xp || 20);
  sharePartyKillReward(G, e.xp || 20, e.t);
  // ANTI-DOUBLE-DROP LOCK: Inside ANY Dungeon, ALL Spirit Stones & item drops come STRICTLY
  // from Server PostgreSQL (`rpc_dungeon_apply_action` & `rpc_dungeon_claim_chest`) — ZERO Client double-drop!
  const isInDungeon = Boolean(G.dungeon);
  if (!isInDungeon) {
    let haPhamDrop = 0;
    if (e.boss) {
      haPhamDrop = rollWorldBossLinhThachHaPham(e.lv || 15);
    } else if (e.elite) {
      const eTier = Math.max(1, Math.min(5, Math.ceil((e.lv || 1) / 22)));
      haPhamDrop = rollEliteLinhThachHaPham(eTier);
    } else {
      // STRICT MOB LAW: 30% -> EXACTLY 1 Linh Thạch Hạ Phẩm (70% -> 0, NEVER >= 2!)
      haPhamDrop = rollMobLinhThachHaPhamDrop();
    }
    if (haPhamDrop > 0) {
      addCanonicalGold(G.P, haPhamDrop, e.boss ? 'world_boss_kill' : e.elite ? 'elite_kill' : 'enemy_kill_ha_pham');
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 't', x: e.x, y: e.y - 34, txt: `+${formatSpiritStones(haPhamDrop, { short: true })}`, c: '#ffd54f', life: 0.9, m: 0.9 });
      }
    }
    maybeDropLoot(G, e);
    onOverworldMonsterKilledForKarma(G, e);
    const actLabel = e.boss ? 'Hạ Boss' : 'Đánh Quái';
    // Normal mobs strictly obey the 20% low-grade gate in maybeDropLoot; high-tier discoveries only from Boss/Elite!
    if (e.boss || e.elite) {
      rollDivineManualDrop(G, actLabel);
      grantRandomWorldManualDrop(G, actLabel, e.boss ? 0.55 : 0.28);
      rollPillRecipeDrop(G, actLabel);
      rollDivineFurnaceDiscovery(G, actLabel);
    }
  }
  notifyHiddenQuestEnemyKilled(G, e);
  recordBountyEnemyKill(G, e);

  if (e.t === 'wolf' && (e.elite || Math.random() < 0.75)) {
    G.groundRings.push(spawnSpiritRingDrop(e.x, e.y, e.age || 30, e.nm));
  }
  if (e.t === 'wolf') {
    checkQuestProgress(G, 'wolf');
    if (e.btype) checkQuestProgress(G, e.btype);
    if ((e.age || 0) >= 100) checkQuestProgress(G, 'beast_100');
    if ((e.age || 0) >= 1000) checkQuestProgress(G, 'beast_1000');
    if ((e.age || 0) >= 10000) checkQuestProgress(G, 'beast_10000');
  }
  if (e.boss && !e.bossId) checkQuestProgress(G, 'boss');
  if (e.bossId === 'boss_como') {
    checkQuestProgress(G, 'boss_como');
    G.dungeonsCleared.tomb = true;
    G.groundRings.push(spawnSpiritRingDrop(e.x, e.y, 15000, 'Cổ Mộ Thú Vương'));
    G.say('Cổ Mộ Thú Vương ngã xuống! Rơi ra Hồn Hoàn 15.000 năm!', 5.5);
  }
  if (e.bossId === 'hall_guard') checkQuestProgress(G, 'hall_guard');
  if (e.bossId === 'boss_huyen_minh') {
    checkQuestProgress(G, 'boss_huyen_minh');
    G.dungeonsCleared.hall = true;
    G.say('HUYỀN MINH TỬ ĐÃ BẠI! Hãy rời Bí Cảnh về Thiên Thành báo tin!', 6);
  }
  if (e.hiddenDungeonId) {
    if (!G.hiddenDungeonsCleared) G.hiddenDungeonsCleared = {};
    G.hiddenDungeonsCleared[e.hiddenDungeonId] = true;
    G.addMaterial('enhance_stone', 4);
    G.addMaterial('protect_charm', 1);
    G.groundRings.push(spawnSpiritRingDrop(e.x, e.y, e.age || 20000, e.nm));
    G.say(`👑 Đã hạ gục Boss Phó Bản Ẩn ${e.nm}! Nhận +4 Đá Cường Hóa, +1 Bùa Bảo Hộ & Hồn Hoàn quý!`, 6);
    G.autoSave();
  }
  if (e.t === 'rival') checkQuestProgress(G, 'rival');
  if (e.inSat) checkQuestProgress(G, 'sat_kill');
};

G.clearCrimeAndAggro = () => {
  G.wanted = 0;
  G.B = [];
  const lists = [G.E, G.overworldCache?.E, G.lowerWorldCache?.E];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      if (!e || e.dead) continue;
      if (e.t === 'guard') {
        if (typeof e.homeX === 'number' && typeof e.homeY === 'number') {
          e.x = e.homeX;
          e.y = e.homeY;
        }
        e.aggro = false;
        e.moving = false;
        e.cm = Math.max(e.cm || 0, 0.8);
      } else if (e.t === 'npc') {
        const hx = typeof e.homeX === 'number' ? e.homeX : e.x;
        const hy = typeof e.homeY === 'number' ? e.homeY : e.y;
        if (inCity(e.x, e.y) || inCity(hx, hy)) {
          e.hostile = 0;
          e.aggro = false;
        }
      }
    }
  }
};

G.hurtEnemy = (e, rawDmg, fromComp = false, isCrit = false, damageType = null) => {
  // 100% spatial isolation & HARD ANTI-ZOMBIE SPECTATOR LOCK:
  if (!e || e.dead || G.inHomestead || G.inSect) return 0;
  if (G.dungeon?.ghostMode || G.P?.isSpectating || (G.dungeon?.isDungeon100 && (G.P?.hp || 0) <= 0)) return 0;
  // Self-heal any corrupted monster HP immediately so no mob can ever become NaN-immortal
  if (!Number.isFinite(e.mhp) || e.mhp <= 0) {
    e.mhp = Number.isFinite(e.maxHp) && e.maxHp > 0 ? Math.round(e.maxHp) : 100;
  }
  if (!Number.isFinite(e.hp)) {
    e.hp = 0;
    if (!e.dead) G.onEnemyKilled(e);
    return 1;
  }
  const adaptive = (!fromComp && G.P) ? resolveAdaptiveDamageChannel(G.P) : null;
  const resolvedDmgType = damageType === 'true' ? 'true' : (damageType || adaptive?.damageType || 'physical');
  const atkLv = fromComp ? Math.max(1, (G.P?.lv || 1) - 1) : (G.P?.lv || 1);
  const pDet = (!fromComp && G.P) ? getDetailedStats(G.P) : null;
  const penVal = resolvedDmgType === 'magic' ? (pDet?.magicPen || 0) : (pDet?.armorPen || 0);
  const eDeb = getEnemyDebuffModifiers(e);
  const vulnMult = 1 + (eDeb.vulnerablePct || 0);
  const mit = mitigate(rawDmg * vulnMult, atkLv, e, penVal, resolvedDmgType);
  // Regular non-boss PvE mobs must NOT swallow basic attacks down to 1 HP via guard regeneration!
  const isRegularPveMob = Boolean(!e.boss && !e.elite && !e.arenaOpponent && !e.isPlayer);
  const afterGuard = isRegularPveMob ? Math.max(Math.round(mit * 0.85), absorbGuard(e, mit)) : absorbGuard(e, mit);
  const d = Number.isFinite(afterGuard) ? Math.max(1, Math.round(afterGuard)) : 1;
  // Credit 25% of Support Vulnerability / Buff-Amplified damage directly to Support's contributionScore!
  if (eDeb.vulnerablePct > 0 && eDeb.vulnSourceId) {
    const extraDmg = Math.round(d * (eDeb.vulnerablePct / (1 + eDeb.vulnerablePct)));
    if (extraDmg > 0) recordSupportContribution(G, eDeb.vulnSourceId, Math.max(1, Math.round(extraDmg * 0.25)), 'buff_assist', eDeb.vulnSourceName);
  }
  const pMods = getActiveBuffModifiers(G.P);
  if (!fromComp && pMods.atkPct > 0 && pMods.primaryBuffSourceId) {
    const extraBuffDmg = Math.round(d * (pMods.atkPct / (1 + pMods.atkPct)));
    if (extraBuffDmg > 0) recordSupportContribution(G, pMods.primaryBuffSourceId, Math.max(1, Math.round(extraBuffDmg * 0.25)), 'buff_assist', pMods.primaryBuffSourceName);
  }
  // Apply real LifeSteal & ManaSteal on BOTH Physical & Magic channels (normal + crit!)
  if (!fromComp && d > 0 && G.P) {
    G.P._combatWearTicks = (G.P._combatWearTicks || 0) + 1;
    if (G.P._combatWearTicks >= 22) {
      G.P._combatWearTicks = 0;
      const wearRes = damageEquippedDurability(G.P, 1);
      if (wearRes?.crossedLow && wearRes.lowItems?.length) {
        G.say(`⚠️ Trang bị [${wearRes.lowItems[0].n}] xuống dưới 20 độ bền (-30% chỉ số)! Hãy đến Lò Rèn để sửa chữa.`, 4.2);
      }
    }
    applyDamageLeech(G, G.P, d);
  }
  // HARD ARCHITECTURAL LAW: Server-Authoritative Dungeon & World Shared Entities NEVER deduct fake local HP!
  if (e.isServerAuthoritative && e.serverEntityId) {
    queueServerDungeonHit(G, e, { damage: d, damageType: resolvedDmgType, isCrit });
    return d;
  }
  if (e.worldSharedId) {
    applyWorldSharedEntityHit(G, e, d, { damageType: resolvedDmgType, isCrit }).catch(() => {});
    return d;
  }
  const nextHp = e.hp - d;
  e.hp = Number.isFinite(nextHp) ? Math.max(0, nextHp) : 0;
  e.hit = 0.14;
  if (G.dungeon && G.dungeon.isDungeon100 && !fromComp) {
    recordDungeonContribution(G, { userId: G.user?.id || 'local_self', playerName: G.P?.name, damageDealt: d, isKillShot: e.hp <= 0 && !!e.isFinalBoss });
  }
  audio.playHit();
  if (e.t === 'npc') e.hostile = 1;
  if (!G.dungeon && !G.inHomestead && !G.inSect && !G.inCelestialRealm && !e.arenaOpponent && (e.t === 'npc' || e.t === 'guard') && inCity(e.x, e.y)) {
    G.wanted = 20;
    G.say('Cấm động thủ trong Thành! Lính canh đang truy bắt bạn!', 4);
  }
  // Distinct floating damage colors: Physical (warm orange / vivid amber-orange crit), Magic (bright violet-blue / neon magenta crit)
  const dmgColor = resolvedDmgType === 'true'
    ? '#ffffff'
    : resolvedDmgType === 'magic'
      ? (isCrit ? '#f472b6' : '#a78bfa')
      : (isCrit ? '#ff6d00' : '#ffb74d');
  const dmgTxt = isCrit
    ? (resolvedDmgType === 'magic' ? `✨${d}!` : `💥${d}!`)
    : `${d}`;
  G.FX.push({ k: 't', x: e.x, y: e.y - 20, txt: dmgTxt, c: dmgColor, life: isCrit ? 0.95 : 0.72, m: isCrit ? 0.95 : 0.72 });

  if (!Number.isFinite(e.hp) || e.hp <= 0) {
    e.hp = 0;
    if (!e.dead) G.onEnemyKilled(e);
  }
  return d;
};

G.hurtPlayer = (rawDmg, atkLv, ignoreTrib = false, attacker = null) => {
  const { P } = G;
  if (!P) return;
  if (G.dungeon?.ghostMode || P.isSpectating || (G.dungeon?.isDungeon100 && (P.hp || 0) <= 0)) return;
  if (P.inv > 0 && !ignoreTrib) return;
  const st = getDetailedStats(P);
  if (!ignoreTrib) {
    const attackerAcc = Math.max(0, Math.min(35, Number(attacker?.accuracyBonus ?? attacker?.stats?.accuracyBonus ?? ((attacker?.spiritSense || 0) * 0.14)) || 0));
    const effectiveDodge = Math.max(0, (Number(st.dodge) || 0) - attackerAcc);
    if (Math.random() * 100 < effectiveDodge) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 24, txt: 'Né tránh!', c: '#80deea', life: 0.7, m: 0.7 });
      return;
    }
  }
  const atkDeb = attacker ? getEnemyDebuffModifiers(attacker) : { weakenPct: 0 };
  const weakenedRaw = atkDeb.weakenPct > 0 ? Math.max(1, Math.round(rawDmg * (1 - atkDeb.weakenPct))) : rawDmg;
  const mit = mitigate(weakenedRaw, atkLv || P.lv || 1, P);
  let remDmg = Math.max(1, Math.round(mit * (1 - Math.min(0.65, Number(st.dmgReduction) || 0))));
  // Support Damage-Sharing (Gánh 30%-35% sát thương thay đồng đội!)
  const pSupMods = getActiveBuffModifiers(P);
  if (pSupMods.dmgSharePct > 0 && remDmg > 1) {
    const shared = Math.max(1, Math.round(remDmg * pSupMods.dmgSharePct));
    remDmg = Math.max(1, remDmg - shared);
    if (pSupMods.dmgShareSourceRef && pSupMods.dmgShareSourceRef !== P) {
      const supEnt = pSupMods.dmgShareSourceRef;
      const supTake = Math.max(1, Math.round(shared * 0.72));
      supEnt.hp = Math.max(1, (supEnt.hp || 100) - supTake);
    }
    recordSupportContribution(G, pSupMods.dmgShareSourceId, shared, 'shield');
    G.FX.push({ k: 't', x: P.x, y: P.y - 34, txt: `🔗 Gánh -${shared}`, c: '#80cbc4', life: 0.7, m: 0.7 });
  }
  const totalReflectPct = Math.min(0.60, ((P.reflectTimer > 0 && P.reflectPct > 0) ? P.reflectPct : 0) + (Number(st.reflectPct) || 0));
  if (totalReflectPct > 0 && attacker && !attacker.dead && remDmg > 0) {
    const refDmg = Math.max(1, Math.round(remDmg * totalReflectPct));
    G.hurtEnemy(attacker, refDmg, false, false);
    G.FX.push({ k: 't', x: attacker.x, y: attacker.y - 32, txt: `↩ Phản ${refDmg}`, c: '#ffe082', life: 0.75, m: 0.75 });
  }
  if (P.shieldHp > 0 && P.shieldTimer > 0 && remDmg > 0) {
    const abs = Math.min(P.shieldHp, remDmg);
    P.shieldHp = Math.max(0, P.shieldHp - abs);
    remDmg -= abs;
    if (abs > 0 && P.shieldSourceId) {
      recordSupportContribution(G, P.shieldSourceId, abs, 'shield', P.shieldSourceName);
    }
    if (remDmg <= 0) {
      if (!ignoreTrib) P.inv = 0.16;
      audio.playHit();
      G.FX.push({ k: 't', x: P.x, y: P.y - 24, txt: `🛡 Khiên -${abs}`, c: '#ffe082', life: 0.65, m: 0.65 });
      return;
    }
  }
  let d = absorbGuard(P, remDmg);
  if (!Number.isFinite(d)) d = 1;
  // Server-authoritative Dungeon Mobs & Bosses ALWAYS bleed at least >= 1 real HP damage through passive Hộ Thể
  // so combat feedback is unmistakable even when high-level players face lower-level packs!
  if (d <= 0 && attacker?.isServerAuthoritative) {
    d = Math.max(1, Math.round(remDmg * 0.25));
  }
  if (d <= 0) {
    // Fully absorbed by Hộ Thể Linh Khí — show clean shield block text, NEVER "-0"!
    if (!ignoreTrib) P.inv = 0.16;
    audio.playHit();
    G.FX.push({ k: 't', x: P.x, y: P.y - 22, txt: '🛡 Hộ Thể!', c: '#80deea', life: 0.65, m: 0.65 });
    return;
  }
  const facRed = Math.max(0, Math.min(0.4, Number(st?.dmgReduction) || 0));
  if (facRed > 0) d = Math.max(1, Math.round(d * (1 - facRed)));
  if (P.pillBuffs && P.pillBuffs.def && P.pillBuffs.def.pct > 0 && P.pillBuffs.def.t > 0) {
    d = Math.max(1, Math.round(d * (1 - Math.min(0.65, P.pillBuffs.def.pct))));
  }
  d = Number.isFinite(d) ? Math.max(1, Math.round(d)) : 1;
  const nextHp = (Number.isFinite(P.hp) ? P.hp : (P.mhp || 100)) - d;
  if ((P.undyingTimer > 0 || pSupMods.immortal) && nextHp < 1) {
    P.hp = 1;
    G.FX.push({ k: 't', x: P.x, y: P.y - 78, txt: '✦ Bất Tử Hộ Mệnh!', c: '#ffd54f', life: 0.85, m: 0.85 });
  } else {
    P.hp = Number.isFinite(nextHp) ? nextHp : 0;
  }
  if (!ignoreTrib) P.inv = 0.28;
  P.med = false;
  if (P.absorbing) {
    P.absorbing = null;
    G.say('Bị tấn công! Hấp thụ Hồn Hoàn bị gián đoạn!', 3);
  }
  audio.playHit();
  G.FX.push({ k: 't', x: P.x, y: P.y - 22, txt: `-${d}`, c: '#ff5252', life: 0.75, m: 0.75 });
  P._combatWearTicks = (P._combatWearTicks || 0) + 1;
  if (P._combatWearTicks >= 22) {
    P._combatWearTicks = 0;
    const wearRes = damageEquippedDurability(P, 1);
    if (wearRes?.crossedLow && wearRes.lowItems?.length) {
      G.say(`⚠️ Trang bị [${wearRes.lowItems[0].n}] xuống dưới 20 độ bền (-30% chỉ số)! Hãy đến Lò Rèn để sửa chữa.`, 4.2);
    }
  }
  if (P.hp <= 0 && G.arena && G.arena.mode === 'duel') { finishPlayerArenaDuel(G, false); return; }
  if (P.hp <= 0 && G.dungeon && G.dungeon.isDungeon100 && handleDungeon100PlayerDown(G)) return;
  if (P.hp <= 0 && !G.tribulation.active) {
    const wasDungeon = Boolean(G.dungeon);
    if (G.inCelestialRealm) {
      exitCelestialRealm(G, true);
    } else if (G.dungeon) {
      G.exitDungeon(true);
    } else {
      resetOverworldMonstersToHome(G.E);
    }
    G.inHomestead = false;
    G.inSect = false;
    G.clearCrimeAndAggro();
    P.x = 300; P.y = 390;
    P.inv = 2.0; G.B.length = 0;
    grantTeleportGrace(getSelfPlayerId(G), 3000);
    // Stage 1 Open-World Death Penalty (Trúc Cơ Lv.8+ only; Tân Thủ < Lv.8 exempt; gated by feature_flags)
    if (!wasDungeon && getFeatureFlag('open_world_death_penalty', true) && (P.lv || 1) >= OPEN_WORLD_DEATH_MIN_LV) {
      const xpLost = Math.floor((P.xp || 0) * OPEN_WORLD_DEATH_XP_LOSS_PCT);
      P.xp = Math.max(0, (P.xp || 0) - xpLost);
      damageEquippedDurability(P, OPEN_WORLD_DEATH_DURABILITY_LOSS);
      applyHeavyWound(P, HEAVY_WOUND_DURATION_SEC);
      recalcStats(P);
      P.hp = Math.max(1, Math.round((P.mhp || 100) * OPEN_WORLD_DEATH_RESPAWN_HP_PCT));
      P.mp = Math.max(0, Math.round((P.mmp || 50) * OPEN_WORLD_DEATH_RESPAWN_MP_PCT));
      G.say(
        `💀 Gục ngã ngoài Đại Lục! Mất ${xpLost.toLocaleString('vi-VN')} Tu Vi (5%), giảm ${OPEN_WORLD_DEATH_DURABILITY_LOSS} độ bền trang bị & Trọng Thương (-15% Sức Mạnh trong 2 phút — dùng Đan Hồi Huyết, nghỉ Quán Trọ hoặc về Gia Viên để giải ngay).`,
        6.5
      );
      G.autoSave?.();
    } else {
      P.hp = P.mhp; P.mp = P.mmp;
      G.say(
        (P.lv || 1) < OPEN_WORLD_DEATH_MIN_LV
          ? 'Bạn bị đánh bại và hồi sinh tại Thiên Thành (Tân Thủ dưới Trúc Cơ được miễn phạt tử vong).'
          : 'Bạn bị đánh bại và hồi sinh tại Thiên Thành.',
        4
      );
    }
  }
};

G.enterDungeon = (id) => {
  if (G.dungeon) return;
  const esc = checkEscapeBlocked(G, 'vào Bí Cảnh');
  if (esc.blocked) {
    G.say?.(esc.error, 4.0);
    return;
  }
  G.clearCrimeAndAggro();
  resetOverworldMonstersToHome(G.E);
  G.overworldCache = { x: G.P.x, y: G.P.y, E: G.E, B: G.B, rings: G.groundRings };
  G.dungeon = buildDungeon(id, G);
  assets.prefetchDungeonAssets?.();
  G.E = G.dungeon.enemies;
  G.B.length = 0; G.groundRings = [];
  G.pendingNpcInteract = null;
  if (G.P.mounted) G.P.mounted = false;
  G.P.x = G.dungeon.entry.x; G.P.y = G.dungeon.entry.y;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.syncCompanions();
  G.say(`Đã tiến vào Bí Cảnh: ${G.dungeon.name}!`, 4);
  audio.playSkill();
  G.saveNowMilestone('map_transition');
};

G.exitDungeon = (toCity = false, opts = {}) => {
  if (!G.dungeon) return;
  const wasDungeon100 = !!G.dungeon.isDungeon100;
  const dgId = G.dungeon.id;
  const dgName = G.dungeon.name;
  const isTimeoutExit = Boolean(opts && opts.timeout);
  const cleared = !isTimeoutExit && Array.isArray(G.dungeon.enemies) && G.dungeon.enemies.some((e) => e.boss && e.dead);
  const cache = G.overworldCache;
  if (wasDungeon100) {
    leaveServerDungeonRoom();
    hideDungeonHudBar();
    requestLeaveDungeon100Portal(G).catch(() => {});
  } else {
    hideDungeonHudBar();
  }
  G.dungeon = null;
  if (G.P) {
    G.P.isSpectating = false;
    G.P.invulnerableUntilMs = 0;
    if ((G.P.hp || 0) <= 0) G.P.hp = Math.max(1, Math.round(G.P.mhp || 100));
  }
  G.overworldCache = null;
  G.B.length = 0;
  G.pendingNpcInteract = null;
  G.groundRings = cache ? cache.rings : [];
  G.E = cache ? cache.E : [];
  if (toCity || isTimeoutExit) { G.P.x = 300; G.P.y = 390; }
  else if (cache) { G.P.x = cache.x; G.P.y = cache.y; }
  resetOverworldMonstersToHome(G.E);
  G.clearCrimeAndAggro();
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.syncCompanions();
  if (isTimeoutExit) {
    G.say('⏰ Hết thời gian Bí Cảnh — đã tự động truyền tống về Thiên Thành!', 5.5);
  } else if (cleared && dgId) {
    const st = closeAndSchedulePortalRespawn(G, dgId);
    if (st) {
      const mins = Math.max(1, Math.round(st.waitSec / 60));
      G.say(`🏆 Đã vượt [${dgName}]! Cổng Bí Cảnh đóng lại và sẽ tái xuất ở vị trí ngẫu nhiên sau ~${mins} phút.`, 5);
    } else {
      G.say('Đã rời Bí Cảnh về đại lục.', 3);
    }
  } else {
    G.say('Đã rời Bí Cảnh về đại lục.', 3);
  }
  G.saveNowMilestone('map_transition');
};

function spawnInitialWorld() {
  resetMonsterCamps();
  G.E = [];
  if (Array.isArray(G.B)) G.B.length = 0; else G.B = [];
  if (Array.isArray(G.FX)) G.FX.length = 0; else G.FX = [];
  ensureGuardedGameArrays(G);
  G.H = []; G.groundRings = [];
  G.wildVeins = initWildVeins();
  for (let k = 0; k < 36; k++) G.E.push(spawnWanderingNPC(k < 10));
  G.E.push(...spawnGuards());
  const bossHacY = spawnBossHacY();
  G.E.push(bossHacY);
  syncWorldZoneSharedEntities(G, 'overworld', [{
    spawnKey: 'boss_hacy_overworld',
    entityKind: 'world_boss',
    name: bossHacY.nm,
    level: bossHacY.lv,
    maxHp: bossHacY.mhp,
    x: Math.round(bossHacY.x),
    y: Math.round(bossHacY.y),
    respawnSec: 180,
  }]).then((res) => {
    const row = res?.entities?.find((x) => x.spawn_key === 'boss_hacy_overworld');
    if (row && bossHacY) {
      bossHacY.worldSharedId = String(row.id);
      bossHacY.hp = Math.max(0, Number(row.hp) || 0);
      bossHacY.mhp = Math.max(1, Number(row.max_hp) || bossHacY.mhp);
      bossHacY.dead = row.status === 'dead' || bossHacY.hp <= 0 ? 1 : 0;
    }
  }).catch(() => {});
  for (let k = 0; k < 22; k++) {
    const r = k < 12 ? REGIONS[0] : REGIONS[1];
    const prefX = k < 12 ? (1800 + ((k * 379) % 2400)) : (r.safeCenterX - 1800 + ((k * 431) % 3600));
    const prefY = k < 12 ? (420 + ((k * 293) % 2000)) : (r.safeCenterY - 1400 + ((k * 317) % 2800));
    const hPos = snapToSafeInteriorLand(r.id, prefX, prefY, 320, 260, 70);
    G.H.push({ x: hPos.x, y: hPos.y, t: 0 });
  }
  // GTA VI-style streaming: only populate & load sprites for current region + predicted neighbors
  initMapStreamer(G);
}

/**
 * STRICT CROSS-SLOT ISOLATION (v2.14.2):
 * Freezes and wipes 100% of character runtime state & pending auto-save timers
 * BEFORE any slot transition: opening Character Select, creating a new character,
 * deleting a slot, or entering game on another slot!
 */
function resetAllSlotRuntimeState(reason = 'slot_transition') {
  cancelAllQueuedSavesForSlotTransition();
  try { leaveServerDungeonRoom(); } catch { /* ignore */ }
  try { hideDungeonHudBar(); } catch { /* ignore */ }
  if (G.dungeon) {
    requestLeaveDungeon100Portal(G).catch(() => {});
  }
  try { stopRealtimeMultiplayer(); } catch { /* ignore */ }
  try { clearAndHidePartyChat(G); } catch { /* ignore */ }

  G.activeSlot = null;
  clearTabActiveSlot();

  // Lock #3: Explicitly clear innateTalent / pillToxicity / daoHeartBonus before nulling G.P so ZERO cross-slot leak can occur!
  if (G.P) {
    G.P.innateTalent = null;
    G.P.innateTalentPendingSync = false;
    G.P.pillToxicity = 0;
    G.P.daoHeartBonus = 0;
  }
  G._innateTalentSyncing = false;
  G._lastBottleneckHintAt = 0;

  G.P = null;
  G.sp = null;
  G.soulIdx = 0;
  G.gender = 'male';
  G.appearanceIdx = -1;
  G.appearance = null;

  G.companions = [];
  G.retinue = [];
  G.skeletonSummons = [];
  G.E = [];
  G.B = [];
  G.FX = [];
  G.H = [];
  G.groundRings = [];
  G.groundZones = [];
  G.traps = [];
  G.summons = [];
  G.wallsActive = [];
  G.boomerangs = [];
  G.hooks = [];
  G.tethers = [];
  G.laserLinks = [];
  G.activeBeams = [];
  G.delayedWaves = [];

  G.qi = 0; G.qs = 0; G.pr = 0; G.done = 0;
  G.spared = 0; G.hdDead = 0; G.hdn = 0; G.hdt = 0;
  G.wanted = 0; G.wasSafe = true; G.unlockedCities = [0];
  G.compTNUnlocked = false;
  G.compHDUnlocked = false;
  G.compMode = 'follow';
  G.sideActive = [];
  G.sideDone = [];
  G.dungeonsCleared = {};
  G.hiddenDungeonsCleared = {};
  G.thunderPillarsLit = [];
  G.portalStates = {};

  G.dungeon = null;
  G.inCelestialRealm = false;
  G.inHomestead = false;
  G.inSect = false;
  G.D = null;
  G.pause = 0;
  G.fishing = null;
  G.activeDuel = null;
  G.pendingNpcInteract = null;
  G.pkMode = 'peace';
  G.partyId = null;
  G.partyLeaderId = null;
  G.partyMembers = [];
  if (G.remotePlayers && typeof G.remotePlayers.clear === 'function') G.remotePlayers.clear();
  try { clearClickToMoveTarget?.(); } catch { /* ignore */ }
  try { clearLocomotionParticles?.(); } catch { /* ignore */ }
  try { syncCompanionCommandBarUI(G); } catch { /* ignore */ }
  try { renderPartyHud(G); } catch { /* ignore */ }
  G._lastSlotResetReason = reason;
}
G.resetAllSlotRuntimeState = resetAllSlotRuntimeState;

function startNewGame(soulIdx, gender, charName, targetSlot = null) {
  if (!G.user || G.user.isGuest || !G.user.id || G.user.id === 'guest_offline') {
    showAuthScreen('login', { field: 'username', error: 'Vui lòng đăng nhập tài khoản trực tuyến hợp lệ để tạo nhân vật.' });
    return false;
  }
  const existingSlots = Array.isArray(G.accountSlots)
    ? G.accountSlots.map((s) => (s && s.P ? deepCloneSlotData(s) : null))
    : [null, null, null];
  let slotIdx = targetSlot != null ? clampSlotIndex(targetSlot) : firstEmptySlotIndex(existingSlots);
  if (slotIdx === -1) {
    // Hard guard: max 3 slots per account
    if (G.say) G.say('Đã đạt tối đa 3/3 nhân vật! Hãy xóa bớt 1 slot trước khi tạo mới.', 4);
    return false;
  }
  if (existingSlots[slotIdx] && existingSlots[slotIdx].P) {
    // Never overwrite an occupied slot from startNewGame!
    slotIdx = firstEmptySlotIndex(existingSlots);
    if (slotIdx === -1) {
      if (G.say) G.say('Ô nhân vật này đã có người! Hãy chọn Ô Trống khác.', 4);
      return false;
    }
  }

  // HARD ISOLATION: Wipe 100% of any previous slot's runtime state & queued auto-saves BEFORE constructing the new character!
  resetAllSlotRuntimeState('start_new_game');

  G.accountSlots = [existingSlots[0] || null, existingSlots[1] || null, existingSlots[2] || null];
  G.activeSlot = setTabActiveSlot(slotIdx);
  const safeSoulIdx = Math.max(0, Math.min(SOULS.length - 1, Math.floor(Number(soulIdx) || 0)));
  G.soulIdx = safeSoulIdx;
  G.sp = SOULS[safeSoulIdx];
  G.gender = gender === 'female' ? 'female' : 'male';
  G.appearanceIdx = -1;
  G.appearance = null;
  const _startBundle = getCharacterVisualBundle(G.sp.id, G.gender);
  assets.prefetchKeys([_startBundle.showcaseKey, _startBundle.sheetKey, _startBundle.meditateKey]);
  const finalName = sanitizeEntityName((charName || '').trim() || (G.user ? G.user.displayName : 'Tu Sĩ'), 'Tu Sĩ', 36);
  const newCharUid = generateCharacterUid(slotIdx);
  G.P = createPlayer(finalName, G.sp.id);
  G.P.slotIndex = slotIdx;
  G.P.characterUid = newCharUid;
  G.P.soulIdx = safeSoulIdx;
  G.P.classId = G.sp.id;
  G.P.originalClassId = G.sp.id;
  G.P.factionId = G.sp.id;
  G.P.migratedCrossClassSkillsV1 = true;
  G.P.sect = null;
  G.P.family = null;
  G.P.activeFollowingIds = [];
  G.groundZones = []; G.traps = []; G.summons = [];
  G.wallsActive = []; G.boomerangs = []; G.hooks = []; G.tethers = []; G.laserLinks = []; G.activeBeams = []; G.delayedWaves = [];
  ensureSkillLoadout(G.P, G.sp);
  recalcStats(G.P, G.sp);
  G.P.hp = G.P.mhp; G.P.mp = G.P.mmp;
  // Starter kit in bag so player can immediately test Shirt/Pants/Weapon paperdoll + requirements!
  G.P.bag.push(makeItem(0, 'armor'));
  G.P.bag.push(makeItem(0, 'pants'));
  G.P.bag.push(makeItem(0, 'weapon'));
  G.P.bag.push(makeItem(1, 'weapon')); // Linh Phẩm weapon (requires Luyện Khí tầng 4 & Sức Mạnh >= 11)
  G.P.bag.push(makeConsumable('hp_pill', 2));
  G.P.bag.push(makeConsumable('mp_pill', 2));
  G.P.bag.push(makeMaterial('enhance_stone', 4));
  G.P.bag.push(makeMaterial('herb_100', 3));
  G.P.bag.push(makeMaterial('beast_core', 1));

  G.cam.cx = G.P.x; G.cam.cy = G.P.y;
  setTargetZoom(1.0, { skipSave: true });
  G.cam.zoom = 1.0;
  G.qi = 0; G.qs = 0; G.pr = 0; G.done = 0;
  G.spared = 0; G.hdDead = 0; G.hdn = 0; G.hdt = 0;
  G.wanted = 0; G.wasSafe = true; G.unlockedCities = [0];
  G.compTNUnlocked = false; G.compHDUnlocked = false; G.companions = []; G.retinue = []; G.skeletonSummons = [];
  G.syncCompanions();
  syncCompanionCommandBarUI(G);
  syncQuickUseBar(G, true);
  G.refreshSkillButtons?.();
  G.sideActive = []; G.sideDone = []; G.dungeonsCleared = {}; G.hiddenDungeonsCleared = {}; G.thunderPillarsLit = []; G.portalStates = {}; G.inCelestialRealm = false; G.inHomestead = false; G.inSect = false;
  G.dungeon = null; G.D = null; G.pause = 0;
  G.tribulation = createTribulationState();
  G.stall = createStallState();
  G.arena = createArenaState();
  G.fishing = null; G.activeDuel = null; G.pendingNpcInteract = null; G.pkMode = 'peace'; G.partyMembers = [];
  spawnInitialWorld();
  resetPublicChatSession();
  resetDungeonBannerSession();
  resetDeliveredSectDefenseLogs();
  initLoginDungeonSystemNotices(G).catch(() => {});
  privateChatService.hydrateOnLogin(G).catch(() => {});
  refreshFriendList(G).catch(() => {});
  renderPartyHud(G);
  refreshOpenWorldSects(G, true).catch(() => {});
  ov.hidden = true;
  unmountAuthPromoBackdrop(ov);
  G.loadedAccountId = G.user?.id || null;
  startHsoSessionMonitor(G, { heartbeatMs: SESSION_HEARTBEAT_MS });
  ov.classList.remove('bag-mode', 'xianxia-modal', 'creator-mode');
  G.startDialog([
    ['Mở đầu', `Chào mừng ${G.P.name} thức tỉnh Võ Hồn ${G.sp.n} (${G.gender === 'female' ? 'Nữ' : 'Nam'}). Bạn có sẵn 5 Điểm Tiềm Năng (bấm C) và Túi Đồ Tiên Hiệp (bấm I)!`],
    [ML, 'Lại đây, con. Đứng gần ta rồi bấm nút Tương tác (E) để nhận nhiệm vụ đầu tiên.'],
  ]);
  claimPendingMarketPayouts(G, true);
  arenaService.registerPlayerSnapshot({ userId: G.user.id, displayName: G.P.name, P: G.P, soulIdx: G.soulIdx, soulName: G.sp.n, sprite: getClassHeroSprite(G.sp.id, G.gender) });
  // 100% Online NRO: claim server session, push Realtime SESSION_CLAIMED to kick old device in <1s & persist to Supabase DB
  initRealtimeMultiplayer(G);
  claimCloudSessionForUser(G.user).then((claim) => {
    if (!claim || !claim.ok) {
      triggerOfflineDisconnectFreeze(G, claim?.error || 'Không thể kết nối máy chủ Đấu Tu Đại Lục.');
      return;
    }
    announceSessionClaimed(G.user.id, claim.sessionToken);
    saveNowMilestone(G, 'new_character', { force: true });
    // Roll immutable Server-Authoritative Innate Physique (90/10) + Spirit Root & show Awakening Card!
    ensurePlayerInnateTalent(G, { showAwakeningCard: true }).catch(() => {});
    ensurePlayerPkState(G.P);
    initLiveOpsBadgeSync();
    refreshLiveOpsBadges().catch(() => {});
    syncPkStateFromServer(G).catch(() => {});
  });
}

function applyLoadedSaveData(data, forcedSlot = null) {
  if (!data || !data.P) return;
  // HARD ISOLATION: Wipe 100% of any prior slot's runtime state & pending saves before loading target slot!
  resetAllSlotRuntimeState('apply_loaded_slot');

  const { activeSlot: envActive, slots } = extractAccountSlots(data);
  let targetSlot = forcedSlot != null ? clampSlotIndex(forcedSlot) : envActive;
  if (!slots[targetSlot]) {
    const firstValid = slots.findIndex((s) => s && s.P);
    if (firstValid >= 0) targetSlot = firstValid;
  }
  const rawSlot = (slots[targetSlot] && slots[targetSlot].P) ? slots[targetSlot] : data;
  // 100% DEEP CLONE so live mutations NEVER contaminate `G.accountSlots` or other slots!
  const slotData = ensureSlotIdentity(deepCloneSlotData(rawSlot), targetSlot);
  G.accountSlots = deepCloneSlotData(slots);
  G.activeSlot = setTabActiveSlot(targetSlot);
  G.soulIdx = slotData.soulIdx ?? 0;
  G.sp = SOULS[G.soulIdx] || SOULS[0];
  G.gender = slotData.gender === 'female' ? 'female' : 'male';
  // Single Source of Truth: lock canonical (classId, gender) appearance — NEVER let legacy generic APPEARANCES override!
  G.appearanceIdx = -1;
  G.appearance = null;
  G.P = createPlayer(sanitizeEntityName(slotData.P.name || (G.user ? G.user.displayName : 'Tu Sĩ'), 'Tu Sĩ', 36), G.sp.id);
  Object.assign(G.P, deepCloneSlotData(slotData.P));
  G.P.slotIndex = targetSlot;
  G.P.characterUid = slotData.characterUid;
  G.P.soulIdx = G.soulIdx;
  G.P.classId = G.sp.id;
  G.P.originalClassId = slotData.originalClassId || G.sp.id;
  G.P.factionId = G.sp.id;
  G.groundZones = []; G.traps = []; G.summons = [];
  G.wallsActive = []; G.boomerangs = []; G.hooks = []; G.tethers = []; G.laserLinks = []; G.activeBeams = []; G.delayedWaves = [];
  const rt = (slotData.playerRuntimeState && typeof slotData.playerRuntimeState === 'object') ? slotData.playerRuntimeState : null;
  if (rt) {
    if (rt.companionMode) G.P.companionMode = rt.companionMode;
    if (Array.isArray(rt.activeFollowingIds)) G.P.activeFollowingIds = [...rt.activeFollowingIds];
    if (typeof rt.isMounted === 'boolean') G.P.mounted = rt.isMounted;
    if (rt.activeMountId) G.P.activeMountId = rt.activeMountId;
    if (typeof rt.khinhCongActive === 'boolean') {
      G.P.khinhCongActive = rt.khinhCongActive;
      G.P.khinhCongAlt = rt.khinhCongActive ? 28 : 0;
    }
    if (Number.isFinite(Number(rt.khinhCong))) G.P.khinhCong = Number(rt.khinhCong);
    if (typeof rt.meditating === 'boolean') G.P.med = rt.meditating;
    if (typeof rt.autoCombat === 'boolean') G.P.autoCombat = rt.autoCombat;
    if (Array.isArray(rt.quickSlots) && rt.quickSlots.length === 4) G.P.quickSlots = [...rt.quickSlots];
    if (Array.isArray(rt.equippedSkills) && rt.equippedSkills.length === 7) G.P.equippedSkills = [...rt.equippedSkills];
    if (Number.isFinite(Number(rt.pot))) G.P.pot = Math.max(0, Math.round(Number(rt.pot)));
    if (rt.pillBuffsRemaining && typeof rt.pillBuffsRemaining === 'object') {
      G.P.pillBuffs = G.P.pillBuffs || {};
      for (const [bk, bv] of Object.entries(rt.pillBuffsRemaining)) {
        if (bv && Number(bv.remainingMs) > 0) {
          G.P.pillBuffs[bk] = { ...bv, t: Number(bv.remainingMs) / 1000 };
        }
      }
    }
    if (Number.isFinite(Number(rt.uiScale))) {
      applyUiScale(Number(rt.uiScale));
    }
    if (rt.hudFlags && typeof rt.hudFlags === 'object') {
      G.compactAllyFx = !!rt.hudFlags.compactAllyFx;
      G.pkMode = rt.hudFlags.pkMode || 'peace';
    }
    if (rt.visibilityPrefs && typeof rt.visibilityPrefs === 'object') {
      G.P.visibilityPrefs = normalizeVisibilityPrefs(rt.visibilityPrefs);
    }
  }
  G.P.visibilityPrefs = normalizeVisibilityPrefs(G.P.visibilityPrefs || slotData.P.visibilityPrefs);
  syncPillToxicityDetox(G.P);
  ensureSkillLoadout(G.P, G.sp);
  recalcStats(G.P, G.sp);
  if (rt && Number.isFinite(Number(rt.hp))) G.P.hp = Math.max(1, Math.min(G.P.mhp, Math.round(Number(rt.hp))));
  if (rt && Number.isFinite(Number(rt.mp))) G.P.mp = Math.max(0, Math.min(G.P.mmp, Math.round(Number(rt.mp))));
  // Hydrate or lock Server-Authoritative Innate Talent for returning characters cleanly
  ensurePlayerInnateTalent(G, { showAwakeningCard: false }).catch(() => {});
  ensurePlayerPkState(G.P);
  initLiveOpsBadgeSync();
  refreshLiveOpsBadges().catch(() => {});
  checkAndApplyPendingTribulationPenalty(G).catch(() => {});
  syncPkStateFromServer(G).then(() => {
    if (isInPrison(G.P)) openPrisonModal(G);
  }).catch(() => {});
  G.cam.cx = G.P.x; G.cam.cy = G.P.y;
  const restoredZoom = (rt && Number.isFinite(Number(rt.cameraZoom))) ? Number(rt.cameraZoom) : 1.0;
  setTargetZoom(restoredZoom, { skipSave: true });
  G.cam.zoom = G.cam.targetZoom;
  G.qi = slotData.qi ?? 0; G.qs = slotData.qs ?? 0; G.pr = slotData.pr ?? 0; G.done = slotData.done ?? 0;
  G.spared = slotData.spared ?? 0; G.hdDead = slotData.hdDead ?? 0; G.hdn = slotData.hdn ?? 0;
  G.compTNUnlocked = !!slotData.compTNUnlocked;
  G.compHDUnlocked = !!slotData.compHDUnlocked;
  G.compMode = G.P.companionMode || slotData.compMode || 'follow';
  G.P.companionMode = G.compMode;
  G.sideActive = slotData.sideActive || [];
  G.sideDone = slotData.sideDone || [];
  G.dungeonsCleared = slotData.dungeonsCleared || {}; G.hiddenDungeonsCleared = slotData.hiddenDungeonsCleared || {}; G.thunderPillarsLit = Array.isArray(slotData.thunderPillarsLit) ? slotData.thunderPillarsLit : []; G.portalStates = (slotData.portalStates && typeof slotData.portalStates === 'object') ? slotData.portalStates : {}; ensurePortalStates(G); G.inCelestialRealm = false; G.inHomestead = false;
  // Unified Global World Clock: ALWAYS sync with server clock, NEVER overwrite from personal save file!
  G.worldClock = createWorldClockState();
  if (slotData.P.relationships) G.P.relationships = slotData.P.relationships;
  if (slotData.P.homestead) G.P.homestead = slotData.P.homestead;
  if (slotData.P.lifeSkills) G.P.lifeSkills = slotData.P.lifeSkills;
  if (slotData.P.sect) G.P.sect = slotData.P.sect;
  hydratePlayerSectFromSave(G);
  if (slotData.P.family) G.P.family = slotData.P.family;
  G.inSect = false; G.retinue = [];
  G.unlockedCities = Array.isArray(slotData.unlockedCities) ? slotData.unlockedCities : [0];
  G.dungeon = null; G.D = null; G.pause = 0;
  G.tribulation = createTribulationState();
  G.stall = createStallState();
  G.arena = createArenaState();
  G.fishing = null; G.activeDuel = null; G.pendingNpcInteract = null;
  if (!rt?.hudFlags?.pkMode) G.pkMode = 'peace';
  G.partyMembers = [];
  // Self-Healing Validation BEFORE first gameplay frame: strip any ghost/non-personal disciples while keeping valid Personal Disciples & Children!
  sanitizeFollowingCompanionsOnLoad(G);
  spawnInitialWorld();
  resetPublicChatSession();
  resetDungeonBannerSession();
  resetDeliveredSectDefenseLogs();
  initLoginDungeonSystemNotices(G).catch(() => {});
  privateChatService.hydrateOnLogin(G).catch(() => {});
  refreshFriendList(G).catch(() => {});
  renderPartyHud(G);
  if (Array.isArray(data?.pendingSectDefenseLogs) && data.pendingSectDefenseLogs.length > 0) {
    flushOfflineSectDefenseReports(G, data.pendingSectDefenseLogs);
  }
  refreshOpenWorldSects(G, true).then(() => {
    flushOfflineSectDefenseReports(G);
  }).catch(() => {});
  G.syncCompanions();
  syncCompanionCommandBarUI(G);
  syncQuickUseBar(G, true);
  ov.hidden = true;
  unmountAuthPromoBackdrop(ov);
  G.loadedAccountId = G.user?.id || null;
  startHsoSessionMonitor(G, { heartbeatMs: SESSION_HEARTBEAT_MS });
  ov.classList.remove('bag-mode', 'xianxia-modal');
}

setGlobalSessionReplacedHandler((msg) => {
  if (G && G.P) forceKickSessionReplaced(G, msg);
});

setSessionLockHandlers({
  onSessionClaimed: (incomingToken) => {
    if (G && G.P) handleIncomingSessionClaimedPush(G, incomingToken);
  },
  onSessionHeartbeat: (gRef) => {
    if (gRef && gRef.P && !gRef.networkFrozen && !gRef.gamePausedForSessionKick) {
      verifyAndResyncSession(gRef, { fromHeartbeat: true });
    }
  },
});

setSmartSaveUiHandlers({
  onSessionClaimedSuccess: (uid, newSessionToken) => {
    activeSessionStore.updateSessionId(newSessionToken);
    announceSessionClaimed(uid, newSessionToken);
  },
  onApplyPayload: (_g, payload) => {
    applyLoadedSaveData(payload, G.activeSlot);
  },
  onFreezeGameplay: (_g, reason) => {
    G.networkFrozen = true;
    G.networkFreezeReason = reason;
    if (reason === 'session_replaced') G.gamePausedForSessionKick = true;
    G.pause = true;
    stopRealtimeMultiplayer();
    if (reason === 'session_replaced') {
      // Wipe RAM token immediately so kicked session can never emit another write
      authService.logout().catch(() => {});
    }
  },
  onUnfreezeGameplay: () => {
    G.networkFrozen = false;
    G.networkFreezeReason = null;
    G.gamePausedForSessionKick = false;
    G.sessionGuardLocked = false;
    G.pause = 0;
    if (G.P && G.user && !G.user.isGuest) {
      initRealtimeMultiplayer(G);
      G.say('🟢 Đã khôi phục kết nối máy chủ Đấu Tu Đại Lục!', 3);
    }
  },
  onReturnToLogin: () => {
    G.forceReturnToLogin();
  },
});

configureSessionGuardHooks({
  checkSession: async () => verifyAndResyncSession(G, { bypassRecentSkip: true, bypassInFlight: true }),
  getRealtimeStatus: () => getRealtimeChannelStatus(),
  isRealtimeConnected: () => getRealtimeChannelStatus() === 'JOINED',
  reconnectRealtime: (gRef) => {
    if (!gRef || !gRef.P || !gRef.user || gRef.user.isGuest || gRef.networkFrozen) return;
    if (!reconnectRealtimeIfNeeded(gRef)) {
      stopRealtimeMultiplayer();
      initRealtimeMultiplayer(gRef);
    }
  },
  stopRealtime: () => stopRealtimeMultiplayer(),
  lockAutoSave: () => cancelAllQueuedSavesForSlotTransition(),
  onReturnToLogin: () => G.forceReturnToLogin(),
  onReconnected: (gRef) => {
    if (gRef && gRef.P && gRef.user && !gRef.user.isGuest) {
      initRealtimeMultiplayer(gRef);
    }
  },
  onSessionDisplaced: () => {
    authService.logout().catch(() => {});
  },
});

if (typeof window !== 'undefined' && (window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1')) {
  window.__DTDL_LOCAL_PREVIEW__ = Object.freeze({
    previewHsoOverlay: (reason = 'SESSION_DISPLACED', msg = '') => enforceHsoDisconnectLock(G, reason, msg),
    clearHsoOverlay: () => resetSessionGuardState({ clearSession: false }),
  });
}

async function continueSavedGame(slotIdx = null) {
  if (!G.user || G.user.isGuest || !G.user.id || G.user.id === 'guest_offline') {
    showAuthScreen('login');
    return;
  }
  // Freeze & wipe any previous slot runtime state before fetching and loading the chosen slot!
  resetAllSlotRuntimeState('continue_saved_slot');

  const claim = await claimCloudSessionForUser(G.user);
  if (!claim || !claim.ok) {
    showAuthScreen('login', { field: 'username', error: claim?.error || 'Không thể xác thực phiên máy chủ. Vui lòng thử lại.' });
    return;
  }
  let data = claim.payload || null;
  if (!data) {
    data = await loadGameState(G.user.id).catch(() => null);
  }
  if (!data) return;
  const prevDbSlot = Number(data.activeSlot ?? 0);
  applyLoadedSaveData(data, slotIdx);
  if (G.sp) {
    const _loadedBundle = getCharacterVisualBundle(G.sp.id, G.gender || 'male');
    assets.prefetchKeys([_loadedBundle.showcaseKey, _loadedBundle.sheetKey, _loadedBundle.meditateKey]);
  }
  // Only persist slot_switch when class integrity is 100% verified (NEVER overwrite DB if mismatch detected!)
  if (Number.isInteger(slotIdx) && slotIdx !== prevDbSlot && G.P && !G.P._classIntegrityMismatch) {
    saveNowMilestone(G, 'slot_switch').catch(() => {});
  }
  G.refreshSkillButtons?.();
  if (G.P && G.P._crossFactionCleanupNotice) {
    G.say(G.P._crossFactionCleanupNotice, 6);
    delete G.P._crossFactionCleanupNotice;
  } else {
    G.say(`Chào mừng ${G.P.name} (Slot ${(G.activeSlot ?? 0) + 1}) trở lại Đại Lục! (${G.sp.n} · ${realmLabel(G.P.lv)})`, 3.5);
  }
  initRealtimeMultiplayer(G);
  syncDungeonLobbySnapshot(G, { force: true }).catch(() => {});
  if (claim && claim.sessionToken) {
    announceSessionClaimed(G.user.id, claim.sessionToken);
  }
}

let creatorGender = 'male';
let creatorSoulIdx = 0;
let creatorName = '';
let showExtraSouls = false;

function showAuthScreen(tab = 'login', errObj = null) {
  stopHsoSessionMonitor();
  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal', 'creator-mode');
  mountAuthPromoBackdrop(ov);
  ov.querySelector('h1').textContent = 'Đấu Tu Đại Lục';
  ov.querySelector('p').textContent = 'Đăng nhập hoặc tạo tài khoản để bắt đầu hành trình tu tiên.';

  const isReg = tab === 'register';
  const errUser = errObj && errObj.field === 'username' ? errObj.error : (!errObj?.field && errObj?.error ? errObj.error : '');
  const errPass = errObj && errObj.field === 'password' ? errObj.error : '';
  const errConf = errObj && errObj.field === 'confirm' ? errObj.error : '';

  menu.innerHTML = `
  <div class="auth-card${isReg ? ' is-register' : ''}" style="background:linear-gradient(135deg,#FFFCE0 0%,#FFF7BC 48%,#FFFDF4 100%);border:2px solid #A88032;color:#1D1409;box-shadow:0 12px 32px rgba(20,12,4,0.45)">
    <div class="auth-tabs" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
      <button type="button" data-atab="login" class="${!isReg ? '' : 'btn-sec'}" style="font-weight:800;${!isReg ? 'background:#7A4E12;color:#FFFFFF;border:1.5px solid #5A3508' : 'background:#F5E5A4;color:#3B1E06;border:1.5px solid #C29F52'}">Đăng Nhập</button>
      <button type="button" data-atab="register" class="${isReg ? '' : 'btn-sec'}" style="font-weight:800;${isReg ? 'background:#7A4E12;color:#FFFFFF;border:1.5px solid #5A3508' : 'background:#F5E5A4;color:#3B1E06;border:1.5px solid #C29F52'}">Tạo Tài Khoản</button>
    </div>

    <div class="${isReg ? 'auth-reg-grid' : ''}">
      <div class="auth-field">
        <label for="authUser" style="color:#3B1E06;font-weight:700">Tên đăng nhập (4–20 ký tự không dấu)</label>
        <input id="authUser" type="text" autocomplete="off" value="" placeholder="vd: hanlap2026" maxlength="20" style="background:#FFFDF4;color:#1D1409;border:1.5px solid #9E7B34">
        <div class="auth-err" style="color:#A31616;font-weight:700">${escapeHtml(errUser)}</div>
      </div>

      ${isReg ? `
      <div class="auth-field">
        <label for="authDisplay" style="color:#3B1E06;font-weight:700">Tên Đạo Hiệu (tùy chọn)</label>
        <input id="authDisplay" type="text" autocomplete="off" value="" placeholder="vd: Hàn Lập" maxlength="24" style="background:#FFFDF4;color:#1D1409;border:1.5px solid #9E7B34">
      </div>` : ''}

      <div class="auth-field">
        <label for="authPass" style="color:#3B1E06;font-weight:700">Mật khẩu (tối thiểu 6 ký tự)</label>
        <div class="auth-input-wrap">
          <input id="authPass" type="password" autocomplete="new-password" value="" placeholder="••••••" style="background:#FFFDF4;color:#1D1409;border:1.5px solid #9E7B34">
          <button type="button" class="auth-eye" data-eye="authPass" title="Hiện/Ẩn mật khẩu">👁</button>
        </div>
        <div class="auth-err" style="color:#A31616;font-weight:700">${escapeHtml(errPass)}</div>
      </div>

      ${isReg ? `
      <div class="auth-field">
        <label for="authConf" style="color:#3B1E06;font-weight:700">Xác nhận mật khẩu</label>
        <div class="auth-input-wrap">
          <input id="authConf" type="password" autocomplete="new-password" value="" placeholder="Nhập lại mật khẩu" style="background:#FFFDF4;color:#1D1409;border:1.5px solid #9E7B34">
          <button type="button" class="auth-eye" data-eye="authConf" title="Hiện/Ẩn mật khẩu">👁</button>
        </div>
        <div class="auth-err" style="color:#A31616;font-weight:700">${escapeHtml(errConf)}</div>
      </div>` : ''}
    </div>

    <button type="button" data-submit="${isReg ? 'register' : 'login'}" style="background:#7A4E12;color:#FFFFFF;font-weight:800;border:1.5px solid #5A3508">${isReg ? 'Tạo Tài Khoản & Bắt Đầu' : 'Đăng Nhập Vào Đại Lục'}</button>
  </div>`;

  // Explicitly clear inputs after DOM mount to defeat browser autofill on new tabs
  const uInp = document.getElementById('authUser');
  const pInp = document.getElementById('authPass');
  if (uInp) uInp.value = '';
  if (pInp) pInp.value = '';

  menu.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    audio.unlock(); audio.playUI();

    if (b.dataset.eye) {
      const inp = document.getElementById(b.dataset.eye);
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (b.dataset.atab) {
      showAuthScreen(b.dataset.atab);
      return;
    }
    if (b.dataset.submit === 'login') {
      const username = document.getElementById('authUser')?.value || '';
      const password = document.getElementById('authPass')?.value || '';
      b.disabled = true;
      const res = await authService.login({ username, password, remember: false });
      b.disabled = false;
      if (!res.ok) { showAuthScreen('login', res); return; }
      G.user = res.user;
      await showPostLoginScreen();
      return;
    }
    if (b.dataset.submit === 'register') {
      const username = document.getElementById('authUser')?.value || '';
      const displayName = document.getElementById('authDisplay')?.value || '';
      const password = document.getElementById('authPass')?.value || '';
      const confirmPassword = document.getElementById('authConf')?.value || '';
      b.disabled = true;
      const res = await authService.register({ username, password, confirmPassword, displayName });
      b.disabled = false;
      if (!res.ok) { showAuthScreen('register', res); return; }
      G.user = res.user;
      await showPostLoginScreen();
    }
  };
}

async function showPostLoginScreen(forceSlotView = false) {
  if (!G.user || G.user.isGuest || !G.user.id || G.user.id === 'guest_offline') {
    showAuthScreen('login');
    return;
  }
  resetAllSlotRuntimeState('open_character_select');
  let saved = null;
  try {
    saved = await loadGameState(G.user.id);
  } catch {
    showAuthScreen('login', { field: 'username', error: 'Không thể tải dữ liệu tài khoản từ máy chủ. Vui lòng kiểm tra đường truyền mạng.' });
    return;
  }
  const { slots } = extractAccountSlots(saved);
  G.accountSlots = deepCloneSlotData(slots);
  G.activeSlot = null;
  clearTabActiveSlot();
  const used = countUsedSlots(slots);
  if (used > 0 || forceSlotView) {
    showCharacterSlotsScreen(saved);
  } else {
    creatorName = G.user.displayName || G.user.username;
    showTitleMenu(0);
  }
}

G.openCharacterSlots = (accountSave = null) => (accountSave ? showCharacterSlotsScreen(accountSave) : showPostLoginScreen(true));

const SKILL_ROLE_LABELS = {
  cone_slash: 'Quét hình quạt',
  line_pierce: 'Xuyên thẳng',
  beam_channel: 'Luồng năng lượng',
  volley_fan: 'Bắn chùm quạt',
  moving_barrage: 'Vừa chạy vừa bắn',
  boomerang: 'Boomerang',
  hook_pull: 'Móc kéo',
  wall_barrier: 'Tường chắn đạn',
  blink_backstab: 'Tốc biến / Lướt',
  untargetable_slash: 'Miễn chọn · Liên trảm',
  stealth_empower: 'Ẩn thân · Chí mạng',
  aa_steroid: 'Cường hóa đánh thường',
  chain_bounce: 'Nảy chuỗi',
  tether_link: 'Dây nối',
  shield_taunt_reflect: 'Khiên / Phản đòn',
  summon_or_trap: 'Triệu hồi / Bẫy',
  multi_wave_or_execute: 'Mưa sóng / Trảm quyết',
  ground_zone: 'Vùng trận địa',
  ultimate: 'Tuyệt Kỹ',
};

function getFactionRoleTag(s) {
  if (!s) return 'Đấu Tu';
  if (s.roleTag) return s.roleTag;
  if (s.rng) return 'Tầm xa / Pháp sư';
  if ((s.basicRange || 200) <= 150) return 'Cận chiến / Đột phá';
  return 'Cân bằng / Linh hoạt';
}

function getFactionStatBars(s) {
  const bs = s?.baseStats || {};
  const sr = s?.statRatings;
  const physVal = Math.max(1, Math.round(Number(bs.basePhysicalPower ?? bs.baseAtk ?? 15)));
  const magVal = Math.max(1, Math.round(Number(bs.baseMagicPower ?? bs.baseSkillAtk ?? 15)));
  const physPct = Math.min(100, Math.max(22, Math.round((physVal / 30) * 100)));
  const magPct = Math.min(100, Math.max(22, Math.round((magVal / 30) * 100)));
  return [
    { label: 'Sức Mạnh Vật Lý', val: physPct, displayVal: `${physVal}`, col: '#B34700', statKey: 'phys' },
    { label: 'Sức Mạnh Ma Pháp', val: magPct, displayVal: `${magVal}`, col: '#6A1E9C', statKey: 'magic' },
    { label: 'Sinh Tồn', val: sr ? sr.surv : 70, displayVal: `${sr ? sr.surv : 70}`, col: '#146630', statKey: 'surv' },
    { label: 'Khống Chế', val: sr ? sr.cc : 65, displayVal: `${sr ? sr.cc : 65}`, col: '#8E24AA', statKey: 'cc' },
    { label: 'Cơ Động', val: sr ? sr.mob : 60, displayVal: `${sr ? sr.mob : 60}`, col: '#104B8C', statKey: 'mob' },
  ];
}

function showCharacterSlotsScreen(accountSave) {
  resetAllSlotRuntimeState('show_character_slots');
  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal');

  const { activeSlot, slots } = extractAccountSlots(accountSave);
  G.accountSlots = deepCloneSlotData(slots);
  // Keep activeSlot = null until user explicitly enters a specific slot!
  G.activeSlot = null;
  clearTabActiveSlot();
  const usedCount = countUsedSlots(slots);
  const allowCreate = canCreateCharacter(slots);
  const nextEmpty = firstEmptySlotIndex(slots);
  let pendingDeleteSlot = null;

  ov.classList.remove('bag-mode', 'xianxia-modal', 'creator-mode');
  ov.querySelector('h1').textContent = 'Chọn Nhân Vật';
  ov.querySelector('p').textContent = `${G.user ? G.user.displayName : 'Đạo Hữu'} (${usedCount}/${MAX_CHARACTER_SLOTS})`;

  const renderSlots = () => {
    const cardsHtml = slots.map((slotChar, idx) => {
      if (slotChar && slotChar.P) {
        const soul = SOULS[slotChar.soulIdx || 0] || SOULS[0];
        const gender = slotChar.gender || 'male';
        const charBundle = getCharacterVisualBundle(soul.id, gender);
        const heroSrc = charBundle.showcasePath;
        const tempP = createPlayer(slotChar.P.name, soul.id);
        Object.assign(tempP, deepCloneSlotData(slotChar.P));
        recalcStats(tempP, soul);
        const dh = computeDaoHanh(tempP);
        const isPrimaryEnter = idx === activeSlot || (!slots[activeSlot] && idx === slots.findIndex((x) => x && x.P));
        const isDeleting = pendingDeleteSlot === idx;

        return `<article class="char-slot-card occupied${idx === activeSlot ? ' is-active' : ''}" data-slot-card="${idx}" data-appearance-key="${charBundle.appearanceKey}">
          <div class="char-slot-badge">Ô ${idx + 1}/${MAX_CHARACTER_SLOTS}</div>
          <div class="armed-hero-stage slot-hero-stage">
            <img class="ah-body" src="${heroSrc}" data-appearance-key="${charBundle.appearanceKey}" alt="${escapeHtml(tempP.name)}">
          </div>
          <div class="char-slot-name">${escapeHtml(tempP.name)}</div>
          <div class="char-slot-class">${escapeHtml(soul.n)} · ${gender === 'female' ? 'Nữ' : 'Nam'}</div>
          <div class="char-slot-meta">${escapeHtml(realmLabel(tempP.lv))} · Cấp ${tempP.lv}</div>
          <div class="char-slot-power">Đạo Hạnh: <b>${dh.toLocaleString('vi-VN')}</b></div>
          <div class="char-slot-actions">
            <button type="button" data-enter-slot="${idx}"${isPrimaryEnter ? ' data-enter="1"' : ''}>Vào Game</button>
            ${isDeleting
              ? `<div class="char-slot-confirm-row">
                  <button type="button" data-del-confirm="${idx}" class="btn-danger-solid">Xác nhận xóa</button>
                  <button type="button" data-del-cancel="1" class="btn-sec">Hủy</button>
                </div>`
              : `<button type="button" data-del-ask="${idx}" class="btn-sec">Xóa nhân vật</button>`}
          </div>
        </article>`;
      }

      return `<article class="char-slot-card empty" data-slot-card="${idx}">
        <div class="char-slot-badge empty">Ô ${idx + 1}/${MAX_CHARACTER_SLOTS}</div>
        <div class="char-slot-empty-icon">+</div>
        <div class="char-slot-name">Ô Trống</div>
        <div class="char-slot-actions">
          <button type="button" data-create-slot="${idx}">Tạo Nhân Vật</button>
        </div>
      </article>`;
    }).join('');

    menu.innerHTML = `
      <div class="char-slots-shell">
        <div class="char-slots-grid">${cardsHtml}</div>
        <div class="char-slots-footer">
          <button type="button" data-logout="1" class="btn-sec">Đăng xuất</button>
        </div>
      </div>`;
  };

  renderSlots();

  menu.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    audio.unlock(); audio.playUI();

    if (b.dataset.enterSlot != null) {
      const sIdx = clampSlotIndex(+b.dataset.enterSlot);
      await continueSavedGame(sIdx);
      return;
    }
    if (b.dataset.createSlot != null) {
      if (!canCreateCharacter(G.accountSlots)) return;
      creatorName = G.user ? G.user.displayName : 'Tu Sĩ';
      showTitleMenu(clampSlotIndex(+b.dataset.createSlot));
      return;
    }
    if (b.dataset.createNew) {
      if (!canCreateCharacter(G.accountSlots) || nextEmpty < 0) return;
      creatorName = G.user ? G.user.displayName : 'Tu Sĩ';
      showTitleMenu(nextEmpty);
      return;
    }
    if (b.dataset.delAsk != null) {
      pendingDeleteSlot = clampSlotIndex(+b.dataset.delAsk);
      renderSlots();
      return;
    }
    if (b.dataset.delCancel) {
      pendingDeleteSlot = null;
      renderSlots();
      return;
    }
    if (b.dataset.delConfirm != null) {
      if (!G.user || G.user.isGuest) { showAuthScreen('login'); return; }
      b.disabled = true;
      resetAllSlotRuntimeState('delete_slot');
      const delIdx = clampSlotIndex(+b.dataset.delConfirm);
      const currentEnvelope = { activeSlot, slots: deepCloneSlotData(G.accountSlots || slots) };
      const updated = removeSlotFromAccountSave(currentEnvelope, delIdx);
      if (updated) {
        // Persist deeply-cloned remaining slots directly via saveExplicitAccountPayload
        // — NEVER touch G.P / G.soulIdx / G.sp so Slot K can NEVER overwrite Slot M!
        const saveRes = await saveExplicitAccountPayload(G.user, updated, 'delete_slot').catch(() => ({ ok: false }));
        if (!saveRes || !saveRes.ok) {
          b.disabled = false;
          G.say?.(`⚠️ Không thể xóa nhân vật lúc này: ${saveRes?.error || 'Lỗi kết nối máy chủ'}`, 4);
          return;
        }
        G.accountSlots = deepCloneSlotData(updated.slots);
        G.activeSlot = null;
        clearTabActiveSlot();
      } else {
        await clearSave(G.user.id);
        G.accountSlots = [null, null, null];
        G.activeSlot = null;
        clearTabActiveSlot();
      }
      pendingDeleteSlot = null;
      showCharacterSlotsScreen(updated);
      return;
    }
    if (b.dataset.logout) {
      await authService.logout();
      G.user = null;
      showAuthScreen('login');
    }
  };
}

let creatorFilter = 'all';
let creatorTargetSlot = 0;
let creatorSkillTab = 'active';

function buildCreatorFactionCardsHtml() {
  let factionCardsHtml = '';
  for (let i = 0; i < SOULS.length; i++) {
    if (creatorFilter === 'legacy' && i >= 6) continue;
    if (creatorFilter === 'new' && i < 6) continue;
    const s = SOULS[i];
    const cardBundle = getCharacterVisualBundle(s.id, creatorGender);
    const sel = i === creatorSoulIdx ? ' selected' : '';
    const fRole = getFactionRoleTag(s);
    factionCardsHtml += `<div class="class-card${sel}" data-soul="${i}">
      <div class="armed-hero-stage armed-hero-mini">
        <img class="ah-body" src="${cardBundle.showcasePath}" alt="${escapeHtml(s.n)}">
      </div>
      <div class="c-title">${escapeHtml(s.n)}</div>
      <div class="c-desc">${escapeHtml(s.element || 'Linh')} · ${escapeHtml(fRole)}</div>
    </div>`;
  }
  return factionCardsHtml;
}

function buildCreatorHeroInnerHtml(selectedSoul) {
  const selBundle = getCharacterVisualBundle(selectedSoul.id, creatorGender);
  const roleTag = getFactionRoleTag(selectedSoul);
  const statBars = getFactionStatBars(selectedSoul);
  const statBarsHtml = statBars.map((b) => `
    <div class="creator-stat-bar-row" data-creator-stat="${b.statKey || ''}">
      <span class="csb-lbl">${b.label}</span>
      <div class="csb-track"><div class="csb-fill" style="width:${b.val}%;background:${b.col}"></div></div>
      <span class="csb-val">${b.displayVal ?? b.val}</span>
    </div>
  `).join('');
  return `
    <div class="armed-hero-stage armed-hero-showcase">
      <img class="ah-body" src="${selBundle.showcasePath}" alt="${escapeHtml(selectedSoul.n)}">
    </div>
    <div class="creator-class-title">${escapeHtml(selectedSoul.n)}</div>
    <div class="creator-class-badges">
      <span class="cc-badge elem">${escapeHtml(selectedSoul.element || 'Linh')}</span>
      <span class="cc-badge ${selectedSoul.isSupportRole ? 'support' : 'role'}">${escapeHtml(roleTag)}</span>
      <span class="cc-badge ${selectedSoul.primaryPowerType === 'magic' ? 'pwr-magic' : 'pwr-phys'}">Hướng: ${escapeHtml(selectedSoul.powerTypeLabel || (selectedSoul.primaryPowerType === 'magic' ? 'Ma Pháp' : 'Vật Lý'))}</span>
    </div>
    <p class="creator-class-lore">${escapeHtml(selectedSoul.d || '')}</p>
    <div class="creator-stat-bars">${statBarsHtml}</div>
    <button type="button" data-start="1" class="creator-start-btn">Bắt Đầu Hành Tẩu</button>
  `;
}

function buildCreatorSkillsInnerHtml(selectedSoul) {
  const activeSkills = selectedSoul.sk || [];
  const passiveSkills = selectedSoul.passives || [];
  const showPassives = creatorSkillTab === 'passive' && passiveSkills.length > 0;

  const activeSkillCardsHtml = activeSkills.map((sk, idx) => {
    const isSupSk = !!(sk.isSupportSkill || sk.d === 0 || sk.supportPkg);
    const roleLbl = sk.tagLabel || SKILL_ROLE_LABELS[sk.mechanic || sk.slotRole] || `Chiêu ${idx + 1}`;
    const iconKey = sk.icon || 'skicon_slash';
    const shapeTxt = sk.shapeLabel || sk.rangeLabel || 'Định hướng';
    const dmgTxt = sk.dmgSummary ? `${sk.dmgSummary} · ` : '';
    return `<div class="creator-skill-card${sk.ultimate ? ' is-ult' : ''}${isSupSk ? ' is-support' : ''}">
      <div class="csc-icon-box"><img src="assets/sprites/${iconKey}.png" alt="${escapeHtml(sk.n)}"></div>
      <div class="csc-body">
        <div class="csc-head">
          <span class="csc-name">${idx + 1}. ${escapeHtml(sk.n)}</span>
          <span class="csc-role-tag${sk.ultimate ? ' ult' : isSupSk ? ' support' : ''}">${escapeHtml(roleLbl)}</span>
        </div>
        <div class="csc-desc">${escapeHtml(sk.desc || 'Kỹ năng đặc trưng môn phái.')}</div>
        <div class="csc-meta${isSupSk ? ' is-support-meta' : ''}">${escapeHtml(dmgTxt)}${escapeHtml(shapeTxt)} · Hồi ${sk.cd} giây · ${sk.c} Nội Năng</div>
      </div>
    </div>`;
  }).join('');

  const passiveCardsHtml = passiveSkills.map((ps) => `
    <div class="creator-skill-card is-passive">
      <div class="csc-icon-box"><img src="assets/sprites/${ps.icon || 'skicon_passive'}.png" alt="${escapeHtml(ps.n)}"></div>
      <div class="csc-body">
        <div class="csc-head">
          <span class="csc-name">${escapeHtml(ps.n)}</span>
          <span class="csc-role-tag passive">Bị Động</span>
        </div>
        <div class="csc-desc">${escapeHtml(ps.desc || '')}</div>
      </div>
    </div>
  `).join('');

  return `
    <div class="creator-skills-header">
      <span>Bộ Kỹ Năng Môn Phái</span>
      ${passiveSkills.length > 0 ? `
        <div class="creator-skill-tabs">
          <button type="button" data-sktab="active" class="${!showPassives ? '' : 'btn-sec'}">Chủ Động (${activeSkills.length})</button>
          <button type="button" data-sktab="passive" class="${showPassives ? '' : 'btn-sec'}">Bị Động (${passiveSkills.length})</button>
        </div>
      ` : ''}
    </div>
    <div class="creator-skills-scroll">
      ${showPassives ? passiveCardsHtml : activeSkillCardsHtml}
    </div>
  `;
}

function renderFactionSelectorList(containerEl) {
  const listEl = containerEl?.querySelector('.creator-faction-list');
  if (!listEl) return;
  const savedScroll = listEl.scrollTop;
  listEl.innerHTML = buildCreatorFactionCardsHtml();
  listEl.scrollTop = savedScroll;
}

function selectCreatorFactionInPlace(containerEl, nextSoulIdx) {
  creatorSoulIdx = Math.max(0, Math.min(SOULS.length - 1, Number(nextSoulIdx) || 0));
  creatorSkillTab = 'active';
  const listEl = containerEl?.querySelector('.creator-faction-list');
  if (listEl) {
    // ZERO list innerHTML rebuild! Toggle .selected in-place so scrollTop NEVER jumps to top!
    const prevTop = listEl.scrollTop;
    listEl.querySelectorAll('.class-card.selected').forEach((el) => el.classList.remove('selected'));
    const nextCard = listEl.querySelector(`.class-card[data-soul="${creatorSoulIdx}"]`);
    if (nextCard) nextCard.classList.add('selected');
    if (listEl.scrollTop !== prevTop) listEl.scrollTop = prevTop;
  }
  const selectedSoul = SOULS[creatorSoulIdx] || SOULS[0];
  const heroCol = containerEl?.querySelector('.creator-hero-col');
  if (heroCol) heroCol.innerHTML = buildCreatorHeroInnerHtml(selectedSoul);
  const skillsCol = containerEl?.querySelector('.creator-skills-col');
  if (skillsCol) skillsCol.innerHTML = buildCreatorSkillsInnerHtml(selectedSoul);
}

function updateCreatorGenderInPlace(containerEl, nextGender) {
  creatorGender = nextGender === 'female' ? 'female' : 'male';
  const listEl = containerEl?.querySelector('.creator-faction-list');
  const savedScroll = listEl ? listEl.scrollTop : 0;
  containerEl?.querySelectorAll('.gender-bar button[data-gen]').forEach((btn) => {
    btn.classList.toggle('btn-sec', btn.dataset.gen !== creatorGender);
  });
  if (listEl) {
    // Update portrait images in-place without rebuilding list DOM — preserves scrollTop 100%!
    listEl.querySelectorAll('.class-card[data-soul]').forEach((card) => {
      const s = SOULS[+card.dataset.soul];
      const img = card.querySelector('img.ah-body');
      if (s && img) {
        const b = getCharacterVisualBundle(s.id, creatorGender);
        if (img.getAttribute('src') !== b.showcasePath) img.setAttribute('src', b.showcasePath);
      }
    });
    if (listEl.scrollTop !== savedScroll) listEl.scrollTop = savedScroll;
  }
  const selectedSoul = SOULS[creatorSoulIdx] || SOULS[0];
  const heroCol = containerEl?.querySelector('.creator-hero-col');
  if (heroCol) heroCol.innerHTML = buildCreatorHeroInnerHtml(selectedSoul);
}

function updateCreatorFilterInPlace(containerEl, nextFilter) {
  creatorFilter = nextFilter || 'all';
  containerEl?.querySelectorAll('.faction-filter-bar button[data-ffilter]').forEach((btn) => {
    btn.classList.toggle('btn-sec', btn.dataset.ffilter !== creatorFilter);
  });
  renderFactionSelectorList(containerEl);
  const listEl = containerEl?.querySelector('.creator-faction-list');
  if (listEl) listEl.scrollTop = 0;
}

function updateCreatorSkillTabInPlace(containerEl, nextTab) {
  creatorSkillTab = nextTab === 'passive' ? 'passive' : 'active';
  const selectedSoul = SOULS[creatorSoulIdx] || SOULS[0];
  const skillsCol = containerEl?.querySelector('.creator-skills-col');
  if (skillsCol) skillsCol.innerHTML = buildCreatorSkillsInnerHtml(selectedSoul);
}

function showTitleMenu(targetSlot = null) {
  if (!G.user || G.user.isGuest || !G.user.id || G.user.id === 'guest_offline') {
    showAuthScreen('login', { field: 'username', error: 'Vui lòng đăng nhập tài khoản để tạo nhân vật.' });
    return false;
  }
  const existingSlots = Array.isArray(G.accountSlots) ? G.accountSlots : [null, null, null];
  if (!canCreateCharacter(existingSlots)) {
    showCharacterSlotsScreen({ activeSlot: G.activeSlot || 0, slots: existingSlots });
    return;
  }

  creatorTargetSlot = targetSlot != null ? clampSlotIndex(targetSlot) : firstEmptySlotIndex(existingSlots);
  if (creatorTargetSlot < 0) creatorTargetSlot = 0;

  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal');
  ov.classList.add('creator-mode');
  ov.querySelector('h1').textContent = 'Tạo Nhân Vật';
  ov.querySelector('p').textContent = '';

  const selectedSoul = SOULS[creatorSoulIdx] || SOULS[0];
  const filters = [
    ['all', `Tất cả (${SOULS.length})`],
    ['legacy', 'Võ Hồn Cổ Điển'],
    ['new', 'Phái Tân Lập'],
  ];

  // If the creator shell is ALREADY mounted, update in-place & preserve faction list scrollTop!
  if (menu.querySelector(':scope > .creator-shell')) {
    selectCreatorFactionInPlace(menu, creatorSoulIdx);
    return;
  }

  const html = `
    <div class="creator-shell">
      <header class="creator-top-bar">
        <div class="creator-top-left">
          <button type="button" data-view-slots="1" class="btn-sec creator-back-btn">← Quay lại</button>
          <span class="creator-screen-title">Tạo Nhân Vật</span>
        </div>
        <div class="creator-controls-row">
          <div class="creator-name-field">
            <label for="charNameInp">Tên Đạo Hiệu</label>
            <input id="charNameInp" type="text" maxlength="24" value="${escapeHtml(creatorName)}" placeholder="Nhập tên nhân vật...">
          </div>
          <div class="gender-bar">
            <button type="button" data-gen="male" class="${creatorGender === 'male' ? '' : 'btn-sec'}">Nam</button>
            <button type="button" data-gen="female" class="${creatorGender === 'female' ? '' : 'btn-sec'}">Nữ</button>
          </div>
        </div>
      </header>

      <div class="creator-3col-body">
        <section class="creator-factions-col">
          <div class="faction-filter-bar">${filters.map(([k, lbl]) =>
            `<button type="button" data-ffilter="${k}" class="${creatorFilter === k ? '' : 'btn-sec'}">${lbl}</button>`
          ).join('')}</div>
          <div class="class-grid faction-grid-23 creator-faction-list"></div>
        </section>

        <section class="creator-hero-col">${buildCreatorHeroInnerHtml(selectedSoul)}</section>

        <section class="creator-skills-col">${buildCreatorSkillsInnerHtml(selectedSoul)}</section>
      </div>
    </div>`;

  menu.innerHTML = html;
  renderFactionSelectorList(menu);

  menu.onclick = async (e) => {
    const inp = document.getElementById('charNameInp');
    if (inp) creatorName = inp.value;

    const card = e.target.closest('.class-card');
    if (card) {
      audio.unlock(); audio.playUI();
      selectCreatorFactionInPlace(menu, +card.dataset.soul);
      return;
    }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    audio.unlock(); audio.playUI();
    if (b.dataset.gen) { updateCreatorGenderInPlace(menu, b.dataset.gen); }
    else if (b.dataset.ffilter) { updateCreatorFilterInPlace(menu, b.dataset.ffilter); }
    else if (b.dataset.sktab) { updateCreatorSkillTabInPlace(menu, b.dataset.sktab); }
    else if (b.dataset.viewSlots) { await showPostLoginScreen(true); }
    else if (b.dataset.logout) { await authService.logout(); G.user = null; showAuthScreen('login'); }
    else if (b.dataset.start) startNewGame(creatorSoulIdx, creatorGender, creatorName, creatorTargetSlot);
  };
}
G.showTitleMenu = showTitleMenu;

let rawAimInput = { active: false };

function handleAction(k, extraAim = null) {
  if (G.networkFrozen || G.gamePausedForSessionKick || (typeof window !== 'undefined' && window.__DTDL_SESSION_KICKED__)) return; // Hard freeze ALL player inputs when disconnected or kicked!
  if (['profile', 'mountsUI', 'wmap', 'qlog', 'dungeons100', 'stall', 'market', 'arena', 'leaderboard', 'mailbox', 'checkin', 'bounty', 'pkToggle', 'blackMarket', 'prison', 'homestead', 'fish', 'sect', 'family', 'martialArts', 'b', 'settings', 'ctrlMode'].includes(k)) {
    const mmd = document.getElementById('mobileMoreDrawer');
    if (mmd) mmd.hidden = true;
    const mtg = document.getElementById('mobileToolsGrid');
    if (mtg) mtg.hidden = true;
    const mtb = document.getElementById('mobileToolsToggleBtn');
    if (mtb) mtb.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('mobile-tools-open');
  }
  if (k === 'ctrlMode') { G.toggleControlMode(); return; }
  if (G.D && k !== 'e') { G.advanceDialog(); return; }
  if (!G.P) return;
  if (k === 'zoomIn') { setTargetZoom(G.cam.targetZoom * 1.25); return; }
  if (k === 'zoomOut') { setTargetZoom(G.cam.targetZoom / 1.25); return; }
  if (k === 'zoomReset') { setTargetZoom(1.0); return; }
  if (k === 'wmap') { openWorldMapModal(G); return; }
  if (k === 'mute') { audio.toggleMute(); syncSkillButtons(G); return; }
  if (k === 'comp') {
    G.compMode = G.compMode === 'follow' ? 'wait' : 'follow';
    G.say(G.compMode === 'follow' ? 'Đồng đội: Theo sát & Tấn công' : 'Đồng đội: Đứng chờ', 2);
    return;
  }
  if (k === 'qlog') { openQuestLogModal(G); return; }
  if (k === 'dungeons100') { openDungeon100Lobby(G, 'open'); return; }
  if (k === 'profile') { openProfile(G); return; }
  if (k === 'martialArts') { openMartialArtsModal(G); return; }
  if (k === 'b') { openBag(G); return; }
  if (k === 'mountsUI') { openMountsUI(G); return; }
  if (k === 'stall') { G.openStall(); return; }
  if (k === 'market') { G.openMarket(); return; }
  if (k === 'arena') { G.openArena(); return; }
  if (k === 'leaderboard') { G.openLeaderboard('power'); return; }
  if (k === 'mailbox') { G.openMailbox(); return; }
  if (k === 'checkin') { G.openCheckin(); return; }
  if (k === 'bounty') { G.openBountyBoard(); return; }
  if (k === 'pkToggle') { G.toggleRedPk(); return; }
  if (k === 'blackMarket') { G.openBlackMarket(); return; }
  if (k === 'prison') { G.openPrison(); return; }
  if (k === 'homestead') { G.openHomestead(); return; }
  if (k === 'fish') { G.startFishing(); return; }
  if (k === 'sect') { G.openSect(); return; }
  if (k === 'family') { G.openFamily(); return; }
  if (k === 'settings') { openSettingsUI(G); return; }
  if (G.pause) return;
  if (k === 'a') {
    if (G.fishing && G.fishing.active) { pullInWorldFishing(G); return; }
    playerAttack(G);
  } else if (k === 'd') {
    if (G.fishing && G.fishing.active) { pullInWorldFishing(G); return; }
    playerDash(G);
  } else if (k === 'e') {
    if (G.fishing && G.fishing.active) { pullInWorldFishing(G); return; }
    if (tryInteractOpenWorldSect(G)) return;
    interact(G);
  }
  else if (k === 'mount') { if (G.P.khinhCongActive) toggleKhinhCong(G, false); toggleMount(G); }
  else if (k === 'khinhcong') {
    toggleKhinhCong(G);
    G.broadcastAppearanceUpdate?.();
  }
  else if (k === 'm') {
    if (G.P.khinhCongActive) { toggleKhinhCong(G); if (G.P.khinhCongActive) return; }
    if (G.P.mounted) { toggleMount(G); if (G.P.mounted) return; }
    G.P.med = !G.P.med;
    G.P.absorbing = null;
    G.broadcastAppearanceUpdate?.();
    G.scheduleDebouncedSave?.('meditation_toggle', 1500);
  }
  else if (k === 'u') attemptBreakthrough(G);
  else if (k === 'p') usePotion(G);
  else if (k.startsWith('s')) {
    const sIdx = +k.slice(1);
    let aimOverride = null;
    if (extraAim && extraAim.angle != null) {
      const sk = getEquippedSkill(G.P, G.sp, sIdx);
      const rng = (sk && (sk.range || sk.r)) || 260;
      const dist = rng * Math.max(0.2, extraAim.mag || 0.7);
      aimOverride = {
        angle: extraAim.angle,
        dist,
        targetX: G.P.x + Math.cos(extraAim.angle) * dist,
        targetY: G.P.y + Math.sin(extraAim.angle) * dist,
      };
    }
    castSkill(G, sIdx, aimOverride);
  }
}

G.input = bindInput(cv, () => ({ VW, VH }), {
  onAction: handleAction,
  getControlMode: () => G.controlMode,
  onJoystickMove: () => {
    clearClickToMoveTarget(G);
    G.pendingNpcInteract = null;
  },
  onAimUpdate: (st) => { rawAimInput = st || { active: false }; },
  onCancelSkill: () => { G.say('Đã hủy tung chiêu.', 1.5); },
  onZoomDelta: (factor) => {
    if (!G.P || G.pause) return;
    setTargetZoom(G.cam.targetZoom * factor);
  },
  onDialogKey: (k) => {
    if (G.D && (k === ' ' || k === 'enter')) { G.advanceDialog(); return true; }
    return false;
  },
  onCanvasTap: (q) => {
    if (G.D) { G.advanceDialog(); return true; }
    const mmr = getMinimapRect(VW, VH, G);
    if (G.P && !G.pause && q) {
      const hitMM = mmr.circular
        ? Math.hypot(q.x - (mmr.x + mmr.r), q.y - (mmr.y + mmr.r)) <= mmr.r
        : (q.x >= mmr.x && q.x <= mmr.x + mmr.w && q.y >= mmr.y && q.y <= mmr.y + mmr.h);
      if (hitMM) {
        openWorldMapModal(G);
        return true;
      }
      const pbc = G._portalBannerCloseRect;
      if (pbc && q.x >= pbc.x && q.x <= pbc.x + pbc.w && q.y >= pbc.y && q.y <= pbc.y + pbc.h) {
        audio.playUI();
        dismissGlobalPortalBanner();
        return true;
      }
      const pbr = G._portalBannerRect;
      if (pbr && q.x >= pbr.x && q.x <= pbr.x + pbr.w && q.y >= pbr.y && q.y <= pbr.y + pbr.h) {
        audio.playUI();
        dismissGlobalPortalBanner();
        openDungeon100Lobby(G, 'open');
        return true;
      }
      const dlb = G._dungeonLbToggleRect;
      if (G.dungeon && dlb && q.x >= dlb.x && q.x <= dlb.x + dlb.w && q.y >= dlb.y && q.y <= dlb.y + dlb.h) {
        audio.playUI();
        G.dungeon.leaderboardCollapsed = !G.dungeon.leaderboardCollapsed;
        return true;
      }
      const ep = G._envPillRect;
      if (ep && q.x >= ep.x && q.x <= ep.x + ep.w && q.y >= ep.y && q.y <= ep.y + ep.h && G.envState) {
        audio.playUI();
        const effStr = (G.envState.activeEffects || []).map((e) => `${e.icon} ${e.detail}`).join(' | ');
        G.say(effStr || `🌍 ${G.envState.zoneTitle} · ${G.envState.weather.label} — Khí hậu ôn hòa, không có hiệu ứng bất lợi.`, 4.2);
        return true;
      }
      if (G.controlMode === 'mobile') {
        const { avatarRect, questRect } = getMobileHudHitRects(VW, VH, G);
        if (Math.hypot(q.x - avatarRect.cx, q.y - avatarRect.cy) <= avatarRect.r) {
          audio.playUI();
          openProfile(G);
          return true;
        }
        if (q.x >= questRect.x && q.x <= questRect.x + questRect.w && q.y >= questRect.y && q.y <= questRect.y + questRect.h) {
          audio.playUI();
          openQuestLogModal(G);
          return true;
        }
      }
    }
    if (G.P && !G.pause && q) {
      const z = Math.max(0.10, G.cam.zoom || 1);
      const wx = G.cam.cx + (q.x - VW / 2) / z;
      const wy = G.cam.cy + (q.y - VH / 2) / z;
      // Immediately sync mouseWorld on click so PC basic attack & skill cast always aim at exact cursor point!
      if (G.controlMode === 'pc') {
        G.mouseWorld.x = wx;
        G.mouseWorld.y = wy;
        G.mouseWorld.valid = Number.isFinite(wx) && Number.isFinite(wy);
      }
      const hit = findClickableNpcAt(G, wx, wy, z);
      if (hit) {
        audio.playUI();
        const dist = Math.hypot(G.P.x - hit.x, G.P.y - hit.y);
        if (dist <= 360 || G.inSect || G.inHomestead || G.isSafe()) {
          G.pendingNpcInteract = null;
          interactWithClickableTarget(G, hit);
        } else if (G.controlMode === 'pc') {
          // Strict PC Control Law: NEVER auto-walk via mouse click!
          G.pendingNpcInteract = null;
          clearClickToMoveTarget(G);
          G.say(`Hãy di chuyển lại gần ${hit.label} bằng phím WASD để tương tác.`, 1.8);
        } else {
          G.pendingNpcInteract = hit;
          G.say(`Đang tiến lại gần ${hit.label}...`, 1.8);
        }
        return true;
      }
      G.pendingNpcInteract = null;
      // Strict PC Control Law: Click-to-Move is COMPLETELY DISABLED on PC (mouse = Basic Attack + Skill Aim ONLY!)
      if (G.controlMode === 'pc') {
        clearClickToMoveTarget(G);
        return false; // Let input.js fire Basic Attack immediately toward (wx, wy)!
      }
      // Mobile Touch: tap-to-walk on open terrain when not dragging Joystick
      const hitEnemy = (G.E || []).some((e) => !e.dead && Math.hypot(e.x - wx, e.y - wy) < (e.r || 18) + 22);
      if (!hitEnemy && !G.fishing && !G.D) {
        setClickToMoveTarget(G, wx, wy);
        return true;
      }
    }
    return false;
  },
});

let _lastCursor = '';
let _hoverCheckTimer = 0;
let _lastHoverWX = NaN;
let _lastHoverWY = NaN;

function syncAimAndMouse(dt = 0.016) {
  if (!G.P || !G.input) return;
  const ms = G.input.getMouseScreen();
  const z = Math.max(0.10, G.cam.zoom || 1);
  if (ms && ms.inside) {
    const wx = G.cam.cx + (ms.x - VW / 2) / z;
    const wy = G.cam.cy + (ms.y - VH / 2) / z;
    G.mouseWorld.x = wx;
    G.mouseWorld.y = wy;
    G.mouseWorld.valid = Number.isFinite(wx) && Number.isFinite(wy);

    _hoverCheckTimer += dt;
    const moved = !Number.isFinite(_lastHoverWX) || Math.hypot(wx - _lastHoverWX, wy - _lastHoverWY) > 2.5;
    if (G.mouseWorld.valid && (moved || _hoverCheckTimer >= 0.12)) {
      _hoverCheckTimer = 0;
      _lastHoverWX = wx;
      _lastHoverWY = wy;
      G.hoveredNpc = (!G.pause && !G.D) ? findClickableNpcAt(G, wx, wy, z) : null;
    }
  } else {
    G.mouseWorld.valid = false;
    G.hoveredNpc = null;
    _lastHoverWX = NaN;
    _lastHoverWY = NaN;
  }
  const nextCursor = G.hoveredNpc ? 'pointer' : '';
  if (cv && cv.style && nextCursor !== _lastCursor) {
    _lastCursor = nextCursor;
    cv.style.cursor = nextCursor;
  }

  if (rawAimInput && rawAimInput.active) {
    const sIdx = rawAimInput.skillIdx;
    const sk = sIdx >= 0 ? getEquippedSkill(G.P, G.sp, sIdx) : null;
    const rng = (sk && (sk.range || sk.r)) || 240;
    if (rawAimInput.mode === 'mobile') {
      const ang = rawAimInput.dragged ? Math.atan2(rawAimInput.dy, rawAimInput.dx) : G.P.face;
      const dist = rng * Math.max(0.25, rawAimInput.mag || 0.65);
      G.aimState = {
        active: true,
        skillIdx: sIdx,
        angle: ang,
        targetX: G.P.x + Math.cos(ang) * dist,
        targetY: G.P.y + Math.sin(ang) * dist,
        cancelled: !!rawAimInput.cancelled,
      };
    } else {
      const tx = G.mouseWorld.valid ? G.mouseWorld.x : G.P.x + Math.cos(G.P.face) * rng * 0.7;
      const ty = G.mouseWorld.valid ? G.mouseWorld.y : G.P.y + Math.sin(G.P.face) * rng * 0.7;
      const ang = Math.atan2(ty - G.P.y, tx - G.P.x);
      G.aimState = { active: true, skillIdx: sIdx, angle: ang, targetX: tx, targetY: ty, cancelled: false };
    }
  } else {
    G.aimState.active = false;
  }
}

function update(dt) {
  if (!G.P || G.D || G.pause || G.networkFrozen || G.gamePausedForSessionKick || (typeof window !== 'undefined' && window.__DTDL_SESSION_KICKED__)) return;
  syncAimAndMouse(dt);
  const { P, input, dungeon: dg } = G;
  updateMapStreamer(G, dt);
  updatePortalRespawns(G, dt);
  updateMonsterCampStreamer(G, dt);
  updateRealtimeMultiplayer(G, dt);
  updateRealtimeStatusBadge(G);
  updateActiveDuelState(G);
  if (Array.isArray(G.partyMembers) && G.partyMembers.length >= 2) {
    G._partyHudTick = (G._partyHudTick || 0) + dt;
    if (G._partyHudTick >= 0.45) { G._partyHudTick = 0; renderPartyHud(G); }
  }
  updateWorldClock(G.worldClock, dt);
  updateInWorldFishing(G, dt);
  updateEconomy(G, dt);
  const inCel = !!G.inCelestialRealm;
  const inHs = !!G.inHomestead;
  const inSc = !!G.inSect;
  const mapW = inSc ? SECT_W : (inHs ? HOMESTEAD_W : (inCel ? CELESTIAL_W : (dg ? dg.w : WW)));
  const mapH = inSc ? SECT_H : (inHs ? HOMESTEAD_H : (inCel ? CELESTIAL_H : (dg ? dg.h : WH)));

  // Localhost F9 Creative Mode (Free-Cam): Freeze monsters/combat & fly camera freely via WASD/Arrows or right-drag!
  if (G._mapEditor?.active && G._mapEditor?.mode === 'creative') {
    G.cam.zoom += (G.cam.targetZoom - G.cam.zoom) * Math.min(1, dt * 12);
    const zc = Math.max(0.35, Math.min(2.0, G.cam.zoom || 1));
    G.cam.zoom = zc;
    const mvFree = input.getMoveVec();
    if (mvFree.mag > 0.05) {
      const panSpd = (560 / zc) * dt;
      G.cam.cx = Math.max(0, Math.min(mapW, (G.cam.cx || 460) + mvFree.dx * panSpd));
      G.cam.cy = Math.max(0, Math.min(mapH, (G.cam.cy || 460) + mvFree.dy * panSpd));
    }
    const halfW = VW / (2 * zc);
    const halfH = VH / (2 * zc);
    G.cam.x = G.cam.cx - halfW;
    G.cam.y = G.cam.cy - halfH;
    return;
  }

  const activeColMaps = inSc ? ['private_sect'] : (inHs ? ['private_homestead'] : (inCel || dg ? [] : ['thien_thanh', 'region_0', 'region_1', 'region_2', 'region_3', 'region_4', 'region_5', 'region_6', 'region_7', 'region_8', 'region_9']));
  const extraSolidPools = inSc ? [getSectScenery()] : (inHs ? [getHomesteadScenery()] : (inCel || dg ? [] : [_paradiseSceneryRef.props, G.groundDetails]));
  const dynamicSolidRects = activeColMaps.length ? getDynamicCollisionRectsForMaps(activeColMaps, extraSolidPools) : [];
  const baseRects = inSc ? getSectColliders() : (inHs ? getHomesteadColliders(G) : (inCel ? [] : (dg ? dg.walls : OVERWORLD_COLLIDERS)));
  const rects = dynamicSolidRects.length ? [...baseRects, ...dynamicSolidRects] : baseRects;
  const props = (inCel || inHs || inSc || dg) ? null : G.props;

  for (let i = 0; i < 7; i++) P.cd[i] = Math.max(0, (P.cd[i] || 0) - dt);
  P.ca -= dt; P.cdash -= dt; P.inv -= dt; P.buff -= dt;
  updateCombatEffects(G, dt);
  if (P.mountCombatLock > 0) P.mountCombatLock = Math.max(0, P.mountCombatLock - dt);
  updateBiomeWeather(G, dt);
  updateOpenWorldSects(G, dt);
  updateKhinhCong(G, dt);
  const flyingNow = !dg && !inCel && !inHs && !inSc && canCrossDeepSea(P);
  const basePlayerRects = inSc ? getSectColliders() : (inHs ? getHomesteadColliders(G) : (inCel ? [] : (dg ? dg.walls : (flyingNow ? OVERWORLD_FLY_COLLIDERS : OVERWORLD_COLLIDERS))));
  const playerRects = (!flyingNow && dynamicSolidRects.length) ? [...basePlayerRects, ...dynamicSolidRects] : basePlayerRects;
  const playerProps = (inCel || inHs || inSc || dg || flyingNow) ? null : G.props;
  if (P.atkAnim > 0) P.atkAnim = Math.max(0, P.atkAnim - dt);
  if (P.comboReset > 0) P.comboReset = Math.max(0, P.comboReset - dt);
  if (P.animTimer > 0) P.animTimer = Math.max(0, P.animTimer - dt);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt);

  if (!P.locomotion) P.locomotion = createLocomotionState(P.dir8 || 0);
  const mv = input.getMoveVec();
  if (mv.mag > 0.1) {
    clearClickToMoveTarget(G);
  }
  if (G.pendingNpcInteract) {
    if (mv.mag > 0.1) {
      G.pendingNpcInteract = null;
    } else {
      const tNpc = G.pendingNpcInteract;
      const dNpc = Math.hypot(tNpc.x - P.x, tNpc.y - P.y);
      if (dNpc <= 95) {
        G.pendingNpcInteract = null;
        interactWithClickableTarget(G, tNpc);
      } else {
        mv.dx = (tNpc.x - P.x) / dNpc;
        mv.dy = (tNpc.y - P.y) / dNpc;
        mv.mag = 1;
      }
    }
  } else if (mv.mag <= 0.1 && P.locomotion.clickTarget) {
    const ct = P.locomotion.clickTarget;
    const cdx = ct.x - P.x;
    const cdy = ct.y - P.y;
    const cDist = Math.hypot(cdx, cdy);
    if (cDist <= 14 || P.med || P.absorbing) {
      clearClickToMoveTarget(G);
    } else {
      mv.dx = cdx / cDist;
      mv.dy = cdy / cDist;
      mv.mag = 1;
    }
  }
  const onOverworldNow = !dg && !inCel && !inHs && !inSc;
  P.inShallowWater = !flyingNow && isPointInShallowWater(P.x, P.y, onOverworldNow);
  const shallowMult = P.inShallowWater ? SHALLOW_WATER_SPEED_MULT : 1.0;
  const isShocked = (P.shockTimer || 0) > 0;
  if (isShocked) {
    P.vx = 0;
    P.vy = 0;
    P.st = Math.min(100, P.st + 16 * dt);
  } else if (P.dt > 0) {
    P.dt -= dt;
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const prevDashX = P.x, prevDashY = P.y;
      P.x += (P.dv.x * dt) / steps;
      P.y += (P.dv.y * dt) / steps;
      resolveEntityCollisions(P, 14, mapW, mapH, playerRects, playerProps);
      if (!flyingNow) {
        enforceDeepSeaShorelineBlock(G, prevDashX, prevDashY);
        if (!dg && !inCel && !inHs && !inSc && (isPointInRiver(P.x, P.y, 6) || isPointBlockedByMountain(P.x, P.y, 10))) {
          if (!isPointInRiver(P.x, prevDashY, 6) && !isPointBlockedByMountain(P.x, prevDashY, 10)) P.y = prevDashY;
          else if (!isPointInRiver(prevDashX, P.y, 6) && !isPointBlockedByMountain(prevDashX, P.y, 10)) P.x = prevDashX;
          else { P.x = prevDashX; P.y = prevDashY; }
        }
      }
      // Strictly block BOTH walking AND flying mounts/Khinh Công from crossing Sect Perimeter Walls!
      enforceOpenWorldSectBarrier(G, prevDashX, prevDashY);
    }
  } else if (mv.mag > 0.1) {
    P.med = false;
    if (P.absorbing) { P.absorbing = null; G.say('Di chuyển làm gián đoạn hấp thụ!', 2); }
    const prevPX = P.x, prevPY = P.y;
    const envSpdMult = (!dg && !inCel && !inHs && !inSc && G.envState && Number.isFinite(G.envState.moveSpeedMult))
      ? G.envState.moveSpeedMult
      : 1.0;
    const moveSpd = playerMoveSpeed(P) * envSpdMult * shallowMult;
    P.vx = mv.dx * moveSpd;
    P.vy = mv.dy * moveSpd;
    P.x += P.vx * dt;
    P.y += P.vy * dt;
    P.face = Math.atan2(mv.dy, mv.dx);
    if (P.animTimer <= 0) {
      P.facingX = updateFacingWithHysteresis(P.facingX ?? 1, P.vx, moveSpd);
    }
    P.st = Math.min(100, P.st + 24 * dt);
    if (inCel) clampToCelestialGround(P, prevPX, prevPY);
    else {
      resolveEntityCollisions(P, 14, mapW, mapH, playerRects, playerProps);
      if (!flyingNow) {
        enforceDeepSeaShorelineBlock(G, prevPX, prevPY);
        if (!dg && !inCel && !inHs && !inSc && (isPointInRiver(P.x, P.y, 6) || isPointBlockedByMountain(P.x, P.y, 10))) {
          if (!isPointInRiver(P.x, prevPY, 6) && !isPointBlockedByMountain(P.x, prevPY, 10)) P.y = prevPY;
          else if (!isPointInRiver(prevPX, P.y, 6) && !isPointBlockedByMountain(prevPX, P.y, 10)) P.x = prevPX;
          else { P.x = prevPX; P.y = prevPY; }
        }
      }
      // Strictly block BOTH walking AND flying mounts/Khinh Công from crossing Sect Perimeter Walls!
      enforceOpenWorldSectBarrier(G, prevPX, prevPY);
    }

    // Check shallow water again after collision clamp & emit pooled ripples / dust
    P.inShallowWater = !flyingNow && isPointInShallowWater(P.x, P.y, onOverworldNow);
    const movedDist = Math.hypot(P.x - prevPX, P.y - prevPY);
    if (P.locomotion.clickTarget && movedDist < 0.25 && dt > 0.005) {
      clearClickToMoveTarget(G);
    }

    if (P.animTimer <= 0) P.animState = 'walk';
    if (!flyingNow) {
      G.stepDustTimer -= dt;
      if (G.stepDustTimer <= 0) {
        G.stepDustTimer = P.inShallowWater ? 0.16 : (P.mounted ? 0.14 : 0.20);
        if (P.inShallowWater) {
          emitShallowWaterRipple(P.x, P.y, !!P.mounted);
        } else {
          const dustTint = (P.eq && P.eq.pants && P.eq.pants.auraColor) ? P.eq.pants.auraColor : 'rgba(220, 212, 182, 0.65)';
          emitFootDust(P.x, P.y, mv.dx, mv.dy, !!P.mounted, dustTint);
        }
      }
    }
  } else {
    P.vx = 0;
    P.vy = 0;
    P.st = Math.min(100, P.st + 24 * dt);
    if (P.animTimer <= 0) P.animState = P.med || P.absorbing ? 'meditate' : 'idle';
  }

  // Advance 8-Direction State Machine, Velocity-Synced Animation & Pooled Foot/Water Effects
  const locoActualSpeed = isShocked ? 0 : (P.dt > 0 ? Math.hypot(P.dv?.x || 0, P.dv?.y || 0) : Math.hypot(P.vx || 0, P.vy || 0));
  const locoDx = P.dt > 0 ? (P.dv?.x || 0) : (mv.mag > 0.05 ? mv.dx : 0);
  const locoDy = P.dt > 0 ? (P.dv?.y || 0) : (mv.mag > 0.05 ? mv.dy : 0);
  const locoRes = stepLocomotion8Dir(P.locomotion, {
    dx: locoDx,
    dy: locoDy,
    actualSpeed: locoActualSpeed,
    dt,
    isAttacking: (P.animTimer || 0) > 0 || (P.atkAnim || 0) > 0,
    isMounted: !!P.mounted,
    isMeditating: !!(P.med || P.absorbing),
  });
  if (locoRes) P.dir8 = locoRes.dir8;
  const _movingNowForSync = (mv.mag > 0.1 || P.dt > 0);
  if (P._wasMovingForSync && !_movingNowForSync) {
    broadcastForcePosSync(G, 'stop');
  }
  P._wasMovingForSync = _movingNowForSync;
  P.locomotion.inShallowWater = !!P.inShallowWater;
  updateLocomotionParticles(dt);

  if (P.mounted) {
    const activeMount = getActiveMount(P);
    const isMovingNow = mv.mag > 0.1 || P.dt > 0;
    if (activeMount) {
      const spdBonus = activeMount.speedBonus || 0.35;
      const speedRatio = isMovingNow ? (0.85 + spdBonus * 0.75) * (P.dt > 0 ? 1.35 : 1) : 0;
      stepMountAnim(G.mountAnim, activeMount, {
        dt,
        moving: isMovingNow,
        speedRatio,
        facingX: P.facingX || (Math.cos(P.face) < 0 ? -1 : 1),
        moveDx: mv.dx,
        moveDy: mv.dy,
        x: P.x,
        feetY: P.y + 22,
        FX: G.FX,
      });
    }
    updateMountTrail(G, dt, isMovingNow);
  } else if (G.mountAnim && G.mountAnim.mountId) {
    resetMountAnimState(G.mountAnim, null);
  }
  tickPillBuffs(P, dt);
  // Emit divine weapon aura trail particles while running/attacking for +10..+15 weapons!
  const eqWpn = P.eq && P.eq.weapon;
  if (eqWpn && (eqWpn.enh || 0) >= 10 && (mv.mag > 0.1 || P.animTimer > 0)) {
    P._wpnAuraTimer = (P._wpnAuraTimer || 0) - dt;
    if (P._wpnAuraTimer <= 0) {
      const aura = getWeaponAuraProfile(eqWpn.enh);
      P._wpnAuraTimer = aura.tier >= 5 ? 0.055 : 0.095;
      const pal = aura.tier >= 5 ? ['#ff1744', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb'] : [aura.color1, aura.color2];
      G.FX.push({
        k: 'p',
        x: P.x + (P.facingX || 1) * 18 + (Math.random() - 0.5) * 12,
        y: P.y + (Math.random() - 0.5) * 14,
        vx: -(P.facingX || 1) * (24 + Math.random() * 24),
        vy: -14 + (Math.random() - 0.5) * 16,
        c: pal[(Math.random() * pal.length) | 0],
        r: aura.tier >= 5 ? 3.8 : 2.8,
        life: 0.42,
        m: 0.42,
      });
    }
  }
  G.wanted = Math.max(0, G.wanted - dt);
  regenGuard(P, dt);

  updateWildVeins(G, dt);
  tickPkKarmaOverworldEffects(G, dt);
  const activeWild = getPlayerWildVein(G);
  const inCapturedWild = activeWild && activeWild.owner === 'player';
  const inCityVein = !dg && !inCel && !inHs && !inSc && !!getActiveCityVein(P);

  const detRegen = getDetailedStats(P);
  const spiRegen = detRegen.mpRegen;
  const envMpMult = (!dg && !inCel && !inHs && !inSc && G.envState && Number.isFinite(G.envState.mpRegenMult))
    ? G.envState.mpRegenMult
    : 1.0;
  const inRecentCombat = (P._lastCombatAt || 0) > 0 && (Date.now() - P._lastCombatAt) < (COMBAT_RECENT_WINDOW_SEC * 1000);
  const pctMpRegen = (P.mmp || 120) * (inRecentCombat ? MP_REGEN_PCT_IN_COMBAT : MP_REGEN_PCT_OUT_OF_COMBAT);
  const hsRegenMult = inHs ? 2.0 : 1.0;
  const mpRate = (P.med ? (inCapturedWild ? pctMpRegen * 2.4 + spiRegen : pctMpRegen * 1.7 + spiRegen) : (pctMpRegen + spiRegen * 0.45)) * envMpMult * hsRegenMult;
  P.mp = Math.min(P.mmp, P.mp + mpRate * dt);
  if (detRegen.hpRegen > 0 && P.hp > 0 && P.hp < P.mhp && !P.isSpectating) {
    P.hp = Math.min(P.mhp, P.hp + detRegen.hpRegen * dt);
  }
  if ((P.pillToxicity || 0) > 0) {
    syncPillToxicityDetox(P);
  }
  if (P.innateTalentPendingSync && !G._innateTalentSyncing && Date.now() >= (P._innateTalentRetryAt || 0)) {
    P._innateTalentRetryAt = Date.now() + 8000;
    ensurePlayerInnateTalent(G, { showAwakeningCard: false }).catch(() => {});
  }

  if (!dg && !inCel && !inHs && !inSc) {
    const z = zoneName(P.x, P.y);
    if (z !== G.zn) {
      G.zn = z;
      if (inCity(P.x, P.y)) unlockCityAt(G, getRegionAt(P.x, P.y).id);
      else G.say(`Bạn bước vào ${z}.`, 3);
    }
    const inArenaDuel = Boolean(G.arena && G.arena.mode === 'duel');
    const safeNow = G.isSafe();
    if (safeNow !== G.wasSafe) {
      G.wasSafe = safeNow;
      if (safeNow && !inArenaDuel) { G.autoSave(); G.say('Vào khu an toàn (Đã tự động lưu).', 3); }
    }
  }

  if (P.med) {
    const hsVeinMult = getHomesteadVeinMultiplier(G);
    if (!inCapturedWild && !inHs && !inSc && G.E.some((e) => !e.dead && e.t !== 'guard' && !(e.t === 'npc' && !e.hostile) && Math.hypot(e.x - P.x, e.y - P.y) < 220)) {
      P.med = false;
      G.say('Có địch ở gần, không thể thiền!', 2);
    } else {
      const inCelVein = inCel && Math.hypot(P.x - CELESTIAL_VEIN.x, P.y - CELESTIAL_VEIN.y) < CELESTIAL_VEIN.r;
      const mult = inCelVein ? 5.0 : inCapturedWild ? WILD_VEIN_CAPTURED_MULT : (hsVeinMult > 1 ? hsVeinMult : (inCityVein ? 1.5 : 1.0));
      const envMedMult = (!dg && !inCel && !inHs && !inSc && G.envState && Number.isFinite(G.envState.meditationXpMult))
        ? G.envState.meditationXpMult
        : 1.0;
      G.gainXP(dt * 9 * mult * envMedMult * getRootBonePenalties(P).meditationMult);
      P.hp = Math.min(P.mhp, P.hp + (inCapturedWild ? 7 : inHs ? 8 : 4) * dt);
      if (inCapturedWild) {
        P._wildVeinFragmentAcc = (P._wildVeinFragmentAcc || 0) + dt;
        if (P._wildVeinFragmentAcc >= 60) {
          P._wildVeinFragmentAcc = 0;
          if (Math.random() < 0.25) {
            const frag = makeMaterial('manual_fragment', 1);
            if (addItemToBag(P, frag)) {
              G.say('✨ Thiền định tại Địa Mạch Hoang Dã kết tụ được 1 [Mảnh Công Pháp Hoang Dã]!', 4.2);
              G.scheduleDebouncedSave?.('wild_vein_fragment', 3000);
            }
          }
        }
      } else {
        P._wildVeinFragmentAcc = 0;
      }
      if ((inCityVein || (!dg && !inCel && !inHs && !inSc && Math.hypot(P.x - LINH_MACH.x, P.y - LINH_MACH.y) < LINH_MACH.r)) && (G.vt += dt) >= 1) {
        G.vt = 0; checkQuestProgress(G, 'vein');
      }
    }
  }

  if (input.btn.a || input.keys.j) playerAttack(G);
  updateRingAbsorption(G, dt);
  updateTribulation(G, dt);
  updateStallSystem(G, dt);
  updateArena(G, dt);
  if (dg) updateDungeon(G, dt);
  tickDungeonPortalScheduler(G);
  checkWorldMapWaypointArrival(G);
  updateCompanions(G, dt);
  updateSectSystem(G, dt);
  if (!dg && !inCel && !inHs && !inSc) {
    updateNpcAutonomousAI(G, dt, getAllOverworldNpcs());
  }
  updateCompanionAutoTrain(G, dt);
  tickCompanionAlchemyJobs(G, dt);

  for (let i = G.groundRings.length - 1; i >= 0; i--) {
    G.groundRings[i].life -= dt;
    if (G.groundRings[i].life <= 0) G.groundRings.splice(i, 1);
  }

  const safe = G.isSafe();
  const freezeOverworldEntities = inHs || inSc;
  if (!freezeOverworldEntities) for (const e of G.E) {
    if (e.dead) continue;
    if (!Number.isFinite(e.hp) || e.hp <= 0) {
      e.hp = 0;
      G.onEnemyKilled(e);
      continue;
    }
    if (e.armorBreak > 0) e.armorBreak = Math.max(0, e.armorBreak - dt);
    if (e.bleedTimer > 0) {
      e.bleedTimer = Math.max(0, e.bleedTimer - dt);
      e._bleedAcc = (e._bleedAcc || 0) + dt;
      if (e._bleedAcc >= 1.0) {
        e._bleedAcc = 0;
        const bDmg = Number.isFinite(Number(e.bleedDmg)) ? Math.max(1, Math.round(Number(e.bleedDmg))) : 1;
        G.hurtEnemy(e, bDmg, true, false);
        if (e.dead) continue;
      }
    }
    if (e.rooted > 0) e.rooted = Math.max(0, e.rooted - dt);
    const dxP = P.x - e.x;
    const dyP = P.y - e.y;
    if (!dg && (Math.abs(dxP) > 1400 || Math.abs(dyP) > 1400) && !e.boss) {
      e.moving = false;
      continue;
    }

    const oldX = e.x;
    const oldY = e.y;
    regenGuard(e, dt);
    const d = Math.hypot(dxP, dyP) || 1;
    const s = e.rooted > 0 ? 0 : e.sp * (e.slow > 0 ? 0.38 : 1);
    e.cd -= dt; e.cm -= dt; e.slow -= dt; e.hit -= dt;

    // Server-Authoritative Dungeon Entities: movement, aggro & attacks are driven 100% by PostgreSQL `rpc_dungeon_step_ai`!
    if (e.isServerAuthoritative) {
      continue;
    }

    if (e.t === 'guard') {
      if ((G.wanted > 0 || shouldCityGuardAttackPlayer(G)) && safe && d < 700) {
        if (d > 40) { e.x += (dxP / d) * s * 2 * dt; e.y += (dyP / d) * s * 2 * dt; }
        if (d < 48 && e.cm <= 0) { G.hurtPlayer(Math.round(12 + e.lv * 0.8), e.lv, false, e); e.cm = 0.8; }
      }
    } else if (e.t === 'npc') {
      if (e.hostile && !safe && d < 320) {
        if (d > 130) { e.x += (dxP / d) * s * 1.4 * dt; e.y += (dyP / d) * s * 1.4 * dt; }
        if (e.cd <= 0) { G.shoot(e.x, e.y, Math.atan2(dyP, dxP), 260, Math.round(4 + e.lv * 0.5), 'e', '#ce93d8', 6, e.lv); e.cd = 2.4; }
      } else {
        if ((e.wt -= dt) <= 0) {
          e.wt = 2 + Math.random() * 3;
          const a = Math.random() * Math.PI * 2;
          const v = Math.random() < 0.3 ? 0 : s;
          e.wx = Math.cos(a) * v; e.wy = Math.sin(a) * v;
        }
        e.x += e.wx * dt; e.y += e.wy * dt;
      }
    } else if (e.t === 'hd') {
      if (e.flee > 0) { e.flee -= dt; e.x -= (dxP / d) * 200 * dt; e.y -= (dyP / d) * 200 * dt; if (e.flee <= 0) e.dead = 1; continue; }
      if (e.lt > 0) { e.lt -= dt; e.x += e.lx * dt; e.y += e.ly * dt; }
      else {
        if (d > 34) { e.x += (dxP / d) * s * dt; e.y += (dyP / d) * s * dt; }
        if (e.cd <= 0 && d < 260 && d > 60) { e.lt = 0.25; e.lx = (dxP / d) * 380; e.ly = (dyP / d) * 380; e.cd = 3.1; }
      }
      if (!safe && d < 38 && e.cm <= 0) { G.hurtPlayer(Math.round(7 + e.lv * 0.9), e.lv, false, e); e.cm = 0.9; }
      if (e.hp < e.mhp * (e.duel ? 0.4 : 0.3)) {
        if (e.duel) { e.duel = 0; e.flee = 99; triggerDuelChoice(G, e); }
        else { e.flee = 3; G.say('Hắc Đao Phủ: Hôm nay tạm tha. Chúng ta còn gặp lại.', 4); checkQuestProgress(G, 'hd'); }
      }
    } else if (e.t === 'wolf') {
      const hx = (e.homeX ?? e.x) - e.x;
      const hy = (e.homeY ?? e.y) - e.y;
      const distHome = Math.hypot(hx, hy);
      const leashDist = e.boss ? 680 : 520;
      if (!dg && !inCel && (distHome > leashDist || (e.retreatTimer || 0) > 0 || (safe && distHome > 45))) {
        e._leashing = true;
      }
      if (e._leashing && !dg && !inCel) {
        if (distHome <= 36) {
          e._leashing = false;
          e.retreatTimer = 0;
        } else {
          e.x += (hx / distHome) * Math.max(s, e.sp) * 1.25 * dt;
          e.y += (hy / distHome) * Math.max(s, e.sp) * 1.25 * dt;
        }
      } else {
        if (!safe && d < 270 && d > 26) { e.x += (dxP / d) * s * dt; e.y += (dyP / d) * s * dt; }
        if (!safe && d < e.r + 18 && e.cd <= 0) { G.hurtPlayer(7 + e.lv, e.lv, false, e); e.cd = 1.1; }
      }
    } else if (!dg && !inCel && !e.arenaOpponent && ((e._leashing || (e.retreatTimer || 0) > 0 || Math.hypot((e.homeX ?? e.x) - e.x, (e.homeY ?? e.y) - e.y) > (e.boss ? 680 : 520) || (safe && Math.hypot((e.homeX ?? e.x) - e.x, (e.homeY ?? e.y) - e.y) > 45)))) {
      const hx = (e.homeX ?? e.x) - e.x;
      const hy = (e.homeY ?? e.y) - e.y;
      const distHome = Math.hypot(hx, hy);
      e._leashing = distHome > 36;
      if (distHome > 36) {
        e.x += (hx / distHome) * Math.max(s, e.sp) * 1.25 * dt;
        e.y += (hy / distHome) * Math.max(s, e.sp) * 1.25 * dt;
      } else {
        e.retreatTimer = 0;
      }
    } else if ((!safe || e.arenaOpponent) && d < 420) {
      const w = d > 190 ? 1 : d < 120 ? -1 : 0;
      e.x += ((dxP / d) * w - (dyP / d) * 0.55 * e.dir) * s * dt;
      e.y += ((dyP / d) * w + (dxP / d) * 0.55 * e.dir) * s * dt;

      if (e.bossId === 'boss_huyen_minh') {
        if (e.phase === 1 && e.hp < e.mhp * 0.66) { e.phase = 2; G.say('⚠ Huyền Minh Tử bước vào Giai đoạn 2: Hắc Hoàn Cấm Thuật!', 4); G.FX.push({ k: 'r', x: e.x, y: e.y, r: 210, c: '#ff4081', life: 0.9, m: 0.9 }); }
        else if (e.phase === 2 && e.hp < e.mhp * 0.33) { e.phase = 3; G.say('⚠ Huyền Minh Tử CUỒNG NỘ (Giai đoạn 3): Hồn Điện Diệt Thế!', 4); G.FX.push({ k: 'r', x: e.x, y: e.y, r: 250, c: '#ff1744', life: 1.0, m: 1.0 }); }
        if (e.cd <= 0) {
          const n = e.phase === 1 ? 3 : e.phase === 2 ? 5 : 7;
          for (let k = 0; k < n; k++) G.shoot(e.x, e.y, Math.atan2(dyP, dxP) + (k - (n - 1) / 2) * 0.22, 290, 12 + e.phase * 4, 'e', '#ff4081', 8, e.lv);
          e.cd = e.phase === 3 ? 1.3 : 1.7;
        }
        if (e.phase >= 2 && (e.summonCd -= dt) <= 0) {
          e.summonCd = 9;
          if (G.E.filter((x) => !x.boss && !x.dead).length < 4) G.E.push(spawnRival(e.x + (Math.random() - 0.5) * 140, e.y + (Math.random() - 0.5) * 140, 18));
        }
        if (e.phase === 3 && (e.novaCd -= dt) <= 0) {
          e.novaCd = 4.2; G.FX.push({ k: 'r', x: e.x, y: e.y, r: 190, c: '#ff1744', life: 0.7, m: 0.7 });
          if (d < 190) G.hurtPlayer(28, e.lv, false, e);
        }
      } else if (e.cd <= 0) {
        const n = e.boss ? 3 : 1;
        for (let k = 0; k < n; k++) G.shoot(e.x, e.y, Math.atan2(dyP, dxP) + (k - (n - 1) / 2) * 0.25, 270, e.boss ? 11 : 7, 'e', '#e040fb', 7, e.lv);
        e.cd = e.boss ? 1.5 : 1.9;
      }
      if (d < 55 && e.cm <= 0) { G.hurtPlayer(e.boss ? 16 : 10, e.lv, false, e); e.cm = 1.8; }
    }

    if ((e._barrierCd || 0) > 0) e._barrierCd = Math.max(0, e._barrierCd - dt);
    if ((e.retreatTimer || 0) > 0) {
      e.retreatTimer = Math.max(0, e.retreatTimer - dt);
      if (!e._leashing) {
        const hx = (e.homeX ?? e.x) - e.x;
        const hy = (e.homeY ?? e.y) - e.y;
        const hd = Math.hypot(hx, hy) || 1;
        if (hd > 30) {
          e.x += (hx / hd) * e.sp * 1.15 * dt;
          e.y += (hy / hd) * e.sp * 1.15 * dt;
        }
      }
    }
    resolveEntityCollisions(e, e.r, mapW, mapH, rects, props);
    enforceCityMonsterBarrier(G, e);
    const movedX = e.x - oldX;
    const movedY = e.y - oldY;
    e.moving = Math.hypot(movedX, movedY) > 0.25;
    if (Math.abs(movedX) > 0.15) e.facingLeft = movedX < 0;
  }

  for (let i = G.B.length - 1; i >= 0; i--) {
    const b = G.B[i];
    const prevBx = b.x;
    const prevBy = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;

    // HARD LAW: Cancel ALL Arena Duel projectiles when they reach the red dashed ring boundary!
    if (G.arena && G.arena.mode === 'duel' && !dg && !inCel && !inHs && !inSc) {
      const distArena = Math.hypot(b.x - ARENA_STAGE.x, b.y - ARENA_STAGE.y);
      if (distArena >= ARENA_STAGE.r - 10) {
        G.FX.push({ k: 'p', x: b.x, y: b.y, vx: 0, vy: 0, c: '#ff5252', r: 4, life: 0.18, m: 0.18 });
        G.B.splice(i, 1);
        continue;
      }
    }

    // HARD LAW: Hộ Sơn Trận intercepts 100% ranged projectiles crossing into an Open-World Sect from outside!
    if (!dg && !inCel && !inHs && !inSc && interceptProjectileBySectBarriers(G, b, prevBx, prevBy, getAllOpenWorldSects())) {
      G.B.splice(i, 1);
      continue;
    }

    // Faction-specific projectile trail particles (elemental colors, never hardcoded orange!)
    if (b.trail && Math.random() < 0.58) {
      const isPhoenix = b.trail === 'phoenix';
      const trailCol = b.c || (isPhoenix ? '#ff6d00' : '#80deea');
      G.FX.push({
        k: b.trail === 'wind_petal' ? 'leaf' : 'p',
        x: b.x + (Math.random() - 0.5) * 7,
        y: b.y + (Math.random() - 0.5) * 7,
        vx: -b.vx * 0.12,
        vy: -b.vy * 0.12 - (isPhoenix ? 14 : 4),
        rot: Math.random() * 6,
        c: Math.random() < 0.35 && b.c2 ? b.c2 : trailCol,
        r: isPhoenix ? 4.0 : 2.6,
        life: 0.24,
        m: 0.24,
      });
    }

    // Player energy walls intercept/reflect enemy projectiles!
    if (interceptBulletByPlayerWalls(G, b)) {
      G.B.splice(i, 1);
      continue;
    }

    let hitSomething = false;
    if (b.visualOnly || b.own === 'p_fx') {
      // Visual-only piercing beam particle
    } else if (rects.some((r) => r.kind !== 'water' && pointInRect(b.x, b.y, b.r * 0.5, r))) {
      b.life = 0; hitSomething = true;
    } else if (b.own === 'p') {
      if (!freezeOverworldEntities) {
        // Swept segment-to-circle collision from (prevBx, prevBy) -> (b.x, b.y) to eliminate fast-projectile tunneling!
        const segDx = b.x - prevBx;
        const segDy = b.y - prevBy;
        const segLenSq = segDx * segDx + segDy * segDy;
        const distToSeg = (px, py) => {
          if (segLenSq <= 0.0001) return Math.hypot(px - b.x, py - b.y);
          const t = Math.max(0, Math.min(1, ((px - prevBx) * segDx + (py - prevBy) * segDy) / segLenSq));
          return Math.hypot(px - (prevBx + t * segDx), py - (prevBy + t * segDy));
        };
        for (const e of G.E) {
          if (!e.dead && distToSeg(e.x, e.y) <= e.r + b.r + 4) {
            let finalDmg = b.d;
            if (b.stackTag && b.stackDetonate && e.skillStacks && e.skillStacks[b.stackTag] > 0) {
              const cnt = e.skillStacks[b.stackTag];
              finalDmg = Math.round(finalDmg * (1 + cnt * 0.45));
              e.skillStacks[b.stackTag] = 0;
              G.FX.push({ k: 't', x: e.x, y: e.y - 34, txt: `💥 Bạo Ấn ×${cnt}!`, c: '#ffd54a', life: 0.9, m: 0.9 });
            }
            G.hurtEnemy(e, finalDmg, false, !!b.isCrit, b.damageType || null);
            if (b.slow) e.slow = Math.max(e.slow || 0, b.slow);
            if (b.armorBreakDur) e.armorBreak = Math.max(e.armorBreak || 0, b.armorBreakDur);
            if (b.stackTag && b.stackApply > 0) {
              if (!e.skillStacks) e.skillStacks = {};
              e.skillStacks[b.stackTag] = Math.min(8, (e.skillStacks[b.stackTag] || 0) + b.stackApply);
            }
            b.life = 0; hitSomething = true; break;
          }
        }
        // Authoritative PvP / 1v1 Duel projectile contact check against valid remote players!
        if (!hitSomething && !inHs && !inSc && G.remotePlayers && G.remotePlayers.size > 0) {
          for (const rp of G.remotePlayers.values()) {
            if (distToSeg(rp.x, rp.y) <= 22 + b.r + 3 && canDealPvpDamageTo(G, rp).allowed) {
              dispatchPvpDamage(G, {
                targetUserId: rp.id,
                rawDamage: Math.max(1, Math.round(b.d || 10)),
                damageType: b.damageType || (G.sp?.damageType === 'magic' ? 'magic' : 'physical'),
                skillId: b.skillId || 'projectile',
                ccEffect: b.slow ? { slow: b.slow } : null,
                isCrit: !!b.isCrit,
                isSkill: !!b.isSkill,
              });
              b.life = 0;
              hitSomething = true;
              break;
            }
          }
        }
      }
    } else if (!freezeOverworldEntities && Math.hypot(P.x - b.x, P.y - b.y) < 13 + b.r) {
      G.hurtPlayer(b.d, b.lv); b.life = 0; hitSomething = true;
    }

    if (hitSomething && b.explode) {
      G.FX.push({ k: 'r', x: b.x, y: b.y, r: b.explode, c: b.c || '#ff7043', life: 0.35, m: 0.35 });
    }
    if (b.life <= 0) G.B.splice(i, 1);
  }

  if (!dg && !inCel && !inHs && !inSc) {
    for (const h of G.H) {
      if (h.t > 0) h.t -= dt;
      else if (Math.hypot(h.x - P.x, h.y - P.y) < 32) {
        h.t = 28; G.gainXP(18); checkQuestProgress(G, 'herb');
        G.say('Thu được Linh Thảo (+18 Tu vi).', 2); audio.playPickup();
      }
    }
  }

  if (!dg && !inCel && !G.inSect && !G.inHomestead && (G.spw += dt) > 6) {
    G.spw = 0;
    if (G.E.filter((e) => e.t === 'wolf').length < 50) {
      const curR = getRegionAt(P.x, P.y);
      G.E.push(spawnBeast(curR.id, Math.random() < 0.22));
    }
    if (!G.E.some((e) => e.boss && !e.bossId && !e.dead) && (G.bt += 6) >= 36) {
      G.bt = 0; G.E.push(spawnBossHacY());
    }
  }

  G.E = G.E.filter((e) => !e.dead);
  ensureGuardedGameArrays(G);
  enforceProjectileHardCap(G.B);
  if (G.P && (G.P.hurtFlash || 0) > 0) G.P.hurtFlash = Math.max(0, G.P.hurtFlash - dt);
  recordFrameTimingForBudget(dt, !!G.reduceFx);
  updateFX(G.FX, dt);
  syncQuickUseBar(G);
  G.mt -= dt;

  // Smooth Camera Center & Zoom Lerp (0.10x to 3.0x)
  G.cam.zoom += (G.cam.targetZoom - G.cam.zoom) * Math.min(1, dt * 10);
  const z = G.cam.zoom;
  const halfW = VW / (2 * z);
  const halfH = VH / (2 * z);
  const minCX = Math.min(mapW / 2, halfW);
  const maxCX = Math.max(mapW / 2, mapW - halfW);
  const minCY = Math.min(mapH / 2, halfH);
  const maxCY = Math.max(mapH / 2, mapH - halfH);
  const laX = P.locomotion?.lookAheadX || 0;
  const laY = P.locomotion?.lookAheadY || 0;
  const targetCX = Math.max(minCX, Math.min(maxCX, P.x + laX));
  const targetCY = Math.max(minCY, Math.min(maxCY, P.y + laY));
  G.cam.cx += (targetCX - G.cam.cx) * Math.min(1, dt * 8);
  G.cam.cy += (targetCY - G.cam.cy) * Math.min(1, dt * 8);
  G.cam.x = G.cam.cx - halfW;
  G.cam.y = G.cam.cy - halfH;
}

const loopTimingState = createLoopTimingState();
function runTabResumeCleanup() {
  return onTabResumeCleanSync(G, loopTimingState, {
    clearLocomotionParticles,
    clearBiomeWeatherTransient,
    clearSectSpeechBubbles: () => clearAllSectSpeechBubbles(getAllOpenWorldSects()),
  });
}
G.onTabResumeCleanSync = runTabResumeCleanup;
G._loopTimingState = loopTimingState;

function loop(ts) {
  requestAnimationFrame(loop);
  const step = stepMainLoopTiming(ts, loopTimingState);
  if (step.skip) return;
  if (step.resumed) {
    runTabResumeCleanup();
    renderWorld(ctx, G, VW, VH, ts / 1000);
    syncSkillButtons(G);
    return;
  }
  const dt = clampFrameDt(step.dt);
  update(dt);
  renderWorld(ctx, G, VW, VH, ts / 1000);
  syncSkillButtons(G);
}

initWorldChatUI(G);
initPcRightHudDock(G, handleAction);
bindQuickUseBar(G);

// Mobile Top-Right Drawer (#mobileMoreBtn / #mobileMoreDrawer) & Chat Toggle (#mobileChatBtn)
if (typeof document !== 'undefined') {
  const moreBtn = document.getElementById('mobileMoreBtn');
  const moreDrawer = document.getElementById('mobileMoreDrawer');
  const moreCloseBtn = document.getElementById('mobileMoreCloseBtn');
  const toolsToggleBtn = document.getElementById('mobileToolsToggleBtn');
  const toolsGrid = document.getElementById('mobileToolsGrid');
  const chatBtn = document.getElementById('mobileChatBtn');

  if (toolsToggleBtn && toolsGrid) {
    toolsToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      audio.playUI();
      const openNext = !document.body.classList.contains('mobile-tools-open');
      document.body.classList.toggle('mobile-tools-open', openNext);
      toolsGrid.hidden = !openNext;
      toolsToggleBtn.setAttribute('aria-expanded', String(openNext));
      if (openNext && moreDrawer) moreDrawer.hidden = true;
    });
  }
  if (moreBtn && moreDrawer) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      audio.playUI();
      moreDrawer.hidden = !moreDrawer.hidden;
      if (!moreDrawer.hidden) {
        document.body.classList.remove('mobile-chat-open');
        document.body.classList.remove('mobile-tools-open');
        if (toolsGrid) toolsGrid.hidden = true;
      }
    });
  }
  if (moreCloseBtn && moreDrawer) {
    moreCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.playUI();
      moreDrawer.hidden = true;
    });
  }
  if (chatBtn) {
    chatBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      audio.playUI();
      const wc = document.getElementById('worldChat');
      if (wc) wc.classList.toggle('collapsed');
      if (moreDrawer) moreDrawer.hidden = true;
      document.body.classList.remove('mobile-tools-open');
      if (toolsGrid) toolsGrid.hidden = true;
      if (toolsToggleBtn) toolsToggleBtn.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (moreDrawer && !moreDrawer.hidden && !t.closest('#mobileMoreDrawer, #mobileMoreBtn')) {
      moreDrawer.hidden = true;
    }
    if (document.body.classList.contains('mobile-tools-open') && !t.closest('#mobileToolsGrid, #mobileToolsToggleBtn')) {
      document.body.classList.remove('mobile-tools-open');
      if (toolsGrid) toolsGrid.hidden = true;
      if (toolsToggleBtn) toolsToggleBtn.setAttribute('aria-expanded', 'false');
    }
    if (document.body.classList.contains('mobile-chat-open') && !t.closest('#worldChat, #mobileChatBtn')) {
      document.body.classList.remove('mobile-chat-open');
    }
  });
}
if (typeof window !== 'undefined') window.G = G;
// Localhost-only F9 Map Layout Editor (100% disabled & invisible on Cloudflare Pages!)
initMapLayoutEditor(G, cv, () => ({ VW, VH }), { onSpatialMutated: invalidatePropSpatialGrids });
assets.loadAll();
initAutoUpdater(G);
initOtaUpdater(G);
fit();
applyControlMode(detectDefaultControlMode());

// NRO 3-Beat Online Autosave Lifecycle + Hard-Freeze Disconnect Listeners
if (typeof window !== 'undefined') {
  // Beat 1: Silent periodic autosave check (pushes every 50s when dirty via single-flight mutex)
  setInterval(() => {
    if (G && G.P && !G.networkFrozen) tickSmartSave(G);
  }, 5000);
  // Proactive session heartbeat (9s resilient single-flight; Layer 1 Realtime handles instant <1s kick)
  setInterval(() => {
    if (G && G.P && !G.networkFrozen) verifyAndResyncSession(G, { fromHeartbeat: true });
  }, SESSION_HEARTBEAT_MS);
  // Resilient mobile offline grace (ignores transient <6s 4G/Wi-Fi blips, auto-unlocks smoothly on online!)
  window.addEventListener('offline', () => {
    if (G && G.P) handleBrowserOfflineEvent(G);
  });
  window.addEventListener('online', () => {
    if (G && G.P) handleBrowserOnlineEvent(G);
  });
  // Beat 3: Keepalive flush on tab hide / pagehide / beforeunload, plus clean VFX flush + silent revision resync on return
  document.addEventListener('visibilitychange', () => {
    if (!G || !G.P) return;
    if (document.hidden) {
      onTabHideReset(G, loopTimingState);
      flushOnLeaveSave(G);
    } else {
      runTabResumeCleanup();
      resyncSessionRevisionOnReturn(G);
      verifySessionOnVisibilityReturn(G, { realtimeReconnectDelayMs: 1200 }).catch(() => {});
    }
  });
  window.addEventListener('focus', () => {
    if (!G || !G.P || G.networkFrozen) return;
    if (loopTimingState.pendingResumeSync) runTabResumeCleanup();
    resyncSessionRevisionOnReturn(G);
  });
  window.addEventListener('pagehide', () => {
    if (G && G.P) {
      if (G.dungeon?.isDungeon100) requestLeaveDungeon100Portal(G, { keepalive: true });
      if (isCombatLocked(G.P) || (G.P.pkKarma || 0) >= 100) markDisconnectGhostServer();
      flushOnLeaveSave(G);
    }
  });
  window.addEventListener('beforeunload', () => {
    if (G && G.P) {
      if (G.dungeon?.isDungeon100) requestLeaveDungeon100Portal(G, { keepalive: true });
      if (isCombatLocked(G.P) || (G.P.pkKarma || 0) >= 100) markDisconnectGhostServer();
      flushOnLeaveSave(G);
    }
  });
}
(async () => {
  // Strict APP_ONLY_MODE gate: blocks regular web browsers from booting game.js or rendering Canvas!
  const gate = await enforceAppOnlyGateIfConfigured();
  if ((typeof window !== 'undefined' && window.__DTDL_WEB_BLOCKED__) || (gate && gate.allowed === false)) {
    G.pause = true;
    return;
  }
  // 100% Online & RAM-only auth: scrub all legacy localStorage saves/tokens on boot & require Login
  purgeLegacyAuthStorage();
  purgeLegacyLocalSaves();
  await authService.logout().catch(() => {});
  showAuthScreen('login');
  requestAnimationFrame(loop);
})();

// Stage 4 (v19): Bind 4-mode Companion Command Bar (PC & Mobile 1-tap)
if (typeof document !== 'undefined') {
  const ccb = document.getElementById('companionCmdBar');
  if (ccb) {
    ccb.querySelectorAll('button[data-cmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-cmode');
        if (G && G.P) {
          setCompanionMode(G, mode);
          ccb.querySelectorAll('button[data-cmode]').forEach((b) => b.classList.toggle('active', b === btn));
        }
      });
    });
  }
}
