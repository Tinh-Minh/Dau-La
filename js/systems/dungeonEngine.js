// ============================================================================
// UNIFIED MULTI-FLOOR DUNGEON ENGINE, 2.5D LAYERED RENDERER & WCAG AAA HUD
// (v1.8.10 — 100% Unified Entry: Overworld Portals + 100 Timed-Portal Dungeons)
//
// Zero 1-floor box rooms anywhere in the game:
//   - EVERY dungeon (including overworld portals like Huyệt Động Cổ Lang, Cổ Mộ,
//     Hồn Điện, and all 100 dg_001..dg_100) runs through this multi-floor engine
//     with 8–20 distinct floors, expansive 3600x2000..5400x2800 maps, 4–6 organic
//     connected chambers verified reachable via BFS, 36–100 mobs + 4–12 elites,
//     unique Floor Boss (1..N-1) & Final Boss (N) with 1.5–2.0s Telegraphs,
//     Offscreen-cached 2.5D stonework art & Cream-Gold WCAG AAA HUD!
// ============================================================================

import { spawnDungeonBoss } from '../entities/enemy.js';
import {
  DUNGEONS_100,
  DUNGEONS_100_BY_ID,
  DUNGEON_TIER_SPECS,
  DUNGEON_THEMES,
  BOSS_SPECIAL_SKILLS,
  computeScaledDungeonBossHp,
} from '../data/dungeons100.js';
import {
  createPortalInstance,
  enterPortalInstance,
  requestAdvanceDungeon100Floor,
  requestClaimDungeon100Rewards,
  formatCountdownMMSS,
  getAuthoritativeDungeonCount,
  getSyncedServerNow,
} from './dungeonPortalScheduler.js';
import { getSyncedWorldNowMs, computeAuthoritativeRemainingSec, WORLD_SEED } from '../core/worldClock.js';
import { publishGameNotification, clearGameNotifications } from './notificationBus.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { getMobileHudSafeZone } from '../render/hud.js';
import { escapeHtml } from '../core/sanitize.js';
import {
  computeDeterministicServerEntityPos,
  registerServerFloorTransitionHook,
  registerServerPlayerDownHook,
  claimServerDungeonChest,
  hydrateServerChestsList,
  reportServerDungeonDeath,
  forceExitDungeonOnTimeout,
  changeServerDungeonFloor,
} from './serverDungeonSync.js';

/**
 * Deterministic Boss Arena layout separating Boss Chest & Next/Final Portal by >= 280px (~405px default).
 */
export function computeBossArenaChestAndGateCoords(bossRoom) {
  const cx = Math.round(Number(bossRoom?.cx) || 2980);
  const cy = Math.round(Number(bossRoom?.cy) || 900);
  const chestX = Math.round(cx - 170);
  const chestY = Math.round(cy + 110);
  const gateX = Math.round(cx + 170);
  const gateY = Math.round(cy - 110);
  return {
    chestX,
    chestY,
    gateX,
    gateY,
    distancePx: Math.round(Math.hypot(gateX - chestX, gateY - chestY)),
  };
}

export const MAX_DUNGEON_REVIVES = 3;

let _lastDungeonHudSig = '';
let _dungeonHudTickTimer = null;
let _dungeonHudBoundG = null;

export function hideDungeonHudBar(opts = null) {
  if (_dungeonHudTickTimer) {
    clearInterval(_dungeonHudTickTimer);
    _dungeonHudTickTimer = null;
  }
  _dungeonHudBoundG = null;
  if (typeof document === 'undefined') return;
  const wasInDungeon = document.body?.classList?.contains('in-dungeon');
  document.body?.classList?.remove('in-dungeon');
  if (wasInDungeon && !opts?.preserveBanner) {
    clearGameNotifications();
  }
  const el = document.getElementById('dungeonHudBar');
  if (el && !el.hidden) {
    el.hidden = true;
    _lastDungeonHudSig = '';
  }
}

export function syncDungeonHudBar(G, VW, VH) {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('dungeonHudBar');
  const dg = G?.dungeon;
  const inDg = Boolean(dg && dg.isDungeon100);
  document.body?.classList?.toggle('in-dungeon', inDg);
  if (!el) return null;
  if (!inDg) {
    if (_dungeonHudTickTimer) {
      clearInterval(_dungeonHudTickTimer);
      _dungeonHudTickTimer = null;
    }
    _dungeonHudBoundG = null;
    if (!el.hidden) {
      el.hidden = true;
      _lastDungeonHudSig = '';
    }
    return null;
  }
  // Ensure authoritative 250ms countdown refresh ticker is running (never freezes when rAF throttles!)
  _dungeonHudBoundG = G;
  if (!_dungeonHudTickTimer && typeof setInterval === 'function') {
    _dungeonHudTickTimer = setInterval(() => {
      if (!_dungeonHudBoundG?.dungeon?.isDungeon100) {
        hideDungeonHudBar({ preserveBanner: true });
        return;
      }
      syncDungeonHudBar(
        _dungeonHudBoundG,
        typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280,
        typeof window !== 'undefined' ? (window.innerHeight || 720) : 720
      );
    }, 250);
  }

  const safe = getMobileHudSafeZone(VW, VH, G);
  const isMob = safe.isMob;
  const localAliveMobs = (dg.enemies || []).filter((e) => !e.dead && !e.boss).length;
  const aliveMobs = (dg.isServerAuthoritative && dg.serverInstance && Number.isFinite(Number(dg.serverInstance.mobs_alive)))
    ? Math.max(0, Number(dg.serverInstance.mobs_alive))
    : localAliveMobs;
  const boss = (dg.enemies || []).find((e) => e.boss);
  const bossDead = (dg.isServerAuthoritative && dg.serverInstance && typeof dg.serverInstance.boss_alive === 'boolean')
    ? !dg.serverInstance.boss_alive
    : (!boss || boss.dead);
  // SINGLE-SOURCE SERVER COUNTDOWN (ZERO local elapsed/remaining-- drift!)
  const expMs = Number(dg.expiresAtMs || (dg.serverInstance?.expires_at ? Date.parse(dg.serverInstance.expires_at) : 0)) || (getSyncedServerNow() + 45 * 60 * 1000);
  if (!dg.expiresAtMs) dg.expiresAtMs = expMs;
  const remainingSec = computeAuthoritativeRemainingSec(expMs);
  if (remainingSec <= 0 && !G._dungeonExiting) {
    forceExitDungeonOnTimeout(G, { expired: true, force_exit: true, reason: 'DUNGEON_TIMEOUT' });
    return null;
  }
  const mmss = formatCountdownMMSS(remainingSec * 1000);
  const revLeft = Math.max(0, MAX_DUNGEON_REVIVES - (dg.revivesUsed || 0));
  const tier = dg.dungeonDef?.tier || 1;
  const rawName = String(dg.baseName || dg.name || 'Bí Cảnh');
  const progPct = Math.round(Math.min(100, (dg.floor / Math.max(1, dg.maxFloors)) * 100));
  const maxP = Number(dg.instance?.max_players || dg.dungeonDef?.maxPlayers || 25);
  const authCnt = dg.dungeonDef ? getAuthoritativeDungeonCount(dg.dungeonDef, getSyncedServerNow()) : 0;
  const curP = authCnt > 0 ? authCnt : Math.max(1, Number(dg.instance?.player_count || 1));

  const sig = `${isMob ? 'm' : 'p'}|${dg.floor}/${dg.maxFloors}|${rawName}|${tier}|${curP}/${maxP}|${revLeft}|${mmss}|${aliveMobs}|${bossDead ? 1 : 0}|${dg.isFinalFloor ? 1 : 0}`;
  if (el.hidden) el.hidden = false;

  // Enforce strict safe-zone geometry directly when in mobile so even instant resize/notch/uiScale NEVER clips!
  if (isMob) {
    const maxW = Math.min(356, safe.safeWidth);
    el.style.left = `${safe.safeLeft}px`;
    el.style.right = `${safe.rightInset}px`;
    el.style.maxWidth = `${maxW}px`;
    el.style.width = `${maxW}px`;
    el.style.transform = 'none';
  } else {
    el.style.left = '';
    el.style.right = '';
    el.style.maxWidth = '';
    el.style.width = '';
    el.style.transform = '';
  }

  if (sig !== _lastDungeonHudSig) {
    _lastDungeonHudSig = sig;
    const floorLabel = isMob ? `T${dg.floor}/${dg.maxFloors}` : `Tầng ${dg.floor} / ${dg.maxFloors}`;
    const tierLabel = isMob ? `(B${tier})` : `· Bậc ${tier}`;
    const metaLabel = isMob
      ? `👥${curP}/${maxP} · ❤️${revLeft}/${MAX_DUNGEON_REVIVES} · Còn ${mmss}`
      : `👥 ${curP}/${maxP} người · ❤️ ${revLeft}/${MAX_DUNGEON_REVIVES} · ⏱ Còn ${mmss}`;
    const mobsLabel = isMob ? `Quái: ${aliveMobs}` : `👹 Quái còn: ${aliveMobs}`;
    const bossLabel = bossDead
      ? (dg.isFinalFloor
        ? (isMob ? '🏆 Đã hạ Boss Cuối!' : '🏆 Đã hạ Boss Cuối!')
        : (isMob ? '✨ Boss hạ → Vào Cổng!' : `✨ Đã hạ Boss — Vào Cổng lên Tầng ${dg.floor + 1}!`))
      : (isMob ? 'Boss: Đang giữ' : `👑 ${dg.isFinalFloor ? 'Boss Cuối' : 'Boss Tầng'}: Đang trấn giữ`);

    el.innerHTML = `
      <div class="dhb-row1">
        <span class="dhb-floor">${escapeHtml(floorLabel)}</span>
        <span class="dhb-name">${escapeHtml(rawName)}</span>
        <span class="dhb-tier">${escapeHtml(tierLabel)}</span>
        <span class="dhb-meta">${escapeHtml(metaLabel)}</span>
      </div>
      <div class="dhb-track"><div class="dhb-fill" style="width:${progPct}%"></div></div>
      <div class="dhb-row2">
        <span class="dhb-mobs">${escapeHtml(mobsLabel)}</span>
        <span aria-hidden="true">·</span>
        <span class="dhb-boss${bossDead ? ' cleared' : ''}">${escapeHtml(bossLabel)}</span>
      </div>
    `;
  }
  return safe;
}

