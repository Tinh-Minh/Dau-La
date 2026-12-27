// Async Arena Service: NPC Masters + Real Saved Account Snapshots + Dynamic Betting Odds + Match History
import { realmLabel } from '../config/constants.js';
import { computeDaoHanh } from '../entities/player.js';

const ARENA_SNAPSHOTS_KEY = 'dtdl_arena_fighters_v1';
const ARENA_HISTORY_KEY = 'dtdl_arena_history_v1';

const memStore = new Map();
function sGet(k) {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(k);
  } catch { /* ignore */ }
  return memStore.has(k) ? memStore.get(k) : null;
}
function sSet(k, v) {
  try {
    if (typeof localStorage !== 'undefined') { localStorage.setItem(k, v); return; }
  } catch { /* ignore */ }
  memStore.set(k, v);
}

function readJson(k, def) {
  try {
    const raw = sGet(k);
    return raw ? JSON.parse(raw) : def;
  } catch {
    return def;
  }
}
function writeJson(k, val) {
  sSet(k, JSON.stringify(val));
}

export const NPC_ARENA_MASTERS = [
  { id: 'npc_arena_master', name: 'Chủ Lôi Đài Thiên Thành (NPC Cao Thủ)', lv: 25, soulIdx: 3, soulName: 'Thất Sát Kiếm', sprite: 'npc_arena_master', daoHanh: 8800, hp: 1650, atk: 96, physicalDef: 24, magicDef: 20, wins: 52, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f1', name: 'Lý Thanh Phong (NPC Cao Thủ)', lv: 10, soulIdx: 0, soulName: 'Lam Ngân Thảo', sprite: 'wander_sword_m', daoHanh: 2650, hp: 460, atk: 38, physicalDef: 10, magicDef: 10, wins: 12, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f2', name: 'Hàn Tuyết Nhi (NPC Cao Thủ)', lv: 18, soulIdx: 2, soulName: 'Hỏa Phượng Hoàng', sprite: 'wander_sword_f', daoHanh: 5200, hp: 820, atk: 62, physicalDef: 14, magicDef: 18, wins: 19, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f3', name: 'Thiết Chùy Bá Vương (NPC Cao Thủ)', lv: 30, soulIdx: 1, soulName: 'Hạo Thiên Chùy', sprite: 'evil_brute', daoHanh: 9800, hp: 1980, atk: 110, physicalDef: 30, magicDef: 20, wins: 27, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f4', name: 'Bạch Dạ Kiếm Tôn (NPC Cao Thủ)', lv: 45, soulIdx: 6, soulName: 'Thất Sát Kiếm', sprite: 'npc_knight', daoHanh: 16800, hp: 3200, atk: 162, physicalDef: 38, magicDef: 32, wins: 41, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f5', name: 'Hỏa Diễm Đan Đế (NPC Cao Thủ)', lv: 62, soulIdx: 22, soulName: 'Dược Vương Cốc', sprite: 'wander_alchemist', daoHanh: 26400, hp: 5100, atk: 228, physicalDef: 48, magicDef: 56, wins: 58, isPlayerSnapshot: false, isNpcMaster: true },
  { id: 'npc_f6', name: 'Huyền Băng Thánh Tử (NPC Cao Thủ)', lv: 82, soulIdx: 7, soulName: 'Hàn Băng Tuyết Cung', sprite: 'npc_immortal_envoy', daoHanh: 39600, hp: 7800, atk: 315, physicalDef: 64, magicDef: 68, wins: 74, isPlayerSnapshot: false, isNpcMaster: true },
];

export function isClonedPlaceholderBot(f) {
  if (!f || typeof f !== 'object') return true;
  const hp = Number(f.hp) || 0;
  const atk = Number(f.atk) || 0;
  // Filter out legacy cloned bot rows stuck at exact HP=332 / ATK=25
  if (hp === 332 && atk === 25) return true;
  if (!f.name || String(f.name).trim() === '' || /^undefined$/i.test(String(f.name).trim())) return true;
  return false;
}

export function normalizeArenaHistoryEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const mode = raw.type || raw.mode || (raw.match ? 'bet' : 'duel');
  const cleanName = (v, fb) => {
    const s = String(v == null ? '' : v).trim();
    return (!s || s === 'undefined' || s === 'null') ? fb : s;
  };
  const pA = cleanName(raw.player ?? raw.fighterA ?? raw.fighter_a_name, 'Tu Sĩ');
  const pB = cleanName(raw.opponent ?? raw.targetName ?? raw.bossName ?? raw.fighterB ?? raw.fighter_b_name, 'Chủ Lôi Đài Thiên Thành');
  const winner = cleanName(raw.winner ?? raw.winner_name, raw.won ? pA : pB);
  const won = typeof raw.won === 'boolean' ? raw.won : (winner === pA);
  const match = cleanName(raw.match, `${pA} vs ${pB}`);
  return {
    type: mode === 'bet' ? 'bet' : 'duel',
    mode: mode === 'bet' ? 'bet' : 'duel',
    player: pA,
    opponent: pB,
    fighterA: pA,
    fighterB: pB,
    match,
    winner,
    won,
    wager: Number(raw.wager ?? raw.wager_gold) || 0,
    betAmt: Number(raw.betAmt ?? raw.wager ?? raw.wager_gold) || 0,
    payout: Number(raw.payout ?? raw.payout_gold) || 0,
    ts: Number(raw.ts) || Date.now(),
  };
}

