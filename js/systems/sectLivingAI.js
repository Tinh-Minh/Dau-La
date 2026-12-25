// ============================================================================
// LIVING SECT AI, 9 OFFICES, HỘ SƠN TRẬN RANGED BARRIER & FOUNDER-CLASS DEFENSE
// (v2.3.0 — Living Open-World Sect Compound Engine)
//
// Core Guarantees:
//   1. Spatial layout for all 9 facilities + Hidden Sanctum across 4 tiers (0 overlap).
//   2. Live animated NPC disciples from `sect.npc_disciples` (300 unique templates),
//      following Day/Night worldClock schedule, working with ambient bubbles.
//   3. HỘ SƠN TRẬN HARD LAW: Blocks 100% ranged projectiles, AoE, cones, and
//      targeted attacks from outsiders standing OUTSIDE the compound targeting
//      anyone/anything INSIDE the compound (only Main Gate face can be hit!).
//   4. GATE ALARM & TOTAL MOBILIZATION:
//      - Main Gate taking damage triggers immediate Sect Alarm.
//      - Outer, Inner, Instructor & Elder NPCs rush to the Gate and fight using
//        ACTUAL active skills of `sect.founder_class_id` (0 NaN, safeNum guarded!).
//      - Core/Personal disciples (`core` / `personal`) automatically switch to
//        `state = 'hidden'` and retreat into `sect_hidden_sanctum` (immune to damage)
//        unless Leader explicitly toggles `mobilizeCore = true`.
//      - Anti-exploit: 650px leash radius from Gate; 0 EXP/Gold/Loot drop on kill;
//        auto stand-down after 25s with no threats.
// ============================================================================

import { FACTION_BY_ID, FACTIONS } from '../config/factions.js';
import { isTabHidden, VFX_HARD_CAPS } from '../core/tabLifecycleManager.js';
import {
  SECT_FACILITIES,
  SECT_FACILITY_BY_KEY,
  SECT_OFFICE_BY_ID,
  SECT_OFFICE_ROLES,
  getDiscipleTemplate,
  createStarterSectDisciples,
} from '../data/sectDisciples300.js';
import { drawLivingSectDisciple } from '../render/discipleSpriteRenderer.js';
import { getSyncedWorldNowMs } from '../core/worldClock.js';
import { audio } from '../core/audio.js';

export const SECT_DEFENSE_LEASH_RADIUS = 650;
export const SECT_ALARM_TIMEOUT_MS = 25_000;
const GATE_HALF_W = 105;

