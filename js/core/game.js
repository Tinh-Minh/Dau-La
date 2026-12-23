import { getRootBonePenalties } from '../systems/rootBoneSystem.js';
import { rollDivineManualDrop } from '../config/divineManuals50.js';
import { rollPillRecipeDrop } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery } from '../config/furnaces.js';
import { chatService } from '../services/chatService.js';
import { ensureSkillLoadout, getEquippedSkill, openMartialArtsModal } from '../systems/skillLoadout.js';
import { updateNpcAutonomousAI } from '../systems/npcPersonality.js';
import { notifyHiddenQuestEnemyKilled } from '../systems/hiddenQuests.js';
import { getAllOverworldNpcs } from '../entities/npc.js';
import { WW, WH, realmLabel } from '../config/constants.js';
import { SOULS, APPEARANCES } from '../config/souls.js';
import { REGIONS, BUILDINGS, CITY_WALLS, CHASM_RECTS, BRIDGE_RAILS, WATER_RECTS, LINH_MACH, ML, generateOverworldProps, getRegionAt, inCity, zoneName } from '../config/worldData.js';
import { assets, getClassHeroSprite, getClassWeaponSprite, getPlayerOutfitSprite } from './assetLoader.js';
import { initMapStreamer, updateMapStreamer, getStreamStats } from './mapStreamer.js';
import { initAutoUpdater, checkForGameUpdate, promptInstallMobileApp, getAppVersionInfo } from './autoUpdater.js';
import { initOtaUpdater, checkAndApplyOtaUpdate, applyUiScale, getUiScale, toggleAppFullscreen, getOtaStatus } from './otaUpdater.js';
import { audio } from './audio.js';
import { bindInput } from './input.js';
import { resolveEntityCollisions, pointInRect } from './collision.js';
import { hasSave, saveGameState, loadGameState, clearSave } from './saveSystem.js';
import { authService } from '../services/authService.js';
import { initSupabaseCloud, getCloudStatus } from '../services/supabaseCloud.js';
import { initRealtimeMultiplayer, updateRealtimeMultiplayer, stopRealtimeMultiplayer, getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import { grantTeleportGrace } from '../services/antiCheat.js';
initSupabaseCloud();
import { openProfile } from '../systems/profileUI.js';
import { toggleMount, openMountsUI, updateMountTrail, isFlyingMounted, getActiveMount } from '../systems/mounts.js';
import { createMountAnimState, stepMountAnim, resetMountAnimState } from '../systems/mountAnimator.js';
import { makeItem, makeConsumable, makeMaterial, addItemToBag } from '../config/items.js';
import { openForgeUI, getWeaponAuraProfile } from '../systems/forging.js';
import { openAlchemyUI, tickPillBuffs } from '../systems/alchemy.js';
import { createPlayer, recalcStats, playerMoveSpeed, getDetailedStats, computeDaoHanh } from '../entities/player.js';
import { spawnBeast, spawnBossHacY, spawnGuards, spawnWanderingNPC, spawnRival, enforceCityMonsterBarrier, resetOverworldMonstersToHome } from '../entities/enemy.js';
import { CELESTIAL_W, CELESTIAL_H, CELESTIAL_VEIN, clampToCelestialGround, enterCelestialRealm, exitCelestialRealm } from '../systems/celestialRealm.js';
import { createStallState, updateStallSystem, openStallUI } from '../systems/stallSystem.js';
import { openMarketAndTradeUI, claimPendingMarketPayouts } from '../systems/tradeUI.js';
import { initWorldChatUI } from '../systems/chatUI.js';
import { createArenaState, updateArena, openArenaModal, finishPlayerArenaDuel } from '../systems/arena.js';
import { HOMESTEAD_W, HOMESTEAD_H, getHomesteadColliders, enterHomestead, exitHomestead, openHomesteadManageModal, getHomesteadVeinMultiplier } from '../systems/homestead.js';
import { startFishingMiniGame, updateInWorldFishing, pullInWorldFishing, openRodShopUI } from '../systems/lifeSkills.js';
import { bindQuickUseBar, syncQuickUseBar, triggerQuickSlot } from '../systems/quickUse.js';
import { arenaService } from '../services/arenaService.js';
import { createCompanion, updateCompanions } from '../entities/companion.js';
import { updateCompanionAutoTrain, setCompanionMode, syncActiveTrainRetinue } from '../systems/companionTrain.js';
import { tickCompanionAlchemyJobs } from '../systems/companionAlchemy.js';
import { SECT_W, SECT_H, getSectColliders, openSectModal, updateSectSystem } from '../systems/sectSystem.js';
import { openFamilyModal } from '../systems/familySystem.js';
import { spawnSpiritRingDrop } from '../entities/spiritRing.js';
import { absorbGuard, mitigate, regenGuard, playerAttack, castSkill, playerDash } from '../systems/combat.js';
import { attemptBreakthrough, updateRingAbsorption } from '../systems/cultivation.js';
import { createTribulationState, updateTribulation } from '../systems/tribulation.js';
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
import { renderWorld } from '../render/renderer.js';
import { syncSkillButtons, getMinimapRect, getMobileHudHitRects } from '../render/hud.js';
import { openWorldMapModal } from '../render/worldMap.js';
import { initUIManager, openLegacyModal, closeAllPages } from './uiManager.js';
import { openSettingsUI } from '../systems/settingsUI.js';
import { toggleKhinhCong, updateKhinhCong, canCrossDeepSea, isKhinhCongFlying, enforceDeepSeaShorelineBlock } from '../systems/khinhCong.js';
import {
  claimCloudSessionForUser,
  saveLocalSmart,
  saveNowMilestone,
  tickSmartSave,
  syncOnReconnect,
  setSmartSaveUiHandlers,
  resetSmartSaveState,
} from './smartSaveManager.js';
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
  const d = devicePixelRatio || 1;
  VW = r.width; VH = r.height;
  cv.width = VW * d; cv.height = VH * d;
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
const { solidProps, groundDetails } = generateOverworldProps();

const MIN_ZOOM = 0.1;  // 10x Zoom Out!
const MAX_ZOOM = 3.0;  // 3x Zoom In!

const G = {
  ov, menu, ui,
  soulIdx: 0, sp: SOULS[0],
  gender: 'male',
  appearanceIdx: -1, // -1 = use Class x Gender sprite; >=0 = custom Inn wardrobe skin
  appearance: null,
  P: null,
  E: [], B: [], FX: [], H: [],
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
  D: null, pause: 0, msg: '', mt: 0,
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
G.openMartialArts = () => openMartialArtsModal(G);
G.openWorldMap = (tab = null) => openWorldMapModal(G, tab);
G.openSettings = () => openSettingsUI(G);
G.showModal = (title, html, opts = {}) => openLegacyModal(G, title, html, opts);
G.closeAllPages = () => closeAllPages(G);
G.openForge = (id = null) => openForgeUI(G, id);
G.openAlchemy = () => openAlchemyUI(G);
G.openStall = () => openStallUI(G);
G.openCommissions = () => openCommissionBoardUI(G);
G.openAuction = () => openAuctionHouseUI(G);
G.openMarket = (tab = 'market') => openMarketAndTradeUI(G, tab);
G.openArena = () => openArenaModal(G);
G.openHomestead = () => (G.inHomestead ? openHomesteadManageModal(G) : (G.P?.homestead?.landTier ? enterHomestead(G) : openHomesteadManageModal(G)));
G.startFishing = () => startFishingMiniGame(G);
G.openRodShop = () => openRodShopUI(G);
G.triggerQuickSlot = (i) => triggerQuickSlot(G, i);
G.openSect = () => openSectModal(G);
G.openFamily = () => openFamilyModal(G);
G.addMaterial = (kind, qty = 1) => addItemToBag(G.P, makeMaterial(kind, qty));
G.logoutAccount = async () => {
  stopRealtimeMultiplayer();
  if (G.P) await saveNowMilestone(G, 'logout');
  resetSmartSaveState();
  await authService.logout();
  G.user = null;
  G.P = null;
  G.pause = 0;
  G.D = null;
  showAuthScreen('login');
};

function setTargetZoom(z) {
  G.cam.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  if (zoomLbl) {
    zoomLbl.textContent = G.cam.targetZoom < 0.25 ? `${G.cam.targetZoom.toFixed(2)}×` : `${G.cam.targetZoom.toFixed(1)}×`;
  }
}

G.say = (t, s = 3.5) => { G.msg = t; G.mt = s; };
G.recalc = () => { if (G.P) recalcStats(G.P); };
G.gainXP = (x) => { if (G.P) G.P.xp += x; };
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
  G.B.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, own, c, r, lv, slow, life: 1.5, ...extra });
};

