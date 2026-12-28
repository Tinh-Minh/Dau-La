// ============================================================================
// 100% SERVER-AUTHORITATIVE DUNGEON & WORLD SHARED ENTITY SYNC ENGINE
// (ZERO Chrome/Client-Host Dependence — Supabase PostgreSQL = Single Source of Truth)
//
// v2.13.6 Root-Cause Hardening:
//   1. Strict Monotonic `state_seq` Reconciliation: NEVER jumps backwards (`19 -> 20`).
//   2. Sequence Gap Detector + 1.5s Lightweight Auto-Reconcile (`rpc_dungeon_room_snapshot`)
//      eliminates 43s desyncs, ghost mobs & stale `0 CH` Top Cống Hiến even on dropped WS frames!
//   3. Real Proactive Mob & Boss Damage (`handleMobAttackOnPlayer`) with percentage mitigation
//      and guaranteed floor so even high-Lv characters feel real combat pressure & sync `hp_sync`.
//   4. Instant Companion State Hydration from `dungeon_player_states.companions_json`.
// ============================================================================

import { applyServerNowSample, getSyncedServerNow, syncServerClock } from '../core/worldClock.js';
import { addItemToBag, makeItem, makeMaterial, makeRareSkillBook, materializeServerMobItemDrop, isMagicWeaponItem, WEAPON_TYPES } from '../config/items.js';
import { PILL_RECIPES_108 } from '../config/pillRecipes100.js';
import { MANUALS_300 } from '../config/manuals300.js';
import { pushLocalSystemMessage } from '../services/chatService.js';
import { publishGameNotification, clearGameNotifications } from './notificationBus.js';
import { audio } from '../core/audio.js';
import { saveNowMilestone } from '../core/smartSaveManager.js';
import { playerPhysicalDef, playerMagicDef } from '../entities/player.js';
import { addCanonicalGold, addCanonicalKnb, formatSpiritStones, formatPriceOrReward } from './currencyStore.js';
import { getActiveBuffModifiers, recordSupportContribution } from './supportBuffSystem.js';

var _transport = null; // { enterAndSync, applyAction, stepDungeonAi, getRoomSnapshot, syncPlayerCompanions, syncWorldZone, applyWorldHit }
var _roomTransport = null; // { subscribeRoom, unsubscribeRoom, broadcastRoom, broadcastAiDelta, broadcastHpSync }

let _activeRoomInstanceId = null;
let _localStateSeq = 0;
let _clientActionSeq = 0;
let _pendingHits = []; // [{ entityId, damage, hitCount, damageType, isCrit, attackerX, attackerY }]
const _pendingDmgByEntity = new Map(); // entityId -> total queued un-flushed damage
const _inFlightDmgByEntity = new Map(); // entityId -> total in-flight RPC damage
let _pendingSupportScore = 0;
let _batchTimer = null;
let _flushInFlight = false;
let _pgResyncTimer = null;
let _aiTickTimer = null;
let _aiTickInFlight = false;
let _reconcileTimer = null;
let _reconcileInFlight = false;
let _lastCompSyncAt = 0;
const _processedMobAttackKeys = new Set();
let _onFloorTransitionHook = null;
let _onPlayerDownHook = null;

export const DUNGEON_TIMEOUT_EXIT_MSG = '⏰ Hết thời gian Bí Cảnh — đã tự động truyền tống về Thiên Thành!';

export function isDungeonTimeoutPayload(res) {
  return Boolean(
    res && (
      res.expired === true
      || res.force_exit === true
      || res.reason === 'DUNGEON_TIMEOUT'
      || res.code === 'DUNGEON_TIMEOUT'
    )
  );
}

export function getUnconfirmedDamageForEntity(entityId) {
  const id = String(entityId || '');
  if (!id) return 0;
  return (Number(_pendingDmgByEntity.get(id)) || 0) + (Number(_inFlightDmgByEntity.get(id)) || 0);
}

export function getPendingServerDungeonHitCount() {
  let total = 0;
  for (const h of _pendingHits) total += Math.max(1, Number(h.hitCount) || 1);
  return total;
}

export function forceExitDungeonOnTimeout(G, payload = null) {
  if (!G || !G.dungeon) return false;
  if (G._dungeonExiting) return false;
  G._dungeonExiting = true;
  try {
    leaveServerDungeonRoom();
    if (typeof G.exitDungeon === 'function') {
      G.exitDungeon(true, { timeout: true, reason: payload?.reason || 'DUNGEON_TIMEOUT' });
    } else {
      G.dungeon = null;
      if (G.P) {
        G.P.x = 300;
        G.P.y = 390;
        G.P.isSpectating = false;
      }
    }
    publishGameNotification(G, {
      eventKey: `dg_timeout_kick:${Date.now()}`,
      text: DUNGEON_TIMEOUT_EXIT_MSG,
      kind: 'warn',
      durationMs: 5500,
    });
    return true;
  } finally {
    G._dungeonExiting = false;
  }
}

export function setServerDungeonTransport(transport) {
  _transport = transport || null;
}

export function setServerDungeonRoomTransport(transport) {
  _roomTransport = transport || null;
}

export function registerServerFloorTransitionHook(fn) {
  _onFloorTransitionHook = typeof fn === 'function' ? fn : null;
}

export function registerServerPlayerDownHook(fn) {
  _onPlayerDownHook = typeof fn === 'function' ? fn : null;
}

export function hasServerDungeonTransport() {
  return Boolean(_transport && typeof _transport.enterAndSync === 'function' && typeof _transport.applyAction === 'function');
}

export function getActiveServerRoomInstanceId() {
  return _activeRoomInstanceId;
}

export function getLocalServerDungeonStateSeq() {
  return _localStateSeq;
}

function collectSelfCompanionsForDb(G) {
  if (!G || !G.P) return [];
  const out = [];
  const pushEnt = (c, role) => {
    if (!c || c.downTimer > 0 || out.length >= 6) return;
    const spr = String(c.spriteKey || c.sprite || (c.id === 'tn' ? 'npc_tieunguyet' : c.id === 'hd' ? 'npc_lucuyen' : 'disciple_mortal')).slice(0, 48);
    out.push({
      id: String(c.id || `${role}_${out.length}`),
      name: String(c.nm || c.name || 'Đồng Hành').slice(0, 28),
      role,
      kind: c.kind || role,
      spriteKey: spr,
      sprite: spr,
      lv: Math.max(1, Math.min(120, Number(c.lv) || 1)),
      x: Math.round(Number(c.x ?? G.P.x) || 0),
      y: Math.round(Number(c.y ?? G.P.y) || 0),
      facingDir: (c.facingX || 1) < 0 ? -1 : 1,
      dir8: Number.isInteger(c.dir8) ? c.dir8 : 0,
      animState: c.animState || 'idle',
      isAttacking: Boolean((c.atkAnim || 0) > 0 || (c.animTimer || 0) > 0),
    });
  };
  if (Array.isArray(G.retinue)) {
    for (let i = 0; i < G.retinue.length; i++) pushEnt(G.retinue[i], G.retinue[i]?.kind || 'disciple');
  }
  if (Array.isArray(G.companions)) {
    for (let i = 0; i < G.companions.length; i++) pushEnt(G.companions[i], 'companion');
  }
  return out;
}

export function extractFloorObstaclesFromLayout(layout) {
  const obstacles = [];
  if (Array.isArray(layout?.walls)) {
    for (const w of layout.walls) {
      if (!w || w.w <= 0 || w.h <= 0) continue;
      // Skip thin outer border walls (already enforced by map bounds) to keep obstacle list super fast
      const isOuter = (w.x === 0 && w.y === 0 && (w.w >= (layout.w || 1200) - 2 || w.h >= (layout.h || 900) - 2))
        || (w.y >= (layout.h || 900) - 60 && w.w >= (layout.w || 1200) - 2)
        || (w.x >= (layout.w || 1200) - 60 && w.h >= (layout.h || 900) - 2);
      if (isOuter) continue;
      obstacles.push({
        x: Math.round(w.x),
        y: Math.round(w.y),
        w: Math.round(w.w),
        h: Math.round(w.h),
      });
    }
  }
  if (Array.isArray(layout?.pillars)) {
    for (const p of layout.pillars) {
      if (!p) continue;
      const pr = Math.max(20, Math.round(Number(p.r) || 30));
      obstacles.push({
        x: Math.round(p.x - pr),
        y: Math.round(p.y - pr),
        w: pr * 2,
        h: pr * 2,
      });
    }
  }
  return obstacles;
}

export function buildServerFloorConfigFromLayout(dungeonDef, layout, G = null) {
  const combatRooms = (layout?.rooms || []).filter((r) => !r.isStart && !r.isBoss).map((r) => ({
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.w),
    h: Math.round(r.h),
    cx: Math.round(r.cx),
    cy: Math.round(r.cy),
  }));
  const brCx = Math.round(layout?.bossRoom?.cx ?? 2980);
  const brCy = Math.round(layout?.bossRoom?.cy ?? 900);
  const bossRoom = layout?.bossRoom
    ? {
        x: Math.round(layout.bossRoom.x ?? (brCx - 360)),
        y: Math.round(layout.bossRoom.y ?? (brCy - 280)),
        w: Math.round(layout.bossRoom.w ?? 720),
        h: Math.round(layout.bossRoom.h ?? 560),
        cx: brCx,
        cy: brCy,
        chestX: Math.round(brCx - 170),
        chestY: Math.round(brCy + 110),
        nextGateX: Math.round(brCx + 170),
        nextGateY: Math.round(brCy - 110),
      }
    : { cx: 2980, cy: 900, chestX: 2810, chestY: 1010, nextGateX: 3150, nextGateY: 790 };
  const entry = layout?.entry
    ? { x: Math.round(layout.entry.x), y: Math.round(layout.entry.y) }
    : { x: 260, y: 900 };
  return {
    dungeonName: dungeonDef.name,
    themeLabel: dungeonDef.themeLabel || 'Bí Cảnh',
    minLv: dungeonDef.minLv || 10,
    maxLv: dungeonDef.maxLv || 35,
    mobCount: dungeonDef.mobCount || 48,
    eliteCount: dungeonDef.eliteCount || 6,
    mobSprites: Array.isArray(dungeonDef.mobSprites) ? dungeonDef.mobSprites : ['mon_wolf_dark'],
    mapW: Math.round(layout?.w || dungeonDef.mapW || 3600),
    mapH: Math.round(layout?.h || dungeonDef.mapH || 2000),
    entry,
    obstacles: extractFloorObstaclesFromLayout(layout),
    floorChests: Array.isArray(layout?.chests)
      ? layout.chests.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y), tier: Number(c.tier) || 1 }))
      : [],
    selfCompanions: G ? collectSelfCompanionsForDb(G) : [],
    combatRooms,
    bossRoom,
    floorBosses: Array.isArray(dungeonDef.floorBosses) ? dungeonDef.floorBosses.map((fb) => ({
      id: fb.id,
      name: fb.name,
      lv: fb.lv,
      sprite: fb.sprite,
      specialSkill: fb.specialSkill || null,
    })) : [],
    finalBoss: dungeonDef.finalBoss ? {
      id: dungeonDef.finalBoss.id,
      name: dungeonDef.finalBoss.name,
      lv: dungeonDef.finalBoss.lv,
      sprite: dungeonDef.finalBoss.sprite,
      specialSkills: dungeonDef.finalBoss.specialSkills || [],
    } : null,
  };
}