function sNum(v, fb = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

// Runtime NPC entities per sectId (never serialized raw into DB)
const _livingNpcsBySect = new Map(); // sectId -> Array<RuntimeNpc>
const _alarmStateBySect = new Map(); // sectId -> { active, startedAt, lastThreatAt, attackerId, attackerX, attackerY, mobilizeCore }
const _barrierToastThrottle = new Map();

export function resolveFounderFaction(founderClassId) {
  const raw = String(founderClassId || '').trim().toLowerCase();
  if (FACTION_BY_ID[raw]) return FACTION_BY_ID[raw];
  // Alias mapping (e.g. 'kiem_tu' -> kiemdao/thanhvan, 'nho_tu' -> nhogia, etc.)
  const alias = {
    kiem_tu: 'thanhvankiem',
    kiem: 'thanhvankiem',
    nho_tu: 'nhogia',
    dao_tu: 'huyethondao',
    phap_su: 'hoaphuonghoang',
    y_tu: 'duocvuongcoc',
  };
  if (alias[raw] && FACTION_BY_ID[alias[raw]]) return FACTION_BY_ID[alias[raw]];
  const partial = FACTIONS.find((f) => f.id.toLowerCase().includes(raw) || f.n.toLowerCase().includes(raw));
  return partial || FACTIONS[0];
}

export function getFounderSkillsForRank(founderClassId, rank = 'outer') {
  const fac = resolveFounderFaction(founderClassId);
  const allSk = Array.isArray(fac?.sk) ? fac.sk : [];
  if (allSk.length === 0) {
    return [{ id: 'fallback_strike', n: 'Hộ Sơn Kiếm Khí', d: 1.4, cd: 2.2, range: 260, c: '#F5C451', factionId: fac?.id || 'base' }];
  }
  if (rank === 'elder') return allSk.slice(0, Math.min(5, allSk.length));
  if (rank === 'instructor') return allSk.slice(0, Math.min(3, allSk.length));
  if (rank === 'inner' || rank === 'core' || rank === 'personal') return allSk.slice(0, Math.min(2, allSk.length));
  return allSk.slice(0, Math.min(2, allSk.length));
}

/**
 * Exact non-overlapping layout coordinates for all 9 facilities + Hidden Sanctum
 * inside any 4-tier open-world sect compound!
 */
export function getSectFacilityLayout(sect, tierZones) {
  const b = tierZones.bounds;
  const t1 = tierZones.tier1;
  const t2 = tierZones.tier2;
  const t3 = tierZones.tier3;

  return {
    herb_garden:        { key: 'herb_garden',        x: b.cx - 460, y: t2.cy + 310, w: 150, h: 136, tier: 2, sprite: 'sect_herb_garden' },
    alchemy_furnace:    { key: 'alchemy_furnace',    x: b.cx - 460, y: t2.cy + 10,  w: 136, h: 136, tier: 2, sprite: 'sect_alchemy_furnace' },
    blacksmith_forge:   { key: 'blacksmith_forge',   x: b.cx + 460, y: t2.cy + 10,  w: 148, h: 136, tier: 2, sprite: 'sect_blacksmith_forge' },
    fishing_pond:       { key: 'fishing_pond',       x: b.cx + 460, y: t2.cy + 310, w: 164, h: 142, tier: 2, sprite: 'sect_fishing_pond' },
    beast_ranch:        { key: 'beast_ranch',        x: b.cx - 460, y: t2.cy - 270, w: 160, h: 138, tier: 2, sprite: 'sect_beast_ranch' },
    training_ground:    { key: 'training_ground',    x: b.cx,       y: t2.cy + 40,  w: 168, h: 142, tier: 2, sprite: 'sect_training_ground' },
    scripture_pavilion: { key: 'scripture_pavilion', x: b.cx - 300, y: t3.cy - 75,  w: 215, h: 225, tier: 3, sprite: 'sect_library_pavilion' },
    enforcement_hall:   { key: 'enforcement_hall',   x: b.cx + 310, y: t3.cy - 75,  w: 184, h: 172, tier: 3, sprite: 'sect_enforcement_hall' },
    guardian_tower:     { key: 'guardian_tower',     x: b.cx - 320, y: b.bottom - 90, w: 126, h: 158, tier: 1, sprite: 'sect_watchtower' },
    hidden_sanctum:     { key: 'hidden_sanctum',     x: b.cx - 880, y: t3.cy + 40,  w: 156, h: 146, tier: 3, sprite: 'sect_hidden_sanctum' },
    dorm_home:          { key: 'dorm_home',          x: b.cx + 560, y: t2.cy - 220, w: 160, h: 140, tier: 2, sprite: 'sect_disciple_dorm' },
    gate:               { key: 'gate',               x: b.cx,       y: b.bottom - 20, w: 220, h: 160, tier: 1, sprite: 'sect_grand_gate' },
  };
}

// ============================================================================
// HỘ SƠN TRẬN BARRIER LAW — 100% RANGED / AOE / TARGETED ATTACK BLOCKING
// ============================================================================
function getBoundsRaw(sect) {
  const halfW = Math.round((sect.compound_w || (sect.radius || 1400) * 2) / 2);
  const halfH = Math.round((sect.compound_h || (sect.radius || 1400) * 2) / 2);
  const cx = sNum(sect.center_x, 0);
  const cy = sNum(sect.center_y, 0);
  return { cx, cy, halfW, halfH, left: cx - halfW, right: cx + halfW, top: cy - halfH, bottom: cy + halfH };
}

export function isPointInsideSectCompound(sect, x, y, inset = 10) {
  if (!sect) return false;
  const b = getBoundsRaw(sect);
  return x >= b.left + inset && x <= b.right - inset && y >= b.top + inset && y <= b.bottom - inset;
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const cross = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

/**
 * HARD LAW:
 * Returns true if an attack originating at `attackerPos` targeting `targetPos`
 * is blocked by `sect`'s Hộ Sơn Trận / Outer Stone Walls OR Locked Tier-4 Master Gate!
 *  - While `gate_hp > 0`: ANY attack from OUTSIDE into INSIDE is 100% blocked!
 *  - Even if `gate_hp <= 0`: ANY shot crossing intact North/East/West/South walls
 *    (outside the South Main Gate opening) is still 100% blocked!
 *  - TIER 4 MASTER GATE LAW: While `inner_gate_hp > 0`, ANY ranged/AoE/targeted
 *    attack crossing from Tier 1/2/3 (`y >= yWall34`) into Tier 4 (`y < yWall34`)
 *    by anyone other than the Sect Creator (`leader_user_id`) is 100% blocked!
 */
export function isBlockedBySectBarrier(attackerPos, targetPos, sect, attackerUserId = null) {
  if (!attackerPos || !targetPos || !sect) return false;
  const ax = sNum(attackerPos.x, 0);
  const ay = sNum(attackerPos.y, 0);
  const tx = sNum(targetPos.x, 0);
  const ty = sNum(targetPos.y, 0);

  const b = getBoundsRaw(sect);
  const attInside = isPointInsideSectCompound(sect, ax, ay, 8);
  const tgtInside = isPointInsideSectCompound(sect, tx, ty, 8);

  // Tier 4 Master Gate ranged-attack hard block (even when both attacker & target are inside compound!)
  if (attInside && tgtInside) {
    const innerHp = sect.inner_gate_hp != null ? sNum(sect.inner_gate_hp, 15000) : 15000;
    if (innerHp > 0) {
      const yWall34 = Math.round(b.cy - b.halfH * 0.64);
      const isLeader = attackerUserId != null && String(attackerUserId).trim().toLowerCase() === String(sect.leader_user_id || '').trim().toLowerCase();
      if (!isLeader && ay >= yWall34 && ty < yWall34) {
        return true;
      }
    }
    return false;
  }
  if (!attInside && !tgtInside) return false;

  // Outside -> Inside (or Inside -> Outside across closed barrier)
  const gateIntact = sNum(sect.gate_hp, 0) > 0;
  if (gateIntact && !attInside && tgtInside) {
    return true;
  }

  // Even if gate is broken, intact wall segments still block diagonal/wall-piercing attacks!
  const wallSegs = [
    [b.left, b.top, b.right, b.top],                                 // North wall
    [b.left, b.top, b.left, b.bottom],                               // West wall
    [b.right, b.top, b.right, b.bottom],                             // East wall
    [b.left, b.bottom, b.cx - GATE_HALF_W, b.bottom],                // South-West wall
    [b.cx + GATE_HALF_W, b.bottom, b.right, b.bottom],               // South-East wall
  ];
  if (gateIntact) {
    wallSegs.push([b.cx - GATE_HALF_W, b.bottom, b.cx + GATE_HALF_W, b.bottom]);
  }
  for (const [x1, y1, x2, y2] of wallSegs) {
    if (segmentsIntersect(ax, ay, tx, ty, x1, y1, x2, y2)) return true;
  }
  return false;
}

export function checkAnySectBarrierBlock(attackerPos, targetPos, sectsList, attackerUserId = null) {
  if (!Array.isArray(sectsList) || sectsList.length === 0) return null;
  for (const sect of sectsList) {
    if (isBlockedBySectBarrier(attackerPos, targetPos, sect, attackerUserId)) {
      return sect;
    }
  }
  return null;
}

export function emitBarrierBlockedFx(G, x, y, sectId = 'sect') {
  if (!G || !Array.isArray(G.FX)) return;
  G.FX.push({ k: 'r', x, y, r: 42, c: '#38BDF8', life: 0.35, m: 0.35 });
  const now = Date.now();
  const prev = _barrierToastThrottle.get(sectId) || 0;
  if (now - prev > 900) {
    _barrierToastThrottle.set(sectId, now);
    G.FX.push({ k: 't', x, y: y - 28, txt: '🛡️ Hộ Sơn Trận chặn đòn tầm xa!', c: '#7DD3FC', life: 1.0, m: 1.0 });
  }
}

/**
 * Intercepts a moving projectile (`G.B[i]`) the exact frame it crosses into
 * any sect's intact barrier/wall from outside!
 */
export function interceptProjectileBySectBarriers(G, proj, prevX, prevY, sectsList) {
  if (!proj || !Array.isArray(sectsList) || sectsList.length === 0) return false;
  const originX = proj.originX != null ? proj.originX : prevX;
  const originY = proj.originY != null ? proj.originY : prevY;
  const shooterId = proj.from === 'p' ? (G?.user?.id || G?._guestRtId || null) : null;
  const blockedSect = checkAnySectBarrierBlock(
    { x: originX, y: originY },
    { x: proj.x, y: proj.y },
    sectsList,
    shooterId,
  );
  if (blockedSect) {
    proj.life = 0;
    emitBarrierBlockedFx(G, proj.x, proj.y, blockedSect.id);
    return true;
  }
  return false;
}

// ============================================================================
// OFFICE BONUSES & SERVER-COMPATIBLE FACILITY HARVEST PREVIEW
// ============================================================================
export function getSectDefenseOfficeBuffs(sect) {
  const list = Array.isArray(sect?.npc_disciples) ? sect.npc_disciples : [];
  const hasOffice = (oid) => list.some((d) => d.officeRole === oid);
  return {
    atkMult: 1.0 + (hasOffice('elder_guardian') ? 0.18 : 0) + (hasOffice('elder_scripture') ? 0.12 : 0),
    armorMult: hasOffice('elder_forge') ? 1.20 : 1.0,
    healPerTickPct: hasOffice('elder_alchemy') ? 0.08 : 0,
    slowEnemyPct: hasOffice('elder_herb') ? 0.35 : 0,
    stunBonusSec: hasOffice('elder_enforcement') ? 0.8 : 0,
    moraleImmune: hasOffice('elder_law'),
    gateRegenPerSec: hasOffice('elder_forge') ? 12 : 0,
  };
}

export function computeFacilityProduction(sect, facilityKey, nowMs = getSyncedWorldNowMs()) {
  const def = SECT_FACILITY_BY_KEY[facilityKey];
  if (!def || !sect) return { amount: 0, mult: 1, specialtyMatched: false, level: 1, elapsedHours: 0 };
  const facState = sect.facilities?.[facilityKey] || {};
  const level = Math.max(1, Math.min(5, Number(facState.level) || 1));
  const lastTs = facState.last_harvest_at
    ? new Date(facState.last_harvest_at).getTime()
    : (sect.last_harvest_at ? new Date(sect.last_harvest_at).getTime() : (nowMs - 600_000));
  const elapsedHours = Math.max(0, Math.min(24, (nowMs - lastTs) / 3_600_000));

  const list = Array.isArray(sect.npc_disciples) ? sect.npc_disciples : [];
  const assignedElder = list.find((d) => d.officeRole === def.officeRole);
  const hasElder = !!assignedElder;
  const specialtyMatched = !!(
    assignedElder &&
    (assignedElder.specialty === def.specialty || (def.officeRole === 'elder_beast' && (assignedElder.specialty === 'beast' || assignedElder.specialty === 'fishing')))
  );
  const hasLawElder = list.some((d) => d.officeRole === 'elder_law');

  let mult = 1.0 + (level - 1) * 0.35;
  if (hasElder) mult *= 1.25;
  if (specialtyMatched) mult *= 1.50; // +50% Đúng Người Đúng Việc!
  if (hasLawElder) mult *= 1.15;

  const amount = elapsedHours >= (1 / 60) ? Math.max(1, Math.floor(def.basePerHour * elapsedHours * mult)) : 0;
  return {
    amount,
    mult: Math.round(mult * 100) / 100,
    level,
    hasElder,
    specialtyMatched,
    hasLawElder,
    elapsedHours,
    resourceKey: def.resourceKey,
    resourceName: def.resourceName,
  };
}

// ============================================================================
// ALARM & MOBILIZATION API
// ============================================================================
export function getSectAlarmState(sectId) {
  return _alarmStateBySect.get(String(sectId)) || {
    active: false,
    startedAt: 0,
    lastThreatAt: 0,
    attackerId: null,
    attackerX: 0,
    attackerY: 0,
    mobilizeCore: false,
  };
}

export function setSectMobilizeCore(sectId, mobilize) {
  const cur = getSectAlarmState(sectId);
  cur.mobilizeCore = !!mobilize;
  _alarmStateBySect.set(String(sectId), cur);
  return cur;
}

export function triggerSectDefenseAlarm(G, sect, attackerInfo = {}) {
  if (!sect || !sect.id) return null;
  const nowMs = getSyncedWorldNowMs();
  const prev = getSectAlarmState(sect.id);
  const wasActive = prev.active;
  const b = getBoundsRaw(sect);
  const next = {
    active: true,
    startedAt: wasActive ? prev.startedAt : nowMs,
    lastThreatAt: nowMs,
    attackerId: attackerInfo.id || prev.attackerId || 'intruder',
    attackerX: sNum(attackerInfo.x, b.cx),
    attackerY: sNum(attackerInfo.y, b.bottom + 40),
    mobilizeCore: !!prev.mobilizeCore,
  };
  _alarmStateBySect.set(String(sect.id), next);

  // Ensure live NPCs exist immediately when alarm rings!
  const npcs = ensureLivingNpcsForSect(sect);
  const sanctumPos = getHiddenSanctumPoint(sect);
  for (const npc of npcs) {
    const isCore = npc.rank === 'core' || npc.rank === 'personal';
    if (isCore && !next.mobilizeCore) {
      npc.state = 'hidden';
      npc.targetX = sanctumPos.x;
      npc.targetY = sanctumPos.y;
      npc.immuneToDamage = true;
    } else if (npc.hp > 0) {
      npc.state = 'defending';
      npc.immuneToDamage = false;
    }
  }

  if (!wasActive && G) {
    G.say?.(`🚨 BÁO ĐỘNG SƠN MÔN [${sect.sect_name}]! Toàn bộ Đệ Tử & Trưởng Lão đang lao ra Cổng Chính phản công; Đệ Tử Nòng Cốt rút vào Mật Thất ẩn náu!`, 4.8);
    audio.playThunder?.();
  }
  return next;
}

export function getHiddenSanctumPoint(sect) {
  const b = getBoundsRaw(sect);
  const yWall23 = Math.round(b.cy - b.halfH * 0.24);
  const yWall34 = Math.round(b.cy - b.halfH * 0.64);
  const t3cy = Math.round((yWall34 + yWall23) / 2);
  return { x: b.cx - 880, y: t3cy + 40 };
}

export function getLivingNpcsForSect(sectId) {
  return _livingNpcsBySect.get(String(sectId)) || [];
}

export function ensureLivingNpcsForSect(sect) {
  if (!sect || !sect.id) return [];
  const key = String(sect.id);
  const src = Array.isArray(sect.npc_disciples) && sect.npc_disciples.length > 0
    ? sect.npc_disciples
    : createStarterSectDisciples(key.charCodeAt(0) || 0);
  if (!Array.isArray(sect.npc_disciples) || sect.npc_disciples.length === 0) {
    sect.npc_disciples = src;
  }

  const existing = _livingNpcsBySect.get(key) || [];
  const byId = new Map(existing.map((n) => [String(n.id), n]));
  const b = getBoundsRaw(sect);
  const yWall12 = Math.round(b.cy + b.halfH * 0.60);
  const yWall23 = Math.round(b.cy - b.halfH * 0.24);
  const yWall34 = Math.round(b.cy - b.halfH * 0.64);
  const tierZones = {
    bounds: b,
    tier1: { cy: Math.round((yWall12 + b.bottom) / 2) },
    tier2: { cy: Math.round((yWall23 + yWall12) / 2) },
    tier3: { cy: Math.round((yWall34 + yWall23) / 2) },
  };
  const layout = getSectFacilityLayout(sect, tierZones);

  const synced = [];
  for (let idx = 0; idx < src.length; idx++) {
    const raw = src[idx];
    const id = String(raw.id || `sd_${idx}`);
    const tpl = getDiscipleTemplate(raw.templateId);
    const zone = layout[raw.assignedZone] || layout[tpl.defaultZone] || layout.training_ground;
    const prev = byId.get(id);
    const lv = Math.max(1, sNum(raw.level, tpl.baseLv));
    const rankMult = raw.rank === 'elder' ? 2.4 : raw.rank === 'instructor' ? 1.85 : (raw.rank === 'core' || raw.rank === 'personal') ? 1.7 : raw.rank === 'inner' ? 1.35 : 1.0;
    const maxHp = Math.round((240 + lv * 28) * rankMult);

    if (prev) {
      prev.name = raw.name || tpl.name;
      prev.templateId = raw.templateId || tpl.id;
      prev.rank = raw.rank || 'outer';
      prev.officeRole = raw.officeRole || null;
      prev.specialty = raw.specialty || tpl.specialty;
      prev.assignedZone = raw.assignedZone || tpl.defaultZone;
      prev.level = lv;
      prev.maxHp = maxHp;
      if (!Number.isFinite(prev.hp) || prev.hp > maxHp) prev.hp = maxHp;
      synced.push(prev);
    } else {
      const ang = (idx * 2.399) % (Math.PI * 2);
      const dist = 36 + (idx % 3) * 18;
      synced.push({
        id,
        sectId: key,
        templateId: raw.templateId || tpl.id,
        name: raw.name || tpl.name,
        rank: raw.rank || 'outer',
        officeRole: raw.officeRole || null,
        specialty: raw.specialty || tpl.specialty,
        assignedZone: raw.assignedZone || tpl.defaultZone,
        level: lv,
        hp: maxHp,
        maxHp,
        x: zone.x + Math.cos(ang) * dist,
        y: zone.y + Math.sin(ang) * dist,
        targetX: zone.x + Math.cos(ang) * dist,
        targetY: zone.y + Math.sin(ang) * dist,
        state: 'working', // 'working' | 'walking' | 'patrolling' | 'defending' | 'hidden'
        immuneToDamage: false,
        noReward: true, // Anti-exploit: killing sect defenders NEVER drops EXP/gold/loot!
        moving: false,
        facingLeft: idx % 2 === 1,
        skillCd: 0.6 + (idx % 4) * 0.4,
        lastSkillId: null,
        lastSkillName: null,
        lastSkillFactionId: null,
        attackFlash: 0,
        speechText: '',
        speechTimer: 0,
        speechCooldown: 3 + (idx % 7) * 2.1,
        wanderTimer: 2 + (idx % 5) * 1.3,
        animOffset: idx * 1.17,
      });
    }
  }

  _livingNpcsBySect.set(key, synced);
  return synced;
}

/**
 * Damage a defending Sect NPC safely:
 *  - Blocked 100% by Hộ Sơn Trận if attacker is outside the compound!
 *  - Blocked 100% if NPC is `hidden` (Core Disciple inside Hidden Sanctum)!
 *  - Anti-exploit: yields 0 EXP, 0 Gold, 0 Loot on defeat.
 */
export function damageLivingSectNpc(G, sect, npc, rawDmg, attackerPos = null) {
  if (!sect || !npc || npc.hp <= 0) return { hit: false, dmg: 0, reason: 'INVALID' };
  if (npc.state === 'hidden' || npc.immuneToDamage) {
    return { hit: false, dmg: 0, reason: 'HIDDEN_IN_SANCTUM' };
  }
  if (attackerPos && isBlockedBySectBarrier(attackerPos, npc, sect)) {
    emitBarrierBlockedFx(G, npc.x, npc.y, sect.id);
    return { hit: false, dmg: 0, reason: 'BLOCKED_BY_BARRIER' };
  }
  const buffs = getSectDefenseOfficeBuffs(sect);
  const dmg = Math.max(1, Math.round(sNum(rawDmg, 1) / buffs.armorMult));
  npc.hp = Math.max(0, npc.hp - dmg);
  if (G && Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: npc.x, y: npc.y - 34, txt: `-${dmg}`, c: '#FCA5A5', life: 0.7, m: 0.7 });
  }
  if (npc.hp <= 0) {
    // Defeated defender retreats to recover — STRICTLY 0 EXP, 0 Gold, 0 Loot!
    npc.state = 'recovering';
    npc.recoverTimer = 18;
    return { hit: true, dmg, defeated: true, expDropped: 0, goldDropped: 0, lootDropped: [] };
  }
  return { hit: true, dmg, defeated: false };
}

