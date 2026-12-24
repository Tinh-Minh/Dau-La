// ============================================================================
// OPEN-WORLD SECT TERRITORIES, PERIMETER BARRIERS & 5-MINUTE SIEGE WARFARE
// (Upgrade 2 — v1.8.5)
//
// Core Laws Enforced Both Client-Side & Server-Authoritatively (Migration 006):
//   1. Planting `sect_claim_flag` + 1,000 Linh Thạch claims an open-world circular
//      compound on dry land outside cities, NPCs, portals, water, & other sects
//      (center distance >= r1 + r2 + 300px).
//   2. Closed Perimeter Wall + Hộ Sơn Trận strictly blocks ALL walking, dashing,
//      riding, Khinh Công & Flying Mounts from crossing the wall. Entry is ONLY
//      through the single Main Gate (free for sect members; outsiders must breach
//      Gate HP to 0 after the 15-minute newbie shield expires).
//   3. Siege Vulnerability unlocks when the Sect Leader is killed OR all defending
//      members are wiped/no defenders remain alive.
//   4. Standing inside the Central Flag Circle for EXACTLY 300 seconds (5 minutes,
//      verified by server clock) opens the Decision Modal:
//      - Attacker with NO sect -> choose `occupy` (take over territory) OR `destroy`
//      - Attacker who ALREADY has a sect -> ONLY `destroy` allowed (NEVER `occupy`!)
//      - In BOTH cases, former leader & all former members lose their sect permanently
//        and reset to pristine "no sect" state.
// ============================================================================

import {
  REGIONS,
  NPCS,
  PORTALS,
  THUNDER_PILLARS,
  ASCENSION_ALTAR,
  TRIBULATION_GROUND,
  getRegionAt,
  isPointInDeepSea,
  isPointInWater,
  getLandSignedMargin,
} from '../config/worldData.js';
import { getSyncedWorldNowMs } from '../core/worldClock.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { escapeHtml, sanitizeEntityName } from '../core/sanitize.js';

let _broadcastHook = null;
let _getSelfIdHook = null;
export function setSectRealtimeHooks({ broadcast, getSelfId } = {}) {
  if (typeof broadcast === 'function') _broadcastHook = broadcast;
  if (typeof getSelfId === 'function') _getSelfIdHook = getSelfId;
}
function broadcastGameEvent(evt, payload) {
  return _broadcastHook ? _broadcastHook(evt, payload) : false;
}
function getSelfPlayerId(G) {
  if (G?.user?.id) return String(G.user.id);
  if (_getSelfIdHook) return _getSelfIdHook(G);
  return G?._guestRtId ? String(G._guestRtId) : '';
}

export const SECT_CLAIM_GOLD_COST = 1000;
export const SECT_DEFAULT_RADIUS = 620;
export const SECT_MIN_CLEARANCE = 300;
export const SECT_CAPTURE_DURATION_SEC = 300; // Exact 5 minutes (300s)
export const SECT_CAPTURE_CIRCLE_RADIUS = 115;
export const SECT_GATE_HALF_WIDTH = 72;
export const SECT_WALL_THICKNESS = 28;
export const SECT_SHIELD_MS = 15 * 60 * 1000; // 15-min newbie shield

let _transport = null;
const _sectsById = new Map(); // id -> normalized sect row
let _lastFetchAt = 0;
let _migration006BackoffUntil = 0;
let _fetchInFlight = false;
let _lastBarrierToastAt = 0;
let _lastAlertBroadcastAt = 0;
let _captureActionLockUntil = 0;
let _decisionModalOpenForId = null;

export function setOpenWorldSectTransport(transport) {
  _transport = transport || null;
}