export function hydrateServerEntityToRenderMob(row, dungeonDef = null) {
  if (!row || !row.id) return null;
  const meta = (row.meta && typeof row.meta === 'object') ? row.meta : {};
  const isBoss = row.entity_kind === 'boss';
  const isElite = Boolean(meta.elite);
  const lv = Math.max(1, Number(row.level) || 1);
  const maxHp = Math.max(1, Number(row.max_hp) || 100);
  const hp = Math.max(0, Math.min(maxHp, Number(row.hp) || 0));
  const pDef = Math.max(0, Number(row.physical_def) || 2);
  const mDef = Math.max(0, Number(row.magic_def) || Math.round(pDef * 0.85));
  const hx = Number(row.home_x ?? row.x ?? 1200);
  const hy = Number(row.home_y ?? row.y ?? 900);
  const x = Number(row.x ?? hx);
  const y = Number(row.y ?? hy);
  const radius = Number(meta.r) || (isBoss ? 28 : (isElite ? 22 : 16));
  const spd = Number(meta.sp) || (isBoss ? 175 : (isElite ? 170 : 155));
  const atk = Number(meta.atk) || Math.max(28, Math.round(26 + lv * 4.2));

  const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    id: String(row.id),
    serverEntityId: String(row.id),
    templateId: String(row.template_id || row.id),
    isServerAuthoritative: true,
    stateVersion: Number(row.state_version) || 1,
    lastEntitySeq: Math.max(1, Number(row.entitySeq ?? row.entity_seq ?? row.state_version) || 1),
    aggroUserId: row.aggro_user_id || null,
    t: isBoss ? 'boss' : 'wolf',
    nm: String(row.name || 'Quái Bí Cảnh'),
    x,
    y,
    serverX: x,
    serverY: y,
    serverVx: Number(row.vx) || 0,
    serverVy: Number(row.vy) || 0,
    lastServerRecvMs: nowPerf,
    _posInit: true,
    homeX: hx,
    homeY: hy,
    moveSpeed: Math.max(120, Number(row.move_speed ?? meta.sp) || spd),
    visualSpeed: 0,
    animTime: 0,
    aiState: String(row.ai_state || 'idle'),
    facingLeft: Number(row.facing_dir) < 0,
    attackSeq: Number(row.attack_seq) || 0,
    attackRange: Number(row.attack_range) || (isBoss ? 240 : (isElite ? 125 : 92)),
    aggroRadius: Number(row.aggro_radius) || (isBoss || isElite ? 500 : 400),
    jiggleX: 0,
    jiggleY: 0,
    jiggleTimer: 0,
    lungeTimer: 0,
    lungeAngle: 0,
    r: radius,
    radius,
    lv,
    level: lv,
    hp,
    mhp: maxHp,
    maxHp,
    atk,
    def: pDef,
    defense: pDef,
    physicalDef: pDef,
    magicDef: mDef,
    ar: Math.max(0, Math.floor(pDef * 0.5)),
    ae: 0,
    sp: spd,
    spd,
    crit: isBoss ? 16 : (isElite ? 12 : 5),
    res: Math.min(50, Math.round(lv * 0.3)),
    elemRes: Math.min(45, Math.round((dungeonDef?.tier || 1) * 5)),
    xp: Number(meta.xp) || (isBoss ? lv * 45 : lv * 18),
    exp: Number(meta.xp) || (isBoss ? lv * 45 : lv * 18),
    gold: Number(meta.gold) || (isBoss ? lv * 20 : lv * 7),
    gq: Math.max(0, Math.round(lv * (isBoss ? 8 : (isElite ? 4 : 2)))),
    gt: 0,
    guardFlash: 0,
    elite: isElite,
    boss: isBoss,
    isFloorBoss: Boolean(isBoss && !meta.isFinalBoss),
    isFinalBoss: Boolean(isBoss && meta.isFinalBoss),
    specialSkills: Array.isArray(meta.specialSkills) ? meta.specialSkills : [],
    specialCd: 4.5,
    nextSkillIdx: 0,
    hostile: true,
    dead: row.status === 'dead' || hp <= 0 ? 1 : 0,
    cd: 0,
    cm: 0,
    slow: 0,
    hit: 0,
    sprite: String(meta.sprite || dungeonDef?.mobSprites?.[0] || 'mon_wolf_dark'),
    inDungeon: true,
    dungeon100: true,
    animPhase: (String(row.template_id || row.id).split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 0.37) % 6.28,
  };
}

export function hydrateRoomPlayerStatesToRemotePlayers(G, playerStates) {
  if (!G || !Array.isArray(playerStates) || playerStates.length === 0) return;
  if (!G.remotePlayers) G.remotePlayers = new Map();
  const selfUid = String(G.user?.id || '');
  const dgId = G.dungeon ? G.dungeon.id : null;
  const nowMs = Date.now();
  for (const ps of playerStates) {
    if (!ps || !ps.user_id) continue;
    const uid = String(ps.user_id);
    if (uid === selfUid) {
      // Enforce authoritative spectator lock even on self if server already marked us spectator!
      if (ps.is_spectator && G.dungeon && G.P) {
        G.dungeon.ghostMode = true;
        G.dungeon.revivesUsed = 3;
        G.P.isSpectating = true;
        G.P.hp = 0;
        G.P.inv = 9999;
      }
      continue;
    }
    const px = Number(ps.x);
    const py = Number(ps.y);
    const hasCoords = Number.isFinite(px) && Number.isFinite(py);
    const isSpec = Boolean(ps.is_spectator || ps.isSpectator);
    const dbPosSeq = Number(ps.pos_seq ?? ps.posSeq) || 0;
    const comps = Array.isArray(ps.companions)
      ? ps.companions.slice(0, 6).map((c) => {
          const cx = Number(c.x ?? px) || 260;
          const cy = Number(c.y ?? py) || 900;
          const spr = String(c.spriteKey || c.sprite || (c.id === 'tn' ? 'npc_tieunguyet' : c.id === 'hd' ? 'npc_lucuyen' : 'disciple_mortal'));
          return {
            ...c,
            spriteKey: spr,
            sprite: spr,
            x: cx,
            y: cy,
            tx: cx,
            ty: cy,
          };
        })
      : [];
    const existing = G.remotePlayers.get(uid);
    if (existing) {
      if (comps.length > 0 && (!Array.isArray(existing.companions) || existing.companions.length === 0)) {
        existing.companions = comps;
      }
      if (dgId && !existing.inDungeon) existing.inDungeon = dgId;
      existing.isSpectating = isSpec;
      existing.isSpectator = isSpec;
      if (isSpec) {
        existing.hp = 0;
      } else if (Number.isFinite(Number(ps.hp))) {
        existing.hp = Math.max(0, Math.round(Number(ps.hp)));
      }
      if (Number.isFinite(Number(ps.max_hp)) && Number(ps.max_hp) > 0) {
        existing.mhp = Math.max(existing.mhp || 100, Math.round(Number(ps.max_hp)));
      }
      // Background-tab position desync healer: if DB position drifts > 45px from our local remotePlayer,
      // converge cleanly (and snap immediately if > 240px such as respawn at portal!)
      if (hasCoords) {
        const curTx = Number.isFinite(existing.tx) ? existing.tx : existing.x;
        const curTy = Number.isFinite(existing.ty) ? existing.ty : existing.y;
        const drift = Math.hypot(px - curTx, py - curTy);
        const staleRealtime = !existing._lastForcePosAt || (nowMs - existing._lastForcePosAt) > 600;
        if (drift > 240 && staleRealtime) {
          existing.x = px;
          existing.y = py;
          existing.tx = px;
          existing.ty = py;
          existing._dbPosSeq = Math.max(existing._dbPosSeq || 0, dbPosSeq);
        } else if (drift > 45 && staleRealtime) {
          existing.tx = px;
          existing.ty = py;
          existing._dbPosSeq = Math.max(existing._dbPosSeq || 0, dbPosSeq);
        }
      }
      existing.lastSeen = nowMs;
    } else {
      G.remotePlayers.set(uid, {
        id: uid,
        name: String(ps.character_name || 'Tu Sĩ'),
        x: hasCoords ? px : 260,
        y: hasCoords ? py : 900,
        tx: hasCoords ? px : 260,
        ty: hasCoords ? py : 900,
        hp: isSpec ? 0 : Math.max(0, Number(ps.hp) || 1000),
        mhp: Math.max(1, Number(ps.max_hp) || 1000),
        isSpectating: isSpec,
        isSpectator: isSpec,
        _dbPosSeq: dbPosSeq,
        lv: 1,
        inDungeon: dgId,
        companions: comps,
        lastSeen: nowMs,
      });
    }
  }
}

/**
 * Deterministic patrol/chase motion helper (kept for backwards compatibility with legacy callers).
 */
export function computeDeterministicServerEntityPos(ent, G, nowMs = getSyncedServerNow()) {
  if (!ent || ent.dead) return null;
  if (Number.isFinite(ent.serverX) && Number.isFinite(ent.serverY)) {
    return { x: ent.serverX, y: ent.serverY };
  }
  const phase = ent.animPhase || 0;
  const t = (nowMs / 1000) * 0.7 + phase;
  const amp = ent.boss ? 22 : 16;
  return {
    x: ent.homeX + Math.cos(t) * amp,
    y: ent.homeY + Math.sin(t * 0.85) * (amp * 0.7),
  };
}

/**
 * Real MOBA/ARPG Damage Calculation for Server-Authoritative Dungeon Mob/Boss Attacks.
 * Replaces linear `Math.max(0, raw - def)` collapse so even high-Lv characters take genuine HP loss!
 */
export function handleMobAttackOnPlayer(G, mobAttack, attackerEnt = null) {
  const P = G?.P;
  const dg = G?.dungeon;
  if (!P || !mobAttack) return { ok: false, damage: 0 };
  if (dg?.ghostMode || P.isSpectating || (P.hp || 0) <= 0) return { ok: false, damage: 0 };
  if ((P.inv || 0) > 0 || (P.invulnerableUntilMs && getSyncedServerNow() < P.invulnerableUntilMs)) {
    return { ok: false, damage: 0, invulnerable: true };
  }
  // Safe Spawn Sanctuary guard on client too (mirrors PostgreSQL safe_spawn_radius)
  if (dg?.entry) {
    const safeR = Number(dg.safeSpawnRadius) || 240;
    const spX = Number(dg.spawnX ?? dg.entry.x) || 260;
    const spY = Number(dg.spawnY ?? dg.entry.y) || 900;
    if (Math.hypot(P.x - spX, P.y - spY) <= safeR) {
      return { ok: false, damage: 0, inSafeSpawn: true };
    }
  }

  const rawDamage = Math.max(12, Number(mobAttack.rawDamage ?? mobAttack.damage) || 28);
  const dType = mobAttack.damageType === 'magic' ? 'magic' : 'physical';
  const effectiveDef = dType === 'magic' ? playerMagicDef(P) : playerPhysicalDef(P);
  const mitigated = rawDamage * (100 / (100 + Math.max(0, effectiveDef * 0.6)));
  const maxHP = Math.max(100, Number(P.mhp) || 1000);

  let finalDamage = Math.max(
    Math.round(rawDamage * 0.15),
    Math.round(maxHP * 0.005),
    12,
    Math.round(mitigated),
  );

  // Support damage reduction / damage sharing (never collapses below realistic minimum!)
  const pSupMods = getActiveBuffModifiers(P);
  if (pSupMods.dmgReductionPct > 0) {
    finalDamage = Math.max(12, Math.round(finalDamage * Math.max(0.35, 1 - Math.min(0.65, pSupMods.dmgReductionPct))));
  }
  if (pSupMods.dmgSharePct > 0 && finalDamage > 12) {
    const shared = Math.max(1, Math.round(finalDamage * pSupMods.dmgSharePct));
    finalDamage = Math.max(12, finalDamage - shared);
    if (pSupMods.dmgShareSourceId) {
      recordSupportContribution(G, pSupMods.dmgShareSourceId, shared, 'shield');
    }
  }

  // Deduct from Shield HP first, then directly from real P.hp (NEVER swallowed to 0 by passive gq!)
  let remaining = finalDamage;
  let shieldAbs = 0;
  if ((P.shieldHp || 0) > 0 && (P.shieldTimer == null || P.shieldTimer > 0)) {
    shieldAbs = Math.min(P.shieldHp, remaining);
    P.shieldHp = Math.max(0, Math.round(P.shieldHp - shieldAbs));
    remaining = Math.max(0, remaining - shieldAbs);
    if (shieldAbs > 0 && P.shieldSourceId) {
      recordSupportContribution(G, P.shieldSourceId, shieldAbs, 'shield', P.shieldSourceName);
    }
  }

  const prevHp = Math.max(0, Math.round(Number(P.hp) || 0));
  const isImmortal = Boolean((P.undyingTimer || 0) > 0 || pSupMods.immortal);
  const nextHp = Math.max(isImmortal ? 1 : 0, prevHp - remaining);
  const hpLost = Math.max(0, prevHp - nextHp);
  P.hp = nextHp;
  P.hurtFlash = 0.26;
  P.gt = 3;
  audio.playHit?.();

  if (Array.isArray(G.FX)) {
    if (hpLost > 0) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 30, txt: `-${hpLost}`, c: '#ff3d00', life: 0.9, m: 0.9 });
    } else if (shieldAbs > 0) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 28, txt: `🛡 -${shieldAbs}`, c: '#ffe082', life: 0.75, m: 0.75 });
    }
  }

  // Immediately broadcast `hp_sync` on dungeon_room:<instanceId> so all peers see exact HP drop!
  _roomTransport?.broadcastHpSync?.(G);

  if (P.hp <= 0 && !isImmortal) {
    if (dg?.isServerAuthoritative) {
      reportServerDungeonDeath(G).catch(() => {});
    } else if (typeof _onPlayerDownHook === 'function') {
      _onPlayerDownHook(G);
    } else if (typeof G.handleDungeon100PlayerDown === 'function') {
      G.handleDungeon100PlayerDown();
    }
  }

  // Reflect damage if Tanker has active reflect stance
  if (P.reflectTimer > 0 && P.reflectPct > 0 && attackerEnt && !attackerEnt.dead && finalDamage > 0) {
    const refDmg = Math.max(1, Math.round(finalDamage * P.reflectPct));
    queueServerDungeonHit(G, attackerEnt, { damage: refDmg, damageType: 'true', isCrit: false });
  }

  return { ok: true, finalDamage, hpLost, shieldAbs, newHp: P.hp };
}

