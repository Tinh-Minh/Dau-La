// True Support Buff, Heal, Shield, Cleanse, Utility & Contribution System (v2.12.0)
// - Pure zero-dependency leaf module (ZERO circular imports!)
// - Decouples Support effectiveness (`supportPower`) from `baseAtk` (scales off maxMP + Lv + faction supportFactor)
// - Resolves all valid allies: Self, Party members, Sect allies, Personal Disciples, Children, Companions & Summons
// - Implements 14 real stat buffs/utilities & enemy debuffs (`enemyWeakenPct`, `enemyVulnerablePct`)
// - Syncs live ally buffs across Multiplayer via `ally_buff_sync`
// - Credits Heal, Shield Absorption & 25% Buff-Amplified Ally Damage directly into Dungeon/Boss `contributionScore`!

var _allyBuffBroadcaster = null;
var _partyMemberChecker = null;
var _duelEnemyChecker = null;
var _dungeonSupportScoreSink = null;

export function setSupportRealtimeHooks({ broadcastAllyBuff, isPartyMember, isDuelEnemy, onDungeonSupportScore } = {}) {
  if (typeof broadcastAllyBuff === 'function') _allyBuffBroadcaster = broadcastAllyBuff;
  if (typeof isPartyMember === 'function') _partyMemberChecker = isPartyMember;
  if (typeof isDuelEnemy === 'function') _duelEnemyChecker = isDuelEnemy;
  if (typeof onDungeonSupportScore === 'function') _dungeonSupportScoreSink = onDungeonSupportScore;
}