// Deterministic fast PRNG (Mulberry32) so every (dungeonId, floorNum) has a unique, reproducible layout!
function makeSeededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// ============================================================================
// 1. UNIFIED OVERWORLD & LEGACY PORTAL DEFINITIONS (ALL >= 8 FLOORS!)
// ============================================================================
const OVERWORLD_PORTAL_UNIFIED = {
  wolf_cave:     { name: 'Huyệt Động Cổ Lang',       tier: 1, floors: 8,  minLv: 10, maxLv: 30,  themeKey: 'beast_forest',  chestTier: 2, isHidden: true,  bossName: 'Cổ Lang Vương Huyết Nguyệt', bossSprite: 'beast_silver_wolf_king' },
  tomb:          { name: 'Cổ Mộ Hồn Thú',            tier: 1, floors: 8,  minLv: 12, maxLv: 35,  themeKey: 'ancient_tomb',  chestTier: 2, isHidden: false, bossName: 'Cổ Mộ Cốt Hoàng Chí Tôn',    bossSprite: 'boss_como' },
  poison_maze:   { name: 'Độc Chướng Mê Cung',       tier: 2, floors: 10, minLv: 24, maxLv: 52,  themeKey: 'poison_valley', chestTier: 2, isHidden: true,  bossName: 'Độc Mẫu Mãng Xà Cổ',        bossSprite: 'beast_python' },
  dragon_palace: { name: 'Long Cung Thủy Đáy',       tier: 2, floors: 10, minLv: 33, maxLv: 62,  themeKey: 'dragon_abyss',  chestTier: 3, isHidden: true,  bossName: 'Bích Ngọc Thủy Long Vương',  bossSprite: 'beast_jade_leviathan' },
  thunder_hall:  { name: 'Lôi Đế Cổ Điện',           tier: 3, floors: 12, minLv: 43, maxLv: 82,  themeKey: 'thunder_pool',  chestTier: 3, isHidden: true,  bossName: 'Lôi Đế Thái Cổ Thần Thú',   bossSprite: 'beast_thunder_sovereign' },
  pyramid:       { name: 'Hoàng Sa Kim Tự Tháp',     tier: 3, floors: 12, minLv: 44, maxLv: 86,  themeKey: 'sword_grave',   chestTier: 3, isHidden: true,  bossName: 'Hoàng Sa Pháp Lão Cự Nhân', bossSprite: 'beast_sand_colossus' },
  hall:          { name: 'Hồn Điện Tổng Đàn',        tier: 3, floors: 12, minLv: 48, maxLv: 92,  themeKey: 'demon_rift',    chestTier: 4, isHidden: false, bossName: 'Hồn Điện Điện Chủ Huyền Minh', bossSprite: 'beast_blood_fiend' },
  blood_cavern:  { name: 'Huyết Hải Ma Quật',        tier: 4, floors: 15, minLv: 56, maxLv: 112, themeKey: 'fire_cavern',   chestTier: 4, isHidden: true,  bossName: 'Huyết Hải Ma Tôn Thức Tỉnh', bossSprite: 'beast_blood_fiend' },
  nether_valley: { name: 'U Minh Hoàng Tuyền Cốc',   tier: 4, floors: 16, minLv: 65, maxLv: 126, themeKey: 'ancient_tomb',  chestTier: 4, isHidden: true,  bossName: 'U Minh Tử Thần Chí Tôn',     bossSprite: 'beast_nether_reaper' },
  ice_palace:    { name: 'Hàn Băng Tuyệt Cung',      tier: 5, floors: 18, minLv: 75, maxLv: 155, themeKey: 'ice_palace',    chestTier: 4, isHidden: true,  bossName: 'Hàn Băng Cự Thần Vương',     bossSprite: 'beast_frost_titan' },
};

const _unifiedDefCache = new Map();

export function resolveUnifiedDungeonDef(id) {
  if (!id) return DUNGEONS_100[0];
  if (DUNGEONS_100_BY_ID[id]) return DUNGEONS_100_BY_ID[id];
  if (_unifiedDefCache.has(id)) return _unifiedDefCache.get(id);

  const cfg = OVERWORLD_PORTAL_UNIFIED[id] || {
    name: `Cổ Bí Cảnh ${id}`,
    tier: 1,
    floors: 8,
    minLv: 10,
    maxLv: 35,
    themeKey: 'ancient_tomb',
    chestTier: 2,
    isHidden: false,
    bossName: 'Thủ Hộ Cổ Vương',
    bossSprite: 'boss_como',
  };
  const spec = DUNGEON_TIER_SPECS[cfg.tier] || DUNGEON_TIER_SPECS[1];
  const theme = DUNGEON_THEMES.find((t) => t.key === cfg.themeKey) || DUNGEON_THEMES[0];

  const floorBosses = [];
  for (let f = 1; f < cfg.floors; f++) {
    const flv = Math.round(cfg.minLv + ((f - 1) / Math.max(1, cfg.floors - 1)) * (cfg.maxLv - cfg.minLv)) + 2;
    floorBosses.push({
      id: `${id}_fb_${f}`,
      floor: f,
      name: `Thủ Vệ Tầng ${f} · ${cfg.name}`,
      lv: flv,
      sprite: theme.bossSprites[f % theme.bossSprites.length],
      specialSkill: cfg.tier >= 2 ? BOSS_SPECIAL_SKILLS.low[f % BOSS_SPECIAL_SKILLS.low.length] : null,
    });
  }

  let specialSkills = [];
  if (cfg.tier === 2) specialSkills = [BOSS_SPECIAL_SKILLS.low[0]];
  else if (cfg.tier === 3) specialSkills = [BOSS_SPECIAL_SKILLS.high[0]];
  else if (cfg.tier === 4) specialSkills = [BOSS_SPECIAL_SKILLS.high[1], BOSS_SPECIAL_SKILLS.divine[0]];
  else if (cfg.tier >= 5) specialSkills = [BOSS_SPECIAL_SKILLS.divine[0], BOSS_SPECIAL_SKILLS.divine[3]];

  const mapDims = getTierMapDims(cfg.tier);
  const def = {
    id,
    seq: 0,
    name: cfg.name,
    tier: cfg.tier,
    tierBadge: spec.badge,
    tierColor: spec.color,
    tierBg: spec.bg,
    maxPlayers: spec.maxPlayers,
    floors: Math.max(8, cfg.floors),
    minLv: cfg.minLv,
    maxLv: cfg.maxLv,
    dailyLimit: spec.dailyLimit,
    mapW: mapDims.w,
    mapH: mapDims.h,
    mobCount: Math.max(40, spec.mobCountMin),
    eliteCount: Math.max(6, spec.eliteCount),
    themeKey: theme.key,
    themeLabel: theme.label,
    element: theme.element,
    bg: theme.bg,
    floorAccent: theme.floor,
    trapType: theme.trap,
    mobSprites: theme.mobSprites,
    chestTier: cfg.chestTier || Math.min(4, cfg.tier + 1),
    isHidden: !!cfg.isHidden,
    mainChestRates: spec.mainChestRates,
    top4to10Rates: spec.top4to10Rates,
    top11to40Rates: spec.top11to40Rates,
    floorBosses,
    finalBoss: {
      id: `${id}_final_boss`,
      name: cfg.bossName,
      title: `${theme.label} · ${spec.name}`,
      element: theme.element,
      lv: cfg.maxLv + cfg.tier * 2,
      baseHp: Math.round(14000 * Math.pow(cfg.tier, 2.05)),
      sprite: cfg.bossSprite,
      auraColor: spec.color,
      specialSkills,
    },
  };
  _unifiedDefCache.set(id, def);
  return def;
}

export function getTierMapDims(tier) {
  if (tier <= 1) return { w: 3600, h: 2000 };
  if (tier === 2) return { w: 4000, h: 2150 };
  if (tier === 3) return { w: 4400, h: 2350 };
  if (tier === 4) return { w: 4900, h: 2550 };
  return { w: 5400, h: 2800 };
}

export function buildUnifiedMultiFloorDungeon(id, floorNum = 1, instance = null, G = null) {
  const def = resolveUnifiedDungeonDef(id);
  let inst = instance;
  if (!inst) {
    const nowMs = getSyncedWorldNowMs();
    const uid = G?.user?.id || 'local_self';
    const pname = G?.P?.name || 'Tu Sĩ';
    const plv = G?.P?.lv || def.minLv;
    inst = createPortalInstance(DUNGEONS_100_BY_ID[id] ? id : 'dg_001', nowMs, `ow_${id}_${Math.floor(nowMs / 1000)}`);
    if (inst) {
      inst.dungeon_id = def.id;
      inst.dungeon_name = def.name;
      inst.tier = def.tier;
      inst.max_players = def.maxPlayers;
      inst.max_floors = def.floors;
      enterPortalInstance(inst, { userId: uid, playerName: pname, lv: plv }, nowMs);
    }
  }
  return buildDungeon100Floor(def, floorNum, inst);
}

// ============================================================================
// 2. PROCEDURAL MULTI-ROOM FLOOR GENERATOR + BFS REACHABILITY GUARANTEE
// ============================================================================
function pointHitsAnyWall(x, y, pad, walls) {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (x + pad > w.x && x - pad < w.x + w.w && y + pad > w.y && y - pad < w.y + w.h) {
      return true;
    }
  }
  return false;
}

/**
 * Coarse-grid BFS Flood-Fill verifying 100% open walkable path from `start` to `goal`.
 */
export function verifyFloorPathBFS(w, h, walls, start, goal, cellSize = 80) {
  const cols = Math.ceil(w / cellSize);
  const rows = Math.ceil(h / cellSize);
  const sc = Math.max(0, Math.min(cols - 1, Math.floor(start.x / cellSize)));
  const sr = Math.max(0, Math.min(rows - 1, Math.floor(start.y / cellSize)));
  const gc = Math.max(0, Math.min(cols - 1, Math.floor(goal.x / cellSize)));
  const gr = Math.max(0, Math.min(rows - 1, Math.floor(goal.y / cellSize)));

  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const cy = r * cellSize + cellSize * 0.5;
    for (let c = 0; c < cols; c++) {
      const cx = c * cellSize + cellSize * 0.5;
      if (pointHitsAnyWall(cx, cy, 22, walls)) blocked[r * cols + c] = 1;
    }
  }
  blocked[sr * cols + sc] = 0;
  blocked[gr * cols + gc] = 0;

  const vis = new Uint8Array(cols * rows);
  const queue = [sr * cols + sc];
  vis[sr * cols + sc] = 1;
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const c = idx % cols;
    const r = (idx - c) / cols;
    if (c === gc && r === gr) return true;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (vis[nIdx] || blocked[nIdx]) continue;
      vis[nIdx] = 1;
      queue.push(nIdx);
    }
  }
  return false;
}

/**
 * Generates a unique, expansive multi-chamber winding floor layout from (WORLD_SEED + dungeonId + floorNum).
 */
