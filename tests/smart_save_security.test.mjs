// Comprehensive Node ESM test suite for Smart Hybrid Save, Session Lock,
// Revision Conflict Guard, Rate Limiting, Sanity Check, Offline Auto-Sync,
// 3-Slot Rotating Backups (Cloud & Guest), XSS Sanitizer & Legacy v20 Migration.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPlayer } from '../js/entities/player.js';
import { migrateLoadedData, buildSavePayload } from '../js/core/saveSystem.js';
import { escapeHtml, sanitizeUserText, sanitizeEntityName } from '../js/core/sanitize.js';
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
  acceptServerConflictSave,
  listSaveBackups,
  restoreSaveBackupSlot,
} from '../js/core/smartSaveManager.js';

// Clean in-memory localStorage mock for Node ESM
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); },
  clear: () => { memStore.clear(); },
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
    say: () => {},
  };
}

// Stateful Mock Server replicating exact migration_002_smart_save_security.sql contracts
function createMockServer() {
  const srv = {
    sessionToken: null,
    saveRevision: 1,
    payload: null,
    backups: new Map(), // slot 1..3 -> entry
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
        return { ok: false, code: 'SESSION_REPLACED', error: 'Phiên bị thay thế bởi thiết bị khác.' };
      }
      if (expectedRevision !== srv.saveRevision) {
        return {
          ok: false,
          code: 'REVISION_CONFLICT',
          server_revision: srv.saveRevision,
          server_payload: srv.payload,
        };
      }
      // Rotate 3-slot backup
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

// =========================================================================
// 1. Periodic 60s Save + Instant Golden Milestones (breakthrough, market_trade, divine_drop)
// =========================================================================
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  setSmartSaveUiHandlers({ onSessionReplaced: () => {}, onRevisionConflict: () => {}, onApplyPayload: () => {} });

  const G = makeMockG();
  const claim = await claimCloudSessionForUser(G.user, 'PC-Chrome');
  assert.equal(claim.ok, true);
  assert.equal(getSmartSaveStatus().saveRevision, 1);

  // Instant local save marks dirty, does NOT hit Cloud before 60s
  const t0 = 1_700_000_000_000;
  await saveLocalSmart(G, 'auto', t0);
  assert.equal(getSmartSaveStatus().dirty, true);
  assert.equal(srv.saveCalls.length, 0);

  // First periodic tick syncs cleanly (rev 1 -> 2)
  const r1 = await tickSmartSave(G, t0 + 1000);
  assert.equal(r1.ok, true);
  assert.equal(r1.saveRevision, 2);
  assert.equal(getSmartSaveStatus().dirty, false);

  // Dirty again at +10s -> tick BEFORE 60s must skip!
  G.P.gold = 2600;
  await saveLocalSmart(G, 'auto', t0 + 10_000);
  const skipRes = await tickSmartSave(G, t0 + 25_000);
  assert.equal(skipRes.skipped, true, 'Periodic cloud sync must wait 60s');
  assert.equal(srv.saveCalls.length, 1);

  // Tick AFTER 60s -> syncs cleanly (rev 2 -> 3)
  const r2 = await tickSmartSave(G, t0 + 1000 + PERIODIC_CLOUD_SAVE_MS + 500);
  assert.equal(r2.ok, true);
  assert.equal(r2.saveRevision, 3);

  // Instant Golden Milestones (breakthrough -> market_trade -> divine_drop) fire immediately!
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
  assert.equal(srv.saveCalls[srv.saveCalls.length - 1].isMilestone, true);
  assert.equal(srv.saveCalls[srv.saveCalls.length - 1].milestoneReason, 'divine_drop');
}

// =========================================================================
// 2. REVISION_CONFLICT Guard (NEVER overwrites newer Cloud save!)
// =========================================================================
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  let conflictNotified = null;
  let appliedPayload = null;
  setSmartSaveUiHandlers({
    onSessionReplaced: () => {},
    onRevisionConflict: (_g, c) => { conflictNotified = c; },
    onApplyPayload: (_g, p) => { appliedPayload = p; },
  });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  // Server advances independently (simulating newer cloud revision #9 with 9999 gold)
  srv.saveRevision = 9;
  srv.payload = buildSavePayload(G);
  srv.payload.P.gold = 9999;

  G.P.gold = 123; // stale local state
  const res = await saveNowMilestone(G, 'manual_save');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'REVISION_CONFLICT');
  assert.equal(srv.payload.P.gold, 9999, 'Newer cloud save MUST NEVER be overwritten!');
  assert.ok(conflictNotified && conflictNotified.serverRevision === 9);
  assert.equal(getSmartSaveStatus().syncStatus, 'revision_conflict');

  // Adopting newer server save resolves conflict cleanly
  const accepted = await acceptServerConflictSave(G);
  assert.equal(accepted, true);
  assert.equal(getSmartSaveStatus().saveRevision, 9);
  assert.equal(appliedPayload.P.gold, 9999);
}