function finite(v, fb = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

/**
 * Support Power scales strictly from Max MP + Level + Spirit + Faction Support Factor
 * (so Support classes heal & shield massively WITHOUT needing high baseAtk!).
 */
export function calcSupportPower(P, faction = null) {
  if (!P) return 40;
  const maxMp = Math.max(50, finite(P.mmp, 100));
  const lv = Math.max(1, finite(P.lv, 1));
  const spi = finite(P.attrs?.spi, 5);
  const magicPwr = Math.max(0, finite(P.magicPower, 0));
  const facFactor = finite(faction?.baseStats?.supportFactor, 1.0);
  const val = (maxMp * 0.42 + magicPwr * 0.55 + lv * 10 + spi * 3.5) * Math.max(0.5, facFactor);
  return Number.isFinite(val) ? Math.max(20, Math.round(val)) : 40;
}

/**
 * Resolve every valid allied target within `radius` of `(originX, originY)`:
 * - Local player (`G.P`) if `includeSelf`
 * - Personal Disciples / Children / Companions (`G.retinue`, `G.companions`) & Summons (`G.summons`)
 * - Online Party members (`partyId` / `G.partyMembers`) & same-Sect allies (unless in Duel/hostile PK)
 */
export function resolveAlliedTargets(G, originX, originY, radius = 360, opts = {}) {
  const includeSelf = opts.includeSelf !== false;
  const localPlayer = (includeSelf && G?.P) ? G.P : null;
  const companions = [];
  const remoteAllies = [];
  const r = Math.max(60, finite(radius, 360));

  for (const list of [G?.retinue, G?.companions, G?.summons]) {
    if (!Array.isArray(list)) continue;
    for (const u of list) {
      if (!u || u.downTimer > 0) continue;
      if (Math.hypot((u.x ?? originX) - originX, (u.y ?? originY) - originY) <= r) {
        companions.push(u);
      }
    }
  }

  const selfUid = String(G?.user?.id || G?._guestRtId || '');
  const selfSectId = G?.P?.sect?.id || G?.P?.sect?.sectId || null;
  const partyIds = new Set(
    Array.isArray(G?.partyMembers) ? G.partyMembers.map((m) => String(m?.id || m?.userId || m)) : []
  );

  if (G?.remotePlayers instanceof Map) {
    for (const [rid, rp] of G.remotePlayers.entries()) {
      if (!rp || String(rid) === selfUid) continue;
      if (Math.hypot((rp.x ?? 0) - originX, (rp.y ?? 0) - originY) > r) continue;
      if (_duelEnemyChecker && _duelEnemyChecker(G, rid)) continue;
      if (rp.pkMode === 'red' && G?.pkMode === 'red' && !partyIds.has(String(rid))) continue;
      const inParty = partyIds.has(String(rid)) || (_partyMemberChecker ? !!_partyMemberChecker(G, rid) : false);
      const sameSect = !!(selfSectId && rp.sectId && String(rp.sectId) === String(selfSectId));
      if (inParty || sameSect) {
        remoteAllies.push({ id: String(rid), player: rp, inParty, sameSect });
      }
    }
  }

  return { localPlayer, companions, remoteAllies };
}

/**
 * Record Support contribution into 100 Dungeons & World Boss scoreboards (1.0x Heal/Shield, 0.25x Buff-Amp DPS).
 */
export function recordSupportContribution(G, supporterUid, amount, kind = 'heal', supporterName = null) {
  const pts = Math.max(0, Math.round(finite(amount, 0)));
  if (!G || pts <= 0) return 0;
  const uid = String(supporterUid || G.user?.id || 'local_self');
  if (!G.supportContributions) G.supportContributions = {};
  if (!G.supportContributions[uid]) {
    G.supportContributions[uid] = { heal: 0, shield: 0, buffAssist: 0, total: 0 };
  }
  const bucket = G.supportContributions[uid];
  if (kind === 'shield') bucket.shield += pts;
  else if (kind === 'buff_assist') bucket.buffAssist += pts;
  else bucket.heal += pts;
  bucket.total += pts;

  if (G.dungeon && G.dungeon.isDungeon100 && G.dungeon.contributions instanceof Map) {
    let rec = G.dungeon.contributions.get(uid);
    if (!rec) {
      rec = { user_id: uid, player_name: supporterName || G.P?.name || 'Hỗ Trợ', damage_dealt: 0, damage_tanked: 0, healing_done: 0 };
      G.dungeon.contributions.set(uid, rec);
    }
    rec.healing_done = (rec.healing_done || 0) + pts;
    if (_dungeonSupportScoreSink && G.dungeon.isServerAuthoritative && G.dungeon.serverInstanceId && uid === String(G.user?.id || '')) {
      _dungeonSupportScoreSink(G, pts);
    }
  }
  return pts;
}

/**
 * Apply or refresh a keyed buff on an entity (player, companion, disciple, or child).
 * Keyed by `buffKey` to prevent infinite stacking!
 */
export function applyBuffToEntity(entity, buffKey, spec = {}) {
  if (!entity || !buffKey) return null;
  if (!entity.supportBuffs || typeof entity.supportBuffs !== 'object') {
    entity.supportBuffs = {};
  }
  const dur = Math.max(0.5, finite(spec.duration, 6.0));
  const entry = {
    key: buffKey,
    label: spec.label || buffKey,
    sourceId: spec.sourceId || null,
    sourceName: spec.sourceName || null,
    sourceRef: spec.sourceRef || null,
    timer: dur,
    maxTimer: dur,
    atkPct: finite(spec.atkPct, 0),
    physicalPowerPct: finite(spec.physicalPowerPct, 0),
    magicPowerPct: finite(spec.magicPowerPct, 0),
    defPct: finite(spec.defPct, 0),
    atkSpeedPct: finite(spec.atkSpeedPct, 0),
    moveSpeedPct: finite(spec.moveSpeedPct, 0),
    critRatePct: finite(spec.critRatePct, 0),
    cdrPct: finite(spec.cdrPct, 0),
    lifestealPct: finite(spec.lifestealPct, 0),
    dmgReductionPct: finite(spec.dmgReductionPct, 0),
    armorPenPct: finite(spec.armorPenPct, 0),
    healRecvPct: finite(spec.healRecvPct, 0),
    hotPerSec: finite(spec.hotPerSec, 0),
    mpRegenPerSec: finite(spec.mpRegenPerSec, 0),
    immortal: !!spec.immortal,
    dmgShareToCaster: finite(spec.dmgShareToCaster, 0),
    allyStealth: !!spec.allyStealth,
    hotTick: 0.5,
  };
  entity.supportBuffs[buffKey] = entry;
  if (entry.immortal) {
    entity.undyingTimer = Math.max(finite(entity.undyingTimer, 0), dur);
  }
  if (entry.allyStealth) {
    entity.stealthTimer = Math.max(finite(entity.stealthTimer, 0), dur);
    entity.stealthSpeedBonus = Math.max(finite(entity.stealthSpeedBonus, 0), entry.moveSpeedPct || 0.30);
  }
  return entry;
}

/**
 * Aggregate all active support buffs on an entity (with hard safety caps & 0 NaN).
 */
export function getActiveBuffModifiers(entity) {
  const out = {
    atkPct: 0,
    physicalPowerPct: 0,
    magicPowerPct: 0,
    defPct: 0,
    atkSpeedPct: 0,
    moveSpeedPct: 0,
    critRatePct: 0,
    cdrPct: 0,
    lifestealPct: 0,
    dmgReductionPct: 0,
    armorPenPct: 0,
    healRecvPct: 0,
    hotPerSec: 0,
    mpRegenPerSec: 0,
    immortal: false,
    dmgSharePct: 0,
    dmgShareSourceId: null,
    dmgShareSourceRef: null,
    allyStealth: false,
    primaryBuffSourceId: null,
    primaryBuffSourceName: null,
  };
  if (!entity || !entity.supportBuffs) return out;
  for (const b of Object.values(entity.supportBuffs)) {
    if (!b || finite(b.timer, 0) <= 0) continue;
    out.atkPct += finite(b.atkPct, 0);
    out.physicalPowerPct += finite(b.physicalPowerPct, 0);
    out.magicPowerPct += finite(b.magicPowerPct, 0);
    out.defPct += finite(b.defPct, 0);
    out.atkSpeedPct += finite(b.atkSpeedPct, 0);
    out.moveSpeedPct += finite(b.moveSpeedPct, 0);
    out.critRatePct += finite(b.critRatePct, 0);
    out.cdrPct += finite(b.cdrPct, 0);
    out.lifestealPct += finite(b.lifestealPct, 0);
    out.dmgReductionPct += finite(b.dmgReductionPct, 0);
    out.armorPenPct += finite(b.armorPenPct, 0);
    out.healRecvPct += finite(b.healRecvPct, 0);
    out.hotPerSec += finite(b.hotPerSec, 0);
    out.mpRegenPerSec += finite(b.mpRegenPerSec, 0);
    if (b.immortal) out.immortal = true;
    if (b.allyStealth) out.allyStealth = true;
    if (finite(b.dmgShareToCaster, 0) > out.dmgSharePct) {
      out.dmgSharePct = Math.min(0.5, finite(b.dmgShareToCaster, 0));
      out.dmgShareSourceId = b.sourceId;
      out.dmgShareSourceRef = b.sourceRef;
    }
    if (!out.primaryBuffSourceId && b.sourceId && (b.atkPct > 0 || b.atkSpeedPct > 0 || b.critRatePct > 0)) {
      out.primaryBuffSourceId = b.sourceId;
      out.primaryBuffSourceName = b.sourceName;
    }
  }
  out.atkPct = Math.min(0.85, out.atkPct);
  out.physicalPowerPct = Math.min(0.85, out.physicalPowerPct);
  out.magicPowerPct = Math.min(0.85, out.magicPowerPct);
  out.defPct = Math.min(0.90, out.defPct);
  out.atkSpeedPct = Math.min(0.85, out.atkSpeedPct);
  out.moveSpeedPct = Math.min(0.65, out.moveSpeedPct);
  out.critRatePct = Math.min(45, out.critRatePct);
  out.cdrPct = Math.min(0.45, out.cdrPct);
  out.lifestealPct = Math.min(0.50, out.lifestealPct);
  out.dmgReductionPct = Math.min(0.60, out.dmgReductionPct);
  out.armorPenPct = Math.min(0.45, out.armorPenPct);
  out.healRecvPct = Math.min(0.60, out.healRecvPct);
  return out;
}

/**
 * Cleanse all negative CC & DoT debuffs immediately from an allied entity.
 */
export function cleanseEntity(entity, G = null) {
  if (!entity) return false;
  let cleared = false;
  if (entity.shockTimer > 0) { entity.shockTimer = 0; cleared = true; }
  if (entity.slow > 0) { entity.slow = 0; cleared = true; }
  if (entity.rooted > 0) { entity.rooted = 0; cleared = true; }
  if (entity.silenced > 0) { entity.silenced = 0; cleared = true; }
  if (entity.bleedTimer > 0) { entity.bleedTimer = 0; cleared = true; }
  if (entity.pillBuffs && entity.pillBuffs.poison > 0) { entity.pillBuffs.poison = 0; cleared = true; }
  if (G && Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: entity.x ?? 0, y: (entity.y ?? 0) - 70, txt: '✨ Giải Khống!', c: '#b9f6ca', life: 0.95, m: 0.95 });
  }
  return cleared;
}

