import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Mock localStorage to verify ZERO public chat writes and legacy key purging
const memStore = new Map([['dtdl_chat_v1', '[{"id":"legacy","text":"old"}]']]);
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); },
};

const {
  tickDungeonPortalScheduler,
  resetDungeonBannerSession,
  getDungeonBannerStats,
  getActiveGlobalPortalBanner,
  dismissGlobalPortalBanner,
  buildConsolidatedOpenBannerText,
  setDungeon100Transport,
} = await import('../js/systems/dungeonPortalScheduler.js');

const {
  chatService,
  resetPublicChatSession,
  ingestIncomingChatMessage,
  getRealtimeChatSnapshot,
  getChatSessionLoginAt,
} = await import('../js/services/chatService.js');

const {
  privateChatService,
  setPrivateDmBroadcaster,
  ingestIncomingPrivateDm,
  exportPrivateMessagesForSave,
} = await import('../js/services/privateChatService.js');

const { buildSavePayload, migrateLoadedData } = await import('../js/core/saveSystem.js');
const { DUNGEONS_100 } = await import('../js/data/dungeons100.js');

// ============================================================================
// 1. SQL MIGRATION 009 SECURITY & SCHEMA AUDIT
// ============================================================================
const mig009Path = path.join(rootDir, 'database', 'migration_009_private_messages_and_wave_dedup.sql');
assert.ok(fs.existsSync(mig009Path), 'Migration 009 file must exist');
const migSql = fs.readFileSync(mig009Path, 'utf8');
assert.match(migSql, /CREATE TABLE IF NOT EXISTS public\.private_messages/i, 'Must create public.private_messages');
assert.match(migSql, /ALTER TABLE public\.private_messages ENABLE ROW LEVEL SECURITY/i, 'Must enable RLS on private_messages');
assert.match(migSql, /REVOKE ALL ON TABLE public\.private_messages FROM PUBLIC, anon, authenticated/i, 'Must REVOKE ALL direct access');
assert.match(migSql, /CREATE POLICY private_messages_deny_all ON public\.private_messages[\s\S]*USING \(false\)[\s\S]*WITH CHECK \(false\)/i, 'Must have strict deny-all RLS policy');
assert.match(migSql, /LEAST\(lower\(sender_user_id\), lower\(receiver_user_id\)\)/i, 'Must index pair conversation chronologically');
for (const rpc of [
  'rpc_private_chat_send',
  'rpc_private_chat_list_threads',
  'rpc_private_chat_get_history',
  'rpc_private_chat_mark_read',
]) {
  assert.match(migSql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\b[\\s\\S]*SECURITY DEFINER`, 'i'), `RPC ${rpc} must be SECURITY DEFINER`);
}
assert.match(migSql, /CREATE TABLE IF NOT EXISTS public\.dungeon_announce_waves/i, 'Must create dungeon_announce_waves dedup table');
assert.match(migSql, /'system_schema'[\s\S]*'private_messages'/i, 'Must register system_schema/private_messages marker');
assert.match(migSql, /item_id/i, 'Must use canonical item_id column for world_global_registry');

// ============================================================================
// 2. DUNGEON PORTAL BANNER — STRICTLY 1 CONSOLIDATED NOTIFICATION PER WAVE
// ============================================================================
resetDungeonBannerSession();
setDungeon100Transport(null);

const baseWaveMs = 1_780_000_000_000;
const fakeOpen5 = DUNGEONS_100.slice(0, 5).map((d, idx) => ({
  dungeon: { ...d, tier: 5 - (idx % 5) },
  status: {
    isOpen: true,
    instance: {
      id: `inst_wave_${d.id}`,
      dungeon_id: d.id,
      player_count: idx,
      max_players: d.maxPlayers,
      gate_closes_at_ms: baseWaveMs + 15 * 60 * 1000,
    },
  },
}));

const summaryText = buildConsolidatedOpenBannerText(fakeOpen5);
assert.ok(summaryText.includes('Bí Cảnh Đang Mở:'), 'Consolidated banner must use summary prefix');
assert.ok(summaryText.includes('(+3 bí cảnh khác)'), 'Consolidated banner must summarize remaining dungeons');

const mockG = { P: { name: 'Tester' }, user: { id: 'usr_a' } };
for (let i = 0; i < 10; i++) {
  // Simulate 10 consecutive polls + Realtime player_count updates within the same 15-min wave!
  fakeOpen5[0].status.instance.player_count = i + 1;
  tickDungeonPortalScheduler(mockG, baseWaveMs + i * 5000, { openListOverride: fakeOpen5 });
}

const stats = getDungeonBannerStats();
assert.equal(stats.bannerTriggerCount, 1, 'Dungeon banner MUST fire strictly ONCE per wave across 10 polls + player_count updates');
const activeAt2s = getActiveGlobalPortalBanner(baseWaveMs + 2000);
assert.ok(activeAt2s && activeAt2s.text.includes('(+3 bí cảnh khác)'), 'Banner must be active within 6 seconds');
assert.equal(getActiveGlobalPortalBanner(baseWaveMs + 6500), null, 'Banner must auto-hide cleanly after 6 seconds');

// Dismiss button test
resetDungeonBannerSession();
tickDungeonPortalScheduler(mockG, baseWaveMs, { openListOverride: fakeOpen5, force: true });
assert.ok(getActiveGlobalPortalBanner(baseWaveMs + 100), 'Banner active immediately after trigger');
dismissGlobalPortalBanner();
assert.equal(getActiveGlobalPortalBanner(baseWaveMs + 100), null, 'Clicking close X button must hide banner immediately');

// ============================================================================
// 3. PUBLIC / SYSTEM CHAT — STRICTLY SESSION-ONLY, ZERO LOCALSTORAGE
// ============================================================================
assert.equal(memStore.has('dtdl_chat_v1'), false, 'Legacy localStorage key dtdl_chat_v1 must be purged on load');

const tSession1 = Date.now() - 10_000;
resetPublicChatSession(tSession1);
assert.equal(getChatSessionLoginAt(), tSession1, 'Session login cutoff must be recorded');

const postW = await chatService.postMessage({
  channel: 'world',
  senderId: 'usr_a',
  sender: 'Đạo Hữu A',
  text: 'Tin thế giới cũ',
});
assert.equal(postW.ok, true, 'World chat post during Session 1 must succeed');
await chatService.postSystemNotice('Thông báo hệ thống cũ');

assert.equal((await chatService.getMessages('world')).some((m) => m.text.includes('Tin thế giới cũ')), true, 'World chat visible during Session 1');
assert.equal((await chatService.getMessages('system')).some((m) => m.text.includes('Thông báo hệ thống cũ')), true, 'System notice visible during Session 1');
assert.equal(memStore.has('dtdl_chat_v1'), false, 'Public chat MUST NEVER write to localStorage');

// Simulate F5 / Logout -> Re-login at Session 2 (tSession2 > tSession1)
const tSession2 = Date.now() + 5_000;
resetPublicChatSession(tSession2);
assert.equal((await chatService.getMessages('world')).length, 0, 'World chat must be 100% empty after F5 / re-login');
assert.equal((await chatService.getMessages('system')).length, 0, 'System chat must be 100% empty after F5 / re-login');
assert.equal(getRealtimeChatSnapshot('all').length, 0, 'Realtime snapshot must be empty after session reset');

// Pre-login message arriving late from server/cache MUST be rejected!
const acceptedOld = ingestIncomingChatMessage({
  id: 'old_msg_before_login',
  channel: 'world',
  senderId: 'usr_b',
  sender: 'Đạo Hữu B',
  text: 'Tin cũ trước giờ đăng nhập',
  ts: tSession2 - 500,
});
assert.equal(acceptedOld, false, 'Messages with ts < sessionLoginAt MUST be rejected');

// Post-login message MUST be accepted!
const acceptedNew = ingestIncomingChatMessage({
  id: 'new_msg_after_login',
  channel: 'world',
  senderId: 'usr_b',
  sender: 'Đạo Hữu B',
  text: 'Tin mới trong phiên này',
  ts: tSession2 + 100,
});
assert.equal(acceptedNew, true, 'Messages with ts >= sessionLoginAt MUST be accepted');

// ============================================================================
// 4. PERMANENT 1-1 PRIVATE MESSAGING (A <-> B) PERSISTS 100% ACROSS F5/RE-LOGIN
// ============================================================================
const G_A = {
  user: { id: 'usr_a', displayName: 'Đạo Hữu A' },
  P: { name: 'Đạo Hữu A', x: 500, y: 500, lv: 10, bag: [], eq: {}, privateMessages: [] },
  saveNowMilestone: async () => ({ ok: true }),
};
const G_B = {
  user: { id: 'usr_b', displayName: 'Đạo Hữu B' },
  P: { name: 'Đạo Hữu B', x: 520, y: 520, lv: 10, bag: [], eq: {}, privateMessages: [] },
  saveNowMilestone: async () => ({ ok: true }),
};

// Wire live in-memory Realtime Broadcast bridge between A and B
const deliveredToB = [];
setPrivateDmBroadcaster((msg) => {
  deliveredToB.push(msg);
});

await privateChatService.hydrateOnLogin(G_A);

// Self-DM must be blocked
const selfRes = await privateChatService.sendMessage(G_A, {
  receiverUserId: 'usr_a',
  receiverName: 'Đạo Hữu A',
  content: 'Tự nhắn',
});
assert.equal(selfRes.ok, false, 'Self-DM must be rejected');
assert.equal(selfRes.code, 'SELF_DM_FORBIDDEN', 'Self-DM error code must match');

// A sends DM to B
const sendA = await privateChatService.sendMessage(G_A, {
  receiverUserId: 'usr_b',
  receiverName: 'Đạo Hữu B',
  content: 'Chào B, tin riêng này phải còn nguyên',
});
assert.equal(sendA.ok, true, 'A -> B DM must succeed');
assert.equal(deliveredToB.length, 1, 'Realtime broadcast hook must fire immediately');

// B receives DM from A & replies "Ok A"
await privateChatService.hydrateOnLogin(G_B);
const gotByB = ingestIncomingPrivateDm(G_B, deliveredToB[0]);
assert.equal(gotByB, true, 'B must ingest incoming DM from A');
assert.equal(privateChatService.getUnreadCount(), 1, 'B must have 1 unread DM badge');
await privateChatService.markRead(G_B, 'usr_a');
assert.equal(privateChatService.getUnreadCount(), 0, 'Marking thread read must clear unread badge');

const replyB = await privateChatService.sendMessage(G_B, {
  receiverUserId: 'usr_a',
  receiverName: 'Đạo Hữu A',
  content: 'Ok A',
});
assert.equal(replyB.ok, true, 'B -> A reply must succeed');

// A hydrates back, receives B's reply, builds full Cloud Save payload, logs out, and F5 reloads!
await privateChatService.hydrateOnLogin(G_A);
ingestIncomingPrivateDm(G_A, replyB.message);
const cloudSavePayloadA = buildSavePayload(G_A);
assert.ok(Array.isArray(cloudSavePayloadA.P.privateMessages), 'Save payload must include privateMessages array');
assert.equal(cloudSavePayloadA.P.privateMessages.length, 2, 'Cloud save payload must persist both A->B and B->A DMs');

// Simulate complete logout + fresh browser page reload (F5) for Player A
privateChatService.reset('');
resetPublicChatSession(Date.now() + 20_000);
const migratedA = migrateLoadedData(structuredClone(cloudSavePayloadA));
const G_A_Reloaded = {
  user: { id: 'usr_a', displayName: 'Đạo Hữu A' },
  P: migratedA.P,
  saveNowMilestone: async () => ({ ok: true }),
};
await privateChatService.hydrateOnLogin(G_A_Reloaded);

const historyAfterReload = await privateChatService.getHistory(G_A_Reloaded, 'usr_b');
assert.equal(historyAfterReload.length, 2, 'Both 1-1 DM messages must survive F5 / logout / re-login 100%');
assert.equal(historyAfterReload[0].content, 'Chào B, tin riêng này phải còn nguyên');
assert.equal(historyAfterReload[1].content, 'Ok A');
assert.equal((await chatService.getMessages('world')).length, 0, 'World chat remains 100% empty after reload');

console.log('PASS: chat_retention_and_banner.test.mjs (SQL 009 + 1-Shot Banner Anti-Spam + Session-Only Public Chat + Permanent 1-1 DM Persistence)');