/**
 * Executes a single founder-class counter-attack cast by a defending Sect NPC.
 * Exported so unit & browser tests can verify exact founderClassId skill binding & 0 NaN!
 */
export function castDefenderFounderSkill(G, sect, npc, targetPos, onHitTarget = null) {
  const founderId = sect.founder_class_id || 'thanhvankiem';
  const skills = getFounderSkillsForRank(founderId, npc.rank);
  const idx = Math.floor((npc._castSeq || 0) % skills.length);
  npc._castSeq = (npc._castSeq || 0) + 1;
  const sk = skills[idx];
  const buffs = getSectDefenseOfficeBuffs(sect);

  const rankPower = npc.rank === 'elder' ? 2.1 : npc.rank === 'instructor' ? 1.6 : npc.rank === 'inner' ? 1.25 : 1.0;
  const baseAtk = (18 + sNum(npc.level, 10) * 3.4) * rankPower * buffs.atkMult;
  const skillMult = Math.max(0.6, sNum(sk.d, 1.4));
  const rawDmg = Math.max(1, Math.round(baseAtk * skillMult));

  npc.lastSkillId = sk.id;
  npc.lastSkillName = sk.n;
  npc.lastSkillFactionId = sk.factionId || resolveFounderFaction(founderId).id;
  npc.skillCd = Math.max(1.2, Math.min(4.5, sNum(sk.cd, 2.5) * 0.55));
  npc.attackFlash = 0.35;

  const dx = sNum(targetPos?.x, npc.x) - npc.x;
  const dy = sNum(targetPos?.y, npc.y) - npc.y;
  const ang = Math.atan2(dy, dx);
  npc.facingLeft = Math.cos(ang) < 0;

  if (G && Array.isArray(G.FX)) {
    const fac = resolveFounderFaction(founderId);
    const col = fac?.visualSignature?.primaryColor || '#F5C451';
    G.FX.push({ k: 't', x: npc.x, y: npc.y - 54, txt: `⚔️ ${sk.n}`, c: col, life: 0.9, m: 0.9 });
    G.FX.push({ k: 'r', x: npc.x + Math.cos(ang) * 44, y: npc.y + Math.sin(ang) * 44, r: 34, c: col, life: 0.28, m: 0.28 });
  }
  if (typeof onHitTarget === 'function') {
    onHitTarget(rawDmg, sk, buffs);
  }
  return {
    ok: true,
    dmg: rawDmg,
    skillId: sk.id,
    skillName: sk.n,
    factionId: npc.lastSkillFactionId,
    slowPct: buffs.slowEnemyPct,
    stunSec: npc.officeRole === 'elder_enforcement' ? buffs.stunBonusSec : 0,
  };
}