function generateFloorArchitecture(dungeonDef, floorNum) {
  const dims = getTierMapDims(dungeonDef.tier);
  const w = Math.max(dims.w, dungeonDef.mapW || 3600);
  const h = Math.max(dims.h, dungeonDef.mapH || 2000);
  const floorSeed = (WORLD_SEED ^ hashStr(dungeonDef.id) ^ Math.imul(floorNum + 17, 2654435761)) >>> 0;
  const rng = makeSeededRng(floorSeed);

  const combatRoomsCount = dungeonDef.tier >= 4 ? 4 : 3;
  const totalRooms = combatRoomsCount + 2; // Start Sanctuary + 3..4 Winding Combat Halls + Grand Boss Arena
  const rooms = [];
  const segW = Math.floor((w - 280) / totalRooms);

  // Room 0: Start Sanctuary (West)
  const startY = Math.round(h * (0.34 + rng() * 0.32));
  const startRoom = {
    idx: 0,
    kind: 'start',
    isStart: true,
    isBoss: false,
    label: 'Sảnh Nhập Cổng',
    x: 80,
    y: Math.max(90, Math.min(h - 620, startY - 260)),
    w: Math.max(520, segW - 30),
    h: 520,
  };
  startRoom.cx = startRoom.x + Math.round(startRoom.w * 0.5);
  startRoom.cy = startRoom.y + Math.round(startRoom.h * 0.5);
  rooms.push(startRoom);

  // Rooms 1..combatRoomsCount: Alternating winding combat halls (distinct per floor!)
  for (let i = 1; i <= combatRoomsCount; i++) {
    const rx = 100 + i * segW + Math.round((rng() - 0.5) * 40);
    const rw = Math.max(580, segW - 20);
    const rh = Math.round(Math.min(h - 260, 740 + rng() * 340));
    const preferHigh = (i + floorNum) % 2 === 0;
    const minY = 96;
    const maxY = h - rh - 96;
    const ry = Math.round(preferHigh
      ? minY + rng() * Math.max(40, (maxY - minY) * 0.35)
      : maxY - rng() * Math.max(40, (maxY - minY) * 0.35));
    rooms.push({
      idx: i,
      kind: 'combat',
      label: `Điện Chiến Đấu ${i}`,
      x: Math.max(80, Math.min(w - rw - 680, rx)),
      y: Math.max(90, Math.min(h - rh - 90, ry)),
      w: rw,
      h: rh,
      cx: 0,
      cy: 0,
    });
    const rm = rooms[rooms.length - 1];
    rm.cx = rm.x + Math.round(rm.w * 0.5);
    rm.cy = rm.y + Math.round(rm.h * 0.5);
  }

  // Final Room: Grand Boss Arena (East)
  const bossW = Math.max(760, Math.round(w * 0.21));
  const bossH = Math.max(920, Math.round(h * 0.54));
  const bossX = w - bossW - 96;
  const bossY = Math.round((h - bossH) * (0.35 + rng() * 0.30));
  const bossRoom = {
    idx: totalRooms - 1,
    kind: 'boss',
    isStart: false,
    isBoss: true,
    label: floorNum >= dungeonDef.floors ? 'Đấu Trường Boss Cuối' : `Đấu Trường Boss Tầng ${floorNum}`,
    x: bossX,
    y: Math.max(96, Math.min(h - bossH - 96, bossY)),
    w: bossW,
    h: bossH,
  };
  bossRoom.cx = bossRoom.x + Math.round(bossRoom.w * 0.5);
  bossRoom.cy = bossRoom.y + Math.round(bossRoom.h * 0.5);
  rooms.push(bossRoom);

  // Winding wide corridors connecting consecutive rooms (L-shaped / S-bend wide passages!)
  const corridors = [];
  const corrW = 280;
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i];
    const b = rooms[i + 1];
    const midX = Math.round((a.cx + b.cx) * 0.5);
    corridors.push({
      x: Math.min(a.cx, midX) - 20,
      y: a.cy - Math.round(corrW / 2),
      w: Math.abs(midX - a.cx) + Math.round(corrW / 2) + 20,
      h: corrW,
    });
    corridors.push({
      x: midX - Math.round(corrW / 2),
      y: Math.min(a.cy, b.cy) - Math.round(corrW / 2),
      w: corrW,
      h: Math.abs(b.cy - a.cy) + corrW,
    });
    corridors.push({
      x: Math.min(midX, b.cx) - Math.round(corrW / 2),
      y: b.cy - Math.round(corrW / 2),
      w: Math.abs(b.cx - midX) + Math.round(corrW / 2) + 20,
      h: corrW,
    });
  }

  // Build clean 2.5D perimeter & chamber divider walls + ornate pillars with torches!
  const walls = [
    { x: 0, y: 0, w, h: 48 },
    { x: 0, y: h - 48, w, h: 48 },
    { x: 0, y: 0, w: 48, h },
    { x: w - 48, y: 0, w: 48, h },
  ];

  // Add architectural stone divider walls between rooms leaving wide central/winding doorways
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i];
    const b = rooms[i + 1];
    const wallX = Math.round((a.x + a.w + b.x) * 0.5) - 32;
    const doorCenterY = Math.round((a.cy + b.cy) * 0.5);
    const doorHalf = 165;
    if (wallX > 260 && wallX < w - 340) {
      const topH = doorCenterY - doorHalf - 48;
      if (topH > 70) {
        walls.push({ x: wallX, y: 48, w: 64, h: topH });
      }
      const botY = doorCenterY + doorHalf;
      const botH = h - 48 - botY;
      if (botH > 70) {
        walls.push({ x: wallX, y: botY, w: 64, h: botH });
      }
    }
  }

  // Ornate interior stone pillars with torches / glowing crystals along chambers & boss arena!
  const pillars = [];
  for (let i = 1; i < rooms.length; i++) {
    const rm = rooms[i];
    const pOffX = Math.round(rm.w * 0.28);
    const pOffY = Math.round(rm.h * 0.30);
    const pts = rm.kind === 'boss'
      ? [
          [rm.cx - pOffX, rm.cy - pOffY],
          [rm.cx + pOffX, rm.cy - pOffY],
          [rm.cx - pOffX, rm.cy + pOffY],
          [rm.cx + pOffX, rm.cy + pOffY],
        ]
      : [
          [rm.cx - pOffX * 0.7, rm.cy - pOffY * 0.7],
          [rm.cx + pOffX * 0.7, rm.cy + pOffY * 0.7],
        ];
    for (const [px, py] of pts) {
      if (!pointHitsAnyWall(px, py, 70, walls)) {
        pillars.push({ x: Math.round(px), y: Math.round(py), r: 30, hasTorch: true });
      }
    }
  }

  const entry = { x: startRoom.x + 190, y: startRoom.cy };
  const exit = { x: startRoom.x + 100, y: startRoom.cy };
  const bossPos = { x: bossRoom.cx + 40, y: bossRoom.cy };

  // Mandatory BFS Path Verification: if any divider wall ever blocked start->boss, widen doorway cleanly!
  if (!verifyFloorPathBFS(w, h, walls, entry, bossPos)) {
    walls.length = 4; // Keep clean outer perimeter guarantee
  }

  return { w, h, floorSeed, rng, rooms, corridors, walls, pillars, entry, exit, bossPos, bossRoom };
}

/**
 * Pure deterministic floor geometry (chambers, walls, corridors, traps, chests).
 * NEVER spawns local monsters or bosses — used by Server-Authoritative Dungeon Sync!
 */
export function buildDungeon100FloorLayout(dungeonDef, floorNum = 1) {
  const arch = generateFloorArchitecture(dungeonDef, floorNum);
  const { w, h, floorSeed, rooms, corridors, walls, pillars, entry, exit, bossPos, bossRoom } = arch;
  const traps = [];
  const combatRooms = rooms.filter((r) => r.kind === 'combat');
  for (let i = 0; i < combatRooms.length; i++) {
    const rm = combatRooms[i];
    for (let k = 0; k < 2; k++) {
      const tx = Math.round(rm.x + rm.w * (0.28 + k * 0.44));
      const ty = Math.round(rm.y + rm.h * (k === 0 ? 0.30 : 0.70));
      if (!pointHitsAnyWall(tx, ty, 64, walls)) {
        traps.push({ x: tx, y: ty, r: 46, cd: 0, type: dungeonDef.trapType || 'fire' });
      }
    }
  }
  const chests = [];
  const baseChestTier = dungeonDef.chestTier || Math.min(4, dungeonDef.tier + 1);
  for (let i = 0; i < Math.min(3, combatRooms.length); i++) {
    const rm = combatRooms[i];
    const cx = Math.round(rm.x + rm.w * (i % 2 === 0 ? 0.22 : 0.78));
    const cy = Math.round(i % 2 === 0 ? rm.y + 92 : rm.y + rm.h - 92);
    if (!pointHitsAnyWall(cx, cy, 48, walls)) {
      chests.push({ x: cx, y: cy, opened: false, tier: baseChestTier, hidden: !!dungeonDef.isHidden });
    }
  }
  return { w, h, floorSeed, rooms, corridors, walls, pillars, entry, exit, bossPos, bossRoom, traps, chests };
}

/**
 * 100% SERVER-AUTHORITATIVE FLOOR BUILDER:
 * Combines pure deterministic chamber geometry with PostgreSQL-authoritative entities & contributions.
 * ZERO local mob spawning, ZERO Chrome-host dependence!
 */
export function buildDungeon100FloorFromServer(dungeonDef, serverState, occupancyInstance = null) {
  const srvInst = serverState?.instance || {};
  const floorNum = Math.max(1, Number(srvInst.current_floor) || 1);
  const maxFloors = Math.max(1, Number(srvInst.max_floors || dungeonDef.floors) || 8);
  const layout = buildDungeon100FloorLayout(dungeonDef, floorNum);
  const isFinalFloor = floorNum >= maxFloors;
  const enemies = Array.isArray(serverState?.entities) ? serverState.entities.filter((e) => e && !e.dead) : [];
  const bossEnt = enemies.find((e) => e.boss);
  const bossMaxHp = bossEnt ? bossEnt.mhp : computeScaledDungeonBossHp(dungeonDef, Math.max(1, occupancyInstance?.player_count || 1));

  const contributions = new Map();
  for (const c of (Array.isArray(serverState?.contributions) ? serverState.contributions : [])) {
    if (!c || !c.user_id) continue;
    contributions.set(String(c.user_id), {
      user_id: String(c.user_id),
      player_name: String(c.player_name || c.character_name || 'Tu Sĩ'),
      damage_dealt: Number(c.damage_dealt) || 0,
      damage_tanked: Number(c.damage_taken ?? c.damage_tanked) || 0,
      healing_done: Number(c.healing_shield_done ?? c.healing_done) || 0,
      support_buff_score: Number(c.support_buff_score) || 0,
      total_score: Number(c.total_score) || 0,
    });
  }

  const playerCount = Math.max(1, Number(occupancyInstance?.player_count || 1));
  const selfPs = serverState?.selfPlayerState || null;
  const revLeft = selfPs != null && Number.isFinite(Number(selfPs.revivesLeft))
    ? Math.max(0, Math.min(MAX_DUNGEON_REVIVES, Number(selfPs.revivesLeft)))
    : MAX_DUNGEON_REVIVES;
  const isSpec = Boolean(selfPs?.isSpectator);
  const arenaCoords = computeBossArenaChestAndGateCoords(layout.bossRoom);
  const bossDeadOnFloor = !bossEnt || srvInst.boss_alive === false;
  const nextGateOpen = !isFinalFloor && Boolean(
    serverState?.nextPortalUnlocked
    || bossDeadOnFloor
    || (Number(srvInst.unlocked_max_floor) > floorNum)
  );
  const finalExitOpen = isFinalFloor && Boolean(
    serverState?.finalExitUnlocked
    || bossDeadOnFloor
    || srvInst.status === 'cleared'
  );
  return {
    id: dungeonDef.id,
    baseName: dungeonDef.name,
    name: `${dungeonDef.name} (Tầng ${floorNum}/${maxFloors})`,
    isDungeon100: true,
    isServerAuthoritative: true,
    serverInstanceId: srvInst.id ? String(srvInst.id) : null,
    serverInstance: srvInst,
    serverCycleKey: String(srvInst.cycle_key || occupancyInstance?.cycleKey || ''),
    spawnX: Number(serverState?.spawnX ?? srvInst.spawn_x ?? layout.entry.x) || layout.entry.x,
    spawnY: Number(serverState?.spawnY ?? srvInst.spawn_y ?? layout.entry.y) || layout.entry.y,
    safeSpawnRadius: Number(serverState?.safeSpawnRadius ?? srvInst.safe_spawn_radius) || 240,
    isHidden: !!dungeonDef.isHidden,
    dungeonDef,
    instance: occupancyInstance,
    floor: floorNum,
    maxFloors,
    unlockedMaxFloor: Math.max(1, Number(serverState?.unlockedMaxFloor ?? srvInst.unlocked_max_floor) || floorNum),
    floorSeed: layout.floorSeed,
    isFinalFloor,
    bossMaxHp,
    w: layout.w,
    h: layout.h,
    bg: dungeonDef.bg,
    floorAccent: dungeonDef.floorAccent,
    themeKey: dungeonDef.themeKey || 'ancient_tomb',
    rooms: layout.rooms,
    corridors: layout.corridors,
    pillars: layout.pillars,
    bossRoom: layout.bossRoom,
    bossChestPos: { x: arenaCoords.chestX, y: arenaCoords.chestY },
    entry: layout.entry,
    // FLOOR-1 LAW: NEVER expose an overworld exit portal inside Floor 1 (nor start room of Floor >= 2)!
    exit: null,
    prevFloorGate: floorNum >= 2
      ? {
          x: layout.exit.x,
          y: layout.exit.y,
          open: true,
          targetFloor: floorNum - 1,
          label: `Cửa Về Tầng ${floorNum - 1}`,
        }
      : null,
    nextFloorGate: !isFinalFloor
      ? {
          x: arenaCoords.gateX,
          y: arenaCoords.gateY,
          open: nextGateOpen,
          targetFloor: floorNum + 1,
          label: `Cửa Xuống Tầng ${floorNum + 1}`,
        }
      : null,
    finalExitGate: isFinalFloor
      ? {
          x: arenaCoords.gateX,
          y: arenaCoords.gateY,
          open: finalExitOpen,
          label: 'Cửa Hoàn Thành Bí Cảnh (Về Thiên Thành)',
        }
      : null,
    walls: layout.walls,
    traps: layout.traps,
    chests: Array.isArray(serverState?.activeChests)
      ? hydrateServerChestsList(serverState.activeChests)
      : [],
    enemies,
    liteRaidMode: playerCount > 8,
    revivesUsed: MAX_DUNGEON_REVIVES - revLeft,
    ghostMode: isSpec,
    leaderboardCollapsed: false,
    expiresAtMs: Number(
      serverState?.expiresAtMs
      ?? (srvInst.expires_at ? Date.parse(srvInst.expires_at) : 0)
    ) || (getSyncedServerNow() + 45 * 60 * 1000),
    startedAtMs: srvInst.floor_started_at ? Date.parse(srvInst.floor_started_at) || getSyncedServerNow() : getSyncedServerNow(),
    floorClearBanner: null,
    transitionFlash: 0.45,
    telegraphs: [],
    contributions,
    killerUserId: null,
    settled: srvInst.status === 'completed' || srvInst.status === 'cleared',
    settlement: null,
  };
}

