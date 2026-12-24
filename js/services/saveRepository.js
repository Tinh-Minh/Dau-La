// Async Save Repository — 100% Online Server-Authoritative Mode
// ZERO character save data is ever written to localStorage or IndexedDB!
// Provides purgeLegacyLocalSaves() to scrub any old localStorage saves/backups on boot,
// and an in-memory Map adapter strictly for isolated Node unit tests.

import { SAVE_KEY } from '../config/constants.js';

const USER_SAVE_PREFIX = 'dtdl_save_user_';
const LEGACY_BACKUP_PREFIX = 'dtdl_save_backups_v1_';

const _ramOnlyTestSaves = new Map();

export function purgeLegacyLocalSaves() {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const toDelete = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k === SAVE_KEY ||
        k.startsWith(USER_SAVE_PREFIX) ||
        k.startsWith(LEGACY_BACKUP_PREFIX) ||
        k === 'dtdl_users_v1'
      ) {
        toDelete.push(k);
      }
    }
    for (const k of toDelete) {
      try { localStorage.removeItem(k); } catch {}
    }
    return toDelete.length;
  } catch {
    return 0;
  }
}

// Scrub any leftover local save data immediately on module boot
purgeLegacyLocalSaves();

// In-memory only adapter (NEVER writes save data to localStorage/IndexedDB!)
// Replaced in live runtime by HybridSupabaseSaveAdapter in supabaseCloud.js.
export const LocalStorageSaveAdapter = {
  async saveGameState(userId, payload) {
    if (!userId || userId === 'guest_offline') return false;
    _ramOnlyTestSaves.set(String(userId), JSON.parse(JSON.stringify(payload)));
    return true;
  },

  async loadGameState(userId) {
    if (!userId || userId === 'guest_offline') return null;
    const raw = _ramOnlyTestSaves.get(String(userId));
    return raw ? JSON.parse(JSON.stringify(raw)) : null;
  },

  async hasSave(userId) {
    if (!userId || userId === 'guest_offline') return false;
    return _ramOnlyTestSaves.has(String(userId));
  },

  async clearSave(userId) {
    if (!userId) return false;
    _ramOnlyTestSaves.delete(String(userId));
    return true;
  },
};

let activeSaveAdapter = LocalStorageSaveAdapter;

export function setSaveAdapter(adapter) {
  activeSaveAdapter = adapter;
}

export const saveRepository = {
  saveGameState: (userId, payload) => activeSaveAdapter.saveGameState(userId, payload),
  loadGameState: (userId) => activeSaveAdapter.loadGameState(userId),
  hasSave: (userId) => activeSaveAdapter.hasSave(userId),
  clearSave: (userId) => activeSaveAdapter.clearSave(userId),
};