/**
 * Apply an absorbing Shield to an allied entity (tracks sourceId for Support contribution!).
 */
export function applyShieldToEntity(entity, amount, duration = 5.0, sourceId = null, sourceName = null, G = null) {
  if (!entity) return 0;
  const val = Math.max(0, Math.round(finite(amount, 0)));
  if (val <= 0) return 0;
  const dur = Math.max(1.0, finite(duration, 5.0));
  entity.shieldHp = Math.max(finite(entity.shieldHp, 0), val);
  entity.shieldMax = Math.max(finite(entity.shieldMax, 0), entity.shieldHp);
  entity.shieldTimer = Math.max(finite(entity.shieldTimer, 0), dur);
  entity.shieldSourceId = sourceId || entity.shieldSourceId || null;
  entity.shieldSourceName = sourceName || entity.shieldSourceName || null;
  if (G && Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: entity.x ?? 0, y: (entity.y ?? 0) - 56, txt: `🛡 +${val} Khiên`, c: '#fff59d', life: 0.95, m: 0.95 });
  }
  return val;
}

/**
 * Heal an allied entity (respects `healRecvPct`) & credit Support contribution!
 */
export function healAlliedEntity(entity, rawAmount, sourceId = null, sourceName = null, G = null) {
  if (!entity) return 0;
  const mhp = Math.max(1, finite(entity.mhp ?? entity.maxHp, 100));
  const curHp = Math.max(0, finite(entity.hp, mhp));
  const mods = getActiveBuffModifiers(entity);
  const boosted = Math.max(1, Math.round(finite(rawAmount, 0) * (1 + mods.healRecvPct)));
  const newHp = Math.min(mhp, curHp + boosted);
  const actual = Math.max(0, Math.round(newHp - curHp));
  entity.hp = newHp;
  if (G && Array.isArray(G.FX) && boosted > 0) {
    G.FX.push({ k: 't', x: entity.x ?? 0, y: (entity.y ?? 0) - 30, txt: `+${boosted} HP`, c: '#69f0ae', life: 0.9, m: 0.9 });
  }
  if (G && actual > 0 && sourceId) {
    recordSupportContribution(G, sourceId, actual, 'heal', sourceName);
  }
  return actual;
}