// Sync floor state cleanly when room floor transitions via manual portal (`N -> N+1` or `N -> N-1`)
registerServerFloorTransitionHook((G, newFloor, serverInst, hydratedNextEntities, topContribs, nextChests = [], extra = {}) => {
  const prevDg = G?.dungeon;
  if (!prevDg || !prevDg.isDungeon100 || !prevDg.dungeonDef) return;
  const goingBack = Number(newFloor) < Number(prevDg.floor);
  const nextDg = buildDungeon100FloorFromServer(
    prevDg.dungeonDef,
    {
      instance: serverInst,
      entities: hydratedNextEntities,
      contributions: topContribs,
      activeChests: nextChests,
      nextPortalUnlocked: extra.nextPortalUnlocked,
      finalExitUnlocked: extra.finalExitUnlocked,
    },
    prevDg.instance
  );
  nextDg.revivesUsed = prevDg.revivesUsed;
  nextDg.ghostMode = prevDg.ghostMode;
  nextDg.expiresAtMs = nextDg.expiresAtMs || prevDg.expiresAtMs;
  nextDg.startedAtMs = prevDg.startedAtMs;
  nextDg.transitionFlash = 0.55;
  nextDg.floorClearBanner = null;
  G.dungeon = nextDg;
  G.E = nextDg.enemies;
  G.B = [];
  G.groundRings = [];
  // When returning `N -> N-1`, spawn safely at Boss Arena center (>= 200px away from Next-Floor Gate so ZERO accidental re-entry!)
  const destX = Number.isFinite(Number(extra.destX))
    ? Number(extra.destX)
    : (goingBack ? nextDg.bossRoom.cx : nextDg.entry.x);
  const destY = Number.isFinite(Number(extra.destY))
    ? Number(extra.destY)
    : (goingBack ? nextDg.bossRoom.cy : nextDg.entry.y);
  if (G.P) {
    G.P.x = destX;
    G.P.y = destY;
  }
  if (G.cam) {
    G.cam.cx = destX;
    G.cam.cy = destY;
  }
  G.syncCompanions?.();
  if (typeof window !== 'undefined') {
    syncDungeonHudBar(G, window.innerWidth || 1280, window.innerHeight || 720);
  }
  audio.playSkill?.();
  publishGameNotification(G, {
    eventKey: `dg_floor_manual:${nextDg.serverInstanceId || nextDg.id}:${newFloor}:${Date.now()}`,
    text: goingBack
      ? `🌀 Đã quay về Tầng ${newFloor}/${nextDg.maxFloors} — [${nextDg.baseName}]!`
      : `🌀 Đã xuống Tầng ${newFloor}/${nextDg.maxFloors} — [${nextDg.baseName}]!`,
    kind: 'info',
    durationMs: 4000,
  });
});

/**
 * Legacy/offline unit-test floor builder (NOT used by online `enterDungeon100Run`).
 */
export function buildDungeon100Floor(dungeonDef, floorNum, instance) {
  const arch = generateFloorArchitecture(dungeonDef, floorNum);
  const { w, h, floorSeed, rng, rooms, corridors, walls, pillars, entry, exit, bossPos, bossRoom } = arch;

  const isFinalFloor = floorNum >= dungeonDef.floors;
  const floorLv = Math.round(
    dungeonDef.minLv + ((floorNum - 1) / Math.max(1, dungeonDef.floors - 1)) * (dungeonDef.maxLv - dungeonDef.minLv)
  );

  // Elemental hazard traps scattered cleanly inside combat chambers
  const traps = [];
  const combatRooms = rooms.filter((r) => r.kind === 'combat');
  for (let i = 0; i < combatRooms.length; i++) {
    const rm = combatRooms[i];
    for (let k = 0; k < 2; k++) {
      const tx = Math.round(rm.x + rm.w * (0.28 + k * 0.44));
      const ty = Math.round(rm.y + rm.h * (k === 0 ? 0.30 : 0.70));
      if (!pointHitsAnyWall(tx, ty, 64, walls)) {
        traps.push({ x: tx, y: ty, r: 46, cd: 0, type: dungeonDef.trapType || 'fire' });
      }
    }
  }

  // Bonus Treasure Chests tucked in side alcoves (2–3 chests per floor!)
  const chests = [];
  const baseChestTier = dungeonDef.chestTier || Math.min(4, dungeonDef.tier + 1);
  for (let i = 0; i < Math.min(3, combatRooms.length); i++) {
    const rm = combatRooms[i];
    const cx = Math.round(rm.x + rm.w * (i % 2 === 0 ? 0.22 : 0.78));
    const cy = Math.round(i % 2 === 0 ? rm.y + 92 : rm.y + rm.h - 92);
    if (!pointHitsAnyWall(cx, cy, 48, walls)) {
      chests.push({ x: cx, y: cy, opened: false, tier: baseChestTier, hidden: !!dungeonDef.isHidden });
    }
  }

  // Dense mob packs (40–100 mobs + 6–14 Elites) strictly inside walkable combat rooms!
  const enemies = [];
  const totalMobs = Math.max(40, Math.min(100, dungeonDef.mobCount || 48));
  const eliteCount = Math.max(6, Math.min(14, dungeonDef.eliteCount || 6));

  for (let i = 0; i < totalMobs; i++) {
    const isElite = i < eliteCount;
    const rm = combatRooms[i % combatRooms.length] || rooms[1] || bossRoom;
    let mx = rm.cx;
    let my = rm.cy;
    for (let tries = 0; tries < 10; tries++) {
      const candX = Math.round(rm.x + 90 + rng() * Math.max(80, rm.w - 180));
      const candY = Math.round(rm.y + 90 + rng() * Math.max(80, rm.h - 180));
      if (!pointHitsAnyWall(candX, candY, 34, walls) && Math.hypot(candX - entry.x, candY - entry.y) > 360) {
        mx = candX;
        my = candY;
        break;
      }
    }
    const mobLv = Math.max(1, Math.round(Number(floorLv) || 1) + (isElite ? 3 : 0));
    const tierScale = 1 + (Math.max(1, Number(dungeonDef.tier) || 1) - 1) * 0.42;
    const mobHp = Math.max(60, Math.round((isElite ? 760 : 260) * (1 + mobLv * 0.14) * tierScale));
    const mobAtk = Math.max(8, Math.round((isElite ? 22 : 12) + mobLv * (isElite ? 1.85 : 1.15) * tierScale));
    const mobDef = Math.max(1, Math.round((isElite ? 5 : 2) + mobLv * 0.28));
    const mobSpd = isElite ? 82 : 70;
    const mobExp = Math.max(12, Math.round((isElite ? 65 : 22) * (1 + mobLv * 0.12)));
    const mobGold = Math.max(4, Math.round(mobExp * 0.35));
    const mobRadius = isElite ? 22 : 16;
    enemies.push({
      id: `${dungeonDef.id}_f${floorNum}_m${i}`,
      t: 'wolf',
      nm: isElite ? `Tinh Anh ${dungeonDef.themeLabel} (Lv.${mobLv})` : `Quái ${dungeonDef.themeLabel} (Lv.${mobLv})`,
      x: mx,
      y: my,
      homeX: mx,
      homeY: my,
      r: mobRadius,
      radius: mobRadius,
      lv: mobLv,
      level: mobLv,
      hp: mobHp,
      mhp: mobHp,
      maxHp: mobHp,
      atk: mobAtk,
      def: mobDef,
      defense: mobDef,
      ar: Math.max(0, Math.floor(mobDef * 0.5)),
      ae: 0,
      sp: mobSpd,
      spd: mobSpd,
      crit: isElite ? 12 : 5,
      res: Math.min(45, Math.round(mobLv * 0.25)),
      elemRes: Math.min(35, Math.round(dungeonDef.tier * 4)),
      xp: mobExp,
      exp: mobExp,
      gold: mobGold,
      gq: Math.max(0, Math.round(mobLv * (isElite ? 5 : 2))),
      gt: 0,
      guardFlash: 0,
      elite: isElite,
      boss: false,
      hostile: true,
      dead: 0,
      cd: 0,
      cm: 0,
      slow: 0,
      hit: 0,
      sprite: dungeonDef.mobSprites[i % dungeonDef.mobSprites.length],
      inDungeon: true,
      dungeon100: true,
      animPhase: (i * 0.7) % 6.28,
    });
  }

  // Unique Floor Boss (floors 1..N-1) OR Unique Final Boss (floor N) in the Grand Boss Arena!
  const participantCount = Math.max(1, instance ? instance.player_count : 1);
  let bossDef;
  let bossHp;
  let specialSkills = [];

  if (isFinalFloor) {
    bossDef = dungeonDef.finalBoss;
    bossHp = computeScaledDungeonBossHp(dungeonDef, participantCount);
    specialSkills = bossDef.specialSkills || [];
  } else {
    const fb = (dungeonDef.floorBosses && dungeonDef.floorBosses[floorNum - 1]) || {
      id: `${dungeonDef.id}_fb_${floorNum}`,
      name: `Thủ Vệ Tầng ${floorNum} (${dungeonDef.name})`,
      lv: floorLv + 4,
      sprite: dungeonDef.mobSprites[0],
      specialSkill: null,
    };
    bossDef = fb;
    bossHp = Math.round(computeScaledDungeonBossHp(dungeonDef, participantCount) * (0.26 + 0.03 * floorNum));
    specialSkills = fb.specialSkill ? [fb.specialSkill] : [];
  }

  const safeBossLv = Math.max(1, Math.round(Number(bossDef.lv) || (floorLv + 5)));
  const safeBossHp = Number.isFinite(bossHp) && bossHp > 0 ? Math.round(bossHp) : Math.max(1200, safeBossLv * 420);
  const safeBossAtk = Math.max(24, Math.round(30 + safeBossLv * 2.6 * (1 + (dungeonDef.tier - 1) * 0.35)));
  const safeBossDef = Math.max(4, Math.round(8 + safeBossLv * 0.45));
  const safeBossExp = Math.max(120, Math.round(safeBossLv * 45 * (isFinalFloor ? 2.2 : 1.0)));
  const safeBossGold = Math.max(40, Math.round(safeBossExp * 0.45));

  const boss = spawnDungeonBoss({
    bossId: bossDef.id,
    name: bossDef.name,
    lv: safeBossLv,
    sprite: bossDef.sprite,
    age: dungeonDef.tier * 20000,
    hpMult: 1.0,
    dungeonId: dungeonDef.id,
    x: bossPos.x,
    y: bossPos.y,
  });
  boss.lv = safeBossLv;
  boss.level = safeBossLv;
  boss.hp = safeBossHp;
  boss.mhp = safeBossHp;
  boss.maxHp = safeBossHp;
  boss.atk = safeBossAtk;
  boss.def = safeBossDef;
  boss.defense = safeBossDef;
  boss.ar = Math.max(0, Math.floor(safeBossDef * 0.5));
  boss.ae = 0;
  boss.sp = Number.isFinite(boss.sp) && boss.sp > 0 ? boss.sp : 92;
  boss.spd = boss.sp;
  boss.crit = isFinalFloor ? 20 : 14;
  boss.res = Math.min(55, Math.round(safeBossLv * 0.35));
  boss.elemRes = Math.min(45, Math.round(dungeonDef.tier * 6));
  boss.xp = safeBossExp;
  boss.exp = safeBossExp;
  boss.gold = safeBossGold;
  boss.r = Number.isFinite(boss.r) && boss.r > 0 ? boss.r : 28;
  boss.radius = boss.r;
  boss.gq = Math.max(0, Math.round(safeBossLv * 8));
  boss.gt = 0;
  boss.guardFlash = 0;
  boss.dead = 0;
  boss.homeX = bossPos.x;
  boss.homeY = bossPos.y;
  boss.inDungeon = true;
  boss.dungeon100 = true;
  boss.isFloorBoss = !isFinalFloor;
  boss.isFinalBoss = isFinalFloor;
  boss.specialSkills = specialSkills;
  boss.specialCd = 4.5;
  boss.nextSkillIdx = 0;
  enemies.push(boss);

  const playerCount = Math.max(1, instance ? instance.player_count : 1);
  const arenaCoords = computeBossArenaChestAndGateCoords(bossRoom);
  return {
    id: dungeonDef.id,
    baseName: dungeonDef.name,
    name: `${dungeonDef.name} (Tầng ${floorNum}/${dungeonDef.floors})`,
    isDungeon100: true,
    isHidden: !!dungeonDef.isHidden,
    dungeonDef,
    instance,
    floor: floorNum,
    maxFloors: dungeonDef.floors,
    floorSeed,
    isFinalFloor,
    bossMaxHp: bossHp,
    w,
    h,
    bg: dungeonDef.bg,
    floorAccent: dungeonDef.floorAccent,
    themeKey: dungeonDef.themeKey || 'ancient_tomb',
    rooms,
    corridors,
    pillars,
    bossRoom,
    bossChestPos: { x: arenaCoords.chestX, y: arenaCoords.chestY },
    entry,
    exit: null,
    prevFloorGate: floorNum >= 2
      ? { x: exit.x, y: exit.y, open: true, targetFloor: floorNum - 1, label: `Cửa Về Tầng ${floorNum - 1}` }
      : null,
    nextFloorGate: !isFinalFloor
      ? { x: arenaCoords.gateX, y: arenaCoords.gateY, open: false, targetFloor: floorNum + 1, label: `Cửa Xuống Tầng ${floorNum + 1}` }
      : null,
    finalExitGate: isFinalFloor
      ? { x: arenaCoords.gateX, y: arenaCoords.gateY, open: false, label: 'Cửa Hoàn Thành Bí Cảnh (Về Thiên Thành)' }
      : null,
    walls,
    traps,
    chests,
    enemies,
    liteRaidMode: playerCount > 8,
    revivesUsed: 0,
    ghostMode: false,
    leaderboardCollapsed: false,
    startedAtMs: getSyncedWorldNowMs(),
    floorClearBanner: null,
    transitionFlash: 0.45,
    telegraphs: [],
    contributions: new Map(),
    killerUserId: null,
    settled: false,
    settlement: null,
  };
}

