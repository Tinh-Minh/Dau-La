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
  { id: 'npc_f1', name: 'Lý Thanh Phong', lv: 8, soulIdx: 0, soulName: 'Lam Ngân Thảo', sprite: 'wander_sword_m', daoHanh: 2450, hp: 320, atk: 34, wins: 12, isPlayerSnapshot: false },
  { id: 'npc_f2', name: 'Hàn Tuyết Nhi', lv: 15, soulIdx: 2, soulName: 'Hỏa Phượng Hoàng', sprite: 'wander_sword_f', daoHanh: 4650, hp: 560, atk: 54, wins: 19, isPlayerSnapshot: false },
  { id: 'npc_f3', name: 'Thiết Chùy Bá Vương', lv: 23, soulIdx: 1, soulName: 'Hạo Thiên Chùy', sprite: 'evil_brute', daoHanh: 7400, hp: 920, atk: 78, wins: 27, isPlayerSnapshot: false },
  { id: 'npc_f4', name: 'Bạch Dạ Kiếm Tôn', lv: 34, soulIdx: 0, soulName: 'Lam Ngân Thảo', sprite: 'npc_knight', daoHanh: 11800, hp: 1480, atk: 112, wins: 41, isPlayerSnapshot: false },
  { id: 'npc_f5', name: 'Hỏa Diễm Đan Đế', lv: 48, soulIdx: 2, soulName: 'Hỏa Phượng Hoàng', sprite: 'wander_alchemist', daoHanh: 18200, hp: 2350, atk: 155, wins: 58, isPlayerSnapshot: false },
  { id: 'npc_f6', name: 'Huyền Băng Thánh Tử', lv: 65, soulIdx: 1, soulName: 'Hạo Thiên Chùy', sprite: 'npc_immortal_envoy', daoHanh: 27400, hp: 3800, atk: 215, wins: 74, isPlayerSnapshot: false },
];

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
    const snaps = readJson(ARENA_SNAPSHOTS_KEY, []).filter((s) => s.userId !== excludeUserId);
    const merged = [...snaps, ...NPC_ARENA_MASTERS];
    return merged.sort((a, b) => (a.lv || 1) - (b.lv || 1));
  },

  async recordMatchResult(entry) {
    const hist = readJson(ARENA_HISTORY_KEY, []);
    hist.unshift({ ...entry, ts: Date.now() });
    writeJson(ARENA_HISTORY_KEY, hist.slice(0, 30));
    return { ok: true };
  },

  async getMatchHistory() {
    return readJson(ARENA_HISTORY_KEY, []);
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