// Dynamic odds based on Dao Hanh power gap (e.g. favorite 1.35x vs underdog 2.65x)
export function computeArenaOdds(fA, fB) {
  const pA = Math.max(500, fA.daoHanh || fA.lv * 320);
  const pB = Math.max(500, fB.daoHanh || fB.lv * 320);
  const probA = Math.max(0.24, Math.min(0.76, pA / (pA + pB)));
  const probB = 1 - probA;
  // 5% house margin
  const oddsA = Math.max(1.20, Math.min(3.80, Math.round((0.95 / probA) * 100) / 100));
  const oddsB = Math.max(1.20, Math.min(3.80, Math.round((0.95 / probB) * 100) / 100));
  return { oddsA, oddsB, probA, probB };
}

export function maxBetForLevel(lv = 1) {
  return Math.min(10000, Math.max(150, lv * 60));
}

export const LocalStorageArenaAdapter = {
  async registerPlayerSnapshot({ userId, displayName, P, soulIdx, soulName, sprite }) {
    if (!userId || !P) return { ok: false };
    const list = readJson(ARENA_SNAPSHOTS_KEY, []);
    const snap = {
      id: `snap_${userId}`,
      userId,
      name: `${P.name || displayName} (Người Chơi)`,
      lv: P.lv,
      realm: realmLabel(P.lv),
      soulIdx: soulIdx || 0,
      soulName: soulName || 'Lam Ngân Thảo',
      sprite: sprite || 'wander_sword_m',
      daoHanh: computeDaoHanh(P),
      hp: Math.max(200, P.mhp || 250),
      atk: Math.max(25, Math.round(18 + P.lv * 3.5 + (P.we || 0))),
      wins: 0,
      isPlayerSnapshot: true,
      updatedAt: Date.now(),
    };
    const idx = list.findIndex((x) => x.userId === userId);
    if (idx >= 0) {
      snap.wins = list[idx].wins || 0;
      list[idx] = snap;
    } else {
      list.push(snap);
    }
    writeJson(ARENA_SNAPSHOTS_KEY, list);
    return { ok: true, snapshot: snap };
  },

  async listFighters(excludeUserId = null) {
    const snaps = readJson(ARENA_SNAPSHOTS_KEY, [])
      .filter((s) => s && s.userId !== excludeUserId && !isClonedPlaceholderBot(s));
    const realPlayers = snaps.sort((a, b) => (b.daoHanh || 0) - (a.daoHanh || 0));
    const npcs = NPC_ARENA_MASTERS.slice().sort((a, b) => (a.lv || 1) - (b.lv || 1));
    return [...realPlayers, ...npcs];
  },

  async recordMatchResult(entry) {
    const clean = normalizeArenaHistoryEntry(entry);
    if (!clean) return { ok: false };
    const hist = readJson(ARENA_HISTORY_KEY, []);
    hist.unshift(clean);
    writeJson(ARENA_HISTORY_KEY, hist.slice(0, 30));
    return { ok: true, entry: clean };
  },

  async getMatchHistory() {
    const raw = readJson(ARENA_HISTORY_KEY, []);
    return raw.map(normalizeArenaHistoryEntry).filter(Boolean);
  },
};

let activeAdapter = LocalStorageArenaAdapter;
export function setArenaAdapter(adapter) { activeAdapter = adapter; }

export const arenaService = {
  registerPlayerSnapshot: (p) => activeAdapter.registerPlayerSnapshot(p),
  listFighters: (ex) => activeAdapter.listFighters(ex),
  recordMatchResult: (e) => activeAdapter.recordMatchResult(e),
  getMatchHistory: () => activeAdapter.getMatchHistory(),
};