// ============================================================================
// 3. CONTRIBUTION, 3-REVIVE GHOST SPECTATOR & SEQUENTIAL FLOOR TRANSITION
// ============================================================================
export function recordDungeonContribution(G, { userId, playerName, damageDealt = 0, damageTanked = 0, healingDone = 0, isKillShot = false }) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;
  const uid = userId || G.user?.id || 'local_self';
  let rec = dg.contributions.get(uid);
  if (!rec) {
    rec = { user_id: uid, player_name: playerName || G.P?.name || 'Tu Sĩ', damage_dealt: 0, damage_tanked: 0, healing_done: 0 };
    dg.contributions.set(uid, rec);
  }
  rec.damage_dealt += Number.isFinite(Number(damageDealt)) ? Math.max(0, Math.round(Number(damageDealt))) : 0;
  rec.damage_tanked += Number.isFinite(Number(damageTanked)) ? Math.max(0, Math.round(Number(damageTanked))) : 0;
  rec.healing_done += Number.isFinite(Number(healingDone)) ? Math.max(0, Math.round(Number(healingDone))) : 0;
  if (isKillShot) dg.killerUserId = uid;
}

export function handleDungeon100PlayerDown(G) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !G.P) return false;
  if (dg.isServerAuthoritative) {
    reportServerDungeonDeath(G).catch(() => {});
    return true;
  }
  if (dg.revivesUsed < MAX_DUNGEON_REVIVES) {
    dg.revivesUsed += 1;
    G.P.x = dg.entry.x;
    G.P.y = dg.entry.y;
    G.P.hp = G.P.mhp;
    G.P.mp = G.P.mmp;
    G.P.inv = 3.0;
    G.P.isSpectating = false;
    publishGameNotification(G, {
      eventKey: `dg_respawn:${dg.id}:${dg.floor}:${MAX_DUNGEON_REVIVES - dg.revivesUsed}`,
      text: `✨ Đã hồi sinh tại đầu Tầng ${dg.floor}/${dg.maxFloors}! (Còn ${MAX_DUNGEON_REVIVES - dg.revivesUsed}/${MAX_DUNGEON_REVIVES} lượt)`,
      kind: 'info',
      durationMs: 3600,
    });
    return true;
  }
  dg.ghostMode = true;
  G.P.isSpectating = true;
  G.P.hp = 0;
  G.P.inv = 9999;
  publishGameNotification(G, {
    eventKey: `dg_spectator:${dg.id}`,
    text: '👻 Bạn đã hết 3 lượt hồi sinh — chuyển sang Tiên Hồn Quan Sát (khóa tấn công, giữ nguyên Cống Hiến!).',
    kind: 'warn',
    durationMs: 4800,
  });
  return true;
}

registerServerPlayerDownHook(handleDungeon100PlayerDown);

/**
 * Manual 2-Way Floor Navigation (`N -> N+1` via Next-Floor Gate OR `N -> N-1` via Return Gate).
 * Strictly player-initiated via [E] / click interaction — NEVER auto-triggered!
 */
export async function triggerDungeonFloorChange(G, targetFloor) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || dg._advancing) {
    return { ok: false, code: 'BUSY_OR_NO_DUNGEON' };
  }
  const destFloor = Math.round(Number(targetFloor) || 0);
  if (destFloor < 1) {
    G.say?.('🔒 Tầng 1 không có cửa thoát ra ngoài Đại Lục!', 3.2);
    return { ok: false, code: 'EXIT_PORTAL_DISABLED_ON_FLOOR_1' };
  }
  if (destFloor > dg.maxFloors) {
    return { ok: false, code: 'FLOOR_OUT_OF_RANGE' };
  }
  if (destFloor > dg.floor && !dg.nextFloorGate?.open) {
    G.say?.(`🔒 Cần hạ Boss Tầng ${dg.floor} để mở Cửa Xuống Tầng ${destFloor}!`, 3.2);
    return { ok: false, code: 'FLOOR_LOCKED_BOSS_ALIVE' };
  }

  dg._advancing = true;
  const prevRevives = dg.revivesUsed;
  const prevGhost = dg.ghostMode;
  const prevStartedAt = dg.startedAtMs;
  const prevExpiresAt = dg.expiresAtMs;
  const goingBack = destFloor < dg.floor;

  try {
    if (dg.isServerAuthoritative && dg.serverInstanceId) {
      const nextLayout = buildDungeon100FloorLayout(dg.dungeonDef, destFloor);
      const res = await changeServerDungeonFloor(G, destFloor, nextLayout);
      if (!res || !res.ok || !res.instance) {
        dg._advancing = false;
        if (!res?.expired) G.say?.(res?.error || 'Chưa thể chuyển tầng lúc này.', 3.2);
        return res || { ok: false };
      }
      const nextDg = buildDungeon100FloorFromServer(dg.dungeonDef, res, dg.instance);
      nextDg.revivesUsed = prevRevives;
      nextDg.ghostMode = prevGhost;
      nextDg.startedAtMs = prevStartedAt;
      nextDg.expiresAtMs = res.expiresAtMs || prevExpiresAt;
      nextDg.transitionFlash = 0.55;
      G.dungeon = nextDg;
      G.E = nextDg.enemies;
      G.B = [];
      G.groundRings = [];
      const destX = Number.isFinite(Number(res.destX))
        ? Number(res.destX)
        : (goingBack ? nextDg.bossRoom.cx : nextDg.entry.x);
      const destY = Number.isFinite(Number(res.destY))
        ? Number(res.destY)
        : (goingBack ? nextDg.bossRoom.cy : nextDg.entry.y);
      G.P.x = destX;
      G.P.y = destY;
      if (G.cam) { G.cam.cx = destX; G.cam.cy = destY; }
      G.syncCompanions?.();
      if (typeof window !== 'undefined') {
        syncDungeonHudBar(G, window.innerWidth || 1280, window.innerHeight || 720);
      }
      audio.playSkill?.();
      publishGameNotification(G, {
        eventKey: `dg_change_floor:${nextDg.serverInstanceId}:${destFloor}:${Date.now()}`,
        text: goingBack
          ? `🌀 Đã quay về Tầng ${destFloor}/${nextDg.maxFloors} — kiểm tra lại rương & chiến lợi phẩm!`
          : `🌀 Đã bước xuống Tầng ${destFloor}/${nextDg.maxFloors} — [${nextDg.baseName}]!`,
        kind: 'info',
        durationMs: 4200,
      });
      return { ok: true, floor: destFloor, direction: goingBack ? 'prev' : 'next', dungeon: nextDg };
    }

    // Legacy offline fallback
    const prevContribs = dg.contributions;
    const res = goingBack ? { ok: true } : await requestAdvanceDungeon100Floor(G, dg.instance, dg.floor);
    if (res && res.ok) {
      const nextDg = buildDungeon100Floor(dg.dungeonDef, destFloor, dg.instance);
      nextDg.contributions = prevContribs;
      nextDg.revivesUsed = prevRevives;
      nextDg.ghostMode = prevGhost;
      nextDg.startedAtMs = prevStartedAt;
      nextDg.transitionFlash = 0.55;
      G.dungeon = nextDg;
      G.E = nextDg.enemies;
      G.B = [];
      G.groundRings = [];
      const destX = goingBack ? nextDg.bossRoom.cx : nextDg.entry.x;
      const destY = goingBack ? nextDg.bossRoom.cy : nextDg.entry.y;
      G.P.x = destX;
      G.P.y = destY;
      if (G.cam) { G.cam.cx = destX; G.cam.cy = destY; }
      G.syncCompanions?.();
      audio.playSkill?.();
      return { ok: true, floor: destFloor, direction: goingBack ? 'prev' : 'next', dungeon: nextDg };
    }
    dg._advancing = false;
    G.say?.(res?.error || 'Chưa thể chuyển tầng lúc này.', 3);
    return { ok: false, error: res?.error };
  } catch (err) {
    dg._advancing = false;
    return { ok: false, error: String(err?.message || err) };
  }
}

export async function triggerDungeonNextFloorTransition(G) {
  const dg = G?.dungeon;
  if (!dg || dg.isFinalFloor) return { ok: false };
  return triggerDungeonFloorChange(G, dg.floor + 1);
}

export function tryInteractDungeon100(G) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !G.P) return false;
  // 1. Check Server-Authoritative Single-Owner Chests within 88px FIRST!
  if (dg.isServerAuthoritative && Array.isArray(dg.chests) && dg.chests.length > 0) {
    let bestCh = null;
    let bestD = 88;
    for (const ch of dg.chests) {
      if (!ch || ch.opened || ch.status === 'claimed') continue;
      const d = Math.hypot(G.P.x - ch.x, G.P.y - ch.y);
      if (d <= bestD) {
        bestD = d;
        bestCh = ch;
      }
    }
    if (bestCh) {
      claimServerDungeonChest(G, bestCh).catch(() => {});
      return true;
    }
  }
  // 2. Manual Next-Floor Gate (Boss Room, >= 260px away from Boss Chest!)
  if (dg.nextFloorGate && dg.nextFloorGate.open) {
    if (Math.hypot(G.P.x - dg.nextFloorGate.x, G.P.y - dg.nextFloorGate.y) <= 105) {
      triggerDungeonFloorChange(G, dg.floor + 1);
      return true;
    }
  }
  // 3. Manual Return-to-Previous-Floor Gate (ONLY on Floor >= 2!)
  if (dg.floor >= 2 && dg.prevFloorGate && dg.prevFloorGate.open) {
    if (Math.hypot(G.P.x - dg.prevFloorGate.x, G.P.y - dg.prevFloorGate.y) <= 105) {
      triggerDungeonFloorChange(G, dg.floor - 1);
      return true;
    }
  }
  // 4. Final Floor Completion Gate (ONLY on Final Floor after Final Boss dies!)
  if (dg.isFinalFloor && dg.finalExitGate && dg.finalExitGate.open) {
    if (Math.hypot(G.P.x - dg.finalExitGate.x, G.P.y - dg.finalExitGate.y) <= 105) {
      G.exitDungeon?.(true);
      return true;
    }
  }
  return false;
}

