// ============================================================================
// 100% SERVER-AUTHORITATIVE DUNGEON & WORLD SHARED ENTITY SYNC ENGINE
// (ZERO Chrome/Client-Host Dependence — Supabase PostgreSQL = Single Source of Truth)
//
// Rules:
//   1. Client NEVER spawns dungeon mobs/bosses locally or elects a Chrome host.
//   2. On dungeon entry, client calls `rpc_dungeon_enter_and_sync` -> receives the
//      exact PostgreSQL `instance`, `entities` (with UUID `id`), `contributions`,
//      and `serverNowMs`.
//   3. All hits (basic attacks, 14 MOBA skills, skeletons) are batched (~110ms) and
//      sent as input intents to `rpc_dungeon_apply_action`. Only server-confirmed
//      deltas mutate `e.hp`, spawn floating damage, kill mobs, update `Quái còn`,
//      or transition to Floor X+1 (even if the first player's browser tab closes!).
//   4. Realtime channel `dungeon_room:<instanceId>` broadcasts authoritative server
//      deltas (<150ms) + subscribes to `postgres_changes` as a convergence safety net.
// ============================================================================

import { applyServerNowSample, getSyncedServerNow } from '../core/worldClock.js';
import { addItemToBag, makeRareSkillBook } from '../config/items.js';
import { pushLocalSystemMessage } from '../services/chatService.js';
import { showToast } from '../core/uiManager.js';
import { audio } from '../core/audio.js';

let _transport = null; // { enterAndSync, applyAction, syncWorldZone, applyWorldHit }
let _roomTransport = null; // { subscribeRoom, unsubscribeRoom, broadcastRoom }

let _activeRoomInstanceId = null;
let _lastAppliedInstanceVersion = 0;
let _pendingHits = []; // [{ entityId, damage, damageType, isCrit, attackerX, attackerY }]
let _pendingSupportScore = 0;
let _batchTimer = null;
let _flushInFlight = false;
let _pgResyncTimer = null;
let _aiTickTimer = null;
let _aiTickInFlight = false;
const _processedMobAttackKeys = new Set();
let _onFloorTransitionHook = null;

export function setServerDungeonTransport(transport) {
  _transport = transport || null;
}

export function setServerDungeonRoomTransport(transport) {
  _roomTransport = transport || null;
}

export function registerServerFloorTransitionHook(fn) {
  _onFloorTransitionHook = typeof fn === 'function' ? fn : null;
}

export function hasServerDungeonTransport() {
  return Boolean(_transport && typeof _transport.enterAndSync === 'function' && typeof _transport.applyAction === 'function');
}

export function getActiveServerRoomInstanceId() {
  return _activeRoomInstanceId;
}

