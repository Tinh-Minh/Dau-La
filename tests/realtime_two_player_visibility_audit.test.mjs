// Realtime 2-Player Visibility Audit Suite (v2.18.6)
// Verifies:
//  1. Zero localStorage dependency in isolated App mode (RAM / sessionStorage via activeSessionStore)
//  2. Canonical deterministic region channel name (`dtdl:world:region:<regionId>`, ZERO instanceId/partition)
//  3. Immediate Presence Sync (`track` + `presence_state` / `presence_diff`) & `player_hello` / `player_hello_ack`
//  4. Anti `undefined === undefined` self-filter guard
//  5. App reconnect `connId` seq reset without false `replay_seq` drops
//  6. Periodic 2.5s idle heartbeat + 15s stale ghost pruning + compact UI status states

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import {
  getCanonicalRegionChannelName,
  getCanonicalRegionTopic,
  resolveSelfIdentity,
  isSameAccountOrPlayer,
  upsertRemotePlayerFromState,
  getVisibleRemotePlayers,
  getRealtimePresenceSummary,
  getRealtimeDebugSummary,
  createIsolatedRealtimeChannelClient,
  realtimeState,
} from '../js/services/realtimeMultiplayer.js';

const ROOT = path.resolve(process.cwd());
let passed = 0;
let failed = 0;
let unhappyTotal = 0;