/**
 * Continuous 60 FPS Server-Authoritative Mob Interpolation + Damped Velocity Extrapolation:
 * - Emergency snap ONLY if >= 950px (never snaps when player dashes 300–400px).
 * - Extrapolates `(serverVx, serverVy) * ageSec * 0.6` for up to `0.28s` during `chase`/`return`,
 *   then brakes smoothly at exact `(serverX, serverY)`.
 * - Hard per-frame displacement ceiling `<= 12px/frame` (ZERO pause-then-tele!).
 */
export function stepSmoothServerMobInterpolation(ent, dt = 0.016, nowPerfMs = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
  if (!ent) return { step: 0, dx: 0, dy: 0, dist: 0, isRunning: false };
  const safeDt = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
  const srvX = Number.isFinite(ent.serverX) ? ent.serverX : (Number.isFinite(ent.homeX) ? ent.homeX : ent.x);
  const srvY = Number.isFinite(ent.serverY) ? ent.serverY : (Number.isFinite(ent.homeY) ? ent.homeY : ent.y);
  const rawDist = Math.hypot(srvX - ent.x, srvY - ent.y);

  let step = 0;
  let dx = srvX - ent.x;
  let dy = srvY - ent.y;
  let dist = rawDist;

  if (!ent._posInit || rawDist >= 950) {
    ent.x = srvX;
    ent.y = srvY;
    ent._posInit = true;
    dx = 0; dy = 0; dist = 0;
  } else {
    const ageSec = Math.max(0, (nowPerfMs - (ent.lastServerRecvMs || nowPerfMs)) / 1000);
    const activeMotion = ent.aiState === 'chase' || ent.aiState === 'return';
    const svx = Number(ent.serverVx) || 0;
    const svy = Number(ent.serverVy) || 0;
    let goalX = srvX;
    let goalY = srvY;
    if (activeMotion) {
      // Smoothly saturating lead (`0 -> 0.28s * 0.6`) so mob brakes smoothly instead of moonwalking backwards on brief lag!
      const leadSec = Math.min(ageSec, 0.28) * 0.6;
      goalX = srvX + svx * leadSec;
      goalY = srvY + svy * leadSec;
    }
    dx = goalX - ent.x;
    dy = goalY - ent.y;
    dist = Math.hypot(dx, dy);
    if (dist > 0.75) {
      const baseSpd = Math.max(120, Number(ent.moveSpeed || ent.sp) || 160);
      const stepPx = Math.min(dist, Math.min(12, Math.max(baseSpd * safeDt, dist * 4.2 * safeDt)));
      step = stepPx;
      ent.x += (dx / dist) * stepPx;
      ent.y += (dy / dist) * stepPx;
    }
  }

  ent.visualSpeed = step / safeDt;
  const isRunning = ent.visualSpeed > 8 || ((ent.aiState === 'chase' || ent.aiState === 'return' || ent.aiState === 'leash') && dist > 1.5);
  ent.moving = isRunning;
  if (isRunning) {
    ent.animTime = (ent.animTime || 0) + safeDt;
  }
  if (Math.abs(dx) > 1.2) ent.facingLeft = dx < 0;
  return { step, dx, dy, dist, isRunning };
}

