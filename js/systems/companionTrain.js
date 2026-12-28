// Hệ Thống Treo Máy Đệ Tử & Con Cái Tự Train (Auto-Grind), Chế Độ Lệnh & Up Cảnh Giới — Giai đoạn 4 (v19)
import { castLearnedSkillInCombat, hydrateCompanionLearnedSkills } from './skillTeaching.js';
import { getActiveBuffModifiers } from './supportBuffSystem.js';
import { getChildSprite } from './familySystem.js';
import { canUnitFollowPlayer } from './discipleMastery.js';
import { addItemToBag, makeMaterial } from '../config/items.js';
import { rollPillRecipeDrop, makeRecipeTradeItem } from '../config/pillRecipes100.js';
import { rollDivineFurnaceDiscovery, makeFurnaceTradeItem } from '../config/furnaces.js';
import { audio } from '../core/audio.js';

export const MAX_DEPLOYED_COMPANIONS = 3;
export const AUTO_GRIND_RADIUS = 450;
export const AFK_RETREAT_HP_RATIO = 0.35;
export const AFK_REST_RECOVERY_SEC = 10;

export const COMPANION_MODES = {
  follow: { id: 'follow', label: 'Theo sát', icon: '👣', desc: 'Đi sát bên chủ nhân, chỉ đánh quái lại gần.' },
  defend: { id: 'defend', label: 'Bảo vệ', icon: '🛡️', desc: 'Ưu tiên chặn quái tấn công chủ nhân và hồi máu.' },
  autogrind: { id: 'autogrind', label: 'Tự Train', icon: '⚔️', desc: 'Tự động quét 450px quanh chủ nhân, tung võ công, nhặt đồ & cày EXP khi AFK.' },
  rest: { id: 'rest', label: 'Tạm nghỉ', icon: '💤', desc: 'Ngưng chiến, đứng cạnh chủ nhân hồi phục thể lực.' },
};

export function ensureCompanionTrainState(G) {
  if (!G) return null;
  if (!G.P) return null;
  if (!G.P.companionMode || !COMPANION_MODES[G.P.companionMode]) {
    G.P.companionMode = 'follow';
  }
  if (!Array.isArray(G.P.companionPillStorage)) {
    G.P.companionPillStorage = [];
  }
  if (!G.companionTrainStats) {
    G.companionTrainStats = {
      kills: 0,
      xpGained: 0,
      itemsDropped: 0,
      goldGained: 0,
      startedAt: Date.now(),
    };
  }
  return G.companionTrainStats;
}

export function syncCompanionCommandBarUI(G) {
  if (typeof document === 'undefined' || !G || !G.P) return;
  const mode = G.P.companionMode && COMPANION_MODES[G.P.companionMode] ? G.P.companionMode : 'follow';
  const ccb = document.getElementById('companionCmdBar');
  if (!ccb) return;
  ccb.querySelectorAll('button[data-cmode]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-cmode') === mode);
  });
}

export function setCompanionMode(G, mode, opts = {}) {
  if (!G || !G.P || !COMPANION_MODES[mode]) return { ok: false, error: 'Chế độ không hợp lệ.' };
  ensureCompanionTrainState(G);
  G.P.companionMode = mode;
  G.compMode = mode;
  if (mode === 'autogrind') {
    G.companionTrainStats = {
      kills: 0,
      xpGained: 0,
      itemsDropped: 0,
      goldGained: 0,
      startedAt: Date.now(),
    };
  }
  syncCompanionCommandBarUI(G);
  if (!opts.silent && typeof G.say === 'function') {
    const def = COMPANION_MODES[mode];
    G.say(`${def.icon} Đệ tử / Con cái chuyển sang chế độ: [${def.label}] — ${def.desc}`, 3.5);
  }
  if (!opts.skipSave) {
    if (typeof G.scheduleDebouncedSave === 'function') G.scheduleDebouncedSave('companion_mode', 1500);
    else if (typeof G.autoSave === 'function') G.autoSave();
  }
  return { ok: true, mode };
}