/**
 * Restore MP to an allied entity with crisp blue floating feedback.
 */
export function restoreMpToEntity(entity, rawAmount, G = null) {
  if (!entity || entity.mmp == null) return 0;
  const amt = Math.max(1, Math.round(finite(rawAmount, 0)));
  const before = finite(entity.mp, 0);
  entity.mp = Math.min(finite(entity.mmp, 100), before + amt);
  const actual = Math.max(0, Math.round(entity.mp - before));
  if (G && Array.isArray(G.FX) && actual > 0) {
    G.FX.push({ k: 't', x: entity.x ?? 0, y: (entity.y ?? 0) - 42, txt: `+${actual} NL`, c: '#64b5f6', life: 0.8, m: 0.8 });
  }
  return actual;
}

/**
 * Apply an enemy Support debuff (`enemyWeakenPct` or `enemyVulnerablePct`).
 */
export function applyEnemyDebuff(enemy, debuffKey, spec = {}) {
  if (!enemy || !debuffKey) return null;
  if (!enemy.supportDebuffs || typeof enemy.supportDebuffs !== 'object') {
    enemy.supportDebuffs = {};
  }
  const dur = Math.max(0.5, finite(spec.duration, 4.0));
  const entry = {
    key: debuffKey,
    timer: dur,
    enemyWeakenPct: Math.min(0.45, Math.max(0, finite(spec.enemyWeakenPct, 0))),
    enemyVulnerablePct: Math.min(0.45, Math.max(0, finite(spec.enemyVulnerablePct, 0))),
    sourceId: spec.sourceId || null,
    sourceName: spec.sourceName || null,
  };
  enemy.supportDebuffs[debuffKey] = entry;
  return entry;
}

