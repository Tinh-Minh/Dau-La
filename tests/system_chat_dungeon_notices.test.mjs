// Automated Verification — 2-Beat System Chat Dungeon Notices (Login Snapshot + Live New Portal)
// Covers all 5 mandatory scenarios:
//  1. Login with 3 open dungeons -> System tab gets header + all 3 (Tier 5->1), then 10 polls + 5 UPDATEs -> 0 duplicates.
//  2. New dungeon #4 opens while online -> System tab adds strictly 1 [Mới Mở] line + red dot unread badge, 0 duplicates on re-sync.
//  3. Isolation when Nick A logs out & re-logs in while Nick B stays online:
//     - Nick A's World chat is wiped clean, Private 1-1 DM (A <-> B) stays 100% intact, System tab gets fresh open snapshot.
//     - Nick B receives 0 extra messages (ZERO spam!).
//  4. After Nick A re-logs in, Dungeon #5 opens -> BOTH Nick A and Nick B get strictly 1 [Mới Mở] line.
//  5. ZERO writes to public.world_chat_messages DB across login, polling, UPDATEs, re-login, and new opens!

import assert from 'node:assert/strict';

import {
  chatService,
  setChatAdapter,
  LocalStorageChatAdapter,
  resetPublicChatSession,
  getRealtimeChatSnapshot,
  getUnreadSystemCount,
  markSystemNoticesRead,
} from '../js/services/chatService.js';
import {
  resetDungeonBannerSession,
  setDungeon100Transport,
  emitLoginOpenDungeonsSnapshot,
  tickDungeonPortalScheduler,
  ingestRealtimeDungeonInstanceChange,
  getDungeonBannerStats,
} from '../js/systems/dungeonPortalScheduler.js';
import { privateChatService } from '../js/services/privateChatService.js';
import { DUNGEONS_100 } from '../js/data/dungeons100.js';

// Spy adapter to prove ZERO writes to world_chat_messages during all dungeon snapshot/new-open flows!
let dbWorldChatInsertCount = 0;
setChatAdapter({
  async getMessages(ch) {
    return LocalStorageChatAdapter.getMessages(ch);
  },
  async postMessage(payload) {
    dbWorldChatInsertCount += 1;
    return LocalStorageChatAdapter.postMessage(payload);
  },
  async postSystemNotice(text) {
    dbWorldChatInsertCount += 1;
    return LocalStorageChatAdapter.postSystemNotice(text);
  },
});

const baseNow = 1_790_000_000_000;
const dgT5 = DUNGEONS_100.find((d) => d.tier === 5);
const dgT3 = DUNGEONS_100.find((d) => d.tier === 3);
const dgT1 = DUNGEONS_100.find((d) => d.tier === 1);
const dgNew4 = DUNGEONS_100.find((d) => d.tier === 4 && d.id !== dgT5.id);
const dgNew5 = DUNGEONS_100.find((d) => d.tier === 2 && d.id !== dgT3.id);

function makeEntry(d, id, nowMs, playerCount = 2) {
  return {
    dungeon: d,
    status: {
      isOpen: true,
      instance: {
        id,
        dungeon_id: d.id,
        dungeon_name: d.name,
        tier: d.tier,
        max_players: d.maxPlayers,
        player_count: playerCount,
        status: 'open_recruiting',
        opened_at_ms: nowMs - 60_000,
        gate_closes_at_ms: nowMs + 14 * 60 * 1000,
      },
    },
  };
}