G.onEnemyKilled = (e) => {
  if (!e || e.dead) return;
  e.dead = 1;
  G.gainXP(e.xp || 20);
  G.P.gold += Math.max(1, Math.round((e.xp || 20) * 0.08));
  maybeDropLoot(G, e);
  notifyHiddenQuestEnemyKilled(G, e);
  const actLabel = e.boss ? 'Hạ Boss' : 'Đánh Quái';
  rollDivineManualDrop(G, actLabel);
  rollPillRecipeDrop(G, actLabel);
  rollDivineFurnaceDiscovery(G, actLabel);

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

G.hurtEnemy = (e, rawDmg, fromComp = false, isCrit = false) => {
  // 100% spatial isolation: peaceful private maps (Gia Viên / Sơn Môn) NEVER damage overworld entities or trigger Guards!
  if (G.inHomestead || G.inSect) return 0;
  const atkLv = fromComp ? Math.max(1, G.P.lv - 1) : G.P.lv;
  const d = absorbGuard(e, mitigate(rawDmg, atkLv, e));
  e.hp -= d; e.hit = 0.14;
  audio.playHit();
  if (e.t === 'npc') e.hostile = 1;
  if (!G.dungeon && !G.inHomestead && !G.inSect && !G.inCelestialRealm && (e.t === 'npc' || e.t === 'guard') && inCity(e.x, e.y)) {
    G.wanted = 20;
    G.say('Cấm động thủ trong Thành! Lính canh đang truy bắt bạn!', 4);
  }
  G.FX.push({ k: 't', x: e.x, y: e.y - 20, txt: isCrit ? `💥${d}!` : `${d}`, c: isCrit ? '#ffd54a' : '#fff', life: isCrit ? 0.9 : 0.7, m: isCrit ? 0.9 : 0.7 });

  if (e.hp <= 0 && !e.dead) {
    G.onEnemyKilled(e);
  }
  return d;
};

G.hurtPlayer = (rawDmg, atkLv, ignoreTrib = false) => {
  const { P } = G;
  if (P.inv > 0 && !ignoreTrib) return;
  if (!ignoreTrib) {
    const st = getDetailedStats(P);
    if (Math.random() * 100 < st.dodge) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 24, txt: 'Né tránh!', c: '#80deea', life: 0.7, m: 0.7 });
      return;
    }
  }
  let d = absorbGuard(P, mitigate(rawDmg, atkLv || P.lv, P));
  if (P.pillBuffs && P.pillBuffs.def && P.pillBuffs.def.pct > 0 && P.pillBuffs.def.t > 0) {
    d = Math.max(1, Math.round(d * (1 - Math.min(0.65, P.pillBuffs.def.pct))));
  }
  P.hp -= d;
  if (!ignoreTrib) P.inv = 0.28;
  P.med = false;
  if (P.absorbing) {
    P.absorbing = null;
    G.say('Bị tấn công! Hấp thụ Hồn Hoàn bị gián đoạn!', 3);
  }
  audio.playHit();
  G.FX.push({ k: 't', x: P.x, y: P.y - 22, txt: `-${d}`, c: '#ff5252', life: 0.75, m: 0.75 });
  if (P.hp <= 0 && G.arena && G.arena.mode === 'duel') { finishPlayerArenaDuel(G, false); return; }
  if (P.hp <= 0 && !G.tribulation.active) {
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
    P.hp = P.mhp; P.mp = P.mmp;
    P.inv = 2.0; G.B = [];
    grantTeleportGrace(getSelfPlayerId(G), 3000);
    G.say('Bạn bị đánh bại và hồi sinh tại Thiên Thành.', 4);
  }
};