/**
 * Per-frame update of all Living Sect NPCs (viewport/proximity active, 60 FPS safe).
 */
export function updateSectLivingAI(G, dt, sectsList, isMemberFn) {
  if (!G || !G.P || !Array.isArray(sectsList) || sectsList.length === 0) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return;

  const safeDt = Math.max(0, Math.min(0.1, sNum(dt, 0.016)));
  const nowMs = getSyncedWorldNowMs();
  const hour = sNum(G.worldClock?.hour, 12);
  const isNight = hour < 6 || hour >= 20;

  for (const sect of sectsList) {
    const b = getBoundsRaw(sect);
    // Proximity cull: only simulate detailed NPC AI when player is within compound + 1600px
    if (
      G.P.x < b.left - 1600 || G.P.x > b.right + 1600 ||
      G.P.y < b.top - 1600 || G.P.y > b.bottom + 1600
    ) {
      continue;
    }

    const npcs = ensureLivingNpcsForSect(sect);
    const alarm = getSectAlarmState(sect.id);
    const gatePos = { x: b.cx, y: b.bottom - 18 };
    const sanctumPos = getHiddenSanctumPoint(sect);
    const buffs = getSectDefenseOfficeBuffs(sect);

    const yWall12 = Math.round(b.cy + b.halfH * 0.60);
    const yWall23 = Math.round(b.cy - b.halfH * 0.24);
    const yWall34 = Math.round(b.cy - b.halfH * 0.64);
    const layout = getSectFacilityLayout(sect, {
      bounds: b,
      tier1: { cy: Math.round((yWall12 + b.bottom) / 2) },
      tier2: { cy: Math.round((yWall23 + yWall12) / 2) },
      tier3: { cy: Math.round((yWall34 + yWall23) / 2) },
    });

    // Forge Elder passively repairs gate slightly during peace
    if (!alarm.active && buffs.gateRegenPerSec > 0 && sect.gate_hp > 0 && sect.gate_hp < sect.gate_max_hp) {
      sect.gate_hp = Math.min(sect.gate_max_hp, sect.gate_hp + Math.round(buffs.gateRegenPerSec * safeDt));
    }

    // Check active threats (non-member player attacking gate, breaching closed sect,
    // attacking Tier 4 Inner Gate, or entering Flag Circle — runs 24/24 even when Leader is OFFLINE!)
    let activeThreat = null;
    const selfUid = G.user?.id || G._guestRtId;
    const playerIsMember = isMemberFn ? isMemberFn(sect, selfUid) : false;
    const gatePolicy = sect.gate_policy === 'closed' ? 'closed' : 'open';
    const recentlyAttackedMs = sect.last_attacked_at ? new Date(sect.last_attacked_at).getTime() : 0;
    const isUnderRecentAttack = Number.isFinite(recentlyAttackedMs) && (nowMs - recentlyAttackedMs) < SECT_ALARM_TIMEOUT_MS;
    const flagY = Math.round(b.top + (yWall34 - b.top) * 0.72);
    const flagRad = sNum(sect.flag_circle_radius, 130);

    if (!playerIsMember && (G.P.hp || 0) > 0) {
      const distGate = Math.hypot(G.P.x - gatePos.x, G.P.y - gatePos.y);
      const inside = isPointInsideSectCompound(sect, G.P.x, G.P.y, 6);
      const inFlagCircle = Math.hypot(G.P.x - b.cx, G.P.y - flagY) <= flagRad + 20;
      // When gate_policy === 'open' & NOT under attack, peaceful visitors in Tier 1-3 are welcomed!
      // Alarm triggers immediately if:
      //  (a) sect is under attack / alarm active, OR
      //  (b) sect is closed & outsider is inside, OR
      //  (c) outsider enters Tier 4 / Flag Circle!
      const hostileIntrusion = inFlagCircle
        || (inside && (gatePolicy === 'closed' || alarm.active || isUnderRecentAttack || sect.status === 'under_siege' || G.P.y < yWall34));
      if (hostileIntrusion || (alarm.active && distGate <= SECT_DEFENSE_LEASH_RADIUS)) {
        activeThreat = { id: selfUid || 'player', x: G.P.x, y: G.P.y, isLocalPlayer: true };
        if (!alarm.active) {
          triggerSectDefenseAlarm(G, sect, activeThreat);
        } else {
          alarm.lastThreatAt = nowMs;
          alarm.attackerX = G.P.x;
          alarm.attackerY = G.P.y;
        }
      }
    }

    // Auto stand-down after 25s without threats
    if (alarm.active && !activeThreat && nowMs - alarm.lastThreatAt >= SECT_ALARM_TIMEOUT_MS) {
      alarm.active = false;
      _alarmStateBySect.set(String(sect.id), alarm);
      for (const npc of npcs) {
        if (npc.state === 'hidden' || npc.state === 'defending') {
          npc.state = 'walking';
          npc.immuneToDamage = false;
        }
      }
    }

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc.attackFlash > 0) npc.attackFlash = Math.max(0, npc.attackFlash - safeDt);
      if (npc.skillCd > 0) npc.skillCd = Math.max(0, npc.skillCd - safeDt);
      if (npc.speechTimer > 0) npc.speechTimer = Math.max(0, npc.speechTimer - safeDt);

      // Recovery timer if defeated during siege
      if (npc.state === 'recovering') {
        npc.recoverTimer = Math.max(0, sNum(npc.recoverTimer, 0) - safeDt);
        if (npc.recoverTimer <= 0) {
          npc.hp = npc.maxHp;
          npc.x = layout.dorm_home.x;
          npc.y = layout.dorm_home.y;
          npc.state = alarm.active ? 'defending' : 'working';
        }
        continue;
      }

      // Alchemy Elder heals nearby defenders during alarm
      if (alarm.active && buffs.healPerTickPct > 0 && npc.state === 'defending') {
        npc._healTick = (npc._healTick || 0) + safeDt;
        if (npc._healTick >= 4.0) {
          npc._healTick = 0;
          npc.hp = Math.min(npc.maxHp, npc.hp + Math.round(npc.maxHp * buffs.healPerTickPct));
        }
      }

      const isCore = npc.rank === 'core' || npc.rank === 'personal';

      if (alarm.active) {
        if (isCore && !alarm.mobilizeCore) {
          // CORE DISCIPLE HIDING LAW: Retreat into Hidden Sanctum & remain immune!
          npc.state = 'hidden';
          npc.immuneToDamage = true;
          const dx = sanctumPos.x - npc.x;
          const dy = sanctumPos.y - npc.y;
          const d = Math.hypot(dx, dy);
          if (d > 14) {
            const spd = 210;
            npc.x += (dx / d) * spd * safeDt;
            npc.y += (dy / d) * spd * safeDt;
            npc.moving = true;
            npc.facingLeft = dx < 0;
          } else {
            npc.moving = false;
          }
          continue;
        }

        // DEFENDING STATE: Rush to Gate / Intruder & counter-attack with founderClassId skills!
        // Inside compound (Tier 1..4 & Flag Circle): defenders pursue freely anywhere inside compound.
        // Outside Main Gate: enforce 650px leash from Main Gate (anti-kite!).
        npc.state = 'defending';
        npc.immuneToDamage = false;
        const tgtX = activeThreat ? activeThreat.x : alarm.attackerX;
        const tgtY = activeThreat ? activeThreat.y : alarm.attackerY;
        const tgtInside = isPointInsideSectCompound(sect, tgtX, tgtY, 0);

        const distTgtFromGate = Math.hypot(tgtX - gatePos.x, tgtY - gatePos.y);
        let goalX = tgtX;
        let goalY = tgtY;
        if (!tgtInside && distTgtFromGate > SECT_DEFENSE_LEASH_RADIUS) {
          const ratio = (SECT_DEFENSE_LEASH_RADIUS - 30) / distTgtFromGate;
          goalX = gatePos.x + (tgtX - gatePos.x) * ratio;
          goalY = gatePos.y + (tgtY - gatePos.y) * ratio;
        }

        const dx = goalX - npc.x;
        const dy = goalY - npc.y;
        const distToGoal = Math.hypot(dx, dy);
        const attackRange = 210;

        if (distToGoal > attackRange * 0.72) {
          const spd = npc.rank === 'elder' ? 195 : 168;
          npc.x += (dx / distToGoal) * spd * safeDt;
          npc.y += (dy / distToGoal) * spd * safeDt;
          npc.moving = true;
          npc.facingLeft = dx < 0;
        } else {
          npc.moving = false;
        }

        // Hard clamp defender position within 650px of Main Gate during chase!
        const distSelfGate = Math.hypot(npc.x - gatePos.x, npc.y - gatePos.y);
        if (distSelfGate > SECT_DEFENSE_LEASH_RADIUS && npc.y > b.bottom) {
          const r = SECT_DEFENSE_LEASH_RADIUS / distSelfGate;
          npc.x = gatePos.x + (npc.x - gatePos.x) * r;
          npc.y = gatePos.y + (npc.y - gatePos.y) * r;
        }

        if (activeThreat && Math.hypot(activeThreat.x - npc.x, activeThreat.y - npc.y) <= attackRange + 50 && npc.skillCd <= 0) {
          castDefenderFounderSkill(G, sect, npc, activeThreat, (dmg) => {
            if (activeThreat.isLocalPlayer && typeof G.hurtPlayer === 'function') {
              G.hurtPlayer(dmg, npc.level);
            }
          });
        }
        continue;
      }

      // PEACEFUL MODE: Day/Night Schedule + Work Animation + Ambient Speech Bubbles
      npc.immuneToDamage = false;
      const homeFac = isNight && npc.specialty !== 'combat' && npc.specialty !== 'law'
        ? layout.dorm_home
        : (layout[npc.assignedZone] || layout.training_ground);

      npc.wanderTimer = Math.max(0, sNum(npc.wanderTimer, 0) - safeDt);
      if (npc.wanderTimer <= 0) {
        npc.wanderTimer = 3.5 + ((i * 1.73 + nowMs * 0.001) % 4.5);
        const ang = (i * 2.1 + Math.floor(nowMs / 4000) * 0.9) % (Math.PI * 2);
        const rad = 28 + (i % 4) * 14;
        npc.targetX = homeFac.x + Math.cos(ang) * rad;
        npc.targetY = homeFac.y + Math.sin(ang) * rad;
      }

      const dx = npc.targetX - npc.x;
      const dy = npc.targetY - npc.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        const spd = 64;
        npc.x += (dx / d) * spd * safeDt;
        npc.y += (dy / d) * spd * safeDt;
        npc.moving = true;
        npc.facingLeft = dx < 0;
        npc.state = isNight && (npc.specialty === 'combat' || npc.specialty === 'law') ? 'patrolling' : 'walking';
      } else {
        npc.moving = false;
        npc.state = 'working';
      }

      // Update real-time 2.5D terrace elevation on every Sect NPC (matches Tier 1..4 staircases!)
      const yW12 = Math.round(b.cy + b.halfH * 0.60);
      const yW23 = Math.round(b.cy - b.halfH * 0.24);
      const yW34 = Math.round(b.cy - b.halfH * 0.64);
      const onStX = Math.abs(npc.x - b.cx) <= 125;
      if (npc.y < yW34) { npc.zElevation = 4; npc.onSectStairs = false; npc.zVisualLiftPx = 24; }
      else if (npc.y <= yW34 + 88 && onStX) { const u = (yW34 + 88 - npc.y) / 88; npc.zElevation = 3 + u; npc.onSectStairs = true; npc.zVisualLiftPx = Math.round(18 + u * 18); }
      else if (npc.y < yW23) { npc.zElevation = 3; npc.onSectStairs = false; npc.zVisualLiftPx = 18; }
      else if (npc.y <= yW23 + 72 && onStX) { const u = (yW23 + 72 - npc.y) / 72; npc.zElevation = 2 + u; npc.onSectStairs = true; npc.zVisualLiftPx = Math.round(12 + u * 16); }
      else if (npc.y < yW12) { npc.zElevation = 2; npc.onSectStairs = false; npc.zVisualLiftPx = 12; }
      else if (npc.y <= yW12 + 64 && onStX) { const u = (yW12 + 64 - npc.y) / 64; npc.zElevation = 1 + u; npc.onSectStairs = true; npc.zVisualLiftPx = Math.round(6 + u * 16); }
      else { npc.zElevation = 1; npc.onSectStairs = false; npc.zVisualLiftPx = 6; }

      // Periodic ambient speech bubble (strictly skipped while tab is hidden + hard capped <= 20)
      npc.speechCooldown = Math.max(0, sNum(npc.speechCooldown, 5) - safeDt);
      if (npc.speechCooldown <= 0) {
        npc.speechCooldown = 9 + (i % 6) * 2.4;
        if (!isTabHidden()) {
          let activeBubbles = 0;
          for (let bi = 0; bi < npcs.length; bi++) {
            if (npcs[bi] && npcs[bi].speechTimer > 0) activeBubbles += 1;
          }
          if (activeBubbles < VFX_HARD_CAPS.speechBubbles) {
            const tpl = getDiscipleTemplate(npc.templateId);
            const lines = tpl.ambientLines || ['Tu luyện chăm chỉ!'];
            npc.speechText = lines[Math.floor(nowMs / 5000 + i) % lines.length];
            npc.speechTimer = 3.6;
          }
        }
      }
    }
  }
}

