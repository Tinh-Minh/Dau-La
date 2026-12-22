// Multi-User Realtime Load & Security Stress Test (Node ESM)
// Simulates 80 concurrent players at 10 Hz + 500 malicious cheat/spam frames
// across realtimeMultiplayer + antiCheat + chatModeration!

import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  computeEnvelopeDigest,
  getAntiCheatStats,
  resetAntiCheatTrackers,
} from '../js/services/antiCheat.js';
import { processRealtimeBroadcast } from '../js/services/realtimeMultiplayer.js';
import { moderateChatMessage, resetChatModerationState } from '../js/services/chatModeration.js';
import { LocalStorageChatAdapter } from '../js/services/chatService.js';

resetAntiCheatTrackers();
resetChatModerationState();

const PLAYER_COUNT = 80;
const TICKS = 100; // 80 * 100 = 8,000 concurrent position frames!
const G = {
  user: { id: 'usr_observer' },
  P: { name: 'Observer', lv: 30, x: 5000, y: 5000, hp: 5000, mhp: 5000 },
  remotePlayers: new Map(),
  FX: [],
  activeDuel: null,
  isSafe: () => false,
  say: () => {},
  broadcastSystem: () => {},
};

const seqMap = new Map();
const nextSeq = (id) => {
  const n = (seqMap.get(id) || 0) + 1;
  seqMap.set(id, n);
  return n;
};
const sign = (id, evt, payload) => {
  const seq = nextSeq(id);
  const ts = Date.now();
  return {
    ...payload,
    fromId: id,
    id,
    seq,
    ts,
    sig: computeEnvelopeDigest(id, evt, seq, ts),
  };
};

// Warm up 80 players around (5000, 5000)
for (let p = 0; p < PLAYER_COUNT; p++) {
  const id = `usr_sim_${p}`;
  const px = 4800 + (p % 10) * 40;
  const py = 4800 + Math.floor(p / 10) * 40;
  processRealtimeBroadcast(G, 'pos', sign(id, 'pos', {
    x: px, y: py, lv: 25, atk: 80, hp: 2000, mhp: 2000, pkMode: p % 2 === 0 ? 'pk' : 'peace', name: `TuSi_${p}`,
  }));
}
assert.equal(G.remotePlayers.size, PLAYER_COUNT, 'All 80 players must register');

const t0 = performance.now();
let legitimateFrames = 0;
let rejectedCheatFrames = 0;

// Burst 8,000 valid movement frames + 400 cheat frames interleaved
for (let tick = 0; tick < TICKS; tick++) {
  for (let p = 0; p < PLAYER_COUNT; p++) {
    const id = `usr_sim_${p}`;
    const rp = G.remotePlayers.get(id);
    processRealtimeBroadcast(G, 'pos', sign(id, 'pos', {
      x: rp.tx + 2,
      y: rp.ty + 1,
      lv: 25, atk: 80, hp: 2000, mhp: 2000, pkMode: rp.pkMode, name: rp.name,
    }));
    legitimateFrames++;
  }

  // Inject 4 malicious packets per tick
  // 1) Unsigned spoofed packet
  processRealtimeBroadcast(G, 'pos', {
    id: 'usr_sim_0', fromId: 'usr_sim_0', x: 9999, y: 9999, seq: 999999, ts: Date.now(), sig: 'bad',
  });
  // 2) Speedhack / teleport +20000px
  processRealtimeBroadcast(G, 'pos', sign('usr_sim_1', 'pos', {
    x: 25000, y: 5000, lv: 25, atk: 80, hp: 2000, mhp: 2000, pkMode: 'peace', name: 'TuSi_1',
  }));
  // 3) Replay seq=1 packet
  processRealtimeBroadcast(G, 'pos', {
    id: 'usr_sim_2', fromId: 'usr_sim_2', x: 4880, y: 4800, seq: 1, ts: Date.now(),
    sig: computeEnvelopeDigest('usr_sim_2', 'pos', 1, Date.now()),
  });
  // 4) Fake duel defeat win
  processRealtimeBroadcast(G, 'pk_defeat', sign('usr_sim_3', 'pk_defeat', {
    toId: 'usr_observer', isDuel: true, fromName: 'TuSi_3',
  }));
  rejectedCheatFrames += 4;
}

const elapsedMs = performance.now() - t0;
const avgPerTickMs = elapsedMs / TICKS;

// Verify speedhack player was NOT teleported to 25000
assert(G.remotePlayers.get('usr_sim_1').tx < 6000, 'Speedhack coord must never apply');

// Verify Chat Moderation under burst + abuse
const blockedLink = await LocalStorageChatAdapter.postMessage({
  channel: 'world', senderId: 'usr_chat_1', sender: 'Admin', text: 'Click https://scam.invalid nhan qua!',
});
assert.equal(blockedLink.ok, false, 'Phishing URL in chat must be blocked');

const impersonateClean = await LocalStorageChatAdapter.postMessage({
  channel: 'system', senderId: 'usr_chat_2', sender: 'Thiên Đạo', text: 'dm may thang ngu test loc tu',
});
assert.equal(impersonateClean.ok, true);
assert.notEqual(impersonateClean.message.sender, 'Thiên Đạo', 'Must strip reserved Admin/Thiên Đạo impersonation');
assert.equal(impersonateClean.message.channel, 'world', 'Non-system user cannot post to system channel');
assert(impersonateClean.message.text.includes('***'), 'Profanity must be masked');

const rapidSpam = await LocalStorageChatAdapter.postMessage({
  channel: 'world', senderId: 'usr_chat_2', sender: 'User2', text: 'Spam ngay tuc thi!',
});
assert.equal(rapidSpam.ok, false, 'Rapid spam within 1.8s must be blocked');

// Performance SLA: average tick processing 80 concurrent players + cheat filters must be well under 16ms (60 FPS budget)
assert(avgPerTickMs < 16, `Average tick too slow: ${avgPerTickMs.toFixed(3)}ms`);

console.log(JSON.stringify({
  ok: true,
  concurrentPlayers: PLAYER_COUNT,
  validFrames: legitimateFrames,
  injectedCheatFrames: rejectedCheatFrames,
  totalElapsedMs: +elapsedMs.toFixed(2),
  avgTickMs: +avgPerTickMs.toFixed(3),
  throughputMsgPerSec: Math.round((legitimateFrames + rejectedCheatFrames) / (elapsedMs / 1000)),
  recordedViolations: getAntiCheatStats().violationCount,
}));
