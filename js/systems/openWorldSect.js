// ============================================================================
// OPEN-WORLD 4-TIER SECT COMPOUND, ANTI-VANISH PERSISTENCE & SIEGE WARFARE
// (v1.8.9 — Pha 1 Anti-Vanish + Pha 2 4-Tier Hierarchy + Pha 3 Art & Minimap)
//
// Core Architecture & Guarantees:
//   1. ANTI-VANISH 2-LAYER LOCK:
//      - Server-First when Migration 008 schema is live (`rpc_sect_claim_land`
//        returns `{ ok: true, sect, save_revision }`, synced immediately via
//        `syncKnownServerRevision` + `saveNowMilestone`).
//      - 20-second creation grace window + explicit server confirmation
//        (`rpc_sect_get_my_status` / Realtime DELETE / confirmed leadership change)
//        before EVER clearing `G.P.sect`. Empty/failed polls NEVER wipe a sect!
//      - Persists `territorySnapshot` in `P.sect` so reload/F5 restores cleanly.
//   2. GRAND 4-TIER LAYERED COMPOUND (2800x2800 base, expands Lv 1 -> Lv 5):
//      - Tier 1 (South / Lowest):  Sơn Môn (Triple-Arch Gate, Watchtowers, Plaza)
//      - Tier 2 (Center / Largest): Đệ Tử Viện (Đông/Tây Dorms, Diễn Võ Trường, Utilities)
//      - Tier 3 (Upper / Isolated): Trưởng Lão Viện / Sư Phụ Các (Pavilions, Tàng Kinh Các, Spirit Pond)
//      - Tier 4 (North / Summit):   Đại Điện Chưởng Môn (Grand Palace, Tẩm Cung, Đài Cắm Cờ Trấn Phái)
//   3. ROLE HIERARCHY & 4-TIER SIEGE WARFARE:
//      - Roles: `leader` (Tông Chủ), `elder` (Sư Phụ/Trưởng Lão),
//        `inner_disciple` (Nội Môn), `outer_disciple` (Ngoại Môn).
//      - Closed outer perimeter wall blocks 100% walking/dashing/Khinh Công/Flying Mounts.
//      - Internal walls + stairs isolate Tier 3 & Tier 4 during peace (unless Leader opens Assembly).
//      - During siege (Main Gate HP = 0), internal gates unlock sequentially Tier 1 -> 2 -> 3 -> 4,
//        culminating in 5-minute (300s) capture at Tier 4 Flag Altar -> Occupy vs Destroy law!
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
import { syncKnownServerRevision } from '../core/smartSaveManager.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { escapeHtml, sanitizeEntityName } from '../core/sanitize.js';
import { ensureSectIdentityAndDisciples, purgeAllSectDisciplesOnSectLost } from './discipleMastery.js';
import {
  SECT_FACILITIES,
  SECT_FACILITY_BY_KEY,
  SECT_OFFICE_ROLES,
  SECT_OFFICE_BY_ID,
  SECT_SPECIALTIES,
  pickUnusedDiscipleTemplate,
  createStarterSectDisciples,
} from '../data/sectDisciples300.js';
import {
  getSectFacilityLayout,
  triggerSectDefenseAlarm,
  getSectAlarmState,
  setSectMobilizeCore,
  updateSectLivingAI,
  enqueueLivingSectNpcsRender,
  computeFacilityProduction,
  resolveFounderFaction,
} from './sectLivingAI.js';

let _broadcastHook = null;
let _getSelfIdHook = null;
export function setSectRealtimeHooks({ broadcast, getSelfId } = {}) {
  if (typeof broadcast === 'function') _broadcastHook = broadcast;
  if (typeof getSelfId === 'function') _getSelfIdHook = getSelfId;
}
function broadcastGameEvent(evt, payload) {
  return _broadcastHook ? _broadcastHook(evt, payload) : false;
}
function normUid(id) {
  return id == null ? '' : String(id).trim().toLowerCase();
}
function getSelfPlayerId(G) {
  if (G?.user?.id) return String(G.user.id).trim();
  if (_getSelfIdHook) return String(_getSelfIdHook(G) || '').trim();
  return G?._guestRtId ? String(G._guestRtId).trim() : '';
}

export const SECT_CLAIM_GOLD_COST = 1000;
export const SECT_DEFAULT_RADIUS = 1400;        // Grand 4-Tier Compound half-extent (>= 1300px!)
export const SECT_COMPOUND_BASE_W = 2800;       // 2800px wide (grows +100px per Sect Level)
export const SECT_COMPOUND_BASE_H = 2800;       // 2800px tall (grows +100px per Sect Level)
export const SECT_MIN_CLEARANCE = 300;
export const SECT_CAPTURE_DURATION_SEC = 300;   // Exact 5 minutes (300s)
export const SECT_CAPTURE_CIRCLE_RADIUS = 120;
export const SECT_GATE_HALF_WIDTH = 105;        // Grand triple-arch gate opening
export const SECT_STAIRS_HALF_WIDTH = 115;      // Wide grand stone stairs between tiers
export const SECT_WALL_THICKNESS = 32;
export const SECT_SHIELD_MS = 15 * 60 * 1000;   // 15-min newbie shield
export const SECT_CREATION_GRACE_MS = 22_000;   // >= 20s anti-vanish protection after claiming!

// 5-Level 2.5D Concrete/Stone Terraced Elevation Architecture (Elevation 0 -> 4):
//   Elevation 0: Natural ground outside Main Gate (0px)
//   Elevation 1: Tier 1 Sơn Môn concrete/stone platform (+56px vertical retaining wall)
//   Elevation 2: Tier 2 Đệ Tử Viện & 6+ Production Facilities (+64px vertical retaining wall)
//   Elevation 3: Tier 3 Trưởng Lão Viện, Tàng Kinh Các & Chấp Pháp Đường (+72px vertical retaining wall)
//   Elevation 4: Tier 4 Đại Điện Chưởng Môn Imperial Terrace (+88px vertical retaining wall)
export const SECT_TIER_ELEVATIONS = [
  { elevation: 0, tier: 0, name: 'Tầng Trệt', stepHeight: 0, cumHeight: 0 },
  { elevation: 1, tier: 1, name: 'Sơn Môn', stepHeight: 56, cumHeight: 56 },
  { elevation: 2, tier: 2, name: 'Đệ Tử Viện', stepHeight: 64, cumHeight: 120 },
  { elevation: 3, tier: 3, name: 'Trưởng Lão Viện', stepHeight: 72, cumHeight: 192 },
  { elevation: 4, tier: 4, name: 'Đại Điện Chưởng Môn', stepHeight: 88, cumHeight: 280 },
];

export const SECT_ROLE_LABELS = {
  leader: 'Tông Chủ (Chưởng Môn)',
  elder: 'Sư Phụ / Trưởng Lão',
  inner_disciple: 'Đệ Tử Nội Môn',
  outer_disciple: 'Đệ Tử Ngoại Môn',
};

let _transport = null;
const _sectsById = new Map(); // id -> normalized sect row
const _recentClaimGuard = new Map(); // sectId -> { createdAtMs, userId }
const _confirmedDestroyedIds = new Set();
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
    ? row.member_ids.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const leaderId = String(row.leader_user_id || '').trim();
  if (leaderId && !members.some((m) => normUid(m) === normUid(leaderId))) {
    members.unshift(leaderId);
  }
  const rawRoles = (row.member_roles && typeof row.member_roles === 'object') ? { ...row.member_roles } : {};
  if (leaderId) rawRoles[leaderId] = 'leader';
  for (const m of members) {
    if (!rawRoles[m]) rawRoles[m] = normUid(m) === normUid(leaderId) ? 'leader' : 'outer_disciple';
  }
  const lv = Math.max(1, Math.min(5, Number(row.level) || 1));
  const rad = Math.max(620, Math.min(1800, Number(row.radius) || SECT_DEFAULT_RADIUS));
  const compW = Math.max(rad * 2, Number(row.compound_w) || rad * 2);
  const compH = Math.max(rad * 2, Number(row.compound_h) || rad * 2);

  return {
    id: String(row.id),
    sect_name: String(row.sect_name || 'Sơn Môn'),
    leader_user_id: leaderId,
    leader_name: String(row.leader_name || 'Tông Chủ'),
    zone_id: String(row.zone_id ?? '0'),
    center_x: Number(row.center_x) || 0,
    center_y: Number(row.center_y) || 0,
    radius: rad,
    compound_w: compW,
    compound_h: compH,
    gate_angle: Number.isFinite(Number(row.gate_angle)) ? Number(row.gate_angle) : Math.PI / 2,
    level: lv,
    wall_level: Math.max(1, Math.min(5, Number(row.wall_level) || 1)),
    gate_hp: Math.max(0, Number(row.gate_hp ?? 5000)),
    gate_max_hp: Math.max(1000, Number(row.gate_max_hp ?? 5000)),
    buildings: (row.buildings && typeof row.buildings === 'object')
      ? { main_hall: 1, disciple_dorm: 1, elder_pavilion: 1, library_pavilion: 1, ...row.buildings }
      : { main_hall: 1, disciple_dorm: 1, elder_pavilion: 1, library_pavilion: 1, watchtower: 1 },
    member_ids: members,
    member_roles: rawRoles,
    assembly_open: !!row.assembly_open,
    status: String(row.status || 'active'),
    founder_class_id: String(row.founder_class_id || 'thanhvankiem'),
    facilities: (row.facilities && typeof row.facilities === 'object' && Object.keys(row.facilities).length > 0)
      ? { ...row.facilities }
      : Object.fromEntries(SECT_FACILITIES.map((f) => [f.key, { level: 1, last_harvest_at: row.last_harvest_at || new Date().toISOString() }])),
    npc_disciples: Array.isArray(row.npc_disciples) && row.npc_disciples.length > 0
      ? row.npc_disciples.map((d) => ({ ...d }))
      : createStarterSectDisciples(String(row.id || '').charCodeAt(0) || 0),
    sect_warehouse: (row.sect_warehouse && typeof row.sect_warehouse === 'object') ? { ...row.sect_warehouse } : {},
    last_harvest_at: row.last_harvest_at || new Date().toISOString(),
    last_attacked_at: row.last_attacked_at || null,
    shield_until: row.shield_until || null,
    siege_vulnerable: !!row.siege_vulnerable,
    capturer_user_id: row.capturer_user_id ? String(row.capturer_user_id).trim() : null,
    capturer_name: row.capturer_name ? String(row.capturer_name) : null,
    capturer_has_sect: !!row.capturer_has_sect,
    capture_started_at: row.capture_started_at || null,
    localPersisted: !!row.localPersisted,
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
  _recentClaimGuard.clear();
  _confirmedDestroyedIds.clear();
  _lastFetchAt = 0;
  _decisionModalOpenForId = null;
}

export function isSectMember(sect, userId) {
  if (!sect || !userId) return false;
  const uid = normUid(userId);
  if (!uid) return false;
  if (normUid(sect.leader_user_id) === uid) return true;
  return Array.isArray(sect.member_ids) && sect.member_ids.some((m) => normUid(m) === uid);
}

export function getMemberRole(sect, userId) {
  if (!sect || !userId) return 'outsider';
  const uid = normUid(userId);
  if (!uid) return 'outsider';
  if (normUid(sect.leader_user_id) === uid) return 'leader';
  if (sect.member_roles && typeof sect.member_roles === 'object') {
    for (const [k, v] of Object.entries(sect.member_roles)) {
      if (normUid(k) === uid && v) return v;
    }
  }
  if (isSectMember(sect, userId)) return 'outer_disciple';
  return 'outsider';
}

export function findUserOpenWorldSect(userId) {
  if (!userId) return null;
  for (const s of _sectsById.values()) {
    if (isSectMember(s, userId)) return s;
  }
  return null;
}

