import { castLearnedSkillInCombat, hydrateCompanionLearnedSkills } from '../systems/skillTeaching.js';
import { getActiveBuffModifiers } from '../systems/supportBuffSystem.js';
import { getChildSprite } from '../systems/familySystem.js';
// Companion AI: Tiểu Nguyệt (support healer/ranged) & Lục Uyên (melee assassin if spared)

export function createCompanion(id, x, y) {
  if (id === 'tn') {
    return {
      id: 'tn',
      nm: 'Tiểu Nguyệt',
      sprite: 'npc_tieunguyet',
      x, y,
      hp: 160, mhp: 160,
      downTimer: 0,
      cd: 1.5, healCd: 0,
      r: 14,
      c: '#f8bbd0',
      gq: 40, gt: 0, lv: 10, ar: 2,
    };
  }
  return {
    id: 'hd',
    nm: 'Lục Uyên',
    sprite: 'npc_lucuyen',
    x, y,
    hp: 260, mhp: 260,
    downTimer: 0,
    cd: 0.9, dashCd: 0,
    r: 15,
    c: '#90a4ae',
    gq: 70, gt: 0, lv: 16, ar: 4,
  };
}

export function updateCompanions(G, dt) {
  const { P, companions, E, compMode } = G;
  if (!companions || !companions.length) return;

  for (let i = 0; i < companions.length; i++) {
    const c = companions[i];
    // Sync companion level near player
    c.lv = Math.max(c.lv, P.lv - (c.id === 'tn' ? 1 : 0));
    c.mhp = (c.id === 'tn' ? 120 : 200) + c.lv * 14;

    if (c.downTimer > 0) {
      c.downTimer -= dt;
      if (c.downTimer <= 0) {
        c.hp = c.mhp;
        c.x = P.x + (i === 0 ? -34 : 34);
        c.y = P.y + 20;
        G.say(`${c.nm} đã hồi phục và trở lại chiến đấu!`, 2.5);
      }
      continue;
    }

    c.cd -= dt;
    c.healCd = (c.healCd || 0) - dt;
    c.dashCd = (c.dashCd || 0) - dt;

    // Target offset behind player — strict dungeon tether (<= 160px, snap > 260px) so companions NEVER get stuck off-screen!
    const offX = i === 0 ? -42 : 42;
    const offY = 30;
    const distP = Math.hypot(P.x - c.x, P.y - c.y);
    const maxSnapDist = G.dungeon ? 260 : 380;
    const maxTetherDist = G.dungeon ? 160 : 220;

    if (distP > maxSnapDist) {
      c.x = P.x + offX;
      c.y = P.y + offY;
    } else if (distP > maxTetherDist) {
      const pullSpd = (G.dungeon ? 290 : 230) * dt;
      c.x += ((P.x + offX - c.x) / distP) * Math.min(distP, pullSpd);
      c.y += ((P.y + offY - c.y) / distP) * Math.min(distP, pullSpd);
    }

    // Tiểu Nguyệt auto-heal when player HP < 65%
    if (c.id === 'tn' && P.hp < P.mhp * 0.65 && c.healCd <= 0) {
      const healAmt = Math.round(P.mhp * 0.16 + c.lv * 3);
      P.hp = Math.min(P.mhp, P.hp + healAmt);
      P.mp = Math.min(P.mmp, P.mp + 10);
      c.healCd = 7;
      G.FX.push({ k: 'r', x: P.x, y: P.y, r: 58, c: '#f8bbd0', life: 0.55, m: 0.55 });
      G.FX.push({ k: 't', x: P.x, y: P.y - 30, txt: `+${healAmt} (Nguyệt)`, c: '#f8bbd0', life: 0.9, m: 0.9 });
    }

    // Find closest valid enemy within range
    let target = null;
    let bd = 300;
    if (compMode === 'follow' && !G.isSafe() && !G.inHomestead && !G.inSect) {
      for (const e of E) {
        if (e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
        const d = Math.hypot(e.x - c.x, e.y - c.y);
        if (d < bd) { bd = d; target = e; }
      }
    }

    if (target) {
      const ex = target.x - c.x;
      const ey = target.y - c.y;
      const d = Math.hypot(ex, ey) || 1;
      const cMods = getActiveBuffModifiers(c);
      if (c.id === 'tn') {
        // Ranged support
        const spdMult = 1 + cMods.moveSpeedPct;
        if (d > 170) {
          c.x += (ex / d) * 110 * spdMult * dt;
          c.y += (ey / d) * 110 * spdMult * dt;
        } else if (d < 100) {
          c.x -= (ex / d) * 80 * spdMult * dt;
          c.y -= (ey / d) * 80 * spdMult * dt;
        }
        if (c.cd <= 0) {
          const dmg = Math.round((10 + c.lv * 2.2) * (1 + cMods.atkPct));
          G.shoot(c.x, c.y, Math.atan2(ey, ex), 340, dmg, 'p', '#f48fb1', 6, c.lv);
          c.cd = Math.max(0.45, 1.35 / (1 + cMods.atkSpeedPct));
        }
      } else {
        // Lục Uyên melee assassin
        if (c.dashCd <= 0 && d > 70 && d < 250) {
          c.x += (ex / d) * Math.min(d - 28, 110);
          c.y += (ey / d) * Math.min(d - 28, 110);
          c.dashCd = 4.5;
          G.FX.push({ k: 'a', x: c.x, y: c.y, a: Math.atan2(ey, ex), life: 0.16, m: 0.16, c: '#b0bec5' });
        } else if (d > 38) {
          c.x += (ex / d) * 145 * (1 + cMods.moveSpeedPct) * dt;
          c.y += (ey / d) * 145 * (1 + cMods.moveSpeedPct) * dt;
        }
        if (d < 56 && c.cd <= 0) {
          const dmg = Math.round((16 + c.lv * 3.4) * (1 + cMods.atkPct));
          G.hurtEnemy(target, dmg, true);
          c.cd = Math.max(0.35, 0.95 / (1 + cMods.atkSpeedPct));
        }
      }
    } else if (compMode === 'follow') {
      const tx = P.x + offX;
      const ty = P.y + offY;
      const dx = tx - c.x;
      const dy = ty - c.y;
      const d = Math.hypot(dx, dy);
      if (d > 16) {
        c.x += (dx / d) * Math.min(d, 130 * dt);
        c.y += (dy / d) * Math.min(d, 130 * dt);
      }
    }
  }
}

// Stage 5: Deployed Sect Disciples & Adult Children combat AI (executes exact taught skills!)
export function syncDeployedRetinue(G) {
  const P = G && G.P;
  if (!P) { G.retinue = []; return; }
  const prevMap = new Map((G.retinue || []).map((r) => [r.id, r]));
  const desired = [];
  if (P.sect && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d.deployed) {
        hydrateCompanionLearnedSkills(d);
        desired.push({
          id: d.id, nm: d.name, sprite: d.sprite, lv: d.lv || 10,
          atk: d.atk || 35, mhp: d.hp || 260, sourceUnit: d, kind: 'disciple',
        });
      }
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch.stage === 'adult' && ch.deployed) {
        hydrateCompanionLearnedSkills(ch);
        desired.push({
          id: ch.id, nm: ch.name, sprite: getChildSprite(ch), lv: ch.lv || 15,
          atk: ch.atk || 48, mhp: ch.hp || 340, sourceUnit: ch, kind: 'child',
        });
      }
    }
  }
  G.retinue = desired.map((item, idx) => {
    const old = prevMap.get(item.id);
    return {
      ...item,
      x: old ? old.x : P.x + (idx % 2 === 0 ? -55 : 55),
      y: old ? old.y : P.y + 42,
      hp: old ? Math.min(item.mhp, old.hp) : item.mhp,
      cd: old ? old.cd : 0.6,
      skillCds: old ? old.skillCds : {},
      lastCastSkillId: old ? old.lastCastSkillId : null,
      supportBuffs: old ? old.supportBuffs : undefined,
      shieldHp: old ? (old.shieldHp || 0) : 0,
      shieldMax: old ? (old.shieldMax || 0) : 0,
      shieldTimer: old ? (old.shieldTimer || 0) : 0,
      r: 14,
    };
  });
}