export function getDeployableUnits(P) {
  if (!P) return [];
  const list = [];
  if (P.sect && P.sect.founded && Array.isArray(P.sect.disciples)) {
    for (const d of P.sect.disciples) {
      if (d && d.deployed && canUnitFollowPlayer(P, d, 'disciple').ok) {
        hydrateCompanionLearnedSkills(d);
        list.push({
          id: d.id,
          nm: d.name,
          sprite: d.sprite,
          lv: d.lv || 10,
          atk: d.atk || Math.round(24 + (d.lv || 10) * 4.2),
          mhp: d.mhp || d.hp || Math.round(180 + (d.lv || 10) * 28),
          sourceUnit: d,
          kind: 'disciple',
        });
      }
    }
  }
  if (P.family && Array.isArray(P.family.children)) {
    for (const ch of P.family.children) {
      if (ch && ch.deployed && canUnitFollowPlayer(P, ch, 'child').ok) {
        hydrateCompanionLearnedSkills(ch);
        list.push({
          id: ch.id,
          nm: ch.name,
          sprite: getChildSprite(ch),
          lv: ch.lv || (ch.stage === 'adult' ? 16 : 8),
          atk: ch.atk || Math.round(28 + (ch.lv || 10) * 4.5),
          mhp: ch.mhp || ch.hp || Math.round(220 + (ch.lv || 10) * 30),
          sourceUnit: ch,
          kind: 'child',
        });
      }
    }
  }
  return list.slice(0, MAX_DEPLOYED_COMPANIONS);
}

export function syncActiveTrainRetinue(G) {
  if (!G || !G.P) { if (G) G.retinue = []; return []; }
  const P = G.P;
  const prevMap = new Map((G.retinue || []).map((r) => [r.id, r]));
  const desired = getDeployableUnits(P);
  G.retinue = desired.map((item, idx) => {
    const old = prevMap.get(item.id);
    const mhp = item.mhp;
    return {
      ...item,
      x: old ? old.x : P.x + (idx % 2 === 0 ? -55 : 55),
      y: old ? old.y : P.y + 42 + Math.floor(idx / 2) * 26,
      hp: old ? Math.min(mhp, old.hp) : mhp,
      mhp,
      cd: old ? old.cd : 0.4,
      skillCds: old ? old.skillCds : {},
      lastCastSkillId: old ? old.lastCastSkillId : null,
      retreating: old ? !!old.retreating : false,
      restTimer: old ? (old.restTimer || 0) : 0,
      supportBuffs: old ? old.supportBuffs : undefined,
      shieldHp: old ? (old.shieldHp || 0) : 0,
      shieldMax: old ? (old.shieldMax || 0) : 0,
      shieldTimer: old ? (old.shieldTimer || 0) : 0,
      shieldSourceId: old ? old.shieldSourceId : null,
      shieldSourceName: old ? old.shieldSourceName : null,
      r: 14,
    };
  });
  return G.retinue;
}

export function getCompanionRealmUpgradeCost(unit) {
  const lv = Math.max(1, unit?.lv || 1);
  const goldCost = 120 + lv * 22;
  const xpNeed = lv * 50;
  return { goldCost, xpNeed, nextLv: lv + 1 };
}