function processMobAttacksList(G, mobAttacks, byId) {
  const dg = G?.dungeon;
  if (!dg || !Array.isArray(mobAttacks) || mobAttacks.length === 0) return;
  const selfUid = String(G.user?.id || '');

  for (const atk of mobAttacks) {
    if (!atk) continue;
    const entId = String(atk.mobId || atk.entityId || '');
    if (!entId) continue;
    const key = `${entId}:${atk.attackSeq || 0}`;
    if (_processedMobAttackKeys.has(key)) continue;
    _processedMobAttackKeys.add(key);
    if (_processedMobAttackKeys.size > 400) {
      const first = _processedMobAttackKeys.values().next().value;
      if (first) _processedMobAttackKeys.delete(first);
    }

    const ent = byId.get(entId);
    const fx = Number(atk.mobX ?? atk.fromX ?? ent?.x ?? 0);
    const fy = Number(atk.mobY ?? atk.fromY ?? ent?.y ?? 0);
    const tx = Number(atk.targetX ?? fx);
    const ty = Number(atk.targetY ?? fy);
    const ang = Math.atan2(ty - fy, tx - fx);

    if (ent) {
      ent.lungeTimer = 0.26;
      ent.lungeAngle = ang;
      ent.facingLeft = Math.cos(ang) < 0;
    }

    // Vivid visible mob attack lunge/slash/beam on ALL screens in the room!
    if (Array.isArray(G.FX)) {
      if (atk.ranged || atk.isBoss) {
        G.FX.push({
          k: 'pierce_beam',
          x: fx, y: fy, x2: tx, y2: ty,
          w: atk.isBoss ? 28 : 18,
          c: atk.isBoss ? '#ff1744' : '#ff5252',
          c2: '#ffe082',
          life: 0.30, m: 0.30,
        });
      } else {
        G.FX.push({
          k: 'claw_slash',
          x: tx, y: ty, a: ang,
          step: (atk.attackSeq || 0) % 2,
          range: 58,
          c: '#ff1744', c2: '#ff8a80',
          life: 0.28, m: 0.28,
        });
      }
      for (let s = 0; s < 4; s++) {
        const sa = ang + (s - 1.5) * 0.45;
        G.FX.push({ k: 'p', x: tx, y: ty, vx: Math.cos(sa) * 125, vy: Math.sin(sa) * 125, c: '#ff5252', r: 3.2, life: 0.22, m: 0.22 });
      }
    }

    // Apply real damage to targeted player + broadcast `hp_sync`!
    if (selfUid && String(atk.targetUserId) === selfUid) {
      handleMobAttackOnPlayer(G, atk, ent || null);
    } else if (atk.targetUserId && G.remotePlayers instanceof Map) {
      const rp = G.remotePlayers.get(String(atk.targetUserId));
      if (rp) rp._hurtFlash = 0.22;
    }
  }
}

export function hydrateServerChestRow(row) {
  if (!row || !row.id) return null;
  return {
    id: String(row.id),
    instanceId: row.instanceId ? String(row.instanceId) : (row.instance_id ? String(row.instance_id) : null),
    floor: Number(row.floor) || 1,
    chestKey: String(row.chestKey || row.chest_key || row.id),
    chestType: String(row.chestType || row.chest_type || 'floor'),
    bossEntityId: row.bossEntityId || row.boss_entity_id || null,
    tier: Math.max(1, Number(row.tier) || 1),
    x: Number(row.x) || 0,
    y: Number(row.y) || 0,
    ownerUserId: row.ownerUserId ?? row.owner_user_id ?? null,
    ownerName: row.ownerName ?? row.owner_name ?? null,
    ownershipRule: String(row.ownershipRule || row.ownership_rule || 'FIRST_COME'),
    killerUserId: row.killerUserId ?? row.killer_user_id ?? null,
    killerName: row.killerName ?? row.killer_name ?? null,
    status: String(row.status || 'active'),
    opened: String(row.status || 'active') === 'claimed',
    claimedByUserId: row.claimedByUserId ?? row.claimed_by_user_id ?? null,
    claimedByName: row.claimedByName ?? row.claimed_by_name ?? null,
    bossTop3: Array.isArray(row.bossTop3) ? row.bossTop3 : [],
  };
}

export function hydrateServerChestsList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((r) => hydrateServerChestRow(r)).filter((c) => c && c.status === 'active');
}

function ingestSpawnedServerChests(G, spawnedChests) {
  const dg = G?.dungeon;
  if (!dg || !Array.isArray(spawnedChests) || spawnedChests.length === 0) return;
  if (!Array.isArray(dg.chests)) dg.chests = [];
  if (!G._announcedBossChestIds) G._announcedBossChestIds = new Set();

  for (const raw of spawnedChests) {
    const ch = hydrateServerChestRow(raw);
    if (!ch || ch.status !== 'active') continue;
    const existsIdx = dg.chests.findIndex((c) => c && String(c.id) === String(ch.id));
    if (existsIdx >= 0) dg.chests[existsIdx] = ch;
    else dg.chests.push(ch);

    if ((ch.chestType === 'boss' || ch.chestType === 'main_reward') && !G._announcedBossChestIds.has(ch.id)) {
      G._announcedBossChestIds.add(ch.id);
      const ownerNm = ch.ownerName || 'Tu Sĩ';
      const killerNm = ch.killerName || 'Tu Sĩ';
      const msg = ch.ownershipRule === 'OUTSIDE_TOP3_FALLBACK_TOP1'
        ? `🏆 [${killerNm}] ngoài Top 3 hạ gục — Rương Boss thuộc về Top 1 [${ownerNm}]!`
        : `🏆 Rương Boss thuộc về [${ownerNm}] (Top 3 & Trảm Thủ)!`;
      publishGameNotification(G, { eventKey: `boss_chest_owner:${ch.id}`, text: msg, kind: 'info', durationMs: 4800 });
    }
  }
}

export function handleIncomingDungeonChestClaimed(G, payload) {
  const dg = G?.dungeon;
  if (!dg || !payload || !payload.chestId) return false;
  if (payload.instanceId && dg.serverInstanceId && String(payload.instanceId) !== String(dg.serverInstanceId)) return false;
  const cid = String(payload.chestId);
  const seq = Number(payload.stateSeq) || 0;
  if (seq > _localStateSeq) _localStateSeq = seq;
  if (Array.isArray(dg.chests)) {
    const idx = dg.chests.findIndex((c) => c && String(c.id) === cid);
    if (idx >= 0) {
      const removed = dg.chests[idx];
      dg.chests.splice(idx, 1);
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: removed.x, y: removed.y, r: 44, c: '#ffd54a', life: 0.42, m: 0.42 });
      }
      return true;
    }
  }
  return false;
}