export function isSectShieldActive(sect, nowMs = getSyncedWorldNowMs()) {
  if (!sect || !sect.shield_until) return false;
  const untilMs = new Date(sect.shield_until).getTime();
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

// ============================================================================
// 4-TIER COMPOUND GEOMETRY (Non-overlapping South -> North ascending tiers!)
// ============================================================================
export function getSectBounds(sect) {
  const halfW = Math.round((sect.compound_w || sect.radius * 2) / 2);
  const halfH = Math.round((sect.compound_h || sect.radius * 2) / 2);
  return {
    cx: sect.center_x,
    cy: sect.center_y,
    halfW,
    halfH,
    w: halfW * 2,
    h: halfH * 2,
    left: sect.center_x - halfW,
    right: sect.center_x + halfW,
    top: sect.center_y - halfH,
    bottom: sect.center_y + halfH,
  };
}

/**
 * Computes exact non-overlapping coordinates for all 4 distinct hierarchical tiers:
 *   Tier 1 (Bottom / South):  Sơn Môn (Entrance Gate, Watchtowers, Plaza)
 *   Tier 2 (Center / Largest): Đệ Tử Viện (Đông/Tây Dorms, Diễn Võ Trường, Utilities)
 *   Tier 3 (Upper / Separated): Trưởng Lão Viện / Sư Phụ Các (Pavilions, Tàng Kinh Các, Spirit Pond)
 *   Tier 4 (Top / Summit):     Đại Điện Chưởng Môn (Grand Palace, Tẩm Cung, Đài Cắm Cờ Trấn Phái)
 */
export function getSectTierZones(sect) {
  const b = getSectBounds(sect);
  const yWall12 = Math.round(b.cy + b.halfH * 0.60);  // Tier 1 <-> Tier 2 stairs (cy + 840)
  const yWall23 = Math.round(b.cy - b.halfH * 0.24);  // Tier 2 <-> Tier 3 locked divider wall (cy - 336)
  const yWall34 = Math.round(b.cy - b.halfH * 0.64);  // Tier 3 <-> Tier 4 summit divider wall (cy - 896)

  const tier1 = {
    tier: 1,
    key: 'son_mon',
    name: 'Sơn Môn',
    subtitle: 'Cổng Chính & Ngoại Môn Tiếp Khách',
    left: b.left, right: b.right, top: yWall12, bottom: b.bottom,
    cx: b.cx, cy: Math.round((yWall12 + b.bottom) / 2),
  };
  const tier2 = {
    tier: 2,
    key: 'de_tu_vien',
    name: 'Đệ Tử Viện',
    subtitle: 'Đông/Tây Viện Đệ Tử & Diễn Võ Trường',
    left: b.left, right: b.right, top: yWall23, bottom: yWall12,
    cx: b.cx, cy: Math.round((yWall23 + yWall12) / 2),
  };
  const tier3 = {
    tier: 3,
    key: 'truong_lao_vien',
    name: 'Trưởng Lão Viện',
    subtitle: 'Biệt Viện Sư Phụ · Tàng Kinh Các · Linh Tuyền',
    left: b.left, right: b.right, top: yWall34, bottom: yWall23,
    cx: b.cx, cy: Math.round((yWall34 + yWall23) / 2),
  };
  const tier4 = {
    tier: 4,
    key: 'dai_dien_chuong_mon',
    name: 'Đại Điện Chưởng Môn',
    subtitle: 'Tông Chủ Điện · Tẩm Cung · Đài Cắm Cờ Trấn Phái',
    left: b.left, right: b.right, top: b.top, bottom: yWall34,
    cx: b.cx, cy: Math.round((b.top + yWall34) / 2),
  };

  return {
    bounds: b,
    yWall12,
    yWall23,
    yWall34,
    tiers: [tier1, tier2, tier3, tier4],
    tier1,
    tier2,
    tier3,
    tier4,
    gate: { x: b.cx, y: b.bottom, angle: Math.PI / 2 },
    flagAltar: { x: b.cx, y: Math.round(b.top + (yWall34 - b.top) * 0.72) }, // Grand Forecourt of Tier 4 Palace!
    masterPalace: { x: b.cx, y: Math.round(b.top + (yWall34 - b.top) * 0.34) },
  };
}

export function getSectGateCoords(sect) {
  const b = getSectBounds(sect);
  return {
    x: b.cx,
    y: b.bottom,
    angle: Math.PI / 2,
  };
}

/**
 * Computes exact 2.5D elevation (`0..4`, smoothly interpolated on staircases!),
 * cumulative terrace height (`0..280px`), and visual climb lift for any (x, y) point.
 */
export function getSectElevationAt(x, y, sectsList = null) {
  const list = Array.isArray(sectsList) ? sectsList : [..._sectsById.values()];
  for (const sect of list) {
    const z = getSectTierZones(sect);
    const b = z.bounds;
    const h1 = SECT_TIER_ELEVATIONS[1].stepHeight; // 56
    const h2 = SECT_TIER_ELEVATIONS[2].stepHeight; // 64
    const h3 = SECT_TIER_ELEVATIONS[3].stepHeight; // 72
    const h4 = SECT_TIER_ELEVATIONS[4].stepHeight; // 88

    if (x < b.left - 24 || x > b.right + 24 || y < b.top - 24 || y > b.bottom + h1 + 24) continue;

    const onStairX = Math.abs(x - b.cx) <= SECT_STAIRS_HALF_WIDTH + 10;

    // Outside South entry stairs (Elevation 0 -> 1)
    if (y > b.bottom && y <= b.bottom + h1) {
      if (onStairX) {
        const u = Math.max(0, Math.min(1, (b.bottom + h1 - y) / h1));
        return { elevation: u, heightPx: u * h1, visualLiftPx: Math.round(u * 14), onStairs: true, tier: u >= 0.5 ? 1 : 0, sect };
      }
      return { elevation: 0, heightPx: 0, visualLiftPx: 0, onStairs: false, tier: 0, sect };
    }
    if (y > b.bottom + h1) {
      return { elevation: 0, heightPx: 0, visualLiftPx: 0, onStairs: false, tier: 0, sect: null };
    }
    if (x < b.left || x > b.right || y < b.top) {
      return { elevation: 0, heightPx: 0, visualLiftPx: 0, onStairs: false, tier: 0, sect: null };
    }

    // Staircase Tier 1 -> Tier 2 (yWall12 .. yWall12 + h2)
    if (y >= z.yWall12 && y <= z.yWall12 + h2 && onStairX) {
      const u = Math.max(0, Math.min(1, (z.yWall12 + h2 - y) / h2));
      return { elevation: 1 + u, heightPx: 56 + u * h2, visualLiftPx: Math.round(6 + u * 16), onStairs: true, tier: u >= 0.5 ? 2 : 1, sect };
    }
    // Tier 1 plateau
    if (y > z.yWall12) {
      return { elevation: 1, heightPx: 56, visualLiftPx: 6, onStairs: false, tier: 1, sect };
    }
    // Staircase Tier 2 -> Tier 3 (yWall23 .. yWall23 + h3)
    if (y >= z.yWall23 && y <= z.yWall23 + h3 && onStairX) {
      const u = Math.max(0, Math.min(1, (z.yWall23 + h3 - y) / h3));
      return { elevation: 2 + u, heightPx: 120 + u * h3, visualLiftPx: Math.round(12 + u * 16), onStairs: true, tier: u >= 0.5 ? 3 : 2, sect };
    }
    // Tier 2 plateau
    if (y > z.yWall23) {
      return { elevation: 2, heightPx: 120, visualLiftPx: 12, onStairs: false, tier: 2, sect };
    }
    // Staircase Tier 3 -> Tier 4 (yWall34 .. yWall34 + h4)
    if (y >= z.yWall34 && y <= z.yWall34 + h4 && onStairX) {
      const u = Math.max(0, Math.min(1, (z.yWall34 + h4 - y) / h4));
      return { elevation: 3 + u, heightPx: 192 + u * h4, visualLiftPx: Math.round(18 + u * 18), onStairs: true, tier: u >= 0.5 ? 4 : 3, sect };
    }
    // Tier 3 plateau
    if (y > z.yWall34) {
      return { elevation: 3, heightPx: 192, visualLiftPx: 18, onStairs: false, tier: 3, sect };
    }
    // Tier 4 summit plateau (Đại Điện Chưởng Môn!)
    return { elevation: 4, heightPx: 280, visualLiftPx: 24, onStairs: false, tier: 4, sect };
  }
  return { elevation: 0, heightPx: 0, visualLiftPx: 0, onStairs: false, tier: 0, sect: null };
}

export function getSectFlagCoords(sect) {
  return getSectTierZones(sect).flagAltar;
}

export function getTierAtPoint(sect, x, y) {
  const z = getSectTierZones(sect);
  const b = z.bounds;
  if (x < b.left || x > b.right || y < b.top || y > b.bottom) return null;
  if (y >= z.yWall12) return z.tier1;
  if (y >= z.yWall23) return z.tier2;
  if (y >= z.yWall34) return z.tier3;
  return z.tier4;
}

export function getSectAtPoint(x, y, extraPad = 0) {
  for (const s of _sectsById.values()) {
    const b = getSectBounds(s);
    if (x >= b.left - extraPad && x <= b.right + extraPad && y >= b.top - extraPad && y <= b.bottom + extraPad) {
      return s;
    }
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

/**
 * Pure role-based Tier access check (used by barrier enforcement & unit tests).
 *   - Peace mode (gate_hp > 0):
 *     * leader: Tiers 1, 2, 3, 4
 *     * elder: Tiers 1, 2, 3 (and Tier 4 ONLY when assembly_open === true)
 *     * inner_disciple / outer_disciple: Tiers 1, 2 (Tier 3 & 4 ONLY when assembly_open === true)
 *     * outsider: BLOCKED from all tiers while Main Gate is intact
 *   - Siege mode (gate_hp <= 0):
 *     * All internal gates open for 4-Tier siege assault (Tier 1 -> 2 -> 3 -> 4)!
 */
export function canUserAccessSectTier(sect, userId, tierNum) {
  if (!sect) return { allowed: true };
  const role = getMemberRole(sect, userId);
  if (role === 'leader') return { allowed: true, role };
  // Under active siege (Main Gate breached), internal tier gates unlock for combat!
  if (sect.gate_hp <= 0) return { allowed: true, role, siegeUnlocked: true };
  if (role === 'outsider') {
    return {
      allowed: false,
      role,
      reason: `🚪 Cổng Chính [${sect.sect_name}] đang đóng kín — chỉ thành viên mới được tiến vào khi hòa bình!`,
    };
  }
  if (tierNum <= 2) return { allowed: true, role };
  if (sect.assembly_open) return { allowed: true, role, assemblyOpen: true };
  if (tierNum === 3 && role === 'elder') return { allowed: true, role };
  return {
    allowed: false,
    role,
    reason: tierNum === 4
      ? '🏯 Khu vực Đại Điện Chưởng Môn — Chỉ Tông Chủ hoặc khi có lệnh Triệu Tập Nghị Sự mới được tiến vào!'
      : '🛡️ Khu vực Trưởng Lão / Đại Điện Chưởng Môn — Chỉ Sư Phụ hoặc khi có lệnh triệu tập của Tông Chủ mới được tiến vào!',
  };
}

// ============================================================================
// 1. CLAIM POSITION VALIDATION (Dry Interior Land for Grand 2800x2800 Compound)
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
    return { ok: false, code: 'TOO_CLOSE_TO_SEA', reason: 'Không thể cắm cờ sát Biển Sâu / Bãi Biển! Hãy tiến sâu vào đất liền để đủ diện tích 4 tầng.' };
  }

  // Check center + 8 perimeter points of the 2800x2800 footprint against sea/lakes
  if (isPointInWater(x, y, 80)) {
    return { ok: false, code: 'IN_WATER', reason: 'Không thể cắm cờ trên mặt hồ hoặc sông suối!' };
  }
  const perimeterPts = [
    [x - radius * 0.85, y - radius * 0.85],
    [x + radius * 0.85, y - radius * 0.85],
    [x - radius * 0.85, y + radius * 0.85],
    [x + radius * 0.85, y + radius * 0.85],
    [x, y - radius * 0.9],
    [x, y + radius * 0.9],
    [x - radius * 0.9, y],
    [x + radius * 0.9, y],
  ];
  for (const [px, py] of perimeterPts) {
    if (isPointInDeepSea(px, py, 0) || isPointInWater(px, py, 40)) {
      return { ok: false, code: 'PERIMETER_WATER', reason: 'Chu vi Sơn Môn 4 tầng bị vướng Biển Sâu hoặc Sông Hồ! Hãy chọn bãi đất rộng hơn.' };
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

  // Minimum clearance from other open-world sects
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

  return { ok: true, code: 'OK', reason: 'Địa thế rộng đẹp — đủ diện tích dựng Sơn Môn 4 Tầng Hùng Vĩ!' };
}

// ============================================================================
// 2. CLOSED 4-SIDE OUTER PERIMETER WALL + INTERNAL TIER ACCESS BARRIERS
//    (Blocks walking, dashing, riding, Khinh Công & Flying Mounts across walls!)
// ============================================================================
export function enforceOpenWorldSectBarrier(G, prevX, prevY, entity = null) {
  const P = entity || (G && G.P);
  if (!P || !G) return false;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  if (_sectsById.size === 0) return false;

  const selfId = getSelfPlayerId(G);
  const now = Date.now();
  let blocked = false;

  for (const sect of _sectsById.values()) {
    const z = getSectTierZones(sect);
    const b = z.bounds;
    const pad = SECT_WALL_THICKNESS;

    // Fast AABB skip
    const farOutside =
      prevX < b.left - pad - 80 && P.x < b.left - pad - 80 ||
      prevX > b.right + pad + 80 && P.x > b.right + pad + 80 ||
      prevY < b.top - pad - 80 && P.y < b.top - pad - 80 ||
      prevY > b.bottom + pad + 80 && P.y > b.bottom + pad + 80;
    if (farOutside) continue;

    const wasInside = prevX >= b.left && prevX <= b.right && prevY >= b.top && prevY <= b.bottom;
    const nowInside = P.x >= b.left && P.x <= b.right && P.y >= b.top && P.y <= b.bottom;
    const member = isSectMember(sect, selfId);

    // --- A. OUTER 4-SIDE PERIMETER WALL (Entry/Exit ONLY via South Main Gate!) ---
    if (wasInside !== nowInside) {
      // Check if crossing cleanly through the South Main Gate opening
      const crossingSouthEdge = (wasInside && P.y > b.bottom && prevY <= b.bottom + 20) ||
                                (!wasInside && prevY >= b.bottom - 20 && P.y <= b.bottom);
      const alignedWithGate = Math.abs(P.x - b.cx) <= SECT_GATE_HALF_WIDTH && Math.abs(prevX - b.cx) <= SECT_GATE_HALF_WIDTH + 30;

      if (crossingSouthEdge && alignedWithGate) {
        const gateOpenForOutsider = sect.gate_hp <= 0 || (wasInside && P.y > prevY);
        if (member || gateOpenForOutsider) {
          // Authorized passage through South Main Gate!
        } else {
          P.y = b.bottom + pad + 6;
          blocked = true;
          if (now - _lastBarrierToastAt > 2400) {
            _lastBarrierToastAt = now;
            const shieldMsg = isSectShieldActive(sect)
              ? ' (đang có Khiên Bảo Hộ 15 phút)'
              : ` (HP Cổng: ${sect.gate_hp}/${sect.gate_max_hp} — đánh phá Cổng Chính để công thành!)`;
            G.say?.(`🚪 Cổng Sơn Môn [${sect.sect_name}] đang đóng kín${shieldMsg}`, 3.2);
          }
          continue;
        }
      } else {
        // Attempted to walk, dash, or FLY over North / East / West / non-gate South walls!
        if (!wasInside) {
          // Push strictly back outside the crossed wall edge
          if (prevY < b.top) P.y = b.top - pad - 6;
          else if (prevY > b.bottom) P.y = b.bottom + pad + 6;
          if (prevX < b.left) P.x = b.left - pad - 6;
          else if (prevX > b.right) P.x = b.right + pad + 6;
          // Ensure strictly outside radial boundary too if near corner
          if (P.x >= b.left && P.x <= b.right && P.y >= b.top && P.y <= b.bottom) {
            P.x = prevX;
            P.y = prevY;
          }
        } else {
          // Clamp strictly back inside perimeter wall
          P.x = Math.max(b.left + pad, Math.min(b.right - pad, P.x));
          P.y = Math.max(b.top + pad, Math.min(b.bottom - pad, P.y));
        }
        blocked = true;
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 'r', x: P.x, y: P.y, r: 44, c: '#38bdf8', life: 0.35, m: 0.35 });
        }
        if (now - _lastBarrierToastAt > 2400) {
          _lastBarrierToastAt = now;
          audio.playUI?.();
          G.say?.('🛡️ Địa phận Sơn Môn có Hộ Sơn Trận bảo vệ — chỉ có thể tiến vào từ Cổng Sơn Môn phía Nam!', 3.2);
        }
        continue;
      }
    }

    // --- B. ALL 3 INTERNAL CONCRETE/STONE RETAINING WALLS (T1<->T2, T2<->T3, T3<->T4) ---
    // Walking / ground mounts CANNOT clip through vertical terrace retaining walls;
    // MUST climb via the central stone staircase (or fly over with Khinh Công / Flying Mount when authorized)!
    if (nowInside && wasInside) {
      const isPlayerFlying = Boolean(P.khinhCongActive || (P.activeMountId && P.ridingMount && G?._isFlyingMount));
      const checkInternalDivider = (wallY, stepH, upperTierNum, requiresRoleAuth) => {
        const wallBottom = wallY + stepH;
        const onStairs = Math.abs(P.x - b.cx) <= SECT_STAIRS_HALF_WIDTH;

        // Crossing across the solid retaining wall band [wallY .. wallBottom]
        const wasBelow = prevY >= wallBottom;
        const wasAbove = prevY < wallY;
        const nowInsideWallBand = P.y >= wallY && P.y < wallBottom;
        const crossedUp = prevY >= wallY && P.y < wallY;
        const crossedDown = prevY < wallBottom && P.y >= wallBottom;
        const enteredWallSideways = !onStairs && (nowInsideWallBand || (wasBelow && P.y < wallBottom) || (wasAbove && P.y >= wallY));

        if (!enteredWallSideways && !crossedUp && !crossedDown) return false;

        if (!onStairs) {
          if (isPlayerFlying) {
            // Flying mounts / Khinh Công can soar over internal retaining walls IF role/siege permits upper tier!
            if (requiresRoleAuth && (crossedUp || (wasBelow && P.y < wallBottom))) {
              const acc = canUserAccessSectTier(sect, selfId, upperTierNum);
              if (!acc.allowed) {
                P.y = wallBottom + 8;
                blocked = true;
                if (now - _lastBarrierToastAt > 2400) {
                  _lastBarrierToastAt = now;
                  audio.playUI?.();
                  G.say?.(acc.reason, 4.0);
                }
                return true;
              }
            }
            return false;
          }
          // Solid vertical concrete/stone retaining wall blocks ground walking 100%!
          P.y = wasAbove ? (wallY - 6) : (wallBottom + 6);
          blocked = true;
          if (now - _lastBarrierToastAt > 2200) {
            _lastBarrierToastAt = now;
            G.say?.('🧱 Vách nền nâng tầng cao — hãy đi qua Cầu Thang Đá trung tâm hoặc dùng Khinh Công để lên tầng!', 2.8);
          }
          return true;
        }

        if (requiresRoleAuth && (crossedUp || (wasBelow && P.y < wallY + stepH * 0.4))) {
          const acc = canUserAccessSectTier(sect, selfId, upperTierNum);
          if (!acc.allowed) {
            P.y = wallBottom + 10;
            blocked = true;
            if (Array.isArray(G.FX)) {
              G.FX.push({ k: 'r', x: P.x, y: wallY, r: 46, c: '#fbbf24', life: 0.4, m: 0.4 });
            }
            if (now - _lastBarrierToastAt > 2400) {
              _lastBarrierToastAt = now;
              audio.playUI?.();
              G.say?.(acc.reason, 4.0);
            }
            return true;
          }
        }
        return false;
      };

      // Check T1->T2 (+64px retaining wall), T2->T3 (+72px), and T3->T4 (+88px)
      if (!checkInternalDivider(z.yWall12, SECT_TIER_ELEVATIONS[2].stepHeight, 2, false)) {
        if (!checkInternalDivider(z.yWall23, SECT_TIER_ELEVATIONS[3].stepHeight, 3, true)) {
          checkInternalDivider(z.yWall34, SECT_TIER_ELEVATIONS[4].stepHeight, 4, true);
        }
      }
    }
  }

  // Update real-time Player 2.5D Elevation & Stair Climbing Visual Lift!
  const elev = getSectElevationAt(P.x, P.y);
  P.zElevation = elev.elevation;
  P.zHeightPx = elev.heightPx;
  P.zVisualLiftPx = elev.visualLiftPx;
  P.onSectStairs = elev.onStairs;

  return blocked;
}

// ============================================================================
// 3. ANTI-VANISH PERSISTENCE, HYDRATION & SERVER SYNC (2-Layer Protection!)
// ============================================================================

/**
 * Hydrate player's saved open-world 4-Tier Sect snapshot immediately upon login/F5/reload
 * so the compound never vanishes while waiting for network or before Migration 008 SQL runs.
 */
export function hydratePlayerSectFromSave(G) {
  if (!G || !G.P || !G.P.sect) return null;
  const selfId = getSelfPlayerId(G);
  const snap = G.P.sect.territorySnapshot;
  if (snap && snap.id && !_confirmedDestroyedIds.has(String(snap.id))) {
    const existing = _sectsById.get(String(snap.id));
    if (!existing) {
      const norm = normalizeSectRow({
        ...snap,
        leader_user_id: snap.leader_user_id || selfId,
      });
      if (norm) {
        _sectsById.set(norm.id, norm);
        return norm;
      }
    }
    return existing || null;
  }
  return null;
}

function isWithinCreationGrace(sectId, nowMs = Date.now()) {
  if (!sectId) return false;
  const g = _recentClaimGuard.get(String(sectId));
  if (!g) return false;
  if (nowMs - g.createdAtMs < SECT_CREATION_GRACE_MS) return true;
  _recentClaimGuard.delete(String(sectId));
  return false;
}