// =========================================================================
// 3. SESSION_REPLACED Kick (immediately halts ALL further Cloud writes!)
// =========================================================================
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  let kicked = false;
  setSmartSaveUiHandlers({
    onSessionReplaced: () => { kicked = true; },
    onRevisionConflict: () => {},
    onApplyPayload: () => {},
  });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user, 'Device-A');
  // Device B logs in and invalidates Device A's session_token on server!
  srv.sessionToken = 'uuid-device-B';

  const rKick = await saveNowMilestone(G, 'breakthrough');
  assert.equal(rKick.ok, false);
  assert.equal(rKick.code, 'SESSION_REPLACED');
  assert.equal(kicked, true);
  assert.equal(getSmartSaveStatus().sessionLocked, true);

  // Subsequent save attempts MUST be blocked client-side (0 extra RPC calls!)
  const callsBefore = srv.saveCalls.length;
  const rBlocked = await saveNowMilestone(G, 'market_trade');
  assert.equal(rBlocked.blocked, true);
  assert.equal(srv.saveCalls.length, callsBefore, 'Locked session MUST NOT send more Cloud writes');
}

// =========================================================================
// 4. SANITY_REJECTED & RATE_LIMITED Retry Queue
// =========================================================================
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  setSmartSaveUiHandlers({ onSessionReplaced: () => {}, onRevisionConflict: () => {}, onApplyPayload: () => {} });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  const t0 = 1_700_000_500_000;

  // Rate limited -> queued and retried cleanly after retry_after_sec!
  srv.forceNextCode = 'RATE_LIMITED';
  const rRate = await saveNowMilestone(G, 'forge_enhance', { nowMs: t0 });
  assert.equal(rRate.code, 'RATE_LIMITED');
  assert.equal(getSmartSaveStatus().syncStatus, 'rate_limited');
  const rTooSoon = await tickSmartSave(G, t0 + 1000);
  assert.equal(rTooSoon.skipped, true);
  const rRetry = await tickSmartSave(G, t0 + 5000);
  assert.equal(rRetry.ok, true, 'Queued milestone must succeed after rate-limit cooldown');

  // Sanity rejected -> logs cheat_flags on server, refuses overwrite without crash!
  srv.forceNextCode = 'SANITY_REJECTED';
  G.P.gold = 999_999_999;
  const rSanity = await saveNowMilestone(G, 'manual_save', { nowMs: t0 + 10_000 });
  assert.equal(rSanity.ok, false);
  assert.equal(rSanity.code, 'SANITY_REJECTED');
  assert.equal(srv.cheatFlags.length, 1);
  assert.equal(getSmartSaveStatus().syncStatus, 'sanity_rejected');
}

// =========================================================================
// 5. Offline Dirty -> Reconnect Auto-Sync + 3-Slot Rotating Backups (Cloud & Guest)
// =========================================================================
{
  resetSmartSaveState();
  const { srv, transport } = createMockServer();
  setSmartSaveRpcTransport(transport);
  let restoredPayload = null;
  setSmartSaveUiHandlers({
    onSessionReplaced: () => {},
    onRevisionConflict: () => {},
    onApplyPayload: (_g, p) => { restoredPayload = p; },
  });

  const G = makeMockG();
  await claimCloudSessionForUser(G.user);
  // Push 4 revisions so 3 backup slots rotate (1 -> 2 -> 3)
  const t0 = 1_700_001_000_000;
  for (let i = 1; i <= 4; i++) {
    G.P.lv = 10 + i;
    G.P.gold = 1000 * i;
    await saveNowMilestone(G, 'breakthrough', { nowMs: t0 + i * 5000 });
  }
  const bkList = await listSaveBackups(G);
  assert.equal(bkList.ok, true);
  assert.equal(bkList.source, 'cloud');
  assert.equal(bkList.backups.length, 3, 'Cloud backups must cap & rotate at 3 slots');

  // Restore slot 1 safely
  const rest = await restoreSaveBackupSlot(G, 1);
  assert.equal(rest.ok, true);
  assert.ok(restoredPayload && restoredPayload.P.lv >= 11);

  // Offline dirty -> Reconnect auto-sync
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  G.P.gold = 7777;
  await saveLocalSmart(G, 'auto', t0 + 90_000);
  assert.equal(getSmartSaveStatus().syncStatus, 'offline_pending');

  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const recon = await syncOnReconnect(G, t0 + 95_000);
  assert.equal(recon.ok, true, 'Reconnect must auto-sync dirty state safely');
  assert.equal(srv.payload.P.gold, 7777);

  // Guest Mode local 3-slot backup + restore + legacy v20 migration intact!
  resetSmartSaveState();
  const guestG = makeMockG({ id: 'guest_offline', username: 'guest', displayName: 'Khách', isGuest: true });
  await claimCloudSessionForUser(guestG.user);
  assert.equal(getSmartSaveStatus().syncStatus, 'guest_local');
  for (let i = 1; i <= 4; i++) {
    guestG.P.lv = 5 + i;
    guestG.P.gold = 500 * i;
    await saveNowMilestone(guestG, 'breakthrough', { nowMs: t0 + i * 1000 });
  }
  const guestBks = await listSaveBackups(guestG);
  assert.equal(guestBks.source, 'local');
  assert.ok(guestBks.backups.length >= 2 && guestBks.backups.length <= 3);
  const gRest = await restoreSaveBackupSlot(guestG, guestBks.backups[0].slot_index);
  assert.equal(gRest.ok, true);
}

// =========================================================================
// 6. XSS Sanitization + Legacy v20 Save Migration + Static Security Guard
// =========================================================================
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

  // Verify SQL migration enables RLS & revokes direct mutations
  const sql = fs.readFileSync(new URL('../database/migration_002_smart_save_security.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('REVOKE INSERT, UPDATE, DELETE, TRUNCATE'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public.cheat_flags'));
}

console.log('SMART_SAVE_SECURITY_TEST_OK');