export function normalizeSectRow(row) {
  if (!row || !row.id) return null;
  const members = Array.isArray(row.member_ids)
    ? row.member_ids.map(String)
    : [];
  const leaderId = String(row.leader_user_id || '');
  if (leaderId && !members.includes(leaderId)) members.unshift(leaderId);
  return {
    id: String(row.id),
    sect_name: String(row.sect_name || 'Sơn Môn'),
    leader_user_id: leaderId,
    leader_name: String(row.leader_name || 'Tông Chủ'),
    zone_id: String(row.zone_id ?? '0'),
    center_x: Number(row.center_x) || 0,
    center_y: Number(row.center_y) || 0,
    radius: Math.max(480, Math.min(960, Number(row.radius) || SECT_DEFAULT_RADIUS)),
    gate_angle: Number.isFinite(Number(row.gate_angle)) ? Number(row.gate_angle) : Math.PI / 2,
    level: Math.max(1, Math.min(5, Number(row.level) || 1)),
    wall_level: Math.max(1, Math.min(5, Number(row.wall_level) || 1)),
    gate_hp: Math.max(0, Number(row.gate_hp ?? 5000)),
    gate_max_hp: Math.max(1000, Number(row.gate_max_hp ?? 5000)),
    buildings: (row.buildings && typeof row.buildings === 'object') ? { ...row.buildings } : { main_hall: 1 },
    member_ids: members,
    shield_until: row.shield_until || null,
    siege_vulnerable: !!row.siege_vulnerable,
    capturer_user_id: row.capturer_user_id ? String(row.capturer_user_id) : null,
    capturer_name: row.capturer_name ? String(row.capturer_name) : null,
    capturer_has_sect: !!row.capturer_has_sect,
    capture_started_at: row.capture_started_at || null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

export function getAllOpenWorldSects() {
  return [..._sectsById.values()];
}

export function getOpenWorldSectById(id) {
  return id ? (_sectsById.get(String(id)) || null) : null;
}

export function setOpenWorldSectsForTest(list) {
  _sectsById.clear();
  for (const r of (list || [])) {
    const n = normalizeSectRow(r);
    if (n) _sectsById.set(n.id, n);
  }
}

export function clearOpenWorldSectsCache() {
  _sectsById.clear();
  _lastFetchAt = 0;
  _decisionModalOpenForId = null;
}

export function isSectMember(sect, userId) {
  if (!sect || !userId) return false;
  const uid = String(userId);
  return sect.leader_user_id === uid || (Array.isArray(sect.member_ids) && sect.member_ids.includes(uid));
}

export function findUserOpenWorldSect(userId) {
  if (!userId) return null;
  const uid = String(userId);
  for (const s of _sectsById.values()) {
    if (isSectMember(s, uid)) return s;
  }
  return null;
}

export function isSectShieldActive(sect, nowMs = getSyncedWorldNowMs()) {
  if (!sect || !sect.shield_until) return false;
  const untilMs = new Date(sect.shield_until).getTime();
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

export function getSectGateCoords(sect) {
  const ang = Number.isFinite(sect.gate_angle) ? sect.gate_angle : Math.PI / 2;
  return {
    x: sect.center_x + Math.cos(ang) * sect.radius,
    y: sect.center_y + Math.sin(ang) * sect.radius,
    angle: ang,
  };
}

export function getSectAtPoint(x, y, extraPad = 0) {
  for (const s of _sectsById.values()) {
    if (Math.hypot(x - s.center_x, y - s.center_y) <= s.radius + extraPad) return s;
  }
  return null;
}

export function isInsideHostileSiegeTerritory(G, x, y, nowMs = getSyncedWorldNowMs()) {
  if (!G || !G.P) return false;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  const sect = getSectAtPoint(x, y, 40);
  if (!sect) return false;
  return !isSectShieldActive(sect, nowMs);
}

// ============================================================================
// 1. CLAIM POSITION VALIDATION (Zero Overlap: Cities, NPCs, Portals, Sea, Other Sects)
// ============================================================================
export function validateSectClaimPosition(x, y, radius = SECT_DEFAULT_RADIUS, userId = null) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return { ok: false, code: 'INVALID_COORDS', reason: 'Tọa độ không hợp lệ.' };
  }
  if (userId && findUserOpenWorldSect(userId)) {
    return { ok: false, code: 'ALREADY_IN_SECT', reason: 'Bạn đã sở hữu hoặc đang thuộc một Sơn Môn khác!' };
  }

  // Must sit completely on dry interior land (not deep sea or shoreline beach)
  if (isPointInDeepSea(x, y, 0) || getLandSignedMargin(x, y) < radius + 120) {
    return { ok: false, code: 'TOO_CLOSE_TO_SEA', reason: 'Không thể cắm cờ sát Biển Sâu / Bãi Biển! Hãy tiến sâu vào đất liền.' };
  }

  // Sample 8 perimeter points to ensure whole compound sits on dry land & not in lakes/rivers
  if (isPointInWater(x, y, 80)) {
    return { ok: false, code: 'IN_WATER', reason: 'Không thể cắm cờ trên mặt hồ hoặc sông suối!' };
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = x + Math.cos(a) * radius * 0.9;
    const py = y + Math.sin(a) * radius * 0.9;
    if (isPointInDeepSea(px, py, 0) || isPointInWater(px, py, 40)) {
      return { ok: false, code: 'PERIMETER_WATER', reason: 'Chu vi tường rào Sơn Môn bị vướng Biển Sâu hoặc Sông Hồ!' };
    }
  }

  // Must not overlap any City Safe Zone
  for (const r of REGIONS) {
    const c = r.cityRect;
    const closestX = Math.max(c.x, Math.min(x, c.x + c.w));
    const closestY = Math.max(c.y, Math.min(y, c.y + c.h));
    if (Math.hypot(x - closestX, y - closestY) < radius + 240) {
      return { ok: false, code: 'CITY_OVERLAP', reason: `Quá gần Khu An Toàn ${r.city}! Hãy đi xa khỏi thành trì.` };
    }
  }

  // Must not overlap NPCs, Portals, Thunder Pillars, Ascension Altar, Tribulation Ground
  for (const n of NPCS) {
    if (Math.hypot(x - n.x, y - n.y) < radius + 180) {
      return { ok: false, code: 'NPC_OVERLAP', reason: `Không thể khoanh vùng đè lên NPC ${n.nm}!` };
    }
  }
  for (const p of PORTALS) {
    if (Math.hypot(x - p.x, y - p.y) < radius + 220) {
      return { ok: false, code: 'PORTAL_OVERLAP', reason: `Quá gần Cổng Bí Cảnh ${p.name}!` };
    }
  }
  for (const tp of THUNDER_PILLARS) {
    if (Math.hypot(x - tp.x, y - tp.y) < radius + 180) {
      return { ok: false, code: 'PILLAR_OVERLAP', reason: `Quá gần ${tp.name}!` };
    }
  }
  if (Math.hypot(x - ASCENSION_ALTAR.x, y - ASCENSION_ALTAR.y) < radius + 240) {
    return { ok: false, code: 'ALTAR_OVERLAP', reason: 'Không thể cắm cờ đè lên Phi Thăng Đài!' };
  }
  if (Math.hypot(x - TRIBULATION_GROUND.x, y - TRIBULATION_GROUND.y) < radius + 220) {
    return { ok: false, code: 'TRIB_OVERLAP', reason: 'Quá gần Lôi Đài Độ Kiếp Thiên Thành!' };
  }

  // Must maintain minimum r1 + r2 + 300px distance from all other open-world sects
  for (const other of _sectsById.values()) {
    const minDist = other.radius + radius + SECT_MIN_CLEARANCE;
    if (Math.hypot(x - other.center_x, y - other.center_y) < minDist) {
      return {
        ok: false,
        code: 'TERRITORY_OVERLAP',
        reason: `Quá gần địa phận Sơn Môn [${other.sect_name}] (cần cách ≥ ${Math.round(minDist)}px)!`,
      };
    }
  }

  return { ok: true, code: 'OK', reason: 'Vị trí đất liền đẹp — có thể cắm cờ khai sơn!' };
}

// ============================================================================
// 2. CLOSED PERIMETER WALL & SINGLE MAIN GATE COLLISION (BLOCKS WALKING & FLYING!)
// ============================================================================
function angleDiffAbs(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Strictly blocks ALL players (walking, ground mount, Khinh Công, AND Flying Mount!)
 * from crossing the perimeter wall of any Open-World Sect.
 * Entry/Exit is ONLY possible through the single Main Gate arc!
 */
export function enforceOpenWorldSectBarrier(G, prevX, prevY, entity = null) {
  const P = entity || (G && G.P);
  if (!P || !G) return false;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  if (_sectsById.size === 0) return false;

  const selfId = getSelfPlayerId(G);
  const now = Date.now();
  let blocked = false;

  for (const sect of _sectsById.values()) {
    const prevDist = Math.hypot(prevX - sect.center_x, prevY - sect.center_y);
    const curDist = Math.hypot(P.x - sect.center_x, P.y - sect.center_y);
    const innerR = sect.radius - SECT_WALL_THICKNESS;
    const outerR = sect.radius + SECT_WALL_THICKNESS;

    // Fast skip if clearly far outside or safely deep inside
    if (prevDist > outerR + 60 && curDist > outerR + 60) continue;
    if (prevDist < innerR - 60 && curDist < innerR - 60) continue;

    const wasInside = prevDist < sect.radius;
    const isCrossingWallBand =
      (curDist >= innerR && curDist <= outerR) ||
      (wasInside && curDist >= sect.radius) ||
      (!wasInside && curDist <= sect.radius);

    if (!isCrossingWallBand) continue;

    // Check if player is cleanly aligned inside the single Main Gate opening arc
    const curAng = Math.atan2(P.y - sect.center_y, P.x - sect.center_x);
    const gateHalfArc = Math.atan2(SECT_GATE_HALF_WIDTH, sect.radius);
    const inGateOpening = angleDiffAbs(curAng, sect.gate_angle) <= gateHalfArc;

    if (inGateOpening) {
      const member = isSectMember(sect, selfId);
      const gateOpenForOutsider = sect.gate_hp <= 0 || (wasInside && curDist > prevDist);
      if (member || gateOpenForOutsider) {
        continue; // Authorized passage through Main Gate!
      }
      // Outsider blocked by intact Main Gate doors
      const pushR = wasInside ? innerR - 4 : outerR + 4;
      P.x = sect.center_x + Math.cos(curAng) * pushR;
      P.y = sect.center_y + Math.sin(curAng) * pushR;
      blocked = true;
      if (now - _lastBarrierToastAt > 2400) {
        _lastBarrierToastAt = now;
        const shieldMsg = isSectShieldActive(sect)
          ? ' (đang có Khiên Bảo Hộ 15 phút)'
          : ` (HP Cổng: ${sect.gate_hp}/${sect.gate_max_hp} — đánh phá Cổng Chính để công thành!)`;
        G.say?.(`🚪 Cổng Chính [${sect.sect_name}] đang đóng kín${shieldMsg}`, 3.2);
      }
      continue;
    }

    // Attempted to walk, dash, or FLY over the perimeter wall -> Hộ Sơn Trận repels firmly!
    const pushR = wasInside ? innerR - 5 : outerR + 5;
    P.x = sect.center_x + Math.cos(curAng) * pushR;
    P.y = sect.center_y + Math.sin(curAng) * pushR;
    blocked = true;

    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 'r', x: P.x, y: P.y, r: 42, c: '#38bdf8', life: 0.35, m: 0.35 });
    }
    if (now - _lastBarrierToastAt > 2400) {
      _lastBarrierToastAt = now;
      audio.playUI?.();
      G.say?.('🛡️ Địa phận Sơn Môn có Hộ Sơn Trận bảo vệ — chỉ có thể tiến vào từ Cổng Chính!', 3.2);
    }
  }

  return blocked;
}

// ============================================================================
// 3. SERVER SYNC, REALTIME INGESTION & LOCAL SECT OWNERSHIP WIPE ON DEFEAT
// ============================================================================
export function syncLocalPlayerSectOwnership(G, opts = {}) {
  if (!G || !G.P) return;
  const selfId = getSelfPlayerId(G);
  if (!selfId) return;
  const owned = findUserOpenWorldSect(selfId);

  if (owned) {
    if (!G.P.sect || !G.P.sect.founded || G.P.sect.territoryId !== owned.id) {
      G.P.sect = {
        ...(G.P.sect || {}),
        founded: true,
        territoryId: owned.id,
        name: owned.sect_name,
        slogan: G.P.sect?.slogan || 'Khai Sơn Lập Phái · Tranh Bá Đại Lục',
        level: owned.level,
        treasury: G.P.sect?.treasury || 200,
        disciples: Array.isArray(G.P.sect?.disciples) ? G.P.sect.disciples : [],
        applicants: Array.isArray(G.P.sect?.applicants) ? G.P.sect.applicants : [],
        lastRecruitTs: G.P.sect?.lastRecruitTs || Date.now(),
        lastTickTs: Date.now(),
      };
    } else {
      G.P.sect.name = owned.sect_name;
      G.P.sect.level = owned.level;
    }
    return;
  }

  // If the player PREVIOUSLY owned an open-world sect territory that is now gone or taken over ->
  // PERMANENTLY WIPE P.sect back to pristine no-sect state!
  if (G.P.sect && G.P.sect.territoryId) {
    const lostName = G.P.sect.name || 'Sơn Môn';
    G.P.sect = null;
    if (G.inSect) {
      G.inSect = false;
      G.P.x = 560;
      G.P.y = 560;
    }
    if (!opts.silent) {
      showToast(`🔥 Sơn Môn [${lostName}] đã bị chiếm đóng hoặc phá hủy! Bạn đã trở về trạng thái chưa lập phái.`, 'error', 6500);
      G.say?.(`🔥 Sơn Môn [${lostName}] đã sụp đổ — toàn bộ quyền Sơn Môn của bạn đã bị xóa sạch!`, 6.5);
    }
    G.autoSave?.('sect_lost');
  }
}