G.enterDungeon = (id) => {
  if (G.dungeon) return;
  G.clearCrimeAndAggro();
  resetOverworldMonstersToHome(G.E);
  G.overworldCache = { x: G.P.x, y: G.P.y, E: G.E, B: G.B, rings: G.groundRings };
  G.dungeon = buildDungeon(id);
  assets.prefetchDungeonAssets?.();
  G.E = G.dungeon.enemies;
  G.B = []; G.groundRings = [];
  G.pendingNpcInteract = null;
  if (G.P.mounted) G.P.mounted = false;
  G.P.x = G.dungeon.entry.x; G.P.y = G.dungeon.entry.y;
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.syncCompanions();
  G.say(`Đã tiến vào Bí Cảnh: ${G.dungeon.name}!`, 4);
  audio.playSkill();
};

G.exitDungeon = (toCity = false) => {
  if (!G.dungeon) return;
  const dgId = G.dungeon.id;
  const dgName = G.dungeon.name;
  const cleared = Array.isArray(G.dungeon.enemies) && G.dungeon.enemies.some((e) => e.boss && e.dead);
  const cache = G.overworldCache;
  G.dungeon = null;
  G.overworldCache = null;
  G.B = [];
  G.pendingNpcInteract = null;
  G.groundRings = cache ? cache.rings : [];
  G.E = cache ? cache.E : [];
  if (toCity) { G.P.x = 300; G.P.y = 390; }
  else if (cache) { G.P.x = cache.x; G.P.y = cache.y; }
  resetOverworldMonstersToHome(G.E);
  G.clearCrimeAndAggro();
  grantTeleportGrace(getSelfPlayerId(G), 3000);
  G.syncCompanions();
  if (cleared && dgId) {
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
  G.autoSave();
};

function spawnInitialWorld() {
  resetMonsterCamps();
  G.E = []; G.B = []; G.FX = []; G.H = []; G.groundRings = [];
  G.wildVeins = initWildVeins();
  for (let k = 0; k < 36; k++) G.E.push(spawnWanderingNPC(k < 10));
  G.E.push(...spawnGuards());
  G.E.push(spawnBossHacY());
  for (let k = 0; k < 22; k++) {
    const r = k < 12 ? REGIONS[0] : REGIONS[1];
    G.H.push({ x: r.x + 1700 + Math.random() * 1800, y: r.y + 300 + Math.random() * 2000, t: 0 });
  }
  // GTA VI-style streaming: only populate & load sprites for current region + predicted neighbors
  initMapStreamer(G);
}

function startNewGame(soulIdx, gender, charName) {
  G.soulIdx = soulIdx; G.sp = SOULS[soulIdx];
  G.gender = gender || 'male';
  G.appearanceIdx = -1;
  G.appearance = null;
  const finalName = sanitizeEntityName((charName || '').trim() || (G.user ? G.user.displayName : 'Tu Sĩ'), 'Tu Sĩ', 36);
  G.P = createPlayer(finalName);
  ensureSkillLoadout(G.P, G.sp);
  recalcStats(G.P);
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
  setTargetZoom(1.0);
  G.qi = 0; G.qs = 0; G.pr = 0; G.done = 0;
  G.spared = 0; G.hdDead = 0; G.hdn = 0; G.hdt = 0;
  G.wanted = 0; G.wasSafe = true; G.unlockedCities = [0];
  G.compTNUnlocked = false; G.compHDUnlocked = false; G.companions = [];
  G.sideActive = []; G.sideDone = []; G.dungeonsCleared = {}; G.hiddenDungeonsCleared = {}; G.thunderPillarsLit = []; G.portalStates = {}; G.inCelestialRealm = false; G.inHomestead = false; G.inSect = false; G.retinue = [];
  G.dungeon = null; G.D = null; G.pause = 0;
  G.tribulation = createTribulationState();
  G.stall = createStallState();
  G.arena = createArenaState();
  G.fishing = null; G.activeDuel = null; G.pendingNpcInteract = null; G.pkMode = 'peace'; G.partyMembers = [];
  spawnInitialWorld();
  ov.hidden = true;
  ov.classList.remove('bag-mode', 'xianxia-modal');
  G.startDialog([
    ['Mở đầu', `Chào mừng ${G.P.name} thức tỉnh Võ Hồn ${G.sp.n} (${G.gender === 'female' ? 'Nữ' : 'Nam'}). Bạn có sẵn 5 Điểm Tiềm Năng (bấm C) và Túi Đồ Tiên Hiệp (bấm I)!`],
    [ML, 'Lại đây, con. Đứng gần ta rồi bấm nút Tương tác (E) để nhận nhiệm vụ đầu tiên.'],
  ]);
  claimPendingMarketPayouts(G, true);
  arenaService.registerPlayerSnapshot({ userId: G.user ? G.user.id : 'guest_offline', displayName: G.P.name, P: G.P, soulIdx: G.soulIdx, soulName: G.sp.n, sprite: getClassHeroSprite(G.sp.id, G.gender) });
  claimCloudSessionForUser(G.user).then(() => saveNowMilestone(G, 'new_character'));
  initRealtimeMultiplayer(G);
}

function applyLoadedSaveData(data) {
  if (!data || !data.P) return;
  G.soulIdx = data.soulIdx ?? 0; G.sp = SOULS[G.soulIdx] || SOULS[0];
  G.gender = data.gender || 'male';
  G.appearanceIdx = data.appearanceIdx == null ? -1 : data.appearanceIdx;
  G.appearance = G.appearanceIdx >= 0 ? (APPEARANCES[G.appearanceIdx] || null) : null;
  G.P = createPlayer(sanitizeEntityName(data.P.name || (G.user ? G.user.displayName : 'Tu Sĩ'), 'Tu Sĩ', 36));
  Object.assign(G.P, data.P);
  ensureSkillLoadout(G.P, G.sp);
  recalcStats(G.P);
  G.cam.cx = G.P.x; G.cam.cy = G.P.y;
  setTargetZoom(1.0);
  G.qi = data.qi ?? 0; G.qs = data.qs ?? 0; G.pr = data.pr ?? 0; G.done = data.done ?? 0;
  G.spared = data.spared ?? 0; G.hdDead = data.hdDead ?? 0; G.hdn = data.hdn ?? 0;
  G.compTNUnlocked = !!data.compTNUnlocked;
  G.compHDUnlocked = !!data.compHDUnlocked;
  G.compMode = data.compMode || 'follow';
  G.sideActive = data.sideActive || [];
  G.sideDone = data.sideDone || [];
  G.dungeonsCleared = data.dungeonsCleared || {}; G.hiddenDungeonsCleared = data.hiddenDungeonsCleared || {}; G.thunderPillarsLit = Array.isArray(data.thunderPillarsLit) ? data.thunderPillarsLit : []; G.portalStates = (data.portalStates && typeof data.portalStates === 'object') ? data.portalStates : {}; ensurePortalStates(G); G.inCelestialRealm = false; G.inHomestead = false;
  G.worldClock = createWorldClockState(data.worldClock);
  if (data.P.relationships) G.P.relationships = data.P.relationships;
  if (data.P.homestead) G.P.homestead = data.P.homestead;
  if (data.P.lifeSkills) G.P.lifeSkills = data.P.lifeSkills;
  if (data.P.sect) G.P.sect = data.P.sect;
  if (data.P.family) G.P.family = data.P.family;
  G.inSect = false; G.retinue = [];
  G.unlockedCities = Array.isArray(data.unlockedCities) ? data.unlockedCities : [0];
  G.dungeon = null; G.D = null; G.pause = 0;
  G.tribulation = createTribulationState();
  G.stall = createStallState();
  G.arena = createArenaState();
  G.fishing = null; G.activeDuel = null; G.pendingNpcInteract = null; G.pkMode = 'peace'; G.partyMembers = [];
  spawnInitialWorld();
  G.syncCompanions();
  ov.hidden = true;
  ov.classList.remove('bag-mode', 'xianxia-modal');
}

setSmartSaveUiHandlers({
  onApplyPayload: (_g, payload) => {
    applyLoadedSaveData(payload);
  },
});

async function continueSavedGame() {
  const uid = G.user ? G.user.id : 'guest_offline';
  const claim = await claimCloudSessionForUser(G.user);
  let data = await loadGameState(uid);
  if (claim && claim.ok && claim.payload && (!data || (claim.payload.ts || 0) >= (data.ts || 0))) {
    data = claim.payload;
  }
  if (!data) return;
  applyLoadedSaveData(data);
  G.say(`Chào mừng ${G.P.name} trở lại Đại Lục! (${G.sp.n} · ${realmLabel(G.P.lv)})`, 3.5);
  initRealtimeMultiplayer(G);
}

let creatorGender = 'male';
let creatorSoulIdx = 0;
let creatorName = '';
let showExtraSouls = false;

function showAuthScreen(tab = 'login', errObj = null) {
  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal');
  ov.querySelector('h1').textContent = 'Đấu Tu Đại Lục';
  ov.querySelector('p').textContent = 'Đăng nhập hoặc đăng ký tài khoản Tu Sĩ (dữ liệu tách biệt độc lập cho từng tài khoản).';

  const isReg = tab === 'register';
  const errUser = errObj && errObj.field === 'username' ? errObj.error : '';
  const errPass = errObj && errObj.field === 'password' ? errObj.error : '';
  const errConf = errObj && errObj.field === 'confirm' ? errObj.error : '';

  menu.innerHTML = `
  <div class="auth-card">
    <div class="auth-tabs">
      <button type="button" data-atab="login" class="${!isReg ? '' : 'btn-sec'}">Đăng Nhập</button>
      <button type="button" data-atab="register" class="${isReg ? '' : 'btn-sec'}">Đăng Ký</button>
    </div>

    <div class="auth-field">
      <label for="authUser">Tên đăng nhập (4–20 ký tự không dấu)</label>
      <input id="authUser" type="text" autocomplete="username" placeholder="vd: hanlap2026" maxlength="20">
      <div class="auth-err">${errUser}</div>
    </div>

    ${isReg ? `
    <div class="auth-field">
      <label for="authDisplay">Tên Đạo Hiệu hiển thị (tùy chọn)</label>
      <input id="authDisplay" type="text" placeholder="vd: Hàn Lập" maxlength="24">
    </div>` : ''}

    <div class="auth-field">
      <label for="authPass">Mật khẩu (tối thiểu 6 ký tự)</label>
      <div class="auth-input-wrap">
        <input id="authPass" type="password" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="••••••">
        <button type="button" class="auth-eye" data-eye="authPass" title="Hiện/Ẩn mật khẩu">👁</button>
      </div>
      <div class="auth-err">${errPass}</div>
    </div>

    ${isReg ? `
    <div class="auth-field">
      <label for="authConf">Xác nhận mật khẩu</label>
      <div class="auth-input-wrap">
        <input id="authConf" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu">
        <button type="button" class="auth-eye" data-eye="authConf" title="Hiện/Ẩn mật khẩu">👁</button>
      </div>
      <div class="auth-err">${errConf}</div>
    </div>` : `
    <label class="auth-check">
      <input id="authRem" type="checkbox" checked> Ghi nhớ đăng nhập trên thiết bị này
    </label>`}

    <button type="button" data-submit="${isReg ? 'register' : 'login'}">${isReg ? '✨ Tạo Tài Khoản & Bắt Đầu' : '⚔ Đăng Nhập Vào Đại Lục'}</button>
    <button type="button" data-guest="1" class="btn-sec">⚡ Chơi nhanh (Khách / Offline)</button>
  </div>`;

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
    if (b.dataset.guest) {
      const res = await authService.loginGuest();
      if (res.ok) { G.user = res.user; await showPostLoginScreen(); }
      return;
    }
    if (b.dataset.submit === 'login') {
      const username = document.getElementById('authUser')?.value || '';
      const password = document.getElementById('authPass')?.value || '';
      const remember = !!document.getElementById('authRem')?.checked;
      const res = await authService.login({ username, password, remember });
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
      const res = await authService.register({ username, password, confirmPassword, displayName });
      if (!res.ok) { showAuthScreen('register', res); return; }
      G.user = res.user;
      await showPostLoginScreen();
    }
  };
}