export async function claimServerDungeonChest(G, chest) {
  const dg = G?.dungeon;
  const P = G?.P;
  if (!dg || !P || !chest || !chest.id) return { ok: false, error: 'INVALID_INPUT' };
  if (chest._claiming) return { ok: false, error: 'IN_FLIGHT' };

  const selfUid = String(G.user?.id || '');
  const isBossOwned = (chest.chestType === 'boss' || chest.chestType === 'main_reward' || Boolean(chest.ownerUserId));
  if (isBossOwned && chest.ownerUserId && String(chest.ownerUserId) !== selfUid) {
    const lockMsg = `🔒 Rương Boss này thuộc về [${chest.ownerName || 'Chủ Rương'}]!`;
    publishGameNotification(G, { eventKey: `chest_locked:${chest.id}`, text: lockMsg, kind: 'warn', durationMs: 3200 });
    return { ok: false, error: 'CHEST_OWNED_BY_OTHER', ownerUserId: chest.ownerUserId, ownerName: chest.ownerName };
  }

  if (!_transport || typeof _transport.claimDungeonChest !== 'function') {
    return { ok: false, error: 'NO_CHEST_TRANSPORT' };
  }

  chest._claiming = true;
  try {
    const res = await _transport.claimDungeonChest({
      instanceId: dg.serverInstanceId,
      chestId: chest.id,
      characterName: P.name || 'Tu Sĩ',
    });

    if (isDungeonTimeoutPayload(res)) {
      forceExitDungeonOnTimeout(G, res);
      return res;
    }

    if (res && res.ok) {
      // Remove chest locally immediately & broadcast to all peers (<200ms vanish!)
      if (Array.isArray(dg.chests)) {
        dg.chests = dg.chests.filter((c) => c && String(c.id) !== String(chest.id));
      }
      const nextSeq = Number(res.stateSeq) || _localStateSeq;
      if (nextSeq > _localStateSeq) _localStateSeq = nextSeq;

      _roomTransport?.broadcastChestClaimed?.(dg.serverInstanceId, {
        instanceId: dg.serverInstanceId,
        chestId: chest.id,
        claimedByUserId: res.claimedByUserId || selfUid,
        claimedByName: res.claimedByName || P.name || 'Tu Sĩ',
        stateSeq: nextSeq,
      });

      // Grant strictly server-rolled independent RNG rewards into Bối Bao (NEVER fabricate missing groups!)
      const rw = res.rewards || {};
      const isEmptyChest = Boolean(res.empty_chest || rw.empty_chest);
      const isIndependentV2 = rw.rngMode === 'independent_v2' || isEmptyChest || Array.isArray(rw.materials);

      if (isEmptyChest) {
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 'r', x: chest.x, y: chest.y, r: 42, c: '#A8A29E', life: 0.45, m: 0.45 });
        }
        publishGameNotification(G, {
          eventKey: `chest_open:${chest.id}`,
          text: 'Rương cổ đã phong hóa lâu năm, bên trong trống rỗng!',
          kind: 'info',
          durationMs: 4200,
        });
        audio.playUI?.();
        G.checkQuestProgress?.('chest');
        try { await (typeof G.flushSaveNow === 'function' ? G.flushSaveNow() : saveNowMilestone(G, 'dungeon_chest_claimed')); } catch { /* ignore */ }
        return res;
      }

      const lootParts = [];
      const stoneCurr = rw.stoneCurrency || (Number(rw.thuongPham) > 0 ? 'thuong_pham' : Number(rw.haPham) > 0 ? 'ha_pham' : null);
      const stoneAmt = Math.max(0, Math.floor(Number(rw.stoneAmount ?? (stoneCurr === 'thuong_pham' ? rw.thuongPham : rw.haPham)) || 0));
      const goldTotal = Math.max(0, Math.floor(Number(rw.gold ?? (stoneCurr === 'thuong_pham' ? stoneAmt * 100 : stoneAmt)) || 0));
      if (goldTotal > 0) {
        addCanonicalGold(P, goldTotal, 'dungeon_chest_claimed');
        lootParts.push(`+${stoneCurr && stoneAmt > 0 ? formatPriceOrReward(stoneAmt, stoneCurr) : formatPriceOrReward(goldTotal)}`);
      }

      const diamonds = Math.max(0, Math.floor(Number(rw.diamonds) || 0));
      if (diamonds > 0 && (chest.chestType === 'boss' || chest.chestType === 'main_reward')) {
        addCanonicalKnb(P, diamonds, 'dungeon_boss_chest_diamond');
        lootParts.push(`💎+${diamonds} Kim Cương`);
      }

      if (isIndependentV2) {
        // Group 2: Common Materials / Herbs / Trash
        const mats = Array.isArray(rw.materials) ? rw.materials : [];
        for (const mSpec of mats) {
          if (!mSpec || !mSpec.kind) continue;
          const matIt = makeMaterial(mSpec.kind, Math.max(1, Number(mSpec.qty) || 1));
          if (matIt) {
            addItemToBag(P, matIt);
            G.recordBountyMaterial?.(mSpec.kind, Math.max(1, Number(mSpec.qty) || 1));
            lootParts.push(`${matIt.n} ×${matIt.stack || 1}`);
          }
        }

        // Group 3: Martial Manual OR Pill Recipe (20% independent roll)
        if (rw.manualOrRecipe && typeof rw.manualOrRecipe === 'object') {
          if (rw.manualOrRecipe.category === 'pill_recipe' && Array.isArray(PILL_RECIPES_108) && PILL_RECIPES_108.length) {
            const rec = PILL_RECIPES_108[Math.floor(Math.random() * PILL_RECIPES_108.length) % PILL_RECIPES_108.length];
            const recipeItem = {
              id: `pr_${rec.id}_${Date.now().toString(36)}`,
              n: `Đan Phương: ${rec.name}`,
              s: 'consumable',
              k: 'pill_recipe',
              kind: 'pill_recipe',
              recipeId: rec.id,
              t: Math.min(3, Math.max(1, Number(rw.manualOrRecipe.tier) || 1)),
              icon: 'ico_scroll',
              stack: 1,
              price: 40,
            };
            addItemToBag(P, recipeItem);
            lootParts.push(`📜 ${recipeItem.n}`);
          } else if (Array.isArray(MANUALS_300) && MANUALS_300.length) {
            const man = MANUALS_300[Math.floor(Math.random() * MANUALS_300.length) % MANUALS_300.length];
            const manualItem = {
              id: `man_${man.id}_${Date.now().toString(36)}`,
              n: `Công Pháp: ${man.name}`,
              s: 'manual',
              k: 'manual',
              kind: 'manual',
              manualId: man.id,
              t: Math.min(3, Math.max(1, Number(rw.manualOrRecipe.tier) || 1)),
              icon: 'ico_scroll',
              stack: 1,
              price: 45,
            };
            addItemToBag(P, manualItem);
            lootParts.push(`📘 ${manualItem.n}`);
          }
        }

        // Group 4: Weapon OR Equipment (5% independent roll; B1-B4 max Rare t=2, B5 Rare..Divine t=2..5)
        if (rw.equipment && typeof rw.equipment === 'object') {
          const eqTier = Math.max(0, Math.min(5, Number(rw.equipment.tier) || 0));
          const isWep = rw.equipment.kind === 'weapon';
          const wType = isWep ? WEAPON_TYPES[Math.floor(Math.random() * WEAPON_TYPES.length) % WEAPON_TYPES.length] : null;
          const gear = makeItem(eqTier, isWep ? 'weapon' : null, wType, {
            lv: P.lv || Math.max(1, eqTier * 18),
            allowSet: eqTier >= 2,
            setChance: eqTier >= 4 ? 0.85 : eqTier >= 2 ? 0.55 : 0,
          });
          if (gear && isMagicWeaponItem(gear) && gear.stats) {
            gear.stats.physicalPower = 0;
            gear.stats.atk = 0;
          }
          const addedGear = addItemToBag(P, gear);
          lootParts.push(addedGear ? `⚔️ ${gear.n}` : `⚔️ ${gear.n} (Túi đầy)`);
        }
      } else {
        // Backward compatibility fallback for legacy payload shape
        const pills = Math.max(0, Number(rw.pills) || 0);
        const stones = Math.max(0, Number(rw.stones) || 0);
        const herbs = Math.max(0, Number(rw.herbs) || 0);
        P.pot = (P.pot || 0) + pills;
        if (stones > 0) { addItemToBag(P, makeMaterial('enhance_stone', stones)); lootParts.push(`${stones} Đá Cường Hóa`); }
        if (herbs > 0) addItemToBag(P, makeMaterial(chest.tier >= 4 ? 'herb_10000' : 'herb_1000', herbs));
        if (rw.itemTier != null) {
          const gear = makeItem(Math.max(0, Number(rw.itemTier) || 0), null, null, { lv: P.lv || 10 });
          addItemToBag(P, gear);
          lootParts.push(gear.n);
        }
      }

      if (rw.rareSkillDrop?.ok && rw.rareSkillDrop?.dropped && rw.rareSkillDrop?.skillId === 'summon_skeleton') {
        const book = makeRareSkillBook('summon_skeleton');
        if (book) { addItemToBag(P, book); lootParts.push(`💀 ${book.n}`); }
      }

      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: chest.x, y: chest.y, r: 52, c: diamonds > 0 ? '#80d8ff' : '#ffd54a', life: 0.5, m: 0.5 });
      }
      const lootMsg = `🎁 Mở ${chest.chestType === 'floor' ? 'Rương Báu' : 'Rương Boss'}: ${lootParts.join(' · ') || 'Không có vật phẩm'}!`;
      publishGameNotification(G, { eventKey: `chest_open:${chest.id}`, text: lootMsg, kind: 'success', durationMs: 4200 });
      audio.playPickup?.();
      G.checkQuestProgress?.('chest');
      try { await (typeof G.flushSaveNow === 'function' ? G.flushSaveNow() : saveNowMilestone(G, 'dungeon_chest_claimed')); } catch { /* ignore */ }
      return res;
    }

    if (res?.error === 'CHEST_ALREADY_CLAIMED') {
      if (Array.isArray(dg.chests)) {
        dg.chests = dg.chests.filter((c) => c && String(c.id) !== String(chest.id));
      }
      const msg = `Rương này đã được [${res.claimedByName || 'người khác'}] mở mất rồi!`;
      publishGameNotification(G, { eventKey: `chest_gone:${chest.id}`, text: msg, kind: 'warn', durationMs: 3200 });
      return res;
    }

    if (res?.error === 'CHEST_OWNED_BY_OTHER') {
      chest.ownerUserId = res.ownerUserId || chest.ownerUserId;
      chest.ownerName = res.ownerName || chest.ownerName;
      const msg = `🔒 Rương Boss này thuộc về [${chest.ownerName || 'Chủ Rương'}]!`;
      publishGameNotification(G, { eventKey: `chest_locked:${chest.id}`, text: msg, kind: 'warn', durationMs: 3200 });
      return res;
    }

    return res || { ok: false, error: 'CLAIM_FAILED' };
  } finally {
    chest._claiming = false;
  }
}

export async function reportServerDungeonDeath(G) {
  const dg = G?.dungeon;
  const P = G?.P;
  if (!dg || !P) return { ok: false, skipped: true };
  if (dg.ghostMode || P.isSpectating) {
    P.hp = 0;
    P.isSpectating = true;
    return { ok: true, isSpectator: true, revivesLeft: 0 };
  }
  if (dg._deathProcessing) return { ok: true, deferred: true };
  dg._deathProcessing = true;
  try {
    let res = null;
    if (dg.isServerAuthoritative && dg.serverInstanceId && _transport && typeof _transport.reportDungeonDeath === 'function') {
      res = await _transport.reportDungeonDeath({
        instanceId: dg.serverInstanceId,
        floor: dg.floor,
      });
    }
    if (res && res.ok) {
      const nextSeq = Number(res.stateSeq) || _localStateSeq;
      if (nextSeq > _localStateSeq) _localStateSeq = nextSeq;
      const revLeft = Math.max(0, Number(res.revivesLeft) || 0);
      dg.revivesUsed = Math.max(0, Math.min(3, 3 - revLeft));
      if (res.isSpectator) {
        dg.ghostMode = true;
        P.isSpectating = true;
        P.hp = 0;
        P.inv = 9999;
        P.invulnerableUntilMs = 0;
        _pendingHits = [];
        publishGameNotification(G, {
          eventKey: `dg_spectator:${dg.serverInstanceId || dg.id}`,
          text: '👻 Đã hết 3 lượt hồi sinh — chuyển sang Tiên Hồn Quan Sát (khóa tấn công, giữ nguyên Cống Hiến!).',
          kind: 'warn',
          durationMs: 4800,
        });
      } else {
        dg.ghostMode = false;
        P.isSpectating = false;
        const sx = Number(res.spawnX ?? dg.spawnX ?? dg.entry?.x) || 260;
        const sy = Number(res.spawnY ?? dg.spawnY ?? dg.entry?.y) || 900;
        P.x = sx;
        P.y = sy;
        P.hp = Math.max(1, Math.round(Number(P.mhp) || 1000));
        P.mp = Math.max(0, Math.round(Number(P.mmp) || 100));
        P.inv = 3.0;
        P.invulnerableUntilMs = Number(res.invulnerableUntilMs) || (getSyncedServerNow() + 3000);
        if (G.cam) { G.cam.cx = sx; G.cam.cy = sy; }
        publishGameNotification(G, {
          eventKey: `dg_respawn:${dg.serverInstanceId || dg.id}:${dg.floor}:${revLeft}`,
          text: `✨ Đã hồi sinh tại Cổng An Toàn Tầng ${dg.floor}/${dg.maxFloors} (miễn thương 3s · còn ${revLeft}/3 lượt)!`,
          kind: 'info',
          durationMs: 3800,
        });
      }
      // Clear local aggro indicator on mobs chasing us & immediately force-sync position + HP + spectator state!
      const selfUid = String(G.user?.id || '');
      for (const e of (dg.enemies || [])) {
        if (e && String(e.aggroUserId || '') === selfUid) {
          e.aggroUserId = null;
          e.aiState = 'return';
        }
      }
      _roomTransport?.broadcastForcePosSync?.(G, res.isSpectator ? 'spectator' : 'respawn');
      _roomTransport?.broadcastHpSync?.(G);
      return res;
    }
    // Fallback if offline/non-server-auth test
    if (typeof _onPlayerDownHook === 'function') {
      _onPlayerDownHook(G);
    }
    return res || { ok: false, error: 'REPORT_DEATH_FAILED' };
  } finally {
    dg._deathProcessing = false;
  }
}

export async function syncServerDungeonOnEnter(G, dungeonDef, cycleKey, layout) {
  if (!G || !G.P || !dungeonDef) return { ok: false, error: 'Thiếu dữ liệu phó bản.' };
  if (!hasServerDungeonTransport()) {
    return { ok: false, code: 'NO_SERVER_TRANSPORT', error: 'Chưa kết nối máy chủ phó bản.' };
  }
  const floorConfig = buildServerFloorConfigFromLayout(dungeonDef, layout, G);
  const t0 = Date.now();
  const res = await _transport.enterAndSync({
    dungeonSeq: dungeonDef.seq,
    cycleKey,
    tier: dungeonDef.tier,
    maxFloors: dungeonDef.floors,
    floorConfig,
    characterName: G.P.name || 'Tu Sĩ',
  });
  const t1 = Date.now();
  if (isDungeonTimeoutPayload(res)) {
    G.say?.('⏰ Bí Cảnh này đã hết thời gian!', 3.8);
    return {
      ok: false,
      expired: true,
      force_exit: true,
      reason: 'DUNGEON_TIMEOUT',
      code: 'DUNGEON_TIMEOUT',
      error: res.error || 'Bí Cảnh đã hết thời gian!',
    };
  }
  if (!res || !res.ok || !res.instance) {
    return res || { ok: false, code: 'SYNC_FAILED', error: 'Không đồng bộ được trạng thái phó bản từ máy chủ.' };
  }
  if (Number.isFinite(Number(res.serverNowMs))) {
    applyServerNowSample(Number(res.serverNowMs), t0, t1);
  }
  const entities = (Array.isArray(res.entities) ? res.entities : [])
    .map((row) => hydrateServerEntityToRenderMob(row, dungeonDef))
    .filter(Boolean);

  _activeRoomInstanceId = String(res.instance.id);
  _localStateSeq = Math.max(1, Number(res.stateSeq ?? res.instance.state_seq ?? res.instance.instance_version) || 1);
  _clientActionSeq = 0;
  _processedMobAttackKeys.clear();
  _pendingHits = [];
  _pendingDmgByEntity.clear();
  _inFlightDmgByEntity.clear();
  _pendingSupportScore = 0;
  if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }
  _roomTransport?.subscribeRoom?.(_activeRoomInstanceId);
  if (Array.isArray(res.playerStates)) {
    hydrateRoomPlayerStatesToRemotePlayers(G, res.playerStates);
  }

  // 3-Sample NTP Server Clock calibration immediately on dungeon entry!
  syncServerClock().catch(() => {});
  const expiresAtMs = Number(
    res.expiresAtMs
    ?? (res.instance?.expires_at ? Date.parse(res.instance.expires_at) : 0)
  ) || (getSyncedServerNow() + 45 * 60 * 1000);

  return {
    ok: true,
    created: !!res.created,
    stateSeq: _localStateSeq,
    currentFloor: Number(res.currentFloor ?? res.instance?.current_floor) || 1,
    maxFloors: Number(res.maxFloors ?? res.instance?.max_floors ?? dungeonDef.floors) || 8,
    unlockedMaxFloor: Math.max(1, Number(res.unlockedMaxFloor ?? res.instance?.unlocked_max_floor) || 1),
    clearedFloors: Array.isArray(res.clearedFloors) ? res.clearedFloors : (Array.isArray(res.instance?.cleared_floors) ? res.instance.cleared_floors : []),
    nextPortalUnlocked: Boolean(res.nextPortalUnlocked),
    prevPortalEnabled: Boolean(res.prevPortalEnabled),
    exitPortalEnabled: false,
    finalExitUnlocked: Boolean(res.finalExitUnlocked),
    expiresAtMs,
    spawnX: Number(res.spawnX ?? res.instance?.spawn_x ?? layout?.entry?.x) || 260,
    spawnY: Number(res.spawnY ?? res.instance?.spawn_y ?? layout?.entry?.y) || 900,
    safeSpawnRadius: Number(res.safeSpawnRadius ?? res.instance?.safe_spawn_radius) || 240,
    selfPlayerState: res.selfPlayerState || null,
    instance: res.instance,
    entities,
    deadEntityIds: Array.isArray(res.deadEntityIds) ? res.deadEntityIds : [],
    activeChests: hydrateServerChestsList(res.activeChests),
    claimedChestIds: Array.isArray(res.claimedChestIds) ? res.claimedChestIds : [],
    contributions: Array.isArray(res.contributions) ? res.contributions : [],
    playerStates: Array.isArray(res.playerStates) ? res.playerStates : [],
    serverNowMs: Number(res.serverNowMs) || getSyncedServerNow(),
  };
}