export async function refreshOpenWorldSects(G, force = false) {
  if (!_transport || typeof _transport.fetchAllSects !== 'function') return getAllOpenWorldSects();
  const now = Date.now();
  if (!force && (_fetchInFlight || now < _migration006BackoffUntil || now - _lastFetchAt < 25000)) return getAllOpenWorldSects();
  _fetchInFlight = true;
  try {
    const rows = await _transport.fetchAllSects();
    if (Array.isArray(rows)) {
      _sectsById.clear();
      for (const r of rows) {
        const norm = normalizeSectRow(r);
        if (norm) _sectsById.set(norm.id, norm);
      }
      _migration006BackoffUntil = 0;
      syncLocalPlayerSectOwnership(G);
    }
  } catch (err) {
    if (err && err.status === 404) {
      // Migration 006 not applied in Supabase Dashboard yet — back off cleanly for 5 min (zero spam!)
      _migration006BackoffUntil = Date.now() + 5 * 60 * 1000;
    }
  } finally {
    _lastFetchAt = Date.now();
    _fetchInFlight = false;
  }
  return getAllOpenWorldSects();
}

export function ingestRealtimeSectChange(G, payload) {
  if (!payload) return false;
  const evType = String(payload.eventType || payload.data?.type || payload.type || '').toUpperCase();
  const rec = payload.new || payload.data?.record || payload.record || payload.sect || null;
  const oldRec = payload.old || payload.data?.old_record || payload.old_record || null;

  if (evType === 'DELETE' || payload.action === 'destroy') {
    const delId = String(oldRec?.id || payload.destroyed_sect_id || rec?.id || '');
    if (delId && _sectsById.has(delId)) {
      const removed = _sectsById.get(delId);
      _sectsById.delete(delId);
      if (_decisionModalOpenForId === delId) {
        _decisionModalOpenForId = null;
        closeAllPages(G);
      }
      if (G) {
        syncLocalPlayerSectOwnership(G);
        G.say?.(`🔥 Sơn Môn [${removed.sect_name}] đã bị phá hủy hoàn toàn — mảnh đất trở về vô chủ!`, 5);
      }
      return true;
    }
    return false;
  }

  if (rec && rec.id) {
    const norm = normalizeSectRow(rec);
    if (norm) {
      _sectsById.set(norm.id, norm);
      if (G) syncLocalPlayerSectOwnership(G);
      return true;
    }
  }
  return false;
}

export function handleIncomingSectSiegeAlert(G, payload) {
  if (!G || !G.P || !payload) return;
  const selfId = getSelfPlayerId(G);
  const sect = getOpenWorldSectById(payload.sectId);
  if (!sect || !isSectMember(sect, selfId)) return;
  const msg = String(payload.message || `🚨 KHẨN CẤP: Sơn Môn [${sect.sect_name}] đang bị công phá!`);
  G._sectEmergencyAlert = { text: msg, untilMs: Date.now() + 9000 };
  showToast(msg, 'error', 5500);
  G.say?.(msg, 5.5);
  G.broadcastSystem?.(msg);
  audio.playHit?.();
}

// ============================================================================
// 4. CLAIM LAND (Using sect_claim_flag + 1,000 Linh Thạch)
// ============================================================================
function hasClaimFlagInBag(P) {
  if (!P || !Array.isArray(P.bag)) return false;
  return P.bag.some((it) => it && (it.kind === 'sect_claim_flag' || it.id === 'sect_claim_flag'));
}

function consumeClaimFlagLocally(P) {
  if (!P || !Array.isArray(P.bag)) return false;
  const idx = P.bag.findIndex((it) => it && (it.kind === 'sect_claim_flag' || it.id === 'sect_claim_flag'));
  if (idx < 0) return false;
  const it = P.bag[idx];
  it.stack = (it.stack || 1) - 1;
  if (it.stack <= 0) P.bag.splice(idx, 1);
  return true;
}