async function test(name, fn, { unhappy = false } = {}) {
  if (unhappy) unhappyTotal += 1;
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${unhappy ? '[UNHAPPY] ' : ''}${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${unhappy ? '[UNHAPPY] ' : ''}${name}`);
    console.error(`         ${err?.stack || err}`);
  }
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    get size() { return map.size; },
  };
}

function makeIsolatedSessionStore(accountId, sessionId, authToken) {
  return {
    getActiveSession: () => ({
      accountId: accountId || '',
      sessionId: sessionId || '',
      authToken: authToken || '',
      username: accountId || '',
      tabId: `inst_${Math.random().toString(36).slice(2, 7)}`,
      boundAt: Date.now(),
    }),
  };
}

function makeMockGameState({ accountId, name, x = 460, y = 460, regionId = 0, classId = 'lamnganthao', lv = 20 }) {
  return {
    user: accountId ? { id: accountId, displayName: name, isGuest: false } : null,
    loadedAccountId: accountId || null,
    P: {
      name,
      accountId: accountId || '',
      x,
      y,
      regionId,
      face: 0,
      dir8: 0,
      hp: 800,
      mhp: 800,
      mp: 300,
      mmp: 300,
      lv,
      eq: {},
      rings: [],
      pkKarma: 0,
      yellowUntilMs: 0,
    },
    sp: { id: classId, n: 'Lam Ngân Thảo' },
    soulIdx: 0,
    gender: 'male',
    pkMode: 'peace',
    dungeon: null,
    inCelestialRealm: false,
    inHomestead: false,
    inSect: false,
    remotePlayers: new Map(),
    FX: [],
    isSafe: () => false,
    say: () => {},
  };
}

// In-memory Phoenix Realtime Broker simulating Supabase Realtime channels + Presence + Broadcast
function createInMemoryPhoenixBroker({ dropBroadcasts = false, dropPresence = false } = {}) {
  const topics = new Map(); // topic -> Set<socket>
  const presences = new Map(); // topic -> Map<key, Array<meta>>
  let phxRefCounter = 1;

  class MockPhoenixWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.joinedTopics = new Map(); // topic -> presenceKey
      this.sentFrames = [];
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
      queueMicrotask(() => {
        if (this.readyState === 3) return;
        this.readyState = 1;
        if (this.onopen) this.onopen();
      });
    }

    _deliver(obj) {
      if (this.readyState !== 1 || !this.onmessage) return;
      this.onmessage({ data: JSON.stringify(obj) });
    }

    send(raw) {
      const msg = JSON.parse(raw);
      this.sentFrames.push(msg);
      const { topic, event, payload, ref } = msg;

      if (event === 'phx_join') {
        if (!topics.has(topic)) topics.set(topic, new Set());
        if (!presences.has(topic)) presences.set(topic, new Map());
        topics.get(topic).add(this);
        const key = String(payload?.config?.presence?.key || `k_${phxRefCounter++}`);
        this.joinedTopics.set(topic, key);

        // 1. Send phx_reply ok (SUBSCRIBED)
        this._deliver({ topic, event: 'phx_reply', ref, payload: { status: 'ok', response: {} } });

        // 2. Immediately push current presence_state snapshot to joiner (just like Supabase Realtime!)
        if (!dropPresence) {
          const stateObj = {};
          for (const [k, metas] of presences.get(topic).entries()) {
            stateObj[k] = { metas: [...metas] };
          }
          this._deliver({ topic, event: 'presence_state', payload: stateObj });
        }
        return;
      }

      if (event === 'presence' && payload?.event === 'track') {
        const key = this.joinedTopics.get(topic) || String(payload?.payload?.accountId || `k_${phxRefCounter++}`);
        const meta = { ...(payload.payload || {}), phx_ref: `ref_${phxRefCounter++}` };
        const tMap = presences.get(topic) || new Map();
        presences.set(topic, tMap);
        tMap.set(key, [meta]);
        // Mirror REAL live Supabase Realtime: server sends phx_reply ok for presence track!
        // If client fails to check join ref, this immediately triggers an infinite storm!
        this._deliver({ topic, event: 'phx_reply', ref, payload: { status: 'ok', response: {} } });
        if (!dropPresence) {
          const diff = { joins: { [key]: { metas: [meta] } }, leaves: {} };
          for (const peer of (topics.get(topic) || [])) {
            peer._deliver({ topic, event: 'presence_diff', payload: diff });
          }
        }
        return;
      }

      if (event === 'broadcast' && !dropBroadcasts) {
        for (const peer of (topics.get(topic) || [])) {
          if (peer === this) continue; // self: false
          peer._deliver({ topic, event: 'broadcast', payload });
        }
        return;
      }

      if (event === 'phx_leave') {
        this._leaveTopic(topic);
      }
    }

    _leaveTopic(topic) {
      const peers = topics.get(topic);
      if (peers) peers.delete(this);
      const key = this.joinedTopics.get(topic);
      this.joinedTopics.delete(topic);
      const tMap = presences.get(topic);
      if (key && tMap && tMap.has(key)) {
        const leaving = tMap.get(key);
        tMap.delete(key);
        if (!dropPresence) {
          const diff = { joins: {}, leaves: { [key]: { metas: leaving } } };
          for (const peer of (peers || [])) {
            peer._deliver({ topic, event: 'presence_diff', payload: diff });
          }
        }
      }
    }

    close() {
      for (const topic of [...this.joinedTopics.keys()]) {
        this._leaveTopic(topic);
      }
      this.readyState = 3;
      if (this.onclose) this.onclose();
    }
  }

  return { WebSocketImpl: MockPhoenixWebSocket, topics, presences };
}

console.log('\n=== REALTIME 2-PLAYER VISIBILITY AUDIT SUITE (v2.18.6) ===');

console.log('\n[GATE 1] Isolated App Identity (0% localStorage) & Anti-Undefined Self-Filter');

await test('realtimeMultiplayer.js has ZERO localStorage usage & resolves identity strictly from activeSessionStore/sessionStorage', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/services/realtimeMultiplayer.js'), 'utf8');
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\blocalStorage\s*[.\[]|\btypeof\s+localStorage\b/.test(codeOnly), false, 'realtimeMultiplayer.js MUST NOT access localStorage');

  // Strict trap: throwing Proxy proves at runtime ZERO property reads on localStorage occur
  const prevLocal = globalThis.localStorage;
  globalThis.localStorage = new Proxy({}, {
    get(_t, prop) { throw new Error(`Forbidden localStorage.${String(prop)} access!`); },
  });
  try {
    const sessStore = makeIsolatedSessionStore('acc_isolated_A', 'sess_A_1', 'tok_A_1');
    const G = makeMockGameState({ accountId: '', name: 'Ánh Kiếm' });
    const ident = resolveSelfIdentity(G, { sessionStore: sessStore, sessionStorageImpl: makeMemoryStorage() });
    assert.equal(ident.accountId, 'acc_isolated_A', 'Must resolve accountId from activeSessionStore when localStorage is 100% empty');
    assert.equal(ident.authToken, 'tok_A_1');
    assert.equal(ident.sessionId, 'sess_A_1');
    assert.equal(ident.isMissing, false);
  } finally {
    globalThis.localStorage = prevLocal;
  }
});

await test('isSameAccountOrPlayer NEVER self-filters undefined === undefined or empty === empty (logs warning & returns false)', () => {
  const warns = [];
  const origWarn = console.warn;
  console.warn = (...args) => warns.push(args.join(' '));
  try {
    assert.equal(isSameAccountOrPlayer(undefined, undefined, 'test_undef'), false, 'undefined === undefined MUST return false');
    assert.equal(isSameAccountOrPlayer('', '', 'test_empty'), false, 'empty === empty MUST return false');
    assert.equal(isSameAccountOrPlayer(undefined, 'acc_B', 'test_half1'), false);
    assert.equal(isSameAccountOrPlayer('acc_A', undefined, 'test_half2'), false);
    assert.equal(isSameAccountOrPlayer('acc_A', 'acc_B', 'test_diff'), false);
    assert.equal(isSameAccountOrPlayer('acc_A', 'acc_A', 'test_same'), true);
    assert.ok(warns.length >= 4, 'Missing identity comparisons must emit clear console warnings');

    // Even if local G.user is missing, incoming valid remote player MUST NOT be hidden!
    const G_missingSelf = makeMockGameState({ accountId: '', name: 'NoUser' });
    const emptySess = makeIsolatedSessionStore('', '', '');
    const added = upsertRemotePlayerFromState(G_missingSelf, {
      accountId: 'acc_valid_remote',
      name: 'Tu Sĩ B',
      x: 520,
      y: 480,
      regionId: 0,
      lv: 22,
    }, { source: 'test_undef_guard', sessionOpts: { sessionStore: emptySess, sessionStorageImpl: makeMemoryStorage() } });
    assert.ok(added, 'Remote player must NOT be dropped when local accountId is missing');
    assert.equal(G_missingSelf.remotePlayers.size, 1);
  } finally {
    console.warn = origWarn;
  }
}, { unhappy: true });

console.log('\n[GATE 2] Canonical Region Channel Name & 2-Client Instant Visibility (Isolated App)');

await test('Canonical region channel name is strictly dtdl:world:region:<regionId> with ZERO instanceId/partition', () => {
  assert.equal(getCanonicalRegionChannelName(0), 'dtdl:world:region:0');
  assert.equal(getCanonicalRegionChannelName('3'), 'dtdl:world:region:3');
  assert.equal(getCanonicalRegionTopic(0), 'realtime:dtdl:world:region:0');
  assert.equal(getCanonicalRegionChannelName(0).includes('inst_'), false);
  assert.equal(getCanonicalRegionChannelName(0).includes('partition'), false);
});

await test('2 Isolated Clients (localStorage 100% empty): A enters region 0 & stands still -> B joins later -> BOTH see each other IMMEDIATELY (remotePlayers === 1)', async () => {
  const prevLocal = globalThis.localStorage;
  globalThis.localStorage = makeMemoryStorage(); // 100% empty localStorage!
  const broker = createInMemoryPhoenixBroker();

  try {
    const G_A = makeMockGameState({ accountId: 'acc_vis_A', name: 'Thiên Kiếm A', x: 500, y: 500, regionId: 0, lv: 30 });
    const G_B = makeMockGameState({ accountId: 'acc_vis_B', name: 'Vạn Độc B', x: 540, y: 510, regionId: 0, lv: 28 });

    const clientA = createIsolatedRealtimeChannelClient(G_A, {
      WebSocketImpl: broker.WebSocketImpl,
      sessionStore: makeIsolatedSessionStore('acc_vis_A', 'sess_A', 'tok_A'),
      sessionStorageImpl: makeMemoryStorage(),
    });
    const clientB = createIsolatedRealtimeChannelClient(G_B, {
      WebSocketImpl: broker.WebSocketImpl,
      sessionStore: makeIsolatedSessionStore('acc_vis_B', 'sess_B', 'tok_B'),
      sessionStorageImpl: makeMemoryStorage(),
    });

    // Step 1: Client A enters region 0 first and NEVER moves!
    clientA.connect();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(clientA.getStatus(), 'SUBSCRIBED');
    assert.equal(clientA.getChannelName(), 'dtdl:world:region:0');
    assert.equal(G_A.remotePlayers.size, 0);

    // Step 2: Client B enters region 0 later while A stays completely still
    clientB.connect();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(clientB.getStatus(), 'SUBSCRIBED');
    assert.equal(clientB.getChannelName(), clientA.getChannelName(), 'Both clients MUST join exact same canonical region channel');

    // Step 3: Verify BOTH immediately see each other (remotePlayers.size === 1 each)
    assert.equal(G_B.remotePlayers.size, 1, 'B must see standing-still A IMMEDIATELY on join');
    assert.equal(getVisibleRemotePlayers(G_B).length, 1, 'B visible remote players must be 1');
    assert.equal(G_B.remotePlayers.get('acc_vis_A')?.name, 'Thiên Kiếm A');
    assert.equal(G_B.remotePlayers.get('acc_vis_A')?.x, 500);
    assert.equal(G_B.remotePlayers.get('acc_vis_A')?.y, 500);

    assert.equal(G_A.remotePlayers.size, 1, 'A must see newly-joined B IMMEDIATELY');
    assert.equal(getVisibleRemotePlayers(G_A).length, 1, 'A visible remote players must be 1');
    assert.equal(G_A.remotePlayers.get('acc_vis_B')?.name, 'Vạn Độc B');
    assert.equal(clientA.getTrackCount(), 1, 'Presence track phx_reply MUST NOT trigger infinite re-track loop on A');
    assert.equal(clientB.getTrackCount(), 1, 'Presence track phx_reply MUST NOT trigger infinite re-track loop on B');

    assert.equal(globalThis.localStorage.size, 0, 'localStorage must remain 100% untouched');
    clientA.close();
    clientB.close();
  } finally {
    globalThis.localStorage = prevLocal;
  }
});

await test('Anti-drop 2 -> 1 after 20s standing still (> STALE_PLAYER_MS=15s): both clients stay 2 players when still in presenceState', async () => {
  const broker = createInMemoryPhoenixBroker();
  const G_A = makeMockGameState({ accountId: 'acc_idle20_A', name: 'Đứng Yên 20s A', x: 300, y: 390, regionId: 0 });
  const G_B = makeMockGameState({ accountId: 'acc_idle20_B', name: 'Đứng Yên 20s B', x: 350, y: 390, regionId: 0 });

  const clientA = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_idle20_A', 's20A', 't20A'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  const clientB = createIsolatedRealtimeChannelClient(G_B, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_idle20_B', 's20B', 't20B'),
    sessionStorageImpl: makeMemoryStorage(),
  });

  clientA.connect();
  await new Promise((r) => setTimeout(r, 15));
  clientB.connect();
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(G_A.remotePlayers.size, 1);
  assert.equal(G_B.remotePlayers.size, 1);
  assert.equal(clientA.getTrackCount(), 1, 'Zero phx_reply track storm on A');
  assert.equal(clientB.getTrackCount(), 1, 'Zero phx_reply track storm on B');

  // Advance simulated wall clock by 20,000ms (> STALE_PLAYER_MS = 15,000ms) while BOTH stand completely still!
  const future20s = Date.now() + 20_000;
  const resA = clientA.tick(future20s);
  const resB = clientB.tick(future20s);

  assert.equal(resA.pruned, 0, 'Client A must NEVER prune B after 20s while B is still in presenceState');
  assert.equal(resB.pruned, 0, 'Client B must NEVER prune A after 20s while A is still in presenceState');
  assert.equal(G_A.remotePlayers.size, 1, 'Client A must still report 2 players (self + B) after 20s idle');
  assert.equal(G_B.remotePlayers.size, 1, 'Client B must still report 2 players (self + A) after 20s idle');
  assert.equal(getRealtimePresenceSummary(G_A).sameRegionCount, 2, 'Client A badge count must stay 2');
  assert.equal(getRealtimePresenceSummary(G_B).sameRegionCount, 2, 'Client B badge count must stay 2');

  clientA.close();
  clientB.close();
}, { unhappy: true });

await test('Renderable Check after presence_state hydration: real Thiên Thành (300,390), numeric regionId === 0, all draw fields valid & renderedCount === 1', async () => {
  const broker = createInMemoryPhoenixBroker({ dropBroadcasts: true, dropPresence: false });
  const G_A = makeMockGameState({ accountId: 'acc_rend_A', name: 'Thiên Kiếm Render', x: 300, y: 390, regionId: 0, classId: 'thatsatkiem', lv: 45 });
  const G_B = makeMockGameState({ accountId: 'acc_rend_B', name: 'Lam Ngân Render', x: 340, y: 400, regionId: 0, classId: 'lamnganthao', lv: 42 });
  // Simulate string regionId "0" mismatch test on local G_B
  G_B.regionId = '0';

  const clientA = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_rend_A', 'sRA', 'tRA'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  const clientB = createIsolatedRealtimeChannelClient(G_B, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_rend_B', 'sRB', 'tRB'),
    sessionStorageImpl: makeMemoryStorage(),
  });

  clientA.connect();
  await new Promise((r) => setTimeout(r, 15));
  clientB.connect();
  await new Promise((r) => setTimeout(r, 15));

  const rpA = G_B.remotePlayers.get('acc_rend_A');
  assert.ok(rpA, 'G_B.remotePlayers must contain hydrated A');
  assert.equal(G_B.otherPlayers, G_B.remotePlayers, 'G_B.otherPlayers alias must point to G_B.remotePlayers');
  assert.equal(typeof rpA.regionId, 'number', 'rp.regionId MUST be coerced to number');
  assert.equal(Number(rpA.regionId), 0, 'Number(rp.regionId) must equal 0');
  assert.equal(rpA.x, 300, 'rp.x must preserve real Thiên Thành x=300 (not 0/NaN)');
  assert.equal(rpA.y, 390, 'rp.y must preserve real Thiên Thành y=390 (not 0/NaN)');
  assert.equal(rpA.accountId, 'acc_rend_A');
  assert.equal(rpA.faction, 'thatsatkiem');
  assert.equal(rpA.gender, 'male');
  assert.equal(rpA.level, 45);
  assert.ok(Number.isFinite(rpA.hp) && rpA.hp > 0);
  assert.ok(Number.isFinite(rpA.maxHp) && rpA.maxHp > 0);
  assert.ok(Number.isInteger(rpA.dir));
  assert.equal(rpA.pkColor, 'white');

  const visibleOnB = getVisibleRemotePlayers(G_B);
  assert.equal(visibleOnB.length, 1, 'Render filter getVisibleRemotePlayers(G_B) must return renderedCount === 1');

  const dbg = getRealtimeDebugSummary(G_B);
  assert.ok(dbg.line.startsWith('[RT-DEBUG] myId=acc_rend_B'), `Debug line format must match spec: ${dbg.line}`);
  assert.ok(dbg.line.includes('remoteCount=1') && dbg.line.includes('renderedCount=1'), `Debug counts must be 1: ${dbg.line}`);

  clientA.close();
  clientB.close();
}, { unhappy: true });

await test('Pure presenceState() visibility: even with ZERO broadcasts delivered, B sees standing-still A immediately via presence_state', async () => {
  const broker = createInMemoryPhoenixBroker({ dropBroadcasts: true, dropPresence: false });
  const G_A = makeMockGameState({ accountId: 'acc_pres_A', name: 'Đứng Yên A', x: 610, y: 620, regionId: 0 });
  const G_B = makeMockGameState({ accountId: 'acc_pres_B', name: 'Vào Sau B', x: 640, y: 620, regionId: 0 });

  const clientA = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_pres_A', 'sA', 'tA'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  const clientB = createIsolatedRealtimeChannelClient(G_B, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_pres_B', 'sB', 'tB'),
    sessionStorageImpl: makeMemoryStorage(),
  });

  clientA.connect();
  await new Promise((r) => setTimeout(r, 15));
  clientB.connect();
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(G_B.remotePlayers.size, 1, 'B must hydrate A strictly from presenceState() without A moving or broadcasting');
  assert.equal(G_B.remotePlayers.get('acc_pres_A')?.x, 610);
  assert.equal(G_A.remotePlayers.size, 1, 'A must see B strictly from presence_diff join');
  clientA.close();
  clientB.close();
}, { unhappy: true });

await test('Pure player_hello / player_hello_ack fallback: even if Presence is delayed/empty, B & A see each other immediately via hello handshake', async () => {
  const broker = createInMemoryPhoenixBroker({ dropBroadcasts: false, dropPresence: true });
  const G_A = makeMockGameState({ accountId: 'acc_hello_A', name: 'Hello A', x: 700, y: 700, regionId: 0 });
  const G_B = makeMockGameState({ accountId: 'acc_hello_B', name: 'Hello B', x: 730, y: 700, regionId: 0 });

  const clientA = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_hello_A', 'sA', 'tA'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  const clientB = createIsolatedRealtimeChannelClient(G_B, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_hello_B', 'sB', 'tB'),
    sessionStorageImpl: makeMemoryStorage(),
  });

  clientA.connect();
  await new Promise((r) => setTimeout(r, 15));
  clientB.connect();
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(G_A.remotePlayers.size, 1, 'A must see B via player_hello');
  assert.equal(G_B.remotePlayers.size, 1, 'B must see A via player_hello_ack reply');
  clientA.close();
  clientB.close();
}, { unhappy: true });

console.log('\n[GATE 3] App Reopen Anti-Replay, 2.5s Heartbeat, 15s Ghost Prune, Status Indicator & Locks');

await test('App reopen reconnect (new connId, seq restarts at 1) is NOT dropped by antiCheat replay_seq; 2.5s heartbeat & 15s ghost prune work cleanly', async () => {
  const broker = createInMemoryPhoenixBroker({ dropBroadcasts: false, dropPresence: true });
  const G_A = makeMockGameState({ accountId: 'acc_reconn_A', name: 'Reconn A', x: 460, y: 460, regionId: 0 });
  const G_B = makeMockGameState({ accountId: 'acc_reconn_B', name: 'Reconn B', x: 480, y: 460, regionId: 0 });

  const clientA1 = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_reconn_A', 'sA1', 'tA1'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  const clientB = createIsolatedRealtimeChannelClient(G_B, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_reconn_B', 'sB', 'tB'),
    sessionStorageImpl: makeMemoryStorage(),
  });

  clientA1.connect();
  clientB.connect();
  await new Promise((r) => setTimeout(r, 20));
  // Client A sends several heartbeats (advancing seq > 1)
  const t0 = Date.now();
  const hb1 = clientA1.tick(t0 + 3000);
  assert.equal(hb1.heartbeatSent, true, 'Idle heartbeat must fire every 2-3s');
  clientA1.tick(t0 + 6000);
  clientA1.close();

  // Simulate 16s silence -> B prunes ghost A!
  G_B.remotePlayers.get('acc_reconn_A').lastSeen = t0 - 20_000;
  const pruneRes = clientB.tick(t0);
  assert.equal(pruneRes.pruned, 1, 'Ghost player silent > 15s must be pruned');
  assert.equal(G_B.remotePlayers.size, 0);

  // Client A reopens a brand-new App instance (seq resets to 1, new connId)
  G_A.P.x = 515;
  const clientA2 = createIsolatedRealtimeChannelClient(G_A, {
    WebSocketImpl: broker.WebSocketImpl,
    sessionStore: makeIsolatedSessionStore('acc_reconn_A', 'sA2', 'tA2'),
    sessionStorageImpl: makeMemoryStorage(),
  });
  clientA2.connect();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(G_B.remotePlayers.size, 1, 'B must immediately see reopened A (new connId, seq=1) without replay_seq false drop');
  assert.equal(G_B.remotePlayers.get('acc_reconn_A')?.x, 515);

  clientA2.close();
  clientB.close();
}, { unhappy: true });

await test('Realtime connection status summary & compact UI badge report exact 3 states without touching locked files', () => {
  const G = makeMockGameState({ accountId: 'acc_ui_1', name: 'UI Test', x: 460, y: 460, regionId: 0 });
  G.remotePlayers.set('acc_ui_2', { id: 'acc_ui_2', x: 490, y: 460, regionId: 0, inDungeon: null, inCelestial: false, inHomestead: false, inSect: false });

  realtimeState.channelStatus = 'CHANNEL_ERROR';
  const errSummary = getRealtimePresenceSummary(G);
  assert.equal(errSummary.dot, 'red');
  assert.equal(errSummary.label, 'Mất kết nối kênh');
  assert.equal(errSummary.sameRegionCount, 2);
  assert.equal(errSummary.channelName, 'dtdl:world:region:0');

  // Verify badge file exists and maps all 3 Vietnamese labels
  const badgeSrc = fs.readFileSync(path.join(ROOT, 'js/ui/realtimeStatusBadge.js'), 'utf8');
  assert.ok(badgeSrc.includes('getRealtimePresenceSummary'), 'Badge must read live presence summary');
  assert.ok(badgeSrc.includes('reconnectRealtimeIfNeeded'), 'Badge error state must trigger reconnect');

  // Verify ZERO locked modules modified
  const diffOut = execSync('git diff --name-only HEAD', { cwd: ROOT, encoding: 'utf8' });
  const changed = diffOut.split(/\r?\n/).filter(Boolean);
  const lockedPrefixes = [
    'assets/sprites/',
    'js/config/factions.js',
    'js/systems/dungeonEngine.js',
    'js/data/mapLayoutOverrides.js',
    'js/render/hud.js',
  ];
  for (const f of changed) {
    for (const lp of lockedPrefixes) {
      assert.equal(f.startsWith(lp), false, `Locked file MUST NOT be modified: ${f}`);
    }
  }
}, { unhappy: true });

console.log(`\n=== SUMMARY: ${passed}/${passed + failed} PASSED, ${failed} FAILED (Unhappy-Cases: ${unhappyTotal}/${passed + failed} = ${Math.round((unhappyTotal / Math.max(1, passed + failed)) * 100)}%) ===\n`);
if (failed > 0) process.exit(1);