export function upgradeCompanionRealm(G, unit, { usePill = false } = {}) {
  if (!G || !G.P || !unit) return { ok: false, error: 'Không tìm thấy Đệ Tử hoặc Con Cái.' };
  const P = G.P;
  ensureCompanionTrainState(G);
  const { goldCost, xpNeed, nextLv } = getCompanionRealmUpgradeCost(unit);
  if ((unit.xp || 0) < xpNeed) {
    return { ok: false, error: `${unit.name} cần đủ ${xpNeed} Tu Vi (hiện có ${Math.floor(unit.xp || 0)}) để Đột Phá Cảnh Giới!` };
  }

  let paidWithPill = false;
  if (usePill) {
    const storeIdx = P.companionPillStorage.findIndex((p) => p && (p.effect === 'xp_flat' || p.effect === 'breakthrough' || p.kind === 'breakthrough_pill'));
    if (storeIdx >= 0) {
      P.companionPillStorage.splice(storeIdx, 1);
      paidWithPill = true;
    } else if (Array.isArray(P.bag)) {
      const bagIdx = P.bag.findIndex((it) => it && (it.kind === 'breakthrough_pill' || it.effect === 'breakthrough' || it.pillEffect === 'breakthrough' || it.pillEffect === 'buff_break'));
      if (bagIdx >= 0) {
        const it = P.bag[bagIdx];
        const curStack = it.stack ?? it.qty ?? 1;
        if (curStack > 1) {
          it.stack = curStack - 1;
          if (it.qty != null) it.qty = it.stack;
        } else {
          P.bag.splice(bagIdx, 1);
        }
        paidWithPill = true;
      }
    }
  }

  if (!paidWithPill) {
    if ((P.gold || 0) < goldCost) {
      return { ok: false, error: `Cần ${goldCost} Linh Thạch (hoặc 1 Đan Đột Phá) để giúp ${unit.name} Up Cảnh Giới!` };
    }
    P.gold -= goldCost;
  }

  unit.xp = Math.max(0, (unit.xp || 0) - xpNeed);
  unit.lv = nextLv;
  const mult = unit.quality === 'saint' ? 1.5 : unit.quality === 'heaven' ? 1.3 : unit.quality === 'earth' ? 1.15 : 1.0;
  unit.atk = Math.round(26 + unit.lv * 4.8 * mult);
  unit.mhp = Math.round(200 + unit.lv * 32 * mult);
  unit.hp = unit.mhp;
  unit.def = Math.round(10 + unit.lv * 2.1 * mult);

  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: P.x, y: P.y, r: 95, c: '#ffd54f', life: 0.75, m: 0.75 });
    G.FX.push({ k: 't', x: P.x, y: P.y - 38, txt: `🌟 ${unit.name} Đột Phá Lv.${unit.lv}!`, c: '#ffd54f', life: 1.4, m: 1.4 });
  }
  if (typeof G.say === 'function') {
    G.say(`🌟 ${unit.name} đột phá thành công lên Cấp ${unit.lv} (ATK ${unit.atk}, HP ${unit.mhp})!`, 4);
  }
  audio.playLevelUp?.();
  if (typeof G.autoSave === 'function') G.autoSave();
  return { ok: true, lv: unit.lv, atk: unit.atk, mhp: unit.mhp, paidWithPill };
}

function awardCompanionKillRewards(G, fighter, enemy, rng = Math.random) {
  const P = G.P;
  const stats = ensureCompanionTrainState(G);
  const unit = fighter.sourceUnit;
  const xpGain = Math.max(18, Math.round(22 + (enemy.lv || 5) * 7));
  const goldGain = Math.max(8, Math.round(10 + (enemy.lv || 5) * 4));

  if (unit) {
    unit.xp = (unit.xp || 0) + xpGain;
    unit.kills = (unit.kills || 0) + 1;
  }
  P.gold = (P.gold || 0) + goldGain;
  stats.kills += 1;
  stats.xpGained += xpGain;
  stats.goldGained += goldGain;

  // Loot material drops
  if (rng() < 0.45) {
    const dropKind = rng() < 0.5 ? 'herb_100' : 'enhance_stone';
    addItemToBag(P, makeMaterial(dropKind, 1));
    stats.itemsDropped += 1;
  }
  // Chance to drop Pill Recipe (10%/5%/2%/1%) or Divine Furnace discovery (1%)
  const recDrop = rollPillRecipeDrop(G, 'Tự Train Đệ Tử', rng);
  if (recDrop && recDrop.recipe) {
    stats.itemsDropped += 1;
  }
  const furDrop = rollDivineFurnaceDiscovery(G, 'Tự Train Đệ Tử', rng);
  if (furDrop && furDrop.furnace) {
    stats.itemsDropped += 1;
  }

  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 't', x: fighter.x, y: fighter.y - 28, txt: `+${xpGain} EXP · +${goldGain} LT`, c: '#69f0ae', life: 0.9, m: 0.9 });
  }
}