export function getEnemyDebuffModifiers(enemy) {
  const out = { weakenPct: 0, vulnerablePct: 0, vulnSourceId: null, vulnSourceName: null };
  if (!enemy || !enemy.supportDebuffs) return out;
  for (const d of Object.values(enemy.supportDebuffs)) {
    if (!d || finite(d.timer, 0) <= 0) continue;
    out.weakenPct = Math.max(out.weakenPct, finite(d.enemyWeakenPct, 0));
    if (finite(d.enemyVulnerablePct, 0) > out.vulnerablePct) {
      out.vulnerablePct = finite(d.enemyVulnerablePct, 0);
      out.vulnSourceId = d.sourceId;
      out.vulnSourceName = d.sourceName;
    }
  }
  return out;
}

/**
 * Broadcast & apply a full Support cast onto all valid allies (Local + Companions + Online Party/Sect!).
 */
export function applySupportPackageToAllies(G, {
  originX, originY, radius = 360,
  buffKey, label = 'Hỗ Trợ',
  effects = null,
  healAmt = 0,
  mpAmt = 0,
  shieldAmt = 0,
  shieldDur = 5.0,
  cleanse = false,
  reduceCdSec = 0,
  includeSelf = true,
  maxLowHpTargets = 0,
  color = '#69f0ae',
}) {
  const caster = G?.P;
  if (!caster) return { affectedCount: 0, targetIds: [] };
  const sourceId = String(G.user?.id || G._guestRtId || 'local_self');
  const sourceName = caster.name || 'Hỗ Trợ';
  const { localPlayer, companions, remoteAllies } = resolveAlliedTargets(G, originX, originY, radius, { includeSelf });

  let localList = [];
  if (localPlayer) localList.push(localPlayer);
  localList.push(...companions);

  if (maxLowHpTargets > 0 && localList.length > maxLowHpTargets) {
    localList.sort((a, b) => ((a.hp || 1) / (a.mhp || 100)) - ((b.hp || 1) / (b.mhp || 100)));
    localList = localList.slice(0, maxLowHpTargets);
  }

  for (const ent of localList) {
    if (cleanse) cleanseEntity(ent, G);
    if (effects && buffKey) {
      applyBuffToEntity(ent, buffKey, { ...effects, label, sourceId, sourceName, sourceRef: caster });
      if (G.FX && ent === caster && label) {
        G.FX.push({ k: 't', x: ent.x, y: ent.y - 60, txt: `✦ ${label}`, c: color, life: 1.0, m: 1.0 });
      }
    }
    if (shieldAmt > 0) applyShieldToEntity(ent, shieldAmt, shieldDur, sourceId, sourceName, G);
    if (healAmt > 0) healAlliedEntity(ent, healAmt, sourceId, sourceName, G);
    if (mpAmt > 0) restoreMpToEntity(ent, mpAmt, G);
    if (reduceCdSec > 0 && Array.isArray(ent.cd)) {
      for (let k = 0; k < ent.cd.length; k++) {
        if (ent.cd[k] > 0) ent.cd[k] = Math.max(0, ent.cd[k] - reduceCdSec);
      }
    }
  }

  // Broadcast Realtime `ally_buff_sync` to online Party / Sect allies!
  const targetIds = remoteAllies.map((r) => r.id);
  if (targetIds.length > 0 && _allyBuffBroadcaster) {
    _allyBuffBroadcaster(G, {
      casterId: sourceId,
      casterName: sourceName,
      targetIds,
      buffKey: buffKey || `sup_${Date.now()}`,
      label,
      effects: effects ? { ...effects, sourceRef: undefined } : null,
      healAmt: Math.round(finite(healAmt, 0)),
      mpAmt: Math.round(finite(mpAmt, 0)),
      shieldAmt: Math.round(finite(shieldAmt, 0)),
      shieldDur,
      cleanse: !!cleanse,
      reduceCdSec: finite(reduceCdSec, 0),
      color,
    });
  }

  return { affectedCount: localList.length + targetIds.length, targetIds };
}

