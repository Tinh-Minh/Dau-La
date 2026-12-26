// Rare Skill System: Triệu Hồi Khô Lâu (`summon_skeleton`) — v2.13.0
// - Drops ONLY in Tier 4–5 Dungeons (0.1% authoritative Server RPC roll)
// - Mana cost: exact 2% of player's Max MP (`Math.max(1, Math.round(maxMP * 0.02))`)
// - Duration: exact 3 minutes (`180000ms`), max 3 active Skeletons per player, 3s cooldown
// - Stats: 100% of owner's current maxHP, physicalDef, magicDef, moveSpeed, attackSpeed, critRate, critDmg;
//          attackPower = exact 50% of owner's current `magicPower` (`damageType: 'magic'`)
// - Renders 4-frame Nano Banana sprite-sheet (`summon_skeleton_sheet.png`), overhead HP bar & MM:SS timer
// - Syncs live to nearby players via `companions_sync` in realtimeMultiplayer.js!

import { getDetailedStats, playerMagicPower } from '../entities/player.js';
import { assets } from '../core/assetLoader.js';
import { audio } from '../core/audio.js';
import { canDealPvpDamageTo, dispatchPvpDamage } from '../services/realtimeMultiplayer.js';

export const SKELETON_DURATION_MS = 180000; // Exact 3 minutes
export const SKELETON_MANA_PCT = 0.02;      // Exact 2% Max MP
export const SKELETON_COOLDOWN_SEC = 3.0;   // 3s anti-spam cooldown
export const SKELETON_MAX_ACTIVE = 3;       // Max 3 active Skeletons per player

export const SUMMON_SKELETON_SKILL_DEF = {
  id: 'summon_skeleton',
  factionId: null,
  kind: 'active',
  isRareSkill: true,
  isWorldManual: true,
  rarity: 'mythic',
  icon: 'skill_summon_skeleton',
  n: 'Triệu Hồi Khô Lâu',
  c: 0, // Dynamic: 2% of Max MP computed at cast time
  manaPct: SKELETON_MANA_PCT,
  cd: SKELETON_COOLDOWN_SEC,
  d: 0.5,
  damageType: 'magic',
  mechanic: 'summon_skeleton',
  range: 260,
  aimType: 'self_aoe',
  tagLabel: 'Cực Hiếm · 0.1% B4–B5',
  shapeLabel: 'Triệu hồi Chiến Binh Khô Lâu (3 phút)',
  rangeLabel: 'Triệu hồi quanh thân',
  dmgSummary: 'Tốn 2% Mana tối đa · ST Ma Pháp = 50% SM Ma Pháp chủ · Tồn tại 3 phút (tối đa 3 con)',
  desc: 'Kỹ năng cực hiếm chỉ rơi tại Bí Cảnh Bậc 4–5 (0.1%). Tiêu hao 2% Mana tối đa gọi 1 Chiến Binh Khô Lâu tồn tại 3 phút: toàn bộ sinh lực, Giáp VL, Kháng Phép, tốc độ & bạo kích ngang 100% bản thân; tấn công Ma Pháp bằng 50% SM Ma Pháp của chủ.',
};

export function hasLearnedSummonSkeleton(P) {
  if (!P) return false;
  return Boolean(
    (Array.isArray(P.learnedRareSkills) && P.learnedRareSkills.includes('summon_skeleton')) ||
    (Array.isArray(P.learnedSkills) && P.learnedSkills.includes('summon_skeleton'))
  );
}

export function getSummonSkeletonManaCost(P) {
  const maxMp = Math.max(1, Number(P?.mmp ?? P?.maxMP ?? 100) || 100);
  return Math.max(1, Math.round(maxMp * SKELETON_MANA_PCT));
}