export function buildServerFloorConfigFromLayout(dungeonDef, layout) {
  const combatRooms = (layout?.rooms || []).filter((r) => !r.isStart && !r.isBoss).map((r) => ({
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.w),
    h: Math.round(r.h),
    cx: Math.round(r.cx),
    cy: Math.round(r.cy),
  }));
  const bossRoom = layout?.bossRoom
    ? { cx: Math.round(layout.bossRoom.cx), cy: Math.round(layout.bossRoom.cy) }
    : { cx: 2980, cy: 900 };
  return {
    dungeonName: dungeonDef.name,
    themeLabel: dungeonDef.themeLabel || 'Bí Cảnh',
    minLv: dungeonDef.minLv || 10,
    maxLv: dungeonDef.maxLv || 35,
    mobCount: dungeonDef.mobCount || 48,
    eliteCount: dungeonDef.eliteCount || 6,
    mobSprites: Array.isArray(dungeonDef.mobSprites) ? dungeonDef.mobSprites : ['mon_wolf_dark'],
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
  const spd = Number(meta.sp) || (isBoss ? 92 : (isElite ? 82 : 70));
  const atk = Number(meta.atk) || Math.max(10, Math.round(12 + lv * (isBoss ? 2.6 : 1.3)));

  return {
    id: String(row.id),
    serverEntityId: String(row.id),
    templateId: String(row.template_id || row.id),
    isServerAuthoritative: true,
    stateVersion: Number(row.state_version) || 1,
    aggroUserId: row.aggro_user_id || null,
    t: isBoss ? 'boss' : 'wolf',
    nm: String(row.name || 'Quái Bí Cảnh'),
    x,
    y,
    serverX: x,
    serverY: y,
    homeX: hx,
    homeY: hy,
    aiState: String(row.ai_state || 'idle'),
    attackSeq: Number(row.attack_seq) || 0,
    attackRange: Number(row.attack_range) || (isBoss ? 220 : 88),
    aggroRadius: Number(row.aggro_radius) || (isBoss ? 500 : 400),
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

/**
 * Deterministic patrol/chase motion synced purely from Server `(homeX, homeY, aggroUserId)` + `getSyncedServerNow()`.
 * Guarantees ZERO Chrome-host divergence: every client sees the same mob move cleanly in sync!
 */
export function computeDeterministicServerEntityPos(ent, G, nowMs = getSyncedServerNow()) {
  if (!ent || ent.dead) return null;
  const phase = ent.animPhase || 0;
  const t = (nowMs / 1000) * 0.7 + phase;
  // If aggro'd on a known player in the room, smoothly lean toward that player (clamped around homeX/homeY)
  if (ent.aggroUserId && G) {
    let targetX = null;
    let targetY = null;
    if (String(G.user?.id || '') === String(ent.aggroUserId) && G.P) {
      targetX = G.P.x;
      targetY = G.P.y;
    } else if (G.remotePlayers instanceof Map) {
      const rp = G.remotePlayers.get(String(ent.aggroUserId));
      if (rp && Number.isFinite(rp.x) && Number.isFinite(rp.y)) {
        targetX = rp.x;
        targetY = rp.y;
      }
    }
    if (targetX != null && targetY != null) {
      const dx = targetX - ent.homeX;
      const dy = targetY - ent.homeY;
      const dist = Math.hypot(dx, dy);
      const maxLeash = ent.boss ? 280 : 220;
      if (dist > 36 && dist <= 520) {
        const pull = Math.min(maxLeash, dist - 34) / Math.max(1, dist);
        return { x: ent.homeX + dx * pull, y: ent.homeY + dy * pull };
      }
    }
  }
  const amp = ent.boss ? 22 : 16;
  return {
    x: ent.homeX + Math.cos(t) * amp,
    y: ent.homeY + Math.sin(t * 0.85) * (amp * 0.7),
  };
}

export async function syncServerDungeonOnEnter(G, dungeonDef, cycleKey, layout) {
  if (!G || !G.P || !dungeonDef) return { ok: false, error: 'Thiếu dữ liệu phó bản.' };
  if (!hasServerDungeonTransport()) {
    return { ok: false, code: 'NO_SERVER_TRANSPORT', error: 'Chưa kết nối máy chủ phó bản.' };
  }
  const floorConfig = buildServerFloorConfigFromLayout(dungeonDef, layout);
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
  _lastAppliedInstanceVersion = Number(res.instance.instance_version) || 1;
  _processedMobAttackKeys.clear();
  _pendingHits = [];
  _pendingSupportScore = 0;
  if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }
  _roomTransport?.subscribeRoom?.(_activeRoomInstanceId);

  return {
    ok: true,
    created: !!res.created,
    instance: res.instance,
    entities,
    contributions: Array.isArray(res.contributions) ? res.contributions : [],
    serverNowMs: Number(res.serverNowMs) || getSyncedServerNow(),
  };
}

export function stopServerDungeonAiLoop() {
  if (_aiTickTimer) { clearInterval(_aiTickTimer); _aiTickTimer = null; }
  _aiTickInFlight = false;
}

export function startServerDungeonAiLoop(G) {
  stopServerDungeonAiLoop();
  if (!G || !G.dungeon?.serverInstanceId) return;
  // Immediate initial sync so PostgreSQL knows this player's coordinates right away
  stepServerDungeonAiNow(G).catch(() => {});
  if (typeof setInterval === 'function') {
    _aiTickTimer = setInterval(() => {
      if (!G?.dungeon?.isServerAuthoritative || !G.dungeon.serverInstanceId) {
        stopServerDungeonAiLoop();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      stepServerDungeonAiNow(G).catch(() => {});
    }, 350);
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
      playerHp: P.hp,
      playerMaxHp: P.mhp,
      isAlive: !dg.ghostMode && (P.hp || 0) > 0,
      characterName: P.name || 'Tu Sĩ',
    });
    const t1 = Date.now();
    if (res && res.ok) {
      if (Number.isFinite(Number(res.serverNowMs))) {
        applyServerNowSample(Number(res.serverNowMs), t0, t1);
      }
      if (res.staleFloor && dg.dungeonDef) {
        // Resync floor cleanly if PostgreSQL already moved to Floor X+1
        const synced = await syncServerDungeonOnEnter(G, dg.dungeonDef, dg.serverCycleKey || '', dg);
        if (synced?.ok && synced.instance && Number(synced.instance.current_floor) > Number(dg.floor)) {
          _onFloorTransitionHook?.(G, Number(synced.instance.current_floor), synced.instance, synced.entities, synced.contributions);
        }
        return res;
      }
      applyServerDungeonAiDelta(G, res, { fromBroadcast: false });
      const hasChanges = (Array.isArray(res.changedEntities) && res.changedEntities.length > 0)
        || (Array.isArray(res.mobAttacks) && res.mobAttacks.length > 0);
      if (!res.skipped && hasChanges) {
        _roomTransport?.broadcastAiDelta?.(dg.serverInstanceId, {
          instanceId: dg.serverInstanceId,
          currentFloor: res.currentFloor,
          instanceVersion: res.instanceVersion,
          mobsAlive: res.mobsAlive,
          bossAlive: res.bossAlive,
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

export function applyServerDungeonAiDelta(G, delta, { fromBroadcast = false } = {}) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !delta) return false;
  if (delta.instanceId && dg.serverInstanceId && String(delta.instanceId) !== String(dg.serverInstanceId)) return false;

  const incomingVer = Number(delta.instanceVersion) || 0;
  if (incomingVer > 0 && incomingVer < _lastAppliedInstanceVersion) {
    // Ignore stale out-of-order instance counts, still process unseen mobAttacks below
  } else if (incomingVer >= _lastAppliedInstanceVersion) {
    _lastAppliedInstanceVersion = Math.max(_lastAppliedInstanceVersion, incomingVer);
    if (dg.serverInstance) {
      if (Number.isFinite(Number(delta.mobsAlive))) dg.serverInstance.mobs_alive = Math.max(0, Number(delta.mobsAlive));
      if (typeof delta.bossAlive === 'boolean') dg.serverInstance.boss_alive = delta.bossAlive;
      dg.serverInstance.instance_version = _lastAppliedInstanceVersion;
    }
  }

  const byId = new Map();
  for (const e of (dg.enemies || [])) {
    if (e && e.serverEntityId) byId.set(String(e.serverEntityId), e);
  }

  for (const ch of (Array.isArray(delta.changedEntities) ? delta.changedEntities : [])) {
    const ent = byId.get(String(ch.id));
    if (!ent) continue;
    const nextVer = Number(ch.state_version) || 0;
    if (nextVer > 0 && nextVer < (ent.stateVersion || 0)) continue;
    ent.stateVersion = Math.max(ent.stateVersion || 0, nextVer);
    if (Number.isFinite(Number(ch.x))) ent.serverX = Number(ch.x);
    if (Number.isFinite(Number(ch.y))) ent.serverY = Number(ch.y);
    if (ch.ai_state) ent.aiState = String(ch.ai_state);
    ent.aggroUserId = ch.aggro_user_id || null;
    if (Number.isFinite(Number(ch.hp))) ent.hp = Math.max(0, Number(ch.hp));
    if (ch.status === 'dead' || ent.hp <= 0) ent.dead = 1;
    if (Number.isFinite(Number(ch.attack_seq))) ent.attackSeq = Math.max(ent.attackSeq || 0, Number(ch.attack_seq));
  }

  // Remove any dead mobs immediately so mobsAlive & rendered entities NEVER diverge!
  if (Array.isArray(dg.enemies)) {
    const beforeLen = dg.enemies.length;
    dg.enemies = dg.enemies.filter((e) => !e.dead);
    if (dg.enemies.length !== beforeLen) G.E = dg.enemies;
  }

  // Process Server-Authoritative Mob & Boss Attacks (visible on ALL screens + real HP loss on target!)
  const selfUid = String(G.user?.id || '');
  for (const atk of (Array.isArray(delta.mobAttacks) ? delta.mobAttacks : [])) {
    if (!atk || !atk.entityId) continue;
    const key = `${atk.entityId}:${atk.attackSeq || 0}`;
    if (_processedMobAttackKeys.has(key)) continue;
    _processedMobAttackKeys.add(key);
    if (_processedMobAttackKeys.size > 300) {
      const first = _processedMobAttackKeys.values().next().value;
      if (first) _processedMobAttackKeys.delete(first);
    }

    const ent = byId.get(String(atk.entityId));
    const fx = Number(atk.fromX ?? ent?.x ?? 0);
    const fy = Number(atk.fromY ?? ent?.y ?? 0);
    const tx = Number(atk.targetX ?? fx);
    const ty = Number(atk.targetY ?? fy);
    const ang = Math.atan2(ty - fy, tx - fx);

    if (ent) {
      ent.lungeTimer = 0.24;
      ent.lungeAngle = ang;
      ent.facingLeft = Math.cos(ang) < 0;
    }

    // Vivid attack visual visible on BOTH target screen AND onlooker screens!
    if (Array.isArray(G.FX)) {
      if (atk.ranged || atk.isBoss) {
        G.FX.push({
          k: 'pierce_beam',
          x: fx, y: fy, x2: tx, y2: ty,
          w: atk.isBoss ? 28 : 16,
          c: atk.isBoss ? '#ff1744' : '#ff5252',
          c2: '#ffe082',
          life: 0.30, m: 0.30,
        });
      } else {
        G.FX.push({
          k: 'claw_slash',
          x: tx, y: ty, a: ang,
          step: (atk.attackSeq || 0) % 2,
          range: 56,
          c: '#ff1744', c2: '#ff8a80',
          life: 0.28, m: 0.28,
        });
      }
      for (let s = 0; s < 4; s++) {
        const sa = ang + (s - 1.5) * 0.45;
        G.FX.push({ k: 'p', x: tx, y: ty, vx: Math.cos(sa) * 120, vy: Math.sin(sa) * 120, c: '#ff5252', r: 3.0, life: 0.22, m: 0.22 });
      }
    }

    // Apply real damage to the targeted player + immediately broadcast `hp_sync`!
    if (selfUid && String(atk.targetUserId) === selfUid && G.P && !dg.ghostMode) {
      const dmgRaw = Math.max(12, Number(atk.damage) || 24);
      const mobLv = Math.max(1, Number(atk.entityLv ?? ent?.lv) || 1);
      const attackerRef = ent || { isServerAuthoritative: true, lv: mobLv, nm: atk.entityName || 'Quái Bí Cảnh' };
      G.hurtPlayer?.(dmgRaw, mobLv, true, attackerRef);
      G.P.hurtFlash = 0.24;
      _roomTransport?.broadcastHpSync?.(G);
    }
  }

  return true;
}

export function leaveServerDungeonRoom() {
  stopServerDungeonAiLoop();
  if (_batchTimer) { clearTimeout(_batchTimer); _batchTimer = null; }
  if (_pgResyncTimer) { clearTimeout(_pgResyncTimer); _pgResyncTimer = null; }
  _pendingHits = [];
  _pendingSupportScore = 0;
  _flushInFlight = false;
  _lastAppliedInstanceVersion = 0;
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
  const instId = G.dungeon.serverInstanceId || _activeRoomInstanceId;
  if (!instId) return false;
  const safeDmg = Math.max(1, Math.round(Number(damage) || 1));
  _pendingHits.push({
    entityId: String(entity.serverEntityId),
    damage: safeDmg,
    damageType,
    isCrit: !!isCrit,
    attackerX: Math.round(G.P?.x || 0),
    attackerY: Math.round(G.P?.y || 0),
  });
  entity.hit = 0.14;
  audio.playHit?.();
  scheduleActionFlush(G);
  return true;
}

function scheduleActionFlush(G) {
  if (_batchTimer) return;
  _batchTimer = setTimeout(() => {
    _batchTimer = null;
    flushServerDungeonActions(G).catch(() => {});
  }, 110);
}

export async function flushServerDungeonActions(G) {
  if (_flushInFlight) return { ok: true, deferred: true };
  if (!_transport || typeof _transport.applyAction !== 'function') return { ok: false, code: 'NO_TRANSPORT' };
  const dg = G?.dungeon;
  const instId = dg?.serverInstanceId || _activeRoomInstanceId;
  if (!dg || !dg.isDungeon100 || !instId) return { ok: false, skipped: true };
  if (_pendingHits.length === 0 && _pendingSupportScore <= 0) return { ok: true, empty: true };

  const hits = _pendingHits.splice(0, 40);
  const supScore = _pendingSupportScore;
  _pendingSupportScore = 0;
  _flushInFlight = true;

  const t0 = Date.now();
  try {
    const res = await _transport.applyAction({
      instanceId: instId,
      floor: dg.floor,
      hits,
      supportScore: supScore,
    });
    const t1 = Date.now();
    if (res && res.ok) {
      if (Number.isFinite(Number(res.serverNowMs))) {
        applyServerNowSample(Number(res.serverNowMs), t0, t1);
      }
      applyServerDungeonDelta(G, res, { fromBroadcast: false });
      _roomTransport?.broadcastRoom?.(instId, {
        instanceId: instId,
        instance: res.instance,
        instanceVersion: res.instanceVersion || res.instance?.instance_version || 0,
        updatedEntities: res.updatedEntities || [],
        topContributions: res.topContributions || [],
        floorAdvanced: !!res.floorAdvanced,
        newFloor: res.newFloor || null,
        newFloorEntities: res.newFloorEntities || [],
        cleared: !!res.cleared,
        serverNowMs: res.serverNowMs || getSyncedServerNow(),
      });
    }
    return res;
  } finally {
    _flushInFlight = false;
    if (_pendingHits.length > 0 || _pendingSupportScore > 0) {
      scheduleActionFlush(G);
    }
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

export function applyServerDungeonDelta(G, delta, { fromBroadcast = false } = {}) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !delta) return false;
  const inst = delta.instance;
  if (inst && dg.serverInstanceId && String(inst.id) !== String(dg.serverInstanceId)) return false;

  const incomingVer = Number(delta.instanceVersion ?? inst?.instance_version) || 0;
  if (inst) {
    if (incomingVer === 0 || incomingVer >= _lastAppliedInstanceVersion) {
      if (incomingVer > _lastAppliedInstanceVersion) _lastAppliedInstanceVersion = incomingVer;
      dg.serverInstance = inst;
    }
  }
  applyContributionsArray(dg, delta.topContributions || delta.contributions);

  const byId = new Map();
  for (const e of (dg.enemies || [])) {
    if (e && e.serverEntityId) byId.set(String(e.serverEntityId), e);
  }

  for (const upd of (delta.updatedEntities || [])) {
    const ent = byId.get(String(upd.id));
    if (!ent) continue;
    const nextVer = Number(upd.state_version) || 0;
    if (nextVer > 0 && nextVer < (ent.stateVersion || 0)) continue;
    ent.stateVersion = Math.max(ent.stateVersion || 0, nextVer);
    ent.hp = Math.max(0, Number(upd.hp) || 0);
    ent.dead = (upd.status === 'dead' || ent.hp <= 0) ? 1 : 0;
    if (upd.aggro_user_id) ent.aggroUserId = upd.aggro_user_id;
    if (upd.ai_state) ent.aiState = String(upd.ai_state);
    if (Number.isFinite(Number(upd.x))) ent.serverX = Number(upd.x);
    if (Number.isFinite(Number(upd.y))) ent.serverY = Number(upd.y);
    ent.hit = 0.14;
    // Crisp knock-jiggle feedback (4px) + impact sparks on hit!
    ent.jiggleTimer = 0.09;
    ent.jiggleX = (Math.random() - 0.5) * 8;
    ent.jiggleY = (Math.random() - 0.5) * 6;

    const validDmg = Number(upd.validDamage) || 0;
    if (validDmg > 0 && Array.isArray(G.FX)) {
      const dmgType = upd.damageType || 'physical';
      const isCrit = Boolean(upd.isCrit);
      const dmgColor = dmgType === 'true'
        ? '#ffffff'
        : dmgType === 'magic'
          ? (isCrit ? '#e040fb' : '#b388ff')
          : (isCrit ? '#ff3d00' : '#ffb74d');
      G.FX.push({ k: 't', x: ent.x, y: ent.y - 20, txt: isCrit ? `💥${validDmg}!` : `${validDmg}`, c: dmgColor, life: isCrit ? 0.9 : 0.7, m: isCrit ? 0.9 : 0.7 });
    }
    if (upd.killed && Array.isArray(G.FX)) {
      G.FX.push({ k: 'r', x: ent.x, y: ent.y, r: ent.boss ? 56 : 28, c: ent.boss ? '#ffd54a' : '#ff8a65', life: 0.45, m: 0.45 });
    }
  }

  // Remove dead entities from live render list cleanly (keeping Boss ref if needed for death animation)
  if (Array.isArray(dg.enemies)) {
    dg.enemies = dg.enemies.filter((e) => !e.dead);
    G.E = dg.enemies;
  }

  // Credit drops/XP/gold for kills confirmed on this actor's action call
  if (!fromBroadcast && Array.isArray(delta.drops) && G.P) {
    for (const dr of delta.drops) {
      if (dr.xp > 0) G.gainXp?.(dr.xp);
      if (dr.gold > 0) G.P.gold = (G.P.gold || 0) + Number(dr.gold);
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

  // AUTOMATIC SERVER-DRIVEN FLOOR TRANSITION (ALL PLAYERS TRANSITION TOGETHER!)
  if (delta.floorAdvanced && Number(delta.newFloor) > Number(dg.floor) && Array.isArray(delta.newFloorEntities)) {
    const hydratedNext = delta.newFloorEntities
      .map((row) => hydrateServerEntityToRenderMob(row, dg.dungeonDef))
      .filter(Boolean);
    if (typeof _onFloorTransitionHook === 'function') {
      _onFloorTransitionHook(G, Number(delta.newFloor), inst, hydratedNext, delta.topContributions || []);
    }
  } else if (delta.cleared && !dg.settled) {
    dg.settled = true;
    const msg = `🏆 Toàn đội đã chinh phục [${dg.baseName || dg.name}] (${dg.maxFloors}/${dg.maxFloors} tầng)!`;
    G.say?.(msg, 5.5);
    if (typeof document !== 'undefined') showToast(msg, 'success', 4500);
    audio.playLevelUp?.();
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

  // Apply fast entity HP/status patch immediately if it's a dungeon_entities row
  if (row.entity_kind && row.id) {
    applyServerDungeonDelta(G, { updatedEntities: [row] }, { fromBroadcast: true });
  }
  // If dungeon_instances advanced floor and we missed the broadcast, resync full floor from Server!
  if (row.current_floor && Number(row.current_floor) > Number(dg.floor) && !_pgResyncTimer) {
    _pgResyncTimer = setTimeout(async () => {
      _pgResyncTimer = null;
      if (!G?.dungeon?.isDungeon100 || !G.dungeon.dungeonDef) return;
      const synced = await syncServerDungeonOnEnter(G, G.dungeon.dungeonDef, G.dungeon.serverCycleKey || '', G.dungeon);
      if (synced?.ok && synced.instance && Number(synced.instance.current_floor) > Number(G.dungeon.floor)) {
        if (typeof _onFloorTransitionHook === 'function') {
          _onFloorTransitionHook(G, Number(synced.instance.current_floor), synced.instance, synced.entities, synced.contributions);
        }
      }
    }, 180);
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

