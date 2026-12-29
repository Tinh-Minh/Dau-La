// Anti-Cheat Engine: Movement/Speedhack Guard, PK Damage/Range/Cooldown Bounds,
// Replay Protection, and Economy Jump Auditor.

import { WW, WH } from '../config/constants.js';

const BASE_WALK_PX_PER_SEC = 260;
const MOUNT_MULT_MAX = 2.6;
const DASH_GRACE_PX = 360;
const MAX_PK_RANGE_PX = 960;
const MIN_PK_HIT_INTERVAL_MS = 45;
const MAX_SEQ_HISTORY = 250;

const playerTrackers = new Map();
const teleportGraceUntil = new Map();
const rateBuckets = new Map();
const violationLog = [];

let _reportFn = null;

export function setAntiCheatReporter(fn) {
  _reportFn = typeof fn === 'function' ? fn : null;
}

export function grantTeleportGrace(playerId, durationMs = 2500) {
  if (!playerId) return;
  teleportGraceUntil.set(String(playerId), Date.now() + durationMs);
}

export function getAntiCheatStats() {
  return {
    trackedPlayers: playerTrackers.size,
    violationCount: violationLog.length,
    recentViolations: violationLog.slice(-15),
  };
}

export function recordViolation(playerId, type, detail = '') {
  const entry = {
    playerId: String(playerId || 'unknown'),
    type: String(type || 'unknown'),
    detail: String(detail || '').slice(0, 160),
    ts: Date.now(),
  };
  violationLog.push(entry);
  if (violationLog.length > 200) violationLog.shift();
  if (_reportFn) {
    try { _reportFn(entry); } catch { /* ignore */ }
  }
  return entry;
}

export function checkRateLimit(bucketKey, maxCount, windowMs) {
  const now = Date.now();
  let arr = rateBuckets.get(bucketKey);
  if (!arr) {
    arr = [];
    rateBuckets.set(bucketKey, arr);
  }
  const cutoff = now - windowMs;
  while (arr.length && arr[0] < cutoff) arr.shift();
  if (arr.length >= maxCount) return false;
  arr.push(now);
  return true;
}

