// Async Save Repository with per-userId isolated LocalStorageAdapter
// Ready to swap to ApiDatabaseAdapter (matching database/schema_draft.sql)

import { SAVE_KEY } from '../config/constants.js';

const USER_SAVE_PREFIX = 'dtdl_save_user_';

function keyFor(userId) {
  if (!userId || userId === 'guest_offline') return `${USER_SAVE_PREFIX}guest_offline`;
  return `${USER_SAVE_PREFIX}${userId}`;
}

export const LocalStorageSaveAdapter = {
  async saveGameState(userId, payload) {
    try {
      const k = keyFor(userId);
      localStorage.setItem(k, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  },

  async loadGameState(userId) {
    try {
      const k = keyFor(userId);
      let raw = localStorage.getItem(k);
      // Backward compatibility: migrate legacy single-slot save into guest_offline once
      if (!raw && (!userId || userId === 'guest_offline')) {
        const legacy = localStorage.getItem(SAVE_KEY);
        if (legacy) {
          raw = legacy;
          localStorage.setItem(k, legacy);
        }
      }
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async hasSave(userId) {
    try {
      const k = keyFor(userId);
      if (localStorage.getItem(k)) return true;
      if (!userId || userId === 'guest_offline') {
        return !!localStorage.getItem(SAVE_KEY);
      }
      return false;
    } catch {
      return false;
    }
  },

  async clearSave(userId) {
    try {
      localStorage.removeItem(keyFor(userId));
      if (!userId || userId === 'guest_offline') {
        localStorage.removeItem(SAVE_KEY);
      }
      return true;
    } catch {
      return false;
    }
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