/**
 * Manual 2-Way Floor Navigation (`N -> N+1` via Next-Floor Gate OR `N -> N-1` via Return Gate).
 * Calls `rpc_dungeon_change_floor` on PostgreSQL — NEVER respawns killed bosses/mobs or claimed chests!
 */
export async function changeServerDungeonFloor(G, targetFloor, layout) {
  const dg = G?.dungeon;
  if (!dg || !dg.isServerAuthoritative || !dg.serverInstanceId) {
    return { ok: false, code: 'NO_ACTIVE_INSTANCE', error: 'Không có phòng Bí Cảnh trực tuyến.' };
  }
  if (!_transport || typeof _transport.changeFloor !== 'function') {
    return { ok: false, code: 'NO_CHANGE_FLOOR_TRANSPORT', error: 'Chưa kết nối hàm chuyển tầng máy chủ.' };
  }
  // Flush pending hits cleanly before leaving current floor
  try { await flushServerDungeonActions(G); } catch { /* ignore */ }

  const floorConfig = layout ? buildServerFloorConfigFromLayout(dg.dungeonDef, layout, G) : null;
  const t0 = Date.now();
  const res = await _transport.changeFloor({
    instanceId: dg.serverInstanceId,
    targetFloor: Number(targetFloor),
    floorConfig,
  });
  const t1 = Date.now();
  if (isDungeonTimeoutPayload(res)) {
    forceExitDungeonOnTimeout(G, res);
    return res;
  }
  if (!res || !res.ok || !res.instance) {
    return res || { ok: false, code: 'CHANGE_FLOOR_FAILED', error: 'Không thể chuyển tầng lúc này.' };
  }
  if (Number.isFinite(Number(res.serverNowMs))) {
    applyServerNowSample(Number(res.serverNowMs), t0, t1);
  }
  const entities = (Array.isArray(res.entities) ? res.entities : [])
    .map((row) => hydrateServerEntityToRenderMob(row, dg.dungeonDef))
    .filter(Boolean);

  _localStateSeq = Math.max(_localStateSeq, Number(res.stateSeq ?? res.instance?.state_seq) || 1);
  _pendingHits = [];
  _pendingDmgByEntity.clear();
  _inFlightDmgByEntity.clear();
  _processedMobAttackKeys.clear();
  if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }

  return {
    ok: true,
    floor: Number(res.floor ?? res.currentFloor ?? res.instance?.current_floor) || Number(targetFloor),
    direction: String(res.direction || 'next'),
    stateSeq: _localStateSeq,
    unlockedMaxFloor: Math.max(1, Number(res.unlockedMaxFloor ?? res.instance?.unlocked_max_floor) || 1),
    clearedFloors: Array.isArray(res.clearedFloors) ? res.clearedFloors : [],
    nextPortalUnlocked: Boolean(res.nextPortalUnlocked),
    prevPortalEnabled: Boolean(res.prevPortalEnabled),
    exitPortalEnabled: false,
    finalExitUnlocked: Boolean(res.finalExitUnlocked),
    destX: Number(res.destX),
    destY: Number(res.destY),
    spawnX: Number(res.spawnX ?? res.instance?.spawn_x ?? layout?.entry?.x) || 260,
    spawnY: Number(res.spawnY ?? res.instance?.spawn_y ?? layout?.entry?.y) || 900,
    safeSpawnRadius: Number(res.safeSpawnRadius ?? res.instance?.safe_spawn_radius) || 240,
    expiresAtMs: Number(res.expiresAtMs ?? (res.instance?.expires_at ? Date.parse(res.instance.expires_at) : 0)) || dg.expiresAtMs,
    instance: res.instance,
    entities,
    deadEntityIds: Array.isArray(res.deadEntityIds) ? res.deadEntityIds : [],
    activeChests: hydrateServerChestsList(res.activeChests),
    claimedChestIds: Array.isArray(res.claimedChestIds) ? res.claimedChestIds : [],
    contributions: Array.isArray(res.contributions) ? res.contributions : [],
    playerStates: Array.isArray(res.playerStates) ? res.playerStates : [],
    serverNowMs: Number(res.serverNowMs) || getSyncedServerNow(),
  };
}

export function stopServerDungeonAiLoop() {
  if (_aiTickTimer) { clearInterval(_aiTickTimer); _aiTickTimer = null; }
  if (_reconcileTimer) { clearInterval(_reconcileTimer); _reconcileTimer = null; }
  _aiTickInFlight = false;
  _reconcileInFlight = false;
}