export async function executeSectClaimLand(G, sectName, radius = SECT_DEFAULT_RADIUS) {
  const P = G && G.P;
  if (!P) return { ok: false, error: 'Chưa vào game.' };
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) {
    return { ok: false, error: 'Chỉ có thể cắm Lá Cờ Chiếm Đất ở ngoài Đại Lục!' };
  }
  const cleanName = sanitizeEntityName(sectName, '', 32);
  if (cleanName.length < 2) {
    return { ok: false, error: 'Tên Sơn Môn phải từ 2 đến 32 ký tự.' };
  }
  const selfId = getSelfPlayerId(G);
  const posCheck = validateSectClaimPosition(P.x, P.y, radius, selfId);
  if (!posCheck.ok) return { ok: false, code: posCheck.code, error: posCheck.reason };

  if (!hasClaimFlagInBag(P)) {
    return { ok: false, code: 'MISSING_CLAIM_FLAG', error: 'Bạn cần có Lá Cờ Chiếm Đất (sect_claim_flag) trong Túi Đồ!' };
  }
  if ((P.gold || 0) < SECT_CLAIM_GOLD_COST) {
    return { ok: false, code: 'INSUFFICIENT_GOLD', error: `Cần ${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} Linh Thạch để khai sơn dựng tường rào!` };
  }

  const reg = getRegionAt(P.x, P.y);
  const zoneId = String(reg ? reg.id : 0);

  let serverRes = null;
  if (_transport && typeof _transport.claimLand === 'function') {
    try {
      serverRes = await _transport.claimLand({
        sectName: cleanName,
        zoneId,
        centerX: Math.round(P.x),
        centerY: Math.round(P.y),
        radius,
      });
    } catch (err) {
      if (err?.status !== 404) {
        return { ok: false, error: `Lỗi máy chủ khi cắm cờ: ${err?.message || err}` };
      }
    }
  }

  if (serverRes && serverRes.ok === false) {
    return serverRes;
  }

  let newSect = null;
  if (serverRes && serverRes.ok && serverRes.sect) {
    newSect = normalizeSectRow(serverRes.sect);
    if (Number.isFinite(Number(serverRes.gold_left))) P.gold = Number(serverRes.gold_left);
    else P.gold -= SECT_CLAIM_GOLD_COST;
    consumeClaimFlagLocally(P);
  } else {
    // Graceful local+broadcast mirror when Migration 006 has not been applied to DB yet
    P.gold -= SECT_CLAIM_GOLD_COST;
    consumeClaimFlagLocally(P);
    newSect = normalizeSectRow({
      id: `sect_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      sect_name: cleanName,
      leader_user_id: selfId,
      leader_name: P.name || 'Tông Chủ',
      zone_id: zoneId,
      center_x: Math.round(P.x),
      center_y: Math.round(P.y),
      radius,
      gate_angle: Math.PI / 2,
      level: 1,
      wall_level: 1,
      gate_hp: 5000,
      gate_max_hp: 5000,
      buildings: { main_hall: 1, alchemy_pavilion: 0, treasury_vault: 0, watchtower: 0, spirit_array: 0 },
      member_ids: [selfId],
      shield_until: new Date(getSyncedWorldNowMs() + SECT_SHIELD_MS).toISOString(),
      siege_vulnerable: false,
    });
  }

  if (newSect) {
    _sectsById.set(newSect.id, newSect);
    syncLocalPlayerSectOwnership(G, { silent: true });
    G.sectClaimPreview = null;
    broadcastGameEvent('sect_state_sync', { eventType: 'INSERT', sect: newSect });
    audio.playLevelUp?.();
    G.autoSave?.('sect_claimed');
    G.say?.(`🚩 Khai Sơn Lập Phái [${newSect.sect_name}] thành công! Khiên Bảo Hộ 15 phút đã kích hoạt.`, 5);
    return { ok: true, sect: newSect };
  }
  return { ok: false, error: 'Không thể khởi tạo địa phận Sơn Môn.' };
}

export function openSectClaimPreview(G) {
  const P = G && G.P;
  if (!P) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) {
    showToast('⚠ Hãy ra ngoài Đại Lục để chọn vị trí cắm Lá Cờ Chiếm Đất!', 'error');
    return;
  }
  const selfId = getSelfPlayerId(G);
  const radius = SECT_DEFAULT_RADIUS;
  G.sectClaimPreview = { active: true, radius };
  const check = validateSectClaimPosition(P.x, P.y, radius, selfId);

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;background:#FFFDF4;border:1.5px solid ${check.ok ? '#146630' : '#A31616'}">
        <img src="assets/sprites/sect_claim_flag.png" alt="Lá Cờ Chiếm Đất" style="width:48px;height:60px;object-fit:contain">
        <div style="flex:1">
          <div style="font-weight:800;font-size:14px;color:${check.ok ? '#146630' : '#A31616'}">
            ${check.ok ? '✅ Vị trí hợp lệ — Có thể khoanh vùng lập Sơn Môn!' : '🚫 Vị trí chưa hợp lệ'}
          </div>
          <div style="font-size:12.5px;color:#1D1409;margin-top:3px">${escapeHtml(check.reason)}</div>
          <div style="font-size:11.5px;color:#4D391F;margin-top:4px">
            Tọa độ hiện tại: <b>(${Math.round(P.x)}, ${Math.round(P.y)})</b> · Bán kính khoanh vùng: <b>${radius}px</b> · Khiên tân thủ: <b>15 phút</b>
          </div>
        </div>
      </div>

      <div class="ui-panel" style="padding:12px">
        <div class="ui-panel-title">🚩 Đặt Tên Tông Môn & Xác Nhận Khai Sơn</div>
        <label style="display:block;font-size:12px;font-weight:700;color:#3B1E06;margin-bottom:4px">Tên Sơn Môn (2–32 ký tự):</label>
        <input id="owSectNameInput" type="text" maxlength="32" value="${escapeHtml(P.sect?.name || 'Thanh Vân Tiên Môn')}" placeholder="Nhập tên Sơn Môn..." style="width:100%;padding:9px 12px;border-radius:8px;border:1.5px solid #A88032;background:#FFFDF4;color:#1D1409;font-size:13.5px;font-weight:700">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:12.5px;color:#3B1E06">
          <span>Chi phí khai sơn: <b>1× Lá Cờ Chiếm Đất + ${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} Linh Thạch</b></span>
          <span>Hiện có: <b style="color:#875000">${(P.gold || 0).toLocaleString('vi-VN')} LT</b></span>
        </div>
        <div style="font-size:11.5px;color:#4D391F;margin-top:6px">
          • Tường rào Hộ Sơn Trận sẽ bao kín toàn bộ địa phận, chỉ chừa đúng <b>1 Cổng Chính</b> hướng Nam.<br>
          • Sau 15 phút khiên bảo hộ, môn phái khác có thể công phá cổng & đứng tâm cờ 5 phút để chiếm hoặc phá hủy!
        </div>
      </div>
    </div>
  `;

  openPage(G, {
    id: 'sect_claim_flag_modal',
    icon: '🚩',
    title: 'Cắm Cờ Chiếm Đất — Lập Sơn Môn Lộ Thiên',
    subtitle: 'Xem trước vòng khoanh vùng trên Đại Lục',
    theme: 'parchment',
    bodyHtml,
    footerLeftHtml: `<button type="button" id="owSectPreviewMoveBtn" class="ui-btn ui-btn-sec">👁️ Tạm ẩn để đi chọn chỗ</button>`,
    footerRightHtml: `
      <button type="button" id="owSectClaimSubmitBtn" class="ui-btn ui-btn-gold" ${check.ok ? '' : 'disabled'}>🚩 Cắm Cờ Lập Phái (${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} LT)</button>
      <button type="button" id="owSectClaimCancelBtn" class="ui-btn ui-btn-sec">Hủy</button>
    `,
    onClose: () => {
      if (G.sectClaimPreview && !G.sectClaimPreview.keepOverlay) {
        G.sectClaimPreview = null;
      }
    },
    onMount: (pageEl) => {
      const moveBtn = pageEl.querySelector('#owSectPreviewMoveBtn');
      if (moveBtn) {
        moveBtn.onclick = () => {
          G.sectClaimPreview = { active: true, radius, keepOverlay: true };
          closeAllPages(G);
          G.say?.('🚩 Đang bật vòng xem trước khoanh vùng (Xanh = Hợp lệ, Đỏ = Bị vướng). Dùng lại Lá Cờ trong Túi để cắm!', 4.2);
        };
      }
      const cancelBtn = pageEl.querySelector('#owSectClaimCancelBtn');
      if (cancelBtn) {
        cancelBtn.onclick = () => {
          G.sectClaimPreview = null;
          closeAllPages(G);
        };
      }
      const submitBtn = pageEl.querySelector('#owSectClaimSubmitBtn');
      if (submitBtn) {
        submitBtn.onclick = async () => {
          const nm = pageEl.querySelector('#owSectNameInput')?.value || '';
          submitBtn.disabled = true;
          submitBtn.textContent = '⏳ Đang cắm cờ...';
          const res = await executeSectClaimLand(G, nm, radius);
          if (res.ok) {
            showToast(`🚩 Đã dựng Sơn Môn [${res.sect.sect_name}] ngay trên Đại Lục!`, 'success', 4500);
            closeAllPages(G);
          } else {
            showToast(`⚠ ${res.error}`, 'error', 4000);
            submitBtn.disabled = false;
            submitBtn.textContent = `🚩 Cắm Cờ Lập Phái (${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} LT)`;
          }
        };
      }
    },
  });
}

// ============================================================================
// 5. TERRITORY UPGRADES & OUTDOOR BUILDING CONSTRUCTION (Linh Thạch)
// ============================================================================
export const SECT_UPGRADE_CATALOG = [
  { key: 'wall', icon: '🧱', name: 'Nâng Cấp Tường Rào & Cổng Chính', maxLv: 5, costFn: (s) => s.wall_level * 900, curLvFn: (s) => s.wall_level, desc: 'Tăng +3.500 HP tối đa Cổng Chính & gia cố Hộ Sơn Trận.' },
  { key: 'gate_repair', icon: '🛠️', name: 'Sửa Chữa Cổng Chính (100% HP)', maxLv: 99, costFn: (s) => Math.max(250, Math.ceil((s.gate_max_hp - s.gate_hp) * 0.12)), curLvFn: (s) => (s.gate_hp >= s.gate_max_hp ? 99 : 0), desc: 'Khôi phục nguyên vẹn độ bền Cổng Chính sau công thành.' },
  { key: 'sect_level', icon: '🏯', name: 'Mở Rộng Quy Mô Sơn Môn', maxLv: 5, costFn: (s) => s.level * 1500, curLvFn: (s) => s.level, desc: 'Mở rộng bán kính lãnh địa (+45px) & tăng cấp Tông Môn.' },
  { key: 'main_hall', icon: '🏛️', name: 'Chính Điện Lộ Thiên', maxLv: 3, costFn: (s) => ((s.buildings?.main_hall || 0) + 1) * 750, curLvFn: (s) => s.buildings?.main_hall || 0, desc: 'Tòa Chính Điện uy nghiêm ngay trung tâm lãnh địa.' },
  { key: 'alchemy_pavilion', icon: '⚗️', name: 'Luyện Đan Phòng Lộ Thiên', maxLv: 3, costFn: (s) => ((s.buildings?.alchemy_pavilion || 0) + 1) * 750, curLvFn: (s) => s.buildings?.alchemy_pavilion || 0, desc: 'Xây đình Luyện Đan ngoài trời tăng linh hỏa cho Tông Môn.' },
  { key: 'watchtower', icon: '🗼', name: 'Tháp Canh Hộ Sơn Trận', maxLv: 3, costFn: (s) => ((s.buildings?.watchtower || 0) + 1) * 750, curLvFn: (s) => s.buildings?.watchtower || 0, desc: 'Dựng tháp canh phát quang bảo vệ chu vi & cảnh báo địch.' },
  { key: 'treasury_vault', icon: '💰', name: 'Kho Tông Môn', maxLv: 3, costFn: (s) => ((s.buildings?.treasury_vault || 0) + 1) * 750, curLvFn: (s) => s.buildings?.treasury_vault || 0, desc: 'Tăng sức chứa kho báu & nguồn lợi Linh Thạch.' },
  { key: 'spirit_array', icon: '✨', name: 'Tụ Linh Đại Trận', maxLv: 3, costFn: (s) => ((s.buildings?.spirit_array || 0) + 1) * 750, curLvFn: (s) => s.buildings?.spirit_array || 0, desc: 'Phát sáng linh khí trung tâm tăng tốc hồi phục khi thủ thành.' },
];

export async function upgradeOpenWorldSectTerritory(G, sectId, upgradeType) {
  const P = G && G.P;
  const sect = getOpenWorldSectById(sectId);
  if (!P || !sect) return { ok: false, error: 'Không tìm thấy địa phận Sơn Môn.' };
  const selfId = getSelfPlayerId(G);
  if (!isSectMember(sect, selfId)) {
    return { ok: false, code: 'FORBIDDEN', error: 'Chỉ thành viên thuộc Sơn Môn mới được nâng cấp.' };
  }
  const spec = SECT_UPGRADE_CATALOG.find((u) => u.key === upgradeType);
  if (!spec) return { ok: false, error: 'Hạng mục nâng cấp không hợp lệ.' };
  if (upgradeType === 'gate_repair' && sect.gate_hp >= sect.gate_max_hp) {
    return { ok: false, code: 'FULL_HP', error: 'Cổng Chính đang nguyên vẹn 100% HP.' };
  }
  const curLv = spec.curLvFn(sect);
  if (upgradeType !== 'gate_repair' && curLv >= spec.maxLv) {
    return { ok: false, code: 'MAX_LEVEL', error: `${spec.name} đã đạt cấp tối đa!` };
  }
  const cost = spec.costFn(sect);
  if ((P.gold || 0) < cost) {
    return { ok: false, code: 'INSUFFICIENT_GOLD', error: `Không đủ Linh Thạch (cần ${cost.toLocaleString('vi-VN')} LT).` };
  }

  let serverRes = null;
  if (_transport && typeof _transport.upgradeTerritory === 'function') {
    try {
      serverRes = await _transport.upgradeTerritory({ sectId: sect.id, upgradeType });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi nâng cấp: ${err?.message || err}` };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  let updated = null;
  if (serverRes && serverRes.ok && serverRes.sect) {
    updated = normalizeSectRow(serverRes.sect);
    if (Number.isFinite(Number(serverRes.gold_left))) P.gold = Number(serverRes.gold_left);
    else P.gold -= cost;
  } else {
    P.gold -= cost;
    updated = { ...sect, buildings: { ...(sect.buildings || {}) } };
    if (upgradeType === 'wall') {
      updated.wall_level += 1;
      updated.gate_max_hp = 5000 + (updated.wall_level - 1) * 3500;
      updated.gate_hp = Math.min(updated.gate_max_hp, updated.gate_hp + 3500);
    } else if (upgradeType === 'gate_repair') {
      updated.gate_hp = updated.gate_max_hp;
    } else if (upgradeType === 'sect_level') {
      updated.level += 1;
      updated.radius = Math.min(860, updated.radius + 45);
    } else {
      updated.buildings[upgradeType] = (updated.buildings[upgradeType] || 0) + 1;
    }
    updated.updated_at = new Date().toISOString();
  }

  if (updated) {
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
    audio.playLevelUp?.();
    G.autoSave?.('sect_upgrade');
    return { ok: true, sect: updated, cost };
  }
  return { ok: false, error: 'Nâng cấp thất bại.' };
}

export function openSectTerritoryBuildModal(G, sectOrId) {
  const sect = typeof sectOrId === 'string' ? getOpenWorldSectById(sectOrId) : getOpenWorldSectById(sectOrId?.id);
  if (!G || !G.P || !sect) return;
  const P = G.P;
  const shieldLeftSec = isSectShieldActive(sect)
    ? Math.max(0, Math.ceil((new Date(sect.shield_until).getTime() - getSyncedWorldNowMs()) / 1000))
    : 0;

  const cards = SECT_UPGRADE_CATALOG.map((u) => {
    const cur = u.curLvFn(sect);
    const isMax = u.key === 'gate_repair' ? (sect.gate_hp >= sect.gate_max_hp) : (cur >= u.maxLv);
    const cost = u.costFn(sect);
    return `
      <div class="ui-city-item" style="border-left:3px solid #A88032">
        <div class="ui-city-info">
          <div class="ui-city-name">${u.icon} ${u.name} ${u.key !== 'gate_repair' ? `<span style="color:#875000">(Cấp ${cur}/${u.maxLv})</span>` : ''}</div>
          <div class="ui-city-sub">${u.desc}</div>
        </div>
        <button type="button" class="ui-btn ui-btn-xs ${isMax ? 'ui-btn-sec' : 'ui-btn-gold'}" data-ow-upg="${u.key}" ${isMax ? 'disabled' : ''}>
          ${isMax ? (u.key === 'gate_repair' ? 'Đầy HP' : 'Tối đa') : `${cost.toLocaleString('vi-VN')} LT`}
        </button>
      </div>
    `;
  }).join('');

  openPage(G, {
    id: 'sect_territory_build',
    icon: '🏗️',
    title: `Xây Dựng Địa Phận — ${escapeHtml(sect.sect_name)}`,
    subtitle: `Cổng Chính: ${sect.gate_hp}/${sect.gate_max_hp} HP · Tường Cấp ${sect.wall_level}/5 · Bán kính ${sect.radius}px${shieldLeftSec > 0 ? ` · 🛡️ Khiên ${Math.ceil(shieldLeftSec / 60)}p` : ''}`,
    theme: 'parchment',
    bodyHtml: `
      <section class="ui-panel" style="height:100%">
        <div class="ui-panel-title">🏗️ Góp Linh Thạch Nâng Cấp & Xây Công Trình Lộ Thiên (Hiện có: ${(P.gold || 0).toLocaleString('vi-VN')} LT)</div>
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${cards}</div>
      </section>
    `,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
    onMount: (pageEl) => {
      pageEl.onclick = async (ev) => {
        const btn = ev.target.closest('button[data-ow-upg]');
        if (!btn) return;
        const key = btn.dataset.owUpg;
        btn.disabled = true;
        const res = await upgradeOpenWorldSectTerritory(G, sect.id, key);
        showToast(res.ok ? `✅ Nâng cấp thành công (-${res.cost.toLocaleString('vi-VN')} LT)!` : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
        openSectTerritoryBuildModal(G, sect.id);
      };
    },
  });
}

// ============================================================================
// 6. SIEGE GATE DAMAGE, DEFENDER WIPE & 5-MINUTE (300s) CENTRAL FLAG CAPTURE
// ============================================================================
function sendSiegeEmergencyAlert(G, sect, message) {
  const now = Date.now();
  if (now - _lastAlertBroadcastAt < 4500) return;
  _lastAlertBroadcastAt = now;
  broadcastGameEvent('sect_siege_alert', {
    sectId: sect.id,
    sectName: sect.sect_name,
    message,
  });
}

export function tryDamageSectGates(G, originX, originY, hitRadius, rawDmg, explicitNowMs = null) {
  if (!G || !G.P || G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return 0;
  const selfId = getSelfPlayerId(G);
  const nowMs = explicitNowMs != null ? explicitNowMs : getSyncedWorldNowMs();
  let hitCount = 0;

  for (const sect of _sectsById.values()) {
    if (isSectMember(sect, selfId)) continue;
    if (sect.gate_hp <= 0) continue;
    const gate = getSectGateCoords(sect);
    if (Math.hypot(gate.x - originX, gate.y - originY) > hitRadius + 85) continue;

    if (isSectShieldActive(sect, nowMs)) {
      G.say?.(`🛡️ [${sect.sect_name}] đang trong Khiên Bảo Hộ 15 phút — chưa thể công phá Cổng Chính!`, 2.5);
      continue;
    }

    const dmg = Math.max(15, Math.min(850, Math.round(rawDmg * 1.15)));
    sect.gate_hp = Math.max(0, sect.gate_hp - dmg);
    hitCount++;

    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: gate.x, y: gate.y - 38, txt: `⚔️ -${dmg} Cổng`, c: '#ff7043', life: 0.9, m: 0.9 });
      G.FX.push({ k: 'r', x: gate.x, y: gate.y, r: 46, c: '#ff5252', life: 0.3, m: 0.3 });
    }
    audio.playHit?.();

    const alertMsg = sect.gate_hp <= 0
      ? `🚨 KHẨN CẤP: Cổng Chính Sơn Môn [${sect.sect_name}] đã bị [${G.P.name}] đánh vỡ!`
      : `🚨 KHẨN CẤP: [${G.P.name}] đang công phá Cổng Chính [${sect.sect_name}] (HP: ${sect.gate_hp}/${sect.gate_max_hp})!`;
    sendSiegeEmergencyAlert(G, sect, alertMsg);

    if (_transport && typeof _transport.damageGate === 'function') {
      _transport.damageGate({ sectId: sect.id, damage: dmg }).then((res) => {
        if (res && res.ok && res.sect) {
          const norm = normalizeSectRow(res.sect);
          if (norm) _sectsById.set(norm.id, norm);
        }
      }).catch(() => {});
    }
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect });
    if (sect.gate_hp <= 0) {
      G.say?.(`💥 Cổng Chính [${sect.sect_name}] đã VỠ TAN! Hãy tiến vào hạ Bang Chủ / phe Thủ để chiếm Cờ Trung Tâm!`, 4.5);
    }
  }
  return hitCount;
}

export async function reportSectDefenderWiped(G, sectId, reason = 'leader_killed') {
  const sect = getOpenWorldSectById(sectId);
  if (!sect || sect.siege_vulnerable || isSectShieldActive(sect)) return { ok: false };

  let serverRes = null;
  if (_transport && typeof _transport.reportDefenderWiped === 'function') {
    try {
      serverRes = await _transport.reportDefenderWiped({ sectId: sect.id, reason });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: err?.message };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  const updated = (serverRes && serverRes.sect)
    ? normalizeSectRow(serverRes.sect)
    : { ...sect, siege_vulnerable: true, updated_at: new Date().toISOString() };
  _sectsById.set(updated.id, updated);
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
  G.say?.(`🚩 Phe Thủ [${updated.sect_name}] đã gục ngã — Cờ Trung Tâm phát sáng: Có thể tiến hành Chiếm Cờ (5 phút)!`, 5);
  return { ok: true, sect: updated };
}

export function onRemotePlayerKilledInSiege(G, killedUserId) {
  if (!G || !killedUserId) return;
  const uid = String(killedUserId);
  const sect = findUserOpenWorldSect(uid);
  if (!sect || isSectShieldActive(sect)) return;
  if (sect.leader_user_id === uid) {
    reportSectDefenderWiped(G, sect.id, 'leader_killed');
    return;
  }
  // Check if any other defending member is still alive nearby
  const liveDefenders = [...(G.remotePlayers?.values() || [])].filter(
    (rp) => rp && rp.id !== uid && isSectMember(sect, rp.id) && (rp.hp || 0) > 0
  );
  if (liveDefenders.length === 0) {
    reportSectDefenderWiped(G, sect.id, 'defenders_wiped');
  }
}

export async function startSectFlagCapture(G, sectId, explicitNowMs = null) {
  const P = G && G.P;
  const sect = getOpenWorldSectById(sectId);
  if (!P || !sect) return { ok: false, error: 'Sơn Môn không tồn tại.' };
  const selfId = getSelfPlayerId(G);
  const nowMs = explicitNowMs != null ? explicitNowMs : getSyncedWorldNowMs();

  if (isSectMember(sect, selfId)) return { ok: false, code: 'FORBIDDEN', error: 'Không thể chiếm cờ Sơn Môn của mình.' };
  if (isSectShieldActive(sect, nowMs)) return { ok: false, code: 'SHIELD_ACTIVE', error: 'Đang trong Khiên Bảo Hộ 15 phút.' };
  if (!sect.siege_vulnerable) return { ok: false, code: 'DEFENDERS_ALIVE', error: 'Cần hạ gục Bang Chủ hoặc tiêu diệt sạch phe Thủ trước!' };

  let serverRes = null;
  if (_transport && typeof _transport.startCapture === 'function') {
    try {
      serverRes = await _transport.startCapture({ sectId: sect.id });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: err?.message };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  const hasOwnSect = !!findUserOpenWorldSect(selfId);
  const updated = (serverRes && serverRes.sect)
    ? normalizeSectRow(serverRes.sect)
    : normalizeSectRow({
        ...sect,
        capturer_user_id: selfId,
        capturer_name: P.name || 'Kẻ Công Thành',
        capturer_has_sect: hasOwnSect,
        capture_started_at: new Date(nowMs).toISOString(),
        updated_at: new Date(nowMs).toISOString(),
      });
  _sectsById.set(updated.id, updated);
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
  sendSiegeEmergencyAlert(G, updated, `🚨 BÁO ĐỘNG ĐỎ: [${updated.capturer_name}] đang chiếm Cờ Trung Tâm [${updated.sect_name}] (còn 05:00)!`);
  G.say?.(`🚩 Đã bắt đầu Chiếm Cờ [${updated.sect_name}]! Giữ vững trong vòng tâm cờ đủ 5 phút (05:00)!`, 4.5);
  return { ok: true, sect: updated };
}

export async function cancelSectFlagCapture(G, sectId, reasonMsg = '') {
  const sect = getOpenWorldSectById(sectId);
  if (!sect || !sect.capturer_user_id) return { ok: false };

  if (_transport && typeof _transport.cancelCapture === 'function') {
    try {
      await _transport.cancelCapture({ sectId: sect.id });
    } catch { /* fallback */ }
  }
  sect.capturer_user_id = null;
  sect.capturer_name = null;
  sect.capturer_has_sect = false;
  sect.capture_started_at = null;
  sect.updated_at = new Date().toISOString();
  if (_decisionModalOpenForId === sect.id) {
    _decisionModalOpenForId = null;
    closeAllPages(G);
  }
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect });
  if (reasonMsg) G.say?.(reasonMsg, 3.8);
  return { ok: true, sect };
}

export async function resolveSectFlagCapture(G, sectId, choice, explicitNowMs = null) {
  const P = G && G.P;
  const sect = getOpenWorldSectById(sectId);
  if (!P || !sect) return { ok: false, code: 'NOT_FOUND', error: 'Sơn Môn không tồn tại.' };
  if (choice !== 'occupy' && choice !== 'destroy') {
    return { ok: false, code: 'INVALID_CHOICE', error: 'Lựa chọn không hợp lệ.' };
  }
  const selfId = getSelfPlayerId(G);
  const nowMs = explicitNowMs != null ? explicitNowMs : getSyncedWorldNowMs();

  if (sect.capturer_user_id !== selfId || !sect.capture_started_at) {
    return { ok: false, code: 'NOT_CAPTURER', error: 'Bạn không phải người đang chiếm giữ Cờ Trung Tâm.' };
  }
  const elapsedSec = (nowMs - new Date(sect.capture_started_at).getTime()) / 1000;
  if (elapsedSec < SECT_CAPTURE_DURATION_SEC) {
    return {
      ok: false,
      code: 'CAPTURE_TOO_EARLY',
      remaining_sec: Math.ceil(SECT_CAPTURE_DURATION_SEC - elapsedSec),
      error: `Chưa đủ 5 phút (300 giây) chiếm cờ! Còn ${Math.ceil(SECT_CAPTURE_DURATION_SEC - elapsedSec)} giây.`,
    };
  }

  // HARD LAW ENFORCEMENT: Players who ALREADY belong to/lead another sect CANNOT occupy!
  const ownOtherSect = [..._sectsById.values()].find((s) => s.id !== sect.id && isSectMember(s, selfId));
  if (choice === 'occupy' && (ownOtherSect || sect.capturer_has_sect)) {
    return {
      ok: false,
      code: 'ALREADY_HAS_SECT',
      error: 'Bạn đã có Sơn Môn từ trước — KHÔNG thể chiếm đóng thêm! Chỉ được phép chọn Xóa Bỏ Tông Môn (Phá Hủy Cờ).',
    };
  }

  let serverRes = null;
  if (_transport && typeof _transport.resolveCapture === 'function') {
    try {
      serverRes = await _transport.resolveCapture({ sectId: sect.id, choice });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi máy chủ: ${err?.message || err}` };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  _decisionModalOpenForId = null;
  const oldName = sect.sect_name;

  if (choice === 'occupy') {
    const updated = (serverRes && serverRes.sect)
      ? normalizeSectRow(serverRes.sect)
      : normalizeSectRow({
          ...sect,
          leader_user_id: selfId,
          leader_name: P.name || 'Tân Tông Chủ',
          member_ids: [selfId],
          gate_hp: sect.gate_max_hp,
          siege_vulnerable: false,
          capturer_user_id: null,
          capturer_name: null,
          capturer_has_sect: false,
          capture_started_at: null,
          shield_until: new Date(nowMs + SECT_SHIELD_MS).toISOString(),
          updated_at: new Date(nowMs).toISOString(),
        });
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', action: 'occupy', sect: updated });
    audio.playLevelUp?.();
    G.autoSave?.('sect_occupied');
    G.say?.(`🏰 Bạn đã CHIẾM ĐÓNG thành công Sơn Môn [${updated.sect_name}]! Chủ cũ đã mất vĩnh viễn quyền Sơn Môn.`, 6);
    return { ok: true, action: 'occupy', sect: updated };
  }

  // choice === 'destroy'
  _sectsById.delete(sect.id);
  broadcastGameEvent('sect_state_sync', { eventType: 'DELETE', action: 'destroy', destroyed_sect_id: sect.id, destroyed_sect_name: oldName });
  audio.playLevelUp?.();
  G.autoSave?.('sect_destroyed');
  G.say?.(`🔥 Bạn đã XÓA BỎ Sơn Môn [${oldName}] & phá hủy Lá Cờ! Mảnh đất đã trở về trạng thái vô chủ.`, 6);
  return { ok: true, action: 'destroy', destroyed_sect_id: sect.id };
}

export function openCaptureDecisionModal(G, sect) {
  if (!G || !G.P || !sect) return;
  const selfId = getSelfPlayerId(G);
  const alreadyHasSect = !!([..._sectsById.values()].find((s) => s.id !== sect.id && isSectMember(s, selfId))) || !!sect.capturer_has_sect;
  _decisionModalOpenForId = sect.id;

  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div style="padding:12px 14px;border-radius:10px;background:#FFFDF4;border:1.5px solid #A88032;color:#1D1409">
        <div style="font-size:15px;font-weight:800;color:#7C1D12">🏆 Đã giữ vững Tâm Cờ [${escapeHtml(sect.sect_name)}] đủ 5 phút (05:00)!</div>
        <div style="font-size:12.5px;color:#4D391F;margin-top:6px;line-height:1.5">
          ${alreadyHasSect
            ? 'Bạn <b>ĐÃ CÓ Sơn Môn từ trước</b> nên không thể chiếm đóng thêm. Hãy chọn <b>Xóa Bỏ Tông Môn</b> để phá hủy cờ và đưa mảnh đất này về trạng thái vô chủ bình thường.'
            : 'Bạn <b>CHƯA CÓ Sơn Môn</b> — hãy chọn tiếp quản toàn bộ địa phận này hoặc phá hủy hoàn toàn để trả đất về vô chủ.'}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px">
        ${!alreadyHasSect ? `
          <button type="button" id="owCapOccupyBtn" class="ui-btn ui-btn-gold" style="max-width:none;width:100%;padding:12px 16px;font-size:14px">
            🏰 Chiếm Đóng Sơn Môn (Tiếp quản toàn bộ đất, tường rào & công trình)
          </button>
        ` : ''}
        <button type="button" id="owCapDestroyBtn" class="ui-btn ui-btn-danger" style="max-width:none;width:100%;padding:12px 16px;font-size:14px">
          🔥 Xóa Bỏ Tông Môn (Phá Hủy Cờ — Chủ cũ mất vĩnh viễn, đất về vô chủ)
        </button>
      </div>
    </div>
  `;

  openPage(G, {
    id: 'sect_capture_decision',
    icon: '🚩',
    title: `Định Đoạt Sơn Môn — ${escapeHtml(sect.sect_name)}`,
    subtitle: alreadyHasSect ? 'Đã có Sơn Môn: Chỉ được Phá Hủy Cờ' : 'Chọn Chiếm Đóng hoặc Xóa Bỏ Tông Môn',
    theme: 'parchment',
    bodyHtml,
    footerRightHtml: `<span style="font-size:11.5px;color:#4D391F">Xác thực đủ 300s trên máy chủ Supabase</span>`,
    onClose: () => { _decisionModalOpenForId = null; },
    onMount: (pageEl) => {
      const occBtn = pageEl.querySelector('#owCapOccupyBtn');
      if (occBtn) {
        occBtn.onclick = async () => {
          occBtn.disabled = true;
          const res = await resolveSectFlagCapture(G, sect.id, 'occupy');
          if (res.ok) {
            showToast(`🏰 Đã chiếm đóng Sơn Môn [${res.sect.sect_name}]!`, 'success', 5000);
            closeAllPages(G);
          } else {
            showToast(`⚠ ${res.error}`, 'error', 4000);
            occBtn.disabled = false;
          }
        };
      }
      const desBtn = pageEl.querySelector('#owCapDestroyBtn');
      if (desBtn) {
        desBtn.onclick = async () => {
          desBtn.disabled = true;
          const res = await resolveSectFlagCapture(G, sect.id, 'destroy');
          if (res.ok) {
            showToast(`🔥 Đã xóa bỏ Sơn Môn [${sect.sect_name}] — đất đã trở về vô chủ!`, 'success', 5000);
            closeAllPages(G);
          } else {
            showToast(`⚠ ${res.error}`, 'error', 4000);
            desBtn.disabled = false;
          }
        };
      }
    },
  });
}

// ============================================================================
// 7. PER-FRAME UPDATE LOOP (Auto-unlock empty defense, 5-min capture tracker)
// ============================================================================
export function updateOpenWorldSects(G, dt) {
  if (!G || !G.P) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return;

  // Periodic light refresh if online
  if (!_fetchInFlight && Date.now() - _lastFetchAt > 25000) {
    refreshOpenWorldSects(G, false);
  }

  const P = G.P;
  const selfId = getSelfPlayerId(G);
  const nowMs = getSyncedWorldNowMs();
  const realNow = Date.now();

  for (const sect of _sectsById.values()) {
    const distToFlag = Math.hypot(P.x - sect.center_x, P.y - sect.center_y);
    const member = isSectMember(sect, selfId);

    // If an attacker breached the gate & no defending member is alive in the compound, unlock capture!
    if (!member && !sect.siege_vulnerable && !isSectShieldActive(sect, nowMs) && sect.gate_hp <= 0 && distToFlag <= sect.radius - 30) {
      const liveDefendersNearby = [...(G.remotePlayers?.values() || [])].some(
        (rp) => rp && isSectMember(sect, rp.id) && (rp.hp || 0) > 0 && Math.hypot(rp.x - sect.center_x, rp.y - sect.center_y) <= sect.radius + 260
      );
      if (!liveDefendersNearby && realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 3000;
        reportSectDefenderWiped(G, sect.id, 'no_defenders_alive');
      }
    }

    // Active capturer logic
    if (sect.capturer_user_id === selfId) {
      const defenderContesting = [...(G.remotePlayers?.values() || [])].some(
        (rp) => rp && isSectMember(sect, rp.id) && (rp.hp || 0) > 0 && Math.hypot(rp.x - sect.center_x, rp.y - sect.center_y) <= SECT_CAPTURE_CIRCLE_RADIUS + 18
      );
      if (P.hp <= 0 || distToFlag > SECT_CAPTURE_CIRCLE_RADIUS + 14 || defenderContesting) {
        if (realNow > _captureActionLockUntil) {
          _captureActionLockUntil = realNow + 1500;
          const why = P.hp <= 0
            ? '💀 Bạn đã bị hạ gục — tiến trình Chiếm Cờ bị hủy!'
            : defenderContesting
              ? '⚔️ Thành viên phe Thủ đã vào vòng tranh chấp — tiến trình Chiếm Cờ bị reset!'
              : '🚩 Bạn đã rời khỏi vòng tâm cờ — tiến trình Chiếm Cờ bị hủy!';
          cancelSectFlagCapture(G, sect.id, why);
        }
      } else if (sect.capture_started_at) {
        const elapsedSec = (nowMs - new Date(sect.capture_started_at).getTime()) / 1000;
        if (elapsedSec >= SECT_CAPTURE_DURATION_SEC && _decisionModalOpenForId !== sect.id) {
          openCaptureDecisionModal(G, sect);
        }
      }
    } else if (!member && !sect.capturer_user_id && sect.siege_vulnerable && !isSectShieldActive(sect, nowMs)) {
      // Auto-begin 5-minute capture when stepping onto the glowing Central Flag circle!
      if (distToFlag <= SECT_CAPTURE_CIRCLE_RADIUS && P.hp > 0 && realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 2500;
        startSectFlagCapture(G, sect.id, nowMs);
      }
    } else if (member && sect.capturer_user_id && distToFlag <= SECT_CAPTURE_CIRCLE_RADIUS + 14 && P.hp > 0) {
      // Local defender stepped into flag circle -> instantly contest & reset enemy capture!
      if (realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 2000;
        cancelSectFlagCapture(G, sect.id, `🛡️ Bạn đã ngăn chặn thành công [${sect.capturer_name}] chiếm Cờ Trung Tâm!`);
      }
    }
  }
}

// Interact [E] near own Central Flag to open Build/Upgrade Modal, or enemy vulnerable flag to start capture
export function tryInteractOpenWorldSect(G) {
  if (!G || !G.P || G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  const P = G.P;
  const selfId = getSelfPlayerId(G);
  for (const sect of _sectsById.values()) {
    if (Math.hypot(P.x - sect.center_x, P.y - sect.center_y) <= SECT_CAPTURE_CIRCLE_RADIUS + 40) {
      if (isSectMember(sect, selfId)) {
        openSectTerritoryBuildModal(G, sect.id);
        return true;
      }
      if (sect.capturer_user_id === selfId && sect.capture_started_at) {
        const elapsed = (getSyncedWorldNowMs() - new Date(sect.capture_started_at).getTime()) / 1000;
        if (elapsed >= SECT_CAPTURE_DURATION_SEC) {
          openCaptureDecisionModal(G, sect);
          return true;
        }
      }
      if (!sect.capturer_user_id && sect.siege_vulnerable && !isSectShieldActive(sect)) {
        startSectFlagCapture(G, sect.id);
        return true;
      }
    }
  }
  return false;
}

// ============================================================================
// 8. WORLD-SPACE RENDERER (Compound Floor, Closed Wall Ring, Main Gate, Buildings, Flag & 5-Min Ring)
// ============================================================================
export function renderOpenWorldSects(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue) {
  const nowMs = getSyncedWorldNowMs();
  const selfId = getSelfPlayerId(G);

  // A. Claim Placement Preview Ring (when player is choosing where to plant sect_claim_flag)
  if (G.sectClaimPreview && G.sectClaimPreview.active && G.P) {
    const rad = G.sectClaimPreview.radius || SECT_DEFAULT_RADIUS;
    const chk = validateSectClaimPosition(G.P.x, G.P.y, rad, selfId);
    ctx.save();
    ctx.fillStyle = chk.ok ? 'rgba(20, 184, 120, 0.14)' : 'rgba(220, 38, 38, 0.16)';
    ctx.strokeStyle = chk.ok ? '#34d399' : '#f87171';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(G.P.x, G.P.y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = chk.ok ? '#a7f3d0' : '#fecaca';
    ctx.fillText(chk.ok ? '🚩 Vùng hợp lệ — Mở Túi bấm Dùng Lá Cờ để Cắm!' : `🚫 ${chk.reason}`, G.P.x, G.P.y - 48);
    ctx.restore();
  }

  // B. Render all visible Open-World Sect Compounds
  for (const sect of _sectsById.values()) {
    const R = sect.radius;
    if (sect.center_x + R + 160 < vLeft || sect.center_x - R - 160 > vRight ||
        sect.center_y + R + 160 < vTop || sect.center_y - R - 160 > vBottom) continue;

    const gate = getSectGateCoords(sect);
    const gateHalfArc = Math.atan2(SECT_GATE_HALF_WIDTH, R);
    const shielded = isSectShieldActive(sect, nowMs);
    const isMine = isSectMember(sect, selfId);

    // 1. Paved Courtyard Ground & Hộ Sơn Trận Aura
    ctx.save();
    const grad = ctx.createRadialGradient(sect.center_x, sect.center_y, 40, sect.center_x, sect.center_y, R);
    grad.addColorStop(0, 'rgba(222, 208, 176, 0.36)');
    grad.addColorStop(0.84, 'rgba(182, 166, 134, 0.24)');
    grad.addColorStop(1, 'rgba(130, 114, 86, 0.12)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sect.center_x, sect.center_y, R - 10, 0, Math.PI * 2);
    ctx.fill();

    // Stone path leading straight from South Main Gate to Central Flag
    ctx.strokeStyle = 'rgba(218, 206, 178, 0.56)';
    ctx.lineWidth = 64;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sect.center_x, sect.center_y);
    ctx.lineTo(gate.x, gate.y);
    ctx.stroke();

    // Hộ Sơn Trận Barrier Rim (Gold for owned, Cyan when shielded, Crimson during siege)
    ctx.strokeStyle = sect.capturer_user_id
      ? 'rgba(239, 68, 68, 0.85)'
      : shielded
        ? 'rgba(56, 189, 248, 0.80)'
        : isMine
          ? 'rgba(245, 196, 81, 0.72)'
          : 'rgba(251, 146, 60, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(sect.center_x, sect.center_y, R, sect.gate_angle + gateHalfArc, sect.gate_angle + Math.PI * 2 - gateHalfArc);
    ctx.stroke();

    // 2. Central Capture Circle around the Sect Flag
    ctx.fillStyle = sect.capturer_user_id
      ? 'rgba(239, 68, 68, 0.22)'
      : sect.siege_vulnerable
        ? 'rgba(250, 204, 21, 0.22)'
        : 'rgba(245, 196, 81, 0.12)';
    ctx.strokeStyle = sect.capturer_user_id ? '#ef4444' : sect.siege_vulnerable ? '#fde047' : '#d9b061';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(sect.center_x, sect.center_y, SECT_CAPTURE_CIRCLE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // 5-Minute Capture Progress Arc & Countdown Clock!
    if (sect.capturer_user_id && sect.capture_started_at) {
      const elapsedSec = Math.max(0, (nowMs - new Date(sect.capture_started_at).getTime()) / 1000);
      const prog = Math.min(1, elapsedSec / SECT_CAPTURE_DURATION_SEC);
      const remSec = Math.max(0, Math.ceil(SECT_CAPTURE_DURATION_SEC - elapsedSec));
      const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
      const ss = String(remSec % 60).padStart(2, '0');

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sect.center_x, sect.center_y, SECT_CAPTURE_CIRCLE_RADIUS + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();

      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const capLbl = `🚩 ${sect.capturer_name || 'Địch'} ĐANG CHIẾM CỜ · ${mm}:${ss}`;
      const tw = Math.ceil(ctx.measureText(capLbl).width) + 18;
      ctx.fillStyle = 'rgba(124, 29, 18, 0.92)';
      ctx.beginPath(); ctx.roundRect(sect.center_x - tw / 2, sect.center_y - 122, tw, 24, 6); ctx.fill();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(capLbl, sect.center_x, sect.center_y - 106);
    }
    ctx.restore();

    // 3. Perimeter Wall Segments Ring (Y-sorted for natural depth, zero gaps except Main Gate!)
    const wallCount = Math.max(24, Math.round((Math.PI * 2 * R) / 96));
    for (let i = 0; i < wallCount; i++) {
      const ang = (i / wallCount) * Math.PI * 2;
      if (angleDiffAbs(ang, sect.gate_angle) <= gateHalfArc * 1.05) continue;
      const wx = sect.center_x + Math.cos(ang) * R;
      const wy = sect.center_y + Math.sin(ang) * R;
      if (wx < vLeft - 90 || wx > vRight + 90 || wy < vTop - 90 || wy > vBottom + 90) continue;
      renderQueue.push({
        y: wy + 18,
        draw: () => {
          assets.drawSprite(ctx, 'sect_wall_segment', wx, wy, 92, 74, false);
        },
      });
    }

    // 4. Single Main Gate (Intact or Broken + Nameplate & HP Bar)
    renderQueue.push({
      y: gate.y + 32,
      draw: () => {
        const gSprite = sect.gate_hp > 0 ? 'sect_main_gate' : 'sect_main_gate_broken';
        assets.drawSprite(ctx, gSprite, gate.x, gate.y - 12, 168, 140, false);
        ctx.save();
        ctx.font = '800 12.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const title = `⛩️ ${sect.sect_name} (Cấp ${sect.level})${shielded ? ' 🛡️' : ''}`;
        const tw = Math.ceil(ctx.measureText(title).width) + 18;
        ctx.fillStyle = '#FFFBE2';
        ctx.strokeStyle = '#A88032';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(gate.x - tw / 2, gate.y - 98, tw, 22, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#3B1E06';
        ctx.fillText(title, gate.x, gate.y - 83);

        // Gate HP Bar
        const bw = 112;
        const ratio = Math.max(0, Math.min(1, sect.gate_hp / Math.max(1, sect.gate_max_hp)));
        ctx.fillStyle = 'rgba(20, 12, 8, 0.85)';
        ctx.fillRect(gate.x - bw / 2, gate.y - 72, bw, 9);
        ctx.fillStyle = sect.gate_hp > 0 ? (ratio > 0.35 ? '#22c55e' : '#ef4444') : '#9ca3af';
        ctx.fillRect(gate.x - bw / 2 + 1, gate.y - 71, (bw - 2) * ratio, 7);
        ctx.fillStyle = '#fff';
        ctx.font = '700 9.5px system-ui, sans-serif';
        ctx.fillText(sect.gate_hp > 0 ? `Cổng: ${sect.gate_hp}/${sect.gate_max_hp}` : '💥 CỔNG ĐÃ VỠ', gate.x, gate.y - 54);
        ctx.restore();
      },
    });

    // 5. Central Fluttering Sect Flag
    renderQueue.push({
      y: sect.center_y + 24,
      draw: () => {
        const sway = Math.sin(now * 3.4 + sect.center_x * 0.01) * 0.08;
        assets.drawSwayingSprite(ctx, 'sect_claim_flag', sect.center_x, sect.center_y + 22, 88, 118, false, sway);
        ctx.save();
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const sub = isMine
          ? '[E] Xây Dựng & Nâng Cấp Sơn Môn'
          : sect.siege_vulnerable
            ? '🚩 Đứng vào vòng để Chiếm Cờ (5 phút)!'
            : `Tông Chủ: ${sect.leader_name}`;
        const sw = Math.ceil(ctx.measureText(sub).width) + 14;
        ctx.fillStyle = 'rgba(18, 12, 8, 0.82)';
        ctx.beginPath(); ctx.roundRect(sect.center_x - sw / 2, sect.center_y + 28, sw, 18, 5); ctx.fill();
        ctx.fillStyle = sect.siege_vulnerable ? '#fde047' : '#ffe39c';
        ctx.fillText(sub, sect.center_x, sect.center_y + 41);
        ctx.restore();
      },
    });

    // 6. Outdoor Constructed Buildings (Chính Điện, Luyện Đan Phòng, Tháp Canh Hộ Sơn)
    const b = sect.buildings || {};
    if ((b.main_hall || 1) >= 1) {
      const hx = sect.center_x, hy = sect.center_y - Math.round(R * 0.44);
      renderQueue.push({
        y: hy + 48,
        draw: () => {
          assets.drawSprite(ctx, 'sect_hall', hx, hy, 178, 168, false);
        },
      });
    }
    if ((b.alchemy_pavilion || 0) >= 1) {
      const ax = sect.center_x - Math.round(R * 0.42), ay = sect.center_y - Math.round(R * 0.14);
      renderQueue.push({
        y: ay + 36,
        draw: () => {
          assets.drawSprite(ctx, 'sect_alchemy_pavilion', ax, ay, 134, 134, false);
        },
      });
    }
    if ((b.watchtower || 0) >= 1) {
      const tx1 = sect.center_x - Math.round(R * 0.48), ty1 = sect.center_y + Math.round(R * 0.38);
      const tx2 = sect.center_x + Math.round(R * 0.48), ty2 = sect.center_y + Math.round(R * 0.38);
      renderQueue.push({ y: ty1 + 40, draw: () => assets.drawSprite(ctx, 'sect_watchtower', tx1, ty1, 108, 138, false) });
      renderQueue.push({ y: ty2 + 40, draw: () => assets.drawSprite(ctx, 'sect_watchtower', tx2, ty2, 108, 138, false) });
    }
  }
}