export function syncLocalPlayerSectOwnership(G, opts = {}) {
  if (!G || !G.P) return;
  const selfId = getSelfPlayerId(G);
  if (!selfId) return;

  // Ensure any saved snapshot is hydrated before checking
  if (G.P.sect?.territorySnapshot && !_sectsById.has(String(G.P.sect.territorySnapshot.id)) && !opts.confirmedByServer) {
    hydratePlayerSectFromSave(G);
  }

  const owned = findUserOpenWorldSect(selfId);

  if (owned) {
    const myRole = getMemberRole(owned, selfId);
    const prevSectId = G.P.sect ? String(G.P.sect.territoryId || G.P.sect.id || '') : '';
    const switchedToDifferentSect = Boolean(G.P.sect && prevSectId && prevSectId !== String(owned.id));
    if (switchedToDifferentSect) {
      // Occupied/joined a brand-new Sect -> NEVER carry over old Sect's disciples!
      purgeAllSectDisciplesOnSectLost(G, 'sect_changed');
    }
    if (!G.P.sect || !G.P.sect.founded || String(G.P.sect.territoryId) !== owned.id) {
      G.P.sect = {
        ...(G.P.sect || {}),
        id: owned.id,
        founded: true,
        territoryId: owned.id,
        name: owned.sect_name,
        role: myRole,
        slogan: G.P.sect?.slogan || 'Khai Sơn Lập Phái · Tứ Tầng Tiên Sơn',
        level: owned.level,
        treasury: G.P.sect?.treasury || 200,
        disciples: switchedToDifferentSect ? [] : (Array.isArray(G.P.sect?.disciples) ? G.P.sect.disciples : []),
        applicants: switchedToDifferentSect ? [] : (Array.isArray(G.P.sect?.applicants) ? G.P.sect.applicants : []),
        lastRecruitTs: G.P.sect?.lastRecruitTs || Date.now(),
        lastTickTs: Date.now(),
        territorySnapshot: { ...owned },
      };
      ensureSectIdentityAndDisciples(G.P);
    } else {
      G.P.sect.id = owned.id;
      G.P.sect.name = owned.sect_name;
      G.P.sect.level = owned.level;
      G.P.sect.role = myRole;
      G.P.sect.territorySnapshot = { ...owned };
      ensureSectIdentityAndDisciples(G.P);
    }
    return;
  }

  // ANTI-VANISH LAYER 1 & 2:
  // NEVER wipe G.P.sect on empty/stale poll or within 22s creation grace!
  // ONLY wipe when explicitly confirmed by Server (`confirmedByServer === true`)
  // OR when the sect still exists in `_sectsById` under a DIFFERENT leader (confirmed occupied!).
  if (G.P.sect && G.P.sect.territoryId) {
    const tid = String(G.P.sect.territoryId);
    const sameSectNowOtherOwner = _sectsById.has(tid) && !isSectMember(_sectsById.get(tid), selfId);
    const confirmedGone = Boolean(opts.confirmedByServer || _confirmedDestroyedIds.has(tid) || sameSectNowOtherOwner);

    if (!confirmedGone) {
      return; // PROTECTED! Empty/stale polls NEVER wipe player's sect!
    }
    _recentClaimGuard.delete(tid);

    const lostName = G.P.sect.name || 'Sơn Môn';
    purgeAllSectDisciplesOnSectLost(G, sameSectNowOtherOwner ? 'sect_occupied_by_enemy' : 'sect_destroyed');
    if (!opts.silent) {
      if (typeof document !== 'undefined') {
        showToast(`🔥 Sơn Môn [${lostName}] đã bị chiếm đóng hoặc phá hủy! Toàn bộ đệ tử môn phái cũ đã rời đi.`, 'error', 6500);
      }
      G.say?.(`🔥 Sơn Môn [${lostName}] đã sụp đổ — toàn bộ quyền Sơn Môn & đệ tử cũ đã được thanh lý sạch!`, 6.5);
    }
    G.saveNowMilestone?.('sect_lost') || G.autoSave?.('sect_lost');
  }
}

export async function dissolveLocalOpenWorldSect(G) {
  if (!G || !G.P) return false;
  const selfId = getSelfPlayerId(G);
  const owned = findUserOpenWorldSect(selfId);
  if (!owned) return false;
  _confirmedDestroyedIds.add(owned.id);
  _recentClaimGuard.delete(owned.id);
  _sectsById.delete(owned.id);
  broadcastGameEvent('sect_state_sync', { eventType: 'DELETE', action: 'dissolve', destroyed_sect_id: owned.id, destroyed_sect_name: owned.sect_name });
  return true;
}

export async function refreshOpenWorldSects(G, force = false) {
  if (!_transport || typeof _transport.fetchAllSects !== 'function') return getAllOpenWorldSects();
  if (typeof _transport.isSchemaReady === 'function' && !_transport.isSchemaReady()) {
    // Migration 008 SQL not yet live on DB -> NEVER wipe locally persisted/hydrated sects!
    if (G) hydratePlayerSectFromSave(G);
    return getAllOpenWorldSects();
  }
  const now = Date.now();
  if (!force && (_fetchInFlight || now < _migration006BackoffUntil || now - _lastFetchAt < 25000)) return getAllOpenWorldSects();
  _fetchInFlight = true;
  try {
    const rows = await _transport.fetchAllSects();
    if (!Array.isArray(rows)) {
      // Null / non-array (schema not ready or transient response) -> NEVER clear cache!
      return getAllOpenWorldSects();
    }

    const incomingIds = new Set();
    for (const r of rows) {
      const norm = normalizeSectRow(r);
      if (norm && !_confirmedDestroyedIds.has(norm.id)) {
        incomingIds.add(norm.id);
        _sectsById.set(norm.id, norm);
      }
    }

    // Prune stale remote sects ONLY if NOT protected by 22s creation grace & NOT localPersisted
    const selfId = G ? getSelfPlayerId(G) : '';
    const myTid = G?.P?.sect?.territoryId ? String(G.P.sect.territoryId) : '';
    let mySectMissingFromPoll = false;

    for (const [id, existing] of [..._sectsById.entries()]) {
      if (incomingIds.has(id)) continue;
      if (existing.localPersisted) continue;
      if (isWithinCreationGrace(id, now)) continue;
      if (myTid && id === myTid) {
        // Do NOT delete player's own sect blindly from a single poll -> verify explicitly via RPC!
        mySectMissingFromPoll = true;
        continue;
      }
      _sectsById.delete(id);
    }

    _migration006BackoffUntil = 0;

    // Explicit Server Confirmation via rpc_sect_get_my_status before EVER clearing player's own sect!
    if (mySectMissingFromPoll && G && selfId && typeof _transport.getMySectStatus === 'function') {
      try {
        const statusRes = await _transport.getMySectStatus();
        if (statusRes && statusRes.ok) {
          if (statusRes.has_sect && statusRes.sect) {
            const norm = normalizeSectRow(statusRes.sect);
            if (norm) _sectsById.set(norm.id, norm);
          } else if (statusRes.has_sect === false) {
            _sectsById.delete(myTid);
            _confirmedDestroyedIds.add(myTid);
            syncLocalPlayerSectOwnership(G, { confirmedByServer: true });
            return getAllOpenWorldSects();
          }
        }
      } catch { /* network error -> keep sect intact! */ }
    }

    if (G) syncLocalPlayerSectOwnership(G, { confirmedByServer: false });
  } catch (err) {
    if (err && err.status === 404) {
      _migration006BackoffUntil = Date.now() + 5 * 60 * 1000;
    }
    // Network / server error -> NEVER wipe existing sects!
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
    if (delId) {
      _confirmedDestroyedIds.add(delId);
      _recentClaimGuard.delete(delId);
      const removed = _sectsById.get(delId);
      _sectsById.delete(delId);
      if (_decisionModalOpenForId === delId) {
        _decisionModalOpenForId = null;
        closeAllPages(G);
      }
      if (G) {
        syncLocalPlayerSectOwnership(G, { confirmedByServer: true });
        if (removed) {
          G.say?.(`🔥 Sơn Môn [${removed.sect_name}] đã bị phá hủy hoàn toàn — mảnh đất trở về vô chủ!`, 5);
        }
      }
      return true;
    }
    return false;
  }

  if (rec && rec.id) {
    const norm = normalizeSectRow(rec);
    if (norm) {
      _confirmedDestroyedIds.delete(norm.id);
      _sectsById.set(norm.id, norm);
      if (G) {
        const selfId = getSelfPlayerId(G);
        const lostLeadership = G.P?.sect?.territoryId === norm.id && !isSectMember(norm, selfId);
        syncLocalPlayerSectOwnership(G, { confirmedByServer: lostLeadership });
      }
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
// 4. CLAIM LAND (Server-First + 22s Grace Guard + Immediate Cloud Milestone Save)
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
    return { ok: false, code: 'INSUFFICIENT_GOLD', error: `Cần ${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} Linh Thạch để khai sơn dựng Sơn Môn 4 tầng!` };
  }

  const reg = getRegionAt(P.x, P.y);
  const zoneId = String(reg ? reg.id : 0);
  const schemaReady = typeof _transport?.isSchemaReady === 'function' ? _transport.isSchemaReady() : !!(_transport && _transport.claimLand);

  let serverRes = null;
  if (_transport && typeof _transport.claimLand === 'function' && schemaReady) {
    try {
      serverRes = await _transport.claimLand({
        sectName: cleanName,
        zoneId,
        centerX: Math.round(P.x),
        centerY: Math.round(P.y),
        radius,
        founderClassId: G.sp?.id || 'thanhvankiem',
      });
    } catch (err) {
      if (err?.status !== 404) {
        return { ok: false, error: `Lỗi máy chủ khi cắm cờ: ${err?.message || err}` };
      }
    }
    // STRICT SERVER-FIRST: When Migration 008 schema IS live, NEVER fake a local sect if RPC failed!
    if (serverRes && serverRes.ok === false) {
      return serverRes;
    }
    if (!serverRes || !serverRes.ok || !serverRes.sect) {
      return { ok: false, code: 'SERVER_REJECTED', error: 'Máy chủ chưa xác nhận khởi tạo Sơn Môn. Vui lòng thử lại!' };
    }
  }

  let newSect = null;
  if (serverRes && serverRes.ok && serverRes.sect) {
    newSect = normalizeSectRow(serverRes.sect);
    if (Number.isFinite(Number(serverRes.save_revision))) {
      syncKnownServerRevision(serverRes.save_revision);
    }
    if (Number.isFinite(Number(serverRes.gold_left))) P.gold = Number(serverRes.gold_left);
    else P.gold -= SECT_CLAIM_GOLD_COST;
    consumeClaimFlagLocally(P);
  } else {
    // Cloud-Save persisted fallback (survives 35s+ AND F5 reload via game_saves.P.sect.territorySnapshot!)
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
      compound_w: radius * 2,
      compound_h: radius * 2,
      gate_angle: Math.PI / 2,
      level: 1,
      wall_level: 1,
      gate_hp: 5000,
      gate_max_hp: 5000,
      buildings: {
        main_hall: 1,
        disciple_dorm: 1,
        elder_pavilion: 1,
        library_pavilion: 1,
        alchemy_pavilion: 0,
        forge_pavilion: 0,
        treasury_vault: 0,
        watchtower: 1,
        spirit_array: 0,
      },
      member_ids: [selfId],
      member_roles: { [selfId]: 'leader' },
      assembly_open: false,
      status: 'active',
      founder_class_id: G.sp?.id || 'thanhvankiem',
      facilities: Object.fromEntries(SECT_FACILITIES.map((f) => [f.key, { level: 1, last_harvest_at: new Date().toISOString() }])),
      npc_disciples: createStarterSectDisciples(Date.now() % 30),
      sect_warehouse: {},
      last_harvest_at: new Date().toISOString(),
      shield_until: new Date(getSyncedWorldNowMs() + SECT_SHIELD_MS).toISOString(),
      siege_vulnerable: false,
      localPersisted: true,
    });
  }

  if (newSect) {
    _confirmedDestroyedIds.delete(newSect.id);
    _recentClaimGuard.set(newSect.id, { createdAtMs: Date.now(), userId: selfId });
    _sectsById.set(newSect.id, newSect);
    syncLocalPlayerSectOwnership(G, { silent: true });
    G.sectClaimPreview = null;
    broadcastGameEvent('sect_state_sync', { eventType: 'INSERT', sect: newSect });
    audio.playLevelUp?.();
    // CRITICAL ANTI-VANISH FIX: Immediately persist P.sect + territorySnapshot to Cloud DB via Beat 2 milestone save!
    if (typeof G.saveNowMilestone === 'function') {
      await G.saveNowMilestone('sect_claimed').catch(() => {});
    } else {
      G.autoSave?.('sect_claimed');
    }
    G.say?.(`🚩 Khai Sơn Lập Phái [${newSect.sect_name}] 4 Tầng thành công! Khiên Bảo Hộ 15 phút đã kích hoạt.`, 5);
    return { ok: true, sect: newSect };
  }
  return { ok: false, error: 'Không thể khởi tạo địa phận Sơn Môn.' };
}