/**
 * Ingest incoming Realtime `ally_buff_sync` on a teammate's client (Context B)!
 */
export function handleIncomingAllyBuffSync(G, payload) {
  if (!G || !G.P || !payload) return false;
  const selfUid = String(G.user?.id || G._guestRtId || '');
  const targets = Array.isArray(payload.targetIds) ? payload.targetIds.map(String) : [];
  if (targets.length > 0 && selfUid && !targets.includes(selfUid)) return false;

  const P = G.P;
  const sourceId = String(payload.casterId || payload.fromId || '');
  const sourceName = String(payload.casterName || 'Đồng Đội');
  const col = String(payload.color || '#69f0ae');

  if (payload.cleanse) cleanseEntity(P, G);
  if (payload.effects && payload.buffKey) {
    applyBuffToEntity(P, String(payload.buffKey), {
      ...payload.effects,
      label: String(payload.label || 'Buff Đồng Đội'),
      sourceId,
      sourceName,
      sourceRef: null,
    });
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: P.x, y: P.y - 64, txt: `✦ ${payload.label || 'Buff'} (${sourceName})`, c: col, life: 1.15, m: 1.15 });
    }
  }
  if (finite(payload.shieldAmt, 0) > 0) {
    applyShieldToEntity(P, payload.shieldAmt, finite(payload.shieldDur, 5.0), sourceId, sourceName, G);
  }
  if (finite(payload.healAmt, 0) > 0) {
    healAlliedEntity(P, payload.healAmt, sourceId, sourceName, G);
  }
  if (finite(payload.mpAmt, 0) > 0) {
    restoreMpToEntity(P, payload.mpAmt, G);
  }
  if (finite(payload.reduceCdSec, 0) > 0 && Array.isArray(P.cd)) {
    for (let k = 0; k < P.cd.length; k++) {
      if (P.cd[k] > 0) P.cd[k] = Math.max(0, P.cd[k] - finite(payload.reduceCdSec, 0));
    }
  }
  return true;
}

/**
 * Tick all Support buffs (HoT, MP regen, expiration) on local player, companions, and enemy debuffs.
 */