function tryConsumeStoredHealPill(P, fighter) {
  if (!P || !fighter) return false;
  if (Array.isArray(P.companionPillStorage)) {
    const idx = P.companionPillStorage.findIndex((p) => p && (p.effect === 'hp_pct' || p.effect === 'hp_flat' || p.heal > 0));
    if (idx >= 0) {
      P.companionPillStorage.splice(idx, 1);
      fighter.hp = Math.min(fighter.mhp, fighter.hp + Math.round(fighter.mhp * 0.55));
      return true;
    }
  }
  if ((P.pot || 0) > 0) {
    P.pot -= 1;
    fighter.hp = Math.min(fighter.mhp, fighter.hp + Math.round(fighter.mhp * 0.50));
    return true;
  }
  return false;
}

export function updateCompanionAutoTrain(G, dt, rng = Math.random) {
  if (!G || !G.P) return;
  const P = G.P;
  ensureCompanionTrainState(G);
  const retinue = syncActiveTrainRetinue(G);
  if (!retinue.length) return;

  const mode = P.companionMode || 'follow';
  const safeZone = typeof G.isSafe === 'function' ? G.isSafe() : false;
  const enemies = (G.inHomestead || G.inSect) ? [] : (Array.isArray(G.E) ? G.E : []);

  for (let i = 0; i < retinue.length; i++) {
    const f = retinue[i];
    f.cd = Math.max(0, (f.cd || 0) - dt);
    for (const k of Object.keys(f.skillCds || {})) {
      f.skillCds[k] = Math.max(0, f.skillCds[k] - dt);
    }

    const offX = (i === 0 ? -56 : i === 1 ? 56 : 0);
    const offY = (i === 2 ? 64 : 42);
    const homeX = P.x + offX;
    const homeY = P.y + offY;
    const distToMaster = Math.hypot(P.x - f.x, P.y - f.y);
    const trib = G.tribulation;
    const tribActive = !!(trib && trib.active);

    // During Tribulation, never pull retinue back inside the Lôi Vực; let them recover safely outside
    if (tribActive) {
      if (f.retreating) {
        f.hp = Math.min(f.mhp, f.hp + f.mhp * 0.09 * dt);
        f.restTimer = Math.max(0, (f.restTimer || 0) - dt);
        if (f.restTimer <= 0 || f.hp >= f.mhp * 0.85) {
          f.hp = Math.max(f.hp, Math.round(f.mhp * 0.85));
          f.retreating = false;
          f.restTimer = 0;
        }
      }
      continue;
    }

    if (distToMaster > 520) {
      f.x = homeX;
      f.y = homeY;
    }

    // AFK Safety Rule: if HP < 35%, retreat to master, drink stored pill or rest 10s
    if (!f.retreating && f.hp < f.mhp * AFK_RETREAT_HP_RATIO) {
      f.retreating = true;
      if (tryConsumeStoredHealPill(P, f)) {
        f.retreating = false;
        f.restTimer = 0;
        if (Array.isArray(G.FX)) {
          G.FX.push({ k: 't', x: f.x, y: f.y - 26, txt: '💊 Tự uống đan hồi huyết!', c: '#69f0ae', life: 1.0, m: 1.0 });
        }
      } else {
        f.restTimer = AFK_REST_RECOVERY_SEC;
        if (typeof G.say === 'function') {
          G.say(`⚠️ ${f.nm} máu thấp (<35%), đang rút về cạnh chủ nhân nghỉ 10s hồi phục!`, 3);
        }
      }
    }

    // Rest mode or AFK retreat recovery
    if (mode === 'rest' || f.retreating) {
      const dx = homeX - f.x, dy = homeY - f.y;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        f.x += (dx / d) * Math.min(d, 165 * dt);
        f.y += (dy / d) * Math.min(d, 165 * dt);
      }
      f.hp = Math.min(f.mhp, f.hp + f.mhp * 0.09 * dt);
      if (f.retreating) {
        f.restTimer = Math.max(0, (f.restTimer || 0) - dt);
        if (f.restTimer <= 0 || f.hp >= f.mhp * 0.85) {
          f.hp = Math.max(f.hp, Math.round(f.mhp * 0.85));
          f.retreating = false;
          f.restTimer = 0;
        }
      }
      continue;
    }

    // Determine scan radius based on command mode
    const scanRadius = mode === 'autogrind' ? AUTO_GRIND_RADIUS : (mode === 'defend' ? 240 : 280);
    let target = null;
    let bestScore = Infinity;

    if (!safeZone) {
      for (const e of enemies) {
        if (!e || e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
        const dFromMaster = Math.hypot(e.x - P.x, e.y - P.y);
        if (dFromMaster > scanRadius) continue;
        const dFromFighter = Math.hypot(e.x - f.x, e.y - f.y);
        const score = mode === 'defend' ? dFromMaster : dFromFighter;
        if (score < bestScore) {
          bestScore = score;
          target = e;
        }
      }
    }

    if (target) {
      const dx = target.x - f.x, dy = target.y - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      const learned = Array.isArray(f.sourceUnit?.learnedSkills) ? f.sourceUnit.learnedSkills : [];
      const aliveBefore = enemies.filter((e) => e && !e.dead && (e.hp == null || e.hp > 0));

      let castDone = false;
      for (const sk of learned) {
        if ((f.skillCds[sk.id] || 0) <= 0) {
          if (sk.type === 'heal' && (P.hp < P.mhp * 0.80 || f.hp < f.mhp * 0.70)) {
            castLearnedSkillInCombat(G, f, target, sk);
            f.hp = Math.min(f.mhp, f.hp + Math.round(f.mhp * 0.2));
            f.skillCds[sk.id] = sk.cd || 7;
            f.lastCastSkillId = sk.id;
            castDone = true;
            break;
          } else if (sk.type !== 'heal' && dist <= Math.max(120, sk.range || 200)) {
            castLearnedSkillInCombat(G, f, target, sk);
            f.skillCds[sk.id] = sk.cd || 4.2;
            f.lastCastSkillId = sk.id;
            castDone = true;
            break;
          }
        }
      }

      if (!castDone) {
        const fMods = getActiveBuffModifiers(f);
        if (dist > 52) {
          const moveSpd = 160 * (1 + fMods.moveSpeedPct);
          f.x += (dx / dist) * moveSpd * dt;
          f.y += (dy / dist) * moveSpd * dt;
        } else if (f.cd <= 0) {
          const rawAtk = Number(f.atk);
          const baseDmg = Number.isFinite(rawAtk) && rawAtk > 0 ? rawAtk : 32;
          const dmg = Math.max(1, Math.round(baseDmg * (1 + fMods.atkPct)));
          const dealt = typeof G.hurtEnemy === 'function'
            ? G.hurtEnemy(target, dmg, true)
            : (() => {
                if (target.hp != null) {
                  target.hp = Number.isFinite(target.hp) ? Math.max(0, target.hp - dmg) : 0;
                  if (target.hp <= 0) { target.hp = 0; target.dead = true; }
                }
                return dmg;
              })();
          if (fMods.lifestealPct > 0 && dealt > 0) {
            f.hp = Math.min(f.mhp, f.hp + Math.max(1, Math.round(dealt * fMods.lifestealPct)));
          }
          f.cd = Math.max(0.32, 0.95 / (1 + fMods.atkSpeedPct));
        }
      }

      // Check all enemies killed by this tick's attack/AoE/projectile skill
      for (const e of aliveBefore) {
        if (e.dead || (e.hp != null && e.hp <= 0)) {
          e.dead = true;
          awardCompanionKillRewards(G, f, e, rng);
        }
      }
    } else {
      // Return to formation around master
      const dx = homeX - f.x, dy = homeY - f.y;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        f.x += (dx / d) * Math.min(d, 140 * dt);
        f.y += (dy / d) * Math.min(d, 140 * dt);
      }
    }
  }
}

export function getCompanionAutoTrainSummary(G) {
  if (!G || !G.P) return '';
  const stats = ensureCompanionTrainState(G);
  const count = (G.retinue || []).length;
  if (!count || G.P.companionMode !== 'autogrind') return '';
  return `⚔️ Đệ tử/Con (${count}) đang tự train: Đã hạ ${stats.kills} quái · +${stats.xpGained} Tu Vi · Rớt ${stats.itemsDropped} vật phẩm`;
}