export function updateDeployedRetinue(G, dt) {
  syncDeployedRetinue(G);
  const { P, E, retinue } = G;
  if (!retinue || !retinue.length || !P) return;

  for (let i = 0; i < retinue.length; i++) {
    const f = retinue[i];
    f.cd = Math.max(0, (f.cd || 0) - dt);
    for (const k of Object.keys(f.skillCds || {})) {
      f.skillCds[k] = Math.max(0, f.skillCds[k] - dt);
    }

    const offX = (i % 2 === 0 ? -56 : 56);
    const offY = 44 + Math.floor(i / 2) * 28;
    const fDistP = Math.hypot(P.x - f.x, P.y - f.y);
    const rSnapDist = G.dungeon ? 260 : 380;
    const rTetherDist = G.dungeon ? 160 : 220;
    if (fDistP > rSnapDist) {
      f.x = P.x + offX;
      f.y = P.y + offY;
    } else if (fDistP > rTetherDist) {
      const pullSpd = (G.dungeon ? 290 : 230) * dt;
      f.x += ((P.x + offX - f.x) / fDistP) * Math.min(fDistP, pullSpd);
      f.y += ((P.y + offY - f.y) / fDistP) * Math.min(fDistP, pullSpd);
    }

    let target = null, bd = 320;
    if ((!G.isSafe || !G.isSafe()) && !G.inHomestead && !G.inSect) {
      for (const e of (E || [])) {
        if (!e || e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
        const d = Math.hypot(e.x - f.x, e.y - f.y);
        if (d < bd) { bd = d; target = e; }
      }
    }

    if (target) {
      const dx = target.x - f.x, dy = target.y - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      const learned = Array.isArray(f.sourceUnit?.learnedSkills) ? f.sourceUnit.learnedSkills : [];

      // Try to cast a ready TAUGHT skill!
      let castDone = false;
      for (const sk of learned) {
        if ((f.skillCds[sk.id] || 0) <= 0) {
          if (sk.type === 'heal' && P.hp < P.mhp * 0.78) {
            castLearnedSkillInCombat(G, f, target, sk);
            f.skillCds[sk.id] = sk.cd || 7;
            f.lastCastSkillId = sk.id;
            castDone = true;
            break;
          } else if (sk.type !== 'heal' && dist <= (sk.range || 200)) {
            castLearnedSkillInCombat(G, f, target, sk);
            f.skillCds[sk.id] = sk.cd || 4.5;
            f.lastCastSkillId = sk.id;
            castDone = true;
            break;
          }
        }
      }

      if (!castDone) {
        const fMods = getActiveBuffModifiers(f);
        if (dist > 52) {
          f.x += (dx / dist) * 145 * (1 + fMods.moveSpeedPct) * dt;
          f.y += (dy / dist) * 145 * (1 + fMods.moveSpeedPct) * dt;
        } else if (f.cd <= 0 && typeof G.hurtEnemy === 'function') {
          G.hurtEnemy(target, Math.max(1, Math.round((f.atk || 30) * (1 + fMods.atkPct))), true);
          f.cd = Math.max(0.35, 1.05 / (1 + fMods.atkSpeedPct));
        }
      }
    } else {
      const tx = P.x + offX, ty = P.y + offY;
      const dx = tx - f.x, dy = ty - f.y;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        f.x += (dx / d) * Math.min(d, 135 * dt);
        f.y += (dy / d) * Math.min(d, 135 * dt);
      }
    }
  }
}
