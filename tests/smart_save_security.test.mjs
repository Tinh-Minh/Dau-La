// Comprehensive Node ESM test suite for NRO 100% Online Autosave, Single-Flight Mutex,
// Silent Server-Revision Resync, Session Kick Freeze, Offline Freeze/Reconnect,
// Server-Side 3-Slot Admin Backups, XSS Sanitizer & Legacy v20 Migration.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPlayer } from '../js/entities/player.js';
import { migrateLoadedData, buildSavePayload } from '../js/core/saveSystem.js';
import { escapeHtml, sanitizeEntityName } from '../js/core/sanitize.js';
import { moderateChatMessage } from '../js/services/chatModeration.js';
import {
  PERIODIC_CLOUD_SAVE_MS,
  resetSmartSaveState,
  setSmartSaveRpcTransport,
  setSmartSaveUiHandlers,
  getSmartSaveStatus,
  claimCloudSessionForUser,
  saveLocalSmart,
  saveNowMilestone,
  tickSmartSave,
  syncOnReconnect,
  triggerOfflineDisconnectFreeze,
  listSaveBackups,
  restoreSaveBackupSlot,
} from '../js/core/smartSaveManager.js';

const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); },
  clear: () => { memStore.clear(); },
  key: (i) => [...memStore.keys()][i] ?? null,
  get length() { return memStore.size; },
};

function makeMockG(user = { id: 'u_cloud_1', username: 'hanlap', displayName: 'Hàn Lập', isGuest: false }) {
  const P = createPlayer('Hàn Lập');
  P.lv = 12;
  P.gold = 2500;
  return {
    user,
    P,
    soulIdx: 1,
    gender: 'male',
    appearanceIdx: -1,
    qi: 1, qs: 0, pr: 0, done: 0,
    unlockedCities: [0],
    networkFrozen: false,
    pause: 0,
    say: () => {},
  };
}

function createMockServer() {
  const srv = {
    sessionToken: null,
    saveRevision: 1,
    payload: null,
    backups: new Map(),
    cheatFlags: [],
    forceNextCode: null,
    saveCalls: [],
    claimCount: 0,
  };

  const transport = {
    hasCloudAuth: () => true,
    async claimSession() {
      srv.claimCount++;
      srv.sessionToken = `uuid-session-${srv.claimCount}`;
      return {
        ok: true,
        session_token: srv.sessionToken,
        save_revision: srv.saveRevision,
        payload: srv.payload,
        last_cloud_save_at: new Date().toISOString(),
      };
    },
    async checkSession(sessionToken) {
      if (sessionToken !== srv.sessionToken) {
        return { ok: false, valid: false, code: 'SESSION_REPLACED', error: 'Tài khoản đã được đăng nhập ở nơi khác.' };
      }
      return { ok: true, valid: true, save_revision: srv.saveRevision, payload: srv.payload };
    },
    async smartSave({ sessionToken, expectedRevision, isMilestone, milestoneReason, payload }) {
      srv.saveCalls.push({ sessionToken, expectedRevision, isMilestone, milestoneReason });
      if (srv.forceNextCode) {
        const forced = srv.forceNextCode;
        srv.forceNextCode = null;
        if (forced === 'RATE_LIMITED') return { ok: false, code: 'RATE_LIMITED', retry_after_sec: 4 };
        if (forced === 'SANITY_REJECTED') {
          srv.cheatFlags.push({ code: 'GOLD_SPIKE', gold: payload.P.gold });
          return { ok: false, code: 'SANITY_REJECTED', error: 'Biến động Linh Thạch bất thường.' };
        }
      }
      if (sessionToken !== srv.sessionToken) {
        return { ok: false, code: 'SESSION_REPLACED', error: 'Tài khoản đã được đăng nhập ở nơi khác.' };
      }
      if (expectedRevision !== srv.saveRevision) {
        return {
          ok: false,
          code: 'REVISION_CONFLICT',
          server_revision: srv.saveRevision,
          server_payload: srv.payload,
        };
      }
      if (srv.payload) {
        const slot = ((srv.saveRevision - 1) % 3) + 1;
        srv.backups.set(slot, {
          slot_index: slot,
          save_revision: srv.saveRevision,
          schema_version: 20,
          reason: milestoneReason,
          created_at: new Date(Date.now() + srv.saveRevision * 1000).toISOString(),
          char_name: srv.payload.P.name,
          lv: srv.payload.P.lv,
          gold: srv.payload.P.gold,
          payload: JSON.parse(JSON.stringify(srv.payload)),
        });
      }
      srv.saveRevision += 1;
      srv.payload = JSON.parse(JSON.stringify(payload));
      return { ok: true, save_revision: srv.saveRevision, backed_up: true };
    },
    async listBackups() {
      return {
        ok: true,
        backups: [...srv.backups.values()].map(({ payload: _omit, ...meta }) => meta),
      };
    },
    async restoreBackup(slotIndex, sessionToken) {
      if (sessionToken !== srv.sessionToken) return { ok: false, code: 'SESSION_REPLACED' };
      const b = srv.backups.get(slotIndex);
      if (!b) return { ok: false, code: 'NOT_FOUND' };
      srv.saveRevision += 1;
      srv.payload = JSON.parse(JSON.stringify(b.payload));
      return { ok: true, save_revision: srv.saveRevision, payload: srv.payload };
    },
  };
  return { srv, transport };
}