async function showPostLoginScreen() {
  const uid = G.user ? G.user.id : 'guest_offline';
  const saved = await loadGameState(uid);
  if (saved && saved.P) {
    showCharacterSelectCard(saved);
  } else {
    creatorName = G.user ? G.user.displayName : 'Tu Sĩ';
    showTitleMenu();
  }
}

function showCharacterSelectCard(saved) {
  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal');
  ov.querySelector('h1').textContent = 'Đấu Tu Đại Lục';
  ov.querySelector('p').textContent = `Tài khoản: ${G.user ? G.user.displayName : 'Khách'} (${G.user?.username || 'khach'}) · Chế độ: ${G.controlMode === 'pc' ? 'PC' : 'Mobile'}`;

  const soul = SOULS[saved.soulIdx || 0] || SOULS[0];
  const heroKey = getPlayerOutfitSprite(saved.P, saved.gender || 'male', saved.appearanceIdx >= 0 ? APPEARANCES[saved.appearanceIdx] : null);
  const tempP = createPlayer(saved.P.name);
  Object.assign(tempP, saved.P);
  recalcStats(tempP);
  const dh = computeDaoHanh(tempP);

  menu.innerHTML = `
  <div class="auth-card">
    <div class="char-select-card">
      <img src="assets/sprites/${heroKey}.png" alt="${escapeHtml(tempP.name)}">
      <div>
        <div style="font-size:17px;font-weight:800;color:#9A6300">${escapeHtml(tempP.name)}</div>
        <div style="font-size:13px;color:#1D1409">${realmLabel(tempP.lv)} · <span style="color:#7C1D12;font-weight:700">${soul.n}</span> (${saved.gender === 'female' ? 'Nữ' : 'Nam'})</div>
        <div style="font-size:13px;color:#9A6300;font-weight:700;margin-top:3px">Đạo Hạnh: ${dh.toLocaleString('vi-VN')} · ${(saved.unlockedCities || [0]).length}/10 Thành</div>
      </div>
    </div>
    <button type="button" data-enter="1">▶ Vào Thế Giới</button>
    <div class="btn-row">
      <button type="button" data-recreate="1" class="btn-sec">Tạo lại nhân vật</button>
      <button type="button" data-logout="1" class="btn-sec">Đăng xuất</button>
    </div>
  </div>`;

  menu.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    audio.unlock(); audio.playUI();
    if (b.dataset.enter) await continueSavedGame();
    else if (b.dataset.recreate) {
      await clearSave(G.user ? G.user.id : 'guest_offline');
      creatorName = G.user ? G.user.displayName : 'Tu Sĩ';
      showTitleMenu();
    } else if (b.dataset.logout) {
      await authService.logout();
      G.user = null;
      showAuthScreen('login');
    }
  };
}