export function formatSkeletonTimer(remainingMs) {
  const sec = Math.max(0, Math.ceil((Number(remainingMs) || 0) / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function buildSkeletonStatsSnapshot(P) {
  const st = getDetailedStats(P);
  const maxHP = Math.max(1, Math.round(Number(P.mhp ?? P.maxHP ?? st.hp?.total ?? 100)));
  const physicalDef = Math.max(1, Math.round(Number(st.physicalDef?.total ?? P.physicalDef ?? 10)));
  const magicDef = Math.max(1, Math.round(Number(st.magicDef?.total ?? P.magicDef ?? 10)));
  const moveSpeed = Math.max(60, Math.round(Number(st.moveSpd ?? P.moveSpeed ?? 155)));
  const attackSpeed = Math.max(0.5, Number(st.attackSpeed ?? P.attackSpeed ?? 1.0));
  const critRate = Math.max(0, Number(st.critChance ?? P.critRate ?? 6));
  const critDmg = Math.max(100, Number(st.critDmg ?? P.critDmg ?? 155));
  const ownerMagic = Math.max(1, Number.isFinite(Number(P.magicPower)) ? Number(P.magicPower) : playerMagicPower(P));
  const attackPower = Math.max(1, Math.round(ownerMagic * 0.5));
  return { maxHP, physicalDef, magicDef, moveSpeed, attackSpeed, critRate, critDmg, attackPower };
}

function emitSkeletonAshFx(G, x, y, isSpawn = false) {
  if (!G || !Array.isArray(G.FX)) return;
  G.FX.push({ k: 'r', x, y, r: isSpawn ? 54 : 38, c: isSpawn ? '#7c4dff' : '#4dd0e1', life: 0.45, m: 0.45 });
  for (let k = 0; k < 7; k++) {
    const a = (Math.PI * 2 * k) / 7 + Math.random() * 0.3;
    const spd = 25 + Math.random() * 45;
    G.FX.push({
      k: 'p',
      x: x + (Math.random() - 0.5) * 16,
      y: y - 10 + (Math.random() - 0.5) * 14,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 22,
      c: k % 2 === 0 ? '#80deea' : '#b388ff',
      r: 3.5,
      life: 0.48,
      m: 0.48,
    });
  }
}

/**
 * Cast `Triệu Hồi Khô Lâu`:
 * - Consumes exact `2%` of player's Max MP (`Math.max(1, Math.round(maxMP * 0.02))`)
 * - Spawns 1 Skeleton Warrior lasting exact `180000ms` (3 minutes)
 * - Caps at 3 active Skeletons per player (dissolves oldest/lowest remainingMs if already 3)
 */
export function castSummonSkeleton(G, opts = {}) {
  const P = G?.P;
  if (!P) return { ok: false, code: 'NO_PLAYER' };
  if (P.isSpectating || G.dungeon?.ghostMode || (G.dungeon?.isDungeon100 && (P.hp || 0) <= 0)) {
    G.say?.('👻 Đang ở trạng thái Tiên Hồn Quan Sát — không thể triệu hồi Khô Lâu!', 2.2);
    return { ok: false, code: 'SPECTATING' };
  }
  if (!opts.bypassLearnCheck && !hasLearnedSummonSkeleton(P)) {
    G.say?.('Bạn chưa lĩnh ngộ Bí Kíp [Triệu Hồi Khô Lâu]!', 2.2);
    return { ok: false, code: 'NOT_LEARNED' };
  }
  if (!opts.ignoreCooldown && (P._skeletonCastCd || 0) > 0) {
    return { ok: false, code: 'COOLDOWN', remainingSec: P._skeletonCastCd };
  }

  const manaCost = getSummonSkeletonManaCost(P);
  if ((P.mp || 0) < manaCost) {
    G.say?.('Không đủ Nội Lực', 1.8);
    return { ok: false, code: 'NO_MP', manaCost };
  }

  P.mp = Math.max(0, P.mp - manaCost);
  P._skeletonCastCd = SKELETON_COOLDOWN_SEC;

  if (!Array.isArray(G.skeletonSummons)) G.skeletonSummons = [];

  // Enforce max 3 active Skeletons: dissolve the one with shortest remaining lifetime
  let replacedOldest = false;
  while (G.skeletonSummons.length >= SKELETON_MAX_ACTIVE) {
    let minIdx = 0;
    for (let i = 1; i < G.skeletonSummons.length; i++) {
      if ((G.skeletonSummons[i].remainingMs || 0) < (G.skeletonSummons[minIdx].remainingMs || 0)) {
        minIdx = i;
      }
    }
    const oldSk = G.skeletonSummons.splice(minIdx, 1)[0];
    if (oldSk) emitSkeletonAshFx(G, oldSk.x, oldSk.y, false);
    replacedOldest = true;
  }

  const snap = buildSkeletonStatsSnapshot(P);
  const idx = G.skeletonSummons.length;
  const ang = (P.face || 0) + (idx === 0 ? 0.45 : idx === 1 ? -0.45 : Math.PI);
  const sx = (P.x || 0) + Math.cos(ang) * 56;
  const sy = (P.y || 0) + Math.sin(ang) * 44;

  const skeleton = {
    id: `skel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'skeleton',
    sprite: 'summon_skeleton_sheet',
    ownerId: String(G.user?.id || G._guestRtId || 'local_self'),
    ownerName: P.name || 'Tu Sĩ',
    nm: `Khô Lâu (${P.name || 'Tu Sĩ'})`,
    lv: P.lv || 1,
    x: sx,
    y: sy,
    r: 16,
    facingX: P.facingX || 1,
    dir8: P.dir8 || 0,
    hp: snap.maxHP,
    mhp: snap.maxHP,
    maxHP: snap.maxHP,
    physicalDef: snap.physicalDef,
    magicDef: snap.magicDef,
    moveSpeed: snap.moveSpeed,
    attackSpeed: snap.attackSpeed,
    critRate: snap.critRate,
    critDmg: snap.critDmg,
    attackPower: snap.attackPower,
    damageType: 'magic',
    remainingMs: SKELETON_DURATION_MS,
    maxDurationMs: SKELETON_DURATION_MS,
    atkCd: 0.25,
    animState: 'idle',
    animTime: 0,
    attackAnimTimer: 0,
  };

  G.skeletonSummons.push(skeleton);
  emitSkeletonAshFx(G, sx, sy, true);
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: sx, y: sy - 58, txt: '☠️ Triệu Hồi Khô Lâu!', c: '#80deea', life: 1.15, m: 1.15 });
  }
  audio.playSkill?.();
  return { ok: true, skeleton, manaCost, replacedOldest, activeCount: G.skeletonSummons.length };
}

/**
 * Tick all active Skeleton Warriors every frame:
 * - Countdown exact 180,000ms lifetime & dissolve into ash when expired or HP <= 0
 * - Keep attackPower synced with 50% of owner's live magicPower
 * - Follow owner & autonomously attack valid enemies using Magic damage (respecting Safe Zones, Party & Duel!)
 */
export function updateSkeletonSummons(G, dt) {
  const P = G?.P;
  if (!P) return;
  const safeDt = Math.min(Math.max(Number(dt) || 0, 0), 0.25);
  if ((P._skeletonCastCd || 0) > 0) {
    P._skeletonCastCd = Math.max(0, P._skeletonCastCd - safeDt);
  }
  if (!Array.isArray(G.skeletonSummons) || G.skeletonSummons.length === 0) return;

  const safeZone = typeof G.isSafe === 'function' ? G.isSafe() : false;
  const peaceful = !!(G.inHomestead || safeZone);
  const enemies = peaceful ? [] : (Array.isArray(G.E) ? G.E : []);
  const liveMagic = Math.max(1, Number.isFinite(Number(P.magicPower)) ? Number(P.magicPower) : playerMagicPower(P));
  const syncedAtk = Math.max(1, Math.round(liveMagic * 0.5));

  for (let i = G.skeletonSummons.length - 1; i >= 0; i--) {
    const sk = G.skeletonSummons[i];
    if (!sk) { G.skeletonSummons.splice(i, 1); continue; }
    sk.remainingMs = (sk.remainingMs ?? SKELETON_DURATION_MS) - safeDt * 1000;
    sk.attackPower = syncedAtk;
    sk.animTime = (sk.animTime || 0) + safeDt;
    sk.atkCd = Math.max(0, (sk.atkCd || 0) - safeDt);
    sk.attackAnimTimer = Math.max(0, (sk.attackAnimTimer || 0) - safeDt);

    if (sk.remainingMs <= 0 || (sk.hp ?? 1) <= 0) {
      emitSkeletonAshFx(G, sk.x, sk.y, false);
      G.skeletonSummons.splice(i, 1);
      continue;
    }

    // Formation offset around owner
    const slotAngle = (i * 2.1) + 0.7;
    const homeX = P.x + Math.cos(slotAngle) * 62;
    const homeY = P.y + Math.sin(slotAngle) * 48;
    if (Math.hypot(P.x - sk.x, P.y - sk.y) > 540) {
      sk.x = homeX;
      sk.y = homeY;
    }

    // Acquire nearest hostile target within 420px of owner (PvE mobs OR valid PvP / 1v1 Duel remote players!)
    let target = null;
    let targetIsRemotePvp = false;
    let bestD = 420;
    for (let j = 0; j < enemies.length; j++) {
      const e = enemies[j];
      if (!e || e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
      if (Math.hypot(e.x - P.x, e.y - P.y) > 460) continue;
      const d = Math.hypot(e.x - sk.x, e.y - sk.y);
      if (d < bestD) { bestD = d; target = e; targetIsRemotePvp = false; }
    }
    if (!G.inHomestead && !G.inSect && G.remotePlayers) {
      for (const rp of G.remotePlayers.values()) {
        if (!canDealPvpDamageTo(G, rp).allowed) continue;
        if (Math.hypot(rp.x - P.x, rp.y - P.y) > 480) continue;
        const d = Math.hypot(rp.x - sk.x, rp.y - sk.y);
        if (d < bestD) { bestD = d; target = rp; targetIsRemotePvp = true; }
      }
    }

    if (target) {
      const dx = target.x - sk.x;
      const dy = target.y - sk.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx) > 2) sk.facingX = dx >= 0 ? 1 : -1;
      sk.dir8 = ((Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI / 4)) % 8) + 8) % 8;

      if (dist > 56) {
        const step = Math.min(dist - 42, (sk.moveSpeed || 155) * safeDt);
        sk.x += (dx / dist) * step;
        sk.y += (dy / dist) * step;
        sk.animState = sk.attackAnimTimer > 0 ? 'attack' : 'walk';
      } else if (sk.atkCd <= 0) {
        const isCrit = (Math.random() * 100) < (sk.critRate || 6);
        const rawDmg = isCrit ? Math.round(sk.attackPower * ((sk.critDmg || 155) / 100)) : sk.attackPower;
        if (targetIsRemotePvp) {
          dispatchPvpDamage(G, {
            targetUserId: target.id,
            rawDamage: rawDmg,
            damageType: 'magic',
            skillId: 'summon_skeleton',
            isCrit,
            isSkill: true,
          });
        } else if (typeof G.hurtEnemy === 'function') {
          G.hurtEnemy(target, rawDmg, true, isCrit, 'magic');
        } else if (target.hp != null) {
          target.hp = Math.max(0, target.hp - rawDmg);
          if (target.hp <= 0) target.dead = true;
        }
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 'slash', x: sk.x + Math.cos(Math.atan2(dy, dx)) * 26, y: sk.y + Math.sin(Math.atan2(dy, dx)) * 20, a: Math.atan2(dy, dx), c: '#80deea', life: 0.22, m: 0.22 });
        }
        sk.attackAnimTimer = 0.28;
        sk.animState = 'attack';
        sk.atkCd = Math.max(0.42, 1.05 / Math.max(0.5, sk.attackSpeed || 1.0));
      } else {
        sk.animState = sk.attackAnimTimer > 0 ? 'attack' : 'idle';
      }
    } else {
      const dx = homeX - sk.x;
      const dy = homeY - sk.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        if (Math.abs(dx) > 2) sk.facingX = dx >= 0 ? 1 : -1;
        const step = Math.min(dist, (sk.moveSpeed || 155) * safeDt);
        sk.x += (dx / dist) * step;
        sk.y += (dy / dist) * step;
        sk.animState = 'walk';
      } else {
        sk.animState = sk.attackAnimTimer > 0 ? 'attack' : 'idle';
      }
    }
  }
}

/**
 * Draw a single Skeleton Warrior (local or remote synced) using the 4-frame Nano Banana sprite-sheet
 * (`summon_skeleton_sheet.png`: Frame 0 Idle, Frame 1 Walk-L, Frame 2 Walk-R, Frame 3 Attack).
 */
export function drawSkeletonEntity(ctx, sk, now = 0) {
  if (!sk) return;
  const x = Number(sk.x) || 0;
  const y = Number(sk.y) || 0;
  const sheet = assets.getImage('summon_skeleton_sheet');

  ctx.save();
  // Ground contact shadow + spectral cyan-violet aura ring
  ctx.fillStyle = 'rgba(10, 12, 24, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 17, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const pulse = 0.55 + 0.25 * Math.sin(now * 4.5 + x * 0.05);
  ctx.strokeStyle = `rgba(128, 222, 234, ${pulse.toFixed(2)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y + 5, 20, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Select exact frame from 4-frame strip (512x128 -> 4 x 128x128)
  let frameIdx = 0;
  if (sk.animState === 'attack' || sk.isAttacking || (sk.attackAnimTimer || 0) > 0) {
    frameIdx = 3;
  } else if (sk.animState === 'walk') {
    frameIdx = Math.floor((sk.animTime || now) * 7) % 2 === 0 ? 1 : 2;
  }

  const drawW = 68;
  const drawH = 68;
  const bob = sk.animState === 'idle' ? Math.sin(now * 3.5) * 1.4 : 0;

  if (sheet && sheet.complete && sheet.naturalWidth >= 128) {
    const fw = Math.floor(sheet.naturalWidth / 4);
    const fh = sheet.naturalHeight;
    ctx.save();
    ctx.translate(x, y + 8 + bob);
    if ((sk.facingX || 1) < 0) ctx.scale(-1, 1);
    ctx.drawImage(sheet, frameIdx * fw, 0, fw, fh, -drawW / 2, -drawH + 6, drawW, drawH);
    ctx.restore();
  }

  // Overhead compact nameplate + HP bar + live MM:SS timer
  const label = sk.nm || `Khô Lâu (${sk.ownerName || 'Tu Sĩ'})`;
  const timerStr = sk.remainingMs != null ? formatSkeletonTimer(sk.remainingMs) : '';
  const topY = y - drawH + 2;

  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = 'rgba(8, 6, 18, 0.90)';
  ctx.lineWidth = 2.6;
  const fullTxt = timerStr ? `${label} · ${timerStr}` : label;
  ctx.strokeText(fullTxt, x, topY - 8);
  ctx.fillStyle = '#a7ffeb';
  ctx.fillText(fullTxt, x, topY - 8);

  // Clean HP Bar
  const bw = 48;
  const bh = 5;
  const bx = x - bw / 2;
  const by = topY - 4;
  const hpRatio = Math.max(0, Math.min(1, (sk.hp ?? sk.maxHP ?? 1) / Math.max(1, sk.maxHP ?? sk.mhp ?? 1)));
  ctx.fillStyle = 'rgba(10, 8, 22, 0.85)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = '#26c6da';
  ctx.fillRect(bx + 1, by + 1, Math.max(0, (bw - 2) * hpRatio), bh - 2);
  ctx.strokeStyle = 'rgba(179, 136, 255, 0.7)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.restore();
}

export function drawSkeletonSummons(ctx, G, now = 0) {
  if (!G || !Array.isArray(G.skeletonSummons) || G.skeletonSummons.length === 0) return;
  for (let i = 0; i < G.skeletonSummons.length; i++) {
    drawSkeletonEntity(ctx, G.skeletonSummons[i], now);
  }
}