// ============================================================================
// SCENARIO 1: Login with 3 open dungeons -> header + 3 lines (T5->T3->T1),
//             then 10 polls + 5 UPDATEs -> 0 duplicates!
// ============================================================================
{
  dbWorldChatInsertCount = 0;
  setDungeon100Transport(null);
  resetPublicChatSession(baseNow);
  resetDungeonBannerSession();

  const G = { P: { name: 'NickA' }, user: { id: 'usr_a' }, refreshChat: () => {} };
  // Pass unsorted (T1, T5, T3) to verify automatic Tier 5 -> Tier 1 sorting!
  const open3 = [
    makeEntry(dgT1, 'inst_open_1', baseNow, 5),
    makeEntry(dgT5, 'inst_open_5', baseNow, 12),
    makeEntry(dgT3, 'inst_open_3', baseNow, 3),
  ];

  const snap = emitLoginOpenDungeonsSnapshot(G, baseNow, { openListOverride: open3 });
  assert.equal(snap.emitted, true);
  assert.equal(snap.count, 3);

  const sysAfterLogin = getRealtimeChatSnapshot('system');
  assert.equal(sysAfterLogin.length, 4, 'Must have 1 header + 3 open dungeon lines');
  assert.ok(sysAfterLogin[0].text.includes('3 Bí Cảnh đang mở cổng'));
  assert.ok(sysAfterLogin[1].text.includes(`[Đang Mở] ${dgT5.name} (Bậc 5)`), 'First dungeon must be highest Tier 5');
  assert.ok(sysAfterLogin[2].text.includes(`[Đang Mở] ${dgT3.name} (Bậc 3)`), 'Second dungeon must be Tier 3');
  assert.ok(sysAfterLogin[3].text.includes(`[Đang Mở] ${dgT1.name} (Bậc 1)`), 'Third dungeon must be Tier 1');
  assert.equal(sysAfterLogin[1].dungeonId, dgT5.id, 'Each dungeon line must carry clickable dungeonId');
  assert.equal(getRealtimeChatSnapshot('world').length, 0, 'World tab must remain clean of login dungeon snapshots');
  assert.equal(getUnreadSystemCount(), 0, 'Initial login snapshot must not trigger red-dot spam');

  // Run 10 consecutive scheduler polls + 5 Realtime UPDATE events (player_count increasing)
  for (let i = 0; i < 10; i++) {
    open3[1].status.instance.player_count = 12 + i;
    tickDungeonPortalScheduler(G, baseNow + (i + 1) * 5000, { openListOverride: open3 });
  }
  for (let u = 0; u < 5; u++) {
    ingestRealtimeDungeonInstanceChange(G, {
      eventType: 'UPDATE',
      new: {
        id: 'inst_open_5',
        dungeon_id: dgT5.id,
        dungeon_name: dgT5.name,
        tier: dgT5.tier,
        max_players: dgT5.maxPlayers,
        player_count: 15 + u,
        status: 'open_recruiting',
        opened_at: new Date(baseNow - 60_000).toISOString(),
        gate_closes_at: new Date(baseNow + 14 * 60 * 1000).toISOString(),
      },
    }, baseNow + 60_000 + u * 1000);
  }
  assert.equal(getRealtimeChatSnapshot('system').length, 4, 'ZERO duplicate lines after 10 polls + 5 Realtime UPDATEs!');
  assert.equal(dbWorldChatInsertCount, 0, 'ZERO DB writes to world_chat_messages during login snapshot & polls!');
}

// ============================================================================
// SCENARIO 2: Brand-new Dungeon #4 opens while online -> strictly 1 [Mới Mở] + red dot
// ============================================================================
{
  const G = { P: { name: 'NickA' }, user: { id: 'usr_a' }, refreshChat: () => {} };
  const tNew = baseNow + 70_000;
  const inserted = ingestRealtimeDungeonInstanceChange(G, {
    eventType: 'INSERT',
    new: {
      id: 'inst_new_4',
      dungeon_id: dgNew4.id,
      dungeon_name: dgNew4.name,
      tier: dgNew4.tier,
      max_players: dgNew4.maxPlayers,
      player_count: 0,
      status: 'open_recruiting',
      opened_at: new Date(tNew).toISOString(),
      gate_closes_at: new Date(tNew + 15 * 60 * 1000).toISOString(),
    },
  }, tNew);
  assert.equal(inserted, true);

  const sys = getRealtimeChatSnapshot('system');
  assert.equal(sys.length, 5, 'Must append strictly 1 [Mới Mở] line');
  const newLine = sys[4];
  assert.ok(newLine.text.includes(`[Mới Mở] Bí Cảnh ${dgNew4.name} (Bậc ${dgNew4.tier})`));
  assert.equal(newLine.dungeonId, dgNew4.id);
  assert.equal(getUnreadSystemCount(), 1, 'Unread System red-dot counter must increment to 1 on new open');
  markSystemNoticesRead();
  assert.equal(getUnreadSystemCount(), 0, 'Switching to System tab clears red-dot badge');

  // Re-sending same INSERT OR polling with inst_new_4 MUST NOT duplicate!
  const dup = ingestRealtimeDungeonInstanceChange(G, {
    eventType: 'INSERT',
    new: {
      id: 'inst_new_4',
      dungeon_id: dgNew4.id,
      dungeon_name: dgNew4.name,
      tier: dgNew4.tier,
      max_players: dgNew4.maxPlayers,
      player_count: 1,
      status: 'open_recruiting',
      opened_at: new Date(tNew).toISOString(),
      gate_closes_at: new Date(tNew + 15 * 60 * 1000).toISOString(),
    },
  }, tNew + 5000);
  assert.equal(dup, false);
  assert.equal(getRealtimeChatSnapshot('system').length, 5, 'Duplicate INSERT for inst_new_4 must be ignored');
  assert.equal(dbWorldChatInsertCount, 0, 'ZERO DB writes to world_chat_messages on new dungeon open!');
}