export function updateDungeon100(G, dt) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100 || !G.P) return;
  const P = G.P;

  // HARD TIMEOUT GUARD: auto-kick player cleanly back to Thiên Thành immediately when countdown hits 00:00!
  const authExpMs = Number(dg.expiresAtMs || (dg.serverInstance?.expires_at ? Date.parse(dg.serverInstance.expires_at) : 0));
  if (authExpMs > 0 && computeAuthoritativeRemainingSec(authExpMs) <= 0) {
    forceExitDungeonOnTimeout(G, { expired: true, force_exit: true, reason: 'DUNGEON_TIMEOUT' });
    return;
  }

  if (dg.transitionFlash > 0) dg.transitionFlash = Math.max(0, dg.transitionFlash - dt);
  if (dg.floorClearBanner && dg.floorClearBanner.timer > 0) {
    dg.floorClearBanner.timer = Math.max(0, dg.floorClearBanner.timer - dt);
  }

  const selfUid = G.user?.id || 'local_self';
  if (dg.instance && dg.instance.participants && !dg.instance.participants.has(selfUid)) {
    dg.instance.participants.set(selfUid, {
      user_id: selfUid,
      player_name: P.name || 'Tu Sĩ',
      combat_power_snapshot: Math.max(100, Math.round((P.lv || 1) * 185)),
      damage_dealt: 0, damage_tanked: 0, healing_done: 0, contribution_score: 0,
      revives_used: 0, is_killer: false, joined_at_ms: getSyncedWorldNowMs(),
    });
  }
  if (!dg.contributions.has(selfUid)) {
    dg.contributions.set(selfUid, { user_id: selfUid, player_name: P.name || 'Tu Sĩ', damage_dealt: 0, damage_tanked: 0, healing_done: 0 });
  }

  // Smooth Velocity-Extrapolated + Clamped 60 FPS Interpolation toward Server-Authoritative AI `(serverX, serverY, serverVx, serverVy)`
  // - Emergency snap ONLY if >= 950px (NEVER teleports when player dashes 300–400px!)
  // - Damped velocity extrapolation (`0.6x` up to `0.28s`), smoothly braking at exact `(serverX, serverY)`
  // - Hard per-frame movement cap `<= 12px/frame` (ZERO pause-then-tele!)
  if (dg.isServerAuthoritative) {
    const safeDt = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (let i = 0; i < dg.enemies.length; i++) {
      const ent = dg.enemies[i];
      if (!ent || ent.dead || !ent.isServerAuthoritative) continue;
      if ((ent.jiggleTimer || 0) > 0) {
        ent.jiggleTimer = Math.max(0, ent.jiggleTimer - safeDt);
        if (ent.jiggleTimer === 0) { ent.jiggleX = 0; ent.jiggleY = 0; }
      }
      if ((ent.lungeTimer || 0) > 0) {
        ent.lungeTimer = Math.max(0, ent.lungeTimer - safeDt);
      }
      const stepRes = stepSmoothServerMobInterpolation(ent, safeDt, nowPerf);
      if (stepRes.isRunning) {
        ent._dustCd = (ent._dustCd || 0) - safeDt;
        if (ent._dustCd <= 0 && Array.isArray(G.FX)) {
          ent._dustCd = 0.26;
          const invD = stepRes.dist > 0.1 ? (1 / stepRes.dist) : 0;
          G.FX.push({
            k: 'dust',
            x: ent.x,
            y: ent.y + (ent.r || 16) * 0.72,
            vx: -stepRes.dx * invD * 22,
            vy: -10,
            r: ent.boss ? 4.5 : 3.0,
            c: 'rgba(215,205,185,0.46)',
            life: 0.26,
            m: 0.26,
          });
        }
      }
    }
  }

  const boss = dg.enemies.find((e) => e.boss);
  if (boss && !boss.dead && !dg.ghostMode) {
    const distToBoss = Math.hypot(P.x - boss.x, P.y - boss.y);
    if (distToBoss < 780 && boss.specialSkills && boss.specialSkills.length > 0) {
      boss.specialCd = Math.max(0, (boss.specialCd ?? 4.5) - dt);
      if (boss.specialCd <= 0 && dg.telegraphs.length < 2) {
        const sk = boss.specialSkills[boss.nextSkillIdx % boss.specialSkills.length];
        boss.nextSkillIdx += 1;
        boss.specialCd = dg.dungeonDef.tier >= 5 ? 6.5 : 8.0;
        dg.telegraphs.push({
          id: `tg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          skill: sk,
          x: P.x,
          y: P.y,
          r: sk.radius || 220,
          timer: sk.telegraphSec || 1.8,
          maxTimer: sk.telegraphSec || 1.8,
          color: sk.color || '#ef4444',
          mechanic: sk.mechanic || 'dodge_ring',
        });
        publishGameNotification(G, {
          eventKey: `boss_warn:${boss.id || boss.nm}:${sk.name}`,
          text: `⚠️ [${boss.nm}] chuẩn bị tung [${sk.name}] (${sk.telegraphSec.toFixed(1)}s — ${sk.effectLabel})! Mau né vùng đỏ!`,
          kind: 'warn',
          durationMs: 2600,
        });
      }
    }
  }

  for (let i = dg.telegraphs.length - 1; i >= 0; i--) {
    const tg = dg.telegraphs[i];
    tg.timer -= dt;
    if (tg.timer <= 0) {
      dg.telegraphs.splice(i, 1);
      G.FX.push({ k: 'r', x: tg.x, y: tg.y, r: tg.r, c: tg.color, life: 0.55, m: 0.55 });
      if (!dg.ghostMode && Math.hypot(P.x - tg.x, P.y - tg.y) <= tg.r) {
        const pctDmg = Math.max(18, Math.round(P.mhp * (tg.skill.hpPct || 0.40)));
        recordDungeonContribution(G, { userId: selfUid, damageTanked: pctDmg });
        G.hurtPlayer(pctDmg, boss ? boss.lv : P.lv);
        if (tg.skill.effect === 'stun' || tg.skill.effect === 'freeze') {
          P.shockTimer = Math.max(P.shockTimer || 0, 1.2);
        }
        G.FX.push({ k: 't', x: P.x, y: P.y - 38, txt: `💥 ${tg.skill.name} (${tg.skill.effectLabel})`, c: '#ff5252', life: 1.2, m: 1.2 });
      }
    }
  }

  // Legacy/offline Boss defeat handler: ONLY unlock manual portal — NEVER auto-jump floors!
  if (!dg.isServerAuthoritative && boss && boss.dead) {
    if (!dg.isFinalFloor) {
      if (dg.nextFloorGate && !dg.nextFloorGate.open) {
        dg.nextFloorGate.open = true;
        dg.floorClearBanner = {
          text: `✨ Đã hạ Boss Tầng ${dg.floor}! Hãy nhặt Rương Boss rồi đến Cửa Xuống Tầng ${dg.floor + 1} bấm [E]!`,
          timer: 6.0,
        };
        G.say(dg.floorClearBanner.text, 5.0);
        audio.playLevelUp?.();
      }
    } else if (!dg.settled) {
      dg.settled = true;
      if (dg.finalExitGate) dg.finalExitGate.open = true;
      if (dg.id === 'tomb') G.dungeonsCleared.tomb = true;
      if (dg.id === 'hall') G.dungeonsCleared.hall = true;
      if (dg.isHidden) G.hiddenDungeonsCleared[dg.id] = true;
    }
  }
}

// ============================================================================
// 4. 2.5D RICH THEMED DUNGEON FLOOR RENDERER (OFFSCREEN CANVAS CACHE -> 60 FPS!)
// ============================================================================
const THEME_PALETTES = {
  ancient_tomb:  { voidBg: '#110d17', tileA: '#2c2536', tileB: '#342c40', seam: '#1e1828', moss: 'rgba(84,132,90,0.28)',  wallTop: '#4c415c', wallFace: '#2b2338', wallEdge: '#7b6c94', torch: '#ff9e42', rune: '#a78bfa' },
  fire_cavern:   { voidBg: '#160908', tileA: '#351c17', tileB: '#40221c', seam: '#210f0c', moss: 'rgba(255,94,36,0.28)',  wallTop: '#5e2e24', wallFace: '#361611', wallEdge: '#d96b38', torch: '#ff6d00', rune: '#fb923c' },
  ice_palace:    { voidBg: '#09141f', tileA: '#1d374c', tileB: '#23425c', seam: '#102434', moss: 'rgba(147,232,255,0.26)', wallTop: '#3c6887', wallFace: '#1c3952', wallEdge: '#7dd3fc', torch: '#38bdf8', rune: '#67e8f9' },
  thunder_pool:  { voidBg: '#0e0b1f', tileA: '#262044', tileB: '#2e2752', seam: '#17132c', moss: 'rgba(167,139,250,0.28)', wallTop: '#4a3f7d', wallFace: '#261f47', wallEdge: '#a5b4fc', torch: '#c084fc', rune: '#818cf8' },
  poison_valley: { voidBg: '#0c1611', tileA: '#213328', tileB: '#283d30', seam: '#132018', moss: 'rgba(116,214,128,0.28)', wallTop: '#3b5946', wallFace: '#1e3326', wallEdge: '#6ee7b7', torch: '#4ade80', rune: '#34d399' },
  sword_grave:   { voidBg: '#151314', tileA: '#343036', tileB: '#3d3840', seam: '#201d22', moss: 'rgba(224,186,112,0.24)', wallTop: '#5b5461', wallFace: '#322d36', wallEdge: '#d4b483', torch: '#fbbf24', rune: '#fde047' },
  dragon_abyss:  { voidBg: '#071721', tileA: '#15374a', tileB: '#1b4359', seam: '#0c2330', moss: 'rgba(45,212,191,0.26)', wallTop: '#2a5f78', wallFace: '#143647', wallEdge: '#5eead4', torch: '#2dd4bf', rune: '#38bdf8' },
  sky_ruins:     { voidBg: '#131724', tileA: '#2d354d', tileB: '#36405c', seam: '#1b2030', moss: 'rgba(253,224,71,0.22)', wallTop: '#566287', wallFace: '#2c344d', wallEdge: '#fcd34d', torch: '#fde047', rune: '#93c5fd' },
  beast_forest:  { voidBg: '#0d1911', tileA: '#243a29', tileB: '#2c4632', seam: '#16261a', moss: 'rgba(110,185,96,0.32)', wallTop: '#466149', wallFace: '#243827', wallEdge: '#86efac', torch: '#f59e0b', rune: '#4ade80' },
  demon_rift:    { voidBg: '#170912', tileA: '#341928', tileB: '#3f1f31', seam: '#210e19', moss: 'rgba(244,63,94,0.26)',  wallTop: '#5c2842', wallFace: '#301222', wallEdge: '#fb7185', torch: '#f43f5e', rune: '#e879f9' },
};

let _floorCacheKey = null;
let _floorCacheCanvas = null;

function getBakedDungeonFloorCanvas(dg) {
  if (typeof document === 'undefined') return null;
  const key = `${dg.id}_f${dg.floor}_${dg.floorSeed}`;
  if (_floorCacheKey === key && _floorCacheCanvas) return _floorCacheCanvas;

  // Bake at 0.5x scale (crisp & super memory-light even for 5400x2800 -> 2700x1400 offscreen!)
  const sc = 0.5;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(dg.w * sc);
  cv.height = Math.ceil(dg.h * sc);
  const g = cv.getContext('2d');
  g.scale(sc, sc);

  const pal = THEME_PALETTES[dg.themeKey] || THEME_PALETTES.ancient_tomb;
  const rng = makeSeededRng(dg.floorSeed ^ 0x9E3779B9);

  // 1. Deep void stone backdrop
  g.fillStyle = pal.voidBg;
  g.fillRect(0, 0, dg.w, dg.h);

  // 2. Ancient flagstone masonry floor across entire interior with stone block variation & cracks
  const tile = 96;
  for (let ty = 48; ty < dg.h - 48; ty += tile) {
    for (let tx = 48; tx < dg.w - 48; tx += tile) {
      const alt = (((tx / tile) | 0) + ((ty / tile) | 0)) % 2 === 0;
      g.fillStyle = alt ? pal.tileA : pal.tileB;
      g.fillRect(tx, ty, tile, tile);
      g.strokeStyle = pal.seam;
      g.lineWidth = 2;
      g.strokeRect(tx + 1, ty + 1, tile - 2, tile - 2);
      // Subtle weathered crack or moss patch
      const r = rng();
      if (r < 0.22) {
        g.fillStyle = pal.moss;
        g.beginPath();
        g.ellipse(tx + 24 + rng() * 48, ty + 24 + rng() * 48, 14 + rng() * 20, 8 + rng() * 12, rng() * 3, 0, Math.PI * 2);
        g.fill();
      } else if (r < 0.36) {
        g.strokeStyle = 'rgba(0,0,0,0.28)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(tx + 16, ty + 18);
        g.lineTo(tx + 46, ty + 48);
        g.lineTo(tx + 72, ty + 34);
        g.stroke();
      }
    }
  }

  // 3. Highlighted Chamber Floors & Winding Connecting Corridors (brighter carved temple stone)
  g.save();
  for (const c of (dg.corridors || [])) {
    g.fillStyle = 'rgba(255, 245, 215, 0.06)';
    g.fillRect(c.x, c.y, c.w, c.h);
    g.strokeStyle = 'rgba(218, 188, 120, 0.16)';
    g.lineWidth = 3;
    g.strokeRect(c.x, c.y, c.w, c.h);
  }
  for (const rm of (dg.rooms || [])) {
    g.fillStyle = rm.kind === 'boss' ? 'rgba(255, 214, 102, 0.08)' : 'rgba(255, 248, 224, 0.06)';
    g.beginPath();
    g.roundRect(rm.x, rm.y, rm.w, rm.h, 18);
    g.fill();
    g.strokeStyle = rm.kind === 'boss' ? pal.rune : 'rgba(220, 198, 146, 0.24)';
    g.lineWidth = rm.kind === 'boss' ? 4 : 2.5;
    g.stroke();
  }
  g.restore();

  // 4. Grand Boss Arena Carved Ancient Rune Formation Circle!
  if (dg.bossRoom) {
    const br = dg.bossRoom;
    const rad = Math.min(br.w, br.h) * 0.34;
    g.save();
    const bg = g.createRadialGradient(br.cx, br.cy, 20, br.cx, br.cy, rad * 1.15);
    bg.addColorStop(0, 'rgba(255, 215, 110, 0.14)');
    bg.addColorStop(0.65, 'rgba(130, 70, 210, 0.08)');
    bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(br.cx, br.cy, rad * 1.15, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = pal.rune;
    g.globalAlpha = 0.55;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(br.cx, br.cy, rad, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 2;
    g.setLineDash([14, 10]);
    g.beginPath();
    g.arc(br.cx, br.cy, rad * 0.78, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    // Octagram star lines inside arena
    for (let k = 0; k < 8; k++) {
      const a1 = (k / 8) * Math.PI * 2;
      const a2 = ((k + 3) / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(br.cx + Math.cos(a1) * rad * 0.76, br.cy + Math.sin(a1) * rad * 0.76);
      g.lineTo(br.cx + Math.cos(a2) * rad * 0.76, br.cy + Math.sin(a2) * rad * 0.76);
      g.stroke();
    }
    g.restore();
  }

  // 5. 2.5D Stone Walls with Vertical Front Face, Mortar Bricks, Moss & Ambient Occlusion Floor Shadow!
  for (const wl of (dg.walls || [])) {
    // Soft ambient shadow cast south onto the floor
    g.fillStyle = 'rgba(0, 0, 0, 0.42)';
    g.fillRect(wl.x + 6, wl.y + wl.h, wl.w, 18);

    // Top beveled stone roof cap
    const faceH = Math.min(26, Math.round(wl.h * 0.42));
    g.fillStyle = pal.wallTop;
    g.fillRect(wl.x, wl.y, wl.w, wl.h - faceH);

    // Vertical masonry front face (2.5D depth!)
    g.fillStyle = pal.wallFace;
    g.fillRect(wl.x, wl.y + wl.h - faceH, wl.w, faceH);

    // Carved stone brick joints along wall face
    g.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    g.lineWidth = 2;
    for (let bx = wl.x + 48; bx < wl.x + wl.w; bx += 48) {
      g.beginPath();
      g.moveTo(bx, wl.y + wl.h - faceH);
      g.lineTo(bx, wl.y + wl.h);
      g.stroke();
    }

    // Highlight bevel ridge
    g.strokeStyle = pal.wallEdge;
    g.lineWidth = 2.5;
    g.strokeRect(wl.x + 1, wl.y + 1, wl.w - 2, wl.h - 2);
  }

  _floorCacheKey = key;
  _floorCacheCanvas = cv;
  return cv;
}

/**
 * Full 2.5D Themed Dungeon World Renderer (replaces old flat purple box & grey circles completely!).
 */
export function renderDungeonWorldRich(ctx, G, now, vLeft, vRight, vTop, vBottom) {
  const dg = G?.dungeon;
  if (!dg) return;
  const pal = THEME_PALETTES[dg.themeKey] || THEME_PALETTES.ancient_tomb;

  // 1. Viewport-Culled Blit of Offscreen-Cached 2.5D Floor (blits ONLY visible pixels -> 6x faster!)
  const baked = getBakedDungeonFloorCanvas(dg);
  if (baked) {
    const sc = baked.width / Math.max(1, dg.w);
    const vx0 = Math.max(0, Math.floor(vLeft - 48));
    const vy0 = Math.max(0, Math.floor(vTop - 48));
    const vx1 = Math.min(dg.w, Math.ceil(vRight + 48));
    const vy1 = Math.min(dg.h, Math.ceil(vBottom + 48));
    const vw = vx1 - vx0;
    const vh = vy1 - vy0;
    if (vw > 0 && vh > 0) {
      ctx.drawImage(baked, vx0 * sc, vy0 * sc, vw * sc, vh * sc, vx0, vy0, vw, vh);
    }
  } else {
    ctx.fillStyle = pal.tileA;
    ctx.fillRect(vLeft, vTop, vRight - vLeft, vBottom - vTop);
  }

  // 2. Ornate 2.5D Stone Pillars with Flickering Torches / Glowing Crystals (viewport culled!)
  for (const p of (dg.pillars || [])) {
    if (p.x < vLeft - 140 || p.x > vRight + 140 || p.y < vTop - 140 || p.y > vBottom + 140) continue;
    const flick = 0.85 + Math.sin(now * 9 + p.x * 0.05) * 0.15;
    ctx.save();
    // Warm torchlight pool on dungeon floor
    const lg = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, 130 * flick);
    lg.addColorStop(0, `${pal.torch}44`);
    lg.addColorStop(0.55, `${pal.torch}18`);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 130 * flick, 0, Math.PI * 2);
    ctx.fill();

    // Floor contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 22, 34, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Square carved stone pedestal
    ctx.fillStyle = pal.wallFace;
    ctx.strokeStyle = pal.wallEdge;
    ctx.lineWidth = 2;
    ctx.fillRect(p.x - 24, p.y - 6, 48, 28);
    ctx.strokeRect(p.x - 24, p.y - 6, 48, 28);

    // Fluted 2.5D column shaft rising up
    ctx.fillStyle = pal.wallTop;
    ctx.fillRect(p.x - 16, p.y - 54, 32, 52);
    ctx.strokeRect(p.x - 16, p.y - 54, 32, 52);

    // Flickering Brazier Fire / Glowing Crystal atop pillar
    ctx.fillStyle = pal.torch;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 58, 10 * flick, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 60, 5 * flick, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Animated Elemental Traps (Rune Sigils / Lava Vents / Lightning Arrays — NO flat grey circles!)
  for (const tr of (dg.traps || [])) {
    if (tr.x < vLeft - 80 || tr.x > vRight + 80 || tr.y < vTop - 80 || tr.y > vBottom + 80) continue;
    const pulse = 0.8 + Math.sin(now * 5 + tr.x) * 0.2;
    const trCol = tr.type === 'fire' ? '#ff6d00' : tr.type === 'poison' ? '#4ade80' : tr.type === 'thunder' ? '#818cf8' : tr.type === 'ice' ? '#38bdf8' : '#f59e0b';
    ctx.save();
    const g = ctx.createRadialGradient(tr.x, tr.y, 4, tr.x, tr.y, tr.r);
    g.addColorStop(0, `${trCol}66`);
    g.addColorStop(0.65, `${trCol}24`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, tr.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trCol;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(tr.x, tr.y, tr.r * 0.72, now * 0.8, now * 0.8 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 4. Ornate Single-Owner Treasure & Boss Chests (using actual chest sprites!)
  for (const ch of (dg.chests || [])) {
    if (!ch || ch.opened || ch.status === 'claimed') continue;
    if (ch.x < vLeft - 60 || ch.x > vRight + 60 || ch.y < vTop - 60 || ch.y > vBottom + 60) continue;
    const isBossChest = ch.chestType === 'boss' || ch.chestType === 'main_reward' || Boolean(ch.ownerUserId);
    const cSprite = (isBossChest || ch.tier >= 4) ? 'chest_reward_divine' : ch.tier >= 3 ? 'chest_reward_elite' : 'chest_reward_basic';
    ctx.save();
    assets.drawSprite(ctx, cSprite, ch.x, ch.y, isBossChest ? 54 : 48, isBossChest ? 54 : 48, false, () => {
      ctx.fillStyle = isBossChest ? '#ff8f00' : '#ffb300';
      ctx.fillRect(ch.x - 16, ch.y - 12, 32, 24);
    });
    const isMine = !ch.ownerUserId || String(ch.ownerUserId) === String(G.user?.id || '');
    const lbl = isBossChest
      ? `${isMine ? '👑' : '🔒'} Rương Boss Tầng ${dg.floor} [${String(ch.ownerName || 'Chủ Rương').slice(0, 14)}]`
      : '[E] 🎁 Rương Báu';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const bw = Math.max(76, Math.ceil(ctx.measureText(lbl).width) + 12);
    ctx.fillStyle = isBossChest ? (isMine ? '#FFF8D6' : '#FDE8E8') : '#FFFBE2';
    ctx.strokeStyle = isBossChest ? (isMine ? '#B7791F' : '#A31616') : '#8C5B16';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(ch.x - bw / 2, ch.y - 44, bw, 17, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = isBossChest ? (isMine ? '#7C1D12' : '#991B1B') : '#3B1E06';
    ctx.fillText(lbl, ch.x, ch.y - 32);
    ctx.restore();
  }

  // 5. Return-to-Previous-Floor Portal (ONLY rendered on Floor >= 2! Floor 1 has ZERO exit portal!)
  if (dg.floor >= 2 && dg.prevFloorGate && dg.prevFloorGate.open) {
    const pg = dg.prevFloorGate;
    ctx.save();
    const pulse = 1 + Math.sin(now * 4.2) * 0.08;
    const cyanG = ctx.createRadialGradient(pg.x, pg.y, 10, pg.x, pg.y, 76 * pulse);
    cyanG.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    cyanG.addColorStop(0.55, 'rgba(14, 116, 144, 0.30)');
    cyanG.addColorStop(1, 'rgba(14, 116, 144, 0)');
    ctx.fillStyle = cyanG;
    ctx.beginPath();
    ctx.arc(pg.x, pg.y, 76 * pulse, 0, Math.PI * 2);
    ctx.fill();

    assets.drawSprite(ctx, 'prop_portal', pg.x, pg.y, 92, 92, false, () => {
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(pg.x, pg.y, 28, 0, Math.PI * 2); ctx.fill();
    });
    ctx.font = '800 11.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const backTxt = `🌀 [E] Cửa Về Tầng ${dg.floor - 1}`;
    const ew = Math.ceil(ctx.measureText(backTxt).width) + 16;
    ctx.fillStyle = '#E0F7FA';
    ctx.strokeStyle = '#0E7490';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.roundRect(pg.x - ew / 2, pg.y - 64, ew, 22, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0C4A6E';
    ctx.fillText(backTxt, pg.x, pg.y - 49);
    ctx.restore();
  }

  // 6. Boss Skill Telegraphs + Radiant Golden Next-Floor Teleport Gate + Directional Arrow!
  renderDungeon100World(ctx, G, now);
}

export function renderDungeon100World(ctx, G, now) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;

  // Boss Skill Telegraphs (1.5s–2.0s crimson/purple danger circles)
  for (const tg of (dg.telegraphs || [])) {
    const prog = 1 - Math.max(0, tg.timer / Math.max(0.1, tg.maxTimer));
    ctx.save();
    ctx.fillStyle = `rgba(239, 68, 68, ${(0.16 + prog * 0.28).toFixed(2)})`;
    ctx.strokeStyle = tg.color || '#ff1744';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tg.x, tg.y, Math.max(8, tg.r * prog), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff59d';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`⚠️ ${tg.skill.name} (${Math.max(0, tg.timer).toFixed(1)}s)`, tg.x, tg.y - 6);
    ctx.restore();
  }

  // Radiant Golden Next-Floor Gate OR Final Completion Gate (separated >= 260px from Boss Chest!)
  const activeGoalGate = (dg.nextFloorGate && dg.nextFloorGate.open)
    ? { ...dg.nextFloorGate, isFinal: false }
    : ((dg.finalExitGate && dg.finalExitGate.open) ? { ...dg.finalExitGate, isFinal: true } : null);
  if (activeGoalGate) {
    const g = activeGoalGate;
    ctx.save();
    const pulse = 1 + Math.sin(now * 5.5) * 0.10;
    const radG = ctx.createRadialGradient(g.x, g.y, 12, g.x, g.y, 92 * pulse);
    radG.addColorStop(0, 'rgba(255, 238, 128, 0.72)');
    radG.addColorStop(0.55, 'rgba(245, 158, 11, 0.36)');
    radG.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = radG;
    ctx.beginPath();
    ctx.arc(g.x, g.y, 92 * pulse, 0, Math.PI * 2);
    ctx.fill();

    assets.drawSprite(ctx, 'portal_dungeon_open', g.x, g.y, 110, 110, false, () => {
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(g.x, g.y, 44 * pulse, 0, Math.PI * 2); ctx.stroke();
    });

    const lbl = g.isFinal
      ? '🏆 [E] Cửa Hoàn Thành Bí Cảnh (Về Thiên Thành)'
      : `✨ [E] Cửa Xuống Tầng ${dg.floor + 1}`;
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const lw = Math.ceil(ctx.measureText(lbl).width) + 20;
    ctx.fillStyle = '#FFFBE2';
    ctx.strokeStyle = '#8C5B16';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(g.x - lw / 2, g.y - 76, lw, 24, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7C1D12';
    ctx.fillText(lbl, g.x, g.y - 60);

    // Golden directional arrow floating around player pointing straight to the open Gate!
    if (G.P && Math.hypot(G.P.x - g.x, G.P.y - g.y) > 130) {
      const ang = Math.atan2(g.y - G.P.y, g.x - G.P.x);
      const ax = G.P.x + Math.cos(ang) * 74;
      const ay = G.P.y + Math.sin(ang) * 74;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#7C1D12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-10, -10);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}

// ============================================================================
// 5. CREAM-GOLD WCAG AAA DUNGEON STATUS HUD & COLLAPSIBLE TOP-10 PANEL (PHA 3)
// ============================================================================
export function renderDungeon100Overlay(ctx, G, VW, VH, now) {
  const dg = G?.dungeon;
  if (!dg || !dg.isDungeon100) return;

  // Smooth golden flash when stepping into a new floor
  if (dg.transitionFlash > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 245, 200, ${Math.min(0.65, dg.transitionFlash * 0.9).toFixed(2)})`;
    ctx.fillRect(0, 0, VW, VH);
    ctx.restore();
  }

  const isMob = G.controlMode === 'mobile';

  // A. TOP CREAM-GOLD WCAG AAA DUNGEON STATUS BAR (DOM Safe-Zone Synced: 0px overlap on Mobile 667/800/844 & PC 1280!)
  // Uses single-source server `expiresAtMs` countdown (`Còn XX:XX`)!
  syncDungeonHudBar(G, VW, VH);

  // B. CENTER-SCREEN FLOOR CLEAR BANNER (When Boss Tầng dies!)
  if (dg.floorClearBanner && dg.floorClearBanner.timer > 0) {
    ctx.save();
    const bw = Math.min(VW - 40, 560);
    const bbx = Math.round((VW - bw) / 2);
    const bby = Math.round(VH * 0.24);
    ctx.fillStyle = '#FFFBE2';
    ctx.strokeStyle = '#8C5B16';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(bbx, bby, bw, 38, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7C1D12';
    ctx.font = '800 13.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(dg.floorClearBanner.text, VW / 2, bby + 24, bw - 20);
    ctx.restore();
  }

  // C. COMPACT COLLAPSIBLE LIVE TOP-10 CONTRIBUTION HUD (Strictly below Minimap & above Mobile Skill Cluster!)
  // On PC wide (>= 1024px), Top Cống Hiến is integrated inside the right-side #pcRightDock -> zero duplicate box overlap!
  if (!isMob && VW >= 1024) {
    G._dungeonLbToggleRect = null;
    return;
  }
  ctx.save();
  const compactMob = isMob && (VH <= 380 || VW <= 700);
  const mmSizeEst = isMob
    ? (compactMob ? Math.round(Math.max(72, Math.min(78, VH * 0.19))) : Math.round(Math.max(72, Math.min(88, VH * 0.195))))
    : 112;
  const boxW = isMob ? (compactMob ? 168 : 186) : 236;
  const x = VW - boxW - (isMob ? 10 : 12);
  const y = isMob ? (8 + mmSizeEst + 6) : 206;

  // Compute safe vertical room above bottom-right mobile combat cluster (#R) so Top Cống Hiến NEVER overlaps s5/s6/Khinh!
  const skEst = compactMob ? 34 : Math.round(Math.max(36, Math.min(42, VH * 0.098)));
  const rTopY = isMob ? (VH - (8 + Math.round(skEst * 3.4 + 54))) : (VH - 120);
  const availH = Math.max(36, rTopY - y - 8);
  const maxRowsByRoom = Math.max(0, Math.floor((availH - 42) / 15));

  const inst = dg.instance;
  const maxP = Number(inst?.max_players || dg.dungeonDef?.maxPlayers || 25);
  const authCnt = dg.dungeonDef ? getAuthoritativeDungeonCount(dg.dungeonDef, getSyncedServerNow()) : 0;
  const liveCnt = authCnt > 0 ? authCnt : Math.max(1, Number(inst?.player_count || 1));
  if (inst) inst.player_count = liveCnt;
  const gateOpen = inst && inst.status === 'open_recruiting';
  const gateTxt = gateOpen
    ? `Cổng mở ${formatCountdownMMSS(inst.gate_closes_at_ms - getSyncedServerNow())} (${liveCnt}/${maxP} người)`
    : `Đang chinh chiến (${liveCnt}/${maxP} người)`;

  const sorted = [...(dg.contributions?.values() || [])]
    .map((c) => ({
      ...c,
      score: Number(c.total_score) > 0
        ? Number(c.total_score)
        : (c.damage_dealt + Math.floor(c.damage_tanked * 0.25) + Math.floor(c.healing_done * 0.35)),
    }))
    .sort((a, b) => b.score - a.score);
  const maxMobRows = Math.min(isMob ? 3 : 6, maxRowsByRoom);
  const showRows = dg.leaderboardCollapsed ? [] : sorted.slice(0, maxMobRows);
  const boxH = Math.min(availH, 38 + showRows.length * 15 + (dg.liteRaidMode && availH >= 56 ? 14 : 0));

  ctx.fillStyle = 'rgba(255, 251, 226, 0.94)';
  ctx.strokeStyle = '#A88032';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#3B1E06';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`🏆 Top Cống Hiến ${dg.leaderboardCollapsed ? '▸' : '▾'}`, x + 8, y + 15);
  G._dungeonLbToggleRect = { x, y, w: boxW, h: 22 };

  ctx.fillStyle = gateOpen ? '#146630' : '#4D391F';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText(gateTxt, x + 8, y + 30);

  let cy = y + 44;
  if (dg.liteRaidMode) {
    ctx.fillStyle = '#104B8C';
    ctx.font = '700 9.5px system-ui, sans-serif';
    ctx.fillText('⚡ Lite Raid Mode (40 ng)', x + 8, cy);
    cy += 15;
  }

  ctx.font = '700 10.5px system-ui, sans-serif';
  for (let i = 0; i < showRows.length; i++) {
    const r = showRows[i];
    ctx.fillStyle = i < 3 ? '#7C1D12' : '#1D1409';
    ctx.fillText(`#${i + 1} ${r.player_name.slice(0, 12)}`, x + 8, cy);
    ctx.textAlign = 'right';
    ctx.fillText(`${r.score.toLocaleString('vi-VN')} CH`, x + boxW - 8, cy);
    ctx.textAlign = 'left';
    cy += 16;
  }
  ctx.restore();
}