// 1. Periodic 50s Beat 1 + Instant Golden Milestones Beat 2 (ZERO localStorage save writes!)
{
  resetSmartSaveState();
  memStore.clear();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  setSmartSaveUiHandlers({ onSessionReplaced: () => {}, onApplyPayload: () => {} });

  const G = makeMockG();
  const claim = await claimCloudSessionForUser(G.user, 'PC-Chrome');
  assert.equal(claim.ok, true);
  assert.equal(getSmartSaveStatus().saveRevision, 1);

  const t0 = 1_700_000_000_000;
  saveLocalSmart(G, 'auto', t0);
  assert.equal(getSmartSaveStatus().dirty, true);
  assert.equal(memStore.size, 0, 'saveLocalSmart MUST NOT write character save to localStorage');
  assert.equal(srv.saveCalls.length, 0);

  const r1 = await tickSmartSave(G, t0 + 1000);
  assert.equal(r1.ok, true);
  assert.equal(r1.saveRevision, 2);
  assert.equal(getSmartSaveStatus().dirty, false);

  G.P.gold = 2600;
  saveLocalSmart(G, 'auto', t0 + 10_000);
  const skipRes = await tickSmartSave(G, t0 + 25_000);
  assert.equal(skipRes.skipped, true, 'Periodic sync must wait PERIODIC_CLOUD_SAVE_MS');
  assert.equal(srv.saveCalls.length, 1);

  const r2 = await tickSmartSave(G, t0 + 1000 + PERIODIC_CLOUD_SAVE_MS + 500);
  assert.equal(r2.ok, true);
  assert.equal(r2.saveRevision, 3);

  G.P.lv = 13;
  const m1 = await saveNowMilestone(G, 'breakthrough', { nowMs: t0 + 70_000 });
  assert.equal(m1.ok, true);
  assert.equal(m1.saveRevision, 4);

  G.P.gold = 3400;
  const m2 = await saveNowMilestone(G, 'market_trade', { nowMs: t0 + 75_000 });
  assert.equal(m2.ok, true);
  assert.equal(m2.saveRevision, 5);

  const m3 = await saveNowMilestone(G, 'divine_drop', { nowMs: t0 + 80_000 });
  assert.equal(m3.ok, true);
  assert.equal(m3.saveRevision, 6);
  assert.equal(memStore.size, 0, 'Zero localStorage save writes after milestones');
}

// 2. Rare background server revision bump -> Silent Resync (ZERO REVISION_CONFLICT popup!)
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  setSmartSaveUiHandlers({ onSessionReplaced: () => {}, onApplyPayload: () => {} });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  // Server bumped revision via background market payout (+7499 gold) while session_token is STILL valid
  srv.saveRevision = 9;
  srv.payload = buildSavePayload(G);
  srv.payload.P.gold = 9999;

  G.P.gold = 2500;
  const res = await saveNowMilestone(G, 'map_transition');
  assert.equal(res.ok, true, 'Valid session_token must silently resync revision and succeed without popup');
  assert.equal(res.saveRevision, 10);
  assert.equal(G.P.gold, 9999, 'Background server gold increase must be silently preserved');
}

// 3. SESSION_REPLACED Kick -> Hard Freeze & block ALL further writes
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  let kicked = false;
  let freezeReason = null;
  setSmartSaveUiHandlers({
    onSessionReplaced: () => { kicked = true; },
    onFreezeGameplay: (_g, reason) => { freezeReason = reason; },
  });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user, 'Device-A');
  srv.sessionToken = 'uuid-device-B';

  const rKick = await saveNowMilestone(G, 'breakthrough');
  assert.equal(rKick.ok, false);
  assert.equal(rKick.code, 'SESSION_REPLACED');
  assert.equal(kicked, true);
  assert.equal(freezeReason, 'session_replaced');
  assert.equal(G.networkFrozen, true);
  assert.equal(getSmartSaveStatus().sessionLocked, true);

  const callsBefore = srv.saveCalls.length;
  const rBlocked = await saveNowMilestone(G, 'market_trade');
  assert.equal(rBlocked.blocked, true);
  assert.equal(srv.saveCalls.length, callsBefore, 'Locked session MUST NOT send more Cloud writes');
}