export async function assignSectMemberRole(G, sectId, targetUserId, role) {
  const sect = getOpenWorldSectById(sectId);
  if (!G || !G.P || !sect) return { ok: false, error: 'Không tìm thấy Sơn Môn.' };
  const selfId = getSelfPlayerId(G);
  if (getMemberRole(sect, selfId) !== 'leader') {
    return { ok: false, code: 'FORBIDDEN', error: 'Chỉ Chưởng Môn / Tông Chủ mới có quyền phong chức!' };
  }
  if (!['elder', 'inner_disciple', 'outer_disciple'].includes(role)) {
    return { ok: false, code: 'INVALID_ROLE', error: 'Chức vụ không hợp lệ.' };
  }
  if (normUid(targetUserId) === normUid(sect.leader_user_id)) {
    return { ok: false, code: 'CANNOT_DEMOTE_LEADER', error: 'Không thể tự giáng chức Chưởng Môn.' };
  }

  let serverRes = null;
  if (_transport && typeof _transport.assignRole === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
    try {
      serverRes = await _transport.assignRole({ sectId: sect.id, targetUserId, role });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi phong chức: ${err?.message || err}` };
    }
    if (serverRes && serverRes.ok === false) return serverRes;
  }

  const updated = (serverRes && serverRes.sect)
    ? normalizeSectRow(serverRes.sect)
    : normalizeSectRow({
        ...sect,
        member_ids: isSectMember(sect, targetUserId) ? sect.member_ids : [...sect.member_ids, String(targetUserId)],
        member_roles: { ...(sect.member_roles || {}), [String(targetUserId)]: role },
        updated_at: new Date().toISOString(),
      });
  _sectsById.set(updated.id, updated);
  syncLocalPlayerSectOwnership(G, { silent: true });
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
  G.saveNowMilestone?.('sect_role_updated') || G.autoSave?.('sect_role_updated');
  return { ok: true, sect: updated };
}

export async function toggleSectAssembly(G, sectId, open) {
  const sect = getOpenWorldSectById(sectId);
  if (!G || !G.P || !sect) return { ok: false, error: 'Không tìm thấy Sơn Môn.' };
  const selfId = getSelfPlayerId(G);
  if (getMemberRole(sect, selfId) !== 'leader') {
    return { ok: false, code: 'FORBIDDEN', error: 'Chỉ Tông Chủ mới có quyền mở/đóng Lệnh Triệu Tập Nghị Sự!' };
  }

  let serverRes = null;
  if (_transport && typeof _transport.setAssembly === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
    try {
      serverRes = await _transport.setAssembly({ sectId: sect.id, open: !!open });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi cập nhật Nghị Sự: ${err?.message || err}` };
    }
    if (serverRes && serverRes.ok === false) return serverRes;
  }

  const updated = (serverRes && serverRes.sect)
    ? normalizeSectRow(serverRes.sect)
    : normalizeSectRow({ ...sect, assembly_open: !!open, updated_at: new Date().toISOString() });
  _sectsById.set(updated.id, updated);
  syncLocalPlayerSectOwnership(G, { silent: true });
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
  G.saveNowMilestone?.('sect_assembly') || G.autoSave?.('sect_assembly');
  G.say?.(
    updated.assembly_open
      ? '📣 Đã mở Lệnh Triệu Tập Nghị Sự — Sư Phụ & Đệ Tử được phép tiến lên Trưởng Lão Viện & Đại Điện Chưởng Môn!'
      : '🔒 Đã đóng Lệnh Nghị Sự — Kết giới phân tầng Trưởng Lão Viện & Đại Điện Chưởng Môn đã khôi phục.',
    4.5,
  );
  return { ok: true, sect: updated };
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
            ${check.ok ? '✅ Vị trí hợp lệ — Đủ địa thế dựng Sơn Môn 4 Tầng Hùng Vĩ!' : '🚫 Vị trí chưa hợp lệ'}
          </div>
          <div style="font-size:12.5px;color:#1D1409;margin-top:3px">${escapeHtml(check.reason)}</div>
          <div style="font-size:11.5px;color:#4D391F;margin-top:4px">
            Tọa độ: <b>(${Math.round(P.x)}, ${Math.round(P.y)})</b> · Diện tích 4 tầng: <b>${radius * 2}×${radius * 2}px</b> · Khiên tân thủ: <b>15 phút</b>
          </div>
        </div>
      </div>

      <div class="ui-panel" style="padding:12px">
        <div class="ui-panel-title">🏯 Bố Cục 4 Tầng Phân Bậc & Xác Nhận Khai Sơn</div>
        <label style="display:block;font-size:12px;font-weight:700;color:#3B1E06;margin-bottom:4px">Tên Sơn Môn (2–32 ký tự):</label>
        <input id="owSectNameInput" type="text" maxlength="32" value="${escapeHtml(P.sect?.name || 'Thanh Vân Tiên Môn')}" placeholder="Nhập tên Sơn Môn..." style="width:100%;padding:9px 12px;border-radius:8px;border:1.5px solid #A88032;background:#FFFDF4;color:#1D1409;font-size:13.5px;font-weight:700">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:12.5px;color:#3B1E06">
          <span>Chi phí khai sơn: <b>1× Lá Cờ Chiếm Đất + ${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} Linh Thạch</b></span>
          <span>Hiện có: <b style="color:#875000">${(P.gold || 0).toLocaleString('vi-VN')} LT</b></span>
        </div>
        <div class="mob-hide" style="font-size:11.5px;color:#4D391F;margin-top:6px;line-height:1.5">
          • <b>Tầng 1 (Nam):</b> Cổng Tam Quan <b>Sơn Môn</b> + Tháp Canh + Tường Hộ Sơn Trận bao kín.<br>
          • <b>Tầng 2 (Giữa):</b> <b>Đệ Tử Viện</b> rộng lớn (Đông/Tây Viện + Diễn Võ Trường + Luyện Đan/Luyện Khí/Kho).<br>
          • <b>Tầng 3 (Trên):</b> <b>Trưởng Lão Viện / Sư Phụ Các</b> tách biệt bằng tường & bậc đá + Tàng Kinh Các.<br>
          • <b>Tầng 4 (Đỉnh Bắc):</b> <b>Đại Điện Chưởng Môn</b> + Tẩm Cung + Đài Cắm Cờ Trấn Phái (làn mây trắng phân tầng).
        </div>
      </div>
    </div>
  `;

  openPage(G, {
    id: 'sect_claim_flag_modal',
    icon: '🚩',
    title: 'Cắm Cờ Chiếm Đất — Dựng Sơn Môn 4 Tầng Lộ Thiên',
    mobileTitle: 'Cắm Cờ Sơn Môn',
    subtitle: 'Xem trước khung 4 tầng trên Đại Lục trước khi khai sơn',
    theme: 'parchment',
    bodyHtml,
    footerLeftHtml: `<button type="button" id="owSectPreviewMoveBtn" class="ui-btn ui-btn-sec">👁️ Tạm ẩn để đi chọn chỗ</button>`,
    footerRightHtml: `
      <button type="button" id="owSectClaimSubmitBtn" class="ui-btn ui-btn-gold" ${check.ok ? '' : 'disabled'}>🚩 Cắm Cờ Lập Phái (${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} LT)</button>
      <button type="button" id="owSectClaimCancelBtn" class="ui-btn ui-btn-sec">Hủy</button>
    `,
    mobileFooterHtml: `
      <button type="button" id="owSectPreviewMoveBtn" class="ui-btn ui-btn-sec">👁️ Chọn chỗ</button>
      <button type="button" id="owSectClaimSubmitBtn" class="ui-btn ui-btn-gold" ${check.ok ? '' : 'disabled'}>🚩 Cắm Cờ (${SECT_CLAIM_GOLD_COST.toLocaleString('vi-VN')} LT)</button>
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
          G.say?.('🚩 Đang hiện khung xem trước Sơn Môn 4 Tầng (Xanh = Hợp lệ, Đỏ = Vướng). Dùng lại Lá Cờ trong Túi để cắm!', 4.2);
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
          submitBtn.textContent = '⏳ Đang dựng 4 tầng...';
          const res = await executeSectClaimLand(G, nm, radius);
          if (res.ok) {
            showToast(`🚩 Đã dựng Sơn Môn 4 Tầng [${res.sect.sect_name}] ngay trên Đại Lục!`, 'success', 4500);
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
// 5. TERRITORY UPGRADES, ROLE APPOINTMENT & ASSEMBLY CONTROL MODAL
// ============================================================================
export const SECT_UPGRADE_CATALOG = [
  { key: 'wall', icon: '🧱', name: 'Nâng Cấp Tường Rào & Cổng Sơn Môn', maxLv: 5, costFn: (s) => s.wall_level * 900, curLvFn: (s) => s.wall_level, desc: 'Tăng +3.500 HP tối đa Cổng Sơn Môn & gia cố Hộ Sơn Trận 4 mặt.' },
  { key: 'gate_repair', icon: '🛠️', name: 'Sửa Chữa Cổng Sơn Môn (100% HP)', maxLv: 99, costFn: (s) => Math.max(250, Math.ceil((s.gate_max_hp - s.gate_hp) * 0.12)), curLvFn: (s) => (s.gate_hp >= s.gate_max_hp ? 99 : 0), desc: 'Khôi phục nguyên vẹn độ bền Cổng Tam Quan sau công thành.' },
  { key: 'sect_level', icon: '🏯', name: 'Mở Rộng Quy Mô 4 Tầng Sơn Môn', maxLv: 5, costFn: (s) => s.level * 1500, curLvFn: (s) => s.level, desc: 'Mở rộng diện tích 4 tầng (+50px mỗi phía) & tăng sự hoành tráng Đại Điện.' },
  { key: 'main_hall', icon: '🏛️', name: 'Đại Điện Chưởng Môn (Tầng 4)', maxLv: 3, costFn: (s) => ((s.buildings?.main_hall || 0) + 1) * 750, curLvFn: (s) => s.buildings?.main_hall || 0, desc: 'Tôn tạo Đại Điện Chưởng Môn mái vàng kim tại đỉnh Tầng 4.' },
  { key: 'alchemy_pavilion', icon: '⚗️', name: 'Luyện Đan Phòng (Đệ Tử Viện)', maxLv: 3, costFn: (s) => ((s.buildings?.alchemy_pavilion || 0) + 1) * 750, curLvFn: (s) => s.buildings?.alchemy_pavilion || 0, desc: 'Xây đình Luyện Đan trong Khu Công Năng Chung Tầng 2.' },
  { key: 'forge_pavilion', icon: '⚒️', name: 'Luyện Khí Các (Đệ Tử Viện)', maxLv: 3, costFn: (s) => ((s.buildings?.forge_pavilion || 0) + 1) * 750, curLvFn: (s) => s.buildings?.forge_pavilion || 0, desc: 'Xây Luyện Khí Các trong Tầng 2 hỗ trợ rèn trang bị cho Đệ Tử.' },
  { key: 'watchtower', icon: '🗼', name: 'Tháp Canh Hộ Sơn (Tầng 1)', maxLv: 3, costFn: (s) => ((s.buildings?.watchtower || 0) + 1) * 750, curLvFn: (s) => s.buildings?.watchtower || 0, desc: 'Dựng tháp canh 2 bên Cổng Sơn Môn cảnh báo kẻ địch công thành.' },
  { key: 'treasury_vault', icon: '💰', name: 'Kho Vật Tư Tông Môn (Tầng 2)', maxLv: 3, costFn: (s) => ((s.buildings?.treasury_vault || 0) + 1) * 750, curLvFn: (s) => s.buildings?.treasury_vault || 0, desc: 'Mở rộng kho báu & nguồn lợi Linh Thạch của Tông Môn.' },
  { key: 'spirit_array', icon: '✨', name: 'Tụ Linh Đại Trận (Trưởng Lão Viện)', maxLv: 3, costFn: (s) => ((s.buildings?.spirit_array || 0) + 1) * 750, curLvFn: (s) => s.buildings?.spirit_array || 0, desc: 'Tăng tốc hồi phục & tu luyện tại Tầng 3 Trưởng Lão Viện.' },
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
  if (_transport && typeof _transport.upgradeTerritory === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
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
    updated = normalizeSectRow({ ...sect, buildings: { ...(sect.buildings || {}) } });
    if (upgradeType === 'wall') {
      updated.wall_level += 1;
      updated.gate_max_hp = 5000 + (updated.wall_level - 1) * 3500;
      updated.gate_hp = Math.min(updated.gate_max_hp, updated.gate_hp + 3500);
    } else if (upgradeType === 'gate_repair') {
      updated.gate_hp = updated.gate_max_hp;
    } else if (upgradeType === 'sect_level') {
      updated.level += 1;
      updated.radius = Math.min(1650, updated.radius + 50);
      updated.compound_w = updated.radius * 2;
      updated.compound_h = updated.radius * 2;
    } else {
      updated.buildings[upgradeType] = (updated.buildings[upgradeType] || 0) + 1;
    }
    updated.updated_at = new Date().toISOString();
  }

  if (updated) {
    _recentClaimGuard.delete(updated.id);
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
    audio.playLevelUp?.();
    G.saveNowMilestone?.('sect_upgrade') || G.autoSave?.('sect_upgrade');
    return { ok: true, sect: updated, cost };
  }
  return { ok: false, error: 'Nâng cấp thất bại.' };
}

export async function recruitOrPromoteSectDisciple(G, sectId, action, payload = {}) {
  const P = G && G.P;
  const sect = getOpenWorldSectById(sectId);
  if (!P || !sect) return { ok: false, error: 'Không tìm thấy địa phận Sơn Môn.' };
  const selfId = getSelfPlayerId(G);
  if (getMemberRole(sect, selfId) !== 'leader') {
    return { ok: false, code: 'FORBIDDEN', error: 'Chỉ Tông Chủ mới được chiêu mộ hoặc bổ nhiệm chức vụ!' };
  }

  let serverRes = null;
  if (_transport && typeof _transport.recruitOrPromoteDisciple === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
    try {
      serverRes = await _transport.recruitOrPromoteDisciple({ sectId: sect.id, action, payload });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi máy chủ: ${err?.message || err}` };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  let updated = null;
  if (serverRes && serverRes.ok && serverRes.sect) {
    updated = normalizeSectRow(serverRes.sect);
    if (Number.isFinite(Number(serverRes.gold_left))) P.gold = Number(serverRes.gold_left);
  } else {
    const list = (sect.npc_disciples || []).map((d) => ({ ...d }));
    if (action === 'recruit') {
      const maxD = 8 + (sect.level || 1) * 4;
      if (list.length >= maxD) return { ok: false, code: 'MAX_DISCIPLES', error: `Đã đạt giới hạn ${maxD} đệ tử.` };
      if ((P.gold || 0) < 150) return { ok: false, code: 'INSUFFICIENT_GOLD', error: 'Cần 150 Linh Thạch để chiêu mộ đệ tử mới!' };
      P.gold -= 150;
      const tpl = payload.templateId
        ? { id: payload.templateId, name: payload.name, specialty: payload.specialty, defaultZone: payload.assignedZone, baseLv: payload.level || 10 }
        : pickUnusedDiscipleTemplate(list, payload.preferredSpecialty || null);
      list.push({
        id: payload.id || `sd_${Date.now().toString(36)}_${list.length + 1}`,
        templateId: tpl.id,
        name: tpl.name,
        rank: 'outer',
        officeRole: null,
        specialty: tpl.specialty,
        level: tpl.baseLv || 10,
        loyalty: 68,
        contribution: 60,
        assignedZone: payload.assignedZone || tpl.defaultZone || 'herb_garden',
      });
    } else if (action === 'promote_rank') {
      const d = list.find((x) => x.id === payload.discipleId);
      if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
      if (payload.targetRank === 'core' && ((d.level || 1) < 15 || (d.loyalty || 0) < 70)) {
        return { ok: false, error: 'Phong Nòng Cốt cần Lv ≥ 15 và Trung Thành ≥ 70!' };
      }
      d.rank = payload.targetRank;
    } else if (action === 'assign_office') {
      const d = list.find((x) => x.id === payload.discipleId);
      if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
      const role = payload.officeRole || null;
      if (role) {
        const spec = SECT_OFFICE_BY_ID[role];
        const cnt = list.filter((x) => x.id !== d.id && x.officeRole === role).length;
        if (spec && cnt >= spec.maxSlots) {
          return { ok: false, code: 'OFFICE_FULL', error: `${spec.name} đã đủ ${cnt}/${spec.maxSlots} suất!` };
        }
        d.officeRole = role;
        d.rank = role === 'instructor' ? 'instructor' : 'elder';
        if (spec?.facilityKey) d.assignedZone = spec.facilityKey;
      } else {
        d.officeRole = null;
      }
    } else if (action === 'assign_zone') {
      const d = list.find((x) => x.id === payload.discipleId);
      if (!d) return { ok: false, error: 'Không tìm thấy đệ tử.' };
      d.assignedZone = payload.assignedZone;
    }
    updated = normalizeSectRow({ ...sect, npc_disciples: list, updated_at: new Date().toISOString() });
  }

  if (updated) {
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
    G.saveNowMilestone?.('sect_upgrade') || G.autoSave?.('sect_upgrade');
    return { ok: true, sect: updated };
  }
  return { ok: false, error: 'Thao tác thất bại.' };
}

export async function upgradeOrHarvestSectFacility(G, sectId, facilityKey, mode = 'harvest') {
  const P = G && G.P;
  const sect = getOpenWorldSectById(sectId);
  if (!P || !sect) return { ok: false, error: 'Không tìm thấy Sơn Môn.' };
  const selfId = getSelfPlayerId(G);
  if (!isSectMember(sect, selfId)) return { ok: false, code: 'FORBIDDEN', error: 'Chỉ thành viên Sơn Môn mới được thao tác.' };
  const fDef = SECT_FACILITY_BY_KEY[facilityKey];
  if (!fDef) return { ok: false, error: 'Khu công năng không hợp lệ.' };

  let serverRes = null;
  if (_transport && typeof _transport.upgradeOrHarvestFacility === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
    try {
      serverRes = await _transport.upgradeOrHarvestFacility({ sectId: sect.id, facilityKey, mode });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: `Lỗi máy chủ: ${err?.message || err}` };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  if (serverRes && serverRes.ok && serverRes.sect) {
    const updated = normalizeSectRow(serverRes.sect);
    if (Number.isFinite(Number(serverRes.gold_left))) P.gold = Number(serverRes.gold_left);
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
    return { ...serverRes, sect: updated };
  }

  const nowMs = getSyncedWorldNowMs();
  const facs = { ...(sect.facilities || {}) };
  const cur = { level: 1, last_harvest_at: sect.last_harvest_at, ...(facs[facilityKey] || {}) };
  if (mode === 'upgrade') {
    if (cur.level >= fDef.maxLv) return { ok: false, error: 'Khu công năng đã đạt cấp tối đa (5/5)!' };
    const cost = cur.level * 550;
    if ((P.gold || 0) < cost) return { ok: false, error: `Cần ${cost.toLocaleString('vi-VN')} Linh Thạch để nâng cấp!` };
    P.gold -= cost;
    cur.level += 1;
    facs[facilityKey] = cur;
    const updated = normalizeSectRow({ ...sect, facilities: facs, updated_at: new Date(nowMs).toISOString() });
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    return { ok: true, mode: 'upgrade', facility_key: facilityKey, new_level: cur.level, gold_spent: cost, sect: updated };
  }

  const prev = computeFacilityProduction(sect, facilityKey, nowMs);
  if (prev.amount <= 0) return { ok: false, code: 'COOLDOWN', error: 'Vui lòng chờ thêm ít nhất 1 phút trước khi thu hoạch!' };
  const wh = { ...(sect.sect_warehouse || {}) };
  wh[fDef.resourceKey] = (wh[fDef.resourceKey] || 0) + prev.amount;
  if (fDef.resourceKey === 'gold') P.gold = (P.gold || 0) + prev.amount;
  else if (fDef.resourceKey === 'tu_vi') G.gainXP?.(prev.amount);
  cur.last_harvest_at = new Date(nowMs).toISOString();
  facs[facilityKey] = cur;
  const updated = normalizeSectRow({ ...sect, facilities: facs, sect_warehouse: wh, last_harvest_at: cur.last_harvest_at, updated_at: cur.last_harvest_at });
  _sectsById.set(updated.id, updated);
  syncLocalPlayerSectOwnership(G, { silent: true });
  return {
    ok: true,
    mode: 'harvest',
    facility_key: facilityKey,
    resource_key: fDef.resourceKey,
    harvested_amount: prev.amount,
    specialty_bonus_applied: prev.specialtyMatched,
    multiplier: prev.mult,
    sect: updated,
  };
}

export function openSectTerritoryBuildModal(G, sectOrId, initialTab = 'facilities') {
  const sectId = typeof sectOrId === 'string' ? sectOrId : sectOrId?.id;
  if (!G || !G.P || !sectId) return;

  let activeTab = initialTab;
  let selFacKey = 'herb_garden';
  let selDiscId = null;

  const render = () => {
    const sect = getOpenWorldSectById(sectId);
    if (!sect) { closeAllPages(G); return; }
    const P = G.P;
    const isMob = isMobilePopupViewport();
    const selfId = getSelfPlayerId(G);
    const isLeader = getMemberRole(sect, selfId) === 'leader';
    const founderFac = resolveFounderFaction(sect.founder_class_id);
    const alarm = getSectAlarmState(sect.id);
    const disciples = sect.npc_disciples || [];
    if (!selDiscId || !disciples.some((d) => d.id === selDiscId)) {
      selDiscId = disciples[0]?.id || null;
    }

    const tabs = [
      { id: 'facilities', icon: '🏗️', label: isMob ? 'Công Năng' : 'Công Năng (9)' },
      { id: 'offices',    icon: '👑', label: isMob ? 'Chức Vụ' : '9 Chức Vụ & Đệ Tử' },
      { id: 'upgrades',   icon: '🏯', label: 'Nâng Cấp' },
      { id: 'defense',    icon: '🛡️', label: 'Thủ Thành' },
    ];

    let bodyHtml = '';
    if (activeTab === 'facilities') {
      const selDef = SECT_FACILITY_BY_KEY[selFacKey] || SECT_FACILITIES[0];
      const prod = computeFacilityProduction(sect, selDef.key);
      const upgCost = prod.level * 550;
      const whQty = (sect.sect_warehouse || {})[selDef.resourceKey] || 0;

      const facListHtml = SECT_FACILITIES.map((f) => {
        const pr = computeFacilityProduction(sect, f.key);
        const isSel = f.key === selDef.key;
        return `<button type="button" class="mob-md-row ${isSel ? 'selected' : ''}" data-ow-fac-sel="${f.key}" style="${isMob ? '' : 'margin-bottom:5px;min-height:42px;max-height:none;flex:0 0 auto'}">
          <div class="mob-md-row-main">
            <div class="mob-md-row-title">${f.icon} ${f.shortName} · Lv.${pr.level}/${f.maxLv}</div>
            <div class="mob-md-row-sub">${pr.specialtyMatched ? '★ +50% Đúng Nghề · ' : ''}+${pr.amount} ${f.resourceName}</div>
          </div>
          <span style="font-size:10.5px;font-weight:800;color:${pr.specialtyMatched ? '#146630' : '#875000'};flex-shrink:0">×${pr.mult}</span>
        </button>`;
      }).join('');

      bodyHtml = `
        <div class="${isMob ? 'mob-md-split' : 'ui-cols-2-left'}">
          <section class="ui-panel">
            <div class="ui-panel-title mob-hide">🏗️ 9 Khu Công Năng Sản Xuất (Chuẩn Giờ Server)</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:4px">${facListHtml}</div>
          </section>
          <aside class="ui-panel mob-no-scroll">
            <div class="mob-detail-box">
              <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                <img src="assets/sprites/${selDef.sprite}.png" alt="${selDef.name}" style="width:42px;height:42px;image-rendering:pixelated;border-radius:5px;border:1px solid #A88032;background:#FFFDF4;flex-shrink:0">
                <div style="min-width:0;flex:1">
                  <div style="font-size:13px;font-weight:800;color:#7C1D12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${selDef.name}</div>
                  <div style="font-size:10.5px;color:#4D391F">Tầng ${selDef.tier} · Cấp ${prod.level}/${selDef.maxLv} · Kho: <b>${whQty}</b></div>
                </div>
              </div>
              <div class="mob-detail-kv">
                <div>Sản lượng: <b>+${prod.amount}</b></div>
                <div>Hệ số: <b>×${prod.mult}</b></div>
                <div>Sản phẩm: <b>${selDef.resourceName}</b></div>
                <div>Trưởng Lão: <b style="color:${prod.specialtyMatched ? '#146630' : '#4D391F'}">${prod.specialtyMatched ? '★ +50%' : prod.hasElder ? '+25%' : 'Trống'}</b></div>
              </div>
              <div class="mob-hide" style="font-size:11.5px;color:#4D391F;line-height:1.4">${selDef.desc}</div>
              <div style="margin-top:auto;display:flex;gap:5px;padding-top:5px;border-top:1px solid #C29F52">
                <button type="button" class="ui-btn ui-btn-jade" data-ow-fac-act="harvest:${selDef.key}" style="flex:1;max-width:none">🌾 Thu Hoạch (+${prod.amount})</button>
                <button type="button" class="ui-btn ui-btn-gold" data-ow-fac-act="upgrade:${selDef.key}" ${prod.level >= selDef.maxLv ? 'disabled' : ''} style="flex:1;max-width:none">${prod.level >= selDef.maxLv ? 'Tối đa' : `⬆ Nâng (${upgCost} LT)`}</button>
              </div>
            </div>
          </aside>
        </div>
      `;
    } else if (activeTab === 'offices') {
      const selD = disciples.find((d) => d.id === selDiscId) || disciples[0] || null;
      const listHtml = disciples.map((d) => {
        const off = d.officeRole ? SECT_OFFICE_BY_ID[d.officeRole] : null;
        const sp = SECT_SPECIALTIES[d.specialty] || SECT_SPECIALTIES.herb;
        const matched = !!(off && (d.specialty === off.matchSpecialty || (off.id === 'elder_beast' && (d.specialty === 'beast' || d.specialty === 'fishing'))));
        const isSel = selD && selD.id === d.id;
        return `<button type="button" class="mob-md-row ${isSel ? 'selected' : ''}" data-ow-disc-sel="${d.id}" style="${isMob ? '' : 'margin-bottom:5px;min-height:42px;max-height:none;flex:0 0 auto'}">
          <div class="mob-md-row-main">
            <div class="mob-md-row-title">${escapeHtml(d.name)} · Lv.${d.level || 10}</div>
            <div class="mob-md-row-sub">${off ? `${off.icon} ${off.shortName}${matched ? ' ★+50%' : ''}` : d.rank === 'core' ? '★ Nòng Cốt' : d.rank === 'inner' ? 'Nội Môn' : 'Ngoại Môn'} · ${sp.icon} ${sp.label}</div>
          </div>
          <span style="font-size:10px;font-weight:800;color:${matched ? '#146630' : '#4D391F'};flex-shrink:0">${d.loyalty || 70} TT</span>
        </button>`;
      }).join('');

      const officeOptions = [
        `<option value="">— Không giữ chức vụ —</option>`,
        ...SECT_OFFICE_ROLES.map((o) => {
          const isMatch = selD && (selD.specialty === o.matchSpecialty || (o.id === 'elder_beast' && (selD.specialty === 'beast' || selD.specialty === 'fishing')));
          return `<option value="${o.id}" ${selD?.officeRole === o.id ? 'selected' : ''}>${o.icon} ${o.name}${isMatch ? ' ★ Đúng Sở Trường (+50%)' : ''}</option>`;
        }),
      ].join('');

      const zoneOptions = SECT_FACILITIES.map((f) =>
        `<option value="${f.key}" ${selD?.assignedZone === f.key ? 'selected' : ''}>${f.icon} ${f.name}</option>`
      ).join('');

      const RANK_VI = { outer: 'Ngoại Môn', inner: 'Nội Môn', core: '★ Nòng Cốt', personal: '★ Thân Truyền', elder: 'Trưởng Lão', instructor: 'Giáo Tập' };
      const rightHtml = selD ? (() => {
        const sp = SECT_SPECIALTIES[selD.specialty] || SECT_SPECIALTIES.herb;
        const off = selD.officeRole ? SECT_OFFICE_BY_ID[selD.officeRole] : null;
        const tplNum = String(selD.templateId || '').replace('disciple_tpl_', '#');
        return `<div class="mob-detail-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <b style="font-size:12.5px;color:#3B1E06;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(selD.name)} <span style="font-weight:600;color:#6E5128;font-size:10.5px">${escapeHtml(tplNum)}</span></b>
            <span style="font-size:10.5px;font-weight:800;color:${sp.color};flex-shrink:0">${sp.icon} ${sp.label}</span>
          </div>
          <div class="mob-detail-kv">
            <div>Bậc: <b>${RANK_VI[selD.rank] || selD.rank}</b></div>
            <div>Cấp: <b>Lv.${selD.level || 10}</b></div>
            <div>Trung thành: <b>${selD.loyalty || 70}</b></div>
            <div>Cống hiến: <b>${selD.contribution || 0}</b></div>
          </div>
          <div style="display:flex;align-items:center;gap:5px">
            <span style="font-size:10.5px;font-weight:700;color:#4D391F;white-space:nowrap">Chức vụ:</span>
            <select id="owDiscOfficeSel" class="ui-select" style="flex:1" ${isLeader ? '' : 'disabled'}>${officeOptions}</select>
          </div>
          <div style="display:flex;align-items:center;gap:5px">
            <span style="font-size:10.5px;font-weight:700;color:#4D391F;white-space:nowrap">Khu việc:</span>
            <select id="owDiscZoneSel" class="ui-select" style="flex:1" ${isLeader ? '' : 'disabled'}>${zoneOptions}</select>
          </div>
          ${off ? `<div style="font-size:10.5px;color:#146630;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${off.defenseBuff}</div>` : ''}
          <div style="margin-top:auto;display:flex;gap:4px;padding-top:4px;border-top:1px solid #C29F52">
            ${isLeader && selD.rank === 'outer' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-ow-promote="${selD.id}:inner" style="flex:1">⬆ Nội Môn</button>` : ''}
            ${isLeader && selD.rank !== 'core' && selD.rank !== 'personal' ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade" data-ow-promote="${selD.id}:core" style="flex:1">★ Nòng Cốt</button>` : ''}
            ${isLeader ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="owRecruitNewBtn">+ Chiêu Mộ</button>` : ''}
          </div>
        </div>`;
      })() : `<div style="padding:10px;font-size:11.5px;color:#4D391F">Bấm Chiêu Mộ để mời đệ tử từ kho 300 mẫu!</div>`;

      bodyHtml = `
        <div class="${isMob ? 'mob-md-split' : 'ui-cols-2-left'}">
          <section class="ui-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-shrink:0">
              <span style="font-size:11.5px;font-weight:800;color:#3B1E06">👥 Đệ Tử (${disciples.length}/${8 + sect.level * 4})</span>
              ${isLeader ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" id="owRecruitTopBtn">+ Chiêu Mộ</button>` : ''}
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:4px">${listHtml}</div>
          </section>
          <aside class="ui-panel mob-no-scroll">${rightHtml}</aside>
        </div>
      `;
    } else if (activeTab === 'upgrades') {
      const cards = SECT_UPGRADE_CATALOG.map((u) => {
        const cur = u.curLvFn(sect);
        const isMax = u.key === 'gate_repair' ? (sect.gate_hp >= sect.gate_max_hp) : (cur >= u.maxLv);
        const cost = u.costFn(sect);
        return `
          <div class="ui-city-item" style="border-left:3px solid #A88032">
            <div class="ui-city-info">
              <div class="ui-city-name">${u.icon} ${u.name} ${u.key !== 'gate_repair' ? `(${cur}/${u.maxLv})` : ''}</div>
              <div class="ui-city-sub mob-hide">${u.desc}</div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ${isMax ? 'ui-btn-sec' : 'ui-btn-gold'}" data-ow-upg="${u.key}" ${isMax ? 'disabled' : ''}>
              ${isMax ? (u.key === 'gate_repair' ? 'Đầy' : 'Max') : `${cost.toLocaleString('vi-VN')} LT`}
            </button>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <section class="ui-panel" style="height:100%">
          <div class="ui-panel-title mob-hide">🏗️ Nâng Cấp 4 Tầng &amp; Gia Cố Cổng (Có: ${(P.gold || 0).toLocaleString('vi-VN')} LT)</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:5px">${cards}</div>
        </section>
      `;
    } else {
      const coreCount = disciples.filter((d) => d.rank === 'core' || d.rank === 'personal').length;
      const elderCount = disciples.filter((d) => !!d.officeRole).length;
      bodyHtml = `
        <div class="${isMob ? 'mob-md-split' : 'ui-grid-2-eq'}">
          <section class="ui-panel mob-no-scroll">
            <div class="ui-panel-title">🛡️ Hộ Sơn Trận &amp; Võ Học Phản Công</div>
            <div class="mob-detail-kv">
              <div>Cổng Chính: <b>${sect.gate_hp}/${sect.gate_max_hp}</b></div>
              <div>Class Gốc: <b>${escapeHtml(founderFac.n)}</b></div>
              <div>Chức Vụ: <b>${elderCount} Trưởng Lão</b></div>
              <div>Nòng Cốt: <b>${coreCount} đệ tử</b></div>
            </div>
            <div style="font-size:11px;color:#146630;font-weight:700;background:#E6F5EA;border:1px solid #146630;border-radius:4px;padding:5px 7px">
              🛡️ Hộ Sơn Trận: Chặn 100% đạn tầm xa, AoE &amp; chiêu khóa mục tiêu từ ngoài tường!
            </div>
            <div style="font-size:11px;color:#3B1E06;background:#FFFDF4;border:1px solid #C29F52;border-radius:4px;padding:5px 7px">
              ⚔️ Khi Cổng bị đánh: Toàn bộ đệ tử lao ra dùng kỹ năng bản môn <b>${escapeHtml(founderFac.n)}</b> (dây neo 650px).
            </div>
          </section>
          <aside class="ui-panel mob-no-scroll">
            <div class="ui-panel-title">🫥 Mật Thất Nòng Cốt &amp; Nghị Sự</div>
            <div style="display:flex;flex-direction:column;gap:6px;flex:1">
              <div style="font-size:11px;color:#1D1409;background:#FFFDF4;border:1px solid #C29F52;border-radius:4px;padding:6px 8px">
                Trạng thái Đệ Tử Nòng Cốt khi báo động:
                <b style="color:${alarm.mobilizeCore ? '#A31616' : '#146630'}">${alarm.mobilizeCore ? '⚔️ Tử Chiến Cùng Cổng' : '🫥 Tự Động Ẩn Náu Mật Thất (Miễn ST)'}</b>
              </div>
              ${isLeader ? `<button type="button" id="owMobilizeCoreBtn" class="ui-btn ui-btn-sm ${alarm.mobilizeCore ? 'ui-btn-jade' : 'ui-btn-danger'}" style="max-width:none;width:100%">
                ${alarm.mobilizeCore ? '🫥 Chuyển Nòng Cốt Về Ẩn Náu' : '⚔️ Lệnh Huy Động Nòng Cốt Tử Chiến'}
              </button>` : ''}
              ${isLeader ? `<button type="button" id="owAssemblyToggleBtn" class="ui-btn ui-btn-sm ${sect.assembly_open ? 'ui-btn-danger' : 'ui-btn-gold'}" style="max-width:none;width:100%">
                ${sect.assembly_open ? '🔒 Đóng Lệnh Nghị Sự (Khóa Tầng 3–4)' : '📣 Mở Lệnh Triệu Tập Nghị Sự'}
              </button>` : ''}
            </div>
          </aside>
        </div>
      `;
    }

    openPage(G, {
      id: 'sect_territory_build',
      icon: '🏯',
      title: `Quản Lý Sơn Môn Sống Động — ${escapeHtml(sect.sect_name)}`,
      mobileTitle: 'Sơn Môn 4 Tầng',
      subtitle: `Class Gốc: ${founderFac.n} · Cổng: ${sect.gate_hp}/${sect.gate_max_hp} HP · Đệ tử sống: ${disciples.length}`,
      theme: 'parchment',
      tabs,
      activeTab,
      onTab: (t) => { activeTab = t; render(); },
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('[data-ow-fac-sel]').forEach((b) => {
          b.onclick = () => { audio.playUI(); selFacKey = b.dataset.owFacSel; render(); };
        });
        pageEl.querySelectorAll('[data-ow-fac-act]').forEach((b) => {
          b.onclick = async () => {
            const [mode, fk] = b.dataset.owFacAct.split(':');
            b.disabled = true;
            const res = await upgradeOrHarvestSectFacility(G, sect.id, fk, mode);
            showToast(
              res.ok
                ? (mode === 'upgrade' ? `⬆ Đã nâng cấp lên Lv.${res.new_level}!` : `🌾 Thu hoạch +${res.harvested_amount} ${SECT_FACILITY_BY_KEY[fk]?.resourceName || ''}${res.specialty_bonus_applied ? ' (★ +50% Đúng Nghề!)' : ''}`)
                : `⚠ ${res.error}`,
              res.ok ? 'success' : 'error',
            );
            render();
          };
        });
        pageEl.querySelectorAll('[data-ow-disc-sel]').forEach((b) => {
          b.onclick = () => { audio.playUI(); selDiscId = b.dataset.owDiscSel; render(); };
        });
        const doRecruit = async () => {
          const tpl = pickUnusedDiscipleTemplate(sect.npc_disciples || []);
          const res = await recruitOrPromoteSectDisciple(G, sect.id, 'recruit', {
            templateId: tpl.id,
            name: tpl.name,
            specialty: tpl.specialty,
            assignedZone: tpl.defaultZone,
            level: tpl.baseLv,
          });
          showToast(res.ok ? `🎉 Đã chiêu mộ [${tpl.name}] (${tpl.id}) về Sơn Môn!` : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
          render();
        };
        pageEl.querySelector('#owRecruitTopBtn')?.addEventListener('click', doRecruit);
        pageEl.querySelector('#owRecruitNewBtn')?.addEventListener('click', doRecruit);

        const offSel = pageEl.querySelector('#owDiscOfficeSel');
        if (offSel) {
          offSel.onchange = async () => {
            const res = await recruitOrPromoteSectDisciple(G, sect.id, 'assign_office', { discipleId: selDiscId, officeRole: offSel.value || null });
            showToast(res.ok ? '✅ Đã bổ nhiệm chức vụ thành công!' : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
            render();
          };
        }
        const zoneSel = pageEl.querySelector('#owDiscZoneSel');
        if (zoneSel) {
          zoneSel.onchange = async () => {
            const res = await recruitOrPromoteSectDisciple(G, sect.id, 'assign_zone', { discipleId: selDiscId, assignedZone: zoneSel.value });
            showToast(res.ok ? '✅ Đã điều động khu công năng!' : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
            render();
          };
        }
        pageEl.querySelectorAll('[data-ow-promote]').forEach((b) => {
          b.onclick = async () => {
            const [did, rk] = b.dataset.owPromote.split(':');
            const res = await recruitOrPromoteSectDisciple(G, sect.id, 'promote_rank', { discipleId: did, targetRank: rk });
            showToast(res.ok ? `🌟 Đã thăng bậc đệ tử lên [${rk}]!` : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
            render();
          };
        });
        pageEl.querySelector('#owMobilizeCoreBtn')?.addEventListener('click', () => {
          audio.playUI();
          const curA = getSectAlarmState(sect.id);
          setSectMobilizeCore(sect.id, !curA.mobilizeCore);
          render();
        });
        const asmBtn = pageEl.querySelector('#owAssemblyToggleBtn');
        if (asmBtn) {
          asmBtn.onclick = async () => {
            asmBtn.disabled = true;
            const r = await toggleSectAssembly(G, sect.id, !sect.assembly_open);
            if (!r.ok) showToast(`⚠ ${r.error}`, 'error');
            render();
          };
        }
        pageEl.onclick = async (ev) => {
          const btn = ev.target.closest('button[data-ow-upg]');
          if (!btn) return;
          btn.disabled = true;
          const res = await upgradeOpenWorldSectTerritory(G, sect.id, btn.dataset.owUpg);
          showToast(res.ok ? `✅ Nâng cấp thành công (-${res.cost.toLocaleString('vi-VN')} LT)!` : `⚠ ${res.error}`, res.ok ? 'success' : 'error');
          render();
        };
      },
    });
  };

  render();
}

// ============================================================================
// 6. SIEGE GATE DAMAGE, DEFENDER WIPE & 5-MINUTE (300s) TIER-4 FLAG CAPTURE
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
    if (Math.hypot(gate.x - originX, gate.y - originY) > hitRadius + 105) continue;

    if (isSectShieldActive(sect, nowMs)) {
      G.say?.(`🛡️ [${sect.sect_name}] đang trong Khiên Bảo Hộ 15 phút — chưa thể công phá Cổng Sơn Môn!`, 2.5);
      continue;
    }

    const dmg = Math.max(15, Math.min(850, Math.round(rawDmg * 1.15)));
    sect.gate_hp = Math.max(0, sect.gate_hp - dmg);
    sect.status = 'under_siege';
    sect.last_attacked_at = new Date(nowMs).toISOString();
    hitCount++;

    triggerSectDefenseAlarm(G, sect, { id: selfId, x: G.P?.x ?? originX, y: G.P?.y ?? originY });

    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: gate.x, y: gate.y - 38, txt: `⚔️ -${dmg} Cổng`, c: '#ff7043', life: 0.9, m: 0.9 });
      G.FX.push({ k: 'r', x: gate.x, y: gate.y, r: 52, c: '#ff5252', life: 0.3, m: 0.3 });
    }
    audio.playHit?.();

    const alertMsg = sect.gate_hp <= 0
      ? `🚨 KHẨN CẤP: Cổng Sơn Môn [${sect.sect_name}] đã bị [${G.P.name}] đánh vỡ — 4 tầng đã mở khóa công thành!`
      : `🚨 KHẨN CẤP: [${G.P.name}] đang công phá Cổng Sơn Môn [${sect.sect_name}] (HP: ${sect.gate_hp}/${sect.gate_max_hp})!`;
    sendSiegeEmergencyAlert(G, sect, alertMsg);

    if (_transport && typeof _transport.damageGate === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
      _transport.damageGate({ sectId: sect.id, damage: dmg }).then((res) => {
        if (res && res.ok && res.sect) {
          const norm = normalizeSectRow(res.sect);
          if (norm) _sectsById.set(norm.id, norm);
        }
      }).catch(() => {});
    }
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect });
    if (sect.gate_hp <= 0) {
      G.say?.(`💥 Cổng Sơn Môn [${sect.sect_name}] đã VỠ TAN! Đánh xuyên Đệ Tử Viện → Trưởng Lão Viện → Đại Điện Chưởng Môn để chiếm Cờ Trấn Phái!`, 5);
    }
  }
  return hitCount;
}

export async function reportSectDefenderWiped(G, sectId, reason = 'leader_killed') {
  const sect = getOpenWorldSectById(sectId);
  if (!sect || sect.siege_vulnerable || isSectShieldActive(sect)) return { ok: false };

  let serverRes = null;
  if (_transport && typeof _transport.reportDefenderWiped === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
    try {
      serverRes = await _transport.reportDefenderWiped({ sectId: sect.id, reason });
    } catch (err) {
      if (err?.status !== 404) return { ok: false, error: err?.message };
    }
  }
  if (serverRes && serverRes.ok === false) return serverRes;

  const updated = (serverRes && serverRes.sect)
    ? normalizeSectRow(serverRes.sect)
    : normalizeSectRow({ ...sect, siege_vulnerable: true, updated_at: new Date().toISOString() });
  _sectsById.set(updated.id, updated);
  broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', sect: updated });
  G.say?.(`🚩 Phe Thủ [${updated.sect_name}] đã gục ngã — Đài Cắm Cờ Trấn Phái (Tầng 4) phát sáng: Giữ vững 5 phút để định đoạt!`, 5);
  return { ok: true, sect: updated };
}

export function onRemotePlayerKilledInSiege(G, killedUserId) {
  if (!G || !killedUserId) return;
  const uid = String(killedUserId);
  const sect = findUserOpenWorldSect(uid);
  if (!sect || isSectShieldActive(sect)) return;
  if (normUid(sect.leader_user_id) === normUid(uid)) {
    reportSectDefenderWiped(G, sect.id, 'leader_killed');
    return;
  }
  const liveDefenders = [...(G.remotePlayers?.values() || [])].filter(
    (rp) => rp && normUid(rp.id) !== normUid(uid) && isSectMember(sect, rp.id) && (rp.hp || 0) > 0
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
  if (_transport && typeof _transport.startCapture === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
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
  sendSiegeEmergencyAlert(G, updated, `🚨 BÁO ĐỘNG ĐỎ: [${updated.capturer_name}] đang chiếm Cờ Trấn Phái Tầng 4 [${updated.sect_name}] (còn 05:00)!`);
  G.say?.(`🚩 Đã bắt đầu Chiếm Cờ Trấn Phái [${updated.sect_name}]! Giữ vững trong vòng đủ 5 phút (05:00)!`, 4.5);
  return { ok: true, sect: updated };
}

export async function cancelSectFlagCapture(G, sectId, reasonMsg = '') {
  const sect = getOpenWorldSectById(sectId);
  if (!sect || !sect.capturer_user_id) return { ok: false };

  if (_transport && typeof _transport.cancelCapture === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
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

  if (normUid(sect.capturer_user_id) !== normUid(selfId) || !sect.capture_started_at) {
    return { ok: false, code: 'NOT_CAPTURER', error: 'Bạn không phải người đang chiếm giữ Cờ Trấn Phái.' };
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

  const ownOtherSect = [..._sectsById.values()].find((s) => s.id !== sect.id && isSectMember(s, selfId));
  if (choice === 'occupy' && (ownOtherSect || sect.capturer_has_sect)) {
    return {
      ok: false,
      code: 'ALREADY_HAS_SECT',
      error: 'Bạn đã có Sơn Môn từ trước — KHÔNG thể chiếm đóng thêm! Chỉ được phép chọn Xóa Bỏ Tông Môn (Phá Hủy Cờ).',
    };
  }

  let serverRes = null;
  if (_transport && typeof _transport.resolveCapture === 'function' && (!(_transport.isSchemaReady) || _transport.isSchemaReady())) {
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
          member_roles: { [selfId]: 'leader' },
          assembly_open: false,
          gate_hp: sect.gate_max_hp,
          siege_vulnerable: false,
          capturer_user_id: null,
          capturer_name: null,
          capturer_has_sect: false,
          capture_started_at: null,
          shield_until: new Date(nowMs + SECT_SHIELD_MS).toISOString(),
          updated_at: new Date(nowMs).toISOString(),
        });
    _recentClaimGuard.delete(updated.id);
    _sectsById.set(updated.id, updated);
    syncLocalPlayerSectOwnership(G, { silent: true });
    broadcastGameEvent('sect_state_sync', { eventType: 'UPDATE', action: 'occupy', sect: updated });
    audio.playLevelUp?.();
    G.saveNowMilestone?.('sect_occupied') || G.autoSave?.('sect_occupied');
    G.say?.(`🏰 Bạn đã CHIẾM ĐÓNG thành công Sơn Môn 4 Tầng [${updated.sect_name}]! Chủ cũ đã mất vĩnh viễn quyền Sơn Môn.`, 6);
    return { ok: true, action: 'occupy', sect: updated };
  }

  // choice === 'destroy'
  _confirmedDestroyedIds.add(sect.id);
  _recentClaimGuard.delete(sect.id);
  _sectsById.delete(sect.id);
  broadcastGameEvent('sect_state_sync', { eventType: 'DELETE', action: 'destroy', destroyed_sect_id: sect.id, destroyed_sect_name: oldName });
  audio.playLevelUp?.();
  G.saveNowMilestone?.('sect_destroyed') || G.autoSave?.('sect_destroyed');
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
        <div style="font-size:15px;font-weight:800;color:#7C1D12">🏆 Đã giữ vững Đài Cắm Cờ Tầng 4 [${escapeHtml(sect.sect_name)}] đủ 5 phút (05:00)!</div>
        <div style="font-size:12.5px;color:#4D391F;margin-top:6px;line-height:1.5">
          ${alreadyHasSect
            ? 'Bạn <b>ĐÃ CÓ Sơn Môn từ trước</b> nên không thể chiếm đóng thêm. Hãy chọn <b>Xóa Bỏ Tông Môn</b> để phá hủy cờ và đưa mảnh đất này về trạng thái vô chủ.'
            : 'Bạn <b>CHƯA CÓ Sơn Môn</b> — hãy chọn tiếp quản toàn bộ 4 tầng địa phận này hoặc phá hủy hoàn toàn để trả đất về vô chủ.'}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px">
        ${!alreadyHasSect ? `
          <button type="button" id="owCapOccupyBtn" class="ui-btn ui-btn-gold" style="max-width:none;width:100%;padding:12px 16px;font-size:14px">
            🏰 Chiếm Đóng Sơn Môn 4 Tầng (Tiếp quản toàn bộ Đại Điện, tường rào & công trình)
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
// 7. PER-FRAME UPDATE LOOP (Safe Refresh + Tier-4 5-Min Capture Tracker)
// ============================================================================
export function updateOpenWorldSects(G, dt) {
  if (!G || !G.P) return;
  if (G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return;

  // Hydrate own sect snapshot if present in save but not yet in map
  if (G.P.sect?.territorySnapshot && !_sectsById.has(String(G.P.sect.territorySnapshot.id))) {
    hydratePlayerSectFromSave(G);
  }

  // Periodic light refresh if online & schema ready
  if (!_fetchInFlight && Date.now() - _lastFetchAt > 25000) {
    refreshOpenWorldSects(G, false);
  }

  // Update Living Sect NPCs (300 templates, Day/Night schedule, Defense Counter-Attack, Core Hiding)
  updateSectLivingAI(G, dt, [..._sectsById.values()], isSectMember);

  const P = G.P;
  const selfId = getSelfPlayerId(G);
  const nowMs = getSyncedWorldNowMs();
  const realNow = Date.now();

  for (const sect of _sectsById.values()) {
    const b = getSectBounds(sect);
    const flag = getSectFlagCoords(sect);
    const distToFlag = Math.hypot(P.x - flag.x, P.y - flag.y);
    const insideCompound = P.x >= b.left && P.x <= b.right && P.y >= b.top && P.y <= b.bottom;
    const member = isSectMember(sect, selfId);

    if (!member && !sect.siege_vulnerable && !isSectShieldActive(sect, nowMs) && sect.gate_hp <= 0 && insideCompound) {
      const liveDefendersNearby = [...(G.remotePlayers?.values() || [])].some(
        (rp) => rp && isSectMember(sect, rp.id) && (rp.hp || 0) > 0 && Math.hypot(rp.x - sect.center_x, rp.y - sect.center_y) <= sect.radius + 320
      );
      if (!liveDefendersNearby && realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 3000;
        reportSectDefenderWiped(G, sect.id, 'no_defenders_alive');
      }
    }

    if (normUid(sect.capturer_user_id) === normUid(selfId) && selfId) {
      const defenderContesting = [...(G.remotePlayers?.values() || [])].some(
        (rp) => rp && isSectMember(sect, rp.id) && (rp.hp || 0) > 0 && Math.hypot(rp.x - flag.x, rp.y - flag.y) <= SECT_CAPTURE_CIRCLE_RADIUS + 18
      );
      if (P.hp <= 0 || distToFlag > SECT_CAPTURE_CIRCLE_RADIUS + 16 || defenderContesting) {
        if (realNow > _captureActionLockUntil) {
          _captureActionLockUntil = realNow + 1500;
          const why = P.hp <= 0
            ? '💀 Bạn đã bị hạ gục — tiến trình Chiếm Cờ bị hủy!'
            : defenderContesting
              ? '⚔️ Thành viên phe Thủ đã vào vòng tranh chấp — tiến trình Chiếm Cờ bị reset!'
              : '🚩 Bạn đã rời khỏi Đài Cắm Cờ Tầng 4 — tiến trình Chiếm Cờ bị hủy!';
          cancelSectFlagCapture(G, sect.id, why);
        }
      } else if (sect.capture_started_at) {
        const elapsedSec = (nowMs - new Date(sect.capture_started_at).getTime()) / 1000;
        if (elapsedSec >= SECT_CAPTURE_DURATION_SEC && _decisionModalOpenForId !== sect.id) {
          openCaptureDecisionModal(G, sect);
        }
      }
    } else if (!member && !sect.capturer_user_id && sect.siege_vulnerable && !isSectShieldActive(sect, nowMs)) {
      if (distToFlag <= SECT_CAPTURE_CIRCLE_RADIUS && P.hp > 0 && realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 2500;
        startSectFlagCapture(G, sect.id, nowMs);
      }
    } else if (member && sect.capturer_user_id && distToFlag <= SECT_CAPTURE_CIRCLE_RADIUS + 16 && P.hp > 0) {
      if (realNow > _captureActionLockUntil) {
        _captureActionLockUntil = realNow + 2000;
        cancelSectFlagCapture(G, sect.id, `🛡️ Bạn đã ngăn chặn thành công [${sect.capturer_name}] chiếm Cờ Trấn Phái!`);
      }
    }
  }
}

export function tryInteractOpenWorldSect(G) {
  if (!G || !G.P || G.dungeon || G.inCelestialRealm || G.inHomestead || G.inSect) return false;
  const P = G.P;
  const selfId = getSelfPlayerId(G);
  for (const sect of _sectsById.values()) {
    const flag = getSectFlagCoords(sect);
    const gate = getSectGateCoords(sect);
    const nearFlag = Math.hypot(P.x - flag.x, P.y - flag.y) <= SECT_CAPTURE_CIRCLE_RADIUS + 55;
    const nearGate = Math.hypot(P.x - gate.x, P.y - gate.y) <= 135;

    if (nearFlag || (nearGate && isSectMember(sect, selfId))) {
      if (isSectMember(sect, selfId)) {
        openSectTerritoryBuildModal(G, sect.id, 'facilities');
        return true;
      }
      if (normUid(sect.capturer_user_id) === normUid(selfId) && sect.capture_started_at) {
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

    if (isSectMember(sect, selfId)) {
      const layout = getSectFacilityLayout(sect, getSectTierZones(sect));
      for (const fDef of SECT_FACILITIES) {
        const pos = layout[fDef.key];
        if (!pos) continue;
        if (Math.hypot(P.x - pos.x, P.y - pos.y) <= 115) {
          if (fDef.interactAction === 'alchemy' && typeof G.openAlchemy === 'function') {
            G.openAlchemy();
            return true;
          }
          if (fDef.interactAction === 'forge' && typeof G.openForge === 'function') {
            G.openForge();
            return true;
          }
          if (fDef.interactAction === 'fish' && typeof G.startFishing === 'function') {
            G.startFishing();
            return true;
          }
          if (fDef.interactAction === 'train') {
            const gain = 45 + (sect.facilities?.training_ground?.level || 1) * 15;
            G.gainXP?.(gain);
            G.say?.(`🥋 Luyện công tại Diễn Võ Trường Sơn Môn (+${gain} Tu Vi)!`, 2.6);
            audio.playHeal?.();
            return true;
          }
          upgradeOrHarvestSectFacility(G, sect.id, fDef.key, 'harvest').then((res) => {
            showToast(res.ok ? `🌾 Thu hoạch ${fDef.name}: +${res.harvested_amount} ${fDef.resourceName}!` : `⚠ ${res.error}`, res.ok ? 'success' : 'info');
          });
          return true;
        }
      }
    }
  }
  return false;
}

// ============================================================================
// 8. GRAND 4-TIER LAYERED RENDERER (Terraces, Clouds, Vertical Plaques, Culling)
// ============================================================================
function drawVerticalTierPlaque(ctx, x, y, title, tierBadge) {
  ctx.save();
  const pw = 34;
  const ph = Math.max(96, title.length * 7.4 + 34);
  const px = Math.round(x - pw / 2);
  const py = Math.round(y - ph / 2);

  // Antique golden-cream vertical scroll plaque (WCAG AAA #3B1E06 on #FFFBE2!)
  ctx.fillStyle = 'rgba(255, 251, 226, 0.94)';
  ctx.strokeStyle = '#A88032';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 6);
  ctx.fill();
  ctx.stroke();

  // Top & bottom ornate gold diamond finials
  ctx.fillStyle = '#8C5B16';
  ctx.beginPath();
  ctx.moveTo(x, py - 8); ctx.lineTo(x + 9, py + 1); ctx.lineTo(x, py + 10); ctx.lineTo(x - 9, py + 1);
  ctx.closePath();
  ctx.fill();

  // Compact horizontal high-contrast pill for clean Vietnamese readability
  ctx.font = '800 12px system-ui, sans-serif';
  const tw = Math.ceil(ctx.measureText(title).width) + 22;
  ctx.fillStyle = '#FFFBE2';
  ctx.strokeStyle = '#8C5B16';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x - tw / 2, y - 14, tw, 28, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#3B1E06';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x, y);

  if (tierBadge) {
    ctx.font = '800 9.5px system-ui, sans-serif';
    const bw = Math.ceil(ctx.measureText(tierBadge).width) + 12;
    ctx.fillStyle = '#7A4E12';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - 28, bw, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(tierBadge, x, y - 20.5);
  }
  ctx.restore();
}

function drawCloudBelt(ctx, left, right, y, now, vLeft, vRight, vTop, vBottom, density = 14) {
  if (y + 90 < vTop || y - 90 > vBottom) return;
  ctx.save();
  const span = right - left;
  for (let i = 0; i < density; i++) {
    const frac = (i + 0.5) / density;
    const drift = Math.sin(now * 0.45 + i * 1.7) * 34;
    const cx = left + frac * span + drift;
    if (cx < vLeft - 140 || cx > vRight + 140) continue;
    const cy = y + Math.cos(now * 0.35 + i * 2.1) * 8;
    const rx = 82 + (i % 3) * 26;
    const ry = 24 + (i % 2) * 10;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(255, 253, 245, 0.52)');
    g.addColorStop(0.55, 'rgba(255, 248, 224, 0.24)');
    g.addColorStop(1, 'rgba(255, 248, 224, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Renders ONE complete 2.5D Concrete/Stone Elevated Retaining Terrace Face (`stepHeight` = 56/64/72/88px):
 *   1) Deep drop shadow cast southward onto tier k-1
 *   2) Thick vertical concrete/ashlar-stone retaining wall with block courses, structural buttresses, weathering & mossy base
 *   3) Bright sunlit coping stone ledge separating horizontal deck above from vertical wall face
 *   4) Carved stone balustrade / parapet running along both sides of the central staircase
 *   5) Exact-height matching grand stone staircase with individual treads/risers, mid-landing (T3/T4),
 *      sloping stone stringer handrails hugging the retaining wall, and ornate newel posts!
 */
function drawTerracedConcreteRetainingWall(ctx, left, right, cx, wallY, stepHeight, tierNum, stairHalfW, vLeft, vRight, vTop, vBottom, lockedWard = false) {
  const wallBottom = wallY + stepHeight;
  if (wallBottom + 60 < vTop || wallY - 40 > vBottom) return;

  const segLeftEnd = cx - stairHalfW;
  const segRightStart = cx + stairHalfW;
  const drawSegments = [
    [left, segLeftEnd],
    [segRightStart, right],
  ];

  ctx.save();

  // 1. DEEP DROP SHADOW cast southward onto lower terrace k-1
  const shadowH = Math.round(stepHeight * 0.48 + 14);
  const shGrad = ctx.createLinearGradient(0, wallBottom, 0, wallBottom + shadowH);
  shGrad.addColorStop(0, 'rgba(14, 10, 5, 0.56)');
  shGrad.addColorStop(0.55, 'rgba(14, 10, 5, 0.24)');
  shGrad.addColorStop(1, 'rgba(14, 10, 5, 0)');
  ctx.fillStyle = shGrad;
  for (const [sx0, sx1] of drawSegments) {
    const x0 = Math.max(sx0, vLeft - 60);
    const x1 = Math.min(sx1, vRight + 60);
    if (x1 > x0) ctx.fillRect(x0, wallBottom, x1 - x0, shadowH);
  }

  // 2. VERTICAL CONCRETE / ASHLAR-STONE RETAINING WALL (Exact thickness = stepHeight: 56/64/72/88px!)
  const wallPalettes = {
    1: ['#8c8475', '#676054', '#4a453c'], // T1 Cast concrete / weathered stone
    2: ['#978e7c', '#6f6759', '#4f493e'], // T2 Reinforced dressed stone
    3: ['#a79b83', '#7d725d', '#584f3f'], // T3 Elder granite masonry
    4: ['#c0af88', '#8e7d58', '#625438'], // T4 Imperial golden-granite foundation
  };
  const pal = wallPalettes[tierNum] || wallPalettes[1];
  const wallGrad = ctx.createLinearGradient(0, wallY, 0, wallBottom);
  wallGrad.addColorStop(0, pal[0]);
  wallGrad.addColorStop(0.52, pal[1]);
  wallGrad.addColorStop(1, pal[2]);

  for (const [sx0, sx1] of drawSegments) {
    const x0 = Math.max(sx0, vLeft - 80);
    const x1 = Math.min(sx1, vRight + 80);
    if (x1 <= x0) continue;

    // Base retaining concrete face
    ctx.fillStyle = wallGrad;
    ctx.fillRect(x0, wallY, x1 - x0, stepHeight);

    // Horizontal ashlar masonry courses (every 14px) & staggered vertical block mortar joints
    const courseH = 14;
    const blockW = 46;
    ctx.strokeStyle = 'rgba(32, 26, 18, 0.42)';
    ctx.lineWidth = 1.2;
    for (let cy = wallY + courseH; cy < wallBottom; cy += courseH) {
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(x1, cy);
      ctx.stroke();
      const rowIdx = Math.floor((cy - wallY) / courseH);
      const offset = (rowIdx % 2) * (blockW * 0.5);
      const firstBx = Math.floor((x0 - left - offset) / blockW) * blockW + left + offset;
      for (let bx = firstBx; bx <= x1; bx += blockW) {
        if (bx <= x0 || bx >= x1) continue;
        ctx.beginPath();
        ctx.moveTo(bx, cy - courseH);
        ctx.lineTo(bx, cy);
        ctx.stroke();
      }
    }

    // Structural concrete buttress pilasters spaced evenly every 140px
    const pilPitch = 140;
    const firstPil = Math.floor((x0 - left) / pilPitch) * pilPitch + left;
    for (let px = firstPil; px <= x1; px += pilPitch) {
      if (px < sx0 + 18 || px > sx1 - 18) continue;
      // Pilaster side shadow
      ctx.fillStyle = 'rgba(20, 15, 9, 0.34)';
      ctx.fillRect(px + 9, wallY + 6, 7, stepHeight - 6);
      // Raised concrete buttress body
      ctx.fillStyle = pal[0];
      ctx.fillRect(px - 8, wallY + 4, 17, stepHeight - 4);
      // Sunlit left bevel
      ctx.fillStyle = 'rgba(255, 248, 228, 0.34)';
      ctx.fillRect(px - 8, wallY + 4, 3, stepHeight - 4);
      // Base plinth foot
      ctx.fillStyle = pal[2];
      ctx.fillRect(px - 11, wallBottom - 8, 23, 8);
    }

    // Subtle rain weathering vertical streaks & damp green moss clinging to wall foot
    const mossH = Math.min(14, Math.round(stepHeight * 0.20));
    const mossGrad = ctx.createLinearGradient(0, wallBottom - mossH, 0, wallBottom);
    mossGrad.addColorStop(0, 'rgba(54, 92, 46, 0)');
    mossGrad.addColorStop(1, 'rgba(46, 84, 38, 0.54)');
    ctx.fillStyle = mossGrad;
    ctx.fillRect(x0, wallBottom - mossH, x1 - x0, mossH);

    // 3. BRIGHT SUNLIT COPING LEDGE (10px thick top lip separating floor above from wall below!)
    ctx.fillStyle = tierNum === 4 ? '#FFF3CC' : '#EAE1CC';
    ctx.fillRect(x0, wallY - 5, x1 - x0, 6);
    ctx.fillStyle = tierNum === 4 ? '#C9A85C' : '#B5A98E';
    ctx.fillRect(x0, wallY + 1, x1 - x0, 5);
    ctx.fillStyle = 'rgba(24, 18, 10, 0.52)';
    ctx.fillRect(x0, wallY + 6, x1 - x0, 3);

    // 4. CARVED STONE BALUSTRADE / LOW PARAPET along the upper edge (open ONLY at stairs!)
    const railTopY = wallY - 17;
    ctx.fillStyle = tierNum === 4 ? '#D6B972' : '#C8BDA4';
    ctx.strokeStyle = '#4B3E2A';
    ctx.lineWidth = 1.2;
    ctx.fillRect(x0, railTopY, x1 - x0, 5);
    ctx.strokeRect(x0, railTopY, x1 - x0, 5);
    // Recessed balustrade shadow strip below handrail
    ctx.fillStyle = 'rgba(42, 34, 22, 0.34)';
    ctx.fillRect(x0, railTopY + 5, x1 - x0, 7);

    // Balustrade stone posts every 52px
    const postPitch = 52;
    const firstPost = Math.floor((x0 - left) / postPitch) * postPitch + left;
    for (let bx = firstPost; bx <= x1; bx += postPitch) {
      if (bx < sx0 + 6 || bx > sx1 - 6) continue;
      ctx.fillStyle = tierNum === 4 ? '#F5E4B0' : '#DED4BC';
      ctx.fillRect(bx - 4, railTopY - 3, 8, 16);
      ctx.strokeRect(bx - 4, railTopY - 3, 8, 16);
    }
  }

  // 5. EXACT-HEIGHT MATCHING GRAND STONE STAIRCASE (height === stepHeight!)
  if (cx + stairHalfW + 40 >= vLeft && cx - stairHalfW - 40 <= vRight) {
    const stLeft = cx - stairHalfW;
    const stW = stairHalfW * 2;
    const stepCount = tierNum === 1 ? 7 : tierNum === 2 ? 8 : tierNum === 3 ? 9 : 11;
    const hasMidLanding = tierNum >= 3;
    const stepH = stepHeight / stepCount;

    // Staircase base shadow onto lower courtyard
    ctx.fillStyle = 'rgba(14, 10, 5, 0.42)';
    ctx.fillRect(stLeft - 14, wallBottom, stW + 28, 14);

    // Draw each carved granite tread + riser shadow from top (wallY) to bottom (wallBottom)
    for (let i = 0; i < stepCount; i++) {
      const sy = wallY + i * stepH;
      const isLanding = hasMidLanding && i === Math.floor(stepCount / 2);
      const bright = isLanding ? 14 : (i % 2 === 0 ? 6 : 0);
      const baseR = (tierNum === 4 ? 236 : 214) + bright;
      const baseG = (tierNum === 4 ? 220 : 204) + bright;
      const baseB = (tierNum === 4 ? 176 : 182) + bright;
      // Sunlit horizontal tread
      ctx.fillStyle = `rgb(${Math.min(255, baseR)},${Math.min(255, baseG)},${Math.min(255, baseB)})`;
      ctx.fillRect(stLeft, sy, stW, Math.max(2, stepH - 2.4));
      // Vertical riser shadow line for unmistakable 3D stair depth
      ctx.fillStyle = tierNum === 4 ? '#8A6F38' : '#6A5F4D';
      ctx.fillRect(stLeft, sy + Math.max(2, stepH - 2.4), stW, 2.4);
      // Subtle center imperial carpet/runner inlay on Tier 3 & 4 grand stairs
      if (tierNum >= 3) {
        ctx.fillStyle = tierNum === 4 ? 'rgba(168, 36, 26, 0.42)' : 'rgba(180, 128, 36, 0.30)';
        ctx.fillRect(cx - 28, sy, 56, Math.max(1.5, stepH - 2));
      }
    }

    // Twin sloping concrete/stone stringer handrails hugging BOTH sides of the staircase
    for (const side of [-1, 1]) {
      const rx = side < 0 ? (stLeft - 14) : (cx + stairHalfW);
      // Outer rail shadow
      ctx.fillStyle = 'rgba(18, 13, 8, 0.42)';
      ctx.fillRect(rx + (side < 0 ? -3 : 14), wallY - 8, 4, stepHeight + 12);
      // Sloping carved stone balustrade ramp
      const rg = ctx.createLinearGradient(0, wallY - 12, 0, wallBottom + 4);
      rg.addColorStop(0, tierNum === 4 ? '#FFF0C2' : '#E5DCC6');
      rg.addColorStop(1, tierNum === 4 ? '#A88946' : '#8C816C');
      ctx.fillStyle = rg;
      ctx.fillRect(rx, wallY - 10, 14, stepHeight + 12);
      ctx.strokeStyle = '#4B3E2A';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(rx, wallY - 10, 14, stepHeight + 12);

      // Ornate top & bottom stone newel posts
      for (const py of [wallY - 16, wallBottom - 6]) {
        ctx.fillStyle = tierNum === 4 ? '#F5D67B' : '#EAE0C8';
        ctx.fillRect(rx - 2, py, 18, 14);
        ctx.strokeRect(rx - 2, py, 18, 14);
        ctx.fillStyle = tierNum === 4 ? '#B45309' : '#8C6D32';
        ctx.beginPath();
        ctx.arc(rx + 7, py + 7, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Optional golden ward line across locked stairs when Assembly closed in peace mode
    if (lockedWard) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(stLeft, wallY + 4);
      ctx.lineTo(stLeft + stW, wallY + 4);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

export function renderOpenWorldSects(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue) {
  const nowMs = getSyncedWorldNowMs();
  const selfId = getSelfPlayerId(G);

  // A. Claim Placement Preview (shows ALL 4 Tier rectangles clearly before planting!)
  if (G.sectClaimPreview && G.sectClaimPreview.active && G.P) {
    const rad = G.sectClaimPreview.radius || SECT_DEFAULT_RADIUS;
    const chk = validateSectClaimPosition(G.P.x, G.P.y, rad, selfId);
    const mockSect = { center_x: G.P.x, center_y: G.P.y, radius: rad, compound_w: rad * 2, compound_h: rad * 2 };
    const pz = getSectTierZones(mockSect);
    const pb = pz.bounds;

    ctx.save();
    ctx.fillStyle = chk.ok ? 'rgba(20, 184, 120, 0.12)' : 'rgba(220, 38, 38, 0.16)';
    ctx.strokeStyle = chk.ok ? '#34d399' : '#f87171';
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 10]);
    ctx.strokeRect(pb.left, pb.top, pb.w, pb.h);
    ctx.fillRect(pb.left, pb.top, pb.w, pb.h);

    // Draw 4 tier preview bands
    ctx.lineWidth = 2;
    for (const yLine of [pz.yWall12, pz.yWall23, pz.yWall34]) {
      ctx.beginPath();
      ctx.moveTo(pb.left, yLine);
      ctx.lineTo(pb.right, yLine);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = chk.ok ? '#ecfdf5' : '#fecaca';
    for (const t of pz.tiers) {
      ctx.fillText(`Tầng ${t.tier}: ${t.name}`, t.cx, t.cy);
    }
    ctx.fillText(
      chk.ok ? '🚩 Khung Sơn Môn 4 Tầng hợp lệ — Mở Túi bấm Dùng Lá Cờ để Cắm!' : `🚫 ${chk.reason}`,
      G.P.x,
      G.P.y - 54,
    );
    ctx.restore();
  }

  // B. Render all visible 4-Tier Open-World Sect Compounds (strict viewport culling for 60 FPS!)
  for (const sect of _sectsById.values()) {
    const z = getSectTierZones(sect);
    const b = z.bounds;
    if (b.right + 180 < vLeft || b.left - 180 > vRight || b.bottom + 180 < vTop || b.top - 180 > vBottom) continue;

    const shielded = isSectShieldActive(sect, nowMs);
    const isMine = isSectMember(sect, selfId);
    const gate = z.gate;
    const flag = z.flagAltar;

    // 1. SOLID 2.5D CONCRETE / GRANITE TERRACED COURTYARD DECKS (4 Distinct Escalating Platforms!)
    ctx.save();
    const tierDeckFills = [
      '#CFC7B0', // T1 Sơn Môn — Cast Concrete & Limestone Plaza (+56px above Ground)
      '#DBD2B8', // T2 Đệ Tử Viện — Dressed Stone Terrace (+120px)
      '#E6DCBF', // T3 Trưởng Lão Viện — Refined Granite Platform (+192px)
      '#F3E6BE', // T4 Đại Điện Chưởng Môn — Imperial Golden Granite Summit (+280px)
    ];
    const tierTileStrokes = [
      'rgba(104, 96, 78, 0.24)',
      'rgba(116, 102, 76, 0.24)',
      'rgba(132, 112, 68, 0.26)',
      'rgba(168, 126, 44, 0.30)',
    ];
    z.tiers.forEach((t, idx) => {
      if (t.bottom + 100 < vTop || t.top - 40 > vBottom) return;
      const x0 = Math.max(t.left + 8, vLeft - 120);
      const x1 = Math.min(t.right - 8, vRight + 120);
      const y0 = Math.max(t.top, vTop - 120);
      const y1 = Math.min(t.bottom, vBottom + 120);
      if (x1 <= x0 || y1 <= y0) return;

      // Solid opaque paved concrete/stone slab surface (ZERO flat transparent smudge!)
      ctx.fillStyle = tierDeckFills[idx];
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

      // Subtle architectural concrete/granite slab grid (84x84px paved flagstones)
      ctx.strokeStyle = tierTileStrokes[idx];
      ctx.lineWidth = 1.2;
      const tileStep = 84;
      const gxStart = Math.floor((x0 - t.left) / tileStep) * tileStep + t.left;
      const gyStart = Math.floor((y0 - t.top) / tileStep) * tileStep + t.top;
      ctx.beginPath();
      for (let gx = gxStart; gx <= x1; gx += tileStep) {
        ctx.moveTo(gx, y0);
        ctx.lineTo(gx, y1);
      }
      for (let gy = gyStart; gy <= y1; gy += tileStep) {
        ctx.moveTo(x0, gy);
        ctx.lineTo(x1, gy);
      }
      ctx.stroke();

      // Side terrace concrete edge bevels (East & West perimeter drop edges)
      ctx.strokeStyle = idx === 3 ? '#B48024' : '#7E725A';
      ctx.lineWidth = 3;
      ctx.strokeRect(t.left + 10, t.top + 2, (t.right - t.left) - 20, (t.bottom - t.top) - 4);
    });

    // Grand Imperial Axial Processional Avenue (South Main Gate -> Tier 4 Master Palace!)
    ctx.fillStyle = 'rgba(250, 241, 214, 0.84)';
    ctx.fillRect(b.cx - 86, z.masterPalace.y + 40, 172, b.bottom - (z.masterPalace.y + 40));
    ctx.strokeStyle = 'rgba(168, 128, 50, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(b.cx - 86, z.masterPalace.y + 40, 172, b.bottom - (z.masterPalace.y + 40));

    // Render ALL 4 2.5D Concrete/Stone Terraced Retaining Walls + Coping Ledges + Balustrades + Exact-Height Staircases!
    const peaceLocked = sect.gate_hp > 0 && !sect.assembly_open;
    drawTerracedConcreteRetainingWall(ctx, b.left + 8, b.right - 8, b.cx, b.bottom, SECT_TIER_ELEVATIONS[1].stepHeight, 1, SECT_GATE_HALF_WIDTH, vLeft, vRight, vTop, vBottom, false);
    drawTerracedConcreteRetainingWall(ctx, b.left + 8, b.right - 8, b.cx, z.yWall12, SECT_TIER_ELEVATIONS[2].stepHeight, 2, SECT_STAIRS_HALF_WIDTH, vLeft, vRight, vTop, vBottom, false);
    drawTerracedConcreteRetainingWall(ctx, b.left + 8, b.right - 8, b.cx, z.yWall23, SECT_TIER_ELEVATIONS[3].stepHeight, 3, SECT_STAIRS_HALF_WIDTH, vLeft, vRight, vTop, vBottom, peaceLocked);
    drawTerracedConcreteRetainingWall(ctx, b.left + 8, b.right - 8, b.cx, z.yWall34, SECT_TIER_ELEVATIONS[4].stepHeight, 4, SECT_STAIRS_HALF_WIDTH, vLeft, vRight, vTop, vBottom, peaceLocked);

    // Tier 2 Central Diễn Võ Trường (Wide Martial Sparring Arena!)
    const arenaY = z.tier2.cy + 40;
    if (arenaY + 220 >= vTop && arenaY - 220 <= vBottom) {
      ctx.fillStyle = 'rgba(248, 236, 196, 0.78)';
      ctx.strokeStyle = '#A88032';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(b.cx - 310, arenaY - 170, 620, 340, 14);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(140, 91, 22, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(b.cx, arenaY, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#5C3A0E';
      ctx.fillText('⚔️ DIỄN VÕ TRƯỜNG ĐỆ TỬ', b.cx, arenaY + 146);
    }

    // Tier 3 Spirit Spring Pond (Ao Linh Tuyền) & Tụ Linh Trận on East/West of Trưởng Lão Viện
    const pondX = b.cx + 520;
    const pondY = z.tier3.cy + 45;
    if (pondY + 120 >= vTop && pondY - 120 <= vBottom && pondX + 160 >= vLeft && pondX - 160 <= vRight) {
      const pg = ctx.createRadialGradient(pondX, pondY, 12, pondX, pondY, 125);
      pg.addColorStop(0, 'rgba(103, 232, 249, 0.78)');
      pg.addColorStop(0.65, 'rgba(14, 165, 233, 0.58)');
      pg.addColorStop(1, 'rgba(12, 74, 110, 0.35)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(pondX, pondY, 130, 74, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E2CE94';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Tier 3 Tụ Linh Trận glowing golden-jade circle on West of Trưởng Lão Viện
    const arrX = b.cx - 520;
    const arrY = z.tier3.cy + 45;
    if (arrY + 120 >= vTop && arrY - 120 <= vBottom && arrX + 120 >= vLeft && arrX - 120 <= vRight) {
      ctx.strokeStyle = (sect.buildings?.spirit_array || 0) >= 1 ? 'rgba(52, 211, 153, 0.85)' : 'rgba(217, 176, 97, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(arrX, arrY, 82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(arrX, arrY, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Hộ Sơn Trận Outer Luminous Perimeter Rim (4 sides, leaving gap ONLY at South Main Gate!)
    ctx.strokeStyle = sect.capturer_user_id
      ? 'rgba(239, 68, 68, 0.88)'
      : shielded
        ? 'rgba(56, 189, 248, 0.85)'
        : isMine
          ? 'rgba(245, 196, 81, 0.82)'
          : 'rgba(251, 146, 60, 0.72)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(b.cx + SECT_GATE_HALF_WIDTH, b.bottom);
    ctx.lineTo(b.right, b.bottom);
    ctx.lineTo(b.right, b.top);
    ctx.lineTo(b.left, b.top);
    ctx.lineTo(b.left, b.bottom);
    ctx.lineTo(b.cx - SECT_GATE_HALF_WIDTH, b.bottom);
    ctx.stroke();

    // Tier 4 Flag Capture Circle right in front of Đại Điện Chưởng Môn
    if (flag.y + 180 >= vTop && flag.y - 180 <= vBottom) {
      ctx.fillStyle = sect.capturer_user_id
        ? 'rgba(239, 68, 68, 0.24)'
        : sect.siege_vulnerable
          ? 'rgba(250, 204, 21, 0.25)'
          : 'rgba(245, 196, 81, 0.16)';
      ctx.strokeStyle = sect.capturer_user_id ? '#ef4444' : sect.siege_vulnerable ? '#fde047' : '#A88032';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(flag.x, flag.y, SECT_CAPTURE_CIRCLE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (sect.capturer_user_id && sect.capture_started_at) {
        const elapsedSec = Math.max(0, (nowMs - new Date(sect.capture_started_at).getTime()) / 1000);
        const prog = Math.min(1, elapsedSec / SECT_CAPTURE_DURATION_SEC);
        const remSec = Math.max(0, Math.ceil(SECT_CAPTURE_DURATION_SEC - elapsedSec));
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(flag.x, flag.y, SECT_CAPTURE_CIRCLE_RADIUS + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        ctx.stroke();

        ctx.font = '800 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const capLbl = `🚩 ${sect.capturer_name || 'Địch'} ĐANG CHIẾM CỜ TRẤN PHÁI · ${mm}:${ss}`;
        const tw = Math.ceil(ctx.measureText(capLbl).width) + 20;
        ctx.fillStyle = 'rgba(124, 29, 18, 0.94)';
        ctx.beginPath(); ctx.roundRect(flag.x - tw / 2, flag.y - 134, tw, 24, 6); ctx.fill();
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.fillText(capLbl, flag.x, flag.y - 118);
      }
    }

    // Golden-ward barrier lines on Tier 2->3 and Tier 3->4 stairs when peace mode & assembly closed
    if (sect.gate_hp > 0 && !sect.assembly_open) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      for (const wy of [z.yWall23, z.yWall34]) {
        if (wy >= vTop - 40 && wy <= vBottom + 40) {
          ctx.beginPath();
          ctx.moveTo(b.cx - SECT_STAIRS_HALF_WIDTH, wy);
          ctx.lineTo(b.cx + SECT_STAIRS_HALF_WIDTH, wy);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 2. Swirling White Clouds Separating Tier 2/3 and Tier 3/4 (matching reference art!)
    drawCloudBelt(ctx, b.left + 80, b.right - 80, z.yWall12, now, vLeft, vRight, vTop, vBottom, 12);
    drawCloudBelt(ctx, b.left + 60, b.right - 60, z.yWall23, now, vLeft, vRight, vTop, vBottom, 14);
    drawCloudBelt(ctx, b.left + 40, b.right - 40, z.yWall34, now, vLeft, vRight, vTop, vBottom, 16);

    // 3. Outer 4-Side Perimeter Stone Wall Segments (tight seamless spacing, viewport culled for 60 FPS!)
    const step = 90;
    // Top (North) & Bottom (South) walls
    for (let wx = b.left; wx <= b.right; wx += step) {
      if (wx >= vLeft - 100 && wx <= vRight + 100) {
        if (b.top >= vTop - 100 && b.top <= vBottom + 100) {
          const x0 = wx, y0 = b.top;
          renderQueue.push({ y: y0 + 18, draw: () => assets.drawSprite(ctx, 'sect_wall_segment', x0, y0, 108, 76, false) });
        }
        if (b.bottom >= vTop - 100 && b.bottom <= vBottom + 100 && Math.abs(wx - b.cx) > SECT_GATE_HALF_WIDTH + 14) {
          const x0 = wx, y0 = b.bottom;
          renderQueue.push({ y: y0 + 18, draw: () => assets.drawSprite(ctx, 'sect_wall_segment', x0, y0, 108, 76, false) });
        }
      }
    }
    // Left (West) & Right (East) walls
    for (let wy = b.top + step; wy < b.bottom; wy += step) {
      if (wy >= vTop - 100 && wy <= vBottom + 100) {
        if (b.left >= vLeft - 100 && b.left <= vRight + 100) {
          const x0 = b.left, y0 = wy;
          renderQueue.push({ y: y0 + 18, draw: () => assets.drawSprite(ctx, 'sect_wall_segment', x0, y0, 96, 84, false) });
        }
        if (b.right >= vLeft - 100 && b.right <= vRight + 100) {
          const x0 = b.right, y0 = wy;
          renderQueue.push({ y: y0 + 18, draw: () => assets.drawSprite(ctx, 'sect_wall_segment', x0, y0, 96, 84, false) });
        }
      }
    }

    // Internal Divider Walls between Tier 2->3 and Tier 3->4 (seamless continuous stone wall + central stairs!)
    for (const wallY of [z.yWall23, z.yWall34]) {
      if (wallY < vTop - 120 || wallY > vBottom + 120) continue;
      for (let wx = b.left + 72; wx <= b.right - 72; wx += 96) {
        if (Math.abs(wx - b.cx) <= SECT_STAIRS_HALF_WIDTH + 18) continue;
        if (wx < vLeft - 100 || wx > vRight + 100) continue;
        const x0 = wx, y0 = wallY;
        renderQueue.push({ y: y0 + 16, draw: () => assets.drawSprite(ctx, 'sect_wall_segment', x0, y0, 114, 68, false) });
      }
    }

    // 4. Elevated Staircases are rendered cleanly inside `drawTerracedConcreteRetainingWall`
    //    matching exact retaining-wall heights (56px / 64px / 72px / 88px) with zero sprite clipping!

    // 5. TIER 1 ARCHITECTURE: Grand Triple-Arch Mountain Gate (Sơn Môn), Flanking Watchtowers & Stele
    if (gate.y >= vTop - 200 && gate.y <= vBottom + 200 && gate.x >= vLeft - 260 && gate.x <= vRight + 260) {
      renderQueue.push({
        y: gate.y + 38,
        draw: () => {
          const gKey = sect.gate_hp > 0 ? 'sect_grand_gate' : 'sect_main_gate_broken';
          assets.drawSprite(ctx, gKey, gate.x, gate.y - 22, 260, 210, false);
          ctx.save();
          ctx.font = '800 13.5px system-ui, sans-serif';
          ctx.textAlign = 'center';
          const title = `🏯 ${sect.sect_name} (Cấp ${sect.level})${shielded ? ' 🛡️' : ''}`;
          const tw = Math.ceil(ctx.measureText(title).width) + 22;
          ctx.fillStyle = '#FFFBE2';
          ctx.strokeStyle = '#8C5B16';
          ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.roundRect(gate.x - tw / 2, gate.y - 134, tw, 24, 6); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#3B1E06';
          ctx.fillText(title, gate.x, gate.y - 118);

          const bw = 136;
          const ratio = Math.max(0, Math.min(1, sect.gate_hp / Math.max(1, sect.gate_max_hp)));
          ctx.fillStyle = 'rgba(20, 12, 8, 0.88)';
          ctx.fillRect(gate.x - bw / 2, gate.y - 106, bw, 10);
          ctx.fillStyle = sect.gate_hp > 0 ? (ratio > 0.35 ? '#22c55e' : '#ef4444') : '#9ca3af';
          ctx.fillRect(gate.x - bw / 2 + 1, gate.y - 105, (bw - 2) * ratio, 8);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.fillText(sect.gate_hp > 0 ? `Cổng Sơn Môn: ${sect.gate_hp}/${sect.gate_max_hp}` : '💥 CỔNG ĐÃ VỠ', gate.x, gate.y - 86);
          ctx.restore();
        },
      });
    }

    // Flanking Watchtowers & Stele in Tier 1
    const pushProp = (key, px, py, w, h, yOff = 36) => {
      if (px < vLeft - w || px > vRight + w || py < vTop - h || py > vBottom + h) return;
      renderQueue.push({ y: py + yOff, draw: () => assets.drawSprite(ctx, key, px, py, w, h, false) });
    };
    pushProp('sect_watchtower', b.cx - 320, b.bottom - 90, 126, 158, 48);
    pushProp('sect_watchtower', b.cx + 320, b.bottom - 90, 126, 158, 48);
    pushProp('prop_stele', b.cx - 190, z.tier1.cy + 40, 68, 96, 26);
    pushProp('prop_stone_lantern', b.cx - 140, b.bottom - 140, 44, 66, 20);
    pushProp('prop_stone_lantern', b.cx + 140, b.bottom - 140, 44, 66, 20);

    // 6. TIER 2 ARCHITECTURE: Đệ Tử Viện (Đông Viện Ngoại Môn, Tây Viện Nội Môn & Utility Buildings!)
    const dormScale = 1 + (sect.level - 1) * 0.05;
    const dw = Math.round(215 * dormScale);
    const dh = Math.round(176 * dormScale);
    // Tây Viện (Nội Môn) — 2 neat rows of 2 dorms on West wing
    pushProp('sect_disciple_dorm', b.cx - 860, z.tier2.cy - 220, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx - 560, z.tier2.cy - 220, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx - 860, z.tier2.cy + 150, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx - 560, z.tier2.cy + 150, dw, dh, 48);
    // Đông Viện (Ngoại Môn) — 2 neat rows of 2 dorms on East wing
    pushProp('sect_disciple_dorm', b.cx + 560, z.tier2.cy - 220, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx + 860, z.tier2.cy - 220, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx + 560, z.tier2.cy + 150, dw, dh, 48);
    pushProp('sect_disciple_dorm', b.cx + 860, z.tier2.cy + 150, dw, dh, 48);

    // Tier 2 & 3 Living Production Facilities (6+ Core Production Stations + Enforcement Hall + Hidden Sanctum!)
    const facLayout = getSectFacilityLayout(sect, z);
    const drawFacilityProp = (key, label) => {
      const f = facLayout[key];
      if (!f) return;
      if (f.x < vLeft - f.w || f.x > vRight + f.w || f.y < vTop - f.h || f.y > vBottom + f.h) return;
      renderQueue.push({
        y: f.y + Math.round(f.h * 0.34),
        draw: () => {
          assets.drawSprite(ctx, f.sprite, f.x, f.y, f.w, f.h, false);
          ctx.save();
          ctx.font = '800 10.5px system-ui, sans-serif';
          ctx.textAlign = 'center';
          const tw = Math.ceil(ctx.measureText(label).width) + 12;
          ctx.fillStyle = 'rgba(255, 252, 224, 0.90)';
          ctx.strokeStyle = '#8C5B16';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.roundRect(f.x - tw / 2, f.y + Math.round(f.h * 0.36), tw, 16, 4); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#3B1E06';
          ctx.fillText(label, f.x, f.y + Math.round(f.h * 0.36) + 11.5);
          ctx.restore();
        },
      });
    };
    drawFacilityProp('herb_garden', '🌿 Vườn Linh Dược');
    drawFacilityProp('alchemy_furnace', '🔥 Lò Luyện Đan');
    drawFacilityProp('blacksmith_forge', '⚒️ Lò Rèn');
    drawFacilityProp('fishing_pond', '🎣 Ao Câu Linh Ngư');
    drawFacilityProp('beast_ranch', '🦊 Chăn Nuôi Linh Thú');
    drawFacilityProp('training_ground', '🥋 Khu Luyện Tập');
    drawFacilityProp('enforcement_hall', '⚖️ Chấp Pháp Đường');
    drawFacilityProp('hidden_sanctum', '🫥 Mật Thất Nòng Cốt');

    pushProp('prop_peach', b.cx - 1080, z.tier2.cy, 128, 140, 44);
    pushProp('prop_peach', b.cx + 1080, z.tier2.cy, 128, 140, 44);

    // 7. TIER 3 ARCHITECTURE: Trưởng Lão Viện / Sư Phụ Các + Tàng Kinh Các + Ancient Trees
    const ew = Math.round(240 * dormScale);
    const eh = Math.round(205 * dormScale);
    pushProp('sect_elder_pavilion', b.cx - 720, z.tier3.cy - 55, ew, eh, 56);
    pushProp('sect_elder_pavilion', b.cx + 720, z.tier3.cy - 55, ew, eh, 56);
    pushProp('sect_library_pavilion', b.cx - 300, z.tier3.cy - 75, 215, 225, 62);
    pushProp('sect_elder_pavilion', b.cx + 310, z.tier3.cy - 75, 210, 190, 56); // Phó Tông Chủ Điện
    pushProp('prop_banyan_giant', b.cx - 1040, z.tier3.cy + 20, 164, 174, 52);
    pushProp('prop_peach_giant', b.cx + 1040, z.tier3.cy + 20, 164, 174, 52);

    // 8. TIER 4 ARCHITECTURE: Colossal Đại Điện Chưởng Môn + Tẩm Cung + Twin Dragon Pillars + Đài Cắm Cờ Trấn Phái!
    const pw = Math.round(390 * dormScale);
    const ph = Math.round(310 * dormScale);
    pushProp('sect_master_palace', z.masterPalace.x, z.masterPalace.y, pw, ph, 88);
    pushProp('sect_elder_pavilion', b.cx - 640, z.masterPalace.y + 30, 230, 198, 56); // Tẩm Cung Tông Chủ
    pushProp('sect_library_pavilion', b.cx + 640, z.masterPalace.y + 30, 210, 215, 58); // Bảo Khố Tông Chủ
    // Twin rows of imperial dragon pillars flanking the summit staircase
    for (const dx of [-165, 165]) {
      pushProp('prop_divine_pillar', b.cx + dx, z.yWall34 - 50, 56, 108, 30);
      pushProp('prop_divine_pillar', b.cx + dx, z.yWall34 - 165, 56, 108, 30);
    }

    // Đài Cắm Cờ Trấn Phái on Tier 4 Forecourt!
    if (flag.y >= vTop - 160 && flag.y <= vBottom + 160 && flag.x >= vLeft - 160 && flag.x <= vRight + 160) {
      renderQueue.push({
        y: flag.y + 26,
        draw: () => {
          const sway = Math.sin(now * 3.4 + flag.x * 0.01) * 0.08;
          assets.drawSwayingSprite(ctx, 'sect_claim_flag', flag.x, flag.y + 20, 96, 128, false, sway);
          ctx.save();
          ctx.font = '800 11.5px system-ui, sans-serif';
          ctx.textAlign = 'center';
          const sub = isMine
            ? '[E] Quản Lý Sơn Môn 4 Tầng · Phong Chức · Nâng Cấp'
            : sect.siege_vulnerable
              ? '🚩 Đứng vào Đài Cắm Cờ Tầng 4 đủ 5 phút để định đoạt!'
              : `👑 Chưởng Môn: ${sect.leader_name}`;
          const sw = Math.ceil(ctx.measureText(sub).width) + 18;
          ctx.fillStyle = 'rgba(24, 15, 8, 0.88)';
          ctx.beginPath(); ctx.roundRect(flag.x - sw / 2, flag.y + 30, sw, 20, 5); ctx.fill();
          ctx.fillStyle = sect.siege_vulnerable ? '#fde047' : '#ffe39c';
          ctx.fillText(sub, flag.x, flag.y + 44);
          ctx.restore();
        },
      });
    }

    // 9. Vertical Antique Name Plaques at the entrance of each of the 4 Tiers!
    const plaques = [
      { x: b.cx - 210, y: z.tier1.cy - 60, title: 'Sơn Môn', badge: 'Tầng 1' },
      { x: b.cx - 210, y: z.yWall12 - 75, title: 'Đệ Tử Viện', badge: 'Tầng 2' },
      { x: b.cx - 210, y: z.yWall23 - 75, title: 'Trưởng Lão Viện', badge: 'Tầng 3' },
      { x: b.cx - 240, y: z.yWall34 - 85, title: 'Đại Điện Chưởng Môn', badge: 'Tầng 4' },
    ];
    for (const pl of plaques) {
      if (pl.x < vLeft - 140 || pl.x > vRight + 140 || pl.y < vTop - 100 || pl.y > vBottom + 100) continue;
      renderQueue.push({
        y: pl.y + 90,
        draw: () => drawVerticalTierPlaque(ctx, pl.x, pl.y, pl.title, pl.badge),
      });
    }
  }

  enqueueLivingSectNpcsRender(ctx, [..._sectsById.values()], vLeft, vRight, vTop, vBottom, now, renderQueue);
}