export function tickSupportBuffs(G, dt) {
  const safeDt = Math.min(Math.max(finite(dt, 0), 0), 0.1);
  const entities = [];
  if (G?.P) entities.push(G.P);
  if (Array.isArray(G?.retinue)) entities.push(...G.retinue);
  if (Array.isArray(G?.companions)) entities.push(...G.companions);

  for (const ent of entities) {
    if (!ent || !ent.supportBuffs) continue;
    for (const [key, b] of Object.entries(ent.supportBuffs)) {
      b.timer -= safeDt;
      if (b.hotPerSec > 0 || b.mpRegenPerSec > 0) {
        b.hotTick = (b.hotTick || 0.5) - safeDt;
        if (b.hotTick <= 0) {
          b.hotTick = 1.0;
          if (b.hotPerSec > 0) healAlliedEntity(ent, b.hotPerSec, b.sourceId, b.sourceName, G);
          if (b.mpRegenPerSec > 0 && ent === G.P) restoreMpToEntity(ent, b.mpRegenPerSec, G);
        }
      }
      if (b.timer <= 0) delete ent.supportBuffs[key];
    }
  }

  if (Array.isArray(G?.E)) {
    for (const e of G.E) {
      if (!e || e.dead || !e.supportDebuffs) continue;
      for (const [k, d] of Object.entries(e.supportDebuffs)) {
        d.timer -= safeDt;
        if (d.timer <= 0) delete e.supportDebuffs[k];
      }
    }
  }
}

/**
 * Compact active buff badges for HUD display directly below the HP bar!
 */
export function getBuffBadgesForEntity(entity) {
  if (!entity) return [];
  const mods = getActiveBuffModifiers(entity);
  const badges = [];
  const push = (icon, text, bg, col) => badges.push({ icon, text, label: text, bg, col, color: col });
  if (mods.immortal || finite(entity.undyingTimer, 0) > 0) push('👁️', 'Bất Tử', 'rgba(124, 45, 18, 0.92)', '#FEF08A');
  if (mods.atkPct > 0) push('⚔️', `+${Math.round(mods.atkPct * 100)}% Công`, 'rgba(127, 29, 29, 0.92)', '#FECACA');
  if (mods.atkSpeedPct > 0 || mods.moveSpeedPct > 0) push('⚡', `+${Math.round(Math.max(mods.atkSpeedPct, mods.moveSpeedPct) * 100)}% Tốc`, 'rgba(30, 58, 138, 0.92)', '#BFDBFE');
  if (mods.defPct > 0 || mods.dmgReductionPct > 0) push('🛡️', `+${Math.round(Math.max(mods.defPct, mods.dmgReductionPct) * 100)}% Giáp`, 'rgba(113, 63, 18, 0.92)', '#FEF08A');
  if (mods.hotPerSec > 0) push('💚', 'Hồi HP', 'rgba(20, 83, 45, 0.92)', '#BBF7D0');
  if (mods.cdrPct > 0) push('✨', `-${Math.round(mods.cdrPct * 100)}% Hồi`, 'rgba(76, 29, 149, 0.92)', '#DDD6FE');
  if (mods.mpRegenPerSec > 0) push('💧', '+NL/s', 'rgba(12, 74, 110, 0.92)', '#BAE6FD');
  if (mods.critRatePct > 0) push('🎯', `+${Math.round(mods.critRatePct)}% Bạo`, 'rgba(124, 45, 18, 0.92)', '#FED7AA');
  if (mods.lifestealPct > 0) push('🩸', `+${Math.round(mods.lifestealPct * 100)}% Hút`, 'rgba(136, 19, 55, 0.92)', '#FECDD3');
  if (mods.dmgSharePct > 0) push('🔗', 'Gánh ST', 'rgba(19, 78, 74, 0.92)', '#99F6E4');
  if (mods.allyStealth || finite(entity.stealthTimer, 0) > 0) push('💨', 'Ẩn Thân', 'rgba(59, 7, 100, 0.92)', '#E9D5FF');
  return badges;
}