export function startServerDungeonAiLoop(G) {
  stopServerDungeonAiLoop();
  if (!G || !G.dungeon?.serverInstanceId) return;
  stepServerDungeonAiNow(G).catch(() => {});
  if (typeof setInterval === 'function') {
    _aiTickTimer = setInterval(() => {
      if (!G?.dungeon?.isServerAuthoritative || !G.dungeon.serverInstanceId) {
        stopServerDungeonAiLoop();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      stepServerDungeonAiNow(G).catch(() => {});
    }, 260);

    // 1.5s lightweight Auto-Reconcile safety net (`rpc_dungeon_room_snapshot`):
    // Returns ~60B `{ unchanged: true }` when synchronized; heals any dropped WS packet in <= 1.5s!
    _reconcileTimer = setInterval(() => {
      if (!G?.dungeon?.isServerAuthoritative || !G.dungeon.serverInstanceId) {
        stopServerDungeonAiLoop();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      reconcileServerDungeonSnapshot(G).catch(() => {});
    }, 1500);
  }
}

export async function reconcileServerDungeonSnapshot(G, { force = false } = {}) {
  if (_reconcileInFlight) return { ok: true, deferred: true };
  if (!_transport || typeof _transport.getRoomSnapshot !== 'function') return { ok: false, code: 'NO_SNAPSHOT_TRANSPORT' };
  const dg = G?.dungeon;
  if (!dg || !dg.isServerAuthoritative || !dg.serverInstanceId) return { ok: false, skipped: true };

  _reconcileInFlight = true;
  const t0 = Date.now();
  try {
    const res = await _transport.getRoomSnapshot({
      instanceId: dg.serverInstanceId,
      sinceSeq: force ? 0 : _localStateSeq,
    });
    const t1 = Date.now();
    if (isDungeonTimeoutPayload(res)) {
      forceExitDungeonOnTimeout(G, res);
      return res;
    }
    if (!res || !res.ok) return res || { ok: false };
    if (Number.isFinite(Number(res.serverNowMs))) {
      applyServerNowSample(Number(res.serverNowMs), t0, t1);
    }
    if (Number.isFinite(Number(res.expiresAtMs)) && Number(res.expiresAtMs) > 0) {
      dg.expiresAtMs = Number(res.expiresAtMs);
    }
    if (Array.isArray(res.playerStates || res.players)) {
      hydrateRoomPlayerStatesToRemotePlayers(G, res.playerStates || res.players);
    }
    if (res.unchanged) return res;
    applyServerDungeonState(G, res, { isFullSnapshot: true });
    return res;
  } finally {
    _reconcileInFlight = false;
  }
}

export async function stepServerDungeonAiNow(G) {
  if (_aiTickInFlight) return { ok: true, deferred: true };
  if (!_transport || typeof _transport.stepDungeonAi !== 'function') return { ok: false, code: 'NO_AI_TRANSPORT' };
  const dg = G?.dungeon;
  const P = G?.P;
  if (!dg || !dg.isServerAuthoritative || !dg.serverInstanceId || !P) return { ok: false, skipped: true };

  _aiTickInFlight = true;
  const t0 = Date.now();
  try {
    const res = await _transport.stepDungeonAi({
      instanceId: dg.serverInstanceId,
      floor: dg.floor,
      playerX: P.x,
      playerY: P.y,
      playerHp: (dg.ghostMode || P.isSpectating) ? 0 : P.hp,
      playerMaxHp: P.mhp,
      isAlive: !dg.ghostMode && !P.isSpectating && (P.hp || 0) > 0,
      characterName: P.name || 'Tu Sĩ',
    });
    const t1 = Date.now();
    if (isDungeonTimeoutPayload(res)) {
      forceExitDungeonOnTimeout(G, res);
      return res;
    }

    // Periodically push companion coordinates to dungeon_player_states (every 2.5s) for new joiners
    const nowMs = Date.now();
    if (typeof _transport.syncPlayerCompanions === 'function' && (nowMs - _lastCompSyncAt) >= 2500) {
      const comps = collectSelfCompanionsForDb(G);
      if (comps.length > 0) {
        _lastCompSyncAt = nowMs;
        _transport.syncPlayerCompanions({ instanceId: dg.serverInstanceId, companions: comps }).catch(() => {});
      }
    }

    if (res && res.ok) {
      if (Number.isFinite(Number(res.serverNowMs))) {
        applyServerNowSample(Number(res.serverNowMs), t0, t1);
      }
      if (res.staleFloor && dg.dungeonDef) {
        await reconcileServerDungeonSnapshot(G, { force: true });
        return res;
      }
      applyServerDungeonAiDelta(G, res, { fromBroadcast: false });
      const hasChanges = (Array.isArray(res.changedEntities) && res.changedEntities.length > 0)
        || (Array.isArray(res.mobAttacks) && res.mobAttacks.length > 0);
      if (!res.skipped && hasChanges) {
        _roomTransport?.broadcastAiDelta?.(dg.serverInstanceId, {
          instanceId: dg.serverInstanceId,
          currentFloor: res.currentFloor,
          stateSeq: res.stateSeq ?? res.instanceVersion ?? _localStateSeq,
          instanceVersion: res.stateSeq ?? res.instanceVersion ?? _localStateSeq,
          mobsAlive: res.mobsAlive,
          bossAlive: res.bossAlive,
          expiresAtMs: res.expiresAtMs || dg.expiresAtMs,
          changedEntities: res.changedEntities || [],
          mobAttacks: res.mobAttacks || [],
          serverNowMs: res.serverNowMs || getSyncedServerNow(),
        });
      }
    }
    return res;
  } finally {
    _aiTickInFlight = false;
  }
}

function applyContributionsArray(dg, list) {
  if (!dg || !Array.isArray(list)) return;
  if (!(dg.contributions instanceof Map)) dg.contributions = new Map();
  for (const c of list) {
    if (!c || !c.user_id) continue;
    dg.contributions.set(String(c.user_id), {
      user_id: String(c.user_id),
      player_name: String(c.player_name || c.character_name || 'Tu Sĩ'),
      damage_dealt: Number(c.damage_dealt) || 0,
      damage_tanked: Number(c.damage_taken ?? c.damage_tanked) || 0,
      healing_done: Number(c.healing_shield_done ?? c.healing_done) || 0,
      support_buff_score: Number(c.support_buff_score) || 0,
      total_score: Number(c.total_score) || 0,
    });
  }
}

/**
 * Unified Monotonic State Reconciliation (`applyServerDungeonState`):
 *   - Rejects ANY stale packet with `incomingSeq <= _localStateSeq` (ZERO `19 -> 20` backwards jump!)
 *   - On sequence gap (`incomingSeq > _localStateSeq + 1`), triggers immediate `rpc_dungeon_room_snapshot`!
 *   - On full snapshot, reconciles 100% of `aliveEntities` (removes all ghost mobs, adds missing mobs,
 *     updates HP/coords/facingDir, updates `mobsAlive`, `bossAlive` & `topContributions`).
 */
export function applyServerDungeonState(G, payload, { fromBroadcast = false, isFullSnapshot = false } = {}) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !payload) return false;
  const instId = payload.instanceId || payload.instance?.id;
  if (instId && dg.serverInstanceId && String(instId) !== String(dg.serverInstanceId)) return false;

  const incomingSeq = Number(payload.stateSeq ?? payload.instanceVersion ?? payload.instance?.state_seq ?? payload.instance?.instance_version) || 0;
  const byId = new Map();
  for (const e of (dg.enemies || [])) {
    if (e && e.serverEntityId) byId.set(String(e.serverEntityId), e);
  }

  // Always process unseen mobAttacks (deduped by entityId:attackSeq) even on equal/older seq
  if (Array.isArray(payload.mobAttacks) && payload.mobAttacks.length > 0) {
    processMobAttacksList(G, payload.mobAttacks, byId);
  }

  // Always apply irreversible kills (`deadEntityIds` + `status === 'dead'`) immediately —
  // a mob killed on PostgreSQL can NEVER resurrect on the same floor, even if an AI tick bumped stateSeq first!
  const earlyDeadSet = new Set((Array.isArray(payload.deadEntityIds) ? payload.deadEntityIds : []).map((id) => String(id)));
  const earlyEntList = Array.isArray(payload.updatedEntities)
    ? payload.updatedEntities
    : (Array.isArray(payload.changedEntities) ? payload.changedEntities : []);
  for (const ch of earlyEntList) {
    if (ch && ch.id && (ch.status === 'dead' || ch.killed || (Number.isFinite(Number(ch.hp)) && Number(ch.hp) <= 0))) {
      earlyDeadSet.add(String(ch.id));
    }
  }
  if (earlyDeadSet.size > 0 && Array.isArray(dg.enemies)) {
    let purgedAny = false;
    for (const deadId of earlyDeadSet) {
      const ent = byId.get(deadId);
      if (ent && !ent.dead) {
        ent.hp = 0;
        ent.dead = 1;
        purgedAny = true;
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 'r', x: ent.x, y: ent.y, r: ent.boss ? 56 : 26, c: ent.boss ? '#ffd54a' : '#ff8a65', life: 0.42, m: 0.42 });
        }
      }
    }
    if (purgedAny) {
      dg.enemies = dg.enemies.filter((e) => !e.dead && !earlyDeadSet.has(String(e.serverEntityId || '')));
      G.E = dg.enemies;
    }
  }

  // Always ingest any spawned Boss chests & claimed chest removals immediately!
  if (Array.isArray(payload.spawnedChests) && payload.spawnedChests.length > 0) {
    ingestSpawnedServerChests(G, payload.spawnedChests);
  }
  if (Array.isArray(payload.claimedChestIds) && payload.claimedChestIds.length > 0 && Array.isArray(dg.chests)) {
    const cSet = new Set(payload.claimedChestIds.map((id) => String(id)));
    dg.chests = dg.chests.filter((c) => c && !cSet.has(String(c.id)));
  }

  // Always merge Top Contributions monotonically (scores only ever increase!) so an AI tick bumping stateSeq
  // can NEVER drop a peer's damage delta contribution update!
  if (Array.isArray(payload.topContributions) || Array.isArray(payload.contributions)) {
    const incomingContribs = payload.topContributions || payload.contributions;
    if (!(dg.contributions instanceof Map)) dg.contributions = new Map();
    for (const c of incomingContribs) {
      if (!c || !c.user_id) continue;
      const uid = String(c.user_id);
      const prev = dg.contributions.get(uid);
      const nextTotal = Number(c.total_score) || 0;
      if (!prev || nextTotal >= (Number(prev.total_score) || 0)) {
        dg.contributions.set(uid, {
          user_id: uid,
          player_name: String(c.player_name || c.character_name || prev?.player_name || 'Tu Sĩ'),
          damage_dealt: Math.max(Number(prev?.damage_dealt) || 0, Number(c.damage_dealt) || 0),
          damage_tanked: Math.max(Number(prev?.damage_tanked) || 0, Number(c.damage_taken ?? c.damage_tanked) || 0),
          healing_done: Math.max(Number(prev?.healing_done) || 0, Number(c.healing_shield_done ?? c.healing_done) || 0),
          support_buff_score: Math.max(Number(prev?.support_buff_score) || 0, Number(c.support_buff_score) || 0),
          total_score: Math.max(Number(prev?.total_score) || 0, nextTotal),
        });
      }
    }
  }

  // STRICT MONOTONIC GUARD: reject stale or duplicate sequence packets for counters/positions (ZERO backwards jumps!)
  // CRITICAL HIT-REG FIX: NEVER drop a local `rpc_dungeon_apply_action` response (`!fromBroadcast && isDamageDelta`)
  // just because a concurrent `step_ai` tick bumped `_localStateSeq` 50ms earlier!
  const isDamageDeltaEarly = Array.isArray(payload.updatedEntities);
  const isLocalActionResult = !fromBroadcast && isDamageDeltaEarly;
  if (!isLocalActionResult && incomingSeq > 0 && incomingSeq < _localStateSeq) {
    return false;
  }
  if (!isFullSnapshot && fromBroadcast && incomingSeq > 0 && incomingSeq <= _localStateSeq) {
    return false;
  }

  const prevSeq = _localStateSeq;
  if (incomingSeq > _localStateSeq) {
    _localStateSeq = incomingSeq;
  }

  // Floor sync on full snapshot (only if room's authoritative floor changed via manual portal!)
  const snapFloor = Number(payload.currentFloor ?? payload.instance?.current_floor ?? dg.floor);
  if (isFullSnapshot && snapFloor !== Number(dg.floor) && Array.isArray(payload.aliveEntities)) {
    const hydratedNext = payload.aliveEntities
      .map((row) => hydrateServerEntityToRenderMob(row, dg.dungeonDef))
      .filter(Boolean);
    if (typeof _onFloorTransitionHook === 'function') {
      _onFloorTransitionHook(G, snapFloor, payload.instance || dg.serverInstance, hydratedNext, payload.topContributions || [], payload.activeChests || [], {
        nextPortalUnlocked: payload.nextPortalUnlocked,
        finalExitUnlocked: payload.finalExitUnlocked,
      });
      return true;
    }
  }

  // Update instance counters monotonically (on same floor, NEVER allow mobs_alive to jump upwards from stale delta!)
  if (!dg.serverInstance) dg.serverInstance = payload.instance || {};
  if (payload.instance) {
    const prevMobs = Number(dg.serverInstance.mobs_alive);
    const nextMobs = Number(payload.instance.mobs_alive);
    const sameFloor = Number(payload.instance.current_floor || dg.floor) === Number(dg.floor);
    dg.serverInstance = {
      ...dg.serverInstance,
      ...payload.instance,
      state_seq: _localStateSeq,
      instance_version: _localStateSeq,
      mobs_alive: (!isFullSnapshot && sameFloor && Number.isFinite(prevMobs) && Number.isFinite(nextMobs) && nextMobs > prevMobs)
        ? prevMobs
        : nextMobs,
    };
  } else {
    const prevMobs = Number(dg.serverInstance.mobs_alive);
    const nextMobs = Number(payload.mobsAlive);
    if (Number.isFinite(nextMobs)) {
      if (isFullSnapshot || !Number.isFinite(prevMobs) || nextMobs <= prevMobs) {
        dg.serverInstance.mobs_alive = Math.max(0, nextMobs);
      }
    }
    if (typeof payload.bossAlive === 'boolean') dg.serverInstance.boss_alive = payload.bossAlive;
    dg.serverInstance.state_seq = _localStateSeq;
    dg.serverInstance.instance_version = _localStateSeq;
  }

  // Sync Top Contributions on EVERY machine!
  if (Array.isArray(payload.topContributions) || Array.isArray(payload.contributions)) {
    applyContributionsArray(dg, payload.topContributions || payload.contributions);
  }

  // Sync room playerStates (positions, spectator status & companions!)
  if (Array.isArray(payload.playerStates || payload.players)) {
    hydrateRoomPlayerStatesToRemotePlayers(G, payload.playerStates || payload.players);
  }

  // Propagate authoritative instance `expiresAtMs` whenever present
  const incExpMs = Number(payload.expiresAtMs ?? (payload.instance?.expires_at ? Date.parse(payload.instance.expires_at) : 0));
  if (Number.isFinite(incExpMs) && incExpMs > 0) {
    dg.expiresAtMs = incExpMs;
  }

  // FULL SNAPSHOT RECONCILIATION: exact set equality with PostgreSQL aliveEntities
  // STRICT RULE: NEVER replace existing mob objects or rollback `serverX/Y` with older `entitySeq`!
  const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (isFullSnapshot && Array.isArray(payload.aliveEntities)) {
    const serverAliveIds = new Set();
    const nextEnemies = [];
    for (const row of payload.aliveEntities) {
      if (!row || !row.id) continue;
      const id = String(row.id);
      serverAliveIds.add(id);
      const existing = byId.get(id);
      if (existing) {
        const srvHp = Math.max(0, Number(row.hp) || 0);
        const unconfirmed = getUnconfirmedDamageForEntity(id);
        // Anti-HP-Rollback Guard: stale snapshot MUST NEVER bounce mob HP upwards while local hits are in flight!
        if (Number.isFinite(existing._serverConfirmedHp) && srvHp > existing._serverConfirmedHp) {
          existing.hp = Math.max(0, existing._serverConfirmedHp - unconfirmed);
        } else {
          existing._serverConfirmedHp = srvHp;
          existing.hp = Math.max(0, srvHp - unconfirmed);
        }
        existing.mhp = Math.max(1, Number(row.max_hp ?? existing.mhp) || 100);
        existing.maxHp = existing.mhp;
        const incEntSeq = Number(row.entitySeq ?? row.entity_seq ?? 0) || 0;
        const curEntSeq = Number(existing.lastEntitySeq) || 0;
        // ONLY accept serverX/serverY/vx/vy if entitySeq is monotonic (NEVER rollback rendered mob!)
        if (incEntSeq === 0 ? curEntSeq <= 1 : incEntSeq >= curEntSeq) {
          if (incEntSeq > 0) existing.lastEntitySeq = incEntSeq;
          if (Number.isFinite(Number(row.x))) existing.serverX = Number(row.x);
          if (Number.isFinite(Number(row.y))) existing.serverY = Number(row.y);
          if (Number.isFinite(Number(row.vx))) existing.serverVx = Number(row.vx);
          if (Number.isFinite(Number(row.vy))) existing.serverVy = Number(row.vy);
          existing.lastServerRecvMs = nowPerf;
          if (Number.isFinite(Number(row.move_speed ?? row.moveSpeed))) {
            existing.moveSpeed = Math.max(120, Number(row.move_speed ?? row.moveSpeed));
          }
          if (row.ai_state || row.aiState) existing.aiState = String(row.ai_state || row.aiState);
          if (row.facing_dir != null || row.facingDir != null) existing.facingLeft = Number(row.facing_dir ?? row.facingDir) < 0;
          existing.aggroUserId = row.aggro_user_id ?? row.aggroUserId ?? null;
        }
        if (Number.isFinite(Number(row.attack_seq))) existing.attackSeq = Math.max(existing.attackSeq || 0, Number(row.attack_seq));
        existing.stateVersion = Math.max(existing.stateVersion || 0, Number(row.state_version) || 1);
        existing.dead = (row.status === 'dead' || existing.hp <= 0) ? 1 : 0;
        if (!existing.dead) nextEnemies.push(existing);
      } else {
        const hydrated = hydrateServerEntityToRenderMob(row, dg.dungeonDef);
        if (hydrated && !hydrated.dead) nextEnemies.push(hydrated);
      }
    }
    // Spawn subtle vanish puff for any ghost mob removed by snapshot
    for (const old of (dg.enemies || [])) {
      if (old?.serverEntityId && !serverAliveIds.has(String(old.serverEntityId)) && Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: old.x, y: old.y, r: old.boss ? 48 : 22, c: '#ff8a65', life: 0.35, m: 0.35 });
      }
    }
    dg.enemies = nextEnemies;
    G.E = dg.enemies;
    if (Array.isArray(payload.activeChests)) {
      dg.chests = hydrateServerChestsList(payload.activeChests);
    }
    if (dg.serverInstance) {
      dg.serverInstance.mobs_alive = nextEnemies.filter((e) => !e.boss && !e.dead).length;
      dg.serverInstance.boss_alive = nextEnemies.some((e) => e.boss && !e.dead);
    }
    if (payload.status === 'cleared' && !dg.settled) {
      dg.settled = true;
    }
    return true;
  }

  // DELTA UPDATES: remove explicit deadEntityIds IMMEDIATELY!
  const deadSet = new Set((Array.isArray(payload.deadEntityIds) ? payload.deadEntityIds : []).map((id) => String(id)));
  for (const deadId of deadSet) {
    const ent = byId.get(deadId);
    if (ent && !ent.dead) {
      ent.hp = 0;
      ent.dead = 1;
      if (Array.isArray(G.FX)) {
        G.FX.push({ k: 'r', x: ent.x, y: ent.y, r: ent.boss ? 56 : 26, c: ent.boss ? '#ffd54a' : '#ff8a65', life: 0.42, m: 0.42 });
      }
    }
  }

  const isDamageDelta = Array.isArray(payload.updatedEntities);
  const list = isDamageDelta
    ? payload.updatedEntities
    : (Array.isArray(payload.changedEntities) ? payload.changedEntities : []);

  for (const ch of list) {
    if (!ch || !ch.id) continue;
    const entIdStr = String(ch.id);
    const ent = byId.get(entIdStr);
    if (!ent) continue;

    // Always apply HP / death / hit feedback with Anti-HP-Rollback Guard!
    if (Number.isFinite(Number(ch.hp))) {
      const srvHp = Math.max(0, Number(ch.hp));
      const unconfirmed = getUnconfirmedDamageForEntity(entIdStr);
      if (isDamageDelta) {
        // Authoritative damage delta: monotonically lower `_serverConfirmedHp` and keep any newly queued local hits deducted!
        ent._serverConfirmedHp = Number.isFinite(ent._serverConfirmedHp)
          ? Math.min(ent._serverConfirmedHp, srvHp)
          : srvHp;
        ent.hp = Math.max(0, ent._serverConfirmedHp - unconfirmed);
      } else {
        // AI / movement tick: NEVER roll HP upwards above confirmed or optimistic HP!
        if (Number.isFinite(ent._serverConfirmedHp) && srvHp > ent._serverConfirmedHp) {
          ent.hp = Math.max(0, ent._serverConfirmedHp - unconfirmed);
        } else {
          ent._serverConfirmedHp = srvHp;
          ent.hp = Math.max(0, srvHp - unconfirmed);
        }
      }
    }
    if (ch.status === 'dead' || ch.killed || (Number.isFinite(ent._serverConfirmedHp) && ent._serverConfirmedHp <= 0)) {
      ent.hp = 0;
      ent.dead = 1;
    }
    if (Number.isFinite(Number(ch.attack_seq))) ent.attackSeq = Math.max(ent.attackSeq || 0, Number(ch.attack_seq));

    const incEntSeq = Number(ch.entitySeq ?? ch.entity_seq ?? 0) || 0;
    const curEntSeq = Number(ent.lastEntitySeq) || 0;
    const nextVer = Number(ch.state_version) || 0;
    const allowPosUpdate = !isDamageDelta
      && (incEntSeq > 0 ? incEntSeq >= curEntSeq : (nextVer === 0 || nextVer >= (ent.stateVersion || 0)));

    if (allowPosUpdate) {
      if (incEntSeq > 0) ent.lastEntitySeq = incEntSeq;
      if (nextVer > 0) ent.stateVersion = Math.max(ent.stateVersion || 0, nextVer);
      if (Number.isFinite(Number(ch.x))) ent.serverX = Number(ch.x);
      if (Number.isFinite(Number(ch.y))) ent.serverY = Number(ch.y);
      if (Number.isFinite(Number(ch.vx))) ent.serverVx = Number(ch.vx);
      if (Number.isFinite(Number(ch.vy))) ent.serverVy = Number(ch.vy);
      ent.lastServerRecvMs = nowPerf;
      if (Number.isFinite(Number(ch.targetX ?? ch.target_x))) ent.targetX = Number(ch.targetX ?? ch.target_x);
      if (Number.isFinite(Number(ch.targetY ?? ch.target_y))) ent.targetY = Number(ch.targetY ?? ch.target_y);
      if (Number.isFinite(Number(ch.moveSpeed ?? ch.move_speed))) {
        ent.moveSpeed = Math.max(120, Number(ch.moveSpeed ?? ch.move_speed));
      }
      if (ch.aiState || ch.ai_state) ent.aiState = String(ch.aiState || ch.ai_state);
      if (ch.facingDir != null || ch.facing_dir != null) ent.facingLeft = Number(ch.facingDir ?? ch.facing_dir) < 0;
      ent.aggroUserId = ch.aggroUserId ?? ch.aggro_user_id ?? null;
    }

    const validDmg = Number(ch.validDamage) || 0;
    if (validDmg > 0) {
      ent.hit = 0.14;
      ent.jiggleTimer = 0.09;
      ent.jiggleX = (Math.random() - 0.5) * 8;
      ent.jiggleY = (Math.random() - 0.5) * 6;
      // Local hits already printed instant optimistic floating numbers on swing;
      // render server-confirmed numbers for remote peer broadcasts (or non-optimistic hits)!
      const shouldPrintServerDmg = fromBroadcast || !(ent._optimisticPendingPrints > 0);
      if (!fromBroadcast && (ent._optimisticPendingPrints || 0) > 0) {
        ent._optimisticPendingPrints = Math.max(0, ent._optimisticPendingPrints - Math.max(1, Number(ch.hitCount) || 1));
      }
      if (shouldPrintServerDmg && Array.isArray(G.FX)) {
        const dmgType = ch.damageType || 'physical';
        const isCrit = Boolean(ch.isCrit);
        const dmgColor = dmgType === 'true'
          ? '#ffffff'
          : dmgType === 'magic'
            ? (isCrit ? '#e040fb' : '#b388ff')
            : (isCrit ? '#ff3d00' : '#ffb74d');
        G.FX.push({ k: 't', x: ent.x, y: ent.y - 20, txt: isCrit ? `💥${validDmg}!` : `${validDmg}`, c: dmgColor, life: isCrit ? 0.9 : 0.7, m: isCrit ? 0.9 : 0.7 });
      }
    }
    if (ch.killed && Array.isArray(G.FX)) {
      G.FX.push({ k: 'r', x: ent.x, y: ent.y, r: ent.boss ? 56 : 28, c: ent.boss ? '#ffd54a' : '#ff8a65', life: 0.45, m: 0.45 });
    }
  }

  // Purge dead entities immediately so mobsAlive & rendered entities NEVER diverge!
  if (Array.isArray(dg.enemies)) {
    const beforeLen = dg.enemies.length;
    dg.enemies = dg.enemies.filter((e) => !e.dead && !deadSet.has(String(e.serverEntityId || '')));
    if (dg.enemies.length !== beforeLen) G.E = dg.enemies;
  }

  // Sequence Gap OR Count-Mismatch Detection: reconcile immediately via lightweight snapshot!
  const localAliveCnt = (dg.enemies || []).filter((e) => !e.boss && !e.dead).length;
  const serverMobsCnt = Number(dg.serverInstance?.mobs_alive);
  const countMismatch = Number.isFinite(serverMobsCnt) && localAliveCnt !== serverMobsCnt;
  if ((fromBroadcast && prevSeq > 0 && incomingSeq > prevSeq + 1) || countMismatch) {
    reconcileServerDungeonSnapshot(G, { force: countMismatch }).catch(() => {});
  }

  return true;
}