// 4. SANITY_REJECTED & RATE_LIMITED Retry Queue
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  setSmartSaveUiHandlers({ onSessionReplaced: () => {} });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  const t0 = 1_700_000_500_000;

  srv.forceNextCode = 'RATE_LIMITED';
  const rRate = await saveNowMilestone(G, 'forge_enhance', { nowMs: t0 });
  assert.equal(rRate.code, 'RATE_LIMITED');
  assert.equal(getSmartSaveStatus().syncStatus, 'rate_limited');
  const rTooSoon = await tickSmartSave(G, t0 + 1000);
  assert.equal(rTooSoon.skipped, true);
  const rRetry = await tickSmartSave(G, t0 + 5000);
  assert.equal(rRetry.ok, true, 'Queued milestone must succeed after rate-limit cooldown');

  srv.forceNextCode = 'SANITY_REJECTED';
  G.P.gold = 999_999_999;
  const rSanity = await saveNowMilestone(G, 'map_transition', { nowMs: t0 + 10_000 });
  assert.equal(rSanity.ok, false);
  assert.equal(rSanity.code, 'SANITY_REJECTED');
  assert.equal(srv.cheatFlags.length, 1);
}

// 5. Offline Hard Freeze -> Online Reconnect Recovery + Server-Side 3-Slot Admin Backups + Guest Strictly Rejected!
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  let restoredPayload = null;
  setSmartSaveUiHandlers({
    onSessionReplaced: () => {},
    onApplyPayload: (_g, p) => { restoredPayload = p; },
  });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  const t0 = 1_700_001_000_000;
  for (let i = 1; i <= 4; i++) {
    G.P.lv = 10 + i;
    G.P.gold = 1000 * i;
    await saveNowMilestone(G, 'breakthrough', { nowMs: t0 + i * 5000 });
  }
  const bkList = await listSaveBackups(G);
  assert.equal(bkList.ok, true);
  assert.equal(bkList.source, 'cloud');
  assert.equal(bkList.backups.length, 3, 'Server admin backups rotate at 3 slots');

  const rest = await restoreSaveBackupSlot(G, 1);
  assert.equal(rest.ok, true);
  assert.ok(restoredPayload && restoredPayload.P.lv >= 11);

  // Offline event -> IMMEDIATELY freezes gameplay!
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  triggerOfflineDisconnectFreeze(G);
  assert.equal(G.networkFrozen, true, 'Offline must freeze gameplay immediately');
  assert.equal(getSmartSaveStatus().syncStatus, 'disconnected');

  // Online restored -> checkSession succeeds & unfreezes cleanly
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const recon = await syncOnReconnect(G);
  assert.equal(recon.ok, true, 'Reconnect must verify session & unfreeze cleanly');
  assert.equal(G.networkFrozen, false);

  // Guest user strictly rejected by claimCloudSessionForUser & buildSavePayload!
  resetSmartSaveState();
  const guestG = makeMockG({ id: 'guest_offline', username: 'guest', displayName: 'Khách', isGuest: true });
  const guestClaim = await claimCloudSessionForUser(guestG.user);
  assert.equal(guestClaim.ok, false, 'Guest account must be strictly rejected');
  assert.equal(buildSavePayload(guestG), null, 'Guest buildSavePayload must return null');
}

// 6. XSS Sanitization + Legacy v20 Save Migration + SQL RLS Guard
{
  const xssRaw = '<img src=x onerror=alert(1)>Kiếm<script>evil()</script>javascript:void(0)';
  assert.ok(!escapeHtml(xssRaw).includes('<') && !escapeHtml(xssRaw).includes('>'));
  const cleanName = sanitizeEntityName(xssRaw, 'Tu Sĩ', 32);
  assert.ok(!cleanName.includes('<') && !cleanName.includes('script') && !/javascript:/i.test(cleanName));

  const chatRes = moderateChatMessage({ senderId: 'u1', senderName: '<b>Admin</b>', text: '<script>alert(1)</script>Chào đạo hữu' });
  assert.equal(chatRes.ok, true);
  assert.ok(!chatRes.text.includes('<') && !chatRes.text.includes('>'));

  const legacyV20 = migrateLoadedData({
    v: 20,
    P: { name: '<svg onload=alert(1)>LãoTổ', lv: 25, gold: 1200, bag: [], sect: { name: '<b>Hắc Phong</b>' } },
  });
  assert.equal(legacyV20.v, 20);
  assert.ok(!legacyV20.P.name.includes('<') && !legacyV20.P.sect.name.includes('<'));

  const sql2 = fs.readFileSync(new URL('../database/migration_002_smart_save_security.sql', import.meta.url), 'utf8');
  assert.ok(sql2.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql2.includes('REVOKE INSERT, UPDATE, DELETE, TRUNCATE'));
  assert.ok(sql2.includes('REVOKE ALL ON TABLE public.cheat_flags'));
}

console.log('SMART_SAVE_SECURITY_TEST_OK');