export function computeEnvelopeDigest(senderId, eventName, seq, ts) {
  const raw = `dtdl_rt_v1::${senderId}::${eventName}::${seq}::${ts}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function validateEnvelope(payload, eventName) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'invalid_payload' };
  }
  const senderId = String(
    (eventName === 'pos' || eventName === 'player_hello' || eventName === 'player_hello_ack')
      ? (payload.fromId || payload.id || '')
      : (payload.fromId || ''),
  );
  if (!senderId || senderId.length > 64) {
    return { ok: false, reason: 'missing_sender_id' };
  }
  if (payload.fromId && payload.id && String(payload.fromId) !== String(payload.id)) {
    recordViolation(senderId, 'identity_mismatch', `${payload.fromId} != ${payload.id}`);
    return { ok: false, reason: 'identity_mismatch' };
  }
  const now = Date.now();
  const ts = Number(payload.ts || 0);
  const maxSkewMs = (eventName === 'pos' || eventName === 'player_hello' || eventName === 'player_hello_ack' || eventName === 'force_pos_sync')
    ? 120000
    : 30000;
  if (!Number.isFinite(ts) || Math.abs(now - ts) > maxSkewMs) {
    return { ok: false, reason: 'stale_or_future_ts' };
  }
  const seq = Number(payload.seq);
  if (!Number.isInteger(seq) || seq < 1) {
    return { ok: false, reason: 'missing_seq' };
  }
  const expectedSig = computeEnvelopeDigest(senderId, eventName, seq, ts);
  if (payload.sig !== expectedSig) {
    recordViolation(senderId, 'bad_envelope_sig', eventName);
    return { ok: false, reason: 'bad_envelope_sig' };
  }

  let tracker = playerTrackers.get(senderId);
  if (!tracker) {
    tracker = { lastSeq: 0, connId: payload.connId ? String(payload.connId) : null, x: null, y: null, layer: null, posTs: 0, lastHitAt: 0 };
    playerTrackers.set(senderId, tracker);
    if (playerTrackers.size > MAX_SEQ_HISTORY) {
      const oldestKey = playerTrackers.keys().next().value;
      if (oldestKey) playerTrackers.delete(oldestKey);
    }
  }
  const incomingConnId = payload.connId ? String(payload.connId) : null;
  if (incomingConnId && tracker.connId && incomingConnId !== tracker.connId) {
    // Player reconnected with a fresh app/socket session -> allow seq to restart cleanly without false replay drops
    tracker.connId = incomingConnId;
    tracker.lastSeq = 0;
  } else if (incomingConnId && !tracker.connId) {
    tracker.connId = incomingConnId;
  }
  if (seq <= tracker.lastSeq) {
    return { ok: false, reason: 'replay_seq' };
  }
  tracker.lastSeq = seq;
  return { ok: true, senderId, tracker };
}

function layerKeyOf(p) {
  return `${p.inDungeon || ''}|${p.inCelestial ? 1 : 0}|${p.inHomestead ? 1 : 0}|${p.inSect ? 1 : 0}`;
}

export function validateMovementSample(payload) {
  const x = Number(payload.x);
  const y = Number(payload.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return { ok: false, reason: 'nan_coords' };
  }
  if (x < -120 || y < -120 || x > WW + 120 || y > WH + 120) {
    recordViolation(payload.id, 'out_of_world_bounds', `${Math.round(x)},${Math.round(y)}`);
    return { ok: false, reason: 'out_of_world_bounds' };
  }

  const id = String(payload.id || '');
  const now = Date.now();
  let tracker = playerTrackers.get(id);
  if (!tracker) {
    tracker = { lastSeq: 0, x, y, layer: layerKeyOf(payload), posTs: now, lastHitAt: 0 };
    playerTrackers.set(id, tracker);
    return { ok: true, x, y };
  }

  const curLayer = layerKeyOf(payload);
  const graced = (teleportGraceUntil.get(id) || 0) > now;
  const layerChanged = tracker.layer !== null && tracker.layer !== curLayer;

  if (tracker.x !== null && tracker.posTs > 0 && !layerChanged && !graced) {
    const dist = Math.hypot(x - tracker.x, y - tracker.y);
    const elapsedMs = now - tracker.posTs;
    // Standing-still heartbeats (dist <= 1) and long-gap resyncs (> 10s) are ALWAYS valid!
    if (dist > 1 && elapsedMs <= 10000) {
      const dtSec = Math.max(0.05, Math.min(10.0, elapsedMs / 1000));
      const maxSpd = BASE_WALK_PX_PER_SEC * (payload.mounted ? MOUNT_MULT_MAX : 1.45);
      const maxAllowed = maxSpd * dtSec + DASH_GRACE_PX;
      if (dist > maxAllowed) {
        recordViolation(id, 'speedhack_or_teleport', `dist=${Math.round(dist)} max=${Math.round(maxAllowed)}`);
        return { ok: false, reason: 'speedhack_or_teleport', clampedX: tracker.x, clampedY: tracker.y };
      }
    }
  }

  tracker.x = x;
  tracker.y = y;
  tracker.layer = curLayer;
  tracker.posTs = now;
  return { ok: true, x, y };
}

export function validateIncomingPkHit({ payload, attackerRp, defenderP, inDuelWithAttacker, allowSelfDefense = false }) {
  const fromId = String(payload.fromId || payload.attackerUserId || '');
  const toId = String(payload.toId || payload.targetUserId || '');
  if (!fromId || !toId || fromId === toId) {
    return { ok: false, reason: 'invalid_pk_ids' };
  }
  if (!attackerRp) {
    recordViolation(fromId, 'ghost_pk_hit', 'Attacker not present in active map');
    return { ok: false, reason: 'attacker_not_visible' };
  }
  if (!inDuelWithAttacker && !allowSelfDefense && attackerRp.pkMode !== 'pk') {
    recordViolation(fromId, 'pk_without_mode', 'Hit without Duel or Red PK mode');
    return { ok: false, reason: 'pk_mode_inactive' };
  }

  const dist = Math.hypot((attackerRp.x || 0) - (defenderP.x || 0), (attackerRp.y || 0) - (defenderP.y || 0));
  if (dist > MAX_PK_RANGE_PX) {
    recordViolation(fromId, 'pk_range_hack', `dist=${Math.round(dist)}`);
    return { ok: false, reason: 'out_of_range' };
  }

  const now = Date.now();
  let tracker = playerTrackers.get(fromId);
  if (!tracker) {
    tracker = { lastSeq: 0, x: attackerRp.x, y: attackerRp.y, layer: layerKeyOf(attackerRp), posTs: now, lastHitAt: 0 };
    playerTrackers.set(fromId, tracker);
  }
  if (now - tracker.lastHitAt < MIN_PK_HIT_INTERVAL_MS) {
    recordViolation(fromId, 'pk_hit_flood', `interval=${now - tracker.lastHitAt}ms`);
    return { ok: false, reason: 'hit_cooldown' };
  }
  tracker.lastHitAt = now;

  const lv = Math.max(1, Math.min(120, Number(attackerRp.lv || 1)));
  const atk = Math.max(10, Math.min(50000, Number(attackerRp.atk || 25)));
  const maxSaneDmg = Math.max(180, Math.round(atk * 7.5 + lv * 45));
  const rawDmg = Number(payload.rawDamage ?? payload.dmg);
  if (!Number.isFinite(rawDmg) || rawDmg <= 0) {
    return { ok: false, reason: 'invalid_dmg' };
  }
  const safeDmg = Math.min(maxSaneDmg, Math.max(1, Math.round(rawDmg)));
  if (rawDmg > maxSaneDmg * 1.5) {
    recordViolation(fromId, 'dmg_tamper', `sent=${Math.round(rawDmg)} max=${maxSaneDmg}`);
  }
  return { ok: true, dmg: safeDmg };
}

export function resetAntiCheatTrackers() {
  playerTrackers.clear();
  teleportGraceUntil.clear();
  rateBuckets.clear();
  violationLog.length = 0;
}