export function applyServerDungeonAiDelta(G, delta, { fromBroadcast = false } = {}) {
  return applyServerDungeonState(G, delta, { fromBroadcast, isFullSnapshot: false });
}

export function leaveServerDungeonRoom() {
  stopServerDungeonAiLoop();
  if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }
  if (_pgResyncTimer) { clearTimeout(_pgResyncTimer); _pgResyncTimer = null; }
  _pendingHits = [];
  _pendingDmgByEntity.clear();
  _inFlightDmgByEntity.clear();
  _pendingSupportScore = 0;
  _flushInFlight = false;
  _localStateSeq = 0;
  _clientActionSeq = 0;
  _lastCompSyncAt = 0;
  _processedMobAttackKeys.clear();
  if (_activeRoomInstanceId) {
    try { _roomTransport?.unsubscribeRoom?.(_activeRoomInstanceId); } catch { /* ignore */ }
    _activeRoomInstanceId = null;
  }
}

export function queueServerDungeonSupportScore(G, delta) {
  const v = Math.max(0, Math.round(Number(delta) || 0));
  if (!v || !_activeRoomInstanceId || !G?.dungeon?.serverInstanceId) return;
  _pendingSupportScore += v;
  scheduleActionFlush(G);
}

export function queueServerDungeonHit(G, entity, { damage, damageType = 'physical', isCrit = false } = {}) {
  if (!G || !G.dungeon || !entity || !entity.serverEntityId) return false;
  if (G.dungeon.ghostMode || G.P?.isSpectating || (G.P?.hp || 0) <= 0) return false;
  if (G._dungeonExiting) return false;
  const instId = G.dungeon.serverInstanceId || _activeRoomInstanceId;
  if (!instId) return false;
  const entId = String(entity.serverEntityId);
  const safeDmg = Math.max(1, Math.round(Number(damage) || 1));

  // Micro-batch consecutive hits against the same entity (up to 8 hits/entry) to slash DB RPC rate while keeping 100% hit registration!
  const existing = _pendingHits.find((h) => h.entityId === entId && h.damageType === damageType && (h.hitCount || 1) < 8);
  if (existing) {
    existing.damage += safeDmg;
    existing.hitCount = (existing.hitCount || 1) + 1;
    existing.isCrit = existing.isCrit || !!isCrit;
    existing.attackerX = Math.round(G.P?.x || 0);
    existing.attackerY = Math.round(G.P?.y || 0);
  } else {
    _pendingHits.push({
      entityId: entId,
      damage: safeDmg,
      hitCount: 1,
      damageType,
      isCrit: !!isCrit,
      attackerX: Math.round(G.P?.x || 0),
      attackerY: Math.round(G.P?.y || 0),
    });
  }
  _pendingDmgByEntity.set(entId, (Number(_pendingDmgByEntity.get(entId)) || 0) + safeDmg);

  // Instant optimistic visual feedback (server PostgreSQL remains 100% authoritative on final HP & kills!)
  if (!Number.isFinite(entity._serverConfirmedHp)) {
    entity._serverConfirmedHp = Math.max(0, Number(entity.hp) || 0);
  }
  entity.hp = Math.max(0, (Number(entity.hp) || 0) - safeDmg);
  entity.hit = 0.14;
  entity.jiggleTimer = 0.08;
  entity.jiggleX = (Math.random() - 0.5) * 7;
  entity.jiggleY = (Math.random() - 0.5) * 5;
  entity._optimisticPendingPrints = (entity._optimisticPendingPrints || 0) + 1;
  if (Array.isArray(G.FX)) {
    const dmgColor = damageType === 'true'
      ? '#ffffff'
      : damageType === 'magic'
        ? (isCrit ? '#f472b6' : '#a78bfa')
        : (isCrit ? '#ff6d00' : '#ffb74d');
    const dmgTxt = isCrit
      ? (damageType === 'magic' ? `✨${safeDmg}!` : `💥${safeDmg}!`)
      : `${safeDmg}`;
    G.FX.push({ k: 't', x: entity.x + (Math.random() - 0.5) * 14, y: entity.y - 20, txt: dmgTxt, c: dmgColor, life: isCrit ? 0.9 : 0.72, m: isCrit ? 0.9 : 0.72 });
  }
  audio.playHit?.();
  // Flush quickly when batch fills up, otherwise 165ms micro-batch window
  if (getPendingServerDungeonHitCount() >= 8) {
    if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }
    flushServerDungeonActions(G).catch(() => {});
  } else {
    scheduleActionFlush(G);
  }
  return true;
}

function scheduleActionFlush(G) {
  if (_batchTimer) return;
  _batchTimer = setTimeout(() => {
    _batchTimer = null;
    flushServerDungeonActions(G).catch(() => {});
  }, 165);
}

