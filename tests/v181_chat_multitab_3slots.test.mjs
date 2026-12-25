import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chatService, ingestIncomingChatMessage, subscribeChatUpdates, getRealtimeChatSnapshot } from '../js/services/chatService.js';
import { processRealtimeBroadcast, startBackgroundHeartbeatWorker, stopBackgroundHeartbeatWorker, realtimeState } from '../js/services/realtimeMultiplayer.js';
import { computeEnvelopeDigest } from '../js/services/antiCheat.js';
import {
  MAX_CHARACTER_SLOTS,
  extractAccountSlots,
  countUsedSlots,
  canCreateCharacter,
  firstEmptySlotIndex,
  mergeActiveSlotIntoPayload,
  removeSlotFromAccountSave,
} from '../js/core/characterSlots.js';
import { migrateLoadedData } from '../js/core/saveSystem.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function run() {
  // 1. REALTIME WORLD CHAT WITHOUT RECEIVER TYPING + ID DEDUPLICATION
  {
    const received = [];
    const unsub = subscribeChatUpdates((m) => received.push(m));
    const mockG = {
      user: { id: 'usr_player_B' },
      P: { name: 'PlayerB', x: 460, y: 460, hp: 100, mhp: 100 },
      refreshCount: 0,
      refreshChat() { this.refreshCount++; },
    };

    const ts = Date.now();
    const msgId = `rt_msg_${ts}`;
    const sig = computeEnvelopeDigest('usr_player_A', 'chat_msg', 1, ts);
    processRealtimeBroadcast(mockG, 'chat_msg', {
      msgId,
      fromId: 'usr_player_A',
      senderId: 'usr_player_A',
      sender: 'Người A',
      channel: 'world',
      text: 'Xin chào',
      ts,
      seq: 1,
      sig,
    });

    assert.ok(received.some((m) => m.id === msgId && m.text === 'Xin chào'), 'Player B must receive "Xin chào" immediately without sending anything');
    assert.ok(mockG.refreshCount >= 1, 'Chat UI refresh must fire immediately on realtime arrival');

    // Duplicate ID must be ignored (no double rendering)
    const dupAdded = ingestIncomingChatMessage({ id: msgId, channel: 'world', senderId: 'usr_player_A', sender: 'Người A', text: 'Xin chào', ts });
    assert.equal(dupAdded, false, 'Duplicate message ID must be deduplicated');

    const snap = getRealtimeChatSnapshot('world');
    assert.equal(snap.filter((m) => m.id === msgId).length, 1, 'Exactly one copy of message in snapshot');
    unsub();

    // Verify Migration 003 enables supabase_realtime on world_chat_messages & enforces <= 3 slots
    const sql3 = fs.readFileSync(path.join(ROOT, 'database/migration_003_realtime_chat_and_3slots.sql'), 'utf8');
    assert.ok(sql3.includes('supabase_realtime') && sql3.includes('world_chat_messages'), 'Migration 003 must add world_chat_messages to supabase_realtime');
    assert.ok(sql3.includes("jsonb_array_length(p_payload->'slots') > 3"), 'Migration 003 must enforce <= 3 slots server-side');
  }

  // 2. MULTI-TAB 2-ACCOUNT ISOLATION & BACKGROUND HEARTBEAT WORKER
  {
    const authSrc = fs.readFileSync(path.join(ROOT, 'js/services/authService.js'), 'utf8');
    const cloudSrc = fs.readFileSync(path.join(ROOT, 'js/services/supabaseCloud.js'), 'utf8');
    const rtSrc = fs.readFileSync(path.join(ROOT, 'js/services/realtimeMultiplayer.js'), 'utf8');
    const headersSrc = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');

    // Strict RAM-only per-tab isolation: zero localStorage/sessionStorage auth persistence so 2 tabs with 2 accounts never interfere AND new tabs require fresh login
    assert.ok(authSrc.includes('let _ramSession = null') && authSrc.includes('purgeLegacyAuthStorage'), 'authService must isolate per-tab session in RAM only and purge legacy storage');
    assert.ok(cloudSrc.includes('let _ramCloudToken = \'\'') && cloudSrc.includes('purgeLegacyAuthStorage'), 'supabaseCloud must keep cloud token in RAM only so Tab 2 Nick B can never touch Tab 1 Nick A');
    assert.ok(rtSrc.includes('startBackgroundHeartbeatWorker') && rtSrc.includes('new Worker('), 'realtimeMultiplayer must use Blob Web Worker heartbeat');
    assert.ok(headersSrc.includes("worker-src 'self' blob:"), '_headers CSP must allow blob: workers');

    // Start & stop heartbeat cleanly in Node environment (graceful fallback without throwing)
    startBackgroundHeartbeatWorker();
    stopBackgroundHeartbeatWorker();
    assert.equal(realtimeState.workerHeartbeatActive, false);
  }

  // 3. ZERO-FLICKER STAT ALLOCATION IN profileUI.js
  {
    const profSrc = fs.readFileSync(path.join(ROOT, 'js/systems/profileUI.js'), 'utf8');
    assert.ok(profSrc.includes('patchStatsInPlace'), 'profileUI must patch stat numbers in-place');
    assert.ok(!profSrc.includes('openProfile(G, draft);\n          }\n          return;'), 'data-add must NOT rebuild entire popup');
    // Ensure onclick handler does not call openProfile(...) on stat buttons
    const onMountIdx = profSrc.indexOf('onMount:');
    const onMountBody = profSrc.slice(onMountIdx);
    assert.equal(onMountBody.includes('openProfile('), false, 'profileUI onMount click handlers must NEVER call openProfile() full rebuild');
  }

  // 4. 3-SLOT CHARACTER SYSTEM (MAX 3 HARD LIMIT + BACKWARD COMPATIBLE v20)
  {
    assert.equal(MAX_CHARACTER_SLOTS, 3);

    // 4A. Legacy single-character v20 save -> auto-maps into Slot 0, Slots 1 & 2 empty
    const legacyV20 = {
      v: 20,
      userId: 'usr_legacy',
      soulIdx: 1,
      gender: 'male',
      P: { name: 'Hàn Lập Cổ Điển', lv: 18, gold: 5000, x: 460, y: 460, hp: 500, mp: 200, bag: [] },
    };
    const migrated = migrateLoadedData(legacyV20);
    assert.equal(migrated.activeSlot, 0);
    assert.equal(migrated.slots.length, 3);
    assert.equal(migrated.slots[0].P.name, 'Hàn Lập Cổ Điển');
    assert.equal(migrated.slots[1], null);
    assert.equal(migrated.slots[2], null);
    assert.equal(countUsedSlots(migrated.slots), 1);
    assert.equal(canCreateCharacter(migrated.slots), true);
    assert.equal(firstEmptySlotIndex(migrated.slots), 1);

    // 4B. Create Slot 2 & Slot 3 -> hits 3/3 cap -> canCreateCharacter MUST become false!
    const afterSlot2 = mergeActiveSlotIntoPayload(
      { v: 20, userId: 'usr_legacy', soulIdx: 3, gender: 'female', P: { name: 'Nam Cung Uyển', lv: 5, gold: 300, bag: [] } },
      migrated.slots,
      1
    );
    assert.equal(countUsedSlots(afterSlot2.slots), 2);
    assert.equal(canCreateCharacter(afterSlot2.slots), true);
    assert.equal(firstEmptySlotIndex(afterSlot2.slots), 2);

    const afterSlot3 = mergeActiveSlotIntoPayload(
      { v: 20, userId: 'usr_legacy', soulIdx: 6, gender: 'male', P: { name: 'Thái Cực Đạo Nhân', lv: 1, gold: 100, bag: [] } },
      afterSlot2.slots,
      2
    );
    assert.equal(countUsedSlots(afterSlot3.slots), 3);
    assert.equal(canCreateCharacter(afterSlot3.slots), false, 'Must lock creation at 3/3 slots');
    assert.equal(firstEmptySlotIndex(afterSlot3.slots), -1);

    // Verify zero cross-contamination between Slot 1, 2, 3
    assert.equal(afterSlot3.slots[0].P.name, 'Hàn Lập Cổ Điển');
    assert.equal(afterSlot3.slots[1].P.name, 'Nam Cung Uyển');
    assert.equal(afterSlot3.slots[2].P.name, 'Thái Cực Đạo Nhân');

    // Delete Slot 2 -> drops to 2/3 -> creation re-opens at Slot 1
    const afterDel = removeSlotFromAccountSave(afterSlot3, 1);
    assert.equal(countUsedSlots(afterDel.slots), 2);
    assert.equal(canCreateCharacter(afterDel.slots), true);
    assert.equal(firstEmptySlotIndex(afterDel.slots), 1);

    // Verify UI & sw/version cache sync
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    assert.ok(/^(1\.8\.\d+|[2-9]\.\d+\.\d+)$/.test(ver.version), `Expected >= 1.8.x semver version, got ${ver.version}`);
    assert.ok(swSrc.includes(`const SHELL_CACHE = '${ver.shellCache}'`), 'sw.js SHELL_CACHE must match version.json');
    assert.ok(swSrc.includes(`const RUNTIME_CACHE = '${ver.runtimeCache}'`), 'sw.js RUNTIME_CACHE must match version.json');

    // Verify game.js renders armed hero preview (body + weapon) and 3-slot lock button
    const gameSrc = fs.readFileSync(path.join(ROOT, 'js/core/game.js'), 'utf8');
    assert.ok(gameSrc.includes('armed-hero-showcase') && gameSrc.includes('armed-hero-mini'), 'Class creator must display armed hero (character + weapon)');
    assert.ok(gameSrc.includes('creator-skill-card'), 'Class creator must render structured skill cards');
    assert.ok(gameSrc.includes('data-create-slot') && gameSrc.includes('canCreateCharacter'), '3-slot screen must render per-slot Create button with 3/3 cap guard');
  }

  console.log('V181_CHAT_MULTITAB_3SLOTS_TEST_OK');
}

run().catch((err) => {
  console.error('V181_TEST_FAILED:', err);
  process.exit(1);
});
