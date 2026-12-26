// Comprehensive Unit & Integration Test Suite:
//   1. Atomic 1-1 Trade (Stackable Đan Phương + Unique +12 Equipment + Conservation + Toast Dedup <= 3)
//   2. Party State Machine (Zero Self-Kick on Re-invite / Foreign Party / Non-Leader / Receiver Guard)
//   3. Authoritative PvP 1v1 & Red PK Damage (Zero Fake Local Numbers, Real Defender HP Drop, Shield, HitId Dedup, Anti-Stale-Pos, 1 HP Duel End)
//   4. Isolated Party Chat (3 Players A/B/C: Auto-Show/Hide, Zero Channel Leak, Strict Join-Time Isolation, Disband Wipe)

import assert from 'node:assert/strict';

// Minimal DOM shim for testing Toast Dedup + Party HUD / Party Chat DOM in Node
class MiniEl {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.id = '';
    this._className = '';
    this.dataset = {};
    this.style = { cssText: '' };
    this.hidden = false;
    this.children = [];
    this.parentNode = null;
    this._text = '';
    this._innerHTML = '';
    this._attrs = {};
    this._listeners = {};
    this.scrollTop = 0;
    this.scrollHeight = 100;
    this.value = '';
    const self = this;
    this.classList = {
      _set: new Set(),
      add(...cs) { cs.forEach((c) => this._set.add(c)); self._className = [...this._set].join(' '); },
      remove(...cs) { cs.forEach((c) => this._set.delete(c)); self._className = [...this._set].join(' '); },
      contains(c) { return this._set.has(c); },
      toggle(c, f) { if (f === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); self._className = [...this._set].join(' '); },
    };
  }
  get className() { return this._className; }
  set className(v) {
    this._className = String(v || '');
    this.classList._set = new Set(this._className.split(/\s+/).filter(Boolean));
  }
  get isConnected() { return !!this.parentNode; }
  get childNodes() { return this.children; }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v ?? ''); }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) { this._innerHTML = String(v ?? ''); }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return this._attrs[k] ?? null; }
  appendChild(ch) {
    if (!ch) return ch;
    if (ch.parentNode) ch.parentNode.removeChild(ch);
    ch.parentNode = this;
    this.children.push(ch);
    return ch;
  }
  removeChild(ch) {
    const idx = this.children.indexOf(ch);
    if (idx >= 0) this.children.splice(idx, 1);
    ch.parentNode = null;
    return ch;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parentNode = null;
    this.children = [];
    for (const n of nodes) {
      if (n && n._isFragment) {
        for (const fc of [...n.children]) this.appendChild(fc);
      } else if (n) {
        this.appendChild(n);
      }
    }
  }
  addEventListener(ev, fn) { (this._listeners[ev] ||= []).push(fn); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (matchesSel(ch, sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
}
function matchesSel(el, sel) {
  if (!el || !sel) return false;
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel === '.ui-toast') return el.className.split(/\s+/).includes('ui-toast');
  if (sel === '.ui-toast:not(.ui-toast-out)') return el.className.split(/\s+/).includes('ui-toast') && !el.className.split(/\s+/).includes('ui-toast-out');
  return false;
}
const bodyEl = new MiniEl('body');
const mockDoc = {
  body: bodyEl,
  documentElement: new MiniEl('html'),
  hidden: false,
  createElement(tag) {
    if (tag === 'template') {
      const tpl = new MiniEl('template');
      tpl.content = { _isFragment: true, children: [] };
      Object.defineProperty(tpl, 'innerHTML', {
        set(v) { tpl._innerHTML = String(v || ''); const span = new MiniEl('div'); span.innerHTML = tpl._innerHTML; tpl.content.children = [span]; },
        get() { return tpl._innerHTML; },
      });
      return tpl;
    }
    return new MiniEl(tag);
  },
  getElementById(id) {
    const walk = (n) => {
      for (const ch of n.children) {
        if (ch.id === id) return ch;
        const hit = walk(ch);
        if (hit) return hit;
      }
      return null;
    };
    return walk(bodyEl);
  },
  querySelector(sel) { return bodyEl.querySelector(sel); },
  addEventListener() {},
};
globalThis.document = mockDoc;
globalThis.window = { innerWidth: 1280, innerHeight: 720, addEventListener() {} };

import { createPlayer } from '../js/entities/player.js';
import { showToast, clearAllToasts, getActiveToastCount } from '../js/core/uiManager.js';
import {
  buildCanonicalTradeItem,
  applyAtomicTradeSwapToPair,
} from '../js/systems/directTradeUI.js';
import {
  sendPartyInvite,
  acceptPartyInvite,
  handleIncomingPartyInvite,
  handleIncomingPartyInviteRejectedAlreadyInParty,
  addMemberToPartyOnAccept,
  applyIncomingPartySync,
  disbandParty,
  handleIncomingPartyDisbanded,
  isPartyMember,
  hasActiveParty,
  sendDuelInvite,
  acceptDuelInvite,
  isDuelCombatLive,
  setInteractionUiHooks,
} from '../js/systems/playerInteractionSystem.js';
import {
  setRealtimeBroadcastInterceptorForTest,
  processRealtimeBroadcast,
  dispatchPvpDamage,
  tryDamageRemotePlayers,
  handleIncomingPvpHit,
  canDealPvpDamageTo,
} from '../js/services/realtimeMultiplayer.js';
import {
  syncPartyChatMembership,
  clearAndHidePartyChat,
  sendPartyChatMessage,
  ingestIncomingPartyChatMessage,
  getPartyChatState,
  setPartyChatTransport,
} from '../js/systems/partyChatSystem.js';
import { chatService } from '../js/services/chatService.js';
import { resetAntiCheatTrackers } from '../js/services/antiCheat.js';

function makeGame(id, name, x = 2500, y = 2500, factionId = 'thatsatkiem') {
  const P = createPlayer(name, factionId);
  P.x = x;
  P.y = y;
  P.lv = 30;
  P.mhp = 1200;
  P.hp = 1200;
  P.gold = 5000;
  return {
    user: { id, displayName: name },
    P,
    sp: { id: factionId, n: 'Thất Sát Kiếm', c: '#ef4444', damageType: 'physical' },
    E: [],
    FX: [],
    B: [],
    remotePlayers: new Map(),
    pkMode: 'peace',
    activeDuel: null,
    partyId: null,
    partyLeaderId: null,
    partyMembers: [],
    myJoinedPartyAt: 0,
    isSafe: () => false,
    _said: [],
    say(msg) { this._said.push(msg); },
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('=== TRADE + PARTY + PVP + PARTY CHAT AUDIT ===');

// ---------------------------------------------------------------------------
// 1. ATOMIC 1-1 TRADE (STACKABLE + UNIQUE +12 + CONSERVATION + TOAST DEDUP)
// ---------------------------------------------------------------------------
test('1A. Atomic 1-1 Trade: Stackable Đan Phương (no uid) + Unique +12 Gear swaps cleanly with 100% conservation', () => {
  const playerA = {
    gold: 5000,
    bag: [
      { id: 'pillrec_001', n: 'Đan Phương Hồi Huyết', t: 2, k: 'recipe', stack: 5 },
      { id: 'herb_100', n: 'Linh Thảo Trăm Năm', t: 1, k: 'herb', stack: 10 },
    ],
  };
  const playerB = {
    gold: 2000,
    bag: [
      { uid: 'eq_blade_12', id: 'wpn_blade_4', n: 'Huyết Sát Đao', t: 4, enh: 12, slot: 'weapon' },
      { id: 'pillrec_001', n: 'Đan Phương Hồi Huyết', t: 2, k: 'recipe', stack: 3 },
    ],
  };

  // Canonical items MUST NOT synthesize fake uid for stackable Đan Phương!
  const offerAItem = buildCanonicalTradeItem(playerA.bag[0], 0, 0, 2);
  assert.equal(offerAItem.itemUid, '', 'Stackable item must keep itemUid empty');
  assert.equal(offerAItem.itemId, 'pillrec_001');
  assert.equal(offerAItem.qty, 2);
  assert.equal(offerAItem.isStackable, true);

  const offerBItem = buildCanonicalTradeItem(playerB.bag[0], 0, 0, 1);
  assert.equal(offerBItem.itemUid, 'eq_blade_12', 'Unique gear must preserve exact uid');
  assert.equal(offerBItem.enhance, 12);
  assert.equal(offerBItem.isStackable, false);

  const totalGoldBefore = playerA.gold + playerB.gold;
  const totalRecipeBefore = 5 + 3;

  const res = applyAtomicTradeSwapToPair(playerA, playerB, {
    offer_a_items: [offerAItem],
    offer_a_gold: 1200,
    offer_b_items: [offerBItem],
    offer_b_gold: 500,
  });
  assert.equal(res.ok, true, `Trade must succeed, got: ${JSON.stringify(res)}`);
  assert.equal(playerA.gold, 5000 - 1200 + 500);
  assert.equal(playerB.gold, 2000 - 500 + 1200);
  assert.equal(playerA.gold + playerB.gold, totalGoldBefore, 'Gold conservation law');

  // Verify A now has +12 blade & 3 remaining Đan Phương
  assert.ok(playerA.bag.some((x) => x.uid === 'eq_blade_12' && x.enh === 12), 'A received +12 weapon');
  const recA = playerA.bag.find((x) => x.id === 'pillrec_001');
  assert.equal(recA.stack, 3, 'A has 3 Đan Phương remaining');

  // Verify B merged 2 Đan Phương into existing stack of 3 -> 5 (no bloat, exact conservation!)
  const recBs = playerB.bag.filter((x) => x.id === 'pillrec_001');
  assert.equal(recBs.length, 1, 'Stackable merged into single slot on B');
  assert.equal(recBs[0].stack, 5, 'B now has 3 + 2 = 5 Đan Phương');
  assert.equal(recA.stack + recBs[0].stack, totalRecipeBefore, 'Item qty conservation law (0 dupe)');
  assert.ok(!playerB.bag.some((x) => x.uid === 'eq_blade_12'), 'B no longer holds traded weapon');
});

test('1B. Trade error names missing item clearly when actually removed before confirm', () => {
  const playerA = { gold: 1000, bag: [] };
  const playerB = { gold: 1000, bag: [] };
  const res = applyAtomicTradeSwapToPair(playerA, playerB, {
    offer_a_items: [{ itemUid: '', itemId: 'pillrec_001', name: 'Đan Phương Cửu Chuyển', qty: 1, isStackable: true }],
    offer_a_gold: 0,
    offer_b_items: [],
    offer_b_gold: 0,
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'ITEM_NOT_FOUND');
  assert.ok(res.error.includes('Đan Phương Cửu Chuyển'), 'Error must specify item name');
});

test('1C. Global Toast Dedup + Max 3 Visible Cap prevents 15-toast screen flooding', () => {
  clearAllToasts();
  // Fire same error 10 times consecutively -> strictly 1 toast!
  for (let i = 0; i < 10; i++) {
    showToast('⚠ Vật phẩm không còn tồn tại trong Bối Bao!', 'error', 3000);
  }
  assert.equal(getActiveToastCount(), 1, '10 identical toasts must deduplicate to 1');

  // Fire 10 distinct errors -> capped at <= 3 visible simultaneously!
  for (let i = 0; i < 10; i++) {
    showToast(`⚠ Lỗi riêng biệt số #${i}`, 'error', 3000);
  }
  assert.ok(getActiveToastCount() <= 3, `Visible toasts must stay <= 3, got ${getActiveToastCount()}`);
  clearAllToasts();
});

// ---------------------------------------------------------------------------
// 2. PARTY STATE MACHINE (ZERO SELF-KICK ON RE-INVITE / FOREIGN PARTY / MEMBER)
// ---------------------------------------------------------------------------
setInteractionUiHooks({ openPartyPrompt: () => {}, openDuelPrompt: () => {}, openTradePrompt: () => {}, refreshOpenMenu: () => {} });
test('2A. Party Invite Guards: Re-inviting teammate, foreign party, non-leader & receiver guard NEVER kick anyone', () => {
  globalThis.document = undefined;
  resetAntiCheatTrackers();
  const G_A = makeGame('user_a', 'Đạo Hữu A', 2500, 2500);
  const G_B = makeGame('user_b', 'Đội Trưởng B', 2560, 2500);
  const G_C = makeGame('user_c', 'Khách C', 2600, 2500);
  const G_D = makeGame('user_d', 'Đội Khác D', 2620, 2500);

  // Wire lightweight in-memory bus between A, B, C, D
  const peers = [G_A, G_B, G_C, G_D];
  setRealtimeBroadcastInterceptorForTest((evt, payload) => {
    for (const g of peers) {
      if (g.user.id !== payload.fromId) {
        processRealtimeBroadcast(g, evt, payload);
      }
    }
  });

  // B invites A -> A accepts -> Both in SAME party with leader = B
  let capturedInvite = null;
  const invRes = sendPartyInvite(G_B, { id: 'user_a', name: 'Đạo Hữu A' });
  assert.equal(invRes.ok, true);
  capturedInvite = { fromId: 'user_b', fromName: 'Đội Trưởng B', partyId: invRes.partyId };
  const accRes = acceptPartyInvite(G_A, capturedInvite);
  assert.equal(accRes.ok, true);
  // Sync B on accept
  addMemberToPartyOnAccept(G_B, 'user_a', 'Đạo Hữu A', invRes.partyId);

  const originalPartyId = G_B.partyId;
  assert.ok(originalPartyId, 'Party must have a unique partyId');
  assert.equal(G_A.partyId, originalPartyId);
  assert.equal(G_B.partyMembers.length, 2);
  assert.equal(G_A.partyMembers.length, 2);

  // BUG REPRO: B invites A a 2nd time -> MUST return ALREADY_IN_MY_PARTY & KEEP BOTH IN PARTY!
  const reInv = sendPartyInvite(G_B, { id: 'user_a', name: 'Đạo Hữu A', partyId: originalPartyId });
  assert.equal(reInv.ok, false);
  assert.equal(reInv.code, 'ALREADY_IN_MY_PARTY');
  assert.equal(G_B.partyId, originalPartyId, 'B MUST NOT be kicked from own party');
  assert.equal(G_A.partyId, originalPartyId, 'A MUST NOT be kicked from party');
  assert.equal(G_B.partyMembers.length, 2);
  assert.equal(G_A.partyMembers.length, 2);

  // Case 2: C is in another party -> B invites C -> blocked cleanly, neither party touched
  G_C.partyId = 'party_other_999';
  G_C.partyLeaderId = 'user_c';
  G_C.partyMembers = [{ id: 'user_c', name: 'Khách C', isLeader: true }, { id: 'user_d', name: 'Đội Khác D', isLeader: false }];
  const foreignInv = sendPartyInvite(G_B, { id: 'user_c', name: 'Khách C', partyId: 'party_other_999' });
  assert.equal(foreignInv.ok, false);
  assert.equal(foreignInv.code, 'TARGET_ALREADY_IN_PARTY');
  assert.equal(G_B.partyId, originalPartyId);
  assert.equal(G_C.partyId, 'party_other_999');

  // Case 3: A (non-leader) tries to invite someone -> blocked cleanly, A stays in party!
  const nonLeaderInv = sendPartyInvite(G_A, { id: 'user_x', name: 'Tân Thủ X' });
  assert.equal(nonLeaderInv.ok, false);
  assert.equal(nonLeaderInv.code, 'NOT_PARTY_LEADER');
  assert.equal(G_A.partyId, originalPartyId);
  assert.equal(G_A.partyMembers.length, 2);

  // Case 4: A already in party receives incoming invite from C -> auto-rejects softly, A NEVER kicked!
  const incCheck = handleIncomingPartyInvite(G_A, { fromId: 'user_c', fromName: 'Khách C', partyId: 'party_other_999' });
  assert.equal(incCheck.ok, false);
  assert.equal(incCheck.autoRejected, true);
  assert.equal(G_A.partyId, originalPartyId);
  assert.equal(G_A.partyMembers.length, 2);

  // Direct acceptPartyInvite while already in party -> hard blocked!
  const badAcc = acceptPartyInvite(G_A, { fromId: 'user_c', fromName: 'Khách C', partyId: 'party_other_999' });
  assert.equal(badAcc.ok, false);
  assert.equal(badAcc.code, 'SELF_ALREADY_IN_PARTY');
  assert.equal(G_A.partyId, originalPartyId);

  setRealtimeBroadcastInterceptorForTest(null);
  globalThis.document = mockDoc;
});

// ---------------------------------------------------------------------------
// 3. AUTHORITATIVE PVP 1v1 & RED PK REAL HP DAMAGE (ZERO FAKE DAMAGE NUMBERS)
// ---------------------------------------------------------------------------
test('3A. PvP 1v1 Duel: Zero fake local damage in peace, REAL defender HP drop, shield absorb, hitId dedup, stale pos blocked, 1 HP duel end', () => {
  globalThis.document = undefined;
  resetAntiCheatTrackers();
  const G_A = makeGame('pvp_a', 'Kiếm Khách A', 2500, 2500, 'thatsatkiem');
  const G_B = makeGame('pvp_b', 'Pháp Sư B', 2560, 2500, 'hanbang');
  G_A.P.mhp = 1000; G_A.P.hp = 1000;
  G_B.P.mhp = 600; G_B.P.hp = 600; G_B.P.shieldHp = 80;

  // Mutual remote visibility
  G_A.remotePlayers.set('pvp_b', { id: 'pvp_b', name: 'Pháp Sư B', x: 2560, y: 2500, hp: 600, mhp: 600, shieldHp: 80, lv: 30, atk: 120, pkMode: 'peace' });
  G_B.remotePlayers.set('pvp_a', { id: 'pvp_a', name: 'Kiếm Khách A', x: 2500, y: 2500, hp: 1000, mhp: 1000, shieldHp: 0, lv: 30, atk: 180, pkMode: 'peace' });

  const deliveredEvents = [];
  setRealtimeBroadcastInterceptorForTest((evt, payload) => {
    deliveredEvents.push({ evt, payload });
    if (payload.fromId === 'pvp_a') processRealtimeBroadcast(G_B, evt, payload);
    else if (payload.fromId === 'pvp_b') processRealtimeBroadcast(G_A, evt, payload);
  });

  // 1) In Peace Mode with NO duel -> attack MUST send 0 hits & draw 0 fake numbers!
  const peaceHits = tryDamageRemotePlayers(G_A, 2560, 2500, 120, 150, { isSkill: false, damageType: 'physical' });
  assert.equal(peaceHits, 0, 'Peace mode must deal 0 PvP hits');
  assert.equal(G_A.FX.length, 0, 'ZERO fake local damage numbers allowed in peace mode');
  assert.equal(G_B.P.hp, 600);

  // 2) Start 1v1 Duel (simulate countdown already elapsed 4s ago)
  sendDuelInvite(G_A, G_A.remotePlayers.get('pvp_b'));
  const startMs = Date.now() - 4000;
  acceptDuelInvite(G_B, { fromId: 'pvp_a', fromName: 'Kiếm Khách A', fromX: 2500, fromY: 2500 }, startMs);
  assert.ok(G_A.activeDuel && G_B.activeDuel, 'Both players must have activeDuel');
  assert.equal(G_A.activeDuel.duelId, G_B.activeDuel.duelId, 'Both must share exact duelId');
  assert.equal(isDuelCombatLive(G_A), true);
  assert.equal(isDuelCombatLive(G_B), true);

  // 3) Basic attack hit (rawDamage 220 -> shield absorbs 80, real HP drops!)
  const hit1Sent = dispatchPvpDamage(G_A, {
    hitId: 'hit_duel_1',
    targetUserId: 'pvp_b',
    rawDamage: 220,
    damageType: 'physical',
    skillId: 'basic',
    isSkill: false,
  });
  assert.equal(hit1Sent, true);
  assert.ok(G_B.P.hp < 600, `Defender B real HP MUST drop (got ${G_B.P.hp})`);
  assert.equal(G_B.P.shieldHp, 0, 'Shield must absorb first');
  assert.equal(G_A.remotePlayers.get('pvp_b').hp, G_B.P.hp, 'Attacker A remote HP bar MUST match Defender B real HP 100%');
  assert.ok(G_A.FX.some((fx) => fx.k === 't' && fx.txt.startsWith('-')), 'Attacker A shows confirmed real damage popup');

  // 4) Replay exact same hitId -> MUST be deduplicated (no double damage!)
  const hpAfterHit1 = G_B.P.hp;
  const dupRes = handleIncomingPvpHit(G_B, 'pvp_a', {
    hitId: 'hit_duel_1',
    fromId: 'pvp_a',
    toId: 'pvp_b',
    rawDamage: 220,
    damageType: 'physical',
    duelId: G_B.activeDuel.duelId,
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.reason, 'duplicate_hit');
  assert.equal(G_B.P.hp, hpAfterHit1, 'Duplicate hitId must NOT reduce HP again');

  // 5) Stale `pos` packet with old full HP (600) arrives within 1200ms -> MUST NOT overwrite A's confirmed HP!
  processRealtimeBroadcast(G_A, 'pos', {
    id: 'pvp_b',
    fromId: 'pvp_b',
    name: 'Pháp Sư B',
    x: 2562,
    y: 2500,
    hp: 600,
    mhp: 600,
    lv: 30,
    seq: 9999,
    ts: Date.now(),
    sig: '', // bypass won't pass sig; verify via valid hp_sync protection
  });
  assert.equal(G_A.remotePlayers.get('pvp_b').hp, hpAfterHit1, 'Confirmed HP must NOT snap back to full');

  // 6) Skill finisher drops B to 1 HP -> Duel ends cleanly on BOTH machines!
  // Wait 60ms spacing via antiCheat reset so rate window allows immediate test strike
  resetAntiCheatTrackers();
  dispatchPvpDamage(G_A, {
    hitId: 'hit_duel_finisher',
    targetUserId: 'pvp_b',
    rawDamage: 900,
    damageType: 'true',
    skillId: 'thatsat_ult',
    isSkill: true,
    isCrit: true,
  });
  assert.equal(G_B.activeDuel, null, 'Duel must finish on Defender B');
  assert.equal(G_A.activeDuel, null, 'Duel must finish on Attacker A');
  assert.ok(G_B.P.hp >= 1, '1v1 Duel must NEVER kill/drop HP to 0');
  assert.ok(G_A._said.some((m) => m.includes('CHIẾN THẮNG')), 'A sees Victory banner');
  assert.ok(G_B._said.some((m) => m.includes('THẤT BẠI')), 'B sees Defeat banner');

  setRealtimeBroadcastInterceptorForTest(null);
  globalThis.document = mockDoc;
});

// ---------------------------------------------------------------------------
// 4. ISOLATED PARTY CHAT (3 PLAYERS A, B, C — STRICT JOIN-TIME ISOLATION & WIPE)
// ---------------------------------------------------------------------------
test('4A. Isolated Party Chat (A, B, C): Hidden without party, Zero world/system leak, C joins late & sees 0 old msgs, Disband wipes all', () => {
  clearAndHidePartyChat();
  const worldBefore = chatService.getMessages('world').length;
  const sysBefore = chatService.getMessages('system').length;

  const G_A = makeGame('pc_a', 'Đội Trưởng A');
  const G_B = makeGame('pc_b', 'Thành Viên B');
  const G_C = makeGame('pc_c', 'Người Vào Sau C');

  // Before forming party -> cannot send party chat
  assert.equal(hasActiveParty(G_A), false);
  const preRes = sendPartyChatMessage(G_A, 'Không có đội');
  assert.equal(preRes.ok, false);
  assert.equal(preRes.code, 'NO_PARTY');

  // Ephemeral in-memory channel registry simulating Supabase `party_chat:<partyId>` (zero DB history!)
  const roomSubs = new Map(); // partyId -> Set<{G, msgs}>
  const perClientMsgs = new Map([[G_A, []], [G_B, []], [G_C, []]]);

  // Simulate independent browser tabs by routing ephemeral broadcast ONLY to currently subscribed members
  const subscribeTab = (G, pid) => {
    if (!roomSubs.has(pid)) roomSubs.set(pid, new Set());
    roomSubs.get(pid).add(G);
  };
  const unsubscribeTab = (G, pid) => {
    roomSubs.get(pid)?.delete(G);
  };
  const sendFromTab = (senderG, text, nowMs) => {
    const pid = senderG.partyId;
    const msg = {
      msgId: `m_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      partyId: pid,
      senderId: senderG.user.id,
      senderName: senderG.P.name,
      isLeader: senderG.partyLeaderId === senderG.user.id,
      text,
      sentAt: nowMs,
    };
    const subs = roomSubs.get(pid) || new Set();
    for (const tabG of subs) {
      if (tabG.partyId === pid && msg.sentAt >= tabG.myJoinedPartyAt) {
        perClientMsgs.get(tabG).push(msg);
      }
    }
    return msg;
  };

  const T1 = 1_700_000_000_000;
  const PID = 'party_abc_01';

  // A & B form party at T1
  G_A.partyId = PID; G_A.partyLeaderId = 'pc_a'; G_A.myJoinedPartyAt = T1;
  G_A.partyMembers = [{ id: 'pc_a', name: 'Đội Trưởng A', isLeader: true }, { id: 'pc_b', name: 'Thành Viên B', isLeader: false }];
  G_B.partyId = PID; G_B.partyLeaderId = 'pc_a'; G_B.myJoinedPartyAt = T1;
  G_B.partyMembers = [...G_A.partyMembers];
  subscribeTab(G_A, PID);
  subscribeTab(G_B, PID);

  // Also test real `partyChatSystem.js` module directly with DOM button visibility!
  const sentOnBus = [];
  setPartyChatTransport({
    subscribe: () => {},
    unsubscribe: () => {},
    broadcast: (pid, m) => sentOnBus.push({ pid, m }),
  });
  syncPartyChatMembership(G_A);
  const toggleBtn = document.getElementById('partyChatToggleBtn');
  assert.ok(toggleBtn && toggleBtn.hidden === false, 'Party Chat button MUST appear when in Party');

  const msg1Res = sendPartyChatMessage(G_A, 'Tin số 1 trước khi C vào', T1 + 100);
  assert.equal(msg1Res.ok, true);
  assert.equal(getPartyChatState().messages.length, 1);
  // Confirm ZERO leak into World / System chat!
  assert.equal(chatService.getMessages('world').length, worldBefore, 'Party chat MUST NOT leak into World chat');
  assert.equal(chatService.getMessages('system').length, sysBefore, 'Party chat MUST NOT leak into System chat');

  // Route msg1 across A & B tabs (C is NOT in party yet)
  const msg1 = sendFromTab(G_A, 'Tin số 1 trước khi C vào', T1 + 100);
  assert.equal(perClientMsgs.get(G_A).length, 1);
  assert.equal(perClientMsgs.get(G_B).length, 1);
  assert.equal(perClientMsgs.get(G_C).length, 0);

  // C joins LATER at T2 = T1 + 5000
  const T2 = T1 + 5000;
  G_C.partyId = PID; G_C.partyLeaderId = 'pc_a'; G_C.myJoinedPartyAt = T2;
  G_C.partyMembers = [...G_A.partyMembers, { id: 'pc_c', name: 'Người Vào Sau C', isLeader: false }];
  subscribeTab(G_C, PID);

  // Switch real module context to C (simulating C's fresh client) and try replaying old msg1!
  clearAndHidePartyChat();
  G_C.myJoinedPartyAt = T2;
  syncPartyChatMembership(G_C);
  const lateAccepted = ingestIncomingPartyChatMessage(G_C, msg1);
  assert.equal(lateAccepted, false, 'C MUST reject any message with sentAt < C.myJoinedPartyAt!');
  assert.equal(getPartyChatState().messages.length, 0, 'C MUST see 0 messages from before joining');

  // Now A sends msg2 AFTER C joined (T2 + 200) -> A, B, AND C all see msg2!
  const msg2 = sendFromTab(G_A, 'Tin số 2 sau khi C vào', T2 + 200);
  const cGotMsg2 = ingestIncomingPartyChatMessage(G_C, msg2);
  assert.equal(cGotMsg2, true, 'C MUST receive messages sent after joining');
  assert.equal(getPartyChatState().messages.length, 1);
  assert.equal(getPartyChatState().messages[0].text, 'Tin số 2 sau khi C vào');
  assert.equal(perClientMsgs.get(G_A).length, 2);
  assert.equal(perClientMsgs.get(G_B).length, 2);
  assert.equal(perClientMsgs.get(G_C).length, 1);

  // Leader disbands party -> wipes 100% messages, hides button, unsubscribes!
  disbandParty(G_A);
  handleIncomingPartyDisbanded(G_C, { fromId: 'pc_a', fromName: 'Đội Trưởng A', partyId: PID });
  assert.equal(hasActiveParty(G_A), false);
  assert.equal(hasActiveParty(G_C), false);
  assert.equal(getPartyChatState().messages.length, 0, 'Disband MUST wipe 100% party messages');
  assert.equal(document.getElementById('partyChatToggleBtn').hidden, true, 'Disband MUST hide Party Chat button');
  unsubscribeTab(G_A, PID); unsubscribeTab(G_B, PID); unsubscribeTab(G_C, PID);
});

console.log(`\nALL ${passed}/${passed} TESTS PASSED!`);