let creatorFilter = 'all';
function showTitleMenu() {
  ov.hidden = false;
  ov.classList.remove('bag-mode', 'xianxia-modal');
  ov.querySelector('h1').textContent = `Tạo Nhân Vật — 23 Môn Phái Đấu Tu Đại Lục`;
  ov.querySelector('p').textContent = `Tài khoản: ${G.user ? G.user.displayName : 'Khách'} · Chọn 1 trong ${SOULS.length} Phái độc đáo (mỗi Phái có biểu tượng, vũ khí, 6 chiêu chủ động, 2 bị động & animation riêng).`;

  const selectedSoul = SOULS[creatorSoulIdx] || SOULS[0];
  const skillsHtml = (selectedSoul.sk || []).map((sk, idx) => `<strong>Kỹ ${idx + 1}:</strong> ${sk.n} <em>(${sk.rangeLabel || ''})</em>`).join(' · ');
  const passivesHtml = (selectedSoul.passives || []).map((ps) => `<strong>${ps.n}</strong> (${ps.desc})`).join(' · ');

  let html = `<div class="auth-field" style="width:min(420px,92vw);margin:0 auto 4px">
    <label for="charNameInp">Tên Đạo Hiệu nhân vật</label>
    <input id="charNameInp" type="text" maxlength="24" value="${creatorName.replace(/"/g, '&quot;')}" placeholder="Nhập tên nhân vật...">
  </div>`;

  html += `<div class="gender-bar">
    <button data-gen="male" class="${creatorGender === 'male' ? '' : 'btn-sec'}">♂ Nhân vật Nam</button>
    <button data-gen="female" class="${creatorGender === 'female' ? '' : 'btn-sec'}">♀ Nhân vật Nữ</button>
  </div>`;

  const filters = [
    ['all', `Tất cả (${SOULS.length} Phái)`],
    ['legacy', '6 Võ Hồn Cổ Điển'],
    ['new', '17 Phái Tân Lập'],
  ];
  html += `<div class="faction-filter-bar">${filters.map(([k, lbl]) =>
    `<button data-ffilter="${k}" class="${creatorFilter === k ? '' : 'btn-sec'}">${lbl}</button>`
  ).join('')}</div>`;

  html += `<div class="class-grid faction-grid-23">`;
  for (let i = 0; i < SOULS.length; i++) {
    if (creatorFilter === 'legacy' && i >= 6) continue;
    if (creatorFilter === 'new' && i < 6) continue;
    const s = SOULS[i];
    const embKey = s.emblem || `faction_${s.id}`;
    const wpnKey = s.weaponSprite || getClassWeaponSprite(s.id);
    const sel = i === creatorSoulIdx ? ' selected' : '';
    html += `<div class="class-card${sel}" data-soul="${i}">
      <div class="preview-stage">
        <img class="emblem-prev" src="assets/sprites/${embKey}.png" alt="${s.n}">
        <img class="wpn-prev" src="assets/sprites/${wpnKey}.png" alt="Vũ khí ${s.n}">
      </div>
      <div class="c-title">${i + 1}. ${s.n}</div>
      <div class="c-desc">${s.element || ''} · ${s.weaponName || ''}<br><small style="color:#875000">${s.basicRangeLabel || ''}</small></div>
    </div>`;
  }
  html += `</div>`;

  html += `<div class="card" style="width:min(940px,95vw);text-align:left;font-size:12px">
    <div><strong style="color:#3B1E06">${selectedSoul.n}</strong> — ${selectedSoul.d}</div>
    <div style="margin-top:4px"><strong>6 Chủ Động:</strong> ${skillsHtml}</div>
    ${passivesHtml ? `<div style="margin-top:3px;color:#146630"><strong>2 Bị Động:</strong> ${passivesHtml}</div>` : ''}
  </div>`;
  html += `<div class="btn-row">
    <button data-start="1">⚔ Bắt đầu chơi (${selectedSoul.n} · ${creatorGender === 'female' ? 'Nữ' : 'Nam'})</button>
    <button data-logout="1" class="btn-sec">Đăng xuất</button>
  </div>`;

  menu.innerHTML = html;
  menu.onclick = async (e) => {
    const inp = document.getElementById('charNameInp');
    if (inp) creatorName = inp.value;

    const card = e.target.closest('.class-card');
    if (card) {
      audio.unlock(); audio.playUI();
      creatorSoulIdx = +card.dataset.soul;
      showTitleMenu();
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    audio.unlock(); audio.playUI();
    if (b.dataset.gen) { creatorGender = b.dataset.gen; showTitleMenu(); }
    else if (b.dataset.ffilter) { creatorFilter = b.dataset.ffilter; showTitleMenu(); }
    else if (b.dataset.logout) { await authService.logout(); G.user = null; showAuthScreen('login'); }
    else if (b.dataset.start) startNewGame(creatorSoulIdx, creatorGender, creatorName);
  };
}

let rawAimInput = { active: false };

function handleAction(k, extraAim = null) {
  if (['profile', 'mountsUI', 'wmap', 'qlog', 'stall', 'market', 'arena', 'homestead', 'fish', 'sect', 'family', 'martialArts', 'b', 'settings', 'ctrlMode', 'save'].includes(k)) {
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
  if (k === 'save') {
    saveNowMilestone(G, 'manual_save').then((res) => G.say(res && res.ok ? 'Đã lưu tiến trình tài khoản!' : 'Đã lưu cục bộ (chờ đồng bộ Cloud).', 2.5));
    audio.playUI(); return;
  }
  if (k === 'mute') { audio.toggleMute(); syncSkillButtons(G); return; }
  if (k === 'comp') {
    G.compMode = G.compMode === 'follow' ? 'wait' : 'follow';
    G.say(G.compMode === 'follow' ? 'Đồng đội: Theo sát & Tấn công' : 'Đồng đội: Đứng chờ', 2);
    return;
  }
  if (k === 'qlog') { openQuestLogModal(G); return; }
  if (k === 'profile') { openProfile(G); return; }
  if (k === 'martialArts') { openMartialArtsModal(G); return; }
  if (k === 'b') { openBag(G); return; }
  if (k === 'mountsUI') { openMountsUI(G); return; }
  if (k === 'stall') { G.openStall(); return; }
  if (k === 'market') { G.openMarket(); return; }
  if (k === 'arena') { G.openArena(); return; }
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
    interact(G);
  }
  else if (k === 'mount') { if (G.P.khinhCongActive) toggleKhinhCong(G, false); toggleMount(G); }
  else if (k === 'khinhcong') toggleKhinhCong(G);
  else if (k === 'm') { if (G.P.khinhCongActive) { toggleKhinhCong(G); if (G.P.khinhCongActive) return; } if (G.P.mounted) { toggleMount(G); if (G.P.mounted) return; } G.P.med = !G.P.med; G.P.absorbing = null; }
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
      const hit = findClickableNpcAt(G, wx, wy, z);
      if (hit) {
        audio.playUI();
        const dist = Math.hypot(G.P.x - hit.x, G.P.y - hit.y);
        if (dist <= 360 || G.inSect || G.inHomestead || G.isSafe()) {
          G.pendingNpcInteract = null;
          interactWithClickableTarget(G, hit);
        } else {
          G.pendingNpcInteract = hit;
          G.say(`Đang tiến lại gần ${hit.label}...`, 1.8);
        }
        return true;
      }
      G.pendingNpcInteract = null;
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
  if (!G.P || G.D || G.pause) return;
  syncAimAndMouse(dt);
  const { P, input, dungeon: dg } = G;
  updateMapStreamer(G, dt);
  updatePortalRespawns(G, dt);
  updateMonsterCampStreamer(G, dt);
  updateRealtimeMultiplayer(G, dt);
  updateWorldClock(G.worldClock, dt);
  updateInWorldFishing(G, dt);
  updateEconomy(G, dt);
  const inCel = !!G.inCelestialRealm;
  const inHs = !!G.inHomestead;
  const inSc = !!G.inSect;
  const mapW = inSc ? SECT_W : (inHs ? HOMESTEAD_W : (inCel ? CELESTIAL_W : (dg ? dg.w : WW)));
  const mapH = inSc ? SECT_H : (inHs ? HOMESTEAD_H : (inCel ? CELESTIAL_H : (dg ? dg.h : WH)));
  const rects = inSc ? getSectColliders() : (inHs ? getHomesteadColliders(G) : (inCel ? [] : (dg ? dg.walls : OVERWORLD_COLLIDERS)));
  const props = (inCel || inHs || inSc || dg) ? null : G.props;

  for (let i = 0; i < 7; i++) P.cd[i] = Math.max(0, (P.cd[i] || 0) - dt);
  P.ca -= dt; P.cdash -= dt; P.inv -= dt; P.buff -= dt;
  if (P.mountCombatLock > 0) P.mountCombatLock = Math.max(0, P.mountCombatLock - dt);
  updateKhinhCong(G, dt);
  const flyingNow = !dg && !inCel && !inHs && !inSc && canCrossDeepSea(P);
  const playerRects = inSc ? getSectColliders() : (inHs ? getHomesteadColliders(G) : (inCel ? [] : (dg ? dg.walls : (flyingNow ? OVERWORLD_FLY_COLLIDERS : OVERWORLD_COLLIDERS))));
  const playerProps = (inCel || inHs || inSc || dg || flyingNow) ? null : G.props;
  if (P.atkAnim > 0) P.atkAnim = Math.max(0, P.atkAnim - dt);
  if (P.comboReset > 0) P.comboReset = Math.max(0, P.comboReset - dt);
  if (P.animTimer > 0) P.animTimer = Math.max(0, P.animTimer - dt);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt);

  const mv = input.getMoveVec();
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
  }
  if (P.dt > 0) {
    P.dt -= dt;
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const prevDashX = P.x, prevDashY = P.y;
      P.x += (P.dv.x * dt) / steps;
      P.y += (P.dv.y * dt) / steps;
      resolveEntityCollisions(P, 14, mapW, mapH, playerRects, playerProps);
      if (!flyingNow) enforceDeepSeaShorelineBlock(G, prevDashX, prevDashY);
    }
  } else if (mv.mag > 0.1) {
    P.med = false;
    if (P.absorbing) { P.absorbing = null; G.say('Di chuyển làm gián đoạn hấp thụ!', 2); }
    const prevPX = P.x, prevPY = P.y;
    const moveSpd = playerMoveSpeed(P);
    P.vx = mv.dx * moveSpd;
    P.vy = mv.dy * moveSpd;
    P.x += P.vx * dt;
    P.y += P.vy * dt;
    P.face = Math.atan2(mv.dy, mv.dx);
    if (P.animTimer <= 0 && Math.abs(mv.dx) > 0.05) {
      P.facingX = mv.dx < 0 ? -1 : 1;
    }
    P.st = Math.min(100, P.st + 24 * dt);
    if (inCel) clampToCelestialGround(P, prevPX, prevPY);
    else {
      resolveEntityCollisions(P, 14, mapW, mapH, playerRects, playerProps);
      if (!flyingNow) enforceDeepSeaShorelineBlock(G, prevPX, prevPY);
    }

    if (P.animTimer <= 0) P.animState = 'walk';
    if (!flyingNow) {
    G.stepDustTimer -= dt;
    if (G.stepDustTimer <= 0) {
      G.stepDustTimer = 0.22;
      G.FX.push({
        k: 'dust',
        x: P.x - mv.dx * 8 + (Math.random() - 0.5) * 8,
        y: P.y + 18 + (Math.random() - 0.5) * 4,
        vx: -mv.dx * 18 + (Math.random() - 0.5) * 14,
        vy: -10 + (Math.random() - 0.5) * 8,
        r: 3.5,
        c: (P.eq && P.eq.pants && P.eq.pants.auraColor) ? P.eq.pants.auraColor : 'rgba(220, 212, 182, 0.65)',
        life: 0.36,
        m: 0.36,
      });
    }
    }
  } else {
    P.st = Math.min(100, P.st + 24 * dt);
    if (P.animTimer <= 0) P.animState = P.med || P.absorbing ? 'meditate' : 'idle';
  }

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
  const activeWild = getPlayerWildVein(G);
  const inCapturedWild = activeWild && activeWild.owner === 'player';
  const inCityVein = !dg && !inCel && !inHs && !inSc && !!getActiveCityVein(P);

  const spiRegen = getDetailedStats(P).mpRegen;
  const mpRate = P.med ? (inCapturedWild ? 22 + spiRegen : 14 + spiRegen) : (1.5 + spiRegen);
  P.mp = Math.min(P.mmp, P.mp + mpRate * dt);

  if (!dg && !inCel && !inHs && !inSc) {
    const z = zoneName(P.x, P.y);
    if (z !== G.zn) {
      G.zn = z;
      if (inCity(P.x, P.y)) unlockCityAt(G, getRegionAt(P.x, P.y).id);
      else G.say(`Bạn bước vào ${z}.`, 3);
    }
    const safeNow = G.isSafe();
    if (safeNow !== G.wasSafe) {
      G.wasSafe = safeNow;
      if (safeNow) { G.autoSave(); G.say('Vào khu an toàn (Đã tự động lưu).', 3); }
    }
  }

  if (P.med) {
    const hsVeinMult = getHomesteadVeinMultiplier(G);
    if (!inCapturedWild && !inHs && !inSc && G.E.some((e) => !e.dead && e.t !== 'guard' && !(e.t === 'npc' && !e.hostile) && Math.hypot(e.x - P.x, e.y - P.y) < 220)) {
      P.med = false;
      G.say('Có địch ở gần, không thể thiền!', 2);
    } else {
      const inCelVein = inCel && Math.hypot(P.x - CELESTIAL_VEIN.x, P.y - CELESTIAL_VEIN.y) < CELESTIAL_VEIN.r;
      const mult = inCelVein ? 5.0 : inCapturedWild ? 3.0 : (hsVeinMult > 1 ? hsVeinMult : (inCityVein ? 1.5 : 1.0));
      G.gainXP(dt * 9 * mult * getRootBonePenalties(P).meditationMult);
      P.hp = Math.min(P.mhp, P.hp + (inCapturedWild ? 7 : 4) * dt);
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

    if (e.t === 'guard') {
      if (G.wanted > 0 && safe && d < 700) {
        if (d > 40) { e.x += (dxP / d) * s * 2 * dt; e.y += (dyP / d) * s * 2 * dt; }
        if (d < 48 && e.cm <= 0) { G.hurtPlayer(Math.round(12 + e.lv * 0.8), e.lv); e.cm = 0.8; }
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
      if (!safe && d < 38 && e.cm <= 0) { G.hurtPlayer(Math.round(7 + e.lv * 0.9), e.lv); e.cm = 0.9; }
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
        if (!safe && d < e.r + 18 && e.cd <= 0) { G.hurtPlayer(7 + e.lv, e.lv); e.cd = 1.1; }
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
          if (d < 190) G.hurtPlayer(28, e.lv);
        }
      } else if (e.cd <= 0) {
        const n = e.boss ? 3 : 1;
        for (let k = 0; k < n; k++) G.shoot(e.x, e.y, Math.atan2(dyP, dxP) + (k - (n - 1) / 2) * 0.25, 270, e.boss ? 11 : 7, 'e', '#e040fb', 7, e.lv);
        e.cd = e.boss ? 1.5 : 1.9;
      }
      if (d < 55 && e.cm <= 0) { G.hurtPlayer(e.boss ? 16 : 10, e.lv); e.cm = 1.8; }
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
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;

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

    let hitSomething = false;
    if (rects.some((r) => r.kind !== 'water' && pointInRect(b.x, b.y, b.r * 0.5, r))) {
      b.life = 0; hitSomething = true;
    } else if (b.own === 'p') {
      if (!freezeOverworldEntities) {
        for (const e of G.E) {
          if (!e.dead && Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
            G.hurtEnemy(e, b.d, false, !!b.isCrit);
            if (b.slow) e.slow = Math.max(e.slow || 0, b.slow);
            b.life = 0; hitSomething = true; break;
          }
        }
      }
    } else if (!freezeOverworldEntities && Math.hypot(P.x - b.x, P.y - b.y) < 13 + b.r) {
      G.hurtPlayer(b.d, b.lv); b.life = 0; hitSomething = true;
    }

    if (hitSomething && b.explode) {
      G.FX.push({ k: 'r', x: b.x, y: b.y, r: b.explode, c: '#ff7043', life: 0.35, m: 0.35 });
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
  const targetCX = Math.max(minCX, Math.min(maxCX, P.x));
  const targetCY = Math.max(minCY, Math.min(maxCY, P.y));
  G.cam.cx += (targetCX - G.cam.cx) * Math.min(1, dt * 8);
  G.cam.cy += (targetCY - G.cam.cy) * Math.min(1, dt * 8);
  G.cam.x = G.cam.cx - halfW;
  G.cam.y = G.cam.cy - halfH;
}

let last = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (ts - last) / 1000 || 0);
  last = ts;
  update(dt);
  renderWorld(ctx, G, VW, VH, ts / 1000);
  syncSkillButtons(G);
}

initWorldChatUI(G);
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
assets.loadAll();
initAutoUpdater(G);
initOtaUpdater(G);
fit();
applyControlMode(detectDefaultControlMode());

// Smart Hybrid Save lifecycle: 60s periodic cloud sync (only when dirty), tab-hide keepalive flush, & reconnect auto-sync
if (typeof window !== 'undefined') {
  setInterval(() => {
    if (G && G.P) tickSmartSave(G);
  }, 5000);
  window.addEventListener('online', () => {
    if (G && G.P) syncOnReconnect(G);
  });
  const flushOnLeave = () => {
    if (G && G.P) saveNowMilestone(G, 'tab_hide', { keepalive: true });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushOnLeave();
  });
  window.addEventListener('pagehide', flushOnLeave);
}
(async () => {
  const existingUser = await authService.getCurrentUser();
  if (existingUser) {
    G.user = existingUser;
    await showPostLoginScreen();
  } else {
    showAuthScreen('login');
  }
})();
requestAnimationFrame(loop);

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