export async function flushServerDungeonActions(G) {
  if (_flushInFlight) return { ok: true, deferred: true };
  if (!_transport || typeof _transport.applyAction !== 'function') return { ok: false, code: 'NO_TRANSPORT' };
  const dg = G?.dungeon;
  const instId = dg?.serverInstanceId || _activeRoomInstanceId;
  if (!dg || !dg.isDungeon100 || !instId) return { ok: false, skipped: true };
  if (dg.ghostMode || G.P?.isSpectating || (G.P?.hp || 0) <= 0) {
    _pendingHits = [];
    _pendingDmgByEntity.clear();
    _pendingSupportScore = 0;
    return { ok: false, error: 'PLAYER_IS_SPECTATING_OR_DEAD', isSpectator: true };
  }
  if (_pendingHits.length === 0 && _pendingSupportScore <= 0) return { ok: true, empty: true };

  const hits = _pendingHits.splice(0, 40);
  // Move flushed damage from `_pendingDmgByEntity` -> `_inFlightDmgByEntity` so stale snapshots never roll HP back up!
  for (const h of hits) {
    const id = String(h.entityId);
    const dmg = Math.max(0, Number(h.damage) || 0);
    const remPend = Math.max(0, (Number(_pendingDmgByEntity.get(id)) || 0) - dmg);
    if (remPend > 0) _pendingDmgByEntity.set(id, remPend);
    else _pendingDmgByEntity.delete(id);
    _inFlightDmgByEntity.set(id, (Number(_inFlightDmgByEntity.get(id)) || 0) + dmg);
  }
  const supScore = _pendingSupportScore;
  _pendingSupportScore = 0;
  _flushInFlight = true;
  _clientActionSeq += 1;

  const t0 = Date.now();
  try {
    const res = await _transport.applyAction({
      instanceId: instId,
      floor: dg.floor,
      hits,
      supportScore: supScore,
    });
    const t1 = Date.now();
    // Clear in-flight damage for this batch before applying authoritative server state!
    for (const h of hits) {
      const id = String(h.entityId);
      const dmg = Math.max(0, Number(h.damage) || 0);
      const remInf = Math.max(0, (Number(_inFlightDmgByEntity.get(id)) || 0) - dmg);
      if (remInf > 0) _inFlightDmgByEntity.set(id, remInf);
      else _inFlightDmgByEntity.delete(id);
    }
    if (isDungeonTimeoutPayload(res)) {
      _pendingHits = [];
      _pendingDmgByEntity.clear();
      _inFlightDmgByEntity.clear();
      _pendingSupportScore = 0;
      forceExitDungeonOnTimeout(G, res);
      return res;
    }
    if (res && (res.error === 'PLAYER_IS_SPECTATING_OR_DEAD' || res.code === 'PLAYER_IS_SPECTATING_OR_DEAD')) {
      dg.ghostMode = true;
      if (G.P) { G.P.isSpectating = true; G.P.hp = 0; G.P.inv = 9999; }
      _pendingHits = [];
      _pendingDmgByEntity.clear();
      _inFlightDmgByEntity.clear();
      _pendingSupportScore = 0;
      return res;
    }
    if (res && res.ok) {
      if (Number.isFinite(Number(res.serverNowMs))) {
        applyServerNowSample(Number(res.serverNowMs), t0, t1);
      }
      applyServerDungeonDelta(G, res, { fromBroadcast: false });
      const nextSeq = Number(res.stateSeq ?? res.instanceVersion ?? res.instance?.state_seq) || _localStateSeq;
      _roomTransport?.broadcastRoom?.(instId, {
        instanceId: instId,
        instance: res.instance,
        stateSeq: nextSeq,
        instanceVersion: nextSeq,
        mobsAlive: res.mobsAlive ?? res.instance?.mobs_alive,
        bossAlive: res.bossAlive ?? res.instance?.boss_alive,
        updatedEntities: res.updatedEntities || [],
        deadEntityIds: res.deadEntityIds || [],
        spawnedChests: res.spawnedChests || [],
        topContributions: res.topContributions || [],
        floorAdvanced: !!res.floorAdvanced,
        newFloor: res.newFloor || null,
        newFloorEntities: res.newFloorEntities || [],
        newFloorChests: res.newFloorChests || [],
        cleared: !!res.cleared,
        serverNowMs: res.serverNowMs || getSyncedServerNow(),
      });
    }
    return res;
  } finally {
    // Safety cleanup in case RPC threw before clearing `_inFlightDmgByEntity`
    for (const h of hits) {
      const id = String(h.entityId);
      if (_inFlightDmgByEntity.has(id)) {
        const remInf = Math.max(0, (Number(_inFlightDmgByEntity.get(id)) || 0) - (Number(h.damage) || 0));
        if (remInf > 0) _inFlightDmgByEntity.set(id, remInf);
        else _inFlightDmgByEntity.delete(id);
      }
    }
    _flushInFlight = false;
    if (_pendingHits.length > 0 || _pendingSupportScore > 0) {
      scheduleActionFlush(G);
    }
  }
}

export function applyServerDungeonDelta(G, delta, { fromBroadcast = false } = {}) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !delta) return false;
  const applied = applyServerDungeonState(G, delta, { fromBroadcast, isFullSnapshot: false });
  if (!applied) return false;

  // Credit drops/XP/gold strictly from Server `rpc_dungeon_apply_action` payload (ZERO client double-drop!)
  if (!fromBroadcast && Array.isArray(delta.drops) && G.P) {
    let anyLootAdded = false;
    for (const dr of delta.drops) {
      if (dr.xp > 0) G.gainXp?.(dr.xp);
      // Enforce hard client-side sanity cap mirroring Server law (normal mob <= 1, elite <= 5, boss 0)
      const rawHa = Math.max(0, Math.floor(Number(dr.haPham ?? dr.gold) || 0));
      const cappedHa = dr.isBoss ? 0 : (dr.isElite ? Math.min(5, rawHa) : Math.min(1, rawHa));
      if (cappedHa > 0) addCanonicalGold(G.P, cappedHa, 'server_dungeon_mob_drop');
      if (dr.itemDrop && typeof dr.itemDrop === 'object') {
        const droppedItem = materializeServerMobItemDrop(dr.itemDrop, dr.level || G.P.lv || 1);
        if (droppedItem && addItemToBag(G.P, droppedItem)) {
          anyLootAdded = true;
          if (droppedItem.dropCategory !== 'raw_material') {
            G.say?.(`🎒 Nhặt được [${droppedItem.n}] từ quái Bí Cảnh!`, 3.2);
          }
        }
      }
    }
    // Debounced batch save only — NEVER fire a DB RPC on every single mob kill!
    if (anyLootAdded && typeof G.scheduleDebouncedSave === 'function') {
      G.scheduleDebouncedSave('dungeon_mob_loot', 4000);
    }
  }

  // Handle Authoritative 0.1% Rare Skill Drop (`Triệu Hồi Khô Lâu`) on Final Clear!
  if (!fromBroadcast && delta.rareSkillDrop?.ok && delta.rareSkillDrop?.dropped && delta.rareSkillDrop?.skillId === 'summon_skeleton' && G.P) {
    const book = makeRareSkillBook('summon_skeleton');
    if (book) addItemToBag(G.P, book);
    const pName = delta.rareSkillDrop.characterName || G.P.name || 'Tu Sĩ';
    const txt = `☠️ ${pName} đã kỳ ngộ nhận được Bí Kíp Cực Hiếm [Triệu Hồi Khô Lâu] tại Bí Cảnh Bậc ${dg.dungeonDef?.tier || 4}!`;
    G.say?.(txt, 6.0);
    pushLocalSystemMessage({ id: `rare_${Date.now().toString(36)}`, sender: 'Thiên Đạo', text: txt, kind: 'rare_skill_drop', markUnread: true, ts: Date.now() });
    G.refreshChat?.(true);
  }

  // MANUAL FLOOR PROGRESSION (v2.16.12):
  // NEVER auto-jump players to Floor N+1! Only unlock the separated Next-Floor Gate (or Final Completion Gate)
  // so players stay on Floor N, calmly loot Boss Chest (>= 260px away), then walk to portal & press [E]!
  const bossNowDead = Boolean(
    delta.nextPortalUnlocked
    || delta.finalExitUnlocked
    || delta.bossKilled
    || (dg.serverInstance && dg.serverInstance.boss_alive === false)
  );
  if (bossNowDead) {
    if (!dg.isFinalFloor && dg.nextFloorGate && !dg.nextFloorGate.open) {
      dg.nextFloorGate.open = true;
      dg.floorClearBanner = {
        text: `✨ Đã hạ Boss Tầng ${dg.floor}! Hãy nhặt Rương Boss rồi đến Cửa Xuống Tầng ${dg.floor + 1} bấm [E]!`,
        timer: 6.0,
      };
      publishGameNotification(G, {
        eventKey: `dg_next_gate_open:${dg.serverInstanceId || dg.id}:${dg.floor}`,
        text: dg.floorClearBanner.text,
        kind: 'success',
        durationMs: 5200,
      });
      audio.playLevelUp?.();
    } else if (dg.isFinalFloor && dg.finalExitGate && !dg.finalExitGate.open) {
      dg.finalExitGate.open = true;
      dg.settled = true;
      const msg = `🏆 Đã hạ Boss Cuối [${dg.baseName || dg.name}]! Hãy nhặt Rương Boss rồi đến Cửa Hoàn Thành Bí Cảnh bấm [E] để về Thiên Thành!`;
      dg.floorClearBanner = { text: msg, timer: 6.5 };
      publishGameNotification(G, {
        eventKey: `dg_final_exit_open:${dg.serverInstanceId || dg.id}`,
        text: msg,
        kind: 'success',
        durationMs: 5800,
      });
      audio.playLevelUp?.();
    }
  }

  return true;
}

export function ingestServerDungeonPgChange(G, pgPayload) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !dg.serverInstanceId) return;
  const row = pgPayload?.new || pgPayload?.record || pgPayload?.data?.record || null;
  if (!row) return;
  const rowInstId = row.instance_id || row.id;
  if (rowInstId && String(rowInstId) !== String(dg.serverInstanceId)) return;

  if (row.status === 'expired' || row.status === 'closed') {
    forceExitDungeonOnTimeout(G, { expired: true, force_exit: true, reason: 'DUNGEON_TIMEOUT' });
    return;
  }

  // Lightweight trigger: whenever dungeon_instances bumps state_seq or floor, reconcile via snapshot!
  const rowSeq = Number(row.state_seq ?? row.instance_version) || 0;
  if ((rowSeq > _localStateSeq || (row.current_floor && Number(row.current_floor) > Number(dg.floor))) && !_pgResyncTimer) {
    _pgResyncTimer = setTimeout(() => {
      _pgResyncTimer = null;
      reconcileServerDungeonSnapshot(G).catch(() => {});
    }, 120);
  }
}

// ============================================================================
// SHARED OVERWORLD WORLD BOSSES (`rpc_world_sync_zone` / `rpc_world_apply_hit`)
// ============================================================================
export async function syncWorldZoneSharedEntities(G, zoneId, zoneSpawns = []) {
  if (!_transport || typeof _transport.syncWorldZone !== 'function') return { ok: false, skipped: true };
  const t0 = Date.now();
  try {
    const res = await _transport.syncWorldZone(String(zoneId ?? '0'), zoneSpawns);
    const t1 = Date.now();
    if (res && res.ok) {
      if (Number.isFinite(Number(res.serverNowMs))) applyServerNowSample(Number(res.serverNowMs), t0, t1);
      if (G) {
        G.worldSharedEntities = new Map((res.entities || []).map((e) => [String(e.id), e]));
      }
    }
    return res;
  } catch {
    return { ok: false };
  }
}

export async function applyWorldSharedEntityHit(G, entity, damage, { damageType = 'physical', isCrit = false } = {}) {
  if (!_transport || typeof _transport.applyWorldHit !== 'function' || !entity?.worldSharedId) {
    return { ok: false, skipped: true };
  }
  const t0 = Date.now();
  const res = await _transport.applyWorldHit(entity.worldSharedId, Math.max(1, Math.round(Number(damage) || 1)));
  const t1 = Date.now();
  if (res && res.ok && res.entity) {
    if (Number.isFinite(Number(res.serverNowMs))) applyServerNowSample(Number(res.serverNowMs), t0, t1);
    entity.hp = Math.max(0, Number(res.entity.hp) || 0);
    entity.dead = res.entity.status === 'dead' || entity.hp <= 0 ? 1 : 0;
    const validDmg = Number(res.validDamage) || 0;
    if (validDmg > 0 && Array.isArray(G?.FX)) {
      const dmgColor = damageType === 'magic' ? (isCrit ? '#e040fb' : '#b388ff') : (isCrit ? '#ff3d00' : '#ffb74d');
      G.FX.push({ k: 't', x: entity.x, y: entity.y - 20, txt: isCrit ? `💥${validDmg}!` : `${validDmg}`, c: dmgColor, life: 0.8, m: 0.8 });
    }
  }
  return res;
}