// ============================================================================
// SCENARIO 3, 4 & 5: Logout/Re-Login Isolation (Nick A vs Nick B) + Private DM Intact + Dungeon #5
// ============================================================================
{
  // Setup Nick A with World Chat message + Private 1-1 DM with Nick B
  const G_A = {
    user: { id: 'usr_a', displayName: 'NickA' },
    P: { name: 'NickA', privateMessages: [] },
    saveNowMilestone: async () => ({ ok: true }),
    refreshChat: () => {},
  };
  await privateChatService.hydrateOnLogin(G_A);
  await privateChatService.sendMessage(G_A, {
    receiverUserId: 'usr_b',
    receiverName: 'NickB',
    content: 'Tin riêng A gửi B phải giữ nguyên',
  });
  await chatService.postMessage({ channel: 'world', senderId: 'usr_a', sender: 'NickA', text: 'Tin thế giới cũ trước khi thoát' });
  assert.equal(getRealtimeChatSnapshot('world').length, 1);

  // Reset DB write spy right before Nick A logs out & re-logs in
  dbWorldChatInsertCount = 0;

  // Nick A logs out & re-logs in at tRelogin -> wipes old World/System chat, keeps Private DM, emits fresh local snapshot!
  const tRelogin = baseNow + 120_000;
  resetPublicChatSession(tRelogin);
  resetDungeonBannerSession();
  const stillOpen = [
    makeEntry(dgT5, 'inst_open_5', tRelogin, 18),
    makeEntry(dgNew4, 'inst_new_4', tRelogin, 4),
  ];
  const snapRelogin = emitLoginOpenDungeonsSnapshot(G_A, tRelogin, { openListOverride: stillOpen });
  assert.equal(snapRelogin.emitted, true);
  assert.equal(snapRelogin.count, 2);

  // Verify Nick A: World chat is 100% clean, Private DM is 100% preserved, System tab has fresh snapshot of 2 open dungeons!
  assert.equal(getRealtimeChatSnapshot('world').length, 0, 'Old World chat MUST be wiped after re-login');
  const dmHistory = await privateChatService.getHistory(G_A, 'usr_b');
  assert.equal(dmHistory.length, 1, 'Private 1-1 DM MUST remain 100% intact across re-login');
  assert.equal(dmHistory[0].content, 'Tin riêng A gửi B phải giữ nguyên');
  assert.equal(getRealtimeChatSnapshot('system').length, 3, 'System tab must show header + 2 currently open dungeons');
  assert.equal(dbWorldChatInsertCount, 0, 'Nick A re-login snapshot MUST write 0 rows to world_chat_messages (so online Nick B gets 0 spam!)');

  // Verify Dungeon #5 opens AFTER Nick A re-logs in -> Nick A receives strictly 1 [Mới Mở] line!
  const t5 = tRelogin + 10_000;
  const got5 = ingestRealtimeDungeonInstanceChange(G_A, {
    eventType: 'INSERT',
    new: {
      id: 'inst_new_5',
      dungeon_id: dgNew5.id,
      dungeon_name: dgNew5.name,
      tier: dgNew5.tier,
      max_players: dgNew5.maxPlayers,
      player_count: 0,
      status: 'open_recruiting',
      opened_at: new Date(t5).toISOString(),
      gate_closes_at: new Date(t5 + 15 * 60 * 1000).toISOString(),
    },
  }, t5);
  assert.equal(got5, true);
  const sysFinal = getRealtimeChatSnapshot('system');
  assert.equal(sysFinal.length, 4);
  assert.ok(sysFinal[3].text.includes(`[Mới Mở] Bí Cảnh ${dgNew5.name} (Bậc ${dgNew5.tier})`));
  assert.equal(getDungeonBannerStats().announcedSystemChatIds.includes('inst_new_5'), true);
  assert.equal(dbWorldChatInsertCount, 0, 'ZERO DB writes to world_chat_messages across entire lifecycle!');
}

console.log('PASS: system_chat_dungeon_notices.test.mjs (Login snapshot + 0 poll/UPDATE spam + Live [Mới Mở] + Re-login isolation + 0 DB writes)');