export function clearAllSectSpeechBubbles(sectsList = []) {
  if (!Array.isArray(sectsList)) return;
  for (let s = 0; s < sectsList.length; s++) {
    const npcs = sectsList[s]?._livingNpcs;
    if (!Array.isArray(npcs)) continue;
    for (let i = 0; i < npcs.length; i++) {
      if (npcs[i]) {
        npcs[i].speechTimer = 0;
        npcs[i].speechText = '';
      }
    }
  }
}

/**
 * Renders all visible Living Sect NPCs into the main Y-sorted `renderQueue` (60 FPS viewport culled!).
 */
export function enqueueLivingSectNpcsRender(ctx, sectsList, vLeft, vRight, vTop, vBottom, now, renderQueue) {
  if (!Array.isArray(sectsList) || !Array.isArray(renderQueue)) return;
  for (const sect of sectsList) {
    const b = getBoundsRaw(sect);
    if (b.right + 700 < vLeft || b.left - 700 > vRight || b.bottom + 700 < vTop || b.top - 700 > vBottom) continue;
    const npcs = ensureLivingNpcsForSect(sect);
    for (const npc of npcs) {
      if (npc.state === 'recovering') continue;
      if (npc.x < vLeft - 80 || npc.x > vRight + 80 || npc.y < vTop - 80 || npc.y > vBottom + 80) continue;
      const ent = npc;
      renderQueue.push({
        y: ent.y + 18,
        draw: () => drawLivingSectDisciple(ctx, ent, now),
      });
    }
  }
}

export function resetLivingSectRuntime() {
  _livingNpcsBySect.clear();
  _alarmStateBySect.clear();
  _barrierToastThrottle.clear();
}

export { SECT_FACILITIES, SECT_OFFICE_ROLES };
